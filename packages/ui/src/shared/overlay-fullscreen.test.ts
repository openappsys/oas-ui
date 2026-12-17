import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { getFullscreenElement, resolveDefaultPortalTarget } from './overlay-fullscreen.js'
import { mountOverlayPortal, type OverlayPortalSession } from './overlay-portal.js'
import { setConfigContextAnchor, clearConfigContextAnchor } from '@oas-ui/core/config-context'

/**
 * 浮层 Fullscreen 适配单测：挂载目标全屏感知 + fullscreenchange 无损迁移 + 幽灵浮层防御。
 * happy-dom 无 Fullscreen API——用实例属性覆写（configurable + delete 还原）模拟全屏状态。
 */

/** 模拟进入全屏：覆写 document 自身属性（原型 getter 语义可在 afterEach delete 还原） */
function setFullscreenElement(el: Element | null): void {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el })
}
/** 模拟 Safari 旧版前缀通道 */
function setWebkitFullscreenElement(el: Element | null): void {
  Object.defineProperty(document, 'webkitFullscreenElement' as string, { configurable: true, value: el })
}
function clearFullscreenState(): void {
  delete (document as unknown as { fullscreenElement?: unknown }).fullscreenElement
  delete (document as unknown as { webkitFullscreenElement?: unknown }).webkitFullscreenElement
}

