#!/usr/bin/env node
/**
 * e2e 耗时均衡分片器：用 Playwright `--list --reporter=json` 收集全量 (project, file) 单元与用例 titlePath，
 * 结合历史耗时（scripts/e2e/shard-durations.json）将超大文件（> max(60s, 公平份额 × 0.35)）拆为单条用例，
 * 再做确定性 LPT 装箱 + 局部搜索收敛，产出 `--test-list` 清单（整文件 `[<project>] > <posixRelFile>`，
 * 拆分用例 `[<project>] › <posixRelFile> › ...titlePath`，相对 packages/；Playwright loadTestList 见 `›`
 * 即按 `›` 切分、否则按 `>` 切分，拆分用例统一用原生 `›`（U+203A）分隔可兼容标题内的 ASCII `>`），
 * 消除巨型 spec 独占整片或按文件数切分导致的片间墙钟倾斜。
 *
 * 用法：
 *   node scripts/e2e/plan-shards.mjs --suite=main --shards=6 [--shard=1] [--out=.e2e-shards] [--verify]
 *   node scripts/e2e/plan-shards.mjs --suite=webkit --shards=4 [--durations=scripts/e2e/shard-durations.json] [--verify]
 *   node scripts/e2e/plan-shards.mjs --harvest=<results.json>[,<results2.json>...] [--durations=<目标.json>] [--meta-note=<说明>]
 *
 * 说明：
 * - `--test-list` 与 `--shard` 互斥：CI 每个 matrix 分片先跑本脚本（或复用同一确定性产物），
 *   再以 `playwright test --test-list=<out>/<suite>-<K>.txt` 执行；
 * - 默认 `--durations` 与 `--out` 均锚定仓库根 ROOT（与 collectListJson 的 cwd 一致；显式传入的相对路径仍相对 cwd）；
 *   默认输出目录 `.e2e-shards` 不得在 `test-results/` 下：Playwright 每次启动（非 --list）会先清空
 *   `outputDir`（默认 `test-results/`）再读取 `--test-list`，清单放在其下会被先行删除报 ENOENT；
 * - 拆分安全守卫：titlePath 段含 `›` / 换行 / 首尾空白、重复 titleKey、严格段前缀重叠、
 *   缺少明细，或 `CONTRAST_BASELINE=update` 下的 a11y / interactive-a11y 基线 spec，均保持整文件不拆；
 * - 写盘前内置 assertPlanCoverage 覆盖不变量（零丢失、零跨片重复、零未知、非空片），任何一项不满足即抛错；
 * - `--verify` 在 build 后一键核验：覆盖不变量 + 陈旧单条 key 检查 + 拆分重文件单条命中率 > 90% 门禁；
 *   默认纯内存校验不写盘（不在工作区留下 .e2e-shards），仅显式传 `--out` 时才写出清单与 summary；
 * - 任何收集错误（Playwright 非零退出、JSON errors 非空、0 单元、空片）均非零退出（fail closed）；
 * - `--list-json=<path>` 用于测试/离线复算：直接读取已保存的 `--list --reporter=json` 输出；
 * - `--harvest` 从 CI 各分片上传的 `test-results/results.json` 汇总 `(project, file)` 实际耗时
 *   （累加所有 test.results[].duration，含 retry；>60s 重文件额外输出单条用例耗时），合并写回基线文件。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PLAYWRIGHT_CLI = join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js')

export const SUITES = {
  main: ['docs-site', 'chromium', 'firefox'],
  webkit: ['webkit'],
}

/** 默认清单输出目录（仓库根下独立目录，避开 Playwright outputDir `test-results/` 的启动清空） */
export const DEFAULT_OUT_DIR = '.e2e-shards'

const DEFAULT_PER_TEST_MS = 1200
const EPSILON = 1e-9

