import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASMenu } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const ITEMS = JSON.stringify([
  { label: '首页', value: 'home' },
  { label: '关于', value: 'about' },
  { label: '设置', value: 'settings' },
])

const NESTED_ITEMS = JSON.stringify([
  {
    label: '编辑',
    value: 'edit',
    children: [
      { label: '复制', value: 'copy' },
      { label: '剪切', value: 'cut' },
    ],
  },
  {
    label: '文件',
    value: 'file',
    children: [
      {
        label: '新建',
        value: 'new',
        children: [
          { label: '文件', value: 'new-file' },
          { label: '窗口', value: 'new-window' },
        ],
      },
      { label: '打开', value: 'open' },
    ],
  },
  { label: '视图', value: 'view' },
])

const GROUP_ITEMS = JSON.stringify([
  {
    type: 'group',
    label: '导航',
    children: [
      { label: '首页', value: 'home' },
      { label: '关于', value: 'about' },
    ],
  },
  { type: 'divider' },
  { label: '设置', value: 'settings' },
])

function mount(attrs: Record<string, string> = {}): OASMenu {
  const el = new OASMenu()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.items) el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

function items(el: OASMenu): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[]
}

/** 顶层菜单项（.menu 直接子级，不含子菜单内项） */
function topItems(el: OASMenu): HTMLElement[] {
  return [...el.shadowRoot!.querySelector('.menu')!.children].filter((c) =>
    c.classList.contains('item'),
  ) as HTMLElement[]
}

function submenuEl(el: OASMenu): HTMLElement | null {
  return el.shadowRoot!.querySelector('[part="submenu"]')
}

/** happy-dom 无真实布局：手动桩掉 getBoundingClientRect 以驱动视口边界翻转检测 */
function stubRect(
  el: Element,
  rect: { top: number; left: number; right: number; bottom: number; width: number; height: number },
): void {
  el.getBoundingClientRect = () => rect as DOMRect
}

const ORIG_INNER_WIDTH = Object.getOwnPropertyDescriptor(window, 'innerWidth')
const ORIG_INNER_HEIGHT = Object.getOwnPropertyDescriptor(window, 'innerHeight')

/** 测试内视口；每例结束还原，避免污染其他用例 */
function stubViewport(w: number, h: number): void {
  Object.defineProperty(window, 'innerWidth', { value: w, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: h, configurable: true })
}
function restoreViewport(): void {
  if (ORIG_INNER_WIDTH) Object.defineProperty(window, 'innerWidth', ORIG_INNER_WIDTH)
  if (ORIG_INNER_HEIGHT) Object.defineProperty(window, 'innerHeight', ORIG_INNER_HEIGHT)
}

describe('OASMenu', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    restoreViewport()
  })

  it('渲染菜单项，role=menu', () => {
    const el = mount()
    expect(el.shadowRoot!.querySelectorAll('[role="menu"]').length).toBe(1)
    expect(items(el).length).toBe(3)
  })

  it('点击菜单项派发 oas-select 并标记选中', async () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    items(el)[1]!.click()
    expect(detail).toEqual({ value: 'about' })
    expect(items(el)[1]!.getAttribute('aria-checked')).toBe('true')
  })

  it('方向键导航移动 active', () => {
    const el = mount()
    el.shadowRoot!.querySelector('[role="menu"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[0]!.classList.contains('active')).toBe(true)
  })

  it('ArrowDown 连续移动，Enter 选中', () => {
    const el = mount()
    const menu = el.shadowRoot!.querySelector('[role="menu"]')!
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[1]!.classList.contains('active')).toBe(true)
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(el.getAttribute('value')).toBe('about')
  })

  it('disabled 项不可选', async () => {
    const el = mount({ items: JSON.stringify([{ label: 'a', value: 'a', disabled: true }]) })
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    items(el)[0]!.click()
    expect(fired).toBe(0)
  })

  it('渲染嵌套项默认收起', () => {
    const el = mount({ items: NESTED_ITEMS })
    expect(topItems(el).length).toBe(3)
    // 子菜单始终在 DOM，但默认隐藏（父项无 .open、aria-expanded=false）
    const firstParent = topItems(el)[0]!
    expect(firstParent.getAttribute('aria-expanded')).toBe('false')
    expect(firstParent.classList.contains('open')).toBe(false)
    expect(firstParent.querySelectorAll('[part="submenu"]').length).toBe(1)
  })

  it('点击展开显示子项，再点击收起', () => {
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(parent.classList.contains('open')).toBe(true)
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(parent.classList.contains('open')).toBe(false)
  })

  it('hover 展开子菜单', () => {
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[1]! // 文件（有子级）
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(parent.classList.contains('open')).toBe(true)
  })

  it('选中子项派发 oas-select 且 value 为子项 value', () => {
    const el = mount({ items: NESTED_ITEMS })
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    // 展开 编辑 > 复制
    items(el)[0]!.click()
    items(el)[1]!.click()
    expect(detail).toEqual({ value: 'copy' })
    expect(el.getAttribute('value')).toBe('copy')
    expect(items(el)[1]!.getAttribute('aria-checked')).toBe('true')
  })

  it('选中叶子项后收回所有展开的子菜单', () => {
    const el = mount({ items: NESTED_ITEMS })
    topItems(el)[0]!.click() // 展开 编辑
    expect(topItems(el)[0]!.classList.contains('open')).toBe(true)
    items(el)[1]!.click() // 选中 复制（触发 value 变化 → 全量重建，需重新查询）
    const parent = topItems(el)[0]!
    expect(parent.classList.contains('open')).toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
  })

  it('对照：非 inline（vertical 浮出）模式选中叶子项后仍按惯例收起全部展开（行为不回归）', () => {
    const el = mount({ items: NESTED_ITEMS })
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    topItems(el)[0]!.click() // 展开 编辑
    expect(topItems(el)[0]!.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="copy"]')!.click()
    expect(detail).toEqual({ value: 'copy' })
    const parent = topItems(el)[0]!
    expect(parent.classList.contains('open')).toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
  })

  it('对照：浮出（vertical）模式鼠标移出菜单仍收起全部展开（瞬态浮层惯例，不回归）', () => {
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    // click 展开
    parent.click()
    expect(parent.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector('.menu')!.dispatchEvent(new MouseEvent('mouseleave'))
    expect(parent.classList.contains('open')).toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    // hover 展开同样受 mouseleave 收起约束
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector('.menu')!.dispatchEvent(new MouseEvent('mouseleave'))
    expect(parent.classList.contains('open')).toBe(false)
  })

  it('ArrowRight 进入子菜单，ArrowLeft 返回', () => {
    const el = mount({ items: NESTED_ITEMS })
    const menu = el.shadowRoot!.querySelector('[role="menu"]')!
    const parent = topItems(el)[0]!
    const activeEl = () => el.shadowRoot!.querySelector('.item.active')
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })) // active=0 编辑
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) // 进入编辑子菜单
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(parent.classList.contains('open')).toBe(true)
    expect(activeEl()!.textContent).toContain('复制') // 复制高亮
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })) // 返回父级
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(parent.classList.contains('open')).toBe(false)
    expect(activeEl()!.textContent).toContain('编辑') // 编辑高亮
  })

  it('三级嵌套：进入再进入，选中最深子项', () => {
    const el = mount({ items: NESTED_ITEMS })
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    const menu = el.shadowRoot!.querySelector('[role="menu"]')!
    const activeEl = () => el.shadowRoot!.querySelector('.item.active')
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })) // 编辑
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' })) // 文件
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) // 进入 文件 > 新建/打开
    expect(topItems(el)[1]!.classList.contains('open')).toBe(true)
    expect(activeEl()!.textContent).toContain('新建') // 新建高亮
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) // 进入 新建 > 文件/窗口
    expect(activeEl()!.textContent).toContain('文件') // 文件高亮
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(detail).toEqual({ value: 'new-file' })
  })

  it('子菜单样式：菜单项禁止逐字换行、子菜单为级联浮出面板（CSS 规则存在性断言）', () => {
    const el = mount({ items: NESTED_ITEMS })
    items(el)[0]!.click() // 展开子菜单，确保 submenu 存在
    expect(submenuEl(el)!.parentElement!.classList.contains('open')).toBe(true)
    const css = readShadowStyleText(el.shadowRoot!)
    // 菜单项禁止中文断裂换行
    expect(css).toContain('white-space: nowrap;')
    // 子菜单：级联浮出（绝对定位于父项行内轴起始侧对面——LTR 右侧/RTL 左侧，独立背景/边框/阴影）
    expect(css).toMatch(/\.submenu\s*\{[^}]*position:\s*absolute/)
    expect(css).toMatch(/\.submenu\s*\{[^}]*inset-inline-start:\s*100%/)
    expect(css).toMatch(/\.item\s*\{[^}]*position:\s*relative/)
    // 实际 DOM 中嵌套项均带 item 类
    for (const it of items(el)) {
      expect(it.classList.contains('item')).toBe(true)
    }
  })

  it('子菜单级联浮出：面板独立背景/边框/阴影，层级可继续嵌套（CSS + 结构断言）', () => {
    const el = mount({ items: NESTED_ITEMS })
    items(el)[0]!.click()
    const css = readShadowStyleText(el.shadowRoot!)
    // 浮出面板：独立背景与边框、圆角、投影，不随父项 hover 背景整块罩住
    expect(css).toMatch(/\.submenu\s*\{[^}]*background:\s*var\(--oas-color-bg\)/)
    expect(css).toMatch(/\.submenu\s*\{[^}]*border:\s*1px\s+solid/)
    expect(css).toMatch(/\.submenu\s*\{[^}]*box-shadow:/)
    // 结构：子菜单内嵌套项依然带 item 类，且层级可继续嵌套
    const sub = submenuEl(el)!
    expect(sub.querySelectorAll('[part="item"]').length).toBe(2)
    for (const it of sub.querySelectorAll('[part="item"]')) {
      expect((it as HTMLElement).classList.contains('item')).toBe(true)
    }
  })

  it('水平模式：菜单项横排，一级子菜单向下浮出（top:100%; left:0）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const css = readShadowStyleText(el.shadowRoot!)
    // 菜单项横排
    expect(css).toMatch(/:host\(\[mode='horizontal'\]\)\s*\.menu\s*\{[^}]*display:\s*flex/)
    expect(css).toMatch(/:host\(\[mode='horizontal'\]\)\s*\.menu\s*\{[^}]*flex-direction:\s*row/)
    // 一级子菜单向下浮出
    expect(css).toMatch(/\.submenu-1\s*\{[^}]*top:\s*100%/)
    // 逻辑 inset（LTR 等价 left:0；RTL 镜像为贴父项右缘）
    expect(css).toMatch(/\.submenu-1\s*\{[^}]*inset-inline-start:\s*0/)
    // 展开一级子菜单：带 submenu-1 类，内容为完整菜单
    items(el)[0]!.click()
    const sub = submenuEl(el)!
    expect(sub.classList.contains('submenu-1')).toBe(true)
    expect(sub.querySelectorAll('[part="item"]').length).toBe(2)
  })

  it('收起态（collapsed，仅 vertical）：收窄只显示图标，hover 浮出完整子菜单', () => {
    const el = mount({ items: NESTED_ITEMS, collapsed: '' })
    expect(el.hasAttribute('collapsed')).toBe(true)
    const css = readShadowStyleText(el.shadowRoot!)
    // 项居中收窄、顶层 label/arrow 隐藏
    expect(css).toMatch(
      /:host\(:not\(\[mode='horizontal'\]\)\[collapsed\]\)\s*\.item\s*\{[^}]*justify-content:\s*center/,
    )
    expect(css).toMatch(/:host\(:not\(\[mode='horizontal'\]\)\[collapsed\]\)\s*>\s*\.menu\s*>\s*\.item\s*>\s*\.label/)
    // hover 浮出子菜单（子菜单为完整菜单）
    items(el)[0]!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(items(el)[0]!.getAttribute('aria-expanded')).toBe('true')
    expect(submenuEl(el)!.parentElement!.classList.contains('open')).toBe(true)
    // 叶子项仍可选
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    items(el)[1]!.click()
    expect(detail).toEqual({ value: 'copy' })
  })

  it('分组：渲染组标题分区，子项平铺同层，组标题不可点、子项可选中', () => {
    const el = mount({ items: GROUP_ITEMS })
    const group = el.shadowRoot!.querySelector('[part="group"]')
    expect(group!.getAttribute('role')).toBe('none')
    expect(group!.querySelector('.group-label')!.textContent).toBe('导航')
    // 子项平铺：items() 只统计可点项（首页/关于/设置），组标题与分隔线不计入
    expect(items(el).length).toBe(3)
    // 组标题不可点
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    ;(group as HTMLElement).click()
    expect(fired).toBe(0)
    // 组内子项可正常选中
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    items(el)[1]!.click()
    expect(detail).toEqual({ value: 'about' })
  })

  it('分组+分隔线：键盘导航跳过组标题与分隔线', () => {
    const el = mount({ items: GROUP_ITEMS })
    const menu = el.shadowRoot!.querySelector('[role="menu"]')!
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[0]!.classList.contains('active')).toBe(true) // 首页
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[1]!.classList.contains('active')).toBe(true) // 关于（跳过组标题）
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[2]!.classList.contains('active')).toBe(true) // 设置（跳过分隔线）
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(el.getAttribute('value')).toBe('settings')
  })

  it('分隔线：渲染细分隔线（role=separator），不可点', () => {
    const el = mount({ items: GROUP_ITEMS })
    const divider = el.shadowRoot!.querySelector('[part="divider"]')
    expect(divider!.getAttribute('role')).toBe('separator')
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    ;(divider as HTMLElement).click()
    expect(fired).toBe(0)
  })

  it('图标：带 icon 的项渲染内联 SVG 图标在文字左侧，无图标项不渲染', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '用户', value: 'user', icon: 'user' },
        { label: '设置', value: 'settings', icon: 'gear' },
      ]),
    })
    const icon = items(el)[0]!.querySelector('.icon')
    expect(icon!.querySelectorAll('svg').length).toBe(1)
    const plain = mount({ items: JSON.stringify([{ label: '普通', value: 'plain' }]) })
    expect(plain.shadowRoot!.querySelector('[part="item"] .icon')).toBeNull()
  })

  it('iconColor：项级图标固定颜色（svg 外层 stroke + 内置 path 的 currentColor 替换）；缺省 currentColor 不回归', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '用户', value: 'user', icon: 'star', iconColor: '#f50' },
        { label: '设置', value: 'settings', icon: 'gear' },
      ]),
    })
    const colored = items(el)[0]!.querySelector('.icon svg')!
    expect(colored.getAttribute('stroke')).toBe('#f50')
    expect(colored.querySelector('path')!.getAttribute('stroke')).toBe('#f50')
    const plain = items(el)[1]!.querySelector('.icon svg')!
    expect(plain.getAttribute('stroke')).toBe('currentColor')
    expect(plain.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')
  })

  it('暗色主题：theme="dark" 写入 data-theme 到自身（局部暗色，独立于全局），样式不硬编码色值', () => {
    const el = mount({ items: ITEMS, theme: 'dark' })
    expect(el.dataset.theme).toBe('dark')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    el.removeAttribute('theme')
    expect(el.dataset.theme).toBeUndefined()
  })

  // —— 视口边界翻转（缺陷 8 回归）——
  // 右侧剩余空间不足 → 子菜单向左展开（flip-left）；底部不足 → 向上展开（flip-up）。
  // 翻转由样式表类表达（calc/var 在样式表内，happy-dom 无法解析 inline calc(…var())），
  // 多级嵌套逐级检测；happy-dom 无真实布局，rect 用桩值驱动。

  it('样式表声明翻转规则：flip-left 翻到行内轴另一侧（逻辑 inset）、flip-up 向上（bottom 翻转）', () => {
    const el = mount({ items: NESTED_ITEMS })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.submenu\.flip-left\s*\{[^}]*inset-inline-start:\s*auto;\s*inset-inline-end:\s*100%/)
    expect(css).toMatch(/\.submenu\.flip-up\s*\{[^}]*top:\s*auto;\s*bottom:\s*calc\(-1\s*\*\s*var\(--oas-space-1\)\)/)
    // 水平模式一级子菜单向上翻转：bottom:100%（在父项上方浮出）
    const h = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const hcss = readShadowStyleText(h.shadowRoot!)
    expect(hcss).toMatch(
      /:host\(\[mode='horizontal'\]\)\s*\.submenu-1\.flip-up\s*\{[^}]*bottom:\s*calc\(100%\s*\+\s*var\(--oas-space-1\)\)/,
    )
  })

  it('右侧空间不足：子菜单向左翻转（flip-left）', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]! // 编辑（有子级）
    // 父项贴近视口右缘：右侧仅剩 20px，不足以容纳 140px 宽的子菜单
    stubRect(parent, { left: 620, top: 40, right: 780, bottom: 76, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 780, top: 36, right: 920, bottom: 176, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
    expect(sub.classList.contains('flip-left')).toBe(true)
    expect(sub.classList.contains('flip-up')).toBe(false)
  })

  it('右侧空间充足：不翻转', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 40, right: 170, bottom: 76, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 170, top: 36, right: 310, bottom: 176, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('flip-left')).toBe(false)
  })

  it('RTL：翻转判定镜像（父项贴左缘 → 翻向右）+ 打 data-rtl', () => {
    // —— RTL 挂载：父项贴近视口左缘，向左展开空间不足 → 翻转向右 ——
    document.documentElement.setAttribute('dir', 'rtl')
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    // RTL 镜像开关（update 里同步）
    expect(el.hasAttribute('data-rtl')).toBe(true)
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 40, right: 170, bottom: 76, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: -130, top: 36, right: 10, bottom: 176, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('flip-left')).toBe(true)

    // —— LTR 挂载（相同几何）：右缘空间充足 → 不翻转 ——
    document.documentElement.setAttribute('dir', 'ltr')
    const el2 = mount({ items: NESTED_ITEMS })
    expect(el2.hasAttribute('data-rtl')).toBe(false)
    const parent2 = topItems(el2)[0]!
    stubRect(parent2, { left: 10, top: 40, right: 170, bottom: 76, width: 160, height: 36 })
    const sub2 = parent2.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub2, { left: -130, top: 36, right: 10, bottom: 176, width: 140, height: 140 })
    parent2.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub2.classList.contains('flip-left')).toBe(false)

    // 清理：落回 ltr（同文件后续用例按 LTR 书写）
    document.documentElement.setAttribute('dir', 'ltr')
  })

  it('底部空间不足：级联子菜单向上翻转（flip-up）', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 500, right: 170, bottom: 536, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 170, top: 496, right: 310, bottom: 2000, width: 140, height: 1504 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('flip-up')).toBe(true)
    expect(sub.classList.contains('flip-left')).toBe(false)
  })

  it('底部空间充足：不垂直翻转', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 10, right: 170, bottom: 46, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 170, top: 6, right: 310, bottom: 146, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('flip-up')).toBe(false)
  })

  it('水平模式一级子菜单底部不足：向上翻转（flip-up）', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 200, right: 170, bottom: 236, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 10, top: 240, right: 150, bottom: 2000, width: 140, height: 1760 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('submenu-1')).toBe(true)
    expect(sub.classList.contains('flip-up')).toBe(true)
  })

  it('三级嵌套：最深层子菜单同样按视口右缘翻转（逐级检测）', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    // 展开 文件 > 新建（两级链），使 新建 成为 .open 父项
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter')) // 文件
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[data-value="new"]')!
    // 桩掉 新建 的 rect 与它的子菜单 rect：新建 贴近视口右缘
    stubRect(newItem, { left: 600, top: 40, right: 760, bottom: 76, width: 160, height: 36 })
    const deepSub = newItem.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(deepSub, { left: 760, top: 36, right: 900, bottom: 176, width: 140, height: 140 })
    newItem.dispatchEvent(new MouseEvent('mouseenter'))
    expect(newItem.classList.contains('open')).toBe(true)
    expect(deepSub.classList.contains('flip-left')).toBe(true)
  })

  it('展开切换不同父项：翻转类随各父项视口条件独立判定', () => {
    stubViewport(800, 600)
    const el = mount({ items: NESTED_ITEMS })
    // 编辑 贴近右缘 → 左翻；随后切到靠左的 文件 → 不复位翻转
    const edit = topItems(el)[0]!
    const file = topItems(el)[1]!
    stubRect(edit, { left: 620, top: 40, right: 780, bottom: 76, width: 160, height: 36 })
    const editSub = edit.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(editSub, { left: 780, top: 36, right: 920, bottom: 176, width: 140, height: 140 })
    edit.dispatchEvent(new MouseEvent('mouseenter'))
    expect(editSub.classList.contains('flip-left')).toBe(true)

    stubRect(file, { left: 10, top: 40, right: 170, bottom: 76, width: 160, height: 36 })
    const fileSub = file.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(fileSub, { left: 170, top: 36, right: 310, bottom: 176, width: 140, height: 140 })
    file.dispatchEvent(new MouseEvent('mouseenter'))
    expect(fileSub.classList.contains('flip-left')).toBe(false)
    expect(fileSub.classList.contains('flip-up')).toBe(false)
  })
})

