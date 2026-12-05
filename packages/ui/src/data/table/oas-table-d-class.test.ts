import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'
// v2.6.4 起默认入口不含编辑；本文件覆盖编辑交互，显式注册。
import './edit/index.js'

// D 类能力缺口（oas-table）：
// - D9 `grid-navigation`：role=grid 语义 + 单停靠点 Tab 序 + 方向键漫游（Home/End/PageUp-Down）
//   + 与可编辑单元格 / 行展开 / 勾选控件共存（编辑态让位输入框）
// - D15 `row-draggable`：行拖拽手柄列 + `oas-row-reorder { from, to, row }`（事件驱动，组件不改数据）
//   + 固定列共存 / 虚拟滚动降级告警 / Alt+↑↓ 键盘重排
//
// happy-dom 限制：无排版测量（getBoundingClientRect 全 0）→ dragover 的插前/插后按 clientY 显式给值；
// DragEvent 不带 dataTransfer（实现内部持有拖拽源 key，不依赖 dataTransfer）。

const COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名', sortable: true },
  { key: 'age', title: '年龄' },
  { key: 'city', title: '城市' },
])
const DATA = JSON.stringify([
  { name: '张三', age: 30, city: '北京' },
  { name: '李四', age: 25, city: '上海' },
  { name: '王五', age: 35, city: '深圳' },
  { name: '赵六', age: 28, city: '杭州' },
  { name: '孙七', age: 32, city: '广州' },
  { name: '周八', age: 27, city: '成都' },
])
const EXPAND_DATA = JSON.stringify([
  { key: 'a', name: '张三', city: '北京', expand: '<div>详情 A</div>' },
  { key: 'b', name: '李四', city: '上海', expand: '<div>详情 B</div>' },
])

function mount(attrs: Record<string, string> = {}): OASTable {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!('columns' in attrs)) el.setAttribute('columns', COLUMNS)
  if (!('data' in attrs)) el.setAttribute('data', DATA)
  if (!('row-key' in attrs)) el.setAttribute('row-key', 'name')
  document.body.appendChild(el)
  return el
}

function shadow(el: OASTable): ShadowRoot {
  return el.shadowRoot!
}

function rowTrs(el: OASTable): HTMLTableRowElement[] {
  return [...shadow(el).querySelectorAll('tr.row')] as HTMLTableRowElement[]
}

function cell(el: OASTable, row: number, col: number): HTMLTableCellElement {
  return rowTrs(el)[row]!.querySelectorAll('td')[col] as HTMLTableCellElement
}

/** 派发 keydown 到当前聚焦元素（无聚焦时派发到滚动容器） */
function pressActive(el: OASTable, key: string, init: KeyboardEventInit = {}): void {
  const target = (shadow(el).activeElement as HTMLElement | null) ?? shadow(el).querySelector('.table-scroll')!
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init }))
}

/** 当前聚焦单元格坐标；非单元格聚焦返回 null */
function activePos(el: OASTable): { row: number; col: number } | null {
  const td = shadow(el).activeElement as HTMLElement | null
  if (!td || td.tagName !== 'TD') return null
  const tr = td.closest('tr')!
  const row = rowTrs(el).indexOf(tr as HTMLTableRowElement)
  const col = [...tr.querySelectorAll('td')].indexOf(td as HTMLTableCellElement)
  return row >= 0 && col >= 0 ? { row, col } : null
}

function dragEvent(type: string, init: MouseEventInit = {}): Event {
  // happy-dom 的 DragEvent 是裸 Event（不带 clientY/dataTransfer）：拖拽测试用 MouseEvent 补齐
  // clientY（实现不依赖 dataTransfer——拖拽源 key 由内部状态持有），仍走完整事件路径。
  return new MouseEvent(type, { bubbles: true, composed: true, ...init })
}