/** 代码单元字典序比较（不依赖 ICU locale，保证跨机器/跨 Node 版本逐字节确定） */
function cmpStr(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

function toPosix(file) {
  return String(file).replaceAll('\\', '/')
}

function unitKey(project, file) {
  return `${project}::${file}`
}

function compareUnits(a, b) {
  return (
    b.weightMs - a.weightMs ||
    cmpStr(a.project, b.project) ||
    cmpStr(a.file, b.file) ||
    cmpStr(a.titleKey ?? '', b.titleKey ?? '') ||
    (b.testCount ?? 0) - (a.testCount ?? 0)
  )
}

function isPositiveFinite(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

function lookupDuration(durationsMap, key) {
  const raw = durationsMap instanceof Map ? durationsMap.get(key) : durationsMap?.[key]
  return isPositiveFinite(raw) ? raw : null
}

/**
 * 遍历 Playwright JSON 报告（--list 或 results.json）的 suite/spec 树，
 * 向 onSpec 提供归一化 file 与去掉文件 suite 层后的 describe 链。
 */
function walkReportSuites(suites, onSpec) {
  const visitSuite = (suite, ctx) => {
    if (!suite || typeof suite !== 'object') return
    const isFileRoot = !ctx.file && Boolean(suite.file)
    const isTransparentRoot = !ctx.file && !suite.file && !suite.specs
    const file = toPosix(suite.file || ctx.file || '')
    const describes =
      isFileRoot || isTransparentRoot || !suite.title ? ctx.describes : [...ctx.describes, String(suite.title)]
    for (const spec of suite.specs ?? []) onSpec(spec, { file, describes })
    for (const child of suite.suites ?? []) visitSuite(child, { file, describes })
  }
  for (const suite of suites ?? []) visitSuite(suite, { file: '', describes: [] })
}

/**
 * 解析 `--list --reporter=json`，按 (project, file) 聚合，并保留每条用例的 titlePath / titleKey。
 * @returns {Array<{ project: string, file: string, testCount: number, tests: Array<{ titlePath: string[], titleKey: string }> }>}
 */
export function parseListJsonDetailed(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('[plan-shards] --list 输出不是合法 JSON 对象')
  }
  if (Array.isArray(json.errors) && json.errors.length > 0) {
    const detail = json.errors.map((e) => e?.message ?? String(e)).join('; ')
    throw new Error(`[plan-shards] --list 收集存在错误（fail closed）：${detail}`)
  }
  const counts = new Map()
  let totalTests = 0

  walkReportSuites(json.suites, (spec, { file, describes }) => {
    if (!file) throw new Error('[plan-shards] spec 缺少 file 路径')
    const titlePath = [...describes, String(spec?.title ?? '')]
    const titleKey = titlePath.join(' > ')
    const tests = Array.isArray(spec?.tests) ? spec.tests : []
    for (const t of tests) {
      const project = t?.projectName || t?.projectId
      if (!project || typeof project !== 'string') {
        throw new Error(`[plan-shards] spec ${file} 存在缺少 projectName 的用例`)
      }
      const key = unitKey(project, file)
      const entry = counts.get(key) ?? { project, file, testCount: 0, tests: [] }
      entry.testCount += 1
      entry.tests.push({ titlePath, titleKey })
      totalTests += 1
      counts.set(key, entry)
    }
  })

  if (counts.size === 0 || totalTests === 0) {
    throw new Error('[plan-shards] --list 收集到 0 个用例单元（fail closed，防空跑假绿）')
  }

  return [...counts.values()]
    .sort((a, b) => cmpStr(a.project, b.project) || cmpStr(a.file, b.file))
    .map((entry) => ({
      ...entry,
      tests: entry.tests.sort((a, b) => cmpStr(a.titleKey, b.titleKey)),
    }))
}

/**
 * 解析 `playwright test --list --reporter=json` 输出，按 (project, file) 聚合计数。
 * @param {object} json
 * @returns {Array<{ project: string, file: string, testCount: number }>}
 */
export function parseListJson(json) {
  return parseListJsonDetailed(json).map(({ project, file, testCount }) => ({ project, file, testCount }))
}

/**
 * 计算每个单元的预估耗时权重（ms）。
 * 无历史单元按 testCount × 同 project 历史单例均值兜底；该 project 无历史用全局均值；全无历史用 1200ms。
 */
export function computeUnitWeights(units, durationsMap = {}) {
  if (!Array.isArray(units)) throw new Error('[plan-shards] units 必须是数组')
  const lookup = (project, file) => {
    const key = unitKey(project, file)
    const raw = durationsMap instanceof Map ? durationsMap.get(key) : durationsMap?.[key]
    return isPositiveFinite(raw) ? raw : null
  }

  const projectStats = new Map()
  let globalMs = 0
  let globalTests = 0

  for (const u of units) {
    const hit = lookup(u.project, u.file)
    if (hit === null) continue
    const stat = projectStats.get(u.project) ?? { ms: 0, tests: 0 }
    stat.ms += hit
    stat.tests += u.testCount
    projectStats.set(u.project, stat)
    globalMs += hit
    globalTests += u.testCount
  }

  const globalAvg = globalTests > 0 ? globalMs / globalTests : DEFAULT_PER_TEST_MS

  return units.map((u) => {
    const hit = lookup(u.project, u.file)
    if (hit !== null) {
      return { ...u, weightMs: hit, source: 'history' }
    }
    const stat = projectStats.get(u.project)
    const avg = stat && stat.tests > 0 ? stat.ms / stat.tests : globalAvg
    const estimated = u.testCount * avg
    return {
      ...u,
      weightMs: isPositiveFinite(estimated) ? estimated : DEFAULT_PER_TEST_MS,
      source: 'fallback',
    }
  })
}

const SPLIT_MIN_FILE_MS = 60_000
const SPLIT_FAIR_SHARE_RATIO = 0.35
const UNSAFE_TITLE_SEGMENT = /[›\n\r]/

const DEFAULT_DURATIONS_NOTE =
  'e2e 分片历史耗时基线（ms）。文件键 <project>::<file>；重文件（>60s）附用例键 <project>::<file>::<describe > title>。' +
  '首版基线由真实 CI 分片报告经一次性按分片中位数归一化生成（消除各片 CPU 争抢差异；用例耗时含重试累计）；' +
  '后续滚动校准使用 node scripts/e2e/plan-shards.mjs --harvest=<各片 results.json>，按报告实际 results[].duration 累计（含重试）。'

/**
 * 超大文件按单条用例拆分：当文件单元 weightMs > max(60_000, fairShareMs * 0.35) 时展开为单条用例单元，
 * 避免单个巨型 spec 独占一片成为关键路径瓶颈。
 *
 * 安全守卫（命中任一即保持整文件不拆）：
 * - 缺少用例 titlePath 明细，或文件仅 1 条用例；
 * - 任一 titlePath 段为空、首尾含空白、或含 `›` / 换行（会破坏 loadTestList 的 `›` 分隔匹配；ASCII `>` 不禁止）；
 * - 同一文件内存在重复 titleKey（整文件行与单条行混用或重复单条行会重复执行）；
 * - 严格段前缀重叠（如 test('A') 与 describe('A') > test('B')）：loadTestList 按段前缀匹配，
 *   `[project] > file > A` 会同时命中 test('A') 与 describe('A') 下全部用例导致双跑；
 * - `CONTRAST_BASELINE === 'update'` 时的 a11y.spec.ts / interactive-a11y.spec.ts（写基线文件不可跨片并发）。
 */
export function splitOversizedUnits(weightedUnits, { shardCount, durationsMap = {}, env = process.env } = {}) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`[plan-shards] shardCount 必须是 ≥ 1 的整数，收到 ${shardCount}`)
  }
  if (!Array.isArray(weightedUnits)) throw new Error('[plan-shards] weightedUnits 必须是数组')

  const totalWeightMs = weightedUnits.reduce((acc, u) => acc + u.weightMs, 0)
  const fairShareMs = totalWeightMs / shardCount
  const thresholdMs = Math.max(SPLIT_MIN_FILE_MS, fairShareMs * SPLIT_FAIR_SHARE_RATIO)
  const updateBaseline = env?.CONTRAST_BASELINE === 'update'

  const compareTitlePaths = (a, b) => {
    const len = Math.min(a.length, b.length)
    for (let i = 0; i < len; i++) {
      const c = cmpStr(a[i], b[i])
      if (c !== 0) return c
    }
    return a.length - b.length
  }

  const isSafeToSplit = (u) => {
    if (!(u.weightMs > thresholdMs)) return false
    if (!Array.isArray(u.tests) || u.tests.length <= 1) return false
    if (updateBaseline && /(^|\/)(a11y|interactive-a11y)\.spec\.ts$/.test(u.file)) return false
    const seenKeys = new Set()
    for (const t of u.tests) {
      if (!Array.isArray(t?.titlePath) || t.titlePath.length === 0 || typeof t.titleKey !== 'string' || !t.titleKey) {
        return false
      }
      for (const seg of t.titlePath) {
        if (typeof seg !== 'string' || seg.length === 0 || seg !== seg.trim() || UNSAFE_TITLE_SEGMENT.test(seg)) {
          return false
        }
      }
      if (seenKeys.has(t.titleKey)) return false
      seenKeys.add(t.titleKey)
    }
    const sortedPaths = u.tests.map((t) => t.titlePath).sort(compareTitlePaths)
    for (let i = 1; i < sortedPaths.length; i++) {
      const prev = sortedPaths[i - 1]
      const curr = sortedPaths[i]
      if (prev.length < curr.length && prev.every((seg, idx) => seg === curr[idx])) return false
    }
    return true
  }

  const expanded = []
  let splitFiles = 0
  for (const u of weightedUnits) {
    if (!isSafeToSplit(u)) {
      expanded.push(u)
      continue
    }
    splitFiles += 1
    const avgMs = u.weightMs / u.testCount
    for (const t of u.tests) {
      const hit = lookupDuration(durationsMap, `${unitKey(u.project, u.file)}::${t.titleKey}`)
      expanded.push({
        project: u.project,
        file: u.file,
        testCount: 1,
        titlePath: t.titlePath,
        titleKey: t.titleKey,
        split: true,
        weightMs: hit ?? avgMs,
        source: hit !== null ? 'history' : 'fallback',
      })
    }
  }
  return { units: expanded, splitFiles }
}

