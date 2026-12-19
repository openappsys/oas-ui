import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createCellFormatResolver, datePartInTimezone, isSupportedTimezone } from './timezone-date.js'

describe('datePartInTimezone（时区墙钟日期）', () => {
  const TS = new Date('2026-03-05T16:30:00.000Z')

  it('显式 IANA 时区按墙钟取日期；null = 本地 getter', () => {
    expect(datePartInTimezone(TS, 'UTC')).toBe('2026-03-05')
    expect(datePartInTimezone(TS, 'Asia/Shanghai')).toBe('2026-03-06')
    const local = new Date(TS)
    const pad = (x: number): string => String(x).padStart(2, '0')
    expect(datePartInTimezone(TS, null)).toBe(
      `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`,
    )
  })

  it('同一 timeZone 重复调用命中 formatter 缓存（不重复构造 Intl.DateTimeFormat）', () => {
    const OrigDTF = Intl.DateTimeFormat
    let constructed = 0
    class CountingDTF extends OrigDTF {
      constructor(...args: ConstructorParameters<typeof OrigDTF>) {
        constructed++
        super(...args)
      }
    }
    // 测试内计数代理：类型层面放宽（子类构造签名与内建构造接口形状不同，行为等价）
    ;(Intl as unknown as { DateTimeFormat: unknown }).DateTimeFormat = CountingDTF
    try {
      // 独有冷时区（本文件其他用例均未使用）：不依赖模块级缓存的前置状态与用例顺序
      datePartInTimezone(TS, 'Pacific/Kiritimati')
      datePartInTimezone(TS, 'Pacific/Kiritimati')
      datePartInTimezone(TS, 'Pacific/Kiritimati')
      expect(constructed, '同一时区三次调用只构造一次 formatter').toBe(1)
      // 不同时区各自构造一次
      datePartInTimezone(TS, 'Asia/Kathmandu')
      expect(constructed).toBe(2)
    } finally {
      ;(Intl as unknown as { DateTimeFormat: unknown }).DateTimeFormat = OrigDTF
    }
  })
})

describe('createCellFormatResolver（组件名告警前缀）', () => {
  let el: HTMLElement

  beforeEach(() => {
    document.body.innerHTML = ''
    el = document.createElement('div')
    document.body.appendChild(el)
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('非法 timezone 告警前缀随 componentTag 参数（默认 oas-table）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const resolve = createCellFormatResolver(el, 'oas-pro-table')
      el.setAttribute('timezone', 'Bad/Zone')
      resolve()
      expect(String(warn.mock.calls[0]![0])).toContain('[oas-pro-table]')
    } finally {
      warn.mockRestore()
    }
  })

  it('默认参数保持 oas-table 前缀（既有消费者行为不变）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const resolve = createCellFormatResolver(el)
      el.setAttribute('timezone', 'Bad/Zone')
      resolve()
      expect(String(warn.mock.calls[0]![0])).toContain('[oas-table]')
    } finally {
      warn.mockRestore()
    }
  })

  it('合法时区直用、非法回落 null；locale 走候选链', () => {
    const resolve = createCellFormatResolver(el)
    el.setAttribute('timezone', 'UTC')
    expect(resolve().timezone).toBe('UTC')
    el.setAttribute('timezone', 'Bad/Zone')
    expect(resolve().timezone).toBeNull()
  })

  it('isSupportedTimezone 基线（UTC/IANA 真、空串假、非法假）', () => {
    expect(isSupportedTimezone('UTC')).toBe(true)
    expect(isSupportedTimezone('Asia/Shanghai')).toBe(true)
    expect(isSupportedTimezone('')).toBe(false)
    expect(isSupportedTimezone('Bad/Zone')).toBe(false)
  })
})
