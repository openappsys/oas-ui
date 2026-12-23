/**
 * 组件 API 元数据扫描器（AST 级）。
 *
 * 从 `packages/ui/src/index.ts` 的副作用导入行拿到组件目录清单，
 * 对每个目录用 TypeScript Compiler API（typescript@7 原生 sync API）解析
 * `oas-*.ts` 类文件，抽取：
 *   - attrs：observedAttributes ∪ getAttr/hasAttr/injectValue 调用点
 *     （类型/默认值推断：`as XxxType` 强转别名、字面量第二实参的
 *     string/number/boolean 与默认值、hasAttr-only 的 boolean；表达式不硬算）
 *   - props：get/set 访问器（富类型 property，取 setter 形参注解）+ 公共字段类型注解
 *   - events：this.emit(...)（事件名自动加 oas- 前缀）+ new CustomEvent('oas-...')
 *   - slots：render() 模板字符串里的 <slot> / <slot name="...">，以及
 *     `template[slot="..."]` 子模板选择器引用（宿主侧命名插槽）
 *   - parts：模板里静态 `part="..."` 部件名 + 由 shadow 选择器静态推导的 visualProps
 *     （`:host([attr]) .part`、部件复合选择器上的 `[data-attr]` 镜像条件；仅保留公开属性名）
 *   - cssVars：组件出口 var(--oas-*) + 机器可读元数据：visibility（public/private，仅在
 *     组件内部选择器声明且未在 `:host` 暴露、又无文档说明的判 private）、derived + formula
 *     （默认值含 var()/calc()/color-mix() 派生表达式）、defaultToken（默认值直接引用的
 *     主题级 `--oas-*` token，唯一可解析时给出）
 * 产物：docs/api-manifest/<tag>.json（按组件拆分；另写 index.json 记录顺序）；遗留旧单文件 docs/api-manifest.json 会被清理。
 *
 * 用法：node scripts/api-docs/scan.mjs
 *
 * 容错：单个组件解析失败不中断整体，记入该组件 unresolved 数组并继续。
 * 推断不出来的（emit 变量事件名、条件 observedAttributes 等）一律标 unresolved，
 * 不编造。
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync } from 'node:fs'
import { join, relative, dirname, basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'

// TypeScript 7.1 将 `unstable/sync`、`unstable/ast` 转正为 `sync`、`ast` 并移除旧别名；
// 新路径优先、旧路径兜底，兼容仍按 7.0.x lockfile 安装的环境
const requireTs = createRequire(import.meta.url)
function loadTsSubpath(...specs) {
  for (const spec of specs) {
    try {
      return requireTs(spec)
    } catch (e) {
      if (e.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw e
    }
  }
  throw new Error(`TypeScript 子路径加载失败：${specs.join(' / ')}`)
}
const { API } = loadTsSubpath('typescript/sync', 'typescript/unstable/sync')
const tsast = loadTsSubpath('typescript/ast', 'typescript/unstable/ast')

// TypeScript 7.1 将快照创建从 updateSnapshot(params) 拆为 createSnapshot(params)
//（updateSnapshot 改为 (baseSnapshot, params) 双参）；按能力探测分派，兼容 7.0.x
function createProjectSnapshot(api, params) {
  if (typeof api.createSnapshot === 'function') return api.createSnapshot(params)
  return api.updateSnapshot(params)
}

const ROOT = process.cwd()
const UI_SRC = join(ROOT, 'packages', 'ui', 'src')
const OUT = join(ROOT, 'docs', 'api-manifest.json')
// per-component 输出目录（每组件一份 manifest 文件，原子提交 + 按组件门禁）
const OUT_DIR = join(ROOT, 'docs', 'api-manifest')

// ---------- cssVars：组件出口 var(--oas-*) 收割 ----------
// 出口 = 组件 CSS 里 var() 读取的自定义点。默认值取字面 fallback，无则取源码声明值。
// 排除：全局家族 token（NON_OUTLET_FAMILY）、动态前缀拼接（尾部 `-` / `${}`）、
// theme 定义的全局 token（组件自身作用域 `--<tag>-` 命名的除外）。theme 定义集用于排除判定。
const THEME_TOKENS = (() => {
  try {
    return new Set(
      [
        ...readFileSync(join(ROOT, 'packages', 'theme', 'index.css'), 'utf8').matchAll(/(--oas-[a-z0-9-]+)\s*[:{]/g),
      ].map((m) => m[1]),
    )
  } catch {
    return new Set()
  }
})()
const NON_OUTLET_FAMILY =
  /^--oas-(space|radius|font|ease|color|shadow|z|control-height|transition|line-height|touch-target)-/

/** `## API` 表格里 CSS 变量表头的规范化词表（与 gen.mjs 保持一致） */
const API_CSS_VAR_HEADERS = new Set(['css 变量', 'css variable', 'css variables', '变量', 'variable'])
const API_TAG_RE = /^oas-[a-z0-9-]+$/

/**
 * 从单页组件文档 markdown 的 `## API` 章节解析 CSS 变量表已列出的变量名。
 * 返回 `${tag}:${varName}` 集合（按 `### oas-xxx` 小节归属，缺省归属 primaryTag）。
 * 兼容生成态变量名后缀 `（派生）` / `(derived)`——只取首列里的 `--oas-*` 变量名本体。
 */
export function publishedCssVarsFromMarkdown(markdown, primaryTag) {
  const out = new Set()
  const lines = markdown.split(/\r?\n/)
  const isSeparator = (line) => /^\|[\s\-:|]+$/.test((line ?? '').trim())
  const splitRow = (line) => {
    const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
    return body.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim())
  }
  const normHeader = (cell) =>
    cell
      .replace(/^`+|`+$/g, '')
      .trim()
      .toLowerCase()
  let inApi = false
  let currentTag = API_TAG_RE.test(primaryTag ?? '') ? primaryTag : null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^##\s+/.test(line)) {
      inApi = /^##\s+API\b/.test(line.trim())
      continue
    }
    if (!inApi) continue
    const heading = /^###\s+(oas-[a-z0-9-]+)\s*$/.exec(line.trim())
    if (heading) {
      currentTag = heading[1]
      continue
    }
    if (!line.trim().startsWith('|') || !isSeparator(lines[i + 1])) continue
    const header = splitRow(line)
    i += 2 // 跳过表头行与分隔行
    const isCssVarTable = API_CSS_VAR_HEADERS.has(normHeader(header[0] ?? ''))
    const tag = currentTag
    while (i < lines.length && lines[i].trim().startsWith('|')) {
      if (isCssVarTable && !isSeparator(lines[i])) {
        const cells = splitRow(lines[i])
        const name = /(--oas-[a-z0-9-]+)/.exec(cells[0] ?? '')?.[1]
        if (name && tag) out.add(`${tag}:${name}`)
      }
      i++
    }
    i--
  }
  return out
}

/**
 * 已发布公开 CSS 变量集合（sticky-public：已发布契约绝不静默删榜），来源：
 * 1) docs/api-descriptions.{zh,en}.json 的 cssVars 说明键；
 * 2) 既有组件文档（zh/en components/*.md）`## API` CSS 变量表中已列出的变量名。
 * 命中集合的变量一律判 public；只有「无说明 + 未在既有 `## API` 表发布 + 仅内部非 `:host`
 * 选择器声明」才判 private。
 */
const PUBLISHED_CSS_VARS = (() => {
  const set = new Set()
  for (const file of ['api-descriptions.zh.json', 'api-descriptions.en.json']) {
    try {
      const data = JSON.parse(readFileSync(join(ROOT, 'docs', file), 'utf8'))
      for (const [tag, entry] of Object.entries(data)) {
        for (const name of Object.keys(entry?.cssVars ?? {})) set.add(`${tag}:${name}`)
      }
    } catch {
      // 语料缺失（如脱离主仓的最小夹具）不阻断扫描
    }
  }
  const docsDirs = [
    join(ROOT, 'packages', 'docs', 'docs', 'components'),
    join(ROOT, 'packages', 'docs', 'docs', 'en', 'components'),
  ]
  for (const dir of docsDirs) {
    let files = []
    try {
      files = readdirSync(dir).filter((f) => f.endsWith('.md'))
    } catch {
      continue
    }
    for (const file of files) {
      try {
        const md = readFileSync(join(dir, file), 'utf8')
        for (const key of publishedCssVarsFromMarkdown(md, `oas-${file.replace(/\.md$/, '')}`)) set.add(key)
      } catch {
        // 单文件读取失败不阻断扫描
      }
    }
  }
  return set
})()

