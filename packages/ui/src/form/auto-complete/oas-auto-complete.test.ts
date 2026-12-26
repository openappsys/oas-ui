import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASAutoComplete } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const OPTIONS = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
  { label: '橙子', value: 'orange' },
])

const GROUPED_OPTIONS = JSON.stringify([
  { group: '温带水果', label: '苹果', value: 'apple' },
  { group: '温带水果', label: '梨', value: 'pear' },
  { group: '热带水果', label: '香蕉', value: 'banana' },
])

function mount(attrs: Record<string, string> = {}): OASAutoComplete {
  const el = new OASAutoComplete()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.options) el.setAttribute('options', OPTIONS)
  // 遗留单测统一原位路径（portal 流由真浏览器 e2e 覆盖；happy-dom 跨 shadow 焦点缺陷）；
  // 显式传 portal 的用例不覆盖（对齐 combobox mount 条件式写法）
  if (!attrs.portal) el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function input(el: OASAutoComplete): HTMLInputElement {
  return el.shadowRoot!.querySelector('input')!
}

function rows(el: OASAutoComplete): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')]
}

/** 模拟输入：设置值并派发 input 事件（默认立即过滤展开） */
function type(el: OASAutoComplete, text: string): void {
  const i = input(el)
  i.value = text
  i.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('OASAutoComplete', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染原生 input + combobox 角色，options 完整时展开', async () => {
    const el = mount()
    await Promise.resolve()
    const i = input(el)
    expect(i.getAttribute('role')).toBe('combobox')
    i.value = '苹'
    i.dispatchEvent(new Event('input'))
    const options = el.shadowRoot!.querySelectorAll('[role="option"]')
    expect(options.length).toBe(1)
    expect(options[0]!.textContent).toContain('苹果')
  })

  it('无匹配时显示空态', () => {
    const el = mount()
    const i = input(el)
    i.value = '不存在的'
    i.dispatchEvent(new Event('input'))
    expect(el.shadowRoot!.querySelectorAll('.empty').length).toBe(1)
  })

  it('无障碍名优先级：宿主 aria-label > aria-labelledby > placeholder > i18n 兜底', () => {
    // 宿主 aria-label 最高
    const a = mount({ placeholder: '输入以搜索', 'aria-label': '宿主可访问名' })
    expect(input(a).getAttribute('aria-label')).toBe('宿主可访问名')
    // 仅 aria-labelledby：透传，且不写 aria-label 兜底
    const b = document.createElement('oas-auto-complete') as OASAutoComplete
    b.setAttribute('options', OPTIONS)
    b.setAttribute('aria-labelledby', 'ext-label')
    document.body.appendChild(b)
    expect(input(b).getAttribute('aria-labelledby')).toBe('ext-label')
    expect(input(b).hasAttribute('aria-label')).toBe(false)
    // 移除宿主 aria-labelledby → 残留清理，回落 placeholder/i18n
    b.removeAttribute('aria-labelledby')
    b.setAttribute('placeholder', '输入以搜索')
    expect(input(b).hasAttribute('aria-labelledby')).toBe(false)
    expect(input(b).getAttribute('aria-label')).toBe('输入以搜索')
    // 无 placeholder → i18n 兜底名（非空即可）
    const c = mount()
    expect(input(c).getAttribute('aria-label') ?? '').not.toBe('')
  })

  it('输入派发 oas-input，选择派发 oas-change 并填入 input', () => {
    const el = mount()
    let inputDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-input', (e: Event) => (inputDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    const i = input(el)
    i.value = '香'
    i.dispatchEvent(new Event('input'))
    expect(inputDetail).toEqual({ value: '香' })
    ;(el.shadowRoot!.querySelector('[role="option"]') as HTMLElement).click()
    expect(changeDetail).toEqual({ value: 'banana', label: '香蕉' })
    expect(input(el).value).toBe('香蕉')
  })

  it('Esc 关闭下拉', () => {
    const el = mount()
    const i = input(el)
    i.value = '苹'
    i.dispatchEvent(new Event('input'))
    expect(i.getAttribute('aria-expanded')).toBe('true')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(i.getAttribute('aria-expanded')).toBe('false')
  })

  it('开态 Esc 消费（preventDefault + stopPropagation）：嵌 modal/popover 时一次 Esc 只关下拉；关闭态不消费', () => {
    const el = mount()
    const i = input(el)
    i.value = '苹'
    i.dispatchEvent(new Event('input'))
    expect(i.getAttribute('aria-expanded'), '前置：面板已展开').toBe('true')
    // happy-dom 下 shadow 内 keydown 不冒泡出 shadow 边界（冒泡断言测不到），
    // 拦截断言用事件对象 spy（stopPropagation 是 modal document 层收不到 Esc 的机制本体）
    const openEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    const stopSpy = vi.spyOn(openEsc, 'stopPropagation')
    i.dispatchEvent(openEsc)
    expect(openEsc.defaultPrevented, '开态 Esc preventDefault（配合 overlay-stack 尊重 defaultPrevented）').toBe(true)
    expect(stopSpy, '开态 Esc stopPropagation（modal 的 Esc 层收不到 → 只关下拉不双关）').toHaveBeenCalled()
    expect(i.getAttribute('aria-expanded'), '面板已收起').toBe('false')

    // 关闭态：不消费 Esc（嵌 modal 时同一次/下一次 Esc 应继续关闭 modal）
    const closedEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    const closedStopSpy = vi.spyOn(closedEsc, 'stopPropagation')
    i.dispatchEvent(closedEsc)
    expect(closedEsc.defaultPrevented, '关闭态 Esc 不消费').toBe(false)
    expect(closedStopSpy, '关闭态 Esc 不拦截（modal 可收到）').not.toHaveBeenCalled()
    expect(i.getAttribute('aria-expanded')).toBe('false')
  })

  it('打开态 Tab 先收面板且不拦截 Tab（原生顺序导航接管，焦点不掉 body 回归）', () => {
    const el = mount()
    const i = input(el)
    i.value = '苹'
    i.dispatchEvent(new Event('input'))
    expect(i.getAttribute('aria-expanded')).toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    i.dispatchEvent(ev)
    // 不 preventDefault：浏览器原生顺序导航继续（happy-dom 不实现 Tab 默认迁移，
    // 「焦点落点非 body」由 qa-regression 真实浏览器断言；此处断言机制两要素）
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(i.getAttribute('aria-expanded'), '面板先于焦点迁移收起（目标计算时面板区已不可见）').toBe('false')
  })

  // Safari/WebKit 键盘可达兜底：宿主编程开面板/焦点被移走后「面板开 + 焦点在 body」
  // 形态下 input keydown 通道收不到，Tab 后面板悬空不收。document 级 keydown capture
  // 补听：target 在组件外的 Tab → 收面板、放行原生导航（自由文本组件无草稿回退）。
  it('Safari 兜底：面板开着且焦点在 body → document 层 Tab 收面板（不拦截导航）', () => {
    const el = mount()
    const i = input(el)
    i.value = '苹'
    i.dispatchEvent(new Event('input'))
    expect(i.getAttribute('aria-expanded')).toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '不 preventDefault，原生顺序导航照常').toBe(false)
    expect(i.getAttribute('aria-expanded'), '面板收起，不悬空').toBe('false')
  })

  it('Safari 兜底：IME 组合期 document 层 Tab 不收面板（交还输入法，与 input 通道同口径）', () => {
    const el = mount()
    const i = input(el)
    i.dispatchEvent(new Event('compositionstart'))
    i.value = 'zhong'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    // 组合期 input 不触发过滤/展开，先正常展开一次再进组合态
    i.dispatchEvent(new Event('compositionend'))
    expect(i.getAttribute('aria-expanded')).toBe('true')
    i.dispatchEvent(new Event('compositionstart'))
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(i.getAttribute('aria-expanded'), '组合期交还输入法，面板保持').toBe('true')
  })

  it('Safari 兜底：面板已关 → document 层监听已摘除，body Tab 不再收起（aria 不翻转）', () => {
    const el = mount()
    const i = input(el)
    i.value = '苹'
    i.dispatchEvent(new Event('input'))
    expect(i.getAttribute('aria-expanded')).toBe('true')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(i.getAttribute('aria-expanded')).toBe('false')
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(i.getAttribute('aria-expanded')).toBe('false')
  })

  it('disabled 时 input 禁用', () => {
    const el = mount({ disabled: '' })
    expect(input(el).disabled).toBe(true)
  })
})

