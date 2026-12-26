/**
 * map inset（插图小窗）纯函数模块（内部模块，不进公开 API）。
 *
 * 印刷地图通行解 = inset 插图窗：主图旁开小窗，窗内对指定经纬度矩形区域独立放大渲染。
 * 本模块承载 inset 的全部纯函数（零 DOM 依赖，SSR 快照与客户端渲染共用同一份输出）：
 * - normalizeMapInsets：宿主配置归一（非法项跳过 + 计数，组件层据计数 devWarn 一次）；
 * - createInsetProjection：区域矩形 → 独立投影帧（复用 map-geometry 的 createProjection，
 *   留白/缩放/居中/坐标精度与主图同一套契约）；
 * - filterFeaturesInRegion：区域外要素不渲染（投影空间 bbox 相交判定）；
 * - insetIndicatorRect：主图上虚线指示框的几何（区域矩形在主图帧内的左上原点 + 宽高）。
 */

import {
  createProjection,
  projectedBounds,
  mercatorRaw,
  type GeoFeature,
  type GeoFeatureCollection,
  VIEWBOX_PAD_RATIO,
  type MapProjection,
  type MapRawProjection,
} from './map-geometry.js'

/** inset 窗的目标区域（十进制度经纬度矩形，min < max） */
export interface MapInsetRegion {
  lonMin: number
  latMin: number
  lonMax: number
  latMax: number
}

/** inset 窗在主图视口内的角位（物理角位，与书写方向正交） */
export type MapInsetPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'

/** insets property 的单项配置 */
export interface MapInsetConfig {
  region: MapInsetRegion
  position?: MapInsetPosition
  /** 窗内容宽（px，border 不计入）；缺省 = 主图渲染宽 30% */
  width?: number
  /** 窗标签（窗顶说明文字）；缺省/空白 = 不渲染标签 */
  label?: string
}

/** 归一后的 inset 窗帧（渲染与事件 detail 的单一形态） */
export interface MapInsetFrame {
  region: MapInsetRegion
  position: MapInsetPosition
  /** 窗内容宽（px）：显式 width（截到主图宽）或缺省 30% 主图宽 */
  width: number
  label: string | null
  /** 窗序号（0 起，按保留顺序编号；data-inset 属性与 oas-region-click detail.insetIndex 同源） */
  index: number
}

/** 合法角位表（严格匹配：trim 后全等） */
export const INSET_POSITIONS: readonly MapInsetPosition[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left']

/** 最多窗数（超出的合法项丢弃并计入非法计数，宿主可感知） */
export const MAP_INSET_MAX = 2

/** 宿主宽非法（SSR / 无布局帧）时的回退口径（与组件层 DEFAULT_MAP_WIDTH 同值） */
const FALLBACK_HOST_WIDTH = 520

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** region 合法：四值有限、min < max、经度 ±180 / 纬度 ±90 内 */
function isValidRegion(r: unknown): r is MapInsetRegion {
  if (!r || typeof r !== 'object') return false
  const rec = r as Record<string, unknown>
  const { lonMin, latMin, lonMax, latMax } = rec
  if (!isFiniteNumber(lonMin) || !isFiniteNumber(latMin) || !isFiniteNumber(lonMax) || !isFiniteNumber(latMax)) {
    return false
  }
  if (lonMin >= lonMax || latMin >= latMax) return false
  if (lonMin < -180 || lonMax > 180 || latMin < -90 || latMax > 90) return false
  return true
}

/**
 * insets 配置归一：非法项跳过 + 计数（组件层据 invalidCount devWarn 一次，同一赋值帧内
 * 不重复告警）；合法项补齐缺省并按保留顺序编号。null/undefined = 无窗无非法（属性未设）。
 *
 * 容错契约（逐项独立判定，一项非法不影响其余合法项）：
 * - 项须为对象且 region 合法（见 isValidRegion）；
 * - position 须为四角位字面量（trim 后全等），缺省 bottom-right；
 * - width 须为正有限数（超出主图宽截到主图宽），缺省 = 主图渲染宽 30%（取整）；
 * - label 须为 string（或 null/undefined = 无标签；空白串按无标签），非字符串计非法。
 */
export function normalizeMapInsets(raw: unknown, hostWidth: number): { insets: MapInsetFrame[]; invalidCount: number } {
  if (raw == null) return { insets: [], invalidCount: 0 }
  if (!Array.isArray(raw)) return { insets: [], invalidCount: 1 }
  const hostW = isFiniteNumber(hostWidth) && hostWidth > 0 ? hostWidth : FALLBACK_HOST_WIDTH
  const insets: MapInsetFrame[] = []
  let invalidCount = 0
  for (const item of raw) {
    // 结构与 region 判定
    if (!item || typeof item !== 'object' || !isValidRegion((item as Record<string, unknown>).region)) {
      invalidCount++
      continue
    }
    const rec = item as Record<string, unknown>
    const region = rec.region as MapInsetRegion
    // position：缺省 bottom-right；给了但不合法 = 整项非法（与「非法项跳过」同则，不静默换值）
    let position: MapInsetPosition = 'bottom-right'
    if (rec.position != null) {
      const p = typeof rec.position === 'string' ? (rec.position.trim() as MapInsetPosition) : null
      if (p === null || !INSET_POSITIONS.includes(p)) {
        invalidCount++
        continue
      }
      position = p
    }
    // width：缺省 30% 主图宽；给了但不合法 = 整项非法；超主图宽截断（防荒诞覆盖布局）
    let width = Math.round(hostW * 0.3)
    if (rec.width != null) {
      if (!isFiniteNumber(rec.width) || rec.width <= 0) {
        invalidCount++
        continue
      }
      width = Math.min(Math.round(rec.width), hostW)
    }
    // label：非字符串计非法；空白串按无标签
    let label: string | null = null
    if (rec.label != null) {
      if (typeof rec.label !== 'string') {
        invalidCount++
        continue
      }
      const trimmed = rec.label.trim()
      label = trimmed === '' ? null : trimmed
    }
    if (insets.length >= MAP_INSET_MAX) {
      // 超出窗数上限：合法项也丢弃并计数（组件层 devWarn 覆盖此语义）
      invalidCount++
      continue
    }
    insets.push({ region, position, width, label, index: insets.length })
  }
  return { insets, invalidCount }
}

/**
 * 区域矩形 → 合成单面 FeatureCollection：createProjection 以数据包围盒建帧，
 * 注入区域矩形本身即得「精确贴合区域」的投影帧（复用主图同一套留白/缩放/居中契约，
 * 不另起一套帧数学）。
 */
export function regionFeatureCollection(region: MapInsetRegion): GeoFeatureCollection {
  const { lonMin, latMin, lonMax, latMax } = region
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: null,
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [lonMin, latMin],
              [lonMax, latMin],
              [lonMax, latMax],
              [lonMin, latMax],
              [lonMin, latMin],
            ],
          ],
        },
      },
    ],
  }
}

