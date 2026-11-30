// 文档站锚点校验门禁：md 内的页内锚点（#frag）与跨页锚点引用必须命中 VitePress 构建产物里的真实 id。
//
// 用 dist 做真值（不自己复刻 slug 算法——VitePress 升级时零漂移风险）；需要先 `pnpm build`。
// 覆盖：packages/docs/docs 下全部 .md 的 `[text](#frag)`、`href="#frag"`、`[text](/path#frag)`、
// `href="/path#frag"` 与相对 md 链接 `[text](./x.md#frag)` / `](../x.md#frag)`。
// 已知边界：markdownlint MD051（github-slugger）与 VitePress slug 在含 `/`、全角括号标题上存在
// 算法分歧——受影响的存量行已按 dist 实测豁免（MD051 disable 注释），本门禁为这些行兜底真死链。
import fs from 'node:fs'
import path from 'node:path'

const DOCS = 'packages/docs/docs'
const DIST = path.join(DOCS, '.vitepress', 'dist')

if (!fs.existsSync(DIST)) {
  console.error('[check:md-anchors] 未找到构建产物 packages/docs/docs/.vitepress/dist —— 先跑 pnpm build')
  process.exit(1)
}

/** 递归收集目录下某扩展名的全部文件 */
function walk(dir, ext, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, ext, out)
    else if (entry.name.endsWith(ext)) out.push(full)
  }
  return out
}

/** dist html → 全部 id 集合 */
function idsOf(htmlFile) {
  const html = fs.readFileSync(htmlFile, 'utf8')
  const ids = new Set()
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1])
  return ids
}

/** md 对应的 dist html 路径；页面对不上（如未构建的新页）返回 null */
function distHtmlFor(mdFile) {
  const rel = path.relative(DOCS, mdFile).replace(/\\/g, '/').replace(/\.md$/, '.html')
  const candidate = path.join(DIST, rel)
  return fs.existsSync(candidate) ? candidate : null
}

/** 尽力解码（%E5%.. 形态）；解码失败按原样 */
function tryDecode(frag) {
  try {
    return decodeURIComponent(frag)
  } catch {
    return frag
  }
}

/** 与真实 id 的最接近建议（公共前缀长度最长者） */
function closest(frag, ids) {
  let best = ''
  let bestLen = 0
  for (const id of ids) {
    let common = 0
    while (common < frag.length && common < id.length && frag[common] === id[common]) common++
    if (common > bestLen) {
      bestLen = common
      best = id
    }
  }
  return best
}

const mdFiles = walk(DOCS, '.md').filter((f) => !f.includes('.vitepress'))
const dead = []
let checked = 0
let checkedFiles = 0

/** dist html 缓存（跨页校验复用，避免重复读盘） */
const distIdsCache = new Map()
function distIds(htmlFile) {
  if (!distIdsCache.has(htmlFile)) distIdsCache.set(htmlFile, idsOf(htmlFile))
  return distIdsCache.get(htmlFile)
}

/** 站点路径 → dist html：/components/table → dist/components/table.html；/ → dist/index.html；.html 后缀容错 */
function distHtmlForSitePath(sitePath) {
  let rel = sitePath
    .replace(/^\//, '')
    .replace(/\/$/, '')
    .replace(/\.html$/, '')
  if (rel === '') rel = 'index'
  const candidate = path.join(DIST, `${rel}.html`)
  return fs.existsSync(candidate) ? candidate : null
}

for (const md of mdFiles) {
  const html = distHtmlFor(md)
  if (!html) continue // 无对应产物（新页未构建等）——构建后自然覆盖
  const ids = distIds(html)
  const lines = fs.readFileSync(md, 'utf8').split('\n')
  checkedFiles++
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // 页内锚点：](#frag) 与 href="#frag"
    const refs = []
    for (const m of line.matchAll(/\]\(#([^)\s]+)\)/g)) refs.push({ frag: m[1], target: html })
    for (const m of line.matchAll(/href="#([^"]+)"/g)) refs.push({ frag: m[1], target: html })
    // 跨页锚点：](/path#frag) 与 href="/path#frag"（T11 新 guide 的重灾区——标题改名静默断链）
    for (const m of line.matchAll(/\]\((\/[^)\s]*?)#([^)\s]+)\)/g)) {
      const target = distHtmlForSitePath(m[1])
      if (target) refs.push({ frag: m[2], target, crossPage: m[1] })
    }
    for (const m of line.matchAll(/href="(\/[^"]*?)#([^"]+)"/g)) {
      const target = distHtmlForSitePath(m[1])
      if (target) refs.push({ frag: m[2], target, crossPage: m[1] })
    }
    // 相对 md 跨页锚点：](./x.md#frag) /](../x.md#frag)——按当前 md 所在目录解析
    for (const m of line.matchAll(/\]\((\.{1,2}\/[^)\s]*?\.md)#([^)\s]+)\)/g)) {
      const target = distHtmlFor(path.join(path.dirname(md), m[1]))
      if (target) refs.push({ frag: m[2], target, crossPage: m[1] })
    }
    for (const { frag: raw, target, crossPage } of refs) {
      checked++
      const frag = tryDecode(raw)
      const targetIds = target === html ? ids : distIds(target)
      if (targetIds.has(frag)) continue
      dead.push({
        file: path.relative('.', md),
        line: i + 1,
        display: crossPage ? `${crossPage}#${frag}` : `#${frag}`,
        suggestion: closest(frag, targetIds),
      })
    }
  }
}

// fail-closed 下限：引用数显著低于预期 = 提取正则退化（静默少检比误报更危险）。
// 当前全站 76 个引用，留 ~8% 余量；正常删链接不会触线，正则坏掉会。
const MIN_REFS = 70
if (checked < MIN_REFS) {
  console.error(
    `[check:md-anchors] 引用计数 ${checked} 低于下限 ${MIN_REFS}——锚点提取可能已退化（正则/目录漂移），按失败处理`,
  )
  process.exit(1)
}

if (dead.length > 0) {
  console.error(`[check:md-anchors] 锚点死链 ${dead.length} 处（共检查 ${checkedFiles} 页 / ${checked} 个引用）：`)
  for (const d of dead) {
    const hint = d.suggestion ? `，最接近的真实 id：${d.suggestion}` : '，dist 中无相近 id'
    console.error(`  ✗ ${d.file}:${d.line} → ${d.display}${hint}`)
  }
  process.exit(1)
}
console.log(`[check:md-anchors] 锚点校验通过：${checkedFiles} 页 / ${checked} 个引用，死链 0`)
