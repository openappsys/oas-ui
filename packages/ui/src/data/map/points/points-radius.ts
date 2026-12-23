/**
 * map 气泡标注层纯函数模块（内部模块，不进公开 API）。
 *
 * 契约：零 DOM——点位归一、数值域与半径映射在 SSR / 单测 / 组件三路径同一实现；
 * 半径线性映射（value → [MIN, MAX] px，无 value / 无数值域统一中档）；填充色与
 * oas-map 色阶同一表达式族（color-mix token 端点，暗色自动跟随），不引入组件依赖。
 */
import { regionFillExpr, valueRatio } from '../color-scale.js'

/** 气泡点位（宿主注入契约）：lon/lat 必填有限数值；value 参与半径与色档；label 作可访问名与原生提示 */
export interface MapPoint {
  lon: number
  lat: number
  value?: number
  label?: string
}

/** 半径映射区间（px）：视觉最小可点尺寸（touch-target 之下，标注层以 hover/标题为主）与显著最大档 */
export const POINT_RADIUS_MIN = 6
export const POINT_RADIUS_MAX = 18

/** 无 value / 数值域不成立时的统一中档半径（区间中点） */
export const POINT_RADIUS_MID = (POINT_RADIUS_MIN + POINT_RADIUS_MAX) / 2

/**
 * 归一化点位数组：只收数组输入；逐项过滤（lon/lat 非有限数值、非对象项剔除）。
 * value 仅收有限数值；label 仅收字符串。全部被剔除返回空数组（组件按空态渲染）。
 */
export function normalizePoints(raw: unknown): MapPoint[] {
  if (!Array.isArray(raw)) return []
  const out: MapPoint[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    if (typeof rec.lon !== 'number' || !Number.isFinite(rec.lon)) continue
    if (typeof rec.lat !== 'number' || !Number.isFinite(rec.lat)) continue
    const point: MapPoint = { lon: rec.lon, lat: rec.lat }
    if (typeof rec.value === 'number' && Number.isFinite(rec.value)) point.value = rec.value
    if (typeof rec.label === 'string' && rec.label !== '') point.label = rec.label
    out.push(point)
  }
  return out
}

/** 点位数值域：仅有限 value 参与；无有效 value → null（全部走中档） */
export function pointValueExtent(points: readonly MapPoint[]): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const p of points) {
    if (p.value === undefined || !Number.isFinite(p.value)) continue
    if (p.value < min) min = p.value
    if (p.value > max) max = p.value
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

/**
 * 点位半径（px）：value 在数值域内线性映射 [MIN, MAX]；无 value / 数值域不成立（全无 value、
 * max <= min）统一中档。返回 2 位小数（px 直写 style，与 map 坐标同精度口径）。
 */
export function pointRadius(value: number | undefined, extent: { min: number; max: number } | null): number {
  if (value === undefined || !Number.isFinite(value) || !extent || !(extent.max > extent.min)) return POINT_RADIUS_MID
  const t = valueRatio(value, extent.min, extent.max)
  const r = POINT_RADIUS_MIN + t * (POINT_RADIUS_MAX - POINT_RADIUS_MIN)
  return Number(r.toFixed(2))
}

/**
 * 气泡填充表达式：与 oas-map 色阶同一表达式族（color-mix token 端点 25–96 占位压缩，
 * 暗色 / 高对比自动跟随）；colors 覆盖端点透传（null = token 蓝系缺省）。
 */
export function bubbleFillExpr(
  value: number | undefined,
  extent: { min: number; max: number } | null,
  colors: readonly [string, string] | null,
): string {
  const t = value === undefined || !extent ? 0.5 : valueRatio(value, extent.min, extent.max)
  return regionFillExpr(t, colors)
}
