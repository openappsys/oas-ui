#!/usr/bin/env node
/**
 * zh/en 结构对齐门禁：双语页「结构形状」漂移检测。
 *
 * 为什么需要：zh/en 双语纪律是「同一批次同改两侧」，但没有门禁时，
 * 一次只改一侧的疏漏会静默沉淀——语义等价（说了不同的话）靠抽样审
 * （人/模型读），形状漂移可以机械化：一侧单方面增删章节、增删示例、
 * 增删 API 行，机器立刻现形。本门禁只拦机器可判定的那一半。
 *
 * 指标（每页对逐项比较，两侧必须相等）：
 * M1 headings——##/### 标题层级序列形状（文本是译文不比，层级序列必须同构；
 *    fence 感知：代码块内的 # 不算标题；front matter 跳过）
 * M2 demos——<DemoBlock> 出现次数（fence 内不算）：示例一多一少即漂移
 * M3 apiRows——`## API` 节内表格数据行数（api:check 管两侧内容对 manifest，
 *    这里管两侧行数互相同在；index.md 等无 API 节页面两侧同 0 即一致）
 *
 * 基线（双向锁死，同 windowed-a11y 台账纪律）：
 * - 现存漂移登记在 zh-en-baseline.json（带 reason）；未登记的新漂移 → 红
 * - 基线条目不再命中（页面修复后）→ 红，提示删条目——防台账腐化成常驻逃生舱
 *
 * 运行：`pnpm docs:zh-en`（门禁，未登记漂移即 exit 1）
 * 自测：`pnpm docs:zh-en:test`
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DOCS = 'packages/docs/docs'
/** 结构对双语目录（zh 目录名 → en 目录名） */
export const PAIR_DIRS = [
  { zh: 'components', en: 'en/components' },
  { zh: 'guide', en: 'en/guide' },
]

const isSeparatorRow = (line) => /^[\s|:\-]+$/.test(line) && line.includes('-')

/**
 * 提取单页结构指标。
 * @param {string} markdown 页面全文
 * @returns {{headingShape: string, demos: number, apiRows: number}}
 */
