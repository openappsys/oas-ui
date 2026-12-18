import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readShadowStyleText } from '@oas-ui/core/styles'
import { OASGrid, OASGridItem } from './index.js'

describe('OASGridItem', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mount(itemsHtml: string, gridAttrs: Record<string, string> = {}): OASGrid {
    const grid = new OASGrid()
    for (const [k, v] of Object.entries(gridAttrs)) grid.setAttribute(k, v)
    grid.innerHTML = itemsHtml
    document.body.appendChild(grid)
    return grid
  }

  function firstItem(grid: OASGrid): HTMLElement {
    return grid.querySelector<HTMLElement>('oas-grid-item')!
  }

  function breakpointCss(item: HTMLElement): string {
    return readShadowStyleText(item.shadowRoot!, -1)
  }

  it('adoptedStyleSheets 赋值抛错时回退 <style data-oas-dynamic-style>', () => {
    const item = new OASGridItem()
    item.setAttribute('span', '24 md:12')
    Object.defineProperty(item.shadowRoot!, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new DOMException('cross realm', 'NotAllowedError')
      },
    })
    expect(() => document.body.appendChild(item)).not.toThrow()
    const style = item.shadowRoot!.querySelector('style[data-oas-grid-item-breakpoints]')
    expect(style?.textContent).toContain('@media (min-width: 768px)')
  })

  it('默认 span 24：gridColumn span 24（无断点规则）', () => {
    const grid = mount('<oas-grid-item>a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('span 24')
    expect(breakpointCss(item)).toBe('')
  })

  it('span 断点简写：宿主 var() 兜底基础值 + shadow @media 规则注入', () => {
    const grid = mount('<oas-grid-item span="24 md:12">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: span 12 } }')
  })

  it('span 多断点：按 min-width 升序生成对应规则（sm/lg）', () => {
    const grid = mount('<oas-grid-item span="24 sm:12 lg:6">a</oas-grid-item>')
    const item = firstItem(grid)
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 640px) { :host { --oas-grid-item-column: span 12 } }')
    expect(css).toContain('@media (min-width: 1024px) { :host { --oas-grid-item-column: span 6 } }')
  })

  it('offset 断点简写：与 span 基础值组合（offset 生效时 `n+1 / span X`）', () => {
    const grid = mount('<oas-grid-item span="8" offset="0 lg:4">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 8)')
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 1024px) { :host { --oas-grid-item-column: 5 / span 8 } }')
  })

  it('span 与 offset 断点并集：同断点两者同时生效', () => {
    const grid = mount('<oas-grid-item span="24 md:12" offset="0 md:4">a</oas-grid-item>')
    const item = firstItem(grid)
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: 5 / span 12 } }')
  })

  it('span 与 offset 断点并集：不同断点各自生效，缺失方回落基础值', () => {
    const grid = mount('<oas-grid-item span="24 md:12" offset="0 lg:4">a</oas-grid-item>')
    const item = firstItem(grid)
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: span 12 } }')
    expect(css).toContain('@media (min-width: 1024px) { :host { --oas-grid-item-column: 5 / span 24 } }')
  })

  it('无断点纯值不生成 @media 规则；移除断点后规则清空、回内联直写', () => {
    const grid = mount('<oas-grid-item span="8" offset="2">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('3 / span 8')
    expect(breakpointCss(item)).toBe('')
    item.setAttribute('span', '24 md:12')
    expect(breakpointCss(item)).toContain('@media (min-width: 768px)')
    item.setAttribute('span', '8')
    // offset="2" 仍在：回落内联直写应为 `3 / span 8`
    expect(item.style.gridColumn).toBe('3 / span 8')
    expect(breakpointCss(item)).toBe('')
  })

  it('非法断点名：丢弃该断点 + dev 告警（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const grid = mount('<oas-grid-item span="24 foo:12">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    expect(breakpointCss(item)).toBe('')
    item.setAttribute('span', '24 foo:12')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    grid.remove()
  })

  it('非法断点值：回落基础值 + dev 告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const grid = mount('<oas-grid-item span="24 md:abc">a</oas-grid-item>')
    const item = firstItem(grid)
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: span 24 } }')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    grid.remove()
  })

  it('非法 offset 断点值：回落基础 offset + dev 告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const grid = mount('<oas-grid-item span="8" offset="0 md:four">a</oas-grid-item>')
    const item = firstItem(grid)
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: span 8 } }')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    grid.remove()
  })

  // ===== 布局批 1：order 排序 / 自宽列 =====

  it('order 控制排序：数字生效', () => {
    const grid = mount('<oas-grid-item order="2">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.order).toBe('2')
  })

  it('order 缺省 0；非法值回落 0', () => {
    const grid = mount('<oas-grid-item>a</oas-grid-item><oas-grid-item order="abc">b</oas-grid-item>')
    const items = grid.querySelectorAll<HTMLElement>('oas-grid-item')
    expect(items[0]!.style.order).toBe('0')
    expect(items[1]!.style.order).toBe('0')
  })

  it('span=auto：gridColumn auto（内容自然宽，不展 span）', () => {
    const grid = mount('<oas-grid-item span="auto">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('auto')
  })

  it('span=auto 与 offset 组合：offset+1 / auto（按 grid 规范）', () => {
    const grid = mount('<oas-grid-item span="auto" offset="2">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('3 / auto')
  })

  it('span 断点值为 auto：@media 规则按 auto 解析', () => {
    const grid = mount('<oas-grid-item span="24 md:auto">a</oas-grid-item>')
    const item = firstItem(grid)
    const css = breakpointCss(item)
    expect(css).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: auto } }')
  })

  // ===== 与 simple-grid（columns）的组合 =====

  it('columns 模式下 span 断点简写仍被忽略（零回归），断点规则清空', () => {
    const grid = mount('<oas-grid-item span="24 md:12">a</oas-grid-item>', {
      columns: '3',
    })
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('')
    expect(breakpointCss(item)).toBe('')
  })

  it('columns 断点简写模式下同样忽略 span（按断点简写判定 auto 布局）', () => {
    const grid = mount('<oas-grid-item span="8">a</oas-grid-item>', {
      columns: '3 md:2 sm:1',
    })
    const item = firstItem(grid)
    expect(item.style.gridColumn).toBe('')
    expect(breakpointCss(item)).toBe('')
  })

  it('min-child-width 模式下忽略 span/offset（auto-fit 流式重排）', () => {
    const grid = mount('<oas-grid-item span="12" offset="2">a</oas-grid-item><oas-grid-item>b</oas-grid-item>', {
      'min-child-width': '200px',
    })
    const items = grid.querySelectorAll<HTMLElement>('oas-grid-item')
    expect(items[0]!.style.gridColumn).toBe('')
    expect(items[1]!.style.gridColumn).toBe('')
  })

  it('客户端动态断点走实例级 sheet：共享静态 sheet 在前、动态 sheet 在后，shadow 无 <style>', () => {
    const grid = mount('<oas-grid-item span="24 md:12">a</oas-grid-item>')
    const item = firstItem(grid)
    expect(item.shadowRoot!.querySelector('style')).toBeNull()
    const sheets = item.shadowRoot!.adoptedStyleSheets
    expect(sheets.length).toBe(2)
    expect(readShadowStyleText(item.shadowRoot!, 0)).toContain(':host')
    expect(readShadowStyleText(item.shadowRoot!, 1)).toContain(
      '@media (min-width: 768px) { :host { --oas-grid-item-column: span 12 } }',
    )
    const gridB = mount('<oas-grid-item span="12 md:6">b</oas-grid-item>')
    const itemB = firstItem(gridB)
    expect(itemB.shadowRoot!.adoptedStyleSheets[0]).toBe(sheets[0])
    expect(itemB.shadowRoot!.adoptedStyleSheets[1]).not.toBe(sheets[1])
  })

  it('SSR 快照含 @media 规则：shadow 样式与宿主 var() 兜底一并序列化', () => {
    ;(window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__ = true
    try {
      const grid = mount('<oas-grid-item span="24 md:12">a</oas-grid-item>')
      const item = firstItem(grid)
      // 序列化 shadow 内容（renderToString 对 shadowRoot.innerHTML 原样输出；
      // happy-dom 序列化带属性 style 为 `style data-oas-grid-item-breakpoints=""`）
      const shadowHtml = item.shadowRoot!.innerHTML
      expect(shadowHtml).toContain('style data-oas-grid-item-breakpoints')
      expect(shadowHtml).toContain('@media (min-width: 768px)')
      // 序列化宿主 style 属性（renderToString 遍历 el.attributes 输出）
      const styleAttr = item.getAttribute('style')!
      expect(styleAttr).toContain('grid-column: var(--oas-grid-item-column, span 24)')
    } finally {
      delete (window as Window & { __OAS_SSR__?: boolean }).__OAS_SSR__
    }
  })

  it('导出 OASGridItem 类（与 OASGrid 同 index 导出）', () => {
    expect(typeof OASGridItem).toBe('function')
    expect(OASGridItem.observedAttributes).toEqual(['span', 'offset', 'order', 'flex', 'push', 'pull'])
  })
})

