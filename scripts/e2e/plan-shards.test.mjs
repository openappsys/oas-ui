/**
 * e2e 耗时均衡分片器自测（node:test，无第三方依赖）。
 *
 * 覆盖：
 * - parseListJson / parseListJsonDetailed：多层 describe 聚合与 titlePath 提取、反斜杠归一、fail closed；
 * - computeUnitWeights：历史命中、脏数据回退、同 project 均值 / 全局均值 / 1200ms 兜底；
 * - splitOversizedUnits：超大文件拆单条用例、用例级历史查表与均值兜底、危险标题/重复标题/基线更新守卫；
 * - packShards：已知集合近优（maxMinRatio ≤ 1.15）、逐字节确定、大单元分散、非法输入抛错；
 * - formatTestList：`[project] > file[ > ...titlePath]` 格式与排序稳定；
 * - harvestDurations：文件总耗时 + 重文件（>60s）单条用例耗时收割（含 retry，不重复计 steps）；
 * - CLI 真实冒烟：main 6 片与 webkit 4 片合并清单展开后与全量 --list 用例集合零丢失、零重复。
 *
 * 运行：`node --test scripts/e2e/plan-shards.test.mjs`（已接入 `pnpm release:check:test`）。
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  DEFAULT_OUT_DIR,
  SUITES,
  assertPlanCoverage,
  collectListJson,
  computeBaselineHitQuality,
  computePerFileSplitHitRates,
  computeUnitWeights,
  findStalePerTestFiles,
  formatTestList,
  harvestDurations,
  packShards,
  parseListJson,
  parseListJsonDetailed,
  splitOversizedUnits,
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

const LIVE_SKIP_REASON =
  'workspace dist 未构建（build 前 release:check:test 阶段）；真实 --list 零丢失零重复由 e2e job build 后的 plan-shards 内置不变量与 --verify 覆盖'

/** 真实子进程 import 探针：覆盖入口缺失、传递文件缺失、陈旧 dist 命名导出错误与缺 default 导出 */
function probeWorkspaceDeps(cwd = resolve(ROOT, 'packages/ssr')) {
  const probeCode = [
    "const zh = await import('@oas-ui/i18n/zh-CN')",
    "const en = await import('@oas-ui/i18n/en')",
    "if (!('default' in zh) || !('default' in en)) throw new Error('missing default export in @oas-ui/i18n locale entry')",
    "await import('@oas-ui/icons/register')",
  ].join('; ')
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', probeCode], {
    cwd,
    encoding: 'utf8',
    timeout: 30_000,
  })
  return { status: res.status, stderr: res.stderr ?? '', error: res.error?.message }
}

/** 可注入 probeFn 的判定函数：探针非零退出或启动异常均视为未就绪，绝不向测试进程抛错 */
function isWorkspaceDepsReady(probeFn = probeWorkspaceDeps) {
  try {
    const res = probeFn()
    return res.status === 0 && !res.error
  } catch {
    return false
  }
}

let cachedDepsProbe = null
function getWorkspaceDepsProbe(probeFn = probeWorkspaceDeps) {
  const execute = () => {
    try {
      return probeFn()
    } catch (err) {
      return { status: 1, stderr: '', error: err?.message ?? String(err) }
    }
  }
  const attachDetail = (res) => {
    if (!isWorkspaceDepsReady(() => res)) {
      const firstLine = (res.stderr || res.error || '').split('\n').find((l) => l.trim()) ?? 'unknown'
      return { ...res, detail: firstLine.trim() }
    }
    return res
  }
  // 注入自定义探针时不污染默认缓存
  if (probeFn !== probeWorkspaceDeps) return attachDetail(execute())
  if (!cachedDepsProbe) cachedDepsProbe = attachDetail(execute())
  return cachedDepsProbe
}

function skipIfNoDist(t) {
  const probe = getWorkspaceDepsProbe()
  if (probe.status === 0 && !probe.error) return false
  const reason = `${LIVE_SKIP_REASON}（探针诊断：${probe.detail}）`
  console.log(`[plan-shards.test] 跳过 live --list 用例「${t.name}」：${reason}`)
  t.skip(reason)
  return true
}

