import { describe, it, expect } from 'vitest'
import { bubbleFillExpr, normalizePoints, pointRadius, pointValueExtent, POINT_RADIUS_MID } from './points-radius.js'

describe('points-radius 纯函数', () => {
  it('normalizePoints：合法点位收下，非法项逐项剔除（lon/lat 非有限 / 非对象 / 非数组）', () => {
    const out = normalizePoints([
      { lon: 113.26, lat: 23.13, value: 10, label: '广州市' },
      { lon: Number.NaN, lat: 23 },
      { lon: 121, lat: Number.POSITIVE_INFINITY },
      null,
      'bad',
      { lat: 30 },
      { lon: 116.4, lat: 39.9 },
      { lon: 104, lat: 30.6, value: Number.NaN, label: '' },
    ])
    expect(out).toEqual([
      { lon: 113.26, lat: 23.13, value: 10, label: '广州市' },
      { lon: 116.4, lat: 39.9 },
      { lon: 104, lat: 30.6 },
    ])
    // 非数组 / null：空数组（组件按空态渲染）
    expect(normalizePoints('bad')).toEqual([])
    expect(normalizePoints(null)).toEqual([])
  })

  it('pointValueExtent：仅有限 value 参与；全无 value → null', () => {
    expect(
      pointValueExtent([
        { lon: 0, lat: 0, value: 5 },
        { lon: 1, lat: 1, value: 25 },
      ]),
    ).toEqual({ min: 5, max: 25 })
    expect(
      pointValueExtent([
        { lon: 0, lat: 0 },
        { lon: 1, lat: 1, value: Number.NaN },
      ]),
    ).toBeNull()
    expect(pointValueExtent([])).toBeNull()
  })

  it('pointRadius：value 线性映射 [6,18]；无 value / 退化域统一中档 12', () => {
    const extent = { min: 0, max: 100 }
    expect(pointRadius(0, extent)).toBe(6)
    expect(pointRadius(100, extent)).toBe(18)
    expect(pointRadius(50, extent)).toBe(12)
    // 越界夹取
    expect(pointRadius(-10, extent)).toBe(6)
    expect(pointRadius(999, extent)).toBe(18)
    // 无 value / 无域 / 退化域：中档
    expect(pointRadius(undefined, extent)).toBe(POINT_RADIUS_MID)
    expect(pointRadius(5, null)).toBe(POINT_RADIUS_MID)
    expect(pointRadius(5, { min: 3, max: 3 })).toBe(POINT_RADIUS_MID)
    expect(pointRadius(Number.NaN, extent)).toBe(POINT_RADIUS_MID)
  })

  it('bubbleFillExpr：色档 t 与半径同源（color-mix token 表达式族），无 value 中档 0.5', () => {
    const extent = { min: 0, max: 100 }
    expect(bubbleFillExpr(0, extent, null)).toContain('color-mix(in srgb, var(--oas-color-primary)')
    expect(bubbleFillExpr(0, extent, null)).toContain(' 25%')
    expect(bubbleFillExpr(100, extent, null)).toContain(' 96%')
    // 无 value：中档 t=0.5 → pct ≈ 25 + round(0.5*71) = 61
    expect(bubbleFillExpr(undefined, extent, null)).toContain(' 61%')
    // colors 覆盖端点原样进表达式
    expect(bubbleFillExpr(0, extent, ['#111', '#222'])).toBe('color-mix(in srgb, #222 25%, #111)')
  })
})