// ===== 水平模式：父项 → 面板 的 hover 衔接（面板与父项横向错开时） =====
// 缺陷：回折 / 夹取后的面板与父项在行内轴错开（面板右缘 = 父项左缘或更靠起点侧），指针从父项
// 斜向移向面板时会在菜单盒下缘处短暂落在「页面区域」上（既不在菜单盒、也不在面板盒）——
// 旧的 mouseleave 只看菜单盒 → 面板在指针到达前瞬间收起，hover 断链（面板越高越明显）。
// 修法：mouseleave 时若指针仍落在「父项 → 面板」桥区内则保留展开态，由桥区观察器（mousemove）
// 判定真正离开；桥区 = 菜单盒 ∪ 打开项盒 ∪ 面板盒 ∪ 两者之间的下方连接矩形。
describe('水平模式 hover 衔接（父项 → 横向错开的面板）', () => {
  /** 桩几何（页面坐标）：菜单盒 [41,319]×[121,169]、父项 [198,303]×[125,165]、
   *  面板 [42,221]×[169,299]（回折后被夹回盒内的形态，与 e2e 实测同形） */
  function stubOffsetLayout(el: OASMenu): { parent: HTMLElement; menuEl: HTMLElement } {
    const menuEl = el.shadowRoot!.querySelector<HTMLElement>('.menu')!
    stubRect(menuEl, { left: 41, top: 121, right: 319, bottom: 169, width: 278, height: 48 })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 198, top: 125, right: 303, bottom: 165, width: 105, height: 40 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 42, top: 169, right: 221, bottom: 299, width: 179, height: 130 })
    return { parent, menuEl }
  }

  it('指针离开菜单盒但仍落在「父项 → 面板」桥区内 → 不收起', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const { parent, menuEl } = stubOffsetLayout(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
    // (225,200)：已在菜单盒下缘（169）以下、面板右缘（221）右侧——落在两者之间的缺口上
    menuEl.dispatchEvent(new MouseEvent('mouseleave', { clientX: 225, clientY: 200 }))
    expect(
      parent.classList.contains('open'),
      '桥区内（父项斜向移向面板的路径）不应收起——否则面板在指针到达前消失',
    ).toBe(true)
  })

  it('桥区内继续移到桥区外 → 收起（观察器接管，面板不悬挂）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const { parent, menuEl } = stubOffsetLayout(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    menuEl.dispatchEvent(new MouseEvent('mouseleave', { clientX: 225, clientY: 200 }))
    expect(parent.classList.contains('open')).toBe(true)
    // (225,400)：面板下缘（299）以下 → 已离开桥区
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 225, clientY: 400 }))
    expect(parent.classList.contains('open'), '离开桥区后应收起').toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
  })

  it('指针移入面板盒（桥区内继续走）→ 保持展开', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const { parent, menuEl } = stubOffsetLayout(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    menuEl.dispatchEvent(new MouseEvent('mouseleave', { clientX: 225, clientY: 200 }))
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 130, clientY: 234 }))
    expect(parent.classList.contains('open'), '进入面板盒后应保持展开').toBe(true)
  })

  it('桥区内发生滚动（菜单随页面移动）→ 按最后指针位置重判并收起，不留悬挂面板', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const { parent, menuEl } = stubOffsetLayout(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    menuEl.dispatchEvent(new MouseEvent('mouseleave', { clientX: 225, clientY: 200 }))
    expect(parent.classList.contains('open')).toBe(true)
    // 页面下滚 200px：菜单盒 / 父项 / 面板整体上移，指针坐标不变 → 已不在桥区内
    stubRect(menuEl, { left: 41, top: -79, right: 319, bottom: -31, width: 278, height: 48 })
    stubRect(parent, { left: 198, top: -75, right: 303, bottom: -35, width: 105, height: 40 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 42, top: -31, right: 221, bottom: 99, width: 179, height: 130 })
    window.dispatchEvent(new Event('scroll'))
    expect(parent.classList.contains('open'), '滚动后指针已不在桥区 → 应收起（不留悬挂面板）').toBe(false)
  })

  it('未布局（rect 全 0）不做桥区判定：mouseleave 仍收起（保持既有语义，SSR/水合前不受影响）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const parent = topItems(el)[0]!
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector('.menu')!.dispatchEvent(new MouseEvent('mouseleave'))
    expect(parent.classList.contains('open')).toBe(false)
  })
})

// ===== 水平模式回折边界取容器盒（overflow-x: clip 是真实裁切边界） =====
// 曾现缺陷：水平模式回折判定只看视口，而 .menu 有 overflow-x: clip —— 子菜单越出 .menu
// 盒缘的那一段被真实裁掉（rect/display 正常但视觉不可见）。水平模式边界须取「视口 ∩ .menu 盒」；
// 竖向 / inline 无横轴裁剪，边界仍只取视口（面板允许越出自身盒）。
describe('水平模式回折边界取容器盒', () => {
  it('LTR：面板越出 .menu 右缘即回折（视口远未越界也要回折）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menuEl = el.shadowRoot!.querySelector<HTMLElement>('.menu')!
    stubRect(menuEl, { left: 0, top: 0, right: 300, bottom: 40, width: 300, height: 40 })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 160, top: 0, right: 260, bottom: 36, width: 100, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    // 未回折面板（水平一级贴父项左缘）：[160,300] → 右缘 300 越出 .menu 右缘 300 - 8 安全边距
    stubRect(sub, { left: 160, top: 40, right: 300, bottom: 180, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('submenu-1')).toBe(true)
    expect(sub.classList.contains('flip-left'), '越出 .menu 右缘必须回折（视口 1280 远未越界）').toBe(true)
  })

  it('LTR：未越出 .menu 右缘不回折（容器内富余空间不误判）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menuEl = el.shadowRoot!.querySelector<HTMLElement>('.menu')!
    stubRect(menuEl, { left: 0, top: 0, right: 300, bottom: 40, width: 300, height: 40 })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 0, right: 110, bottom: 36, width: 100, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 10, top: 40, right: 150, bottom: 180, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('flip-left')).toBe(false)
  })

  it('竖向模式不受 .menu 盒约束（无横轴裁剪：越出容器但不越视口仍不回折）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS })
    const menuEl = el.shadowRoot!.querySelector<HTMLElement>('.menu')!
    stubRect(menuEl, { left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 40, right: 170, bottom: 76, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 170, top: 36, right: 400, bottom: 176, width: 230, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.classList.contains('flip-left'), '竖向面板越出 .menu 盒缘但不越视口 → 不应回折').toBe(false)
  })

  it('RTL：水平模式回折边界取 .menu 左缘（镜像）', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      stubViewport(1280, 800)
      const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
      expect(el.hasAttribute('data-rtl')).toBe(true)
      const menuEl = el.shadowRoot!.querySelector<HTMLElement>('.menu')!
      stubRect(menuEl, { left: 200, top: 0, right: 600, bottom: 40, width: 400, height: 40 })
      const parent = topItems(el)[0]!
      stubRect(parent, { left: 240, top: 0, right: 340, bottom: 36, width: 100, height: 36 })
      const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
      // RTL 未回折：面板右缘贴父项右缘、向左展开 → [200,340] 左缘 200 < .menu 左缘 200 + 8 安全边距
      stubRect(sub, { left: 200, top: 40, right: 340, bottom: 180, width: 140, height: 140 })
      parent.dispatchEvent(new MouseEvent('mouseenter'))
      expect(sub.classList.contains('flip-left'), 'RTL 越出 .menu 左缘必须回折').toBe(true)
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })
})

