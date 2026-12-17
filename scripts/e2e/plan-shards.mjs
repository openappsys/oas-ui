#!/usr/bin/env node
/**
 * e2e 耗时均衡分片器：用 Playwright `--list --reporter=json` 收集全量 (project, file) 单元，
 * 结合历史耗时（scripts/e2e/shard-durations.json）做确定性 LPT 装箱 + 局部搜索收敛，
 * 产出 `--test-list` 清单（每行 `[<project>] > <posixRelFile>`，相对 packages/；`>` 为 Playwright
 * loadTestList 的 project/file 分隔符，缺 `>` 会被判为 Malformed），消除按文件数/顺序切分导致的
 * 大文件集中、片间墙钟倾斜。
 *
 * 用法：
 *   node scripts/e2e/plan-shards.mjs --suite=main --shards=6 [--shard=1] [--out=test-results/shards]
 *   node scripts/e2e/plan-shards.mjs --suite=webkit --shards=4 [--durations=scripts/e2e/shard-durations.json]
 *   node scripts/e2e/plan-shards.mjs --harvest=<results.json>[,<results2.json>...] [--durations=<目标.json>]
 *
 * 说明：
 * - `--test-list` 与 `--shard` 互斥：CI 每个 matrix 分片先跑本脚本（或复用同一确定性产物），
 *   再以 `playwright test --test-list=<out>/<suite>-<K>.txt` 执行；
 * - 任何收集错误（Playwright 非零退出、JSON errors 非空、0 单元、空片）均非零退出（fail closed）；
 * - `--list-json=<path>` 用于测试/离线复算：直接读取已保存的 `--list --reporter=json` 输出；
 * - `--harvest` 从 CI 各分片上传的 `test-results/results.json` 汇总 `(project, file)` 实际耗时
 *   （累加所有 test.results[].duration，含 retry），合并写回 `--durations` 指定的基线文件。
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
    (b.testCount ?? 0) - (a.testCount ?? 0)
  )
}

function isPositiveFinite(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

/**
 * 解析 `playwright test --list --reporter=json` 输出，按 (project, file) 聚合计数。
 * @param {object} json
 * @returns {Array<{ project: string, file: string, testCount: number }>}
 */
export function parseListJson(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('[plan-shards] --list 输出不是合法 JSON 对象')
  }
  if (Array.isArray(json.errors) && json.errors.length > 0) {
    const detail = json.errors.map((e) => e?.message ?? String(e)).join('; ')
    throw new Error(`[plan-shards] --list 收集存在错误（fail closed）：${detail}`)
  }
  const counts = new Map()
  let totalTests = 0

  const visitSpec = (spec, fallbackFile) => {
    const file = toPosix(spec?.file || fallbackFile || '')
    if (!file) throw new Error('[plan-shards] spec 缺少 file 路径')
    const tests = Array.isArray(spec?.tests) ? spec.tests : []
    for (const t of tests) {
      const project = t?.projectName || t?.projectId
      if (!project || typeof project !== 'string') {
        throw new Error(`[plan-shards] spec ${file} 存在缺少 projectName 的用例`)
      }
      const key = unitKey(project, file)
      const entry = counts.get(key) ?? { project, file, testCount: 0 }
      entry.testCount += 1
      totalTests += 1
      counts.set(key, entry)
    }
  }

  const visitSuite = (suite, fallbackFile) => {
    if (!suite || typeof suite !== 'object') return
    const file = suite.file || fallbackFile
    for (const spec of suite.specs ?? []) visitSpec(spec, file)
    for (const child of suite.suites ?? []) visitSuite(child, file)
  }

  for (const suite of json.suites ?? []) visitSuite(suite, undefined)

  if (counts.size === 0 || totalTests === 0) {
    throw new Error('[plan-shards] --list 收集到 0 个用例单元（fail closed，防空跑假绿）')
  }

  return [...counts.values()].sort((a, b) => cmpStr(a.project, b.project) || cmpStr(a.file, b.file))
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
 * 生成 Playwright `--test-list` 文件内容：每行 `[project] > file`，按 file、project 排序。
 * 注意：Playwright 1.65 的 loadTestList 以 `>`（或 `›`）切分 project 与 file，只写空格会报 Malformed。
 */
export function formatTestList(units) {
  if (units.length === 0) return ''
  const sorted = [...units].sort((a, b) => cmpStr(a.file, b.file) || cmpStr(a.project, b.project))
  return `${sorted.map((u) => `[${u.project}] > ${toPosix(u.file)}`).join('\n')}\n`
}

/**
 * 从 Playwright JSON 运行报告（results.json）提取各 `(project, file)` 实际耗时总和（含 retry）。
 * @param {object[]} reports
 * @returns {Record<string, number>}
 */
