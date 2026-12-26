import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASTable } from './index.js'
import { applyColumnReorder } from './oas-table-column-settings.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
/** floating 引擎 spy：记录 computePosition 的 placement 与 viewport 实参（透传原始实现，行为不变） */
const floatingSpy = vi.hoisted(() => ({
  placements: [] as string[],
  viewports: [] as Array<{ width: number; height: number; offsetLeft?: number; offsetTop?: number }>,
}))
vi.mock('../../overlay/floating/index.js', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../overlay/floating/index.js')>()
  return {
    ...mod,
    computePosition: (...args: Parameters<typeof mod.computePosition>) => {
      floatingSpy.placements.push(args[2])
      floatingSpy.viewports.push(args[3])
      return mod.computePosition(...args)
    },
  }
})
// 行内编辑用例经主路径 index 已默认含编辑能力（v2.5.0 语义：主路径内置能力包）；
// 本文件仍显式 import 编辑能力包（幂等冗余，与族包/全量入口同注册路径）。
// 纯核 core 入口（不含编辑能力）的静默失效边界见 oas-table-edit-capability.test.ts。
import './edit/index.js'
// editComponent 组件编辑器用例：oas-input 作为 value 语义组件的库内代表（副作用注册）
import '../../form/input/index.js'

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
  el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function rows(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="row"]')] as HTMLElement[]
}

function headers(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="header"]')] as HTMLElement[]
}

describe('OASTable', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('渲染表头与数据行', () => {
    const el = mount()
    expect(headers(el).length).toBe(2)
    expect(headers(el)[0]!.textContent).toContain('姓名')
    expect(rows(el).length).toBe(3)
    expect(rows(el)[0]!.textContent).toContain('张三')
  })

  it('点击可排序列切换排序并派发 oas-sort-change', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-sort-change', (e: Event) => (detail = (e as CustomEvent).detail))
    headers(el)[0]!.click()
    expect(detail).toEqual({ key: 'name', order: 'asc' })
    const firstRow = rows(el)[0]!.textContent ?? ''
    // 确定性码点排序（不依赖宿主 locale 拼音）：张(0x5F20) < 李(0x674E) < 王(0x738B)
    expect(firstRow).toContain('张三')
  })

  it('empty 空态：无数据时显示占位', () => {
    const el = mount({ data: '[]' })
    expect(el.shadowRoot!.textContent).toContain('暂无数据')
  })

  it('点击行派发 oas-row-click', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-row-click', (e: Event) => (detail = (e as CustomEvent).detail))
    rows(el)[1]!.click()
    expect((detail as { row: Record<string, unknown> }).row['name']).toBe('李四')
  })

  it('#20 行点击忽略交互控件内点击（内嵌按钮不触发行选中/重渲染，避免销毁内嵌浮层）', () => {
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.columns = [
      { key: 'name', title: '姓名' },
      {
        key: 'op',
        title: '操作',
        render: () => {
          const b = document.createElement('button')
          b.textContent = '删除'
          return b
        },
      },
    ]
    document.body.appendChild(el)
    let rowClick = 0
    el.addEventListener('oas-row-click', () => rowClick++)
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="op"] button')!.click()
    expect(rowClick, '按钮点击不应触发行点击').toBe(0)
    expect(el.getAttribute('selected')).toBeFalsy()
    // 文本单元格点击 → 行点击正常
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="name"]')!.click()
    expect(rowClick).toBe(1)
  })

  it('行内 oas-button 点击不触发行选中/不派发 oas-row-click（宿主无 role 属性，排除清单须含 oas-button）', () => {
    // 缺陷固化：排除清单 button,a,input,... 命中不了 <oas-button> 宿主——自定义组件宿主自身
    // 无 role 属性，行内放 oas-button（如行编辑按钮）点击会连带派发 oas-row-click，
    // 造成「行点击 + 按钮点击」双重响应（真实场景双弹窗）。
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.columns = [
      { key: 'name', title: '姓名' },
      {
        key: 'op',
        title: '操作',
        render: () => {
          const b = document.createElement('oas-button')
          b.textContent = '编辑'
          return b
        },
      },
    ]
    document.body.appendChild(el)
    let rowClick = 0
    el.addEventListener('oas-row-click', () => rowClick++)
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="op"] oas-button')!.click()
    expect(rowClick, 'oas-button 点击不应触发行点击').toBe(0)
    expect(el.getAttribute('selected')).toBeFalsy()
    // 文本单元格点击 → 行点击正常（排除未误伤普通点击）
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="name"]')!.click()
    expect(rowClick).toBe(1)
  })

  it('行内 oas-select 点击不连带 oas-row-click/选中（扩展排除：交互型库组件统一清单）', () => {
    // 行点击排除清单与 oas-button 同源（ROW_INTERACTIVE_EXCLUSION 单一事实来源），
    // oas-select 等交互型宿主点击只消费给自身，不触发行选中/重渲染。
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.columns = [
      { key: 'name', title: '姓名' },
      {
        key: 'op',
        title: '操作',
        render: () => {
          const s = document.createElement('oas-select')
          s.textContent = '状态'
          return s
        },
      },
    ]
    document.body.appendChild(el)
    let rowClick = 0
    el.addEventListener('oas-row-click', () => rowClick++)
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="op"] oas-select')!.click()
    expect(rowClick, 'oas-select 点击不应触发行点击').toBe(0)
    expect(el.getAttribute('selected')).toBeFalsy()
    // 对照：文本单元格点击 → 行点击正常（扩展排除未误伤普通点击）
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="name"]')!.click()
    expect(rowClick).toBe(1)
  })

  it('逃生口 data-oas-row-click-ignore：标注容器内的点击不连带 oas-row-click（业务自定义交互内容豁免，无需发版）', () => {
    // 业务侧行内自定义交互内容（图表/迷你挂件等）标 data-oas-row-click-ignore 即整块豁免
    // 行点击/行编辑——closest 命中的是容器（原生 span 自身不在排除清单内，逃生口兜底）。
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.columns = [
      { key: 'name', title: '姓名' },
      {
        key: 'op',
        title: '操作',
        render: () => {
          const wrap = document.createElement('div')
          wrap.setAttribute('data-oas-row-click-ignore', '')
          const inner = document.createElement('span')
          inner.textContent = '迷你图表'
          wrap.appendChild(inner)
          return wrap
        },
      },
    ]
    document.body.appendChild(el)
    let rowClick = 0
    el.addEventListener('oas-row-click', () => rowClick++)
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="op"] span')!.click()
    expect(rowClick, '逃生口容器内的点击不应触发行点击').toBe(0)
    expect(el.getAttribute('selected')).toBeFalsy()
    // 对照：文本单元格点击 → 行点击正常（逃生口未拦截普通行点击）
    el.shadowRoot!.querySelector<HTMLElement>('td[data-col="name"]')!.click()
    expect(rowClick).toBe(1)
  })

  it('checkable：渲染行复选框，勾选派发 oas-check', () => {
    const el = mount({ checkable: '', 'row-key': 'name' })
    let detail: unknown
    el.addEventListener('oas-check', (e: Event) => (detail = (e as CustomEvent).detail))
    const boxes = el.shadowRoot!.querySelectorAll('.check-cell input[type="checkbox"]')
    expect(boxes.length).toBe(4)
    ;(boxes[1] as HTMLInputElement).click()
    expect((detail as { keys: string[] }).keys).toEqual(['张三'])
    expect(el.getAttribute('selected')).toBe('张三')
  })

  it('checkable 勾选格整格委托（2.5.8 闭环）：点格空白等效点击选择框，契约零变化', () => {
    const el = mount({ checkable: '', 'row-key': 'name' })
    const details: Array<{ keys: string[] }> = []
    el.addEventListener('oas-check', (e: Event) => details.push((e as CustomEvent).detail))
    const cell = el.shadowRoot!.querySelectorAll('.check-cell')[1] as HTMLElement
    const box = cell.querySelector('input[type="checkbox"]') as HTMLInputElement
    // 点格空白（e.target=td）：合成 click 复用选择框既有监听
    cell.click()
    expect(box.checked, '空白点击翻转勾选').toBe(true)
    expect(details[0]!.keys, 'oas-check 契约不变').toEqual(['张三'])
    // 点选择框自身：原生流程，不重复触发
    ;(details as unknown as unknown[]).length = 0
    box.click()
    expect(box.checked).toBe(false)
    expect(details[0]!.keys).toEqual([])
    // radio 档同样委托
    const radio = mount({ checkable: 'radio', 'row-key': 'name' })
    const radioDetails: Array<{ keys: string[] }> = []
    radio.addEventListener('oas-check', (e: Event) => radioDetails.push((e as CustomEvent).detail))
    ;(radio.shadowRoot!.querySelectorAll('.check-cell')[2] as HTMLElement).click()
    expect(radioDetails[0]!.keys, 'radio 档空白点击选中该行').toEqual(['李四'])
  })

  it('loading：显示加载占位行，不渲染数据行', () => {
    const el = mount({ loading: '' })
    expect(el.shadowRoot!.querySelectorAll('[part="loading-row"]').length).toBe(1)
    expect(el.shadowRoot!.textContent).toContain('加载中')
    expect(rows(el).length).toBe(0)
    // 表头仍保留
    expect(headers(el).length).toBe(2)
  })

  it('loading 与空数据同时存在时优先显示加载态', () => {
    const el = mount({ loading: '', data: '[]' })
    expect(el.shadowRoot!.querySelectorAll('[part="loading-row"]').length).toBe(1)
    expect(el.shadowRoot!.textContent).not.toContain('暂无数据')
  })

  it('loading 移除后恢复数据行', () => {
    const el = mount({ loading: '' })
    expect(rows(el).length).toBe(0)
    el.removeAttribute('loading')
    expect(rows(el).length).toBe(3)
    expect(rows(el)[0]!.textContent).toContain('张三')
  })

  it('locale：全选/行选择 aria-label 随 setLocale 切换', () => {
    const el = mount({ checkable: '', 'row-key': 'name' })
    expect(
      el.shadowRoot!.querySelector<HTMLInputElement>('.check-cell input[type="checkbox"]')!.getAttribute('aria-label'),
    ).toBe('全选')
    expect(
      el
        .shadowRoot!.querySelectorAll<HTMLInputElement>('.check-cell input[type="checkbox"]')[1]!
        .getAttribute('aria-label'),
    ).toBe('选择行 张三')

    setLocale(en)
    expect(
      el.shadowRoot!.querySelector<HTMLInputElement>('.check-cell input[type="checkbox"]')!.getAttribute('aria-label'),
    ).toBe('Select all')
    expect(
      el
        .shadowRoot!.querySelectorAll<HTMLInputElement>('.check-cell input[type="checkbox"]')[1]!
        .getAttribute('aria-label'),
    ).toBe('Select row 张三')

    setLocale('zh-CN')
    expect(
      el.shadowRoot!.querySelector<HTMLInputElement>('.check-cell input[type="checkbox"]')!.getAttribute('aria-label'),
    ).toBe('全选')
  })

  it('locale：空态/加载文案随 setLocale 切换，empty-text 属性优先', () => {
    const empty = mount({ data: '[]' })
    expect(empty.shadowRoot!.textContent).toContain('暂无数据')
    const loading = mount({ loading: '' })
    expect(loading.shadowRoot!.textContent).toContain('加载中')
    const custom = mount({ data: '[]', 'empty-text': '没有更多' })
    expect(custom.shadowRoot!.textContent).toContain('没有更多')

    setLocale(en)
    expect(empty.shadowRoot!.textContent).toContain('No data')
    expect(loading.shadowRoot!.textContent).toContain('Loading')
    expect(custom.shadowRoot!.textContent).toContain('没有更多')

    setLocale('zh-CN')
    expect(empty.shadowRoot!.textContent).toContain('暂无数据')
    expect(loading.shadowRoot!.textContent).toContain('加载中')
  })
})

const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

function cells(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('tbody td')] as HTMLElement[]
}

function scrollWrap(el: OASTable): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
}

const BIG_DATA = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ id: i, name: `行${i}`, age: 20 + (i % 20) })))

describe('OASTable 固定列', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('fixed 列：表头与单元格写入 sticky 偏移', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'id', title: 'ID', fixed: 'left', width: '60px' },
        { key: 'name', title: '姓名', width: '100px' },
        { key: 'age', title: '年龄', fixed: 'right', width: '80px' },
      ]),
      data: JSON.stringify([{ id: 1, name: '张三', age: 30 }]),
    })
    const ths = headers(el)
    expect(ths[0]!.getAttribute('data-fixed')).toBe('left')
    expect(ths[0]!.style.left).toBe('0px')
    expect(ths[1]!.getAttribute('data-fixed')).toBeNull()
    expect(ths[2]!.getAttribute('data-fixed')).toBe('right')
    expect(ths[2]!.style.right).toBe('0px')

    const tds = cells(el)
    expect(tds.length).toBe(3)
    expect(tds[0]!.getAttribute('data-fixed')).toBe('left')
    expect(tds[0]!.style.left).toBe('0px')
    expect(tds[1]!.getAttribute('data-fixed')).toBeNull()
    expect(tds[2]!.getAttribute('data-fixed')).toBe('right')
    expect(tds[2]!.style.right).toBe('0px')
  })

  it('多个左侧固定列 left 偏移按列宽累加', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'a', title: 'A', fixed: 'left', width: '40px' },
        { key: 'b', title: 'B', fixed: 'left', width: '60px' },
        { key: 'c', title: 'C' },
      ]),
      data: JSON.stringify([{ a: 1, b: 2, c: 3 }]),
    })
    const ths = headers(el)
    expect(ths[0]!.style.left).toBe('0px')
    expect(ths[1]!.style.left).toBe('40px')
    expect(cells(el)[1]!.style.left).toBe('40px')
  })

  it('checkable 且存在 fixed 列时，勾选列并入左侧 sticky', () => {
    const el = mount({
      checkable: '',
      'row-key': 'id',
      columns: JSON.stringify([
        { key: 'id', title: 'ID', fixed: 'left', width: '40px' },
        { key: 'name', title: '姓名' },
      ]),
      data: JSON.stringify([{ id: 1, name: '张三' }]),
    })
    // 勾选列宽 40px，第一列 left 偏移 = 40px
    const ths = headers(el)
    const checkTh = el.shadowRoot!.querySelector<HTMLElement>('.check-cell')!
    expect(checkTh.getAttribute('data-fixed')).toBe('left')
    expect(checkTh.style.left).toBe('0px')
    expect(ths[0]!.style.left).toBe('40px')
  })
})

describe('OASTable 虚拟滚动', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('height 开启后仅渲染可见窗口行 + 首尾占位行', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: BIG_DATA,
    })
    // 可见 5 行 + 下方 buffer 4 = 9 行；占位行 2（顶/底）
    expect(scrollWrap(el).getAttribute('data-virtual')).toBe('true')
    expect(scrollWrap(el).style.maxHeight).toBe('200px')
    const trs = [...el.shadowRoot!.querySelectorAll('tbody tr')]
    expect(trs.length).toBe(11)
    expect(trs[0]!.className).toContain('spacer')
    expect((trs[0]!.firstElementChild as HTMLElement).style.height).toBe('0px')
    expect(rows(el).length).toBe(9)
    expect(rows(el)[0]!.textContent).toContain('行0')
    const last = trs.at(-1) as HTMLElement
    expect(last.className).toContain('spacer')
    expect((last.firstElementChild as HTMLElement).style.height).toBe('1640px')
  })

  it('滚动后重算窗口并派发 oas-scroll', async () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: BIG_DATA,
    })
    let detail: unknown
    el.addEventListener('oas-scroll', (e: Event) => (detail = (e as CustomEvent).detail))
    const wrap = scrollWrap(el)
    wrap.scrollTop = 200
    wrap.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // floor(200/40)-4 = 1；ceil((200+200)/40)+4 = 14
    expect(rows(el)[0]!.textContent).toContain('行1')
    expect(detail).toEqual({ scrollTop: 200, start: 1, end: 14 })
  })

  it('虚拟滚动下排序仍然生效', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'age', title: '年龄', sortable: true },
        { key: 'name', title: '姓名' },
      ]),
      data: BIG_DATA,
    })
    headers(el)[0]!.click()
    expect(el.getAttribute('sort-key')).toBe('age')
    // 升序首行应为最小 age（20）→ 行0（age 20 的最小行，稳定排序）
    expect(rows(el)[0]!.textContent).toContain('行0')
  })

  it('虚拟滚动下多选仍可勾选行并派发 oas-check', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      checkable: '',
      'row-key': 'id',
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: BIG_DATA,
    })
    let detail: unknown
    el.addEventListener('oas-check', (e: Event) => (detail = (e as CustomEvent).detail))
    const boxes = el.shadowRoot!.querySelectorAll<HTMLInputElement>('.check-cell input[type="checkbox"]')
    // 表头 + 9 可见行
    expect(boxes.length).toBe(10)
    boxes[1]!.click()
    expect(el.getAttribute('selected')).toBe('0')
    expect((detail as { keys: string[] }).keys).toEqual(['0'])
  })

  it('height 未设置时保持全量渲染（与既有行为一致）', () => {
    const el = mount()
    expect(scrollWrap(el).getAttribute('data-virtual')).toBeNull()
    expect(rows(el).length).toBe(3)
  })

  it('loading / 空态与虚拟滚动并存不冲突', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      loading: '',
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: BIG_DATA,
    })
    expect(el.shadowRoot!.querySelectorAll('[part="loading-row"]').length).toBe(1)
    expect(rows(el).length).toBe(0)
  })

  it('虚拟滚动 × merge 列：不合并 + devWarn 一次（对齐 windowed 先例；曾完全静默）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名', merge: true },
        { key: 'age', title: '年龄' },
      ]),
      data: JSON.stringify([
        { name: '同', age: 1 },
        { name: '同', age: 2 },
        { name: '异', age: 3 },
      ]),
    })
    // 合并被跳过：三行各自渲染 name 单元格（合并会把第 2 个 td 删掉）
    const tds = el.shadowRoot!.querySelectorAll('tbody td[data-col="name"]')
    expect(tds.length).toBe(3)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toContain('merge')
    warn.mockRestore()
  })

  it('虚拟滚动 × span-method：不合并 + devWarn 一次（span 覆盖格不生成）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: JSON.stringify([
        { name: '甲', age: 1 },
        { name: '乙', age: 2 },
      ]),
    })
    el.spanMethod = () => ({ rowspan: 2, colspan: 1 })
    // span-method 不生效：两行两个 name 单元格都在
    const tds = el.shadowRoot!.querySelectorAll('tbody td[data-col="name"]')
    expect(tds.length).toBe(2)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toContain('虚拟滚动')
    warn.mockRestore()
  })

  it('非虚拟 × merge 列：合并不告警（既有行为零变化）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名', merge: true },
        { key: 'age', title: '年龄' },
      ]),
      data: JSON.stringify([
        { name: '同', age: 1 },
        { name: '同', age: 2 },
      ]),
    })
    const tds = el.shadowRoot!.querySelectorAll('tbody td[data-col="name"]')
    expect(tds.length).toBe(1)
    expect(tds[0]!.getAttribute('rowspan')).toBe('2')
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  // wrap 三态列定义 + 虚拟默认单行截断：
  // 缺省（undefined）= 非虚拟渲染零变化（不加任何 class）；true = 显式换行（cell-wrap）；
  // false = 单行省略截断但无 title（cell-ellipsis，title 是 ellipsis 列专有行为）。
  // 虚拟模式（height）数据行（tr.row）默认 nowrap 截断保定高几何；expand-row 富内容 td 不受污染。
  it('虚拟 + wrap 缺省：tr 定高全等（几何不被长文本撑破）且 td 无任何 wrap class（零 class 红线）', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名', width: '100px' },
        { key: 'desc', title: '备注', width: '260px' },
      ]),
      data: JSON.stringify(
        Array.from({ length: 20 }, (_, i) => ({
          id: i,
          name: `行${i}`,
          desc: i % 3 === 0 ? '超长备注'.repeat(40) : '短备注',
        })),
      ),
    })
    const trs = rows(el)
    // 窗口化不变量：数据 20 行、视口 200px / 行高 40px → 渲染行数 ≥ 可见行数 5，且不越出数据总量
    expect(trs.length).toBeGreaterThanOrEqual(200 / 40)
    expect(trs.length).toBeLessThanOrEqual(20)
    // 几何锁：虚拟路径 tr.style.height 内联定高，长文本行与短行口径全等（happy-dom 无布局，
    // 断言内联值本身——内容撑高由 e2e boundingBox 断言覆盖）
    const heights = new Set(trs.map((tr) => tr.style.height))
    expect(heights.size).toBe(1)
    expect(trs[0]!.style.height).toBe('40px')
    // 红线锁：wrap 缺省不添加任何新 class
    const tds = el.shadowRoot!.querySelectorAll('tbody td')
    // 每个渲染数据行恰好 2 个 td（name + desc 两列）；tbody 另含虚拟占位 tr，td 总数只多不少
    for (const tr of trs) expect(tr.querySelectorAll('td').length).toBe(2)
    expect(tds.length).toBeGreaterThanOrEqual(trs.length * 2)
    for (const td of tds) {
      expect(td.classList.contains('cell-wrap')).toBe(false)
      expect(td.classList.contains('cell-ellipsis')).toBe(false)
    }
  })

  it('虚拟 + wrap:true 列：td 有 cell-wrap；同行其他列 td 没有', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名', wrap: true },
        { key: 'age', title: '年龄' },
      ]),
      data: BIG_DATA,
    })
    const nameTds = [...el.shadowRoot!.querySelectorAll('tbody td[data-col="name"]')]
    // 每个渲染行恰好一个 name 列 td
    expect(nameTds.length).toBe(rows(el).length)
    for (const td of nameTds) expect(td.classList.contains('cell-wrap')).toBe(true)
    const ageTds = [...el.shadowRoot!.querySelectorAll('tbody td[data-col="age"]')]
    expect(ageTds.length).toBe(rows(el).length)
    for (const td of ageTds) expect(td.classList.contains('cell-wrap')).toBe(false)
  })

  it('虚拟 + wrap:false 列：td 有 cell-ellipsis 且无 title（与 col.ellipsis 的 title 行为区分）', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名', wrap: false },
        { key: 'desc', title: '备注', ellipsis: true },
      ]),
      data: JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ id: i, name: `行${i}`, desc: `备注${i}` }))),
    })
    const wrapOff = el.shadowRoot!.querySelector('tbody td[data-col="name"]')!
    expect(wrapOff.classList.contains('cell-ellipsis')).toBe(true)
    expect(wrapOff.hasAttribute('title')).toBe(false)
    const ell = el.shadowRoot!.querySelector('tbody td[data-col="desc"]')!
    expect(ell.classList.contains('cell-ellipsis')).toBe(true)
    expect(ell.hasAttribute('title')).toBe(true)
  })

  it('非虚拟 + wrap:true：td 有 cell-wrap；非虚拟 + wrap 缺省：不添加任何新 class（渲染零变化红线）', () => {
    const on = mount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名', wrap: true },
        { key: 'age', title: '年龄' },
      ]),
    })
    expect(on.shadowRoot!.querySelector('td[data-col="name"]')!.classList.contains('cell-wrap')).toBe(true)
    expect(on.shadowRoot!.querySelector('td[data-col="age"]')!.classList.contains('cell-wrap')).toBe(false)
    const off = mount()
    const tds = off.shadowRoot!.querySelectorAll('td')
    // 非虚拟全量渲染：默认数据 3 行 × 2 列 = 6 个 body td
    expect(tds.length).toBe(3 * 2)
    for (const td of tds) {
      expect(td.classList.contains('cell-wrap')).toBe(false)
      expect(td.classList.contains('cell-ellipsis')).toBe(false)
    }
  })

  it('col.ellipsis 与 wrap:false 并存：cell-ellipsis class 落位、title 仍由 ellipsis 通道提供（互不冲突）', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名', ellipsis: true, wrap: false },
        { key: 'age', title: '年龄' },
      ]),
    })
    const td = el.shadowRoot!.querySelector('td[data-col="name"]')!
    expect(td.classList.contains('cell-ellipsis')).toBe(true)
    expect(td.hasAttribute('title')).toBe(true)
    expect(td.classList.contains('cell-wrap')).toBe(false)
  })
})

