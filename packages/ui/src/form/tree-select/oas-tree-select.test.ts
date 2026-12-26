import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASTreeSelect } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const OPTIONS = JSON.stringify([
  {
    label: '前端',
    value: 'fe',
    children: [
      {
        label: '框架',
        value: 'framework',
        children: [
          { label: 'React', value: 'react' },
          { label: 'Vue', value: 'vue' },
        ],
      },
      { label: '样式', value: 'css' },
    ],
  },
  { label: '后端', value: 'be', children: [{ label: 'Node', value: 'node' }] },
])

function mount(attrs: Record<string, string> = {}): OASTreeSelect {
  const el = new OASTreeSelect()
  el.setAttribute('portal', 'off')
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.options) el.setAttribute('options', OPTIONS)
  document.body.appendChild(el)
  return el
}

function trigger(el: OASTreeSelect): HTMLButtonElement {
  return el.shadowRoot!.querySelector('button[part="trigger"]')!
}

function nodes(el: OASTreeSelect): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('.node')] as HTMLElement[]
}

function byLabel(el: OASTreeSelect, label: string): HTMLElement {
  return [...el.shadowRoot!.querySelectorAll('.node')].find((n) => n.textContent?.includes(label)) as HTMLElement
}

function rowLabels(el: OASTreeSelect): string {
  return nodes(el)
    .map((n) => n.querySelector('.label')?.textContent ?? '')
    .join('|')
}

describe('OASTreeSelect prefix/suffix：遮蔽只读 Element.prefix 的 property 通道', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })
  it('property 写入反射到规范属性 prefix-text/suffix-text（React JSX / Vue 绑定不崩）', () => {
    const el = mount()
    el.prefix = '¥'
    el.suffix = '.00'
    expect(el.getAttribute('prefix-text')).toBe('¥')
    expect(el.getAttribute('suffix-text')).toBe('.00')
    expect(el.prefix).toBe('¥')
    expect(el.suffix).toBe('.00')
    const v = el as unknown as { prefix: string | null; suffix: string | null }
    v.prefix = null
    v.suffix = null
    expect(el.hasAttribute('prefix-text')).toBe(false)
    expect(el.hasAttribute('suffix-text')).toBe(false)
  })

  it('open property 静默收起：受控 open 属性与非受控点击展开双模均关闭、拆 portal 宿主且零 oas-open-change', () => {
    for (const controlled of [true, false]) {
      const el = new OASTreeSelect()
      el.setAttribute('options', OPTIONS)
      const events: boolean[] = []
      el.addEventListener('oas-open-change', (e) => events.push((e as CustomEvent<{ open: boolean }>).detail.open))
      document.body.appendChild(el)
      try {
        if (controlled) el.setAttribute('open', '')
        else trigger(el).click()
        expect(el.open, `${controlled ? '受控' : '非受控'} 已展开`).toBe(true)
        expect(document.querySelectorAll('.oas-portal-tree-select').length).toBe(1)
        events.length = 0

        el.open = false
        expect(el.open).toBe(false)
        expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
        expect(document.querySelectorAll('.oas-portal-tree-select').length, 'portal 宿主已拆').toBe(0)
        expect(el.shadowRoot!.querySelector('.dropdown')!.classList.contains('open')).toBe(false)
        expect(events, '静默收起不派发 oas-open-change').toEqual([])
      } finally {
        el.remove()
      }
    }
  })
})

describe('OASTreeSelect', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染 trigger + 树面板，点击展开显示树节点', async () => {
    const el = mount()
    await Promise.resolve()
    expect(trigger(el).getAttribute('role')).toBe('combobox')
    trigger(el).click()
    expect(nodes(el).length).toBeGreaterThanOrEqual(2)
  })

  it('多选：勾选叶子更新 value 数组并派发 oas-change（含 labels）', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, '框架')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, 'React').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toContain('react')
    expect(detail).toEqual({ value: ['react'], labels: ['React'] })
  })

  it('多选勾选父节点级联选中全部子节点', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    const fe = nodes(el)[0]!
    fe.click()
    const value = JSON.parse(el.getAttribute('value') ?? '[]')
    expect(value).toContain('fe')
    expect(value).toContain('framework')
    expect(value).toContain('react')
    expect(value).toContain('css')
  })

  it('单选：点击节点 value 为该值并关闭', () => {
    const el = mount()
    trigger(el).click()
    const fe = nodes(el)[0]!
    fe.querySelector('.toggle')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const cssNode = [...el.shadowRoot!.querySelectorAll('.node')].find((n) =>
      n.textContent?.includes('样式'),
    ) as HTMLElement
    cssNode.click()
    expect(el.getAttribute('value')).toBe('css')
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('disabled 不可交互', () => {
    const el = mount({ disabled: '' })
    expect(trigger(el).disabled).toBe(true)
  })

  it('多选回显为 chip 标签（可单个移除）', () => {
    const el = mount({ multiple: '', value: '["vue","react"]' })
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')]
    expect(chips.length).toBe(2)
    expect(chips[0]!.textContent).toContain('Vue')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(chips[1]!.querySelector('button') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['vue'])
    expect(detail).toEqual({ value: ['vue'], labels: ['Vue'] })
  })

  it('多选 Backspace 删除末尾值', () => {
    const el = mount({ multiple: '', value: '["vue","react"]' })
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }))
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['vue'])
  })

  it('负值/非法值钳制：max-tag-count="-1" 视为未设置（不折叠，与 cascader/combobox 同口径）', () => {
    const el = mount({ multiple: '', value: '["vue","react","css"]', 'max-tag-count': '-1' })
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')]
    expect(chips.length).toBe(3)
    expect(el.shadowRoot!.querySelector('.chip-plus')).toBeNull()
  })

  it('max-tag-count：超出数量折叠为 +N（title 含隐藏标签）', () => {
    const el = mount({ multiple: '', value: '["vue","react","css"]', 'max-tag-count': '1' })
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')]
    expect(chips.length).toBe(1)
    const plus = el.shadowRoot!.querySelector('.chip-plus')!
    expect(plus.textContent).toBe('+2')
    expect(plus.getAttribute('title')).toContain('React')
    expect(plus.getAttribute('title')).toContain('样式')
  })
})

describe('OASTreeSelect 勾选策略（check-strategy）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const openAndExpand = (el: OASTreeSelect): void => {
    trigger(el).click()
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, '框架')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }

  it('all（默认）：勾选父级 value 含父级与全部后代', () => {
    const el = mount({ multiple: '' })
    trigger(el).click()
    byLabel(el, '前端').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['fe', 'framework', 'react', 'vue', 'css'])
  })

  it('parent：勾选父级 value 只含父级', () => {
    const el = mount({ multiple: '', 'check-strategy': 'parent' })
    trigger(el).click()
    byLabel(el, '前端').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['fe'])
  })

  it('child：勾选父级 value 只含叶子', () => {
    const el = mount({ multiple: '', 'check-strategy': 'child' })
    trigger(el).click()
    byLabel(el, '前端').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react', 'vue', 'css'])
  })

  it('parent：逐个勾选叶子，子级全选后 value 收敛为父级', () => {
    const el = mount({ multiple: '', 'check-strategy': 'parent' })
    openAndExpand(el)
    byLabel(el, 'React').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react'])
    byLabel(el, 'Vue').click()
    // 兄弟叶子全选 → 框架自动全选，value 以框架代表
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['framework'])
    byLabel(el, '样式').click()
    // 前端全部子级勾选 → 收敛为前端
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['fe'])
  })

  it('parent：勾选父级后取消一个叶子 → value 收敛为剩余子级父节点', () => {
    const el = mount({ multiple: '', 'check-strategy': 'parent', value: '["fe"]' })
    openAndExpand(el)
    byLabel(el, '样式').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['framework'])
  })

  it('受控：parent 策略外部设置父级 value → 子节点勾选展示且 value 不漂移', () => {
    const el = mount({ multiple: '', 'check-strategy': 'parent', value: '["fe"]' })
    openAndExpand(el)
    const fe = byLabel(el, '前端')
    expect(fe.querySelector('.check')!.classList.contains('checked')).toBe(true)
    expect(byLabel(el, '框架').querySelector('.check')!.classList.contains('checked')).toBe(true)
    expect(byLabel(el, '样式').querySelector('.check')!.classList.contains('checked')).toBe(true)
    expect(el.getAttribute('value')).toBe('["fe"]')
  })
})

describe('OASTreeSelect 搜索过滤（filterable）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function searchInput(el: OASTreeSelect): HTMLInputElement {
    return el.shadowRoot!.querySelector('input.search-input')!
  }

  function type(el: OASTreeSelect, text: string): void {
    const input = searchInput(el)
    input.value = text
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  it('filterable：面板顶部搜索框，命中节点 + 祖先保留（未展开也显示）', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const input = searchInput(el)
    expect(input.hidden).toBe(false)
    type(el, 'React')
    // 树未展开任何节点，过滤模式自动展示命中路径：前端 / 框架 / React
    expect(rowLabels(el)).toBe('前端|框架|React')
  })

  it('filterable：宽松匹配——命中父级时含全部后代', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    type(el, '前端')
    expect(rowLabels(el)).toBe('前端|框架|React|Vue|样式')
  })

  it('filterable：派发 oas-search；无匹配显示空态', () => {
    const el = mount({ filterable: '' })
    let keyword = ''
    el.addEventListener('oas-search', (e: Event) => (keyword = (e as CustomEvent).detail.value))
    trigger(el).click()
    type(el, 'zzz')
    expect(keyword).toBe('zzz')
    expect(nodes(el).length).toBe(0)
    const empty = el.shadowRoot!.querySelector('.empty') as HTMLElement
    expect(empty.hidden).toBe(false)
  })

  it('filterable：过滤后勾选正常；选中后默认清空搜索词', () => {
    const el = mount({ multiple: '', filterable: '' })
    trigger(el).click()
    type(el, 'React')
    byLabel(el, 'React').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react'])
    expect(searchInput(el).value).toBe('')
  })

  it('filterable：reserve-keyword 选中后保留搜索词', () => {
    const el = mount({ multiple: '', filterable: '', 'reserve-keyword': '' })
    trigger(el).click()
    type(el, 'React')
    byLabel(el, 'React').click()
    expect(searchInput(el).value).toBe('React')
  })

  it('filterable：el.filter 自定义过滤函数', () => {
    const el = mount({ filterable: '' })
    el.filter = (label: string) => label === '样式'
    trigger(el).click()
    type(el, 'x') // 关键词无意义，命中与否全由自定义函数决定
    expect(rowLabels(el)).toBe('前端|样式')
  })

  it('filterable：搜索框键盘 ↑/↓/Enter 可导航选择', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    type(el, 'React')
    const input = searchInput(el)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.getAttribute('value')).toBe('react')
  })
})