describe('OASAutoComplete 机制补齐', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('aria-activedescendant 跟随键盘高亮，关闭时移除', () => {
    const el = mount()
    const i = input(el)
    type(el, '') // 空查询展开全部 3 项
    expect(i.getAttribute('aria-expanded')).toBe('true')
    expect(i.getAttribute('aria-activedescendant')).toBe('opt-0')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(i.getAttribute('aria-activedescendant')).toBe('opt-1')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(i.hasAttribute('aria-activedescendant')).toBe(false)
  })

  it('下拉 fixed 定位：open 后 computePosition 锚定（inline top/left/width 落位）', () => {
    const el = mount()
    type(el, '苹')
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    expect(dd.style.top).toContain('px')
    expect(dd.style.left).toContain('px')
    expect(dd.style.width).toContain('px')
    // CSS 契约：fixed（逃出 overflow 祖先，与 select/combobox 定位契约一致）
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('position: fixed')
  })

  it('mousemove 高亮增量同步：不重建 DOM（节点身份保持）', () => {
    const el = mount()
    type(el, '')
    const before = rows(el)
    expect(before.length).toBe(3)
    expect(before[0]!.classList.contains('active')).toBe(true)
    const row0 = before[0]!
    const row1 = before[1]!
    row1.dispatchEvent(new Event('mousemove', { bubbles: true }))
    const after = rows(el)
    expect(after[0]).toBe(row0) // 未整树重建
    expect(row0.classList.contains('active')).toBe(false)
    expect(row1.classList.contains('active')).toBe(true)
    expect(input(el).getAttribute('aria-activedescendant')).toBe(row1.id)
  })

  it('IME 组合期间不触发过滤与选中，compositionend 后恢复并补发', () => {
    const el = mount()
    const i = input(el)
    let inputEvents: string[] = []
    el.addEventListener('oas-input', (e: Event) => inputEvents.push((e as CustomEvent).detail.value))
    // 组合开始：拼音串进入输入框，但不派发不过滤不展开
    i.dispatchEvent(new Event('compositionstart'))
    i.value = 'zhong'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    expect(inputEvents).toEqual([])
    expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).toBe(0)
    expect(i.getAttribute('aria-expanded')).toBe('false')
    // 组合期回车：确认候选词，不误选建议
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBeNull()
    // 组合结束：以最终文本补发一次过滤（zhong 无匹配 → 空态）
    i.dispatchEvent(new Event('compositionend'))
    expect(inputEvents).toEqual(['zhong'])
    expect(el.shadowRoot!.querySelectorAll('.empty').length).toBe(1)
    // 恢复正常输入
    type(el, '苹')
    expect(inputEvents).toEqual(['zhong', '苹'])
    expect(rows(el).length).toBe(1)
  })

  it('失焦关闭下拉（自由文本不回退）', () => {
    const el = mount()
    type(el, '苹')
    const i = input(el)
    expect(i.getAttribute('aria-expanded')).toBe('true')
    i.dispatchEvent(new FocusEvent('blur'))
    expect(i.getAttribute('aria-expanded')).toBe('false')
    expect(i.value).toBe('苹')
  })
})