test('I-1 工作区依赖探针：可注入 probeFn 与骨架目录在入口存在但传递导出缺失/抛错时判未就绪且不崩溃', () => {
  assert.equal(
    isWorkspaceDepsReady(() => ({ status: 0, stderr: '' })),
    true,
  )
  assert.equal(
    isWorkspaceDepsReady(() => ({ status: 1, stderr: "SyntaxError: Cannot find named export 'zhCN'" })),
    false,
  )
  assert.equal(
    isWorkspaceDepsReady(() => {
      throw new Error('spawn failed')
    }),
    false,
  )

  // 骨架目录：包入口与 zh-CN.js 均存在，但 zh-CN.js 传递引用的 ./missing.js 不存在 → 必须判未就绪且不抛错
  const skeleton = makeTmpDir('oas-deps-skeleton-')
  const pkgDir = join(skeleton, 'node_modules', '@oas-ui', 'i18n')
  mkdirSync(join(pkgDir, 'dist'), { recursive: true })
  writeFileSync(
    join(pkgDir, 'package.json'),
    JSON.stringify({ name: '@oas-ui/i18n', type: 'module', exports: { './zh-CN': './dist/zh-CN.js' } }),
  )
  writeFileSync(join(pkgDir, 'dist', 'zh-CN.js'), "export * from './missing.js'\nexport default {}\n")
  assert.equal(existsSync(join(pkgDir, 'dist', 'zh-CN.js')), true, '入口文件确实存在')
  assert.equal(
    isWorkspaceDepsReady(() => probeWorkspaceDeps(skeleton)),
    false,
  )

  // 骨架目录：zh-CN / en 仅有命名导出、故意缺 default（与 ssr/src/index.ts 的默认导入契约不符），
  // icons/register 正常 → 真实子进程探针必须返回非零（未就绪）
  const noDefaultSkeleton = makeTmpDir('oas-deps-no-default-')
  const ndI18n = join(noDefaultSkeleton, 'node_modules', '@oas-ui', 'i18n')
  const ndIcons = join(noDefaultSkeleton, 'node_modules', '@oas-ui', 'icons')
  mkdirSync(ndI18n, { recursive: true })
  mkdirSync(ndIcons, { recursive: true })
  writeFileSync(
    join(ndI18n, 'package.json'),
    JSON.stringify({
      name: '@oas-ui/i18n',
      type: 'module',
      exports: { './zh-CN': './zh-CN.js', './en': './en.js' },
    }),
  )
  writeFileSync(join(ndI18n, 'zh-CN.js'), 'export const zhCN = {}\n')
  writeFileSync(join(ndI18n, 'en.js'), 'export const en = {}\n')
  writeFileSync(
    join(ndIcons, 'package.json'),
    JSON.stringify({ name: '@oas-ui/icons', type: 'module', exports: { './register': './register.js' } }),
  )
  writeFileSync(join(ndIcons, 'register.js'), 'export {}\n')
  const noDefaultRes = probeWorkspaceDeps(noDefaultSkeleton)
  assert.notEqual(noDefaultRes.status, 0, '缺 default 导出时真实子进程探针必须非零退出（修复前误返回 0）')
  assert.equal(
    isWorkspaceDepsReady(() => noDefaultRes),
    false,
  )

  // getWorkspaceDepsProbe 注入同步抛错探针：缓存为「未就绪 + 诊断」，不让 skip 路径崩溃
  const fallback = getWorkspaceDepsProbe(() => {
    throw new Error('sync probe boom')
  })
  assert.equal(
    isWorkspaceDepsReady(() => fallback),
    false,
  )
  assert.match(fallback.detail, /sync probe boom/)
})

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

// ---------- 6. parseListJsonDetailed & splitOversizedUnits ----------

function makeDetailedUnit(project, file, titles, weightMs) {
  return {
    project,
    file,
    testCount: titles.length,
    weightMs,
    source: 'history',
    tests: titles.map((t) => ({
      titlePath: Array.isArray(t) ? t : [t],
      titleKey: (Array.isArray(t) ? t : [t]).join(' > '),
    })),
  }
}

