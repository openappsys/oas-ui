import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getIconLibrary, lookupIcon, registerIcon, registerIconLibrary } from '@oas-ui/icons/runtime'
import { hintUnresolvedIcon, ICON_HINT_GRACE_MS } from './icon-hint.js'

/** 宽限窗口（常量导出；未导出时回落 1000 以便 RED 阶段跑出行为断言失败而非类型错） */
const GRACE = typeof ICON_HINT_GRACE_MS === 'number' ? ICON_HINT_GRACE_MS : 1000

describe('图标名未解析 dev 提示（icon opt-in 迁移辅助）', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('宽限窗口常量为合理时长（覆盖异步 import 注册，且短于页面 1.5s 验收落定时间）', () => {
    expect(ICON_HINT_GRACE_MS).toBeGreaterThanOrEqual(500)
    expect(ICON_HINT_GRACE_MS).toBeLessThanOrEqual(1200)
  })

  it('永不存在的名字 → 宽限期内不告警，满窗口后恰 warn 一次且文案含名字（同名去重）', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const name = 'no-such-icon-aaa'
    hintUnresolvedIcon(name)
    hintUnresolvedIcon(name)
    hintUnresolvedIcon(name)

    // 窗口未走完前不得抢报（锁住宽限期本身，防退化为立即/nextFrame 告警）
    vi.advanceTimersByTime(GRACE - 1)
    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(spy).toHaveBeenCalledTimes(1)
    const msg = String(spy.mock.calls[0]![0])
    expect(msg).toContain(name)
    expect(msg).toMatch(/图标名.*未解析/)

    // 已告警名永久去重，重入不再报也不再排计时器
    hintUnresolvedIcon(name)
    vi.advanceTimersByTime(GRACE * 3)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('① 异步延迟注册（200ms 后 registerIcon）→ 不误报', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const name = 'async-late-reg-200ms'
    hintUnresolvedIcon(name)
    expect(lookupIcon(name)).toBeUndefined()

    vi.advanceTimersByTime(200)
    expect(spy).not.toHaveBeenCalled()
    registerIcon(name, '<path d="M0 0"/>')

    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('② 库已注册（调用时 getIconLibrary 已存在）→ 即便不在 lookupIcon 也不 warn', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const lib = 'hint-unit-lib-ready'
    const icon = 'hint-unit-lib-ready-star'
    registerIconLibrary(lib, { resolver: (n) => `/sprite.svg#${n}`, spriteSheet: true })
    expect(getIconLibrary(lib)).toBeDefined()
    expect(lookupIcon(icon)).toBeUndefined()

    hintUnresolvedIcon(icon, { library: lib })
    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('②b 库晚注册（宽限期内 registerIconLibrary）→ 不误报（sprite/library 图标不在 lookupIcon 中）', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const lib = 'hint-unit-lib-late'
    const icon = 'hint-unit-lib-late-star'
    expect(lookupIcon(icon)).toBeUndefined()

    hintUnresolvedIcon(icon, { library: lib })
    vi.advanceTimersByTime(150)
    expect(spy).not.toHaveBeenCalled()
    registerIconLibrary(lib, { resolver: () => '/demo-sprite.svg', spriteSheet: true })

    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).not.toHaveBeenCalled()
  })

  it('边界反例：库名写错且始终未注册、lookupIcon 也无 → 宽限后仍告警一次（不放过真缺失）', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const name = 'missing-in-never-registered-lib'
    hintUnresolvedIcon(name, { library: 'never-registered-lib-xyz' })

    vi.advanceTimersByTime(GRACE - 1)
    expect(spy).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(String(spy.mock.calls[0]![0])).toContain(name)
  })

  it('iconfont-url 通道 → 不按 lookupIcon 判未解析，不 warn', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const name = 'iconfont-only-symbol-name'
    expect(lookupIcon(name)).toBeUndefined()

    hintUnresolvedIcon(name, { iconfontUrl: 'https://example.test/project-font.js' })
    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).not.toHaveBeenCalled()
  })

  it('动态 isResolved（宽限期内异步补挂 iconfont-url 等来源）→ 不 warn；始终未解析则仍 warn', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let attached = false
    hintUnresolvedIcon('late-attached-iconfont-symbol', { isResolved: () => attached })
    hintUnresolvedIcon('never-attached-iconfont-symbol')

    vi.advanceTimersByTime(300)
    attached = true
    vi.advanceTimersByTime(GRACE)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(String(spy.mock.calls[0]![0])).toContain('never-attached-iconfont-symbol')
  })

  it('④ 已注册的内置名 check → 不 warn', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(lookupIcon('check')).toBeDefined()
    hintUnresolvedIcon('check')
    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).not.toHaveBeenCalled()
  })

  it('空名 → 不 warn 不排计时器', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    hintUnresolvedIcon('')
    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('⑤ 生产（NODE_ENV=production）→ 静默且不排计时器', async () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const orig = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      vi.resetModules()
      const mod = await import('./icon-hint.js')
      mod.hintUnresolvedIcon('no-such-prod-ccc')
      vi.advanceTimersByTime(GRACE * 3)
      expect(spy).not.toHaveBeenCalled()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      process.env.NODE_ENV = orig
      vi.resetModules()
    }
  })

  it('并发同名不被互相吞掉：A 窗口内晚补来源解析成功、B 真缺失仍告警一次', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const name = 'shared-pending-probe-concurrency'
    let aResolved = false
    // A：窗口内才补上来源的实例
    hintUnresolvedIcon(name, { isResolved: () => aResolved })
    // B：同一窗口内进入、始终真缺失的实例
    hintUnresolvedIcon(name, { isResolved: () => false })

    vi.advanceTimersByTime(200)
    aResolved = true // A 在窗口内完成注册
    vi.advanceTimersByTime(GRACE * 2)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(String(spy.mock.calls[0]![0])).toContain(name)
  })
})
