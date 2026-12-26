import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASCascader } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const OPTIONS = JSON.stringify([
  {
    label: '浙江',
    value: 'zj',
    children: [
      { label: '杭州', value: 'hz' },
      { label: '宁波', value: 'nb' },
    ],
  },
  { label: '江苏', value: 'js', children: [{ label: '南京', value: 'nj' }] },
])

function mount(attrs: Record<string, string> = {}): OASCascader {
  const el = new OASCascader()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.options) el.setAttribute('options', OPTIONS)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASCascader): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="trigger"]')!
}

function dropdown(el: OASCascader): HTMLElement {
  return el.shadowRoot!.querySelector('.dropdown')!
}

function panels(el: OASCascader): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.panel')]
}

function rows(el: OASCascader, panelIdx = 0): HTMLElement[] {
  const p = panels(el)[panelIdx]
  return p ? [...p.querySelectorAll<HTMLElement>('[role="option"]')] : []
}

function searchInput(el: OASCascader): HTMLInputElement {
  return el.shadowRoot!.querySelector('input.search-input')!
}

/** 冲刷微任务 + 一个宏任务（懒加载 Promise 链落定） */
async function tick(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

describe('OASCascader', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染 trigger，未选择显示 placeholder', async () => {
    const el = mount({ placeholder: '请选择地区' })
    await Promise.resolve()
    expect(trigger(el).getAttribute('role')).toBe('combobox')
    expect(trigger(el).textContent).toContain('请选择地区')
  })

  it('value 为路径数组时显示各级 label 拼接', () => {
    const el = mount({ value: '["zj","hz"]' })
    expect(trigger(el).textContent).toContain('浙江 / 杭州')
  })

  it('点击展开显示第一级面板', () => {
    const el = mount()
    trigger(el).click()
    const ps = panels(el)
    expect(ps.length).toBeGreaterThanOrEqual(1)
    expect(ps[0]!.querySelectorAll('[role="option"]').length).toBe(2)
  })

  it('逐级选择到叶子，value 更新为完整路径并派发 oas-change', () => {
    const el = mount()
    trigger(el).click()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(rows(el, 0)[0] as HTMLElement).click()
    expect(panels(el).length).toBe(2)
    ;(rows(el, 1)[0] as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['zj', 'hz'])
    expect(detail).toEqual({ value: ['zj', 'hz'] })
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('changeOnSelect：选中非叶子也立即派发并关闭', () => {
    const el = mount({ 'change-on-select': '' })
    trigger(el).click()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(rows(el, 0)[0] as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['zj'])
    expect(detail).toEqual({ value: ['zj'] })
  })

  it('disabled 不可交互', () => {
    const el = mount({ disabled: '' })
    expect(trigger(el).disabled).toBe(true)
  })

  it('options property setter 反射 attribute（宿主 property 通道）', () => {
    const el = mount({ options: '[]' })
    el.options = [{ label: 'A', value: 'a', children: [{ label: 'A1', value: 'a1' }] }]
    expect(JSON.parse(el.getAttribute('options') ?? '[]')).toHaveLength(1)
    trigger(el).click()
    expect(rows(el, 0).length).toBe(1)
  })
})

describe('OASCascader 显示格式（show-all-levels / separator）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('show-all-levels="false" 仅显示末级 label', () => {
    const el = mount({ value: '["zj","hz"]', 'show-all-levels': 'false' })
    expect(trigger(el).textContent).toContain('杭州')
    expect(trigger(el).textContent).not.toContain('浙江')
  })

  it('separator 自定义分隔符', () => {
    const el = mount({ value: '["zj","hz"]', separator: ' - ' })
    expect(trigger(el).textContent).toContain('浙江 - 杭州')
  })

  it('缺省 show-all-levels 保持完整路径（默认 true，不破坏存量用法）', () => {
    const el = mount({ value: '["zj","hz"]' })
    expect(trigger(el).textContent).toContain('浙江 / 杭州')
  })
})

describe('OASCascader multiple 多选', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('多选面板行渲染 checkbox', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    expect(rows(el, 0)[0]!.querySelectorAll('.check').length).toBe(1)
  })

  it('勾选叶子提交路径数组且不关闭面板', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(rows(el, 0)[0] as HTMLElement).click() // 下钻浙江
    ;(rows(el, 1)[0]!.querySelector('.check') as HTMLElement).click() // 勾选杭州
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj', 'hz']])
    expect(detail).toEqual({ value: [['zj', 'hz']] })
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
  })

  it('级联勾选父级：默认 value-mode=all 提交父级与全部子级路径', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    ;(rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click() // 勾选浙江
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj'], ['zj', 'hz'], ['zj', 'nb']])
  })

  it('勾选部分子级：父级行呈现半选态', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    ;(rows(el, 0)[0] as HTMLElement).click()
    ;(rows(el, 1)[0]!.querySelector('.check') as HTMLElement).click() // 仅杭州
    const zjCheck = el.shadowRoot!.querySelectorAll<HTMLElement>('.panel')[0]!.querySelector('[role="option"] .check')!
    expect(zjCheck.classList.contains('half')).toBe(true)
  })

  it('多选标签（chips）渲染路径文本，可单独移除', () => {
    const el = mount({ multiple: '', value: '[["zj","hz"],["js","nj"]]' })
    const chips = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.chip')]
    expect(chips.length).toBe(2)
    expect(chips[0]!.textContent).toContain('浙江 / 杭州')
    ;(chips[0]!.querySelector('.remove') as HTMLElement).click()
    // 移除后重派生值：江苏子级全选按级联收敛补父级（与 tree-select 移除语义一致）
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['js'], ['js', 'nj']])
  })

  it('预设多值字面显示（chips 与 value 严格一致，不做归一改写）', () => {
    const el = mount({ multiple: '', 'value-mode': 'parentFirst', value: '[["zj"],["zj","hz"]]' })
    expect(el.shadowRoot!.querySelectorAll('.chip').length).toBe(2)
  })
})

describe('OASCascader check-strictly 父子解绑', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('勾选父级只提交父级路径，子级不联动', () => {
    const el = mount({ multiple: '', 'check-strictly': '' })
    trigger(el).click()
    ;(rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click() // 勾选浙江
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj']])
    // 下钻后勾选杭州：值与父级并存、互不影响
    ;(rows(el, 0)[0] as HTMLElement).click()
    ;(rows(el, 1)[0]!.querySelector('.check') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj'], ['zj', 'hz']])
  })

  it('strict 模式忽略 value-mode（勾什么是什么）', () => {
    const el = mount({ multiple: '', 'check-strictly': '', 'value-mode': 'onlyLeaf' })
    trigger(el).click()
    ;(rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj']])
  })
})

describe('OASCascader value-mode 值策略', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('parentFirst：勾选父级只提交父级', () => {
    const el = mount({ multiple: '', 'value-mode': 'parentFirst' })
    trigger(el).click()
    ;(rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj']])
  })

  it('onlyLeaf：勾选父级提交全部叶子路径', () => {
    const el = mount({ multiple: '', 'value-mode': 'onlyLeaf' })
    trigger(el).click()
    ;(rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([
      ['zj', 'hz'],
      ['zj', 'nb'],
    ])
  })

  it('非法值回落 all', () => {
    const el = mount({ multiple: '', 'value-mode': 'bogus' })
    trigger(el).click()
    ;(rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj'], ['zj', 'hz'], ['zj', 'nb']])
  })
})

describe('OASCascader filterable 搜索', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('filterable 展开显示搜索框', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const input = searchInput(el)
    expect(input.hidden).toBe(false)
    expect(input.getAttribute('aria-label')).toBe('搜索选项')
  })

  it('输入后展示扁平路径结果', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const input = searchInput(el)
    input.value = '杭'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const results = el.shadowRoot!.querySelectorAll('.search-results [role="option"]')
    expect(results.length).toBe(1)
    expect(results[0]!.textContent).toContain('浙江 / 杭州')
  })

  it('输入派发 oas-search 事件', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    let detail: unknown
    el.addEventListener('oas-search', (e: Event) => (detail = (e as CustomEvent).detail))
    const input = searchInput(el)
    input.value = '南'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(detail).toEqual({ value: '南' })
  })

  it('点击搜索结果提交完整路径并关闭（单选）', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const input = searchInput(el)
    input.value = '南京'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(el.shadowRoot!.querySelector('.search-results [role="option"]') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['js', 'nj'])
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('搜索无匹配显示 noMatch 空态', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const input = searchInput(el)
    input.value = '不存在'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const status = el.shadowRoot!.querySelector('.empty')
    expect(status!.textContent).toContain('无匹配选项')
  })

  it('el.filter 自定义匹配函数（仅匹配第二级）', () => {
    const el = mount({ filterable: '' })
    el.filter = (q, path) => path.length === 2 && path[1]!.label.includes(q)
    trigger(el).click()
    const input = searchInput(el)
    input.value = '杭州'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const results = el.shadowRoot!.querySelectorAll('.search-results [role="option"]')
    expect(results.length).toBe(1)
    expect(results[0]!.textContent).toContain('浙江 / 杭州')
  })

  it('多选搜索结果点击勾选路径，面板保持展开', () => {
    const el = mount({ multiple: '', filterable: '' })
    trigger(el).click()
    const input = searchInput(el)
    input.value = '南京'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;(el.shadowRoot!.querySelector('.search-results [role="option"]') as HTMLElement).click()
    // 对齐 tree-select 级联收敛约定：子级全选时父级自动进值（all 策略）
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['js'], ['js', 'nj']])
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
  })
})

