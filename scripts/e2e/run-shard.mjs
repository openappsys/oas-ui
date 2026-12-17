#!/usr/bin/env node
/**
 * e2e 分片包装器：在共享自托管 CI 栈上按显式总并发预算动态设定 `E2E_WORKERS`。
 *
 * 用法：
 *   node scripts/e2e/run-shard.mjs --suite=main --shard=2 --max-workers=4 [--settle-ms=2000] -- <command> [args...]
 *
 * 行为：
 * - 未设 `OAS_HOST_E2E_BUDGET`（或 ≤ 0 / 非有限数，如云端独立 VM / 本地）：不注册槽位、不错峰等待，
 *   直接 spawn 子命令并原样透传环境变量与退出码（不按 os.cpus() 自动推算自托管预算）；
 * - 启用预算（自托管 CI 栈外层 cgroup 统一限 12 CPU、嵌套 dockerd 内全部 job 共享，显式设
 *   `OAS_HOST_E2E_BUDGET=10` 预留 2 CPU 余量，避免触发外层 cgroup 整栈节流）：
 *   注册 `<suite>-<shard>` 槽位 → 错峰 settle（默认 `1500 + (shard-1)*400ms`，让同批分片互相看见）
 *   → `countActive()` → `computeWorkerCount()` → 以 `E2E_WORKERS=<n>` 启动子进程；
 *   运行期每 15s 心跳（unref），退出 / SIGINT / SIGTERM 清理槽位并透传退出码。
 */
import { spawn } from 'node:child_process'
import { constants } from 'node:os'
import { computeWorkerCount, acquireSlot } from './host-workers.mjs'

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
  return new Promise((resolve) => {
    child.on('error', (err) => {
      console.error(`[run-shard] 子进程启动失败：${err.message}`)
      resolve(1)
    })
    child.on('exit', (code, signal) => {
      if (signal) resolve(128 + (constants.signals[signal] ?? 1))
      else resolve(code ?? 1)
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

  const rawBudget = process.env.OAS_HOST_E2E_BUDGET
  const budget = rawBudget === undefined || rawBudget === '' ? 0 : Number(rawBudget)

  // 未启用主机预算：零槽位、零等待，直接透传
  if (!Number.isFinite(budget) || budget <= 0) {
    process.exit(await forwardExit(spawnChild(command, process.env)))
  }

  const settleMs = opts['settle-ms'] !== undefined ? Number(opts['settle-ms']) : 1500 + (shard - 1) * 400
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
    const workers = computeWorkerCount({ budget, activeShards, maxWorkers })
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

main().catch((err) => {
  console.error(err.message ?? err)
  process.exit(1)
})