describe('OASAutoComplete 能力项', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  // ---- clearable ----

  it('clearable：有输入时显示清空按钮，点击清空并派发 oas-clear / oas-change', () => {
    const el = mount({ clearable: '' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(true)
    type(el, '香')
    expect(clearBtn.hidden).toBe(false)
    ;(el.shadowRoot!.querySelector('[role="option"]') as HTMLElement).click()
    expect(el.getAttribute('value')).toBe('banana')
    let clearDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-clear', (e: Event) => (clearDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    clearBtn.click()
    expect(input(el).value).toBe('')
    expect(el.getAttribute('value')).toBeNull()
    expect(clearDetail).toEqual({ value: 'banana' })
    expect(changeDetail).toEqual({ value: '', label: '' })
    expect(clearBtn.hidden).toBe(true)
  })

  it('clearable：无输入 / 禁用时不显示清空按钮', () => {
    const el = mount({ clearable: '' })
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.hidden).toBe(true)
    const el2 = mount({ clearable: '', disabled: '' })
    type(el2, '苹')
    expect(el2.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.hidden).toBe(true)
  })

  // ---- loading ----

  it('loading：下拉显示加载占位（role=status），不渲染选项', () => {
    const el = mount({ loading: '' })
    type(el, '苹')
    const status = el.shadowRoot!.querySelector('[role="status"]')!
    expect(status.textContent).toContain('加载中')
    expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).toBe(0)
  })

  // ---- debounce ----

  it('debounce：防抖派发 oas-input 与过滤，输入回显不被防抖', () => {
    vi.useFakeTimers()
    const el = mount({ debounce: '100' })
    const i = input(el)
    let values: string[] = []
    el.addEventListener('oas-input', (e: Event) => values.push((e as CustomEvent).detail.value))
    i.value = '苹'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    // 输入框回显即时（原生），事件与过滤防抖中
    expect(i.value).toBe('苹')
    expect(values).toEqual([])
    expect(i.getAttribute('aria-expanded')).toBe('false')
    vi.advanceTimersByTime(99)
    expect(values).toEqual([])
    vi.advanceTimersByTime(1)
    expect(values).toEqual(['苹'])
    expect(i.getAttribute('aria-expanded')).toBe('true')
    // 连续输入只派发末次
    i.value = '香蕉'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    i.value = '橙'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    vi.advanceTimersByTime(100)
    expect(values).toEqual(['苹', '橙'])
    expect(rows(el).length).toBe(1)
  })

  // ---- trigger-on-focus ----

  it('trigger-on-focus：默认关闭聚焦不展开；开启后聚焦展示全部建议', () => {
    const el = mount()
    input(el).dispatchEvent(new FocusEvent('focus'))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')

    const el2 = mount({ 'trigger-on-focus': '' })
    input(el2).dispatchEvent(new FocusEvent('focus'))
    expect(input(el2).getAttribute('aria-expanded')).toBe('true')
    expect(rows(el2).length).toBe(3)
  })

  // ---- size / status ----

  it('size：data-size 镜像，非法值回落 medium，样式档位规则存在', () => {
    expect(mount().getAttribute('data-size')).toBe('medium')
    expect(mount({ size: 'small' }).getAttribute('data-size')).toBe('small')
    expect(mount({ size: 'large' }).getAttribute('data-size')).toBe('large')
    expect(mount({ size: 'huge' }).getAttribute('data-size')).toBe('medium')
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain("[data-size='small']")
    expect(css).toContain("[data-size='large']")
  })

  it('status：data-status 镜像；error 同步内层 input aria-invalid', () => {
    const el = mount({ status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    expect(input(el).getAttribute('aria-invalid')).toBe('true')
    expect(mount({ status: 'warning' }).getAttribute('data-status')).toBe('warning')
    expect(mount({ status: 'success' }).getAttribute('data-status')).toBe('success')
    el.removeAttribute('status')
    expect(el.hasAttribute('data-status')).toBe(false)
    expect(input(el).hasAttribute('aria-invalid')).toBe(false)
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain("[data-status='error']")
    expect(css).toContain("[data-status='warning']")
    expect(css).toContain("[data-status='success']")
  })

  // ---- readonly ----

  it('readonly：输入只读，聚焦/键盘/输入均不展开', () => {
    const el = mount({ readonly: '', 'trigger-on-focus': '' })
    const i = input(el)
    expect(i.readOnly).toBe(true)
    i.dispatchEvent(new FocusEvent('focus'))
    expect(i.getAttribute('aria-expanded')).toBe('false')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(i.getAttribute('aria-expanded')).toBe('false')
    let inputEvents = 0
    el.addEventListener('oas-input', () => inputEvents++)
    type(el, '苹')
    expect(inputEvents).toBe(0)
    expect(i.getAttribute('aria-expanded')).toBe('false')
  })

  // ---- group ----

  it('group：分组标题渲染（不可选），组内选项带 grouped 类', () => {
    const el = mount({ options: GROUPED_OPTIONS })
    type(el, '')
    const groups = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.option-group')]
    expect(groups.map((g) => g.textContent)).toEqual(['温带水果', '热带水果'])
    expect(groups.every((g) => g.getAttribute('role') !== 'option')).toBe(true)
    const list = rows(el)
    expect(list.length).toBe(3)
    expect(list.every((r) => r.classList.contains('grouped'))).toBe(true)
    // 键盘导航跨组连续（跳过组标题）：↓ 两次到第三项
    const i = input(el)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(i.getAttribute('aria-activedescendant')).toBe('opt-2')
  })

  // ---- 自定义渲染 ----

  it('oas-option-render：每个选项行派发，宿主可改写 element', () => {
    const el = mount()
    const details: Array<{ index: number; option: unknown; element: unknown }> = []
    el.addEventListener('oas-option-render', (e: Event) => {
      const d = (e as CustomEvent).detail
      details.push({ index: d.index, option: d.option, element: d.element })
      if (d.index === 0 && d.element instanceof HTMLElement) d.element.textContent = '改写首项'
    })
    type(el, '')
    expect(details.length).toBe(3)
    expect(details[0]!.option).toEqual({ label: '苹果', value: 'apple' })
    expect(rows(el)[0]!.textContent).toBe('改写首项')
    expect(rows(el)[1]!.textContent).toBe('香蕉')
  })

  it('template[slot="option"]：模板克隆 + data-option-label 绑定', () => {
    const el = mount()
    el.innerHTML = '<template slot="option"><span>🏷 </span><span data-option-label></span></template>'
    type(el, '')
    const list = rows(el)
    expect(list[0]!.textContent).toBe('🏷 苹果')
    expect(list[1]!.textContent).toBe('🏷 香蕉')
  })

  // ---- header / footer / empty 插槽 ----

  it('header/footer 插槽：light DOM 提供时显示，缺席时隐藏', () => {
    const el = mount()
    type(el, '苹')
    const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!
    expect(header.hidden).toBe(true)
    expect(footer.hidden).toBe(true)

    const el2 = mount()
    el2.innerHTML = '<span slot="header">最近搜索</span><span slot="footer">查看全部</span>'
    type(el2, '苹')
    expect(el2.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!.hidden).toBe(false)
    expect(el2.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!.hidden).toBe(false)
  })

  it('empty 插槽：自定义空态替换默认文案', () => {
    const el = mount()
    el.innerHTML = '<span slot="empty">换个关键词试试</span>'
    type(el, '不存在的')
    const empty = el.shadowRoot!.querySelector<HTMLElement>('.empty')!
    expect(empty.querySelectorAll('slot[name="empty"]').length).toBe(1)
    expect(empty.querySelector<HTMLElement>('.empty-default')!.hidden).toBe(true)

    const el2 = mount()
    type(el2, '不存在的')
    const empty2 = el2.shadowRoot!.querySelector<HTMLElement>('.empty')!
    expect(empty2.querySelector<HTMLElement>('.empty-default')!.hidden).toBe(false)
    expect(empty2.querySelector<HTMLElement>('.empty-default')!.textContent).toBe('无匹配结果')
  })
})

describe('OASAutoComplete focus 委托', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('host.focus() 委托到 shadow 内主输入', () => {
    const el = new OASAutoComplete()
    el.setAttribute('options', OPTIONS)
    document.body.appendChild(el)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('input'))
  })
})

