#!/usr/bin/env node
/**
 * zh-en-diff 自测：指标提取 / 页对比较 / 基线双向锁死。
 * 用例对应真实退化形态：en 缺节、示例多一个、API 行漂移、
 * fence 内 # 误判标题、front matter 干扰、基线腐化（陈旧条目）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractMetrics, comparePair, auditPairs } from './zh-en-diff.mjs'

const page = (headings, demos, apiRows) =>
  [
    '---',
    'description: "x"',
    '---',
    '',
    ...headings.map((h, i) => `${h} 标题${i}`),
    ...Array.from({ length: demos }, () => '<DemoBlock title="t"></DemoBlock>'),
  ].join('\n')

const pageWithApi = (headings, demos, apiRows) => {
  const rows = Array.from({ length: apiRows }, (_, i) => `| prop${i} | string | — |`).join('\n')
  return [
    '---',
    'description: "x"',
    '---',
    '',
    ...headings.map((h, i) => `${h} 标题${i}`),
    ...Array.from({ length: demos }, () => '<DemoBlock title="t"></DemoBlock>'),
    '',
    '## API',
    '',
    '| 属性 | 类型 | 说明 |',
    '| --- | --- | --- |',
    rows,
  ].join('\n')
}

test('M1 标题层级序列：en 缺一个 ## 节即漂移', () => {
  const zh = extractMetrics(page(['##', '##', '###'], 1, 0))
  const en = extractMetrics(page(['##', '###'], 1, 0))
  const m = comparePair(zh, en)
  assert.equal(m.length, 1)
  assert.equal(m[0].metric, 'headings')
  assert.equal(m[0].zh, '2,2,3')
  assert.equal(m[0].en, '2,3')
})

test('M1 fence 感知：代码块内的 # 不算标题', () => {
  const md = '## A\n\n```md\n# 不是标题\n## 也不是\n```\n\n## B'
  assert.equal(extractMetrics(md).headingShape, '2,2')
})

test('M1 front matter 跳过：description 里的 --- 不干扰', () => {
  const md = '---\ndescription: "含 --- 的说明"\n---\n\n## A\n### B'
  assert.equal(extractMetrics(md).headingShape, '2,3')
})

test('M2 DemoBlock 计数：fence 内不算、数量差即漂移', () => {
  const md = '## A\n\n<DemoBlock title="a"></DemoBlock>\n\n```html\n<DemoBlock title="不是示例"></DemoBlock>\n```\n'
  assert.equal(extractMetrics(md).demos, 1)
  const en = extractMetrics('## A\n\n<DemoBlock title="a"></DemoBlock>\n\n<DemoBlock title="b"></DemoBlock>\n')
  assert.equal(comparePair(extractMetrics(md), en)[0].metric, 'demos')
})

test('M3 API 节数据行：分隔行不计、行数差即漂移', () => {
  const zh = extractMetrics(pageWithApi(['##', '## API'], 0, 3))
  const en = extractMetrics(pageWithApi(['##', '## API'], 0, 2))
  const m = comparePair(zh, en)
  assert.equal(m.length, 1)
  assert.equal(m[0].metric, 'apiRows')
  assert.equal(m[0].zh, 3)
  assert.equal(m[0].en, 2)
})

test('无 API 节页面：两侧同 0 即一致（index 页形态）', () => {
  const m = comparePair(extractMetrics(page(['##'], 0, 0)), extractMetrics(page(['##'], 0, 0)))
  assert.equal(m.length, 0)
})

test('基线双向锁死：已登记漂移放行、未登记红、陈旧条目红', () => {
  const zh = pageWithApi(['##', '## API'], 1, 3)
  const en = pageWithApi(['##', '## API'], 2, 3) // demos 漂移已登记；apiRows 一致
  const pairs = [{ id: 'components/x.md', zhContent: zh, enContent: en }]
  const baseline = { 'components/x.md': { reason: '历史漂移待修', metrics: ['demos'] } }

  const withBaseline = auditPairs(pairs, baseline)
  assert.equal(withBaseline.violations.length, 0)
  assert.equal(withBaseline.stats.baselined, 1)

  // 未登记的新指标漂移 → 红
  const en2 = pageWithApi(['##', '## API'], 2, 5)
  const drifted = auditPairs([{ id: 'components/x.md', zhContent: zh, enContent: en2 }], baseline)
  assert.equal(drifted.violations.length, 1)
  assert.equal(drifted.violations[0].metric, 'apiRows')

  // 陈旧条目：漂移消失（页面修复）后基线未删 → 红
  const fixed = auditPairs([{ id: 'components/x.md', zhContent: zh, enContent: zh }], baseline)
  assert.equal(fixed.violations.length, 1)
  assert.equal(fixed.violations[0].metric, 'stale-baseline')
  assert.equal(fixed.stats.stale, 1)
})

test('空 en 页：所有指标均漂移（main 层会把缺页单独归类）', () => {
  const m = comparePair(extractMetrics('## A'), extractMetrics(''))
  assert.ok(m.length > 0)
})
