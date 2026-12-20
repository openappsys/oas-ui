import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { registerLocale, setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { OASTabs } from './index.js'
import { readShadowStyleText } from '@oas-ui/core/styles'
// 本文件含 editable 双击重命名 / context-menu 右键菜单 / sortable 拖拽排序用例。
// 主路径 index 已默认含 manager 能力（v2.5.0 语义：主路径内置能力包），此处显式 import
// 能力包为幂等冗余（与族包/全量入口同注册路径）。纯核 core 入口（不含能力）的
// 静默失效边界见 oas-tabs-manager-capability.test.ts。
import './manager/index.js'

function mount(attrs: Record<string, string> = {}): OASTabs {
  const el = new OASTabs()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 遗留套件统一 portal="off"：右键菜单缺省 portal（on）后开态面板搬进 body 级宿主，
  // 本套件的 shadow 作用域查询（.ctx-menu 等）会落空——原位路径供既有断言使用；
  // 缺省 on 行为由 oas-tabs-manager-portal.test.ts（单测）与 tabs-manager-portal.spec.ts（e2e）覆盖。
  if (!attrs.portal) el.setAttribute('portal', 'off')
  el.innerHTML = `
    <oas-tab-panel label="标签一" value="a"><p>内容一</p></oas-tab-panel>
    <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
  `
  document.body.appendChild(el)
  return el
}

describe('OASTabs', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountMany(values: string[], attrs: Record<string, string> = {}): OASTabs {
    const el = new OASTabs()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    // 同 mount：遗留套件统一 portal="off" 走原位路径（缺省 on 行为由专测覆盖）
    if (!attrs.portal) el.setAttribute('portal', 'off')
    el.innerHTML = values
      .map((v) => `<oas-tab-panel label="标签${v}" value="${v}"><p>内容${v}</p></oas-tab-panel>`)
      .join('')
    document.body.appendChild(el)
    return el
  }

  function rightClickTab(el: OASTabs, value: string): void {
    const tab = el.shadowRoot!.querySelector(`[role="tab"][data-value="${value}"]`) as HTMLElement
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 100 }))
  }

  it('渲染标签栏，默认激活第一项', () => {
    const el = mount()
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(tabs.length).toBe(2)
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true')
  })

  it('context-menu：右键标签弹菜单（6 项：新建/关闭/关闭其他/关闭左侧所有/关闭右侧所有/关闭全部，新建与关闭族间有分隔线）；无属性不弹', () => {
    const el = mountMany(['a', 'b', 'c'], { 'context-menu': '' })
    rightClickTab(el, 'b')
    const menu = el.shadowRoot!.querySelector('.ctx-menu') as HTMLElement
    expect(menu.hidden).toBe(false)
    expect(menu.getAttribute('part')).toBe('context-menu')
    const items = [...menu.querySelectorAll<HTMLElement>('.ctx-item')]
    expect(items.length).toBe(6)
    expect(items.map((i) => i.textContent)).toEqual([
      '新建',
      '关闭',
      '关闭其他',
      '关闭左侧所有',
      '关闭右侧所有',
      '关闭全部',
    ])
    expect(items[5]!.classList.contains('danger')).toBe(true)
    // 新建与关闭族之间的分隔线
    const divider = menu.querySelector('.ctx-divider')
    expect(divider?.getAttribute('role')).toBe('separator')
    // 无 context-menu 属性：右键不弹（先 blur 第一个实例的焦点元素——happy-dom 跨 shadow
    // activeElement 的 getter bug：焦点在 el1 shadow 时查询 el2 shadow.activeElement 会崩，
    // 真实浏览器无此问题，故此处仅测试环境失焦）
    ;(el.shadowRoot!.activeElement as HTMLElement | null)?.blur()
    const el2 = mountMany(['a', 'b'], {})
    rightClickTab(el2, 'b')
    expect(el2.shadowRoot!.querySelector('.ctx-menu')).toBeNull()
  })

  it('context-menu 关闭当前：仅对当前标签派发一次 oas-close', () => {
    const el = mountMany(['a', 'b', 'c'], { 'context-menu': '' })
    const keys: string[] = []
    el.addEventListener('oas-close', (e) => keys.push((e as CustomEvent).detail.key))
    rightClickTab(el, 'b')
    const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.ctx-item')]
    items[1]!.click() // 关闭
    expect(keys).toEqual(['b'])
    expect(el.shadowRoot!.querySelector('.ctx-menu')!.hasAttribute('hidden')).toBe(true)
  })

  it('context-menu 关闭其他/左侧所有/右侧所有/关闭全部：按目标集合逐个派发 oas-close', () => {
    const el = mountMany(['a', 'b', 'c', 'd'], { 'context-menu': '' })
    const keys: string[] = []
    el.addEventListener('oas-close', (e) => keys.push((e as CustomEvent).detail.key))
    // 关闭其他（对 b）
    rightClickTab(el, 'b')
    ;[...el.shadowRoot!.querySelectorAll<HTMLElement>('.ctx-item')][2]!.click()
    expect(keys).toEqual(['a', 'c', 'd'])
    // 关闭左侧所有（对 c）
    keys.length = 0
    rightClickTab(el, 'c')
    ;[...el.shadowRoot!.querySelectorAll<HTMLElement>('.ctx-item')][3]!.click()
    expect(keys).toEqual(['a', 'b'])
    // 关闭右侧所有（对 b）
    keys.length = 0
    rightClickTab(el, 'b')
    ;[...el.shadowRoot!.querySelectorAll<HTMLElement>('.ctx-item')][4]!.click()
    expect(keys).toEqual(['c', 'd'])
    // 关闭全部
    keys.length = 0
    rightClickTab(el, 'b')
    ;[...el.shadowRoot!.querySelectorAll<HTMLElement>('.ctx-item')][5]!.click()
    expect(keys).toEqual(['a', 'b', 'c', 'd'])
  })

  it('context-menu 新建：菜单项文案为中性「新建」；派发 oas-add（detail.label 走 locale 默认产物名，与 addable + 按钮同契约），菜单自闭合', () => {
    const el = mountMany(['a', 'b'], { 'context-menu': '' })
    const adds: unknown[] = []
    el.addEventListener('oas-add', (e) => adds.push((e as CustomEvent).detail))
    rightClickTab(el, 'b')
    ;[...el.shadowRoot!.querySelectorAll<HTMLElement>('.ctx-item')][0]!.click()
    expect(adds).toEqual([{ label: '新标签' }])
    expect(el.shadowRoot!.querySelector('.ctx-menu')!.hasAttribute('hidden')).toBe(true)
  })

  it('context-menu 键盘 roving：ArrowDown/ArrowUp/Home/End 在菜单项间移动焦点，循环回绕', () => {
    const el = mountMany(['a', 'b'], { 'context-menu': '' })
    rightClickTab(el, 'b')
    const menu = el.shadowRoot!.querySelector('.ctx-menu')!
    const items = [...menu.querySelectorAll<HTMLElement>('.ctx-item')]
    const active = (): string => el.shadowRoot!.activeElement?.textContent ?? ''
    expect(active()).toBe('新建') // 打开即聚焦首项
    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(active()).toBe('关闭')
    items[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(active()).toBe('关闭全部')
    ;[...menu.querySelectorAll<HTMLElement>('.ctx-item')][5]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    )
    expect(active()).toBe('新建') // 末项 ArrowDown 循环回首项
    ;[...menu.querySelectorAll<HTMLElement>('.ctx-item')][0]!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
    )
    expect(active()).toBe('关闭全部') // 首项 ArrowUp 循环到末项
  })

  it('context-menu 外部点击/Escape 关闭弹层', () => {
    const el = mountMany(['a', 'b'], { 'context-menu': '' })
    rightClickTab(el, 'b')
    const menu = el.shadowRoot!.querySelector('.ctx-menu') as HTMLElement
    expect(menu.hidden).toBe(false)
    document.body.click()
    expect(menu.hasAttribute('hidden')).toBe(true)
    rightClickTab(el, 'b')
    expect(menu.hidden).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(menu.hasAttribute('hidden')).toBe(true)
  })

  it('context-menu 共享 Esc 层：焦点在菜单外按 Esc 只收菜单、消费事件不穿透且不抢焦；关闭后底层 Esc 恢复', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mountMany(['a', 'b'], { 'context-menu': '' })
      rightClickTab(el, 'b')
      const menu = el.shadowRoot!.querySelector('.ctx-menu') as HTMLElement
      expect(menu.hidden).toBe(false)
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      outside.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(menu.hasAttribute('hidden'), '焦点在菜单外按 Esc 只收菜单').toBe(true)
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottomClosed, '不穿透底层模态层').toBe(0)
      expect(document.activeElement, '焦点在菜单外不抢焦').toBe(outside)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottomClosed, '关闭后底层 Esc 恢复').toBe(1)
    } finally {
      releaseBottom()
    }
  })

  it('context-menu 共享 Esc 层：焦点在菜单内按 Esc 只收菜单并回焦触发右键的标签，消费不穿透', () => {
    let bottomClosed = 0
    const releaseBottom = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        bottomClosed++
        return true
      },
    })
    try {
      const el = mountMany(['a', 'b', 'c'], { 'context-menu': '' })
      rightClickTab(el, 'c')
      const menu = el.shadowRoot!.querySelector('.ctx-menu') as HTMLElement
      expect(el.shadowRoot!.activeElement, '打开即聚焦菜单首项').toBe(menu.querySelector('.ctx-item'))
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(menu.hasAttribute('hidden'), '只收菜单').toBe(true)
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottomClosed, '不穿透底层模态层').toBe(0)
      expect(el.shadowRoot!.activeElement, '焦点归还触发右键的标签').toBe(
        el.shadowRoot!.querySelector('[role="tab"][data-value="c"]'),
      )
    } finally {
      releaseBottom()
    }
  })

  it('context-menu 触屏长按：打开手势的 pointerup 不收起菜单，下一次外部 pointerup 才收起', () => {
    const el = mountMany(['a', 'b'], { 'context-menu': '' })
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    // 触屏长按：pointerdown(touch) → contextmenu（手指未抬起）
    tab.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerType: 'touch' }))
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, clientX: 200, clientY: 100 }))
    const menu = el.shadowRoot!.querySelector('.ctx-menu') as HTMLElement
    expect(menu.hidden, '长按弹出菜单').toBe(false)
    // 同一次手势抬手：pointerup 落在标签上（composed 到 document），不得当成外点
    tab.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch' }))
    expect(menu.hidden, '打开手势的抬手不能关掉刚打开的菜单').toBe(false)
    // 再来一次外部 pointerup（下一次真实外点）→ 收起
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch' }))
    expect(menu.hasAttribute('hidden'), '后续真实外点照常收起').toBe(true)
  })

  // ===== oas-tab-contextmenu（宿主自建右键菜单的原生事件通道，2026-09-26 下游需求） =====

  it('右键标签派发 oas-tab-contextmenu：detail { value, index, clientX, clientY, originalEvent }（无 context-menu 属性也派发）', () => {
    const el = mountMany(['a', 'b', 'c'])
    let detail: Record<string, unknown> | null = null
    el.addEventListener('oas-tab-contextmenu', (e) => (detail = (e as CustomEvent).detail))
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 210, clientY: 110 }))
    expect(detail!.value).toBe('b')
    expect(detail!.index).toBe(1)
    expect(detail!.clientX).toBe(210)
    expect(detail!.clientY).toBe(110)
    expect((detail!.originalEvent as MouseEvent).type, 'detail 应携带原生事件引用').toBe('contextmenu')
  })

  it('宿主 preventDefault(oas-tab-contextmenu)：内建菜单与浏览器默认菜单全抑止', () => {
    const el = mountMany(['a', 'b'], { 'context-menu': '' })
    el.addEventListener('oas-tab-contextmenu', (e) => (e as CustomEvent).preventDefault())
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 100 })
    tab.dispatchEvent(ev)
    expect(el.shadowRoot!.querySelector('.ctx-menu'), 'preventDefault 后内建菜单不应打开').toBeNull()
    expect(ev.defaultPrevented, '原生默认行为（浏览器菜单）也应被抑止').toBe(true)
  })

  it('不 preventDefault：内建菜单照常打开（既有契约零回归）', () => {
    const el = mountMany(['a', 'b'], { 'context-menu': '' })
    rightClickTab(el, 'a')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.ctx-menu')!.hidden).toBe(false)
  })

  it('空白处右键（nav 背景，非任何标签）不派发事件', () => {
    const el = mountMany(['a', 'b'])
    let fired = 0
    el.addEventListener('oas-tab-contextmenu', () => fired++)
    el.shadowRoot!.querySelector('.tablist')!.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 5 }),
    )
    expect(fired, 'nav 空白右键不派发').toBe(0)
  })

  it('键盘路径：聚焦标签按 Menu 键（ContextMenu）/ Shift+F10 → 派发事件（坐标=按钮中心）', () => {
    const el = mountMany(['a', 'b'])
    let detail: Record<string, unknown> | null = null
    el.addEventListener('oas-tab-contextmenu', (e) => (detail = (e as CustomEvent).detail))
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    tab.focus()
    tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))
    expect(detail!.value, 'Menu 键应派发').toBe('b')
    expect(typeof detail!.clientX).toBe('number')
    // Shift+F10 同通道
    detail = null
    tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }))
    expect(detail!.value, 'Shift+F10 应派发').toBe('b')
  })

  it('RTL：右键标签事件照常派发且 detail 值正确（坐标透传原生 clientX/Y）', () => {
    const el = mountMany(['a', 'b'], { dir: 'rtl' })
    let detail: Record<string, unknown> | null = null
    el.addEventListener('oas-tab-contextmenu', (e) => (detail = (e as CustomEvent).detail))
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 640, clientY: 90 }))
    expect(detail!.value).toBe('a')
    expect(detail!.clientX).toBe(640)
  })

  it('键盘 Menu 键在无聚焦标签时不派发', () => {
    const el = mountMany(['a', 'b'])
    let fired = 0
    el.addEventListener('oas-tab-contextmenu', () => fired++)
    el.shadowRoot!.querySelector('.tablist')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }),
    )
    expect(fired).toBe(0)
  })

  it('点击标签切换并派发 oas-change', async () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(el.shadowRoot!.querySelectorAll('[role="tab"]')[1] as HTMLElement).click()
    expect(detail).toEqual({ value: 'b' })
    expect(el.getAttribute('active')).toBe('b')
  })

  it('左右方向键切换', () => {
    const el = mount()
    el.shadowRoot!.querySelector('[role="tablist"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('active')).toBe('b')
  })

  it('懒渲染：未激活面板默认隐藏', () => {
    const el = mount()
    const panels = el.querySelectorAll('oas-tab-panel')
    expect((panels[1] as HTMLElement).hidden).toBe(true)
    expect((panels[0] as HTMLElement).hidden).toBe(false)
  })

  it('默认 type=line 为下划线式，无卡片类名', () => {
    const el = mount()
    expect(el.classList.contains('oas-tabs--card')).toBe(false)
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(tabs[0]!.classList.contains('tab--card')).toBe(false)
    expect(tabs[1]!.classList.contains('tab--card')).toBe(false)
  })

  it('type=card 时为卡片式，host 与标签带卡片类名', () => {
    const el = mount({ type: 'card' })
    expect(el.classList.contains('oas-tabs--card')).toBe(true)
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(tabs[0]!.classList.contains('tab--card')).toBe(true)
    expect(tabs[1]!.classList.contains('tab--card')).toBe(true)
  })

  it('type 从 line 切换为 card 时类名同步', () => {
    const el = mount()
    el.setAttribute('type', 'card')
    expect(el.classList.contains('oas-tabs--card')).toBe(true)
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(tabs[0]!.classList.contains('tab--card')).toBe(true)
  })

  it('closable：每个标签渲染关闭按钮（span tabindex=-1 无 role，避免 axe 嵌套交互违规）', () => {
    const el = mount({ closable: '' })
    const closes = el.shadowRoot!.querySelectorAll('.tab-close')
    expect(closes.length).toBe(2)
    expect(closes[0]!.tagName).toBe('SPAN')
    expect(closes[0]!.getAttribute('tabindex')).toBe('-1')
    expect(closes[0]!.getAttribute('role')).toBeNull()
    expect(closes[0]!.getAttribute('aria-label')).toBe('关闭')
  })

  it('closable：点击 × 派发 oas-close detail { key }，不自动移除、不触发切换', () => {
    const el = mount({ closable: '' })
    let detail: unknown
    let changeCount = 0
    el.addEventListener('oas-close', (e: Event) => (detail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', () => changeCount++)
    ;(el.shadowRoot!.querySelectorAll('.tab-close')[0] as HTMLElement).click()
    expect(detail).toEqual({ key: 'a' })
    expect(changeCount).toBe(0)
    expect(el.querySelectorAll('oas-tab-panel').length).toBe(2)
    expect(el.hasAttribute('active')).toBe(false)
  })

  it('closable：关闭按钮支持 Enter / Space 触发 oas-close', () => {
    const el = mount({ closable: '' })
    let keys: unknown[] = []
    el.addEventListener('oas-close', (e: Event) => keys.push((e as CustomEvent).detail.key))
    const close = el.shadowRoot!.querySelector<HTMLElement>('.tab-close')!
    close.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    close.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
    expect(keys).toEqual(['a', 'a'])
  })

  it('closable 关闭后外部移除面板，标签栏增量刷新（MutationObserver）', async () => {
    const el = mount({ closable: '' })
    el.querySelector('oas-tab-panel[value="a"]')!.remove()
    // MutationObserver 回调为微任务，先 flush 再断言
    await Promise.resolve()
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(tabs.length).toBe(1)
    expect(tabs[0]!.textContent).toContain('标签二')
  })

  it('badge：带 badge 属性的 tab 渲染徽标，未设置的不渲染', () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="标签一" value="a" badge="3"><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
      <oas-tab-panel label="标签三" value="c" badge="新"><p>内容三</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const badges = el.shadowRoot!.querySelectorAll('.tab-badge')
    expect(badges.length).toBe(2)
    expect(badges[0]!.textContent).toBe('3')
    expect(badges[1]!.textContent).toBe('新')
  })

  it('badge 徽标带 part="badge"，颜色走 --oas-tabs-badge-bg/-color 变量开口（默认 danger）', () => {
    const el = new OASTabs()
    el.innerHTML = '<oas-tab-panel label="标签" value="a" badge="3"><p>c</p></oas-tab-panel>'
    document.body.appendChild(el)
    const badge = el.shadowRoot!.querySelector('.tab-badge')!
    expect(badge.getAttribute('part')).toBe('badge')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('var(--oas-tabs-badge-bg, var(--oas-color-danger))')
    expect(css).toContain('var(--oas-tabs-badge-color, var(--oas-color-text-on-danger))')
  })

  // ===== oas-tab-panel title 悬停提示透传（吸收 pattern：读→按钮 title→panel 移除）=====

  it('panel title 属性透传 tab 按钮 title（原生 hover tooltip），并从 panel 宿主吸收移除', () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="仪表盘总览（长标题截断示例）" value="a" title="仪表盘总览：全链路监控与告警"><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="订单" value="b"><p>内容二</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const btnA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    const btnB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    expect(btnA.getAttribute('title'), '按钮 title = panel title 文本').toBe('仪表盘总览：全链路监控与告警')
    expect(btnB.getAttribute('title'), '无 title 的面板按钮不带 title').toBeNull()
    // 吸收：panel 宿主的 title 属性已被移除（防 panel 内容区出现原生 tooltip）
    const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
    expect(panelA.hasAttribute('title'), 'panel 宿主 title 属性应被吸收移除').toBe(false)
  })

  it('title 吸收后幂等：再次 update() 按钮 title 不丢（缓存驱动渲染）', () => {
    const el = new OASTabs()
    el.innerHTML = '<oas-tab-panel label="长标题示例" value="a" title="完整标题文本"><p>内容</p></oas-tab-panel>'
    document.body.appendChild(el)
    // 首次吸收完成后再触发 update（改一个无关属性）
    el.setAttribute('size', 'small')
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    expect(btn.getAttribute('title'), '幂等渲染：按钮 title 缓存仍在').toBe('完整标题文本')
  })

  it('宿主后续改写 title 属性：按钮 title 即时跟随更新并再次吸收（observer 观察 title 属性，无需等无关 update）', async () => {
    const el = new OASTabs()
    el.innerHTML = '<oas-tab-panel label="标题" value="a" title="旧提示"><p>内容</p></oas-tab-panel>'
    document.body.appendChild(el)
    const panel = el.querySelector<HTMLElement>('oas-tab-panel')!
    panel.setAttribute('title', '新提示')
    await Promise.resolve() // MutationObserver 回调（microtask）→ update 吸收
    await new Promise((r) => setTimeout(r, 0))
    // 不再 setAttribute 无关属性——observer 的 title 观察应即时触发 update
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    expect(btn.getAttribute('title'), '改写后按钮 title 即时更新').toBe('新提示')
    expect(panel.hasAttribute('title'), '改写后的 title 再次被吸收').toBe(false)
  })

  it('items JSON 通道的 title 字段同样透传按钮', () => {
    const el = new OASTabs()
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '首页', value: 'home', title: '首页（全量统计）' },
        { label: '订单', value: 'orders' },
      ]),
    )
    document.body.appendChild(el)
    const btnHome = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="home"]')!
    const btnOrders = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="orders"]')!
    expect(btnHome.getAttribute('title')).toBe('首页（全量统计）')
    expect(btnOrders.getAttribute('title')).toBeNull()
  })

  it('面板删除后同名无 title 新面板：旧 title 缓存清理不复活', async () => {
    const el = new OASTabs()
    el.innerHTML = '<oas-tab-panel label="标题" value="a" title="旧提示"><p>内容</p></oas-tab-panel>'
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!.getAttribute('title')).toBe(
      '旧提示',
    )
    // closable 场景：宿主删除带 title 的面板，再加同名 value 无 title 新面板
    el.querySelector('oas-tab-panel')!.remove()
    const fresh = document.createElement('oas-tab-panel')
    fresh.setAttribute('label', '标题')
    fresh.setAttribute('value', 'a')
    fresh.innerHTML = '<p>新内容</p>'
    el.appendChild(fresh)
    await Promise.resolve() // MutationObserver childList → update（microtask）
    await new Promise((r) => setTimeout(r, 0))
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    expect(btn.getAttribute('title'), '已删除面板的 title 缓存应被清理').toBeNull()
  })

  it('hydrate 孤儿缓存（owner=null）：后续同名无 title 面板不复活旧 title', () => {
    const el = new OASTabs()
    el.innerHTML = '<oas-tab-panel label="标题" value="a"><p>内容</p></oas-tab-panel>'
    document.body.appendChild(el)
    // 模拟 SSR hydrate 未找到对应面板留下的 owner=null 孤儿缓存项
    ;(el as unknown as { titleCache: Map<string, { text: string; owner: Element | null }> }).titleCache.set('a', {
      text: '旧提示',
      owner: null,
    })
    el.setAttribute('size', 'small') // 触发 update
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    expect(btn.getAttribute('title'), 'owner=null 孤儿缓存应判失效').toBeNull()
  })

  it('observer childList 收窄：面板内容区增删不重建标签栏；slot 标记子元素增删仍重建', async () => {
    const el = new OASTabs()
    el.innerHTML = '<oas-tab-panel label="标题" value="a"><div><p>内容</p></div></oas-tab-panel>'
    document.body.appendChild(el)
    const btnBefore = el.shadowRoot!.querySelector('[role="tab"][data-value="a"]')!
    // 内容区流式增删 → 不触发整排重建
    el.querySelector('oas-tab-panel div')!.appendChild(document.createElement('p'))
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.querySelector('[role="tab"][data-value="a"]'), '内容区增删不重建').toBe(btnBefore)
    // slot 标记子元素（slot=label）增删 → 重建（影响标签渲染）
    const s = document.createElement('span')
    s.setAttribute('slot', 'label')
    s.textContent = '自定义标签'
    el.querySelector('oas-tab-panel')!.appendChild(s)
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    const btnAfter = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    expect(btnAfter === btnBefore, 'slot 子元素增删触发重建').toBe(false)
  })

  it('tab-position=left：host 与 tablist 带纵向布局类名', () => {
    const el = mount({ 'tab-position': 'left' })
    expect(el.classList.contains('oas-tabs--vertical')).toBe(true)
    expect(el.classList.contains('oas-tabs--left')).toBe(true)
    expect(el.classList.contains('oas-tabs--right')).toBe(false)
    expect(el.classList.contains('oas-tabs--bottom')).toBe(false)
    expect(el.shadowRoot!.querySelector('[role="tablist"]')!.classList.contains('tablist--vertical')).toBe(true)
  })

  it('tab-position 默认 top，可切换 right / bottom 并同步类名', () => {
    const el = mount()
    expect(el.classList.contains('oas-tabs--vertical')).toBe(false)
    el.setAttribute('tab-position', 'right')
    expect(el.classList.contains('oas-tabs--vertical')).toBe(true)
    expect(el.classList.contains('oas-tabs--right')).toBe(true)
    el.setAttribute('tab-position', 'bottom')
    expect(el.classList.contains('oas-tabs--vertical')).toBe(false)
    expect(el.classList.contains('oas-tabs--bottom')).toBe(true)
    el.setAttribute('tab-position', 'top')
    expect(el.classList.contains('oas-tabs--bottom')).toBe(false)
    expect(el.classList.contains('oas-tabs--vertical')).toBe(false)
  })

  it('回归：tab-position=right 时 tab 内容右对齐（justify-content: flex-end）', () => {
    const el = mount({ 'tab-position': 'right' })
    expect(el.classList.contains('oas-tabs--right')).toBe(true)
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"]')!
    const computed = getComputedStyle(tab).justifyContent
    const style = readShadowStyleText(el.shadowRoot!)
    const rule = style.match(/:host\(\.oas-tabs--right\) \.tab\s*\{[^}]*\}/)?.[0] ?? ''
    // happy-dom 对 shadow 内联样式解析支持有限：计算样式能拿到则断言计算值，否则退化为 STYLE 字符串断言
    if (computed !== '') expect(computed).toBe('flex-end')
    expect(rule).toContain('justify-content: flex-end')
  })

  it('回归：tab-position=left/right 纵向 nav 去掉底部横线（border-bottom:none），仅保留侧边竖线', () => {
    for (const pos of ['left', 'right']) {
      const el = mount({ 'tab-position': pos })
      const style = readShadowStyleText(el.shadowRoot!)
      const verticalRule = style.match(/:host\(\.oas-tabs--vertical\) \.nav\s*\{[^}]*\}/)?.[0] ?? ''
      const sideRule = style.match(new RegExp(`:host\\(\\.oas-tabs--${pos}\\) \\.nav\\s*\\{[^}]*\\}`))?.[0] ?? ''
      // 纵向 nav 必须去底边框（横向默认 border-bottom 在纵向会残留为最下一条横线）
      expect(verticalRule, `vertical(${pos}) .nav 应去掉 border-bottom`).toContain('border-bottom: none')
      // left → border-right / right → border-left
      expect(sideRule, `${pos} .nav 应有侧边竖线`).toContain(pos === 'left' ? 'border-right' : 'border-left')
    }
  })

  it('回归：card + vertical + right 组合样式仍生效（盒式卡片不被右对齐破坏）', () => {
    const el = mount({ type: 'card', 'tab-position': 'right' })
    expect(el.classList.contains('oas-tabs--card')).toBe(true)
    expect(el.classList.contains('oas-tabs--vertical')).toBe(true)
    expect(el.classList.contains('oas-tabs--right')).toBe(true)
    const style = readShadowStyleText(el.shadowRoot!)
    const cardRule = style.match(/:host\(\.oas-tabs--card\.oas-tabs--vertical\) \.tab\s*\{[^}]*\}/)?.[0] ?? ''
    // 卡片盒式规则必须保留边框与圆角，且不覆盖右对齐
    expect(cardRule).toContain('border-radius: var(--oas-radius-md)')
    expect(cardRule).not.toContain('justify-content')
  })

  // ---- P1：动态增删（addable）+ 图标 tab + roving tabindex 焦点管理 ----

  it('addable：渲染 + 新增按钮（native button + aria-label 走 locale + part 暴露）', () => {
    const el = mount({ addable: '' })
    const add = el.shadowRoot!.querySelector<HTMLElement>('.tab-add')
    expect(add!.tagName).toBe('BUTTON')
    expect(add!.getAttribute('aria-label')).toBe('新增标签')
    expect(add!.getAttribute('part')).toBe('add-button')
    expect(add!.querySelectorAll('svg').length).toBe(1)
    // + 移出滚动区固定 nav：role=button（不再占位 tab），tabindex=0 进 Tab 顺序，可见
    expect(add!.getAttribute('role')).toBe('button')
    expect(add!.hasAttribute('hidden')).toBe(false)
    expect(add!.getAttribute('tabindex')).toBe('0')
    // tablist 只含真 tab
    const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
    expect(tablist.contains(add)).toBe(false)
  })

  it('未设置 addable 时 + 按钮隐藏（template 占位存在但 hidden）', () => {
    const el = mount()
    const add = el.shadowRoot!.querySelector<HTMLElement>('.tab-add')
    expect(add!.hasAttribute('hidden')).toBe(true)
  })

  it('addable：点击 + 派发 oas-add，detail 携带默认新标签文案（走 locale）', () => {
    const el = mount({ addable: '' })
    let detail: unknown
    el.addEventListener('oas-add', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('.tab-add')!.click()
    expect(detail).toEqual({ label: '新标签' })
  })

  it('addable：宿主新增面板后标签栏增量刷新，新标签激活且 roving tabindex 生效', async () => {
    const el = mount({ addable: '' })
    el.addEventListener('oas-add', () => {
      const p = document.createElement('oas-tab-panel')
      p.setAttribute('label', '新标签')
      p.setAttribute('value', 'c')
      el.appendChild(p)
      el.setAttribute('active', 'c')
    })
    el.shadowRoot!.querySelector<HTMLElement>('.tab-add')!.click()
    await Promise.resolve()
    // 排除 + 占位 tab（无 data-value），只数真实标签
    const tabs = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')]
    expect(tabs.length).toBe(3)
    expect(tabs[2]!.textContent).toContain('新标签')
    expect(tabs[2]!.getAttribute('aria-selected')).toBe('true')
    expect(tabs[2]!.getAttribute('tabindex')).toBe('0')
    expect(tabs[0]!.getAttribute('tabindex')).toBe('-1')
  })

  it('addable：点击 + 新增面板后焦点落到新标签（host 同步激活时）', async () => {
    const el = mount({ addable: '' })
    const add = el.shadowRoot!.querySelector<HTMLElement>('.tab-add')!
    add.focus()
    el.addEventListener('oas-add', () => {
      const p = document.createElement('oas-tab-panel')
      p.setAttribute('label', '新标签')
      p.setAttribute('value', 'c')
      el.appendChild(p)
      el.setAttribute('active', 'c')
    })
    add.click()
    await Promise.resolve()
    const tabs = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')]
    expect(el.shadowRoot!.activeElement).toBe(tabs[2])
  })

  it('roving tabindex：仅选中标签 tabindex=0，切换后同步', () => {
    const el = mount()
    const get = () => [...el.shadowRoot!.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('tabindex'))
    expect(get()).toEqual(['0', '-1'])
    el.setAttribute('active', 'b')
    expect(get()).toEqual(['-1', '0'])
  })

  it('方向键切换后焦点落到新激活标签（roving）', () => {
    const el = mount()
    const first = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"]')!
    first.focus()
    el.shadowRoot!.querySelector('[role="tablist"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(el.getAttribute('active')).toBe('b')
    expect(el.shadowRoot!.activeElement).toBe(tabs[1])
  })

  it('关闭并移除激活标签后，焦点落到剩余选中标签', async () => {
    const el = mount({ closable: '', active: 'a' })
    const first = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"]')!
    first.focus()
    el.addEventListener('oas-close', (e) => {
      const key = (e as CustomEvent).detail.key
      el.querySelector(`oas-tab-panel[value="${key}"]`)!.remove()
      el.setAttribute('active', 'b')
    })
    el.shadowRoot!.querySelector<HTMLElement>('.tab-close')!.click()
    await Promise.resolve()
    const tabs = el.shadowRoot!.querySelectorAll('[role="tab"]')
    expect(tabs.length).toBe(1)
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true')
    expect(tabs[0]!.getAttribute('tabindex')).toBe('0')
    expect(el.shadowRoot!.activeElement).toBe(tabs[0])
  })

  it('动态增删后 roving tabindex 与 aria-selected 保持（键盘可循环到新标签）', async () => {
    const el = mount({ addable: '' })
    const p = document.createElement('oas-tab-panel')
    p.setAttribute('label', '新标签')
    p.setAttribute('value', 'c')
    el.appendChild(p)
    await Promise.resolve()
    const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('active')).toBe('c')
    // 排除 + 占位 tab（无 data-value）
    const tabs = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')]
    expect(tabs[2]!.getAttribute('aria-selected')).toBe('true')
    expect(tabs[2]!.getAttribute('tabindex')).toBe('0')
    expect(tabs[0]!.getAttribute('tabindex')).toBe('-1')
    // 循环回第一项
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(el.getAttribute('active')).toBe('a')
  })

  it('a11y：addable 时 tablist 只含真 tab（+ 按钮移出滚动区固定在 nav），+ 为 button 进 Tab 顺序', () => {
    const el = mount({ addable: '' })
    const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
    const nav = el.shadowRoot!.querySelector('.nav')!
    // tablist 直接子元素全部是真 tab（+ 已移出滚动区）
    const children = [...tablist.children]
    expect(children.every((c) => c.getAttribute('role') === 'tab' && c.hasAttribute('data-value'))).toBe(true)
    // + 按钮在 nav（滚动区外），role=button、可聚焦
    const add = nav.querySelector('.tab-add')!
    expect(tablist.contains(add)).toBe(false) // 不在 tablist 内
    expect(add.getAttribute('role')).toBe('button')
    expect(add.getAttribute('tabindex')).toBe('0')
  })

  it('addable：溢出时 + 按钮固定在标签栏末尾，不随 tablist 滚动被遮挡', () => {
    const el = new OASTabs()
    el.setAttribute('addable', '')
    el.innerHTML = Array.from(
      { length: 10 },
      (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c${i}</p></oas-tab-panel>`,
    ).join('')
    document.body.appendChild(el)
    const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
    Object.defineProperty(tablist, 'scrollWidth', { value: 1200, configurable: true })
    Object.defineProperty(tablist, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(tablist, 'scrollLeft', { value: 800, writable: true, configurable: true })
    ;(el as any).update()
    const add = el.shadowRoot!.querySelector('.tab-add')!
    // + 在 nav（不在滚动的 tablist 内）→ 不随滚动位移，始终可见
    expect(tablist.contains(add)).toBe(false)
    expect((el.shadowRoot!.querySelector('.nav') as HTMLElement).contains(add)).toBe(true)
  })

  it('icon：tab 渲染查表内联 SVG，装饰性对读屏隐藏', () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="消息" value="a" icon="mail"><p>内容</p></oas-tab-panel>
      <oas-tab-panel label="搜索" value="b" icon="search"><p>内容</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const icons = el.shadowRoot!.querySelectorAll('.tab-icon')
    expect(icons.length).toBe(2)
    const svg = icons[0]!.querySelector('svg')
    expect(icons[0]!.getAttribute('aria-hidden')).toBe('true')
    expect(svg!.getAttribute('aria-hidden')).toBe('true')
    // 非法 icon 名不渲染图标容器
    const bad = new OASTabs()
    bad.innerHTML = '<oas-tab-panel label="X" value="x" icon="not-exist"><p>内容</p></oas-tab-panel>'
    document.body.appendChild(bad)
    expect(bad.shadowRoot!.querySelector('.tab-icon')).toBeNull()
  })

  it('icon slot：面板直接子元素 [slot="icon"] 克隆进标签图标位', () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="星标" value="a"><span slot="icon">⭐</span><p>内容</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const icon = el.shadowRoot!.querySelector<HTMLElement>('.tab-icon')
    expect(icon!.textContent).toContain('⭐')
    expect(icon!.getAttribute('aria-hidden')).toBe('true')
  })

  it('icon 属性优先于 slot="icon"，图标 + 文字顺序在标签内', () => {
    const el = new OASTabs()
    el.innerHTML = `
      <oas-tab-panel label="星标" value="a" icon="star"><span slot="icon">⭐</span><p>内容</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    const btn = el.shadowRoot!.querySelector('[role="tab"]')!
    const icon = btn.querySelector<HTMLElement>('.tab-icon')!
    expect(icon.querySelectorAll('svg').length).toBe(1)
    expect(icon.textContent).not.toContain('⭐')
    // 图标在文字之前
    expect(btn.children[0]!.classList.contains('tab-icon')).toBe(true)
  })

  it('非激活 tab hover 反馈：line 与 card 两模式均有规则且不覆盖选中项', () => {
    const el = mount({ type: 'card' })
    const style = readShadowStyleText(el.shadowRoot!)
    const lineHover = style.match(/\.tab:not\(\[aria-selected='true'\]\):hover\s*\{[^}]*\}/)?.[0] ?? ''
    const cardHover =
      style.match(/:host\(\.oas-tabs--card\) \.tab:not\(\[aria-selected='true'\]\):hover\s*\{[^}]*\}/)?.[0] ?? ''
    expect(lineHover).toContain('background')
    expect(lineHover).toContain('var(--oas-color-primary)')
    expect(cardHover).toContain('color-mix')
  })

  // ===== 批次 1：disabled / size / centered / justified =====

  describe('disabled tab', () => {
    function mountDisabled(): OASTabs {
      const el = new OASTabs()
      el.innerHTML = `
        <oas-tab-panel label="标签一" value="a"><p>内容一</p></oas-tab-panel>
        <oas-tab-panel label="标签二" value="b" disabled><p>内容二</p></oas-tab-panel>
        <oas-tab-panel label="标签三" value="c"><p>内容三</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      return el
    }

    it('disabled 标签渲染 aria-disabled + disabled 属性', () => {
      const el = mountDisabled()
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')
      expect(tabs[1]!.getAttribute('aria-disabled')).toBe('true')
      expect(tabs[0]!.hasAttribute('aria-disabled')).toBe(false)
    })

    it('点击 disabled 标签不切换、不派发 oas-change', () => {
      const el = mountDisabled()
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.click()
      expect(fired).toBe(0)
      expect(el.getAttribute('active')).toBeNull()
    })

    it('方向键跳过 disabled 标签', () => {
      const el = mountDisabled()
      const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      // 从 a 出发，跳过 disabled 的 b，落到 c
      expect(el.getAttribute('active')).toBe('c')
    })

    it('disabled 标签不可聚焦（tabindex -1）', () => {
      const el = mountDisabled()
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')
      expect(tabs[1]!.getAttribute('tabindex')).toBe('-1')
    })
  })

  describe('size 档位', () => {
    it('size 属性映射到 host 类，驱动标签尺寸', () => {
      for (const size of ['small', 'large'] as const) {
        const el = mount({ size })
        expect(el.classList.contains(`oas-tabs--${size}`)).toBe(true)
      }
    })

    it('size 样式走 CSS 变量（字号/内边距随档位变化）', () => {
      const el = mount({ size: 'small' })
      const style = readShadowStyleText(el.shadowRoot!)
      expect(style).toMatch(/oas-tabs--small/)
      expect(style).toMatch(/font-size/)
    })

    it('非法 size 值回落 medium 并告警', () => {
      const warn: unknown[][] = []
      const orig = console.warn
      console.warn = (...a: unknown[]) => warn.push(a)
      const el = mount({ size: 'huge' })
      console.warn = orig
      expect(el.classList.contains('oas-tabs--medium')).toBe(true)
      expect(warn.length).toBe(1)
    })
  })

  describe('centered / justified 布局', () => {
    it('centered：标签栏居中', () => {
      const el = mount({ centered: '' })
      const style = readShadowStyleText(el.shadowRoot!)
      expect(el.classList.contains('oas-tabs--centered')).toBe(true)
      expect(style).toMatch(/oas-tabs--centered[^{]*\{[^}]*justify-content:\s*center/)
    })

    it('justified：标签均分占满', () => {
      const el = mount({ justified: '' })
      const style = readShadowStyleText(el.shadowRoot!)
      expect(el.classList.contains('oas-tabs--justified')).toBe(true)
      expect(style).toMatch(/oas-tabs--justified[^{]*\.tab[^{]*\{[^}]*flex:\s*1/)
    })
  })

  // ===== 批次 2a：溢出滚动箭头 =====

  describe('溢出滚动箭头', () => {
    function mountMany(): OASTabs {
      const el = new OASTabs()
      const panels = Array.from(
        { length: 10 },
        (_, i) => `<oas-tab-panel label="标签${i + 1}" value="t${i}"><p>内容${i + 1}</p></oas-tab-panel>`,
      ).join('')
      el.innerHTML = panels
      document.body.appendChild(el)
      return el
    }

    /** mock tablist 的溢出几何（jsdom 无布局） */
    function mockOverflow(el: OASTabs, scrollWidth: number, clientWidth: number): void {
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', { value: scrollWidth, configurable: true })
      Object.defineProperty(tablist, 'clientWidth', { value: clientWidth, configurable: true })
    }

    it('溢出时出现滚动箭头，未溢出时隐藏', () => {
      const el = mountMany()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      // 未溢出：scrollWidth == clientWidth
      mockOverflow(el, 500, 500)
      el.dispatchEvent(new Event('resize'))
      // 触发重新检测（调用内部 sync）
      ;(el as any).syncScrollControls?.()
      expect(el.shadowRoot!.querySelector('.scroll-start')!.hasAttribute('hidden')).toBe(true)
      // 溢出
      mockOverflow(el, 1000, 500)
      ;(el as any).syncScrollControls?.()
      expect(el.shadowRoot!.querySelector('.scroll-start')!.hasAttribute('hidden')).toBe(false)
      expect(el.shadowRoot!.querySelector('.scroll-end')!.hasAttribute('hidden')).toBe(false)
      void tablist
    })

    it('箭头 aria-label 走 locale，且为原生 button', () => {
      const el = mountMany()
      mockOverflow(el, 1000, 500)
      ;(el as any).syncScrollControls?.()
      const prev = el.shadowRoot!.querySelector('.scroll-start') as HTMLButtonElement
      const next = el.shadowRoot!.querySelector('.scroll-end') as HTMLButtonElement
      expect(prev.tagName).toBe('BUTTON')
      expect(prev.getAttribute('aria-label')).toBe('向前滚动标签')
      expect(next.getAttribute('aria-label')).toBe('向后滚动标签')
    })

    it('点击箭头滚动 tablist（scrollBy）', () => {
      const el = mountMany()
      mockOverflow(el, 1000, 500)
      ;(el as any).syncScrollControls?.()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      let scrolled = 0
      tablist.scrollBy = ((opts: ScrollToOptions) => {
        scrolled = (opts.left as number) ?? 0
      }) as typeof tablist.scrollBy
      ;(el.shadowRoot!.querySelector('.scroll-end') as HTMLElement).click()
      expect(scrolled).toBe(300) // clientWidth 500 * 0.6
    })

    it('without-scroll-controls 关闭箭头（溢出也不显示）', () => {
      const el = new OASTabs()
      el.setAttribute('without-scroll-controls', '')
      el.innerHTML = Array.from(
        { length: 10 },
        (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      mockOverflow(el, 1000, 500)
      ;(el as any).syncScrollControls?.()
      expect(el.shadowRoot!.querySelector('.scroll-start')!.hasAttribute('hidden')).toBe(true)
    })
  })

  // ===== 批次 2b：more 视口外镜像下拉（滚动 + 视口外 tab 快捷跳转，通用） =====

  describe('more 视口外镜像下拉', () => {
    /**
     * mock 滚动几何（jsdom 无布局）：tablist scrollWidth/clientWidth/scrollLeft +
     * 各 tab offsetLeft/offsetWidth（每个 100px 宽，连续排布）
     */
    function mountMore(count = 10, eachWidth = 100, clientWidth = 400): OASTabs {
      const el = new OASTabs()
      el.setAttribute('more', '')
      // more 下拉缺省 portal（on）后开态面板搬进 body 级宿主，shadow 作用域查询落空——
      // 本套件断言原位路径，统一 portal="off"（缺省 on 行为由下方 portal 专测覆盖）
      el.setAttribute('portal', 'off')
      el.innerHTML = Array.from(
        { length: count },
        (_, i) => `<oas-tab-panel label="标签${i + 1}" value="t${i}"><p>内容${i + 1}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', {
        value: count * eachWidth,
        configurable: true,
      })
      Object.defineProperty(tablist, 'clientWidth', { value: clientWidth, configurable: true })
      Object.defineProperty(tablist, 'scrollLeft', { value: 0, writable: true, configurable: true })
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')
      tabs.forEach((t, i) => {
        Object.defineProperty(t, 'offsetWidth', { value: eachWidth, configurable: true })
        Object.defineProperty(t, 'offsetLeft', { value: i * eachWidth, configurable: true })
      })
      return el
    }

    it('more 模式 tab 全部渲染不隐藏（无 data-overflowed display 收缩）', () => {
      const el = mountMore()
      ;(el as any).syncMore?.()
      const hidden = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')].filter((t) =>
        t.hasAttribute('data-overflowed'),
      )
      expect(hidden.length).toBe(0)
    })

    it('溢出时 more 按钮显示，不溢出时隐藏', () => {
      const el = mountMore(10, 100, 400) // 1000 > 400 溢出
      ;(el as any).syncMore?.()
      expect(el.shadowRoot!.querySelector('.more-btn')!.hasAttribute('hidden')).toBe(false)
      const el2 = mountMore(3, 100, 1000) // 300 < 1000 不溢出
      ;(el2 as any).syncMore?.()
      expect(el2.shadowRoot!.querySelector('.more-btn')!.hasAttribute('hidden')).toBe(true)
    })

    it('#18 部分滚出的 tab 也计入 offview 并进下拉（按钮显示、下拉非空）', () => {
      // overflow=400>391，t3 部分滚出（右缘 400 > 视口 390）→ 计入 offview；下拉含 t3，按钮显示
      const el = mountMore(4, 100, 390)
      ;(el as any).syncMore?.()
      expect(el.shadowRoot!.querySelector('.more-btn')!.hasAttribute('hidden')).toBe(false)
      const offview = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-offview]')].map((t) =>
        t.getAttribute('data-value'),
      )
      expect(offview).toEqual(['t3'])
      // 下拉非空：点开 more 应有条目
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      expect(el.shadowRoot!.querySelectorAll('.more-item').length).toBe(1)
    })

    it('#18 offview 判定为「不完全可见」：部分滚出右缘/左缘都计入，完全可见不计入', () => {
      // 视口 390，t3 右缘 400 超出 → offview；t0-t2 完全可见 → 不计入
      const el = mountMore(4, 100, 390)
      ;(el as any).updateMoreOffview?.()
      const offview = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-offview]')].map((t) =>
        t.getAttribute('data-value'),
      )
      expect(offview).toEqual(['t3'])
      // 滚出 50px：视口变 50~440，t0 左缘部分滚出（0<50）计入 offview；t3（300-400 全在视口内）不计入
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      ;(tablist as any).scrollLeft = 50
      ;(el as any).updateMoreOffview?.()
      const offview2 = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-offview]')].map((t) =>
        t.getAttribute('data-value'),
      )
      expect(offview2).toEqual(['t0'])
    })

    it('more 下拉列出当前滚动视口之外的 tab', () => {
      const el = mountMore(10, 100, 400) // 视口 0~400，可见 t0-t3，视口外 t4-t9
      ;(el as any).syncMore?.()
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      const dropValues = [...el.shadowRoot!.querySelectorAll('.more-item')].map((i) => i.getAttribute('data-value'))
      // 视口外 t4-t9（下拉里），视口内 t0-t3 不在
      expect(dropValues).toContain('t9')
      expect(dropValues).not.toContain('t0')
      expect(dropValues).not.toContain('t3')
    })

    it('点选下拉项平滑滚动到可见区（scrollIntoView smooth）并激活', async () => {
      const el = mountMore(10, 100, 400)
      ;(el as any).syncMore?.()
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      const scrollCalls: { behavior?: string }[] = []
      const origSIV = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element, opts?: ScrollIntoViewOptions) {
        scrollCalls.push(opts ?? {})
      }
      const item = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')].find(
        (i) => i.getAttribute('data-value') === 't9',
      )!
      item.click()
      await Promise.resolve()
      Element.prototype.scrollIntoView = origSIV
      // 点选后平滑滚动（smooth）到可见区 + 激活
      expect(scrollCalls.some((o) => o.behavior === 'smooth')).toBe(true)
      expect(el.getAttribute('active')).toBe('t9')
    })

    it('滚动后视口外集合更新（滚到中部后下拉内容变化）', async () => {
      const el = mountMore(10, 100, 400)
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      ;(el as any).syncMore?.()
      // 初始 scrollLeft=0：视口外 t4-t9
      const before = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-offview]')].map((t) =>
        t.getAttribute('data-value'),
      )
      expect(before).toContain('t9')
      expect(before).not.toContain('t0')
      // 滚到最右（scrollLeft=600）：视口 600~1000，t0-t3 滚出视口（左），t6-t9 可见
      Object.defineProperty(tablist, 'scrollLeft', { value: 600, configurable: true })
      ;(el as any).updateMoreOffview?.()
      const after = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-offview]')].map((t) =>
        t.getAttribute('data-value'),
      )
      expect(after).toContain('t0') // 左侧滚出
      expect(after).not.toContain('t9') // 右侧已在视口
    })

    it('键盘导航：moreBtn Enter/ArrowDown 打开并聚焦第一项；ArrowUp/Down/Home/End 遍历；Enter 激活；Escape 收起回焦 moreBtn（键盘可达溢出标签）', async () => {
      const el = mountMore(10, 100, 400)
      ;(el as any).syncMore?.()
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      // moreBtn ArrowDown 打开下拉并聚焦第一项（非搜索框）
      moreBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')]
      expect(items.length).toBe(6)
      const activeEl = el.shadowRoot!.activeElement as HTMLElement
      expect(activeEl.classList.contains('more-item'), '打开后首焦点应落第一项').toBe(true)
      expect(activeEl.getAttribute('data-value')).toBe(items[0]!.getAttribute('data-value'))
      // ArrowDown 移到下一项
      el.shadowRoot!.querySelector('.more-dropdown')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      )
      expect(el.shadowRoot!.activeElement).toBe(items[1])
      // ArrowUp 回上一项
      el.shadowRoot!.querySelector('.more-dropdown')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
      )
      expect(el.shadowRoot!.activeElement).toBe(items[0])
      // End 跳末项
      el.shadowRoot!.querySelector('.more-dropdown')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
      )
      expect(el.shadowRoot!.activeElement).toBe(items[items.length - 1])
      // Home 回首项
      el.shadowRoot!.querySelector('.more-dropdown')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
      )
      expect(el.shadowRoot!.activeElement).toBe(items[0])
      // Enter 激活当前项（等价点选：滚动 + 激活 value）
      const firstValue = items[0]!.getAttribute('data-value')!
      el.shadowRoot!.querySelector('.more-dropdown')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      )
      await Promise.resolve()
      expect(el.getAttribute('active')).toBe(firstValue)
      // 重新打开后 Escape 收起并回焦 moreBtn
      moreBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      el.shadowRoot!.querySelector('.more-dropdown')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
      expect(el.shadowRoot!.querySelector('.more-dropdown')!.hasAttribute('hidden')).toBe(true)
      expect(el.shadowRoot!.activeElement).toBe(moreBtn)
    })

    it('搜索框键盘：ArrowDown 从搜索进入第一项、Escape 从搜索收起（焦点不再卡死在搜索框）', () => {
      const el = mountMore(10, 100, 400)
      ;(el as any).syncMore?.()
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      const search = el.shadowRoot!.querySelector('.more-search') as HTMLInputElement
      if (search.hidden) return // 项 ≤5 无搜索框则跳过
      search.focus()
      const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')]
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      expect(el.shadowRoot!.activeElement).toBe(items[0])
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(el.shadowRoot!.querySelector('.more-dropdown')!.hasAttribute('hidden')).toBe(true)
    })
  })

  // ===== 批次 3a：panel-mode 面板显隐策略（keep/lazy/destroy） =====

  describe('panel-mode 面板显隐策略', () => {
    function mountMode(mode: string): OASTabs {
      const el = new OASTabs()
      el.setAttribute('panel-mode', mode)
      el.innerHTML = `
        <oas-tab-panel label="标签一" value="a"><p class="pa">内容一</p></oas-tab-panel>
        <oas-tab-panel label="标签二" value="b"><p class="pb">内容二</p></oas-tab-panel>
        <oas-tab-panel label="标签三" value="c"><p class="pc">内容三</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      return el
    }
    const panelOf = (el: OASTabs, v: string) => el.querySelector(`oas-tab-panel[value="${v}"]`) as HTMLElement

    it('keep（默认）：未激活面板 hidden 但内容保留 DOM', () => {
      const el = mountMode('keep')
      expect(panelOf(el, 'b').hidden).toBe(true)
      expect(panelOf(el, 'b').querySelectorAll('.pb').length).toBe(1) // 内容保留
    })

    it('lazy：未访问的未激活面板子节点被暂存（不挂载）', () => {
      const el = mountMode('lazy')
      // 初始激活 a；b/c 未访问，子节点被暂存
      expect(panelOf(el, 'b').querySelector('.pb')).toBeNull()
      expect(panelOf(el, 'c').querySelector('.pc')).toBeNull()
      expect(panelOf(el, 'a').querySelectorAll('.pa').length).toBe(1) // 激活的正常
    })

    it('lazy：首次激活后面板内容挂载并保留（再次切走不卸载）', async () => {
      const el = mountMode('lazy')
      el.setAttribute('active', 'b')
      await Promise.resolve()
      expect(panelOf(el, 'b').querySelectorAll('.pb').length).toBe(1) // 首次激活挂载
      el.setAttribute('active', 'a')
      await Promise.resolve()
      expect(panelOf(el, 'b').querySelectorAll('.pb').length).toBe(1) // 访问过后保留
    })

    it('destroy：切走时卸载非激活面板子节点，切回时重挂', async () => {
      const el = mountMode('destroy')
      expect(panelOf(el, 'a').querySelectorAll('.pa').length).toBe(1)
      el.setAttribute('active', 'b')
      await Promise.resolve()
      expect(panelOf(el, 'a').querySelector('.pa')).toBeNull() // 切走卸载
      expect(panelOf(el, 'b').querySelectorAll('.pb').length).toBe(1)
      el.setAttribute('active', 'a')
      await Promise.resolve()
      expect(panelOf(el, 'a').querySelectorAll('.pa').length).toBe(1) // 切回重挂
      expect(panelOf(el, 'b').querySelector('.pb')).toBeNull()
    })

    it('非法 panel-mode 回落 keep 并告警', () => {
      const warn: unknown[][] = []
      const orig = console.warn
      console.warn = (...a: unknown[]) => warn.push(a)
      mountMode('bogus')
      console.warn = orig
      expect(warn.length).toBe(1)
    })
  })

  // ===== 批次 3b：activation 手动激活 =====

  describe('activation 激活模式', () => {
    it('auto（默认）：方向键立即切换面板', () => {
      const el = mount()
      el.shadowRoot!.querySelector('[role="tablist"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight' }),
      )
      expect(el.getAttribute('active')).toBe('b')
    })

    it('manual：方向键只移动焦点不切换，Enter 才切换', () => {
      const el = mount({ activation: 'manual' })
      const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      // 焦点移到 b 但 active 未变
      expect(el.getAttribute('active') ?? 'a').toBe('a')
      // 焦点在 b 上按 Enter 切换
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      tabB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(el.getAttribute('active')).toBe('b')
    })
  })

  // ===== 批次 3c：animated 动画 =====

  describe('animated 动画', () => {
    it('animated 开启：标签选中态与面板过渡带 transition', () => {
      const el = mount({ animated: '' })
      const style = readShadowStyleText(el.shadowRoot!)
      expect(el.classList.contains('oas-tabs--animated')).toBe(true)
      expect(style).toMatch(/oas-tabs--animated[^{]*\.tab[^{]*\{[^}]*transition/)
    })
  })

  // ===== 批次 4a：oas-before-change 切换前拦截 =====

  describe('oas-before-change 拦截', () => {
    it('默认不拦截：before-change 派发后正常切换', () => {
      const el = mount()
      let beforeDetail: unknown
      el.addEventListener('oas-before-change', (e) => (beforeDetail = (e as CustomEvent).detail))
      el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.click()
      expect(beforeDetail).toEqual({ value: 'b' })
      expect(el.getAttribute('active')).toBe('b')
    })

    it('preventDefault 拦截切换（active 不变、不派发 oas-change）', () => {
      const el = mount()
      el.addEventListener('oas-before-change', (e) => e.preventDefault())
      let changed = 0
      el.addEventListener('oas-change', () => changed++)
      el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.click()
      expect(changed).toBe(0)
      expect(el.getAttribute('active')).toBeNull()
    })

    it('键盘切换同样可被拦截', () => {
      const el = mount()
      el.addEventListener('oas-before-change', (e) => e.preventDefault())
      el.shadowRoot!.querySelector('[role="tablist"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight' }),
      )
      expect(el.getAttribute('active')).toBeNull()
    })
  })

  // ===== 批次 4b：editable 双击重命名 =====

  describe('editable 双击重命名', () => {
    function mountEditable(): OASTabs {
      const el = new OASTabs()
      el.innerHTML = `
        <oas-tab-panel label="文档一" value="a" editable><p>内容一</p></oas-tab-panel>
        <oas-tab-panel label="文档二" value="b"><p>内容二</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      return el
    }

    it('editable 标签双击进入编辑态（label 替换为 input）', () => {
      const el = mountEditable()
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input')
      expect((input as HTMLInputElement).value).toBe('文档一')
    })

    it('非 editable 标签双击不进入编辑态', () => {
      const el = mountEditable()
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      tabB.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      expect(tabB.querySelector('.tab-rename-input')).toBeNull()
    })

    it('Enter 确认重命名，派发 oas-rename {value, label}', async () => {
      const el = mountEditable()
      let detail: unknown
      el.addEventListener('oas-rename', (e) => (detail = (e as CustomEvent).detail))
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      input.value = '重命名后'
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve()
      expect(detail).toEqual({ value: 'a', label: '重命名后' })
      // 编辑态退出：重建后的新标签无 input（label 已更新为新值）
      const tabNew = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabNew.querySelector('.tab-rename-input')).toBeNull()
      expect(tabNew.querySelector('.tab-label')!.textContent).toBe('重命名后')
    })

    it('IME 组合态 Enter 不提交页签重命名且不 preventDefault，组合结束后恢复', async () => {
      const el = mountEditable()
      const details: unknown[] = []
      el.addEventListener('oas-rename', (e) => details.push((e as CustomEvent).detail))
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      input.value = '中文页签'

      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      const composingEv = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      })
      input.dispatchEvent(composingEv)
      expect(composingEv.defaultPrevented).toBe(false)
      const legacyEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      Object.defineProperty(legacyEv, 'keyCode', { value: 229 })
      input.dispatchEvent(legacyEv)
      expect(legacyEv.defaultPrevented).toBe(false)
      expect(details).toEqual([])
      expect(tabA.querySelector('.tab-rename-input'), '组合态 Enter 不得退出重命名').toBeInstanceOf(HTMLInputElement)

      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      const normalEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      input.dispatchEvent(normalEv)
      expect(normalEv.defaultPrevented).toBe(true)
      await Promise.resolve()
      expect(details).toEqual([{ value: 'a', label: '中文页签' }])
    })

    it('Esc 取消重命名，不派发事件', async () => {
      const el = mountEditable()
      let fired = 0
      el.addEventListener('oas-rename', () => fired++)
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      input.value = '改了但取消'
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await Promise.resolve()
      expect(fired).toBe(0)
      // 取消后恢复原 label，无 input
      const tabNew = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabNew.querySelector('.tab-rename-input')).toBeNull()
      expect(tabNew.querySelector('.tab-label')!.textContent).toBe('文档一')
    })

    it('失焦保存（commit on blur）：点击非编辑区域提交修改并派发 oas-rename', async () => {
      // 通用（通用编辑场景）：失焦默认保存，取消走 Esc 显式表达
      const el = mountEditable()
      let detail: unknown
      el.addEventListener('oas-rename', (e) => (detail = (e as CustomEvent).detail))
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      input.value = '失焦保存的新名'
      input.dispatchEvent(new FocusEvent('blur'))
      await Promise.resolve()
      expect(detail).toEqual({ value: 'a', label: '失焦保存的新名' })
      const tabNew = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabNew.querySelector('.tab-label')!.textContent).toBe('失焦保存的新名')
    })

    it('失焦时内容未变（或与原值相同）不派发事件', async () => {
      const el = mountEditable()
      let fired = 0
      el.addEventListener('oas-rename', () => fired++)
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      // 值未改，直接 blur——不应派发
      input.dispatchEvent(new FocusEvent('blur'))
      await Promise.resolve()
      expect(fired).toBe(0)
    })

    it('编辑框初始宽度贴合原标签宽度（不用 input 默认宽度，防布局跳动）', () => {
      const el = mountEditable()
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const labelEl = tabA.querySelector('.tab-label') as HTMLElement
      // mock 原标签宽度（jsdom 无布局）
      Object.defineProperty(labelEl, 'offsetWidth', { value: 96, configurable: true })
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      // 初始宽度应贴合原标签（非默认 209px 输入框宽度）
      expect(input.style.width).toBe('96px')
    })

    it('编辑框高度贴合原标签高度（input 固有高度 ≠ span 行高，差值会致 tab 晃动）', () => {
      const el = mountEditable()
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const labelEl = tabA.querySelector('.tab-label') as HTMLElement
      Object.defineProperty(labelEl, 'offsetWidth', { value: 96, configurable: true })
      Object.defineProperty(labelEl, 'offsetHeight', { value: 18, configurable: true })
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      expect(input.style.height).toBe('18px')
    })

    it('编辑框随输入内容自适应增长（input 事件更新宽度，不小于原标签宽）', () => {
      const el = mountEditable()
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const labelEl = tabA.querySelector('.tab-label') as HTMLElement
      Object.defineProperty(labelEl, 'offsetWidth', { value: 96, configurable: true })
      tabA.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      const input = tabA.querySelector('.tab-rename-input') as HTMLInputElement
      // 输入更长内容，mock scrollWidth 增长
      input.value = '这是一个非常非常长的新标签名称'
      Object.defineProperty(input, 'scrollWidth', { value: 240, configurable: true })
      input.dispatchEvent(new Event('input', { bubbles: true }))
      expect(input.style.width).toBe('240px')
    })
  })

  // ===== 批次 4c：sortable 拖拽排序 =====

  describe('sortable 拖拽排序', () => {
    it('sortable 标签可拖拽（draggable 属性）', () => {
      const el = mount({ sortable: '' })
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')
      tabs.forEach((t) => expect(t.getAttribute('draggable')).toBe('true'))
    })

    it('非 sortable 标签不可拖拽', () => {
      const el = mount()
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')
      tabs.forEach((t) => expect(t.getAttribute('draggable')).not.toBe('true'))
    })

    it('拖拽落点换位后派发 oas-reorder {fromIndex, toIndex}', () => {
      const el = mount({ sortable: '' })
      let detail: unknown
      el.addEventListener('oas-reorder', (e) => (detail = (e as CustomEvent).detail))
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')
      const dataTransfer = {
        setData: () => {},
        getData: () => 'a',
        effectAllowed: '',
        dropEffect: '',
      } as unknown as DataTransfer
      // 拖 a 到 b 上
      tabs[0]!.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dataTransfer as DataTransfer }))
      tabs[1]!.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dataTransfer as DataTransfer }))
      tabs[1]!.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dataTransfer as DataTransfer }))
      expect(detail).toEqual({ fromIndex: 0, toIndex: 1 })
    })
  })

  // ===== 批次 5a：嵌套 tabs =====

  describe('嵌套 tabs', () => {
    it('外层 tabs 只识别直接子面板，不抓嵌套 tabs 的面板', () => {
      const el = new OASTabs()
      el.innerHTML = `
        <oas-tab-panel label="外层一" value="outer-a"><p>外层内容一</p></oas-tab-panel>
        <oas-tab-panel label="外层二" value="outer-b">
          <oas-tabs active="inner-x">
            <oas-tab-panel label="内层甲" value="inner-x"><p>内层内容甲</p></oas-tab-panel>
            <oas-tab-panel label="内层乙" value="inner-y"><p>内层内容乙</p></oas-tab-panel>
          </oas-tabs>
        </oas-tab-panel>
      `
      document.body.appendChild(el)
      // 外层 tablist 只应有 2 个标签（不抓内层面板）
      const outerTabs = el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')
      expect(outerTabs.length).toBe(2)
      const values = [...outerTabs].map((t) => t.getAttribute('data-value'))
      expect(values).toEqual(['outer-a', 'outer-b'])
      // 内层 tabs 独立渲染自己的标签
      const inner = el.querySelector('oas-tab-panel[value="outer-b"] oas-tabs') as OASTabs
      const innerTabs = inner.shadowRoot!.querySelectorAll('[role="tab"][data-value]')
      expect(innerTabs.length).toBe(2)
      expect(inner.getAttribute('active')).toBe('inner-x')
    })
  })

  // ===== 批次 5b：slot="label" 自定义标签 =====

  describe('slot="label" 自定义标签', () => {
    it('面板直接子元素 slot="label" 克隆进标签位（替代默认文本）', () => {
      const el = new OASTabs()
      el.innerHTML = `
        <oas-tab-panel label="普通" value="a"><p>内容一</p></oas-tab-panel>
        <oas-tab-panel label="自定义" value="b"><span slot="label"><strong style="color:red">富文本标签</strong></span><p>内容二</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      const labelSlot = tabB.querySelector('.tab-label')
      // 自定义内容克隆进标签位（含富文本节点）
      expect(labelSlot!.querySelectorAll('strong').length).toBe(1)
      expect(labelSlot!.textContent).toContain('富文本标签')
      // 普通标签仍是纯文本
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabA.querySelector('.tab-label')!.textContent).toBe('普通')
    })
  })

  // ===== 批次 6a：滚轮横向滚动 + 新增自动滚到可见 =====

  describe('滚轮滑动标签', () => {
    function mountOverflow(): OASTabs {
      const el = new OASTabs()
      el.innerHTML = Array.from(
        { length: 10 },
        (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c${i}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', { value: 1200, configurable: true })
      Object.defineProperty(tablist, 'clientWidth', { value: 400, configurable: true })
      return el
    }

    it('溢出时滚轮纵向滚动转为横向滑动标签（deltaY → scrollLeft）', () => {
      const el = mountOverflow()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      let scrollLeftVal = 0
      Object.defineProperty(tablist, 'scrollLeft', {
        get: () => scrollLeftVal,
        set: (v) => (scrollLeftVal = v),
        configurable: true,
      })
      tablist.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }))
      expect(scrollLeftVal).toBe(100) // deltaY 原样转横向（RTL 才取反）
    })

    it('未溢出时滚轮不拦截（放行页面正常滚动）', () => {
      const el = mount()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', { value: 300, configurable: true })
      Object.defineProperty(tablist, 'clientWidth', { value: 300, configurable: true })
      const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
      tablist.dispatchEvent(ev)
      // 未溢出：不 preventDefault，事件未被拦截
      expect(ev.defaultPrevented).toBe(false)
    })

    it('溢出时滚轮拦截（preventDefault 阻止页面纵向滚动）', () => {
      const el = mountOverflow()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollLeft', { value: 0, writable: true, configurable: true })
      const ev = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
      tablist.dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(true)
    })
  })

  describe('新增标签自动滚到可见', () => {
    it('新增标签（溢出时在最右）激活后自动滚动到可见区域', async () => {
      const el = new OASTabs()
      el.setAttribute('addable', '')
      el.innerHTML = Array.from(
        { length: 8 },
        (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c${i}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', { value: 1200, configurable: true })
      Object.defineProperty(tablist, 'clientWidth', { value: 400, configurable: true })
      // 追踪 scrollIntoView 调用
      const scrollCalls: string[] = []
      const origSIV = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element) {
        scrollCalls.push((this as HTMLElement).getAttribute?.('data-value') ?? 'unknown')
      }
      // 宿主新增一个面板（溢出时在最右）
      const p = document.createElement('oas-tab-panel')
      p.setAttribute('label', '新标签')
      p.setAttribute('value', 'new-9')
      el.appendChild(p)
      el.setAttribute('active', 'new-9')
      await Promise.resolve()
      Element.prototype.scrollIntoView = origSIV
      // 新激活的标签应被 scrollIntoView 滚到可见
      expect(scrollCalls).toContain('new-9')
    })
  })

  // ===== 批次 6c：more 下拉搜索 + 选中项定位 =====

  describe('more 下拉搜索', () => {
    function mountMore(count = 10, eachWidth = 100, clientWidth = 400): OASTabs {
      const el = new OASTabs()
      el.setAttribute('more', '')
      // more 下拉缺省 portal（on）后开态面板搬进 body 级宿主，shadow 作用域查询落空——
      // 本套件断言原位路径，统一 portal="off"（缺省 on 行为由下方 portal 专测覆盖）
      el.setAttribute('portal', 'off')
      el.innerHTML = Array.from(
        { length: count },
        (_, i) => `<oas-tab-panel label="标签${i + 1}" value="t${i}"><p>内容${i + 1}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', {
        value: count * eachWidth,
        configurable: true,
      })
      Object.defineProperty(tablist, 'clientWidth', { value: clientWidth, configurable: true })
      Object.defineProperty(tablist, 'scrollLeft', { value: 0, writable: true, configurable: true })
      const tabs = el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')
      tabs.forEach((t, i) => {
        Object.defineProperty(t, 'offsetWidth', { value: eachWidth, configurable: true })
        Object.defineProperty(t, 'offsetLeft', { value: i * eachWidth, configurable: true })
      })
      ;(el as any).syncMore?.()
      return el
    }

    it('more 下拉含搜索框（视口外项 >5 时）', () => {
      const el = mountMore()
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      moreBtn.click()
      const search = el.shadowRoot!.querySelector('.more-search')
      expect(search!.getAttribute('aria-label')).toBe('更多标签')
    })

    it('搜索过滤：输入关键字只显示匹配的视口外项', async () => {
      const el = mountMore(10, 100, 300) // 视口 300 → 视口外 t3-t9（7 个）
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      moreBtn.click()
      await Promise.resolve()
      const search = el.shadowRoot!.querySelector('.more-search') as HTMLInputElement
      const allItems = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')].filter((i) => !i.hidden)
      const totalBefore = allItems().length
      expect(totalBefore).toBe(7) // clientWidth 300 → 视口外 t3-t9
      search.value = '标签9'
      search.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
      const filtered = allItems()
      expect(filtered.length).toBe(1)
      expect(filtered[0]!.textContent).toContain('标签9')
    })

    it('搜索过滤的 hidden 项真正不渲染（CSS .more-item[hidden]{display:none}，防 display:flex 覆盖 UA hidden）', () => {
      // 缺陷固化：.more-item 的 display:flex 会覆盖 [hidden] 的 UA display:none，导致过滤后
      // 数据层 hidden=true 但视觉仍显示。必须显式 .more-item[hidden]{display:none}。
      const el = mountMore(10, 100, 300)
      const style = readShadowStyleText(el.shadowRoot!)
      expect(style).toMatch(/\.more-item\[hidden\]\s*\{[^}]*display:\s*none/)
    })

    it('点选视口外项后该项滚到可见（激活项+相邻项因连续排布一起进入视口）', async () => {
      // 通用机制：more 下拉是视口外 tab 的镜像，点选后 scrollIntoView 平滑滚动到可见区，
      // 激活项与相邻项因连续排布自然一起进入视口（无需 display 收缩 + 窗口滑动补丁）
      const el = mountMore(10, 100, 400)
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      const scrollCalls: { behavior?: string }[] = []
      const origSIV = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element, opts?: ScrollIntoViewOptions) {
        scrollCalls.push(opts ?? {})
      }
      const item = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.more-item')].find(
        (i) => i.getAttribute('data-value') === 't9',
      )!
      item.click()
      await Promise.resolve()
      Element.prototype.scrollIntoView = origSIV
      expect(scrollCalls.some((o) => o.behavior === 'smooth')).toBe(true)
      expect(el.getAttribute('active')).toBe('t9')
    })
  })

  // ===== 批次 7：trigger:hover / allow-deactivation / stacked / pageUp-Down / hide-indicator =====

  describe('trigger:hover 悬停切换', () => {
    it('默认 click：悬停不切换', () => {
      const el = mount()
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      tabB.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      expect(el.getAttribute('active') ?? 'a').toBe('a')
    })

    it('trigger="hover"：悬停即切换并派发 oas-change', () => {
      const el = mount({ trigger: 'hover' })
      let changed = ''
      el.addEventListener('oas-change', (e) => (changed = (e as CustomEvent).detail.value))
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      tabB.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      expect(el.getAttribute('active')).toBe('b')
      expect(changed).toBe('b')
    })

    it('trigger="hover"：悬停 disabled 标签不切换', () => {
      const el = new OASTabs()
      el.setAttribute('trigger', 'hover')
      el.innerHTML = `
        <oas-tab-panel label="A" value="a"><p>a</p></oas-tab-panel>
        <oas-tab-panel label="B" value="b" disabled><p>b</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      tabB.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      expect(el.getAttribute('active') ?? 'a').toBe('a')
    })

    it('trigger="hover"：悬停切换不抢焦点（键盘焦点留在原标签）', () => {
      const el = mount({ trigger: 'hover' })
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      tabA.focus()
      expect(el.shadowRoot!.activeElement).toBe(tabA)
      tabB.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      expect(el.getAttribute('active')).toBe('b')
      // 原位更新保留节点：焦点天然留在原节点上（不依赖 restoreFocus 回焦）
      expect(el.shadowRoot!.activeElement, 'hover 通道不得把焦点抢到新标签').toBe(tabA)
    })
  })

  describe('tab ↔ tabpanel 语义链（同 shadow 内 IDREF）', () => {
    it('tab 带 aria-controls；shadow 内 .panel 区域承载 role=tabpanel/aria-labelledby/tabindex=0', () => {
      const el = mount()
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const region = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
      expect(tabA.id, 'tab 需要稳定 id 供 aria-labelledby 引用').not.toBe('')
      expect(region.id, 'panel 区域需要稳定 id 供 aria-controls 引用').not.toBe('')
      expect(tabA.getAttribute('aria-controls'), '同一 shadow 根内的 IDREF（跨根会被 axe 判无效）').toBe(region.id)
      expect(region.getAttribute('role')).toBe('tabpanel')
      expect(region.getAttribute('aria-labelledby'), '区域名称指向当前激活 tab').toBe(tabA.id)
      expect(region.getAttribute('tabindex')).toBe('0')
      // 面板数据载体不再重复写 tabpanel 语义（避免嵌套 tabpanel + 跨根 IDREF）
      const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
      expect(panelA.hasAttribute('role')).toBe(false)
    })

    it('id 稳定：多次 update / 切换 active 后 tab↔区域引用不漂移（aria-labelledby 跟随激活 tab）', () => {
      const el = mount()
      const tabBefore = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const region = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
      const regionIdBefore = region.id
      el.setAttribute('active', 'b')
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      expect(region.id).toBe(regionIdBefore)
      expect(tabA.id).toBe(tabBefore.id)
      expect(tabA.getAttribute('aria-controls')).toBe(regionIdBefore)
      expect(tabB.getAttribute('aria-controls')).toBe(regionIdBefore)
      expect(region.getAttribute('aria-labelledby'), '切换后名称跟随新激活 tab').toBe(tabB.id)
    })

    it('宿主显式 panel id 不被改写', () => {
      const el = new OASTabs()
      el.innerHTML = `
        <oas-tab-panel label="A" value="a" id="custom-panel-a"><p>a</p></oas-tab-panel>
        <oas-tab-panel label="B" value="b"><p>b</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      const panelA = el.querySelector<HTMLElement>('#custom-panel-a')!
      expect(panelA.id).toBe('custom-panel-a')
    })
  })

  describe('allow-deactivation 取消激活', () => {
    it('默认：点击当前激活 tab 不取消（保持激活）', () => {
      const el = mount({ active: 'a' })
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      tabA.click()
      expect(el.getAttribute('active')).toBe('a')
      expect(tabA.getAttribute('aria-selected')).toBe('true')
    })

    it('allow-deactivation：点击当前激活 tab 取消激活（无选中态）', () => {
      const el = mount({ 'allow-deactivation': '', active: 'a' })
      el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!.click()
      expect(el.getAttribute('active')).toBe('')
      // update 重建后重新查询断言选中态
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabA.getAttribute('aria-selected')).toBe('false')
    })

    it('allow-deactivation：取消后点击其他 tab 正常激活', () => {
      const el = mount({ 'allow-deactivation': '', active: 'a' })
      el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!.click() // 取消 a
      expect(el.getAttribute('active')).toBe('')
      el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!.click()
      expect(el.getAttribute('active')).toBe('b')
    })
  })

  describe('stacked 图标上文字下', () => {
    it('stacked：标签 flex-direction: column（图标上文字下）', () => {
      const el = new OASTabs()
      el.setAttribute('stacked', '')
      el.innerHTML = '<oas-tab-panel label="消息" value="a" icon="mail"><p>内容</p></oas-tab-panel>'
      document.body.appendChild(el)
      const style = readShadowStyleText(el.shadowRoot!)
      expect(el.classList.contains('oas-tabs--stacked')).toBe(true)
      expect(style).toMatch(/oas-tabs--stacked[^{]*\.tab[^{]*\{[^}]*flex-direction:\s*column/)
    })
  })

  describe('hide-indicator 隐藏激活指示线', () => {
    it('hide-indicator：选中 tab 的 ::after 指示线隐藏', () => {
      const el = mount({ 'hide-indicator': '' })
      const style = readShadowStyleText(el.shadowRoot!)
      expect(style).toMatch(/hide-indicator[^{]*::after[^{]*\{[^}]*display:\s*none|hide-indicator[^{]*\.tab::after/)
    })
  })

  describe('PageUp/PageDown 键盘溢出滚动', () => {
    function mountOverflowKb(): OASTabs {
      const el = new OASTabs()
      el.innerHTML = Array.from(
        { length: 10 },
        (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c${i}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      Object.defineProperty(tablist, 'scrollWidth', { value: 1200, configurable: true })
      Object.defineProperty(tablist, 'clientWidth', { value: 400, configurable: true })
      return el
    }

    it('PageDown：溢出时向后滚动一屏', () => {
      const el = mountOverflowKb()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      let scrolled = 0
      tablist.scrollBy = ((opts: ScrollToOptions) => {
        scrolled = (opts.left as number) ?? 0
      }) as typeof tablist.scrollBy
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true }))
      expect(scrolled).toBe(400) // 一屏 = clientWidth
    })

    it('PageUp：溢出时向前滚动一屏', () => {
      const el = mountOverflowKb()
      const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
      let scrolled = 0
      tablist.scrollBy = ((opts: ScrollToOptions) => {
        scrolled = (opts.left as number) ?? 0
      }) as typeof tablist.scrollBy
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true }))
      expect(scrolled).toBeLessThan(0)
    })
  })

  // ===== 批次 8：tab 即链接 + scroll-position =====

  describe('tab 即链接（href/target/rel）', () => {
    it('panel 设 href：tab 渲染为 <a> 链接（role=tab 保留）', () => {
      const el = new OASTabs()
      el.innerHTML = `
        <oas-tab-panel label="首页" value="a" href="/home"><p>内容</p></oas-tab-panel>
        <oas-tab-panel label="文档" value="b"><p>内容</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabA.tagName).toBe('A')
      expect(tabA.getAttribute('href')).toBe('/home')
      expect(tabA.getAttribute('role')).toBe('tab')
      // 无 href 的仍是 button
      const tabB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
      expect(tabB.tagName).toBe('BUTTON')
    })

    it('href 链接透传 target/rel', () => {
      const el = new OASTabs()
      el.innerHTML =
        '<oas-tab-panel label="外链" value="a" href="https://x.com" target="_blank" rel="noopener"><p>c</p></oas-tab-panel>'
      document.body.appendChild(el)
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabA.getAttribute('target')).toBe('_blank')
      expect(tabA.getAttribute('rel')).toBe('noopener')
    })
  })

  describe('scroll-position 激活滚动定位', () => {
    it('scroll-position="center"：激活滚动 inline 对齐 center', async () => {
      const el = new OASTabs()
      el.setAttribute('scroll-position', 'center')
      el.innerHTML = Array.from(
        { length: 8 },
        (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c${i}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const scrollCalls: ScrollIntoViewOptions[] = []
      const origSIV = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element, opts?: ScrollIntoViewOptions) {
        scrollCalls.push(opts ?? {})
      }
      el.setAttribute('active', 't5')
      await Promise.resolve()
      Element.prototype.scrollIntoView = origSIV
      expect(scrollCalls.some((o) => o.inline === 'center')).toBe(true)
    })

    it('默认（未设 scroll-position）：激活滚动 inline nearest', async () => {
      const el = new OASTabs()
      el.innerHTML = Array.from(
        { length: 8 },
        (_, i) => `<oas-tab-panel label="标签${i}" value="t${i}"><p>c${i}</p></oas-tab-panel>`,
      ).join('')
      document.body.appendChild(el)
      const scrollCalls: ScrollIntoViewOptions[] = []
      const origSIV = Element.prototype.scrollIntoView
      Element.prototype.scrollIntoView = function (this: Element, opts?: ScrollIntoViewOptions) {
        scrollCalls.push(opts ?? {})
      }
      el.setAttribute('active', 't5')
      await Promise.resolve()
      Element.prototype.scrollIntoView = origSIV
      expect(scrollCalls.some((o) => o.inline === 'nearest')).toBe(true)
    })
  })

  // ===== 批次 9：indicator 定制 + 增删图标 slot + 选中防抖 =====

  describe('indicator 指示条定制（CSS 变量开口）', () => {
    it('激活指示线 ::after 用 CSS 变量开口（--oas-tabs-indicator-color / -size）', () => {
      const el = mount()
      const style = readShadowStyleText(el.shadowRoot!)
      expect(style).toContain('var(--oas-tabs-indicator-color')
      expect(style).toContain('var(--oas-tabs-indicator-size')
    })
  })

  describe('增删图标 slot 可替换', () => {
    it('closable 关闭按钮支持 slot="close-icon" 自定义图标', () => {
      const el = new OASTabs()
      el.setAttribute('closable', '')
      el.innerHTML = `
        <oas-tab-panel label="标签一" value="a"><span slot="close-icon">✕✕</span><p>内容</p></oas-tab-panel>
        <oas-tab-panel label="标签二" value="b"><p>内容</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      const closeA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"] .tab-close')!
      expect(closeA.textContent).toContain('✕✕')
      // 无 slot 的用默认 ×
      const closeB = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"] .tab-close')!
      expect(closeB.querySelectorAll('svg').length).toBe(1)
    })

    it('addable 新增按钮支持 slot="add-icon" 自定义图标', () => {
      const el = new OASTabs()
      el.setAttribute('addable', '')
      el.innerHTML = `
        <span slot="add-icon">＋＋</span>
        <oas-tab-panel label="标签一" value="a"><p>内容</p></oas-tab-panel>
      `
      document.body.appendChild(el)
      const add = el.shadowRoot!.querySelector<HTMLElement>('.tab-add')!
      expect(add.textContent).toContain('＋＋')
    })
  })

  describe('reserve-selected-space 选中加粗防抖', () => {
    it('reserve-selected-space：tab 用 ::before 预载选中态文字固定宽度（选中加粗不抖动）', () => {
      const el = mount({ 'reserve-selected-space': '' })
      const style = readShadowStyleText(el.shadowRoot!)
      expect(el.classList.contains('oas-tabs--reserve-space')).toBe(true)
      // 防抖机制：::before 预载 label 文字 + font-weight 500 固定宽度
      expect(style).toMatch(/reserve-space[^{]*\.tab/)
    })
  })

  // ===== 批次 10：纯导航模式 + items 数据驱动 + iconOnly =====

  describe('hide-content 纯导航模式', () => {
    it('hide-content：渲染标签栏但不渲染面板区（tabs 当导航条）', () => {
      const el = mount({ 'hide-content': '' })
      const panel = el.shadowRoot!.querySelector('.panel')
      expect(panel).toBeNull()
      // 标签栏仍正常渲染
      expect(el.shadowRoot!.querySelectorAll('[role="tab"]').length).toBe(2)
    })

    it('hide-content：切换仍派发 oas-change（宿主接管内容/路由）', () => {
      const el = mount({ 'hide-content': '' })
      let changed = ''
      el.addEventListener('oas-change', (e) => (changed = (e as CustomEvent).detail.value))
      el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!.click()
      expect(changed).toBe('b')
    })

    it('默认（无 hide-content）：渲染面板区', () => {
      const el = mount()
      expect(el.shadowRoot!.querySelectorAll('.panel').length).toBe(1)
    })
  })

  describe('items 数据驱动', () => {
    it('items JSON 渲染标签 + 面板（无需 oas-tab-panel 子元素）', () => {
      const el = new OASTabs()
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: '首页', value: 'home' },
          { label: '关于', value: 'about', icon: 'info' },
        ]),
      )
      document.body.appendChild(el)
      const tabs = el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')
      expect(tabs.length).toBe(2)
      expect(tabs[0]!.getAttribute('data-value')).toBe('home')
      // items 生成的面板存在
      expect(el.querySelectorAll('oas-tab-panel').length).toBe(2)
    })

    it('items 数据驱动支持 icon/badge/disabled/href', () => {
      const el = new OASTabs()
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: '首页', value: 'home', icon: 'mail', badge: '3' },
          { label: '外链', value: 'ext', href: 'https://x.com' },
          { label: '禁用', value: 'dis', disabled: true },
        ]),
      )
      document.body.appendChild(el)
      const home = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="home"]')!
      expect(home.querySelectorAll('.tab-icon').length).toBe(1)
      expect(home.querySelectorAll('.tab-badge').length).toBe(1)
      const ext = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="ext"]')!
      expect(ext.tagName).toBe('A')
      const dis = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="dis"]')!
      expect(dis.getAttribute('aria-disabled')).toBe('true')
    })

    it('items 与 oas-tab-panel 子元素并存时 items 优先（items 渲染，子元素忽略）', () => {
      const el = new OASTabs()
      el.setAttribute('items', JSON.stringify([{ label: 'A', value: 'a' }]))
      el.innerHTML = '<oas-tab-panel label="子元素" value="child"><p>c</p></oas-tab-panel>'
      document.body.appendChild(el)
      const tabs = el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')
      expect(tabs.length).toBe(1)
      expect(tabs[0]!.getAttribute('data-value')).toBe('a')
    })
    it('items 属性变更（value 序列不变、label 变）→ 可视标签重建（不残留旧文案）', () => {
      const el = new OASTabs()
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: '仪表盘', value: 'dash' },
          { label: '设置', value: 'settings' },
        ]),
      )
      el.setAttribute('active', 'dash')
      document.body.appendChild(el)
      const labels = (): Array<string | null> =>
        [...el.shadowRoot!.querySelectorAll('.tab-label')].map((n) => n.textContent)
      expect(labels()).toEqual(['仪表盘', '设置'])
      // 同 value、不同 label：此前 value 序列一致会跳过重建，标签文案残留旧语言
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: 'Dashboard', value: 'dash' },
          { label: 'Settings', value: 'settings' },
        ]),
      )
      expect(labels()).toEqual(['Dashboard', 'Settings'])
      expect(el.getAttribute('items')).toContain('Dashboard')
      // active 仍按 value 保持
      const active = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="dash"]')!
      expect(active.getAttribute('aria-selected')).toBe('true')
    })

    it('items 属性变更（value 序列不变、badge/icon 变）→ 徽标与图标重建', () => {
      const el = new OASTabs()
      el.setAttribute('items', JSON.stringify([{ label: '收件箱', value: 'in', badge: '3' }]))
      document.body.appendChild(el)
      const badge = (): HTMLElement | null =>
        el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="in"] .tab-badge')
      expect(badge()?.textContent).toBe('3')
      el.setAttribute('items', JSON.stringify([{ label: '收件箱', value: 'in', badge: '9', icon: 'mail' }]))
      expect(badge()?.textContent).toBe('9')
      expect(
        el.shadowRoot!.querySelectorAll('[role="tab"][data-value="in"] .tab-icon').length,
        '新增 icon 也应重建出来',
      ).toBe(1)
    })

    it('items 原样重设不触发无谓重建（同一 JSON 字符串）', () => {
      const el = new OASTabs()
      const items = JSON.stringify([
        { label: 'A', value: 'a' },
        { label: 'B', value: 'b' },
      ])
      el.setAttribute('items', items)
      document.body.appendChild(el)
      const before = el.querySelectorAll('oas-tab-panel').length
      const firstPanel = el.querySelector('oas-tab-panel')
      el.setAttribute('items', items)
      expect(el.querySelectorAll('oas-tab-panel').length).toBe(before)
      expect(el.querySelector('oas-tab-panel'), '同值不重建（节点身份不变）').toBe(firstPanel)
    })
  })

  describe('icon-only 纯图标标签', () => {
    it('panel icon-only：标签只渲染图标无文字（需 aria-label 兜底）', () => {
      const el = new OASTabs()
      el.innerHTML = '<oas-tab-panel label="消息" value="a" icon="mail" icon-only><p>内容</p></oas-tab-panel>'
      document.body.appendChild(el)
      const tabA = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
      expect(tabA.querySelectorAll('.tab-icon').length).toBe(1)
      expect(tabA.querySelector('.tab-label')).toBeNull() // 无文字
      expect(tabA.getAttribute('aria-label')).toBe('消息') // aria 兜底
    })
  })

  describe('触摸目标（coarse pointer 抬升）', () => {
    it('coarse pointer 媒体查询进样式表，tab 最小高度走 --oas-touch-target-min（默认 44px）', () => {
      const el = new OASTabs()
      el.innerHTML = '<oas-tab-panel label="A" value="a"><p>x</p></oas-tab-panel>'
      document.body.appendChild(el)
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('@media (pointer: coarse)')
      expect(css).toContain('var(--oas-touch-target-min, 44px)')
    })
  })

  // ===== RTL（右到左）逻辑方向化 =====

  describe('RTL 逻辑方向化', () => {
    function tablistOf(el: OASTabs): HTMLElement {
      return el.shadowRoot!.querySelector('.tablist') as HTMLElement
    }

    it('dir=rtl 时宿主打 data-rtl 钩子，移除 dir 后回退', () => {
      const el = mount()
      expect(el.hasAttribute('data-rtl')).toBe(false)
      el.setAttribute('dir', 'rtl')
      expect(el.hasAttribute('data-rtl')).toBe(true)
      el.removeAttribute('dir')
      expect(el.hasAttribute('data-rtl')).toBe(false)
    })

    it('RTL：next 箭头向书写终点滚动（scrollLeft 负值区间，delta 取反）', () => {
      const el = mount({ dir: 'rtl' })
      const tablist = tablistOf(el)
      Object.defineProperty(tablist, 'clientWidth', { value: 500, configurable: true })
      const spy = vi.spyOn(tablist, 'scrollBy')
      ;(el.shadowRoot!.querySelector('.scroll-end') as HTMLButtonElement).click()
      expect(spy).toHaveBeenCalled()
      const arg = spy.mock.calls[0]![0] as ScrollToOptions
      expect(arg.left).toBe(-300) // 500 * 0.6 * dir；RTL 下 dir=1 → -300
      spy.mockRestore()
    })

    it('LTR：next 箭头向右（正方向）——镜像基准', () => {
      const el = mount()
      const tablist = tablistOf(el)
      Object.defineProperty(tablist, 'clientWidth', { value: 500, configurable: true })
      const spy = vi.spyOn(tablist, 'scrollBy')
      ;(el.shadowRoot!.querySelector('.scroll-end') as HTMLButtonElement).click()
      const arg = spy.mock.calls[0]![0] as ScrollToOptions
      expect(arg.left).toBe(300)
      spy.mockRestore()
    })

    it('RTL：横向方向键镜像（ArrowRight = prev，回绕到末项）', () => {
      const el = mount({ dir: 'rtl' })
      tablistOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
      expect(el.getAttribute('active')).toBe('b')
      tablistOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
      expect(el.getAttribute('active')).toBe('a')
    })

    it('RTL：样式表含 scroll 箭头翻转规则（chevron 镜像为指向书写方向）', () => {
      const el = mount()
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain(':host([data-rtl]) .scroll-btn svg')
      expect(css).toContain('scaleX(-1)')
    })
  })
  // ===== 原位更新：结构未变复用标签钮（WAI-ARIA APG：切换激活不销毁重建） =====
  // 此前 update() 每次先 tablist.innerHTML='' 再整排重建 [role=tab] 按钮：点击切换后旧按钮
  // isConnected===false，破坏焦点连续性、读屏重复播报整个 tablist、重置 CSS 过渡并增加布局/GC
  // 开销。修复=结构签名（覆盖面板序列/身份/渲染属性 + 宿主级配置 + locale 文案，激活态不参与）
  // 一致且按钮数与面板数一致时复用现有节点，仅原位同步 aria-selected / tabindex。
  describe('原位更新：结构未变复用标签钮（切换不销毁重建）', () => {
    function tabOf(el: OASTabs, value: string): HTMLElement {
      return el.shadowRoot!.querySelector<HTMLElement>(`[role="tab"][data-value="${value}"]`)!
    }

    it('点击切换：按钮节点保持连接且引用不变，aria-selected / roving tabindex 原位同步（业务方复现固化）', () => {
      const el = mount()
      const btnA = tabOf(el, 'a')
      const btnB = tabOf(el, 'b')
      btnB.click()
      expect(btnB.isConnected, '切换后按钮不应被销毁重建（旧按钮 isConnected 必须为 true）').toBe(true)
      expect(tabOf(el, 'b')).toBe(btnB)
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(btnB.getAttribute('aria-selected')).toBe('true')
      expect(btnB.getAttribute('tabindex')).toBe('0')
      expect(btnA.getAttribute('aria-selected')).toBe('false')
      expect(btnA.getAttribute('tabindex')).toBe('-1')
      expect(el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!.hidden).toBe(true)
      expect(el.querySelector<HTMLElement>('oas-tab-panel[value="b"]')!.hidden).toBe(false)
      expect(el.shadowRoot!.querySelector('[role="tabpanel"]')!.getAttribute('aria-labelledby')).toBe(btnB.id)
    })

    it('外部 setAttribute("active") 切换：节点引用不变，状态原位同步', () => {
      const el = mount()
      const btnA = tabOf(el, 'a')
      const btnB = tabOf(el, 'b')
      el.setAttribute('active', 'b')
      expect(btnB.isConnected).toBe(true)
      expect(tabOf(el, 'b')).toBe(btnB)
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(btnB.getAttribute('aria-selected')).toBe('true')
      expect(btnB.getAttribute('tabindex')).toBe('0')
      expect(btnA.getAttribute('aria-selected')).toBe('false')
      expect(btnA.getAttribute('tabindex')).toBe('-1')
      el.setAttribute('active', 'a')
      expect(tabOf(el, 'b')).toBe(btnB)
      expect(btnA.getAttribute('aria-selected')).toBe('true')
      expect(btnA.getAttribute('tabindex')).toBe('0')
    })

    it('键盘方向键连续切换（含循环回绕）：节点引用不变、焦点连续不丢', () => {
      const el = mountMany(['a', 'b', 'c'])
      const btnA = tabOf(el, 'a')
      const btnB = tabOf(el, 'b')
      const btnC = tabOf(el, 'c')
      btnA.focus()
      const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      expect(el.getAttribute('active')).toBe('b')
      expect(el.shadowRoot!.activeElement).toBe(btnB)
      expect(btnB.isConnected).toBe(true)
      expect(btnB.getAttribute('tabindex')).toBe('0')
      expect(btnA.getAttribute('tabindex')).toBe('-1')
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      expect(el.getAttribute('active')).toBe('c')
      expect(el.shadowRoot!.activeElement).toBe(btnC)
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(tabOf(el, 'b')).toBe(btnB)
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
      expect(el.getAttribute('active')).toBe('b')
      expect(el.shadowRoot!.activeElement).toBe(btnB)
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
      expect(el.getAttribute('active')).toBe('a')
      expect(el.shadowRoot!.activeElement).toBe(btnA)
      expect(btnA.isConnected).toBe(true)
    })

    it('键盘 Home / End：跳转首/末可聚焦标签且节点复用（APG 键序）', () => {
      const el = mountMany(['a', 'b', 'c'], { active: 'b' })
      const btnA = tabOf(el, 'a')
      const btnC = tabOf(el, 'c')
      const tablist = el.shadowRoot!.querySelector('[role="tablist"]')!
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }))
      expect(el.getAttribute('active')).toBe('c')
      expect(el.shadowRoot!.activeElement).toBe(btnC)
      expect(btnC.isConnected).toBe(true)
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }))
      expect(el.getAttribute('active')).toBe('a')
      expect(el.shadowRoot!.activeElement).toBe(btnA)
      expect(tabOf(el, 'c')).toBe(btnC)
      expect(btnC.isConnected).toBe(true)
    })

    it('trigger="hover"：悬停切换节点保持连接，焦点不被抢走（留在原聚焦元素）', () => {
      const el = mount({ trigger: 'hover' })
      const btnA = tabOf(el, 'a')
      const btnB = tabOf(el, 'b')
      const input = document.createElement('input')
      document.body.appendChild(input)
      input.focus()
      expect(document.activeElement).toBe(input)
      btnB.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
      expect(el.getAttribute('active')).toBe('b')
      expect(btnB.isConnected, '悬停切换后按钮不应被销毁重建').toBe(true)
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(document.activeElement, '悬停通道不得抢走输入框焦点').toBe(input)
      input.remove()
    })

    it('allow-deactivation 取消激活：原位 aria-selected="false"（节点保留）', () => {
      const el = mount({ 'allow-deactivation': '' })
      const btnA = tabOf(el, 'a')
      btnA.click()
      expect(btnA.isConnected).toBe(true)
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(btnA.getAttribute('aria-selected')).toBe('false')
      expect(btnA.getAttribute('tabindex')).toBe('-1')
      const btnB = tabOf(el, 'b')
      btnB.click()
      expect(btnB.isConnected).toBe(true)
      expect(btnB.getAttribute('aria-selected')).toBe('true')
      expect(tabOf(el, 'a')).toBe(btnA)
    })

    it('面板 label 属性变更：observer 触发刷新，按钮文本更新（签名失效重建）', async () => {
      const el = mount()
      const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
      panelA.setAttribute('label', '改名后')
      await Promise.resolve()
      expect(tabOf(el, 'a').textContent).toContain('改名后')
    })

    it('面板 disabled / badge / icon / icon-only / value 属性变更：observer 触发刷新且 ARIA/结构正确', async () => {
      const el = mount()
      const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
      panelA.setAttribute('disabled', '')
      await Promise.resolve()
      const btnA = tabOf(el, 'a')
      expect(btnA.getAttribute('aria-disabled')).toBe('true')
      expect((btnA as HTMLButtonElement).disabled).toBe(true)
      expect(btnA.getAttribute('tabindex')).toBe('-1')
      btnA.click()
      expect(el.hasAttribute('active'), 'disabled 标签点击不切换').toBe(false)
      const panelB = el.querySelector<HTMLElement>('oas-tab-panel[value="b"]')!
      panelB.setAttribute('badge', '9')
      panelB.setAttribute('icon', 'star')
      panelB.setAttribute('icon-only', '')
      await Promise.resolve()
      const btnB = tabOf(el, 'b')
      expect(btnB.querySelector('.tab-badge')?.textContent).toBe('9')
      expect(btnB.querySelectorAll('.tab-icon svg').length, 'icon-only 纯图标标签渲染图标').toBe(1)
      expect(btnB.querySelector('.tab-label')).toBeNull()
      expect(btnB.getAttribute('aria-label')).toBe('标签二')
      panelB.setAttribute('value', 'x')
      await Promise.resolve()
      expect(tabOf(el, 'x').getAttribute('data-value'), 'value 改名后 data-value 跟随').toBe('x')
      expect(el.shadowRoot!.querySelector('[role="tab"][data-value="b"]'), '旧 data-value 不残留').toBeNull()
    })

    it('面板 href 变更：button ↔ <a> 结构重建（observer 触发）', async () => {
      const el = mount()
      const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
      panelA.setAttribute('href', 'https://example.com/a')
      await Promise.resolve()
      expect(tabOf(el, 'a').localName).toBe('a')
      expect(tabOf(el, 'a').getAttribute('href')).toBe('https://example.com/a')
      panelA.removeAttribute('href')
      await Promise.resolve()
      expect(tabOf(el, 'a').localName).toBe('button')
    })

    it('locale 切换：签名失效重建，关闭钮 aria-label 跟随；重建后切换仍原位复用', async () => {
      const el = mount({ closable: '' })
      expect(el.shadowRoot!.querySelector('.tab-close')!.getAttribute('aria-label')).toBe('关闭')
      setLocale('zh-CN')
      registerLocale(en)
      setLocale('en')
      await Promise.resolve()
      expect(
        el.shadowRoot!.querySelector('.tab-close')!.getAttribute('aria-label'),
        'locale 切换后关闭钮文案刷新',
      ).toBe('Close')
      const btnA = tabOf(el, 'a')
      const btnB = tabOf(el, 'b')
      btnB.click()
      expect(btnB.isConnected).toBe(true)
      expect(tabOf(el, 'a')).toBe(btnA)
      setLocale('zh-CN')
    })

    it('结构变化（动态增删面板）仍正确重建；重建后的切换继续原位复用', async () => {
      const el = mount()
      const p = document.createElement('oas-tab-panel')
      p.setAttribute('label', '标签三')
      p.setAttribute('value', 'c')
      el.appendChild(p)
      await Promise.resolve()
      expect(el.shadowRoot!.querySelectorAll('[role="tab"][data-value]').length).toBe(3)
      expect(tabOf(el, 'c').textContent).toContain('标签三')
      const btnA = tabOf(el, 'a')
      const btnC = tabOf(el, 'c')
      btnC.click()
      expect(btnC.isConnected, '结构重建后的激活切换应原位复用节点').toBe(true)
      expect(tabOf(el, 'a')).toBe(btnA)
      p.remove()
      await Promise.resolve()
      expect(el.shadowRoot!.querySelectorAll('[role="tab"][data-value]').length).toBe(2)
      expect(el.shadowRoot!.querySelector('[role="tab"][data-value="c"]')).toBeNull()
      el.setAttribute('active', 'a')
      expect(tabOf(el, 'a').getAttribute('aria-selected')).toBe('true')
    })

    it('type / tab-position / tabindex 变更：重建且类名与透传正确（保守签名口径：宿主 class 相关项入签名宁可多重建、不冒陈旧 DOM 风险；非键序契约强制）', () => {
      const el = mount()
      el.setAttribute('type', 'card')
      expect(tabOf(el, 'a').classList.contains('tab--card')).toBe(true)
      expect(el.classList.contains('oas-tabs--card')).toBe(true)
      el.setAttribute('tab-position', 'left')
      expect(el.classList.contains('oas-tabs--left')).toBe(true)
      expect(el.shadowRoot!.querySelector('.tablist')!.classList.contains('tablist--vertical')).toBe(true)
      el.setAttribute('tabindex', '2')
      const indexes = [...el.shadowRoot!.querySelectorAll('[role="tab"][data-value]')].map((b) =>
        b.getAttribute('tabindex'),
      )
      expect(indexes).toEqual(['2', '2'])
      el.removeAttribute('tabindex')
      expect(tabOf(el, 'a').getAttribute('tabindex')).toBe('0')
      expect(tabOf(el, 'b').getAttribute('tabindex')).toBe('-1')
    })

    it('slot="label" 子元素增删：签名失效重建（observer childList 收窄路径）', async () => {
      const el = mount()
      const span = document.createElement('span')
      span.setAttribute('slot', 'label')
      span.textContent = '自定义标签'
      el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!.appendChild(span)
      await Promise.resolve()
      expect(tabOf(el, 'a').textContent).toContain('自定义标签')
      span.remove()
      await Promise.resolve()
      expect(tabOf(el, 'a').textContent).toContain('标签一')
    })

    it('title 吸收引发的二次刷新收敛（幂等）：按钮 title 保持、节点复用无抖动', async () => {
      const el = mount()
      const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
      panelA.setAttribute('title', '悬停提示')
      await Promise.resolve()
      const btnA = tabOf(el, 'a')
      expect(btnA.getAttribute('title')).toBe('悬停提示')
      expect(panelA.hasAttribute('title'), 'title 已被吸收移除').toBe(false)
      await Promise.resolve()
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(btnA.getAttribute('title')).toBe('悬停提示')
      const btnB = tabOf(el, 'b')
      btnB.click()
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(btnA.getAttribute('title')).toBe('悬停提示')
    })

    it('断开重连（onReconnect）后结构未变：节点保留且切换仍原位复用', () => {
      const el = mount()
      const btnA = tabOf(el, 'a')
      const btnB = tabOf(el, 'b')
      el.remove()
      document.body.appendChild(el)
      expect(tabOf(el, 'a')).toBe(btnA)
      btnB.click()
      expect(btnB.isConnected).toBe(true)
      expect(tabOf(el, 'a')).toBe(btnA)
      expect(el.getAttribute('active')).toBe('b')
    })

    it('sortable 动态开启：签名失效重建补装饰（draggable 生效且拖拽可触发 oas-reorder）', () => {
      const el = mountMany(['a', 'b'])
      expect(tabOf(el, 'a').getAttribute('draggable')).not.toBe('true')
      el.setAttribute('sortable', '')
      expect(tabOf(el, 'a').getAttribute('draggable'), '动态开启后应补拖拽装饰').toBe('true')
      expect(tabOf(el, 'b').getAttribute('draggable')).toBe('true')
      let detail: unknown
      el.addEventListener('oas-reorder', (e) => (detail = (e as CustomEvent).detail))
      const dataTransfer = {
        setData: () => {},
        getData: () => 'a',
        effectAllowed: '',
        dropEffect: '',
      } as unknown as DataTransfer
      tabOf(el, 'a').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }))
      tabOf(el, 'b').dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer }))
      tabOf(el, 'b').dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }))
      expect(detail, '动态开启后拖拽换位链路可用').toEqual({ fromIndex: 0, toIndex: 1 })
    })

    it('sortable 动态移除：重建后不再带 draggable（无装饰残留）', () => {
      const el = mountMany(['a', 'b'], { sortable: '' })
      expect(tabOf(el, 'a').getAttribute('draggable')).toBe('true')
      el.removeAttribute('sortable')
      expect(tabOf(el, 'a').getAttribute('draggable'), '移除后重建不带 draggable').not.toBe('true')
      expect(tabOf(el, 'b').getAttribute('draggable')).not.toBe('true')
    })

    it('slot 子元素内容更新：身份不变仅内容变化 → observer 脏版本号即时刷新克隆', async () => {
      const el = mount()
      const panelA = el.querySelector<HTMLElement>('oas-tab-panel[value="a"]')!
      const span = document.createElement('span')
      span.setAttribute('slot', 'label')
      span.textContent = 'Count: 1'
      panelA.appendChild(span)
      await Promise.resolve()
      expect(tabOf(el, 'a').textContent).toContain('Count: 1')
      // 元素身份不变、仅内容变化：observer 命中插槽子树递增脏版本号并 update，克隆即时刷新
      //（无需切换激活——此前靠切换激活时 innerHTML 懒比对发现）
      span.textContent = 'Count: 2'
      await Promise.resolve()
      expect(tabOf(el, 'a').textContent, 'label 插槽内容更新后克隆应同步').toContain('Count: 2')
      // icon 插槽子节点内容变化同理
      const iconWrap = document.createElement('span')
      iconWrap.setAttribute('slot', 'icon')
      panelA.appendChild(iconWrap)
      await Promise.resolve()
      iconWrap.textContent = '🚀'
      await Promise.resolve()
      expect(tabOf(el, 'a').textContent, 'icon 插槽内容更新后克隆应同步').toContain('🚀')
    })
  })
})

