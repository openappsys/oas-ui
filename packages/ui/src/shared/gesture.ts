/**
 * 手势参数层（shared）——移动手势的统一原语。
 *
 * 解决什么：方向锁 / 速度窗口 / 落定判定 / 指针会话原本在三处组件里各自内联，参数口径
 * 分散（方向门槛 8px、速度窗口 dt 下限 8ms、flick 0.5px/ms 各复制一份）。本模块把四件事
 * 收敛为「纯函数 + 组件持有的状态」，组件只负责自己的业务策略（开哪一侧、拉多少、关不关）。
 *
 * - **指针会话**：`beginGesture` / `trackGesture` / `finishGesture` 推进 down→move→up/cancel
 *   的位移封账与结束方式；`gestureMatches` 按 pointerId 过滤多指干扰；`capturePointer` /
 *   `releasePointer` 包装 `setPointerCapture`（失败/重复释放一律吞掉，不阻断手势）。
 * - **方向锁**：`lockGestureAxis` 在 pending 阶段零副作用，越锁门槛后按主轴 x / y 锁定，
 *   锁定后不可改判（45° 判给纵向，交还原生滚动）。
 * - **速度采样器**：末 N 个采样点的窗口化速度（`v = (末点 - 首点) / dt`）；`dt` 低于下限
 *   （默认 8ms）一律回退 0——合成事件同刻连发时 dt≈0，速度不可信，调用方走位移阈值。
 * - **落定判定**：`settleDirection` —— flick 达标按速度方向吸附，否则按位移阈值。
 *
 * 纯数据模块：导入不触碰 window / navigator（SSR 安全）；时间与位置全部由调用方传入
 * （单测可注入时钟逐点驱动）。组件不得再自写 pointer 会话与速度采样（engineering.md §3）。
 */

/** 方向锁定门槛默认值（px）：位移须超过才决定横 / 纵轴 */
export const DEFAULT_LOCK_THRESHOLD = 8

/** 速度窗口默认采样点数（2 = 与「最近两点」口径一致） */
export const DEFAULT_VELOCITY_SAMPLES = 2

/** 速度窗口 dt 下限（ms）：低于它视为同刻连发，速度不可信 */
export const DEFAULT_DT_FLOOR = 8

/** flick 速度阈值默认值（px/ms） */
export const DEFAULT_FLICK_VELOCITY = 0.5

/** 方向锁状态：pending 未定 / x 横轴 / y 纵轴 */
export type GestureAxis = 'pending' | 'x' | 'y'

/** 手势结束方式：松手 / 被引擎取消（组件自行决定取消语义，本层只记录事实） */
export type GestureEndKind = 'up' | 'cancel'

/** 会话起点所需的最小指针字段（PointerEvent 结构子集） */
export interface GesturePoint {
  pointerId: number
  clientX: number
  clientY: number
}

/** move 所需的最小指针字段 */
export interface GestureMove {
  clientX: number
  clientY: number
}

/** 进行中的指针会话（组件持有；字段由本模块的纯函数推进） */
export interface GestureSession {
  readonly pointerId: number
  readonly startX: number
  readonly startY: number
  /** 当前位移（相对起点，move 时刷新） */
  dx: number
  dy: number
  /** 方向锁状态（只有调用 lockGestureAxis 的会话会离开 pending） */
  axis: GestureAxis
  /** 是否已结束（up / cancel 后置位） */
  ended: boolean
  /** 结束方式（未结束时 null） */
  endKind: GestureEndKind | null
}

/** 开始一次指针会话：记录 pointerId 与起点，位移归零、方向待定 */
export function beginGesture(ev: GesturePoint): GestureSession {
  return {
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    dx: 0,
    dy: 0,
    axis: 'pending',
    ended: false,
    endKind: null,
  }
}

/** 刷新相对起点的位移（结束后的 move 一律忽略） */
export function trackGesture(session: GestureSession, ev: GestureMove): void {
  if (session.ended) return
  session.dx = ev.clientX - session.startX
  session.dy = ev.clientY - session.startY
}

/** 事件是否属于当前会话（未结束且 pointerId 一致） */
export function gestureMatches(session: GestureSession | null | undefined, ev: { pointerId: number }): boolean {
  return session != null && !session.ended && ev.pointerId === session.pointerId
}

