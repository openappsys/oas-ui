import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASCombobox } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'
const OPTIONS = JSON.stringify([
  { label: '苹果', value: 'apple' },
  { label: '香蕉', value: 'banana' },
  { label: '橙子', value: 'orange' },
])

function mount(attrs: Record<string, string> = {}): OASCombobox {
  const el = new OASCombobox()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.options) el.setAttribute('options', OPTIONS)
  // 遗留套件统一 portal="off"：默认 on 后面板搬进 body 级宿主 shadow，activedescendant
  // 跨 shadow 不写（悬空 IDREF）——键盘流语义断言需原位路径；portal 流由 portal 专属
  // 回归覆盖（对齐 select 单测先例）
  if (!attrs.portal) el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function input(el: OASCombobox): HTMLInputElement {
  return el.shadowRoot!.querySelector('input')!
}

function open(el: OASCombobox): void {
  input(el).dispatchEvent(new FocusEvent('focus'))
}

function optionRows(el: OASCombobox): HTMLElement[] {
  return [...panelRootOf(el).querySelectorAll<HTMLElement>('[role="option"]')]
}

/** 模拟输入：设置值并派发 input 事件 */
function type(el: OASCombobox, text: string): void {
  const i = input(el)
  i.value = text
  i.dispatchEvent(new Event('input', { bubbles: true }))
}

/** 面板查询根：portal 后面板在 body 级宿主 shadow；原位/关闭态在组件 shadow */

