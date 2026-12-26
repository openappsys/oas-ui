import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASBreadcrumb } from './index.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const ITEMS = JSON.stringify([{ label: '首页', href: '/' }, { label: '组件', href: '/components' }, { label: '按钮' }])

function mount(): OASBreadcrumb {
  const el = new OASBreadcrumb()
  el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

const LONG_ITEMS = JSON.stringify([
  { label: '首页', href: '/' },
  { label: '组件', href: '/components' },
  { label: '导航', href: '/components/anchor' },
  { label: '数据展示', href: '/components/table' },
  { label: '反馈', href: '/components/alert' },
  { label: '面包屑' },
])

function mountWith(attrs: Record<string, string>): OASBreadcrumb {
  const el = new OASBreadcrumb()
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v)
  }
  document.body.appendChild(el)
  return el
}

/** 面板当前所在 shadow 根：默认 portal 开态在 body 级宿主 shadow，关闭/原位时在组件 shadow */
function bcScope(el: OASBreadcrumb): ShadowRoot {
  const host = [...document.querySelectorAll<HTMLElement>('[data-oas-breadcrumb-portal]')].find(
    (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
  )
  return host?.shadowRoot ?? el.shadowRoot!
}

/** 先显式 remove 全部 breadcrumb（触发断连回收 portal 会话），再清空 body，防跨用例残留宿主 */
function cleanupBreadcrumbs(): void {
  document.querySelectorAll('oas-breadcrumb').forEach((el) => el.remove())
  document.body.innerHTML = ''
}

describe('OASBreadcrumb', () => {
  beforeEach(() => {
    cleanupBreadcrumbs()
  })

  afterEach(() => {
    cleanupBreadcrumbs()
  })

  it('渲染导航与分隔符，最后一项不可点', () => {
    const el = mount()
    const nav = el.shadowRoot!.querySelector('nav')!
    expect(nav.getAttribute('aria-label')).toBe('面包屑')
    expect(el.shadowRoot!.querySelectorAll('.item').length).toBe(3)
    expect(el.shadowRoot!.querySelectorAll('.sep').length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('[part="link"]').length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('[part="current"]').length).toBe(1)
  })

  it('宿主 aria-label 优先命名内部 navigation landmark', () => {
    const el = mountWith({ 'aria-label': '产品导航' })
    expect(el.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).toBe('产品导航')
    el.setAttribute('aria-label', '')
    expect(el.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).toBe('面包屑')
  })

  it('点击链接派发 oas-select', async () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(el.shadowRoot!.querySelector('[part="link"]') as HTMLElement).click()
    expect(detail).toEqual({ value: '/' })
  })

  it('collapsed 且 items 超过 max-items：中间项折叠为 …，下拉默认关闭', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    // 视觉序列：首页 / … / 反馈 / 面包屑（4 个 .item，省略占一个）
    expect(root.querySelectorAll('.item').length).toBe(4)
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    expect(btn.textContent).toBe('…')
    expect(btn.getAttribute('aria-haspopup')).toBe('menu')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(btn.getAttribute('aria-label')).toBe('展开被折叠的面包屑项')
    // 下拉默认关闭，且包含全部被折叠项
    const dd = root.querySelector('.ellipsis-dropdown')!
    expect(dd.classList.contains('open')).toBe(false)
    expect(dd.querySelectorAll('a').length).toBe(3)
    expect([...dd.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['组件', '导航', '数据展示'])
    // 可见链接：首页 + 反馈；当前页为末项
    expect(root.querySelectorAll('nav > .item > [part="link"]').length).toBe(2)
    expect(root.querySelector('[part="current"]')!.textContent).toBe('面包屑')
  })

  it('collapsed 但未超过 max-items：全部渲染，无省略按钮', () => {
    const el = mountWith({ items: ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    expect(root.querySelectorAll('.item').length).toBe(3)
    expect(root.querySelector('.ellipsis-btn')).toBeNull()
  })

  it('点击 … 展开下拉，面板内为被折叠项', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(bcScope(el).querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(true)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
  })

  it('点击下拉内项：派发 oas-select 并关闭下拉', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    const link = bcScope(el).querySelectorAll<HTMLAnchorElement>('.ellipsis-dropdown a')[1]!
    link.click()
    expect(detail).toEqual({ value: '/components/anchor' })
    expect(bcScope(el).querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(false)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })

  it('Esc 关闭下拉', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(bcScope(el).querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(true)
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(bcScope(el).querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(false)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })

  it('点击组件外部关闭下拉', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    root.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
    document.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(bcScope(el).querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(false)
  })

  it('max-items 非法值回退默认 4', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': 'abc' })
    const root = el.shadowRoot!
    expect(root.querySelectorAll('.ellipsis-btn').length).toBe(1)
    expect(root.querySelector('.ellipsis-dropdown')!.querySelectorAll('a').length).toBe(3)
  })

  it('ellipsis：nav 单行省略 class + 链接带全文 title', () => {
    const el = mountWith({ items: ITEMS, ellipsis: '' })
    const root = el.shadowRoot!
    const nav = root.querySelector('nav')!
    expect(nav.classList.contains('ellipsis')).toBe(true)
    const link = nav.querySelector<HTMLAnchorElement>('[part="link"]')!
    expect(link.getAttribute('title')).toBe('首页')
  })

  it('折叠项无 href 时渲染为纯文本（aria-disabled）', () => {
    const el = mountWith({
      items: JSON.stringify([{ label: '首页', href: '/' }, { label: '无链接' }, { label: '末项' }]),
      collapsed: '',
      'max-items': '2',
    })
    const root = el.shadowRoot!
    const item = root.querySelector<HTMLElement>('.ellipsis-item[aria-disabled="true"]')!
    expect(item.textContent).toBe('无链接')
  })

  // ===== 项 icon / 图标分隔符 / 真实链接 / disabled / 折叠保留数 =====

  it('A1 项 icon：item.icon 渲染前置 svg（part=icon），无效图标名不渲染', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/', icon: 'star' },
        { label: '组件', href: '/components' },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const link = root.querySelector<HTMLAnchorElement>('nav > .item > a[part="link"]')!
    const icon = link.querySelector<SVGElement>('[part="icon"]')
    expect(icon!.getAttribute('aria-hidden')).toBe('true')
    expect(icon!.querySelectorAll('path').length).toBe(1)
    // 文本在图标之后
    expect(link.lastElementChild!.classList.contains('item-text')).toBe(true)
    // 无效图标名 → 不渲染
    const el2 = mountWith({
      items: JSON.stringify([{ label: '首页', href: '/', icon: 'not-exist' }]),
    })
    expect(el2.shadowRoot!.querySelector('[part="icon"]')).toBeNull()
  })

  it('A2 图标分隔符：separator 匹配图标名时渲染 svg，否则渲染文本', () => {
    const el = mountWith({ items: ITEMS, separator: 'chevron-right' })
    const root = el.shadowRoot!
    const seps = root.querySelectorAll('.sep')
    expect(seps.length).toBe(2)
    expect(seps[0]!.querySelectorAll('svg').length).toBe(1)
    expect(seps[0]!.textContent).toBe('')
    // 非图标名 → 文本
    const el2 = mountWith({ items: ITEMS, separator: '›' })
    const sep2 = el2.shadowRoot!.querySelector('.sep')!
    expect(sep2.querySelector('svg')).toBeNull()
    expect(sep2.textContent).toBe('›')
  })

  it('A2 项级分隔符：item.separator 覆盖全局 separator（同样支持图标名）', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/', separator: 'heart' },
        { label: '组件', href: '/components' },
        { label: '面包屑' },
      ]),
      separator: '/',
    })
    const root = el.shadowRoot!
    const seps = root.querySelectorAll('.sep')
    expect(seps[0]!.querySelectorAll('svg').length).toBe(1) // 首项 item.separator=heart → 图标
    expect(seps[1]!.textContent).toBe('/') // 第二项未配置 → 全局
  })

  it('A3 真实链接：href 不阻止默认行为（原生跳转）、支持 target，空/# 才阻止', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/', target: '_blank' },
        { label: '组件', href: '#' },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const links = root.querySelectorAll<HTMLAnchorElement>('a[part="link"]')
    expect(links.length).toBe(2)
    // target 透传 + _blank 自动补 noopener
    expect(links[0]!.target).toBe('_blank')
    expect(links[0]!.getAttribute('rel')).toContain('noopener')
    // 真实 href：点击不阻止默认行为（宿主可自行拦截导航做路由）
    let prevented = false
    links[0]!.addEventListener('click', (e: Event) => {
      if (e.defaultPrevented) prevented = true
    })
    links[0]!.click()
    expect(prevented).toBe(false)
    // href="#"：仅作动作链接，阻止默认跳转
    let prevented2 = false
    links[1]!.addEventListener('click', (e: Event) => {
      if (e.defaultPrevented) prevented2 = true
    })
    links[1]!.click()
    expect(prevented2).toBe(true)
  })

  it('A4 disabled 项：aria-disabled 非交互、点击不派发 oas-select', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '禁用', href: '/forbidden', disabled: true },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const d = root.querySelector<HTMLElement>('[part="disabled"]')!
    expect(d.getAttribute('aria-disabled')).toBe('true')
    expect(d.textContent).toBe('禁用')
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    d.click()
    expect(fired).toBe(0)
    expect(root.querySelectorAll('a[part="link"]').length).toBe(1)
  })

  it('A5 items-before-collapse / items-after-collapse 控制折叠保留数', () => {
    const el = mountWith({
      items: LONG_ITEMS,
      collapsed: '',
      'max-items': '4',
      'items-before-collapse': '2',
      'items-after-collapse': '1',
    })
    const root = el.shadowRoot!
    // 可见序列：首页 / 组件 / … / 面包屑
    const visible = [...root.querySelectorAll('nav > .item > a[part="link"]')].map((a) => a.textContent)
    expect(visible).toEqual(['首页', '组件'])
    expect(root.querySelector('[part="current"]')!.textContent).toBe('面包屑')
    // 被折叠项：导航 / 数据展示 / 反馈
    const dd = root.querySelector('.ellipsis-dropdown')!
    expect([...dd.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['导航', '数据展示', '反馈'])
  })

  it('A5 折叠保留数缺省时保持旧行为（首 1 + 末 max-items-2）', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    const visible = [...root.querySelectorAll('nav > .item > a[part="link"]')].map((a) => a.textContent)
    expect(visible).toEqual(['首页', '反馈'])
    expect(root.querySelectorAll('.item').length).toBe(4) // 首页 + … + 反馈 + 面包屑
  })

  // ===== 项下拉菜单 / 单项截断 / size / 末项可点 / 键盘导航 / 自定义省略号 =====

  it('项带下拉菜单：dropdown 项渲染触发器，点击展开/收起', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        {
          label: '更多',
          dropdown: [
            { label: '子项A', href: '/a' },
            { label: '子项B', href: '/b' },
          ],
        },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('button.dropdown-trigger')!
    expect(btn.getAttribute('aria-haspopup')).toBe('menu')
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(btn.textContent).toContain('更多')
    const panel = root.querySelector<HTMLElement>('.item-dropdown')!
    expect(panel.classList.contains('open')).toBe(false)
    expect([...panel.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['子项A', '子项B'])
    btn.click()
    expect(panel.classList.contains('open')).toBe(true)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    btn.click()
    expect(panel.classList.contains('open')).toBe(false)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })

  it('项下拉菜单：点击菜单项派发 oas-select 并关闭', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        {
          label: '更多',
          dropdown: [
            { label: '子项A', href: '/a' },
            { label: '子项B', href: '/b' },
          ],
        },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('button.dropdown-trigger')!
    btn.click()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    bcScope(el).querySelectorAll<HTMLAnchorElement>('.item-dropdown a')[1]!.click()
    expect(detail).toEqual({ value: '/b' })
    expect(bcScope(el).querySelector('.item-dropdown')!.classList.contains('open')).toBe(false)
  })

  it('下拉菜单互斥展开：开一个关一个；Esc 关闭', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: 'A', dropdown: [{ label: 'A1', href: '/a1' }] },
        { label: 'B', dropdown: [{ label: 'B1', href: '/b1' }] },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const btns = [...root.querySelectorAll<HTMLButtonElement>('button.dropdown-trigger')]
    const panels = [...root.querySelectorAll<HTMLElement>('.item-dropdown')]
    expect(btns.length).toBe(2)
    btns[0]!.click()
    expect(panels[0]!.classList.contains('open')).toBe(true)
    btns[1]!.click()
    expect(panels[0]!.classList.contains('open')).toBe(false)
    expect(panels[1]!.classList.contains('open')).toBe(true)
    btns[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(panels[1]!.classList.contains('open')).toBe(false)
  })

  it('下拉菜单项 href="#"：阻止默认跳转（不滚回顶部）但仍派发 oas-select', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '更多', dropdown: [{ label: '占位', href: '#' }] },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('button.dropdown-trigger')!
    btn.click()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    const a = bcScope(el).querySelector<HTMLAnchorElement>('.item-dropdown a')!
    let prevented = false
    a.addEventListener('click', (e: Event) => {
      if (e.defaultPrevented) prevented = true
    })
    a.click()
    expect(prevented).toBe(true)
    expect(detail).toEqual({ value: '#' })
  })

  it(' max-item-width：全局截断 + 项级 maxWidth 覆盖', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '一个很长很长的面包屑项', href: '/x', maxWidth: 60 },
        { label: '面包屑' },
      ]),
      'max-item-width': '120',
    })
    const root = el.shadowRoot!
    const texts = root.querySelectorAll<HTMLElement>('.item-text')
    expect(texts[0]!.style.maxWidth).toBe('120px')
    expect(texts[0]!.classList.contains('truncated')).toBe(true)
    expect(texts[1]!.style.maxWidth).toBe('60px') // 项级覆盖全局
    expect(texts[2]!.style.maxWidth).toBe('120px')
  })

  it(' size：small/medium/large 生效（nav class）', () => {
    const el = mountWith({ items: ITEMS, size: 'small' })
    expect(el.shadowRoot!.querySelector('nav')!.classList.contains('size-small')).toBe(true)
    const el2 = mountWith({ items: ITEMS, size: 'large' })
    expect(el2.shadowRoot!.querySelector('nav')!.classList.contains('size-large')).toBe(true)
    const el3 = mountWith({ items: ITEMS, size: 'medium' })
    const nav3 = el3.shadowRoot!.querySelector('nav')!
    expect(nav3.classList.contains('size-small')).toBe(false)
    expect(nav3.classList.contains('size-large')).toBe(false)
  })

  it(' active 字段：显式标记当前项（aria-current 迁移），末项有 href 时可点', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '组件', href: '/components', active: true },
        { label: '面包屑', href: '/breadcrumb' },
      ]),
    })
    const root = el.shadowRoot!
    const current = root.querySelector('[part="current"]')!
    expect(current.getAttribute('aria-current')).toBe('page')
    expect(current.textContent).toBe('组件')
    // 末项有 href 且非当前 → 渲染为可点链接
    expect(
      [...root.querySelectorAll<HTMLAnchorElement>('a[part="link"]')].map((a) => a.getAttribute('href')),
    ).toContain('/breadcrumb')
  })

  it(' active-last：末项保持可点击（链接渲染 + aria-current=page）', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '面包屑', href: '/breadcrumb' },
      ]),
      'active-last': '',
    })
    const root = el.shadowRoot!
    const link = root.querySelector<HTMLAnchorElement>('a[part="link"][aria-current="page"]')!
    expect(link.getAttribute('href')).toContain('/breadcrumb')
    // 无 active-last 时末项仍是 current span
    const el2 = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '末页', href: '/last' },
      ]),
    })
    expect(el2.shadowRoot!.querySelectorAll('[part="current"]').length).toBe(1)
    expect(el2.shadowRoot!.querySelector('a[aria-current="page"]')).toBeNull()
  })

  it('键盘方向键导航：ArrowLeft/ArrowRight/Home/End 在可聚焦项间移动焦点', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/' },
        { label: '组件', href: '/components' },
        { label: '禁用', href: '/x', disabled: true },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    const links = [...root.querySelectorAll<HTMLElement>('a[part="link"]')]
    expect(links.length).toBe(2) // 禁用项不可聚焦
    links[0]!.focus()
    links[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(root.activeElement).toBe(links[1])
    links[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(root.activeElement).toBe(links[0])
    links[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(root.activeElement).toBe(links[0])
    links[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(root.activeElement).toBe(links[1])
    // 循环：最后一个 ArrowRight → 第一个
    links[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(root.activeElement).toBe(links[0])
  })

  it('键盘导航不响应非方向键（Tab 等保持原生）', () => {
    const el = mountWith({ items: ITEMS })
    const root = el.shadowRoot!
    const link = root.querySelector<HTMLElement>('a[part="link"]')!
    link.focus()
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(root.activeElement).toBe(link)
  })

  it(' collapse-text：自定义省略号文本', () => {
    const el = mountWith({
      items: LONG_ITEMS,
      collapsed: '',
      'max-items': '4',
      'collapse-text': '展开',
    })
    expect(el.shadowRoot!.querySelector('.ellipsis-btn')!.textContent).toBe('展开')
  })

  // ===== 结构化数据 / color/variant / part 体系 =====

  it('结构化数据：light DOM 注入 BreadcrumbList JSON-LD（仅含 href 项）', () => {
    const el = mount()
    const script = el.querySelector<HTMLScriptElement>('script[data-oas-breadcrumb-ld]')
    expect(script!.type).toBe('application/ld+json')
    const data = JSON.parse(script!.textContent!) as {
      '@type': string
      itemListElement: Array<{ position: number; name: string; item?: string }>
    }
    expect(data['@type']).toBe('BreadcrumbList')
    expect(data.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: '首页', item: '/' },
      { '@type': 'ListItem', position: 2, name: '组件', item: '/components' },
    ])
    // 无 href 的当前页不进链接清单
    expect(data.itemListElement.length).toBe(2)
  })

  it('结构化数据：无 href 项不注入；属性更新时去重不重复注入', () => {
    const el = new OASBreadcrumb()
    document.body.appendChild(el)
    expect(el.querySelector('script[data-oas-breadcrumb-ld]')).toBeNull()
    el.setAttribute('items', JSON.stringify([{ label: '首页', href: '/' }]))
    expect(el.querySelectorAll('script[data-oas-breadcrumb-ld]').length).toBe(1)
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '首页', href: '/' },
        { label: '新项', href: '/new' },
      ]),
    )
    expect(el.querySelectorAll('script[data-oas-breadcrumb-ld]').length).toBe(1)
    expect(el.querySelector('script')!.textContent).toContain('/new')
  })

  it(' color/variant：nav 视觉变体 class（非法 color 不生效）', () => {
    const el = mountWith({ items: ITEMS, color: 'danger', variant: 'underline' })
    const nav = el.shadowRoot!.querySelector('nav')!
    expect(nav.classList.contains('color-danger')).toBe(true)
    expect(nav.classList.contains('variant-underline')).toBe(true)
    const el2 = mountWith({ items: ITEMS, color: 'nope' })
    expect(el2.shadowRoot!.querySelector('nav')!.classList.contains('color-nope')).toBe(false)
  })

  it(' part 体系：item/separator/icon/dropdown/ellipsis 等 part 暴露', () => {
    const el = mountWith({
      items: JSON.stringify([
        { label: '首页', href: '/', icon: 'star' },
        { label: '更多', dropdown: [{ label: '子项', href: '/a' }] },
        { label: '面包屑' },
      ]),
    })
    const root = el.shadowRoot!
    expect(root.querySelectorAll('[part="item"]').length).toBe(3)
    expect(root.querySelectorAll('[part="separator"]').length).toBe(2)
    expect(root.querySelectorAll('[part="icon"]').length).toBe(1)
    expect(root.querySelectorAll('[part="dropdown"]').length).toBe(1)
    expect(root.querySelectorAll('[part="current"]').length).toBe(1)
    // 折叠场景 part：ellipsis + ellipsis-menu
    const el2 = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    expect(el2.shadowRoot!.querySelectorAll('[part="ellipsis"]').length).toBe(1)
    expect(el2.shadowRoot!.querySelectorAll('[part="ellipsis-menu"]').length).toBe(1)
  })
})