describe('form-associated（原生表单集成）', () => {
  /** 注入 fake ElementInternals：happy-dom 无 attachInternals，基类已静默降级为 null */
  const fakeInternals = (el: OASAutoComplete) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('静态声明 formAssociated = true；无 ElementInternals 环境下 labels/form 为 null（静默降级）', () => {
    expect((OASAutoComplete as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    const el = mount()
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('输入同步原生表单数据（照原生 input 语义：提交当前输入文本，不随 debounce 延迟）', () => {
    const el = mount({ name: 'q' })
    const fake = fakeInternals(el)
    type(el, '香')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('香')
  })

  it('选中建议项填入后同步填入的文本（与输入文本同源）', () => {
    const el = mount({ name: 'q' })
    const fake = fakeInternals(el)
    type(el, '香')
    ;(el.shadowRoot!.querySelector('[role="option"]') as HTMLElement).click()
    expect(input(el).value).toBe('香蕉')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('香蕉')
  })

  it('受控 value 写入同步', () => {
    const el = mount({ name: 'q' })
    const fake = fakeInternals(el)
    el.setAttribute('value', 'controlled')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('controlled')
  })

  it('clearable 清空后同步空值', () => {
    const el = mount({ value: '苹果', clearable: '', name: 'q' })
    const fake = fakeInternals(el)
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(btn.hidden).toBe(false)
    btn.click()
    expect(input(el).value).toBe('')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('')
  })

  it('formResetCallback：恢复 value 属性初始文本并重同步，不派发事件', () => {
    const el = mount({ value: 'init', name: 'q' })
    const fake = fakeInternals(el)
    type(el, 'user edited')
    expect(input(el).value).toBe('user edited')
    const events: string[] = []
    el.addEventListener('oas-input', () => events.push('input'))
    el.addEventListener('oas-change', () => events.push('change'))
    el.formResetCallback()
    expect(input(el).value).toBe('init')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('init')
    expect(events).toEqual([])
  })

  it('required：空文本 valueMissing，输入后恢复；required 属性运行时增删即时生效', () => {
    const el = mount({ required: '', name: 'q' })
    const fake = fakeInternals(el)

    // 空文本 → valueMissing（message 走 translator，断言不限文案；基类三参调用）
    el.setAttribute('size', 'small') // 触发 update 重同步校验链
    expect(fake.setValidity).toHaveBeenLastCalledWith({ valueMissing: true }, expect.any(String), undefined)

    // 输入文本 → 恢复合法（无 message，单参调用）
    type(el, '苹')
    expect(fake.setValidity).toHaveBeenLastCalledWith({})

    // 移除 required → 仍合法
    el.removeAttribute('required')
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

  it('label 点击（派到宿主的 click）聚焦 shadow 内真实 input；点击内层不再重复聚焦', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    input(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内真实 input', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('OASAutoComplete variant（对齐 input 三值变体，PRD P1-18）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('variant 进 observedAttributes', () => {
    expect(OASAutoComplete.observedAttributes).toContain('variant')
  })

  it('variant 默认 outlined（data-variant 镜像）', () => {
    expect(mount().getAttribute('data-variant')).toBe('outlined')
  })

  it('variant=filled/borderless 镜像，非法值回落 outlined', () => {
    const el = mount({ variant: 'filled' })
    expect(el.getAttribute('data-variant')).toBe('filled')
    el.setAttribute('variant', 'borderless')
    expect(el.getAttribute('data-variant')).toBe('borderless')
    el.setAttribute('variant', 'fancy')
    expect(el.getAttribute('data-variant')).toBe('outlined')
  })

  it('variant 形态样式规则存在（filled/borderless，走 data-variant 镜像选择器）', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain("[data-variant='filled']")
    expect(css).toContain("[data-variant='borderless']")
  })
})

describe('OASAutoComplete oas-focus / oas-blur（对齐 input detail 契约，PRD P1-18）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('内层 input 聚焦派发 oas-focus，detail 携带当前输入文本', () => {
    const el = mount({ value: 'banana' })
    let detail: unknown
    el.addEventListener('oas-focus', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new FocusEvent('focus'))
    expect(detail).toEqual({ value: 'banana' })
  })

  it('内层 input 失焦派发 oas-blur，detail 携带当前输入文本', () => {
    const el = mount()
    type(el, '香')
    let detail: unknown
    el.addEventListener('oas-blur', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(detail).toEqual({ value: '香' })
  })

  it('readonly 下聚焦/失焦仍派发（对齐 input 契约，不做交互守卫）', () => {
    const el = mount({ readonly: '' })
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    input(el).dispatchEvent(new FocusEvent('focus'))
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(events).toEqual(['focus', 'blur'])
  })
})

// ===== 能力缺口 P2：placement 12 向 + autofocus 转发 =====

describe('OASAutoComplete placement / autofocus（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** stub 内层 input 的 rect（happy-dom 无布局引擎；面板 0 尺寸 fits 判定全宽松） */
  function stubInputRect(el: OASAutoComplete, top: number, left: number, width = 120, height = 40): void {
    input(el).getBoundingClientRect = () =>
      ({
        top,
        left,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect
  }

  function openPanel(el: OASAutoComplete): void {
    type(el, 'a')
  }

  it('placement 进 observedAttributes', () => {
    expect(OASAutoComplete.observedAttributes).toContain('placement')
    expect(OASAutoComplete.observedAttributes).toContain('autofocus')
  })

  it('placement 默认 bottom-start（data-placement 反映引擎返回值，回归守护）', () => {
    const el = mount()
    stubInputRect(el, 200, 200)
    openPanel(el)
    expect(el.shadowRoot!.querySelector('.dropdown')!.getAttribute('data-placement')).toBe('bottom-start')
  })

  it('placement=top-start 请求方向传给定位引擎（空间充足不翻转）', () => {
    const el = mount({ placement: 'top-start' })
    stubInputRect(el, 200, 200)
    openPanel(el)
    expect(el.shadowRoot!.querySelector('.dropdown')!.getAttribute('data-placement')).toBe('top-start')
  })

  it('placement 运行时切换生效；非法值回落 bottom-start', () => {
    const el = mount({ placement: 'top-start' })
    stubInputRect(el, 200, 200)
    openPanel(el)
    expect(el.shadowRoot!.querySelector('.dropdown')!.getAttribute('data-placement')).toBe('top-start')
    el.setAttribute('placement', 'fancy')
    openPanel(el)
    expect(el.shadowRoot!.querySelector('.dropdown')!.getAttribute('data-placement')).toBe('bottom-start')
  })

  it('autofocus：连接后聚焦内部 input（原生 autofocus 不穿透 shadow，queueMicrotask 转发）', async () => {
    const el = mount({ autofocus: '' })
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.activeElement).toBe(input(el))
  })
})

// ===== 能力缺口 ：virtual 选项虚拟滚动（对齐 oas-select 既有契约） =====

describe('OASAutoComplete 虚拟滚动（virtual）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function manyOptions(n: number): string {
    return JSON.stringify(Array.from({ length: n }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })))
  }

  function vlistOf(el: OASAutoComplete): HTMLElement {
    return el.shadowRoot!.querySelector('oas-virtual-list')!
  }

  function virtualRows(el: OASAutoComplete): HTMLElement[] {
    return [...vlistOf(el).shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')]
  }

  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  it('virtual 进 observedAttributes', () => {
    expect(OASAutoComplete.observedAttributes).toContain('virtual')
    expect(OASAutoComplete.observedAttributes).toContain('item-height')
  })

  it('virtual：仅渲染可见窗口 + buffer，不渲染全量；非 virtual 全量渲染', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    type(el, '')
    const rows = virtualRows(el)
    // 视口 240 / item-height 36 ≈ 7 项 + 上下 buffer 4 → start 0, end ceil(240/36)+4=11（对齐 select）
    expect(rows.length).toBe(11)
    expect(rows[0]!.getAttribute('data-index')).toBe('0')
    // 视口在溢出时可 Tab 聚焦（滚动区键盘可达，axe scrollable-region-focusable 契约，
    // 与 cascader 修复同口径）；高亮行滚动跟随仍由 input 的键盘流写 scrollTop
    expect(vlistOf(el).shadowRoot!.querySelector('.viewport')!.hasAttribute('tabindex')).toBe(true)
    // 非虚拟：全量渲染
    const el2 = mount({ options: manyOptions(100) })
    type(el2, '')
    expect(el2.shadowRoot!.querySelectorAll('[role="option"]').length).toBe(100)
  })

  it('virtual：1000 项滚动后窗口平移，padding 撑起滚动高度，面板高度恒定', async () => {
    const el = mount({ virtual: '', options: manyOptions(1000) })
    type(el, '')
    const vl = vlistOf(el)
    expect(vl.hidden).toBe(false)
    // 面板高度恒定：vlist 视口高度固定 240（默认下拉高度），不随内容撑高
    expect(vl.getAttribute('height')).toBe('240')
    const vp = vl.shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(vp.style.height).toBe('240px')
    // 内层撑起全量滚动高度（1000 × 36）
    const inner = vl.shadowRoot!.querySelector<HTMLElement>('.inner')!
    expect(inner.style.height).toBe('36000px')
    // 滚动后窗口平移
    vp.scrollTop = 3600
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const rows = virtualRows(el)
    expect(rows.length).toBe(15) // 96..110
    expect(rows[0]!.getAttribute('data-index')).toBe('96')
    const pads = vl.shadowRoot!.querySelectorAll('.padding')
    expect((pads[0] as HTMLElement).style.height).toBe('3456px') // 96 * 36
  })

  it('virtual（portal=off 原位）：键盘导航不越界，窗口跟随高亮；行恒在 vlist 内层 shadow，activedescendant 不写（跨 shadow 悬空 IDREF）', async () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    type(el, '')
    const i = input(el)
    for (let k = 0; k < 25; k++) {
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    }
    // 高亮不越界（第 25 项）；虚拟承载态行渲染在嵌套 vlist 的内层 shadow，与 portal 无关——
    // 输入框写跨 shadow aria-activedescendant 不被 AT 解析（悬空 IDREF），一律不写
    expect(i.getAttribute('aria-activedescendant'), '虚拟承载不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
    // happy-dom 不自动触发 scroll：手动派发后窗口重算，高亮项应在窗口内
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(vp.scrollTop).toBe(696)
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const activeRow = virtualRows(el).find((r) => r.classList.contains('active'))
    expect(activeRow?.getAttribute('data-index')).toBe('25')
    // 高亮行滚动进视口后，方向键 Enter 正常写回 value（虚拟模式键盘流不回归）
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('v25')
    expect(input(el).value).toBe('选项 25')
  })

  it('virtual + portal=on：同样不写悬空 IDREF，展开与键盘导航均经 live region 播报（常驻组件自身 shadow）', () => {
    const el = mount({ portal: 'on', virtual: '', options: manyOptions(100) })
    type(el, '')
    const i = input(el)
    expect(i.getAttribute('aria-expanded'), '面板已展开（防空展开假绿）').toBe('true')
    expect((el as unknown as { portalSession?: unknown }).portalSession, 'portal 会话已建立').toBeInstanceOf(Object)
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live, 'live region 常驻组件自身 shadow（不随面板搬移，与输入框同树 AT 必达）').toBeInstanceOf(HTMLElement)
    expect(i.getAttribute('aria-activedescendant'), 'portal 态不写跨树悬空 IDREF').toBeNull()
    expect(live.textContent, '展开即播报当前高亮项').toBe('选项 0，1 之 100')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(i.getAttribute('aria-activedescendant'), '键盘导航同样不写').toBeNull()
    expect(live.textContent, '方向键移动播报跟随').toBe('选项 1，2 之 100')
  })

  it('virtual：收起清空 live region，收起再展开同一高亮项重新写入播报（MutationObserver 断言真实 DOM 变更）', async () => {
    // 曾缺陷：收起时 live region 残留上一次播报文案，再展开同一高亮项时 syncOpenAnnouncement
    // 因「next === live.textContent」同文案早退——清空重写不触发、MutationObserver 零变更、
    // 读屏对重开完全静默。只断终态 textContent 属假绿（清空重写后终态相同），必须断言
    // live region 的 DOM 变更真实发生（读屏感知的是内容变更事件本身）。
    const el = mount({ virtual: '', options: manyOptions(30) })
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开首播当前高亮项').toBe('选项 0，1 之 30')
    const changes: string[] = []
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'childList' || m.type === 'characterData') changes.push(m.type)
      }
    })
    mo.observe(live, { childList: true, characterData: true, subtree: true })
    // 收起（Esc 同口径）→ 再展开同一高亮项（activeIndex 重置 0，文案与收起前相同）
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input(el).getAttribute('aria-expanded'), '前置：面板已收起').toBe('false')
    type(el, '')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(live.textContent, '重开后播报文案恢复').toBe('选项 0，1 之 30')
    // 精确契约：收起清空（textContent='' 移除子文本节点，1 条 childList）+ 重开同项重写
    // （插入新文本节点，1 条 childList）。writeAnnouncement 的同文案清空重写分支（微任务）
    // 在本流程不经过——收起已清空，重开时 live 为空、与播报文案必不等，走直接写入；
    // 上方 setTimeout(0) 已覆盖微任务落定。少于 2 条 = 清空或重写被早退吞掉（读屏静默），
    // 多于 2 条 = 重复播报。
    expect(changes.length, '收起清空 + 重开重写：恰 2 次 childList 变更（清空 1 + 重写 1）').toBe(2)
    mo.disconnect()
  })

  it('同拍回绕清空 + options 清空：在途写回微任务被作废，恢复选项后正常播报', async () => {
    // 复核 I-4：单选项回绕同项 → 同文案重写先清空 + 写回微任务在途；同拍 options=[] 时
    // syncOpenAnnouncement 见「live 已空 + next 空」早退未作废微任务 → 幽灵写回旧文案，
    // 恢复选项后同文案早退静默。契约：清空选项后 live 保持空，恢复选项后播报恢复。
    const single = JSON.stringify([{ label: '苹果', value: 'apple' }])
    const el = mount({ virtual: '', options: single })
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开即播报唯一选项').toBe('苹果，1 之 1')
    // 单选项 ArrowDown 回绕同项：同文案重写 → live 清空 + 写回微任务在途
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '前置：同文案重写先清空（写回在途）').toBe('')
    // 同拍清空选项：syncOpenAnnouncement 不得因「live 已空」早退——必须作废在途写回
    el.setAttribute('options', '[]')
    await Promise.resolve()
    expect(live.textContent, '选项清空后 live 保持空（在途写回已作废，不再幽灵回写）').toBe('')
    // 恢复选项后正常播报（后续不静默）
    el.setAttribute('options', single)
    expect(live.textContent, '恢复选项后播报恢复').toBe('苹果，1 之 1')
  })

  it('portal=on：连续命名 slot + 尾部未桥接节点——开关闭合后宿主 light 子节点逐字节复原', () => {
    // 端到端（overlay-portal 正序还原 + portal 会话拆建）：header/footer 连续桥接节点后面
    // 跟一个未桥接的 hidden input（:scope > [slot] 不命中），收起还原不得乱序。
    const el = mount({ portal: 'on', virtual: '', options: manyOptions(30) })
    const header = document.createElement('div')
    header.setAttribute('slot', 'header')
    header.textContent = '头部'
    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    footer.textContent = '尾部'
    const hidden = document.createElement('input')
    hidden.type = 'hidden'
    el.append(header, footer, hidden)
    const before = Array.from(el.childNodes).map((n) => ({ type: n.nodeType, text: n.textContent ?? '' }))
    type(el, '')
    const session = (el as unknown as { portalSession?: { host: HTMLElement } }).portalSession
    expect(session?.host.contains(header), '前置：header 已桥接进 portal 宿主').toBe(true)
    expect(session?.host.contains(footer), '前置：footer 已桥接进 portal 宿主').toBe(true)
    expect(session?.host.contains(hidden), '前置：hidden 不命中 slotSelector 不桥接').toBe(false)
    // 收起 → 拆会话 → 桥接节点按原位次还原（夹在未桥接 hidden 前的原始顺序）
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input(el).getAttribute('aria-expanded'), '前置：面板已收起').toBe('false')
    const after = Array.from(el.childNodes).map((n) => ({ type: n.nodeType, text: n.textContent ?? '' }))
    expect(after, '宿主 light 子节点逐字节复原（header, footer, hidden 原序）').toEqual(before)
  })

  it('virtual：点击窗口内选项回显正确（value 属性 + 输入框文本 + oas-change detail）', async () => {
    const el = mount({ virtual: '', options: manyOptions(1000) })
    type(el, '')
    // 滚动到列表末尾窗口（scrollTop 夹取到 1000*36-240=35760）
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    vp.scrollTop = 35760
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const row999 = virtualRows(el).find((r) => r.getAttribute('data-index') === '999')!
    expect(row999).toBeDefined()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    row999.click()
    expect(el.getAttribute('value')).toBe('v999')
    expect(input(el).value).toBe('选项 999')
    expect(detail).toEqual({ value: 'v999', label: '选项 999' })
    // 选中后面板收起
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('virtual：searchable 输入过滤后虚拟列表跟随过滤子集', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    type(el, '选项 5')
    const rows = virtualRows(el)
    // 匹配：选项 5 + 选项 50~59，共 11 项，窗口全量渲染
    expect(rows.length).toBe(11)
    expect(rows.every((r) => r.textContent!.includes('选项 5'))).toBe(true)
  })

  it('virtual + 分组：带 group 的选项回退非虚拟全量渲染（组标题保留，对齐 select）', () => {
    const grouped = JSON.stringify([
      { group: '温带', label: '苹果', value: 'apple' },
      { group: '温带', label: '梨', value: 'pear' },
      { group: '热带', label: '香蕉', value: 'banana' },
    ])
    const el = mount({ virtual: '', options: grouped })
    type(el, '')
    expect(el.shadowRoot!.querySelectorAll('.option-group').length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).toBe(3)
    expect(vlistOf(el).hidden).toBe(true)
  })

  it('virtual：loading / 空态回退 listbox 直接渲染（vlist 隐藏）', () => {
    const loading = mount({ virtual: '', loading: '', options: manyOptions(100) })
    type(loading, '')
    expect(vlistOf(loading).hidden).toBe(true)
    expect(loading.shadowRoot!.querySelectorAll('.empty').length).toBe(1)
    document.body.innerHTML = ''
    const noMatch = mount({ virtual: '', options: manyOptions(100) })
    type(noMatch, '不存在的项')
    expect(vlistOf(noMatch).hidden).toBe(true)
    expect(noMatch.shadowRoot!.querySelectorAll('.empty').length).toBe(1)
  })

  it('CSS 变量开口：.listbox max-height 走 --oas-auto-complete-dropdown-height（默认 240px）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const rule = css.match(/\.listbox\s*\{[^}]*\}/)?.[0] ?? ''
    expect(rule).toContain('max-height: var(--oas-auto-complete-dropdown-height, 240px)')
    expect(css).toContain('--oas-auto-complete-dropdown-height: 240px')
  })

  it('虚拟模式 vlist 高度跟随 CSS 变量（宿主覆盖生效）', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    el.style.setProperty('--oas-auto-complete-dropdown-height', '300px')
    type(el, '')
    expect(vlistOf(el).getAttribute('height')).toBe('300')
  })

  // ===== 虚拟模式活动项跨 shadow 的读屏通道（焦点必须留在输入框，走 live region） =====

  it('virtual：键盘移动活动项写入 shadow 内 live region（role=status + 选项文本 + N 之 M）', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    const i = input(el)
    i.focus()
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live, 'shadow 内常驻 live region（与输入框同树，AT 必达）').toBeInstanceOf(HTMLElement)
    expect(live.getAttribute('role')).toBe('status')
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.getAttribute('aria-atomic'), '整体替换 → 连按时可被打断重读').toBe('true')
    expect(live.textContent, '：展开即播报当前高亮项').toBe('选项 0，1 之 100')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '选项文本 + N 之 M（i18n）').toBe('选项 1，2 之 100')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent).toBe('选项 2，3 之 100')
    // 焦点保持在输入框（打字语义不被破坏）
    expect(el.shadowRoot!.activeElement, '焦点留在输入框').toBe(i)
  })

  it('非 virtual：不写 live region（activedescendant 同树已可读，避免重复播报）', () => {
    const el = mount({ options: manyOptions(100) })
    type(el, '')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')
    expect(live?.textContent ?? '').toBe('')
  })

  it('virtual + loading：异步建议晚于展开到达时补播报一次（每展开周期只播一次，复审 Minor 2）', () => {
    const el = mount({ virtual: '', loading: '', options: '[]' })
    const i = input(el)
    i.focus()
    type(el, '') // 展开：loading 占位，vlist 隐藏，无活动项可播报
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, 'loading 占位期不播报').toBe('')
    // 宿主建议到达：移除 loading + 喂入选项
    el.removeAttribute('loading')
    el.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项 0', value: 'v0' },
        { label: '选项 1', value: 'v1' },
      ]),
    )
    expect(live.textContent, '建议到达补播报首项').toBe('选项 0，1 之 2')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '移动播报不受已播报标记影响').toBe('选项 1，2 之 2')
  })
})

