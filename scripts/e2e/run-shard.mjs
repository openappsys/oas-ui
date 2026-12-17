#!/usr/bin/env node
/**
 * e2e 分片包装器：在自托管 runner（self-hosted）多 job 共享单机时按显式总并发预算动态设定 `E2E_WORKERS`。
 *
 * 用法：
 *   node scripts/e2e/run-shard.mjs --suite=main --shard=2 --max-workers=3 --min-workers=2 [--settle-ms=3000] -- <command> [args...]
 *
 * 行为：
 * - 未设 `OAS_HOST_E2E_BUDGET` 或为空串（如 GitHub 托管 runner / 本地）：不注册槽位、不错峰等待，
 *   直接 spawn 子命令并原样透传环境变量与退出码（不按 os.cpus() 自动推算预算，--min/--max-workers 不介入）；
 * - 非空但不是有限正数（如 `10x` / `-1` / `0`）：显式报错并以退出码 1 拒绝，不启动子进程；
 * - 启用预算（如自托管 runner 在 step env 显式设 `OAS_HOST_E2E_BUDGET=12`，可按部署机核数调整）：
 *   注册 `<suite>-<shard>` 槽位 → 错峰 settle（默认 `3000 + (shard-1)*500ms`，让同批分片互相看见）
 *   → `countActive()` → `computeWorkerCount({ budget, activeShards, maxWorkers, minWorkers })`
 *   → 以 `E2E_WORKERS=<n>` 启动子进程（`--min-workers` 默认 1，须满足 1 ≤ minWorkers ≤ maxWorkers）；
 *   运行期每 15s 心跳（unref），退出 / SIGINT / SIGTERM 清理槽位并透传退出码。
 */
import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeWorkerCount, acquireSlot } from './host-workers.mjs'

/** 默认错峰等待毫秒数：第 1 片 3000ms，每递增 1 片加 500ms（改善同批启动分片互相可见性） */
export function defaultSettleMs(shard) {
  return 3000 + (shard - 1) * 500
}

function parseArgs(argv) {
  const sep = argv.indexOf('--')
  const head = sep === -1 ? argv : argv.slice(0, sep)
  const command = sep === -1 ? [] : argv.slice(sep + 1)
  const opts = {}
  for (let i = 0; i < head.length; i++) {
    const arg = head[i]
    if (!arg.startsWith('--')) throw new Error(`[run-shard] 无法识别的参数「${arg}」（子命令须放在 -- 之后）`)
    const eq = arg.indexOf('=')
    if (eq !== -1) opts[arg.slice(2, eq)] = arg.slice(eq + 1)
    else if (head[i + 1] !== undefined && !head[i + 1].startsWith('--')) opts[arg.slice(2)] = head[++i]
    else opts[arg.slice(2)] = true
  }
  return { opts, command }
}

function needsShellOnWindows(bin) {
  if (process.platform !== 'win32') return false
  if (bin === process.execPath || /\.(exe|com)$/i.test(bin)) return false
  // node 在 Windows 上本体是 node.exe（PATHEXT 直解），无需 shell；
  // 只有 pnpm / npx 等 .cmd shim 需要 shell，避免裸 node 走 cmd.exe 吞引号并触发 DEP0190
  return bin.replace(/^.*[\\/]/, '').toLowerCase() !== 'node'
}

function spawnChild(command, env) {
  const [bin, ...args] = command
  return spawn(bin, args, { env, stdio: 'inherit', shell: needsShellOnWindows(bin) })
}

function forwardExit(child) {
  return new Promise((resolvePromise) => {
    child.on('error', (err) => {
      console.error(`[run-shard] 子进程启动失败：${err.message}`)
      resolvePromise(1)
    })
    child.on('exit', (code, signal) => {
      if (signal) resolvePromise(128 + (constants.signals[signal] ?? 1))
      else resolvePromise(code ?? 1)
    })
  })
}

async function main() {
  const { opts, command } = parseArgs(process.argv.slice(2))
  if (command.length === 0) {
    throw new Error(
      '[run-shard] 缺少子命令：用法 node scripts/e2e/run-shard.mjs --suite=main --shard=1 --max-workers=4 -- <command> [args...]',
    )
  }
  const suite = opts.suite || 'e2e'
  const shard = Number(opts.shard ?? 1)
  const maxWorkers = Number(opts['max-workers'] ?? 4)
  if (!Number.isInteger(shard) || shard < 1)
    throw new Error(`[run-shard] --shard 须为 ≥ 1 的整数（收到 ${opts.shard}）`)
  if (!Number.isInteger(maxWorkers) || maxWorkers < 1) {
    throw new Error(`[run-shard] --max-workers 须为 ≥ 1 的整数（收到 ${opts['max-workers']}）`)
  }
  const minWorkers = Number(opts['min-workers'] ?? 1)
  if (!Number.isInteger(minWorkers) || minWorkers < 1 || minWorkers > maxWorkers) {
    throw new Error(
      `[run-shard] --min-workers 须为 1..${maxWorkers} 的整数且 ≤ --max-workers（收到 ${opts['min-workers']}）`,
    )
  }

  const rawBudget = process.env.OAS_HOST_E2E_BUDGET

  // 未启用主机预算（未设或空串）：零槽位、零等待，直接透传
  if (rawBudget === undefined || rawBudget === '') {
    process.exit(await forwardExit(spawnChild(command, process.env)))
  }

  const budget = Number(rawBudget)
  if (!Number.isFinite(budget) || budget <= 0) {
    console.error(
      `[run-shard] OAS_HOST_E2E_BUDGET 非空时必须是有限正数（收到 ${JSON.stringify(rawBudget)}）；未启用请留空或删除该变量`,
    )
    process.exit(1)
  }

  const settleMs = opts['settle-ms'] !== undefined ? Number(opts['settle-ms']) : defaultSettleMs(shard)
  if (!Number.isFinite(settleMs) || settleMs < 0) {
    throw new Error(`[run-shard] --settle-ms 须为 ≥ 0 的有限数（收到 ${opts['settle-ms']}）`)
  }

  const slot = acquireSlot({ id: `${suite}-${shard}`, pid: process.pid })
  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    slot.release()
  }
  process.on('exit', cleanup)

  try {
    if (settleMs > 0) await new Promise((r) => setTimeout(r, settleMs))
    const activeShards = slot.countActive()
    const workers = computeWorkerCount({ budget, activeShards, maxWorkers, minWorkers })
    console.log(`[run-shard] ${suite}-${shard}: 主机预算=${budget}，活跃分片=${activeShards} → E2E_WORKERS=${workers}`)

    const child = spawnChild(command, { ...process.env, E2E_WORKERS: String(workers) })
    const timer = setInterval(() => slot.heartbeat(), 15_000)
    timer.unref()

    const onSignal = (sig) => {
      if (!child.killed) child.kill(sig)
    }
    process.on('SIGINT', onSignal)
    process.on('SIGTERM', onSignal)

    const code = await forwardExit(child)
    clearInterval(timer)
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    cleanup()
    process.exit(code)
  } catch (err) {
    cleanup()
    throw err
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message ?? err)
    process.exit(1)
  })
}
