/**
 * IDE 三件套生成器自测（node --test，零依赖）。
 *
 * CEM 结构不变量（对齐 CEM 2.1 schema 与主流语言服务器消费实证，2026-12 交叉复审）：
 * - modules[].kind 枚举 = 'javascript-module'
 * - attributes[].type / members[].type = { text } 对象或省略（绝不为裸字符串）
 * - events[] 必须带 type: { text: 'CustomEvent' }，manifest detail 进 description
 * - declaration.customElement = true；module.exports 含 custom-element-definition + js 两种
 * - cssVars → declaration.cssProperties（标准字段），不拼 description
 * - 模块粒度 = manifest sourceFile（→dist 路径）分组，path/tag 唯一
 * - fail closed：类找不到 / path·tag 重复 → 抛错（build 失败），不静默跳过
 *
 * fixture = 临时目录手写迷你 manifest + 对应 dist/types 声明文件。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const GENERATOR = path.join(HERE, 'generate.mjs')

/** 迷你 manifest fixture + 对应 dist/types 声明 */
function writeFixture(dir) {
  fs.mkdirSync(path.join(dir, 'docs/api-manifest'), { recursive: true })
  const typesDir = path.join(dir, 'packages/ui/dist/types')
  fs.mkdirSync(path.join(typesDir, 'basic/demo-card'), { recursive: true })
  fs.mkdirSync(path.join(typesDir, 'data/demo-qr'), { recursive: true })
  fs.mkdirSync(path.join(typesDir, 'basic/demo-meter'), { recursive: true })
  fs.mkdirSync(path.join(typesDir, 'basic/demo-group'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'packages/ui/dist/types/index.d.ts'), 'export {}\n')

  const index = ['oas-demo-card', 'oas-demo-qr', 'oas-demo-meter', 'oas-demo-group-item', 'oas-demo-group-separator']
  fs.writeFileSync(path.join(dir, 'docs/api-manifest/index.json'), JSON.stringify(index))

  const write = (tag, manifest) =>
    fs.writeFileSync(path.join(dir, 'docs/api-manifest', `${tag}.json`), JSON.stringify(manifest))

  write('oas-demo-card', {
    className: 'OASDemoCard',
    sourceFile: 'packages/ui/src/basic/demo-card/oas-demo-card.ts',
    attrs: [
      { name: 'type', type: 'DemoType', default: 'default', observed: true },
      { name: 'disabled', type: 'boolean', observed: true },
      { name: 'loading', observed: true },
      { name: 'extra', type: 'string', default: '', observed: true },
    ],
    props: [
      { name: 'value', type: 'string' },
      { name: 'formatter', type: '((v: string) => string) | null' },
    ],
    methods: [{ name: 'focus', signature: 'focus(): void', description: '聚焦' }],
    events: [{ name: 'oas-change', detail: '{ value: string }' }, { name: 'oas-open' }],
    slots: [{ name: '' }, { name: 'header' }],
    parts: [{ name: 'root', visualProps: ['size', 'type'] }, { name: 'label' }],
    cssVars: [
      {
        name: '--oas-demo-card-color',
        default: 'var(--oas-color-text-primary)',
        visibility: 'public',
        derived: true,
        formula: 'var(--oas-color-text-primary)',
        defaultToken: '--oas-color-text-primary',
      },
      { name: '--oas-demo-card-width', default: null, visibility: 'private' },
    ],
    unresolved: ['someBlindSpot'],
  })
  fs.writeFileSync(
    path.join(typesDir, 'basic/demo-card/oas-demo-card.d.ts'),
    'export declare class OASDemoCard extends HTMLElement {}\n',
  )

  // sourceFile 错位（指向不存在的 wrong-dir）→ 自愈到真实定义文件
  write('oas-demo-qr', {
    className: 'OASDemoQR',
    sourceFile: 'packages/ui/src/data/wrong-dir/oas-demo-qr.ts',
    attrs: [{ name: 'value', type: 'string', observed: true }],
    props: [],
    methods: [],
    events: [],
    slots: [],
    cssVars: [],
  })
  fs.writeFileSync(
    path.join(typesDir, 'data/demo-qr/oas-demo-qr.d.ts'),
    'export declare class OASDemoQR extends HTMLElement {}\n',
  )

  // const-only 导出 → 类型引用 InstanceType 形态
  write('oas-demo-meter', {
    className: 'OASDemoMeter',
    sourceFile: 'packages/ui/src/basic/demo-meter/oas-demo-meter.ts',
    attrs: [{ name: 'value', type: 'string', observed: true }],
    props: [],
    methods: [],
    events: [],
    slots: [],
    cssVars: [],
  })
  fs.writeFileSync(
    path.join(typesDir, 'basic/demo-meter/oas-demo-meter.d.ts'),
    'export declare const OASDemoMeter: DemoMeterConstructor;\n',
  )

  // 同 sourceFile 两个 tag（模块合并场景）
  const groupSource = 'packages/ui/src/basic/demo-group/oas-demo-group.ts'
  write('oas-demo-group-item', {
    className: 'OASDemoGroupItem',
    sourceFile: groupSource,
    attrs: [],
    props: [],
    methods: [],
    events: [],
    slots: [{ name: 'icon' }],
    cssVars: [],
  })
  write('oas-demo-group-separator', {
    className: 'OASDemoGroupSeparator',
    sourceFile: groupSource,
    attrs: [{ name: 'orientation', type: 'string', observed: true }],
    props: [],
    methods: [],
    events: [],
    slots: [],
    cssVars: [],
  })
  fs.writeFileSync(
    path.join(typesDir, 'basic/demo-group/oas-demo-group.d.ts'),
    'export declare class OASDemoGroupItem extends HTMLElement {}\nexport declare class OASDemoGroupSeparator extends HTMLElement {}\n',
  )
}

