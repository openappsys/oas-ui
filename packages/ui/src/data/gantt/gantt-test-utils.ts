import { OASGantt } from './index.js'
import { toISODate } from '../../form/calendar/date-grid.js'
import type { GanttTask } from './index.js'

/** 测试内任务类型别名（组件清洗后的任务：id 必有）——与组件源码 TG 同构 */
export type TG = GanttTask & { id: string }

export function mount(attrs: Record<string, string> = {}): OASGantt {
  const el = new OASGantt()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

export function shadowOf(el: OASGantt): ShadowRoot {
  return el.shadowRoot!
}

export function bars(el: OASGantt): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.bars .bar')]
}

export function barOf(el: OASGantt, id: string): HTMLElement {
  return shadowOf(el).querySelector<HTMLElement>(`.bars .bar[data-id="${id}"]`)!
}

export function nameRows(el: OASGantt): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.side-body .row-name')]
}

/** 合成指针拖拽序列（down → move → up），clientX 用 defineProperty 兜底（对齐 scheduler 测试模式）。
 *  composed: true 必需——构造的 PointerEvent 默认不出 shadow root（UA 派发的真实指针事件恒 composed），
 *  而组件拖拽监听统一挂 document 层（真实引擎 setPointerCapture 兜底，见组件内注释）。 */
export function dragSeq(target: HTMLElement, dx: number, startX = 100): void {
  const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerId: 1 })
  Object.defineProperty(down, 'clientX', { value: startX })
  target.dispatchEvent(down)
  const move = new PointerEvent('pointermove', { bubbles: true, composed: true, pointerId: 1 })
  Object.defineProperty(move, 'clientX', { value: startX + dx })
  target.dispatchEvent(move)
  const up = new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 1 })
  Object.defineProperty(up, 'clientX', { value: startX + dx })
  target.dispatchEvent(up)
}

export const BASE_TASKS: GanttTask[] = [
  { id: 't1', name: '需求分析', start: '2026-03-02', end: '2026-03-06', progress: 40 },
  { id: 't2', name: '开发', start: '2026-03-05', end: '2026-03-13', progress: 20, dependencies: [{ id: 't1' }] },
  { id: 'm1', name: '发布', start: '2026-03-16' },
]

