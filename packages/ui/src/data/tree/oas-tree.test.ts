import { describe, it, expect, beforeEach, afterEach, vi, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'

// console.warn 间谍：观察 parseIdList 的 dev 告警（模块级同值去重）
const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
beforeAll(() => warnSpy.mockClear())
afterAll(() => warnSpy.mockRestore())
import '@oas-ui/i18n'
import { OASTree, type TreeNode } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
/** 三叉小树：a(a-1,a-2) b b(c) 均无——见各用例内联数据更清晰 */
const DATA = JSON.stringify([
  { key: 'a', label: '节点 A', children: [{ key: 'a-1', label: '子节点 1' }] },
  { key: 'b', label: '节点 B' },
])

const CASCADE_DATA = JSON.stringify([
  {
    key: 'a',
    label: '节点 A',
    children: [
      { key: 'a-1', label: '子节点 1' },
      { key: 'a-2', label: '子节点 2' },
    ],
  },
  { key: 'b', label: '节点 B' },
])

function mount(attrs: Record<string, string> = {}): OASTree {
  const el = new OASTree()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!('data' in attrs)) el.setAttribute('data', DATA)
  document.body.appendChild(el)
  return el
}

function rows(el: OASTree): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="row"]')] as HTMLElement[]
}

function labels(el: OASTree): string {
  return rows(el)
    .map((r) => r.querySelector('.label')?.textContent ?? '')
    .join('|')
}

function toggles(el: OASTree): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="toggle"]')]
}

function checkboxes(el: OASTree): HTMLInputElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter(
    // 排除 check-all 顶部全选框（非行勾选框）；行勾选框的索引断言不受其影响
    (box) => !box.classList.contains('check-all-check'),
  )
}

/** 模拟真实勾选流程：切 checked → 派发 change（触发组件的 toggleCheckByKey） */
function checkBox(el: OASTree, box: HTMLInputElement, next: boolean): void {
  box.checked = next
  box.dispatchEvent(new Event('change'))
}

function expandedOf(el: OASTree): string[] {
  return JSON.parse(el.getAttribute('expanded') ?? '[]') as string[]
}

function checkedOf(el: OASTree): string[] {
  return JSON.parse(el.getAttribute('checked') ?? '[]') as string[]
}

const flushMicro = (): Promise<void> => new Promise((resolve) => queueMicrotask(() => resolve(undefined)))

describe('OASTree 展开（expanded JSON 数组）+ 选中', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('expanded 为 JSON 数组：展开节点显示子节点并写回数组形态', () => {
    const el = mount({ expanded: '["a"]' })
    expect(labels(el)).toBe('节点 A|子节点 1|节点 B')
    expect(el.shadowRoot!.textContent).toContain('子节点 1')
  })

  it('expanded JSON 数组含数字 key：归一化为字符串参与展开（v2.5.0 静默丢弃数字 key 缺陷回归）', () => {
    const el = mount({
      expanded: '[1,2]',
      data: JSON.stringify([
        { key: '1', label: '节点 1', children: [{ key: '1-1', label: '子节点 1-1' }] },
        { key: '2', label: '节点 2' },
      ]),
    })
    expect(labels(el)).toBe('节点 1|子节点 1-1|节点 2')
  })

  it('data 数字 key 节点：渲染、selected 字符串匹配回显、点选写回 String() 值（idOf 数字归一回归）', () => {
    const el = mount({
      data: JSON.stringify([
        { key: 1, label: '数字节点' },
        { key: 's', label: '字符串节点' },
      ]),
      selected: '1',
    })
    expect(rows(el).length, '数字 key 节点不能被丢弃').toBe(2)
    const numeric = rows(el).find((r) => r.textContent?.includes('数字节点'))!
    expect(numeric.getAttribute('data-selected'), 'selected="1" 应匹配数字 key=1 节点').toBe('true')
    // 点选字符串节点写回其字符串 key（行为不变）；再点数字节点写回 '1'
    rows(el)
      .find((r) => r.textContent?.includes('字符串节点'))!
      .click()
    expect(el.getAttribute('selected')).toBe('s')
    numeric.click()
    expect(el.getAttribute('selected')).toBe('1')
  })

  it('checkable 数字 key：checked 属性数字项与数字 key 节点勾选态匹配（级联 String() 口径一致）', () => {
    const el = mount({
      checkable: '',
      checked: '[1]',
      data: JSON.stringify([
        { key: 1, label: '数字节点' },
        { key: 's', label: '字符串节点' },
      ]),
    })
    const numeric = rows(el).find((r) => r.textContent?.includes('数字节点'))!
    expect(numeric.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true)
  })

  it('expanded 为旧版逗号串：按空集合回落并 dev 告警一次（v2.5 破坏性变更的迁移指引）', () => {
    const el = mount({ expanded: 'a,b' })
    expect(labels(el)).toBe('节点 A|节点 B')
    // 非法输入必须告警一次（含迁移指引）；模块级同值去重，'a,b' 仅此用例使用
    expect(warnSpy.mock.calls.some((c) => String(c[0]).includes('[oas-tree]') && String(c[0]).includes('JSON'))).toBe(
      true,
    )
  })

  it('点击展开按钮写入 expanded JSON 数组', () => {
    const el = mount()
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual(['a'])
    expect(labels(el)).toBe('节点 A|子节点 1|节点 B')
    // 收起
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual([])
    expect(labels(el)).toBe('节点 A|节点 B')
  })

  it('点击选中节点派发 oas-select 并写 selected', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    rows(el)[0]!.click()
    expect(detail).toEqual({ key: 'a', selected: true, selectedIds: ['a'] })
    expect(el.getAttribute('selected')).toBe('a')
  })

  it('locale：展开/选择 aria-label 随 setLocale 切换', () => {
    const el = mount({ checkable: '' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.getAttribute('aria-label')).toBe('展开/收起')
    expect(
      el
        .shadowRoot!.querySelector<HTMLInputElement>('input[type="checkbox"]:not(.check-all-check)')!
        .getAttribute('aria-label'),
    ).toBe('选择 节点 A')

    setLocale(en)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.getAttribute('aria-label')).toBe(
      'Expand/Collapse',
    )
    expect(
      el
        .shadowRoot!.querySelector<HTMLInputElement>('input[type="checkbox"]:not(.check-all-check)')!
        .getAttribute('aria-label'),
    ).toBe('Select 节点 A')

    setLocale('zh-CN')
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.getAttribute('aria-label')).toBe('展开/收起')
  })
})

describe('OASTree default-expand-all / accordion / expand-trigger / auto-expand-parent', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('default-expand-all：未设 expanded 时全展开；显式 expanded 优先', () => {
    const el = mount({ 'default-expand-all': '', data: CASCADE_DATA })
    expect(labels(el)).toBe('节点 A|子节点 1|子节点 2|节点 B')
    const el2 = mount({ 'default-expand-all': '', expanded: '[]', data: CASCADE_DATA })
    expect(labels(el2)).toBe('节点 A|节点 B')
  })

  it('accordion：展开同父兄弟时收起另一支', () => {
    const data = JSON.stringify([
      { key: 'g1', label: '分组 1', children: [{ key: 'x', label: 'X' }] },
      { key: 'g2', label: '分组 2', children: [{ key: 'y', label: 'Y' }] },
    ])
    const el = mount({ accordion: '', data })
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual(['g1'])
    toggles(el)[1]!.click()
    // g1 收起（同层互斥），g2 展开
    expect(expandedOf(el)).toEqual(['g2'])
    expect(labels(el)).toBe('分组 1|分组 2|Y')
  })

  it('expand-trigger="node"：点击父级标签展开（选中行为不变）', () => {
    const el = mount({ 'expand-trigger': 'node', data: CASCADE_DATA })
    rows(el)[0]!.click()
    expect(el.getAttribute('selected')).toBe('a')
    expect(expandedOf(el)).toEqual(['a'])
    expect(labels(el)).toContain('子节点 1')
  })

  it('expand-trigger 缺省 toggle：点击标签只选中不展开', () => {
    const el = mount({ data: CASCADE_DATA })
    rows(el)[0]!.click()
    expect(expandedOf(el)).toEqual([])
    expect(el.getAttribute('selected')).toBe('a')
  })

  it('auto-expand-parent：外部注入深层 key 时 expanded 自动补全祖先', () => {
    const data = JSON.stringify([
      {
        key: 'p1',
        label: 'P1',
        children: [{ key: 'p1-1', label: 'P1-1', children: [{ key: 'deep', label: 'Deep' }] }],
      },
    ])
    const el = mount({ 'auto-expand-parent': '', data })
    el.setAttribute('expanded', '["deep"]')
    expect([...expandedOf(el)].sort()).toEqual(['deep', 'p1', 'p1-1'])
    expect(labels(el)).toBe('P1|P1-1|Deep')
  })

  it('auto-expand-parent：expanded 首渲染前预置深层 key 同样补全祖先', () => {
    const data = JSON.stringify([
      {
        key: 'p1',
        label: 'P1',
        children: [{ key: 'p1-1', label: 'P1-1', children: [{ key: 'deep', label: 'Deep' }] }],
      },
    ])
    const el = mount({ 'auto-expand-parent': '', expanded: '["deep"]', data })
    expect([...expandedOf(el)].sort()).toEqual(['deep', 'p1', 'p1-1'])
    expect(labels(el)).toBe('P1|P1-1|Deep')
  })
})

