import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'
// 仅内部诊断计数（非公开 API）：以差值断言全量渲染是否发生
import { tableRenderDiagnostics } from './oas-table.js'

/**
 * client 模式渲染签名金本位。
 *
 * 目的：把 client 模式在典型配置下的 shadow DOM 结构（tag + 类名 + part 层级）
 * 固化为逐字节断言——后续行模型管道改造（server 分支短路本地过滤/排序等）必须
 * 保证 client 路径零漂移，本文件是可量化的判据；任何结构变化都应在此显式暴露。
 *
 * 覆盖配置（≥9）：基础表 / 排序态 / 过滤态 / 分组态 / 分页态 / 树展开 / 行选择 /
 * 合计 / 空态 / loading。
 */

/** shadow 内元素树序列化：tag.类名@part 缩进文本（STYLE 跳过；文本另用 bodyText 断言） */
function domSig(root: Element | ShadowRoot): string {
  const out: string[] = []
  const walk = (node: Element, depth: number): void => {
    if (node.tagName === 'STYLE') return
    const cls = [...node.classList].sort().join('.')
    const part = node.getAttribute('part')
    out.push(`${'  '.repeat(depth)}${node.tagName.toLowerCase()}${cls ? `.${cls}` : ''}${part ? `@${part}` : ''}`)
    for (const child of [...node.children]) walk(child, depth + 1)
  }
  for (const child of [...root.children]) walk(child, 0)
  return out.join('\n')
}

function mount(attrs: Record<string, string> = {}): OASTable {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.columns)
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
    )
  if (!attrs.data)
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '张三', age: 30 },
        { name: '李四', age: 25 },
        { name: '王五', age: 35 },
      ]),
    )
  document.body.appendChild(el)
  return el
}

const rowsOf = (el: OASTable): HTMLElement[] => [...el.shadowRoot!.querySelectorAll('[part="row"]')] as HTMLElement[]
const bodyText = (el: OASTable): string => el.shadowRoot!.querySelector('tbody')!.textContent ?? ''

