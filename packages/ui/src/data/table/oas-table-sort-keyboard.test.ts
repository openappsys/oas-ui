import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'

/**
 * 排序键盘可达（WCAG 2.1.1 / 4.1.2，A 级）组件层单测：
 * - 可排序 th 内含原生 button.sort-btn（天然可聚焦 + Enter/Space 激活），包裹列标题文本；
 * - 字形 `↑/↓/↕` aria-hidden（读屏不再把列名读成「姓名 ↑」）；
 * - th 上 aria-sort 随排序态三态同步（ascending / descending / none）；
 * - 按钮 click 冒泡复用 thead 既有委托（onTheadSortClick → sortBy）——单一实现零漂移；
 * - 同步重渲染（head.innerHTML='' 重建表头）后焦点归还新按钮，键盘流不断链。
 */

function sortableTh(el: OASTable, key: string): HTMLElement {
  const th = el.shadowRoot!.querySelector<HTMLElement>(`th[data-key="${key}"]`)
  expect(th, `th[data-key="${key}"] 存在`).toBeInstanceOf(HTMLTableCellElement)
  expect(th!.classList.contains('sortable'), '该列为可排序列').toBe(true)
  return th!
}

function sortBtn(el: OASTable, key: string): HTMLButtonElement {
  const btn = sortableTh(el, key).querySelector<HTMLButtonElement>('button.sort-btn')
  expect(btn, '排序按钮存在').toBeInstanceOf(HTMLButtonElement)
  return btn!
}

