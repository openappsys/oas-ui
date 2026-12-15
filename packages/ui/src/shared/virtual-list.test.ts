import { describe, it, expect } from 'vitest'
import { isVirtualListCarrying } from './virtual-list.js'

describe('isVirtualListCarrying 虚拟列表激活判定', () => {
  const visible = { hidden: false }
  const hidden = { hidden: true }

  it('全条件满足 → true（面板开 + virtual 声明 + vlist 已挂载未隐藏）', () => {
    expect(isVirtualListCarrying(true, true, visible)).toBe(true)
    expect(isVirtualListCarrying(true, true, hidden)).toBe(false)
  })

  it('面板未开 → false（vlist 状态无关）', () => {
    expect(isVirtualListCarrying(false, true, visible)).toBe(false)
    expect(isVirtualListCarrying(false, true, hidden)).toBe(false)
  })

  it('未声明 virtual 属性 → false（非虚拟模式走同树列表）', () => {
    expect(isVirtualListCarrying(true, false, visible)).toBe(false)
    expect(isVirtualListCarrying(false, false, visible)).toBe(false)
  })

  it('vlist 未挂载（null）→ false（loading/空态/分组回退等承载前状态）', () => {
    expect(isVirtualListCarrying(true, true, null)).toBe(false)
  })

  it('vlist 已挂载但隐藏 → false（同树列表可读，无需跨 shadow 读屏通道）', () => {
    expect(isVirtualListCarrying(true, true, hidden)).toBe(false)
  })
})
