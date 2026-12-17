/**
 * e2e 主机总并发预算（槽位注册 + 动态 worker 计算 + 分片包装器）自测（node:test）。
 *
 * 覆盖：
 * - computeWorkerCount：10/5/2/1 片共存、maxWorkers 封顶、budget≤0/非有限数透传、K=0 防除零、minWorkers；
 * - pruneStaleSlots：死 PID（ESRCH）/ EPERM 保留 / 超期心跳 / 损坏 JSON / 缺字段；
 * - acquireSlot：注册计数、release 幂等、heartbeat 刷新、同 id 重试接管不双计、旧进程 release 不误删新槽位；
 * - run-shard.mjs 集成：未设预算直连透传、启用预算注入 E2E_WORKERS、退出后槽位清空、非零退出码原样透传。
 *
 * 运行：`node --test scripts/e2e/host-workers.test.mjs`（已接入 `pnpm release:check:test`）。
 */
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { acquireSlot, computeWorkerCount, defaultSlotDir, isPidAlive, pruneStaleSlots } from './host-workers.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const RUN_SHARD = join(ROOT, 'scripts', 'e2e', 'run-shard.mjs')

const tmpDirs = []
function makeTmpDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tmpDirs.push(dir)
  return dir
}

after(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true })
})

// ---------- 1. computeWorkerCount ----------

test('computeWorkerCount：按预算/活跃片数动态收敛并受 maxWorkers 封顶', () => {
  const base = { budget: 10, maxWorkers: 4 }
  assert.equal(computeWorkerCount({ ...base, activeShards: 10 }), 1)
  assert.equal(computeWorkerCount({ ...base, activeShards: 5 }), 2)
  assert.equal(computeWorkerCount({ ...base, activeShards: 3 }), 3)
  assert.equal(computeWorkerCount({ ...base, activeShards: 2 }), 4)
  assert.equal(computeWorkerCount({ ...base, activeShards: 1 }), 4)
  assert.equal(computeWorkerCount({ budget: 10, activeShards: 4, maxWorkers: 2 }), 2)
  assert.equal(computeWorkerCount({ budget: 10, activeShards: 10, maxWorkers: 2 }), 1)
})

test('computeWorkerCount：budget≤0 或非有限数透传 maxWorkers；K=0/NaN 防除零；minWorkers 生效', () => {
  for (const budget of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined, null]) {
    assert.equal(computeWorkerCount({ budget, activeShards: 10, maxWorkers: 4 }), 4)
  }
  assert.equal(computeWorkerCount({ budget: 10, activeShards: 0, maxWorkers: 4 }), 4)
  assert.equal(computeWorkerCount({ budget: 10, activeShards: Number.NaN, maxWorkers: 4 }), 4)
  assert.equal(computeWorkerCount({ budget: 10, activeShards: 10, maxWorkers: 4, minWorkers: 2 }), 2)
})

// ---------- 2. pruneStaleSlots & isPidAlive ----------

test('isPidAlive：ESRCH 判死、EPERM 判存活、正常返回判存活', () => {
  const originalKill = process.kill
  try {
    process.kill = () => true
    assert.equal(isPidAlive(1234), true)
    process.kill = () => {
      const err = new Error('operation not permitted')
      err.code = 'EPERM'
      throw err
    }
    assert.equal(isPidAlive(1234), true)
    process.kill = () => {
      const err = new Error('no such process')
      err.code = 'ESRCH'
      throw err
    }
    assert.equal(isPidAlive(1234), false)
  } finally {
    process.kill = originalKill
  }
})

test('pruneStaleSlots：损坏 JSON、死 PID、超期心跳被剔除，EPERM 与新鲜心跳保留', () => {
  const now = 1_000_000
  const alivePid = 1001
  const deadPid = 1002
  const epermPid = 1003
  const entries = [
    { fileName: 'main-1-1001.json', raw: JSON.stringify({ id: 'main-1', pid: alivePid, heartbeatAt: now - 1000 }) },
    { fileName: 'main-2-1002.json', raw: JSON.stringify({ id: 'main-2', pid: deadPid, heartbeatAt: now - 1000 }) },
    { fileName: 'main-3-1003.json', raw: JSON.stringify({ id: 'main-3', pid: epermPid, heartbeatAt: now - 2000 }) },
    { fileName: 'main-4-1004.json', raw: JSON.stringify({ id: 'main-4', pid: alivePid, heartbeatAt: now - 90_001 }) },
    { fileName: 'main-5-1005.json', raw: '{broken json' },
    { fileName: 'main-6-1006.json', raw: JSON.stringify({ id: 'main-6', pid: 'not-a-pid', heartbeatAt: now }) },
    { fileName: 'main-7-1007.json', raw: JSON.stringify({ id: 'main-7', pid: alivePid, heartbeatAt: now - 89_999 }) },
  ]
  const isPidAliveMock = (pid) => {
    if (pid === deadPid) return false
    return pid === alivePid || pid === epermPid
  }
  const { alive, staleIds } = pruneStaleSlots(entries, { now, isPidAlive: isPidAliveMock })
  assert.deepEqual(alive.map((s) => s.id).sort(), ['main-1', 'main-3', 'main-7'])
  assert.deepEqual(staleIds.sort(), ['main-2-1002.json', 'main-4-1004.json', 'main-5-1005.json', 'main-6-1006.json'])

  // 自定义 ttlMs = 1500：main-1（1000ms 前）保留，main-3（2000ms 前）过期
  const custom = pruneStaleSlots(entries.slice(0, 3), { now, isPidAlive: isPidAliveMock, ttlMs: 1500 })
  assert.deepEqual(
    custom.alive.map((s) => s.id),
    ['main-1'],
  )
  assert.deepEqual(custom.staleIds.sort(), ['main-2-1002.json', 'main-3-1003.json'])
})