describe('OASTree 勾选级联（checkable / check-strategy / check-strictly / half）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('点击复选框：更新 checked（JSON 数组）、派发 oas-check、重建后状态恢复、不触发行选中', () => {
    const el = mount({ checkable: '', expanded: '["a"]', data: CASCADE_DATA })
    let checkDetail: unknown
    let selectFired = 0
    el.addEventListener('oas-check', (e: Event) => (checkDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-select', () => selectFired++)
    // 可见行 a/a-1/a-2/b → 复选框同序
    checkBox(el, checkboxes(el)[1]!, true) // a-1
    expect(checkedOf(el)).toEqual(['a-1'])
    expect(checkDetail).toEqual({ key: 'a-1', checked: true })
    expect(selectFired).toBe(0)
    // 重建后新复选框恢复勾选
    expect(checkboxes(el)[1]!.checked).toBe(true)
    // 半选：父级 a 未全选 → indeterminate
    expect(checkboxes(el)[0]!.indeterminate).toBe(true)

    checkBox(el, checkboxes(el)[1]!, false)
    expect(checkedOf(el)).toEqual([])
    expect(checkboxes(el)[1]!.checked).toBe(false)
    expect(checkboxes(el)[0]!.indeterminate).toBe(false)
  })

  it('级联：勾选父级 → 全部子级勾选；取消父级 → 全部取消', () => {
    const el = mount({ checkable: '', expanded: '["a"]', data: CASCADE_DATA })
    checkBox(el, checkboxes(el)[0]!, true) // a
    expect(checkedOf(el)).toEqual(['a', 'a-1', 'a-2'])
    // 重建后 a/a-1/a-2 勾选（b 未勾）
    expect(
      checkboxes(el)
        .slice(0, 3)
        .map((b) => b.checked),
    ).toEqual([true, true, true])
    expect(checkboxes(el)[0]!.indeterminate).toBe(false)

    checkBox(el, checkboxes(el)[0]!, false)
    expect(checkedOf(el)).toEqual([])
  })

  it('级联：子级部分勾选 → 父级 half（indeterminate）', () => {
    const el = mount({ checkable: '', expanded: '["a"]', data: CASCADE_DATA })
    checkBox(el, checkboxes(el)[1]!, true) // a-1
    expect(checkedOf(el)).toEqual(['a-1'])
    expect(checkboxes(el)[0]!.checked).toBe(false)
    expect(checkboxes(el)[0]!.indeterminate).toBe(true)
    // 补齐兄弟 → 父级全勾
    checkBox(el, checkboxes(el)[2]!, true) // a-2
    expect(checkedOf(el)).toEqual(['a', 'a-1', 'a-2'])
    expect(checkboxes(el)[0]!.indeterminate).toBe(false)
  })

  it('check-strategy="parent"：导出值只含父级（展示仍级联）', () => {
    const el = mount({
      checkable: '',
      'check-strategy': 'parent',
      expanded: '["a"]',
      data: CASCADE_DATA,
    })
    checkBox(el, checkboxes(el)[0]!, true)
    expect(checkedOf(el)).toEqual(['a'])
    expect(checkboxes(el)[1]!.checked).toBe(true)
  })

  it('check-strategy="child"：导出值只含叶子', () => {
    const el = mount({
      checkable: '',
      'check-strategy': 'child',
      expanded: '["a"]',
      data: CASCADE_DATA,
    })
    checkBox(el, checkboxes(el)[0]!, true)
    expect(checkedOf(el)).toEqual(['a-1', 'a-2'])
  })

  it('check-strictly：勾选不级联、无 half', () => {
    const el = mount({ checkable: '', 'check-strictly': '', expanded: '["a"]', data: CASCADE_DATA })
    checkBox(el, checkboxes(el)[0]!, true)
    expect(checkedOf(el)).toEqual(['a'])
    checkBox(el, checkboxes(el)[1]!, true)
    expect(checkedOf(el)).toEqual(['a', 'a-1'])
    expect(checkboxes(el)[0]!.indeterminate).toBe(false)
  })

  it('property 写入 checkStrictly / checkStrategy 后勾选不抛（内部方法改名防实例遮蔽）', () => {
    const el = mount({
      checkable: '',
      'check-strategy': 'parent',
      expanded: '["a"]',
      data: CASCADE_DATA,
    })
    const rec = el as unknown as Record<string, unknown>
    // Vue/React 桥接会把 camelCase property 写到实例；同名私有方法被实例属性遮蔽会 TypeError
    rec.checkStrictly = true
    rec.checkStrategy = 'child'
    expect(() => checkBox(el, checkboxes(el)[0]!, true)).not.toThrow()
    // 内部判定仍以 attribute 通道为准：非 strict + strategy=parent → 导出值只含父级
    expect(checkedOf(el)).toEqual(['a'])
  })

  it('级联语义对齐 tree-select：父值受控回填 → 子级展示勾选', () => {
    const el = mount({ checkable: '', expanded: '["a"]', data: CASCADE_DATA })
    el.setAttribute('checked', '["a"]')
    expect(
      checkboxes(el)
        .slice(0, 3)
        .map((b) => b.checked),
    ).toEqual([true, true, true])
    expect(el.getAttribute('checked')).toBe('["a"]') // 受控值不回写漂移（展示层闭包）
  })
})

describe('OASTree 节点级 disabled / selectable / disableCheckbox / 整树 disabled', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const MIXED = JSON.stringify([
    { key: 'ok', label: '可用' },
    { key: 'dis', label: '禁用', disabled: true },
    {
      key: 'p',
      label: '父',
      children: [
        { key: 'c1', label: '子1' },
        { key: 'c2', label: '子2', disableCheckbox: true },
      ],
    },
    { key: 'no-sel', label: '不可选', selectable: false },
  ])

  it('disabled 节点：data-disabled、点击不选中', () => {
    const el = mount({ data: MIXED })
    const disRow = rows(el)[1]!
    expect(disRow.getAttribute('data-disabled')).toBe('true')
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    disRow.click()
    expect(fired).toBe(0)
    expect(el.getAttribute('selected')).toBeNull()
  })

  it('aria-disabled：禁用节点标记、启用节点无残留（移除而非置 false）', () => {
    const el = mount({ data: MIXED })
    const rowOf = (key: string) => rows(el).find((r) => r.getAttribute('data-key') === key)!
    expect(rowOf('dis').getAttribute('data-disabled')).toBe('true')
    expect(rowOf('dis').getAttribute('aria-disabled')).toBe('true')
    // 启用节点不得残留该属性（置 "false" 会让读屏口径与 aria 属性在场性混淆）
    expect(rowOf('ok').hasAttribute('aria-disabled')).toBe(false)
    // selectable:false 不是禁用（勾选/展开仍可用），不得标 aria-disabled
    expect(rowOf('no-sel').hasAttribute('aria-disabled')).toBe(false)
  })

  it('aria-disabled：整树 disabled 传导到每个节点，解除后只保留节点级禁用', () => {
    const el = mount({ data: MIXED })
    el.setAttribute('disabled', '')
    const all = rows(el)
    // MIXED 顶层 4 节点、p 子节点折叠 → 可见 4 行（整树禁用以「全部可见行」为传导面）
    expect(all.length).toBe(4)
    for (const r of all) {
      expect(r.getAttribute('aria-disabled'), `整树禁用传导到节点 ${r.getAttribute('data-key')}`).toBe('true')
    }
    el.removeAttribute('disabled')
    const after = rows(el)
    expect(after.find((r) => r.getAttribute('data-key') === 'ok')!.hasAttribute('aria-disabled')).toBe(false)
    expect(after.find((r) => r.getAttribute('data-key') === 'dis')!.getAttribute('aria-disabled')).toBe('true')
  })

  it('aria-disabled：数据切换启用↔禁用后属性同步', () => {
    const el = mount({ data: JSON.stringify([{ key: 'a', label: 'A' }]) })
    expect(rows(el)[0]!.hasAttribute('aria-disabled')).toBe(false)
    el.data = [{ key: 'a', label: 'A', disabled: true }]
    expect(rows(el)[0]!.getAttribute('aria-disabled')).toBe('true')
    el.data = [{ key: 'a', label: 'A' }]
    expect(rows(el)[0]!.hasAttribute('aria-disabled')).toBe(false)
  })

  it('selectable=false：点击不选中（勾选/展开不受影响）', () => {
    const el = mount({ checkable: '', data: MIXED })
    rows(el)[3]!.click()
    expect(el.getAttribute('selected')).toBeNull()
    checkBox(el, checkboxes(el)[3]!, true)
    expect(checkedOf(el)).toEqual(['no-sel'])
  })

  it('disableCheckbox：复选框 disabled、级联跳过、不参与父级收敛', () => {
    const data = JSON.stringify([
      {
        key: 'p',
        label: '父',
        children: [
          { key: 'c1', label: '子1' },
          { key: 'c2', label: '子2', disableCheckbox: true },
        ],
      },
    ])
    const el = mount({ checkable: '', expanded: '["p"]', data })
    const c2row = rows(el).find((r) => r.getAttribute('data-key') === 'c2')!
    const c2box = c2row.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    expect(c2box.disabled).toBe(true)
    // disableCheckbox 节点自身不可勾选（change 被守卫拦截）
    checkBox(el, c2box, true)
    expect(checkedOf(el)).toEqual([])
    // 勾选父级：级联跳过 disableCheckbox 子级
    const pbox = rows(el)[0]!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    checkBox(el, pbox, true)
    expect(checkedOf(el)).toEqual(['p', 'c1'])
    const rebuiltC2 = rows(el)
      .find((r) => r.getAttribute('data-key') === 'c2')!
      .querySelector<HTMLInputElement>('input[type="checkbox"]')!
    expect(rebuiltC2.checked).toBe(false)
    expect(rebuiltC2.disabled).toBe(true)
  })

  it('整树 disabled：不可选中/不可展开/不可勾选', () => {
    const el = mount({ disabled: '', checkable: '', data: CASCADE_DATA })
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    expect(toggles(el)[0]!.getAttribute('part')).toBe('toggle') // 展开箭头仍在（视觉稳定），点击被守卫拦截
    rows(el)[0]!.click()
    toggles(el)[0]!.click()
    checkBox(el, checkboxes(el)[0]!, true)
    expect(fired).toBe(0)
    expect(el.getAttribute('selected')).toBeNull()
    expect(expandedOf(el)).toEqual([])
    expect(checkedOf(el)).toEqual([])
  })
})

describe('OASTree 点选多选（multiple）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('multiple：selected 为 JSON 数组，再点取消', () => {
    const el = mount({ multiple: '', data: CASCADE_DATA })
    rows(el)[0]!.click()
    rows(el)[1]!.click()
    expect(JSON.parse(el.getAttribute('selected') ?? '[]')).toEqual(['a', 'b'])
    rows(el)[0]!.click()
    expect(JSON.parse(el.getAttribute('selected') ?? '[]')).toEqual(['b'])
  })

  it('multiple：oas-select 带 selected 布尔随切换', () => {
    const el = mount({ multiple: '' })
    const details: unknown[] = []
    el.addEventListener('oas-select', (e: Event) => details.push((e as CustomEvent).detail))
    rows(el)[0]!.click()
    rows(el)[0]!.click()
    expect(details).toEqual([
      { key: 'a', selected: true, selectedIds: ['a'] },
      { key: 'a', selected: false, selectedIds: [] },
    ])
  })

  it('multiple + Shift：按可见顺序范围选择；纯 Shift 替换，Ctrl+Shift 并入', () => {
    const data = JSON.stringify(['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, label: key })))
    const el = mount({ multiple: '', data })
    const details: Array<{ selectedIds: string[] }> = []
    el.addEventListener('oas-select', (e: Event) => details.push((e as CustomEvent<{ selectedIds: string[] }>).detail))
    const click = (i: number, mods: MouseEventInit = {}): void => {
      rows(el)[i]!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...mods }))
    }
    const selected = (): string[] => JSON.parse(el.getAttribute('selected') ?? '[]')

    click(1) // b：锚点
    click(3, { shiftKey: true }) // b..d，替换
    expect(selected()).toEqual(['b', 'c', 'd'])
    expect(details.at(-1)!.selectedIds).toEqual(['b', 'c', 'd'])

    click(4, { shiftKey: true }) // 锚点仍是 b：b..e
    expect(selected()).toEqual(['b', 'c', 'd', 'e'])

    click(2, { ctrlKey: true }) // 取消 c，并把锚点移到 c
    expect(selected()).toEqual(['b', 'd', 'e'])
    click(4, { shiftKey: true, ctrlKey: true }) // c..e 并入现有
    expect(selected()).toEqual(['b', 'c', 'd', 'e'])
  })

  it('multiple + Shift：范围跳过 disabled / selectable:false 节点', () => {
    const data = JSON.stringify([
      { key: 'a', label: 'a' },
      { key: 'b', label: 'b', disabled: true },
      { key: 'c', label: 'c', selectable: false },
      { key: 'd', label: 'd' },
    ])
    const el = mount({ multiple: '', data })
    rows(el)[0]!.click()
    rows(el)[3]!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    expect(JSON.parse(el.getAttribute('selected') ?? '[]')).toEqual(['a', 'd'])
  })

  it('multiple + Shift+↑/↓：键盘按可见顺序扩选；Ctrl+Shift 并入', () => {
    const data = JSON.stringify(['a', 'b', 'c', 'd', 'e'].map((key) => ({ key, label: key })))
    const el = mount({ multiple: '', data })
    const press = (row: number, key: string, mods: KeyboardEventInit = {}): void => {
      rows(el)[row]!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...mods }))
    }
    const selected = (): string[] => JSON.parse(el.getAttribute('selected') ?? '[]')

    press(0, 'ArrowDown', { shiftKey: true })
    expect(selected()).toEqual(['a', 'b'])
    press(1, 'ArrowDown', { shiftKey: true })
    expect(selected()).toEqual(['a', 'b', 'c'])

    // Ctrl 点 d 追加（锚点移到 d），Ctrl+Shift+↑ 从 d 扩到 c，并入为 a..d
    rows(el)[3]!.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
    press(3, 'ArrowUp', { shiftKey: true, ctrlKey: true })
    expect(selected()).toEqual(['a', 'b', 'c', 'd'])
  })

  it('multiple + Shift+↑/↓：整树 selectable=false 时不选，目标 selectable:false 不入选', () => {
    const el = mount({ multiple: '', selectable: 'false' })
    rows(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, shiftKey: true }))
    expect(el.getAttribute('selected')).toBeNull()
  })

  it('multiple + Shift+↑/↓：范围跳过 selectable:false，后续可选节点仍可入选', () => {
    const data = JSON.stringify([
      { key: 'a', label: 'a' },
      { key: 'b', label: 'b', selectable: false },
      { key: 'c', label: 'c' },
    ])
    const el = mount({ multiple: '', data })
    rows(el)[0]!.click()
    rows(el)[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, shiftKey: true }))
    expect(JSON.parse(el.getAttribute('selected') ?? '[]')).toEqual(['a', 'c'])
  })

  it('multiple + Shift：折叠子树不参与可见范围', () => {
    const data = JSON.stringify([
      {
        key: 'a',
        label: 'a',
        children: [
          { key: 'a-1', label: 'a-1' },
          { key: 'a-2', label: 'a-2' },
        ],
      },
      { key: 'b', label: 'b' },
      { key: 'c', label: 'c' },
    ])
    const el = mount({ multiple: '', data })
    rows(el)[0]!.click()
    rows(el)[2]!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    expect(JSON.parse(el.getAttribute('selected') ?? '[]')).toEqual(['a', 'b', 'c'])
  })
})