/**
 * 检测基线中「有单条用例耗时 key、但本次 --list 该文件用例命中率为 0」的 (project, file) 单元。
 * 仅在文件级单条键 0 命中时告警（提示重跑 --harvest），部分改名不阻断、不告警，防新增测试误红。
 */
export function findStalePerTestFiles(weightedUnits, durationsMap = {}) {
  if (!Array.isArray(weightedUnits)) return []
  const keys = durationsMap instanceof Map ? [...durationsMap.keys()] : Object.keys(durationsMap ?? {})
  const stale = []
  for (const u of weightedUnits) {
    if (!Array.isArray(u.tests) || u.tests.length === 0) continue
    const prefix = `${unitKey(u.project, u.file)}::`
    if (!keys.some((k) => typeof k === 'string' && k.startsWith(prefix))) continue
    const anyHit = u.tests.some((t) => lookupDuration(durationsMap, `${prefix}${t.titleKey}`) !== null)
    if (!anyHit) stale.push(unitKey(u.project, u.file))
  }
  return stale.sort(cmpStr)
}

/**
 * 评估基线已覆盖单元的命中质量（供测试/诊断断言，新增无基线文件不计入分母，防新增 spec 未收割基线时误红）：
 * - coveredFileHitRate：基线已有文件级 key 的单元中实际命中 history 的比例（无覆盖文件时为 1）；
 * - splitTestHitRate：基线已有单条用例 key 的重文件中，当前 --list 用例命中单条 history 的比例
 *   （describe 改名等致整文件单条 key 失配时跌至 0）；新增无基线文件不进入上述任何分母。
 */