describe('OASTable 属性/attribute 声明式通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('attribute 通道：声明式 columns/data JSON 字符串渲染表头与数据行', () => {
    const el = new OASTable()
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: 'Name' },
        { key: 'age', title: 'Age' },
      ]),
    )
    el.setAttribute('data', JSON.stringify([{ name: 'Alice', age: 30 }]))
    document.body.appendChild(el)
    expect(headers(el)[0]!.textContent).toBe('Name')
    expect(rows(el).length).toBe(1)
    expect(rows(el)[0]!.textContent).toContain('Alice')
  })

  it('attribute 通道：setAttribute 新 data JSON 驱动重渲染', () => {
    const el = new OASTable()
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: 'Name' }]))
    el.setAttribute('data', JSON.stringify([{ name: 'Alice' }]))
    document.body.appendChild(el)
    expect(rows(el)[0]!.textContent).toContain('Alice')
    el.setAttribute('data', JSON.stringify([{ name: 'Bob' }]))
    expect(rows(el)[0]!.textContent).toContain('Bob')
    expect(rows(el)[0]!.textContent).not.toContain('Alice')
  })

  it('JSON 非法容错：columns/data 非 JSON 不抛错且渲染空态', () => {
    const el = new OASTable()
    el.setAttribute('columns', 'not-json')
    el.setAttribute('data', 'not-json')
    document.body.appendChild(el)
    expect(rows(el).length).toBe(0)
    expect(headers(el).length).toBe(0)
    expect(el.shadowRoot!.textContent).toContain('暂无数据')
    // 变化为合法 JSON 后恢复
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: 'Name' }]))
    el.setAttribute('data', JSON.stringify([{ name: 'Alice' }]))
    expect(headers(el).length).toBe(1)
    expect(rows(el).length).toBe(1)
  })

  it('property 通道：赋值数组对象反射到 attribute 并渲染', () => {
    const el = new OASTable()
    document.body.appendChild(el)
    el.columns = [{ key: 'name', title: 'Name' }]
    el.data = [{ name: 'Alice' }]
    expect(el.getAttribute('columns')).toContain('"key":"name"')
    expect(el.getAttribute('data')).toContain('"name":"Alice"')
    expect(headers(el)[0]!.textContent).toBe('Name')
    expect(rows(el)[0]!.textContent).toContain('Alice')
    // property 为最后写入源：再赋值即重渲染
    el.data = [{ name: 'Bob' }]
    expect(rows(el)[0]!.textContent).toContain('Bob')
  })

  it('property 优先：property 赋值晚于既有 attribute，结果以 property 为准', () => {
    const el = new OASTable()
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: 'Attr' }]))
    el.setAttribute('data', JSON.stringify([{ name: 'AttrRow' }]))
    document.body.appendChild(el)
    expect(headers(el)[0]!.textContent).toBe('Attr')
    // 宿主框架（Vue/React）渲染时会走 property 赋值，覆盖 attribute 初值
    el.columns = [{ key: 'name', title: 'Prop' }]
    el.data = [{ name: 'PropRow' }]
    expect(headers(el)[0]!.textContent).toBe('Prop')
    expect(rows(el)[0]!.textContent).toContain('PropRow')
  })

  it('真水合：DSD 快照存在时 hydrate 接管，shadow 不重建（style 引用保持）', () => {
    // 模拟浏览器 DSD upgrade：构造器 attachShadow 后注入「SSR 快照 + 指纹 meta」
    // （等价于 <template shadowrootmode="open"> 已由 HTML 解析器附加），
    // connectedCallback 触发 tryHydrate → hydrate() 应接管、不重建 shadow。
    const snap = new OASTable()
    snap.shadowRoot!.innerHTML = `
      <meta data-oas-ssr="oas-table" data-oas-ssr-v="1">
      <style>.probe-style { color: red; }</style>
      <div class="table-scroll" part="scroll" tabindex="0">
        <table part="table"><thead part="head"></thead><tbody part="body"></tbody></table>
      </div>`
    const wrapSnap = snap.shadowRoot!.querySelector('.table-scroll')!
    document.body.appendChild(snap) // connectedCallback → tryHydrate
    // hydrate 接管：静态 <style> 置换为共享 sheet，wrap 节点引用保持同一对象（shadow 未重建）
    expect(snap.shadowRoot!.querySelector('style')).toBeNull()
    expect(readShadowStyleText(snap.shadowRoot!)).toContain('.probe-style { color: red; }')
    expect(snap.shadowRoot!.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1)
    expect(snap.shadowRoot!.querySelector('.table-scroll')).toBe(wrapSnap)
    // 指纹 meta 已移除（防止二次误判）
    expect(snap.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    // 属性驱动的数据行照常增量写入（update 只重建 thead/tbody 内容）
    snap.setAttribute('columns', JSON.stringify([{ key: 'name', title: 'Name' }]))
    snap.setAttribute('data', JSON.stringify([{ name: 'Alice' }]))
    expect(snap.shadowRoot!.querySelector('style')).toBeNull()
    expect(snap.shadowRoot!.querySelector('.table-scroll')).toBe(wrapSnap)
    expect(headers(snap)[0]!.textContent).toBe('Name')
    expect(rows(snap)[0]!.textContent).toContain('Alice')
  })

  it('真水合回退：快照缺关键结构时回退 render 全量重建，功能仍正常', () => {
    const snap = new OASTable()
    // 指纹命中但结构不完整（无 table-scroll）→ hydrate 返回 false → render 重建
    snap.shadowRoot!.innerHTML = '<meta data-oas-ssr="oas-table" data-oas-ssr-v="1"><span>broken</span>'
    document.body.appendChild(snap)
    expect(snap.shadowRoot!.querySelectorAll('.table-scroll').length).toBe(1)
    expect(snap.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
    snap.setAttribute('columns', JSON.stringify([{ key: 'name', title: 'Name' }]))
    snap.setAttribute('data', JSON.stringify([{ name: 'Alice' }]))
    expect(rows(snap)[0]!.textContent).toContain('Alice')
  })
})

describe('OASTable 展示增强（stripe/bordered/summary/expand/tree）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('stripe：偶数/奇数行交替写入 data-stripe 类标记', () => {
    const el = mount({ stripe: '' })
    const trs = rows(el)
    expect(trs.length).toBe(3)
    expect(trs[0]!.getAttribute('data-stripe')).toBe('even')
    expect(trs[1]!.getAttribute('data-stripe')).toBe('odd')
    expect(trs[2]!.getAttribute('data-stripe')).toBe('even')
    // 未开启 stripe 时不写标记
    const plain = mount()
    expect(rows(plain)[0]!.getAttribute('data-stripe')).toBeNull()
  })

  it('bordered：宿主属性生效且样式表含单元格描边规则', () => {
    const el = mount({ bordered: '' })
    expect(el.hasAttribute('bordered')).toBe(true)
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain(':host([bordered]) td')
    expect(style).toContain(':host([bordered]) th')
    // 数据仍正常渲染
    expect(rows(el).length).toBe(3)
  })

  it('summary：表格级配置渲染合计行（sum/avg/count + label）', () => {
    const el = mount({
      summary: '[{"key":"age","type":"sum","label":"合计"}]',
      'row-key': 'name',
    })
    const row = el.shadowRoot!.querySelector('[part="summary-row"]')!
    expect(row.className).toContain('summary')
    // 30 + 25 + 35 = 90；首列放标签
    expect(row.textContent).toContain('90')
    expect(row.textContent).toContain('合计')

    const avg = mount({
      summary: '[{"key":"age","type":"avg"}]',
      'row-key': 'name',
    })
    expect(avg.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('30')
    // 默认标签走 locale
    expect(avg.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('合计')

    const count = mount({ summary: '[{"key":"age","type":"count"}]', 'row-key': 'name' })
    expect(count.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('3')
  })

  it('summary：列级 summary 字段同样触发合计行', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄', summary: 'sum' },
      ]),
      'row-key': 'name',
    })
    const row = el.shadowRoot!.querySelector('[part="summary-row"]')!
    expect(row.textContent).toContain('90')
  })

  it('summary：与 checkable 并存时合计行列数对齐', () => {
    const el = mount({
      checkable: '',
      summary: '[{"key":"age","type":"sum"}]',
      'row-key': 'name',
    })
    const row = el.shadowRoot!.querySelector('[part="summary-row"]')!
    expect(row.querySelectorAll('td').length).toBe(3)
  })

  it('summary-scope=all（默认）：分页时合计为完整筛选结果总计，翻页不变', () => {
    const data = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ name: `n${i}`, price: i + 1 })))
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'price', title: '金额' },
      ]),
      data,
      'row-key': 'name',
      pagination: '',
      'page-size': '5',
      summary: '[{"key":"price","type":"sum","label":"合计"}]',
    })
    // 默认 all：合计 = 全量总和 1+2+...+12 = 78
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('78')
    // 翻到第 2 页（current=2），合计仍为全量 78
    el.setAttribute('current', '2')
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('78')
  })

  it('summary-scope=all 缓存：非数据变化（选中/翻页）重渲染后合计不变，数据变化后重算', () => {
    const data = Array.from({ length: 12 }, (_, i) => ({ name: `n${i}`, price: i + 1 }))
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'price', title: '金额' },
      ]),
      data: JSON.stringify(data),
      'row-key': 'name',
      pagination: '',
      'page-size': '5',
      summary: '[{"key":"price","type":"sum"}]',
    })
    // 全量合计 78
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('78')
    // 选中一行（非数据变化 → 触发 update，走缓存），合计仍 78
    el.setAttribute('selected', 'n0')
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('78')
    // 数据变化（加一行）→ 缓存失效重算，合计 78+13=91
    data.push({ name: 'n12', price: 13 })
    el.setAttribute('data', JSON.stringify(data))
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('91')
  })

  it('summary-scope=page：分页时合计为当前页小计', () => {
    const data = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ name: `n${i}`, price: i + 1 })))
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '名称' },
        { key: 'price', title: '金额' },
      ]),
      data,
      'row-key': 'name',
      pagination: '',
      'page-size': '5',
      'summary-scope': 'page',
      summary: '[{"key":"price","type":"sum"}]',
    })
    // 第 1 页 price 1..5 → 15
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('15')
    // 第 2 页 price 6..10 → 40
    el.setAttribute('current', '2')
    expect(el.shadowRoot!.querySelector('[part="summary-row"]')!.textContent).toContain('40')
  })

  it('expand：行尾按钮展开内容行并派发 oas-expand', () => {
    const el = mount({
      'row-key': 'name',
      data: JSON.stringify([
        { name: '张三', age: 30, expand: '<div>备注：技术骨干</div>' },
        { name: '李四', age: 25 },
      ]),
    })
    // 仅含 expand 字段的行有按钮，表头多一列空列（含 part 列 + 尾列 = 3 个 th）
    expect(el.shadowRoot!.querySelectorAll('thead th').length).toBe(3)
    const toggles = el.shadowRoot!.querySelectorAll('td.expand-toggle-cell button')
    expect(toggles.length).toBe(1)

    let detail: unknown
    el.addEventListener('oas-expand', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(toggles[0] as HTMLButtonElement).click()
    expect(detail).toEqual({ key: '张三', expanded: true })
    expect(el.getAttribute('expanded')).toBe('张三')
    const expandRow = el.shadowRoot!.querySelector('[part="expand-row"]')
    expect(expandRow!.textContent).toContain('技术骨干')

    // 再次点击收起
    const toggles2 = el.shadowRoot!.querySelectorAll('td.expand-toggle-cell button')
    ;(toggles2[0] as HTMLButtonElement).click()
    expect(el.getAttribute('expanded')).toBe('')
    expect(el.shadowRoot!.querySelector('[part="expand-row"]')).toBeNull()
  })

  it('expand：点击展开按钮不触发行选中（非 checkable 时）', () => {
    const el = mount({
      'row-key': 'name',
      data: JSON.stringify([{ name: '张三', age: 30, expand: '<div>x</div>' }]),
    })
    el.shadowRoot!.querySelector<HTMLButtonElement>('td.expand-toggle-cell button')!.click()
    expect(el.getAttribute('selected')).toBeNull()
  })

  it('tree：children 父行展开子行（缩进）并派发 oas-expand', () => {
    const el = mount({
      'row-key': 'name',
      data: JSON.stringify([
        {
          name: '研发部',
          age: 0,
          children: [
            { name: '张三', age: 30 },
            { name: '李四', age: 25 },
          ],
        },
        { name: '产品部', age: 0 },
      ]),
    })
    // 初始只渲染父行
    expect(rows(el).length).toBe(2)
    const toggles = el.shadowRoot!.querySelectorAll('td button.toggle')
    expect(toggles.length).toBe(1)

    let detail: unknown
    el.addEventListener('oas-expand', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(toggles[0] as HTMLButtonElement).click()
    expect(detail).toEqual({ key: '研发部', expanded: true })
    expect(el.getAttribute('expanded')).toBe('研发部')
    expect(rows(el).length).toBe(4)
    // 展开后顺序：研发部 / 张三 / 李四 / 产品部
    expect(rows(el)[1]!.textContent).toContain('张三')
    expect(rows(el)[2]!.textContent).toContain('李四')
    // 子行首格按层级缩进（16 + depth*24 = 40px）
    const firstCell = rows(el)[1]!.querySelector('td') as HTMLElement
    expect(firstCell.style.paddingInlineStart).toBe('40px')

    // 再次点击收起
    const toggles2 = el.shadowRoot!.querySelectorAll('td button.toggle')
    ;(toggles2[0] as HTMLButtonElement).click()
    expect(rows(el).length).toBe(2)
  })

  it('tree：多级 children 嵌套展开缩进逐级加深', () => {
    const el = mount({
      'row-key': 'name',
      data: JSON.stringify([
        {
          name: '总部',
          age: 0,
          children: [
            {
              name: '研发部',
              age: 0,
              children: [{ name: '张三', age: 30 }],
            },
          ],
        },
      ]),
    })
    expect(rows(el).length).toBe(1)
    const first = el.shadowRoot!.querySelector('td button.toggle') as HTMLButtonElement
    first.click()
    // 展开总部 → 研发部 出现（depth 1）
    expect(rows(el).length).toBe(2)
    const second = el.shadowRoot!.querySelectorAll('td button.toggle')[1] as HTMLButtonElement
    second.click()
    // 再展开研发部 → 张三 出现（depth 2，缩进 16 + 48 = 64px）
    expect(rows(el).length).toBe(3)
    const cell = rows(el)[2]!.querySelector('td') as HTMLElement
    expect(cell.style.paddingInlineStart).toBe('64px')
  })
})

const EDIT_COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名', editable: true },
  { key: 'age', title: '年龄', editable: true },
  { key: 'city', title: '城市' },
  {
    key: 'position',
    title: '职位',
    editable: true,
    editor: 'select',
    editOptions: [
      { label: '前端工程师', value: 'frontend' },
      { label: '后端工程师', value: 'backend' },
    ],
  },
  { key: 'op', title: '操作', actions: true },
])
const EDIT_DATA = JSON.stringify([
  { name: '张三', age: 30, city: '北京', position: 'frontend' },
  { name: '李四', age: 25, city: '上海', position: 'backend' },
])

describe('OASTable 行内编辑（inline editing）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const editMount = (extra: Record<string, string> = {}): OASTable =>
    mount({ editable: '', 'row-key': 'name', columns: EDIT_COLUMNS, data: EDIT_DATA, ...extra })

  const cellInput = (el: OASTable, row: number, col: number): HTMLInputElement | null =>
    cells(el)[row * 5 + col]!.querySelector<HTMLInputElement>('input.cell-editor')

  const cellSelect = (el: OASTable, row: number, col: number): HTMLSelectElement | null =>
    cells(el)[row * 5 + col]!.querySelector<HTMLSelectElement>('select.cell-editor')

  it('editable 列双击进入编辑：input 编辑器、列高亮、aria 标签', () => {
    const el = editMount()
    const td = cells(el)[0]!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')
    expect(input!.value).toBe('张三')
    expect(td.getAttribute('data-editing')).toBe('true')
    expect(td.classList.contains('editing')).toBe(true)
    // 编辑状态列高亮：表头写入标记
    const th = el.shadowRoot!.querySelector('th[data-key="name"]')!
    expect(th.getAttribute('data-editing-col')).toBe('true')
    // aria：编辑器有可读名称
    expect(input!.getAttribute('aria-label')).toContain('姓名')
    expect(input!.getAttribute('aria-label')).toContain('张三')
  })

  it('oas-edit oldRawValue 保留 number 原类型（真实编辑路径）', () => {
    const el = editMount()
    let detail: { oldValue?: string; oldRawValue?: unknown; value?: string } | undefined
    el.addEventListener('oas-edit', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[1]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 1)!
    input.value = '31'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(detail?.oldValue).toBe('30')
    expect(detail?.oldRawValue).toBe(30)
    expect((el.data[0] as { age: unknown }).age).toBe(31)
  })

  it('宿主改 aria-label 不取消进行中的单元格编辑', () => {
    const el = editMount()
    const td = cells(el)[0]!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '李四'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    el.setAttribute('aria-label', '用户表格')
    expect(el.shadowRoot!.querySelector('table')!.getAttribute('aria-label')).toBe('用户表格')
    expect(td.querySelector('input.cell-editor'), '编辑不被取消').toBe(input)
    expect(td.getAttribute('data-editing')).toBe('true')
    expect(input.value).toBe('李四')
  })

  // portal 切档直写通道回归：此前 portal 变更落 update 快路径（portal 不进渲染签名 → 签名
  // 一致命中快路径 settleEdit）——开态切档静默取消进行中的单元格编辑并丢未提交值。
  // 现 portal 与 aria-label / caption 同级早退直写（重同步会话 + 回收单元格浮层，不触编辑）。
  it('宿主切 portal 不取消进行中的单元格编辑（未提交值不丢、零误派事件）', () => {
    const el = editMount()
    const td = cells(el)[0]!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '李四'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    let cancelled = 0
    let submitted = 0
    el.addEventListener('oas-edit-cancel', () => cancelled++)
    el.addEventListener('oas-edit', () => submitted++)
    // 开态切档 off → on / on → off：编辑器在、未提交值在、零误派事件
    el.setAttribute('portal', 'on')
    expect(td.querySelector('input.cell-editor'), '切 on 编辑不被取消').toBe(input)
    expect(input.value, '切 on 未提交值不丢').toBe('李四')
    el.setAttribute('portal', 'OFF')
    expect(td.querySelector('input.cell-editor'), '切 off 编辑不被取消').toBe(input)
    expect(input.value, '切 off 未提交值不丢').toBe('李四')
    expect(td.getAttribute('data-editing')).toBe('true')
    expect(cancelled, '零误派 oas-edit-cancel（静默拆即丢值）').toBe(0)
    expect(submitted, '零误派 oas-edit（切档不是提交）').toBe(0)
    // 编辑交互在切档后仍完整可用：Esc 取消照常还原
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(td.querySelector('input.cell-editor'), 'Esc 后编辑器移除').toBeNull()
    expect(td.textContent, '还原为旧值').toContain('张三')
  })

  it('可编辑格内交互组件（oas-button）双击不进入编辑（排除清单与行点击同源，修复前误入）', () => {
    // 缺陷固化：双击进编辑前的排除清单（input,select,textarea,button,a）命中不了 <oas-button>
    // 宿主——可编辑列行内嵌 oas-button（如自定义操作内容）时，双击会误判为「双击编辑」进入编辑态。
    // 修复=编辑路径与行点击共用同一份交互排除清单（ROW_INTERACTIVE_EXCLUSION）。
    const el = new OASTable()
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '张三', age: 30 },
        { name: '李四', age: 25 },
      ]),
    )
    el.columns = [
      {
        key: 'name',
        title: '姓名',
        editable: true,
        render: () => {
          const b = document.createElement('oas-button')
          b.textContent = '改名'
          return b
        },
      },
      { key: 'age', title: '年龄', editable: true },
    ]
    document.body.appendChild(el)
    const btnTd = cells(el).find((td) => td.getAttribute('data-col') === 'name')!
    btnTd.querySelector<HTMLElement>('oas-button')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(btnTd.querySelector('input.cell-editor'), '双击 oas-button 不应进入编辑').toBeNull()
    expect(el.shadowRoot!.querySelector('[data-editing="true"]')).toBeNull()
    // 对照：双击同表纯文本可编辑格照常进入编辑（扩展排除未误伤普通双击）
    const plainTd = cells(el).find((td) => td.getAttribute('data-col') === 'age')!
    plainTd.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(plainTd.querySelectorAll('input.cell-editor').length, '纯文本格双击应照常进入编辑').toBe(1)
  })

  it('非 editable 列双击不进入编辑', () => {
    const el = editMount()
    cells(el)[2]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(cells(el)[2]!.querySelector('input.cell-editor')).toBeNull()
    expect(el.shadowRoot!.querySelector('[data-editing="true"]')).toBeNull()
  })

  it('editable 属性未开启时双击不进入编辑', () => {
    const el = mount({ 'row-key': 'name', columns: EDIT_COLUMNS, data: EDIT_DATA })
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(cells(el)[0]!.querySelector('input.cell-editor')).toBeNull()
  })

  it('可编辑单元格可聚焦，不可编辑列无 tabindex', () => {
    const el = editMount()
    expect(cells(el)[0]!.getAttribute('tabindex')).toBe('0')
    expect(cells(el)[2]!.getAttribute('tabindex')).toBeNull()
  })

  it('select 编辑器：按列 editor 类型渲染下拉（选项 + 回填当前值）', () => {
    const el = editMount()
    cells(el)[3]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const select = cellSelect(el, 0, 3)
    expect([...select!.options].map((o) => o.textContent)).toEqual(['前端工程师', '后端工程师'])
    expect(select!.value).toBe('frontend')
  })

  it('Enter 提交（非受控）：回写 data、单元格文本更新、派发 oas-edit', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 0)!
    input.value = '张四'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    // 非受控：组件自行回写 data 属性
    expect(el.getAttribute('data')).toContain('"张四"')
    expect(cells(el)[0]!.textContent).toBe('张四')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张四',
      oldValue: '张三',
      oldRawValue: '张三',
    })
    // 编辑态退出：编辑器移除、表头高亮清除
    expect(el.shadowRoot!.querySelector('input.cell-editor')).toBeNull()
    expect(el.shadowRoot!.querySelector('th[data-editing-col="true"]')).toBeNull()
  })

  it('Enter 空值提交 → 还原旧值并派发 oas-edit-cancel（默认非破坏）', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit-cancel', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 0)!
    input.value = ''
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('data')).not.toContain('"张四"')
    expect(cells(el)[0]!.textContent).toBe('张三')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张三',
      oldValue: '张三',
      oldRawValue: '张三',
    })
  })

  const validateMount = (): OASTable => {
    const el = new OASTable()
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', age: 30 }]))
    el.columns = [
      {
        key: 'name',
        title: '姓名',
        editable: true,
        validate: (v: string) => (v === 'bad' ? '名称不合法' : ''),
      },
      { key: 'age', title: '年龄', editable: true },
    ]
    document.body.appendChild(el)
    return el
  }

  it('#19 validate 校验失败：不提交、保持编辑态、显示错误文案', () => {
    const el = validateMount()
    const td = cells(el)[0]!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'bad'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('data')).not.toContain('"bad"')
    expect(td.querySelectorAll('input.cell-editor').length).toBe(1) // 仍编辑中
    expect(td.getAttribute('data-invalid')).toBe('true')
    expect(td.querySelector('.edit-error')!.textContent).toBe('名称不合法')
  })

  it('#19 validate 通过：正常提交并退出编辑', () => {
    const el = validateMount()
    const td = cells(el)[0]!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '张四'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('data')).toContain('"张四"')
    expect(td.querySelector('input.cell-editor')).toBeNull() // 退出编辑
  })

  it('Esc 取消：值还原、数据不变、派发 oas-edit-cancel', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit-cancel', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 0)!
    input.value = '张四'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.getAttribute('data')).toContain('"张三"')
    expect(el.getAttribute('data')).not.toContain('"张四"')
    expect(cells(el)[0]!.textContent).toBe('张三')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张三',
      oldValue: '张三',
      oldRawValue: '张三',
    })
  })

  it('exitEdit 重画尊重 render/cellTemplate（Esc 取消后单元格保持富内容，不裸值）', () => {
    const el = new OASTable()
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '张三', price: 899 }]))
    el.columns = [
      { key: 'name', title: '姓名' },
      { key: 'price', title: '价格', editable: true, render: (r) => `¥ ${r.price}` },
    ]
    document.body.appendChild(el)
    const td = el.shadowRoot!.querySelector('td[data-col="price"]')!
    // 初始渲染为 render 富内容「¥ 899」
    expect(td.textContent).toBe('¥ 899')
    // 双击进入编辑 + Esc 取消
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    // 退出后单元格仍应为 render 富内容「¥ 899」，而非裸值 899
    expect(td.textContent).toBe('¥ 899')
  })

  it('blur 提交：值变化后失焦提交', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 0)!
    input.value = '张四'
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(el.getAttribute('data')).toContain('"张四"')
    expect(cells(el)[0]!.textContent).toBe('张四')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张四',
      oldValue: '张三',
      oldRawValue: '张三',
    })
  })

  it('blur 空值 → 取消（非破坏）：数据不变、派发 oas-edit-cancel', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit-cancel', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 0)!
    input.value = ''
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(el.getAttribute('data')).not.toContain('"张四"')
    expect(cells(el)[0]!.textContent).toBe('张三')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张三',
      oldValue: '张三',
      oldRawValue: '张三',
    })
  })

  it('数字列编辑：新值按原类型转数字回写', () => {
    const el = editMount()
    cells(el)[1]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 1)!
    input.value = '31'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    // age 原为 number：回写为数字 31 而非字符串
    expect(el.getAttribute('data')).toContain('"age":31')
  })

  it('select 编辑器：change 提交选中值并显示 label', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[3]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const select = cellSelect(el, 0, 3)!
    select.value = 'backend'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(el.getAttribute('data')).toContain('"backend"')
    // 展示用选项 label
    expect(cells(el)[3]!.textContent).toBe('后端工程师')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'position',
      value: 'backend',
      oldValue: 'frontend',
      oldRawValue: 'frontend',
    })
  })

  it('受控模式（edit-controlled）：提交不回写 data，仅派发 oas-edit；宿主回写后重渲染', () => {
    const el = editMount({ 'edit-controlled': '' })
    let detail: unknown
    el.addEventListener('oas-edit', (e: Event) => (detail = (e as CustomEvent).detail))
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = cellInput(el, 0, 0)!
    input.value = '张四'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    // 受控：组件不自动回写 data
    expect(el.getAttribute('data')).not.toContain('"张四"')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张四',
      oldValue: '张三',
      oldRawValue: '张三',
    })
    // 宿主监听 oas-edit 自行更新 data → 重渲染新值
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '张四', age: 30, city: '北京', position: 'frontend' },
        { name: '李四', age: 25, city: '上海', position: 'backend' },
      ]),
    )
    expect(cells(el)[0]!.textContent).toBe('张四')
  })

  it('操作列：编辑/保存/取消按钮联动行内编辑，且不触发出选中', () => {
    const el = editMount()
    const tr = rows(el)[0]!
    const actionTd = tr.querySelectorAll('td')[4] as HTMLTableCellElement
    const editBtn = actionTd.querySelector<HTMLButtonElement>('.action-btn')
    expect(editBtn!.textContent).toBe('编辑')
    editBtn!.click()
    // 进入编辑：首个可编辑列出现输入框
    const input = tr.querySelector<HTMLInputElement>('input.cell-editor')
    expect(input!.value).toBe('张三')
    // 操作列切换为 保存/取消
    expect(actionTd.querySelectorAll('.action-btn.save').length).toBe(1)
    expect(actionTd.querySelectorAll('.action-btn.danger').length).toBe(1)
    input!.value = '王五'
    actionTd.querySelector<HTMLButtonElement>('.action-btn.save')!.click()
    expect(cells(el)[0]!.textContent).toBe('王五')
    // 操作按钮不触发行选中
    expect(el.getAttribute('selected')).toBeNull()
  })

  it('操作列取消按钮：还原旧值并派发 oas-edit-cancel', () => {
    const el = editMount()
    let detail: unknown
    el.addEventListener('oas-edit-cancel', (e: Event) => (detail = (e as CustomEvent).detail))
    const tr = rows(el)[0]!
    const actionTd = tr.querySelectorAll('td')[4] as HTMLTableCellElement
    actionTd.querySelector<HTMLButtonElement>('.action-btn')!.click()
    const input = tr.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = 'X'
    actionTd.querySelector<HTMLButtonElement>('.action-btn.danger')!.click()
    expect(cells(el)[0]!.textContent).toBe('张三')
    expect(el.getAttribute('data')).toContain('"张三"')
    expect(detail).toEqual({
      rowIndex: 0,
      key: '张三',
      column: 'name',
      value: '张三',
      oldValue: '张三',
      oldRawValue: '张三',
    })
  })

  it('键盘：聚焦可编辑单元格按 Enter / F2 进入编辑', () => {
    const el = editMount()
    cells(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.shadowRoot!.querySelectorAll('input.cell-editor').length).toBe(1)
    cells(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    // F2 已处于编辑态，值保持
    expect(cellInput(el, 0, 0)!.value).toBe('张三')
  })

  it('外部重渲染（data 变化）时自动取消编辑，不留孤儿编辑器', () => {
    const el = editMount()
    cells(el)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(el.shadowRoot!.querySelectorAll('input.cell-editor').length).toBe(1)
    el.setAttribute('data', EDIT_DATA)
    expect(el.shadowRoot!.querySelector('input.cell-editor')).toBeNull()
    expect(el.shadowRoot!.querySelector('[data-editing="true"]')).toBeNull()
  })

  it('虚拟滚动下可编辑：窗口内单元格双击进入编辑', () => {
    const el = editMount({ height: '120', 'row-height': '40' })
    // 虚拟模式 tbody 首行是占位行，取首个数据行（tr.row）的首个 td
    const td = rows(el)[0]!.querySelector('td')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(td.querySelectorAll('input.cell-editor').length).toBe(1)
  })

  it('可编辑单元格：渲染铅笔图标（editable-cell 类 + aria-hidden + svg），不可编辑列无图标', () => {
    const el = editMount()
    const td = cells(el)[0]!
    expect(td.classList.contains('editable-cell')).toBe(true)
    const icon = td.querySelector<HTMLElement>('.cell-edit-icon')
    expect(icon!.getAttribute('aria-hidden')).toBe('true')
    expect(icon!.querySelectorAll('svg').length).toBe(1)
    // 不可编辑列：无图标与可编辑类
    const plain = cells(el)[2]!
    expect(plain.querySelector('.cell-edit-icon')).toBeNull()
    expect(plain.classList.contains('editable-cell')).toBe(false)
  })

  it('可编辑单元格 title：随 locale 提供本地化提示（zh 双击编辑 / en Double-click to edit）', () => {
    const el = editMount()
    expect(cells(el)[0]!.title).toBe('双击编辑')
    setLocale(en)
    expect(cells(el)[0]!.title).toBe('Double-click to edit')
    setLocale('zh-CN')
    expect(cells(el)[0]!.title).toBe('双击编辑')
  })

  it('可编辑单元格可感知线索样式：样式表含 hover/focus-visible/sticky 变体规则', () => {
    const el = editMount()
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('td.editable-cell')
    expect(style).toContain('td.editable-cell .cell-edit-icon')
    expect(style).toContain("td.editable-cell:not([data-editing='true']):hover")
    expect(style).toContain("td.editable-cell:not([data-editing='true']):focus-visible")
    // sticky 变体：吸顶行上 hover 底色与整行 hover 规则并存
    expect(style).toContain("tr[data-sticky='true'] td.editable-cell:not([data-editing='true']):hover")
    // 图标不拦截交互、过渡只走 opacity
    expect(style).toContain('pointer-events: none')
    expect(style).toContain('transition: opacity')
  })

  it('编辑中单元格（td.editing）不挂铅笔图标；退出编辑后恢复', () => {
    const el = editMount()
    const td = cells(el)[0]!
    expect(td.querySelectorAll('.cell-edit-icon').length).toBe(1)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    // 进入编辑：编辑器接管视觉，图标随内容清空移除
    expect(td.querySelector('.cell-edit-icon')).toBeNull()
    expect(td.querySelectorAll('input.cell-editor').length).toBe(1)
    // Esc 退出：单元格恢复展示并重新挂图标
    cellInput(el, 0, 0)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(td.querySelector('input.cell-editor')).toBeNull()
    expect(td.textContent).toBe('张三')
    expect(td.querySelectorAll('.cell-edit-icon').length).toBe(1)
  })

  it('受控模式退出编辑后铅笔图标恢复（exitEdit 路径重挂）', () => {
    const el = editMount({ 'edit-controlled': '' })
    const td = cells(el)[0]!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(td.querySelector('.cell-edit-icon')).toBeNull()
    cellInput(el, 0, 0)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(td.querySelectorAll('.cell-edit-icon').length).toBe(1)
  })
})

