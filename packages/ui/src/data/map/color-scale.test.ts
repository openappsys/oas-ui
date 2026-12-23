import { describe, it, expect } from 'vitest'
import {
  BIN_MIN,
  BIN_MAX,
  normalizeBins,
  normalizeColors,
  valueExtent,
  valueRatio,
  blendExpr,
  regionFillExpr,
  binIndex,
  binFillExpr,
  legendGradientExpr,
  binRange,
} from './color-scale.js'

describe('normalizeBins（2–12 整数，非法回退连续 0）', () => {
  it(`合法区间 ${BIN_MIN}–${BIN_MAX} 整数收下`, () => {
    expect(normalizeBins(2)).toBe(2)
    expect(normalizeBins(6)).toBe(6)
    expect(normalizeBins(BIN_MAX)).toBe(BIN_MAX)
  })

  it('非整数 / 越界 / 非数值 / 字符串原始值 → 0（连续色阶）', () => {
    expect(normalizeBins(1)).toBe(0)
    expect(normalizeBins(13)).toBe(0)
    expect(normalizeBins(0)).toBe(0)
    expect(normalizeBins(-3)).toBe(0)
    expect(normalizeBins(3.5)).toBe(0)
    expect(normalizeBins(NaN)).toBe(0)
    expect(normalizeBins(Infinity)).toBe(0)
    expect(normalizeBins('4')).toBe(0)
    expect(normalizeBins(null)).toBe(0)
    expect(normalizeBins(undefined)).toBe(0)
  })
})

describe('normalizeColors（渐变端点覆盖归一）', () => {
  it('非空字符串二元数组收下', () => {
    expect(normalizeColors(['#e6f4ff', '#0958d9'])).toEqual(['#e6f4ff', '#0958d9'])
    expect(normalizeColors(['var(--x)', 'rgb(1,2,3)'])).toEqual(['var(--x)', 'rgb(1,2,3)'])
  })

  it('其余一律 null（回退默认 token 渐变）', () => {
    expect(normalizeColors(null)).toBeNull()
    expect(normalizeColors(undefined)).toBeNull()
    expect(normalizeColors([])).toBeNull()
    expect(normalizeColors(['#fff'])).toBeNull()
    expect(normalizeColors(['#fff', '', '#000'])).toBeNull()
    expect(normalizeColors(['#fff', 42])).toBeNull()
    expect(normalizeColors('red,blue')).toBeNull()
  })
})

describe('valueExtent（数值域）', () => {
  it('有限数值取 min/max', () => {
    expect(valueExtent({ a: 3, b: 9, c: -2 })).toEqual({ min: -2, max: 9 })
    expect(valueExtent({ a: 5 })).toEqual({ min: 5, max: 5 })
  })

  it('非有限值跳过；空 / 全非法 → null', () => {
    expect(valueExtent({ a: 1, b: NaN, c: Infinity, d: -Infinity, e: 'x' })).toEqual({ min: 1, max: 1 })
    expect(valueExtent({})).toBeNull()
    expect(valueExtent({ a: NaN })).toBeNull()
    expect(valueExtent({ a: 'x' })).toBeNull()
    expect(valueExtent(null)).toBeNull()
  })
})

describe('valueRatio（0..1 归一夹取）', () => {
  it('线性归一', () => {
    expect(valueRatio(5, 0, 10)).toBe(0.5)
    expect(valueRatio(-2, -2, 2)).toBe(0)
    expect(valueRatio(9, 0, 10)).toBeCloseTo(0.9, 12)
  })

  it('越界夹取；max <= min 恒 0', () => {
    expect(valueRatio(-1, 0, 10)).toBe(0)
    expect(valueRatio(11, 0, 10)).toBe(1)
    expect(valueRatio(5, 5, 5)).toBe(0)
    expect(valueRatio(5, 10, 0)).toBe(0)
    expect(valueRatio(NaN, 0, 10)).toBe(0)
  })
})