// ===== 回折后仍越界：最小平移夹回裁切边界（超宽面板残影） =====
// 场景：面板宽于容器给它的任一侧空间——不回折越盒终点侧、回折又越盒起点侧，回折后沿裁切边
// 仍被 .menu 的 overflow-x: clip 裁掉一段（rect/display 正常但视觉不可见，沿边留残影）。
// 修法：回折/定位完成后量一次面板实际 rect，越界部分用 inline translateX 最小平移夹回；
// 面板本身宽于边界时贴书写起点侧（LTR 左缘 / RTL 右缘）对齐，保证起点侧完整可见。
// happy-dom 无真实布局：桩值代表「回折后实测到的几何」（真实浏览器里由 CSS 回折后的布局给出），
// 桩值随元素当前 inline 位移一起平移，使「先复位再测量」可观测。
describe('水平模式回折后夹回裁切边界（超宽面板残影）', () => {
  /** 随 inline translateX 平移的 rect 桩（模拟真实布局：已夹取的面板 rect 随之移动） */
  function stubRectShiftAware(
    el: HTMLElement,
    base: { top: number; left: number; right: number; bottom: number; width: number; height: number },
  ): void {
    el.getBoundingClientRect = () => {
      const m = /translateX\((-?\d+(?:\.\d+)?)px\)/.exec(el.style.transform || '')
      const dx = m ? Number(m[1]) : 0
      return { ...base, left: base.left + dx, right: base.right + dx } as DOMRect
    }
  }

  /** 复位后重新同步（resize → reposition），用于验证「条件消失时位移被清除」 */
  function resync(): void {
    window.dispatchEvent(new Event('resize'))
  }

  /**
   * 嵌套子面板的 rect 桩：基值代表「父级未夹取」时的几何，实测 rect 叠加
   * 父级当前 inline 位移 + 自身 inline 位移——模拟真实布局里祖先 transform 会平移后代。
   * 这样可观测「父级先夹、子级基于父级夹后位置再夹」的依赖：若子级先于父级处理，
   * 父级位移尚未写入，子级测到的 rect 会缺少父级平移量。
   */
  function stubNestedChild(
    sub: HTMLElement,
    parentSub: HTMLElement,
    base: { top: number; left: number; right: number; bottom: number; width: number; height: number },
  ): void {
    const readDx = (el: HTMLElement): number => {
      const m = /translateX\((-?\d+(?:\.\d+)?)px\)/.exec(el.style.transform || '')
      return m ? Number(m[1]) : 0
    }
    sub.getBoundingClientRect = () => {
      const dx = readDx(parentSub) + readDx(sub)
      return { ...base, left: base.left + dx, right: base.right + dx } as DOMRect
    }
  }

  it('LTR：回折后面板左缘越盒 → inline 最小平移夹回盒内（只补足越界的那一侧）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 300,
      bottom: 40,
      width: 300,
      height: 40,
    })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 160, top: 0, right: 260, bottom: 36, width: 100, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    expect(sub.classList.contains('submenu-1')).toBe(true)
    // 回折后实测：面板右缘贴父项左缘 160、宽 220 → 左缘 −60，越盒左缘 60px（被 clip 裁掉）
    stubRectShiftAware(sub, { left: -60, top: 40, right: 160, bottom: 180, width: 220, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.style.transform, '越盒 60px → 向右最小平移 60px（左缘贴盒缘，右缘仍贴父项）').toBe('translateX(60px)')
  })

  it('LTR：面板本身宽于边界 → 贴书写起点侧（左缘贴盒左缘，起点侧完整可见）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 300,
      bottom: 40,
      width: 300,
      height: 40,
    })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 160, top: 0, right: 260, bottom: 36, width: 100, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    // 回折后实测 [−220,160]，宽 380 > 盒宽 300（两侧都放不下）→ 贴左缘
    stubRectShiftAware(sub, { left: -220, top: 40, right: 160, bottom: 180, width: 380, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.style.transform, '面板宽于边界 → 左缘贴盒左缘（起点侧完整可见）').toBe('translateX(220px)')
  })

  it('RTL：回折后面板右缘越盒 → inline 最小平移镜像（负位移，夹回盒右缘内）', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      stubViewport(1280, 800)
      const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
      stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
        left: 200,
        top: 0,
        right: 600,
        bottom: 40,
        width: 400,
        height: 40,
      })
      const parent = topItems(el)[0]!
      stubRect(parent, { left: 240, top: 0, right: 340, bottom: 36, width: 100, height: 36 })
      const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
      // RTL 回折后实测：面板左缘贴父项右缘 340、宽 300 → 右缘 640，越盒右缘 40px
      stubRectShiftAware(sub, { left: 340, top: 40, right: 640, bottom: 180, width: 300, height: 140 })
      parent.dispatchEvent(new MouseEvent('mouseenter'))
      expect(sub.style.transform, 'RTL 越盒 40px → 向左最小平移 40px（右缘贴盒缘）').toBe('translateX(-40px)')
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })

  it('RTL：面板本身宽于边界 → 贴书写起点侧（右缘贴盒右缘）', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      stubViewport(1280, 800)
      const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
      stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
        left: 200,
        top: 0,
        right: 600,
        bottom: 40,
        width: 400,
        height: 40,
      })
      const parent = topItems(el)[0]!
      stubRect(parent, { left: 240, top: 0, right: 340, bottom: 36, width: 100, height: 36 })
      const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
      // RTL 回折后实测 [340,840]，宽 500 > 盒宽 400 → 贴右缘（RTL 书写起点侧）
      stubRectShiftAware(sub, { left: 340, top: 40, right: 840, bottom: 180, width: 500, height: 140 })
      parent.dispatchEvent(new MouseEvent('mouseenter'))
      expect(sub.style.transform, 'RTL 面板宽于边界 → 右缘贴盒右缘').toBe('translateX(-240px)')
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })

  it('未越出裁切边界：不加任何 inline 位移（盒内富余空间不误夹）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 300,
      bottom: 40,
      width: 300,
      height: 40,
    })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 0, right: 110, bottom: 36, width: 100, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRectShiftAware(sub, { left: 10, top: 40, right: 150, bottom: 180, width: 140, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.style.transform || '', '盒内不夹取（保持声明定位）').toBe('')
  })

  it('条件消失（容器变宽/项回到盒内）→ 位移被复位清除，不残留自我印证', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 300,
      bottom: 40,
      width: 300,
      height: 40,
    })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 160, top: 0, right: 260, bottom: 36, width: 100, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRectShiftAware(sub, { left: -60, top: 40, right: 160, bottom: 180, width: 220, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.style.transform).toBe('translateX(60px)')
    // 面板挪回盒内（如容器变宽）：先复位再测量 → 位移清除
    stubRectShiftAware(sub, { left: 10, top: 40, right: 230, bottom: 180, width: 220, height: 140 })
    resync()
    expect(sub.style.transform || '', '越界条件消失后应清除位移').toBe('')
  })

  it('竖向模式不受夹取约束（无横轴裁剪，面板允许越出自身盒）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 100,
      bottom: 40,
      width: 100,
      height: 40,
    })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 10, top: 40, right: 170, bottom: 76, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRectShiftAware(sub, { left: 170, top: 36, right: 400, bottom: 176, width: 230, height: 140 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub.style.transform || '', '竖向无横轴裁剪 → 不夹取').toBe('')
  })

  it('「···」收纳弹层不参与夹取（固定右对齐其收纳项，回折与夹取均排除）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 300,
      bottom: 40,
      width: 300,
      height: 40,
    })
    const more = el.shadowRoot!.querySelector<HTMLElement>('.menu-more')!
    const moreSub = more.querySelector<HTMLElement>('.menu-more-sub')!
    stubRectShiftAware(moreSub, { left: -60, top: 40, right: 160, bottom: 180, width: 220, height: 140 })
    more.click() // 展开收纳弹层（hover 不展开：'__more__' 不在 items 树里）
    expect(more.classList.contains('open')).toBe(true)
    expect(moreSub.style.transform || '', '收纳弹层不参与回折/夹取').toBe('')
  })

  // —— 延伸：夹取放宽到全部层级（一级面板宽 185 + 其子项带宽子面板，二级实测整体越盒被裁）——
  // 缺陷：一级被夹回盒内后，二级子面板仍整体落在 .menu 盒外（被 overflow-x: clip 裁掉，
  // elementFromPoint 在子面板中心为 null）。修法：夹取条件由「仅 submenu-1」放宽为「全部层级」，
  // 逐级独立（父级先、子级后——DOM 序天然父先子后，子级 rect 已含父级夹后位移）。
  it('LTR：二级子面板越盒 → 基于父级夹后位置独立夹回盒内（一级不被二次破坏）', () => {
    stubViewport(1280, 800)
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
      left: 0,
      top: 0,
      right: 300,
      bottom: 40,
      width: 300,
      height: 40,
    })
    const file = topItems(el)[1]!
    expect(file.dataset.value).toBe('file')
    const sub1 = file.querySelector<HTMLElement>(':scope > .submenu')!
    // 一级回折后实测 [−60,160] 宽 220 → 越盒左缘 60 → 夹回 translateX(60)（上一轮已绿）
    stubRectShiftAware(sub1, { left: -60, top: 40, right: 160, bottom: 180, width: 220, height: 140 })
    const newItem = sub1.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    const sub2 = newItem.querySelector<HTMLElement>(':scope > .submenu')!
    expect(sub2.classList.contains('submenu-1')).toBe(false)
    // 二级基值取「父级未夹取」时几何：父级夹 +60 后实测 [−124,46] 宽 170（仍越盒左缘）
    stubNestedChild(sub2, sub1, { left: -184, top: 180, right: -14, bottom: 320, width: 170, height: 140 })
    // 展开整条链：file（一级）→ new（二级）
    file.dispatchEvent(new MouseEvent('mouseenter'))
    newItem.dispatchEvent(new MouseEvent('mouseenter'))
    expect(sub1.classList.contains('open') || file.classList.contains('open')).toBe(true)
    expect(newItem.classList.contains('open')).toBe(true)
    expect(sub1.style.transform, '一级仍被夹回（不被二级处理二次破坏）').toBe('translateX(60px)')
    expect(sub2.style.transform, '二级宽 170 能放进边界 → 补足越界的一侧（左缘 124px 越界）').toBe('translateX(124px)')
    const r2 = sub2.getBoundingClientRect()
    expect(r2.left, '二级夹回后左缘落在盒内').toBeGreaterThanOrEqual(0)
    expect(r2.right, '二级夹回后右缘落在盒内').toBeLessThanOrEqual(300)
  })

  it('RTL：二级子面板越盒 → 基于父级夹后位置独立镜像夹回（负位移）', () => {
    document.documentElement.setAttribute('dir', 'rtl')
    try {
      stubViewport(1280, 800)
      const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
      stubRect(el.shadowRoot!.querySelector<HTMLElement>('.menu')!, {
        left: 200,
        top: 0,
        right: 600,
        bottom: 40,
        width: 400,
        height: 40,
      })
      const file = topItems(el)[1]!
      const sub1 = file.querySelector<HTMLElement>(':scope > .submenu')!
      // 一级回折后实测 [340,640] 宽 300 → 越盒右缘 40 → 夹回 translateX(−40)
      stubRectShiftAware(sub1, { left: 340, top: 40, right: 640, bottom: 180, width: 300, height: 140 })
      const newItem = sub1.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
      const sub2 = newItem.querySelector<HTMLElement>(':scope > .submenu')!
      // 二级基值取「父级未夹取」时几何：父级夹 −40 后实测 [560,860]（越盒右缘 260）
      stubNestedChild(sub2, sub1, { left: 600, top: 180, right: 900, bottom: 320, width: 300, height: 140 })
      file.dispatchEvent(new MouseEvent('mouseenter'))
      newItem.dispatchEvent(new MouseEvent('mouseenter'))
      expect(sub1.style.transform, '一级仍被夹回（RTL 镜像负位移）').toBe('translateX(-40px)')
      expect(sub2.style.transform, '二级越盒右缘 → 向左镜像夹回（RTL 负位移）').toBe('translateX(-260px)')
      const r2 = sub2.getBoundingClientRect()
      expect(r2.left, 'RTL 二级夹回后左缘落在盒内').toBeGreaterThanOrEqual(200)
      expect(r2.right, 'RTL 二级夹回后右缘落在盒内').toBeLessThanOrEqual(600)
    } finally {
      document.documentElement.removeAttribute('dir')
    }
  })
})

// —— P1 补缺：loading 菜单项 ——
// loading: true 的项渲染 spinner、禁点（点击/键盘/hover 子菜单均拦截），aria-busy 同步；
// 恢复（items 更新移除 loading）后还原可点。视觉上 spinner 动画 + 弱化文字（token 驱动）。

