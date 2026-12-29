/**
 * API 生成器扩展字段（antiPatterns / accessibilityMatrix）自测（node:test，无第三方依赖）。
 *
 * 覆盖：
 * - 无新字段的组件输出零变化（不出现新小节）；
 * - 中英双语渲染（新小节标题 / 表头 / 豁免态措辞）；
 * - 豁免态渲染（不编造比值，标注「豁免」）与表格竖线转义；
 * - 重复生成幂等（旧生成小节被精确替换，不重复追加、不影响手写小节）；
 * - 数据变更后重生成产生差异（--check 漂移判定基础）与 CLI --check 漂移退出码。
 *
 * 运行：`node --test scripts/api-docs/gen.test.mjs`（或 `pnpm api:test`）。
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(SCRIPT_DIR, '..', '..')

const { buildTagSection, formatState, renderAccessibilityMatrix, renderAntiPatterns, rewriteSection, tagRows } =
  await import('./gen.mjs')
const { publishedCssVarsFromMarkdown, scanSlotAttrRefs, scanTemplateSlotRefs, scanMarkerSlots } = await import(
  './scan.mjs'
)

/** 最小 tagRows 结果 fixture（attrs/events/slots/cssVars 与新增字段） */
function fixture(extra = {}) {
  return {
    attrs: [{ name: 'tone', desc: '语气', type: "'primary' | 'plain'", default: "'primary'" }],
    props: [],
    methods: [],
    events: [{ name: 'oas-act', desc: '触发' }],
    slots: [],
    cssVars: [],
    antiPatterns: [],
    accessibilityMatrix: [],
    ...extra,
  }
}

const ATTR_TABLE = [
  '| 属性 | 说明 | 类型 | 默认值 |',
  '| --- | --- | --- | --- |',
  "| `tone` | 语气 | `'primary' \\| 'plain'` | `'primary'` |",
].join('\n')

test('无新字段组件：buildTagSection 输出零变化（无新小节）', () => {
  const section = buildTagSection('oas-demo', fixture(), 'zh')
  assert.equal(
    section,
    `### oas-demo\n\n#### 属性\n\n${ATTR_TABLE}\n\n#### 事件\n\n| 事件 | 说明 |\n| --- | --- |\n| \`oas-act\` | 触发 |`,
  )
  assert.ok(!section.includes('反例与边界'))
  assert.ok(!section.includes('无障碍状态与对比度'))
})

test('中英双语渲染：反例列表 + 无障碍矩阵表头与状态', () => {
  const g = fixture({
    antiPatterns: ['同屏多个主按钮导致层级失焦；正确做法是保留单一主操作'],
    accessibilityMatrix: [
      {
        target: '文字',
        criterion: 'WCAG 2.1 1.4.3',
        ratio: '4.5:1',
        states: ['Rest', 'Hover'],
      },
    ],
  })
  const zh = buildTagSection('oas-demo', g, 'zh')
  assert.ok(zh.includes('#### 反例与边界'))
  assert.ok(zh.includes('- 同屏多个主按钮导致层级失焦；正确做法是保留单一主操作'))
  assert.ok(zh.includes('#### 无障碍状态与对比度'))
  assert.ok(zh.includes('| 目标 | 准则 | 要求 | 覆盖状态 |'))
  assert.ok(zh.includes('| 文字 | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover |'))

  const en = buildTagSection('oas-demo', g, 'en')
  assert.ok(en.includes('#### Anti-patterns & boundaries'))
  assert.ok(en.includes('- 同屏多个主按钮导致层级失焦；正确做法是保留单一主操作'))
  assert.ok(en.includes('#### Accessibility states & contrast'))
  assert.ok(en.includes('| Target | Criterion | Requirement | States |'))
  assert.ok(en.includes('| 文字 | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover |'))
})