describe('OASTable D9 grid-navigation', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    warnSpy.mockRestore()
  })

  it('开启后表格为 role=grid，th/行/单元格对齐 columnheader/row/gridcell；关闭时不加角色', () => {
    const on = mount({ 'grid-navigation': '' })
    expect(shadow(on).querySelector('table')!.getAttribute('role')).toBe('grid')
    expect(shadow(on).querySelectorAll('thead th[role="columnheader"]').length).toBe(3)
    expect(shadow(on).querySelectorAll('tr.row[role="row"]').length).toBe(6)
    expect(shadow(on).querySelectorAll('tr.row td[role="gridcell"]').length).toBe(18)

    const off = mount()
    expect(shadow(off).querySelector('table')!.getAttribute('role')).toBeNull()
    expect(shadow(off).querySelector('td[role="gridcell"]')).toBeNull()
  })

  it('单停靠点：滚动容器 tabindex=0，所有单元格与行内控件收归 tabindex=-1', () => {
    const el = mount({ 'grid-navigation': '', checkable: '', stripe: '' })
    expect(shadow(el).querySelector<HTMLElement>('.table-scroll')!.getAttribute('tabindex')).toBe('0')
    for (const td of shadow(el).querySelectorAll<HTMLElement>('tr.row td')) {
      expect(td.getAttribute('tabindex')).toBe('-1')
    }
    for (const c of shadow(el).querySelectorAll<HTMLElement>('tr.row input, tr.row button')) {
      expect(c.getAttribute('tabindex')).toBe('-1')
    }
  })

  it('与可编辑单元格共存：editable 单元格 tabindex 收归 -1，方向键可达、Enter 进编辑、编辑态方向键让位输入框', () => {
    const el = new OASTable()
    el.setAttribute('grid-navigation', '')
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', age: 30 }]))
    el.columns = [
      { key: 'name', title: '姓名', editable: true },
      { key: 'age', title: '年龄' },
    ]
    document.body.appendChild(el)

    const td = cell(el, 0, 0)
    expect(td.classList.contains('editable-cell')).toBe(true)
    expect(td.getAttribute('tabindex')).toBe('-1')
    td.focus()
    pressActive(el, 'Enter')
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')
    expect(input!.tagName, 'Enter 应进入编辑态').toBe('INPUT')
    expect(shadow(el).activeElement).toBe(input)
    // 编辑态：方向键让位输入框（不被网格导航抢走）
    pressActive(el, 'ArrowRight')
    expect(shadow(el).activeElement).toBe(input)
  })

  it('方向键在单元格间漫游：行内移动 + 跨行换行 + 上下同列', () => {
    const el = mount({ 'grid-navigation': '' })
    cell(el, 0, 0).focus()
    expect(activePos(el)).toEqual({ row: 0, col: 0 })
    pressActive(el, 'ArrowRight')
    expect(activePos(el)).toEqual({ row: 0, col: 1 })
    pressActive(el, 'ArrowRight')
    expect(activePos(el)).toEqual({ row: 0, col: 2 })
    // 行尾右移 → 下一行行首（跨行换行）
    pressActive(el, 'ArrowRight')
    expect(activePos(el)).toEqual({ row: 1, col: 0 })
    // 行首左移 → 上一行行尾
    pressActive(el, 'ArrowLeft')
    expect(activePos(el)).toEqual({ row: 0, col: 2 })
    // 上下同列
    pressActive(el, 'ArrowDown')
    expect(activePos(el)).toEqual({ row: 1, col: 2 })
    pressActive(el, 'ArrowUp')
    expect(activePos(el)).toEqual({ row: 0, col: 2 })
    // 首行上 / 末行下 越界不动
    cell(el, 0, 0).focus()
    pressActive(el, 'ArrowUp')
    expect(activePos(el)).toEqual({ row: 0, col: 0 })
    cell(el, 5, 2).focus()
    pressActive(el, 'ArrowDown')
    expect(activePos(el)).toEqual({ row: 5, col: 2 })
  })

  it('Home / End 至行首末，Ctrl+Home / Ctrl+End 至网格首末格', () => {
    const el = mount({ 'grid-navigation': '' })
    cell(el, 2, 1).focus()
    pressActive(el, 'Home')
    expect(activePos(el)).toEqual({ row: 2, col: 0 })
    pressActive(el, 'End')
    expect(activePos(el)).toEqual({ row: 2, col: 2 })
    pressActive(el, 'Home', { ctrlKey: true })
    expect(activePos(el)).toEqual({ row: 0, col: 0 })
    pressActive(el, 'End', { ctrlKey: true })
    expect(activePos(el)).toEqual({ row: 5, col: 2 })
  })

  it('PageDown / PageUp 按屏翻动（可视区行数）；分页档步进为页大小并夹在页内；容器入口首击落到入口格', () => {
    // 可视区步进：row-height=40，容器 clientHeight=80 → 每屏 2 行
    const el = mount({ 'grid-navigation': '', 'row-height': '40' })
    const wrap = shadow(el).querySelector<HTMLElement>('.table-scroll')!
    Object.defineProperty(wrap, 'clientHeight', { configurable: true, value: 80 })
    cell(el, 0, 0).focus()
    pressActive(el, 'PageDown')
    expect(activePos(el)).toEqual({ row: 2, col: 0 })
    pressActive(el, 'PageDown')
    expect(activePos(el)).toEqual({ row: 4, col: 0 })
    // 越界夹到末行
    pressActive(el, 'PageDown')
    expect(activePos(el)).toEqual({ row: 5, col: 0 })
    pressActive(el, 'PageUp')
    expect(activePos(el)).toEqual({ row: 3, col: 0 })

    // 分页档：步进 = page-size，且页内可见行只有一页
    const paged = mount({ 'grid-navigation': '', pagination: '', 'page-size': '2' })
    expect(rowTrs(paged).length).toBe(2)
    cell(paged, 0, 0).focus()
    pressActive(paged, 'PageDown')
    expect(activePos(paged)).toEqual({ row: 1, col: 0 })

    // 焦点在容器：续用上次记忆坐标（roving tabindex 惯例）；新表首击落到首格
    const container = shadow(paged).querySelector<HTMLElement>('.table-scroll')!
    container.focus()
    expect(activePos(paged)).toBeNull()
    container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }))
    expect(activePos(paged)).toEqual({ row: 1, col: 0 })

    const fresh = mount({ 'grid-navigation': '' })
    const freshWrap = shadow(fresh).querySelector<HTMLElement>('.table-scroll')!
    freshWrap.focus()
    freshWrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }))
    expect(activePos(fresh)).toEqual({ row: 0, col: 0 })
  })

  it('与行展开按钮共存：聚焦展开格 + Enter 展开（激活后焦点恢复该格）', () => {
    const el = mount({ 'grid-navigation': '', data: EXPAND_DATA, 'row-key': 'key' })
    let detail: unknown
    el.addEventListener('oas-expand', (e: Event) => (detail = (e as CustomEvent).detail))
    const toggleTd = shadow(el).querySelector<HTMLElement>('tr.row td.expand-toggle-cell')!
    toggleTd.focus()
    pressActive(el, 'Enter')
    expect(el.getAttribute('expanded')).toBe('a')
    expect(detail).toEqual({ key: 'a', expanded: true })
    // 展开触发重建：焦点经 pending 恢复到同一坐标（展开格）
    expect(activePos(el)).toEqual({ row: 0, col: 3 })
  })

  it('与勾选列共存：聚焦勾选格 + Space 切换选中', () => {
    const el = mount({ 'grid-navigation': '', checkable: '' })
    let checked: unknown
    el.addEventListener('oas-check', (e: Event) => (checked = (e as CustomEvent).detail))
    const checkTd = shadow(el).querySelector<HTMLElement>('tr.row td.check-cell')!
    checkTd.focus()
    pressActive(el, ' ')
    expect(el.getAttribute('selected')).toBe('张三')
    expect(checked).toEqual({ keys: ['张三'] })
  })

  it('关闭 grid-navigation 时方向键不改焦点（不劫持普通键盘）', () => {
    const el = mount()
    cell(el, 0, 0).focus()
    pressActive(el, 'ArrowRight')
    expect(activePos(el)).toEqual({ row: 0, col: 0 })
  })

  it('运行时切换 grid-navigation：setAttribute/removeAttribute 即时生效（observedAttributes 驱动）', () => {
    const el = mount()
    expect(shadow(el).querySelector('table')!.getAttribute('role')).toBeNull()
    el.setAttribute('grid-navigation', '')
    expect(shadow(el).querySelector('table')!.getAttribute('role')).toBe('grid')
    expect(cell(el, 0, 0).getAttribute('tabindex')).toBe('-1')
    el.removeAttribute('grid-navigation')
    expect(shadow(el).querySelector('table')!.getAttribute('role')).toBeNull()
    expect(cell(el, 0, 0).getAttribute('tabindex')).toBeNull()
  })

  it('与内嵌自定义交互组件共存：聚焦单元格内嵌套控件时方向键不被网格导航劫持', () => {
    const el = new OASTable()
    el.setAttribute('grid-navigation', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三' }]))
    el.columns = [
      {
        key: 'name',
        title: '姓名',
        render: () => {
          const box = document.createElement('div')
          box.tabIndex = 0
          box.textContent = '内嵌控件'
          return box
        },
      },
    ]
    document.body.appendChild(el)
    const embed = shadow(el).querySelector<HTMLElement>('td[data-col="name"] div')!
    embed.focus()
    expect(shadow(el).activeElement).toBe(embed)
    embed.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }))
    expect(shadow(el).activeElement, '控件内方向键不被表格接管').toBe(embed)
    expect(activePos(el)).toBeNull()
  })

  it('F2 网格语义不吞行/格手势：role=gridcell 不再命中交互排除清单，行内真实控件仍豁免', () => {
    // 缺陷固化：行级手势排除清单曾用 `[role]` 通配，网格语义给 td 挂 role=gridcell 后
    // 一律早退——真鼠标实测 rowClick/cellClick 恒 0、selected 恒空。修复=按交互角色白名单判定。
    const el = mount({ 'grid-navigation': '' })
    const cell0 = cell(el, 0, 0)
    expect(cell0.getAttribute('role'), '前置条件：网格语义生效（td=gridcell）').toBe('gridcell')
    let rowClicks = 0
    let cellClicks = 0
    el.addEventListener('oas-row-click', () => rowClicks++)
    el.addEventListener('oas-cell-click', () => cellClicks++)
    cell0.click()
    expect(rowClicks, 'grid-navigation 下点格须派发 oas-row-click').toBe(1)
    expect(cellClicks, '同时派发 oas-cell-click').toBe(1)
    expect(el.getAttribute('selected'), '行选中写入 selected').toBe('张三')
    // 行内真实控件仍豁免：原生按钮 / 输入框点击不连带行级手势
    const opTd = cell(el, 1, 0)
    const btn = document.createElement('button')
    btn.textContent = '操作'
    opTd.appendChild(btn)
    const box = document.createElement('input')
    opTd.appendChild(box)
    btn.click()
    box.click()
    expect(rowClicks, '按钮/输入框点击不连带 oas-row-click').toBe(1)
    expect(cellClicks, '按钮/输入框点击不连带 oas-cell-click').toBe(1)
    expect(el.getAttribute('selected'), '行选中未被行内控件点击改写').toBe('张三')
  })

  it('F2 同源路径：网格语义下可编辑格双击仍能进编辑（编辑能力复用同一排除清单）', () => {
    const el = new OASTable()
    el.setAttribute('grid-navigation', '')
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', age: 30 }]))
    el.columns = [
      { key: 'name', title: '姓名', editable: true },
      { key: 'age', title: '年龄' },
    ]
    document.body.appendChild(el)
    const td = cell(el, 0, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(td.querySelectorAll('input.cell-editor').length, '双击可编辑格进编辑（未被 gridcell 拦下）').toBe(1)
  })
})