export function harvestDurations(reports) {
  if (!Array.isArray(reports) || reports.length === 0) {
    throw new Error('[plan-shards] --harvest 至少需要一个 results.json')
  }
  const totals = new Map()

  const visitSpec = (spec, fallbackFile) => {
    const file = toPosix(spec?.file || fallbackFile || '')
    if (!file) return
    for (const t of spec?.tests ?? []) {
      const project = t?.projectName || t?.projectId
      if (!project) continue
      for (const r of t?.results ?? []) {
        if (!isPositiveFinite(r?.duration)) continue
        const key = unitKey(project, file)
        totals.set(key, (totals.get(key) ?? 0) + r.duration)
      }
    }
  }

  const visitSuite = (suite, fallbackFile) => {
    if (!suite || typeof suite !== 'object') return
    const file = suite.file || fallbackFile
    for (const spec of suite.specs ?? []) visitSpec(spec, file)
    for (const child of suite.suites ?? []) visitSuite(child, file)
  }

  for (const report of reports) {
    if (!report || typeof report !== 'object') throw new Error('[plan-shards] results.json 不是合法对象')
    if (Array.isArray(report.errors) && report.errors.length > 0) {
      throw new Error('[plan-shards] results.json 含 errors，拒绝收割（fail closed）')
    }
    for (const suite of report.suites ?? []) visitSuite(suite, undefined)
  }

  if (totals.size === 0) {
    throw new Error('[plan-shards] 未能从 results.json 提取到任何有效耗时（0 条）')
  }

  const out = {}
  for (const key of [...totals.keys()].sort(cmpStr)) {
    out[key] = Math.round(totals.get(key))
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
  const target = resolve(process.cwd(), opts.durations || 'scripts/e2e/shard-durations.json')
  const existing = existsSync(target) ? readDurationsMap(target) : {}
  const merged = {}
  for (const [k, v] of Object.entries(existing)) {
    if (isPositiveFinite(v)) merged[k] = v
  }
  Object.assign(merged, harvested)
  if (existing._meta && typeof existing._meta === 'object') merged._meta = existing._meta

  const sorted = {}
  for (const k of Object.keys(merged).sort(cmpStr)) sorted[k] = merged[k]
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, `${JSON.stringify(sorted, null, 2)}\n`)

  const byProject = {}
  for (const [k, v] of Object.entries(harvested)) {
    const proj = k.slice(0, k.indexOf('::'))
    byProject[proj] = (byProject[proj] ?? 0) + v
  }
  console.log(
    `[plan-shards] 已收割 ${Object.keys(harvested).length} 个单元耗时 → ${target}（合并后共 ${Object.keys(sorted).length} 条）`,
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
  const units = parseListJson(listJson)
  const durationsPath = resolve(process.cwd(), opts.durations || 'scripts/e2e/shard-durations.json')
  const durationsMap = readDurationsMap(durationsPath)
  const weighted = computeUnitWeights(units, durationsMap)
  const { shards, loadsMs, maxMinRatio } = packShards(weighted, shardCount)

  if (onlyShard !== null && shards[onlyShard - 1].length === 0) {
    throw new Error(`[plan-shards] 第 ${onlyShard} 片为空（fail closed）`)
  }

  const outDir = resolve(process.cwd(), opts.out || 'test-results/shards')
  mkdirSync(outDir, { recursive: true })

  const historyUnits = weighted.filter((u) => u.source === 'history').length
  const totalTests = weighted.reduce((acc, u) => acc + u.testCount, 0)
  const totalWeightMs = loadsMs.reduce((acc, v) => acc + v, 0)

  const shardSummaries = shards.map((shard, i) => {
    const fileName = `${suite}-${i + 1}.txt`
    writeFileSync(join(outDir, fileName), formatTestList(shard))
    const tests = shard.reduce((acc, u) => acc + u.testCount, 0)
    const history = shard.filter((u) => u.source === 'history').length
    return {
      shard: i + 1,
      file: fileName,
      files: shard.length,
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
    totalFiles: new Set(weighted.map((u) => u.file)).size,
    totalUnits: weighted.length,
    totalTests,
    totalWeightMs: Math.round(totalWeightMs),
    maxMinRatio: Number(maxMinRatio.toFixed(4)),
    historyHitRate: Number((historyUnits / weighted.length).toFixed(4)),
    shards: shardSummaries,
  }
  writeFileSync(join(outDir, `${suite}-summary.json`), `${JSON.stringify(summary, null, 2)}\n`)

  console.log(
    `[plan-shards] suite=${suite} 共 ${summary.totalFiles} 文件 / ${summary.totalUnits} 单元 / ${totalTests} 用例，` +
      `history 命中率 ${(summary.historyHitRate * 100).toFixed(1)}%，最大/最小片比 ${summary.maxMinRatio}`,
  )
  for (const s of shardSummaries) {
    console.log(
      `  片 ${s.shard}/${shardCount}: ${s.files} 文件 | ${s.tests} 用例 | 预估 ${s.minutes.toFixed(2)} min | ` +
        `history ${(s.historyHitRate * 100).toFixed(1)}% (${s.historyUnits}/${s.files}) → ${s.file}`,
    )
  }
  if (onlyShard !== null) {
    console.log(`[plan-shards] 当前分片清单：${join(outDir, `${suite}-${onlyShard}.txt`)}`)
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
