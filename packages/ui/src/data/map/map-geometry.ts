/**
 * map 纯函数几何模块（内部模块，不进公开 API）。
 *
 * 契约：
 * - 零 DOM 依赖：SSR 快照与客户端渲染共用，同一输入输出逐字节确定（无模块级随机 / 自增 id）；
 * - 原始投影型可插拔：内置 Web 墨卡托（球面等比圆柱，经度 → 弧度线性映射、纬度经正形等量
 *   纬度非线性映射，纬度夹到 ±85.0511° 即 Web 墨卡托标准边界，防极点 y → ∞ 发散）；
 *   模块级注册表（registerMapProjection / resolveMapProjection）承载具名投影，
 *   createProjection 接受任意原始投影，缺省墨卡托（历史行为零漂移）；
 * - **坐标直出 px**：createProjection 接收目标渲染宽高，输出已含等比缩放与居中的 svg 像素
 *   坐标——不用 viewBox 变换（Chromium 在 shadow root 内对 viewBox 变换的 SVG 子元素命中
 *   测试错位的引擎缺陷会让点击 / 悬停 / title 全部失效，px 直出从根上移除触发条件）；
 * - 环结构 → SVG path：Polygon 的外环与洞、MultiPolygon 的多面全部逐环保留为子路径
 *   （fill-rule 由组件层用 evenodd 消费，洞与嵌套岛层级不拍平）；
 * - 容错：非法 feature / 环 / 坐标点跳过不抛错（组件层 devWarn + 纯底图 / 空态）。
 */

/** FeatureCollection 归一形态（只收 Polygon / MultiPolygon 面要素） */
export interface GeoFeature {
  type: 'Feature'
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: unknown
  }
  properties: Record<string, unknown> | null
}

export interface GeoFeatureCollection {
  type: 'FeatureCollection'
  features: GeoFeature[]
}

/** 投影空间（弧度单位）包围盒 */
export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * 投影帧：目标盒内的 svg 像素坐标映射。
 *
 * 数据帧（投影空间，四周留 paddingRatio 比例留白）等比缩放进目标盒并居中——
 * 即 preserveAspectRatio="xMidYMid meet" 的手动等价（保形不拉伸）。
 */
export interface MapProjection {
  /** svg 输出宽（px）：等于目标宽（数据帧等比放大到目标盒） */
  svgWidth: number
  /** svg 输出高（px）：显式目标高时为等比适配后的实际占高；缺省按数据宽高比推导 */
  svgHeight: number
  /**
   * 经纬度（度）→ svg px 坐标（已含缩放与居中，按帧精度舍入）。
   * 原始投影返回 null / 非有限结果时返回 null（消费端整环放弃）。
   */
  project(lon: number, lat: number): { x: number; y: number } | null
  /**
   * 与坐标同精度的格式化（px 空间固定 2 位小数，0.01px 远低于视觉阈值且字符串紧凑；
   * path 拼装必须用它，不得另用异精度格式化——失配会让坐标与可视域失准）
   */
  format(n: number): string
}

/** Web 墨卡托纬度边界（±85.0511°） */
export const MAX_MERCATOR_LAT = 85.05112878

/**
 * 投影帧留白比例（主图与 inset 小窗共用的单一来源常量）：留白 = 数据外延 × 该比例（相对值，与投影数据单位无关）。
 * 数据占可视域 1/(1+2×ratio)，0.04 → 数据约 92.6%、四周各留数据外延 4%，区域描边与 hover 加粗不出窗缘。
 * 禁止改回绝对单位——投影空间是墨卡托弧度，绝对留白在世界地图（6.28 rad）与小省图（0.0003 rad）下行为天差地别。
 */
export const VIEWBOX_PAD_RATIO = 0.04

const DEG2RAD = Math.PI / 180

/** 经度（度）→ 墨卡托 x（弧度线性） */
export function mercatorX(lonDeg: number): number {
  return lonDeg * DEG2RAD
}

/** 纬度（度）→ 墨卡托 y（等量纬度，非线性）；超界夹到 ±MAX_MERCATOR_LAT 防发散 */
export function mercatorY(latDeg: number): number {
  const lat = Math.min(MAX_MERCATOR_LAT, Math.max(-MAX_MERCATOR_LAT, latDeg))
  const rad = lat * DEG2RAD
  return Math.log(Math.tan(Math.PI / 4 + rad / 2))
}

