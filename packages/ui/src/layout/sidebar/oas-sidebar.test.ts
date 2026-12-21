import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASSidebar } from './index.js'
import { registerIcon } from '../../basic/icon/index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
/**
 * 可控 matchMedia stub：matches 可切换，并手动触发 change 监听，
 * 用于模拟移动端断点进入/离开。
 */
function stubMatchMedia(initial: boolean) {
  let matches = initial
  const listeners = new Set<() => void>()
  const mq = {
    get matches() {
      return matches
    },
    media: '(max-width: 768px)',
    addEventListener: (_t: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_t: string, cb: () => void) => listeners.delete(cb),
  }
  vi.stubGlobal('matchMedia', () => mq)
  return {
    setMatches(v: boolean) {
      matches = v
      for (const cb of [...listeners]) cb()
    },
  }
}

function mount(attrs: Record<string, string> = {}): OASSidebar {
  const el = new OASSidebar()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 存量用例统一 portal="off"（对齐 select 单测先例）：锁原位路径回归；portal 默认行为由
  // 下方独立 describe + 真浏览器 e2e（sidebar-portal）覆盖——happy-dom 对跨 shadow 焦点/
  // computed z-index 解析受限，默认 portal 路径的定位与焦点断言不在此展开。
  if (!attrs.portal) el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

describe('OASSidebar（可折叠侧栏）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('注册 oas-sidebar 自定义元素', () => {
    expect(customElements.get('oas-sidebar')).toBe(OASSidebar)
  })

  it('桌面端默认：非移动态，折叠按钮可见，移动触发/关闭按钮隐藏', () => {
    stubMatchMedia(false)
    const el = mount()
    expect(el.dataset.mobile).toBeUndefined()
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.hidden).toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.hidden).toBe(true)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.hidden).toBe(true)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
  })

  it('width 属性覆盖展开宽度 token，缺省清空', () => {
    stubMatchMedia(false)
    const el = mount({ width: '280px' })
    expect(el.style.getPropertyValue('--oas-sidebar-width')).toBe('280px')
    el.removeAttribute('width')
    expect(el.style.getPropertyValue('--oas-sidebar-width')).toBe('')
  })

  it('items 渲染菜单项并派发 oas-select', () => {
    stubMatchMedia(false)
    const el = mount({
      items: JSON.stringify([
        { label: '首页', value: 'home', icon: '🏠' },
        { label: '设置', value: 'settings' },
      ]),
    })
    const btns = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')
    expect(btns.length).toBe(2)
    expect(btns[0]!.dataset.value).toBe('home')
    expect(btns[0]!.textContent).toContain('首页')
    expect(btns[0]!.getAttribute('aria-label')).toBe('首页')
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    btns[0]!.click()
    expect(detail).toEqual({ value: 'home', label: '首页' })
  })

  it('renderLabel property：Node 富内容 / 字符串 / null 回退，aria-label 不变', () => {
    stubMatchMedia(false)
    const el = mount({
      items: JSON.stringify([
        { label: '首页', value: 'home', icon: 'star' },
        { label: '设置', value: 'settings', icon: 'gear' },
      ]),
    })
    const calls: string[] = []
    el.renderLabel = (item) => {
      calls.push(item.value)
      if (item.value === 'home') {
        const box = document.createElement('span')
        box.className = 'rich-label'
        box.innerHTML = '<b>首页</b><small>工作台</small>'
        return box
      }
      if (item.value === 'settings') return '设置项'
      return null
    }
    const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    const home = items.find((i) => i.dataset.value === 'home')!
    const settings = items.find((i) => i.dataset.value === 'settings')!
    expect(calls, '每个菜单项都应调用 renderLabel').toEqual(['home', 'settings'])
    expect(home.querySelectorAll('.label.label-custom .rich-label').length, 'Node 直接挂载').toBe(1)
    expect(home.textContent).toContain('工作台')
    expect(home.getAttribute('aria-label'), '可访问名称仍取 item.label').toBe('首页')
    expect(settings.querySelector('.label')!.textContent, '字符串按纯文本渲染').toBe('设置项')
    expect(el.hasAttribute('render-label'), '函数通道不反射 attribute').toBe(false)

    el.renderLabel = null
    expect(el.shadowRoot!.querySelector('.rich-label'), '置 null 恢复默认 label 渲染').toBeNull()
    expect(el.shadowRoot!.querySelector('.label')!.textContent).toBe('首页')
  })

  it('renderLabel 先于连接赋值也能在首帧生效', () => {
    stubMatchMedia(false)
    const el = new OASSidebar()
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    el.renderLabel = () => '首帧自定义'
    document.body.appendChild(el)
    expect(el.shadowRoot!.querySelector('.label')!.textContent).toBe('首帧自定义')
  })

  it('非法 items JSON 不报错、不渲染菜单', () => {
    stubMatchMedia(false)
    const el = mount({ items: '{oops' })
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(0)
  })

  it('collapsed：无 icon 的菜单项隐藏，仅保留图标项', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: JSON.stringify([
        { label: '首页', value: 'home', icon: '🏠' },
        { label: '设置', value: 'settings' },
      ]),
    })
    const btns = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    expect(btns.length).toBe(2)
    expect(btns[0]!.hidden).toBe(false)
    expect(btns[1]!.hidden).toBe(true)
  })

  it('点击桌面折叠按钮：切换 collapsed 并派发 oas-collapse', () => {
    stubMatchMedia(false)
    const el = mount()
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!
    let detail: unknown
    el.addEventListener('oas-collapse', (e) => (detail = (e as CustomEvent).detail))
    toggle.click()
    expect(el.hasAttribute('collapsed')).toBe(true)
    expect(detail).toEqual({ collapsed: true })
    toggle.click()
    expect(el.hasAttribute('collapsed')).toBe(false)
    expect(detail).toEqual({ collapsed: false })
  })

  it('collapsed 时折叠按钮 aria-expanded=false 且文案为展开', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '' })
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.getAttribute('aria-label')).toBe('展开侧栏')
  })

  it('移动端：抽屉关闭态遮罩/面板隐藏，trigger 可见', () => {
    stubMatchMedia(true)
    const el = mount()
    expect(el.dataset.mobile).toBe('true')
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.hidden).toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!.hidden).toBe(true)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
  })

  it('移动端：trigger 打开抽屉，遮罩点击收起', () => {
    stubMatchMedia(true)
    const el = mount()
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(true)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(true)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.hidden).toBe(false)
    el.shadowRoot!.querySelector<HTMLElement>('.mask')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(false)
  })

  it('移动端：关闭按钮收起抽屉', () => {
    stubMatchMedia(true)
    const el = mount()
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(false)
  })

  it('移动端：Esc 关闭抽屉', () => {
    stubMatchMedia(true)
    const el = mount()
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el.hasAttribute('drawer-open')).toBe(false)
  })

  // 回归（WebKit 实抓）：点击触发钮不移动焦点（焦点停在 body）时，打开前焦点「不可归还」——
  // 关闭必须回落到触发钮，否则键盘用户 Esc 关闭后焦点丢回 body（读屏/后续 Tab 断链）。
  it('移动端：关闭回焦——打开前焦点在 body 时回落到触发钮', () => {
    stubMatchMedia(true)
    const el = mount()
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    // 模拟 WebKit：click 不把焦点给按钮（body 保持焦点）
    ;(document.activeElement as HTMLElement | null)?.blur()
    el.openDrawer()
    el.closeDrawer()
    expect(el.shadowRoot!.activeElement, '关闭后焦点必须回到触发钮').toBe(trigger)
  })

  // 回归：断连期间 open 边沿状态必须复位——否则重连后首帧把「已开」当成「此前已开过」，
  // drawerJustOpened 为 false，打开态不再重新入焦（断连前入焦的状态在重连后也不保证保留）。
  it('移动端：断连复位打开边沿——重连后仍为打开态会重新入焦', () => {
    stubMatchMedia(true)
    const focusSpy = vi.spyOn(OASSidebar.prototype as unknown as { focusDrawerInitial(): void }, 'focusDrawerInitial')
    const el = mount({ items: JSON.stringify([{ label: '首页', value: 'home' }]) })
    el.openDrawer()
    expect(focusSpy, '打开边沿入焦一次').toHaveBeenCalledTimes(1)

    el.remove() // disconnectedCallback 复位 drawerPrevOpen
    document.body.appendChild(el) // 重连：update 首帧应判定为打开边沿
    expect(el.hasAttribute('drawer-open'), '重连后仍是打开态').toBe(true)
    expect(focusSpy, '重连后打开边沿必须重新入焦').toHaveBeenCalledTimes(2)
    focusSpy.mockRestore()
  })

  it('移动端：关闭回焦——打开前焦点在其它元素时归还该元素（优先于触发钮）', () => {
    stubMatchMedia(true)
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const el = mount()
    el.openDrawer()
    el.closeDrawer()
    expect(document.activeElement, '打开前焦点可归还时归还它').toBe(outside)
  })

  it('移动端：选中菜单项后抽屉自动收起', () => {
    stubMatchMedia(true)
    const el = mount({
      items: JSON.stringify([{ label: '首页', value: 'home', icon: '🏠' }]),
    })
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(false)
  })

  it('断点变化回到桌面：抽屉关闭，无孤儿浮层', () => {
    const mq = stubMatchMedia(true)
    const el = mount()
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    mq.setMatches(false)
    expect(el.dataset.mobile).toBeUndefined()
    expect(el.hasAttribute('drawer-open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
  })

  it('公开 API：外部以 OASSidebar 类型直接调用 openDrawer/closeDrawer 开合移动抽屉', () => {
    stubMatchMedia(true)
    // 外部视角：变量声明为 OASSidebar（非 any），private 时类型层不可达（typecheck 红）
    const el: OASSidebar = mount()
    expect(typeof el.openDrawer, 'openDrawer 应对外可调用').toBe('function')
    expect(typeof el.closeDrawer, 'closeDrawer 应对外可调用').toBe('function')
    // 行为与内置 trigger 路径一致：开 → 属性 + 面板/遮罩/关闭按钮态
    el.openDrawer()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(true)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(true)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.hidden).toBe(false)
    // 关 → 全部回收
    el.closeDrawer()
    expect(el.hasAttribute('drawer-open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!.hidden).toBe(true)
  })

  it('公开 API：openDrawer/closeDrawer 幂等（重复调用不产生额外状态切换）', () => {
    stubMatchMedia(true)
    const el: OASSidebar = mount()
    el.openDrawer()
    el.openDrawer()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(true)
    el.closeDrawer()
    el.closeDrawer()
    expect(el.hasAttribute('drawer-open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
  })

  it('公开 API：桌面态调用 openDrawer/closeDrawer 不残留抽屉浮层（与受控语义一致）', () => {
    stubMatchMedia(false)
    const el: OASSidebar = mount()
    el.openDrawer()
    expect(el.hasAttribute('drawer-open'), '桌面态不得残留 drawer-open').toBe(false)
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
    expect(el.shadowRoot!.querySelector('.mask')!.classList.contains('open')).toBe(false)
    el.closeDrawer()
    expect(el.hasAttribute('drawer-open')).toBe(false)
  })

  it('断开连接后清理 document 监听（重挂载不残留）', () => {
    stubMatchMedia(true)
    const el = mount()
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    el.remove()
    document.body.innerHTML = ''
    // 再次挂载新实例不应受旧监听影响
    const el2 = mount()
    el2.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    expect(el2.hasAttribute('drawer-open')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(el2.hasAttribute('drawer-open')).toBe(false)
  })

  it('mobile-breakpoint 生效：按属性值构造媒体查询', () => {
    let lastMedia = ''
    vi.stubGlobal('matchMedia', (media: string) => {
      lastMedia = media
      return {
        matches: false,
        media,
        addEventListener: () => {},
        removeEventListener: () => {},
      }
    })
    mount({ 'mobile-breakpoint': '600' })
    expect(lastMedia).toBe('(max-width: 600px)')
  })

  it('内置文案随 locale 切换', () => {
    stubMatchMedia(false)
    const el = mount()
    const nav = el.shadowRoot!.querySelector('.nav')!
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    expect(nav.getAttribute('aria-label')).toBe('侧栏导航')
    expect(toggle.getAttribute('aria-label')).toBe('折叠侧栏')
    expect(trigger.getAttribute('aria-label')).toBe('打开侧栏')
    setLocale(en)
    expect(nav.getAttribute('aria-label')).toBe('Sidebar navigation')
    expect(toggle.getAttribute('aria-label')).toBe('Collapse sidebar')
    expect(trigger.getAttribute('aria-label')).toBe('Open sidebar')
    setLocale('zh-CN')
    expect(nav.getAttribute('aria-label')).toBe('侧栏导航')
  })
})

describe('OASSidebar 受控高亮与图标渲染（实测缺陷回归）', () => {
  it('active 受控属性：对应 value 的菜单项渲染 active 高亮 + aria-current', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"首页","value":"home"},{"label":"设置","value":"settings"}]',
      active: 'settings',
    })
    const items = [...el.shadowRoot!.querySelectorAll('[part="item"]')]
    const active = items.find((b) => b.getAttribute('aria-current') === 'page')
    expect(
      items.filter((b) => b.getAttribute('aria-current') === 'page').length,
      '应有一个 aria-current=page 的项',
    ).toBe(1)
    expect(active!.querySelector('.label')!.textContent).toBe('设置')
    expect(active!.classList.contains('active')).toBe(true)
    // 切换 active → 高亮迁移
    el.setAttribute('active', 'home')
    const items2 = [...el.shadowRoot!.querySelectorAll('[part="item"]')]
    expect(items2.find((b) => b.getAttribute('aria-current') === 'page')!.querySelector('.label')!.textContent).toBe(
      '首页',
    )
  })

  it('drawer-open 进 observedAttributes：setAttribute 后抽屉重绘', () => {
    stubMatchMedia(true)
    const el = mount()
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
    el.setAttribute('drawer-open', '')
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(true)
    el.removeAttribute('drawer-open')
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open')).toBe(false)
  })

  it('移动端触发按钮用 SVG 图标（非 emoji 文本）', () => {
    stubMatchMedia(true)
    const el = mount()
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]')!
    expect(trigger.querySelectorAll('svg').length, 'trigger 应含 svg 图标而非文本').toBe(1)
    expect(trigger.textContent!.trim(), '不应是 ☰/文本').not.toMatch(/☰|⋯|汉堡/)
  })

  it('items.icon 支持注册表图标名渲染为 SVG（非纯文本）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"首页","value":"home","icon":"star"},{"label":"设置","value":"settings"}]',
    })
    const items = [...el.shadowRoot!.querySelectorAll('[part="item"]')]
    const withIcon = items[0]!.querySelector('.icon')!
    const withoutIcon = items[1]!.querySelector('.icon') as HTMLElement
    expect(withIcon.querySelectorAll('svg').length, '有 icon 的项应渲染 svg').toBe(1)
    expect(withoutIcon.hidden).toBe(true)
  })
})

describe('OASSidebar 分组（items.group）', () => {
  const GROUPED_ITEMS =
    '[{"label":"仪表盘","value":"dash","icon":"star","group":"概览"},{"label":"订单","value":"orders","icon":"star","group":"概览"},{"label":"商品","value":"goods","icon":"star","group":"管理"},{"label":"用户","value":"users","icon":"star","group":"管理"},{"label":"个人中心","value":"me"}]'

  it('items 带 group：组首项前渲染 part="group" 组标题，组内连续项共享一个标题', () => {
    stubMatchMedia(false)
    const el = mount({ items: GROUPED_ITEMS })
    const nav = el.shadowRoot!.querySelector('.nav')!
    const children = [...nav.children]
    const titles = [...nav.querySelectorAll('[part="group"]')]
    expect(titles.length).toBe(2)
    expect(titles[0]!.textContent).toBe('概览')
    expect(titles[1]!.textContent).toBe('管理')
    // 顺序：概览标题 → 2 项 → 管理标题 → 2 项 → 个人中心（无标题）
    expect(children[0]!.getAttribute('part')).toBe('group')
    expect(children[1]!.getAttribute('part')).toBe('item')
    expect(children[3]!.getAttribute('part')).toBe('group')
    expect(children[children.length - 1]!.getAttribute('part')).toBe('item')
  })

  it('items 无 group 字段：平铺、无组标题（向后兼容）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"首页","value":"home"},{"label":"设置","value":"s"}]',
    })
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).toBe(0)
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(2)
  })

  it('换组才渲染新标题；连续同组不重复', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"a","value":"a","group":"G"},{"label":"b","value":"b","group":"G"},{"label":"c","value":"c"}]',
    })
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).toBe(1)
  })

  it('折叠态组标题隐藏（CSS 规则），移动抽屉态不隐藏', () => {
    stubMatchMedia(false)
    const el = mount({ items: GROUPED_ITEMS, collapsed: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/collapsed\][^{]*\.group-title\s*\{[^}]*display:\s*none/)
    stubMatchMedia(true)
    const elMobile = mount({ items: GROUPED_ITEMS })
    // 移动态：组标题存在且无 collapsed 选择器覆盖
    expect(elMobile.shadowRoot!.querySelectorAll('[part="group"]').length).toBe(2)
  })

  it('粗指针触控基线：样式表含 pointer:coarse 的 xl 档 48px 规则（.item 含子项同类名覆盖）', () => {
    const el = mount({ items: GROUPED_ITEMS })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('min-height: var(--oas-control-height-xl')
  })
})