/** 面板查询根（多实例安全）：portal 后面板在 body 级宿主 shadow，按 owner 引用匹配 */
function panelRootOf(el: OASCombobox): ParentNode {
  // 原位：面板在组件 shadow
  if (el.shadowRoot!.querySelector('.dropdown')) return el.shadowRoot!
  // 自身 portal：面板在宿主 shadow；移动端形态：dropdown 挂进内嵌 bottom-sheet，
  // bottom-sheet portal 后再桥接进其宿主 light DOM——两类宿主都扫
  const sheet = el.shadowRoot!.querySelector('oas-bottom-sheet')
  for (const h of document.querySelectorAll<HTMLElement>('.oas-portal-combobox, .oas-portal-bottom-sheet')) {
    const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
    if (owner !== el && owner !== sheet) continue
    if (h.querySelector('.dropdown')) return h
    if (h.shadowRoot?.querySelector('.dropdown')) return h.shadowRoot!
  }
  return el.shadowRoot!
}
describe('OASCombobox', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染输入框即控件：role=combobox、aria-expanded=false、aria-controls、显示 placeholder', () => {
    const el = mount({ placeholder: '请选择' })
    const i = input(el)
    expect(i.getAttribute('role')).toBe('combobox')
    expect(i.getAttribute('aria-expanded')).toBe('false')
    expect(i.getAttribute('aria-controls')).toBe('combobox-list')
    expect(i.getAttribute('aria-autocomplete')).toBe('list')
    expect(i.placeholder).toBe('请选择')
    expect(el.shadowRoot!.querySelectorAll('[role="listbox"]').length).toBe(1)
  })

  it('value 匹配时输入框显示选项 label（而非 value）', () => {
    const el = mount({ value: 'banana' })
    expect(input(el).value).toBe('香蕉')
  })

  it('聚焦展开下拉，选项渲染为 role=option，aria-expanded 同步', () => {
    const el = mount()
    open(el)
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    expect(panelRootOf(el).querySelector('.dropdown')!.classList.contains('open')).toBe(true)
    expect(optionRows(el).length).toBe(3)
  })

  it('点击选项：value 置 option.value、输入框显示 label、关闭下拉、派发 oas-change', () => {
    const el = mount()
    open(el)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    optionRows(el)[1]!.click()
    expect(el.getAttribute('value')).toBe('banana')
    expect(input(el).value).toBe('香蕉')
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    expect(detail).toEqual({ value: 'banana' })
  })

  it('点击禁用选项不选中，且渲染 aria-disabled', () => {
    const el = mount({
      options: JSON.stringify([
        { label: '苹果', value: 'apple' },
        { label: '香蕉', value: 'banana', disabled: true },
      ]),
    })
    open(el)
    expect(panelRootOf(el).querySelectorAll('[aria-disabled="true"]').length).toBe(1)
    optionRows(el)[1]!.click()
    expect(el.getAttribute('value')).toBeNull()
  })

  it('输入实时过滤 label，派发 oas-input（detail 为过滤词）', () => {
    const el = mount()
    open(el)
    let detail: unknown
    el.addEventListener('oas-input', (e: Event) => (detail = (e as CustomEvent).detail))
    input(el).value = '香'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(optionRows(el).length).toBe(1)
    expect(optionRows(el)[0]!.textContent).toContain('香蕉')
    expect(detail).toEqual({ value: '香', source: 'search' })
  })

  it('filterable=false：输入不过滤，全部选项仍渲染', () => {
    const el = mount({ filterable: 'false' })
    open(el)
    input(el).value = '不存在的'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(optionRows(el).length).toBe(3)
  })

  it('过滤无匹配时显示 combobox.noMatch 空态（role=status）', () => {
    const el = mount()
    open(el)
    input(el).value = '不存在的'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    const status = panelRootOf(el).querySelector('[role="status"]')!
    expect(status.textContent).toContain('无匹配选项')
  })

  it('options 为空时显示 combobox.empty 空态（role=status）', () => {
    const el = mount({ options: '[]' })
    open(el)
    const status = panelRootOf(el).querySelector('[role="status"]')!
    expect(status.textContent).toContain('暂无选项')
  })

  it('回归：options 为空时输入也不切换为 noMatch（保持 empty 文案）', () => {
    const el = mount({ options: '[]' })
    open(el)
    input(el).value = '任意输入'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    const status = panelRootOf(el).querySelector('[role="status"]')!
    expect(status.textContent).toContain('暂无选项')
  })

  it('loading 时下拉显示 combobox.loading 加载占位', () => {
    const el = mount({ loading: '' })
    open(el)
    expect(panelRootOf(el).textContent).toContain('加载中…')
    expect(panelRootOf(el).querySelectorAll('[role="option"]').length).toBe(0)
  })

  it('键盘：↑↓ 移动高亮，aria-activedescendant 跟随，Enter 选中高亮项', () => {
    const el = mount()
    open(el)
    const i = input(el)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    const active = panelRootOf(el).querySelector('.option.active')!
    expect(active.textContent).toContain('橙子')
    expect(i.getAttribute('aria-activedescendant')).toBe(active.id)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('orange')
    expect(i.value).toBe('橙子')
  })

  it('键盘：Enter 落到禁用项时不选中（跳过）', () => {
    const el = mount({
      options: JSON.stringify([
        { label: '苹果', value: 'apple' },
        { label: '香蕉', value: 'banana', disabled: true },
        { label: '橙子', value: 'orange' },
      ]),
    })
    open(el)
    const i = input(el)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    // 高亮可以移动到禁用项，但 Enter 不选中
    expect(panelRootOf(el).querySelector('.option.active')!.textContent).toContain('香蕉')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBeNull()
  })

  it('键盘：Esc 关闭并回退为当前选中项 label（默认非破坏）', () => {
    const el = mount({ value: 'banana' })
    open(el)
    input(el).value = '乱输'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    expect(input(el).value).toBe('香蕉')
  })

  it('开态 Esc 消费（preventDefault + stopPropagation）：嵌 modal/popover 时一次 Esc 只关面板；关闭态零消费（不阻断外层浮层）', () => {
    const el = mount({ value: 'banana' })
    open(el)
    expect(el.hasAttribute('open'), '前置：面板已展开').toBe(true)
    // happy-dom 下 shadow 内 keydown 不冒泡出 shadow 边界（冒泡断言测不到），
    // 拦截断言用事件对象 spy（stopPropagation 是 modal document 层收不到 Esc 的机制本体）
    const openEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    const stopSpy = vi.spyOn(openEsc, 'stopPropagation')
    input(el).dispatchEvent(openEsc)
    expect(openEsc.defaultPrevented, '开态 Esc preventDefault（配合 overlay-stack 尊重 defaultPrevented）').toBe(true)
    expect(stopSpy, '开态 Esc stopPropagation（modal 的 Esc 层收不到 → 只关面板不双关）').toHaveBeenCalled()
    expect(el.hasAttribute('open'), '面板已收起').toBe(false)
    expect(input(el).value, '草稿回退语义保留').toBe('香蕉')

    // 关闭态：零消费（不 preventDefault、不 stopPropagation、不 revert）——Esc 正常冒泡，
    // 外层 modal/drawer 的 Esc 层照常收到（overlay-stack 早退尊重 defaultPrevented：
    // 关闭态 preventDefault 会把「外层 modal 关不掉」拦成真缺陷）。草稿回退仍由 blur
    // 链路兜底（handleBlur → revert，PRD 契约「失焦未选中时回退」）。
    // 草稿用直接写 value 构造（不派发 input 事件）：「输入视为展开交互」会把面板重新
    // 展开，Esc 就走了开态分支；关闭态有草稿的真实形态是「展开打字 → 外点收起」后
    // 程序化残留或宿主写值，此处模拟同一 DOM 形态。
    input(el).value = '乱输'
    const closedEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    const closedStopSpy = vi.spyOn(closedEsc, 'stopPropagation')
    input(el).dispatchEvent(closedEsc)
    expect(closedEsc.defaultPrevented, '关闭态 Esc 零消费（不阻断外层浮层关闭）').toBe(false)
    expect(closedStopSpy, '关闭态 Esc 不拦截冒泡').not.toHaveBeenCalled()
    expect(el.hasAttribute('open')).toBe(false)
    expect(input(el).value, '关闭态 Esc 不 revert（草稿保留，交由 blur 链路兜底）').toBe('乱输')
  })

  it('键盘：打开态 Tab 先收面板且不拦截 Tab（原生顺序导航接管，焦点不掉 body 回归）', () => {
    const el = mount({ value: 'apple' })
    open(el)
    expect(el.hasAttribute('open')).toBe(true)
    input(el).value = '乱输'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    input(el).dispatchEvent(ev)
    // 不 preventDefault：浏览器原生顺序导航继续（happy-dom 不实现 Tab 默认迁移，
    // 「焦点落点非 body」由 qa-regression 真实浏览器断言；此处断言机制两要素）
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(el.hasAttribute('open'), '面板先于焦点迁移收起（目标计算时面板区已不可见）').toBe(false)
  })

  it('键盘：Shift+Tab（打开态）同样收面板且不拦截（反向导航交还原生）', () => {
    const el = mount()
    open(el)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
    input(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('键盘：IME 组合期 Tab 交还输入法（不收面板；此前假守卫回归）', () => {
    const el = mount({ value: 'apple' })
    open(el)
    expect(el.hasAttribute('open')).toBe(true)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, isComposing: true })
    input(el).dispatchEvent(ev)
    expect(ev.defaultPrevented, '组合期 Tab 不拦截').toBe(false)
    expect(el.hasAttribute('open'), 'IME 组合期不收面板（Tab 交还输入法）').toBe(true)
  })

  // Safari/WebKit 键盘可达兜底：面板打开后焦点仍在 body（点击 trigger 是 input 时
  // Safari 会聚焦，但宿主编程开面板/焦点被移走后同样会出现「面板开 + 焦点在 body」形态）
  // ——input keydown 通道收不到，Tab 后面板悬空不收。document 级 keydown capture 补听：
  // target 在组件外的 Tab → 收面板、放行原生导航（草稿回退仍走 blur→revert 既有链路）。
  it('Safari 兜底：面板开着且焦点在 body → document 层 Tab 收面板（不拦截导航）', () => {
    const el = mount({ value: 'apple' })
    open(el)
    expect(el.hasAttribute('open')).toBe(true)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '不 preventDefault，原生顺序导航照常').toBe(false)
    expect(el.hasAttribute('open'), '面板收起，不悬空').toBe(false)
  })

  it('Safari 兜底：IME 组合期 document 层 Tab 不收面板（与 input 通道同口径）', () => {
    const el = mount({ value: 'apple' })
    open(el)
    input(el).dispatchEvent(new Event('compositionstart', { bubbles: true }))
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(el.hasAttribute('open'), '组合期交还输入法，面板保持').toBe(true)
  })

  it('Safari 兜底：面板已关 → document 层监听已摘除，body Tab 不再触发 oas-open-change', () => {
    const el = mount({ value: 'apple' })
    open(el)
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    let openEvents = 0
    el.addEventListener('oas-open-change', () => openEvents++)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(openEvents).toBe(0)
  })

  it('键盘：IME 组合期（compositionstart 后）Enter 不选中、Arrow 不移动（组合期整段守卫）', () => {
    const el = mount()
    open(el)
    const i = input(el)
    i.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    // 组合期 Enter：确认候选词，不误选高亮项、不收面板（此前无守卫会误选中）
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('value'), '组合期 Enter 不选中').toBeNull()
    expect(el.hasAttribute('open'), '组合期 Enter 不收面板').toBe(true)
    // 组合期 ArrowDown：输入法候选光标移动，不高亮列表项（首行高亮保持不动）
    expect(panelRootOf(el).querySelector('.option.active')!.textContent).toContain('苹果')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(panelRootOf(el).querySelector('.option.active')!.textContent, '组合期 Arrow 不移动高亮').toContain('苹果')
  })

  it('键盘：IME 组合期（isComposing 事件属性）Arrow/Enter 不选中，compositionend 后恢复', () => {
    const el = mount()
    open(el)
    const i = input(el)
    // 正常态先移一步：高亮第 2 项（香蕉）
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(panelRootOf(el).querySelector('.option.active')!.textContent).toContain('香蕉')
    // isComposing 路径（compositionstart 未派发、仅事件属性）：同样被整段守卫拦截
    i.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, isComposing: true }),
    )
    expect(panelRootOf(el).querySelector('.option.active')!.textContent, 'isComposing Arrow 不移动').toContain('香蕉')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }))
    expect(el.getAttribute('value'), 'isComposing Enter 不选中').toBeNull()
    // compositionend：组合结束补跑一次输入链路（用最终组合串过滤 + 高亮回第 0 项，
    // 与普通输入「每次输入重置高亮」同口径）→ Enter 恢复正常语义选中当前高亮项
    i.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(
      panelRootOf(el).querySelector('.option.active')!.textContent,
      'compositionend 补跑后高亮回第 0 项（输入重置口径）',
    ).toContain('苹果')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('value')).toBe('apple')
  })

  it('输入：IME 组合期 input 不进过滤不派发，compositionend 后用最终串补跑一次', () => {
    // 对齐 auto-complete 组合守卫：组合期 input 是拼音中间态——不进 query（列表保持组合前
    // 状态）、不派发 oas-input(source:search)；compositionend 后统一用最终组合串补跑一次
    // 完整链路（query 更新 + 过滤 + 一次派发）。
    const el = mount()
    open(el)
    const i = input(el)
    const inputs: unknown[] = []
    el.addEventListener('oas-input', (e) => inputs.push((e as CustomEvent).detail))
    i.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    // 组合期拼音中间态
    i.value = 'p'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    i.value = 'ping'
    i.dispatchEvent(new Event('input', { bubbles: true }))
    expect(inputs, '组合期不派发 oas-input(source:search)').toEqual([])
    expect(optionRows(el).length, '组合期不过滤（列表保持全量）').toBe(3)
    // compositionend：输入法上屏最终串，补跑一次过滤与派发
    i.value = '苹果'
    i.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(inputs, 'compositionend 补发一次（detail 为最终组合串）').toEqual([{ value: '苹果', source: 'search' }])
    expect(optionRows(el).length, '过滤用最终串').toBe(1)
    expect(optionRows(el)[0]!.textContent).toContain('苹果')
  })

  it('键盘：关闭态 Tab 不派发 oas-open-change（无面板可收，幂等放行）', () => {
    const el = mount()
    let opened = 0
    el.addEventListener('oas-open-change', () => opened++)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    input(el).dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    expect(opened, '关闭态 Tab 不产生开合事件').toBe(0)
  })

  it('失焦未选中时回退为当前选中项 label 并关闭', () => {
    const el = mount({ value: 'apple' })
    open(el)
    input(el).value = '乱输'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(input(el).value).toBe('苹果')
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('失焦未选中且无值时回退为空', () => {
    const el = mount()
    open(el)
    input(el).value = '乱输'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(input(el).value).toBe('')
  })

  it('disabled：不可输入、聚焦不展开', () => {
    const el = mount({ disabled: '', value: 'apple' })
    expect(input(el).disabled).toBe(true)
    input(el).dispatchEvent(new FocusEvent('focus'))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('clearable：有值时显示清空按钮，点击清空并派发 oas-clear / oas-change', () => {
    const el = mount({ clearable: '', value: 'apple' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(false)
    let clearDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-clear', (e: Event) => (clearDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    clearBtn.click()
    expect(el.getAttribute('value')).toBeNull()
    expect(input(el).value).toBe('')
    expect(clearDetail).toEqual({ value: 'apple' })
    expect(changeDetail).toEqual({ value: '' })
    expect(clearBtn.hidden).toBe(true)
  })

  it('clearable：无值 / 禁用时不显示清空按钮', () => {
    const el = mount({ clearable: '' })
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.hidden).toBe(true)
    const el2 = mount({ clearable: '', disabled: '', value: 'apple' })
    expect(el2.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.hidden).toBe(true)
  })

  it('受控：外部改 value 属性即时回填 label（增量更新，不重建 shadow DOM）', () => {
    const el = mount()
    const i = input(el)
    el.setAttribute('value', 'orange')
    expect(input(el)).toBe(i)
    expect(i.value).toBe('橙子')
  })

  it('点击组件外部关闭并回退', () => {
    const el = mount({ value: 'banana' })
    open(el)
    input(el).value = '乱输'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    expect(input(el).value).toBe('香蕉')
  })

  it('重新打开下拉时下拉仍渲染选项（open/close 可往返）', () => {
    const el = mount()
    open(el)
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    open(el)
    expect(optionRows(el).length).toBe(3)
  })
})

describe('OASCombobox 能力补齐：group / size / status / filter / open / virtual / readonly', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const GROUPED = JSON.stringify([
    { group: '温带水果', label: '苹果', value: 'apple' },
    { group: '温带水果', label: '梨', value: 'pear' },
    { group: '热带水果', label: '香蕉', value: 'banana' },
  ])

  // ---- group 分组 ----

  it('group：组标题渲染（不可选）、组内选项缩进类，键盘导航跨组连续', () => {
    const el = mount({ options: GROUPED })
    open(el)
    const groups = [...panelRootOf(el).querySelectorAll<HTMLElement>('.option-group')]
    expect(groups.map((g) => g.textContent)).toEqual(['温带水果', '热带水果'])
    expect(groups.every((g) => g.getAttribute('role') !== 'option')).toBe(true)
    const list = optionRows(el)
    expect(list.length).toBe(3)
    expect(list.every((r) => r.classList.contains('grouped'))).toBe(true)
    // ↓ 两次到第三项（组标题不占导航位）
    const i = input(el)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(i.getAttribute('aria-activedescendant')).toBe('combobox-option-2')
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

  // ---- el.filter 自定义过滤函数（JS property 通道） ----

  it('el.filter：自定义过滤函数接管本地过滤，置 null 恢复默认', () => {
    const el = mount()
    open(el)
    // 自定义：按 value 前缀过滤（而非 label 子串）
    el.filter = (option, query) => option.value.startsWith(query)
    input(el).value = 'ba'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(optionRows(el).length).toBe(1)
    expect(optionRows(el)[0]!.textContent).toContain('香蕉')
    // 置 null 恢复默认 label 子串过滤
    el.filter = null
    input(el).value = 'ba'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(optionRows(el).length).toBe(0) // label 无「ba」子串 → 无匹配
    expect(panelRootOf(el).querySelector('[role="status"]')!.textContent).toContain('无匹配选项')
  })

  it('el.filter：filterable="false" 时忽略自定义过滤（不做本地过滤）', () => {
    const el = mount({ filterable: 'false' })
    el.filter = (option, query) => option.value.startsWith(query)
    open(el)
    input(el).value = 'ba'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(optionRows(el).length).toBe(3)
  })

  // ---- 受控 open + oas-open-change ----

  it('受控 open：宿主 setAttribute/removeAttribute 驱动展开收起', () => {
    const el = mount()
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    el.setAttribute('open', '')
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    expect(panelRootOf(el).querySelector('.dropdown')!.classList.contains('open')).toBe(true)
    expect(optionRows(el).length).toBe(3)
    el.removeAttribute('open')
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('oas-open-change：内部交互开合派发、宿主写属性静默（首帧挂载不派发）', () => {
    const el = mount()
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    // 聚焦展开 → true
    open(el)
    expect(events).toEqual([true])
    expect(el.hasAttribute('open')).toBe(true)
    // 选中关闭 → false（属性同步移除）
    optionRows(el)[1]!.click()
    expect(events).toEqual([true, false])
    expect(el.hasAttribute('open')).toBe(false)
    // Esc / 失焦同样派发
    open(el)
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(events).toEqual([true, false, true, false])
  })

  it('受控回声抑制：宿主写/删 open 静默（不派发 oas-open-change），面板态照常切换', () => {
    const el = mount()
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    // 宿主写 open：面板展开、aria 同步，但不回派事件（状态已由宿主掌握）
    el.setAttribute('open', '')
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    expect(panelRootOf(el).querySelector('.dropdown')!.classList.contains('open')).toBe(true)
    expect(optionRows(el).length).toBe(3)
    // 宿主删 open：收起，同样静默
    el.removeAttribute('open')
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    expect(events).toEqual([])
    // 内部交互照常派发：聚焦展开 → true，选中关闭 → false
    open(el)
    expect(events).toEqual([true])
    optionRows(el)[1]!.click()
    expect(events).toEqual([true, false])
    // 宿主写入后紧随内部关闭：抑制标志不得残留（Esc 仍派发 false）
    el.setAttribute('open', '')
    expect(events).toEqual([true, false])
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(events).toEqual([true, false, false])
  })

  // ---- readonly ----

  it('readonly：输入只读、聚焦不展开、键盘不展开不选中', () => {
    const el = mount({ readonly: '', value: 'apple' })
    const i = input(el)
    expect(i.readOnly).toBe(true)
    expect(i.value).toBe('苹果')
    i.dispatchEvent(new FocusEvent('focus'))
    expect(i.getAttribute('aria-expanded')).toBe('false')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('apple')
    expect(i.getAttribute('aria-expanded')).toBe('false')
  })

  it('readonly 下显式设置 open 属性不展开（只读优先）', () => {
    const el = mount({ readonly: '' })
    el.setAttribute('open', '')
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
  })
})

describe('OASCombobox 虚拟滚动（virtual）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function manyOptions(n: number): string {
    return JSON.stringify(Array.from({ length: n }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })))
  }

  function vlistOf(el: OASCombobox): HTMLElement {
    // 多实例安全：own shadow 落空时按 owner 反向引用匹配本实例的 portal 宿主（类名会撞）
    const own = el.shadowRoot!.querySelector<HTMLElement>('oas-virtual-list')
    if (own) return own
    const hosts = document.querySelectorAll('.oas-portal-combobox')
    for (const h of hosts) {
      const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
      if (owner === el) {
        const v = h.shadowRoot!.querySelector<HTMLElement>('oas-virtual-list')
        if (v) return v
      }
    }
    return own!
  }

  function virtualRows(el: OASCombobox): HTMLElement[] {
    return [...vlistOf(el).shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')]
  }

  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  it('virtual：vlist 视口可 Tab 聚焦（滚动区键盘可达契约；update 后仍保持）', async () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    open(el)
    await flushRaf()
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(vp.hasAttribute('tabindex')).toBe(true)
    // items 更新触发 vlist update 后视口 tabindex 保持（滚动区键盘可达不被冲掉）
    el.options = JSON.parse(manyOptions(120))
    await flushRaf()
    expect(vp.hasAttribute('tabindex')).toBe(true)
  })

  it('virtual：仅渲染可见窗口 + buffer，非 virtual 全量渲染', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    open(el)
    expect(vlistOf(el).hidden).toBe(false)
    expect(panelRootOf(el).querySelector<HTMLElement>('.listbox')!.hidden).toBe(true)
    const rows = virtualRows(el)
    // 视口 240 / item-height 36 ≈ 7 项 + buffer 4 → 11
    expect(rows.length).toBe(11)
    expect(rows[0]!.getAttribute('data-index')).toBe('0')
    const el2 = mount({ options: manyOptions(100) })
    open(el2)
    expect(vlistOf(el2).hidden).toBe(true)
    expect(panelRootOf(el2).querySelectorAll('[role="option"]').length).toBe(100)
  })

  it('virtual（portal=off 原位）：键盘导航窗口跟随；行恒在 vlist 内层 shadow，activedescendant 不写（跨 shadow 悬空 IDREF）', async () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    open(el)
    const i = input(el)
    for (let k = 0; k < 25; k++) {
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    }
    // 虚拟承载态行渲染在嵌套 vlist 的内层 shadow，与 portal 无关——输入框写跨 shadow
    // aria-activedescendant 不被 AT 解析（悬空 IDREF），一律不写（播报走 live region）
    expect(i.getAttribute('aria-activedescendant'), '虚拟承载不写跨 vlist 内层 shadow 的悬空 IDREF').toBeNull()
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(vp.scrollTop).toBe(696)
    // happy-dom 不自动触发 scroll：手动派发后窗口重算，高亮项在窗口内
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const activeRow = virtualRows(el).find((r) => r.classList.contains('active'))
    expect(activeRow?.getAttribute('data-index')).toBe('25')
    // 高亮行在窗口内后，方向键 Enter 正常写回 value（虚拟模式键盘流不回归）
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('v25')
    expect(input(el).value).toBe('选项 25')
  })

  it('virtual + portal=on：同样不写悬空 IDREF，展开与键盘导航均经 live region 播报（常驻组件自身 shadow）', () => {
    const el = mount({ portal: 'on', virtual: '', options: manyOptions(100) })
    open(el)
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

  it('virtual：点击窗口内行选中并写回 value + oas-change', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    open(el)
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    const row8 = virtualRows(el).find((r) => r.getAttribute('data-index') === '8')!
    row8.click()
    expect(el.getAttribute('value')).toBe('v8')
    expect(detail).toEqual({ value: 'v8' })
    expect(input(el).value).toBe('选项 8')
  })

  it('virtual：过滤后虚拟列表跟随过滤子集', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    open(el)
    input(el).value = '选项 5'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    const rows = virtualRows(el)
    // 匹配：选项 5 + 选项 50~59，共 11 项
    expect(rows.length).toBe(11)
    expect(rows.every((r) => r.textContent!.includes('选项 5'))).toBe(true)
  })

  it('virtual + 分组：带 group 的选项回退全量渲染（组标题保留）', () => {
    const grouped = JSON.stringify(
      Array.from({ length: 20 }, (_, i) => ({
        group: i < 10 ? 'A 组' : 'B 组',
        label: `选项 ${i}`,
        value: `v${i}`,
      })),
    )
    const el = mount({ virtual: '', options: grouped })
    open(el)
    expect(vlistOf(el).hidden).toBe(true)
    expect(panelRootOf(el).querySelectorAll('[role="option"]').length).toBe(20)
    expect(panelRootOf(el).querySelectorAll('.option-group').length).toBe(2)
  })

  it('virtual：受控 value 预选展开时窗口滚到选中项', async () => {
    const el = mount({ virtual: '', options: manyOptions(100), value: 'v40' })
    open(el)
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const rows = virtualRows(el)
    const sel = rows.find((r) => r.getAttribute('aria-selected') === 'true')
    expect(sel?.getAttribute('data-index')).toBe('40')
  })

  // ===== 虚拟模式活动项跨 shadow 的读屏通道（焦点必须留在输入框，走 live region） =====

  it('virtual：键盘移动活动项写入 shadow 内 live region（role=status + 选项文本 + N 之 M）', () => {
    const el = mount({ virtual: '', options: manyOptions(100) })
    const i = input(el)
    i.focus() // 真实焦点在输入框（combobox 聚焦即展开）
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
    open(el)
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')
    expect(live?.textContent ?? '').toBe('')
  })

  it('virtual：展开播报当前高亮项；同文案重复（回绕到同一项）先清空再下一拍写入——AT 能感知到「变化」', async () => {
    const el = mount({ virtual: '', options: manyOptions(1) })
    const i = input(el)
    i.focus()
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '：展开即播报当前高亮项').toBe('选项 0，1 之 1')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '同步清空制造内容变化').toBe('')
    await Promise.resolve()
    expect(live.textContent, '下一拍写回（同文案也播报）').toBe('选项 0，1 之 1')
  })

  it('virtual + loading：异步选项晚于展开到达时补播报一次（每展开周期只播一次，复审 Minor 2）', () => {
    const el = mount({ virtual: '', loading: '', options: '[]' })
    const i = input(el)
    i.focus() // 聚焦即展开：loading 占位，vlist 隐藏，无活动项可播报
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, 'loading 占位期不播报').toBe('')
    // 宿主数据到达：移除 loading + 喂入选项
    el.removeAttribute('loading')
    el.setAttribute(
      'options',
      JSON.stringify([
        { label: '选项 0', value: 'v0' },
        { label: '选项 1', value: 'v1' },
      ]),
    )
    expect(live.textContent, '数据到达补播报首项').toBe('选项 0，1 之 2')
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '移动播报不受已播报标记影响').toBe('选项 1，2 之 2')
  })
})

