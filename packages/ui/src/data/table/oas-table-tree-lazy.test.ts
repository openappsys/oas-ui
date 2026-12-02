import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'

/**
 * 树形懒加载（T24-②，client 形态）组件层单测：
 *
 * 行元数据 `hasChildren: true`（无 children 数组）= 子节点未装载的懒加载父行：
 * - 渲染展开钮（此前仅 windowed 切片认 hasChildren，client 忽略）；
 * - 点击展开 → 本地写 expanded（client 语义）+ 派发 oas-expand（detail 增加 `lazy: true`
 *   标识「子节点需按需取数」）+ 父行下方渲染加载占位行（part="lazy-row"）；
 * - 宿主监听 oas-expand 取数、把 children 挂回 data 回写 → 占位行被真实子行替换，
 *   后续展开/收起事件不再带 lazy；
 * - 失败/取消路径：宿主回写数据时移除 hasChildren（或写空 children + 无 hasChildren）→
   该行变叶子（展开钮消失）；宿主也可回写 expanded 收起。
 *
 * 守卫：windowed × hasChildren 是既有宿主控制通道（懒装载由宿主回填平铺切片）——
 * 不渲染本地占位行、本地不写 expanded，与既有 windowed 树形契约逐字节一致。
 * 虚拟模式窗口切片渲染路径不注入占位行（定高窗口几何契约；子行回填后直接渲染）。
 */

function mountLazy(attrs: Record<string, string> = {}, data?: unknown[]): OASTable {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'name', title: '组织' },
      { key: 'city', title: '城市' },
    ]),
  )
  el.setAttribute(
    'data',
    JSON.stringify(
      data ?? [
        { key: 'p', name: '研发部', city: '', hasChildren: true },
        { key: 'q', name: '市场部', city: '上海' },
      ],
    ),
  )
  document.body.appendChild(el)
  return el
}