/**
 * 原始投影型：经纬度（十进制度）→ 投影空间坐标（弧度 / 投影自有单位）。
 * 返回 null 表示该点不可投影（不可判定坐标的非法点）——消费端按「整环放弃」容错
 * （形状完整性优先，与非法坐标点同则）。
 *
 * 自定义 raw 的责任边界（组件层不做二次兜底）：
 * - 纬度钳制 / 越界处理由 raw 自行负责：内置墨卡托夹取 ±85.05° 防发散；等矩形等线性
 *   投影按各自定义计算（组件不代为钳制，超出 ±90° 属宿主数据问题）；
 * - 返回非有限值（NaN / Infinity）按 null 同则处理（消费端「整环放弃」）。
 */
export type MapRawProjection = (lonDeg: number, latDeg: number) => { x: number; y: number } | null

/**
 * 内置 Web 墨卡托原始投影（纬度夹取 ±MAX_MERCATOR_LAT 防极点发散）。
 * 有限输入恒可投影（不返回 null），缺省参数下组件行为与历史版本逐字节一致（零漂移）。
 */
export const mercatorRaw: MapRawProjection = (lonDeg, latDeg) => ({
  x: mercatorX(lonDeg),
  y: mercatorY(latDeg),
})

/**
 * 模块级具名投影注册表（import 期注册即确定 → SSR 快照与客户端渲染共用同一份）。
 * 内置 `mercator` 随本模块加载注册；`@oas-ui/ui/data/map/projections` 子路径 import 即注册
 * `equirectangular` / `natural-earth`；宿主可用 registerMapProjection 注册自定义投影。
 */
const projectionRegistry = new Map<string, MapRawProjection>()

/**
 * 注册具名投影（同名覆盖，与 i18n registerLocale 同口径）。
 * 非字符串名 / 空白名 / 非函数 raw 静默忽略（纯函数模块不告警不抛错；
 * 渲染侧的「未注册回落」告警由组件层负责）。
 *
 * ⚠️ 不推荐覆盖内置 `mercator`：组件属性缺省路径（`projection` 属性未设置时默认走
 * 注册表 `'mercator'`）与 createProjection 显式缺省参数（`raw` 缺省直用内置
 * `mercatorRaw` 常量）会因此语义分叉——属性路径用覆盖后的 raw、显式缺省路径仍是
 * 原生墨卡托，同一组件两种入口行为不一致。确需换算法定制时注册**新名字**并显式设置
 * `projection` 属性；覆盖后要恢复原生墨卡托，可用 projections 子路径 re-export 的
 * `mercatorRaw` 重新 `registerMapProjection('mercator', mercatorRaw)`。
 */
export function registerMapProjection(name: string, raw: MapRawProjection): void {
  if (typeof name !== 'string') return
  const key = name.trim()
  if (key === '' || typeof raw !== 'function') return
  projectionRegistry.set(key, raw)
}

/** 解析具名投影；未注册 / 非字符串名返回 null（组件层据此回落墨卡托并 devWarn 一次） */
export function resolveMapProjection(name: string): MapRawProjection | null {
  if (typeof name !== 'string') return null
  return projectionRegistry.get(name.trim()) ?? null
}

registerMapProjection('mercator', mercatorRaw)

/** 坐标点合法（二元数值组且有限） */
function isValidPosition(p: unknown): p is [number, number] {
  return (
    Array.isArray(p) &&
    p.length >= 2 &&
    typeof p[0] === 'number' &&
    typeof p[1] === 'number' &&
    Number.isFinite(p[0]) &&
    Number.isFinite(p[1])
  )
}

/** geometry 是否合法面要素几何 */
function isValidGeometry(g: unknown): g is GeoFeature['geometry'] {
  if (!g || typeof g !== 'object') return false
  const rec = g as Record<string, unknown>
  return rec.type === 'Polygon' || rec.type === 'MultiPolygon'
}

/**
 * 归一化 GeoJSON：只收 `type: 'FeatureCollection'` 且 features 为数组的输入；
 * 逐 feature 过滤（无 geometry / geometry 非 Polygon|MultiPolygon 的剔除）。
 * 有效 feature 为 0 时返回 null（组件据此走空态占位）。
 */