export function computeBaselineHitQuality(weightedUnits, durationsMap = {}) {
  const keys = durationsMap instanceof Map ? [...durationsMap.keys()] : Object.keys(durationsMap ?? {})
  const units = Array.isArray(weightedUnits) ? weightedUnits : []
  let coveredFileCount = 0
  let coveredFileHits = 0
  let splitHitTests = 0
  let splitTotalTests = 0

  for (const u of units) {
    const fKey = unitKey(u.project, u.file)
    if (lookupDuration(durationsMap, fKey) !== null) {
      coveredFileCount += 1
      if (u.source === 'history') coveredFileHits += 1
    }
    if (!Array.isArray(u.tests) || u.tests.length === 0) continue
    const prefix = `${fKey}::`
    if (!keys.some((k) => typeof k === 'string' && k.startsWith(prefix))) continue
    splitTotalTests += u.tests.length
    for (const t of u.tests) {
      if (lookupDuration(durationsMap, `${prefix}${t.titleKey}`) !== null) splitHitTests += 1
    }
  }

  return {
    totalFileCount: units.length,
    coveredFileCount,
    coveredFileHitRate: coveredFileCount > 0 ? coveredFileHits / coveredFileCount : 1,
    splitHitTests,
    splitTotalTests,
    splitTestHitRate: splitTotalTests > 0 ? splitHitTests / splitTotalTests : 1,
  }
}

/**
 * 逐文件统计基线含单条用例 key 的文件命中情况：
 * - hitRate = hitTests / totalTests（当前用例命中单条历史比例；用于拆分重文件 > 90% 断言）；
 * - baselineSurvivalRate = hitTests / baselineKeyCount（基线已存 key 仍命中当前用例的比例；
 *   describe/文件改名致基线 key 失配时跌至 0，而基线收割后新增的测试不会稀释该比例）。
 */
export function computePerFileSplitHitRates(weightedUnits, durationsMap = {}) {
  const keys = durationsMap instanceof Map ? [...durationsMap.keys()] : Object.keys(durationsMap ?? {})
  const out = []
  for (const u of Array.isArray(weightedUnits) ? weightedUnits : []) {
    if (!Array.isArray(u.tests) || u.tests.length === 0) continue
    const prefix = `${unitKey(u.project, u.file)}::`
    const baselineKeyCount = keys.filter((k) => typeof k === 'string' && k.startsWith(prefix)).length
    if (baselineKeyCount === 0) continue
    let hitTests = 0
    for (const t of u.tests) {
      if (lookupDuration(durationsMap, `${prefix}${t.titleKey}`) !== null) hitTests += 1
    }
    out.push({
      project: u.project,
      file: u.file,
      hitTests,
      totalTests: u.tests.length,
      baselineKeyCount,
      hitRate: hitTests / u.tests.length,
      baselineSurvivalRate: hitTests / baselineKeyCount,
    })
  }
  return out.sort((a, b) => cmpStr(a.project, b.project) || cmpStr(a.file, b.file))
}

/**
 * fail-closed 覆盖不变量：所有分片调度单元展开后的用例集合（或无用例明细时的 (project, file) 集合）
 * 必须与输入 units 完全相等——零丢失、零跨片重复、零未知单元，且每个分片均非空。
 * 在 runPlan 写盘前调用，确保 CI 每次生成清单都真实校验全量覆盖。
 */
export function assertPlanCoverage(units, shards) {
  if (!Array.isArray(units) || units.length === 0) {
    throw new Error('[plan-shards] 覆盖校验失败：输入 units 为空')
  }
  if (!Array.isArray(shards) || shards.length === 0) {
    throw new Error('[plan-shards] 覆盖校验失败：分片为空')
  }
  const unitByKey = new Map()
  const expected = new Map()
  const addExpected = (key) => expected.set(key, (expected.get(key) ?? 0) + 1)

  for (const u of units) {
    const fKey = unitKey(u.project, u.file)
    unitByKey.set(fKey, u)
    if (Array.isArray(u.tests) && u.tests.length > 0) {
      for (const t of u.tests) addExpected(`${fKey}::${t.titleKey}`)
    } else {
      addExpected(fKey)
    }
  }

  const actual = new Map()
  let nonEmptyShards = 0
  const addActual = (key) => actual.set(key, (actual.get(key) ?? 0) + 1)

  for (let i = 0; i < shards.length; i++) {
    const shard = shards[i]
    if (!Array.isArray(shard) || shard.length === 0) {
      throw new Error(`[plan-shards] 覆盖校验失败：第 ${i + 1} 片为空（fail closed，防空跑假绿）`)
    }
    nonEmptyShards += 1
    for (const su of shard) {
      const fKey = unitKey(su.project, su.file)
      const src = unitByKey.get(fKey)
      if (Array.isArray(su.titlePath)) {
        addActual(`${fKey}::${su.titleKey}`)
      } else if (src && Array.isArray(src.tests) && src.tests.length > 0) {
        // 整文件调度单元会执行该文件全部用例
        for (const t of src.tests) addActual(`${fKey}::${t.titleKey}`)
      } else {
        addActual(fKey)
      }
    }
  }

  if (nonEmptyShards !== shards.length) {
    throw new Error(`[plan-shards] 覆盖校验失败：非空分片数 ${nonEmptyShards} ≠ ${shards.length}`)
  }
  for (const [key, count] of expected) {
    const got = actual.get(key) ?? 0
    if (got === 0) throw new Error(`[plan-shards] 覆盖校验失败：缺少用例/单元 ${key}（零丢失约束被破坏）`)
    if (got > count) {
      throw new Error(`[plan-shards] 覆盖校验失败：用例/单元重复调度 ${key}（出现 ${got} 次，期望 ${count} 次）`)
    }
  }
  for (const key of actual.keys()) {
    if (!expected.has(key)) throw new Error(`[plan-shards] 覆盖校验失败：未知用例/单元 ${key}`)
  }
  for (const [key, count] of expected) {
    if (actual.get(key) !== count) {
      throw new Error(`[plan-shards] 覆盖校验失败：用例/单元计数不一致 ${key}`)
    }
  }
  return { totalKeys: expected.size, shardCount: shards.length, nonEmptyShards }
}