describe('OASGridItem push/pull/flex（PRD P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mount(itemsHtml: string, gridAttrs: Record<string, string> = {}): OASGrid {
    const grid = new OASGrid()
    for (const [k, v] of Object.entries(gridAttrs)) grid.setAttribute(k, v)
    grid.innerHTML = itemsHtml
    document.body.appendChild(grid)
    return grid
  }

  function items(grid: OASGrid): NodeListOf<HTMLElement> {
    return grid.querySelectorAll<HTMLElement>('oas-grid-item')
  }

  it('push 右移起始线：span 8 + push 4 → `5 / span 8`（起始线 = 1 + push）', () => {
    const grid = mount('<oas-grid-item span="8" push="4">a</oas-grid-item>')
    expect(items(grid)[0]!.style.gridColumn).toBe('5 / span 8')
  })

  it('pull 左移起始线：span 12 + offset 4 + pull 2 → `3 / span 12`（在显式起始线上左移）', () => {
    const grid = mount('<oas-grid-item span="12" offset="4" pull="2">a</oas-grid-item>')
    expect(items(grid)[0]!.style.gridColumn).toBe('3 / span 12')
  })

  it('push 与 pull 同用：净偏移 = push - pull', () => {
    const grid = mount('<oas-grid-item span="8" offset="2" push="3" pull="1">a</oas-grid-item>')
    // start = offset(2) + push(3) - pull(1) = 4 → 第 5 列起
    expect(items(grid)[0]!.style.gridColumn).toBe('5 / span 8')
  })

  it('净偏移 ≤ 0 时回落自动放置（span X 形式），span=auto 仍为 auto', () => {
    const grid = mount(
      '<oas-grid-item span="8" pull="2">a</oas-grid-item><oas-grid-item span="auto" pull="4">b</oas-grid-item>',
    )
    const els = items(grid)
    expect(els[0]!.style.gridColumn).toBe('span 8')
    expect(els[1]!.style.gridColumn).toBe('auto')
  })

  it('push/pull 缺省 0、非法值回落 0（保持既有 span/offset 行为零回归）', () => {
    const grid = mount(
      '<oas-grid-item span="8">a</oas-grid-item><oas-grid-item span="8" push="abc" pull="xyz">b</oas-grid-item>',
    )
    const els = items(grid)
    expect(els[0]!.style.gridColumn).toBe('span 8')
    expect(els[1]!.style.gridColumn).toBe('span 8')
  })

  it('flex 属性：内联直写 style.flex（flex 容器场景通道；CSSOM 序列化展开短Hand）', () => {
    const grid = mount(
      '<oas-grid-item flex="1">a</oas-grid-item><oas-grid-item flex="2 1 200px">b</oas-grid-item><oas-grid-item>c</oas-grid-item>',
    )
    const els = items(grid)
    expect(els[0]!.style.flex, 'flex: 1 → CSSOM 展开 1 1 0%').toBe('1 1 0%')
    expect(els[1]!.style.flex).toBe('2 1 200px')
    expect(els[2]!.style.flex, '缺省不写内联 flex').toBe('')
  })

  it('columns 自动布局下 push/pull 同样忽略（与 span/offset 一致），flex 照常直写', () => {
    const grid = mount('<oas-grid-item span="8" push="4" flex="1">a</oas-grid-item>', { columns: '3' })
    const item = items(grid)[0]!
    expect(item.style.gridColumn).toBe('')
    expect(item.style.flex).toBe('1 1 0%')
  })
})