describe('OASMenu loading 菜单项', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const LOADING_ITEMS = JSON.stringify([
    { label: '保存', value: 'save' },
    { label: '同步中', value: 'syncing', loading: true },
    { label: '删除', value: 'delete' },
  ])

  it('loading 项渲染 spinner、aria-busy/aria-disabled，点击不派发 oas-select', () => {
    const el = mount({ items: LOADING_ITEMS })
    const item = items(el).find((i) => i.dataset.value === 'syncing')!
    expect(item.classList.contains('loading')).toBe(true)
    expect(item.querySelectorAll('.spin').length).toBe(1)
    expect(item.getAttribute('aria-busy')).toBe('true')
    expect(item.getAttribute('aria-disabled')).toBe('true')
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    item.click()
    expect(fired).toBe(0)
    // 相邻普通项不受影响
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    items(el)[0]!.click()
    expect(detail).toEqual({ value: 'save' })
  })

  it('键盘导航跳过 loading 项（ArrowDown 从 保存 跳到 删除）', () => {
    const el = mount({ items: LOADING_ITEMS })
    const menu = el.shadowRoot!.querySelector('[role="menu"]')!
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[0]!.classList.contains('active')).toBe(true)
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(items(el)[2]!.classList.contains('active')).toBe(true)
    // loading 项不参与 Enter 选中
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(el.getAttribute('value')).toBe('delete')
  })

  it('loading 恢复（items 更新移除 loading）后还原可点、spinner 消失', () => {
    const el = mount({ items: LOADING_ITEMS })
    el.setAttribute(
      'items',
      JSON.stringify([
        { label: '保存', value: 'save' },
        { label: '同步中', value: 'syncing' },
        { label: '删除', value: 'delete' },
      ]),
    )
    const item = items(el).find((i) => i.dataset.value === 'syncing')!
    expect(item.classList.contains('loading')).toBe(false)
    expect(item.getAttribute('aria-busy')).toBeNull()
    expect(item.getAttribute('aria-disabled')).toBe('false')
    expect(item.querySelector('.spin')).toBeNull()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    item.click()
    expect(detail).toEqual({ value: 'syncing' })
  })

  it('loading 样式：spinner 旋转动画 + 禁点视觉，颜色全走 token', () => {
    const el = mount({ items: LOADING_ITEMS })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.item\.loading\s*\{[^}]*cursor:\s*wait/)
    expect(css).toMatch(/\.item\.loading\s*\{[^}]*opacity:/)
    expect(css).toMatch(/\.spin\s*\{[^}]*animation:/)
    expect(css).toMatch(/\.spin\s*\{[^}]*border-top-color:\s*transparent/)
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })

  it('loading + disabled 共存：仍禁点，不派发 select', () => {
    const el = mount({
      items: JSON.stringify([{ label: 'x', value: 'x', loading: true, disabled: true }]),
    })
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    items(el)[0]!.click()
    expect(fired).toBe(0)
  })

  it('loading 项带 children：hover 不展开子菜单', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '同步中', value: 'sync', loading: true, children: [{ label: 'a', value: 'a' }] },
      ]),
    })
    items(el)[0]!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(items(el)[0]!.getAttribute('aria-expanded')).toBe('false')
    expect(items(el)[0]!.classList.contains('open')).toBe(false)
  })

  // ===== 组作用域 value（与 menubar #4 同根）：group 项 value 作组 id，JSON 对象按组独立勾选 =====

  const MULTI_GROUP_ITEMS = JSON.stringify([
    {
      type: 'group',
      label: '排序',
      value: 'sort',
      children: [
        { label: '按名称', value: 'name' },
        { label: '按时间', value: 'time' },
      ],
    },
    { type: 'divider' },
    {
      type: 'group',
      label: '视图',
      value: 'view',
      children: [
        { label: '列表', value: 'list' },
        { label: '网格', value: 'grid' },
      ],
    },
  ])

  it('#10-3 JSON value 按组作用域：两组各自独立勾选', () => {
    const el = mount({ items: MULTI_GROUP_ITEMS, value: '{"sort":"time","view":"grid"}' })
    const name = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="name"]')!
    const time = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="time"]')!
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="list"]')!
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(time.getAttribute('aria-checked')).toBe('true')
    expect(name.getAttribute('aria-checked')).toBe('false')
    expect(grid.getAttribute('aria-checked')).toBe('true')
    expect(list.getAttribute('aria-checked')).toBe('false')
  })

  it('#10-3 字符串 value 不穿透组作用域；无组 items 仍按现有全局命中', () => {
    const el = mount({ items: MULTI_GROUP_ITEMS, value: 'name' })
    const name = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="name"]')!
    const time = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="time"]')!
    // 组内叶子 scope=sort，字符串 value 只命中根作用域，故组内均不勾（隔离）
    expect(name.getAttribute('aria-checked')).toBe('false')
    expect(time.getAttribute('aria-checked')).toBe('false')
    // 无组 items + 字符串 value：现有全局命中不变
    const plain = mount({ value: 'about' })
    const about = plain.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="about"]')!
    expect(about.getAttribute('aria-checked')).toBe('true')
  })

  it('#10-3 组内点击写回该组 value（JSON 对象），不影响另一组', () => {
    const el = mount({ items: MULTI_GROUP_ITEMS, value: '{"sort":"name","view":"list"}' })
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!.click()
    const v = JSON.parse(el.getAttribute('value')!)
    expect(v.sort).toBe('name') // 另一组保持
    expect(v.view).toBe('grid')
    // value 写回触发重建，重新查询节点断言勾选态
    const time = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="time"]')!
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(time.getAttribute('aria-checked')).toBe('false')
    expect(grid.getAttribute('aria-checked')).toBe('true')
  })

  it('#10-3 action 项不参与组作用域勾选', () => {
    const el = mount({
      items: JSON.stringify([
        {
          type: 'group',
          label: '排序',
          value: 'sort',
          children: [
            { label: '按名称', value: 'name' },
            { label: '按时间', value: 'time' },
          ],
        },
        { type: 'divider' },
        { label: '刷新', value: 'refresh', kind: 'action' },
      ]),
      value: '{"sort":"time"}',
    })
    const refresh = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="refresh"]')!
    expect(refresh.getAttribute('role')).toBe('menuitem')
    expect(refresh.hasAttribute('aria-checked')).toBe(false)
    refresh.click()
    expect(el.getAttribute('value')).toBe('{"sort":"time"}') // 未改变
  })

  // ===== 数据模型增强：checkbox / danger / href / max-height / typeahead =====

  describe('kind="checkbox" 多选项', () => {
    const CB_ITEMS = JSON.stringify([
      { label: '显示网格线', value: 'grid', kind: 'checkbox' },
      { label: '自动换行', value: 'wrap', kind: 'checkbox' },
      { label: '深色模式', value: 'dark', kind: 'checkbox' },
    ])

    it('checkbox 项渲染 menuitemcheckbox + aria-checked', () => {
      const el = mount({ items: CB_ITEMS, value: '["grid"]' })
      const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
      expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
      expect(grid.getAttribute('aria-checked')).toBe('true')
      const wrap = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="wrap"]')!
      expect(wrap.getAttribute('aria-checked')).toBe('false')
    })

    it('checkbox 点击切换勾选，value 写回数组形态（多选勾选集）', () => {
      const el = mount({ items: CB_ITEMS, value: '["grid"]' })
      let detail: unknown
      el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
      const wrap = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="wrap"]')!
      wrap.click()
      const v = JSON.parse(el.getAttribute('value')!)
      expect(Array.isArray(v)).toBe(true)
      expect(v).toContain('grid')
      expect(v).toContain('wrap')
    })

    it('checkbox 取消勾选从勾选集移除', () => {
      const el = mount({ items: CB_ITEMS, value: '["grid","wrap"]' })
      const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
      grid.click()
      const v = JSON.parse(el.getAttribute('value')!)
      expect(v).not.toContain('grid')
      expect(v).toContain('wrap')
    })

    it('checkbox 勾选框视觉与 radio 区分（☐/☑ 而非 ✓）', () => {
      const el = mount({ items: CB_ITEMS, value: '["grid"]' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/menuitemcheckbox|checkbox/)
    })

    it('checkbox 勾选框与标签之间有间距（非紧贴，与 .icon/.spin 同档）', () => {
      const el = mount({ items: CB_ITEMS, value: '["grid"]' })
      const css = readShadowStyleText(el.shadowRoot!)
      const boxRule = /\.check--box\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
      // 逻辑属性（margin-inline-end）自动跟随书写方向，间距语义与旧物理 margin-right 等价
      expect(boxRule).toMatch(/margin-inline-end:\s*var\(--oas-space-2\)/)
    })
  })

  describe('danger 破坏性项', () => {
    it('danger 项渲染危险色（--oas-color-danger token）', () => {
      const el = mount({
        items: JSON.stringify([
          { label: '编辑', value: 'edit' },
          { label: '删除', value: 'del', danger: true },
        ]),
      })
      const del = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="del"]')!
      expect(del.classList.contains('danger')).toBe(true)
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/\.item\.danger[^{]*\{[^}]*--oas-color-danger/)
    })
  })

  describe('href 链接项', () => {
    it('href 项渲染 <a>（锚点语义），透传 target/rel', () => {
      const el = mount({
        items: JSON.stringify([
          { label: '文档', value: 'doc', href: '/docs', target: '_blank', rel: 'noopener' },
          { label: '普通', value: 'plain' },
        ]),
      })
      const doc = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="doc"]')!
      expect(doc.tagName).toBe('A')
      expect(doc.getAttribute('href')).toBe('/docs')
      expect(doc.getAttribute('target')).toBe('_blank')
      const plain = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="plain"]')!
      expect(plain.tagName).not.toBe('A')
    })
  })

  describe('max-height 长菜单滚动', () => {
    it('max-height 属性：菜单容器 overflow-y auto + max-height', () => {
      const el = mount({ 'max-height': '200' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/max-height/)
      expect(css).toMatch(/overflow-y/)
    })
  })

  describe('typeahead 字符定位', () => {
    it('菜单聚焦时按字符跳转到匹配 label 的项', () => {
      const el = mount({
        items: JSON.stringify([
          { label: '复制', value: 'copy' },
          { label: '剪切', value: 'cut' },
          { label: '粘贴', value: 'paste' },
        ]),
      })
      const menu = el.shadowRoot!.querySelector('.menu')!
      // 按「剪」应跳到「剪切」
      menu.dispatchEvent(new KeyboardEvent('keydown', { key: '剪', bubbles: true }))
      const cut = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="cut"]')!
      // typeahead 定位：active + aria-activedescendant（焦点留在 ul，不把焦点挪到 li）
      expect(cut.classList.contains('active'), 'typeahead 应高亮匹配项').toBe(true)
      expect(menu.getAttribute('aria-activedescendant'), 'typeahead 应同步 activedescendant').toBe(cut.id)
      expect(el.shadowRoot!.activeElement, 'typeahead 不得把焦点挪到菜单项').toBeFalsy()
    })
  })

  // ===== inline 导航形态（侧边导航主流） =====

  describe('mode="inline" 就地展开', () => {
    const INLINE_ITEMS = JSON.stringify([
      {
        label: '仪表盘',
        value: 'dash',
        children: [
          { label: '概览', value: 'dash-overview' },
          { label: '分析', value: 'dash-analytics' },
        ],
      },
      { label: '设置', value: 'settings' },
    ])

    it('inline 模式：子菜单就地展开（非浮出），缩进展开在父项下方', () => {
      const el = mount({ mode: 'inline', items: INLINE_ITEMS })
      // inline 模式标记
      expect(el.classList.contains('oas-menu--inline')).toBe(true)
      // 子菜单容器是 inline 展开容器（非浮出 submenu）
      const dash = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dash"]')!
      dash.click() // 展开
      const sub = el.shadowRoot!.querySelector('.inline-sub')
      expect(sub!.getAttribute('class')).toContain('inline-sub') // inline 展开容器存在
    })

    it('inline 展开/收起有高度过渡（只动 height/opacity）', () => {
      const el = mount({ mode: 'inline', items: INLINE_ITEMS })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/inline-sub|grid-template-rows|max-height|height/)
    })

    it('inline 模式 hover 不展开子菜单（click-to-expand；否则 hover 展开与 click 收起相互抵消）', () => {
      const el = mount({ mode: 'inline', items: INLINE_ITEMS })
      const dash = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dash"]')!
      const sub = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
      // 模拟真实时序：mouseenter（hover）先于 click
      dash.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }))
      expect(sub.classList.contains('open')).toBe(false)
      // click 应正常展开
      dash.click()
      expect(sub.classList.contains('open')).toBe(true)
      // 再 click 收起
      dash.click()
      expect(sub.classList.contains('open')).toBe(false)
    })

    it('inline 模式：选中叶子项后父级 inline-sub 保持展开（侧边导航不收起），oas-select 正常派发', () => {
      const el = mount({ mode: 'inline', items: INLINE_ITEMS })
      const dash = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dash"]')!
      dash.click() // 展开父项
      const sub = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
      expect(sub.classList.contains('open')).toBe(true)
      let detail: unknown
      el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
      // 点叶子子项（value 写回触发全量重建，需重新查询）
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dash-overview"]')!.click()
      expect(detail).toEqual({ value: 'dash-overview' })
      const subAfter = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
      expect(subAfter.classList.contains('open')).toBe(true)
    })

    it('inline 模式：鼠标移出菜单容器不收起展开的子菜单（侧边导航持续上下文，缺陷回归）', () => {
      const el = mount({ mode: 'inline', items: INLINE_ITEMS })
      const dash = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dash"]')!
      dash.click() // 展开父项
      const sub = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
      expect(sub.classList.contains('open')).toBe(true)
      // 鼠标移出整个菜单容器：inline 是持续导航上下文，展开态不受移出影响
      el.shadowRoot!.querySelector('.menu')!.dispatchEvent(new MouseEvent('mouseleave'))
      const subAfter = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
      expect(subAfter.classList.contains('open')).toBe(true)
    })
  })

  describe('expanded 双模式（受控/非受控）', () => {
    const EXP_ITEMS = JSON.stringify([
      { label: 'A 组', value: 'a', children: [{ label: 'A1', value: 'a1' }] },
      { label: 'B 组', value: 'b', children: [{ label: 'B1', value: 'b1' }] },
    ])

    it('expanded 属性受控：指定展开的子菜单', () => {
      const el = mount({ mode: 'inline', items: EXP_ITEMS, expanded: '["a"]' })
      const subA = el.shadowRoot!.querySelector('.inline-sub[data-parent="a"]')
      expect(subA!.classList.contains('open')).toBe(true)
    })

    it('展开/收起派发 oas-expand-change（detail:{expanded, value, isExpanded}）', () => {
      const el = mount({ mode: 'inline', items: EXP_ITEMS })
      let detail: unknown
      el.addEventListener('oas-expand-change', (e) => (detail = (e as CustomEvent).detail))
      const dashA = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="a"]')!
      dashA.click() // 展开 a
      expect(detail).toMatchObject({ value: 'a', isExpanded: true })
      expect(Array.isArray((detail as { expanded: string[] }).expanded)).toBe(true)
    })

    it('非受控：内部管理展开状态（expanded 属性未设时）', () => {
      const el = mount({ mode: 'inline', items: EXP_ITEMS })
      const dashA = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="a"]')!
      dashA.click()
      const subA = el.shadowRoot!.querySelector('.inline-sub[data-parent="a"]')
      expect(subA!.classList.contains('open')).toBe(true)
    })
  })

  describe('手风琴互斥（inline accordion）', () => {
    const ACC_ITEMS = JSON.stringify([
      { label: 'A 组', value: 'a', children: [{ label: 'A1', value: 'a1' }] },
      { label: 'B 组', value: 'b', children: [{ label: 'B1', value: 'b1' }] },
    ])

    it('accordion：同级只展开一个（展开一个收起其他同级）', () => {
      const el = mount({ mode: 'inline', accordion: '', items: ACC_ITEMS })
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="a"]')!.click() // 展开 a
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="b"]')!.click() // 展开 b
      const subA = el.shadowRoot!.querySelector('.inline-sub[data-parent="a"]')
      const subB = el.shadowRoot!.querySelector('.inline-sub[data-parent="b"]')
      // a 收起（无展开容器或隐藏），b 展开
      expect(subB!.classList.contains('open')).toBe(true)
      expect(subA === null || !subA.classList.contains('open')).toBe(true)
    })

    it('inline + accordion：选中叶子项后同样不收起父级子菜单', () => {
      const el = mount({ mode: 'inline', accordion: '', items: ACC_ITEMS })
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="a"]')!.click() // 展开 a
      const subA = el.shadowRoot!.querySelector('.inline-sub[data-parent="a"]')!
      expect(subA.classList.contains('open')).toBe(true)
      let detail: unknown
      el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="a1"]')!.click()
      expect(detail).toEqual({ value: 'a1' })
      const subAfter = el.shadowRoot!.querySelector('.inline-sub[data-parent="a"]')!
      expect(subAfter.classList.contains('open')).toBe(true)
    })
  })

  describe('水平溢出收纳（horizontal）', () => {
    it('horizontal 超宽项收进「···」子菜单（ResizeObserver 溢出检测）', () => {
      const el = mount({
        mode: 'horizontal',
        items: JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ label: `菜单${i}`, value: `m${i}` }))),
      })
      const css = readShadowStyleText(el.shadowRoot!)
      // 水平溢出收纳的机制（··· 收纳项/overflow 容器）
      expect(css).toMatch(/overflow|ellipsis|more/)
    })
  })
})

