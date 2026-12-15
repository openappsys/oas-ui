import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OASCurtain } from './index.js'
import '../../feedback/popover/index.js' // side effect：插槽内 popover 逐层退出用例需要 oas-popover 已注册

function mount(attrs: Record<string, string> = {}, content = '幕帘内容'): OASCurtain {
  const el = new OASCurtain()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (content) el.textContent = content
  document.body.appendChild(el)
  return el
}

function closeButton(el: OASCurtain): HTMLButtonElement {
  return el.shadowRoot!.querySelector<HTMLButtonElement>('.close-btn')!
}

describe('OASCurtain 首次弹出与本地记忆', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })

  it('未关闭过时进入自动展开', () => {
    const el = mount()
    expect(el.hasAttribute('open')).toBe(true)
    expect(el.textContent).toBe('幕帘内容')
  })

  it('关闭后写入本地记忆，再次进入不再弹出', () => {
    const first = mount({ 'storage-key': 'curtain-a' })
    expect(first.hasAttribute('open')).toBe(true)
    closeButton(first).click()
    expect(first.hasAttribute('open')).toBe(false)
    expect(window.localStorage.getItem('curtain-a')).toBe('1')

    first.remove()
    const second = mount({ 'storage-key': 'curtain-a' })
    expect(second.hasAttribute('open')).toBe(false)
  })

  it('persist="false" 不写记忆，每次进入都弹出', () => {
    const first = mount({ 'storage-key': 'curtain-b', persist: 'false' })
    closeButton(first).click()
    expect(window.localStorage.getItem('curtain-b')).toBeNull()
    first.remove()
    const second = mount({ 'storage-key': 'curtain-b', persist: 'false' })
    expect(second.hasAttribute('open')).toBe(true)
  })

  it('reset() 清除记忆，下次进入重新弹出', () => {
    const first = mount({ 'storage-key': 'curtain-c' })
    closeButton(first).click()
    expect(window.localStorage.getItem('curtain-c')).toBe('1')
    first.reset()
    expect(window.localStorage.getItem('curtain-c')).toBeNull()
    first.remove()
    const second = mount({ 'storage-key': 'curtain-c' })
    expect(second.hasAttribute('open')).toBe(true)
  })

  it('已关闭记忆存在时实例保持收起（不闪出再关）', () => {
    window.localStorage.setItem('curtain-d', '1')
    const el = mount({ 'storage-key': 'curtain-d' })
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('auto="false" 关闭自动弹出（文档/嵌入式场景手动控制）', () => {
    const el = mount({ auto: 'false' })
    expect(el.hasAttribute('open')).toBe(false)
    el.show()
    expect(el.hasAttribute('open')).toBe(true)
  })
})

