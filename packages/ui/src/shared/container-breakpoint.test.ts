import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  BREAKPOINT_MIN_WIDTH_PX,
  activeBreakpointName,
  elementInlineSize,
  observeInlineSize,
} from './container-breakpoint.js'

/** 尺寸桩：给元素一个固定宽度（happy-dom 不布局，getBoundingClientRect 恒为 0） */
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

type EntryStub = {
  target: Element
  contentRect?: { width?: number }
  contentBoxSize?: Array<{ inlineSize?: number; blockSize?: number }> | { inlineSize?: number; blockSize?: number }
}

/** ResizeObserver 替身：记录实例与观察目标，手动 fire 模拟尺寸变化（可注入 contentRect / contentBoxSize 宽） */
function stubResizeObserver(): {
  instances: Array<{
    cb: (entries?: ResizeObserverEntry[]) => void
    targets: Element[]
    unobserved: Element[]
    disconnected: boolean
  }>
  fire: (entries?: EntryStub[]) => void
} {
  const instances: Array<{
    cb: (entries?: ResizeObserverEntry[]) => void
    targets: Element[]
    unobserved: Element[]
    disconnected: boolean
  }> = []
  class FakeResizeObserver {
    private record: {
      cb: (entries?: ResizeObserverEntry[]) => void
      targets: Element[]
      unobserved: Element[]
      disconnected: boolean
    }
    constructor(cb: (entries?: ResizeObserverEntry[]) => void) {
      this.record = { cb, targets: [], unobserved: [], disconnected: false }
      instances.push(this.record)
    }
    observe(target: Element): void {
      this.record.targets.push(target)
    }
    unobserve(target: Element): void {
      this.record.unobserved.push(target)
    }
    disconnect(): void {
      this.record.disconnected = true
    }
  }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  return {
    instances,
    fire: (entries) => {
      for (const inst of instances) {
        if (!inst.disconnected) inst.cb(entries as unknown as ResizeObserverEntry[] | undefined)
      }
    },
  }
}

