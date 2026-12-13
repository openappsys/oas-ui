import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  haptic,
  hapticByMode,
  isHapticsEnabled,
  resolveHapticsMode,
  setHapticsEnabled,
  setHapticsVibrateForTests,
} from './haptics.js'

/**
 * 环境桩：happy-dom 默认无 navigator.vibrate、matchMedia 恒 false。
 * 每例按需打开「粗指针 / reduced-motion」，避免依赖全局 mock 残留。
 */
function stubMatchMedia(flags: { coarse?: boolean; reduce?: boolean } = {}): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches:
      (query.includes('pointer: coarse') && flags.coarse === true) ||
      (query.includes('prefers-reduced-motion') && flags.reduce === true),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
    addListener: () => {},
    removeListener: () => {},
  }))
}

describe('shared/haptics', () => {
  beforeEach(() => {
    setHapticsEnabled(true)
    stubMatchMedia({ coarse: true })
  })

  afterEach(() => {
    setHapticsVibrateForTests(null)
    setHapticsEnabled(true)
    delete (navigator as { vibrate?: unknown }).vibrate
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('无 navigator.vibrate（iOS Safari / 桌面）静默降级：no-op 不抛错不告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // 不装测试注入点，走默认调用点：happy-dom 无 vibrate → 自我探测后放弃
    setHapticsVibrateForTests(null)
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined })
    expect(typeof navigator.vibrate).toBe('undefined')
    expect(() => haptic('tap', { force: true })).not.toThrow()
    expect(haptic('tap', { force: true })).toBe(false)
    expect(warn).not.toHaveBeenCalled()
  })

  it('默认调用点直读 navigator.vibrate（浏览器真实路径）', () => {
    const spy = vi.fn(() => true)
    setHapticsVibrateForTests(null)
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: spy })
    expect(haptic('tap')).toBe(true)
    expect(spy).toHaveBeenCalledWith(10)
  })

  it('全局开关关闭时不调用（宿主可配）', () => {
    const spy = vi.fn(() => true)
    setHapticsVibrateForTests(spy)
    expect(isHapticsEnabled()).toBe(true)
    setHapticsEnabled(false)
    expect(isHapticsEnabled()).toBe(false)
    haptic('tap')
    haptic('error', { force: true })
    expect(spy).not.toHaveBeenCalled()
    setHapticsEnabled(true)
    haptic('tap')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('prefers-reduced-motion: reduce 时不调用（现查生效）', () => {
    const spy = vi.fn(() => true)
    setHapticsVibrateForTests(spy)
    stubMatchMedia({ coarse: true, reduce: true })
    expect(haptic('tap')).toBe(false)
    expect(haptic('tap', { force: true }), '强制也受 reduced-motion 约束').toBe(false)
    expect(spy).not.toHaveBeenCalled()
    // 系统偏好切换后下一次调用即刻生效（无监听、无残留）
    stubMatchMedia({ coarse: true })
    haptic('tap')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('细指针（桌面鼠标）默认不触发；粗指针触发', () => {
    const spy = vi.fn(() => true)
    setHapticsVibrateForTests(spy)
    stubMatchMedia({ coarse: false })
    expect(haptic('tap'), '桌面环境默认门控').toBe(false)
    expect(spy).not.toHaveBeenCalled()
    stubMatchMedia({ coarse: true })
    expect(haptic('tap')).toBe(true)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('显式覆盖（force）绕过设备门控，但仍受全局开关与 reduced-motion 约束', () => {
    const spy = vi.fn(() => true)
    setHapticsVibrateForTests(spy)
    stubMatchMedia({ coarse: false })
    expect(haptic('tap', { force: true })).toBe(true)
    expect(spy).toHaveBeenCalledTimes(1)
    setHapticsEnabled(false)
    expect(haptic('tap', { force: true }), '全局开关优先').toBe(false)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('各档位调用不同振动模式，且档位越重模式越长', () => {
    const spy = vi.fn((_pattern: number | number[]) => true)
    setHapticsVibrateForTests(spy)
    for (const level of ['tap', 'success', 'warning', 'error'] as const) haptic(level)
    expect(spy).toHaveBeenCalledTimes(4)
    const patterns = spy.mock.calls.map((c) => c[0])
    expect(new Set(patterns.map((p) => JSON.stringify(p))).size, '四档模式互不相同').toBe(4)
    // 逐档锁死具体数值（与指南档位表逐字对齐；只锁「互异 + 递增」的话，改 ms 值测试仍绿、文档表会失真）
    expect(patterns[0], 'tap 为最短单脉冲（10ms）').toBe(10)
    expect(patterns[1], 'success 两短脉冲').toEqual([12, 60, 12])
    expect(patterns[2], 'warning 两长脉冲').toEqual([24, 80, 24])
    expect(patterns[3], 'error 三连脉冲').toEqual([24, 60, 24, 60, 24])

    const length = (p: number | number[]): number => (Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p)
    const total = patterns.map((p) => length(p as number | number[]))
    expect(total[0]).toBeLessThan(total[1]!)
    expect(total[1]).toBeLessThan(total[2]!)
    expect(total[2]).toBeLessThan(total[3]!)
  })

  it('resolveHapticsMode：off / on / 其他值（含空）一律 auto；hapticByMode 语义统一', () => {
    expect(resolveHapticsMode('off')).toBe('off')
    expect(resolveHapticsMode(' ON ')).toBe('on')
    expect(resolveHapticsMode('auto')).toBe('auto')
    expect(resolveHapticsMode('')).toBe('auto')
    expect(resolveHapticsMode('bogus')).toBe('auto')

    const spy = vi.fn(() => true)
    setHapticsVibrateForTests(spy)
    stubMatchMedia({ coarse: false })
    expect(hapticByMode('off', 'tap'), 'off 永不触发').toBe(false)
    expect(hapticByMode('auto', 'tap'), 'auto 走设备门控').toBe(false)
    expect(hapticByMode('on', 'tap'), 'on 绕过设备门控').toBe(true)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('SSR 安全：模块导入与调用不触碰 window/navigator（缺失时静默）', async () => {
    vi.resetModules()
    vi.stubGlobal('window', undefined)
    vi.stubGlobal('navigator', undefined)
    try {
      const mod = await import('./haptics.js')
      expect(() => mod.haptic('tap', { force: true })).not.toThrow()
      expect(mod.haptic('tap', { force: true })).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