test('豁免态渲染：标注「豁免」、缺省比值渲染为 —', () => {
  assert.equal(formatState('Rest', 'zh'), 'Rest')
  assert.equal(formatState({ name: 'Disabled', exempt: true }, 'zh'), 'Disabled（豁免）')
  assert.equal(formatState({ name: 'Disabled', exempt: true }, 'en'), 'Disabled (exempt)')

  const rows = [
    {
      target: '实底按钮文字',
      criterion: 'WCAG 2.1 1.4.3',
      ratio: '4.5:1',
      states: ['Rest', { name: 'Disabled', exempt: true }],
    },
    {
      target: '键盘焦点圈禁',
      criterion: 'WCAG 2.1 2.4.3',
      ratio: null,
      states: ['Focus-visible'],
    },
  ]
  const zh = renderAccessibilityMatrix(rows, 'zh')
  assert.ok(zh.includes('Rest / Disabled（豁免）'))
  assert.ok(zh.includes('| 键盘焦点圈禁 | WCAG 2.1 2.4.3 | — | Focus-visible |'))
  const en = renderAccessibilityMatrix(rows, 'en')
  assert.ok(en.includes('Rest / Disabled (exempt)'))
  assert.ok(en.includes('| 键盘焦点圈禁 | WCAG 2.1 2.4.3 | — | Focus-visible |'))
  assert.ok(renderAntiPatterns(['a|b']).includes('- a\\|b'), '列表项竖线同样转义，避免落进表格语境破表')
})

test('表格竖线转义：target / states 中的 | 不破坏表格列数', () => {
  const rows = [
    {
      target: 'A|B',
      criterion: 'WCAG 2.1 1.4.3',
      ratio: '4.5:1',
      states: ['Rest|Hover'],
    },
  ]
  const table = renderAccessibilityMatrix(rows, 'zh')
  for (const line of table.split('\n')) {
    // 四列表格：首尾空段 + 4 个单元格 = 6
    assert.equal(line.split(/(?<!\\)\|/).length, 6, `列数异常：${line}`)
  }
  assert.ok(table.includes('A\\|B'))
  assert.ok(table.includes('Rest\\|Hover'))
})

test('重复生成幂等：旧生成小节被替换，不重复追加、不影响手写小节', () => {
  const g = fixture({
    antiPatterns: ['旧反例'],
    accessibilityMatrix: [{ target: '文字', criterion: 'WCAG 2.1 1.4.3', ratio: '4.5:1', states: ['Rest'] }],
  })
  const generated = buildTagSection('oas-demo', g, 'zh')
  const sectionLines = [
    '### oas-demo',
    '',
    '#### 属性',
    '',
    ATTR_TABLE,
    '',
    '#### 事件',
    '',
    '| 事件 | 说明 |',
    '| --- | --- |',
    '| `oas-act` | 触发 |',
    '',
    '#### 反例与边界',
    '',
    '- 旧反例',
    '',
    '#### 无障碍状态与对比度',
    '',
    '| 目标 | 准则 | 要求 | 覆盖状态 |',
    '| --- | --- | --- | --- |',
    '| 文字 | WCAG 2.1 1.4.3 | 4.5:1 | Rest |',
    '',
    '#### 手写小节',
    '',
    '手写段落保留',
  ]
  const out1 = rewriteSection(sectionLines, ['oas-demo'], generated)
  assert.equal(out1.join('\n').split('#### 反例与边界').length - 1, 1, '反例小节只能出现一次')
  assert.equal(out1.join('\n').split('#### 无障碍状态与对比度').length - 1, 1, '无障碍小节只能出现一次')
  assert.ok(out1.join('\n').includes('#### 手写小节\n\n手写段落保留'), '手写小节保留')

  const out2 = rewriteSection(out1, ['oas-demo'], generated)
  assert.deepEqual(out2, out1, '二次生成结果应与一次生成完全一致')
})

test('数据移除后旧生成小节被清理（不残留旧块）', () => {
  const stale = [
    '### oas-demo',
    '',
    '#### 属性',
    '',
    ATTR_TABLE,
    '',
    '#### 反例与边界',
    '',
    '- 旧反例',
    '',
    '#### 无障碍状态与对比度',
    '',
    '| 目标 | 准则 | 要求 | 覆盖状态 |',
    '| --- | --- | --- | --- |',
    '| 文字 | WCAG 2.1 1.4.3 | 4.5:1 | Rest |',
  ]
  const generated = buildTagSection('oas-demo', fixture(), 'zh')
  const out = rewriteSection(stale, ['oas-demo'], generated)
  assert.ok(!out.join('\n').includes('反例与边界'))
  assert.ok(!out.join('\n').includes('无障碍状态与对比度'))
})