describe('OASSidebar 能力补齐批（嵌套/徽标/操作/分隔线/骨架/快捷键/键盘导航/tooltip/expand-on-hover/variant/side）', () => {
  it('嵌套子菜单：children 渲染为可展开子树，父项点击切换展开（不派发 select）', () => {
    stubMatchMedia(false)
    const el = mount({
      items:
        '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"},{"label":"角色","value":"roles"}]}]',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"]')!
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(sub.hidden).toBe(true)
    expect(sub.querySelectorAll('[part="item"]').length).toBe(2)
    // 隐藏走 grid 0fr + visibility（可动画）——display 恒 grid（[hidden] 不再 display:none），
    // visibility:hidden 负责出渲染树/无障碍树/防聚焦（替代 UA display:none 的语义兜底）
    const stl = readShadowStyleText(el.shadowRoot!)
    expect(stl, 'submenu 应为 grid 布局（0fr/1fr 过渡的前提）').toMatch(/\.submenu\s*\{[^}]*display:\s*grid/)
    expect(stl, 'collapsed 时 visibility:hidden（出渲染树防聚焦）').toMatch(/\.submenu\s*\{[^}]*visibility:\s*hidden/)
    let selectCount = 0
    el.addEventListener('oas-select', () => selectCount++)
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(sub.hidden).toBe(false)
    expect(selectCount, '父项点击只展开不派发 select').toBe(0)
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(sub.hidden).toBe(true)
  })

  it('子树展开平滑动画：grid-template-rows 0fr/1fr 过渡 + visibility 联动 + reduced-motion 降级 + chevron 过渡', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const stl = readShadowStyleText(el.shadowRoot!)
    // 高度过渡：0fr（收起）↔ 1fr（展开）
    expect(stl).toMatch(/grid-template-rows:\s*0fr/)
    expect(stl).toMatch(/\.submenu:not\(\[hidden\]\)\s*\{[^}]*grid-template-rows:\s*1fr/)
    // 内层 overflow 裁剪（grid 高度动画的必需结构）
    expect(stl).toMatch(/\.submenu-inner\s*\{[^}]*overflow:\s*hidden/)
    expect(stl).toMatch(/\.submenu-inner\s*\{[^}]*min-height:\s*0/)
    // visibility 联动：收起时 hidden（延迟到过渡结束），展开时 visible
    expect(stl).toMatch(/visibility:\s*hidden/)
    expect(stl).toMatch(/\.submenu:not\(\[hidden\]\)\s*\{[^}]*visibility:\s*visible/)
    // reduced-motion 降级：过渡停用
    expect(stl).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]{0,200}transition:\s*none/)
    // chevron 旋转过渡
    expect(stl).toMatch(/\.chevron\s*\{[^}]*transition:[^}]*transform/)
  })

  it('accordion：同级互斥——展开一个父项自动收起其他同级父项（与 menu 同语义）', () => {
    stubMatchMedia(false)
    const el = mount({
      accordion: '',
      items:
        '[{"label":"业务","value":"biz","icon":"star","children":[{"label":"订单","value":"orders"}]},{"label":"系统","value":"sys","icon":"gear","children":[{"label":"权限","value":"perm"}]}]',
    })
    const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    const biz = items.find((i) => i.dataset.value === 'biz')!
    const sys = items.find((i) => i.dataset.value === 'sys')!
    biz.click()
    expect(biz.getAttribute('aria-expanded')).toBe('true')
    sys.click()
    // accordion 外科手术式同步被收起项 DOM（同元素切换），重新查询确认
    const itemsAfter = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    const bizAfter = itemsAfter.find((i) => i.dataset.value === 'biz')!
    const sysAfter = itemsAfter.find((i) => i.dataset.value === 'sys')!
    expect(sysAfter.getAttribute('aria-expanded'), '展开 sys 成功').toBe('true')
    expect(bizAfter.getAttribute('aria-expanded'), 'accordion 同级互斥：biz 应被自动收起').toBe('false')
    expect(
      (
        el
          .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="biz"]')!
          .closest('.item-block')!
          .querySelector('[part="submenu"]') as HTMLElement
      ).hidden,
      'biz 子树应隐藏',
    ).toBe(true)
    // 无 accordion 对照：两者可同时展开
    const el2 = mount({
      items:
        '[{"label":"业务","value":"biz","icon":"star","children":[{"label":"订单","value":"orders"}]},{"label":"系统","value":"sys","icon":"gear","children":[{"label":"权限","value":"perm"}]}]',
    })
    const items2 = [...el2.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    items2.find((i) => i.dataset.value === 'biz')!.click()
    items2.find((i) => i.dataset.value === 'sys')!.click()
    expect(items2.find((i) => i.dataset.value === 'biz')!.getAttribute('aria-expanded')).toBe('true')
    expect(items2.find((i) => i.dataset.value === 'sys')!.getAttribute('aria-expanded')).toBe('true')
    // observedAttributes 覆盖
    expect(OASSidebar.observedAttributes).toContain('accordion')
  })

  it('3 级嵌套实证：逐级渲染/逐级展开/激活级联自动展开与 child-selected（机制无限级，递归渲染）', () => {
    stubMatchMedia(false)
    const deep = [
      {
        label: 'L1',
        value: 'l1',
        icon: 'star',
        children: [
          {
            label: 'L2',
            value: 'l2',
            children: [{ label: 'L3', value: 'l3' }],
          },
        ],
      },
    ]
    const el = mount({ items: JSON.stringify(deep) })
    const sr = el.shadowRoot!
    // L1 展开 → L2 渲染可见
    const l1 = sr.querySelector<HTMLElement>('[part="item"][data-value="l1"]')!
    l1.click()
    const l2 = sr.querySelector<HTMLElement>('[part="item"][data-value="l2"]')
    // L2 展开 → L3 渲染可见
    l2!.click()
    const l3 = sr.querySelector<HTMLElement>('[part="item"][data-value="l3"]')
    // L3 叶子点击派发 select
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    l3!.click()
    expect(detail).toEqual({ value: 'l3', label: 'L3' })
    // 激活级联：active=l3 → L1/L2 自动展开 + 双 child-selected
    const el2 = mount({ items: JSON.stringify(deep), active: 'l3' })
    const sr2 = el2.shadowRoot!
    const p1 = sr2.querySelector<HTMLElement>('[part="item"][data-value="l1"]')!
    const p2 = sr2.querySelector<HTMLElement>('[part="item"][data-value="l2"]')!
    expect(p1.getAttribute('aria-expanded'), 'L1 应自动展开').toBe('true')
    expect(p1.classList.contains('child-selected'), 'L1 应带 child-selected').toBe(true)
    expect(p2.getAttribute('aria-expanded'), 'L2 应自动展开').toBe('true')
    expect(p2.classList.contains('child-selected'), 'L2 应带 child-selected').toBe(true)
    const l3b = sr2.querySelector<HTMLElement>('[part="item"][data-value="l3"]')!
    expect(l3b.classList.contains('active'), 'L3 应为激活态').toBe(true)
    expect(l3b.getAttribute('aria-current')).toBe('page')
    expect(sr2.querySelectorAll('[part="submenu"]').length, '两层 submenu 容器嵌套').toBe(2)
  })

  it('嵌套子项点击派发 oas-select（叶子项行为不变）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!.click()
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"] [part="item"]')!.click()
    expect(detail).toEqual({ value: 'users', label: '用户' })
  })

  it('嵌套父项含激活子项时自动展开（active 指向子项）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
      active: 'users',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"]')!.hidden).toBe(false)
    const childBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"] [part="item"]')!
    expect(childBtn.classList.contains('active')).toBe(true)
    expect(childBtn.getAttribute('aria-current')).toBe('page')
  })

  it('分组独立高亮：active-by-group 各组各自单值，互不影响；组内项带 aria-pressed（真/假）', () => {
    stubMatchMedia(false)
    const el = mount({
      'active-by-group': '{"项目":"p1","视图":"v2","状态":"doing"}',
      items: JSON.stringify([
        { label: 'P1', value: 'p1', group: '项目', icon: 'star' },
        { label: 'P2', value: 'p2', group: '项目', icon: 'star' },
        { label: 'V1', value: 'v1', group: '视图', icon: 'star' },
        { label: 'V2', value: 'v2', group: '视图', icon: 'star' },
        { label: '待办', value: 'todo', group: '状态', icon: 'star' },
        { label: '进行中', value: 'doing', group: '状态', icon: 'star' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    })
    const root = el.shadowRoot!
    const row = (v: string) => root.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    // 三组同时各有一个高亮（互不影响）
    expect(['p1', 'v2', 'doing'].every((v) => row(v).classList.contains('active'))).toBe(true)
    expect(['p2', 'v1', 'todo'].some((v) => row(v).classList.contains('active'))).toBe(false)
    // 分组态是 toggle 语义：组内所有项都有 aria-pressed；非分组项没有
    expect(row('p1').getAttribute('aria-pressed')).toBe('true')
    expect(row('p2').getAttribute('aria-pressed')).toBe('false')
    expect(row('inbox').hasAttribute('aria-pressed')).toBe(false)
    // 分组高亮不是「当前页」：不设 aria-current
    expect(row('p1').hasAttribute('aria-current')).toBe(false)
  })

  it('分组独立高亮：同组多选（值为数组）——组内多项同时高亮', () => {
    stubMatchMedia(false)
    const el = mount({
      'active-by-group': '{"标签":["bug","ui"],"状态":"open"}',
      items: JSON.stringify([
        { label: 'Bug', value: 'bug', group: '标签', icon: 'star' },
        { label: 'UI', value: 'ui', group: '标签', icon: 'star' },
        { label: '性能', value: 'perf', group: '标签', icon: 'star' },
        { label: '打开', value: 'open', group: '状态', icon: 'star' },
        { label: '关闭', value: 'closed', group: '状态', icon: 'star' },
      ]),
    })
    const root = el.shadowRoot!
    const row = (v: string) => root.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    expect(row('bug').classList.contains('active')).toBe(true)
    expect(row('ui').classList.contains('active')).toBe(true)
    expect(row('perf').classList.contains('active')).toBe(false)
    expect(row('open').classList.contains('active')).toBe(true)
    expect(row('closed').classList.contains('active')).toBe(false)
    expect([...root.querySelectorAll('[aria-pressed="true"]')].map((b) => b.getAttribute('data-value'))).toEqual([
      'bug',
      'ui',
      'open',
    ])
    // 受控：宿主改值后立即迁移
    el.setAttribute('active-by-group', '{"标签":["perf"],"状态":"closed"}')
    expect(row('bug').classList.contains('active')).toBe(false)
    expect(row('perf').classList.contains('active')).toBe(true)
    expect(row('closed').classList.contains('active')).toBe(true)
  })

  it('分组独立高亮：与导航 active 共存（导航项 aria-current，分组项 aria-pressed）', () => {
    stubMatchMedia(false)
    const el = mount({
      active: 'inbox',
      'active-by-group': '{"项目":"p1"}',
      items: JSON.stringify([
        { label: 'P1', value: 'p1', group: '项目', icon: 'star' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    })
    const root = el.shadowRoot!
    const nav = root.querySelector<HTMLElement>('[data-value="inbox"]')!
    const filtered = root.querySelector<HTMLElement>('[data-value="p1"]')!
    expect(nav.getAttribute('aria-current')).toBe('page')
    expect(nav.hasAttribute('aria-pressed'), '导航项不参与分组 toggle').toBe(false)
    expect(filtered.classList.contains('active')).toBe(true)
    expect(filtered.hasAttribute('aria-current'), '分组项不是当前页').toBe(false)
    expect(filtered.getAttribute('aria-pressed')).toBe('true')
  })

  it('分组独立高亮：非法 JSON/非对象值静默忽略（不影响普通渲染）', () => {
    stubMatchMedia(false)
    const items = JSON.stringify([{ label: 'P1', value: 'p1', group: '项目', icon: 'star' }])
    for (const bad of ['not-json', '[]', 'null', '"x"', '{"项目":123}', '{"项目":null}']) {
      document.body.innerHTML = ''
      const el = mount({ 'active-by-group': bad, items })
      const row = el.shadowRoot!.querySelector<HTMLElement>('[data-value="p1"]')!
      expect(row.classList.contains('active'), bad).toBe(false)
      expect(row.hasAttribute('aria-pressed'), bad).toBe(false)
      expect(row.textContent).toContain('P1')
    }
  })

  it('分组独立高亮：oas-select 的 detail 带 group（宿主据此做分组 toggle）', () => {
    stubMatchMedia(false)
    const el = mount({
      'active-by-group': '{"项目":"p1"}',
      items: JSON.stringify([
        { label: 'P1', value: 'p1', group: '项目', icon: 'star' },
        { label: 'V1', value: 'v1', group: '视图', icon: 'star' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    })
    const details: Array<Record<string, unknown>> = []
    el.addEventListener('oas-select', (e) => details.push((e as CustomEvent).detail))
    const click = (v: string): void => el.shadowRoot!.querySelector<HTMLElement>(`[data-value="${v}"]`)!.click()
    click('v1')
    click('inbox')
    expect(details[0]).toEqual({ value: 'v1', label: 'V1', group: '视图' })
    expect(details[1]).toEqual({
      value: 'inbox',
      label: '收件箱',
      group: undefined,
    })
  })

  it('徽标：item.badge 渲染 part="badge" 计数徽标', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"收件箱","value":"inbox","badge":"12"}]',
    })
    const badge = el.shadowRoot!.querySelector('[part="badge"]')!
    expect(badge.textContent).toBe('12')
    expect(badge.classList.contains('item-badge')).toBe(true)
  })

  it('行首头像：items JSON 的首字母圆（avatarText + avatarColor）渲染在图标之前、装饰性不进无障碍树', () => {
    stubMatchMedia(false)
    const el = mount({
      items:
        '[{"label":"张伟","value":"u1","avatarText":"张","avatarColor":"#e11d48"},{"label":"收件箱","value":"inbox","icon":"star"},{"label":"仅色","value":"tint","avatarColor":"#0ea5e9"}]',
    })
    const row = el.shadowRoot!.querySelector<HTMLElement>('[data-value="u1"]')!
    const av = row.querySelector<HTMLElement>('[part="avatar"]')!
    expect(av.textContent).toBe('张')
    expect(av.classList.contains('item-avatar')).toBe(true)
    expect(av.getAttribute('aria-hidden')).toBe('true')
    expect(av.style.getPropertyValue('--oas-sidebar-avatar-color')).toBe('#e11d48')
    // 文字色走主题 token（不按任意宿主色直铺，避免亮蓝上白字这类低对比）
    expect(av.style.color).toBe('')
    // 行序：头像在图标/文字之前（行首）
    const kids = [...row.children]
    expect(kids.indexOf(av)).toBeLessThan(kids.findIndex((k) => k.classList.contains('label')))
    // 无头像的项不渲染节点、不占位
    const plain = el.shadowRoot!.querySelector<HTMLElement>('[data-value="inbox"]')!
    expect(plain.querySelector('[part="avatar"]')).toBeNull()
    // 仅 avatarColor 无文字/图：不渲染空圆环
    const tint = el.shadowRoot!.querySelector<HTMLElement>('[data-value="tint"]')!
    expect(tint.querySelector('[part="avatar"]')).toBeNull()
  })

  it('行首头像：avatar 图片优先于首字母，alt 置空（名称由行 aria-label 提供）', () => {
    stubMatchMedia(false)
    const el = mount({
      items:
        '[{"label":"张伟","value":"u1","avatar":"https://example.com/a.png","avatarText":"张","avatarColor":"#0ea5e9"}]',
    })
    const av = el.shadowRoot!.querySelector<HTMLElement>('[data-value="u1"] [part="avatar"]')!
    const img = av.querySelector('img')!
    expect(img.getAttribute('src')).toBe('https://example.com/a.png')
    expect(img.getAttribute('alt')).toBe('')
    expect(img.classList.contains('item-avatar-img')).toBe(true)
    expect(av.textContent, '有图时不再渲染首字母').toBe('')
    // 抗注入：URL 走 property 赋值，不拼 HTML
    expect(el.shadowRoot!.querySelector('[data-value="u1"] [onerror]')).toBeNull()
  })

  it('行首头像：子元素属性通道（avatar-text / avatar-color / avatar）映射到内部模型', () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`
      <oas-sidebar-item value="u1" avatar-text="李" avatar-color="#fef08a">李娜</oas-sidebar-item>
      <oas-sidebar-item value="u2" avatar="https://example.com/b.png">王强</oas-sidebar-item>
    `)
    const model = (
      el as unknown as {
        _items: Array<{
          avatar?: string
          avatarText?: string
          avatarColor?: string
        }>
      }
    )._items
    expect(model[0]!.avatarText).toBe('李')
    expect(model[0]!.avatarColor).toBe('#fef08a')
    expect(model[1]!.avatar).toBe('https://example.com/b.png')
    const av = el.shadowRoot!.querySelector<HTMLElement>('[data-value="u1"] [part="avatar"]')!
    expect(av.textContent).toBe('李')
    expect(av.style.getPropertyValue('--oas-sidebar-avatar-color')).toBe('#fef08a')
    expect(el.shadowRoot!.querySelectorAll('[data-value="u2"] [part="avatar"] img').length).toBe(1)
  })

  it('折叠态：有行首头像无图标的项保留（成员行不再消失），无头像无图标仍隐藏', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: JSON.stringify([
        {
          label: '张伟',
          value: 'u1',
          avatarText: '张',
          avatarColor: '#e11d48',
        },
        { label: '李娜', value: 'u2', avatar: '/favicon.svg' },
        { label: '仅色', value: 'tint', avatarColor: '#0ea5e9' },
        { label: '纯文字', value: 'plain' },
      ]),
    })
    const row = (v: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[data-value="${v}"]`)!
    expect(row('u1').hidden, '首字母头像行保留').toBe(false)
    expect(row('u2').hidden, '图片头像行保留').toBe(false)
    expect(row('tint').hidden, '仅 avatarColor（无文字/图）不产生可视内容，仍隐藏').toBe(true)
    expect(row('plain').hidden, '无头像无图标行仍隐藏').toBe(true)
    expect(row('u1').querySelectorAll('[part="avatar"]').length, '折叠态头像仍渲染').toBe(1)
    expect(el.shadowRoot!.querySelectorAll('oas-tooltip[content="张伟"]').length, '折叠态头像行有 label 提示').toBe(1)
  })

  it('折叠态：有头像 + children 无 icon 的父项也走 flyout（子项可达，不派发父项 select）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: '[{"label":"带队人","value":"lead","avatarText":"带","children":[{"label":"成员","value":"member"}]}]',
    })
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[data-value="lead"]')!
    expect(parent.getAttribute('aria-haspopup'), '头像父项折叠态应声明弹出子菜单').toBe('true')
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    parent.click()
    expect(flyout.hidden, '点击头像父项打开 flyout').toBe(false)
    expect(detail, '父项不派发 select').toBeUndefined()
    flyout.querySelector<HTMLElement>('[data-value="member"]')!.click()
    expect(detail, 'flyout 内子项可选中').toEqual({
      value: 'member',
      label: '成员',
    })
  })

  it('折叠态嵌套父项点击打开子菜单 flyout（父项不是页面，不再派发父项 select；子项可点击派发 select）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    // 折叠态父项：无 chevron（flyout 不是内联展开）
    expect(parent.querySelector('.chevron'), '折叠态父项不应有内联展开箭头').toBeNull()
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    parent.click()
    // 点击打开 flyout（不派发父项 select）
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')
    expect(flyout!.hidden, '点击后 flyout 应打开').toBe(false)
    expect(parent.getAttribute('aria-expanded'), '父项 aria-expanded 同步').toBe('true')
    expect(detail, '父项（非页面）点击不派发 select').toBeUndefined()
    // flyout 内子项可点
    const child = flyout!.querySelector<HTMLElement>('[part="item"][data-value="users"]')!
    child.click()
    expect(detail, '子项点击派发 select').toEqual({
      value: 'users',
      label: '用户',
    })
    expect(flyout!.hidden, '选中后 flyout 关闭').toBe(true)
    // 展开态对照不受影响：chevron 仍在、点击只展开不派发 select
    const el2 = mount({
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const p2 = el2.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    expect(p2.querySelectorAll('.chevron').length, '展开态父项应有展开箭头').toBe(1)
  })

  it('flyout：Esc 关闭并回焦父项；点击外部关闭；同一时刻只开一个', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items:
        '[{"label":"业务","value":"biz","icon":"star","children":[{"label":"订单","value":"orders"}]},{"label":"系统","value":"sys","icon":"gear","children":[{"label":"权限","value":"perm"}]}]',
    })
    // 顶层 flyout 父项（aria-haspopup 标记区分于 flyout 内子项）
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    const flyouts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="flyout"]')]
    parents[0]!.click()
    expect(flyouts[0]!.hidden).toBe(false)
    // 开第二个 → 第一个关
    parents[1]!.click()
    expect(flyouts[0]!.hidden, '单开互斥：开第二个时第一个应关闭').toBe(true)
    expect(flyouts[1]!.hidden).toBe(false)
    // Esc 关闭 + 回焦父项
    el.shadowRoot!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        composed: true,
      }),
    )
    expect(flyouts[1]!.hidden, 'Esc 应关闭 flyout').toBe(true)
    expect(parents[1]!.getAttribute('aria-expanded')).toBe('false')
    // 点击外部关闭
    parents[0]!.click()
    expect(flyouts[0]!.hidden).toBe(false)
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(flyouts[0]!.hidden, '外部点击应关闭').toBe(true)
  })

  it('flyout ARIA：面板 role=menu、子项 role=menuitem；父项 aria-expanded 随开合', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    parent.click()
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    expect(flyout.getAttribute('role')).toBe('menu')
    expect(flyout.querySelector<HTMLElement>('[part="item"][data-value="users"]')!.getAttribute('role')).toBe(
      'menuitem',
    )
    expect(parent.getAttribute('aria-haspopup')).toBe('true')
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('false')
  })

  it('flyout 内嵌套深层子项按内联展开渲染（递归子树可用）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items:
        '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"系统","value":"sys","children":[{"label":"权限","value":"perm"}]}]}]',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    parent.click()
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    const nested = flyout.querySelector<HTMLElement>('[part="item"][data-value="sys"]')!
    // 嵌套父项在 flyout 内走内联展开（chevron 存在）
    expect(nested.querySelectorAll('.chevron').length, '嵌套父项应可内联展开').toBe(1)
  })

  it('RTL：flyout 锚定父项 inline-end（dir=rtl 下 placement 镜像）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      dir: 'rtl',
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    parent.click()
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    // RTL 下面板应在父项左侧（inline-end=左）；happy-dom 几何为零，断言 placement 数据标记
    // （引擎镜像契约：right-start + rtl → left-end，见 floating.test.ts）
    expect(flyout.dataset.placement, 'RTL 下 flyout 应镜像到左').toBe('left-end')
  })

  it('折叠态激活后代时父项带 child-selected 指示（激活态在图标条下不丢失）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
      active: 'users',
    })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    expect(parent.classList.contains('child-selected'), '激活后代的父项应带 child-selected').toBe(true)
    expect(parent.getAttribute('aria-current'), '父项不是当前页，不应有 aria-current').toBeNull()
    // 展开态对照：child-selected 也应有（激活后代可见性一致）
    const el2 = mount({
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
      active: 'users',
    })
    const p2 = el2.shadowRoot!.querySelector<HTMLElement>('[part="item"]')!
    expect(p2.classList.contains('child-selected'), '展开态激活后代的父项也应带 child-selected').toBe(true)
  })

  it('父项与子树间有呼吸（.item-block gap：父项底色与子项 hover 底色不贴死）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"管理","value":"biz","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const stl = readShadowStyleText(el.shadowRoot!)
    expect(stl, '.item-block 应有 flex+gap 使父项与子树留呼吸').toMatch(
      /\.item-block\s*\{[^}]*display:\s*flex[^}]*gap:\s*var\(--oas-space-1/,
    )
  })

  it('嵌套子项支持 icon（children 项 icon 字段渲染注册表 SVG，与父项同通道）', () => {
    stubMatchMedia(false)
    const el = mount({
      items:
        '[{"label":"管理","value":"biz","icon":"star","children":[{"label":"用户","value":"users","icon":"user"}]}]',
    })
    const childBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"] [part="item"]')!
    const svg = childBtn.querySelector('.icon svg')
    expect(svg!.tagName.toLowerCase(), '子项 icon 字段应渲染注册表 SVG').toBe('svg')
    expect(childBtn.querySelectorAll('.icon svg path').length, '子项图标 path 应渲染').toBe(1)
  })

  it('折叠态徽标为图标右上角紧凑角标（绝对定位不撑出 64px 图标条；默认药丸会溢出成白条）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: '[{"label":"收件箱","value":"inbox","icon":"star","badge":"12"}]',
    })
    const stl = readShadowStyleText(el.shadowRoot!)
    expect(stl, '折叠态徽标应绝对定位为角标').toMatch(
      /:host\(:not\(\[data-mobile\]\)\[collapsed\]\)\s+\.item-badge\s*\{[^}]*position:\s*absolute/,
    )
    expect(stl).toMatch(/\.item-badge\s*\{[^}]*inset-block-start:\s*2px/)
    // 渲染出的徽标元素仍在（角标样式不影响内容）
    const badge = el.shadowRoot!.querySelector('[part="badge"]')
    expect(badge!.textContent, '折叠态徽标元素仍在且内容不变').toBe('12')
  })

  it('项操作：actions 渲染悬停操作按钮，点击派发 oas-action 且不触发 select', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"项目","value":"proj","actions":[{"icon":"star","value":"edit","label":"编辑"}]}]',
    })
    const actionBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="action"]')!
    expect(actionBtn.getAttribute('aria-label')).toBe('编辑')
    let actionDetail: unknown
    let selectCount = 0
    el.addEventListener('oas-action', (e) => (actionDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-select', () => selectCount++)
    actionBtn.click()
    expect(actionDetail).toEqual({
      value: 'proj',
      action: 'edit',
      label: '编辑',
    })
    expect(selectCount, '操作按钮不触发 select').toBe(0)
  })

  it('分隔线：{type:"divider"} 渲染 part="divider" 且不计入菜单项', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"首页","value":"home"},{"type":"divider"},{"label":"设置","value":"s"}]',
    })
    const dividers = el.shadowRoot!.querySelectorAll('[part="divider"]')
    expect(dividers.length).toBe(1)
    expect(dividers[0]!.getAttribute('role')).toBe('separator')
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(2)
  })

  it('loading 骨架屏：渲染 part="skeleton" 骨架行、不渲染菜单项', () => {
    stubMatchMedia(false)
    const el = mount({
      loading: '',
      items: '[{"label":"首页","value":"home"}]',
    })
    expect(el.shadowRoot!.querySelectorAll('[part="skeleton"]').length).toBe(4)
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(0)
    el.setAttribute('loading', '6')
    expect(el.shadowRoot!.querySelectorAll('[part="skeleton"]').length).toBe(6)
    el.removeAttribute('loading')
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(1)
  })

  it('shortcut：ctrl/cmd+b 折叠切换（仅 shortcut 属性开启时）', () => {
    stubMatchMedia(false)
    const el = mount({ shortcut: '' })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }))
    expect(el.hasAttribute('collapsed')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }))
    expect(el.hasAttribute('collapsed')).toBe(false)
    // metaKey 同样生效
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, bubbles: true }))
    expect(el.hasAttribute('collapsed')).toBe(true)
    const elNoShortcut = mount()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }))
    expect(elNoShortcut.hasAttribute('collapsed'), '无 shortcut 属性不劫持 ctrl+b').toBe(false)
  })

  it('键盘导航：ArrowDown/ArrowUp 在可见项间移动焦点，Home/End 跳首末', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"一","value":"a"},{"label":"二","value":"b"},{"label":"三","value":"c"}]',
    })
    const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    items[0]!.focus()
    el.shadowRoot!.querySelector('.nav')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    )
    expect(el.shadowRoot!.activeElement).toBe(items[1])
    el.shadowRoot!.querySelector('.nav')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(el.shadowRoot!.activeElement).toBe(items[2])
    el.shadowRoot!.querySelector('.nav')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(el.shadowRoot!.activeElement).toBe(items[1])
    el.shadowRoot!.querySelector('.nav')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(el.shadowRoot!.activeElement).toBe(items[0])
  })

  it('折叠态图标项包 oas-tooltip（label 提示、placement=right）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"首页","value":"home","icon":"star"}]',
      collapsed: '',
    })
    const tip = el.shadowRoot!.querySelector('oas-tooltip')!
    expect(tip.getAttribute('content')).toBe('首页')
    expect(tip.getAttribute('placement')).toBe('right')
    expect(tip.querySelectorAll('[part="item"]').length).toBe(1)
  })

  it('expand-on-hover：折叠图标条悬停临时展开的 CSS 规则存在；hover 不重复弹 tooltip，focus 保留', () => {
    stubMatchMedia(false)
    const el = mount({
      'expand-on-hover': '',
      collapsed: '',
      items: JSON.stringify([
        { label: '张伟', value: 'u1', avatarText: '张' },
        { label: '收件箱', value: 'inbox', icon: 'star' },
      ]),
    })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\[expand-on-hover\]:hover[^}]*width:\s*var\(--oas-sidebar-width/)
    expect(css).toMatch(/\[expand-on-hover\]:hover[^}]*\.item \.label[^}]*display:\s*inline/)
    const tips = [...el.shadowRoot!.querySelectorAll('oas-tooltip')]
    expect(tips.length, '折叠态每项仍有 tooltip 载体').toBe(2)
    for (const tip of tips)
      expect(tip.getAttribute('trigger'), '只保留 focus 通道，避免 hover 与展开文字重复').toBe('focus')
  })

  it('side=right：移动抽屉从右侧滑入（CSS 规则存在）', () => {
    stubMatchMedia(true)
    const el = mount({ side: 'right' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/side='right'\][^{]*\.panel[^}]*inset-inline-end:\s*0/)
    expect(css).toMatch(/side='right'\][^{]*\[part='trigger'\][^}]*inset-inline-end/)
  })

  it('移动抽屉边缘分隔线：面板活动边带 border-inline-end（--oas-color-border）且桌面基础规则不加边', () => {
    stubMatchMedia(true)
    const el = mount({ 'drawer-open': '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(
      /:host\(\[data-mobile\]\)\s+\.panel\s*\{[^}]*border-inline-end:\s*1px solid var\(--oas-color-border\)/,
    )
    // 桌面非 mobile 态不加边：避免与宿主/布局既有边框叠加
    expect(css).not.toMatch(
      /\n\.panel\s*\{[^}]*\bborder(?:-(?:inline-(?:start|end)|left|right|top|bottom|width|style|color))?\s*:/,
    )
  })

  it('variant：floating/inset 形态 CSS 规则存在（圆角外边距）', () => {
    stubMatchMedia(false)
    const el = mount({ variant: 'floating' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\[variant='floating'\][^}]*border-radius/)
    expect(css).toMatch(/\[variant='floating'\][^}]*box-shadow/)
    expect(css).toMatch(/\[variant='inset'\][^}]*border-radius/)
  })

  it('嵌套无图标项保留图标占位（图标占位不隐藏 + 宽度保留 18px，供子项 label 缩进对齐父项右侧）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"父项","value":"biz","icon":"star","children":[{"label":"子项","value":"users"}]}]',
    })
    const child = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"] [part="item"]')!
    const childIcon = child.querySelector('.icon') as HTMLElement
    // 嵌套无图标项：图标占位保留（不 hidden + 宽度 18px → label 缩进，不与父项齐平/更靠左；
    // 18px 为缩进收敛后的档位——24px 对无图标子项显空肥（实测评估后收敛）
    expect(childIcon.hidden, '嵌套无图标项图标占位不应隐藏').toBe(false)
    expect(getComputedStyle(childIcon).width, '嵌套图标占位宽度应保留（18px）').toBe('18px')
    // 像素级 label 缩进对齐（子 label 缩进父 label 右侧）由 qa-regression e2e 真布局断言覆盖
  })

  it('嵌套头像子项不保留空图标占位，普通无图标子项仍保留对齐占位', () => {
    stubMatchMedia(false)
    const el = mount({
      items: JSON.stringify([
        {
          label: '成员',
          value: 'members',
          icon: 'user',
          children: [
            {
              label: '张伟',
              value: 'u1',
              avatarText: '张',
              avatarColor: '#e11d48',
            },
            { label: '未分配', value: 'unassigned' },
          ],
        },
      ]),
    })
    const row = (value: string) =>
      el.shadowRoot!.querySelector<HTMLElement>(`[part="submenu"] [data-value="${value}"]`)!
    const avatarIcon = row('u1').querySelector('.icon') as HTMLElement
    const plainIcon = row('unassigned').querySelector('.icon') as HTMLElement
    expect(!!row('u1').querySelector('[part="avatar"]'), '头像仍应渲染').toBe(true)
    expect(avatarIcon.hidden, '头像已承担行首视觉内容，不应再保留空图标占位').toBe(true)
    expect(plainIcon.hidden, '普通无图标子项仍需占位维持层级缩进').toBe(false)
  })

  it('嵌套子菜单容器类名 .submenu 与嵌套按钮 .item.sub 不冲突（防容器样式串扰到按钮致激活背景溢出面板）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: '[{"label":"管理","value":"admin","icon":"star","children":[{"label":"用户","value":"users"}]}]',
    })
    const css = readShadowStyleText(el.shadowRoot!)
    // 容器规则（margin/border/padding-inline-start）只作用于 .submenu，不作用于 .sub（嵌套按钮类名）
    expect(css).toMatch(/\.submenu\s*\{[^}]*margin-inline-start/)
    expect(css).toMatch(/\.submenu\s*\{[^}]*border-inline-start/)
    expect(css).not.toMatch(/\.sub\s*\{[^}]*margin-inline-start/)
    // 嵌套按钮不带容器 margin/border（否则激活背景右移溢出面板右缘）
    const subBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"] [part="item"]')!
    const cs = getComputedStyle(subBtn)
    expect(cs.marginLeft === '' || cs.marginLeft === '0px', '嵌套按钮不应有容器 margin').toBe(true)
    expect(
      cs.borderLeftWidth === '' || cs.borderLeftWidth === '0px' || cs.borderLeftWidth === 'initial',
      '嵌套按钮不应有容器 border',
    ).toBe(true)
  })

  it('item hover 与宿主底色区分：hover 走 --oas-sidebar-item-hover-bg（默认 text-primary 6% 混色，不再与宿主 bg-hover 同 token）；active hover 加深一档', () => {
    stubMatchMedia(false)
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // hover 不再用 --oas-color-bg-hover（与宿主底色同 token → 零对比）
    expect(css).toMatch(/\.item:hover\s*\{[^}]*--oas-sidebar-item-hover-bg/)
    expect(css).toMatch(/\.item:hover\s*\{[^}]*color-mix\(in srgb, var\(--oas-color-text-primary\) 6%/)
    // active:hover 有独立加深档（14% → 20%）
    expect(css).toMatch(/\.item\.active:hover\s*\{[^}]*color-mix\(in srgb, var\(--oas-color-primary\) 20%/)
  })

  it('resizable：边缘拖拽条显隐（resizable 显示；无属性/折叠/移动态隐藏）', () => {
    stubMatchMedia(false)
    const el = mount({ resizable: '' })
    const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
    expect(rail.hidden).toBe(false)
    expect(rail.getAttribute('aria-label')).toBe('调整侧栏宽度')
    const elNo = mount()
    expect(elNo.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!.hidden).toBe(true)
    const elCollapsed = mount({ resizable: '', collapsed: '' })
    expect(elCollapsed.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!.hidden).toBe(true)
    stubMatchMedia(true)
    const elMobile = mount({ resizable: '' })
    expect(elMobile.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!.hidden).toBe(true)
  })

  it('resizable：拖拽 rail 写 width 属性（夹取 min/max）+ 松手派发 oas-resize', () => {
    stubMatchMedia(false)
    const el = mount({ resizable: '', width: '240px' })
    // happy-dom 无布局：stub host 宽度
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({
        width: 240,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 240,
        bottom: 600,
        height: 600,
        toJSON: () => ({}),
      }),
      configurable: true,
    })
    const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
    let detail: unknown
    el.addEventListener('oas-resize', (e) => (detail = (e as CustomEvent).detail))
    rail.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: 100,
        button: 0,
      }),
    )
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 160 }))
    expect(el.getAttribute('width')).toBe('300px')
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 40 }))
    expect(el.getAttribute('width')).toBe('180px')
    // min 夹取（默认 160）
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: -100 }))
    expect(el.getAttribute('width')).toBe('160px')
    // max 夹取（默认 480）
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 1000 }))
    expect(el.getAttribute('width')).toBe('480px')
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 200 }))
    expect(detail).toEqual({ width: 480 })
    // 拖拽后 width 属性驱动 CSS 变量（update 写入，不被清除）
    expect(el.style.getPropertyValue('--oas-sidebar-width')).toBe('480px')
  })

  it('resizable：side=right 拖拽方向取反（向左拖变宽）', () => {
    stubMatchMedia(false)
    const el = mount({ resizable: '', side: 'right', width: '240px' })
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({
        width: 240,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 240,
        bottom: 600,
        height: 600,
        toJSON: () => ({}),
      }),
      configurable: true,
    })
    const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
    rail.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: 100,
        button: 0,
      }),
    )
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 40 }))
    expect(el.getAttribute('width')).toBe('300px')
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 40 }))
  })

  it('resizable：方向键微调宽度（±8）+ Home/End 跳 min/max + resize-min/max 生效', () => {
    stubMatchMedia(false)
    const el = mount({
      resizable: '',
      width: '240px',
      'resize-min': '200',
      'resize-max': '300',
    })
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({
        width: 240,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 240,
        bottom: 600,
        height: 600,
        toJSON: () => ({}),
      }),
      configurable: true,
    })
    const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.getAttribute('width')).toBe('248px')
    // 再按 5 次 → 288；继续按 → 夹到 max 300
    for (let i = 0; i < 5; i++) rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.getAttribute('width')).toBe('288px')
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(el.getAttribute('width')).toBe('300px')
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(el.getAttribute('width')).toBe('200px')
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(el.getAttribute('width')).toBe('200px')
    rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(el.getAttribute('width')).toBe('300px')
  })

  it('resizable：width/resize-min/max 属性变更同步 rail aria 三件套（update 路径，不得残留 0 或旧值）', () => {
    stubMatchMedia(false)
    const el = mount({ resizable: '', width: '240px' })
    Object.defineProperty(el, 'getBoundingClientRect', {
      value: () => ({
        width: 240,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 240,
        bottom: 600,
        height: 600,
        toJSON: () => ({}),
      }),
      configurable: true,
    })
    const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
    // 初始（bind 早期 rect 可能为 0，update 后必须落到 width 属性真值）
    expect(rail.getAttribute('aria-valuenow')).toBe('240')
    // 宿主直接改 width 属性 → aria-valuenow 跟随
    el.setAttribute('width', '320px')
    expect(rail.getAttribute('aria-valuenow')).toBe('320')
    // resize-min/max 变更 → valuemin/valuemax 跟随
    el.setAttribute('resize-min', '180')
    el.setAttribute('resize-max', '400')
    expect(rail.getAttribute('aria-valuemin')).toBe('180')
    expect(rail.getAttribute('aria-valuemax')).toBe('400')
  })
})

// ===== 子元素声明式通道（oas-sidebar-item / oas-sidebar-divider） =====
// 与 menu/breadcrumb 同范式：items 属性显式设置时数据驱动优先，否则解析子元素收敛到同一渲染路径

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析） */
function mountSidebarChildren(html: string, attrs: Record<string, string> = {}): OASSidebar {
  const el = document.createElement('oas-sidebar') as OASSidebar
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.innerHTML = html
  // 与 mount() 同口径：存量用例统一 portal="off" 锁原位路径（portal 默认行为走独立 describe + e2e）
  if (!attrs.portal) el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

describe('OASSidebar 子元素声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('注册 oas-sidebar-item / oas-sidebar-divider 自定义元素', () => {
    expect(typeof customElements.get('oas-sidebar-item')).toBe('function')
    expect(typeof customElements.get('oas-sidebar-divider')).toBe('function')
  })

  it('基础：普通项/分组/divider/嵌套 children 混排解析渲染，与 items 通道一致', () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`
      <oas-sidebar-item value="dash" icon="star" group="概览">仪表盘</oas-sidebar-item>
      <oas-sidebar-item value="orders" icon="star" group="概览">订单</oas-sidebar-item>
      <oas-sidebar-divider></oas-sidebar-divider>
      <oas-sidebar-item value="biz" icon="star">业务管理
        <oas-sidebar-item value="users">用户</oas-sidebar-item>
        <oas-sidebar-item value="roles">角色</oas-sidebar-item>
      </oas-sidebar-item>
    `)
    const root = el.shadowRoot!
    // 分组标题渲染一次（组首项前）
    const titles = [...root.querySelectorAll('[part="group"]')]
    expect(titles.length).toBe(1)
    expect(titles[0]!.textContent).toBe('概览')
    // 分隔线
    expect(root.querySelectorAll('[part="divider"]').length).toBe(1)
    // 顶层 3 项 + 嵌套 2 项
    const items = root.querySelectorAll<HTMLElement>('[part="item"]')
    expect(items.length).toBe(5)
    expect(items[0]!.querySelector('.label')!.textContent).toBe('仪表盘')
    expect(items[4]!.querySelector('.label')!.textContent).toBe('角色')
    // 嵌套父项：默认收起，点击展开/收起（与 items 通道一致）
    const parent = root.querySelector<HTMLElement>('[part="item"][data-value="biz"]')!
    const sub = root.querySelector<HTMLElement>('[part="submenu"]')!
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(sub.hidden).toBe(true)
    expect(sub.querySelectorAll('[part="item"]').length).toBe(2)
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(sub.hidden).toBe(false)
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`<oas-sidebar-item value="child">子项</oas-sidebar-item>`, {
      items: JSON.stringify([
        { label: '数据项', value: 'data' },
        { label: '末项', value: 'last' },
      ]),
    })
    const labels = [...el.shadowRoot!.querySelectorAll('[part="item"] .label')].map((l) => l.textContent)
    expect(labels).toEqual(['数据项', '末项'])
    expect(el.shadowRoot!.querySelector('[data-value="child"]')).toBeNull()
  })

  it('属性映射：badge 数字/字符串、icon 注册表名渲染 SVG、group 组标题', () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`
      <oas-sidebar-item value="inbox" icon="star" badge="12" group="消息">收件箱</oas-sidebar-item>
      <oas-sidebar-item value="notice" badge="hot">通知</oas-sidebar-item>
    `)
    const root = el.shadowRoot!
    // 内部模型：纯数字 badge 转 number、非数字留 string（对齐 SidebarItem.badge 的 string|number）
    const model = (el as unknown as { _items: Array<{ badge?: string | number }> })._items
    expect(model[0]!.badge).toBe(12)
    expect(model[1]!.badge).toBe('hot')
    // 渲染层：徽标文本一致
    const badges = [...root.querySelectorAll('[part="badge"]')]
    expect(badges.length).toBe(2)
    expect(badges[0]!.textContent).toBe('12')
    expect(badges[1]!.textContent).toBe('hot')
    // icon 注册表名 → SVG
    expect(root.querySelectorAll('[data-value="inbox"] .icon svg').length).toBe(1)
    // group 组标题
    expect(root.querySelector('[part="group"]')!.textContent).toBe('消息')
  })

  it('MutationObserver：运行时 append oas-sidebar-item 后侧栏刷新出现新项', async () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`<oas-sidebar-item value="home">首页</oas-sidebar-item>`)
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(1)
    const item = document.createElement('oas-sidebar-item')
    item.setAttribute('value', 'about')
    item.textContent = '关于'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).toBe(2)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[data-value="about"] .label')!.textContent).toBe('关于')
  })

  it('MutationObserver：子项 badge 属性变化后徽标自动刷新', async () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`<oas-sidebar-item value="inbox">收件箱</oas-sidebar-item>`)
    expect(el.shadowRoot!.querySelector('[part="badge"]')).toBeNull()
    el.querySelector('oas-sidebar-item')!.setAttribute('badge', '5')
    await new Promise((r) => setTimeout(r, 0))
    expect(el.shadowRoot!.querySelector('[part="badge"]')!.textContent).toBe('5')
  })

  it('折叠态：collapsed + 子元素通道 → 图标条渲染（label 隐藏、tooltip 可达、分组标题隐藏）', () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(
      `
      <oas-sidebar-item value="home" icon="star" group="导航">首页</oas-sidebar-item>
      <oas-sidebar-item value="settings">设置</oas-sidebar-item>
      `,
      { collapsed: '' },
    )
    const root = el.shadowRoot!
    const items = [...root.querySelectorAll<HTMLElement>('[part="item"]')]
    expect(items.length).toBe(2)
    // 有 icon 项可见；无 icon 项整体隐藏（与 items 通道一致）
    expect(items[0]!.hidden).toBe(false)
    expect(items[1]!.hidden).toBe(true)
    // 图标项包 tooltip（label 提示、placement=right）
    const tip = root.querySelector('oas-tooltip')!
    expect(tip.getAttribute('content')).toBe('首页')
    expect(tip.getAttribute('placement')).toBe('right')
    expect(tip.querySelectorAll('[part="item"]').length).toBe(1)
    // 分组标题渲染但折叠态 CSS 隐藏（与 items 通道同一规则）
    expect(root.querySelector('[part="group"]')!.textContent).toBe('导航')
    const css = readShadowStyleText(root)
    expect(css).toMatch(/collapsed\][^{]*\.group-title\s*\{[^}]*display:\s*none/)
    expect(css).toMatch(/collapsed\][^{]*\.item \.label\s*\{[^}]*display:\s*none/)
  })

  it('嵌套父项展开/收起与子项选中在子元素通道下不变（collapsed 子树隐藏）', () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(`
      <oas-sidebar-item value="biz" icon="star">业务管理
        <oas-sidebar-item value="users">用户</oas-sidebar-item>
      </oas-sidebar-item>
    `)
    const root = el.shadowRoot!
    const parent = root.querySelector<HTMLElement>('[part="item"][data-value="biz"]')!
    const sub = root.querySelector<HTMLElement>('[part="submenu"]')!
    // 父项点击只切换展开，不派发 select
    let selectCount = 0
    el.addEventListener('oas-select', () => selectCount++)
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('true')
    expect(sub.hidden).toBe(false)
    expect(selectCount).toBe(0)
    // 子项点击派发 oas-select
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    root.querySelector<HTMLElement>('[part="submenu"] [part="item"]')!.click()
    expect(detail).toEqual({ value: 'users', label: '用户' })
    // 再点父项收起
    parent.click()
    expect(parent.getAttribute('aria-expanded')).toBe('false')
    expect(sub.hidden).toBe(true)
    // 折叠态：嵌套父项渲染为图标项 + flyout 子菜单（collapsed 触发重渲染，重新查询节点）
    el.setAttribute('collapsed', '')
    const parent2 = root.querySelector<HTMLElement>('[part="item"][data-value="biz"]')!
    expect(root.querySelector('[part="submenu"]'), '折叠态嵌套子树不渲染（改 flyout 承载）').toBeNull()
    expect(parent2.querySelector('.chevron'), '折叠态父项无内联展开箭头').toBeNull()
    // 新契约：flyout 模式父项挂 aria-haspopup + aria-expanded=false（开合面板语义）
    expect(parent2.getAttribute('aria-haspopup'), '折叠态父项应挂 aria-haspopup').toBe('true')
    expect(parent2.getAttribute('aria-expanded'), '初始收起').toBe('false')
    // 折叠态点击父项：打开 flyout（不派发父项 select——父项不是可导航页面）
    let collapsedDetail: unknown
    el.addEventListener('oas-select', (e) => (collapsedDetail = (e as CustomEvent).detail))
    parent2.click()
    const flyout2 = root.querySelector<HTMLElement>('[part="flyout"]')!
    expect(flyout2.hidden, '点击打开 flyout').toBe(false)
    expect(collapsedDetail, '父项点击不派发 select').toBeUndefined()
    // 同构 items 通道对照：折叠态同样无子树/无箭头、走 flyout
    const elItems = mount({
      collapsed: '',
      items: JSON.stringify([
        {
          label: '业务管理',
          value: 'biz',
          icon: 'star',
          children: [{ label: '用户', value: 'users' }],
        },
      ]),
    })
    const pItems = elItems.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="biz"]')!
    expect(elItems.shadowRoot!.querySelector('[part="submenu"]'), 'items 通道折叠态同样不渲染子树').toBeNull()
    expect(pItems.querySelector('.chevron'), 'items 通道折叠态同样无箭头').toBeNull()
    expect(elItems.shadowRoot!.querySelectorAll('[part="flyout"]').length, 'items 通道折叠态同样渲染 flyout').toBe(1)
  })
})

// ===== 图标通道与着色 =====
// customIcons 是模块级共享 Map（无清理 API）：本 describe 置于文件末尾，注册的自定义名
// 只影响其后不再有测试执行的文件区段；其中「同名覆盖」用内置 check（本文件其它测试不用
// check），避免污染其它测试高频使用的内置 star。vitest 默认按文件隔离模块，不影响其它测试文件。

describe('OASSidebar 图标通道与着色', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('registerIcon 注册的自定义图标名在 sidebar items 中渲染为对应 SVG（查表打通）', () => {
    stubMatchMedia(false)
    registerIcon('sidebar-custom-rocket', '<path d="M1 1 L15 15"/>')
    const el = mount({
      items: JSON.stringify([{ label: '任务', value: 'task', icon: 'sidebar-custom-rocket' }]),
    })
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('.icon svg')
    expect(svg!.tagName.toLowerCase(), 'registerIcon 注册的自定义图标应渲染为 SVG').toBe('svg')
    expect(svg!.querySelector('path')!.getAttribute('d')).toBe('M1 1 L15 15')
  })

  it('同名覆盖：registerIcon 与内置同名时 sidebar 用自定义版（customIcons 优先）', () => {
    stubMatchMedia(false)
    registerIcon('check', '<path d="M2 2 L14 14"/>') // 与内置 check 同名 → 自定义版覆盖
    const el = mount({
      items: JSON.stringify([{ label: '完成', value: 'done', icon: 'check' }]),
    })
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('.icon svg')
    expect(svg!.tagName.toLowerCase(), '自定义图标覆盖同名内置').toBe('svg')
    expect(svg!.querySelector('path')!.getAttribute('d')).toBe('M2 2 L14 14')
  })

  it('iconColor 显式时 svg stroke 为该色值；未给时保持 currentColor（既有行为零回归）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a', icon: 'star', iconColor: '#f50' },
        { label: '二', value: 'b', icon: 'star' },
      ]),
    })
    const svgs = el.shadowRoot!.querySelectorAll<SVGSVGElement>('.icon svg')
    expect(svgs[0]!.getAttribute('stroke')).toBe('#f50')
    expect(svgs[1]!.getAttribute('stroke')).toBe('currentColor')
  })

  it('iconColor 显式时内置单色 path 的 currentColor 也被替换为该色（否则 path 压过 svg 外层）', () => {
    stubMatchMedia(false)
    const el = mount({
      items: JSON.stringify([{ label: '一', value: 'a', icon: 'star', iconColor: '#f50' }]),
    })
    const path = el.shadowRoot!.querySelector<SVGPathElement>('.icon svg path')
    expect(path!.getAttribute('stroke'), '内置 path 的 currentColor 应被 iconColor 替换').toBe('#f50')
  })

  it('彩色自定义 SVG（path 自带 stroke 属性）保留自带色，外层不强制覆盖', () => {
    stubMatchMedia(false)
    registerIcon('sidebar-color-heart', '<path d="M2 2 L14 14" stroke="#0a0" fill="none"/>')
    const el = mount({
      items: JSON.stringify([{ label: '徽标', value: 'logo', icon: 'sidebar-color-heart' }]),
    })
    const path = el.shadowRoot!.querySelector<SVGPathElement>('.icon svg path')
    expect(path!.tagName.toLowerCase(), '彩色自定义 SVG 应渲染').toBe('path')
    expect(path!.getAttribute('stroke'), 'path 自带 stroke 应保留（外层 stroke 不干扰）').toBe('#0a0')
  })

  it('折叠态 tooltip 图标与展开态同色（iconColor 一致性）', () => {
    stubMatchMedia(false)
    const el = mount({
      collapsed: '',
      items: JSON.stringify([{ label: '首页', value: 'home', icon: 'star', iconColor: '#0af' }]),
    })
    const tip = el.shadowRoot!.querySelector('oas-tooltip')
    const svg = tip!.querySelector<SVGSVGElement>('svg')
    expect(svg!.getAttribute('stroke')).toBe('#0af')
  })

  it('子元素声明式通道：oas-sidebar-item 的 icon-color 属性映射到 iconColor（双通道一致）', () => {
    stubMatchMedia(false)
    const el = new OASSidebar()
    el.innerHTML = `<oas-sidebar-item value="home" icon="star" icon-color="#f0a">首页</oas-sidebar-item>`
    document.body.appendChild(el)
    const svg = el.shadowRoot!.querySelector<SVGSVGElement>('.icon svg')
    expect(svg!.tagName.toLowerCase(), '子元素 icon 应渲染').toBe('svg')
    expect(svg!.getAttribute('stroke'), 'icon-color 应映射为 iconColor 生效').toBe('#f0a')
  })

  it('背景开口 --oas-sidebar-bg：默认回落 var 链（不硬编码），三形态各自默认', () => {
    const el = new OASSidebar()
    document.body.appendChild(el)
    const stl = readShadowStyleText(el.shadowRoot!)
    // 默认/inset 回落 bg-hover、floating 回落 bg——var 链锚定基础 token（主题/暗色/品牌定制自动传导）
    expect(stl).toMatch(/:host\s*\{[^}]*background:\s*var\(--oas-sidebar-bg,\s*var\(--oas-color-bg-hover\)\)/)
    expect(stl).toMatch(
      /:host\(\[variant='floating'\]\)\s*\{[^}]*background:\s*var\(--oas-sidebar-bg,\s*var\(--oas-color-bg\)\)/,
    )
    expect(stl).toMatch(
      /:host\(\[variant='inset'\]\)\s*\{[^}]*background:\s*var\(--oas-sidebar-bg,\s*var\(--oas-color-bg-hover\)\)/,
    )
  })

  it('hide-toggle + 空 header 槽：头部整体塌陷（不再留 24px 死缝）', () => {
    stubMatchMedia(false)
    const el = mount({ 'hide-toggle': '' })
    const head = el.shadowRoot!.querySelector<HTMLElement>('[part="head"]')!
    expect(head.hidden, '无 header 内容且关闭按钮隐藏时 head 应隐藏').toBe(true)
    // 有 header 内容时保留头部
    const el2 = mount({ 'hide-toggle': '' })
    const header = document.createElement('div')
    header.setAttribute('slot', 'header')
    header.textContent = '工作区'
    el2.appendChild(header)
    // happy-dom 不保证自动派发 slotchange：显式派发以验证监听
    el2.shadowRoot!.querySelector('slot[name="header"]')!.dispatchEvent(new Event('slotchange'))
    const head2 = el2.shadowRoot!.querySelector<HTMLElement>('[part="head"]')!
    expect(head2.hidden, '有 header 内容时 head 保留').toBe(false)
    // 未设置 hide-toggle 时保持原行为（即使 header 为空）
    const el3 = mount({})
    expect(el3.shadowRoot!.querySelector<HTMLElement>('[part="head"]')!.hidden).toBe(false)
  })

  it('footer slot：空 footer 隐藏；有内容时 sticky 钉底（真实滚动几何在 e2e）', async () => {
    const el = mount({})
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css, 'footer 常驻需 sticky 钉底').toMatch(/\.foot\s*\{[^}]*position:\s*sticky[^}]*bottom:\s*0/)
    const foot = el.shadowRoot!.querySelector<HTMLElement>('[part="foot"]')!
    expect(foot.hidden, '空 footer 不占底部空白').toBe(true)
    expect(el.shadowRoot!.querySelectorAll('[part="body"] slot:not([name])').length, '默认菜单内容仍由 body 承载').toBe(
      1,
    )

    const footer = document.createElement('div')
    footer.setAttribute('slot', 'footer')
    footer.textContent = '成员筛选'
    el.appendChild(footer)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(foot.hidden, 'footer 有内容时显示').toBe(false)

    footer.remove()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(foot.hidden, 'footer 内容移除后重新隐藏').toBe(true)
  })

  it('hide-toggle + 空 header：移动抽屉打开时头部保留（关闭按钮可见），关闭后收起', () => {
    stubMatchMedia(true)
    const el = mount({ 'hide-toggle': '' })
    const head = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="head"]')!
    const close = (): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="close"]')!
    expect(head().hidden, '抽屉未开：头部塌陷').toBe(true)
    el.openDrawer()
    expect(close().hidden).toBe(false)
    expect(head().hidden, '抽屉打开：关闭按钮需要头部容器').toBe(false)
    el.closeDrawer()
    expect(head().hidden).toBe(true)
  })

  it('hide-toggle：桌面折叠按钮隐藏（宿主 opt-out）；默认显示', () => {
    stubMatchMedia(false)
    const el = mount({ 'hide-toggle': '' })
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')
    expect(toggle!.hidden, 'hide-toggle 时折叠按钮应隐藏').toBe(true)
    // 对照：无属性时桌面显示
    const el2 = mount({})
    const toggle2 = el2.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')
    expect(toggle2!.hidden, '默认桌面应显示折叠按钮').toBe(false)
    // observedAttributes 覆盖（属性动态变化可触发 update）
    expect(OASSidebar.observedAttributes).toContain('hide-toggle')
  })

  it('RTL：dir=rtl 下 data-rtl 标记 + 移动抽屉滑入方向镜像（data-rtl 机制，不用 :dir）', () => {
    stubMatchMedia(true)
    const el = mount({ dir: 'rtl' })
    expect(el.hasAttribute('data-rtl'), 'RTL 宿主应标记 data-rtl').toBe(true)
    const stl = readShadowStyleText(el.shadowRoot!)
    // 抽屉贴行内起点（RTL 视觉右缘），关闭态藏到右外（transform 物理向量经 data-rtl 镜像）；
    // 镜像位移只在移动抽屉态生效，桌面 RTL 不得被移出宿主
    expect(stl).toMatch(/\.panel\s*\{[^}]*inset-inline-start:\s*0/)
    expect(stl).toMatch(/:host\(\[data-mobile\]\[data-rtl\]\)\s+\.panel\s*\{[^}]*translateX\(100%\)/)
    expect(stl).not.toMatch(/:host\(\[data-rtl\]\)\s+\.panel\s*\{[^}]*translateX\(100%\)/)
    // side=right + RTL 组合规则存在
    expect(stl).toMatch(/:host\(\[data-mobile\]\[side='right'\]\[data-rtl\]\)\s+\.panel\s*\{[^}]*translateX\(-100%\)/)
    // 不再用 :dir() 伪类（统一 data-rtl 机制，浏览器兼容）
    expect(stl).not.toContain(':dir(')
    // rail 拖拽/键盘 delta 的 RTL 取反规则内联在逻辑中（见对应行为测试）
  })

  it('RTL：dir=rtl 折叠按钮箭头字符镜像（语义=展开方向随视觉换边）', () => {
    stubMatchMedia(false)
    const el = mount({ dir: 'rtl', collapsed: '' })
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')
    expect(toggle!.textContent).toBe('«')
    el.removeAttribute('collapsed')
    expect(toggle!.textContent).toBe('»')
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 document keydown 与 window scroll 监听恢复（匿名闭包类字段化 + onReconnect 重挂）', () => {
    const el = mount()
    const host = el as unknown as {
      handleDocKeydown: (e: KeyboardEvent) => void
      handleViewportScrollResize: (e?: Event) => void
    }
    expect(host.handleDocKeydown, 'document keydown 闭包已类字段化（接线前置）').toBeTypeOf('function')
    expect(host.handleViewportScrollResize, 'window scroll/resize 闭包已类字段化（接线前置）').toBeTypeOf('function')
    const origKey = host.handleDocKeydown.bind(el)
    const origScroll = host.handleViewportScrollResize.bind(el)
    let keyCalls = 0
    let scrollCalls = 0
    host.handleDocKeydown = (e: KeyboardEvent): void => {
      keyCalls++
      origKey(e)
    }
    host.handleViewportScrollResize = (e?: Event): void => {
      scrollCalls++
      origScroll(e)
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))
    window.dispatchEvent(new Event('scroll'))
    expect(keyCalls, '重连后 document keydown 监听恢复').toBe(1)
    expect(scrollCalls, '重连后 window scroll 监听恢复').toBe(1)
  })
})

describe('onReconnect mq change 监听恢复（重连后媒体断点切换不失效）', () => {
  it('断开重连后 mq change 监听恢复（spy 断言重挂）', () => {
    const el = mount({ collapsed: '' })
    const host = el as unknown as { mq: MediaQueryList | null }
    // mq 实例在场（syncMq 已建）；断开重连后 mq 的 change 监听应恢复（cleanup 摘除 → onReconnect 补挂）
    const mq = host.mq!
    let adds = 0
    const origAdd = mq.addEventListener.bind(mq)
    mq.addEventListener = ((...args: Parameters<typeof mq.addEventListener>) => {
      adds++
      return origAdd(...args)
    }) as typeof mq.addEventListener
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    expect(adds, '重连后 mq change 监听恢复一次（onReconnect 补挂不叠）').toBe(1)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（resizeMin → resizeMinPx / resizeMax → resizeMaxPx）。
describe('OASSidebar 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    stubMatchMedia(false)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('property 写入 resizeMin / resizeMax 后 rail Home/End 调整不抛错', () => {
    const el = mount({
      resizable: '',
      width: '240px',
      'resize-min': '200',
      'resize-max': '300',
    })
    const rec = el as unknown as Record<string, unknown>
    rec.resizeMin = 1
    rec.resizeMax = 1
    const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
    expect(() => rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))).not.toThrow()
    expect(el.getAttribute('width')).toBe('200px')
    expect(() => rail.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))).not.toThrow()
    expect(el.getAttribute('width')).toBe('300px')
  })
})

// ===== 移动抽屉焦点管理（打开入焦 / 关闭回焦 / dialog 语义 / Tab 约束） =====

describe('OASSidebar 移动抽屉焦点', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    stubMatchMedia(true)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
  })

  it('打开后聚焦面板内首个可聚焦元素（关闭钮/nav 项），并标记 role=dialog + aria-modal', () => {
    const el = mount()
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    trigger.focus()
    el.openDrawer()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
    expect(panel.getAttribute('role')).toBe('dialog')
    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(panel.hasAttribute('aria-hidden'), '打开的抽屉不能 aria-hidden').toBe(false)
    const active = el.shadowRoot!.activeElement as HTMLElement | null
    expect(panel.contains(active!), '打开后焦点必须进入抽屉').toBe(true)
  })

  it('关闭后移除 dialog 语义、aria-hidden=true，焦点回到触发器', () => {
    const el = mount()
    const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
    trigger.focus()
    el.openDrawer()
    el.closeDrawer()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
    expect(panel.hasAttribute('role')).toBe(false)
    expect(panel.hasAttribute('aria-modal')).toBe(false)
    expect(panel.getAttribute('aria-hidden')).toBe('true')
    expect(el.shadowRoot!.activeElement, '关闭回焦触发器').toBe(trigger)
  })

  it('Tab 在抽屉内循环（焦点不逃逸到面板外）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
      ]),
    })
    el.openDrawer()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const focusables = [...panel.querySelectorAll<HTMLElement>('button:not([hidden]):not([disabled])')]
    expect(focusables.length).toBeGreaterThan(1)
    const last = focusables[focusables.length - 1]!
    last.focus()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))
    const active = el.shadowRoot!.activeElement as HTMLElement | null
    expect(active).toBe(focusables[0])
  })
})

// ===== 二次断连：全局监听幂等移除 =====
//
// 基类 onCleanup 首次 disconnect 执行后清空；onReconnect 会重新挂 document keydown/pointerdown
// 与 window scroll/resize，二次 disconnect 必须再摘一次。
describe('OASSidebar 二次断连全局监听清理', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    stubMatchMedia(false)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('重连后再断开：document keydown/pointerdown 与 window scroll/resize 监听被移除', () => {
    const el = mount()
    el.remove()
    document.body.appendChild(el) // 重连：onReconnect 重挂全局监听
    const docRemove = vi.spyOn(document, 'removeEventListener')
    const winRemove = vi.spyOn(window, 'removeEventListener')
    el.remove()
    expect(docRemove).toHaveBeenCalledWith('keydown', expect.any(Function))
    expect(docRemove).toHaveBeenCalledWith('pointerdown', expect.any(Function), true)
    expect(winRemove).toHaveBeenCalledWith('scroll', expect.any(Function), true)
    expect(winRemove).toHaveBeenCalledWith('resize', expect.any(Function))
  })

  it('二次断开后 ctrl+b 不再切换折叠（监听确实摘除）', () => {
    const el = mount({ shortcut: '' })
    el.remove()
    document.body.appendChild(el)
    el.remove()
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'b',
        ctrlKey: true,
        cancelable: true,
      }),
    )
    expect(el.hasAttribute('collapsed'), '残留监听会切换折叠').toBe(false)
  })
})

// ===== 键盘重排（Alt+↑/↓ 逐条移动）=====
// 焦点条目 Alt+ArrowUp/ArrowDown 与同级相邻项交换位置；焦点跟随条目（防失焦）；
// 派发 oas-reorder（detail { index, from, to, key? }，from/to 为同级数组内位次）与 oas-change（新序）。
// disabled 条目为墙；分隔线与组界（相邻项 group 不同）同为墙；flyout 内子项不重排。
describe('OASSidebar 键盘重排（Alt+↑/↓）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    stubMatchMedia(false)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const itemBtns = (el: OASSidebar): HTMLElement[] => [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('.nav [part="item"]'),
  ]
  const values = (el: OASSidebar): string[] => itemBtns(el).map((b) => b.dataset.value ?? '')
  const altKey = (key: string): KeyboardEvent =>
    new KeyboardEvent('keydown', { key, altKey: true, bubbles: true, composed: true, cancelable: true })

  it('Alt+↓：相邻交换 + oas-reorder { index, from, to, key } + oas-change 新序 + 焦点跟随 + items 属性回写', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
        { label: '三', value: 'c' },
      ]),
    })
    let reorder: Record<string, unknown> | undefined
    let change: { value?: Array<{ value?: string }> } | undefined
    let bubbles = false
    el.addEventListener('oas-reorder', (e) => {
      reorder = (e as CustomEvent).detail
      bubbles = e.bubbles && e.composed
    })
    el.addEventListener('oas-change', (e) => (change = (e as CustomEvent).detail))
    const btns = itemBtns(el)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowDown'))
    expect(values(el)).toEqual(['b', 'a', 'c'])
    expect(reorder).toEqual({ index: 1, from: 0, to: 1, key: 'a' })
    expect(bubbles, 'oas-reorder bubbles+composed').toBe(true)
    expect(change?.value?.map((i) => i.value)).toEqual(['b', 'a', 'c'])
    // items 属性通道：新序回写 items 属性（受控持久化）
    expect(JSON.parse(el.getAttribute('items')!).map((i: { value: string }) => i.value)).toEqual(['b', 'a', 'c'])
    // 焦点跟随条目：value=a 的按钮仍持有焦点
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value).toBe('a')
  })

  it('Alt+↑：末项上移相邻交换', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
        { label: '三', value: 'c' },
      ]),
    })
    let reorder: Record<string, unknown> | undefined
    el.addEventListener('oas-reorder', (e) => (reorder = (e as CustomEvent).detail))
    const btns = itemBtns(el)
    btns[2]!.focus()
    btns[2]!.dispatchEvent(altKey('ArrowUp'))
    expect(values(el)).toEqual(['a', 'c', 'b'])
    expect(reorder).toEqual({ index: 1, from: 2, to: 1, key: 'c' })
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value).toBe('c')
  })

  it('边界：首项 Alt+↑ / 末项 Alt+↓ 零位移零事件', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reorder', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    const btns = itemBtns(el)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowUp'))
    btns[1]!.focus()
    btns[1]!.dispatchEvent(altKey('ArrowDown'))
    expect(values(el)).toEqual(['a', 'b'])
    expect(fired).toBe(0)
  })

  it('无 Alt 的方向键仍是焦点导航（不重排）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reorder', () => fired++)
    const btns = itemBtns(el)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }))
    expect(values(el)).toEqual(['a', 'b'])
    expect(fired).toBe(0)
    expect(el.shadowRoot!.activeElement).toBe(btns[1])
  })

  it('disabled 项为墙：相邻 disabled 时两侧都不可移入/移出；方向键导航跳过 disabled', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b', disabled: true },
        { label: '三', value: 'c' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reorder', () => fired++)
    el.addEventListener('oas-change', () => fired++)
    const btns = itemBtns(el)
    // disabled 项渲染为禁用按钮，不声明快捷键
    expect(btns[1]!.hasAttribute('disabled')).toBe(true)
    expect(btns[1]!.hasAttribute('aria-keyshortcuts')).toBe(false)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowDown'))
    btns[2]!.focus()
    btns[2]!.dispatchEvent(altKey('ArrowUp'))
    expect(values(el)).toEqual(['a', 'b', 'c'])
    expect(fired).toBe(0)
    // 方向键导航跳过 disabled 项
    btns[0]!.focus()
    btns[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }))
    expect(el.shadowRoot!.activeElement).toBe(btns[2])
  })

  it('分隔线为墙：与 divider 相邻不可交换', () => {
    const el = mount({
      items: JSON.stringify([{ label: '一', value: 'a' }, { type: 'divider' }, { label: '二', value: 'b' }]),
    })
    let fired = 0
    el.addEventListener('oas-reorder', () => fired++)
    const btns = itemBtns(el)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowDown'))
    btns[1]!.focus()
    btns[1]!.dispatchEvent(altKey('ArrowUp'))
    expect(values(el)).toEqual(['a', 'b'])
    expect(fired).toBe(0)
  })

  it('组界为墙：相邻项 group 不同不可交换；同组可交换', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a', group: 'g1' },
        { label: '二', value: 'b', group: 'g2' },
        { label: '三', value: 'c', group: 'g2' },
      ]),
    })
    let fired = 0
    el.addEventListener('oas-reorder', () => fired++)
    const btns = itemBtns(el)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowDown'))
    expect(values(el)).toEqual(['a', 'b', 'c'])
    expect(fired).toBe(0)
    // 同组（g2）内可交换
    btns[2]!.focus()
    btns[2]!.dispatchEvent(altKey('ArrowUp'))
    expect(values(el)).toEqual(['a', 'c', 'b'])
    expect(fired).toBe(1)
  })

  it('嵌套 children：同级数组内交换（from/to 为同级位次）', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '父',
          value: 'p',
          children: [
            { label: '子一', value: 'x' },
            { label: '子二', value: 'y' },
          ],
        },
      ]),
    })
    // 展开父项（子按钮在 submenu 内渲染）
    itemBtns(el)[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    let reorder: Record<string, unknown> | undefined
    el.addEventListener('oas-reorder', (e) => (reorder = (e as CustomEvent).detail))
    const btns = itemBtns(el)
    // 展开后按钮序：p, x, y
    expect(values(el)).toEqual(['p', 'x', 'y'])
    btns[1]!.focus()
    btns[1]!.dispatchEvent(altKey('ArrowDown'))
    expect(values(el)).toEqual(['p', 'y', 'x'])
    expect(reorder).toEqual({ index: 1, from: 0, to: 1, key: 'x' })
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value).toBe('x')
  })

  it('子元素声明式通道：交换 light DOM 子项并焦点跟随', () => {
    const el = mountSidebarChildren(`
      <oas-sidebar-item value="a">一</oas-sidebar-item>
      <oas-sidebar-item value="b">二</oas-sidebar-item>
      <oas-sidebar-item value="c">三</oas-sidebar-item>
    `)
    let reorder: Record<string, unknown> | undefined
    el.addEventListener('oas-reorder', (e) => (reorder = (e as CustomEvent).detail))
    const btns = itemBtns(el)
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowDown'))
    expect([...el.querySelectorAll('oas-sidebar-item')].map((i) => i.getAttribute('value'))).toEqual(['b', 'a', 'c'])
    expect(values(el)).toEqual(['b', 'a', 'c'])
    expect(reorder).toEqual({ index: 1, from: 0, to: 1, key: 'a' })
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value).toBe('a')
  })

  it('aria-keyshortcuts 声明在菜单项按钮上', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '一', value: 'a' },
        { label: '二', value: 'b' },
      ]),
    })
    for (const b of itemBtns(el)) {
      expect(b.getAttribute('aria-keyshortcuts')).toBe('Alt+ArrowUp Alt+ArrowDown')
    }
  })

  // —— 回归：焦点回寻不得拼属性选择器——值含引号/反斜杠时 `[data-value="${value}"]`
  //    是非法选择器，querySelectorAll 抛 SyntaxError，焦点跟随与 oas-reorder/oas-change 全断
  it('value 含引号/反斜杠：Alt+↓ 交换不抛错、焦点跟随被移项、事件照常派发', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '引用', value: 'he said "hi"' },
        { label: '反斜杠', value: 'path\\to' },
      ]),
    })
    let reorder: Record<string, unknown> | undefined
    el.addEventListener('oas-reorder', (e) => (reorder = (e as CustomEvent).detail))
    const btns = itemBtns(el)
    expect(btns[0]!.dataset.value, '前置：含引号 value 正常渲染到 dataset').toBe('he said "hi"')
    btns[0]!.focus()
    btns[0]!.dispatchEvent(altKey('ArrowDown'))
    expect(values(el), '含引号 value 重排照常交换').toEqual(['path\\to', 'he said "hi"'])
    expect(reorder, '含引号 value 重排事件照常派发').toEqual({ index: 1, from: 0, to: 1, key: 'he said "hi"' })
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value,
      '焦点跟随被移项（回寻按 dataset.value 遍历，不抛错不丢焦）',
    ).toBe('he said "hi"')
  })
})

// —— portal 默认行为（策略翻转的结构断言；定位精度与焦点流由真浏览器 e2e 覆盖，
//    happy-dom 对跨 shadow 焦点与 computed z-index 解析受限，见上方 mount() 注释）——
describe('OASSidebar portal 默认行为', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function portalHost(kind: 'drawer' | 'flyout'): HTMLElement | null {
    return document.querySelector<HTMLElement>(`.oas-portal-sidebar-${kind}`)
  }

  /** 折叠态含树形 children 的 items（父项带 icon → flyout 模式） */
  const TREE_ITEMS = JSON.stringify([
    { label: '业务', value: 'biz', icon: 'edit', children: [{ label: '订单管理', value: 'ord' }] },
    { label: '设置', value: 'settings', icon: 'gear' },
  ])

  it('portal 属性已注册（observedAttributes 含 portal）', () => {
    expect(OASSidebar.observedAttributes).toContain('portal')
  })

  it('drawer-open 打开 → 遮罩+面板整层移入 body 级宿主（含状态镜像）；关闭 → 原位还原', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', side: 'left' })
    // 触发钮 portal 化后驻留触发钮宿主 shadow（跨位置点击；机制见「portal 移动触发钮」describe）
    document
      .querySelector<HTMLElement>('.oas-portal-sidebar-trigger')!
      .shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!
      .click()
    const host = portalHost('drawer')
    expect(host, '打开后 portal 宿主在场').toBeInstanceOf(HTMLElement)
    const layer = host!.shadowRoot!.querySelector<HTMLElement>('.drawer-layer')
    expect(layer, '层容器在宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(layer!.querySelector('.panel'), '面板在层容器内').toBeInstanceOf(HTMLElement)
    expect(layer!.querySelector('.mask'), '遮罩在层容器内').toBeInstanceOf(HTMLElement)
    expect(layer!.querySelector('.panel')!.classList.contains('drawer-open'), '打开态随面板迁移').toBe(true)
    expect(el.shadowRoot!.querySelector('.panel'), '组件 shadow 内已无面板').toBeNull()
    // 宿主状态镜像：面板/遮罩的 :host([data-mobile]) / [data-rtl] / [side] 规则前提
    expect(host!.hasAttribute('data-mobile'), 'data-mobile 已镜像到宿主 div').toBe(true)
    expect(host!.hasAttribute('side'), 'side 已镜像到宿主 div').toBe(true)
    // 关闭 → 原位还原（panel 回 aside、mask 回 shadow 根末位、层容器不残留、宿主移除）
    el.closeDrawer()
    expect(portalHost('drawer'), '关闭后宿主移除无孤儿').toBeNull()
    const panel = el.shadowRoot!.querySelector('.panel')
    expect(el.shadowRoot!.querySelector('aside')!.contains(panel), '面板还原回 aside 内（桌面布局前提）').toBe(true)
    expect(el.shadowRoot!.lastElementChild, '遮罩还原回 shadow 根末位（模板序）').toBe(
      el.shadowRoot!.querySelector('.mask'),
    )
    expect(el.shadowRoot!.querySelector('.drawer-layer'), '层容器不残留').toBeNull()
  })

  it('portal="off"：抽屉面板留在组件 shadow、宿主不出现', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'off' })
    el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click()
    expect(portalHost('drawer')).toBeNull()
    expect(el.shadowRoot!.querySelector('.panel')!.classList.contains('drawer-open'), '原位打开态正常').toBe(true)
    el.closeDrawer()
    expect(el.shadowRoot!.querySelector('.panel'), '原位面板不搬移').toBeInstanceOf(HTMLElement)
  })

  it('连续开合三次：无孤儿宿主、每次面板/遮罩都还原原位', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on' })
    for (let i = 0; i < 3; i++) {
      el.openDrawer()
      expect(portalHost('drawer'), `第 ${i + 1} 次打开宿主在场`).toBeInstanceOf(HTMLElement)
      expect(document.querySelectorAll('.oas-portal-sidebar-drawer').length, '同时只有一个宿主').toBe(1)
      el.closeDrawer()
      expect(portalHost('drawer'), `第 ${i + 1} 次关闭后宿主移除`).toBeNull()
      expect(el.shadowRoot!.querySelector('.drawer-layer'), `第 ${i + 1} 次关闭后层容器不残留`).toBeNull()
      expect(
        el.shadowRoot!.querySelector('aside')!.contains(el.shadowRoot!.querySelector('.panel')),
        `第 ${i + 1} 次关闭后面板还原 aside`,
      ).toBe(true)
    }
  })

  it('打开态断连：宿主回收无孤儿；重连后抽屉仍开 → 宿主重建（重连恢复）', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: JSON.stringify([{ label: '首页', value: 'home' }]) })
    el.openDrawer()
    expect(portalHost('drawer'), '前置：开态宿主在场').toBeInstanceOf(HTMLElement)
    // 路由切换 / v-if 场景：开态直接移除元素，宿主与面板须一并回收
    el.remove()
    expect(portalHost('drawer'), '开态断连后宿主已回收').toBeNull()
    document.body.appendChild(el)
    expect(el.hasAttribute('drawer-open'), '重连后抽屉仍为打开态').toBe(true)
    expect(portalHost('drawer'), '重连恢复宿主（打开边沿重挂）').toBeInstanceOf(HTMLElement)
    el.closeDrawer()
    expect(portalHost('drawer'), '重连后关闭照常回收').toBeNull()
  })

  it('折叠 flyout：点击父项 → flyout 移入宿主；Esc 关闭 → 还原回 item-block、宿主移除', () => {
    // 桌面态显式钉死：挡住同文件先前用例的 matchMedia stub 泄漏（stubGlobal 无自动还原）
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE_ITEMS })
    const block = el.shadowRoot!.querySelector<HTMLElement>('.item-block')!
    const btn = block.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.click()
    const host = portalHost('flyout')
    expect(host, 'flyout 宿主在场').toBeInstanceOf(HTMLElement)
    const flyout = host!.shadowRoot!.querySelector('[part="flyout"]')
    expect(flyout, 'flyout 在宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(btn.getAttribute('aria-expanded'), '父项展开态置位').toBe('true')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(portalHost('flyout'), 'Esc 关闭后宿主移除').toBeNull()
    expect(block.querySelector('[part="flyout"]'), 'flyout 还原回 item-block').toBeInstanceOf(HTMLElement)
    expect(btn.getAttribute('aria-expanded'), '父项展开态复位').toBe('false')
  })

  it('flyout portal 态：宿主内 pointerdown 不关（外点判定扩宿主），宿主外 pointerdown 关闭', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE_ITEMS })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.click()
    const host = portalHost('flyout')!
    const flyout = host.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    // 面板搬入宿主后事件 retarget 到宿主——宿主在 composedPath 内即「内部」（不关）
    flyout.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(btn.getAttribute('aria-expanded'), '宿主内 pointerdown 不误关').toBe('true')
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(btn.getAttribute('aria-expanded'), '宿主外 pointerdown 关闭').toBe('false')
    expect(portalHost('flyout'), '外点关闭后宿主移除').toBeNull()
  })

  it('flyout portal 态：宿主内滚动不关（内部滚动源豁免扩宿主），页面滚动关闭', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE_ITEMS })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.click()
    const host = portalHost('flyout')!
    const flyout = host.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    // flyout 自身超长滚动（overflow-y:auto）：fixed 面板锚点未位移，不得脱锚误关
    flyout.dispatchEvent(new Event('scroll'))
    expect(btn.getAttribute('aria-expanded'), '宿主内滚动源不误关').toBe('true')
    window.dispatchEvent(new Event('scroll'))
    expect(btn.getAttribute('aria-expanded'), '页面滚动关闭（fixed 脱锚惯例）').toBe('false')
    expect(portalHost('flyout'), '滚动关闭后宿主移除').toBeNull()
  })

  it('flyout 会话复用判定：打开后改 items 重建菜单 → 会话回收无孤儿宿主（重建重挂防孤儿）', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE_ITEMS })
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!.click()
    expect(portalHost('flyout'), '前置：宿主在场').toBeInstanceOf(HTMLElement)
    // 宿主改 items → renderItems 重建 nav（旧 flyout DOM 随之作废）→ 会话必须回收
    el.setAttribute('items', JSON.stringify([{ label: '新菜单', value: 'new', icon: 'gear' }]))
    expect(portalHost('flyout'), '菜单重建后旧会话回收').toBeNull()
    expect(el.shadowRoot!.querySelector('[part="flyout"]'), '重建后无 flyout（新 items 无 children）').toBeNull()
  })

  it('flyout hover 关闭计时路径：宿主移除、面板还原回 item-block', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', portal: 'on', items: TREE_ITEMS })
      const block = el.shadowRoot!.querySelector<HTMLElement>('.item-block')!
      const btn = block.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      btn.dispatchEvent(new Event('pointerenter'))
      vi.advanceTimersByTime(200) // hover 开延迟 150ms → 打开
      expect(portalHost('flyout'), 'hover 打开后宿主在场').toBeInstanceOf(HTMLElement)
      block.dispatchEvent(new Event('pointerleave'))
      vi.advanceTimersByTime(400) // hover 关宽限 300ms → 关闭
      expect(portalHost('flyout'), 'hover 关闭计时后宿主移除').toBeNull()
      expect(block.querySelector('[part="flyout"]'), '面板还原回 item-block').toBeInstanceOf(HTMLElement)
      expect(btn.getAttribute('aria-expanded')).toBe('false')
    } finally {
      vi.useRealTimers()
    }
  })

  it('Tab 陷阱 portal 态不回归：抽屉打开时 document Tab keydown 仍被拦截（焦点约束存活）', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: JSON.stringify([{ label: '首页', value: 'home' }]) })
    el.openDrawer()
    const panel = portalHost('drawer')!.shadowRoot!.querySelector('.panel')
    expect(panel!.getAttribute('role'), 'portal 态 role=dialog 同步（双位置查询存活）').toBe('dialog')
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.dispatchEvent(tab)
    expect(tab.defaultPrevented, 'portal 态 Tab 仍被陷阱拦截').toBe(true)
    el.closeDrawer()
    expect(portalHost('drawer')).toBeNull()
  })

  // —— C1 回归：面板搬入宿主后 header/默认/footer 三个 <slot> 在宿主 shadow 内，宿主 light
  //    内容不随迁则投影落空（抽屉内容黑洞）。slot 桥接把 light 子节点移入宿主 light DOM，
  //    关闭随会话拆解还原；open 期间宿主侧新增内容由复用分支补桥接。 ——
  it('抽屉 portal 态 slot 投影不断链：slotted 内容随桥接迁入宿主且插槽照常分配，关闭还原', async () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: JSON.stringify([{ label: '首页', value: 'home' }]) })
    const header = document.createElement('div')
    header.slot = 'header'
    header.textContent = '工作区'
    const footer = document.createElement('button')
    footer.slot = 'footer'
    footer.textContent = '页脚按钮'
    const body = document.createElement('p')
    body.textContent = '默认插槽说明文字'
    el.append(header, footer, body)
    el.openDrawer()
    const host = portalHost('drawer')!
    expect(host.contains(header), 'header 槽内容已桥接进宿主 light DOM').toBe(true)
    expect(host.contains(footer), 'footer 槽内容已桥接进宿主 light DOM').toBe(true)
    expect(host.contains(body), '默认插槽内容已桥接进宿主 light DOM').toBe(true)
    const footSlot = host.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="footer"]')!
    expect(
      footSlot.assignedNodes().some((n) => n.textContent === '页脚按钮'),
      '面板 shadow 内 footer 插槽照常分配（投影不断链）',
    ).toBe(true)
    expect(
      host.shadowRoot!.querySelector<HTMLElement>('[part="foot"]')!.hidden,
      'footer 有内容不塌陷（hasSlotContent 走双位置查询）',
    ).toBe(false)
    // open 期间宿主侧新增内容补桥接（childObserver → update → 复用分支 bridgeSlots）
    const late = document.createElement('span')
    late.slot = 'footer'
    late.textContent = '迟到的页脚'
    el.appendChild(late)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(host.contains(late), 'open 期间新增槽内容补桥接').toBe(true)
    el.closeDrawer()
    expect(
      el.contains(header) && el.contains(footer) && el.contains(body) && el.contains(late),
      '关闭后桥接节点还原回组件',
    ).toBe(true)
    expect(portalHost('drawer'), '关闭后宿主移除').toBeNull()
  })

  it('抽屉 portal 态子元素通道：数据载体随桥接迁入宿主后菜单解析不空转、宿主侧增删不失聪', async () => {
    stubMatchMedia(true)
    const el = new OASSidebar()
    el.setAttribute('portal', 'on')
    document.body.appendChild(el)
    const item = document.createElement('oas-sidebar-item')
    item.setAttribute('value', 'home')
    item.textContent = '首页'
    el.appendChild(item)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('[data-value="home"]'),
      '前置：子元素通道已渲染（portal 未挂载时解析源为组件 light DOM）',
    ).toBeInstanceOf(HTMLElement)
    el.openDrawer()
    const host = portalHost('drawer')!
    expect(host.contains(item), '数据载体已随桥接迁入宿主（载体 display:none 无视觉副作用）').toBe(true)
    // 关键回归：载体迁走后 update 重解析不得把菜单清空——解析源必须跟着载体走
    expect(
      host.shadowRoot!.querySelector<HTMLElement>('[data-value="home"]'),
      '抽屉菜单照常渲染（解析源随载体切到宿主）',
    ).toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.querySelector('.nav [data-value]'), '组件 shadow 内不再有菜单（面板已迁出）').toBeNull()
    // 宿主侧新增（用户向组件 append → 桥接 → 重解析）不失聪
    const added = document.createElement('oas-sidebar-item')
    added.setAttribute('value', 'settings')
    added.textContent = '设置'
    el.appendChild(added)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(
      host.shadowRoot!.querySelector<HTMLElement>('[data-value="settings"]'),
      'open 期间新增数据载体刷新进抽屉菜单',
    ).toBeInstanceOf(HTMLElement)
    // 宿主侧移除不失聪（onHostMutation 回灌 update）
    item.remove()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(host.shadowRoot!.querySelector('[data-value="home"]'), '宿主侧移除数据载体后菜单刷新').toBeNull()
    el.closeDrawer()
    expect(el.contains(added), '关闭后数据载体还原回组件 light DOM').toBe(true)
  })

  // —— I2 回归：拒挂路径（SSR 渲染段 / 断连瞬间）不建层容器；destroy 对无会话残留层容器兜底拆解。
  //    层容器残留会让重连水合后嵌套 2 层、面板还原落点错到 aside 外（结构性偏差）。 ——
  it('SSR 渲染段移动开态：不建层容器、面板留在 aside 内（快照纯度）', () => {
    stubMatchMedia(true)
    const w = window as Window & { __OAS_SSR__?: boolean }
    w.__OAS_SSR__ = true
    try {
      const el = new OASSidebar()
      el.setAttribute('drawer-open', '')
      document.body.appendChild(el)
      const root = el.shadowRoot!
      expect(root.querySelector('.drawer-layer'), 'SSR 拒挂不建层容器').toBeNull()
      expect(
        root.querySelector('aside')!.contains(root.querySelector('.panel')),
        '面板留在模板原位 aside 内（DSD 快照结构与模板一致）',
      ).toBe(true)
      expect(root.lastElementChild, '遮罩回到模板末位').toBe(root.querySelector('.mask'))
      expect(document.querySelector('.oas-portal-sidebar-drawer'), '无 portal 宿主').toBeNull()
      el.remove()
    } finally {
      delete w.__OAS_SSR__
    }
  })

  it('断连态 openDrawer：不建层容器；重连后正常开抽屉且关闭还原原位', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: JSON.stringify([{ label: '首页', value: 'home' }]) })
    el.remove()
    el.openDrawer()
    expect(el.shadowRoot!.querySelector('.drawer-layer'), '断连打开请求不建层容器').toBeNull()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '断连打开无宿主').toBeNull()
    document.body.appendChild(el)
    expect(el.hasAttribute('drawer-open'), '重连后抽屉仍为打开态').toBe(true)
    expect(portalHost('drawer'), '重连恢复宿主（打开边沿重挂）').toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.querySelector('.drawer-layer'), '重连挂载后组件 shadow 不残留旧层容器').toBeNull()
    expect(
      portalHost('drawer')!.shadowRoot!.querySelectorAll('.drawer-layer').length,
      '宿主 shadow 内恰一层容器（不嵌套）',
    ).toBe(1)
    el.closeDrawer()
    expect(
      el.shadowRoot!.querySelector('aside')!.contains(el.shadowRoot!.querySelector('.panel')),
      '关闭后面板还原 aside（不落到 aside 外）',
    ).toBe(true)
    expect(el.shadowRoot!.querySelector('.drawer-layer'), '关闭后无残留层容器').toBeNull()
  })
})

// —— portal 二轮复审修复批：桥接态子元素属性失聪 / flyout 焦点驻留 / 键盘激活判定 /
//    重排焦点保全。机制层单测；几何与感知由 sidebar-portal e2e 覆盖。——
describe('OASSidebar portal 复审二批（桥接属性不耳鸣 / flyout 焦点驻留 / 键盘激活判定 / 重排焦点保全）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const portalHost = (kind: 'drawer' | 'flyout'): HTMLElement | null =>
    document.querySelector<HTMLElement>(`.oas-portal-sidebar-${kind}`)

  const TREE = JSON.stringify([
    {
      label: '业务管理',
      value: 'biz',
      icon: 'star',
      children: [
        { label: '订单', value: 'ord' },
        { label: '成员', value: 'mem' },
      ],
    },
    {
      label: '系统设置',
      value: 'sys',
      icon: 'gear',
      children: [{ label: '权限', value: 'perm' }],
    },
  ])

  /** 深层焦点所在菜单项 value（组件 shadow 内单层即可；portal 断言走 e2e） */
  const focusValue = (el: OASSidebar): string | null =>
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value ?? null

  it('抽屉 portal 桥接态：宿主侧数据载体属性变化（badge/disabled）照常刷新菜单（不耳鸣）', async () => {
    stubMatchMedia(true)
    const el = mountSidebarChildren(
      `<oas-sidebar-item value="a" icon="star">一</oas-sidebar-item>
       <oas-sidebar-item value="b" icon="gear">二</oas-sidebar-item>`,
      { portal: 'on' },
    )
    el.openDrawer()
    const host = portalHost('drawer')!
    const carrier = host.querySelector<HTMLElement>('oas-sidebar-item[value="a"]')
    expect(carrier, '前置：数据载体已随桥接迁入宿主 light DOM').toBeInstanceOf(HTMLElement)
    await new Promise((resolve) => setTimeout(resolve, 0))
    // 宿主侧属性变化（组件 childObserver 观察不到——桥接后载体在宿主侧）
    carrier!.setAttribute('badge', '5')
    await new Promise((resolve) => setTimeout(resolve, 0))
    const badge = host.shadowRoot!.querySelector<HTMLElement>('[data-value="a"] [part="badge"]')
    expect(badge?.textContent, '宿主侧 badge 属性变化 → 抽屉菜单徽标刷新').toBe('5')
    carrier!.setAttribute('disabled', '')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(
      host.shadowRoot!.querySelector<HTMLElement>('[data-value="a"]')!.hasAttribute('disabled'),
      '宿主侧 disabled 属性变化 → 菜单项禁用刷新',
    ).toBe(true)
    el.closeDrawer()
  })

  it('flyout 焦点驻留（一）：pointerleave 启动关闭计时后焦点入面板，计时取消面板保持打开', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', items: TREE })
      const block = el.shadowRoot!.querySelector<HTMLElement>('.item-block')!
      const btn = block.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      btn.focus()
      btn.dispatchEvent(new Event('pointerenter'))
      vi.advanceTimersByTime(200) // hover 开延迟 150ms → 打开
      const flyout = block.querySelector<HTMLElement>('[part="flyout"]')!
      expect(flyout.hidden, '前置：hover 已打开面板').toBe(false)
      // 指针离开（启动 300ms 关闭计时），随后键盘用户 ↓ 入焦面板首项
      block.dispatchEvent(new Event('pointerleave'))
      const first = flyout.querySelector<HTMLElement>('[part="item"]')!
      first.focus()
      vi.advanceTimersByTime(400)
      expect(flyout.hidden, '焦点驻留面板：关闭计时已取消，面板保持打开').toBe(false)
      expect(focusValue(el), '焦点仍在面板首项（不丢）').toBe('ord')
    } finally {
      vi.useRealTimers()
    }
  })

  it('flyout 焦点驻留（二）：焦点已在面板内时 pointerleave 计时到点不裸关（焦点不丢）', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', items: TREE })
      const block = el.shadowRoot!.querySelector<HTMLElement>('.item-block')!
      const btn = block.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      // 鼠标语义点击打开（detail≥1 不动焦点），随后键盘焦点驻留面板
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
      const flyout = block.querySelector<HTMLElement>('[part="flyout"]')!
      expect(flyout.hidden, '前置：面板已打开').toBe(false)
      const first = flyout.querySelector<HTMLElement>('[part="item"]')!
      first.focus()
      expect(focusValue(el), '前置：焦点驻留面板首项').toBe('ord')
      // 指针离开 → 计时到点：焦点驻留面板内不得裸关（裸 hidden = 焦点丢 body）
      block.dispatchEvent(new Event('pointerleave'))
      vi.advanceTimersByTime(400)
      expect(flyout.hidden, '计时到点焦点驻留面板：面板保持打开').toBe(false)
      expect(focusValue(el), '焦点仍在面板首项').toBe('ord')
    } finally {
      vi.useRealTimers()
    }
  })

  it('flyout 互斥切换：焦点驻留旧面板内时先归还旧父项再拆旧面板（焦点不丢）', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    const flyouts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="flyout"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    expect(flyouts[0]!.hidden, '前置：A 面板打开').toBe(false)
    // 键盘焦点驻留 A 面板首项
    const firstA = flyouts[0]!.querySelector<HTMLElement>('[part="item"]')!
    firstA.focus()
    expect(focusValue(el), '前置：焦点驻留 A 面板').toBe('ord')
    // 鼠标点击父项 B（互斥切换，detail≥1）
    parents[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    expect(flyouts[0]!.hidden, 'A 面板关闭').toBe(true)
    expect(focusValue(el), '焦点归还旧父项 biz（不遗留在被销毁的旧面板项上）').toBe('biz')
    expect(flyouts[1]!.hidden, 'B 面板打开').toBe(false)
  })

  it('键盘激活判定（click detail=0）：面板打开且焦点入首项（Enter/Space 原生激活语义）', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    // detail 缺省 0 = 键盘/编程激活语义（Enter/Space 原生激活的 click detail 恒 0）
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    expect(flyout.hidden, '面板打开').toBe(false)
    expect(focusValue(el), '键盘激活语义：焦点入面板首项（Tab 不跳过面板）').toBe('ord')
  })

  it('鼠标点击（detail≥1）：面板打开但焦点不移动', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.focus()
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    expect(flyout.hidden, '面板打开').toBe(false)
    expect(focusValue(el), '指针打开不动焦点（焦点停留父项）').toBe('biz')
  })

  it('Enter keydown 未产生 click（激活被拦截）：无粘性标记残留，随后 hover 打开不抢焦点', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', items: TREE })
      const block = el.shadowRoot!.querySelector<HTMLElement>('.item-block')!
      const btn = block.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      btn.focus()
      // keydown（宿主侧可能 preventDefault 拦截原生激活 → click 不会到来）
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }))
      // 随后纯 hover 打开（无 click 路径）
      btn.dispatchEvent(new Event('pointerenter'))
      vi.advanceTimersByTime(200)
      const flyout = block.querySelector<HTMLElement>('[part="flyout"]')!
      expect(flyout.hidden, 'hover 打开面板').toBe(false)
      expect(focusValue(el), 'hover 打开不抢焦点（键盘标记无残留）——焦点仍停留父项').toBe('biz')
    } finally {
      vi.useRealTimers()
    }
  })

  it('ArrowDown 直开通道保留：开面板 + 焦点入首项（键盘打开语义不受标记移除影响）', () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    btn.focus()
    btn.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }),
    )
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    expect(flyout.hidden, 'ArrowDown 开面板').toBe(false)
    expect(focusValue(el), '焦点入面板首项').toBe('ord')
  })

  it('子元素通道 Alt+↓：观察器微任务二次重绘后焦点仍在被移项上（不丢 body）', async () => {
    const el = mountSidebarChildren(
      `<oas-sidebar-item value="a">一</oas-sidebar-item>
       <oas-sidebar-item value="b">二</oas-sidebar-item>
       <oas-sidebar-item value="c">三</oas-sidebar-item>`,
    )
    const firstBtn = () => el.shadowRoot!.querySelector<HTMLElement>('[data-value="a"]')!
    firstBtn()!.focus()
    firstBtn()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, composed: true, cancelable: true }),
    )
    // 同步阶段焦点跟随（既有语义）
    expect(focusValue(el), '同步阶段焦点跟随被移项').toBe('a')
    // 观察器微任务二次 update 重绘 nav——焦点不得被重绘抹掉
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(focusValue(el), '微任务重绘后焦点仍在被移项（重绘焦点保全）').toBe('a')
  })

  // ===== 三轮复审修复批：关闭计时归属分流 / focusout 收口 / 桥接态属性白名单 / 重绘焦点快照前置 =====

  /** portal 态感知的深层焦点项 value：优先 flyout 宿主 shadow，其次组件 shadow */
  const flyoutDeepFocusValue = (el: OASSidebar): string | null => {
    const host = portalHost('flyout')
    const deep =
      (host?.shadowRoot?.activeElement as HTMLElement | null) ?? (el.shadowRoot!.activeElement as HTMLElement | null)
    return deep?.dataset?.value ?? null
  }

  it('flyout 关闭计时归属分流：掠过未开项再移出，其到点计时不清全局会话、不关已开面板（Esc 仍可用）', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', items: TREE })
      const blocks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.item-block')]
      const btnA = blocks[0]!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      const flyoutA = blocks[0]!.querySelector<HTMLElement>('[part="flyout"]')!
      // hover A → 打开（flyoutOpen='A'）
      btnA.dispatchEvent(new Event('pointerenter'))
      vi.advanceTimersByTime(200)
      expect(flyoutA.hidden, '前置：A 面板已打开').toBe(false)
      // 指针掠过 B（未满 150ms 未开）随即移出到空白：B 排下 300ms 关闭计时
      const btnB = blocks[1]!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      const flyoutB = blocks[1]!.querySelector<HTMLElement>('[part="flyout"]')!
      btnB.dispatchEvent(new Event('pointerenter'))
      blocks[1]!.dispatchEvent(new Event('pointerleave'))
      vi.advanceTimersByTime(400) // B 的关闭计时到点
      expect(flyoutB.hidden, 'B 面板保持收起（从未打开）').toBe(true)
      expect(flyoutA.hidden, 'A 面板不被 B 的计时误关').toBe(false)
      expect(el.hasAttribute('data-flyout-open'), '全局会话不被误清（data-flyout-open 维持）').toBe(true)
      // Esc 仍可关闭 A（会话存活的可用性证明）
      el.shadowRoot!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
      expect(flyoutA.hidden, 'Esc 关闭 A 面板（会话未被误清）').toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('flyout 关闭计时归属分流（portal 态）：未开项的到点计时不得误拆当前面板的 portal 会话', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', portal: 'on', items: TREE })
      const blocks = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.item-block')]
      const btnA = blocks[0]!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      btnA.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
      expect(portalHost('flyout'), '前置：A 的 portal 宿主在场').toBeInstanceOf(HTMLElement)
      // 指针掠过 B 未开即移出：B 的关闭计时到点不得误拆 A 的会话
      const btnB = blocks[1]!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      btnB.dispatchEvent(new Event('pointerenter'))
      blocks[1]!.dispatchEvent(new Event('pointerleave'))
      vi.advanceTimersByTime(400)
      expect(portalHost('flyout'), 'A 的 portal 宿主不被 B 的计时误拆').toBeInstanceOf(HTMLElement)
      expect(el.hasAttribute('data-flyout-open'), '全局会话不被误清').toBe(true)
      // Esc 仍可关闭（宿主随关闭回收）
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      expect(portalHost('flyout'), 'Esc 后宿主回收').toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('flyout focusout 收口（原位）：Tab 焦点移出面板 → 面板关闭、焦点不被抢回父项', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    const flyouts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="flyout"]')]
    // 键盘 Enter 开（click detail=0）→ 焦点入面板首项
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(focusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 模拟 Tab 过末项：焦点移到下一导航项（happy-dom 焦点迁移派发 focusout）
    parents[1]!.focus()
    await Promise.resolve() // focusout 微任务收口
    expect(flyouts[0]!.hidden, '焦点离开面板后面板关闭').toBe(true)
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    expect(focusValue(el), '焦点不被抢回（closeAllFlyouts(false)）——停留在 Tab 落点').toBe('sys')
  })

  it('flyout focusout 收口：焦点移回对应父项按钮（面板内 Shift+Tab 回父项）不误关面板', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    const flyouts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="flyout"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(focusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 焦点移回对应父项按钮（Shift+Tab 回父项的落点）：面板保持打开
    parents[0]!.focus()
    await Promise.resolve()
    expect(flyouts[0]!.hidden, '焦点回到对应父项：面板保持打开（方向键可再入面板）').toBe(false)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
  })

  it('flyout focusout 收口（portal 态）：焦点移出宿主面板 → 关闭、宿主回收、焦点不被抢回父项', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(portalHost('flyout'), '前置：宿主在场').toBeInstanceOf(HTMLElement)
    expect(flyoutDeepFocusValue(el), '前置：焦点驻留宿主内面板首项').toBe('ord')
    // 焦点移到面板外（body 级元素，模拟 Tab 出面板的自然落点）
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    await Promise.resolve()
    expect(portalHost('flyout'), '焦点离开面板后宿主回收').toBeNull()
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    const restoredFlyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    expect(restoredFlyout.hidden, '面板还原回组件 shadow 且收起').toBe(true)
    expect(document.activeElement, '焦点不被抢回（停留 Tab 落点，不回父项）').toBe(outside)
    outside.remove()
  })

  it('抽屉 portal 桥接态属性白名单：载体 style 变化不触发 update（不逐帧全量重建）、badge 变化触发', async () => {
    stubMatchMedia(true)
    const el = mountSidebarChildren(`<oas-sidebar-item value="a" icon="star">一</oas-sidebar-item>`, { portal: 'on' })
    el.openDrawer()
    const host = portalHost('drawer')!
    const carrier = host.querySelector<HTMLElement>('oas-sidebar-item[value="a"]')
    expect(carrier, '前置：数据载体已随桥接迁入宿主 light DOM').toBeInstanceOf(HTMLElement)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const updateSpy = vi.spyOn(el as unknown as { update: () => void }, 'update')
    // 白名单外：载体高频 style 写入不触发全量重建（attributeFilter 与 childObserver 对齐）
    carrier!.style.color = 'red'
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(updateSpy, '白名单外属性（style）不触发 update').not.toHaveBeenCalled()
    // 白名单内：数据属性变化照常触发重解析
    carrier!.setAttribute('badge', '5')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(updateSpy, '白名单内属性（badge）触发 update').toHaveBeenCalled()
    updateSpy.mockRestore()
    el.closeDrawer()
  })

  it('重绘焦点保全：焦点在 flyout 面板内时重设 items → 焦点回落对应父项（不丢 body，portal on/off）', async () => {
    for (const portal of ['off', 'on'] as const) {
      stubMatchMedia(false)
      const el = mount({ collapsed: '', portal, items: TREE })
      const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })) // 键盘开 → 焦点入首项
      expect(flyoutDeepFocusValue(el), `[portal=${portal}] 前置：焦点驻留面板首项`).toBe('ord')
      // 宿主重设 items → renderItems 重建 nav（flyout 关闭、旧面板作废）
      el.setAttribute('items', TREE)
      await Promise.resolve()
      expect(portalHost('flyout'), `[portal=${portal}] 重建后无 portal 宿主`).toBeNull()
      const newFlyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
      expect(newFlyout.hidden, `[portal=${portal}] 面板重绘后默认收起`).toBe(true)
      expect(
        (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value ?? null,
        `[portal=${portal}] 焦点回落对应父项 biz（目标行随面板收起不可聚焦，不丢 body）`,
      ).toBe('biz')
    }
  })
})

// ===== 四轮复审修复批：子元素头像白名单 / flyout focusout retarget / 面板 pointerleave /
//       焦点归位跨 shadow / 父项回落校验 =====
describe('OASSidebar 四轮复审修复批', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const portalHost = (kind: 'drawer' | 'flyout'): HTMLElement | null =>
    document.querySelector<HTMLElement>(`.oas-portal-sidebar-${kind}`)

  const TREE = JSON.stringify([
    {
      label: '业务管理',
      value: 'biz',
      icon: 'star',
      children: [
        { label: '订单', value: 'ord' },
        { label: '成员', value: 'mem' },
      ],
    },
    {
      label: '系统设置',
      value: 'sys',
      icon: 'gear',
      children: [{ label: '权限', value: 'perm' }],
    },
  ])

  /** portal 态感知的深层焦点项 value：优先 flyout 宿主 shadow（getter 防御性包裹），其次组件 shadow */
  const deepFocusValue = (el: OASSidebar): string | null => {
    const host = portalHost('flyout')
    let hostDeep: HTMLElement | null = null
    if (host?.shadowRoot) {
      try {
        hostDeep = host.shadowRoot.activeElement as HTMLElement | null
      } catch {
        hostDeep = null
      }
    }
    const deep = hostDeep ?? (el.shadowRoot!.activeElement as HTMLElement | null)
    return deep?.dataset?.value ?? null
  }

  /** 指定父项的 flyout 面板（portal 态在宿主 shadow，原位在组件 shadow） */
  const bizFlyout = (el: OASSidebar, parent = 'biz'): HTMLElement | null =>
    portalHost('flyout')?.shadowRoot?.querySelector<HTMLElement>(`[part="flyout"][data-parent="${parent}"]`) ??
    el.shadowRoot!.querySelector<HTMLElement>(`[part="flyout"][data-parent="${parent}"]`)

  /** 在指定菜单项内注入嵌套 shadow 控件并聚焦其内部按钮（模拟富内容 label 内的深焦点） */
  const focusNestedShadowControl = (item: HTMLElement): HTMLButtonElement => {
    const wrap = document.createElement('span')
    const sr = wrap.attachShadow({ mode: 'open' })
    const inner = document.createElement('button')
    inner.type = 'button'
    inner.textContent = '内嵌控件'
    sr.appendChild(inner)
    item.appendChild(wrap)
    inner.focus()
    return inner
  }

  /** portal 态感知的面板内首个菜单项：宿主 shadow 优先，回落组件 shadow */
  const anyFlyoutItem = (el: OASSidebar): HTMLElement | null =>
    portalHost('flyout')?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"] [part="item"]') ??
    el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"] [part="item"]')

  /** 全下钻深层活动元素（镜像组件 deepActiveElement 逻辑，用于嵌套 shadow 焦点前置断言） */
  const drillActive = (): HTMLElement | null => {
    let active = document.activeElement as HTMLElement | null
    for (let i = 0; active?.shadowRoot && i < 8; i++) {
      const inner = active.shadowRoot.activeElement as HTMLElement | null
      if (!inner || inner === active) break
      active = inner
    }
    return active
  }

  // —— I-1：CHILD_ATTR_FILTER 漏 avatar / avatar-text / avatar-color —— 非桥接（childObserver）路 ——

  it('子元素通道：运行时改 avatar-text / avatar-color 菜单头像即时刷新（childObserver 白名单）', async () => {
    stubMatchMedia(false)
    const el = mountSidebarChildren(
      `<oas-sidebar-item value="u1" avatar-text="李" avatar-color="#fef08a">李娜</oas-sidebar-item>`,
    )
    const av = () => el.shadowRoot!.querySelector<HTMLElement>('[data-value="u1"] [part="avatar"]')!
    expect(av().textContent, '前置：首字母头像已渲染').toBe('李')
    el.querySelector('oas-sidebar-item')!.setAttribute('avatar-text', '王')
    await new Promise((r) => setTimeout(r, 0))
    expect(av().textContent, 'avatar-text 变化 → 头像首字母刷新').toBe('王')
    el.querySelector('oas-sidebar-item')!.setAttribute('avatar-color', '#0ea5e9')
    await new Promise((r) => setTimeout(r, 0))
    expect(av().style.getPropertyValue('--oas-sidebar-avatar-color'), 'avatar-color 变化 → 底色刷新').toBe('#0ea5e9')
    el.querySelector('oas-sidebar-item')!.setAttribute('avatar', 'https://example.com/c.png')
    await new Promise((r) => setTimeout(r, 0))
    expect(
      el.shadowRoot!.querySelectorAll('[data-value="u1"] [part="avatar"] img').length,
      'avatar 变化 → 切图片',
    ).toBe(1)
  })

  it('抽屉 portal 桥接态：宿主侧载体 avatar-text / avatar-color 变化照常刷新（hostObserver 白名单）', async () => {
    stubMatchMedia(true)
    const el = mountSidebarChildren(
      `<oas-sidebar-item value="u1" avatar-text="李" avatar-color="#fef08a">李娜</oas-sidebar-item>`,
      { portal: 'on' },
    )
    el.openDrawer()
    const host = portalHost('drawer')!
    const carrier = host.querySelector<HTMLElement>('oas-sidebar-item[value="u1"]')
    expect(carrier, '前置：数据载体已随桥接迁入宿主 light DOM').toBeInstanceOf(HTMLElement)
    const av = () => host.shadowRoot!.querySelector<HTMLElement>('[data-value="u1"] [part="avatar"]')!
    expect(av().textContent, '前置：桥接态首字母头像已渲染').toBe('李')
    // 桥接后载体在宿主 light DOM，组件 childObserver 观察不到——宿主侧通知走同一份白名单
    carrier!.setAttribute('avatar-text', '王')
    await new Promise((r) => setTimeout(r, 0))
    expect(av().textContent, '宿主侧 avatar-text 变化 → 抽屉菜单头像刷新').toBe('王')
    carrier!.setAttribute('avatar-color', '#0ea5e9')
    await new Promise((r) => setTimeout(r, 0))
    expect(av().style.getPropertyValue('--oas-sidebar-avatar-color'), '宿主侧 avatar-color 变化 → 底色刷新').toBe(
      '#0ea5e9',
    )
    el.closeDrawer()
  })

  // —— I-2：portal 态 focusout 的 relatedTarget 跨 shadow retarget 为组件自身 ——

  it('flyout focusout retarget（portal 态）：relatedTarget 被改写为组件自身时微任务按深层焦点分流——焦点回对应父项保持打开', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(portalHost('flyout'), '前置：portal 宿主在场').toBeInstanceOf(HTMLElement)
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 焦点移回对应父项（真浏览器 portal 态 focusout 的 relatedTarget 跨 shadow retarget 为
    // 组件自身，真实落点拿不到）——微任务后按 deepActiveElement 实测落点判定
    parents[0]!.focus()
    anyFlyoutItem(el)!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    await Promise.resolve()
    expect(portalHost('flyout'), '焦点回对应父项：portal 宿主保持（不误关）').toBeInstanceOf(HTMLElement)
    expect(bizFlyout(el)!.hidden, '面板保持打开').toBe(false)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点停在父项 biz').toBe('biz')
  })

  it('flyout focusout retarget（portal 态）：深层焦点落其它导航项 sys → 关闭、宿主回收、不抢焦', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 面板开着时焦点先落 sys（真浏览器 Shift+Tab 自然落点；happy-dom 此步同步收口），
    // 再纯指针重开面板（detail=1 不动焦点，焦点留在 sys）——此后派发 retarget 形态的
    // focusout，微任务分流应按深层焦点 sys 关闭且不抢焦
    parents[1]!.focus()
    await Promise.resolve()
    expect(portalHost('flyout'), '前置：焦点移到 sys 后同步收口').toBeNull()
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    expect(portalHost('flyout'), '前置：指针重开面板、焦点仍留 sys').toBeInstanceOf(HTMLElement)
    expect(deepFocusValue(el), '前置：焦点在 sys').toBe('sys')
    anyFlyoutItem(el)!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    await Promise.resolve()
    expect(portalHost('flyout'), '深层焦点在其它导航项：宿主回收').toBeNull()
    expect(bizFlyout(el)!.hidden, '面板还原且收起').toBe(true)
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    expect(deepFocusValue(el), '焦点不被抢回父项（停留 sys）').toBe('sys')
  })

  // —— 四轮复审 I-1：真实 Shift+Tab 回父项在 Chromium/WebKit 下误关 flyout ——
  //
  // 病因：键盘顺序导航在 focusout 与 focusin 之间插入微任务检查点，收口微任务恰在空窗
  // 执行，deepActiveElement 读到暂态 body（新落点尚未 focusin）→ 误判离开。编程 .focus()
  // 无空窗，上方 retarget 单测漏检。
  // happy-dom 的真实焦点迁移恒同步携带 relatedTarget（HTMLElementUtility），复现不了空窗；
  // 用「已聚焦元素移除后 activeElement 归 body」构造同款瞬态——该构造仅 happy-dom 有效
  // （现行 Chromium 移除已聚焦面板项会派发 fixup focusout（relatedTarget=null）走同步关闭，
  // 真浏览器空窗覆盖见 sidebar-portal e2e 的真实 Shift+Tab 轨迹与 blur+指针重开构造）——
  // 分流判定与真浏览器空窗期同态。

  it('flyout focusout retarget（portal 态）：微任务空窗期深层焦点暂态 body 不误判离开——宏任务待焦点落地回父项后保持打开', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(portalHost('flyout'), '前置：portal 宿主在场').toBeInstanceOf(HTMLElement)
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 构造空窗同态：移除已聚焦的面板首项（无 focusout，activeElement 归 body）
    anyFlyoutItem(el)!.remove()
    expect(document.activeElement, '前置：深层焦点暂态 body（空窗同态）').toBe(document.body)
    // retarget 形态 focusout（真浏览器 Shift+Tab 回父项时 relatedTarget 跨 shadow retarget
    // 为组件自身）；面板内还剩 mem 项，事件经面板/宿主冒泡进收口
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    await Promise.resolve() // 微任务检查点：此刻焦点尚未落地（真浏览器即空窗）——旧实现在此误关
    // 焦点落地父项（模拟 focusin；编程聚焦无空窗，故置于微任务检查点之后）
    parents[0]!.focus()
    await new Promise((r) => setTimeout(r, 0)) // 宏任务兜底检查在焦点落地后执行
    expect(portalHost('flyout'), '空窗期不误关：焦点落地父项后宿主保持').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点停在父项 biz').toBe('biz')
  })

  it('flyout focusout retarget（portal 态）：空窗期暂态 body + 焦点未回父项（悬空）→ 重试封顶后按已离开收口', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 空窗同态构造同上：移除已聚焦首项后 activeElement 归 body，且后续焦点永不落地
    anyFlyoutItem(el)!.remove()
    expect(document.activeElement, '前置：深层焦点暂态 body').toBe(document.body)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 连续多个宏任务边界：封顶重试用尽后按「已离开」收口（不抢焦、宿主回收、面板还原）
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
    expect(portalHost('flyout'), '焦点永久悬空：重试封顶后宿主回收（不残留常驻计时器）').toBeNull()
    expect(bizFlyout(el)!.hidden, '面板还原且收起').toBe(true)
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    expect(document.activeElement, '焦点不被抢回父项（保持悬空 body）').toBe(document.body)
  })

  // —— 四轮复审 M-1：组件嵌在消费方自定义元素 shadow 内时，relatedTarget retarget 的
  //    共同边界是外层宿主而非组件自身——`next === this` 判不中会同步误关。 ——

  it('flyout focusout retarget（portal 态）：组件嵌在消费方自定义元素 shadow 内——relatedTarget 为外层宿主（跨 shadow 祖先）回父项保持打开', async () => {
    stubMatchMedia(false)
    if (!customElements.get('qa-sidebar-consumer')) {
      customElements.define('qa-sidebar-consumer', class extends HTMLElement {})
    }
    const wrap = document.createElement('qa-sidebar-consumer')
    document.body.appendChild(wrap)
    const sr = wrap.attachShadow({ mode: 'open' })
    const el = new OASSidebar()
    el.setAttribute('collapsed', '')
    el.setAttribute('portal', 'on')
    el.setAttribute('items', TREE)
    sr.appendChild(el)
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(portalHost('flyout'), '前置：portal 宿主在场').toBeInstanceOf(HTMLElement)
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    // 焦点先落地父项（编程聚焦无空窗，微任务按落点分流）；relatedTarget 取真浏览器
    // retarget 形态（共同边界 = 消费方宿主）
    parents[0]!.focus()
    anyFlyoutItem(el)!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: wrap, bubbles: true, composed: true }))
    await Promise.resolve()
    expect(portalHost('flyout'), '回父项：宿主保持（跨 shadow 祖先 retarget 不误关）').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点停在父项 biz').toBe('biz')
  })

  it('flyout focusout retarget（portal 态）：嵌消费方 shadow 内且深层焦点落其它导航项 → 关闭、宿主回收、不抢焦（宽化不改变收口语义）', async () => {
    stubMatchMedia(false)
    if (!customElements.get('qa-sidebar-consumer')) {
      customElements.define('qa-sidebar-consumer', class extends HTMLElement {})
    }
    const wrap = document.createElement('qa-sidebar-consumer')
    document.body.appendChild(wrap)
    const sr = wrap.attachShadow({ mode: 'open' })
    const el = new OASSidebar()
    el.setAttribute('collapsed', '')
    el.setAttribute('portal', 'on')
    el.setAttribute('items', TREE)
    sr.appendChild(el)
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(portalHost('flyout'), '前置：portal 宿主在场').toBeInstanceOf(HTMLElement)
    // 宽化判定不得变成「一律保持打开」：retarget 为外层宿主且落点在其它导航项时仍收口
    parents[1]!.focus()
    anyFlyoutItem(el)!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: wrap, bubbles: true, composed: true }))
    await Promise.resolve()
    expect(portalHost('flyout'), '落其它导航项：宿主回收').toBeNull()
    expect(bizFlyout(el)!.hidden, '面板还原且收起').toBe(true)
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    expect(deepFocusValue(el), '焦点不被抢回父项（停留 sys）').toBe('sys')
  })

  it('flyout focusout 同步收口不被延迟路径吞：relatedTarget=null（焦点出文档）portal on/off 双路立即关闭', async () => {
    for (const portal of ['off', 'on'] as const) {
      stubMatchMedia(false)
      const el = mount({ collapsed: '', portal, items: TREE })
      const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(deepFocusValue(el), `[portal=${portal}] 前置：焦点驻留面板首项`).toBe('ord')
      anyFlyoutItem(el)!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
      expect(portalHost('flyout'), `[portal=${portal}] relatedTarget=null 立即回收宿主（同步路径）`).toBeNull()
      expect(bizFlyout(el)!.hidden, `[portal=${portal}] 面板同步收起`).toBe(true)
    }
  })

  // —— I-3：portal flyout 指针移入面板后移出空白不关闭 ——

  it('flyout 指针移出面板：pointerleave 启动关闭计时到点关闭回收宿主；移回面板取消计时', () => {
    stubMatchMedia(false)
    vi.useFakeTimers()
    try {
      const el = mount({ collapsed: '', portal: 'on', items: TREE })
      const btn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
      // 指针点击开面板（detail=1 不动焦点，焦点不在面板内——关闭计时不被焦点驻留守卫拦下）
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
      expect(portalHost('flyout'), '前置：面板已开、宿主在场').toBeInstanceOf(HTMLElement)
      const hostFlyout = () => portalHost('flyout')!.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
      // 移入面板（清计时）→ 移出面板到空白：重新启动 300ms 关闭计时
      hostFlyout().dispatchEvent(new Event('pointerenter'))
      hostFlyout().dispatchEvent(new Event('pointerleave'))
      // 移回面板（或掠过其它项）→ 计时取消、面板保持
      hostFlyout().dispatchEvent(new Event('pointerenter'))
      vi.advanceTimersByTime(400)
      expect(portalHost('flyout'), '移回面板取消关闭计时（面板保持打开）').toBeInstanceOf(HTMLElement)
      expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
      // 再次移出到空白：300ms 后关闭、宿主回收、开态标记清除
      hostFlyout().dispatchEvent(new Event('pointerleave'))
      vi.advanceTimersByTime(300)
      expect(portalHost('flyout'), '移出面板到空白：到点关闭、宿主回收').toBeNull()
      expect(bizFlyout(el)!.hidden, '面板还原回组件 shadow 且收起').toBe(true)
      expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  // —— M-1：焦点归位 .closest 不跨 shadow 边界 ——

  it('重绘焦点保全：深层焦点在同值项内嵌 shadow 控件 → 重绘后焦点回到同值项（closest 不跨 shadow 的修复）', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]) })
    const homeBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="home"]')!
    const inner = focusNestedShadowControl(homeBtn)
    expect(drillActive(), '前置：深层焦点在 home 内嵌 shadow 控件').toBe(inner)
    el.setAttribute('items', JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }]))
    await Promise.resolve()
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value ?? null,
      '重绘后焦点跟随同值项（跨 shadow 归位）',
    ).toBe('home')
  })

  it('重绘焦点保全：深层焦点在 flyout 面板内嵌 shadow 控件 → 重绘后回落对应父项（不丢 body）', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: TREE })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })) // 键盘开 → 焦点入首项
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    const ordBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"] [part="item"][data-value="ord"]')!
    const inner = focusNestedShadowControl(ordBtn)
    expect(drillActive(), '前置：深层焦点在面板项内嵌 shadow 控件').toBe(inner)
    el.setAttribute('items', TREE)
    await Promise.resolve()
    expect(portalHost('flyout'), '重建后无 portal 残留').toBeNull()
    expect(deepFocusValue(el), '焦点回落对应父项 biz（嵌套 shadow 焦点也能归位，不丢 body）').toBe('biz')
  })

  // —— M-2：回落父项未校验 disabled / hidden ——

  it('重绘焦点回落：对应父项 disabled 时回落首个可聚焦导航项', async () => {
    stubMatchMedia(false)
    const enabledTree = JSON.stringify([
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
      { label: '系统设置', value: 'sys', icon: 'gear', children: [{ label: '权限', value: 'perm' }] },
    ])
    // 重绘后 biz 父项带 disabled（宿主按权限下发禁用等场景）
    const disabledParentTree = JSON.stringify([
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        disabled: true,
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
      { label: '系统设置', value: 'sys', icon: 'gear', children: [{ label: '权限', value: 'perm' }] },
    ])
    const el = mount({ collapsed: '', items: enabledTree })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    el.setAttribute('items', disabledParentTree)
    await Promise.resolve()
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="biz"]')!.hasAttribute('disabled'),
      '前置：重绘后 biz 父项 disabled',
    ).toBe(true)
    expect(deepFocusValue(el), '父项 disabled → 回落首个可聚焦导航项 sys（不 focus disabled 父项）').toBe('sys')
  })

  it('重绘焦点回落：全部导航项不可聚焦时不抢外部焦点', async () => {
    stubMatchMedia(false)
    const enabledTree = JSON.stringify([
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
      { label: '系统设置', value: 'sys', icon: 'gear' },
    ])
    // 重绘后 biz（flyout 父项）与 sys（叶子项）全部 disabled——无可聚焦导航项
    const allDisabledTree = JSON.stringify([
      {
        label: '业务管理',
        value: 'biz',
        icon: 'star',
        disabled: true,
        children: [
          { label: '订单', value: 'ord' },
          { label: '成员', value: 'mem' },
        ],
      },
      { label: '系统设置', value: 'sys', icon: 'gear', disabled: true },
    ])
    const el = mount({ collapsed: '', items: enabledTree })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    parent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    el.setAttribute('items', allDisabledTree)
    await Promise.resolve()
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset?.value ?? null,
      '无任何可聚焦导航项：不把焦点抢进菜单（回落到 body）',
    ).toBeNull()
    expect(document.activeElement, '焦点落 body（原焦点行随重绘拆除，不强归位）').toBe(document.body)
  })
})

// ===== 末轮复审修复批：focusout 落点文档级排除 / 面板·宿主双监听去重 + 断连复位 /
//       空窗重试封顶后 rAF 终检（框架跨帧恢复不被提前误关）=====
describe('OASSidebar 末轮复审修复批', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const portalHost = (kind: 'drawer' | 'flyout'): HTMLElement | null =>
    document.querySelector<HTMLElement>(`.oas-portal-sidebar-${kind}`)

  const TREE = JSON.stringify([
    {
      label: '业务管理',
      value: 'biz',
      icon: 'star',
      children: [
        { label: '订单', value: 'ord' },
        { label: '成员', value: 'mem' },
      ],
    },
    {
      label: '系统设置',
      value: 'sys',
      icon: 'gear',
      children: [{ label: '权限', value: 'perm' }],
    },
  ])

  /** portal 态感知的深层焦点项 value：优先 flyout 宿主 shadow，其次组件 shadow */
  const deepFocusValue = (el: OASSidebar): string | null => {
    const host = portalHost('flyout')
    let hostDeep: HTMLElement | null = null
    if (host?.shadowRoot) {
      try {
        hostDeep = host.shadowRoot.activeElement as HTMLElement | null
      } catch {
        hostDeep = null
      }
    }
    const deep = hostDeep ?? (el.shadowRoot!.activeElement as HTMLElement | null)
    return deep?.dataset?.value ?? null
  }

  /** portal 态感知的深层焦点标签名：供跨多层 shadow（宿主 → 自定义节点内部）断言用 */
  const deepActiveTag = (tag: string): string | null => {
    let active = document.activeElement as HTMLElement | null
    for (let depth = 0; active?.isConnected && active.shadowRoot && depth < 8; depth++) {
      const inner = active.shadowRoot.activeElement as HTMLElement | null
      if (!inner || inner === active) break
      active = inner
    }
    return active?.tagName === tag.toUpperCase() ? active.tagName : null
  }

  /** 指定父项的 flyout 面板（portal 态在宿主 shadow，原位在组件 shadow） */
  const bizFlyout = (el: OASSidebar, parent = 'biz'): HTMLElement | null =>
    portalHost('flyout')?.shadowRoot?.querySelector<HTMLElement>(`[part="flyout"][data-parent="${parent}"]`) ??
    el.shadowRoot!.querySelector<HTMLElement>(`[part="flyout"][data-parent="${parent}"]`)

  /** portal 态感知的面板内首个菜单项：宿主 shadow 优先，回落组件 shadow */
  const anyFlyoutItem = (el: OASSidebar): HTMLElement | null =>
    portalHost('flyout')?.shadowRoot?.querySelector<HTMLElement>('[part="flyout"] [part="item"]') ??
    el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"] [part="item"]')

  /** 打开 biz 折叠 flyout（portal on）并断言焦点驻留面板首项，返回父项按钮列表 */
  const openBizFlyout = (el: OASSidebar): HTMLElement[] => {
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(portalHost('flyout'), '前置：portal 宿主在场').toBeInstanceOf(HTMLElement)
    expect(deepFocusValue(el), '前置：焦点驻留面板首项').toBe('ord')
    return parents
  }

  /** 空窗同态构造：移除已聚焦的面板首项（无 focusout，activeElement 归 body） */
  const makeEmptyWindow = (el: OASSidebar): HTMLElement => {
    anyFlyoutItem(el)!.remove()
    expect(document.activeElement, '前置：深层焦点暂态 body（空窗同态）').toBe(document.body)
    return bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
  }

  // —— M-1：document.body / documentElement 是明确落点，不得误判为祖先进入空窗重试 ——

  it('flyout focusout：relatedTarget 为 body / documentElement（明确落点）→ 同步关闭不进空窗重试', () => {
    for (const landing of ['body', 'documentElement'] as const) {
      stubMatchMedia(false)
      const el = mount({ collapsed: '', portal: 'on', items: TREE })
      openBizFlyout(el)
      const target = landing === 'body' ? document.body : document.documentElement
      anyFlyoutItem(el)!.dispatchEvent(
        new FocusEvent('focusout', { relatedTarget: target, bubbles: true, composed: true }),
      )
      // 同步断言（不 await）：文档级落点当拍收口，不走微任务/宏任务空窗重试链
      expect(portalHost('flyout'), `[${landing}] 同步回收宿主（不进空窗重试链）`).toBeNull()
      expect(bizFlyout(el)!.hidden, `[${landing}] 面板同步收起`).toBe(true)
      expect(el.hasAttribute('data-flyout-open'), `[${landing}] 开态标记清除`).toBe(false)
    }
  })

  // —— M-2：同一次 focusout 在 portal 态经面板自身与宿主两级监听各进一次，只排一条检查链 ——

  it('flyout focusout：面板/宿主双监听同事件去重——只排一条在途检查链且功能不受损', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = openBizFlyout(el)
    // 焦点回父项（微任务按落点保持打开路径）；统计同一事件同步排队进收口链的次数
    parents[0]!.focus()
    const nativeQueueMicrotask = globalThis.queueMicrotask
    let chained = 0
    vi.stubGlobal('queueMicrotask', (cb: () => void) => {
      chained++
      nativeQueueMicrotask(cb)
    })
    anyFlyoutItem(el)!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    const scheduled = chained
    vi.unstubAllGlobals()
    expect(scheduled, '同一次 focusout（面板+宿主双监听）只排一条检查链').toBe(1)
    await Promise.resolve()
    expect(portalHost('flyout'), '去重后单链功能正常：焦点回父项保持打开').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点停在父项 biz').toBe('biz')
  })

  it('flyout focusout 延迟链在途时断连：回调首行幂等退出不空转，开态标记同步复位', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    openBizFlyout(el)
    makeEmptyWindow(el)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 断连：flyoutOpen 同步复位 → 在途检查链首行幂等退出，不再重排宏任务空转
    el.remove()
    const nativeSetTimeout = globalThis.setTimeout
    let retried = 0
    vi.stubGlobal('setTimeout', ((fn: Parameters<typeof setTimeout>[0], ms?: Parameters<typeof setTimeout>[1]) => {
      retried++
      return nativeSetTimeout(fn, ms)
    }) as typeof setTimeout)
    await Promise.resolve() // 让在途收口微任务跑一拍
    vi.unstubAllGlobals()
    expect(retried, '断连后在途检查链不再重排（不空转）').toBe(0)
    expect(el.hasAttribute('data-flyout-open'), '断连同步复位开态标记').toBe(false)
    expect(document.querySelectorAll('.oas-portal-sidebar-flyout').length, '宿主随断连回收').toBe(0)
  })

  // —— M-3：重试封顶后追加 rAF 终检——框架双 rAF 跨帧恢复焦点的窗口不被提前误关 ——

  it('flyout focusout 空窗：重试封顶后 rAF 终检——焦点跨帧落回父项 → 面板保持打开', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = openBizFlyout(el)
    makeEmptyWindow(el)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    // 受控帧调度：组件的 rAF 终检入队、由测试显式推进帧——消除 Node immediate 与 timers
    // 的跨 pass 次序抖动（真浏览器按帧边界天然有序，happy-dom 无帧概念只能受控模拟）
    const frameQueue: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      frameQueue.push(cb)
      return frameQueue.length
    })
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 重试烧顶中途（封顶前各拍）rAF 终检不得提前入队——重试用尽才入队
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 0))
      expect(frameQueue.length, `第 ${i + 1} 拍重试在途：rAF 终检未提前入队`).toBe(0)
    }
    // 烧完 5 次宏任务重试（焦点持续悬空）→ 封顶拍把 rAF 终检排入帧队列（只排这一次）
    for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0))
    expect(frameQueue.length, '封顶后 rAF 终检已入队（重试用尽才入队、只此一次）').toBe(1)
    // 第 1 帧：框架跨帧恢复焦点落地父项（先于终检读取）
    for (const cb of frameQueue.splice(0)) cb()
    parents[0]!.focus()
    // 第 2 帧：rAF 终检读取落点 → 父项 → 保持打开
    for (const cb of frameQueue.splice(0)) cb()
    vi.unstubAllGlobals()
    // 终检收口后不追加新帧（只此一次、不循环成常驻帧调度）
    expect(frameQueue.length, '终检收口后无新帧追加（不循环）').toBe(0)
    expect(portalHost('flyout'), '封顶后 rAF 终检读到父项落点：宿主保持（不被提前误关）').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点停在父项 biz').toBe('biz')
    expect(bizFlyout(el)!.hidden, '面板保持打开').toBe(false)
  })

  it('flyout focusout 空窗：终检双 rAF 窗口内焦点回到面板内 → 保持打开且焦点不丢 body', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    openBizFlyout(el)
    makeEmptyWindow(el)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    const frameQueue: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      frameQueue.push(cb)
      return frameQueue.length
    })
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 烧完 5 次宏任务重试（焦点持续悬空）→ 封顶拍把 rAF 终检排入帧队列
    for (let i = 0; i < 7; i++) await new Promise((r) => setTimeout(r, 0))
    expect(frameQueue.length, '前置：rAF 终检已入队').toBe(1)
    // 第 1 帧：焦点回到面板内（剩余项 mem——收口链在途期间用户已点回面板内控件的同态）
    frameQueue[0]!()
    const backItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    backItem.focus()
    // 第 2 帧：终检读到深层焦点驻留面板内 → 保持打开（清链、不摘面板）
    for (const cb of frameQueue.splice(0)) cb()
    vi.unstubAllGlobals()
    expect(portalHost('flyout'), '焦点回到面板内：宿主保持（不被终检误关）').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(bizFlyout(el)!.hidden, '面板保持打开').toBe(false)
    expect(document.activeElement, '焦点不丢 body（面板内焦点 retarget 宿主）').not.toBe(document.body)
    expect(deepFocusValue(el), '焦点驻留面板内剩余项 mem').toBe('mem')
  })

  // —— 终检驻留守卫跨 shadow 边界：renderLabel 传入带 open shadow 的自定义节点（shadow 内
  //    可聚焦）时，deepActiveElement 下钻拿到的是 shadow 内元素——contains 不跨边界，
  //    须按 composed 上溯判定驻留，否则终检误关面板并把焦点丢回 body ——

  it('flyout focusout 终检：焦点驻留 renderLabel 传入的 shadow 内可聚焦节点 → 跨 shadow 判驻留保持打开', async () => {
    stubMatchMedia(false)
    const tag = 'oas-sidebar-rich-probe'
    if (!customElements.get(tag)) {
      customElements.define(
        tag,
        class extends HTMLElement {
          constructor() {
            super()
            this.attachShadow({ mode: 'open' })
            this.shadowRoot!.innerHTML = '<button type="button">shadow 内按钮</button>'
          }
        },
      )
    }
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    el.renderLabel = (item) => (item.value === 'mem' ? document.createElement(tag) : null)
    openBizFlyout(el)
    const memItem = makeEmptyWindow(el)
    const frameQueue: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      frameQueue.push(cb)
      return frameQueue.length
    })
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 烧完 5 次宏任务重试（焦点持续悬空）→ 封顶拍把 rAF 终检排入帧队列
    for (let i = 0; i < 7; i++) await new Promise((r) => setTimeout(r, 0))
    expect(frameQueue.length, '前置：rAF 终检已入队').toBe(1)
    // 第 1 帧：焦点落进 shadow 内可聚焦节点（用户点进自定义 label 内部控件的同态；
    // 从 body 落焦不触发面板项 focusout，链保持单条在途）
    frameQueue[0]!()
    const rich = bizFlyout(el)!.querySelector(tag) as HTMLElement
    expect(rich, '前置：富 label 节点已随面板项渲染进面板').toBeInstanceOf(HTMLElement)
    const innerBtn = rich.shadowRoot!.querySelector<HTMLElement>('button')!
    innerBtn.focus()
    expect(deepActiveTag('button'), '前置：深层焦点已到 shadow 内 button').toBe('BUTTON')
    // 第 2 帧：终检读到深层焦点驻留面板内（跨 shadow）→ 保持打开（清链、不摘面板）
    for (const cb of frameQueue.splice(0)) cb()
    vi.unstubAllGlobals()
    expect(portalHost('flyout'), '驻留 shadow 内节点：宿主保持（不被终检误关）').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(bizFlyout(el)!.hidden, '面板保持打开').toBe(false)
    expect(deepActiveTag('button'), '焦点不丢 body（仍在 shadow 内按钮）').toBe('BUTTON')
  })

  it('flyout focusout 终检对照：焦点落面板外元素 → 照常关闭（composed 驻留判定不误放行）', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    openBizFlyout(el)
    const memItem = makeEmptyWindow(el)
    const frameQueue: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      frameQueue.push(cb)
      return frameQueue.length
    })
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    for (let i = 0; i < 7; i++) await new Promise((r) => setTimeout(r, 0))
    expect(frameQueue.length, '前置：rAF 终检已入队').toBe(1)
    // 第 1 帧：焦点落到面板外 light DOM 元素
    frameQueue[0]!()
    const outside = document.createElement('input')
    document.body.appendChild(outside)
    outside.focus()
    // 第 2 帧：终检读面板外落点 → 照常收口
    for (const cb of frameQueue.splice(0)) cb()
    vi.unstubAllGlobals()
    expect(portalHost('flyout'), '焦点在面板外：宿主照常回收').toBeNull()
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    expect(bizFlyout(el)!.hidden, '面板照常收起').toBe(true)
  })

  // —— I-1：在途检查链按「面板 + 会话序号」判定归属——只比对 parent 字符串时，断连重连/
  //    同拍关开后同值重开（data-parent 相同）的次世代面板会被旧链当「焦点在外」误关 ——

  it('flyout focusout 空窗链在途 → 断连重连 → 键盘重开同一父项：新面板不被旧链误关', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    openBizFlyout(el)
    makeEmptyWindow(el)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    // 在途检查链（空窗重试排程）→ 同拍断连重连（nav 重建、旧面板节点作废）→ 键盘语义重开同一父项
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    el.remove()
    document.body.appendChild(el)
    const reopenedParent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    reopenedParent.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('data-flyout-open'), '前置：重连后同一父项已重开').toBe(true)
    expect(deepFocusValue(el), '前置：焦点驻留新面板首项').toBe('ord')
    // 旧链首拍（微任务/宏任务重试）不得把新面板当「焦点在外」关掉；持续观察多个宏任务拍
    await Promise.resolve()
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
    expect(portalHost('flyout'), '断连重连重开：宿主保持（旧链按会话作废，不误关新面板）').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点驻留新面板首项').toBe('ord')
  })

  it('flyout focusout 空窗链在途 → 同拍关→开同一父项（复用同节点）：重开面板不被旧链误关', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    const parents = openBizFlyout(el)
    makeEmptyWindow(el)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    // 在途检查链 → 同拍关→开同一父项（toggle 复用同一面板节点，data-parent 不变）
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('data-flyout-open'), '前置：同拍已关').toBe(false)
    parents[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('data-flyout-open'), '前置：同拍已重开').toBe(true)
    expect(deepFocusValue(el), '前置：焦点驻留重开面板剩余项 mem（nav 未重建，被移除的 ord 不恢复）').toBe('mem')
    // 旧链首拍不得把重开的同值面板当「焦点在外」关掉（节点未换代，只有会话序号能区分）
    await Promise.resolve()
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
    expect(portalHost('flyout'), '同拍关→开同一父项：宿主保持（旧链按会话作废，不误关）').toBeInstanceOf(HTMLElement)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(deepFocusValue(el), '焦点驻留重开面板剩余项 mem').toBe('mem')
  })

  // —— 会话序号守卫独立隔离：互斥切换复用同一面板节点（面板在树校验恒不命中）+ 焦点全程
  //    悬空 body（收口侧驻留/父项守卫均不命中）+ 归属校验重开后同值命中——三重兜底全被
  //    场景绕开，仅会话序号校验能拦截旧链误关（删该校验本用例必红） ——

  it('flyout focusout 空窗链在途 → 同拍互斥切换 A→B→A（复用同面板节点、焦点悬空 body）：旧链按会话作废不误关', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    // 指针语义（detail=1）开合面板：焦点不入面板、不落父项（全程悬空 body）
    const parents = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][aria-haspopup="true"]')]
    const pointerClick = (btn: HTMLElement): void => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }))
    }
    pointerClick(parents[0]!)
    expect(portalHost('flyout'), '前置：A 面板 portal 宿主在场').toBeInstanceOf(HTMLElement)
    expect(document.activeElement, '前置：指针语义开面板焦点留 body').toBe(document.body)
    const bizPanel = bizFlyout(el)!
    // 空窗链在途：面板项 focusout（relatedTarget=侧栏）→ 微任务空窗重试链捕获当拍会话序号
    bizPanel
      .querySelector<HTMLElement>('[part="item"]')!
      .dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 同拍互斥切换 A→B→A（均指针语义）：面板还原回组件 shadow 再搬回宿主，节点不换代
    pointerClick(parents[1]!)
    pointerClick(parents[0]!)
    expect(el.hasAttribute('data-flyout-open'), '前置：同拍已重开 A').toBe(true)
    expect(bizFlyout(el), '前置：A 面板节点复用（面板在树校验拦不住旧链）').toBe(bizPanel)
    expect(document.activeElement, '前置：切换全程焦点仍悬空 body（驻留/父项守卫拦不住旧链）').toBe(document.body)
    // 旧链各拍不得把重开的同值同节点面板当「焦点在外」关掉——只有会话序号校验能拦
    await Promise.resolve()
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    expect(document.querySelectorAll('.oas-portal-sidebar-flyout').length, 'A 的 portal 宿主保持 1 个').toBe(1)
    expect(el.hasAttribute('data-flyout-open'), '开态标记维持').toBe(true)
    expect(bizFlyout(el)!.hidden, '面板未收起').toBe(false)
    expect(document.activeElement, '收口不抢焦：焦点仍悬空 body').toBe(document.body)
  })

  it('flyout focusout 空窗：焦点永不落地 → rAF 终检后按已离开收口，无残留', async () => {
    stubMatchMedia(false)
    const el = mount({ collapsed: '', portal: 'on', items: TREE })
    openBizFlyout(el)
    makeEmptyWindow(el)
    const memItem = bizFlyout(el)!.querySelector<HTMLElement>('[part="item"]')!
    memItem.dispatchEvent(new FocusEvent('focusout', { relatedTarget: el, bubbles: true, composed: true }))
    // 重试用尽 + rAF 终检两帧均无落点 → 收口（防泄漏上限保留，不留常驻计时器）
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    await new Promise<void>((r) => requestAnimationFrame(() => r()))
    expect(portalHost('flyout'), '焦点永久悬空：终检后宿主回收（不残留）').toBeNull()
    expect(bizFlyout(el)!.hidden, '面板还原且收起').toBe(true)
    expect(el.hasAttribute('data-flyout-open'), '开态标记清除').toBe(false)
    expect(document.activeElement, '焦点不被抢回父项（保持悬空 body）').toBe(document.body)
  })
})

describe('OASSidebar isComposedWithin 边界判定语义', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.restoreAllMocks()
  })

  // 外部视角：结构化断言访问 prototype 上的 private 方法（与公开 API 用例的 spyOn 先例同型）
  const composedWithin = (el: OASSidebar, target: Node | null, boundary: Node | null | undefined): boolean =>
    (
      OASSidebar.prototype as unknown as {
        isComposedWithin(target: Node | null, boundary: Node | null | undefined): boolean
      }
    ).isComposedWithin.call(el, target, boundary)

  it('boundary 命中先于文档级根早退：boundary 为 doc.body 时后代与自反照常判 true（与原生 contains 一致）', () => {
    const el = mount()
    const child = document.createElement('div')
    document.body.appendChild(child)
    // 旧实现 while 条件先查文档级根：上溯抵达 body 即退出 → boundary 为 body 恒 false
    expect(composedWithin(el, child, document.body), 'body 后代判定 true').toBe(true)
    expect(composedWithin(el, document.body, document.body), 'body 自反判定 true').toBe(true)
    // 负例保底：断连孤儿（上溯链无 body）仍 false
    const orphan = document.createElement('div')
    expect(composedWithin(el, orphan, document.body), '断连孤儿非 body 后代').toBe(false)
  })
})

// —— portal 移动触发钮（捕获祖先逃逸）：触发钮与抽屉面板同为 fixed 定位，捕获祖先
//    （transform / contain 等改写 fixed 包含块）会一并命中入口按钮——抽屉经 portal 逃逸后
//    触发钮仍被捕获（错位/被裁），打开入口失联。修法：data-mobile 生效且 portal 开启且
//    组件根为 document 且非 SSR 时，触发钮移入 body 级轻量宿主（独立会话，关闭抽屉不销毁，
//    切桌面 / portal="off" / 断连时拆解还原）。本块锁机制层结构断言；几何钉视口/命中/遮罩
//    盖钮由真浏览器 e2e（sidebar-trigger-portal）覆盖——happy-dom 对 computed z-index 与
//    elementFromPoint 解析受限。
describe('OASSidebar portal 移动触发钮（捕获祖先逃逸）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.unstubAllGlobals()
  })

  const triggerHost = (): HTMLElement | null => document.querySelector<HTMLElement>('.oas-portal-sidebar-trigger')
  const triggerIn = (host: HTMLElement | null): HTMLElement | null =>
    host?.shadowRoot?.querySelector<HTMLElement>('[part="trigger"]') ?? null
  const ITEMS = JSON.stringify([{ label: '首页', value: 'home', icon: 'star' }])

  it('移动态 + portal 默认开启：触发钮挂入 body 级 portal 宿主（shadow 无残留、无重复、状态镜像）', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    const host = triggerHost()
    expect(host, '触发钮 portal 宿主在场').toBeInstanceOf(HTMLElement)
    expect(host!.hasAttribute('data-mobile'), 'data-mobile 镜像到宿主（:host([data-mobile]) 规则前提）').toBe(true)
    const trigger = triggerIn(host)
    expect(trigger, '触发钮在宿主 shadow 内').toBeInstanceOf(HTMLElement)
    expect(trigger!.hidden, '移动态触发钮可见').toBe(false)
    expect(el.shadowRoot!.querySelector('[part="trigger"]'), '组件 shadow 无触发钮残留').toBeNull()
  })

  it('桌面态（含 portal 开启）：无触发钮宿主（非移动态零变化）', () => {
    stubMatchMedia(false)
    const el = mount({ portal: 'on', items: ITEMS })
    expect(triggerHost(), '桌面不建触发钮宿主').toBeNull()
    expect(el.shadowRoot!.querySelector('[part="trigger"]'), '触发钮留在组件 shadow').toBeInstanceOf(HTMLElement)
  })

  it('点击宿主内触发钮打开抽屉：抽屉宿主同在且挂于触发钮宿主之后（层序前提），开态无重复触发钮', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    triggerIn(triggerHost())!.click()
    expect(el.hasAttribute('drawer-open'), '点击宿主内触发钮可开抽屉').toBe(true)
    const drawer = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')
    expect(drawer, '抽屉宿主在场').toBeInstanceOf(HTMLElement)
    const order = [...document.body.children]
    expect(
      order.indexOf(drawer!) > order.indexOf(triggerHost()!),
      '抽屉宿主挂于触发钮宿主之后（z 相等环境 DOM 序兜底遮罩盖钮；真浏览器由层级协调抬升）',
    ).toBe(true)
    expect(el.shadowRoot!.querySelector('[part="trigger"]'), '开态组件 shadow 无触发钮（无重复）').toBeNull()
    expect(triggerIn(triggerHost()), '开态触发钮仍驻留自身宿主').toBeInstanceOf(HTMLElement)
  })

  it('side=right：宿主镜像 side 属性（右缘定位规则前提）；动态改侧随 forwardVars 重镜像', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', side: 'right', items: ITEMS })
    expect(triggerHost()!.getAttribute('side'), 'side 镜像到宿主').toBe('right')
    el.setAttribute('side', 'left')
    expect(triggerHost()!.getAttribute('side'), '改侧后镜像跟随').toBe('left')
    el.removeAttribute('side')
    expect(triggerHost()!.hasAttribute('side'), 'side 移除后镜像同步移除').toBe(false)
  })

  it('关闭抽屉：触发钮宿主保留（关闭态仍需逃逸）、节点引用不变、焦点归还宿主内触发钮、可再点重开', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    const trigger = triggerIn(triggerHost())!
    trigger.focus()
    trigger.click()
    expect(el.hasAttribute('drawer-open')).toBe(true)
    el.closeDrawer()
    expect(el.hasAttribute('drawer-open')).toBe(false)
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '抽屉宿主回收').toBeNull()
    expect(triggerHost(), '触发钮宿主保留（关闭态触发钮仍需逃逸捕获祖先）').toBeInstanceOf(HTMLElement)
    expect(trigger.isConnected, '触发钮节点引用不变（搬移非重建）').toBe(true)
    expect(triggerIn(triggerHost()), '触发钮仍在宿主 shadow 内').toBe(trigger)
    expect((trigger.getRootNode() as ShadowRoot).activeElement, '焦点归还宿主内触发钮').toBe(trigger)
    trigger.click()
    expect(el.hasAttribute('drawer-open'), '再次点击可重开').toBe(true)
    el.closeDrawer()
  })

  it('切桌面（断点变化）：触发钮还原回组件 shadow 原位、双宿主回收、无重复', () => {
    const mq = stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    triggerIn(triggerHost())!.click()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '前置：抽屉开态宿主在场').toBeInstanceOf(HTMLElement)
    mq.setMatches(false)
    expect(triggerHost(), '触发钮宿主回收').toBeNull()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '抽屉宿主回收').toBeNull()
    const triggers = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="trigger"]')
    expect(triggers.length, '还原后恰一颗触发钮（无重复）').toBe(1)
    expect(triggers[0]!.hidden, '桌面态隐藏').toBe(true)
    expect(el.shadowRoot!.lastElementChild!.classList.contains('mask'), '遮罩回模板末位').toBe(true)
    expect(el.shadowRoot!.querySelector('aside')!.nextElementSibling, '触发钮还原到 aside 与遮罩之间（原位次）').toBe(
      triggers[0],
    )
  })

  it('移动态切 portal="off"：触发钮还原回组件 shadow、宿主回收无孤儿', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    expect(triggerHost(), '前置：宿主在场').toBeInstanceOf(HTMLElement)
    el.setAttribute('portal', 'off')
    expect(triggerHost(), 'off 后宿主回收').toBeNull()
    expect(el.shadowRoot!.querySelectorAll('[part="trigger"]').length, '还原后恰一颗触发钮').toBe(1)
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.hidden, 'off 移动态触发钮仍可见').toBe(false)
  })

  it('打开态 remove() 断连：双宿主回收、shadow 内恰一颗触发钮；重连后按打开态重建', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    triggerIn(triggerHost())!.click()
    expect(document.querySelector('.oas-portal-sidebar-drawer')).toBeInstanceOf(HTMLElement)
    el.remove()
    expect(triggerHost(), '断连后触发钮宿主回收').toBeNull()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '断连后抽屉宿主回收').toBeNull()
    expect(el.shadowRoot!.querySelectorAll('[part="trigger"]').length, '还原后恰一颗触发钮（无重复）').toBe(1)
    document.body.appendChild(el)
    expect(el.hasAttribute('drawer-open'), '重连后抽屉仍为打开态').toBe(true)
    expect(triggerHost(), '重连重建触发钮宿主').toBeInstanceOf(HTMLElement)
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '重连重建抽屉宿主').toBeInstanceOf(HTMLElement)
    expect(el.shadowRoot!.querySelector('[part="trigger"]'), '重连后触发钮随会话移入宿主').toBeNull()
    el.closeDrawer()
  })

  it('嵌套 shadow 宿主（getRootNode 非 document）：触发钮保持原位不建宿主（保守守卫）', () => {
    stubMatchMedia(true)
    const wrapper = document.createElement('div')
    wrapper.attachShadow({ mode: 'open' })
    wrapper.shadowRoot!.innerHTML = '<oas-sidebar portal="on"></oas-sidebar>'
    document.body.appendChild(wrapper)
    const el = wrapper.shadowRoot!.querySelector('oas-sidebar')!
    expect(el.getRootNode(), '前置：组件嵌在 shadow 树内').not.toBe(document)
    expect(document.querySelector('.oas-portal-sidebar-trigger'), '嵌套 shadow 不建触发钮宿主').toBeNull()
    expect(el.shadowRoot!.querySelector('[part="trigger"]'), '触发钮留在自身 shadow').toBeInstanceOf(HTMLElement)
  })

  // —— 同拍挂载层序回归：update() 必须先触发钮会话后抽屉会话。常规点击路径下触发钮宿主
  //    早在移动态首帧挂载，对调顺序测不出问题；同拍路径（初始连接即开 / 开态重连 / 开态
  //    portal 热切回 on）下对调会让触发钮宿主后挂、被层级协调抬到抽屉宿主之上（真浏览器
  //    触发钮浮在遮罩上可误点）。本组用例钉死「抽屉宿主不早于触发钮宿主」——
  //    inline z 数值可比时断言抽屉不低于触发钮，calc 不可解析的环境（happy-dom）由 DOM 序
  //    兜底断言覆盖。 ——
  const zOfHost = (host: HTMLElement | null): number | null => {
    const raw = host?.style.zIndex ?? ''
    const n = Number.parseInt(raw, 10)
    return raw !== '' && Number.isFinite(n) ? n : null
  }
  const expectDrawerAboveTrigger = (drawer: HTMLElement | null, trigger: HTMLElement | null, label: string) => {
    expect(drawer, `${label}：抽屉宿主在场`).toBeInstanceOf(HTMLElement)
    expect(trigger, `${label}：触发钮宿主在场`).toBeInstanceOf(HTMLElement)
    const order = [...document.body.children]
    expect(
      order.indexOf(drawer!) > order.indexOf(trigger!),
      `${label}：抽屉宿主挂于触发钮宿主之后（z 相等环境 DOM 序兜底遮罩盖钮）`,
    ).toBe(true)
    const zd = zOfHost(drawer)
    const zt = zOfHost(trigger)
    if (zd !== null && zt !== null) {
      expect(zd, `${label}：抽屉宿主 z 不低于触发钮宿主（真浏览器层级协调抬升语义）`).toBeGreaterThanOrEqual(zt)
    }
  }

  it('同拍挂载：初始连接即带 drawer-open——抽屉宿主不早于触发钮宿主', () => {
    stubMatchMedia(true)
    // mount() 在 append 前写属性：连接首帧即处于「移动 + 开」态，双宿主同拍挂载
    const el = mount({ portal: 'on', 'drawer-open': '', items: ITEMS })
    expectDrawerAboveTrigger(
      document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer'),
      triggerHost(),
      '初始连接即开',
    )
    expect(el.hasAttribute('drawer-open'), '前置：打开态成立').toBe(true)
  })

  it('同拍挂载：开态 remove() 后重连——双宿主重建且层序前提保持', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    triggerIn(triggerHost())!.click()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '前置：开态抽屉宿主在场').toBeInstanceOf(HTMLElement)
    el.remove()
    document.body.appendChild(el)
    expectDrawerAboveTrigger(
      document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer'),
      triggerHost(),
      '开态重连',
    )
  })

  it('同拍挂载：开态 portal="off"→"on" 热切换——双宿主同拍重挂且层序前提保持', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    triggerIn(triggerHost())!.click()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), '前置：开态抽屉宿主在场').toBeInstanceOf(HTMLElement)
    el.setAttribute('portal', 'off')
    expect(triggerHost(), 'off 后触发钮宿主回收').toBeNull()
    expect(document.querySelector('.oas-portal-sidebar-drawer'), 'off 后抽屉宿主回收').toBeNull()
    el.setAttribute('portal', 'on')
    expectDrawerAboveTrigger(
      document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer'),
      triggerHost(),
      '热切回 on',
    )
    expect(el.hasAttribute('drawer-open'), '热切回 on：打开态保持').toBe(true)
  })

  // —— 开态热切换 portal 的焦点保全（跨 shadow 搬移丢焦回归）：抽屉/触发钮正处于聚焦态时
  //    搬回/搬入节点，浏览器会把焦点丢到 body——会话同步须在搬移前快照深焦点、搬回后补焦。
  //    happy-dom 对跨树搬移的焦点处理与真浏览器可能不一致（不模拟丢焦则本组为机制锁），
  //    真浏览器行为由 sidebar-trigger-portal e2e 钉死。 ——
  it('开态热切换 portal="off"→"on"：面板内焦点经快照恢复不丢 body', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: JSON.stringify([{ label: '首页', value: 'home' }]) })
    triggerIn(triggerHost())!.click()
    // 打开入焦：深焦点在面板首项（抽屉宿主 shadow 内）
    const drawer = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    const before = drawer.shadowRoot!.activeElement as HTMLElement | null
    expect(before?.getAttribute('part'), '前置：焦点在面板首项').toBe('item')
    el.setAttribute('portal', 'off')
    // 热切 off：快照补焦把焦点带回搬回后的面板；随后 renderItems 重绘按值保全焦点——
    // 最终节点可因重绘更替，语义断言「面板内 item、不丢 body」
    const panelAfterOff = el.shadowRoot!.querySelector<HTMLElement>('.panel')!
    const after = el.shadowRoot!.activeElement as HTMLElement | null
    expect(after?.getAttribute('part'), '热切 off：焦点为面板内项（不丢 body）').toBe('item')
    expect(panelAfterOff.contains(after!), '焦点在搬回后的面板内').toBe(true)
    el.setAttribute('portal', 'on')
    const drawer2 = document.querySelector<HTMLElement>('.oas-portal-sidebar-drawer')!
    const afterOn = drawer2.shadowRoot!.activeElement as HTMLElement | null
    expect(afterOn?.getAttribute('part'), '切回 on：焦点随面板搬入宿主保持（不落 body）').toBe('item')
  })

  it('关闭态热切换 portal="off"：聚焦触发钮后切 off，焦点经快照补焦不丢 body', () => {
    stubMatchMedia(true)
    const el = mount({ portal: 'on', items: ITEMS })
    const trigger = triggerIn(triggerHost())!
    trigger.focus()
    expect((trigger.getRootNode() as ShadowRoot).activeElement, '前置：焦点在触发钮（所在 shadow 树内活动元素）').toBe(
      trigger,
    )
    el.setAttribute('portal', 'off')
    expect(el.shadowRoot!.activeElement, '热切 off：焦点经快照补焦到搬回后的触发钮（不丢 body）').toBe(
      el.shadowRoot!.querySelector('[part="trigger"]'),
    )
  })
})

// ===== flyout 定位 visualViewport 可视带（offsetTop / offsetLeft）：翻转与夹取按可见带界定 =====

describe('OASSidebar flyout visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  const ITEMS_FLYOUT = JSON.stringify([
    { label: '业务', value: 'biz', icon: 'star', children: [{ label: '订单', value: 'orders' }] },
  ])

  function stubRect(el: HTMLElement, r: { left: number; top: number; width: number; height: number }): void {
    el.getBoundingClientRect = () =>
      ({
        left: r.left,
        top: r.top,
        right: r.left + r.width,
        bottom: r.top + r.height,
        width: r.width,
        height: r.height,
        x: r.left,
        y: r.top,
        toJSON: () => ({}),
      }) as DOMRect
  }

  function openFlyoutWithBand(geo: { width: number; height: number; offsetLeft?: number; offsetTop?: number }) {
    Object.defineProperty(window, 'visualViewport', {
      value: {
        width: geo.width,
        height: geo.height,
        offsetLeft: geo.offsetLeft ?? 0,
        offsetTop: geo.offsetTop ?? 0,
        scale: 1,
      },
      configurable: true,
      writable: true,
    })
    stubMatchMedia(false)
    const el = mount({ collapsed: '', items: ITEMS_FLYOUT })
    const parent = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][aria-haspopup="true"]')!
    const flyout = el.shadowRoot!.querySelector<HTMLElement>('[part="flyout"]')!
    return { el, parent, flyout }
  }

  afterEach(() => {
    document.body.innerHTML = ''
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
  })

  it('offsetTop=120、height=380：flyout 夹取落在可视带 [120, 500] 内', () => {
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    const { parent, flyout } = openFlyoutWithBand({ width: 800, height: 380, offsetTop: 120 })
    stubRect(parent, { left: 10, top: 100, width: 56, height: 40 })
    stubRect(flyout, { left: 0, top: 0, width: 180, height: 120 })
    parent.click()
    // 初算 top = 锚点 top 100 越出带顶 120 → 夹到 120 + 边距 8 = 128（旧实现按 [0, 380] 保持 100）
    expect(flyout.style.top).toBe('128px')
  })

  it('offsetLeft=60：flyout 水平夹取按可视带左缘 [60, 760] 界定', () => {
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    const { parent, flyout } = openFlyoutWithBand({ width: 700, height: 400, offsetLeft: 60, offsetTop: 120 })
    stubRect(parent, { left: 20, top: 250, width: 26, height: 40 })
    stubRect(flyout, { left: 0, top: 0, width: 180, height: 120 })
    parent.click()
    // right-start 初算 left = 46 + 4 = 50 越出带左 60 → 夹到 60 + 8 = 68（旧实现夹到 8 / 保持 50）
    expect(flyout.style.left).toBe('68px')
    expect(flyout.style.top).toBe('250px')
  })

  describe('T82 幽灵拖拽回归（pointercancel 收尾）', () => {
    it('rail 拖拽 pointercancel 后不再跟随指针', () => {
      stubMatchMedia(false)
      const el = mount({ resizable: '', width: '240px' })
      Object.defineProperty(el, 'getBoundingClientRect', {
        value: () => ({
          width: 240,
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 240,
          bottom: 600,
          height: 600,
          toJSON: () => ({}),
        }),
        configurable: true,
      })
      const rail = el.shadowRoot!.querySelector<HTMLElement>('[part="rail"]')!
      rail.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 100, button: 0 }))
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 160 }))
      expect(el.getAttribute('width')).toBe('300px')
      document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, clientX: 160 }))
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 500 }))
      expect(el.getAttribute('width'), '幽灵拖拽：cancel 后不得再变宽').toBe('300px')
    })
  })
})
