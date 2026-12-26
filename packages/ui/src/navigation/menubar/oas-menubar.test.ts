import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@oas-ui/i18n'
import { OASMenubar } from './index.js'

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
  {
    label: '视图',
    value: 'view',
    accessKey: 'v',
    children: [{ label: '全屏', value: 'fullscreen' }],
  },
])

function mount(attrs: Record<string, string> = {}): OASMenubar {
  const el = new OASMenubar()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 历史套件锁定原位路径（shadow 内查询与原位 CSS 几何断言依赖面板驻留组件 shadow）；
  // 缺省 portal 流由 oas-menubar-portal.test.ts 专测。显式传 portal 的调用不受影响。
  if (!('portal' in attrs)) el.setAttribute('portal', 'off')
  if (!attrs.items) el.setAttribute('items', ITEMS)
  document.body.appendChild(el)
  return el
}

function bar(el: OASMenubar): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
}

function topItems(el: OASMenubar): HTMLElement[] {
  // 排除水平溢出收纳项「···」（非数据项，part 相同但 data-value="__more__"）
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="top-item"]')].filter(
    (b) => b.dataset.value !== '__more__',
  )
}

/** 所有子菜单项（含级联层级） */
function subItems(el: OASMenubar): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
}

function openSubmenus(el: OASMenubar): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="submenu"].open')]
}

function key(el: OASMenubar, k: string, opts: KeyboardEventInit = {}): void {
  bar(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, ...opts }))
}

describe('OASMenubar', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染顶级菜单，role=menubar + aria-label', () => {
    const el = mount()
    expect(bar(el).getAttribute('role')).toBe('menubar')
    expect(bar(el).getAttribute('aria-label')).toBe('菜单栏')
    expect(topItems(el).length).toBe(3)
    expect(topItems(el)[0]!.getAttribute('role')).toBe('menuitem')
  })

  it('点击顶级项展开子菜单，再点收起', () => {
    const el = mount()
    const first = topItems(el)[0]!
    first.click()
    expect(first.getAttribute('aria-expanded')).toBe('true')
    expect(openSubmenus(el).length).toBe(1)
    first.click()
    expect(first.getAttribute('aria-expanded')).toBe('false')
    expect(openSubmenus(el).length).toBe(0)
  })

  it('click 首开：无开态时 hover 顶级项不展开（需点击首开）', () => {
    const el = mount()
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(topItems(el)[1]!.getAttribute('aria-expanded')).toBe('false')
    expect(openSubmenus(el).length).toBe(0)
  })

  it('click 首开：有开态后 hover 顶级项切换', () => {
    const el = mount()
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(topItems(el)[0]!.getAttribute('aria-expanded')).toBe('false')
    expect(topItems(el)[1]!.getAttribute('aria-expanded')).toBe('true')
  })

  it('鼠标移出菜单栏收起全部（click 首开后）', () => {
    const el = mount()
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    bar(el).dispatchEvent(new MouseEvent('mouseleave'))
    expect(openSubmenus(el).length).toBe(0)
    expect(el.getAttribute('open')).toBe('')
  })

  it('方向键在顶级项间移动（active 高亮）', () => {
    const el = mount()
    key(el, 'ArrowRight')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight')
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowLeft')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
  })

  it('ArrowDown 打开子菜单并聚焦第一子项', () => {
    const el = mount()
    key(el, 'ArrowDown')
    expect(topItems(el)[0]!.getAttribute('aria-expanded')).toBe('true')
    expect(el.shadowRoot!.activeElement).toBe(subItems(el)[0])
    expect(subItems(el)[0]!.classList.contains('active')).toBe(true)
  })

  it('子菜单内 ArrowDown 移动、Enter 选中：派发 oas-select，radio 保持展开（组选择语义）', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    key(el, 'ArrowDown') // 打开 文件
    key(el, 'ArrowDown') // 新建 → 打开
    key(el, 'Enter')
    expect(detail).toEqual({ value: 'open' })
    expect(openSubmenus(el).length, 'radio 选中后菜单保持展开（连续换选）').toBe(1)
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    expect(open.getAttribute('aria-checked')).toBe('true')
    expect(el.getAttribute('value')).toBe('open')
  })

  it('键盘导航跳过 disabled 子项', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 文件
    key(el, 'ArrowDown') // 新建
    key(el, 'ArrowDown') // 跳过 关闭(disabled) 回到 新建
    expect(subItems(el)[0]!.classList.contains('active')).toBe(true)
  })

  it('Escape 关闭子菜单并聚焦回顶级项', () => {
    const el = mount()
    key(el, 'ArrowDown')
    expect(openSubmenus(el).length).toBe(1)
    key(el, 'Escape')
    expect(openSubmenus(el).length).toBe(0)
    expect(el.shadowRoot!.activeElement).toBe(topItems(el)[0])
  })

  // M3 回归：顶级无展开子菜单（且汉堡未开）时 Esc 纯空操作，零消费——
  // 此前无条件 preventDefault 吞掉事件，外层 modal/drawer 的共享 Esc 层收不到。
  it('Esc 顶级无展开子菜单时零消费（冒泡给外层浮层）', () => {
    const el = mount()
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    bar(el).dispatchEvent(e)
    expect(e.defaultPrevented, '无子菜单可收：不消费 Esc').toBe(false)
  })

  it('Esc 有实际收起（顶级已展开子菜单）时消费', () => {
    const el = mount()
    key(el, 'ArrowDown')
    expect(openSubmenus(el).length).toBe(1)
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    bar(el).dispatchEvent(e)
    expect(e.defaultPrevented, '真实收起才消费').toBe(true)
    expect(openSubmenus(el).length).toBe(0)
  })

  it('ArrowRight 进入级联子菜单，ArrowLeft 逐级返回', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 文件
    key(el, 'ArrowLeft') // 返回顶级
    key(el, 'ArrowRight') // 移到 编辑
    key(el, 'ArrowDown') // 打开 编辑
    key(el, 'ArrowDown') // 撤销 → 插入
    key(el, 'ArrowRight') // 进入 插入 子菜单
    expect(openSubmenus(el).length).toBe(2) // 编辑 + 插入
    expect(el.shadowRoot!.activeElement!.textContent).toContain('日期')
    key(el, 'ArrowLeft') // 返回 插入
    expect(openSubmenus(el).length).toBe(1)
    expect(el.shadowRoot!.activeElement!.textContent).toContain('插入')
  })

  it('子菜单内 ArrowRight 到叶子项时移到下一个顶级项并收起', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 文件
    key(el, 'Enter') // 选中 新建（叶子，radio 保持展开）
    key(el, 'ArrowRight') // 叶子项右移：关闭子菜单并移到 编辑
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
  })

  it('Alt + accessKey 打开对应顶级菜单', () => {
    const el = mount()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', altKey: true }))
    expect(topItems(el)[1]!.getAttribute('aria-expanded')).toBe('true')
    expect(el.shadowRoot!.activeElement!.textContent).toContain('撤销')
  })

  it('Alt 单独按下聚焦菜单栏第一项', () => {
    const el = mount()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }))
    expect(el.shadowRoot!.activeElement).toBe(topItems(el)[0])
  })

  it('焦点陷阱：子菜单打开时 Tab 在子项间循环', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 文件，聚焦 新建
    const items = subItems(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(el.shadowRoot!.activeElement).toBe(items[1]) // 打开
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(el.shadowRoot!.activeElement).toBe(items[0]) // 循环回 新建
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }))
    expect(el.shadowRoot!.activeElement).toBe(items[1]) // Shift+Tab 反向
  })

  it('roving tabindex：仅当前顶级项可 Tab 到达', () => {
    const el = mount()
    const items = topItems(el)
    expect(items[0]!.getAttribute('tabindex')).toBe('0')
    expect(items[1]!.getAttribute('tabindex')).toBe('-1')
    key(el, 'ArrowRight')
    expect(items[0]!.getAttribute('tabindex')).toBe('-1')
    expect(items[1]!.getAttribute('tabindex')).toBe('0')
  })

  it('items 数据变化增量重渲染', () => {
    const el = mount()
    el.setAttribute(
      'items',
      JSON.stringify([{ label: '帮助', value: 'help', children: [{ label: '关于', value: 'about' }] }]),
    )
    expect(topItems(el).length).toBe(1)
    expect(topItems(el)[0]!.textContent).toBe('帮助')
  })

  it('value 在 observedAttributes 中（受控属性被观察）', () => {
    expect(OASMenubar.observedAttributes).toContain('value')
  })

  it('受控：外部 setAttribute(value) 即时同步勾选态（不重建 DOM）', () => {
    const el = mount()
    const refs = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]
    const openItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    expect(openItem.getAttribute('aria-checked')).toBe('false')

    el.setAttribute('value', 'open')
    expect(openItem.getAttribute('aria-checked')).toBe('true')
    expect(newItem.getAttribute('aria-checked')).toBe('false')

    el.setAttribute('value', 'new')
    expect(openItem.getAttribute('aria-checked')).toBe('false')
    expect(newItem.getAttribute('aria-checked')).toBe('true')

    // 增量同步：DOM 元素引用保持（未整体重建）
    expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')]).toEqual(refs)
  })

  it('受控：value 支持级联子菜单叶子项', () => {
    const el = mount()
    el.setAttribute('value', 'insert-date')
    expect(
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="insert-date"]')!
        .getAttribute('aria-checked'),
    ).toBe('true')
    expect(
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="insert-time"]')!
        .getAttribute('aria-checked'),
    ).toBe('false')
  })

  it('非受控：内部点击叶子项写回 value 并派发 oas-select', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    newItem.click()
    expect(el.getAttribute('value')).toBe('new')
    expect(detail).toEqual({ value: 'new' })
    expect(newItem.getAttribute('aria-checked')).toBe('true')
  })

  it('子菜单视口翻转：样式表含 flip 规则，展开时检测不抛错（行为验证见 qa-regression e2e）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('.submenu .submenu.flip-left')
    expect(css).toContain('.submenu.flip-right')
    expect(css).toContain('.submenu.flip-up')
    // 展开一级与级联后 syncSubmenuPositions 在 happy-dom 下安全执行（rect 全 0 不误判翻转）
    const editTop = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="edit"]')!
    editTop.click()
    const insertItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="insert"]')
    expect(insertItem!.getAttribute('data-value')).toBe('insert')
  })

  it('粗指针触控基线：样式表含 pointer:coarse 的 44px 目标规则（top-item/hamburger/subitem）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('min-height: var(--oas-control-height-xl)')
    expect(css).toContain('min-width: var(--oas-control-height-xl)')
  })

  // ===== #4 多 radio 组独立 value 作用域（group 项 value 字段作为组 id）=====

  const GROUP_ITEMS = JSON.stringify([
    {
      label: '视图',
      value: 'view',
      accessKey: 'v',
      children: [
        {
          type: 'group',
          label: '模式',
          value: 'mode',
          children: [
            { label: '编辑', value: 'edit' },
            { label: '预览', value: 'preview' },
          ],
        },
        {
          type: 'group',
          label: '主题',
          value: 'theme',
          children: [
            { label: '浅色', value: 'light' },
            { label: '暗色', value: 'dark' },
          ],
        },
      ],
    },
  ])

  it('#4 JSON value 按组作用域：两组各自独立勾选', () => {
    const el = mount({ items: GROUP_ITEMS, value: '{"mode":"preview","theme":"dark"}' })
    const edit = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="preview"]')!
    const light = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="light"]')!
    const dark = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dark"]')!
    expect(preview.getAttribute('aria-checked')).toBe('true')
    expect(edit.getAttribute('aria-checked')).toBe('false')
    expect(dark.getAttribute('aria-checked')).toBe('true')
    expect(light.getAttribute('aria-checked')).toBe('false')
  })

  it('#4 字符串 value 不穿透组作用域：组内叶子不被全局字符串命中', () => {
    const el = mount({ items: GROUP_ITEMS, value: 'preview' })
    const edit = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="edit"]')!
    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="preview"]')!
    const light = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="light"]')!
    const dark = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dark"]')!
    // 全部叶子都在组内（scope=mode/theme），字符串 value 只命中根作用域，故组内都不勾选（隔离）
    expect(preview.getAttribute('aria-checked')).toBe('false')
    expect(edit.getAttribute('aria-checked')).toBe('false')
    expect(light.getAttribute('aria-checked')).toBe('false')
    expect(dark.getAttribute('aria-checked')).toBe('false')
  })

  it('#4 无组 items + 字符串 value：根作用域叶子按现有全局命中（兼容）', () => {
    const el = mount({ value: 'open' }) // 默认 ITEMS 无 group
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    expect(open.getAttribute('aria-checked')).toBe('true')
    expect(newItem.getAttribute('aria-checked')).toBe('false')
  })

  it('#4 组内点击写回该组 value（JSON 对象），不影响另一组', () => {
    const el = mount({ items: GROUP_ITEMS, value: '{"mode":"preview","theme":"light"}' })
    const dark = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="dark"]')!
    dark.click()
    // 写回 JSON：mode 组保持 preview，theme 组更新为 dark
    const v = JSON.parse(el.getAttribute('value')!)
    expect(v.mode).toBe('preview')
    expect(v.theme).toBe('dark')
    // 勾选同步
    const preview = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="preview"]')!
    expect(preview.getAttribute('aria-checked')).toBe('true')
    expect(dark.getAttribute('aria-checked')).toBe('true')
    const light = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="light"]')!
    expect(light.getAttribute('aria-checked')).toBe('false')
  })

  // ===== #5 动作项 kind =====

  const ACTION_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      accessKey: 'f',
      children: [
        { label: '打开', value: 'open', kind: 'action' },
        { label: '保存', value: 'save', kind: 'action' },
        { type: 'divider' },
        { label: '模式', value: 'mode', kind: 'radio' },
        { label: '主题', value: 'theme', kind: 'radio' },
      ],
    },
  ])

  it('#5 kind=action 渲染为 menuitem（无 radio 勾选态、无 aria-checked）', () => {
    const el = mount({ items: ACTION_ITEMS, value: 'mode' })
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    expect(open.getAttribute('role')).toBe('menuitem')
    expect(open.hasAttribute('aria-checked')).toBe(false)
    expect(open.querySelector('.check')).toBeNull()
    const mode = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="mode"]')!
    expect(mode.getAttribute('role')).toBe('menuitemradio')
    expect(mode.getAttribute('aria-checked')).toBe('true')
  })

  it('#5 kind=action 点击不写回 value、不打勾，只 emit oas-select(kind=action)', () => {
    const el = mount({ items: ACTION_ITEMS, value: 'mode' })
    const events: unknown[] = []
    el.addEventListener('oas-select', (e: Event) => events.push((e as CustomEvent).detail))
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(el.getAttribute('value')).toBe('mode') // 未改变
    expect(open.getAttribute('aria-checked')).toBeNull()
    expect(events).toEqual([{ value: 'open', kind: 'action' }])
  })

  it('#5 默认 kind=radio：不带 kind 字段的叶子保持现有行为', () => {
    const el = mount() // 默认 ITEMS 无 kind 字段
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    expect(newItem.getAttribute('role')).toBe('menuitemradio')
    newItem.click()
    expect(el.getAttribute('value')).toBe('new')
    expect(newItem.getAttribute('aria-checked')).toBe('true')
  })

  // ===== #2 shortcut =====

  const SHORTCUT_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      accessKey: 'f',
      children: [
        { label: '新建', value: 'new', shortcut: 'Ctrl+N' },
        { label: '打开', value: 'open', shortcut: 'Ctrl+O' },
        { type: 'divider' },
        { label: '保存', value: 'save', shortcut: 'Ctrl+S', kind: 'action' },
      ],
    },
  ])

  it('#2 shortcut 渲染为右侧 kbd 提示', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    const kbd = newItem.querySelector('.shortcut')
    expect(kbd!.textContent).toBe('Ctrl+N')
  })

  it('#2 document keydown 命中 shortcut 触发对应项 select', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const events: unknown[] = []
    el.addEventListener('oas-select', (e: Event) => events.push((e as CustomEvent).detail))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true }))
    expect(events).toEqual([{ value: 'new' }])
    expect(el.getAttribute('value')).toBe('new')
  })

  it('#2 shortcut 不响应无修饰键的裸字母键', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    let count = 0
    el.addEventListener('oas-select', () => count++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }))
    expect(count).toBe(0)
  })

  it('#19 单键功能键（F1-F12）shortcut 绑定并触发（无修饰键）', () => {
    const el = mount({
      items: JSON.stringify([{ label: '刷新', value: 'refresh', shortcut: 'F9' }]),
    })
    let detail: unknown
    el.addEventListener('oas-select', (e: Event) => (detail = (e as CustomEvent).detail))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F9' }))
    expect(detail).toEqual({ value: 'refresh' })
  })

  it('#19 单键非功能键（Delete/字母等）不绑定、仅展示——不劫持全局输入', () => {
    const el = mount({
      items: JSON.stringify([{ label: '删除', value: 'delete', shortcut: 'Delete' }]),
    })
    let count = 0
    el.addEventListener('oas-select', () => count++)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }))
    expect(count).toBe(0)
  })

  it('#2 命中 shortcut 时 preventDefault（不触发浏览器默认）', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const ev = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
  })
})

