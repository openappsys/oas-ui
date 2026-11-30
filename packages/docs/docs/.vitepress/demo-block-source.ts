/**
 * DemoBlock 展示代码「构建期源文本注入」插件（issue #2）。
 *
 * 背景：DemoBlock 旧实现运行时用 bodyEl.innerHTML 重新生成展示代码，但组件升级会改写
 * 宿主属性（如 oas-card 吸收 title 后 removeAttribute 防原生 tooltip），客户端
 * customElements.define 升级后再生成 → 展示代码丢失 title="Project Overview" 等属性，
 * 与渲染不符。任何运行期改宿主属性的组件都会中招。
 *
 * 机制：markdown-it core 规则（normalize 之前，state.src 尚无 frontmatter、@include 已展开）
 * 扫描 md 源，为每个 <DemoBlock> 开标签注入 source="base64(插槽展示文本)" 属性：
 *  - 插槽原文经「剥 HTML 注释 → 行尾空白清理 → 收首尾/连续空行 → 去公共缩进」得到展示就绪
 *    文本，UTF-8 base64 编码（字母表不含引号/尖括号，属性值零转义；比 encodeURIComponent
 *    紧凑——HTML 源里 <>/" 占比高）；
 *  - md 源文件保持干净，编码只存在于编译产物（state.src 与下游 html_block 透传）；
 *  - 注入不新增换行 → 行号不变，normalize/block 等下游规则的 line map 不受影响；
 *  - DemoBlock.vue 优先展示 props.source（构建期真源），缺失时回落运行期 innerHTML。
 *
 * 排除（这些语境里的 <DemoBlock> 是「文本」而非组件，注入会损坏文档）：
 *  - fence 代码块（``` / ~~~，CommonMark 关闭 fence 不得带 info string）；
 *  - 行内 code span（`...`，反引号配对）；
 *  - HTML 注释（<!-- ... -->，含跨行）；
 *  - ≥4 空格 / tab 缩进（indented code block）；
 *  - 自闭合 <DemoBlock />（无插槽）、已带 source= 的开标签（幂等）、缺闭合标签（不崩不注入）。
 */

/** 开标签扫描上限：属性异常（如未闭合引号）时防止扫穿全文 */
const OPEN_TAG_SCAN_LIMIT = 4000

/** markdown-it 实例的最小结构类型（docs 未直接依赖 markdown-it，避免类型层引入） */
interface MarkdownItLike {
  core: {
    ruler: {
      before(beforeName: string, ruleName: string, fn: (state: { src: string }) => void): void
    }
  }
}