describe('OASCombobox 读屏通道回归（展开播报时序 / 播报刷新 / loading IDREF 门控）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function manyOptions(n: number): string {
    return JSON.stringify(Array.from({ length: n }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })))
  }

  it('非 virtual + portal=on（默认形态）：展开即播报当前高亮项（portal 会话先行）；后续无关属性 update 不重复补播', () => {
    const el = mount({ portal: 'on', options: manyOptions(100) })
    open(el)
    const i = input(el)
    expect(i.getAttribute('aria-expanded'), '前置：面板已展开').toBe('true')
    expect((el as unknown as { portalSession?: unknown }).portalSession, '前置：portal 会话已建立').toBeInstanceOf(
      Object,
    )
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '展开即播报当前高亮项（不滞留到后续 update 才突兀补播）').toBe('选项 0，1 之 100')
    // 无关属性 update（placeholder 变化）不重复补播（本展开周期已播报）
    el.setAttribute('placeholder', '换一个提示')
    expect(live.textContent, '无关 update 后播报保持稳定').toBe('选项 0，1 之 100')
  })

  it('非 virtual + portal=off：展开不写 live region（activedescendant 同树通道，维持现状）', () => {
    const el = mount({ options: manyOptions(30) })
    open(el)
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent ?? '', '原位非虚拟走 activedescendant，live region 保持空').toBe('')
    expect(input(el).getAttribute('aria-activedescendant')).toBe('combobox-option-0')
  })

  it('virtual（portal=off）：开态过滤重置高亮后 live region 同步刷新（不残留旧项文案）', () => {
    const el = mount({ virtual: '', options: manyOptions(30) })
    const i = input(el)
    i.focus()
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    for (let k = 0; k < 5; k++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '前置：高亮第 6 项已播报').toBe('选项 5，6 之 30')
    type(el, '选项 2') // 过滤匹配：选项 2 + 选项 20~29 共 11 项，activeIndex 重置 0
    expect(live.textContent, '过滤重置后播报跟随新高亮项，不残留旧文案').toBe('选项 2，1 之 11')
  })

  it('virtual（portal=off）：异步 options 收缩夹取 activeIndex 后 live region 同步刷新（不残留旧项文案）', () => {
    const el = mount({ virtual: '', options: manyOptions(30) })
    const i = input(el)
    i.focus()
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    for (let k = 0; k < 25; k++) i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '前置：高亮第 26 项已播报').toBe('选项 25，26 之 30')
    el.setAttribute('options', manyOptions(3)) // 异步收缩 30 → 3，activeIndex 回 0
    expect(live.textContent, '收缩夹取后播报刷新，不残留旧文案').toBe('选项 0，1 之 3')
  })

  it('virtual（portal=off）：过滤清空列表后 live region 清空（防残留）', () => {
    const el = mount({ virtual: '', options: manyOptions(30) })
    const i = input(el)
    i.focus()
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开已播报首项').toBe('选项 0，1 之 30')
    type(el, '不存在的词')
    expect(panelRootOf(el).querySelector('[role="option"]'), '前置：过滤后无选项行').toBeNull()
    expect(live.textContent, '空列表清空播报，不残留旧项文案').toBe('')
  })

  it('非虚拟开态切 loading：activedescendant 移除（防悬空 IDREF）；loading 结束恢复；空态同理不写', () => {
    const el = mount({ options: manyOptions(30) })
    open(el)
    const i = input(el)
    expect(i.getAttribute('aria-activedescendant'), '前置：开态正常写 IDREF').toBe('combobox-option-0')
    el.setAttribute('loading', '')
    expect(panelRootOf(el).querySelector('[role="option"]'), '前置：loading 期选项行已清空').toBeNull()
    expect(i.getAttribute('aria-activedescendant'), 'loading 期 IDREF 移除（按数据长度写会指向不存在节点）').toBeNull()
    el.removeAttribute('loading')
    expect(i.getAttribute('aria-activedescendant'), 'loading 结束选项行恢复，IDREF 恢复').toBe('combobox-option-0')
    type(el, '不存在的词')
    expect(panelRootOf(el).querySelector('[role="option"]'), '前置：空态无选项行').toBeNull()
    expect(i.getAttribute('aria-activedescendant'), '空态同样不写 IDREF').toBeNull()
  })

  it('virtual：单选项回绕同拍 Esc 收起后，写回微任务不幽灵复活；重开同项正常播报（代次守卫）', async () => {
    const el = mount({ virtual: '', options: JSON.stringify([{ label: '苹果', value: 'apple' }]) })
    open(el)
    const live = el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')!
    expect(live.textContent, '前置：展开即播报唯一项').toBe('苹果，1 之 1')
    // 仅 1 项按 ArrowDown：回绕同项 → 同文案 → 清空 + 重写微任务入队
    const i = input(el)
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '同文案重写先清空').toBe('')
    // 同拍 Esc 收起：收起清空 live（新增，对齐 tree-select/auto-complete 收尾）+ 作废代次
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open'), '前置：Esc 已收起').toBe(false)
    await Promise.resolve()
    expect(live.textContent, '收起后微任务不得幽灵写回旧文案').toBe('')
    // 重开同项：live 为空 → 首播真实写入（防「同文案早退静默」回归）
    open(el)
    expect(live.textContent, '重开同项正常播报').toBe('苹果，1 之 1')
  })

  it('同拍回绕清空 + options 清空：在途写回微任务被作废，恢复选项后正常播报', async () => {
    // 复核 I-4：单选项回绕同项 → 同文案重写先清空 + 写回微任务在途；同拍 options=[] 时
    // syncOpenAnnouncement 见「live 已空 + next 空」早退未作废微任务 → 幽灵写回旧文案，
    // 恢复选项后同文案早退静默。契约：清空选项后 live 保持空，恢复选项后播报恢复。
    const single = JSON.stringify([{ label: '苹果', value: 'apple' }])
    const el = mount({ virtual: '', options: single })
    open(el)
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
})

