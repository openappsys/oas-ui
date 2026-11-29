import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'
// 编辑能力：受控提交/校验路径需要注册（默认入口不含）
import './edit/index.js'

/**
 * table 高风险边角回归（边界加固批）。
 *
 * 每个用例头部注明「守护的行为」——都是组件渲染/交互管线里容易在重构中回退的边界，
 * 且不依赖真实布局（happy-dom 可判定）。真实浏览器几何相关用例在 qa-regression/。
 */

const wait = (ms = 40): Promise<void> => new Promise((r) => setTimeout(r, ms))

function mount(attrsMap: Record<string, string>, columns: unknown, data: unknown): OASTable {
  const el = new OASTable()
  el.setAttribute('columns', JSON.stringify(columns))
  el.setAttribute('data', JSON.stringify(data))
  for (const [key, value] of Object.entries(attrsMap)) el.setAttribute(key, value)
  document.body.appendChild(el)
  return el
}

const rowsOf = (el: OASTable): HTMLTableRowElement[] =>
  [...el.shadowRoot!.querySelectorAll('tbody tr.row')] as HTMLTableRowElement[]

const indicesOf = (el: OASTable): Array<string | null> => rowsOf(el).map((tr) => tr.getAttribute('data-row-index'))

/** 虚拟视口：height 200 / row-height 40 → 5 行；buffer 4（computeVirtualWindow 缺省） */
const viewportAttrs = (): Record<string, string> => ({ height: '200', 'row-height': '40', 'row-key': 'id' })

/** 手动推进 rAF（render-chunk 分批需要确定性帧序，与 oas-table-render-chunk.test.ts 同款桩） */
let rafHandles: Map<number, () => void>
let rafSeq = 0
function stubRaf(): void {
  rafHandles = new Map()
  vi.stubGlobal('requestAnimationFrame', (cb: () => void): number => {
    const id = ++rafSeq
    rafHandles.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number): void => {
    rafHandles.delete(id)
  })
}
function flushFrames(n: number): void {
  for (let frame = 0; frame < n; frame++) {
    const pending = [...rafHandles.values()]
    rafHandles.clear()
    for (const cb of pending) cb()
  }
}
function flushAllFrames(max = 200): void {
  for (let frame = 0; frame < max && rafHandles.size > 0; frame++) flushFrames(1)
}

