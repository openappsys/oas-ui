import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'
import type { TableCellContextDetail } from './index.js'

/**
 * `oas-cell-context` 协议回归（组合制：table 只派发，菜单由宿主用 oas-contextmenu + oas-menu 组合）。
 *
 * 覆盖：鼠标右键 payload 全字段与委托冒泡、原生菜单不被 preventDefault、表头/组行不派发、
 * 键盘 Shift+F10 与 ContextMenu 键（pointer = null、anchor = 焦点单元格）、宿主 preventDefault
 * 时抑制按键默认行为、windowed 占位行（row = null + placeholder）、windowed/infinite 行数据来源、
 * 断开重连后不重复派发（bind 幂等）。
 */

const COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名', sortable: true },
  { key: 'age', title: '年龄' },
])
const DATA = JSON.stringify([
  { name: '张三', age: 30 },
  { name: '李四', age: 25 },
  { name: '王五', age: 35 },
])

function mount(attrs: Record<string, string> = {}): OASTable {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.columns) el.setAttribute('columns', COLUMNS)
  if (!attrs.data) el.setAttribute('data', DATA)
  if (!attrs['row-key']) el.setAttribute('row-key', 'name')
  document.body.appendChild(el)
  return el
}

function cellAt(el: OASTable, rowIndex: number, col: string): HTMLTableCellElement {
  const rows = [...el.shadowRoot!.querySelectorAll('tbody tr.row')] as HTMLTableRowElement[]
  const tr = rows[rowIndex]!
  return tr.querySelector<HTMLTableCellElement>(`td[data-col="${col}"]`)!
}

function capture(el: OASTable): TableCellContextDetail[] {
  const out: TableCellContextDetail[] = []
  el.addEventListener('oas-cell-context', (event) => out.push((event as CustomEvent<TableCellContextDetail>).detail))
  return out
}

function rightClick(target: EventTarget, x = 12, y = 34): MouseEvent {
  const event = new MouseEvent('contextmenu', {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 2,
  })
  target.dispatchEvent(event)
  return event
}

