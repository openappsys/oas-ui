import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASVirtualList, computeVirtualWindow, HeightCache, computeDynamicWindow } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}): OASVirtualList {
  const el = new OASVirtualList()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

function items(el: OASVirtualList): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="item"]')] as HTMLElement[]
}

function pad(el: OASVirtualList, name: 'padding-top' | 'padding-bottom'): HTMLElement {
  return el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement
}

function viewport(el: OASVirtualList): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!
}

function scrollTo(el: OASVirtualList, top: number): void {
  const vp = viewport(el)
  vp.scrollTop = top
  vp.dispatchEvent(new Event('scroll'))
}

const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i)

describe('computeVirtualWindow（窗口数学）', () => {
  it('顶部：可见 5 项 + 上下 buffer 4 项', () => {
    expect(computeVirtualWindow(0, 100, 20, 100, 4)).toEqual({ start: 0, end: 9 })
  })

  it('滚动后窗口随 scrollTop 平移', () => {
    expect(computeVirtualWindow(200, 100, 20, 100, 4)).toEqual({ start: 6, end: 19 })
  })

  it('夹取边界：底部与空数据', () => {
    // 超长 scrollTop 夹取到底部窗口（maxScroll = 100*20-100 = 1900 → start=95-4）
    expect(computeVirtualWindow(100000, 100, 20, 100, 4)).toEqual({ start: 91, end: 100 })
    expect(computeVirtualWindow(0, 100, 20, 0, 4)).toEqual({ start: 0, end: 0 })
  })
})

