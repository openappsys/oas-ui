#!/usr/bin/env node
// 文档站 ts 代码块编译门禁：docs 里的 ```ts 片段必须是「能编译的 TypeScript」。
//
// 为什么需要：文档配方代码从不参与构建，写错的类型、拼错的导出名、strict 模式下的空值疏漏
// 都能长期潜伏（读者复制即踩坑）。本门禁把每个 ts 块当作独立编译单元过一遍仓库的严格度。
//
// 编译模型（三条决定）：
//   1. 一「块」一编译单元（不是一页一单元）：同一页的相邻片段经常各自 `const source = …`、
//      各自 `import type { TablePlugin }`，拼成一页会互相覆盖（Duplicate identifier），噪声淹没真错误。
//   2. 跨块引用用「补前置声明」解决：同页别处 import 进来的名字，按原 import 语句补到本块顶部
//      （保留真实类型，不降级为 any）；同页别处声明的局部变量补 `declare let X: any`。
//      这样「配方块」与「用法块」共享 COLUMN_MAP / importExcel 时仍然可编译。
//   3. 宿主自备的东西（页面上的 demo 元素引用、框架 helper）集中在 md-code-stubs/host-context.d.ts；
//      第三方运行时依赖（当前只有 xlsx）用 declare module 声明最小接口。
//
// 刻意放弃的检查：`tsx` 块不编译（JSX 需要独立 jsx 配置与 React 类型，配方价值主要在 ts 块）。
//
// opt-out 语法：```ts no-check —— 只跳过本块，且必须在块上方写明理由。选择「空格分隔的 fence meta」
// 而不是 ```ts:no-check / HTML 注释，理由：① VitePress 的 lang 正则只取到第一个空白，meta 不参与
// 语法高亮（块仍是 TS 高亮）；② 写错令牌（no-chek）会被当成普通 meta → 块照常编译 → 门禁变红，
// 错误方向是「更严格」而不是「静默放过」。
//
// 用法：
//   node scripts/check-md-code.mjs                # 全站校验
//   node scripts/check-md-code.mjs --self-test    # 构造样本自证红绿（合法 / 非法 / 缺 stub / opt-out / 跨块）
//   node scripts/check-md-code.mjs --list-opt-out # 列出全部 no-check 块（审 opt-out 用）
//   node scripts/check-md-code.mjs --keep         # 保留临时编译目录（排查用）
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const DOCS_DIR = path.join(ROOT, 'packages/docs/docs')
const STUB_DIR = path.join(ROOT, 'scripts/md-code-stubs')
const SKIP_TOKEN = 'no-check'
const TS_BIN = path.join(ROOT, 'node_modules/typescript/bin/tsc')
/**
 * 临时编译目录：放在 docs 包的 node_modules 下（已被 .gitignore 的 `node_modules/` 覆盖）。
 * 位置有讲究——模块解析按目录向上找 node_modules，只有这里能同时命中 docs 的 workspace 依赖
 * （@oas-ui/i18n、icons、theme、ui）与根依赖；放根目录会让 @oas-ui/icons 解析失败。
 */
const CACHE_DIR = path.join(ROOT, 'packages/docs/node_modules/.cache/md-code')

/* ────────────────────────── 提取 ────────────────────────── */

/** 递归收集 .md（跳过 .vitepress 构建产物与缓存） */
function walkMarkdown(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '.vitepress' || entry.name === 'node_modules') continue
      walkMarkdown(full, out)
    } else if (entry.name.endsWith('.md')) {
      out.push(full)
    }
  }
  return out
}

/**
 * 提取 md 里全部围栏代码块。
 * 返回 [{ lang, meta, rawInfo, index, line, code }]：lang 已小写并去掉 `{1,3}` 行高亮；
 * line 是**首行代码**在 md 里的 1-based 行号（报错定位用）。
 */
function extractBlocks(mdText) {
  const lines = mdText.split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const open = lines[i].match(/^\s{0,3}```\s*(.+)$/)
    if (!open) {
      i++
      continue
    }
    const rawInfo = open[1].trim()
    const firstToken = rawInfo.split(/\s+/)[0] ?? ''
    const lang = firstToken.replace(/\{.*$/, '').toLowerCase()
    const meta = rawInfo.slice(firstToken.length).trim()
    let end = i + 1
    while (end < lines.length && !/^\s{0,3}```\s*$/.test(lines[end])) end++
    blocks.push({
      lang,
      meta,
      rawInfo,
      line: i + 2,
      code: lines.slice(i + 1, end).join('\n'),
    })
    i = end + 1
  }
  return blocks
}