/** 判断行内 idx 处是否落在某个 code span（`...` / ``...`` 等反引号配对）内 */
function insideCodeSpan(line: string, idx: number): boolean {
  const re = /(`+)[\s\S]*?\1/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    if (idx > m.index && idx < m.index + m[0].length) return true
  }
  return false
}

/**
 * 从 absStart（`<DemoBlock` 的 `<` 绝对偏移）做引号感知的开标签扫描，
 * 返回标签结束 `>` 的绝对偏移；畸形（未闭合引号/标签内出现未加引号的 `<`/超长）返回 -1。
 */
function scanOpenTagEnd(src: string, absStart: number): number {
  let quote: string | null = null
  const limit = Math.min(src.length, absStart + OPEN_TAG_SCAN_LIMIT)
  for (let i = absStart + '<DemoBlock'.length; i < limit; i++) {
    const c = src[i]!
    if (quote) {
      if (c === quote) quote = null
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      continue
    }
    // 未加引号的 `<`：上一个标签根本没闭合（畸形），放弃
    if (c === '<') return -1
    if (c === '>') return i
  }
  return -1
}

/**
 * 插槽原文 → 展示就绪文本：剥 HTML 注释（与旧运行期展示口径一致）、行尾空白清理、
 * 去首尾空行、折叠连续空行、去公共缩进。多行标签等作者排版逐字符保留。
 */
function cleanSnippet(slotRaw: string): string {
  const lines = slotRaw
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t\r]+$/, ''))
  while (lines.length > 0 && lines[0] === '') lines.shift()
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  const collapsed: string[] = []
  for (const l of lines) {
    if (l === '' && collapsed[collapsed.length - 1] === '') continue
    collapsed.push(l)
  }
  let indent: string | null = null
  for (const l of collapsed) {
    if (l === '') continue
    const lead = /^[ \t]*/.exec(l)![0]
    if (indent === null) {
      indent = lead
    } else {
      let k = 0
      while (k < indent.length && k < lead.length && indent[k] === lead[k]) k++
      indent = indent.slice(0, k)
    }
  }
  const pad = indent ?? ''
  return collapsed.map((l) => (pad && l.startsWith(pad) ? l.slice(pad.length) : l)).join('\n')
}

/**
 * 扫描 md 源，为每个真实 <DemoBlock> 开标签注入 source 属性（base64 展示文本）。
 * 无 DemoBlock 时原样返回（同一引用）；注入从后往前应用，偏移互不失效。
 */
export function injectDemoBlockSource(src: string): string {
  if (!src.includes('<DemoBlock')) return src
  const insertions: { pos: number; text: string }[] = []
  const lines = src.split('\n')
  let fence: { char: string; len: number } | null = null
  let inComment = false
  let lineStart = 0
  for (const line of lines) {
    const curLineStart = lineStart
    lineStart += line.length + 1
    // fence 状态机（开 fence 可带 info string；关闭 fence 仅允许尾随空白）
    const fm = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    if (fm) {
      if (!fence) fence = { char: fm[1]![0]!, len: fm[1]!.length }
      else if (fm[1]![0] === fence.char && fm[1]!.length >= fence.len && fm[2]!.trim() === '') fence = null
      continue
    }
    if (fence) continue
    let col = 0
    for (;;) {
      const i = line.indexOf('<DemoBlock', col)
      if (i < 0) break
      col = i + '<DemoBlock'.length
      // 后随字符必须是空白或 >（排除 <DemoBlockX 等相似前缀）
      const next = line[i + '<DemoBlock'.length]
      if (next !== undefined && !/[\s>]/.test(next)) continue
      const before = line.slice(0, i)
      // 行内 code span / HTML 注释 / indented code block 排除
      if (insideCodeSpan(line, i)) continue
      const opensBefore = (before.match(/<!--/g) ?? []).length
      const closesBefore = (before.match(/-->/g) ?? []).length
      if (inComment || opensBefore > closesBefore) continue
      if (before.trim() === '' && /^(?: {4,}|\t)/.test(before)) continue
      // 引号感知解析开标签
      const absTagStart = curLineStart + i
      const openEnd = scanOpenTagEnd(src, absTagStart)
      if (openEnd < 0) {
        // 畸形/超上限不再静默回落（snippet 漂移会无声复活）——构建期告警一次，指出排查方向
        console.warn(
          `[demo-block-source] 开标签扫描失败（偏移 ${absTagStart}，疑似未闭合引号或超 ${OPEN_TAG_SCAN_LIMIT} 字符上限）：` +
            '该 DemoBlock 回落运行期 innerHTML 提取（组件吸收属性后 snippet 可能失真），请检查开标签写法',
        )
        continue
      }
      const openTag = src.slice(absTagStart, openEnd + 1)
      // 自闭合无插槽；已注入过（幂等）跳过
      if (/\/\s*>$/.test(openTag)) continue
      if (/\ssource\s*=/.test(openTag)) continue
      // 配对闭合标签（DemoBlock 不嵌套；插槽内再遇 <DemoBlock 视为畸形，放弃）
      const closeIdx = src.indexOf('</DemoBlock>', openEnd + 1)
      if (closeIdx < 0) continue
      const slotRaw = src.slice(openEnd + 1, closeIdx)
      if (slotRaw.includes('<DemoBlock')) continue
      const snippet = cleanSnippet(slotRaw)
      insertions.push({ pos: openEnd, text: ` source="${Buffer.from(snippet, 'utf8').toString('base64')}"` })
    }
    // 跨行 HTML 注释状态（fence 行已 continue，不会污染状态）
    const opens = (line.match(/<!--/g) ?? []).length
    const closes = (line.match(/-->/g) ?? []).length
    if (opens > closes) inComment = true
    else if (closes > opens) inComment = false
  }
  if (insertions.length === 0) return src
  let out = src
  for (let k = insertions.length - 1; k >= 0; k--) {
    const ins = insertions[k]!
    out = out.slice(0, ins.pos) + ins.text + out.slice(ins.pos)
  }
  return out
}

/** 注册到 VitePress markdown 管线：normalize 之前改写 state.src（行号不变，下游 line map 安全） */
export function registerDemoBlockSource(md: MarkdownItLike): void {
  md.core.ruler.before('normalize', 'demo_block_source', (state) => {
    state.src = injectDemoBlockSource(state.src)
  })
}
