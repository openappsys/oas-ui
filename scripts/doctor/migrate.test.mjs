/**
 * scripts/doctor/migrate.mjs 自测（node:test + 临时目录 fixture）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildProbes } from './migrate.mjs'

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'migrate.mjs')

/** 创建临时 fixture 目录并在测试结束时清理 */
function withFixture(files, fn) {
  const root = mkdtempSync(join(tmpdir(), 'oas-migrate-'))
  try {
    for (const [rel, content] of Object.entries(files)) {
      const abs = join(root, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, content)
    }
    return fn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function run(target, extra = []) {
  const res = spawnSync(process.execPath, [SCRIPT, target, ...extra], { encoding: 'utf8' })
  let json = null
  if (extra.includes('--json')) {
    try {
      json = JSON.parse(res.stdout)
    } catch {
      json = null
    }
  }
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, json }
}

test('dry-run 只读零写入，命中带位置/条目/状态/removeIn/建议/分类', () => {
  const html = [
    '<div>',
    '  <oas-input prefix="￥"></oas-input>',
    '  <oas-modal @oas-opened="onOpen"></oas-modal>',
    '</div>',
  ].join('\n')
  const ts = "const modal = document.querySelector('oas-modal')\nmodal?.addEventListener('oas-closed', handler)\n"
  withFixture({ 'index.html': html, 'src/app.ts': ts }, (root) => {
    const { status, json } = run(root, ['--json'])
    assert.equal(status, 0)
    assert.ok(json)
    assert.equal(json.ok, true)
    assert.equal(json.apply, false)
    // 只读：目标文件内容保持不变
    assert.equal(readFileSync(join(root, 'index.html'), 'utf8'), html)
    assert.equal(readFileSync(join(root, 'src/app.ts'), 'utf8'), ts)
    assert.equal(json.summary.total, 3)
    assert.deepEqual(
      {
        autoFixable: json.summary.autoFixable,
        manual: json.summary.manual,
        removed: json.summary.removed,
      },
      { autoFixable: 3, manual: 0, removed: 0 },
    )

    const attr = json.findings.find((f) => f.legacy === 'prefix')
    assert.ok(attr)
    assert.equal(attr.file, 'index.html')
    assert.equal(attr.line, 2)
    assert.ok(attr.column >= 1)
    assert.deepEqual(attr.entryIds, ['DEP-ATTR-0001'])
    assert.deepEqual(attr.tags, ['oas-input'])
    assert.equal(attr.surface, 'attribute')
    assert.equal(attr.canonical, 'prefix-text')
    assert.equal(attr.state, 'silent-compat')
    assert.deepEqual(attr.states, ['silent-compat'])
    assert.equal(attr.removeIn, null)
    assert.equal(attr.kind, 'auto-fixable')
    assert.match(attr.suggestion, /prefix-text/)

    const opened = json.findings.find((f) => f.legacy === 'oas-opened')
    assert.ok(opened)
    assert.equal(opened.file, 'index.html')
    assert.equal(opened.line, 3)
    assert.equal(opened.surface, 'event')
    assert.equal(opened.canonical, 'oas-after-open')
    assert.equal(opened.state, 'announced')
    assert.deepEqual([...opened.entryIds].sort(), ['DEP-EVENT-0002', 'DEP-EVENT-0004'])
    assert.equal(opened.kind, 'auto-fixable')

    const closed = json.findings.find((f) => f.legacy === 'oas-closed')
    assert.ok(closed)
    assert.equal(closed.file, 'src/app.ts')
    assert.equal(closed.line, 2)
    assert.equal(closed.canonical, 'oas-after-close')
    assert.deepEqual([...closed.entryIds].sort(), ['DEP-EVENT-0001', 'DEP-EVENT-0003'])

    for (const f of json.findings) {
      assert.equal(typeof f.file, 'string')
      assert.equal(typeof f.line, 'number')
      assert.equal(typeof f.column, 'number')
      assert.ok(Array.isArray(f.entryIds) && f.entryIds.length > 0)
      assert.ok(Array.isArray(f.tags))
      assert.ok(['auto-fixable', 'manual'].includes(f.kind))
      assert.equal(typeof f.suggestion, 'string')
      assert.ok(f.suggestion.length > 0)
      assert.equal(typeof f.reason, 'string')
      assert.ok(f.reason.length > 0)
    }
  })
})

test('四态与分类：removed/manual 命中退出码 1，且不误伤相似 token', () => {
  const html = [
    '<oas-input prefix="x"></oas-input>',
    '<oas-popover arrow-point-at-center></oas-popover>',
    '<style>:root { --oas-glass-refraction: 0.5; --oas-glass-refraction-strength: 0.7; }</style>',
  ].join('\n')
  const ts = [
    "import '@oas-ui/ui/data/table/core'",
    "import { iconRegistry, iconNames } from '@oas-ui/icons'",
    'const table = getTable()',
    "export default table.exportFileName('x')",
  ].join('\n')
  withFixture({ 'page.html': html, 'src/main.ts': ts }, (root) => {
    const { status, json } = run(root, ['--json'])
    assert.equal(status, 1)
    assert.equal(json.ok, false)

    const prefix = json.findings.find((f) => f.legacy === 'prefix' && f.surface === 'attribute')
    assert.ok(prefix)
    assert.equal(prefix.kind, 'auto-fixable')
    assert.equal(prefix.state, 'silent-compat')

    const popover = json.findings.find((f) => f.legacy === 'arrow-point-at-center')
    assert.ok(popover)
    assert.equal(popover.kind, 'manual')
    assert.equal(popover.state, 'removed')
    assert.ok(popover.states.includes('removed'))
    assert.equal(popover.canonical, null)
    assert.deepEqual(popover.entryIds, ['DEP-REMOVED-0001'])

    const cssVar = json.findings.filter((f) => f.legacy === '--oas-glass-refraction')
    assert.equal(cssVar.length, 1, '--oas-glass-refraction-strength 不得误报')
    assert.equal(cssVar[0].kind, 'manual')
    assert.equal(cssVar[0].state, 'removed')
    assert.deepEqual(cssVar[0].entryIds, ['DEP-REMOVED-0004'])

    const pkgPath = json.findings.find((f) => f.legacy === '@oas-ui/ui/data/table/core')
    assert.ok(pkgPath)
    assert.equal(pkgPath.kind, 'manual')
    assert.equal(pkgPath.state, 'removed')
    assert.equal(pkgPath.removeIn, '2.6.5')
    assert.deepEqual(pkgPath.entryIds, ['DEP-EXPORT-0001'])

    const method = json.findings.find((f) => f.legacy === 'exportFileName')
    assert.ok(method)
    assert.equal(method.kind, 'manual')
    assert.equal(method.surface, 'method')
    assert.deepEqual(method.entryIds, ['DEP-REMOVED-0002'])

    const icons = json.findings.filter((f) => f.entryIds.includes('DEP-REMOVED-0003'))
    assert.equal(icons.length, 2, 'iconRegistry 与 iconNames 各命中一处')
    assert.equal(new Set(icons.map((f) => f.legacy)).size, 1)
    assert.equal(icons[0].legacy, 'iconRegistry / iconNames (root entry)')
    assert.equal(icons[0].line, 2)
    assert.equal(new Set(icons.map((f) => f.column)).size, 2, '两处命中位置不同')
    assert.ok(icons.every((f) => f.kind === 'manual' && f.state === 'removed'))

    assert.equal(json.summary.autoFixable, 1)
    assert.equal(json.summary.manual, 6)
    assert.equal(json.summary.removed, 6)
  })
})

test('buildProbes：warned 态、事件歧义映射与 removed/非 API 面分类', () => {
  const entry = (overrides) => ({
    id: 'DEP-T-0000',
    tag: 'oas-input',
    surface: 'attribute',
    legacy: 'legacy',
    canonical: null,
    kind: 'alias',
    state: 'silent-compat',
    removeIn: null,
    warning: 'none',
    migration: 'legacy -> canonical',
    ...overrides,
  })
  const probes = buildProbes([
    entry({ id: 'DEP-T-0001', legacy: 'prefix', canonical: 'prefix-text', state: 'warned' }),
    entry({
      id: 'DEP-T-0002',
      tag: 'oas-modal',
      surface: 'event',
      legacy: 'oas-closed',
      canonical: 'oas-after-close',
      state: 'warned',
      migration: 'listen for oas-after-close',
    }),
    entry({
      id: 'DEP-T-0003',
      tag: 'oas-drawer',
      surface: 'event',
      legacy: 'oas-closed',
      canonical: 'oas-after-close',
      state: 'warned',
      migration: 'listen for oas-after-close',
    }),
    entry({
      id: 'DEP-T-0004',
      tag: 'oas-modal',
      surface: 'event',
      legacy: 'oas-opened',
      canonical: 'oas-after-open',
      state: 'announced',
      migration: 'listen for oas-after-open',
    }),
    entry({
      id: 'DEP-T-0005',
      tag: 'oas-drawer',
      surface: 'event',
      legacy: 'oas-opened',
      canonical: 'oas-drawer-opened',
      state: 'announced',
      migration: 'listen for oas-drawer-opened',
    }),
    entry({
      id: 'DEP-T-0006',
      tag: 'oas-popover',
      legacy: 'arrow-point-at-center',
      canonical: null,
      kind: 'removed',
      state: 'removed',
    }),
    entry({
      id: 'DEP-T-0007',
      tag: '@oas-ui/ui',
      surface: 'package-export',
      legacy: '@oas-ui/ui/data/table/core',
      canonical: '@oas-ui/ui/data/table',
      state: 'removed',
    }),
  ])

  const prefix = probes.find((p) => p.legacy === 'prefix')
  assert.ok(prefix)
  assert.equal(prefix.state, 'warned')
  assert.equal(prefix.kind, 'auto-fixable')

  const closed = probes.find((p) => p.legacy === 'oas-closed')
  assert.ok(closed)
  assert.equal(closed.state, 'warned')
  assert.equal(closed.kind, 'auto-fixable')
  assert.deepEqual([...closed.entryIds].sort(), ['DEP-T-0002', 'DEP-T-0003'])

  const opened = probes.find((p) => p.legacy === 'oas-opened')
  assert.ok(opened)
  assert.equal(opened.kind, 'manual', '同一旧事件名映射到不同规范名时不得自动修复')
  assert.equal(opened.canonical, null)

  assert.equal(probes.find((p) => p.legacy === 'arrow-point-at-center').kind, 'manual')
  assert.equal(probes.find((p) => p.legacy === '@oas-ui/ui/data/table/core').kind, 'manual')
  assert.deepEqual(new Set(probes.flatMap((p) => p.states)), new Set(['warned', 'announced', 'removed']))
})

test('--apply 仅改 auto-fixable（保留引号与绑定前缀），manual 不动，二次运行幂等', () => {
  const vue = [
    '<template>',
    '  <oas-input prefix="￥" suffix="元"></oas-input>',
    '  <oas-mentions prefix="@"></oas-mentions>',
    '  <oas-input :prefix="p" prefix-text="keep"></oas-input>',
    '  <oas-input v-bind:prefix.camel="vp"></oas-input>',
    '  <oas-modal v-on:oas-opened.stop="f" @oas-closed="g"></oas-modal>',
    '  <oas-popover arrow-point-at-center></oas-popover>',
    '</template>',
  ].join('\n')
  const ts = [
    "const modal = document.querySelector('oas-modal')",
    "modal?.addEventListener('oas-opened', onOpen)",
    'modal?.addEventListener("oas-closed", onClose)',
  ].join('\n')
  withFixture({ 'src/App.vue': vue, 'src/app.ts': ts }, (root) => {
    const first = run(root, ['--apply', '--json'])
    assert.equal(first.status, 1, '仍有 removed manual 残留')
    const json = first.json
    assert.equal(json.apply, true)
    assert.equal(json.applied, 9)
    assert.equal(json.changes.length, 9)
    assert.equal(json.manualRemaining.length, 1)
    assert.equal(json.manualRemaining[0].legacy, 'arrow-point-at-center')
    assert.equal(json.findings.length, 1)
    for (const c of json.changes) {
      assert.equal(typeof c.file, 'string')
      assert.equal(typeof c.line, 'number')
      assert.equal(typeof c.legacy, 'string')
      assert.equal(typeof c.canonical, 'string')
      assert.ok(Array.isArray(c.entryIds) && c.entryIds.length > 0)
    }

    const vueAfter = readFileSync(join(root, 'src/App.vue'), 'utf8')
    assert.equal(
      vueAfter,
      [
        '<template>',
        '  <oas-input prefix-text="￥" suffix-text="元"></oas-input>',
        '  <oas-mentions trigger="@"></oas-mentions>',
        '  <oas-input :prefix-text="p" prefix-text="keep"></oas-input>',
        '  <oas-input v-bind:prefix-text.camel="vp"></oas-input>',
        '  <oas-modal v-on:oas-after-open.stop="f" @oas-after-close="g"></oas-modal>',
        '  <oas-popover arrow-point-at-center></oas-popover>',
        '</template>',
      ].join('\n'),
    )
    const tsAfter = readFileSync(join(root, 'src/app.ts'), 'utf8')
    assert.equal(
      tsAfter,
      [
        "const modal = document.querySelector('oas-modal')",
        "modal?.addEventListener('oas-after-open', onOpen)",
        'modal?.addEventListener("oas-after-close", onClose)',
      ].join('\n'),
    )

    const second = run(root, ['--apply', '--json'])
    assert.equal(second.status, 1)
    assert.equal(second.json.applied, 0)
    assert.deepEqual(second.json.changes, [])
    assert.equal(second.json.manualRemaining.length, 1)
    assert.equal(readFileSync(join(root, 'src/App.vue'), 'utf8'), vueAfter)
    assert.equal(readFileSync(join(root, 'src/app.ts'), 'utf8'), tsAfter)
  })
})

test('--apply 后无 removed 残留退出 0，重复运行幂等且 dry-run 归零', () => {
  const html = '<oas-input prefix="A"></oas-input>\n<oas-modal @oas-opened="f"></oas-modal>\n'
  withFixture({ 'index.html': html }, (root) => {
    const first = run(root, ['--apply', '--json'])
    assert.equal(first.status, 0)
    assert.equal(first.json.ok, true)
    assert.equal(first.json.applied, 2)
    assert.deepEqual(first.json.manualRemaining, [])
    assert.equal(
      readFileSync(join(root, 'index.html'), 'utf8'),
      '<oas-input prefix-text="A"></oas-input>\n<oas-modal @oas-after-open="f"></oas-modal>\n',
    )

    const again = run(root, ['--apply', '--json'])
    assert.equal(again.status, 0)
    assert.equal(again.json.applied, 0)
    assert.deepEqual(again.json.changes, [])
    assert.equal(again.json.findings.length, 0)

    const dry = run(root, ['--json'])
    assert.equal(dry.status, 0)
    assert.equal(dry.json.findings.length, 0)
  })
})

test('JSX/TSX：React 19 全小写事件属性与 JSX 属性替换', () => {
  const tsx = [
    'export function Demo() {',
    '  return (',
    '    <oas-modal onoas-opened={onOpen} onoas-closed={onClose}>',
    '      <oas-input prefix="￥" />',
    '    </oas-modal>',
    '  )',
    '}',
  ].join('\n')
  withFixture({ 'src/Demo.tsx': tsx }, (root) => {
    const res = run(root, ['--apply', '--json'])
    assert.equal(res.status, 0)
    assert.equal(res.json.applied, 3)
    assert.equal(
      readFileSync(join(root, 'src/Demo.tsx'), 'utf8'),
      [
        'export function Demo() {',
        '  return (',
        '    <oas-modal onoas-after-open={onOpen} onoas-after-close={onClose}>',
        '      <oas-input prefix-text="￥" />',
        '    </oas-modal>',
        '  )',
        '}',
      ].join('\n'),
    )
    const again = run(root, ['--apply', '--json'])
    assert.equal(again.status, 0)
    assert.equal(again.json.applied, 0)
  })
})

test('--apply 不触碰仅含 manual 命中的文件', () => {
  const ts = "const name = 'x'\nconst v = '--oas-glass-refraction'\n"
  withFixture({ 'core.ts': ts }, (root) => {
    const res = run(root, ['--apply', '--json'])
    assert.equal(res.status, 1)
    assert.equal(res.json.applied, 0)
    assert.deepEqual(res.json.changes, [])
    assert.equal(res.json.manualRemaining.length, 1)
    assert.equal(readFileSync(join(root, 'core.ts'), 'utf8'), ts)
  })
})

test('词边界防误伤：不误改相似标识符、注释与不完整词', () => {
  const html = [
    '<!-- <oas-input prefix="注释"> oas-opened -->',
    '<oas-input prefix-text="A" data-prefix="B"></oas-input>',
    '<div prefix="x"></div>',
    '<oas-input-x prefix="y"></oas-input-x>',
    '<oas-modal @oas-opened-x="nope" @oas-opened="hit"></oas-modal>',
  ].join('\n')
  const ts = [
    "const label = 'oas-opened-x'",
    "const message = 'oas-opened is deprecated'",
    "// el.addEventListener('oas-opened', stale)",
    '/* oas-opened */',
    'const oasOpenedCount = 1',
    'const evt = `oas-opened`',
    "el.addEventListener('oas-opened', handler)",
  ].join('\n')
  withFixture({ 'boundary.html': html, 'boundary.ts': ts }, (root) => {
    const dry = run(root, ['--json'])
    assert.equal(dry.status, 0)
    assert.equal(dry.json.findings.length, 3)
    assert.deepEqual(
      dry.json.findings.map((f) => `${f.file}:${f.line}`).sort(),
      ['boundary.html:5', 'boundary.ts:6', 'boundary.ts:7'].sort(),
    )

    const applied = run(root, ['--apply', '--json'])
    assert.equal(applied.status, 0)
    assert.equal(applied.json.applied, 3)

    const htmlAfter = readFileSync(join(root, 'boundary.html'), 'utf8')
    assert.ok(htmlAfter.includes('<!-- <oas-input prefix="注释"> oas-opened -->'))
    assert.ok(htmlAfter.includes('prefix-text="A"'))
    assert.ok(htmlAfter.includes('data-prefix="B"'))
    assert.ok(htmlAfter.includes('<div prefix="x"></div>'))
    assert.ok(htmlAfter.includes('<oas-input-x prefix="y"></oas-input-x>'))
    assert.ok(htmlAfter.includes('@oas-opened-x="nope"'))
    assert.ok(htmlAfter.includes('@oas-after-open="hit"'))

    const tsAfter = readFileSync(join(root, 'boundary.ts'), 'utf8')
    assert.ok(tsAfter.includes("const label = 'oas-opened-x'"))
    assert.ok(tsAfter.includes("const message = 'oas-opened is deprecated'"))
    assert.ok(tsAfter.includes("// el.addEventListener('oas-opened', stale)"))
    assert.ok(tsAfter.includes('/* oas-opened */'))
    assert.ok(tsAfter.includes('const oasOpenedCount = 1'))
    assert.ok(tsAfter.includes('const evt = `oas-after-open`'))
    assert.ok(tsAfter.includes("el.addEventListener('oas-after-open', handler)"))
  })
})

test('人读输出含文件:行号、状态、removeIn、迁移建议与分类', () => {
  withFixture(
    { 'index.html': '<oas-input prefix="x"></oas-input>\n<oas-popover arrow-point-at-center></oas-popover>' },
    (root) => {
      const res = run(root)
      assert.equal(res.status, 1)
      assert.match(res.stdout, /index\.html/)
      assert.match(res.stdout, /1:\d+/)
      assert.match(res.stdout, /2:\d+/)
      assert.match(res.stdout, /silent-compat/)
      assert.match(res.stdout, /removed/)
      assert.match(res.stdout, /removeIn 未定/)
      assert.match(res.stdout, /auto-fixable/)
      assert.match(res.stdout, /manual/)
      assert.match(res.stdout, /建议：/)
    },
  )
})

test('--json 结构合法且 summary 计数自洽', () => {
  withFixture({ 'a.html': '<oas-input prefix="x"></oas-input>' }, (root) => {
    const { status, stdout } = run(root, ['--json'])
    assert.equal(status, 0)
    const parsed = JSON.parse(stdout)
    assert.deepEqual(
      Object.keys(parsed).sort(),
      ['applied', 'apply', 'changes', 'findings', 'manualRemaining', 'ok', 'summary', 'target'].sort(),
    )
    assert.equal(typeof parsed.ok, 'boolean')
    assert.equal(typeof parsed.apply, 'boolean')
    assert.equal(typeof parsed.target, 'string')
    assert.equal(typeof parsed.applied, 'number')
    assert.ok(Array.isArray(parsed.findings))
    assert.ok(Array.isArray(parsed.changes))
    assert.ok(Array.isArray(parsed.manualRemaining))
    assert.deepEqual(Object.keys(parsed.summary).sort(), ['autoFixable', 'manual', 'removed', 'total'])
    assert.equal(parsed.summary.total, parsed.findings.length)
    assert.equal(parsed.summary.total, 1)

    // 单文件目标同样可用，file 为相对目标目录的文件名
    const single = run(join(root, 'a.html'), ['--json'])
    assert.equal(single.status, 0)
    assert.equal(single.json.findings.length, 1)
    assert.equal(single.json.findings[0].file, 'a.html')
  })
})

test('CLI 参数与目标错误退出码 2；--help 说明退出码语义', () => {
  const noArgs = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' })
  assert.equal(noArgs.status, 2)
  const badFlag = spawnSync(process.execPath, [SCRIPT, '.', '--bogus'], { encoding: 'utf8' })
  assert.equal(badFlag.status, 2)
  const missing = run(join(tmpdir(), '__oas_migrate_missing_dir__'), ['--json'])
  assert.equal(missing.status, 2)
  const help = spawnSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' })
  assert.equal(help.status, 0)
  assert.match(help.stdout, /--apply/)
  assert.match(help.stdout, /退出码/)
  assert.match(help.stdout, /auto-fixable/)
  assert.match(help.stdout, /manual/)
})
