/**
 * e2e 主机级并发预算原语：自托管 runner（self-hosted）多 job 共享单机时，并行跑多个 e2e 分片
 * （或同时跑 Vitest / 构建）容易把 CPU 超卖，触发外层 cgroup 节流并引发时序/动画用例调度抖动。
 * 本模块用临时目录中的心跳槽位文件感知当前活跃分片数，按显式传入的 `总预算 / 活跃分片数`
 * 动态收敛每片 worker 数；只读显式 budget，不探测托管平台、不按 os.cpus() 推算，
 * 未配置时由调用方保持原有并发行为。
 *
 * 槽位约定：
 * - 目录默认 `join(tmpdir(), 'oas-ui-e2e-host-budget')`，可用 `OAS_HOST_BUDGET_DIR` 覆盖（测试隔离）；
 * - 文件名 `<safeId>-<pid>.json`，内容 `{ id, pid, heartbeatAt }`（原子写入，避免读到半截 JSON）；
 * - 清理规则：JSON 损坏 / 字段非法、PID 不存在（ESRCH；EPERM 视为存活）、心跳超过 ttlMs（默认 90s）；
 * - 同 `id`（`<suite>-<shard>`）重试由新进程接管旧槽位，且 `countActive` 按 `id` 去重，绝不双计。
 */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const DEFAULT_TTL_MS = 90_000

export function defaultSlotDir(env = process.env) {
  return env.OAS_HOST_BUDGET_DIR || join(tmpdir(), 'oas-ui-e2e-host-budget')
}

/** PID 存活探测：ESRCH = 已退出；EPERM = 无权限发信号但进程存在，视为存活 */
export function isPidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err?.code === 'EPERM'
  }
}

/**
 * 计算单个分片的 worker 数。
 * budget ≤ 0 或非有限数 → 未启用预算，直接返回 maxWorkers。
 */
export function computeWorkerCount({ budget, activeShards, maxWorkers, minWorkers = 1 }) {
  const cap = Number.isFinite(maxWorkers) && maxWorkers >= 1 ? Math.floor(maxWorkers) : 1
  if (!Number.isFinite(budget) || budget <= 0) return cap
  const floor = Number.isFinite(minWorkers) && minWorkers >= 1 ? Math.floor(minWorkers) : 1
  const shards = Number.isFinite(activeShards) && activeShards >= 1 ? Math.floor(activeShards) : 1
  return Math.min(cap, Math.max(floor, Math.floor(budget / shards)))
}

/**
 * 清理失效槽位。
 * @param {Array<{ fileName: string, raw: string }>} entries 槽位文件名与原始文本
 * @returns {{ alive: Array<{ id: string, pid: number, heartbeatAt: number, fileName: string }>, staleIds: string[] }}
 *   staleIds 为可安全 unlink 的文件名列表
 */
export function pruneStaleSlots(
  entries,
  { now = Date.now(), isPidAlive: checkPid = isPidAlive, ttlMs = DEFAULT_TTL_MS } = {},
) {
  const alive = []
  const staleIds = []
  for (const entry of entries ?? []) {
    const fileName = entry?.fileName ?? entry?.id ?? ''
    let slot = null
    if (typeof entry?.raw === 'string') {
      try {
        slot = JSON.parse(entry.raw)
      } catch {
        slot = null
      }
    } else if (entry && typeof entry === 'object') {
      slot = entry
    }
    const valid =
      slot &&
      typeof slot.id === 'string' &&
      slot.id.length > 0 &&
      Number.isInteger(slot.pid) &&
      slot.pid > 0 &&
      typeof slot.heartbeatAt === 'number' &&
      Number.isFinite(slot.heartbeatAt)
    if (!valid || !checkPid(slot.pid) || now - slot.heartbeatAt > ttlMs) {
      staleIds.push(fileName)
      continue
    }
    alive.push({ id: slot.id, pid: slot.pid, heartbeatAt: slot.heartbeatAt, fileName })
  }
  return { alive, staleIds }
}

function safeIdOf(id) {
  return String(id)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '_')
}

function tryUnlink(filePath) {
  try {
    unlinkSync(filePath)
  } catch {
    // ENOENT（已被其他进程清理）或瞬时占用均不阻断主流程
  }
}

