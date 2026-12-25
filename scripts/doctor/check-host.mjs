#!/usr/bin/env node
/**
 * OAS-UI 宿主接线只读体检（零第三方依赖，仅 Node 内置模块）。
 *
 * 用法：
 *   node scripts/doctor/check-host.mjs <目标目录或 HTML 文件> [--json]
 *
 * 目标可以是源码目录、单个 HTML/Vue/TSX/JSX/TS/JS 文件，或构建产物目录（如 dist/）。
 * 脚本**默认只读**：只读取目标文件与仓库内注册表/清单，绝不修改目标文件。
 *
 * 检查项（PASS / WARN / FAIL 分级，含文件:行号与修复建议）：
 * - FAIL missing-theme：使用了 <oas-*> 标签但全部入口/HTML 均未引入 @oas-ui/theme
 * - FAIL unregistered-tag：使用了具体 <oas-*> 标签，但项目内既无对应子路径注册导入、
 *   也无 @oas-ui/ui 全量导入 / cdn.js；标签→注册入口映射从 @oas-ui/ui 实际源码静态
 *   import 关系推导（不手工臆造豁免表）
 * - FAIL internal-dist-import：误用 @oas-ui/ui/dist/... 内部文件路径导入组件（绕过自注册入口）
 * - WARN hardcoded-color：内联 style 或 <style> 中直接写死十六进制/rgb/hsl 色值
 * - WARN vue-hijack-attr：在 .vue / HTML 模板里用与 DOM 方法/属性同名的属性
 * - WARN icon-register：显式使用 <oas-icon> 但未见图标集注册
 *
 * 退出码：有 FAIL 为 1；仅 WARN 或全部 PASS 为 0；参数/目标错误为 2。
 * `--json` 输出 `{ ok, errors, warnings, findings[] }`。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../..')

const SCAN_EXTS = new Set(['.html', '.vue', '.tsx', '.jsx', '.ts', '.js', '.mjs', '.cjs'])
const TEMPLATE_EXTS = new Set(['.html', '.vue', '.tsx', '.jsx'])
/** 递归扫描时跳过的目录（目标自身是 dist 等目录时仍会扫描） */
const SKIP_DIRS = new Set(['node_modules', '.git', '.vitepress', 'dist', '.next', '.nuxt', '.output', 'coverage'])

/**
 * 与 DOM 方法/属性同名的属性：在 Vue 自定义元素上写 property 会覆盖元素方法或撞原生属性。
 * （prepend / append / before / after / remove / focus / click 等为 Element/Node 方法；
 * prefix 为 Element.prefix；suffix 与 blur 见接入 FAQ。）
 */
const HIJACK_ATTRS = new Set([
  'prepend',
  'append',
  'before',
  'after',
  'replacewith',
  'replace-with',
  'remove',
  'prefix',
  'suffix',
  'blur',
  'focus',
  'click',
])

const CHECK_CODES = [
  'missing-theme',
  'unregistered-tag',
  'internal-dist-import',
  'hardcoded-color',
  'vue-hijack-attr',
  'icon-register',
]

/** 色值字面量：hex / rgb(a) / hsl(a) */
const COLOR_RE =
  /rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?(?:\s*,\s*[\d.]+%?\s*)?\)|hsla?\([^)]*\)|#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b/g

// ---------- 通用工具 ----------

/** 预计算行起点，把字符偏移换算为 1-based 行号 */
function makeLineAt(text) {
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
    return lo + 1
  }
}

/** 用空格替换注释内容，保留换行以维持偏移与行号 */
function blankOut(text) {
  return text.replace(/[^\n]/g, ' ')
}

function stripBlockComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, blankOut).replace(/\/\*[\s\S]*?\*\//g, blankOut)
}

/** 在文本中找出硬编码色值字面量（返回字符偏移） */
function findColorLiterals(text) {
  const out = []
  for (const m of text.matchAll(COLOR_RE)) {
    const idx = m.index ?? 0
    const literal = m[0]
    if (literal.startsWith('#')) {
      const prev = idx > 0 ? text[idx - 1] : ''
      // 排除 foo#fff 与 url(#fade) 片段 id 等非色值场景
      if (/[0-9A-Za-z_-]/.test(prev)) continue
      if (
        prev === '(' &&
        text
          .slice(Math.max(0, idx - 8), idx)
          .toLowerCase()
          .endsWith('url(')
      )
        continue
    }
    out.push({ index: idx, literal })
  }
  return out
}

