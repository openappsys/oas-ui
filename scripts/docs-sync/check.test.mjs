/**
 * docs-sync 门禁自测（node:test，无第三方依赖）。
 *
 * 证明的是**判定行为**本身，不是「恰好读到一致的真仓库」：
 * - slug：中文标题 / 标点剥离 / 空格转连字符 / 重名递增后缀（与 GitHub 锚点一致）
 * - splitRow：单元格内的 `\|` 不能被当成分隔符
 * - R1 内容列长度（60 字通过、61 字红灯）
 * - R2 状态三值（emoji 是代理对，必须按码点取首字符；⏳ 必须红灯）
 * - R3 必带链接 / 链接目标白名单（防止指向任意文件逃逸分层）
 * - R4 锚点必须能解析（标题改写后链接静默失效的防线）
 * - R5 PRD 二级标题重名（固化「三条同名标题堆叠」事故；三级重名属正常结构，不得误报）
 * - R6 版本段双向（ROADMAP 不得凭空记版本；CHANGELOG 最新版本必须有路线图章节）
 *
 * 运行：`pnpm docs:test`
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDocs, splitRow } from './check.mjs'
import { parseHeadings, slugify } from './slug.mjs'

const PRD_OK = '## 未发布：批 A\n\n正文\n'
const CL_OK = '## [未发布]\n\n- 条目\n'
const RM_ROW = '| [**批 A**](./PRD.md#未发布批-a) | 一句话范围 | ✅ |'

function roadmap(body = RM_ROW, title = '## 未发布') {
  return `${title}\n\n| 范围 | 内容 | 状态 |\n| --- | --- | --- |\n${body}\n`
}

const run = (roadmapMd, prdMd = PRD_OK, clMd = CL_OK) => checkDocs({ roadmap: roadmapMd, prd: prdMd, changelog: clMd })

const rules = (res) => res.errors.map((e) => e.rule)

test('slug：中文保留、标点剥离、空格转连字符', () => {
  assert.equal(slugify('未发布：批 A'), '未发布批-a')
  assert.equal(slugify('[2.6.9] - 2026-11-26'), '269---2026-11-26')
  assert.equal(slugify('table 三段计时测量台（设计稿 v2 · 评审定稿）'), 'table-三段计时测量台设计稿-v2--评审定稿')
})

test('slug：同名标题按出现顺序加后缀', () => {
  const slugs = parseHeadings('## 验收\n\n## 验收\n\n## 验收\n').map((h) => h.slug)
  assert.deepEqual(slugs, ['验收', '验收-1', '验收-2'])
})

test('parseHeadings：代码围栏内的 # 不算标题', () => {
  const md = '## 真标题\n\n```md\n## 假标题\n```\n'
  assert.deepEqual(
    parseHeadings(md).map((h) => h.text),
    ['真标题'],
  )
})

test('splitRow：单元格内的 \\| 不是分隔符', () => {
  assert.deepEqual(splitRow('| a | `x \\| y` | ✅ |'), ['a', '`x \\| y`', '✅'])
})

test('R1：内容列 60 字通过、61 字红灯', () => {
  assert.equal(run(roadmap(`| [**批 A**](./PRD.md#未发布批-a) | ${'字'.repeat(60)} | ✅ |`)).errors.length, 0)
  const res = run(roadmap(`| [**批 A**](./PRD.md#未发布批-a) | ${'字'.repeat(61)} | ✅ |`))
  assert.deepEqual(rules(res), ['R1'])
  assert.match(res.errors[0].message, /61/)
})

test('R2：状态须以 ✅ / 🚧 / 📋 开头（emoji 按码点取首字符）', () => {
  for (const mark of ['✅', '🚧', '📋']) {
    assert.equal(run(roadmap(`| [**批 A**](./PRD.md#未发布批-a) | 一句话 | ${mark} 已完成 |`)).errors.length, 0, mark)
  }
  const res = run(roadmap('| [**批 A**](./PRD.md#未发布批-a) | 一句话 | ⏳ 待定 |'))
  assert.deepEqual(rules(res), ['R2'])
})

test('R3：缺链接红灯；链接目标不在白名单也红灯', () => {
  assert.deepEqual(rules(run(roadmap('| **批 A** | 一句话 | ✅ |'))), ['R3'])
  assert.deepEqual(rules(run(roadmap('| [**批 A**](#批-a) | 一句话 | ✅ |'))), ['R3'])
  assert.deepEqual(rules(run(roadmap('| [**批 A**](./other.md) | 一句话 | ✅ |'))), ['R3'])
})

test('R4：锚点解析不到红灯，解析得到则通过', () => {
  assert.deepEqual(rules(run(roadmap('| [**批 A**](./PRD.md#不存在的锚点) | 一句话 | ✅ |'))), ['R4'])
  assert.equal(run(roadmap('| [**批 A**](./PRD.md#未发布批-a) | 一句话 | ✅ |')).errors.length, 0)
})

test('R5：PRD 二级标题重名红灯，三级重名不误报', () => {
  const dup = run(roadmap(), '## 未发布：批 A\n\n### 验收\n\n## 未发布：批 A\n\n### 验收\n')
  assert.deepEqual(rules(dup), ['R5'])
  const nested = run(
    roadmap(),
    '## 未发布：批 A\n\n### 功能定义\n\n### 验收\n\n## 未发布：批 B\n\n### 功能定义\n\n### 验收\n',
  )
  assert.equal(nested.errors.length, 0)
})

test('R6：ROADMAP 记了版本但 CHANGELOG 无该段 → 红灯', () => {
  const res = run(roadmap(RM_ROW, '## v9.9.9（虚构）'), PRD_OK, CL_OK)
  assert.ok(res.errors.some((e) => e.rule === 'R6' && e.message.includes('9.9.9')))
})

test('R6：CHANGELOG 最新版本没有 ROADMAP 章节 → 红灯', () => {
  const cl = '## [3.0.0] - 2027-01-01\n\n- 新版本\n'
  const res = run(roadmap(), PRD_OK, cl)
  assert.ok(res.errors.some((e) => e.rule === 'R6' && e.message.includes('3.0.0')))
})

test('R6：旧版本允许归档进汇总章节（只校验最新版本）', () => {
  const cl = '## [2.6.9] - 2026-11-26\n\n- 当前\n\n## [1.0.0] - 2026-08-08\n\n- 很旧\n'
  const res = run(roadmap(RM_ROW, '## v2.6.9（2026-11-26）'), PRD_OK, cl)
  assert.equal(res.errors.length, 0)
})

test('R7：单元格内 ** 与反引号必须成对（半个标记会破坏整行渲染）', () => {
  const oddBold = run(roadmap('| [**批 A**](./PRD.md#未发布批-a) | 前缀 **半截加粗 | ✅ |'))
  assert.deepEqual(rules(oddBold), ['R7'])
  const oddTick = run(roadmap('| [**批 A**](./PRD.md#未发布批-a) | 半截 `代码 | ✅ |'))
  assert.deepEqual(rules(oddTick), ['R7'])
  // 正常成对不误报（含多次出现）
  const ok = run(roadmap('| [**批 A**](./PRD.md#未发布批-a) | **主题**：`a` + `b` | ✅ |'))
  assert.equal(ok.errors.length, 0)
  // 代码 span 内的 glob 单星号不受影响（先剥代码再数 **）
  const glob = run(roadmap('| [**批 A**](./PRD.md#未发布批-a) | `scripts/**/*.spec.ts` 断言 | ✅ |'))
  assert.equal(glob.errors.length, 0)
})

test('R4：锚点里的未编码 % 不会让门禁崩溃', () => {
  const res = run(roadmap('| [**批 A**](./PRD.md#100%-完成) | 一句话 | ✅ |'))
  assert.deepEqual(rules(res), ['R4'])
})

test('R10：未加粗的表格行不得静默逃逸', () => {
  const res = run(roadmap('| 批 A | 一句话 | ✅ |'))
  assert.deepEqual(rules(res), ['R10'])
})

test('R8：同一版本只能有一个章节（批次应为 ### 子章节）', () => {
  const dup = run(roadmap(RM_ROW, '## v2.6.9（一）\n\n## v2.6.9（二）'), PRD_OK, '## [未发布]\n')
  assert.ok(dup.errors.some((e) => e.rule === 'R8' && e.message.includes('2.6.9')))
  const ok = run(roadmap(RM_ROW, '## v2.6.9\n\n### 批一\n\n## v2.6.8'), PRD_OK, '## [未发布]\n')
  assert.equal(ok.errors.filter((e) => e.rule === 'R8').length, 0)
})

test('R9：版本章节日期必须与 CHANGELOG 一致，且不得缺日期', () => {
  const cl = '## [2.6.9] - 2026-11-26\n\n- 条目\n'
  const bad = run(roadmap(RM_ROW, '## v2.6.9（2026-11-27）'), PRD_OK, cl)
  assert.ok(bad.errors.some((e) => e.rule === 'R9' && e.message.includes('2026-11-27')))
  const good = run(roadmap(RM_ROW, '## v2.6.9（2026-11-26）'), PRD_OK, cl)
  assert.equal(good.errors.length, 0)
  const missing = run(roadmap(RM_ROW, '## v2.6.9'), PRD_OK, cl)
  assert.ok(missing.errors.some((e) => e.rule === 'R9' && e.message.includes('缺发布日期')))
})

test('R11：表格块必须有表头与分隔行（孤立行会渲染成普通文本）', () => {
  const orphan = run(
    '## 未发布\n\n| 范围 | 内容 | 状态 |\n| --- | --- | --- |\n| [**批 A**](./PRD.md#未发布批-a) | 一句话 | ✅ |\n\n| [**批 B**](./PRD.md#未发布批-a) | 孤行 | ✅ |\n',
  )
  assert.ok(orphan.errors.some((e) => e.rule === 'R11'))
  assert.equal(run(roadmap(RM_ROW)).errors.length, 0)
})

test('R12：CHANGELOG 代码外不得含字面 \\n（行尾残留 / \\n\\n 黏连多条目均拦，行号准确）', () => {
  const trailing = run(roadmap(), PRD_OK, '## [未发布]\n\n- 第一条全绿\\n\n- 第二条\n')
  assert.deepEqual(rules(trailing), ['R12'])
  assert.equal(trailing.errors[0].line, 3)
  assert.equal(trailing.errors[0].file, 'docs/CHANGELOG.md')

  const glued = run(roadmap(), PRD_OK, '## [未发布]\n\n- 甲\\n\\n- 乙\n- 丙\\n')
  const r12 = glued.errors.filter((e) => e.rule === 'R12')
  assert.deepEqual(
    r12.map((e) => e.line),
    [3, 4],
    '两条含字面 \\n 的行各自报一次',
  )
})

test('R12 白名单：行内反引号代码段与围栏代码块内的 \\n 转义示例放行', () => {
  const cl = [
    '## [未发布]',
    '',
    "- 展示态 `\\n` 与 `text.split('\\n')`、`` `\\n` `` 属代码示例，合法",
    '',
    '```ts',
    "const s = 'a\\nb'",
    '```',
    '',
    '~~~',
    'literal \\n inside fence',
    '~~~',
    '',
  ].join('\n')
  const res = run(roadmap(), PRD_OK, cl)
  assert.deepEqual(
    res.errors.filter((e) => e.rule === 'R12'),
    [],
  )
  // 白名单不掩护同行代码段之外的字面 \n
  const mixed = run(roadmap(), PRD_OK, `${cl}- 代码 \`\\n\` 之外的裸 \\n 仍须拦\n`)
  assert.deepEqual(rules(mixed), ['R12'])
})

test('表头与分隔行不参与校验', () => {
  const res = run(roadmap(RM_ROW))
  assert.equal(res.stats.rows, 1)
  assert.equal(res.errors.length, 0)
})
