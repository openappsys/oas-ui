import { describe, it, expect } from 'vitest'
import {
  beginGesture,
  capturePointer,
  createVelocitySampler,
  DEFAULT_DT_FLOOR,
  DEFAULT_FLICK_VELOCITY,
  DEFAULT_LOCK_THRESHOLD,
  finishGesture,
  gestureMatches,
  lockGestureAxis,
  releasePointer,
  settleDirection,
  trackGesture,
} from './gesture.js'

/**
 * shared/gesture —— 手势参数层。
 *
 * 时间一律由用例显式注入（`push(pos, time)` / 事件 timeStamp），不读真实时钟：
 * 速度矩阵、dt 下限回退都必须是确定性的。
 */
describe('shared/gesture 会话生命周期', () => {
  it('beginGesture 记录指针与起点，位移归零、方向待定、未结束', () => {
    const s = beginGesture({ pointerId: 7, clientX: 120, clientY: 40 })
    expect(s.pointerId).toBe(7)
    expect(s.startX).toBe(120)
    expect(s.startY).toBe(40)
    expect(s.dx).toBe(0)
    expect(s.dy).toBe(0)
    expect(s.axis).toBe('pending')
    expect(s.ended).toBe(false)
    expect(s.endKind).toBeNull()
  })

  it('trackGesture 刷新相对起点的位移（正负双向）', () => {
    const s = beginGesture({ pointerId: 1, clientX: 200, clientY: 100 })
    trackGesture(s, { clientX: 150, clientY: 130 })
    expect(s.dx).toBe(-50)
    expect(s.dy).toBe(30)
    trackGesture(s, { clientX: 260, clientY: 60 })
    expect(s.dx).toBe(60)
    expect(s.dy).toBe(-40)
  })

  it('gestureMatches 按 pointerId 过滤，结束的会话不再匹配', () => {
    const s = beginGesture({ pointerId: 3, clientX: 0, clientY: 0 })
    expect(gestureMatches(s, { pointerId: 3 })).toBe(true)
    expect(gestureMatches(s, { pointerId: 4 })).toBe(false)
    expect(gestureMatches(null, { pointerId: 3 })).toBe(false)
    finishGesture(s)
    expect(gestureMatches(s, { pointerId: 3 })).toBe(false)
  })

  it('finishGesture 记录结束方式；结束后 trackGesture 不再改位移', () => {
    const s = beginGesture({ pointerId: 1, clientX: 0, clientY: 0 })
    finishGesture(s, 'cancel')
    expect(s.ended).toBe(true)
    expect(s.endKind).toBe('cancel')
    trackGesture(s, { clientX: 99, clientY: 99 })
    expect(s.dx).toBe(0)
    expect(s.dy).toBe(0)
    // 缺省按 up 收尾
    const up = beginGesture({ pointerId: 2, clientX: 0, clientY: 0 })
    finishGesture(up)
    expect(up.endKind).toBe('up')
  })
})

describe('shared/gesture 方向锁', () => {
  it('默认门槛 8px：门槛内保持 pending，越过后按主轴锁定', () => {
    const s = beginGesture({ pointerId: 1, clientX: 0, clientY: 0 })
    trackGesture(s, { clientX: 8, clientY: -8 })
    expect(lockGestureAxis(s)).toBe('pending')
    expect(s.axis).toBe('pending')
    trackGesture(s, { clientX: 9, clientY: -8 })
    expect(lockGestureAxis(s)).toBe('x')
    expect(s.axis).toBe('x')
  })

  it('斜向 45°（|dx| == |dy|）判给纵向，交还原生滚动', () => {
    const s = beginGesture({ pointerId: 1, clientX: 0, clientY: 0 })
    trackGesture(s, { clientX: 30, clientY: 30 })
    expect(lockGestureAxis(s)).toBe('y')
  })

  it('锁定后不可改判：先纵向后横向大位移仍是纵轴', () => {
    const s = beginGesture({ pointerId: 1, clientX: 0, clientY: 0 })
    trackGesture(s, { clientX: 2, clientY: 40 })
    expect(lockGestureAxis(s)).toBe('y')
    trackGesture(s, { clientX: 200, clientY: 40 })
    expect(lockGestureAxis(s)).toBe('y')
    expect(s.axis).toBe('y')
  })

  it('负向横滑锁定 x；门槛可配（20px 时 15px 仍待定）', () => {
    const s = beginGesture({ pointerId: 1, clientX: 0, clientY: 0 })
    trackGesture(s, { clientX: -15, clientY: 4 })
    expect(lockGestureAxis(s, 20)).toBe('pending')
    trackGesture(s, { clientX: -21, clientY: 4 })
    expect(lockGestureAxis(s, 20)).toBe('x')
    // 默认门槛常量供组件引用
    expect(DEFAULT_LOCK_THRESHOLD).toBe(8)
  })
})

