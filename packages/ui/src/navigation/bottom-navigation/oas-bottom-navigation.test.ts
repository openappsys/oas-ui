import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import '@oas-ui/i18n'
import { OASBottomNavigation } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const ITEMS = JSON.stringify([
  { label: '首页', value: 'home', icon: 'user' },
  { label: '搜索', value: 'search', icon: 'search' },
  { label: '我的', value: 'mine', icon: 'gear' },
])

function mount(attrs: Record<string, string> = {}): OASBottomNavigation {
  const el = new OASBottomNavigation()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.items) el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

function list(el: OASBottomNavigation): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="tablist"]')!
}

function tabs(el: OASBottomNavigation): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="tab"]')] as HTMLButtonElement[]
}

function key(el: OASBottomNavigation, k: string): void {
  list(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
}

describe('OASBottomNavigation', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('导航语义：容器 role=navigation，当前项 aria-current=page（不伪装无 panel 的 tablist）', () => {
    const el = mount()
    expect(list(el).getAttribute('role')).toBe('navigation')
    expect(list(el).getAttribute('aria-label')).toBe('底部导航')
    const ts = tabs(el)
    expect(ts.length).toBe(3)
    expect(ts[0]!.getAttribute('role')).toBeNull()
    expect(ts[0]!.getAttribute('aria-current')).toBe('page')
    expect(ts[1]!.getAttribute('aria-current')).toBeNull()
  })

  it('aria-current 跟随 value，未指定默认选中第一项', () => {
    const el = mount({ value: 'search' })
    const ts = tabs(el)
    expect(ts[0]!.getAttribute('aria-current')).toBeNull()
    expect(ts[1]!.getAttribute('aria-current')).toBe('page')
    const el2 = mount()
    expect(tabs(el2)[0]!.getAttribute('aria-current')).toBe('page')
  })

  it('宿主 aria-label 命名导航地标（同页多实例可区分），缺省回落内置文案', () => {
    const el = mount({ 'aria-label': '主站底部导航' })
    expect(list(el).getAttribute('aria-label')).toBe('主站底部导航')
    // 运行时更新同样生效（aria-label 已入观察集）
    el.setAttribute('aria-label', '商城底部导航')
    expect(list(el).getAttribute('aria-label')).toBe('商城底部导航')
    // 空值回落内置文案
    el.setAttribute('aria-label', '')
    expect(list(el).getAttribute('aria-label')).toBe('底部导航')
  })

  it('aria-label 更新不重建子元素通道按钮（非数据属性变化只刷新语义，焦点/引用稳定）', () => {
    const el = mountChildren(`
      <oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>
      <oas-bottom-navigation-item value="search" icon="search">搜索</oas-bottom-navigation-item>
    `)
    const first = tabs(el)[0]!
    first.focus()
    el.setAttribute('aria-label', '主站底部导航')
    expect(tabs(el)[0], '按钮引用不应重建').toBe(first)
    expect(el.shadowRoot!.activeElement, '焦点不应丢失').toBe(first)
    expect(list(el).getAttribute('aria-label')).toBe('主站底部导航')
  })

  it('navigation 语义：全部可用项进 Tab 序（不用 tablist 的 roving 模型），方向键为增强', () => {
    const el = mount({ value: 'search' })
    const ts = tabs(el)
    expect(
      ts.map((t) => t.tabIndex),
      'navigation landmark 内所有可用项都应 Tab 可达',
    ).toEqual([0, 0, 0])
  })

  it('点击选中派发 oas-change { value }', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    tabs(el)[2]!.click()
    expect(el.getAttribute('value')).toBe('mine')
    expect(detail).toEqual({ value: 'mine' })
    expect(tabs(el)[2]!.getAttribute('aria-current')).toBe('page')
  })

  it('点击已选中项不重复派发', () => {
    const el = mount({ value: 'home' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    tabs(el)[0]!.click()
    expect(fired).toBe(0)
  })

  it('键盘左右移动焦点（roving tabindex），Enter 选中', () => {
    const el = mount({ value: 'home' })
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    key(el, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[1])
    expect(tabs(el)[1]!.tabIndex).toBe(0)
    expect(detail).toBeUndefined() // 方向键只移动焦点不选中
    key(el, 'Enter')
    expect(el.getAttribute('value')).toBe('search')
    expect(detail).toEqual({ value: 'search' })
    key(el, 'ArrowLeft')
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[0])
  })

  it('RTL 镜像：ArrowRight 移向视觉右（前一项）、ArrowLeft 移向后一项', () => {
    const el = mount({ value: 'search', dir: 'rtl' })
    key(el, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[0])
    key(el, 'ArrowLeft')
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[1])
  })

  it('方向键循环移动且跳过 disabled 项', () => {
    const el = mount({
      items: JSON.stringify([
        { label: 'a', value: 'a' },
        { label: 'b', value: 'b', disabled: true },
        { label: 'c', value: 'c' },
      ]),
    })
    key(el, 'ArrowRight')
    // a(选中) -> b 被禁用，跳到 c
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[2])
    key(el, 'Enter')
    expect(el.getAttribute('value')).toBe('c')
  })

  it('disabled 项 aria-disabled、不可聚焦、点击不派发', () => {
    const el = mount({
      items: JSON.stringify([
        { label: 'a', value: 'a' },
        { label: 'b', value: 'b', disabled: true },
      ]),
    })
    const b = tabs(el)[1]!
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(b.tabIndex).toBe(-1)
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    b.click()
    expect(fired).toBe(0)
    expect(el.getAttribute('value')).toBeNull()
  })

  it('icon 用 lookupIcon 渲染内联 SVG', () => {
    const el = mount()
    const svgs = el.shadowRoot!.querySelectorAll('svg')
    expect(svgs.length).toBe(3)
    expect(svgs[0]!.getAttribute('viewBox')).toBe('0 0 16 16')
  })

  it('空 items 渲染空容器不报错', () => {
    const el = mount({ items: '[]' })
    expect(tabs(el).length).toBe(0)
    expect(list(el).getAttribute('role')).toBe('navigation')
  })

  it('items 非法 JSON 渲染空容器', () => {
    const el = mount({ items: 'not-json' })
    expect(tabs(el).length).toBe(0)
  })

  it('fixed 属性给 host 加 fixed 类名（demo 可静态）', () => {
    const el = mount()
    expect(el.classList.contains('oas-bottom-navigation--fixed')).toBe(false)
    el.setAttribute('fixed', '')
    expect(el.classList.contains('oas-bottom-navigation--fixed')).toBe(true)
  })

  it('value 属性变化增量同步，不重建按钮引用', () => {
    const el = mount({ value: 'home' })
    const first = tabs(el)[0]
    el.setAttribute('value', 'search')
    expect(tabs(el)[0]).toBe(first)
    expect(tabs(el)[1]!.getAttribute('aria-current')).toBe('page')
    expect(tabs(el)[1]!.tabIndex).toBe(0)
  })

  it('items 属性变化重建列表', () => {
    const el = mount()
    const first = tabs(el)[0]
    el.setAttribute('items', JSON.stringify([{ label: 'x', value: 'x' }]))
    expect(tabs(el).length).toBe(1)
    expect(tabs(el)[0]).not.toBe(first)
  })
})

