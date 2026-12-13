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

/** ResizeObserver 替身：记录实例与观察目标，手动 fire 模拟尺寸变化（可注入 contentRect 宽） */
function stubResizeObserver(): {
  instances: Array<{ cb: (entries?: ResizeObserverEntry[]) => void; targets: Element[]; disconnected: boolean }>
  fire: (entries?: Array<{ target: Element; contentRect: { width: number } }>) => void
} {
  const instances: Array<{ cb: (entries?: ResizeObserverEntry[]) => void; targets: Element[]; disconnected: boolean }> =
    []
  class FakeResizeObserver {
    private record: { cb: (entries?: ResizeObserverEntry[]) => void; targets: Element[]; disconnected: boolean }
    constructor(cb: (entries?: ResizeObserverEntry[]) => void) {
      this.record = { cb, targets: [], disconnected: false }
      instances.push(this.record)
    }
    observe(target: Element): void {
      this.record.targets.push(target)
    }
    unobserve(): void {}
    disconnect(): void {
      this.record.disconnected = true
    }
  }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  return {
    instances,
    fire: (entries) => {
      for (const inst of instances) {
        if (!inst.disconnected) inst.cb(entries as ResizeObserverEntry[] | undefined)
      }
    },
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

  it('无 ResizeObserver 环境（SSR）：返回空释放函数、不抛错', () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const el = document.createElement('div')
    const dispose = observeInlineSize(el, () => {})
    expect(typeof dispose).toBe('function')
    expect(() => dispose()).not.toThrow()
  })
})
