import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import { OASTabs } from './index.js'

// manager 右键菜单浮层 portal 接线回归：右键菜单（.ctx-menu）复用宿主 `portal` 属性——
// 缺省 `on`（portal-by-default 契约）：打开态把菜单搬入 body 级 portal 宿主（规避
// transform/filter 等捕获祖先的 fixed 包含块改写），关闭还原宿主 shadow 常驻；
// `portal="off"` 回退原位；内嵌承载件（getRootNode !== document）恒原位；断连回收
// 不留孤儿宿主。本文件即缺省行为专测（遗留套件 oas-tabs.test.ts 统一 portal="off" 走原位）。

/** portal 宿主类名（overlay-portal 约定：oas-portal-<component>） */
const PORTAL_HOST_SEL = '.oas-portal-tabs-context-menu'

function mount(attrs: Record<string, string> = {}): OASTabs {
  const el = new OASTabs()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = `
    <oas-tab-panel label="标签一" value="a"><p>内容一</p></oas-tab-panel>
    <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
  `
  document.body.appendChild(el)
  return el
}

function rightClickTab(el: OASTabs, value: string): void {
  const tab = el.shadowRoot!.querySelector(`[role="tab"][data-value="${value}"]`) as HTMLElement
  tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 100 }))
}

/** 全部 portal 宿主（body 直子级；component 标识 tabs-context-menu） */
function portalHosts(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(PORTAL_HOST_SEL)]
}

/** 双位置查询：开态菜单可能在宿主 shadow（原位）或 portal 宿主 shadow */
function menuAnywhere(el: OASTabs): HTMLElement | null {
  return (
    el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu') ??
    portalHosts()[0]?.shadowRoot?.querySelector<HTMLElement>('.ctx-menu') ??
    null
  )
}

/** portal 态焦点下钻：document.activeElement retarget 到宿主 div，再逐层下钻 shadow */
function activeInPortal(): Element | null {
  let e = document.activeElement
  while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement
  return e && (e as HTMLElement).classList?.contains('ctx-item') ? e : null
}

