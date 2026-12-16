import { describe, it, expect, vi, afterEach } from 'vitest'
import { getKeyboardInset, isSoftKeyboardVisible, subscribeSoftKeyboard } from './soft-keyboard.js'

/**
 * 可视化视口桩：只实现模块真正用到的最小面（height + resize/scroll 监听）。
 * 组件与模块都不直接 import window，测试一律显式传桩对象，避免全局 mock 互相污染。
 */
interface FakeViewport {
  height: number
  width: number
  offsetTop: number
  scale: number
  listeners: Map<string, Set<() => void>>
  addEventListener: (type: string, fn: () => void) => void
  removeEventListener: (type: string, fn: () => void) => void
}

interface FakeWindow {
  win: Window
  viewport: FakeViewport | null
  /** 改可视高度并派发指定事件（模拟键盘弹出/收起时的 vv 变化） */
  resizeTo: (height: number, type?: 'resize' | 'scroll') => void
  /** 改可视视口在布局视口内的垂直偏移并派发指定事件（模拟键盘把可视带推起） */
  moveTo: (offsetTop: number, type?: 'resize' | 'scroll') => void
  listenerCount: () => number
}

function fakeWindow(innerHeight: number, viewportHeight: number | null, offsetTop = 0): FakeWindow {
  let viewport: FakeViewport | null = null
  if (viewportHeight != null) {
    const listeners = new Map<string, Set<() => void>>()
    viewport = {
      height: viewportHeight,
      width: 390,
      offsetTop,
      scale: 1,
      listeners,
      addEventListener(type, fn) {
        let set = listeners.get(type)
        if (!set) listeners.set(type, (set = new Set()))
        set.add(fn)
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn)
      },
    }
  }
  return {
    win: { innerHeight, visualViewport: viewport } as unknown as Window,
    viewport,
    resizeTo(height, type = 'resize') {
      if (!viewport) throw new Error('该桩没有 visualViewport')
      viewport.height = height
      for (const fn of viewport.listeners.get(type) ?? []) fn()
    },
    moveTo(offsetTop, type = 'scroll') {
      if (!viewport) throw new Error('该桩没有 visualViewport')
      viewport.offsetTop = offsetTop
      for (const fn of viewport.listeners.get(type) ?? []) fn()
    },
    listenerCount() {
      if (!viewport) return 0
      let total = 0
      for (const set of viewport.listeners.values()) total += set.size
      return total
    },
  }
}

