import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { computePosition } from '../../overlay/floating/index.js'
import { OASDatePicker } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
// 包裹真实实现记录 computePosition 入参（行为不变），供浮层定位机制断言
vi.mock('../../overlay/floating/index.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../overlay/floating/index.js')>()
  return { ...mod, computePosition: vi.fn(mod.computePosition) }
})

const computePositionMock = vi.mocked(computePosition)

function mount(attrs: Record<string, string> = {}): OASDatePicker {
  const el = new OASDatePicker()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASDatePicker): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
}

function input(el: OASDatePicker): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('input[part="trigger"]')!
}

function panel(el: OASDatePicker): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
}

function grids(el: OASDatePicker): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.grid')]
}

function day(el: OASDatePicker, iso: string, gridIndex = 0): HTMLButtonElement {
  return grids(el)[gridIndex]!.querySelector<HTMLButtonElement>(`.day[data-date="${iso}"]`)!
}

function open(el: OASDatePicker): void {
  trigger(el).click()
}

function expanded(el: OASDatePicker): string | null {
  return input(el).getAttribute('aria-expanded')
}

function rovingFocus(el: OASDatePicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('.day[tabindex="0"]')!
}

function gridKey(el: OASDatePicker, key: string, gridIndex = 0): void {
  grids(el)[gridIndex]!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

function type(el: OASDatePicker, text: string): void {
  const i = input(el)
  i.value = text
  i.dispatchEvent(new Event('input', { bubbles: true }))
}

function blurInput(el: OASDatePicker): void {
  input(el).dispatchEvent(new FocusEvent('blur'))
}

function ddOf(el: OASDatePicker): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="dropdown"]')!
}

describe('OASDatePicker', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('空值显示 placeholder，combobox 角色', () => {
    const el = mount()
    expect(input(el).getAttribute('role')).toBe('combobox')
    expect(input(el).placeholder).toContain('请选择日期')
  })

  it('value 按 format 格式化展示（Intl token）', () => {
    const el = mount({ value: '2026-08-09' })
    expect(input(el).value).toBe('2026-08-09')
    el.setAttribute('format', 'yyyy/MM/dd')
    expect(input(el).value).toBe('2026/08/09')
  })

  it('date：打开面板显示月网格，点击日期提交并关闭，派发 oas-change', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    expect(expanded(el)).toBe('true')
    expect(grids(el).length).toBe(1)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-15').click()
    expect(el.getAttribute('value')).toBe('2026-08-15')
    expect(detail).toEqual({ value: '2026-08-15' })
    expect(expanded(el)).toBe('false')
    expect(input(el).value).toBe('2026-08-15')
  })

  it('min/max 越界日期禁用', () => {
    const el = mount({ value: '2026-08-09', min: '2026-08-10' })
    open(el)
    expect(day(el, '2026-08-05').classList.contains('disabled')).toBe(true)
    expect(day(el, '2026-08-15').classList.contains('disabled')).toBe(false)
  })

  it('键盘：网格内方向键移动，Enter 选中', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-09')
    gridKey(el, 'ArrowRight')
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-10')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    gridKey(el, 'Enter')
    expect(detail).toEqual({ value: '2026-08-10' })
    expect(expanded(el)).toBe('false')
  })

  it('Esc 关闭面板，外部点击关闭', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    panel(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(expanded(el)).toBe('false')
    open(el)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(expanded(el)).toBe('false')
  })

  it('键盘：面板内 Esc 收面板并把焦点还到触发器输入框（不落 body）', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    // 真实浏览器面板展开后焦点进网格（renderColumns focusNow）；happy-dom 手动聚焦面板内节点模拟
    rovingFocus(el).focus()
    expect(el.shadowRoot!.activeElement).toBe(rovingFocus(el))
    panel(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(expanded(el), '面板收起').toBe('false')
    expect(
      el.shadowRoot!.activeElement,
      '焦点还到触发器输入框（不还焦则以 display:none 内节点为起点算 Tab 目标会落 body）',
    ).toBe(input(el))
  })

  it('disabled 时不可打开', () => {
    const el = mount({ disabled: '' })
    expect(input(el).disabled).toBe(true)
    trigger(el).click()
    expect(expanded(el)).toBe('false')
  })

  it('month 类型：12 个月面板，选月提交 yyyy-MM', () => {
    const el = mount({ type: 'month', value: '2026-08' })
    expect(input(el).value).toBe('2026-08')
    open(el)
    const months = el.shadowRoot!.querySelectorAll('.month-cell')
    expect(months.length).toBe(12)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(months[6] as HTMLElement).click()
    expect(detail).toEqual({ value: '2026-07' })
    expect(el.getAttribute('value')).toBe('2026-07')
    expect(expanded(el)).toBe('false')
  })

  it('daterange：双月网格，先选起点再选终点，提交 JSON 数组', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]' })
    expect(input(el).value).toContain('2026-08-05')
    expect(input(el).value).toContain('2026-08-15')
    open(el)
    expect(grids(el).length).toBe(2)
    expect(day(el, '2026-08-05').classList.contains('range-start')).toBe(true)
    expect(day(el, '2026-08-15').classList.contains('range-end')).toBe(true)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-10').click() // 重选起点
    day(el, '2026-08-20').click() // 选终点
    expect(el.getAttribute('value')).toBe('["2026-08-10","2026-08-20"]')
    expect(detail).toEqual({ value: ['2026-08-10', '2026-08-20'] })
    expect(expanded(el)).toBe('false')
  })

  it('daterange：终点早于起点时重置起点，不提交', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-10","2026-08-20"]' })
    open(el)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-10').click() // 已有完整范围，重选起点
    day(el, '2026-08-01').click() // 早于起点 → 重置起点
    expect(expanded(el)).toBe('true')
    expect(detail).toBeUndefined()
    expect(day(el, '2026-08-01').classList.contains('range-start')).toBe(true)
    expect(day(el, '2026-08-10').classList.contains('range-start')).toBe(false)
  })

  it('datetime：日期 + 时间选择，确定提交完整值，派发 oas-confirm', () => {
    const el = mount({ type: 'datetime', value: '2026-08-09T00:00:00' })
    open(el)
    day(el, '2026-08-09').click()
    // 时间三列 role=listbox 有可访问名（时/分/秒，review：aria-input-field-name 契约）
    for (const [unit, name] of [
      ['h', '时'],
      ['m', '分'],
      ['s', '秒'],
    ] as const) {
      const col = el.shadowRoot!.querySelector<HTMLElement>(`.time-col[data-unit="${unit}"]`)!
      expect(col.getAttribute('role')).toBe('listbox')
      expect(col.getAttribute('aria-label'), `时间列 ${unit} 有可访问名`).toBe(name)
    }
    const hourOpt = el.shadowRoot!.querySelector<HTMLElement>('.time-col[data-unit="h"] .time-option[data-value="9"]')!
    const minuteOpt = el.shadowRoot!.querySelector<HTMLElement>(
      '.time-col[data-unit="m"] .time-option[data-value="30"]',
    )!
    hourOpt.click()
    minuteOpt.click()
    let change: unknown
    let confirm: unknown
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    el.addEventListener('oas-confirm', (e: Event) => (confirm = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('[part="confirm"]')!.click()
    expect(el.getAttribute('value')).toBe('2026-08-09T09:30:00')
    expect(change).toEqual({ value: '2026-08-09T09:30:00' })
    expect(confirm).toEqual({ value: '2026-08-09T09:30:00' })
    expect(expanded(el)).toBe('false')
    expect(input(el).value).toBe('2026-08-09 09:30:00')
  })

  it('受控：外部改 value 即时反映到 trigger', () => {
    const el = mount({ value: '2026-08-09' })
    el.setAttribute('value', '2026-08-20')
    expect(input(el).value).toBe('2026-08-20')
  })

  // ---- shortcuts 快捷预设 ----

  it('shortcuts：property 渲染快捷按钮，点击应用值并派发 oas-change、关闭', () => {
    const el = mount({ value: '2026-08-09' })
    el.shortcuts = [
      { label: '明天', value: '2026-08-10' },
      { label: '下周一', getValue: () => new Date(2026, 7, 17) },
    ]
    open(el)
    const btns = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.shortcut')]
    expect(btns.length).toBe(2)
    expect(btns[0]!.textContent).toBe('明天')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('2026-08-10')
    expect(detail).toEqual({ value: '2026-08-10' })
    expect(expanded(el)).toBe('false')
  })

  it('shortcuts：getValue 形式应用日期', () => {
    const el = mount({ value: '2026-08-09' })
    el.shortcuts = [{ label: '下周一', getValue: () => new Date(2026, 7, 17) }]
    open(el)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(el.getAttribute('value')).toBe('2026-08-17')
    expect(detail).toEqual({ value: '2026-08-17' })
  })

  it('shortcuts：daterange 预设范围提交 JSON 数组', () => {
    const el = mount({ type: 'daterange' })
    el.shortcuts = [
      { label: '本周', value: ['2026-08-10', '2026-08-14'] },
      { label: '本月', getValue: () => [new Date(2026, 7, 1), new Date(2026, 7, 15)] },
    ]
    open(el)
    const btns = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.shortcut')]
    expect(btns.length).toBe(2)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-10","2026-08-14"]')
    expect(detail).toEqual({ value: ['2026-08-10', '2026-08-14'] })
    expect(expanded(el)).toBe('false')
    detail = undefined
    btns[1]!.click()
    expect(detail).toEqual({ value: ['2026-08-01', '2026-08-15'] })
  })

  it('shortcuts：未设置时 date 类型渲染内置「今天」预设（locale）', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.shortcut')].map((b) => b.textContent)
    expect(labels).toContain('今天')
  })

  it('shortcuts：datetime / month 类型补齐内置预设', () => {
    const dt = mount({ type: 'datetime', value: '2026-08-09T09:30:00' })
    open(dt)
    const dtLabels = [...dt.shadowRoot!.querySelectorAll<HTMLElement>('.shortcut')].map((b) => b.textContent)
    expect(dtLabels).toContain('今天')
    const mo = mount({ type: 'month', value: '2026-08' })
    open(mo)
    const moLabels = [...mo.shadowRoot!.querySelectorAll<HTMLElement>('.shortcut')].map((b) => b.textContent)
    expect(moLabels).toContain('本月')
  })

  it('shortcuts：命中禁用日期时不应用', () => {
    const el = mount()
    el.disabledDate = (d) => d.getDate() === 10
    el.shortcuts = [{ label: '禁用日', value: '2026-08-10' }]
    open(el)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(detail).toBeUndefined()
    expect(el.getAttribute('value')).toBeNull()
    expect(expanded(el)).toBe('true')
  })

  it('shortcuts-position=left：面板侧栏布局（类钩子 + CSS 规则）', () => {
    const el = mount({ type: 'daterange', 'shortcuts-position': 'left' })
    open(el)
    expect(panel(el).classList.contains('shortcuts-left')).toBe(true)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('.panel.shortcuts-left')
  })

  // ---- disabled-date 禁用日期 ----

  it('disabled-date：回调禁用日期置灰、aria-disabled、点击不提交', () => {
    const el = mount({ value: '2026-08-09' })
    el.disabledDate = (d) => d.getDate() === 15
    open(el)
    expect(day(el, '2026-08-15').classList.contains('disabled')).toBe(true)
    expect(day(el, '2026-08-15').getAttribute('aria-disabled')).toBe('true')
    expect(day(el, '2026-08-14').classList.contains('disabled')).toBe(false)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-15').click()
    expect(detail).toBeUndefined()
    expect(el.getAttribute('value')).toBe('2026-08-09')
    expect(expanded(el)).toBe('true')
  })

  it('disabled-date：键盘导航跳过禁用日期', () => {
    const el = mount({ value: '2026-08-09' })
    el.disabledDate = (d) => d.getDate() === 10
    open(el)
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-09')
    gridKey(el, 'ArrowRight')
    // 2026-08-10 被禁用 → 焦点停在原地不进入
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-09')
  })

  it('disabled-date：daterange 网格中禁用日期不可选', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]' })
    el.disabledDate = (d) => d.getDate() === 20
    open(el)
    expect(day(el, '2026-08-20', 0).classList.contains('disabled')).toBe(true)
    expect(day(el, '2026-08-21', 0).classList.contains('disabled')).toBe(false)
  })

  // ---- multiple 多选 ----

  it('multiple：连续点选累加为 JSON 数组，面板保持打开，再点取消', () => {
    const el = mount({ value: '2026-08-09', multiple: '' })
    open(el)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-10').click()
    expect(el.getAttribute('value')).toBe('["2026-08-09","2026-08-10"]')
    expect(detail).toEqual({ value: ['2026-08-09', '2026-08-10'] })
    expect(expanded(el)).toBe('true')
    expect(day(el, '2026-08-09').classList.contains('selected')).toBe(true)
    expect(day(el, '2026-08-10').classList.contains('selected')).toBe(true)
    day(el, '2026-08-10').click()
    expect(el.getAttribute('value')).toBe('["2026-08-09"]')
    expect(day(el, '2026-08-10').classList.contains('selected')).toBe(false)
  })

  it('multiple：trigger 展示全部选中日期', () => {
    const el = mount({ value: '["2026-08-09","2026-08-10"]', multiple: '' })
    expect(input(el).value).toContain('2026-08-09')
    expect(input(el).value).toContain('2026-08-10')
  })

  it('multiple：受控模式外部改 value 同步面板高亮', () => {
    const el = mount({ value: '2026-08-09', multiple: '' })
    open(el)
    el.setAttribute('value', '["2026-08-09","2026-08-11"]')
    expect(day(el, '2026-08-09').classList.contains('selected')).toBe(true)
    expect(day(el, '2026-08-11').classList.contains('selected')).toBe(true)
    expect(day(el, '2026-08-10').classList.contains('selected')).toBe(false)
  })

  it('multiple：daterange 忽略 multiple，走范围语义', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', multiple: '' })
    open(el)
    expect(grids(el).length).toBe(2)
    day(el, '2026-08-20', 0).click()
    day(el, '2026-08-25', 0).click()
    expect(el.getAttribute('value')).toBe('["2026-08-20","2026-08-25"]')
  })
})