describe('OASTreeSelect check-strictly（父子解联）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('勾选不级联：value 即勾选集合', () => {
    const el = mount({ multiple: '', 'check-strictly': '' })
    trigger(el).click()
    byLabel(el, '前端').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['fe'])
  })

  it('无 half 态：子级部分勾选时父级复选框不置 half', () => {
    const el = mount({ multiple: '', 'check-strictly': '' })
    trigger(el).click()
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, '样式').click()
    const feCheck = byLabel(el, '前端').querySelector('.check')!
    expect(feCheck.classList.contains('checked')).toBe(false)
    expect(feCheck.classList.contains('half')).toBe(false)
  })

  it('strictly 下逐个勾选保持独立：value 按树序累积', () => {
    const el = mount({ multiple: '', 'check-strictly': '' })
    trigger(el).click()
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, '样式').click()
    byLabel(el, '前端').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['fe', 'css'])
  })

  it('strictly + chip 移除直接删值', () => {
    const el = mount({ multiple: '', 'check-strictly': '', value: '["fe","css"]' })
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')]
    ;(chips[0]!.querySelector('button') as HTMLElement).click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['css'])
  })
})

describe('OASTreeSelect 懒加载（lazy / load）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('展开未加载节点触发 oas-load + el.load，展开处显示 spinner', () => {
    const el = mount({ lazy: '', options: JSON.stringify([{ label: '根', value: 'root' }]) })
    let eventValue = ''
    let propValue = ''
    el.addEventListener('oas-load', (e: Event) => (eventValue = (e as CustomEvent).detail.value))
    el.load = (payload: { value: string }) => (propValue = payload.value)
    trigger(el).click()
    expect(nodes(el)[0]!.querySelectorAll('.toggle').length).toBe(1) // 未加载节点有展开箭头
    nodes(el)[0]!
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(eventValue).toBe('root')
    expect(propValue).toBe('root')
    expect(el.shadowRoot!.querySelectorAll('.toggle-spinner').length).toBe(1)
  })

  it('宿主回填 children 后 spinner 消失、子节点渲染', () => {
    const el = mount({ lazy: '', options: JSON.stringify([{ label: '根', value: 'root' }]) })
    trigger(el).click()
    nodes(el)[0]!
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    el.options = [{ label: '根', value: 'root', children: [{ label: '子级', value: 'c1' }] }]
    expect(el.shadowRoot!.querySelector('.toggle-spinner')).toBe(null)
    expect(rowLabels(el)).toBe('根|子级')
  })

  it('isLeaf 节点不显示展开箭头（不可展开）', () => {
    const el = mount({
      lazy: '',
      options: JSON.stringify([{ label: '叶', value: 'leaf', isLeaf: true }]),
    })
    trigger(el).click()
    const toggle = nodes(el)[0]!.querySelector('.toggle')!
    expect(toggle.classList.contains('leaf')).toBe(true)
  })
})

describe('OASTreeSelect clearable / size / status / field-names', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('clearable：有值显示清除按钮，点击清空并派发 oas-clear / oas-change', () => {
    const el = mount({ clearable: '', value: 'vue' })
    const clearBtn = el.shadowRoot!.querySelector('.clear-btn') as HTMLElement
    expect(clearBtn.hidden).toBe(false)
    let cleared: unknown
    let changed: unknown
    el.addEventListener('oas-clear', (e: Event) => (cleared = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (changed = (e as CustomEvent).detail))
    clearBtn.click()
    expect(el.getAttribute('value')).toBe('')
    expect(cleared).toEqual({ value: 'vue' })
    expect(changed).toEqual({ value: '', labels: [] })
  })

  it('clearable：多选清空为 []；无值/禁用时不显示', () => {
    const el = mount({ clearable: '', multiple: '', value: '["vue"]' })
    const clearBtn = el.shadowRoot!.querySelector('.clear-btn') as HTMLElement
    clearBtn.click()
    expect(el.getAttribute('value')).toBe('[]')
    const el2 = mount({ clearable: '' })
    expect((el2.shadowRoot!.querySelector('.clear-btn') as HTMLElement).hidden).toBe(true)
    const el3 = mount({ clearable: '', disabled: '', value: 'vue' })
    expect((el3.shadowRoot!.querySelector('.clear-btn') as HTMLElement).hidden).toBe(true)
  })

  it('size：映射 data-size 宿主属性（默认无）', () => {
    const el = mount({ size: 'small' })
    expect(el.getAttribute('data-size')).toBe('small')
    el.setAttribute('size', 'large')
    expect(el.getAttribute('data-size')).toBe('large')
    el.setAttribute('size', 'medium')
    expect(el.hasAttribute('data-size')).toBe(false)
  })

  it('status：映射 data-status 宿主属性', () => {
    const el = mount({ status: 'error' })
    expect(el.getAttribute('data-status')).toBe('error')
    el.setAttribute('status', 'warning')
    expect(el.getAttribute('data-status')).toBe('warning')
    el.removeAttribute('status')
    expect(el.hasAttribute('data-status')).toBe(false)
  })

  it('field-names：字段别名读树（label/value/children/disabled）', () => {
    const data = JSON.stringify([
      { name: '前端', id: 'fe', subs: [{ name: 'Vue', id: 'vue' }] },
      { name: '禁用项', id: 'dis', off: true },
    ])
    const el = mount({
      options: data,
      'field-names': '{"label":"name","value":"id","children":"subs","disabled":"off"}',
    })
    trigger(el).click()
    expect(rowLabels(el)).toBe('前端|禁用项')
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, 'Vue').click()
    expect(el.getAttribute('value')).toBe('vue')
    expect(trigger(el).textContent).toContain('Vue')
    // 别名 disabled 生效：禁用项 aria-disabled
    expect(byLabel(el, '禁用项').getAttribute('aria-disabled')).toBe('true')
  })
})

describe('OASTreeSelect 受控开合（open / oas-open-change）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('open 属性存在 → 初始展开面板', () => {
    const el = mount({ open: '' })
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    expect(nodes(el).length).toBeGreaterThanOrEqual(2)
  })

  it('受控模式：点击 trigger 面板不自行关闭，派发 oas-open-change 由宿主回写', () => {
    const el = mount({ open: '' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    expect(events).toEqual([false])
    el.setAttribute('open', 'false')
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('open="false" 受控关闭：点击仅派发事件不展开', () => {
    const el = mount({ open: 'false' })
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(events).toEqual([true])
  })

  it('非受控：开合同样派发 oas-open-change', () => {
    const el = mount()
    const events: boolean[] = []
    el.addEventListener('oas-open-change', (e: Event) => events.push((e as CustomEvent).detail.open))
    trigger(el).click()
    expect(events).toEqual([true])
    trigger(el).click()
    expect(events).toEqual([true, false])
  })
})

describe('OASTreeSelect 打开态 Tab 契约', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('展开态 trigger 上 Tab：先收面板且不拦截 Tab（原生顺序导航放行）', () => {
    const el = mount()
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '面板先于焦点迁移收起（目标计算时面板区已不可见）').toBe('false')
  })

  // Safari/WebKit 键盘可达兜底：点击 trigger 不移动焦点（macOS 平台惯例），面板打开
  // 后焦点仍在 body——trigger/面板 keydown 通道全部收不到，Tab 后面板悬空不收。
  // document 级 keydown capture 补听：target 在组件外的 Tab → 收面板、放行原生导航。
  it('Safari 兜底：面板开着且焦点在 body → document 层 Tab 收面板（不拦截导航）', () => {
    const el = mount()
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, '不 preventDefault，原生顺序导航照常').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '面板收起，不悬空').toBe('false')
  })

  it('Safari 兜底：面板已关 → document 层监听已摘除，body Tab 不再触发 oas-open-change', () => {
    const el = mount()
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    // 既有通道收面板（监听应随面板关闭被摘除）
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    let openEvents = 0
    el.addEventListener('oas-open-change', () => openEvents++)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(openEvents, '面板已关，body Tab 不产生开合事件').toBe(0)
  })

  it('关闭态 trigger 上 Tab：无面板可收，幂等放行不派发 open-change', () => {
    const el = mount()
    let opened = 0
    el.addEventListener('oas-open-change', () => opened++)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    trigger(el).dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
    expect(opened, '关闭态 Tab 不产生开合事件').toBe(0)
  })

  it('filterable 搜索框上 Tab：收面板还焦 trigger 且不拦截；IME 组合期交还输入法', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!
    expect(el.shadowRoot!.activeElement, '展开后焦点在搜索框').toBe(search)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    search.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '搜索框随面板 display:none 隐藏，Tab 前先收面板').toBe('false')
    expect(
      el.shadowRoot!.activeElement,
      '焦点还到 trigger（不还焦则以 display:none 内节点为起点算目标会落 body）',
    ).toBe(trigger(el))
    // IME 组合期：Tab 交还输入法（不收面板、不移焦点）
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    const composing = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })
    el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!.dispatchEvent(composing)
    expect(trigger(el).getAttribute('aria-expanded'), 'IME 组合期不收面板').toBe('true')
    expect(el.shadowRoot!.activeElement, 'IME 组合期不移焦点').toBe(
      el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]'),
    )
  })

  it('键盘：IME 组合态搜索框 Esc 不收面板不还焦（取消组词交还输入法，对齐 Tab 分支）', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!
    const composing = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })
    searchInput.dispatchEvent(composing)
    expect(trigger(el).getAttribute('aria-expanded'), 'IME 组合期不收面板').toBe('true')
    expect(el.shadowRoot!.activeElement, 'IME 组合期不移焦点').toBe(searchInput)
  })

  it('面板内可聚焦元素（可展开节点 .toggle button）上 Tab：收面板还焦 trigger 且不拦截', () => {
    const el = mount()
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    // 面板内 Tab 序真实成员：可展开节点的展开按钮（未设 tabindex=-1，叶子才设）——
    // 焦点落在面板内任意元素上 Tab，不得悬空（面板收起 + 焦点回 trigger）
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('.node .toggle:not(.leaf)')!
    expect(toggle, '可展开节点 toggle 按钮在面板 Tab 序内').toBeInstanceOf(HTMLButtonElement)
    toggle.focus()
    expect(el.shadowRoot!.activeElement, '前置：焦点已落在面板内元素').toBe(toggle)
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    toggle.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截，交由浏览器原生顺序导航').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '面板内元素 Tab：先收面板').toBe('false')
    expect(el.shadowRoot!.activeElement, '焦点还到 trigger').toBe(trigger(el))
  })

  it('virtual 模式 vlist 视口（tabindex=0）上 Tab：收面板还焦 trigger 且不拦截', () => {
    const el = mount({ virtual: '' })
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    const vlist = el.shadowRoot!.querySelector('oas-virtual-list')!
    const viewport = vlist.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
    expect(viewport.getAttribute('tabindex'), '视口默认可 Tab 聚焦（scrollable-region-focusable）').toBe('0')
    viewport.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, composed: true, cancelable: true })
    viewport.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'Tab 不被拦截').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '视口上 Tab：先收面板').toBe('false')
    expect(el.shadowRoot!.activeElement, '焦点还到 trigger').toBe(trigger(el))
  })
})

