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

/**
 * 元素当前可用行内尺寸（border box 宽）。
 * SSR / 未布局 / 环境不实现测量时返回 0（调用方按「基础值」处理，等观察回调纠正）。
 */
export function elementInlineSize(el: Element): number {
  const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null
  return rect && Number.isFinite(rect.width) ? rect.width : 0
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
 * 无 ResizeObserver 的环境（SSR / 极老引擎）返回空释放函数——容器口径退化为基础值，
 * 不抛错、不轮询。
 */
export function observeInlineSize(el: Element, cb: () => void): ObserveDisposer {
  if (typeof ResizeObserver === 'undefined') return noopDisposer

  let entry = sizeObservers.get(el)
  if (!entry) {
    const subscribers = new Set<() => void>()
    const observer = new ResizeObserver(() => {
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