describe('OASCascader lazy 动态加载', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('展开未加载节点触发 el.load，先 loading 后渲染子级', async () => {
    const el = mount({ options: JSON.stringify([{ label: '部门A', value: 'a' }]) })
    const spy = vi.fn(() =>
      Promise.resolve([
        { label: '组1', value: 'g1', isLeaf: true },
        { label: '组2', value: 'g2', isLeaf: true },
      ]),
    )
    el.load = spy
    trigger(el).click()
    ;(rows(el, 0)[0] as HTMLElement).click()
    expect(spy).toHaveBeenCalledWith({
      option: expect.objectContaining({ value: 'a' }),
      path: ['a'],
      depth: 1,
    })
    expect(el.shadowRoot!.textContent).toContain('加载中')
    await tick()
    expect(rows(el, 1).length).toBe(2)
    // isLeaf 子级点击直接提交
    ;(rows(el, 1)[0] as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['a', 'g1'])
  })

  it('isLeaf=true 节点不触发 load，点击即提交', () => {
    const el = mount({
      options: JSON.stringify([{ label: '叶子', value: 'leaf', isLeaf: true }]),
    })
    const spy = vi.fn(() => Promise.resolve([]))
    el.load = spy
    trigger(el).click()
    const row = rows(el, 0)[0]!
    expect(row.querySelector('.arrow')).toBeNull()
    row.click()
    expect(spy).not.toHaveBeenCalled()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['leaf'])
  })

  it('根级懒加载：options 为空时打开面板加载第一级', async () => {
    const el = mount({ options: '[]' })
    el.load = ({ depth }) =>
      depth === 0
        ? Promise.resolve([{ label: '根1', value: 'r1' }])
        : Promise.resolve([{ label: '子', value: 'c1', isLeaf: true }])
    trigger(el).click()
    expect(el.shadowRoot!.textContent).toContain('加载中')
    await tick()
    expect(rows(el, 0).length).toBe(1)
    ;(rows(el, 0)[0] as HTMLElement).click()
    await tick()
    expect(rows(el, 1).length).toBe(1)
  })

  it('load 返回空数组后节点退化为叶子', async () => {
    const el = mount({ options: JSON.stringify([{ label: '空 children', value: 'x' }]) })
    el.load = () => Promise.resolve([])
    trigger(el).click()
    ;(rows(el, 0)[0] as HTMLElement).click()
    await tick()
    const row = rows(el, 0)[0]!
    expect(row.querySelector('.arrow')).toBeNull()
    row.click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['x'])
  })

  it('升级前赋的 load expando 在连接后被 property 通道回收', async () => {
    const el = new OASCascader()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', '[]')
    ;(el as unknown as Record<string, unknown>).load = () =>
      Promise.resolve([{ label: '根', value: 'r', isLeaf: true }])
    document.body.appendChild(el)
    expect(Object.prototype.hasOwnProperty.call(el, 'load')).toBe(false)
    trigger(el).click()
    await tick()
    expect(rows(el, 0).length).toBe(1)
  })
})

describe('OASCascader clearable', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('单选清空：派发 oas-clear 与 oas-change 空值', () => {
    const el = mount({ clearable: '', value: '["zj","hz"]' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!
    expect(clearBtn.hidden).toBe(false)
    let clearDetail: unknown
    let changeDetail: unknown
    el.addEventListener('oas-clear', (e: Event) => (clearDetail = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changeDetail = (e as CustomEvent).detail))
    clearBtn.click()
    expect(clearDetail).toEqual({ value: ['zj', 'hz'] })
    expect(changeDetail).toEqual({ value: [] })
    expect(el.getAttribute('value')).toBeNull()
    expect(clearBtn.hidden).toBe(true)
  })

  it('多选清空：value 归空数组', () => {
    const el = mount({ clearable: '', multiple: '', value: '[["zj","hz"]]' })
    ;(el.shadowRoot!.querySelector('[part="clear"]') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([])
  })

  it('无值时不显示清空按钮', () => {
    const el = mount({ clearable: '' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!.hidden).toBe(true)
  })
})

describe('OASCascader expand-trigger hover', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('悬停父级延时展开子级列', () => {
    const el = mount({ 'expand-trigger': 'hover' })
    trigger(el).click()
    expect(panels(el).length).toBe(1)
    rows(el, 0)[0]!.dispatchEvent(new MouseEvent('mouseenter'))
    vi.advanceTimersByTime(200)
    expect(panels(el).length).toBe(2)
  })
})

describe('OASCascader size / status', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('size 镜像 data-size，非法值回落 medium', () => {
    const el = mount({ size: 'small' })
    expect(el.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'large')
    expect(el.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'huge')
    expect(el.getAttribute('data-size')).toBe('medium')
  })

  it('status=error 镜像 data-status 且 trigger 标 aria-invalid', () => {
    const el = mount({ status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    expect(trigger(el).getAttribute('aria-invalid')).toBe('true')
    el.removeAttribute('status')
    expect(el.hasAttribute('data-status')).toBe(false)
    expect(trigger(el).getAttribute('aria-invalid')).toBeNull()
  })

  it('status warning/success 镜像且不标 aria-invalid', () => {
    const warn = mount({ status: 'warning' })
    expect(warn.getAttribute('data-status')).toBe('warning')
    expect(trigger(warn).getAttribute('aria-invalid')).toBeNull()
    const ok = mount({ status: 'success' })
    expect(ok.getAttribute('data-status')).toBe('success')
  })

  it('size/status 样式档位规则存在（token 驱动）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain("[data-size='small']")
    expect(css).toContain("[data-size='large']")
    expect(css).toContain("[data-status='error']")
    expect(css).toContain("[data-status='warning']")
    expect(css).toContain("[data-status='success']")
  })
})

describe('OASCascader 受控 open', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('受控 open：宿主设置属性展开面板但不回派 oas-open-change；内部关闭仍派发', () => {
    const el = mount()
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    el.setAttribute('open', '')
    expect(dropdown(el).classList.contains('open')).toBe(true)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    expect(panels(el).length).toBe(1)
    expect(events, '宿主写 open 不得回派').toEqual([])
    // 内部交互（点击触发器关闭）照常派发
    trigger(el).click()
    expect(events).toEqual([false])
  })

  it('点击触发器关闭：移除 open 属性并派发事件', () => {
    const el = mount()
    el.setAttribute('open', '')
    let detail: unknown
    el.addEventListener('oas-open-change', (e: Event) => (detail = (e as CustomEvent).detail))
    trigger(el).click()
    expect(el.hasAttribute('open')).toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(detail).toEqual({ open: false })
  })

  it('Esc 关闭并还焦 trigger', () => {
    const el = mount()
    trigger(el).click()
    dropdown(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.hasAttribute('open')).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(trigger(el))
  })

  // 关闭态守卫：trigger 上的 Esc 不消费（防吞 Esc：让底层 modal/drawer 正常收到）。
  it('关闭态 trigger Esc 不消费不派发（Esc 传给底层浮层）', () => {
    const el = mount()
    const changes: unknown[] = []
    el.addEventListener('oas-open-change', (e) => changes.push((e as CustomEvent).detail))
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
    trigger(el).dispatchEvent(e)
    expect(e.defaultPrevented, '关闭态不 preventDefault').toBe(false)
    expect(changes, '关闭态不派发 open-change').toEqual([])
  })

  // 开态真实收起即消费：preventDefault + stopPropagation（文档级监听不再收到）。
  it('开态 trigger Esc 收起并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount()
    trigger(el).click()
    expect(el.hasAttribute('open'), '前置：展开').toBe(true)

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      trigger(el).dispatchEvent(e)
      expect(el.hasAttribute('open'), 'Esc 收起').toBe(false)
      expect(e.defaultPrevented, '真实收起时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  // IME 组合态：Esc 用于取消组词，不消费不清 query（面板保持打开）。
  it('搜索框 isComposing 的 Esc 不消费不清 query，组合结束后 Esc 照常清 query', () => {
    const el = mount({ searchable: '' })
    trigger(el).click()
    searchInput(el).focus()
    searchInput(el).value = '杭'
    searchInput(el).dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.hasAttribute('open'), '前置：展开且有 query').toBe(true)

    const ime = new KeyboardEvent('keydown', {
      key: 'Escape',
      isComposing: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    })
    searchInput(el).dispatchEvent(ime)
    expect(el.hasAttribute('open'), '面板保持打开').toBe(true)
    expect(ime.defaultPrevented, '组合态不消费').toBe(false)
    expect(searchInput(el).value, '组合态不清 query').toBe('杭')

    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
    searchInput(el).dispatchEvent(e)
    expect(e.defaultPrevented, '非组合态消费').toBe(true)
    expect(searchInput(el).value, '非组合态 Esc 清 query（面板保持打开）').toBe('')
    expect(el.hasAttribute('open'), '首次 Esc 只清 query 不收面板').toBe(true)
  })

  it('点击外部关闭', () => {
    const el = mount()
    trigger(el).click()
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })
})

describe('OASCascader max-tag-count 折叠', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('超出部分折叠为 +N，title 列出隐藏项', () => {
    const el = mount({
      multiple: '',
      'max-tag-count': '2',
      value: JSON.stringify([
        ['zj', 'hz'],
        ['zj', 'nb'],
        ['js', 'nj'],
      ]),
    })
    const chips = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.chip:not(.chip-plus)')]
    expect(chips.length).toBe(2)
    const plus = el.shadowRoot!.querySelector<HTMLElement>('.chip-plus')!
    expect(plus.textContent).toBe('+1')
    expect(plus.getAttribute('title')).toContain('南京')
  })

  it('未设置 max-tag-count 时不折叠', () => {
    const el = mount({
      multiple: '',
      value: JSON.stringify([
        ['zj', 'hz'],
        ['zj', 'nb'],
        ['js', 'nj'],
      ]),
    })
    expect(el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)').length).toBe(3)
    expect(el.shadowRoot!.querySelector('.chip-plus')).toBeNull()
  })

  it('负值钳制：max-tag-count="-1" 视为未设置（不折叠，与 combobox 同口径）', () => {
    const el = mount({
      multiple: '',
      'max-tag-count': '-1',
      value: JSON.stringify([
        ['zj', 'hz'],
        ['zj', 'nb'],
        ['js', 'nj'],
      ]),
    })
    expect(el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)').length).toBe(3)
    expect(el.shadowRoot!.querySelector('.chip-plus')).toBeNull()
  })
})

describe('OASCascader 空态', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('options 为空显示暂无数据', () => {
    const el = mount({ options: '[]' })
    trigger(el).click()
    const status = el.shadowRoot!.querySelector('.empty')
    expect(status!.textContent).toContain('暂无数据')
  })
})