// 关联 label 点击豁免（a11y 通行语义：label 是控件的关联激活区域，点击等价于点击控件本身）。
// 缺陷史：label 不可聚焦，mousedown 默认动作把焦点从编辑器打到 body → 编辑器失焦（relatedTarget
// 为 null）被失焦提交链误判为「外部点击」→ 编辑被提交/拆除、用户输入丢失。修复后：编辑期间
// shadowRoot 级捕获监听命中关联 label 时取消默认动作 + 转发焦点进编辑器，并以短生命周期标记
// 豁免漏网失焦；未关联 label 与无 label 的点击路径语义零漂移。
const LABEL_EDIT_COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名', editable: true, editComponent: 'oas-input' },
  { key: 'memo', title: '备注', editable: true },
])

function mountLabelTable(): OASTable {
  const el = new OASTable()
  el.setAttribute('editable', '')
  el.setAttribute('row-key', 'name')
  el.setAttribute('columns', LABEL_EDIT_COLUMNS)
  el.setAttribute('data', JSON.stringify([{ name: '张三', memo: '初稿' }]))
  document.body.appendChild(el)
  return el
}

describe('OASTable 行内编辑：关联 label 点击豁免', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('组件编辑器（editComponent）：点击关联 label（htmlFor 命中）不退出编辑、焦点转发进 shadow 内控件、数据未提交', () => {
    const el = mountLabelTable()
    let edited = 0
    el.addEventListener('oas-edit', () => edited++)
    const td = cells(el).find((c) => c.getAttribute('data-col') === 'name')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const editor = td.querySelector<HTMLElement>('oas-input.cell-editor-component')!
    editor.id = 'qa-label-editor-target'
    const inner = editor.shadowRoot!.querySelector<HTMLInputElement>('input')!
    const label = document.createElement('label')
    label.htmlFor = 'qa-label-editor-target'
    label.textContent = '姓名标签'
    editor.before(label)
    // 真实点击序列：pointerdown/mousedown（默认动作会把焦点打到 body——旧实现此刻失焦提交拆编辑器）+ click
    label.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, composed: true }))
    label.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(td.querySelector<HTMLElement>('oas-input.cell-editor-component')?.tagName, 'label 点击不拆编辑器').toBe(
      'OAS-INPUT',
    )
    expect(td.getAttribute('data-editing'), '单元格保持编辑态').toBe('true')
    expect(edited, 'label 点击不触发提交').toBe(0)
    expect(editor.shadowRoot!.activeElement, '焦点转发进 shadow 内真实 input').toBe(inner)
    // 豁免窗口内漏网的一次失焦同样不提交（mousedown 默认动作先于 click 到达的兜底路径）
    editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(td.getAttribute('data-editing'), '豁免窗口内的漏网失焦不提交').toBe('true')
    expect(edited).toBe(0)
    // 豁免窗口过后真实失焦恢复提交语义（短生命周期，零行为漂移）
    inner.value = '张四'
    editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    expect(edited, '豁免窗口过后失焦照常提交').toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].name).toBe('张四')
  })

  it('原生 input 编辑器：htmlFor 命中（编辑器有 id 时）同样豁免并把焦点还给 td 内编辑器', async () => {
    const el = mountLabelTable()
    let edited = 0
    el.addEventListener('oas-edit', () => edited++)
    const td = cells(el).find((c) => c.getAttribute('data-col') === 'memo')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.id = 'qa-label-native-target'
    const label = document.createElement('label')
    label.htmlFor = 'qa-label-native-target'
    label.textContent = '备注标签'
    input.before(label)
    label.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(td.querySelector<HTMLInputElement>('input.cell-editor')?.value, '原生通道 label 点击不拆编辑器').toBe('初稿')
    expect(edited).toBe(0)
    expect(el.shadowRoot!.activeElement, '焦点还给 td 内原生编辑器').toBe(input)
    // 豁免窗口内漏网失焦同样被豁免
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(td.getAttribute('data-editing'), '豁免窗口内的漏网失焦不提交').toBe('true')
    expect(edited).toBe(0)
    // 等豁免窗口过期（0ms 短生命周期标记），此后失焦恢复提交语义
    await new Promise((r) => setTimeout(r, 0))
    input.value = '定稿'
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(edited, '豁免窗口过后失焦照常提交').toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].memo).toBe('定稿')
  })

  it('对照：label 未关联当前编辑器（htmlFor 不匹配）的按下不设豁免，真实失焦照常提交', async () => {
    const el = mountLabelTable()
    let edited = 0
    el.addEventListener('oas-edit', () => edited++)
    const td = cells(el).find((c) => c.getAttribute('data-col') === 'memo')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '定稿'
    const label = document.createElement('label')
    label.htmlFor = 'qa-unrelated-target'
    label.textContent = '无关标签'
    input.before(label)
    // 仅按下：不命中关联判定 → 不立豁免标记（真实浏览器里此刻 mousedown 默认动作已把焦点打到
    // body，等价于紧随的失焦；happy-dom 不模拟该默认动作，手工派发失焦验证提交语义未被豁免污染）
    label.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }))
    await new Promise((r) => setTimeout(r, 0))
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(edited, '未关联 label 不设豁免，失焦照常提交').toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].memo).toBe('定稿')
    expect(td.querySelector('input.cell-editor'), '提交后编辑器退出').toBeNull()
  })

  it('对照：未关联 label 的点击不设豁免（编辑格内点击让位编辑交互不再拆编辑），真实失焦照常提交', () => {
    const el = mountLabelTable()
    let edited = 0
    el.addEventListener('oas-edit', () => edited++)
    const td = cells(el).find((c) => c.getAttribute('data-col') === 'memo')!
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const input = td.querySelector<HTMLInputElement>('input.cell-editor')!
    input.value = '定稿'
    const label = document.createElement('label')
    label.htmlFor = 'qa-unrelated-target'
    label.textContent = '无关标签'
    input.before(label)
    // 点击落在编辑中的可编辑格内：行点击让位编辑交互（真实鼠标双击切格回归——行选中重建
    // 的 settleEdit 会先于双击判定静默拆掉进行中的编辑），编辑器不被拆、不走提交
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(td.querySelector('input.cell-editor'), '编辑格内点击不再静默拆编辑器').toBeInstanceOf(HTMLInputElement)
    expect(td.getAttribute('data-editing'), '编辑态保持').toBe('true')
    expect(edited, '该点击不派发提交').toBe(0)
    expect(JSON.parse(el.getAttribute('data')!)[0].memo).toBe('初稿')
    // 核心意图不变：未关联 label 不设豁免——随后真实失焦照常提交
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(edited, '未关联 label 点击不设豁免，失焦照常提交').toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].memo).toBe('定稿')
  })
})

const STICKY_COLUMNS = JSON.stringify([
  { key: 'id', title: 'ID', fixed: 'left', width: '60px' },
  { key: 'name', title: '姓名' },
  { key: 'age', title: '年龄', fixed: 'right', width: '80px' },
])
const STICKY_DATA = JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ id: i, name: `行${i}`, age: 20 + i })))

describe('OASTable 吸顶行（sticky-rows）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('sticky-rows=N：前 N 行标记吸顶并写入 top 偏移，其余行不受影响', () => {
    const el = mount({ 'sticky-rows': '2', columns: STICKY_COLUMNS, data: STICKY_DATA })
    const trs = rows(el)
    expect(trs[0]!.getAttribute('data-sticky')).toBe('true')
    expect(trs[1]!.getAttribute('data-sticky')).toBe('true')
    expect(trs[2]!.getAttribute('data-sticky')).toBeNull()
    // happy-dom 无排版：thead 高度 0 → top 全为 0px（真实高度由浏览器排版，人工复核）
    expect((trs[0]!.querySelector('td') as HTMLElement).style.top).toBe('0px')
    expect((trs[1]!.querySelector('td') as HTMLElement).style.top).toBe('0px')
    expect((trs[2]!.querySelector('td') as HTMLElement).style.top).toBe('')
    // 样式表含吸顶规则
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain("tr[data-sticky='true'] td")
  })

  it('sticky-rows 与固定列共存：吸顶行保留横向固定偏移', () => {
    const el = mount({ 'sticky-rows': '1', columns: STICKY_COLUMNS, data: STICKY_DATA })
    const tr = rows(el)[0]!
    expect(tr.getAttribute('data-sticky')).toBe('true')
    const tds = tr.querySelectorAll('td')
    expect(tds[0]!.getAttribute('data-fixed')).toBe('left')
    expect((tds[0] as HTMLElement).style.left).toBe('0px')
    expect((tds[0] as HTMLElement).style.top).toBe('0px')
    expect(tds[2]!.getAttribute('data-fixed')).toBe('right')
    expect((tds[2] as HTMLElement).style.right).toBe('0px')
  })

  it('虚拟滚动 + sticky-rows：吸顶行恒渲染，滚动后仍位于列表顶部', async () => {
    const el = mount({
      height: '120',
      'row-height': '40',
      'sticky-rows': '2',
      columns: JSON.stringify([
        { key: 'id', title: 'ID' },
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ id: i, name: `行${i}`, age: i }))),
    })
    expect(rows(el)[0]!.getAttribute('data-sticky')).toBe('true')
    expect(rows(el)[1]!.getAttribute('data-sticky')).toBe('true')
    const wrap = scrollWrap(el)
    wrap.scrollTop = 2000
    wrap.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const trs = rows(el)
    // 滚到底后吸顶行仍在
    expect(trs[0]!.getAttribute('data-sticky')).toBe('true')
    expect(trs[1]!.getAttribute('data-sticky')).toBe('true')
    expect(trs.at(-1)!.textContent).toContain('行49')
  })

  it('sticky-rows 未设置时不写入吸顶标记', () => {
    const el = mount()
    expect(rows(el)[0]!.getAttribute('data-sticky')).toBeNull()
  })

  it('sticky-rows 非法值回退为不吸顶', () => {
    const el = mount({ 'sticky-rows': 'abc', columns: STICKY_COLUMNS, data: STICKY_DATA })
    expect(rows(el)[0]!.getAttribute('data-sticky')).toBeNull()
  })
})

describe('OASTable size 密度档位', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('size 参与观察：small/medium/large 三档，默认 medium（无 size 属性）', () => {
    expect(OASTable.observedAttributes).toContain('size')
    const el = mount()
    expect(el.getAttribute('size')).toBeNull() // 默认不写 attribute，CSS 落 medium 档
    el.setAttribute('size', 'small')
    expect(el.getAttribute('size')).toBe('small') // attribute 保留，:host([size]) 选择器命中
    el.setAttribute('size', 'large')
    expect(el.getAttribute('size')).toBe('large')
  })

  it('size 非法值回落 medium（无档位匹配）且 console.warn 一次（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ size: 'huge' })
    // 非法值不匹配任何 :host([size=...]) 档位选择器 → 视觉自然回落 medium 默认
    expect(el.getAttribute('size')).toBe('huge')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).toContain('oas-table')
    el.setAttribute('size', 'huge') // 同值不重复告警
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('size 合法值不告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const s of ['small', 'medium', 'large']) {
      const el = mount({ size: s })
      el.remove()
    }
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('OASTable 列设置（column-keys / hidden）', () => {
  it('column-keys 过滤列：不在列表的列不渲染', () => {
    const el = mount({ 'column-keys': '["name"]' })
    const hs = headers(el).map((h) => h.getAttribute('data-key'))
    expect(hs).toEqual(['name'])
  })

  it('column-keys 控制顺序：按列表顺序渲染', () => {
    const el = mount({ 'column-keys': '["age","name"]' })
    const hs = headers(el).map((h) => h.getAttribute('data-key'))
    expect(hs).toEqual(['age', 'name'])
  })

  it('TableColumn.hidden=true 的列不渲染', () => {
    const cols = JSON.stringify([
      { key: 'name', title: '姓名' },
      { key: 'age', title: '年龄', hidden: true },
    ])
    const el = mount({ columns: cols })
    const hs = headers(el).map((h) => h.getAttribute('data-key'))
    expect(hs).toEqual(['name'])
  })

  it('无 column-keys/hidden 时渲染全部列（向后兼容）', () => {
    const el = mount()
    expect(headers(el).length).toBe(2)
  })

  it('setColumnOrder：写回 column-keys 且派发 oas-column-order', () => {
    const el = mount()
    const order = { keys: [] as string[] }
    el.addEventListener('oas-column-order', (e) => (order.keys = (e as CustomEvent).detail.keys))
    el.setColumnOrder(['age', 'name'])
    expect(el.getAttribute('column-keys')).toBe('["age","name"]')
    expect(order.keys).toEqual(['age', 'name'])
    expect(headers(el).map((h) => h.getAttribute('data-key'))).toEqual(['age', 'name'])
  })

  it('setColumnWidth：写回 columns 宽度且派发 oas-column-resize', () => {
    const el = mount()
    const resize = { key: '', width: 0 }
    el.addEventListener('oas-column-resize', (e) => {
      ;(resize.key = (e as CustomEvent).detail.key), (resize.width = (e as CustomEvent).detail.width)
    })
    el.setColumnWidth('name', 160)
    expect(resize.key).toBe('name')
    expect(resize.width).toBe(160)
    const cols = JSON.parse(el.getAttribute('columns')!) as Array<{ key: string; width?: string }>
    expect(cols.find((c) => c.key === 'name')?.width).toBe('160px')
  })

  it('列设置 controller 注入：表头 th 带 draggable（能力已挂在组装类）', () => {
    const el = mount()
    const headTh = el.shadowRoot!.querySelectorAll('th[data-key]')[0]!
    expect(headTh.getAttribute('draggable')).toBe('true')
  })
})

describe('OASTable 单元格渲染与 hidden（实测缺陷回归）', () => {
  it('#9 尊重 [hidden]：table.hidden=true 时 display:none（:host 覆盖修复）', () => {
    const el = mount()
    expect(readShadowStyleText(el.shadowRoot!)).toMatch(/:host\(\[hidden\]\)\s*\{\s*display:\s*none/)
    el.hidden = true
    expect(getComputedStyle(el).display).toBe('none')
  })

  it('#8 单元格 render 返回元素（tag/avatar/badge 富内容）直接挂载（非纯文本）', () => {
    const el = new OASTable()
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'status', title: '状态' },
      ]),
    )
    el.setAttribute('data', JSON.stringify([{ name: '张三', status: '启用' }]))
    // property 通道传含 render 函数（返回 span 元素）
    el.columns = [
      { key: 'name', title: '姓名' },
      {
        key: 'status',
        title: '状态',
        render: (row: Record<string, unknown>) => {
          const span = document.createElement('span')
          span.textContent = `[${String(row.status)}]`
          return span
        },
      },
    ]
    document.body.appendChild(el)
    const r = rows(el)[0]!
    const cells = r.querySelectorAll('td')
    // status 列（第 2 列）应含 span 元素而非纯文本
    const statusCell = cells[1]!
    expect(statusCell.querySelector('span')!.textContent).toBe('[启用]')
    // 单元格挂载的是 span 元素（非单个纯文本节点）：firstChild 为元素
    expect(statusCell.firstChild!.nodeType).toBe(Node.ELEMENT_NODE)
  })
})

describe('OASTable 多列排序（multi-sort）', () => {
  const MULTI_COLS = JSON.stringify([
    { key: 'age', title: '年龄', sortable: true },
    { key: 'name', title: '姓名', sortable: true },
  ])
  const MULTI_DATA = JSON.stringify([
    { age: 30, name: '张三' },
    { age: 25, name: '阿花' },
    { age: 30, name: '李四' },
    { age: 25, name: '赵六' },
  ])

  const click = (el: OASTable, th: HTMLElement, opts: { shift?: boolean } = {}) => {
    th.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, shiftKey: !!opts.shift }))
  }
  const head = (el: OASTable, key: string): HTMLElement =>
    el.shadowRoot!.querySelector(`th[data-key="${key}"]`)! as HTMLElement

  it('shift 点击两列累积排序：multi-sort 写回且行排序正确', () => {
    const el = mount({ columns: MULTI_COLS, data: MULTI_DATA })
    click(el, head(el, 'age'), { shift: true })
    click(el, head(el, 'name'), { shift: true })
    expect(el.getAttribute('multi-sort')).toBe('[{"key":"age","order":"asc"},{"key":"name","order":"asc"}]')
    // age asc 分组（25 组前、30 组后），组内 name asc 按码点排序：赵(0x8D75)<阿(0x963F)、张(0x5F20)<李(0x674E)
    const cells = rows(el).map((r) => (r.querySelectorAll('td')[1]?.textContent ?? '').trim())
    expect(cells).toEqual(['赵六', '阿花', '张三', '李四'])
  })

  it('多列表头渲染排序序号（data-sort-index）', () => {
    const el = mount({ columns: MULTI_COLS, data: MULTI_DATA })
    click(el, head(el, 'age'), { shift: true })
    click(el, head(el, 'name'), { shift: true })
    expect(head(el, 'age').getAttribute('data-sort-index')).toBe('1')
    expect(head(el, 'name').getAttribute('data-sort-index')).toBe('2')
    expect(head(el, 'age').textContent).toContain('1')
    expect(head(el, 'age').querySelector('.sort-index')?.textContent).toBe('1')
  })

  it('普通点击重置为仅当前列（清除 multi-sort 回退 sort-key）', () => {
    const el = mount({ columns: MULTI_COLS, data: MULTI_DATA })
    click(el, head(el, 'age'), { shift: true })
    click(el, head(el, 'name'), { shift: true })
    click(el, head(el, 'name'))
    expect(el.getAttribute('multi-sort')).toBeNull()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(el.getAttribute('sort-order')).toBe('desc')
  })

  it('shift 点击已排序列切换 asc→desc→移除', () => {
    const el = mount({ columns: MULTI_COLS, data: MULTI_DATA })
    click(el, head(el, 'age'), { shift: true })
    click(el, head(el, 'name'), { shift: true })
    click(el, head(el, 'age'), { shift: true })
    expect(el.getAttribute('multi-sort')).toBe('[{"key":"age","order":"desc"},{"key":"name","order":"asc"}]')
    click(el, head(el, 'age'), { shift: true })
    // 移除 age 后只剩 name 单列 → 回退为 sort-key 单列模式（向后兼容）
    expect(el.getAttribute('multi-sort')).toBeNull()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(el.getAttribute('sort-order')).toBe('asc')
  })
})

