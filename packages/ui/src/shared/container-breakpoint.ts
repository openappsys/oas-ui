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

/**
 * 元素 content box 宽缓存（`ResizeObserver` 回调刷新；key = 被观察元素）。
 *
 * 回调内分两阶段：第一阶段只读（遍历全部 entry 取 content-box 布局宽），第二阶段
 * 统一写缓存并派发回调——一帧内多个 entry 不会出现「读 → 写 DOM → 读下一个」的交错
 * 强制 reflow。
 */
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

/** 单个元素上的订阅集合（同一元素多订阅者共享观察） */
interface SizeSubscription {
  subscribers: Set<() => void>
  observer: ResizeObserver | null
}

/**
 * 模块级共享 ResizeObserver：所有被观察元素挂在同一个观察器上（按构造器分组——
 * 测试替身替换全局 ResizeObserver 时不会复用旧构造器建的实例）。同一帧变化的多个
 * 元素会进入同一次回调，便于先批量读后统一派发。
 */
const sharedObservers = new Map<typeof ResizeObserver, ResizeObserver>()
const observerTargets = new Map<ResizeObserver, Set<Element>>()
const subscriptions = new WeakMap<Element, SizeSubscription>()
/** 当前活跃观察元素（无 entry 的兼容回退路径需要遍历；最后一个订阅释放即移除） */
const activeElements = new Set<Element>()

/** 幂等释放函数 */
export type ObserveDisposer = () => void

const noopDisposer: ObserveDisposer = () => {}

/**
 * 从 `ResizeObserverEntry` 取 content-box 布局宽（零 reflow，不触发布局读取）：
 * 优先 `contentBoxSize`（数组或单对象形式的 `inlineSize`），其次 `contentRect.width`；
 * 都没有有效数值时返回 null，由调用方回退 gBCR 测量。
 */
function entryContentWidth(item: ResizeObserverEntry): number | null {
  const box = (item as ResizeObserverEntry & { contentBoxSize?: ResizeObserverSize[] | ResizeObserverSize })
    .contentBoxSize
  const first = Array.isArray(box) ? box[0] : box
  const inline = first?.inlineSize
  if (typeof inline === 'number' && Number.isFinite(inline)) return inline
  const width = item.contentRect?.width
  if (typeof width === 'number' && Number.isFinite(width)) return width
  return null
}

interface MeasuredUpdate {
  el: Element
  width: number
  /** 宽度/档位变化的元素才派发回调（同宽去重） */
  notify: boolean
}

/**
 * 第二阶段：先统一写入全部测量缓存（纯写），全部落定后再逐个派发变化订阅者
 * （快照遍历：回调里可能增删订阅，如 update 重排订阅关系）。
 */
function applyUpdates(updates: MeasuredUpdate[]): void {
  for (const update of updates) contentWidths.set(update.el, update.width)
  for (const update of updates) {
    if (!update.notify) continue
    const sub = subscriptions.get(update.el)
    if (!sub) continue
    for (const fn of [...sub.subscribers]) fn()
  }
}

/** 共享观察器回调：帧内两阶段（先只读算全部目标宽，再统一写缓存并派发） */
function handleResize(entries?: ResizeObserverEntry[]): void {
  const list = entries ?? []
  if (list.length === 0) {
    // 环境不给 entries（unobserve 竞态 / 替身）：对所有活跃观察元素只读回退测量并强制通知，
    // 保证缓存不会停留在上一次的陈旧宽度（兼容既有语义）
    const updates: MeasuredUpdate[] = []
    for (const el of [...activeElements]) {
      const sub = subscriptions.get(el)
      if (!sub || sub.subscribers.size === 0) continue
      updates.push({ el, width: measureContentWidth(el), notify: true })
    }
    applyUpdates(updates)
    return
  }

  // 第一阶段：只读。遍历全部 entry，算完所有目标宽度并做宽度 diff；此间不写缓存、不派发。
  const updates: MeasuredUpdate[] = []
  const seen = new Set<Element>()
  for (const item of list) {
    const target = item?.target
    if (!target || seen.has(target)) continue
    const sub = subscriptions.get(target)
    if (!sub || sub.subscribers.size === 0) continue
    seen.add(target)
    const measured = entryContentWidth(item)
    if (measured !== null) {
      // 同宽去重：entry 给出的 content-box 宽与上次一致时不重复派发
      updates.push({ el: target, width: measured, notify: contentWidths.get(target) !== measured })
    } else {
      // entry 缺有效宽度：gBCR 扣减测量（仍是只读；含 transform 缩放偏差的兜底路径）
      updates.push({ el: target, width: measureContentWidth(target), notify: true })
    }
  }

  // 第二阶段：统一写缓存 + 派发回调（全部读取已完成，杜绝读写交错强制 reflow）
  applyUpdates(updates)
}

/**
 * 观察元素尺寸变化（只通知「可能变化了」，回调自行读宽度重算）。
 * 返回幂等 disposer：最后一个订阅者释放时 unobserve 该元素，若所有元素都释放则断开观察器。
 *
 * 回调前先把 `entry.contentBoxSize[0].inlineSize` / `entry.contentRect.width`（content box，
 * 与 `@container` 同口径，零 reflow）写进测量缓存，回调里 `elementInlineSize(el)` 即可直接
 * 读到该值；无有效 entry 宽度时回退到 gBCR 扣减测量。同帧多个元素先批量读完再派发，
 * 同宽重复 entry 不重复派发。
 *
 * 无 ResizeObserver 的环境（SSR / 极老引擎）返回空释放函数——容器口径退化为基础值，
 * 不抛错、不轮询。
 */
export function observeInlineSize(el: Element, cb: () => void): ObserveDisposer {
  if (typeof ResizeObserver === 'undefined') return noopDisposer

  const ctor = ResizeObserver
  let sub = subscriptions.get(el)
  if (!sub) {
    sub = { subscribers: new Set(), observer: null }
    subscriptions.set(el, sub)
  }
  if (!sub.observer) {
    let observer = sharedObservers.get(ctor)
    if (!observer) {
      observer = new ctor((entries) => handleResize(entries))
      sharedObservers.set(ctor, observer)
      observerTargets.set(observer, new Set())
    }
    sub.observer = observer
    observerTargets.get(observer)!.add(el)
    activeElements.add(el)
    observer.observe(el)
  }
  sub.subscribers.add(cb)
  const shared = sub

  return () => {
    // 先摘订阅者：重复调用 disposer 在已无订阅时直接返回，保证幂等
    if (!shared.subscribers.delete(cb)) return
    if (shared.subscribers.size > 0) return
    const observer = shared.observer
    shared.observer = null
    if (observer) {
      observer.unobserve(el)
      const targets = observerTargets.get(observer)
      targets?.delete(el)
      if (!targets || targets.size === 0) {
        observer.disconnect()
        observerTargets.delete(observer)
        for (const [key, value] of sharedObservers) {
          if (value === observer) sharedObservers.delete(key)
        }
      }
    }
    activeElements.delete(el)
    // 末个订阅者释放时清掉该元素缓存：重订阅后的首次观察回调同宽也不被旧缓存去重吞掉
    contentWidths.delete(el)
    if (subscriptions.get(el) === shared) subscriptions.delete(el)
  }
}