// ===== 子元素声明式通道（oas-bottom-navigation-item） =====
// 与 menu/breadcrumb 同范式：items 属性显式设置时数据驱动优先，否则解析子元素收敛到同一渲染路径

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析） */
function mountChildren(html: string, attrs: Record<string, string> = {}): OASBottomNavigation {
  const el = document.createElement('oas-bottom-navigation') as OASBottomNavigation
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('OASBottomNavigation 子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('注册 oas-bottom-navigation-item 自定义元素', () => {
    expect(typeof customElements.get('oas-bottom-navigation-item')).toBe('function')
  })

  it('基础：子元素渲染 label/icon SVG/aria，点击选中派发 oas-change 与 items 通道一致', () => {
    const el = mountChildren(`
      <oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>
      <oas-bottom-navigation-item value="search" icon="search">搜索</oas-bottom-navigation-item>
      <oas-bottom-navigation-item value="mine" icon="gear">我的</oas-bottom-navigation-item>
    `)
    const ts = tabs(el)
    expect(ts.length).toBe(3)
    expect(ts[0]!.getAttribute('role')).toBeNull()
    expect(ts[0]!.querySelector('.tab-label')!.textContent).toBe('首页')
    expect(ts[0]!.querySelectorAll('svg').length, 'icon 注册表名应渲染 SVG').toBe(1)
    // 未指定 value 默认选中第一项
    expect(ts[0]!.getAttribute('aria-current')).toBe('page')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ts[2]!.click()
    expect(el.getAttribute('value')).toBe('mine')
    expect(detail).toEqual({ value: 'mine' })
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    const el = mountChildren(
      `<oas-bottom-navigation-item value="child" icon="user">子项</oas-bottom-navigation-item>`,
      {
        items: JSON.stringify([
          { label: '数据项', value: 'data' },
          { label: '末项', value: 'last' },
        ]),
      },
    )
    const ts = tabs(el)
    expect(ts.length).toBe(2)
    expect(ts.map((t) => t.querySelector('.tab-label')!.textContent)).toEqual(['数据项', '末项'])
  })

  it('属性映射：disabled 项 aria-disabled、不可聚焦、点击不派发', () => {
    const el = mountChildren(`
      <oas-bottom-navigation-item value="a">一</oas-bottom-navigation-item>
      <oas-bottom-navigation-item value="b" disabled>二</oas-bottom-navigation-item>
    `)
    const b = tabs(el)[1]!
    expect(b.getAttribute('aria-disabled')).toBe('true')
    expect(b.tabIndex).toBe(-1)
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    b.click()
    expect(fired).toBe(0)
    expect(el.getAttribute('value')).toBeNull()
  })

  it('MutationObserver：运行时 append oas-bottom-navigation-item 后列表刷新', async () => {
    const el = mountChildren(`<oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>`)
    expect(tabs(el).length).toBe(1)
    const item = document.createElement('oas-bottom-navigation-item')
    item.setAttribute('value', 'about')
    item.setAttribute('icon', 'search')
    item.textContent = '关于'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(tabs(el).length).toBe(2)
    expect(tabs(el)[1]!.querySelector('.tab-label')!.textContent).toBe('关于')
    expect(tabs(el)[1]!.querySelectorAll('svg').length).toBe(1)
  })

  it('value 选中态跟随（子元素通道下与 items 通道一致）', () => {
    const el = mountChildren(
      `
      <oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>
      <oas-bottom-navigation-item value="search" icon="search">搜索</oas-bottom-navigation-item>
      `,
      { value: 'search' },
    )
    const ts = tabs(el)
    expect(ts[0]!.getAttribute('aria-current')).toBeNull()
    expect(ts[1]!.getAttribute('aria-current')).toBe('page')
    expect(ts[1]!.tabIndex).toBe(0)
  })

  it('badge 子元素属性映射：badge attribute 渲染角标，运行时增删刷新（与 items 通道一致）', async () => {
    const el = mountChildren(`
      <oas-bottom-navigation-item value="mail" icon="mail" badge="3">消息</oas-bottom-navigation-item>
      <oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>
    `)
    let badges = el.shadowRoot!.querySelectorAll('.tab-badge')
    expect(badges.length).toBe(1)
    expect(badges[0]!.textContent).toBe('3')
    expect(badges[0]!.getAttribute('part')).toBe('badge')
    // MutationObserver attributeFilter 覆盖 badge：运行时改属性 → 角标刷新
    const item = el.querySelector('oas-bottom-navigation-item')!
    item.setAttribute('badge', '9')
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.querySelector('.tab-badge')!.textContent).toBe('9')
    // 移除 badge → 角标消失（无 badge 不渲染）
    item.removeAttribute('badge')
    await new Promise((r) => setTimeout(r, 0))
    badges = el.shadowRoot!.querySelectorAll('.tab-badge')
    expect(badges.length).toBe(0)
  })
})

