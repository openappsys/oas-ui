// 文档站页内锚点校验门禁：md 内的页内锚点引用（#frag）必须命中 VitePress 构建产物里的真实 id。
//
// 用 dist 做真值（不自己复刻 slug 算法——VitePress 升级时零漂移风险）；需要先 `pnpm build`。
// 覆盖：packages/docs/docs 下全部 .md 的 `[text](#frag)` 与 `href="#frag"` 引用。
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

for (const md of mdFiles) {
  const html = distHtmlFor(md)
  if (!html) continue // 无对应产物（新页未构建等）——构建后自然覆盖
  const ids = idsOf(html)
  const lines = fs.readFileSync(md, 'utf8').split('\n')
  checkedFiles++
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const refs = []
    for (const m of line.matchAll(/\]\(#([^)\s]+)\)/g)) refs.push(m[1])
    for (const m of line.matchAll(/href="#([^"]+)"/g)) refs.push(m[1])
    for (const raw of refs) {
      checked++
      const frag = tryDecode(raw)
      if (ids.has(frag)) continue
      dead.push({
        file: path.relative('.', md),
        line: i + 1,
        frag,
        suggestion: closest(frag, ids),
      })
    }
  }
}

if (dead.length > 0) {
  console.error(`[check:md-anchors] 页内锚点死链 ${dead.length} 处（共检查 ${checkedFiles} 页 / ${checked} 个引用）：`)
  for (const d of dead) {
    const hint = d.suggestion ? `，最接近的真实 id：${d.suggestion}` : '，dist 中无相近 id'
    console.error(`  ✗ ${d.file}:${d.line} → #${d.frag}${hint}`)
  }
  process.exit(1)
}
console.log(`[check:md-anchors] 页内锚点校验通过：${checkedFiles} 页 / ${checked} 个引用，死链 0`)