describe('OASTreeSelect 展开行为（default-expand-all / expand-trigger / tree-lines）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('default-expand-all：未设 expanded 时首次打开全量展开', () => {
    const el = mount({ 'default-expand-all': '' })
    trigger(el).click()
    expect(rowLabels(el)).toBe('前端|框架|React|Vue|样式|后端|Node')
  })

  it('default-expand-all：显式 expanded 属性优先', () => {
    const el = mount({ 'default-expand-all': '', expanded: '[]' })
    trigger(el).click()
    expect(rowLabels(el)).toBe('前端|后端')
  })

  it('expand-trigger="node"：点击父级标签同时展开（选中行为不变）', () => {
    const el = mount({ 'expand-trigger': 'node' })
    trigger(el).click()
    byLabel(el, '前端').click()
    expect(el.getAttribute('value')).toBe('fe')
    expect(rowLabels(el)).toBe('前端|框架|样式|后端')
  })

  it('tree-lines：深度 > 0 的行渲染缩进引导线占位', () => {
    const el = mount({ 'tree-lines': '', expanded: '["fe"]' })
    trigger(el).click()
    const fe = byLabel(el, '前端')
    expect(fe.querySelectorAll('.indent').length).toBe(0)
    const framework = byLabel(el, '框架')
    expect(framework.querySelectorAll('.indent').length).toBe(1)
    const el2 = mount({ expanded: '["fe"]' })
    trigger(el2).click()
    expect(byLabel(el2, '框架').querySelectorAll('.indent').length).toBe(1) // 占位恒在
  })
})

describe('OASTreeSelect 多选上限（max）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('达到上限后未选项禁用且不可再勾选（上限按勾选数量计）', () => {
    const el = mount({
      multiple: '',
      'check-strictly': '',
      max: '2',
      expanded: '["fe","framework"]',
    })
    trigger(el).click()
    byLabel(el, 'React').click()
    byLabel(el, 'Vue').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react', 'vue'])
    const css = byLabel(el, '样式')
    expect(css.getAttribute('aria-disabled')).toBe('true')
    css.click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react', 'vue'])
    // 已选项仍可取消
    byLabel(el, 'Vue').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react'])
  })

  it('级联模式上限按勾选复选框数量计：会触发父级收敛的第三勾被拦截', () => {
    const el = mount({ multiple: '', max: '2', expanded: '["fe","framework"]' })
    trigger(el).click()
    byLabel(el, 'React').click()
    byLabel(el, '样式').click()
    // react + css 分属不同父级，勾选集合恰为 2；all 策略下未全选的父级不进值
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react', 'css'])
    // 勾 Vue 会收敛出 framework（第 3 个勾）→ 达上限被拦截
    expect(byLabel(el, 'Vue').getAttribute('aria-disabled')).toBe('true')
    byLabel(el, 'Vue').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['react', 'css'])
  })
})

describe('OASTreeSelect 回显增强（show-path / cache-data / prefix / suffix）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('show-path：单选回显为完整路径（默认分隔符 " / "）', () => {
    const el = mount({ value: 'vue', 'show-path': '' })
    expect(trigger(el).textContent).toContain('前端 / 框架 / Vue')
  })

  it('show-path：separator 自定义分隔符', () => {
    const el = mount({ value: 'vue', 'show-path': '', separator: '-' })
    expect(trigger(el).textContent).toContain('前端-框架-Vue')
  })

  it('cache-data：未加载/树外值的 label 回显兜底', () => {
    const el = mount({
      multiple: '',
      value: '["ghost","vue"]',
      'cache-data': '[{"value":"ghost","label":"幽灵节点"}]',
    })
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')]
    expect(chips[0]!.textContent).toContain('幽灵节点')
    expect(chips[1]!.textContent).toContain('Vue')
  })

  it('prefix / suffix：文本属性渲染前后缀', () => {
    const el = mount({ prefix: '部门', suffix: '必填' })
    expect(trigger(el).textContent).toContain('部门')
    expect(trigger(el).textContent).toContain('必填')
  })

  it('field-names：切换别名后同一 options 按新字段重新解析', () => {
    const data = JSON.stringify([{ name: '前端', id: 'fe', subs: [{ name: 'Vue', id: 'vue' }] }])
    const el = mount({ options: data })
    trigger(el).click()
    // 默认字段名下无有效节点（value 字段缺失）
    expect(nodes(el).length).toBe(0)
    el.setAttribute('field-names', '{"label":"name","value":"id","children":"subs"}')
    expect(rowLabels(el)).toBe('前端')
  })

  it('prefix / suffix：同名插槽模板优先', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    el.innerHTML = '<template slot="prefix"><b>P</b></template>'
    document.body.appendChild(el)
    expect(trigger(el).querySelector('.prefix b')?.textContent).toBe('P')
  })

  it('hidden 兜底：.prefix/.suffix 声明 display:inline-flex 压过 UA [hidden]，必须有显式补回', () => {
    // 回归：无 prefix/suffix 时 fillAffix 置 hidden=true，但 .prefix,.suffix{display:inline-flex}
    // 覆盖 UA 的 [hidden]{display:none}，空 span 仍按内联盒参与布局（同 chip/clear-btn 先例）
    const el = mount({ options: OPTIONS })
    const prefix = trigger(el).querySelector<HTMLElement>('.prefix')!
    const suffix = trigger(el).querySelector<HTMLElement>('.suffix')!
    expect(prefix.hasAttribute('hidden'), '默认（无 prefix）前缀应带 hidden').toBe(true)
    expect(suffix.hasAttribute('hidden'), '默认（无 suffix）后缀应带 hidden').toBe(true)
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style, '作者层 display:inline-flex 压过 UA hidden，必须有 .prefix/.suffix[hidden] 兜底').toMatch(
      /\.prefix\[hidden\]\s*,\s*\.suffix\[hidden\]\s*\{[^}]*display:\s*none/,
    )
    expect(style, '基础规则 display:inline-flex 布局语义不变').toMatch(
      /\.prefix\s*,\s*\.suffix\s*\{[^}]*display:\s*inline-flex/,
    )
    el.setAttribute('prefix-text', '部门')
    expect(trigger(el).querySelector<HTMLElement>('.prefix')!.hasAttribute('hidden')).toBe(false)
  })
})

describe('OASTreeSelect 面板增强（loading / empty / header / footer / node 渲染）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('loading：面板显示加载遮罩', () => {
    const el = mount({ loading: '' })
    const mask = el.shadowRoot!.querySelector('.loading') as HTMLElement
    expect(mask.hidden).toBe(false)
    el.removeAttribute('loading')
    expect((el.shadowRoot!.querySelector('.loading') as HTMLElement).hidden).toBe(true)
  })

  it('empty：自定义空态文案', () => {
    const el = mount({ empty: '树是空的', options: '[]' })
    trigger(el).click()
    const empty = el.shadowRoot!.querySelector('.empty') as HTMLElement
    expect(empty.textContent).toBe('树是空的')
  })

  it('template[slot=empty]：插槽空态优先', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', '[]')
    el.innerHTML = '<template slot="empty"><i class="custom-empty">无</i></template>'
    document.body.appendChild(el)
    trigger(el).click()
    expect(el.shadowRoot!.querySelectorAll('.empty .custom-empty').length).toBe(1)
  })

  it('template[slot=header] / [slot=footer]：面板头尾内容', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    el.innerHTML = [
      '<template slot="header"><span class="hd">面板头</span></template>',
      '<template slot="footer"><span class="ft">面板尾</span></template>',
    ].join('')
    document.body.appendChild(el)
    const header = el.shadowRoot!.querySelector('.panel-header') as HTMLElement
    const footer = el.shadowRoot!.querySelector('.panel-footer') as HTMLElement
    expect(header.hidden).toBe(false)
    expect(header.querySelectorAll('.hd').length).toBe(1)
    expect(footer.hidden).toBe(false)
    expect(footer.querySelectorAll('.ft').length).toBe(1)
    // 无模板时隐藏
    const el2 = mount()
    expect((el2.shadowRoot!.querySelector('.panel-header') as HTMLElement).hidden).toBe(true)
  })

  it('oas-node-render：每个节点行派发渲染事件（node/element/level 可改写）', () => {
    const el = mount()
    const details: Array<Record<string, unknown>> = []
    el.addEventListener('oas-node-render', (e: Event) =>
      details.push((e as CustomEvent).detail as Record<string, unknown>),
    )
    trigger(el).click()
    expect(details.length).toBeGreaterThanOrEqual(2)
    expect((details[0]!['node'] as Record<string, unknown>).value).toBe('fe')
    expect(details[0]!['level']).toBe(1)
    expect((details[0]!['element'] as HTMLElement).className).toBe('label')
  })

  it('template[slot=node]：自定义节点模板 + data-node-label 绑定', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    el.innerHTML = '<template slot="node"><span class="node-custom"><b data-node-label></b></span></template>'
    document.body.appendChild(el)
    trigger(el).click()
    const label = byLabel(el, '前端').querySelector('.label')!
    expect(label.querySelectorAll('.node-custom').length).toBe(1)
    expect(label.querySelector('[data-node-label]')!.textContent).toBe('前端')
  })
})