describe('OASTable 序号列与省略号', () => {
  it('#10 序号列：serialNumber 列显示行序号（从 1 递增）', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'index', title: '序号', serialNumber: true },
        { key: 'name', title: '姓名' },
      ]),
      data: DATA,
    })
    const cells = rows(el).map((r) => (r.querySelectorAll('td')[0]?.textContent ?? '').trim())
    expect(cells).toEqual(['1', '2', '3'])
  })

  it('#10 序号列不取数据字段值（row.key 无 index 字段也不报错）', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'index', title: '序号', serialNumber: true },
        { key: 'name', title: '姓名' },
      ]),
    })
    // 数据行值取 row[index] 为 undefined，serialNumber 不计入数据，仍显示序号
    expect(rows(el)[0]!.querySelectorAll('td')[0]!.textContent).toBe('1')
  })

  it('#11 省略号：ellipsis 列加 class 且设 title 提示全文', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名', ellipsis: true },
        { key: 'age', title: '年龄' },
      ]),
      data: DATA,
    })
    const td = rows(el)[0]!.querySelector('td[data-col="name"]')!
    expect(td.classList.contains('cell-ellipsis')).toBe(true)
    expect(td.getAttribute('title')).toBe('张三')
  })
})

describe('OASTable 多级表头（children）', () => {
  const GROUP_COLS = JSON.stringify([
    {
      key: 'base',
      title: '基础信息',
      children: [
        { key: 'name', title: '姓名', sortable: true },
        { key: 'age', title: '年龄' },
      ],
    },
    { key: 'city', title: '城市' },
  ])

  it('#12 组列渲染：组表头 colspan=子叶子数，叶子列落位底行且 rowspan 盖到底部', () => {
    const el = mount({ columns: GROUP_COLS, data: DATA })
    const roots = el.shadowRoot!.querySelectorAll('thead > tr')!
    // 树深 2 → 表头两行
    expect(roots.length).toBe(2)
    // 组表头：基础信息 colspan=2 rowspan=1
    const group = el.shadowRoot!.querySelector('th.header-group')!
    expect(group.textContent).toBe('基础信息')
    expect(group.getAttribute('colspan')).toBe('2')
    expect(group.getAttribute('rowspan')).toBe('1')
    // 顶层的城市是叶子，rowspan=树深(2)，从第 0 行盖到底
    const city = el.shadowRoot!.querySelector('th[data-key="city"]')!
    expect(city.getAttribute('rowspan')).toBe('2')
    // 底行叶子：name/age rowspan=1
    expect(el.shadowRoot!.querySelector('th[data-key="name"]')!.getAttribute('rowspan')).toBe('1')
    expect(el.shadowRoot!.querySelector('th[data-key="age"]')!.getAttribute('rowspan')).toBe('1')
    // 表头叶子总数 = 可见叶子数 3（name/age/city）
    expect(el.shadowRoot!.querySelectorAll('th[data-key]').length).toBe(3)
  })

  it('#12 扁平渲染：数据行按叶子列渲染与底行表头对齐（每行 td=叶子数）', () => {
    const el = mount({ columns: GROUP_COLS, data: DATA })
    const tds = rows(el)[0]!.querySelectorAll('td').length
    expect(tds).toBe(3)
    // 顺序 = 深度优先叶子展开：姓名/年龄/城市
    const cols = [...rows(el)[0]!.querySelectorAll('td')].map((td) => td.getAttribute('data-col'))
    expect(cols).toEqual(['name', 'age', 'city'])
  })

  it('#12 排序作用于叶子列：点击叶子表头排序并派发事件', () => {
    const el = mount({ columns: GROUP_COLS, data: DATA })
    let detail: unknown
    el.addEventListener('oas-sort-change', (e: Event) => (detail = (e as CustomEvent).detail))
    const nameTh = el.shadowRoot!.querySelector('th[data-key="name"]')!
    nameTh.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(detail).toEqual({ key: 'name', order: 'asc' })
    // 张(0x5F20) < 李(0x674E) < 王(0x738B)，已升序，行首为张三
    expect(rows(el)[0]!.textContent).toContain('张三')
  })

  it('#12 多级表头与 checkable：全选表头占首行并 rowspan 盖到底部', () => {
    const el = mount({ columns: GROUP_COLS, data: DATA, checkable: '' })
    const check = el.shadowRoot!.querySelector('thead th.check-cell')!
    expect(check.getAttribute('rowspan')).toBe('2')
    // 数据行首列为选择列
    expect(rows(el)[0]!.querySelectorAll('td.check-cell').length).toBe(1)
  })
})

describe('OASTable 分页（pagination）', () => {
  const PAG_COLS = JSON.stringify([
    { key: 'name', title: '姓名' },
    { key: 'age', title: '年龄' },
  ])
  const PAG_DATA = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ name: 'n' + i, age: i })))

  it('#13 开启分页：只渲染当前页（page-size 行），并挂载 oas-pagination', () => {
    const el = mount({ columns: PAG_COLS, data: PAG_DATA, pagination: '', 'page-size': '5' })
    expect(rows(el).length).toBe(5)
    const pag = el.shadowRoot!.querySelector('.pagination oas-pagination')
    expect(pag!.getAttribute('total')).toBe('12')
    expect(pag!.getAttribute('page-size')).toBe('5')
    expect(pag!.getAttribute('current')).toBe('1')
    // 未开启分页时不挂载分页器
    const el2 = mount({ columns: PAG_COLS, data: PAG_DATA })
    expect(el2.shadowRoot!.querySelector('.pagination oas-pagination')).toBeNull()
  })

  it('#13 翻页：写回 current 并派发 page-change，重渲染下一页', () => {
    const el = mount({ columns: PAG_COLS, data: PAG_DATA, pagination: '', 'page-size': '5' })
    let detail: unknown
    el.addEventListener('oas-page-change', (e: Event) => (detail = (e as CustomEvent).detail))
    const pag = el.shadowRoot!.querySelector('.pagination oas-pagination')!
    pag.dispatchEvent(new CustomEvent('oas-change', { detail: { page: 2 }, bubbles: true }))
    expect(el.getAttribute('current')).toBe('2')
    expect(rows(el).length).toBe(5)
    expect(rows(el)[0]!.textContent).toContain('n5')
    expect(detail).toEqual({ page: 2, pageSize: 5 })
  })

  it('#13 全局排序后分页：排序作用于全量数据再切片', () => {
    const el = mount({
      columns: PAG_COLS,
      data: PAG_DATA,
      pagination: '',
      'page-size': '5',
      'sort-key': 'age',
      'sort-order': 'asc',
    })
    // 全局 age 升序，第 1 页为 age 0-4（n0..n4）
    expect(rows(el)[0]!.textContent).toContain('n0')
    // 跳到第 3 页：只剩 age 10-11 两行
    el.setAttribute('current', '3')
    expect(rows(el).length).toBe(2)
    expect(rows(el)[0]!.textContent).toContain('n10')
    expect(rows(el)[1]!.textContent).toContain('n11')
  })
})

describe('OASTable 外部数据分页（total）', () => {
  const T_COLS = JSON.stringify([
    { key: 'id', title: 'ID' },
    { key: 'name', title: '姓名' },
  ])
  // 模拟服务端返回的当前页切片：每页 5 条时第 2 页只有 2 行（总 12 条）
  const serverPage = (page: number, size: number, total: number) =>
    JSON.stringify(
      Array.from({ length: Math.min(size, Math.max(0, total - (page - 1) * size)) }, (_, i) => ({
        id: (page - 1) * size + i + 1,
        name: `n${(page - 1) * size + i}`,
      })),
    )

  it('total 进 observedAttributes', () => {
    expect(OASTable.observedAttributes).toContain('total')
  })

  it('外部 total：data 视为当前页切片（不内部切片），总数直通分页器', () => {
    // data 只有尾页 2 行但 total=47：分页器按 47 显示页数，data 不再被切片/填充
    const el = mount({
      columns: T_COLS,
      data: serverPage(10, 5, 47),
      pagination: '',
      'page-size': '5',
      total: '47',
      current: '10',
    })
    expect(rows(el).length).toBe(2)
    expect(rows(el)[0]!.textContent).toContain('n45')
    const pag = el.shadowRoot!.querySelector('.pagination oas-pagination')!
    expect(pag.getAttribute('total')).toBe('47')
    expect(pag.getAttribute('page-size')).toBe('5')
    expect(pag.getAttribute('current')).toBe('10')
  })

  it('外部 total 翻页：写回 current + 派发 page-change，数据由宿主换（组件不切片）', () => {
    const el = mount({ columns: T_COLS, data: serverPage(1, 5, 47), pagination: '', 'page-size': '5', total: '47' })
    let detail: unknown
    let servedData = ''
    el.addEventListener('oas-page-change', (e: Event) => {
      detail = (e as CustomEvent).detail
      // 宿主模拟服务端换页：写回当前页数据
      servedData = serverPage((detail as { page: number }).page, 5, 47)
      el.setAttribute('data', servedData)
    })
    const pag = el.shadowRoot!.querySelector('.pagination oas-pagination')!
    pag.dispatchEvent(new CustomEvent('oas-change', { detail: { page: 2 }, bubbles: true }))
    expect(el.getAttribute('current')).toBe('2')
    expect(detail).toEqual({ page: 2, pageSize: 5 })
    expect(rows(el).length).toBe(5)
    expect(rows(el)[0]!.textContent).toContain('n5')
  })

  it('外部 total + 越界 current：按 total 推导页数钳制并写回', () => {
    // total=12 / pageSize=5 → 3 页；current=9 越界钳到 3
    const el = mount({
      columns: T_COLS,
      data: serverPage(9, 5, 12),
      pagination: '',
      'page-size': '5',
      total: '12',
      current: '9',
    })
    expect(el.getAttribute('current')).toBe('3')
  })

  it('外部 total=0（服务端空集）：渲染空态 + 分页器 total=0', () => {
    const el = mount({ columns: T_COLS, data: '[]', pagination: '', 'page-size': '5', total: '0' })
    expect(el.shadowRoot!.querySelectorAll('tbody .empty').length).toBe(1)
    expect(el.shadowRoot!.querySelector('.pagination oas-pagination')!.getAttribute('total')).toBe('0')
  })

  it('total 非法值（非数字/负数）：忽略并回落内部切片模式（回归保护）', () => {
    const data = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `n${i}` })))
    for (const bad of ['abc', '-3', ' ']) {
      const el = mount({ columns: T_COLS, data, pagination: '', 'page-size': '5', total: bad })
      expect(rows(el).length, `total="${bad}" 应回落内部切片为 5 行`).toBe(5)
      expect(el.shadowRoot!.querySelector('.pagination oas-pagination')!.getAttribute('total')).toBe('12')
    }
  })

  it('未设 total：内部切片行为不变（回归保护）', () => {
    const data = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ id: i + 1, name: `n${i}` })))
    const el = mount({ columns: T_COLS, data, pagination: '', 'page-size': '5' })
    expect(rows(el).length).toBe(5)
    expect(el.shadowRoot!.querySelector('.pagination oas-pagination')!.getAttribute('total')).toBe('12')
  })
})

describe('OASTable 列过滤（filter）', () => {
  const FILTER_COLS = JSON.stringify([
    {
      key: 'name',
      title: '姓名',
      filterable: true,
      filters: [
        { label: '张三', value: '张三' },
        { label: '李四', value: '李四' },
      ],
    },
    { key: 'age', title: '年龄' },
  ])

  it('#14 数据层过滤：filter-values 按列值过滤行', () => {
    const el = mount({ columns: FILTER_COLS, data: DATA, 'filter-values': '{"name":"李四"}' })
    expect(rows(el).length).toBe(1)
    expect(rows(el)[0]!.textContent).toContain('李四')
  })

  it('#14 filterMatch 自定义匹配器', () => {
    // filterMatch 是函数，走 columns property 通路（JSON attribute 丢函数）
    const el = new OASTable()
    el.columns = [
      {
        key: 'age',
        title: '年龄',
        filterable: true,
        filterMatch: (c: unknown, fv: string | number) => Number(c) >= Number(fv),
      },
      { key: 'name', title: '姓名' },
    ]
    el.setAttribute('data', DATA)
    el.setAttribute('filter-values', '{"age":30}')
    document.body.appendChild(el)
    // age >= 30：张三(30)/王五(35)
    const names = rows(el).map((r) => r.querySelector('td[data-col="name"]')?.textContent)
    expect(names).toEqual(['张三', '王五'])
    expect(rows(el).length).toBe(2)
  })

  it('#14 过滤 + 分页：总数与页数反映过滤后数据', () => {
    const el = mount({
      columns: FILTER_COLS,
      data: DATA,
      pagination: '',
      'page-size': '1',
      'filter-values': '{"name":"张三"}',
    })
    // 过滤后只剩 1 行
    expect(rows(el).length).toBe(1)
    const pag = el.shadowRoot!.querySelector('.pagination oas-pagination')
    expect(pag!.getAttribute('total')).toBe('1')
  })

  it('#14 filterable 表头渲染过滤触发器，点击弹出选项并能应用', () => {
    const el = mount({ columns: FILTER_COLS, data: DATA })
    const btn = el.shadowRoot!.querySelector('th[data-key="name"] .filter-btn')!
    ;(btn as HTMLElement).click()
    const panel = el.shadowRoot!.querySelector('.filter-panel')!
    // 选项含张三/李四（列级 filters）
    expect([...panel.querySelectorAll('.filter-option')].map((o) => o.textContent)).toEqual(['张三', '李四'])
    let detail: unknown
    el.addEventListener('oas-filter-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(panel.querySelectorAll('.filter-option')[1] as HTMLElement).click()
    expect(el.getAttribute('filter-values')).toBe('{"name":"李四"}')
    expect(detail).toEqual({ filters: { name: '李四' } })
    expect(rows(el).length).toBe(1)
    expect(rows(el)[0]!.textContent).toContain('李四')
    // 应用后弹层关闭
    expect(el.shadowRoot!.querySelector('.filter-panel')).toBeNull()
  })

  it('#14 过滤面板定位走共享 floating 引擎（bottom-start 锚定 + 视口夹取）', () => {
    floatingSpy.placements.length = 0
    const el = mount({ columns: FILTER_COLS, data: DATA })
    const btn = el.shadowRoot!.querySelector('th[data-key="name"] .filter-btn')! as HTMLElement
    ;(btn as HTMLElement).click()
    const panel = el.shadowRoot!.querySelector('.filter-panel')! as HTMLElement
    // 定位经 computePosition（bottom-start），其结果写入面板 left/top
    expect(floatingSpy.placements).toContain('bottom-start')
    expect(panel.style.left).not.toBe('')
    expect(panel.style.top).not.toBe('')
    // 视口夹取：happy-dom 视口 1024x768，collisionPadding 默认 4
    expect(parseFloat(panel.style.left)).toBeGreaterThanOrEqual(4)
    expect(parseFloat(panel.style.top)).toBeGreaterThanOrEqual(4)
  })
})

describe('OASTable 合并单元格（merge）', () => {
  const MERGE_COLS = JSON.stringify([
    { key: 'dept', title: '部门', merge: true },
    { key: 'name', title: '姓名' },
  ])
  const MERGE_DATA = JSON.stringify([
    { dept: '研发', name: '张三' },
    { dept: '研发', name: '李四' },
    { dept: '市场', name: '王五' },
  ])

  it('#15 merge 列连续相同值合并 rowspan，后续行去掉该列 td', () => {
    const el = mount({ columns: MERGE_COLS, data: MERGE_DATA })
    const trs = rows(el)
    const dept0 = trs[0]!.querySelector('td[data-col="dept"]')!
    expect(dept0.getAttribute('rowspan')).toBe('2')
    expect(trs[1]!.querySelector('td[data-col="dept"]')).toBeNull()
    // 第三行（市场）非连续，td 保留
    expect(trs[2]!.querySelectorAll('td[data-col="dept"]').length).toBe(1)
    expect(trs[1]!.querySelector('td[data-col="name"]')!.textContent).toBe('李四')
  })

  it('#15 合并与 checkable：merge 列 td 索引区分选择列', () => {
    const el = mount({ columns: MERGE_COLS, data: MERGE_DATA, checkable: '' })
    const trs = rows(el)
    expect(trs[0]!.querySelector('td[data-col="dept"]')!.getAttribute('rowspan')).toBe('2')
    expect(trs[1]!.querySelector('td[data-col="dept"]')).toBeNull()
    // 选择列仍在每行显示
    expect(trs[1]!.querySelectorAll('td.check-cell').length).toBe(1)
  })

  it('#15 不同值不合并', () => {
    const el = mount({
      columns: MERGE_COLS,
      data: JSON.stringify([
        { dept: '研发', name: '张三' },
        { dept: '市场', name: '王五' },
      ]),
    })
    const trs = rows(el)
    // 不同值不合并：两行各保留 dept td
    expect(trs[0]!.querySelectorAll('td[data-col="dept"]').length).toBe(1)
    expect(trs[1]!.querySelectorAll('td[data-col="dept"]').length).toBe(1)
  })
})

describe('OASTable 子元素声明式通道（oas-table-column）', () => {
  const mountChild = (inner: string, attrs: Record<string, string> = {}): OASTable => {
    const el = new OASTable()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = inner
    document.body.appendChild(el)
    return el
  }

  it('#16 子元素渲染列：oas-table-column 声明列 + 布尔字段映射（sortable）', () => {
    const el = mountChild(
      '<oas-table-column key="name" title="姓名" sortable></oas-table-column>' +
        '<oas-table-column key="age" title="年龄"></oas-table-column>',
    )
    el.setAttribute('data', DATA)
    expect(headers(el).length).toBe(2)
    const nameTh = el.shadowRoot!.querySelector('th[data-key="name"]')!
    expect(nameTh.textContent).toContain('姓名')
    expect(nameTh.classList.contains('sortable')).toBe(true)
    expect(rows(el).length).toBe(3)
  })

  it('子元素通道 + cellTemplate 模板 + setColumnWidth：不崩表、模板不丢（回归：JSON 回写把 DOM 模板序列化成 {} 后重解析渲染抛错）', () => {
    const el = mountChild(
      '<oas-table-column data-key="name" title="姓名"><template><strong>{{row.name}}</strong></template></oas-table-column>' +
        '<oas-table-column data-key="age" title="年龄"></oas-table-column>',
    )
    el.setAttribute('data', DATA)
    // resize 前：模板渲染生效
    expect(rows(el)[0]!.querySelector('td[data-col="name"] strong')?.textContent).toBe('张三')
    // 列宽调整（列设置控制器的公共 sink）：不得抛错、不得整表崩、模板保留、不写回 columns attribute
    expect(() => el.setColumnWidth('name', 240)).not.toThrow()
    expect(rows(el).length, 'resize 后整表仍渲染').toBe(3)
    expect(rows(el)[0]!.querySelector('td[data-col="name"] strong')?.textContent, '模板不丢').toBe('张三')
    expect(el.getAttribute('columns'), '含模板的列定义不回写 columns attribute（序列化会毁模板）').toBeNull()
    // 宽度落到声明源：子元素 width attribute
    expect(el.querySelector('oas-table-column[data-key="name"]')!.getAttribute('width')).toBe('240px')
  })

  it('子元素通道 + headerTemplate 模板 + setColumnWidth：表头模板不丢（同源回归）', () => {
    const el = mountChild(
      '<oas-table-column data-key="name"><template data-role="header"><em>H姓名</em></template></oas-table-column>' +
        '<oas-table-column data-key="age" title="年龄"></oas-table-column>',
    )
    el.setAttribute('data', DATA)
    expect(el.shadowRoot!.querySelector('th[data-key="name"] em')?.textContent).toBe('H姓名')
    expect(() => el.setColumnWidth('name', 200)).not.toThrow()
    expect(el.shadowRoot!.querySelector('th[data-key="name"] em')?.textContent, '表头模板不丢').toBe('H姓名')
    expect(rows(el).length).toBe(3)
    expect(el.getAttribute('columns')).toBeNull()
  })

  it('子元素通道无模板时 setColumnWidth 维持既有契约：回写 columns attribute（现状回归）', () => {
    const el = mountChild(
      '<oas-table-column data-key="name" title="姓名"></oas-table-column>' +
        '<oas-table-column data-key="age" title="年龄"></oas-table-column>',
    )
    el.setAttribute('data', DATA)
    el.setColumnWidth('name', 240)
    const cols = JSON.parse(el.getAttribute('columns') ?? '[]') as Array<{ key: string; width?: string }>
    expect(cols.find((c) => c.key === 'name')?.width).toBe('240px')
  })

  it('#16 title 缺省时取默认插槽文本（trim）', () => {
    const el = mountChild('<oas-table-column key="name">  姓名  </oas-table-column>')
    expect(el.shadowRoot!.querySelector('th[data-key="name"]')!.textContent).toBe('姓名')
  })

  it('#16 key 双通道：data-key 兜底读取（key 是 Vue 模板保留字会被剥离，Vue 宿主用 data-key）', () => {
    const el = mountChild(
      '<oas-table-column data-key="name" title="姓名"></oas-table-column>' +
        '<oas-table-column data-key="age" title="年龄"></oas-table-column>',
    )
    el.setAttribute('data', DATA)
    // data-key 应等价生效：表头按 key 关联 + 单元格按 row[key] 取值（此前 key 单通道在 Vue 下全空）
    expect(el.shadowRoot!.querySelector('th[data-key="name"]')!.textContent).toContain('姓名')
    const firstRowCells = el.shadowRoot!.querySelectorAll('tbody tr.row:first-child td')
    expect(firstRowCells[0]!.textContent).toBe('张三')
    expect(firstRowCells[1]!.textContent).toBe('30')
  })

  it('#16 嵌套子列表达多级表头（children → 组头 colspan）', () => {
    const el = mountChild(
      '<oas-table-column key="base" title="基础信息">' +
        '<oas-table-column key="name" title="姓名"></oas-table-column>' +
        '<oas-table-column key="age" title="年龄" sortable></oas-table-column>' +
        '</oas-table-column>' +
        '<oas-table-column key="city" title="城市"></oas-table-column>',
    )
    const group = el.shadowRoot!.querySelector('th.header-group')!
    expect(group.textContent).toBe('基础信息')
    expect(group.getAttribute('colspan')).toBe('2')
    expect(el.shadowRoot!.querySelectorAll('th[data-key]').length).toBe(3)
  })

  it('#16 columns attribute 优先于子元素声明式通道', () => {
    const el = mountChild('<oas-table-column key="name" title="姓名" sortable></oas-table-column>', {
      columns: '[{"key":"name","title":"姓名"}]',
    })
    // 显式 columns attr 生效：name 列无 sortable
    const nameTh = el.shadowRoot!.querySelector('th[data-key="name"]')!
    expect(nameTh.classList.contains('sortable')).toBe(false)
    expect(headers(el).length).toBe(1)
  })

  it('#16 动态增删子元素（MutationObserver）自动更新列', () => {
    const el = mountChild('<oas-table-column key="name" title="姓名"></oas-table-column>')
    expect(headers(el).length).toBe(1)
    const newCol = document.createElement('oas-table-column')
    newCol.setAttribute('key', 'age')
    newCol.setAttribute('title', '年龄')
    el.appendChild(newCol)
    return new Promise<void>((res) =>
      setTimeout(() => {
        expect(headers(el).length).toBe(2)
        res()
      }, 0),
    )
  })

  it('#17 cellTemplate 模板单元格：<template> + {{row.字段}} 插值水合', () => {
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.innerHTML =
      '<oas-table-column key="name" title="姓名"><template><button class="cell-btn">{{row.name}}</button></template></oas-table-column>' +
      '<oas-table-column key="age" title="年龄"></oas-table-column>'
    document.body.appendChild(el)
    // 首行 name 单元格应为被水合的 <button>（含 row.name 值）
    const btn = rows(el)[0]!.querySelector('td[data-col="name"] button.cell-btn')!
    expect(btn.textContent).toBe('张三')
  })

  it('#17 cellTemplate 属性插值 + 缺省空串', () => {
    const el = new OASTable()
    el.setAttribute('data', JSON.stringify([{ name: '张三' }]))
    const tpl = document.createElement('template')
    tpl.innerHTML = '<a href="/u/{{row.name}}">{{row.name}} <b>{{row.missing}}</b></a>'
    el.columns = [{ key: 'name', title: '姓名', cellTemplate: tpl }]
    document.body.appendChild(el)
    const a = rows(el)[0]!.querySelector('td[data-col="name"] a')!
    expect(a.getAttribute('href')).toBe('/u/张三')
    expect(a.querySelector('b')!.textContent).toBe('')
  })

  it('#18 headerTemplate 自定义列头：<template data-role="header"> 渲染 th 内容', () => {
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.innerHTML =
      '<oas-table-column key="name" title="姓名" sortable><template data-role="header"><span class="hd"><i>★</i> 姓名</span></template></oas-table-column>'
    document.body.appendChild(el)
    const th = el.shadowRoot!.querySelector('th[data-key="name"]')!
    expect(th.querySelectorAll('span.hd').length).toBe(1)
    expect(th.querySelector('span.hd')!.textContent).toBe('★ 姓名')
    // 自定义列头下排序图标仍需追加（自动排序可用）
    expect(th.querySelectorAll('.sort-icon').length).toBe(1)
    // 单元格不应用 header 模板（仍为普通文本）
    expect(rows(el)[0]!.querySelector('td[data-col="name"]')!.textContent).toBe('张三')
  })

  it('#18 columns property 传 headerTemplate 生效', () => {
    const el = new OASTable()
    el.setAttribute('data', DATA)
    const tpl = document.createElement('template')
    tpl.innerHTML = '<b>HT</b>'
    el.columns = [{ key: 'name', title: 'x', headerTemplate: tpl }]
    document.body.appendChild(el)
    const th = el.shadowRoot!.querySelector('th[data-key="name"]')!
    expect(th.querySelectorAll('b').length).toBe(1)
  })
})

describe('列拖拽重排顺序计算（applyColumnReorder）', () => {
  const BASE = ['id', 'name', 'age', 'city']

  it('插前：fromKey 移到 toKey 之前', () => {
    expect(applyColumnReorder(BASE, 'age', 'name', 'before')).toEqual(['id', 'age', 'name', 'city'])
  })

  it('插后：fromKey 移到 toKey 之后', () => {
    expect(applyColumnReorder(BASE, 'age', 'city', 'after')).toEqual(['id', 'name', 'city', 'age'])
  })

  it('toKey 不存在：插前兜底到最前 / 插后兜底到最后', () => {
    expect(applyColumnReorder(BASE, 'age', 'zzz', 'before')).toEqual(['age', 'id', 'name', 'city'])
    expect(applyColumnReorder(BASE, 'age', 'zzz', 'after')).toEqual(['id', 'name', 'city', 'age'])
  })

  it('fromKey 已在目标位置：顺序不变', () => {
    expect(applyColumnReorder(BASE, 'age', 'name', 'before')).toEqual(['id', 'age', 'name', 'city'])
  })
})

describe('OASTable 行选择单选（checkable="radio"）', () => {
  const mountRadio = () => mount({ checkable: 'radio', 'row-key': 'name' })
  const radios = (el: OASTable) => [
    ...el.shadowRoot!.querySelectorAll<HTMLInputElement>('.check-cell input[type="radio"]'),
  ]

  it('radio 档：行渲染 radio、表头无全选框但保留空白选择列头（列对齐）', () => {
    const el = mountRadio()
    const headerCheck = el.shadowRoot!.querySelector('thead th.check-cell')!
    expect(headerCheck.querySelector('input')).toBeNull()
    const rs = radios(el)
    expect(rs.length).toBe(3)
    expect(rs[0]!.getAttribute('aria-label')).toBe('选择行 张三')
    // 无全选复选框
    expect(el.shadowRoot!.querySelector('thead input[type="checkbox"]')).toBeNull()
  })

  it('radio 档：点选互斥，oas-check detail.keys 至多单值，勾选态同步落定（不依赖微任务）', () => {
    const el = mountRadio()
    let detail: unknown
    el.addEventListener('oas-check', (e: Event) => (detail = (e as CustomEvent).detail))
    radios(el)[0]!.click()
    expect((detail as { keys: string[] }).keys).toEqual(['张三'])
    expect(el.getAttribute('selected')).toBe('张三')
    // 同步断言（不冲刷微任务）：点选处理器内同步写终态。回归锁定：曾用「preventDefault +
    // 微任务重断言」写勾选态——真实浏览器在监听器之后才执行取消还原、且微任务在各监听器
    // 之间即冲刷（重断言先于还原执行，压不住还原），实抓 checked 被抹回点击前值。
    expect(radios(el)[0]!.checked).toBe(true)
    radios(el)[1]!.click()
    expect((detail as { keys: string[] }).keys).toEqual(['李四'])
    expect(el.getAttribute('selected')).toBe('李四')
    // 互斥：仅李四选中（同步落定，无微任务窗口）
    expect(radios(el)[0]!.checked).toBe(false)
    expect(radios(el)[1]!.checked).toBe(true)
  })

  it('radio 档：再点已选行取消选中（原生 radio 不会自动取消，组件补该语义）', () => {
    const el = mountRadio()
    let detail: unknown
    el.addEventListener('oas-check', (e: Event) => (detail = (e as CustomEvent).detail))
    radios(el)[0]!.click()
    expect(el.getAttribute('selected')).toBe('张三')
    radios(el)[0]!.click()
    expect(el.getAttribute('selected')).toBe('')
    expect((detail as { keys: string[] }).keys).toEqual([])
    expect(radios(el)[0]!.checked).toBe(false)
  })

  it('radio 档：多级表头下空白选择列头 rowspan 盖到底部（无全选框）', () => {
    const el = mount({
      checkable: 'radio',
      columns: JSON.stringify([
        {
          key: 'base',
          title: '基础信息',
          children: [
            { key: 'name', title: '姓名' },
            { key: 'age', title: '年龄' },
          ],
        },
        { key: 'city', title: '城市' },
      ]),
      'row-key': 'name',
    })
    const check = el.shadowRoot!.querySelector('thead th.check-cell')!
    expect(check.getAttribute('rowspan')).toBe('2')
    expect(check.querySelector('input')).toBeNull()
    expect(radios(el).length).toBe(3)
  })
})

describe('OASTable 空态富内容插槽（slot="empty"）', () => {
  const mountEmpty = (inner = '', attrs: Record<string, string> = {}) => {
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    el.setAttribute('data', '[]')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    if (inner) el.innerHTML = inner
    document.body.appendChild(el)
    return el
  }

  it('template[slot="empty"]：克隆模板内容进空态单元格（优先于 empty-text）', () => {
    const el = mountEmpty('<template slot="empty"><p class="custom-empty">没有匹配记录</p></template>', {
      'empty-text': 'empty-text 不生效',
    })
    const td = el.shadowRoot!.querySelector('td.empty')!
    expect(td.querySelector('p.custom-empty')!.textContent).toBe('没有匹配记录')
    expect(td.textContent).not.toContain('empty-text 不生效')
  })

  it('普通元素 slot="empty"：克隆元素本身', () => {
    const el = mountEmpty('<div slot="empty"><span>空态</span></div>')
    const td = el.shadowRoot!.querySelector('td.empty')!
    expect(td.querySelector('div span')!.textContent).toBe('空态')
  })

  it('无插槽时回落 empty-text / 内置文案（行为不变）', () => {
    const el = mountEmpty(undefined, { 'empty-text': '没有更多' })
    expect(el.shadowRoot!.querySelector('td.empty')!.textContent).toBe('没有更多')
  })

  it('动态增删插槽内容（MutationObserver）在插槽与 empty-text 间回落', () => {
    const el = mountEmpty(undefined, { 'empty-text': '没有更多' })
    expect(el.shadowRoot!.textContent).toContain('没有更多')
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'empty')
    tpl.innerHTML = '<b>slot 空态</b>'
    el.appendChild(tpl)
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(el.shadowRoot!.querySelector('td.empty b')!.textContent).toBe('slot 空态')
        tpl.remove()
        setTimeout(() => {
          expect(el.shadowRoot!.textContent).toContain('没有更多')
          resolve()
        }, 0)
      }, 0),
    )
  })
})