describe('OASCascader 浮层迁移（fixed + computePosition）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('dropdown 使用 fixed 定位样式', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('position: fixed')
    expect(css).not.toContain('top: calc(100% + 4px)')
  })

  it('展开后写入 fixed 坐标（positionDropdown 执行）', () => {
    const el = mount()
    trigger(el).click()
    const dd = dropdown(el)
    expect(dd.style.top.endsWith('px')).toBe(true)
    expect(dd.style.left.endsWith('px')).toBe(true)
  })
})

describe('OASCascader 键盘', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function key(el: OASCascader, k: string): void {
    dropdown(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
  }

  it('→ 下钻、← 回退收列、首列 ← 关闭', () => {
    const el = mount()
    trigger(el).click()
    key(el, 'ArrowRight')
    expect(panels(el).length).toBe(2)
    key(el, 'ArrowLeft')
    expect(panels(el).length).toBe(1)
    key(el, 'ArrowLeft')
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('Enter 叶子提交完整路径', () => {
    const el = mount()
    trigger(el).click()
    key(el, 'ArrowRight')
    key(el, 'Enter')
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['zj', 'hz'])
  })

  it('多选 Enter 勾选当前行（级联父级）', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    key(el, 'Enter')
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['zj'], ['zj', 'hz'], ['zj', 'nb']])
    expect(el.hasAttribute('open')).toBe(true)
  })

  it('↑/↓ 在列内移动高亮（跳过禁用项）', () => {
    const el = mount({
      options: JSON.stringify([
        { label: 'A', value: 'a', children: [{ label: 'A1', value: 'a1' }] },
        { label: 'B', value: 'b', disabled: true },
      ]),
    })
    trigger(el).click()
    key(el, 'ArrowDown')
    const active = el.shadowRoot!.querySelector('.option.active')!
    expect(active.getAttribute('data-index')).toBe('0') // B 禁用被跳过，回到 A
  })
})

describe('OASCascader 打开态 Tab 契约', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('展开态面板容器上 Tab：先收面板并还焦 trigger，不拦截 Tab（原生顺序导航放行）', () => {
    const el = mount()
    trigger(el).click()
    expect(el.hasAttribute('open'), '点击展开面板').toBe(true)
    const dd = dropdown(el)
    dd.focus()
    expect(el.shadowRoot!.activeElement, '展开后焦点在面板容器（tabindex=-1）').toBe(dd)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    dd.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(el.hasAttribute('open'), '面板先于焦点迁移收起（目标计算时面板区已不可见）').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(
      el.shadowRoot!.activeElement,
      '焦点还到 trigger（不还焦则以 display:none 内节点为起点算目标会落 body）',
    ).toBe(trigger(el))
  })

  it('关闭态 trigger 上 Tab：无面板可收，幂等放行不派发 open-change', () => {
    const el = mount()
    let opened = 0
    el.addEventListener('oas-open-change', () => opened++)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(el.hasAttribute('open')).toBe(false)
    expect(opened, '关闭态 Tab 不产生开合事件').toBe(0)
  })

  it('展开态 trigger 上 Tab：同样先收面板再放行（清空钮/chip 早退豁免不适用于 Tab）', () => {
    const el = mount({ multiple: '', value: JSON.stringify([['zj']]) })
    trigger(el).click()
    expect(el.hasAttribute('open')).toBe(true)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(el.hasAttribute('open'), 'trigger 上 Tab 先收面板').toBe(false)
  })

  // Safari/WebKit 键盘可达兜底：点击 trigger 不移动焦点（macOS 平台惯例），面板打开
  // 后焦点仍在 body——trigger/面板 keydown 通道全部收不到，Tab 后面板悬空不收。
  // document 级 keydown capture 补听：target 在组件外的 Tab → 收面板、放行原生导航。
  it('Safari 兜底：面板开着且焦点在 body → document 层 Tab 收面板（不拦截导航）', () => {
    const el = mount()
    trigger(el).click()
    expect(el.hasAttribute('open'), '点击展开面板').toBe(true)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '不 preventDefault，原生顺序导航照常').toBe(false)
    expect(el.hasAttribute('open'), '面板收起，不悬空').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('Safari 兜底：面板已关 → document 层监听已摘除，body Tab 不再触发 oas-open-change', () => {
    const el = mount()
    trigger(el).click()
    expect(el.hasAttribute('open')).toBe(true)
    // 既有通道收面板（监听应随面板关闭被摘除）
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(el.hasAttribute('open')).toBe(false)
    let openEvents = 0
    el.addEventListener('oas-open-change', () => openEvents++)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(openEvents, '面板已关，body Tab 不产生开合事件').toBe(0)
  })

  it('filterable 搜索框上 Tab：收面板还焦 trigger 且不拦截；IME 组合期交还输入法', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const search = searchInput(el)
    expect(el.shadowRoot!.activeElement, '展开后焦点在搜索框').toBe(search)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    search.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截').toBe(false)
    expect(el.hasAttribute('open'), '搜索框随面板 display:none 隐藏，Tab 前先收面板').toBe(false)
    expect(el.shadowRoot!.activeElement, '焦点还到 trigger').toBe(trigger(el))
    // IME 组合期：Tab 交还输入法（不收面板、不移焦点）
    trigger(el).click()
    expect(el.hasAttribute('open')).toBe(true)
    const composing = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })
    searchInput(el).dispatchEvent(composing)
    expect(el.hasAttribute('open'), 'IME 组合期不收面板').toBe(true)
    expect(el.shadowRoot!.activeElement, 'IME 组合期不移焦点').toBe(searchInput(el))
  })
})

