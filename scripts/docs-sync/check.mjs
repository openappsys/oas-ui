#!/usr/bin/env node
/**
 * docs-sync 门禁：把「PRD / ROADMAP / CHANGELOG 三层分工」变成可判定的不变量。
 *
 * 为什么需要：三层文档各自回答不同问题——
 * - ROADMAP 回答「哪一版有哪些批」（索引层，必须可扫读）
 * - PRD 回答「要什么行为 / 怎么算完成」（需求层，承载契约与验收）
 * - CHANGELOG 回答「发了什么 / 哪个提交」（事实层，只追加）
 * 历史上边界被侵蚀过两次：ROADMAP 单元格长到 3243 字（把 PRD 契约抄了一遍）、
 * PRD 里三条同名标题堆叠（追加时手误）。文档漂移靠人记不住，靠门禁才拦得住。
 *
 * 规则（每条对应一次真实事故或一次实测退化）：
 * R1 内容列 ≤ 60 字——索引层只写一句范围（索引表 = 标题 + 状态 + 链接）
 * R2 状态列以 ✅ / 🚧 / 📋 开头——三值是唯一语义，禁止自由文本
 * R3 每行必须链到 PRD 或 CHANGELOG——消除「有摘要无契约」
 * R4 链接锚点必须能解析——防止标题改写后链接静默失效
 * R5 PRD 不得有重复标题——固化「三条同名标题」事故
 * R6 CHANGELOG 版本段 ↔ ROADMAP 版本章节双向存在——防止某一侧漏记
 * R7 单元格内 `**` 与反引号必须成对——截断留下的半个标记会破坏整行渲染
 *    （压缩 274 行时实测 6 行残留 `**`、13 行残留半个反引号，肉眼极难发现）
 * R8 同一版本只能有一个版本章节——历史上 v2.6.9 被拆成 12 个 `##`、v2.6.5 出现两次
 *    （逐批追加的产物：版本应是章节层级，批次应是子章节）
 * R9 版本章节标注的日期必须与 CHANGELOG 一致——防止抄错/漂移
 * R10 表格数据行的批名必须加粗——否则会被长度/状态/链接等规则整行跳过（静默逃逸）
 * R11 表格块必须「表头 + 分隔行」齐全——压缩脚本合并段落时曾留下孤立数据行，
 *    GitHub 上会原样显示成一行带竖线的普通文本（R1–R10 与 markdownlint 都放行）
 * R12 CHANGELOG 代码段外不得含字面 `\n`——批次追加把换行写成两字符转义序列，导致多条目
 *    黏在一行或行尾残留 `\n`（白名单：围栏代码块与行内反引号代码段里的转义语法示例）
 *
 * 运行：`pnpm docs:check`
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseHeadings } from './slug.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** 索引层内容列上限（中文字符数，按码点计） */
export const CONTENT_LIMIT = 60
/** 状态列允许的首字符 */
export const STATUS_MARKS = ['✅', '🚧', '📋']
/** 允许的链接目标（相对 docs/ 目录） */
export const LINK_TARGETS = ['PRD.md', 'CHANGELOG.md']

/** 按未转义的 `|` 切表格行（单元格内允许 `\|`） */
export function splitRow(line) {
  const cells = []
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '\\' && line[i + 1] === '|') {
      cur += '\\|'
      i++
      continue
    }
    if (ch === '|') {
      cells.push(cur)
      cur = ''
      continue
    }
    cur += ch
  }
  cells.push(cur)
  // 去掉首尾空单元（行首/行尾的管道）
  const trimmed = cells.map((c) => c.trim())
  if (trimmed[0] === '') trimmed.shift()
  if (trimmed.at(-1) === '') trimmed.pop()
  return trimmed
}

const isSeparator = (cells) => cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c.replace(/\s/g, '')))

/** 解析 ROADMAP：章节 + 表格数据行（表头行随分隔行一并丢弃） */
export function parseRoadmap(markdown) {
  const sections = []
  let current = null
  markdown.split(/\r?\n/).forEach((line, idx) => {
    if (/^##\s+/.test(line)) {
      current = { title: line.replace(/^##\s+/, '').trim(), line: idx + 1, rows: [] }
      sections.push(current)
      return
    }
    if (!current || !line.startsWith('|')) return
    const cells = splitRow(line)
    if (cells.length < 3) return
    if (isSeparator(cells)) {
      // 分隔行前一行是表头，不是数据；但「孤儿分隔行」（数据行直下紧跟分隔行）里
      // 上一行是真实数据，不能删——只剔除未加粗的表头行
      const prev = current.rows.at(-1)
      const prevName = prev?.cells[0] ?? ''
      if (prev?.line === idx && !prevName.startsWith('**') && !prevName.startsWith('[**')) current.rows.pop()
      return
    }
    current.rows.push({ cells, line: idx + 1 })
  })
  return sections
}

const LINK_RE = /\[([^\]]*)\]\(([^)\s]+)\)/g