describe('OASCombobox 移动端底部抽屉（bottom-sheet 接入）', () => {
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

  function sheet(el: OASCombobox): HTMLElement {
    return el.shadowRoot!.querySelector('oas-bottom-sheet')!
  }

  function dropdown(el: OASCombobox): HTMLElement {
    return panelRootOf(el).querySelector<HTMLElement>('.dropdown')!
  }

  it('模板恒包 oas-bottom-sheet（SSR/客户端结构一致），PC 默认 passive 透传', () => {
    const el = mount()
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
    open(el) // 聚焦 → setAttribute('open') → update
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(true)
    // 移动形态跳过 fixed 锚定（不写内联 top/left，由 bottom-sheet 容器承载）
    expect(dropdown(el).style.top).toBe('')
    expect(dropdown(el).style.left).toBe('')
    // oas-close（下滑/backdrop/Esc 由 bottom-sheet 派发）→ 组件同步收起
    sheet(el).dispatchEvent(new Event('oas-close'))
    expect(input(el).getAttribute('aria-expanded')).toBe('false')
    expect(el.hasAttribute('open')).toBe(false)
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
    open(el)
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(false)
    // PC 形态写内联坐标（fixed 锚定）
    expect(dropdown(el).style.top).toMatch(/^\d+px$/)
  })

  it('移动形态选项行触控目标抬升：.option min-height 对齐 --oas-touch-target-min', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // 移动形态（抽屉内）：选项行最小高度抬到触摸目标 token（theme 默认 44px）
    expect(css).toContain(':host([data-mobile-sheet]) .option')
    expect(css).toContain('min-height: var(--oas-touch-target-min, 44px)')
    // PC 基础规则不携带该抬升（仅存在于 data-mobile-sheet 块内）
    const pcCss = css.split(':host([data-mobile-sheet])')[0]!
    expect(pcCss).not.toContain('min-height: var(--oas-touch-target-min, 44px)')
  })
})