// ---- type 面板族补齐（year / week / quarter / monthrange / yearrange / datetimerange） ----

describe('type 面板族补齐', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('year：12 格年面板，选年提交 yyyy，min/max 界外置灰', () => {
    const el = mount({ type: 'year', value: '2026' })
    expect(input(el).value).toBe('2026')
    open(el)
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.year-cell')]
    expect(cells.length).toBe(12)
    expect(panel(el).querySelector<HTMLElement>('[part="title"]')!.textContent).toContain('2020')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    cells.find((c) => c.textContent === '2024')!.click()
    expect(el.getAttribute('value')).toBe('2024')
    expect(detail).toEqual({ value: '2024' })
    expect(expanded(el)).toBe('false')
    // min/max 界外年置灰
    const bounded = mount({ type: 'year', value: '2026', min: '2024-01-01', max: '2028-12-31' })
    open(bounded)
    const bc = [...bounded.shadowRoot!.querySelectorAll<HTMLElement>('.year-cell')]
    expect(bc.find((c) => c.textContent === '2023')!.classList.contains('disabled')).toBe(true)
    expect(bc.find((c) => c.textContent === '2026')!.classList.contains('disabled')).toBe(false)
  })

  it('year：翻页按 12 年步进（标题区间平移）', () => {
    const el = mount({ type: 'year', value: '2026' })
    open(el)
    panel(el).querySelector<HTMLElement>('[part="next"]')!.click()
    const title = panel(el).querySelector<HTMLElement>('[part="title"]')!.textContent!
    expect(title).toContain('2032')
    expect(title).toContain('2043')
  })

  it('week：点击日期提交 ISO 周值 yyyy-Wnn，整周高亮', () => {
    const el = mount({ type: 'week', value: '2026-W32' })
    expect(input(el).value).toBe('2026-W32')
    open(el)
    // W32 = 2026-08-03（周一）~ 2026-08-09（周日），整行高亮
    for (let d = 3; d <= 9; d++) {
      const iso = `2026-08-${String(d).padStart(2, '0')}`
      expect(day(el, iso).classList.contains('selected')).toBe(true)
    }
    expect(day(el, '2026-08-10').classList.contains('selected')).toBe(false)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-20').click() // 周四 → W34
    expect(el.getAttribute('value')).toBe('2026-W34')
    expect(detail).toEqual({ value: '2026-W34' })
    expect(expanded(el)).toBe('false')
  })

  it('quarter：四格季度面板，选季度提交 yyyy-Qn', () => {
    const el = mount({ type: 'quarter', value: '2026-Q3' })
    expect(input(el).value).toBe('2026-Q3')
    open(el)
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.quarter-cell')]
    expect(cells.length).toBe(4)
    expect(cells[2]!.classList.contains('selected')).toBe(true)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    cells[0]!.click()
    expect(el.getAttribute('value')).toBe('2026-Q1')
    expect(detail).toEqual({ value: '2026-Q1' })
    expect(expanded(el)).toBe('false')
  })

  it('monthrange：双年面板起止选月，提交 JSON 数组，区间高亮，派发 oas-calendar-change', () => {
    const el = mount({ type: 'monthrange', value: '["2026-01","2026-06"]' })
    expect(input(el).value).toContain('2026-01')
    expect(input(el).value).toContain('2026-06')
    open(el)
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.month-cell')]
    expect(cells.length).toBe(24)
    const calEvents: unknown[] = []
    el.addEventListener('oas-calendar-change', (e: Event) => calEvents.push((e as CustomEvent).detail))
    cells.find((c) => c.getAttribute('data-month') === '2026-03')!.click()
    expect(calEvents[0]).toEqual({ value: ['2026-03', null] })
    cells.find((c) => c.getAttribute('data-month') === '2026-08')!.click()
    expect(calEvents[1]).toEqual({ value: ['2026-03', '2026-08'] })
    expect(el.getAttribute('value')).toBe('["2026-03","2026-08"]')
    expect(expanded(el)).toBe('false')
  })

  it('yearrange：双年面板起止选年，提交 JSON 数组', () => {
    const el = mount({ type: 'yearrange', value: '["2024","2026"]' })
    open(el)
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.year-cell')]
    expect(cells.length).toBe(24)
    cells.find((c) => c.textContent === '2022')!.click()
    cells.find((c) => c.textContent === '2025')!.click()
    expect(el.getAttribute('value')).toBe('["2022","2025"]')
    expect(expanded(el)).toBe('false')
  })

  it('datetimerange：双月 + 起止时间区 + 确定提交，派发 oas-change / oas-confirm / oas-calendar-change', () => {
    const el = mount({
      type: 'datetimerange',
      value: '["2026-08-10T09:00:00","2026-08-20T18:00:00"]',
    })
    open(el)
    expect(grids(el).length).toBe(2)
    const calEvents: unknown[] = []
    el.addEventListener('oas-calendar-change', (e: Event) => calEvents.push((e as CustomEvent).detail))
    day(el, '2026-08-05').click()
    day(el, '2026-08-15').click()
    expect(calEvents[0]).toEqual({ value: ['2026-08-05', null] })
    expect(calEvents[1]).toEqual({ value: ['2026-08-05', '2026-08-15'] })
    // 起止时间独立可选
    const startHour = el.shadowRoot!.querySelector<HTMLElement>(
      '.time-section[data-side="start"] .time-col[data-unit="h"] .time-option[data-value="8"]',
    )!
    const endHour = el.shadowRoot!.querySelector<HTMLElement>(
      '.time-section[data-side="end"] .time-col[data-unit="h"] .time-option[data-value="20"]',
    )!
    startHour.click()
    endHour.click()
    let change: unknown
    let confirm: unknown
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    el.addEventListener('oas-confirm', (e: Event) => (confirm = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('[part="confirm"]')!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-05T08:00:00","2026-08-15T20:00:00"]')
    expect(change).toEqual({ value: ['2026-08-05T08:00:00', '2026-08-15T20:00:00'] })
    expect(confirm).toEqual({
      value: ['2026-08-05T08:00:00', '2026-08-15T20:00:00'],
      start: '2026-08-05T08:00:00',
      end: '2026-08-15T20:00:00',
    })
    expect(expanded(el)).toBe('false')
  })
})

// ---- 表单态属性（clearable / size / status / readonly） ----

describe('表单态属性', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('clearable：有值时显示清除钮，点击清空并派发 oas-change{value:""} 与 oas-clear', () => {
    const el = mount({ value: '2026-08-09', clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(false)
    let change: unknown
    let cleared: unknown
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    el.addEventListener('oas-clear', (e: Event) => (cleared = (e as CustomEvent).detail))
    clearBtn.click()
    expect(el.getAttribute('value')).toBeNull()
    expect(change).toEqual({ value: '' })
    expect(cleared).toEqual({ value: '2026-08-09' })
    expect(input(el).value).toBe('')
  })

  it('clearable：无值 / 禁用 / 只读时清除钮隐藏或不可用', () => {
    const empty = mount({ clearable: '' })
    expect(empty.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.hidden).toBe(true)
    const ro = mount({ value: '2026-08-09', clearable: '', readonly: '' })
    ro.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.click()
    expect(ro.getAttribute('value')).toBe('2026-08-09')
    const dis = mount({ value: '2026-08-09', clearable: '', disabled: '' })
    expect(dis.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.hidden).toBe(true)
  })

  it('clearable：daterange 清空派发数组语义 oas-clear', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', clearable: '' })
    let cleared: unknown
    el.addEventListener('oas-clear', (e: Event) => (cleared = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.click()
    expect(cleared).toEqual({ value: ['2026-08-05', '2026-08-15'] })
  })

  it('size：data-size 镜像（small/large，非法回落 medium），CSS 走 control token', () => {
    const el = mount({ size: 'small' })
    expect(el.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'large')
    expect(el.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'huge')
    expect(el.getAttribute('data-size')).toBe('medium')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain("[data-size='small']")
    expect(css).toContain("[data-size='large']")
    expect(css).toContain('var(--oas-control-height-sm)')
    expect(css).toContain('var(--oas-control-height-lg)')
  })

  it('status：success/warning/error 镜像 data-status，error 联动 aria-invalid', () => {
    const ok = mount({ status: 'success' })
    expect(ok.getAttribute('data-status')).toBe('success')
    const warn = mount({ status: 'warning' })
    expect(warn.getAttribute('data-status')).toBe('warning')
    const err = mount({ status: 'error' })
    expect(err.getAttribute('data-status')).toBe('error')
    expect(err.getAttribute('aria-invalid')).toBe('true')
    err.setAttribute('status', '')
    expect(err.hasAttribute('data-status')).toBe(false)
    expect(err.hasAttribute('aria-invalid')).toBe(false)
    const css = readShadowStyleText(err.shadowRoot!)
    expect(css).toContain("[data-status='error']")
    expect(css).toContain("[data-status='warning']")
    expect(css).toContain("[data-status='success']")
  })

  it('readonly：面板可展开浏览，但点选/快捷/清除不提交', () => {
    const el = mount({ value: '2026-08-09', readonly: '' })
    expect(input(el).readOnly).toBe(true)
    open(el)
    expect(expanded(el)).toBe('true')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    day(el, '2026-08-15').click()
    expect(detail).toBeUndefined()
    expect(el.getAttribute('value')).toBe('2026-08-09')
    expect(expanded(el)).toBe('true')
    // 键盘导航仍可用（浏览）
    gridKey(el, 'ArrowRight')
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-10')
  })
})

// ---- 受控 open + 事件（open-change / focus / blur） ----

describe('受控 open 与事件', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('初始 open 属性：挂载即展开面板（不抢焦点）', () => {
    const el = mount({ value: '2026-08-09', open: '' })
    expect(expanded(el)).toBe('true')
    expect(grids(el).length).toBe(1)
  })

  it('受控模式：trigger 手势只派发 oas-open-change，不自行开合', () => {
    const el = mount({ value: '2026-08-09', open: '' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(events).toEqual([false])
    expect(expanded(el)).toBe('true') // 属性仍在场 → 保持展开
    el.removeAttribute('open')
    expect(expanded(el)).toBe('false')
    el.setAttribute('open', '')
    expect(expanded(el)).toBe('true')
  })

  it('受控回声抑制：宿主写 open 属性不派发 oas-open-change（host 已知，避免双向绑定回环）', () => {
    const el = mount({ value: '2026-08-09' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    el.setAttribute('open', '')
    expect(expanded(el)).toBe('true')
    el.removeAttribute('open')
    expect(expanded(el)).toBe('false')
    expect(events, '宿主写 open 属性不得回派 open-change').toEqual([])
  })

  it('非受控：开合均派发 oas-open-change', () => {
    const el = mount({ value: '2026-08-09' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(events).toEqual([true])
    panel(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(events).toEqual([true, false])
  })

  it('oas-focus / oas-blur：组件整体焦点进出派发（内部转移不误报）', () => {
    const el = mount({ value: '2026-08-09' })
    let focused = 0
    let blurred = 0
    el.addEventListener('oas-focus', () => focused++)
    el.addEventListener('oas-blur', () => blurred++)
    input(el).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(focused).toBe(1)
    // 组件内转移（input → 面板日格）不派发 blur
    rovingRef(el)?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: rovingRef(el) }))
    expect(blurred).toBe(0)
    input(el).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    expect(blurred).toBe(1)
  })

  function rovingRef(el: OASDatePicker): HTMLElement | null {
    return el.shadowRoot!.querySelector('.day')
  }
})

// ---- 面板能力（unlink-panels / default-value / 周号 / 周起始 / 键盘 / 导航边界 / cell 渲染） ----

describe('面板能力', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('oas-calendar-change：daterange 起止落选即派发', () => {
    const el = mount({ type: 'daterange', 'default-value': '2026-08-01' })
    open(el)
    const events: unknown[] = []
    el.addEventListener('oas-calendar-change', (e: Event) => events.push((e as CustomEvent).detail))
    day(el, '2026-08-10').click()
    day(el, '2026-08-20').click()
    expect(events[0]).toEqual({ value: ['2026-08-10', null] })
    expect(events[1]).toEqual({ value: ['2026-08-10', '2026-08-20'] })
  })

  it('unlink-panels：双月各自独立翻页；默认联动同翻', () => {
    const linked = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]' })
    open(linked)
    const titles = () =>
      [...linked.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid .title')].map((t) => t.textContent)
    expect(titles()[0]).toContain('2026年8月')
    expect(titles()[1]).toContain('2026年9月')
    linked.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="next"]')[0]!.click()
    expect(titles()[0]).toContain('2026年9月')
    expect(titles()[1]).toContain('2026年10月')

    const unlinked = mount({
      type: 'daterange',
      value: '["2026-08-05","2026-08-15"]',
      'unlink-panels': '',
    })
    open(unlinked)
    const titles2 = () =>
      [...unlinked.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid .title')].map((t) => t.textContent)
    unlinked.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="next"]')[0]!.click()
    expect(titles2()[0]).toContain('2026年9月')
    expect(titles2()[1]).toContain('2026年9月') // 第二面板不动
  })

  it('default-value：空值打开面板锚定初始月', () => {
    const el = mount({ 'default-value': '2026-08-15' })
    open(el)
    const title = panel(el).querySelector<HTMLElement>('[part="title"]')!.textContent!
    expect(title).toContain('2026年8月')
    expect(day(el, '2026-08-15').getAttribute('data-date')).toBe('2026-08-15')
  })

  it('show-week-number：网格出现周号列', () => {
    const el = mount({ value: '2026-08-09', 'show-week-number': '' })
    open(el)
    const grid = grids(el)[0]!
    expect(grid.classList.contains('has-week-number')).toBe(true)
    expect(grid.querySelectorAll('.week-number').length).toBeGreaterThan(4)
  })

  it('first-day-of-week 覆写周起始（默认 zh 周一，覆写 0 周日）', () => {
    const def = mount({ value: '2026-08-09' })
    open(def)
    expect(grids(def)[0]!.querySelector<HTMLButtonElement>('.day')!.getAttribute('data-date')).toBe('2026-07-27')
    const sun = mount({ value: '2026-08-09', 'first-day-of-week': '0' })
    open(sun)
    expect(grids(sun)[0]!.querySelector<HTMLButtonElement>('.day')!.getAttribute('data-date')).toBe('2026-07-26')
  })

  it('键盘：Home/End 跳周首尾，PageUp/PageDown 换月（Shift 换年），自动换页跟随', () => {
    const el = mount({ value: '2026-08-09' }) // 周日，所在周为 08-03 ~ 08-09
    open(el)
    gridKey(el, 'Home')
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-03')
    gridKey(el, 'End')
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-08-09')
    gridKey(el, 'PageDown')
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-09-09')
    expect(panel(el).querySelector<HTMLElement>('[part="title"]')!.textContent).toContain('2026年9月')
    gridKey(el, 'PageUp', 0)
    gridKey(el, 'PageUp', 0)
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2026-07-09')
    grids(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', shiftKey: true, bubbles: true }))
    expect(rovingFocus(el).getAttribute('data-date')).toBe('2025-07-09')
  })

  it('min/max 导航边界：翻页到界置灰', () => {
    const el = mount({ value: '2026-08-15', min: '2026-08-01', max: '2026-08-31' })
    open(el)
    const prev = panel(el).querySelector<HTMLButtonElement>('[part="prev"]')!
    const next = panel(el).querySelector<HTMLButtonElement>('[part="next"]')!
    expect(prev.disabled).toBe(true)
    expect(next.disabled).toBe(true)
    const free = mount({ value: '2026-08-15' })
    open(free)
    expect(panel(free).querySelector<HTMLButtonElement>('[part="prev"]')!.disabled).toBe(false)
    // month 面板按年界置灰
    const mo = mount({ type: 'month', value: '2026-08', min: '2026-01-01', max: '2026-12-31' })
    open(mo)
    expect(panel(mo).querySelector<HTMLButtonElement>('[part="prev"]')!.disabled).toBe(true)
    expect(panel(mo).querySelector<HTMLButtonElement>('[part="next"]')!.disabled).toBe(true)
  })

  it('cell 渲染钩子：oas-cell-render 逐格派发，template[slot=cell] 克隆进单元格', () => {
    const el = mount({ value: '2026-08-09' })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'cell')
    tpl.innerHTML = '<span class="cell-dot"></span><span data-cell-date></span>'
    el.appendChild(tpl)
    const rendered: { date: Date; element: HTMLElement }[] = []
    el.addEventListener('oas-cell-render', (e: Event) => {
      const d = (e as CustomEvent).detail
      rendered.push({ date: d.date, element: d.element })
    })
    open(el)
    const dayCount = el.shadowRoot!.querySelectorAll('.day').length
    expect(rendered.length).toBe(dayCount)
    const aug1 = day(el, '2026-08-01')
    expect(aug1.querySelectorAll('.cell-dot').length).toBe(1)
    expect(aug1.querySelector<HTMLElement>('[data-cell-date]')!.textContent).toBe('1')
  })

  it('cell 渲染防御：template[slot=cell] 为空（内容被上层编译器吞掉）时不清空日格，保留日期数字', () => {
    const el = mount({ value: '2026-08-09' })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'cell')
    el.appendChild(tpl) // 空模板
    open(el)
    const aug1 = day(el, '2026-08-01')
    expect(aug1.querySelector('.cell-dot')).toBeNull()
    expect(aug1.textContent!.trim()).toBe('1')
  })

  it('cell 模板双形态：CSR 直插形态（子节点在元素 childNodes、content 为空）同样克隆进单元格', () => {
    const el = mount({ value: '2026-08-09' })
    // happy-dom 会把 appendChild/insertBefore 重定向到 template.content，造不出真实 CSR 形态
    // （见 shared/slot-template.test.ts 同口径说明）→ 用最小替身覆盖「content 空、childNodes 有内容」
    // 这一分支，真实引擎形态由 qa-regression/slot-template-csr.spec.ts 的 date-picker 用例锁定。
    const fake = {
      content: document.createDocumentFragment(),
      childNodes: [
        Object.assign(document.createElement('span'), { className: 'cell-csr-dot' }),
        Object.assign(document.createElement('span'), { className: 'cell-csr-binder' }),
      ],
    } as unknown as HTMLTemplateElement
    const origQuery = el.querySelector.bind(el)
    el.querySelector = ((selector: string) =>
      selector === 'template[slot="cell"]' ? fake : origQuery(selector)) as typeof el.querySelector
    open(el)
    const aug1 = day(el, '2026-08-01')
    expect(aug1.querySelectorAll('.cell-csr-dot').length, 'CSR 形态模板内容被克隆进日格').toBe(1)
    expect(aug1.querySelectorAll('.cell-csr-binder').length).toBe(1)
    // 双形态克隆非破坏性：宿主模板节点仍在
    expect(fake.childNodes.length, '源节点不被搬走').toBe(2)
  })
})

// ---- 手输通道（单值类型：date / month / year / week / datetime） ----

describe('手输通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('date：键入合法日期失焦提交，派发 oas-change', () => {
    const el = mount()
    type(el, '2026-08-15')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    blurInput(el)
    expect(el.getAttribute('value')).toBe('2026-08-15')
    expect(detail).toEqual({ value: '2026-08-15' })
    expect(input(el).value).toBe('2026-08-15')
  })

  it('date：非法输入失焦回退原显示，不提交', () => {
    const el = mount({ value: '2026-08-09' })
    type(el, 'not-a-date')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    blurInput(el)
    expect(detail).toBeUndefined()
    expect(el.getAttribute('value')).toBe('2026-08-09')
    expect(input(el).value).toBe('2026-08-09')
  })

  it('手输 + 面板同开 → Tab → blur：手输值已提交（Tab 不收面板，typing 不被复位）', () => {
    // 结构差异固化：handleTriggerKey 无 Tab 收面板分支（与 time-picker 不同），closeSync
    // 不在 blur 前抢跑 → blur 的 commitTyped 正常提交手输。无「收面板复位 typing 丢值」同款缺陷。
    const el = mount({ value: '2026-08-09' })
    open(el)
    type(el, '2026-08-15')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    blurInput(el) // 模拟 Tab 焦点迁移后的 blur
    expect(detail).toEqual({ value: '2026-08-15' })
    expect(el.getAttribute('value')).toBe('2026-08-15')
    expect(input(el).value).toBe('2026-08-15')
  })

  it('手输 + 面板同开 → Esc：取消回退不提交（Esc=取消对照）', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    type(el, '2026-08-15')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(expanded(el)).toBe('false')
    expect(detail, '取消不派发 oas-change').toBeUndefined()
    expect(el.getAttribute('value')).toBe('2026-08-09')
    expect(input(el).value, '输入框回退当前值显示').toBe('2026-08-09')
  })

  // 开态真实收起即消费：preventDefault + stopPropagation（文档级监听不再收到，
  // 底层 modal/drawer 不被一次 Esc 连带关闭）。
  it('开态 trigger Esc 收起并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount()
    open(el)
    expect(expanded(el), '前置：展开').toBe('true')

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      input(el).dispatchEvent(e)
      expect(expanded(el), 'Esc 收起').toBe('false')
      expect(e.defaultPrevented, '真实收起时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  // 关闭态守卫 + IME 组合态守卫：关闭态不吞 Esc；组合态 Esc 交还输入法（取消组词）。
  it('关闭态 trigger Esc 不消费不派发；组合态 Esc 不收起面板', () => {
    const el = mount()
    const changes: unknown[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail))

    const closed = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
    input(el).dispatchEvent(closed)
    expect(closed.defaultPrevented, '关闭态不 preventDefault').toBe(false)
    expect(changes, '关闭态不派发 open-change').toEqual([])

    open(el)
    const ime = new KeyboardEvent('keydown', {
      key: 'Escape',
      isComposing: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    })
    input(el).dispatchEvent(ime)
    expect(expanded(el), '组合态面板保持打开').toBe('true')
    expect(ime.defaultPrevented, '组合态不消费').toBe(false)
  })

  // 面板通道（网格聚焦）同样消费：真实收起时 stopPropagation。
  it('开态面板 Esc 收起并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount()
    open(el)
    expect(expanded(el), '前置：展开').toBe('true')

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      panel(el).dispatchEvent(e)
      expect(expanded(el), 'Esc 收起').toBe('false')
      expect(e.defaultPrevented, '真实收起时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('date：容错分隔符（2026/8/5）与 Enter 提交', () => {
    const el = mount()
    type(el, '2026/8/5')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('2026-08-05')
  })

  it('month / year / week / datetime：按值格式键入提交', () => {
    const mo = mount({ type: 'month' })
    type(mo, '2026年8月')
    blurInput(mo)
    expect(mo.getAttribute('value')).toBe('2026-08')

    const yr = mount({ type: 'year' })
    type(yr, '2026')
    blurInput(yr)
    expect(yr.getAttribute('value')).toBe('2026')

    const wk = mount({ type: 'week' })
    type(wk, '2026-W32')
    blurInput(wk)
    expect(wk.getAttribute('value')).toBe('2026-W32')

    const dt = mount({ type: 'datetime' })
    type(dt, '2026-08-15 09:30')
    blurInput(dt)
    expect(dt.getAttribute('value')).toBe('2026-08-15T09:30:00')
  })

  it('month：键入 2026-08 数字形式提交', () => {
    const el = mount({ type: 'month' })
    type(el, '2026-08')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('2026-08')
  })

  it('键入值命中 min/禁用日期时不提交并回退', () => {
    const el = mount({ value: '2026-08-09', min: '2026-08-10' })
    type(el, '2026-08-05')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('2026-08-09')
    expect(input(el).value).toBe('2026-08-09')
  })

  it('readonly / 多选形态输入只读，范围开放手输', () => {
    const ro = mount({ value: '2026-08-09', readonly: '' })
    expect(input(ro).readOnly).toBe(true)
    const range = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]' })
    expect(input(range).readOnly).toBe(false)
    const multi = mount({ value: '2026-08-09', multiple: '' })
    expect(input(multi).readOnly).toBe(true)
  })

  it('daterange 可手输两段（默认/自定义 separator）并派发 oas-change', () => {
    const el = mount({ type: 'daterange' })
    type(el, '2026-09-01 ~ 2026-09-10')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    blurInput(el)
    expect(el.getAttribute('value')).toBe('["2026-09-01","2026-09-10"]')
    expect(detail).toEqual({ value: ['2026-09-01', '2026-09-10'] })
    expect(input(el).value).toBe('2026-09-01 ~ 2026-09-10')

    const custom = mount({ type: 'daterange', separator: ' 至 ' })
    type(custom, '2026-09-03 至 2026-09-12')
    blurInput(custom)
    expect(custom.getAttribute('value')).toBe('["2026-09-03","2026-09-12"]')
    expect(input(custom).value).toBe('2026-09-03 至 2026-09-12')
  })

  it('daterange 手输起止倒置自动交换提交；越界/非法时回退，不提交', () => {
    const el = mount({ type: 'daterange', value: '["2026-09-01","2026-09-10"]' })
    type(el, '2026-09-12 ~ 2026-09-03')
    blurInput(el)
    // 倒置自动交换（含显示），不回退
    expect(el.getAttribute('value')).toBe('["2026-09-03","2026-09-12"]')
    expect(input(el).value).toBe('2026-09-03 ~ 2026-09-12')

    type(el, 'not-a-date ~ 2026-09-03')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('["2026-09-03","2026-09-12"]')

    const bounded = mount({ type: 'daterange', min: '2026-09-05' })
    type(bounded, '2026-09-01 ~ 2026-09-10')
    blurInput(bounded)
    expect(bounded.hasAttribute('value')).toBe(false)
    expect(input(bounded).value).toBe('')
  })

  it('monthrange / yearrange / datetimerange 手输按端点类型解析', () => {
    const month = mount({ type: 'monthrange' })
    type(month, '2026-08 ~ 2026-10')
    blurInput(month)
    expect(month.getAttribute('value')).toBe('["2026-08","2026-10"]')

    const year = mount({ type: 'yearrange' })
    type(year, '2024 ~ 2026')
    blurInput(year)
    expect(year.getAttribute('value')).toBe('["2024","2026"]')

    const dt = mount({ type: 'datetimerange' })
    type(dt, '2026-09-01 ~ 2026-09-10')
    blurInput(dt)
    expect(dt.getAttribute('value')).toBe('["2026-09-01T00:00:00","2026-09-10T23:59:59"]')
    expect(input(dt).value).toBe('2026-09-01T00:00:00 ~ 2026-09-10T23:59:59')

    type(dt, '2026-09-01 09:30 ~ 2026-09-02 18:00')
    blurInput(dt)
    expect(dt.getAttribute('value')).toBe('["2026-09-01T09:30:00","2026-09-02T18:00:00"]')
  })

  it('ArrowDown 打开面板，Esc 关闭并回退未提交输入', () => {
    const el = mount({ value: '2026-08-09' })
    type(el, '2026-08-15')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(expanded(el)).toBe('true')
    panel(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(expanded(el)).toBe('false')
    expect(el.getAttribute('value')).toBe('2026-08-15') // ArrowDown 已提交合法键入
  })
})