/**
 * 确定性 LPT 装箱 + 有界局部搜索（单点移动 / 成对交换，严格降低片间负载差）。
 * @returns {{ shards: Array<Array<object>>, loadsMs: number[], maxMinRatio: number }}
 */
export function packShards(weightedUnits, shardCount) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`[plan-shards] shardCount 必须是 ≥ 1 的整数，收到 ${shardCount}`)
  }
  if (!Array.isArray(weightedUnits) || weightedUnits.length < shardCount) {
    throw new Error(
      `[plan-shards] 单元数（${weightedUnits?.length ?? 0}）少于片数（${shardCount}），会产生空片（fail closed）`,
    )
  }
  for (const u of weightedUnits) {
    if (!isPositiveFinite(u?.weightMs)) {
      throw new Error(`[plan-shards] 单元 ${u?.project}::${u?.file} 的 weightMs 非法（须为有限正数）`)
    }
  }

  const sorted = [...weightedUnits].sort(compareUnits)
  const shards = Array.from({ length: shardCount }, () => [])
  const loadsMs = new Array(shardCount).fill(0)

  // 1. LPT 初排：每次放入当前负载最小的片（平局取片号小者）
  for (const unit of sorted) {
    let minIdx = 0
    for (let i = 1; i < shardCount; i++) {
      if (loadsMs[i] < loadsMs[minIdx] - EPSILON) minIdx = i
    }
    shards[minIdx].push(unit)
    loadsMs[minIdx] += unit.weightMs
  }

  if (shardCount === 1) {
    return { shards, loadsMs, maxMinRatio: 1 }
  }

  // 2. 局部搜索收敛：纯 LPT 在部分离散大单元集合上会把次大单元堆进同一片，
  //    通过确定性「移动单单元（不掏空原片）/ 跨片交换」进一步压平最大最小片差。
  const scoreOf = (loads) => {
    const max = Math.max(...loads)
    const min = Math.min(...loads)
    return [max - min, max]
  }
  const isBetter = (candidate, best) =>
    candidate[0] < best[0] - EPSILON ||
    (Math.abs(candidate[0] - best[0]) <= EPSILON && candidate[1] < best[1] - EPSILON)

  const MAX_PASSES = 20
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    for (const shard of shards) shard.sort(compareUnits)
    let bestScore = scoreOf(loadsMs)
    if (bestScore[0] <= EPSILON) break
    let bestAction = null

    const evalLoads = (nextLoads) => {
      const s = scoreOf(nextLoads)
      if (isBetter(s, bestScore)) {
        bestScore = s
        return true
      }
      return false
    }

    // 2a. 单点移动：fromShard 至少保留 1 个单元
    for (let a = 0; a < shardCount; a++) {
      if (shards[a].length <= 1) continue
      for (let ui = 0; ui < shards[a].length; ui++) {
        const w = shards[a][ui].weightMs
        for (let b = 0; b < shardCount; b++) {
          if (b === a) continue
          const next = [...loadsMs]
          next[a] -= w
          next[b] += w
          if (evalLoads(next)) bestAction = { type: 'move', a, ui, b }
        }
      }
    }

    // 2b. 跨片成对交换（单元数过大时只搜最大负载片参与的交换，控制 O(N²) 上界）
    const maxShardIdx = loadsMs.indexOf(Math.max(...loadsMs))
    for (let a = 0; a < shardCount; a++) {
      if (weightedUnits.length > 600 && a !== maxShardIdx) continue
      for (let b = a + 1; b < shardCount; b++) {
        for (let ui = 0; ui < shards[a].length; ui++) {
          const wa = shards[a][ui].weightMs
          for (let vi = 0; vi < shards[b].length; vi++) {
            const wb = shards[b][vi].weightMs
            if (Math.abs(wa - wb) <= EPSILON) continue
            const next = [...loadsMs]
            next[a] += wb - wa
            next[b] += wa - wb
            if (evalLoads(next)) bestAction = { type: 'swap', a, ui, b, vi }
          }
        }
      }
    }

    if (!bestAction) break
    if (bestAction.type === 'move') {
      const [unit] = shards[bestAction.a].splice(bestAction.ui, 1)
      shards[bestAction.b].push(unit)
      loadsMs[bestAction.a] -= unit.weightMs
      loadsMs[bestAction.b] += unit.weightMs
    } else {
      const unitA = shards[bestAction.a][bestAction.ui]
      const unitB = shards[bestAction.b][bestAction.vi]
      shards[bestAction.a][bestAction.ui] = unitB
      shards[bestAction.b][bestAction.vi] = unitA
      loadsMs[bestAction.a] += unitB.weightMs - unitA.weightMs
      loadsMs[bestAction.b] += unitA.weightMs - unitB.weightMs
    }
  }

  for (const shard of shards) shard.sort(compareUnits)
  const maxLoad = Math.max(...loadsMs)
  const minLoad = Math.min(...loadsMs)
  return { shards, loadsMs, maxMinRatio: maxLoad / minLoad }
}