/** 本地时区今天（与组件 toISODate 同口径） */
export function todayIso(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 显式伪造元素属性（happy-dom 无布局：clientWidth/scrollLeft 默认不可写） */
export function stubProp(el: HTMLElement, key: string, value: unknown): void {
  Object.defineProperty(el, key, { value, configurable: true, writable: true })
}

// ===== 本批增强：依赖联动排程 / 框选多任务 / 拖拽建任务 =====

/** 按 id 取任务快照（找不到即抛，避免断言静默空转） */
export function taskOf(el: OASGantt, id: string): GanttTask {
  const t = el.tasks.find((x) => x.id === id)
  if (!t) throw new Error(`task not found: ${id}`)
  return t
}

/** 伪造元素几何盒（happy-dom 无布局） */
export function stubRect(el: Element, top: number, left: number, width: number, height: number): void {
  ;(el as HTMLElement).getBoundingClientRect = () =>
    ({
      top,
      left,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect
}

/** 合成指针事件（clientX/Y 用 defineProperty 兜底；Ctrl/Cmd 供追加语义） */
export function pointerAt(
  type: string,
  x: number,
  y: number,
  target: EventTarget,
  mods: { ctrlKey?: boolean; metaKey?: boolean } = {},
): PointerEvent {
  const e = new PointerEvent(type, { bubbles: true, composed: true, pointerId: 1, button: 0 })
  Object.defineProperty(e, 'clientX', { value: x })
  Object.defineProperty(e, 'clientY', { value: y })
  if (mods.ctrlKey) Object.defineProperty(e, 'ctrlKey', { value: true })
  if (mods.metaKey) Object.defineProperty(e, 'metaKey', { value: true })
  target.dispatchEvent(e)
  return e
}

/** 完整空白拖拽手势：down 落面板，move/up 落 document（对齐组件自建 bind/unbind 模式） */
export function marqueeGesture(
  panel: HTMLElement,
  from: [number, number],
  to: [number, number],
  mods: { ctrlKey?: boolean; metaKey?: boolean } = {},
): void {
  pointerAt('pointerdown', from[0], from[1], panel, mods)
  pointerAt('pointermove', to[0], to[1], document)
  pointerAt('pointerup', to[0], to[1], document, mods)
}

// ===== 本批新增：任务约束（constraint）+ 工作日日历（workdays）+ 依赖环 SCC =====

/** .bar.conflict 的 id 集合（升序，便于断言） */
export function conflictIdsOf(el: OASGantt): string[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.conflict')].map((b) => b.dataset.id ?? '').sort()
}

/** .bar.critical 的 id 集合（升序） */
export function criticalIdsOf(el: OASGantt): string[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.bar.critical')].map((b) => b.dataset.id ?? '').sort()
}

/** 运行期开启 auto-schedule 并捕获该瞬间的 oas-reschedule ids
 *  （mount 期首帧 reschedule 早于监听挂载，无法直接捕获） */
export function enableAuto(el: OASGantt): string[][] {
  const seen: string[][] = []
  el.addEventListener('oas-reschedule', (e) => seen.push((e as CustomEvent<{ ids: string[] }>).detail.ids))
  el.setAttribute('auto-schedule', '')
  return seen
}

/**
 * windowed（服务端行窗口模式）+ 宿主托管时间范围（range-start/range-end）机制测试。
 *
 * 契约见 shared/window-data.ts：
 * - 属性 `windowed`（布尔）+ `total`（全量行数）+ `window-start`（tasks[0] 的绝对行下标）；
 *   `tasks` 只承载 [window-start, window-start+len) 的已装载切片，行虚拟化窗口在 total 上算，
 *   渲染/定位按绝对行号。
 * - 可视行窗口 → expandWindow（±8 margin）→ 未被已装载区间覆盖时派发 `oas-window-request`
 *   （detail { start, end, reason }，半开、绝对行下标；同 need 去重，reason ∈ init/scroll/resize/data）。
 * - `range-start`/`range-end`（ISO 日）托管时间轴范围：buildUnits 用该范围（而非 rows 派生）；
 *   视觉时间窗前后各扩 1 个视口宽、`!rangeCovered` 时派发 `oas-range-request`（去重）。
 * - windowed 且缺 range-* → devWarn 一次并回落 rows 派生。
 * - windowed 下本地跨全量能力禁用（auto-schedule / 关键路径在部分数据上会算错）：跳过 + devWarn 一次。
 * - windowed 要求**扁平行切片**（切片即行序，不递归 children / 不受 expanded 影响，绝对行号按
 *   扁平行计）；键盘越出切片末端派发请求；aria 坐标（posinset/setsize/rowindex）按全量口径；
 *   行重排禁用；退出 windowed / 移除 range-* 复位去重态。
 * - 非 windowed：行为完全不变。
 */

export interface WinReq {
  start: number
  end: number
  reason: string
}

export interface RangeReq {
  startMs: number
  endMs: number
  reason: string
}

/** mount（监听器先于连接挂上，首帧 init 请求也能捕获） */
export function mountWindowed(attrs: Record<string, string>): { el: OASGantt; reqs: WinReq[]; rangeReqs: RangeReq[] } {
  const el = new OASGantt()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  const reqs: WinReq[] = []
  const rangeReqs: RangeReq[] = []
  el.addEventListener('oas-window-request', (e) => {
    const d = (e as CustomEvent).detail
    reqs.push({ start: d.start, end: d.end, reason: d.reason })
  })
  el.addEventListener('oas-range-request', (e) => {
    const d = (e as CustomEvent).detail
    rangeReqs.push({ startMs: d.startMs, endMs: d.endMs, reason: d.reason })
  })
  document.body.appendChild(el)
  return { el, reqs, rangeReqs }
}

export const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

export const DAY_MS = 86_400_000

/** 绝对行 [start, start+len) 的任务窗口切片（任务名/id 带绝对行号便于断言） */
export const taskSlice = (start: number, len: number): string =>
  JSON.stringify(
    Array.from({ length: len }, (_, i) => ({
      id: `t${start + i}`,
      name: `任务${start + i}`,
      start: `2026-03-${String((i % 27) + 1).padStart(2, '0')}`,
      end: `2026-03-${String((i % 27) + 2).padStart(2, '0')}`,
    })),
  )

export const tbodyOf = (el: OASGantt): HTMLElement => shadowOf(el).querySelector<HTMLElement>('.tbody')!