describe('OASTree 树内过滤（filter / filter-highlight / filterNode）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const BIG = JSON.stringify([
    {
      key: 'fe',
      label: '前端',
      children: [
        { key: 'react', label: 'React' },
        { key: 'vue', label: 'Vue' },
      ],
    },
    { key: 'be', label: '后端', children: [{ key: 'node', label: 'Node' }] },
  ])

  it('filter：命中节点 + 祖先保留，未展开也显示路径', () => {
    const el = mount({ filter: 'React', data: BIG })
    expect(labels(el)).toBe('前端|React')
    expect(el.shadowRoot!.textContent).not.toContain('Vue')
  })

  it('filter：命中父级时含全部后代；不依赖 expanded', () => {
    const el = mount({ filter: '前端', data: BIG })
    expect(labels(el)).toBe('前端|React|Vue')
  })

  it('filter：清除词恢复全量树；无命中显示空态', () => {
    const el = mount({ filter: 'zzz', data: BIG })
    expect(rows(el).length).toBe(0)
    const empty = el.shadowRoot!.querySelector<HTMLElement>('.empty')!
    expect(empty.hidden).toBe(false)
    el.removeAttribute('filter')
    expect(labels(el)).toBe('前端|后端')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.empty')!.hidden).toBe(true)
  })

  it('filter-highlight：默认 label 文本命中片段包 <mark>', () => {
    const el = mount({ filter: 're', 'filter-highlight': '', data: BIG })
    const marks = el.shadowRoot!.querySelectorAll('mark')
    expect(marks.length, 'React 一处命中（re → Re）').toBe(1)
    expect([...marks].some((m) => m.textContent === 'Re')).toBe(true)
  })

  it('filterNode 自定义过滤函数：与关键词无关', () => {
    const el = mount({ filter: 'x', data: BIG })
    el.filterNode = (label: string) => label === 'Vue'
    el.setAttribute('filter', 'x')
    expect(labels(el)).toBe('前端|Vue')
  })
})

describe('OASTree 懒加载（lazy / load / 失败重试）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const LAZY_DATA = JSON.stringify([
    { key: 'a', label: '节点 A', children: [{ key: 'a-1', label: '子节点 1' }] },
    { key: 'b', label: '节点 B' },
    { key: 'c', label: '节点 C', isLeaf: true },
  ])

  it('lazy：未加载节点显示展开按钮，isLeaf 不显示', () => {
    const el = mount({ lazy: '', data: LAZY_DATA })
    expect(toggles(el).length).toBe(2) // a(有 children) + b(未加载)
    const plain = mount({ data: LAZY_DATA })
    expect(toggles(plain).length).toBe(1)
  })

  it('lazy：展开未加载节点派发 oas-load、显示 loading，回填后子节点可见', () => {
    const el = mount({ lazy: '', data: LAZY_DATA })
    let loadDetail: unknown
    el.addEventListener('oas-load', (e: Event) => (loadDetail = (e as CustomEvent).detail))
    toggles(el)[1]!.click() // b
    expect(loadDetail).toEqual({ key: 'b' })
    expect(expandedOf(el)).toEqual(['b'])
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part="spinner"]')
    expect(spinner!.getAttribute('aria-label')).toBe('加载中…')

    const loaded = JSON.stringify([
      { key: 'a', label: '节点 A', children: [{ key: 'a-1', label: '子节点 1' }] },
      { key: 'b', label: '节点 B', children: [{ key: 'b-1', label: '子节点 b-1' }] },
      { key: 'c', label: '节点 C', isLeaf: true },
    ])
    el.setAttribute('data', loaded)
    expect(el.shadowRoot!.querySelector('[part="spinner"]')).toBeNull()
    expect(el.shadowRoot!.textContent).toContain('子节点 b-1')
  })

  it('load 属性回调触发（与 oas-load 事件并存）', () => {
    const el = mount({ lazy: '', data: LAZY_DATA })
    let viaProp: unknown
    let viaEvent = 0
    el.load = (payload) => {
      viaProp = payload
    }
    el.addEventListener('oas-load', () => viaEvent++)
    toggles(el)[1]!.click()
    expect(viaProp).toEqual({ key: 'b' })
    expect(viaEvent).toBe(1)
  })

  it('load 返回 Promise reject：清 loading、回滚 expanded、派发 oas-load-error、再点重试', async () => {
    const el = mount({ lazy: '', data: LAZY_DATA })
    el.load = () => Promise.reject(new Error('网络错误'))
    let errDetail: unknown
    el.addEventListener('oas-load-error', (e: Event) => (errDetail = (e as CustomEvent).detail))
    toggles(el)[1]!.click()
    await flushMicro()
    await flushMicro()
    expect(el.shadowRoot!.querySelector('[part="spinner"]')).toBeNull()
    expect(expandedOf(el)).toEqual([])
    expect(errDetail).toEqual({ key: 'b', error: '网络错误' })
    // 恢复可点 → 重试再次触发加载
    el.load = () => undefined
    let loaded = 0
    el.addEventListener('oas-load', () => loaded++)
    toggles(el)[1]!.click()
    expect(loaded).toBe(1)
  })

  it('load 同步抛错同样走失败回滚', () => {
    const el = mount({ lazy: '', data: LAZY_DATA })
    el.load = () => {
      throw new Error('boom')
    }
    toggles(el)[1]!.click()
    expect(expandedOf(el)).toEqual([])
  })

  it('已加载节点（有 children）展开不触发 oas-load', () => {
    const el = mount({ lazy: '', data: LAZY_DATA })
    let fired = 0
    el.addEventListener('oas-load', () => fired++)
    toggles(el)[0]!.click()
    expect(fired).toBe(0)
    expect(expandedOf(el)).toEqual(['a'])
  })
})

describe('OASTree 命令式方法（expandAll / collapseAll / expand / collapse）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('expandAll / collapseAll：写 expanded JSON 数组', () => {
    const el = mount({ data: CASCADE_DATA })
    el.expandAll()
    expect(expandedOf(el)).toEqual(['a'])
    expect(labels(el)).toContain('子节点 1')
    el.collapseAll()
    expect(expandedOf(el)).toEqual([])
    expect(labels(el)).toBe('节点 A|节点 B')
  })

  it('expand(keys) / collapse(keys)：按 key 集操作', () => {
    const data = JSON.stringify([
      { key: 'a', label: 'A', children: [{ key: 'a-1', label: 'A1' }] },
      { key: 'b', label: 'B', children: [{ key: 'b-1', label: 'B1' }] },
    ])
    const el = mount({ data })
    el.expand(['a', 'b'])
    expect(expandedOf(el)).toEqual(['a', 'b'])
    el.collapse(['a'])
    expect(expandedOf(el)).toEqual(['b'])
  })
})

describe('OASTree field-names / tree-lines / empty', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('field-names：key/label/children/disabled/isLeaf 别名归一', () => {
    const data = JSON.stringify([
      {
        id: 'dept',
        name: '部门',
        subs: [
          { id: 'alice', name: 'Alice' },
          { id: 'bob', name: 'Bob', off: true },
        ],
      },
    ])
    const el = mount({
      data,
      'field-names': '{"key":"id","label":"name","children":"subs","disabled":"off","isLeaf":"leaf"}',
    })
    expect(labels(el)).toBe('部门')
    toggles(el)[0]!.click()
    expect(labels(el)).toBe('部门|Alice|Bob')
    expect(rows(el)[2]!.getAttribute('data-disabled')).toBe('true')
    // 字段别名通道同样传导禁用语义（acc.disabledOf 归一后与显式 disabled 同路径）
    expect(rows(el)[2]!.getAttribute('aria-disabled')).toBe('true')
    expect(rows(el)[1]!.hasAttribute('aria-disabled')).toBe(false)
    rows(el)[1]!.click()
    expect(el.getAttribute('selected')).toBe('alice')
  })

  it('field-names 动态切换 disabled 映射：aria-disabled 按新字段重算，已选中/已展开节点状态保持', () => {
    const data = JSON.stringify([
      {
        key: 'p',
        label: '父',
        disabled: true,
        locked: false,
        children: [
          { key: 'c1', label: '子1', disabled: false, locked: true },
          { key: 'c2', label: '子2', disabled: true, locked: false },
        ],
      },
      { key: 'leaf', label: '叶子', disabled: true, locked: false },
    ])
    const el = mount({ checkable: '', expanded: '["p"]', selected: 'leaf', data })
    const rowOf = (key: string) => rows(el).find((r) => r.getAttribute('data-key') === key)!
    const boxOf = (key: string) => rowOf(key).querySelector<HTMLInputElement>('input[type="checkbox"]')!

    // 初始按默认 disabled 字段：p / c2 / leaf 置灰，c1 可用
    expect(rowOf('p').getAttribute('aria-disabled')).toBe('true')
    expect(rowOf('c1').hasAttribute('aria-disabled')).toBe(false)
    expect(rowOf('c2').getAttribute('aria-disabled')).toBe('true')
    expect(rowOf('leaf').getAttribute('aria-disabled')).toBe('true')
    expect(rowOf('leaf').getAttribute('aria-selected')).toBe('true')
    expect(rowOf('p').querySelector('[part="toggle"]')!.getAttribute('aria-expanded')).toBe('true')

    // 运行时改映射到 locked：原 disabled:true 但 locked:false 的节点恢复可用（移除而非残留）
    el.setAttribute('field-names', '{"disabled":"locked"}')
    expect(rowOf('p').hasAttribute('aria-disabled')).toBe(false)
    expect(rowOf('p').getAttribute('data-disabled')).toBe('false')
    expect(rowOf('c2').hasAttribute('aria-disabled')).toBe(false)
    expect(rowOf('c2').getAttribute('data-disabled')).toBe('false')
    expect(rowOf('leaf').hasAttribute('aria-disabled')).toBe(false)
    expect(rowOf('leaf').getAttribute('data-disabled')).toBe('false')
    // 新映射 locked:true 的节点置灰
    expect(rowOf('c1').getAttribute('aria-disabled')).toBe('true')
    expect(rowOf('c1').getAttribute('data-disabled')).toBe('true')
    expect(boxOf('c1').disabled).toBe(true)
    expect(boxOf('c2').disabled).toBe(false)
    // 已展开 / 已选中状态不随映射切换丢失
    expect(rowOf('p').querySelector('[part="toggle"]')!.getAttribute('aria-expanded')).toBe('true')
    expect(expandedOf(el)).toEqual(['p'])
    expect(rowOf('leaf').getAttribute('aria-selected')).toBe('true')
    expect(el.getAttribute('selected')).toBe('leaf')

    // 恢复可用的节点可真实点选；新映射禁用的节点点击不选中
    rowOf('p').click()
    expect(el.getAttribute('selected')).toBe('p')
    rowOf('c2').click()
    expect(el.getAttribute('selected')).toBe('c2')
    rowOf('c1').click()
    expect(el.getAttribute('selected')).toBe('c2')

    // 切回空映射（回落默认 disabled 字段）恢复原始禁用分布
    el.setAttribute('field-names', '{}')
    expect(rowOf('p').getAttribute('aria-disabled')).toBe('true')
    expect(rowOf('c1').hasAttribute('aria-disabled')).toBe(false)
    expect(rowOf('c2').getAttribute('aria-disabled')).toBe('true')
    expect(boxOf('c1').disabled).toBe(false)
    expect(boxOf('c2').disabled).toBe(true)
  })

  it('tree-lines：深度 > 0 的行渲染缩进占位（引导线容器）', () => {
    const el = mount({ 'tree-lines': '', expanded: '["a"]', data: CASCADE_DATA })
    const a = rows(el)[0]!
    expect(a.querySelectorAll('.indent').length).toBe(0)
    const a1 = rows(el)[1]!
    expect(a1.querySelectorAll('.indent').length).toBe(1)
    const a2 = rows(el)[2]!
    expect(a2.querySelectorAll('.indent').length).toBe(1)
    // 非 tree-lines 时占位仍存在（行结构稳定）
    const plain = mount({ expanded: '["a"]', data: CASCADE_DATA })
    expect(plain.shadowRoot!.querySelectorAll('[part="row"] .indent').length, '两个子行各一个缩进占位').toBe(2)
  })

  it('空数据 / empty 属性 / template[slot=empty] 空态', () => {
    const el = mount({ empty: '树是空的', data: '[]' })
    const empty = el.shadowRoot!.querySelector<HTMLElement>('.empty')!
    expect(empty.hidden).toBe(false)
    expect(empty.textContent).toBe('树是空的')

    const withSlot = new OASTree()
    withSlot.setAttribute('data', '[]')
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'empty')
    tpl.innerHTML = '<i class="custom-empty">无节点</i>'
    withSlot.appendChild(tpl)
    document.body.appendChild(withSlot)
    expect(withSlot.shadowRoot!.querySelectorAll('.empty .custom-empty').length).toBe(1)
  })
})

