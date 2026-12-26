import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { computePosition } from '../../overlay/floating/index.js'
import { OASTimePicker } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
// 包裹真实实现记录 computePosition 入参（行为不变），供浮层定位机制断言
vi.mock('../../overlay/floating/index.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../overlay/floating/index.js')>()
  return { ...mod, computePosition: vi.fn(mod.computePosition) }
})

const computePositionMock = vi.mocked(computePosition)

function mount(attrs: Record<string, string> = {}): OASTimePicker {
  const el = new OASTimePicker()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASTimePicker): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('[part="trigger"]')!
}

function dropdown(el: OASTimePicker): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="dropdown"]')!
}

function open(el: OASTimePicker): void {
  trigger(el).click()
}

function expanded(el: OASTimePicker): string | null {
  return trigger(el).getAttribute('aria-expanded')
}

function columns(el: OASTimePicker): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.column')]
}

function optionsIn(col: HTMLElement): HTMLElement[] {
  return [...col.querySelectorAll<HTMLElement>('.option')]
}

function selectedOption(el: OASTimePicker, colIndex: number): HTMLElement | null {
  return columns(el)[colIndex]?.querySelector('.option.selected') ?? null
}

function keydown(el: OASTimePicker, key: string, shift = false): void {
  dropdown(el).dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true }))
}

function type(el: OASTimePicker, text: string): void {
  const i = trigger(el)
  i.value = text
  i.dispatchEvent(new Event('input', { bubbles: true }))
}

function blurInput(el: OASTimePicker): void {
  trigger(el).dispatchEvent(new FocusEvent('blur'))
}