test('parseListJsonDetailed：提取去掉文件层与 project 后的 titlePath，parseListJson 保持原返回结构', () => {
  const json = {
    errors: [],
    suites: [
      {
        title: 'ui/a.spec.ts',
        file: 'ui/a.spec.ts',
        specs: [spec('ui/a.spec.ts', [testCase('chromium'), testCase('firefox')])],
        suites: [
          {
            title: '外层',
            file: 'ui/a.spec.ts',
            suites: [
              {
                title: '内层',
                file: 'ui/a.spec.ts',
                specs: [
                  {
                    title: '深层用例',
                    file: 'ui/a.spec.ts',
                    tests: [testCase('chromium')],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  }
  const detailed = parseListJsonDetailed(json)
  assert.deepEqual(detailed, [
    {
      project: 'chromium',
      file: 'ui/a.spec.ts',
      testCount: 2,
      tests: [
        { titlePath: ['t'], titleKey: 't' },
        { titlePath: ['外层', '内层', '深层用例'], titleKey: '外层 > 内层 > 深层用例' },
      ],
    },
    {
      project: 'firefox',
      file: 'ui/a.spec.ts',
      testCount: 1,
      tests: [{ titlePath: ['t'], titleKey: 't' }],
    },
  ])
  assert.deepEqual(parseListJson(json), [
    { project: 'chromium', file: 'ui/a.spec.ts', testCount: 2 },
    { project: 'firefox', file: 'ui/a.spec.ts', testCount: 1 },
  ])
})

test('splitOversizedUnits：超大文件拆成单条用例并分散到多片，用例级历史优先、缺省按文件均值兜底，小文件不拆', () => {
  const big = makeDetailedUnit('chromium', 'ui/big.spec.ts', ['t1', 't2', 't3'], 200_000)
  const small = makeDetailedUnit('chromium', 'ui/small.spec.ts', ['s1', 's2'], 10_000)
  const durations = {
    'chromium::ui/big.spec.ts': 200_000,
    'chromium::ui/big.spec.ts::t1': 80_000,
  }
  const { units, splitFiles } = splitOversizedUnits([big, small], { shardCount: 2, durationsMap: durations })
  assert.equal(splitFiles, 1)
  assert.equal(units.length, 4)
  const t1 = units.find((u) => u.titleKey === 't1')
  const t2 = units.find((u) => u.titleKey === 't2')
  assert.equal(t1.weightMs, 80_000)
  assert.equal(t1.source, 'history')
  assert.equal(t1.testCount, 1)
  assert.equal(t2.weightMs, 200_000 / 3)
  assert.equal(t2.source, 'fallback')
  const keptSmall = units.find((u) => u.file === 'ui/small.spec.ts')
  assert.equal(keptSmall.testCount, 2)
  assert.equal(keptSmall.titleKey, undefined)

  const packed = packShards(units, 2)
  const shardOfT1 = packed.shards.findIndex((s) => s.some((u) => u.titleKey === 't1'))
  const otherShardHasBig = packed.shards.some(
    (s, idx) => idx !== shardOfT1 && s.some((u) => u.file === 'ui/big.spec.ts'),
  )
  assert.ok(otherShardHasBig, '拆分后的单条用例应分散到不同分片')
  const listText = packed.shards.map((s) => formatTestList(s)).join('')
  assert.match(listText, /\[chromium\] › ui\/big\.spec\.ts › t1\n/)
  assert.match(listText, /\[chromium\] > ui\/small\.spec\.ts\n/)
})

test('formatTestList：拆分用例行使用原生 ›（U+203A）分隔，含 > 的标题不被拆断；整文件行保持 >', () => {
  const units = [
    {
      project: 'webkit',
      file: 'ui/qa-regression/table.spec.ts',
      testCount: 1,
      split: true,
      titlePath: ['table windowed × 本地 expand>12：请求映射'],
      titleKey: 'table windowed × 本地 expand>12：请求映射',
    },
    { project: 'webkit', file: 'ui/qa-regression/affix.spec.ts', testCount: 2 },
  ]
  const expected =
    '[webkit] > ui/qa-regression/affix.spec.ts\n[webkit] › ui/qa-regression/table.spec.ts › table windowed × 本地 expand>12：请求映射\n'
  assert.equal(formatTestList(units), expected)
})

test('splitOversizedUnits 安全守卫：含 > 标题可拆；含 › / 换行 / 首尾空白或重复 titlePath 不拆；CONTRAST_BASELINE=update 基线 spec 不拆', () => {
  const withGt = makeDetailedUnit(
    'webkit',
    'ui/qa-regression/table.spec.ts',
    ['table windowed × 本地 expand>12：覆盖', 'normal'],
    500_000,
  )
  const unlocked = splitOversizedUnits([withGt], { shardCount: 4, durationsMap: {} })
  assert.equal(unlocked.splitFiles, 1, '含 > 的标题在 › 分隔符下应正常拆分')
  assert.match(
    formatTestList(unlocked.units),
    /\[webkit\] › ui\/qa-regression\/table\.spec\.ts › table windowed × 本地 expand>12：覆盖\n/,
  )

  for (const badTitle of ['箭头 › 下一步', '换行\n标题', '回车\r标题', ' 首尾空白 ']) {
    const unit = makeDetailedUnit('chromium', 'ui/big.spec.ts', [badTitle, 'normal'], 500_000)
    const { units, splitFiles } = splitOversizedUnits([unit], { shardCount: 4, durationsMap: {} })
    assert.equal(splitFiles, 0, `标题 ${JSON.stringify(badTitle)} 不应拆分`)
    assert.equal(units.length, 1)
    assert.equal(formatTestList(units), '[chromium] > ui/big.spec.ts\n')
  }

  const dup = makeDetailedUnit('chromium', 'ui/big.spec.ts', ['same', 'same'], 500_000)
  assert.equal(splitOversizedUnits([dup], { shardCount: 4 }).splitFiles, 0, '重复 titlePath 不拆防双跑')

  const baselineUnits = [
    makeDetailedUnit('chromium', 'ui/a11y.spec.ts', ['a1', 'a2'], 500_000),
    makeDetailedUnit('chromium', 'ui/interactive-a11y.spec.ts', ['i1', 'i2'], 500_000),
    makeDetailedUnit('chromium', 'ui/visual.spec.ts', ['v1', 'v2'], 500_000),
  ]
  const guarded = splitOversizedUnits(baselineUnits, {
    shardCount: 4,
    env: { CONTRAST_BASELINE: 'update' },
  })
  assert.equal(guarded.splitFiles, 1, '仅 visual.spec.ts 拆分，两个写基线 spec 保持整文件')
  assert.deepEqual(
    guarded.units
      .filter((u) => !u.titleKey)
      .map((u) => u.file)
      .sort(),
    ['ui/a11y.spec.ts', 'ui/interactive-a11y.spec.ts'],
  )
  const normal = splitOversizedUnits(baselineUnits, { shardCount: 4, env: {} })
  assert.equal(normal.splitFiles, 3)
})

test('splitOversizedUnits 段前缀守卫：test(A) 与 describe(A)>test(B) 触发 loadTestList 前缀双跑，不拆；段内前缀 foo/foobar 可拆', () => {
  const prefixOverlap = makeDetailedUnit('chromium', 'ui/big.spec.ts', [['A'], ['A', 'B']], 500_000)
  const guarded = splitOversizedUnits([prefixOverlap], { shardCount: 4 })
  assert.equal(guarded.splitFiles, 0, '段级前缀重叠（[A] 是 [A, B] 前缀）必须保持整文件不拆')
  assert.equal(formatTestList(guarded.units), '[chromium] > ui/big.spec.ts\n')

  const segmentInternal = makeDetailedUnit('chromium', 'ui/big.spec.ts', ['foo', 'foobar'], 500_000)
  assert.equal(
    splitOversizedUnits([segmentInternal], { shardCount: 4 }).splitFiles,
    1,
    '段内字符串前缀不构成段前缀，可正常拆分',
  )
})

test('findStalePerTestFiles 合成数据与 CLI 陈旧告警（不依赖 dist，无条件照跑）', () => {
  const unit = makeDetailedUnit('chromium', 'ui/a.spec.ts', ['new-1', 'new-2'], 100_000)
  const staleMap = {
    'chromium::ui/a.spec.ts': 100_000,
    'chromium::ui/a.spec.ts::old-title': 50_000,
  }
  assert.deepEqual(findStalePerTestFiles([unit], staleMap), ['chromium::ui/a.spec.ts'])
  assert.deepEqual(
    findStalePerTestFiles([unit], { ...staleMap, 'chromium::ui/a.spec.ts::new-1': 50_000 }),
    [],
    '有用例命中时不应误报陈旧',
  )

  // CLI 输出明确 warning（不阻断，退出码仍为 0）
  const tmp = makeTmpDir('oas-stale-warn-')
  const listPath = join(tmp, 'list.json')
  const durPath = join(tmp, 'durations.json')
  writeFileSync(
    listPath,
    JSON.stringify({
      errors: [],
      suites: [
        {
          title: 'ui/a.spec.ts',
          file: 'ui/a.spec.ts',
          specs: [
            {
              title: 'new-1',
              file: 'ui/a.spec.ts',
              tests: [testCase('chromium'), testCase('chromium')],
            },
          ],
        },
      ],
    }),
  )
  writeFileSync(durPath, JSON.stringify(staleMap))
  const cli = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--suite=main',
      '--shards=1',
      `--out=${join(tmp, 'out')}`,
      `--list-json=${listPath}`,
      `--durations=${durPath}`,
    ],
    { cwd: ROOT, encoding: 'utf8' },
  )
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(`${cli.stdout}\n${cli.stderr}`, /ui\/a\.spec\.ts/)
  assert.match(`${cli.stdout}\n${cli.stderr}`, /--harvest/)
})

test('真实基线：零陈旧告警，interactive-a11y / a11y 拆分单条 history 命中率 > 90%', (t) => {
  if (skipIfNoDist(t)) return
  const realDurations = JSON.parse(readFileSync(DURATIONS, 'utf8'))
  assert.match(realDurations._meta.note, /一次性按分片中位数归一化/)
  assert.match(realDurations._meta.note, /--harvest/)
  assert.match(realDurations._meta.note, /results\[\]\.duration/)
  const realWeighted = computeUnitWeights(parseListJsonDetailed(collectListJson('main')), realDurations)
  assert.deepEqual(findStalePerTestFiles(realWeighted, realDurations), [], '真实基线不应存在 0 命中的陈旧单条 key')
  const { units } = splitOversizedUnits(realWeighted, { shardCount: 6, durationsMap: realDurations })
  for (const file of ['ui/interactive-a11y.spec.ts', 'ui/a11y.spec.ts']) {
    const split = units.filter((u) => u.file === file && u.split)
    assert.ok(split.length > 100, `${file} 应被拆分`)
    const hitRate = split.filter((u) => u.source === 'history').length / split.length
    assert.ok(hitRate > 0.9, `${file} 单条 history 命中率 ${(hitRate * 100).toFixed(1)}% 应 > 90%`)
  }
})

test('C1 清单输出目录安全：默认 .e2e-shards 不在 Playwright outputDir 下；真实非 --list 运行证明 test-results 下清单被清空而 .e2e-shards 正常执行', () => {
  assert.equal(DEFAULT_OUT_DIR, '.e2e-shards')
  assert.ok(!DEFAULT_OUT_DIR.split(/[\\/]/).includes('test-results'), '默认输出目录不得位于 test-results 下')

  // 1. C-1 彻底隔离：复制 plan-shards.mjs 到 <tmp>/scripts/e2e/，其 ../.. 天然成为隔离 ROOT；
  //    绝不读写真实仓库根 .e2e-shards 或真实 packages/ui，与 --verify 产物及并发测试进程零冲突。
  const iso = makeTmpDir('oas-iso-root-')
  const isoScriptDir = join(iso, 'scripts', 'e2e')
  mkdirSync(isoScriptDir, { recursive: true })
  cpSync(SCRIPT, join(isoScriptDir, 'plan-shards.mjs'))
  writeFileSync(join(isoScriptDir, 'shard-durations.json'), JSON.stringify({ 'chromium::ui/a.spec.ts': 5000 }))
  const isoScript = join(isoScriptDir, 'plan-shards.mjs')

  const listJson = {
    errors: [],
    suites: [
      {
        title: 'ui/a.spec.ts',
        file: 'ui/a.spec.ts',
        specs: [{ title: 't', file: 'ui/a.spec.ts', tests: [testCase('chromium')] }],
      },
    ],
  }
  const listPath = join(iso, 'list.json')
  writeFileSync(listPath, JSON.stringify(listJson))

  // 从 <tmp>/packages/ui 调用副本默认参数：读 <tmp> 基线、写 <tmp>/.e2e-shards，不建子目录 .e2e-shards/test-results；
  // 预置无关哨兵文件验证幂等覆盖目标清单且不丢无关文件
  const subCwd = join(iso, 'packages', 'ui')
  mkdirSync(subCwd, { recursive: true })
  mkdirSync(join(iso, DEFAULT_OUT_DIR), { recursive: true })
  writeFileSync(join(iso, DEFAULT_OUT_DIR, 'sentinel.txt'), 'keep-unrelated')

  const cli = spawnSync(process.execPath, [isoScript, '--suite=main', '--shards=1', `--list-json=${listPath}`], {
    cwd: subCwd,
    encoding: 'utf8',
  })
  assert.equal(cli.status, 0, cli.stderr)
  assert.doesNotMatch(
    `${cli.stdout}\n${cli.stderr}`,
    /历史耗时文件不存在/,
    '默认 --durations 必须相对脚本所在 ROOT 读取',
  )
  assert.equal(readFileSync(join(iso, DEFAULT_OUT_DIR, 'main-1.txt'), 'utf8'), '[chromium] > ui/a.spec.ts\n')
  assert.equal(readFileSync(join(iso, DEFAULT_OUT_DIR, 'sentinel.txt'), 'utf8'), 'keep-unrelated', '无关文件必须保留')
  assert.ok(!existsSync(join(subCwd, DEFAULT_OUT_DIR)))
  assert.ok(!existsSync(join(subCwd, 'test-results')))

  // 显式传相对 --out 时仍相对 cwd（<tmp>/packages/ui）解析
  const uniqueOutName = `tmp-custom-shards-${process.pid}`
  const explicitRel = spawnSync(
    process.execPath,
    [isoScript, '--suite=main', '--shards=1', `--list-json=${listPath}`, `--out=${uniqueOutName}`],
    { cwd: subCwd, encoding: 'utf8' },
  )
  assert.equal(explicitRel.status, 0, explicitRel.stderr)
  assert.ok(existsSync(join(subCwd, uniqueOutName, 'main-1.txt')), '显式相对 --out 仍应相对 process.cwd() 解析')

  // 2. 隔离最小 Playwright 工程真实执行（非 --list，不启浏览器/webServer）
  const probe = makeTmpDir('oas-pw-outputdir-')
  mkdirSync(join(probe, 'specs'), { recursive: true })
  const pwEntry = pathToFileURL(join(ROOT, 'node_modules', '@playwright', 'test', 'index.mjs')).href
  writeFileSync(
    join(probe, 'playwright.config.mjs'),
    `export default { testDir: './specs', outputDir: './test-results', workers: 1, retries: 0, reporter: 'list', projects: [{ name: 'chromium' }] }\n`,
  )
  writeFileSync(
    join(probe, 'specs', 'tiny.spec.mjs'),
    `import { test, expect } from ${JSON.stringify(pwEntry)}\ntest('tiny passes', async () => { expect(1 + 1).toBe(2) })\n`,
  )
  const cliJs = join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js')

  // 复现：清单放在 outputDir（test-results/shards）下，Playwright 启动清空 outputDir 导致 ENOENT
  const unsafeDir = join(probe, 'test-results', 'shards')
  mkdirSync(unsafeDir, { recursive: true })
  writeFileSync(join(unsafeDir, 'x.txt'), '[chromium] > tiny.spec.mjs\n')
  const unsafeRun = spawnSync(
    process.execPath,
    [cliJs, 'test', '-c', join(probe, 'playwright.config.mjs'), `--test-list=${join(unsafeDir, 'x.txt')}`],
    { cwd: probe, encoding: 'utf8' },
  )
  assert.notEqual(unsafeRun.status, 0, 'outputDir 内清单会被 Playwright 启动清理，必须非零退出')
  assert.match(`${unsafeRun.stdout}\n${unsafeRun.stderr}`, /Cannot read test list file|ENOENT/)

  // 修复后：默认 .e2e-shards 在 outputDir 之外，真实执行通过
  const safeDir = join(probe, DEFAULT_OUT_DIR)
  mkdirSync(safeDir, { recursive: true })
  writeFileSync(join(safeDir, 'x.txt'), '[chromium] > tiny.spec.mjs\n')
  const safeRun = spawnSync(
    process.execPath,
    [cliJs, 'test', '-c', join(probe, 'playwright.config.mjs'), `--test-list=${join(safeDir, 'x.txt')}`],
    { cwd: probe, encoding: 'utf8' },
  )
  assert.equal(safeRun.status, 0, `默认 .e2e-shards 真实执行失败:\n${safeRun.stdout}\n${safeRun.stderr}`)
  assert.match(safeRun.stdout, /1 passed/)
})

test('harvestDurations：仅对总耗时 > 60s 的重文件额外输出单条用例耗时（含多层 describe titleKey）', () => {
  const report = {
    errors: [],
    suites: [
      {
        title: 'ui/big.spec.ts',
        file: 'ui/big.spec.ts',
        suites: [
          {
            title: '组A',
            file: 'ui/big.spec.ts',
            specs: [
              spec('ui/big.spec.ts', [testCase('chromium', { results: [{ retry: 0, duration: 50_000 }] })]),
              spec('ui/big.spec.ts', [testCase('chromium', { results: [{ retry: 0, duration: 40_000 }] })]),
            ],
          },
        ],
      },
      {
        title: 'ui/small.spec.ts',
        file: 'ui/small.spec.ts',
        specs: [spec('ui/small.spec.ts', [testCase('chromium', { results: [{ retry: 0, duration: 30_000 }] })])],
      },
    ],
  }
  const map = harvestDurations([report])
  assert.equal(map['chromium::ui/big.spec.ts'], 90_000)
  assert.equal(map['chromium::ui/big.spec.ts::组A > t'], 90_000)
  assert.equal(map['chromium::ui/small.spec.ts'], 30_000)
  assert.equal(map['chromium::ui/small.spec.ts::t'], undefined)
})

// ---------- 7. assertPlanCoverage 内置不变量与 --verify（纯合成，不依赖 dist） ----------

test('assertPlanCoverage：整文件与拆分用例混合分片零丢失零重复零未知通过；缺 1 条/跨片重复/未知/空片均抛错', () => {
  const u1 = makeDetailedUnit('chromium', 'ui/big.spec.ts', ['t1', 't2', 't3'], 3000)
  const u2 = makeDetailedUnit('firefox', 'ui/small.spec.ts', ['s1'], 1000)
  const splitU1 = u1.tests.map((t, i) => ({
    project: 'chromium',
    file: 'ui/big.spec.ts',
    testCount: 1,
    split: true,
    titlePath: t.titlePath,
    titleKey: t.titleKey,
    weightMs: 1000 * (i + 1),
    source: 'history',
  }))
  const wholeU2 = { project: 'firefox', file: 'ui/small.spec.ts', testCount: 1, weightMs: 1000, source: 'history' }
  const good = [
    [splitU1[0], splitU1[2]],
    [splitU1[1], wholeU2],
  ]
  const res = assertPlanCoverage([u1, u2], good)
  assert.equal(res.totalKeys, 4)
  assert.equal(res.nonEmptyShards, 2)

  // 缺 1 条拆分用例
  assert.throws(() => assertPlanCoverage([u1, u2], [[splitU1[0], wholeU2], [splitU1[1]]]), /缺少|丢失|不一致/)
  // 跨片重复同一拆分用例
  assert.throws(
    () =>
      assertPlanCoverage(
        [u1, u2],
        [
          [splitU1[0], splitU1[0], wholeU2],
          [splitU1[1], splitU1[2]],
        ],
      ),
    /重复/,
  )
  // 整文件与拆分混用导致双跑
  const wholeU1 = { project: 'chromium', file: 'ui/big.spec.ts', testCount: 3, weightMs: 3000, source: 'history' }
  assert.throws(() => assertPlanCoverage([u1, u2], [[wholeU1, wholeU2], [splitU1[0]]]), /重复/)
  // 未知单元
  const unknown = { project: 'webkit', file: 'ui/ghost.spec.ts', testCount: 1, weightMs: 100, source: 'fallback' }
  assert.throws(() => assertPlanCoverage([u1, u2], [[splitU1[0], splitU1[1], splitU1[2], wholeU2, unknown]]), /未知/)
  // 空分片
  assert.throws(() => assertPlanCoverage([u1, u2], [[splitU1[0], splitU1[1], splitU1[2], wholeU2], []]), /空/)
})

test('CLI --verify：合成 --list-json 下覆盖不变量 + 重文件命中质量通过；重文件单条 key 全失配时非零退出', () => {
  const tmp = makeTmpDir('oas-verify-cli-')
  const listJson = {
    errors: [],
    suites: [
      {
        title: 'ui/interactive-a11y.spec.ts',
        file: 'ui/interactive-a11y.spec.ts',
        specs: ['p1', 'p2', 'p3'].map((title) => ({
          title,
          file: 'ui/interactive-a11y.spec.ts',
          tests: [testCase('chromium')],
        })),
      },
      {
        title: 'ui/small.spec.ts',
        file: 'ui/small.spec.ts',
        specs: [{ title: 's1', file: 'ui/small.spec.ts', tests: [testCase('chromium')] }],
      },
    ],
  }
  const listPath = join(tmp, 'list.json')
  writeFileSync(listPath, JSON.stringify(listJson))
  const goodDur = {
    'chromium::ui/interactive-a11y.spec.ts': 300_000,
    'chromium::ui/interactive-a11y.spec.ts::p1': 100_000,
    'chromium::ui/interactive-a11y.spec.ts::p2': 100_000,
    'chromium::ui/interactive-a11y.spec.ts::p3': 100_000,
    'chromium::ui/small.spec.ts': 2000,
  }
  const goodDurPath = join(tmp, 'good.json')
  writeFileSync(goodDurPath, JSON.stringify(goodDur))
  const ok = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--suite=main',
      '--shards=2',
      '--verify',
      `--out=${join(tmp, 'out')}`,
      `--list-json=${listPath}`,
      `--durations=${goodDurPath}`,
    ],
    { cwd: ROOT, encoding: 'utf8' },
  )
  assert.equal(ok.status, 0, `合成 --verify 应通过:\n${ok.stdout}\n${ok.stderr}`)
  assert.match(ok.stdout, /--verify/)
  assert.match(ok.stdout, /零丢失/)

  // Minor 3：--verify 未显式传 --out 时纯内存校验不写盘（用隔离副本验证，不碰真实仓库根）
  const iso = makeTmpDir('oas-verify-mem-')
  mkdirSync(join(iso, 'scripts', 'e2e'), { recursive: true })
  cpSync(SCRIPT, join(iso, 'scripts', 'e2e', 'plan-shards.mjs'))
  writeFileSync(join(iso, 'scripts', 'e2e', 'shard-durations.json'), JSON.stringify(goodDur))
  const memRun = spawnSync(
    process.execPath,
    [
      join(iso, 'scripts', 'e2e', 'plan-shards.mjs'),
      '--suite=main',
      '--shards=2',
      '--verify',
      `--list-json=${listPath}`,
    ],
    { cwd: iso, encoding: 'utf8' },
  )
  assert.equal(memRun.status, 0, memRun.stderr)
  assert.match(memRun.stdout, /--verify/)
  assert.ok(!existsSync(join(iso, DEFAULT_OUT_DIR)), '--verify 未显式传 --out 时不得在工作区创建 .e2e-shards')

  const staleDur = {
    'chromium::ui/interactive-a11y.spec.ts': 300_000,
    'chromium::ui/interactive-a11y.spec.ts::old-p1': 100_000,
    'chromium::ui/interactive-a11y.spec.ts::old-p2': 100_000,
    'chromium::ui/interactive-a11y.spec.ts::old-p3': 100_000,
    'chromium::ui/small.spec.ts': 2000,
  }
  const staleDurPath = join(tmp, 'stale.json')
  writeFileSync(staleDurPath, JSON.stringify(staleDur))
  const bad = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--suite=main',
      '--shards=2',
      '--verify',
      `--out=${join(tmp, 'out-bad')}`,
      `--list-json=${listPath}`,
      `--durations=${staleDurPath}`,
    ],
    { cwd: ROOT, encoding: 'utf8' },
  )
  assert.equal(bad.status, 1, '重文件单条 key 全失配时 --verify 必须非零退出（fail closed）')
  assert.match(`${bad.stdout}\n${bad.stderr}`, /命中率|--verify/)
})

// ---------- 8. CLI 真实冒烟：合并分片清单展开用例集合 vs 全量 --list 零丢失零重复 ----------

test('N-1 基线命中质量与新增解耦：注入全新 webkit spec 不误红且按均值兜底入片；已有重文件 titleKey 全失配则命中质量真红', (t) => {
  if (skipIfNoDist(t)) return
  const realDurations = JSON.parse(readFileSync(DURATIONS, 'utf8'))
  const baseList = collectListJson('webkit')
  const tmp = makeTmpDir('oas-new-spec-')

  // 1. 注入 1 个全新 webkit spec（基线无任何 key）→ CLI 不红、按均值兜底正常入片，已覆盖单元命中质量不受影响
  const withNew = structuredClone(baseList)
  withNew.suites.push({
    title: 'ui/qa-regression/brand-new-widget.spec.ts',
    file: 'ui/qa-regression/brand-new-widget.spec.ts',
    specs: [
      {
        title: '全新组件渲染',
        file: 'ui/qa-regression/brand-new-widget.spec.ts',
        tests: [testCase('webkit'), testCase('webkit')],
      },
    ],
  })
  const newListPath = join(tmp, 'with-new.json')
  writeFileSync(newListPath, JSON.stringify(withNew))
  const outDir = join(tmp, 'out')
  const cli = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--suite=webkit',
      '--shards=4',
      `--out=${outDir}`,
      `--durations=${DURATIONS}`,
      `--list-json=${newListPath}`,
    ],
    { cwd: ROOT, encoding: 'utf8' },
  )
  assert.equal(cli.status, 0, `新增无基线 spec 不应导致 plan-shards 失败:\n${cli.stdout}\n${cli.stderr}`)
  const newDetailed = parseListJsonDetailed(withNew)
  const newWeighted = computeUnitWeights(newDetailed, realDurations)
  const newUnit = newWeighted.find((u) => u.file === 'ui/qa-regression/brand-new-widget.spec.ts')
  assert.equal(newUnit.source, 'fallback')
  assert.ok(newUnit.weightMs > 0 && Number.isFinite(newUnit.weightMs))
  const shardFiles = readdirSync(outDir).filter((f) => /^webkit-\d+\.txt$/.test(f))
  assert.ok(
    shardFiles.some((f) =>
      readFileSync(join(outDir, f), 'utf8').includes('[webkit] > ui/qa-regression/brand-new-widget.spec.ts'),
    ),
    '全新 spec 应按均值兜底正常进入某一分片',
  )
  const qualityWithNew = computeBaselineHitQuality(newWeighted, realDurations)
  assert.ok(qualityWithNew.splitTestHitRate > 0.9, '新增无基线文件不应计入分母稀释已覆盖重文件命中质量')
  for (const f of computePerFileSplitHitRates(newWeighted, realDurations)) {
    assert.ok(f.baselineSurvivalRate > 0.9, `新增无基线文件不应影响 ${f.file} 的基线 key 存活率`)
  }

  // 2a. 单文件级真红：已有重文件 table.spec.ts 包一层新 describe → 该文件 80 条 titleKey 全部失配（0% < 90%）
  const renamedOne = structuredClone(baseList)
  const tableSuite = renamedOne.suites.find((s) => s.file === 'ui/qa-regression/table.spec.ts')
  tableSuite.suites = [
    {
      title: '改名后的 describe',
      file: 'ui/qa-regression/table.spec.ts',
      specs: tableSuite.specs,
      suites: tableSuite.suites,
    },
  ]
  tableSuite.specs = []
  const renamedOneWeighted = computeUnitWeights(parseListJsonDetailed(renamedOne), realDurations)
  const tableUnit = renamedOneWeighted.find((u) => u.file === 'ui/qa-regression/table.spec.ts')
  const qualityOne = computeBaselineHitQuality([tableUnit], realDurations)
  assert.equal(qualityOne.splitTestHitRate, 0, '已有重文件 titleKey 全失配时该文件命中质量必须为 0（真红）')
  const perFileOne = computePerFileSplitHitRates([tableUnit], realDurations)
  assert.equal(perFileOne[0].hitRate, 0)
  assert.equal(perFileOne[0].baselineSurvivalRate, 0, 'describe 改名后基线 key 存活率必须归零（逐文件直接真红）')
  assert.ok(findStalePerTestFiles(renamedOneWeighted, realDurations).includes('webkit::ui/qa-regression/table.spec.ts'))

  // 2b. 聚合级真红：全部已有重文件标题改名失配 → 整体 splitTestHitRate 跌破 0.90
  const renamedAll = structuredClone(baseList)
  const walkSpecs = (s) => {
    for (const sp of s.specs ?? []) sp.title = `失配：${sp.title}`
    for (const c of s.suites ?? []) walkSpecs(c)
  }
  for (const s of renamedAll.suites) walkSpecs(s)
  const renamedAllWeighted = computeUnitWeights(parseListJsonDetailed(renamedAll), realDurations)
  const qualityAll = computeBaselineHitQuality(renamedAllWeighted, realDurations)
  assert.ok(
    qualityAll.splitTestHitRate < 0.9,
    `全部已有重文件 key 失配时聚合 splitTestHitRate=${qualityAll.splitTestHitRate} 必须跌破 0.90（真红）`,
  )
})