describe('OASTable client 渲染签名金本位', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('基础表：表头 + 数据行结构签名', () => {
    const el = mount()
    expect(rowsOf(el).length).toBe(3)
    expect(bodyText(el)).toContain('张三')
    expect(domSig(el.shadowRoot!)).toBe(
      [
        'div.table-toolbar@toolbar',
        'div.rows-error@rows-error',
        '  span.rows-error-icon',
        '    svg',
        '      circle',
        '      path',
        '      circle',
        '  span.rows-error-text',
        '  button.rows-error-retry@rows-error-retry',
        'div.table-scroll@scroll',
        '  table@table',
        '    caption.table-caption@caption',
        '      slot',
        '    thead@head',
        '      tr',
        '        th.align-left@header',
        '          button.col-move.up@col-move-up',
        '            svg',
        '              path',
        '          button.col-move.down@col-move-down',
        '            svg',
        '              path',
        '        th.align-left@header',
        '          button.col-move.up@col-move-up',
        '            svg',
        '              path',
        '          button.col-move.down@col-move-down',
        '            svg',
        '              path',
        '    tbody@body',
        '      tr.row@row',
        '        td',
        '        td',
        '      tr.row@row',
        '        td',
        '        td',
        '      tr.row@row',
        '        td',
        '        td',
        'div.pagination@pagination',
      ].join('\n'),
    )
  })

  it('排序态：sort-key/sort-order 受控排序行序与表头指示', () => {
    const el = mount({
      'sort-key': 'age',
      'sort-order': 'asc',
      columns: JSON.stringify([
        { key: 'name', title: '姓名', sortable: true },
        { key: 'age', title: '年龄', sortable: true },
      ]),
    })
    expect(rowsOf(el).length).toBe(3)
    expect(bodyText(el)).toContain('李四')
    expect(bodyText(el).indexOf('李四')).toBeLessThan(bodyText(el).indexOf('张三'))
    expect(el.shadowRoot!.querySelector('th[data-key="age"]')!.getAttribute('data-order')).toBe('asc')
    expect(el.shadowRoot!.querySelector('th[data-key="age"]')!.classList.contains('sortable')).toBe(true)
    // 结构金本位（sortable th 额外带 button.sort-btn 包裹标题+字形（排序键盘可达），span.sort-icon 进按钮；
    // 其余与基础表完全一致）
    expect(domSig(el.shadowRoot!)).toBe(
      [
        'div.table-toolbar@toolbar',
        'div.rows-error@rows-error',
        '  span.rows-error-icon',
        '    svg',
        '      circle',
        '      path',
        '      circle',
        '  span.rows-error-text',
        '  button.rows-error-retry@rows-error-retry',
        'div.table-scroll@scroll',
        '  table@table',
        '    caption.table-caption@caption',
        '      slot',
        '    thead@head',
        '      tr',
        '        th.align-left.sortable@header',
        '          button.sort-btn',
        '            span.sort-icon',
        '          button.col-move.up@col-move-up',
        '            svg',
        '              path',
        '          button.col-move.down@col-move-down',
        '            svg',
        '              path',
        '        th.align-left.sortable@header',
        '          button.sort-btn',
        '            span.sort-icon',
        '          button.col-move.up@col-move-up',
        '            svg',
        '              path',
        '          button.col-move.down@col-move-down',
        '            svg',
        '              path',
        '    tbody@body',
        '      tr.row@row',
        '        td',
        '        td',
        '      tr.row@row',
        '        td',
        '        td',
        '      tr.row@row',
        '        td',
        '        td',
        'div.pagination@pagination',
      ].join('\n'),
    )
  })

  it('过滤态：filter-values 命中行渲染', () => {
    const el = mount({ 'filter-values': JSON.stringify({ name: '张三' }) })
    expect(rowsOf(el).length).toBe(1)
    expect(bodyText(el)).toContain('张三')
    expect(bodyText(el)).not.toContain('李四')
  })

  it('分组态：group-by 分节头 + 组内行', () => {
    const el = mount({
      data: JSON.stringify([
        { name: 'A', age: 1 },
        { name: 'B', age: 2 },
        { name: 'A', age: 3 },
      ]),
      'group-by': 'name',
    })
    const groupHeaders = [...el.shadowRoot!.querySelectorAll('tr.group-header')]
    expect(groupHeaders.length).toBe(2)
    expect(rowsOf(el).length).toBe(3)
    expect(bodyText(el)).toContain('A')
    expect(domSig(el.shadowRoot!)).toContain('tr.group-header')
  })

  it('分页态：pagination 内部切片（第 1 页 10 行，翻第 2 页余行）', () => {
    const data = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ name: `行${i}`, age: i })))
    const el = mount({ pagination: '', 'page-size': '10', current: '1', data })
    expect(rowsOf(el).length).toBe(10)
    expect(bodyText(el)).toContain('行0')
    el.setAttribute('current', '2')
    expect(rowsOf(el).length).toBe(2)
    expect(bodyText(el)).toContain('行10')
    expect(bodyText(el)).toContain('行11')
    const pager = el.shadowRoot!.querySelector('.pagination oas-pagination')
    expect(pager?.getAttribute('total'), '分页器在场且 total=数据行数 12（缺席 → undefined 一并拦下）').toBe('12')
    expect(pager?.getAttribute('current')).toBe('2')
  })

  it('树展开：children + expanded 渲染父子行', () => {
    const el = mount({
      data: JSON.stringify([
        { name: '父', age: 1, children: [{ name: '子', age: 2 }] },
        { name: '旁', age: 3 },
      ]),
      'row-key': 'name',
      expanded: '父',
    })
    expect(rowsOf(el).length).toBe(3)
    expect(bodyText(el)).toContain('子')
    expect(
      el.shadowRoot!.querySelector('button.toggle')?.getAttribute('aria-expanded'),
      '展开钮在场且父行呈展开态（缺席 → undefined 一并拦下）',
    ).toBe('true')
  })

  it('行选择：checkable + selected 行选中态', () => {
    const el = mount({ checkable: '', selected: '张三', 'row-key': 'name' })
    expect(
      el.shadowRoot!.querySelector('th.check-cell input[type="checkbox"]')?.tagName,
      '全列表头在场且含真实 checkbox（缺席 → undefined 一并拦下）',
    ).toBe('INPUT')
    expect(rowsOf(el).length).toBe(3)
    const checked = el.shadowRoot!.querySelectorAll('tr.row[data-selected="true"]')
    expect(checked.length).toBe(1)
    expect(checked[0]!.getAttribute('data-key')).toBe('张三')
    expect(el.shadowRoot!.querySelectorAll('input[type="checkbox"]').length).toBe(4)
  })

  it('合计：summary 聚合行渲染', () => {
    const el = mount({ summary: JSON.stringify([{ key: 'age', type: 'sum' }]) })
    const summaryRow = el.shadowRoot!.querySelector('tr.summary')
    expect(summaryRow?.textContent, '合计行在场且聚合值正确（缺席 → undefined 一并拦下）').toContain('90')
    expect(rowsOf(el).length).toBe(3)
  })

  it('空态：data 为空渲染 .empty 占位', () => {
    const el = mount({ data: '[]' })
    const emptyTd = el.shadowRoot!.querySelector('td.empty')
    expect(emptyTd?.textContent, '空态占位在场且文案正确（缺席 → undefined 一并拦下）').toContain('暂无数据')
    expect(rowsOf(el).length).toBe(0)
    expect(domSig(el.shadowRoot!)).toContain('td.empty')
  })

  it('loading：加载占位行（spin + 文案，表头保留）', () => {
    const el = mount({ loading: '' })
    const loadingTd = el.shadowRoot!.querySelector('td.loading')
    expect(loadingTd?.querySelector('span.spin')?.tagName, 'loading 行在场且含 spin 图标').toBe('SPAN')
    expect(loadingTd?.textContent, 'loading 行在场且文案正确（缺席 → undefined 一并拦下）').toContain('加载中')
    expect(rowsOf(el).length).toBe(0)
    expect(el.shadowRoot!.querySelectorAll('thead th')).toHaveLength(2)
    expect(domSig(el.shadowRoot!)).toContain('td.loading')
  })
})