describe('OASTable D15 row-draggable', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    warnSpy.mockRestore()
  })

  it('渲染手柄列（表头 + 每数据行），手柄可访问名称走内置文案兜底；未开启时不渲染', () => {
    const el = mount({ 'row-draggable': '' })
    expect(shadow(el).querySelectorAll('tr.row td.row-drag-cell').length).toBe(6)
    const handles = shadow(el).querySelectorAll<HTMLElement>('.row-drag-handle')
    expect(handles.length).toBe(6)
    expect(handles[0]!.getAttribute('aria-label')).toBe('拖拽排序')
    expect(handles[0]!.getAttribute('draggable')).toBe('true')
    expect(shadow(el).querySelectorAll('thead th.row-drag-cell').length).toBe(1)

    const off = mount()
    expect(shadow(off).querySelector('.row-drag-handle')).toBeNull()
    expect(shadow(off).querySelector('td.row-drag-cell')).toBeNull()
  })

  it('仅手柄发起拖拽：手柄 dragstart 标记源行；普通单元格 dragstart 不标记', () => {
    const el = mount({ 'row-draggable': '' })
    const tr0 = rowTrs(el)[0]!
    shadow(el).querySelector<HTMLElement>('tr.row .row-drag-handle')!.dispatchEvent(dragEvent('dragstart'))
    expect(tr0.classList.contains('drag-source')).toBe(true)

    const el2 = mount({ 'row-draggable': '' })
    const tr = rowTrs(el2)[0]!
    shadow(el2).querySelector<HTMLElement>('td[data-col="name"]')!.dispatchEvent(dragEvent('dragstart'))
    expect(tr.classList.contains('drag-source')).toBe(false)
  })

  it('dragover 期间源行淡化保持（落点标记清除不连带源淡化）', () => {
    const el = mount({ 'row-draggable': '' })
    const tr0 = rowTrs(el)[0]!
    shadow(el).querySelector<HTMLElement>('tr.row .row-drag-handle')!.dispatchEvent(dragEvent('dragstart'))
    rowTrs(el)[1]!.dispatchEvent(dragEvent('dragover', { clientY: 10 }))
    expect(tr0.classList.contains('drag-source')).toBe(true)
    rowTrs(el)[2]?.dispatchEvent(dragEvent('dragover', { clientY: -10 }))
    expect(tr0.classList.contains('drag-source')).toBe(true)
    shadow(el).querySelector<HTMLElement>('tbody')!.dispatchEvent(dragEvent('dragend'))
    expect(tr0.classList.contains('drag-source')).toBe(false)
  })

  it('拖拽到目标行下半区 → 派发 oas-row-reorder { from, to, row }（事件驱动，组件不改数据）', () => {
    const el = mount({ 'row-draggable': '' })
    let detail: { from: number; to: number; row: Record<string, unknown> } | null = null
    el.addEventListener('oas-row-reorder', (e: Event) => (detail = (e as CustomEvent).detail))
    shadow(el).querySelectorAll<HTMLElement>('.row-drag-handle')[0]!.dispatchEvent(dragEvent('dragstart'))
    const tr1 = rowTrs(el)[1]!
    // 下半区（clientY 大于行中点；happy-dom 行矩形全 0，给正值即「插后」）
    tr1.dispatchEvent(dragEvent('dragover', { clientY: 10 }))
    expect(tr1.classList.contains('drop-after')).toBe(true)
    tr1.dispatchEvent(dragEvent('drop'))
    expect(detail).toEqual({ from: 0, to: 1, row: expect.objectContaining({ name: '张三' }) })
    // 组件不改数据（受控/事件驱动，与 tabs sortable / tree 拖拽同惯例）
    expect(JSON.parse(el.getAttribute('data')!)[0].name).toBe('张三')
    expect(tr1.classList.contains('drop-after')).toBe(false)
  })

  it('拖拽到目标行上半区 → 插前（to 为移除后数组的插入位）', () => {
    const el = mount({ 'row-draggable': '' })
    let detail: { from: number; to: number; row: Record<string, unknown> } | null = null
    el.addEventListener('oas-row-reorder', (e: Event) => (detail = (e as CustomEvent).detail))
    shadow(el).querySelectorAll<HTMLElement>('.row-drag-handle')[1]!.dispatchEvent(dragEvent('dragstart'))
    const tr0 = rowTrs(el)[0]!
    tr0.dispatchEvent(dragEvent('dragover', { clientY: -10 }))
    expect(tr0.classList.contains('drop-before')).toBe(true)
    tr0.dispatchEvent(dragEvent('drop'))
    expect(detail).toEqual({ from: 1, to: 0, row: expect.objectContaining({ name: '李四' }) })
  })

  it('固定列共存：手柄列固定在最左，勾选列顺延其宽度', () => {
    const el = mount({
      'row-draggable': '',
      checkable: '',
      columns: JSON.stringify([
        { key: 'name', title: '姓名', fixed: 'left' },
        { key: 'age', title: '年龄' },
      ]),
      data: JSON.stringify([{ name: '张三', age: 30 }]),
    })
    const dragTd = shadow(el).querySelector<HTMLTableCellElement>('tr.row td.row-drag-cell')!
    expect(dragTd.getAttribute('data-fixed')).toBe('left')
    expect(dragTd.style.left).toBe('0px')
    const checkTd = shadow(el).querySelector<HTMLTableCellElement>('tr.row td.check-cell')!
    expect(checkTd.getAttribute('data-fixed')).toBe('left')
    expect(checkTd.style.left).toBe('40px')
    const nameTd = shadow(el).querySelector<HTMLTableCellElement>('tr.row td[data-col="name"]')!
    expect(nameTd.getAttribute('data-fixed')).toBe('left')
    expect(nameTd.style.left).toBe('80px')
    // 表头手柄列同样固定在最左
    expect(shadow(el).querySelector<HTMLTableCellElement>('thead th.row-drag-cell')!.style.left).toBe('0px')
  })

  it('虚拟滚动下降级：不渲染手柄列并 dev 告警一次', () => {
    const el = mount({ 'row-draggable': '', height: '200', 'row-height': '40' })
    expect(shadow(el).querySelector('.row-drag-handle')).toBeNull()
    const warns = warnSpy.mock.calls.filter((c: unknown[]) => String(c[0]).includes('row-draggable'))
    expect(warns.length).toBe(1)
    expect(String(warns[0]![0])).toContain('虚拟滚动')

    // 同页再挂一张虚拟 + row-draggable：同值去重不重复告警
    warnSpy.mockClear()
    mount({ 'row-draggable': '', height: '200' })
    expect(warnSpy.mock.calls.filter((c: unknown[]) => String(c[0]).includes('row-draggable')).length).toBe(0)
  })

  it('键盘重排：grid-navigation 下 Alt+↑/↓ 派发同契约 oas-row-reorder', () => {
    const el = mount({ 'row-draggable': '', 'grid-navigation': '' })
    const details: Array<{ from: number; to: number; row: Record<string, unknown> }> = []
    el.addEventListener('oas-row-reorder', (e: Event) => details.push((e as CustomEvent).detail))
    // 拖拽手柄列是首格 → 聚焦首行首格后 Alt+↓
    cell(el, 0, 0).focus()
    pressActive(el, 'ArrowDown', { altKey: true })
    expect(details).toEqual([{ from: 0, to: 1, row: expect.objectContaining({ name: '张三' }) }])
    // 末行 Alt+↓ 越界不动
    cell(el, 5, 0).focus()
    pressActive(el, 'ArrowDown', { altKey: true })
    expect(details.length).toBe(1)
    // 行 1 Alt+↑
    cell(el, 1, 0).focus()
    pressActive(el, 'ArrowUp', { altKey: true })
    expect(details[1]).toEqual({ from: 1, to: 0, row: expect.objectContaining({ name: '李四' }) })
  })

  it('运行时切换 row-draggable：即时增删手柄列', () => {
    const el = mount()
    expect(shadow(el).querySelector('.row-drag-handle')).toBeNull()
    el.setAttribute('row-draggable', '')
    expect(shadow(el).querySelectorAll('tr.row td.row-drag-cell').length).toBe(6)
    expect(shadow(el).querySelectorAll('thead th.row-drag-cell').length).toBe(1)
    el.removeAttribute('row-draggable')
    expect(shadow(el).querySelector('.row-drag-handle')).toBeNull()
    expect(shadow(el).querySelector('thead th.row-drag-cell')).toBeNull()
  })

  it('oas-row-reorder 事件冒泡且穿透 Shadow DOM（composed）', () => {
    const el = mount({ 'row-draggable': '' })
    let seen = 0
    const onDoc = () => seen++
    document.addEventListener('oas-row-reorder', onDoc)
    try {
      shadow(el).querySelectorAll<HTMLElement>('.row-drag-handle')[0]!.dispatchEvent(dragEvent('dragstart'))
      const tr1 = rowTrs(el)[1]!
      tr1.dispatchEvent(dragEvent('dragover', { clientY: 10 }))
      tr1.dispatchEvent(dragEvent('drop'))
    } finally {
      document.removeEventListener('oas-row-reorder', onDoc)
    }
    expect(seen).toBe(1)
  })
})