/** 最小 DOMRect 桩：只给 measureContentWidth 用到的 width */
function stubRectWidth(el: Element, width: number, onRead?: () => void): void {
  el.getBoundingClientRect = () => {
    onRead?.()
    return { width, height: 0, top: 0, left: 0, right: width, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
  }
}

describe('container-breakpoint', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('断点表与简写协议一致：sm 640 / md 768 / lg 1024 / xl 1280', () => {
    expect(BREAKPOINT_MIN_WIDTH_PX).toEqual({ sm: 640, md: 768, lg: 1024, xl: 1280 })
  })

  it('activeBreakpointName：min-width 级联边界（每档下沿命中、上沿仍属前一档）', () => {
    const cases: Array<[number, string]> = [
      [0, ''],
      [-10, ''],
      [Number.NaN, ''],
      [1, ''],
      [639, ''],
      [640, 'sm'],
      [767, 'sm'],
      [768, 'md'],
      [1023, 'md'],
      [1024, 'lg'],
      [1279, 'lg'],
      [1280, 'xl'],
      [4096, 'xl'],
    ]
    for (const [width, expected] of cases) {
      expect(activeBreakpointName(width), `宽度 ${width}`).toBe(expected)
    }
  })

  it('elementInlineSize：读 content box 宽（gBCR 扣减 padding / border）；未布局/无测量能力返回 0', () => {
    const el = document.createElement('div')
    expect(elementInlineSize(el)).toBe(0)
    stubWidth(el, 412.5)
    expect(elementInlineSize(el)).toBe(412.5)

    // 宿主带 padding / border 时扣减到 content box（@container 的判定口径）
    vi.stubGlobal('getComputedStyle', () => ({
      paddingLeft: '10px',
      paddingRight: '6px',
      borderLeftWidth: '1px',
      borderRightWidth: '1px',
    }))
    expect(elementInlineSize(el)).toBe(394.5)
  })

  it('observeInlineSize：contentRect 宽（content box）进测量缓存，elementInlineSize 读它而非 gBCR', () => {
    const { fire } = stubResizeObserver()
    const el = document.createElement('div')
    document.body.appendChild(el)
    stubWidth(el, 500) // border box 桩
    const cb = vi.fn()
    observeInlineSize(el, cb)

    // 回调注入 contentRect（content box 口径）→ 缓存生效，gBCR 被忽略
    const contentRect = { width: 460 }
    fire([{ target: el, contentRect }])
    expect(cb).toHaveBeenCalledTimes(1)
    expect(elementInlineSize(el)).toBe(460)

    // 无 entry 的 fire（环境不给 entries）→ 回退 gBCR 测量，不读旧缓存
    fire()
    expect(elementInlineSize(el)).toBe(500)
  })

  it('observeInlineSize：同一元素多订阅者共享一个观察器，fire 后逐个回调', () => {
    const { instances, fire } = stubResizeObserver()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const a = vi.fn()
    const b = vi.fn()
    const disposeA = observeInlineSize(el, a)
    const disposeB = observeInlineSize(el, b)

    expect(instances.length).toBe(1)
    expect(instances[0]!.targets).toEqual([el])
    fire()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)

    // 释放一个订阅者：观察器保留（另一个订阅者仍在）
    disposeA()
    expect(instances[0]!.disconnected).toBe(false)
    fire()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)

    // 释放最后一个：断开并注销；再订阅重新建观察器
    disposeB()
    expect(instances[0]!.disconnected).toBe(true)
    observeInlineSize(el, a)()
    expect(instances.length).toBe(2)
    expect(instances[1]!.disconnected).toBe(true)
  })

  it('observeInlineSize：释放幂等（重复调用不重复断开、不影响其余订阅者）', () => {
    const { instances } = stubResizeObserver()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const cb = vi.fn()
    const dispose = observeInlineSize(el, cb)
    const other = observeInlineSize(el, vi.fn())
    dispose()
    dispose()
    expect(instances[0]!.disconnected).toBe(false)
    other()
    expect(instances[0]!.disconnected).toBe(true)
  })

  it('observeInlineSize：多元素共享一个 ResizeObserver；释放单个元素仅 unobserve 自身，全部释放才断开', () => {
    const { instances, fire } = stubResizeObserver()
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.appendChild(a)
    document.body.appendChild(b)
    const cbA = vi.fn()
    const cbB = vi.fn()
    const disposeA = observeInlineSize(a, cbA)
    const disposeB = observeInlineSize(b, cbB)

    expect(instances.length).toBe(1)
    expect(instances[0]!.targets).toEqual([a, b])

    fire([
      { target: a, contentRect: { width: 500 } },
      { target: b, contentRect: { width: 600 } },
    ])
    expect(cbA).toHaveBeenCalledTimes(1)
    expect(cbB).toHaveBeenCalledTimes(1)

    disposeA()
    expect(instances[0]!.disconnected).toBe(false)
    expect(instances[0]!.unobserved).toEqual([a])
    fire([{ target: b, contentRect: { width: 620 } }])
    expect(cbA).toHaveBeenCalledTimes(1)
    expect(cbB).toHaveBeenCalledTimes(2)

    disposeB()
    expect(instances[0]!.disconnected).toBe(true)
  })

  it('observeInlineSize：一帧 20 个 entry 先全部只读再统一派发（读写不交错）', () => {
    const { instances, fire } = stubResizeObserver()
    const log: string[] = []
    const els: HTMLElement[] = []
    for (let i = 0; i < 20; i++) {
      const el = document.createElement('div')
      document.body.appendChild(el)
      stubRectWidth(el, 400 + i, () => log.push(`read:${i}`))
      observeInlineSize(el, () => log.push(`cb:${i}`))
      els.push(el)
    }
    expect(instances.length, '共享一个观察器').toBe(1)

    log.length = 0
    fire(els.map((target) => ({ target })))
    const reads = Array.from({ length: 20 }, (_, i) => `read:${i}`)
    const callbacks = Array.from({ length: 20 }, (_, i) => `cb:${i}`)
    expect(log.slice(0, 20), '第一阶段全部只读').toEqual(reads)
    expect(log.slice(20), '第二阶段统一派发回调').toEqual(callbacks)
    els.forEach((el, i) => expect(elementInlineSize(el)).toBe(400 + i))
  })

  it('observeInlineSize：混合 entry（部分带宽、部分回退 gBCR + getComputedStyle）全部读取先于任何 DOM 属性写入', () => {
    const { fire } = stubResizeObserver()
    const log: string[] = []
    const els: HTMLElement[] = []
    const count = 12
    for (let i = 0; i < count; i++) {
      const el = document.createElement('div')
      el.id = `item-${i}`
      document.body.appendChild(el)
      stubRectWidth(el, 700 + i, () => log.push(`read:${i}`))
      observeInlineSize(el, () => {
        // 消费方真实回写：读缓存宽度 + 写 DOM 属性（如 grid-item 的 grid-column / data 属性）
        const w = elementInlineSize(el)
        el.setAttribute('data-span-width', String(w))
      })
      els.push(el)
    }
    const setAttrSpy = vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (name === 'data-span-width') log.push(`write:${this.id.replace('item-', '')}`)
    })
    const computedSpy = vi.fn((el: Element) => {
      log.push(`style:${(el as HTMLElement).id.replace('item-', '')}`)
      return {
        paddingLeft: '0px',
        paddingRight: '0px',
        borderLeftWidth: '0px',
        borderRightWidth: '0px',
      } as CSSStyleDeclaration
    })
    vi.stubGlobal('getComputedStyle', computedSpy)

    log.length = 0
    fire(
      els.map((target, i) =>
        i % 2 === 0
          ? { target, contentBoxSize: [{ inlineSize: 800 + i, blockSize: 0 }] }
          : { target, contentRect: { width: 700 + i } },
      ),
    )
    // 第二帧：奇数项去掉 contentRect 宽 → 走 gBCR + getComputedStyle 回退测量
    fire(
      els.map((target, i) =>
        i % 2 === 0 ? { target, contentBoxSize: [{ inlineSize: 810 + i, blockSize: 0 }] } : { target },
      ),
    )

    expect(setAttrSpy).toHaveBeenCalledTimes(count * 2)
    // 第一帧全部走 entry.contentBoxSize / contentRect（零 gBCR），只产生 12 条写入
    expect(log.slice(0, count)).toEqual(Array.from({ length: count }, (_, i) => `write:${i}`))
    // 第二帧只有奇数项回退 gBCR / getComputedStyle，且全部排在任何 write 之前
    const frame2 = log.slice(count)
    const odd = [1, 3, 5, 7, 9, 11]
    const expectedReads = odd.flatMap((i) => [`read:${i}`, `style:${i}`])
    const expectedWrites = Array.from({ length: count }, (_, i) => `write:${i}`)
    expect(frame2, '第二帧全部布局/样式读取先于任何 DOM 写入').toEqual([...expectedReads, ...expectedWrites])
    expect(
      frame2.findIndex((entry) => entry.startsWith('write:')),
      '首个 DOM 写入下标 = 读取总数',
    ).toBe(expectedReads.length)
  })

  it('observeInlineSize：同一容器多订阅者（grid-item 模式）首订阅回调写 DOM（mock setAttribute）后，后续订阅读缓存不再触发 gBCR', () => {
    const { fire } = stubResizeObserver()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const log: string[] = []
    stubRectWidth(container, 768, () => log.push('read:container'))
    vi.stubGlobal('getComputedStyle', () => {
      log.push('style:container')
      return {
        paddingLeft: '0px',
        paddingRight: '0px',
        borderLeftWidth: '0px',
        borderRightWidth: '0px',
      } as CSSStyleDeclaration
    })

    const items = Array.from({ length: 8 }, (_, i) => {
      const item = document.createElement('div')
      item.id = `cell-${i}`
      document.body.appendChild(item)
      return item
    })
    const gbcrSpy = vi.spyOn(container, 'getBoundingClientRect')
    for (const [i, item] of items.entries()) {
      observeInlineSize(container, () => {
        // 每个 grid-item 读容器宽并写自身属性；只有首个订阅者可能触发测量，其余必须命中缓存
        log.push(`cb-read:${i}:${elementInlineSize(container)}`)
        item.setAttribute('data-col', '12')
      })
    }
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (this: Element, name: string) {
      if (name === 'data-col') log.push(`write:${this.id.replace('cell-', '')}`)
    })

    fire([{ target: container }])
    expect(gbcrSpy, '一帧 N 个订阅者共享一次回退测量').toHaveBeenCalledTimes(1)
    const expected = [
      'read:container',
      'style:container',
      ...items.flatMap((_, i) => [`cb-read:${i}:768`, `write:${i}`]),
    ]
    expect(log).toEqual(expected)
  })

  it('observeInlineSize：优先 contentBoxSize（零布局读取），其次 contentRect，都没有才回退 gBCR', () => {
    const { fire } = stubResizeObserver()
    const a = document.createElement('div')
    const b = document.createElement('div')
    const c = document.createElement('div')
    for (const el of [a, b, c]) {
      document.body.appendChild(el)
      observeInlineSize(el, vi.fn())
    }
    const gbcrReads: string[] = []
    stubRectWidth(a, 999, () => gbcrReads.push('a'))
    stubRectWidth(b, 999, () => gbcrReads.push('b'))
    stubRectWidth(c, 999, () => gbcrReads.push('c'))

    fire([
      { target: a, contentBoxSize: [{ inlineSize: 611, blockSize: 0 }], contentRect: { width: 622 } },
      { target: b, contentBoxSize: { inlineSize: 633, blockSize: 0 }, contentRect: { width: 644 } },
      { target: c, contentRect: { width: 655 } },
    ])
    expect(elementInlineSize(a)).toBe(611)
    expect(elementInlineSize(b)).toBe(633)
    expect(elementInlineSize(c)).toBe(655)
    expect(gbcrReads, 'entry 提供 content-box 宽时不触发布局读取').toEqual([])

    // 三者都没有有效宽度（如替身只给 target）→ 回退 gBCR 测量
    fire([{ target: a }])
    expect(gbcrReads).toEqual(['a'])
    expect(elementInlineSize(a)).toBe(999)

    // contentBoxSize 的 inlineSize 非法/非有限时退回 contentRect
    fire([{ target: a, contentBoxSize: [{ inlineSize: Number.NaN }], contentRect: { width: 640 } }])
    expect(elementInlineSize(a)).toBe(640)
  })

  it('observeInlineSize：同宽去重（同宽不重复派发）与断档回调（跨断点更新宽度与档位）', () => {
    const { fire } = stubResizeObserver()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const seen: string[] = []
    const cb = vi.fn(() => seen.push(activeBreakpointName(elementInlineSize(el))))
    observeInlineSize(el, cb)

    fire([{ target: el, contentRect: { width: 600 } }])
    expect(cb).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([''])

    // 同宽重复触发：去重，不重复派发
    fire([{ target: el, contentRect: { width: 600 } }])
    expect(cb).toHaveBeenCalledTimes(1)

    // 跨越 sm(640) 阈值：档位变化触发回调，缓存已先写入新宽
    fire([{ target: el, contentRect: { width: 700 } }])
    expect(cb).toHaveBeenCalledTimes(2)
    expect(seen).toEqual(['', 'sm'])
    expect(elementInlineSize(el)).toBe(700)
  })

  it('observeInlineSize：同帧多 entry 只派发变化项（同宽项去重）', () => {
    const { fire } = stubResizeObserver()
    const a = document.createElement('div')
    const b = document.createElement('div')
    document.body.appendChild(a)
    document.body.appendChild(b)
    const cbA = vi.fn()
    const cbB = vi.fn()
    observeInlineSize(a, cbA)
    observeInlineSize(b, cbB)

    fire([
      { target: a, contentRect: { width: 500 } },
      { target: b, contentRect: { width: 700 } },
    ])
    expect(cbA).toHaveBeenCalledTimes(1)
    expect(cbB).toHaveBeenCalledTimes(1)

    fire([
      { target: a, contentRect: { width: 500 } },
      { target: b, contentRect: { width: 720 } },
    ])
    expect(cbA, '同宽去重').toHaveBeenCalledTimes(1)
    expect(cbB).toHaveBeenCalledTimes(2)
  })

  it('observeInlineSize：末个订阅者释放后重订阅，同宽首发仍派发（不沿用旧缓存去重）', () => {
    const { fire } = stubResizeObserver()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const first = vi.fn()
    const disposeFirst = observeInlineSize(el, first)
    fire([{ target: el, contentRect: { width: 600 } }])
    expect(first).toHaveBeenCalledTimes(1)

    disposeFirst()
    const second = vi.fn()
    observeInlineSize(el, second)
    fire([{ target: el, contentRect: { width: 600 } }])
    expect(second, '重订阅首发同宽不应被旧缓存去重吞掉').toHaveBeenCalledTimes(1)
    expect(elementInlineSize(el)).toBe(600)
  })

  it('无 ResizeObserver 环境（SSR）：返回空释放函数、不抛错', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const el = document.createElement('div')
    const dispose = observeInlineSize(el, () => {})
    expect(typeof dispose).toBe('function')
    expect(() => dispose()).not.toThrow()
  })
})