test('数据更新后重生成产生差异（--check 漂移判定基础）', () => {
  const staleLines = [
    '### oas-demo',
    '',
    '#### 属性',
    '',
    ATTR_TABLE.split('\n')[0],
    ATTR_TABLE.split('\n')[1],
    '| `tone` | 旧说明 | `string` | — |',
  ]
  const generated = buildTagSection('oas-demo', fixture(), 'zh')
  const out = rewriteSection(staleLines, ['oas-demo'], generated)
  assert.notEqual(out.join('\n'), staleLines.join('\n'), '旧 md 与新生成本应不一致（check 应判漂移）')
})

test('CSS 变量表：私有变量不进公开表、派生变量标（派生）且保留公式', () => {
  const badge = tagRows('oas-badge', 'zh')
  const names = badge.cssVars.map((v) => v.name)
  assert.ok(!names.includes('--oas-diag-pin'), 'private 变量不应进公开文档表')
  assert.ok(!names.includes('--oas-ribbon-anchor-x'), 'private 变量不应进公开文档表')
  const bg = badge.cssVars.find((v) => v.name === '--oas-badge-bg')
  assert.equal(bg.derived, true)
  assert.equal(bg.formula, 'var(--oas-color-danger)')
  assert.equal(bg.defaultToken, '--oas-color-danger')

  const g = fixture({
    cssVars: [
      {
        name: '--oas-demo-color',
        desc: null,
        default: 'var(--oas-color-primary)',
        derived: true,
        formula: 'var(--oas-color-primary)',
      },
      { name: '--oas-demo-size', desc: null, default: '12px', derived: false },
    ],
  })
  const zh = buildTagSection('oas-demo', g, 'zh')
  assert.ok(zh.includes('| `--oas-demo-color`（派生） | `var(--oas-color-primary)` |'))
  assert.ok(zh.includes('| `--oas-demo-size` | `12px` |'))
  const en = buildTagSection('oas-demo', g, 'en')
  assert.ok(en.includes('| `--oas-demo-color` (derived) | `var(--oas-color-primary)` |'))
  assert.ok(en.includes('| `--oas-demo-size` | `12px` |'))
})

test('已发布变量集合：解析既有 `## API` CSS 变量表（含派生后缀/英文表头），非 API 表忽略', () => {
  const md = [
    '# Demo',
    '',
    '## API',
    '',
    '### oas-demo',
    '',
    '#### CSS 变量',
    '',
    '| CSS 变量 | 默认值 |',
    '| --- | --- |',
    '| `--oas-demo-pad` | `var(--oas-space-2)` |',
    '| `--oas-demo-color`（派生） | `var(--oas-color-primary)` |',
    '',
    '#### Other',
    '',
    '| 属性 | 默认值 |',
    '| --- | --- |',
    '| `--oas-not-a-var-table` | `x` |',
    '',
    '## Next',
    '',
    '| CSS 变量 | 默认值 |',
    '| --- | --- |',
    '| `--oas-outside-api` | `x` |',
  ].join('\n')
  assert.deepEqual([...publishedCssVarsFromMarkdown(md, 'oas-demo')].sort(), [
    'oas-demo:--oas-demo-color',
    'oas-demo:--oas-demo-pad',
  ])
  const en = [
    '## API',
    '',
    '### oas-demo-bar',
    '',
    '| CSS Variable | Default |',
    '| --- | --- |',
    '| `--oas-demo-bar-width` (derived) | `var(--oas-space-4)` |',
  ].join('\n')
  assert.deepEqual([...publishedCssVarsFromMarkdown(en, 'oas-demo')], ['oas-demo-bar:--oas-demo-bar-width'])
})

test('sticky-public：已发布但无说明的 popover 变量保持 public，内部中间量仍为 private', () => {
  const popover = tagRows('oas-popover', 'zh').cssVars.map((v) => v.name)
  for (const name of ['--oas-popover-padding', '--oas-popover-min-width', '--oas-popover-font-size']) {
    assert.ok(popover.includes(name), `${name} 是已发布公开定制口，不得从文档表删榜`)
  }
  const badge = tagRows('oas-badge', 'zh').cssVars.map((v) => v.name)
  assert.ok(!badge.includes('--oas-diag-pin'))
  const marquee = tagRows('oas-marquee', 'zh').cssVars.map((v) => v.name)
  assert.ok(!marquee.includes('--oas-marquee-duration'))
})