// ===== 子元素声明式通道（oas-breadcrumb-item / oas-breadcrumb-separator） =====

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析） */
function mountChildren(html: string): OASBreadcrumb {
  const el = document.createElement('oas-breadcrumb') as OASBreadcrumb
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('子元素声明式通道', () => {
  beforeEach(cleanupBreadcrumbs)
  afterEach(cleanupBreadcrumbs)

  it('基础：oas-breadcrumb-item 解析为内部模型渲染（链接/当前页/分隔符/icon）', () => {
    const el = mountChildren(`
      <oas-breadcrumb-item href="/">首页</oas-breadcrumb-item>
      <oas-breadcrumb-item href="/components">组件</oas-breadcrumb-item>
      <oas-breadcrumb-item href="/components/breadcrumb" icon="star">面包屑</oas-breadcrumb-item>
    `)
    const root = el.shadowRoot!
    expect(root.querySelectorAll('.item').length).toBe(3)
    expect(root.querySelectorAll('.sep').length).toBe(2)
    const links = [...root.querySelectorAll<HTMLAnchorElement>('a[part="link"]')]
    expect(links.length).toBe(2)
    expect(links[0]!.getAttribute('href')).toBe('/')
    expect(links[0]!.textContent).toBe('首页')
    // 末项为当前页（aria-current=page，非链接）
    const cur = root.querySelector('[part="current"]')!
    expect(cur.getAttribute('aria-current')).toBe('page')
    expect(cur.textContent).toBe('面包屑')
    // 项 icon 通道生效
    expect(root.querySelectorAll('[part="icon"]').length).toBe(1)
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    const el = document.createElement('oas-breadcrumb')
    el.setAttribute('items', JSON.stringify([{ label: '数据项', href: '/data' }, { label: '末项' }]))
    el.innerHTML = `<oas-breadcrumb-item href="/">首页</oas-breadcrumb-item>`
    document.body.appendChild(el)
    const root = el.shadowRoot!
    const link = root.querySelector<HTMLAnchorElement>('a[part="link"]')!
    expect(link.getAttribute('href')).toBe('/data')
    expect(link.textContent).toBe('数据项')
    expect(root.querySelectorAll('.item').length).toBe(2)
  })

  it('子元素属性映射：href/target/disabled/max-width/dropdown', () => {
    const el = mountChildren(`
      <oas-breadcrumb-item href="/" target="_blank">首页</oas-breadcrumb-item>
      <oas-breadcrumb-item disabled>已下线</oas-breadcrumb-item>
      <oas-breadcrumb-item href="/x" max-width="80">很长的一项</oas-breadcrumb-item>
      <oas-breadcrumb-item dropdown='[{"label":"子项A","href":"/a"}]'>更多</oas-breadcrumb-item>
      <oas-breadcrumb-item>末项</oas-breadcrumb-item>
    `)
    const root = el.shadowRoot!
    const links = [...root.querySelectorAll<HTMLAnchorElement>('a[part="link"]')]
    expect(links[0]!.target).toBe('_blank')
    expect(links[0]!.getAttribute('rel')).toContain('noopener')
    expect(root.querySelector('[part="disabled"]')!.getAttribute('aria-disabled')).toBe('true')
    const truncated = links.find((l) => l.textContent === '很长的一项')!
    expect(truncated.querySelector('.item-text')!.getAttribute('style')).toContain('80px')
    const ddBtn = root.querySelector<HTMLButtonElement>('button.dropdown-trigger')!
    ddBtn.click()
    const panel = bcScope(el).querySelector('.item-dropdown')!
    expect(panel.classList.contains('open')).toBe(true)
    expect([...panel.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['子项A'])
  })

  it('子元素变化（MutationObserver）重渲染', async () => {
    const el = mountChildren(`<oas-breadcrumb-item>首页</oas-breadcrumb-item>`)
    expect(el.shadowRoot!.querySelectorAll('.item').length).toBe(1)
    const item = document.createElement('oas-breadcrumb-item')
    item.textContent = '组件'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.querySelectorAll('.item').length).toBe(2)
  })

  it('独立 oas-breadcrumb-separator 作为任意节点分隔符', () => {
    const el = mountChildren(`
      <oas-breadcrumb-item href="/">首页</oas-breadcrumb-item>
      <oas-breadcrumb-separator>→</oas-breadcrumb-separator>
      <oas-breadcrumb-item href="/components">组件</oas-breadcrumb-item>
      <oas-breadcrumb-item>末项</oas-breadcrumb-item>
    `)
    const seps = [...el.shadowRoot!.querySelectorAll('.sep')]
    expect(seps.length).toBe(2)
    expect(seps[0]!.textContent).toBe('→')
    expect(seps[1]!.textContent).toBe('/') // 其余沿用默认分隔符
  })

  it('项级 separator 属性（图标名）覆盖全局', () => {
    const el = mountChildren(`
      <oas-breadcrumb-item href="/" separator="heart">首页</oas-breadcrumb-item>
      <oas-breadcrumb-item>组件</oas-breadcrumb-item>
      <oas-breadcrumb-item>末项</oas-breadcrumb-item>
    `)
    const seps = [...el.shadowRoot!.querySelectorAll('.sep')]
    expect(seps[0]!.querySelectorAll('svg').length).toBe(1)
    expect(seps[1]!.textContent).toBe('/')
  })

  it('项级 separator 内联节点（slot="separator"）：标签内容不受污染、节点原样保留', () => {
    const el = mountChildren(`
      <oas-breadcrumb-item href="/">首页<span slot="separator">›</span></oas-breadcrumb-item>
      <oas-breadcrumb-item>组件</oas-breadcrumb-item>
      <oas-breadcrumb-item>末项</oas-breadcrumb-item>
    `)
    const root = el.shadowRoot!
    const seps = [...root.querySelectorAll('.sep')]
    expect(seps[0]!.textContent).toBe('›')
    expect(seps[0]!.querySelectorAll('span').length).toBe(1)
    // 标签只含默认插槽文本
    expect(root.querySelector('a[part="link"]')!.textContent).toBe('首页')
  })
})

// ===== 折叠展开事件 / 下拉缺陷修复 =====

describe('折叠展开事件与下拉缺陷修复', () => {
  beforeEach(cleanupBreadcrumbs)
  afterEach(cleanupBreadcrumbs)

  it('oas-collapse-click：展开省略号下拉时派发，detail 含被折叠项数组', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' })
    const root = el.shadowRoot!
    const details: Array<{ collapsedItems: Array<{ label: string }> }> = []
    el.addEventListener('oas-collapse-click', (e: Event) => details.push((e as CustomEvent).detail))
    root.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
    expect(details.length).toBe(1)
    expect(details[0]!.collapsedItems.map((i) => i.label)).toEqual(['组件', '导航', '数据展示'])
    // 收起不派发；再次展开才派发
    root.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
    root.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
    expect(details.length).toBe(2)
  })

  it('ellipsis 模式：nav 用 overflow-x: clip + overflow-y: visible（纵轴放行下拉不被自裁剪）', () => {
    const el = mountWith({ items: ITEMS, ellipsis: '' })
    const style = readShadowStyleText(el.shadowRoot!)
    const block = style.split('nav.ellipsis')[1]!.split('}')[0]!
    expect(block).toContain('overflow-x: clip')
    expect(block).toContain('overflow-y: visible')
  })

  it('下拉水平翻转（原位 portal="off"）：面板右缘超出视口时加 flip-right，空间充足则移除', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', portal: 'off' })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    const panel = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
    Object.defineProperty(panel, 'offsetWidth', { value: 200, configurable: true })
    // 窄视口：按钮右缘 380 + 面板 200 > 500 - 8 → 翻转
    Object.defineProperty(btn, 'getBoundingClientRect', {
      value: () => ({ right: 380 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(window, 'innerWidth', { value: 500, configurable: true })
    btn.click()
    expect(panel.classList.contains('flip-right')).toBe(true)
    // 空间充足：按钮右缘 100 + 200 < 500 → 不翻转（重新展开时重新判定）
    Object.defineProperty(btn, 'getBoundingClientRect', {
      value: () => ({ right: 100 }) as DOMRect,
      configurable: true,
    })
    btn.click() // 收起
    btn.click() // 重新展开
    expect(panel.classList.contains('flip-right')).toBe(false)
  })

  it('下拉垂直翻转（原位 portal="off"）：面板下缘超出视口（visualViewport 优先）时加 flip-down，空间充足则移除', () => {
    const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', portal: 'off' })
    const root = el.shadowRoot!
    const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    const panel = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
    Object.defineProperty(panel, 'offsetWidth', { value: 200, configurable: true })
    Object.defineProperty(panel, 'offsetHeight', { value: 120, configurable: true })
    Object.defineProperty(btn, 'getBoundingClientRect', {
      value: () => ({ right: 100, top: 250 }) as DOMRect,
      configurable: true,
    })
    // 布局视口很高（不会触发），visualViewport 很矮（触发）→ 证明判定走 visualViewport
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true })
    vi.stubGlobal('visualViewport', { width: 800, height: 300, offsetLeft: 0, offsetTop: 0, scale: 1 })
    // 面板下缘 250 + 120 = 370 > 300 - 8 → 向上翻转
    btn.click()
    expect(panel.classList.contains('flip-down')).toBe(true)
    // 空间充足：面板下缘 250 + 120 = 370 < 800 - 8 → 不翻转（重新展开时重新判定）
    vi.stubGlobal('visualViewport', { width: 800, height: 800, offsetLeft: 0, offsetTop: 0, scale: 1 })
    btn.click() // 收起
    btn.click() // 重新展开
    expect(panel.classList.contains('flip-down')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('触摸目标：coarse pointer 媒体查询进样式表，折叠钮/触发器/下拉行最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = mountWith({
      items: JSON.stringify([{ label: '更多', dropdown: [{ label: '子项', href: '/a' }] }]),
      collapsed: '',
      'max-items': '1',
    })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
    const coarse = css.split('@media (pointer: coarse)')[1]!
    expect(coarse).toContain('.ellipsis-btn')
    expect(coarse).toContain('.dropdown-trigger')
    expect(coarse).toContain('.ellipsis-item')
    expect(coarse).toContain('min-height')
  })

  // ===== RTL（右到左）逻辑方向化 =====

  describe('RTL 逻辑方向化', () => {
    it('dir=rtl 时宿主打 data-rtl 钩子，移除 dir 后回退', () => {
      const el = mount()
      expect(el.hasAttribute('data-rtl')).toBe(false)
      el.setAttribute('dir', 'rtl')
      expect(el.hasAttribute('data-rtl')).toBe(true)
      el.removeAttribute('dir')
      expect(el.hasAttribute('data-rtl')).toBe(false)
    })

    it('RTL：下拉面板翻转判定镜像（原位 portal="off"，书写起点侧溢出检查）', () => {
      const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', dir: 'rtl', portal: 'off' })
      const root = el.shadowRoot!
      const dd = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
      // happy-dom 无布局：mock 面板宽 200、视口 1024。触发器 rect 全 0——
      // RTL 判定 rect.left(0) - 200 < 8 → 溢出 → flip-right（RTL 下该类 CSS 镜像为左对齐回折）
      Object.defineProperty(dd, 'offsetWidth', { value: 200, configurable: true })
      const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
      btn.click()
      expect(dd.classList.contains('flip-right')).toBe(true)
    })

    it('LTR：面板不溢出时不翻转（原位 portal="off"）——镜像基准', () => {
      const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', portal: 'off' })
      const root = el.shadowRoot!
      const dd = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
      Object.defineProperty(dd, 'offsetWidth', { value: 200, configurable: true })
      const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
      btn.click()
      // LTR：rect.right(0) + 200 = 200 < 1024 - 8 → 不翻转
      expect(dd.classList.contains('flip-right')).toBe(false)
    })

    it('RTL：样式表含面板逻辑 inset 与 flip 镜像规则（无物理 left/right 定位）', () => {
      const el = mount()
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('inset-inline-start')
      // menu-panel 定位与 flip 类全部逻辑化，不再有物理 left:0 / right:0
      expect(css).not.toMatch(/\.menu-panel\s*\{[^}]*left:\s*0/)
      expect(css).not.toMatch(/\.menu-panel\.flip-right\s*\{[^}]*right:\s*0/)
    })
  })

  describe('visualViewport 可视带（offsetTop / offsetLeft）', () => {
    it('offsetTop=120、height=380：垂直翻转按可视带底 [120, 500] 界定（原位 portal="off"）', () => {
      const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', portal: 'off' })
      const root = el.shadowRoot!
      const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
      const panel = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
      Object.defineProperty(panel, 'offsetWidth', { value: 200, configurable: true })
      Object.defineProperty(panel, 'offsetHeight', { value: 120, configurable: true })
      Object.defineProperty(btn, 'getBoundingClientRect', {
        value: () => ({ right: 100, top: 300 }) as DOMRect,
        configurable: true,
      })
      vi.stubGlobal('visualViewport', { width: 800, height: 380, offsetLeft: 0, offsetTop: 120, scale: 1 })
      try {
        btn.click()
        // 面板下缘 300 + 120 = 420 <= 可视带底 500 - 8 → 不翻转
        // （旧实现按 vp.height=380：420 > 372 → 误加 flip-down）
        expect(panel.classList.contains('flip-down')).toBe(false)
      } finally {
        vi.unstubAllGlobals()
      }
    })

    it('offsetLeft=40：水平翻转按可视带右缘界定（原位 portal="off"）', () => {
      const el = mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', portal: 'off' })
      const root = el.shadowRoot!
      const btn = root.querySelector<HTMLButtonElement>('.ellipsis-btn')!
      const panel = root.querySelector<HTMLElement>('.ellipsis-dropdown')!
      Object.defineProperty(panel, 'offsetWidth', { value: 200, configurable: true })
      Object.defineProperty(panel, 'offsetHeight', { value: 120, configurable: true })
      Object.defineProperty(btn, 'getBoundingClientRect', {
        value: () => ({ right: 560, top: 100 }) as DOMRect,
        configurable: true,
      })
      vi.stubGlobal('visualViewport', { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 })
      try {
        btn.click()
        // 可视带右缘 40 + 760 = 800；面板右缘 560 + 200 = 760 <= 800 - 8 → 不翻转
        // （旧实现按 vp.width=760：760 > 752 → 误加 flip-right）
        expect(panel.classList.contains('flip-right')).toBe(false)
      } finally {
        vi.unstubAllGlobals()
      }
    })
  })
})

describe('OASBreadcrumb 默认 portal（缺省 portal="on"）', () => {
  const created: HTMLElement[] = []

  function track<T extends HTMLElement>(el: T): T {
    created.push(el)
    return el
  }

  beforeEach(() => {
    cleanupBreadcrumbs()
  })

  afterEach(() => {
    while (created.length) created.pop()?.remove()
    cleanupBreadcrumbs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function hostOf(el: OASBreadcrumb): HTMLElement | undefined {
    return [...document.querySelectorAll<HTMLElement>('[data-oas-breadcrumb-portal]')].find(
      (h) => (h as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner === el,
    )
  }

  function panelScope(el: OASBreadcrumb): ShadowRoot {
    return hostOf(el)?.shadowRoot ?? el.shadowRoot!
  }

  function stubRect(el: HTMLElement, r: Partial<DOMRect>): void {
    Object.defineProperty(el, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, ...r }) as DOMRect,
    })
  }

  function stubSize(el: HTMLElement, w: number, h: number): void {
    Object.defineProperty(el, 'offsetWidth', { configurable: true, value: w })
    Object.defineProperty(el, 'offsetHeight', { configurable: true, value: h })
  }

  it('未设 append-to：点击 … 展开即挂 body 级 .oas-portal-breadcrumb 宿主，关闭还原 shadow 并回收宿主', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()

    const host = hostOf(el)
    expect(host, '默认 portal 宿主已挂载').toBeInstanceOf(HTMLElement)
    expect(host!.parentNode).toBe(document.body)
    const panel = host!.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    expect(panel.classList.contains('open')).toBe(true)
    expect(panel.querySelectorAll('a').length).toBe(3)
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown') === null).toBe(true)
    expect(btn.getAttribute('aria-expanded')).toBe('true')

    btn.click()
    expect(hostOf(el) === undefined).toBe(true)
    expect(document.querySelector('[data-oas-breadcrumb-portal]') === null).toBe(true)
    const restored = el.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    expect(restored.classList.contains('open')).toBe(false)
    expect(restored.style.position).toBe('')
    expect(restored.style.left).toBe('')
    expect(restored.style.top).toBe('')
  })

  it('portal="off"：未设 append-to 时面板驻留组件 shadow，不建 portal 宿主', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', portal: 'off' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(hostOf(el) === undefined).toBe(true)
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    expect(panel.classList.contains('open')).toBe(true)
    expect(panel.style.position).toBe('')
  })

  it('显式 append-to 优先于 portal="off"；选择器未命中回退原位', () => {
    const target = track(document.createElement('div'))
    target.id = 'bc-explicit-target'
    document.body.appendChild(target)
    const el = track(
      mountWith({
        items: LONG_ITEMS,
        collapsed: '',
        'max-items': '4',
        'append-to': '#bc-explicit-target',
        portal: 'off',
      }),
    )
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(hostOf(el)?.parentNode).toBe(target)

    el.setAttribute('append-to', '#bc-missing-target')
    expect(hostOf(el) === undefined).toBe(true)
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown.open')).toBeInstanceOf(HTMLElement)
  })

  it('开态动态切 portal="off" 立即拆回 shadow，切回 on 重新挂入 body 宿主', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(hostOf(el)?.parentNode).toBe(document.body)

    el.setAttribute('portal', 'off')
    expect(hostOf(el) === undefined).toBe(true)
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown.open')).toBeInstanceOf(HTMLElement)

    el.setAttribute('portal', 'on')
    expect(hostOf(el)?.parentNode).toBe(document.body)
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown') === null).toBe(true)
  })

  it('items 更新移除折叠项与打开态断连：零孤儿宿主、零外点监听残留', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)

    el.setAttribute('items', JSON.stringify([{ label: '首页', href: '/' }, { label: '当前页' }]))
    expect(hostOf(el) === undefined).toBe(true)
    expect(document.querySelector('[data-oas-breadcrumb-portal]') === null).toBe(true)
    expect(removeSpy.mock.calls.some(([type]) => type === 'click' || type === 'pointerup')).toBe(true)

    // 重新展开后断连：宿主立即回收
    el.setAttribute('items', LONG_ITEMS)
    el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)
    el.remove()
    expect(hostOf(el) === undefined).toBe(true)
    expect(document.querySelector('[data-oas-breadcrumb-portal]') === null).toBe(true)
  })

  it('内嵌他组件 shadowRoot（getRootNode() !== document）：默认 portal 不生效，保持原位', () => {
    const outer = track(document.createElement('div'))
    outer.attachShadow({ mode: 'open' })
    document.body.appendChild(outer)
    const el = document.createElement('oas-breadcrumb') as OASBreadcrumb
    el.setAttribute('items', LONG_ITEMS)
    el.setAttribute('collapsed', '')
    el.setAttribute('max-items', '4')
    outer.shadowRoot!.appendChild(el)
    el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!.click()

    expect(el.getRootNode()).toBe(outer.shadowRoot)
    expect(hostOf(el) === undefined).toBe(true)
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown.open')).toBeInstanceOf(HTMLElement)
  })

  it('外点判定：点击 portal 面板内链接触发 oas-select 并收起回焦，点击外部空白关闭', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    const details: string[] = []
    el.addEventListener('oas-select', (e) => details.push((e as CustomEvent<{ value: string }>).detail.value))
    btn.click()
    const link = panelScope(el).querySelector<HTMLAnchorElement>('.ellipsis-dropdown a')!
    link.click()
    expect(details).toEqual(['/components'])
    expect(hostOf(el) === undefined).toBe(true)
    expect(el.shadowRoot!.activeElement ?? document.activeElement).toBe(btn)

    btn.click()
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(hostOf(el) === undefined).toBe(true)
    expect(el.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded')).toBe('false')
  })

  it('Esc（触发器与 portal 菜单内均生效）关闭并归还焦点到对应触发按钮', () => {
    const el = track(
      mountWith({
        items: JSON.stringify([
          { label: '首页', href: '/' },
          { label: '更多', dropdown: [{ label: '子项A', href: '/a' }] },
          { label: '当前页' },
        ]),
      }),
    )
    const ddBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('.dropdown-trigger')!
    ddBtn.click()
    const host = hostOf(el)!
    expect(host.shadowRoot!.querySelector('.item-dropdown.open')).toBeInstanceOf(HTMLElement)
    const link = host.shadowRoot!.querySelector<HTMLAnchorElement>('.item-dropdown a')!
    link.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
    link.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(hostOf(el) === undefined).toBe(true)
    expect(el.shadowRoot!.activeElement ?? document.activeElement).toBe(ddBtn)
  })

  it('Esc（焦点在菜单与触发器外）经共享 Esc 层只收菜单不抢焦，消费事件不穿透底层', () => {
    const outside = document.createElement('button')
    outside.id = 'bc-outside-btn'
    outside.textContent = '菜单外按钮'
    document.body.appendChild(outside)
    const releaseLower = pushEscapeLayer({
      name: 'lower-modal',
      handle: () => {
        lowerCalls++
        return true
      },
    })
    let lowerCalls = 0
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    try {
      btn.click()
      expect(hostOf(el)).toBeInstanceOf(HTMLElement)
      outside.focus()
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      outside.dispatchEvent(ev)
      expect(ev.defaultPrevented, '共享 Esc 层消费本次 Esc').toBe(true)
      expect(lowerCalls, '不穿透给底层浮层').toBe(0)
      expect(hostOf(el) === undefined, '菜单宿主已回收').toBe(true)
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement, '焦点在菜单外时不抢焦回 … 钮').toBe(outside)

      // 原位态焦点在组件内其他链接（非触发钮/菜单）时同样不抢焦
      el.setAttribute('portal', 'off')
      btn.click()
      const homeLink = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[part="link"]')!
      homeLink.focus()
      const ev2 = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      homeLink.dispatchEvent(ev2)
      expect(ev2.defaultPrevented).toBe(true)
      expect(lowerCalls).toBe(0)
      expect(el.shadowRoot!.querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(false)
      expect(el.shadowRoot!.activeElement).toBe(homeLink)
    } finally {
      releaseLower()
      outside.remove()
    }
  })

  it('断连重连清空 openDropdowns 与 Esc 层：移入隐藏容器不复活菜单宿主，aria-expanded 复位', () => {
    const shell = document.createElement('div')
    shell.id = 'bc-hidden-shell'
    shell.style.display = 'none'
    document.body.appendChild(shell)
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)

    // 模拟外层 modal 关闭拆 portal 时把开态子组件搬回隐藏壳（同步断连 + 重连）
    shell.appendChild(el)
    expect(document.querySelectorAll('[data-oas-breadcrumb-portal]').length, '重连隐藏壳不重新挂出孤儿宿主').toBe(0)
    expect(el.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded')).toBe('false')
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(false)

    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '断连后无幽灵 Esc 层残留').toBe(false)
  })

  it('closeDropdowns() 公开收起：幂等关闭展开菜单并释放 Esc 层，不派发 oas-select', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const events: string[] = []
    el.addEventListener('oas-select', () => events.push('select'))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    expect(hostOf(el)).toBeInstanceOf(HTMLElement)
    el.closeDropdowns()
    el.closeDropdowns()
    expect(hostOf(el) === undefined).toBe(true)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(el.shadowRoot!.querySelector('.ellipsis-dropdown')!.classList.contains('open')).toBe(false)
    expect(events).toEqual([])
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('update() 重建保持 Esc 层栈位：后开的浮层仍优先消费 Esc，不被 breadcrumb 重渲染抢顶', () => {
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    btn.click()
    let laterClosed = 0
    const releaseLater = pushEscapeLayer({
      name: 'later-overlay',
      handle: () => {
        laterClosed++
        return true
      },
    })
    try {
      // 菜单保持展开时触发 update 重建（如 locale / 属性变更）
      el.setAttribute('aria-label', '路径导航')
      expect(btn.getAttribute('aria-expanded')).toBe('true')
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(laterClosed, '后开浮层仍先消费 Esc（breadcrumb 未因 update 重压栈顶）').toBe(1)
      expect(btn.getAttribute('aria-expanded'), 'breadcrumb 菜单保持展开').toBe('true')
    } finally {
      releaseLater()
    }
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(
      el.shadowRoot!.querySelector('.ellipsis-btn')!.getAttribute('aria-expanded'),
      '上层释放后 Esc 才收 breadcrumb 菜单',
    ).toBe('false')
  })

  it('portal 态 fixed 定位：LTR 左缘对齐、水平回折、垂直翻转与可视带夹取', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 })
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))
    const reposition = async (): Promise<void> => {
      window.dispatchEvent(new Event('scroll'))
      await nextFrame()
    }

    // 空间充足：LTR 左缘对齐 + 下方 4px
    stubRect(btn, { left: 100, right: 140, top: 200, bottom: 224, width: 40, height: 24 })
    btn.click()
    const panel = panelScope(el).querySelector<HTMLElement>('.ellipsis-dropdown')!
    stubSize(panel, 200, 120)
    await reposition()
    expect(panel.style.position).toBe('fixed')
    expect(panel.style.left).toBe('100px')
    expect(panel.style.top).toBe('228px')
    expect(panel.classList.contains('flip-right')).toBe(false)
    expect(panel.classList.contains('flip-down')).toBe(false)

    // 近右缘：回折右缘对齐触发器右缘
    stubRect(btn, { left: 900, right: 940, top: 200, bottom: 224, width: 40, height: 24 })
    await reposition()
    expect(panel.style.left).toBe('740px')
    expect(panel.classList.contains('flip-right')).toBe(true)

    // 近底缘：翻到触发器上方 4px
    stubRect(btn, { left: 900, right: 940, top: 700, bottom: 724, width: 40, height: 24 })
    await reposition()
    expect(panel.style.top).toBe('576px')
    expect(panel.classList.contains('flip-down')).toBe(true)

    // 开态滚动跟随（rAF 节流）
    stubRect(btn, { left: 300, right: 340, top: 100, bottom: 124, width: 40, height: 24 })
    await reposition()
    expect(panel.style.left).toBe('300px')
    expect(panel.style.top).toBe('128px')
  })

  it('portal 态 fixed 定位：RTL 默认右缘对齐，起点侧越界回折左缘对齐', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 })
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4', dir: 'rtl' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    const reposition = async (): Promise<void> => {
      window.dispatchEvent(new Event('scroll'))
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    stubRect(btn, { left: 800, right: 840, top: 200, bottom: 224, width: 40, height: 24 })
    btn.click()
    const panel = panelScope(el).querySelector<HTMLElement>('.ellipsis-dropdown')!
    stubSize(panel, 200, 120)
    await reposition()
    expect(panel.style.left).toBe('640px')
    expect(panel.classList.contains('flip-right')).toBe(false)

    stubRect(btn, { left: 24, right: 64, top: 200, bottom: 224, width: 40, height: 24 })
    await reposition()
    expect(panel.style.left).toBe('24px')
    expect(panel.classList.contains('flip-right')).toBe(true)

    // 触发器自身距视口左缘 < 8px 时，回折后仍夹取进 [bandLeft+8, bandRight-8] 安全边距
    stubRect(btn, { left: 4, right: 44, top: 200, bottom: 224, width: 40, height: 24 })
    await reposition()
    expect(panel.style.left).toBe('8px')
    expect(panel.classList.contains('flip-right')).toBe(true)
  })

  it('portal 态窄视口：border-box + min/max-width 同步夹取可用宽，切 portal="off" 后内联清零', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 140 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 600 })
    const el = track(mountWith({ items: LONG_ITEMS, collapsed: '', 'max-items': '4' }))
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.ellipsis-btn')!
    stubRect(btn, { left: 8, right: 40, top: 100, bottom: 124, width: 32, height: 24 })
    btn.click()
    const panel = panelScope(el).querySelector<HTMLElement>('.ellipsis-dropdown')!
    stubSize(panel, 124, 120)
    window.dispatchEvent(new Event('scroll'))
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

    expect(panel.style.boxSizing).toBe('border-box')
    expect(panel.style.minWidth).toBe('124px')
    expect(panel.style.maxWidth).toBe('124px')
    expect(panel.style.left).toBe('8px')

    el.setAttribute('portal', 'off')
    const restored = el.shadowRoot!.querySelector<HTMLElement>('.ellipsis-dropdown')!
    expect(restored.style.boxSizing).toBe('')
    expect(restored.style.minWidth).toBe('')
    expect(restored.style.maxWidth).toBe('')
    expect(restored.style.position).toBe('')
  })
})