describe('OASTreeSelect 弹层定位（fixed + 视口计算）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('打开面板后以 fixed 定位锚定 trigger（inline top/left/width 写入）', () => {
    const el = mount()
    trigger(el).click()
    const dropdown = el.shadowRoot!.querySelector('.dropdown') as HTMLElement
    expect(dropdown.classList.contains('open')).toBe(true)
    expect(dropdown.style.top).not.toBe('')
    expect(dropdown.style.left).not.toBe('')
    expect(dropdown.style.width).not.toBe('')
  })
})

describe('OASTreeSelect 虚拟滚动（virtual）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const BIG = JSON.stringify([
    {
      label: 'root',
      value: 'root',
      children: Array.from({ length: 10000 }, (_, i) => ({
        label: `节点 ${i}`,
        value: `n${i}`,
      })),
    },
  ])

  const vlistOf = (el: OASTreeSelect): HTMLElement => el.shadowRoot!.querySelector('oas-virtual-list')!

  const virtualRows = (el: OASTreeSelect): HTMLElement[] => [
    ...vlistOf(el).shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]'),
  ]

  const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

  // 非 virtual 分支同步渲染 10001 个节点，happy-dom 全量并发下实测 >5s，远超默认 5s 超时
  it('virtual：万级节点仅渲染可见窗口；非 virtual 全量渲染可见行', () => {
    const el = mount({ multiple: '', virtual: '', expanded: '["root"]', options: BIG })
    trigger(el).click()
    const rows = virtualRows(el)
    // 视口 288 / item-height 36 ≈ 8 项 + 上下 buffer 4 → start 0, end 12
    expect(rows.length).toBe(12)
    expect(rows[0]!.getAttribute('data-index')).toBe('0')
    // 非虚拟：全部可见行渲染（root + 10000 子级）
    const el2 = mount({ multiple: '', expanded: '["root"]', options: BIG })
    trigger(el2).click()
    expect(el2.shadowRoot!.querySelectorAll('[role="treeitem"]').length).toBe(10001)
  }, 30000)

  it('virtual：滚动后窗口平移，padding 撑起滚动高度', async () => {
    const el = mount({ multiple: '', virtual: '', expanded: '["root"]', options: BIG })
    trigger(el).click()
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    vp.scrollTop = 5000 * 36
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const rows = virtualRows(el)
    expect(rows[0]!.getAttribute('data-index')).toBe('4996')
    expect(rows.length).toBe(16) // 4996..5011
  })

  it('virtual：勾选写回 value，重渲染后勾选态恢复', () => {
    const el = mount({ multiple: '', virtual: '', expanded: '["root"]', options: BIG })
    trigger(el).click()
    const leaf = virtualRows(el).find((r) => r.getAttribute('data-index') === '1')!
    leaf.click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['n0'])
    const rebuilt = virtualRows(el).find((r) => r.getAttribute('data-index') === '1')!
    expect(rebuilt.querySelector('.check')!.classList.contains('checked')).toBe(true)
  })

  it('virtual：键盘导航移动高亮、滚动进视口、Enter 提交', async () => {
    const el = mount({ multiple: '', virtual: '', expanded: '["root"]', options: BIG })
    trigger(el).click()
    const btn = trigger(el)
    // 30 次 ↓：activeIndex 0→30（可见列表 index 0 为 root，index 30 = n29）
    for (let i = 0; i < 30; i++) {
      btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    }
    // 虚拟模式行恒渲染在嵌套 vlist 的内层 shadow（与 portal 无关）：activedescendant IDREF
    // 跨 shadow 不被 AT 解析，写了即悬空引用——一律不写，高亮播报走 live region
    expect(btn.getAttribute('aria-activedescendant')).toBeNull()
    const vp = vlistOf(el).shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(vp.scrollTop).toBe(828)
    // happy-dom 不自动触发 scroll：手动派发后窗口重算，高亮项应在窗口内
    vp.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const active = virtualRows(el).find((r) => r.classList.contains('active'))
    expect(active?.getAttribute('data-index')).toBe('30')
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['n29'])
  })

  it('virtual：展开/收起重算可见列表', () => {
    const el = mount({ multiple: '', virtual: '', expanded: '["root"]', options: BIG })
    trigger(el).click()
    expect(virtualRows(el)[0]!.getAttribute('data-index')).toBe('0')
    // 收起 root → 可见行只剩 root
    virtualRows(el)[0]!
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(virtualRows(el).length).toBe(1)
    // 再展开 → 恢复窗口渲染
    virtualRows(el)[0]!
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(virtualRows(el).length).toBe(12)
  })

  // child 策略下勾选 root 要对 10000 个叶子做级联闭包/翻转/策略导出，再把 10000 项 JSON 写回
  // value 触发重渲染：单跑实测 ≈0.8s，但全量 `pnpm test` 高负载并行时实测被顶到 ≈2.7s（≈3.3x），
  // 曾一次越过默认 5s testTimeout 把用例拖红。取 15s（≈负载实测 5.5x）：负载敏感但只在真正卡死时才失败；
  // 不降全局 testTimeout——那会同时掩盖其它文件的真实卡死。
  it('virtual + child 策略：勾选父级 value 只含叶子', () => {
    const el = mount({
      multiple: '',
      'check-strategy': 'child',
      virtual: '',
      expanded: '["root"]',
      options: BIG,
    })
    trigger(el).click()
    virtualRows(el)[0]!.click() // 勾选 root
    const value = JSON.parse(el.getAttribute('value') ?? '[]')
    expect(value.length).toBe(10000)
    expect(value[0]).toBe('n0')
    expect(value[9999]).toBe('n9999')
  }, 15_000)

  it('virtual + filterable：过滤结果进虚拟列表渲染', () => {
    const el = mount({ filterable: '', virtual: '', expanded: '[]', options: BIG })
    trigger(el).click()
    const input = el.shadowRoot!.querySelector('input.search-input') as HTMLInputElement
    input.value = '节点 9999'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const labels = virtualRows(el).map((r) => r.querySelector('.label')?.textContent ?? '')
    expect(labels.join('|')).toBe('root|节点 9999')
  })
})