describe('OASTimePicker', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useRealTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useRealTimers()
  })

  it('空值显示 placeholder，combobox 角色', () => {
    const el = mount()
    expect(trigger(el).getAttribute('role')).toBe('combobox')
    expect(trigger(el).placeholder).toContain('请选择时间')
  })

  it('value 按 format 格式化展示（默认 HH:mm:ss，可裁剪为 HH:mm）', () => {
    const el = mount({ value: '09:05:30' })
    expect(trigger(el).value).toBe('09:05:30')
    el.setAttribute('format', 'HH:mm')
    expect(trigger(el).value).toBe('09:05')
  })

  it('展开显示时分秒三列，默认步长为 1', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    expect(expanded(el)).toBe('true')
    const cols = columns(el)
    expect(cols.length).toBe(3)
    expect(optionsIn(cols[0]!).length).toBe(24)
    expect(optionsIn(cols[1]!).length).toBe(60)
    expect(optionsIn(cols[2]!).length).toBe(60)
    expect(selectedOption(el, 0)!.textContent).toBe('09')
    expect(selectedOption(el, 1)!.textContent).toBe('05')
  })

  it('format 不含秒时只渲染两列', () => {
    const el = mount({ value: '09:05:30', format: 'HH:mm' })
    open(el)
    expect(columns(el).length).toBe(2)
  })

  it('step 控制分钟列间隔（单数字向后兼容=分钟）', () => {
    const el = mount({ value: '09:05:30', step: '15' })
    open(el)
    const minuteOptions = optionsIn(columns(el)[1]!)
    expect(minuteOptions.map((o) => o.textContent)).toEqual(['00', '15', '30', '45'])
  })

  it('step 支持 JSON 三元组（时/分/秒独立步进）', () => {
    const el = mount({ value: '09:05:30', step: '{"h":2,"m":5,"s":1}' })
    open(el)
    const cols = columns(el)
    expect(optionsIn(cols[0]!).length).toBe(12) // 0,2,...,22
    expect(optionsIn(cols[0]!)[1]!.textContent).toBe('02')
    expect(optionsIn(cols[1]!).length).toBe(12) // 0,5,...,55
    expect(optionsIn(cols[2]!).length).toBe(60)
  })

  it('点击选项 + Enter 确认：更新 value 并派发 oas-change 与 oas-confirm', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    let change: unknown
    let confirm: unknown
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    el.addEventListener('oas-confirm', (e: Event) => (confirm = (e as CustomEvent).detail))
    const minuteOptions = optionsIn(columns(el)[1]!)
    const option15 = minuteOptions.find((o) => o.textContent === '15')!
    option15.click() // 选中 15 分
    keydown(el, 'Enter')
    expect(el.getAttribute('value')).toBe('09:15:30')
    expect(change).toEqual({ value: '09:15:30' })
    expect(confirm).toEqual({ value: '09:15:30' })
    expect(expanded(el)).toBe('false')
  })

  it('↑↓ 调整当前列，小时回绕', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    keydown(el, 'ArrowUp')
    expect(selectedOption(el, 0)!.textContent).toBe('10')
    keydown(el, 'ArrowDown')
    expect(selectedOption(el, 0)!.textContent).toBe('09')
    // 0 点向下回绕到 23，再向上回 00
    el.setAttribute('value', '00:00:00')
    keydown(el, 'ArrowDown')
    expect(selectedOption(el, 0)!.textContent).toBe('23')
    keydown(el, 'ArrowUp')
    expect(selectedOption(el, 0)!.textContent).toBe('00')
  })

  it('Home/End 跳当前列首末值', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    keydown(el, 'Home')
    expect(selectedOption(el, 0)!.textContent).toBe('00')
    keydown(el, 'End')
    expect(selectedOption(el, 0)!.textContent).toBe('23')
  })

  it('←→ 切换列', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    keydown(el, 'ArrowRight')
    keydown(el, 'ArrowUp')
    expect(selectedOption(el, 1)!.textContent).toBe('06')
    keydown(el, 'ArrowLeft')
    keydown(el, 'ArrowUp')
    expect(selectedOption(el, 0)!.textContent).toBe('10')
  })

  it('Esc 取消：恢复原值并关闭', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    keydown(el, 'ArrowUp')
    keydown(el, 'Escape')
    expect(expanded(el)).toBe('false')
    expect(el.getAttribute('value')).toBe('09:05:30')
    expect(trigger(el).value).toBe('09:05:30')
  })

  it('打开态 Tab 契约：列选项上 Tab 确认提交并还焦 trigger（不拦截；Shift+Tab 反向同规）', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    keydown(el, 'ArrowUp') // 列内调整（待提交态）
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    dropdown(el).dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(expanded(el), '面板先于焦点迁移收起').toBe('false')
    expect(el.getAttribute('value'), '与外点关闭同口径：离板未显式取消 = 提交').toBe('10:05:30')
    expect(
      el.shadowRoot!.activeElement,
      '焦点还到 trigger（不还焦则以 display:none 内节点为起点算目标会落 body）',
    ).toBe(trigger(el))
  })

  it('关闭态 trigger 上 Tab：零派发放行（closePanel 幂等）', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(expanded(el)).toBe('false')
  })

  // Safari/WebKit 键盘可达兜底：点击 trigger 是 input 时 Safari 会聚焦，但宿主编程
  // 开面板/焦点被移走后「面板开 + 焦点在 body」形态下 trigger/面板 keydown 通道全部收不到，
  // Tab 后面板悬空不收。document 级 keydown capture 补听：target 在组件外的 Tab →
  // **纯收面板不 commit**——焦点在 body 时没有「面板内确认」意图可谈（列内调整从未发生，
  // 手输值走 blur → commitTyped 既有链路），收面板即取消口径（不派发 oas-change/oas-confirm）。
  it('Safari 兜底：面板开着且焦点在 body → document 层 Tab 纯收面板不提交（不拦截导航）', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    expect(expanded(el)).toBe('true')
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    const confirms: unknown[] = []
    el.addEventListener('oas-confirm', (e) => confirms.push((e as CustomEvent).detail))
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '不 preventDefault，原生顺序导航照常').toBe(false)
    expect(expanded(el), '面板收起，不悬空').toBe('false')
    expect(el.getAttribute('value'), '纯收起不写值').toBe('09:05:30')
    expect(changes, '不派发 oas-change（无提交意图）').toEqual([])
    expect(confirms, '不派发 oas-confirm（无提交意图）').toEqual([])
  })

  it('Safari 兜底：面板已关 → document 层监听已摘除，body Tab 不再触发 oas-open-change', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    expect(expanded(el)).toBe('true')
    // 既有通道收面板（监听应随面板关闭被摘除）
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(expanded(el)).toBe('false')
    let openEvents = 0
    el.addEventListener('oas-open-change', () => openEvents++)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(openEvents, '面板已关，body Tab 不产生开合事件').toBe(0)
  })

  it('手输完整合法值 + 面板同开 → Tab：值已提交（不静默丢弃）', () => {
    // 语义定案：手输完整合法值 + Tab = 值已提交。此前缺陷：keydown Tab → requestOpen(false)
    // → closeSync 先置 typing=false 并 syncTrigger（输入框回退显示值）→ 浏览器迁移焦点触发
    // blur → commitTyped 因 !typing 早退，手输值被丢弃。修法：Tab 分支在收面板前显式
    // commitTyped（改动面最小，不碰 Esc=取消 / 面板外点 / 移动端 sheet 关闭语义）。
    const el = mount({ value: '09:05:30' })
    open(el)
    expect(expanded(el)).toBe('true')
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    type(el, '10:20:30')
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(expanded(el)).toBe('false')
    expect(el.getAttribute('value'), '手输合法值已提交').toBe('10:20:30')
    expect(changes, '提交派发 oas-change').toEqual([{ value: '10:20:30' }])
    blurInput(el) // 模拟浏览器 Tab 焦点迁移后的 blur：commitTyped 已在 Tab 分支跑过，幂等不重复派发
    expect(el.getAttribute('value')).toBe('10:20:30')
    expect(changes, 'blur 不重复派发 oas-change').toHaveLength(1)
    expect(trigger(el).value, '输入框显示提交后的格式化值').toBe('10:20:30')
  })

  it('手输非法值 + Tab：回退显示并收面板（不派发 oas-change）', () => {
    // 校验链对照：parseInputTime 失败 → commitTyped 只回退显示，随后 closeSync 再同步一次
    const el = mount({ value: '09:05:30' })
    open(el)
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    type(el, '99:99')
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(expanded(el)).toBe('false')
    expect(el.getAttribute('value'), '非法手输不写值').toBe('09:05:30')
    expect(changes, '非法手输不派发 oas-change').toHaveLength(0)
    expect(trigger(el).value, '输入框回退显示值').toBe('09:05:30')
  })

  it('手输 + 面板同开 → Esc：取消回退不提交（Esc=取消语义不变）', () => {
    // 对照：手输草稿从未被确认，Esc 显式取消 → 回退当前值显示，不写值不派发 oas-change
    const el = mount({ value: '09:05:30' })
    open(el)
    type(el, '10:20:30')
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(expanded(el)).toBe('false')
    expect(el.getAttribute('value'), 'Esc 取消：手输草稿丢弃，值不变').toBe('09:05:30')
    expect(changes, '取消不派发 oas-change').toEqual([])
    expect(trigger(el).value, '输入框回退当前值显示').toBe('09:05:30')
  })

  // 开态真实收起即消费：preventDefault + stopPropagation（文档级监听不再收到，
  // 底层 modal/drawer 不被一次 Esc 连带关闭）。
  it('开态 trigger Esc 收起并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    expect(expanded(el), '前置：展开').toBe('true')

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      trigger(el).dispatchEvent(e)
      expect(expanded(el), 'Esc 收起').toBe('false')
      expect(e.defaultPrevented, '真实收起时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  // 关闭态守卫 + IME 组合态守卫：关闭态不吞 Esc；组合态 Esc 交还输入法。
  it('关闭态 trigger Esc 不消费不派发；组合态 Esc 不收起面板', () => {
    const el = mount({ value: '09:05:30' })
    const changes: unknown[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail))

    const closed = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
    trigger(el).dispatchEvent(closed)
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
    trigger(el).dispatchEvent(ime)
    expect(expanded(el), '组合态面板保持打开').toBe('true')
    expect(ime.defaultPrevented, '组合态不消费').toBe(false)
  })

  // 面板通道（列选项聚焦）同样消费：真实收起时 stopPropagation。
  it('开态面板 Esc 收起并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    expect(expanded(el), '前置：展开').toBe('true')

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      dropdown(el).dispatchEvent(e)
      expect(expanded(el), 'Esc 收起').toBe('false')
      expect(e.defaultPrevented, '真实收起时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('手输 + 面板同开 → 失焦（面板未收，非 Tab 路径）：手输值提交', () => {
    // 对照：blur handler 只做 commitTyped（面板未收、typing 未被污染）→ 正常提交。
    // 与 Tab 用例互证：丢值的根因是「收面板抢跑复位 typing」，不是 blur 链路本身。
    const el = mount({ value: '09:05:30' })
    open(el)
    type(el, '10:20:30')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('10:20:30')
  })

  it('关闭态 trigger 上 Tab：无面板可收，幂等放行不派发 open-change', () => {
    const el = mount({ value: '09:05:30' })
    let opened = 0
    el.addEventListener('oas-open-change', () => opened++)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(expanded(el)).toBe('false')
    expect(opened, '关闭态 Tab 不产生开合事件').toBe(0)
  })

  it('readonly 打开态列选项上 Tab：收面板还焦但不提交（readonly 拦截提交）', () => {
    const el = mount({ value: '09:05:30', readonly: '' })
    open(el)
    keydown(el, 'ArrowUp')
    const confirmed: unknown[] = []
    el.addEventListener('oas-confirm', (e) => confirmed.push((e as CustomEvent).detail))
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    dropdown(el).dispatchEvent(ev)
    expect(expanded(el), 'readonly 下 Tab 仍收面板').toBe('false')
    expect(el.getAttribute('value'), 'readonly 不写值').toBe('09:05:30')
    expect(confirmed, 'readonly 不派发 oas-confirm').toEqual([])
    expect(el.shadowRoot!.activeElement, '焦点还到 trigger').toBe(trigger(el))
  })

  it('点击外部关闭（composedPath 检测），且无孤儿监听', () => {
    const el = mount({ value: '09:05:30' })
    open(el)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(expanded(el)).toBe('false')
  })

  it('disabled 时 trigger 不可交互', () => {
    const el = mount({ disabled: '' })
    expect(trigger(el).disabled).toBe(true)
    trigger(el).click()
    expect(expanded(el)).toBe('false')
  })

  // ---- 12 小时制 ----

  it('use12-hours：第四列 am/pm，小时列 1-12，value 恒 24h', () => {
    const el = mount({ value: '15:30:00', 'use12-hours': '' })
    open(el)
    const cols = columns(el)
    expect(cols.length).toBe(4)
    const hourOpts = optionsIn(cols[0]!)
    expect(hourOpts.map((o) => o.textContent)).toEqual([
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
      '10',
      '11',
      '12',
    ])
    expect(selectedOption(el, 0)!.textContent).toBe('03')
    const ampm = optionsIn(cols[3]!)
    expect(ampm.length).toBe(2)
    expect(ampm[1]!.classList.contains('selected')).toBe(true) // 15 点 = 下午
    // 点 05（保持下午）→ 未确认不改值
    hourOpts.find((o) => o.textContent === '05')!.click()
    expect(el.getAttribute('value')).toBe('15:30:00')
    keydown(el, 'Enter')
    expect(el.getAttribute('value')).toBe('17:30:00')
  })

  it('use12-hours：am/pm 列点击切换上下午', () => {
    const el = mount({ value: '09:30:00', 'use12-hours': '' })
    open(el)
    const ampm = optionsIn(columns(el)[3]!)
    ampm[1]!.click() // 切到下午 → 21 点
    keydown(el, 'Enter')
    expect(el.getAttribute('value')).toBe('21:30:00')
  })

  it('use12-hours：显示层走 locale 12 小时制（zh 含上午/下午词）', () => {
    const el = mount({ value: '15:30:00', 'use12-hours': '' })
    const zh = trigger(el).value
    expect(zh).toContain('下午')
    expect(zh.includes('3:30') || zh.includes('03:30')).toBe(true)
    setLocale(en)
    el.setAttribute('value', '15:30:00')
    expect(trigger(el).value).toContain('PM')
  })

  // ---- disabledTime 禁用时刻 ----

  it('disabledTime：禁用项置灰不可点、键盘跳过', () => {
    const el = mount({ value: '12:00:00' })
    el.disabledTime = () => ({ hours: [13, 14] })
    open(el)
    const hourOpts = optionsIn(columns(el)[0]!)
    const h13 = hourOpts.find((o) => o.textContent === '13')!
    const h15 = hourOpts.find((o) => o.textContent === '15')!
    expect(h13.classList.contains('disabled')).toBe(true)
    expect(h13.getAttribute('aria-disabled')).toBe('true')
    expect(h15.classList.contains('disabled')).toBe(false)
    h13.click()
    expect(el.getAttribute('value')).toBe('12:00:00') // 置灰项点击不生效
    keydown(el, 'ArrowUp') // 12 → 13 被禁 → 跳到 14 也被禁 → 15
    expect(selectedOption(el, 0)!.textContent).toBe('15')
  })

  it('disabledTime：可依当前时刻上下文禁用（分钟列）', () => {
    const el = mount({ value: '09:00:00' })
    el.disabledTime = (p) => (p.h >= 18 ? { minutes: [0, 15, 30, 45] } : null)
    open(el)
    keydown(el, 'ArrowRight') // 切到分列
    expect(optionsIn(columns(el)[1]!)[0]!.classList.contains('disabled')).toBe(false)
  })

  // ---- now 按钮 / presets ----

  it('now 按钮：点击填入此刻并确认关闭', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 8, 8, 14, 25, 30))
    const el = mount()
    open(el)
    let confirm: unknown
    el.addEventListener('oas-confirm', (e: Event) => (confirm = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    expect(el.getAttribute('value')).toBe('14:25:30')
    expect(confirm).toEqual({ value: '14:25:30' })
    expect(expanded(el)).toBe('false')
  })

  it('presets：property 渲染快捷时刻按钮，点击应用并关闭', () => {
    const el = mount({ value: '10:00:00' })
    el.presets = [
      { label: '上午 9 点', value: '09:00:00' },
      { label: '整点', value: '12:00:00' },
    ]
    open(el)
    const btns = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.preset')]
    expect(btns.length).toBe(2)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    expect(el.getAttribute('value')).toBe('09:00:00')
    expect(detail).toEqual({ value: '09:00:00' })
    expect(expanded(el)).toBe('false')
  })

  // ---- timezone 时区通道 ----
  // 固定绝对时刻 2026-09-08T17:30:00Z：UTC 17:30（同日）、纽约 13:30（UTC-4）、上海次日 01:30（跨日）
  it('timezone=UTC：此刻按钮取 UTC 墙钟', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 8, 17, 30, 0)))
    const el = mount({ timezone: 'UTC' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    expect(el.getAttribute('value')).toBe('17:30:00')
    vi.useRealTimers()
  })

  it('timezone=America/New_York：此刻按目标时区墙钟（UTC-4）', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 8, 17, 30, 0)))
    const el = mount({ timezone: 'America/New_York' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    expect(el.getAttribute('value')).toBe('13:30:00')
    vi.useRealTimers()
  })

  it('timezone=Asia/Shanghai：跨日仍取该时区时刻', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 8, 17, 30, 0)))
    const el = mount({ timezone: 'Asia/Shanghai' })
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    expect(el.getAttribute('value')).toBe('01:30:00')
    vi.useRealTimers()
  })

  it('缺省 timezone：回落宿主本地时区（与无属性一致）', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 8, 17, 30, 0)))
    const el = mount()
    open(el)
    el.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    const n = new Date()
    const p = (v: number): string => String(v).padStart(2, '0')
    expect(el.getAttribute('value')).toBe(`${p(n.getHours())}:${p(n.getMinutes())}:${p(n.getSeconds())}`)
    vi.useRealTimers()
  })

  it('非法 timezone：回落本地 + 仅告警一次', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 8, 17, 30, 0)))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = mount({ timezone: 'Mars/Olympus' })
    open(bad)
    bad.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    const local = mount()
    open(local)
    local.shadowRoot!.querySelector<HTMLElement>('[part="now"]')!.click()
    expect(bad.getAttribute('value')).toBe(local.getAttribute('value'))
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toContain('timezone')
    warn.mockRestore()
    vi.useRealTimers()
  })

  it('timezone 不影响 value 契约：HH:mm:ss 墙钟回显原样', () => {
    const el = mount({ timezone: 'America/New_York', value: '09:05:30' })
    expect(trigger(el).value).toBe('09:05:30')
    expect(el.getAttribute('value')).toBe('09:05:30')
  })

  it('presets[hidden] CSS 兜底：作者级 .presets{display:flex} 不覆盖 hidden 属性（无 presets 不渲染空条）', () => {
    const el = mount({ value: '10:00:00' })
    const wrap = el.shadowRoot!.querySelector('[part="presets"]')!
    // 隐藏态：未设 presets 时 hidden 属性在位（逻辑层既有行为）
    expect(wrap.hasAttribute('hidden'), '无 presets 时容器应带 hidden 属性').toBe(true)
    // CSS 层兜底：display:flex 压过模板静态 hidden，必须显式补回（与 .clear-btn[hidden] 同款）
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css, '作者层 display:flex 压过 UA hidden，必须有 .presets[hidden] 兜底').toMatch(
      /\.presets\[hidden\]\s*\{[^}]*display:\s*none/,
    )
    // 非 hidden 态：基础 display 语义保持 flex（设 presets 后正常渲染快捷按钮）
    el.presets = [{ label: '整点', value: '12:00:00' }]
    expect(wrap.hasAttribute('hidden')).toBe(false)
    expect(css).toMatch(/\.presets\s*\{[^}]*display:\s*flex/)
  })

  // ---- is-range 范围 ----

  it('is-range：双列组 + 分隔显示，起止独立选择，Enter 提交 JSON 数组', () => {
    const el = mount({ 'is-range': '', value: '["09:00:00","11:00:00"]' })
    expect(trigger(el).value).toContain('09:00:00')
    expect(trigger(el).value).toContain('11:00:00')
    open(el)
    const groups = el.shadowRoot!.querySelectorAll<HTMLElement>('.column-group')
    expect(groups.length).toBe(2)
    expect(columns(el).length).toBe(6)
    // 起点小时列选 08
    const startHour = optionsIn(columns(el)[0]!)
    startHour.find((o) => o.textContent === '08')!.click()
    keydown(el, 'Enter')
    expect(el.getAttribute('value')).toBe('["08:00:00","11:00:00"]')
    expect(expanded(el)).toBe('false')
  })

  it('is-range：起止自动排序（order）', () => {
    const el = mount({ 'is-range': '', value: '["09:00:00","11:00:00"]' })
    open(el)
    const startHour = optionsIn(columns(el)[0]!)
    startHour.find((o) => o.textContent === '14')!.click() // 起点 14 > 终点 11
    keydown(el, 'Enter')
    expect(el.getAttribute('value')).toBe('["11:00:00","14:00:00"]')
  })

  // ---- 表单态属性 ----

  it('clearable：清除钮清空并派发 oas-clear + oas-change{value:""}', () => {
    const el = mount({ value: '09:05:30', clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(false)
    let change: unknown
    let cleared: unknown
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    el.addEventListener('oas-clear', (e: Event) => (cleared = (e as CustomEvent).detail))
    clearBtn.click()
    expect(el.getAttribute('value')).toBeNull()
    expect(change).toEqual({ value: '' })
    expect(cleared).toEqual({ value: '09:05:30' })
  })

  it('size：data-size 镜像 + CSS 走 control token', () => {
    const el = mount({ size: 'small' })
    expect(el.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'large')
    expect(el.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'xxl')
    expect(el.getAttribute('data-size')).toBe('medium')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('var(--oas-control-height-sm)')
    expect(css).toContain('var(--oas-control-height-lg)')
  })

  it('status：镜像 data-status，error 联动 aria-invalid', () => {
    const el = mount({ status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    expect(el.getAttribute('aria-invalid')).toBe('true')
    el.setAttribute('status', 'warning')
    expect(el.getAttribute('data-status')).toBe('warning')
    expect(el.hasAttribute('aria-invalid')).toBe(false)
  })

  it('readonly：可展开浏览，点选不提交，输入只读', () => {
    const el = mount({ value: '09:05:30', readonly: '' })
    expect(trigger(el).readOnly).toBe(true)
    open(el)
    expect(expanded(el)).toBe('true')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    optionsIn(columns(el)[1]!)[3]!.click()
    keydown(el, 'Enter')
    expect(detail).toBeUndefined()
    expect(el.getAttribute('value')).toBe('09:05:30')
  })

  // ---- 受控 open + 焦点事件 ----

  it('受控 open：手势只派发 oas-open-change，属性增删驱动开合', () => {
    const el = mount({ value: '09:05:30', open: '' })
    expect(expanded(el)).toBe('true')
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(events).toEqual([false])
    expect(expanded(el)).toBe('true')
    el.removeAttribute('open')
    expect(expanded(el)).toBe('false')
  })

  it('受控回声抑制：宿主写 open 属性不派发 oas-open-change（host 已知，避免双向绑定回环）', () => {
    const el = mount({ value: '09:05:30' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    el.setAttribute('open', '')
    expect(expanded(el)).toBe('true')
    el.removeAttribute('open')
    expect(expanded(el)).toBe('false')
    expect(events, '宿主写 open 属性不得回派 open-change').toEqual([])
  })

  it('非受控：开合均派发 oas-open-change', () => {
    const el = mount({ value: '09:05:30' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    keydown(el, 'Escape')
    expect(events).toEqual([true, false])
  })

  it('oas-focus / oas-blur：组件整体焦点进出派发', () => {
    const el = mount({ value: '09:05:30' })
    let focused = 0
    let blurred = 0
    el.addEventListener('oas-focus', () => focused++)
    el.addEventListener('oas-blur', () => blurred++)
    trigger(el).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(focused).toBe(1)
    trigger(el).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    expect(blurred).toBe(1)
  })

  // ---- 手输通道 ----

  it('手输：键入合法时刻失焦提交（容错单位数）', () => {
    const el = mount()
    type(el, '14:30')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('14:30:00')
    const el2 = mount()
    type(el2, '9:5')
    blurInput(el2)
    expect(el2.getAttribute('value')).toBe('09:05:00')
  })

  it('手输：非法输入失焦回退原显示', () => {
    const el = mount({ value: '09:05:30' })
    type(el, '25:99')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    blurInput(el)
    expect(detail).toBeUndefined()
    expect(el.getAttribute('value')).toBe('09:05:30')
    expect(trigger(el).value).toBe('09:05:30')
  })

  it('手输：format=HH:mm 时秒归零', () => {
    const el = mount({ format: 'HH:mm' })
    type(el, '14:30')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('14:30:00')
  })

  it('手输：12 小时制解析（下午词 → 24h 值）', () => {
    const el = mount({ 'use12-hours': '' })
    type(el, '下午3:30')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('15:30:00')
  })

  it('手输：readonly / is-range 输入只读（二期通道）', () => {
    const ro = mount({ value: '09:05:30', readonly: '' })
    expect(trigger(ro).readOnly).toBe(true)
    const range = mount({ 'is-range': '', value: '["09:00:00","11:00:00"]' })
    expect(trigger(range).readOnly).toBe(true)
  })

  it('手输：ArrowDown 打开面板，Enter 提交并展开', () => {
    const el = mount()
    type(el, '08:15')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(el.getAttribute('value')).toBe('08:15:00')
    expect(expanded(el)).toBe('true')
  })
})

// ---- 浮层定位（fixed + computePosition 12 向） ----

describe('浮层定位（fixed + computePosition 12 向）', () => {
  const lastCall = (): (typeof computePositionMock.mock.calls)[number] => {
    const calls = computePositionMock.mock.calls
    return calls[calls.length - 1]!
  }

  beforeEach(() => {
    computePositionMock.mockClear()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true })
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('CSS 定位契约：dropdown 为 position: fixed，打开写入坐标与 data-placement', () => {
    const el = mount({ value: '09:05:30' })
    const css = readShadowStyleText(el.shadowRoot!)
    const m = css.match(/\[part='dropdown'\][\s\S]*?position:\s*(fixed|absolute)/)
    expect(m?.[1]).toBe('fixed')
    open(el)
    const dd = dropdown(el)
    expect(dd.style.top).toMatch(/^\d+px$/)
    expect(dd.style.left).toMatch(/^\d+px$/)
    expect(dd.getAttribute('data-placement')).toBe('bottom-start')
  })

  it('placement 显式 top-end：computePosition 收到对应参数', () => {
    const el = mount({ value: '09:05:30', placement: 'top-end' })
    trigger(el).getBoundingClientRect = () =>
      ({ left: 100, top: 400, width: 200, height: 32, right: 300, bottom: 432 }) as DOMRect
    dropdown(el).getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 220 }) as DOMRect
    open(el)
    expect(lastCall()[2]).toBe('top-end')
    expect(dropdown(el).getAttribute('data-placement')).toBe('top-end')
  })

  it('RTL 审计实抓：打开后内容撑宽（spinner 列渲染）需重定位——复位调用用长大后的 popupRect（end 对齐不越界）', async () => {
    const el = mount({ value: '09:05:30', dir: 'rtl' })
    // 弹层初测 60px 宽（spinner 列未撑开），下一帧长到 198px（真实场景）
    let popupW = 60
    dropdown(el).getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: popupW, height: 279, right: popupW, bottom: 279 }) as DOMRect
    trigger(el).getBoundingClientRect = () =>
      ({ left: 569, top: 505, width: 180, height: 32, right: 749, bottom: 537 }) as DOMRect
    open(el)
    const afterOpen = computePositionMock.mock.calls.length
    // 打开时的定位调用次数取决于重排次数（实现细节），下界 1 证明已走 fixed 锚定
    expect(afterOpen).toBeGreaterThanOrEqual(1)
    popupW = 198
    await new Promise((r) => setTimeout(r, 60)) // rAF 重定位帧
    expect(computePositionMock.mock.calls.length, '内容撑宽后应有重定位调用').toBeGreaterThan(afterOpen)
    expect(lastCall()[1].width, '复位调用应使用长大后的 popupRect（end 对齐据此回缩，否则右溢）').toBe(198)
  })

  it('首次打开展宽先于测量：computePosition 拿到撑宽后的 popupRect（content-box 首帧右缘不越界）', () => {
    Object.defineProperty(window, 'innerWidth', { value: 860, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const el = mount({ value: '09:05:30', dir: 'rtl', placement: 'bottom-end' })
    // content-box（padding 8px×2 + border 1px×2 = 18px）：未写内联宽时按固有宽 163px，
    // 写入 180px 后实宽 198px；锚点靠右（left=672, right=852），RTL bottom-end 镜像为 start 对齐锚点左缘
    let inlineWidthAtMeasure: string | null = null
    dropdown(el).getBoundingClientRect = function (this: HTMLElement) {
      if (!this.style.width) inlineWidthAtMeasure = this.style.width || '(empty)'
      const w = this.style.width ? Number.parseFloat(this.style.width) + 18 : 163
      return { left: 0, top: 0, width: w, height: 279, right: w, bottom: 279 } as DOMRect
    }
    trigger(el).getBoundingClientRect = () =>
      ({ left: 672, top: 505, width: 180, height: 32, right: 852, bottom: 537 }) as DOMRect

    open(el)

    expect(inlineWidthAtMeasure, '首次测量 dropdown 前内联 width 必须已就位').toBeNull()
    expect(dropdown(el).style.width).toBe('180px')
    expect(computePositionMock.mock.calls[0]?.[1].width, '首次 computePosition 须使用撑宽后的 popupRect').toBe(198)
    const firstLeft = Number.parseFloat(dropdown(el).style.left)
    expect(firstLeft + 198, '首帧面板右缘不得越出视口').toBeLessThanOrEqual(860)
    expect(firstLeft + 198, '首帧面板右缘须落在视口避让边距内').toBeLessThanOrEqual(860 - 8)
  })

  it('非法 placement：回落 bottom-start + console.warn（仅一次）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ value: '09:05:30', placement: 'sideways' })
      open(el)
      expect(warn).toHaveBeenCalledOnce()
      expect(dropdown(el).getAttribute('data-placement')).toBe('bottom-start')
    } finally {
      warn.mockRestore()
    }
  })
})

describe('OASTimePicker 移动端底部抽屉（bottom-sheet 接入）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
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

  function sheet(el: OASTimePicker): HTMLElement {
    return el.shadowRoot!.querySelector('oas-bottom-sheet')!
  }

  it('模板恒包 oas-bottom-sheet（SSR/客户端结构一致），PC 默认 passive 透传', () => {
    const el = mount()
    expect(sheet(el).tagName).toBe('OAS-BOTTOM-SHEET')
    expect(sheet(el).getAttribute('part')).toBe('sheet')
    expect(sheet(el).hasAttribute('passive')).toBe(true)
    expect(sheet(el).contains(dropdown(el))).toBe(true)
    expect(el.hasAttribute('data-mobile-sheet')).toBe(false)
  })

  it('触屏进入移动形态：去 passive + data-mobile-sheet，展开走 sheet 且跳过浮层定位，oas-close 同步收起', () => {
    stubPointer(true)
    const el = mount()
    el.setAttribute('placeholder', 'x') // 触发 update → syncMobileMode
    expect(el.hasAttribute('data-mobile-sheet')).toBe(true)
    expect(sheet(el).hasAttribute('passive')).toBe(false)
    computePositionMock.mockClear()
    open(el)
    expect(expanded(el)).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(true)
    // 移动形态跳过 fixed 锚定（原定位由 bottom-sheet 容器承载）
    expect(computePositionMock.mock.calls.length).toBe(0)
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
    computePositionMock.mockClear()
    open(el)
    expect(expanded(el)).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(false)
    // PC 展开必走 fixed 锚定；调用次数受重排影响（实现细节），下界 1 即可
    expect(computePositionMock.mock.calls.length).toBeGreaterThanOrEqual(1)
  })

  it('移动形态时间列选项触控目标抬升：.option min-height 对齐 --oas-touch-target-min', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // 移动形态（抽屉内）：时分秒选项行最小高度抬到触摸目标 token（theme 默认 44px）
    expect(css).toContain(":host([data-mobile-sheet]) [part='dropdown'] .option")
    expect(css).toContain('min-height: var(--oas-touch-target-min, 44px)')
    // PC 基础规则不携带该抬升（仅存在于 data-mobile-sheet 块内）
    const pcCss = css.split(':host([data-mobile-sheet])')[0]!
    expect(pcCss).not.toContain('min-height: var(--oas-touch-target-min, 44px)')
  })
})