describe('OASTree 拖拽（draggable + allowDrop/allowDrag 守卫）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function rect100(): DOMRect {
    return {
      top: 0,
      bottom: 100,
      left: 0,
      right: 100,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    } as DOMRect
  }

  function dropEvent(type: string, clientY: number): MouseEvent {
    return new MouseEvent(type, { bubbles: true, cancelable: true, clientY })
  }

  it('draggable：插入线/落点背景支持 CSS 变量覆盖', () => {
    const el = mount({ draggable: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('--oas-tree-drop-line-color')
    expect(css).toContain('--oas-tree-drop-line-thickness')
    expect(css).toContain('--oas-tree-drop-inner-bg')
  })

  it('draggable：before/after/inner 三种落点均派发 oas-node-drop', () => {
    const el = mount({ draggable: '', expanded: '["a"]', data: CASCADE_DATA })
    const r = rows(el) // a, a-1, a-2, b
    const details: unknown[] = []
    el.addEventListener('oas-node-drop', (e: Event) => details.push((e as CustomEvent).detail))

    // 用无祖先关系的 b → a-1（before）验证落点；a → a-1 属父拖入直接子节点，已被防成环硬守卫拒绝
    r[3]!.dispatchEvent(dropEvent('dragstart', 0))
    r[1]!.getBoundingClientRect = () => rect100()
    r[1]!.dispatchEvent(dropEvent('dragover', 10))
    expect(r[1]!.classList.contains('drop-before')).toBe(true)
    r[1]!.dispatchEvent(dropEvent('drop', 10))
    expect(details[0]).toEqual({ dragKey: 'b', dropKey: 'a-1', position: 'before' })

    r[3]!.dispatchEvent(dropEvent('dragstart', 0))
    r[0]!.getBoundingClientRect = () => rect100()
    r[0]!.dispatchEvent(dropEvent('dragover', 50))
    expect(r[0]!.classList.contains('drop-inner')).toBe(true)
    r[0]!.dispatchEvent(dropEvent('drop', 50))
    expect(details[1]).toEqual({ dragKey: 'b', dropKey: 'a', position: 'inner' })
  })

  it('allowDrop 守卫：返回 false 拒绝落点（无插入线、不派发）', () => {
    const el = mount({ draggable: '', expanded: '["a"]', data: CASCADE_DATA })
    el.allowDrop = ({ dropKey }) => dropKey !== 'a'
    const details: unknown[] = []
    el.addEventListener('oas-node-drop', (e: Event) => details.push((e as CustomEvent).detail))
    const r = rows(el) // a, a-1, a-2, b
    // 允许落 b（不可展开 → after 落点）
    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    r[3]!.getBoundingClientRect = () => rect100()
    r[3]!.dispatchEvent(dropEvent('dragover', 90))
    expect(r[3]!.classList.contains('drop-after')).toBe(true)
    r[3]!.dispatchEvent(dropEvent('drop', 90))
    expect(details[0]).toEqual({ dragKey: 'a', dropKey: 'b', position: 'after' })

    // 拒绝落 a
    r[1]!.dispatchEvent(dropEvent('dragstart', 0))
    r[0]!.getBoundingClientRect = () => rect100()
    r[0]!.dispatchEvent(dropEvent('dragover', 50))
    expect(r[0]!.classList.contains('drop-inner')).toBe(false)
    r[0]!.dispatchEvent(dropEvent('drop', 50))
    expect(details.length).toBe(1)
  })

  it('allowDrag 守卫：返回 false 节点不可拖拽（dragstart 不生效）', () => {
    const el = mount({ draggable: '', data: CASCADE_DATA })
    el.allowDrag = (node) => node.key !== 'b'
    el.setAttribute('data', el.getAttribute('data')!) // 守卫在 render 时生效 → 重刷重建行
    const r = rows(el)
    // b 被禁拖：dragstart 无 dragKey → 拖到 a 不出现落点、不派发
    const details: unknown[] = []
    el.addEventListener('oas-node-drop', (e: Event) => details.push((e as CustomEvent).detail))
    r[1]!.dispatchEvent(dropEvent('dragstart', 0))
    r[0]!.getBoundingClientRect = () => rect100()
    r[0]!.dispatchEvent(dropEvent('dragover', 50))
    expect(r[0]!.classList.contains('drop-inner')).toBe(false)
    // a 可拖：dragstart 生效 → 落到 b（after）
    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    r[1]!.getBoundingClientRect = () => rect100()
    r[1]!.dispatchEvent(dropEvent('dragover', 90))
    expect(r[1]!.classList.contains('drop-after')).toBe(true)
    r[1]!.dispatchEvent(dropEvent('drop', 90))
    expect(details[0]).toEqual({ dragKey: 'a', dropKey: 'b', position: 'after' })
  })

  it('防成环硬守卫：父拖入直接子节点（inner）与孙节点（before/after/inner）不派发事件、无插入线且清理旧标记', () => {
    const deepData = JSON.stringify([
      {
        key: 'a',
        label: '节点 A',
        children: [
          {
            key: 'a1',
            label: '子节点 A1',
            children: [
              {
                key: 'a11',
                label: '孙节点 A11',
                children: [{ key: 'a111', label: '曾孙节点 A111' }],
              },
            ],
          },
        ],
      },
      { key: 'b', label: '节点 B' },
    ])
    const el = mount({ draggable: '', expanded: '["a","a1","a11"]', data: deepData })
    const r = rows(el) // a, a1, a11, a111, b
    for (const row of r) row.getBoundingClientRect = () => rect100()
    const dragOvers: unknown[] = []
    const drops: unknown[] = []
    el.addEventListener('oas-node-dragover', (e: Event) => dragOvers.push((e as CustomEvent).detail))
    el.addEventListener('oas-node-drop', (e: Event) => drops.push((e as CustomEvent).detail))

    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    // 先落到合法兄弟节点 b（after）产生插入线
    r[4]!.dispatchEvent(dropEvent('dragover', 90))
    expect(r[4]!.classList.contains('drop-after')).toBe(true)
    expect(dragOvers).toHaveLength(1)

    // 父拖入直接子节点 a1（inner）
    r[1]!.dispatchEvent(dropEvent('dragover', 50))
    expect(r[4]!.classList.contains('drop-after')).toBe(false)
    expect(r[1]!.classList.contains('drop-inner')).toBe(false)
    // 父拖入孙节点 a11（before / inner / after）
    r[2]!.dispatchEvent(dropEvent('dragover', 10))
    expect(r[2]!.classList.contains('drop-before')).toBe(false)
    r[2]!.dispatchEvent(dropEvent('dragover', 50))
    expect(r[2]!.classList.contains('drop-inner')).toBe(false)
    r[2]!.dispatchEvent(dropEvent('dragover', 90))
    expect(r[2]!.classList.contains('drop-after')).toBe(false)
    expect(dragOvers).toHaveLength(1)

    r[2]!.dispatchEvent(dropEvent('drop', 50))
    expect(drops).toHaveLength(0)
    expect(r[0]!.classList.contains('dragging')).toBe(true)
    r[0]!.dispatchEvent(dropEvent('dragend', 0))
    expect(r[0]!.classList.contains('dragging')).toBe(false)
    expect(el.shadowRoot!.querySelectorAll('.drop-before, .drop-after, .drop-inner')).toHaveLength(0)
  })

  it('防成环硬守卫优先于 allowDrop：宿主恒放行时拖到自身/直接子节点/孙节点仍被拒绝', () => {
    const deepData = JSON.stringify([
      {
        key: 'a',
        label: '节点 A',
        children: [
          {
            key: 'a1',
            label: '子节点 A1',
            children: [{ key: 'a11', label: '孙节点 A11' }],
          },
        ],
      },
      { key: 'b', label: '节点 B' },
    ])
    const el = mount({ draggable: '', expanded: '["a","a1"]', data: deepData })
    const allowDrop = vi.fn(() => true)
    el.allowDrop = allowDrop
    const r = rows(el) // a, a1, a11, b
    for (const row of r) row.getBoundingClientRect = () => rect100()
    const drops: unknown[] = []
    el.addEventListener('oas-node-drop', (e: Event) => drops.push((e as CustomEvent).detail))

    for (const target of [r[0]!, r[1]!, r[2]!]) {
      r[0]!.dispatchEvent(dropEvent('dragstart', 0))
      target.dispatchEvent(dropEvent('dragover', 50))
      target.dispatchEvent(dropEvent('drop', 50))
      r[0]!.dispatchEvent(dropEvent('dragend', 0))
    }
    expect(drops).toHaveLength(0)
    // 成环落点走内置硬守卫，无需咨询宿主 allowDrop
    expect(allowDrop).not.toHaveBeenCalled()
  })

  it('防成环硬守卫不误伤合法落点：兄弟 before/after、无关节点 inner、根空白处正常派发', () => {
    const deepData = JSON.stringify([
      {
        key: 'a',
        label: '节点 A',
        children: [
          {
            key: 'a1',
            label: '子节点 A1',
            children: [{ key: 'a11', label: '孙节点 A11' }],
          },
        ],
      },
      { key: 'b', label: '节点 B', children: [{ key: 'b1', label: '子节点 B1' }] },
    ])
    const el = mount({ draggable: '', expanded: '["a","a1","b"]', data: deepData })
    const r = rows(el) // a, a1, a11, b, b1
    for (const row of r) row.getBoundingClientRect = () => rect100()
    const drops: unknown[] = []
    el.addEventListener('oas-node-drop', (e: Event) => drops.push((e as CustomEvent).detail))

    // 拖到兄弟节点 b（before / after）
    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    r[3]!.dispatchEvent(dropEvent('dragover', 10))
    expect(r[3]!.classList.contains('drop-before')).toBe(true)
    r[3]!.dispatchEvent(dropEvent('drop', 10))
    expect(drops[0]).toEqual({ dragKey: 'a', dropKey: 'b', position: 'before' })

    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    r[3]!.dispatchEvent(dropEvent('dragover', 90))
    expect(r[3]!.classList.contains('drop-after')).toBe(true)
    r[3]!.dispatchEvent(dropEvent('drop', 90))
    expect(drops[1]).toEqual({ dragKey: 'a', dropKey: 'b', position: 'after' })

    // 孙节点拖到无关节点 b（inner）
    r[2]!.dispatchEvent(dropEvent('dragstart', 0))
    r[3]!.dispatchEvent(dropEvent('dragover', 50))
    expect(r[3]!.classList.contains('drop-inner')).toBe(true)
    r[3]!.dispatchEvent(dropEvent('drop', 50))
    expect(drops[2]).toEqual({ dragKey: 'a11', dropKey: 'b', position: 'inner' })

    // 父节点拖到根空白处（dropKey: ''）
    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    const tree = el.shadowRoot!.querySelector<HTMLElement>('.tree')!
    tree.dispatchEvent(dropEvent('dragover', 0))
    expect(tree.classList.contains('drop-inner')).toBe(true)
    tree.dispatchEvent(dropEvent('drop', 0))
    expect(drops[3]).toEqual({ dragKey: 'a', dropKey: '', position: 'inner' })
  })

  it('dragend 清空拖拽反馈标记', () => {
    const el = mount({ draggable: '', expanded: '["a"]', data: CASCADE_DATA })
    const r = rows(el)
    // 用无祖先关系的 b → a-1（before）验证标记清理（a → a-1 会被防成环硬守卫拒绝）
    r[3]!.dispatchEvent(dropEvent('dragstart', 0))
    r[1]!.getBoundingClientRect = () => rect100()
    r[1]!.dispatchEvent(dropEvent('dragover', 10))
    expect(r[1]!.classList.contains('drop-before')).toBe(true)
    r[3]!.dispatchEvent(dropEvent('dragend', 0))
    expect(r[1]!.classList.contains('drop-before')).toBe(false)
  })

  it('拖到根容器空白处派发 oas-node-drop（dropKey 为空，inner）', () => {
    const el = mount({ draggable: '', data: CASCADE_DATA })
    const r = rows(el)
    let detail: unknown
    el.addEventListener('oas-node-drop', (e: Event) => (detail = (e as CustomEvent).detail))
    r[0]!.dispatchEvent(dropEvent('dragstart', 0))
    const tree = el.shadowRoot!.querySelector<HTMLElement>('.tree')!
    tree.dispatchEvent(dropEvent('dragover', 0))
    expect(tree.classList.contains('drop-inner')).toBe(true)
    tree.dispatchEvent(dropEvent('drop', 0))
    expect(detail).toEqual({ dragKey: 'a', dropKey: '', position: 'inner' })
  })
})