describe('OASCascader focus 委托', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('host.focus() 委托到 shadow 内 trigger', () => {
    const el = new OASCascader()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    document.body.appendChild(el)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('button[part="trigger"]'))
  })
})

describe('OASCascader 触摸目标（coarse pointer 抬升）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('coarse pointer 媒体查询进样式表，option 最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = new OASCascader()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
  })
})

describe('OASCascader 移动端底部抽屉（bottom-sheet 接入）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })

  /** 可控 matchMedia stub：模拟触屏（coarse pointer）或桌面（fine pointer） */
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

  function sheet(el: OASCascader): HTMLElement {
    return el.shadowRoot!.querySelector('oas-bottom-sheet')!
  }

  it('模板恒包 oas-bottom-sheet（SSR/客户端结构一致），PC 默认 passive 透传', () => {
    const el = mount()
    expect(sheet(el).getAttribute('part')).toBe('sheet')
    expect(sheet(el).hasAttribute('passive')).toBe(true)
    expect(sheet(el).contains(dropdown(el))).toBe(true)
    expect(el.hasAttribute('data-mobile-sheet')).toBe(false)
  })

  it('触屏进入移动形态：去 passive + data-mobile-sheet，展开走 sheet，oas-close 同步收起', () => {
    stubPointer(true)
    const el = mount()
    el.setAttribute('placeholder', 'x') // 触发 update → syncMobileMode
    expect(el.hasAttribute('data-mobile-sheet')).toBe(true)
    expect(sheet(el).hasAttribute('passive')).toBe(false)
    trigger(el).click()
    expect(el.hasAttribute('open')).toBe(true)
    expect(sheet(el).hasAttribute('open')).toBe(true)
    // oas-close（下滑/backdrop/Esc 由 bottom-sheet 派发）→ 组件同步收起
    sheet(el).dispatchEvent(new Event('oas-close'))
    expect(el.hasAttribute('open')).toBe(false)
    expect(sheet(el).hasAttribute('open')).toBe(false)
  })

  it('PC 恢复：data-mobile-sheet 移除、passive 恢复', () => {
    stubPointer(true)
    const el = mount()
    el.setAttribute('placeholder', 'x')
    expect(el.hasAttribute('data-mobile-sheet')).toBe(true)
    stubPointer(false)
    el.setAttribute('placeholder', 'y')
    expect(el.hasAttribute('data-mobile-sheet')).toBe(false)
    expect(sheet(el).hasAttribute('passive')).toBe(true)
  })
})

describe('OASCascader loading（加载态，PRD P1-20）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function spinner(el: OASCascader): HTMLElement {
    return el.shadowRoot!.querySelector('[part="spinner"]')!
  }

  function chevron(el: OASCascader): HTMLElement {
    return el.shadowRoot!.querySelector('.chevron')!
  }

  it('loading 进 observedAttributes', () => {
    expect(OASCascader.observedAttributes).toContain('loading')
    expect(OASCascader.observedAttributes).toContain('field-names')
  })

  it('loading：触发器 spinner 显示 + aria-busy，chevron 隐藏（hidden attribute，svg 无 hidden IDL）', () => {
    const el = mount({ loading: '' })
    expect(spinner(el).hidden).toBe(false)
    expect(chevron(el).hasAttribute('hidden')).toBe(true)
    expect(trigger(el).getAttribute('aria-busy')).toBe('true')
  })

  it('loading：面板打开显示加载占位（role=status 复用 loading 文案），不渲染选项行', () => {
    const el = mount({ loading: '' })
    trigger(el).click()
    const status = el.shadowRoot!.querySelector('[role="status"]')!
    expect(status.textContent).toContain('加载中')
    expect(rows(el).length).toBe(0)
  })

  it('loading 移除后恢复常规渲染（spinner 隐藏、aria-busy 移除、面板出选项）', () => {
    const el = mount({ loading: '' })
    trigger(el).click()
    el.removeAttribute('loading')
    expect(spinner(el).hidden).toBe(true)
    expect(chevron(el).hasAttribute('hidden')).toBe(false)
    expect(trigger(el).hasAttribute('aria-busy')).toBe(false)
    expect(rows(el, 0).length).toBe(2)
  })

  it('loading 样式与 spin keyframes 存在（shadow CSS）', () => {
    const css = readShadowStyleText(mount().shadowRoot!)
    expect(css).toContain('.spinner')
    expect(css).toContain('oas-cascader-spin')
  })
})

describe('OASCascader field-names（字段映射，PRD P1-21）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const CUSTOM = JSON.stringify([
    { name: '前端', id: 'fe', subs: [{ name: 'Vue', id: 'vue' }] },
    { name: '禁用项', id: 'dis', off: true },
  ])

  const ALIAS = '{"label":"name","value":"id","children":"subs","disabled":"off"}'

  it('field-names 别名读树（label/value/children/disabled），选择提交映射值，disabled 生效', () => {
    const el = mount({ options: CUSTOM, 'field-names': ALIAS })
    trigger(el).click()
    expect(rows(el).length).toBe(2)
    expect(rows(el)[0]!.textContent).toContain('前端')
    // 别名 disabled 生效
    expect(rows(el)[1]!.getAttribute('aria-disabled')).toBe('true')
    // 下钻子级（children 别名）
    ;(rows(el)[0] as HTMLElement).click()
    expect(panels(el).length).toBe(2)
    expect(rows(el, 1)[0]!.textContent).toContain('Vue')
    // 叶子提交映射 value
    ;(rows(el, 1)[0] as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['fe', 'vue'])
  })

  it('field-names 切换别名后同一 options 按新字段重新解析', () => {
    const el = mount({ options: CUSTOM })
    trigger(el).click()
    // 默认字段下 label 为空（回退 value/id 显示）
    el.setAttribute('field-names', ALIAS)
    expect(rows(el)[0]!.textContent).toContain('前端')
  })

  it('field-names 非法 JSON 回落默认字段', () => {
    const el = mount({ options: OPTIONS, 'field-names': '{oops' })
    trigger(el).click()
    expect(rows(el).length).toBe(2)
    expect(rows(el)[0]!.textContent).toContain('浙江')
  })

  it('懒加载结果同样经字段映射归一（load 返回自定义字段形状）', async () => {
    const el = mount({ options: '[]', 'field-names': ALIAS })
    // 自定义字段形状（类型上伪装为 CascaderOption[]；运行时经 normalizeOptionList 别名映射归一）
    el.load = (() => Promise.resolve([{ name: '子级', id: 'kid', isLeaf: true }])) as unknown as typeof el.load
    trigger(el).click()
    await tick()
    expect(rows(el, 0).length).toBe(1)
    expect(rows(el, 0)[0]!.textContent).toContain('子级')
  })
})

describe('OASCascader oas-focus / oas-blur（PRD P1-22）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('触发器聚焦派发 oas-focus，detail.value 为当前路径', () => {
    const el = mount({ value: '["zj","hz"]' })
    const events: string[] = []
    let detail: unknown
    el.addEventListener('oas-focus', (e: Event) => {
      events.push('focus')
      detail = (e as CustomEvent).detail
    })
    trigger(el).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(events).toEqual(['focus'])
    expect(detail).toEqual({ value: ['zj', 'hz'] })
  })

  it('组件内焦点转移不重复派发；离开组件派发 oas-blur', () => {
    const el = mount({ filterable: '' })
    const events: string[] = []
    el.addEventListener('oas-focus', () => events.push('focus'))
    el.addEventListener('oas-blur', () => events.push('blur'))
    trigger(el).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    // 组件内转移到搜索框（仍在 wrapper 内）：不重复派发 focus、不派发 blur
    trigger(el).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: searchInput(el) }))
    searchInput(el).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(events).toEqual(['focus'])
    // 离开组件（relatedTarget 为 null）
    searchInput(el).dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(events).toEqual(['focus', 'blur'])
  })

  it('detail.value：单选路径数组 / 多选路径二维数组', () => {
    const multi = mount({ multiple: '', value: '[["zj","hz"]]' })
    let detail: unknown
    multi.addEventListener('oas-focus', (e: Event) => (detail = (e as CustomEvent).detail))
    trigger(multi).dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(detail).toEqual({ value: [['zj', 'hz']] })
  })
})