describe('blendExpr / regionFillExpr（端点插值表达式）', () => {
  it('t=0 / t=1 分别取起点 / 终点占比 0% / 100%', () => {
    expect(blendExpr(0, '#111', '#222')).toContain(' 0%, #111')
    expect(blendExpr(1, '#111', '#222')).toContain(' 100%, #111')
  })

  it('中点 50%', () => {
    expect(blendExpr(0.5, '#111', '#222')).toBe('color-mix(in srgb, #222 50%, #111)')
  })

  it('默认 token 端点：低值近底色、高值近主色（占比压缩 25–96，防最低值隐形）', () => {
    const low = regionFillExpr(0, null)
    const high = regionFillExpr(1, null)
    expect(low).toContain('var(--oas-color-bg)')
    expect(low).toContain('var(--oas-color-primary)')
    expect(low).toContain(' 25%')
    expect(high).toContain(' 96%')
    expect(low).not.toBe(high)
  })

  it('colors 覆盖端点生效', () => {
    const expr = regionFillExpr(0.25, ['#aaa', '#bbb'])
    // scalePct(0.25) = 25 + round(0.25×71) = 25 + 18 = 43
    expect(expr).toBe('color-mix(in srgb, #bbb 43%, #aaa)')
  })

  it('t 非有限夹到 0（渲染防御）', () => {
    expect(blendExpr(NaN, '#111', '#222')).toBe(blendExpr(0, '#111', '#222'))
  })

  it('确定性：同输入同输出', () => {
    expect(regionFillExpr(0.3, null)).toBe(regionFillExpr(0.3, null))
  })
})

describe('binIndex（档位离散）', () => {
  it('等宽分箱：t 落段索引，t=1 钳到末档', () => {
    expect(binIndex(0, 4)).toBe(0)
    expect(binIndex(0.25, 4)).toBe(1)
    expect(binIndex(0.5, 4)).toBe(2)
    expect(binIndex(0.99, 4)).toBe(3)
    expect(binIndex(1, 4)).toBe(3)
  })

  it('同段不同值同档（分级语义）', () => {
    expect(binIndex(0.3, 4)).toBe(binIndex(0.35, 4))
    expect(binIndex(0.05, 4)).toBe(binIndex(0.1, 4))
  })

  it('bins<1 / 非有限退化 0 档', () => {
    expect(binIndex(0.7, 0)).toBe(0)
    expect(binIndex(0.7, NaN)).toBe(0)
  })

  it('档位代表色与连续端点色不同（离散化生效）', () => {
    expect(regionFillExpr(0, null)).not.toBe(binFillExpr(0, 4, null))
    // 档位代表点 t=0.125 → 25 + round(0.125×71) = 34；t=0.875 → 25 + round(62.125) = 87
    expect(binFillExpr(0, 4, null)).toBe('color-mix(in srgb, var(--oas-color-primary) 34%, var(--oas-color-bg))')
    expect(binFillExpr(3, 4, null)).toBe('color-mix(in srgb, var(--oas-color-primary) 87%, var(--oas-color-bg))')
  })
})

describe('legendGradientExpr（图例渐变条）', () => {
  it('多档位 stop 均匀铺满 0..100%', () => {
    const g = legendGradientExpr(null)
    expect(g.startsWith('linear-gradient(90deg, ')).toBe(true)
    expect(g).toContain(' 0%, ')
    expect(g.endsWith(' 100%)')).toBe(true)
    // 5 个 stop（0/25/50/75/100）
    expect((g.match(/color-mix/g) ?? []).length).toBe(5)
  })

  it('colors 覆盖端点同步进渐变', () => {
    const g = legendGradientExpr(['#aaa', '#bbb'])
    expect(g).toContain('#aaa')
    expect(g).toContain('#bbb')
  })
})

describe('binRange（分级区间）', () => {
  it('等宽分段且首尾贴合全域', () => {
    const first = binRange(0, 4, 0, 100)
    const mid = binRange(2, 4, 0, 100)
    const last = binRange(3, 4, 0, 100)
    expect(first).toEqual({ lo: 0, hi: 25 })
    expect(mid).toEqual({ lo: 50, hi: 75 })
    expect(last).toEqual({ lo: 75, hi: 100 })
  })

  it('索引越界夹取；bins<1 退化全域', () => {
    expect(binRange(-1, 4, 0, 100)).toEqual({ lo: 0, hi: 25 })
    expect(binRange(9, 4, 0, 100)).toEqual({ lo: 75, hi: 100 })
    expect(binRange(0, 0, 0, 100)).toEqual({ lo: 0, hi: 100 })
  })
})