// ===== checkbox 复选项（复用 oas-menu kind=checkbox） =====

const CHECKBOX_ITEMS = JSON.stringify([
  {
    label: '文件',
    value: 'file',
    accessKey: 'f',
    children: [
      { label: '显示网格线', value: 'grid', kind: 'checkbox' },
      { label: '自动换行', value: 'wrap', kind: 'checkbox' },
      { type: 'divider' },
      { label: '保存', value: 'save', kind: 'action' },
      { label: '打开', value: 'open' },
    ],
  },
])

describe('checkbox 复选项', () => {
  it('渲染 menuitemcheckbox + aria-checked 由 value 数组驱动', () => {
    const el = mount({ items: CHECKBOX_ITEMS, value: '["grid"]' })
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
    expect(grid.getAttribute('aria-checked')).toBe('true')
    expect(grid.querySelectorAll('.check--box').length).toBe(1)
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="wrap"]')!
    expect(wrap.getAttribute('aria-checked')).toBe('false')
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    expect(open.getAttribute('role')).toBe('menuitemradio')
    expect(open.querySelector('.check--box')).toBeNull()
  })

  it('点击切换勾选：value 写回数组 + oas-select detail 带 checked', () => {
    const el = mount({ items: CHECKBOX_ITEMS, value: '["grid"]' })
    const details: unknown[] = []
    el.addEventListener('oas-select', (e) => details.push((e as CustomEvent).detail))
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="wrap"]')!
    wrap.click()
    const v = JSON.parse(el.getAttribute('value')!)
    expect(v).toEqual(['grid', 'wrap'])
    expect(details).toEqual([{ value: 'wrap', checked: true }])
    expect(wrap.getAttribute('aria-checked')).toBe('true')
  })

  it('取消勾选从勾选集移除（checked: false）', () => {
    const el = mount({ items: CHECKBOX_ITEMS, value: '["grid","wrap"]' })
    const details: unknown[] = []
    el.addEventListener('oas-select', (e) => details.push((e as CustomEvent).detail))
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    grid.click()
    const v = JSON.parse(el.getAttribute('value')!)
    expect(v).toEqual(['wrap'])
    expect(details).toEqual([{ value: 'grid', checked: false }])
  })

  it('勾选/单选切换不收起子菜单（组选择语义：连续勾选与换选场景）', () => {
    const el = mount({ items: CHECKBOX_ITEMS })
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    grid.click()
    expect(openSubmenus(el).length, 'checkbox 勾选切换不收起').toBe(1)
    expect(grid.getAttribute('aria-checked')).toBe('true')
  })
})

// ===== typeahead 字符定位 =====

describe('typeahead 字符定位', () => {
  it('顶级菜单行按字符跳转（startsWith）', () => {
    const el = mount()
    key(el, '编')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
  })

  it('顶级菜单行连续字符缓冲匹配（"编辑" 命中 label 前缀）', () => {
    const el = mount()
    key(el, '编')
    key(el, '辑')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
  })

  it('子菜单内按字符跳转（startsWith 优先）', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 文件
    key(el, '打')
    expect(subItems(el)[1]!.classList.contains('active')).toBe(true)
  })

  it('typeahead 跳过 disabled 项', () => {
    const el = mount()
    key(el, 'ArrowDown') // 打开 文件
    key(el, '关') // 关闭(disabled) 被跳过，无命中则保持原项
    expect(subItems(el)[0]!.classList.contains('active')).toBe(true)
  })
})

// ===== 打开项受控（open 属性 + oas-open-change） =====