/** 仅 ghost（类不存在）的最小 fixture —— fail-closed 断言用 */
function writeGhostFixture(dir) {
  fs.mkdirSync(path.join(dir, 'docs/api-manifest'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'packages/ui/dist/types'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'packages/ui/dist/types/index.d.ts'), 'export {}\n')
  fs.writeFileSync(path.join(dir, 'docs/api-manifest/index.json'), JSON.stringify(['oas-demo-ghost']))
  fs.writeFileSync(
    path.join(dir, 'docs/api-manifest/oas-demo-ghost.json'),
    JSON.stringify({
      className: 'OASDemoGhost',
      sourceFile: 'packages/ui/src/basic/demo-ghost/oas-demo-ghost.ts',
      attrs: [],
      props: [],
      methods: [],
      events: [],
      slots: [],
      cssVars: [],
    }),
  )
}

function optsOf(dir) {
  return { manifestDir: path.join(dir, 'docs/api-manifest'), distDir: path.join(dir, 'packages/ui/dist') }
}

/** CEM 结构不变量组（对完整 cem 对象逐项断言，任何违反即抛） */
function assertCemInvariants(cem, expectedModuleCount, expectedTagCount) {
  assert.equal(cem.schemaVersion, '2.1.0')
  assert.ok(Array.isArray(cem.modules))
  assert.equal(cem.modules.length, expectedModuleCount, 'module 数守恒（sourceFile 分组）')
  const paths = new Set()
  const tagNames = new Set()
  let tagTotal = 0
  for (const mod of cem.modules) {
    assert.equal(mod.kind, 'javascript-module', `module kind 枚举：${mod.path}`)
    assert.ok(mod.path.startsWith('./dist/'), `module path 包根相对（./dist/...）：${mod.path}`)
    assert.ok(!paths.has(mod.path), `module path 不得重复：${mod.path}`)
    paths.add(mod.path)
    assert.ok(Array.isArray(mod.declarations) && mod.declarations.length >= 1)
    assert.ok(
      Array.isArray(mod.exports) && mod.exports.length >= mod.declarations.length * 2,
      `exports 覆盖：${mod.path}`,
    )
    for (const exp of mod.exports) {
      assert.ok(
        (exp.kind === 'custom-element-definition' || exp.kind === 'js') &&
          typeof exp.name === 'string' &&
          typeof exp.declaration === 'object' &&
          exp.declaration !== null &&
          typeof exp.declaration.name === 'string',
        `exports 条目形态（declaration 须为 { name } Reference 对象）：${JSON.stringify(exp)}`,
      )
    }
    for (const decl of mod.declarations) {
      assert.equal(decl.kind, 'class')
      assert.equal(decl.customElement, true, `declaration.customElement = true：${decl.name}`)
      assert.equal(decl.summary, undefined, '不得有 summary 噪音字段')
      assert.ok(!Object.hasOwn(decl, 'description'), 'cssVars 已改标准 cssProperties，description 不再承载')
      assert.ok(!tagNames.has(decl.tagName), `tagName 不得重复：${decl.tagName}`)
      tagNames.add(decl.tagName)
      tagTotal++
      for (const attr of decl.attributes ?? []) {
        assert.ok(!(typeof attr.type === 'string'), `attr type 不得为裸字符串：${decl.name}.${attr.name}`)
        if (attr.type !== undefined) {
          assert.equal(typeof attr.type.text, 'string', `attr.type = { text }：${decl.name}.${attr.name}`)
        }
      }
      for (const ev of decl.events ?? []) {
        assert.deepEqual(ev.type, { text: 'CustomEvent' }, `event 必须带 CustomEvent 类型：${decl.name}.${ev.name}`)
        assert.equal(typeof ev.description, 'string', `event description（manifest detail）：${decl.name}.${ev.name}`)
      }
      for (const member of decl.members ?? []) {
        assert.ok(member.kind === 'field' || member.kind === 'method')
        if (member.kind === 'field') {
          assert.ok(!(typeof member.type === 'string'), `member type 不得为裸字符串：${decl.name}.${member.name}`)
          if (member.type !== undefined) assert.equal(typeof member.type.text, 'string')
          assert.equal(member.privacy, 'public')
        }
      }
      for (const cp of decl.cssProperties ?? []) {
        assert.ok(cp.name.startsWith('--'), `cssProperties 条目：${cp.name}`)
        if (cp.description !== undefined) assert.equal(typeof cp.description, 'string')
        if (cp.visibility !== undefined) {
          assert.ok(cp.visibility === 'public' || cp.visibility === 'private', `visibility 枚举：${cp.name}`)
        }
        if (cp.derived !== undefined) {
          assert.equal(cp.derived, true, `derived 出现即 true：${cp.name}`)
          assert.equal(typeof cp.formula, 'string', `派生变量必须带 formula：${cp.name}`)
        }
        if (cp.defaultToken !== undefined) {
          assert.ok(cp.defaultToken.startsWith('--oas-'), `defaultToken 形如 --oas-*：${cp.name}`)
        }
      }
      for (const part of decl.parts ?? []) {
        assert.equal(typeof part.name, 'string')
        assert.ok(part.name.length > 0, `part 名非空：${decl.name}`)
        if (part.visualProps !== undefined) {
          assert.ok(
            Array.isArray(part.visualProps) && part.visualProps.length > 0,
            `visualProps 非空数组：${part.name}`,
          )
          assert.ok(
            part.visualProps.every((v) => typeof v === 'string'),
            `visualProps 元素为字符串：${part.name}`,
          )
        }
      }
    }
  }
  assert.equal(tagTotal, expectedTagCount, 'tag 总数守恒（多 tag 模块合并后总量不变）')
  return { paths, tagNames }
}