describe('OASTabs manager 右键菜单 portal 接线', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('portal="on"：打开即落位 body 级宿主（part/role 保留、宿主 shadow 无开态菜单、引用同一节点）', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'b')
    const hosts = portalHosts()
    expect(hosts.length, 'portal 宿主出现在 body 级').toBe(1)
    const menu = hosts[0]!.shadowRoot?.querySelector<HTMLElement>('.ctx-menu')
    expect(menu, '开态菜单在 portal 宿主 shadow 内').toBeTruthy()
    expect(menu!.hidden).toBe(false)
    expect(menu!.getAttribute('part')).toBe('context-menu')
    expect(menu!.getAttribute('role')).toBe('menu')
    // 落位后宿主 shadow 内不应有开态菜单（搬运单元整体迁移）
    expect(el.shadowRoot!.querySelector('.ctx-menu')).toBeNull()
    // 关闭还原后拿到的应是同一节点（懒创建复用，引用不失效）
    ;[...menu!.querySelectorAll<HTMLElement>('.ctx-item')][1]!.click() // 关闭
    const restored = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    expect(restored, '关闭后菜单还原宿主 shadow').toBe(menu)
    expect(restored!.hasAttribute('hidden')).toBe(true)
  })

  it('portal="on"：关闭还原宿主常驻 + portal 宿主移除；重开复用同一节点、不残留旧宿主', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'b')
    expect(portalHosts().length).toBe(1)
    const first = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    document.body.click() // 外点关闭
    expect(el.shadowRoot!.querySelector('.ctx-menu'), '还原宿主 shadow').toBe(first)
    expect(first.hasAttribute('hidden')).toBe(true)
    expect(portalHosts().length, 'portal 宿主随会话拆解移除').toBe(0)
    // 重开：同一节点再次落位，不新建重复节点/宿主
    rightClickTab(el, 'b')
    const hosts = portalHosts()
    expect(hosts.length).toBe(1)
    const again = hosts[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    expect(again, '重开复用同一节点').toBe(first)
    expect(again!.hidden).toBe(false)
  })

  it('portal="on"：外点判定含 portal 宿主——宿主上的 click 不误关，真实外点照常关', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'b')
    const host = portalHosts()[0]!
    // 宿主 div 上的 click（composedPath 含宿主、不含菜单面板）不得当成外点
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    const menu = host.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    expect(menu.hidden, 'portal 宿主上的点击不算外点').toBe(false)
    // 真实外点照常关闭
    document.body.click()
    expect(menu.hasAttribute('hidden')).toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  it('portal="on"：Escape 关闭并拆会话还原', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'b')
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.shadowRoot!.querySelector('.ctx-menu')).toBe(menu)
    expect(menu.hasAttribute('hidden')).toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  it('portal="on"：触屏长按打开手势免疫照常（抬手不关，下一次外点 pointerup 才关）', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    tab.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerType: 'touch' }))
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, clientX: 200, clientY: 100 }))
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    expect(menu.hidden, '长按弹出菜单（portal 态）').toBe(false)
    tab.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch' }))
    expect(menu.hidden, '打开手势抬手不收起').toBe(false)
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch' }))
    expect(menu.hasAttribute('hidden'), '后续真实外点照常收起并还原').toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  it('portal="on"：打开态断连回收——无孤儿宿主、面板还原 detached shadow，重连后再开正常', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'b')
    expect(portalHosts().length).toBe(1)
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    el.remove()
    expect(portalHosts().length, '断连即回收 portal 宿主（不留孤儿）').toBe(0)
    expect(el.shadowRoot!.querySelector('.ctx-menu'), '面板还原 detached shadow').toBe(menu)
    expect(menu.hasAttribute('hidden')).toBe(true)
    // 重连后 hostConnected 重绑 + 再开正常（会话已清，重新挂载）
    document.body.appendChild(el)
    rightClickTab(el, 'b')
    expect(portalHosts().length).toBe(1)
    expect(portalHosts()[0]!.shadowRoot!.querySelector('.ctx-menu')).toBe(menu)
  })

  it('内嵌豁免：宿主不在 document 直连（挂在别的 shadow 内）时 portal="on" 也恒原位', () => {
    const wrapper = document.createElement('div')
    const wrapRoot = wrapper.attachShadow({ mode: 'open' })
    document.body.appendChild(wrapper)
    const el = mount({ 'context-menu': '', portal: 'on' })
    wrapRoot.appendChild(el)
    rightClickTab(el, 'b')
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    expect(menu, '内嵌承载件内恒原位（不搬出嵌入上下文）').toBeTruthy()
    expect(menu!.hidden).toBe(false)
    expect(portalHosts().length, '不产生 portal 宿主').toBe(0)
  })

  it('缺省（不传 portal）→ 打开即落位 body 级宿主（portal-by-default 契约哨兵）', () => {
    const el = mount({ 'context-menu': '' })
    rightClickTab(el, 'b')
    const hosts = portalHosts()
    expect(hosts.length, '缺省即 on：portal 宿主出现').toBe(1)
    const menu = hosts[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    expect(menu.hidden).toBe(false)
    expect(el.shadowRoot!.querySelector('.ctx-menu')).toBeNull()
    document.body.click()
    expect(el.shadowRoot!.querySelector('.ctx-menu'), '关闭还原宿主 shadow').toBeTruthy()
    expect(portalHosts().length).toBe(0)
  })

  it('portal="off" 显式回退原位（关闭态常驻宿主 shadow、无 portal 宿主）', () => {
    const el = mount({ 'context-menu': '', portal: 'off' })
    rightClickTab(el, 'b')
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    expect(menu, 'off 回退原位打开').toBeTruthy()
    expect(menu!.hidden).toBe(false)
    expect(portalHosts().length, '无 portal 宿主').toBe(0)
    document.body.click()
    expect(menu!.hasAttribute('hidden')).toBe(true)
  })

  it('开态动态切 portal：off 即时还原宿主 shadow（宿主移除），on 重新落位宿主（同一节点复用）', () => {
    const el = mount({ 'context-menu': '' }) // 缺省 on：开态菜单在宿主
    rightClickTab(el, 'b')
    expect(portalHosts().length).toBe(1)
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    // happy-dom 21.0.4 的 ShadowRoot.activeElement getter 在「焦点位于外来 shadow + 宿主
    // update」时崩溃（undefined.getRootNode，真实浏览器无此路径）——先 blur 聚焦项再切档
    menu.querySelector<HTMLElement>('.ctx-item')?.blur()
    // 开态切 off：属性变更经宿主 update → hostUpdated 会话同步，菜单即时还原宿主 shadow（仍开）
    el.setAttribute('portal', 'off')
    expect(el.shadowRoot!.querySelector('.ctx-menu'), '动态 off 即时还原宿主 shadow').toBe(menu)
    expect(menu.hidden, '还原不关菜单（仅换挂载位置）').toBe(false)
    expect(portalHosts().length, '会话随切 off 拆解').toBe(0)
    // 再切 on：重新落位 body 级宿主（同一节点复用，定位内联坐标保留）
    el.setAttribute('portal', 'on')
    expect(portalHosts().length).toBe(1)
    expect(portalHosts()[0]!.shadowRoot!.querySelector('.ctx-menu')).toBe(menu)
    expect(menu.hidden).toBe(false)
    document.body.click()
    expect(menu.hasAttribute('hidden'), '动态切档不影响关闭路径').toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  it('portal="on"：打开即聚焦首项（portal 宿主 shadow 内）+ 视口夹取定位坐标写入', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'b')
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    expect(activeInPortal(), '聚焦首项（搬运之后聚焦，不跨 shadow 丢焦）').toBe(
      menu.querySelector<HTMLElement>('.ctx-item'),
    )
    expect(menu.style.left).toMatch(/px$/)
    expect(menu.style.top).toMatch(/px$/)
    // 方向键 roving 照常（焦点未跨 shadow 丢失的机制佐证）
    menu
      .querySelector<HTMLElement>('.ctx-item')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(activeInPortal()).toBe(menu.querySelectorAll<HTMLElement>('.ctx-item')[1])
  })

  it('portal="on"：菜单操作派发照常（关闭当前 → oas-close，菜单自闭合还原）', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    const keys: string[] = []
    el.addEventListener('oas-close', (e) => keys.push((e as CustomEvent).detail.key))
    rightClickTab(el, 'b')
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    ;[...menu.querySelectorAll<HTMLElement>('.ctx-item')][1]!.click()
    expect(keys).toEqual(['b'])
    expect(el.shadowRoot!.querySelector('.ctx-menu')).toBe(menu)
    expect(menu.hasAttribute('hidden')).toBe(true)
    expect(portalHosts().length).toBe(0)
  })
})