describe('OASTable 行 class 钩子（rowClass property）', () => {
  const mountRowClass = (fn: (row: Record<string, unknown>, index: number) => string) => {
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.columns = [
      { key: 'name', title: '姓名' },
      { key: 'age', title: '年龄' },
    ]
    el.rowClass = fn
    document.body.appendChild(el)
    return el
  }
  const rowEls = (el: OASTable) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr.row')]

  it('按行数据返回 class：挂到 tr.classList 并暴露为 tr part token', () => {
    const el = mountRowClass((row) => (Number(row['age']) > 30 ? 'row-senior' : ''))
    const trs = rowEls(el)
    expect(trs[0]!.classList.contains('row-senior')).toBe(false) // 30 不 > 30
    expect(trs[2]!.classList.contains('row-senior')).toBe(true) // 35
    expect(trs[2]!.getAttribute('part')).toBe('row row-senior')
    expect(trs[0]!.getAttribute('part')).toBe('row')
  })

  it('多值空格分隔：tr 与单元格 part 同步暴露（::part 样式可达）', () => {
    const el = mountRowClass((_row, index) => (index === 1 ? 'row-b row-c' : ''))
    const trs = rowEls(el)
    expect(trs[1]!.classList.contains('row-b')).toBe(true)
    expect(trs[1]!.classList.contains('row-c')).toBe(true)
    expect(trs[1]!.getAttribute('part')).toBe('row row-b row-c')
    expect(trs[1]!.querySelector('td')!.getAttribute('part')).toBe('cell row-b row-c')
    // 未命中行的单元格无 part（渲染结构不变）
    expect(trs[0]!.querySelector('td')!.getAttribute('part')).toBeNull()
  })

  it('index 参数为当前渲染行序', () => {
    const seen: number[] = []
    const el = mountRowClass((_row, index) => {
      seen.push(index)
      return ''
    })
    // connect 期 render+runUpdateAndNotify 各触发一次 update（全量重建幂等），取首轮序列断言
    expect(seen.slice(0, 3)).toEqual([0, 1, 2])
    expect(rowEls(el).length).toBe(3)
  })

  it('row-class 不进 observedAttributes（property 函数通道，SSR 快照安全）', () => {
    const observed = (OASTable as unknown as { observedAttributes: string[] }).observedAttributes
    expect(observed).not.toContain('row-class')
    expect(observed).not.toContain('span-method')
    // 非函数赋值静默忽略
    const el = mountRowClass(() => 'x')
    ;(el as unknown as { rowClass: unknown }).rowClass = 'not-a-function'
    expect(el.rowClass).toBeNull()
  })
})

describe('OASTable 受控合并（spanMethod property）', () => {
  const SPAN_COLS = JSON.stringify([
    { key: 'name', title: '姓名' },
    { key: 'age', title: '年龄' },
    { key: 'city', title: '城市' },
  ])
  const mountSpan = (
    method: (
      row: Record<string, unknown>,
      column: unknown,
      rowIndex: number,
      columnIndex: number,
    ) => [number, number] | { rowspan: number; colspan: number } | void,
  ) => {
    const el = new OASTable()
    el.setAttribute('columns', SPAN_COLS)
    el.setAttribute('data', DATA)
    el.spanMethod = method
    document.body.appendChild(el)
    return el
  }

  it('返回 [rowspan, colspan]：首格 rowspan 覆盖、被覆盖格不渲染', () => {
    const el = mountSpan((_row, _col, rowIndex, columnIndex) =>
      rowIndex === 0 && columnIndex === 0 ? [2, 1] : undefined,
    )
    const trs = rows(el)
    expect(trs[0]!.querySelector('td[data-col="name"]')!.getAttribute('rowspan')).toBe('2')
    expect(trs[1]!.querySelector('td[data-col="name"]')).toBeNull()
    expect(trs[1]!.querySelector('td[data-col="age"]')!.textContent).toBe('25')
    // 覆盖范围之外不受影响
    expect(trs[2]!.querySelectorAll('td').length).toBe(3)
  })

  it('返回 {rowspan, colspan} 对象：横向合并后续列格跳过', () => {
    const el = mountSpan((_row, _col, rowIndex, columnIndex) =>
      rowIndex === 1 && columnIndex === 1 ? { rowspan: 1, colspan: 2 } : undefined,
    )
    const trs = rows(el)
    expect(trs[1]!.querySelector('td[data-col="age"]')!.getAttribute('colspan')).toBe('2')
    expect(trs[1]!.querySelector('td[data-col="city"]')).toBeNull()
    expect(trs[1]!.querySelectorAll('td').length).toBe(2)
    expect(trs[0]!.querySelectorAll('td').length).toBe(3)
  })

  it('返回 [0,0]：本格声明为被覆盖，不渲染', () => {
    const el = mountSpan((_row, _col, rowIndex, columnIndex) =>
      columnIndex === 0 ? (rowIndex === 0 ? [3, 1] : [0, 0]) : undefined,
    )
    const trs = rows(el)
    expect(trs[0]!.querySelector('td[data-col="name"]')!.getAttribute('rowspan')).toBe('3')
    expect(trs[1]!.querySelector('td[data-col="name"]')).toBeNull()
    expect(trs[2]!.querySelector('td[data-col="name"]')).toBeNull()
  })

  it('columnIndex 按有效列顺序、rowIndex 按数据行序传入', () => {
    const seen: Array<{ r: number; c: number; key: unknown }> = []
    const el = mountSpan((_row, col, rowIndex, columnIndex) => {
      seen.push({ r: rowIndex, c: columnIndex, key: (col as { key: string }).key })
      return undefined
    })
    // connect 期 render+runUpdateAndNotify 各触发一次 update（全量重建幂等），取首轮 9 格断言
    expect(seen.length % 9).toBe(0)
    expect(seen[0]).toEqual({ r: 0, c: 0, key: 'name' })
    expect(seen[8]).toEqual({ r: 2, c: 2, key: 'city' })
    expect(rows(el).length).toBe(3)
  })

  it('与列级 merge 并存：不同列各按其机制生效，互不改写', () => {
    const el = new OASTable()
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名', merge: true },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '同值', age: 30 },
        { name: '同值', age: 25 },
        { name: '同值', age: 35 },
      ]),
    )
    el.spanMethod = (_row, _col, rowIndex, columnIndex) =>
      columnIndex === 1 && rowIndex === 0 ? [2, 1] : columnIndex === 1 && rowIndex === 1 ? [0, 0] : undefined
    document.body.appendChild(el)
    const trs = rows(el)
    // name 列 merge 照常：rowspan=3 覆盖全部行
    expect(trs[0]!.querySelector('td[data-col="name"]')!.getAttribute('rowspan')).toBe('3')
    // age 列显式 span：row0 rowspan=2，row1 缺格
    expect(trs[0]!.querySelector('td[data-col="age"]')!.getAttribute('rowspan')).toBe('2')
    expect(trs[1]!.querySelector('td[data-col="age"]')).toBeNull()
    expect(trs[2]!.querySelector('td[data-col="age"]')!.textContent).toBe('35')
  })

  it('虚拟滚动下忽略 span-method（与 merge 同级的定高限制）', () => {
    const el = mountSpan((_row, _col, rowIndex, columnIndex) =>
      rowIndex === 0 && columnIndex === 0 ? [2, 1] : undefined,
    )
    el.setAttribute('height', '200')
    el.setAttribute('row-height', '40')
    el.setAttribute('data', BIG_DATA)
    for (const tr of rows(el)) {
      expect(tr.querySelectorAll('td[data-col="name"]').length).toBe(1)
    }
  })
})

describe('OASTable 受控属性补全（selected / empty-text 进 observedAttributes）', () => {
  it('selected：外部 setAttribute 立即重渲染行高亮（纯受控宿主驱动）', () => {
    const el = mount({ 'row-key': 'name' })
    expect((OASTable as unknown as { observedAttributes: string[] }).observedAttributes).toContain('selected')
    expect(rows(el)[0]!.getAttribute('data-selected')).toBe('false')
    el.setAttribute('selected', '张三')
    expect(rows(el)[0]!.getAttribute('data-selected')).toBe('true')
    expect(rows(el)[1]!.getAttribute('data-selected')).toBe('false')
    el.setAttribute('selected', '')
    expect(rows(el)[0]!.getAttribute('data-selected')).toBe('false')
  })

  it('empty-text：外部 setAttribute 立即更新空态文案（纯受控宿主驱动）', () => {
    const el = mount({ data: '[]' })
    expect((OASTable as unknown as { observedAttributes: string[] }).observedAttributes).toContain('empty-text')
    expect(el.shadowRoot!.textContent).toContain('暂无数据')
    el.setAttribute('empty-text', '自定义空态')
    expect(el.shadowRoot!.textContent).toContain('自定义空态')
  })
})

describe('OASTable 选中行高亮可辨（暗色主题）', () => {
  /** 取样式表中指定选择器的声明块（首个 { 到 }）；选择器缺失直接失败 */
  function ruleBody(css: string, selector: string): string {
    const i = css.indexOf(selector)
    expect(i, `样式表缺少选择器：${selector}`).toBeGreaterThanOrEqual(0)
    const open = css.indexOf('{', i)
    const close = css.indexOf('}', open)
    return css.slice(open + 1, close)
  }

  it('选中底色单点定义：primary 混入「抬升表面」（token/color-mix，暗色随主题自然增强）', () => {
    const el = mount({ selected: '张三' })
    const css = readShadowStyleText(el.shadowRoot!)
    const def = ruleBody(css, "tr.row[data-selected='true'],")
    // 主题自适应：light 下 bg-elevated=白（与 bg 同值，观感基本不变）；dark 下 bg-elevated 比 bg 亮一档，
    // 同一混合在暗底上获得可辨对比（纯 token 驱动，无需 :host-context / 媒体查询）。
    expect(def).toMatch(
      /--_row-selected-bg:\s*color-mix\(\s*in srgb,\s*var\(--oas-color-primary\)\s+\d+%,\s*var\(--oas-color-bg-elevated\)\s*\)/,
    )
    // 颜色只走 token/color-mix：选中规则内不得硬编码色值
    expect(def).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/)
  })

  it('普通/固定列/吸顶/吸顶固定列四条选中规则消费同一变量（不得各写一份混色）', () => {
    const el = mount({
      selected: '行1',
      'sticky-rows': '1',
      'row-key': 'id',
      columns: STICKY_COLUMNS,
      data: STICKY_DATA,
    })
    const css = readShadowStyleText(el.shadowRoot!)
    const selectors = [
      "tr.row[data-selected='true'] td {",
      "tr.row[data-selected='true'] td[data-fixed='left'],",
      "tr[data-sticky='true'][data-selected='true'] td {",
      "tr[data-sticky='true'][data-selected='true'] td[data-fixed] {",
    ]
    for (const sel of selectors) {
      const body = ruleBody(css, sel)
      expect(body, `${sel} 应消费 --_row-selected-bg`).toContain('background: var(--_row-selected-bg)')
      expect(body, `${sel} 不得回落到透明底或硬编码色值`).not.toMatch(/transparent|#[0-9a-fA-F]{3,8}\b|rgba?\(/)
    }
  })
})

describe('OASTable 行点击选中语义（无 checkable）', () => {
  it('两次点不同普通行 = 逐行切换累积；再点已选行取消（文档「点击行可切换选中」）', () => {
    // 复核：暗色视觉脚本两次点普通格得到「李四,王五」曾被疑为增量补丁读取旧 selected。
    // 实测为既有契约：无 checkable 时点行是「切换」语义（逐行累积高亮，不读修饰键），
    // 与 docs/components/table.md「点击行可切换选中」一致；再点已选行取消该行。
    const el = mount({ 'row-key': 'name' })
    rows(el)[1]!.click()
    expect(el.getAttribute('selected'), '首击选中该行').toBe('李四')
    rows(el)[2]!.click()
    expect(el.getAttribute('selected'), '第二击不同行：切换累积（非替换）').toBe('李四,王五')
    expect(
      rows(el).map((tr) => tr.getAttribute('data-selected')),
      '两行同时高亮',
    ).toEqual(['false', 'true', 'true'])
    rows(el)[2]!.click()
    expect(el.getAttribute('selected'), '再点已选行取消该行').toBe('李四')
    expect(
      rows(el).map((tr) => tr.getAttribute('data-selected')),
      '取消仅影响被点行',
    ).toEqual(['false', 'true', 'false'])
  })
})

describe('OASTable 多级表头 + column-keys 重排一致性', () => {
  const GROUP3_COLS = JSON.stringify([
    {
      key: 'base',
      title: '基础信息',
      children: [
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ],
    },
    { key: 'city', title: '城市' },
  ])

  it('组内重排：叶头顺序与数据列顺序一致', () => {
    const el = mount({ columns: GROUP3_COLS, data: DATA, 'column-keys': '["city","age","name"]' })
    const leafThs = [...el.shadowRoot!.querySelectorAll('th[data-key]')].map((t) => t.getAttribute('data-key'))
    expect(leafThs).toEqual(['city', 'age', 'name'])
    const tds = [...rows(el)[0]!.querySelectorAll('td')].map((td) => td.getAttribute('data-col'))
    expect(tds).toEqual(['city', 'age', 'name'])
  })

  it('跨组重排：表头按数据列顺序重组组段（连续同组叶子并入原组，组头保留）', () => {
    const el = mount({ columns: GROUP3_COLS, data: DATA, 'column-keys': '["city","name","age"]' })
    const topThs = [...el.shadowRoot!.querySelectorAll('thead > tr')[0]!.querySelectorAll('th')]
    expect(topThs[0]!.textContent).toBe('城市')
    expect(topThs[0]!.getAttribute('rowspan')).toBe('2')
    expect(topThs[1]!.textContent).toBe('基础信息')
    expect(topThs[1]!.getAttribute('colspan')).toBe('2')
    const leafThs = [...el.shadowRoot!.querySelectorAll('th[data-key]')].map((t) => t.getAttribute('data-key'))
    expect(leafThs).toEqual(['city', 'name', 'age'])
  })

  it('组内部分列 hidden：组 colspan 只计可见叶子，叶序仍与数据列一致', () => {
    const cols = JSON.stringify([
      {
        key: 'base',
        title: '基础信息',
        children: [
          { key: 'name', title: '姓名' },
          { key: 'age', title: '年龄', hidden: true },
        ],
      },
      { key: 'city', title: '城市' },
    ])
    const el = mount({ columns: cols, data: DATA, 'column-keys': '["name","city"]' })
    const group = el.shadowRoot!.querySelector('th.header-group')!
    expect(group.getAttribute('colspan')).toBe('1')
    // 视觉顺序：base 组（底行 name 叶）在前，city rowspan 盖顶
    const topThs = [...el.shadowRoot!.querySelectorAll('thead > tr')[0]!.querySelectorAll('th')]
    expect(topThs[0]!.textContent).toBe('基础信息')
    expect(topThs[1]!.textContent).toBe('城市')
    expect(topThs[1]!.getAttribute('rowspan')).toBe('2')
    const bottomKeys = [...el.shadowRoot!.querySelectorAll('thead > tr')[1]!.querySelectorAll('th')].map((t) =>
      t.getAttribute('data-key'),
    )
    expect(bottomKeys).toEqual(['name'])
    const tds = [...rows(el)[0]!.querySelectorAll('td')].map((td) => td.getAttribute('data-col'))
    expect(tds).toEqual(['name', 'city'])
  })

  it('无 column-keys 时多级表头保持原树结构（向后兼容）', () => {
    const el = mount({ columns: GROUP3_COLS, data: DATA })
    // 视觉顺序：顶层「基础信息」组（底行 name/age 叶）在前，city rowspan 盖顶在后
    const topThs = [...el.shadowRoot!.querySelectorAll('thead > tr')[0]!.querySelectorAll('th')]
    expect(topThs[0]!.textContent).toBe('基础信息')
    expect(topThs[0]!.getAttribute('colspan')).toBe('2')
    expect(topThs[1]!.textContent).toBe('城市')
    expect(topThs[1]!.getAttribute('rowspan')).toBe('2')
    const bottomKeys = [...el.shadowRoot!.querySelectorAll('thead > tr')[1]!.querySelectorAll('th')].map((t) =>
      t.getAttribute('data-key'),
    )
    expect(bottomKeys).toEqual(['name', 'age'])
    const tds = [...rows(el)[0]!.querySelectorAll('td')].map((td) => td.getAttribute('data-col'))
    expect(tds).toEqual(['name', 'age', 'city'])
  })
})