/**
 * 区域矩形 → 独立投影帧（每窗一帧，随 update 生命周期重建）。
 * 区域四角投影能力由 raw 决定（内置墨卡托恒可投影；自定义 raw 返回 null 时
 * createProjection 得到空 bounds → 返回 null，组件层跳过该窗）。
 * 留白口径与主图同源：直接复用 map-geometry 的 VIEWBOX_PAD_RATIO（区域描边/hover 不出窗缘，
 * 数据占可视域 1/(1+2×ratio)），不另设本地常量防两处数值漂移。
 */
export function createInsetProjection(
  region: MapInsetRegion,
  targetWidth: number,
  targetHeight: number | null = null,
  raw: MapRawProjection = mercatorRaw,
): MapProjection | null {
  return createProjection(regionFeatureCollection(region), targetWidth, targetHeight, VIEWBOX_PAD_RATIO, raw)
}

/**
 * 区域内要素过滤：feature 的投影空间 bbox 与区域投影 bbox 相交才保留
 * （区域外要素不渲染的口径——要素级判定，相交要素的越界部分由 svg 视口裁剪）。
 * 纯函数无缓存：与主渲染同帧同次遍历量级，数据量由宿主边界数据决定。
 */
export function filterFeaturesInRegion(
  fc: GeoFeatureCollection,
  region: MapInsetRegion,
  raw: MapRawProjection = mercatorRaw,
): GeoFeature[] {
  const regionBounds = projectedBounds(regionFeatureCollection(region), raw)
  if (!regionBounds) return []
  const out: GeoFeature[] = []
  for (const feature of fc.features) {
    const fb = projectedBounds({ type: 'FeatureCollection', features: [feature] }, raw)
    if (!fb) continue
    if (
      fb.maxX >= regionBounds.minX &&
      fb.minX <= regionBounds.maxX &&
      fb.maxY >= regionBounds.minY &&
      fb.minY <= regionBounds.maxY
    ) {
      out.push(feature)
    }
  }
  return out
}

/**
 * 主图虚线指示框几何：区域矩形四角在主图帧内的投影极值 → 左上原点 + 宽高
 * （字符串经 proj.format 与 path 坐标同精度）。任一角不可投影（自定义 raw 返回 null）
 * 返回 null，组件层跳过该指示框。
 */
export function insetIndicatorRect(
  region: MapInsetRegion,
  proj: Pick<MapProjection, 'project' | 'format'>,
): { x: string; y: string; width: string; height: string } | null {
  const corners = [
    proj.project(region.lonMin, region.latMin),
    proj.project(region.lonMax, region.latMin),
    proj.project(region.lonMax, region.latMax),
    proj.project(region.lonMin, region.latMax),
  ]
  for (const c of corners) {
    if (!c) return null
  }
  const xs = corners.map((c) => c!.x)
  const ys = corners.map((c) => c!.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    x: proj.format(x),
    y: proj.format(y),
    width: proj.format(Math.max(...xs) - x),
    height: proj.format(Math.max(...ys) - y),
  }
}
