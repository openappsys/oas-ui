import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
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

function rightClickTab(el: OASTabs, value: string, at: { x: number; y: number } = { x: 200, y: 100 }): void {
  const tab = el.shadowRoot!.querySelector(`[role="tab"][data-value="${value}"]`) as HTMLElement
  tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: at.x, clientY: at.y }))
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
    expect(menu, '开态菜单在 portal 宿主 shadow 内').toBeInstanceOf(HTMLElement)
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
    expect(menu, '内嵌承载件内恒原位（不搬出嵌入上下文）').toBeInstanceOf(HTMLElement)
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
    expect(el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu'), '关闭还原宿主 shadow').toBeInstanceOf(HTMLElement)
    expect(portalHosts().length).toBe(0)
  })

  it('portal="off" 显式回退原位（关闭态常驻宿主 shadow、无 portal 宿主）', () => {
    const el = mount({ 'context-menu': '', portal: 'off' })
    rightClickTab(el, 'b')
    const menu = el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')
    expect(menu, 'off 回退原位打开').toBeInstanceOf(HTMLElement)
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

  it('portal="on"：开态重复右键换目标——复用同一会话（同宿主同节点、落位更新、焦点回首项、操作指向新目标）', () => {
    const el = mount({ 'context-menu': '', portal: 'on' })
    rightClickTab(el, 'a')
    const firstMenu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    // happy-dom 无布局引擎：offsetWidth/Height 为 0 走 160/180 兜底，200/100/500/300
    // 均远小于夹取上限（innerWidth - 宽 - 4），落位即光标坐标原值
    expect(firstMenu.style.left).toBe('200px')
    expect(firstMenu.style.top).toBe('100px')
    // 模拟用户已开始键盘漫游（焦点在第二项），换目标后应回首项
    firstMenu
      .querySelector<HTMLElement>('.ctx-item')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(activeInPortal()).toBe(firstMenu.querySelectorAll<HTMLElement>('.ctx-item')[1])
    // 新坐标右键另一标签：面板已在 portal 宿主内 → 复用分支（不拆会话重建）
    rightClickTab(el, 'b', { x: 500, y: 300 })
    expect(portalHosts().length, '复用会话不新建宿主').toBe(1)
    const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
    expect(menu, '同一菜单节点（懒创建复用）').toBe(firstMenu)
    expect(menu.hidden).toBe(false)
    expect(menu.style.left, '落位随新光标坐标刷新').toBe('500px')
    expect(menu.style.top).toBe('300px')
    expect(activeInPortal(), '换目标后焦点回首项').toBe(menu.querySelector<HTMLElement>('.ctx-item'))
    // 操作目标已换：关闭当前作用于新目标 b
    const keys: string[] = []
    el.addEventListener('oas-close', (e) => keys.push((e as CustomEvent).detail.key))
    ;[...menu.querySelectorAll<HTMLElement>('.ctx-item')][1]!.click()
    expect(keys, 'oas-close 指向换目标后的 b').toEqual(['b'])
    expect(menu.hasAttribute('hidden')).toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  // ===== 共享 Esc 层：右键菜单开态压栈、Esc 只收菜单不穿透底层；焦点在菜单内回焦对应标签 =====
  it('共享 Esc 层：焦点在菜单外按 Esc 只收菜单、消费事件不穿透且不抢焦；关闭后底层 Esc 恢复', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mount({ 'context-menu': '', portal: 'on' })
      rightClickTab(el, 'b')
      const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
      expect(menu.hidden).toBe(false)
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      outside.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(menu.hasAttribute('hidden'), '焦点在菜单外按 Esc 只收菜单').toBe(true)
      expect(portalHosts().length, 'portal 宿主随关态回收').toBe(0)
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottomClosed, '不穿透底层模态层').toBe(0)
      expect(document.activeElement, '焦点在菜单外不抢焦').toBe(outside)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed, '关闭后底层 Esc 恢复').toBe(1)
    } finally {
      releaseBottom()
    }
  })

  it('共享 Esc 层：焦点在菜单内（portal 宿主 shadow）按 Esc 只收菜单并回焦触发右键的标签', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mount({ 'context-menu': '', portal: 'on' })
      rightClickTab(el, 'b')
      const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
      expect(activeInPortal(), '打开即聚焦菜单首项').toBe(menu.querySelector('.ctx-item'))
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(menu.hasAttribute('hidden'), '只收菜单').toBe(true)
      expect(portalHosts().length, 'portal 宿主随关态回收').toBe(0)
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottomClosed, '不穿透底层模态层').toBe(0)
      expect(el.shadowRoot!.activeElement, '焦点归还触发右键的标签').toBe(
        el.shadowRoot!.querySelector('[role="tab"][data-value="b"]'),
      )
    } finally {
      releaseBottom()
    }
  })

  it('共享 Esc 层：反复开关 / 断连重连后无幽灵层、无重复消费', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mount({ 'context-menu': '', portal: 'on' })
      // 外点关闭：Esc 层随关态释放
      rightClickTab(el, 'b')
      document.body.click()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed, '外点关闭后无幽灵层').toBe(1)

      // 开态断连：Esc 层即时释放，重连后再开只消费一层
      bottomClosed = 0
      rightClickTab(el, 'a')
      el.remove()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed, '断连后无幽灵层').toBe(1)

      bottomClosed = 0
      document.body.appendChild(el)
      rightClickTab(el, 'b')
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(ev.defaultPrevented, '重连后再开 Esc 被消费').toBe(true)
      expect(el.shadowRoot!.querySelector('.ctx-menu')!.hasAttribute('hidden'), '重连后再开 Esc 收起').toBe(true)
      expect(bottomClosed, '重连后再开只消费一层').toBe(0)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed, '关闭后底层恢复').toBe(1)
    } finally {
      releaseBottom()
    }
  })

  it('visualViewport offsetTop=120、offsetLeft=40：右键菜单夹取落在可视带内', () => {
    const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
      writable: true,
    })
    try {
      const el = mount({ 'context-menu': '', portal: 'on' })
      rightClickTab(el, 'a', { x: 760, y: 400 })
      const menu = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!
      // 兜底 160×180：可视带 x[40, 800] y[120, 500]
      // left = min(760, 800 - 160 - 4) = 636；top = min(400, 500 - 180 - 4) = 316
      expect(menu.style.left).toBe('636px')
      expect(menu.style.top).toBe('316px')
      ;[...menu.querySelectorAll<HTMLElement>('.ctx-item')][1]!.click()
      expect(menu.hasAttribute('hidden')).toBe(true)
      expect(portalHosts().length).toBe(0)
    } finally {
      if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
      else delete (window as { visualViewport?: unknown }).visualViewport
    }
  })
})