describe('OASTable 虚拟滚动 + 展开行超高防重叠', () => {
  it('虚拟模式展开行内容截断（overflow:hidden 规则在场，溢出不再与后续行重叠）', () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([{ key: 'name', title: '姓名' }]),
      data: JSON.stringify([
        { name: '张三', expand: '<div style="height:300px">超高展开内容</div>' },
        { name: '李四' },
        { name: '王五' },
      ]),
      expanded: '张三',
      'row-key': 'name',
    })
    expect(el.shadowRoot!.querySelectorAll('[part="expand-row"]').length).toBe(1)
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toMatch(/\[data-virtual='true'\]\s+tr\.expand-row td\s*\{[^}]*overflow:\s*hidden/)
  })
})

describe('OASTable 触屏命中区与触屏列重排（pointer: coarse）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** 可控 matchMedia stub：模拟触屏（coarse pointer）/桌面（fine pointer）环境 */
  function stubPointer(coarse: boolean): void {
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: coarse && query.includes('(pointer: coarse)'),
          media: query,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    )
  }

  const MOVE_COLS = JSON.stringify([
    { key: 'name', title: '姓名', sortable: true },
    { key: 'age', title: '年龄' },
    { key: 'city', title: '城市' },
  ])

  it('样式含 coarse 热区：filter 钮/展开钮 ::before 扩到 44px，列宽拖拽手柄 coarse 加宽', () => {
    const el = mount({ columns: MOVE_COLS, data: DATA })
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('@media (pointer: coarse)')
    // filter 钮 18px → ::before 外扩 13px = 44px 命中区（视觉尺寸不变）
    expect(style).toMatch(/\.filter-btn::before\s*\{[^}]*inset:\s*-13px/)
    // 展开钮 20px → ::before 外扩 12px = 44px 命中区
    expect(style).toMatch(/\.toggle::before\s*\{[^}]*inset:\s*-12px/)
    // 列宽拖拽手柄：coarse 下 44px（fine 保持 8px）
    expect(style).toMatch(/width:\s*8px/)
    expect(style).toMatch(
      /@media \(pointer: coarse\)[\s\S]*:host\(\[data-col-resizing\]\)\s+th\[data-key\]::after\s*\{[^}]*width:\s*44px/,
    )
  })

  it('表头注入上移/下移按钮（fine 隐身保留 Tab 序、键盘聚焦显形；coarse 显示；点击交换列序并派发 oas-column-order）', () => {
    const el = mount({ columns: MOVE_COLS, data: DATA })
    const ths = [...el.shadowRoot!.querySelectorAll<HTMLElement>('thead th[data-key]')]
    expect(ths.length).toBe(3)
    for (const th of ths) {
      expect(th.querySelectorAll('.col-move.up').length).toBe(1)
      expect(th.querySelectorAll('.col-move.down').length).toBe(1)
    }
    // fine（桌面）态：隐身但保留 Tab 序（WCAG 2.5.7 拖拽替代通道）——display 放开为
    // inline-flex + 绝对定位零布局占位 + opacity:0 + pointer-events:none（常态外观与旧
    // display:none 等效：不可见、无占位、不可点）；:focus-visible 时显形（键盘聚焦态）
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toMatch(
      /@media \(pointer: fine\)[\s\S]*?\.col-move\s*\{[^}]*position:\s*absolute[^}]*opacity:\s*0[^}]*pointer-events:\s*none/,
    )
    expect(style).toMatch(/\.col-move:focus-visible\s*\{[^}]*opacity:\s*1/)
    // coarse（触屏）媒体块恢复 inline-flex（照常可见可点）
    expect(style).toMatch(/@media \(pointer: coarse\)[\s\S]*\.col-move\s*\{[^}]*display:\s*inline-flex/)
    // 首尾禁用态
    expect((ths[0]!.querySelector('.col-move.up') as HTMLButtonElement).disabled).toBe(true)
    expect((ths[2]!.querySelector('.col-move.down') as HTMLButtonElement).disabled).toBe(true)
    expect((ths[1]!.querySelector('.col-move.up') as HTMLButtonElement).disabled).toBe(false)
    // 点「年龄」上移：name/age 交换
    let detail: unknown
    el.addEventListener('oas-column-order', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(ths[1]!.querySelector('.col-move.up') as HTMLElement).click()
    expect(el.getAttribute('column-keys')).toBe(JSON.stringify(['age', 'name', 'city']))
    expect((detail as { keys: string[] }).keys).toEqual(['age', 'name', 'city'])
    // 重渲染后表头顺序同步、按钮跟随新位置（age 已到首位，up 禁用）
    const ths2 = [...el.shadowRoot!.querySelectorAll<HTMLElement>('thead th[data-key]')]
    expect(ths2.map((t) => t.getAttribute('data-key'))).toEqual(['age', 'name', 'city'])
    expect((ths2[0]!.querySelector('.col-move.up') as HTMLButtonElement).disabled).toBe(true)
  })

  it('直调 update() 路径（core locale/config 订阅绕过 controller 通知）后按钮与 draggable 仍在', () => {
    const el = mount({ columns: MOVE_COLS, data: DATA })
    // 模拟基类 core 订阅回调：直调 update() 不经过 runUpdateAndNotify（无 hostUpdated 补注）
    ;(el as unknown as { update(): void }).update.call(el)
    const ths = [...el.shadowRoot!.querySelectorAll<HTMLElement>('thead th[data-key]')]
    expect(ths.length).toBe(3)
    for (const th of ths) {
      expect(th.querySelectorAll('.col-move.up').length).toBe(1)
      expect(th.querySelectorAll('.col-move.down').length).toBe(1)
      expect(th.getAttribute('draggable')).toBe('true')
    }
  })

  it('重排按钮点击不冒泡触发列排序（stopPropagation）', () => {
    const el = mount({ columns: MOVE_COLS, data: DATA })
    const thName = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="name"]')!
    ;(thName.querySelector('.col-move.down') as HTMLElement).click()
    // 排序未被触发（sort-key 未写入）
    expect(el.getAttribute('sort-key')).toBeNull()
    expect(el.getAttribute('column-keys')).toBe(JSON.stringify(['age', 'name', 'city']))
  })

  it('列宽拖拽热区：fine 8px / coarse 44px（matchMedia 驱动，坐标判定）', () => {
    stubPointer(false)
    const el = mount({ columns: MOVE_COLS, data: DATA })
    const th = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="name"]')!
    vi.spyOn(th, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 100,
      top: 0,
      bottom: 40,
      width: 100,
      height: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    // fine：距右缘 25px 不进入列宽拖拽
    th.dispatchEvent(
      new PointerEvent('pointerdown', { clientX: 75, clientY: 20, button: 0, pointerId: 1, bubbles: true }),
    )
    expect(el.hasAttribute('data-col-resizing')).toBe(false)
    // coarse：同位置进入列宽拖拽
    stubPointer(true)
    th.dispatchEvent(
      new PointerEvent('pointerdown', { clientX: 75, clientY: 20, button: 0, pointerId: 2, bubbles: true }),
    )
    expect(el.hasAttribute('data-col-resizing')).toBe(true)
    th.dispatchEvent(new PointerEvent('pointerup', { clientX: 75, clientY: 20, pointerId: 2, bubbles: true }))
    expect(el.hasAttribute('data-col-resizing')).toBe(false)
    vi.restoreAllMocks()
  })

  it('列宽拖拽：点在上移/下移按钮上不进入拖拽（热区排除）', () => {
    stubPointer(true)
    const el = mount({ columns: MOVE_COLS, data: DATA })
    const th = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="city"]')!
    vi.spyOn(th, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      right: 100,
      top: 0,
      bottom: 40,
      width: 100,
      height: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    const btn = th.querySelector<HTMLElement>('.col-move.up')!
    btn.dispatchEvent(
      new PointerEvent('pointerdown', { clientX: 95, clientY: 20, button: 0, pointerId: 1, bubbles: true }),
    )
    expect(el.hasAttribute('data-col-resizing')).toBe(false)
    vi.restoreAllMocks()
  })

  it('回归：light DOM 变动触发的重渲染（Vue hydration / 声明式列增删）后，重排按钮与 draggable 保持注入', async () => {
    const el = mount({ columns: MOVE_COLS, data: DATA })
    const th = () => el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="name"]')!
    expect(th()!.querySelectorAll('.col-move.down').length).toBe(1)
    expect(th()!.getAttribute('draggable')).toBe('true')
    // 模拟宿主动态增删声明式列（子元素声明式通道的 MutationObserver 重渲染路径）：
    // 该路径曾绕过 controller 通知直接 update，把注入的按钮/draggable 冲掉且不补注
    const col = document.createElement('oas-table-column')
    col.setAttribute('data-key', 'email')
    col.setAttribute('title', '邮箱')
    el.appendChild(col)
    await new Promise((r) => setTimeout(r, 0))
    expect(th().querySelectorAll('.col-move.down').length).toBe(1)
    expect(th().getAttribute('draggable')).toBe('true')
  })
})

describe('OASTable 列设置键盘替代通道（WCAG 2.5.7： 桌面列重排 / 键盘调宽）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** 带显式列宽（键盘调宽的步进基准走 parseWidth：style.width 优先） */
  const KB_COLS = JSON.stringify([
    { key: 'name', title: '姓名', width: '120px' },
    { key: 'age', title: '年龄', width: '90px' },
    { key: 'city', title: '城市', width: '100px' },
  ])
  const KB_DATA = JSON.stringify([
    { name: '张三', age: 30, city: '北京' },
    { name: '李四', age: 25, city: '上海' },
  ])

  function kbMount(attrs: Record<string, string> = {}): OASTable {
    const el = new OASTable()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    if (!('columns' in attrs)) el.setAttribute('columns', KB_COLS)
    if (!('data' in attrs)) el.setAttribute('data', KB_DATA)
    el.setAttribute('portal', 'off')
    document.body.appendChild(el)
    return el
  }

  function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init })
    target.dispatchEvent(e)
    return e
  }

  it('：col-move 按钮不携带 tabindex=-1（桌面隐身策略下仍留在 Tab 序），点击重排契约不变', () => {
    const el = kbMount()
    const btn = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')!
    // 隐身（opacity:0）不等于不可达：按钮不得被移出 Tab 序（显式 tabindex=-1 会把桌面键盘
    // 通道彻底堵死—— 缺口本源）。显形与 Enter 合成点击走真浏览器 e2e（happy-dom 不渲染 CSS）。
    expect(btn.tabIndex).toBe(0)
    // 激活契约与触屏一致：相邻列交换 + oas-column-order
    const details: Array<{ keys: string[] }> = []
    el.addEventListener('oas-column-order', (e) => details.push((e as CustomEvent).detail))
    btn.click()
    expect(el.getAttribute('column-keys')).toBe(JSON.stringify(['age', 'name', 'city']))
    expect(details[0]!.keys).toEqual(['age', 'name', 'city'])
  })

  it('：列头控件聚焦后 Ctrl+→ / Ctrl+← 步进调宽（16px，走 setColumnWidth 同契约）', async () => {
    const el = kbMount()
    const btn = () => el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')!
    btn()!.focus()
    expect(el.shadowRoot!.activeElement).toBe(btn())
    const details: Array<{ key: string; width: number }> = []
    el.addEventListener('oas-column-resize', (e) => details.push((e as CustomEvent).detail))
    press(btn()!, 'ArrowRight', { ctrlKey: true })
    expect(details[0]).toEqual({ key: 'age', width: 106 })
    const cols = () => JSON.parse(el.getAttribute('columns')!) as Array<{ key: string; width?: string }>
    expect(cols().find((c) => c.key === 'age')?.width).toBe('106px')
    // 调宽重渲染后焦点自动归还触发控件（rAF）——连按第二次起无需手动重新导航
    await vi.waitFor(() => {
      expect(el.shadowRoot!.activeElement?.classList.contains('col-move')).toBe(true)
    })
    press(el.shadowRoot!.activeElement as HTMLElement, 'ArrowRight', { ctrlKey: true })
    expect(details[1]).toEqual({ key: 'age', width: 122 })
    // 手动聚焦场景同样成立：写回重渲染，聚焦新节点再缩回（th 重建 → 旧按钮引用已失效）
    btn()!.focus()
    press(btn()!, 'ArrowLeft', { ctrlKey: true })
    expect(details[2]).toEqual({ key: 'age', width: 106 })
    expect(cols().find((c) => c.key === 'age')?.width).toBe('106px')
  })

  it('：调宽下限夹取 40px（与指针拖拽 MIN_WIDTH 同口径）', () => {
    const el = kbMount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名', width: '120px' },
        { key: 'age', title: '年龄', width: '45px' },
        { key: 'city', title: '城市', width: '100px' },
      ]),
    })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')!
    btn.focus()
    const details: Array<{ key: string; width: number }> = []
    el.addEventListener('oas-column-resize', (e) => details.push((e as CustomEvent).detail))
    press(btn, 'ArrowLeft', { ctrlKey: true })
    expect(details[0]).toEqual({ key: 'age', width: 40 })
  })

  it('R9：排序钮聚焦同样可用（列头任一控件都是调宽锚点）', () => {
    const el = kbMount({
      columns: JSON.stringify([
        { key: 'name', title: '姓名', width: '120px', sortable: true },
        { key: 'age', title: '年龄', width: '90px' },
      ]),
    })
    const sortBtn = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="name"] .sort-btn')!
    sortBtn.focus()
    const details: Array<{ key: string; width: number }> = []
    el.addEventListener('oas-column-resize', (e) => details.push((e as CustomEvent).detail))
    press(sortBtn, 'ArrowRight', { ctrlKey: true })
    expect(details[0]).toEqual({ key: 'name', width: 136 })
  })

  it('：无 Ctrl 修饰不拦截（普通方向键/按钮原生语义放行），正文区按键不受影响', () => {
    const el = kbMount()
    const btn = el.shadowRoot!.querySelector<HTMLElement>('thead th[data-key="age"] .col-move.up')!
    btn.focus()
    const details: Array<unknown> = []
    el.addEventListener('oas-column-resize', (e) => details.push((e as CustomEvent).detail))
    const plain = press(btn, 'ArrowRight')
    expect(plain.defaultPrevented).toBe(false)
    expect(details.length).toBe(0)
    // Ctrl 按下但焦点不在列头（正文 td）：事件不经 thead，不调宽
    const td = el.shadowRoot!.querySelector<HTMLElement>('tbody tr.row td[data-col="name"]')!
    const onTd = press(td, 'ArrowRight', { ctrlKey: true })
    expect(onTd.defaultPrevented).toBe(false)
    expect(details.length).toBe(0)
  })
})

describe('OASTable show-header', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('缺省（true）：表头照常渲染（现状回归）', () => {
    const el = mount()
    expect(headers(el).length).toBe(2)
    expect(el.shadowRoot!.querySelector('thead')!.children.length).toBe(1)
  })

  it('show-header=false：表头行不渲染，数据行与列对齐不受影响', () => {
    const el = mount({ 'show-header': 'false' })
    expect(headers(el).length).toBe(0)
    expect(el.shadowRoot!.querySelector('thead')!.children.length).toBe(0)
    expect(rows(el).length).toBe(3)
    // 列配置仍生效于数据行对齐：每行单元格数 = 列数
    for (const tr of rows(el)) {
      expect(tr.querySelectorAll('td').length).toBe(2)
    }
    expect(rows(el)[0]!.querySelector('td[data-col="name"]')!.textContent).toContain('张三')
  })

  it('show-header=false：动态切换属性可恢复表头', () => {
    const el = mount({ 'show-header': 'false' })
    expect(headers(el).length).toBe(0)
    el.setAttribute('show-header', 'true')
    expect(headers(el).length).toBe(2)
  })

  it('show-header=false + 固定列 / 虚拟滚动形态同样生效', () => {
    const fixedCols = JSON.stringify([
      { key: 'name', title: '姓名', fixed: 'left', width: '120px' },
      { key: 'age', title: '年龄' },
    ])
    const el = mount({ 'show-header': 'false', height: '160', rowHeight: '40', columns: fixedCols })
    expect(headers(el).length).toBe(0)
    expect(el.shadowRoot!.querySelector('thead')!.children.length).toBe(0)
    expect(rows(el).length, '可视窗口覆盖 3 行数据（160/40 + buffer）').toBe(3)
    // 虚拟窗口行仍按固定列写入 sticky 偏移（数据行形态不受表头隐藏影响）
    const firstTd = rows(el)[0]!.querySelector('td[data-col="name"]')!
    expect(firstTd.getAttribute('data-fixed')).toBe('left')
  })
})