describe('table oas-cell-context（单元格上下文菜单协议）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    vi.restoreAllMocks()
  })

  it('鼠标右键：payload 全字段 + bubbles/composed，且不 preventDefault 原生菜单', () => {
    const el = mount()
    const events: Event[] = []
    el.addEventListener('oas-cell-context', (event) => events.push(event))
    const detail = capture(el)
    const cell = cellAt(el, 1, 'name')
    const native = rightClick(cell, 12.5, 34.5)

    expect(events.length).toBe(1)
    expect(events[0]!.bubbles, 'bubbles').toBe(true)
    expect(events[0]!.composed, 'composed').toBe(true)
    const payload = detail[0]!
    expect(payload.rowKey).toBe('李四')
    expect(payload.rowIndex).toBe(1)
    expect(payload.columnId).toBe('name')
    expect(payload.columnIndex).toBe(0)
    expect(payload.cell).toBe(cell)
    expect(payload.row).toEqual({ name: '李四', age: 25 })
    expect(payload.pointer).toEqual({ x: 12.5, y: 34.5 })
    expect(payload.placeholder).toBe(false)
    expect(typeof payload.anchor.x).toBe('number')
    expect(typeof payload.anchor.width).toBe('number')
    // 组合制边界：table 不拦截原生右键菜单
    expect(native.defaultPrevented, 'table 不 preventDefault 鼠标右键').toBe(false)
  })

  it('委托：右键命中单元格内的子元素仍派发同一格', () => {
    const el = mount({ columns: JSON.stringify([{ key: 'name', title: '姓名', render: () => 'RICH' }]) })
    const detail = capture(el)
    const cell = cellAt(el, 0, 'name')
    // render 返回文本节点；再包一层元素验证 composedPath 命中
    const inner = document.createElement('span')
    inner.textContent = 'inner'
    cell.appendChild(inner)
    rightClick(inner)
    expect(detail.length).toBe(1)
    expect(detail[0]!.cell).toBe(cell)
    expect(detail[0]!.rowKey).toBe('张三')
  })

  it('表头 / 组行 / 展开行不派发（不属于单元格上下文）', () => {
    const el = mount({ 'group-by': 'age' })
    const detail = capture(el)
    const th = el.shadowRoot!.querySelector('thead th') as HTMLElement
    rightClick(th)
    expect(detail.length, '表头不派发').toBe(0)
  })

  it('键盘 Shift+F10：pointer = null，anchor 为焦点单元格', () => {
    const el = mount({ 'grid-navigation': '' })
    const detail = capture(el)
    const cell = cellAt(el, 0, 'age')
    cell.focus()
    // cancelable：宿主未接管 → 不拦截按键默认行为的负向口径（不可取消事件 preventDefault 无效，断言会恒真）
    const keydown = new KeyboardEvent('keydown', {
      key: 'F10',
      shiftKey: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    })
    cell.dispatchEvent(keydown)

    expect(detail.length).toBe(1)
    expect(detail[0]!.pointer, '键盘触发无指针').toBeNull()
    expect(detail[0]!.cell).toBe(cell)
    expect(detail[0]!.columnId).toBe('age')
    expect(detail[0]!.columnIndex).toBe(1)
    expect(detail[0]!.rowKey).toBe('张三')
    // 宿主未接管 → 不拦截按键默认行为
    expect(keydown.defaultPrevented).toBe(false)
  })

  it('键盘 ContextMenu 键：等价触发；宿主 preventDefault 时抑制按键默认（避免双菜单）', () => {
    const el = mount({ 'grid-navigation': '' })
    const detail: TableCellContextDetail[] = []
    el.addEventListener('oas-cell-context', (event) => {
      const custom = event as CustomEvent<TableCellContextDetail>
      detail.push(custom.detail)
      custom.preventDefault()
    })
    const cell = cellAt(el, 2, 'name')
    cell.focus()
    const keydown = new KeyboardEvent('keydown', {
      key: 'ContextMenu',
      bubbles: true,
      composed: true,
      cancelable: true,
    })
    cell.dispatchEvent(keydown)

    expect(detail.length).toBe(1)
    expect(detail[0]!.rowKey).toBe('王五')
    expect(keydown.defaultPrevented, '宿主接管 → 表格抑制原生菜单').toBe(true)
  })

  it('键盘：焦点不在单元格（未开 grid-navigation / 焦点在容器）时不派发', () => {
    const el = mount()
    const detail = capture(el)
    const wrap = el.shadowRoot!.querySelector('.table-scroll') as HTMLElement
    wrap.focus()
    wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true }))
    expect(detail.length).toBe(0)
  })

  it('键盘合成的 contextmenu（button=0）不重复派发', () => {
    const el = mount({ 'grid-navigation': '' })
    const detail = capture(el)
    const cell = cellAt(el, 0, 'name')
    cell.focus()
    cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true }))
    // 真实浏览器在 Shift+F10 后还会派发一个合成的原生 contextmenu（button=0）：按键路径已派发，不得重复
    cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, button: 0 }))
    expect(detail.length).toBe(1)
  })

  it('键盘：焦点停在容器但 gridPos 有记录时按上一活动格派发', () => {
    const el = mount({ 'grid-navigation': '' })
    const detail = capture(el)
    const cell = cellAt(el, 0, 'name')
    cell.focus()
    // 让 gridPos 落到该格：方向键移动一次（右移）后焦点回到容器
    cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }))
    const wrap = el.shadowRoot!.querySelector('.table-scroll') as HTMLElement
    wrap.focus()
    wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, composed: true }))
    expect(detail.length).toBe(1)
    expect(detail[0]!.columnId).toBe('age')
  })

  it('windowed 占位行：placeholder = true、row = null、行列字段为 null', () => {
    const el = mount({
      windowed: '',
      total: '1000',
      'row-height': '36',
      height: '320',
      data: JSON.stringify([{ name: '甲', age: 1 }]),
    })
    const detail = capture(el)
    const spacer = el.shadowRoot!.querySelector('tbody tr.spacer td') as HTMLTableCellElement
    expect(spacer, 'windowed 渲染包含 spacer 占位行').not.toBe(null)
    expect(spacer?.tagName, '占位行是单元格').toBe('TD')
    const native = rightClick(spacer)
    expect(detail.length).toBe(1)
    expect(detail[0]!.placeholder).toBe(true)
    expect(detail[0]!.row).toBeNull()
    expect(detail[0]!.rowKey).toBeNull()
    expect(detail[0]!.rowIndex).toBeNull()
    expect(detail[0]!.columnId).toBeNull()
    expect(detail[0]!.columnIndex).toBeNull()
    expect(detail[0]!.cell).toBe(spacer)
    expect(native.defaultPrevented).toBe(false)
  })

  it('windowed 数据行：row 取自已装载切片、rowIndex 为绝对行号', () => {
    const el = mount({
      windowed: '',
      total: '1000',
      'window-start': '0',
      'row-height': '36',
      height: '320',
      data: JSON.stringify([{ name: '切片行', age: 7 }]),
    })
    const detail = capture(el)
    const cell = cellAt(el, 0, 'name')
    const tr = cell.closest('tr') as HTMLTableRowElement
    rightClick(cell)
    expect(detail.length).toBe(1)
    expect(detail[0]!.row).toEqual({ name: '切片行', age: 7 })
    // rowIndex 与 data-row-index / ARIA / oas-cell-click 同口径（window-start 偏移场景由 e2e 覆盖）
    expect(detail[0]!.rowIndex).toBe(Number(tr.getAttribute('data-row-index')))
    expect(detail[0]!.placeholder).toBe(false)
  })

  it('infinite 数据行：row 取自已装载缓冲', () => {
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    el.setAttribute('infinite', '')
    el.setAttribute('total', '100')
    el.setAttribute('height', '320')
    el.setAttribute('row-height', '36')
    document.body.appendChild(el)
    el.appendRows([
      { name: '无限一', age: 1 },
      { name: '无限二', age: 2 },
    ])
    const detail = capture(el)
    rightClick(cellAt(el, 1, 'age'))
    expect(detail.length).toBe(1)
    expect(detail[0]!.row).toEqual({ name: '无限二', age: 2 })
    expect(detail[0]!.columnId).toBe('age')
  })

  it('断开重连后 bind 幂等：右键只派发一次', () => {
    const el = mount()
    const detail = capture(el)
    document.body.removeChild(el)
    document.body.appendChild(el)
    rightClick(cellAt(el, 0, 'name'))
    expect(detail.length).toBe(1)
  })
})