test('CEM 结构：javascript-module / type 包装 / CustomEvent / customElement / exports / cssProperties', async () => {
  const dir = (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
    writeFixture(d)
    return d
  })()
  try {
    const gen = await import('./generate.mjs')
    const o = optsOf(dir)
    const artifacts = gen.computeArtifacts({ manifestDir: o.manifestDir, distDir: o.distDir })
    const cem = JSON.parse(artifacts['custom-elements.json'])
    // fixture：5 tag 分 4 模块（demo-group 两 tag 合并；demo-ghost 未入 fixture）
    assertCemInvariants(cem, 4, 5)

    const card = cem.modules[0]
    assert.equal(card.path, './dist/basic/demo-card/oas-demo-card.js')
    const decl = card.declarations[0]
    assert.equal(decl.name, 'OASDemoCard')
    assert.equal(decl.tagName, 'oas-demo-card')
    // attributes：type = { text }，default 缺失即省略键，observed 不透传
    assert.deepEqual(decl.attributes, [
      { name: 'type', type: { text: 'DemoType' }, default: 'default' },
      { name: 'disabled', type: { text: 'boolean' } },
      { name: 'loading' },
      { name: 'extra', type: { text: 'string' }, default: '' },
    ])
    // events：CustomEvent 类型 + detail 进 description
    assert.deepEqual(decl.events, [
      { name: 'oas-change', type: { text: 'CustomEvent' }, description: '{ value: string }' },
      { name: 'oas-open', type: { text: 'CustomEvent' }, description: '' },
    ])
    // slots：空名保留 ''（schema 口径），不映射 'default'
    assert.deepEqual(decl.slots, [{ name: '' }, { name: 'header' }])
    // members：field type = { text }；method 无 type
    assert.deepEqual(decl.members, [
      { kind: 'field', name: 'value', type: { text: 'string' }, privacy: 'public' },
      { kind: 'field', name: 'formatter', type: { text: '((v: string) => string) | null' }, privacy: 'public' },
      { kind: 'method', name: 'focus' },
    ])
    // cssProperties：标准字段（name + description 承载默认值）+ 机器可读扩展元数据
    assert.deepEqual(decl.cssProperties, [
      {
        name: '--oas-demo-card-color',
        description: '默认 var(--oas-color-text-primary)',
        visibility: 'public',
        derived: true,
        formula: 'var(--oas-color-text-primary)',
        defaultToken: '--oas-color-text-primary',
      },
      { name: '--oas-demo-card-width', visibility: 'private' },
    ])
    // parts：标准部件条目 + visualProps 扩展字段（无 visualProps 的部件不发射该键）
    assert.deepEqual(decl.parts, [{ name: 'root', visualProps: ['size', 'type'] }, { name: 'label' }])
    // exports：每 declaration 一对（custom-element-definition + js），declaration 为 { name } Reference 对象
    assert.deepEqual(card.exports, [
      { kind: 'custom-element-definition', name: 'oas-demo-card', declaration: { name: 'OASDemoCard' } },
      { kind: 'js', name: 'OASDemoCard', declaration: { name: 'OASDemoCard' } },
    ])

    // 多 tag 模块合并：demo-group 一个 module、两个 declaration、四个 exports
    const group = cem.modules.find((m) => m.path === './dist/basic/demo-group/oas-demo-group.js')
    assert.ok(group, 'demo-group 模块存在')
    assert.deepEqual(
      group.declarations.map((d) => d.tagName),
      ['oas-demo-group-item', 'oas-demo-group-separator'],
    )
    assert.equal(group.exports.length, 4)
    assert.deepEqual(group.exports[2], {
      kind: 'custom-element-definition',
      name: 'oas-demo-group-separator',
      declaration: { name: 'OASDemoGroupSeparator' },
    })

    // sourceFile 错位自愈 + const-only 形态；无 parts/cssVars 的组件不发射对应键（零漂移）
    const qr = cem.modules.find((m) => m.path === './dist/data/demo-qr/oas-demo-qr.js')
    assert.ok(qr, 'demo-qr 模块存在（自愈后路径）')
    assert.ok(!Object.hasOwn(qr.declarations[0], 'parts'), '无 parts 数据时不发射 declaration.parts')
    assert.ok(!Object.hasOwn(qr.declarations[0], 'cssProperties'), '无 cssVars 数据时不发射 cssProperties')
    const meter = cem.modules.find((m) => m.path === './dist/basic/demo-meter/oas-demo-meter.js')
    assert.ok(meter, 'demo-meter 模块存在')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('tag-names.d.ts：map 全量 + class 直引 / const-only InstanceType 形态', async () => {
  const dir = (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
    writeFixture(d)
    return d
  })()
  try {
    const gen = await import('./generate.mjs')
    const o = optsOf(dir)
    const artifacts = gen.computeArtifacts({ manifestDir: o.manifestDir, distDir: o.distDir })
    const dts = artifacts['tag-names.d.ts']
    assert.ok(dts.includes('declare global'))
    assert.ok(dts.includes('interface HTMLElementTagNameMap'))
    assert.ok(dts.includes("'oas-demo-card': import('./basic/demo-card/oas-demo-card.js').OASDemoCard"))
    assert.ok(dts.includes("'oas-demo-qr': import('./data/demo-qr/oas-demo-qr.js').OASDemoQR"))
    assert.ok(
      dts.includes(
        "'oas-demo-meter': InstanceType<typeof import('./basic/demo-meter/oas-demo-meter.js').OASDemoMeter>",
      ),
    )
    assert.ok(dts.includes("'oas-demo-group-item': import('./basic/demo-group/oas-demo-group.js').OASDemoGroupItem"))
    assert.ok(
      dts.includes("'oas-demo-group-separator': import('./basic/demo-group/oas-demo-group.js').OASDemoGroupSeparator"),
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('generateArtifacts：清单落包根 + tag-names 落 dist/types，重复运行字节级幂等', async () => {
  const dir = (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
    writeFixture(d)
    return d
  })()
  try {
    const gen = await import('./generate.mjs')
    const o = optsOf(dir)
    gen.generateArtifacts(o)
    const cemPath = path.join(dir, 'packages/ui/custom-elements.json')
    // tag-names 落 dist/types（与生成内容的相对导入基准目录一致），包根不得残留
    const tagNamesPath = path.join(dir, 'packages/ui/dist/types/tag-names.d.ts')
    const cem1 = fs.readFileSync(cemPath, 'utf8')
    const tags1 = fs.readFileSync(tagNamesPath, 'utf8')
    gen.generateArtifacts(o)
    assert.equal(fs.readFileSync(cemPath, 'utf8'), cem1, 'custom-elements.json 幂等')
    assert.equal(fs.readFileSync(tagNamesPath, 'utf8'), tags1, 'tag-names.d.ts 幂等')
    assert.equal(fs.existsSync(path.join(dir, 'packages/ui/tag-names.d.ts')), false, '包根不得生成 tag-names.d.ts')
    assert.deepEqual(gen.checkArtifacts(o).drift, [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('导入说明符守卫：生成内容从产物目录全部可解析；缺文件 → 缺失清单非空（负向）', async () => {
  const dir = (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
    writeFixture(d)
    return d
  })()
  try {
    const gen = await import('./generate.mjs')
    const o = optsOf(dir)
    const typesDir = path.join(dir, 'packages/ui/dist/types')
    const artifacts = gen.computeArtifacts({ manifestDir: o.manifestDir, distDir: o.distDir })
    const dts = artifacts['tag-names.d.ts']
    // 正向：fixture 生成的全部 import('./x/y.js') 从 dist/types 解析到真实 .d.ts
    assert.deepEqual(gen.unresolvedImportSpecifiers(dts, typesDir), [], '生成内容的导入必须全部可解析')
    // 负向：构造指向缺失文件的说明符 → 列出缺失项（不抛错，交由调用方判失败）
    const missing = gen.unresolvedImportSpecifiers("'oas-ghost': import('./nope/ghost.js').OASGhost", typesDir)
    assert.deepEqual(missing, ['./nope/ghost.js'])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('包根残留守卫：历史落点 tag-names.d.ts 存在 → checkArtifacts 失败并提示删除', async () => {
  const dir = (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
    writeFixture(d)
    return d
  })()
  try {
    const gen = await import('./generate.mjs')
    const o = optsOf(dir)
    gen.generateArtifacts(o)
    assert.equal(gen.checkArtifacts(o).ok, true)
    // 构造历史落点残留（旧版产物路径）→ --check 必须红
    fs.writeFileSync(path.join(dir, 'packages/ui/tag-names.d.ts'), '/** stale */\n')
    const { ok, drift } = gen.checkArtifacts(o)
    assert.equal(ok, false)
    assert.ok(
      drift.some((d) => d.includes('包根残留 tag-names.d.ts')),
      `drift 须含包根残留提示：${drift.join(' | ')}`,
    )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('fail closed：类找不到 → 抛错（不产出残缺产物）', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
  try {
    writeGhostFixture(dir)
    const gen = await import('./generate.mjs')
    const o = optsOf(dir)
    assert.throws(
      () => gen.computeArtifacts({ manifestDir: o.manifestDir, distDir: o.distDir }),
      /OASDemoGhost/,
      '缺类必须抛错（fail closed），错误信息含类名',
    )
    assert.throws(() => gen.generateArtifacts(o), /OASDemoGhost/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('守卫：tagName 重复 → 抛错；module path 重复不可达（同 sourceFile 必合并）', async () => {
  const gen = await import('./generate.mjs')
  // index 里同一 tag 出现两次 → 分组后同 module 两 declaration，tagName 重复 → 抛错
  const dupTagIndex = ['oas-dup', 'oas-dup']
  const load = (tag) => ({
    className: 'OASDup',
    sourceFile: 'packages/ui/src/x/oas-dup.ts',
    attrs: [],
    props: [],
    methods: [],
    events: [],
    slots: [],
    cssVars: [],
  })
  assert.throws(
    () => gen.buildCem(dupTagIndex, load, null),
    /重复/,
    'tagName 重复守卫（允许无 dist 的纯构建模式时守卫仍生效）',
  )
})

test('--check 真实 CLI：一致 exit 0，篡改（包根 CEM / dist/types tag-names）exit 1，包根残留 exit 1', async () => {
  const dir = (() => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'oas-ide-gen-'))
    writeFixture(d)
    return d
  })()
  try {
    const opts = [
      '--manifest-dir',
      path.join(dir, 'docs/api-manifest'),
      '--dist-dir',
      path.join(dir, 'packages/ui/dist'),
    ]
    runCli(['node', GENERATOR, ...opts], 0)
    fs.writeFileSync(path.join(dir, 'packages/ui/custom-elements.json'), '{"schemaVersion":"2.1.0","modules":[]}')
    runCli(['node', GENERATOR, ...opts, '--check'], 1)
    runCli(['node', GENERATOR, ...opts], 0)
    const tagNamesPath = path.join(dir, 'packages/ui/dist/types/tag-names.d.ts')
    fs.appendFileSync(tagNamesPath, '\n// drift\n')
    runCli(['node', GENERATOR, ...opts, '--check'], 1)
    runCli(['node', GENERATOR, ...opts], 0)
    // 包根历史落点残留 → --check 红并提示删除；删除后恢复绿
    fs.writeFileSync(path.join(dir, 'packages/ui/tag-names.d.ts'), '/** stale */\n')
    runCli(['node', GENERATOR, ...opts, '--check'], 1)
    fs.rmSync(path.join(dir, 'packages/ui/tag-names.d.ts'))
    runCli(['node', GENERATOR, ...opts, '--check'], 0)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('parseArgs：--manifest-dir/--dist-dir 缺值时明确报错而非 TypeError；未知参数 fail fast', async () => {
  const gen = await import('./generate.mjs')
  assert.throws(() => gen.parseArgs(['--manifest-dir']), /--manifest-dir/)
  assert.throws(() => gen.parseArgs(['--dist-dir']), /--dist-dir/)
  assert.throws(() => gen.parseArgs(['--chek']), /未知参数/, '拼写错参数必须报错而非静默忽略')
  assert.equal(gen.parseArgs(['--check']).check, true)
})

function runCli(argv, expectedCode) {
  let code = 0
  let stderr = ''
  try {
    execFileSync(argv[0], argv.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (err) {
    code = err.status ?? 1
    stderr = String(err.stderr ?? '')
  }
  assert.equal(code, expectedCode, `CLI exit ${code}（期望 ${expectedCode}）stderr=${stderr.slice(0, 400)}`)
}