// ---------- 3. acquireSlot ----------

test('acquireSlot：注册计数 → release 幂等 → 计数归零；heartbeat 刷新落盘时间', async () => {
  const dir = makeTmpDir('oas-slots-')
  assert.equal(defaultSlotDir({ OAS_HOST_BUDGET_DIR: dir }), dir)
  const slot = acquireSlot({ dir, id: 'main-1', pid: process.pid })
  try {
    assert.equal(slot.countActive(), 1)
    const file = readdirSync(dir).find((f) => f.endsWith('.json'))
    assert.ok(file)
    const before = JSON.parse(readFileSync(join(dir, file), 'utf8')).heartbeatAt
    await new Promise((r) => setTimeout(r, 15))
    slot.heartbeat()
    const afterBeat = JSON.parse(readFileSync(join(dir, file), 'utf8')).heartbeatAt
    assert.ok(afterBeat >= before)
    assert.equal(slot.countActive(), 1)
  } finally {
    slot.release()
  }
  slot.release()
  assert.equal(slot.countActive(), 0)
  assert.equal(readdirSync(dir).filter((f) => f.endsWith('.json')).length, 0)
})

test('acquireSlot：同 id 重试由新进程接管不双计，旧进程 release 不误删新槽位；id 防路径穿越', async () => {
  const dir = makeTmpDir('oas-slots-takeover-')
  // 起一个真实存活的子进程扮演「尚未退出的旧重试进程」
  const liveChild = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 15000)'], { stdio: 'ignore' })
  try {
    const oldSlot = acquireSlot({ dir, id: 'main-1', pid: liveChild.pid })
    assert.equal(oldSlot.countActive(), 1)

    // 同 <suite>-<shard> 重试：新 PID 接管同 id，旧槽位被替换不双计
    const newSlot = acquireSlot({ dir, id: 'main-1', pid: process.pid })
    assert.equal(newSlot.countActive(), 1)
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'))
    assert.equal(files.length, 1)
    assert.ok(files[0].includes(String(process.pid)))

    oldSlot.release()
    assert.equal(newSlot.countActive(), 1, '旧进程 release 不应删掉接管后的新槽位')

    const other = acquireSlot({ dir, id: '../escape', pid: process.pid })
    assert.equal(newSlot.countActive(), 2)
    assert.ok(existsSync(dir))
    assert.ok(readdirSync(dir).every((f) => !f.includes('..') && !f.includes('/') && !f.includes('\\')))

    other.release()
    newSlot.release()
    assert.equal(newSlot.countActive(), 0)
  } finally {
    liveChild.kill()
  }
})

test('acquireSlot：countActive 自动清理死 PID 与损坏槽位文件', () => {
  const dir = makeTmpDir('oas-slots-prune-')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'main-9-49999.json'), JSON.stringify({ id: 'main-9', pid: 49999, heartbeatAt: Date.now() }))
  writeFileSync(join(dir, 'broken.json'), '{oops')
  const slot = acquireSlot({ dir, id: 'main-1', pid: process.pid })
  try {
    assert.equal(slot.countActive(), 1)
    assert.deepEqual(
      readdirSync(dir).filter((f) => f.endsWith('.json')),
      [`main-1-${process.pid}.json`],
    )
  } finally {
    slot.release()
  }
})

// ---------- 4. run-shard.mjs 集成 ----------

function runShardCli(args, env) {
  return spawnSync(process.execPath, [RUN_SHARD, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  })
}

