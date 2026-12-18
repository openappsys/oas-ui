import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@oas-ui/i18n'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { OASMenubar } from './index.js'

// 子菜单默认 portal 契约专测：缺省 `portal="on"` 时桌面多级子菜单打开即挂 body 级
// `.oas-portal-menubar` 宿主（逃逸祖先 transform / filter / backdrop-filter / overflow 捕获），
// 关闭/收敛/重建/断连按深度有序拆会话并还原锚点、零孤儿宿主；`portal="off"` / 内嵌 shadow /
// 移动端汉堡恒原位（既有套件以 portal="off" 锁定原位语义）。

const PORTAL_HOST_SEL = '.oas-portal-menubar'

const ITEMS = JSON.stringify([
  {
    label: '文件',
    value: 'file',
    accessKey: 'f',
    children: [
      { label: '新建', value: 'new' },
      { label: '打开', value: 'open' },
      { label: '关闭', value: 'close', disabled: true },
    ],
  },
  {
    label: '编辑',
    value: 'edit',
    accessKey: 'e',
    children: [
      { label: '撤销', value: 'undo' },
      {
        label: '插入',
        value: 'insert',
        children: [
          { label: '日期', value: 'insert-date' },
          { label: '时间', value: 'insert-time' },
        ],
      },
    ],
  },
])

function mount(attrs: Record<string, string> = {}): OASMenubar {
  const el = new OASMenubar()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.items) el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

function bar(el: OASMenubar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
}

function topItem(el: OASMenubar, value: string): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>(`[part="top-item"][data-value="${value}"]`)!
}

function portalHosts(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(PORTAL_HOST_SEL)]
}

/** 跨组件 shadow + 全部 portal 宿主 shadow 找打开子菜单 */
function submenuAnywhere(el: OASMenubar, parent: string): HTMLElement | null {
  const local = el.shadowRoot!.querySelector<HTMLElement>(`[part="submenu"][data-parent="${parent}"]`)
  if (local) return local
  for (const host of portalHosts()) {
    const hit = host.shadowRoot?.querySelector<HTMLElement>(`[part="submenu"][data-parent="${parent}"]`)
    if (hit) return hit
  }
  return null
}

function itemAnywhere(el: OASMenubar, value: string): HTMLElement | null {
  // portal 优先：可见菜单项在 portal 宿主 shadow 内；组件 shadow 里的同名项是隐藏汉堡镜像
  for (const host of portalHosts()) {
    const hit = host.shadowRoot?.querySelector<HTMLElement>(`[part="item"][data-value="${value}"]`)
    if (hit) return hit
  }
  return el.shadowRoot!.querySelector<HTMLElement>(`[part="item"][data-value="${value}"]`)
}

function openSubmenusAnywhere(el: OASMenubar): HTMLElement[] {
  const out: HTMLElement[] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="submenu"].open')]
  for (const host of portalHosts()) {
    out.push(...(host.shadowRoot?.querySelectorAll<HTMLElement>('[part="submenu"].open') ?? []))
  }
  return out
}

/** 真实焦点下钻（穿透 shadow / portal 宿主） */
function deepActive(): Element | null {
  let active: Element | null = document.activeElement
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement
  }
  return active
}

function keyOn(el: OASMenubar, k: string, opts: KeyboardEventInit = {}): void {
  bar(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }))
}

