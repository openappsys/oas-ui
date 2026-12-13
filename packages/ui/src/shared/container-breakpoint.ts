/**
 * container-breakpoint —— 「按实际可用宽度」判定断点的共享工具（容器口径的 JS 侧）。
 *
 * 背景：断点简写协议（如 `span="24 md:12"`、`columns="1 md:2"`）原先按**视口**宽度判定
 * （shadow 内生成 `@media` 规则）。组件被嵌入窄栏 / 窄卡片而视口很宽时视口口径完全失效；
 * 容器口径按组件实际可用宽度判定。
 *
 * 分工（两类落地形态，按「响应式值写在哪个元素上」区分）：
 * 1. 值写在容器的**后代**元素上（如 masonry 的 `.masonry`、flex 的 `.wrap`、matrix 的 `.row`）：
 *    纯 CSS `@container <name> (...)` 即可，无需本模块（零延迟、无 JS 抖动）。
 * 2. 值写在**组件根元素自身**上（grid-item 的 `grid-column`、space 的 `flex-direction`、
 *    masonry 的钉列列数）：`@container` 无法查询容器自身，只能由 `observeInlineSize` 观察
 *    容器宽度 + `activeBreakpointName` 映射断点，JS 改写根元素样式。
 *
 * 断点表与断点简写协议（sm 640 / md 768 / lg 1024 / xl 1280，移动优先 min-width）一致；
 * 各处组件仍各自维护生成 CSS 用的字面量表（`@media` / `@container` 不支持 CSS 变量），
 * 本模块只服务 JS 判定，两者改动需同步。
 *
 * **测量口径 = content box**（与 CSS `@container` 的判定口径一致）：`@container` 查的是容器
 * 的 content box，若 JS 用 border box（`getBoundingClientRect`）判定，宿主带 padding / border 时
 * 两侧会在断点边缘各判各的（CSS 认为未命中、JS 认为已命中）。故优先用 `ResizeObserver` 的
 * `entry.contentRect.width`（引擎给的 content box 宽）；首帧 / 无 RO 回调时回退
 * `getBoundingClientRect` 并扣减 padding、border。回退路径的残余差异：滚动条槽位
 * （overlay 滚动条无影响，classic 滚动条不计入 content box 但也不计入扣减）、
 * `transform: scale` 后的视觉宽（gBCR 反映变换后尺寸、content box 不会）。这些差异只出现在
 * 首帧与回调之间，RO 回调落定后即被 content box 值覆盖。
 */

/** 断点名（移动优先升序） */
export const BREAKPOINT_NAMES = ['sm', 'md', 'lg', 'xl'] as const

export type BreakpointName = (typeof BREAKPOINT_NAMES)[number]

/** 断点最小宽度（px）：命中语义为 `width >= 该值` */
export const BREAKPOINT_MIN_WIDTH_PX: Record<BreakpointName, number> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
}

/**
 * 宽度 → 命中的最大断点名（min-width 级联语义：宽断点覆盖窄断点）。
 * 不足最小断点返回空串；非法/负数按 0 处理。
 */
export function activeBreakpointName(width: number): BreakpointName | '' {
  if (!Number.isFinite(width) || width <= 0) return ''
  let hit: BreakpointName | '' = ''
  for (const name of BREAKPOINT_NAMES) {
    if (width >= BREAKPOINT_MIN_WIDTH_PX[name]) hit = name
  }
  return hit
}

/** 元素 content box 宽缓存（`ResizeObserver` 回调刷新；key = 被观察元素） */
const contentWidths = new WeakMap<Element, number>()

/**
 * 元素当前可用行内尺寸（**content box** 宽，与 CSS `@container` 判定口径一致）。
 *
 * 优先用 `ResizeObserver` 回调记录的 `contentRect.width`；未观察到 / 尚未回调（SSR、首帧）时
 * 回退 `getBoundingClientRect` 并扣减左右 padding 与 border（见文件头「测量口径」）。
 * SSR / 无测量能力时返回 0（调用方按「基础值」处理，等观察回调纠正）。
 */
export function elementInlineSize(el: Element): number {
  const measured = contentWidths.get(el)
  if (measured !== undefined) return measured
  return measureContentWidth(el)
}

/** 元素 content box 宽（缓存未命中时的测量回退）：border box − 左右 padding − 左右 border */
function measureContentWidth(el: Element): number {
  const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
  if (!rect || !Number.isFinite(rect.width)) return 0
  if (typeof getComputedStyle !== 'function') return rect.width
  const style = getComputedStyle(el)
  const subtract = (value: string | undefined): number => {
    const n = Number.parseFloat(value ?? '')
    return Number.isFinite(n) ? n : 0
  }
  const horizontal =
    subtract(style.paddingLeft) +
    subtract(style.paddingRight) +
    subtract(style.borderLeftWidth) +
    subtract(style.borderRightWidth)
  return horizontal === 0 ? rect.width : Math.max(0, rect.width - horizontal)
}

interface SizeObserverEntry {
  observer: ResizeObserver
  subscribers: Set<() => void>
}

/**
 * 每个元素共享一个 ResizeObserver（同一宿主上多个订阅者不重复观察——同一 grid 的每个
 * oas-grid-item 都要跟宿主宽度，逐个建观察器会放大回调数量）。
 */
const sizeObservers = new WeakMap<Element, SizeObserverEntry>()

/** 幂等释放函数 */
export type ObserveDisposer = () => void

const noopDisposer: ObserveDisposer = () => {}

/**
 * 观察元素尺寸变化（只通知「可能变化了」，回调自行读宽度重算）。
 * 返回幂等 disposer：最后一个订阅者释放时断开并注销观察器。
 *
 * 回调前先把 `entry.contentRect.width`（content box，与 `@container` 同口径）写进测量缓存，
 * 回调里 `elementInlineSize(el)` 即可直接读到该值；无 entry（unobserve 竞态 / 环境不给
 * entries 的替身）时回退到 gBCR 扣减测量，保证缓存不会读到上一次的陈旧宽度。
 *
 * 无 ResizeObserver 的环境（SSR / 极老引擎）返回空释放函数——容器口径退化为基础值，
 * 不抛错、不轮询。
 */
export function observeInlineSize(el: Element, cb: () => void): ObserveDisposer {
  if (typeof ResizeObserver === 'undefined') return noopDisposer

  let entry = sizeObservers.get(el)
  if (!entry) {
    const subscribers = new Set<() => void>()
    const observer = new ResizeObserver((entries) => {
      let recorded = false
      for (const item of entries ?? []) {
        if (item.target !== el) continue
        const width = item.contentRect?.width
        if (typeof width === 'number' && Number.isFinite(width)) {
          contentWidths.set(el, width)
          recorded = true
        }
      }
      if (!recorded) contentWidths.set(el, measureContentWidth(el))
      // 快照遍历：回调里可能增删订阅（如 update 重排订阅关系）
      for (const fn of [...subscribers]) fn()
    })
    observer.observe(el)
    entry = { observer, subscribers }
    sizeObservers.set(el, entry)
  }

  entry.subscribers.add(cb)
  const shared = entry

  return () => {
    shared.subscribers.delete(cb)
    if (shared.subscribers.size > 0) return
    shared.observer.disconnect()
    if (sizeObservers.get(el) === shared) sizeObservers.delete(el)
  }
}
