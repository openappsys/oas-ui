import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASMasonry } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}, withItems = true): OASMasonry {
  const el = new OASMasonry()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (withItems) {
    el.innerHTML = `
      <div class="card">卡片 A</div>
      <div class="card">卡片 B</div>
      <div class="card">卡片 C</div>
    `
  }
  document.body.appendChild(el)
  return el
}

function root(el: OASMasonry): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.masonry')!
}

/** 尺寸桩：happy-dom 不布局，getBoundingClientRect 恒 0；容器口径判定需注入宿主宽度 */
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

/** ResizeObserver 替身：收集回调，手动 fire 模拟宿主宽度变化（注入 contentRect = content box 宽） */
function stubResizeObserver(): { fire: (contentWidth?: number) => void } {
  const callbacks: Array<{
    cb: (entries?: ResizeObserverEntry[]) => void
    target: Element | null
    disconnected: boolean
  }> = []
  class FakeResizeObserver {
    private record: { cb: (entries?: ResizeObserverEntry[]) => void; target: Element | null; disconnected: boolean }
    constructor(cb: (entries?: ResizeObserverEntry[]) => void) {
      this.record = { cb, target: null, disconnected: false }
      callbacks.push(this.record)
    }
    observe(target: Element): void {
      this.record.target = target
    }
    unobserve(): void {}
    disconnect(): void {
      this.record.disconnected = true
    }
  }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  return {
    fire: (contentWidth) => {
      for (const inst of callbacks) {
        if (inst.disconnected) continue
        const entries =
          contentWidth === undefined || !inst.target
            ? undefined
            : [{ target: inst.target, contentRect: { width: contentWidth } }]
        inst.cb(entries as ResizeObserverEntry[] | undefined)
      }
    },
  }
}