describe('打开项受控 open', () => {
  it('open 列入 observedAttributes', () => {
    expect(OASMenubar.observedAttributes).toContain('open')
  })

  it('外部 setAttribute(open) 打开/切换/关闭顶级菜单', () => {
    const el = mount()
    el.setAttribute('open', 'file')
    expect(topItems(el)[0]!.getAttribute('aria-expanded')).toBe('true')
    expect(openSubmenus(el).length).toBe(1)
    el.setAttribute('open', 'edit')
    expect(topItems(el)[1]!.getAttribute('aria-expanded')).toBe('true')
    expect(topItems(el)[0]!.getAttribute('aria-expanded')).toBe('false')
    el.setAttribute('open', '')
    expect(openSubmenus(el).length).toBe(0)
  })

  it('内部点击写回 open 属性并派发 oas-open-change（detail.value + open）', () => {
    const el = mount()
    const details: unknown[] = []
    el.addEventListener('oas-open-change', (e) => details.push((e as CustomEvent).detail))
    topItems(el)[1]!.click()
    expect(el.getAttribute('open')).toBe('edit')
    expect(details).toEqual([{ value: 'edit', open: true }])
    topItems(el)[1]!.click()
    expect(el.getAttribute('open')).toBe('')
    expect(details).toEqual([
      { value: 'edit', open: true },
      { value: '', open: false },
    ])
  })

  it('hover 切换顶级菜单也派发 oas-open-change', () => {
    const el = mount()
    const details: unknown[] = []
    el.addEventListener('oas-open-change', (e) => details.push((e as CustomEvent).detail))
    topItems(el)[0]!.click()
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(details.at(-1)).toEqual({ value: 'edit', open: true })
  })

  it('外部 setAttribute(open) 也派发 oas-open-change（库内受控约定，同 dropdown）', () => {
    const el = mount()
    const details: unknown[] = []
    el.addEventListener('oas-open-change', (e) => details.push((e as CustomEvent).detail))
    el.setAttribute('open', 'file')
    expect(details).toEqual([{ value: 'file', open: true }])
  })
})

// ===== trigger 配置 =====

describe('trigger 触发方式', () => {
  it('trigger="hover" 保持 hover 直开（无需先点击）', () => {
    const el = mount({ trigger: 'hover' })
    topItems(el)[1]!.dispatchEvent(new MouseEvent('mouseenter'))
    expect(topItems(el)[1]!.getAttribute('aria-expanded')).toBe('true')
    expect(openSubmenus(el).length).toBe(1)
  })
})

// ===== 图标（顶级项 + 子项 icon） =====

describe('图标 icon', () => {
  const ICON_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      icon: 'gear',
      children: [{ label: '新建', value: 'new', icon: 'plus' }],
    },
  ])
  it('顶级项与子项渲染 SVG 图标', () => {
    const el = mount({ items: ICON_ITEMS })
    const top = topItems(el)[0]!
    expect(top.querySelectorAll('svg').length).toBe(1)
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    expect(sub.querySelectorAll('svg').length).toBe(1)
  })

  it('iconColor：顶级项与子项图标固定颜色（svg 外层 stroke + 内置 path 的 currentColor 替换）；缺省 currentColor 不回归', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '文件',
          value: 'file',
          icon: 'gear',
          iconColor: '#f50',
          children: [{ label: '新建', value: 'new', icon: 'plus' }],
        },
      ]),
    })
    const top = topItems(el)[0]!.querySelector('.icon svg')!
    expect(top.getAttribute('stroke')).toBe('#f50')
    expect(top.querySelector('path')!.getAttribute('stroke')).toBe('#f50')
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"] .icon svg')!
    expect(sub.getAttribute('stroke')).toBe('currentColor')
    expect(sub.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')
  })
})

// ===== loop 循环开关 =====

describe('loop 循环导航开关', () => {
  it('loop="false"：顶级移动至边界停止不循环', () => {
    const el = mount({ loop: 'false' })
    key(el, 'ArrowLeft') // 已在 0，不循环到末尾
    expect(topItems(el)[0]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight') // 边界停止
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
  })

  it('缺省 loop 循环（现有行为保持）', () => {
    const el = mount()
    key(el, 'ArrowLeft') // 从 0 循环到末尾
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
  })
})

// ===== 整栏 disabled =====

describe('整栏 disabled', () => {
  const DISABLED_SHORTCUT_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      accessKey: 'f',
      children: [
        { label: '新建', value: 'new', shortcut: 'Ctrl+N' },
        { label: '保存', value: 'save', shortcut: 'Ctrl+S', kind: 'action' },
      ],
    },
  ])

  it('disabled：点击/键盘/shortcut/accessKey 全部拦截 + aria-disabled', () => {
    const el = mount({ items: DISABLED_SHORTCUT_ITEMS, disabled: '' })
    const events: unknown[] = []
    el.addEventListener('oas-select', (e) => events.push((e as CustomEvent).detail))
    expect(bar(el).getAttribute('aria-disabled')).toBe('true')
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(0)
    key(el, 'ArrowRight')
    // 仅 1 个顶级项：键盘不移动、无新项获得 active
    expect(topItems(el).length).toBe(1)
    expect(topItems(el)[0]!.classList.contains('active')).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true }))
    expect(events).toEqual([])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', altKey: true }))
    expect(openSubmenus(el).length).toBe(0)
  })
})

// ===== 弹出定位 side/align/offset =====

describe('弹出定位 side/align/offset', () => {
  function firstSub(el: OASMenubar): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="file"]')!
  }

  it('side/align 类 + offset 变量应用到一级下拉', () => {
    const el = mount({ side: 'top', align: 'end', offset: '8' })
    topItems(el)[0]!.click()
    const sub = firstSub(el)
    expect(sub.classList.contains('side-top')).toBe(true)
    expect(sub.classList.contains('align-end')).toBe(true)
    expect(sub.style.getPropertyValue('--popup-offset')).toBe('8px')
  })

  it('缺省 side=bottom align=start（水平）', () => {
    const el = mount()
    topItems(el)[0]!.click()
    const sub = firstSub(el)
    expect(sub.classList.contains('side-bottom')).toBe(true)
    expect(sub.classList.contains('align-start')).toBe(true)
  })

  it('orientation="vertical" 缺省 side=right', () => {
    const el = mount({ orientation: 'vertical' })
    topItems(el)[0]!.click()
    expect(firstSub(el).classList.contains('side-right')).toBe(true)
  })
})

// ===== close-on-select 勾选不收起策略 =====

describe('close-on-select', () => {
  // 缺省收起语义由 action 项承载（radio/checkbox 归组选择语义保持展开，见「选择收起策略」describe）
  it('缺省 action 选中收起（桌面菜单栏共识）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '文件', value: 'file', children: [{ label: '打开', value: 'open', kind: 'action' }] },
      ]),
    })
    topItems(el)[0]!.click()
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(openSubmenus(el).length).toBe(0)
  })

  it('close-on-select="false"：action 选中后子菜单保持展开（连选场景）', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '文件', value: 'file', children: [{ label: '打开', value: 'open', kind: 'action' }] },
      ]),
      'close-on-select': 'false',
    })
    topItems(el)[0]!.click()
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(openSubmenus(el).length).toBe(1)
  })

  it('close-on-select 空串（存在即真）：按开启收起处理，缺省收语义不因空值破坏', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '文件', value: 'file', children: [{ label: '打开', value: 'open', kind: 'action' }] },
      ]),
      'close-on-select': '',
    })
    topItems(el)[0]!.click()
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(openSubmenus(el).length).toBe(0)
  })
})

// ===== 竖排 orientation =====

describe('orientation="vertical"', () => {
  it('bar 竖排 + 键盘上下移动顶级、右键开子菜单、左键返回', () => {
    const el = mount({ orientation: 'vertical' })
    expect(bar(el).classList.contains('vertical')).toBe(true)
    key(el, 'ArrowDown')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight') // 打开 编辑 子菜单
    expect(topItems(el)[1]!.getAttribute('aria-expanded')).toBe('true')
    expect(el.shadowRoot!.activeElement!.textContent).toContain('撤销')
    key(el, 'ArrowLeft') // 返回顶级
    expect(openSubmenus(el).length).toBe(0)
    expect(el.shadowRoot!.activeElement).toBe(topItems(el)[1])
  })
})

// ===== breakpoint 移动端汉堡收纳 =====

describe('breakpoint 移动端汉堡', () => {
  const origMq = window.matchMedia
  afterEach(() => {
    window.matchMedia = origMq
  })

  function stubMatchMedia(matches: boolean): void {
    window.matchMedia = ((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => true,
    })) as unknown as typeof window.matchMedia
  }

  it('窄宽（<=breakpoint）：bar 隐藏、汉堡按钮渲染，点击展开汉堡菜单', () => {
    stubMatchMedia(true)
    const el = mount({ breakpoint: '600' })
    expect(el.classList.contains('oas-menubar--mobile')).toBe(true)
    expect(bar(el).classList.contains('mobile')).toBe(true)
    const burger = el.shadowRoot!.querySelector<HTMLElement>('[part="hamburger"]')!
    burger.click()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.hamburger-panel')!
    expect(panel.classList.contains('open')).toBe(true)
    expect(burger.getAttribute('aria-expanded')).toBe('true')
    expect(panel.querySelectorAll<HTMLElement>('[part="item"]').length, '汉堡面板镜像全部菜单项').toBe(11)
    // 点击叶子项（radio）→ oas-select + 面板保持展开（组选择语义，连续换选；action 点选才收面板）
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    panel.querySelector<HTMLElement>('[part="item"][data-value="new"]')!.click()
    expect(detail).toEqual({ value: 'new' })
    expect(panel.classList.contains('open'), 'radio 点选后面板保持展开').toBe(true)
  })

  it('宽屏（>breakpoint）：汉堡隐藏、正常 bar', () => {
    stubMatchMedia(false)
    const el = mount({ breakpoint: '600' })
    expect(el.classList.contains('oas-menubar--mobile')).toBe(false)
    expect(bar(el).classList.contains('mobile')).toBe(false)
  })
})

// ===== show-arrow 与方向感知动画 =====