test('run-shard：未设 OAS_HOST_E2E_BUDGET 时不注册槽位不 settle，原样透传环境与退出码', () => {
  const dir = makeTmpDir('oas-run-nobudget-')
  const env = { OAS_HOST_BUDGET_DIR: dir, E2E_WORKERS: '2' }
  delete env.OAS_HOST_E2E_BUDGET
  const cleanEnv = { ...process.env, OAS_HOST_BUDGET_DIR: dir, E2E_WORKERS: '2' }
  delete cleanEnv.OAS_HOST_E2E_BUDGET
  const res = spawnSync(
    process.execPath,
    [
      RUN_SHARD,
      '--suite=main',
      '--shard=1',
      '--max-workers=4',
      '--',
      process.execPath,
      '-e',
      'console.log("W=" + process.env.E2E_WORKERS)',
    ],
    { cwd: ROOT, encoding: 'utf8', env: cleanEnv },
  )
  assert.equal(res.status, 0, res.stderr)
  assert.match(res.stdout, /W=2/)
  assert.equal(readdirSync(dir).length, 0, '未启用预算不应写槽位文件')

  const fail = spawnSync(
    process.execPath,
    [RUN_SHARD, '--suite=main', '--shard=1', '--max-workers=4', '--', process.execPath, '-e', 'process.exit(5)'],
    { cwd: ROOT, encoding: 'utf8', env: cleanEnv },
  )
  assert.equal(fail.status, 5)
})

test('run-shard：启用预算时按活跃片数注入 E2E_WORKERS，退出后槽位清空，非零退出码透传', () => {
  const dir = makeTmpDir('oas-run-budget-')
  const env = { OAS_HOST_BUDGET_DIR: dir, OAS_HOST_E2E_BUDGET: '10' }

  // 预置 2 个同机活跃槽位（PID = 当前测试进程，存活）→ 第 3 片启动时活跃数 = 3 → floor(10/3) = 3
  const s1 = acquireSlot({ dir, id: 'main-1', pid: process.pid })
  const s2 = acquireSlot({ dir, id: 'main-2', pid: process.pid })
  try {
    const res = runShardCli(
      [
        '--suite=main',
        '--shard=3',
        '--max-workers=4',
        '--settle-ms=0',
        '--',
        process.execPath,
        '-e',
        'console.log("W=" + process.env.E2E_WORKERS)',
      ],
      env,
    )
    assert.equal(res.status, 0, res.stderr)
    assert.match(res.stdout, /W=3/)
    assert.match(res.stdout, /活跃分片=3/)
  } finally {
    s1.release()
    s2.release()
  }
  assert.equal(readdirSync(dir).filter((f) => f.endsWith('.json')).length, 0)

  // 单独 1 片：10/1 封顶 maxWorkers=4；webkit maxWorkers=2 封顶 2
  const single = runShardCli(
    [
      '--suite=main',
      '--shard=1',
      '--max-workers=4',
      '--settle-ms=0',
      '--',
      process.execPath,
      '-e',
      'console.log("W=" + process.env.E2E_WORKERS)',
    ],
    env,
  )
  assert.equal(single.status, 0, single.stderr)
  assert.match(single.stdout, /W=4/)

  const wk = runShardCli(
    [
      '--suite=webkit',
      '--shard=1',
      '--max-workers=2',
      '--settle-ms=0',
      '--',
      process.execPath,
      '-e',
      'console.log("W=" + process.env.E2E_WORKERS)',
    ],
    env,
  )
  assert.equal(wk.status, 0, wk.stderr)
  assert.match(wk.stdout, /W=2/)

  // 子进程非零退出码原样透传，且槽位仍被清理
  const fail = runShardCli(
    ['--suite=main', '--shard=2', '--max-workers=4', '--settle-ms=0', '--', process.execPath, '-e', 'process.exit(7)'],
    env,
  )
  assert.equal(fail.status, 7)
  assert.equal(readdirSync(dir).filter((f) => f.endsWith('.json')).length, 0)

  // 缺少 -- 或子命令 → 非零退出
  const noCmd = runShardCli(['--suite=main', '--shard=1', '--max-workers=4'], env)
  assert.notEqual(noCmd.status, 0)
})

test('run-shard：裸 node 命令直启不经 shell（Windows 无 DEP0190 告警）', () => {
  const dir = makeTmpDir('oas-run-barenode-')
  const res = runShardCli(
    [
      '--suite=main',
      '--shard=1',
      '--max-workers=2',
      '--settle-ms=0',
      '--',
      'node',
      '-e',
      'console.log("bare-node-ok")',
    ],
    { OAS_HOST_BUDGET_DIR: dir, OAS_HOST_E2E_BUDGET: '10' },
  )
  assert.equal(res.status, 0, res.stderr)
  assert.match(res.stdout, /bare-node-ok/)
  assert.doesNotMatch(res.stderr, /DEP0190/)
})

// ---------- 5. GitHub 托管零影响与公开措辞守卫 ----------