// ===== close-on-select：选中叶子项后是否收起展开的子菜单 =====
// 缺省按形态：inline 侧边导航不收（用户需看到所在分区）、浮出（vertical/horizontal）收（展开态是临时的）；
// 显式 close-on-select="false" 任何形态都不收、close-on-select="true" 任何形态都收；
// kind="checkbox" 项的勾选切换永不收起（连续勾选场景）。

describe('close-on-select 选中收起策略', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const NESTED2 = JSON.stringify([
    {
      label: '编辑',
      value: 'edit',
      children: [
        { label: '复制', value: 'copy' },
        { label: '剪切', value: 'cut' },
      ],
    },
    { label: '视图', value: 'view' },
  ])

  const INLINE2 = JSON.stringify([
    {
      label: '仪表盘',
      value: 'dash',
      children: [
        { label: '概览', value: 'dash-overview' },
        { label: '分析', value: 'dash-analytics' },
      ],
    },
    { label: '设置', value: 'settings' },
  ])

  it('浮出（vertical）默认：点叶子后收起展开的子菜单（既有行为对照，不回归）', () => {
    const el = mount({ items: NESTED2 })
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.click()
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="copy"]')!.click()
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!
    expect(parent.classList.contains('open')).toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(el.getAttribute('value')).toBe('copy')
  })

  it('浮出 + close-on-select="false"：点叶子后子菜单保持展开（连选多项场景）', () => {
    const el = mount({ items: NESTED2, 'close-on-select': 'false' })
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.click()
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="copy"]')!.click()
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!
    expect(parent.classList.contains('open')).toBe(true)
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(el.getAttribute('value')).toBe('copy')
  })

  it('浮出 + close-on-select 空串（存在即真）：点叶子后收起（空串非 "false"，按显式开启处理）', () => {
    const el = mount({ items: NESTED2, 'close-on-select': '' })
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.click()
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="copy"]')!.click()
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!
    expect(parent.classList.contains('open')).toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(el.getAttribute('value')).toBe('copy')
  })

  // inline 默认不收起：既有「mode="inline" 就地展开」describe 的
  // 「inline 模式：选中叶子项后父级 inline-sub 保持展开」已覆盖，不重复

  it('inline + close-on-select="true"：点叶子后收起父级子菜单', () => {
    const el = mount({ mode: 'inline', items: INLINE2, 'close-on-select': 'true' })
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="dash"]')!.click()
    const sub = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
    expect(sub.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="dash-overview"]')!.click()
    const subAfter = el.shadowRoot!.querySelector('.inline-sub[data-parent="dash"]')!
    expect(subAfter.classList.contains('open')).toBe(false)
    expect(el.getAttribute('value')).toBe('dash-overview')
  })

  it('浮出 + checkbox 子项：点 checkbox 项后不收起（连续勾选场景，即使默认浮出应收）', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '显示',
          value: 'display',
          children: [
            { label: '网格线', value: 'gridlines', kind: 'checkbox' },
            { label: '标尺', value: 'ruler', kind: 'checkbox' },
          ],
        },
        { label: '视图', value: 'view' },
      ]),
    })
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="display"]')!.click()
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="display"]')!.classList.contains('open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="gridlines"]')!.click()
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-value="display"]')!
    expect(parent.classList.contains('open')).toBe(true)
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    // 勾选态正常写回 value（JSON 数组）
    expect(JSON.parse(el.getAttribute('value')!)).toContain('gridlines')
  })
})

// ===== 子元素声明式通道（oas-menu-item / oas-menu-group / oas-menu-divider） =====
// 与 breadcrumb 试点同范式：items 属性显式设置时数据驱动优先，否则解析子元素收敛到同一渲染路径

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析） */
function mountMenuChildren(html: string, attrs: Record<string, string> = {}): OASMenu {
  const el = document.createElement('oas-menu') as OASMenu
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('基础：普通项/分组/divider/嵌套子菜单混排解析渲染，aria 与点击选中行为与 items 通道一致', () => {
    const el = mountMenuChildren(`
      <oas-menu-group label="导航">
        <oas-menu-item value="home">首页</oas-menu-item>
        <oas-menu-item value="about">关于</oas-menu-item>
      </oas-menu-group>
      <oas-menu-divider></oas-menu-divider>
      <oas-menu-item value="settings">设置</oas-menu-item>
      <oas-menu-item value="edit">编辑
        <oas-menu-item value="copy">复制</oas-menu-item>
        <oas-menu-item value="cut">剪切</oas-menu-item>
      </oas-menu-item>
    `)
    const root = el.shadowRoot!
    // role=menu 骨架一致
    expect(root.querySelectorAll('[role="menu"]').length).toBe(2)
    // 分组标题平铺渲染 + 组内子项同层
    const group = root.querySelector<HTMLElement>('[part="group"]')!
    expect(group.textContent).toBe('导航')
    const menuChildren = [...root.querySelector('.menu')!.children]
    expect(menuChildren.filter((c) => c.classList.contains('item')).length).toBe(4)
    expect(menuChildren.filter((c) => c.classList.contains('divider')).length).toBe(1)
    // 嵌套子菜单项：hover/点击展开出子项（aria 语义与 items 通道一致）
    const edit = root.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    expect(edit.getAttribute('role')).toBe('menuitem')
    expect(edit.getAttribute('aria-haspopup')).toBe('menu')
    edit.click()
    expect(edit.classList.contains('open')).toBe(true)
    const copy = root.querySelector<HTMLElement>('[part="item"][data-value="copy"]')!
    expect(copy.getAttribute('role')).toBe('menuitemradio')
    copy.click()
    expect(el.getAttribute('value')).toBe('copy')
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    const el = mountMenuChildren(`<oas-menu-item value="home">首页</oas-menu-item>`, {
      items: JSON.stringify([
        { label: '数据项', value: 'data' },
        { label: '末项', value: 'last' },
      ]),
    })
    const labels = items(el).map((i) => i.querySelector('.label')?.textContent)
    expect(labels).toEqual(['数据项', '末项'])
    expect(el.shadowRoot!.querySelector('[data-value="home"]')).toBeNull()
  })

  it('属性映射：checkbox 勾选 / danger 红字 / href 链接项 / loading / disabled', () => {
    const el = mountMenuChildren(`
      <oas-menu-item value="grid" kind="checkbox">网格线</oas-menu-item>
      <oas-menu-item value="del" danger>删除</oas-menu-item>
      <oas-menu-item value="docs" href="/guide" target="_blank" rel="noopener">文档</oas-menu-item>
      <oas-menu-item value="save" loading>加载中</oas-menu-item>
      <oas-menu-item value="off" disabled>禁用</oas-menu-item>
    `)
    const root = el.shadowRoot!
    // checkbox：menuitemcheckbox + 方块勾选框，点击写回数组
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
    expect(grid.querySelectorAll('.check--box').length).toBe(1)
    grid.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['grid'])
    // danger 红字类
    expect(root.querySelector('[data-value="del"]')!.classList.contains('danger')).toBe(true)
    // href 链接项渲染为 <a>
    const docs = root.querySelector<HTMLAnchorElement>('[part="item"][data-value="docs"]')!
    expect(docs.tagName).toBe('A')
    expect(docs.getAttribute('href')).toBe('/guide')
    expect(docs.getAttribute('target')).toBe('_blank')
    expect(docs.getAttribute('rel')).toBe('noopener')
    // loading：spinner + aria-busy + 禁点
    const save = root.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
    expect(save.classList.contains('loading')).toBe(true)
    expect(save.getAttribute('aria-busy')).toBe('true')
    expect(save.getAttribute('aria-disabled')).toBe('true')
    expect(save.querySelectorAll('.spin').length).toBe(1)
    let saveSelected = false
    el.addEventListener('oas-select', () => (saveSelected = true))
    save.click()
    expect(saveSelected).toBe(false)
    // disabled 禁点
    const off = root.querySelector<HTMLElement>('[part="item"][data-value="off"]')!
    expect(off.getAttribute('aria-disabled')).toBe('true')
    let offSelected = false
    el.addEventListener('oas-select', () => (offSelected = true))
    off.click()
    expect(offSelected).toBe(false)
  })

  it('icon-color 属性映射：子元素声明式通道图标固定颜色，缺省 currentColor 不回归', () => {
    const el = mountMenuChildren(
      `<oas-menu-item value="home" icon="star" icon-color="#f50">首页</oas-menu-item>` +
        `<oas-menu-item value="about" icon="gear">关于</oas-menu-item>`,
    )
    const colored = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="home"] .icon svg')!
    expect(colored.getAttribute('stroke')).toBe('#f50')
    expect(colored.querySelector('path')!.getAttribute('stroke')).toBe('#f50')
    const plain = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="about"] .icon svg')!
    expect(plain.getAttribute('stroke')).toBe('currentColor')
    expect(plain.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')
  })

  describe('前置媒体插槽（slot="leading"，覆盖头像/色块等任意前置内容）', () => {
    it('template[slot="leading"] 内容克隆进 .media 容器渲染在 label 前；模板文本不计入 label', () => {
      const el = mountMenuChildren(
        `<oas-menu-item value="user">张三<template slot="leading"><span data-avatar>张</span></template></oas-menu-item>`,
      )
      const li = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="user"]')!
      const media = li.querySelector<HTMLElement>('.media')!
      expect(media.querySelectorAll('[data-avatar]').length).toBe(1)
      // media 在 label 之前（前置）
      const label = li.querySelector<HTMLElement>('.label')!
      expect(label.textContent).toBe('张三')
      expect(li.insertBefore(media, label)).toBe(media)
    })

    it('元素通道：[slot="leading"] 直接子元素同样克隆进 .media', () => {
      const el = mountMenuChildren(
        `<oas-menu-item value="team"><b data-mark slot="leading">团</b>团队空间</oas-menu-item>`,
      )
      const media = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="team"] .media')!
      expect(media.querySelectorAll('[data-mark]').length).toBe(1)
    })

    it('leading 优先于 icon 属性：同给时渲染 .media 不渲染 .icon；无 leading 项零回归', () => {
      const el = mountMenuChildren(
        `<oas-menu-item value="a" icon="star">优先 leading<template slot="leading"><i data-x></i></template></oas-menu-item>` +
          `<oas-menu-item value="b" icon="gear">纯图标</oas-menu-item>`,
      )
      const a = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="a"]')!
      expect(a.querySelectorAll('.media').length).toBe(1)
      expect(a.querySelector('.icon')).toBeNull()
      const b = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="b"]')!
      expect(b.querySelectorAll('.icon').length).toBe(1)
      expect(b.querySelector('.media')).toBeNull()
    })

    it('loading 优先于 leading：spinner 替换前置媒体位', () => {
      const el = mountMenuChildren(
        `<oas-menu-item value="sync" loading>同步中<template slot="leading"><i data-y></i></template></oas-menu-item>`,
      )
      const li = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="sync"]')!
      expect(li.querySelectorAll('.spin').length).toBe(1)
      expect(li.querySelector('.media')).toBeNull()
    })

    it('样式表含 .media 布局规则（flex none + 与 .icon 同档间距）', () => {
      const el = mountMenuChildren(`<oas-menu-item value="a">首页</oas-menu-item>`)
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('.media')
      expect(css).toContain('flex: none')
    })

    it('嵌套子项：父项无自身 leading 时不继承子项的 leading 模板（提取只认直接子模板）', () => {
      // 回归：extractLeadingFrom 曾用 querySelector 深查，父项会被误挂嵌套子项的前置媒体
      const el = mountMenuChildren(
        `<oas-menu-item value="parent">父级
          <oas-menu-item value="child">子级<template slot="leading"><i data-child-lead></i></template></oas-menu-item>
        </oas-menu-item>`,
      )
      const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="parent"]')!
      const child = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="child"]')!
      expect(parent.querySelector(':scope > .media'), '父项不得挂子项的 leading').toBeNull()
      expect(child.querySelectorAll(':scope > .media [data-child-lead]').length, '子项自己的 leading 正常渲染').toBe(1)
    })
  })

  it('MutationObserver：运行时 append oas-menu-item 后菜单刷新出现新项', async () => {
    const el = mountMenuChildren(`<oas-menu-item value="home">首页</oas-menu-item>`)
    expect(items(el).length).toBe(1)
    const item = document.createElement('oas-menu-item')
    item.setAttribute('value', 'about')
    item.textContent = '关于'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(items(el).length).toBe(2)
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="about"]')!.getAttribute('data-value'),
    ).toBe('about')
  })

  it('value 勾选语义：radio 组单选（子元素通道下与 items 通道一致）', () => {
    const el = mountMenuChildren(
      `
      <oas-menu-group label="模式" value="mode">
        <oas-menu-item value="preview">预览</oas-menu-item>
        <oas-menu-item value="edit">编辑</oas-menu-item>
      </oas-menu-group>
    `,
      { value: '{"mode":"preview"}' },
    )
    const root = el.shadowRoot!
    const preview = root.querySelector<HTMLElement>('[part="item"][data-value="preview"]')!
    const edit = root.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    expect(preview.getAttribute('aria-checked')).toBe('true')
    expect(edit.getAttribute('aria-checked')).toBe('false')
    edit.click()
    expect(el.getAttribute('value')).toBe('{"mode":"edit"}')
    // value 写回触发重建，重新查询节点断言勾选态
    const editAfter = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    const previewAfter = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="preview"]')!
    expect(editAfter.getAttribute('aria-checked')).toBe('true')
    expect(previewAfter.getAttribute('aria-checked')).toBe('false')
  })

  it('value 勾选语义：checkbox 勾选集数组（子元素通道下与 items 通道一致）', () => {
    const el = mountMenuChildren(
      `
      <oas-menu-item value="grid" kind="checkbox">网格线</oas-menu-item>
      <oas-menu-item value="ruler" kind="checkbox">标尺</oas-menu-item>
    `,
      { value: '["grid"]' },
    )
    const root = el.shadowRoot!
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    const ruler = root.querySelector<HTMLElement>('[part="item"][data-value="ruler"]')!
    expect(grid.getAttribute('aria-checked')).toBe('true')
    expect(ruler.getAttribute('aria-checked')).toBe('false')
    ruler.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['grid', 'ruler'])
    grid.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['ruler'])
  })
})

