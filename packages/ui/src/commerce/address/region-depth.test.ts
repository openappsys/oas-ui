import { describe, expect, it } from 'vitest'
import { regionDepthOf } from './region-depth.js'
import type { AddressRegion } from './oas-address.js'

const leaf = (name: string): AddressRegion => ({ name })

describe('regionDepthOf', () => {
  it('按最深分支计深度（1~N 级）', () => {
    expect(regionDepthOf([])).toBe(0)
    expect(regionDepthOf([leaf('省')])).toBe(1)
    expect(regionDepthOf([{ name: '省', children: [{ name: '市', children: [leaf('区')] }] }])).toBe(3)
  })

  it('多分支取最大深度，不把并列分支误算成同一条链', () => {
    const regions: AddressRegion[] = [
      { name: '省', children: [{ name: '市', children: [leaf('区')] }] },
      leaf('直辖市'),
    ]
    expect(regionDepthOf(regions)).toBe(3)
  })

  it('环引用：同分支重复节点按深度 1 处理，并回调 onCycle（不再深入）', () => {
    const node: AddressRegion = { name: '环' }
    node.children = [node] // 自引用：祖先链上重复
    let cycles = 0
    expect(regionDepthOf([node], () => cycles++)).toBe(1)
    expect(cycles).toBe(1)
  })

  it('环引用：多节点互指也只回调一次（每层一次）', () => {
    const a: AddressRegion = { name: 'A' }
    const b: AddressRegion = { name: 'B' }
    a.children = [b]
    b.children = [a]
    let cycles = 0
    expect(regionDepthOf([a], () => cycles++)).toBe(2)
    expect(cycles).toBe(1)
  })

  it('共享节点（菱形，非环）允许重复出现，不触发 onCycle', () => {
    const shared = leaf('共用区')
    const regions: AddressRegion[] = [
      { name: '省1', children: [{ name: '市1', children: [shared] }] },
      { name: '省2', children: [{ name: '市2', children: [shared] }] },
    ]
    let cycles = 0
    expect(regionDepthOf(regions, () => cycles++)).toBe(3)
    expect(cycles).toBe(0)
  })
})