/** 派生表达式判定：默认值含 var() / calc() / color-mix() 即视为派生 */
const DERIVED_FORMULA_RE = /\b(?:var|calc|color-mix)\(/

/** 掩掉注释与模板插值（保留等长换行），供 CSS 声明位置静态分析 */
function maskNonCss(source) {
  const chars = source.split('')
  // 块注释
  let i = 0
  while (i < chars.length) {
    if (chars[i] === '/' && chars[i + 1] === '*') {
      i += 2
      while (i < chars.length && !(chars[i] === '*' && chars[i + 1] === '/')) {
        if (chars[i] !== '\n') chars[i] = ' '
        i++
      }
      if (i < chars.length) {
        chars[i] = ' '
        if (chars[i + 1] === '/') chars[i + 1] = ' '
        i += 2
      }
      continue
    }
    // 模板字面量插值 `${ ... }`（花括号配平）
    if (chars[i] === '$' && chars[i + 1] === '{') {
      let depth = 0
      let j = i + 1
      for (; j < chars.length; j++) {
        if (chars[j] === '\n') continue
        if (chars[j] === '{') depth++
        else if (chars[j] === '}') {
          depth--
          if (depth === 0) break
        }
      }
      for (let k = i; k <= j && k < chars.length; k++) {
        if (chars[k] !== '\n') chars[k] = ' '
      }
      i = j + 1
      continue
    }
    i++
  }
  return chars.join('')
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 定位组件源码里某 `--oas-*` 变量的 CSS 声明位置（masked 源码上扫描）：
 * 返回 [{ selector, inHost, ambiguous }]——ambigruous 表示无法可靠判断所在规则（保守按公开处理）。
 */
function cssDeclarationContexts(masked, name) {
  const out = []
  const re = new RegExp(`${escapeRegExp(name)}\\s*:`, 'g')
  let m
  while ((m = re.exec(masked))) {
    const prev = masked[m.index - 1]
    if (prev && /[\w-]/.test(prev)) continue
    // 向前找未配对的 `{`（排除嵌套规则/块）
    let depth = 0
    let i = m.index - 1
    let brace = -1
    while (i >= 0) {
      const ch = masked[i]
      if (ch === '}') depth++
      else if (ch === '{') {
        if (depth === 0) {
          brace = i
          break
        }
        depth--
      }
      i--
    }
    if (brace === -1) {
      out.push({ selector: '', inHost: false, ambiguous: true })
      continue
    }
    // 取 `{` 前的选择器文本（截止到上一个语句边界或 300 字符）
    let j = brace - 1
    while (j >= 0 && j > brace - 300 && !/[;{}`]/.test(masked[j])) j--
    const selector = masked
      .slice(j + 1, brace)
      .replace(/\s+/g, ' ')
      .trim()
    if (!selector || selector.startsWith('@') || selector.startsWith(':root')) {
      out.push({ selector, inHost: false, ambiguous: true })
      continue
    }
    out.push({ selector, inHost: selector.includes(':host'), ambiguous: false })
  }
  return out
}

/**
 * 公开性判定（保守、可解释）：
 * - `--_` 前缀 → 内部约定私有；
 * - 已发布（文档语料有说明，或既有 `## API` 表已列出）→ public；
 * - 仅在组件内部选择器声明（没有任何 `:host` 声明）→ private；
 * - 纯 var() 出口（组件内未声明，靠 fallback/继承定制）或任一 `:host` 声明 → public。
 */
function cssVarVisibility(name, tag, maskedSource) {
  if (PUBLISHED_CSS_VARS.has(`${tag}:${name}`)) return 'public'
  if (/^--_/.test(name) || /^--oas-_/.test(name)) return 'private'
  const contexts = cssDeclarationContexts(maskedSource, name)
  if (contexts.length === 0) return 'public'
  return contexts.every((c) => !c.ambiguous && !c.inHost) ? 'private' : 'public'
}

/** 默认值直接引用的主题级 `--oas-*` token（仅当静态可唯一解析时返回） */
function resolveDefaultToken(value) {
  if (typeof value !== 'string') return undefined
  const refs = new Set([...value.matchAll(/var\((--oas-[a-z0-9-]+)/g)].map((m) => m[1]))
  const themeRefs = [...refs].filter((name) => THEME_TOKENS.has(name))
  return themeRefs.length === 1 ? themeRefs[0] : undefined
}

/** 给收割后的出口行补公开性 / 派生 / 公式 / 默认上游 token 元数据 */
function decorateCssVars(rows, tag, maskedSource) {
  return rows.map((row) => {
    const out = { name: row.name, default: row.default, visibility: cssVarVisibility(row.name, tag, maskedSource) }
    if (typeof row.default === 'string' && DERIVED_FORMULA_RE.test(row.default)) {
      out.derived = true
      out.formula = row.default
    }
    const defaultToken = resolveDefaultToken(row.default)
    if (defaultToken) out.defaultToken = defaultToken
    return out
  })
}

/** 从组件源码收割 var(--oas-*) 出口：[{ name, default }]（default = 字面 fallback 或源码声明值，无则 null） */
function extractCssVars(source, tag) {
  // 源码内自声明（--oas-x: <value>）→ 用作无 fallback 出口的默认值（取首处，通常是基态）
  const declared = new Map()
  for (const m of source.matchAll(/(--oas-[a-z0-9-]+)\s*:\s*([^;{}]+)/g)) {
    if (!declared.has(m[1])) declared.set(m[1], m[2].trim())
  }
  const selfPrefix = `--${tag}-`
  // fallback / 声明值原样收录（仅规范化空白）；无 fallback 且无声明 → null（表里显示 —）
  const normDefault = (v) => (v && v.trim() ? v.replace(/\s+/g, ' ').trim() : null)

  const out = []
  const seen = new Set()
  let i = source.indexOf('var(')
  while (i !== -1) {
    let j = i + 4
    while (j < source.length && /\s/.test(source[j])) j++
    const nm = /^(--oas-[a-z0-9-]+)/.exec(source.slice(j, j + 64))
    if (!nm) {
      i = source.indexOf('var(', i + 4)
      continue
    }
    const name = nm[1]
    j += name.length
    while (j < source.length && /\s/.test(source[j])) j++
    let fallback = null
    if (source[j] === ',') {
      // 平衡括号扫描：无论回退嵌套多深都能取全，不会因正则失配漏掉变量
      let k = j + 1
      let depth = 1
      const start = k
      while (k < source.length && depth > 0) {
        const ch = source[k]
        if (ch === '(') depth++
        else if (ch === ')') depth--
        if (depth === 0) break
        k++
      }
      fallback = source.slice(start, k).trim()
      j = k
    }
    i = source.indexOf('var(', j + 1)
    if (
      seen.has(name) ||
      NON_OUTLET_FAMILY.test(name) ||
      name.endsWith('-') ||
      (THEME_TOKENS.has(name) && !name.startsWith(selfPrefix))
    )
      continue
    seen.add(name)
    out.push({ name, default: normDefault(fallback) ?? normDefault(declared.get(name)) ?? null })
  }
  return decorateCssVars(collapseIndexRuns(out), tag, maskNonCss(source))
}

/**
 * 部件（`part="..."`）扫描 + 响应视觉属性（visualProps）静态推导。
 *
 * - part 名取模板里静态 `part="a b"` 字面量（含动态标签名 `<${tag} ...>`；含插值的 part 跳过）；
 * - visualProps = 公开属性（按组件 attrs 表过滤，`data-x` 镜像映射回属性 x）：
 *   1) `:host([size='sm']) .part类` / `:host([disabled]) [part='x']` / `::part(x)` 等宿主条件选择器；
 *   2) 部件自身复合选择器上的 `[data-x]` 镜像条件（如 `.bar[data-type='success']`）。
 *   只输出能静态解析为组件公开属性的名字，推导不出的不编造。
 */
function extractParts(source, attrs) {
  const masked = maskNonCss(source)
  const attrNames = new Set((attrs ?? []).map((a) => a.name))
  const partNames = new Set()
  const classToParts = new Map()

  // 模板元素：`part="..."` 与同元素 `class="..."` 建立类名 → 部件映射
  for (const m of masked.matchAll(/<[^<>]*?\bpart=(?:"([^"]*)"|'([^']*)')[^<>]*>/g)) {
    const raw = (m[1] ?? m[2] ?? '').trim()
    if (!raw) continue
    const parts = raw.split(/\s+/).filter(Boolean)
    if (!parts.length) continue
    for (const p of parts) partNames.add(p)
    const cm = /\bclass=(?:"([^"]*)"|'([^']*)')/.exec(m[0])
    if (cm) {
      for (const c of (cm[1] ?? cm[2] ?? '').split(/\s+/).filter(Boolean)) {
        if (!classToParts.has(c)) classToParts.set(c, new Set())
        for (const p of parts) classToParts.get(c).add(p)
      }
    }
  }
  // JS 动态创建元素上打的 part（如 createElement + setAttribute('part', 'highlight')）
  for (const m of masked.matchAll(/setAttribute\(\s*['"]part['"]\s*,\s*['"]([^'"]+)['"]\s*\)/g)) {
    for (const p of m[1].split(/\s+/).filter(Boolean)) partNames.add(p)
  }
  if (partNames.size === 0) return []

  const CSS_SELECTOR_SHAPE = /^[\w\s.#:\[\]()="'~>+*,-]+$/
  const TS_KEYWORD_RE = /(^|\s)(?:if|for|while|switch|catch|else|return|function|const|let|var|class|interface|type)\b/
  const visual = new Map()
  const addVisual = (part, attr) => {
    if (!partNames.has(part)) return
    if (!visual.has(part)) visual.set(part, new Set())
    visual.get(part).add(attr)
  }
  const mapAttrCondition = (name) => {
    if (attrNames.has(name)) return name
    if (name.startsWith('data-')) {
      const stripped = name.slice(5)
      if (attrNames.has(stripped)) return stripped
    }
    return null
  }
  const partsInSelector = (selector) => {
    const hit = new Set()
    for (const pm of selector.matchAll(/\[part=['"]?([\w-]+)['"]?\]/g)) hit.add(pm[1])
    for (const pm of selector.matchAll(/::part\(([\w-]+)\)/g)) hit.add(pm[1])
    for (const cm of selector.matchAll(/\.([a-zA-Z_][\w-]*)/g)) {
      for (const p of classToParts.get(cm[1]) ?? []) hit.add(p)
    }
    return hit
  }

  for (const m of masked.matchAll(/([^{};]+)\{/g)) {
    const selector = m[1].replace(/\s+/g, ' ').trim()
    if (!selector || selector.startsWith('@')) continue
    if (!CSS_SELECTOR_SHAPE.test(selector) || TS_KEYWORD_RE.test(selector)) continue

    if (selector.includes(':host')) {
      // 宿主条件：`:host([attr...])` 上的条件属性 → 选择器命中的部件
      const conditionAttrs = new Set()
      for (const hm of selector.matchAll(/:host\(([^)]*)\)/g)) {
        for (const am of hm[1].matchAll(/\[([a-zA-Z0-9_-]+)(?:=['"]?[^\]'"]*['"]?)?\]/g)) {
          const mapped = mapAttrCondition(am[1])
          if (mapped) conditionAttrs.add(mapped)
        }
      }
      if (!conditionAttrs.size) continue
      const targets = selector.replace(/:host\([^)]*\)/g, ' ')
      const hit = partsInSelector(targets)
      for (const p of hit) for (const a of conditionAttrs) addVisual(p, a)
      continue
    }

    // 内部镜像条件：含 `[data-x]`/`[attr]` 且同复合选择器落在部件元素上
    const compounds = selector.split(/\s*[>+~]\s*|\s+/).filter(Boolean)
    const mirrorAttrs = new Set()
    for (const compound of compounds) {
      const partHit = partsInSelector(compound)
      if (!partHit.size) continue
      for (const am of compound.matchAll(/\[([a-zA-Z0-9_-]+)(?:=['"]?[^\]'"]*['"]?)?\]/g)) {
        const mapped = mapAttrCondition(am[1])
        if (mapped) mirrorAttrs.add(mapped)
      }
    }
    if (!mirrorAttrs.size) continue
    for (const p of partsInSelector(selector)) for (const a of mirrorAttrs) addVisual(p, a)
  }

  return [...partNames]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => {
      const props = visual.get(name)
      return props?.size ? { name, visualProps: [...props].sort() } : { name }
    })
}

/**
 * 组件源闭包：类文件 + 其同目录相对导入的 `*-style.ts` 样式模块（样式拆分约定）+
 * 样式目录模块（约定：`style/` 目录 + `index.ts` 聚合再导出 base/features 等，
 * 如 table 的 style/index.ts——CSS 出口 var(--oas-*) 随之迁移，收割须覆盖目录内全部
 * .ts）。背景：组件样式可拆分到兄弟模块（命名约定 `<stem>-style.ts`，如 gantt 的
 * gantt-style.ts），CSS 出口（var(--oas-*)）随之迁移——收割须覆盖样式模块；
 * 其他同目录实现模块与跨目录导入不纳入（避免改变既有组件的出口口径）。
 * 拼接顺序 = 样式模块在前、类文件在后（与「样式位于类定义之前」的既有单文件
 * 布局一致，保障 default 取首处声明与 var() 出现序稳定）。
 */
function readComponentClosure(classFileAbs) {
  const seen = new Set()
  const parts = []
  const visit = (fileAbs) => {
    if (seen.has(fileAbs)) return
    seen.add(fileAbs)
    const text = readFileSync(fileAbs, 'utf8')
    for (const m of text.matchAll(/from '(\.\/[^']+\.js)'/g)) {
      const dep = join(dirname(fileAbs), m[1].replace(/\.js$/, '.ts'))
      if (!existsSync(dep)) continue
      if (basename(dep).endsWith('-style.ts')) {
        visit(dep)
        continue
      }
      // 样式目录聚合模块（./style/index.js）：目录内全部 .ts 纳入（相对导入按文件自身目录解析）
      if (basename(dep) === 'index.ts' && dirname(dep) !== dirname(fileAbs)) {
        for (const f of readdirSync(dirname(dep))
          .filter((n) => n.endsWith('.ts'))
          .sort()) {
          visit(join(dirname(dep), f))
        }
      }
    }
    parts.push(text)
  }
  visit(classFileAbs)
  return parts.join('\n')
}

/** 同前缀数字出口（-1/-2/...）≥3 个折叠为 `--x-{1..N}`，避免逐条刷屏 */
function collapseIndexRuns(rows) {
  const groups = new Map()
  const order = []
  for (const r of rows) {
    const m = /^(.*-)(\d+)$/.exec(r.name)
    if (!m) {
      order.push({ row: r })
      continue
    }
    if (!groups.has(m[1])) {
      groups.set(m[1], [])
      order.push({ run: m[1] })
    }
    groups.get(m[1]).push({ ...r, idx: Number(m[2]) })
  }
  const out = []
  for (const o of order) {
    if (!o.run) {
      out.push(o.row)
      continue
    }
    const g = groups.get(o.run)
    if (g.length < 3) {
      out.push(...g.map((r) => ({ name: r.name, default: r.default })))
      continue
    }
    const idx = g.map((r) => r.idx).sort((a, b) => a - b)
    out.push({ name: `${o.run}{${idx[0]}..${idx[idx.length - 1]}}`, default: null })
  }
  return out
}

// ---------- TS7 AST 常用节点 kind ----------
const K = tsast.SyntaxKind

const OBSERVED_GETTER = 'observedAttributes'

/** 全局约定属性：跨组件通用、属库级约定而非组件自身 API，一律不进 manifest / API 表
 *  （如全局禁用注入的组件级逃逸口 `disabled-skip`，由 config-provider 文档统一说明；
 *   标准全局属性 `dir`——书写方向，config-provider direction / 根级 dir 控制，
 *   RTL 批次起方向敏感组件观察它触发重判定，行为由 RTL 说明覆盖） */
const GLOBAL_CONVENTION_ATTRS = new Set(['disabled-skip', 'dir'])
const ATTR_HELPERS = new Set(['getAttr', 'hasAttr', 'injectValue', 'injectDisabled', 'intAttr'])

// 跨组件属性补充：AST 探不到的公开 attribute，显式登记（observed:false，不参与
// attributeChanged 联动）。两类来源：
//   1) 父组件读取子元素属性（如 oas-tabs 读 oas-tab-panel 的 badge/href）；
//   2) 纯 CSS 消费属性（组件 JS 无任何读取点，仅 :host([...]) 选择器/子组件转发）。
// 排除表：扫描误归属的属性（详见下方使用点注释）
const EXCLUDE_ATTRS = {
  'oas-title': ['size'],
  'oas-paragraph': ['size'],
}

// 插槽补录：模板字符串动态拼装/克隆通道导致 AST 探不到的 slot
const SUPPLEMENT_SLOTS = {
  'oas-select': ['template[slot="prefix"]', 'template[slot="suffix"]'],
}

const SUPPLEMENT_ATTRS = {
  // typography 工厂模式（createTypography 动态 getter）AST 探不到——全量登记（含 P2 新增 oas-text size）
  'oas-text': [
    'level',
    'type',
    'ellipsis',
    'copyable',
    'copy-text',
    'ellipsis-suffix',
    'actions-position',
    'line-clamp',
    'tag',
    'depth',
    'strong',
    'mark',
    'code',
    'underline',
    'delete',
    'italic',
    'align',
    'weight',
    'numeric',
    'size',
  ],
  'oas-title': [
    'level',
    'type',
    'ellipsis',
    'copyable',
    'copy-text',
    'ellipsis-suffix',
    'actions-position',
    'line-clamp',
    'tag',
    'depth',
    'strong',
    'mark',
    'code',
    'underline',
    'delete',
    'italic',
    'align',
    'weight',
    'numeric',
  ],
  'oas-paragraph': [
    'level',
    'type',
    'ellipsis',
    'copyable',
    'copy-text',
    'ellipsis-suffix',
    'actions-position',
    'line-clamp',
    'tag',
    'depth',
    'strong',
    'mark',
    'code',
    'underline',
    'delete',
    'italic',
    'align',
    'weight',
    'numeric',
  ],

  // href/target/rel/icon-only 由 oas-tabs 解析子面板读取（渲染为链接 tab/纯图标 tab）；
  // title 为悬停提示透传（tabs 读取后吸收到 tab 按钮，见 oas-tabs 的 titleCache 吸收通道）
  'oas-tab-panel': ['badge', 'icon', 'href', 'target', 'rel', 'icon-only', 'title'],
  // success 为纯 CSS 消费属性（无 getAttr/hasAttr），扫描正则探不到，人工补录
  'oas-pin-input': ['success'],
  // data-key 是 Vue 保留字 key 的规避通道（oas-table 读子列元素时双通道读取，扫描盲区）
  'oas-table-column': ['data-key'],
  // dir 为 RTL 判定消费（dir 观察在共享 direction 机制里，组件内无字面量调用点）
  'oas-marquee': ['dir'],
  // min/max/step 走 PASSTHROUGH_ATTRS 动态循环透传（无字面量 getAttr 调用点，扫描盲区）
  'oas-input': [
    'min',
    'max',
    'step',
    'autocomplete',
    'inputmode',
    'minlength',
    'spellcheck',
    'enterkeyhint',
    'pattern',
    // name 走 form-associated 动态镜像（无字面量调用点）
    'name',
  ],
  // check-all 由 oas-checkbox-group 读子项（全选联动标记）；label-position 为纯 CSS 消费
  'oas-checkbox': ['check-all', 'label-position'],
  // label-position 为纯 CSS 消费属性（:host([label-position='start']) 镜像布局）
  'oas-radio': ['label-position'],
  // no-collapse 由父组件 oas-collapse 读子项（强锁展开态）
  'oas-collapse-item': ['no-collapse'],
}

// ---------- 组件目录清单：ui/src/index.ts 的副作用导入行 ----------
function listComponentDirs() {
  const idx = readFileSync(join(UI_SRC, 'index.ts'), 'utf8')
  const dirs = []
  for (const line of idx.split('\n')) {
    const m = line.match(/^import '\.\/(.+)\/index\.js'/)
    if (m) dirs.push(m[1].replace(/\\/g, '/'))
  }
  // 独立子路径组件（显式清单）：注册 custom element 但**不进全量入口 src/index.ts**
  // （tree-shaking 边界即批次边界——消费方显式 `@oas-ui/ui/<子路径>` 按需引入），
  // API 扫描清单在此补齐，保证 manifest / api:gen 门禁链与全量入口解耦。
  // 新批次增补独立子路径组件时同步维护本清单。
  const EXTRA_COMPONENT_DIRS = ['data/map/drill', 'data/map/points']
  for (const dir of EXTRA_COMPONENT_DIRS) {
    if (!dirs.includes(dir)) dirs.push(dir)
  }
  return dirs
}

// ---------- 通用 AST 遍历 ----------
function walk(node, fn) {
  if (!node) return
  fn(node)
  node.forEachChild((c) => walk(c, fn))
}

// 字符串字面量 / 模板字面量取原始值
function litText(node) {
  if (!node) return undefined
  if (node.kind === K.StringLiteral || node.kind === K.NoSubstitutionTemplateLiteral) return node.text
  return undefined
}

// 取节点源码文本（单行压缩，用于 default / detail 等）
function srcText(node) {
  if (!node) return undefined
  return node.getText().replace(/\s+/g, ' ').trim()
}

// ---------- 目录 index.ts：收集 customElements.define 的 tag -> className ----------
// 覆盖两种形式：
//   1) customElements.define('oas-x', OASX)
//   2) layout：for (const [tag, cls] of [['oas-layout', OASLayout], ...]) define(tag, cls)
function collectDefines(sourceFile) {
  const out = []
  const push = (tag, cls) => {
    if (out.some((o) => o.tag === tag)) return
    out.push({ tag, cls })
  }
  walk(sourceFile, (n) => {
    // 直接 define('oas-x', OASX)
    if (n.kind === K.CallExpression) {
      const callee = n.expression
      if (
        callee &&
        callee.kind === K.PropertyAccessExpression &&
        callee.name?.text === 'define' &&
        callee.expression?.text === 'customElements' &&
        n.arguments?.length >= 2
      ) {
        const tag = litText(n.arguments[0])
        const clsNode = n.arguments[1]
        if (tag && clsNode && clsNode.kind === K.Identifier) push(tag, clsNode.text)
      }
    }
    // 数组字面量对：['oas-layout', OASLayout]（layout 的 for-of 初始数组）
    if (n.kind === K.ArrayLiteralExpression) {
      for (const el of n.elements || []) {
        if (el.kind === K.ArrayLiteralExpression && el.elements?.length === 2) {
          const tag = litText(el.elements[0])
          const clsNode = el.elements[1]
          if (tag && tag.startsWith('oas-') && clsNode && clsNode.kind === K.Identifier) {
            push(tag, clsNode.text)
          }
        }
      }
    }
  })
  return out
}

// ---------- 类文件解析 ----------
// 每个组件目录：oas-*.ts（类文件）+ 测试 + index.ts
function listClassFiles(dirAbs) {
  if (!existsSync(dirAbs)) return []
  return readdirSync(dirAbs)
    .filter((f) => /^oas-.*\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f))
    .map((f) => join(dirAbs, f))
}

// 找到 className 对应的类：
//   1) 直接 `class OASX extends OASElement` 声明
//   2) `export const OASX = factory(...)` 工厂创建类（如 typography 的 createTypography），
//      返回工厂内部 `class ... extends OASElement` 的声明节点
// 返回值：{ node, factoryCall?, factoryFn? }
function findClassNode(sourceFile, className) {
  let found = null
  walk(sourceFile, (n) => {
    if (found) return
    if (n.kind === K.ClassDeclaration && n.name?.text === className) {
      found = { node: n }
      return
    }
    // const OASX = factoryCall(...)：定位工厂函数内部返回的类
    if (
      n.kind === K.VariableDeclaration &&
      n.name?.kind === K.Identifier &&
      n.name.text === className &&
      n.initializer?.kind === K.CallExpression
    ) {
      const factoryName = n.initializer.expression?.text
      if (factoryName) {
        let factoryFn = null
        walk(sourceFile, (m) => {
          if (factoryFn) return
          if (m.kind === K.FunctionDeclaration && m.name?.text === factoryName) factoryFn = m
        })
        if (factoryFn) {
          let inner = null
          walk(factoryFn, (m) => {
            if (inner) return
            if (m.kind === K.ClassDeclaration && m.name?.text) inner = m
          })
          if (inner) found = { node: inner, factoryCall: n.initializer, factoryFn }
        }
      }
    }
  })
  return found
}

/** 类是否直接声明 observedAttributes getter（组装类自身不声明时需回退基类） */
function hasObservedGetter(cls) {
  return (cls.members || []).some((m) => m.kind === K.GetAccessor && m.name?.text === 'observedAttributes')
}

/** 解析类声明中的 extends 基类（同目录类文件）；用于组装类（星骨架+index 组装）的 API 承载回退 */
function resolveApiBase(cls, dirAbs, project, fromFile, visited = new Set()) {
  const ext = (cls.heritageClauses || []).find((h) => h.token === K.ExtendsKeyword)
  const baseName = ext?.types?.[0]?.expression?.text
  if (!baseName || visited.has(baseName)) return null
  visited.add(baseName)
  const rel = (f) => relative(ROOT, f).replace(/\\/g, '/')
  // TS 7.1 的 program.getSourceFile 不再接受 cwd 相对路径（7.0 可），统一转绝对路径
  if (fromFile) fromFile = resolve(fromFile)
  // 1) import 声明来源（跨目录基类，如 dropdown-item ← menu-item）：比全仓扫描快且准
  if (fromFile) {
    let src = ''
    try {
      const sf = project.program.getSourceFile(fromFile)
      src = sf?.getText ? sf.getText() : readFileSync(fromFile, 'utf8')
    } catch {
      src = ''
    }
    for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      const names = m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0])
      if (!names.includes(baseName)) continue
      const spec = m[2]
      if (!spec.startsWith('.')) break // 外部包基类（如 OASElement），不在本仓，走同目录兜底
      const abs = join(dirname(fromFile), spec.replace(/\.js$/, '.ts'))
      if (!existsSync(abs)) break
      const sf = project.program.getSourceFile(abs)
      const hit = sf ? findClassNode(sf, baseName) : null
      if (!hit) break
      if (hasObservedGetter(hit.node)) return { node: hit.node, file: rel(abs) }
      // 基类自身仍是空壳（extends 更上层基类）→ 递归上溯，失败则用该层基类兜底
      const up = resolveApiBase(hit.node, dirAbs, project, abs, visited)
      return up ?? { node: hit.node, file: rel(abs) }
    }
  }
  // 2) 同目录类文件兜底（组装类基类，如 OASTableBase 定义于同目录）
  for (const fileAbs of listClassFiles(dirAbs)) {
    const sf = project.program.getSourceFile(fileAbs)
    if (!sf) continue
    const hit = findClassNode(sf, baseName)
    if (hit) return { node: hit.node, file: rel(fileAbs) }
  }
  return null
}

// ---------- observedAttributes 提取 ----------
// 支持返回数组字面量；条件表达式尝试求值（如 typography sizeEnabled——经解构别名回溯来源键 size）：
//   - 条件为标识符，工厂调用第 2 实参对象字面量含该属性（布尔字面量）
//   - 否则查工厂函数体内解构默认值（const { levels = false } = options）
// 仍无法求值则并集 + unresolved
function evalCondBoolean(cond, factoryCall, factoryFn) {
  if (!cond) return undefined
  if (cond.kind === K.TrueKeyword) return true
  if (cond.kind === K.FalseKeyword) return false
  if (cond.kind !== K.Identifier) return undefined
  const name = cond.text
  // 解构别名解析（const { size: sizeEnabled = false } = options）：条件变量 sizeEnabled
  // 的真实来源键是 size——先按来源键查工厂实参，实参缺席才回落解构默认值
  // （旧实现按本地名查不到实参键，直接取默认值 → 别名场景恒判默认，typography size 实抓）
  let sourceKey = name
  let destructureDefault = undefined
  if (factoryFn) {
    walk(factoryFn, (n) => {
      if (n.kind === K.VariableDeclaration && n.name?.kind === K.ObjectBindingPattern) {
        for (const el of n.name.elements || []) {
          if (el.name?.text === name) {
            if (el.propertyName?.text) sourceKey = el.propertyName.text
            if (el.initializer?.kind === K.TrueKeyword) destructureDefault = true
            else if (el.initializer?.kind === K.FalseKeyword) destructureDefault = false
          }
        }
      }
    })
  }
  // 1) 工厂调用对象字面量中的属性（按来源键）
  const opts = factoryCall?.arguments?.[1]
  if (opts && opts.kind === K.ObjectLiteralExpression) {
    const prop = (opts.properties || []).find((p) => p.name?.text === sourceKey)
    if (prop?.initializer?.kind === K.TrueKeyword) return true
    if (prop?.initializer?.kind === K.FalseKeyword) return false
  }
  // 2) 工厂函数解构默认值（实参缺席时）
  if (destructureDefault !== undefined) return destructureDefault
  return undefined
}

function resolveArrayExpr(expr, unresolved, factoryCall, factoryFn) {
  if (!expr) return []
  if (expr.kind === K.ArrayLiteralExpression) {
    return (expr.elements || []).map(litText).filter(Boolean)
  }
  if (expr.kind === K.ParenthesizedExpression) {
    return resolveArrayExpr(expr.expression, unresolved, factoryCall, factoryFn)
  }
  if (expr.kind === K.ConditionalExpression) {
    const val = evalCondBoolean(expr.condition, factoryCall, factoryFn)
    if (val === true) return resolveArrayExpr(expr.whenTrue, unresolved, factoryCall, factoryFn)
    if (val === false) return resolveArrayExpr(expr.whenFalse, unresolved, factoryCall, factoryFn)
    const a = resolveArrayExpr(expr.whenTrue, unresolved, factoryCall, factoryFn)
    const b = resolveArrayExpr(expr.whenFalse, unresolved, factoryCall, factoryFn)
    const note = `observedAttributes 为条件表达式（${srcText(expr.condition)}），无法求值，取两分支并集，需人工核对`
    if (!unresolved.includes(note)) unresolved.push(note)
    return [...new Set([...a, ...b])]
  }
  unresolved.push(`observedAttributes 返回值不是数组字面量（${srcText(expr)}）`)
  return []
}

function getObservedAttributes(cls, unresolved, factoryCall, factoryFn) {
  const getter = (cls.members || []).find((m) => m.kind === K.GetAccessor && m.name?.text === OBSERVED_GETTER)
  if (!getter || !getter.body) return []
  const ret = (getter.body.statements || []).find((s) => s.kind === K.ReturnStatement)
  return resolveArrayExpr(ret?.expression, unresolved, factoryCall, factoryFn)
}

// ---------- attrs：observed ∪ helper 调用点 ----------
// 类型/默认值推断（只做可靠的，宁可不猜）：
//   - `as XxxType` 强转（如 getAttr('type','default') as ButtonType）→ type 取别名，优先
//   - 仅出现在 hasAttr('x') 调用点（无 getAttr/injectValue）→ type: boolean
//   - getAttr/injectValue('x', 字面量) → type 按字面量类型（string/number/boolean），
//     default 填字面量（字符串字面量去引号、数字/布尔取原文）
//   - 第二实参是表达式（三元、函数调用、String(X)、标识符）→ default 保持省略
//     （gen 渲染 —，不硬算）
//   - attr 有同名 prop 时不做类型推断（prop 类型更富，gen 回退用 prop 类型）
function extractAttrs(cls, observed, propNames) {
  // 中间结构：name -> { type?, default?, observed, has, get, inferTypes }
  const map = new Map()
  for (const name of observed) map.set(name, { name, observed: true, has: false, get: false, inferTypes: [] })

  walk(cls, (n) => {
    if (n.kind !== K.CallExpression) return
    const callee = n.expression
    if (!callee || callee.kind !== K.PropertyAccessExpression || callee.expression?.kind !== K.ThisKeyword) return
    const helper = callee.name?.text
    if (!ATTR_HELPERS.has(helper)) return

    // `this.injectDisabled()` 读取自身 disabled 属性（config-provider 全局禁用注入判定点），
    // 无参调用；等价于 hasAttr('disabled') → 把 disabled 标记为 boolean attr，保住类型推断
    if (helper === 'injectDisabled') {
      let entry = map.get('disabled')
      if (!entry) {
        entry = { name: 'disabled', observed: false, has: false, get: false, inferTypes: [] }
        map.set('disabled', entry)
      }
      entry.has = true
      return
    }

    const nameNode = n.arguments?.[0]
    const name = litText(nameNode)
    if (!name) return // 非字面量首参（动态 attr 名），无法静态提取

    let entry = map.get(name)
    if (!entry) {
      entry = { name, observed: false, has: false, get: false, inferTypes: [] }
      map.set(name, entry)
    }
    const isHas = helper === 'hasAttr'
    if (isHas) entry.has = true
    else entry.get = true
    // intAttr（各组件私有的 number 读取器）：按 getter 计并推 number
    if (helper === 'intAttr') entry.inferTypes.push('number')

    // type：`as XxxType` 强转（如 getAttr('type','default') as ButtonType），优先于字面量推断
    const parent = n.parent
    if (parent && parent.kind === K.AsExpression && parent.type) {
      const t = srcText(parent.type)
      if (t) entry.type = t
    }
    if (isHas || !n.arguments?.[1]) return
    const dArg = n.arguments[1]
    // default：仅字面量第二实参取值；表达式/标识符不写（gen 渲染 —）
    const lit = litText(dArg)
    if (lit !== undefined) {
      entry.default = lit
    } else if (dArg.kind === K.NumericLiteral || dArg.kind === K.TrueKeyword || dArg.kind === K.FalseKeyword) {
      entry.default = dArg.text
    }
    // 字面量 → 可推断类型
    if (dArg.kind === K.StringLiteral || dArg.kind === K.NoSubstitutionTemplateLiteral) {
      entry.inferTypes.push('string')
    } else if (dArg.kind === K.NumericLiteral) {
      entry.inferTypes.push('number')
    } else if (dArg.kind === K.TrueKeyword || dArg.kind === K.FalseKeyword) {
      entry.inferTypes.push('boolean')
    }
  })

  // 类型收尾：as 强转 > 字面量推断（多调用点同类型才采纳）> hasAttr-only boolean。
  // 有同名 prop 的 attr 不推断（prop 类型更富，gen 回退用 prop 类型，不拿 string 遮蔽）；
  // attr(kebab) 与 prop(camel) 需规范化互配：model-value ↔ modelValue
  for (const entry of map.values()) {
    if (entry.type !== undefined) continue
    const camel = entry.name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    if (propNames?.has(entry.name) || propNames?.has(camel)) continue
    const uniq = [...new Set(entry.inferTypes)]
    if (uniq.length === 1) entry.type = uniq[0]
    else if (entry.has && !entry.get) entry.type = entry.name.startsWith('aria-') ? 'string' : 'boolean'
  }

  // 排序：observed 在前（按声明顺序），非 observed 在后
  const observedOrder = new Map(observed.map((name, i) => [name, i]))
  return (
    [...map.values()]
      .filter(({ name }) => !GLOBAL_CONVENTION_ATTRS.has(name))
      // data-* 前缀是 HTML 规范保留的内部数据通道（组件间下发/状态镜像），
      // 不是公开 API，一律不进 API 表（全库现状零依赖，纯防御性过滤）
      .filter(({ name }) => !name.startsWith('data-'))
      .sort((a, b) => {
        const ao = a.observed ? (observedOrder.get(a.name) ?? 0) : 1e9
        const bo = b.observed ? (observedOrder.get(b.name) ?? 0) : 1e9
        return ao - bo
      })
      .map(({ name, type, default: def, observed }) => {
        // 按 { name, type?, default?, observed } 顺序输出
        const item = { name }
        if (type !== undefined) item.type = type
        if (def !== undefined) item.default = def
        item.observed = observed
        return item
      })
  )
}

// ---------- props：get/set 访问器 + 公共字段 ----------
// type 优先取 setter 形参类型注解（如 set columns(value: TableColumn[] | string)），
// 无 setter 时取 getter 返回类型；公共字段（如 tree 的 `load?: (payload) => void`）
// 取字段类型注解（非 static/private/protected 且带注解才抓，不猜）。
//
// default（只抓可靠字面量初始值，表达式/标识符/函数调用/对象/null 一律不抓）：
//   1) 字段声明初始值字面量（如 `private _items: unknown[] = []` → "[]"；
//      `load?: ... = undefined` 不抓；`action: ToastAction | null = null` 不抓）
//   2) getter 返回 backing field 引用（`return this._options` / `this.data.slice()` /
//      `[...this._files]`）时，追踪该字段的字面量初始值（如 virtual-list 的
//      `get items() { return this.data.slice() }` + `private data: unknown[] = []` → "[]"）
// 宁可不抓不可错抓：非字面量初始值（标识符 DEFAULT_DURATION、对象 {}、null）保持省略。
// 成员声明的前导 JSDoc 是否含 @apiProperty 标记（公开 property 通道的显式声明）。
// getFullText 含前导 trivia（注释/空白），取最后一个 JSDoc 块判定，避免误配更早的注释。
function hasApiPropFlag(member) {
  const full = typeof member.getFullText === 'function' ? member.getFullText() : member.getText()
  const start = full.lastIndexOf('/**')
  if (start === -1) return false
  return full.slice(start).includes('@apiProperty')
}

function extractProps(cls) {
  const propMap = new Map() // name -> { name, setType?, getType?, default?, api? }

  // backing fields：类内字段声明 → 初始值节点（含 private，供 getter 默认值追踪）
  const fieldInit = new Map()
  for (const m of cls.members || []) {
    if (m.kind === K.PropertyDeclaration && m.name?.text && m.initializer) {
      fieldInit.set(m.name.text, m.initializer)
    }
  }

  for (const m of cls.members || []) {
    // 静态成员（observedAttributes 等）与普通方法不作 props
    const mods = (m.modifiers || []).map((x) => x.kind)
    if (mods.includes(K.StaticKeyword)) continue
    if (m.kind !== K.GetAccessor && m.kind !== K.SetAccessor && m.kind !== K.PropertyDeclaration) continue
    const name = m.name?.text
    if (!name || name === OBSERVED_GETTER) continue

    const isAccessor = m.kind === K.GetAccessor || m.kind === K.SetAccessor
    // 私有/受保护成员一律不进 props（accessor 与公共字段同样过滤）
    if (mods.includes(K.PrivateKeyword) || mods.includes(K.ProtectedKeyword)) continue
    // ES 私有字段（#field）：无 private 修饰符，靠 AST 节点类型识别——不进 props
    //（曾漏判导致组件内部 # 私有字段被当成公共 prop 写进 manifest，api:check stale）
    if (m.name?.kind === K.PrivateIdentifier) continue
    // 公共字段：无类型注解不猜
    if (!isAccessor) {
      if (!m.type) continue
    }
    let entry = propMap.get(name)
    if (!entry) {
      entry = { name }
      propMap.set(name, entry)
    }
    // @apiProperty 标记：getter/setter 任一声明即视为该 property 公开
    if (hasApiPropFlag(m)) entry.api = true

    if (isAccessor) {
      if (m.kind === K.SetAccessor) {
        entry.setType = m.parameters?.[0]?.type ? srcText(m.parameters[0].type) : undefined
      } else if (m.type) {
        entry.getType = srcText(m.type)
      }
      // getter：追踪 backing field 引用 → 该字段的字面量初始值作为默认值
      if (m.kind === K.GetAccessor) {
        const ret = (m.body?.statements || []).find((s) => s.kind === K.ReturnStatement)
        const field = getterBackingField(ret?.expression)
        if (field && fieldInit.has(field)) {
          const def = literalDefault(fieldInit.get(field))
          if (def !== undefined) entry.default = def
        }
      }
      continue
    }

    // 公共字段（带类型注解）：property setter 之外的另一类 property 通道
    const t = srcText(m.type)
    if (!t) continue
    if (!entry.setType) entry.setType = t
    // 字段声明初始值字面量 → 默认值（表达式/标识符/null 不抓）
    const def = literalDefault(m.initializer)
    if (def !== undefined) entry.default = def
  }
  const props = []
  for (const p of propMap.values()) {
    const item = { name: p.name }
    const type = p.setType ?? p.getType
    if (type) item.type = type
    if (p.default !== undefined) item.default = p.default
    if (p.api) item.api = true
    props.push(item)
  }
  return props
}

// ---------- methods：公开方法（有 JSDoc 的 public method；生命周期/事件处理器排除） ----------
const METHOD_EXCLUDE = new Set([
  'connectedCallback',
  'disconnectedCallback',
  'attributeChangedCallback',
  'render',
  'update',
  'hydrate',
  'bind',
  'requestUpdate',
])

function methodDoc(member) {
  const full = typeof member.getFullText === 'function' ? member.getFullText() : member.getText()
  const start = full.lastIndexOf('/**')
  if (start === -1) return ''
  const block = full.slice(start)
  if (block.includes('@internal')) return ''
  const lines = block
    .replace(/^\/\*\*?/, '')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*\*\s?/, '')
        .replace(/\s*\*\/\s*$/, '')
        .trim(),
    )
    .filter((line) => line !== '' && !line.startsWith('@'))
  return lines[0] ?? ''
}

function extractMethods(cls) {
  const out = []
  for (const m of cls.members || []) {
    if (m.kind !== K.MethodDeclaration) continue
    const mods = (m.modifiers || []).map((x) => x.kind)
    if (mods.includes(K.StaticKeyword) || mods.includes(K.PrivateKeyword) || mods.includes(K.ProtectedKeyword)) continue
    const name = m.name?.text
    if (!name || METHOD_EXCLUDE.has(name) || name.startsWith('_') || /^(on|handle)[A-Z]/.test(name)) continue
    const description = methodDoc(m)
    if (!description) continue
    const params = (m.parameters || []).map((p) => {
      const paramName = p.name?.getText?.() ?? 'arg'
      const type = srcText(p.type) ?? 'unknown'
      return `${paramName}${p.questionToken ? '?' : ''}: ${type}`
    })
    const ret = srcText(m.type) ?? 'void'
    out.push({ name, signature: `${name}(${params.join(', ')}): ${ret}`, description })
  }
  return out
}

// getter 返回表达式 → backing field 字段名（无则不返回）：
//   `return this.X`、`return this.X.slice()`、`return [...this.X]`
function getterBackingField(retExpr) {
  if (!retExpr) return undefined
  // return this.X
  if (retExpr.kind === K.PropertyAccessExpression && retExpr.expression?.kind === K.ThisKeyword && retExpr.name?.text) {
    return retExpr.name.text
  }
  // return this.X.slice() / this.X.map(...) 等：this.X 上的方法调用
  if (retExpr.kind === K.CallExpression) {
    const callee = retExpr.expression
    if (
      callee?.kind === K.PropertyAccessExpression &&
      callee.expression?.kind === K.PropertyAccessExpression &&
      callee.expression.expression?.kind === K.ThisKeyword &&
      callee.expression.name?.text
    ) {
      return callee.expression.name.text
    }
  }
  // return [...this.X]：数组展开复制
  if (retExpr.kind === K.ArrayLiteralExpression) {
    const els = retExpr.elements || []
    if (els.length === 1 && els[0]?.kind === K.SpreadElement) {
      const spread = els[0].expression
      if (
        spread?.kind === K.PropertyAccessExpression &&
        spread.expression?.kind === K.ThisKeyword &&
        spread.name?.text
      ) {
        return spread.name.text
      }
    }
  }
  return undefined
}

// 字面量初始值 → 默认值文本（只抓 [] / '' / 0 / false / true / 数字 / 字符串）。
// 非字面量（标识符、函数调用、对象字面量 {}、null、undefined、含元素数组）一律不抓。
function literalDefault(node) {
  if (!node) return undefined
  // 空数组字面量（非空数组元素含表达式风险，宁可不抓）
  if (node.kind === K.ArrayLiteralExpression) {
    if ((node.elements || []).length === 0) return '[]'
    return undefined
  }
  if (node.kind === K.StringLiteral || node.kind === K.NoSubstitutionTemplateLiteral) return node.text
  if (node.kind === K.NumericLiteral) return node.text
  if (node.kind === K.TrueKeyword) return 'true'
  if (node.kind === K.FalseKeyword) return 'false'
  return undefined
}

// ---------- events：emit / new CustomEvent ----------
function extractEvents(cls, unresolved) {
  const events = []
  const seen = new Set()
  // 同一事件多处 emit 且 detail 不同的：合并为联合类型（A | B），避免漏报分支（如 menubar action/radio）
  // 组件间内部协议信号（非宿主 API，如 checkbox 子项→组的 limit-blocked 转发）不进公共 API 表
  const INTERNAL_EVENTS = new Set(['oas-collapse-item-click'])
  const variants = new Map() // name -> Set<detailText>
  const add = (name, detail) => {
    if (INTERNAL_EVENTS.has(name)) return
    if (!variants.has(name)) variants.set(name, new Set())
    if (detail) variants.get(name).add(detail)
  }
  const flush = () => {
    for (const [name, set] of variants) {
      if (seen.has(name)) continue
      seen.add(name)
      const item = { name }
      const list = [...set]
      if (list.length > 0) item.detail = list.length > 1 ? list.join(' | ') : list[0]
      events.push(item)
    }
    variants.clear()
  }

  walk(cls, (n) => {
    if (n.kind === K.NewExpression && n.expression?.text === 'CustomEvent') {
      const nameNode = n.arguments?.[0]
      const name = litText(nameNode)
      if (name) add(name) // CustomEvent 首参已是 oas- 前缀（如 oas-tag 的 oas-close）
      return
    }
    if (n.kind !== K.CallExpression) return
    const callee = n.expression
    if (
      !callee ||
      callee.kind !== K.PropertyAccessExpression ||
      callee.name?.text !== 'emit' ||
      callee.expression?.kind !== K.ThisKeyword
    )
      return
    const nameNode = n.arguments?.[0]
    const name = litText(nameNode)
    if (name) {
      // detail：第二实参源码文本；变量则省略
      let detail
      const dArg = n.arguments?.[1]
      if (dArg && dArg.kind !== K.Identifier) detail = srcText(dArg)
      add(`oas-${name}`, detail)
      return
    }
    // 非字面量事件名：emit(action)（modal/drawer）、emit(this.x ? 'a' : 'b')
    if (nameNode && nameNode.kind === K.Identifier) {
      // 回溯：找该标识符在所在方法参数上的联合类型注解（如 close(action: 'ok' | 'cancel')）
      const fn = enclosingFunctionLike(n)
      const param = fn?.parameters?.find((p) => p.name?.text === nameNode.text)
      const t = param?.type
      if (t && t.kind === K.UnionType) {
        const names = (t.types || [])
          .filter((x) => x.kind === K.LiteralType && x.literal?.kind === K.StringLiteral)
          .map((x) => x.literal.text)
        if (names.length) {
          for (const ev of names) add(`oas-${ev}`)
          return
        }
      }
      unresolved.push(`emit(${nameNode.text})：事件名来自变量，参数类型注解非字符串字面量联合，无法回溯`)
      return
    }
    if (nameNode && nameNode.kind === K.ConditionalExpression) {
      const a = litText(nameNode.whenTrue)
      const b = litText(nameNode.whenFalse)
      if (a && b) {
        let detail
        const dArg = n.arguments?.[1]
        if (dArg && dArg.kind !== K.Identifier) detail = srcText(dArg)
        add(`oas-${a}`, detail)
        add(`oas-${b}`, detail)
        return
      }
    }
    unresolved.push(`emit 首参既非字符串字面量也无法回溯（${srcText(nameNode)}）`)
  })

  flush()
  return events
}

// 向上找最近的函数/方法声明（用于 emit 变量回溯）
function enclosingFunctionLike(node) {
  let cur = node
  while (cur && cur.kind !== K.SourceFile) {
    if (cur.parameters) return cur // MethodDeclaration / FunctionDeclaration / ArrowFunction
    cur = cur.parent
  }
  return undefined
}

// ---------- slots：render() 模板字符串里的 <slot> ----------
// 用栈匹配排除「嵌套在 <slot name="x">…</slot> 内部」的 fallback `<slot>`（如 splitter）
function scanSlotsInHtml(html, names) {
  if (!html) return
  const re = /<slot\b([^>]*)(\/?)>|<\/slot>/g
  const stack = []
  let m
  while ((m = re.exec(html))) {
    if (m[0] === '</slot>') {
      stack.pop()
      continue
    }
    const attrs = m[1] || ''
    const selfClose = m[2] === '/'
    const nm = /name\s*=\s*["']([^"']+)["']/.exec(attrs)
    if (stack.length === 0) {
      // 模板表达式插值的动态插槽名（如 slot="${src.slotName}"）不是真实槽位名，跳过
      if (nm && nm[1].includes('${')) continue
      // 栈空 = 顶层 slot，才是组件真实槽位
      names.add(nm ? nm[1] : '')
    }
    if (!selfClose) stack.push(nm ? nm[1] : '')
  }
}

// `<template slot="x">` 选择器引用（如 virtual-list 的 itemTemplate() 查宿主子模板）：
// 命名插槽写在宿主侧子模板上而非 <slot name="...">，仍属该组件暴露的插槽 API。
// 名字按 doc 约定取完整选择器 `template[slot="x"]`（与语料/手写表 key 一致）。
function scanTemplateSlotRefs(text, names) {
  if (!text) return
  const re = /template\[slot=(?:"([^"]+)"|'([^']+)')\]/g
  let m
  while ((m = re.exec(text))) {
    const name = m[1] ?? m[2]
    // 模板表达式插值的动态名（如 slot="${src.slotName}" 被部分截获为 ${slot}）不是真实槽位，跳过
    if (name && !name.includes('${')) names.add(`template[slot="${name}"]`)
  }
}

// light-DOM 标记式插槽：组件用 querySelector('[slot="x"]') 读取（或动态 createElement('slot') 建槽）的
// 宿主子元素槽位，不走 shadow <slot>。同一槽已有归一形式 `template[slot="x"]` 时不再收裸名（避免重复行）。
// 排除：动态插值名、内部保留标记。
const MARKER_SLOT_DENY = new Set(['oas-popover-stash'])
function scanMarkerSlots(text, names) {
  if (!text) return
  const re = /\[slot\s*=\s*['"]([^'"]+)['"]\]/g
  let m
  while ((m = re.exec(text))) {
    const before = text.slice(0, m.index).match(/[A-Za-z_$]+$/)
    if (before && before[0] === 'template') continue
    const name = m[1]
    if (!name || name.includes('${') || name === '...' || MARKER_SLOT_DENY.has(name)) continue
    if (names.has(`template[slot="${name}"]`)) continue
    names.add(name)
  }
}

// `getAttribute('slot') === 'x'` / `.slot === 'x'` / 取槽 helper 调用 `…Slot…Child(el, 'x')`：
// 组件按宿主子元素 slot 名识别槽位（写在代码而非模板里）。helper 形态按名字模式识别——
// 含 "Slot" 且以 "Child" 结尾的调用、第二参数为字符串字面量 slot 名（如取面板插槽子元素的
// 私有 helper），不绑定具体组件名或单一 helper 名。同一槽已有归一形式 `template[slot="x"]`
// 时不再收裸名（避免同一槽位两种形式双行——与 scanMarkerSlots 同规）。
export function scanSlotAttrRefs(text, names) {
  if (!text) return
  const re =
    /getAttribute\(\s*['"]slot['"]\s*\)\s*===\s*['"]([^'"]+)['"]|\.slot\s*===\s*['"]([^'"]+)['"]|\w*[Ss]lot[A-Za-z]*Child\s*\(\s*[^,()]+,\s*['"]([^'"]+)['"]/g
  let m
  while ((m = re.exec(text))) {
    const name = m[1] ?? m[2] ?? m[3]
    if (!name || name.includes('${')) continue
    if (names.has(`template[slot="${name}"]`)) continue
    names.add(name)
  }
}

function extractSlots(cls) {
  const names = new Set()
  // 类内所有模板字面量（render 的 innerHTML 模板）与普通字符串
  const texts = []
  walk(cls, (n) => {
    if (n.kind === K.TemplateExpression || n.kind === K.NoSubstitutionTemplateLiteral) texts.push(n.getText())
    else if (n.kind === K.StringLiteral) texts.push(n.text)
  })
  for (const t of texts) {
    scanSlotsInHtml(t, names)
    scanTemplateSlotRefs(t, names)
  }
  // 归一扫描之后跑：已有 template[slot="x"] 的槽不再重复收裸名
  for (const t of texts) scanMarkerSlots(t, names)
  // 代码式判定（跨字符串，需整类源码）
  scanSlotAttrRefs(cls.getText(), names)
  return [...names].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a < b ? -1 : 1)).map((name) => ({ name }))
}

// ---------- 解析单个组件目录 ----------
function scanDir(project, dir, unresolvedGlobal) {
  const dirAbs = join(UI_SRC, dir)
  const indexAbs = join(dirAbs, 'index.ts')
  const manifest = {}
  if (!existsSync(indexAbs)) return manifest

  const indexSF = project.program.getSourceFile(indexAbs)
  if (!indexSF) {
    unresolvedGlobal.push(`${dir}/index.ts 解析失败`)
    return manifest
  }

  const defines = collectDefines(indexSF)
  for (const { tag, cls } of defines) {
    const tagKey = tag
    // 找到类文件
    let classNode = null
    let factoryCall = null
    let factoryFn = null
    let classFile = null
    // 组件目录：oas-*.ts 类文件 + index.ts（组装类可能定义于此，如 OASTable extends OASTableBase）
    const classFiles = [...listClassFiles(dirAbs)]
    const idxAbs = join(dirAbs, 'index.ts')
    if (existsSync(idxAbs)) classFiles.push(idxAbs)
    for (const fileAbs of classFiles) {
      const sf = project.program.getSourceFile(fileAbs)
      if (!sf) continue
      const hit = findClassNode(sf, cls)
      if (hit) {
        classNode = hit.node
        factoryCall = hit.factoryCall ?? null
        factoryFn = hit.factoryFn ?? null
        classFile = relative(ROOT, fileAbs).replace(/\\/g, '/')
        break
      }
    }
    // 组装类（如 OASTable extends OASTableBase）或跨目录继承类（如 dropdown-item ← menu-item）
    // 自身无 observedAttributes getter 时，回退解析其基类作为 API 承载体（属性/事件都在基类声明）
    if (classNode && !hasObservedGetter(classNode)) {
      const base = resolveApiBase(classNode, dirAbs, project, classFile)
      if (base) {
        classNode = base.node
        classFile = base.file
      }
    }
    const unresolved = []
    if (!classNode) {
      unresolved.push(`类 ${cls} 未在目录 ${dir} 中找到（可能定义于其他目录，跳过）`)
      manifest[tagKey] = {
        className: cls,
        sourceFile: null,
        attrs: [],
        props: [],
        methods: [],
        events: [],
        slots: [],
        parts: [],
        cssVars: [],
        unresolved,
      }
      continue
    }

    const observed = getObservedAttributes(classNode, unresolved, factoryCall, factoryFn)
    const props = extractProps(classNode)
    const methods = extractMethods(classNode)
    const attrs = extractAttrs(classNode, observed, new Set(props.map((p) => p.name)))
    // 跨组件属性补充（badge 等由父组件 getAttribute 读取的属性）
    for (const name of SUPPLEMENT_ATTRS[tag] ?? []) {
      if (!attrs.some((a) => a.name === name)) attrs.push({ name, observed: false })
    }
    // 排除表（EXCLUDE_ATTRS）：工厂共享类导致的误归属——oas-typography.ts 单类工厂产出
    // text/title/paragraph 三个 tag，getAttr('size') 调用点在共享类体内会被三个 tag 全收；
    // size 仅 oas-text 开放消费（title 走 level、paragraph 无档），另两个显式排除
    const exclude = new Set(EXCLUDE_ATTRS[tag] ?? [])
    const finalAttrs = exclude.size ? attrs.filter((a) => !exclude.has(a.name)) : attrs
    const events = extractEvents(classNode, unresolved)
    const slots = extractSlots(classNode)
    for (const name of SUPPLEMENT_SLOTS[tag] ?? []) {
      if (!slots.some((s) => s.name === name)) slots.push({ name })
    }
    const closureSource = classFile ? readComponentClosure(join(ROOT, classFile)) : ''
    const cssVars = classFile ? extractCssVars(closureSource, tag) : []
    const parts = classFile ? extractParts(closureSource, finalAttrs) : []

    manifest[tagKey] = {
      className: cls,
      sourceFile: classFile,
      attrs: finalAttrs,
      props,
      methods,
      events,
      slots,
      parts,
      cssVars,
      unresolved,
    }
  }
  return manifest
}

// ---------- 统计 ----------
function summarize(manifest) {
  let attrs = 0
  let typed = 0
  let events = 0
  let slots = 0
  let methods = 0
  for (const m of Object.values(manifest)) {
    attrs += m.attrs.length
    typed += m.attrs.filter((a) => a.type).length
    events += m.events.length
    slots += m.slots.length
    methods += m.methods?.length ?? 0
  }
  return {
    components: Object.keys(manifest).length,
    attrs,
    typed,
    events,
    slots,
    methods,
    typeRatio: attrs ? (typed / attrs).toFixed(3) : '0',
  }
}

// ---------- main ----------
function main() {
  const dirs = listComponentDirs()
  console.log(`[scan] 组件目录：${dirs.length}`)

  const api = new API({ cwd: ROOT })
  api.ensureInitialized()
  const snap = createProjectSnapshot(api, { openProjects: [join(ROOT, 'packages', 'ui', 'tsconfig.json')] })
  const project = snap.getProjects()[0]

  const manifest = {}
  const unresolvedGlobal = []
  const order = [] // 保持 index.ts 顺序

  for (const dir of dirs) {
    const sub = scanDir(project, dir, unresolvedGlobal)
    for (const tag of Object.keys(sub)) {
      if (!(tag in manifest)) {
        manifest[tag] = sub[tag]
        order.push(tag)
      }
    }
  }

  // 按 index.ts 顺序输出
  const ordered = {}
  for (const tag of order) ordered[tag] = manifest[tag]

  // 按组件拆 manifest：每组件一个 <tag>.json（原子提交、按组件门禁），index.json 记顺序；清陈旧文件
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(join(OUT_DIR, 'index.json'), JSON.stringify(order, null, 2) + '\n', 'utf8')
  const writtenTags = new Set(order)
  for (const tag of order) {
    writeFileSync(join(OUT_DIR, `${tag}.json`), JSON.stringify(ordered[tag], null, 2) + '\n', 'utf8')
  }
  for (const f of readdirSync(OUT_DIR)) {
    if (f === 'index.json' || !f.endsWith('.json')) continue
    const tag = f.slice(0, -5)
    if (!writtenTags.has(tag)) rmSync(join(OUT_DIR, f))
  }
  // 迁移：删旧单文件 manifest（已由 per-component 目录取代）
  if (existsSync(OUT)) rmSync(OUT)

  snap.dispose()
  api.close()

  const s = summarize(ordered)
  console.log('--- 统计 ---')
  console.log(`组件数（tag）：${s.components}`)
  console.log(`attr 总数：${s.attrs}（有 type 推断 ${s.typed}，占比 ${s.typeRatio}）`)
  console.log(`event 总数：${s.events}`)
  console.log(`slot 总数：${s.slots}`)
  console.log(`method 总数：${s.methods}`)
  const unresolvedList = []
  for (const tag of Object.keys(ordered)) {
    if (ordered[tag].unresolved.length) {
      for (const u of ordered[tag].unresolved) unresolvedList.push(`${tag}: ${u}`)
    }
  }
  for (const u of unresolvedGlobal) unresolvedList.push(`global: ${u}`)
  if (unresolvedList.length) {
    console.log('--- unresolved（需人工核对）---')
    for (const u of unresolvedList) console.log(`  - ${u}`)
  } else {
    console.log('--- unresolved：无 ---')
  }
  console.log(`=> 已写入 ${relative(ROOT, OUT_DIR)}/（按组件拆分）`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