// ===== 能力补齐批次：badge 角标 / safe-area 安全区 / 颜色·高度变量开口 / 布局均分断言 =====

function styleText(el: OASBottomNavigation): string {
  return readShadowStyleText(el.shadowRoot!)
}

describe('OASBottomNavigation 角标 / 安全区 / 变量开口', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('item.badge 渲染右上角标（part="badge" 叠在 icon 上），无 badge 的项不渲染', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '消息', value: 'mail', icon: 'mail', badge: '3' },
        { label: '首页', value: 'home', icon: 'user' },
      ]),
    })
    const badges = el.shadowRoot!.querySelectorAll('.tab-badge')
    expect(badges.length).toBe(1)
    const b = el.shadowRoot!.querySelector('.tab-badge')!
    expect(b.textContent).toBe('3')
    expect(b.getAttribute('part')).toBe('badge')
    // 角标叠在 icon 的定位容器内（icon-wrap 为 position: relative 锚点）
    expect(b.parentElement!.classList.contains('icon-wrap')).toBe(true)
  })

  it('badge 数值与文本均可（纯数字字符串与任意文本）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '消息', value: 'mail', icon: 'mail', badge: '99+' },
        { label: '待办', value: 'todo', icon: 'star', badge: '新' },
      ]),
    })
    const badges = el.shadowRoot!.querySelectorAll('.tab-badge')
    expect(badges.length).toBe(2)
    expect(badges[0]!.textContent).toBe('99+')
    expect(badges[1]!.textContent).toBe('新')
  })

  it('角标样式走 badge 既有 token（--oas-badge-bg / --oas-badge-on-color，默认 danger）', () => {
    const el = mount()
    const stl = styleText(el)
    expect(stl).toContain('var(--oas-badge-bg, var(--oas-color-danger))')
    expect(stl).toContain('var(--oas-badge-on-color, var(--oas-color-text-on-danger))')
  })

  it('safe-area 属性给 host 加安全区类名（增删同步）', () => {
    const el = mount()
    expect(el.classList.contains('oas-bottom-navigation--safe-area')).toBe(false)
    el.setAttribute('safe-area', '')
    expect(el.classList.contains('oas-bottom-navigation--safe-area')).toBe(true)
    el.removeAttribute('safe-area')
    expect(el.classList.contains('oas-bottom-navigation--safe-area')).toBe(false)
  })

  it('safe-area 仅在 fixed 下生效：padding 规则同时要求 fixed + safe-area 类名，走 env(safe-area-inset-bottom)', () => {
    const el = mount()
    const stl = styleText(el)
    expect(stl).toMatch(
      /:host\(\.oas-bottom-navigation--fixed\.oas-bottom-navigation--safe-area\)\s+\.tablist\s*\{[^}]*padding-bottom:\s*env\(safe-area-inset-bottom,\s*0px\)/,
    )
  })

  it('颜色/高度变量开口：激活色默认主色 token、高度默认 56px', () => {
    const el = mount()
    const stl = styleText(el)
    expect(stl).toContain('var(--oas-bottom-navigation-active-color, var(--oas-color-primary))')
    expect(stl).toContain('var(--oas-bottom-navigation-height, 56px)')
  })

  it('布局 flex 均分：.tab 规则含 flex: 1', () => {
    const el = mount()
    const stl = styleText(el)
    expect(stl).toMatch(/\.tab\s*\{[^}]*flex:\s*1\b/)
  })
})