const BIG_DATA = JSON.stringify(
  Array.from({ length: 100 }, (_, i) => ({
    key: `n${i}`,
    label: `节点 ${i}`,
    ...(i % 10 === 0 ? { children: [{ key: `n${i}-c`, label: `子节点 ${i}-c` }] } : {}),
  })),
)

function virtualRows(el: OASTree): HTMLElement[] {
  const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
  return [...vlist.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[]
}

const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

describe('OASTree 虚拟化', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('height 开启虚拟化：仅渲染可见窗口行', () => {
    const el = mount({ height: '200', 'row-height': '32', data: BIG_DATA })
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list') as HTMLElement
    expect(vlist.hidden).toBe(false)
    expect((el.shadowRoot!.querySelector('.tree') as HTMLElement).hidden).toBe(true)
    expect(virtualRows(el).length).toBe(11) // ceil(200/32)=7 + buffer 4
    expect(virtualRows(el)[0]!.textContent).toContain('节点 0')
  })

  it('虚拟化：vlist 视口不携带 tabindex（tree 行自有 roving tabindex，经公共契约关闭视口聚焦）', () => {
    const el = mount({ height: '200', 'row-height': '32', data: BIG_DATA })
    const vp = el
      .shadowRoot!.querySelector('oas-virtual-list')!
      .shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(vp.getAttribute('tabindex')).toBeNull()
  })

  it('虚拟化下点击展开按钮写入 JSON 数组 expanded', () => {
    const el = mount({ height: '200', 'row-height': '32', data: BIG_DATA })
    const toggle = virtualRows(el)[0]!.querySelector<HTMLButtonElement>('.toggle')!
    toggle.click()
    expect(expandedOf(el)).toEqual(['n0'])
    expect(virtualRows(el)[1]!.textContent).toContain('子节点 0-c')
  })

  it('虚拟化：滚动后窗口重算且展开状态保持', async () => {
    const el = mount({ height: '100', 'row-height': '32', data: BIG_DATA, expanded: '["n0"]' })
    const vp = el
      .shadowRoot!.querySelector('oas-virtual-list')!
      .shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    vp.scrollTop = 320
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(virtualRows(el)[0]!.textContent).toContain('节点 5')
    expect(expandedOf(el)).toEqual(['n0'])
  })

  it('虚拟化：checkable 勾选写回 checked 数组并恢复', () => {
    const el = mount({ height: '200', 'row-height': '32', checkable: '', data: BIG_DATA })
    const box = virtualRows(el)[0]!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    checkBox(el, box, true)
    expect(checkedOf(el)).toEqual(['n0', 'n0-c'])
    const rebuilt = virtualRows(el)[0]!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    expect(rebuilt.checked).toBe(true)
  })

  it('height 移除后回退全量渲染', () => {
    const el = mount({ height: '200', 'row-height': '32', data: BIG_DATA })
    el.removeAttribute('height')
    expect(rows(el).length).toBe(100)
    expect((el.shadowRoot!.querySelector('oas-virtual-list') as HTMLElement).hidden).toBe(true)
  })

  it('scrollTo(key)：虚拟模式滚动视口到目标行', async () => {
    const el = mount({ height: '200', 'row-height': '32', data: BIG_DATA })
    el.scrollTo('n80')
    await flushMicro()
    const vp = el
      .shadowRoot!.querySelector('oas-virtual-list')!
      .shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    // 视口滚向 n80 所在位置（窗口 buffer 影响精确上限，断言已大幅下滚）
    expect(vp.scrollTop).toBeGreaterThan(2000)
  })
})

describe('OASTree 键盘 roving（↑↓ 移动 / → 展开 / ← 收起 / Home / End）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function press(el: OASTree, rowIndex: number, key: string): void {
    rows(el)[rowIndex]!.focus()
    rows(el)[rowIndex]!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true }))
  }

  it('方向键 ↓ 移动 roving 焦点（tabindex 随行）', () => {
    const el = mount({ data: CASCADE_DATA })
    press(el, 0, 'ArrowDown')
    expect(rows(el)[1]!.tabIndex).toBe(0)
    expect(rows(el)[0]!.tabIndex).toBe(-1)
  })

  it('→ 展开节点、← 收起节点', () => {
    const el = mount({ data: CASCADE_DATA })
    press(el, 0, 'ArrowRight')
    expect(expandedOf(el)).toEqual(['a'])
    press(el, 0, 'ArrowLeft')
    expect(expandedOf(el)).toEqual([])
  })

  it('RTL 镜像：← 展开节点、→ 收起节点', () => {
    const el = mount({ data: CASCADE_DATA, dir: 'rtl' })
    press(el, 0, 'ArrowLeft')
    expect(expandedOf(el)).toEqual(['a'])
    press(el, 0, 'ArrowRight')
    expect(expandedOf(el)).toEqual([])
  })

  it('Home / End 跳到首尾行', () => {
    const el = mount({ expanded: '["a"]', data: CASCADE_DATA }) // a, a-1, a-2, b
    press(el, 0, 'End')
    expect(rows(el)[3]!.tabIndex).toBe(0)
    press(el, 3, 'Home')
    expect(rows(el)[0]!.tabIndex).toBe(0)
  })

  it('Space 勾选（checkable）/ Enter 选中', () => {
    const el = mount({ checkable: '', data: CASCADE_DATA }) // a, b
    press(el, 1, ' ')
    expect(checkedOf(el)).toEqual(['b'])
    press(el, 0, 'Enter')
    expect(el.getAttribute('selected')).toBe('a')
  })
})

describe('OASTree 声明式数据通道 / 水合 / 自定义渲染 / 目录', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('property 赋值 data 单向反射 attribute；getter 返回解析数组', () => {
    const el = new OASTree()
    document.body.appendChild(el)
    const data = [{ key: 'a', label: '属性节点' }]
    el.data = data
    expect(el.getAttribute('data')).toBe(JSON.stringify(data))
    expect(rows(el)[0]!.textContent).toContain('属性节点')
    expect(el.data).toEqual(data)
  })

  it('非法 JSON data 容错为空树', () => {
    const el = new OASTree()
    el.setAttribute('data', '[{bad json')
    document.body.appendChild(el)
    expect(rows(el).length).toBe(0)
  })

  it('真水合：DSD 快照接管，交互恢复', () => {
    const snap = new OASTree()
    snap.shadowRoot!.innerHTML = `
      <meta data-oas-ssr="oas-tree" data-oas-ssr-v="1">
      <style>.probe-style { color: red; }</style>
      <div class="tree" part="tree" role="tree"></div>
      <oas-virtual-list part="virtual" hidden></oas-virtual-list>
      <div class="empty" part="empty" hidden></div>`
    const treeRef = snap.shadowRoot!.querySelector('.tree')
    document.body.appendChild(snap)
    expect(snap.shadowRoot!.querySelector('style')).toBeNull()
    expect(snap.shadowRoot!.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1)
    expect(readShadowStyleText(snap.shadowRoot!)).toContain('.probe-style { color: red; }')
    expect(snap.shadowRoot!.querySelector('.tree')).toBe(treeRef)
    expect(snap.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    snap.setAttribute('data', JSON.stringify([{ key: 'a', label: '水合节点' }]))
    expect(rows(snap)[0]!.textContent).toContain('水合节点')
    let detail: unknown
    snap.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    rows(snap)[0]!.click()
    expect(detail).toEqual({ key: 'a', selected: true, selectedIds: ['a'] })
  })

  function tpl(slot: string, html: string): HTMLTemplateElement {
    const t = document.createElement('template')
    t.setAttribute('slot', slot)
    t.innerHTML = html
    return t
  }

  it('template[slot="node"]：骨架克隆 + [data-node-label] 绑定', () => {
    const el = mount()
    el.appendChild(tpl('node', '<svg class="glyph"></svg><span data-node-label></span>'))
    el.setAttribute('data', el.getAttribute('data')!)
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part="row"] .label')!
    expect(label.querySelectorAll('svg.glyph').length).toBe(1)
    expect(label.querySelector('[data-node-label]')!.textContent).toBe('节点 A')
  })

  it('oas-node-render：每行派发 { node, element }', () => {
    const el = mount()
    const details: Array<{ node: TreeNode; element: HTMLElement }> = []
    el.addEventListener('oas-node-render', (e: Event) => details.push((e as CustomEvent).detail as never))
    el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.click()
    expect(details.length).toBe(3)
    expect(details[0]!.node.key).toBe('a')
    expect(details[0]!.element.classList.contains('label')).toBe(true)
  })

  it('无 template 时 label 回落纯文本；toggle 模板替换默认箭头', () => {
    const el = mount()
    expect(rows(el)[0]!.querySelector('.label')!.textContent).toBe('节点 A')
    el.appendChild(tpl('toggle', '<svg class="chev"></svg>'))
    el.setAttribute('data', el.getAttribute('data')!)
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!
    expect(toggle.querySelectorAll('svg.chev').length).toBe(1)
    expect(toggle.textContent!.includes('›')).toBe(false)
  })

  it('目录模式：文件夹/文件图标随展开切换，懒加载未加载视为文件夹', () => {
    const dirData = JSON.stringify([
      {
        key: 'src',
        label: 'src',
        children: [{ key: 'index.ts', label: 'index.ts', isLeaf: true }],
      },
      { key: 'package.json', label: 'package.json', isLeaf: true },
    ])
    const el = mount({ directory: '', data: dirData })
    const kind = (i: number): string | null =>
      rows(el)[i]!.querySelector('[part="node-icon"]')?.getAttribute('data-kind') ?? null
    expect(kind(0)).toBe('folder')
    expect(kind(1)).toBe('file')
    rows(el)[0]!.querySelector<HTMLElement>('[part="toggle"]')!.click()
    expect(kind(0)).toBe('folder-open')
    expect(rows(el)[1]!.querySelector('[part="node-icon"]')?.getAttribute('data-kind')).toBe('file')
  })

  it('label 防压扁：.label 显式 flex:1 1 auto + min-width（普通与虚拟两路）', () => {
    const el = mount()
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toMatch(/\.label\s*\{[^}]*flex:\s*1\s+1\s+auto/)
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
    const vStyle = vlist.shadowRoot!.querySelector('style[data-oas-tree-rows]')!.textContent!
    expect(vStyle).toMatch(/\.label\s*\{[^}]*flex:\s*1\s+1\s+auto/)
  })

  it('虚拟化下自定义节点模板同样生效', () => {
    const el = mount({ height: '200', 'row-height': '32', data: BIG_DATA })
    el.appendChild(tpl('node', '<span data-node-label></span>'))
    el.setAttribute('data', el.getAttribute('data')!)
    const label = virtualRows(el)[0]!.querySelector<HTMLElement>('.label')!
    expect(label.querySelector('[data-node-label]')!.textContent).toContain('节点')
  })
})