// ---- 能力缺口 P2：cascader label / placement / suffix-icon / option 插槽 ----

describe('OASCascader 长尾组（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function appendSlot(el: OASCascader, slot: string, html: string): void {
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', slot)
    tpl.innerHTML = html
    el.appendChild(tpl)
  }

  function chevron(el: OASCascader): Element {
    return el.shadowRoot!.querySelector('.chevron')!
  }

  function suffixIconBox(el: OASCascader): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.suffix-icon')!
  }

  /** 模拟 trigger 几何（面板 0 尺寸），返回面板定位结果 */
  function openAndMeasure(el: OASCascader): { top: number; left: number } {
    const trig = trigger(el)
    vi.spyOn(trig, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 50,
      width: 200,
      height: 32,
      bottom: 132,
      right: 250,
      x: 50,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect)
    el.setAttribute('open', '')
    return { top: Number.parseFloat(dropdown(el).style.top), left: Number.parseFloat(dropdown(el).style.left) }
  }

  it('placement 进入 observedAttributes；label 进入 observedAttributes', () => {
    const attrs = OASCascader.observedAttributes
    expect(attrs).toContain('placement')
    expect(attrs).toContain('label')
  })

  it('placement 支持 12 向（各向定位结果不同且符合几何）', () => {
    // 锚点 rect：top 100 / left 50 / 200×32（bottom 132 / right 250），面板 0 尺寸，gap 8
    const bottom = openAndMeasure(mount({ placement: 'bottom' }))
    expect(bottom).toEqual({ top: 140, left: 150 }) // bottom：top=132+8，水平居中
    const leftStart = openAndMeasure(mount({ placement: 'left-start' }))
    expect(leftStart).toEqual({ top: 100, left: 42 }) // 面板右缘贴锚点左缘-gap，顶对齐
    const rightEnd = openAndMeasure(mount({ placement: 'right-end' }))
    expect(rightEnd).toEqual({ top: 132, left: 258 }) // 锚点右缘+gap，底对齐
    const topEnd = openAndMeasure(mount({ placement: 'top-end' }))
    expect(topEnd).toEqual({ top: 92, left: 250 }) // 锚点上方-gap，右缘对齐
  })

  it('placement 非法值回落 bottom，不抛错', () => {
    const pos = openAndMeasure(mount({ placement: 'up-left' }))
    expect(pos).toEqual({ top: 140, left: 150 })
  })

  it('label：触发器 aria-label 取 label 属性（优先于占位/值文本），移除后回落', () => {
    const el = mount({ label: '所属地区', placeholder: '请选择地区', value: '["zj","hz"]' })
    expect(trigger(el).getAttribute('aria-label')).toBe('所属地区')
    el.removeAttribute('label')
    expect(trigger(el).getAttribute('aria-label')).toBe('浙江 / 杭州')
    const bare = mount({ placeholder: '请选择地区' })
    expect(trigger(bare).getAttribute('aria-label')).toBe('请选择地区')
  })

  it('template[slot="suffix-icon"] 替换默认 chevron，loading 时让位 spinner', () => {
    const el = new OASCascader()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    appendSlot(el, 'suffix-icon', '<i class="my-ic">▣</i>')
    document.body.appendChild(el)
    const box = suffixIconBox(el)
    expect(box.hidden).toBe(false)
    expect(box.querySelectorAll('.my-ic').length).toBe(1)
    expect(chevron(el).hasAttribute('hidden')).toBe(true)
    // loading：spinner 显示，自定义图标与 chevron 一并让位
    el.setAttribute('loading', '')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.spinner')!.hidden).toBe(false)
    expect(suffixIconBox(el).hidden).toBe(true)
    expect(chevron(el).hasAttribute('hidden')).toBe(true)
    el.removeAttribute('loading')
    expect(suffixIconBox(el).hidden).toBe(false)
  })

  it('回归：loading 隐藏 chevron 走 hidden attribute（SVGElement 无 hidden IDL，属性赋值是假隐藏）', () => {
    const el = mount({ loading: '' })
    expect(chevron(el).hasAttribute('hidden')).toBe(true)
    el.removeAttribute('loading')
    expect(chevron(el).hasAttribute('hidden')).toBe(false)
  })

  it('template[slot="option"] 克隆到选项行与搜索结果行，data-option-label 绑定文本', () => {
    const el = new OASCascader()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    el.setAttribute('filterable', '')
    appendSlot(el, 'option', '<span class="opt-ic">📍</span><span data-option-label></span>')
    document.body.appendChild(el)
    el.setAttribute('open', '')
    const first = rows(el)[0]!
    expect(first.querySelectorAll('.opt-ic').length).toBe(1)
    expect(first.querySelector('[data-option-label]')!.textContent).toBe('浙江')
    // 搜索结果行同样走模板
    searchInput(el).value = '杭'
    searchInput(el).dispatchEvent(new Event('input', { bubbles: true }))
    const result = el.shadowRoot!.querySelector('.search-results [role="option"]')!
    expect(result.querySelectorAll('.opt-ic').length).toBe(1)
    expect(result.querySelector('[data-option-label]')!.textContent).toBe('浙江 / 杭州')
  })

  it('无 option 模板时回落纯文本渲染', () => {
    const el = mount()
    el.setAttribute('open', '')
    expect(rows(el)[0]!.querySelector('.label')!.textContent).toBe('浙江')
    expect(rows(el)[0]!.querySelector('[data-option-label]')).toBeNull()
  })
})

// ===== 能力缺口 ：virtual 面板列虚拟滚动（对齐 select 既有虚拟滚动契约） =====