// ===== 横排布局（layout） =====

describe('OASBottomNavigation 横排布局（layout）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('layout="horizontal"：宿主 data-layout=horizontal，结构与导航语义不变', () => {
    const el = mount({ layout: 'horizontal' })
    expect(el.dataset.layout).toBe('horizontal')
    const ts = tabs(el)
    expect(ts.length).toBe(3)
    expect(list(el).getAttribute('role')).toBe('navigation')
    expect(ts[0]!.getAttribute('role')).toBeNull()
    expect(ts[0]!.querySelectorAll('.icon-wrap').length).toBe(1)
    expect(ts[0]!.querySelectorAll('.tab-label').length).toBe(1)
  })

  it('layout 缺省与显式 stacked：data-layout=stacked（默认）', () => {
    expect(mount().dataset.layout).toBe('stacked')
    expect(mount({ layout: 'stacked' }).dataset.layout).toBe('stacked')
  })

  it('layout 非法值回落 stacked 且 console.warn 一次（同值去重）', () => {
    const warns: unknown[][] = []
    const orig = console.warn
    console.warn = (...a: unknown[]) => warns.push(a)
    try {
      const el = mount({ layout: 'vertical' })
      expect(el.dataset.layout).toBe('stacked')
      expect(warns.length).toBe(1)
      expect(String(warns[0]?.[0])).toContain('[oas-bottom-navigation]')
      mount({ layout: 'vertical' })
      expect(warns.length).toBe(1)
    } finally {
      console.warn = orig
    }
  })

  it('CSS：horizontal 时 .tab flex-direction: row、gap 走 token、label 不换行', () => {
    const stl = styleText(mount())
    expect(stl).toMatch(/:host\(\[data-layout='horizontal'\]\)\s+\.tab\s*\{[^}]*flex-direction:\s*row/)
    expect(stl).toMatch(/:host\(\[data-layout='horizontal'\]\)\s+\.tab\s*\{[^}]*gap:\s*var\(--oas-space-2\)/)
    expect(stl).toMatch(/\.tab-label\s*\{[^}]*white-space:\s*nowrap/)
  })

  it('两通道一致：子元素通道 + layout=horizontal 同样标记 data-layout', () => {
    const el = mountChildren(
      `<oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>
       <oas-bottom-navigation-item value="search" icon="search">搜索</oas-bottom-navigation-item>`,
      { layout: 'horizontal' },
    )
    expect(el.dataset.layout).toBe('horizontal')
    const ts = tabs(el)
    expect(ts.length).toBe(2)
    expect(ts[0]!.querySelector('.tab-label')!.textContent).toBe('首页')
  })

  it('horizontal 下 badge 仍叠在 icon 右上角（icon-wrap 内、part=badge）', () => {
    const el = mount({
      layout: 'horizontal',
      items: JSON.stringify([
        { label: '消息', value: 'mail', icon: 'mail', badge: '3' },
        { label: '首页', value: 'home', icon: 'user' },
      ]),
    })
    const badge = el.shadowRoot!.querySelector('.tab-badge')!
    expect(badge.textContent).toBe('3')
    expect(badge.getAttribute('part')).toBe('badge')
    expect(badge.parentElement!.classList.contains('icon-wrap')).toBe(true)
  })

  it('键盘 roving 不受 layout 影响：horizontal 下方向键仍左右移动焦点', () => {
    const el = mount({ layout: 'horizontal', value: 'home' })
    key(el, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[1])
    key(el, 'ArrowLeft')
    expect(el.shadowRoot!.activeElement).toBe(tabs(el)[0])
  })

  it('layout 运行时切换：data-layout 跟随更新，不重建按钮引用', () => {
    const el = mount()
    const first = tabs(el)[0]
    el.setAttribute('layout', 'horizontal')
    expect(el.dataset.layout).toBe('horizontal')
    expect(tabs(el)[0]).toBe(first)
    el.setAttribute('layout', 'stacked')
    expect(el.dataset.layout).toBe('stacked')
  })
})

