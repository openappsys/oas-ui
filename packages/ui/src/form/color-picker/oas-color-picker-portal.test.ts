import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { OASColorPicker } from './index.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

/**
 * color-picker 浮层 portal 接线（T9 组件可被嵌入任意布局）：
 *
 * 缺省 on：打开时面板搬入 body 级 portal 宿主（规避 transform/contain 祖先捕获
 * fixed 包含块），关闭还原原位；`portal="off"` 大小写不敏感回退原位；inline 模式
 * 恒原位；开态动态切 portal/inline 经 update 即时搬移/还原；外点判定含宿主不误关；
 * 断连回收会话不留孤儿宿主、重连按开态恢复；渐变模式面板同样生效。
 */

const GRAD_VALUE = 'linear-gradient(90deg, #0b6cff 0%, #16a34a 100%)'

function mount(attrs: Record<string, string> = {}): OASColorPicker {
  const el = new OASColorPicker()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASColorPicker): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="trigger"]')!
}

function portalHost(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.oas-portal-color-picker')
}

/** 面板双位置查找：原位在组件 shadow；portal 态在宿主 shadow */
function panelEl(el: OASColorPicker): HTMLElement | null {
  return (
    el.shadowRoot!.querySelector('[part="panel"]') ?? portalHost()?.shadowRoot?.querySelector('[part="panel"]') ?? null
  )
}

function inShadow(el: OASColorPicker): boolean {
  const panel = panelEl(el)
  return panel != null && el.shadowRoot!.contains(panel)
}

function inPortal(el: OASColorPicker): boolean {
  const panel = panelEl(el)
  return panel != null && portalHost() != null && portalHost()!.shadowRoot!.contains(panel)
}

function sessionOf(el: OASColorPicker): unknown {
  return (el as unknown as { portalSession?: unknown }).portalSession
}

function isOpen(el: OASColorPicker): boolean {
  return el.hasAttribute('open')
}