/**
 * 容器口径（opt-in `oas-grid[breakpoint-scope="container"]`）：
 * span/offset 断点改按 **grid 宿主实际宽度** 判定（JS 观察宿主宽度 + min-width 级联），
 * 缺省仍是视口口径（shadow 内 @media 规则，零行为变化）。
 *
 * happy-dom 不布局：宿主宽度用 getBoundingClientRect 桩注入，尺寸变化用 ResizeObserver
 * 替身手动 fire 模拟（真实几何断言在 qa-regression/container-queries.spec.ts）。
 */
describe('OASGridItem 容器口径 span（breakpoint-scope="container"）', () => {
  function mountGrid(attrs: Record<string, string>, itemsHtml: string): OASGrid {
    const grid = new OASGrid()
    for (const [k, v] of Object.entries(attrs)) grid.setAttribute(k, v)
    grid.innerHTML = itemsHtml
    document.body.appendChild(grid)
    return grid
  }

  function breakpointCss(item: HTMLElement): string {
    return readShadowStyleText(item.shadowRoot!, -1)
  }

  function stubWidth(el: Element, width: number): void {
    el.getBoundingClientRect = () =>
      ({
        width,
        height: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
  }

  /** ResizeObserver 替身：记录实例，手动 fire 模拟宿主宽度变化 */
  function stubResizeObserver(): { fire: () => void; count: () => number } {
    const instances: Array<{ cb: () => void; disconnected: boolean }> = []
    class FakeResizeObserver {
      private record: { cb: () => void; disconnected: boolean }
      constructor(cb: () => void) {
        this.record = { cb, disconnected: false }
        instances.push(this.record)
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnected = true
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    return {
      fire: () => {
        for (const inst of instances) if (!inst.disconnected) inst.cb()
      },
      count: () => instances.filter((i) => !i.disconnected).length,
    }
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('缺省视口口径：容器宽度（320/900）都不改变判定——仍是 @media 规则 + var() 兜底', () => {
    const { fire } = stubResizeObserver()
    const grid = mountGrid({}, '<oas-grid-item span="24 md:12">a</oas-grid-item>')
    const item = grid.querySelector<HTMLElement>('oas-grid-item')!
    stubWidth(grid, 320)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    expect(breakpointCss(item)).toContain('@media (min-width: 768px) { :host { --oas-grid-item-column: span 12 } }')
    stubWidth(grid, 900)
    fire()
    // 视口口径下容器宽度与判定无关：规则不变、也不改内联值
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    expect(breakpointCss(item)).toContain('@media (min-width: 768px)')
  })

  it('容器口径：四象限矩阵（容器 320/900 × 断点规则 命中/未命中）', () => {
    const { fire } = stubResizeObserver()
    const grid = mountGrid({ 'breakpoint-scope': 'container' }, '<oas-grid-item span="24 md:12 lg:8">a</oas-grid-item>')
    const item = grid.querySelector<HTMLElement>('oas-grid-item')!

    // 未布局（宽度 0）→ 基础值
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    expect(breakpointCss(item), '容器口径不再生成视口 @media 规则').toBe('')

    // 窄容器（320 < sm 640）→ 基础值
    stubWidth(grid, 320)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')

    // md 区间（768 ≤ 900 < 1024）→ md 规则
    stubWidth(grid, 900)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 12)')

    // lg 区间（≥1024）→ lg 规则
    stubWidth(grid, 1100)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 8)')

    // 收回窄容器 → 回落基础值（min-width 级联不残留）
    stubWidth(grid, 320)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
  })

  it('容器口径：span 与 offset 断点并集按宽度取（offset 参与 `起始线 / span`）', () => {
    const { fire } = stubResizeObserver()
    const grid = mountGrid(
      { 'breakpoint-scope': 'container' },
      '<oas-grid-item span="24 md:12" offset="0 md:4">a</oas-grid-item>',
    )
    const item = grid.querySelector<HTMLElement>('oas-grid-item')!
    stubWidth(grid, 320)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    stubWidth(grid, 800)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, 5 / span 12)')
  })

  it('容器口径：push 平移叠加在断点取值之后', () => {
    const { fire } = stubResizeObserver()
    const grid = mountGrid(
      { 'breakpoint-scope': 'container' },
      '<oas-grid-item span="24 md:12" push="2">a</oas-grid-item>',
    )
    const item = grid.querySelector<HTMLElement>('oas-grid-item')!
    stubWidth(grid, 800)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, 3 / span 12)')
  })

  it('容器口径：移除断点简写后不再观察宿主宽度、回内联直写', () => {
    const { fire } = stubResizeObserver()
    const grid = mountGrid({ 'breakpoint-scope': 'container' }, '<oas-grid-item span="24 md:12">a</oas-grid-item>')
    const item = grid.querySelector<HTMLElement>('oas-grid-item')!
    stubWidth(grid, 800)
    fire()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 12)')
    item.setAttribute('span', '8')
    expect(item.style.gridColumn).toBe('span 8')
    stubWidth(grid, 320)
    fire()
    expect(item.style.gridColumn, '纯值不再随宿主宽度变化').toBe('span 8')
  })

  it('口径切换即时生效：grid 改 breakpoint-scope 会驱动子项重算（无需改视口/容器）', () => {
    stubResizeObserver()
    const grid = mountGrid({ 'breakpoint-scope': 'container' }, '<oas-grid-item span="24 md:12">a</oas-grid-item>')
    const item = grid.querySelector<OASGridItem>('oas-grid-item')!
    stubWidth(grid, 800)
    item.requestUpdate()
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 12)')
    expect(breakpointCss(item)).toBe('')

    grid.setAttribute('breakpoint-scope', 'viewport')
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    expect(breakpointCss(item)).toContain('@media (min-width: 768px)')
  })

  it('无 oas-grid 祖先的孤立子项：按视口口径（容器口径不生效）', () => {
    stubResizeObserver()
    const item = new OASGridItem()
    item.setAttribute('span', '24 md:12')
    document.body.appendChild(item)
    expect(item.style.gridColumn).toBe('var(--oas-grid-item-column, span 24)')
    expect(breakpointCss(item)).toContain('@media (min-width: 768px)')
  })

  it('容器口径 + columns 自动布局：span 被忽略（与视口口径一致）', () => {
    stubResizeObserver()
    const grid = mountGrid(
      { 'breakpoint-scope': 'container', columns: '3' },
      '<oas-grid-item span="24 md:12">a</oas-grid-item>',
    )
    const item = grid.querySelector<HTMLElement>('oas-grid-item')!
    expect(item.style.gridColumn).toBe('')
    expect(breakpointCss(item)).toBe('')
  })

  it('多个子项共享宿主的一个 ResizeObserver（逐项建观察器会放大回调）', () => {
    const ro = stubResizeObserver()
    const grid = mountGrid(
      { 'breakpoint-scope': 'container' },
      '<oas-grid-item span="24 md:12">a</oas-grid-item><oas-grid-item span="24 md:8">b</oas-grid-item>',
    )
    expect(ro.count()).toBe(1)
    stubWidth(grid, 800)
    ro.fire()
    const els = grid.querySelectorAll<HTMLElement>('oas-grid-item')
    expect(els[0]!.style.gridColumn).toBe('var(--oas-grid-item-column, span 12)')
    expect(els[1]!.style.gridColumn).toBe('var(--oas-grid-item-column, span 8)')
  })
})
