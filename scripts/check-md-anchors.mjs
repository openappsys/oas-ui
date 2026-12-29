// 文档站锚点校验门禁：md 内的页内锚点（#frag）与跨页锚点引用必须命中 VitePress 构建产物里的真实 id。
//
// 用 dist 做真值（不自己复刻 slug 算法——VitePress 升级时零漂移风险）；需要先 `pnpm build`。
// 覆盖：packages/docs/docs 下全部 .md 的 `[text](#frag)`、`href="#frag"`、`[text](/path#frag)`、
// `href="/path#frag"`（含 demo JSON / 代码块里的 href——组件 demo 的 items 数据同样会进站点）与
// 相对 md 链接 `[text](./x.md#frag)` / `](../x.md#frag)`。
// 加固（S3）：跨页目标 HTML 不存在（dist 无对应页面）时不再静默跳过——静默跳过会放走「整页 404」
// 级死链（demo 数据里的示意 href 历史上因此漏检），现按死链上报；仅 `ALLOW_MISSING_TARGETS`
// 白名单内的站路径豁免（须逐条核实为合法特例并注明理由）。
// 已知边界：markdownlint MD051（github-slugger）与 VitePress slug 在含 `/`、全角括号标题上存在
// 算法分歧——受影响的存量行已按 dist 实测豁免（MD051 disable 注释），本门禁为这些行兜底真死链。
import fs from 'node:fs'
import path from 'node:path'

const DOCS = 'packages/docs/docs'
const DIST = path.join(DOCS, '.vitepress', 'dist')

/**
 * 白名单：dist 无对应页面但核实为合法的跨页目标（站路径，/ 开头；相对 md 链接先归一为站路径再比对）。
 * 空集起步——历史上未发现需要豁免的合法特例；新增条目必须附核实结论（为什么合法、核实日期）。
 */
export const ALLOW_MISSING_TARGETS = new Set([])

/** 站路径归一（/components/x.html → /components/x；/ → /index；去尾斜杠）——白名单比对与 dist 解析共用 */
export function normalizeSitePath(sitePath) {
  let rel = sitePath
    .replace(/^\//, '')
    .replace(/\/$/, '')
    .replace(/\.html$/, '')
  if (rel === '') rel = 'index'
  return rel
}

/** 白名单判定：命中即豁免「目标页面不存在」死链 */
export function isAllowedMissingTarget(sitePath) {
  return ALLOW_MISSING_TARGETS.has('/' + normalizeSitePath(sitePath))
}

/** 行级引用提取（纯函数，供自测）：返回 { frag, crossPage, sitePath?, mdRel? } 列表；页内引用 crossPage 为 null */
export function extractRefs(line) {
  const refs = []
  for (const m of line.matchAll(/\]\(#([^)\s]+)\)/g)) refs.push({ frag: m[1], crossPage: null })
  for (const m of line.matchAll(/href="#([^"]+)"/g)) refs.push({ frag: m[1], crossPage: null })
  // 跨页锚点：](/path#frag) 与 href="/path#frag"（标题改名静默断链的重灾区）；
  // 以及 demo JSON attribute 里的 "href":"/path#frag" 形态（items 数据进站点，冒号分隔——
  // 历史 JSON 死链 /guide/i18n 因此漏检，两形态都要抓）
  for (const m of line.matchAll(/\]\((\/[^)\s]*?)#([^)\s]+)\)/g))
    refs.push({ frag: m[2], crossPage: m[1], sitePath: m[1] })
  for (const m of line.matchAll(/href="(\/[^"]*?)#([^"]+)"/g))
    refs.push({ frag: m[2], crossPage: m[1], sitePath: m[1] })
  for (const m of line.matchAll(/"href":\s*"(\/[^"]*?)#([^"]+)"/g))
    refs.push({ frag: m[2], crossPage: m[1], sitePath: m[1] })
  // 相对 md 跨页锚点：](./x.md#frag) /](../x.md#frag)
  for (const m of line.matchAll(/\]\((\.{1,2}\/[^)\s]*?\.md)#([^)\s]+)\)/g))
    refs.push({ frag: m[2], crossPage: m[1], mdRel: m[1] })
  return refs
}

function main() {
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

  /** 站路径 → dist html：/components/table → dist/components/table.html；/ → dist/index.html；.html 后缀容错 */
  function distHtmlForSitePath(sitePath) {
    const candidate = path.join(DIST, `${normalizeSitePath(sitePath)}.html`)
    return fs.existsSync(candidate) ? candidate : null
  }

  for (const md of mdFiles) {
    const html = distHtmlFor(md)
    if (!html) continue // 无对应产物（新页未构建等）——构建后自然覆盖
    const ids = distIds(html)
    const lines = fs.readFileSync(md, 'utf8').split('\n')
    checkedFiles++
    for (let i = 0; i < lines.length; i++) {
      for (const ref of extractRefs(lines[i])) {
        checked++
        const frag = tryDecode(ref.frag)
        const target = ref.mdRel
          ? distHtmlFor(path.join(path.dirname(md), ref.mdRel))
          : ref.sitePath
            ? distHtmlForSitePath(ref.sitePath)
            : html
        if (!target) {
          // 加固：跨页目标页面不存在（曾经的静默跳过会放走整页 404）——白名单特例豁免，其余按死链上报
          const allow = ref.mdRel
            ? isAllowedMissingTarget(
                '/' +
                  path
                    .relative(DOCS, path.join(path.dirname(md), ref.mdRel))
                    .replace(/\\/g, '/')
                    .replace(/\.md$/, ''),
              )
            : isAllowedMissingTarget(ref.sitePath)
          if (allow) continue
          dead.push({
            file: path.relative('.', md),
            line: i + 1,
            display: `${ref.crossPage}#${frag}`,
            missingPage: true,
            suggestion: '',
          })
          continue
        }
        const targetIds = target === html ? ids : distIds(target)
        if (targetIds.has(frag)) continue
        dead.push({
          file: path.relative('.', md),
          line: i + 1,
          display: ref.crossPage ? `${ref.crossPage}#${frag}` : `#${frag}`,
          suggestion: closest(frag, targetIds),
        })
      }
    }
  }

  // fail-closed 下限：引用数显著低于预期 = 提取正则退化（静默少检比误报更危险）。
  // 加固后跨页引用计入 checked（不再静默跳过），全站引用量显著高于旧口径的 70 下限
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
      const hint = d.missingPage
        ? '，目标页面不存在（dist 无对应 HTML）'
        : d.suggestion
          ? `，最接近的真实 id：${d.suggestion}`
          : '，dist 中无相近 id'
      console.error(`  ✗ ${d.file}:${d.line} → ${d.display}${hint}`)
    }
    process.exit(1)
  }
  console.log(`[check:md-anchors] 锚点校验通过：${checkedFiles} 页 / ${checked} 个引用，死链 0`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) main()
