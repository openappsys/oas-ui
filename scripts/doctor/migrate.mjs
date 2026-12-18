#!/usr/bin/env node
/**
 * OAS-UI 废弃 API 迁移检查与安全自动修复（零第三方依赖，仅 Node 内置模块）。
 *
 * 用法：
 *   node scripts/doctor/migrate.mjs <目标目录或文件> [--apply] [--json]
 *
 * 台账唯一来源：仓库根 docs/deprecations.json（不针对具体条目硬编码）。
 * 扫描范围：递归 .html / .vue / .tsx / .jsx / .ts / .js，跳过 node_modules / .git / dist。
 *
 * 行为：
 * - 默认 dry-run：只读扫描，绝不修改任何文件；输出命中位置（文件:行号）、台账条目、
 *   状态（silent-compat / warned / announced / removed）、removeIn 版本与迁移建议，
 *   每条标记为 auto-fixable 或 manual。
 * - --apply：仅对 auto-fixable 命中做精确词边界替换（保留缩进、引号风格与绑定前缀），
 *   写前校验替换次数与切片原文、写后复检确认 auto-fixable 命中清零；manual 项不触碰。
 *   写文件前全部文件先在内存完成校验，任一校验失败即中止且不写任何文件。
 *
 * 分类规则（由台账字段推导）：
 * - auto-fixable：state 非 removed、kind 为 alias、canonical 为单个标识符，且面为
 *   event（旧名以 oas- 开头，跨条目映射一致）或 attribute（限定在对应组件标签上）；
 * - manual：其余全部（removed 态、方法/导出/CSS 变量/包导出、映射不唯一或无法静态
 *   确定上下文的条目）。
 *
 * 退出码：dry-run 存在 removed 态命中或未处理的 manual 命中为 1，否则 0；
 *         --apply 后仍有 removed 残留为 1，否则 0；
 *         参数/目标/台账错误为 2；--apply 安全校验中止为 1（未写任何文件）。
 * --json 输出 { ok, apply, target, summary, findings[], applied, changes[], manualRemaining[] }。
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../..')
const DEFAULT_LEDGER = join(REPO_ROOT, 'docs/deprecations.json')

export const SCAN_EXTS = new Set(['.html', '.vue', '.tsx', '.jsx', '.ts', '.js'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist'])
const SIMPLE_NAME_RE = /^[A-Za-z][A-Za-z0-9-]*$/
const EVENT_NAME_RE = /^oas-[a-z0-9-]+$/

// ---------- 通用工具 ----------

function usageError(message) {
  const err = new Error(message)
  err.code = 'USAGE'
  return err
}

function safetyError(file, message) {
  const err = new Error(`替换安全校验失败（未写任何文件）：${file}：${message}`)
  err.code = 'SAFETY'
  return err
}

function toPosix(p) {
  return p.replace(/\\/g, '/')
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 预计算行起点，把字符偏移换算为 1-based 行列号 */
function makeLocator(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1)
  }
  return (index) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid] <= index) lo = mid
      else hi = mid - 1
    }
    return { line: lo + 1, column: index - starts[lo] + 1 }
  }
}

// ---------- 注释掩码（只用于扫描，保持偏移与换行不变） ----------

function blankMatches(text, re) {
  const chars = text.split('')
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0
    for (let i = start; i < start + m[0].length; i++) {
      if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' '
    }
  }
  return chars.join('')
}

function maskHtmlComments(text) {
  return blankMatches(text, /<!--[\s\S]*?(?:-->|$)/g)
}

function maskCssComments(text) {
  return blankMatches(text, /\/\*[\s\S]*?(?:\*\/|$)/g)
}

/** 掩码 JS/TS 行注释、块注释（跳过字符串与模板字符串，避免把 URL 等误判为注释） */
function maskJsComments(text) {
  const chars = text.split('')
  const blank = (from, to) => {
    for (let k = from; k < to; k++) {
      if (chars[k] !== '\n' && chars[k] !== '\r') chars[k] = ' '
    }
  }
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '/' && text[i + 1] === '/') {
      const prev = i > 0 ? text[i - 1] : ''
      if (prev === ':' || prev === '\\') {
        i += 2
        continue
      }
      let j = i + 2
      while (j < text.length && text[j] !== '\n' && text[j] !== '\r') j++
      blank(i, j)
      i = j
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      let j = i + 2
      while (j < text.length && !(text[j] === '*' && text[j + 1] === '/')) j++
      const end = j < text.length ? j + 2 : text.length
      blank(i, end)
      i = end
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch
      let j = i + 1
      while (j < text.length) {
        if (text[j] === '\\') {
          j += 2
          continue
        }
        if (text[j] === q) {
          j++
          break
        }
        if (q !== '`' && (text[j] === '\n' || text[j] === '\r')) break
        j++
      }
      i = j
      continue
    }
    i++
  }
  return chars.join('')
}