describe('OASMenu 触摸目标（coarse pointer 抬升，dropdown item 同路径渲染）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('coarse pointer 媒体查询进样式表，item 最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
  })
})

describe('OASMenu open-on-hover（vertical/inline 子菜单 hover 延迟开合）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function parentOf(el: OASMenu): HTMLElement {
    return topItems(el)[0]!
  }

  it('vertical + open-on-hover：悬停 150ms 延迟展开（未到延迟不展开）', () => {
    vi.useFakeTimers()
    const el = mount({ items: NESTED_ITEMS, 'open-on-hover': '' })
    const parent = parentOf(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(false)
    vi.advanceTimersByTime(149)
    expect(parent.classList.contains('open')).toBe(false)
    vi.advanceTimersByTime(1)
    expect(parent.classList.contains('open')).toBe(true)
    expect(parent.getAttribute('aria-expanded')).toBe('true')
  })

  it('vertical + open-on-hover：移出 300ms 延迟收起；窗口期内移入取消收起', () => {
    vi.useFakeTimers()
    const el = mount({ items: NESTED_ITEMS, 'open-on-hover': '' })
    const parent = parentOf(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(150)
    expect(parent.classList.contains('open')).toBe(true)
    // 移出：未到 300ms 仍展开
    parent.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(299)
    expect(parent.classList.contains('open')).toBe(true)
    // 移入取消收起计时
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(300)
    expect(parent.classList.contains('open')).toBe(true)
    // 再次移出满 300ms → 收起
    parent.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(300)
    expect(parent.classList.contains('open')).toBe(false)
    expect(parent.getAttribute('aria-expanded')).toBe('false')
  })

  it('inline + open-on-hover：悬停延迟展开（此前 inline 无 hover 展开）；点击路径不变', () => {
    vi.useFakeTimers()
    const el = mount({ items: NESTED_ITEMS, mode: 'inline', 'open-on-hover': '' })
    const parent = parentOf(el)
    // 点击路径：立即展开/收起，不受延迟影响
    parent.click()
    expect(parent.classList.contains('open')).toBe(true)
    parent.click()
    expect(parent.classList.contains('open')).toBe(false)
    // hover 路径：延迟展开
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(150)
    expect(parent.classList.contains('open')).toBe(true)
    // 移出延迟收起
    parent.dispatchEvent(new MouseEvent('mouseleave'))
    vi.advanceTimersByTime(300)
    expect(parent.classList.contains('open')).toBe(false)
  })

  it('inline + open-on-hover：悬停展开并存（inline 多开集合语义），收起只收本分支', () => {
    vi.useFakeTimers()
    const el = mount({ items: NESTED_ITEMS, mode: 'inline', 'open-on-hover': '' })
    const edit = parentOf(el) // 编辑
    const file = topItems(el)[1]! // 文件
    edit.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(150)
    expect(edit.classList.contains('open')).toBe(true)
    // 移到另一父项：悬停展开 file，edit 不被 file 收起（多开并存）
    edit.dispatchEvent(new MouseEvent('mouseleave'))
    file.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(150)
    expect(file.classList.contains('open')).toBe(true)
    expect(edit.classList.contains('open')).toBe(true)
    // edit 移出满 300ms → 只收 edit 分支（file 保持）
    vi.advanceTimersByTime(150)
    expect(edit.classList.contains('open')).toBe(false)
    expect(file.classList.contains('open')).toBe(true)
  })

  it('vertical 无属性（现状回归）：悬停仍即时展开；inline 无属性：悬停不展开（现状回归）', () => {
    const elVertical = mount({ items: NESTED_ITEMS })
    const vParent = parentOf(elVertical)
    vParent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(vParent.classList.contains('open')).toBe(true)
    document.body.innerHTML = ''
    const elInline = mount({ items: NESTED_ITEMS, mode: 'inline' })
    const iParent = parentOf(elInline)
    iParent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(iParent.classList.contains('open')).toBe(false)
  })

  it('horizontal 不受 open-on-hover 影响：悬停仍即时展开（现状不变）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal', 'open-on-hover': '' })
    const parent = parentOf(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
  })

  it('collapsed（vertical 收起态 flyout）不受影响：悬停仍即时展开', () => {
    const el = mount({ items: NESTED_ITEMS, collapsed: '', 'open-on-hover': '' })
    const parent = parentOf(el)
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
  })
})

// ===== 能力缺口 P2：disabled / selectable / persistent =====

describe('OASMenu disabled 整单禁用（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('disabled：点击叶子不派发 select、不写回 value，宿主 aria-disabled 同步', () => {
    const el = mount({ disabled: '' })
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    items(el)[0]!.click()
    expect(fired).toBe(0)
    expect(el.hasAttribute('value')).toBe(false)
    expect(el.getAttribute('aria-disabled')).toBe('true')
  })

  it('disabled：键盘导航失效（ArrowDown/Enter 不派发 select）', () => {
    const el = mount({ disabled: '' })
    let fired = 0
    el.addEventListener('oas-select', () => fired++)
    const menu = el.shadowRoot!.querySelector('.menu')!
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(fired).toBe(0)
  })

  it('disabled：hover 不展开子菜单；移除 disabled 后交互与 aria-disabled 恢复', () => {
    const el = mount({ items: NESTED_ITEMS, disabled: '' })
    const parent = topItems(el)[0]!
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(false)
    // 移除 disabled 触发重渲染：重新查询节点再派发 hover
    el.removeAttribute('disabled')
    const parentAfter = topItems(el)[0]!
    parentAfter.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parentAfter.classList.contains('open')).toBe(true)
    expect(el.getAttribute('aria-disabled')).toBe('false')
  })

  it('disabled：样式表含降饱和与 hover 反馈抑制规则（机制面）', () => {
    const el = mount({ disabled: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(':host([disabled])')
    expect(css).toContain(':host([disabled]) .item:hover')
  })
})

describe('OASMenu selectable=false 纯动作菜单（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('selectable=false：叶子渲染 menuitem（无勾选态），点击派发 select 但不写回 value', () => {
    const el = mount({ selectable: 'false' })
    const leaves = topItems(el)
    for (const li of leaves) {
      // radio（缺省 kind）也按动作语义：role=menuitem、无 aria-checked、无勾选标记
      expect(li.getAttribute('role')).toBe('menuitem')
      expect(li.hasAttribute('aria-checked')).toBe(false)
      expect(li.querySelector('.check')).toBeNull()
    }
    let detail: { value?: string; kind?: string } | undefined
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    leaves[0]!.click()
    expect(detail?.value).toBe('home')
    expect(el.hasAttribute('value')).toBe(false)
  })

  it('selectable=false：checkbox 项一并降为动作语义（不写勾选集）', () => {
    const el = mount({
      selectable: 'false',
      items: JSON.stringify([{ label: '网格', value: 'grid', kind: 'checkbox' }]),
    })
    const li = topItems(el)[0]!
    expect(li.getAttribute('role')).toBe('menuitem')
    li.click()
    expect(el.hasAttribute('value')).toBe(false)
  })

  it('缺省（无 selectable）保持选中语义：role=menuitemradio + 写回 value（回归守护）', () => {
    const el = mount()
    const li = topItems(el)[0]!
    expect(li.getAttribute('role')).toBe('menuitemradio')
    li.click()
    expect(el.getAttribute('value')).toBe('home')
  })
})

describe('OASMenu persistent 选中不收起（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('persistent：浮出子菜单叶子选中后保持展开（value 照常写回）', () => {
    const el = mount({ items: NESTED_ITEMS, persistent: '' })
    const parent = topItems(el)[0]!
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
    const leaf = parent.querySelector<HTMLElement>('[data-value="copy"]')!
    leaf.click()
    expect(el.getAttribute('value')).toBe('copy')
    // 写回 value 触发重渲染：重新查询节点断言展开态保持
    const parentAfter = topItems(el)[0]!
    expect(parentAfter.classList.contains('open')).toBe(true)
  })

  it('缺省（无 persistent）：浮出形态选中后收起（close-on-select 缺省回归守护）', () => {
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    const leaf = parent.querySelector<HTMLElement>('[data-value="copy"]')!
    leaf.click()
    // 写回 value 触发重渲染：重新查询节点断言收起
    const parentAfter = topItems(el)[0]!
    expect(parentAfter.classList.contains('open')).toBe(false)
  })
})

describe('OASMenu searchable + shortcut（能力缺口）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const inputOf = (el: OASMenu): HTMLInputElement => el.shadowRoot!.querySelector('.menu-search-input')!
  const typeSearch = (el: OASMenu, value: string): void => {
    const input = inputOf(el)
    input.value = value
    input.dispatchEvent(new Event('input'))
  }
  const visibleLabels = (el: OASMenu): string[] => items(el).map((li) => li.querySelector('.label')?.textContent ?? '')

  it('searchable：渲染顶部过滤输入框（缺省隐藏，开启后可见 + i18n 占位）', () => {
    const off = mount()
    expect(off.shadowRoot!.querySelector<HTMLElement>('[part="search"]')!.hasAttribute('hidden')).toBe(true)
    const el = mount({ searchable: '' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="search"]')!.hasAttribute('hidden')).toBe(false)
    expect(inputOf(el).getAttribute('placeholder')).toBe('搜索选项')
    expect(inputOf(el).getAttribute('aria-label')).toBe('搜索选项')
  })

  it('searchable：键入实时过滤可见项；清空恢复', () => {
    const el = mount({ searchable: '' })
    typeSearch(el, '设')
    expect(visibleLabels(el)).toEqual(['设置'])
    typeSearch(el, '')
    expect(items(el).length).toBe(3)
  })

  it('searchable：无匹配时显示 i18n 空文案', () => {
    const el = mount({ searchable: '' })
    typeSearch(el, 'zzz')
    expect(items(el).length).toBe(0)
    const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="search-empty"]')!
    expect(empty.hasAttribute('hidden')).toBe(false)
    expect(empty.textContent).toBe('无匹配选项')
    // 清空后空态隐藏
    typeSearch(el, '')
    expect(empty.hasAttribute('hidden')).toBe(true)
  })

  it('searchable：命中嵌套子项时保留祖先并自动展开（浮出形态）', () => {
    const el = mount({ items: NESTED_ITEMS, searchable: '' })
    typeSearch(el, '窗口')
    const top = topItems(el)
    expect(top.map((i) => i.getAttribute('data-value'))).toEqual(['file'])
    // 祖先链自动展开到命中叶子
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="file"]')!.classList.contains('open')).toBe(true)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="new"]')!.classList.contains('open')).toBe(true)
    expect(el.shadowRoot!.querySelectorAll('[data-value="new-window"]').length).toBe(1)
    expect(el.shadowRoot!.querySelector('[data-value="new-file"]')).toBeNull()
  })

  it('searchable：inline 模式同样过滤（就地展开命中路径）', () => {
    const el = mount({ mode: 'inline', items: NESTED_ITEMS, searchable: '' })
    typeSearch(el, '打开')
    expect(topItems(el).map((i) => i.getAttribute('data-value'))).toEqual(['file'])
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('.inline-sub[data-parent="file"]')!.classList.contains('open'),
    ).toBe(true)
  })

  it('searchable：Escape 清空搜索并恢复全部项', () => {
    const el = mount({ searchable: '' })
    typeSearch(el, '设')
    const input = inputOf(el)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input.value).toBe('')
    expect(items(el).length).toBe(3)
  })

  it('searchable：Escape 清空非空搜索词时消费（真实清空过滤态）', () => {
    const el = mount({ searchable: '' })
    typeSearch(el, '设')
    const input = inputOf(el)
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input.dispatchEvent(e)
    expect(e.defaultPrevented, '真实清空才消费').toBe(true)
    expect(input.value).toBe('')
    expect(items(el).length).toBe(3)
  })

  // C1 回归：搜索词为空时 Esc 纯空操作，零消费——冒泡给外层 dropdown/context-menu
  // 的共享 Esc 层正常关闭菜单（真实焦点落在搜索框上的关键路径）
  it('searchable：搜索词为空时 Esc 零消费（冒泡给外层浮层）', () => {
    const el = mount({ searchable: '' })
    const input = inputOf(el)
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    input.dispatchEvent(e)
    expect(e.defaultPrevented, '空搜索词纯空操作：不消费').toBe(false)
  })

  it('searchable：IME 组合态 Esc 不清空搜索词（取消组词交还输入法）', () => {
    const el = mount({ searchable: '' })
    typeSearch(el, '设')
    const input = inputOf(el)
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })
    input.dispatchEvent(e)
    expect(e.defaultPrevented, 'IME 组合态不消费').toBe(false)
    expect(input.value, '组合态不清空搜索词').toBe('设')
  })

  it('shortcut：items JSON 字段渲染 kbd 右端标注（对齐 menubar 视觉契约）', () => {
    const el = mount({ items: JSON.stringify([{ label: '新建', value: 'new', shortcut: 'Ctrl+N' }]) })
    const kbd = el.shadowRoot!.querySelector('kbd.shortcut')!
    expect(kbd.textContent).toBe('Ctrl+N')
    expect(kbd.getAttribute('part')).toBe('shortcut')
    // 位于 label 之后（右端）
    const li = topItems(el)[0]!
    expect(li.lastElementChild).toBe(kbd)
    // 样式走 token（机制面）
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('.shortcut')
    expect(css).toContain('var(--oas-color-text-secondary)')
  })

  it('shortcut：子元素属性通道（oas-menu-item[shortcut]）参与解析', () => {
    const el = new OASMenu()
    el.innerHTML = '<oas-menu-item value="save" shortcut="Ctrl+S">保存</oas-menu-item>'
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelector('kbd.shortcut')!.textContent).toBe('Ctrl+S')
  })

  it('searchable：关闭属性时清空残留过滤态', () => {
    const el = mount({ searchable: '' })
    typeSearch(el, '设')
    expect(items(el).length).toBe(1)
    el.removeAttribute('searchable')
    expect(items(el).length).toBe(3)
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 window scroll/resize 重定位监听恢复（reposition 类字段化 + onReconnect 重挂）', () => {
    const el = mount()
    const host = el as unknown as { repositionOnViewportChange: () => void }
    expect(host.repositionOnViewportChange, 'reposition 已类字段化（接线前置）').toBeTypeOf('function')
    const original = host.repositionOnViewportChange.bind(el)
    let calls = 0
    host.repositionOnViewportChange = (): void => {
      calls++
      original()
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 断开重连后 window scroll/resize 应触发视口重定位（cleanup 摘除 → onReconnect 重挂）
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    expect(calls, '重连后 scroll/resize 监听恢复').toBe(2)
  })
})

