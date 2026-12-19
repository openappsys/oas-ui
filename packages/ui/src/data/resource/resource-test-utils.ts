import { OASResource } from './index.js'
import type { ResourceItem } from './index.js'

export function mount(attrs: Record<string, string> = {}): OASResource {
  const el = new OASResource()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}
export function shadowOf(el: OASResource): ShadowRoot {
  return el.shadowRoot!
}

export function laneOf(el: OASResource, resourceId: string): HTMLElement {
  return shadowOf(el).querySelector<HTMLElement>(`.lane[data-resource-id="${resourceId}"]`)!
}

export function barsOf(el: OASResource, resourceId: string): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>(`.lane[data-resource-id="${resourceId}"] .bar`)]
}

export function barOf(el: OASResource, taskId: string, resourceId: string): HTMLElement {
  return shadowOf(el).querySelector<HTMLElement>(
    `.lane[data-resource-id="${resourceId}"] .bar[data-task-id="${taskId}"]`,
  )!
}

export function pillarsOf(el: OASResource, resourceId: string): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>(`.load[data-resource-id="${resourceId}"] .pillar`)]
}

export function tickTexts(el: OASResource): string[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.ticks .tick')].map((t) => t.textContent ?? '')
}

export const RES: ResourceItem[] = [
  { id: 'r1', name: '前端组' },
  { id: 'r2', name: '后端组' },
]

export const RES_JSON = JSON.stringify(RES)

// ===== 虚拟化测试共用设施（resource-virtual-*.test.ts 三个文件共享） =====

/** 冲刷一帧 rAF：scroll handler 的窗口重渲染在下一帧执行（三个虚拟化测试文件共用口径） */
export function flushRaf(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
}

export function scrollerOf(el: OASResource): HTMLElement {
  return shadowOf(el).querySelector<HTMLElement>('.scroller')!
}

/**
 * 伪视口（happy-dom 无布局，clientWidth/Height 恒 0）：按需覆写实例视口尺寸并触发窗口重算。
 * 只写实例属性；height 省略时保持当前值（仅列窗口用例的口径）。
 */
export function stubViewport(el: OASResource, width: number, height?: number): HTMLElement {
  const sc = scrollerOf(el)
  Object.defineProperty(sc, 'clientWidth', { value: width, configurable: true })
  if (height !== undefined) Object.defineProperty(sc, 'clientHeight', { value: height, configurable: true })
  el.requestUpdate()
  return sc
}

/**
 * 原型级视口桩：happy-dom 无布局，首连渲染读 clientWidth/Height 恒 0 → 组件走「回落全量」
 * 全量建 DOM；大表用例随后 stub 实例视口再窗口化重渲染一遍，首帧全量渲染是纯超额 DOM 创建。
 * 在 HTMLElement.prototype 补 getter 让首连即窗口化；实例 defineProperty 优先于原型 getter，
 * 需要验证「视口不可测 → 回落全量」的用例先调用 restorePrototypeViewport（回到恒 0 口径），
 * 或对实例覆写 0（行虚拟化「视口高不可测」用例）。
 */
let prototypeViewportInstalled = false
export function installPrototypeViewport(width = 360, height = 180): void {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height })
  prototypeViewportInstalled = true
}
/** 只移除补进来的 getter（configurable），原型链回落 happy-dom 自带实现；未安装时为空操作 */
export function restorePrototypeViewport(): void {
  if (!prototypeViewportInstalled) return
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>
  Reflect.deleteProperty(proto, 'clientWidth')
  Reflect.deleteProperty(proto, 'clientHeight')
  prototypeViewportInstalled = false
}

/** 泳道布局缓存视图（含窗口查询索引与快路径边界）（只读诊断） */
export type LaneCache = {
  entries: Array<{ key: string; taskId: string; index: number; segIndex: number; xStart: number; w: number }>
  segs: number
  order: number[]
  segTree: Float64Array | null
  segTreeSize: number
  maxEnd: number
  minStart: number
}

/** OASResource 内部诊断视图（只读）：横向列窗口 / 纵向行窗口 / 服务端窗口三组测试共用的字段并集 */
export type ResourceInternals = {
  laneLayout: Map<string, LaneCache>
  /** 负载矩阵缓存（每资源 capacities/loads/overCount；与 loadRows() DOM 查询同名不同物） */
  loadRows: Array<{ resource: { id: string }; capacities: number[]; loads: number[]; overCount: number }>
  winColStart: number
  winColEnd: number
  winLaneStart: number
  winLaneEnd: number
  winLoadStart: number
  winLoadEnd: number
  laneLayoutBuilds: number
  laneCullVisits: number
  canvasW: number
  winMode: { windowed: boolean; total: number; windowStart: number; loaded: { start: number; end: number } }
  periods: Array<{ startMs: number; endMs: number; label: string }>
  axisMs: { startMs: number; endMs: number } | null
  /** 列窗口 cull（画布坐标系、与视口无关；随机化性质测试直调） */
  cullLane: (lane: LaneCache, left: number, right: number) => number[]
}

export function internalsOf(el: OASResource): ResourceInternals {
  return el as unknown as ResourceInternals
}

/** 行虚拟化默认 token 模型高（happy-dom 读不到 token → 回落缺省）：泳道行 36+1px 框线、负载行 64+1px */
export const LANE_ROW_H = 37
export const LOAD_ROW_H = 65

/** 行虚拟化与服务端窗口测试共用的行 / spacer DOM 查询 */
export function laneRows(el: OASResource): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.lanes .row.lane')]
}
export function serverLoadRows(el: OASResource): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.loads .row.load')]
}
export function laneSpacers(el: OASResource): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.lanes > .row-spacer')]
}
export function loadSpacers(el: OASResource): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.loads > .row-spacer')]
}