// ===== hide-on-scroll 滚动隐藏（仅 fixed 模式：向下滑出、向上滑回） =====

/** happy-dom 中 window.scrollY 是只读 getter（恒 0），用 defineProperty 覆写模拟滚动位置 */
function mockScrollY(y: number): void {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true })
}

/** 模拟 window 滚动：改写 scrollY 并派发 scroll 事件 */
function scrollWindow(y: number): void {
  mockScrollY(y)
  window.dispatchEvent(new Event('scroll'))
}

describe('OASBottomNavigation hide-on-scroll', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    mockScrollY(0)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('hide-on-scroll 列入 observedAttributes', () => {
    expect(OASBottomNavigation.observedAttributes).toContain('hide-on-scroll')
  })

  it('fixed + hide-on-scroll：向下滚动滑出（加 hidden 类）、向上滚动滑回（移除）', () => {
    const el = mount({ fixed: '', 'hide-on-scroll': '' })
    // 启用时已登记滚动基线（scrollY 0）
    scrollWindow(60) // delta 60 > 4 → 隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    scrollWindow(20) // delta -40 < -4 → 显示
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(false)
  })

  it('滚动差 ≤4px 不判方向（防轻微抖动误触发）', () => {
    const el = mount({ fixed: '', 'hide-on-scroll': '' })
    scrollWindow(100) // delta 100 > 4 → 隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    scrollWindow(103) // delta 3 ≤ 4：不判方向，保持隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    scrollWindow(110) // delta 7 > 4：仍向下 → 保持隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    scrollWindow(108) // delta -2 ≤ 4：不判方向，保持隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    scrollWindow(100) // delta -8 < -4 → 显示
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(false)
  })

  it('非 fixed 时 hide-on-scroll 无效（不加 hidden 类）', () => {
    const el = mount({ 'hide-on-scroll': '' })
    scrollWindow(100)
    scrollWindow(400)
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(false)
  })

  it('移除 hide-on-scroll/fixed 后恢复显示；重新启用后继续工作', () => {
    const el = mount({ fixed: '', 'hide-on-scroll': '' })
    scrollWindow(100)
    scrollWindow(400)
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    el.removeAttribute('hide-on-scroll')
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(false)
    // 移除 fixed 同样恢复
    el.setAttribute('hide-on-scroll', '')
    el.removeAttribute('fixed')
    scrollWindow(600)
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(false)
    // 重新启用 fixed + hide-on-scroll：新基线后继续判方向
    el.setAttribute('fixed', '')
    scrollWindow(700) // 登记新基线
    scrollWindow(760) // delta 60 → 隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
  })

  it('onCleanup：断开连接移除 window scroll 监听（无泄漏），重连自动重绑', () => {
    const el = mount({ fixed: '', 'hide-on-scroll': '' })
    scrollWindow(100)
    scrollWindow(400)
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    el.remove()
    // 监听已清理：后续滚动不再切换类
    scrollWindow(900)
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
    // 重连后监听重绑、基线重设，功能恢复
    document.body.appendChild(el)
    scrollWindow(950) // 新基线
    scrollWindow(990) // delta 40 → 隐藏
    expect(el.classList.contains('oas-bottom-navigation--hidden')).toBe(true)
  })

  it('CSS：hidden 组合规则 translateY(100%)、transition 只动 transform 走 token、reduced-motion 停用', () => {
    const stl = styleText(mount())
    expect(stl).toMatch(
      /:host\(\.oas-bottom-navigation--fixed\.oas-bottom-navigation--hidden\)\s*\{[^}]*transform:\s*translateY\(100%\)/,
    )
    expect(stl).toMatch(
      /:host\(\.oas-bottom-navigation--fixed\)\s*\{[^}]*transition:\s*transform\s+var\(--oas-transition-base\)/,
    )
    expect(stl).toContain('prefers-reduced-motion')
  })
})

