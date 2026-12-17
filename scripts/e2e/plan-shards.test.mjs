/**
 * e2e 耗时均衡分片器自测（node:test，无第三方依赖）。
 *
 * 覆盖：
 * - parseListJson：多层 describe 聚合、反斜杠归一、errors / 空套件 fail closed；
 * - computeUnitWeights：历史命中、脏数据回退、同 project 均值 / 全局均值 / 1200ms 兜底；
 * - packShards：已知集合近优（maxMinRatio ≤ 1.15）、逐字节确定、大单元分散、非法输入抛错；
 * - formatTestList：`[project] file` 格式与排序稳定；
 * - harvestDurations：从 results.json 汇总各 (project, file) 实际耗时（含 retry，不重复计 steps）；
 * - CLI 真实冒烟：main 6 片与 webkit 4 片合并清单与全量 --list 完全一致（零丢失、零重复）。
 *
 * 运行：`node --test scripts/e2e/plan-shards.test.mjs`（已接入 `pnpm release:check:test`）。
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  SUITES,
  collectListJson,
  computeUnitWeights,
  formatTestList,
  harvestDurations,
  packShards,
  parseListJson,
} from './plan-shards.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const SCRIPT = join(ROOT, 'scripts', 'e2e', 'plan-shards.mjs')
const DURATIONS = join(ROOT, 'scripts', 'e2e', 'shard-durations.json')

const tmpDirs = []
function makeTmpDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tmpDirs.push(dir)
  return dir
}

after(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true })
})

function spec(file, tests) {
  return { title: 't', ok: true, file, line: 1, column: 1, tests }
}

function testCase(project, extra = {}) {
  return { projectName: project, projectId: project, status: 'expected', results: [], ...extra }
}

// ---------- 1. parseListJson ----------

test('parseListJson：多层 describe 递归聚合计数，反斜杠路径归一为 POSIX', () => {
  const json = {
    errors: [],
    suites: [
      {
        title: 'ui\\a.spec.ts',
        file: 'ui\\a.spec.ts',
        specs: [spec('ui\\a.spec.ts', [testCase('chromium'), testCase('firefox')])],
        suites: [
          {
            title: '外层',
            file: 'ui\\a.spec.ts',
            specs: [spec('ui\\a.spec.ts', [testCase('chromium')])],
            suites: [
              {
                title: '内层',
                file: 'ui/a.spec.ts',
                specs: [spec('ui/a.spec.ts', [testCase('chromium'), testCase('chromium')])],
              },
            ],
          },
        ],
      },
      {
        title: 'ui/b.spec.ts',
        file: 'ui/b.spec.ts',
        specs: [spec('ui/b.spec.ts', [testCase('webkit')])],
      },
    ],
  }
  const units = parseListJson(json)
  assert.deepEqual(units, [
    { project: 'chromium', file: 'ui/a.spec.ts', testCount: 4 },
    { project: 'firefox', file: 'ui/a.spec.ts', testCount: 1 },
    { project: 'webkit', file: 'ui/b.spec.ts', testCount: 1 },
  ])
})

test('parseListJson：errors 非空、空 suites、0 用例、非法输入均抛错', () => {
  assert.throws(() => parseListJson({ errors: [{ message: 'boom' }], suites: [] }), /errors|错误/)
  assert.throws(
    () =>
      parseListJson({
        errors: [{ message: 'boom' }],
        suites: [{ title: 'a', file: 'a.ts', specs: [spec('a.ts', [testCase('chromium')])] }],
      }),
    /errors|boom/,
  )
  assert.throws(() => parseListJson({ errors: [], suites: [] }), /0|空/)
  assert.throws(
    () => parseListJson({ errors: [], suites: [{ title: 'a', file: 'a.ts', specs: [], suites: [] }] }),
    /0|空/,
  )
  assert.throws(() => parseListJson(null), /JSON|对象|非法/)
})

// ---------- 2. computeUnitWeights ----------

test('computeUnitWeights：历史命中、脏数据回退、同 project 均值与全局均值兜底', () => {
  const units = [
    { project: 'chromium', file: 'ui/hit.spec.ts', testCount: 2 },
    { project: 'chromium', file: 'ui/new.spec.ts', testCount: 4 },
    { project: 'chromium', file: 'ui/dirty.spec.ts', testCount: 1 },
    { project: 'firefox', file: 'ui/new-ff.spec.ts', testCount: 3 },
    { project: 'webkit', file: 'ui/wk.spec.ts', testCount: 2 },
  ]
  const durations = {
    'chromium::ui/hit.spec.ts': 4000,
    'chromium::ui/dirty.spec.ts': -100,
    'firefox::ui/old.spec.ts': Number.NaN,
    'webkit::ui/bad.spec.ts': '999',
  }
  const weighted = computeUnitWeights(units, durations)
  const byFile = Object.fromEntries(weighted.map((u) => [u.file, u]))

  // chromium 有效历史：hit 4000ms / 2 例 = 2000ms/例
  assert.equal(byFile['ui/hit.spec.ts'].weightMs, 4000)
  assert.equal(byFile['ui/hit.spec.ts'].source, 'history')
  assert.equal(byFile['ui/new.spec.ts'].weightMs, 8000)
  assert.equal(byFile['ui/new.spec.ts'].source, 'fallback')
  assert.equal(byFile['ui/dirty.spec.ts'].weightMs, 2000)
  assert.equal(byFile['ui/dirty.spec.ts'].source, 'fallback')

  // firefox 无有效历史 → 用全局均值（4000 / 2 = 2000ms/例）
  assert.equal(byFile['ui/new-ff.spec.ts'].weightMs, 6000)
  assert.equal(byFile['ui/new-ff.spec.ts'].source, 'fallback')

  // webkit 脏字符串不算历史 → 同样走全局均值
  assert.equal(byFile['ui/wk.spec.ts'].weightMs, 4000)
  assert.equal(byFile['ui/wk.spec.ts'].source, 'fallback')

  // 原数组未被改写
  assert.equal(units[0].weightMs, undefined)
})

test('computeUnitWeights：全无历史时按 1200ms/例兜底，且权重恒为有限正数', () => {
  const weighted = computeUnitWeights(
    [
      { project: 'chromium', file: 'ui/a.spec.ts', testCount: 3 },
      { project: 'chromium', file: 'ui/b.spec.ts', testCount: 0 },
    ],
    {},
  )
  assert.equal(weighted[0].weightMs, 3600)
  assert.equal(weighted[0].source, 'fallback')
  assert.ok(weighted[1].weightMs > 0 && Number.isFinite(weighted[1].weightMs))
})

// ---------- 3. packShards ----------

function makeUnits(weights) {
  return weights.map((w, i) => ({
    project: i % 2 === 0 ? 'chromium' : 'firefox',
    file: `ui/f${String(i).padStart(3, '0')}.spec.ts`,
    testCount: 1,
    weightMs: w,
    source: 'history',
  }))
}

test('packShards：已知集合 [100..30] 分 3 片 maxMinRatio ≤ 1.15，负载与分片一一对应', () => {
  const units = makeUnits([100, 90, 80, 70, 60, 50, 40, 30])
  const { shards, loadsMs, maxMinRatio } = packShards(units, 3)
  assert.equal(shards.length, 3)
  assert.ok(maxMinRatio <= 1.15, `maxMinRatio=${maxMinRatio} 应 ≤ 1.15`)
  const flat = shards.flat()
  assert.equal(flat.length, units.length)
  assert.deepEqual(new Set(flat.map((u) => u.file)), new Set(units.map((u) => u.file)))
  for (let i = 0; i < 3; i++) {
    const sum = shards[i].reduce((acc, u) => acc + u.weightMs, 0)
    assert.ok(Math.abs(sum - loadsMs[i]) < 1e-6)
    assert.ok(shards[i].length > 0)
  }
})

test('packShards：同输入（含乱序输入）逐字节确定，大单元不集中于同一片', () => {
  const units = makeUnits([100, 90, 80, 70, 60, 50, 40, 30])
  const a = packShards(units, 3)
  const b = packShards(units, 3)
  assert.equal(JSON.stringify(a), JSON.stringify(b))

  const shuffled = [units[5], units[2], units[7], units[0], units[4], units[1], units[6], units[3]]
  const c = packShards(shuffled, 3)
  assert.equal(JSON.stringify(a), JSON.stringify(c))

  const big = packShards(makeUnits([100, 99, 98, 10, 10, 10]), 2)
  const top3Shards = new Set(big.shards.flatMap((shard, idx) => (shard.some((u) => u.weightMs >= 98) ? [idx] : [])))
  assert.ok(top3Shards.size >= 2, '前三大单元不应全部落在同一片')
})

test('packShards：单元数 < 片数、非正整数片数均抛错；单片 maxMinRatio = 1', () => {
  assert.throws(() => packShards(makeUnits([10, 20]), 3), /少于|不足|<|0/)
  assert.throws(() => packShards([], 1), /少于|不足|0/)
  assert.throws(() => packShards(makeUnits([10]), 0), /整数|≥ 1|>= 1/)
  assert.throws(() => packShards(makeUnits([10]), -1), /整数|≥ 1|>= 1/)
  assert.throws(() => packShards(makeUnits([10]), 1.5), /整数|≥ 1|>= 1/)
  const single = packShards(makeUnits([10, 20]), 1)
  assert.equal(single.shards.length, 1)
  assert.equal(single.maxMinRatio, 1)
})

// ---------- 4. formatTestList ----------

test('formatTestList：输出 Playwright --test-list 要求的 `[project] > file` 行，按 file、project 字典序稳定排序', () => {
  const units = [
    { project: 'firefox', file: 'ui/b.spec.ts', testCount: 1 },
    { project: 'chromium', file: 'ui/b.spec.ts', testCount: 2 },
    { project: 'chromium', file: 'ui/a.spec.ts', testCount: 3 },
  ]
  const expected = '[chromium] > ui/a.spec.ts\n[chromium] > ui/b.spec.ts\n[firefox] > ui/b.spec.ts\n'
  assert.equal(formatTestList(units), expected)
  assert.equal(formatTestList([...units].reverse()), expected)
  assert.equal(formatTestList([]), '')
})

// ---------- 5. harvestDurations ----------

test('harvestDurations：多层 suite 递归与 retry 累加实际耗时，忽略 steps 与脏 duration', () => {
  const report = {
    errors: [],
    suites: [
      {
        title: 'ui\\a.spec.ts',
        file: 'ui\\a.spec.ts',
        specs: [
          spec('ui\\a.spec.ts', [
            testCase('chromium', {
              results: [
                { retry: 0, duration: 1000, steps: [{ duration: 800 }] },
                { retry: 1, duration: 500, steps: [{ duration: 400 }] },
              ],
            }),
            testCase('firefox', { results: [{ retry: 0, duration: 2000 }] }),
          ]),
        ],
        suites: [
          {
            title: 'inner',
            file: 'ui/a.spec.ts',
            specs: [spec('ui/a.spec.ts', [testCase('chromium', { results: [{ retry: 0, duration: 250 }] })])],
          },
        ],
      },
    ],
  }
  const map = harvestDurations([report])
  assert.equal(map['chromium::ui/a.spec.ts'], 1750)
  assert.equal(map['firefox::ui/a.spec.ts'], 2000)

  const merged = harvestDurations([
    report,
    {
      errors: [],
      suites: [
        {
          title: 'b',
          file: 'ui/b.spec.ts',
          specs: [spec('ui/b.spec.ts', [testCase('chromium', { results: [{ retry: 0, duration: 300 }] })])],
        },
      ],
    },
  ])
  assert.equal(merged['chromium::ui/a.spec.ts'], 1750)
  assert.equal(merged['chromium::ui/b.spec.ts'], 300)

  assert.throws(() => harvestDurations([{ errors: [{ message: 'x' }], suites: [] }]), /errors/)
  assert.throws(() => harvestDurations([{ errors: [], suites: [] }]), /0|无/)
})

// ---------- 6. CLI 真实冒烟：合并分片清单 vs 全量 --list 零丢失零重复 ----------

function parseShardFile(text) {
  const lines = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'))
  return lines.map((line) => {
    const m = line.match(/^\[([^\]]+)\]\s+>\s+(.+)$/)
    assert.ok(m, `非法清单行: ${line}`)
    return { project: m[1], file: m[2] }
  })
}

function keyOf(u) {
  return `${u.project}::${u.file}`
}

test('CLI 冒烟：main 6 片与 webkit 4 片合并后与全量 --list 完全一致，--shard 越界非零退出', () => {
  const tmp = makeTmpDir('oas-plan-shards-')
  for (const [suite, shardCount] of [
    ['main', 6],
    ['webkit', 4],
  ]) {
    const listJson = collectListJson(suite)
    const expected = parseListJson(listJson)
    const listPath = join(tmp, `${suite}-list.json`)
    writeFileSync(listPath, JSON.stringify(listJson))
    const outDir = join(tmp, suite)

    const run = spawnSync(
      process.execPath,
      [
        SCRIPT,
        `--suite=${suite}`,
        `--shards=${shardCount}`,
        `--shard=1`,
        `--out=${outDir}`,
        `--durations=${DURATIONS}`,
        `--list-json=${listPath}`,
      ],
      { cwd: ROOT, encoding: 'utf8' },
    )
    assert.equal(run.status, 0, `plan-shards ${suite} 失败:\n${run.stdout}\n${run.stderr}`)

    const files = readdirSync(outDir)
      .filter((f) => f.startsWith(`${suite}-`) && f.endsWith('.txt'))
      .sort()
    assert.equal(files.length, shardCount)

    const seen = new Map()
    let totalLines = 0
    for (const f of files) {
      const entries = parseShardFile(readFileSync(join(outDir, f), 'utf8'))
      assert.ok(entries.length > 0, `${f} 不应为空`)
      for (const e of entries) {
        const k = keyOf(e)
        seen.set(k, (seen.get(k) ?? 0) + 1)
        totalLines++
      }
    }
    assert.equal(totalLines, expected.length, `${suite} 合并条目数应等于全量单元数`)
    assert.equal(seen.size, expected.length, `${suite} 不应有重复 (project, file)`)
    for (const u of expected) {
      assert.equal(seen.get(keyOf(u)), 1, `${suite} 缺少或重复: ${keyOf(u)}`)
    }

    const summary = JSON.parse(readFileSync(join(outDir, `${suite}-summary.json`), 'utf8'))
    assert.equal(summary.suite, suite)
    assert.equal(summary.shardCount, shardCount)
    assert.equal(
      summary.totalTests,
      expected.reduce((acc, u) => acc + u.testCount, 0),
    )
    assert.equal(
      summary.shards.reduce((acc, s) => acc + s.tests, 0),
      summary.totalTests,
    )
    assert.ok(summary.maxMinRatio <= 1.15, `${suite} maxMinRatio=${summary.maxMinRatio} 应 ≤ 1.15`)

    // 真实 `--test-list` 干跑：第 1 片喂回 Playwright --list，核对用例数与文件数同 summary 一致
    // （锁定 `[project] > file` 分隔符契约，防格式被 Playwright 判为 Malformed 或匹配漂移）
    const dryRun = spawnSync(
      process.execPath,
      [
        join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js'),
        'test',
        ...SUITES[suite].map((p) => `--project=${p}`),
        `--test-list=${join(outDir, `${suite}-1.txt`)}`,
        '--list',
        '--reporter=json',
      ],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    )
    assert.equal(dryRun.status, 0, `${suite}-1.txt 真实 --test-list 干跑失败:\n${dryRun.stderr}`)
    const dryUnits = parseListJson(JSON.parse(dryRun.stdout))
    assert.equal(
      dryUnits.reduce((acc, u) => acc + u.testCount, 0),
      summary.shards[0].tests,
    )
    assert.equal(dryUnits.length, summary.shards[0].files)

    // --shard 越界必须非零退出（fail closed）
    const bad = spawnSync(
      process.execPath,
      [
        SCRIPT,
        `--suite=${suite}`,
        `--shards=${shardCount}`,
        `--shard=${shardCount + 1}`,
        `--out=${outDir}`,
        `--list-json=${listPath}`,
      ],
      { cwd: ROOT, encoding: 'utf8' },
    )
    assert.notEqual(bad.status, 0, '--shard 越界必须非零退出')
  }
})