// ---------------------------------------------------------------------------
// RTL 方向指示符镜像：文本分隔符方向字符互换（›↔‹ / >↔< / »↔«）、方向性图标标 data-directional
// 供 CSS :host([data-rtl]) 镜像；中性分隔符（/、heart 等）与自定义节点分隔符不翻转。
// ---------------------------------------------------------------------------

describe('OASBreadcrumb RTL 方向指示符镜像', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('RTL 下文本分隔符保持原字符（Unicode 原生双向镜像负责 RTL 翻转，JS 不得双重互换）', () => {
    const gt = mountWith({ items: ITEMS, separator: '›', dir: 'rtl' })
    expect(gt.hasAttribute('data-rtl'), 'RTL 判定钩子在场').toBe(true)
    expect(gt.shadowRoot!.querySelectorAll('.sep')[0]!.textContent, '› 原字符（UA 镜像自动朝左）').toBe('›')

    const lt = mountWith({ items: ITEMS, separator: '<', dir: 'rtl' })
    expect(lt.shadowRoot!.querySelectorAll('.sep')[0]!.textContent, '< 原字符（UA 镜像自动朝右）').toBe('<')

    const raquo = mountWith({ items: ITEMS, separator: '»', dir: 'rtl' })
    expect(raquo.shadowRoot!.querySelectorAll('.sep')[0]!.textContent, '» 原字符').toBe('»')
  })

  it('LTR 下方向性文本分隔符保持原样（不互换）', () => {
    const el = mountWith({ items: ITEMS, separator: '›' })
    expect(el.hasAttribute('data-rtl')).toBe(false)
    expect(el.shadowRoot!.querySelectorAll('.sep')[0]!.textContent).toBe('›')
  })

  it('中性分隔符不翻转：RTL 下 / 与 - 原样', () => {
    const slash = mountWith({ items: ITEMS, separator: '/', dir: 'rtl' })
    expect(slash.shadowRoot!.querySelectorAll('.sep')[0]!.textContent).toBe('/')

    const dash = mountWith({ items: ITEMS, separator: '-', dir: 'rtl' })
    expect(dash.shadowRoot!.querySelectorAll('.sep')[0]!.textContent).toBe('-')
  })

  it('方向性图标分隔符标记 data-directional（RTL 镜像由 CSS :host([data-rtl]) 消费），中性图标不标记', () => {
    const chevron = mountWith({ items: ITEMS, separator: 'chevron-right', dir: 'rtl' })
    const sep = chevron.shadowRoot!.querySelector<HTMLElement>('.sep')!
    expect(sep.querySelectorAll('svg').length).toBe(1)
    expect(sep.querySelector('svg')!.hasAttribute('data-directional'), '方向图标带镜像标记').toBe(true)

    const heart = mountWith({ items: ITEMS, separator: 'heart', dir: 'rtl' })
    const heartSep = heart.shadowRoot!.querySelector<HTMLElement>('.sep')!
    expect(heartSep.querySelectorAll('svg').length).toBe(1)
    expect(heartSep.querySelector('svg')!.hasAttribute('data-directional'), '中性图标不带镜像标记').toBe(false)
  })
})

describe('size 别名等价（breadcrumb）', () => {
  it('sm/md/lg 切换相同档位 class', () => {
    const el = new OASBreadcrumb()
    el.setAttribute('items', '[{"label":"首页","href":"/"}]')
    el.setAttribute('size', 'sm')
    document.body.appendChild(el)
    const nav = el.shadowRoot!.querySelector('nav')!
    expect(nav.classList.contains('size-small')).toBe(true)
    el.setAttribute('size', 'lg')
    expect(nav.classList.contains('size-large')).toBe(true)
    expect(nav.classList.contains('size-small')).toBe(false)
    el.setAttribute('size', 'md')
    expect([nav.classList.contains('size-small'), nav.classList.contains('size-large')]).toEqual([false, false])
    el.remove()
  })
})