describe('OASTree 节点重命名（can-rename / 双击 or F2 内联编辑）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** 模拟双击 label：同 key 500ms 窗口内的两次 click（改造为组件手工判定双击） */
  function dblClickLabel(el: OASTree, rowIndex: number): void {
    const fire = (): void => {
      const label = rows(el)[rowIndex]!.querySelector<HTMLElement>('.label')!
      label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    }
    fire()
    fire() // 第二次仍取重建后同 key 行
  }

  function renameInputOf(el: OASTree): HTMLInputElement | null {
    return el.shadowRoot!.querySelector<HTMLInputElement>('input.rename-input')
  }

  it('can-rename 缺省关：双击 label 不进编辑态（无输入框、仍普通选中）', () => {
    const el = mount({ data: CASCADE_DATA })
    dblClickLabel(el, 0)
    expect(renameInputOf(el)).toBeNull()
    expect(el.getAttribute('selected')).toBe('a')
  })

  it('can-rename 开启：双击 label 进入内联编辑（输入框回显旧 label，可聚焦）', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    let selectCount = 0
    el.addEventListener('oas-select', () => selectCount++)
    dblClickLabel(el, 0)
    const input = renameInputOf(el)
    expect(input!.value).toBe('节点 A')
    // 第二次点击的选中被抑制：选中不取消、oas-select 只随首击触发一次
    expect(el.getAttribute('selected')).toBe('a')
    expect(selectCount).toBe(1)
    input!.focus()
    expect(el.shadowRoot!.activeElement).toBe(input)
    expect(input!.getAttribute('aria-label')).toBe('节点 A')
  })

  it('节点 renamable:false 细粒度禁重命名（双击不进入编辑）', () => {
    const data = JSON.stringify([
      { key: 'ok', label: '可重命名' },
      { key: 'lock', label: '锁定的节点', renamable: false },
    ])
    const el = mount({ 'can-rename': '', data })
    dblClickLabel(el, 1)
    expect(renameInputOf(el)).toBeNull()
    dblClickLabel(el, 0)
    expect(renameInputOf(el)!.value).toBe('可重命名')
  })

  it('整树 disabled / 节点 disabled：不可重命名', () => {
    const data = JSON.stringify([
      { key: 'a', label: 'A' },
      { key: 'dis', label: '禁用节点', disabled: true },
    ])
    const dis = mount({ 'can-rename': '', data })
    dblClickLabel(dis, 1)
    expect(renameInputOf(dis)).toBeNull()

    const whole = mount({ 'can-rename': '', disabled: '', data: CASCADE_DATA })
    dblClickLabel(whole, 0)
    expect(renameInputOf(whole)).toBeNull()
  })

  it('Enter 提交（监听先挂）派发事件并退出编辑', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    const details: unknown[] = []
    el.addEventListener('oas-node-rename', (e: Event) => details.push((e as CustomEvent).detail))
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = '新名字'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(details).toEqual([{ key: 'a', label: '新名字', oldLabel: '节点 A' }])
    expect(renameInputOf(el)).toBeNull()
    // 组件不擅自改数据：label 仍显示宿主 data 里的旧值
    const label = rows(el)[0]!.querySelector<HTMLElement>('.label')!
    expect(label.textContent).toBe('节点 A')
  })

  it('IME 组合态 Enter 不提交节点重命名且不 preventDefault，组合结束后恢复', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    const details: unknown[] = []
    el.addEventListener('oas-node-rename', (e: Event) => details.push((e as CustomEvent).detail))
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = '中文节点'

    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    const composingEv = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(composingEv)
    expect(composingEv.defaultPrevented).toBe(false)
    const legacyEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(legacyEv, 'keyCode', { value: 229 })
    input.dispatchEvent(legacyEv)
    expect(legacyEv.defaultPrevented).toBe(false)
    expect(details).toEqual([])
    expect(renameInputOf(el), '组合态 Enter 不得退出重命名').toBeInstanceOf(HTMLInputElement)

    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    const normalEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input.dispatchEvent(normalEv)
    expect(normalEv.defaultPrevented).toBe(true)
    expect(details).toEqual([{ key: 'a', label: '中文节点', oldLabel: '节点 A' }])
    expect(renameInputOf(el)).toBeNull()
  })

  it('宿主受控：监听 oas-node-rename 更新 data 后行内显示新 label', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    el.addEventListener('oas-node-rename', (e: Event) => {
      const { key, label } = (e as CustomEvent).detail
      const data = JSON.parse(el.getAttribute('data')!) as TreeNode[]
      const walk = (list: TreeNode[]): boolean => {
        for (const n of list) {
          if (n.key === key) {
            n.label = label
            return true
          }
          if (n.children && walk(n.children)) return true
        }
        return false
      }
      walk(data)
      el.setAttribute('data', JSON.stringify(data))
    })
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = '宿主更新名'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    const label = rows(el)[0]!.querySelector<HTMLElement>('.label')!
    expect(label.textContent).toBe('宿主更新名')
  })

  it('Escape 取消：不派发事件、还原旧 label、退出编辑', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    const details: unknown[] = []
    el.addEventListener('oas-node-rename', (e: Event) => details.push((e as CustomEvent).detail))
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = '改名失败'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(details.length).toBe(0)
    expect(renameInputOf(el)).toBeNull()
    expect(rows(el)[0]!.querySelector<HTMLElement>('.label')!.textContent).toBe('节点 A')
  })

  it('blur 提交：失焦即派发 oas-node-rename', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    const details: unknown[] = []
    el.addEventListener('oas-node-rename', (e: Event) => details.push((e as CustomEvent).detail))
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = '失焦提交'
    input.dispatchEvent(new FocusEvent('blur'))
    expect(details).toEqual([{ key: 'a', label: '失焦提交', oldLabel: '节点 A' }])
    expect(renameInputOf(el)).toBeNull()
  })

  it('内容未变 / 空内容：静默退出（不派发事件）', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    const details: unknown[] = []
    el.addEventListener('oas-node-rename', (e: Event) => details.push((e as CustomEvent).detail))
    // 未改
    dblClickLabel(el, 0)
    renameInputOf(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    // 清空后 Enter → 还原（非破坏默认）
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(details.length).toBe(0)
    expect(renameInputOf(el)).toBeNull()
    expect(rows(el)[0]!.querySelector<HTMLElement>('.label')!.textContent).toBe('节点 A')
  })

  it('F2 进入编辑：roving 行上按 F2 内联编辑，Enter 提交后焦点回行', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    rows(el)[0]!.focus()
    rows(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, composed: true }))
    const input = renameInputOf(el)
    expect(input!.value).toBe('节点 A')
    input!.value = '改名'
    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(renameInputOf(el)).toBeNull()
    expect(rows(el)[0]!.tabIndex).toBe(0)
    // 焦点回到行
    expect(el.shadowRoot!.activeElement).toBe(rows(el)[0])
  })

  it('编辑态期间外部 update 重建行：编辑态与输入内容保持', () => {
    const el = mount({ 'can-rename': '', data: CASCADE_DATA })
    dblClickLabel(el, 0)
    const input = renameInputOf(el)!
    input.value = '重命名中'
    input.dispatchEvent(new Event('input'))
    // 重建触发（同 data 重设属性 → update 全量重建行）
    el.setAttribute('data', el.getAttribute('data')!)
    const rebuilt = renameInputOf(el)
    expect(rebuilt!.value).toBe('重命名中')
  })

  it('编辑态在虚拟行内也能工作：双击 + Enter 提交 + 宿主更新', () => {
    const data = JSON.stringify([
      { key: 'n0', label: '节点 0', children: [{ key: 'n0-c', label: '子节点 0-c' }] },
      { key: 'n1', label: '节点 1' },
    ])
    const el = mount({ 'can-rename': '', height: '200', 'row-height': '32', data })
    el.addEventListener('oas-node-rename', (e: Event) => {
      const { key, label } = (e as CustomEvent).detail
      const list = JSON.parse(data) as TreeNode[]
      list[0]!.label = key === 'n0' ? label : list[0]!.label
      el.setAttribute('data', JSON.stringify(list))
    })
    const fire = (): void => {
      const label = virtualRows(el)[0]!.querySelector<HTMLElement>('.label') as HTMLElement
      label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    }
    fire()
    fire()
    const input = virtualRows(el)[0]!.querySelector<HTMLInputElement>('input.rename-input')
    input!.value = '虚拟行改名'
    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(virtualRows(el)[0]!.textContent).toContain('虚拟行改名')
  })
})

describe('OASTree 展开/收起过渡（motion 高度动画）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

  it('motion 缺省关：展开/收起即时生效、不挂 motion 类与入场钩子', () => {
    const el = mount({ data: CASCADE_DATA })
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.tree')!
    expect(wrap.classList.contains('motion')).toBe(false)
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual(['a'])
    expect(labels(el)).toBe('节点 A|子节点 1|子节点 2|节点 B')
    expect(rows(el).filter((r) => r.classList.contains('oas-row-enter')).length).toBe(0)
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual([])
  })

  it('motion 开启：容器挂 motion 类、样式含过渡钩子（fade keyframes 与 leave 类）', () => {
    const el = mount({ motion: '', data: CASCADE_DATA })
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.tree')!
    expect(wrap.classList.contains('motion')).toBe(true)
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toMatch(/@keyframes oas-tree-row-fade/)
    expect(style).toMatch(/\.oas-row-leave/)
    // 虚拟行样式同样注入钩子
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
    const vStyle = vlist.shadowRoot!.querySelector('style[data-oas-tree-rows]')!.textContent!
    expect(vStyle).toMatch(/@keyframes oas-tree-row-fade/)
  })

  it('motion 展开：展开后新增子行带入场钩子类', () => {
    const el = mount({ motion: '', data: CASCADE_DATA })
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual(['a'])
    expect(labels(el)).toBe('节点 A|子节点 1|子节点 2|节点 B')
    const enterRows = rows(el).filter((r) => r.classList.contains('oas-row-enter'))
    expect(enterRows.length).toBeGreaterThanOrEqual(2)
  })

  it('motion 收起：先离场动画（子行保留 + 带 oas-row-leave），动画后收起', async () => {
    const el = mount({ motion: '', expanded: '["a"]', data: CASCADE_DATA })
    expect(labels(el)).toBe('节点 A|子节点 1|子节点 2|节点 B')
    toggles(el)[0]!.click()
    // 离场阶段：expanded 未落库、子行仍在 DOM 并带离场钩子
    expect(expandedOf(el)).toEqual(['a'])
    const leaving = rows(el).filter((r) => r.classList.contains('oas-row-leave'))
    expect(leaving.length).toBeGreaterThanOrEqual(2)
    // 动画时长（--oas-transition-base 兜底 180ms）+ 余量后真正收起
    await wait(320)
    expect(expandedOf(el)).toEqual([])
    expect(labels(el)).toBe('节点 A|节点 B')
  })

  it('motion + 虚拟滚动：motion 类与入场降级 fade 钩子，收起即时', async () => {
    const el = mount({ motion: '', height: '200', 'row-height': '32', data: BIG_DATA })
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list') as HTMLElement
    expect(vlist.classList.contains('motion')).toBe(true)
    const toggle = virtualRows(el)[0]!.querySelector<HTMLButtonElement>('.toggle')!
    toggle.click()
    expect(expandedOf(el)).toEqual(['n0'])
    const childRow = [...virtualRows(el)].find((r) =>
      r.querySelector<HTMLElement>('.label')!.textContent.includes('子节点 0-c'),
    )
    expect(childRow!.textContent, '子节点 0-c 已进入虚拟窗口').toContain('子节点 0-c')
    expect(childRow!.querySelector('.row')!.classList.contains('oas-row-fade')).toBe(true)
    // 虚拟模式收起降级即时（不做强行动画）
    virtualRows(el)[0]!.querySelector<HTMLButtonElement>('.toggle')!.click()
    expect(expandedOf(el)).toEqual([])
  })
})