describe('OASCascader 虚拟滚动（virtual）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 长列数据：n 个根节点，各带一个叶子子级 */
  function wideOptions(n: number): string {
    return JSON.stringify(
      Array.from({ length: n }, (_, i) => ({
        label: `项目 ${i}`,
        value: `v${i}`,
        children: [{ label: `${i}-子`, value: `c${i}` }],
      })),
    )
  }

  function vlists(el: OASCascader): HTMLElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('oas-virtual-list')]
  }

  function vlistOf(el: OASCascader, panelIdx = 0): HTMLElement {
    return panels(el)[panelIdx]!.querySelector('oas-virtual-list')!
  }

  function virtualRows(el: OASCascader, panelIdx = 0): HTMLElement[] {
    return [...vlistOf(el, panelIdx).shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')]
  }

  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  it('virtual 进 observedAttributes', () => {
    expect(OASCascader.observedAttributes).toContain('virtual')
    expect(OASCascader.observedAttributes).toContain('item-height')
  })

  it('virtual：长列仅渲染可见窗口 + buffer，不渲染全量；短列（低于阈值）保持普通渲染', () => {
    const el = mount({ virtual: '', options: wideOptions(100) })
    el.setAttribute('open', '')
    // 第一列 100 项 → 虚拟窗口 11 行（240/36≈7 + buffer 4，对齐 select）
    expect(vlists(el).length).toBe(1)
    expect(virtualRows(el).length).toBe(11)
    expect(virtualRows(el)[0]!.getAttribute('data-index')).toBe('0')
    // 视口在溢出时可 Tab 聚焦（滚动区键盘可达，axe scrollable-region-focusable 契约；
    // 高亮行的滚动跟随仍由 dropdown 键盘流写 scrollTop，两者不冲突）
    expect(vlistOf(el).shadowRoot!.querySelector('.viewport')!.hasAttribute('tabindex')).toBe(true)
    // 非 virtual：同数据全量渲染
    const el2 = mount({ options: wideOptions(100) })
    el2.setAttribute('open', '')
    expect(el2.shadowRoot!.querySelectorAll('oas-virtual-list').length).toBe(0)
    expect(rows(el2, 0).length).toBe(100)
  })

  it('virtual：1000 项滚动后窗口平移，padding 撑起滚动高度，面板高度恒定', async () => {
    const el = mount({ virtual: '', options: wideOptions(1000) })
    el.setAttribute('open', '')
    const vl = vlistOf(el)
    // 面板高度恒定：vlist 视口高度固定 240（默认下拉高度），不随内容撑高
    expect(vl.getAttribute('height')).toBe('240')
    expect(vl.shadowRoot!.querySelector<HTMLElement>('.viewport')!.style.height).toBe('240px')
    // 内层撑起全量滚动高度（1000 × 36）
    expect(vl.shadowRoot!.querySelector<HTMLElement>('.inner')!.style.height).toBe('36000px')
    // 虚拟列不叠加面板滚动（overflow 交回 vlist）
    const panel = panels(el)[0]!
    expect(panel.style.maxHeight).toBe('none')
    expect(panel.style.overflow).toBe('visible')
    // 滚动后窗口平移
    const vp = vl.shadowRoot!.querySelector<HTMLElement>('.viewport')!
    vp.scrollTop = 3600
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const window0 = virtualRows(el)
    expect(window0.length).toBe(15) // 96..110
    expect(window0[0]!.getAttribute('data-index')).toBe('96')
    const pads = vl.shadowRoot!.querySelectorAll('.padding')
    expect((pads[0] as HTMLElement).style.height).toBe('3456px') // 96 * 36
  })

  it('virtual：键盘导航不越界，窗口跟随高亮行', async () => {
    const el = mount({ virtual: '', options: wideOptions(100) })
    el.setAttribute('open', '')
    const dd = dropdown(el)
    for (let k = 0; k < 25; k++) {
      dd.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    }
    // happy-dom 不自动触发 scroll：手动派发后窗口重算，高亮项应在窗口内
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(vp.scrollTop).toBe(696)
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const activeRow = virtualRows(el).find((r) => r.classList.contains('active'))
    expect(activeRow?.getAttribute('data-index')).toBe('25')
  })

  it('virtual：逐级选中深层选项回显正确（value 路径 + oas-change + 触发器文本）', async () => {
    const el = mount({ virtual: '', options: wideOptions(1000) })
    el.setAttribute('open', '')
    // 滚动第一列到末尾窗口（scrollTop 夹取到 1000*36-240=35760）
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    vp.scrollTop = 35760
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const row999 = virtualRows(el).find((r) => r.getAttribute('data-index') === '999')!
    expect(row999).toBeDefined()
    row999.click()
    // 下钻后第二列只有 1 项 → 低于阈值保持普通渲染
    expect(panels(el).length).toBe(2)
    expect(panels(el)[1]!.querySelector('oas-virtual-list')).toBeNull()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(rows(el, 1)[0] as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['v999', 'c999'])
    expect(detail).toEqual({ value: ['v999', 'c999'] })
    expect(trigger(el).textContent).toContain('项目 999 / 999-子')
  })

  it('virtual：多选勾选窗口内选项，级联 value 路径正确', () => {
    const el = mount({ virtual: '', multiple: '', options: wideOptions(100) })
    el.setAttribute('open', '')
    const row5 = virtualRows(el).find((r) => r.getAttribute('data-index') === '5')!
    // 多选勾选走行前复选框（点行本身是下钻语义：v5 带子级可展开）
    ;(row5.querySelector('.check') as HTMLElement).click()
    // 级联勾选：父级 + 全部子级进值（value-mode=all 默认）
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['v5'], ['v5', 'c5']])
    // 面板保持展开，行 aria-selected 同步
    expect(el.hasAttribute('open')).toBe(true)
    const reloaded = virtualRows(el).find((r) => r.getAttribute('data-index') === '5')
    expect(reloaded?.getAttribute('aria-selected')).toBe('true')
  })

  it('virtual：搜索结果与加载占位回退普通渲染（vlist 不参与）', () => {
    const el = mount({ virtual: '', filterable: '', options: wideOptions(1000) })
    el.setAttribute('open', '')
    searchInput(el).value = '项目 9'
    searchInput(el).dispatchEvent(new Event('input', { bubbles: true }))
    // 搜索模式渲染扁平路径结果列表，不虚拟化
    expect(el.shadowRoot!.querySelectorAll('.search-results').length).toBe(1)
    expect(
      el.shadowRoot!.querySelectorAll('.search-results [role="option"]').length,
      '项目 9/90-99/900-999 命中（含父级路径行）',
    ).toBe(222)
    // loading 态：面板只显示加载占位
    document.body.innerHTML = ''
    const loading = mount({ virtual: '', loading: '', options: wideOptions(100) })
    loading.setAttribute('open', '')
    expect(loading.shadowRoot!.querySelectorAll('[role="status"]').length).toBe(1)
    expect(loading.shadowRoot!.querySelectorAll('oas-virtual-list').length).toBe(0)
  })

  it('CSS 变量开口：.panel max-height 走 --oas-cascader-dropdown-height（默认 240px）', () => {
    const el = mount()
    const css = readShadowStyleText(el.shadowRoot!)
    // 收集所有 .panel 规则（含 :host([data-mobile-sheet]) 前缀的），基础列规则应含 max-height 变量
    const rules = [...css.matchAll(/\.panel\s*\{[^}]*\}/g)].map((m) => m[0])
    expect(rules.some((r) => r.includes('max-height: var(--oas-cascader-dropdown-height, 240px)'))).toBe(true)
    expect(css).toContain('--oas-cascader-dropdown-height: 240px')
  })

  it('虚拟列高度跟随 CSS 变量（宿主覆盖生效）', () => {
    const el = mount({ virtual: '', options: wideOptions(100) })
    el.style.setProperty('--oas-cascader-dropdown-height', '300px')
    el.setAttribute('open', '')
    expect(vlistOf(el).getAttribute('height')).toBe('300')
  })
})

describe('OASCascader value property（get/set）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 单选读路径数组', () => {
    const el = mount({ value: JSON.stringify(['zj', 'hz']) })
    expect(el.value).toEqual(['zj', 'hz'])
  })

  it('get value 多选读路径集合', () => {
    const el = mount({ multiple: '', value: JSON.stringify([['zj', 'hz'], ['js']]) })
    expect(el.value).toEqual([['zj', 'hz'], ['js']])
  })

  it('set value 写入 JSON 并同步展示，不派发事件；多选接受路径集合', () => {
    const single = mount()
    let fired = 0
    single.addEventListener('oas-change', () => fired++)
    single.value = ['js', 'nj']
    expect(JSON.parse(single.getAttribute('value')!)).toEqual(['js', 'nj'])
    expect(single.value).toEqual(['js', 'nj'])
    expect(fired).toBe(0)

    const multi = mount({ multiple: '' })
    multi.value = [
      ['zj', 'hz'],
      ['js', 'nj'],
    ]
    expect(JSON.parse(multi.getAttribute('value')!)).toEqual([
      ['zj', 'hz'],
      ['js', 'nj'],
    ])
    expect(multi.value).toEqual([
      ['zj', 'hz'],
      ['js', 'nj'],
    ])
  })

  it("'value' in el === true（原型访问器，非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    expect(Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')).toBeDefined()
    el.value = ['zj']
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })

  it(' set value 接受 JSON 字符串：单选路径 / 多选路径集合均正确归一', () => {
    const single = mount()
    // @ts-expect-error 模拟框架把静态 attribute 的 JSON 字符串写进 property
    single.value = '["zj","hz"]'
    expect(JSON.parse(single.getAttribute('value')!)).toEqual(['zj', 'hz'])
    expect(single.value).toEqual(['zj', 'hz'])
    expect(trigger(single).textContent).toContain('浙江 / 杭州')

    const multi = mount({ multiple: '' })
    // @ts-expect-error 同上
    multi.value = '[["zj","hz"]]'
    expect(JSON.parse(multi.getAttribute('value')!)).toEqual([['zj', 'hz']])
    expect(multi.value).toEqual([['zj', 'hz']])
    // 多选扁平数组字符串 → 视为单条路径（与数组入参同语义）
    // @ts-expect-error 同上
    multi.value = '["js","nj"]'
    expect(JSON.parse(multi.getAttribute('value')!)).toEqual([['js', 'nj']])
  })

  it(' set value 非法 JSON 字符串：不抛、不覆盖既有属性通道值', () => {
    const el = mount({ value: JSON.stringify(['zj', 'hz']) })
    // @ts-expect-error 非法字符串
    el.value = '{oops'
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['zj', 'hz'])
    expect(el.value).toEqual(['zj', 'hz'])
    // @ts-expect-error 非数组 JSON 同样回落属性通道
    el.value = '{"a":1}'
    expect(JSON.parse(el.getAttribute('value')!)).toEqual(['zj', 'hz'])
  })

  it(' set value 非法字符串 devWarn：同值去重、no-op 语义不变', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ value: JSON.stringify(['zj', 'hz']) })
      // @ts-expect-error 模拟框架写 property 的非法字符串
      el.value = 'not-json-c1'
      // @ts-expect-error 同值重复赋值不应重复告警
      el.value = 'not-json-c1'
      expect(JSON.parse(el.getAttribute('value')!)).toEqual(['zj', 'hz'])
      const warnings = () => warn.mock.calls.filter((c) => String(c[0]).includes('oas-cascader'))
      expect(warnings().length).toBe(1)
      expect(String(warnings()[0]![0])).toContain('JSON')
      // @ts-expect-error 非数组 JSON 另计一次
      el.value = '{"c1":true}'
      expect(warnings().length).toBe(2)
      expect(JSON.parse(el.getAttribute('value')!)).toEqual(['zj', 'hz'])
    } finally {
      warn.mockRestore()
    }
  })
})

