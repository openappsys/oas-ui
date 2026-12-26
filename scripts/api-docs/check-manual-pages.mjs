#!/usr/bin/env node
/**
 * 手工 Methods 页面与纯函数页面 API 覆盖校验。
 *
 * avatar / collapse / form / image / toolbar 这 5 个多 tag 页面保留手工 Methods 表，
 * `api:gen` 为避免生成表与手工表重复而整页跳过。本脚本补上这些页的
 * attrs/props/events/slots/cssVars 名称对账，避免新的 API 漂移完全失去守卫。
 *
 * 另覆盖 confirm 这类纯函数命令式页面：它们不是自定义元素、没有 oas-* manifest，
 * `api:gen` 无法归属 tag；直接按源码导出函数、包根 value 导出与文档方法表做双向对账，
 * 并禁止文档脚本覆盖原生 window.confirm。
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FUNCTION_API_PAGES, MANUAL_METHODS_PAGES } from './manual-pages.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const MANIFEST_DIR = join(ROOT, 'docs/api-manifest')

// ---------- 纯函数契约解析（注释剥离 + 括号配平，零外部依赖） ----------

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/[^\n]*$/gm, '')
}

/** 从 src[openIdx] 的开括号起找配平闭括号下标（未配平返回 -1） */
function findBalanced(src, openIdx, openCh, closeCh) {
  let depth = 0
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i]
    if (ch === openCh) depth++
    else if (ch === closeCh) {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/** 解析 `export interface <name> { ... }` 的成员键（保留可选 `?` 后缀，排序返回）；未找到接口返回 null */
export function parseInterfaceOptionKeys(sourceText, interfaceName) {
  const src = stripComments(sourceText)
  const re = new RegExp(`\\bexport\\s+interface\\s+${interfaceName}\\s*\\{`)
  const m = re.exec(src)
  if (!m) return null
  const openIdx = m.index + m[0].length - 1
  const closeIdx = findBalanced(src, openIdx, '{', '}')
  if (closeIdx < 0) return null
  const body = src.slice(openIdx + 1, closeIdx)
  const keys = []
  for (const part of body.split(/[;\n]+/)) {
    const pm = /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)(\?)?\s*:/.exec(part)
    if (pm) keys.push(`${pm[1]}${pm[2] ? '?' : ''}`)
  }
  return keys.sort()
}

/** 解析模块顶层 `export function name(params): ret {` 声明（支持参数/返回类型内嵌套括号与泛型尖括号） */
export function parseExportedFunctions(sourceText) {
  const src = stripComments(sourceText)
  const out = []
  const re = /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g
  let m
  while ((m = re.exec(src))) {
    const name = m[1]
    const openParen = m.index + m[0].length - 1
    const closeParen = findBalanced(src, openParen, '(', ')')
    if (closeParen < 0) continue
    const paramsText = src.slice(openParen + 1, closeParen).trim()
    let i = closeParen + 1
    while (i < src.length && /\s/.test(src[i])) i++
    let returnType = ''
    if (src[i] === ':') {
      i++
      const start = i
      let angle = 0
      let paren = 0
      let bracket = 0
      for (; i < src.length; i++) {
        const ch = src[i]
        if (ch === '<') angle++
        else if (ch === '>') angle = Math.max(0, angle - 1)
        else if (ch === '(') paren++
        else if (ch === ')') paren = Math.max(0, paren - 1)
        else if (ch === '[') bracket++
        else if (ch === ']') bracket = Math.max(0, bracket - 1)
        else if (ch === '{' && angle === 0 && paren === 0 && bracket === 0) break
      }
      returnType = src.slice(start, i).trim()
    } else {
      while (i < src.length && src[i] !== '{') i++
    }
    out.push({ name, paramsText, returnType })
  }
  return out
}

/** 解析入口文件中对指定模块的 value 再导出（剔除 `type` 类型导出），归一化为 publicName/localName */
export function parseEntryValueExports(entryText, moduleSuffix) {
  const src = stripComments(entryText)
  const normMod = (s) => s.replace(/\.js$/, '').replace(/\/index$/, '')
  const target = normMod(moduleSuffix)
  const out = []
  const re = /\bexport\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]/g
  let m
  while ((m = re.exec(src))) {
    if (normMod(m[2]) !== target) continue
    for (const rawItem of m[1].split(',')) {
      const item = rawItem.trim()
      if (!item || /^type\s+/i.test(item)) continue
      const im = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(item)
      if (im) out.push({ localName: im[1], publicName: im[2] || im[1] })
    }
  }
  return out
}

/**
 * 从模块源码 + 包根入口推导纯函数契约：
 * 只纳入「模块 export function 且经入口 value export 暴露」的函数；
 * 模块导出函数未被入口 value 导出时记入 unmappedExports（门禁报错，防内部函数/漏导出静默漂移）。
 */