// ===== icon-only 紧凑形态（show-label：仅选中项显示文字） =====

describe('OASBottomNavigation icon-only 形态（show-label）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('show-label 列入 observedAttributes', () => {
    expect(OASBottomNavigation.observedAttributes).toContain('show-label')
  })

  it('缺省与显式 true：data-show-label=true，label 全部保留', () => {
    expect(mount().dataset.showLabel).toBe('true')
    expect(mount({ 'show-label': 'true' }).dataset.showLabel).toBe('true')
  })

  it('show-label="active"：宿主 data-show-label=active，CSS 隐藏未选中项 label（选中项保留）', () => {
    const el = mount({ 'show-label': 'active' })
    expect(el.dataset.showLabel).toBe('active')
    const stl = styleText(el)
    expect(stl).toMatch(
      /:host\(\[data-show-label='active'\]\)\s+\.tab:not\(\[aria-current='page'\]\)\s+\.tab-label\s*\{[^}]*display:\s*none/,
    )
  })

  it('active 模式 aria-label 补位：每项写入 label 文本（读屏不受 CSS 隐藏影响）', () => {
    const el = mount({ 'show-label': 'active', value: 'search' })
    const ts = tabs(el)
    expect(ts.map((t) => t.getAttribute('aria-label'))).toEqual(['首页', '搜索', '我的'])
  })

  it('默认形态不写 aria-label（label 可见，可访问名来自可见文本）', () => {
    const el = mount()
    expect(tabs(el).every((t) => !t.hasAttribute('aria-label'))).toBe(true)
  })

  it('active 模式点击切换：选中态切换后 aria-label 仍全部补位', () => {
    const el = mount({ 'show-label': 'active', value: 'home' })
    tabs(el)[2]!.click()
    const ts = tabs(el)
    expect(ts[2]!.getAttribute('aria-current')).toBe('page')
    expect(ts.map((t) => t.getAttribute('aria-label'))).toEqual(['首页', '搜索', '我的'])
  })

  it('两通道一致：子元素通道 + show-label=active 同样标记 data-show-label 并 aria-label 补位', () => {
    const el = mountChildren(
      `<oas-bottom-navigation-item value="home" icon="user">首页</oas-bottom-navigation-item>
       <oas-bottom-navigation-item value="search" icon="search">搜索</oas-bottom-navigation-item>`,
      { 'show-label': 'active' },
    )
    expect(el.dataset.showLabel).toBe('active')
    expect(tabs(el).map((t) => t.getAttribute('aria-label'))).toEqual(['首页', '搜索'])
  })

  it('show-label 非法值回落 true 且 console.warn 一次（同值去重）', () => {
    const warns: unknown[][] = []
    const orig = console.warn
    console.warn = (...a: unknown[]) => warns.push(a)
    try {
      const el = mount({ 'show-label': 'compact' })
      expect(el.dataset.showLabel).toBe('true')
      expect(warns.length).toBe(1)
      expect(String(warns[0]?.[0])).toContain('[oas-bottom-navigation]')
      mount({ 'show-label': 'compact' })
      expect(warns.length).toBe(1)
    } finally {
      console.warn = orig
    }
  })

  it('show-label 运行时切换：data-show-label 与 aria-label 补位跟随更新', () => {
    const el = mount()
    expect(el.dataset.showLabel).toBe('true')
    expect(tabs(el)[1]!.hasAttribute('aria-label')).toBe(false)
    el.setAttribute('show-label', 'active')
    expect(el.dataset.showLabel).toBe('active')
    expect(tabs(el)[1]!.getAttribute('aria-label')).toBe('搜索')
    el.setAttribute('show-label', 'true')
    expect(el.dataset.showLabel).toBe('true')
    expect(tabs(el)[1]!.hasAttribute('aria-label')).toBe(false)
  })

  it('active 模式下 label 仍在 DOM 中（CSS 隐藏而非移除，语义不丢）', () => {
    const el = mount({ 'show-label': 'active' })
    expect(tabs(el)[0]!.querySelector('.tab-label')!.textContent).toBe('首页')
    expect(tabs(el)[1]!.querySelector('.tab-label')!.textContent).toBe('搜索')
  })
})