/** 对嵌入式块（<script> / <style>）内部套用掩码，保持整体偏移 */
function maskBlockContents(text, openRe, closeTag, masker) {
  let out = ''
  let last = 0
  for (const m of text.matchAll(openRe)) {
    const inner = m[1] ?? ''
    const innerStart = (m.index ?? 0) + m[0].length - closeTag.length - inner.length
    out += text.slice(last, innerStart) + masker(inner)
    last = innerStart + inner.length
  }
  return out + text.slice(last)
}

function maskHtmlLike(text) {
  let out = maskHtmlComments(text)
  out = maskBlockContents(out, /<script\b[^>]*>([\s\S]*?)<\/script>/gi, '</script>', maskJsComments)
  out = maskBlockContents(out, /<style\b[^>]*>([\s\S]*?)<\/style>/gi, '</style>', maskCssComments)
  return out
}

function maskComments(text, ext) {
  if (ext === '.html' || ext === '.vue') return maskHtmlLike(text)
  return maskJsComments(text)
}

// ---------- 台账 → 探测组 ----------

function migrationText(list) {
  for (const e of list) {
    if (typeof e.migration === 'string' && e.migration.trim()) return e.migration.trim()
  }
  return null
}

function makeProbe(list) {
  const first = list[0]
  const surface = String(first.surface ?? '')
  const legacy = first.legacy == null ? '' : String(first.legacy)
  const canonicalValues = [...new Set(list.map((e) => (typeof e.canonical === 'string' ? e.canonical : null)))]
  const canonical = canonicalValues.length === 1 && typeof canonicalValues[0] === 'string' ? canonicalValues[0] : null
  const states = [...new Set(list.map((e) => e.state).filter(Boolean))]
  const state = first.state ?? states[0] ?? ''
  const removeInValues = [...new Set(list.map((e) => e.removeIn).filter((v) => v != null))]
  const removeIn =
    removeInValues.length === 0 ? null : removeInValues.length === 1 ? removeInValues[0] : removeInValues.join(', ')
  const tags = [...new Set(list.map((e) => e.tag).filter(Boolean))]
  const entryIds = list.map((e) => e.id).filter(Boolean)
  const removed = states.includes('removed') || list.some((e) => e.kind === 'removed')
  const allAlias = list.every((e) => e.kind === 'alias' && e.state !== 'removed')
  const uniqueCanonical = canonical != null && canonical !== legacy

  let autoFixable = false
  if (!removed && allAlias && uniqueCanonical) {
    if (surface === 'event') {
      autoFixable =
        EVENT_NAME_RE.test(legacy) &&
        SIMPLE_NAME_RE.test(canonical) &&
        list.every((e) => EVENT_NAME_RE.test(String(e.legacy ?? '')))
    } else if (surface === 'attribute') {
      autoFixable =
        list.length === 1 &&
        SIMPLE_NAME_RE.test(legacy) &&
        SIMPLE_NAME_RE.test(canonical) &&
        tags.length === 1 &&
        !tags[0].startsWith('@')
    }
  }

  const migration = migrationText(list)
  let reason
  let suggestion
  if (autoFixable) {
    reason = '台账 alias 映射明确、边界可静态判定，属安全的机械替换'
    suggestion =
      surface === 'event'
        ? `将事件名 ${legacy} 替换为规范名 ${canonical}`
        : `在 <${tags[0]}> 上把属性 ${legacy} 替换为 ${canonical}`
  } else if (removed) {
    reason = '条目处于 removed 态（已移除），无法机械替换，需按迁移说明人工改写'
    suggestion = migration ?? (canonical ? `${legacy} -> ${canonical}` : '已移除，按台账迁移说明人工处理')
  } else if (surface === 'event' && !uniqueCanonical) {
    reason = '旧事件名在不同条目下映射不一致或缺少规范名，无法静态确定替换目标'
    suggestion = migration ?? (canonical ? `${legacy} -> ${canonical}` : '按台账迁移说明人工处理')
  } else if (surface !== 'event' && surface !== 'attribute') {
    reason = `${surface} 面无法静态确定安全替换上下文，需人工处理`
    suggestion = migration ?? (canonical ? `${legacy} -> ${canonical}` : '按台账迁移说明人工处理')
  } else {
    reason = '无法静态判定为安全机械替换，需人工处理'
    suggestion = migration ?? (canonical ? `${legacy} -> ${canonical}` : '按台账迁移说明人工处理')
  }

  return {
    key: `${surface}:${legacy}:${canonical ?? ''}`,
    surface,
    legacy,
    canonical,
    entryIds,
    tags,
    state,
    states,
    removeIn,
    autoFixable,
    kind: autoFixable ? 'auto-fixable' : 'manual',
    migration: migration ?? '',
    reason,
    suggestion,
  }
}