/** 循环注册块的数组字面量：`for (... of [ ... ])`（兼容 TS `] as const)` 与压缩后无空格形态） */
const LOOP_REGISTER_RE = /\bfor\s*\([^)]*\bof\s*\[([\s\S]*?)\]\s*(?:as\s+const\s*)?\)/g
/** 引号内的 OAS 标签字面量（单引号 / 双引号 / 反引号） */
const TAG_LITERAL_RE = /['"`](oas-[a-z0-9-]+)['"`]/g

/**
 * 从任意 JS/TS 文本提取「被注册的 oas-* 标签」：
 * - 字面量注册：`customElements.define('oas-x', ...)`（兼容三种引号，含压缩后反引号形态）；
 * - 循环元组注册：`for (... of [ ['oas-a', ClsA], ... ])` 数组块内仅提取标签字面量
 *   （不对整份 bundle 无差别匹配 `oas-*` 字符串，避免把 `querySelector('oas-...')` 误算为注册）。
 * @param {string} text 文件内容
 * @returns {Set<string>}
 */
export function extractDefinedTags(text) {
  const tags = new Set()
  for (const m of text.matchAll(/customElements\.define\(\s*['"`](oas-[a-z0-9-]+)['"`]/g)) {
    tags.add(m[1])
  }
  for (const m of text.matchAll(LOOP_REGISTER_RE)) {
    for (const t of (m[1] ?? '').matchAll(TAG_LITERAL_RE)) tags.add(t[1])
  }
  return tags
}

/** 定位标签字面量在文本中首次出现的位置（换算为 1-based 行号；找不到回落第 1 行） */
function definedTagLine(text, lineAt, tag) {
  const m = new RegExp(`['"\`]${tag}['"\`]`).exec(text)
  return m ? lineAt(m.index) : 1
}

// ---------- 目标文件收集 ----------

function collectFiles(target) {
  const st = statSync(target)
  if (st.isFile()) return [target]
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
  walk(target)
  return out
}

// ---------- 从 @oas-ui/ui 实际源码推导「标签 → 注册入口」映射 ----------

/** 相对 @oas-ui/ui 根目录的路径规范化（统一正斜杠） */
function toPosix(p) {
  return p.replace(/\\/g, '/')
}

/**
 * 扫描 @oas-ui/ui 的 src 或 dist 目录：
 * - 每个 `index.<ext>` 视为一个子路径入口（相对路径去掉 `/index.<ext>`）；
 * - 入口之间的相对 import（解析到另一个入口文件）视为传递注册边；
 * - 入口内 `customElements.define('oas-xxx', ...)` 视为该入口直接注册的标签；
 * - 传递闭包得出「子路径入口 → 注册的全部标签」，并与 families / cdn 打包文件对应。
 */
export function scanRegistryDir(root, ext) {
  const indexName = `index${ext}`
  const entryFiles = new Map() // abs file -> subpath（'' 表示全量根入口）
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name)
      if (ent.isDirectory()) {
        if (ent.name === 'node_modules' || ent.name === '.git') continue
        walk(full)
      } else if (ent.isFile() && ent.name === indexName) {
        const rel = toPosix(relative(root, full))
        const sub = rel === indexName ? '' : rel.slice(0, -(indexName.length + 1))
        entryFiles.set(resolve(full), sub)
      }
    }
  }
  walk(root)

  const contentCache = new Map()
  const read = (file) => {
    if (!contentCache.has(file)) contentCache.set(file, readFileSync(file, 'utf8'))
    return contentCache.get(file)
  }

  const directTags = new Map()
  const edges = new Map()
  for (const file of entryFiles.keys()) {
    const text = read(file)
    directTags.set(file, extractDefinedTags(text))

    const next = new Set()
    for (const m of text.matchAll(/(?:from\s*|import\s*|import\s*\(\s*)['"](\.\.?\/[^'"]+)['"]/g)) {
      const spec = m[1]
      const base = resolve(dirname(file), spec)
      const candidates = [base, base.replace(/\.js$/, ext), join(base, indexName), `${base}${ext}`]
      for (const cand of candidates) {
        if (entryFiles.has(cand)) {
          next.add(cand)
          break
        }
      }
    }
    edges.set(file, next)
  }

  const memo = new Map()
  const visiting = new Set()
  const tagsOf = (file) => {
    if (memo.has(file)) return memo.get(file)
    if (visiting.has(file)) return new Set()
    visiting.add(file)
    const set = new Set(directTags.get(file) ?? [])
    for (const nextFile of edges.get(file) ?? []) {
      for (const tag of tagsOf(nextFile)) set.add(tag)
    }
    visiting.delete(file)
    memo.set(file, set)
    return set
  }

  const entryTags = new Map() // subpath -> Set(tag)
  const tagToEntries = new Map() // tag -> Set(subpath)
  for (const [file, sub] of entryFiles) {
    if (!sub) continue
    const tags = tagsOf(file)
    entryTags.set(sub, tags)
    for (const tag of tags) {
      if (!tagToEntries.has(tag)) tagToEntries.set(tag, new Set())
      tagToEntries.get(tag).add(sub)
    }
  }

  // 家族入口（按需 CDN / 家族打包）：src/families/<family>.ts 或 dist/cdn/<family>.js
  const familyTags = new Map()
  if (ext === '.ts') {
    const familiesDir = join(root, 'families')
    if (existsSync(familiesDir)) {
      for (const name of readdirSync(familiesDir)) {
        if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue
        const family = name.slice(0, -'.ts'.length)
        const file = join(familiesDir, name)
        const text = read(file)
        const tags = new Set()
        for (const m of text.matchAll(/(?:from\s*|import\s*|import\s*\(\s*)['"](\.\.?\/[^'"]+)['"]/g)) {
          const base = resolve(dirname(file), m[1])
          for (const cand of [base, base.replace(/\.js$/, '.ts')]) {
            if (entryFiles.has(cand)) {
              for (const tag of tagsOf(cand)) tags.add(tag)
              break
            }
          }
        }
        familyTags.set(family, tags)
      }
    }
  } else {
    const cdnDir = join(root, 'cdn')
    if (existsSync(cdnDir)) {
      for (const name of readdirSync(cdnDir)) {
        if (!name.endsWith('.js')) continue
        const text = read(join(cdnDir, name))
        familyTags.set(name.slice(0, -'.js'.length), extractDefinedTags(text))
      }
    }
  }

  return { entryTags, tagToEntries, familyTags }
}

/** 定位 @oas-ui/ui：优先生成目标项目 node_modules，再回退脚本所在仓库 packages/ui */
function findUiRoot(targetPath) {
  const st = statSync(targetPath)
  let dir = resolve(st.isDirectory() ? targetPath : dirname(targetPath))
  while (true) {
    const cand = join(dir, 'node_modules', '@oas-ui', 'ui')
    if (existsSync(join(cand, 'package.json'))) return cand
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  const repoUi = join(REPO_ROOT, 'packages/ui')
  if (existsSync(join(repoUi, 'package.json'))) return repoUi
  return null
}

function loadRegistry(uiRoot) {
  if (!uiRoot) return null
  const src = join(uiRoot, 'src')
  if (existsSync(src)) return scanRegistryDir(src, '.ts')
  const dist = join(uiRoot, 'dist')
  if (existsSync(dist)) return scanRegistryDir(dist, '.js')
  return null
}

/**
 * 从 docs/api-manifest 读取各标签声明的属性名（用于判断静态属性是否确为组件 API，
 * 避免对 oas-ellipsis 的 suffix、oas-backdrop 的 blur 等合法属性误报冲突告警）。
 */
function loadDeclaredAttrs() {
  const map = new Map()
  const dir = join(REPO_ROOT, 'docs/api-manifest')
  if (!existsSync(dir)) return map
  for (const name of readdirSync(dir)) {
    if (!name.startsWith('oas-') || !name.endsWith('.json')) continue
    try {
      const data = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      const tag = name.slice(0, -'.json'.length)
      const attrs = new Set()
      for (const a of data.attrs ?? []) if (typeof a?.name === 'string') attrs.add(a.name.toLowerCase())
      map.set(tag, attrs)
    } catch {
      // 单个清单损坏不影响其余标签
    }
  }
  return map
}

// ---------- 从目标文件抽取 import / 标签 / 样式 ----------

/** 抽取文件内所有可能承载模块引用的字符串（import/export/require/src/href/CSS @import） */
function extractRefs(text, ext) {
  const refs = []
  const push = (index, value, kind) => {
    if (value) refs.push({ index, value, kind })
  }
  const isTemplate = TEMPLATE_EXTS.has(ext)

  // ES import / export ... from / 副作用 import（排除动态 import(...)，由下方单独处理）
  for (const m of text.matchAll(/(?:^|[\n;])\s*(?:import|export)\b(?!\s*\()[^;'"`]*?['"]([^'"]+)['"]/g)) {
    const spec = m[1]
    const quoteIdx = m[0].lastIndexOf(spec)
    push((m.index ?? 0) + quoteIdx, spec, 'import')
  }
  // 动态 import() / require()
  for (const m of text.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1]
    const quoteIdx = m[0].indexOf(spec)
    push((m.index ?? 0) + quoteIdx, spec, 'import')
  }
  // CSS @import（含 <style> / .vue style 块）
  for (const m of text.matchAll(/@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)['"]?\s*\)?/g)) {
    const spec = m[1]
    const idx = (m.index ?? 0) + m[0].indexOf(spec)
    push(idx, spec, 'css-import')
  }
  // HTML / JSX 的 src/href 属性
  if (isTemplate) {
    for (const m of text.matchAll(/\b(?:src|href)\s*=\s*['"]([^'"]+)['"]/gi)) {
      const spec = m[1]
      const quoteIdx = m[0].indexOf(spec)
      push((m.index ?? 0) + quoteIdx, spec, 'asset')
    }
  }
  return refs
}

/** 对单个引用字符串分类：只关心 @oas-ui/* 相关引用与 theme/index.css */
function classifyRef(raw) {
  const clean = raw.trim()
  if (!clean) return null
  if (!clean.includes('@oas-ui/')) {
    if (/(?:^|\/)theme\/index\.css(?:[?#].*)?$/i.test(clean)) return { pkg: 'theme', sub: '' }
    return null
  }
  const at = clean.indexOf('@oas-ui/')
  const body = clean.slice(at)
  const m = /^@oas-ui\/([a-z0-9-]+)(?:@[^/]*)?(?:\/([^?#]*))?/i.exec(body)
  if (!m) return null
  const pkg = m[1].toLowerCase()
  let sub = m[2] ?? ''
  sub = sub.replace(/^\/+/, '').replace(/\/+$/, '')
  if (pkg === 'theme') return { pkg: 'theme', sub }
  if (pkg === 'icons') return { pkg: 'icons', sub }
  if (pkg === 'ui') return { pkg: 'ui', sub }
  return null
}

// ---------- 体检主流程 ----------

/**
 * 执行只读体检。
 * @param {string} target 目标目录或 HTML 文件
 * @returns {{ ok: boolean, errors: number, warnings: number, findings: Array }}
 */
export function checkHost(target) {
  const absTarget = resolve(target)
  if (!existsSync(absTarget)) {
    throw new Error(`目标不存在：${target}`)
  }
  const st = statSync(absTarget)
  const baseDir = st.isDirectory() ? absTarget : dirname(absTarget)
  const files = collectFiles(absTarget)
  if (files.length === 0) {
    throw new Error(`目标内未找到可检查文件（支持 ${[...SCAN_EXTS].join(' / ')}）：${target}`)
  }

  const registry = loadRegistry(findUiRoot(absTarget))
  const declaredAttrs = loadDeclaredAttrs()

  const findings = []
  const addFinding = (severity, code, file, line, message, suggestion) => {
    findings.push({ severity, code, file, line, message, suggestion })
  }

  // 全局信号
  const themeRefs = []
  const fullImportRefs = []
  const familyImports = new Set()
  const entryImports = new Map() // subpath -> { file, line }
  const iconRefs = []
  let iconApiUsed = false
  const internalDistRefs = []
  const directDefines = new Map() // tag -> { file, line }
  const tagsUsed = new Map() // tag -> Array<{ file, line }>

  for (const absFile of files) {
    const rel = toPosix(relative(baseDir, absFile)) || basename(absFile)
    const text = readFileSync(absFile, 'utf8').replace(/^\uFEFF/, '')
    const ext = extname(absFile).toLowerCase()
    const lineAt = makeLineAt(text)

    // 1) 引用分类
    for (const ref of extractRefs(text, ext)) {
      const cls = classifyRef(ref.value)
      if (!cls) continue
      const loc = { file: rel, line: lineAt(ref.index) }
      if (cls.pkg === 'theme') {
        themeRefs.push({ ...loc, value: ref.value })
        continue
      }
      if (cls.pkg === 'icons') {
        iconRefs.push({ ...loc, value: ref.value })
        continue
      }
      // @oas-ui/ui
      const sub = cls.sub
      if (sub === '') {
        fullImportRefs.push({ ...loc, value: ref.value })
        continue
      }
      if (sub === 'dist/cdn.js' || sub === 'dist/cdn.all.js') {
        fullImportRefs.push({ ...loc, value: ref.value })
        continue
      }
      if (sub.startsWith('dist/cdn/') && sub.endsWith('.js')) {
        const family = sub.slice('dist/cdn/'.length, -'.js'.length)
        familyImports.add(family)
        continue
      }
      if (sub.startsWith('dist/')) {
        internalDistRefs.push({ ...loc, value: ref.value, sub })
        continue
      }
      if (sub.startsWith('cdn/')) {
        const family = sub
          .slice('cdn/'.length)
          .replace(/\/index$/, '')
          .replace(/\.js$/, '')
        if (family === '') fullImportRefs.push({ ...loc, value: ref.value })
        else familyImports.add(family)
        continue
      }
      if (sub === 'ssr' || sub.startsWith('ssr/')) continue
      // 子路径入口：去掉查询串/尾部 .js 与 /index 后对齐注册表
      const entry = sub.replace(/\.(js|ts)$/, '').replace(/\/index$/, '')
      if (!entryIncludes(registry, entry)) continue
      if (!entryImports.has(entry)) entryImports.set(entry, loc)
    }

    // 2) 直接注册（构建产物扫描时大包内嵌 customElements.define / 循环元组注册）
    for (const tag of extractDefinedTags(text)) {
      const lower = tag.toLowerCase()
      if (!directDefines.has(lower)) directDefines.set(lower, { file: rel, line: definedTagLine(text, lineAt, tag) })
    }
    if (/\bregisterIcon(?:Library|Alias)?\s*\(/.test(text)) iconApiUsed = true

    // 3) 标签使用（模板/JSX 标签 + document.createElement）
    if (TEMPLATE_EXTS.has(ext)) {
      const masked = stripBlockComments(text)
      for (const m of masked.matchAll(/<\s*(oas-[a-z0-9-]+)\b/gi)) {
        const tag = m[1].toLowerCase()
        if (!tagsUsed.has(tag)) tagsUsed.set(tag, [])
        tagsUsed.get(tag).push({ file: rel, line: lineAt(m.index ?? 0) })
      }
    }
    for (const m of text.matchAll(/createElement\(\s*['"](oas-[a-z0-9-]+)['"]/gi)) {
      const tag = m[1].toLowerCase()
      if (!tagsUsed.has(tag)) tagsUsed.set(tag, [])
      tagsUsed.get(tag).push({ file: rel, line: lineAt(m.index ?? 0) })
    }

    // 4) 硬编码色值（内联 style / JSX style 对象 / <style> 块）
    if (TEMPLATE_EXTS.has(ext)) {
      const scanStyleText = (value, baseOffset, label) => {
        for (const hit of findColorLiterals(value)) {
          addFinding(
            'WARN',
            'hardcoded-color',
            rel,
            lineAt(baseOffset + hit.index),
            `${label}写死色值 ${hit.literal}`,
            '颜色改用 CSS 变量 token，如 var(--oas-color-*)（含暗色变体）',
          )
        }
      }
      for (const m of text.matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        const val = m[1] ?? m[2] ?? ''
        const valOffset = (m.index ?? 0) + m[0].indexOf(val)
        scanStyleText(val, valOffset, '内联样式')
      }
      if (ext === '.tsx' || ext === '.jsx') {
        for (const m of text.matchAll(/\bstyle\s*=\s*\{\{([\s\S]*?)\}\}/g)) {
          const val = m[1] ?? ''
          const valOffset = (m.index ?? 0) + m[0].indexOf(val)
          scanStyleText(val, valOffset, '内联 style 对象')
        }
      }
    }
    for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      const inner = m[1] ?? ''
      const innerOffset = (m.index ?? 0) + m[0].indexOf(inner)
      const stripped = inner.replace(/\/\*[\s\S]*?\*\//g, blankOut)
      for (const hit of findColorLiterals(stripped)) {
        addFinding(
          'WARN',
          'hardcoded-color',
          rel,
          lineAt(innerOffset + hit.index),
          `<style> 中写死色值 ${hit.literal}`,
          '颜色改用 CSS 变量 token，如 var(--oas-color-*)（含暗色变体）',
        )
      }
    }

    // 5) Vue / HTML 模板中与 DOM 方法/属性同名的冲突属性
    if (ext === '.vue' || ext === '.html') {
      for (const tagMatch of text.matchAll(/<\s*oas-[a-z0-9-]+\b[^>]*>/gi)) {
        const tagText = tagMatch[0]
        const tagName = /<\s*(oas-[a-z0-9-]+)/i.exec(tagText)?.[1]?.toLowerCase() ?? ''
        const declared = declaredAttrs.get(tagName)
        for (const attrMatch of tagText.matchAll(/\s([^\s=/>]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/g)) {
          const rawName = attrMatch[1]
          let bound = false
          let name = rawName
          if (name.startsWith('v-bind:')) {
            bound = true
            name = name.slice('v-bind:'.length)
          } else if (name.startsWith(':')) {
            bound = true
            name = name.slice(1)
          }
          if (name.startsWith('@') || name.startsWith('#') || name.startsWith('v-')) continue
          name = name.split('.')[0]
          const key = name.toLowerCase()
          if (!HIJACK_ATTRS.has(key)) continue
          // 静态属性若确为组件声明过的 API（如 oas-ellipsis 的 suffix、oas-backdrop 的 blur）则不算误用
          if (!bound && declared?.has(key)) continue
          if (bound && ext !== '.vue') continue
          const attrOffset = (tagMatch.index ?? 0) + attrMatch.index + attrMatch[0].indexOf(rawName)
          addFinding(
            'WARN',
            'vue-hijack-attr',
            rel,
            lineAt(attrOffset),
            `属性 ${rawName} 与 DOM 方法/属性同名（${tagName}），在框架里写入 property 可能覆盖元素方法`,
            '改用组件规范属性（如 prefix-text / suffix-text）；确需动态值时用 ref 赋值组件 property，避免与 DOM 属性同名',
          )
        }
      }
    }
  }

  const firstTag = [...tagsUsed.values()][0]?.[0]

  // 6) missing-theme
  if (tagsUsed.size > 0 && themeRefs.length === 0) {
    addFinding(
      'FAIL',
      'missing-theme',
      firstTag?.file ?? '',
      firstTag?.line ?? 1,
      '使用了 <oas-*> 标签，但全部入口/HTML 均未引入 @oas-ui/theme',
      '在入口引入 import \'@oas-ui/theme\'（或 CDN <link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />）',
    )
  }

  // 7) internal-dist-import
  for (const ref of internalDistRefs) {
    const derived = distPathToEntry(ref.sub, registry)
    const suggestion = derived
      ? `改用子路径入口 import '@oas-ui/ui/${derived}'（自动注册）；不要直接引入 dist/ 下的组件文件`
      : "改用子路径入口，如 import '@oas-ui/ui/<group>/<name>'（自动注册）；不要直接引入 dist/ 下的组件文件"
    addFinding(
      'FAIL',
      'internal-dist-import',
      ref.file,
      ref.line,
      `误用内部产物路径 ${ref.value} 导入组件（绕过自注册入口）`,
      suggestion,
    )
  }

  // 8) unregistered-tag
  const fullImported = fullImportRefs.length > 0
  for (const [tag, locs] of [...tagsUsed.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (fullImported || directDefines.has(tag)) continue
    const entries = registry?.tagToEntries.get(tag) ?? new Set()
    const registeredByEntry = [...entryImports.keys()].some((e) => entries.has(e))
    const registeredByFamily = [...familyImports].some((f) => registry?.familyTags.get(f)?.has(tag))
    if (registeredByEntry || registeredByFamily) continue
    const first = locs[0]
    const entryHint = [...entries].sort()[0]
    const suggestion = entryHint
      ? `import '@oas-ui/ui/${entryHint}'（或 import '@oas-ui/ui' 全量引入）`
      : "import '@oas-ui/ui/<group>/<name>'（对应组件子路径）或 import '@oas-ui/ui' 全量引入"
    addFinding(
      'FAIL',
      'unregistered-tag',
      first.file,
      first.line,
      `标签 <${tag}> 未注册：项目内无对应子路径注册导入，也无 @oas-ui/ui 全量导入 / cdn.js（共使用 ${locs.length} 处）`,
      suggestion,
    )
  }

  // 9) icon-register（显式使用 <oas-icon> 但未见图标集注册）
  if (tagsUsed.has('oas-icon')) {
    const iconRegistered = fullImported || familyImports.size > 0 || iconRefs.length > 0 || iconApiUsed
    if (!iconRegistered) {
      const loc = tagsUsed.get('oas-icon')[0]
      addFinding(
        'WARN',
        'icon-register',
        loc.file,
        loc.line,
        '显式使用 <oas-icon> 但未见图标集注册，按名称引用的图标可能显示为空',
        "import '@oas-ui/icons/register' 一次即可；或使用全量 CDN 包 / 提供图标 slot",
      )
    }
  }

  // 稳定排序：按检查项顺序，再按文件行号
  const order = new Map(CHECK_CODES.map((c, i) => [c, i]))
  findings.sort((a, b) => {
    const d = (order.get(a.code) ?? 99) - (order.get(b.code) ?? 99)
    if (d !== 0) return d
    return a.file.localeCompare(b.file) || a.line - b.line
  })

  // 去重（同一处引用可能被多种抽取正则命中）
  const seen = new Set()
  const uniqueFindings = findings.filter((f) => {
    const key = `${f.code}|${f.file}|${f.line}|${f.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const errors = uniqueFindings.filter((f) => f.severity === 'FAIL').length
  const warnings = uniqueFindings.filter((f) => f.severity === 'WARN').length
  return { ok: errors === 0, errors, warnings, findings: uniqueFindings }
}

/** 从 dist 内部文件路径反推对应子路径入口（如 dist/basic/button/oas-button.js → basic/button） */
function distPathToEntry(sub, registry) {
  if (!registry) return null
  const stem = sub
    .slice('dist/'.length)
    .replace(/\.(js|ts)$/, '')
    .replace(/\/index$/, '')
  const candidates = [stem, stem.replace(/\/[^/]+$/, '')]
  for (const cand of candidates) {
    if (registry.entryTags.has(cand)) return cand
  }
  return null
}

/** 检查子路径是否为注册表内某入口的子路径或前缀 */
function entryIncludes(registry, entry) {
  if (!registry) return true // 无法加载注册表时仍按入口记录（注册判定会走未知映射）
  return registry.entryTags.has(entry)
}

// ---------- CLI ----------

function usage() {
  return [
    '用法：node scripts/doctor/check-host.mjs <目标目录或HTML文件> [--json]',
    '',
    '只读体检宿主接线是否完整；检查项：missing-theme / unregistered-tag /',
    'internal-dist-import（FAIL），hardcoded-color / vue-hijack-attr / icon-register（WARN）。',
    '退出码：有 FAIL 为 1，仅 WARN 为 0，参数/目标错误为 2。',
  ].join('\n')
}

function printHuman(target, result) {
  const { ok, errors, warnings, findings } = result
  console.log(`OAS-UI 宿主接线只读体检：${target}`)
  for (const code of CHECK_CODES) {
    const list = findings.filter((f) => f.code === code)
    if (list.length === 0) {
      console.log(`[PASS] ${code}`)
      continue
    }
    const hasFail = list.some((f) => f.severity === 'FAIL')
    console.log(`[${hasFail ? 'FAIL' : 'WARN'}] ${code}（${list.length} 项）`)
    for (const f of list) {
      console.log(`  ${f.file}:${f.line} ${f.message}`)
      console.log(`    修复：${f.suggestion}`)
    }
  }
  const verdict = ok
    ? warnings > 0
      ? `通过（0 FAIL，${warnings} WARN）`
      : '通过（0 FAIL，0 WARN）'
    : `失败（${errors} FAIL，${warnings} WARN）`
  console.log(`结果：${verdict}`)
}

function main(argv) {
  const positional = []
  let json = false
  for (const arg of argv) {
    if (arg === '--json') json = true
    else if (arg === '--help' || arg === '-h') {
      console.log(usage())
      return 0
    } else if (arg.startsWith('-')) {
      console.error(`未知参数：${arg}\n${usage()}`)
      return 2
    } else positional.push(arg)
  }
  const target = positional[0]
  if (!target) {
    console.error(usage())
    return 2
  }
  let result
  try {
    result = checkHost(target)
  } catch (err) {
    console.error(`[doctor] ${err instanceof Error ? err.message : String(err)}`)
    return 2
  }
  if (json) {
    console.log(
      JSON.stringify(
        { ok: result.ok, errors: result.errors, warnings: result.warnings, findings: result.findings },
        null,
        2,
      ),
    )
  } else {
    printHuman(target, result)
  }
  return result.ok ? 0 : 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