describe('OASMasonry', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    window.innerWidth = 1024
    vi.restoreAllMocks()
  })

  it('无子项时渲染不报错', () => {
    expect(() => mount({}, false)).not.toThrow()
    const el = mount({}, false)
    expect(el.shadowRoot!.querySelectorAll('.masonry').length).toBe(1)
  })

  it('默认 columns=4、gap=8', () => {
    const el = mount()
    expect(root(el).style.columnCount).toBe('4')
    expect(root(el).style.columnGap).toBe('8px')
  })

  it('columns 属性生效', () => {
    const el = mount({ columns: '3' })
    expect(root(el).style.columnCount).toBe('3')
  })

  it('columns 非法值回退 1', () => {
    expect(root(mount({ columns: 'abc' })).style.columnCount).toBe('1')
    expect(root(mount({ columns: '0' })).style.columnCount).toBe('1')
    expect(root(mount({ columns: '-2' })).style.columnCount).toBe('1')
    expect(root(mount({ columns: '2.5' })).style.columnCount).toBe('1')
  })

  it('gap 属性生效', () => {
    expect(root(mount({ gap: '16' })).style.columnGap).toBe('16px')
  })

  it('gap 非法值回退默认 8', () => {
    expect(root(mount({ gap: 'abc' })).style.columnGap).toBe('8px')
    expect(root(mount({ gap: '-4' })).style.columnGap).toBe('8px')
  })

  it('子项经默认 slot 投影', () => {
    const el = mount()
    const slot = el.shadowRoot!.querySelector('slot')!
    expect(slot.assignedElements().length).toBe(3)
  })

  it('属性变化增量同步', () => {
    const el = mount({ columns: '2' })
    el.setAttribute('columns', '5')
    expect(root(el).style.columnCount).toBe('5')
  })

  it('样式包含 break-inside: avoid（子项不断列）', () => {
    const el = mount()
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('break-inside: avoid')
  })

  // ===== 布局批 3：响应式列数 / 行列间距 / fresh / column 指定列 =====

  function breakpointCss(el: OASMasonry): string {
    return readShadowStyleText(el.shadowRoot!, -1)
  }

  function orderClasses(el: OASMasonry): string[] {
    return Array.from(el.children).map((c) => c.className)
  }

  it('adoptedStyleSheets 赋值抛错时回退 <style data-oas-dynamic-style>', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '1 md:2')
    Object.defineProperty(el.shadowRoot!, 'adoptedStyleSheets', {
      configurable: true,
      get: () => [],
      set: () => {
        throw new DOMException('cross realm', 'NotAllowedError')
      },
    })
    expect(() => document.body.appendChild(el)).not.toThrow()
    const style = el.shadowRoot!.querySelector('style[data-oas-masonry-breakpoints]')
    expect(style?.textContent).toContain('@container oas-masonry (min-width: 768px)')
  })

  it('columns 断点简写：宿主 var() 兜底基础值 + shadow @container 规则注入（容器口径）', () => {
    const el = mount({ columns: '1 md:2 lg:4' })
    // 两层变量：公开通道（宿主可覆盖）优先，容器口径命中值兜底
    expect(root(el).style.columnCount).toBe('var(--oas-masonry-columns, var(--oas-masonry-columns-cq, 1))')
    const css = breakpointCss(el)
    expect(css).toContain('@container oas-masonry (min-width: 768px) { .masonry { --oas-masonry-columns-cq: 2 } }')
    expect(css).toContain('@container oas-masonry (min-width: 1024px) { .masonry { --oas-masonry-columns-cq: 4 } }')
    // 容器型挂在宿主（定宽 block）；带名查询防嵌套误命中
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('container-type: inline-size')
    expect(style).toContain('container-name: oas-masonry')
  })

  it('客户端动态断点走实例级 sheet：共享静态 sheet 在前、动态 sheet 在后，shadow 无 <style>', () => {
    const el = mount({ columns: '1 md:2' })
    expect(el.shadowRoot!.querySelector('style')).toBeNull()
    const sheets = el.shadowRoot!.adoptedStyleSheets
    expect(sheets.length).toBe(2)
    expect(readShadowStyleText(el.shadowRoot!, 0)).toContain('container-type: inline-size')
    expect(readShadowStyleText(el.shadowRoot!, 1)).toContain(
      '@container oas-masonry (min-width: 768px) { .masonry { --oas-masonry-columns-cq: 2 } }',
    )
    const other = mount({ columns: '2 md:3' })
    expect(other.shadowRoot!.adoptedStyleSheets[0]).toBe(sheets[0])
    expect(other.shadowRoot!.adoptedStyleSheets[1]).not.toBe(sheets[1])
    expect(readShadowStyleText(other.shadowRoot!, 1)).toContain('--oas-masonry-columns-cq: 3')
  })

  it('columns 非法断点名：丢弃该断点 + dev 告警（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ columns: '1 foo:3 md:2' })
    expect(root(el).style.columnCount).toBe('var(--oas-masonry-columns, var(--oas-masonry-columns-cq, 1))')
    const css = breakpointCss(el)
    expect(css).not.toContain('foo')
    expect(css).toContain('@container oas-masonry (min-width: 768px)')
    // 同值重复设置不再重复告警
    el.setAttribute('columns', '1 foo:3 md:2')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('columns 非法断点值：回落基础列数 + dev 告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ columns: '2 lg:abc' })
    const css = breakpointCss(el)
    expect(css).toContain('@container oas-masonry (min-width: 1024px) { .masonry { --oas-masonry-columns-cq: 2 } }')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('gap 两值「行 列」：行距走子项 margin-bottom 变量、列距走 column-gap', () => {
    const el = mount({ gap: '8 16' })
    expect(root(el).style.columnGap).toBe('16px')
    expect(root(el).style.getPropertyValue('--oas-masonry-item-gap')).toBe('8px')
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('margin-bottom: var(--oas-masonry-item-gap, var(--oas-space-2))')
  })

  it('gap 单值保持现状（仅列距），行距变量清空；纯数字补 px', () => {
    const el = mount({ gap: '16' })
    expect(root(el).style.columnGap).toBe('16px')
    expect(root(el).style.getPropertyValue('--oas-masonry-item-gap')).toBe('')
  })

  it('gap 非法 token：行距/列距各自回落默认 8', () => {
    expect(root(mount({ gap: '8 16 24' })).style.columnGap).toBe('8px')
    expect(root(mount({ gap: 'abc' })).style.columnGap).toBe('8px')
    expect(root(mount({ gap: '8 -16' })).style.columnGap).toBe('8px')
    const el = mount({ gap: '-2 16' })
    expect(root(el).style.getPropertyValue('--oas-masonry-item-gap')).toBe('8px')
  })

  it('fresh：ResizeObserver 监听子项，尺寸变化触发 update（重算机会）；移除后断开', () => {
    let roCallback: (() => void) | null = null
    let disconnected = 0
    class FakeResizeObserver {
      constructor(cb: () => void) {
        roCallback = cb
      }
      observe() {}
      disconnect() {
        disconnected++
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const el = mount({ fresh: '' })
    expect(typeof roCallback).toBe('function')
    const spy = vi.spyOn(el as unknown as { update: () => void }, 'update')
    roCallback!()
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
    // 移除 fresh：观察器断开
    el.removeAttribute('fresh')
    expect(disconnected, '移除 fresh 断开观察器（含既有子项）').toBe(4)
    el.remove()
    vi.unstubAllGlobals()
  })

  it('column 指定列：带 column 的子元素重排到目标列头部', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '2')
    el.innerHTML = `
      <div class="a" column="2">A</div>
      <div class="b">B</div>
      <div class="c">C</div>
      <div class="d" column="1">D</div>
    `
    document.body.appendChild(el)
    // 2 列、4 项 → 每列 ceil(4/2)=2 槽：column=1 → 槽 0，column=2 → 槽 2
    expect(orderClasses(el)).toEqual(['d', 'b', 'a', 'c'])
  })

  it('column 非法值（非数字/≤0/小数）：忽略不重排 + dev 告警（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = new OASMasonry()
    el.setAttribute('columns', '2')
    el.innerHTML = `
      <div class="a" column="abc">A</div>
      <div class="b">B</div>
      <div class="c" column="0">C</div>
      <div class="d" column="1.5">D</div>
      <div class="e">E</div>
    `
    document.body.appendChild(el)
    expect(orderClasses(el)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
    el.remove()
  })

  it('column 超出当前列数：忽略 + dev 告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = new OASMasonry()
    el.setAttribute('columns', '2')
    el.innerHTML = `
      <div class="a" column="3">A</div>
      <div class="b">B</div>
    `
    document.body.appendChild(el)
    expect(orderClasses(el)).toEqual(['a', 'b'])
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('column 与断点共存：列数变化（属性驱动）时按当前生效列数重算', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '2 lg:4')
    el.innerHTML = `
      <div class="a" column="1">A</div>
      <div class="b">B</div>
      <div class="c">C</div>
      <div class="d" column="2">D</div>
      <div class="e">E</div>
    `
    // 容器口径按宿主宽度判定：注入 1024 → lg 命中 → 4 列、5 项 → 每列 ceil(5/4)=2 槽
    stubWidth(el, 1024)
    document.body.appendChild(el)
    expect(orderClasses(el)).toEqual(['a', 'b', 'd', 'c', 'e'])
    // 移除断点改纯 2 列 → 每列 ceil(5/2)=3 槽，重排重算
    el.setAttribute('columns', '2')
    expect(orderClasses(el)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('column 与断点共存：宿主宽度穿越后重排按当前生效列数重算', () => {
    const ro = stubResizeObserver()
    const el = new OASMasonry()
    el.setAttribute('columns', '2 lg:4')
    el.innerHTML = `
      <div class="a" column="1">A</div>
      <div class="b">B</div>
      <div class="c">C</div>
      <div class="d" column="2">D</div>
      <div class="e">E</div>
    `
    stubWidth(el, 1024)
    document.body.appendChild(el)
    // 1024 容器 → lg 命中 → 4 列、5 项 → 每列 ceil(5/4)=2 槽
    expect(orderClasses(el)).toEqual(['a', 'b', 'd', 'c', 'e'])
    // 容器收窄到基础段（<640）→ 宽度观察回调按 2 列重算（contentRect 注入 content box 宽）
    stubWidth(el, 500)
    ro.fire(500)
    expect(orderClasses(el)).toEqual(['a', 'b', 'c', 'd', 'e'])
    el.remove()
  })

  it('宿主覆盖 --oas-masonry-columns 时钉列落位与渲染列数一致（JS 跟随 CSS 实际列数）', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '2 md:3 lg:4')
    el.innerHTML = `
      <div class="a">A</div>
      <div class="b">B</div>
      <div class="c" column="2">C</div>
      <div class="d">D</div>
    `
    stubWidth(el, 1200) // lg 命中 → 4 列
    document.body.appendChild(el)
    // 无覆盖：每列 ceil(4/4)=1 槽，column="2" 的 c 落到第 2 列头
    expect(orderClasses(el)).toEqual(['a', 'c', 'b', 'd'])
    // 宿主覆盖公开通道 → CSS 端列数恒定 3；JS 必须跟随（每列 ceil(4/3)=2 槽，c 落第 2 列首位）
    el.style.setProperty('--oas-masonry-columns', '3')
    el.requestUpdate()
    expect(orderClasses(el)).toEqual(['a', 'b', 'c', 'd'])
    el.remove()
  })

  it('宿主宽度在同一断点区间内变化不重排（命中列数未变则跳过 DOM 重排）', () => {
    const ro = stubResizeObserver()
    const el = new OASMasonry()
    el.setAttribute('columns', '1 md:2')
    el.innerHTML = `<div class="a">A</div><div class="b">B</div><div class="c">C</div><div class="d">D</div>`
    stubWidth(el, 800)
    document.body.appendChild(el)
    const before = orderClasses(el)
    const spy = vi.spyOn(el as unknown as { update: () => void }, 'update')
    stubWidth(el, 900) // 仍在 md 区间（768~1023）
    ro.fire(900)
    expect(spy, '命中列数未变：不触发重排').not.toHaveBeenCalled()
    expect(orderClasses(el)).toEqual(before)
    spy.mockRestore()
    el.remove()
  })

  // ===== items 数据驱动通道 =====

  function itemsEls(el: OASMasonry): HTMLElement[] {
    return [...el.shadowRoot!.querySelectorAll('.masonry-item')] as HTMLElement[]
  }

  it('items 渲染进 shadow .masonry：项数与文本断言', () => {
    const el = new OASMasonry()
    el.setAttribute('items', JSON.stringify([{ text: '卡片 A' }, { text: '卡片 B' }, { text: '卡片 C' }]))
    document.body.appendChild(el)
    const items = itemsEls(el)
    expect(items.length).toBe(3)
    expect(items[0]!.textContent).toBe('卡片 A')
    expect(items[1]!.textContent).toBe('卡片 B')
    expect(items[2]!.textContent).toBe('卡片 C')
    // 渲染项位于 .masonry 容器内（CSS columns 直接生效）
    const container = root(el)
    expect(container.querySelectorAll('.masonry-item').length).toBe(3)
    expect(container.classList.contains('masonry')).toBe(true)
  })

  it('items 显式优先：与 slot 子元素共存时只渲染 items', () => {
    const el = new OASMasonry()
    el.innerHTML = `
      <div class="card">slot 一</div>
      <div class="card">slot 二</div>
    `
    el.setAttribute('items', JSON.stringify([{ text: 'data 一' }, { text: 'data 二' }, { text: 'data 三' }]))
    document.body.appendChild(el)
    // 只渲染 items（3 项）；slot 隐藏、light DOM 子元素保留未被移除
    expect(itemsEls(el).length).toBe(3)
    expect(el.shadowRoot!.querySelector('slot')!.hidden).toBe(true)
    expect(el.children.length).toBe(2)
  })

  it('items property 数组赋值与 attribute JSON 字符串两形态等价', () => {
    const el = new OASMasonry()
    el.items = [{ text: 'P1' }, { text: 'P2' }]
    document.body.appendChild(el)
    // property 赋值反射为 attribute JSON 字符串，走同一解析链路
    expect(el.getAttribute('items')).toBe('[{"text":"P1"},{"text":"P2"}]')
    expect(itemsEls(el).map((i) => i.textContent)).toEqual(['P1', 'P2'])
    // attribute 形态增量更新
    el.setAttribute('items', JSON.stringify([{ text: 'A' }, { text: 'B' }, { text: 'C' }]))
    expect(itemsEls(el).map((i) => i.textContent)).toEqual(['A', 'B', 'C'])
  })

  it('items 非法 JSON：回落 slot 通道 + dev 告警（同值去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = new OASMasonry()
    el.innerHTML = `<div class="card">slot 卡</div>`
    el.setAttribute('items', '{broken json')
    document.body.appendChild(el)
    expect(itemsEls(el).length).toBe(0)
    expect(el.shadowRoot!.querySelector('slot')!.hidden).toBe(false)
    expect(el.children.length).toBe(1)
    // 非数组 JSON 同样回落 slot + 告警
    el.setAttribute('items', '{"a":1}')
    expect(itemsEls(el).length).toBe(0)
    expect(warn).toHaveBeenCalledTimes(2)
    // 同值重复设置不再重复告警
    el.setAttribute('items', '{broken json')
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
    el.remove()
  })

  it('items height/column 字段生效：min-height + 按列重排（复用现有逻辑）', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '2')
    el.items = [
      { text: 'A', column: 2 },
      { text: 'B' },
      { text: 'C' },
      { text: 'D', column: 1 },
      { text: 'E', height: 120 },
    ]
    document.body.appendChild(el)
    // 2 列、5 项 → 每列 ceil(5/2)=3 槽：column=1 → 槽 0、column=2 → 槽 3
    expect(itemsEls(el).map((i) => i.textContent)).toEqual(['D', 'B', 'C', 'A', 'E'])
    // height 字段 → min-height
    const heightItem = itemsEls(el).find((i) => i.textContent === 'E')!
    expect(heightItem.style.minHeight).toBe('120px')
  })

  it('items 与断点列数共存：渲染项在 columns 容器内 + @container 规则注入', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '1 md:2 lg:4')
    el.items = [{ text: 'A' }, { text: 'B' }, { text: 'C' }, { text: 'D' }]
    document.body.appendChild(el)
    expect(root(el).style.columnCount).toBe('var(--oas-masonry-columns, var(--oas-masonry-columns-cq, 1))')
    const css = breakpointCss(el)
    expect(css).toContain('@container oas-masonry (min-width: 768px) { .masonry { --oas-masonry-columns-cq: 2 } }')
    expect(css).toContain('@container oas-masonry (min-width: 1024px) { .masonry { --oas-masonry-columns-cq: 4 } }')
    expect(root(el).querySelectorAll('.masonry-item').length).toBe(4)
  })

  it('空 items 数组回落 slot 通道（零回归）', () => {
    const el = new OASMasonry()
    el.innerHTML = `<div class="card">A</div><div class="card">B</div>`
    el.setAttribute('items', '[]')
    document.body.appendChild(el)
    expect(itemsEls(el).length).toBe(0)
    const slot = el.shadowRoot!.querySelector('slot')!
    expect(slot.hidden).toBe(false)
    expect(slot.assignedElements().length).toBe(2)
  })

  it('gap 两值行距变量同样作用于 items 渲染项（样式断言）', () => {
    const el = new OASMasonry()
    el.setAttribute('gap', '12 24')
    el.items = [{ text: 'A' }]
    document.body.appendChild(el)
    expect(root(el).style.columnGap).toBe('24px')
    expect(root(el).style.getPropertyValue('--oas-masonry-item-gap')).toBe('12px')
    // 渲染项类规则含 break-inside: avoid 与 margin-bottom 行距变量（对齐 slot 子项）
    const style = readShadowStyleText(el.shadowRoot!)
    expect(style).toContain('.masonry-item')
    expect(style).toContain('break-inside: avoid')
    expect(style).toContain('margin-bottom: var(--oas-masonry-item-gap, var(--oas-space-2))')
  })

  it('fresh：RO 同时监听 items 渲染项（而非 light DOM 子项）', () => {
    let observed: Element[] = []
    class FakeResizeObserver {
      observe(el: Element) {
        observed.push(el)
      }
      disconnect() {
        observed = []
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const el = new OASMasonry()
    el.setAttribute('fresh', '')
    el.innerHTML = `<div class="card">slot</div>`
    el.items = [{ text: 'A' }, { text: 'B' }]
    document.body.appendChild(el)
    // 监听的是渲染项（.masonry-item × 2），而非 light DOM 子项
    expect(observed.length).toBe(2)
    expect(observed.every((o) => o.classList.contains('masonry-item'))).toBe(true)
    el.remove()
    vi.unstubAllGlobals()
  })
})