/**
 * 由台账条目推导探测组：attribute 等条目逐条成组；event 按旧事件名合并
 * （同名事件跨组件共用规范名时只需一处替换，映射不一致则降级 manual）。
 */
export function buildProbes(entries = []) {
  const probes = []
  const eventGroups = new Map()
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    if (entry.surface === 'event') {
      const key = String(entry.legacy ?? '')
      if (!eventGroups.has(key)) eventGroups.set(key, [])
      eventGroups.get(key).push(entry)
      continue
    }
    probes.push(makeProbe([entry]))
  }
  for (const list of eventGroups.values()) probes.push(makeProbe(list))
  return probes
}

// ---------- 命中探测 ----------

function isDistinctiveToken(token) {
  if (/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+$/.test(token)) return true
  return token.length >= 8 && /^[A-Za-z0-9_-]+$/.test(token)
}

function tokenPattern(token) {
  const esc = escapeRegExp(token)
  if (token.startsWith('--')) return new RegExp(`(?<![A-Za-z0-9_-])${esc}(?![A-Za-z0-9_-])`, 'g')
  if (token.startsWith('@') || token.includes('/')) {
    return new RegExp(`(?<![A-Za-z0-9_@/.-])${esc}(?![A-Za-z0-9_/.-])`, 'g')
  }
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(token)) {
    return new RegExp(`(?<![A-Za-z0-9_$])${esc}(?![A-Za-z0-9_$])`, 'g')
  }
  return new RegExp(`(?<![A-Za-z0-9_-])${esc}(?![A-Za-z0-9_-])`, 'g')
}

function collectTokenHits(token, text, hits) {
  if (!token) return
  for (const m of text.matchAll(tokenPattern(token))) {
    hits.push({ index: m.index ?? 0, length: token.length })
  }
}