// ===== 属性-方法撞名回归（observedAttributes 与原型方法同名：placement 单词无 camelCase 分叉） =====
//
// 机制：宿主框架或用户 JS 写 `el.placement = 'top-start'` 会在实例上建自有属性
// 遮蔽原型同名方法，组件内部 `this.placement()` 随后抛 TypeError。私有方法已改名
// placementMode，此处锁定：property 写入后打开浮层行为仍与未写入时等价。
describe('OASCascader 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it("property 写入 placement='top-start' 后打开浮层不抛错，面板照常展开", () => {
    const el = mount({ placement: 'top-start' })
    ;(el as unknown as Record<string, unknown>).placement = 'top-start'
    // 打开浮层走 syncDropdown → positionDropdown → 内部 placementMode()；改名前此处抛 TypeError
    expect(() => trigger(el).click()).not.toThrow()
    expect(el.hasAttribute('open')).toBe(true)
    expect(dropdown(el).classList.contains('open')).toBe(true)
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（valueMode → valueModeSetting / showAllLevels → showAllLevelsOn）。
describe('OASCascader 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 valueMode / showAllLevels 后提交与路径文案路径不抛错', () => {
    const single = mount({ value: '["zj","hz"]' })
    ;(single as unknown as Record<string, unknown>).showAllLevels = false
    expect(() => single.setAttribute('show-all-levels', 'true')).not.toThrow()
    expect(trigger(single).textContent).toContain('浙江')

    const el = mount({ multiple: '' })
    const rec = el as unknown as Record<string, unknown>
    rec.valueMode = 'onlyLeaf'
    rec.showAllLevels = false
    trigger(el).click()
    expect(() => (rows(el, 0)[0]!.querySelector('.check') as HTMLElement).click()).not.toThrow()
    expect(el.getAttribute('value')).toContain('zj')
  })
})

// ---- ：清空按钮 / 多选 chip 移除钮键盘可达（Tab 序 + 可读名称 + Enter/Space 触发） ----

describe('OASCascader 清空按钮与 chip 移除钮键盘可达', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('clear-btn 进入 Tab 序（tabIndex 0）、有可读名称、Enter 清空', () => {
    const el = mount({ clearable: '', value: '["zj","hz"]' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLElement>('[part="clear"]')!
    expect(clearBtn.getAttribute('tabindex')).toBe('0')
    expect(clearBtn.tabIndex).toBe(0)
    expect(clearBtn.getAttribute('aria-label')).toBe('清除')
    clearBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('value')).toBeNull()
    expect(el.shadowRoot!.activeElement, '清空后焦点交还 trigger').toBe(trigger(el))
  })

  it('chip 移除钮进入 Tab 序、有可读名称、Enter 移除该 chip 且不展开面板', () => {
    const el = mount({ multiple: '', value: '[["zj","hz"],["js","nj"]]' })
    const chip = el.shadowRoot!.querySelector<HTMLElement>('.chip')!
    const rm = chip.querySelector<HTMLElement>('.remove')!
    expect(rm.getAttribute('tabindex')).toBe('0')
    expect(rm.tabIndex).toBe(0)
    expect(rm.getAttribute('aria-label')).toBe('移除 浙江 / 杭州')
    rm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['js'], ['js', 'nj']])
    expect(trigger(el).getAttribute('aria-expanded'), '移除 chip 不应冒泡成展开').toBe('false')
    expect(el.shadowRoot!.activeElement, 'chip 重建后焦点交还 trigger').toBe(trigger(el))
  })

  it('chip 移除钮 Space 同样移除', () => {
    const el = mount({ multiple: '', value: '[["zj","hz"],["js","nj"]]' })
    const rm = el.shadowRoot!.querySelector<HTMLElement>('.chip .remove')!
    rm.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([['js'], ['js', 'nj']])
  })
})