function parseShardFile(text) {
  const lines = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'))
  return lines.map((line) => {
    const m = line.match(/^\[([^\]]+)\]\s+[>›]\s+([^>›]+?)(?:\s+[>›]\s+(.+))?$/)
    assert.ok(m, `非法清单行: ${line}`)
    return { project: m[1], file: m[2], titleKey: m[3] }
  })
}

function keyOf(u) {
  return `${u.project}::${u.file}`
}

function expandToTestKeys(entries, detailedUnits) {
  const byKey = new Map(detailedUnits.map((u) => [keyOf(u), u]))
  const out = []
  for (const e of entries) {
    const u = byKey.get(`${e.project}::${e.file}`)
    assert.ok(u, `清单引用了不存在的单元: ${e.project}::${e.file}`)
    if (e.titleKey === undefined) {
      for (const t of u.tests) out.push(`${e.project}::${e.file}::${t.titleKey}`)
    } else {
      const normalizedKey = e.titleKey.split(' › ').join(' > ')
      assert.ok(
        u.tests.some((t) => t.titleKey === normalizedKey),
        `拆分清单引用了不存在的用例: ${e.project}::${e.file}::${normalizedKey}`,
      )
      out.push(`${e.project}::${e.file}::${normalizedKey}`)
    }
  }
  return out
}