/** 组装受测组件骨架：owner（自定义元素语义用 div 承载 shadow）+ shadow 内面板 */
function rig(style = '.panel { color: red; }') {
  const owner = document.createElement('div')
  const shadow = owner.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${style}</style><div class="panel" part="panel"><span class="row">选项</span></div>`
  document.body.appendChild(owner)
  const panel = shadow.querySelector<HTMLElement>('.panel')!
  return { owner, shadow, panel, style }
}

describe('shared/overlay-fullscreen', () => {
  let sessions: OverlayPortalSession[] = []

  beforeEach(() => {
    sessions = []
  })

  afterEach(() => {
    for (const s of sessions) s.destroy()
    sessions = []
    clearFullscreenState()
    document.body.innerHTML = ''
  })

  // —— getFullscreenElement：标准 + webkit 前缀通道，仅 HTMLElement（SVG 全屏视为无全屏）——

  it('无全屏：fullscreenElement 未定义/为 null → null', () => {
    expect(getFullscreenElement()).toBeNull()
    setFullscreenElement(null)
    expect(getFullscreenElement()).toBeNull()
  })

  it('标准通道：document.fullscreenElement 为 HTMLElement 时原样返回', () => {
    const fs = document.createElement('div')
    setFullscreenElement(fs)
    expect(getFullscreenElement()).toBe(fs)
  })

  it('webkit 兜底：fullscreenElement 空时读 webkitFullscreenElement', () => {
    const fs = document.createElement('div')
    setFullscreenElement(null)
    setWebkitFullscreenElement(fs)
    expect(getFullscreenElement()).toBe(fs)
  })

  it('SVG 全屏元素回退 null（SVGSVGElement 不在 HTMLElement 链上）', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    setFullscreenElement(svg)
    expect(getFullscreenElement()).toBeNull()
  })

  it('跨 realm：iframe 传入的 doc 其元素来自别的 realm，经该 document 所属 realm 的 HTMLElement 判定接受', () => {
    // 桩：另一 realm 的 HTMLElement 构造器与其实例——全局 instanceof HTMLElement 对它必然
    // 为 false（跨 realm 原型链不同），只有按 doc.defaultView.HTMLElement 判定才正确接受
    class FakeRealmHTMLElement {}
    const fakeEl = Object.create(FakeRealmHTMLElement.prototype) as unknown as HTMLElement
    expect(fakeEl instanceof HTMLElement, '前置：全局 instanceof 对跨 realm 元素失真').toBe(false)
    const fakeDoc = {
      fullscreenElement: fakeEl,
      defaultView: { HTMLElement: FakeRealmHTMLElement },
    } as unknown as Document
    expect(getFullscreenElement(fakeDoc), '按所属 realm 构造器判定：跨 realm 元素正确接受').toBe(fakeEl)
  })

  it('无 defaultView 的极端环境：退回 nodeType + DOM 接口结构判定（有 getBoundingClientRect 的元素节点接受，裸对象拒绝）', () => {
    const structural = { nodeType: 1, getBoundingClientRect: () => ({}) } as unknown as HTMLElement
    const noView = { fullscreenElement: structural, defaultView: null } as unknown as Document
    expect(getFullscreenElement(noView), '结构通道：元素节点且具备 DOM 接口即接受').toBe(structural)
    const bare = { nodeType: 1 } as unknown as HTMLElement
    const noViewBare = { fullscreenElement: bare, defaultView: null } as unknown as Document
    expect(getFullscreenElement(noViewBare), '结构通道：无 DOM 接口的裸对象拒绝').toBeNull()
  })

  it('显式 doc 参数生效（不经全局 document）', () => {
    const fs = document.createElement('div')
    setFullscreenElement(fs)
    expect(getFullscreenElement(document)).toBe(fs)
  })

  // —— resolveDefaultPortalTarget：owner 在全屏逻辑子树内才挂入 fs，否则回落 body ——

  it('无全屏回落 document.body', () => {
    const { owner } = rig()
    expect(resolveDefaultPortalTarget(owner)).toBe(document.body)
  })

  it('owner 在全屏元素子树内返回 fs', () => {
    const { owner } = rig()
    const fs = document.createElement('div')
    fs.appendChild(owner)
    document.body.appendChild(fs)
    setFullscreenElement(fs)
    expect(resolveDefaultPortalTarget(owner)).toBe(fs)
  })

  it('owner 跨 shadow 在全屏元素内返回 fs（fs > wrapper > shadowRoot > owner）', () => {
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    const wrapper = document.createElement('div')
    fs.appendChild(wrapper)
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel"></div>'
    wrapper.attachShadow({ mode: 'open' }).appendChild(owner)
    setFullscreenElement(fs)
    expect(resolveDefaultPortalTarget(owner), 'ShadowRoot.host 跨界判定不失真').toBe(fs)
  })

  it('owner 经 portal 锚点逻辑在全屏元素内返回 fs（物理链已断仍归属 fs）', () => {
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    // A 在 fs 内；其 portal 宿主 H 物理挂在 body（锚点 H → A）；B 是 H 内桥接内容、自身也是浮层 owner
    const a = document.createElement('div')
    fs.appendChild(a)
    const h = document.createElement('div')
    document.body.appendChild(h)
    setConfigContextAnchor(h, a)
    const b = document.createElement('div')
    const bshadow = b.attachShadow({ mode: 'open' })
    bshadow.innerHTML = '<div class="panel"></div>'
    h.appendChild(b)
    try {
      setFullscreenElement(fs)
      expect(resolveDefaultPortalTarget(b), '锚点跳回 A 后命中 fs（物理链 body 查不到）').toBe(fs)
    } finally {
      clearConfigContextAnchor(h)
    }
  })

  it('owner 在全屏子树外回落 body（页外挂入 fs 会产生幽灵浮层，防御位）', () => {
    const { owner } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    setFullscreenElement(fs)
    expect(resolveDefaultPortalTarget(owner), 'owner 在 fs 外：不挂入 fs').toBe(document.body)
  })

  it('SVG 全屏元素回落 body', () => {
    const { owner } = rig()
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    document.body.appendChild(svg)
    owner.appendChild(svg)
    setFullscreenElement(svg)
    expect(resolveDefaultPortalTarget(owner)).toBe(document.body)
  })

  it('fullscreenElement 即 body 时回落 body', () => {
    const { owner } = rig()
    setFullscreenElement(document.body)
    expect(resolveDefaultPortalTarget(owner)).toBe(document.body)
  })

  it('fs 即 owner 自身（有 shadowRoot）：返回 owner.shadowRoot（挂 owner light DOM 会被无默认 slot 的 shadow 吞掉不渲染）', () => {
    const { owner, shadow } = rig()
    setFullscreenElement(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(shadow)
  })

  it('fs 即 owner 自身（无 shadowRoot）：返回 owner（普通元素 light DOM 可渲染）', () => {
    const owner = document.createElement('div')
    document.body.appendChild(owner)
    setFullscreenElement(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(owner)
  })

  // —— mountOverlayPortal 集成：缺省目标全屏感知、显式 target 不劫持 ——

  it('全屏内 owner：缺省挂载目标为全屏元素（面板不被全屏渲染屏蔽）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    setFullscreenElement(fs)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(fs)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
  })

  it('全屏子树外 owner：仍挂 body（不产生页外幽灵宿主）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    setFullscreenElement(fs)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(document.body)
  })

  it('显式 target 不被全屏劫持（append-to / 自定义容器语义）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    setFullscreenElement(fs)
    const target = document.createElement('section')
    document.body.appendChild(target)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, target })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(target)
  })

  it('fs 即 owner（有 shadowRoot）：宿主挂进 owner shadow（parentElement 为 null，parentNode 为 ShadowRoot）', () => {
    const { owner, shadow, panel, style } = rig()
    setFullscreenElement(owner)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.parentNode, '宿主挂进 owner 自身 shadow（否则被无默认 slot 的 shadow 吞掉不渲染）').toBe(shadow)
    expect(s.host.parentElement).toBeNull()
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
  })

  it('宿主挂进 owner light DOM（如 append-to=owner）：:scope > * 桥接不自吞不抛错（C-1 防御）', () => {
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel"></div>'
    document.body.appendChild(owner)
    const label = document.createElement('span')
    label.setAttribute('slot', 'h')
    owner.appendChild(label)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    // 旧实现：host 挂进 owner light DOM 后 `:scope > *` 遍历 owner.childNodes 命中 host 自身
    // → host.appendChild(host) 抛 DOMException 且留半挂载现场（账本/监听泄漏）
    let s: OverlayPortalSession | null = null
    expect(() => {
      s = mountOverlayPortal({ component: 'demo', style: '', panel, owner, target: owner, slotSelector: ':scope > *' })
    }, '挂载不因宿主自吞抛错').not.toThrow()
    sessions.push(s!)
    expect(s!.host.parentNode, '宿主仍在 owner light DOM（未被搬进自身）').toBe(owner)
    expect(s!.host.contains(label), 'owner 其余子节点正常桥接').toBe(true)
    s!.destroy()
    expect(shadow.contains(panel), 'destroy 还原正常').toBe(true)
    expect(document.querySelector('[data-oas-demo-portal]'), '异常路径不留半挂载宿主').toBeNull()
  })

  // —— fullscreenchange 动态迁移：开态会话 retarget 无损迁移，不销毁会话 ——

  it('fullscreenchange：开态会话无损迁入全屏元素（宿主引用/面板/桥接/焦点保持），退出回 body', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    // 桥接 light 节点 + 焦点载体（retarget 物理迁移不得丢）
    const input = document.createElement('input')
    owner.appendChild(input)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(document.body)
    input.focus()
    expect(document.activeElement).toBe(input)

    setFullscreenElement(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '宿主挂载点迁入全屏元素').toBe(fs)
    expect(s.host.shadowRoot!.contains(panel), '面板引用不变（会话未销毁重建）').toBe(true)
    expect(s.host.contains(input), '桥接节点不还原不重挂').toBe(true)
    // 焦点保持（I-1）：同文档搬移 shadow host 会把焦点重置到 body（Chromium 实测行为，非规范
    // 保留）——retarget 搬移前记录宿主子树内的深活动元素，搬移后焦点掉为 body/documentElement
    // 且快照仍连接时经 focus(preventScroll) 恢复
    expect(document.activeElement, '搬移丢焦后经快照恢复原控件').toBe(input)

    setFullscreenElement(null)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '退出全屏宿主回归 body').toBe(document.body)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    expect(document.activeElement, '退出方向迁移同样保焦点').toBe(input)
  })

  it('fs 即 owner：动态迁移挂进 owner.shadowRoot（先开浮层再切全屏到 el）', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(document.body)
    setFullscreenElement(owner)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentNode, '迁移目标为 owner 自身 shadow（非 owner light DOM 自吞形态）').toBe(shadow)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    setFullscreenElement(null)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '退出回 body').toBe(document.body)
  })

  it('引擎在事件前移交焦点（portal 面板物理链在子树外）：迁移按最近 portal 内焦点兜底恢复', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    fs.setAttribute('tabindex', '-1')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    const input = document.createElement('input')
    owner.appendChild(input)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    input.focus()
    expect(document.activeElement).toBe(input)
    // 模拟全屏引擎 focusing steps：fullscreenchange 派发前把焦点移交全屏元素——portal 面板
    // 物理链不在全屏子树内被判越界，retarget 快照取不到原控件，按 focusin 跟踪通道兜底
    fs.focus()
    expect(document.activeElement, '前置：引擎已吞焦点').toBe(fs)
    setFullscreenElement(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(fs)
    expect(document.activeElement, '迁移后按最近 portal 内焦点恢复').toBe(input)
    // 退出方向：引擎退出同样可能先动焦点，兜底通道一致生效
    setFullscreenElement(null)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(document.body)
    expect(document.activeElement, '退出迁移后焦点保持原控件').toBe(input)
  })

  it('影子内焦点：快照与兜底恢复覆盖宿主 shadow 内深活动元素（Node.contains 不跨 shadow）', () => {
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel" part="panel"><button class="act">选项</button></div>'
    document.body.appendChild(owner)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const fs = document.createElement('div')
    fs.setAttribute('tabindex', '-1')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner })!
    sessions.push(s)
    const btn = panel.querySelector<HTMLElement>('.act')!
    btn.focus()
    expect(s.host.shadowRoot!.activeElement, '前置：深焦点在宿主 shadow 内').toBe(btn)
    // 引擎吞焦模拟：fullscreenchange 派发前焦点已移交全屏元素——快照通道失效，按
    // focusin 跟踪（影子感知包含判定）兜底恢复
    fs.focus()
    setFullscreenElement(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(fs)
    expect(s.host.shadowRoot!.activeElement, '宿主 shadow 内焦点恢复').toBe(btn)
    setFullscreenElement(null)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(document.body)
    expect(s.host.shadowRoot!.activeElement, '退出迁移影子内焦点保持').toBe(btn)
  })

  it('用户已主动聚焦宿主外控件：迁移不抢焦（兜底仅限引擎重置/移交情形）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    const input = document.createElement('input')
    owner.appendChild(input)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: ':scope > *' })!
    sessions.push(s)
    // 时序还原缺陷现场：下拉打开时焦点在面板内（进入兜底跟踪）→ 用户主动聚焦全屏容器内的
    // 其他按钮（跟踪值不覆盖——只在焦点落进宿主子树时记录）→ 进出全屏触发迁移
    input.focus()
    expect(document.activeElement).toBe(input)
    const btn = document.createElement('button')
    btn.setAttribute('tabindex', '-1')
    fs.appendChild(btn)
    btn.focus()
    expect(document.activeElement, '前置：用户已聚焦宿主外控件').toBe(btn)
    setFullscreenElement(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '迁移照常执行').toBe(fs)
    expect(document.activeElement, '用户主动聚焦的控件不被抢回面板').toBe(btn)
    setFullscreenElement(null)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(document.body)
    expect(document.activeElement, '退出迁移同样不抢焦').toBe(btn)
  })

  it('webkitfullscreenchange 同样触发迁移（Safari 旧版事件通道）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    setFullscreenElement(fs)
    document.dispatchEvent(new Event('webkitfullscreenchange'))
    expect(s.host.parentElement).toBe(fs)
  })

  it('显式 target 会话不参与迁移（尊重调用方挂载点），且不为它常驻全屏监听', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    setFullscreenElement(fs)
    const target = document.createElement('section')
    document.body.appendChild(target)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, target })!
    sessions.push(s)
    expect(
      addSpy.mock.calls.some((call: unknown[]) => String(call[0]) === 'fullscreenchange'),
      '纯显式 target 页面不启动全屏监听（零常驻开销）',
    ).toBe(false)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '显式 target 不迁移').toBe(target)
    addSpy.mockRestore()
  })

  it('owner 在全屏外的会话不迁移（宿主留 body，防幽灵）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    setFullscreenElement(fs)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(document.body)
  })

  it('嵌套 shadow 宿主（owner 根节点非 document）：迁移照常生效', () => {
    const outer = document.createElement('div')
    document.body.appendChild(outer)
    const inner = document.createElement('div')
    const innerRoot = inner.attachShadow({ mode: 'open' })
    outer.appendChild(inner)
    const { owner, panel, style } = rig()
    innerRoot.appendChild(owner)
    expect(owner.getRootNode() !== document, '前置：owner 在嵌套 shadow 内').toBe(true)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(document.body)
    setFullscreenElement(outer)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '跨 shadow owner 的会话照常迁入全屏元素').toBe(outer)
  })

  it('监听生命周期：首个会话挂载启动、末会话 destroy 断开（成对启停零常驻）', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    const added = addSpy.mock.calls.map((call: unknown[]) => String(call[0]))
    expect(added, '标准事件通道已挂').toContain('fullscreenchange')
    expect(added, '前缀事件通道已挂').toContain('webkitfullscreenchange')
    s.destroy()
    const removed = removeSpy.mock.calls.map((call: unknown[]) => String(call[0]))
    expect(removed, '末会话销毁断开标准通道').toContain('fullscreenchange')
    expect(removed, '末会话销毁断开前缀通道').toContain('webkitfullscreenchange')
    addSpy.mockRestore()
    removeSpy.mockRestore()
  })

  it('末会话 destroy 后全屏变化不再迁移任何会话（监听确已摘除）', () => {
    const { owner, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.destroy()
    // 监听已断：派发事件不得命中任何账本（无会话可迁移，更不得抛错）
    setFullscreenElement(fs)
    expect(() => document.dispatchEvent(new Event('fullscreenchange'))).not.toThrow()
    expect(panel.isConnected, '面板已还原在 owner shadow').toBe(true)
  })

  it('迁移后 destroy：迁移态回收不残留（面板还原、宿主移除）', () => {
    const { owner, shadow, panel, style } = rig()
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    fs.appendChild(owner)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    setFullscreenElement(fs)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement).toBe(fs)
    s.destroy()
    expect(shadow.contains(panel), '面板还原 owner shadow').toBe(true)
    expect(s.host.isConnected, '宿主移除无孤儿').toBe(false)
  })

  // —— 嵌套浮层归属：owner 位于打开的顶层宿主（<dialog data-oas-top-layer-host>）逻辑子树内 ——

  /** 建一个打开的顶层 dialog 宿主（模拟 showModal 后的 open 状态） */
  function topLayerHost(): HTMLDialogElement {
    const dlg = document.createElement('dialog')
    dlg.setAttribute('data-oas-top-layer-host', '')
    dlg.setAttribute('open', '')
    document.body.appendChild(dlg)
    return dlg
  }

  it('owner 在打开的顶层宿主子树内：默认挂载目标返回该顶层宿主（不被原生模态 inert 屏蔽）', () => {
    const dlg = topLayerHost()
    const { owner } = rig()
    dlg.appendChild(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(dlg)
  })

  it('owner 经 portal 锚点逻辑归属顶层宿主（物理链已断仍归入 dialog）', () => {
    const dlg = topLayerHost()
    const a = document.createElement('div')
    dlg.appendChild(a)
    const h = document.createElement('div')
    document.body.appendChild(h)
    setConfigContextAnchor(h, a)
    const b = document.createElement('div')
    h.appendChild(b)
    try {
      expect(resolveDefaultPortalTarget(b)).toBe(dlg)
    } finally {
      clearConfigContextAnchor(h)
    }
  })

  it('顶层宿主未打开（open 缺席）：不归属，回落 body', () => {
    const dlg = document.createElement('dialog')
    dlg.setAttribute('data-oas-top-layer-host', '')
    document.body.appendChild(dlg)
    const { owner } = rig()
    dlg.appendChild(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(document.body)
  })

  it('顶层宿主优先于全屏：dialog 位于全屏元素内时嵌套浮层仍归入 dialog（挂 fs 会越出顶层）', () => {
    const fs = document.createElement('div')
    document.body.appendChild(fs)
    const dlg = topLayerHost()
    fs.appendChild(dlg)
    const { owner } = rig()
    dlg.appendChild(owner)
    setFullscreenElement(fs)
    expect(resolveDefaultPortalTarget(owner)).toBe(dlg)
  })

  it('嵌套顶层宿主：取最近的顶层宿主（内层 dialog 内 owner 归内层）', () => {
    const outer = topLayerHost()
    const inner = topLayerHost()
    outer.appendChild(inner)
    const { owner } = rig()
    inner.appendChild(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(inner)
  })

  // —— 非模态 popover 顶层宿主（<div popover="manual" data-oas-top-layer-host>，无 dialog.open）——

  /** 建一个 popover 顶层宿主，并桩定 :popover-open 匹配结果（happy-dom 不实现该伪类状态） */
  function popoverTopLayerHost(open: boolean): HTMLElement {
    const el = document.createElement('div')
    el.setAttribute('popover', 'manual')
    el.setAttribute('data-oas-top-layer-host', '')
    const origMatches = el.matches.bind(el)
    el.matches = ((sel: string) => (sel === ':popover-open' ? open : origMatches(sel))) as typeof el.matches
    document.body.appendChild(el)
    return el
  }

  it('owner 在打开的非模态 popover 顶层宿主子树内：默认挂载目标返回该 popover 宿主', () => {
    const pop = popoverTopLayerHost(true)
    const { owner } = rig()
    pop.appendChild(owner)
    expect(typeof (pop as HTMLDialogElement).open, '前置：div 无 boolean open 属性').toBe('undefined')
    expect(resolveDefaultPortalTarget(owner)).toBe(pop)
  })

  it('非模态 popover 顶层宿主已关闭（:popover-open 不匹配）：不归属，回落 body', () => {
    const pop = popoverTopLayerHost(false)
    const { owner } = rig()
    pop.appendChild(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(document.body)
  })

  it('选择器引擎不支持 :popover-open 伪类（matches 抛错）：按打开态处理归入该宿主', () => {
    const pop = popoverTopLayerHost(true)
    const origMatches = pop.matches.bind(pop)
    pop.matches = ((sel: string) => {
      if (sel === ':popover-open') throw new DOMException('Unsupported pseudo-class', 'SyntaxError')
      return origMatches(sel)
    }) as typeof pop.matches
    const { owner } = rig()
    pop.appendChild(owner)
    expect(resolveDefaultPortalTarget(owner)).toBe(pop)
  })

  it('多层嵌套非模态 popover 顶层宿主 A → B：B 内 owner 归 B，A 内（B 外）owner 归 A', () => {
    const outer = popoverTopLayerHost(true)
    const inner = popoverTopLayerHost(true)
    outer.appendChild(inner)
    const outerChild = rig().owner
    outer.appendChild(outerChild)
    const innerChild = rig().owner
    inner.appendChild(innerChild)
    expect(resolveDefaultPortalTarget(innerChild)).toBe(inner)
    expect(resolveDefaultPortalTarget(outerChild)).toBe(outer)
  })
})