export function extractMetrics(markdown) {
  const lines = markdown.split(/\r?\n/)
  const headingShape = []
  let demos = 0
  let apiRows = 0
  let inFence = false
  let inApi = false
  let tableBuf = []
  // 一个表格块结束（非表格行/标题/fence/EOF）时结算：首行是表头，其余是数据行
  const flushTable = () => {
    if (tableBuf.length > 1) apiRows += tableBuf.length - 1
    tableBuf = []
  }
  let i = 0
  // front matter：首行是 --- 时，整块跳过（内部不会是正文标题/示例）
  if (lines[0]?.trim() === '---') {
    for (i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') {
        i++
        break
      }
    }
  }
  for (; i < lines.length; i++) {
    const line = lines[i]
    if (/^(```|~~~)/.test(line)) {
      flushTable()
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const h = /^(#{1,6})\s+/.exec(line)
    if (h) {
      flushTable()
      const level = h[1].length
      if (level === 2 || level === 3) {
        headingShape.push(level)
        inApi = level === 2 && /API/.test(line)
      } else {
        inApi = false
      }
      continue
    }
    if (/<DemoBlock\b/.test(line)) demos++
    if (inApi && /^\s*\|/.test(line)) {
      if (!isSeparatorRow(line)) tableBuf.push(line)
      continue
    }
    flushTable()
  }
  flushTable()
  return { headingShape: headingShape.join(','), demos, apiRows }
}

/**
 * 比较一对页面的指标，返回漂移列表。
 * @returns {Array<{metric: 'headings'|'demos'|'apiRows', zh: string|number, en: string|number}>}
 */
export function comparePair(zhMetrics, enMetrics) {
  const mismatches = []
  if (zhMetrics.headingShape !== enMetrics.headingShape) {
    mismatches.push({ metric: 'headings', zh: zhMetrics.headingShape, en: enMetrics.headingShape })
  }
  if (zhMetrics.demos !== enMetrics.demos) {
    mismatches.push({ metric: 'demos', zh: zhMetrics.demos, en: enMetrics.demos })
  }
  if (zhMetrics.apiRows !== enMetrics.apiRows) {
    mismatches.push({ metric: 'apiRows', zh: zhMetrics.apiRows, en: enMetrics.apiRows })
  }
  return mismatches
}

/** 枚举双语页对：[{ id, zhPath, enPath }]（相对仓库根） */
export function enumeratePairs(rootDir = ROOT) {
  const pairs = []
  for (const dir of PAIR_DIRS) {
    const zhDir = join(rootDir, DOCS, dir.zh)
    if (!existsSync(zhDir)) continue
    for (const name of readdirSync(zhDir)
      .filter((n) => n.endsWith('.md'))
      .sort()) {
      const id = `${dir.zh}/${name}`
      pairs.push({
        id,
        zhPath: `${DOCS}/${dir.zh}/${name}`,
        enPath: `${DOCS}/${dir.en}/${name}`,
      })
    }
  }
  return pairs
}

/**
 * 审计全部页对（纯函数，供自测复用）。
 * @param {Array<{id: string, zhContent: string, enContent: string}>} pairs
 * @param {Record<string, {reason: string, metrics: string[]}>} baseline
 * @returns {{violations: Array, stats: {pairs: number, baselined: number, stale: number}}}
 */
export function auditPairs(pairs, baseline = {}) {
  const violations = []
  const matchedBaseline = new Set()
  let baselined = 0
  for (const pair of pairs) {
    const mismatches = comparePair(extractMetrics(pair.zhContent), extractMetrics(pair.enContent))
    if (mismatches.length === 0) continue
    const entry = baseline[pair.id]
    if (!entry) {
      for (const m of mismatches) {
        violations.push({ file: pair.id, metric: m.metric, zh: m.zh, en: m.en })
      }
      continue
    }
    const allowed = entry.metrics ?? []
    for (const m of mismatches) {
      if (allowed.includes(m.metric)) {
        baselined++
        matchedBaseline.add(pair.id)
      } else {
        violations.push({ file: pair.id, metric: m.metric, zh: m.zh, en: m.en })
      }
    }
  }
  // 陈旧基线：登记的漂移已不存在（页面修复后），条目必须删除
  let stale = 0
  for (const id of Object.keys(baseline)) {
    if (!matchedBaseline.has(id)) {
      const pair = pairs.find((p) => p.id === id)
      violations.push({ file: id, metric: 'stale-baseline', zh: '已无漂移', en: pair ? '存在' : '页对缺失' })
      stale++
    }
  }
  return { violations, stats: { pairs: pairs.length, baselined, stale } }
}

function main() {
  const baselinePath = join(ROOT, 'scripts/docs-sync/zh-en-baseline.json')
  const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {}
  const missing = []
  const pairs = []
  for (const p of enumeratePairs(ROOT)) {
    if (!existsSync(join(ROOT, p.enPath))) {
      missing.push({ file: p.id, metric: 'missing-en' })
      continue
    }
    pairs.push({
      id: p.id,
      zhContent: readFileSync(join(ROOT, p.zhPath), 'utf8'),
      enContent: readFileSync(join(ROOT, p.enPath), 'utf8'),
    })
  }
  const { violations, stats } = auditPairs(pairs, baseline)
  const all = [...missing, ...violations]
  if (all.length === 0) {
    console.log(`[docs:zh-en] 通过：${stats.pairs} 对（基线豁免 ${stats.baselined} 处）`)
    return
  }
  console.error(
    `[docs:zh-en] 失败：未登记漂移 ${all.length} 处（基线豁免 ${stats.baselined} 处 / 陈旧条目 ${stats.stale} 个）`,
  )
  for (const v of all.slice(0, 40)) {
    if (v.metric === 'stale-baseline') {
      console.error(`  ${v.file} [stale-baseline] 基线条目已不再命中——页面已修复请删除该条目`)
    } else if (v.metric === 'missing-en') {
      console.error(`  ${v.file} [missing-en] en 页缺失`)
    } else {
      console.error(`  ${v.file} [${v.metric}] zh=${v.zh} en=${v.en}`)
    }
  }
  if (all.length > 40) console.error(`  … 其余 ${all.length - 40} 处省略`)
  process.exitCode = 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