describe('OASCascader 面板可达性（axe aria-input-field-name / aria-required-attr）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('aria-controls 常挂且指向 shadow 内存在的面板容器（收起/展开态都保留）', () => {
    const el = mount()
    const id = trigger(el).getAttribute('aria-controls')
    expect(id, 'aria-controls 指向常驻面板容器').toBe('oas-cascader-panels')
    expect(el.shadowRoot!.querySelector(`#${id}`)).toBe(el.shadowRoot!.querySelector('.panels'))
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    expect(trigger(el).getAttribute('aria-controls')).toBe(id)
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(trigger(el).getAttribute('aria-controls')).toBe(id)
  })

  it('每列 role=listbox 都有非空可访问名，且镜像触发器名（label 优先）', () => {
    const el = mount({ label: '所在地区' })
    trigger(el).click()
    const boxes = panels(el)
    expect(boxes.length, '展开后首列在场').toBe(1)
    for (const panel of boxes) expect(panel.getAttribute('aria-label')).toBe('所在地区')
    expect(trigger(el).getAttribute('aria-label')).toBe('所在地区')
  })

  it('无 label 时列名回落 placeholder 文案（与触发器一致，非空）', () => {
    const el = mount({ placeholder: '请选择地区' })
    trigger(el).click()
    for (const panel of panels(el)) expect(panel.getAttribute('aria-label')).toBe('请选择地区')
  })

  it('搜索态结果列（另一处 role=listbox）同样带可访问名', () => {
    const el = mount({ filterable: '', label: '所在地区' })
    trigger(el).click()
    const input = searchInput(el)
    input.value = '杭'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const results = el.shadowRoot!.querySelector<HTMLElement>('.search-results[role="listbox"]')
    if (!results) throw new Error('搜索结果 listbox 未渲染')
    expect(results.getAttribute('aria-label')).toBe('所在地区')
  })

  it('动态改 label：展开态下列名跟随更新', () => {
    const el = mount({ label: '省份' })
    trigger(el).click()
    el.setAttribute('label', '地区')
    expect(trigger(el).getAttribute('aria-label')).toBe('地区')
    for (const panel of panels(el)) expect(panel.getAttribute('aria-label')).toBe('地区')
  })

  it('无 label 时列名跟随触发器名（有值时即路径文本）', () => {
    const el = mount({ value: JSON.stringify(['zj', 'hz']) })
    expect(trigger(el).getAttribute('aria-label')).toBe('浙江 / 杭州')
    trigger(el).click()
    for (const panel of panels(el)) expect(panel.getAttribute('aria-label')).toBe('浙江 / 杭州')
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

describe('OASCascader visualViewport offset（可视带推移）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let savedVv: PropertyDescriptor | undefined

  beforeEach(() => {
    document.body.innerHTML = ''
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
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  it('可视带 [40, 800] × [120, 500]：下方空间按带底 500 判定不提前翻转，水平从带左缘夹取', () => {
    const el = mount()
    trigger(el).getBoundingClientRect = () => rectOf(20, 200, 200, 36)
    dropdown(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    el.setAttribute('open', '')
    // 锚点底 236 + 面板 150 + gap 8 = 394 ≤ 带底 500 → 不翻 top（旧按 380 翻 top 到 42px 带外）
    expect(dropdown(el).style.top).toBe('244px')
    expect(dropdown(el).style.left, 'left 初值 20 < 带左缘 40 → 夹到 44').toBe('44px')
  })

  it('锚点贴可视带上方：纵向夹到 offsetTop + padding（124px）', () => {
    const el = mount()
    trigger(el).getBoundingClientRect = () => rectOf(100, 20, 200, 36)
    dropdown(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    el.setAttribute('open', '')
    expect(dropdown(el).style.top).toBe('124px')
    expect(dropdown(el).style.left).toBe('100px')
  })
})

// ---------------------------------------------------------------------------
// RTL 子菜单箭头镜像：可展开行的 `›` 在 RTL 下层级前进方向朝左，仍朝右即视觉反指示。
// 面板（含 .arrow）在 portal 宿主 shadow 内，:host([data-rtl]) 不命中组件宿主——
// 采用元素级 data-rtl 属性（渲染时按 isRtl 打标）+ 后代选择器 .arrow[data-rtl]。
// ---------------------------------------------------------------------------

describe('OASCascader RTL 子菜单箭头镜像', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('RTL 下可展开行 .arrow 带 data-rtl 元素标记；LTR 不带', () => {
    const rtl = mount({ dir: 'rtl', open: '' })
    const rtlArrow = rtl.shadowRoot!.querySelector<HTMLElement>('.arrow')!
    expect(rtlArrow, '可展开行存在箭头').toBeInstanceOf(HTMLElement)
    expect(rtlArrow.hasAttribute('data-rtl'), '箭头元素级镜像标记在场').toBe(true)
    document.body.innerHTML = ''
    const ltr = mount({ open: '' })
    const ltrArrow = ltr.shadowRoot!.querySelector<HTMLElement>('.arrow')!
    expect(ltrArrow.hasAttribute('data-rtl'), 'LTR 不带镜像标记').toBe(false)
  })

  it('CSS 含 .arrow[data-rtl] 镜像规则（面板 shadow 与组件 shadow 共用 STYLE）', () => {
    const el = mount({ dir: 'rtl', open: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.arrow\[data-rtl\]\s*\{\s*transform:\s*scaleX\(-1\)/)
  })

  it('dir 属性运行时切换即时刷新（observedAttributes 含 dir；开态面板经 syncDropdown 重渲）', () => {
    const el = mount({ open: '' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('.arrow')!.hasAttribute('data-rtl')).toBe(false)
    el.setAttribute('dir', 'rtl')
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('.arrow')!.hasAttribute('data-rtl'),
      'dir 切换后重渲即时打标',
    ).toBe(true)
  })

  it('`.arrow` 基础规则声明 direction:ltr + unicode-bidi:isolate（阻断 UA 双向自动镜像）', () => {
    const el = mount({ dir: 'rtl', open: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.arrow\s*\{[^}]*direction:\s*ltr/)
    expect(css).toMatch(/\.arrow\s*\{[^}]*unicode-bidi:\s*isolate/)
  })
})

// ---------------------------------------------------------------------------
// 祖先滚动 / 窗口缩放跟随（window scroll capture + resize）：
// portal 面板 fixed 定位不随 overflow 容器滚动，祖先容器滚动时须按触发器新 rect
// 重算否则脱锚（对齐 date-picker 同名先例；rAF 节流、关闭态零定位计算）。
// ---------------------------------------------------------------------------

describe('OASCascader 视口跟随（window scroll capture + resize）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const flushRaf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /** mount + 触发器/面板 rect 桩（anchor.top 可变：模拟祖先容器滚动后的视口坐标位移） */
  function mountWithAnchor(anchor: { top: number }): OASCascader {
    const el = mount()
    trigger(el).getBoundingClientRect = () => rectOf(20, anchor.top, 200, 36)
    dropdown(el).getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    return el
  }

  it('展开态 window scroll → rAF 重定位按触发器新 rect（祖先滚动不脱锚）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    el.setAttribute('open', '')
    expect(dropdown(el).style.top).toBe('244px')
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dropdown(el).style.top, '祖先滚动后按新 rect 重算（不脱锚 +70）').toBe('174px')
  })

  it('展开态 window resize 同样驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    el.setAttribute('open', '')
    expect(dropdown(el).style.top).toBe('244px')
    anchor.top = 160
    window.dispatchEvent(new Event('resize'))
    await flushRaf()
    expect(dropdown(el).style.top, '窗口缩放后按新 rect 重算').toBe('204px')
  })

  it('关闭态 window scroll 零重定位（无残留监听副作用）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    el.setAttribute('open', '')
    expect(dropdown(el).style.top).toBe('244px')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(dropdown(el).classList.contains('open'), '已收起').toBe(false)
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dropdown(el).style.top, '关闭态滚动不重定位（top 冻结在收起时值）').toBe('244px')
  })

  it('断连摘除跟随、重连恢复：重连后再展开，window scroll 仍驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    el.setAttribute('open', '')
    expect(dropdown(el).style.top).toBe('244px')
    // 断连：监听随 cleanup 摘除——断连期滚动不改 top
    el.remove()
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dropdown(el).style.top, '断连期滚动不驱动（无幽灵监听）').toBe('244px')
    // 重连：绑定恢复（onReconnect 重挂）→ 再展开 → 滚动仍跟随
    document.body.appendChild(el)
    el.removeAttribute('open')
    anchor.top = 130
    el.setAttribute('open', '')
    expect(dropdown(el).style.top, '重连后展开按当前 rect 重排').toBe('174px')
    anchor.top = 90
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dropdown(el).style.top, '重连后滚动仍跟随（不脱锚）').toBe('134px')
  })
})

describe('Esc capture 补听（T81：WebKit/Safari 点击 trigger 不移动焦点，Esc 悬空回归）', () => {
  /** 非受控真实展开（点击 trigger → setOpen(true) 写 open attribute → capture 补听挂载） */
  function expand(el: OASCascader): void {
    trigger(el).click()
    expect(el.hasAttribute('open'), '前置：非受控展开').toBe(true)
  }

  it('焦点在组件外（body target）：capture 关闭面板 + 消费事件 + 焦点归还 trigger', () => {
    const el = mount()
    expand(el)
    // happy-dom 的 click 会聚焦（对齐 chromium）；显式悬空复现 WebKit「点击不聚焦、焦点落 body」形态
    document.body.setAttribute('tabindex', '-1')
    document.body.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'capture 补听必须消费 Esc（防穿透到底层 modal）').toBe(true)
    expect(el.hasAttribute('open'), '面板真实关闭（open attribute 移除）').toBe(false)
    const ae = document.activeElement
    expect(ae === trigger(el) || ae === el, '焦点归还触发器').toBe(true)
  })

  it('焦点在组件内（trigger target）：交本地通道处置（capture 不抢，本地仍能关闭）', () => {
    const el = mount()
    expand(el)
    const btn = trigger(el)
    btn.focus()
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(el.hasAttribute('open'), '本地 Esc 关闭').toBe(false)
  })

  it('IME 组合态 Esc 不关闭不消费（取消组词语义，对齐本地 Esc 分支）', () => {
    const el = mount()
    expand(el)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(el.hasAttribute('open'), '组合期面板保持').toBe(true)
  })

  it('事件已被上层 preventDefault 时 capture 不重复消费', () => {
    const el = mount()
    // 上层 capture 先于组件 capture 注册（先执行 preventDefault，模拟同层先到者已消费）
    const front = (e: Event): void => e.preventDefault()
    document.addEventListener('keydown', front, true)
    expand(el)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    document.removeEventListener('keydown', front, true)
    expect(el.hasAttribute('open'), '面板保持展开').toBe(true)
  })

  it('Tab 分支不回归：焦点在 body 派发 Tab 仍收面板', () => {
    const el = mount()
    expand(el)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(el.hasAttribute('open')).toBe(false)
  })

  it('焦点被其他可聚焦元素接管时不消费 Esc（T81 回归：后开上层浮层抢焦点场景）', () => {
    const el = mount()
    expand(el)
    expect(el.hasAttribute('open'), '前置：非受控展开').toBe(true)

    // 模拟上层浮层/其他可聚焦元素接管焦点（modal B 打开后聚焦自身 dialog）
    const other = document.createElement('button')
    other.textContent = '上层浮层'
    document.body.appendChild(other)
    other.focus()
    expect(document.activeElement, '前置：焦点已被接管').toBe(other)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented, '焦点已被接管：不消费 Esc（交由 overlay-stack/宿主处理）').toBe(false)
    expect(el.hasAttribute('open'), '面板保持展开').toBe(true)
    expect(document.activeElement, '焦点不抢回 trigger').toBe(other)
  })
})

describe('size 别名等价（cascader）', () => {
  it('sm/md/lg 归一为全称 data-size，非法值回落 medium', () => {
    const sm = mount({ size: 'sm' })
    expect(sm.getAttribute('data-size')).toBe('small')
    sm.setAttribute('size', 'md')
    expect(sm.getAttribute('data-size')).toBe('medium')
    sm.setAttribute('size', 'lg')
    expect(sm.getAttribute('data-size')).toBe('large')
    sm.setAttribute('size', 'huge')
    expect(sm.getAttribute('data-size')).toBe('medium')
    sm.remove()
  })
})