// ===== shift 选中上浮动效 =====

describe('OASBottomNavigation shift 选中动效', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shift 列入 observedAttributes', () => {
    expect(OASBottomNavigation.observedAttributes).toContain('shift')
  })

  it('shift 属性存在时宿主加 data-shift 标记（增删跟随）', () => {
    const el = mount()
    expect(el.hasAttribute('data-shift')).toBe(false)
    el.setAttribute('shift', '')
    expect(el.hasAttribute('data-shift')).toBe(true)
    el.removeAttribute('shift')
    expect(el.hasAttribute('data-shift')).toBe(false)
  })

  it('CSS：shift 规则——选中项 icon 上移放大（translateY(-2px) scale(1.08)）、文字微放大、transition 走 token、reduced-motion 停用', () => {
    const stl = styleText(mount())
    // 选中项 icon：translateY(-2px) + scale(1.08)
    expect(stl).toMatch(
      /:host\(\[data-shift\]\)\s+\.tab\[aria-current='page'\]\s+\.icon-wrap\s*\{[^}]*transform:\s*translateY\(-2px\)\s+scale\(1\.08\)/,
    )
    // 选中项文字同步微放大
    expect(stl).toMatch(
      /:host\(\[data-shift\]\)\s+\.tab\[aria-current='page'\]\s+\.tab-label\s*\{[^}]*transform:\s*scale\(1\.05\)/,
    )
    // transition 只动 transform 走 token（未选中回落时同样有过渡）
    expect(stl).toMatch(
      /:host\(\[data-shift\]\)\s+\.icon-wrap\s*\{[^}]*transition:\s*transform\s+var\(--oas-transition-base\)/,
    )
    expect(stl).toMatch(
      /:host\(\[data-shift\]\)\s+\.tab-label\s*\{[^}]*transition:\s*transform\s+var\(--oas-transition-base\)/,
    )
    expect(stl).toContain('prefers-reduced-motion')
  })

  it('shift 下切换选中：aria-current 跟随（CSS 钩子命中新选中项）', () => {
    const el = mount({ shift: '', value: 'home' })
    expect(el.hasAttribute('data-shift')).toBe(true)
    expect(tabs(el)[0]!.getAttribute('aria-current')).toBe('page')
    tabs(el)[2]!.click()
    expect(tabs(el)[2]!.getAttribute('aria-current')).toBe('page')
    expect(tabs(el)[0]!.getAttribute('aria-current')).toBeNull()
    expect(el.getAttribute('value')).toBe('mine')
  })
})

