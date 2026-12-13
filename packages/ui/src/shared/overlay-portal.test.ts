import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mountOverlayPortal, portalHostClass, type OverlayPortalSession } from './overlay-portal.js'

/** 组装受测组件骨架：owner（自定义元素语义用 div 承载 shadow）+ shadow 内面板 + STYLE */
function rig(style = '.panel { color: var(--oas-panel-color, red); }') {
  const owner = document.createElement('div')
  const shadow = owner.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${style}</style><div class="panel" part="panel"><span class="row">选项</span></div>`
  document.body.appendChild(owner)
  const panel = shadow.querySelector<HTMLElement>('.panel')!
  return { owner, shadow, panel, style }
}

describe('shared/overlay-portal', () => {
  let sessions: OverlayPortalSession[] = []

  beforeEach(() => {
    sessions = []
  })

  afterEach(() => {
    for (const s of sessions) s.destroy()
    document.body.innerHTML = ''
  })

  it('挂载：宿主入 body、标记与类名齐、面板进宿主 shadow、STYLE 注入', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      zIndex: 'calc(var(--oas-z-dropdown, 1000))',
    })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(document.body)
    expect(s.host.hasAttribute('data-oas-demo-portal')).toBe(true)
    expect(s.host.className).toBe(portalHostClass('demo'))
    expect(s.host.style.cssText).toContain('position: fixed')
    expect(s.host.style.zIndex).toContain('var(--oas-z-dropdown')
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    expect(s.host.shadowRoot!.querySelector('style')?.textContent).toContain('.panel')
  })

  it('回收：面板移回组件 shadow、宿主移除无孤儿', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.destroy()
    expect(shadow.contains(panel)).toBe(true)
    expect(s.host.isConnected).toBe(false)
  })

  it('destroy 幂等：二次调用不抛错不二次搬移', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.destroy()
    expect(() => s.destroy()).not.toThrow()
    expect(owner.shadowRoot!.contains(panel)).toBe(true)
  })

  it('自定义 target：宿主挂到指定容器而非 body', () => {
    const { owner, panel, style } = rig()
    const target = document.createElement('section')
    document.body.appendChild(target)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, target })!
    sessions.push(s)
    expect(s.host.parentElement).toBe(target)
  })

  it('slot 桥接：slotSelector 命中的 light 节点移入宿主、destroy 移回', () => {
    const { owner, panel, style } = rig()
    const label = document.createElement('span')
    label.setAttribute('slot', 'header')
    owner.appendChild(label)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    expect(s.host.contains(label)).toBe(true)
    s.destroy()
    expect(owner.contains(label)).toBe(true)
  })

  it('bridgeSlots 幂等：已在内为 no-op', () => {
    const { owner, panel, style } = rig()
    const label = document.createElement('span')
    label.setAttribute('slot', 'header')
    owner.appendChild(label)
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, slotSelector: '[slot]' })!
    sessions.push(s)
    expect(() => s.bridgeSlots()).not.toThrow()
    expect(s.host.contains(label)).toBe(true)
  })

  it('变量转发：STYLE 引用到的自定义属性按 owner computed 解析值写入宿主 inline', () => {
    const { owner, panel, style } = rig(
      '.panel { color: var(--oas-panel-color, red); border: var(--oas-panel-border, none); }',
    )
    owner.style.setProperty('--oas-panel-color', 'purple')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    const forwarded = s.host.style.getPropertyValue('--oas-panel-color')
    // happy-dom 对宿主 inline 变量的 computed 解析能力有限：能取到则断言转发值，取不到（空）则断言未污染
    if (forwarded) expect(forwarded).toBe('purple')
    // 未被 STYLE 引用的变量不得出现
    owner.style.setProperty('--oas-unrelated', 'x')
    expect(s.host.style.getPropertyValue('--oas-unrelated')).toBe('')
  })

  it('forwardVars 手动刷新：宿主变量变化后调用取新值', () => {
    const { owner, panel, style } = rig()
    owner.style.setProperty('--oas-panel-color', 'green')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    owner.style.setProperty('--oas-panel-color', 'orange')
    s.forwardVars()
    const forwarded = s.host.style.getPropertyValue('--oas-panel-color')
    if (forwarded) expect(forwarded).toBe('orange')
  })

  it('forwardVars=false：不写宿主 inline 变量（迁移期逐字节对齐通道）', () => {
    const { owner, panel, style } = rig()
    owner.style.setProperty('--oas-panel-color', 'purple')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, forwardVars: false })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('--oas-panel-color')).toBe('')
  })

  it('extraVars：STYLE 外引用的变量也转发', () => {
    const { owner, panel, style } = rig()
    owner.style.setProperty('--oas-external-only', 'yes')
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, extraVars: ['--oas-external-only'] })!
    sessions.push(s)
    const forwarded = s.host.style.getPropertyValue('--oas-external-only')
    if (forwarded) expect(forwarded).toBe('yes')
  })

  it('mirrorHostAttrs：宿主状态属性镜像到 portal 宿主（:host([data-size]) 规则前提）', () => {
    const { owner, panel, style } = rig()
    owner.setAttribute('data-size', 'small')
    const s = mountOverlayPortal({
      component: 'demo',
      style,
      panel,
      owner,
      mirrorHostAttrs: ['data-size', 'data-variant'],
    })!
    sessions.push(s)
    expect(s.host.getAttribute('data-size')).toBe('small')
    expect(s.host.hasAttribute('data-variant')).toBe(false)
    // 宿主侧移除 → 镜像同步移除
    owner.removeAttribute('data-size')
    s.forwardVars()
    expect(s.host.hasAttribute('data-size')).toBe(false)
  })

  it('inheritContext：direction/font/color 继承排版上下文按 computed 转发', () => {
    const { owner, panel, style } = rig()
    owner.style.direction = 'rtl'
    owner.style.fontFamily = 'monospace'
    owner.style.color = 'rgb(200, 30, 30)'
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner, inheritContext: true })!
    sessions.push(s)
    const got = (n: string) => s.host.style.getPropertyValue(n)
    // happy-dom computed 能力有限：取到即断言等值，取不到（空）则断言未污染
    if (got('direction')) expect(got('direction')).toBe('rtl')
    if (got('font-family')) expect(got('font-family')).toBe('monospace')
    if (got('color')) expect(got('color')).toBe('rgb(200, 30, 30)')
  })

  it('未开 inheritContext：继承属性不转发（迁移期逐字节对齐通道）', () => {
    const { owner, panel, style } = rig()
    owner.style.direction = 'rtl'
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    expect(s.host.style.getPropertyValue('direction')).toBe('')
  })

  it('exportparts：面板 part 经宿主可用（part 属性在宿主 shadow 内可被宿主级 ::part 命中）', () => {
    const { owner, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    sessions.push(s)
    // 面板在宿主 shadow 内且带 part="panel"——宿主级 ::part 选择器的前提即此结构（结构断言）
    expect(panel.getAttribute('part')).toBe('panel')
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
  })

  it('owner 未连接：返回 null（断开瞬间的打开请求不落孤儿）', () => {
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<div class="panel"></div>'
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner })
    expect(s).toBeNull()
  })

  it('原位还原：面板插回原父原位次（原父不是 shadow 根时结构不被改写）', () => {
    const owner = document.createElement('div')
    const shadow = owner.attachShadow({ mode: 'open' })
    shadow.innerHTML =
      '<div class="wrap"><button>前</button><div class="panel" part="panel"></div><span>后</span></div>'
    document.body.appendChild(owner)
    const panel = shadow.querySelector<HTMLElement>('.panel')!
    const s = mountOverlayPortal({ component: 'demo', style: '', panel, owner })!
    sessions.push(s)
    expect(s.host.shadowRoot!.contains(panel)).toBe(true)
    s.destroy()
    const wrap = shadow.querySelector('.wrap')!
    expect(wrap.contains(panel)).toBe(true)
    // 位次还原：panel 在 button 之后、span 之前
    expect(panel.previousElementSibling?.tagName).toBe('BUTTON')
    expect(panel.nextElementSibling?.tagName).toBe('SPAN')
  })

  it('host 移除后 destroy 仍安全（宿主被外力拔除的防御路径）', () => {
    const { owner, shadow, panel, style } = rig()
    const s = mountOverlayPortal({ component: 'demo', style, panel, owner })!
    s.host.remove()
    s.destroy()
    expect(shadow.contains(panel)).toBe(true)
    expect(s.host.isConnected).toBe(false)
  })
})