describe('OASTree 触屏命中区（pointer: coarse）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('展开钮 20px：样式含 coarse 热区扩展（::before 透明热区到 44px，视觉尺寸不变）', () => {
    const el = mount()
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('@media (pointer: coarse)')
    // 热区扩展：::before 外扩，toggle 自身宽高不变
    expect(style).toMatch(/\.toggle::before\s*\{[^}]*inset:\s*-12px/)
    expect(style).toMatch(/\.toggle\s*\{[^}]*width:\s*20px/)
    expect(style).toMatch(/\.toggle\s*\{[^}]*height:\s*20px/)
    // 行样式经 ROW_STYLE 双路注入：树自身 shadow 与 vlist shadow 样式块一致
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list')
    if (vlist && vlist.shadowRoot) {
      const vStyle = vlist.shadowRoot.querySelector('style[data-oas-tree-rows]')!.textContent!
      expect(vStyle).toContain('@media (pointer: coarse)')
      expect(vStyle).toMatch(/\.toggle::before\s*\{[^}]*inset:\s*-12px/)
    }
  })

  it('expand-trigger 默认值保持 toggle（触屏改造不改默认语义）', () => {
    const el = mount()
    expect(el.getAttribute('expand-trigger')).toBeNull()
    // 默认行为：点 toggle 展开
    toggles(el)[0]!.click()
    expect(expandedOf(el)).toEqual(['a'])
  })
})

describe('OASTree oas-expand 事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('展开/收起时派发 oas-expand，detail { key, expanded, node 快照 }', () => {
    const el = mount()
    const details: Array<{ key: string; expanded: boolean; node: Record<string, unknown> }> = []
    el.addEventListener('oas-expand', (e: Event) => details.push((e as CustomEvent).detail))
    toggles(el)[0]!.click()
    expect(details.length).toBe(1)
    expect(details[0]!.key).toBe('a')
    expect(details[0]!.expanded).toBe(true)
    // node 为该数据节点快照（含原字段，非 DOM 元素）
    expect(details[0]!.node).toEqual({
      key: 'a',
      label: '节点 A',
      children: [{ key: 'a-1', label: '子节点 1' }],
    })
    // 收起：expanded=false
    toggles(el)[0]!.click()
    expect(details.length).toBe(2)
    expect(details[1]!.expanded).toBe(false)
    expect(details[1]!.key).toBe('a')
  })

  it('expand-trigger=node 与键盘路径同样派发 oas-expand（共用切换入口）', () => {
    const el = mount({ 'expand-trigger': 'node' })
    const details: unknown[] = []
    el.addEventListener('oas-expand', (e: Event) => details.push((e as CustomEvent).detail))
    rows(el)[0]!.click()
    expect(details.length).toBe(1)
    expect((details[0] as { key: string }).key).toBe('a')
  })

  it('展开子节点（次级）：detail.key 为子节点 key', () => {
    const el = mount({
      data: JSON.stringify([
        {
          key: 'a',
          label: '节点 A',
          children: [{ key: 'a-1', label: '子节点 1', children: [{ key: 'a-1-1', label: '孙节点 1-1' }] }],
        },
        { key: 'b', label: '节点 B' },
      ]),
      expanded: '["a"]',
    })
    const details: unknown[] = []
    el.addEventListener('oas-expand', (e: Event) => details.push((e as CustomEvent).detail))
    toggles(el)[1]!.click() // a-1 的展开钮（toggles: a, a-1）
    expect((details[0] as { key: string }).key).toBe('a-1')
    expect((details[0] as { expanded: boolean }).expanded).toBe(true)
  })
})

describe('OASTree 拖拽生命周期事件组', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function rect100(): DOMRect {
    return {
      top: 0,
      bottom: 100,
      left: 0,
      right: 100,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    } as DOMRect
  }

  function dropEvent(type: string, clientY: number): MouseEvent {
    return new MouseEvent(type, { bubbles: true, cancelable: true, clientY })
  }

  it('完整拖拽链路派发 dragstart/dragover/dragleave/dragend（detail 对齐 drop 形状）', () => {
    const el = mount({ draggable: '', expanded: '["a"]', data: CASCADE_DATA })
    const r = rows(el) // a, a-1, a-2, b
    const kinds: string[] = []
    const details: Record<string, unknown>[] = []
    for (const kind of ['node-dragstart', 'node-dragover', 'node-dragleave', 'node-dragend']) {
      el.addEventListener(`oas-${kind}`, (e: Event) => {
        kinds.push(kind)
        details.push((e as CustomEvent).detail)
      })
    }
    // dragstart：detail { dragKey }（用无祖先关系的 b → a-1，避开父拖入子节点的防成环硬守卫）
    r[3]!.dispatchEvent(dropEvent('dragstart', 0))
    expect(kinds).toEqual(['node-dragstart'])
    expect(details[0]).toEqual({ dragKey: 'b' })
    // dragover：detail { dragKey, dropKey, position }
    r[1]!.getBoundingClientRect = () => rect100()
    r[1]!.dispatchEvent(dropEvent('dragover', 10))
    expect(kinds).toEqual(['node-dragstart', 'node-dragover'])
    expect(details[1]).toEqual({ dragKey: 'b', dropKey: 'a-1', position: 'before' })
    // dragleave：detail 含 dragKey 与离开行 dropKey
    r[1]!.dispatchEvent(dropEvent('dragleave', 10))
    expect(kinds[kinds.length - 1]).toBe('node-dragleave')
    expect(details[2]!.dragKey).toBe('b')
    expect(details[2]!.dropKey).toBe('a-1')
    // dragend：detail { dragKey }
    r[3]!.dispatchEvent(dropEvent('dragend', 0))
    expect(kinds[kinds.length - 1]).toBe('node-dragend')
    expect(details[3]).toEqual({ dragKey: 'b' })
  })

  it('dragover 守卫拒绝时不派发 dragover 事件（与 drop 同守卫）', () => {
    const el = mount({ draggable: '', expanded: '["a"]', data: CASCADE_DATA })
    el.allowDrop = ({ dropKey }) => dropKey !== 'a'
    const overKeys: string[] = []
    el.addEventListener('oas-node-dragover', (e: Event) => overKeys.push((e as CustomEvent).detail.dropKey))
    const r = rows(el)
    r[1]!.dispatchEvent(dropEvent('dragstart', 0))
    r[0]!.getBoundingClientRect = () => rect100()
    r[0]!.dispatchEvent(dropEvent('dragover', 50))
    expect(overKeys).toEqual([])
    // 换允许的落点 → 派发
    r[3]!.dispatchEvent(dropEvent('dragover', 90))
    expect(overKeys).toEqual(['b'])
  })

  it('根容器空白处 dragover/dragleave：dropKey 为空字符串、position inner', () => {
    const el = mount({ draggable: '', data: CASCADE_DATA })
    const tree = el.shadowRoot!.querySelector<HTMLElement>('.tree')!
    const details: Record<string, unknown>[] = []
    el.addEventListener('oas-node-dragover', (e: Event) => details.push((e as CustomEvent).detail))
    el.addEventListener('oas-node-dragleave', (e: Event) => details.push((e as CustomEvent).detail))
    rows(el)[0]!.dispatchEvent(dropEvent('dragstart', 0))
    tree.dispatchEvent(dropEvent('dragover', 0))
    tree.dispatchEvent(dropEvent('dragleave', 0))
    expect(details.length).toBe(2)
    expect(details[0]).toEqual({ dragKey: 'a', dropKey: '', position: 'inner' })
    expect(details[1]!.dropKey).toBe('')
  })

  it('既有 drop 契约不变（oas-node-drop detail 形状回归）', () => {
    const el = mount({ draggable: '', expanded: '["a"]', data: CASCADE_DATA })
    const r = rows(el)
    let detail: unknown
    el.addEventListener('oas-node-drop', (e: Event) => (detail = (e as CustomEvent).detail))
    // 用无祖先关系的 b → a-1（before）回归 detail 形状（a → a-1 会被防成环硬守卫拒绝）
    r[3]!.dispatchEvent(dropEvent('dragstart', 0))
    r[1]!.getBoundingClientRect = () => rect100()
    r[1]!.dispatchEvent(dropEvent('dragover', 10))
    r[1]!.dispatchEvent(dropEvent('drop', 10))
    expect(detail).toEqual({ dragKey: 'b', dropKey: 'a-1', position: 'before' })
  })
})