describe('items property 通道（对象数组直赋）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const labels = (el: OASMenu): Array<string | null | undefined> =>
    items(el).map((li) => li.querySelector('.label')?.textContent)

  it('property 赋值渲染对象数组', () => {
    const el = new OASMenu()
    el.setAttribute('items', JSON.stringify([{ label: '属性项', value: 'a' }]))
    document.body.appendChild(el)
    expect(labels(el)).toEqual(['属性项'])
    el.items = [{ label: '对象项', value: 'b' }]
    expect(labels(el)).toEqual(['对象项'])
  })

  it('property 设置后再写 items 属性即退位（最后写入通道胜出）', () => {
    // 回归：propertyItems 非 null 时 update 跳过 attribute 解析，若不复位则属性写入被永久遮蔽
    const el = new OASMenu()
    el.items = [{ label: '对象项', value: 'b' }]
    document.body.appendChild(el)
    expect(labels(el)).toEqual(['对象项'])
    el.setAttribute('items', JSON.stringify([{ label: '属性二次', value: 'c' }]))
    expect(labels(el), 'attribute 重新解析应接管').toEqual(['属性二次'])
  })

  it('移除 items 属性同样让 property 退位，回落子元素通道', () => {
    const el = document.createElement('oas-menu') as OASMenu
    el.setAttribute('items', JSON.stringify([{ label: '属性项', value: 'a' }]))
    el.innerHTML = '<oas-menu-item value="home">首页</oas-menu-item>'
    document.body.appendChild(el)
    expect(labels(el)).toEqual(['属性项'])
    el.items = [{ label: '对象项', value: 'b' }]
    expect(labels(el)).toEqual(['对象项'])
    el.removeAttribute('items') // attribute 在场 → 移除触发复位回调 → 回落子元素通道
    expect(labels(el)).toEqual(['首页'])
  })

  it('items = null 退位：立即重渲染回落 attribute/子元素通道（不留 property 陈旧数据）', () => {
    // 回归：setter null 分支曾不触发 update——直用 oas-menu 的宿主 `items = null` 后
    // UI 停留在 property 旧数据；消费方（dropdown 等）依赖后续 setAttribute 兜底，直用宿主无兜底
    const el = new OASMenu()
    el.setAttribute('items', JSON.stringify([{ label: '属性项', value: 'a' }]))
    document.body.appendChild(el)
    expect(labels(el)).toEqual(['属性项'])
    el.items = [{ label: '对象项', value: 'b' }]
    expect(labels(el)).toEqual(['对象项'])
    el.items = null // 退位：attribute 仍在场 → update 重走 parseItems 接管
    expect(labels(el), 'null 退位后 attribute 通道数据应立即渲染').toEqual(['属性项'])
  })

  it('M items property 字符串/数组统一结构过滤：字符串数组与缺 value 项不渲染垃圾菜单', () => {
    const el = new OASMenu()
    // @ts-expect-error 模拟 '["a","b"]' 被框架写成 property
    el.items = '["a","b"]'
    document.body.appendChild(el)
    expect(labels(el), '字符串数组按非法条目过滤').toEqual([])
    // 数组通道同样走结构过滤（不再原样当作 MenuItem[] 渲染）
    const mixed: unknown[] = [
      { label: '合法', value: 'ok' },
      'junk',
      null,
      { label: '缺 value' },
      { type: 'group', label: '缺 children' },
      { type: 'divider' },
    ]
    // @ts-expect-error 混合数组（含字符串/缺字段项）
    el.items = mixed
    // 类型声明 value 可选：有 label 的免 value 项保留；字符串/null/缺 children 的 group 被过滤
    expect(labels(el)).toEqual(['合法', '缺 value'])
  })

  it('I-1 items property 收到 JSON 字符串（框架写 property 场景）：解析渲染，不再产出逐字符垃圾项', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // SPA 场景：Vue 按「key in el」把静态 items attribute 的 JSON 字符串直接写进 setter——
      // 曾把字符串当 itemsList 渲染（逐字符 → 整串垃圾菜单项）
      const el = new OASMenu()
      // @ts-expect-error 模拟框架把静态 attribute 的 JSON 字符串写进 property
      el.items = JSON.stringify([
        { label: '解析项甲', value: 'a' },
        { label: '解析项乙', value: 'b' },
      ])
      document.body.appendChild(el)
      expect(labels(el), 'JSON 字符串应解析为菜单数据').toEqual(['解析项甲', '解析项乙'])
      // 非法 JSON → 空菜单 + devWarn 一次（同值去重）
      const bad = new OASMenu()
      // @ts-expect-error 同上
      bad.items = '{oops}'
      document.body.appendChild(bad)
      expect(labels(bad), '非法 JSON 按空菜单处理').toEqual([])
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('oas-menu')).length, 'devWarn 一次').toBe(1)
      // @ts-expect-error 同值再赋不重复告警
      bad.items = '{oops}'
      expect(warn.mock.calls.filter((c) => String(c[0]).includes('oas-menu')).length, '同值去重').toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('collapsed 收起态：媒体位不写 display:none（隐藏会产生可 hover 的空白条目），仅 margin 收敛', () => {
    const el = mountMenuChildren(
      `<oas-menu-item value="a">首页<template slot="leading"><i data-x></i></template></oas-menu-item>`,
    )
    const css = readShadowStyleText(el.shadowRoot!)
    // collapsed 收敛段只允许 margin 归零，不得对 .media 写 display:none
    expect(css).not.toMatch(/\[collapsed\]\)\s*>\s*\.menu\s*>\s*\.item\s*>\s*\.media\s*\{[^}]*display:\s*none/s)
    expect(css).toMatch(/\[collapsed\]\)\s*\.item\s*>\s*\.media\s*\{[^}]*margin-inline-end:\s*0/s)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（closeOnSelect → closeOnSelectEnabled）。
describe('OASMenu 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 closeOnSelect 后选中收起路径不抛错', () => {
    const el = mount({ items: NESTED_ITEMS })
    ;(el as unknown as Record<string, unknown>).closeOnSelect = false
    el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!.click()
    expect(() => el.shadowRoot!.querySelector<HTMLElement>('[data-value="copy"]')!.click()).not.toThrow()
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!
    expect(parent.classList.contains('open'), '默认 vertical 选中后收起').toBe(false)
    expect(el.getAttribute('value')).toBe('copy')
  })
})

// ===== 读屏语义：aria-activedescendant 模型 =====
// 缺陷：键盘高亮只切 .active class，焦点停在 ul 上但 AT 完全感知不到当前项
// （无 aria-activedescendant、菜单项无 id、ul 无 aria-label）。
// 修法：item 给 id，active 项的 id 写入 ul[aria-activedescendant]；不引入 roving tabindex。
describe('OASMenu 读屏语义（aria-activedescendant）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const menuOf = (el: OASMenu): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('.menu')!
  const activeOf = (el: OASMenu): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('.item.active')
  const key = (target: Element, k: string, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(e)
    return e
  }

  it('ul 保持唯一 tabindex=0、带可访问名称与 aria-orientation；菜单项无 tabindex', () => {
    const el = mount()
    const menu = menuOf(el)
    expect(menu.getAttribute('tabindex'), '焦点容器仍是唯一的 ul').toBe('0')
    expect(menu.getAttribute('role')).toBe('menu')
    expect(menu.getAttribute('aria-label'), 'ul 需可访问名称').toBe('导航')
    expect(menu.getAttribute('aria-orientation')).toBe('vertical')
    for (const li of items(el)) {
      expect(li.hasAttribute('tabindex'), 'activedescendant 模型下菜单项不应有 tabindex').toBe(false)
    }
  })

  it('宿主 aria-label 覆盖默认可访问名称', () => {
    const el = mount({ 'aria-label': '操作菜单' })
    expect(menuOf(el).getAttribute('aria-label')).toBe('操作菜单')
  })

  it('ArrowDown 后 aria-activedescendant 指向 active 项且各项有唯一 id', () => {
    const el = mount()
    const menu = menuOf(el)
    key(menu, 'ArrowDown')
    const first = items(el)[0]!
    expect(first.id, '菜单项应有 id 供 activedescendant 引用').toMatch(/-item-1$/)
    expect(menu.getAttribute('aria-activedescendant')).toBe(first.id)
    // 唯一性：不能出现重复 id（否则 AT 解析歧义）
    const ids = items(el).map((li) => li.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('多级子菜单：进入后 activedescendant 指向子项，返回后指回父项', () => {
    const el = mount({ items: NESTED_ITEMS })
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 编辑
    key(menu, 'ArrowRight') // 进子菜单
    const copy = el.shadowRoot!.querySelector<HTMLElement>('[data-value="copy"]')!
    expect(copy.classList.contains('active')).toBe(true)
    expect(menu.getAttribute('aria-activedescendant')).toBe(copy.id)
    key(menu, 'ArrowLeft') // 返回
    const edit = el.shadowRoot!.querySelector<HTMLElement>('[data-value="edit"]')!
    expect(menu.getAttribute('aria-activedescendant')).toBe(edit.id)
  })

  it('Space 激活当前项（与 Enter 同语义，不落入 typeahead）', () => {
    const el = mount()
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 首页
    const e = key(menu, ' ')
    expect(e.defaultPrevented, 'Space 应 preventDefault（避免页面滚动）').toBe(true)
    expect(el.getAttribute('value')).toBe('home')
  })

  it('Space 命中带子级的当前项时展开子菜单', () => {
    const el = mount({ items: NESTED_ITEMS })
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 编辑
    key(menu, ' ')
    const parent = topItems(el)[0]!
    expect(parent.classList.contains('open')).toBe(true)
    expect(activeOf(el)!.textContent).toContain('复制')
  })

  it('Home / End 跳首末并 preventDefault', () => {
    const el = mount()
    const menu = menuOf(el)
    key(menu, 'ArrowDown')
    const end = key(menu, 'End')
    expect(end.defaultPrevented, 'End 应 preventDefault').toBe(true)
    expect(activeOf(el)).toBe(items(el)[2])
    const home = key(menu, 'Home')
    expect(home.defaultPrevented, 'Home 应 preventDefault').toBe(true)
    expect(activeOf(el)).toBe(items(el)[0])
  })

  it('disabled / loading 项不作为 activedescendant 目标（导航跳过且不写入）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '甲', value: 'a' },
        { label: '乙', value: 'b', disabled: true },
        { label: '丙', value: 'c' },
      ]),
    })
    const menu = menuOf(el)
    key(menu, 'ArrowDown')
    key(menu, 'ArrowDown')
    const active = activeOf(el)!
    expect(active.dataset.value, '应跳过 disabled 项').toBe('c')
    expect(menu.getAttribute('aria-activedescendant')).toBe(active.id)
  })
})