test('CLI 冒烟：main 6 片与 webkit 4 片合并展开后与全量 --list 用例集合零丢失零重复，--shard 越界非零退出', (t) => {
  if (skipIfNoDist(t)) return
  const tmp = makeTmpDir('oas-plan-shards-')
  const realDurations = JSON.parse(readFileSync(DURATIONS, 'utf8'))
  for (const [suite, shardCount] of [
    ['main', 6],
    ['webkit', 4],
  ]) {
    const listJson = collectListJson(suite)
    const detailed = parseListJsonDetailed(listJson)
    const allTestKeys = detailed.flatMap((u) => u.tests.map((t) => `${u.project}::${u.file}::${t.titleKey}`))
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
    let totalTests = 0
    for (const f of files) {
      const entries = parseShardFile(readFileSync(join(outDir, f), 'utf8'))
      assert.ok(entries.length > 0, `${f} 不应为空`)
      for (const k of expandToTestKeys(entries, detailed)) {
        seen.set(k, (seen.get(k) ?? 0) + 1)
        totalTests++
      }
    }
    assert.equal(totalTests, allTestKeys.length, `${suite} 展开用例总数应等于全量用例数`)
    assert.equal(seen.size, allTestKeys.length, `${suite} 展开后不应有重复用例`)
    for (const k of allTestKeys) {
      assert.equal(seen.get(k), 1, `${suite} 缺少或重复用例: ${k}`)
    }

    const summary = JSON.parse(readFileSync(join(outDir, `${suite}-summary.json`), 'utf8'))
    assert.equal(summary.suite, suite)
    assert.equal(summary.shardCount, shardCount)
    assert.equal(summary.totalTests, allTestKeys.length)
    assert.equal(
      summary.shards.reduce((acc, s) => acc + s.tests, 0),
      summary.totalTests,
    )
    assert.equal(
      summary.shards.reduce((acc, s) => acc + s.units, 0),
      summary.totalUnits,
    )
    // N-1：不对全局 historyHitRate 设硬阈值，也不做恒真的范围/自证断言；
    // 1) 逐文件断言「基线已覆盖的每个拆分重文件」（含 webkit table.spec.ts）单条 titleKey 命中率 > 90%，
    //    任一重文件单独改名即直接真红，不依赖聚合阈值；
    // 2) 所有含单条键的基线文件，其基线 key 存活率 > 90%（describe 改名立即真红；收割后新增测试不误伤小文件）
    const weightedUnits = computeUnitWeights(detailed, realDurations)
    const fairShareMs = weightedUnits.reduce((acc, u) => acc + u.weightMs, 0) / shardCount
    const heavyThresholdMs = Math.max(60_000, fairShareMs * 0.35)
    const heavyFiles = new Set(
      weightedUnits.filter((u) => u.weightMs > heavyThresholdMs).map((u) => `${u.project}::${u.file}`),
    )
    const perFile = computePerFileSplitHitRates(weightedUnits, realDurations)
    assert.ok(perFile.length > 0, `${suite} 应有基线已覆盖的单条耗时文件`)
    let checkedHeavy = 0
    for (const f of perFile) {
      const id = `${f.project}::${f.file}`
      if (heavyFiles.has(id)) {
        checkedHeavy++
        assert.ok(
          f.hitRate > 0.9,
          `${suite} 重文件 ${id} 单条命中率 ${(f.hitRate * 100).toFixed(1)}% (${f.hitTests}/${f.totalTests}) 应 > 90%`,
        )
      }
      assert.ok(
        f.baselineSurvivalRate > 0.9,
        `${suite} ${id} 基线单条 key 存活率 ${(f.baselineSurvivalRate * 100).toFixed(1)}% (${f.hitTests}/${f.baselineKeyCount}) 应 > 90%`,
      )
    }
    assert.ok(checkedHeavy >= 1, `${suite} 应至少逐文件核验 1 个基线已覆盖的拆分重文件`)
    if (suite === 'main') {
      assert.ok(summary.splitFiles >= 2, 'main 应拆分 interactive-a11y / a11y 超大文件')
      assert.ok(summary.maxMinRatio <= 1.01, `main maxMinRatio=${summary.maxMinRatio} 应 ≤ 1.01`)
    } else {
      assert.ok(summary.splitFiles >= 1, 'webkit 含 expand>12 标题的 table.spec.ts 应经 › 分隔符解锁拆分')
      assert.ok(summary.maxMinRatio <= 1.05, `webkit maxMinRatio=${summary.maxMinRatio} 应收紧至 ≤ 1.05`)
    }

    // 全部片真实 `--test-list` 干跑：逐片喂回 Playwright --list，核对用例数与去重文件数同 summary 一致
    for (let k = 1; k <= shardCount; k++) {
      const dryRun = spawnSync(
        process.execPath,
        [
          join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js'),
          'test',
          ...SUITES[suite].map((p) => `--project=${p}`),
          `--test-list=${join(outDir, `${suite}-${k}.txt`)}`,
          '--list',
          '--reporter=json',
        ],
        { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      )
      assert.equal(dryRun.status, 0, `${suite}-${k}.txt 真实 --test-list 干跑失败:\n${dryRun.stderr}`)
      const dryUnits = parseListJson(JSON.parse(dryRun.stdout))
      assert.equal(
        dryUnits.reduce((acc, u) => acc + u.testCount, 0),
        summary.shards[k - 1].tests,
        `${suite}-${k} 回喂用例数应与 summary 一致`,
      )
      assert.equal(dryUnits.length, summary.shards[k - 1].projectFiles)
      assert.equal(new Set(dryUnits.map((u) => u.file)).size, summary.shards[k - 1].files)
    }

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