/**
 * 生成 Playwright `--test-list` 文件内容：整文件单元输出 `[project] > file`，拆分用例输出
 * `[project] › file › ...titlePath`，按 file、project、titleKey 排序。
 * Playwright 1.65 loadTestList 逻辑为 `line.includes('›') ? '›' : '>'`：拆分用例统一采用原生 `›`（U+203A），
 * 既避免只写空格的 Malformed，又允许测试标题内含 ASCII `>`（如 `expand>12`）而不会被拆断。
 */
export function formatTestList(units) {
  if (units.length === 0) return ''
  const sorted = [...units].sort(
    (a, b) => cmpStr(a.file, b.file) || cmpStr(a.project, b.project) || cmpStr(a.titleKey ?? '', b.titleKey ?? ''),
  )
  return `${sorted
    .map((u) =>
      Array.isArray(u.titlePath)
        ? `[${u.project}] › ${toPosix(u.file)} › ${u.titlePath.join(' › ')}`
        : `[${u.project}] > ${toPosix(u.file)}`,
    )
    .join('\n')}\n`
}

/**
 * 从 Playwright JSON 运行报告（results.json）提取各 `(project, file)` 实际耗时总和（含 retry）；
 * 对总耗时 > 60_000ms 的重文件额外输出 `${project}::${file}::${titleKey}` 单条用例耗时，供拆分查表。
 * @param {object[]} reports
 * @returns {Record<string, number>}
 */
export function harvestDurations(reports) {
  if (!Array.isArray(reports) || reports.length === 0) {
    throw new Error('[plan-shards] --harvest 至少需要一个 results.json')
  }
  const fileTotals = new Map()
  const testTotals = new Map()

  for (const report of reports) {
    if (!report || typeof report !== 'object') throw new Error('[plan-shards] results.json 不是合法对象')
    if (Array.isArray(report.errors) && report.errors.length > 0) {
      throw new Error('[plan-shards] results.json 含 errors，拒绝收割（fail closed）')
    }
    walkReportSuites(report.suites, (spec, { file, describes }) => {
      if (!file) return
      const titleKey = [...describes, String(spec?.title ?? '')].join(' > ')
      for (const t of spec?.tests ?? []) {
        const project = t?.projectName || t?.projectId
        if (!project) continue
        for (const r of t?.results ?? []) {
          if (!isPositiveFinite(r?.duration)) continue
          const fKey = unitKey(project, file)
          fileTotals.set(fKey, (fileTotals.get(fKey) ?? 0) + r.duration)
          const tKey = `${fKey}::${titleKey}`
          testTotals.set(tKey, (testTotals.get(tKey) ?? 0) + r.duration)
        }
      }
    })
  }

  if (fileTotals.size === 0) {
    throw new Error('[plan-shards] 未能从 results.json 提取到任何有效耗时（0 条）')
  }

  const out = {}
  for (const key of [...fileTotals.keys()].sort(cmpStr)) {
    out[key] = Math.round(fileTotals.get(key))
  }
  const heavyPrefixes = [...fileTotals.entries()]
    .filter(([, ms]) => ms > SPLIT_MIN_FILE_MS)
    .map(([key]) => `${key}::`)
    .sort(cmpStr)
  if (heavyPrefixes.length > 0) {
    for (const tKey of [...testTotals.keys()].sort(cmpStr)) {
      if (heavyPrefixes.some((prefix) => tKey.startsWith(prefix))) {
        out[tKey] = Math.round(testTotals.get(tKey))
      }
    }
  }
  return out
}

/** 调 Playwright CLI `--list --reporter=json` 收集指定套件的完整单元清单 */
export function collectListJson(suite) {
  const projects = SUITES[suite]
  if (!projects) throw new Error(`[plan-shards] 未知 suite「${suite}」（可选：${Object.keys(SUITES).join(' | ')}）`)
  const args = [PLAYWRIGHT_CLI, 'test', ...projects.map((p) => `--project=${p}`), '--list', '--reporter=json']
  const res = spawnSync(process.execPath, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, OAS_DOCS_ANALYTICS: '0' },
  })
  if (res.error) throw new Error(`[plan-shards] 启动 Playwright 失败：${res.error.message}`)
  if (res.status !== 0) {
    throw new Error(`[plan-shards] Playwright --list 退出码 ${res.status}：\n${res.stderr || res.stdout}`)
  }
  try {
    return JSON.parse(res.stdout)
  } catch (err) {
    throw new Error(`[plan-shards] 解析 Playwright --list JSON 失败：${err.message}`)
  }
}