describe('OASTable P2 批（table-layout / hover / filter-icon / indent-size / row-expandable / max-height / cell-click / row-dblclick）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function tableElOf(el: OASTable): HTMLTableElement {
    return el.shadowRoot!.querySelector('table') as unknown as HTMLTableElement
  }

  describe('table-layout（fixed/auto 透传 table）', () => {
    it('进 observedAttributes；fixed/auto 写 table 元素内联样式，缺省/非法不写', () => {
      expect(OASTable.observedAttributes).toContain('table-layout')
      const a = mount({ 'table-layout': 'fixed' })
      expect(tableElOf(a).style.tableLayout).toBe('fixed')
      document.body.innerHTML = ''
      const b = mount({ 'table-layout': 'auto' })
      expect(tableElOf(b).style.tableLayout).toBe('auto')
      document.body.innerHTML = ''
      const c = mount()
      expect(tableElOf(c).style.tableLayout).toBe('')
      document.body.innerHTML = ''
      const d = mount({ 'table-layout': 'weird' })
      expect(tableElOf(d).style.tableLayout).toBe('')
    })

    it('运行时切换与移除', () => {
      const el = mount({ 'table-layout': 'fixed' })
      expect(tableElOf(el).style.tableLayout).toBe('fixed')
      el.setAttribute('table-layout', 'auto')
      expect(tableElOf(el).style.tableLayout).toBe('auto')
      el.removeAttribute('table-layout')
      expect(tableElOf(el).style.tableLayout).toBe('')
    })
  })

  describe('hover（行 hover 底色开关，默认开）', () => {
    it('进 observedAttributes；行 hover 底色规则经 --_row-hover-bg 变量下发（默认开=现状）', () => {
      expect(OASTable.observedAttributes).toContain('hover')
      const el = mount()
      const css = readShadowStyleText(el.shadowRoot!)
      // 普通/固定列/吸顶行三处 hover 底色统一走变量
      expect(css).toMatch(/tr\.row:hover td\s*\{[^}]*var\(--_row-hover-bg/)
      expect(css).toMatch(/tr\.row:hover td\[data-fixed='right'\]\s*\{[^}]*var\(--_row-hover-bg/)
      expect(css).toMatch(/tr\[data-sticky='true'\]:hover td\s*\{[^}]*var\(--_row-hover-bg/)
      // 变量默认回落 bg-hover token（默认开），hover="false" 时置透明（关）
      expect(css).toMatch(/var\(--_row-hover-bg,\s*var\(--oas-color-bg-hover\)\)/)
      expect(css).toMatch(/:host\(\[hover='false'\]\)\s*\{[^}]*--_row-hover-bg:\s*transparent/)
    })

    it('hover="false" 只是视觉开关：行点击选中行为不受影响', () => {
      const el = mount({ hover: 'false' })
      let fired = 0
      el.addEventListener('oas-row-click', () => fired++)
      rows(el)[0]!.click()
      expect(fired).toBe(1)
    })
  })

  describe('filter-icon 插槽', () => {
    const FILTER_COLS = JSON.stringify([
      { key: 'name', title: '姓名', filterable: true },
      { key: 'age', title: '年龄' },
    ])

    it('缺省内置图标（现状回归：.filter-btn 内是 svg）', () => {
      const el = mount({ columns: FILTER_COLS })
      const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.filter-btn')!
      expect(btn.querySelectorAll('svg').length).toBe(1)
    })

    it('template[slot="filter-icon"]：克隆进过滤触发按钮', async () => {
      const el = mount({ columns: FILTER_COLS })
      const tpl = document.createElement('template')
      tpl.setAttribute('slot', 'filter-icon')
      tpl.innerHTML = '<span class="my-filter">F</span>'
      el.appendChild(tpl)
      await new Promise((r) => setTimeout(r, 0))
      const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.filter-btn')!
      expect(btn.querySelector('.my-filter')?.textContent).toBe('F')
      expect(btn.querySelector('svg'), '内置图标让位').toBeNull()
    })

    it('元素 [slot="filter-icon"]：克隆进过滤触发按钮', async () => {
      const el = mount({ columns: FILTER_COLS })
      const icon = document.createElement('oas-icon')
      icon.setAttribute('slot', 'filter-icon')
      icon.setAttribute('name', 'filter')
      el.appendChild(icon)
      await new Promise((r) => setTimeout(r, 0))
      const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('.filter-btn')!
      expect(btn.querySelectorAll('oas-icon').length).toBe(1)
    })
  })

  describe('indent-size（树形缩进 px）', () => {
    const TREE_DATA = JSON.stringify([{ key: 'p1', name: '父', age: 1, children: [{ key: 'c1', name: '子', age: 2 }] }])

    it('进 observedAttributes；缺省 24px（现状回归：depth1 → 16+24=40px）', () => {
      expect(OASTable.observedAttributes).toContain('indent-size')
      const el = mount({ data: TREE_DATA, expanded: 'p1' })
      const childTd = rows(el)[1]!.querySelector('td[data-col="name"]') as HTMLElement
      expect(childTd.style.paddingInlineStart).toBe('40px')
    })

    it('indent-size=32：depth1 → 16+32=48px；非法值回落 24', () => {
      const el = mount({ data: TREE_DATA, expanded: 'p1', 'indent-size': '32' })
      expect((rows(el)[1]!.querySelector('td[data-col="name"]') as HTMLElement).style.paddingInlineStart).toBe('48px')
      // 重渲染重建 td：断言前重查询
      el.setAttribute('indent-size', 'abc')
      expect((rows(el)[1]!.querySelector('td[data-col="name"]') as HTMLElement).style.paddingInlineStart).toBe('40px')
      el.setAttribute('indent-size', '-5')
      expect((rows(el)[1]!.querySelector('td[data-col="name"]') as HTMLElement).style.paddingInlineStart).toBe('40px')
    })

    it('property 写入 indentSize 后树表展开不抛（内部方法改名防实例遮蔽）', () => {
      const el = mount({ data: TREE_DATA, expanded: 'p1' })
      const rec = el as unknown as Record<string, unknown>
      rec.indentSize = 999
      expect(() => el.setAttribute('expanded', 'p1')).not.toThrow()
      expect((rows(el)[1]!.querySelector('td[data-col="name"]') as HTMLElement).style.paddingInlineStart).toBe('40px')
    })
  })

  describe('row-expandable（行展开谓词 property）', () => {
    const EXPAND_DATA = JSON.stringify([
      { key: 'a', name: '甲', expand: '<p>甲的内容</p>' },
      { key: 'b', name: '乙', expand: '<p>乙的内容</p>' },
    ])

    function expandMount(attrs: Record<string, string> = {}): OASTable {
      return mount({ data: EXPAND_DATA, columns: JSON.stringify([{ key: 'name', title: '姓名' }]), ...attrs })
    }

    it('不进 observedAttributes（property 函数通道，SSR 快照安全）', () => {
      expect(OASTable.observedAttributes).not.toContain('row-expandable')
    })

    it('缺省（未设谓词）：可展开行行尾展开钮照常渲染（现状回归）', () => {
      const el = expandMount()
      const toggles = rows(el).map((r) => r.querySelectorAll('td.expand-toggle-cell .toggle').length)
      expect(toggles).toEqual([1, 1])
    })

    it('谓词返回 false 的行不渲染展开钮（其余行不受影响）', () => {
      const el = expandMount()
      el.rowExpandable = (row) => row.name !== '乙'
      const toggles = rows(el).map((r) => r.querySelectorAll('td.expand-toggle-cell .toggle').length)
      expect(toggles, '甲保留展开钮').toEqual([1, 0])
    })

    it('谓词按行序收 rowIndex（第二参）', () => {
      const el = expandMount()
      const seen: Array<[unknown, number]> = []
      el.rowExpandable = (row, index) => {
        seen.push([row.name, index])
        return true
      }
      expect(rows(el).length).toBe(2)
      expect(seen).toEqual([
        ['甲', 0],
        ['乙', 1],
      ])
    })

    it('非函数赋值静默忽略（全部行保留展开钮）', () => {
      const el = expandMount()
      ;(el as unknown as { rowExpandable: unknown }).rowExpandable = 'not-a-function'
      const toggles = rows(el).map((r) => r.querySelectorAll('td.expand-toggle-cell .toggle').length)
      expect(toggles).toEqual([1, 1])
    })
  })

  describe('max-height（表体限高滚动 + 表头吸顶）', () => {
    it('进 observedAttributes；数字落 px、CSS 值原样透传到滚动容器', () => {
      expect(OASTable.observedAttributes).toContain('max-height')
      const el = mount({ 'max-height': '160' })
      const scroll = el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
      expect(scroll.style.maxHeight).toBe('160px')
      el.setAttribute('max-height', '50vh')
      expect(scroll.style.maxHeight).toBe('50vh')
    })

    it('缺省不限高（现状回归）；移除属性恢复', () => {
      const el = mount()
      expect(el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!.style.maxHeight).toBe('')
      el.setAttribute('max-height', '200')
      el.removeAttribute('max-height')
      expect(el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!.style.maxHeight).toBe('')
    })

    it('虚拟 height 优先：height 与 max-height 同设时限高取 height（虚拟机制自管）', () => {
      const el = mount({ height: '200', rowHeight: '40', 'max-height': '100' })
      const scroll = el.shadowRoot!.querySelector<HTMLElement>('.table-scroll')!
      expect(scroll.style.maxHeight).toBe('200px')
    })

    it('表头吸顶：样式表 th sticky top:0 规则在位（限高滚动时表头钉在容器顶）', () => {
      const el = mount({ 'max-height': '160' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toMatch(/th\s*\{[^}]*position:\s*sticky[^}]*top:\s*0/)
    })
  })

  describe('oas-cell-click / oas-row-dblclick', () => {
    function cellMount(attrs: Record<string, string> = {}): OASTable {
      return mount(attrs)
    }

    it('点击数据单元格派发 oas-cell-click，detail 含 row/column/value/rowIndex/columnIndex', () => {
      const el = cellMount()
      let detail: Record<string, unknown> | undefined
      el.addEventListener('oas-cell-click', (e: Event) => (detail = (e as CustomEvent).detail))
      const td = rows(el)[1]!.querySelector('td[data-col="age"]') as HTMLElement
      td.click()
      expect(detail).toBeDefined()
      expect(detail!.column).toBe('age')
      expect(detail!.value).toBe(25)
      expect(detail!.rowIndex).toBe(1)
      expect(detail!.columnIndex).toBe(1)
      expect(detail!.row).toEqual({ name: '李四', age: 25 })
    })

    it('点击勾选列/行尾展开列不派发 cell-click；展开钮点击（stopPropagation）不误派', () => {
      const EXPAND = JSON.stringify([{ key: 'a', name: '甲', expand: '<p>x</p>' }])
      const el = cellMount({
        checkable: '',
        data: EXPAND,
        columns: JSON.stringify([{ key: 'name', title: '姓名' }]),
      })
      let fired = 0
      el.addEventListener('oas-cell-click', () => fired++)
      ;(rows(el)[0]!.querySelector('td.check-cell') as HTMLElement).click()
      ;(rows(el)[0]!.querySelector('td.expand-toggle-cell') as HTMLElement).click()
      const toggle = rows(el)[0]!.querySelector('td.expand-toggle-cell .toggle') as HTMLElement
      toggle.click()
      expect(fired).toBe(0)
    })

    it('交互宿主（button 等）内点击不派发 cell-click；普通富内容（span）照常派发', () => {
      const el = cellMount()
      el.columns = [
        {
          key: 'name',
          title: '姓名',
          render: (row) => {
            const b = document.createElement('button')
            b.textContent = String(row.name)
            return b
          },
        },
        { key: 'age', title: '年龄' },
      ]
      let fired = 0
      el.addEventListener('oas-cell-click', () => fired++)
      ;(rows(el)[0]!.querySelector('td[data-col="name"] button') as HTMLElement).click()
      expect(fired, 'button 命中交互排除清单').toBe(0)
      const span = document.createElement('span')
      span.textContent = '富内容'
      ;(rows(el)[0]!.querySelector('td[data-col="age"]') as HTMLElement).appendChild(span)
      span.click()
      expect(fired, '纯展示元素照常派发').toBe(1)
    })

    it('双击数据行派发 oas-row-dblclick，detail 含 row/rowIndex', () => {
      const el = cellMount()
      let detail: Record<string, unknown> | undefined
      el.addEventListener('oas-row-dblclick', (e: Event) => (detail = (e as CustomEvent).detail))
      ;(rows(el)[2] as HTMLElement).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      expect(detail).toBeDefined()
      expect(detail!.row).toEqual({ name: '王五', age: 35 })
      expect(detail!.rowIndex).toBe(2)
    })

    it('双击交互宿主不派发 row-dblclick；expand 内容行非数据行不派发', () => {
      const el = cellMount({ checkable: '' })
      let fired = 0
      el.addEventListener('oas-row-dblclick', () => fired++)
      const box = rows(el)[0]!.querySelector('input') as HTMLElement
      box.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      expect(fired, 'checkbox 命中交互排除清单').toBe(0)
    })
  })
})

describe('editComponent 组件编辑器（form 组件 ↔ table 编辑协议）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const compCols = JSON.stringify([
    { key: 'name', title: '姓名', editable: true, editComponent: 'oas-input' },
    { key: 'age', title: '年龄', editable: true },
  ])
  const compData = JSON.stringify([
    { name: '张三', age: 30 },
    { name: '李四', age: 25 },
  ])

  const compMount = (): OASTable => {
    const el = new OASTable()
    el.setAttribute('editable', '')
    el.setAttribute('row-key', 'name')
    el.setAttribute('columns', compCols)
    el.setAttribute('data', compData)
    document.body.appendChild(el)
    return el
  }

  const cellOf = (el: OASTable, row: number, col: number): HTMLElement =>
    ([...el.shadowRoot!.querySelectorAll('tr.row td')] as HTMLElement[])[row * 2 + col]!

  it('editComponent 优先于 editor：双击挂载 oas-input（cell-editor-component）并注入初值', () => {
    const el = compMount()
    const td = cellOf(el, 0, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const comp = td.querySelector<HTMLElement>('oas-input.cell-editor-component')
    expect(td.querySelector('input.cell-editor')).toBeNull()
    expect(comp!.getAttribute('value')).toBe('张三')
    // oas-input 现拥有真 value property：条件化注入走 property 通道（不再是「无 property」形态）
    expect('value' in comp!).toBe(true)
    expect((comp as unknown as { value: string }).value).toBe('张三')
    expect(comp!.classList.contains('cell-editor')).toBe(true)
  })

  it('真实链路提交：内部 input 输入 → blur → oas-change → 提交回写 data、派发 oas-edit', () => {
    const el = compMount()
    type EditDetail = { value: string }
    let detail: EditDetail | null = null
    el.addEventListener('oas-edit', (e) => {
      detail = (e as CustomEvent<EditDetail>).detail
    })
    const td = cellOf(el, 0, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const comp = td.querySelector<HTMLElement>('oas-input.cell-editor-component')!
    // 驱动 oas-input 真实提交链路：用户输入落在内部 input（不回写宿主 attribute），
    // blur 触发 commitChange 与提交基线比对后派发 oas-change——编辑控制器监听 oas-change 提交，
    // 读值经 getFormValue()（库内 form-associated 钩子）取新值。
    // 旧版（合成 setAttribute + 手工 change）恰好绕开两个断点，属假绿（实抓）
    const inner = comp.shadowRoot!.querySelector('input')!
    inner.value = '新名字'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    inner.dispatchEvent(new FocusEvent('blur'))
    // TS 闭包窄化：回调内赋值对控制流不可见，读值前显式还原类型
    const d = detail as EditDetail | null
    expect(d?.value).toBe('新名字')
    // 非受控回写：data 的 name 字段更新
    expect(JSON.parse(el.getAttribute('data')!)[0].name).toBe('新名字')
  })

  it('原生 change 事件契约：库内组件 oas-change 与宿主原生 change 并听', () => {
    const el = compMount()
    let edited = 0
    el.addEventListener('oas-edit', () => edited++)
    const td = cellOf(el, 0, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const comp = td.querySelector<HTMLElement>('oas-input.cell-editor-component')!
    // oas-input 有 getFormValue 钩子（读内部 input）：property 写值不影响读值——
    // 库内组件的提交事件是 oas-change（真实链路用例覆盖），此处验证同名原生 change
    // 派发同样被并听（幂等守卫下重复提交安全）
    const inner = comp.shadowRoot!.querySelector('input')!
    inner.value = '新名字'
    inner.dispatchEvent(new Event('input', { bubbles: true }))
    comp.dispatchEvent(new Event('change', { bubbles: true }))
    comp.dispatchEvent(new CustomEvent('oas-change', { bubbles: true }))
    expect(edited).toBe(1)
    expect(JSON.parse(el.getAttribute('data')!)[0].name).toBe('新名字')
  })

  it('Esc 取消：还原旧值并派发 oas-edit-cancel，不回写', () => {
    const el = compMount()
    let cancelled = 0
    let edited = 0
    el.addEventListener('oas-edit-cancel', () => cancelled++)
    el.addEventListener('oas-edit', () => edited++)
    const td = cellOf(el, 0, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    // Esc 派发到编辑器组件自身（buildFormComponentEditor 的 keydown 监听目标）
    const comp = td.querySelector<HTMLElement>('oas-input.cell-editor-component')!
    comp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(cancelled).toBe(1)
    expect(edited).toBe(0)
    expect(cellOf(el, 0, 0).textContent).toContain('张三')
  })

  it('宿主自定义 WC（value property 型）：双通道初值注入 + property 写值 + 原生 change 提交', () => {
    class MiniEditor extends HTMLElement {
      value = ''
    }
    if (!customElements.get('mini-editor-x')) customElements.define('mini-editor-x', MiniEditor)
    const el = compMount()
    // name 列改用宿主自定义组件编辑器
    const cols = JSON.parse(el.getAttribute('columns')!)
    cols[0].editComponent = 'mini-editor-x'
    el.setAttribute('columns', JSON.stringify(cols))
    const td = cellOf(el, 1, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const comp = td.querySelector<HTMLElement>('mini-editor-x.cell-editor-component')
    // 双通道注入：attribute（attribute-only 契约）+ property（property 型 WC 无
    // attribute→property 同步，只写 attribute 会停在类型默认值）
    expect(comp!.getAttribute('value')).toBe('李四')
    expect((comp as unknown as { value: string }).value).toBe('李四')
    ;(comp as unknown as { value: string }).value = '王五'
    comp!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(JSON.parse(el.getAttribute('data')!)[1].name).toBe('王五')
  })

  it('attribute-only 宿主 WC（无 value property）：用户经 attribute 改值提交读新值（回归）', () => {
    class AttrEditor extends HTMLElement {
      // 无 value property——按「value attribute 读写 + change 事件」契约实现的宿主组件形态
    }
    if (!customElements.get('attr-editor-x')) customElements.define('attr-editor-x', AttrEditor)
    const el = compMount()
    const cols = JSON.parse(el.getAttribute('columns')!)
    cols[0].editComponent = 'attr-editor-x'
    el.setAttribute('columns', JSON.stringify(cols))
    const td = cellOf(el, 0, 0)
    td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    const comp = td.querySelector<HTMLElement>('attr-editor-x.cell-editor-component')
    expect(comp!.getAttribute('value')).toBe('张三')
    // 无真 property 时注入不建 expando——否则读取第二级命中 expando 初值，attribute 新值被吞
    expect('value' in comp!).toBe(false)
    comp!.setAttribute('value', '属性新值')
    comp!.dispatchEvent(new Event('change', { bubbles: true }))
    expect(JSON.parse(el.getAttribute('data')!)[0].name).toBe('属性新值')
  })
})

describe('column-virtual 列窗口（窗口序列 / 滚动同步 / 前缀扣除 / RTL 标准化）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const N = 60
  const wideCols = (extra: Record<string, unknown>[] = []): string =>
    JSON.stringify(
      Array.from({ length: N }, (_, i) => ({
        key: `c${i}`,
        title: `列${i}`,
        width: '80px',
        ...(extra[i] ?? {}),
      })),
    )
  const wideRow = (r: number): Record<string, unknown> =>
    Object.fromEntries(Array.from({ length: N }, (_, i) => [`c${i}`, `${r}-${i}`]))
  const wideMount = (attrs: Record<string, string> = {}, extraCols: Record<string, unknown>[] = []): OASTable => {
    const el = new OASTable()
    el.setAttribute('column-virtual', '')
    el.setAttribute('columns', wideCols(extraCols))
    el.setAttribute('data', JSON.stringify(Array.from({ length: 5 }, (_, r) => wideRow(r))))
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }
  const wrapOf = (el: OASTable): HTMLElement => el.shadowRoot!.querySelector('.table-scroll')!
  const dataKeys = (el: OASTable, rowIdx = 0): string[] =>
    [...el.shadowRoot!.querySelectorAll('tbody tr.row')[rowIdx]!.querySelectorAll('td[data-col]')].map(
      (td) => td.getAttribute('data-col')!,
    )
  const headKeys = (el: OASTable): string[] =>
    [...el.shadowRoot!.querySelectorAll('thead th[data-key]')].map((th) => th.getAttribute('data-key')!)
  const placeholders = (el: OASTable, rowIdx = 0): HTMLTableCellElement[] => [
    ...el
      .shadowRoot!.querySelectorAll('tbody tr.row')
      [rowIdx]!.querySelectorAll<HTMLTableCellElement>('td.col-virtual-placeholder'),
  ]
  const scrollX = async (el: OASTable, left: number): Promise<void> => {
    const w = wrapOf(el)
    w.scrollLeft = left
    w.dispatchEvent(new Event('scroll'))
    await new Promise((r) => setTimeout(r, 30))
  }
  const renderedPlusMerged = (el: OASTable): number =>
    dataKeys(el).length + placeholders(el).reduce((acc, td) => acc + td.colSpan, 0)

  it('初始窗口裁剪：DOM 只渲染窗口列，占位 colSpan 归并后列数守恒', () => {
    const el = wideMount()
    expect(dataKeys(el).length, '窗口列远少于全列').toBeLessThan(N)
    expect(renderedPlusMerged(el)).toBe(N)
    expect(dataKeys(el)[0]).toBe('c0')
  })

  it('横向滚动窗口移动：首列前移、colSpan 归并恒等于全列数', async () => {
    const el = wideMount()
    await scrollX(el, 2000)
    expect(dataKeys(el)[0]).not.toBe('c0')
    expect(renderedPlusMerged(el)).toBe(N)
  })

  it('双开（height × column-virtual）横向滚动后 thead 与 tbody 窗口一致（回归）', async () => {
    const el = wideMount({ height: '300' })
    await scrollX(el, 2000)
    expect(headKeys(el), '表头窗口列与表体窗口列一一对应').toEqual(dataKeys(el))
  })

  it('前缀扣除：窗口起点须扣 left 固定段宽（回归：旧算法窗口偏右、固定列右侧露空洞）', async () => {
    // c0 设 fixed:left（恒渲染）后断言 middle 段首列 c1：正确算法 start=360-200=160 → 窗口含 c1；
    // 不扣前缀的旧算法 start=360 → 窗口首列跳到 c3、c1 缺席（c0 恒渲染故 toContain('c0') 不构成判别）
    const el = wideMount({}, [{ fixed: 'left', width: '200px' }])
    await scrollX(el, 360)
    expect(dataKeys(el), 'middle 段窗口首列未被跳过（前缀已扣除）').toContain('c1')
  })

  it('RTL 标准化：负 scrollLeft 与对应正值窗口一致（回归）', async () => {
    // 注：本条验证的是 abs() 标准化的数学等价（LTR 表设负 scrollLeft 模拟规范 RTL 实现的
    // 负值语义），非真 RTL 布局端到端；真 RTL 布局走 qa-regression 浏览器通道
    const el = wideMount()
    await scrollX(el, 2000)
    const forward = dataKeys(el)
    await scrollX(el, -2000)
    expect(dataKeys(el), '规范 RTL 实现下 scrollLeft 为负，取绝对值应得同一窗口').toEqual(forward)
  })

  it('setColumnWidth 后列宽缓存即时失效：colgroup 与窗口宽度同步（回归）', () => {
    const el = wideMount()
    el.setColumnWidth('c30', 500)
    const col = el.shadowRoot!.querySelectorAll('colgroup col')[30] as HTMLElement
    expect(col.style.width).toBe('500px')
    expect(renderedPlusMerged(el)).toBe(N)
  })

  it('expand 列 colgroup 定宽与 sticky 偏移同源（回归：48/40 双常量收敛）', () => {
    const rows = Array.from({ length: 5 }, (_, r) => ({ ...wideRow(r), expand: `内容${r}` }))
    const el = new OASTable()
    el.setAttribute('column-virtual', '')
    el.setAttribute('columns', wideCols())
    el.setAttribute('data', JSON.stringify(rows))
    document.body.appendChild(el)
    const cols = el.shadowRoot!.querySelectorAll('colgroup col')
    expect((cols[cols.length - 1] as HTMLElement).style.width).toBe('40px')
  })

  it('占位格不入网格导航矩阵：方向键不停在空白合并格（回归）', () => {
    const el = wideMount({ 'grid-navigation': '' })
    const ph = placeholders(el)[0]
    expect(ph!.getAttribute('role'), '初始窗口下存在占位格').toBe('gridcell')
    expect(ph!.getAttribute('aria-colspan')).toBe(String(ph!.colSpan))
    // 矩阵行为断言：从窗口首列连续 ArrowRight，焦点永不落占位格、到窗口末列自然停住
    const wrap = el.shadowRoot!.querySelector('.table-scroll') as HTMLElement
    const firstTd = el.shadowRoot!.querySelector('tbody tr.row td[data-col]') as HTMLElement
    firstTd.focus()
    for (let i = 0; i < 10; i++) {
      wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    }
    const active = el.shadowRoot!.activeElement as HTMLElement
    expect(active.classList.contains('col-virtual-placeholder'), '焦点不得落在占位格').toBe(false)
    expect(active.hasAttribute('data-col'), '焦点停在窗口末列数据格').toBe(true)
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const wideCols = (n: number): string =>
    JSON.stringify(Array.from({ length: n }, (_, i) => ({ key: `c${i}`, title: `列${i}`, width: '80px' })))
  const wideData = (rows: number, cols: number): string =>
    JSON.stringify(
      Array.from({ length: rows }, (_, r) =>
        Object.fromEntries(Array.from({ length: cols }, (_, i) => [`c${i}`, `${r}-${i}`])),
      ),
    )

  it('断开重连后 wrap scroll 监听恢复：列窗口随滚动推移（onReconnect→bind 重挂）', async () => {
    const el = new OASTable()
    el.setAttribute('column-virtual', '')
    el.setAttribute('columns', wideCols(60))
    el.setAttribute('data', wideData(5, 60))
    document.body.appendChild(el)
    const scrollX = async (left: number): Promise<string[]> => {
      const w = el.shadowRoot!.querySelector('.table-scroll') as HTMLElement
      w.scrollLeft = left
      w.dispatchEvent(new Event('scroll'))
      await new Promise((r) => setTimeout(r, 30))
      return [...el.shadowRoot!.querySelectorAll('tbody tr.row')[0]!.querySelectorAll('td[data-col]')].map(
        (td) => td.getAttribute('data-col') ?? '',
      )
    }
    await scrollX(2000)
    const before = [...el.shadowRoot!.querySelectorAll('tbody tr.row')[0]!.querySelectorAll('td[data-col]')].map(
      (td) => td.getAttribute('data-col') ?? '',
    )
    expect(before[0]).not.toBe('c0')
    // 断开重连（re-parent）：cleanup 摘除 wrap 监听 → onReconnect→bind 重挂
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    // 回滚到 0：重连后 scroll 监听恢复 → 窗口回 c0
    const after = await scrollX(0)
    expect(after[0], '重连后 scroll 监听恢复（窗口随滚动回 c0）').toBe('c0')
  })

  it('断开重连不重复挂监听：排序点击只触发一次 sortBy（匿名箭头改类字段后的去重固化）', () => {
    const el = new OASTable()
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '姓名', sortable: true }]))
    el.setAttribute('data', JSON.stringify([{ name: 'b' }, { name: 'a' }]))
    el.setAttribute('row-key', 'name')
    document.body.appendChild(el)
    // 重连两次（bind 跑三次）——排序委托若重复挂会多次 sortBy（asc→desc→取消 循环相位错乱）
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    el.remove()
    parent.appendChild(el)
    const th = el.shadowRoot!.querySelector('thead th.sortable') as HTMLElement
    th.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const firstCell = el.shadowRoot!.querySelector('tbody tr.row td[data-col="name"]')!.textContent
    expect(firstCell, '一次点击只走一次排序切换（升序 → a 在前）').toBe('a')
  })

  it('断开重连后 ResizeObserver 重挂：colResizeObs 复用实例 observe 恢复（cross-check 列窗口 resize 链路）', () => {
    const el = new OASTable()
    el.setAttribute('column-virtual', '')
    el.setAttribute('columns', wideCols(20))
    el.setAttribute('data', wideData(3, 20))
    document.body.appendChild(el)
    const obs = (el as unknown as { colResizeObs: ResizeObserver | null }).colResizeObs
    expect(typeof obs!.observe, 'column-virtual 挂载后 RO 实例在场').toBe('function')
    if (!obs) return
    // happy-dom 的 ResizeObserver 是 stub 不触发回调——断言「断开 disconnect、重连 observe」
    // 的调用链即可锁定重挂路径（回调语义由 scroll 恢复用例与 e2e 覆盖）
    let observes = 0
    let disconnects = 0
    const origObs = obs!.observe.bind(obs)
    const origDisc = obs!.disconnect.bind(obs)
    obs.observe = ((t: Element) => {
      observes++
      return origObs(t)
    }) as typeof obs.observe
    obs.disconnect = (() => {
      disconnects++
      return origDisc()
    }) as typeof obs.disconnect
    const parent = el.parentElement!
    el.remove()
    // 此处统计的是 cleanup 内部 disconnect 调用次数，属实现细节，无稳定精确值；下界 1 即证明已摘除。
    expect(disconnects, '断开时 RO disconnect（cleanup 摘除）').toBeGreaterThanOrEqual(1)
    const before = observes
    parent.appendChild(el)
    expect(observes, '重连后 observe 重挂（onReconnect→bind 的 ??= 复用实例重挂）').toBeGreaterThan(before)
  })
})

describe('filter panel 关闭监听生命周期（监听跟面板走，不残留 document）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('开面板挂监听、关面板摘监听、断开组件兜底摘（不再靠监听器自摘残留）', () => {
    const el = new OASTable()
    el.setAttribute('filter', 'name')
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '姓名', filterable: true }]))
    el.setAttribute('data', JSON.stringify([{ name: '张三' }]))
    document.body.appendChild(el)
    const host = el as unknown as {
      filterPanel: HTMLElement | null
      openFilterPanel(col: { key: string }, trigger: HTMLElement): void
      closeFilterPanel(): void
      filterPanelCloseBound: boolean
    }
    const btn = el.shadowRoot!.querySelector('.filter-btn') as HTMLElement
    host.openFilterPanel({ key: 'name' }, btn)
    expect(host.filterPanel?.classList.contains('filter-panel'), '面板已开').toBe(true)
    expect(host.filterPanelCloseBound, '开面板挂监听').toBe(true)
    // 外点关闭：监听工作（document click → closeFilterPanel → 摘监听）
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(host.filterPanel, '外点关面板').toBeNull()
    expect(host.filterPanelCloseBound, '关面板摘监听').toBe(false)
    // 再开 + 断开组件：cleanup 兜底摘（不残留 document 监听）
    host.openFilterPanel({ key: 'name' }, btn)
    expect(host.filterPanelCloseBound).toBe(true)
    el.remove()
    expect(host.filterPanelCloseBound, '断开组件兜底摘监听').toBe(false)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架（Vue 等按 camelCase 做 property 桥接）或用户 JS 写 `el.rowHeight = 40`
// 会在实例上建自有属性遮蔽原型同名方法，组件内部 `this.rowHeight()` 随后抛 TypeError。
// 私有方法已改名 rowHeightPx，此处锁定：property 写入后滚动/虚拟化路径仍与未写入时等价。
describe('OASTable 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('property 写入 rowHeight 后滚动/虚拟化路径不抛错，行高随 row-height 属性生效', async () => {
    const el = mount({
      height: '200',
      'row-height': '40',
      columns: JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
      data: BIG_DATA,
    })
    ;(el as unknown as Record<string, unknown>).rowHeight = 40
    // attribute 变更同步触发 update → 内部 rowHeightPx() 调用；改名前此处抛 TypeError
    expect(() => el.setAttribute('row-height', '48')).not.toThrow()
    // 窗口行内联高度随新行高落定
    expect(rows(el)[0]!.style.height).toBe('48px')
    // 滚动路径照常（handleScroll → renderVirtualBody 全链路读行高）：滚到 400，
    // floor(400/48)-4=4 → 首可见行4
    scrollWrap(el).scrollTop = 400
    scrollWrap(el).dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(rows(el)[0]!.textContent).toContain('行4')
  })
})

