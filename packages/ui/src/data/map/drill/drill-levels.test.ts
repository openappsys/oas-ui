import { describe, it, expect } from 'vitest'
import { childLevel, clampJumpIndex, regionLabelOf, rootLevel } from './drill-levels.js'

const FC = {
  type: 'FeatureCollection' as const,
  features: [],
}

describe('drill-levels 纯函数', () => {
  it('regionLabelOf：properties.name 非空字符串优先 → key → 空串', () => {
    expect(regionLabelOf({ name: '广州市' }, '440100')).toBe('广州市')
    expect(regionLabelOf({ name: '  ' }, '440100')).toBe('440100')
    expect(regionLabelOf({ name: 123 }, '440100')).toBe('440100')
    expect(regionLabelOf(null, '440100')).toBe('440100')
    expect(regionLabelOf({}, null)).toBe('')
    // 空串 key 不作为显示名回退
    expect(regionLabelOf({}, '')).toBe('')
  })

  it('rootLevel：key 恒 null、引用透传（缓存回跳免重复 loadLevel）', () => {
    const values = { a: 1 }
    const level = rootLevel(FC, values)
    expect(level.key).toBeNull()
    expect(level.geojson).toBe(FC)
    expect(level.values).toBe(values)
    expect(level.properties).toBeNull()
  })

  it('childLevel：label 解析；空名回退 rootLabel（面包屑不给空名）', () => {
    const level = childLevel('440100', { name: '广州市' }, FC, null)
    expect(level.label).toBe('广州市')
    const anon = childLevel('440100', null, FC, null)
    expect(anon.label).toBe('440100')
    const blank = childLevel('', null, FC, null, '全部')
    expect(blank.label).toBe('全部')
  })

  it('clampJumpIndex：夹取 [0, depth-1]；非整数 / 非有限 → 上一级', () => {
    expect(clampJumpIndex(0, 3)).toBe(0)
    expect(clampJumpIndex(2, 3)).toBe(2)
    expect(clampJumpIndex(5, 3)).toBe(2)
    expect(clampJumpIndex(-1, 3)).toBe(0)
    expect(clampJumpIndex(1.5, 3)).toBe(2)
    expect(clampJumpIndex(Number.NaN, 3)).toBe(2)
    expect(clampJumpIndex(0, 0)).toBe(0)
    expect(clampJumpIndex(0, -2)).toBe(0)
  })
})