test('部件表：按 manifest visualProps 补视觉属性列，重复生成幂等、未标注零漂移', () => {
  const lines = [
    '#### Parts',
    '',
    '| Part | 说明 |',
    '| --- | --- |',
    '| `bar` | 通告条容器 |',
    '| `carousel` | 轮播区 |',
  ]
  const out = rewriteSection(lines, ['oas-notice-bar'], '', 'zh')
  const text = out.join('\n')
  assert.ok(text.includes('| Part | 说明 | 视觉属性 |'))
  assert.ok(text.includes('| `bar` | 通告条容器 | `link` / `size` / `type` / `variant` |'))
  assert.ok(text.includes('| `carousel` | 轮播区 | — |'))
  assert.deepEqual(rewriteSection(out, ['oas-notice-bar'], '', 'zh'), out, '二次生成幂等')
  const en = rewriteSection(lines, ['oas-notice-bar'], '', 'en').join('\n')
  assert.ok(en.includes('| Part | 说明 | Visual props |'))

  // 未标注部件（highlight 无 visualProps）→ 输出与输入完全一致
  const plain = ['#### Parts', '', '| Part | 说明 |', '| --- | --- |', '| `root` | 内容容器 |']
  assert.deepEqual(rewriteSection(plain, ['oas-highlight'], '', 'zh'), plain)
})

test('CLI --check 检出 md 与生成内容漂移（临时目录副本，不写真实文档）', () => {
  // 隔离到临时目录执行：直接篡改真实仓库 md 会被并发测试进程误读为 original 写回（残留脏文件）
  const tmpRoot = mkdtempSync(join(tmpdir(), 'oas-api-check-'))
  const tmpZh = join(tmpRoot, 'zh')
  const tmpEn = join(tmpRoot, 'en')
  const mdPath = join(tmpZh, 'affix.md')
  try {
    mkdirSync(tmpZh, { recursive: true })
    mkdirSync(tmpEn, { recursive: true })
    copyFileSync(join(ROOT, 'packages', 'docs', 'docs', 'components', 'affix.md'), mdPath)
    const original = readFileSync(mdPath, 'utf8')
    const lines = original.split(/\r?\n/)
    const apiIdx = lines.findIndex((l) => l.trim().startsWith('## API'))
    assert.ok(apiIdx >= 0, 'affix.md 应有 ## API 章节')
    let targetIdx = -1
    for (let i = apiIdx + 1; i < lines.length; i++) {
      if (/^\| `append-to` \|/.test(lines[i])) {
        targetIdx = i
        break
      }
    }
    assert.ok(targetIdx >= 0, '应找到 affix 的 append-to 行')
    lines[targetIdx] = lines[targetIdx].replace(/ \|$/, '（被篡改） |')
    writeFileSync(mdPath, lines.join('\n'), 'utf8')
    const res = spawnSync(process.execPath, [join('scripts', 'api-docs', 'gen.mjs'), '--check'], {
      cwd: ROOT,
      env: { ...process.env, OAS_API_DOCS_ZH_DIR: tmpZh, OAS_API_DOCS_EN_DIR: tmpEn },
      encoding: 'utf8',
    })
    assert.notEqual(res.status, 0, `--check 应因漂移非零退出；stdout=${res.stdout} stderr=${res.stderr}`)
    assert.match(res.stderr ?? '', /漂移/)
    assert.match(res.stdout ?? '', /1 页有漂移/, '应报 1 页漂移（防 WIP 跳过导致假绿）')
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true })
  }
})