// ---- 浮层定位（placement / fixed 锚定） ----

describe('浮层定位（placement / fixed 锚定）', () => {
  const lastCall = (): (typeof computePositionMock.mock.calls)[number] => {
    const calls = computePositionMock.mock.calls
    return calls[calls.length - 1]!
  }

  beforeEach(() => {
    computePositionMock.mockClear()
    // 固定视口几何，保证碰撞/翻转断言确定性（happy-dom 无真实布局，矩形需手摆）
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true })
  })

  it('默认 bottom-start：打开后写入 fixed 定位坐标与 data-placement', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    const dd = ddOf(el)
    expect(dd.classList.contains('open')).toBe(true)
    expect(dd.style.top).toMatch(/^\d+px$/)
    expect(dd.style.left).toMatch(/^\d+px$/)
    expect(dd.getAttribute('data-placement')).toBe('bottom-start')
    expect(lastCall()[2]).toBe('bottom-start')
  })

  it('placement 显式 top-end：computePosition 收到对应参数（collisionPadding 8）', () => {
    const el = mount({ value: '2026-08-09', placement: 'top-end' })
    // 人为摆几何：锚点上方空间充足、右缘不出视口 → 无翻转/对齐调整，入参即声明值
    trigger(el).getBoundingClientRect = () =>
      ({ left: 100, top: 400, width: 200, height: 32, right: 300, bottom: 432 }) as DOMRect
    ddOf(el).getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 }) as DOMRect
    open(el)
    const call = lastCall()
    expect(call[2]).toBe('top-end')
    // 定位选项带书写方向（RTL 公共机制）；本环境无 dir 注入，方向随当前 locale
    expect(call[6]).toMatchObject({ collisionPadding: 8 })
    expect(['ltr', 'rtl']).toContain((call[6] as { direction?: string }).direction)
  })

  it('CSS 定位契约：dropdown 为 position: fixed（逃出祖先 overflow），不再 absolute left:0', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const m = css.match(/\[part='dropdown'\][\s\S]*?position:\s*(fixed|absolute)/)
    expect(m?.[1]).toBe('fixed')
    expect(css).toContain('position: fixed')
  })

  it('打开/关闭/再打开：fixed 定位路径不回归，每次展开重新锚定', () => {
    const el = mount({ value: '2026-08-09' })
    const dd = ddOf(el)
    open(el)
    expect(dd.classList.contains('open')).toBe(true)
    const afterFirst = computePositionMock.mock.calls.length
    // 定位引擎调用次数取决于打开时的重排次数（实现细节），下界 1 证明已走 fixed 锚定；
    // 再开必增的契约由下一处 >afterClose 断言负责。
    expect(afterFirst).toBeGreaterThanOrEqual(1)
    panel(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(dd.classList.contains('open')).toBe(false)
    const afterClose = computePositionMock.mock.calls.length
    open(el)
    expect(dd.classList.contains('open')).toBe(true)
    expect(computePositionMock.mock.calls.length).toBeGreaterThan(afterClose)
    expect(dd.getAttribute('data-placement')).toBe('bottom-start')
  })

  it('range 宽面板贴视口右缘：交叉轴翻转 bottom-end（右对齐）后再交引擎夹取', () => {
    const el = mount({ type: 'daterange' })
    trigger(el).getBoundingClientRect = () =>
      ({ left: 900, top: 100, width: 200, height: 32, right: 1100, bottom: 132 }) as DOMRect
    ddOf(el).getBoundingClientRect = () => ({ left: 0, top: 0, width: 480, height: 300 }) as DOMRect
    open(el)
    const call = lastCall()
    expect(call[2]).toBe('bottom-end')
    expect(ddOf(el).getAttribute('data-placement')).toBe('bottom-end')
    // end 对齐仍溢出时引擎做视口夹取：结果不越视口
    expect(Number.parseInt(ddOf(el).style.left, 10)).toBeLessThan(1024)
  })

  it('非法 placement：回落 bottom-start + console.warn', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ value: '2026-08-09', placement: 'sideways' })
      open(el)
      expect(warn).toHaveBeenCalledOnce()
      expect(String(warn.mock.calls[0]![0])).toContain('bottom-start')
      expect(ddOf(el).getAttribute('data-placement')).toBe('bottom-start')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('OASDatePicker 移动端底部抽屉（bottom-sheet 接入）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  /** 可控 matchMedia stub：模拟触屏（coarse pointer）或桌面（fine pointer） */
  function stubPointer(coarse: boolean): void {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: coarse && query.includes('(pointer: coarse)'),
          media: query,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    )
  }

  function sheet(el: OASDatePicker): HTMLElement {
    return el.shadowRoot!.querySelector('oas-bottom-sheet')!
  }

  it('模板恒包 oas-bottom-sheet（SSR/客户端结构一致），PC 默认 passive 透传', () => {
    const el = mount()
    expect(sheet(el).getAttribute('part')).toBe('sheet')
    expect(sheet(el).hasAttribute('passive')).toBe(true)
    expect(sheet(el).contains(el.shadowRoot!.querySelector('[part="dropdown"]')!)).toBe(true)
    expect(el.hasAttribute('data-mobile-sheet')).toBe(false)
  })

  it('触屏进入移动形态：去 passive + data-mobile-sheet，展开走 sheet 且跳过浮层定位，oas-close 同步收起', () => {
    stubPointer(true)
    const el = mount()
    el.setAttribute('placeholder', 'x') // 触发 update → syncMobileMode
    expect(el.hasAttribute('data-mobile-sheet')).toBe(true)
    expect(sheet(el).hasAttribute('passive')).toBe(false)
    const callsBefore = computePositionMock.mock.calls.length
    open(el)
    expect(expanded(el)).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(true)
    // 移动形态跳过 fixed 锚定（原定位由 bottom-sheet 容器承载）
    expect(computePositionMock.mock.calls.length).toBe(callsBefore)
    // oas-close（下滑/backdrop/Esc 由 bottom-sheet 派发）→ 组件同步收起
    sheet(el).dispatchEvent(new Event('oas-close'))
    expect(expanded(el)).toBe('false')
    expect(sheet(el).hasAttribute('open')).toBe(false)
  })

  it('PC 恢复：data-mobile-sheet 移除、passive 恢复，展开回落 fixed 锚定', () => {
    stubPointer(true)
    const el = mount()
    el.setAttribute('placeholder', 'x')
    expect(el.hasAttribute('data-mobile-sheet')).toBe(true)
    stubPointer(false)
    el.setAttribute('placeholder', 'y')
    expect(el.hasAttribute('data-mobile-sheet')).toBe(false)
    expect(sheet(el).hasAttribute('passive')).toBe(true)
    const callsBefore = computePositionMock.mock.calls.length
    open(el)
    expect(expanded(el)).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(false)
    expect(computePositionMock.mock.calls.length).toBeGreaterThan(callsBefore)
  })

  it('移动端单月面板水平居中 + 触摸友好宽度；范围双月堆叠成单列纵向滚动', () => {
    stubPointer(true)
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // 单月面板：居中（margin-inline: auto）+ 触摸友好宽度（min(100%, cap)），日格对齐触摸目标
    expect(css).toContain(":host([data-mobile-sheet]) [part='panel']:not(.range-panel):not(.shortcuts-left)")
    expect(css).toContain('margin-inline: auto')
    // 范围双月：移动形态堆叠成单列（窄屏双列日格太小点不准）
    expect(css).toContain(":host([data-mobile-sheet]) [part='panel'] .range-grids")
    expect(css).toContain('flex-direction: column')
  })

  it('移动形态日格触控目标抬升：min-height/min-width 对齐 --oas-touch-target-min，PC 基础高度不变', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // 移动形态（抽屉内）：日格最小尺寸抬到触摸目标 token（theme 默认 44px）
    expect(css).toContain(":host([data-mobile-sheet]) [part='grid'] .day")
    expect(css).toContain('min-height: var(--oas-touch-target-min, 44px)')
    expect(css).toContain('min-width: var(--oas-touch-target-min, 44px)')
    // PC 基础规则不受影响：日格高度仍走控件高度 token（32px 档）
    expect(css).toContain('height: var(--oas-control-height-md)')
  })
})