/**
 * data 属性脏判定（渲染签名税修复）回归。
 *
 * 背景：renderSignature 曾遍历全部 observedAttributes 并把 data 属性全量值（十万行场景
 * 24.3M 码元）拼进签名字符串且常驻——每次 update 付出全量读取 + 拼接 + 比较外加双份常驻内存。
 * 修复：data 移出签名，变更脏判定下沉到属性边界（attributeChangedCallback 与上次属性值
 * 做字符串相等比较 → dataDirty 粘性标志），update 快路径签名一致但 dataDirty 时回落全量重渲。
 *
 * 正确性红线：任何 data 真变更必须导致重渲（宁可多渲，不可漏渲）——同长度不同内容变更是
 * 防碰撞漏检的关键用例。
 */
describe('OASTable data 属性脏判定（签名税修复回归）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('同值重赋（同引用）→ 快路径 no-op：渲染计数不变、行节点身份保持', () => {
    const el = mount()
    const before = tableRenderDiagnostics.visibleBuilds
    const trs = rowsOf(el)
    // 同引用同值重赋（CE 规范：同值 setAttribute 同样触发 attributeChangedCallback）
    el.setAttribute('data', el.getAttribute('data')!)
    expect(tableRenderDiagnostics.visibleBuilds, '同值重赋不得触发全量重渲（渲染计数不变）').toBe(before)
    expect(rowsOf(el)[0], 'no-op 不重建行 DOM（行节点身份保持）').toBe(trs[0])
    expect(bodyText(el)).toContain('张三')
  })

  it('同值重赋（同内容不同引用）→ 快路径 no-op：字符串值相等判定不误报脏', () => {
    const el = mount()
    const before = tableRenderDiagnostics.visibleBuilds
    const trs = rowsOf(el)
    // 构造内容相同的新串（宿主每次 JSON.stringify 重灌的典型形态：内容等、引用不同）
    const rows = JSON.parse(el.getAttribute('data')!) as Array<Record<string, unknown>>
    const same = JSON.stringify(rows.map((r) => ({ ...r })))
    expect(same === el.getAttribute('data'), '前置自证：新串内容与原属性值完全一致').toBe(true)
    el.setAttribute('data', same)
    expect(tableRenderDiagnostics.visibleBuilds, '同内容不同引用不得触发全量重渲').toBe(before)
    expect(rowsOf(el)[0], '行节点身份保持').toBe(trs[0])
  })

  it('同长度不同内容重赋 → 全量重渲（防碰撞漏检红线）：单元格值 30→31 可见', () => {
    const el = mount()
    const before = tableRenderDiagnostics.visibleBuilds
    expect(bodyText(el)).toContain('30')
    // 同长度不同内容：age 30→31（序列化串等长，值比较判定不等 → 必须重渲）
    const raw = el.getAttribute('data')!
    const rows = JSON.parse(raw) as Array<Record<string, unknown>>
    rows[0]!['age'] = 31
    const next = JSON.stringify(rows)
    expect(next.length, '前置自证：序列化串与原串同长度（红线场景前提）').toBe(raw.length)
    el.setAttribute('data', next)
    expect(tableRenderDiagnostics.visibleBuilds, '真变更必须触发全量重渲').toBe(before + 1)
    expect(bodyText(el), '新值可见（漏检即在此暴露）').toContain('31')
    expect(bodyText(el), '旧值不再渲染').not.toContain('30')
  })

  it('removeAttribute("data") → 走空态语义全量渲染', () => {
    const el = mount()
    const before = tableRenderDiagnostics.visibleBuilds
    expect(rowsOf(el).length).toBe(3)
    // null 与上次值不等 → dirty → 全量渲染 → data 缺席按空数组解析 → 空态
    el.removeAttribute('data')
    expect(tableRenderDiagnostics.visibleBuilds, '移除 data 触发全量渲染').toBe(before + 1)
    expect(el.shadowRoot!.querySelector('td.empty'), '空态占位在场').not.toBe(null)
    expect(rowsOf(el).length).toBe(0)
  })

  it('selected 切换在 data 在场时仍走补丁快路径，且签名计算零读取 data 属性（排除生效）', () => {
    const el = mount({ checkable: '', selected: '', 'row-key': 'name' })
    const before = tableRenderDiagnostics.visibleBuilds
    const trs = rowsOf(el)
    // spy 宿主 getAttribute：快路径一轮 update 里 renderSignature 不得再读 data（24.3M 码元级税点）
    const spy = vi.spyOn(el, 'getAttribute')
    try {
      el.setAttribute('selected', '李四')
      expect(tableRenderDiagnostics.visibleBuilds, '仅选择变化不得全量重渲').toBe(before)
      expect(rowsOf(el)[0], '补丁不重建行 DOM').toBe(trs[0])
      expect(el.shadowRoot!.querySelector('tr[data-key="李四"]')!.getAttribute('data-selected')).toBe('true')
      expect(
        spy.mock.calls.filter(([n]) => n === 'data').length,
        '快路径签名计算零读取 data 属性（签名排除生效）',
      ).toBe(0)
    } finally {
      spy.mockRestore()
    }
  })

  it('挂载前 data 变更未渲染时同值重写不吞变更（粘性脏标记）', () => {
    // 粘性语义护栏（首渲染前防御 + 重入写防御）：渲染态下 ACC→update 同步执行，每次属性
    // 写立即被 update 消费，「相等即清脏」的字面实现在该形态下不会漏；但未连接期间
    //（rendered=false）core 的 ACC 直接 return——两次写之间无渲染出口，字面实现会把
    // 第一次变更当同值写清掉。粘性标志（仅全量渲染出口清除）覆盖此窗口，也为未来任何
    // 「变更与消费分离」的重入通道兜底——宁可多渲，不可漏渲。
    const data = JSON.stringify([{ name: '新值', age: 1 }])
    const el = new OASTable()
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute('data', data)
    el.setAttribute('data', data) // 同值重写：不得清除待渲染的 dirty
    document.body.appendChild(el)
    expect(bodyText(el), '挂载后渲染的是最后一次写入的数据（变更未被吞）').toContain('新值')
  })
})