export function normalizeGeoJson(raw: unknown): GeoFeatureCollection | null {
  if (!raw || typeof raw !== 'object') return null
  const rec = raw as Record<string, unknown>
  if (rec.type !== 'FeatureCollection' || !Array.isArray(rec.features)) return null
  const features: GeoFeature[] = []
  for (const item of rec.features) {
    if (!item || typeof item !== 'object') continue
    const f = item as Record<string, unknown>
    if (f.type !== 'Feature' || !isValidGeometry(f.geometry)) continue
    features.push({
      type: 'Feature',
      geometry: f.geometry as GeoFeature['geometry'],
      properties:
        f.properties && typeof f.properties === 'object' && !Array.isArray(f.properties)
          ? (f.properties as Record<string, unknown>)
          : null,
    })
  }
  if (features.length === 0) return null
  return { type: 'FeatureCollection', features }
}

/** geometry 的全部环（Polygon: [outer, ...holes]；MultiPolygon: 各面环拼接） */
function ringsOf(geometry: GeoFeature['geometry']): unknown[] {
  const coords = geometry.coordinates
  if (!Array.isArray(coords)) return []
  if (geometry.type === 'Polygon') return coords
  const out: unknown[] = []
  for (const polygon of coords) {
    if (Array.isArray(polygon)) out.push(...polygon)
  }
  return out
}