// ===== 虚拟模式活动项读屏通道：vlist 内层 shadow 跨树，aria-activedescendant 不被 AT 解析 →
// 与 trigger 同树的常驻 live region 播报（对齐 combobox/select 族同款机制） =====
describe('OASTreeSelect 虚拟模式活动项 live region 播报', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const VIRTUAL_OPTIONS = JSON.stringify([
    {
      label: '根',
      value: 'root',
      children: Array.from({ length: 50 }, (_, i) => ({ label: `节点 ${i}`, value: `n${i}` })),
    },
  ])

  const liveOf = (el: OASTreeSelect): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>('.a11y-live')

  it('virtual：展开即写 shadow 内 live region（role=status/polite/atomic + 当前高亮项 N 之 M）', () => {
    const el = mount({ virtual: '', expanded: '["root"]', options: VIRTUAL_OPTIONS })
    trigger(el).click()
    const live = liveOf(el)
    expect(live, 'shadow 内常驻 live region（与 trigger 同树，AT 必达）').toBeInstanceOf(HTMLElement)
    expect(live!.getAttribute('role')).toBe('status')
    expect(live!.getAttribute('aria-live')).toBe('polite')
    expect(live!.getAttribute('aria-atomic'), '整体替换 → 连按时可被打断重读').toBe('true')
    expect(live!.textContent, '展开即播报当前高亮项（高亮定位到首项）').toBe('根，1 之 51')
  })

  it('virtual：方向键移动高亮后 live region 更新为新 label（N 之 M 跟随）', () => {
    const el = mount({ virtual: '', expanded: '["root"]', options: VIRTUAL_OPTIONS })
    trigger(el).click()
    const live = liveOf(el)!
    expect(live.textContent, '展开即播报当前高亮项').toBe('根，1 之 51')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '活动项文本 + N 之 M（i18n option.announce）').toBe('节点 0，2 之 51')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
    expect(live.textContent, '反向移动同样播报').toBe('根，1 之 51')
  })

  it('virtual：同文案重复（单选项回绕）先清空再下一拍写回——内容变化真实发生', async () => {
    const el = mount({ virtual: '', options: JSON.stringify([{ label: '根', value: 'root' }]) })
    trigger(el).click() // 仅 1 个可见节点：↓ 回绕到自身 → 同文案
    const live = liveOf(el)!
    expect(live.textContent, '展开即播报当前高亮项').toBe('根，1 之 1')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '同步清空制造内容变化').toBe('')
    await Promise.resolve()
    expect(live.textContent, '下一拍写回（同文案也播报）').toBe('根，1 之 1')
  })

  it('virtual + loading：异步选项晚于展开到达时补播一次（每展开周期不重复）', () => {
    const el = mount({ virtual: '', loading: '', expanded: '["root"]', options: '[]' })
    trigger(el).click() // loading 占位：vlist 隐藏，无活动项可播报
    const live = liveOf(el)!
    expect(live.textContent, 'loading 占位期不播报').toBe('')
    // 宿主数据到达：移除 loading + 喂入选项
    el.removeAttribute('loading')
    el.setAttribute('options', VIRTUAL_OPTIONS)
    expect(live.textContent, '数据到达补播当前高亮项').toBe('根，1 之 51')
    // 同展开周期内后续属性变化不重复播报：同文案重播会走「同步清空」路径（textContent 瞬时为空），
    // 同步读仍为完整文案即证明未重写
    el.setAttribute('value', 'root')
    expect(live.textContent, '每展开周期只播一次（未被重写清空）').toBe('根，1 之 51')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '移动播报不受已播报标记影响').toBe('节点 0，2 之 51')
  })

  it('virtual + portal=on：live region 常驻组件自身 shadow（不随面板搬移），展开仍播报', () => {
    const el = mount({ portal: 'on', virtual: '', expanded: '["root"]', options: VIRTUAL_OPTIONS })
    trigger(el).click()
    expect((el as unknown as { portalSession?: unknown }).portalSession, 'portal 会话已建立').toBeInstanceOf(Object)
    expect(liveOf(el)?.textContent ?? '', '播报器不在被搬移的面板内，与 trigger 同树必达').toBe('根，1 之 51')
  })

  it('virtual + portal=off：同样不写 activedescendant（行恒在 vlist 内层 shadow，与 portal 无关），播报走 live region', () => {
    const el = mount({ virtual: '', expanded: '["root"]', options: VIRTUAL_OPTIONS }) // mount 默认 portal=off
    trigger(el).click()
    expect((el as unknown as { portalSession?: unknown }).portalSession, '前置：portal=off 无会话').toBeNull()
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(
      trigger(el).getAttribute('aria-activedescendant'),
      '虚拟承载时不写跨 vlist 内层 shadow 的悬空 IDREF（axe aria-valid-attr-value 实抓）',
    ).toBeNull()
    expect(liveOf(el)?.textContent ?? '', '高亮播报改走 live region（与 trigger 同树必达）').toBe('节点 0，2 之 51')
  })

  it('关闭面板即同步清空 live region（播报通道随面板关闭终结）', async () => {
    const el = mount({ virtual: '', expanded: '["root"]', options: VIRTUAL_OPTIONS })
    trigger(el).click()
    const live = liveOf(el)!
    expect(live.textContent, '展开即播报').toBe('根，1 之 51')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(trigger(el).getAttribute('aria-expanded'), '面板已关闭').toBe('false')
    expect(live.textContent, '关闭同步清空（面板已关，live region 无内容可播）').toBe('')
    await Promise.resolve()
    expect(live.textContent, '微任务检查点后仍为空').toBe('')
  })

  // 关闭态守卫：焦点在 trigger 的 Esc 不消费（不 preventDefault、不派发事件），
  // 让 Esc 正常传给底层 modal/drawer（防吞 Esc 回归）。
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
  it('开态搜索框 Esc 关闭并消费（stopPropagation：文档级监听不再收到）', () => {
    const el = mount({ searchable: '' })
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded'), '前置：展开').toBe('true')
    const search = el.shadowRoot!.querySelector<HTMLInputElement>('.search-input')!
    search.focus()

    const docSaw: KeyboardEvent[] = []
    const spy = (e: KeyboardEvent): void => {
      docSaw.push(e)
    }
    document.addEventListener('keydown', spy)
    try {
      const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true })
      search.dispatchEvent(e)
      expect(trigger(el).getAttribute('aria-expanded'), 'Esc 收起面板').toBe('false')
      expect(e.defaultPrevented, '真实收起时 preventDefault').toBe(true)
      expect(docSaw, 'stopPropagation：文档级监听不再收到').toEqual([])
    } finally {
      document.removeEventListener('keydown', spy)
    }
  })

  it('同文案在途写回微任务遇同步关闭：不幽灵写回', async () => {
    const el = mount({ virtual: '', options: JSON.stringify([{ label: '根', value: 'root' }]) })
    trigger(el).click()
    const live = liveOf(el)!
    expect(live.textContent, '展开即播报').toBe('根，1 之 1')
    // ↓ 回绕到自身 → 同文案分支：同步清空 + 微任务写回在途
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(live.textContent, '前置：同文案同步清空已在途').toBe('')
    // 写回微任务尚未执行即同步关闭面板
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await Promise.resolve()
    expect(live.textContent, '关闭作废在途写回（微任务后无幽灵播报文案）').toBe('')
  })

  it('非 virtual：不写 live region 且 activedescendant 保留（非虚拟非 portal 行为不回归）', () => {
    const el = mount({ options: OPTIONS }) // mount 默认 portal=off：行与 trigger 同树
    trigger(el).click()
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(trigger(el).getAttribute('aria-activedescendant'), '非虚拟非 portal 保留 activedescendant').toMatch(
      /^tree-opt-\d+$/,
    )
    expect(liveOf(el)?.textContent ?? '', '非虚拟不写 live region（同树 activedescendant 已可读，避免重复播报）').toBe(
      '',
    )
  })

  it('非 virtual + portal=on：展开即播报当前高亮项，方向键同步刷新（此前 IDREF 与播报双静默）', () => {
    const el = mount({ portal: 'on', options: OPTIONS })
    trigger(el).click()
    expect((el as unknown as { portalSession?: unknown }).portalSession, 'portal 会话已建立').toBeInstanceOf(Object)
    const live = liveOf(el)
    expect(
      live?.textContent ?? '',
      '展开即播报（portal 态不写 activedescendant 且此前无 live 通道，读屏完全静默）',
    ).toContain('前端')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(liveOf(el)?.textContent ?? '', '方向键播报跟随高亮移动').toContain('后端')
    expect(
      trigger(el).getAttribute('aria-activedescendant'),
      'portal 态不写跨树 IDREF（节点行已搬入 body 级宿主 shadow）',
    ).toBeNull()
  })

  it('非 virtual + portal=on + loading 空数据：无实际节点行，不写 IDREF 也不播报', () => {
    const el = mount({ portal: 'on', loading: '', options: '[]' })
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-activedescendant'), '无行不写 IDREF').toBeNull()
    expect(liveOf(el)?.textContent ?? '', '空态无高亮项不播报（IDREF/播报都不得指向不存在的内容）').toBe('')
  })

  it('virtual + filterable：过滤收缩夹取高亮后 live region 刷新，无匹配清空防残留', () => {
    const el = mount({ virtual: '', filterable: '', expanded: '["root"]', options: VIRTUAL_OPTIONS })
    trigger(el).click()
    const live = liveOf(el)!
    expect(live.textContent, '前置：展开即播报全量首项').toBe('根，1 之 51')
    const search = el.shadowRoot!.querySelector<HTMLInputElement>('.search-input')!
    search.value = '节点 1'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    // 匹配「节点 1 / 节点 10~19」共 11 项 + 保留的祖先行「根」= 12 项可见；
    // 高亮定位到首个命中节点（祖先行只是过滤上下文，不抢高亮），播报刷新为子集口径
    expect(live.textContent, '过滤收缩后播报刷新（不残留已过滤掉的旧项口径）').toContain('节点 1')
    expect(live.textContent, 'N 之 M 随过滤子集更新（首个命中节点在保留祖先行之后）').toContain('2 之 12')
    search.value = '绝不存在的词'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    expect(live.textContent, '过滤无匹配清空播报（防残留旧项文案误导读屏用户）').toBe('')
  })
})

describe('OASTreeSelect focus 委托', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('host.focus() 委托到 shadow 内 trigger', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    document.body.appendChild(el)
    el.focus()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('button[part="trigger"]'))
  })
})

describe('OASTreeSelect 触摸目标（coarse pointer 抬升）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('coarse pointer 媒体查询进样式表，node 最小高度走 --oas-touch-target-min（默认 44px）', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
  })
})