describe('table 高风险边角回归', () => {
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

  it('虚拟滚动：深滚动位下过滤到少量行 → 仍渲染过滤后的行与连续行号（不空白）', async () => {
    // 守护的行为：过滤使可达高度骤减时，虚拟窗口不得按旧滚动位算出空窗口——必须渲染新展示集的行
    const data = Array.from({ length: 200 }, (_, i) => ({ id: i, flag: i < 5 ? 'x' : 'y' }))
    const el = mount(
      viewportAttrs(),
      [
        { key: 'id', title: 'ID' },
        { key: 'flag', title: 'F' },
      ],
      data,
    )
    await wait()
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
    wrap.scrollTop = 800 // 深处（20 行）滚动位
    wrap.dispatchEvent(new Event('scroll'))
    await wait()

    el.setAttribute('filter-values', JSON.stringify({ flag: 'x' }))
    await wait()

    const rendered = rowsOf(el)
    expect(rendered.length, '过滤后 5 行全部渲染（不空白）').toBe(5)
    expect(indicesOf(el), '行号按过滤后展示集从 0 连续').toEqual(['0', '1', '2', '3', '4'])
    expect(rendered[0]!.textContent).toContain('x')
  })

  it('虚拟滚动：深滚动位下排序 → 窗口按新序渲染且行号与行值对应（不空白不错位）', async () => {
    // 守护的行为：排序改变展示序后窗口必须按新序重算，且 data-row-index 与行内容同源（不错位到旧序）
    const data = Array.from({ length: 200 }, (_, i) => ({ id: i, age: i }))
    const el = mount(
      viewportAttrs(),
      [
        { key: 'id', title: 'ID' },
        { key: 'age', title: 'A', sortable: true },
      ],
      data,
    )
    await wait()
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
    wrap.scrollTop = 800
    wrap.dispatchEvent(new Event('scroll'))
    await wait()

    el.setAttribute('sort-key', 'age')
    el.setAttribute('sort-order', 'desc')
    await wait()

    const rendered = rowsOf(el)
    expect(rendered.length, '排序后窗口按容量渲染满窗（不空白）').toBe(13)
    // 降序第 d 行 age = 199 - d：逐行校验行号与内容同源（不依赖窗口起止，抗 buffer 变动）
    for (const tr of rendered) {
      const displayIndex = Number(tr.getAttribute('data-row-index'))
      const age = Number(tr.querySelector<HTMLElement>('td[data-col="age"]')!.textContent)
      expect(age, `行号 ${displayIndex} 的 age 应为 ${199 - displayIndex}`).toBe(199 - displayIndex)
    }
  })

  it('虚拟滚动：深滚动位下数据骤减 → 只渲染余下的行、行号从 0 连续（不残留旧窗口）', async () => {
    // 守护的行为：可达高度骤减时旧滚动位失效，渲染窗口必须收敛到新展示集（不渲染越界/陈旧行）
    const el = mount(
      viewportAttrs(),
      [{ key: 'id', title: 'ID' }],
      Array.from({ length: 200 }, (_, i) => ({ id: i })),
    )
    await wait()
    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
    wrap.scrollTop = 800
    wrap.dispatchEvent(new Event('scroll'))
    await wait()

    el.setAttribute('data', JSON.stringify([{ id: 0 }, { id: 1 }, { id: 2 }]))
    await wait()

    expect(rowsOf(el).length, '只剩 3 行').toBe(3)
    expect(indicesOf(el)).toEqual(['0', '1', '2'])
  })

  it('列虚拟：编辑中横向滚动触发列窗口重渲染 → 编辑静默取消（无 oas-edit-cancel、不写回）', async () => {
    // 守护的行为：横向滚动换列窗口会整表重建行；进行中的编辑必须被静默清理（不留孤儿编辑器、不误提交）
    const columns = Array.from({ length: 20 }, (_, i) => ({
      key: `c${i}`,
      title: `C${i}`,
      width: '100px',
      editable: true,
    }))
    const data = [Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`c${i}`, `r0-${i}`]))]
    const el = mount({ 'column-virtual': '', editable: '' }, columns, data)
    await wait()
    const cancels: unknown[] = []
    el.addEventListener('oas-edit-cancel', (e) => cancels.push(e))

    const td = el.shadowRoot!.querySelector<HTMLElement>('tbody tr.row td[data-col="c0"]')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(td.querySelectorAll('input.cell-editor').length).toBe(1)

    const wrap = el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
    wrap.scrollLeft = 1200
    wrap.dispatchEvent(new Event('scroll'))
    await wait()

    expect(el.shadowRoot!.querySelectorAll('input.cell-editor').length, '编辑器随重渲染移除').toBe(0)
    expect(el.shadowRoot!.querySelector('[data-editing="true"]'), '编辑标记清理').toBeNull()
    expect(cancels.length, '静默取消不派发 oas-edit-cancel').toBe(0)
    expect(JSON.parse(el.getAttribute('data')!)[0].c0, '未提交任何值').toBe('r0-0')
  })

  it('render-chunk：分批期间进入编辑 → 帧推进不打断编辑，提交写回正确行', async () => {
    // 守护的行为：分批末帧的语义落位（grid/aria/sticky）不得清掉进行中的编辑；提交必须落到原行
    stubRaf()
    const el = new OASTable()
    el.setAttribute('render-chunk', '100')
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify(Array.from({ length: 400 }, (_, i) => ({ name: `u${i}`, age: i }))))
    el.columns = [
      { key: 'name', title: 'N' },
      { key: 'age', title: 'A', editable: true },
    ]
    document.body.appendChild(el)

    expect(rowsOf(el).length, '首帧 chunk 行').toBe(100)
    const td = el.shadowRoot!.querySelector<HTMLElement>('tbody tr.row td[data-col="age"]')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(td.querySelectorAll('input.cell-editor').length, '首帧行可进编辑').toBe(1)

    flushFrames(1)
    expect(rowsOf(el).length, '下一帧追加一批').toBe(200)
    expect(td.querySelectorAll('input.cell-editor').length, '帧推进不打断编辑').toBe(1)

    const edits: Array<Record<string, unknown>> = []
    el.addEventListener('oas-edit', (e) => edits.push((e as CustomEvent).detail as Record<string, unknown>))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '999'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(td.querySelectorAll('input.cell-editor').length, '提交退出编辑').toBe(0)

    flushAllFrames()
    expect(rowsOf(el).length, '分批完成').toBe(400)
    expect(edits.length).toBe(1)
    expect(edits[0]!.rowIndex, '写回第 0 行').toBe(0)
    const parsed = JSON.parse(el.getAttribute('data')!)
    expect(parsed[0].age).toBe(999)
    expect(parsed[1].age, '其余行未被波及').toBe(1)
  })

  it('windowed 占位行：点击/双击 spacer 不派发展开与单元格事件', async () => {
    // 守护的行为：占位行（未装载切片）没有任何行数据，交互不得当作数据行派发事件
    const el = mount(
      { windowed: '', total: '1000', 'window-start': '0', height: '200', 'row-height': '40' },
      [
        { key: 'id', title: 'ID' },
        { key: 'name', title: 'N' },
      ],
      [{ id: 0, name: 'a' }],
    )
    await wait()
    const fired: string[] = []
    for (const type of ['oas-cell-click', 'oas-row-dblclick', 'oas-row-click', 'oas-check']) {
      el.addEventListener(type, () => fired.push(type))
    }
    const spacer = el.shadowRoot!.querySelector<HTMLElement>('tbody tr.spacer td')!
    expect(spacer, 'windowed 渲染包含 spacer').not.toBe(null)
    spacer.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    spacer.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(fired).toEqual([])
  })

  it('树形 + 虚拟：展开父行把子行带进窗口，折叠回收（窗口行数有界）', async () => {
    // 守护的行为：树形拍平序在虚拟窗口内生效——展开/折叠改变展示集但渲染行数仍受窗口约束
    const data = Array.from({ length: 5 }, (_, p) => ({
      id: `p${p}`,
      name: `P${p}`,
      children: Array.from({ length: 10 }, (_, c) => ({ id: `p${p}c${c}`, name: `C${p}-${c}` })),
    }))
    const el = mount({ ...viewportAttrs(), 'row-key': 'id' }, [{ key: 'name', title: 'N' }], data)
    await wait()

    expect(rowsOf(el).length, '默认折叠：5 个父行都在窗口内').toBe(5)

    el.setAttribute('expanded', 'p0')
    await wait()
    const expanded = rowsOf(el)
    expect(expanded.length, '展开后窗口被填满（不超过窗口容量）').toBeGreaterThan(5)
    expect(expanded.length, '仍受虚拟窗口约束').toBeLessThan(15 + 5)
    expect(expanded.map((tr) => tr.textContent).join('|'), '子行进入窗口').toContain('C0-0')

    el.removeAttribute('expanded')
    await wait()
    expect(rowsOf(el).length, '折叠后回到父行').toBe(5)
  })

  it('分组 + 虚拟：组头进入窗口且不占数据行号，数据行号连续', async () => {
    // 守护的行为：分组视图在虚拟窗口下组头与数据行同窗口渲染；data-row-index 只对数据行编号
    const data = Array.from({ length: 40 }, (_, i) => ({ id: i, g: `G${i % 3}`, v: i }))
    const el = mount(
      { ...viewportAttrs(), 'group-by': 'g' },
      [
        { key: 'g', title: 'G' },
        { key: 'v', title: 'V' },
      ],
      data,
    )
    await wait()

    const groupRows = [...el.shadowRoot!.querySelectorAll('tbody tr[part="group-row"]')] as HTMLElement[]
    expect(groupRows.length, '窗口内至少一个组头进窗').toBeGreaterThanOrEqual(1)
    for (const tr of groupRows) expect(tr.hasAttribute('data-row-index'), '组头不占数据行号').toBe(false)

    const indices = indicesOf(el)
    expect(indices.length, '窗口内数据行非空（组头不占号）').toBeGreaterThanOrEqual(2)
    expect(indices, '数据行号从 0 连续递增').toEqual(Array.from({ length: indices.length }, (_, i) => String(i)))
  })

  it('编辑校验：validate 抛错时不得静默提交（保持编辑态、不派发 oas-edit、数据不变）', async () => {
    // 守护的行为：宿主 validate 抛错绝不等于「校验通过」——无论异常是否向调用方传播，都不得写回数据
    const el = new OASTable()
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: 'a' }]))
    el.columns = [
      {
        key: 'name',
        title: 'N',
        editable: true,
        validate: () => {
          throw new Error('host validator exploded')
        },
      },
    ]
    document.body.appendChild(el)
    await wait()
    const edits: unknown[] = []
    el.addEventListener('oas-edit', (e) => edits.push(e))
    const td = el.shadowRoot!.querySelector<HTMLElement>('tbody tr.row td[data-col="name"]')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'b'
    try {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    } catch {
      // 宿主回调异常原样传播属既有口径（与 rowClass / spanMethod 同通道）；本用例只守数据完整性
    }
    await wait()

    expect(JSON.parse(el.getAttribute('data')!)[0].name, '数据未被写回').toBe('a')
    expect(edits.length, '未派发 oas-edit').toBe(0)
  })

  it('windowed 占位行：网格导航末行越界 → 请求相邻绝对行，焦点不落进 spacer', async () => {
    // 守护的行为：占位行不是导航矩阵的一部分——末行 ↓ 不移动焦点，而是按 windowed 协议向宿主请求
    // 相邻绝对行（把 spacer 当可移动目标会让「滚到未装载区」这一步彻底丢失）
    const el = mount(
      {
        windowed: '',
        total: '1000',
        'window-start': '0',
        height: '200',
        'row-height': '40',
        'grid-navigation': '',
      },
      [
        { key: 'id', title: 'ID' },
        { key: 'name', title: 'N' },
      ],
      Array.from({ length: 5 }, (_, i) => ({ id: i, name: `r${i}` })),
    )
    await wait()
    const requests: Array<{ start: number; end: number }> = []
    el.addEventListener('oas-window-request', (e) =>
      requests.push((e as CustomEvent<{ start: number; end: number }>).detail),
    )
    const dataRows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr.row')]
    const firstCell = dataRows[0]!.querySelector<HTMLElement>('td[data-col="id"]')!
    const lastCell = dataRows[dataRows.length - 1]!.querySelector<HTMLElement>('td[data-col="id"]')!
    const press = (key: string): void => {
      ;(el.shadowRoot!.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }

    lastCell.focus()
    requests.length = 0
    press('ArrowDown')
    expect(el.shadowRoot!.activeElement, '焦点不移动（不落 spacer）').toBe(lastCell)
    expect(requests.length, '越界 ↓ 向宿主要相邻绝对行').toBe(1)
    expect(requests[0]!.start).toBeLessThanOrEqual(5)
    expect(requests[0]!.end).toBeGreaterThan(5)

    firstCell.focus()
    requests.length = 0
    press('ArrowUp')
    expect(el.shadowRoot!.activeElement, '首行 ↑ 不移动').toBe(firstCell)
  })

  it('单元格上下文菜单 × infinite 淘汰：rowIndex 与 data-row-index / ARIA 同坐标', async () => {
    // 守护的行为：缓冲淘汰只缩内存不重编号——上下文菜单的行号必须仍是累计装载坐标
    const el = new OASTable()
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: 'N' }]))
    el.setAttribute('infinite', '')
    el.setAttribute('total', '100')
    el.setAttribute('height', '200')
    el.setAttribute('row-height', '40')
    el.setAttribute('max-loaded-rows', '4')
    el.setAttribute('row-key', 'name')
    document.body.appendChild(el)
    el.appendRows([{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }])
    el.appendRows([{ name: 'e' }, { name: 'f' }, { name: 'g' }, { name: 'h' }])
    await wait()

    const contexts: Array<Record<string, unknown>> = []
    el.addEventListener('oas-cell-context', (e) => contexts.push((e as CustomEvent).detail as Record<string, unknown>))
    const cells = [...el.shadowRoot!.querySelectorAll('tbody tr.row td[data-col="name"]')] as HTMLElement[]
    const target = cells[cells.length - 1]!
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, button: 2 }))
    const tr = target.closest('tr')!

    expect(contexts.length).toBe(1)
    expect(String(contexts[0]!.rowIndex), 'rowIndex 与 data-row-index 同坐标').toBe(tr.getAttribute('data-row-index'))
    expect(Number(tr.getAttribute('aria-rowindex')), 'aria-rowindex = 累计行号 + 1').toBe(
      Number(tr.getAttribute('data-row-index')) + 1,
    )
    expect(contexts[0]!.rowKey).toBe(target.textContent)
  })
})