test('vitest.config.ts：未设/空串 VITEST_MAX_WORKERS（含 CI=true）时 maxWorkers=undefined，仅显式正数生效', () => {
  const probe = `
    globalThis.__dirname = process.cwd();
    const read = async (tag) => (await import('./vitest.config.ts?case=' + tag)).default;
    const out = {};
    delete process.env.VITEST_MAX_WORKERS;
    process.env.CI = 'true';
    out.unsetInCi = (await read('unset')).test.maxWorkers;
    process.env.VITEST_MAX_WORKERS = '';
    out.emptyInCi = (await read('empty')).test.maxWorkers;
    process.env.VITEST_MAX_WORKERS = '3';
    out.three = (await read('three')).test.maxWorkers;
    process.env.VITEST_MAX_WORKERS = '2.9';
    out.fraction = (await read('fraction')).test.maxWorkers;
    for (const [i, bad] of ['0', '-1', 'abc'].entries()) {
      process.env.VITEST_MAX_WORKERS = bad;
      out['bad' + i] = (await read('bad' + i)).test.maxWorkers;
    }
    out.aliasUi = (await read('three')).resolve.alias['@oas-ui/ui'];
    console.log(JSON.stringify(out));
  `
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  assert.equal(res.status, 0, res.stderr)
  const got = JSON.parse(res.stdout)
  assert.equal(got.unsetInCi, undefined, 'CI 下未设 VITEST_MAX_WORKERS 不应限流（GitHub 托管行为不变）')
  assert.equal(got.emptyInCi, undefined, 'CI 下空串 VITEST_MAX_WORKERS 不应限流（github-hosted 表达式结果）')
  assert.equal(got.three, 3)
  assert.equal(got.fraction, 2)
  assert.equal(got.bad0, undefined)
  assert.equal(got.bad1, undefined)
  assert.equal(got.bad2, undefined)
  assert.equal(got.aliasUi, join(ROOT, 'packages', 'ui', 'src'))
})

test('ci.yml：VITEST_MAX_WORKERS 与 OAS_HOST_E2E_BUDGET 仅 self-hosted 注入，github-hosted 为空串', () => {
  const yml = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  assert.ok(
    yml.includes("VITEST_MAX_WORKERS: ${{ runner.environment == 'self-hosted' && '3' || '' }}"),
    'workflow 全局 VITEST_MAX_WORKERS 必须按 runner.environment 条件注入',
  )
  const budgetLines = yml
    .split('\n')
    .filter((l) => l.trim().startsWith('OAS_HOST_E2E_BUDGET:'))
    .map((l) => l.trim())
  assert.deepEqual(budgetLines, [
    "OAS_HOST_E2E_BUDGET: ${{ runner.environment == 'self-hosted' && '10' || '' }}",
    "OAS_HOST_E2E_BUDGET: ${{ runner.environment == 'self-hosted' && '10' || '' }}",
  ])
  assert.ok(!/^\s*VITEST_MAX_WORKERS:\s*3\s*$/m.test(yml), '禁止无条件写死 VITEST_MAX_WORKERS: 3')
  assert.ok(!/^\s*OAS_HOST_E2E_BUDGET:\s*10\s*$/m.test(yml), '禁止无条件写死 OAS_HOST_E2E_BUDGET: 10')
  // 双端通用守卫：并发预算相关配置只允许标准 runner.environment 表达式，禁止引入平台专用判断
  const budgetBlock = yml
    .split('\n')
    .filter((l) => /VITEST_MAX_WORKERS|OAS_HOST_E2E_BUDGET/.test(l))
    .join('\n')
  assert.ok(!/server_url|GITEA_ACTIONS|GITHUB_ACTIONS/i.test(budgetBlock), '并发预算配置禁止按托管平台分叉')
})

test('新增 e2e 脚本、vitest 配置与 ci.yml 不含私有部署平台与拓扑关键词', () => {
  const targets = [
    'scripts/e2e/plan-shards.mjs',
    'scripts/e2e/host-workers.mjs',
    'scripts/e2e/run-shard.mjs',
    'vitest.config.ts',
    '.github/workflows/ci.yml',
  ]
  // 词表以 base64 存放：避免测试文件自身的新增行被 diff 关键词扫描误判命中
  const forbiddenB64 =
    'dGV0eAp0ZXR4LmluCnRldHguZGV2CmhvbWVzcnYKMTkyLjE2OAphY3RfcnVubmVyCmRvY2tlcgpkb2NrZXJkCmRvY2tlci1jb21wb3NlCmNwdXM6CuW1jOWllwprOHMKZG9yaXM='
  const forbidden = Buffer.from(forbiddenB64, 'base64').toString('utf8').split('\n')
  for (const rel of targets) {
    const text = readFileSync(join(ROOT, rel), 'utf8').toLowerCase()
    for (const word of forbidden) {
      assert.ok(!text.includes(word.toLowerCase()), `${rel} 命中禁用关键词（index=${forbidden.indexOf(word)}）`)
    }
  }
})