describe('OASTreeSelect 移动端底部抽屉（bottom-sheet 接入）', () => {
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

  function sheet(el: OASTreeSelect): HTMLElement {
    return el.shadowRoot!.querySelector('oas-bottom-sheet')!
  }

  function dropdown(el: OASTreeSelect): HTMLElement {
    return el.shadowRoot!.querySelector('.dropdown')!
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
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true')
    expect(sheet(el).hasAttribute('open')).toBe(true)
    // oas-close（下滑/backdrop/Esc 由 bottom-sheet 派发）→ 组件同步收起
    sheet(el).dispatchEvent(new Event('oas-close'))
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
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

describe('OASTreeSelect form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** happy-dom 不支持 attachInternals → 替身注入验证 plumbing；真实原生关联走浏览器 e2e */
  const fakeInternals = (el: OASTreeSelect) => {
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    return fake
  }

  const byLabelSafe = (el: OASTreeSelect, label: string): HTMLElement | undefined =>
    [...el.shadowRoot!.querySelectorAll('.node')].find((n) => n.textContent?.includes(label)) as HTMLElement | undefined

  /** 展开 前端→框架 并点击 React 叶子（幂等：已展开时不重复点击 toggle 防误折叠） */
  const pickReact = (el: OASTreeSelect): void => {
    trigger(el).click()
    if (!byLabelSafe(el, 'React')) {
      if (!byLabelSafe(el, '框架')) {
        byLabel(el, '前端')
          .querySelector('.toggle')!
          .dispatchEvent(new MouseEvent('click', { bubbles: true }))
      }
      byLabel(el, '框架')
        .querySelector('.toggle')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    }
    byLabel(el, 'React').click()
  }

  it('静态声明 formAssociated = true；required/name 进入 observedAttributes；无 ElementInternals 环境降级', () => {
    expect((OASTreeSelect as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    expect(OASTreeSelect.observedAttributes).toEqual(expect.arrayContaining(['required', 'name']))
    const el = mount({})
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('单选提交选中节点值；无选中提交 null', () => {
    const el = mount({ name: 'region' })
    const fake = fakeInternals(el)
    pickReact(el)
    expect(fake.setFormValue).toHaveBeenLastCalledWith('react')
  })

  it('多选提交同名多条 FormData（entries 与选中一致）；清空提交 null', () => {
    const el = mount({ name: 'region', multiple: '', clearable: '' })
    const fake = fakeInternals(el)
    // 选不同子树的叶子，避免级联收敛把父节点并入（all 策略：子全选 → 父入值）
    pickReact(el)
    byLabel(el, '样式').click()
    const last = fake.setFormValue.mock.calls.at(-1)?.[0]
    expect(last).toBeInstanceOf(FormData)
    expect((last as FormData).getAll('region')).toEqual(['react', 'css'])
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear"], .clear-btn')!.click()
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('受控 value 写入同步（单/多）', () => {
    const el = mount({ name: 'region' })
    const fake = fakeInternals(el)
    el.setAttribute('value', 'css')
    expect(fake.setFormValue).toHaveBeenLastCalledWith('css')
    el.setAttribute('multiple', '')
    el.setAttribute('value', '["react","vue"]')
    const last = fake.setFormValue.mock.calls.at(-1)?.[0]
    expect((last as FormData).getAll('region')).toEqual(['react', 'vue'])
  })

  it('formResetCallback：用户选过后恢复初始基线（空），不派发事件；受控写入刷新基线', () => {
    const el = mount({ name: 'region' })
    const fake = fakeInternals(el)
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    pickReact(el)
    expect(el.getAttribute('value')).toBe('react')
    el.formResetCallback()
    expect(el.hasAttribute('value')).toBe(false)
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
    expect(changes, 'reset 不派发 oas-change').toBe(1)

    // 受控写入建立新基线后：用户再选 → reset 回受控值
    el.setAttribute('value', 'css')
    pickReact(el)
    expect(el.getAttribute('value')).toBe('react')
    el.formResetCallback()
    expect(el.getAttribute('value')).toBe('css')
  })

  it('required：无选中 valueMissing（message 非空），选中后恢复合法', () => {
    const el = mount({ name: 'region', required: '' })
    const fake = fakeInternals(el)
    el.setAttribute('size', 'small') // 触发 update → 校验链同步
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    pickReact(el)
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount({})
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(trigger(el).disabled).toBe(true)
    el.formDisabledCallback(false)
    expect(trigger(el).disabled).toBe(false)
  })

  it('label 点击（派到宿主的 click）聚焦触发器 button；focus() 转递', () => {
    const el = mount({})
    const spy = vi.spyOn(trigger(el), 'focus')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockClear()
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

// ---- 能力缺口 P2：tree-select input-value / label-in-value / suffix-icon ----

describe('OASTreeSelect 长尾组（能力缺口 P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function appendSlot(el: OASTreeSelect, slot: string, html: string): void {
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', slot)
    tpl.innerHTML = html
    el.appendChild(tpl)
  }

  function typeQuery(el: OASTreeSelect, v: string): void {
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input.search-input')!
    input.value = v
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  it('input-value / label-in-value 进入 observedAttributes', () => {
    const attrs = OASTreeSelect.observedAttributes
    expect(attrs).toContain('input-value')
    expect(attrs).toContain('label-in-value')
  })

  it('input-value 预设：展开后搜索框带初始值并参与过滤', () => {
    const el = mount({ filterable: '', 'input-value': '框架' })
    trigger(el).click()
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('input.search-input')!.value).toBe('框架')
    // 宽松过滤：命中节点 + 祖先 + 全部后代可见
    expect(rowLabels(el)).toBe('前端|框架|React|Vue')
  })

  it('输入写回 input-value 属性并派发 oas-input-value-change', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    const events: string[] = []
    el.addEventListener('oas-input-value-change', (e: Event) => events.push((e as CustomEvent).detail.value))
    typeQuery(el, 're')
    expect(el.getAttribute('input-value')).toBe('re')
    expect(events).toEqual(['re'])
  })

  it('展开中外部改 input-value：搜索框同步且树重过滤', () => {
    const el = mount({ filterable: '' })
    trigger(el).click()
    el.setAttribute('input-value', '样式')
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('input.search-input')!.value).toBe('样式')
    expect(rowLabels(el)).toBe('前端|样式')
  })

  it('filterable 默认选中后清空搜索词，input-value 属性同步清空；reserve-keyword 保留', () => {
    const clear = mount({ filterable: '', multiple: '' })
    trigger(clear).click()
    typeQuery(clear, 're')
    byLabel(clear, 'React').click()
    expect(clear.shadowRoot!.querySelector<HTMLInputElement>('input.search-input')!.value).toBe('')
    expect(clear.getAttribute('input-value')).toBe('')

    const keep = mount({ filterable: '', multiple: '', 'reserve-keyword': '' })
    trigger(keep).click()
    typeQuery(keep, 're')
    byLabel(keep, 'React').click()
    expect(keep.shadowRoot!.querySelector<HTMLInputElement>('input.search-input')!.value).toBe('re')
    expect(keep.getAttribute('input-value')).toBe('re')
  })

  it('label-in-value 单选：value 携 { value, label }，oas-change detail 同形', () => {
    const el = mount({ 'label-in-value': '', value: '{"value":"react","label":"React"}' })
    expect(trigger(el).textContent).toContain('React')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    trigger(el).click()
    // 展开 前端 后点击 样式 叶子
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    byLabel(el, '样式').click()
    expect(el.getAttribute('value')).toBe('{"value":"css","label":"样式"}')
    expect(detail).toEqual({ value: { value: 'css', label: '样式' }, labels: ['样式'] })
  })

  it('label-in-value 多选：value 为对象数组，oas-change detail 同形', () => {
    const el = mount({
      'label-in-value': '',
      multiple: '',
      'default-expand-all': '',
      value: '[{"value":"react","label":"React"}]',
    })
    expect(el.shadowRoot!.querySelector('.chip')!.textContent).toContain('React')
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    trigger(el).click()
    byLabel(el, '样式').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([
      { value: 'react', label: 'React' },
      { value: 'css', label: '样式' },
    ])
    expect(detail).toEqual({
      value: [
        { value: 'react', label: 'React' },
        { value: 'css', label: '样式' },
      ],
      labels: ['React', '样式'],
    })
  })

  it('label-in-value 树外值：预设对象 label 兜底回显', () => {
    const el = mount({ 'label-in-value': '', value: '{"value":"zz","label":"外部节点"}' })
    expect(trigger(el).textContent).toContain('外部节点')
  })

  it('template[slot="suffix-icon"] 替换默认 chevron', () => {
    const el = new OASTreeSelect()
    el.setAttribute('portal', 'off')
    el.setAttribute('options', OPTIONS)
    appendSlot(el, 'suffix-icon', '<i class="my-ic">?</i>')
    document.body.appendChild(el)
    const box = trigger(el).querySelector<HTMLElement>('.suffix-icon')!
    expect(box.hidden).toBe(false)
    expect(box.querySelectorAll('.my-ic').length).toBe(1)
    expect(trigger(el).querySelector('.chevron')!.hasAttribute('hidden')).toBe(true)
  })
})

describe('OASTreeSelect value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 返回当前值（等价 getFormValue 语义）：单选初值 + 点选后新值；多选解析数组', () => {
    const el = mount({ value: 'fe' })
    expect(el.value).toBe('fe')
    trigger(el).click()
    // 展开「前端」后点选子节点「样式」（照既有单选交互路径）
    byLabel(el, '前端')
      .querySelector('.toggle')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const cssNode = [...el.shadowRoot!.querySelectorAll('.node')].find((n) =>
      n.textContent?.includes('样式'),
    ) as HTMLElement
    cssNode.click()
    expect(el.getAttribute('value')).toBe('css')
    expect(el.value).toBe('css')

    const multi = mount({ multiple: '', value: '["fe","be"]' })
    expect(multi.value).toEqual(['fe', 'be'])
    const empty = mount()
    expect(empty.value).toBe('')
  })

  it('set value 写受控属性并回显 label（单选字符串/多选 JSON 数组），零事件', () => {
    const el = mount({ value: 'fe' })
    let fired = 0
    el.addEventListener('oas-change', () => fired++)
    el.value = 'react'
    expect(el.getAttribute('value')).toBe('react')
    expect(trigger(el).textContent).toContain('React')
    expect(el.value).toBe('react')

    const multi = mount({ multiple: '', value: '[]' })
    multi.value = ['fe', 'be']
    expect(multi.getAttribute('value')).toBe('["fe","be"]')
    expect(multi.value).toEqual(['fe', 'be'])
    expect(fired).toBe(0)
  })

  it('set value 清空（null / 空串）移除属性；单选传数组取首项（不强猜语义）', () => {
    const el = mount({ value: 'fe' })
    el.value = null
    expect(el.hasAttribute('value')).toBe(false)
    expect(el.value).toBe('')
    expect(trigger(el).textContent).not.toContain('前端')
    el.value = ['react']
    expect(el.getAttribute('value')).toBe('react')
    expect(el.value).toBe('react')
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')
    expect(desc).toBeDefined()
    expect(typeof desc!.get).toBe('function')
    expect(typeof desc!.set).toBe('function')
    el.value = 'react'
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })

  it('多选 value property 接受 JSON 字符串：解析为数组、不双重编码、chip 非 JSON 串', () => {
    const el = mount({ multiple: '', value: '[]' })
    el.value = '["fe","be"]'
    expect(el.getAttribute('value')).toBe('["fe","be"]')
    expect(el.value).toEqual(['fe', 'be'])
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')].map((n) => n.textContent?.trim() ?? '')
    expect(chips).toHaveLength(2)
    expect(chips.join('|')).not.toContain('[')
    expect(chips.join('|')).not.toContain('"')
  })

  it('多选 value property 接受统计嵌套对象（label-in-value）：提升 value 并回填 label', () => {
    const el = mount({ multiple: '', 'label-in-value': '', value: '[]' })
    el.value = '[{"value":"react","label":"乱写"}]'
    expect(el.value).toEqual(['react'])
    expect(el.getAttribute('value')).toBe('[{"value":"react","label":"React"}]')
    expect(el.shadowRoot!.querySelector('.chip')!.textContent).toContain('React')
  })

  it('多选 value property 非法 JSON：按单值处理、不抛、不双重编码', () => {
    const el = mount({ multiple: '', value: '[]' })
    expect(() => {
      el.value = '{bad-value'
    }).not.toThrow()
    expect(el.getAttribute('value')).toBe('["{bad-value"]')
    expect(el.value).toEqual(['{bad-value'])
  })

  it('单选 value property 语义不变：字符串即值，数组取首项', () => {
    const el = mount({ value: 'fe' })
    el.value = 'react'
    expect(el.getAttribute('value')).toBe('react')
    expect(el.value).toBe('react')
    el.value = ['vue']
    expect(el.getAttribute('value')).toBe('vue')
    expect(el.value).toBe('vue')
  })

  it('数字 ID 兜底：property 字符串里的数字项 String() 归一，与树内字符串值通道匹配', () => {
    // 框架把静态数字数组 value attribute 写成 property 字符串的 SPA 场景：
    // 数字 ID 直接丢弃会让选中态丢失，String() 归一后与树内字符串节点值匹配
    const el = mount({ multiple: '', value: '[]' })
    el.value = '[1,2]'
    expect(el.getAttribute('value')).toBe('["1","2"]')
    expect(el.value).toEqual(['1', '2'])
    // 树内没有数字 ID 对应节点时按树外值保留 chip 原文（不变成空白；textContent 含移除按钮 ×）
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')].map((n) => n.textContent?.trim() ?? '')
    expect(chips).toEqual(['1×', '2×'])
  })

  it('数字 ID 兜底：单选数字值 String() 归一；对象数字 value 保留 label', () => {
    const single = mount({ value: 'fe' })
    single.value = 42 as unknown as string
    expect(single.getAttribute('value')).toBe('42')
    expect(single.value).toBe('42')

    // label-in-value 对象形态：value 为数字时同样 String()，label 保留供回显
    const lv = mount({ multiple: '', 'label-in-value': '', value: '[]' })
    lv.value = '[{"value":999,"label":"树外数字"}]'
    expect(JSON.parse(lv.getAttribute('value') ?? '[]')).toEqual([{ value: '999', label: '树外数字' }])
    expect(lv.shadowRoot!.querySelector('.chip')!.textContent).toContain('树外数字')
  })

  it('label-in-value 单选 property 对象字符串：解析对象、不双重编码、trigger 回显 label', () => {
    const el = mount({ 'label-in-value': '' })
    el.value = '{"value":"react","label":"React"}'
    expect(el.getAttribute('value')).toBe('{"value":"react","label":"React"}')
    expect(el.value).toBe('react')
    expect(trigger(el).textContent).toContain('React')
    expect(trigger(el).textContent).not.toContain('"value"')
  })

  it('label-in-value 多选 property 对象数组：树外对象 label 保留回显，树内 label 用节点文案', () => {
    const el = mount({ multiple: '', 'label-in-value': '' })
    el.value = '[{"value":"ghost","label":"外部节点"},{"value":"react","label":"乱写"}]'
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([
      { value: 'ghost', label: '外部节点' },
      { value: 'react', label: 'React' },
    ])
    expect(el.value).toEqual(['ghost', 'react'])
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')].map((n) => (n.textContent ?? '').trim())
    expect(
      chips.some((t) => t.includes('外部节点')),
      '树外对象 label 应回显',
    ).toBe(true)
    expect(
      chips.some((t) => t.includes('React')),
      '树内值回显节点 label',
    ).toBe(true)
  })

  it('label-in-value 多选 property 正常 JSON 字符串：解析数组、不双重编码', () => {
    const el = mount({ multiple: '', 'label-in-value': '' })
    el.value = '["fe","be"]'
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual([
      { value: 'fe', label: '前端' },
      { value: 'be', label: '后端' },
    ])
    expect(el.value).toEqual(['fe', 'be'])
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（labelInValue → labelInValueOn / checkStrategy → checkStrategyValue /
// checkStrictly → checkStrictlyOn）。
describe('OASTreeSelect 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 labelInValue / checkStrategy / checkStrictly 后勾选提交路径不抛错', () => {
    const el = mount({ multiple: '', 'label-in-value': '', 'check-strategy': 'parent' })
    const rec = el as unknown as Record<string, unknown>
    rec.labelInValue = true
    rec.checkStrategy = 'child'
    rec.checkStrictly = true
    expect(() => {
      el.setAttribute('label-in-value', '')
      el.setAttribute('check-strategy', 'parent')
    }).not.toThrow()
    trigger(el).click()
    expect(() => byLabel(el, '前端').click()).not.toThrow()
    expect(el.getAttribute('value')).toContain('fe')
  })
})

// ===== 数字 id 节点回归（parseOptions/idOf 与 value 通道同一 String() 口径） =====
//
// 机制：树数据 id 常为数字（后端主键），组件值通道统一为字符串——parseOptions 曾按
// `typeof value !== 'string'` 把数字 id 节点整体丢弃，idOf 对数字返回 ''，与 value 通道
// 的数字 String() 归一承诺矛盾（值进得来、节点却不存在）。
describe('OASTreeSelect 数字 id 节点（与 value 通道口径一致）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const NUM_OPTIONS = JSON.stringify([
    { label: '数字节点', value: 42 },
    { label: '字符串节点', value: 'str' },
  ])

  it('options 混合数字/字符串 id：数字节点渲染（不丢弃），点击选中写回字符串值并回显', () => {
    const el = mount({ options: NUM_OPTIONS })
    trigger(el).click()
    expect(nodes(el).length, '数字 id 节点不能被 parseOptions 丢弃').toBe(2)
    byLabel(el, '数字节点').click()
    expect(el.getAttribute('value')).toBe('42')
    expect(trigger(el).textContent).toContain('数字节点')
  })

  it('多选数字 id 预设 value：数字节点勾选 chip 回显节点 label', () => {
    const el = mount({ multiple: '', value: '[42,"str"]', options: NUM_OPTIONS })
    const chips = [...el.shadowRoot!.querySelectorAll('.chip:not(.chip-plus)')].map((n) => n.textContent ?? '')
    expect(chips.length).toBe(2)
    expect(chips[0]).toContain('数字节点')
    expect(chips[1]).toContain('字符串节点')
  })

  it('数字 id 父节点可展开、子节点数字 id 可勾选（级联值全部 String() 归一）', () => {
    const el = mount({
      multiple: '',
      'default-expand-all': '',
      options: JSON.stringify([{ label: '数字父级', value: 1, children: [{ label: '数字子级', value: 11 }] }]),
    })
    trigger(el).click()
    expect(rowLabels(el)).toBe('数字父级|数字子级')
    byLabel(el, '数字子级').click()
    expect(JSON.parse(el.getAttribute('value') ?? '[]')).toEqual(['1', '11'])
  })
})

// ---- ：清空按钮键盘可达（Tab 序 + 可读名称 + Enter/Space 清空） ----

describe('OASTreeSelect 清空按钮键盘可达', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('clear-btn 进入 Tab 序（tabIndex 0）、有可读名称、Enter 清空', () => {
    const el = mount({ clearable: '', value: 'vue' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLElement>('.clear-btn')!
    expect(clearBtn.getAttribute('tabindex')).toBe('0')
    expect(clearBtn.tabIndex).toBe(0)
    expect(clearBtn.getAttribute('aria-label')).toBe('清除')
    clearBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(el.getAttribute('value')).toBe('')
    expect(el.shadowRoot!.activeElement, '清空后焦点交还 trigger').toBe(trigger(el))
  })

  it('clear-btn Space 同样清空，且不触发触发器展开', () => {
    const el = mount({ clearable: '', value: 'vue' })
    const clearBtn = el.shadowRoot!.querySelector<HTMLElement>('.clear-btn')!
    clearBtn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
    expect(el.getAttribute('value')).toBe('')
    expect(trigger(el).getAttribute('aria-expanded'), 'Space 不应冒泡成展开').toBe('false')
  })
})

describe('portal 态 activedescendant 通道（防跨树悬空回归）', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('默认 portal=on：展开与键盘导航均不写 activedescendant（防搬移前写后悬空回归）；portal=off 正常写', () => {
    const el = mount({ portal: 'on' })
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded'), '面板已展开（防空展开假绿）').toBe('true')
    expect((el as unknown as { portalSession?: unknown }).portalSession, 'portal 会话已建立').toBeInstanceOf(Object)
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(trigger(el).getAttribute('aria-activedescendant'), 'portal 态不写跨树悬空 IDREF').toBeNull()
    el.remove()

    const off = mount({ portal: 'off' })
    trigger(off).click()
    trigger(off).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(
      trigger(off).getAttribute('aria-activedescendant'),
      'portal=off 原位路径正常写（防恒不写的反向回归）',
    ).toMatch(/^tree-opt-\d+$/)
    off.remove()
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

describe('OASTreeSelect visualViewport offset（可视带推移）', () => {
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
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    trigger(el).click()
    expect(dd.classList.contains('open')).toBe(true)
    // 锚点底 236 + 面板 150 + gap 8 = 394 ≤ 带底 500 → 不翻 top（旧按 380 翻 top 到 42px 带外）
    expect(dd.style.top).toBe('244px')
    expect(dd.style.left, 'left 初值 20 < 带左缘 40 → 夹到 44').toBe('44px')
  })

  it('锚点贴可视带上方：纵向夹到 offsetTop + padding（124px）', () => {
    const el = mount()
    trigger(el).getBoundingClientRect = () => rectOf(100, 20, 200, 36)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    trigger(el).click()
    expect(dd.style.top).toBe('124px')
    expect(dd.style.left).toBe('100px')
  })
})

// ---------------------------------------------------------------------------
// RTL 节点展开钮镜像（对齐 oas-tree 标杆）：RTL 下层级前进方向朝左，`›` 仍朝右即视觉反指示。
// NODE_STYLE 双路注入面板 shadow 与 vlist shadow——两处宿主都不是组件元素，:host([data-rtl])
// 不命中；采用元素级 data-rtl 属性（节点渲染时按 isRtl 打标）+ 后代选择器 .toggle[data-rtl]。
// ---------------------------------------------------------------------------

describe('OASTreeSelect RTL 节点展开钮镜像', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('RTL 下可展开节点 .toggle 带 data-rtl 元素标记；LTR 不带', () => {
    const rtl = mount({ dir: 'rtl' })
    trigger(rtl).click()
    const rtlToggle = rtl.shadowRoot!.querySelector<HTMLElement>('.toggle:not(.leaf)')!
    expect(rtlToggle, '可展开节点存在展开钮').toBeInstanceOf(HTMLElement)
    expect(rtlToggle.hasAttribute('data-rtl'), '展开钮元素级镜像标记在场').toBe(true)
    document.body.innerHTML = ''
    const ltr = mount()
    trigger(ltr).click()
    const ltrToggle = ltr.shadowRoot!.querySelector<HTMLElement>('.toggle:not(.leaf)')!
    expect(ltrToggle.hasAttribute('data-rtl'), 'LTR 不带镜像标记').toBe(false)
  })

  it('CSS 含 .toggle[data-rtl] 镜像规则（折叠朝左、展开态组合旋转朝下；面板 shadow 内生效）', () => {
    const el = mount({ dir: 'rtl' })
    trigger(el).click()
    // NODE_STYLE 随面板模板注入面板所在 shadow——规则文本在该 shadow 的 style 内
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.toggle\[data-rtl\]\s*\{\s*transform:\s*scaleX\(-1\)/)
    expect(css).toMatch(/\.toggle\[data-rtl\]\.open\s*\{\s*transform:\s*scaleX\(-1\)\s*rotate\(90deg\)/)
  })

  it('dir 属性运行时切换即时刷新（observedAttributes 含 dir；开态 update 经 renderTree 重建节点）', () => {
    const el = mount()
    trigger(el).click()
    expect(el.shadowRoot!.querySelector<HTMLElement>('.toggle:not(.leaf)')!.hasAttribute('data-rtl')).toBe(false)
    el.setAttribute('dir', 'rtl')
    expect(
      el.shadowRoot!.querySelector<HTMLElement>('.toggle:not(.leaf)')!.hasAttribute('data-rtl'),
      'dir 切换后重渲即时打标',
    ).toBe(true)
  })

  it('`.toggle` 基础规则声明 direction:ltr + unicode-bidi:isolate（阻断 UA 双向自动镜像）', () => {
    const el = mount({ dir: 'rtl' })
    trigger(el).click()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.toggle\s*\{[^}]*direction:\s*ltr/)
    expect(css).toMatch(/\.toggle\s*\{[^}]*unicode-bidi:\s*isolate/)
  })
})

// ---------------------------------------------------------------------------
// 祖先滚动 / 窗口缩放跟随（window scroll capture + resize）：
// portal 面板 fixed 定位不随 overflow 容器滚动，祖先容器滚动时须按触发器新 rect
// 重算否则脱锚（对齐 date-picker 同名先例；rAF 节流、关闭态零定位计算）。
// ---------------------------------------------------------------------------

describe('OASTreeSelect 视口跟随（window scroll capture + resize）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  const flushRaf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve(undefined)))

  /** mount + 触发器/面板 rect 桩（anchor.top 可变：模拟祖先容器滚动后的视口坐标位移） */
  function mountWithAnchor(anchor: { top: number }): OASTreeSelect {
    const el = mount()
    trigger(el).getBoundingClientRect = () => rectOf(20, anchor.top, 200, 36)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    dd.getBoundingClientRect = () => rectOf(0, 0, 200, 150)
    return el
  }

  it('展开态 window scroll → rAF 重定位按触发器新 rect（祖先滚动不脱锚）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    trigger(el).click()
    expect(dd.classList.contains('open')).toBe(true)
    expect(dd.style.top).toBe('244px')
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '祖先滚动后按新 rect 重算（不脱锚 +70）').toBe('174px')
  })

  it('展开态 window resize 同样驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    trigger(el).click()
    expect(dd.style.top).toBe('244px')
    anchor.top = 160
    window.dispatchEvent(new Event('resize'))
    await flushRaf()
    expect(dd.style.top, '窗口缩放后按新 rect 重算').toBe('204px')
  })

  it('关闭态 window scroll 零重定位（无残留监听副作用）', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    trigger(el).click()
    expect(dd.style.top).toBe('244px')
    trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(dd.classList.contains('open'), '已收起').toBe(false)
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '关闭态滚动不重定位（top 冻结在收起时值）').toBe('244px')
  })

  it('断连摘除跟随、重连恢复：重连后再展开，window scroll 仍驱动重定位', async () => {
    const anchor = { top: 200 }
    const el = mountWithAnchor(anchor)
    const dd = el.shadowRoot!.querySelector<HTMLElement>('.dropdown')!
    trigger(el).click()
    expect(dd.style.top).toBe('244px')
    // 断连：监听随 cleanup 摘除——断连期滚动不改 top
    el.remove()
    anchor.top = 130
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '断连期滚动不驱动（无幽灵监听）').toBe('244px')
    // 重连：绑定恢复（onReconnect 重挂）→ 再展开 → 滚动仍跟随
    document.body.appendChild(el)
    trigger(el).click()
    anchor.top = 130
    trigger(el).click()
    expect(dd.style.top, '重连后展开按当前 rect 重排').toBe('174px')
    anchor.top = 90
    window.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(dd.style.top, '重连后滚动仍跟随（不脱锚）').toBe('134px')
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

describe('OASTreeSelect prefers-reduced-motion 降级', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reduce 下懒加载节点与面板加载转圈停用（静态圆环仍表达加载中）', () => {
    const el = new OASTreeSelect()
    el.setAttribute('loading', '')
    document.body.appendChild(el)
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@keyframes oas-tree-select-spin')
    expect(css).toMatch(/\.toggle-spinner::before\s*\{[^}]*animation:\s*oas-tree-select-spin/)
    expect(css).toMatch(/\.loading-spinner\s*\{[^}]*animation:\s*oas-tree-select-spin/)
    // NODE_STYLE（节点树共享样式，虚拟模式行样式也内插）与主 STYLE 各有一段降级块，
    // 两段合并后须同时覆盖两处 spinner
    const blocks = collectReducedMotionBlocks(css)
    expect(blocks.length, '存在 prefers-reduced-motion: reduce 降级块').toBeGreaterThanOrEqual(1)
    const joined = blocks.join('\n')
    expect(joined).toContain('.toggle-spinner::before')
    expect(joined).toContain('.loading-spinner')
    expect(joined).toMatch(/animation:\s*none/)
  })
})