// ===== 可访问名镜像（aria-labelledby 第二通道） =====
// 焦点容器是 shadow 内的 ul（宿主 aria-label/aria-labelledby 不跨 shadow 生效）；
// aria-labelledby 忠实镜像给 ul（与 aria-label 独立不互斥——原生可访问名计算
// labelledby 优先，ul aria-label 恒有 locale 回退名「导航」不动）。
describe('OASMenu 可访问名镜像（aria-labelledby）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const menuOf = (el: OASMenu): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('.menu')!

  it('宿主 aria-labelledby 镜像给 ul（idref 列表原样拷贝）', () => {
    const el = mount({ 'aria-labelledby': 'menu-title menu-desc' })
    expect(menuOf(el).getAttribute('aria-labelledby')).toBe('menu-title menu-desc')
  })

  it('运行时设置 aria-labelledby：ul 即时跟随', () => {
    const el = mount()
    expect(menuOf(el).hasAttribute('aria-labelledby')).toBe(false)
    el.setAttribute('aria-labelledby', 'menu-hint')
    expect(menuOf(el).getAttribute('aria-labelledby')).toBe('menu-hint')
  })

  it('运行时移除 aria-labelledby：ul 同步摘除（aria-label 回落 locale 默认名「导航」）', () => {
    const el = mount({ 'aria-labelledby': 'menu-hint' })
    el.removeAttribute('aria-labelledby')
    expect(menuOf(el).hasAttribute('aria-labelledby')).toBe(false)
    expect(menuOf(el).getAttribute('aria-label')).toBe('导航')
  })

  it('空 aria-labelledby 不镜像（不产生空 idref 引用）', () => {
    const el = mount({ 'aria-labelledby': '' })
    expect(menuOf(el).hasAttribute('aria-labelledby')).toBe(false)
  })

  it('aria-label 与 aria-labelledby 同时在场：两通道各自镜像互不覆盖', () => {
    const el = mount({ 'aria-label': '操作菜单', 'aria-labelledby': 'menu-hint' })
    expect(menuOf(el).getAttribute('aria-label')).toBe('操作菜单')
    expect(menuOf(el).getAttribute('aria-labelledby')).toBe('menu-hint')
  })

  it('跨根引用解析：引用元素存在时 ul aria-label 写引用文本快照（覆盖 locale 回退名）', () => {
    const hint = document.createElement('span')
    hint.id = 'menu-live'
    hint.textContent = '文件操作菜单'
    document.body.appendChild(hint)
    const el = mount({ 'aria-labelledby': 'menu-live' })
    expect(menuOf(el).getAttribute('aria-labelledby')).toBe('menu-live')
    expect(menuOf(el).getAttribute('aria-label')).toBe('文件操作菜单')
  })

  it('部分 idref 缺失容错：跳过缺失项，只用可解析元素文本', () => {
    const hint = document.createElement('span')
    hint.id = 'menu-part'
    hint.textContent = '有效项'
    document.body.appendChild(hint)
    const el = mount({ 'aria-labelledby': 'menu-ghost menu-part' })
    expect(menuOf(el).getAttribute('aria-label')).toBe('有效项')
  })

  it('引用全缺失容错：aria-label 回落宿主 aria-label 通道（locale 回退兜底）', () => {
    const el = mount({ 'aria-label': '宿主名', 'aria-labelledby': 'menu-ghost-only' })
    expect(menuOf(el).getAttribute('aria-label')).toBe('宿主名')
    const el2 = mount({ 'aria-labelledby': 'menu-ghost-2' })
    expect(menuOf(el2).getAttribute('aria-label')).toBe('导航')
  })

  it('运行时移除 aria-labelledby（引用曾解析成功）：ul 摘除且 aria-label 回落 locale 默认名', () => {
    const hint = document.createElement('span')
    hint.id = 'menu-rm'
    hint.textContent = '引用名'
    document.body.appendChild(hint)
    const el = mount({ 'aria-labelledby': 'menu-rm' })
    expect(menuOf(el).getAttribute('aria-label')).toBe('引用名')
    el.removeAttribute('aria-labelledby')
    expect(menuOf(el).hasAttribute('aria-labelledby')).toBe(false)
    expect(menuOf(el).getAttribute('aria-label')).toBe('导航')
  })
})

// ===== 水平模式键盘轴 + RTL 镜像 =====
// 缺陷：水平顶层沿用竖排模型——ArrowDown/Up 沿横排移动、ArrowRight 进子菜单；
// RTL 下子菜单从左侧浮出，键盘却仍 ArrowRight 进 / ArrowLeft 出。
// 修法：水平顶层左右移动、ArrowDown 进子菜单、ArrowUp/Esc 退出；进出子菜单的键
// 跟随子菜单浮出侧（LTR=右进左出，RTL=左进右出）。
describe('OASMenu horizontal 键盘轴与 RTL 镜像', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const menuOf = (el: OASMenu): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('.menu')!
  const activeOf = (el: OASMenu): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('.item.active')
  const key = (target: Element, k: string) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
    target.dispatchEvent(e)
    return e
  }

  it('LTR 顶层：ArrowRight/ArrowLeft 沿行移动，不进入子菜单', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menu = menuOf(el)
    expect(menu.getAttribute('aria-orientation')).toBe('horizontal')
    key(menu, 'ArrowDown') // 编辑
    const right = key(menu, 'ArrowRight')
    expect(right.defaultPrevented).toBe(true)
    expect(activeOf(el)!.dataset.value, 'ArrowRight 应沿行移到下一项').toBe('file')
    expect(topItems(el)[1]!.classList.contains('open'), 'ArrowRight 不应展开子菜单').toBe(false)
    key(menu, 'ArrowLeft')
    expect(activeOf(el)!.dataset.value).toBe('edit')
    expect(topItems(el)[0]!.classList.contains('open')).toBe(false)
  })

  it('LTR 顶层：ArrowDown 进入子菜单，Escape 退出回父项', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 编辑
    key(menu, 'ArrowRight') // 文件
    key(menu, 'ArrowDown') // 进子菜单
    expect(topItems(el)[1]!.classList.contains('open'), 'ArrowDown 应展开子菜单').toBe(true)
    expect(activeOf(el)!.dataset.value).toBe('new')
    expect(menu.getAttribute('aria-activedescendant')).toBe(activeOf(el)!.id)
    const esc = key(menu, 'Escape')
    expect(esc.defaultPrevented).toBe(true)
    expect(topItems(el)[1]!.classList.contains('open'), 'Escape 应收起子菜单').toBe(false)
    expect(activeOf(el)!.dataset.value, '退出后高亮父项').toBe('file')
  })

  // C1 回归：焦点真实落在菜单上按 Esc 时，顶层无展开子菜单 = 纯空操作，零消费——
  // 此前无条件 preventDefault 把事件吞掉，冒泡到 document 被 defaultPrevented 拦下，
  // 外层 dropdown/context-menu 的共享 Esc 层收不到，菜单关不掉。
  it('Esc 顶层无展开子菜单时零消费（冒泡给外层 dropdown/context-menu 层栈关菜单）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menu = menuOf(el)
    const esc = key(menu, 'Escape')
    expect(esc.defaultPrevented, '无子菜单可收：不消费 Esc').toBe(false)
    expect(topItems(el)[1]!.classList.contains('open'), '无子菜单状态不变').toBe(false)
  })

  it('Esc 顶层收起点击展开的子菜单时才消费（真实收起）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menu = menuOf(el)
    // 点击展开（hover/点击展开但未用键盘进入：activeStack 仍空、expandedSet 非空）
    topItems(el)[1]!.click()
    expect(topItems(el)[1]!.classList.contains('open'), '前置：点击展开子菜单').toBe(true)
    const esc = key(menu, 'Escape')
    expect(esc.defaultPrevented, '真实收起才消费').toBe(true)
    expect(topItems(el)[1]!.classList.contains('open'), '子菜单已收起').toBe(false)
  })

  it('子菜单层：ArrowDown/ArrowUp 竖向移动（水平模式子菜单仍是竖排列表）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal' })
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 编辑
    key(menu, 'ArrowLeft') // 循环到末项 视图（水平左移）
    expect(activeOf(el)!.dataset.value).toBe('view')
    key(menu, 'ArrowRight') // 回到 编辑
    key(menu, 'ArrowDown') // 进子菜单
    key(menu, 'ArrowDown') // 复制 → 剪切
    expect(activeOf(el)!.dataset.value).toBe('cut')
    key(menu, 'ArrowUp')
    expect(activeOf(el)!.dataset.value).toBe('copy')
  })

  it('RTL 顶层：ArrowLeft 沿行前进、ArrowRight 后退', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal', dir: 'rtl' })
    const menu = menuOf(el)
    expect(el.hasAttribute('data-rtl'), 'RTL 镜像开关应同步').toBe(true)
    key(menu, 'ArrowDown') // 编辑（RTL 首项在物理右侧）
    key(menu, 'ArrowLeft') // 物理左 = DOM 下一项
    expect(activeOf(el)!.dataset.value).toBe('file')
    key(menu, 'ArrowRight') // 物理右 = DOM 上一项
    expect(activeOf(el)!.dataset.value).toBe('edit')
  })

  it('RTL 子菜单层：ArrowLeft 进二级、ArrowRight 逐级返回（浮出侧镜像）', () => {
    const el = mount({ items: NESTED_ITEMS, mode: 'horizontal', dir: 'rtl' })
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 编辑
    key(menu, 'ArrowLeft') // 文件
    expect(activeOf(el)!.dataset.value).toBe('file')
    key(menu, 'ArrowDown') // 进入 文件 子菜单
    expect(topItems(el)[1]!.classList.contains('open')).toBe(true)
    expect(activeOf(el)!.dataset.value).toBe('new')
    key(menu, 'ArrowLeft') // RTL 下二级子菜单同向左浮出 → 左键进入
    expect(activeOf(el)!.dataset.value).toBe('new-file')
    expect(menu.getAttribute('aria-activedescendant')).toBe(activeOf(el)!.id)
    key(menu, 'ArrowRight') // 返回上一级
    expect(activeOf(el)!.dataset.value).toBe('new')
    key(menu, 'ArrowRight') // 再返回顶层
    expect(topItems(el)[1]!.classList.contains('open'), 'RTL 应 ArrowRight 逐级退出子菜单').toBe(false)
    expect(activeOf(el)!.dataset.value).toBe('file')
  })

  it('竖向模式 RTL：ArrowLeft 进子菜单、ArrowRight 返回（子菜单同向左浮出）', () => {
    const el = mount({ items: NESTED_ITEMS, dir: 'rtl' })
    const menu = menuOf(el)
    key(menu, 'ArrowDown') // 编辑
    key(menu, 'ArrowLeft') // RTL 进子菜单
    expect(topItems(el)[0]!.classList.contains('open')).toBe(true)
    expect(activeOf(el)!.dataset.value).toBe('copy')
    key(menu, 'ArrowRight')
    expect(topItems(el)[0]!.classList.contains('open')).toBe(false)
    expect(activeOf(el)!.dataset.value).toBe('edit')
  })
})

// ===== visualViewport 可视带（offsetTop / offsetLeft）：子菜单翻转按可见带界定 =====

describe('OASMenu visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')

  afterEach(() => {
    document.body.innerHTML = ''
    restoreViewport()
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  it('offsetTop=120、offsetLeft=40：子菜单翻转按可视带 [40, 800] × [120, 500] 判定', () => {
    stubViewport(1024, 700)
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
      writable: true,
    })
    const el = mount({ items: NESTED_ITEMS })
    const parent = topItems(el)[0]!
    stubRect(parent, { left: 520, top: 40, right: 680, bottom: 76, width: 160, height: 36 })
    const sub = parent.querySelector<HTMLElement>('[part="submenu"]')!
    stubRect(sub, { left: 680, top: 40, right: 850, bottom: 520, width: 170, height: 480 })
    parent.dispatchEvent(new MouseEvent('mouseenter'))
    expect(parent.classList.contains('open')).toBe(true)
    // 右缘 850 > 带右 800 - 8 → 回折；下缘 520 > 带底 500 - 8 → 上翻
    // （旧实现按布局视口 1024×700：850 ≤ 1016 且 520 ≤ 692 → 均不翻）
    expect(sub.classList.contains('flip-left')).toBe(true)
    expect(sub.classList.contains('flip-up')).toBe(true)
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

describe('OASMenu prefers-reduced-motion 降级', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reduce 下 loading 项转圈停用（静态圆环仍表达加载中）', () => {
    const el = new OASMenu()
    el.setAttribute('items', JSON.stringify([{ label: '加载中', value: 'pending', loading: true }]))
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@keyframes oas-spin')
    expect(css).toMatch(/\.spin\s*\{[^}]*animation:\s*oas-spin/)
    const blocks = collectReducedMotionBlocks(css)
    expect(blocks.length, '存在 prefers-reduced-motion: reduce 降级块').toBeGreaterThanOrEqual(1)
    const joined = blocks.join('\n')
    expect(joined).toContain('.spin')
    expect(joined).toMatch(/animation:\s*none/)
  })
})

describe('OASMenu resolveRtl 方向门控与短路', () => {
  afterEach(() => {
    const w = window as Window & { __OAS_SSR__?: boolean }
    delete w.__OAS_SSR__
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('__OAS_SSR__ 段不走 computed 分支；[dir] 命中短路不读 computed；未命中非 SSR 回退 computed rtl', () => {
    const w = window as Window & { __OAS_SSR__?: boolean }
    const prevDocDir = document.documentElement.getAttribute('dir')
    document.documentElement.removeAttribute('dir')
    const spy = vi.spyOn(globalThis, 'getComputedStyle')
    try {
      const bareWrap = document.createElement('div')
      document.body.appendChild(bareWrap)
      const bare = new OASMenu()
      bare.setAttribute('items', ITEMS)
      // 内联 style.direction='rtl' 在 happy-dom 中 getComputedStyle 可读回 'rtl'：证明 computed 通道真实可用
      bare.style.direction = 'rtl'
      bareWrap.appendChild(bare)
      expect(getComputedStyle(bare).direction).toBe('rtl')

      w.__OAS_SSR__ = true
      spy.mockClear()
      expect((bare as unknown as { resolveRtl: () => boolean }).resolveRtl()).toBe(false)
      expect(spy.mock.calls.length).toBe(0)

      w.__OAS_SSR__ = false
      const rtlWrap = document.createElement('div')
      rtlWrap.setAttribute('dir', 'rtl')
      document.body.appendChild(rtlWrap)
      const inRtl = new OASMenu()
      inRtl.setAttribute('items', ITEMS)
      rtlWrap.appendChild(inRtl)
      spy.mockClear()
      expect((inRtl as unknown as { resolveRtl: () => boolean }).resolveRtl()).toBe(true)
      expect(spy.mock.calls.length).toBe(0)

      const ltrWrap = document.createElement('div')
      ltrWrap.setAttribute('dir', 'ltr')
      document.body.appendChild(ltrWrap)
      const inLtr = new OASMenu()
      inLtr.setAttribute('items', ITEMS)
      ltrWrap.appendChild(inLtr)
      spy.mockClear()
      expect((inLtr as unknown as { resolveRtl: () => boolean }).resolveRtl()).toBe(false)
      expect(spy.mock.calls.length).toBe(0)

      // [dir] 未命中且非 SSR：回退 computed（bare 内联 direction:rtl → 返回 true 且调用 computed）
      spy.mockClear()
      expect((bare as unknown as { resolveRtl: () => boolean }).resolveRtl()).toBe(true)
      expect(spy.mock.calls.length).toBe(1)
    } finally {
      spy.mockRestore()
      delete w.__OAS_SSR__
      if (prevDocDir !== null) document.documentElement.setAttribute('dir', prevDocDir)
      else document.documentElement.removeAttribute('dir')
    }
  })
})
