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
    // 焦点通道：happy-dom 对「同文档搬移焦点元素的祖先」会丢失 activeElement（环境限制；
    // 真实浏览器的规范行为是同文档搬移保留焦点）——这里断言迁移后的宿主子树仍可正常聚焦，
    // 「迁移不丢焦点」的真实引擎锁定见 qa-regression/overlay-fullscreen.spec.ts
    input.focus()
    expect(document.activeElement, '迁移后焦点通道可用').toBe(input)

    setFullscreenElement(null)
    document.dispatchEvent(new Event('fullscreenchange'))
    expect(s.host.parentElement, '退出全屏宿主回归 body').toBe(document.body)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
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
})