/** 台账 legacy 可能是描述串（如「iconRegistry / iconNames (root entry)」）：拆成可匹配的符号 */
function legacyTokens(legacy) {
  const raw = String(legacy ?? '').trim()
  if (!raw) return []
  const stripped = raw.replace(/\s*\([^)]*\)/g, '').trim()
  if (/\s+\/\s+/.test(stripped)) {
    return stripped
      .split(/\s+\/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  if (/\s/.test(stripped)) return []
  return [stripped]
}

function collectEventHits(probe, text, ext, hits) {
  const legacy = probe.legacy
  const esc = escapeRegExp(legacy)
  // 引号内精确等于旧事件名（单引号 / 双引号 / 反引号；边界天然由引号闭合锁定）
  for (const m of text.matchAll(new RegExp(`(['"\`])${esc}\\1`, 'g'))) {
    hits.push({ index: (m.index ?? 0) + 1, length: legacy.length })
  }
  // 模板事件绑定：@oas-opened / v-on:oas-opened（允许 .stop 等修饰符）
  if (ext === '.vue' || ext === '.html') {
    for (const m of text.matchAll(new RegExp(`(?:@|v-on:)(${esc})(?![A-Za-z0-9_-])`, 'g'))) {
      hits.push({ index: (m.index ?? 0) + m[0].length - m[1].length, length: legacy.length })
    }
  }
  // React 19 全小写事件属性：oas-opened -> onoas-opened
  if (legacy.startsWith('oas-')) {
    const reactName = `on${legacy}`
    for (const m of text.matchAll(new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(reactName)}(?![A-Za-z0-9_-])`, 'g'))) {
      hits.push({ index: (m.index ?? 0) + 2, length: legacy.length })
    }
  }
}

/** 从属性名解析绑定前缀与基础名（:prefix / v-bind:prefix / prefix.modifier） */
function parseAttrName(rawName) {
  if (!rawName) return null
  let prefixLen = 0
  let rest = rawName
  if (rest.startsWith('v-bind:')) {
    prefixLen = 'v-bind:'.length
    rest = rest.slice(prefixLen)
  } else if (rest.startsWith(':')) {
    prefixLen = 1
    rest = rest.slice(1)
  } else if (rest.startsWith('@') || rest.startsWith('#') || rest.startsWith('.') || rest.startsWith('v-')) {
    return null
  }
  const dot = rest.indexOf('.')
  if (dot !== -1) rest = rest.slice(0, dot)
  if (!rest) return null
  return { prefixLen, base: rest }
}

function skipBalanced(text, start, limit) {
  let i = start
  let depth = 0
  let quote = null
  while (i < limit) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === quote) quote = null
      i++
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      i++
      continue
    }
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return i + 1
    }
    i++
  }
  return limit
}

function findTagEnd(text, from) {
  let i = from
  let quote = null
  let braces = 0
  while (i < text.length) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\') {
        i += 2
        continue
      }
      if (ch === quote) quote = null
      i++
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      i++
      continue
    }
    if (ch === '{') {
      braces++
      i++
      continue
    }
    if (ch === '}') {
      if (braces > 0) braces--
      i++
      continue
    }
    if (ch === '>' && braces === 0) return i
    i++
  }
  return -1
}

function parseAttrs(text, from, to) {
  const attrs = []
  let i = from
  while (i < to) {
    while (i < to && /\s/.test(text[i])) i++
    if (i >= to) break
    if (text[i] === '/') {
      i++
      continue
    }
    if (text[i] === '{') {
      i = skipBalanced(text, i, to)
      continue
    }
    const nameStart = i
    while (i < to && !/[\s=/>]/.test(text[i])) i++
    if (i === nameStart) {
      i++
      continue
    }
    const rawName = text.slice(nameStart, i)
    let j = i
    while (j < to && /\s/.test(text[j])) j++
    if (text[j] === '=') {
      j++
      while (j < to && /\s/.test(text[j])) j++
      if (j < to && (text[j] === '"' || text[j] === "'" || text[j] === '`')) {
        const q = text[j]
        let k = j + 1
        while (k < to) {
          if (text[k] === '\\') {
            k += 2
            continue
          }
          if (text[k] === q) {
            k++
            break
          }
          k++
        }
        i = Math.min(k, to)
      } else if (j < to && text[j] === '{') {
        i = skipBalanced(text, j, to)
      } else {
        let k = j
        while (k < to && !/[\s>]/.test(text[k])) k++
        i = k
      }
    }
    attrs.push({ rawName, nameStart })
  }
  return attrs
}

/** 在指定组件标签的起始标签属性位上匹配旧属性名（:prefix / v-bind:prefix / prefix） */
function collectTagAttrHits(probe, text, hits) {
  const target = probe.tags[0].toLowerCase()
  const tagRe = /<\s*(oas-[a-z0-9-]+)(?=[\s/>])/gi
  for (const m of text.matchAll(tagRe)) {
    if (m[1].toLowerCase() !== target) continue
    const innerStart = (m.index ?? 0) + m[0].length
    const innerEnd = findTagEnd(text, innerStart)
    if (innerEnd === -1) continue
    for (const attr of parseAttrs(text, innerStart, innerEnd)) {
      const parsed = parseAttrName(attr.rawName)
      if (!parsed) continue
      if (parsed.base.toLowerCase() !== probe.legacy.toLowerCase()) continue
      hits.push({ index: attr.nameStart + parsed.prefixLen, length: parsed.base.length })
    }
  }
}

function detectProbeHits(probe, text, ext) {
  const hits = []
  const legacy = probe.legacy
  if (!legacy) return hits
  if (probe.surface === 'event') {
    collectEventHits(probe, text, ext, hits)
    return hits
  }
  const tagScoped =
    probe.surface === 'attribute' &&
    SIMPLE_NAME_RE.test(legacy) &&
    probe.tags.length === 1 &&
    !probe.tags[0].startsWith('@')
  if (tagScoped) {
    collectTagAttrHits(probe, text, hits)
    // 已移除/人工条目额外做全文件词边界扫描（覆盖 setAttribute('arrow-point-at-center', ...) 等写法）
    if (!probe.autoFixable && isDistinctiveToken(legacy)) collectTokenHits(legacy, text, hits)
    return hits
  }
  if (!probe.autoFixable) {
    for (const token of legacyTokens(legacy)) collectTokenHits(token, text, hits)
  }
  return hits
}