describe('OASDatePicker form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** happy-dom 不支持 attachInternals → 替身注入验证 plumbing；真实原生关联走浏览器 e2e */
  const fakeInternals = (el: OASDatePicker) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('静态声明 formAssociated = true；required/name 进入 observedAttributes；无 ElementInternals 环境降级', () => {
    expect((OASDatePicker as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    expect(OASDatePicker.observedAttributes).toEqual(expect.arrayContaining(['required', 'name']))
    const el = mount({})
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('单值提交：value 属性原串（组件提交值契约格式）；无选中提交 null（FormData 不含此项）', () => {
    const named = mount({ value: '2026-08-09', name: 'date' })
    const fakeNamed = fakeInternals(named)
    named.setAttribute('size', 'small') // 触发 update → 同步 FormData
    expect(fakeNamed.setFormValue).toHaveBeenLastCalledWith('2026-08-09')

    const empty = mount({ name: 'date' })
    const fakeEmpty = fakeInternals(empty)
    empty.setAttribute('size', 'small')
    expect(fakeEmpty.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('点击选中同步 FormData（单值 date）；datetime 类型照 value 契约原串提交（含时刻）', () => {
    const el = mount({ value: '2026-08-09', name: 'date' })
    const fake = fakeInternals(el)
    open(el)
    day(el, '2026-08-15').click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('2026-08-15')

    const dt = mount({ type: 'datetime', value: '2026-08-09T10:30:00', name: 'dt' })
    const fakeDt = fakeInternals(dt)
    dt.setAttribute('size', 'small')
    expect(fakeDt.setFormValue).toHaveBeenLastCalledWith('2026-08-09T10:30:00')
  })

  it('受控 value 写入同步 FormData（单值/范围）', () => {
    const el = mount({ name: 'date' })
    const fake = fakeInternals(el)
    el.setAttribute('value', '2026-09-01')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('2026-09-01')

    const range = mount({ type: 'daterange', name: 'range' })
    const fakeRange = fakeInternals(range)
    range.setAttribute('value', '["2026-08-05","2026-08-15"]')
    const arg = fakeRange.setFormValue.mock.calls.at(-1)?.[0]
    expect(arg).toBeInstanceOf(FormData)
    expect((arg as FormData).get('range-start')).toBe('2026-08-05')
    expect((arg as FormData).get('range-end')).toBe('2026-08-15')
  })

  it('范围提交 name-start/name-end 两条 entry；两侧皆空提交 null', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', name: 'range' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg).toBeInstanceOf(FormData)
    expect(arg.get('range-start')).toBe('2026-08-05')
    expect(arg.get('range-end')).toBe('2026-08-15')

    const empty = mount({ type: 'daterange', name: 'range' })
    const fakeEmpty = fakeInternals(empty)
    empty.setAttribute('size', 'small')
    expect(fakeEmpty.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('范围半选：FormData 仍两条 entry，空侧写空串', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05",""]', name: 'range' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg.get('range-start')).toBe('2026-08-05')
    expect(arg.get('range-end')).toBe('')
  })

  it('范围逐端点确认同步：FormData 跟随选择更新', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', name: 'range' })
    const fake = fakeInternals(el)
    open(el)
    day(el, '2026-08-10').click() // 重选起点
    day(el, '2026-08-20').click() // 选终点
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg.get('range-start')).toBe('2026-08-10')
    expect(arg.get('range-end')).toBe('2026-08-20')
  })

  it('multiple（date 多选）提交同名多条 FormData（key=name 属性），无选中提交 null', () => {
    const el = mount({ multiple: '', value: '["2026-08-05","2026-08-15"]', name: 'dates' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg).toBeInstanceOf(FormData)
    expect(arg.getAll('dates')).toEqual(['2026-08-05', '2026-08-15'])

    const empty = mount({ multiple: '', name: 'dates' })
    const fakeEmpty = fakeInternals(empty)
    empty.setAttribute('size', 'small')
    expect(fakeEmpty.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('清空按钮同步 null（单值/范围）', () => {
    const single = mount({ clearable: '', value: '2026-08-09', name: 'date' })
    const fakeSingle = fakeInternals(single)
    single.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.click()
    expect(fakeSingle.setFormValue).toHaveBeenLastCalledWith(null)

    const range = mount({ type: 'daterange', clearable: '', value: '["2026-08-05","2026-08-15"]', name: 'range' })
    const fakeRange = fakeInternals(range)
    range.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.click()
    expect(fakeRange.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('formResetCallback：用户选过后恢复初始基线（空），不派发事件', () => {
    const el = mount({ name: 'date', 'default-value': '2026-08-09' })
    const fake = fakeInternals(el)
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    open(el)
    day(el, '2026-08-15').click()
    expect(el.getAttribute('value')).toBe('2026-08-15')
    el.formResetCallback()
    expect(el.hasAttribute('value')).toBe(false)
    expect(input(el).value).toBe('')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    // 计数 = 1 全部来自上面的用户点击；reset 本身不再派发（与原生 reset 一致）
    expect(changes, 'reset 不派发 oas-change').toBe(1)
  })

  it('受控写入刷新基线：reset 恢复受控写入后的值，不是挂载初值', () => {
    const el = mount({ name: 'date', value: '2026-08-09', 'default-value': '2026-08-09' })
    el.setAttribute('value', '2026-08-10') // 受控写入建立新基线
    open(el)
    day(el, '2026-08-15').click() // 用户选择（置脏）
    expect(el.getAttribute('value')).toBe('2026-08-15')
    el.formResetCallback()
    expect(el.getAttribute('value')).toBe('2026-08-10')
    expect(input(el).value).toBe('2026-08-10')
  })

  it('范围 reset：恢复初始范围（FormData 回到基线条目）', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', name: 'range' })
    const fake = fakeInternals(el)
    open(el)
    day(el, '2026-08-10').click() // 重选起点（置脏）
    day(el, '2026-08-20').click() // 选终点
    expect(el.getAttribute('value')).toBe('["2026-08-10","2026-08-20"]')
    el.formResetCallback()
    expect(el.getAttribute('value')).toBe('["2026-08-05","2026-08-15"]')
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg.get('range-start')).toBe('2026-08-05')
    expect(arg.get('range-end')).toBe('2026-08-15')
  })

  it('required：单值无选中 valueMissing（message 非空），选中后恢复合法', () => {
    const el = mount({ required: '', name: 'date', 'default-value': '2026-08-09' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 触发 update → 校验链同步
    // flag 为 true 时 message 按 Chromium 契约必须非空（基类 setValidity 会显式补 anchor 实参，只查前两个参数）
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    open(el)
    day(el, '2026-08-15').click()
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('required：范围两侧皆空 valueMissing；有值（含半选）后合法', () => {
    const el = mount({ type: 'daterange', required: '', name: 'range' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    expect(fake.setValidity.mock.calls.at(-1)?.[0]).toEqual({ valueMissing: true })
    el.setAttribute('value', '["2026-08-05","2026-08-15"]')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
    // 半选（一侧空）仍视为已填，不触发 valueMissing
    el.setAttribute('value', '["2026-08-05",""]')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(input(el).disabled).toBe(true)
    el.formDisabledCallback(false)
    expect(input(el).disabled).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦 shadow 内 trigger；点击 trigger 本身不重复聚焦', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    input(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内 trigger 输入框', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

// ---- P2 能力缺口批：separator / prefix-icon·suffix-icon 插槽 / default-time ----

describe('P2 批：separator 范围分隔符', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('缺省分隔符为 ~（既有显示契约不变）', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]' })
    expect(input(el).value).toBe('2026-08-05 ~ 2026-08-15')
  })

  it('separator 自定义分隔符即时生效（显示层，value 契约不变）', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', separator: ' 至 ' })
    expect(input(el).value).toBe('2026-08-05 至 2026-08-15')
    expect(el.getAttribute('value')).toBe('["2026-08-05","2026-08-15"]')
    el.setAttribute('separator', '→')
    expect(input(el).value).toBe('2026-08-05→2026-08-15')
  })

  it('separator 移除后回落 ~', () => {
    const el = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]', separator: ' 至 ' })
    el.removeAttribute('separator')
    expect(input(el).value).toBe('2026-08-05 ~ 2026-08-15')
  })
})

describe('P2 批：prefix-icon / suffix-icon 插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** 模拟宿主分发具名插槽内容（happy-dom 不自动派 slotchange，手动触发与 input-number 同套路） */
  function assignSlot(el: OASDatePicker, name: string): void {
    const span = document.createElement('span')
    span.setAttribute('slot', name)
    span.textContent = '★'
    el.appendChild(span)
    el.shadowRoot!.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)!.dispatchEvent(new Event('slotchange'))
  }

  it('缺省隐藏；slot 分发后显示并给 trigger 文本让位（has-prefix / has-suffix）', () => {
    const el = mount({ value: '2026-08-09' })
    const prefix = el.shadowRoot!.querySelector<HTMLElement>('[part="prefix-icon"]')!
    const suffix = el.shadowRoot!.querySelector<HTMLElement>('[part="suffix-icon"]')!
    expect(prefix.hidden).toBe(true)
    expect(suffix.hidden).toBe(true)
    expect(input(el).classList.contains('has-prefix')).toBe(false)
    expect(input(el).classList.contains('has-suffix')).toBe(false)
    assignSlot(el, 'prefix-icon')
    expect(prefix.hidden).toBe(false)
    expect(input(el).classList.contains('has-prefix')).toBe(true)
    assignSlot(el, 'suffix-icon')
    expect(suffix.hidden).toBe(false)
    expect(input(el).classList.contains('has-suffix')).toBe(true)
  })

  it('clearable 清除钮可见时后缀图标让位隐藏（同区动作钮优先），清空后恢复', () => {
    const el = mount({ value: '2026-08-09', clearable: '' })
    assignSlot(el, 'suffix-icon')
    const suffix = el.shadowRoot!.querySelector<HTMLElement>('[part="suffix-icon"]')!
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.hidden).toBe(false)
    expect(suffix.hidden).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.click()
    expect(suffix.hidden).toBe(false)
  })

  it('CSS 契约：affix 定位走逻辑属性（inset-inline-*）且 [hidden] 兜底显示', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('.affix-icon.prefix-icon')
    expect(css).toContain('.affix-icon.suffix-icon')
    expect(css).toContain('inset-inline-start')
    expect(css).toContain('inset-inline-end')
    expect(css).toMatch(/\.affix-icon\[hidden\]\s*\{[^}]*display:\s*none/)
  })
})

describe('P2 批：default-time 范围默认时刻', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function hourSelected(el: OASDatePicker, side: 'start' | 'end'): string | null {
    const sel = `.time-section[data-side="${side}"] .time-col[data-unit="h"] .time-option.selected`
    return el.shadowRoot!.querySelector<HTMLElement>(sel)?.textContent ?? null
  }

  it('空值 + default-time：面板起止时间列默认选中，选日期确定后提交带默认时刻', () => {
    const el = mount({ type: 'datetimerange', 'default-value': '2026-08-15', 'default-time': '["09:00","18:30"]' })
    open(el)
    expect(hourSelected(el, 'start')).toBe('09')
    expect(hourSelected(el, 'end')).toBe('18')
    day(el, '2026-08-10').click()
    day(el, '2026-08-20').click()
    let change: unknown
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('[part="confirm"]')!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-10T09:00:00","2026-08-20T18:30:00"]')
    expect(change).toEqual({ value: ['2026-08-10T09:00:00', '2026-08-20T18:30:00'] })
  })

  it('值端点已带时刻：面板跟随已有时刻，不被 default-time 覆盖', () => {
    const el = mount({
      type: 'datetimerange',
      value: '["2026-08-10T09:00:00","2026-08-20T18:00:00"]',
      'default-time': '["06:00:00","22:00:00"]',
    })
    open(el)
    expect(hourSelected(el, 'start')).toBe('09')
    expect(hourSelected(el, 'end')).toBe('18')
  })

  it('值缺时间部分：面板补 default-time；未设置时补内置惯例 00:00:00 / 23:59:59', () => {
    const withAttr = mount({
      type: 'datetimerange',
      value: '["2026-08-10","2026-08-20"]',
      'default-time': '["08:00:00","20:00:00"]',
    })
    open(withAttr)
    expect(hourSelected(withAttr, 'start')).toBe('08')
    expect(hourSelected(withAttr, 'end')).toBe('20')

    const plain = mount({ type: 'datetimerange', value: '["2026-08-10","2026-08-20"]' })
    open(plain)
    expect(hourSelected(plain, 'start')).toBe('00')
    expect(hourSelected(plain, 'end')).toBe('23')
  })

  it('快捷预设按 default-time 补时刻；未设置保持内置惯例', () => {
    const plain = mount({ type: 'datetimerange', 'default-value': '2026-08-15' })
    plain.shortcuts = [{ label: '固定范围', value: ['2026-08-10', '2026-08-20'] }]
    open(plain)
    plain.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(plain.getAttribute('value')).toBe('["2026-08-10T00:00:00","2026-08-20T23:59:59"]')

    const custom = mount({
      type: 'datetimerange',
      'default-value': '2026-08-15',
      'default-time': '["08:30:00","17:30:00"]',
    })
    custom.shortcuts = [{ label: '固定范围', value: ['2026-08-10', '2026-08-20'] }]
    open(custom)
    custom.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(custom.getAttribute('value')).toBe('["2026-08-10T08:30:00","2026-08-20T17:30:00"]')
  })

  it('default-time 单串形态：起止两端同值', () => {
    const el = mount({ type: 'datetimerange', 'default-value': '2026-08-15', 'default-time': '12:00' })
    open(el)
    expect(hourSelected(el, 'start')).toBe('12')
    expect(hourSelected(el, 'end')).toBe('12')
  })

  it('非法 default-time 回落内置惯例（00:00:00 / 23:59:59）', () => {
    const el = mount({ type: 'datetimerange', 'default-value': '2026-08-15', 'default-time': '["bad","25:00:00"]' })
    open(el)
    expect(hourSelected(el, 'start')).toBe('00')
    expect(hourSelected(el, 'end')).toBe('23')
  })
})

// timezone 时区通道：固定绝对时刻 2026-09-08T17:30:00Z —— UTC/纽约为 09-08，上海为 09-09（跨日）
describe('OASDatePicker timezone（时区锚点）', () => {
  const FIXED = new Date(Date.UTC(2026, 8, 8, 17, 30, 0))

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useFakeTimers()
    vi.setSystemTime(FIXED)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function todayCell(el: OASDatePicker, gridIndex = 0): string | null {
    return grids(el)[gridIndex]!.querySelector('.day.today')?.getAttribute('data-date') ?? null
  }

  function localISO(): string {
    const d = new Date()
    const p = (v: number): string => String(v).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }

  it('面板「今天」高亮按 timezone=UTC', () => {
    const el = mount({ timezone: 'UTC' })
    open(el)
    expect(todayCell(el)).toBe('2026-09-08')
  })

  it('面板「今天」高亮按 timezone=Asia/Shanghai（跨日）', () => {
    const el = mount({ timezone: 'Asia/Shanghai' })
    open(el)
    expect(todayCell(el)).toBe('2026-09-09')
  })

  it('缺省 timezone：面板「今天」高亮回落宿主本地时区', () => {
    const el = mount()
    open(el)
    expect(todayCell(el)).toBe(localISO())
  })

  it('运行时切换 timezone：已展开面板「今天」高亮即时跟随', () => {
    const el = mount({ timezone: 'UTC' })
    open(el)
    expect(todayCell(el)).toBe('2026-09-08')
    el.setAttribute('timezone', 'Asia/Shanghai')
    expect(todayCell(el)).toBe('2026-09-09')
  })

  it('快捷预设「今天」按目标时区解析（Asia/Shanghai → 次日）', () => {
    const el = mount({ timezone: 'Asia/Shanghai' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(el.getAttribute('value')).toBe('2026-09-09')
  })

  it('daterange 快捷预设「今天」两端同为目标时区当日', () => {
    const el = mount({ type: 'daterange', timezone: 'UTC' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(el.getAttribute('value')).toBe('["2026-09-08","2026-09-08"]')
  })

  it('datetimerange 快捷预设：日期与默认时刻按目标时区推导', () => {
    const el = mount({ type: 'datetimerange', timezone: 'Asia/Shanghai' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('.shortcut')!.click()
    expect(el.getAttribute('value')).toBe('["2026-09-09T00:00:00","2026-09-09T23:59:59"]')
  })

  it('datetime「今天」按钮锚定目标时区当日', () => {
    const el = mount({ type: 'datetime', timezone: 'Asia/Shanghai' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="today"]')!.click()
    el.shadowRoot!.querySelector<HTMLElement>('[part="confirm"]')!.click()
    expect(el.getAttribute('value')).toBe('2026-09-09T00:00:00')
  })

  it('非法 timezone：回落本地 + 仅告警一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = mount({ timezone: 'Nowhere/Land' })
    open(bad)
    const local = mount()
    open(local)
    expect(todayCell(bad)).toBe(todayCell(local))
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain('timezone')
  })

  it('timezone 不影响 value 契约回显', () => {
    const el = mount({ timezone: 'America/New_York', value: '2026-08-09' })
    expect(input(el).value).toBe('2026-08-09')
    expect(el.getAttribute('value')).toBe('2026-08-09')
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 window scroll/resize 重定位监听恢复（reposition 类字段化 + onReconnect 重挂）', () => {
    const el = mount()
    const host = el as unknown as { repositionOnViewportChange: () => void }
    expect(host.repositionOnViewportChange, 'reposition 已类字段化（接线前置）').toBeTypeOf('function')
    const original = host.repositionOnViewportChange.bind(el)
    let calls = 0
    host.repositionOnViewportChange = (): void => {
      calls++
      original()
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 断开重连后 window scroll/resize 应触发展开态重定位（cleanup 摘除 → onReconnect 重挂）
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    expect(calls, '重连后 scroll/resize 监听恢复').toBe(2)
  })

  it('重连后再断开：onReconnect 重挂的 window resize/scroll 监听随 cleanup 摘除', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 第二次断开：重挂的 resize/scroll 必须在 cleanup 中摘除，不再触发展开态重定位
    el.remove()
    computePositionMock.mockClear()
    window.dispatchEvent(new Event('resize'))
    window.dispatchEvent(new Event('scroll'))
    expect(computePositionMock.mock.calls.length, '断开后 resize/scroll 不应再触发重定位').toBe(0)
  })
})

describe('onReconnect watchMobileSheetMode 重挂（重连后移动断点监听不失效）', () => {
  it('断开重连后 watchMobileSheetMode 重挂（spy matchMedia 监听计数——重挂一次不叠）', () => {
    const el = mount()
    // watchMobileSheetMode 内部 matchMedia(query).addEventListener——spy 全局 matchMedia 的 addEventListener
    let adds = 0
    const origMatchMedia = window.matchMedia.bind(window)
    window.matchMedia = ((query: string) => {
      const mq = origMatchMedia(query)
      const origAdd = mq.addEventListener.bind(mq)
      mq.addEventListener = ((...args: Parameters<typeof mq.addEventListener>) => {
        adds++
        return origAdd(...args)
      }) as typeof mq.addEventListener
      return mq
    }) as typeof window.matchMedia
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    try {
      // watchMobileSheetMode 建两个 MQL（coarse pointer + 窄视口——mobile-sheet.ts 双查询），重挂一次 adds=2
      expect(adds, '重连后 watchMobileSheetMode 重挂一次（双 MQL 补挂不叠）').toBe(2)
    } finally {
      window.matchMedia = origMatchMedia
    }
  })
})

describe('OASDatePicker value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('get value 返回当前值（等价 getFormValue 语义）：单值初值 + 面板点选后新值；multiple 解析数组', () => {
    const el = mount({ value: '2026-08-09' })
    expect(el.value).toBe('2026-08-09')
    open(el)
    day(el, '2026-08-15').click()
    expect(el.getAttribute('value')).toBe('2026-08-15')
    expect(el.value).toBe('2026-08-15')

    const multi = mount({ multiple: '', value: '2026-08-09' })
    expect(multi.value).toEqual(['2026-08-09'])
    open(multi)
    day(multi, '2026-08-20').click()
    expect(multi.value).toEqual(['2026-08-09', '2026-08-20'])

    const empty = mount()
    expect(empty.value).toBe('')
  })

  it('set value 写受控属性并即时回显 trigger，零事件；空值移除属性', () => {
    const el = mount({ value: '2026-08-09' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.addEventListener('oas-clear', () => fired++)
    el.value = '2026-09-12'
    expect(el.getAttribute('value')).toBe('2026-09-12')
    expect(input(el).value).toBe('2026-09-12')
    expect(el.value).toBe('2026-09-12')
    expect(fired).toBe(0)
    el.value = ''
    expect(el.hasAttribute('value')).toBe(false)
    expect(input(el).value).toBe('')
    expect(el.value).toBe('')
  })

  it('set value 数组形态（range）写 JSON 序列化属性；同值强制写入重锚展开态面板选中', () => {
    const range = mount({ type: 'daterange', value: '["2026-08-05","2026-08-15"]' })
    let fired = 0
    range.addEventListener('oas-change', () => fired++)
    range.value = ['2026-08-10', '2026-08-20']
    expect(range.getAttribute('value')).toBe('["2026-08-10","2026-08-20"]')
    expect(range.value).toEqual(['2026-08-10', '2026-08-20'])
    expect(input(range).value).toContain('2026-08-10')
    expect(fired).toBe(0)
    // 展开态：内部半选态被同值 property 写入强制重锚（同值 setAttribute 不触发回调，update/bootPanel 兜底）
    open(range)
    day(range, '2026-09-01').click() // 重选起点（半选未提交）
    expect(day(range, '2026-08-10').classList.contains('range-start')).toBe(false)
    range.value = ['2026-08-10', '2026-08-20']
    expect(day(range, '2026-08-10').classList.contains('range-start')).toBe(true)
    expect(day(range, '2026-08-20').classList.contains('range-end')).toBe(true)
    expect(fired).toBe(0)
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')
    expect(desc).toBeDefined()
    expect(typeof desc!.get).toBe('function')
    expect(typeof desc!.set).toBe('function')
    el.value = '2026-08-09'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

describe('caption-layout=dropdown（标题换月/年下拉，dob 远年快速跳转）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function captionSel(el: OASDatePicker, part: 'caption-month' | 'caption-year'): HTMLSelectElement {
    return el.shadowRoot!.querySelector<HTMLSelectElement>(`[part="${part}"]`)!
  }

  it('默认标题按钮模式：面板无下拉（回归）', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    expect(el.shadowRoot!.querySelectorAll('.caption-select').length).toBe(0)
    expect(el.shadowRoot!.querySelectorAll('[part="title"]').length).toBe(1)
  })

  it('dropdown：面板头部渲染月/年下拉（part + aria-label + 选中项为视图月/年）', () => {
    const el = mount({ value: '2026-08-09', 'caption-layout': 'dropdown' })
    open(el)
    const m = captionSel(el, 'caption-month')
    const y = captionSel(el, 'caption-year')
    expect(m.getAttribute('aria-label')).toBe('选择月份')
    expect(y.getAttribute('aria-label')).toBe('选择年份')
    // 月下拉 12 项、选中视图月（8 月 → value '7'，0 基）
    expect(m.options.length).toBe(12)
    expect(m.value).toBe('7')
    // 年下拉含视图年且选中
    expect(y.value).toBe('2026')
    expect([...y.options].some((o) => o.value === '2026' && o.selected)).toBe(true)
  })

  it('zh locale 下年下拉排在月下拉之前（标题顺序随语言习惯）', () => {
    const el = mount({ value: '2026-08-09', 'caption-layout': 'dropdown' })
    open(el)
    const m = captionSel(el, 'caption-month')
    const y = captionSel(el, 'caption-year')
    // compareDocumentPosition FOLLOWING：m 在 y 之后 → 年前月后
    expect(!!(y.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
  })

  it('年下拉默认窗口：[今年-100, 今年+10] 并包含视图年（远年视图扩张不收窄窗口）', () => {
    const el = mount({ value: '2026-08-09', 'caption-layout': 'dropdown' })
    open(el)
    const y = captionSel(el, 'caption-year')
    const thisYear = new Date().getFullYear()
    let values = [...y.options].map((o) => Number(o.value))
    expect(values[0]).toBe(thisYear - 100)
    expect(values[values.length - 1]).toBe(thisYear + 10)
    // 视图年越过窗口边界时窗口扩含视图年（默认窗口本身不消失）
    const far = mount({ 'caption-layout': 'dropdown' })
    far.setAttribute('default-value', `${thisYear + 30}-06-15`)
    open(far)
    const fy = captionSel(far, 'caption-year')
    values = [...fy.options].map((o) => Number(o.value))
    expect(values[0], '窗口起点仍为今年-100').toBe(thisYear - 100)
    expect(values[values.length - 1], '窗口终点扩含视图年').toBe(thisYear + 30)
    expect(fy.value).toBe(String(thisYear + 30))
  })

  it('选年跳远年：日格重建到目标年、value 与 trigger 显示不变、不派发 oas-change', () => {
    const el = mount({ value: '2026-08-09', 'caption-layout': 'dropdown' })
    open(el)
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    const y = captionSel(el, 'caption-year')
    y.value = '1962'
    y.dispatchEvent(new Event('change', { bubbles: true }))
    // 日格重建到 1962 年 8 月
    const days = [...el.shadowRoot!.querySelectorAll('.day')].map((d) => d.getAttribute('data-date'))
    expect(days.some((d) => d!.startsWith('1962-08'))).toBe(true)
    // 纯导航：值契约不变
    expect(el.getAttribute('value')).toBe('2026-08-09')
    expect(input(el).value).toBe('2026-08-09')
    expect(fired).toBe(0)
  })

  it('选月跳转：日格切到同年目标月', () => {
    const el = mount({ value: '2026-08-09', 'caption-layout': 'dropdown' })
    open(el)
    const m = captionSel(el, 'caption-month')
    m.value = '2'
    m.dispatchEvent(new Event('change', { bubbles: true }))
    const days = [...el.shadowRoot!.querySelectorAll('.day')].map((d) => d.getAttribute('data-date'))
    expect(days.some((d) => d!.startsWith('2026-03'))).toBe(true)
    expect(el.getAttribute('value')).toBe('2026-08-09')
  })

  it('min/max 收缩月下拉可选项（界外月 disabled）', () => {
    const el = mount({ value: '2026-08-09', min: '2026-03-01', max: '2026-10-31', 'caption-layout': 'dropdown' })
    open(el)
    const m = captionSel(el, 'caption-month')
    const disabled = [...m.options].filter((o) => o.disabled).map((o) => o.value)
    // 1/2 月整月早于 min，11/12 月整月晚于 max
    expect(disabled.sort()).toEqual(['0', '1', '10', '11'])
  })

  it('week 类型同样生效；month 类型不渲染下拉（回归）', () => {
    const week = mount({ type: 'week', value: '2026-W32', 'caption-layout': 'dropdown' })
    open(week)
    expect(week.shadowRoot!.querySelectorAll('[part="caption-month"]').length).toBe(1)

    const month = mount({ type: 'month', value: '2026-08', 'caption-layout': 'dropdown' })
    open(month)
    expect(month.shadowRoot!.querySelectorAll('.caption-select').length).toBe(0)
  })

  it('buttons 模式在途切到 dropdown：残留的月子面板被重置为日网格（不与下拉并存）', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="title"]')!.click()
    expect(el.shadowRoot!.querySelectorAll('.month-cell').length).toBe(12)
    // open 态切属性（宿主动态切换）：months 子面板残留会让月网格与 caption 下拉并存
    el.setAttribute('caption-layout', 'dropdown')
    expect(el.shadowRoot!.querySelector('.month-cell')).toBeNull()
    expect(el.shadowRoot!.querySelectorAll('[part="caption-year"]').length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('.day').length).toBe(42)
  })

  it('切月子面板不产出「无 row 子节点的 role=grid」（axe aria-required-children，单栏残留缺口）；切回日档恢复 grid 契约', () => {
    const el = mount({ value: '2026-08-09' })
    open(el)
    // 日档：容器是带 row 子节点的 role=grid
    const gridDays = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!
    expect(gridDays.getAttribute('role')).toBe('grid')
    expect(gridDays.querySelectorAll('[role="row"]').length, '日网格行数覆盖整月（≥5）').toBeGreaterThanOrEqual(5)
    // 点标题切到月面板：.months 无 row 子节点——容器不得挂 role=grid
    el.shadowRoot!.querySelector<HTMLElement>('[part="title"]')!.click()
    const gridMonths = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!
    expect(gridMonths.querySelectorAll('.month-cell').length).toBe(12)
    expect(gridMonths.getAttribute('role'), '月子面板容器不得挂 role=grid（无 row 子节点）').toBeNull()
    // 选月切回日档：grid 契约恢复
    ;(gridMonths.querySelector('.month-cell') as HTMLElement | null)?.click()
    const gridBack = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!
    expect(gridBack.getAttribute('role')).toBe('grid')
    expect(
      gridBack.querySelectorAll('[role="row"]').length,
      '切回日档 row 结构恢复（≥5 整月覆盖）',
    ).toBeGreaterThanOrEqual(5)
  })
})

// ---- ：清空按钮键盘可达（Tab 序 + 可读名称） ----

describe('OASDatePicker 清空按钮键盘可达', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('clear-btn 为原生 button 且进入 Tab 序（无 tabindex="-1"）、有可读名称', () => {
    const el = mount({ value: '2026-08-09', clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.tagName).toBe('BUTTON')
    expect(clearBtn.hasAttribute('tabindex')).toBe(false)
    expect(clearBtn.tabIndex).toBe(0)
    expect(clearBtn.getAttribute('aria-label')).toBe('清除')
  })

  it('面板展开时清空按钮仍可聚焦（不移出 Tab 序）', () => {
    const el = mount({ value: '2026-08-09', clearable: '' })
    open(el)
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(false)
    expect(clearBtn.tabIndex).toBe(0)
  })

  it('键盘激活清空后焦点交还 trigger（按钮隐藏不丢焦点）', () => {
    const el = mount({ value: '2026-08-09', clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    clearBtn.focus()
    // 原生 button 键盘激活序列：keydown → click
    clearBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    clearBtn.click()
    expect(el.getAttribute('value')).toBeNull()
    expect(el.shadowRoot!.activeElement, '清空后焦点交还 trigger').toBe(input(el))
  })
})

// 回归：内建命名回退（placeholder）必须走基类 setFallbackInnerLabel——外部 <label for> 转发的
// 名称优先。value property setter / locale 切换都直调 update()（无 runUpdateAndNotify 尾部
// re-sync），直写 setAttribute('aria-label') 会踩掉外部名。
describe('外部 label 命名优先级（update 直调路径）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('外部 <label for> + value property + locale 切换都不踩外部名，解除后恢复回退名', async () => {
    const el = mount()
    el.id = 'date-picker-fa-target'
    const label = document.createElement('label')
    label.htmlFor = 'date-picker-fa-target'
    label.textContent = '出生日期'
    document.body.append(label)
    await new Promise((r) => setTimeout(r, 0))
    expect(trigger(el).getAttribute('aria-label'), '外部 label 已转发').toBe('出生日期')

    el.value = '2026-01-01' // property setter → this.update() 直调
    expect(trigger(el).getAttribute('aria-label'), 'value property 赋值不得踩外部名').toBe('出生日期')

    setLocale(en) // translator 变更 → this.update() 直调
    expect(trigger(el).getAttribute('aria-label'), 'locale 切换不得踩外部名').toBe('出生日期')

    setLocale('zh-CN')
    label.remove()
    await new Promise((r) => setTimeout(r, 0))
    el.value = '2026-02-01'
    expect(trigger(el).getAttribute('aria-label'), '外部 label 解除后恢复内建回退名').toBe('请选择日期')
  })
})

// ---- ranges 快捷区间预设 + 范围联动细节 ----

describe('OASDatePicker ranges 快捷区间预设（声明式 JSON 通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function shortcutsOf(el: OASDatePicker): HTMLButtonElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.shortcut')]
  }

  it('ranges：合法 JSON 渲染预设按钮，点击应用值 + 派发 oas-change + 关闭；倒置端点自动交换', () => {
    const el = mount({
      type: 'daterange',
      ranges:
        '[{"label":"上旬","start":"2026-08-01","end":"2026-08-10"},{"label":"倒置","start":"2026-08-20","end":"2026-08-12"}]',
    })
    open(el)
    const btns = shortcutsOf(el)
    expect(btns.map((b) => b.textContent)).toEqual(['上旬', '倒置'])
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-01","2026-08-10"]')
    expect(detail).toEqual({ value: ['2026-08-01', '2026-08-10'] })
    expect(expanded(el)).toBe('false')
    // 倒置项：端点对调后应用
    open(el)
    btns[1]!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-12","2026-08-20"]')
  })

  it('ranges：非法 JSON / 非数组整体忽略，回落内置预设并仅告警一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = mount({ type: 'daterange', ranges: 'not-json' })
    open(bad)
    const labels = shortcutsOf(bad).map((b) => b.textContent)
    expect(labels).toContain('今天')
    expect(labels).toContain('本周')
    const nonArray = mount({ type: 'daterange', ranges: '{"label":"x"}' })
    open(nonArray)
    expect(shortcutsOf(nonArray).map((b) => b.textContent)).toContain('今天')
    expect(warn).toHaveBeenCalledTimes(2) // 两个实例各一次（实例级去重）
    expect(String(warn.mock.calls[0]![0])).toContain('ranges')
    warn.mockRestore()
  })

  it('ranges：非法项清洗（缺 label / 缺 start / 日期不可解析逐项丢弃，合法项保留）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      type: 'daterange',
      ranges:
        '[{"label":"好","start":"2026-08-01","end":"2026-08-10"},{"start":"2026-08-01","end":"2026-08-10"},{"label":"缺起","end":"2026-08-10"},{"label":"坏日期","start":"abc","end":"2026-08-10"},["not","an","object"]]',
    })
    open(el)
    expect(shortcutsOf(el).map((b) => b.textContent)).toEqual(['好'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain('4 个非法项')
    warn.mockRestore()
  })

  it('ranges：非范围类型忽略（区间预设对单值无意义，date 仍渲染内置「今天」）', () => {
    const el = mount({ type: 'date', ranges: '[{"label":"区间","start":"2026-08-01","end":"2026-08-10"}]' })
    open(el)
    const labels = shortcutsOf(el).map((b) => b.textContent)
    expect(labels).toContain('今天')
    expect(labels).not.toContain('区间')
  })

  it('ranges：monthrange / yearrange 端点按各自类型解析提交', () => {
    const month = mount({ type: 'monthrange', ranges: '[{"label":"上半年","start":"2026-01","end":"2026-06"}]' })
    open(month)
    shortcutsOf(month)[0]!.click()
    expect(month.getAttribute('value')).toBe('["2026-01","2026-06"]')

    const year = mount({ type: 'yearrange', ranges: '[{"label":"三年","start":"2024","end":"2026"}]' })
    open(year)
    shortcutsOf(year)[0]!.click()
    expect(year.getAttribute('value')).toBe('["2024","2026"]')
  })

  it('ranges：端点宽容解析（2026/8/5 形式）归一为 value 契约格式', () => {
    const el = mount({ type: 'daterange', ranges: '[{"label":"宽容","start":"2026/8/5","end":"2026-08-15"}]' })
    open(el)
    shortcutsOf(el)[0]!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-05","2026-08-15"]')
  })

  it('ranges：端点命中 disabled-date → 预设置灰不可点；未命中可点', () => {
    const el = mount({
      type: 'daterange',
      ranges:
        '[{"label":"撞禁用","start":"2026-08-10","end":"2026-08-15"},{"label":"干净","start":"2026-08-01","end":"2026-08-05"}]',
    })
    el.disabledDate = (d) => d.getDate() === 10
    open(el)
    const btns = shortcutsOf(el)
    expect(btns[0]!.disabled).toBe(true)
    expect(btns[0]!.getAttribute('aria-disabled')).toBe('true')
    expect(btns[1]!.disabled).toBe(false)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    expect(detail).toBeUndefined()
    expect(el.hasAttribute('value')).toBe(false)
    btns[1]!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-01","2026-08-05"]')
  })

  it('ranges：端点越 min/max 边界 → 预设置灰（与网格可选性同口径）', () => {
    const el = mount({
      type: 'daterange',
      min: '2026-08-05',
      max: '2026-08-25',
      ranges:
        '[{"label":"越界","start":"2026-08-01","end":"2026-08-10"},{"label":"界内","start":"2026-08-06","end":"2026-08-20"}]',
    })
    open(el)
    const btns = shortcutsOf(el)
    expect(btns[0]!.disabled).toBe(true)
    expect(btns[1]!.disabled).toBe(false)
  })

  it('ranges：内置默认预设同样受 min/max 置灰约束（无 min/max 时全部可点）', () => {
    const plain = mount({ type: 'daterange' })
    open(plain)
    expect(shortcutsOf(plain).every((b) => !b.disabled)).toBe(true)
    const bounded = mount({ type: 'daterange', max: '2026-01-01' })
    open(bounded)
    expect(shortcutsOf(bounded).some((b) => b.disabled)).toBe(true)
  })

  it('ranges：声明式属性优先于 shortcuts property（同场时 attribute 赢）', () => {
    const el = mount({ type: 'daterange', ranges: '[{"label":"属性通道","start":"2026-08-01","end":"2026-08-10"}]' })
    el.shortcuts = [{ label: 'property 通道', value: ['2026-09-01', '2026-09-10'] }]
    open(el)
    const btns = shortcutsOf(el)
    expect(btns.map((b) => b.textContent)).toEqual(['属性通道'])
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('["2026-08-01","2026-08-10"]')
  })

  it('ranges：动态改属性（展开态）即时重渲预设', () => {
    const el = mount({ type: 'daterange', ranges: '[{"label":"A","start":"2026-08-01","end":"2026-08-05"}]' })
    open(el)
    expect(shortcutsOf(el).map((b) => b.textContent)).toEqual(['A'])
    el.setAttribute('ranges', '[{"label":"B","start":"2026-09-01","end":"2026-09-10"}]')
    expect(shortcutsOf(el).map((b) => b.textContent)).toEqual(['B'])
  })

  it('ranges：type 运行时切换后按新端点精度重解析（缓存键含端点类型，预设不消失）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // 月精度端点串（'2026-01'）在 date 精度下不可解析 → 初轮整批丢弃，回落内置预设
    const el = mount({ type: 'daterange', ranges: '[{"label":"上半年","start":"2026-01","end":"2026-06"}]' })
    open(el)
    expect(shortcutsOf(el).map((b) => b.textContent)).not.toContain('上半年')
    // 运行时切成 monthrange：端点类型变为 month，必须重解析而不是复用旧缓存（旧实现返回 null → 预设消失）
    el.setAttribute('type', 'monthrange')
    expect(shortcutsOf(el).map((b) => b.textContent)).toContain('上半年')
    warn.mockRestore()
  })

  it('手输同刻边界（起 = 止）合法提交', () => {
    const el = mount({ type: 'daterange' })
    type(el, '2026-09-05 ~ 2026-09-05')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('["2026-09-05","2026-09-05"]')
    expect(input(el).value).toBe('2026-09-05 ~ 2026-09-05')
  })

  it('clearable：范围一键双清（value 移除 + oas-clear 携清空前的双端 + oas-change 空值）', () => {
    const el = mount({ type: 'daterange', clearable: '', value: '["2026-08-05","2026-08-15"]' })
    const events: string[] = []
    let clearDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-clear', (e: Event) => {
      events.push('clear')
      clearDetail = (e as CustomEvent).detail
    })
    el.addEventListener('oas-change', (e: Event) => {
      events.push('change')
      changeDetail = (e as CustomEvent).detail
    })
    el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.click()
    expect(el.hasAttribute('value')).toBe(false)
    expect(input(el).value).toBe('')
    expect(events).toEqual(['clear', 'change'])
    expect(clearDetail).toEqual({ value: ['2026-08-05', '2026-08-15'] })
    expect(changeDetail).toEqual({ value: '' })
  })

  it('预设与手动混用后预设不高亮（无 selected/active/aria-pressed 残留）', () => {
    const el = mount({ type: 'daterange', ranges: '[{"label":"上旬","start":"2026-08-01","end":"2026-08-10"}]' })
    open(el)
    shortcutsOf(el)[0]!.click() // 预设应用并关闭
    open(el)
    // 手动改值（面板内点选起点 + 终点）
    day(el, '2026-08-05').click()
    day(el, '2026-08-20', 0).click()
    const btns = shortcutsOf(el)
    expect(btns.length).toBe(1)
    expect(btns[0]!.classList.contains('selected')).toBe(false)
    expect(btns[0]!.classList.contains('active')).toBe(false)
    expect(btns[0]!.getAttribute('aria-pressed')).toBeNull()
  })

  it('CSS：预设置灰规则（disabled 选择器 + token 链）存在', () => {
    const el = mount({ type: 'daterange' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('.shortcut:disabled')
    expect(css).toContain('--oas-color-bg-disabled')
  })
})

describe('OASDatePicker 面板可达性与范围导航名（axe aria-required-attr / button-name）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('aria-controls 常挂且指向 shadow 内存在的面板（收起/展开态都保留）', () => {
    const el = mount()
    const id = input(el).getAttribute('aria-controls')
    expect(id, 'aria-controls 指向常驻面板').toBe('oas-date-picker-panel')
    expect(el.shadowRoot!.querySelector(`#${id}`)).toBe(panel(el))
    open(el)
    expect(expanded(el)).toBe('true')
    expect(input(el).getAttribute('aria-controls')).toBe(id)
  })

  it('daterange 双栏每格导航钮都有非空可访问名（日档：上一月/下一月）', () => {
    const el = mount({ type: 'daterange' })
    open(el)
    const navs = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="prev"], .range-grid [part="next"]'),
    ]
    expect(navs.length).toBe(4)
    const labels = navs.map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual(['上一月', '下一月', '上一月', '下一月'])
    // 视觉可感知内容：有可访问名但无字形的按钮对用户就是空灰块（与单栏面板同字形）
    expect(navs.map((b) => b.textContent?.trim())).toEqual(['‹', '›', '‹', '›'])
  })

  it('monthrange 双栏导航钮按年档命名（上一年/下一年）', () => {
    const el = mount({ type: 'monthrange' })
    open(el)
    const labels = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="prev"], .range-grid [part="next"]'),
    ].map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual(['上一年', '下一年', '上一年', '下一年'])
  })

  it('yearrange 双栏（年代页）导航钮同样非空命名', () => {
    const el = mount({ type: 'yearrange' })
    open(el)
    const labels = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="prev"], .range-grid [part="next"]'),
    ].map((b) => b.getAttribute('aria-label'))
    expect(labels).toEqual(['上一年', '下一年', '上一年', '下一年'])
  })

  it('range 面板重渲染（翻页）后导航名仍在（不随 innerHTML 重建丢失）', () => {
    const el = mount({ type: 'daterange' })
    open(el)
    el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="next"]')[0]!.click()
    const navs = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="prev"], .range-grid [part="next"]'),
    ]
    expect(navs.length).toBe(4)
    expect(navs.map((b) => b.getAttribute('aria-label'))).toEqual(['上一月', '下一月', '上一月', '下一月'])
  })

  it('月/年档 range 不产出「无 row 子节点的 role=grid」（axe aria-required-children）；日档保留 row 结构', () => {
    // 日档：grid 角色保留，且每格都有 role=row 子节点（renderPickerMonthGrid 产出）
    const day = mount({ type: 'daterange' })
    open(day)
    const dayGrids = [...day.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="grid"]')]
    expect(dayGrids.length).toBe(2)
    for (const grid of dayGrids) {
      expect(grid.getAttribute('role')).toBe('grid')
      expect(
        grid.querySelectorAll(':scope > [role="row"]').length,
        '每格 row 子节点覆盖整月（≥5）',
      ).toBeGreaterThanOrEqual(5)
    }

    // 月/年档：容器不再挂 grid 角色（与单栏 month/year 面板一致），故全域无「无 row 的 role=grid」
    for (const type of ['monthrange', 'yearrange'] as const) {
      const el = mount({ type })
      open(el)
      const bad = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="grid"]')].filter(
        (grid) => grid.querySelector(':scope > [role="row"]') === null,
      )
      expect(bad, `${type}：存在缺 row 子节点的 role=grid`).toEqual([])
      for (const grid of el.shadowRoot!.querySelectorAll<HTMLElement>('.range-grid [part="grid"]')) {
        expect(grid.hasAttribute('role'), `${type}：月/年档容器不挂 role`).toBe(false)
      }
    }
  })
})