describe('show-arrow 与方向感知动画', () => {
  it('样式表含箭头规则、pop keyframes 与 reduced-motion 降级', () => {
    const el = mount({ 'show-arrow': '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/show-arrow/)
    expect(css).toMatch(/@keyframes oas-menubar-pop/)
    expect(css).toMatch(/prefers-reduced-motion/)
  })

  it('展开时按弹出方向设置 transform-origin（方向感知）', () => {
    const el = mount()
    topItems(el)[0]!.click()
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="file"]')!
    expect(sub.style.transformOrigin).toContain('top') // side=bottom → 顶部开口
  })
})

// ===== 子项/顶级叶子 href 真链接 =====

const HREF_ITEMS = JSON.stringify([
  {
    label: '文件',
    value: 'file',
    accessKey: 'f',
    children: [
      { label: '打开文档', value: 'open', href: '/docs/open' },
      { label: '外链', value: 'ext', href: 'https://example.com/x', target: '_blank' },
      { label: '普通项', value: 'plain' },
    ],
  },
  { label: '帮助', value: 'help', href: '/help' },
])

describe('href 真链接', () => {
  it('叶子项带 href 渲染为 <a>（保留 part/data-value 供键盘与同步定位）', () => {
    const el = mount({ items: HREF_ITEMS })
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    expect(open.tagName).toBe('A')
    expect(open.getAttribute('href')).toBe('/docs/open')
    expect(open.getAttribute('part')).toBe('item')
    const plain = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="plain"]')!
    expect(plain.tagName).toBe('LI')
  })

  it('顶级叶子带 href 渲染为 <a>（有子菜单的仍是 button）', () => {
    const el = mount({ items: HREF_ITEMS })
    const help = topItems(el)[1]!
    expect(help.tagName).toBe('A')
    expect(help.getAttribute('href')).toBe('/help')
    expect(help.getAttribute('role')).toBe('menuitem')
    expect(help.getAttribute('tabindex')).toBe('-1') // roving 语义保留
    expect(topItems(el)[0]!.tagName).toBe('BUTTON') // 有子菜单仍是触发器
  })

  it('target="_blank" 自动补 rel="noopener"', () => {
    const el = mount({ items: HREF_ITEMS })
    const ext = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="ext"]')!
    expect(ext.getAttribute('target')).toBe('_blank')
    expect(ext.getAttribute('rel')).toMatch(/noopener/)
  })

  it('href 叶子点击仍派发 oas-select 并写回 value（链接默认跳转不拦截）', () => {
    const el = mount({ items: HREF_ITEMS })
    const events: unknown[] = []
    el.addEventListener('oas-select', (e) => events.push((e as CustomEvent).detail))
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(events).toEqual([{ value: 'open' }])
    expect(el.getAttribute('value')).toBe('open')
  })

  it('href 叶子键盘可达：Enter 选中派发 oas-select（键盘导航链路不因标签变化断裂）', () => {
    const el = mount({ items: HREF_ITEMS })
    let detail: unknown
    el.addEventListener('oas-select', (e) => (detail = (e as CustomEvent).detail))
    key(el, 'ArrowDown') // 打开 文件，聚焦首子项 打开文档（href 叶子）
    key(el, 'Enter')
    expect(detail).toEqual({ value: 'open' })
  })
})

// ===== divider 语义互斥 =====

describe('divider 语义', () => {
  it('divider 只保留 role=separator，不设 aria-hidden（二者互斥，aria-hidden 会让 role 对 AT 失效）', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '文件',
          value: 'file',
          children: [{ label: '新建', value: 'new' }, { type: 'divider' }, { label: '退出', value: 'quit' }],
        },
      ]),
    })
    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!
    expect(divider.getAttribute('role')).toBe('separator')
    expect(divider.hasAttribute('aria-hidden')).toBe(false)
  })
})

// ===== 测量污染修复：syncSubmenuPositions 用 offsetWidth/offsetHeight =====

describe('子菜单测量用 offsetWidth（transform 免疫）', () => {
  it('宽度测量走 offsetWidth：rect 全 0（happy-dom 无布局）时仍能按 offsetWidth 判定右侧翻转', () => {
    const el = mount()
    topItems(el)[0]!.click()
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="file"]')!
    // 模拟：子菜单很宽/很高（offsetWidth/offsetHeight），视口很小——若用 rect.width/height（=0）不会翻转
    Object.defineProperty(sub, 'offsetWidth', { value: 500, configurable: true })
    Object.defineProperty(sub, 'offsetHeight', { value: 600, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 300, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true })
    topItems(el)[0]!.click() // 收起
    topItems(el)[0]!.click() // 重新展开触发 syncSubmenuPositions
    expect(sub.classList.contains('flip-right')).toBe(true)
    expect(sub.classList.contains('flip-up')).toBe(true) // 底部高度也按 offsetHeight 判定
  })
})

// ===== checkbox indeterminate 半选 =====

const INDETERMINATE_ITEMS = JSON.stringify([
  {
    label: '视图',
    value: 'view',
    accessKey: 'v',
    children: [
      { label: '全选', value: 'all', kind: 'checkbox', indeterminate: true },
      { label: '网格线', value: 'grid', kind: 'checkbox' },
    ],
  },
])

describe('checkbox indeterminate 半选', () => {
  it('indeterminate: true → aria-checked="mixed"，渲染半选减号视觉 CSS', () => {
    const el = mount({ items: INDETERMINATE_ITEMS })
    const all = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="all"]')!
    expect(all.getAttribute('role')).toBe('menuitemcheckbox')
    expect(all.getAttribute('aria-checked')).toBe('mixed')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/aria-checked='mixed'/)
  })

  it('普通 checkbox 不受影响（aria-checked 仍为 true/false）', () => {
    const el = mount({ items: INDETERMINATE_ITEMS, value: '["grid"]' })
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(grid.getAttribute('aria-checked')).toBe('true')
  })
})

// ===== start/end 命名插槽（logo/头像位） =====

describe('start/end 插槽', () => {
  it('bar 内渲染 slot="start"/"end" 容器；无内容时隐藏', () => {
    const el = mount()
    const start = el.shadowRoot!.querySelector<HTMLElement>('[part="bar-start"]')!
    const end = el.shadowRoot!.querySelector<HTMLElement>('[part="bar-end"]')!
    expect(start.hidden).toBe(true)
    expect(end.hidden).toBe(true)
    expect(start.querySelector('slot')!.getAttribute('name')).toBe('start')
  })

  it('有插槽内容时容器显示，键盘方向键跳过装饰内容', () => {
    const el = mount()
    const logo = document.createElement('span')
    logo.slot = 'start'
    logo.textContent = 'LOGO'
    el.appendChild(logo)
    el.setAttribute('items', el.getAttribute('items')!) // 触发 update 重算插槽容器
    const start = el.shadowRoot!.querySelector<HTMLElement>('[part="bar-start"]')!
    expect(start.hidden).toBe(false)
    // 键盘导航：焦点只在导航树（top-item/子项）间移动，不落入插槽容器
    key(el, 'ArrowRight')
    expect(topItems(el)[1]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowRight')
    expect(topItems(el)[2]!.classList.contains('active')).toBe(true)
    key(el, 'ArrowDown') // 打开 视图 子菜单，聚焦首子项
    const openSub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"].open')!
    expect(openSub.contains(el.shadowRoot!.activeElement)).toBe(true)
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).toBe('item')
  })
})

// ===== 水平溢出收纳（ellipsis） =====

const MANY_ITEMS = JSON.stringify([
  { label: '首页', value: 'home' },
  { label: '产品', value: 'products', children: [{ label: '组件', value: 'components' }] },
  { label: '解决方案', value: 'solutions' },
  { label: '开发者文档', value: 'docs' },
  { label: '关于我们', value: 'about' },
])

describe('水平溢出收纳（ellipsis）', () => {
  it('水平模式渲染「···」收纳项（默认隐藏）；竖排不渲染', () => {
    const el = mount({ items: MANY_ITEMS })
    const more = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="__more__"]')
    expect(more!.hidden).toBe(true)
    const v = mount({ items: MANY_ITEMS, orientation: 'vertical' })
    expect(v.shadowRoot!.querySelector('[data-value="__more__"]')).toBeNull()
  })

  it('零宽环境（SSR/未布局）不判定溢出：clientWidth=0 时项保持可见、「···」保持隐藏，不把误判的收纳态烤进快照', async () => {
    const el = mount({ items: MANY_ITEMS })
    const itemsEl = el.shadowRoot!.querySelector<HTMLElement>('.bar-items')!
    // 模拟 SSR shim 环境：容器 clientWidth=0（无布局）但项 offsetWidth 可读
    // （shim 的元素属性返回非零 offsetWidth，零宽守卫必须拦住这种假溢出）
    Object.defineProperty(itemsEl, 'clientWidth', { value: 0, configurable: true })
    const wraps = [...itemsEl.querySelectorAll<HTMLElement>(':scope > .top-wrap')]
    for (const w of wraps) Object.defineProperty(w, 'offsetWidth', { value: 60, configurable: true })
    await new Promise((r) => requestAnimationFrame(r))
    await new Promise((r) => requestAnimationFrame(r))
    const collapsed = [...itemsEl.querySelectorAll(':scope > .top-wrap[data-collapsed]')]
    const more = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="__more__"]')
    expect(collapsed, '零宽环境不得给项标 data-collapsed（快照会烤进误判态）').toHaveLength(0)
    expect(more!.hidden, '零宽环境「···」保持隐藏').toBe(true)
  })

  it('容器不足时超宽项收进「···」（data-collapsed + 弹层镜像），点击镜像项派发 oas-select', async () => {
    const el = mount({ items: MANY_ITEMS })
    const itemsEl = el.shadowRoot!.querySelector<HTMLElement>('.bar-items')!
    Object.defineProperty(itemsEl, 'clientWidth', { value: 120, configurable: true })
    const wraps = [...itemsEl.querySelectorAll<HTMLElement>(':scope > .top-wrap')]
    const dataWraps = wraps.filter((w) => w.dataset.value !== '__more__')
    for (const w of dataWraps) Object.defineProperty(w, 'offsetWidth', { value: 60, configurable: true })
    const moreWrap = itemsEl.querySelector<HTMLElement>(':scope > .top-wrap[data-value="__more__"]')
    Object.defineProperty(moreWrap!, 'offsetWidth', { value: 40, configurable: true })
    await new Promise((r) => requestAnimationFrame(r))
    const collapsed = dataWraps.filter((w) => w.hasAttribute('data-collapsed'))
    expect(collapsed.length, 'clientWidth 120 → 4 项收起').toBe(4)
    const more = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="__more__"]')!
    expect(more.hidden).toBe(false)
    // 打开「···」弹层：显示被收项镜像
    more.click()
    expect(more.getAttribute('aria-expanded')).toBe('true')
    const moreSub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="__more__"]')!
    expect(moreSub.classList.contains('open')).toBe(true)
    const mirrors = moreSub.querySelectorAll<HTMLElement>('[part="item"]')
    expect(mirrors.length).toBe(collapsed.length)
    // 点击镜像项（radio）→ oas-select + 弹层保持展开（组选择语义）
    const events: unknown[] = []
    el.addEventListener('oas-select', (e) => events.push((e as CustomEvent).detail))
    ;(mirrors[0] as HTMLElement).click()
    expect(events.length).toBe(1)
    expect(more.getAttribute('aria-expanded'), 'radio 镜像点选后弹层保持展开').toBe('true')
  })

  it('选中项被收纳时「···」高亮（child-selected + aria-current）', async () => {
    const el = mount({ items: MANY_ITEMS })
    const itemsEl = el.shadowRoot!.querySelector<HTMLElement>('.bar-items')!
    Object.defineProperty(itemsEl, 'clientWidth', { value: 80, configurable: true })
    const wraps = [...itemsEl.querySelectorAll<HTMLElement>(':scope > .top-wrap')]
    const dataWraps = wraps.filter((w) => w.dataset.value !== '__more__')
    for (const w of dataWraps) Object.defineProperty(w, 'offsetWidth', { value: 60, configurable: true })
    await new Promise((r) => requestAnimationFrame(r))
    el.setAttribute('value', 'solutions') // 被收纳项
    await new Promise((r) => requestAnimationFrame(r)) // 等重算「···」高亮
    const more = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="__more__"]')!
    expect(more.classList.contains('child-selected')).toBe(true)
    expect(more.getAttribute('aria-current')).toBe('true')
  })

  it('无溢出时「···」保持隐藏，所有项留在条上', async () => {
    const el = mount({ items: MANY_ITEMS })
    await new Promise((r) => requestAnimationFrame(r))
    const more = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="__more__"]')!
    expect(more.hidden).toBe(true)
    const collapsed = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.top-wrap[data-collapsed]')]
    expect(collapsed.length).toBe(0)
  })

  it('键盘可达：End 移到「···」，ArrowDown 打开弹层聚焦首镜像项，Esc 收回', async () => {
    const el = mount({ items: MANY_ITEMS })
    const itemsEl = el.shadowRoot!.querySelector<HTMLElement>('.bar-items')!
    Object.defineProperty(itemsEl, 'clientWidth', { value: 80, configurable: true })
    const wraps = [...itemsEl.querySelectorAll<HTMLElement>(':scope > .top-wrap')]
    const dataWraps = wraps.filter((w) => w.dataset.value !== '__more__')
    for (const w of dataWraps) Object.defineProperty(w, 'offsetWidth', { value: 60, configurable: true })
    await new Promise((r) => requestAnimationFrame(r))
    const more = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="__more__"]')!
    key(el, 'End') // 「···」在顶级导航序列末位，End 直接落到它
    expect(more.classList.contains('active')).toBe(true)
    key(el, 'ArrowDown') // 打开弹层并聚焦首镜像项
    expect(more.getAttribute('aria-expanded')).toBe('true')
    const mirrors = el.shadowRoot!.querySelectorAll<HTMLElement>(
      '[part="submenu"][data-parent="__more__"] [part="item"]',
    )
    expect(mirrors.length, '镜像项计数 = 收起项计数').toBe(4)
    expect(el.shadowRoot!.activeElement).toBe(mirrors[0])
    key(el, 'Escape') // 收回并聚焦回「···」
    expect(more.getAttribute('aria-expanded')).toBe('false')
    expect(el.shadowRoot!.activeElement).toBe(more)
  })
})