// ==================== R8 行拖拽键盘重排模式（WCAG 2.5.7 / 2.1.1） ====================
//
// 与网格导航 Alt+↑/↓（上方 D15 用例）同契约的第二个键盘通道：焦点落在拖拽手柄上
// （非 grid 形态 roving 唯一 Tab 停靠点，↑/↓ 未进会话时在手柄间移焦）→ Enter/Space
// 进入重排模式 → ↑/↓ 逐次与相邻行交换（每次派发同契约 oas-row-reorder，宿主逐次回写）
// → Enter/Esc/Tab 结束。grid-navigation 下手柄收归 -1 不参与 roving（单停靠点不被
// 破坏），该形态走既有 Alt+↑/↓ 路径。
describe('OASTable 行拖拽键盘重排模式（R8：手柄聚焦 + Enter 进入 + ↑/↓ 移动）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.restoreAllMocks()
  })

  function handles(el: OASTable): HTMLElement[] {
    return [...shadow(el).querySelectorAll<HTMLElement>('.row-drag-handle')]
  }

  function handleOf(el: OASTable, key: string): HTMLElement {
    const h = handles(el).find((x) => x.closest('tr.row')?.getAttribute('data-key') === key)
    expect(h, `行 ${key} 的拖拽手柄应存在`).toBeInstanceOf(HTMLElement)
    return h!
  }

  /** 等待 rAF 驱动的焦点归还落地（重排提交 → 宿主同步回写 → 重渲染 → rAF 焦点迁移） */
  async function settleFrames(max = 12): Promise<void> {
    for (let i = 0; i < max; i++) await new Promise<void>((r) => requestAnimationFrame(() => r()))
  }

  /** 模拟宿主受控重排：监听 oas-row-reorder 并按契约 splice 回写 data（组件不改 data） */
  function bindHostReorder(
    el: OASTable,
    events: Array<{ from: number; to: number; row: Record<string, unknown> }>,
  ): void {
    el.addEventListener('oas-row-reorder', (e: Event) => {
      const d = (e as CustomEvent).detail
      events.push(d)
      const rows = JSON.parse(el.getAttribute('data')!) as Array<Record<string, unknown>>
      const moved = rows.splice(d.from, 1)[0]
      if (!moved) return
      rows.splice(d.to, 0, moved)
      el.setAttribute('data', JSON.stringify(rows))
    })
  }

  it('roving 单停靠点：非 grid 下仅锚点手柄 tabindex=0（初始首行，焦点跟随），grid 下全部 -1', () => {
    const el = mount({ 'row-draggable': '' })
    // 大表 Tab 成本 O(n)→O(1)：任意时刻只有一个手柄进 Tab 序（初始 = 首行）
    expect(handles(el).map((h) => h.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1', '-1'])
    // focusin 跟随：焦点落在任一手柄（Tab / ↑↓ 移焦 / 指针点击同通道）即成为唯一停靠点
    handles(el)[2]!.focus()
    expect(handles(el).map((h) => h.getAttribute('tabindex'))).toEqual(['-1', '-1', '0', '-1', '-1', '-1'])
    // grid-navigation 形态不参与 roving：手柄全部 -1（单停靠点归滚动容器）
    const grid = mount({ 'row-draggable': '', 'grid-navigation': '' })
    expect(
      handles(grid).every((h) => h.getAttribute('tabindex') === '-1'),
      'grid 形态手柄全部 -1',
    ).toBe(true)
  })

  it('roving ↑/↓：手柄间移焦（未进入模式不派发重排、不进模式），首末行夹取不环绕', () => {
    const el = mount({ 'row-draggable': '' })
    const events: unknown[] = []
    el.addEventListener('oas-row-reorder', (e: Event) => events.push((e as CustomEvent).detail))
    const hs = handles(el)
    hs[0]!.focus()
    pressActive(el, 'ArrowDown')
    expect(shadow(el).activeElement).toBe(hs[1])
    expect(hs[1]!.hasAttribute('data-kb-reorder'), '移焦不进入重排模式').toBe(false)
    expect(events, '移焦不派发重排').toEqual([])
    expect(handles(el).map((h) => h.getAttribute('tabindex'))).toEqual(['-1', '0', '-1', '-1', '-1', '-1'])
    // ↑ 回移
    pressActive(el, 'ArrowUp')
    expect(shadow(el).activeElement).toBe(hs[0])
    // 首行 ↑ 夹取不动（不环绕）
    pressActive(el, 'ArrowUp')
    expect(shadow(el).activeElement).toBe(hs[0])
    // 末行 ↓ 夹取不动
    hs[5]!.focus()
    pressActive(el, 'ArrowDown')
    expect(shadow(el).activeElement).toBe(hs[5])
    expect(events).toEqual([])
  })

  it('roving 停靠点上 Enter 契约不变：↑/↓ 移焦到目标行后 Enter 进入重排模式', () => {
    const el = mount({ 'row-draggable': '' })
    const hs = handles(el)
    hs[0]!.focus()
    pressActive(el, 'ArrowDown')
    pressActive(el, 'ArrowDown')
    expect(shadow(el).activeElement).toBe(hs[2])
    pressActive(el, 'Enter')
    expect(hs[2]!.hasAttribute('data-kb-reorder'), '任意停靠点上进模式契约不变').toBe(true)
  })

  it('Enter 进入重排模式（data-kb-reorder 标记 + aria-label 切换为模式指引），再按 Enter 结束', () => {
    const el = mount({ 'row-draggable': '' })
    const h = handleOf(el, '张三')
    h.focus()
    expect(shadow(el).activeElement).toBe(h)
    const baseLabel = h.getAttribute('aria-label') ?? ''
    pressActive(el, 'Enter')
    expect(h.hasAttribute('data-kb-reorder'), '进入模式有标记').toBe(true)
    expect(h.getAttribute('aria-label'), 'aria-label 同步为模式指引').not.toBe(baseLabel)
    pressActive(el, 'Enter')
    expect(h.hasAttribute('data-kb-reorder'), '再次 Enter 结束模式').toBe(false)
    expect(h.getAttribute('aria-label')).toBe(baseLabel)
  })

  it('模式内 ↓/↑ 逐次移动（同契约 oas-row-reorder）+ 焦点归还被移动行的手柄', async () => {
    const el = mount({ 'row-draggable': '' })
    const events: Array<{ from: number; to: number; row: Record<string, unknown> }> = []
    bindHostReorder(el, events)
    handleOf(el, '张三').focus()
    pressActive(el, 'Enter')
    pressActive(el, 'ArrowDown')
    expect(events).toEqual([{ from: 0, to: 1, row: expect.objectContaining({ name: '张三' }) }])
    // 宿主回写触发重渲染（旧手柄随节点销毁）：rAF 焦点迁移把会话迁到被移动行的新手柄
    await settleFrames()
    const moved = handleOf(el, '张三')
    expect(shadow(el).activeElement, '焦点归还到被移动行的新手柄').toBe(moved)
    expect(moved.hasAttribute('data-kb-reorder'), '会话标记跟随迁移').toBe(true)
    // 焦点已在新位置：继续 ↓（张三此时在 index 1）
    pressActive(el, 'ArrowDown')
    expect(events[1]).toEqual({ from: 1, to: 2, row: expect.objectContaining({ name: '张三' }) })
    await settleFrames()
    // Esc 结束（已执行的移动不回退——每次移动即时提交，与 Alt+↑/↓ 同语义）
    pressActive(el, 'Escape')
    const fresh = handleOf(el, '张三')
    expect(fresh.hasAttribute('data-kb-reorder')).toBe(false)
    expect(events.length).toBe(2)
    expect(JSON.parse(el.getAttribute('data')!)[2]).toEqual({ name: '张三', age: 30, city: '北京' })
  })

  it('模式外方向键不移动、Esc 无副作用；非会话行的方向键不触发重排；越界不派发', () => {
    const el = mount({ 'row-draggable': '' })
    const events: Array<unknown> = []
    el.addEventListener('oas-row-reorder', (e) => events.push((e as CustomEvent).detail))
    const h = handleOf(el, '李四')
    h.focus()
    // 模式外：方向键不触发重排
    pressActive(el, 'ArrowDown')
    expect(events.length).toBe(0)
    // 模式外 Esc：无标记副作用
    pressActive(el, 'Escape')
    expect(h.hasAttribute('data-kb-reorder')).toBe(false)
    // 进入模式后越界：首行 ↑ 不派发
    const first = handleOf(el, '张三')
    first.focus()
    pressActive(el, 'Enter')
    pressActive(el, 'ArrowUp')
    expect(events.length).toBe(0)
    // 焦点移到另一行手柄：非会话行的方向键不触发该行的重排（会话锚定在被标记行）
    const last = handleOf(el, '周八')
    last.focus()
    pressActive(el, 'ArrowDown')
    expect(events.length).toBe(0)
    expect(last.hasAttribute('data-kb-reorder')).toBe(false)
  })

  it('grid-navigation 形态：手柄 Enter 模式不与网格漫游冲突（手柄聚焦时网格键让位）', () => {
    const el = mount({ 'row-draggable': '', 'grid-navigation': '' })
    const h = handleOf(el, '张三')
    h.focus()
    pressActive(el, 'Enter')
    expect(h.hasAttribute('data-kb-reorder')).toBe(true)
    pressActive(el, 'Escape')
    expect(h.hasAttribute('data-kb-reorder')).toBe(false)
    // 焦点回到网格容器（Tab 语义入口）后方向键漫游照常（手柄会话未劫持漫游键）
    const wrap = shadow(el).querySelector<HTMLElement>('.table-scroll')!
    wrap.focus()
    pressActive(el, 'ArrowDown')
    // 非手柄焦点：Alt+↑/↓ 既有路径不受新模式影响（聚焦首行首格后 Alt+↓ 照常派发）
    cell(el, 1, 0).focus()
    const events: Array<unknown> = []
    el.addEventListener('oas-row-reorder', (e) => events.push((e as CustomEvent).detail))
    pressActive(el, 'ArrowDown', { altKey: true })
    expect(events.length).toBe(1)
  })

  it('focusout 兜底：指针/程序聚焦离场即收尾会话（模式标记不留驻），归还挂起路径不误伤', async () => {
    const el = mount({ 'row-draggable': '' })
    const h = handleOf(el, '张三')
    h.focus()
    pressActive(el, 'Enter')
    expect(h.hasAttribute('data-kb-reorder')).toBe(true)
    // 焦点离场（真实指针点击他处等效：焦点先移走，focusout 冒泡到 tbody）
    shadow(el).querySelector<HTMLElement>('.table-scroll')!.focus()
    h.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    await settleFrames()
    expect(h.hasAttribute('data-kb-reorder'), 'focusout 离场即收尾（下一帧焦点仍不在手柄内）').toBe(false)
    // 归还挂起期间（rAF 在途）的 focusout 不得误伤归还：进模式 → ↓ 移动触发宿主回写重渲染。
    // ⚠️ Chromium 移除焦点元素会同步派发 focusout（happy-dom 不会——显式模拟），且同步回写
    // 时归还 rAF 尚未挂起：必须靠 kbReorderRefocusPending 前置标记让兜底让路（缺标记时
    // 判定帧先跑会误清会话 → 连按一次即死，真浏览器 Critical 缺陷的回归锚点）
    const events: Array<{ from: number; to: number; row: Record<string, unknown> }> = []
    const tbody = shadow(el).querySelector('tbody')!
    el.addEventListener('oas-row-reorder', (e) => {
      const det = (e as CustomEvent<{ from: number; to: number }>).detail
      events.push(det as never)
      const rows = JSON.parse(el.getAttribute('data')!) as Array<Record<string, unknown>>
      const moved = rows.splice(det.from, 1)[0]
      if (moved) {
        rows.splice(det.to, 0, moved)
        el.setAttribute('data', JSON.stringify(rows))
      }
      // Chromium 行为模拟：焦点手柄随重渲染被移除时同步派发 blur/focusout（bubbles 到 tbody）
      tbody.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    })
    const h2 = handleOf(el, '张三')
    h2.focus()
    pressActive(el, 'Enter')
    pressActive(el, 'ArrowDown')
    await settleFrames()
    pressActive(el, 'ArrowDown')
    await settleFrames()
    expect(events.length, '同步回写 + focusout 模拟下连按 ↓ 两次都派发（会话不中途死亡）').toBe(2)
    const fresh = handleOf(el, '张三')
    expect(fresh.hasAttribute('data-kb-reorder'), '重渲染销毁旧手柄的 focusout 不打断归还').toBe(true)
    expect(shadow(el).activeElement).toBe(fresh)
  })

  it('归还放弃即收尾会话：目标行被删后模式标记与会话残值不常驻（防静默重排）', async () => {
    const el = mount({ 'row-draggable': '' })
    const h = handleOf(el, '张三')
    h.focus()
    pressActive(el, 'Enter')
    expect(h.hasAttribute('data-kb-reorder')).toBe(true)
    // 宿主直接删行回写（重排提交被宿主丢弃、目标行消失）——归还找不到目标行，
    // rAF 重试耗尽后必须清会话（残留会让后续 ↑/↓ 在无可见模式下静默重排）
    const rows = JSON.parse(el.getAttribute('data')!) as Array<Record<string, unknown>>
    rows.shift()
    el.setAttribute('data', JSON.stringify(rows))
    await settleFrames(14)
    expect(shadow(el).querySelector('.row-drag-handle[data-kb-reorder]'), '归还放弃后会话标记全部清除').toBeNull()
  })
})