describe('OASMasonry sequential（顺序瀑布流，PRD）', () => {
  /** light DOM 子元素类名序（slot 通道重排断言） */
  function orderOf(el: OASMasonry): string[] {
    return Array.from(el.children).map((c) => c.className)
  }

  /** items 渲染项文本序 */
  function textsOf(el: OASMasonry): (string | null)[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.masonry-item')].map((i) => i.textContent)
  }

  function mountLight(attrs: Record<string, string>, classes: string[]): OASMasonry {
    const el = new OASMasonry()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.innerHTML = classes.map((c) => `<div class="${c}">${c}</div>`).join('')
    document.body.appendChild(el)
    return el
  }

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    window.innerWidth = 1024
    vi.restoreAllMocks()
  })

  it('sequential 进 observedAttributes', () => {
    expect(OASMasonry.observedAttributes).toContain('sequential')
  })

  it('sequential：按原始顺序逐列轮转填充（1→列1、2→列2、…循环）', () => {
    // 6 项 / 3 列 → 列1: 1,4；列2: 2,5；列3: 3,6 → DOM 序 [1,4,2,5,3,6]（CSS columns 均衡 2/2/2）
    const el = mountLight({ columns: '3' }, ['i1', 'i2', 'i3', 'i4', 'i5', 'i6'])
    el.setAttribute('sequential', '')
    expect(orderOf(el)).toEqual(['i1', 'i4', 'i2', 'i5', 'i3', 'i6'])
  })

  it('sequential：列数大于项数时逐列各占一项（多余列空置）', () => {
    const el = mountLight({ columns: '4' }, ['a', 'b'])
    el.setAttribute('sequential', '')
    expect(orderOf(el)).toEqual(['a', 'b'])
  })

  it('sequential 优先：忽略子项 column 指定列（两模式互斥，sequential 生效）', () => {
    const el = mountLight({ columns: '2' }, ['a', 'b', 'c', 'd'])
    el.children[0]!.setAttribute('column', '2')
    el.setAttribute('sequential', '')
    // column=2 被忽略：全部按轮转 → DOM 序 [a,c,b,d]
    expect(orderOf(el)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('sequential：items 数据驱动通道同样轮转', () => {
    const el = new OASMasonry()
    el.setAttribute('columns', '4')
    el.setAttribute('sequential', '')
    el.items = [{ text: 'A' }, { text: 'B' }, { text: 'C' }, { text: 'D' }, { text: 'E' }]
    document.body.appendChild(el)
    // 5 项 / 4 列 → 列1: A,E；列2: B；列3: C；列4: D → DOM 序 [A,E,B,C,D]
    expect(textsOf(el)).toEqual(['A', 'E', 'B', 'C', 'D'])
  })

  it('sequential 与断点共存：按当前生效列数重算', () => {
    const el = mountLight({ columns: '2 lg:4' }, ['a', 'b', 'c', 'd', 'e'])
    // 容器口径按宿主宽度判定：注入 1024 → lg 命中
    stubWidth(el, 1024)
    el.setAttribute('sequential', '')
    // 4 列：列1: a,e；列2: b；列3: c；列4: d
    expect(orderOf(el)).toEqual(['a', 'e', 'b', 'c', 'd'])
    // 改纯 2 列 → 列1: a,c,e；列2: b,d
    el.setAttribute('columns', '2')
    expect(orderOf(el)).toEqual(['a', 'c', 'e', 'b', 'd'])
  })

  it('移除 sequential 后停止重排（DOM 保持既有重排结果，与 column 指定列行为一致）；重开按当前序重新捕获', () => {
    const el = mountLight({ columns: '3' }, ['i1', 'i2', 'i3', 'i4', 'i5', 'i6'])
    el.setAttribute('sequential', '')
    expect(orderOf(el)).toEqual(['i1', 'i4', 'i2', 'i5', 'i3', 'i6'])
    el.removeAttribute('sequential')
    // 物理重排不回溯（既有 column 通道同款持久化语义）；后续 update 不再重排
    el.setAttribute('columns', '2')
    expect(orderOf(el)).toEqual(['i1', 'i4', 'i2', 'i5', 'i3', 'i6'])
    // 重新开启：按当前 DOM 序重新捕获为原始序（2 列轮转作用于 3 列轮转序 → 恰还原原序）
    el.setAttribute('sequential', '')
    expect(orderOf(el)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5', 'i6'])
  })
})