describe('OASTabs actions 插槽', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 带 slot="actions" 操作区的 tabs */
  function mountWithActions(attrs: Record<string, string> = {}, actionsHtml = ''): OASTabs {
    const el = new OASTabs()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-tab-panel label="标签一" value="a"><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="标签二" value="b"><p>内容二</p></oas-tab-panel>
      ${actionsHtml}
    `
    document.body.appendChild(el)
    return el
  }

  function actionsOf(el: OASTabs): HTMLElement {
    return el.shadowRoot!.querySelector('.tabs-actions')!
  }

  it('无 slot=actions 内容：操作区容器隐藏', () => {
    const el = mount()
    expect(actionsOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('slot=actions 内容分配进操作区插槽，且容器在 tablist 滚动区之外（nav 直接子级）', () => {
    const el = mountWithActions({}, '<button slot="actions" class="demo-refresh">刷新</button>')
    const c = actionsOf(el)
    expect(c.hasAttribute('hidden')).toBe(false)
    // slot 分配的 light DOM 元素仍留在宿主 light DOM（保持文档位置），由插槽投影
    const btn = el.querySelector('.demo-refresh')!
    expect(btn.textContent).toBe('刷新')
    const slot = c.querySelector('slot')!
    expect(slot.assignedElements()).toContain(btn)
    // 滚动区外：容器与 tablist 同为 nav 直接子级（溢出滚动时不随标签被遮挡）
    expect(c.parentElement!.classList.contains('nav')).toBe(true)
    expect(c.querySelector('.tablist')).toBeNull()
  })

  it('与 addable 共存：次序为 tablist → + 按钮 → 操作区（操作区在 + 之后）', () => {
    const el = mountWithActions({ addable: '' }, '<button slot="actions">操作</button>')
    const nav = el.shadowRoot!.querySelector('.nav')!
    const kids = [...nav.children]
    const addIdx = kids.findIndex((k) => k.classList.contains('tab-add'))
    const actionsIdx = kids.findIndex((k) => k.classList.contains('tabs-actions'))
    expect(addIdx).toBeGreaterThan(-1)
    expect(actionsIdx).toBe(addIdx + 1)
    expect((el.shadowRoot!.querySelector('.tab-add') as HTMLElement).hidden).toBe(false)
    expect(actionsOf(el).hasAttribute('hidden')).toBe(false)
  })

  it('动态增删 slot=actions 子元素：容器显隐跟随（slotchange）', async () => {
    const el = mount()
    expect(actionsOf(el).hasAttribute('hidden')).toBe(true)
    const btn = document.createElement('button')
    btn.setAttribute('slot', 'actions')
    btn.textContent = '新增'
    el.appendChild(btn)
    // slotchange 异步派发，等一个微任务+宏任务
    await new Promise((r) => setTimeout(r, 0))
    expect(actionsOf(el).hasAttribute('hidden')).toBe(false)
    btn.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(actionsOf(el).hasAttribute('hidden')).toBe(true)
  })

  it('操作区按钮点击反馈可用（light DOM 事件正常冒泡到宿主监听）', () => {
    const el = mountWithActions({}, '<button slot="actions" class="demo-refresh">刷新</button>')
    let clicks = 0
    const btn = el.querySelector('.demo-refresh')!
    btn.addEventListener('click', () => clicks++)
    ;(btn as HTMLElement).click()
    expect(clicks).toBe(1)
  })
})

// ===== 能力缺口 P2：tabindex 透传（标签钮） =====

describe('OASTabs tabindex 透传（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountTabs(attrs: Record<string, string>, panels: string): OASTabs {
    const el = new OASTabs()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = panels
    document.body.appendChild(el)
    return el
  }

  function tabsOf(el: OASTabs): HTMLElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]')]
  }

  it('缺省保持 roving：选中钮 0、其余 -1（回归守护）', () => {
    const el = mountTabs(
      { active: 'a' },
      '<oas-tab-panel value="a" label="A"></oas-tab-panel><oas-tab-panel value="b" label="B"></oas-tab-panel>',
    )
    expect(tabsOf(el).map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1'])
  })

  it('tabindex 透传：覆盖 roving，全部标签钮写同值（宿主属性保留在场，移除即恢复 roving）', () => {
    const el = mountTabs(
      { active: 'a', tabindex: '-1' },
      '<oas-tab-panel value="a" label="A"></oas-tab-panel><oas-tab-panel value="b" label="B"></oas-tab-panel>',
    )
    expect(tabsOf(el).every((t) => t.getAttribute('tabindex') === '-1')).toBe(true)
    // 非吸收透传：属性保留在宿主（tabindex=-1 宿主自身不进 Tab 序，宿主接管焦点管理时无副作用）
    expect(el.hasAttribute('tabindex')).toBe(true)
  })

  it('tabindex 正值透传：disabled 标签恒 -1（不可聚焦）', () => {
    const el = mountTabs(
      { active: 'a', tabindex: '3' },
      '<oas-tab-panel value="a" label="A"></oas-tab-panel><oas-tab-panel value="b" label="B" disabled></oas-tab-panel>',
    )
    expect(tabsOf(el).map((t) => t.getAttribute('tabindex'))).toEqual(['3', '-1'])
  })

  it('href 链接标签（<a>）同样透传', () => {
    const el = mountTabs(
      { active: 'a', tabindex: '2' },
      '<oas-tab-panel value="a" label="A" href="#a"></oas-tab-panel><oas-tab-panel value="b" label="B" href="#b"></oas-tab-panel>',
    )
    expect(tabsOf(el).every((t) => t.getAttribute('tabindex') === '2')).toBe(true)
  })

  it('运行时移除 tabindex 恢复 roving 缺省', () => {
    const el = mountTabs(
      { active: 'a', tabindex: '7' },
      '<oas-tab-panel value="a" label="A"></oas-tab-panel><oas-tab-panel value="b" label="B"></oas-tab-panel>',
    )
    expect(tabsOf(el).every((t) => t.getAttribute('tabindex') === '7')).toBe(true)
    el.setAttribute('tabindex', '-1')
    expect(tabsOf(el).every((t) => t.getAttribute('tabindex') === '-1')).toBe(true)
    el.removeAttribute('tabindex')
    expect(tabsOf(el).map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1'])
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 document click 外点收起监听恢复（onDocClick 类字段化 + onReconnect 重挂）', () => {
    const el = mount()
    const host = el as unknown as { handleMoreDocClick: (e: Event) => void }
    expect(host.handleMoreDocClick, 'onDocClick 已类字段化（接线前置）').toBeTypeOf('function')
    const original = host.handleMoreDocClick.bind(el)
    let calls = 0
    host.handleMoreDocClick = (e: Event): void => {
      calls++
      original(e)
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 断开重连后 document click 应进入外点收起判定（cleanup 摘除 → onReconnect 重挂）
    document.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(calls, '重连后 document click 监听恢复').toBe(1)
  })
})

describe('onReconnect 面板 MutationObserver 重建（cleanup disconnect + 置 null 后 null 守卫重建生效）', () => {
  it('断开重连后面板 MutationObserver 重建（此前 cleanup 不置 null 致重建代码为死代码）', () => {
    const el = mount()
    const host = el as unknown as { observer: MutationObserver | null; resizeObserver: ResizeObserver | null }
    const firstObserver = host.observer
    const firstResizeObserver = host.resizeObserver
    expect(typeof firstObserver!.observe, '首连 MutationObserver 在场').toBe('function')
    expect(typeof firstResizeObserver!.observe, '首连溢出 ResizeObserver 在场').toBe('function')
    el.remove()
    expect(host.observer, '断开后 MutationObserver 置 null（cleanup disconnect + 置 null）').toBeNull()
    expect(host.resizeObserver, '断开后溢出 ResizeObserver 置 null（同款——此前漏置 null 致 RO 重建死代码）').toBeNull()
    const parent = el.parentElement ?? document.body
    parent.appendChild(el)
    expect(host.observer, '重连后 MutationObserver 重建（新实例）').not.toBe(firstObserver)
    expect(host.resizeObserver, '重连后溢出 ResizeObserver 重建（新实例）').not.toBe(firstResizeObserver)
  })
})

// ===== 宿主可访问名转发（宿主 aria-label → 内部 tablist） =====
// 内部 tablist 没有可见标签来源（role=tablist 不能关联宿主文档里的标题），宿主 aria-label
// 是唯一命名通道：不转发则读屏只播报「标签栏」而无上下文，同页多组 tabs 无法区分。
describe('tabs 宿主 aria-label 转发', () => {
  function mountLabeled(attrs: Record<string, string> = {}): OASTabs {
    const el = new OASTabs()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = `
      <oas-tab-panel label="概览" value="a"><p>内容一</p></oas-tab-panel>
      <oas-tab-panel label="设置" value="b"><p>内容二</p></oas-tab-panel>
    `
    document.body.appendChild(el)
    return el
  }

  function tablistOf(el: OASTabs): HTMLElement {
    return el.shadowRoot!.querySelector('[role="tablist"]')!
  }

  it('宿主 aria-label 转发到内部 tablist；缺省不写（无内置文案可回落）', () => {
    const el = mountLabeled()
    expect(tablistOf(el).hasAttribute('aria-label')).toBe(false)
    el.setAttribute('aria-label', '账户页标签')
    expect(tablistOf(el).getAttribute('aria-label')).toBe('账户页标签')
  })

  it('运行时更新/清空即时生效，空白串按缺省处理', () => {
    const el = mountLabeled({ 'aria-label': '账户页标签' })
    expect(tablistOf(el).getAttribute('aria-label')).toBe('账户页标签')
    el.setAttribute('aria-label', '设置页标签')
    expect(tablistOf(el).getAttribute('aria-label')).toBe('设置页标签')
    el.setAttribute('aria-label', '   ')
    expect(tablistOf(el).hasAttribute('aria-label')).toBe(false)
    el.setAttribute('aria-label', '')
    expect(tablistOf(el).hasAttribute('aria-label')).toBe(false)
  })

  it('转发不破坏 tab ↔ tabpanel 链（aria-controls / role=tabpanel / aria-labelledby 不变）', () => {
    const el = mountLabeled({ 'aria-label': '账户页标签', active: 'b' })
    const region = el.shadowRoot!.querySelector<HTMLElement>('[role="tabpanel"]')!
    const active = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="b"]')!
    expect(tablistOf(el).getAttribute('aria-label')).toBe('账户页标签')
    expect(active.getAttribute('aria-controls')).toBe(region.id)
    expect(region.getAttribute('aria-labelledby')).toBe(active.id)
    expect(region.hasAttribute('aria-label'), 'tabpanel 不应被宿主标签覆盖（名称仍来自激活 tab）').toBe(false)
  })

  it('运行时改 aria-label 不重建标签钮（焦点/滚动位置不因命名变化抖动）', () => {
    const el = mountLabeled({ 'aria-label': '账户页标签' })
    const tab = el.shadowRoot!.querySelector<HTMLElement>('[role="tab"][data-value="a"]')!
    const tablist = tablistOf(el)
    el.setAttribute('aria-label', '设置页标签')
    expect(tablistOf(el)).toBe(tablist)
    expect(el.shadowRoot!.querySelector('[role="tab"][data-value="a"]'), '仅命名变化不应重建标签钮').toBe(tab)
    expect(tablist.getAttribute('aria-label')).toBe('设置页标签')
  })
})

describe('OASTabs 断连回收（portal 程序回归）', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('重连 → 再断连：外点监听同引用分段摘除（onReconnect 重挂无登记位的净泄漏回归）', () => {
    // 透明 spy（不覆盖实现——真实摘除照常发生）。引用级断言：handleMoreDocClick 原引用
    // （outside-dismiss 以 handler 原引用注册 document click capture）——只数 click 类型不锁
    // 引用时，tabs-manager 的同型监听会污染计数（反证实验：回滚组件修复仍绿）
    const spy = vi.spyOn(document, 'removeEventListener')
    const el = mount()
    const handler = (el as unknown as { handleMoreDocClick: EventListener }).handleMoreDocClick
    el.remove() // 第一次断连：disconnectedCallback → removeOutsideDismiss(handleMoreDocClick)
    const firstWave = spy.mock.calls.filter(([t, l, c]) => t === 'click' && l === handler && c === true).length
    expect(firstWave, '第一次断连摘除本实例外点监听（同引用 + capture）').toBeGreaterThanOrEqual(1)
    document.body.appendChild(el) // 重连：onReconnect → addOutsideDismiss 重挂（曾无登记位）
    el.remove() // 第二次断连（曾净泄漏 1 条 document click 监听——重挂无登记位）
    const secondWave =
      spy.mock.calls.filter(([t, l, c]) => t === 'click' && l === handler && c === true).length - firstWave
    expect(secondWave, '重连后再断连仍有同引用摘除（净泄漏时为 0）').toBeGreaterThanOrEqual(1)
  })
})

// ===== more 下拉 portal 挂载（portal-by-default） =====
// more 下拉原位 absolute（top:100% 右下挂）放进 overflow:hidden 圆角卡片时下半部被裁且不可点。
// 缺省 portal（on）：开态且宿主直连 document 时把 .more-dropdown 搬入 body 级 portal 宿主，
// 改 position:fixed 按「更多」触发钮锚定（右对齐 + 下放不下上翻 + 越界夹取）；关闭/切 off/
// 断连还原原位并清 inline 定位残留。本文件其余套件统一 portal="off" 走原位（见各 mount 注释）。
describe('more 下拉 portal 挂载', () => {
  /** portal 宿主类名（overlay-portal 约定：oas-portal-<component>） */
  const HOST_SEL = '.oas-portal-tabs-more'

  // happy-dom 缺陷规避（navigation-menu 套件同款）：焦点留在 portal 宿主内时清 body 会让
  // Document 内部 activeElement symbol 指向已移除子树，后续 ShadowRoot.activeElement 崩溃——
  // body.focus() 覆盖 symbol 复位
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.focus()
    document.body.innerHTML = ''
  })

  function portalHosts(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>(HOST_SEL)]
  }

  function mountMore(attrs: Record<string, string> = {}): OASTabs {
    const el = new OASTabs()
    el.setAttribute('more', '')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = Array.from(
      { length: 10 },
      (_, i) => `<oas-tab-panel label="标签${i + 1}" value="t${i}"><p>内容${i + 1}</p></oas-tab-panel>`,
    ).join('')
    document.body.appendChild(el)
    const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
    Object.defineProperty(tablist, 'scrollWidth', { value: 1000, configurable: true })
    Object.defineProperty(tablist, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(tablist, 'scrollLeft', { value: 0, writable: true, configurable: true })
    // tab 几何 stub（参照上方 mountMore）：每项 100px 连续排布 → 视口外项进下拉
    el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]').forEach((t, i) => {
      Object.defineProperty(t, 'offsetWidth', { value: 100, configurable: true })
      Object.defineProperty(t, 'offsetLeft', { value: i * 100, configurable: true })
    })
    ;(el as unknown as { syncMore(): void }).syncMore()
    return el
  }

  function openMore(el: OASTabs): void {
    ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
  }

  it('缺省（不传 portal）：打开即落位 body 级宿主（fixed 定位写入、part 保留、关闭还原同一节点）', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    openMore(el)
    const hosts = portalHosts()
    expect(hosts.length, 'portal 宿主出现在 body 级').toBe(1)
    const dropdown = hosts[0]!.shadowRoot?.querySelector<HTMLElement>('.more-dropdown')
    expect(dropdown, '开态下拉在 portal 宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(dropdown!.getAttribute('part')).toBe('more-dropdown')
    expect(dropdown!.getAttribute('role')).toBe('menu')
    expect(dropdown!.style.position, 'portal 态 fixed 定位').toBe('fixed')
    expect(dropdown!.style.top).toMatch(/px$/)
    expect(dropdown!.style.left).toMatch(/px$/)
    expect(el.shadowRoot!.querySelector('.more-dropdown'), '宿主 shadow 内无开态下拉').toBeNull()
    // 选项点击 → 关闭还原同一节点、清 inline 定位、宿主移除
    hosts[0]!.shadowRoot!.querySelector<HTMLElement>('.more-item')!.click()
    const restored = el.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')
    expect(restored, '关闭后下拉还原宿主 shadow').toBe(dropdown)
    expect(restored!.hasAttribute('hidden')).toBe(true)
    expect(restored!.style.position, '还原后无 inline position 残留').toBe('')
    expect(restored!.style.top).toBe('')
    expect(restored!.style.left).toBe('')
    expect(portalHosts().length, 'portal 宿主随会话拆解移除').toBe(0)
  })

  it('portal="off" 回退原位：下拉留在组件 shadow、无 inline 定位、无 portal 宿主', () => {
    const el = mountMore({ portal: 'off' })
    openMore(el)
    const dropdown = el.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')
    expect(dropdown, 'off 回退原位打开').toBeInstanceOf(HTMLElement)
    expect(dropdown!.hidden).toBe(false)
    expect(dropdown!.style.position, '原位语义不走 inline fixed').toBe('')
    expect(portalHosts().length).toBe(0)
  })

  it('外点判定含 portal 宿主：宿主上的 click 不误关，真实外点照常关', () => {
    const el = mountMore()
    openMore(el)
    const host = portalHosts()[0]!
    host.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    const dropdown = host.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    expect(dropdown.hidden, 'portal 宿主上的点击不算外点').toBe(false)
    document.body.click()
    expect(dropdown.hasAttribute('hidden'), '真实外点关闭').toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  it('Escape 关闭（portal 态键盘闭环）并还原宿主 shadow', () => {
    const el = mountMore()
    openMore(el)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    dropdown.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.shadowRoot!.querySelector('.more-dropdown')).toBe(dropdown)
    expect(dropdown.hasAttribute('hidden')).toBe(true)
    expect(portalHosts().length).toBe(0)
  })

  it('打开态断连回收：无孤儿宿主、面板还原 detached shadow，重连后再开正常', () => {
    const el = mountMore()
    openMore(el)
    expect(portalHosts().length).toBe(1)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    el.remove()
    expect(portalHosts().length, '断连即回收 portal 宿主').toBe(0)
    expect(el.shadowRoot!.querySelector('.more-dropdown'), '面板还原 detached shadow').toBe(dropdown)
    // 重连后再开：重新落位
    document.body.appendChild(el)
    ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
    expect(portalHosts().length).toBe(1)
    // 收尾还原，不污染后续测试
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  it('内嵌承载件（getRootNode !== document）：portal="on" 也恒原位', () => {
    const wrapper = document.createElement('div')
    const wrapRoot = wrapper.attachShadow({ mode: 'open' })
    document.body.appendChild(wrapper)
    const el = mountMore({ portal: 'on' })
    wrapRoot.appendChild(el)
    openMore(el)
    const dropdown = el.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')
    expect(dropdown, '内嵌承载件内恒原位').toBeInstanceOf(HTMLElement)
    expect(dropdown!.hidden).toBe(false)
    expect(portalHosts().length, '不产生 portal 宿主').toBe(0)
  })

  it('开态动态切 portal：off 即时还原原位（仍开），on 重新落位（同一节点复用）', () => {
    const el = mountMore()
    openMore(el)
    expect(portalHosts().length).toBe(1)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    // happy-dom 焦点在 portal shadow 内时切属性走 update，先 blur 防跨 shadow 崩溃
    dropdown.querySelector<HTMLElement>('.more-item')?.blur()
    el.setAttribute('portal', 'off')
    expect(el.shadowRoot!.querySelector('.more-dropdown'), '动态 off 即时还原').toBe(dropdown)
    expect(dropdown.hidden, '还原不关菜单（仅换挂载位置）').toBe(false)
    expect(portalHosts().length).toBe(0)
    el.setAttribute('portal', 'on')
    expect(portalHosts().length, '动态 on 重新落位').toBe(1)
    expect(portalHosts()[0]!.shadowRoot!.querySelector('.more-dropdown')).toBe(dropdown)
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  it('定位坐标：LTR 右对齐触发钮右缘 + 触发钮下方；下方放不下向上翻；右越界向左夹取', () => {
    // 兜底尺寸：happy-dom 无布局，offsetWidth/Height 为 0 走 160/200 兜底（与实现常量一致）
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
    // 常规：按钮 (100..180, 40..72)，下方 78..278 在视口内 → 不上翻
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 100, right: 180, top: 40, bottom: 72, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    let dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    // 右对齐：left = btn.right(180) - 兜底宽(160) = 20；top = btn.bottom(72) + 6 = 78
    expect(dropdown.style.left).toBe('20px')
    expect(dropdown.style.top).toBe('78px')
    document.body.click()

    // 上翻：按钮贴近视口下缘（top=668 / bottom=700），下方 706+200 > 792 → 上翻后面板底贴按钮顶
    //（top = 按钮顶 668 - 间距 6 - 面板高 200 = 462）
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 100, right: 180, top: 668, bottom: 700, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    expect(dropdown.style.top, '下方放不下向上翻（底 = 按钮顶 - 间距，顶随之）').toBe('462px')
    document.body.click()

    // 右越界夹取：按钮右缘 1020 贴近视口右缘，left = 1020-160 = 860 → 860+160=1020 > 1016 → 夹到 856
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 940, right: 1020, top: 40, bottom: 72, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    expect(dropdown.style.left, '右侧越界向左收（右缘贴视口 - 8 边距）').toBe('856px')
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  it('RTL：下拉左对齐触发钮左缘（逻辑终点侧对齐镜像）', () => {
    const el = mountMore({ dir: 'rtl' })
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 100, right: 180, top: 40, bottom: 72, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    // RTL 逻辑终点在物理左：left = btn.left(100)
    expect(dropdown.style.left).toBe('100px')
    expect(dropdown.style.top).toBe('78px')
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  it('portal 态键盘：打开聚焦宿主内首项、ArrowDown 遍历（焦点下钻 portal 宿主）', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
    moreBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    const items = [...dropdown.querySelectorAll<HTMLElement>('.more-item')]
    // 焦点下钻：document.activeElement → 宿主 div → 宿主 shadow activeElement
    let active: Element | null = document.activeElement
    while (active instanceof HTMLElement && active.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    expect(active, '打开后首焦点落宿主 shadow 内第一项').toBe(items[0])
    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    active = document.activeElement
    while (active instanceof HTMLElement && active.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    expect(active, 'ArrowDown 移到第二项（监听随节点搬运存活）').toBe(items[1])
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  it('打开期间尺寸变化（syncMore 路径）重定位——定位坐标随触发钮新位置刷新', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 100, right: 180, top: 40, bottom: 72, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    expect(dropdown.style.top).toBe('78px')
    // 触发钮移位（窗口缩放等）→ syncMore（ResizeObserver 回调）→ 定位刷新
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 500, right: 580, top: 100, bottom: 132, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    ;(el as unknown as { syncMore(): void }).syncMore()
    expect(dropdown.style.left, '重定位随新触发钮坐标').toBe('420px')
    expect(dropdown.style.top).toBe('138px')
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  /** 等两帧 rAF（滚动/缩放跟随经 rAF 节流） */
  function nextFrames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  }

  it('portal 态 more 下拉清对侧 inset-inline-end：LTR 写 left 后不被 right:0 拉伸至视口右缘，关闭还原', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 816, right: 848, top: 384, bottom: 416, width: 32, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    // 模拟浏览器 fixed 拉伸：left 非空且 inset-inline-end 未置 auto 时，宽度被拉到视口右缘
    Object.defineProperty(dropdown, 'offsetWidth', {
      configurable: true,
      get: () => {
        if (dropdown.style.left !== '' && dropdown.style.insetInlineEnd !== 'auto') {
          return window.innerWidth - Number.parseInt(dropdown.style.left, 10)
        }
        return 130
      },
    })
    ;(el as unknown as { syncMorePortal(): void }).syncMorePortal()
    expect(dropdown.style.insetInlineEnd, 'portal 态清对侧 inset-inline-end 防横向拉伸').toBe('auto')
    expect(dropdown.style.left, '左缘 = 触发钮右缘 848 - 自然宽 130').toBe('718px')
    expect(dropdown.style.insetInlineEnd === 'auto' ? 130 : window.innerWidth - 718, '渲染宽度保持自然宽不被拉伸').toBe(
      130,
    )
    document.body.click()
    expect(dropdown.style.insetInlineEnd, '关闭还原清 inline inset-inline-end').toBe('')
    expect(portalHosts().length).toBe(0)
  })

  it('开态跟随 window 滚动（含嵌套滚动容器 capture）与 resize 重定位，关闭/断连幂等摘除监听', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    try {
      const el = mountMore()
      Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      let rect = { left: 100, right: 180, top: 40, bottom: 72, width: 80, height: 32 }
      Object.defineProperty(moreBtn, 'getBoundingClientRect', {
        value: () => ({ ...rect }) as DOMRect,
        configurable: true,
      })
      openMore(el)
      const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
      expect(dropdown.style.top).toBe('78px')
      const handler = (el as unknown as { handleMoreFollow: EventListener }).handleMoreFollow
      expect(handler, '组件暴露开态跟随处理器').toBeTypeOf('function')
      const addedScroll = addSpy.mock.calls.filter(([t, l, c]) => t === 'scroll' && l === handler && !!c).length
      expect(addedScroll, '开态挂载 1 次 capture scroll').toBe(1)

      // 页面滚动 150px：触发钮视口坐标下移，下拉同步下移（fixed 快照不脱锚）
      rect = { left: 100, right: 180, top: 190, bottom: 222, width: 80, height: 32 }
      window.dispatchEvent(new Event('scroll'))
      await nextFrames()
      expect(dropdown.style.top, 'window 滚动后下拉顶缘仍贴触发钮底 + 6').toBe('228px')

      // 嵌套滚动容器 scroll（不冒泡）：capture 监听捕获并重定位
      const scroller = document.createElement('div')
      document.body.appendChild(scroller)
      rect = { left: 300, right: 380, top: 120, bottom: 152, width: 80, height: 32 }
      scroller.dispatchEvent(new Event('scroll'))
      await nextFrames()
      expect(dropdown.style.left, '嵌套容器滚动后左缘跟随').toBe('220px')
      expect(dropdown.style.top).toBe('158px')

      // 窗口 resize：重算坐标
      rect = { left: 500, right: 580, top: 60, bottom: 92, width: 80, height: 32 }
      window.dispatchEvent(new Event('resize'))
      await nextFrames()
      expect(dropdown.style.left).toBe('420px')
      expect(dropdown.style.top).toBe('98px')

      // 重复 syncMore 不叠加监听
      ;(el as unknown as { syncMore(): void }).syncMore()
      expect(addSpy.mock.calls.filter(([t, l]) => t === 'scroll' && l === handler).length, '重复同步不叠挂').toBe(1)

      // 关闭即摘除 scroll/resize
      document.body.click()
      expect(portalHosts().length).toBe(0)
      expect(
        removeSpy.mock.calls.filter(([t, l, c]) => t === 'scroll' && l === handler && !!c).length,
        '关闭摘除同引用 capture scroll',
      ).toBe(1)
      expect(removeSpy.mock.calls.filter(([t, l]) => t === 'resize' && l === handler).length, '关闭摘除 resize').toBe(1)
      rect = { left: 0, right: 80, top: 0, bottom: 32, width: 80, height: 32 }
      window.dispatchEvent(new Event('scroll'))
      await nextFrames()
      expect(dropdown.style.top, '关闭即清 inline 定位且滚动不再重写').toBe('')

      // 再次打开后断连：兜底摘除
      openMore(el)
      expect(addSpy.mock.calls.filter(([t, l]) => t === 'scroll' && l === handler).length).toBe(2)
      el.remove()
      expect(removeSpy.mock.calls.filter(([t, l]) => t === 'scroll' && l === handler).length, '断连兜底摘除').toBe(2)
      expect(portalHosts().length).toBe(0)
    } finally {
      addSpy.mockRestore()
      removeSpy.mockRestore()
    }
  })

  it('上翻态搜索过滤收缩高度后重定位：下拉底缘仍贴触发钮顶（间距 6px）', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
    // 触发钮贴近视口底部（底缘距视口底仅 28px，过滤至 71px 仍放不下）：下方 778 + 288 > 792 → 上翻
    Object.defineProperty(moreBtn, 'getBoundingClientRect', {
      value: () => ({ left: 700, right: 780, top: 740, bottom: 772, width: 80, height: 32 }) as DOMRect,
      configurable: true,
    })
    openMore(el)
    const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
    const search = dropdown.querySelector<HTMLInputElement>('.more-search')!
    expect(search.hidden, '视口外 6 项（>5）显示搜索框').toBe(false)
    // 模拟真实布局高度：随可见项数收缩（过滤前 6 项 288px，过滤后 1 项 71px）
    Object.defineProperty(dropdown, 'offsetHeight', {
      configurable: true,
      get: () => (dropdown.querySelectorAll('.more-item:not([hidden])').length <= 1 ? 71 : 288),
    })
    ;(el as unknown as { syncMorePortal(): void }).syncMorePortal()
    expect(dropdown.style.top, '过滤前上翻：740 - 6 - 288').toBe('446px')

    search.value = '标签10'
    search.dispatchEvent(new Event('input'))
    expect(dropdown.querySelectorAll('.more-item:not([hidden])').length, '过滤至 1 项').toBe(1)
    expect(dropdown.style.top, '过滤收缩后重算上翻顶缘：740 - 6 - 71（底缘仍贴触发钮顶上方 6px）').toBe('663px')
    document.body.click()
    expect(portalHosts().length).toBe(0)
  })

  it('M-3：开态排帧后立即关闭/断连取消已排 rAF（按帧 id 调 cancelAnimationFrame，手动触发回调零写入不抛错）', () => {
    const runCase = (teardown: (el: OASTabs) => void): void => {
      const el = mountMore()
      openMore(el)
      const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
      const rafSpy = vi.spyOn(window, 'requestAnimationFrame')
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame')
      try {
        window.dispatchEvent(new Event('scroll'))
        expect(rafSpy, '开态滚动排入一帧').toHaveBeenCalledTimes(1)
        const frameId = rafSpy.mock.results[0]!.value as number
        const queued = rafSpy.mock.calls[0]![0] as FrameRequestCallback
        teardown(el)
        expect(cancelSpy, '拆除时按帧 id 取消已排 rAF').toHaveBeenCalledWith(frameId)
        expect(dropdown.style.position).toBe('')
        expect(() => queued(performance.now()), '手动执行已取消回调不抛错').not.toThrow()
        expect(dropdown.style.position, '已取消回调不写 inline position').toBe('')
        expect(dropdown.style.top).toBe('')
        expect(dropdown.style.left).toBe('')
      } finally {
        rafSpy.mockRestore()
        cancelSpy.mockRestore()
      }
    }
    runCase(() => {
      document.body.click()
    })
    runCase((el) => el.remove())
    expect(portalHosts().length).toBe(0)
  })

  // ===== visualViewport 可视带（offsetTop / offsetLeft）：more 下拉定位夹取按可见带界定 =====

  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  function stubMoreBand(geo: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
    const listeners = new Map<string, Set<() => void>>()
    const viewport = {
      width: geo.width,
      height: geo.height,
      offsetLeft: geo.offsetLeft ?? 0,
      offsetTop: geo.offsetTop ?? 0,
      scale: 1,
      addEventListener(type: string, fn: () => void) {
        let set = listeners.get(type)
        if (!set) listeners.set(type, (set = new Set()))
        set.add(fn)
      },
      removeEventListener(type: string, fn: () => void) {
        listeners.get(type)?.delete(fn)
      },
    }
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true, writable: true })
    return {
      set(patch: Partial<typeof viewport>) {
        Object.assign(viewport, patch)
      },
      fire(type: 'resize' | 'scroll') {
        for (const fn of listeners.get(type) ?? []) fn()
      },
      listenerCount() {
        let n = 0
        for (const set of listeners.values()) n += set.size
        return n
      },
      restore() {
        if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
        else delete (window as { visualViewport?: unknown }).visualViewport
      },
    }
  }

  it('offsetTop=120、height=380：more 下拉夹取落在可视带 [120, 500] 内', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    const band = stubMoreBand({ width: 1024, height: 380, offsetLeft: 0, offsetTop: 120 })
    try {
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      Object.defineProperty(moreBtn, 'getBoundingClientRect', {
        value: () => ({ left: 100, right: 180, top: 450, bottom: 482, width: 80, height: 32 }) as DOMRect,
        configurable: true,
      })
      openMore(el)
      const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
      // 兜底 160×200：初算 top 482 + 6 = 488；488 + 200 = 688 > 可视带底 500 - 8 → 上翻
      // top = 450 - 6 - 200 = 244 落在带内（旧实现按布局高 700：688 <= 692 → 不翻，保持 488）
      expect(dropdown.style.top).toBe('244px')
      expect(dropdown.style.left).toBe('20px')
      document.body.click()
      expect(portalHosts().length).toBe(0)
    } finally {
      band.restore()
    }
  })

  it('offsetLeft=40：more 下拉水平夹取按可视带左缘 [40, 800] 界定', () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    const band = stubMoreBand({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    try {
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      Object.defineProperty(moreBtn, 'getBoundingClientRect', {
        value: () => ({ left: 100, right: 180, top: 150, bottom: 182, width: 80, height: 32 }) as DOMRect,
        configurable: true,
      })
      openMore(el)
      const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
      // 右对齐初值 180 - 160 = 20 → 夹到带左 40 + 8 = 48（旧实现夹到 8）
      expect(dropdown.style.left).toBe('48px')
      expect(dropdown.style.top).toBe('188px')
      document.body.click()
      expect(portalHosts().length).toBe(0)
    } finally {
      band.restore()
    }
  })

  it('visualViewport resize/scroll：开态订阅两路并驱动重定位，关闭退订', async () => {
    const el = mountMore()
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    const band = stubMoreBand({ width: 1024, height: 700, offsetLeft: 0, offsetTop: 0 })
    try {
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      Object.defineProperty(moreBtn, 'getBoundingClientRect', {
        value: () => ({ left: 100, right: 180, top: 40, bottom: 72, width: 80, height: 32 }) as DOMRect,
        configurable: true,
      })
      openMore(el)
      const dropdown = portalHosts()[0]!.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
      expect(dropdown.style.top).toBe('78px')
      expect(band.listenerCount(), '开态订阅 vv resize + scroll 两路').toBe(2)
      band.set({ offsetTop: 120, height: 380 })
      band.fire('scroll')
      await nextFrames()
      // 可视带 [120, 500]：初算 78 越出带顶 128 → 夹到 128
      expect(dropdown.style.top).toBe('128px')
      band.set({ offsetTop: 200 })
      band.fire('resize')
      await nextFrames()
      expect(dropdown.style.top).toBe('208px')
      document.body.click()
      expect(portalHosts().length).toBe(0)
      expect(band.listenerCount(), '关闭退订 vv 监听').toBe(0)
    } finally {
      band.restore()
    }
  })
})

// ===== tabs more 下拉共享 Esc 层 =====
// 缺口：more 下拉开态只在 moreBtn / 面板 / 搜索框的本地 keydown 分支收 Esc，
// 焦点在菜单外时按 Esc 不关下拉、且事件冒泡到底层 modal/drawer 连带关掉底层。
// 修复：开态压入共享 overlay-stack Esc 层，Esc 只收下拉并消费不穿透（焦点在菜单外不抢焦）；
// 关闭 / 编辑关闭态 / 断连幂等释放，无幽灵层。
describe('tabs more 下拉共享 Esc 层', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountMore(attrs: Record<string, string> = {}): OASTabs {
    const el = new OASTabs()
    el.setAttribute('more', '')
    el.setAttribute('portal', 'off')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = Array.from(
      { length: 10 },
      (_, i) => `<oas-tab-panel label="标签${i + 1}" value="t${i}"><p>内容${i + 1}</p></oas-tab-panel>`,
    ).join('')
    document.body.appendChild(el)
    const tablist = el.shadowRoot!.querySelector('.tablist') as HTMLElement
    Object.defineProperty(tablist, 'scrollWidth', { value: 1000, configurable: true })
    Object.defineProperty(tablist, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(tablist, 'scrollLeft', { value: 0, writable: true, configurable: true })
    el.shadowRoot!.querySelectorAll<HTMLElement>('[role="tab"][data-value]').forEach((t, i) => {
      Object.defineProperty(t, 'offsetWidth', { value: 100, configurable: true })
      Object.defineProperty(t, 'offsetLeft', { value: i * 100, configurable: true })
    })
    ;(el as unknown as { syncMore(): void }).syncMore()
    return el
  }

  function pushBottom(): { release: () => void; count: () => number } {
    let closed = 0
    const release = pushEscapeLayer({
      name: 'bottom-test',
      handle: () => {
        closed++
        return true
      },
    })
    return { release, count: () => closed }
  }

  it('焦点在组件外按 Esc：只收 more 下拉、消费事件不穿透、不抢焦；关闭后再按 Esc 底层恢复', () => {
    const bottom = pushBottom()
    try {
      const el = mountMore()
      const dropdown = el.shadowRoot!.querySelector('.more-dropdown') as HTMLElement
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      expect(dropdown.hidden).toBe(false)
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      outside.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(dropdown.hasAttribute('hidden'), '焦点在菜单外按 Esc 只收 more 下拉').toBe(true)
      expect(el.shadowRoot!.querySelector('.more-btn')!.getAttribute('aria-expanded'), 'aria-expanded 同步收起').toBe(
        'false',
      )
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottom.count(), '不穿透底层模态层').toBe(0)
      expect(document.activeElement, '焦点在菜单外不抢焦').toBe(outside)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottom.count(), '关闭后底层 Esc 恢复').toBe(1)
    } finally {
      bottom.release()
    }
  })

  it('焦点在 more 下拉内按 Esc：只收下拉并回焦 more 触发钮，消费不穿透', () => {
    const bottom = pushBottom()
    try {
      const el = mountMore()
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      moreBtn.click()
      const firstItem = el.shadowRoot!.querySelector('.more-item') as HTMLElement
      expect(el.shadowRoot!.activeElement, '打开首焦第一项').toBe(firstItem)
      // 走文档级共享层通道：焦点在菜单内判定须穿透 shadow
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(el.shadowRoot!.querySelector('.more-dropdown')!.hasAttribute('hidden'), '只收下拉').toBe(true)
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottom.count(), '不穿透底层模态层').toBe(0)
      expect(el.shadowRoot!.activeElement, '回焦 more 触发钮').toBe(moreBtn)
    } finally {
      bottom.release()
    }
  })

  it('portal 态（焦点在 portal 下拉内）按 Esc：只收下拉、还原宿主并回焦 more 触发钮', () => {
    const bottom = pushBottom()
    try {
      const el = mountMore({ portal: 'on' })
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      const host = document.querySelector<HTMLElement>('.oas-portal-tabs-more')
      expect(host, 'portal 宿主出现').toBeInstanceOf(HTMLElement)
      const item = host!.shadowRoot!.querySelector<HTMLElement>('.more-item')!
      item.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(ev.defaultPrevented, '消费本次 Esc').toBe(true)
      expect(bottom.count(), '不穿透底层模态层').toBe(0)
      expect(document.querySelectorAll('.oas-portal-tabs-more').length, 'portal 宿主随关态回收').toBe(0)
      const dropdown = el.shadowRoot!.querySelector<HTMLElement>('.more-dropdown')!
      expect(dropdown.hasAttribute('hidden'), '下拉还原宿主 shadow 并隐藏').toBe(true)
      expect(el.shadowRoot!.activeElement, '回焦 more 触发钮（跨 portal 宿主）').toBe(
        el.shadowRoot!.querySelector('.more-btn'),
      )
    } finally {
      bottom.release()
    }
  })

  it('反复开关 / update 关闭态 / 断连重连后无幽灵层、无重复消费', () => {
    const bottom = pushBottom()
    try {
      const el = mountMore()
      const moreBtn = el.shadowRoot!.querySelector('.more-btn') as HTMLElement
      const dropdown = el.shadowRoot!.querySelector('.more-dropdown') as HTMLElement
      // 外点关闭：Esc 层随关态释放 → 下一次 Esc 直达底层
      moreBtn.click()
      document.body.click()
      expect(dropdown.hasAttribute('hidden')).toBe(true)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottom.count(), '外点关闭后无幽灵层').toBe(1)

      // update 后处于关闭态（移除 more 属性）：Esc 层幂等释放
      const before = bottom.count()
      moreBtn.click()
      expect(dropdown.hidden).toBe(false)
      el.removeAttribute('more')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottom.count(), '去掉 more 属性后关闭态无幽灵层').toBe(before + 1)

      // 断连：开态直接移除组件，Esc 层即时释放；重连后再开只消费一层
      const mid = bottom.count()
      moreBtn.click()
      el.remove()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottom.count(), '断连后无幽灵层').toBe(mid + 1)

      const afterConnect = bottom.count()
      document.body.appendChild(el)
      ;(el.shadowRoot!.querySelector('.more-btn') as HTMLElement).click()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      document.dispatchEvent(ev)
      expect(ev.defaultPrevented, '重连后再开 Esc 被消费').toBe(true)
      expect(el.shadowRoot!.querySelector('.more-dropdown')!.hasAttribute('hidden'), '重连后再开 Esc 收起').toBe(true)
      expect(bottom.count(), '重连后再开只消费一层').toBe(afterConnect)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(bottom.count(), '关闭后底层恢复').toBe(afterConnect + 1)
    } finally {
      bottom.release()
    }
  })
})

/** 提取全部 @media (prefers-reduced-motion: reduce) 块（花括号计数，支持嵌套规则） */
function collectReducedMotionBlocks(css: string): string[] {
  const blocks: string[] = []
  let idx = css.indexOf('@media (prefers-reduced-motion: reduce)')
  while (idx !== -1) {
    const open = css.indexOf('{', idx)
    let depth = 0
    let end = -1
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') {
        depth--
        if (depth === 0) {
          end = i + 1
          break
        }
      }
    }
    if (end === -1) break
    blocks.push(css.slice(idx, end))
    idx = css.indexOf('@media (prefers-reduced-motion: reduce)', end)
  }
  return blocks
}

describe('OASTabs prefers-reduced-motion 降级', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reduce 下面板淡入停用（面板默认 opacity:1 直接呈现，无隐形态风险）', () => {
    const el = new OASTabs()
    el.setAttribute('animated', '')
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@keyframes oas-tabs-fade-in')
    expect(css).toMatch(
      /:host\(\.oas-tabs--animated\) \.panel ::slotted\(oas-tab-panel\)\s*\{[^}]*animation:\s*oas-tabs-fade-in/,
    )
    const blocks = collectReducedMotionBlocks(css)
    expect(blocks.length, '存在 prefers-reduced-motion: reduce 降级块').toBeGreaterThanOrEqual(1)
    const joined = blocks.join('\n')
    expect(joined).toContain('::slotted(oas-tab-panel)')
    expect(joined).toMatch(/animation:\s*none/)
  })
})