describe('shared/soft-keyboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('getKeyboardInset：键盘内插估计', () => {
    it('iOS offset 型：布局视口不变、可视视口缩小 → 内插 = 键盘高度', () => {
      // iPhone 竖屏：innerHeight 844，键盘弹出后 vv.height 536（键盘 ~308px，可视带仍贴布局顶，
      // offsetTop=0——被键盘遮住的是布局视口底部 [536, 844] 段）
      const f = fakeWindow(844, 536, 0)
      expect(getKeyboardInset(f.win)).toBe(308)
    })

    it('键盘伴随 offsetTop 推起：内插 = innerHeight - offsetTop - height（真实底部遮挡）', () => {
      // iOS 键盘弹出同时把可视带在布局视口内推上去：内插 800 - 100 - 300 = 400，
      // 而不是旧实现的 800 - 300 = 500（把已被推出布局顶的 100px 也错算成遮挡）
      const f = fakeWindow(800, 300, 100)
      expect(getKeyboardInset(f.win)).toBe(400)
    })

    it('offsetTop = 0（常规桌面 / 键盘未推起）：与旧口径逐值一致', () => {
      expect(getKeyboardInset(fakeWindow(844, 544).win)).toBe(300)
    })

    it('负 offsetTop（iOS 橡皮筋上探）：可视带越过布局顶，底部遮挡相应增大', () => {
      // 可视带 [-50, 486]：键盘顶在 486，布局底 844 → 遮挡 358
      expect(getKeyboardInset(fakeWindow(844, 536, -50).win)).toBe(358)
    })

    it('Android resize 型：布局视口随键盘同步缩小 → 内插 0（布局已避让，无额外内插）', () => {
      // Android Chrome：键盘弹出时 innerHeight 与 vv.height 同为 536
      const f = fakeWindow(536, 536)
      expect(getKeyboardInset(f.win)).toBe(0)
    })

    it('无 visualViewport（SSR / 桌面 / 老引擎）→ 0', () => {
      expect(getKeyboardInset(fakeWindow(844, null).win)).toBe(0)
    })

    it('可视视口大于布局视口（异常时序 / 桌面缩放）钳到 0，不返回负值', () => {
      expect(getKeyboardInset(fakeWindow(600, 700).win)).toBe(0)
    })

    it('可视视口高度为 0（过渡态）按无键盘处理，不把整屏算成键盘', () => {
      expect(getKeyboardInset(fakeWindow(844, 0).win)).toBe(0)
    })

    it('未显式传 window 时用全局 window，环境无 vv 也不抛错', () => {
      expect(() => getKeyboardInset()).not.toThrow()
      expect(getKeyboardInset()).toBe(0)
    })
  })

  describe('isSoftKeyboardVisible：键盘可见判定', () => {
    it('内插 300 ≥ 默认阈值 120 → 键盘可见', () => {
      expect(isSoftKeyboardVisible(fakeWindow(844, 544).win)).toBe(true)
    })

    it('工具栏伸缩量级（内插 96）不误判为键盘', () => {
      // 地址栏/底部工具栏收起展开约 60-100px；阈值 120 留出余量
      expect(isSoftKeyboardVisible(fakeWindow(844, 748).win)).toBe(false)
    })

    it('阈值可配：minInset 60 时 96px 内插视为键盘可见；minInset 400 时 300px 不算', () => {
      const f = fakeWindow(844, 748)
      expect(isSoftKeyboardVisible(f.win, { minInset: 60 })).toBe(true)
      const g = fakeWindow(844, 544)
      expect(isSoftKeyboardVisible(g.win, { minInset: 400 })).toBe(false)
    })

    it('无 visualViewport → 恒 false（桌面不产生键盘态）', () => {
      expect(isSoftKeyboardVisible(fakeWindow(844, null).win)).toBe(false)
    })

    it('minInset: 0 只要求存在真实内插：无 vv / 内插 0 → false，内插 50 → true', () => {
      // `inset >= 0` 恒真会让桌面（无 vv）也被判成键盘可见——阈值 0 不能改变「0 = 无键盘」语义
      expect(isSoftKeyboardVisible(fakeWindow(844, null).win, { minInset: 0 })).toBe(false)
      expect(isSoftKeyboardVisible(fakeWindow(844, 844).win, { minInset: 0 }), '内插 0 → 无键盘').toBe(false)
      expect(isSoftKeyboardVisible(fakeWindow(844, 794).win, { minInset: 0 }), '内插 50 → 键盘可见').toBe(true)
    })
  })

  describe('subscribeSoftKeyboard：订阅（resize + scroll 双监听、去重、清理）', () => {
    it('订阅即回调一次当前内插（打开时键盘已在也能立刻同步）', () => {
      const f = fakeWindow(844, 544)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      expect(cb).toHaveBeenCalledTimes(1)
      expect(cb).toHaveBeenLastCalledWith(300, true)
      release()
    })

    it('resize 与 scroll 两类事件都能驱动回调（iOS 键盘弹出同时触发 scroll）', () => {
      const f = fakeWindow(844, 844)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      cb.mockClear()
      f.resizeTo(544, 'resize')
      expect(cb).toHaveBeenLastCalledWith(300, true)
      f.resizeTo(400, 'scroll')
      expect(cb).toHaveBeenLastCalledWith(444, true)
      release()
    })

    it('内插值不变的重复事件不回调（去重）', () => {
      const f = fakeWindow(844, 844)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      cb.mockClear()
      f.resizeTo(844, 'resize')
      f.resizeTo(844, 'scroll')
      expect(cb).not.toHaveBeenCalled()
      release()
    })

    it('offsetTop 变化（键盘推起可视带）驱动回调：内插随 offsetTop 重新计算', () => {
      // iOS 键盘弹出路径：高度先缩（resize），随后把可视带推上去（scroll 改 offsetTop）——
      // 只按 height 算内插会因内插值未变而漏报，必须把 offsetTop 纳入内插口径
      const f = fakeWindow(800, 500, 0)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      expect(cb).toHaveBeenLastCalledWith(300, true)
      cb.mockClear()
      f.moveTo(120, 'scroll') // 内插：300 → 800 - 120 - 500 = 180
      expect(cb).toHaveBeenLastCalledWith(180, true)
      release()
    })

    it('键盘弹出再收起：回调内插 300 → 0，visible 同步翻转', () => {
      const f = fakeWindow(844, 844)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      cb.mockClear()
      f.resizeTo(544, 'resize')
      f.resizeTo(844, 'resize')
      expect(cb.mock.calls).toEqual([
        [300, true],
        [0, false],
      ])
      release()
    })

    it('清理后摘除全部监听且不再回调（双事件都摘）', () => {
      const f = fakeWindow(844, 844)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      expect(f.listenerCount(), 'resize + scroll 两个监听').toBe(2)
      release()
      expect(f.listenerCount(), '清理必须摘除两个监听').toBe(0)
      cb.mockClear()
      f.resizeTo(544, 'resize')
      f.resizeTo(544, 'scroll')
      expect(cb).not.toHaveBeenCalled()
    })

    it('无 visualViewport（SSR / 桌面）返回空清理函数，不抛错', () => {
      const f = fakeWindow(844, null)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb, f.win)
      expect(typeof release).toBe('function')
      expect(() => release()).not.toThrow()
      expect(cb).not.toHaveBeenCalled()
    })

    it('SSR：全局无 window 时默认参数路径返回空清理函数（模块导入不触 window）', () => {
      vi.stubGlobal('window', undefined)
      const cb = vi.fn()
      const release = subscribeSoftKeyboard(cb)
      expect(typeof release).toBe('function')
      expect(() => release()).not.toThrow()
      expect(getKeyboardInset()).toBe(0)
      expect(isSoftKeyboardVisible()).toBe(false)
    })
  })
})
