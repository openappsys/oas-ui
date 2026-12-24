import { describe, it, expect } from 'vitest'
// 副作用 import：模块求值即注册 equirectangular / natural-earth 两个内置投影
import './index.js'
import { registerMapProjection, resolveMapProjection } from '../map-geometry.js'

const DEG2RAD = Math.PI / 180

describe('@oas-ui/ui/data/map/projections（世界投影子路径）', () => {
  it('import 即注册 equirectangular 与 natural-earth', () => {
    expect(typeof resolveMapProjection('equirectangular')).toBe('function')
    expect(typeof resolveMapProjection('natural-earth')).toBe('function')
  })

  it('equirectangular：等矩形线性映射（度 → 弧度）', () => {
    const raw = resolveMapProjection('equirectangular')!
    expect(raw(0, 0)).toEqual({ x: 0, y: 0 })
    expect(raw(180, 0)).toEqual({ x: Math.PI, y: 0 })
    expect(raw(-180, 0)).toEqual({ x: -Math.PI, y: 0 })
    expect(raw(0, 90)).toEqual({ x: 0, y: Math.PI / 2 })
    expect(raw(0, -90)).toEqual({ x: 0, y: -Math.PI / 2 })
    // 线性：中点坐标为端点均值
    expect(raw(90, 45)!.x).toBeCloseTo(raw(180, 0)!.x / 2, 12)
    expect(raw(90, 45)!.y).toBeCloseTo(raw(0, 90)!.y / 2, 12)
  })

  it('natural-earth：原点过 (0,0)、赤道 y=0、x 随经度线性', () => {
    const raw = resolveMapProjection('natural-earth')!
    expect(raw(0, 0)).toEqual({ x: 0, y: 0 })
    // 赤道（φ=0）：y 恒 0；x = λ·0.8707 线性
    expect(raw(90, 0)!.y).toBe(0)
    expect(raw(90, 0)!.x).toBeCloseTo((Math.PI / 2) * 0.8707, 9)
    expect(raw(-90, 0)!.x).toBeCloseTo((-Math.PI / 2) * 0.8707, 9)
    expect(raw(180, 0)!.x).toBeCloseTo(Math.PI * 0.8707, 9)
    // 经度翻倍 x 翻倍（φ 固定时 x 与 λ 严格线性）
    expect(raw(120, 30)!.x).toBeCloseTo(raw(60, 30)!.x * 2, 9)
  })

  it('natural-earth：极点与已知点近似值（手算参考值）', () => {
    const raw = resolveMapProjection('natural-earth')!
    // 北极点 (λ=0, φ=90°)：y = π/2 × 0.905596 ≈ 1.4223905067（多项式手算展开值）
    expect(raw(0, 90)!.y).toBeCloseTo(1.4223905067305962, 9)
    expect(raw(0, -90)!.y).toBeCloseTo(-1.4223905067305962, 9)
    // (90°, 90°)：x = λ × 0.479233 ≈ 0.7527781960
    expect(raw(90, 90)!.x).toBeCloseTo(0.7527781960084854, 9)
    expect(raw(90, 90)!.y).toBeCloseTo(1.4223905067305962, 9)
    // (0°, 45°)：y ≈ 0.7930513944
    expect(raw(0, 45)!.y).toBeCloseTo(0.7930513944125287, 9)
    // 高纬 x 系数收缩（伪圆柱特征：φ=90 时 x/λ ≈ 0.479 < 赤道 0.8707）
    expect(raw(90, 90)!.x / (Math.PI / 2)).toBeCloseTo(0.4792334838, 6)
  })

  it('natural-earth：高纬面积观感与墨卡托对照的数学基础（x 收缩、y 有界）', () => {
    const raw = resolveMapProjection('natural-earth')!
    // y 有界（|y(±90°)| ≈ 1.4224 < π/2·1.1），不发散
    expect(Math.abs(raw(0, 89.999)!.y)).toBeLessThan(1.5)
    // 同一纬度带上：natural-earth 的纬线弧长随 φ 增高而收缩（墨卡托等比圆柱则恒定）
    const ratioPole = raw(180, 85)!.x / (Math.PI * 0.8707)
    expect(ratioPole).toBeLessThan(0.7)
  })

  it('子路径导入不影响基础链默认投影（mercator 独立可用）', () => {
    expect(typeof resolveMapProjection('mercator')).toBe('function')
  })

  it('宿主可注册自定义投影（导出的注册函数真实可用）', () => {
    const raw = (lonDeg: number, latDeg: number) => ({ x: lonDeg * DEG2RAD, y: latDeg * DEG2RAD * 2 })
    registerMapProjection('custom-double-lat', raw)
    expect(resolveMapProjection('custom-double-lat')).toBe(raw)
    // y = 45°×2 = 90° 的弧度（自定义函数真实生效）
    expect(resolveMapProjection('custom-double-lat')!(90, 45)).toEqual({ x: Math.PI / 2, y: Math.PI / 2 })
  })
})
