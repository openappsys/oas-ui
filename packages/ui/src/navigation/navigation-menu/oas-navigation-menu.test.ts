import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@oas-ui/i18n'
import { OASNavigationMenu } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
// 文件级钩子：覆盖所有 describe（含新增能力测试块）。
// happy-dom 缺陷规避：Document 内部 activeElement symbol 跨测试残留指向已移除
// 子树时，ShadowRoot.activeElement 遍历会崩溃（blur 因 symbol≠getter 结果是 no-op，
// 用 body.focus() 覆盖 symbol 复位）
beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  document.body.focus()
  document.body.innerHTML = ''
})

// 大面板形态：顶级项带 children 打开统一 viewport 面板；面板内多列网格链接卡（icon+标题+描述）+ inline 二级子导航
const ITEMS = JSON.stringify([
  {
    label: '产品',
    value: 'products',
    children: [
      {
        label: '组件',
        value: 'components',
        href: '/components',
        icon: 'star',
        description: '30+ 组件',
      },
      { label: '文档', value: 'docs', href: '/docs', icon: 'user', description: 'API 文档' },
      {
        label: '更多',
        value: 'more',
        children: [
          { label: '博客', value: 'blog', href: '/blog' },
          { label: '社区', value: 'community', href: '/community' },
        ],
      },
    ],
  },
  {
    label: '资源',
    value: 'resources',
    children: [
      { label: '主题', value: 'themes', href: '/themes', icon: 'star' },
      { label: '指南', value: 'guide', href: '/guide' },
    ],
  },
  { label: '定价', value: 'pricing', href: '/pricing' },
])

// 两个带 children 的顶级项 + 一个叶子，用于面板切换 / 延迟 / skip-delay 测试
const SWITCH_ITEMS = JSON.stringify([
  {
    label: '产品',
    value: 'products',
    children: [{ label: '组件', value: 'components', href: '/components' }],
  },
  {
    label: '资源',
    value: 'resources',
    children: [{ label: '博客', value: 'blog', href: '/blog' }],
  },
  { label: '定价', value: 'pricing', href: '/pricing' },
])

function mount(attrs: Record<string, string> = {}): OASNavigationMenu {
  const el = new OASNavigationMenu()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 遗留套件统一 portal="off"：viewport/overflow-panel/backdrop 缺省 portal（on）后开态面板
  // 搬进 body 级宿主，本套件的 shadow 作用域查询（[part="viewport"] 等）会落空——原位路径
  // 供既有断言使用；缺省 on 行为由下方 portal 专测与 navigation-menu-portal.spec.ts（e2e）覆盖。
  if (!attrs.portal) el.setAttribute('portal', 'off')
  if (!attrs.items) el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

function nav(el: OASNavigationMenu): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
}

function bar(el: OASNavigationMenu): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
}

function topItems(el: OASNavigationMenu): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')]
}

function viewport(el: OASNavigationMenu): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
}

function panel(el: OASNavigationMenu): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
}

function grid(el: OASNavigationMenu): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')
}

function panelItems(el: OASNavigationMenu): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
}

function isOpen(el: OASNavigationMenu): boolean {
  return viewport(el).classList.contains('open')
}

function key(el: OASNavigationMenu, k: string): void {
  nav(el).dispatchEvent(new KeyboardEvent('keydown', { key: k }))
}

function panelFocusables(el: OASNavigationMenu): HTMLElement[] {
  return [
    ...panel(el).querySelectorAll<HTMLElement>('[part="card-link"], [part="section-title"], [part="section-links"] a'),
  ]
}

describe('OASNavigationMenu', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // ============ 大面板内容形态 ============

  it('渲染 role=navigation + aria-label；顶级触发器为 button（disclosure 模式，无 menuitem role）', () => {
    const el = mount()
    expect(nav(el).getAttribute('role')).toBe('navigation')
    expect(nav(el).getAttribute('aria-label')).toBe('导航')
    expect(topItems(el).length).toBe(3)
    const labeled = mount({ 'aria-label': '站点导航' })
    expect(nav(labeled).getAttribute('aria-label')).toBe('站点导航')
    expect(topItems(el)[0]!.getAttribute('role')).toBeNull()
    expect(topItems(el)[0]!.tagName).toBe('BUTTON')
  })

  it('带 href 的叶子顶级项渲染为链接，无 children 顶级项无 aria-expanded', () => {
    const el = mount()
    const pricing = topItems(el)[2]!
    expect(pricing.tagName).toBe('A')
    expect(pricing.getAttribute('href')).toBe('/pricing')
    expect(pricing.getAttribute('aria-expanded')).toBeNull()
  })

  it('顶级触发器带下拉箭头 chevron（part=chevron），叶子无', () => {
    const el = mount()
    expect(topItems(el)[0]!.querySelectorAll('[part="chevron"]').length).toBe(1)
    expect(topItems(el)[2]!.querySelector('[part="chevron"]')).toBeNull()
  })

  it('点击顶级触发器打开统一 viewport 面板：面板内含多列网格链接卡（icon + 标题 + description）', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    expect(isOpen(el)).toBe(true)
    const g = grid(el)
    // columns 默认 2 → 网格列数变量
    expect(g!.style.getPropertyValue('--nav-columns')).toBe('2')
    const cards = panelItems(el).filter((li) => li.querySelector('[part="card-link"]'))
    expect(cards.length).toBe(2)
    expect(cards[0]!.textContent).toContain('组件')
    expect(cards[0]!.textContent).toContain('30+ 组件')
    expect(cards[0]!.querySelectorAll('.icon svg').length).toBe(1)
    expect(cards[0]!.querySelectorAll('a[href="/components"]').length).toBe(1)
  })

  it('iconColor：面板链接卡图标固定颜色（svg 外层 stroke + 内置 path 的 currentColor 替换）；缺省 currentColor 不回归', () => {
    const el = mount({
      'delay-duration': '0',
      items: JSON.stringify([
        {
          label: '产品',
          value: 'products',
          children: [
            {
              label: '组件',
              value: 'components',
              href: '/components',
              icon: 'star',
              iconColor: '#f50',
            },
            { label: '文档', value: 'docs', href: '/docs', icon: 'user' },
          ],
        },
      ]),
    })
    topItems(el)[0]!.click()
    const cards = panelItems(el).filter((li) => li.querySelector('[part="card-link"]'))
    const colored = cards[0]!.querySelector('.icon svg')!
    expect(colored.getAttribute('stroke')).toBe('#f50')
    expect(colored.querySelector('path')!.getAttribute('stroke')).toBe('#f50')
    const plain = cards[1]!.querySelector('.icon svg')!
    expect(plain.getAttribute('stroke')).toBe('currentColor')
    expect(plain.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')
  })

  it('columns 属性控制面板网格列数', () => {
    const el = mount({ 'delay-duration': '0', columns: '3' })
    topItems(el)[0]!.click()
    expect(grid(el)!.style.getPropertyValue('--nav-columns')).toBe('3')
  })

  it('面板链接卡点击 → oas-select（detail.value）+ 收起面板', () => {
    const el = mount({ 'delay-duration': '0' })
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    topItems(el)[0]!.click()
    panelItems(el)[0]!.click()
    expect(detail).toEqual({ value: 'components' })
    expect(isOpen(el)).toBe(false)
  })

  it('面板内容统一渲染在 viewport 容器内（所有顶级项共用同一面板）', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    expect(panel(el).closest('[part="viewport"]')).toBe(viewport(el))
    // 切换打开项 → 同一 viewport 内面板内容替换
    topItems(el)[1]!.click()
    expect(isOpen(el)).toBe(true)
    expect(panelItems(el).some((li) => li.textContent!.includes('主题'))).toBe(true)
  })

  // ============ 延迟开合 ============

  it('hover 顶级触发器延迟打开（delay-duration 默认 200ms），未到时间不开', () => {
    vi.useFakeTimers()
    const el = mount()
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(199)
    expect(isOpen(el)).toBe(false)
    vi.advanceTimersByTime(2)
    expect(isOpen(el)).toBe(true)
    vi.useRealTimers()
  })

  it('delay-duration="0"：hover 立即打开', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(isOpen(el)).toBe(true)
  })

  it('delay-duration="0"：关闭宽限独立 ≥150ms（不再复用打开延迟致指针未到面板即关）', () => {
    vi.useFakeTimers()
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    expect(isOpen(el)).toBe(true)
    nav(el).dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    // 若复用 0 打开延迟，此刻已关；宽限期内必须保持打开
    vi.advanceTimersByTime(100)
    expect(isOpen(el)).toBe(true)
    vi.advanceTimersByTime(60)
    expect(isOpen(el)).toBe(false)
    vi.useRealTimers()
  })

  it('delay-duration="0"：关闭宽限期内进入面板取消关闭（hover 保挂可点选）', () => {
    vi.useFakeTimers()
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    nav(el).dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!
    viewport.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(300)
    expect(isOpen(el)).toBe(true)
    // 面板再离开 → 走宽限后正常关闭
    viewport.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    vi.advanceTimersByTime(160)
    expect(isOpen(el)).toBe(false)
    vi.useRealTimers()
  })

  it('鼠标离开导航栏延迟关闭（delay-duration）', () => {
    vi.useFakeTimers()
    const el = mount()
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(200)
    expect(isOpen(el)).toBe(true)
    nav(el).dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    vi.advanceTimersByTime(199)
    expect(isOpen(el)).toBe(true)
    vi.advanceTimersByTime(2)
    expect(isOpen(el)).toBe(false)
    vi.useRealTimers()
  })

  it('skip-delay-duration：关闭后立即 hover 另一项跳过打开延迟', () => {
    vi.useFakeTimers()
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '200', 'skip-delay-duration': '300' })
    // 打开 A → 关闭
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(200)
    nav(el).dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    vi.advanceTimersByTime(200)
    expect(isOpen(el)).toBe(false)
    // 立即 hover B：skip-delay 命中 → 跳过 200ms 延迟直接打开
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(0)
    expect(isOpen(el)).toBe(true)
    vi.useRealTimers()
  })

  it('超过 skip-delay-duration 后恢复延迟打开', () => {
    vi.useFakeTimers()
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '200', 'skip-delay-duration': '100' })
    topItems(el)[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(200)
    nav(el).dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    vi.advanceTimersByTime(200)
    // 超过 100ms 窗口
    vi.advanceTimersByTime(120)
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    vi.advanceTimersByTime(199)
    expect(isOpen(el)).toBe(false)
    vi.advanceTimersByTime(2)
    expect(isOpen(el)).toBe(true)
    vi.useRealTimers()
  })

  // ============ 受控 value + oas-change ============

  it('value 属性受控打开面板（打开项 = value）', () => {
    const el = mount({ value: 'products' })
    expect(isOpen(el)).toBe(true)
    expect(viewport(el).getAttribute('data-value')).toBe('products')
  })

  it('打开/关闭派发 oas-change（detail.value）；受控时交互不改写属性、由宿主更新', () => {
    const el = mount({ 'delay-duration': '0' })
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    topItems(el)[0]!.click()
    expect(detail).toEqual({ value: 'products' })
    // 非受控：点击另一顶级切换打开项并派发 oas-change
    topItems(el)[1]!.click()
    expect(detail).toEqual({ value: 'resources' })
    // 关闭：value 置空
    topItems(el)[1]!.click()
    expect(detail).toEqual({ value: '' })
    expect(isOpen(el)).toBe(false)
  })

  it('受控（value 属性存在）时点击不改内部打开态，仅派发 oas-change', () => {
    const el = mount({ value: 'products', 'delay-duration': '0' })
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    topItems(el)[1]!.click()
    expect(detail).toEqual({ value: 'resources' })
    // 受控：宿主未更新 value 属性 → 打开项仍为 products
    expect(viewport(el).getAttribute('data-value')).toBe('products')
  })

  // ============ 外部点击关闭 + Link active / aria-current ============

  it('外部 pointerdown 关闭面板', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    expect(isOpen(el)).toBe(true)
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(isOpen(el)).toBe(false)
    outside.remove()
  })

  it('item.active → 链接渲染 aria-current="page"（顶级与面板链接）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '首页', value: 'home', href: '/', active: true },
        {
          label: '产品',
          value: 'products',
          children: [{ label: '组件', value: 'components', href: '/components', active: true }],
        },
      ]),
      'delay-duration': '0',
    })
    expect(topItems(el)[0]!.getAttribute('aria-current')).toBe('page')
    topItems(el)[1]!.click()
    const link = panel(el).querySelector<HTMLElement>('a[href="/components"]')!
    expect(link.getAttribute('aria-current')).toBe('page')
  })

  // ============ Viewport / data-motion / Indicator ============

  it('切换打开项设置面板 data-motion 方向（from-start / from-end）', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    expect(panel(el).getAttribute('data-motion')).toBe('from-start')
    topItems(el)[1]!.click() // 向右 → from-end
    expect(panel(el).getAttribute('data-motion')).toBe('from-end')
    topItems(el)[0]!.click() // 向左 → from-start
    expect(panel(el).getAttribute('data-motion')).toBe('from-start')
  })

  it('Indicator 指示条存在，打开时 data-state=open', () => {
    const el = mount({ 'delay-duration': '0' })
    const ind = el.shadowRoot!.querySelector<HTMLElement>('[part="indicator"]')!
    expect(ind.getAttribute('data-state')).toBe('closed')
    topItems(el)[0]!.click()
    expect(ind.getAttribute('data-state')).toBe('open')
  })

  // ============ orientation="vertical" ============

  it('orientation="vertical"：bar 竖排（data-orientation + vertical class），面板右侧展开', () => {
    const el = mount({ orientation: 'vertical' })
    expect(bar(el).getAttribute('data-orientation')).toBe('vertical')
    expect(bar(el).classList.contains('vertical')).toBe(true)
    expect(viewport(el).classList.contains('vertical')).toBe(true)
  })

  // ============ 面板内 inline 二级子导航（常开一项） ============

  it('面板内带 children 的项渲染 inline 二级子导航：标题 + 子链接列表', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const section = el.shadowRoot!.querySelector<HTMLElement>('[part="section"]')!
    expect(section.textContent).toContain('更多')
    const links = [...section.querySelectorAll<HTMLElement>('[part="section-links"] a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/blog', '/community'])
  })

  it('inline 二级子导航常开一项：默认展开第一项，点击切换', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '产品',
          value: 'products',
          children: [
            { label: '组件', value: 'components', href: '/components' },
            {
              label: '文档',
              value: 'docs',
              children: [
                { label: '指南', value: 'guide', href: '/guide' },
                { label: 'API', value: 'api', href: '/api' },
              ],
            },
            {
              label: '资源',
              value: 'resources',
              children: [
                { label: '博客', value: 'blog', href: '/blog' },
                { label: '社区', value: 'community', href: '/community' },
              ],
            },
          ],
        },
      ]),
      'delay-duration': '0',
    })
    topItems(el)[0]!.click()
    const titles = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="section-title"]')]
    expect(titles.length).toBe(2)
    // 默认第一项展开
    expect(titles[0]!.getAttribute('aria-expanded')).toBe('true')
    expect(titles[1]!.getAttribute('aria-expanded')).toBe('false')
    // 点击第二项 → 切换（常开一项）
    titles[1]!.click()
    expect(titles[0]!.getAttribute('aria-expanded')).toBe('false')
    expect(titles[1]!.getAttribute('aria-expanded')).toBe('true')
  })

  // ============ Backdrop / keep-mounted / arrow / max-height ============

  it('backdrop 属性：打开时显示遮罩，点击遮罩关闭', () => {
    const el = mount({ backdrop: '', 'delay-duration': '0' })
    const bd = el.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!
    topItems(el)[0]!.click()
    expect(bd.classList.contains('open')).toBe(true)
    bd.click()
    expect(isOpen(el)).toBe(false)
    expect(bd.classList.contains('open')).toBe(false)
  })

  it('无 backdrop 属性时不显示遮罩', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const bd = el.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!
    expect(bd.classList.contains('open')).toBe(false)
  })

  it('keep-mounted：关闭时面板 DOM 保留（供爬虫索引）；默认关闭清空面板', () => {
    const kept = mount({ 'keep-mounted': '', 'delay-duration': '0' })
    topItems(kept)[0]!.click()
    expect(panelItems(kept).length, '产品面板渲染 2 张链接卡').toBe(2)
    topItems(kept)[0]!.click()
    expect(isOpen(kept)).toBe(false)
    expect(panel(kept).textContent).toContain('组件') // DOM 保留

    const cleared = mount({ 'delay-duration': '0' })
    topItems(cleared)[0]!.click()
    topItems(cleared)[0]!.click()
    expect(isOpen(cleared)).toBe(false)
    expect(panel(cleared).textContent).toBe('') // 默认清空
  })

  it('弹出层箭头 arrow：默认存在；arrow="false" 隐藏', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    expect(el.shadowRoot!.querySelectorAll('[part="arrow"]').length).toBe(1)
    const hidden = mount({ arrow: 'false', 'delay-duration': '0' })
    topItems(hidden)[0]!.click()
    const ar = hidden.shadowRoot!.querySelector<HTMLElement>('[part="arrow"]')!
    expect(ar.hasAttribute('hidden')).toBe(true)
  })

  it('超大面板滚动：面板 max-height 由 CSS 变量兜底（宿主可覆盖）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('max-height: var(--oas-nav-panel-max-height')
    expect(css).toContain('overflow')
  })

  it('粗指针触控基线：样式表含 pointer:coarse 的 44px 目标规则（top-item/链接卡/子链接/二级触发器）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('min-height: var(--oas-control-height-xl)')
  })

  it('prefers-reduced-motion：方向位移与二级面板滑入动画停用（媒体查询块内 animation: none）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    // 媒体查询块内：面板方向动画（from-start/from-end，含 RTL 镜像）与二级面板滑入全置 none
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion'))
    expect(reduced).toContain('animation: none')
    expect(reduced).toContain(".panel[data-motion='from-start']")
    expect(reduced).toContain(".panel[data-motion='from-end']")
    expect(reduced).toContain('.sub-panel.open')
    // RTL 镜像规则特异性更高（+:host([data-rtl])），reduced-motion 分支须同特异性才能压住
    expect(reduced).toContain(":host([data-rtl]) .panel[data-motion='from-start']")
    expect(reduced).toContain(':host([data-rtl]) .sub-panel.open')
  })

  // ============ 键盘导航 ============

  it('ArrowDown 打开面板并聚焦第一面板项', () => {
    const el = mount()
    key(el, 'ArrowDown')
    expect(isOpen(el)).toBe(true)
    expect(el.shadowRoot!.activeElement).toBe(panelFocusables(el)[0])
  })

  it('面板内 ArrowDown 移动、Enter 选中并收起 + oas-select', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    key(el, 'ArrowDown') // 打开 产品，聚焦 组件
    key(el, 'ArrowDown') // 文档
    key(el, 'Enter')
    expect(detail).toEqual({ value: 'docs' })
    expect(isOpen(el)).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(topItems(el)[0])
  })

  it('顶级 ArrowLeft/ArrowRight 移动高亮', () => {
    const el = mount()
    key(el, 'ArrowRight')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowLeft')
    expect(topItems(el)[0]!.classList.contains('active')).toBe(true)
  })

  it('Escape 关闭面板并聚焦顶级项', () => {
    const el = mount()
    key(el, 'ArrowDown')
    key(el, 'Escape')
    expect(isOpen(el)).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(topItems(el)[0])
  })

  it('面板内 ArrowRight 展开 inline 二级子导航并聚焦其第一个链接', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 产品
    key(el, 'ArrowDown') // 文档
    key(el, 'ArrowDown') // 更多（section-title）
    key(el, 'ArrowRight')
    const links = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="section-links"] a')]
    expect(el.shadowRoot!.activeElement).toBe(links[0])
    key(el, 'ArrowLeft') // 返回 section-title
    const title = el.shadowRoot!.querySelector<HTMLElement>('[part="section-title"]')!
    expect(el.shadowRoot!.activeElement).toBe(title)
  })

  it('键盘导航跳过 disabled 面板项', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '产品',
          value: 'products',
          children: [
            { label: '只读', value: 'ro', disabled: true },
            { label: '组件', value: 'components', href: '/components' },
          ],
        },
      ]),
    })
    key(el, 'ArrowDown') // 打开，跳过 disabled 聚焦 组件
    expect(el.shadowRoot!.activeElement!.textContent).toContain('组件')
  })

  it('disabled 顶级触发器不可展开', () => {
    const el = mount({
      items: JSON.stringify([{ label: '禁用', value: 'x', disabled: true, children: [{ label: '子', value: 'sub' }] }]),
      'delay-duration': '0',
    })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    topItems(el)[0]!.click()
    expect(isOpen(el)).toBe(false)
    expect(fired).toBe(0)
  })

  it('焦点陷阱：面板打开时 Tab 在面板项间循环', () => {
    const el = mount()
    key(el, 'ArrowDown')
    const items = panelFocusables(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(el.shadowRoot!.activeElement).toBe(items[1])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }))
    expect(el.shadowRoot!.activeElement).toBe(items[0])
  })

  // ============ 数据 ============

  it('items 数据变化增量重渲染', () => {
    const el = mount()
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', href: '/' }]))
    expect(topItems(el).length).toBe(1)
    expect(topItems(el)[0]!.textContent).toBe('首页')
  })
})