describe('OASVirtualList', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('仅渲染可见窗口 + buffer 项，首尾 padding 撑滚动高度', () => {
    const el = mount({
      height: '100',
      'item-height': '20',
      items: JSON.stringify(range(100)),
    })
    const rendered = items(el)
    expect(rendered.length).toBe(9)
    expect(rendered[0]!.getAttribute('data-index')).toBe('0')
    expect(rendered[8]!.getAttribute('data-index')).toBe('8')
    expect(pad(el, 'padding-top').style.height).toBe('0px')
    expect(pad(el, 'padding-bottom').style.height).toBe('1820px')
    const inner = el.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!
    expect(inner.style.height).toBe('2000px')
  })

  it('默认渲染 String(item) 文本', () => {
    const el = mount({ items: JSON.stringify(['甲', '乙', '丙']) })
    expect(items(el)[0]!.textContent).toBe('甲')
    expect(items(el)[2]!.textContent).toBe('丙')
  })

  it('滚动后按 scrollTop 重算窗口与 padding', async () => {
    const el = mount({
      height: '100',
      'item-height': '20',
      items: JSON.stringify(range(100)),
    })
    scrollTo(el, 200)
    await flushRaf()
    const rendered = items(el)
    expect(rendered.length).toBe(13)
    expect(rendered[0]!.getAttribute('data-index')).toBe('6')
    expect(pad(el, 'padding-top').style.height).toBe('120px')
    expect(pad(el, 'padding-bottom').style.height).toBe('1620px')
  })

  it('滚动派发 oas-scroll（rAF 节流，detail 含 scrollTop/start/end）', async () => {
    const el = mount({
      height: '100',
      'item-height': '20',
      items: JSON.stringify(range(100)),
    })
    let detail: unknown
    el.addEventListener('oas-scroll', (e: Event) => (detail = (e as CustomEvent).detail))
    scrollTo(el, 200)
    await flushRaf()
    expect(detail).toEqual({ scrollTop: 200, start: 6, end: 19 })
  })

  it('items property 优先于 items 属性（JSON）', () => {
    const el = new OASVirtualList()
    el.items = ['x', 'y']
    el.setAttribute('items', JSON.stringify(['a', 'b', 'c']))
    document.body.appendChild(el)
    expect(items(el).length).toBe(2)
    expect(items(el)[0]!.textContent).toBe('x')
  })

  it('items property 运行时接受 JSON 字符串（SPA 场景，连接前/后均生效）', () => {
    const el = new OASVirtualList()
    el.setAttribute('height', '100')
    el.setAttribute('item-height', '20')
    // @ts-expect-error 模拟框架把静态 items attribute 的 JSON 字符串写进 property
    el.items = JSON.stringify(['甲', '乙', '丙'])
    document.body.appendChild(el)
    expect(items(el).map((x) => x.textContent)).toEqual(['甲', '乙', '丙'])
    // @ts-expect-error 连接后赋值走同一归一通道
    el.items = JSON.stringify(['一', '二'])
    expect(items(el).map((x) => x.textContent)).toEqual(['一', '二'])
    expect(el.items).toEqual(['一', '二'])
  })

  it('连接前 items 被写成 own property（JSON 字符串）：connectedCallback 删除 own 并回收到 setter', () => {
    // 升级/连接时序竞争：框架在元素连接前把静态 items attribute 的 JSON 字符串写成 property，
    // own 字符串会遮蔽原型 setter（readonly 访问器）——连接时必须删除 own 并走 setter 回收。
    const el = new OASVirtualList()
    el.setAttribute('height', '100')
    el.setAttribute('item-height', '20')
    Object.defineProperty(el, 'items', {
      value: JSON.stringify(['甲', '乙', '丙']),
      configurable: true,
      writable: true,
    })
    document.body.appendChild(el)
    expect(Object.prototype.hasOwnProperty.call(el, 'items')).toBe(false)
    expect(items(el).map((x) => x.textContent)).toEqual(['甲', '乙', '丙'])
    expect(el.items).toEqual(['甲', '乙', '丙'])
  })

  it('items property 非法 JSON / 非数组：空数据，不抛', () => {
    const el = mount({ height: '100', 'item-height': '20', items: JSON.stringify(['a']) })
    expect(items(el).length).toBe(1)
    // @ts-expect-error 非法 JSON
    el.items = '{oops'
    expect(el.items).toEqual([])
    expect(items(el).length).toBe(0)
    // @ts-expect-error 非数组 JSON
    el.items = '{"a":1}'
    expect(el.items).toEqual([])
  })

  it('oas-item 事件提供 index/item/element 上下文', () => {
    const data = range(10).map((i) => ({ id: i }))
    const el = mount({ items: JSON.stringify(data) })
    const seen: Array<{ index: number; item: unknown; element: HTMLElement }> = []
    el.addEventListener('oas-item', ((e: Event) => {
      seen.push((e as CustomEvent).detail)
    }) as EventListener)
    el.items = data // 触发重渲染
    expect(seen.length, '10 项各派发一次 oas-item').toBe(10)
    expect(seen[0]!.index).toBe(0)
    expect(seen[0]!.item).toEqual({ id: 0 })
    expect(seen[0]!.element.getAttribute('data-index')).toBe('0')
  })

  it('template[slot="item"] 内容克隆到每个可见项', () => {
    const el = mount({ items: JSON.stringify(range(5)) })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'item')
    tpl.innerHTML = '<span class="tpl-tag"></span>'
    el.appendChild(tpl)
    el.items = [...el.items] // 触发重渲染拾取模板
    const first = items(el)[0]!
    expect(first.querySelectorAll('.tpl-tag').length).toBe(1)
    expect(first.textContent).not.toContain('0')
  })

  it('scroll-target：监听外部滚动容器', async () => {
    const scroller = document.createElement('div')
    scroller.id = 'scroller'
    document.body.appendChild(scroller)
    const el = mount({
      'scroll-target': '#scroller',
      height: '100',
      'item-height': '20',
      items: JSON.stringify(range(100)),
    })
    scroller.scrollTop = 100
    scroller.dispatchEvent(new Event('scroll'))
    await flushRaf()
    // floor(100/20)-4 = 5-4 = 1
    expect(items(el)[0]!.getAttribute('data-index')).toBe('1')
    expect(pad(el, 'padding-top').style.height).toBe('20px')
  })

  it('空数据渲染不报错', () => {
    const el = mount({ height: '100', 'item-height': '20', items: '[]' })
    expect(items(el).length).toBe(0)
  })

  it('断开连接后重新连接可正常渲染（清理无泄漏）', () => {
    const el = mount({
      height: '100',
      'item-height': '20',
      items: JSON.stringify(range(10)),
    })
    el.remove()
    document.body.appendChild(el)
    expect(items(el).length, '100px 视口 / 20px 行高 → 5 行 + buffer').toBe(9)
  })

  it('视口与 inner 禁用 Chrome 滚动锚定（overflow-anchor: none）', () => {
    // 回归：虚拟滚动重渲染（padding/items 增删）会触发 Chrome 滚动锚定，滚轮增量被逐帧
    // 放大成加速循环（滚一下直接到底）；.viewport 与 .inner（scroll-target 外部容器场景）
    // 都必须显式禁用锚定。
    const el = mount({ height: '100', 'item-height': '20', items: JSON.stringify(range(100)) })
    const styleText = readShadowStyleText(el.shadowRoot!)
    const block = (sel: string) => styleText.match(new RegExp(`${sel}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
    expect(block('\\.viewport')).toContain('overflow-anchor: none')
    expect(block('\\.inner')).toContain('overflow-anchor: none')
  })

  it('buffer 宿主 property 遮蔽原型方法后渲染不崩且按属性生效（回归）', async () => {
    // 曾现 bug：私有方法 buffer() 与 observedAttributes 的 buffer 同名，React/Vue 对自定义
    // 元素同名绑定走 property 通道（el.buffer = 8 在实例挂自有属性遮蔽原型方法），此后
    // this.buffer() 直接 TypeError。修复=私有方法改名 bufferSize()，公开 attribute 语义不变。
    const el = new OASVirtualList()
    el.setAttribute('height', '100')
    el.setAttribute('item-height', '20')
    el.setAttribute('buffer', '8')
    el.setAttribute('items', JSON.stringify(range(100)))
    // 模拟宿主 property 通道在实例上挂同名自有属性
    ;(el as unknown as { buffer: number }).buffer = 8
    document.body.appendChild(el) // 连接即渲染，此前会在此抛 TypeError
    const first = items(el)
    expect(first.length).toBe(13) // 顶部：5 可见 + 上下 buffer 8
    expect(first[0]!.getAttribute('data-index')).toBe('0')
    scrollTo(el, 200)
    await flushRaf()
    const rendered = items(el)
    expect(rendered.length).toBe(21) // floor(200/20)-8=2 → 窗口 2..22
    expect(rendered[0]!.getAttribute('data-index')).toBe('2')
    expect(pad(el, 'padding-top').style.height).toBe('40px')
  })

  it('默认视口可聚焦（tabindex=0）；viewportFocusable=false 移除 tabindex（tree 契约）', () => {
    const el = mount({ height: '100', 'item-height': '20', items: JSON.stringify(range(10)) })
    expect(viewport(el).getAttribute('tabindex')).toBe('0')
    el.viewportFocusable = false
    expect(viewport(el).getAttribute('tabindex')).toBeNull()
    el.viewportFocusable = true
    expect(viewport(el).getAttribute('tabindex')).toBe('0')
  })
})

describe('scrollToIndex（公共滚动定位方法）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountList(): OASVirtualList {
    return mount({ height: '100', 'item-height': '20', items: JSON.stringify(range(100)) })
  }

  it('align: start 目标项顶部对齐视口顶部并同步重渲染窗口', () => {
    const el = mountList()
    el.scrollToIndex(50, { align: 'start' })
    expect(viewport(el).scrollTop).toBe(1000)
    // 窗口随滚动同步重建：floor(1000/20)-4 = 46
    expect(items(el)[0]!.getAttribute('data-index')).toBe('46')
    expect(pad(el, 'padding-top').style.height).toBe('920px')
  })

  it('align: center 目标项在视口垂直居中', () => {
    const el = mountList()
    el.scrollToIndex(50, { align: 'center' })
    // 50*20 - (100-20)/2 = 960
    expect(viewport(el).scrollTop).toBe(960)
  })

  it('align: end 目标项底部对齐视口底部', () => {
    const el = mountList()
    el.scrollToIndex(50, { align: 'end' })
    // 50*20 + 20 - 100 = 920
    expect(viewport(el).scrollTop).toBe(920)
  })

  it('align: auto（默认）：已可见时不滚动，下方越界时最小滚动', () => {
    const el = mountList()
    el.scrollToIndex(50)
    // 视口顶部 0，第 50 项（1000-1020）远在下方 → 滚到 项底-视口高
    expect(viewport(el).scrollTop).toBe(920)
    // 现在视口 920-1020，第 48 项（960-980）已可见 → auto 不滚动
    el.scrollToIndex(48)
    expect(viewport(el).scrollTop).toBe(920)
    // 上方越界：第 10 项（200-220）在视口上方 → 滚到项顶
    el.scrollToIndex(10)
    expect(viewport(el).scrollTop).toBe(200)
  })

  it('索引越界夹取到有效范围，非有限数值忽略', () => {
    const el = mountList()
    el.scrollToIndex(9999, { align: 'start' })
    // 最大滚动 = 100*20-100 = 1900
    expect(viewport(el).scrollTop).toBe(1900)
    el.scrollToIndex(-5, { align: 'start' })
    expect(viewport(el).scrollTop).toBe(0)
    el.scrollToIndex(Number.NaN, { align: 'start' })
    expect(viewport(el).scrollTop).toBe(0)
  })

  it('小数索引截断取整', () => {
    const el = mountList()
    el.scrollToIndex(50.9, { align: 'start' })
    expect(viewport(el).scrollTop).toBe(1000)
  })

  it('空数据调用不抛错、不滚动', () => {
    const el = mount({ height: '100', 'item-height': '20', items: '[]' })
    expect(() => el.scrollToIndex(5, { align: 'start' })).not.toThrow()
    expect(viewport(el).scrollTop).toBe(0)
  })

  it('smooth: true 委托 scrollTo({ top, behavior: "smooth" })', () => {
    const el = mountList()
    const vp = viewport(el)
    const calls: unknown[] = []
    vp.scrollTo = ((opts: unknown) => calls.push(opts)) as typeof vp.scrollTo
    el.scrollToIndex(50, { align: 'start', smooth: true })
    expect(calls).toEqual([{ top: 1000, behavior: 'smooth' }])
    // 平滑滚动由浏览器 scroll 事件驱动重渲染，不同步改 scrollTop
    expect(vp.scrollTop).toBe(0)
  })

  it('scroll-target 模式：写外部容器 scrollTop', async () => {
    const scroller = document.createElement('div')
    scroller.id = 'scroller'
    document.body.appendChild(scroller)
    const el = mount({
      'scroll-target': '#scroller',
      height: '100',
      'item-height': '20',
      items: JSON.stringify(range(100)),
    })
    el.scrollToIndex(30, { align: 'start' })
    expect(scroller.scrollTop).toBe(600)
  })
})

describe('HeightCache（动态行高纯逻辑）', () => {
  it('预估值驱动偏移与总高；实测回写后偏移随行修正', () => {
    const c = new HeightCache()
    c.configure(5, 20)
    expect(c.total()).toBe(100)
    expect(c.offsetOf(3)).toBe(60)
    // 实测第 1 行 50px → 其后偏移整体 +30
    expect(c.measure(1, 50)).toBe(true)
    expect(c.heightAt(1)).toBe(50)
    expect(c.offsetOf(2)).toBe(70)
    expect(c.offsetOf(3)).toBe(90) // 20+50+20
    expect(c.total()).toBe(130)
  })

  it('measure 差异 <0.5px 视为未变；行数变化重置高度表', () => {
    const c = new HeightCache()
    c.configure(3, 20)
    expect(c.measure(0, 20.2)).toBe(false)
    expect(c.measure(0, 60)).toBe(true)
    expect(c.total()).toBe(100)
    c.configure(2, 20)
    expect(c.heightAt(0)).toBe(20)
    expect(c.total()).toBe(40)
  })

  it('预估值变化整体失效重算（未测行跟随新预估）', () => {
    const c = new HeightCache()
    c.configure(4, 20)
    c.measure(0, 60)
    c.configure(4, 30)
    expect(c.heightAt(0)).toBe(60) // 实测保留
    expect(c.heightAt(1)).toBe(30)
    expect(c.total()).toBe(60 + 30 * 3)
  })
})

describe('computeDynamicWindow（动态窗口数学）', () => {
  const prefix = [0, 50, 70, 90, 150, 170, 220, 240, 260, 280, 300] // 10 行混合高度

  it('顶部：首可见行起 + 视口覆盖 + buffer', () => {
    // scrollTop=0, vh=100 → 首可见 0（底 50>0），末行顶 <100 → 到 index 4（顶 150 >= 100 的前一行）
    const w = computeDynamicWindow(prefix, 10, 0, 100, 2)
    expect(w.start).toBe(0)
    expect(w.end).toBe(6)
  })

  it('滚动后按真实偏移定位窗口', () => {
    // scrollTop=100 → 首可见行是底越过 100 的行（index 3，底 150）
    const w = computeDynamicWindow(prefix, 10, 100, 100, 0)
    expect(w.start).toBe(3)
    // 末行顶 < 200：index 4（顶 150）、index 5（顶 170）可见；index 6 顶 220 >= 200
    expect(w.end).toBe(6)
  })

  it('夹取边界：超长 scrollTop 收到底部、空数据', () => {
    const w = computeDynamicWindow(prefix, 10, 100000, 100, 2)
    // maxTop=300-100=200 → 首可见 index 5（底 220>200），start=5-buffer(2)=3
    expect(w.start).toBe(3)
    expect(w.end).toBe(10)
    expect(computeDynamicWindow(prefix, 0, 0, 100, 2)).toEqual({ start: 0, end: 0 })
  })
})

describe('OASVirtualList 动态行高（dynamic-height）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('开启后行不锁高（无内联 height），总高/padding 按预估值撑开', () => {
    const el = mount({
      'dynamic-height': '',
      height: '100',
      'estimated-item-height': '20',
      items: JSON.stringify(range(100)),
    })
    const rows = items(el)
    expect(rows.length, '100px 视口 / 预估 20px → 5 行 + buffer').toBe(9)
    for (const r of rows) expect(r.style.height).toBe('')
    const inner = el.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!
    expect(inner.style.height).toBe('2000px')
    expect(pad(el, 'padding-top').style.height).toBe('0px')
  })

  it('不开 dynamic-height 行为零变化（定高锁定）', () => {
    const el = mount({ height: '100', 'item-height': '20', items: JSON.stringify(range(100)) })
    const rows = items(el)
    for (const r of rows) expect(r.style.height).toBe('20px')
    const inner = el.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!
    expect(inner.style.height).toBe('2000px')
  })

  it('实测回写后总高与窗口偏移修正（模拟高度表变化）', () => {
    const el = mount({
      'dynamic-height': '',
      height: '100',
      'estimated-item-height': '20',
      items: JSON.stringify(range(100)),
    })
    // 直接驱动组件内高度表（等同 ResizeObserver 回写路径）
    const cache = (el as unknown as { heightCache: HeightCache }).heightCache
    expect(cache.measure(0, 80)).toBe(true) // +60
    expect(cache.measure(1, 60)).toBe(true) // +40
    // 触发重渲（update 内 renderWindow 按新高度计算）
    el.setAttribute('buffer', '4')
    const inner = el.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!
    expect(inner.style.height).toBe('2100px') // 2000+60+40
    expect(cache.offsetOf(2)).toBe(80 + 60)
  })

  it('scrollToIndex 动态模式按高度表定位（实测行高参与计算）', () => {
    const el = mount({
      'dynamic-height': '',
      height: '100',
      'estimated-item-height': '20',
      items: JSON.stringify(range(100)),
    })
    const cache = (el as unknown as { heightCache: HeightCache }).heightCache
    cache.measure(0, 80)
    cache.measure(1, 60)
    // 第 2 行顶部 = 80+60=140（非定高的 40）
    el.scrollToIndex(2, { align: 'start' })
    expect(viewport(el).scrollTop).toBe(140)
  })

  it('预估值缺省沿用 item-height；estimated-item-height 非法值回退', () => {
    const el = mount({
      'dynamic-height': '',
      'item-height': '30',
      height: '120',
      items: JSON.stringify(range(10)),
    })
    const inner = el.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!
    expect(inner.style.height).toBe('300px') // 10 × 30
    const el2 = mount({
      'dynamic-height': '',
      'estimated-item-height': 'abc',
      'item-height': '25',
      height: '100',
      items: JSON.stringify(range(10)),
    })
    const inner2 = el2.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!
    expect(inner2.style.height).toBe('250px') // 10 × 25
  })

  it('dynamic 重建窗口前 unobserve 旧行，观察目标不随滚动泄漏', () => {
    const observed = new Set<Element>()
    let unobserved = 0
    class RO {
      constructor(_cb: ResizeObserverCallback) {}
      observe(el: Element): void {
        observed.add(el)
      }
      unobserve(el: Element): void {
        if (observed.delete(el)) unobserved++
      }
      disconnect(): void {
        observed.clear()
      }
    }
    vi.stubGlobal('ResizeObserver', RO)
    try {
      const el = mount({
        'dynamic-height': '',
        height: '100',
        'estimated-item-height': '20',
        items: JSON.stringify(range(100)),
      })
      const before = observed.size
      expect(before, '首窗 9 行全部被观察').toBe(9)
      // 强制重建窗口（等效滚动/尺寸变化）：旧行应先 unobserve 再移除
      el.setAttribute('buffer', '6')
      expect(unobserved, '重建前应 unobserve 旧行（9 行 × 2 次重建）').toBe(18)
      expect(observed.size, '观察目标不应超过当前 DOM 行数').toBe(items(el).length)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('动态窗口直接用 HeightCache 前缀视图，不逐帧复制大数组', () => {
    const el = mount({
      'dynamic-height': '',
      height: '100',
      'estimated-item-height': '20',
      items: JSON.stringify(range(100)),
    })
    const cache = (el as unknown as { heightCache: HeightCache }).heightCache
    const a = cache.offsets()
    cache.measure(0, 80)
    const b = cache.offsets()
    expect(b, '前缀视图应复用同一数组（增量维护）').toBe(a)
    expect(b[1]).toBe(80)
    expect((el as unknown as { prefixArray?: unknown }).prefixArray, '不应保留逐帧复制方法').toBeUndefined()
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架（Vue 等按 camelCase 做 property 桥接）或用户 JS 写 `el.itemHeight = 20`
// 会在实例上建自有属性遮蔽原型同名方法，组件内部 `this.itemHeight()` 随后抛 TypeError。
// 私有方法已改名 itemHeightPx，此处锁定：property 写入后滚动/窗口计算仍与未写入时等价。
describe('OASVirtualList 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('property 写入 itemHeight 后滚动/窗口计算不抛错，行高随 item-height 属性生效', async () => {
    const el = mount({ height: '100', 'item-height': '20', items: JSON.stringify(range(100)) })
    ;(el as unknown as Record<string, unknown>).itemHeight = 20
    // attribute 变更同步触发 update → 内部 itemHeightPx() 调用；改名前此处抛 TypeError
    expect(() => el.setAttribute('item-height', '24')).not.toThrow()
    // 定高锁定与总高随新行高落定（100 × 24）
    expect(items(el)[0]!.style.height).toBe('24px')
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="inner"]')!.style.height).toBe('2400px')
    // 滚动路径照常（rAF 内 renderWindow 全链路读行高）：滚到底部窗口回绕
    expect(() => scrollTo(el, 100)).not.toThrow()
    await flushRaf()
    expect(items(el)[0]!.getAttribute('data-index'), '滚动后窗口重算仍从头开始（buffer 吸收 100px）').toBe('0')
  })
})

describe('keyboard 键盘行导航（opt-in）', () => {
  it('roving tabindex + ↑↓/Home/End/PageDown；活动行变化派发 oas-active-change', () => {
    const el = mount({ keyboard: '', height: '100', 'item-height': '20', buffer: '0' })
    el.items = range(100)
    const vp = viewport(el)
    const item = (i: number): HTMLElement | undefined => items(el).find((x) => x.dataset.index === String(i))
    expect(vp.getAttribute('tabindex'), '视口退出 Tab 序，由活动项承载').toBe('-1')
    expect(item(0)?.tabIndex).toBe(0)
    expect(item(1)?.tabIndex).toBe(-1)

    const changes: Array<{ index: number }> = []
    el.addEventListener('oas-active-change', (e: Event) => changes.push((e as CustomEvent).detail))
    const press = (key: string): void => {
      vp.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    }
    press('ArrowDown')
    expect(el.activeIndex).toBe(1)
    expect(item(1)?.tabIndex).toBe(0)
    expect(item(0)?.tabIndex).toBe(-1)
    press('End')
    expect(el.activeIndex).toBe(99)
    expect(item(99)?.tabIndex, 'End 后底部活动行已渲染并可聚焦').toBe(0)
    press('Home')
    expect(el.activeIndex).toBe(0)
    press('PageDown')
    expect(el.activeIndex).toBe(4)
    expect(changes.map((c) => c.index)).toEqual([1, 99, 0, 4])
  })

  it('keyboard 不劫持模板输入控件的方向键', () => {
    const el = mount({ keyboard: '', height: '100', 'item-height': '20' })
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'item')
    tpl.innerHTML = '<input value="abc">'
    el.appendChild(tpl)
    el.items = range(3)
    const input = items(el)[0]!.querySelector('input')!
    input.focus()
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(el.activeIndex).toBe(0)
  })

  it('宿主写 active-index 不回声；数据收缩时读取值夹取', () => {
    const el = mount({ keyboard: '', height: '100', 'item-height': '20' })
    el.items = range(100)
    let fired = 0
    el.addEventListener('oas-active-change', () => fired++)
    el.activeIndex = 50
    expect(el.activeIndex).toBe(50)
    expect(fired, '宿主写入不派发').toBe(0)
    el.items = range(10)
    expect(el.activeIndex).toBe(9)
    const active = items(el).find((x) => x.dataset.index === '9')
    expect(active?.tabIndex).toBe(0)
  })

  it('空数据：键盘模式保留视口可聚焦，无活动行', () => {
    const el = mount({ keyboard: '', height: '100', 'item-height': '20' })
    el.items = []
    expect(el.activeIndex).toBe(-1)
    expect(viewport(el).getAttribute('tabindex')).toBe('0')
  })

  it('keyboard 语义：listbox / option，宿主 aria-label 转发给列表容器', () => {
    const el = mount({ keyboard: '', height: '100', 'item-height': '20', 'aria-label': '笔记列表' })
    el.items = range(3)
    expect(viewport(el).getAttribute('role')).toBe('listbox')
    expect(viewport(el).getAttribute('aria-label')).toBe('笔记列表')
    expect(items(el).every((x) => x.getAttribute('role') === 'option')).toBe(true)
  })

  it('scroll-target 模式：没有内部 viewport 也能用 keyboard 导航', () => {
    const outer = document.createElement('div')
    outer.id = 'vl-outer-test'
    outer.style.cssText = 'height:100px;overflow:auto'
    document.body.appendChild(outer)
    const el = mount({ keyboard: '', height: '100', 'item-height': '20', 'scroll-target': '#vl-outer-test' })
    el.items = range(10)
    const itemsEl = el.shadowRoot!.querySelector<HTMLElement>('[part="items"]')!
    expect(el.shadowRoot!.querySelector('[part="viewport"]')).toBeNull()
    itemsEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    expect(el.activeIndex).toBe(1)
    itemsEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(el.activeIndex).toBe(9)
  })

  it('未开 keyboard 时保持原行为：视口 Tab 聚焦、项不注入 tabindex', () => {
    const el = mount({ height: '100', 'item-height': '20' })
    el.items = range(10)
    expect(viewport(el).getAttribute('tabindex')).toBe('0')
    expect(items(el).every((x) => !x.hasAttribute('tabindex'))).toBe(true)
  })
})