// ===== typeaheadTimer 断开清理 =====

describe('typeaheadTimer 断开清理', () => {
  it('断开连接时清理 typeahead 定时器（advanceTimers 不抛错、无残留）', () => {
    vi.useFakeTimers()
    const el = mount()
    key(el, '文') // 触发 typeahead 缓冲 + 500ms 定时器
    el.remove()
    expect(() => vi.advanceTimersByTime(600)).not.toThrow()
    vi.useRealTimers()
  })
})

// ===== 子元素声明式通道（oas-menubar-item / oas-menubar-group / oas-menubar-divider） =====
// 与 breadcrumb 试点同范式：items 属性显式设置时数据驱动优先，否则解析子元素收敛到同一渲染路径

/** 子元素通道挂载：innerHTML 填 light DOM 子元素后 append（触发 render → 解析），不设 items 属性 */
function mountMenubarChildren(html: string, attrs: Record<string, string> = {}): OASMenubar {
  const el = document.createElement('oas-menubar') as OASMenubar
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!('portal' in attrs)) el.setAttribute('portal', 'off')
  el.innerHTML = html
  document.body.appendChild(el)
  return el
}

describe('子元素声明式通道', () => {
  it('基础：顶级项/子菜单/分组/divider/嵌套子菜单混排解析渲染，子菜单嵌套可展开', () => {
    const el = mountMenubarChildren(`
      <oas-menubar-item value="file">文件
        <oas-menubar-item value="new">新建</oas-menubar-item>
        <oas-menubar-group label="最近">
          <oas-menubar-item value="recent-a">项目A</oas-menubar-item>
        </oas-menubar-group>
        <oas-menubar-divider></oas-menubar-divider>
        <oas-menubar-item value="quit">退出</oas-menubar-item>
      </oas-menubar-item>
      <oas-menubar-item value="edit">编辑
        <oas-menubar-item value="zoom">缩放
          <oas-menubar-item value="zoom-in">放大</oas-menubar-item>
        </oas-menubar-item>
      </oas-menubar-item>
    `)
    expect(topItems(el).length).toBe(2)
    expect(topItems(el)[0]!.dataset.value).toBe('file')
    expect(topItems(el)[0]!.getAttribute('role')).toBe('menuitem')
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    // 子菜单内：叶子项/组标题/分隔线齐备（作用域限定 bar——hamburger 面板内是同一份 items 副本）
    const fileSub = el.shadowRoot!.querySelector('[part="bar"] .top-wrap[data-value="file"] > [part="submenu"]')!
    expect(fileSub.querySelectorAll('.group-label').length).toBe(1)
    expect(fileSub.querySelectorAll('[part="divider"]').length).toBe(1)
    const newItem = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"]')!
    expect(newItem.getAttribute('role')).toBe('menuitemradio')
    // 嵌套子菜单：点「缩放」展开级联
    el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="zoom"]')!.click()
    expect(openSubmenus(el).length).toBe(2)
    const zoomIn = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="zoom-in"]')!
    zoomIn.click()
    expect(el.getAttribute('value')).toBe('zoom-in')
  })

  it('items 属性显式设置时优先（子元素被忽略）', () => {
    const el = mountMenubarChildren(`<oas-menubar-item value="home">首页</oas-menubar-item>`, {
      items: JSON.stringify([{ label: '数据项', value: 'data' }]),
    })
    expect(topItems(el).length).toBe(1)
    expect(topItems(el)[0]!.dataset.value).toBe('data')
    expect(topItems(el)[0]!.textContent).toBe('数据项')
    expect(el.shadowRoot!.querySelector('[part="top-item"][data-value="home"]')).toBeNull()
  })

  it('属性映射：shortcut 字段映射（kbd 渲染 + document 快捷键触发）、checkbox indeterminate、danger、href', () => {
    const el = mountMenubarChildren(`
      <oas-menubar-item value="edit">编辑
        <oas-menubar-item value="save" shortcut="Ctrl+S">保存</oas-menubar-item>
        <oas-menubar-item value="all" kind="checkbox" indeterminate>全选</oas-menubar-item>
        <oas-menubar-item value="grid" kind="checkbox">网格</oas-menubar-item>
        <oas-menubar-item value="del" danger>删除</oas-menubar-item>
        <oas-menubar-item value="docs" href="/guide">文档</oas-menubar-item>
      </oas-menubar-item>
    `)
    const root = el.shadowRoot!
    // shortcut：kbd 提示 + document 级 keydown 触发 select
    const save = root.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
    expect(save.querySelector('.shortcut')!.textContent).toBe('Ctrl+S')
    const events: unknown[] = []
    el.addEventListener('oas-select', (e: Event) => events.push((e as CustomEvent).detail))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))
    expect(events).toEqual([{ value: 'save' }])
    // checkbox indeterminate：aria-checked=mixed + dataset.mixed
    const all = root.querySelector<HTMLElement>('[part="item"][data-value="all"]')!
    expect(all.getAttribute('role')).toBe('menuitemcheckbox')
    expect(all.getAttribute('aria-checked')).toBe('mixed')
    expect(all.dataset.mixed).toBe('true')
    // checkbox 普通勾选：点击写回数组
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    expect(grid.getAttribute('role')).toBe('menuitemcheckbox')
    grid.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['grid'])
    // danger 红字类
    expect(root.querySelector('[part="item"][data-value="del"]')!.classList.contains('danger')).toBe(true)
    // href 链接项渲染为 <a>
    const docs = root.querySelector<HTMLAnchorElement>('[part="item"][data-value="docs"]')!
    expect(docs.tagName).toBe('A')
    expect(docs.getAttribute('href')).toBe('/guide')
  })

  it('icon-color 属性映射：子元素声明式通道顶级项与子项图标固定颜色，缺省 currentColor 不回归', () => {
    const el = mountMenubarChildren(`
      <oas-menubar-item value="file" icon="gear" icon-color="#f50">文件
        <oas-menubar-item value="new" icon="plus">新建</oas-menubar-item>
      </oas-menubar-item>
    `)
    const top = el.shadowRoot!.querySelector<HTMLElement>('[part="top-item"][data-value="file"] .icon svg')!
    expect(top.getAttribute('stroke')).toBe('#f50')
    expect(top.querySelector('path')!.getAttribute('stroke')).toBe('#f50')
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="new"] .icon svg')!
    expect(sub.getAttribute('stroke')).toBe('currentColor')
    expect(sub.querySelector('path')!.getAttribute('stroke')).toBe('currentColor')
  })

  it('MutationObserver：运行时 append oas-menubar-item 后菜单栏刷新出现新顶级项', async () => {
    const el = mountMenubarChildren(`<oas-menubar-item value="file">文件</oas-menubar-item>`)
    expect(topItems(el).length).toBe(1)
    const item = document.createElement('oas-menubar-item')
    item.setAttribute('value', 'edit')
    item.textContent = '编辑'
    el.appendChild(item)
    await new Promise((r) => setTimeout(r, 0))
    expect(topItems(el).length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('[part="top-item"][data-value="edit"]').length).toBe(1)
  })

  it('value 勾选语义：radio 组单选 + checkbox 数组（子元素通道下与 items 通道一致）', () => {
    const el = mountMenubarChildren(
      `
      <oas-menubar-item value="view">视图
        <oas-menubar-group label="模式" value="mode">
          <oas-menubar-item value="preview">预览</oas-menubar-item>
          <oas-menubar-item value="edit">编辑</oas-menubar-item>
        </oas-menubar-group>
        <oas-menubar-item value="grid" kind="checkbox">网格</oas-menubar-item>
      </oas-menubar-item>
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
    // menubar value 变化走 syncSelection 增量同步（不重建 DOM），节点直接读
    expect(edit.getAttribute('aria-checked')).toBe('true')
    expect(preview.getAttribute('aria-checked')).toBe('false')
    // checkbox 数组：初始空集，点击写回数组
    const grid = root.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    grid.click()
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['grid'])
  })

  // ===== RTL（右到左）逻辑方向化 =====

  it('RTL：dir=rtl 时宿主打 data-rtl 钩子，移除 dir 后回退', () => {
    const el = mount()
    expect(el.hasAttribute('data-rtl')).toBe(false)
    el.setAttribute('dir', 'rtl')
    expect(el.hasAttribute('data-rtl')).toBe(true)
    el.removeAttribute('dir')
    expect(el.hasAttribute('data-rtl')).toBe(false)
  })

  it('RTL：竖排缺省弹出侧逻辑镜像（LTR right → RTL left）', () => {
    const el = mount({ orientation: 'vertical', dir: 'rtl' })
    topItems(el)[0]!.click()
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"].popup-first')!
    // RTL 下缺省弹出侧从物理 right 镜像为 left（书写终点方向），显式 side 属性不镜像
    expect(sub.classList.contains('side-left')).toBe(true)
  })

  it('RTL：水平弹出动画开口镜像（align-start：LTR top left → RTL top right）', () => {
    const el = mount({ dir: 'rtl' })
    topItems(el)[0]!.click()
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"].popup-first')!
    // transform-origin 是内联样式（JS 写入），机制可断言；视觉缩放方向待浏览器复核
    expect(sub.style.transformOrigin).toBe('top right')
  })

  it('RTL：样式表含 data-rtl 镜像规则（子菜单 chevron 翻转 + 逻辑 inset 覆盖）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain(':host([data-rtl]) .arrow svg')
    expect(css).toContain('scaleX(-1)')
  })
})

// ===== 回折边界以视口为准（bar 不是裁切容器） =====
// 曾现缺陷①（LTR）：回折右界取 min(视口, bar 右缘)——bar 落在面板必经路径上时，面板明明
// 未越出视口也被判回折，三个顶级项面板全右对齐、落到组件左缘甚至组件外。
// 曾现缺陷②（RTL）：回折左界取 max(margin, bar 左缘)+margin，且回折后不再校验视口 →
// RTL 点 bar 最右项时面板左缘贴父项左缘向右展开，右缘越出视口。
// bar/bar-items/top-wrap 均无 overflow 裁剪（面板越出 bar 正常可见）→ 边界应取视口。
describe('子菜单回折边界以视口为准', () => {
  const ORIG_W = Object.getOwnPropertyDescriptor(window, 'innerWidth')
  const ORIG_H = Object.getOwnPropertyDescriptor(window, 'innerHeight')

  afterEach(() => {
    if (ORIG_W) Object.defineProperty(window, 'innerWidth', ORIG_W)
    if (ORIG_H) Object.defineProperty(window, 'innerHeight', ORIG_H)
    document.documentElement.removeAttribute('dir')
  })

  function stubBox(
    el: Element,
    r: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  ): void {
    el.getBoundingClientRect = () => r as DOMRect
  }

  function openTop(el: OASMenubar, index: number, subWidth: number, subHeight = 200): HTMLElement {
    const item = topItems(el)[index]!
    item.click() // 首开
    const sub = el.shadowRoot!.querySelector<HTMLElement>(`[part="submenu"][data-parent="${item.dataset.value}"]`)!
    Object.defineProperty(sub, 'offsetWidth', { value: subWidth, configurable: true })
    Object.defineProperty(sub, 'offsetHeight', { value: subHeight, configurable: true })
    item.click() // 收起
    item.click() // 重新展开 → 触发 syncSubmenuPositions
    return sub
  }

  it('LTR：面板未越出视口时不回折（bar 右缘不是回折边界）', () => {
    const el = mount()
    stubBox(bar(el), { left: 100, top: 0, right: 200, bottom: 36, width: 100, height: 36 })
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const sub = openTop(el, 0, 500)
    expect(sub.classList.contains('flip-right'), '面板未越出视口右缘不应回折（bar 盒宽非回折边界）').toBe(false)
  })

  it('LTR：面板越出视口时仍回折（回折边界改为视口后仍生效）', () => {
    const el = mount()
    stubBox(bar(el), { left: 0, top: 0, right: 1200, bottom: 36, width: 1200, height: 36 })
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.top-wrap[data-value="file"]')!
    stubBox(wrap, { left: 400, top: 0, right: 480, bottom: 32, width: 80, height: 32 })
    Object.defineProperty(window, 'innerWidth', { value: 600, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    // 未回折面板左缘 = 父项左缘 400，宽 700 → 右缘 1100 > 视口 600 - 8
    const sub = openTop(el, 0, 700)
    expect(sub.classList.contains('flip-right'), '面板右缘越出视口必须回折').toBe(true)
  })

  it('RTL：未回折左缘未越视口左缘 → 不回折（bar 左缘不是回折边界）', () => {
    const el = mount()
    el.setAttribute('dir', 'rtl')
    stubBox(bar(el), { left: 1017, top: 0, right: 1191, bottom: 36, width: 174, height: 36 })
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.top-wrap[data-value="file"]')!
    // RTL：file 在 bar 最右；未回折面板左缘 = 1186 - 170 = 1016，仍在视口内（≥ 8）
    stubBox(wrap, { left: 1134, top: 0, right: 1186, bottom: 32, width: 52, height: 32 })
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const sub = openTop(el, 0, 170)
    expect(sub.classList.contains('flip-right'), '未回折左缘 1016 未越视口安全边距 → 不应回折').toBe(false)
  })

  it('RTL：回折后仍越视口右缘时不回折（超宽面板二次校验，确保不越视口）', () => {
    const el = mount()
    el.setAttribute('dir', 'rtl')
    stubBox(bar(el), { left: 0, top: 0, right: 200, bottom: 36, width: 200, height: 36 })
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.top-wrap[data-value="file"]')!
    stubBox(wrap, { left: 0, top: 0, right: 150, bottom: 32, width: 150, height: 32 })
    Object.defineProperty(window, 'innerWidth', { value: 300, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true })
    // 未回折左缘 = 150 - 400 = -250 越视口左缘，但回折后右缘 = 0 + 400 = 400 越视口右缘（300 - 8）
    const sub = openTop(el, 0, 400, 100)
    expect(sub.classList.contains('flip-right'), '回折后仍越视口右缘 → 不回折（避免右越界）').toBe(false)
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('断开重连后 document keydown 监听恢复（onReconnect 重挂 bindDocListeners）', () => {
    const el = mount()
    const host = el as unknown as { handleDocumentKey: (e: KeyboardEvent) => void }
    const original = host.handleDocumentKey.bind(el)
    let calls = 0
    host.handleDocumentKey = (e: KeyboardEvent): void => {
      calls++
      original(e)
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 断开重连后 document keydown 应进入导航/收起判定（cleanup 摘除 → onReconnect 重挂）
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))
    expect(calls, '重连后 document keydown 监听恢复（handleDocumentKey 被调一次）').toBe(1)
  })

  it('断开重连后 document pointerdown 监听恢复（外部点击关闭汉堡面板）', () => {
    const el = mount()
    const host = el as unknown as { handleDocumentPointerDown: (e: PointerEvent) => void }
    const original = host.handleDocumentPointerDown.bind(el)
    let calls = 0
    host.handleDocumentPointerDown = (e: PointerEvent): void => {
      calls++
      original(e)
    }
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
    expect(calls, '重连后 document pointerdown 监听恢复（handleDocumentPointerDown 被调一次）').toBe(1)
  })
})

describe('onReconnect mobileMq change 监听恢复（重连后移动断点切换不失效）', () => {
  it('断开重连后 mobileMq change 监听恢复（spy 断言重挂）', () => {
    const el = mount({ breakpoint: '768' })
    const host = el as unknown as { mobileMq: MediaQueryList | null }
    expect(typeof host.mobileMq!.addEventListener, 'breakpoint 属性在场时 mobileMq 实例必建（恒绿守卫）').toBe(
      'function',
    )
    const mq = host.mobileMq!
    let adds = 0
    const origAdd = mq.addEventListener.bind(mq)
    mq.addEventListener = ((...args: Parameters<typeof mq.addEventListener>) => {
      adds++
      return origAdd(...args)
    }) as typeof mq.addEventListener
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    expect(adds, '重连后 mobileMq change 监听恢复一次（不叠）').toBe(1)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（closeOnSelect → closeOnSelectEnabled）。
describe('OASMenubar 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 closeOnSelect 后选中收起路径不抛错', () => {
    const el = mount()
    ;(el as unknown as Record<string, unknown>).closeOnSelect = false
    topItems(el)[0]!.click()
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    expect(() => open.click()).not.toThrow()
    expect(openSubmenus(el).length, 'radio 点选保持展开（组选择语义），property 写入不抛错').toBe(1)
  })
})

// ===== 输入上下文守卫：文档级快捷键/访问键不得劫持可编辑控件 =====

describe('OASMenubar 输入上下文守卫', () => {
  const SHORTCUT_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      accessKey: 'f',
      children: [{ label: '保存', value: 'save', shortcut: 'Ctrl+Shift+S' }],
    },
  ])

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountInput(): HTMLInputElement {
    const input = document.createElement('input')
    document.body.appendChild(input)
    return input
  }

  it('输入框内 Ctrl+Shift+S 仍触发 menubar shortcut（编辑器保存必须可达）', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const ev = new KeyboardEvent('keydown', {
      key: 'S',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
    input.focus()
    input.dispatchEvent(ev)
    expect(count, '可编辑焦点内 Ctrl+Shift+S 应触发已定义 shortcut').toEqual(['save'])
    expect(ev.defaultPrevented, '命中的 shortcut 应 preventDefault').toBe(true)
    expect(document.activeElement, '触发后焦点应留在输入框（不抢到菜单栏）').toBe(input)
  })

  it('输入框内 F9 单键功能键仍触发 shortcut，普通可打印字符不触发', () => {
    const el = mount({
      items: JSON.stringify([{ label: '刷新', value: 'refresh', shortcut: 'F9' }]),
    })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const f9 = new KeyboardEvent('keydown', { key: 'F9', bubbles: true, cancelable: true })
    input.dispatchEvent(f9)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }))
    expect(count, '触发、裸字母输入不触发').toEqual(['refresh'])
    expect(f9.defaultPrevented).toBe(true)
  })

  it('输入框内未命中的修饰键组合不 preventDefault（不干扰编辑器自身快捷键）', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const input = mountInput()
    const ev = new KeyboardEvent('keydown', {
      key: 'q',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(ev)
    expect(ev.defaultPrevented, '未定义组合应原样交给编辑器').toBe(false)
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('输入框内 Alt+F 不展开对应顶级菜单', () => {
    const el = mount()
    const input = mountInput()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', altKey: true, bubbles: true, cancelable: true }))
    expect(openSubmenus(el).length, '输入框内 Alt 访问键不劫持').toBe(0)
  })

  it('textarea / contenteditable：Ctrl 组合生效，Alt 访问键让路', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const area = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.tabIndex = 0
    editable.setAttribute('contenteditable', 'true')
    editable.textContent = 'x'
    document.body.append(area, editable)
    area.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'S', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }),
    )
    editable.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'S', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }),
    )
    expect(count, 'textarea / contenteditable 内 Ctrl 组合同样触发').toEqual(['save', 'save'])
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', altKey: true, bubbles: true, cancelable: true }))
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', altKey: true, bubbles: true, cancelable: true }))
    expect(openSubmenus(el).length, 'Alt 访问键仍让路').toBe(0)
  })

  it('IME 组合中 Ctrl 组合也不触发（交给输入法）', () => {
    const el = mount({ items: SHORTCUT_ITEMS })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'S',
        ctrlKey: true,
        shiftKey: true,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    )
    expect(count).toEqual([])
  })

  it('焦点不在可编辑控件时 Alt 访问键照常工作（守卫不过度收紧）', () => {
    const el = mount()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', altKey: true, cancelable: true }))
    expect(openSubmenus(el).length).toBe(1)
  })

  // ===== editable-shortcuts 属性：可编辑焦点内 shortcut 行为三态开关 =====
  // 缺省 / "all"：现行行为（Ctrl/Cmd 全放行）；"safe"：编辑键（Ctrl/Cmd + C/V/X/A/Z/Y）让路；
  // "none"：可编辑焦点内一律不放行；非法值回落 all + devWarn 一次。

  const EDIT_KEYS_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      children: [
        { label: '保存', value: 'save', shortcut: 'Ctrl+S', kind: 'action' },
        { label: '复制', value: 'copy', shortcut: 'Ctrl+C', kind: 'action' },
      ],
    },
  ])

  it('editable-shortcuts="safe"：input 内 Ctrl+S 触发菜单动作（保存可达）', () => {
    const el = mount({ items: EDIT_KEYS_ITEMS, 'editable-shortcuts': 'safe' })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const ev = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    input.focus()
    input.dispatchEvent(ev)
    expect(count, 'safe 档 Ctrl+S 非编辑键，应触发已定义 shortcut').toEqual(['save'])
    expect(ev.defaultPrevented, '命中的 shortcut 应 preventDefault').toBe(true)
    expect(document.activeElement, '触发后焦点应留在输入框').toBe(input)
  })

  it('editable-shortcuts="safe"：input 内 Ctrl+C 不触发且不 preventDefault（原生 copy 链路不被劫持）', () => {
    const el = mount({ items: EDIT_KEYS_ITEMS, 'editable-shortcuts': 'safe' })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const copies: Event[] = []
    input.addEventListener('copy', (e: Event) => copies.push(e))
    const ev = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev)
    expect(count, 'safe 档编辑键 Ctrl+C 应让路，不触发菜单动作').toEqual([])
    expect(ev.defaultPrevented, '编辑键 keydown 不被拦截，浏览器默认复制链路得以继续').toBe(false)
    // keydown 未被拦截时浏览器才会继续生成原生 copy——模拟该默认行为，断言事件仍到达 input
    input.dispatchEvent(new Event('copy', { bubbles: true, cancelable: true }))
    expect(copies.length, '原生 copy 事件仍到达 input').toBe(1)
  })

  it('editable-shortcuts="safe"：Cmd+C 同样让路（macOS 编辑键形态）', () => {
    const el = mount({ items: EDIT_KEYS_ITEMS, 'editable-shortcuts': 'safe' })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const ev = new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev)
    expect(count, 'safe 档 Cmd+C 编辑键让路').toEqual([])
    expect(ev.defaultPrevented, 'Cmd+C keydown 不被拦截').toBe(false)
  })

  it('editable-shortcuts="safe"：编辑键判定大小写不敏感（key="C" 同样让路）', () => {
    const el = mount({ items: EDIT_KEYS_ITEMS, 'editable-shortcuts': 'safe' })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const ev = new KeyboardEvent('keydown', { key: 'C', ctrlKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(ev)
    expect(count, '大写 key="C" 命中同一条 Ctrl+C 绑定并让路').toEqual([])
    expect(ev.defaultPrevented).toBe(false)
  })

  it('editable-shortcuts="safe"：F9 单键功能键仍触发（非编辑键形态不受影响）', () => {
    const el = mount({
      items: JSON.stringify([{ label: '刷新', value: 'refresh', shortcut: 'F9' }]),
      'editable-shortcuts': 'safe',
    })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const f9 = new KeyboardEvent('keydown', { key: 'F9', bubbles: true, cancelable: true })
    input.dispatchEvent(f9)
    expect(count, 'safe 档 F 功能键照常放行').toEqual(['refresh'])
    expect(f9.defaultPrevented).toBe(true)
  })

  it('editable-shortcuts="none"：input 内 Ctrl+S / F9 一律不触发且不 preventDefault', () => {
    const el = mount({ items: EDIT_KEYS_ITEMS, 'editable-shortcuts': 'none' })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const save = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    input.dispatchEvent(save)
    const f9 = new KeyboardEvent('keydown', { key: 'F9', bubbles: true, cancelable: true })
    input.dispatchEvent(f9)
    expect(count, 'none 档可编辑焦点内一律不放行').toEqual([])
    expect(save.defaultPrevented, '未放行的 shortcut 不拦截默认行为').toBe(false)
    expect(f9.defaultPrevented).toBe(false)
  })

  it('非法 editable-shortcuts 回落 all + devWarn 恰一次（同值不重复告警）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ items: EDIT_KEYS_ITEMS, 'editable-shortcuts': 'oops' })
      const count: string[] = []
      el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
      const input = mountInput()
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }))
      expect(count, '非法值回落 all：Ctrl+S / Ctrl+C 均照常触发（现行行为）').toEqual(['save', 'copy'])
      expect(
        warn.mock.calls.filter((c) => String(c[0]).includes('editable-shortcuts')).length,
        '同实例同非法值只告警一次',
      ).toBe(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('editable-shortcuts attribute 运行时切换 all → safe → none 逐态生效', () => {
    const el = mount({ items: EDIT_KEYS_ITEMS })
    const count: string[] = []
    el.addEventListener('oas-select', (e: Event) => count.push(String((e as CustomEvent).detail?.value)))
    const input = mountInput()
    const pressSave = () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
    const pressCopy = () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }))
    // 缺省（all）：Ctrl+C / Ctrl+S 均触发
    pressCopy()
    pressSave()
    expect(count, '缺省 all 档与现行行为一致').toEqual(['copy', 'save'])
    // 切 safe：Ctrl+C 让路、Ctrl+S 仍触发
    el.setAttribute('editable-shortcuts', 'safe')
    pressCopy()
    pressSave()
    expect(count, 'safe 档运行时生效：Ctrl+C 让路、Ctrl+S 触发').toEqual(['copy', 'save', 'save'])
    // 切 none：Ctrl+S 也不触发
    el.setAttribute('editable-shortcuts', 'none')
    pressCopy()
    pressSave()
    expect(count, 'none 档运行时生效：可编辑焦点内不再触发').toEqual(['copy', 'save', 'save'])
  })
})

// ===== 选择收起策略（action 缺省收起整条级联 / checkbox+radio 组选择保持展开 / keep-open item 级例外） =====

describe('OASMenubar 选择收起策略（kind 语义 + keep-open）', () => {
  const MIX_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      accessKey: 'f',
      children: [
        { label: '打开', value: 'open', kind: 'action' },
        { label: '保存', value: 'save', kind: 'action', keepOpen: true },
        { type: 'divider' },
        { label: '模式', value: 'mode', kind: 'radio' },
        { label: '网格线', value: 'grid', kind: 'checkbox' },
      ],
    },
  ])

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('action 项点击后收起整条级联（弹层 .open 清空 + open 属性写回空 + oas-open-change）', () => {
    const el = mount({ items: MIX_ITEMS })
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    const details: Array<{ value: unknown; open: unknown }> = []
    el.addEventListener('oas-open-change', (e) => details.push((e as CustomEvent).detail))
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(openSubmenus(el).length, 'action 点击后级联全部收起').toBe(0)
    expect(el.getAttribute('open'), 'open 属性写回空（非受控通道）').toBe('')
    expect(topItems(el)[0]!.getAttribute('aria-expanded')).toBe('false')
    const last = details[details.length - 1]
    expect(last?.open, '收起事件派发 oas-open-change（宿主可收口）').toBe(false)
  })

  it('radio 项点击后保持展开（组选择语义：连续换选）+ aria-checked 同步', () => {
    const el = mount({ items: MIX_ITEMS, value: '{"":"other"}' })
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    const mode = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="mode"]')!
    mode.click()
    expect(openSubmenus(el).length, 'radio 选择后菜单保持展开').toBe(1)
    expect(mode.getAttribute('aria-checked'), '选中态照常同步').toBe('true')
    expect(el.getAttribute('value'), 'value 照常写回（根作用域纯字符串）').toBe('mode')
  })

  it('checkbox 项点击后保持展开（既有行为回归）', () => {
    const el = mount({ items: MIX_ITEMS })
    topItems(el)[0]!.click()
    const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="grid"]')!
    grid.click()
    expect(openSubmenus(el).length).toBe(1)
    expect(grid.getAttribute('aria-checked')).toBe('true')
  })

  it('keepOpen: true 的 action 项点击后保持展开（item 级例外通道，oas-select 照常派发）', () => {
    const el = mount({ items: MIX_ITEMS })
    topItems(el)[0]!.click()
    expect(openSubmenus(el).length).toBe(1)
    const details: unknown[] = []
    el.addEventListener('oas-select', (e) => details.push((e as CustomEvent).detail))
    const save = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="save"]')!
    save.click()
    expect(openSubmenus(el).length, 'keep-open action 不收起').toBe(1)
    expect(details, 'keep-open 不影响 oas-select 派发').toEqual([{ value: 'save', kind: 'action' }])
  })

  it('close-on-select="false" 全局关闭收起：action 也不收（既有行为回归）', () => {
    const el = mount({ items: MIX_ITEMS, 'close-on-select': 'false' })
    topItems(el)[0]!.click()
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(openSubmenus(el).length).toBe(1)
  })

  it('受控契约：收起经写回+事件链，宿主监听 oas-open-change 拉回 open 后保持展开（宿主赢）', () => {
    const el = mount({ items: MIX_ITEMS })
    // 受控宿主口径：任何收起都拉回打开态（组件不得绕过事件链擅自改 DOM）
    el.addEventListener('oas-open-change', (e) => {
      if (!(e as CustomEvent).detail.open) el.setAttribute('open', 'file')
    })
    topItems(el)[0]!.click()
    const open = el.shadowRoot!.querySelector<HTMLElement>('[part="item"][data-value="open"]')!
    open.click()
    expect(openSubmenus(el).length, '宿主受控拉回后菜单保持展开').toBe(1)
    expect(el.getAttribute('open')).toBe('file')
  })

  it('可编辑焦点内 shortcut 触发 action 收起：DOM 弹层同步关闭（restoreFocusTop=false 路径不漏 sync）', () => {
    const el = mount({
      items: JSON.stringify([
        {
          label: '文件',
          value: 'file',
          children: [{ label: '保存', value: 'save', shortcut: 'Ctrl+S', kind: 'action' }],
        },
      ]),
    })
    el.setAttribute('open', 'file')
    el.setAttribute('shortcuts-in-editable', '')
    const editable = document.createElement('div')
    editable.tabIndex = 0
    editable.setAttribute('contenteditable', 'true')
    document.body.appendChild(editable)
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(count).toEqual(['save'])
    expect(openSubmenus(el).length, '收起时弹层 .open 同步清空').toBe(0)
    expect(el.getAttribute('open'), 'open 属性同步写回').toBe('')
  })

  it('键盘 Enter 选中 action 项：收起整条级联并聚焦回顶级项', () => {
    const el = mount({
      items: JSON.stringify([
        { label: '文件', value: 'file', children: [{ label: '打开', value: 'open', kind: 'action' }] },
      ]),
    })
    key(el, 'ArrowDown') // 打开 文件
    key(el, 'Enter') // 选中 打开（action）
    expect(openSubmenus(el).length, '键盘路径 action 选中同样收起').toBe(0)
    expect(el.getAttribute('open')).toBe('')
    expect(el.shadowRoot!.activeElement).toBe(topItems(el)[0])
  })
})

// ===== shortcuts-in-editable（可编辑焦点内 shortcut 放行总开关） =====

describe('OASMenubar shortcuts-in-editable', () => {
  const EDIT_S_ITEMS = JSON.stringify([
    {
      label: '文件',
      value: 'file',
      children: [
        { label: '保存', value: 'save', shortcut: 'Ctrl+S', kind: 'action' },
        { label: '复制', value: 'copy', shortcut: 'Ctrl+C', kind: 'action' },
      ],
    },
  ])

  /** contenteditable 载体（编辑器 contentDOM 同构：contenteditable div，isContentEditable 天然覆盖） */
  function mountEditable(): HTMLElement {
    const div = document.createElement('div')
    div.tabIndex = 0
    div.setAttribute('contenteditable', 'true')
    div.textContent = 'x'
    document.body.appendChild(div)
    return div
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('observedAttributes 含 shortcuts-in-editable', () => {
    expect(OASMenubar.observedAttributes).toContain('shortcuts-in-editable')
  })

  it('editable-shortcuts="none" 下 contenteditable 内 Ctrl+S 静默（现状基线，不设新属性）', () => {
    const el = mount({ items: EDIT_S_ITEMS, 'editable-shortcuts': 'none' })
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    const editable = mountEditable()
    const ev = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    editable.dispatchEvent(ev)
    expect(count, 'none 档可编辑焦点内不放行').toEqual([])
    expect(ev.defaultPrevented, '不放行时也不拦截默认行为').toBe(false)
  })

  it('开启 shortcuts-in-editable 后同一按键派发 oas-select（覆盖 none 档，编辑器场景显式退出防误触）', () => {
    const el = mount({ items: EDIT_S_ITEMS, 'editable-shortcuts': 'none', 'shortcuts-in-editable': '' })
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    const editable = mountEditable()
    const ev = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true })
    editable.dispatchEvent(ev)
    expect(count, 'shortcuts-in-editable 开启后 Ctrl+S 照常派发').toEqual(['save'])
    expect(ev.defaultPrevented, '命中 shortcut 照常 preventDefault').toBe(true)
  })

  it('移除属性恢复抑制（运行时切换生效）', () => {
    const el = mount({ items: EDIT_S_ITEMS, 'editable-shortcuts': 'none', 'shortcuts-in-editable': '' })
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    const editable = mountEditable()
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(count).toEqual(['save'])
    el.removeAttribute('shortcuts-in-editable')
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(count, '移除后恢复 none 档抑制').toEqual(['save'])
  })

  it('safe 档编辑键 Ctrl+C 在 shortcuts-in-editable 下也放行（完全放行语义）', () => {
    const el = mount({ items: EDIT_S_ITEMS, 'editable-shortcuts': 'safe', 'shortcuts-in-editable': '' })
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    const editable = mountEditable()
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(count, 'safe 档编辑键被总开关覆盖放行').toEqual(['copy'])
  })

  it('缺省（未设属性）all 档行为不变（Ctrl+S 触发——现状回归保护）', () => {
    const el = mount({ items: EDIT_S_ITEMS })
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    const editable = mountEditable()
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(count, '缺省 all 档现状行为不变').toEqual(['save'])
  })

  it('shortcuts-in-editable="false" 显式关闭等同缺省（框架绑定解绑形态）', () => {
    const el = mount({ items: EDIT_S_ITEMS, 'editable-shortcuts': 'none', 'shortcuts-in-editable': 'false' })
    const count: string[] = []
    el.addEventListener('oas-select', (e) => count.push(String((e as CustomEvent).detail?.value)))
    const editable = mountEditable()
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }))
    expect(count, '显式 false 与缺省同义：none 档抑制生效').toEqual([])
  })
})

// ===== visualViewport 可视带（offsetTop / offsetLeft）：子菜单翻转按可见带界定 =====

describe('OASMenubar visualViewport 可视带', () => {
  const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  const savedW = Object.getOwnPropertyDescriptor(window, 'innerWidth')
  const savedH = Object.getOwnPropertyDescriptor(window, 'innerHeight')

  afterEach(() => {
    document.body.focus()
    document.body.innerHTML = ''
    if (savedW) Object.defineProperty(window, 'innerWidth', savedW)
    if (savedH) Object.defineProperty(window, 'innerHeight', savedH)
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
    document.documentElement.removeAttribute('dir')
  })

  it('offsetTop=120、offsetLeft=40：子菜单翻转按可视带 [40, 800] × [120, 500] 判定', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
      writable: true,
    })
    const el = mount()
    const item = topItems(el)[0]!
    item.click()
    const sub = el.shadowRoot!.querySelector<HTMLElement>('[part="submenu"][data-parent="file"]')!
    Object.defineProperty(sub, 'offsetWidth', { value: 300, configurable: true })
    Object.defineProperty(sub, 'offsetHeight', { value: 200, configurable: true })
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.top-wrap[data-value="file"]')!
    wrap.getBoundingClientRect = () =>
      ({ left: 600, top: 40, right: 680, bottom: 72, width: 80, height: 32 }) as DOMRect
    sub.getBoundingClientRect = () =>
      ({ left: 600, top: 350, right: 900, bottom: 550, width: 300, height: 200 }) as DOMRect
    item.click() // 收起
    item.click() // 重新展开 → syncSubmenuPositions
    // 右缘 600 + 300 = 900 > 带右 800 - 8 → 回折；下缘 350 + 200 = 550 > 带底 500 - 8 → 上翻
    // （旧实现按布局视口 1024×700：900 ≤ 1016 且 550 ≤ 692 → 均不翻）
    expect(sub.classList.contains('flip-right')).toBe(true)
    expect(sub.classList.contains('flip-up')).toBe(true)
  })
})

describe('OASMenubar resolveRtl 方向门控与短路', () => {
  afterEach(() => {
    const w = window as Window & { __OAS_SSR__?: boolean }
    delete w.__OAS_SSR__
    vi.restoreAllMocks()
    document.body.focus()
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
      const bare = new OASMenubar()
      bare.setAttribute('items', ITEMS)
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
      const inRtl = new OASMenubar()
      inRtl.setAttribute('items', ITEMS)
      rtlWrap.appendChild(inRtl)
      spy.mockClear()
      expect((inRtl as unknown as { resolveRtl: () => boolean }).resolveRtl()).toBe(true)
      expect(spy.mock.calls.length).toBe(0)

      const ltrWrap = document.createElement('div')
      ltrWrap.setAttribute('dir', 'ltr')
      document.body.appendChild(ltrWrap)
      const inLtr = new OASMenubar()
      inLtr.setAttribute('items', ITEMS)
      ltrWrap.appendChild(inLtr)
      spy.mockClear()
      expect((inLtr as unknown as { resolveRtl: () => boolean }).resolveRtl()).toBe(false)
      expect(spy.mock.calls.length).toBe(0)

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

describe('T62：menubar 浮层 ul.submenu 磨砂玻璃变量消费', () => {
  it('.submenu 规则消费 --oas-glass-blur / --oas-glass-ring（含 -webkit- 前缀与 dropdown 同款口径）', () => {
    const el = new OASMenubar()
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    const m = /^\.submenu\s*\{([^}]*)\}/m.exec(css)
    const block = m?.[1] ?? ''
    expect(block).toContain('-webkit-backdrop-filter: var(--oas-glass-blur, none)')
    expect(block).toContain('backdrop-filter: var(--oas-glass-blur, none)')
    expect(block).toContain('outline: 1px solid var(--oas-glass-ring, transparent)')
    expect(block).toContain('outline-offset: -1px')
    el.remove()
  })

  it('未引 glass.css 时子菜单 computed backdrop-filter 回落 none（默认外观零影响）', () => {
    const el = new OASMenubar()
    el.setAttribute('portal', 'off')
    el.setAttribute('items', ITEMS)
    document.body.appendChild(el)
    const btn = el.shadowRoot!.querySelector<HTMLElement>('.bar [part="top-item"]')!
    btn.click()
    const sub = el.shadowRoot!.querySelector<HTMLElement>('ul.submenu.open')
    expect(sub?.classList.contains('open'), '子菜单应处于打开态').toBe(true)
    expect(sub ? getComputedStyle(sub).backdropFilter : 'missing', '子菜单 backdrop-filter 回落').toBe('none')
  })
})