describe('OASCurtain 受控与关闭来源', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })

  it('open 属性直接控制显隐（受控优先于自动判定）', () => {
    const el = mount({ open: '' })
    expect(el.hasAttribute('open')).toBe(true)
    el.removeAttribute('open')
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('show() 强制展开（不清理记忆）', () => {
    window.localStorage.setItem('curtain-e', '1')
    const el = mount({ 'storage-key': 'curtain-e' })
    expect(el.hasAttribute('open')).toBe(false)
    el.show()
    expect(el.hasAttribute('open')).toBe(true)
    expect(window.localStorage.getItem('curtain-e')).toBe('1')
  })

  it('close() 关闭并派发 oas-close（reason=api）', () => {
    const el = mount()
    const handler = vi.fn()
    el.addEventListener('oas-close', handler)
    el.close()
    expect(el.hasAttribute('open')).toBe(false)
    expect(handler.mock.calls[0]![0].detail).toEqual({ reason: 'api' })
  })

  it('Esc 关闭（reason=esc）并写记忆', () => {
    const el = mount({ 'storage-key': 'curtain-f' })
    const handler = vi.fn()
    el.addEventListener('oas-close', handler)
    // Esc 走共享 Esc 层栈（文档级收口）：从 document 派发模拟真实键盘事件到达层栈
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(el.hasAttribute('open')).toBe(false)
    expect(handler.mock.calls[0]![0].detail).toEqual({ reason: 'esc' })
    expect(window.localStorage.getItem('curtain-f')).toBe('1')
  })

  // I2 回归：curtain 是 aria-modal 模态浮层，Esc 归属权走共享 Esc 层逐层退出——
  // 此前 shadow 本地拦截抢先消费，插槽内 popover 触发器上的 Esc 被 curtain 吞掉
  //（第一次 Esc 误关 curtain、popover 悬空）。
  // 用例形态对齐生产默认（portal 缺省 on）：连接前组装好插槽子节点再挂载——帷幕面板
  // 随会话搬入 body 级宿主、插槽内容经 bridgeSlots 桥接，插槽内触发器的 Esc 真实经过
  // portal 宿主（curtain 本地 keydown 通道可达的节点）。此前 mount() 硬编码 portal="off"
  // 且 mount 后才 append popover、事件缺 composed，退回本地拦 Esc 的实现本用例仍绿（假绿）。
  it('默认插槽内 popover：Esc 先关 popover 再关 curtain（逐层退出）', async () => {
    const el = new OASCurtain()
    el.setAttribute('storage-key', 'curtain-popover')
    const pop = document.createElement('oas-popover')
    pop.setAttribute('title', '浮层')
    pop.innerHTML = '<button>触发</button>'
    el.appendChild(pop) // 连接前组装：portal 会话桥接插槽内容进宿主（生产拓扑）
    document.body.appendChild(el)
    await Promise.resolve()
    const trigger = pop.querySelector<HTMLButtonElement>('button')!
    trigger.click()
    await Promise.resolve()
    // 前置自证：插槽内容已被桥接进 body 级 portal 宿主（证明走的是生产默认 portal 拓扑，
    // Esc 事件路径覆盖 curtain 本地 keydown 通道所在节点——反证本地拦截回归会转红）
    const bridged = [...document.querySelectorAll<HTMLElement>('.oas-portal-curtain')].some(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: unknown }).__overlayPortalOwner === el && h.contains(pop),
    )
    expect(bridged, '前置：插槽 popover 已桥接进 portal 宿主').toBe(true)
    expect(pop.hasAttribute('open'), '前置：popover 已打开').toBe(true)
    expect(el.hasAttribute('open'), '前置：curtain 保持打开').toBe(true)

    // 第一次 Esc：焦点在插槽内 popover 触发器上，只关 popover（curtain 保持）
    trigger.focus()
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }),
    )
    expect(pop.hasAttribute('open'), '第一次 Esc 只关 popover').toBe(false)
    expect(el.hasAttribute('open'), 'curtain 保持打开').toBe(true)

    // 第二次 Esc：才关 curtain
    trigger.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, composed: true }),
    )
    expect(el.hasAttribute('open'), '第二次 Esc 关 curtain').toBe(false)
  })

  it('IME 组合态 Esc 不关闭（取消组词交还输入法；由共享层栈守卫）', () => {
    const el = mount({ 'storage-key': 'curtain-ime' })
    // Esc 走共享 Esc 层栈（文档级收口）：isComposing 守卫在层栈，document 派发才真实到达
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, isComposing: true }))
    expect(el.hasAttribute('open'), 'IME 组合态保持打开').toBe(true)
  })

  // 开态真实关闭即消费：stopPropagation（文档级监听不再收到，底层 modal/drawer 不被连带）。
  it('Esc 关闭并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount({ 'storage-key': 'curtain-consume' })
    expect(el.hasAttribute('open'), '前置：展开').toBe(true)

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      el.shadowRoot!.dispatchEvent(e)
      expect(el.hasAttribute('open'), 'Esc 关闭').toBe(false)
      expect(e.defaultPrevented, '真实关闭时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('mask-closable 时点内容区外关闭；未开启时点遮罩不关闭', () => {
    const el = mount({ 'storage-key': 'curtain-g' })
    const close = vi.fn()
    el.addEventListener('oas-close', close)
    el.shadowRoot!.querySelector<HTMLElement>('.curtain')!.click()
    expect(close).not.toHaveBeenCalled()

    el.setAttribute('mask-closable', '')
    el.setAttribute('open', '')
    el.shadowRoot!.querySelector<HTMLElement>('.panel')!.click()
    expect(close).not.toHaveBeenCalled()
    el.shadowRoot!.querySelector<HTMLElement>('.curtain')!.click()
    expect(close.mock.calls[0]![0].detail).toEqual({ reason: 'backdrop' })
  })

  it('关闭按钮 reason=button', () => {
    const el = mount()
    const handler = vi.fn()
    el.addEventListener('oas-close', handler)
    closeButton(el).click()
    expect(handler.mock.calls[0]![0].detail).toEqual({ reason: 'button' })
  })
})