/** 锚点解码：链接里可能带未编码的 `%`，decodeURIComponent 会抛 —— 解不开就按原文比对 */
function safeDecode(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** 找出单元格里的第一个 markdown 链接 */
function firstLink(cells) {
  for (const cell of cells) {
    LINK_RE.lastIndex = 0
    const m = LINK_RE.exec(cell)
    if (m) return { text: m[1], href: m[2] }
  }
  return null
}

/**
 * 纯函数：给定三份文档内容，返回 { errors, stats }。
 * errors 每项 { file, line, rule, message }。
 */
export function checkDocs({ roadmap, prd, changelog }) {
  const errors = []
  const add = (file, line, rule, message) => errors.push({ file, line, rule, message })

  // R5：PRD 二级标题重复（版本段/需求段是唯一的一级结构，同名必是追加事故；
  // 三级以下的「功能定义」「验收」在不同批里重复属正常结构，不在此列）
  const prdHeadings = parseHeadings(prd)
  const level2Count = new Map()
  for (const h of prdHeadings) {
    if (h.level !== 2) continue
    const key = h.text.trim()
    const prev = level2Count.get(key)
    if (prev) {
      add('docs/PRD.md', h.line, 'R5', `二级标题重复：「${key.slice(0, 40)}」（首次出现于 L${prev.line}）`)
    } else {
      level2Count.set(key, h)
    }
  }

  // 目标文件的锚点集合（R4 用）
  const anchors = {
    'PRD.md': new Set(parseHeadings(prd).map((h) => h.slug)),
    'CHANGELOG.md': new Set(parseHeadings(changelog).map((h) => h.slug)),
  }

  const sections = parseRoadmap(roadmap)
  let checkedRows = 0
  for (const section of sections) {
    for (const row of section.rows) {
      const [name, content, status] = row.cells
      // 每条表格数据行都必须是「批行」：批名加粗（R10）。
      // 早先靠「以 ** 开头才校验」来跳过表头，等于给「忘加粗的新行」留了静默逃逸通道
      if (!name.startsWith('**') && !name.startsWith('[**')) {
        add(
          'docs/ROADMAP.md',
          row.line,
          'R10',
          `表格行批名未加粗（「${(name ?? '').slice(0, 24)}」）——会被所有规则跳过`,
        )
        continue
      }
      checkedRows++

      // R1
      const len = Array.from(content ?? '').length
      if (len > CONTENT_LIMIT) {
        add('docs/ROADMAP.md', row.line, 'R1', `内容列 ${len} 字 > ${CONTENT_LIMIT} 字上限`)
      }

      // R2（emoji 是代理对，必须按码点取首字符）
      const mark = Array.from((status ?? '').trim())[0]
      if (!STATUS_MARKS.includes(mark)) {
        add(
          'docs/ROADMAP.md',
          row.line,
          'R2',
          `状态列须以 ${STATUS_MARKS.join(' / ')} 开头，实际「${(status ?? '').slice(0, 20)}」`,
        )
      }

      // R7：行内标记成对（半个 `**` 或反引号会让整行渲染错位，肉眼很难看出来）
      // 反引号先整体计数（代码 span 未闭合本身就是坏标记），再去掉代码 span 内容后数 `**`
      // ——否则 `**/*.spec.ts` 这类 glob 会被误判成未成对的加粗
      for (const [i, cell] of row.cells.entries()) {
        const ticks = cell.split('`').length - 1
        if (ticks % 2 === 1) {
          add('docs/ROADMAP.md', row.line, 'R7', `第 ${i + 1} 列反引号 \` 未成对（${ticks} 个）`)
          continue
        }
        const withoutCode = cell.replace(/`[^`]*`/g, '')
        const bolds = withoutCode.split('**').length - 1
        if (bolds % 2 === 1) {
          add('docs/ROADMAP.md', row.line, 'R7', `第 ${i + 1} 列加粗标记 ** 未成对（${bolds} 个）`)
        }
      }

      // R3 + R4
      const link = firstLink(row.cells)
      if (!link) {
        add('docs/ROADMAP.md', row.line, 'R3', '缺链接（须指向 PRD 需求段或 CHANGELOG 交付记录）')
        continue
      }
      const [filePart, anchor] = link.href.split('#')
      const target = filePart.replace(/^\.\//, '')
      if (!LINK_TARGETS.includes(target)) {
        add('docs/ROADMAP.md', row.line, 'R3', `链接目标须为 ${LINK_TARGETS.join(' / ')}，实际「${link.href}」`)
        continue
      }
      if (anchor && !anchors[target].has(safeDecode(anchor))) {
        add('docs/ROADMAP.md', row.line, 'R4', `锚点解析失败：#${anchor} 不在 ${target} 中`)
      }
    }
  }

  // R6：版本段双向核对，但两方向强度不同——
  // ① ROADMAP → CHANGELOG（全量）：ROADMAP 写了某版本，CHANGELOG 必须有对应段（防凭空记版本）
  // ② CHANGELOG → ROADMAP（仅最新）：最新版本必须已在 ROADMAP 有章节（防新版本漏记路线图）；
  //    更早的补丁版允许归档进 ROADMAP 的汇总章节，不逐版列出（v1.x / 版本规划 即此形态）
  const clVersions = []
  for (const h of parseHeadings(changelog)) {
    if (h.level !== 2) continue
    const m = /^\[(\d+\.\d+\.\d+)\]/.exec(h.text)
    if (m) clVersions.push(m[1])
  }
  const clVersionSet = new Set(clVersions)
  const rmVersions = new Set()
  for (const section of sections) {
    const m = /^v(\d+\.\d+\.\d+)/.exec(section.title)
    if (m) rmVersions.add(m[1])
  }
  for (const v of rmVersions) {
    if (!clVersionSet.has(v)) add('docs/CHANGELOG.md', 1, 'R6', `ROADMAP 有 v${v} 章节，但 CHANGELOG 无 [${v}] 段`)
  }
  const latest = clVersions[0]
  if (latest && !rmVersions.has(latest)) {
    add('docs/ROADMAP.md', 1, 'R6', `CHANGELOG 最新版本 [${latest}] 在 ROADMAP 无对应 v${latest} 章节`)
  }

  // R11：表格结构完整性（每个表格块必须以「表头 + 分隔行」开头）
  const mdLines = roadmap.split(/\r?\n/)
  for (let i = 0; i < mdLines.length; i++) {
    if (!mdLines[i].startsWith('|')) continue
    if ((mdLines[i - 1] ?? '').startsWith('|')) continue // 表格块内部行
    const next = mdLines[i + 1] ?? ''
    if (!isSeparator(splitRow(next))) {
      add('docs/ROADMAP.md', i + 1, 'R11', '表格块缺分隔行（孤立数据行会渲染成普通文本）')
    }
  }

  // R8：同一版本只能有一个章节（版本 = 章节层级，批次用 ### 子章节）
  const versionSections = new Map()
  for (const section of sections) {
    const m = /^v(\d+\.\d+\.\d+)/.exec(section.title)
    if (!m) continue
    const prev = versionSections.get(m[1])
    if (prev) {
      add('docs/ROADMAP.md', section.line, 'R8', `v${m[1]} 重复成章（首次出现于 L${prev.line}）——批次请降为 ### 子章节`)
    } else {
      versionSections.set(m[1], section)
    }
  }

  // R9：版本章节必须标注日期，且与 CHANGELOG 一致（缺日期视为漏标——路线图里「哪一版什么时候发」
  // 是索引层的基本信息，漏了就只能去 CHANGELOG 里翻）
  const clDate = new Map()
  for (const h of parseHeadings(changelog)) {
    if (h.level !== 2) continue
    const m = /^\[(\d+\.\d+\.\d+)\]\s*-\s*(\d{4}-\d{2}-\d{2})/.exec(h.text)
    if (m) clDate.set(m[1], m[2])
  }
  for (const [version, section] of versionSections) {
    const expected = clDate.get(version)
    const m = /^v\d+\.\d+\.\d+\s*[（(](\d{4}-\d{2}-\d{2})[）)]/.exec(section.title)
    if (!m) {
      if (expected) add('docs/ROADMAP.md', section.line, 'R9', `v${version} 章节缺发布日期（CHANGELOG 为 ${expected}）`)
      continue
    }
    if (expected && m[1] !== expected) {
      add('docs/ROADMAP.md', section.line, 'R9', `v${version} 标注 ${m[1]}，CHANGELOG 为 ${expected}`)
    }
  }

  // R12：CHANGELOG 代码段外不得残留字面 \n（反斜杠 + n 两字符）；转义语法示例须在反引号代码段或围栏内
  const clLines = changelog.split(/\r?\n/)
  let inFence = false
  for (let i = 0; i < clLines.length; i++) {
    const line = clLines[i]
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const withoutCode = line.replace(/(`+)[\s\S]*?\1/g, '')
    const hits = withoutCode.match(/\\n/g)
    if (hits) {
      add(
        'docs/CHANGELOG.md',
        i + 1,
        'R12',
        `代码段外含 ${hits.length} 处字面 \\n（断行须用真实换行；若为转义语法示例请放入反引号或代码围栏）`,
      )
    }
  }

  return { errors, stats: { sections: sections.length, rows: checkedRows, prdHeadings: prdHeadings.length } }
}

function main() {
  const read = (p) => readFileSync(join(ROOT, p), 'utf8')
  const { errors, stats } = checkDocs({
    roadmap: read('docs/ROADMAP.md'),
    prd: read('docs/PRD.md'),
    changelog: read('CHANGELOG.md'),
  })

  if (errors.length === 0) {
    console.log(`[docs:check] 通过：${stats.sections} 章节 / ${stats.rows} 批行 / ${stats.prdHeadings} 个 PRD 标题`)
    return
  }

  const byRule = new Map()
  for (const e of errors) byRule.set(e.rule, (byRule.get(e.rule) ?? 0) + 1)
  console.error(`[docs:check] 失败：${errors.length} 处`)
  console.error(`  按规则：${[...byRule].map(([r, n]) => `${r}×${n}`).join(' / ')}`)
  for (const e of errors.slice(0, 40)) console.error(`  ${e.file}:${e.line} ${e.rule} ${e.message}`)
  if (errors.length > 40) console.error(`  … 其余 ${errors.length - 40} 处省略`)
  process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