/**
 * 推进方向锁：pending 阶段门槛内零副作用；越过门槛按主轴锁定并返回；锁定后不可改判。
 * 45°（|dx| == |dy|）判给纵向——纵向手势交还原生滚动，横滑必须明确占优才接管。
 */
export function lockGestureAxis(session: GestureSession, threshold = DEFAULT_LOCK_THRESHOLD): GestureAxis {
  if (session.axis !== 'pending') return session.axis
  if (Math.abs(session.dx) <= threshold && Math.abs(session.dy) <= threshold) return 'pending'
  session.axis = Math.abs(session.dx) > Math.abs(session.dy) ? 'x' : 'y'
  return session.axis
}

/** 结束会话：记录结束方式；幂等（重复结束保留首次方式） */
export function finishGesture(session: GestureSession, kind: GestureEndKind = 'up'): void {
  if (session.ended) return
  session.ended = true
  session.endKind = kind
}

/** 速度采样器选项 */
export interface VelocitySamplerOptions {
  /** 窗口采样点数（默认 2；取末 N 点的首末两点算平均速度） */
  samples?: number
  /** dt 下限（ms，默认 8）：低于它速度回退 0 */
  dtFloor?: number
}

/** 速度采样器（组件每手势持有一个实例，push 各采样点后取 velocity） */
export interface VelocitySampler {
  /** 追加一个采样点（位置 px + 时间 ms，通常来自 PointerEvent.clientX/clientY 与 timeStamp） */
  push(pos: number, time: number): void
  /** 当前窗口速度（px/ms）；采样不足两点或 dt 低于下限返回 0 */
  velocity(): number
  /** 清空窗口（新手势开始时调用） */
  reset(): void
}

/**
 * 创建窗口化速度采样器。
 *
 * 语义与「末两点速度」兼容：默认 samples=2 时 `v = (last - prev) / dt`；
 * 采样点数增大时取窗口内首末两点（平均速度，抗瞬时抖动），窗口容量 = samples。
 */
export function createVelocitySampler(options: VelocitySamplerOptions = {}): VelocitySampler {
  const capacity = Math.max(2, Math.floor(options.samples ?? DEFAULT_VELOCITY_SAMPLES))
  const dtFloor = Math.max(0, options.dtFloor ?? DEFAULT_DT_FLOOR)
  const points: Array<{ pos: number; time: number }> = []
  return {
    push(pos: number, time: number): void {
      points.push({ pos, time })
      if (points.length > capacity) points.shift()
    },
    velocity(): number {
      if (points.length < 2) return 0
      const first = points[0]!
      const last = points[points.length - 1]!
      const dt = last.time - first.time
      // 同刻连发（dt≈0）速度不可信：一律回退 0，调用方走位移阈值
      if (dt < dtFloor) return 0
      return (last.pos - first.pos) / dt
    },
    reset(): void {
      points.length = 0
    },
  }
}

/** 落定判定参数 */
export interface SettleDirectionOptions {
  /** 当前速度（px/ms，取速度采样器结果） */
  velocity: number
  /** 当前位移（px，与速度同向为正） */
  distance: number
  /** 位移阈值（px） */
  threshold: number
  /** flick 速度阈值（px/ms，默认 0.5） */
  flick?: number
}

/**
 * 落定方向判定：flick 达标按速度方向吸附（无视位移）；否则按位移阈值。
 * 返回 -1 / 0 / 1（0 = 回弹到原位）。
 */
export function settleDirection(options: SettleDirectionOptions): -1 | 0 | 1 {
  const { velocity, distance, threshold } = options
  const flick = options.flick ?? DEFAULT_FLICK_VELOCITY
  if (Math.abs(velocity) >= flick) return velocity > 0 ? 1 : -1
  if (Math.abs(distance) >= threshold) return distance > 0 ? 1 : -1
  return 0
}

/**
 * 指针捕获包装：失败（元素未连接 / 指针已释放 / 引擎不支持）不阻断本次手势。
 * @returns 是否捕获成功
 */
export function capturePointer(el: Element | null | undefined, pointerId: number): boolean {
  if (!el) return false
  try {
    el.setPointerCapture(pointerId)
    return true
  } catch {
    return false
  }
}

/** 释放指针捕获：已释放 / 从未捕获 / 元素缺失一律静默（幂等） */
export function releasePointer(el: Element | null | undefined, pointerId: number): void {
  if (!el) return
  try {
    el.releasePointerCapture(pointerId)
  } catch {
    /* 已释放或从未捕获 */
  }
}