// ===== 胶囊形态（pill）：整条栏浮动胶囊 =====

describe('OASBottomNavigation 胶囊形态（pill）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('pill 进入 observedAttributes', () => {
    expect(OASBottomNavigation.observedAttributes).toContain('pill')
  })

  it('CSS：pill —— tablist 全圆角（--oas-radius-full 开口）+ 四周描边 + 轻投影', () => {
    const stl = styleText(mount({ pill: '' }))
    // 全圆角走 --oas-radius-full 开口（与 button/button-group 的胶囊同源）
    expect(stl).toMatch(/:host\(\[pill\]\)\s+\.tablist\s*\{[^}]*border-radius:\s*var\(--oas-radius-full,\s*999px\)/)
    // 四周描边（替代通栏顶边分隔线）
    expect(stl).toMatch(/:host\(\[pill\]\)\s+\.tablist\s*\{[^}]*border:\s*1px solid var\(--oas-color-border\)/)
    // 轻投影走变量开口（dark 自动走 token）
    expect(stl).toMatch(/:host\(\[pill\]\)\s+\.tablist\s*\{[^}]*box-shadow:\s*var\(--oas-bottom-navigation-pill-shadow/)
  })

  it('CSS：pill 的浮动留白 —— host 左右内缩；fixed 下再加底部留白（四边悬浮）', () => {
    const stl = styleText(mount())
    expect(stl).toMatch(/:host\(\[pill\]\)\s*\{[^}]*padding:\s*0 var\(--oas-bottom-navigation-pill-inset,\s*12px\)/)
    expect(stl).toMatch(
      /:host\(\[pill\]\.oas-bottom-navigation--fixed\)\s*\{[^}]*bottom:\s*var\(--oas-bottom-navigation-pill-inset,\s*12px\)/,
    )
  })

  it('pill 不改变语义与交互：navigation/aria-current 语义、选中切换、写回 value 照旧', () => {
    const el = mount({ pill: '', value: 'home' })
    expect(list(el).getAttribute('role')).toBe('navigation')
    expect(tabs(el).length).toBe(3)
    expect(tabs(el)[0]!.getAttribute('aria-current')).toBe('page')
    tabs(el)[1]!.click()
    expect(tabs(el)[1]!.getAttribute('aria-current')).toBe('page')
    expect(el.getAttribute('value')).toBe('search')
  })

  it('pill 与 fixed 组合：宿主仍带 fixed 类（定位不冲突）', () => {
    const el = mount({ pill: '', fixed: '' })
    expect(el.classList.contains('oas-bottom-navigation--fixed')).toBe(true)
    expect(el.hasAttribute('pill')).toBe(true)
  })
})