function parseArgs(argv) {
  const opts = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      opts._.push(arg)
      continue
    }
    const eq = arg.indexOf('=')
    if (eq !== -1) {
      const key = arg.slice(2, eq)
      const val = arg.slice(eq + 1)
      if (key === 'harvest') (opts.harvest ??= []).push(val)
      else opts[key] = val
    } else {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        i++
        if (key === 'harvest') (opts.harvest ??= []).push(next)
        else opts[key] = next
      } else {
        opts[key] = true
      }
    }
  }
  return opts
}

function readDurationsMap(filePath) {
  if (!existsSync(filePath)) {
    console.warn(`[plan-shards] 历史耗时文件不存在（${filePath}），全部按用例数兜底估算`)
    return {}
  }
  let parsed
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8'))
  } catch (err) {
    throw new Error(`[plan-shards] 历史耗时文件 JSON 损坏（${filePath}）：${err.message}`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`[plan-shards] 历史耗时文件格式非法（${filePath}）`)
  }
  return parsed
}

function runHarvest(opts) {
  const files = opts.harvest.flatMap((s) => String(s).split(',')).filter(Boolean)
  const reports = files.map((f) => {
    const p = resolve(process.cwd(), f)
    try {
      return JSON.parse(readFileSync(p, 'utf8'))
    } catch (err) {
      throw new Error(`[plan-shards] 读取 results.json 失败（${p}）：${err.message}`)
    }
  })
  const harvested = harvestDurations(reports)
  const target = opts.durations
    ? resolve(process.cwd(), opts.durations)
    : resolve(ROOT, 'scripts/e2e/shard-durations.json')
  const existing = existsSync(target) ? readDurationsMap(target) : {}
  const refreshedFilePrefixes = Object.keys(harvested)
    .filter((k) => k.split('::').length === 2)
    .map((k) => `${k}::`)
  const merged = {}
  for (const [k, v] of Object.entries(existing)) {
    if (!isPositiveFinite(v)) continue
    // 本次重新收割到的文件，先剔除其旧单条用例 key，防标题变更后残留过期用例耗时
    if (refreshedFilePrefixes.some((prefix) => k.startsWith(prefix))) continue
    merged[k] = v
  }
  Object.assign(merged, harvested)
  if (typeof opts['meta-note'] === 'string' && opts['meta-note'].trim()) {
    merged._meta = { note: opts['meta-note'].trim() }
  } else {
    merged._meta =
      existing._meta && typeof existing._meta === 'object' ? existing._meta : { note: DEFAULT_DURATIONS_NOTE }
  }

  const sorted = {}
  for (const k of Object.keys(merged).sort(cmpStr)) sorted[k] = merged[k]
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, `${JSON.stringify(sorted, null, 2)}\n`)

  const byProject = {}
  let harvestedFiles = 0
  let harvestedTests = 0
  for (const [k, v] of Object.entries(harvested)) {
    const proj = k.slice(0, k.indexOf('::'))
    if (k.split('::').length === 2) {
      harvestedFiles += 1
      byProject[proj] = (byProject[proj] ?? 0) + v
    } else {
      harvestedTests += 1
    }
  }
  console.log(
    `[plan-shards] 已收割 ${harvestedFiles} 个文件单元 + ${harvestedTests} 条重文件用例耗时 → ${target}` +
      `（合并后共 ${Object.keys(sorted).length - 1} 条）`,
  )
  for (const [proj, ms] of Object.entries(byProject)) {
    console.log(`  ${proj}: 总耗时 ${(ms / 60000).toFixed(2)} min`)
  }
}