describe('OASAutoComplete 读屏通道回归（播报刷新 / loading IDREF 门控）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function manyOptions(n: number): string {
    return JSON.stringify(Array.from({ length: n }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })))
  }

  it('virtual（portal=off）：开态过滤重置高亮后 live region 同步刷新（不残留旧项文案）', () => {
    const el = mount({ virtual: '', options: manyOptions(30) })
    const i = input(el)
    i.focus()
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开已播报首项').toBe('选项 0，1 之 30')
    for (let k = 0; k < 5; k++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '前置：高亮第 6 项已播报').toBe('选项 5，6 之 30')
    type(el, '选项 2') // 过滤匹配：选项 2 + 选项 20~29 共 11 项，activeIndex 重置 0
    expect(live.textContent, '过滤重置后播报跟随新高亮项，不残留旧文案').toBe('选项 2，1 之 11')
  })

  it('virtual（portal=off）：异步 options 收缩夹取 activeIndex 后 live region 同步刷新（不残留旧项文案）', () => {
    const el = mount({ virtual: '', options: manyOptions(30) })
    const i = input(el)
    i.focus()
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    for (let k = 0; k < 25; k++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '前置：高亮第 26 项已播报').toBe('选项 25，26 之 30')
    el.setAttribute('options', manyOptions(3)) // 异步收缩 30 → 3，activeIndex 夹取到末项（index 2）
    expect(live.textContent, '收缩夹取后播报刷新，不残留旧文案').toBe('选项 2，3 之 3')
  })

  it('virtual（portal=off）：过滤清空列表后 live region 清空（防残留）', () => {
    const el = mount({ virtual: '', options: manyOptions(30) })
    const i = input(el)
    i.focus()
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开已播报首项').toBe('选项 0，1 之 30')
    type(el, '不存在的词')
    expect(el.shadowRoot!.querySelector('[role="option"]'), '前置：过滤后无选项行').toBeNull()
    expect(live.textContent, '空列表清空播报，不残留旧项文案').toBe('')
  })

  it('非虚拟开态切 loading：activedescendant 移除（防悬空 IDREF）；loading 结束恢复', () => {
    const el = mount({ options: manyOptions(30) })
    const i = input(el)
    i.focus()
    type(el, '')
    expect(i.getAttribute('aria-expanded'), '前置：面板已展开').toBe('true')
    expect(i.getAttribute('aria-activedescendant'), '前置：开态正常写 IDREF').toBe('opt-0')
    el.setAttribute('loading', '')
    expect(el.shadowRoot!.querySelector('[role="option"]'), '前置：loading 期选项行已清空').toBeNull()
    expect(i.getAttribute('aria-activedescendant'), 'loading 期 IDREF 移除（按数据长度写会指向不存在节点）').toBeNull()
    el.removeAttribute('loading')
    expect(i.getAttribute('aria-activedescendant'), 'loading 结束选项行恢复，IDREF 恢复').toBe('opt-0')
  })

  it('virtual：单建议回绕同拍 Esc 收起后，写回微任务不幽灵复活；重开同项正常播报（代次守卫）', async () => {
    const el = mount({ virtual: '', options: JSON.stringify([{ label: '苹果', value: 'apple' }]) })
    const i = input(el)
    i.focus()
    type(el, '')
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开即播报唯一项').toBe('苹果，1 之 1')
    // 仅 1 条按 ArrowDown：回绕同项 → 同文案 → 清空 + 重写微任务入队
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '同文案重写先清空').toBe('')
    // 同拍 Esc 收起：收起清空 live（既有）+ 作废在途微任务代次（新增）
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(i.getAttribute('aria-expanded'), '前置：Esc 已收起').toBe('false')
    await Promise.resolve()
    expect(live.textContent, '收起后微任务不得幽灵写回旧文案').toBe('')
    // 重开同项：live 为空 → 首播真实写入（防「同文案早退静默」回归）
    type(el, '')
    expect(live.textContent, '重开同项正常播报').toBe('苹果，1 之 1')
  })
})

