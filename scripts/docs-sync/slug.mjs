/**
 * GitHub 兼容的标题锚点（slug）生成 —— 供 docs-sync 门禁与链接生成共用。
 *
 * 为什么自己实现而不引依赖：仓库根文档（PRD / ROADMAP）只在 GitHub 上浏览，
 * 锚点必须与 GitHub 的规则逐字一致；写成可测的纯函数比引第三方包更可控，
 * 也避免给构建链增加依赖。
 *
 * 规则（与 github-slugger 一致）：转小写 → 去掉非 字母/数字/组合符/连接符/空格/连字符 的字符
 * → 空格转 `-` → 同名标题追加 `-1`、`-2` 递增。
 */

/** 单个标题 → 锚点（不含前导 #） */
export function slugify(text) {
  return (
    text
      .toLowerCase()
      // GitHub 的 slugger 会丢掉「其他数字」（No 类：① ② ⅓ ½ 等圈号/分数字符）——
      // 已核对 github-slugger 的 regex.js，其移除表含 \u2189-\u24B5，① (U+2460) 正在其中。
      .replace(/\p{No}/gu, '')
      .replace(/[^\p{L}\p{N}\p{M}\p{Pc}\- ]/gu, '')
      .replace(/ /g, '-')
  )
}

/**
 * 解析 markdown 正文中的二级及以下标题，返回 { level, text, slug, line } 列表。
 * 代码围栏内的 `#` 不算标题（避免文档里的示例把锚点算歪）。
 */
export function parseHeadings(markdown) {
  const out = []
  const seen = new Map()
  let inFence = false
  const lines = markdown.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const m = /^(#{1,6})\s+(.+?)\s*$/.exec(line)
    if (!m) continue
    const text = m[2].replace(/\s+#+\s*$/, '')
    const base = slugify(text)
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    out.push({ level: m[1].length, text, slug: count === 0 ? base : `${base}-${count}`, line: i + 1 })
  }
  return out
}