test("代码式取槽 helper 调用识别：scanSlotAttrRefs 覆盖 …Slot…Child(el, 'x') 形态", () => {
  const names = new Set()
  scanSlotAttrRefs(
    `
    private slotTokenOf(panel: Element, slot: string): string {
      const child = this.panelSlotChild(panel, 'label')
      return child ?? this.panelSlotChild(panel, "close-icon")
    }
    // 既有形态仍识别
    if (child.getAttribute('slot') === 'icon') use(child)
    `,
    names,
  )
  assert.ok(names.has('label'), '取槽 helper 调用第二参数（单引号）应识别为插槽名')
  assert.ok(names.has('close-icon'), '双引号形态同样识别')
  assert.ok(names.has('icon'), 'getAttribute 比较形态保持识别')
  // 动态插值名（模板字符串/含 ${} 的字面量）不是真实槽位，跳过
  const dyn = new Set()
  scanSlotAttrRefs('this.panelSlotChild(panel, `${slot}`)', dyn)
  assert.equal(dyn.size, 0, '动态插值名不识别')
  // 归一去重：插槽名统一为裸名（label），同槽多通道只留一条
  const dedup = new Set(['label'])
  scanSlotAttrRefs("this.panelSlotChild(panel, 'label')", dedup)
  assert.deepEqual([...dedup], ['label'], '同名插槽重复扫描只保留一个裸槽名')
  // 非 Slot*Child 形态不误伤（如内部 shadow 插槽内容同步 helper）
  const safe = new Set()
  scanSlotAttrRefs("this.syncSlotContent(box, 'error')", safe)
  assert.equal(safe.size, 0, '非取槽 helper 调用不识别')
})

test('插槽名归一：template[slot="x"] 选择器引用归一为插槽名 x（非选择器串），多通道去重且不丢动态过滤', () => {
  const names = new Set()
  scanTemplateSlotRefs(
    'this.querySelector(\'template[slot="leading"]\'); const s = `template[slot="${dynName}"]`',
    names,
  )
  scanTemplateSlotRefs('this.querySelector("template[slot=\'suffix-icon\']")', names)
  assert.ok(names.has('leading'), '双引号选择器引用应产出裸插槽名 leading')
  assert.ok(names.has('suffix-icon'), "单引号选择器引用 template[slot='suffix-icon'] 应产出裸插槽名 suffix-icon")
  assert.ok(![...names].some((n) => n.startsWith('template[')), '不得把 template[slot=...] 选择器串当作插槽名')
  assert.ok(![...names].some((n) => n.includes('${')), '动态插值名仍须跳过')

  // 同一插槽同时被 template 选择器、[slot="x"] 标记与代码式判定命中 → 仅一个裸名
  scanMarkerSlots(`const el = this.querySelector('[slot="leading"]')`, names)
  scanSlotAttrRefs(`if (el.getAttribute('slot') === 'leading') use(el)`, names)
  assert.equal([...names].filter((n) => n === 'leading').length, 1, '同名插槽跨通道去重')
  assert.deepEqual([...names].sort(), ['leading', 'suffix-icon'], '三通道合并后仅剩两个裸插槽名')

  // 动态插值与内部保留标记仍排除
  const guard = new Set()
  scanMarkerSlots('this.querySelector(\'[slot="${dynamicSlot}"]\')', guard)
  assert.equal(guard.size, 0, '动态 [slot="${...}"] 不识别')
})

test('插槽名归一集成：manifest 与语料对齐（dropdown-item 为裸 leading，select 补录 prefix/suffix 亦为裸名）', () => {
  const itemSlots = tagRows('oas-dropdown-item', 'zh').slots
  const leading = itemSlots.find((s) => s.name === 'leading')
  assert.ok(leading, 'oas-dropdown-item 插槽表应含裸名 leading')
  assert.equal(typeof leading.desc, 'string', 'leading 应有说明（manifest 与语料键一致、无正向缺口）')
  assert.ok(!itemSlots.some((s) => s.name.includes('template[')), 'oas-dropdown-item 插槽表不得再出现选择器串键')

  const selectSlots = tagRows('oas-select', 'zh').slots.map((s) => s.name)
  assert.ok(
    selectSlots.includes('prefix') && selectSlots.includes('suffix'),
    'oas-select 补录槽亦归一为 prefix / suffix',
  )
  assert.ok(!selectSlots.some((n) => n.includes('template[')), 'oas-select 插槽表不得含 template[...] 选择器串')

  const enItemSlots = tagRows('oas-dropdown-item', 'en').slots
  assert.ok(enItemSlots.find((s) => s.name === 'leading')?.desc, '英文语料同样以裸名 leading 对齐')
})