export function collectFunctionContract(sourceText, entryText, moduleSuffix) {
  const moduleFns = parseExportedFunctions(sourceText)
  const moduleFnMap = new Map(moduleFns.map((f) => [f.name, f]))
  const entryExports = parseEntryValueExports(entryText, moduleSuffix)
  const mappedLocals = new Set()
  const problems = []
  const functions = []

  for (const { localName, publicName } of entryExports) {
    const fn = moduleFnMap.get(localName)
    if (!fn) {
      problems.push(`入口导出的值 ${localName} 不是模块的 export function 声明`)
      continue
    }
    mappedLocals.add(localName)
    let optionType = null
    let optionKeys = null
    if (fn.paramsText !== '') {
      const pm = /^[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*)\s*(?:=\s*\{\s*\})?$/.exec(fn.paramsText)
      if (!pm) {
        problems.push(`函数 ${localName} 参数形态超出纯函数门禁支持范围（应无参或单一接口对象参数）：${fn.paramsText}`)
      } else {
        optionType = pm[1]
        optionKeys = parseInterfaceOptionKeys(sourceText, optionType)
        if (optionKeys === null) problems.push(`找不到函数 ${localName} 的参数接口 ${optionType}`)
      }
    }
    functions.push({
      publicName,
      localName,
      paramsText: fn.paramsText,
      returnType: fn.returnType,
      optionType,
      optionKeys,
    })
  }

  const unmappedExports = moduleFns.map((f) => f.name).filter((n) => !mappedLocals.has(n))
  return { functions, unmappedExports, problems }
}

// ---------- 纯函数页 markdown 对账 ----------