function runPlan(opts) {
  const suite = opts.suite
  if (!suite || !SUITES[suite]) {
    throw new Error(`[plan-shards] 必须指定 --suite=main|webkit（收到 ${suite ?? '空'}）`)
  }
  const shardCount = Number(opts.shards)
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`[plan-shards] --shards 必须是 ≥ 1 的整数（收到 ${opts.shards ?? '空'}）`)
  }
  let onlyShard = null
  if (opts.shard !== undefined) {
    onlyShard = Number(opts.shard)
    if (!Number.isInteger(onlyShard) || onlyShard < 1 || onlyShard > shardCount) {
      throw new Error(`[plan-shards] --shard 必须是 1..${shardCount} 的整数（收到 ${opts.shard}）`)
    }
  }

  const listJson = opts['list-json']
    ? JSON.parse(readFileSync(resolve(process.cwd(), opts['list-json']), 'utf8'))
    : collectListJson(suite)
  const detailed = parseListJsonDetailed(listJson)
  const durationsPath = opts.durations
    ? resolve(process.cwd(), opts.durations)
    : resolve(ROOT, 'scripts/e2e/shard-durations.json')
  const durationsMap = readDurationsMap(durationsPath)
  const weighted = computeUnitWeights(detailed, durationsMap)
  const staleFiles = findStalePerTestFiles(weighted, durationsMap)
  if (staleFiles.length > 0) {
    console.warn(
      `[plan-shards] ⚠ ${staleFiles.length} 个文件存在单条用例耗时 key 但本次 --list 命中率为 0` +
        `（用例可能已改名或新增，已回退文件均值，不阻断）：${staleFiles.join(', ')}；建议重跑 --harvest 校准`,
    )
  }
  const { units: packableUnits, splitFiles } = splitOversizedUnits(weighted, {
    shardCount,
    durationsMap,
    env: process.env,
  })
  const { shards, loadsMs, maxMinRatio } = packShards(packableUnits, shardCount)

  // 写盘前内置 fail-closed 覆盖不变量：CI 每次生成清单都真实校验全量零丢失、零跨片重复、零未知单元
  const coverage = assertPlanCoverage(detailed, shards)

  const fairShareMs = loadsMs.reduce((acc, v) => acc + v, 0) / shardCount
  const heavyThresholdMs = Math.max(60_000, fairShareMs * 0.35)
  const heavyFileKeys = new Set(
    weighted.filter((u) => u.weightMs > heavyThresholdMs).map((u) => unitKey(u.project, u.file)),
  )
  if (opts.verify) {
    for (const f of computePerFileSplitHitRates(weighted, durationsMap)) {
      const id = unitKey(f.project, f.file)
      if (heavyFileKeys.has(id) && f.hitRate <= 0.9) {
        throw new Error(
          `[plan-shards] --verify 失败：重文件 ${id} 单条命中率 ${(f.hitRate * 100).toFixed(1)}% ` +
            `(${f.hitTests}/${f.totalTests}) ≤ 90%，请重跑 --harvest 校准`,
        )
      }
    }
  }

  if (onlyShard !== null && shards[onlyShard - 1].length === 0) {
    throw new Error(`[plan-shards] 第 ${onlyShard} 片为空（fail closed）`)
  }

  // --verify 默认纯内存校验不写盘；仅显式传 --out 时才写出清单与 summary
  const shouldWrite = !opts.verify || Boolean(opts.out)
  const outDir = opts.out ? resolve(process.cwd(), opts.out) : resolve(ROOT, DEFAULT_OUT_DIR)
  if (shouldWrite) mkdirSync(outDir, { recursive: true })

  const historyUnits = packableUnits.filter((u) => u.source === 'history').length
  const totalTests = packableUnits.reduce((acc, u) => acc + u.testCount, 0)
  const totalWeightMs = loadsMs.reduce((acc, v) => acc + v, 0)

  const shardSummaries = shards.map((shard, i) => {
    const fileName = `${suite}-${i + 1}.txt`
    if (shouldWrite) writeFileSync(join(outDir, fileName), formatTestList(shard))
    const tests = shard.reduce((acc, u) => acc + u.testCount, 0)
    const history = shard.filter((u) => u.source === 'history').length
    return {
      shard: i + 1,
      file: fileName,
      files: new Set(shard.map((u) => u.file)).size,
      projectFiles: new Set(shard.map((u) => unitKey(u.project, u.file))).size,
      units: shard.length,
      splitUnits: shard.filter((u) => u.split).length,
      tests,
      weightMs: Math.round(loadsMs[i]),
      minutes: Number((loadsMs[i] / 60000).toFixed(2)),
      historyUnits: history,
      fallbackUnits: shard.length - history,
      historyHitRate: Number((history / shard.length).toFixed(4)),
    }
  })

  const summary = {
    suite,
    shardCount,
    totalFiles: new Set(packableUnits.map((u) => u.file)).size,
    totalProjectFiles: new Set(packableUnits.map((u) => unitKey(u.project, u.file))).size,
    totalUnits: packableUnits.length,
    splitFiles,
    totalTests,
    totalWeightMs: Math.round(totalWeightMs),
    maxMinRatio: Number(maxMinRatio.toFixed(4)),
    historyHitRate: Number((historyUnits / packableUnits.length).toFixed(4)),
    shards: shardSummaries,
  }
  if (shouldWrite) writeFileSync(join(outDir, `${suite}-summary.json`), `${JSON.stringify(summary, null, 2)}\n`)

  console.log(
    `[plan-shards] suite=${suite} 共 ${summary.totalFiles} 文件 / ${summary.totalProjectFiles} 个 (project, file) / ` +
      `${summary.totalUnits} 调度单元（拆分 ${splitFiles} 个超大文件）/ ${totalTests} 用例，` +
      `history 命中率 ${(summary.historyHitRate * 100).toFixed(1)}%，最大/最小片比 ${summary.maxMinRatio}`,
  )
  for (const s of shardSummaries) {
    console.log(
      `  片 ${s.shard}/${shardCount}: ${s.files} 文件 (${s.projectFiles} project-file) / ${s.units} 单元（拆 ${s.splitUnits}）| ` +
        `${s.tests} 用例 | 预估 ${s.minutes.toFixed(2)} min | history ${(s.historyHitRate * 100).toFixed(1)}% (${s.historyUnits}/${s.units}) → ${s.file}`,
    )
  }
  if (onlyShard !== null && shouldWrite) {
    console.log(`[plan-shards] 当前分片清单：${join(outDir, `${suite}-${onlyShard}.txt`)}`)
  }
  if (opts.verify) {
    console.log(
      `[plan-shards] --verify 通过：${coverage.nonEmptyShards}/${coverage.shardCount} 片非空，` +
        `覆盖 ${coverage.totalKeys} 个用例键（零丢失、零跨片重复、零未知）；陈旧单条文件 ${staleFiles.length} 个；` +
        `拆分重文件 ${heavyFileKeys.size} 个命中质量全部 > 90%`,
    )
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.harvest) runHarvest(opts)
  else runPlan(opts)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (err) {
    console.error(err.message ?? err)
    process.exit(1)
  }
}