describe('shared/gesture 速度采样器', () => {
  it('两点窗口：v = (last - prev) / dt', () => {
    const v = createVelocitySampler()
    v.push(100, 0)
    v.push(130, 10)
    expect(v.velocity()).toBeCloseTo(3, 5)
    v.push(90, 20)
    expect(v.velocity()).toBeCloseTo(-4, 5)
  })

  it('dt=0 / dt 小于下限 8ms：一律回退 0（合成事件同刻连发走位移阈值）', () => {
    const v = createVelocitySampler()
    v.push(100, 1000)
    v.push(180, 1000)
    expect(v.velocity()).toBe(0)
    v.push(140, 1007)
    expect(v.velocity()).toBe(0)
    v.push(140, 1008)
    expect(v.velocity()).toBeCloseTo(0, 5)
    expect(DEFAULT_DT_FLOOR).toBe(8)
  })

  it('窗口点数可配：N=3 取窗口首末点，N=2 取末两点', () => {
    const w3 = createVelocitySampler({ samples: 3 })
    w3.push(0, 0)
    w3.push(10, 10)
    w3.push(50, 20)
    expect(w3.velocity()).toBeCloseTo(2.5, 5)
    const w2 = createVelocitySampler({ samples: 2 })
    w2.push(0, 0)
    w2.push(10, 10)
    w2.push(50, 20)
    expect(w2.velocity()).toBeCloseTo(4, 5)
  })

  it('采样不足两点返回 0；reset 清空窗口', () => {
    const v = createVelocitySampler()
    expect(v.velocity()).toBe(0)
    v.push(10, 0)
    expect(v.velocity()).toBe(0)
    v.push(40, 10)
    expect(v.velocity()).toBeCloseTo(3, 5)
    v.reset()
    expect(v.velocity()).toBe(0)
  })
})

describe('shared/gesture 落定判定', () => {
  it('flick 达标按速度方向吸附，无视位移', () => {
    expect(settleDirection({ velocity: 0.5, distance: 10, threshold: 40 })).toBe(1)
    expect(settleDirection({ velocity: -0.8, distance: -10, threshold: 40 })).toBe(-1)
    expect(DEFAULT_FLICK_VELOCITY).toBe(0.5)
  })

  it('flick 未达标按位移阈值判定（正负对称）', () => {
    expect(settleDirection({ velocity: 0.49, distance: 40, threshold: 40 })).toBe(1)
    expect(settleDirection({ velocity: 0, distance: -41, threshold: 40 })).toBe(-1)
    expect(settleDirection({ velocity: 0.1, distance: 39, threshold: 40 })).toBe(0)
  })

  it('速度与位移都为零返回 0；flick 阈值可配', () => {
    expect(settleDirection({ velocity: 0, distance: 0, threshold: 40 })).toBe(0)
    expect(settleDirection({ velocity: 0.8, distance: 100, threshold: 40, flick: 1 })).toBe(1)
    expect(settleDirection({ velocity: 0.8, distance: 20, threshold: 40, flick: 1 })).toBe(0)
  })
})

describe('shared/gesture 指针捕获包装', () => {
  it('capturePointer 成功返回 true 并透传 pointerId；空元素安全', () => {
    const el = document.createElement('div')
    const captured: number[] = []
    el.setPointerCapture = ((id: number) => captured.push(id)) as Element['setPointerCapture']
    expect(capturePointer(el, 5)).toBe(true)
    expect(captured).toEqual([5])
    expect(capturePointer(null, 5)).toBe(false)
  })

  it('capturePointer 捕获抛错（未连接/已释放）返回 false，不阻断手势', () => {
    const el = document.createElement('div')
    el.setPointerCapture = (() => {
      throw new Error('InvalidPointerId')
    }) as Element['setPointerCapture']
    expect(capturePointer(el, 1)).toBe(false)
  })

  it('releasePointer 释放并吞掉重复释放异常；空元素安全', () => {
    const el = document.createElement('div')
    const released: number[] = []
    el.releasePointerCapture = ((id: number) => released.push(id)) as Element['releasePointerCapture']
    releasePointer(el, 9)
    expect(released).toEqual([9])
    el.releasePointerCapture = (() => {
      throw new Error('InvalidPointerId')
    }) as Element['releasePointerCapture']
    expect(() => releasePointer(el, 9)).not.toThrow()
    expect(() => releasePointer(null, 9)).not.toThrow()
  })
})