function makeFinding(probe, file, line, column) {
  return {
    file,
    line,
    column,
    entryIds: [...probe.entryIds],
    tags: [...probe.tags],
    surface: probe.surface,
    legacy: probe.legacy,
    canonical: probe.canonical,
    state: probe.state,
    states: [...probe.states],
    removeIn: probe.removeIn,
    kind: probe.kind,
    suggestion: probe.suggestion,
    reason: probe.reason,
  }
}

function detectInText(body, ext, probes, fileRel) {
  const masked = maskComments(body, ext)
  const locate = makeLocator(body)
  const findings = []
  const autoEdits = []
  for (const probe of probes) {
    const rawHits = detectProbeHits(probe, masked, ext)
    const seen = new Set()
    for (const hit of rawHits) {
      const dedupeKey = `${hit.index}:${hit.length}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      const { line, column } = locate(hit.index)
      findings.push(makeFinding(probe, fileRel, line, column))
      if (probe.autoFixable) {
        autoEdits.push({
          start: hit.index,
          end: hit.index + hit.length,
          legacy: probe.legacy,
          canonical: probe.canonical,
          entryIds: [...probe.entryIds],
          tags: [...probe.tags],
          surface: probe.surface,
          line,
          column,
        })
      }
    }
  }
  return { findings, autoEdits }
}

// ---------- 文件收集与台账加载 ----------

function collectFiles(absTarget, st) {
  if (st.isFile()) {
    return SCAN_EXTS.has(extname(absTarget).toLowerCase()) ? [absTarget] : []
  }
  const out = []
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const ent of entries) {
      const full = join(dir, ent.name)
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name)) continue
        walk(full)
      } else if (ent.isFile() && SCAN_EXTS.has(extname(ent.name).toLowerCase())) {
        out.push(full)
      }
    }
  }
  walk(absTarget)
  return out
}

function readLedger(ledgerPath) {
  let raw
  try {
    raw = readFileSync(ledgerPath, 'utf8')
  } catch (err) {
    throw usageError(`无法读取台账 ${ledgerPath}：${err instanceof Error ? err.message : String(err)}`)
  }
  let data
  try {
    data = JSON.parse(raw)
  } catch (err) {
    throw usageError(`台账不是合法 JSON（${ledgerPath}）：${err instanceof Error ? err.message : String(err)}`)
  }
  if (!data || !Array.isArray(data.entries)) throw usageError(`台账缺少 entries 数组：${ledgerPath}`)
  return data
}

// ---------- 排序与统计 ----------

function sortFindings(findings) {
  return [...findings].sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      a.legacy.localeCompare(b.legacy) ||
      a.entryIds.join(',').localeCompare(b.entryIds.join(',')),
  )
}

function sortChanges(changes) {
  return [...changes].sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column || a.legacy.localeCompare(b.legacy),
  )
}

function summarize(findings) {
  return {
    total: findings.length,
    autoFixable: findings.filter((f) => f.kind === 'auto-fixable').length,
    manual: findings.filter((f) => f.kind === 'manual').length,
    removed: findings.filter((f) => f.states.includes('removed') || f.state === 'removed').length,
  }
}

// ---------- 迁移主流程 ----------

/**
 * 执行迁移检查（默认 dry-run）或安全自动修复。
 * @param {string} target 目标目录或文件
 * @param {{ apply?: boolean, ledgerPath?: string }} [options]
 */
export function migrate(target, options = {}) {
  const { apply = false, ledgerPath = DEFAULT_LEDGER } = options
  const absTarget = resolve(target)
  if (!existsSync(absTarget)) throw usageError(`目标不存在：${target}`)
  const st = statSync(absTarget)
  if (st.isFile() && !SCAN_EXTS.has(extname(absTarget).toLowerCase())) {
    throw usageError(`不支持的文件类型（仅支持 ${[...SCAN_EXTS].join(' / ')}）：${target}`)
  }
  const baseDir = st.isDirectory() ? absTarget : dirname(absTarget)
  const files = collectFiles(absTarget, st)
  const ledger = readLedger(ledgerPath)
  const probes = buildProbes(ledger.entries)

  const records = files.map((absFile) => {
    const raw = readFileSync(absFile, 'utf8')
    const hasBom = raw.startsWith('\uFEFF')
    const body = hasBom ? raw.slice(1) : raw
    const ext = extname(absFile).toLowerCase()
    const rel = toPosix(relative(baseDir, absFile)) || basename(absFile)
    const { findings, autoEdits } = detectInText(body, ext, probes, rel)
    return { absFile, rel, ext, hasBom, raw, body, findings, autoEdits }
  })

  const initialFindings = sortFindings(records.flatMap((r) => r.findings))
  const summary = summarize(initialFindings)
  let changes = []
  let remaining = initialFindings

  if (apply) {
    // 先在内存完成全部文件的替换与校验；任一失败即抛错，此时尚未写任何文件
    const writes = []
    for (const rec of records) {
      const edits = [...rec.autoEdits].sort((a, b) => a.start - b.start || a.end - b.end)
      if (edits.length === 0) continue
      const expected = rec.findings.filter((f) => f.kind === 'auto-fixable').length
      if (edits.length !== expected) {
        throw safetyError(rec.rel, `替换计划数 ${edits.length} 与 auto-fixable 命中数 ${expected} 不一致`)
      }
      for (let i = 0; i < edits.length; i++) {
        const cur = edits[i]
        const prev = edits[i - 1]
        if (prev && cur.start < prev.end) throw safetyError(rec.rel, '替换区间重叠')
        const slice = rec.body.slice(cur.start, cur.end)
        if (slice.toLowerCase() !== cur.legacy.toLowerCase()) {
          throw safetyError(rec.rel, `替换切片与旧名不一致：${slice}`)
        }
      }
      let newBody = rec.body
      for (let i = edits.length - 1; i >= 0; i--) {
        const e = edits[i]
        newBody = newBody.slice(0, e.start) + e.canonical + newBody.slice(e.end)
      }
      // 写前复检：新文本中 auto-fixable 命中必须清零
      const post = detectInText(newBody, rec.ext, probes, rec.rel)
      const residual = post.findings.filter((f) => f.kind === 'auto-fixable')
      if (residual.length > 0) {
        throw safetyError(rec.rel, `自动修复后仍有 ${residual.length} 处 auto-fixable 残留`)
      }
      const expectedDelta = edits.reduce((d, e) => d + (e.canonical.length - e.legacy.length), 0)
      if (newBody.length - rec.body.length !== expectedDelta) {
        throw safetyError(rec.rel, '替换长度校验失败')
      }
      writes.push({ rec, newBody, postFindings: post.findings, edits })
    }

    const written = []
    try {
      for (const w of writes) {
        writeFileSync(w.rec.absFile, (w.rec.hasBom ? '\uFEFF' : '') + w.newBody)
        written.push(w)
      }
    } catch (err) {
      for (const w of written) {
        try {
          writeFileSync(w.rec.absFile, w.rec.raw)
        } catch {
          // 回滚尽力而为
        }
      }
      const rollbackErr = new Error(`写入失败，已回滚：${err instanceof Error ? err.message : String(err)}`)
      rollbackErr.code = 'SAFETY'
      throw rollbackErr
    }

    const postByAbs = new Map(writes.map((w) => [w.rec.absFile, w.postFindings]))
    remaining = sortFindings(records.flatMap((r) => postByAbs.get(r.absFile) ?? r.findings))
    changes = sortChanges(
      writes.flatMap((w) =>
        w.edits.map((e) => ({
          file: w.rec.rel,
          line: e.line,
          column: e.column,
          entryIds: e.entryIds,
          tags: e.tags,
          surface: e.surface,
          legacy: e.legacy,
          canonical: e.canonical,
        })),
      ),
    )
  }

  const manualRemaining = remaining.filter((f) => f.kind === 'manual')
  const removedRemaining = remaining.filter((f) => f.states.includes('removed') || f.state === 'removed')
  let exitCode = 0
  if (apply) {
    if (removedRemaining.length > 0) exitCode = 1
  } else if (removedRemaining.length > 0 || manualRemaining.length > 0) {
    exitCode = 1
  }

  return {
    ok: exitCode === 0,
    apply,
    target,
    summary,
    findings: remaining,
    applied: changes.length,
    changes,
    manualRemaining,
    exitCode,
  }
}

// ---------- CLI ----------

function usage() {
  return [
    '用法：node scripts/doctor/migrate.mjs <目标目录或文件> [--apply] [--json]',
    '',
    '按 docs/deprecations.json 台账检查宿主项目中的废弃 API 写法；默认 dry-run 只读，',
    '绝不修改任何文件；扫描 .html / .vue / .tsx / .jsx / .ts / .js（跳过 node_modules / .git / dist）。',
    '',
    '选项：',
    '  --apply  仅对 auto-fixable 命中做词边界精确替换（manual 项不动，重复执行幂等）',
    '  --json   输出 JSON（{ ok, apply, target, summary, findings[], applied, changes[], manualRemaining[] }）',
    '  --help   显示本帮助',
    '',
    '分类：',
    '  auto-fixable  alias 映射明确且上下文可静态判定的旧事件名 / 旧属性名（边界清晰，可自动替换）',
    '  manual        removed 态、方法/导出/CSS 变量/包导出、映射不唯一或无法静态确定上下文的条目',
    '',
    '退出码：',
    '  0  dry-run 无 removed 命中且无 manual 命中；或 --apply 后无 removed 残留',
    '  1  dry-run 存在 removed 命中或未处理的 manual 命中；或 --apply 后仍有 removed 残留；',
    '     或 --apply 安全校验中止（此时未写任何文件）',
    '  2  参数、目标或台账错误',
  ].join('\n')
}

function printHuman(result) {
  const { target, apply, summary, findings, changes, manualRemaining } = result
  console.log(`OAS-UI 废弃 API 迁移检查：${target}（${apply ? '--apply' : 'dry-run'}）`)
  if (apply) {
    if (changes.length === 0) {
      console.log('未应用自动修复（0 处）。')
    } else {
      console.log(`已应用自动修复 ${changes.length} 处：`)
      for (const c of changes) {
        console.log(`  ${c.file}:${c.line}:${c.column} ${c.legacy} -> ${c.canonical}（${c.entryIds.join(', ')}）`)
      }
    }
  }
  const list = apply ? manualRemaining : findings
  if (list.length === 0) {
    if (!apply) console.log('未发现废弃 API 命中。')
    else console.log('无 manual 残留。')
  } else {
    let currentFile = ''
    for (const f of list) {
      if (f.file !== currentFile) {
        currentFile = f.file
        console.log(`${f.file}:`)
      }
      const stateLabel = f.states.length > 1 ? f.states.join('/') : f.state
      console.log(
        `  ${f.line}:${f.column} [${stateLabel}] ${f.surface} ${f.legacy}${f.canonical ? ` -> ${f.canonical}` : ''}（${f.kind}；条目 ${f.entryIds.join(', ')}；removeIn ${f.removeIn ?? '未定'}）`,
      )
      console.log(`    建议：${f.suggestion}`)
      if (f.kind === 'manual') console.log(`    原因：${f.reason}`)
    }
  }
  console.log(
    `结果：${result.exitCode === 0 ? '通过' : '未通过'}（共 ${summary.total} 处：auto-fixable ${summary.autoFixable} / manual ${summary.manual} / removed ${summary.removed}）`,
  )
  if (!apply && summary.autoFixable > 0) {
    console.log('提示：加 --apply 仅自动修复 auto-fixable 项，manual 项不会改动。')
  }
}

function main(argv) {
  const positional = []
  let apply = false
  let json = false
  let help = false
  for (const arg of argv) {
    if (arg === '--apply') apply = true
    else if (arg === '--json') json = true
    else if (arg === '--help' || arg === '-h') help = true
    else if (arg.startsWith('-')) {
      console.error(`未知参数：${arg}\n\n${usage()}`)
      return 2
    } else positional.push(arg)
  }
  if (help) {
    console.log(usage())
    return 0
  }
  if (positional.length !== 1) {
    console.error(usage())
    return 2
  }
  let result
  try {
    result = migrate(positional[0], { apply })
  } catch (err) {
    console.error(`[migrate] ${err instanceof Error ? err.message : String(err)}`)
    return err && err.code === 'SAFETY' ? 1 : 2
  }
  if (json) {
    console.log(
      JSON.stringify(
        {
          ok: result.ok,
          apply: result.apply,
          target: result.target,
          summary: result.summary,
          findings: result.findings,
          applied: result.applied,
          changes: result.changes,
          manualRemaining: result.manualRemaining,
        },
        null,
        2,
      ),
    )
  } else {
    printHuman(result)
  }
  return result.exitCode
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