describe('OASCombobox form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** happy-dom 不支持 attachInternals → 替身注入验证 plumbing；真实原生关联走浏览器 e2e */
  const fakeInternals = (el: OASCombobox) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  it('静态声明 formAssociated = true；required 进入 observedAttributes；无 ElementInternals 环境降级', () => {
    expect((OASCombobox as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    expect(OASCombobox.observedAttributes).toEqual(expect.arrayContaining(['required']))
    const el = mount({})
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('选中提交：点击选项后提交选中值', () => {
    const el = mount({ name: 'fruit' })
    const fake = fakeInternals(el)
    open(el)
    optionRows(el)[1]!.click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith('banana')
  })

  it('未选中但有输入文本：提交输入文本（与原生 datalist 语义对齐）', () => {
    const el = mount({ name: 'fruit' })
    const fake = fakeInternals(el)
    open(el)
    input(el).value = '自定义项'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(fake.setFormValue).toHaveBeenLastCalledWith('自定义项')
  })

  it('草稿失焦丢弃（非破坏回退）→ 表单值同步退场回 null', () => {
    const el = mount({ name: 'fruit' })
    const fake = fakeInternals(el)
    open(el)
    input(el).value = '自定义项'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(fake.setFormValue).toHaveBeenLastCalledWith('自定义项')
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('有选中项时输入草稿不影响提交值（选中值优先）', () => {
    const el = mount({ value: 'banana', name: 'fruit' })
    const fake = fakeInternals(el)
    open(el)
    input(el).value = '乱输'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(fake.setFormValue).toHaveBeenLastCalledWith('banana')
  })

  it('双空提交 null（无选中且无输入，FormData 不含此项）', () => {
    const el = mount({ name: 'fruit' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 触发 update → 同步 FormData
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('清空按钮同步 null', () => {
    const el = mount({ clearable: '', value: 'apple', name: 'fruit' })
    const fake = fakeInternals(el)
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('受控 value 写入同步表单值', () => {
    const el = mount({ name: 'fruit' })
    const fake = fakeInternals(el)
    el.setAttribute('value', 'orange')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('orange')
  })

  it('formResetCallback：用户选过后恢复初始基线（空），不派发事件，reset 后可继续选择', () => {
    const el = mount({ name: 'fruit' })
    const fake = fakeInternals(el)
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    open(el)
    optionRows(el)[0]!.click()
    expect(el.getAttribute('value')).toBe('apple')
    el.formResetCallback()
    expect(el.hasAttribute('value')).toBe(false)
    expect(input(el).value).toBe('')
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    // 计数 = 1 全部来自上面的用户点击；reset 本身不再派发（与原生 reset 一致）
    expect(changes, 'reset 不派发 oas-change').toBe(1)
    // reset 已清脏：行为可重复（再选 → 再 reset 回空基线）
    open(el)
    optionRows(el)[2]!.click()
    expect(el.getAttribute('value')).toBe('orange')
    el.formResetCallback()
    expect(el.hasAttribute('value')).toBe(false)
  })

  it('受控写入刷新基线：reset 恢复受控写入后的值，不是挂载初值', () => {
    const el = mount({ name: 'fruit' })
    el.setAttribute('value', 'apple') // 受控写入建立新基线
    open(el)
    optionRows(el)[1]!.click() // 用户选 banana（置脏）
    expect(el.getAttribute('value')).toBe('banana')
    el.formResetCallback()
    expect(el.getAttribute('value')).toBe('apple')
    expect(input(el).value).toBe('苹果')
  })

  it('required：无选中且无输入 → valueMissing（message 非空），选中后恢复合法', () => {
    const el = mount({ required: '', name: 'fruit' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 触发 update → 校验链同步
    // flag 为 true 时 message 按 Chromium 契约必须非空（基类 setValidity 会显式补 anchor 实参，只查前两个参数）
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    open(el)
    optionRows(el)[0]!.click()
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('required：输入文本兜底也算有值（datalist 语义），草稿丢弃后重回 valueMissing', () => {
    const el = mount({ required: '', name: 'fruit' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small')
    open(el)
    input(el).value = '自定义'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
    input(el).dispatchEvent(new FocusEvent('blur'))
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(input(el).disabled).toBe(true)
    el.formDisabledCallback(false)
    expect(input(el).disabled).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦 shadow 内 input；点击 input 本身不重复聚焦', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    input(el).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).not.toHaveBeenCalled()
  })

  it('focus() 转到 shadow 内 input', () => {
    const el = mount({})
    const spy = vi.spyOn(input(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('OASCombobox autocomplete 透传', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('默认 autocomplete="off"（combobox 自绘下拉，浏览器自动补全关闭）', () => {
    const el = mount()
    expect(input(el).getAttribute('autocomplete')).toBe('off')
  })

  it('autocomplete="name" 覆盖透传内层 input', () => {
    const el = mount({ autocomplete: 'name' })
    expect(input(el).getAttribute('autocomplete')).toBe('name')
  })

  it('运行时移除：回落 off（宿主属性缺省即默认关闭）', () => {
    const el = mount({ autocomplete: 'name' })
    el.removeAttribute('autocomplete')
    expect(input(el).getAttribute('autocomplete')).toBe('off')
  })
})

describe('OASCombobox value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 返回当前值（选中值优先；无选中时键入草稿兜底，等价 getFormValue 语义）', () => {
    const el = mount()
    expect(el.value).toBe('')
    type(el, '苹')
    expect(el.value).toBe('苹')
    el.setAttribute('value', 'banana')
    expect(el.value).toBe('banana')
  })

  it('set value 写入受控属性并回显选项 label（label/值分离），不派发事件', () => {
    const el = mount({ value: '' })
    let fired = 0
    el.addEventListener('oas-input', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    el.value = 'banana'
    expect(el.getAttribute('value')).toBe('banana')
    expect(input(el).value).toBe('香蕉')
    expect(el.value).toBe('banana')
    expect(fired).toBe(0)
  })

  it('set value 在属性同值（用户有未提交草稿）时仍强制回写显示', () => {
    const el = mount({ value: 'banana' })
    type(el, '橙子')
    expect(input(el).value).toBe('橙子')
    el.value = 'banana'
    expect(input(el).value).toBe('香蕉')
    expect(el.value).toBe('banana')
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = 'apple'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })

  it('多选 value property 接受 JSON 字符串：解析为数组、chip 数与文本正确、不双重编码', () => {
    const el = mount({ multiple: '', value: '[]' })
    el.value = '["apple","banana"]'
    expect(el.getAttribute('value')).toBe('["apple","banana"]')
    expect(el.value).toEqual(['apple', 'banana'])
    const chips = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.chip .chip-label')].map((n) => n.textContent ?? '')
    expect(chips).toEqual(['苹果', '香蕉'])
  })

  it('多选 value property 非法 JSON：按单值处理、不抛、不双重编码', () => {
    const el = mount({ multiple: '', value: '[]' })
    expect(() => {
      el.value = '{bad-value'
    }).not.toThrow()
    expect(el.getAttribute('value')).toBe('["{bad-value"]')
    expect(el.value).toEqual(['{bad-value'])
  })

  it('单选 value property 语义不变：字符串即值', () => {
    const el = mount({ value: '' })
    el.value = 'banana'
    expect(el.getAttribute('value')).toBe('banana')
    expect(el.value).toBe('banana')
    expect(input(el).value).toBe('香蕉')
  })
})

describe('OASCombobox multiple 多选（对齐 oas-select 多选语义）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function chipLabels(el: OASCombobox): string[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.chip .chip-label')].map((n) => n.textContent ?? '')
  }

  function chipRemoveButtons(el: OASCombobox): HTMLButtonElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.chip button')]
  }

  it('multiple：点击选项叠加选中，chip 展示已选 label，面板不关闭', () => {
    const el = mount({ multiple: '' })
    open(el)
    optionRows(el)[0]!.click()
    expect(el.getAttribute('value')).toBe('["apple"]')
    expect(chipLabels(el)).toEqual(['苹果'])
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    optionRows(el)[2]!.click()
    expect(el.getAttribute('value')).toBe('["apple","orange"]')
    expect(chipLabels(el)).toEqual(['苹果', '橙子'])
  })

  it('multiple：初始 value JSON 驱动已选 chips 与选项 aria-selected', () => {
    const el = mount({ multiple: '', value: '["apple","banana"]' })
    expect(chipLabels(el)).toEqual(['苹果', '香蕉'])
    open(el)
    const selected = optionRows(el).map((r) => r.getAttribute('aria-selected'))
    expect(selected).toEqual(['true', 'true', 'false'])
  })

  it('multiple：再点已选项取消选中（chip 同步移除）', () => {
    const el = mount({ multiple: '', value: '["apple"]' })
    open(el)
    optionRows(el)[0]!.click()
    expect(el.getAttribute('value')).toBe('[]')
    expect(chipLabels(el)).toEqual([])
  })

  it('chip 移除按钮：点击移除该项，oas-change detail 对齐 select 多选口径（value 数组 + options 对象）', () => {
    const el = mount({ multiple: '', value: '["apple","banana"]' })
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    chipRemoveButtons(el)[0]!.click()
    expect(el.getAttribute('value')).toBe('["banana"]')
    expect(detail).toEqual({
      value: ['banana'],
      options: [{ label: '香蕉', value: 'banana' }],
    })
  })

  it('multiple：输入过滤 + Enter 选中后输入框清空、面板保持展开、列表恢复全量', () => {
    const el = mount({ multiple: '' })
    open(el)
    input(el).value = '香'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('["banana"]')
    expect(input(el).value).toBe('')
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    expect(optionRows(el).length).toBe(3)
  })

  it('multiple：blur 丢弃输入草稿（输入框清空），已选值不受影响', () => {
    const el = mount({ multiple: '', value: '["apple"]' })
    open(el)
    input(el).value = '橙'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    input(el).dispatchEvent(new FocusEvent('blur'))
    expect(input(el).value).toBe('')
    expect(el.getAttribute('value')).toBe('["apple"]')
  })

  it('multiple：max-count 达上限时未选项渲染 aria-disabled，点击派发 oas-exceed-limit 且不选中', () => {
    const el = mount({ multiple: '', 'max-count': '1', value: '["apple"]' })
    open(el)
    let exceeded: unknown
    el.addEventListener('oas-exceed-limit', (e: Event) => (exceeded = (e as CustomEvent).detail))
    const blocked = optionRows(el).find((r) => r.getAttribute('aria-disabled') === 'true')
    expect(blocked!.textContent, '被拦截的是第一个未选项 banana').toContain('香蕉')
    // exceed-limit detail.value 对应被点的那项
    blocked!.click()
    expect(exceeded).toEqual({ value: 'banana', max: 1 })
    expect(el.getAttribute('value')).toBe('["apple"]')
  })

  it('multiple：max-count 达上限时已选项仍可取消（取消后恢复可选）', () => {
    const el = mount({ multiple: '', 'max-count': '1', value: '["apple"]' })
    open(el)
    optionRows(el)[0]!.click()
    expect(el.getAttribute('value')).toBe('[]')
    // 取消后限制解除，可重新选择
    optionRows(el)[1]!.click()
    expect(el.getAttribute('value')).toBe('["banana"]')
  })

  it('multiple：max-tag-count 显式设置时折叠为 +N chip（title 汇总被折叠项）', () => {
    const el = mount({ multiple: '', 'max-tag-count': '1', value: '["apple","banana","orange"]' })
    expect(chipLabels(el)).toEqual(['苹果'])
    const plus = el.shadowRoot!.querySelector<HTMLElement>('.chip-plus')!
    expect(plus.textContent).toBe('+2')
    expect(plus.getAttribute('title')).toContain('香蕉')
    expect(plus.getAttribute('title')).toContain('橙子')
  })

  it('multiple：未设置 max-tag-count 时标签默认换行不折叠（无 +N chip）', () => {
    const el = mount({ multiple: '', value: '["apple","banana","orange"]' })
    expect(chipLabels(el)).toEqual(['苹果', '香蕉', '橙子'])
    expect(el.shadowRoot!.querySelector('.chip-plus')).toBeNull()
  })

  it('clearable：清空全部并派发 oas-clear（detail 清空前数组）+ oas-change（空数组口径）', () => {
    const el = mount({ multiple: '', clearable: '', value: '["apple","banana"]' })
    let clearDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-clear', (e: Event) => (clearDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!.click()
    expect(el.getAttribute('value')).toBe('[]')
    expect(clearDetail).toEqual({ value: ['apple', 'banana'] })
    expect(changeDetail).toEqual({ value: [], options: [] })
  })

  it('value getter 返回选中数组、setter 接受数组写 JSON（受控赋值即生效，不派发事件）', () => {
    const el = mount({ multiple: '' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = ['apple', 'banana']
    expect(el.getAttribute('value')).toBe('["apple","banana"]')
    expect(el.value).toEqual(['apple', 'banana'])
    expect(fired).toBe(0)
  })

  it('readonly：chip 不带移除按钮（值只读语义与 select 一致）', () => {
    const el = mount({ multiple: '', readonly: '', value: '["apple"]' })
    expect(chipLabels(el)).toEqual(['苹果'])
    expect(chipRemoveButtons(el).length).toBe(0)
  })

  it('disabled：chip 不带移除按钮（不可交互，对齐 select 的禁用语义）', () => {
    const el = mount({ multiple: '', disabled: '', value: '["apple","banana"]' })
    expect(chipLabels(el)).toEqual(['苹果', '香蕉'])
    expect(chipRemoveButtons(el).length).toBe(0)
  })

  it('readonly + clearable：不显示清空按钮，且 clearValue 拒绝（值只读不可改）', () => {
    const el = mount({ readonly: '', clearable: '', value: 'apple' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(true)
    clearBtn.click()
    expect(el.getAttribute('value')).toBe('apple')
  })

  it('max-count 拦截不污染过滤词：被拒点击后过滤态保持不变（ArrowDown 高亮仍落在过滤集内）', () => {
    const el = mount({ multiple: '', 'max-count': '1', value: '["apple"]' })
    open(el)
    input(el).value = '香'
    input(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(optionRows(el).length).toBe(1)
    optionRows(el)[0]!.click() // banana 遭上限拦截
    expect(el.getAttribute('value')).toBe('["apple"]')
    // 过滤词未被清空：ArrowDown 仍在过滤集内移动，渲染行保持高亮（不被清词后的全量索引错位）
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(panelRootOf(el).querySelectorAll('.option.active').length).toBe(1)
  })

  it('FormData：运行时改 name 重同步同名多条 entry 的 key（对齐 select 观察 name）', () => {
    const el = mount({ multiple: '', name: 'a', value: '["apple","banana"]' })
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    el.setAttribute('status', 'success') // 触发 update 同步
    expect((fake.setFormValue.mock.lastCall![0] as FormData).getAll('a')).toEqual(['apple', 'banana'])
    el.setAttribute('name', 'b')
    const arg = fake.setFormValue.mock.lastCall![0]
    expect(arg).toBeInstanceOf(FormData)
    expect((arg as FormData).getAll('b')).toEqual(['apple', 'banana'])
    expect((arg as FormData).getAll('a')).toEqual([])
  })

  it('FormData：multiple 无 name 时不注入空名 entry（getFormValue 回落 null，对齐「无 name 不提交」）', () => {
    const el = mount({ multiple: '', value: '["apple","banana"]' })
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    el.setAttribute('status', 'success') // 触发 update 同步
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('required + multiple 无 name：有选中仍合法（按选中集判空，不因无 name 误报 valueMissing）', () => {
    const el = mount({ multiple: '', required: '', value: '["apple"]' })
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    el.setAttribute('status', 'success')
    expect(fake.setValidity.mock.lastCall![0]).toEqual({})
    el.setAttribute('value', '[]')
    expect(fake.setValidity.mock.lastCall![0]).toEqual({ valueMissing: true })
  })

  it('FormData：multiple 同名多条；无选中不含该项；required 空选 → valueMissing', () => {
    const el = mount({ multiple: '', name: 'tags' })
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    // 无选中 → null
    el.setAttribute('status', 'success') // 触发 update 同步
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    // 选中两条 → FormData 两条同名 entry
    el.setAttribute('value', '["apple","banana"]')
    const fd = fake.setFormValue.mock.lastCall![0] as FormData
    expect(fd).toBeInstanceOf(FormData)
    expect(fd.getAll('tags')).toEqual(['apple', 'banana'])
    // required 校验：空选 valueMissing（基类 setValidity 透传 flags/message/anchor 三参）
    el.toggleAttribute('required', true)
    el.setAttribute('value', '[]')
    expect(fake.setValidity.mock.lastCall![0]).toEqual({ valueMissing: true })
    el.setAttribute('value', '["apple"]')
    expect(fake.setValidity.mock.lastCall![0]).toEqual({})
  })

  it('单选形态不渲染 chips（结构零变化，行为回归护栏）', () => {
    const el = mount({ value: 'apple' })
    expect(el.shadowRoot!.querySelector('.chip')).toBeNull()
    expect(input(el).value).toBe('苹果')
  })

  it('CSS：multiple 控件容器/尺寸档/max-tag-count 折叠规则存在（描边上移 .control）', () => {
    const css = readShadowStyleText(mount({ multiple: '' }).shadowRoot!)
    expect(css).toMatch(/:host\(\[multiple\]\) \.control\s*{[^}]*--oas-control-height-md/)
    expect(css).toMatch(/:host\(\[multiple\]\[data-size='small'\]\) \.control\s*{[^}]*--oas-control-height-sm/)
    expect(css).toMatch(/:host\(\[multiple\]\[data-size='large'\]\) \.control\s*{[^}]*--oas-control-height-lg/)
    expect(css).toMatch(/:host\(\[multiple\]\[max-tag-count\]\) \.control\s*{[^}]*flex-wrap:\s*nowrap/)
    expect(css).toMatch(/:host\(\[multiple\]\) \.control:focus-within\s*{[^}]*--oas-focus-ring/)
  })

  it('回归：chip 移除按钮 mousedown preventDefault（防 input 失焦收面板，与 clear-btn/dropdown 同纪律）', () => {
    const el = mount({ multiple: '', value: '["apple"]' })
    const rm = el.shadowRoot!.querySelector<HTMLButtonElement>('.chip button')!
    const e = new MouseEvent('mousedown', { cancelable: true, bubbles: true })
    rm.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
  })
})

// 回归：内建命名回退（placeholder）必须走基类 setFallbackInnerLabel——外部 <label for> 转发的
// 名称优先。locale 切换由 translator 回调直调 update()（无 runUpdateAndNotify 尾部 re-sync），
// 直写 setAttribute('aria-label') 会踩掉外部名。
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
    el.id = 'combobox-fa-target'
    const label = document.createElement('label')
    label.htmlFor = 'combobox-fa-target'
    label.textContent = '水果'
    document.body.append(label)
    await new Promise((r) => setTimeout(r, 0))
    const input = el.shadowRoot!.querySelector('input')!
    expect(input.getAttribute('aria-label'), '外部 label 已转发').toBe('水果')

    el.value = 'apple'
    expect(input.getAttribute('aria-label'), 'value property 赋值不得踩外部名').toBe('水果')

    setLocale(en) // translator 变更 → this.update() 直调
    expect(input.getAttribute('aria-label'), 'locale 切换不得踩外部名').toBe('水果')

    setLocale('zh-CN')
    label.remove()
    await new Promise((r) => setTimeout(r, 0))
    el.value = 'banana'
    expect(input.getAttribute('aria-label'), '外部 label 解除后恢复内建回退名').toBe('请选择')
  })
})

describe('portal 态 activedescendant 通道（防跨树悬空回归）', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('默认 portal=on：展开与键盘导航均不写 activedescendant（防搬移前写后悬空回归）；portal=off 正常写', () => {
    const el = mount({ portal: 'on' })
    open(el)
    expect(input(el).getAttribute('aria-expanded'), '面板已展开（防空展开假绿）').toBe('true')
    expect((el as unknown as { portalSession?: unknown }).portalSession, 'portal 会话已建立').toBeInstanceOf(Object)
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(input(el).getAttribute('aria-activedescendant'), 'portal 态不写跨树悬空 IDREF').toBeNull()
    el.remove()

    const off = mount({ portal: 'off' })
    open(off)
    input(off).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(input(off).getAttribute('aria-activedescendant'), 'portal=off 原位路径正常写（防恒不写的反向回归）').toMatch(
      /^combobox-option-\d+$/,
    )
    off.remove()
  })
})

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

describe('OASCombobox visualViewport offset（可视带推移）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let savedVv: PropertyDescriptor | undefined

  beforeEach(() => {
    document.body.innerHTML = ''
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  it('可视带 [40, 800] × [120, 500]：下方空间按带底 500 判定不提前翻转，水平从带左缘夹取', () => {
    const el = mount()
    input(el).getBoundingClientRect = () => rectOf(20, 200, 200, 36)
    const dd = panelRootOf(el).querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    expect(input(el).getAttribute('aria-expanded')).toBe('true')
    // 锚点底 236 + 面板 150 + gap 8 = 394 ≤ 带底 500 → 不翻 top（旧按 380 翻 top 到 42px 带外）
    expect(dd.style.top).toBe('244px')
    expect(dd.style.left, 'left 初值 20 < 带左缘 40 → 夹到 44').toBe('44px')
  })

  it('锚点贴可视带上方：纵向夹到 offsetTop + padding（124px）', () => {
    const el = mount()
    input(el).getBoundingClientRect = () => rectOf(100, 20, 200, 36)
    const dd = panelRootOf(el).querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    open(el)
    expect(dd.style.top).toBe('124px')
    expect(dd.style.left).toBe('100px')
  })
})

// ---------------------------------------------------------------------------
// 祖先滚动 / 窗口缩放跟随（window scroll capture + resize）：
// portal 面板 fixed 定位不随 overflow 容器滚动，祖先容器滚动时须按输入框新 rect
// 重算否则脱锚（对齐 date-picker 同名先例；rAF 节流、关闭态零定位计算）。
// ---------------------------------------------------------------------------

describe('OASCombobox 视口跟随（window scroll capture + resize）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const flushRaf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /** mount + 输入框 rect 桩（anchor.top 可变：模拟祖先容器滚动后的视口坐标位移） */
  function mountWithAnchor(anchor: { top: number }): OASCombobox {
    const el = mount()
    input(el).getBoundingClientRect = () => rectOf(20, anchor.top, 200, 36)
    return el
  }

  function panelDd(el: OASCombobox): HTMLElement {
    const dd = panelRootOf(el).querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    return dd
  }

  it('展开态 window scroll → rAF 重定位按输入框新 rect（祖先滚动不脱锚）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    open(el)
    const dd = panelDd(el)
    expect(dd.style.top).toBe('244px')
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '祖先滚动后按新 rect 重算（不脱锚 +70）').toBe('174px')
  })

  it('展开态 window resize 同样驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    open(el)
    const dd = panelDd(el)
    expect(dd.style.top).toBe('244px')
    anchor.top = 160
    window.dispatchEvent(new Event('resize'))
    await flushRaf()
    expect(dd.style.top, '窗口缩放后按新 rect 重算').toBe('204px')
  })

  it('关闭态 window scroll 零重定位（无残留监听副作用）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    open(el)
    const dd = panelDd(el)
    expect(dd.style.top).toBe('244px')
    input(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(dd.classList.contains('open'), '已收起').toBe(false)
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '关闭态滚动不重定位（top 冻结在收起时值）').toBe('244px')
  })

  it('断连摘除跟随、重连恢复：重连后再展开，window scroll 仍驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    open(el)
    const dd = panelDd(el)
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
    open(el)
    expect(dd.style.top, '重连后展开按当前 rect 重排').toBe('174px')
    anchor.top = 90
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '重连后滚动仍跟随（不脱锚）').toBe('134px')
  })
})

describe('size 别名等价（combobox）', () => {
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