describe('Esc capture 补听（T81：WebKit/Safari 点击 trigger 不移动焦点，Esc 悬空回归）', () => {
  /** 非受控真实展开（点击 trigger → openState=true → capture 补听挂载，对齐 WebKit 实际场景） */
  function expand(el: OASTreeSelect): void {
    trigger(el).click()
    expect(trigger(el).getAttribute('aria-expanded'), '前置：非受控展开').toBe('true')
  }

  it('焦点在组件外（body target）：capture 关闭面板 + 消费事件 + 焦点归还 trigger', () => {
    const el = mount()
    expand(el)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented, 'capture 补听必须消费 Esc（防穿透到底层 modal）').toBe(true)
    expect(trigger(el).getAttribute('aria-expanded'), '面板真实关闭').toBe('false')
    const ae = document.activeElement
    expect(ae === trigger(el) || ae === el, '焦点归还触发器').toBe(true)
  })

  it('焦点在组件内（trigger target）：交本地通道处置（capture 不抢，本地仍能关闭）', () => {
    const el = mount()
    expand(el)
    const btn = trigger(el)
    btn.focus()
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(trigger(el).getAttribute('aria-expanded'), '本地 Esc 关闭').toBe('false')
  })

  it('IME 组合态 Esc 不关闭不消费（取消组词语义，对齐本地 Esc 分支）', () => {
    const el = mount()
    expand(el)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    document.body.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '组合期面板保持').toBe('true')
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
    expect(trigger(el).getAttribute('aria-expanded'), '面板保持展开').toBe('true')
  })

  it('Tab 分支不回归：焦点在 body 派发 Tab 仍收面板', () => {
    const el = mount()
    expand(el)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(trigger(el).getAttribute('aria-expanded')).toBe('false')
  })

  it('焦点被其他可聚焦元素接管时不消费 Esc（T81 回归：后开上层浮层抢焦点场景）', () => {
    const el = mount()
    expand(el)
    expect(trigger(el).getAttribute('aria-expanded'), '前置：非受控展开').toBe('true')

    // 模拟上层浮层/其他可聚焦元素接管焦点（modal B 打开后聚焦自身 dialog）
    const other = document.createElement('button')
    other.textContent = '上层浮层'
    document.body.appendChild(other)
    other.focus()
    expect(document.activeElement, '前置：焦点已被接管').toBe(other)
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented, '焦点已被接管：不消费 Esc（交由 overlay-stack/宿主处理）').toBe(false)
    expect(trigger(el).getAttribute('aria-expanded'), '面板保持展开').toBe('true')
    expect(document.activeElement, '焦点不抢回 trigger').toBe(other)
  })
})

describe('size 别名等价（tree-select）', () => {
  it('sm/md/lg 与 small/medium/large 映射相同宿主档位', () => {
    const sm = mount({ size: 'sm' })
    expect(sm.getAttribute('data-size')).toBe('small')
    const lg = mount({ size: 'lg' })
    expect(lg.getAttribute('data-size')).toBe('large')
    const md = mount({ size: 'md' })
    expect(md.hasAttribute('data-size')).toBe(false)
    sm.remove()
    lg.remove()
    md.remove()
  })
})