describe('OASCurtain 无障碍与内容', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })

  it('对话框 role / aria-modal / 标题可读名称', () => {
    const el = mount({ heading: '欢迎回来' })
    const panel = el.shadowRoot!.querySelector('[part="panel"]')!
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(panel.getAttribute('aria-label')).toBe('欢迎回来')
    expect(el.shadowRoot!.querySelector('.heading')!.textContent).toBe('欢迎回来')
  })

  it('无标题时回落 i18n 兜底名称，标题元素隐藏', () => {
    const el = mount()
    const panel = el.shadowRoot!.querySelector('[part="panel"]')!
    expect(panel.getAttribute('aria-label')).toBe('提示')
    expect((el.shadowRoot!.querySelector('.heading') as HTMLElement).hidden).toBe(true)
  })

  it('关闭按钮 aria-label 走 i18n', () => {
    const el = mount()
    expect(closeButton(el).getAttribute('aria-label')).toBe('关闭')
  })

  it('打开时焦点落在关闭按钮（键盘可退出）', () => {
    const el = mount()
    const btn = closeButton(el)
    const root = el.shadowRoot!
    expect(root.activeElement === btn || document.activeElement === btn).toBe(true)
  })

  it('Tab 循环包含插槽内容：末尾前进回关闭按钮、首端倒退到末尾', () => {
    window.localStorage.setItem('curtain-slot', '1')
    const el = new OASCurtain()
    el.setAttribute('portal', 'off')
    el.setAttribute('storage-key', 'curtain-slot')
    const link = document.createElement('a')
    link.href = '#ok'
    link.textContent = '了解更多'
    const action = document.createElement('button')
    action.type = 'button'
    action.textContent = '开始使用'
    el.append(link, action)
    document.body.appendChild(el)
    el.show()

    const root = el.shadowRoot!
    // 插槽末尾元素在 Tab 序最末：从它继续 Tab 必须回到关闭按钮，而不是离开对话框
    action.focus()
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(root.activeElement === closeButton(el) || document.activeElement === closeButton(el)).toBe(true)

    // 关闭按钮在首端：Shift+Tab 必须回到插槽末尾元素
    closeButton(el).focus()
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(document.activeElement === action || root.activeElement === action).toBe(true)
  })

  it('插槽内的可聚焦元素参与 Tab 域（数量与顺序自检）', () => {
    window.localStorage.setItem('curtain-slot2', '1')
    const el = new OASCurtain()
    el.setAttribute('portal', 'off')
    el.setAttribute('storage-key', 'curtain-slot2')
    const link = document.createElement('a')
    link.href = '#more'
    link.textContent = '了解更多'
    el.append(link)
    document.body.appendChild(el)
    el.show()
    // 关闭按钮 + 插槽链接都在域内：从链接 Tab 回绕到关闭按钮（若只查 shadow 则链接不可达）
    link.focus()
    el.shadowRoot!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement === closeButton(el) || el.shadowRoot!.activeElement === closeButton(el)).toBe(true)
  })
})