// ==================== 列设置：宿主 columns 含引号/反斜杠 key（守卫补交付） ====================
//
// b9f33b6b 已把列头定位全部改为 data-key 属性比对（thByKey，querySelectorAll+find 仓库
// 惯例）；本组用例补交付其声称的「守卫断言防回潮」——旧实现把 key 拼进 CSS 属性选择器
// （`th[data-key="${key}"]`），key 含 `"` / `\` 时抛 SyntaxError。属性比对路径必须无抛错
// 且落点/写回正确；拖拽与列宽 pointer 两条路径都锁。
describe('OASTable 列设置：特殊字符 key 走属性比对（不抛选择器异常）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('thead 列拖拽（dragstart/dragover/drop）不抛错：drop 标记与重排派发按属性比对落位', () => {
    const key = 'a"b\\c' // 字面值 a"b\c：旧拼接选择器的崩溃输入
    const el = mount({
      columns: JSON.stringify([
        { key, title: '怪名' },
        { key: 'plain', title: '普通' },
      ]),
      data: JSON.stringify([{ id: 1, [key]: '怪', plain: '普' }]),
      'row-key': 'id',
    })
    const thOf = (k: string): HTMLElement =>
      [...shadow(el).querySelectorAll<HTMLElement>('thead th[data-key]')].find(
        (th) => th.getAttribute('data-key') === k,
      )!
    const weird = thOf(key)
    const plain = thOf('plain')
    expect(weird).toBeInstanceOf(HTMLTableCellElement)
    // 拖「普通」列到「怪名」列上半区（happy-dom 矩形全 0 → 负 clientX = 插前）
    expect(() => plain.dispatchEvent(dragEvent('dragstart'))).not.toThrow()
    expect(plain.classList.contains('drag-source')).toBe(true)
    expect(() => weird.dispatchEvent(dragEvent('dragover', { clientX: -10 }))).not.toThrow()
    expect(weird.classList.contains('drop-before')).toBe(true)
    // dragend 清全部标记（在 drop 前验证，节点尚在文档中）
    shadow(el).querySelector('thead')!.dispatchEvent(dragEvent('dragend'))
    expect(weird.classList.contains('drop-before')).toBe(false)
    expect(plain.classList.contains('drag-source')).toBe(false)
    // drop：写回派发 oas-column-order，怪名 key 原样参与重排（选择器不崩、值不损）
    let detail: { keys: string[] } | null = null
    el.addEventListener('oas-column-order', (e: Event) => (detail = (e as CustomEvent).detail))
    expect(() => plain.dispatchEvent(dragEvent('dragstart'))).not.toThrow()
    expect(() => weird.dispatchEvent(dragEvent('dragover', { clientX: -10 }))).not.toThrow()
    expect(() => weird.dispatchEvent(dragEvent('drop'))).not.toThrow()
    expect(detail!.keys, '重排结果含原样怪名 key').toEqual(['plain', key])
  })

  it('列宽 pointer 拖拽路径不抛错：写回 oas-column-resize 原样携带怪名 key', () => {
    const key = 'x"y\\z' // 字面值 x"y\z
    const el = mount({
      columns: JSON.stringify([{ key, title: '怪名' }]),
      data: JSON.stringify([{ id: 1, [key]: 1 }]),
      'row-key': 'id',
    })
    const th = [...shadow(el).querySelectorAll<HTMLElement>('thead th[data-key]')][0]!
    const details: Array<{ key: string; width: number }> = []
    el.addEventListener('oas-column-resize', (e: Event) => details.push((e as CustomEvent).detail))
    // happy-dom 矩形全 0：热区命中条件 clientX ∈ [right-8, right] = [-8, 0]
    const pe = (type: string, clientX: number): PointerEvent =>
      new PointerEvent(type, { bubbles: true, composed: true, pointerId: 1, clientX })
    expect(() => th.dispatchEvent(pe('pointerdown', 0))).not.toThrow()
    expect(() => th.dispatchEvent(pe('pointermove', 8))).not.toThrow()
    // move 写宽走 thByKey（min 40px）；happy-dom 无排版测量，起始宽度 0 → 夹到 40
    expect(th.style.width, 'pointermove 经属性比对命中怪名列并写宽').toBe('40px')
    expect(() => th.dispatchEvent(pe('pointerup', 8))).not.toThrow()
    expect(details, 'oas-column-resize 原样携带含引号/反斜杠的 key').toEqual([{ key, width: 40 }])
    expect(el.hasAttribute('data-col-resizing'), '结束后 resizing 标记清除').toBe(false)
  })
})