describe('OASAutoComplete value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 返回当前值（初值 → 用户输入后为当前文本）', () => {
    const el = mount({ value: '苹' })
    expect(el.value).toBe('苹')
    type(el, '香蕉')
    expect(el.value).toBe('香蕉')
  })

  it('set value 写入受控属性并强制回写内部控件，不派发事件', () => {
    const el = mount({ value: '' })
    let fired = 0
    el.addEventListener('oas-input', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    el.value = '橙'
    expect(el.getAttribute('value')).toBe('橙')
    expect(input(el).value).toBe('橙')
    expect(el.value).toBe('橙')
    expect(fired).toBe(0)
  })

  it('set value 在属性同值（用户已输入其它文本）时仍强制回写内部控件', () => {
    const el = mount({ value: '苹' })
    type(el, '用户输入')
    expect(el.value).toBe('用户输入')
    el.value = '苹'
    expect(input(el).value).toBe('苹')
    expect(el.value).toBe('苹')
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = 'x'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

/** 可视视口桩：布局视口 800×700，可视带默认水平 [40, 800]、纵向 [120, 500] */
function stubVv() {
  const viewport = { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 }
  const saved = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  return {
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

describe('OASAutoComplete visualViewport offset（可视带推移）', () => {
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

  it('可视带 [40, 800] × [120, 500]：下方空间按带底 500 判定不提前翻转，水平从带左缘夹取', () => {
    const el = mount()
    input(el).getBoundingClientRect = () => rectOf(20, 200, 200, 36)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    type(el, 'a')
    // 锚点底 236 + 面板 150 + gap 8 = 394 ≤ 带底 500 → 保持 bottom-start（旧按 380 翻 top 到 42px 带外）
    expect(dd.getAttribute('data-placement')).toBe('bottom-start')
    expect(dd.style.top).toBe('244px')
    expect(dd.style.left, 'left 初值 20 < 带左缘 40 → 夹到 44').toBe('44px')
  })

  it('锚点贴可视带上方：纵向夹到 offsetTop + padding（124px）', () => {
    const el = mount()
    input(el).getBoundingClientRect = () => rectOf(100, 20, 200, 36)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    type(el, 'a')
    // top 初值 20+36+8 = 64 < 带顶 120 → 夹到 124（旧按 [0, 380] 保持 64 带外）
    expect(dd.style.top).toBe('124px')
    expect(dd.style.left).toBe('100px')
  })
})

// ---------------------------------------------------------------------------
// 祖先滚动 / 窗口缩放跟随（window scroll capture + resize）：
// portal 面板 fixed 定位不随 overflow 容器滚动，祖先容器滚动时须按输入框新 rect
// 重算否则脱锚（对齐 date-picker 同名先例；rAF 节流、关闭态零定位计算）。
// ---------------------------------------------------------------------------

describe('OASAutoComplete 视口跟随（window scroll capture + resize）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const flushRaf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /** mount + 输入框 rect 桩（anchor.top 可变：模拟祖先容器滚动后的视口坐标位移） */
  function mountWithAnchor(anchor: { top: number }): OASAutoComplete {
    const el = mount()
    input(el).getBoundingClientRect = () => rectOf(20, anchor.top, 200, 36)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    return el
  }

  it('展开态 window scroll → rAF 重定位按输入框新 rect（祖先滚动不脱锚）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    type(el, 'a')
    expect(dd.style.top).toBe('244px')
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '祖先滚动后按新 rect 重算（不脱锚 +70）').toBe('174px')
  })

  it('展开态 window resize 同样驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    type(el, 'a')
    expect(dd.style.top).toBe('244px')
    anchor.top = 160
    window.dispatchEvent(new Event('resize'))
    await flushRaf()
    expect(dd.style.top, '窗口缩放后按新 rect 重算').toBe('204px')
  })

  it('关闭态 window scroll 零重定位（无残留监听副作用）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    type(el, 'a')
    expect(dd.style.top).toBe('244px')
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(dd.classList.contains('open'), '已收起').toBe(false)
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '关闭态滚动不重定位（top 冻结在收起时值）').toBe('244px')
  })

  it('断连摘除跟随、重连恢复：重连后再展开，window scroll 仍驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    type(el, 'a')
    expect(dd.style.top).toBe('244px')
    // 断连：监听随 cleanup 摘除——断连期滚动不改 top
    el.remove()
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '断连期滚动不驱动（无幽灵监听）').toBe('244px')
    // 重连：绑定恢复（onReconnect 重挂）→ 再展开 → 滚动仍跟随
    document.body.appendChild(el)
    anchor.top = 130
    type(el, 'a')
    expect(dd.style.top, '重连后展开按当前 rect 重排').toBe('174px')
    anchor.top = 90
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '重连后滚动仍跟随（不脱锚）').toBe('134px')
  })
})

describe('size 别名等价（auto-complete）', () => {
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