// ---- form-associated（原生表单集成） ----

describe('OASTimePicker form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** happy-dom 不支持 attachInternals → 替身注入验证 plumbing；真实原生关联走浏览器 e2e */
  const fakeInternals = (el: OASTimePicker) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  /** 展开面板、点选指定列的指定文本并 Enter 确认（面板确认通道） */
  function pick(el: OASTimePicker, colIndex: number, text: string): void {
    open(el)
    optionsIn(columns(el)[colIndex]!)
      .find((o) => o.textContent === text)!
      .click()
    keydown(el, 'Enter')
  }

  it('静态声明 formAssociated = true；required/name 进入 observedAttributes；无 ElementInternals 环境降级', () => {
    expect((OASTimePicker as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    expect(OASTimePicker.observedAttributes).toEqual(expect.arrayContaining(['required', 'name']))
    const el = mount({})
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('单值提交：value 属性字符串；无选中提交 null（FormData 不含此项）', () => {
    const named = mount({ value: '09:30:00', name: 'meeting' })
    const fakeNamed = fakeInternals(named)
    named.setAttribute('size', 'small') // 触发 update → 同步 FormData
    expect(fakeNamed.setFormValue).toHaveBeenLastCalledWith('09:30:00')

    const empty = mount({ name: 'meeting' })
    const fakeEmpty = fakeInternals(empty)
    empty.setAttribute('size', 'small')
    expect(fakeEmpty.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('面板确认与手输提交均同步 FormData', () => {
    const el = mount({ name: 'meeting' })
    const fake = fakeInternals(el)
    pick(el, 1, '15') // 分钟列选 15
    expect(el.getAttribute('value')).toBe('00:15:00')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('00:15:00')

    const typed = mount({ name: 'typed' })
    const fakeTyped = fakeInternals(typed)
    type(typed, '08:15')
    blurInput(typed)
    expect(typed.getAttribute('value')).toBe('08:15:00')
    expect(fakeTyped.setFormValue).toHaveBeenLastCalledWith('08:15:00')
  })

  it('范围提交 name-start / name-end 两条 entry；两侧皆空提交 null；只选一半空侧空串', () => {
    const el = mount({ 'is-range': '', value: '["09:00:00","11:30:00"]', name: 'window' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg).toBeInstanceOf(FormData)
    expect(arg.getAll('window-start')).toEqual(['09:00:00'])
    expect(arg.getAll('window-end')).toEqual(['11:30:00'])

    const empty = mount({ 'is-range': '', name: 'window' })
    const fakeEmpty = fakeInternals(empty)
    empty.setAttribute('size', 'small')
    expect(fakeEmpty.setFormValue).toHaveBeenLastCalledWith(null)

    const half = mount({ 'is-range': '', value: '["09:00:00"]', name: 'window' })
    const fakeHalf = fakeInternals(half)
    half.setAttribute('size', 'small')
    const halfArg = fakeHalf.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(halfArg.getAll('window-start')).toEqual(['09:00:00'])
    expect(halfArg.getAll('window-end')).toEqual([''])
  })

  it('受控 value 写入同步 FormData（单值/范围）', () => {
    const el = mount({ name: 'meeting' })
    const fake = fakeInternals(el)
    el.setAttribute('value', '10:30:00')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('10:30:00')

    const range = mount({ 'is-range': '', name: 'window' })
    const fakeRange = fakeInternals(range)
    range.setAttribute('value', '["09:00:00","11:00:00"]')
    const arg = fakeRange.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg.getAll('window-start')).toEqual(['09:00:00'])
    expect(arg.getAll('window-end')).toEqual(['11:00:00'])
  })

  it('清空按钮同步 null（单值/范围）', () => {
    const single = mount({ clearable: '', value: '09:30:00', name: 'meeting' })
    const fakeSingle = fakeInternals(single)
    single.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.click()
    expect(fakeSingle.setFormValue).toHaveBeenLastCalledWith(null)

    const range = mount({ 'is-range': '', clearable: '', value: '["09:00:00","11:00:00"]', name: 'window' })
    const fakeRange = fakeInternals(range)
    range.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.click()
    expect(fakeRange.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('formResetCallback：用户选过后恢复初始基线（空），不派发事件，reset 后可继续选择', () => {
    const el = mount({ name: 'meeting' })
    const fake = fakeInternals(el)
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    pick(el, 1, '15')
    expect(el.getAttribute('value')).toBe('00:15:00')
    el.formResetCallback()
    expect(el.hasAttribute('value')).toBe(false)
    expect(trigger(el).value).toBe('')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    // 计数 = 1 全部来自上面的用户确认；reset 本身不再派发（与原生 reset 一致）
    expect(changes, 'reset 不派发 oas-change').toBe(1)
    // reset 已清脏：行为可重复（再选 → 再 reset 回空基线）
    pick(el, 0, '07')
    expect(el.getAttribute('value')).toBe('07:00:00')
    el.formResetCallback()
    expect(el.hasAttribute('value')).toBe(false)
  })

  it('受控写入刷新基线：reset 恢复受控写入后的值，不是挂载初值', () => {
    const el = mount({ value: '09:00:00', name: 'meeting' })
    el.setAttribute('value', '10:30:00') // 受控写入建立新基线
    pick(el, 1, '45') // 用户改分（置脏）
    expect(el.getAttribute('value')).toBe('10:45:00')
    el.formResetCallback()
    expect(el.getAttribute('value')).toBe('10:30:00')
    expect(trigger(el).value).toBe('10:30:00')
  })

  it('required：无选中 valueMissing（message 非空），选中后恢复合法', () => {
    const el = mount({ required: '', name: 'meeting' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 触发 update → 校验链同步
    // flag 为 true 时 message 按 Chromium 契约必须非空（基类 setValidity 会显式补 anchor 实参，只查前两个参数）
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    pick(el, 1, '15')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('required：范围两侧皆空 valueMissing，写入范围后恢复合法', () => {
    const el = mount({ 'is-range': '', required: '', name: 'window' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    expect(fake.setValidity.mock.calls.at(-1)?.[0]).toEqual({ valueMissing: true })
    el.setAttribute('value', '["09:00:00","11:00:00"]')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(trigger(el).disabled).toBe(true)
    el.formDisabledCallback(false)
    expect(trigger(el).disabled).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦 shadow 内 trigger；点击 trigger 本身不重复聚焦', () => {
    const el = mount({})
    const spy = vi.spyOn(trigger(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    trigger(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内 trigger', () => {
    const el = mount({})
    const spy = vi.spyOn(trigger(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

// ---- P2 能力缺口批：hide-disabled-options / label ----

describe('P2 批：hide-disabled-options 与 label', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('默认禁用项灰显（保留在 DOM，.disabled + aria-disabled）', () => {
    const el = mount({ value: '12:00:00' })
    el.disabledTime = () => ({ hours: [13, 14] })
    open(el)
    const h13 = optionsIn(columns(el)[0]!).find((o) => o.textContent === '13')!
    expect(h13.classList.contains('disabled')).toBe(true)
    expect(h13.getAttribute('aria-disabled')).toBe('true')
  })

  it('hide-disabled-options：禁用选项不渲染（隐藏而非灰显），键盘跳过行为不变', () => {
    const el = mount({ value: '12:00:00', 'hide-disabled-options': '' })
    el.disabledTime = () => ({ hours: [13, 14] })
    open(el)
    const hourOpts = optionsIn(columns(el)[0]!)
    expect(hourOpts.length).toBe(22)
    expect(hourOpts.some((o) => o.textContent === '13')).toBe(false)
    expect(hourOpts.some((o) => o.textContent === '14')).toBe(false)
    // 键盘 ↑：12 → 13/14 被禁 → 落 15（跳禁逻辑本就基于值集合，与渲染无关）
    keydown(el, 'ArrowUp')
    expect(selectedOption(el, 0)!.textContent).toBe('15')
  })

  it('hide-disabled-options 展开态增删即时重渲（observedAttributes 通道）', () => {
    const el = mount({ value: '12:00:00' })
    el.disabledTime = () => ({ hours: [13] })
    open(el)
    expect(optionsIn(columns(el)[0]!).some((o) => o.textContent === '13' && o.classList.contains('disabled'))).toBe(
      true,
    )
    el.setAttribute('hide-disabled-options', '')
    expect(optionsIn(columns(el)[0]!).some((o) => o.textContent === '13')).toBe(false)
    el.removeAttribute('hide-disabled-options')
    expect(
      optionsIn(columns(el)[0]!)
        .find((o) => o.textContent === '13')!
        .classList.contains('disabled'),
    ).toBe(true)
  })

  it('label：触发器 aria 命名，动态变更即时生效；缺省回落 placeholder', () => {
    const named = mount({ label: '会议开始时间' })
    expect(trigger(named).getAttribute('aria-label')).toBe('会议开始时间')
    named.setAttribute('label', '结束时间')
    expect(trigger(named).getAttribute('aria-label')).toBe('结束时间')
    const fallback = mount({ placeholder: '选个时间' })
    expect(trigger(fallback).getAttribute('aria-label')).toBe('选个时间')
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
    const el = mount({ value: '09:05:30' })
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

describe('onReconnect watchMobileSheetMode 重挂（同 date-picker 漏挂修复）', () => {
  it('断开重连后 watchMobileSheetMode 重挂（spy matchMedia 监听计数）', () => {
    const el = mount()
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
      expect(adds, '重连后 watchMobileSheetMode 重挂一次（双 MQL 补挂不叠）').toBe(2)
    } finally {
      window.matchMedia = origMatchMedia
    }
  })
})

describe('OASTimePicker value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useRealTimers()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.useRealTimers()
  })

  it('get value 返回当前值（等价 getFormValue 语义）：单值初值 + 手输提交后新值；range 解析数组', () => {
    const el = mount({ value: '09:05:30' })
    expect(el.value).toBe('09:05:30')
    type(el, '11:22:33')
    blurInput(el)
    expect(el.getAttribute('value')).toBe('11:22:33')
    expect(el.value).toBe('11:22:33')

    const range = mount({ 'is-range': '', value: '["09:00:00","11:00:00"]' })
    expect(range.value).toEqual(['09:00:00', '11:00:00'])
    const empty = mount()
    expect(empty.value).toBe('')
  })

  it('set value 写受控属性并即时回显 trigger，零事件；空值移除属性', () => {
    const el = mount({ value: '09:05:30' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.addEventListener('oas-clear', () => fired++)
    el.value = '11:22:33'
    expect(el.getAttribute('value')).toBe('11:22:33')
    expect(trigger(el).value).toBe('11:22:33')
    expect(el.value).toBe('11:22:33')
    expect(fired).toBe(0)
    el.value = ''
    expect(el.hasAttribute('value')).toBe(false)
    expect(trigger(el).value).toBe('')
  })

  it('set value：range 数组写 JSON 序列化属性；面板打开时未提交点选不被同值写入冲掉', () => {
    const range = mount({ 'is-range': '', value: '["09:00:00","11:00:00"]' })
    let fired = 0
    range.addEventListener('oas-change', () => fired++)
    range.value = ['08:00:00', '12:00:00']
    expect(range.getAttribute('value')).toBe('["08:00:00","12:00:00"]')
    expect(range.value).toEqual(['08:00:00', '12:00:00'])
    expect(fired).toBe(0)

    const el = mount({ value: '09:05:30' })
    open(el)
    optionsIn(columns(el)[1]!)
      .find((o) => o.textContent === '45')!
      .click() // 面板内点选未提交
    expect(selectedOption(el, 1)!.textContent).toBe('45')
    el.value = '09:05:30' // 同值写入：面板内未提交点选保留（组件 lastSyncedValue 守卫经 property 通道同样生效）
    expect(selectedOption(el, 1)!.textContent).toBe('45')
    expect(fired).toBe(0)
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')
    expect(desc).toBeDefined()
    expect(typeof desc!.get).toBe('function')
    expect(typeof desc!.set).toBe('function')
    el.value = '10:00:00'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（isRange → isRangeOn）。
describe('OASTimePicker 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('property 写入 isRange 后范围模式渲染路径不抛错', () => {
    const el = mount()
    ;(el as unknown as Record<string, unknown>).isRange = true
    expect(() => el.setAttribute('is-range', '')).not.toThrow()
    expect(trigger(el).readOnly).toBe(true)
  })
})

// ---- ：清空按钮键盘可达（Tab 序 + 可读名称） ----

describe('OASTimePicker 清空按钮键盘可达', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('clear-btn 为原生 button 且进入 Tab 序（无 tabindex="-1"）、有可读名称', () => {
    const el = mount({ value: '09:05:30', clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.tagName).toBe('BUTTON')
    expect(clearBtn.hasAttribute('tabindex')).toBe(false)
    expect(clearBtn.tabIndex).toBe(0)
    expect(clearBtn.getAttribute('aria-label')).toBe('清除')
  })

  it('面板展开时清空按钮仍可聚焦（不移出 Tab 序）', () => {
    const el = mount({ value: '09:05:30', clearable: '' })
    open(el)
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(false)
    expect(clearBtn.tabIndex).toBe(0)
  })

  it('键盘激活清空后焦点交还 trigger（按钮隐藏不丢焦点）', () => {
    const el = mount({ value: '09:05:30', clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    clearBtn.focus()
    // 原生 button 键盘激活序列：keydown → click
    clearBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    clearBtn.click()
    expect(el.getAttribute('value')).toBeNull()
    expect(el.shadowRoot!.activeElement, '清空后焦点交还 trigger').toBe(trigger(el))
  })
})

// 回归：内建命名回退（label 属性 / placeholder）必须走基类 setFallbackInnerLabel——外部
// <label for> 转发的名称优先。value property setter / locale 切换都直调 update()（无
// runUpdateAndNotify 尾部 re-sync），直写 setAttribute('aria-label') 会踩掉外部名。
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
    el.id = 'time-picker-fa-target'
    const label = document.createElement('label')
    label.htmlFor = 'time-picker-fa-target'
    label.textContent = '预约时间'
    document.body.append(label)
    await new Promise((r) => setTimeout(r, 0))
    expect(trigger(el).getAttribute('aria-label'), '外部 label 已转发').toBe('预约时间')

    el.value = '10:30' // property setter → this.update() 直调
    expect(trigger(el).getAttribute('aria-label'), 'value property 赋值不得踩外部名').toBe('预约时间')

    setLocale(en) // translator 变更 → this.update() 直调
    expect(trigger(el).getAttribute('aria-label'), 'locale 切换不得踩外部名').toBe('预约时间')

    setLocale('zh-CN')
    label.remove()
    await new Promise((r) => setTimeout(r, 0))
    el.value = '11:30'
    expect(trigger(el).getAttribute('aria-label'), '外部 label 解除后恢复内建回退名').toBe('请选择时间')
  })
})

describe('OASTimePicker 面板可达性（axe aria-required-attr）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('aria-controls 常挂且指向 shadow 内存在的面板（收起/展开态都保留）', () => {
    const el = mount()
    const id = trigger(el).getAttribute('aria-controls')
    expect(id, 'aria-controls 指向常驻面板').toBe('oas-time-picker-dropdown')
    expect(el.shadowRoot!.querySelector(`#${id}`)).toBe(dropdown(el))
    open(el)
    expect(expanded(el)).toBe('true')
    expect(trigger(el).getAttribute('aria-controls')).toBe(id)
    open(el)
    expect(expanded(el)).toBe('false')
    expect(trigger(el).getAttribute('aria-controls')).toBe(id)
  })

  it('每列 role=listbox 保持自身可访问名（不被面板引用改动波及）', () => {
    const el = mount()
    open(el)
    const cols = columns(el)
    expect(cols.length, '时/分/秒三列').toBe(3)
    expect(cols.map((c) => c.getAttribute('aria-label'))).toEqual(['时', '分', '秒'])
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

describe('OASTimePicker visualViewport offset（可视带推移）', () => {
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

  it('可视带 [40, 800] × [120, 500]：下方空间按带底 500 判定不提前翻转，水平从带左缘 + 8 夹取', () => {
    const el = mount({ value: '09:05:30' })
    trigger(el).getBoundingClientRect = () => rectOf(20, 200, 200, 32)
    dropdown(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    // 锚点底 232 + 面板 150 + gap 4 = 386 ≤ 带底 500 → 保持 bottom-start（旧按 380 翻 top 到 46px 带外）
    expect(dropdown(el).getAttribute('data-placement')).toBe('bottom-start')
    expect(dropdown(el).style.top).toBe('236px')
    expect(dropdown(el).style.left, 'left 初值 20 < 带左缘 40+8 → 夹到 48').toBe('48px')
  })

  it('offsetTop 动态推起（键盘）：vv scroll 驱动重定位贴合新带顶 + 8，断连摘除监听', () => {
    const el = mount({ value: '09:05:30' })
    trigger(el).getBoundingClientRect = () => rectOf(100, 20, 200, 32)
    dropdown(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    expect(dropdown(el).style.top, 'top 初值 56 < 带顶 120 → 夹到 128').toBe('128px')
    expect(vv.listenerCount(), '展开跟随订阅 vv resize + scroll').toBeGreaterThanOrEqual(2)
    vv.mutate({ offsetTop: 200 }, 'scroll')
    expect(dropdown(el).style.top, '可视带 → [200, 580]，夹到 208').toBe('208px')
    el.remove()
    expect(vv.listenerCount(), '断连必须退订').toBe(0)
  })
})

describe('Esc capture 补听（T81：WebKit/Safari 点击 trigger 不移动焦点，Esc 悬空回归）', () => {
  it('焦点在组件外（body target）：capture 关闭面板 + 消费事件 + 焦点归还 trigger', () => {
    const el = mount({ value: '09:05:30' })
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
    const el = mount({ value: '09:05:30' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    const btn = trigger(el)
    btn.focus()
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(expanded(el), '本地 Esc 关闭').toBe('false')
  })

  it('IME 组合态 Esc 不关闭不消费（取消组词语义，对齐本地 Esc 分支）', () => {
    const el = mount({ value: '09:05:30' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(expanded(el), '组合期面板保持').toBe('true')
  })

  it('事件已被上层 preventDefault 时 capture 不重复消费', () => {
    const el = mount({ value: '09:05:30' })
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
    const el = mount({ value: '09:05:30' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(expanded(el)).toBe('false')
  })

  it('焦点被其他可聚焦元素接管时不消费 Esc（T81 回归：后开上层浮层抢焦点场景）', () => {
    const el = mount({ value: '09:05:30' })
    trigger(el).click()
    expect(expanded(el), '前置：非受控展开').toBe('true')

    // 模拟上层浮层/其他可聚焦元素接管焦点（modal B 打开后聚焦自身 dialog）
    const other = document.createElement('button')
    other.textContent = '上层浮层'
    document.body.appendChild(other)
    other.focus()
    expect(document.activeElement).toBe(other)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented, '焦点已被接管：不消费 Esc（交由 overlay-stack/宿主处理）').toBe(false)
    expect(expanded(el), '面板保持展开').toBe('true')
    expect(document.activeElement, '焦点不抢回 trigger').toBe(other)
  })
})

describe('size 别名等价（time-picker）', () => {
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