describe('OASColorPicker portal', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('缺省 on：打开 → 面板搬入 portal 宿主（宿主挂 body、open 同步）；关闭 → 还原组件 shadow 原位', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()

    const host = portalHost()
    expect(host, 'portal 会话已建立').toBeInstanceOf(HTMLElement)
    expect(sessionOf(el), '组件持有会话').toBeInstanceOf(Object)
    expect(host!.parentElement, '宿主挂 body').toBe(document.body)
    expect(host!.hasAttribute('data-oas-color-picker-portal'), '宿主带标记属性').toBe(true)
    expect(inPortal(el), '面板已搬入宿主 shadow').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '搬移后 open 显隐同步').toBe(true)
    expect(trigger(el).getAttribute('aria-expanded'), 'trigger aria-expanded 同步').toBe('true')
    // 面板内容在 portal 态仍可查询渲染（presets/RGB 通道走双位置查询）
    const proot = host!.shadowRoot!
    expect(proot.querySelectorAll('.preset').length, '预设网格在 portal shadow 内渲染').toBe(12)
    const rInput = proot.querySelector<HTMLInputElement>('.r')
    expect(rInput, 'RGB 通道在 portal shadow 内同步').toBeInstanceOf(HTMLInputElement)
    expect(rInput!.value, 'syncControls 面板内查询穿透').toBe('11')

    trigger(el).click()
    expect(sessionOf(el), '关闭后会话回收').toBeNull()
    expect(portalHost(), '宿主自文档移除').toBeNull()
    expect(inShadow(el), '面板还原组件 shadow 原位').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '还原后收起').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('portal="off"（大小写不敏感）恒原位：打开不建会话', () => {
    const el = mount({ value: '#0b6cff', portal: 'OFF' })
    trigger(el).click()
    expect(sessionOf(el), 'off 模式无会话').toBeNull()
    expect(portalHost(), '无宿主').toBeNull()
    expect(inShadow(el), '面板原位').toBe(true)
    expect(panelEl(el)!.classList.contains('open')).toBe(true)
  })

  it('inline 模式恒原位：面板常显不 portal', () => {
    const el = mount({ value: '#9333ea', inline: '' })
    expect(sessionOf(el)).toBeNull()
    expect(portalHost()).toBeNull()
    expect(inShadow(el), 'inline 面板常驻 shadow').toBe(true)
    expect(panelEl(el)!.classList.contains('open')).toBe(true)
  })

  it('开态动态切 portal：on→off 还原原位仍展开；off→on 重新搬入仍展开', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)

    el.setAttribute('portal', 'off')
    expect(sessionOf(el), '开态切 off 即拆会话').toBeNull()
    expect(portalHost()).toBeNull()
    expect(inShadow(el), '面板还原原位').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '开态保持').toBe(true)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')

    el.setAttribute('portal', 'on')
    expect(sessionOf(el), '开态切 on 即搬入').toBeInstanceOf(Object)
    expect(inPortal(el), '面板重新搬入宿主').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '开态保持（搬移后）').toBe(true)
  })

  it('开态动态切 inline：portal 会话拆除、面板还原组件 shadow', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)
    el.setAttribute('inline', '')
    expect(sessionOf(el), '切 inline 拆会话').toBeNull()
    expect(portalHost()).toBeNull()
    expect(inShadow(el), '面板还原组件 shadow').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), 'inline 恒显').toBe(true)
  })

  it('外点判定含 portal 宿主：面板/宿主内点击不误关，真外点关闭', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    const host = portalHost()!
    expect(isOpen(el)).toBe(true)

    // 面板内点击（事件经宿主 retarget，composedPath 含宿主）
    const panelInPortal = host.shadowRoot!.querySelector('[part="panel"]')!
    panelInPortal.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(isOpen(el), '面板内点击不误关').toBe(true)

    // 宿主自身点击同样不算外点
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(isOpen(el), '宿主内点击不误关').toBe(true)

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '真外点关闭').toBe(false)
    expect(portalHost(), '关闭还原宿主移除').toBeNull()
  })

  it('断连回收会话不留孤儿宿主，面板归还原位；重连后按开态恢复', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)

    el.remove()
    expect(sessionOf(el), '断连即回收会话').toBeNull()
    expect(portalHost(), '断连后无孤儿宿主').toBeNull()
    expect(inShadow(el), '面板断连前归还原位（owner 子树内）').toBe(true)

    document.body.appendChild(el)
    expect(sessionOf(el), '重连后按开态恢复会话').toBeInstanceOf(Object)
    expect(inPortal(el), '重连后面板重新搬入').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '重连后开态保持').toBe(true)
  })

  it('收起态切 portal=off 不残留会话（收起也走会话同步）', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    trigger(el).click()
    expect(sessionOf(el), '收起即拆会话').toBeNull()
    el.setAttribute('portal', 'off')
    expect(sessionOf(el)).toBeNull()
    el.setAttribute('portal', 'on')
    expect(sessionOf(el), '收起态切 on 不建会话').toBeNull()
  })

  it('渐变模式（mode=gradient）面板同样 portal：designer 编辑区在宿主 shadow 内可用', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE })
    trigger(el).click()
    const host = portalHost()
    expect(sessionOf(el), '渐变模式会话建立').toBeInstanceOf(Object)
    const proot = host!.shadowRoot!
    expect(inPortal(el), '渐变面板搬入宿主').toBe(true)
    // designer 面板内查询穿透（syncGradientControls / paintSvHue 走面板所在根）
    expect(proot.querySelectorAll('.grad-stop').length, '渐变 stops 在 portal shadow 内重建').toBe(2)
    const sv = proot.querySelector<HTMLElement>('.sv2d')
    expect(sv, '2D 色域在 portal shadow 内').toBeInstanceOf(HTMLElement)
    expect(sv!.style.background, 'paintSvHue 在 portal 态仍绘制').not.toBe('')
    expect(proot.querySelector<HTMLElement>('.hue'), 'hue 竖条在 portal shadow 内').toBeInstanceOf(HTMLElement)
  })

  it('渐变模式搬移后增量同步走 panelRoot 双位置查询：grad-add 点选手柄重建为 3', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE })
    trigger(el).click()
    const proot = portalHost()!.shadowRoot!
    expect(proot.querySelectorAll('.grad-stop').length, '打开时 2 手柄（首渲染已建）').toBe(2)

    // portal 内点「+」：提交链路改写 value，syncGradientControls 须在搬移后的面板所在根重建手柄
    proot.querySelector<HTMLElement>('[part="grad-add"]')!.click()
    expect(el.getAttribute('value'), 'grad-add 提交了序列化渐变值').toContain('linear-gradient(90deg,')
    expect(proot.querySelectorAll('.grad-stop').length, '搬移后点 + 手柄重建为 3（非搬移前旧 DOM）').toBe(3)
  })

  it('渐变模式开态外部写 3-stop 值：宿主 shadow 内手柄重建 + sv thumb 跟随新活动 stop', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE })
    trigger(el).click()
    const proot = portalHost()!.shadowRoot!

    el.setAttribute('value', 'linear-gradient(90deg, #808080 0%, #a1a1aa 50%, #e4e4e7 100%)')
    expect(proot.querySelectorAll('.grad-stop').length, '外部 3-stop 值手柄重建为 3').toBe(3)
    const thumb = proot.querySelector<HTMLElement>('.sv2d-thumb')
    expect(thumb, 'sv thumb 在宿主 shadow 内').toBeInstanceOf(HTMLElement)
    // 活动 stop 0 色 #808080 → s=0 → thumb left 落 0%（旧值 #0b6cff 的 s≈0.96 位置）
    expect(thumb!.style.left, 'paintSvHue 在搬移后的面板所在根更新 thumb').toBe('0%')
  })

  it('渐变模式 portal 态 SV/hue pointerdown 真实提交：value 实际变化（事件链路随搬移存活）', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE })
    trigger(el).click()
    const proot = portalHost()!.shadowRoot!

    const rect = (width: number, height: number): DOMRect =>
      ({ left: 0, top: 0, width, height, right: width, bottom: height, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect

    // SV：mock 几何后 pointerdown（x=0.2 → s=0.2，y=0.4 → v=0.6）→ 改写活动 stop → value 变化
    const beforeSv = el.getAttribute('value')
    const sv = proot.querySelector<HTMLElement>('.sv2d')!
    sv.getBoundingClientRect = () => rect(100, 100)
    sv.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 40 }))
    const afterSv = el.getAttribute('value')
    expect(afterSv, 'portal 态 SV pointerdown 提交改写活动 stop').not.toBe(beforeSv)

    // hue：y=0.9 → hue=36 → 再次改写 → value 跟进
    const hue = proot.querySelector<HTMLElement>('.hue')!
    hue.getBoundingClientRect = () => rect(16, 100)
    hue.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 90 }))
    expect(el.getAttribute('value'), 'portal 态 hue pointerdown 提交改写色相').not.toBe(afterSv)

    // 拖拽态收尾（document 级 pointermove/up 监听随组件断连自清，这里显式收尾不留跨用例悬挂）
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
  })

  it('断连重连后外点关闭仍生效（outside-dismiss 随重连重挂）', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(inPortal(el)).toBe(true)

    el.remove()
    expect(portalHost(), '断连回收宿主').toBeNull()
    document.body.appendChild(el)
    expect(inPortal(el), '重连后按开态恢复').toBe(true)

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '重连后真外点仍关闭面板').toBe(false)
    expect(portalHost(), '关闭后会话回收').toBeNull()
  })

  // —— WebKit 焦点兜底：WebKit/Safari 点击按钮不移动焦点（macOS 平台惯例），面板打开后
  // 焦点仍在 body，trigger/panel 的 keydown 通道全部收不到——Esc 面板悬空不收。
  // document 级 keydown capture 补听（随 addOutsideDismiss 同生命周期挂/摘）。 ——
  it('开态焦点在 body 时 document 级 Esc 关闭面板，同一次 Esc 只派发一次 open-change', () => {
    const el = mount({ value: '#0b6cff' })
    const transitions: boolean[] = []
    el.addEventListener('oas-open-change', (e) => transitions.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)
    expect(document.activeElement, '前置：焦点在 body（WebKit 点击不聚焦形态）').toBe(document.body)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el), '焦点在 body 的 Esc 仍关闭面板').toBe(false)
    expect(transitions, '同一次 Esc 只派发一次 open-change（true→false，无重复 false）').toEqual([true, false])

    // 已关闭后再按 Esc：监听随面板关闭摘除，不再产生任何事件
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(transitions, '关闭态 Esc 不再派发').toEqual([true, false])
  })

  it('事件源在 trigger 的 Esc（capture 先于目标通道）同样只关一次：trigger/panel 原有通道不重复派发', () => {
    const el = mount({ value: '#0b6cff' })
    const transitions: boolean[] = []
    el.addEventListener('oas-open-change', (e) => transitions.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)

    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
    expect(isOpen(el), 'Esc 关闭').toBe(false)
    expect(transitions, 'document capture 与 trigger 通道同拍只派发一次 false').toEqual([true, false])
  })

  // —— Esc 层栈语义（对齐 overlay-stack 唯一收口点）：color-picker 开态压栈、关态释放，
  // 与底层模态层（此处以注入的模拟层代表 modal/drawer）逐层退出，一次 Esc 只关一层 ——
  it('压栈语义：底层模态层在下、color-picker 在上时 Esc 逐层退出（一次只关一层）', () => {
    let modalClosed = 0
    const releaseModal = pushEscapeLayer({
      name: 'modal-test',
      handle: () => {
        modalClosed++
        return true
      },
    })
    try {
      const el = mount({ value: '#0b6cff' })
      const transitions: boolean[] = []
      el.addEventListener('oas-open-change', (e) => transitions.push((e as CustomEvent).detail.open))
      trigger(el).click()
      expect(isOpen(el), '打开').toBe(true)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(isOpen(el), '第一次 Esc 只关 color-picker').toBe(false)
      expect(modalClosed, '底层模态层不被误关').toBe(0)
      expect(transitions, 'color-picker 只派发一次 open-change').toEqual([true, false])

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(modalClosed, '第二次 Esc 才轮到底层模态层').toBe(1)
    } finally {
      releaseModal()
    }
  })

  it('关闭态释放 Esc 层：不再吞后续 Esc（模拟层可正常收到）', () => {
    let modalClosed = 0
    const releaseModal = pushEscapeLayer({
      name: 'modal-test',
      handle: () => {
        modalClosed++
        return true
      },
    })
    try {
      const el = mount({ value: '#0b6cff' })
      trigger(el).click()
      expect(isOpen(el), '打开').toBe(true)
      trigger(el).click()
      expect(isOpen(el), '关闭（层已随关态释放）').toBe(false)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(modalClosed, '关闭态 color-picker 不挡底层模态层的 Esc').toBe(1)
    } finally {
      releaseModal()
    }
  })

  // —— 真实关闭才消费：开态 trigger/panel 通道 Esc 关闭时 preventDefault + stopPropagation
  //（文档级监听不再收到，底层 modal/drawer 不被连带）；IME 组合/已关闭时不消费 ——
  it('开态 trigger Esc 真实关闭时消费事件：preventDefault + stopPropagation（文档级监听不再收到）', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      trigger(el).dispatchEvent(e)
      expect(isOpen(el), 'Esc 关闭').toBe(false)
      expect(e.defaultPrevented, '真实关闭时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('开态 panel（hex 输入）Esc 真实关闭时消费事件；组合态不消费', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)
    // 面板双位置查找：默认 portal 态在宿主 shadow；portal=off 在组件 shadow
    const hexOf = (): HTMLInputElement =>
      (el.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]') ??
        portalHost()?.shadowRoot?.querySelector<HTMLInputElement>('[part="hex-input"]'))!
    const hex = hexOf()

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      hex.dispatchEvent(e)
      expect(isOpen(el), 'panel 通道 Esc 关闭').toBe(false)
      expect(e.defaultPrevented, '真实关闭时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])

      // 组合态：重开后 Esc 不消费不关闭（交还输入法取消组词）
      trigger(el).click()
      expect(isOpen(el), '重开').toBe(true)
      const ime = new KeyboardEvent('keydown', {
        key: 'Escape',
        isComposing: true,
        bubbles: true,
        composed: true,
        cancelable: true,
      })
      hexOf().dispatchEvent(ime)
      expect(isOpen(el), '组合态 Esc 不收起').toBe(true)
      expect(ime.defaultPrevented, '组合态不消费').toBe(false)
      expect(docSaw, '组合态事件未消费，仍传播到文档级（由 IME 取消组词）').toHaveLength(1)
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('inline 常驻模式不响应 document 级 Esc（面板保持常显、不派发 open-change）', () => {
    const el = mount({ value: '#9333ea', inline: '' })
    expect(panelEl(el)!.classList.contains('open'), 'inline 面板常显').toBe(true)
    const changes: unknown[] = []
    el.addEventListener('oas-open-change', (e) => changes.push(e))

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panelEl(el)!.classList.contains('open'), 'inline 面板保持常显').toBe(true)
    expect(changes, 'inline 不走 open 状态机，Esc 不派发 open-change').toEqual([])
  })

  it('断连重连后 document 级 Esc 兜底仍生效；二次断连后不再作用于已卸载组件（cleanup 随重连重新注册）', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)

    el.remove()
    document.body.appendChild(el)
    expect(isOpen(el), '重连后开态保持').toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el), '重连后 document 级 Esc 仍兜底关闭').toBe(false)

    // 重开再断连：监听已随二次断连 cleanup 摘除
    trigger(el).click()
    expect(isOpen(el), '重开').toBe(true)
    el.remove()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.body.appendChild(el)
    expect(isOpen(el), '二次断连后 document 级 Esc 不再关闭已卸载组件（监听已随 cleanup 摘除）').toBe(true)
  })

  // —— inline ↔ 非 inline 动态切换：inline 常驻显隐与 popup 开态状态机解耦 ——
  // inline 分支状态机须镜像 open 属性实际值（强置 true 会把「面板常显」误记为「popup 已
  // 开」），切回非 inline 时该路径无状态迁移、不经 syncPanelOpen：展开态监听（外点关闭 +
  // document 级 Esc 兜底）须在 update 内幂等补挂，否则 Esc/外点关闭整体失效。
  it('inline 期间宿主写 open 再移除 inline：面板照常展开且 Esc 可关（无迁移路径监听补挂）', () => {
    const el = mount({ value: '#0b6cff', inline: '' })
    el.setAttribute('open', '')
    expect(panelEl(el)!.classList.contains('open'), 'inline 面板常显').toBe(true)

    el.removeAttribute('inline')
    expect(inPortal(el), '切回非 inline 后按 open 搬入 portal').toBe(true)
    expect(panelEl(el)!.classList.contains('open'), '面板保持展开').toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el), '切回非 inline 后 document 级 Esc 收起面板（监听未挂时失效）').toBe(false)
    expect(inShadow(el), '收起后还原原位').toBe(true)
  })

  it('无迁移切回非 inline 的展开态外点关闭同样生效', () => {
    const el = mount({ value: '#0b6cff', inline: '' })
    el.setAttribute('open', '')
    el.removeAttribute('inline')
    expect(inPortal(el), '前置：切回非 inline 已搬入 portal').toBe(true)

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '切回非 inline 后真外点关闭（监听未挂时失效）').toBe(false)
    expect(portalHost(), '关闭后会话回收').toBeNull()
  })

  it('inline 无 open 直接移除 inline：面板收起且不派发幽灵 oas-open-change（.open 常显残留清除）', () => {
    const el = mount({ value: '#0b6cff', inline: '' })
    const changes: boolean[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail.open))

    el.removeAttribute('inline')
    expect(panelEl(el)!.classList.contains('open'), 'inline 常显残留 .open 清除').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(changes, 'inline 常显不等于 popup 开态，切回不派发幽灵 open-change').toEqual([])

    // 状态机未被污染：后续 trigger 打开照常（迁移路径派发一次 true）
    trigger(el).click()
    expect(isOpen(el), '后续 trigger 打开正常').toBe(true)
    expect(changes).toEqual([true])
  })

  it('inline open 断连重连后移除 inline：面板展开且外点可关（重连幂等重挂不叠）', () => {
    const el = mount({ value: '#0b6cff', inline: '', open: '' })
    el.remove()
    document.body.appendChild(el)
    expect(panelEl(el)!.classList.contains('open'), '重连后 inline 面板常显').toBe(true)

    el.removeAttribute('inline')
    expect(inPortal(el), '切回非 inline 后按 open 搬入 portal').toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '切回非 inline 后外点关闭（重连/切换路径监听须恢复）').toBe(false)
  })

  // —— IME 组合态守卫：输入法组合中的 Esc 用于取消组合，不收起面板（对齐 overlay-stack
  // 文档级 Esc 先例）；组合结束后的 Esc 照常走关闭通道 ——
  it('isComposing 的 document 级 Esc 不收起面板，组合结束后 Esc 照常收起', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }))
    expect(isOpen(el), '组合态 Esc 不收起面板').toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el), '非组合态 Esc 照常收起').toBe(false)
  })

  // 复审固化：isComposing 只守 document capture 不够——组合态 Esc 在 capture 早退后事件
  // 仍继续传播进 shadow 内目标通道（hex-input 冒泡到 panel、trigger 自身），这两处此前
  // 未判 isComposing 照常关面板（输入法取消组词被收面板打断）。目标通道与文档兜底同口径
  // 拦截：closeByKeyboard 入口统一判 e.isComposing，非组合 Esc 照常收起且只派发一次
  it('isComposing 的 Esc 自 hex-input（portal/原位）与 trigger 目标通道派发不收起面板；非组合 Esc 照常收起且只派发一次 open-change', () => {
    const el = mount({ value: '#0b6cff' })
    const transitions: boolean[] = []
    el.addEventListener('oas-open-change', (e) => transitions.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)

    // portal 态：hex 在 portal 宿主 shadow 内，keydown 冒泡至 panel 目标通道
    const hexPortal = portalHost()!.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]')!
    hexPortal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }),
    )
    expect(isOpen(el), '组合态 Esc（portal hex → panel 通道）不收起面板').toBe(true)

    // 原位态：hex 在组件 shadow 内（capture 早退后事件继续传播，原位通道同样须拦截）
    el.setAttribute('portal', 'off')
    expect(isOpen(el), '开态切 off 开态保持').toBe(true)
    const hexInPlace = el.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]')!
    hexInPlace.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }),
    )
    expect(isOpen(el), '组合态 Esc（原位 hex → panel 通道）不收起面板').toBe(true)

    // trigger 目标通道：组合态与 document capture 双路径一致拦截
    trigger(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, composed: true }),
    )
    expect(isOpen(el), '组合态 Esc（trigger 通道）不收起面板').toBe(true)
    expect(transitions, '组合期全程零 open-change').toEqual([true])

    // 非组合 Esc 照常收起（同一通道），capture + trigger 同拍只派发一次 false
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
    expect(isOpen(el), '非组合态 Esc 照常收起').toBe(false)
    expect(transitions, '关闭只派发一次 open-change').toEqual([true, false])
  })

  it('portal 态 hex 聚焦守卫：聚焦输入非法中间态时外部 update 不回写覆盖', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    const host = portalHost()!
    const hex = host.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]')!
    hex.focus()
    hex.value = 'zz'
    hex.dispatchEvent(new Event('input', { bubbles: true }))
    expect(hex.classList.contains('invalid'), '非法输入标红').toBe(true)
    expect(hex.getAttribute('aria-invalid')).toBe('true')

    // 聚焦中途外部改宿主属性触发 update：输入内容与 invalid 必须保留（portal 宿主内焦点判定）
    el.setAttribute('size', 'large')
    expect(hex.value, '聚焦中输入内容不被回写覆盖').toBe('zz')
    expect(hex.classList.contains('invalid'), '聚焦中 invalid 不被清除').toBe(true)
    expect(hex.getAttribute('aria-invalid')).toBe('true')

    // 失焦后 update 正常回写格式化值并清 invalid
    hex.blur()
    el.setAttribute('size', 'small')
    expect(hex.value, '失焦后回写格式化值').toBe('#0b6cff')
    expect(hex.classList.contains('invalid'), '失焦后 invalid 清除').toBe(false)
  })

  it('重连后再次断连：外点关闭与 resize 重定位不再作用于已卸载组件（cleanup 随重连重新注册）', () => {
    const el = mount({ value: '#0b6cff' })
    trigger(el).click()
    expect(isOpen(el), '打开').toBe(true)

    // 开态断连（cleanup 摘除全局监听）→ 重连（onReconnect 重挂监听并须重注册 cleanup）
    el.remove()
    document.body.appendChild(el)
    expect(isOpen(el), '重连后开态保持').toBe(true)

    // 监视重定位入口（own property 遮蔽原型方法）：resize 若仍作用于已卸载组件即泄漏
    let repositions = 0
    ;(el as unknown as { positionPanel: () => void }).positionPanel = () => {
      repositions++
    }

    // 重连半段先取证：resize 必须仍触发重定位（证明监听已随 onReconnect 重挂）。
    // 缺了这一步，下方「断连后为 0」无法区分「摘除生效」与「从未挂上」两种情形（恒真）。
    window.dispatchEvent(new Event('resize'))
    expect(repositions, '重连后 window resize 仍触发重定位（监听已恢复）').toBe(1)

    // 再次断连：基类清空 cleanupFns 后，重连注册的清理必须在本次断连再次执行
    el.remove()
    window.dispatchEvent(new Event('resize'))
    expect(repositions, '二次断连后 window resize 不再触发已卸载组件重定位（监听已随 cleanup 摘除）').toBe(1)

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '二次断连后 document 外点点击不再关闭已卸载组件（监听已随 cleanup 摘除）').toBe(true)
  })

  // —— 断连态挂监听泄漏守卫：断连（attributeChangedCallback 同步跑 update）时 update 的
  // 无迁移展开分支与 syncPanelOpen(true) 都会向 document 补挂监听——不再重连则监听与组件
  // 引用永久泄漏（探针实测断连组件仍响应 document 外点被摘 open）。未连接时只同步状态，
  // 重连由 onReconnect + 紧随的 update 在连接态补挂。——
  it('断连态移除 inline（无迁移展开分支）不挂全局监听：不再重连不响应外点/Esc，重连后恢复', () => {
    const el = mount({ value: '#0b6cff', inline: '', open: '' })
    expect(panelEl(el)!.classList.contains('open'), 'inline 面板常显').toBe(true)

    // 连接态对照：切回非 inline（无迁移路径监听补挂机制存活）→ 外点关闭正常
    el.removeAttribute('inline')
    expect(inPortal(el), '切回非 inline 按 open 搬入 portal').toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '连接态切回非 inline 后外点关闭正常（对照）').toBe(false)

    // 重演病灶路径：恢复 inline open → 断连 → 断连态移除 inline（不重连）
    el.setAttribute('inline', '')
    el.setAttribute('open', '')
    expect(panelEl(el)!.classList.contains('open'), 'inline 面板恢复常显').toBe(true)
    el.remove()
    el.removeAttribute('inline')
    expect(panelEl(el)!.classList.contains('open'), '断连态移除 inline 后面板仍标记展开（只同步状态）').toBe(true)

    // 不再重连：外点/Esc 均不作用于已卸载组件（监听未挂；修前在此外点会摘 open）
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el), '断连态不挂监听 → 外点/Esc 不作用于已卸载组件').toBe(true)
    expect(portalHost(), '断连态不建 portal 孤儿宿主').toBeNull()

    // 重连：onReconnect + update 按开态补挂，外点关闭恢复正常
    document.body.appendChild(el)
    expect(inPortal(el), '重连后按开态恢复会话').toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '重连后外点关闭恢复正常').toBe(false)
    expect(portalHost(), '关闭后会话回收').toBeNull()
  })

  it('断连态写 open（syncPanelOpen 迁移路径）不挂全局监听：不再重连不响应外点/Esc，重连后恢复', () => {
    const el = mount({ value: '#0b6cff', open: '' })
    expect(inPortal(el), '前置：按 open 搬入 portal').toBe(true)

    // 连接态对照：外点关闭 → 重开（监听经 syncPanelOpen 重挂）恢复开态
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '连接态外点关闭正常（对照）').toBe(false)
    trigger(el).click()
    expect(isOpen(el), '重开后开态保持（监听已重挂）').toBe(true)

    // 开态断连 → 断连态摘 open 再写 open（update 走 syncPanelOpen(true) 迁移路径）
    el.remove()
    el.removeAttribute('open')
    el.setAttribute('open', '')
    expect(panelEl(el)!.classList.contains('open'), '断连态写 open 面板仍标记展开').toBe(true)
    expect(portalHost(), '断连态 syncPanelOpen 不建 portal 孤儿宿主').toBeNull()

    // 不再重连：外点/Esc 均不作用于已卸载组件（监听未挂；修前 syncPanelOpen(true) 在断连态挂监听）
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(isOpen(el), '断连态不挂监听 → 外点/Esc 不作用于已卸载组件').toBe(true)

    // 重连：onReconnect + update 按开态补挂，外点关闭恢复正常
    document.body.appendChild(el)
    expect(inPortal(el), '重连后按开态恢复会话').toBe(true)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(isOpen(el), '重连后外点关闭恢复正常').toBe(false)
    expect(portalHost(), '关闭后会话回收').toBeNull()
  })

  it('portal="off" 原位 hex 聚焦守卫：组件 shadow 内聚焦时外部 update 不回写覆盖', () => {
    const el = mount({ value: '#0b6cff', portal: 'off' })
    trigger(el).click()
    const hex = el.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]')!
    hex.focus()
    hex.value = 'zz'
    hex.dispatchEvent(new Event('input', { bubbles: true }))
    expect(hex.classList.contains('invalid'), '非法输入标红').toBe(true)

    // 原位聚焦：hex 在组件 shadow 内，document.activeElement retarget 为宿主元素，
    // 须比对组件 shadow 的 activeElement 才能判出聚焦（输入内容与 invalid 必须保留）
    el.setAttribute('size', 'large')
    expect(hex.value, '原位聚焦中输入内容不被回写覆盖').toBe('zz')
    expect(hex.classList.contains('invalid'), '原位聚焦中 invalid 不被清除').toBe(true)

    hex.blur()
    el.setAttribute('size', 'small')
    expect(hex.value, '失焦后回写格式化值').toBe('#0b6cff')
    expect(hex.classList.contains('invalid'), '失焦后 invalid 清除').toBe(false)
  })

  it('嵌套其它组件 shadow 内（portal 会话为 null）hex 聚焦守卫：外部 update 不回写覆盖', () => {
    // 嵌套在外层组件 shadow 内时 portal 不搬出（getRootNode 非主文档）→ 面板原位、
    // portalSession 为 null：焦点判定只能走组件 shadow 的 activeElement
    const wrap = document.createElement('div')
    const wroot = wrap.attachShadow({ mode: 'open' })
    document.body.appendChild(wrap)
    const el = new OASColorPicker()
    el.setAttribute('value', '#0b6cff')
    wroot.appendChild(el)
    trigger(el).click()
    expect(sessionOf(el), '嵌套 shadow 内不建 portal 会话').toBeNull()
    expect(inShadow(el), '面板原位留在嵌套 shadow 内').toBe(true)

    const hex = el.shadowRoot!.querySelector<HTMLInputElement>('[part="hex-input"]')!
    hex.focus()
    hex.value = 'zz'
    hex.dispatchEvent(new Event('input', { bubbles: true }))
    expect(hex.classList.contains('invalid'), '非法输入标红').toBe(true)

    el.setAttribute('size', 'large')
    expect(hex.value, '嵌套 shadow 内聚焦中输入不被回写覆盖').toBe('zz')
    expect(hex.classList.contains('invalid'), '嵌套 shadow 内聚焦中 invalid 保留').toBe(true)

    hex.blur()
    el.setAttribute('size', 'small')
    expect(hex.value, '失焦后回写格式化值').toBe('#0b6cff')
  })

  it('渐变 stop 拖动抓取偏移扣除：按手柄内非中心点按下不跳位，拖动落点按抓取点平移', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE, portal: 'off' })
    trigger(el).click()
    const track = el.shadowRoot!.querySelector<HTMLElement>('.grad-track')!
    track.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 18, right: 100, bottom: 18, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    const stop0 = el.shadowRoot!.querySelector<HTMLElement>('.grad-stop')!

    // 按手柄内 +5px 处（手柄中心在 0px）：抓取偏移被扣除，按下瞬间不跳位
    stop0.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 9 }))
    expect(el.getAttribute('value'), '按下瞬间不跳位（抓取偏移扣除后落点 = 原位置）').toBe(GRAD_VALUE)

    // 指针拖到轨道 60px（60%）松开：扣 5px 抓取偏移 → 手柄中心落 55%
    document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 60, clientY: 9 }))
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(el.getAttribute('value'), '拖到 60% 扣 5px 抓取偏移 → 落点 55%').toContain('#0b6cff 55%')
  })

  it('端点手柄凸出轨道外侧按下不跳位：0%/100% 外侧 4px 按下 value 不变、不派发 change，继续拖动 1:1 跟手', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE, portal: 'off' })
    trigger(el).click()
    const track = el.shadowRoot!.querySelector<HTMLElement>('.grad-track')!
    track.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 18, right: 100, bottom: 18, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    let changes = 0
    el.addEventListener('oas-change', () => changes++)

    // 0% 手柄（宽 16px 居中于轨道 0px，左半 8px 凸出轨道外）：按凸出部 -4px
    // 病灶回归：按下落点用未夹取 pos 扣抓取偏移（恒等于原位置）；用已夹取 clampPos 会把
    // 负偏移反算成正位置 → 按下即跳位并污染 value/派发 change
    const stop0 = el.shadowRoot!.querySelector<HTMLElement>('.grad-stop')!
    stop0.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: -4, clientY: 9 }))
    expect(el.getAttribute('value'), '0% 外侧按下 value 不跳位').toBe(GRAD_VALUE)
    expect(changes, '0% 外侧按下不派发 change').toBe(0)

    // 继续 1:1 跟手：抓取偏移 -4px，指针到 60 → 手柄中心 64%
    document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 60, clientY: 9 }))
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(el.getAttribute('value'), '拖到 60% 扣 -4px 抓取偏移 → 手柄中心 64%').toContain('#0b6cff 64%')

    // 100% 手柄（中心在轨道 100px，右半 8px 凸出轨道外）：按凸出部 +4px（拖动提交过一次，取基线比增量）
    const baseline = changes
    const stop1 = el.shadowRoot!.querySelectorAll<HTMLElement>('.grad-stop')[1]!
    stop1.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 104, clientY: 9 }))
    expect(el.getAttribute('value'), '100% 外侧按下 value 不跳位（活动 stop 仍 100%）').toContain('#16a34a 100%')
    expect(changes, '100% 外侧按下同样不新增 change').toBe(baseline)
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
  })

  it('拖动会话窗口失焦（blur）收尾：拖动终结不再跟进、面板重定位冻结解除且 update 恢复自动重定位', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE, portal: 'off' })
    trigger(el).click()
    const track = el.shadowRoot!.querySelector<HTMLElement>('.grad-track')!
    track.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 18, right: 100, bottom: 18, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect

    // 进入渐变 stop 拖动会话（按下即挂起面板自动重定位）
    const stop0 = el.shadowRoot!.querySelector<HTMLElement>('.grad-stop')!
    stop0.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 9 }))
    expect(el.getAttribute('value'), '按下不跳位').toBe(GRAD_VALUE)

    let repositions = 0
    ;(el as unknown as { positionPanel: () => void }).positionPanel = () => {
      repositions++
    }

    // 会话挂起中：属性更新触发的自动重定位被冻结（update 管线跳过 positionPanel）
    el.setAttribute('size', 'large')
    expect(repositions, '拖动会话挂起面板自动重定位').toBe(0)

    // 窗口失焦（Alt+Tab / 系统级打断丢 pointerup）：拖动会话收尾并恢复一次重定位
    window.dispatchEvent(new Event('blur'))
    expect(repositions, 'blur 收尾恢复一次面板重定位（冻结解除）').toBe(1)

    // 会话已终结：后续 pointermove / pointerup 不再改写 value（dragging 已复位）。
    // pointerup 用 pointerType=mouse 的 PointerEvent：只驱动 designer 的收尾监听，
    // 不命中外点关闭的 coarse 触屏 pointerup 桥（面板保持开态供末尾 update 断言）
    document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 9 }))
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }))
    expect(el.getAttribute('value'), 'blur 后拖动终结，pointermove/up 不再改值').toBe(GRAD_VALUE)

    // 冻结已解除：后续属性更新恢复自动重定位（panelRepositionSuspended 已复位 false）
    el.setAttribute('size', 'small')
    expect(repositions, '拖动终结后 update 恢复自动重定位').toBe(2)
  })

  it('拖动中收到 buttons=0 的指针移动（上游 pointerup 丢失）会话立即收尾：后续移动/松开不再改值', () => {
    const el = mount({ mode: 'gradient', value: GRAD_VALUE, portal: 'off' })
    trigger(el).click()
    const track = el.shadowRoot!.querySelector<HTMLElement>('.grad-track')!
    track.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 18, right: 100, bottom: 18, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect

    const stop0 = el.shadowRoot!.querySelector<HTMLElement>('.grad-stop')!
    stop0.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 9 }))

    // 真实指针事件 buttons 已归零（窗口外松手 / Alt+Tab 丢 pointerup）：兜底收尾拖动会话
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 50, clientY: 9, buttons: 0 }))
    // 会话应已终结：再来的移动/松开不再生效
    document.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 80, clientY: 9 }))
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(el.getAttribute('value'), 'buttons=0 移动即收尾，后续移动/松开不改值').toBe(GRAD_VALUE)
  })
})