describe('OASMenubar 子菜单默认 portal', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.focus()
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('dir')
  })

  it('缺省 portal=on：打开一级子菜单即挂 body 级 .oas-portal-menubar 宿主，组件 shadow 内无开态面板', () => {
    const el = mount()
    topItem(el, 'file').click()
    const hosts = portalHosts()
    expect(hosts.length, '打开一级子菜单出现 1 个 portal 宿主').toBe(1)
    expect(hosts[0]!.parentElement, '缺省目标为 body 级').toBe(document.body)
    const sub = hosts[0]!.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="file"]')
    expect(sub, '开态子菜单驻留 portal 宿主 shadow').toBeInstanceOf(HTMLElement)
    expect(sub!.classList.contains('open')).toBe(true)
    expect(el.shadowRoot!.querySelector('[part="submenu"].open'), '组件 shadow 内无开态面板').toBeNull()
    // 关闭还原原位并回收宿主
    topItem(el, 'file').click()
    expect(portalHosts().length, '关闭后宿主回收').toBe(0)
    expect(el.shadowRoot!.querySelector('[part="submenu"][data-parent="file"]'), '面板还原组件 shadow').toBe(sub)
  })

  it('多级嵌套子菜单逐级挂出：一级与嵌套各自独立宿主，关闭后按原位还原', () => {
    const el = mount()
    keyOn(el, 'ArrowRight') // 编辑
    keyOn(el, 'ArrowDown') // 打开编辑并聚焦撤销
    keyOn(el, 'ArrowDown') // 撤销 → 插入
    keyOn(el, 'ArrowRight') // 进入插入子菜单
    expect(openSubmenusAnywhere(el).length, '两级子菜单展开').toBe(2)
    const hosts = portalHosts()
    expect(hosts.length, '一级与嵌套各占一个 portal 宿主').toBe(2)
    const level1 = hosts.find((h) => h.shadowRoot?.querySelector('[data-parent="edit"]'))
    const level2 = hosts.find((h) => h.shadowRoot?.querySelector('[data-parent="insert"]'))
    expect(level1, '一级子菜单宿主存在').toBeInstanceOf(HTMLElement)
    expect(level2, '嵌套子菜单宿主存在').toBeInstanceOf(HTMLElement)
    expect(level1).not.toBe(level2)
    // 焦点落在嵌套层级（portal 宿主 shadow 内）
    expect(deepActive()?.textContent).toContain('日期')
    // Esc 收起整条级联并全部还原
    keyOn(el, 'Escape')
    expect(portalHosts().length, '收起后零孤儿宿主').toBe(0)
    const editSub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="edit"]')!
    const insertSub = editSub.querySelector<HTMLElement>('[part="submenu"][data-parent="insert"]')!
    expect(insertSub, '嵌套面板还回父级 li 内').toBeInstanceOf(HTMLElement)
    for (const sub of [editSub, insertSub]) {
      expect(sub.style.position, '原位无 portal 定位内联残留').toBe('')
      expect(sub.style.left).toBe('')
      expect(sub.style.top).toBe('')
      expect(sub.style.getPropertyValue('inset-inline-start')).toBe('')
    }
  })

  it('portal="off"：显式回退原位（无 portal 宿主，面板驻留组件 shadow）', () => {
    const el = mount({ portal: 'off' })
    topItem(el, 'file').click()
    expect(portalHosts().length).toBe(0)
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="file"]')!
    expect(sub.classList.contains('open')).toBe(true)
    expect(sub.style.position).toBe('')
  })

  it('append-to 优先：显式目标容器承载 portal 宿主；选择器未命中回退原位', () => {
    const target = document.createElement('div')
    target.id = 'mb-explicit-target'
    document.body.appendChild(target)
    const el = mount({ 'append-to': '#mb-explicit-target' })
    topItem(el, 'file').click()
    const hosts = portalHosts()
    expect(hosts.length).toBe(1)
    expect(hosts[0]!.parentElement, '显式 append-to 目标优先').toBe(target)
    topItem(el, 'file').click()
    expect(portalHosts().length).toBe(0)

    // 未命中选择器 → 原位回退（不产生孤儿宿主）
    el.setAttribute('append-to', '#mb-missing-target')
    topItem(el, 'file').click()
    expect(portalHosts().length).toBe(0)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"].open')).toBeInstanceOf(HTMLElement)
  })

  it('显式 append-to 优先于 portal="off"（挂入指定容器）；移除 append-to 后回退组件 shadow 原位', () => {
    const target = document.createElement('div')
    target.id = 'mb-custom-target'
    document.body.appendChild(target)
    const el = mount({ portal: 'off', 'append-to': '#mb-custom-target' })
    topItem(el, 'file').click()
    const hosts = portalHosts()
    expect(hosts.length, 'portal=off + 有效 append-to：仍按显式目标挂出').toBe(1)
    expect(hosts[0]!.parentElement, '挂入显式 append-to 容器').toBe(target)
    const sub = hosts[0]!.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')!
    expect(sub.classList.contains('open')).toBe(true)
    // 移除 append-to（portal 仍为 off）→ 回退组件 shadow 原位（仍展开、无宿主）
    el.removeAttribute('append-to')
    expect(portalHosts().length, '移除 append-to 拆会话并回收宿主').toBe(0)
    expect(el.shadowRoot!.querySelector('[data-parent="file"]'), '面板回退组件 shadow').toBe(sub)
    expect(sub.classList.contains('open'), '回退挂载位置不关菜单').toBe(true)
    expect(sub.style.position, '原位定位内联清空').toBe('')

    // portal=off + 未命中 append-to 选择器 → 回退原位（不建宿主）
    el.setAttribute('append-to', '#mb-missing-target')
    topItem(el, 'file').click() // 收起
    topItem(el, 'file').click() // 重新展开
    expect(portalHosts().length, '未命中目标回退原位').toBe(0)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')?.classList.contains('open')).toBe(true)
  })

  it('开态动态切 portal：off 即时还原 shadow（仍展开），on 重新挂出同一面板；dir 切换镜像 data-rtl', () => {
    const el = mount()
    topItem(el, 'file').click()
    const host = portalHosts()[0]!
    const sub = host.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')!
    el.setAttribute('portal', 'off')
    expect(portalHosts().length, '切 off 拆会话').toBe(0)
    expect(el.shadowRoot!.querySelector('[data-parent="file"]'), '面板还原组件 shadow').toBe(sub)
    expect(sub.classList.contains('open'), '切挂载位置不关菜单').toBe(true)
    expect(sub.style.position, '原位定位内联清空').toBe('')
    el.setAttribute('portal', 'on')
    const hosts = portalHosts()
    expect(hosts.length, '切回 on 重新挂出').toBe(1)
    expect(hosts[0]!.shadowRoot!.querySelector('[data-parent="file"]'), '复用同一面板节点').toBe(sub)
    expect(sub.classList.contains('open')).toBe(true)
    // RTL 镜像：宿主 data-rtl 随组件同步（portal 宿主 shadow 内 :host([data-rtl]) 规则生效）
    el.setAttribute('dir', 'rtl')
    expect(portalHosts()[0]!.hasAttribute('data-rtl'), 'portal 宿主镜像 data-rtl').toBe(true)
  })

  it('深度有序销毁：级联收敛/关闭时先销毁深层会话再销毁一级会话', () => {
    const el = mount()
    keyOn(el, 'ArrowRight')
    keyOn(el, 'ArrowDown') // edit
    keyOn(el, 'ArrowDown') // insert
    keyOn(el, 'ArrowRight') // enter insert (两级展开)
    expect(portalHosts().length).toBe(2)
    const log: string[] = []
    const map = (el as unknown as { portalSessions: Map<HTMLElement, { session: { destroy: () => void } }> })
      .portalSessions
    for (const [ul, entry] of map) {
      const orig = entry.session.destroy.bind(entry.session)
      entry.session.destroy = () => {
        log.push(ul.dataset.parent ?? '')
        orig()
      }
    }
    keyOn(el, 'Escape')
    expect(log, '销毁顺序：深层（insert）先于一级（edit）').toEqual(['insert', 'edit'])
    expect(portalHosts().length).toBe(0)
  })

  it('items 更新重建：先销毁旧会话，不残留孤儿宿主；新面板按展开态重新挂出', () => {
    const el = mount()
    topItem(el, 'file').click()
    const oldHost = portalHosts()[0]!
    expect(portalHosts().length).toBe(1)
    // 更新为不含 file 的数据 → pruneState 清空展开态，旧宿主回收
    el.setAttribute(
      'items',
      JSON.stringify([{ label: '帮助', value: 'help', children: [{ label: '关于', value: 'about' }] }]),
    )
    expect(portalHosts().length, '数据更新后无孤儿宿主').toBe(0)
    expect(oldHost.isConnected, '旧宿主已从文档移除').toBe(false)
    // 更新为仍含 file 的数据 → 新面板挂出且仅一个宿主
    el.setAttribute('items', ITEMS)
    topItem(el, 'file').click()
    expect(portalHosts().length).toBe(1)
    expect(portalHosts()[0]!.shadowRoot?.querySelector('[data-parent="file"]')).toBeInstanceOf(HTMLElement)
  })

  it('断开连接：回收全部会话与 Esc 层、清定时器，重连按开态补挂', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mount()
      topItem(el, 'file').click()
      expect(portalHosts().length).toBe(1)
      el.remove()
      expect(portalHosts().length, '断连即回收全部 portal 宿主（零孤儿）').toBe(0)
      const sub = el.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')!
      expect(sub.classList.contains('open'), '面板还原 detached shadow').toBe(true)
      // 断连释放 Esc 层：底层层恢复响应
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed, '断连后无幽灵 Esc 层').toBe(1)
      // 重连：开态会话与 Esc 层补挂
      bottomClosed = 0
      document.body.appendChild(el)
      expect(portalHosts().length, '重连按开态补挂 portal 宿主').toBe(1)
      expect(portalHosts()[0]!.shadowRoot!.querySelector('[data-parent="file"]')).toBe(sub)
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(ev.defaultPrevented, '重连后 Esc 被菜单层消费').toBe(true)
      expect(portalHosts().length).toBe(0)
      expect(bottomClosed, '重连后只消费菜单层，不穿透').toBe(0)
    } finally {
      releaseBottom()
    }
  })

  it('内嵌豁免：宿主挂在他组件 shadow 内时缺省 portal=on 也恒原位', () => {
    const wrapper = document.createElement('div')
    const wrapRoot = wrapper.attachShadow({ mode: 'open' })
    document.body.appendChild(wrapper)
    const el = mount()
    wrapRoot.appendChild(el)
    topItem(el, 'file').click()
    expect(portalHosts().length, '不在 document 直连不挂 portal').toBe(0)
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')!
    expect(sub.classList.contains('open')).toBe(true)
    expect(sub.style.position).toBe('')
  })

  it('共享 Esc 层：焦点在菜单外按 Esc 只收菜单、消费不穿透、不抢焦；焦点在菜单内回焦顶级项', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mount()
      topItem(el, 'file').click()
      expect(portalHosts().length).toBe(1)
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      outside.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(portalHosts().length, '只收菜单（宿主回收）').toBe(0)
      expect(el.getAttribute('open')).toBe('')
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottomClosed, '不穿透底层 modal 层').toBe(0)
      expect(document.activeElement, '焦点在菜单外不抢焦').toBe(outside)
      // 关闭后底层恢复
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed).toBe(1)

      // 焦点在菜单内：Esc 收起并回焦对应顶级项
      bottomClosed = 0
      topItem(el, 'edit').click()
      const item = itemAnywhere(el, 'undo')!
      item.focus()
      const ev2 = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev2)
      expect(portalHosts().length).toBe(0)
      expect(ev2.defaultPrevented).toBe(true)
      expect(bottomClosed, '焦点在菜单内同样不穿透').toBe(0)
      expect(el.shadowRoot!.activeElement, '焦点回焦顶级项').toBe(topItem(el, 'edit'))
    } finally {
      releaseBottom()
    }
  })

  it('桌面 portal 开态外点 pointerdown 收起；路径含 portal 宿主时豁免', () => {
    const el = mount()
    topItem(el, 'file').click()
    const host = portalHosts()[0]!
    // 宿主内 pointerdown（composedPath 含宿主）不算外点
    host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHosts().length, '宿主上 pointerdown 不误关').toBe(1)
    // 真实外点收起
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHosts().length, '外点收起并回收宿主').toBe(0)
    expect(el.getAttribute('open')).toBe('')
  })

  it('悬停桥：portal 模式 bar mouseleave 延迟 120ms 收起，进入子菜单宿主取消；portal=off 保持立即收起', () => {
    vi.useFakeTimers()
    try {
      const el = mount()
      topItem(el, 'file').click()
      const host = portalHosts()[0]!
      bar(el).dispatchEvent(new MouseEvent('mouseleave'))
      vi.advanceTimersByTime(100)
      expect(portalHosts().length, '未到 120ms 不收起').toBe(1)
      // 进入 portal 宿主取消定时器
      host.dispatchEvent(new MouseEvent('mouseenter'))
      vi.advanceTimersByTime(300)
      expect(portalHosts().length, '进入宿主取消延迟收起').toBe(1)
      // 子菜单 mouseleave 且 relatedTarget 不在菜单树 → 重新启动延迟收起
      const panel = host.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')!
      panel.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }))
      vi.advanceTimersByTime(119)
      expect(portalHosts().length).toBe(1)
      vi.advanceTimersByTime(1)
      expect(portalHosts().length, '120ms 到点收起').toBe(0)

      // portal=off：立即收起（无延迟）
      const off = mount({ portal: 'off' })
      topItem(off, 'file').click()
      bar(off).dispatchEvent(new MouseEvent('mouseleave'))
      expect(off.shadowRoot!.querySelector('[part="submenu"].open'), 'off 原位立即收起').toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('portal 态定位：position fixed 物理 left/top 夹取进可视带，清逻辑 inset 并同步翻转类', () => {
    const savedW = Object.getOwnPropertyDescriptor(window, 'innerWidth')
    const savedH = Object.getOwnPropertyDescriptor(window, 'innerHeight')
    const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    try {
      Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: 600, configurable: true })
      const el = mount()
      const trig = topItem(el, 'file')
      trig.getBoundingClientRect = () =>
        ({ left: 900, top: 520, right: 980, bottom: 552, width: 80, height: 32 }) as DOMRect
      Object.defineProperty(trig, 'offsetWidth', { value: 80, configurable: true })
      Object.defineProperty(trig, 'offsetHeight', { value: 32, configurable: true })
      topItem(el, 'file').click()
      const sub = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('[data-parent="file"]')!
      Object.defineProperty(sub, 'offsetWidth', { value: 200, configurable: true })
      Object.defineProperty(sub, 'offsetHeight', { value: 400, configurable: true })
      // 重新展开触发定位（模拟视口已变）
      topItem(el, 'file').click()
      topItem(el, 'file').click()
      expect(sub.style.position).toBe('fixed')
      expect(sub.style.left).toMatch(/px$/)
      expect(sub.style.top).toMatch(/px$/)
      expect(sub.style.getPropertyValue('inset-inline-start')).toBe('auto')
      expect(sub.style.getPropertyValue('inset-inline-end')).toBe('auto')
      // 右缘不足 → flip-right（贴触发器右缘对齐）；底缘不足 → flip-up（上翻）
      expect(sub.classList.contains('flip-right')).toBe(true)
      expect(sub.classList.contains('flip-up')).toBe(true)
      const left = parseFloat(sub.style.left)
      const top = parseFloat(sub.style.top)
      expect(left, '左缘不越可视带（≥8）').toBeGreaterThanOrEqual(8)
      expect(left + 200, '右缘不越可视带（≤992）').toBeLessThanOrEqual(992)
      expect(top, '顶缘不越可视带（≥8）').toBeGreaterThanOrEqual(8)
      expect(top + 400, '底缘不越可视带（≤592）').toBeLessThanOrEqual(592)
    } finally {
      if (savedW) Object.defineProperty(window, 'innerWidth', savedW)
      if (savedH) Object.defineProperty(window, 'innerHeight', savedH)
      if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
      else delete (window as { visualViewport?: unknown }).visualViewport
    }
  })

  it('键盘跨宿主导航：ArrowDown/Right 进入 portal 嵌套层级并聚焦，Left/Escape 返回并回焦', () => {
    const el = mount()
    keyOn(el, 'ArrowRight') // 编辑
    keyOn(el, 'ArrowDown') // 打开编辑，聚焦撤销
    expect(portalHosts().length).toBe(1)
    expect(deepActive()?.getAttribute('data-value')).toBe('undo')
    keyOn(el, 'ArrowDown') // 插入
    expect(deepActive()?.getAttribute('data-value')).toBe('insert')
    keyOn(el, 'ArrowRight') // 进入插入子菜单（嵌套宿主）
    expect(portalHosts().length).toBe(2)
    expect(deepActive()?.getAttribute('data-value')).toBe('insert-date')
    keyOn(el, 'ArrowLeft') // 返回插入项
    expect(deepActive()?.getAttribute('data-value')).toBe('insert')
    expect(portalHosts().length).toBe(1)
    keyOn(el, 'Escape') // 收起并回焦顶级编辑
    expect(portalHosts().length).toBe(0)
    expect(el.shadowRoot!.activeElement).toBe(topItem(el, 'edit'))
  })

  it('Tab 陷阱跨宿主：在 portal 深层子菜单可用项间循环，不落地 BODY', () => {
    const el = mount()
    keyOn(el, 'ArrowDown') // 打开文件，聚焦新建（portal 宿主 shadow）
    expect(deepActive()?.getAttribute('data-value')).toBe('new')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(deepActive()?.getAttribute('data-value'), 'Tab 到下一可用项（跳过 disabled）').toBe('open')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(deepActive()?.getAttribute('data-value'), 'Tab 循环回首项').toBe('new')
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    )
    expect(deepActive()?.getAttribute('data-value'), 'Shift+Tab 反向循环').toBe('open')
  })

  it('checkbox 连续勾选不收起：勾选同步跨 portal 宿主生效', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '视图',
          value: 'view',
          children: [
            { label: '网格', value: 'grid', kind: 'checkbox' },
            { label: '标尺', value: 'ruler', kind: 'checkbox' },
          ],
        },
      ]),
    })
    topItem(el, 'view').click()
    expect(portalHosts().length).toBe(1)
    itemAnywhere(el, 'grid')!.click()
    expect(portalHosts().length, 'checkbox 勾选不收起').toBe(1)
    expect(itemAnywhere(el, 'grid')!.getAttribute('aria-checked')).toBe('true')
    itemAnywhere(el, 'ruler')!.click()
    expect(portalHosts().length).toBe(1)
    expect(itemAnywhere(el, 'ruler')!.getAttribute('aria-checked')).toBe('true')
  })

  it('action 叶子项点击：收起整条级联并回收全部 portal 宿主', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '视图',
          value: 'view',
          children: [{ label: '缩放', value: 'zoom', children: [{ label: '放大', value: 'zoom-in', kind: 'action' }] }],
        },
      ]),
    })
    keyOn(el, 'ArrowDown') // 打开 view
    keyOn(el, 'ArrowDown') // 聚焦 zoom
    keyOn(el, 'ArrowRight') // 进入 zoom 子菜单（两级）
    expect(portalHosts().length).toBe(2)
    itemAnywhere(el, 'zoom-in')!.click()
    expect(portalHosts().length, 'action 选中后级联收起、宿主全回收').toBe(0)
    expect(el.getAttribute('open')).toBe('')
  })

  it('移动端汉堡面板恒原位：breakpoint 命中时不建 portal 宿主', () => {
    const origMq = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => true,
    })) as unknown as typeof window.matchMedia
    try {
      const el = mount({ breakpoint: '600' })
      expect(el.classList.contains('oas-menubar--mobile')).toBe(true)
      el.shadowRoot!.querySelector<HTMLElement>('[part="hamburger"]')!.click()
      const panel = el.shadowRoot!.querySelector<HTMLElement>('.hamburger-panel')!
      expect(panel.classList.contains('open')).toBe(true)
      // 点击「文件」父项展开内嵌子菜单（原位）
      panel.querySelector<HTMLElement>('[part="item"][data-value="file"]')!.click()
      expect(portalHosts().length, '移动端汉堡恒原位').toBe(0)
      const sub = el.shadowRoot!.querySelector<HTMLElement>('.hamburger-panel [data-parent="file"]')!
      expect(sub.classList.contains('open')).toBe(true)
    } finally {
      window.matchMedia = origMq
    }
  })
})