describe('OASTable 排序键盘可达', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  function mount(): OASTable {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '王五', age: 35 },
        { name: '张三', age: 30 },
        { name: '李四', age: 25 },
      ]),
    )
    el.columns = [
      { key: 'name', title: '姓名', sortable: true },
      { key: 'age', title: '年龄' },
    ]
    document.body.appendChild(el)
    return el
  }

  it('可排序 th 含排序按钮：标题文本在按钮内、字形 aria-hidden、th aria-sort=none', () => {
    const el = mount()
    const btn = sortBtn(el, 'name')
    expect(btn.type, '按钮 type=button（不触发表单提交语义）').toBe('button')
    expect(btn.textContent, '列标题文本在按钮内（可访问名）').toContain('姓名')
    const icon = btn.querySelector<HTMLElement>('.sort-icon')
    expect(icon, '字形仍在').toBeInstanceOf(HTMLSpanElement)
    expect(icon!.getAttribute('aria-hidden'), '字形对读屏隐藏').toBe('true')
    expect(sortableTh(el, 'name').getAttribute('aria-sort'), '未排序可排序列 aria-sort=none').toBe('none')
  })

  it('非 sortable th：无排序按钮、无 aria-sort', () => {
    const el = mount()
    const th = el.shadowRoot!.querySelector<HTMLElement>('th[data-key="age"]')!
    expect(th.querySelector('button.sort-btn'), '不可排序列无排序按钮').toBeNull()
    expect(th.hasAttribute('aria-sort'), '不可排序列不写 aria-sort').toBe(false)
  })

  it('按钮 click（键盘激活的原生 click 冒泡）触发排序：sort-key/order 写回 + aria-sort 同步', () => {
    const el = mount()
    const events: Array<{ key: string; order: string }> = []
    el.addEventListener('oas-sort-change', (e) => {
      const d = (e as CustomEvent<{ key: string; order: string }>).detail
      events.push({ key: d.key, order: d.order })
    })
    sortBtn(el, 'name').click()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(el.getAttribute('sort-order')).toBe('asc')
    expect(events).toEqual([{ key: 'name', order: 'asc' }])
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('ascending')
  })

  it('连续激活三态循环：aria-sort ascending → descending → none', () => {
    const el = mount()
    sortBtn(el, 'name').click()
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('ascending')
    sortBtn(el, 'name').click()
    expect(el.getAttribute('sort-order')).toBe('desc')
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('descending')
    sortBtn(el, 'name').click()
    expect(el.getAttribute('sort-key'), '三击清空排序').toBeNull()
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('none')
  })

  it('焦点保持：聚焦按钮激活排序后，焦点回到重渲染出的新按钮（键盘流不断链）', () => {
    const el = mount()
    const btn = sortBtn(el, 'name')
    btn.focus()
    expect(el.shadowRoot!.activeElement, '前置：按钮已聚焦').toBe(btn)
    btn.click()
    // 同步重渲染拆掉了旧 th/旧按钮，焦点必须落在按列 key 重查出的新按钮上
    const fresh = sortBtn(el, 'name')
    expect(fresh, '重渲染后按钮为新实例').not.toBe(btn)
    expect(el.shadowRoot!.activeElement, '焦点归还新按钮').toBe(fresh)
  })

  it('shift 激活多列排序：序号徽章在按钮内（可读）+ 双列 aria-sort=ascending', () => {
    const el = mount()
    el.columns = [
      { key: 'name', title: '姓名', sortable: true },
      { key: 'age', title: '年龄', sortable: true },
    ]
    // 直接写 multi-sort 制造多列态（表头渲染带序号徽章的既有契约）
    el.setAttribute(
      'multi-sort',
      JSON.stringify([
        { key: 'name', order: 'asc' },
        { key: 'age', order: 'asc' },
      ]),
    )
    const nameBtn = sortBtn(el, 'name')
    expect(nameBtn.querySelector('.sort-index')?.textContent, '多列序号徽章在按钮内').toBe('1')
    expect(
      nameBtn.querySelector('.sort-index')!.getAttribute('aria-hidden'),
      '序号对读屏可见（排序优先级信息）',
    ).toBeNull()
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('ascending')
    expect(sortableTh(el, 'age').getAttribute('aria-sort')).toBe('ascending')
    expect(sortableTh(el, 'name').getAttribute('data-sort-index')).toBe('1')
    // shift 派发（键盘 Shift+Enter 激活的 click 带 shiftKey）：追加/切换多列排序同一契约
    const ageBtn = sortBtn(el, 'age')
    ageBtn.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    // shift 点击的真实效果断言：multi-sort 追加 age 列（ 复核 W-1——此前派发后无断言）
    // shift 再点已 asc 的列 = 升到 desc（多列循环语义，实测锁定）
    expect(JSON.parse(el.getAttribute('multi-sort')!)).toEqual([
      { key: 'name', order: 'asc' },
      { key: 'age', order: 'desc' },
    ])
    expect(sortableTh(el, 'age').getAttribute('data-sort-index')).toBe('2')
    expect(sortableTh(el, 'age').getAttribute('aria-sort')).toBe('descending')
  })

  it('多级表头子列排序按钮同样可达（fillHeaderCell 扁平与多行叶子共用）', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '王五' }, { name: '张三' }]))
    el.columns = [
      {
        key: 'base',
        title: '基础',
        children: [{ key: 'name', title: '姓名', sortable: true }],
      },
    ]
    document.body.appendChild(el)
    sortBtn(el, 'name').click()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('ascending')
  })

  it('headerTemplate 自定义列头 + sortable：模板内容进排序按钮（可访问名随之）', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '王五' }, { name: '张三' }]))
    const tpl = document.createElement('template')
    tpl.innerHTML = '<span class="tpl-title">自定义姓名头</span>'
    el.columns = [{ key: 'name', title: '姓名', sortable: true, headerTemplate: tpl }]
    document.body.appendChild(el)
    const btn = sortBtn(el, 'name')
    expect(btn.querySelector('.tpl-title')?.textContent, '模板内容在按钮内').toBe('自定义姓名头')
    btn.click()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('ascending')
  })

  it('headerTemplate + 非 sortable：模板仍直接铺进 th（现状回归对照）', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '王五' }, { name: '张三' }]))
    const tpl = document.createElement('template')
    tpl.innerHTML = '<span class="tpl-title">纯展示头</span>'
    el.columns = [{ key: 'name', title: '姓名', headerTemplate: tpl }]
    document.body.appendChild(el)
    const th = el.shadowRoot!.querySelector<HTMLElement>('th[data-key="name"]')!
    expect(th.querySelector('.tpl-title')?.textContent).toBe('纯展示头')
    expect(th.querySelector('button.sort-btn'), '不可排序无按钮').toBeNull()
  })

  it('th 直点路径不受影响（既有委托回归对照：th.click() 仍排序）', () => {
    const el = mount()
    sortableTh(el, 'name').click()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(sortableTh(el, 'name').getAttribute('aria-sort')).toBe('ascending')
  })
})