// ============ 箭头跟随触发器（--arrow-x / --arrow-y） ============

describe('箭头跟随触发器', () => {
  // 箭头挂 nav 直下（viewport 外），坐标系 = 触发器相对 nav 的 offset（nav 打开期间静止，
  // 不随面板 width/height 过渡漂移；垂直/翻转形态无需 rect 投影追算）
  it('打开后按触发器中心相对 nav 的 offset 写 --arrow-x（水平）', async () => {
    const el = mount({ 'delay-duration': '0' })
    const trigger = topItems(el)[0]!
    Object.defineProperty(trigger, 'offsetLeft', { value: 120, configurable: true })
    Object.defineProperty(trigger, 'offsetWidth', { value: 80, configurable: true })
    trigger.click()
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    const ar = el.shadowRoot!.querySelector<HTMLElement>('[part="arrow"]')!
    expect(ar.style.getPropertyValue('--arrow-x')).toBe('154px') // 120 + 40 - 6
  })

  it('切换触发器后箭头位置更新（跟随新打开项）', async () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    const first = topItems(el)[0]!
    const second = topItems(el)[1]!
    Object.defineProperty(first, 'offsetLeft', { value: 0, configurable: true })
    Object.defineProperty(first, 'offsetWidth', { value: 80, configurable: true })
    Object.defineProperty(second, 'offsetLeft', { value: 200, configurable: true })
    Object.defineProperty(second, 'offsetWidth', { value: 80, configurable: true })
    first.click()
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    const ar = el.shadowRoot!.querySelector<HTMLElement>('[part="arrow"]')!
    expect(ar.style.getPropertyValue('--arrow-x')).toBe('34px') // 0 + 40 - 6
    second.click()
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    expect(ar.style.getPropertyValue('--arrow-x')).toBe('234px') // 200 + 40 - 6
  })

  it('竖排写 --arrow-y + vertical 形态类（贴面板左边线指向触发器）', async () => {
    const el = mount({ orientation: 'vertical', 'delay-duration': '0' })
    const trigger = topItems(el)[0]!
    Object.defineProperty(trigger, 'offsetTop', { value: 30, configurable: true })
    Object.defineProperty(trigger, 'offsetHeight', { value: 40, configurable: true })
    trigger.click()
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    const ar = el.shadowRoot!.querySelector<HTMLElement>('[part="arrow"]')!
    expect(ar.style.getPropertyValue('--arrow-y')).toBe('44px') // 30 + 20 - 6
    expect(ar.classList.contains('vertical')).toBe(true)
  })
})
// ============ 碰撞/翻转（窄视口右缘 / 下缘） ============