describe('OASTable 树形懒加载（client × hasChildren）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('hasChildren 行渲染展开钮（client 此前忽略该元数据）', () => {
    const el = mountLazy()
    const toggles = el.shadowRoot!.querySelectorAll('tr.row button.toggle')
    expect(toggles.length, '懒加载父行 + 无元数据的叶子行：只前者有展开钮').toBe(1)
    const btn = toggles[0]!
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    // 元数据行不渲染占位行（折叠态）
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')).toBeNull()
  })

  it('点击展开：expanded 写入 + oas-expand detail 带 lazy:true + 占位行出现（aria-busy）', () => {
    const el = mountLazy()
    let detail: unknown
    el.addEventListener('oas-expand', (e: Event) => (detail = (e as CustomEvent).detail))
    const btn = el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!
    btn.click()
    expect(el.getAttribute('expanded')).toBe('p')
    expect(detail).toEqual({ key: 'p', expanded: true, lazy: true })
    const lazyTr = el.shadowRoot!.querySelector('tr[part="lazy-row"]') as HTMLElement | null
    expect(lazyTr?.getAttribute('aria-busy'), '等待回填期间渲染加载占位行').toBe('true')
    expect(lazyTr!.getAttribute('aria-busy')).toBe('true')
    expect(lazyTr!.textContent).toContain('加载中')
  })

  it('宿主回填 children 后：占位行被真实子行替换；后续切换不再带 lazy', () => {
    const el = mountLazy()
    el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')?.getAttribute('aria-busy')).toBe('true')
    const details: Array<{ key: string; expanded: boolean; lazy?: boolean }> = []
    el.addEventListener('oas-expand', (e: Event) => details.push((e as CustomEvent).detail))
    // 宿主取数回填：children 挂回数据行（保留 hasChildren 亦可，children 优先）
    el.setAttribute(
      'data',
      JSON.stringify([
        {
          key: 'p',
          name: '研发部',
          city: '',
          children: [
            { key: 'p1', name: '前端组', city: '北京' },
            { key: 'p2', name: '后端组', city: '深圳' },
          ],
        },
        { key: 'q', name: '市场部', city: '上海' },
      ]),
    )
    const lazyTr = el.shadowRoot!.querySelector('tr[part="lazy-row"]')
    expect(lazyTr, '回填后占位行消失').toBeNull()
    const texts = el.shadowRoot!.textContent ?? ''
    expect(texts).toContain('前端组')
    expect(texts).toContain('后端组')
    // 再折叠/展开：已装载（children 非空）→ 事件不再带 lazy
    el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(el.getAttribute('expanded')).toBe('')
    expect(details).toEqual([{ key: 'p', expanded: false }])
    el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(details[1]).toEqual({ key: 'p', expanded: true })
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')).toBeNull()
  })

  it('折叠懒加载父行：占位行消失、oas-expand detail 仍带 lazy（行仍未装载）', () => {
    const el = mountLazy()
    const details: Array<{ key: string; expanded: boolean; lazy?: boolean }> = []
    el.addEventListener('oas-expand', (e: Event) => details.push((e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(el.getAttribute('expanded')).toBe('')
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')).toBeNull()
    // detail 断言（与标题承诺对齐）：两次事件均携带 lazy: true（行仍未装载）
    expect(details).toEqual([
      { key: 'p', expanded: true, lazy: true },
      { key: 'p', expanded: false, lazy: true },
    ])
  })

  it('宿主回写空 children + 移除 hasChildren → 该行退化为叶子（展开钮消失）', () => {
    const el = mountLazy()
    el.setAttribute(
      'data',
      JSON.stringify([
        { key: 'p', name: '研发部', city: '' },
        { key: 'q', name: '市场部', city: '上海' },
      ]),
    )
    expect(el.shadowRoot!.querySelectorAll('tr.row button.toggle').length).toBe(0)
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')).toBeNull()
  })

  it('windowed × hasChildren 守卫：不渲染本地占位行、toggle 不写 expanded（宿主通道契约不变）', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mountLazy({ windowed: '', total: '2', 'window-start': '0' }, [
      { key: 'p', name: '研发部', depth: 0, hasChildren: true },
      { key: 'q', name: '市场部', depth: 0 },
    ])
    let detail: unknown
    el.addEventListener('oas-expand', (e: Event) => (detail = (e as CustomEvent).detail))
    const btn = el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!
    btn.click()
    // 宿主控制通道：只上报意图，本地不写 expanded（属性缺席 = null）
    expect(el.getAttribute('expanded')).toBeNull()
    expect((detail as { key: string }).key).toBe('p')
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]'), 'windowed 不渲染本地占位行').toBeNull()
    expect(warnSpy.mock.calls.some((c) => String(c[0]).includes('windowed 树形懒装载'))).toBe(true)
    warnSpy.mockRestore()
  })

  it('hasChildren + 非空 children 并存：按普通树形渲染（无占位行、事件无 lazy）', () => {
    const el = mountLazy({}, [
      {
        key: 'p',
        name: '研发部',
        city: '',
        hasChildren: true,
        children: [{ key: 'p1', name: '前端组', city: '北京' }],
      },
      { key: 'q', name: '市场部', city: '上海' },
    ])
    expect(el.shadowRoot!.querySelectorAll('tr.row button.toggle').length).toBe(1)
    let detail: unknown
    el.addEventListener('oas-expand', (e: Event) => (detail = (e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(detail).toEqual({ key: 'p', expanded: true })
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')).toBeNull()
    expect(el.shadowRoot!.textContent).toContain('前端组')
  })

  it('I-1 回归：父行 aria-busy 与待装载状态同源——待装载带 busy，children 回填后不残留', () => {
    // 待装载父行（hasChildren、无 children）：展开后父行 aria-busy=true（M8：AT 感知等待中）
    const pending = mountLazy({}, [
      { key: 'p', name: '研发部', city: '', hasChildren: true },
      { key: 'q', name: '市场部', city: '上海' },
    ])
    pending.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(
      pending.shadowRoot!.querySelector('tr.row[data-key="p"]')!.getAttribute('aria-busy'),
      '待装载父行 aria-busy=true',
    ).toBe('true')
    // children 已回填（hasChildren 保留的合法形态）：父行不得永久 busy（复审 I-1）
    const loaded = mountLazy({}, [
      {
        key: 'p',
        name: '研发部',
        city: '',
        hasChildren: true,
        children: [{ key: 'p1', name: '前端组', city: '北京' }],
      },
      { key: 'q', name: '市场部', city: '上海' },
    ])
    loaded.shadowRoot!.querySelector<HTMLElement>('tr.row button.toggle')!.click()
    expect(
      loaded.shadowRoot!.querySelector('tr.row[data-key="p"]')!.getAttribute('aria-busy'),
      'children 已装载 → 父行不得携带 aria-busy',
    ).toBeNull()
  })

  it('Important-2 回归：merge 列归并组在占位行处断开（rowspan 不盖占位行、后续行 td 保留）', () => {
    const el = new OASTable()
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '组织' },
        { key: 'city', title: '城市', merge: true },
      ]),
    )
    el.setAttribute(
      'data',
      JSON.stringify([
        { key: 'p', name: '研发部', city: 'A', hasChildren: true },
        { key: 'q', name: '市场部', city: 'A' },
        { key: 'r', name: '运营部', city: 'B' },
      ]),
    )
    document.body.appendChild(el)
    el.shadowRoot!.querySelector<HTMLElement>('tr.row[data-key="p"] button.toggle')!.click()
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]')?.getAttribute('aria-busy'), '占位行在场').toBe('true')
    const pCity = el.shadowRoot!.querySelector<HTMLTableCellElement>('tr.row[data-key="p"] td[data-col="city"]')!
    const qCity = el.shadowRoot!.querySelector<HTMLTableCellElement>('tr.row[data-key="q"] td[data-col="city"]')
    expect(pCity.rowSpan, 'merge 组在占位行处 flush：p 行 rowspan 不跨占位行').toBe(1)
    expect(qCity?.textContent, '后续行 td 保留（不被 rowspan 腐蚀移除）').toBe('A')
  })

  it('Important-2 回归：span-method 在场不渲染占位行（父行 aria-busy 保留 + devWarn 一次）', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mountLazy({}, [
      { key: 'p', name: '研发部', city: 'A', hasChildren: true },
      { key: 'q', name: '市场部', city: 'A' },
    ])
    el.spanMethod = () => ({ rowspan: 2, colspan: 1 })
    el.shadowRoot!.querySelector<HTMLElement>('tr.row[data-key="p"] button.toggle')!.click()
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]'), 'span-method 在场不渲染占位行').toBeNull()
    expect(
      el.shadowRoot!.querySelector('tr.row[data-key="p"]')!.getAttribute('aria-busy'),
      '父行 aria-busy 保留（AT 等待态不丢）',
    ).toBe('true')
    expect(
      warnSpy.mock.calls.some((c) => String(c[0]).includes('span-method')),
      'devWarn 告知不兼容',
    ).toBe(true)
    warnSpy.mockRestore()
  })

  it('I-1 补充：虚拟模式待装载父行 aria-busy=true 且不渲染占位行（定高几何契约）', () => {
    const el = mountLazy({ height: '200', 'row-height': '40' }, [
      { key: 'p', name: '研发部', city: '', hasChildren: true },
      ...Array.from({ length: 30 }, (_, i) => ({ key: `x${i}`, name: `行${i}`, city: '' })),
    ])
    el.shadowRoot!.querySelector<HTMLElement>('tr.row[data-key="p"] button.toggle')!.click()
    expect(el.shadowRoot!.querySelector('tr[part="lazy-row"]'), '虚拟路径不注入占位行').toBeNull()
    expect(
      el.shadowRoot!.querySelector('tr.row[data-key="p"]')!.getAttribute('aria-busy'),
      '虚拟路径父行 aria-busy=true（AT 可感知等待中）',
    ).toBe('true')
  })
})
