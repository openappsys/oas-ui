import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { addOutsideDismiss, removeOutsideDismiss } from './outside-dismiss.js'

/**
 * 外点关闭统一通道：click 通道 + coarse 触屏 pointerup 桥接。
 *
 * 关键口径（WebKit 真机实测驱动）：
 * - pointerType=mouse 不接管（桌面 click 语义：按下不关、拖动不误关）
 * - pointerType=pen 不接管（触控笔是指针设备，浏览器会合成 click；再走 pointerup 会让同一手势
 *   触发两次外点处理）
 * - 其余 pointerType（touch / 空）走 pointerup 桥接
 */
describe('shared/outside-dismiss', () => {
  let handler: ReturnType<typeof vi.fn>

  beforeEach(() => {
    handler = vi.fn()
    addOutsideDismiss(handler as unknown as (e: MouseEvent) => void)
  })

  afterEach(() => {
    removeOutsideDismiss(handler as unknown as (e: MouseEvent) => void)
    vi.restoreAllMocks()
  })

  const pointerUp = (pointerType: string): PointerEvent =>
    new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType })

  it('click 通道：文档任意位置 click 都触发一次', () => {
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('触屏 pointerup 走桥接（touch）', () => {
    document.body.dispatchEvent(pointerUp('touch'))
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('鼠标与触控笔 pointerup 都不接管（mouse / pen 走合成 click）', () => {
    document.body.dispatchEvent(pointerUp('mouse'))
    document.body.dispatchEvent(pointerUp('pen'))
    expect(handler).not.toHaveBeenCalled()
  })

  it('移除后两条通道都摘干净（幂等、无残留监听）', () => {
    removeOutsideDismiss(handler as unknown as (e: MouseEvent) => void)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    document.body.dispatchEvent(pointerUp('touch'))
    expect(handler).not.toHaveBeenCalled()
    // 重复移除不抛错
    expect(() => removeOutsideDismiss(handler as unknown as (e: MouseEvent) => void)).not.toThrow()
  })

  it('同一 handler 挂两个 root（iframe 双 document）都生效；remove 只摘指定 root', () => {
    const fn = handler as unknown as (e: MouseEvent) => void
    removeOutsideDismiss(fn) // 摘掉 beforeEach 挂在主 document 的那一份
    const other = document.implementation.createHTMLDocument('iframe')
    addOutsideDismiss(fn, document)
    addOutsideDismiss(fn, other)
    // 第二个 root 的 click 通道必须真的挂上（旧实现按 handler 单键幂等，第二次被吞）
    other.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(handler).toHaveBeenCalledTimes(1)
    // pointerup 桥同样按 root 各挂一份
    other.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
    expect(handler).toHaveBeenCalledTimes(2)
    // 只摘 other：主 document 通道保留
    removeOutsideDismiss(fn, other)
    other.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(handler).toHaveBeenCalledTimes(2)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(handler).toHaveBeenCalledTimes(3)
  })
})

describe('shared/outside-dismiss × portal 桥接去重（T60-Dedup）', () => {
  let handler: ReturnType<typeof vi.fn>
  let session: import('./overlay-portal.js').OverlayPortalSession | null = null

  beforeEach(() => {
    document.body.innerHTML = ''
    handler = vi.fn()
  })
  afterEach(() => {
    session?.destroy()
    session = null
    removeOutsideDismiss(handler as unknown as (e: MouseEvent) => void)
    document.body.innerHTML = ''
  })

  /** fs 形态最简会话：宿主挂 owner.shadowRoot（桥接节点物理进宿主 light DOM） */
  async function mountBridgeDemo(): Promise<{ owner: HTMLElement; btn: HTMLButtonElement }> {
    const { mountOverlayPortal } = await import('./overlay-portal.js')
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel"><slot></slot></div>'
    document.body.appendChild(owner)
    const wrap = document.createElement('div')
    const btn = document.createElement('button')
    btn.type = 'button'
    wrap.appendChild(btn)
    owner.appendChild(wrap)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    session = mountOverlayPortal({
      component: 'dedup-demo',
      style: '.panel{}',
      panel,
      owner,
      slotSelector: ':scope > *',
      target: owner.shadowRoot as unknown as HTMLElement,
    })!
    session.bridgeSlots()
    return { owner, btn }
  }

  it('桥接子树点击：外点捕获去重恰 1 次，新同步链仍触发', async () => {
    const { btn } = await mountBridgeDemo()
    addOutsideDismiss(handler as unknown as (e: MouseEvent) => void)
    btn.click()
    expect(handler, '桥接子树点击外点捕获恰 1 次（克隆与原事件同链去重）').toHaveBeenCalledTimes(1)
    btn.click()
    expect(handler, '新同步链（新事件对象）仍触发（防去重误吞后续点击）').toHaveBeenCalledTimes(2)
  })

  it('两层嵌套 portal 桥接点击 / touch pointerup：外点 handler 恰 1 次（溯源压平）', async () => {
    const { mountOverlayPortal } = await import('./overlay-portal.js')
    // 内层 P：宿主挂 body；外层 M：宿主挂 body（M 桥接 P 的 owner——嵌套克隆经外层宿主）
    const mOwner = document.createElement('div')
    const mShadow = mOwner.attachShadow({ mode: 'open' })
    mShadow.innerHTML = '<div class="panel"><slot></slot></div>'
    document.body.appendChild(mOwner)
    const pOwner = document.createElement('div')
    const pShadow = pOwner.attachShadow({ mode: 'open' })
    pShadow.innerHTML = '<div class="panel"><slot name="content"></slot></div>'
    const content = document.createElement('div')
    content.setAttribute('slot', 'content')
    const btn = document.createElement('button')
    btn.type = 'button'
    content.appendChild(btn)
    pOwner.appendChild(content)
    mOwner.appendChild(pOwner)
    const mPanel = mShadow.querySelector<HTMLElement>('.panel')!
    const pPanel = pShadow.querySelector<HTMLElement>('.panel')!
    const inner = mountOverlayPortal({
      component: 'dedup-inner',
      style: '.panel{}',
      panel: pPanel,
      owner: pOwner,
      slotSelector: '[slot="content"]',
    })!
    const outer = mountOverlayPortal({
      component: 'dedup-outer',
      style: '.panel{}',
      panel: mPanel,
      owner: mOwner,
      slotSelector: ':scope > *',
    })!
    addOutsideDismiss(handler as unknown as (e: MouseEvent) => void)
    btn.click()
    expect(handler, '两层嵌套点击外点 handler 恰 1 次（嵌套克隆溯源压平到根原事件）').toHaveBeenCalledTimes(1)
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch' }))
    expect(handler, '独立 pointerup 事件仍处理（不误吞新同步链）').toHaveBeenCalledTimes(2)
    inner.destroy()
    outer.destroy()
  })

  it('克隆溯源压平：链式 trackClone 后溯源恒为根原事件', async () => {
    const { getPortalOriginalEvent, trackClone } = await import('./portal-event-origin.js')
    const rootEvent = new Event('click')
    const clone1 = new Event('click')
    const clone2 = new Event('click')
    trackClone(clone1, rootEvent)
    trackClone(clone2, clone1) // 嵌套转发：内层克隆作为下一级的 original 写入
    expect(getPortalOriginalEvent(clone1), '一级克隆溯源为根原事件').toBe(rootEvent)
    expect(getPortalOriginalEvent(clone2), '二级克隆溯源压平为根原事件（O(1) 无递归）').toBe(rootEvent)
    expect(getPortalOriginalEvent(rootEvent), '根原事件溯源为自身').toBe(rootEvent)
  })

  it('非 portal 普通点击：多实例外点守卫各自独立处理且互不误伤', () => {
    const plain = document.createElement('button')
    document.body.appendChild(plain)
    const callsA: MouseEvent[] = []
    const callsB: MouseEvent[] = []
    const handlerA = (e: MouseEvent): void => {
      callsA.push(e)
    }
    const handlerB = (e: MouseEvent): void => {
      callsB.push(e)
    }
    addOutsideDismiss(handlerA)
    addOutsideDismiss(handlerB)
    plain.click()
    plain.click()
    // 同一 handler 两次独立点击各处理 1 次；不同 handler 对同一点击各自独立处理
    expect(callsA.length, 'handlerA 两次独立点击各处理 1 次').toBe(2)
    expect(callsB.length, 'handlerB 两次独立点击各处理 1 次').toBe(2)
    expect(callsA[0] !== callsA[1], '两次点击是不同事件对象（去重不跨点击）').toBe(true)
  })
})