function writeJsonAtomic(filePath, payload) {
  const tmpPath = `${filePath}.${randomUUID()}.tmp`
  const text = JSON.stringify(payload)
  writeFileSync(tmpPath, text)
  try {
    renameSync(tmpPath, filePath)
  } catch {
    // Windows 上目标文件被并发读取瞬时占用时回退直接覆盖
    writeFileSync(filePath, text)
    tryUnlink(tmpPath)
  }
}

/**
 * 注册当前进程的分片槽位。
 * @returns {{ release(): void, heartbeat(): void, countActive(): number, filePath: string }}
 */
export function acquireSlot({ dir = defaultSlotDir(), id, pid = process.pid, now = Date.now, ttlMs = DEFAULT_TTL_MS }) {
  if (typeof id !== 'string' || id.trim() === '') throw new Error('[host-workers] 槽位 id 不能为空')
  if (!Number.isInteger(pid) || pid <= 0) throw new Error(`[host-workers] 非法 pid: ${pid}`)

  mkdirSync(dir, { recursive: true })
  const fileName = `${safeIdOf(id)}-${pid}.json`
  const filePath = join(dir, fileName)
  let released = false

  const readEntries = () => {
    let names = []
    try {
      names = readdirSync(dir).filter((f) => f.endsWith('.json'))
    } catch {
      return []
    }
    return names.map((f) => {
      try {
        return { fileName: f, raw: readFileSync(join(dir, f), 'utf8') }
      } catch {
        return { fileName: f, raw: '' }
      }
    })
  }

  const pruneDir = () => {
    const { alive, staleIds } = pruneStaleSlots(readEntries(), { now: now(), isPidAlive, ttlMs })
    for (const stale of staleIds) {
      if (stale && stale !== fileName) tryUnlink(join(dir, stale))
    }
    // 同 id 去重兜底：极端并发下若出现两份同 id 存活槽位，只保留心跳最新的一份
    const byId = new Map()
    for (const s of alive) {
      const prev = byId.get(s.id)
      if (
        !prev ||
        s.heartbeatAt > prev.heartbeatAt ||
        (s.heartbeatAt === prev.heartbeatAt && s.fileName > prev.fileName)
      ) {
        byId.set(s.id, s)
      }
    }
    const deduped = [...byId.values()]
    const kept = new Set(deduped.map((s) => s.fileName))
    for (const s of alive) {
      if (!kept.has(s.fileName) && s.fileName !== fileName) tryUnlink(join(dir, s.fileName))
    }
    return deduped.length
  }

  // 1. 先写入自身槽位；2. 同 id 旧槽位由本次启动接管删除；3. 顺带清理全目录陈旧槽位
  writeJsonAtomic(filePath, { id, pid, heartbeatAt: now() })
  for (const entry of readEntries()) {
    if (entry.fileName === fileName) continue
    try {
      const old = JSON.parse(entry.raw)
      if (old?.id === id) tryUnlink(join(dir, entry.fileName))
    } catch {
      // 损坏文件交给 pruneDir 统一清理
    }
  }
  pruneDir()

  return {
    filePath,
    heartbeat() {
      if (released) return
      let current = null
      try {
        current = JSON.parse(readFileSync(filePath, 'utf8'))
      } catch (err) {
        // 仅文件确已不存在（ENOENT，含被同 id 新进程接管删除）才永久退场；
        // 瞬时读取异常或半截 JSON 不置 released，直接重写自身槽位自愈
        if (err?.code === 'ENOENT') {
          released = true
          return
        }
      }
      if (current && typeof current === 'object' && current.pid !== pid) {
        released = true
        return
      }
      writeJsonAtomic(filePath, { id, pid, heartbeatAt: now() })
    },
    release() {
      if (released) return
      released = true
      // 只删仍属于本 PID 的槽位文件，避免误删同 id 接管者
      try {
        const current = JSON.parse(readFileSync(filePath, 'utf8'))
        if (current?.pid === pid) tryUnlink(filePath)
      } catch {
        tryUnlink(filePath)
      }
    },
    countActive() {
      return pruneDir()
    },
  }
}