/** 投影空间包围盒（按给定原始投影计算；无有效点返回 null） */
export function projectedBounds(fc: GeoFeatureCollection, raw: MapRawProjection = mercatorRaw): Bounds | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const feature of fc.features) {
    for (const ring of ringsOf(feature.geometry)) {
      if (!Array.isArray(ring)) continue
      for (const p of ring) {
        if (!isValidPosition(p)) continue
        const pt = raw(p[0], p[1])
        if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue
        const x = pt.x
        const y = pt.y
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null
  return { minX, minY, maxX, maxY }
}

/**
 * 投影帧工厂：数据帧（弧度空间，四周留 paddingRatio 比例留白）等比缩放到目标盒并居中。
 *
 * 留白是**相对数据外延的比例**：pad = max(w, h) × paddingRatio（w/h 为数据包围盒宽高），
 * 与数据单位无关——墨卡托弧度空间里中国跨 ~1.08 rad、世界跨 ~6.28 rad、小省图跨
 * ~0.0003 rad，同一 ratio 下地图都占可视域 1/(1+2×ratio)。绝不把数据单位当屏幕像素
 * （曾因按绝对 2 rad 传入、留白是地图本体 7 倍导致整幅地图缩成 svg 的 ~15%——
 * 回归由「数据占可视域 ≥80%」断言防复发）。paddingRatio 缺省 VIEWBOX_PAD_RATIO（0.04），非法值回退 0。
 *
 * 目标盒：`targetWidth` 必传（容器实际宽度 px；不可用时组件层回退默认值）；
 * `targetHeight` 传 null（缺省）时 svg 高按数据宽高比推导（height:auto 等比体验），
 * 传正数时按 min 缩放适配盒并居中（宿主固定高度的容器）。`raw` 为原始投影
 * （缺省内置墨卡托，历史行为零漂移；`projection` 属性经注册表解析后传入）。
 * 同一输入输出逐字节一致（toFixed 固定位数，无任何环境相关量）。
 */
export function createProjection(
  fc: GeoFeatureCollection,
  targetWidth: number,
  targetHeight: number | null = null,
  paddingRatio = VIEWBOX_PAD_RATIO,
  raw: MapRawProjection = mercatorRaw,
): MapProjection | null {
  const bounds = projectedBounds(fc, raw)
  if (!bounds) return null
  const w = Math.max(bounds.maxX - bounds.minX, 0)
  const h = Math.max(bounds.maxY - bounds.minY, 0)
  const pad = Number.isFinite(paddingRatio) && paddingRatio > 0 ? Math.max(w, h) * paddingRatio : 0
  const frameW = w + pad * 2
  const frameH = h + pad * 2
  // 退化几何兜底（全部点重合 → 帧宽高为 0）：无法建立有效投影帧（scale 会是 Infinity，
  // 输出 height="NaN" 非法属性），返回 null 由组件层回落空态
  if (!(frameW > 0) || !(frameH > 0)) return null
  // 目标宽非法回退默认渲染宽（SSR 无布局 / 宿主 display:none 时组件层传 0 的兜底口径）
  const tw = Number.isFinite(targetWidth) && targetWidth > 0 ? targetWidth : 520
  // 等比缩放：显式目标高时取 min 缩放适配盒；缺省按宽度铺满、高按数据宽高比推导
  const scale =
    Number.isFinite(targetHeight) && targetHeight! > 0 ? Math.min(tw / frameW, targetHeight! / frameH) : tw / frameW
  const svgWidth = Math.round(tw)
  const svgHeight = Math.round(frameH * scale)
  // 居中偏移（显式盒约束下留边；宽度铺满模式 ox = 0）
  const ox = (svgWidth - frameW * scale) / 2
  const oy = (svgHeight - frameH * scale) / 2
  // px 空间固定 2 位小数（0.01px 远低于视觉阈值）
  const fmt = (n: number): string => (Number.isFinite(n) ? n : 0).toFixed(2)
  return {
    svgWidth,
    svgHeight,
    project(lon: number, lat: number) {
      const pt = raw(lon, lat)
      // 原始投影不可投影的点（null / 非有限结果）：消费端（ringToPath）整环放弃
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null
      // 数据帧坐标（y 翻转：投影 y 向上 → SVG y 向下）等比缩放 + 居中 → svg px
      return {
        x: Number(fmt((pt.x - bounds.minX + pad) * scale + ox)),
        y: Number(fmt((bounds.maxY - pt.y + pad) * scale + oy)),
      }
    },
    format: fmt,
  }
}

/**
 * 单环 → SVG 子路径（`M x y L ... Z`）。环内任一点非法（非数组 / 非有限坐标）→ 整环放弃
 * 返回 null（形状完整性优先：跳点继续会把环撕开成错误形状，比区域缺块更误导；
 * 与主流 geo 渲染库「非法投影结果整环跳过」同口径）；有效独立点 < 3 无法成面同样 null；
 * 相邻重复点与环尾闭合点（与首点同坐标）去重。
 */
export function ringToPath(ring: unknown, proj: Pick<MapProjection, 'project' | 'format'>): string | null {
  if (!Array.isArray(ring)) return null
  // 环完整性预检：任一非法点 → 整环放弃
  for (const p of ring) {
    if (!isValidPosition(p)) return null
  }
  let d = ''
  let prev: string | null = null
  let first: string | null = null
  let count = 0
  for (const p of ring) {
    const pt = proj.project(p[0], p[1])
    // 原始投影不可投影的点（null）：与非法坐标点同则——整环放弃（形状完整性优先）
    if (!pt) return null
    // 字符串化必须用投影帧自带的 format——异精度二次格式化会让坐标失准
    const xStr = proj.format(pt.x)
    const yStr = proj.format(pt.y)
    // 重复点去重（同串比较）：相邻重复跳过；环尾闭合点（回到首点）跳过，由 Z 闭合
    const key = `${xStr} ${yStr}`
    if (count === 0) {
      first = key
    } else if (key === prev || key === first) {
      continue
    }
    prev = key
    d += count === 0 ? `M ${xStr} ${yStr}` : ` L ${xStr} ${yStr}`
    count++
  }
  // 独立点 >= 3 才能成面（闭合环的尾点已并入首点计数语义）
  return count >= 3 ? `${d} Z` : null
}

/**
 * feature → path `d`（全部环保留为子路径，洞与嵌套层级不拍平；
 * 组件层 fill-rule="evenodd" 消费）。无有效环返回 ''（调用方跳过该 feature）。
 */
export function featureToPath(feature: GeoFeature, proj: Pick<MapProjection, 'project' | 'format'>): string {
  let d = ''
  for (const ring of ringsOf(feature.geometry)) {
    const sub = ringToPath(ring, proj)
    if (sub) d += d === '' ? sub : ` ${sub}`
  }
  return d
}

/** path d 的环数（M 指令数）——测试断言洞未拍平用 */
export function countRings(d: string): number {
  return (d.match(/M /g) ?? []).length
}

/**
 * 区域键提取：properties[key] 仅收 string / number / boolean 标量（String() 化）；
 * 缺失 / null / 对象数组 → null（组件按无数据处理）。
 */
export function regionKeyOf(feature: GeoFeature, key: string): string | null {
  const props = feature.properties
  if (!props) return null
  const v = props[key]
  if (typeof v === 'string') return v.trim() === '' ? null : v
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (typeof v === 'boolean') return String(v)
  return null
}