/** 可视视口桩：布局视口 800×700，可视带默认水平 [40, 800]、纵向 [120, 500] */
function stubVv() {
  const listeners = new Map<string, Set<() => void>>()
  const viewport = {
    width: 760,
    height: 380,
    offsetLeft: 40,
    offsetTop: 120,
    scale: 1,
    addEventListener(type: string, fn: () => void) {
      let set = listeners.get(type)
      if (!set) listeners.set(type, (set = new Set()))
      set.add(fn)
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn)
    },
  }
  const saved = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  return {
    mutate(patch: Partial<typeof viewport>, type: 'resize' | 'scroll' = 'scroll') {
      Object.assign(viewport, patch)
      for (const fn of listeners.get(type) ?? []) fn()
    },
    listenerCount() {
      let total = 0
      for (const set of listeners.values()) total += set.size
      return total
    },
    restore() {
      if (saved) Object.defineProperty(window, 'visualViewport', saved)
      else delete (window as { visualViewport?: unknown }).visualViewport
    },
  }
}

function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

describe('OASDatePicker visualViewport offset（可视带推移）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let vv: ReturnType<typeof stubVv>

  beforeEach(() => {
    document.body.innerHTML = ''
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    vv = stubVv()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vv.restore()
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  it('可视带 [40, 800] × [120, 500]：下方空间按带底 500 判定不提前翻转，贴带顶夹到 128px', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).getBoundingClientRect = () => rectOf(100, 200, 200, 32)
    ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    // 锚点底 232 + 面板 150 + gap 4 = 386 ≤ 带底 500 → 保持 bottom-start（旧按 380 翻 top 到 46px 带外）
    expect(ddOf(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(ddOf(el).style.top).toBe('236px')

    trigger(el).getBoundingClientRect = () => rectOf(100, 20, 200, 32)
    window.dispatchEvent(new Event('resize'))
    expect(ddOf(el).style.top, 'top 初值 56 < 带顶 120 → 夹到 128').toBe('128px')
  })

  it('offsetTop 动态推起（键盘）：vv scroll 驱动重定位，断开连接摘除监听', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).getBoundingClientRect = () => rectOf(100, 20, 200, 32)
    ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    expect(ddOf(el).style.top).toBe('128px')
    expect(vv.listenerCount(), '展开跟随订阅 vv resize + scroll').toBeGreaterThanOrEqual(2)
    vv.mutate({ offsetTop: 200 }, 'scroll')
    expect(ddOf(el).style.top, '可视带 → [200, 580]，夹到 208').toBe('208px')
    el.remove()
    expect(vv.listenerCount(), '断连必须退订').toBe(0)
  })

  it('offsetLeft=40：交叉轴右缘按带右缘 800 判定（780 ≤ 792 不提前翻转 end）', () => {
    const el = mount({ value: '2026-08-09', placement: 'bottom-start' })
    trigger(el).getBoundingClientRect = () => rectOf(580, 200, 100, 32)
    ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    // 旧按宽 760 判 780 > 752 误翻 end、再按高 380 翻成 top-end；带右缘 800 / 带底 500 下保持 bottom-start（left=580）
    expect(ddOf(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(ddOf(el).style.left).toBe('580px')
  })

  it('offsetLeft=40：bottom-end 左缘 40 越出带左缘 + padding（48）→ 翻回 bottom-start', () => {
    const el = mount({ value: '2026-08-09', placement: 'bottom-end' })
    trigger(el).getBoundingClientRect = () => rectOf(120, 200, 100, 32)
    ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 180, 150)
    open(el)
    // end 对齐 left = 220-180 = 40 < 48 → 翻 start（left=120）；旧按 8 判不翻且夹到 8px（带外）
    expect(ddOf(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(ddOf(el).style.left).toBe('120px')
  })
})

describe('RTL 交叉轴对齐（书写方向感知）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let vv: ReturnType<typeof stubVv> | null = null

  const lastCall = (): (typeof computePositionMock.mock.calls)[number] => {
    const calls = computePositionMock.mock.calls
    return calls[calls.length - 1]!
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    computePositionMock.mockClear()
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vv?.restore()
    vv = null
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  const bands: Array<[string, () => void]> = [
    [
      'offsetLeft=40 可视带 [40, 800]',
      () => {
        vv = stubVv()
      },
    ],
    ['offsetLeft=0 布局视口 [0, 800]', () => {}],
  ]

  for (const [label, setup] of bands) {
    it(`RTL ${label}：bottom-start 贴带右缘按右缘对齐不翻`, () => {
      setup()
      const el = mount({ value: '2026-08-09', placement: 'bottom-start', dir: 'rtl' })
      trigger(el).getBoundingClientRect = () => rectOf(600, 200, 100, 32)
      ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
      open(el)
      const call = lastCall()
      expect(call[2], 'RTL start 语义为右缘对齐且空间足够 → 不翻').toBe('bottom-start')
      expect((call[6] as { direction?: string }).direction).toBe('rtl')
      expect(ddOf(el).style.left, '面板右缘对齐触发器右缘：700 - 200 = 500').toBe('500px')
    })

    it(`RTL ${label}：bottom-start 左缘溢出 → 翻 bottom-end（左缘对齐）`, () => {
      setup()
      const el = mount({ value: '2026-08-09', placement: 'bottom-start', dir: 'rtl' })
      trigger(el).getBoundingClientRect = () => rectOf(100, 200, 100, 32)
      ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
      open(el)
      const call = lastCall()
      expect(call[2], 'RTL start 左缘溢出 → 翻 end').toBe('bottom-end')
      expect(ddOf(el).style.left, '翻 end 后左缘对齐触发器左缘').toBe('100px')
    })

    it(`RTL ${label}：bottom-end 贴带左缘按左缘对齐不翻`, () => {
      setup()
      const el = mount({ value: '2026-08-09', placement: 'bottom-end', dir: 'rtl' })
      trigger(el).getBoundingClientRect = () => rectOf(100, 200, 100, 32)
      ddOf(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
      open(el)
      const call = lastCall()
      expect(call[2], 'RTL end 语义为左缘对齐且空间足够 → 不翻').toBe('bottom-end')
      expect(ddOf(el).style.left, '面板左缘对齐触发器左缘').toBe('100px')
    })
  }
})

describe('Esc capture 补听（T81：WebKit/Safari 点击 trigger 不移动焦点，Esc 悬空回归）', () => {
  it('焦点在组件外（body target）：capture 关闭面板 + 消费事件 + 焦点归还 trigger', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    // happy-dom 的 click 会聚焦（对齐 chromium）；显式 blur 复现 WebKit「点击不聚焦、焦点悬空 body」形态
    document.body.setAttribute('tabindex', '-1')
    document.body.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'capture 补听必须消费 Esc（防穿透到底层 modal）').toBe(true)
    expect(expanded(el), '受控 open 指令已下达（宿主收 oas-open-change 关面板）').toBe('false')
    const ae = document.activeElement
    expect(ae === trigger(el) || ae === el, '焦点归还触发器').toBe(true)
  })

  it('焦点在组件内（trigger target）：交本地通道处置（capture 不抢，本地仍能关闭）', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    const btn = trigger(el)
    btn.focus()
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(expanded(el), '本地 Esc 关闭').toBe('false')
  })

  it('IME 组合态 Esc 不关闭不消费（取消组词语义，对齐本地 Esc 分支）', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(expanded(el), '组合期面板保持').toBe('true')
  })

  it('事件已被上层 preventDefault 时 capture 不重复消费', () => {
    const el = mount({ value: '2026-08-09' })
    // 上层 capture 先于组件 capture 注册（先执行 preventDefault，模拟同层先到者已消费）
    const front = (e: Event): void => e.preventDefault()
    document.addEventListener('keydown', front, true)
    trigger(el).click()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    document.removeEventListener('keydown', front, true)
    expect(expanded(el), '面板保持展开').toBe('true')
  })

  it('Tab 分支不回归：焦点在 body 派发 Tab 仍收面板', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(expanded(el)).toBe('false')
  })

  it('焦点被其他可聚焦元素接管时不消费 Esc（T81 回归：后开上层浮层抢焦点场景）', () => {
    const el = mount({ value: '2026-08-09' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    expect(expanded(el), '前置：非受控展开').toBe('true')

    // 模拟上层浮层/其他可聚焦元素接管焦点（modal B 打开后聚焦自身 dialog）
    const other = document.createElement('button')
    other.textContent = '上层浮层'
    document.body.appendChild(other)
    other.focus()
    expect(document.activeElement, '前置：焦点已被接管').toBe(other)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented, '焦点已被接管：不消费 Esc（交由 overlay-stack/宿主处理）').toBe(false)
    expect(expanded(el), '面板保持展开').toBe('true')
    expect(document.activeElement, '焦点不抢回 trigger').toBe(other)
  })
})

describe('size 别名等价（date-picker）', () => {
  it('sm/md/lg 与全称映射相同 data-size', () => {
    for (const [alias, full] of [
      ['sm', 'small'],
      ['md', 'medium'],
      ['lg', 'large'],
    ] as const) {
      const a = mount({ size: alias })
      const b = mount({ size: full })
      expect(a.getAttribute('data-size')).toBe(b.getAttribute('data-size'))
      expect(a.getAttribute('data-size')).toBe(full)
      a.remove()
      b.remove()
    }
  })
})