const FN_METHOD_HEADERS = new Set(['方法', 'method', 'methods'])
const CONFIRM_ASSIGN_RE = /\b[a-zA-Z_$][\w$]*\s*\.\s*confirm\s*=(?!=)|\[\s*['"]confirm['"]\s*\]\s*=(?!=)/

/** 检测脚本源码（含变量别名写法，如 w.confirm = ...）是否覆盖原生 window.confirm；只读引用放行 */
export function auditNoConfirmOverride(label, sourceText) {
  if (CONFIRM_ASSIGN_RE.test(stripComments(sourceText))) {
    return [`${label}: 不得赋值覆盖原生 window.confirm（使用不撞名的句柄或模块闭包）`]
  }
  return []
}

function isTableSeparator(line) {
  return /^\|[\s\-:|]+$/.test((line ?? '').trim())
}

function splitTableRow(line) {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return body.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim())
}

/** 对账单个纯函数页 markdown 的方法表与原生 confirm 保护；返回问题字符串数组（空数组=通过） */
export function auditFunctionPageMarkdown(label, markdown, contractFunctions) {
  const problems = auditNoConfirmOverride(label, markdown)

  const lines = markdown.split(/\r?\n/)
  const apiIdx = lines.findIndex((l) => /^##\s+API\b/.test(l.trim()))
  if (apiIdx < 0) {
    problems.push(`${label}: 缺少 ## API 章节`)
    return problems
  }
  let endIdx = lines.length
  for (let i = apiIdx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      endIdx = i
      break
    }
  }

  let tableIdx = -1
  for (let i = apiIdx + 1; i < endIdx; i++) {
    const line = lines[i]
    if (!line.trim().startsWith('|') || !isTableSeparator(lines[i + 1])) continue
    const firstHeader = (splitTableRow(line)[0] ?? '')
      .replace(/^`+|`+$/g, '')
      .trim()
      .toLowerCase()
    if (FN_METHOD_HEADERS.has(firstHeader)) {
      tableIdx = i
      break
    }
  }
  if (tableIdx < 0) {
    problems.push(`${label}: ## API 内未找到方法表`)
    return problems
  }

  const docMap = new Map()
  for (let i = tableIdx + 2; i < endIdx && lines[i].trim().startsWith('|'); i++) {
    const cells = splitTableRow(lines[i])
    if (!cells.length) continue
    const first = cells[0].replace(/^`+|`+$/g, '').trim()
    const desc = cells[cells.length - 1].trim()
    const m = /^([A-Za-z_$][\w$]*)\s*\(([\s\S]*)\)$/.exec(first)
    if (!m) {
      problems.push(`${label}: 方法表首列不是函数调用签名（第 ${i + 1} 行）：${first}`)
      continue
    }
    const [, name, innerParams] = m
    if (docMap.has(name)) problems.push(`${label}: 方法表重复列出 ${name}`)
    docMap.set(name, { innerParams, desc })
  }

  const expectedNames = new Set(contractFunctions.map((f) => f.publicName))
  for (const name of expectedNames) {
    if (!docMap.has(name)) problems.push(`${label}: 方法表缺 ${name}`)
  }
  for (const name of docMap.keys()) {
    if (!expectedNames.has(name)) problems.push(`${label}: 方法表多出 ${name}`)
  }

  for (const f of contractFunctions) {
    const row = docMap.get(f.publicName)
    if (!row) continue
    if (f.optionType) {
      const bm = /^\{([\s\S]*)\}$/.exec(row.innerParams.trim())
      if (!bm) {
        problems.push(`${label}: ${f.publicName} 参数应写为 { key?, ... } 形式`)
      } else {
        const docKeys = bm[1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
        if (new Set(docKeys).size !== docKeys.length) {
          problems.push(`${label}: ${f.publicName} 参数键存在重复`)
        }
        const docSet = new Set(docKeys)
        const expSet = new Set(f.optionKeys ?? [])
        for (const k of f.optionKeys ?? []) {
          if (!docSet.has(k)) problems.push(`${label}: ${f.publicName} 参数缺 ${k}`)
        }
        for (const k of docKeys) {
          if (!expSet.has(k)) problems.push(`${label}: ${f.publicName} 参数多出 ${k}`)
        }
      }
    } else if (row.innerParams.trim() !== '') {
      problems.push(`${label}: ${f.publicName} 应为无参调用，文档参数列表非空`)
    }

    if (f.returnType === 'Promise<void>' && !row.desc.includes('Promise<void>')) {
      problems.push(`${label}: ${f.publicName} 说明应写明返回 Promise<void>`)
    }
    if (!row.desc || row.desc === '—') {
      problems.push(`${label}: ${f.publicName} 说明为空`)
    }
  }

  return problems
}

/** 跑一组纯函数页门禁（默认 FUNCTION_API_PAGES），供 CLI 与测试共用 */
export function runFunctionPagesCheck({ root = ROOT, pages = FUNCTION_API_PAGES } = {}) {
  const problems = []
  let checkedPages = 0
  let checkedFunctions = 0
  for (const spec of pages) {
    const sourcePath = join(root, spec.sourceFile)
    const entryPath = join(root, spec.entryFile)
    if (!existsSync(sourcePath) || !existsSync(entryPath)) {
      problems.push(`${spec.sourceFile}: 纯函数门禁源文件或入口文件不存在`)
      continue
    }
    const sourceText = readFileSync(sourcePath, 'utf8')
    const entryText = readFileSync(entryPath, 'utf8')
    const contract = collectFunctionContract(sourceText, entryText, spec.moduleSuffix)
    for (const p of contract.problems) problems.push(`${spec.sourceFile}: ${p}`)
    for (const name of contract.unmappedExports) {
      problems.push(`${spec.sourceFile}: 导出函数 ${name} 未从包根入口以 value 导出（漏导出或漏文档对账）`)
    }
    for (const rel of spec.files) {
      const mdPath = join(root, 'packages/docs/docs', rel)
      if (!existsSync(mdPath)) {
        problems.push(`${rel}: 页面文件不存在`)
        continue
      }
      problems.push(...auditFunctionPageMarkdown(rel, readFileSync(mdPath, 'utf8'), contract.functions))
      checkedPages++
      checkedFunctions += contract.functions.length
    }
  }

  // 全站主题 setup 也会向 window 挂命令式 API（别名 w.confirm = ...）：同样禁止覆盖原生 confirm
  const themeRel = 'packages/docs/docs/.vitepress/theme/index.ts'
  const themePath = join(root, themeRel)
  if (existsSync(themePath)) {
    problems.push(...auditNoConfirmOverride(themeRel, readFileSync(themePath, 'utf8')))
  }

  return { problems, checkedPages, checkedFunctions }
}

const TYPE_BY_HEADER = new Map([
  ['属性', 'attrs'],
  ['attribute', 'attrs'],
  ['attributes', 'attrs'],
  ['property', 'props'],
  ['properties', 'props'],
  ['props', 'props'],
  ['事件', 'events'],
  ['event', 'events'],
  ['events', 'events'],
  ['插槽', 'slots'],
  ['slot', 'slots'],
  ['slots', 'slots'],
  ['css 变量', 'cssVars'],
  ['css variable', 'cssVars'],
  ['css variables', 'cssVars'],
  ['方法', 'methods'],
  ['method', 'methods'],
  ['methods', 'methods'],
])

function normalizeName(raw) {
  const value = raw.trim().replace(/^`|`$/g, '').trim()
  if (value === '默认' || value === 'default') return ''
  return value
}

function parsePage(path) {
  const lines = readFileSync(join(ROOT, 'packages/docs/docs', path), 'utf8').split('\n')
  const apiIdx = lines.findIndex((line) => line.trim().startsWith('## API'))
  if (apiIdx < 0) return null
  const page = new Map()
  let tag = null
  let kind = null
  for (let i = apiIdx + 1; i < lines.length; i++) {
    const line = lines[i]
    const tagMatch = line.match(/^### (oas-[a-z0-9-]+)\s*$/)
    if (tagMatch) {
      tag = tagMatch[1]
      if (!page.has(tag)) page.set(tag, new Map())
      kind = null
      continue
    }
    const headingMatch = line.match(/^#### (.+?)\s*$/)
    if (headingMatch) {
      kind = TYPE_BY_HEADER.get(headingMatch[1].trim().toLowerCase()) ?? null
      continue
    }
    if (!tag || !kind || !line.startsWith('|')) continue
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim())
    if (!cells.length) continue
    const name = normalizeName(cells[0])
    if ((!name && kind !== 'slots') || name === '---' || /^[-:]+$/.test(name)) continue
    // 表头行后面紧跟分隔行；属性名恰好叫 name 时不能按词表误跳过
    if (/^\|[\s:|-]+\|/.test((lines[i + 1] ?? '').trim())) continue
    if (!page.get(tag).has(kind)) page.get(tag).set(kind, new Map())
    // 行号用于错误定位
    page
      .get(tag)
      .get(kind)
      .set(name, i + 1)
  }
  return page
}

function manifestNames(manifest, tag, kind) {
  const man = manifest[tag]
  if (!man) return null
  if (kind === 'attrs') return new Set(man.attrs.map((a) => a.name))
  if (kind === 'props') return new Set(man.props.map((p) => p.name))
  if (kind === 'events') return new Set(man.events.map((e) => e.name))
  if (kind === 'slots') return new Set(man.slots.map((s) => s.name))
  if (kind === 'cssVars') return new Set((man.cssVars ?? []).map((v) => v.name))
  if (kind === 'methods') return new Set((man.methods ?? []).map((m) => m.name))
  return null
}

function main() {
  const PAGES = MANUAL_METHODS_PAGES
  const manifest = {}
  for (const tag of JSON.parse(readFileSync(join(MANIFEST_DIR, 'index.json'), 'utf8'))) {
    const file = join(MANIFEST_DIR, `${tag}.json`)
    if (existsSync(file)) manifest[tag] = JSON.parse(readFileSync(file, 'utf8'))
  }

  const problems = []
  for (const path of PAGES) {
    const page = parsePage(path)
    if (!page) {
      problems.push(`${path}: 缺少 ## API 章节`)
      continue
    }
    for (const [tag, groups] of page) {
      const man = manifest[tag]
      if (!man) {
        problems.push(`${path}: 页面 tag ${tag} 不在 manifest`)
        continue
      }
      // 整段缺失检查（props 目前有 3 个历史页面没有 Property 段，先 allowlist）
      for (const kind of ['attrs', 'events', 'slots', 'cssVars', 'methods']) {
        const expected = manifestNames(manifest, tag, kind)
        if (expected && expected.size > 0 && !groups.has(kind)) {
          problems.push(`${path}: ${tag} 缺少 ${kind} 段`)
        }
      }
      if (
        !['oas-form', 'oas-toolbar-toggle', 'oas-scope-bar'].includes(tag) &&
        manifestNames(manifest, tag, 'props')?.size > 0 &&
        !groups.has('props')
      ) {
        problems.push(`${path}: ${tag} 缺少 props 段`)
      }

      for (const [kind, names] of groups) {
        const expected = manifestNames(manifest, tag, kind)
        if (!expected) continue
        // Methods 只做「manifest 有的必须出现」子集校验：手工页可能保留扫描器未识别的公开方法。
        if (kind === 'methods') {
          for (const name of expected) {
            if (!names.has(name)) problems.push(`${path}: ${tag} ${kind} 缺 ${name}`)
          }
          continue
        }
        for (const name of expected) {
          if (!names.has(name)) problems.push(`${path}: ${tag} ${kind} 缺 ${name}`)
        }
        for (const name of names.keys()) {
          if (!expected.has(name)) problems.push(`${path}: ${tag} ${kind} 多出 ${name}`)
        }
      }
    }
  }

  const fnResult = runFunctionPagesCheck({ root: ROOT, pages: FUNCTION_API_PAGES })
  problems.push(...fnResult.problems)

  if (problems.length) {
    console.error(`[manual-pages] ${problems.length} 个 API 漂移：`)
    for (const problem of problems) console.error(`  - ${problem}`)
    process.exit(1)
  }
  console.log(
    `[manual-pages] ${PAGES.length} 个手工 Methods 页面 API 名称对账通过；纯函数页面 ${fnResult.checkedPages} 页 / ${fnResult.checkedFunctions} 个函数签名对账通过`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