// ===== 主动滚动写入：同帧竞态（键盘导航 vs 旧滚动位恢复 / 浏览器内部位移） =====
// 缺陷背景：虚拟表滚动帧在帧首保存 scrollTop、帧尾 rAF 恢复；同一帧窗口内的键盘导航
// （Ctrl+Home/End → 主动写 scrollTop）会被旧值回滚，用户在滚动后立刻按键会看到一次倒退。
describe('table 主动滚动写入：帧内写入优先于旧滚动位', () => {
  const mountVirtual = (): OASTable => {
    const el = new OASTable()
    el.setAttribute('height', '80')
    el.setAttribute('row-height', '40')
    el.setAttribute('row-key', 'id')
    el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '名称' }]))
    el.setAttribute('data', BIG_DATA)
    document.body.appendChild(el)
    return el
  }
  /** 渲染并落定一个滚动帧：帧首保存 scrollTop = top（模拟「用户刚滚到某处」的一帧） */
  const frameAt = async (el: OASTable, top: number): Promise<HTMLElement> => {
    const wrap = scrollWrap(el)
    wrap.scrollTop = top
    wrap.dispatchEvent(new Event('scroll'))
    await flushRaf()
    return wrap
  }
  const internals = (el: OASTable): Record<string, any> => el as unknown as Record<string, any>

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('帧尾恢复：帧内出现更新的主动写入（写入代次变化）→ 不回写旧滚动位', () => {
    const el = mountVirtual()
    const wrap = scrollWrap(el)
    const seqAtSave = internals(el).scrollWriteSeq // 帧首保存时的代次
    el.writeScrollPosition(1960) // 帧内：键盘导航写入新位置（range 键盘越界导航同口径）
    expect(wrap.scrollTop).toBe(1960)
    internals(el).restoreScrollPosition(seqAtSave, 400, 0) // 帧尾：按帧首旧值恢复
    expect(wrap.scrollTop, '旧恢复值不得覆盖帧内主动写入').toBe(1960)
  })

  it('帧尾恢复：代次未变时照常恢复（内容清空把 scrollTop 钳回 0 的既有保护不放松）', () => {
    const el = mountVirtual()
    const wrap = scrollWrap(el)
    wrap.scrollTop = 0 // 模拟清空 tbody 后的钳制
    internals(el).restoreScrollPosition(internals(el).scrollWriteSeq, 400, 0)
    expect(wrap.scrollTop, '无更新的写入时仍恢复保存值').toBe(400)
  })

  it('意图守卫：主动写入后浏览器内部位移落回旧位置 → 写回主动写入位（不计为回滚）', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 400)
    el.writeScrollPosition(1960) // 键盘导航写入
    // 浏览器内部位移（滚动帧清空 tbody 后的焦点 reveal / 滚动锚定）落回本帧保存位置附近
    wrap.scrollTop = 400
    wrap.dispatchEvent(new Event('scroll'))
    expect(wrap.scrollTop, '落回旧位置的位移被写回主动写入位').toBe(1960)
    // 窗口按主动写入位重建（不是按被回滚的旧位置）
    await flushRaf()
    expect(rows(el).some((row) => row.textContent?.includes('行49'))).toBe(true)
  })

  it('意图守卫只拦「落回旧位置」：宿主另写的其它位置照常接受', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 400)
    el.writeScrollPosition(1960)
    wrap.scrollTop = 600 // 与本帧保存位置（400）相距 > 一行高：不是浏览器回锚
    wrap.dispatchEvent(new Event('scroll'))
    expect(wrap.scrollTop, '宿主程序化写到其它位置不回写').toBe(600)
  })

  it('用户手势（滚轮）取消意图守卫：用户滚动永远优先', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 400)
    el.writeScrollPosition(1960)
    wrap.dispatchEvent(new Event('wheel'))
    wrap.scrollTop = 400
    wrap.dispatchEvent(new Event('scroll'))
    expect(wrap.scrollTop, '滚轮后落回旧位置也不回写').toBe(400)
  })

  it('键盘滚动取消意图守卫：守卫窗口内 ArrowDown 的 40px 位移不被写回（keydown 先摘意图）', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 400)
    el.writeScrollPosition(1960)
    // 用户按 ArrowDown：keydown 先到（bubbles 到 .table-scroll），守卫被摘掉；
    // 随后容器原生滚动一行（row-height = 40）——不得被当成浏览器回锚写回 1960
    wrap.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    wrap.scrollTop = 440
    wrap.dispatchEvent(new Event('scroll'))
    expect(wrap.scrollTop, '一行高的键盘滚动属于用户意图，不得被写回').toBe(440)
  })

  it('断开复位意图状态：savedScroll / scrollWriteSeq / swallowScrollSeq 不跨连接遗留', async () => {
    const el = mountVirtual()
    const internalsOf = internals(el)
    el.writeScrollPosition(320)
    internalsOf.savedScroll = { top: 400, left: 0, seq: 1 }
    internalsOf.swallowScrollSeq = 2
    el.remove()
    expect(internalsOf.savedScroll).toBeNull()
    expect(internalsOf.scrollWriteSeq).toBe(0)
    expect(internalsOf.swallowScrollSeq).toBe(-1)
  })

  it('意图守卫有窗口期：写入 3 帧后不再拦回旧位置的位移', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 400)
    el.writeScrollPosition(1960)
    for (let i = 0; i < 4; i++) await flushRaf()
    wrap.scrollTop = 400
    wrap.dispatchEvent(new Event('scroll'))
    expect(wrap.scrollTop, '窗口期过后按普通滚动处理').toBe(400)
  })

  it('帧尾恢复布防的回波按写入代次吞：同代次回波被吞、后续滚动正常处理', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 1960)
    const events: unknown[] = []
    el.addEventListener('oas-scroll', () => events.push(1))
    // 模拟清空 tbody 钳回 0 → 帧尾恢复写回保存值：写回走 writeScrollPosition（bump 代次）
    // 并布防「本次写回代次」的回波吞位（钳制自愈语义，弹回顶保护不变）
    wrap.scrollTop = 0
    internals(el).restoreScrollPosition(internals(el).scrollWriteSeq, 1960, 0)
    expect(wrap.scrollTop).toBe(1960)
    expect(internals(el).swallowScrollSeq, '写回后已布防回波吞位').toBe(internals(el).scrollWriteSeq)
    // 写回自身引发的回波（同代次）：被吞——吞位路径在派发滚动事件之前返回
    wrap.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(events.length, '同代次回波被吞，不派发 oas-scroll').toBe(0)
    // 吞位一次性消费：后续普通滚动不再被吞，照常走滚动帧（重建 + 派发）
    wrap.scrollTop = 400
    wrap.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(events.length, '后续滚动正常派发').toBe(1)
  })

  it('主动写入清除陈旧回波吞位：帧尾恢复布防未消费时，单发主动滚动的 scroll 事件不被吞（tbody 按新位重建）', async () => {
    const el = mountVirtual()
    const wrap = await frameAt(el, 1960)
    // 帧尾恢复布防回波吞位（模拟真实浏览器：写回的 scroll 回波晚于帧尾写入异步到达，
    // 布防在回波触发前残留）
    wrap.scrollTop = 0
    internals(el).restoreScrollPosition(internals(el).scrollWriteSeq, 1960, 0)
    expect(internals(el).swallowScrollSeq, '布防残留（回波尚未触发）').toBe(internals(el).scrollWriteSeq)
    // 单发主动滚动（Ctrl+Home 越界导航的 writeScrollPosition 同口径）：陈旧布防必须被清掉。
    // 旧布尔守卫在这里吞掉主动写入引发的唯一 scroll 事件 → tbody 永不重建 → 导航死锁
    el.writeScrollPosition(400)
    expect(internals(el).swallowScrollSeq, '主动写入清除陈旧布防').toBe(-1)
    // 主动写入引发的唯一 scroll 事件：正常处理——tbody 按新位重建（首可见行 floor(400/40)-4=6）
    wrap.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(
      rows(el).some((row) => row.textContent?.includes('行6')),
      'tbody 按主动写入位重建',
    ).toBe(true)
    expect(
      rows(el).some((row) => row.textContent?.includes('行49')),
      '旧窗口（末行区）已被替换',
    ).toBe(false)
  })
})

// ===== 宿主可访问名转发（宿主 aria-label → 内部 table） =====
// 内部 table 由组件渲染——caption 通道（caption 属性 / caption 插槽）与 aria-label 并存：
// caption 提供结构化程序化表题（HTML-AAM 中 accessible name 优先来自 caption），aria-label
// 作显式覆盖兜底；grid 语义下命名同样生效。
describe('table 宿主 aria-label 转发', () => {
  function tableOf(el: OASTable): HTMLTableElement {
    return el.shadowRoot!.querySelector('table')!
  }

  it('宿主 aria-label 转发到内部 table；缺省不写（不伪造内置文案）', () => {
    const el = mount()
    expect(tableOf(el).hasAttribute('aria-label')).toBe(false)
    el.setAttribute('aria-label', '用户列表')
    expect(tableOf(el).getAttribute('aria-label')).toBe('用户列表')
  })

  it('运行时更新/移除即时生效，且不触发整表重建（行节点身份保持）', () => {
    const el = mount()
    const firstRow = rows(el)[0]!
    el.setAttribute('aria-label', '用户列表')
    expect(tableOf(el).getAttribute('aria-label')).toBe('用户列表')
    expect(rows(el)[0], '仅命名变化不应重建行').toBe(firstRow)
    el.setAttribute('aria-label', '订单列表')
    expect(tableOf(el).getAttribute('aria-label')).toBe('订单列表')
    el.removeAttribute('aria-label')
    expect(tableOf(el).hasAttribute('aria-label'), '移除宿主标签后不应残留内部命名').toBe(false)
  })

  it('grid-navigation：role=grid 的表获得宿主可访问名，表头/单元格 role 链不变', () => {
    const el = mount({ 'grid-navigation': '', 'aria-label': '用户网格' })
    const table = tableOf(el)
    expect(table.getAttribute('role')).toBe('grid')
    expect(table.getAttribute('aria-label')).toBe('用户网格')
    expect(table.querySelector('thead th')!.getAttribute('role')).toBe('columnheader')
    expect(table.querySelector('tbody tr.row td')!.getAttribute('role')).toBe('gridcell')
  })
})

// ===== 表题通道（WCAG 1.3.1：caption 属性 / caption 插槽 → 内部 table 的 <caption>） =====
describe('table 表题通道（caption）', () => {
  const flush = async (): Promise<void> => {
    await new Promise<void>((r) => setTimeout(r, 0))
  }

  function captionOf(el: OASTable): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part="caption"]')!
  }

  it('caption 属性 → 内部 caption 可见且文本正确；缺省 hidden 不占位', async () => {
    const plain = mount()
    expect(captionOf(plain).hidden, '无表题时 caption 不渲染').toBe(true)
    const el = mount({ caption: '用户列表' })
    await flush()
    const cap = captionOf(el)
    expect(cap.hidden, '有表题时 caption 可见').toBe(false)
    expect(cap.textContent, '属性文本经 slot fallback 进入 caption').toContain('用户列表')
  })

  it('caption 插槽优先于属性（富内容表题）', async () => {
    const el = mount({ caption: '属性兜底' })
    const slotted = document.createElement('strong')
    slotted.setAttribute('slot', 'caption')
    slotted.textContent = '富文本表题'
    el.appendChild(slotted)
    await flush()
    const cap = captionOf(el)
    expect(cap.hidden, '插槽内容使 caption 可见').toBe(false)
    const slot = cap.querySelector<HTMLSlotElement>('slot')!
    const assigned = slot.assignedNodes({ flatten: true })
    expect(
      assigned.some((n) => (n.textContent ?? '').includes('富文本表题')),
      '插槽内容优先分配',
    ).toBe(true)
    // 属性兜底节点不应残留（插槽有内容时不渲染 fallback）
    expect(slot.querySelector('.caption-fallback')).toBeNull()
  })

  it('caption 运行时更新不触发整表重建；与 aria-label 共存（caption 结构 + 显式覆盖）', async () => {
    const el = mount({ caption: '表题一' })
    await flush()
    const firstRow = rows(el)[0]!
    el.setAttribute('caption', '表题二')
    await flush()
    expect(captionOf(el).textContent).toContain('表题二')
    expect(rows(el)[0], '仅表题变化不应重建行').toBe(firstRow)
    // aria-label 与 caption 并存：DOM 层两者都在（accname 计算由浏览器按 aria-label 覆盖）
    el.setAttribute('aria-label', '显式名')
    const table = el.shadowRoot!.querySelector('table')!
    expect(table.getAttribute('aria-label')).toBe('显式名')
    expect(captionOf(el).hidden).toBe(false)
    // 移除两者 → caption 重新隐藏
    el.removeAttribute('caption')
    await flush()
    expect(captionOf(el).hidden).toBe(true)
  })
})

// ===== 行键回退路径性能（row-key 缺失时按行对象缓存 JSON.stringify 结果） =====
// 5000 行渲染时回退键曾被重复计算约 1 万次（visibleFlat 与 buildRow 各一遍）；
// 缓存后同一行对象在一次渲染管线内只序列化一次，行对象内容变化仍须宿主换新对象
// （与 row-key 语义一致：键由数据内容派生，内容原地变更不重算）。
describe('table 行键回退缓存', () => {
  /** 仅统计以「探测行对象」为参数的 JSON.stringify 调用（data 序列化等非行参数不计） */
  function countRowStringify(spy: { mock: { calls: unknown[][] } }): number {
    return spy.mock.calls.filter((call) => {
      const arg = call[0] as { __probe?: boolean } | null | undefined
      return !!arg && typeof arg === 'object' && arg.__probe === true
    }).length
  }

  it('无 row-key 的一次全量渲染：每个行对象只 stringify 一次（可见行与行渲染共用同一回退键）', () => {
    const data = Array.from({ length: 20 }, (_, i) => ({ __probe: true, name: `行${i}` }))
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    const spy = vi.spyOn(JSON, 'stringify')
    let count = -1
    try {
      el.setAttribute('data', JSON.stringify(data)) // 数组参数不计入行对象统计
      document.body.appendChild(el)
      count = countRowStringify(spy)
    } finally {
      spy.mockRestore()
    }
    expect(rows(el).length).toBe(data.length)
    expect(count, '20 行应只 stringify 20 次（修复前可见行 + 行渲染各一次 = 40）').toBe(data.length)
  })

  it('row-key 命中时零回退：不为任何行对象调用 JSON.stringify', () => {
    const data = Array.from({ length: 10 }, (_, i) => ({ __probe: true, key: `k${i}`, name: `行${i}` }))
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    const spy = vi.spyOn(JSON, 'stringify')
    let count = -1
    try {
      el.setAttribute('data', JSON.stringify(data))
      document.body.appendChild(el)
      count = countRowStringify(spy)
    } finally {
      spy.mockRestore()
    }
    expect(rows(el).length).toBe(data.length)
    expect(count, 'row-key 存在的路径不应走回退序列化').toBe(0)
  })

  it('跨渲染复用：仅选择变化（增量补丁路径）对同一批行对象零 stringify', () => {
    const data = Array.from({ length: 10 }, (_, i) => ({ __probe: true, name: `行${i}` }))
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    el.setAttribute('checkable', '')
    el.setAttribute('data', JSON.stringify(data))
    document.body.appendChild(el)
    const keys = rows(el).map((r) => r.getAttribute('data-key')!)
    expect(keys.length).toBe(data.length)
    const spy = vi.spyOn(JSON, 'stringify')
    let count = -1
    try {
      // 仅 selected 变化 → 增量快路径（不重解析 data），表头全选态复用 flat 缓存中的同一批行对象
      el.setAttribute('selected', keys.join(','))
      count = countRowStringify(spy)
    } finally {
      spy.mockRestore()
    }
    expect(count, '同一批行对象的回退键已缓存，增量路径应零 stringify').toBe(0)
  })
})

describe('OASTable 编辑态底色 token 收口（组件私有变量）', () => {
  it('td[data-editing] 底色定义走私有变量 --_oas-cell-editing-bg（primary 8% color-mix，视觉零变化），不引用未定义全局 token', () => {
    // 样式已抽取至 style/ 目录（base.ts 基础段 + features.ts 特性段），源文件断言覆盖两段拼接
    const src =
      readFileSync(join(import.meta.dirname, 'style/base.ts'), 'utf8') +
      readFileSync(join(import.meta.dirname, 'style/features.ts'), 'utf8')
    // 定义：含 color-mix 与 --oas-color-primary，比例保持 8%（编辑中单元格底色配方原值）
    expect(src).toMatch(/--_oas-cell-editing-bg:\s*color-mix\(in srgb, var\(--oas-color-primary\) 8%, transparent\)/)
    // 引用：编辑态规则消费私有变量
    expect(src).toMatch(/background:\s*var\(--_oas-cell-editing-bg\)/)
    // 误导源清零：全文件不再以 var() 引用 theme 中不存在的 --oas-color-primary-soft（注释提及不算引用）
    expect(src, '不得再以 var() 引用未定义的 --oas-color-primary-soft').not.toContain('var(--oas-color-primary-soft')
  })
})

function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect
}

describe('OASTable visualViewport offset（可视带推移）', () => {
  const FILTER_COLS = JSON.stringify([
    {
      key: 'name',
      title: '姓名',
      filterable: true,
      filters: [
        { label: '张三', value: '张三' },
        { label: '李四', value: '李四' },
      ],
    },
    { key: 'age', title: '年龄' },
  ])
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let savedVv: PropertyDescriptor | undefined

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    floatingSpy.placements.length = 0
    floatingSpy.viewports.length = 0
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  it('过滤面板：viewport 携带可视带偏移，纵向夹到 offsetTop + 4、水平夹到 offsetLeft + 4', () => {
    const el = mount({ columns: FILTER_COLS, data: DATA })
    const btn = el.shadowRoot!.querySelector<HTMLElement>('th[data-key="name"] .filter-btn')!
    btn.getBoundingClientRect = () => rectOf(20, 20, 24, 24)
    btn.click()
    const panel = el.shadowRoot!.querySelector<HTMLElement>('.filter-panel')!
    expect(floatingSpy.viewports.at(-1)).toMatchObject({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    // happy-dom 面板零高：top 初值 44+6=50 < 带顶 120 → 夹到 124（旧 50 带外）；left 20 → 夹到 44
    expect(panel.style.top).toBe('124px')
    expect(panel.style.left).toBe('44px')
  })

  it('单元格溢出提示：viewport 携带可视带偏移，定位落在可视带内', () => {
    const el = mount({ columns: FILTER_COLS, data: DATA })
    const td = el.shadowRoot!.querySelector<HTMLTableCellElement>('td[data-col="name"]')!
    td.getBoundingClientRect = () => rectOf(20, 20, 100, 32)
    Object.defineProperty(td, 'scrollWidth', { value: 200, configurable: true })
    Object.defineProperty(td, 'clientWidth', { value: 100, configurable: true })
    td.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    const tip = el.shadowRoot!.querySelector<HTMLElement>('[part="cell-tooltip"]')!
    expect(tip.getAttribute('data-visible')).toBe('true')
    expect(floatingSpy.viewports.at(-1)).toMatchObject({ width: 760, height: 380, offsetLeft: 40, offsetTop: 120 })
    // top 初值 52+6=58 < 带顶 120 → 夹到 124（旧 58 带外）；left 20 → 夹到 44
    expect(tip.style.top).toBe('124px')
    expect(tip.style.left).toBe('44px')
  })
})

// ---------------------------------------------------------------------------
// RTL 树表/展开行/分组展开钮镜像（对齐 oas-tree 标杆）：
// data-rtl 钩子 + CSS scaleX(-1)（展开态组合 rotate 保持朝下）。
// ---------------------------------------------------------------------------

describe('OASTable RTL 展开钮镜像', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('dir="rtl" 下 data-rtl 在场；LTR 缺席', () => {
    const rtl = mount({ dir: 'rtl' })
    expect(rtl.hasAttribute('data-rtl'), 'RTL 判定钩子在场').toBe(true)
    document.body.innerHTML = ''
    const ltr = mount()
    expect(ltr.hasAttribute('data-rtl'), 'LTR 不带镜像钩子').toBe(false)
  })

  it('CSS 含 :host([data-rtl]) .toggle 镜像规则（折叠朝左、展开态组合旋转朝下）', () => {
    const el = mount({ dir: 'rtl' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/:host\(\[data-rtl\]\) \.toggle\s*\{\s*transform:\s*scaleX\(-1\)/)
    expect(css).toMatch(/:host\(\[data-rtl\]\) \.toggle\.open\s*\{\s*transform:\s*scaleX\(-1\)\s*rotate\(90deg\)/)
  })

  it('dir 属性运行时切换即时刷新（observedAttributes 含 dir）', () => {
    const el = mount()
    expect(el.hasAttribute('data-rtl')).toBe(false)
    el.setAttribute('dir', 'rtl')
    expect(el.hasAttribute('data-rtl'), 'dir 切换后即时重判定').toBe(true)
  })

  it('`.toggle` 基础规则声明 direction:ltr + unicode-bidi:isolate（阻断 UA 双向自动镜像）', () => {
    const el = mount({ dir: 'rtl' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.toggle\s*\{[^}]*direction:\s*ltr/)
    expect(css).toMatch(/\.toggle\s*\{[^}]*unicode-bidi:\s*isolate/)
  })

  describe('T82 幽灵拖拽回归（列宽拖拽 pointercancel 收尾）', () => {
    it('列宽拖拽 pointercancel 后停止跟随且清拖拽态（宽度中间值已实时落盘）', () => {
      const el = mount()
      const th = el.shadowRoot!.querySelectorAll<HTMLElement>('th[data-key]')[1]!
      // happy-dom 无布局：stub 列头 rect（右缘 100 → 热区 [92,100]，clientX=95 命中）
      Object.defineProperty(th, 'getBoundingClientRect', {
        value: () => ({
          width: 100,
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: 100,
          bottom: 40,
          height: 40,
          toJSON: () => ({}),
        }),
        configurable: true,
      })
      const thead = el.shadowRoot!.querySelector('thead')!
      // pointerdown 以 th 为 target（inResizeZone 读 e.target.closest('th[data-key]')）；
      // setPointerCapture 后 move/cancel 重定向到 th、经冒泡被 thead 上的监听接收
      th.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 95, button: 0 }))
      expect(el.hasAttribute('data-col-resizing'), '前置：进入列宽拖拽态').toBe(true)
      th.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 120 }))
      // 拖拽中实时写 th.style.width（startWidth+25；columns 落盘在 pointerup）
      expect(th.style.width, '前置：拖拽中实时调宽').toBe('125px')
      th.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, clientX: 120 }))
      expect(el.hasAttribute('data-col-resizing'), 'cancel 后拖拽态清理').toBe(false)
      // cancel 后指针移动不得再驱动调宽：重渲染可能重建 th/thead——重新获取活引用再派发
      const thAfter = el.shadowRoot!.querySelectorAll<HTMLElement>('th[data-key]')[1]!
      const theadAfter = el.shadowRoot!.querySelector('thead')!
      const w0 = thAfter.style.width
      theadAfter.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 300 }))
      expect(thAfter.style.width, '幽灵拖拽：cancel 后不得再变宽').toBe(w0)
      // cancel 收尾复位 resizeState：可重新开始新一轮拖拽（不残留旧拖拽上下文）
      thAfter.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 95, button: 0 }))
      expect(el.hasAttribute('data-col-resizing'), 'cancel 后可重新进入拖拽态').toBe(true)
      thAfter.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 110 }))
      const thFinal = el.shadowRoot!.querySelectorAll<HTMLElement>('th[data-key]')[1]!
      expect(thFinal.style.width, '新拖拽从当前宽度重新起算').toBe(`${Number.parseInt(w0, 10) + 15}px`)
    })
  })
})

describe('size 别名等价（table 密度档位 CSS）', () => {
  const normCss = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const ruleBodyOf = (rawCss: string, target: string): string => {
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = (m[1] ?? '').split(',').map(normCss)
      if (sels.includes(normCss(target))) return normCss(m[2] ?? '')
    }
    return ''
  }

  it('small/sm、large/lg CSS 规则体一致且别名不告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ size: 'sm' })
      expect(warn).not.toHaveBeenCalled()
      const css = readShadowStyleText(el.shadowRoot!)
      const sFull = ruleBodyOf(css, ":host([size='small'])")
      expect(sFull).toContain('--_cell-py')
      expect(ruleBodyOf(css, ":host([size='sm'])")).toBe(sFull)
      const lFull = ruleBodyOf(css, ":host([size='large'])")
      expect(lFull).not.toBe('')
      expect(ruleBodyOf(css, ":host([size='lg'])")).toBe(lFull)
      el.remove()
    } finally {
      warn.mockRestore()
    }
  })
})