describe('碰撞翻转', () => {
  it('面板宽于剩余视口：右缘溢出 flip-right（right 对齐）', () => {
    const el = mount({ 'delay-duration': '0' })
    const p = panel(el)
    Object.defineProperty(p, 'scrollWidth', { value: 400, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 300, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    topItems(el)[0]!.click()
    expect(viewport(el).classList.contains('flip-right')).toBe(true)
  })

  it('面板底部超出视口下缘：flip-up 向上弹', () => {
    const el = mount({ 'delay-duration': '0' })
    const p = panel(el)
    Object.defineProperty(p, 'scrollHeight', { value: 200, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(viewport(el), 'getBoundingClientRect', {
      value: () => ({
        top: 400,
        bottom: 400,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON() {},
      }),
      configurable: true,
    })
    topItems(el)[0]!.click()
    expect(viewport(el).classList.contains('flip-up')).toBe(true)
  })

  it('空间充足时不翻转', () => {
    const el = mount({ 'delay-duration': '0' })
    Object.defineProperty(window, 'innerWidth', { value: 2000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 2000, configurable: true })
    topItems(el)[0]!.click()
    expect(viewport(el).classList.contains('flip-right')).toBe(false)
    expect(viewport(el).classList.contains('flip-up')).toBe(false)
  })
})

// ============ 面板位置跟随激活触发器 ============
// 曾现缺陷：统一 viewport 固定 `inset-inline-start: 0`（贴 nav 起点），hover 靠右的顶级项时
// 面板仍停在最左项下方（内容已切换、位置没跟随）——激活项与面板位置脱节。
describe('面板位置跟随激活触发器', () => {
  it('横向：打开/切换顶级项时 --vp-x 跟随触发器偏移（不再固定贴 nav 起点）', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    const [first, second] = topItems(el)
    Object.defineProperty(first!, 'offsetLeft', { value: 0, configurable: true })
    Object.defineProperty(first!, 'offsetWidth', { value: 80, configurable: true })
    Object.defineProperty(second!, 'offsetLeft', { value: 200, configurable: true })
    Object.defineProperty(second!, 'offsetWidth', { value: 80, configurable: true })
    first!.click()
    expect(viewport(el).style.getPropertyValue('--vp-x')).toBe('0px')
    second!.click()
    expect(viewport(el).style.getPropertyValue('--vp-x')).toBe('200px')
  })

  it('横向：回折时 --vp-x-end 为触发器书写终点侧偏移（右对齐触发器）', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    const panelEl = panel(el)
    const second = topItems(el)[1]!
    Object.defineProperty(second, 'offsetLeft', { value: 200, configurable: true })
    Object.defineProperty(second, 'offsetWidth', { value: 80, configurable: true })
    Object.defineProperty(bar, 'offsetLeft', { value: 0, configurable: true })
    Object.defineProperty(nav, 'offsetWidth', { value: 400, configurable: true })
    Object.defineProperty(panelEl, 'scrollWidth', { value: 300, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 500, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    second.click()
    // nav 宽 400 −（200+80）= 120
    expect(viewport(el).style.getPropertyValue('--vp-x-end')).toBe('120px')
  })

  it('竖排：--vp-y 跟随触发器顶边偏移（面板顶对齐激活项）', () => {
    const el = mount({ items: SWITCH_ITEMS, orientation: 'vertical', 'delay-duration': '0' })
    const first = topItems(el)[0]!
    Object.defineProperty(first, 'offsetTop', { value: 120, configurable: true })
    first.click()
    expect(viewport(el).style.getPropertyValue('--vp-y')).toBe('120px')
  })

  it('关闭后移除翻转类（位置偏移无需清空，下次打开重写）', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    topItems(el)[0]!.click()
    expect(viewport(el).classList.contains('open')).toBe(true)
    ;(el as unknown as { close(): void }).close()
    expect(viewport(el).classList.contains('flip-right')).toBe(false)
    expect(viewport(el).classList.contains('flip-up')).toBe(false)
  })
})

// ============ 回折边界以视口为准（导航栏盒宽不是裁切容器） ============
// 曾现缺陷：回折判定把「导航栏右缘」当硬边界（boundRight = min(视口, 导航栏右缘)）。
// 导航栏是 shrink-to-fit（inline-block）时栏宽只够装触发器，面板 min-width 200 几乎必然
// 越过栏右缘——于是每个顶级项的面板都被判「回折」，全部右对齐贴触发器右缘（用户实测报障）。
// 正确语义：面板默认左缘跟随激活触发器，只有「跟随后的面板」会越出视口时才回折。
describe('回折边界以视口为准', () => {
  it('窄导航（shrink-to-fit）触发器靠左：面板越出导航栏但不越视口 → 不回折（走 --vp-x 跟随）', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    const barEl = bar(el)
    const navEl = nav(el)
    const panelEl = panel(el)
    const first = topItems(el)[0]!
    Object.defineProperty(barEl, 'getBoundingClientRect', {
      value: () => ({ left: 300, right: 400, top: 0 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(navEl, 'getBoundingClientRect', {
      value: () => ({ left: 300, right: 400 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(first, 'offsetLeft', { value: 4, configurable: true })
    Object.defineProperty(first, 'offsetWidth', { value: 70, configurable: true })
    Object.defineProperty(panelEl, 'scrollWidth', { value: 202, configurable: true })
    Object.defineProperty(panelEl, 'scrollHeight', { value: 82, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    first.click()
    const vp = viewport(el)
    // 面板左缘跟随触发器（navLeft 300 + localLeft 4 = 304），右缘 304+202 = 506：
    // 越出导航栏右缘（400），但远未越出视口右缘（1280−8）→ 必须保持跟随，不右对齐
    expect(vp.style.getPropertyValue('--vp-x')).toBe('4px')
    expect(vp.classList.contains('flip-right'), '面板未越出视口时不应回折（导航栏盒宽非回折边界）').toBe(false)
  })

  it('触发器靠近视口右缘、面板会越出视口 → 回折（走 --vp-x-end 右对齐触发器）', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    const barEl = bar(el)
    const navEl = nav(el)
    const panelEl = panel(el)
    const first = topItems(el)[0]!
    Object.defineProperty(barEl, 'getBoundingClientRect', {
      value: () => ({ left: 8, right: 608, top: 0 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(navEl, 'getBoundingClientRect', {
      value: () => ({ left: 8, right: 608 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(navEl, 'offsetWidth', { value: 600, configurable: true })
    Object.defineProperty(first, 'offsetLeft', { value: 500, configurable: true })
    Object.defineProperty(first, 'offsetWidth', { value: 70, configurable: true })
    Object.defineProperty(panelEl, 'scrollWidth', { value: 202, configurable: true })
    Object.defineProperty(panelEl, 'scrollHeight', { value: 82, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 640, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    first.click()
    const vp = viewport(el)
    // 跟随后面板右缘 8+500+202 = 710 > 视口右缘 640−8 → 回折，右缘贴触发器右缘
    expect(vp.classList.contains('flip-right'), '面板会越出视口右缘时必须回折').toBe(true)
    // 回折后走 --vp-x-end（nav 宽 600 − 触发器右缘偏移 570 = 30）
    expect(vp.style.getPropertyValue('--vp-x-end')).toBe('30px')
  })

  it('RTL 镜像：面板越出导航栏左缘但不越视口左缘 → 不回折', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0', dir: 'rtl' })
    const barEl = bar(el)
    const navEl = nav(el)
    const panelEl = panel(el)
    const first = topItems(el)[0]!
    // RTL 书写起点在右：导航栏整体靠视口右侧（900..1000）
    Object.defineProperty(barEl, 'getBoundingClientRect', {
      value: () => ({ left: 900, right: 1000, top: 0 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(navEl, 'getBoundingClientRect', {
      value: () => ({ left: 900, right: 1000 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(navEl, 'offsetWidth', { value: 100, configurable: true })
    Object.defineProperty(first, 'offsetLeft', { value: 4, configurable: true })
    Object.defineProperty(first, 'offsetWidth', { value: 70, configurable: true })
    Object.defineProperty(panelEl, 'scrollWidth', { value: 202, configurable: true })
    Object.defineProperty(panelEl, 'scrollHeight', { value: 82, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    first.click()
    const vp = viewport(el)
    // 缺省右缘贴触发器右缘（900+74 = 974）、左缘 772：越出导航栏左缘（900），
    // 但远未越出视口左缘（8）→ 不回折（回折在 RTL 下镜像为左对齐贴触发器左缘）
    expect(vp.classList.contains('flip-right'), 'RTL 下面板未越出视口左缘不应回折').toBe(false)
  })
})

// ============ loop 循环开关 ============

describe('loop 循环开关', () => {
  it('缺省循环：首项 ArrowLeft 回绕到末项', () => {
    const el = mount({ items: SWITCH_ITEMS })
    key(el, 'ArrowLeft')
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
  })

  it('loop="false"：边界停止不循环', () => {
    const el = mount({ items: SWITCH_ITEMS, loop: 'false' })
    key(el, 'ArrowLeft') // 首项不回绕
    expect(topItems(el)[0]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight') // 末项停止
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
  })

  it('loop 列入 observedAttributes', () => {
    expect(OASNavigationMenu.observedAttributes).toContain('loop')
  })
})

// ============ Sub 二级级联（面板内覆盖式二级面板） ============

const SUB_ITEMS = JSON.stringify([
  {
    label: '产品',
    value: 'products',
    children: [
      { label: '组件', value: 'components', href: '/components' },
      {
        label: '学习中心',
        value: 'learn',
        sub: [
          { label: '文档', value: 'docs', href: '/docs' },
          { label: '教程', value: 'tutorial', href: '/tutorial' },
          { label: '社区', value: 'community', href: '/community', disabled: true },
        ],
      },
    ],
  },
])

describe('Sub 二级级联', () => {
  it('面板内带 sub 字段的项渲染二级触发器（非 section/card）', () => {
    const el = mount({ items: SUB_ITEMS, 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!
    expect(trig.textContent).toContain('学习中心')
    expect(trig.getAttribute('aria-expanded')).toBe('false')
  })

  it('点击二级触发器打开覆盖式二级面板：内容为 sub 链接列表，焦点移入首项', () => {
    const el = mount({ items: SUB_ITEMS, 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!
    trig.click()
    const sp = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-panel"]')!
    expect(sp.hidden).toBe(false)
    expect(trig.getAttribute('aria-expanded')).toBe('true')
    const links = sp.querySelectorAll<HTMLElement>('[part="sub-link"]')
    expect(links.length).toBe(3)
    expect(links[0]!.getAttribute('href')).toBe('/docs')
    expect(links[1]!.getAttribute('href')).toBe('/tutorial')
    expect(links[2]!.getAttribute('aria-disabled')).toBe('true')
    // 焦点进入二级面板首项
    expect(el.shadowRoot!.activeElement).toBe(links[0])
  })

  it('二级面板内点选链接 → oas-select 并整体关闭；Esc 逐层回退', () => {
    const el = mount({ items: SUB_ITEMS, 'delay-duration': '0' })
    const details: unknown[] = []
    el.addEventListener('oas-select', (e) => details.push((e as CustomEvent).detail))
    topItems(el)[0]!.click()
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!
    trig.click()
    const sp = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-panel"]')!
    // Esc：逐层回退 → 二级面板关闭、主面板仍开、焦点回触发器
    nav(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(sp.hidden).toBe(true)
    expect(isOpen(el)).toBe(true)
    expect(el.shadowRoot!.activeElement).toBe(trig)
    // 主面板 Esc：整体关闭
    nav(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(isOpen(el)).toBe(false)
    // 再开一次走点选
    topItems(el)[0]!.click()
    el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!.click()
    sp.querySelector<HTMLElement>('[part="sub-link"]')!.click()
    expect(details.at(-1)).toEqual({ value: 'docs' })
    expect(isOpen(el)).toBe(false)
  })

  it('二级面板内键盘上下移动、跳过 disabled；ArrowLeft 返回主面板', () => {
    const el = mount({ items: SUB_ITEMS, 'delay-duration': '0' })
    topItems(el)[0]!.click()
    el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!.click()
    const links = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="sub-link"]')]
    nav(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })) // 跳过 disabled 教程 → 社区后回绕到 文档
    expect(el.shadowRoot!.activeElement).toBe(links[1])
    nav(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!
    expect(el.shadowRoot!.activeElement).toBe(trig)
  })

  it('切换顶级触发器时二级面板复位', () => {
    const el = mount({ items: SWITCH_ITEMS, 'delay-duration': '0' })
    topItems(el)[0]!.click()
    topItems(el)[1]!.click()
    const sp = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-panel"]')!
    expect(sp.hidden).toBe(true)
  })
})

// ============ panel-footer 营销位插槽 ============

describe('panel-footer 插槽', () => {
  it('无内容时容器隐藏；有内容时面板底部渲染', () => {
    const el = mount({ 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="panel-footer"]')!
    expect(footer.hidden).toBe(true)

    const withFooter = mount({ 'delay-duration': '0' })
    const cta = document.createElement('a')
    cta.slot = 'panel-footer'
    cta.href = '/start'
    cta.textContent = '立即开始'
    withFooter.appendChild(cta)
    withFooter.setAttribute('items', withFooter.getAttribute('items')!) // 触发 update 重算
    topItems(withFooter)[0]!.click()
    const footer2 = withFooter.shadowRoot!.querySelector<HTMLElement>('[part="panel-footer"]')!
    expect(footer2.hidden).toBe(false)
    expect(footer2.querySelectorAll('slot').length).toBe(1)
    // 插槽投影的营销内容在 light DOM（shadow 容器只负责承接 slot）
    expect(withFooter.querySelector('[slot="panel-footer"]')!.textContent).toContain('立即开始')
  })
})

// ===== 子元素声明式通道（oas-navigation-menu-item / oas-navigation-menu-group） =====

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析） */
function mountChildren(html: string, attrs: Record<string, string> = {}): OASNavigationMenu {
  const el = document.createElement('oas-navigation-menu') as OASNavigationMenu
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 同 mount：遗留套件统一 portal="off" 走原位路径（缺省 on 行为由 portal 专测覆盖）
  if (!attrs.portal) el.setAttribute('portal', 'off')
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('子元素声明式通道', () => {
  it('基础：oas-navigation-menu-item 解析渲染顶级触发器与多列链接卡（icon+标题+描述）', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-item value="components" href="/components" icon="star" description="30+ 组件">组件</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="docs" href="/docs" icon="book" description="API 文档">文档</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="pricing" href="/pricing">定价</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    // 顶级触发器：label 取默认插槽文本，带 children 的为 button，叶子带 href 为链接
    expect(topItems(el).length).toBe(2)
    expect(topItems(el)[0]!.textContent).toBe('产品')
    expect(topItems(el)[0]!.getAttribute('aria-label')).toBe('产品')
    expect(topItems(el)[0]!.tagName).toBe('BUTTON')
    expect(topItems(el)[1]!.tagName).toBe('A')
    expect(topItems(el)[1]!.getAttribute('href')).toBe('/pricing')
    // 打开面板：多列网格链接卡（icon + 标题 + description）
    topItems(el)[0]!.click()
    expect(isOpen(el)).toBe(true)
    const cards = panelItems(el).filter((li) => li.querySelector('[part="card-link"]'))
    expect(cards.length).toBe(2)
    expect(cards[0]!.textContent).toContain('组件')
    expect(cards[0]!.textContent).toContain('30+ 组件')
    expect(cards[0]!.querySelectorAll('.icon svg').length).toBe(1)
    expect(cards[0]!.querySelectorAll('a[href="/components"]').length).toBe(1)
  })

  it('icon-color 属性映射：子元素声明式通道面板链接卡图标固定颜色，缺省 currentColor 不回归', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-item value="components" href="/components" icon="star" icon-color="#f50">组件</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="docs" href="/docs" icon="user">文档</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    topItems(el)[0]!.click()
    const cards = panelItems(el).filter((li) => li.querySelector('[part="card-link"]'))
    const colored = cards[0]!.querySelector('.icon svg')!
    expect(colored.getAttribute('stroke')).toBe('#f50')
    expect(colored.querySelector('path')!.getAttribute('stroke')).toBe('#f50')
    const plain = cards[1]!.querySelector('.icon svg')!
    expect(plain.getAttribute('stroke')).toBe('currentColor')
    expect(plain.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    const el = document.createElement('oas-navigation-menu') as OASNavigationMenu
    el.setAttribute('items', JSON.stringify([{ label: '数据项', value: 'data', href: '/data' }]))
    el.innerHTML = `<oas-navigation-menu-item value="home" href="/">首页</oas-navigation-menu-item>`
    document.body.appendChild(el)
    const items = topItems(el)
    expect(items.length).toBe(1)
    expect(items[0]!.textContent).toBe('数据项')
    expect(items[0]!.getAttribute('href')).toBe('/data')
  })

  it('无 sub 属性的嵌套子项递归为 children（面板内 inline 二级子导航）', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-item value="more">更多` +
        `<oas-navigation-menu-item value="blog" href="/blog">博客</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="community" href="/community">社区</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    topItems(el)[0]!.click()
    const section = el.shadowRoot!.querySelector<HTMLElement>('[part="section"]')!
    expect(section.textContent).toContain('更多')
    const links = [...section.querySelectorAll<HTMLElement>('[part="section-links"] a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/blog', '/community'])
  })

  it('带 sub 属性的项：子项解析为 sub（面板内覆盖式二级导航）', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-item value="components" href="/components">组件</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="learn" sub>学习中心` +
        `<oas-navigation-menu-item value="docs" href="/docs">文档</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="tutorial" href="/tutorial">教程</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    topItems(el)[0]!.click()
    const trig = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-trigger"]')!
    expect(trig.textContent).toContain('学习中心')
    trig.click()
    const sp = el.shadowRoot!.querySelector<HTMLElement>('[part="sub-panel"]')!
    expect(sp.hidden).toBe(false)
    const links = [...sp.querySelectorAll<HTMLElement>('[part="sub-link"]')]
    expect(links.length).toBe(2)
    expect(links[0]!.getAttribute('href')).toBe('/docs')
    expect(links[1]!.getAttribute('href')).toBe('/tutorial')
  })

  it('oas-navigation-menu-group 分组载体：组内子项平铺渲染进网格', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-group>` +
        `<oas-navigation-menu-item value="components" href="/components" icon="star" description="30+ 组件">组件</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="docs" href="/docs" icon="book" description="API 文档">文档</oas-navigation-menu-item>` +
        `</oas-navigation-menu-group>` +
        `</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    topItems(el)[0]!.click()
    const cards = panelItems(el).filter((li) => li.querySelector('[part="card-link"]'))
    expect(cards.length).toBe(2)
    expect(cards[0]!.querySelectorAll('a[href="/components"]').length).toBe(1)
    expect(cards[1]!.querySelectorAll('a[href="/docs"]').length).toBe(1)
  })

  it('子元素变化（MutationObserver）动态重渲染：增删与属性更新', async () => {
    const el = mountChildren(`<oas-navigation-menu-item value="home" href="/">首页</oas-navigation-menu-item>`)
    expect(topItems(el).length).toBe(1)
    const item = document.createElement('oas-navigation-menu-item')
    item.setAttribute('value', 'about')
    item.setAttribute('href', '/about')
    item.textContent = '关于'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(topItems(el).length).toBe(2)
    expect(topItems(el)[1]!.textContent).toBe('关于')
    // 属性变化 → 重渲染
    item.setAttribute('href', '/changed')
    await new Promise((r) => setTimeout(r, 0))
    expect(topItems(el)[1]!.getAttribute('href')).toBe('/changed')
    // 移除 → 回到 1
    el.querySelector('oas-navigation-menu-item')!.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(topItems(el).length).toBe(1)
  })

  it('Link active/aria-current 在子元素通道下行为不变（顶级与面板链接）', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="home" href="/" active>首页</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-item value="components" href="/components" active>组件</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    expect(topItems(el)[0]!.getAttribute('aria-current')).toBe('page')
    topItems(el)[1]!.click()
    const link = panel(el).querySelector<HTMLElement>('a[href="/components"]')!
    expect(link.getAttribute('aria-current')).toBe('page')
  })

  it('target/disabled 等标量字段映射 + 面板链接卡选择事件', () => {
    const el = mountChildren(
      `<oas-navigation-menu-item value="home" href="/" target="_blank">首页</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="products">产品` +
        `<oas-navigation-menu-item value="components" href="/components">组件</oas-navigation-menu-item>` +
        `</oas-navigation-menu-item>` +
        `<oas-navigation-menu-item value="ro" disabled>只读</oas-navigation-menu-item>`,
      { 'delay-duration': '0' },
    )
    expect(topItems(el)[0]!.tagName).toBe('A')
    expect(topItems(el)[0]!.getAttribute('target')).toBe('_blank')
    expect(topItems(el)[2]!.getAttribute('aria-disabled')).toBe('true')
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    topItems(el)[1]!.click()
    panelItems(el)[0]!.click()
    expect(detail).toEqual({ value: 'components' })
    expect(isOpen(el)).toBe(false)
  })
})

// ===== 顶级溢出收纳（窄屏「···」弹层）与窄屏面板宽度兜底 =====

describe('OASNavigationMenu 顶级溢出收纳（移动端窄屏）', () => {
  function moreBtn(el: OASNavigationMenu): HTMLButtonElement {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('[part="top-more"]')!
  }

  function overflowPanel(el: OASNavigationMenu): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-panel"]')!
  }

  /** 布局 mock：容器 130px、内容 192px 真实溢出，每项 60px、「···」24px（参照 toolbar 溢出测试手法） */
  function mockNarrowLayout(el: OASNavigationMenu): void {
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    Object.defineProperty(bar, 'clientWidth', { value: 130, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 192, configurable: true })
    for (const t of topItems(el)) Object.defineProperty(t, 'offsetWidth', { value: 60, configurable: true })
    Object.defineProperty(moreBtn(el), 'offsetWidth', { value: 24, configurable: true })
  }

  it('溢出时尾部顶级项收进「···」弹层：data-collapsed + more 可见 + 弹层镜像项', () => {
    const el = mount()
    mockNarrowLayout(el)
    el.syncOverflowCollapse()
    const tops = topItems(el)
    expect(tops[0]!.hasAttribute('data-collapsed')).toBe(false)
    expect(tops[1]!.hasAttribute('data-collapsed')).toBe(true)
    expect(tops[2]!.hasAttribute('data-collapsed')).toBe(true)
    expect(moreBtn(el).hidden).toBe(false)
    // 收纳项 tabindex 置 -1（不可聚焦，键盘不会落进隐藏项）
    expect(tops[1]!.getAttribute('tabindex')).toBe('-1')
    expect(tops[2]!.getAttribute('tabindex')).toBe('-1')
    // 打开弹层：镜像项 = 被收顶级项（资源 带 children 渲染为 button，定价 为链接）
    moreBtn(el).click()
    expect(overflowPanel(el).hidden).toBe(false)
    const items = overflowPanel(el).querySelectorAll<HTMLElement>('[part="overflow-item"]')
    expect(items.length).toBe(2)
    expect(items[0]!.textContent).toContain('资源')
    expect(items[0]!.tagName).toBe('BUTTON')
    expect(items[1]!.textContent).toContain('定价')
    expect(items[1]!.tagName).toBe('A')
    expect(moreBtn(el).getAttribute('aria-expanded')).toBe('true')
  })

  it('弹层 children 项点击打开其大面板（收纳态下指示条不误定位到隐藏触发器）', () => {
    const el = mount()
    mockNarrowLayout(el)
    el.syncOverflowCollapse()
    moreBtn(el).click()
    const items = overflowPanel(el).querySelectorAll<HTMLElement>('[part="overflow-item"]')
    // 资源（有 children）→ 打开大面板（viewport 展开其 children 网格），弹层关闭
    ;(items[0] as HTMLElement).click()
    expect(isOpen(el)).toBe(true)
    expect(overflowPanel(el).hidden).toBe(true)
    expect(grid(el)!.textContent).toContain('主题')
    // 被收纳的隐藏触发器不驱动指示条（指示条复位关闭，而非定位到 offset 0）
    const indicator = el.shadowRoot!.querySelector<HTMLElement>('[part="indicator"]')!
    expect(indicator.getAttribute('data-state')).toBe('closed')
  })

  it('叶子顶级项收进弹层后点击派发 oas-select（value 正确透传）', () => {
    const el = mount()
    mockNarrowLayout(el)
    el.syncOverflowCollapse()
    moreBtn(el).click()
    const leaf = [...overflowPanel(el).querySelectorAll<HTMLElement>('[part="overflow-item"]')].find(
      (i) => i.tagName === 'A',
    )!
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    leaf.click()
    expect(detail).toEqual({ value: 'pricing' })
    expect(overflowPanel(el).hidden).toBe(true)
  })

  it('再点一次「···」/Esc 收起弹层', () => {
    const el = mount()
    mockNarrowLayout(el)
    el.syncOverflowCollapse()
    moreBtn(el).click()
    expect(overflowPanel(el).hidden).toBe(false)
    moreBtn(el).click()
    expect(overflowPanel(el).hidden).toBe(true)
    moreBtn(el).click()
    overflowPanel(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(overflowPanel(el).hidden).toBe(true)
  })

  it('无溢出（scrollWidth ≤ clientWidth）时「···」隐藏、无收纳', () => {
    const el = mount()
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    Object.defineProperty(bar, 'clientWidth', { value: 500, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 180, configurable: true })
    el.syncOverflowCollapse()
    expect(moreBtn(el).hidden).toBe(true)
    expect(topItems(el).every((t) => !t.hasAttribute('data-collapsed'))).toBe(true)
  })

  it('未布局（clientWidth=0，SSR/水合前）不误收纳', () => {
    const el = mount()
    // happy-dom 无布局：clientWidth/scrollWidth 恒 0
    el.syncOverflowCollapse()
    expect(moreBtn(el).hidden).toBe(true)
    expect(topItems(el).every((t) => !t.hasAttribute('data-collapsed'))).toBe(true)
  })

  it('vertical 竖排不收纳（列排无横向溢出概念）', () => {
    const el = mount({ orientation: 'vertical' })
    mockNarrowLayout(el)
    el.syncOverflowCollapse()
    expect(moreBtn(el).hidden).toBe(true)
    expect(topItems(el).every((t) => !t.hasAttribute('data-collapsed'))).toBe(true)
  })

  it('键盘导航跳过被收纳项：ArrowRight 从末个可见项回绕到首个可见项', () => {
    const el = mount()
    mockNarrowLayout(el)
    el.syncOverflowCollapse()
    const tops = topItems(el)
    // 聚焦首个可见项（产品），ArrowRight 应收绕回自身（只剩它可见）
    tops[0]!.focus()
    key(el, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(tops[0]!)
    // 被收纳项 roving tabindex 已置 -1
    expect(tops[1]!.getAttribute('tabindex')).toBe('-1')
  })

  it('ResizeObserver 驱动：宽度变化后重算收纳（断开连接清理观察器）', () => {
    let lastRO: { cb: () => void; observed: Element[] } | null = null
    class FakeRO {
      cb: () => void
      observed: Element[] = []
      constructor(cb: () => void) {
        this.cb = cb
        lastRO = this
      }
      observe(el: Element) {
        this.observed.push(el)
      }
      disconnect() {}
      unobserve() {}
    }
    vi.stubGlobal('ResizeObserver', FakeRO as unknown as typeof ResizeObserver)
    const el = mount()
    expect(lastRO!.observed).toContain(el)
    mockNarrowLayout(el)
    lastRO!.cb()
    expect(topItems(el)[2]!.hasAttribute('data-collapsed')).toBe(true)
    const spy = vi.spyOn(FakeRO.prototype, 'disconnect')
    el.remove()
    expect(spy).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('窄屏面板宽度兜底：viewport 与大面板 max-width 走 100vw，不越出视口', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const viewportRule = css.split('.viewport {')[1]!.split('}')[0]!
    expect(viewportRule).toContain('max-width')
    expect(viewportRule).toContain('100vw')
  })

  it('窄屏翻转守卫：bar 比面板窄时 flip-right 不得把面板顶出视口左缘（保持左对齐）', () => {
    const el = mount()
    const root = el.shadowRoot!
    const bar = root.querySelector<HTMLElement>('[part="bar"]')!
    const nav = root.querySelector<HTMLElement>('[part="nav"]')!
    const panel = root.querySelector<HTMLElement>('[part="panel"]')!
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 667, configurable: true })
    // 窄 bar（150px）在视口左侧（left 8），面板内容宽 202（min-width 200 档）
    Object.defineProperty(bar, 'getBoundingClientRect', {
      value: () => ({ left: 8, right: 158, top: 0 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(nav, 'getBoundingClientRect', {
      value: () => ({ right: 158 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(panel, 'scrollWidth', { value: 202, configurable: true })
    Object.defineProperty(panel, 'scrollHeight', { value: 82, configurable: true })
    topItems(el)[0]!.click() // 产品（children）→ 打开大面板
    // 容器右缘溢出（210 > 158-8），但 flip 会把面板顶到 x=-44 越出视口左缘——应保持左对齐
    expect(viewport(el).classList.contains('flip-right')).toBe(false)
    // 反例：面板宽到不翻转连视口右缘都越出（400 → 8+400=408 > 367）→ 仍翻转
    Object.defineProperty(panel, 'scrollWidth', { value: 400, configurable: true })
    ;(el as unknown as { close(): void }).close()
    topItems(el)[0]!.click()
    expect(viewport(el).classList.contains('flip-right')).toBe(true)
  })
})

// ============ 浮层 hidden→visible 尺寸自愈（零尺寸守卫 + 宿主尺寸变化复测） ============

describe('OASNavigationMenu 浮层 hidden→visible 尺寸自愈', () => {
  let roRef: FakeRO | null = null
  class FakeRO {
    cb: () => void
    constructor(cb: () => void) {
      this.cb = cb
      roRef = this
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
  }
  beforeEach(() => {
    roRef = null
    vi.stubGlobal('ResizeObserver', FakeRO as unknown as typeof ResizeObserver)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('零尺寸守卫：面板不可测（0×0）时不写入 --vp-w/--vp-h（不留 0 尺寸状态）', () => {
    const el = mount()
    const p = panel(el)
    Object.defineProperty(p, 'scrollWidth', { value: 0, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 0, configurable: true })
    topItems(el)[0]!.click()
    const vp = viewport(el)
    expect(vp.style.getPropertyValue('--vp-w')).toBe('')
    expect(vp.style.getPropertyValue('--vp-h')).toBe('')
  })

  it('浮层 hidden→visible：宿主尺寸 0→非 0 触发 ResizeObserver，视口尺寸按真实尺寸自愈写入', () => {
    const el = mount()
    const vp = viewport(el)
    const p = panel(el)
    // 浮层 hidden 中打开面板：此刻不可测（0×0），不得写入尺寸状态
    Object.defineProperty(p, 'scrollWidth', { value: 0, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 0, configurable: true })
    topItems(el)[0]!.click()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('')
    expect(vp.style.getPropertyValue('--vp-h')).toBe('')
    // 浮层转为可见：面板拿到真实尺寸、宿主尺寸 0→非 0 → RO 回调按真实尺寸补写（自愈）
    Object.defineProperty(p, 'scrollWidth', { value: 320, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 180, configurable: true })
    roRef!.cb()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('320px')
    expect(vp.style.getPropertyValue('--vp-h')).toBe('180px')
  })

  it('尺寸自愈后不回落：面板再次量到 0（瞬时隐藏）不覆盖既有有效尺寸', () => {
    const el = mount()
    const vp = viewport(el)
    const p = panel(el)
    Object.defineProperty(p, 'scrollWidth', { value: 240, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 120, configurable: true })
    topItems(el)[0]!.click()
    roRef!.cb()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('240px')
    Object.defineProperty(p, 'scrollWidth', { value: 0, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 0, configurable: true })
    roRef!.cb()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('240px')
    expect(vp.style.getPropertyValue('--vp-h')).toBe('120px')
  })
})

// ============ RTL（右到左）逻辑方向化 ============

describe('RTL 逻辑方向化', () => {
  it('dir=rtl 时宿主打 data-rtl 钩子，移除 dir 后回退', () => {
    const el = mount()
    expect(el.hasAttribute('data-rtl')).toBe(false)
    el.setAttribute('dir', 'rtl')
    expect(el.hasAttribute('data-rtl')).toBe(true)
    el.removeAttribute('dir')
    expect(el.hasAttribute('data-rtl')).toBe(false)
  })

  it('RTL：面板翻转判定镜像（左缘溢出检查替代右缘）', () => {
    const el = mount({ 'delay-duration': '0', dir: 'rtl' })
    const p = panel(el)
    // 视口宽 1024、面板 300：LTR 下右缘不溢出不翻转；RTL 下面板缺省右对齐 bar 向左展开，
    // barRect.right(0) - 300 < 8 判左缘溢出 → flip-right（RTL 下该类 CSS 镜像为左对齐回折）
    Object.defineProperty(p, 'scrollWidth', { value: 300, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 2000, configurable: true })
    topItems(el)[0]!.click()
    expect(viewport(el).classList.contains('flip-right')).toBe(true)
  })

  it('RTL：横向方向键镜像（ArrowRight = 书写起点方向 = prev）', () => {
    const el = mount({ dir: 'rtl' })
    // LTR 下 ArrowLeft 从首项回绕到末项；RTL 镜像后 ArrowRight 走同路径（active 落末项）
    topItems(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
    // ArrowLeft 镜像为 next：回到首项
    topItems(el)[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(topItems(el)[0]!.classList.contains('active')).toBe(true)
  })

  it('RTL：样式表含 data-rtl 镜像规则（sub-chevron / back chevron 翻转 + sub 面板动画反向）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(':host([data-rtl]) .sub-trigger .sub-chevron')
    expect(css).toContain('scaleX(-1)')
    expect(css).toContain(':host([data-rtl]) .panel[data-motion')
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 document pointerdown/keydown 监听恢复（onReconnect 重挂 bindDocListeners）', () => {
    const el = mount()
    const host = el as unknown as {
      handleDocPointer: (e: PointerEvent) => void
      handleDocumentKey: (e: KeyboardEvent) => void
    }
    const originalPointer = host.handleDocPointer.bind(el)
    let pointerCalls = 0
    host.handleDocPointer = (e: PointerEvent): void => {
      pointerCalls++
      originalPointer(e)
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(pointerCalls, '重连后 document pointerdown 监听恢复（handleDocPointer 被调一次）').toBe(1)
    // keydown 与 pointerdown 同在 bindDocListeners 一并重挂（同引用幂等）
    expect(typeof host.handleDocumentKey, 'handleDocumentKey 类字段在场').toBe('function')
  })
})

describe('onReconnect childObserver 重建（重连后子项变化监听不失效）', () => {
  it('断开重连后 childObserver 重建（子项增删触发 update）', () => {
    const el = mount()
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 重连后 childObserver 应重建（cleanup 断开置 null → onReconnect 的 null 守卫重建）
    const host = el as unknown as { childObserver: MutationObserver | null }
    expect(typeof host.childObserver!.observe, '重连后 childObserver 重建').toBe('function')
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架（Vue 等按 camelCase 做 property 桥接）或用户 JS 写 `el.columns = 3`
// 会在实例上建自有属性遮蔽原型同名方法，面板渲染内部 `this.columns()` 随后抛 TypeError。
// 私有方法已改名（columnCount / openDelayMs——后者对应 delay-duration 的额外扫描发现），
// 此处锁定：property 写入后 attribute 通道行为仍等价。
describe('OASNavigationMenu 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.focus()
    document.body.innerHTML = ''
  })

  it('property 写入 columns 后打开面板不抛错，列数走 columns 属性（--nav-columns）', () => {
    const el = mount({ items: ITEMS, columns: '3' })
    ;(el as unknown as Record<string, unknown>).columns = 3
    // attribute 变更同步触发 update → renderPanel 内 columnCount() 调用；改名前此处抛 TypeError
    expect(() => el.setAttribute('value', 'products')).not.toThrow()
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!
    expect(grid.style.getPropertyValue('--nav-columns')).toBe('3')
  })

  it('property 写入 delayDuration 后 hover 打开路径不抛错，延迟走 delay-duration 属性（0 即开）', () => {
    const el = mount({ items: ITEMS, 'delay-duration': '0' })
    ;(el as unknown as Record<string, unknown>).delayDuration = 0
    // mouseenter → scheduleOpen → openDelayMs()：改名前抛 TypeError（监听器内异常吞掉，面板不开）
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="products"]')!
    expect(() => trigger.dispatchEvent(new MouseEvent('mouseenter'))).not.toThrow()
    // 行为等价断言：delay-duration=0 同步打开（触发器 aria-expanded=true）
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
  })
})

// ===== viewport / overflow-panel / backdrop portal 挂载（portal-by-default） =====
// 面板原位 absolute（.viewport 跟随 --vp-x / .overflow-panel 右下挂）放进 overflow:hidden
// 圆角卡片时被裁且不可点；.backdrop 原位 fixed 在 transform/filter 祖先内包含块被改写退化。
// 缺省 portal（on）：开态且宿主直连 document 时把激活面板（viewport 或 overflow-panel）
// 与 backdrop（backdrop 属性启用时）搬入 body 级 portal 宿主，fixed 坐标按「nav/触发器
// getBoundingClientRect + flip 类」换算（RTL 镜像、上翻、越界夹取）；关闭/切 off/断连还原
// 原位并清 inline 定位残留。本文件其余套件统一 portal="off" 走原位（见 mount 注释）。
describe('面板 portal 挂载', () => {
  const VP_HOST_SEL = '.oas-portal-navigation-menu'
  const BD_HOST_SEL = '.oas-portal-navigation-menu-backdrop'

  function portalHost(sel: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(sel)
  }

  function viewportAnywhere(el: OASNavigationMenu): HTMLElement | null {
    return (
      el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]') ??
      portalHost(VP_HOST_SEL)?.shadowRoot?.querySelector<HTMLElement>('[part="viewport"]') ??
      null
    )
  }

  /** 双位置取内容面板（.panel 随 viewport 搬移） */
  function panelAnywhere(el: OASNavigationMenu): HTMLElement | null {
    return (
      el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]') ??
      portalHost(VP_HOST_SEL)?.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ??
      null
    )
  }

  function backdropAnywhere(el: OASNavigationMenu): HTMLElement | null {
    return (
      el.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]') ??
      portalHost(BD_HOST_SEL)?.shadowRoot?.querySelector<HTMLElement>('[part="backdrop"]') ??
      null
    )
  }

  /** 打开 viewport 面板（横向、delay 0 即开）并 stub 基础几何（viewport 尺寸兜底走 syncViewportSize） */
  function openViewport(
    attrs: Record<string, string> = {},
    geo: {
      triggerLeft?: number
      triggerWidth?: number
      navLeft?: number
      navWidth?: number
      navTop?: number
      navHeight?: number
    } = {},
  ): OASNavigationMenu {
    // mount helper 对无 portal 属性的实例统一补 portal="off"（遗留套件惯例）——本块测缺省
    // on 行为，显式缺省 portal: 'on'（attrs 显式 off 时覆盖）
    const el = mount({ 'delay-duration': '0', portal: 'on', ...attrs })
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    const first = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')[0]!
    Object.defineProperty(window, 'innerWidth', { value: 2000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 1200, configurable: true })
    const navLeft = geo.navLeft ?? 100
    const navTop = geo.navTop ?? 40
    const navHeight = geo.navHeight ?? 48
    Object.defineProperty(bar, 'getBoundingClientRect', {
      value: () => ({ left: navLeft, right: navLeft + (geo.navWidth ?? 600), top: navTop }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(nav, 'getBoundingClientRect', {
      value: () =>
        ({
          left: navLeft,
          right: navLeft + (geo.navWidth ?? 600),
          top: navTop,
          bottom: navTop + navHeight,
          width: geo.navWidth ?? 600,
          height: navHeight,
        }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(first, 'offsetLeft', { value: geo.triggerLeft ?? 0, configurable: true })
    Object.defineProperty(first, 'offsetWidth', { value: geo.triggerWidth ?? 80, configurable: true })
    first.click()
    return el
  }

  it('缺省（不传 portal）：打开 viewport 即落位 body 级宿主（fixed 定位写入、part 保留）', () => {
    const el = openViewport({}, { triggerLeft: 120, navLeft: 100, navTop: 40, navHeight: 48 })
    const host = portalHost(VP_HOST_SEL)
    expect(host, 'viewport portal 宿主出现在 body 级').toBeInstanceOf(HTMLElement)
    const vp = host!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')
    expect(vp, '开态 viewport 在 portal 宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(vp!.classList.contains('open')).toBe(true)
    expect(vp!.style.position, 'portal 态 fixed 定位').toBe('fixed')
    expect(vp!.style.left, 'LTR 左缘对齐触发器左缘（nav 100 + 触发器偏移 120 → 视口 220）').toBe('220px')
    expect(vp!.style.top, '顶 = nav 底(88) + 间距(4)').toBe('92px')
    expect(el.shadowRoot!.querySelector('[part="viewport"]'), '宿主 shadow 内无开态 viewport').toBeNull()
  })

  it('backdrop 属性：backdrop 与 viewport 分宿主挂载（backdrop 宿主先于面板宿主在 DOM 序），关闭双双还原', () => {
    const el = openViewport({ backdrop: '' }, { navLeft: 100, navTop: 40, navHeight: 48 })
    const bd = portalHost(BD_HOST_SEL)?.shadowRoot?.querySelector<HTMLElement>('[part="backdrop"]')
    expect(bd, '开态 backdrop 在 backdrop portal 宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(bd!.classList.contains('open')).toBe(true)
    expect(el.shadowRoot!.querySelector('[part="backdrop"]'), '宿主 shadow 内无开态 backdrop').toBeNull()
    // backdrop 点击关闭 → 双还原 + 双宿主移除
    bd!.click()
    const vpRestored = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')
    const bdRestored = el.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')
    expect(vpRestored, 'viewport 还原宿主 shadow').toBeInstanceOf(HTMLElement)
    expect(bdRestored, 'backdrop 还原宿主 shadow').toBeInstanceOf(HTMLElement)
    expect(vpRestored!.style.position, '还原后无 inline 定位残留').toBe('')
    expect(portalHost(VP_HOST_SEL)).toBeNull()
    expect(portalHost(BD_HOST_SEL)).toBeNull()
  })

  it('portal="off" 回退原位：viewport/backdrop 留在组件 shadow、无 portal 宿主', () => {
    const el = openViewport({ portal: 'off', backdrop: '' })
    const vp = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(vp.classList.contains('open')).toBe(true)
    expect(vp.style.position, '原位语义不走 inline fixed').toBe('')
    expect(el.shadowRoot!.querySelector('[part="backdrop"]')).toBeInstanceOf(HTMLElement)
    expect(portalHost(VP_HOST_SEL)).toBeNull()
    expect(portalHost(BD_HOST_SEL)).toBeNull()
  })

  it('内嵌承载件（getRootNode !== document）：portal="on" 也恒原位', () => {
    const el = openViewport({ portal: 'on' })
    const wrapper = document.createElement('div')
    const wrapRoot = wrapper.attachShadow({ mode: 'open' })
    document.body.appendChild(wrapper)
    // appendChild 到 shadow 宿主 = 从 body 断连再内嵌重连（断连路径已拆 portal 会话还原原位）
    wrapRoot.appendChild(el)
    // 内嵌态打开另一面板：恒原位（不搬出嵌入上下文、不产生 portal 宿主）
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')[1]!.click()
    const vp = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')
    expect(vp, '内嵌承载件内恒原位').toBeInstanceOf(HTMLElement)
    expect(vp!.classList.contains('open')).toBe(true)
    expect(portalHost(VP_HOST_SEL), '不产生 portal 宿主').toBeNull()
  })

  it('外点判定含 portal 宿主：宿主上的 pointerdown 不误关，真实外点照常关；Esc 关闭还原', () => {
    const el = openViewport()
    const host = portalHost(VP_HOST_SEL)!
    host.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(viewportAnywhere(el)!.classList.contains('open'), 'portal 宿主上的按下不算外点').toBe(true)
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(viewportAnywhere(el)!.classList.contains('open'), '真实外点关闭').toBe(false)
    expect(el.shadowRoot!.querySelector('[part="viewport"]'), '关闭还原宿主 shadow').toBeInstanceOf(HTMLElement)
    expect(portalHost(VP_HOST_SEL), '宿主随会话拆解移除').toBeNull()
    // Esc 路径（portal 态打开 → Esc → 还原；Esc 走 nav 键盘通道）
    const first = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')[0]!
    first.click()
    expect(portalHost(VP_HOST_SEL)).toBeInstanceOf(HTMLElement)
    nav(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(viewportAnywhere(el)!.classList.contains('open')).toBe(false)
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('flip-right 回折在 portal 态照常判定并换算 fixed 坐标（右缘贴触发器右缘）', () => {
    // 窄视口：nav (400..1000)，触发器 offsetLeft=400（视口左缘 800）、宽 80；面板宽 200
    // → 跟随后右缘 800+200=1000 > 视口右缘 1000-8=992 → flip-right；fixed left = 触发器右缘(880) - 200 = 680
    const el = openViewport({}, { triggerLeft: 400, triggerWidth: 80, navLeft: 400, navWidth: 600 })
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    // 翻转判定读面板内容宽（.panel.scrollWidth，随 viewport 搬移走双位置查询）
    Object.defineProperty(panelAnywhere(el)!, 'scrollWidth', { value: 200, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    ;(el as unknown as { syncPortal(): void }).syncPortal()
    const host = portalHost(VP_HOST_SEL)!
    const vp = host.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(vp.classList.contains('flip-right'), '面板会越出视口右缘时回折判定照常').toBe(true)
    expect(vp.style.left, '回折后 fixed 左缘 = 触发器右缘 - 面板宽').toBe('680px')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('flip-up 在 portal 态照常判定并换算 fixed 坐标（底缘贴 nav 顶上方）', () => {
    // 窄视口高：nav (40..88)，缺省 top=92，面板兜底高 120 → 92+120=212 > 300-8=292 不超？
    // innerHeight=200：212 > 192 → flip-up；fixed top = nav 顶(40) - 4 - 120 = -84 → 夹取边距 → 8
    const el = openViewport({}, { navLeft: 100, navTop: 40, navHeight: 48 })
    Object.defineProperty(window, 'innerHeight', { value: 200, configurable: true })
    ;(el as unknown as { syncPortal(): void }).syncPortal()
    const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(vp.classList.contains('flip-up'), '下缘放不下时向上翻').toBe(true)
    // 上翻后顶为负（nav 太靠顶）→ 夹取到边距 8
    expect(vp.style.top, '上翻坐标夹取视口边距').toBe('8px')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('overflow-panel（「···」收纳弹层）portal：落位宿主 + fixed 右对齐 nav + 关闭还原', () => {
    const el = mount({ 'delay-duration': '0', portal: 'on' })
    // 布局 mock（参照收纳套件手法）：bar 130px 内容 192px 真实溢出
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    Object.defineProperty(bar, 'clientWidth', { value: 130, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 192, configurable: true })
    for (const t of el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]'))
      Object.defineProperty(t, 'offsetWidth', { value: 60, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="top-more"]')!
    Object.defineProperty(moreBtn, 'offsetWidth', { value: 24, configurable: true })
    Object.defineProperty(nav, 'getBoundingClientRect', {
      value: () => ({ left: 50, right: 180, top: 40, bottom: 88, width: 130, height: 48 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    el.syncOverflowCollapse()
    moreBtn.click()
    const host = portalHost(VP_HOST_SEL)
    expect(host, 'overflow-panel 落位 body 级宿主').toBeInstanceOf(HTMLElement)
    const panel = host!.shadowRoot!.querySelector<HTMLElement>('[part="overflow-panel"]')
    expect(panel, '开态 overflow-panel 在 portal 宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(panel!.hidden).toBe(false)
    expect(panel!.style.position).toBe('fixed')
    // LTR 右缘贴 nav 右缘：left = 180 - 兜底宽(160) = 20；top = nav 底(88) + 4 = 92
    expect(panel!.style.left, 'LTR 右对齐 nav 右缘').toBe('20px')
    expect(panel!.style.top).toBe('92px')
    // 关闭还原
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(el.shadowRoot!.querySelector('[part="overflow-panel"]')).toBeInstanceOf(HTMLElement)
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('默认 portal 态顶级触发器省略跨 shadow aria-controls，以 aria-haspopup + aria-expanded 表达开合', () => {
    const el = openViewport()
    const btn = topItems(el)[0]!
    expect(btn.getAttribute('aria-controls'), 'portal 态跨 shadow IDREF 不悬空').toBeNull()
    expect(btn.getAttribute('aria-expanded'), '开态 aria-expanded=true').toBe('true')
    expect(btn.getAttribute('aria-haspopup'), 'portal 态补 aria-haspopup 表达弹层语义').toBe('true')
    btn.click()
    expect(btn.getAttribute('aria-expanded'), '关闭态 aria-expanded=false').toBe('false')
    expect(btn.getAttribute('aria-controls'), '关闭态仍不写跨树 aria-controls').toBeNull()
    expect(btn.getAttribute('aria-haspopup')).toBe('true')
  })

  it('portal="off" 同树：顶级触发器保留 aria-controls 指向 viewport（无 aria-haspopup）', () => {
    const el = openViewport({ portal: 'off' })
    const btn = topItems(el)[0]!
    const vp = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(btn.getAttribute('aria-controls'), '同树 IDREF 指向 viewport id').toBe(vp.id)
    expect(btn.getAttribute('aria-haspopup'), '同树走 aria-controls 无需 aria-haspopup').toBeNull()
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    btn.click()
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(btn.getAttribute('aria-controls')).toBe(vp.id)
  })

  it('portal 态「···」收纳带 children 项：chevron 保留、点击打开大面板（不依赖 aria-controls 判子菜单）', () => {
    const el = mount({ 'delay-duration': '0', portal: 'on' })
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    Object.defineProperty(bar, 'clientWidth', { value: 130, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 192, configurable: true })
    for (const t of el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]'))
      Object.defineProperty(t, 'offsetWidth', { value: 60, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="top-more"]')!
    Object.defineProperty(moreBtn, 'offsetWidth', { value: 24, configurable: true })
    Object.defineProperty(nav, 'getBoundingClientRect', {
      value: () => ({ left: 50, right: 180, top: 40, bottom: 88, width: 130, height: 48 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    el.syncOverflowCollapse()
    moreBtn.click()
    const overflow = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="overflow-panel"]')!
    const withChildren = [...overflow.querySelectorAll<HTMLElement>('[part="overflow-item"]')].find(
      (i) => i.tagName === 'BUTTON',
    )!
    expect(withChildren, '带 children 收纳项应存在').toBeInstanceOf(HTMLElement)
    expect(withChildren.querySelector('[part="chevron"]'), '带 children 收纳项保留 chevron').toBeInstanceOf(HTMLElement)
    withChildren.click()
    const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(vp.classList.contains('open'), '点击收纳项应打开其大面板').toBe(true)
    expect(vp.querySelector('[part="grid"]'), '大面板渲染子项网格').toBeInstanceOf(HTMLElement)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function nextFrames(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  }

  /** computed z-index 代理桩：保留真实样式读取，仅覆盖指定宿主的 zIndex（happy-dom 不解析 calc/var） */
  function stubHostZ(resolveZ: (el: HTMLElement) => string | undefined): void {
    const real = window.getComputedStyle.bind(window)
    vi.stubGlobal('getComputedStyle', (el: Element) => {
      const style = real(el)
      const z = el instanceof HTMLElement ? resolveZ(el) : undefined
      if (z === undefined) return style
      return new Proxy(style, {
        get(target, prop) {
          if (prop === 'zIndex') return z
          const v = Reflect.get(target, prop, target)
          return typeof v === 'function' ? v.bind(target) : v
        },
      })
    })
  }

  it('C1：overflow-panel portal 定位清对侧 inset/bottom 防拉伸，且单次测量定位（无二次放大）', () => {
    const el = mount({ 'delay-duration': '0', portal: 'on' })
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    Object.defineProperty(bar, 'clientWidth', { value: 130, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 192, configurable: true })
    for (const t of el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]'))
      Object.defineProperty(t, 'offsetWidth', { value: 60, configurable: true })
    const moreBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="top-more"]')!
    Object.defineProperty(moreBtn, 'offsetWidth', { value: 24, configurable: true })
    Object.defineProperty(nav, 'getBoundingClientRect', {
      value: () => ({ left: 50, right: 180, top: 40, bottom: 88, width: 130, height: 48 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true })
    el.syncOverflowCollapse()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-panel"]')!
    // 模拟浏览器 fixed/absolute 拉伸：left 已写且对侧 inset-inline-end 未置 auto 时 width:auto 拉满视口
    let widthReads = 0
    Object.defineProperty(panel, 'offsetWidth', {
      configurable: true,
      get: () => {
        widthReads++
        const stretched = panel.style.left !== '' && panel.style.insetInlineEnd !== 'auto'
        return stretched ? window.innerWidth - 16 : 160
      },
    })
    moreBtn.click()
    expect(panel.style.position).toBe('fixed')
    expect(panel.style.insetInlineEnd, 'portal 态清对侧 inset-inline-end 防横向拉伸').toBe('auto')
    expect(panel.style.insetInlineStart, 'portal 态清 inset-inline-start').toBe('auto')
    expect(panel.style.bottom, 'portal 态清 bottom 防 flip-up 纵向拉伸').toBe('auto')
    expect(panel.style.left, 'LTR 右缘贴 nav 右缘：180 - 160').toBe('20px')
    expect(panel.style.top).toBe('92px')
    expect(widthReads, 'syncPortal 仅一趟测量定位（不重复读已拉伸宽度）').toBe(1)
    // 关闭还原：inline inset/bottom 一并清除
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(panel.style.insetInlineEnd).toBe('')
    expect(panel.style.insetInlineStart).toBe('')
    expect(panel.style.bottom).toBe('')
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('I1：开态动态增删 backdrop 属性——遮罩层级恒低于在场面板（不反转盖面板），点击遮罩仍关闭', () => {
    stubHostZ((el) => {
      if (el.classList.contains('oas-portal-navigation-menu')) return '1000'
      if (el.classList.contains('oas-portal-navigation-menu-backdrop')) {
        return el.style.zIndex.startsWith('calc') ? '999' : el.style.zIndex
      }
      return undefined
    })
    const el = openViewport({}, { navLeft: 100, navTop: 40, navHeight: 48 })
    const panelHostBefore = portalHost(VP_HOST_SEL)!
    expect(portalHost(BD_HOST_SEL), '未设 backdrop 时无遮罩宿主').toBeNull()

    // 开态动态补 backdrop：遮罩不得被层级协调抬到 1000 之上
    el.setAttribute('backdrop', '')
    const bdHost = portalHost(BD_HOST_SEL)
    expect(bdHost, '动态补 backdrop 即挂遮罩宿主').toBeInstanceOf(HTMLElement)
    expect(Number(bdHost!.style.zIndex), '遮罩宿主 inline z 低于面板宿主').toBeLessThan(1000)
    expect(portalHost(VP_HOST_SEL), '补遮罩不拆建面板宿主（焦点/内容不抖动）').toBe(panelHostBefore)
    // 遮罩点击仍关闭
    bdHost!.shadowRoot!.querySelector<HTMLElement>('[part="backdrop"]')!.click()
    expect(portalHost(VP_HOST_SEL)).toBeNull()
    expect(portalHost(BD_HOST_SEL)).toBeNull()

    // 带 backdrop 打开 → 开态移除 backdrop：遮罩拆、面板保留可点
    el.setAttribute('backdrop', '')
    topItems(el)[0]!.click()
    expect(portalHost(BD_HOST_SEL)).toBeInstanceOf(HTMLElement)
    el.removeAttribute('backdrop')
    expect(portalHost(BD_HOST_SEL), '动态移除 backdrop 拆遮罩宿主').toBeNull()
    expect(portalHost(VP_HOST_SEL), '面板宿主保留').toBeInstanceOf(HTMLElement)
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('I2：portal 开态跟随 window 滚动（含嵌套容器 capture）与 resize，关闭/断连摘除监听', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const el = openViewport({}, { navLeft: 100, navTop: 40, navHeight: 48 })
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    const trigger = topItems(el)[0]!
    let geo = { left: 100, top: 40, trigLeft: 220, trigTop: 44 }
    const applyGeo = (): void => {
      Object.defineProperty(nav, 'getBoundingClientRect', {
        value: () =>
          ({
            left: geo.left,
            right: geo.left + 600,
            top: geo.top,
            bottom: geo.top + 48,
            width: 600,
            height: 48,
          }) as DOMRect,
        configurable: true,
      })
      Object.defineProperty(trigger, 'getBoundingClientRect', {
        value: () =>
          ({
            left: geo.trigLeft,
            right: geo.trigLeft + 80,
            top: geo.trigTop,
            bottom: geo.trigTop + 40,
            width: 80,
            height: 40,
          }) as DOMRect,
        configurable: true,
      })
    }
    applyGeo()
    const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    const handler = (el as unknown as { handlePortalFollow: EventListener }).handlePortalFollow
    expect(handler, '组件暴露开态跟随处理器').toBeTypeOf('function')
    ;(el as unknown as { syncPortal(): void }).syncPortal()
    expect(addSpy.mock.calls.filter(([t, l, c]) => t === 'scroll' && l === handler && !!c).length).toBe(1)

    // 页面滚动：nav 上移 30px、触发器同步上移 → 面板 top 跟随（88-30+4=62），left 贴触发器新左缘
    geo = { left: 100, top: 10, trigLeft: 220, trigTop: 14 }
    applyGeo()
    window.dispatchEvent(new Event('scroll'))
    await nextFrames()
    expect(vp.style.top, '滚动后面板顶仍贴 nav 底 + 4').toBe('62px')
    expect(vp.style.left).toBe('220px')

    // 嵌套滚动容器（scroll 不冒泡，capture 捕获）
    const scroller = document.createElement('div')
    document.body.appendChild(scroller)
    geo = { left: 160, top: 70, trigLeft: 280, trigTop: 74 }
    applyGeo()
    scroller.dispatchEvent(new Event('scroll'))
    await nextFrames()
    expect(vp.style.top).toBe('122px')
    expect(vp.style.left).toBe('280px')

    // resize：重算水平碰撞/锚点
    Object.defineProperty(window, 'innerWidth', { value: 360, configurable: true })
    window.dispatchEvent(new Event('resize'))
    await nextFrames()
    expect(vp.style.left, '缩窗后面板水平位置随视口重算').not.toBe('280px')

    // 关闭摘除
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
    expect(removeSpy.mock.calls.filter(([t, l, c]) => t === 'scroll' && l === handler && !!c).length).toBe(1)
    expect(removeSpy.mock.calls.filter(([t, l]) => t === 'resize' && l === handler).length).toBe(1)

    // 重开后断连兜底摘除
    topItems(el)[0]!.click()
    expect(portalHost(VP_HOST_SEL)).toBeInstanceOf(HTMLElement)
    el.remove()
    expect(removeSpy.mock.calls.filter(([t, l]) => t === 'scroll' && l === handler).length).toBe(2)
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('I3：portal 开态由宽面板直接切窄面板：重渲染前复位 --vp-w=auto，面板收窄不粘滞', () => {
    const el = mount({ 'delay-duration': '0', portal: 'on' })
    Object.defineProperty(window, 'innerWidth', { value: 2000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 1200, configurable: true })
    const vp = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    const content = panel(el)!
    let naturalW = 640
    // 模拟 grid 1fr 被钉死宽度拉伸：--vp-w 为 px 时 scrollWidth 被撑到该值，auto 时按内容自然宽
    Object.defineProperty(content, 'scrollWidth', {
      configurable: true,
      get: () => {
        const pinned = vp.style.getPropertyValue('--vp-w')
        return pinned && pinned !== 'auto' ? Number.parseInt(pinned, 10) : naturalW
      },
    })
    topItems(el)[0]!.click()
    expect(vp.style.getPropertyValue('--vp-w'), '宽面板钉死 640px').toBe('640px')

    naturalW = 200
    topItems(el)[1]!.click()
    expect(vp.style.getPropertyValue('--vp-w'), '切窄面板后按内容收窄至 200px').toBe('200px')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('定位读目标尺寸而非过渡中帧：--vp-h/--vp-w 已写目标值时，offsetHeight/Width 处于 0.2s 过渡中帧不误判上翻/不错算 left', () => {
    const el = openViewport({}, { triggerLeft: 120, navLeft: 100, navTop: 400, navHeight: 48 })
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    const content = panelAnywhere(el)!
    Object.defineProperty(content, 'scrollWidth', { value: 400, configurable: true })
    Object.defineProperty(content, 'scrollHeight', { value: 148, configurable: true })
    // 模拟 CSS width/height 0.2s 过渡中帧：computed 尺寸仍是旧值（354 高会误判上翻、928 宽会错算 left）
    Object.defineProperty(vp, 'offsetHeight', { value: 354, configurable: true })
    Object.defineProperty(vp, 'offsetWidth', { value: 928, configurable: true })
    ;(el as unknown as { syncViewportSize(): boolean }).syncViewportSize()
    expect(vp.style.getPropertyValue('--vp-h')).toBe('148px')
    expect(vp.classList.contains('flip-up'), 'nav 底 448 + 4 + 目标高 148 = 600 ≤ 792，不按过渡中帧 354 误判上翻').toBe(
      false,
    )
    expect(vp.style.top, '顶贴 nav 底 448 + 4 = 452').toBe('452px')
    expect(vp.style.left, '左缘贴触发器 220（不按过渡中帧宽 928 回折）').toBe('220px')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('M1：portal 上翻态 viewport 与 arrow 的 flip-up 同步（含关闭清理）', () => {
    const el = openViewport({}, { navLeft: 100, navTop: 330, navHeight: 48 })
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true })
    ;(el as unknown as { syncPortal(): void }).syncPortal()
    const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    const arrow = el.shadowRoot!.querySelector<HTMLElement>('[part="arrow"]')!
    expect(vp.classList.contains('flip-up'), '视口高 400、nav 顶 330 → 面板上翻').toBe(true)
    expect(arrow.classList.contains('flip-up'), '箭头上翻类与面板同步（不滞留导航栏下方）').toBe(true)
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(portalHost(VP_HOST_SEL)).toBeNull()
    expect(arrow.classList.contains('flip-up'), '关闭后箭头 flip-up 清理').toBe(false)
  })

  it('M-2：overflow 开态受控改写 value 直切 viewport——旧 overflow 清 inline 定位且隐藏无残留，新面板正常落位', () => {
    const el = mount({ 'delay-duration': '0', portal: 'on' })
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!
    Object.defineProperty(bar, 'clientWidth', { value: 130, configurable: true })
    Object.defineProperty(bar, 'scrollWidth', { value: 192, configurable: true })
    // 原型级宽度桩：update 内 renderBar 重建顶级触发器后仍保持收纳态（不桩组件方法）
    const nativeOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!.get!
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('part') === 'top-item') return 60
      if (this.getAttribute('part') === 'top-more') return 24
      return nativeOffsetWidth.call(this)
    })
    const moreBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="top-more"]')!
    Object.defineProperty(nav, 'getBoundingClientRect', {
      value: () => ({ left: 50, right: 180, top: 40, bottom: 88, width: 130, height: 48 }) as DOMRect,
      configurable: true,
    })
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    el.syncOverflowCollapse()
    const overflow = el.shadowRoot!.querySelector<HTMLElement>('[part="overflow-panel"]')!
    moreBtn.click()
    expect(portalHost(VP_HOST_SEL)!.shadowRoot!.contains(overflow), '前置：overflow 已落位 portal').toBe(true)
    expect(overflow.hidden).toBe(false)
    expect(overflow.style.position).toBe('fixed')
    expect(overflow.style.left).toBe('20px')
    expect(overflow.style.insetInlineEnd).toBe('auto')

    // 受控直开主面板（绕过 open() 内的 closeOverflow，moreOpen 仍为 true 直入 syncPortal 切换分支）
    el.setAttribute('value', 'products')
    expect(el.shadowRoot!.querySelector('[part="overflow-panel"]'), '旧 overflow 还原组件 shadow').toBe(overflow)
    expect(overflow.hidden, '旧 overflow 置隐藏（不以原位 absolute 残留可见弹层）').toBe(true)
    expect(overflow.style.position, '旧 overflow inline position 清空').toBe('')
    expect(overflow.style.top).toBe('')
    expect(overflow.style.left).toBe('')
    expect(overflow.style.bottom).toBe('')
    expect(overflow.style.insetInlineStart).toBe('')
    expect(overflow.style.insetInlineEnd).toBe('')
    expect(moreBtn.getAttribute('aria-expanded')).toBe('false')

    const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(vp.classList.contains('open'), '新 viewport 打开').toBe(true)
    expect(vp.style.position, '新 viewport 正常 fixed 落位').toBe('fixed')
    el.setAttribute('value', '')
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  it('M-3：开态排帧后立即关闭/断连取消已排 rAF（按帧 id 调 cancelAnimationFrame，手动触发回调零写入不抛错）', () => {
    const runCase = (teardown: (el: OASNavigationMenu, vp: HTMLElement) => void): void => {
      const el = openViewport()
      const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
      const rafSpy = vi.spyOn(window, 'requestAnimationFrame')
      const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame')
      try {
        window.dispatchEvent(new Event('scroll'))
        expect(rafSpy, '开态滚动排入一帧').toHaveBeenCalledTimes(1)
        const frameId = rafSpy.mock.results[0]!.value as number
        const queued = rafSpy.mock.calls[0]![0] as FrameRequestCallback
        teardown(el, vp)
        expect(cancelSpy, '拆除时按帧 id 取消已排 rAF').toHaveBeenCalledWith(frameId)
        expect(vp.style.position).toBe('')
        expect(() => queued(performance.now()), '手动执行已取消回调不抛错').not.toThrow()
        expect(vp.style.position, '已取消回调不写 inline position').toBe('')
        expect(vp.style.top).toBe('')
        expect(vp.style.left).toBe('')
      } finally {
        rafSpy.mockRestore()
        cancelSpy.mockRestore()
      }
    }
    runCase(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    })
    runCase((el) => el.remove())
    expect(portalHost(VP_HOST_SEL)).toBeNull()
  })

  // ===== visualViewport 可视带（offsetTop / offsetLeft）：portal 定位翻转与夹取按可见带界定 =====

  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  function stubNavBand(geo: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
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

  it('offsetTop=120、height=380：portal 态 flip-up 与夹取按可视带 [120, 500] 界定', () => {
    const el = openViewport({}, { navLeft: 100, navTop: 400, navHeight: 48 })
    const band = stubNavBand({ width: 2000, height: 380, offsetLeft: 0, offsetTop: 120 })
    try {
      ;(el as unknown as { syncPortal(): void }).syncPortal()
      const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
      // nav 底 448 + 间距 4 + 兜底高 120 = 572 > 可视带底 500 - 8 → 上翻
      // （旧实现按布局视口高 1200：572 <= 1192 → 误判不翻）
      expect(vp.classList.contains('flip-up'), '可视带底放不下时上翻').toBe(true)
      // 上翻 top = nav 顶 400 - 间距 4 - 120 = 276（带顶 120 + 边距 8 = 128 以内，不再下夹）
      expect(vp.style.top).toBe('276px')
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
      expect(portalHost(VP_HOST_SEL)).toBeNull()
    } finally {
      band.restore()
    }
  })

  it('offsetLeft=40：portal 态水平回折与夹取按可视带 [40, 800] 界定', () => {
    const el = openViewport({}, { navLeft: 700, navWidth: 100, navTop: 200, navHeight: 48 })
    const band = stubNavBand({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    try {
      // 面板内容宽 200（happy-dom 无布局引擎，scrollWidth 默认 0）
      Object.defineProperty(panelAnywhere(el)!, 'scrollWidth', { value: 200, configurable: true })
      ;(el as unknown as { syncPortal(): void }).syncPortal()
      const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
      // 未回折左缘 700 + 面板宽 200 = 900 > 带右 800 - 8 → flip-right true
      expect(vp.classList.contains('flip-right'), '越出带右缘时回折').toBe(true)
      // 回折后 left = 触发器右缘 780 - 200 = 580，落在带内（旧实现按布局宽 2000 不回折，left = 700）
      expect(vp.style.left).toBe('580px')
      expect(vp.style.top).toBe('252px')
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
      expect(portalHost(VP_HOST_SEL)).toBeNull()
    } finally {
      band.restore()
    }
  })

  it('visualViewport resize/scroll：开态订阅两路并驱动重定位，关闭退订', async () => {
    const band = stubNavBand({ width: 2000, height: 380, offsetLeft: 0, offsetTop: 120 })
    try {
      const el = openViewport({}, { navLeft: 100, navTop: 400, navHeight: 48 })
      const vp = portalHost(VP_HOST_SEL)!.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
      expect(vp.classList.contains('flip-up')).toBe(true)
      expect(band.listenerCount(), 'portal 开态订阅 vv resize + scroll 两路').toBe(2)
      // 可视带下移 [200, 580]：572 <= 580 - 8 → 放得下，取消上翻
      band.set({ offsetTop: 200 })
      band.fire('scroll')
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
      expect(vp.classList.contains('flip-up')).toBe(false)
      expect(vp.style.top).toBe('452px')
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
      expect(band.listenerCount(), '关闭退订 vv 监听').toBe(0)
    } finally {
      band.restore()
    }
  })
})

const CJK_ICON_ITEMS = JSON.stringify([
  {
    label: '产品',
    value: 'products',
    children: [
      { label: '产品方案', value: 'a', icon: 'star' },
      { label: '解决方案', value: 'b', icon: 'user' },
      { label: '开发文档', value: 'c', icon: 'menu' },
      { label: '客户案例', value: 'd', icon: 'star' },
    ],
  },
])

describe('T62/T63：navigation-menu 玻璃模糊消费与视口自然宽测量解钉', () => {
  it('T62：.viewport、.sub-panel 与 .overflow-panel 规则均消费 --oas-glass-blur / --oas-glass-ring', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const patterns: Array<[string, RegExp]> = [
      ['viewport', /^\.viewport\s*\{([^}]*)\}/m],
      ['sub-panel', /^\.sub-panel\s*\{([^}]*)\}/m],
      ['overflow-panel', /^\.overflow-panel\s*\{([^}]*)\}/m],
    ]
    for (const [sel, re] of patterns) {
      const m = re.exec(css)
      const block = m?.[1] ?? ''
      expect(block, `.${sel} -webkit-backdrop-filter`).toContain('-webkit-backdrop-filter: var(--oas-glass-blur, none)')
      expect(block, `.${sel} backdrop-filter`).toContain('backdrop-filter: var(--oas-glass-blur, none)')
      expect(block, `.${sel} outline ring`).toContain('outline: 1px solid var(--oas-glass-ring, transparent)')
      expect(block, `.${sel} outline-offset`).toContain('outline-offset: -1px')
    }
  })

  it('T63：CSS min-width: 200px 与 width: var(--vp-w, auto) 设计不改（只改测量方法）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    const block = /^\.viewport\s*\{([^}]*)\}/m.exec(css)?.[1] ?? ''
    expect(block).toContain('min-width: 200px')
    expect(block).toContain('width: var(--vp-w, auto)')
  })

  for (const portal of ['off', 'on']) {
    it(`T63（portal=${portal}）：量宽前临时复位 --vp-w=auto 解除旧钉死，读到自然宽 244px 后写回且不碰内联 width/min-width`, () => {
      Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true })
      const el = mount({ portal, 'delay-duration': '0', items: CJK_ICON_ITEMS })
      const refs = el as unknown as { viewportEl: HTMLElement; panelEl: HTMLElement }
      const vp = refs.viewportEl
      const p = refs.panelEl
      Object.defineProperty(p, 'scrollWidth', {
        configurable: true,
        get: () => (vp.style.getPropertyValue('--vp-w') === 'auto' ? 244 : 200),
      })
      Object.defineProperty(p, 'scrollHeight', { value: 96, configurable: true })
      vp.style.setProperty('--vp-w', '200px')
      topItems(el)[0]!.click()
      expect(vp.style.getPropertyValue('--vp-w')).toBe('244px')
      expect(vp.style.getPropertyValue('width'), '不设置 inline width（避免 description max-content 撑超宽）').toBe('')
      expect(vp.style.getPropertyValue('min-width'), '不覆盖 inline min-width').toBe('')
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    })

    it(`T63（portal=${portal}）：窄包含块 scrollWidth 锁死 200 时按 icon+gap+label 单行固有宽下限抬到 244px，标题内联样式零残留`, () => {
      Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true })
      Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true })
      const el = mount({ portal, 'delay-duration': '0', items: CJK_ICON_ITEMS })
      topItems(el)[0]!.click()
      const refs = el as unknown as { viewportEl: HTMLElement; panelEl: HTMLElement }
      const vp = refs.viewportEl
      const p = refs.panelEl
      Object.defineProperty(p, 'scrollWidth', { value: 200, configurable: true })
      Object.defineProperty(p, 'scrollHeight', { value: 96, configurable: true })
      p.style.setProperty('padding-left', '8px')
      p.style.setProperty('padding-right', '8px')
      const g = p.querySelector<HTMLElement>('.grid')!
      g.style.setProperty('column-gap', '4px')
      g.style.setProperty('--nav-columns', '2')
      for (const link of p.querySelectorAll<HTMLElement>('.card-link')) {
        link.style.setProperty('padding-left', '12px')
        link.style.setProperty('padding-right', '12px')
        link.style.setProperty('column-gap', '8px')
      }
      // happy-dom 无真实布局：stub 标题固有单行墨迹宽 64px（4 个汉字）与 icon 宽 16px
      const stubRect = (el: HTMLElement, width: number) =>
        Object.defineProperty(el, 'getBoundingClientRect', {
          configurable: true,
          value: () =>
            ({ x: 0, y: 0, top: 0, left: 0, bottom: 0, right: width, width, height: 21, toJSON() {} }) as DOMRect,
        })
      const titles = [...p.querySelectorAll<HTMLElement>('.card-title')]
      const icons = [...p.querySelectorAll<HTMLElement>('.icon')]
      expect(titles.length).toBe(4)
      expect(icons.length).toBe(4)
      for (const t of titles) stubRect(t, 64)
      for (const ic of icons) stubRect(ic, 16)
      // 预置非空内联值也应原样恢复而非清空
      titles[0]!.style.setProperty('width', '80px')
      ;(el as unknown as { syncViewportSize(): boolean }).syncViewportSize()
      // 单列 = 64(title) + 16(icon) + 8(gap) + 24(link pad) = 112；2 列 + 4 gap + 16 panel pad = 244
      expect(vp.style.getPropertyValue('--vp-w')).toBe('244px')
      expect(titles[0]!.style.getPropertyValue('width'), '原有内联 width 恢复').toBe('80px')
      expect(titles[1]!.style.getPropertyValue('width'), '临时内联 width 已移除').toBe('')
      for (const t of titles) expect(t.style.getPropertyValue('white-space'), '临时 nowrap 已移除').toBe('')
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    })
  }

  it('T63：短标签固有单行宽下限 < 200 时不抬升（保持 min-width 200px 默认观感零回归）', () => {
    const el = mount({ portal: 'off', 'delay-duration': '0', items: CJK_ICON_ITEMS })
    topItems(el)[0]!.click()
    const refs = el as unknown as { viewportEl: HTMLElement; panelEl: HTMLElement }
    const vp = refs.viewportEl
    const p = refs.panelEl
    Object.defineProperty(p, 'scrollWidth', { value: 200, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 96, configurable: true })
    p.style.setProperty('padding-left', '8px')
    p.style.setProperty('padding-right', '8px')
    const g = p.querySelector<HTMLElement>('.grid')!
    g.style.setProperty('column-gap', '4px')
    g.style.setProperty('--nav-columns', '2')
    for (const link of p.querySelectorAll<HTMLElement>('.card-link')) {
      link.style.setProperty('padding-left', '12px')
      link.style.setProperty('padding-right', '12px')
      link.style.setProperty('column-gap', '8px')
    }
    // 两字短标签 32px → 下限 = 2*(32+16+8+24) + 4 + 16 = 180 < 200
    for (const t of p.querySelectorAll<HTMLElement>('.card-title')) {
      Object.defineProperty(t, 'getBoundingClientRect', {
        configurable: true,
        value: () =>
          ({ x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 32, width: 32, height: 21, toJSON() {} }) as DOMRect,
      })
    }
    for (const ic of p.querySelectorAll<HTMLElement>('.icon')) {
      Object.defineProperty(ic, 'getBoundingClientRect', {
        configurable: true,
        value: () =>
          ({ x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 16, width: 16, height: 16, toJSON() {} }) as DOMRect,
      })
    }
    ;(el as unknown as { syncViewportSize(): boolean }).syncViewportSize()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('200px')
  })

  it('T63/T62 回归：--vp-h 在目标 --vp-w 写入后量取（与最终宽度折行高度一致，防营销位溢出）', () => {
    const el = mount({ portal: 'off', 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const refs = el as unknown as { viewportEl: HTMLElement; panelEl: HTMLElement }
    const vp = refs.viewportEl
    const p = refs.panelEl
    Object.defineProperty(p, 'scrollWidth', { value: 244, configurable: true })
    Object.defineProperty(p, 'scrollHeight', {
      configurable: true,
      get: () => (vp.style.getPropertyValue('--vp-w') === '244px' ? 96 : 120),
    })
    ;(el as unknown as { syncViewportSize(): boolean }).syncViewportSize()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('244px')
    expect(vp.style.getPropertyValue('--vp-h'), '--vp-h 读的是 244px 宽度下的高度而非旧宽度高度').toBe('96px')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
  })

  it('T63：测量结果 0 尺寸不可用时恢复原 --vp-w 且不改动内联 width/min-width', () => {
    const el = mount({ portal: 'off', 'delay-duration': '0' })
    topItems(el)[0]!.click()
    const refs = el as unknown as { viewportEl: HTMLElement; panelEl: HTMLElement }
    const vp = refs.viewportEl
    const p = refs.panelEl
    vp.style.setProperty('--vp-w', '260px')
    vp.style.setProperty('width', '999px')
    vp.style.setProperty('min-width', '111px')
    Object.defineProperty(p, 'scrollWidth', { value: 0, configurable: true })
    Object.defineProperty(p, 'scrollHeight', { value: 0, configurable: true })
    ;(el as unknown as { syncViewportSize(): boolean }).syncViewportSize()
    expect(vp.style.getPropertyValue('--vp-w')).toBe('260px')
    expect(vp.style.getPropertyValue('width')).toBe('999px')
    expect(vp.style.getPropertyValue('min-width')).toBe('111px')
  })

  for (const [label, prevVpW, failAt] of [
    ['量宽阶段抛错且原值为 px：恢复原 px', '260px', 'width'],
    ['量宽阶段抛错且原值为空：移除临时 auto 不残留', '', 'width'],
    ['量高阶段（目标宽已临时写入后）抛错：仍恢复原 px', '260px', 'height'],
    ['量高阶段（目标宽已临时写入后）抛错：原值为空仍移除', '', 'height'],
  ] as Array<[string, string, 'width' | 'height']>) {
    it(`T63 try/finally 兜底：${label}`, () => {
      const el = mount({ portal: 'off', 'delay-duration': '0' })
      topItems(el)[0]!.click()
      const refs = el as unknown as { viewportEl: HTMLElement; panelEl: HTMLElement }
      const vp = refs.viewportEl
      const p = refs.panelEl
      if (prevVpW) vp.style.setProperty('--vp-w', prevVpW)
      else vp.style.removeProperty('--vp-w')
      vp.style.setProperty('--vp-h', '120px')
      if (failAt === 'width') {
        Object.defineProperty(p, 'scrollWidth', {
          configurable: true,
          get: () => {
            throw new Error('measure boom width')
          },
        })
      } else {
        Object.defineProperty(p, 'scrollWidth', { value: 300, configurable: true })
        Object.defineProperty(p, 'scrollHeight', {
          configurable: true,
          get: () => {
            throw new Error('measure boom height')
          },
        })
      }
      expect(() => (el as unknown as { syncViewportSize(): boolean }).syncViewportSize()).toThrow(
        failAt === 'width' ? 'measure boom width' : 'measure boom height',
      )
      expect(vp.style.getPropertyValue('--vp-w'), '异常后 --vp-w 不残留 auto/中间目标宽，恢复原值').toBe(prevVpW)
      expect(vp.style.getPropertyValue('--vp-h'), '异常后 --vp-h 不被半成品值覆盖').toBe('120px')
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    })
  }
})