/* ────────────────── 同页 import / 声明收集 ────────────────── */

const IMPORT_RE = /^[ \t]*import\s+(?:type\s+)?([^;]*?)\s+from\s+(['"])([^'"]+)\2/gm
const DECL_PATTERNS = [
  { kind: 'value', re: /^(?:export\s+)?(?:declare\s+)?(?:async\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm },
  { kind: 'value', re: /^(?:export\s+)?(?:declare\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm },
  { kind: 'value', re: /^(?:export\s+)?(?:declare\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/gm },
  { kind: 'type', re: /^(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm },
]

/** 解析 import 子句，把本地名写进 map（本地名 → 复现该 import 所需信息） */
function collectImports(code, into) {
  for (const m of code.matchAll(IMPORT_RE)) {
    const clause = m[1].trim()
    const mod = m[3]
    const typeOnly = /^import\s+type\s/.test(m[0])
    const braceAt = clause.indexOf('{')
    const head = (braceAt < 0 ? clause : clause.slice(0, braceAt)).replace(/,\s*$/, '').trim()
    const tail = braceAt < 0 ? '' : clause.slice(braceAt)
    if (head.startsWith('*')) {
      const ns = head.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/)
      if (ns) into.set(ns[1], { kind: 'namespace', module: mod, typeOnly })
    } else if (head) {
      into.set(head, { kind: 'default', module: mod, typeOnly })
    }
    for (const part of tail.replace(/[{}]/g, '').split(',')) {
      const p = part.trim()
      const named = p.match(/^(?:type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/)
      if (!named) continue
      into.set(named[2] ?? named[1], {
        kind: 'named',
        module: mod,
        orig: named[1],
        typeOnly: typeOnly || /^type\s/.test(p),
      })
    }
  }
}

/** 收集顶层声明名（局部名 → 'value' | 'type'） */
function collectDecls(code, into) {
  for (const { kind, re } of DECL_PATTERNS) {
    for (const m of code.matchAll(re)) if (!into.has(m[1])) into.set(m[1], kind)
  }
}

/** 把 import 描述还原成一条 import 语句 */
function renderImport(name, info) {
  const q = (s) => `'${s}'`
  const typeKw = info.typeOnly ? 'type ' : ''
  if (info.kind === 'namespace') return `import ${typeKw}* as ${name} from ${q(info.module)}`
  if (info.kind === 'default') return `import ${typeKw}${name} from ${q(info.module)}`
  const spec = info.orig === name ? name : `${info.orig} as ${name}`
  return `import ${typeKw}{ ${spec} } from ${q(info.module)}`
}

/* ────────────────────────── 单元构建 ────────────────────────── */

/**
 * 扫描 docs，产出编译单元。
 * 每页先汇总该页所有 ts 块的 import / 顶层声明，供「跨块补声明」使用。
 */
function collectUnits(docsDir) {
  const stats = {
    pages: 0,
    pagesWithTs: 0,
    tsBlocks: 0,
    tsxBlocks: 0,
    skipped: [],
    badFences: [],
  }
  const units = []
  for (const abs of walkMarkdown(docsDir)) {
    const rel = path.relative(ROOT, abs).split(path.sep).join('/')
    const blocks = extractBlocks(fs.readFileSync(abs, 'utf8'))
    stats.pages++
    const tsBlocks = blocks.filter((b) => b.lang === 'ts' || b.lang.startsWith('ts:'))
    stats.tsxBlocks += blocks.filter((b) => b.lang === 'tsx').length
    if (tsBlocks.length === 0) continue
    stats.pagesWithTs++

    const pageImports = new Map()
    const pageDecls = new Map()
    for (const b of tsBlocks) {
      collectImports(b.code, pageImports)
      collectDecls(b.code, pageDecls)
    }

    tsBlocks.forEach((block, i) => {
      stats.tsBlocks++
      const where = { rel, line: block.line, block: i + 1 }
      // ```ts:xxx 之类的写法不认（VitePress 的 lang 正则只截到 `:` 之前，容易变成静默漏检）→ 显式报错
      if (block.lang !== 'ts') {
        stats.badFences.push({ ...where, info: block.rawInfo })
        return
      }
      if (block.meta.split(/\s+/).includes(SKIP_TOKEN)) {
        stats.skipped.push(where)
        return
      }
      units.push({ ...where, code: block.code, pageImports, pageDecls })
    })
  }
  return { units, stats }
}

/** 为本单元生成前置声明：同页 import → 复现 import；同页局部声明 → 松散声明 */
function buildPrelude(unit) {
  const own = new Map()
  collectImports(unit.code, own)
  collectDecls(unit.code, own)
  // 只补「本块真的引用了」的名字：全量补会让同页一处坏 import 污染整页所有块的报错
  const referenced = (name) => new RegExp(`\\b${name}\\b`).test(unit.code)
  const lines = []
  for (const [name, info] of unit.pageImports) {
    if (own.has(name) || !referenced(name)) continue
    lines.push(renderImport(name, info))
  }
  for (const [name, kind] of unit.pageDecls) {
    if (own.has(name) || unit.pageImports.has(name) || !referenced(name)) continue
    // let 而非 const：片段里常用 `tasks = tasks.map(...)` 表达「宿主回写自己的数据」
    lines.push(`declare let ${name}: any`)
    if (kind === 'type') lines.push(`interface ${name} { [key: string]: any }`)
  }
  return lines
}

/* ────────────────────────── 编译 ────────────────────────── */

/**
 * 少量 workspace 包没被 docs 站安装（文档里是「pnpm add @oas-ui/ssr」的宿主视角），
 * 但它们是仓库内的真包、有真类型——直接用 paths 指到 dist 声明，而不是写 stub 假装。
 */
const EXTRA_PATHS = {
  '@oas-ui/ssr': ['packages/ssr/dist/index.d.ts'],
  '@oas-ui/ssr/polyfill': ['packages/ssr/dist/polyfill.d.ts'],
  '@oas-ui/nuxt/ssr': ['packages/nuxt/dist/ssr.d.ts'],
}

/** 把 EXTRA_PATHS 解析成绝对路径（tsconfig 在临时目录里，相对路径会指错） */
function extraPaths() {
  const out = {}
  for (const [spec, targets] of Object.entries(EXTRA_PATHS)) {
    out[spec] = targets.map((t) => path.join(ROOT, t).split(path.sep).join('/'))
  }
  return out
}

/** 读仓库 tsconfig.base.json，沿用其严格度（不复制一份会漂移的配置） */
function baseCompilerOptions() {
  const raw = fs.readFileSync(path.join(ROOT, 'tsconfig.base.json'), 'utf8')
  const json = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ''))
  const { types: _types, ...rest } = json.compilerOptions ?? {}
  return {
    ...rest,
    // 片段不是 Node 程序：不引 @types/node，只保留 DOM/ES lib（base 里已含 DOM/DOM.Iterable）
    types: [],
    noEmit: true,
    // 唯一放宽项：片段的回调参数类型来自宿主上下文（demo 元素、宿主数组一律 any），
    // 保留 noImplicitAny 只会逼所有片段补注解或整块 opt-out，性价比为负。其余 strict 项全开。
    noImplicitAny: false,
    paths: extraPaths(),
  }
}

function stubFiles() {
  if (!fs.existsSync(STUB_DIR)) return []
  return fs
    .readdirSync(STUB_DIR)
    .filter((f) => f.endsWith('.d.ts'))
    .sort()
    .map((f) => path.join(STUB_DIR, f))
}

/** 编译单元 → 落盘 → 跑 tsc → 解析诊断 */
function compileUnits(units, dir) {
  fs.mkdirSync(dir, { recursive: true })
  const files = []
  const byFile = new Map()
  for (const unit of units) {
    const prelude = buildPrelude(unit)
    const name = `${unit.rel
      .replace(/^packages\/docs\/docs\//, '')
      .replace(/\.md$/, '')
      .replace(/[^\w.-]+/g, '__')}__L${unit.line}.ts`
    const abs = path.join(dir, name)
    const body = [...prelude, unit.code, 'export {}'].join('\n')
    fs.writeFileSync(abs, `${body}\n`, 'utf8')
    files.push(abs)
    byFile.set(abs, { unit, preludeLines: prelude.length })
  }
  const stubs = stubFiles()
  const cfgPath = path.join(dir, 'tsconfig.json')
  fs.writeFileSync(
    cfgPath,
    `${JSON.stringify(
      { compilerOptions: baseCompilerOptions(), files: [...files, ...stubs].map((f) => f.split(path.sep).join('/')) },
      null,
      2,
    )}\n`,
    'utf8',
  )

  let output = ''
  let status = 0
  try {
    output = execFileSync(process.execPath, [TS_BIN, '-p', cfgPath, '--pretty', 'false'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (err) {
    status = err.status ?? 1
    output = `${err.stdout ?? ''}${err.stderr ?? ''}`
  }

  const diagnostics = []
  let current = null
  for (const raw of output.split(/\r?\n/)) {
    const m = raw.match(/^(.*)\((\d+),(\d+)\): (error|warning) (TS\d+): (.*)$/)
    if (m) {
      current = { file: m[1], line: Number(m[2]), col: Number(m[3]), severity: m[4], code: m[5], message: m[6] }
      diagnostics.push(current)
    } else if (current && /^\s+\S/.test(raw)) {
      current.message += ` ${raw.trim()}` // 多行错误信息续行
    } else {
      current = null
    }
  }
  return { diagnostics, byFile, files, status, output }
}

/** 诊断 → 人类可读报告（映射回 md 行号） */
function toReport(diagnostics, byFile) {
  return diagnostics.map((d) => {
    const hit = byFile.get(path.resolve(d.file))
    const head = `${d.code}: ${d.message}`
    if (!hit) return { text: `${d.file}:${d.line} → ${head}`, external: true }
    const { unit, preludeLines } = hit
    const codeLine = d.line - preludeLines
    const mdLine = unit.line + codeLine - 1
    return {
      rel: unit.rel,
      mdLine,
      block: unit.block,
      text: `${unit.rel}:${mdLine} 块 #${unit.block}（单元第 ${codeLine} 行）→ ${head}`,
      external: false,
    }
  })
}

/* ────────────────────────── 主流程 ────────────────────────── */

/** 跑一次全量校验；返回 { ok, stats, errors, warnings } */
function check({ docsDir = DOCS_DIR, keep = false } = {}) {
  const { units, stats } = collectUnits(docsDir)
  const dir = path.join(CACHE_DIR, `${process.pid}-${Date.now().toString(36)}`)
  const result = { ok: true, stats, errors: [], warnings: [], units: units.length }
  try {
    if (units.length > 0) {
      const { diagnostics, byFile, status, output } = compileUnits(units, dir)
      for (const r of toReport(diagnostics, byFile)) {
        if (r.external) result.warnings.push(r.text)
        else result.errors.push(r)
      }
      // fail closed：tsc 非零退出却没有可解析诊断（配置错、崩溃、版本不匹配）不能当通过
      if (status !== 0 && diagnostics.length === 0) {
        result.errors.push({
          rel: '(tsc)',
          mdLine: 0,
          block: 0,
          text: `tsc 退出码 ${status} 但无可解析诊断——原始输出：\n${output.trim().slice(0, 2000)}`,
        })
      }
    }
    if (stats.badFences.length > 0) {
      for (const b of stats.badFences) {
        result.errors.push({
          rel: b.rel,
          mdLine: b.line,
          block: b.block,
          text: `${b.rel}:${b.line} 块 #${b.block} → 围栏语言写作 \`\`\`${b.info}\`，本门禁只认 \`\`\`ts；opt-out 请用 \`\`\`ts ${SKIP_TOKEN}`,
        })
      }
    }
    result.ok = result.errors.length === 0
  } finally {
    if (!keep) fs.rmSync(dir, { recursive: true, force: true })
    else result.dir = dir
  }
  return result
}

function printSummary(result, { label = '[check:md-code]' } = {}) {
  const { stats } = result
  const skippedNote = stats.skipped.length > 0 ? `（跳过 ${stats.skipped.length} 块 ${SKIP_TOKEN}）` : ''
  const tsxNote = stats.tsxBlocks > 0 ? `；另 ${stats.tsxBlocks} 个 tsx 块不参与编译` : ''
  const base = `${stats.pagesWithTs} 页 / ${stats.tsBlocks} 个 ts 块 / ${result.units} 个编译单元${skippedNote}${tsxNote}`
  if (result.ok) {
    console.log(`${label} 代码块编译通过：${base}`)
  } else {
    console.error(`${label} 代码块编译失败 ${result.errors.length} 处（${base}）：`)
    for (const e of result.errors) console.error(`  ✗ ${e.text}`)
  }
  for (const w of result.warnings) console.warn(`  ! ${w}`)
}

/** 列出全部 opt-out 块（审「那些自证豁免的片段是否该修」用） */
function printOptOuts(stats) {
  if (stats.skipped.length === 0) {
    console.log('[check:md-code] 无 no-check 块')
    return
  }
  console.log(`[check:md-code] no-check 块 ${stats.skipped.length} 个：`)
  for (const s of stats.skipped) console.log(`  - ${s.rel}:${s.line} 块 #${s.block}`)
}

/* ────────────────────────── self-test ────────────────────────── */

const SELF_TEST_CASES = [
  {
    name: '合法片段（应绿）',
    md: ['```ts', 'const n: number = 1', 'const twice = [n, n].map((v) => v * 2)', '```'].join('\n'),
    expect: 'ok',
  },
  {
    name: '类型错误（应红）',
    md: ['```ts', "const n: number = 'nope'", '```'].join('\n'),
    expect: 'error',
    code: 'TS2322',
  },
  {
    name: 'strictNullChecks 生效：未收窄的空值（应红）',
    md: ['```ts', 'const maybe: string | null = null', 'const len: number = maybe.length', '```'].join('\n'),
    expect: 'error',
    code: 'TS18047',
  },
  {
    name: '放宽项自证：回调参数隐式 any 不报（唯一的 strict 放宽，应绿）',
    md: ['```ts', 'const read = (row) => row.id', 'export const id = read({ id: 1 })', '```'].join('\n'),
    expect: 'ok',
  },
  {
    name: 'noUncheckedIndexedAccess 生效：漏非空断言（应红）',
    md: ['```ts', "const rows: string[] = ['a']", 'const first: string = rows[0]', '```'].join('\n'),
    expect: 'error',
    code: 'TS2322',
  },
  {
    name: '第三方依赖缺 stub（应红）',
    md: ['```ts', "const mod = await import('not-installed-pkg')", 'export const v = mod', '```'].join('\n'),
    expect: 'error',
    code: 'TS2307',
  },
  {
    name: '第三方依赖有 stub（xlsx，应绿）',
    md: [
      '```ts',
      "const XLSX = await import('xlsx')",
      'const wb = XLSX.read(new ArrayBuffer(0), { cellDates: true })',
      'const ws = wb.Sheets[wb.SheetNames[0]!]!',
      'export const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1 })',
      '```',
    ].join('\n'),
    expect: 'ok',
  },
  {
    name: '宿主自备上下文（host-context.d.ts，应绿）',
    md: [
      '```ts',
      "const table = document.querySelector('oas-table')!",
      "table.setAttribute('sort-key', 'name')",
      "el.tasks = [{ id: 't1', name: 'A' }]",
      '```',
    ].join('\n'),
    expect: 'ok',
  },
  {
    name: '跨块引用同页 import（应绿）',
    md: [
      '```ts',
      "import { levelResources } from '@oas-ui/ui'",
      'export const moved = levelResources(resources, tasks, { scale: "day" })',
      '```',
      '',
      '```ts',
      'const again = levelResources(resources, tasks, { scale: "week" })',
      'export const n = again.length',
      '```',
    ].join('\n'),
    expect: 'ok',
  },
  {
    name: '真实包类型参与检查（TablePlugin 写错应红）',
    md: [
      '```ts',
      "import type { TablePlugin } from '@oas-ui/ui/data/table'",
      'export const p: TablePlugin = { name: 1 }',
      '```',
    ].join('\n'),
    expect: 'error',
    code: 'TS2322',
  },
  {
    name: 'opt-out：非法片段标 no-check（应绿且计入跳过）',
    md: ['```ts no-check', "const n: number = 'nope'", '```'].join('\n'),
    expect: 'ok',
    skipped: 1,
  },
  {
    name: 'opt-out 令牌写错（应红，不得静默放过）',
    md: ['```ts no-chek', "const n: number = 'nope'", '```'].join('\n'),
    expect: 'error',
    code: 'TS2322',
  },
  {
    name: '不支持的围栏写法 ts:no-check（应红并给出指引）',
    md: ['```ts:no-check', 'const n = 1', '```'].join('\n'),
    expect: 'error',
    code: '围栏语言',
  },
]

function selfTest() {
  const root = path.join(CACHE_DIR, `selftest-${process.pid}-${Date.now().toString(36)}`)
  const failures = []
  try {
    SELF_TEST_CASES.forEach((testCase, i) => {
      const docsDir = path.join(root, `case-${i}`)
      fs.mkdirSync(docsDir, { recursive: true })
      fs.writeFileSync(path.join(docsDir, 'case.md'), `${testCase.md}\n`, 'utf8')
      const result = check({ docsDir })
      const problems = []
      if (testCase.expect === 'ok' && !result.ok)
        problems.push(`期望通过，实际 ${result.errors.length} 处错误：${result.errors[0]?.text ?? ''}`)
      if (testCase.expect === 'error') {
        if (result.ok) problems.push('期望报错，实际通过')
        else if (testCase.code && !result.errors.some((e) => e.text.includes(testCase.code)))
          problems.push(`期望包含 ${testCase.code}，实际：${result.errors.map((e) => e.text).join(' | ')}`)
      }
      if (testCase.skipped !== undefined && result.stats.skipped.length !== testCase.skipped)
        problems.push(`期望跳过 ${testCase.skipped} 块，实际 ${result.stats.skipped.length}`)
      if (problems.length > 0) failures.push(`${testCase.name}：${problems.join('；')}`)
      const mark = problems.length === 0 ? '✓' : '✗'
      console.log(`  ${mark} ${testCase.name}`)
    })
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
  if (failures.length > 0) {
    console.error(`\n[check:md-code] self-test 失败 ${failures.length}/${SELF_TEST_CASES.length}：`)
    for (const f of failures) console.error(`  ✗ ${f}`)
    process.exit(1)
  }
  console.log(`\n[check:md-code] self-test 通过 ${SELF_TEST_CASES.length}/${SELF_TEST_CASES.length}`)
}

/* ────────────────────────── 入口 ────────────────────────── */

const argv = new Set(process.argv.slice(2))
if (argv.has('--self-test')) {
  selfTest()
} else {
  if (!fs.existsSync(DOCS_DIR)) {
    console.error(`[check:md-code] 未找到文档目录 ${path.relative(ROOT, DOCS_DIR)}`)
    process.exit(1)
  }
  if (!fs.existsSync(TS_BIN)) {
    console.error('[check:md-code] 未找到 typescript —— 先 pnpm install')
    process.exit(1)
  }
  // 片段里的 @oas-ui/* 走 Node 解析（不是 paths 硬指）：缺依赖时会退化成 TS2307 噪声，
  // 与其让使用者去猜，不如前置拦住并给出一条指令。
  if (!fs.existsSync(path.join(ROOT, 'packages/docs/node_modules/@oas-ui'))) {
    console.error('[check:md-code] 未找到 packages/docs/node_modules/@oas-ui —— 先 pnpm install')
    process.exit(1)
  }
  if (!fs.existsSync(path.join(ROOT, 'packages/ui/dist/types/index.d.ts'))) {
    console.error('[check:md-code] 未找到 workspace 包的 d.ts（packages/ui/dist/types）—— 先 pnpm build')
    process.exit(1)
  }
  const result = check({ keep: argv.has('--keep') })
  printSummary(result)
  if (argv.has('--list-opt-out')) printOptOuts(result.stats)
  if (result.dir) console.log(`[check:md-code] 临时编译目录保留在 ${path.relative(ROOT, result.dir)}`)
  if (!result.ok) process.exit(1)
}