describe('OASTree size 五档 / block-node / selectable 整树开关（P2 批）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('三个属性进 observedAttributes', () => {
    const observed = OASTree.observedAttributes
    expect(observed).toContain('size')
    expect(observed).toContain('block-node')
    expect(observed).toContain('selectable')
  })

  describe('size 五档', () => {
    it('五档全称归一化到 host data-size（别名 sm/md/lg 等价接受）', () => {
      expect(mount({ size: 'xs' }).getAttribute('data-size')).toBe('xs')
      expect(mount({ size: 'sm' }).getAttribute('data-size')).toBe('small')
      expect(mount({ size: 'md' }).getAttribute('data-size')).toBe('medium')
      expect(mount({ size: 'lg' }).getAttribute('data-size')).toBe('large')
      expect(mount({ size: 'xl' }).getAttribute('data-size')).toBe('xl')
    })

    it('缺省回落 medium；非法值回落 medium', () => {
      expect(mount().getAttribute('data-size')).toBe('medium')
      expect(mount({ size: 'weird' }).getAttribute('data-size')).toBe('medium')
    })

    it('样式表含五档行规则且全部走 token（字号/行距随档位联动）', () => {
      const el = mount({ size: 'xl' })
      const css = readShadowStyleText(el.shadowRoot!)
      for (const s of ['xs', 'small', 'large', 'xl'] as const) {
        expect(css, `缺 ${s} 档规则`).toMatch(new RegExp(`\\[data-size='${s}'\\][^{]*\\.row\\s*\\{`))
      }
      expect(css).toContain('var(--oas-font-size-xs)')
      expect(css).toContain('var(--oas-font-size-xl)')
    })

    it('虚拟模式：data-size 同步到内嵌 vlist（注入样式 :host() 路径生效）', () => {
      const el = mount({ size: 'lg', height: '120' })
      const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
      expect(vlist.getAttribute('data-size')).toBe('large')
    })
  })

  describe('block-node（整行块级选中/hover 区）', () => {
    it('开启时 .tree 与 vlist 均挂 block-node 类；样式表含块级行高规则', () => {
      const el = mount({ 'block-node': '' })
      expect(el.shadowRoot!.querySelector('.tree')!.classList.contains('block-node')).toBe(true)
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.block-node\s+\.row\s*\{/)
      // 虚拟路径共用 ROW_STYLE（:host(.block-node) 选择器同在）
      expect(css).toContain(':host(.block-node) .row')
    })

    it('默认不挂类（现状紧凑行不变）；移除属性即时回落', () => {
      const el = mount()
      expect(el.shadowRoot!.querySelector('.tree')!.classList.contains('block-node')).toBe(false)
      el.setAttribute('block-node', '')
      expect(el.shadowRoot!.querySelector('.tree')!.classList.contains('block-node')).toBe(true)
      el.removeAttribute('block-node')
      expect(el.shadowRoot!.querySelector('.tree')!.classList.contains('block-node')).toBe(false)
    })

    it('虚拟模式同步到 vlist', () => {
      const el = mount({ 'block-node': '', height: '120' })
      expect(el.shadowRoot!.querySelector('oas-virtual-list')!.classList.contains('block-node')).toBe(true)
    })
  })

  describe('selectable 整树点选开关（默认现状可选）', () => {
    it('缺省可选：点击行选中并派发 oas-select（现状回归）', () => {
      const el = mount({ data: JSON.stringify([{ key: 'a', label: 'A' }]) })
      const events: unknown[] = []
      el.addEventListener('oas-select', (e: Event) => events.push((e as CustomEvent).detail))
      rows(el)[0]!.click()
      expect(el.getAttribute('selected')).toBe('a')
      expect(events).toEqual([{ key: 'a', selected: true, selectedIds: ['a'] }])
    })

    it('selectable="false"：点击/键盘不选中、不派发 oas-select（selected 属性保持不动）', () => {
      const el = mount({ selectable: 'false', selected: 'keep', data: JSON.stringify([{ key: 'a', label: 'A' }]) })
      let fired = 0
      el.addEventListener('oas-select', () => fired++)
      rows(el)[0]!.click()
      expect(el.getAttribute('selected')).toBe('keep')
      expect(fired).toBe(0)
      // 键盘 Enter 同样被拦
      rows(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(el.getAttribute('selected')).toBe('keep')
      expect(fired).toBe(0)
    })

    it('selectable="false" 不影响展开与勾选：toggle 仍展开、checkbox 仍级联', () => {
      const el = mount({
        selectable: 'false',
        checkable: '',
        data: JSON.stringify([{ key: 'a', label: 'A', children: [{ key: 'a-1', label: 'A-1' }] }]),
      })
      rows(el)[0]!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click()
      expect(JSON.parse(el.getAttribute('expanded')!)).toContain('a')
      const box = checkboxes(el)[0]!
      checkBox(el, box, true)
      expect(JSON.parse(el.getAttribute('checked')!)).toContain('a-1')
    })

    it('selectable="true" 显式开启：行为与缺省一致', () => {
      const el = mount({ selectable: 'true', data: JSON.stringify([{ key: 'a', label: 'A' }]) })
      rows(el)[0]!.click()
      expect(el.getAttribute('selected')).toBe('a')
    })
  })

  describe('check-all 整树全选/取消（能力缺口）', () => {
    const boxOf = (el: OASTree): HTMLInputElement => el.shadowRoot!.querySelector('.check-all-check')!
    const rowOf = (el: OASTree): HTMLElement => el.shadowRoot!.querySelector('.check-all')!

    it('check-all：渲染顶部全选项行（checkbox + label），缺省隐藏', () => {
      const off = mount({ checkable: '' })
      expect(rowOf(off).hasAttribute('hidden')).toBe(true)
      const el = mount({ checkable: '', 'check-all': '', data: CASCADE_DATA })
      expect(rowOf(el).hasAttribute('hidden')).toBe(false)
      expect(rowOf(el).querySelector('.check-all-label')!.textContent).toBe('全选')
      expect(boxOf(el).getAttribute('aria-label')).toBe('全选')
      // 全选项行不是树行（不参与 roving）
      expect(rowOf(el).getAttribute('part')).toBe('check-all')
    })

    it('check-all：未勾选任何项时三态为未选（checked=false / indeterminate=false）', () => {
      const el = mount({ checkable: '', 'check-all': '', data: CASCADE_DATA })
      expect(boxOf(el).checked).toBe(false)
      expect(boxOf(el).indeterminate).toBe(false)
    })

    it('check-all：勾选全选项写入全部可勾选节点并派发 oas-check-all', () => {
      const el = mount({ checkable: '', 'check-all': '', data: CASCADE_DATA })
      const events: unknown[] = []
      el.addEventListener('oas-check-all', (e: Event) => events.push((e as CustomEvent).detail))
      const box = boxOf(el)
      box.checked = true
      box.dispatchEvent(new Event('change'))
      expect(checkedOf(el)).toEqual(['a', 'a-1', 'a-2', 'b'])
      expect(events).toEqual([{ checked: true, values: ['a', 'a-1', 'a-2', 'b'] }])
      // 全选后三态为全选
      expect(boxOf(el).checked).toBe(true)
      expect(boxOf(el).indeterminate).toBe(false)
    })

    it('check-all：再次点选取消全选（清空 checked）', () => {
      const el = mount({ checkable: '', 'check-all': '', data: CASCADE_DATA, checked: '["a","a-1","a-2","b"]' })
      const box = boxOf(el)
      expect(box.checked).toBe(true)
      box.checked = false
      box.dispatchEvent(new Event('change'))
      expect(checkedOf(el)).toEqual([])
      expect(boxOf(el).indeterminate).toBe(false)
    })

    it('check-all 尊重过滤：过滤态只选可见匹配节点（隐藏节点不进勾选集）', async () => {
      const el = mount({ checkable: '', 'check-all': '', filter: '节点 A', data: CASCADE_DATA })
      await new Promise((r) => setTimeout(r, 0))
      const box = boxOf(el)
      box.checked = true
      box.dispatchEvent(new Event('change'))
      const value = checkedOf(el)
      expect(value.length, '过滤态全选只含可见匹配（A 子树 3 节点）').toBe(3)
      expect(value.includes('b'), '未命中的节点 B 不得入选').toBe(false)
      expect(value.includes('a'), '命中节点 A 入选').toBe(true)
      // 清过滤后全选覆盖全树
      el.removeAttribute('filter')
      await new Promise((r) => setTimeout(r, 0))
      const box2 = boxOf(el)
      box2.checked = true
      box2.dispatchEvent(new Event('change'))
      expect(checkedOf(el).length, '清过滤后全树').toBe(4)
    })

    it('check-all：部分勾选时半选（indeterminate=true）', () => {
      const el = mount({ checkable: '', 'check-all': '', data: CASCADE_DATA, checked: '["a"]' })
      expect(boxOf(el).checked).toBe(false)
      expect(boxOf(el).indeterminate).toBe(true)
    })

    it('check-all：check-strictly 下全选为所有可勾选节点', () => {
      const el = mount({ checkable: '', 'check-all': '', 'check-strictly': '', data: CASCADE_DATA })
      const box = boxOf(el)
      box.checked = true
      box.dispatchEvent(new Event('change'))
      expect(checkedOf(el)).toEqual(['a', 'a-1', 'a-2', 'b'])
    })

    it('check-all：disabled 子节点不进全选集合', () => {
      const el = mount({
        checkable: '',
        'check-all': '',
        data: JSON.stringify([
          { key: 'a', label: 'A', children: [{ key: 'a-1', label: 'A-1', disabled: true }] },
          { key: 'b', label: 'B' },
        ]),
      })
      const box = boxOf(el)
      box.checked = true
      box.dispatchEvent(new Event('change'))
      // a-1 自身禁用（不可勾选）不入集合；父 a 与兄弟 b 入选
      expect(checkedOf(el)).toEqual(['a', 'b'])
    })

    it('check-all：check-all-label 覆盖缺省文案', () => {
      const el = mount({ checkable: '', 'check-all': '', 'check-all-label': '选择全部节点', data: CASCADE_DATA })
      expect(el.shadowRoot!.querySelector('.check-all-label')!.textContent).toBe('选择全部节点')
    })

    it('check-all：整树 disabled 时全选框禁用', () => {
      const el = mount({ checkable: '', 'check-all': '', disabled: '', data: CASCADE_DATA })
      expect(boxOf(el).disabled).toBe(true)
    })

    it('check-all：无 checkable 时不渲染（仅 check-all 无意义）', () => {
      const el = mount({ 'check-all': '', data: CASCADE_DATA })
      expect(rowOf(el).hasAttribute('hidden')).toBe(true)
    })

    it('check-all：虚拟模式（height）下全选项行仍渲染', () => {
      const el = mount({ checkable: '', 'check-all': '', height: '120', data: CASCADE_DATA })
      expect(rowOf(el).hasAttribute('hidden')).toBe(false)
      expect(boxOf(el).checked).toBe(false)
    })

    it('check-all：样式表含全选项行规则（token 色）', () => {
      const el = mount({ checkable: '', 'check-all': '', data: CASCADE_DATA })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('.check-all')
      expect(css).toContain('var(--oas-color-primary)')
    })
  })
})

describe('OASTree 选中底色/命中高亮 token 收口（组件私有变量）', () => {
  it('选中行底色走 --_oas-row-selected-bg（primary 10%）、搜索命中 mark 走 --_oas-match-highlight-bg（primary 18%），不引用未定义全局 token', () => {
    const src = readFileSync(join(import.meta.dirname, 'oas-tree.ts'), 'utf8')
    // 定义：各含 color-mix 与 --oas-color-primary，比例保持原值（选中 10% / 命中高亮 18%，视觉零变化）
    expect(src).toMatch(/--_oas-row-selected-bg:\s*color-mix\(in srgb, var\(--oas-color-primary\) 10%, transparent\)/)
    expect(src).toMatch(
      /--_oas-match-highlight-bg:\s*color-mix\(in srgb, var\(--oas-color-primary\) 18%, transparent\)/,
    )
    // 引用：两条规则各自消费私有变量
    expect(src).toMatch(/background:\s*var\(--_oas-row-selected-bg\)/)
    expect(src).toMatch(/background:\s*var\(--_oas-match-highlight-bg\)/)
    // 误导源清零：全文件不再以 var() 引用 theme 中不存在的 --oas-color-primary-soft（注释提及不算引用）
    expect(src, '不得再以 var() 引用未定义的 --oas-color-primary-soft').not.toContain('var(--oas-color-primary-soft')
  })
})

// ---------------------------------------------------------------------------
// RTL 展开钮字形方向确定性：`›` 是 Unicode Bidi Mirroring 字符（RTL 下 UA 自动镜像为 `‹`），
// 若 CSS 再 scaleX(-1) 会双重翻转回朝右。装饰字形必须显式声明 direction:ltr +
// unicode-bidi:isolate 阻断 UA 镜像（LTR/RTL 下恒显示 `›`），朝向全权交给 CSS transform。
// ---------------------------------------------------------------------------

describe('OASTree RTL 展开钮字形方向确定性', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('`.toggle` 基础规则声明 direction:ltr + unicode-bidi:isolate（阻断 UA 双向自动镜像）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.toggle\s*\{[^}]*direction:\s*ltr/)
    expect(css).toMatch(/\.toggle\s*\{[^}]*unicode-bidi:\s*isolate/)
  })

  it('RTL 镜像规则：折叠 scaleX(-1)、展开 scaleX(-1) rotate(90deg)（CSS 全权决定朝向）', () => {
    const el = mount({ dir: 'rtl' })
    expect(el.hasAttribute('data-rtl'), 'RTL 判定钩子在场').toBe(true)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/:host\(\[data-rtl\]\) \.toggle\s*\{\s*transform:\s*scaleX\(-1\)/)
    expect(css).toMatch(/:host\(\[data-rtl\]\) \.toggle\.open\s*\{\s*transform:\s*scaleX\(-1\)\s*rotate\(90deg\)/)
  })
})
