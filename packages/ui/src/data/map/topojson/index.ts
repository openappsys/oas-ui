/**
 * map TopoJSON 输入（独立子路径入口，不进全量入口——批次边界即 tree-shaking 边界）。
 *
 * `topoToGeo(topology, objectName?)` 把 TopoJSON Topology 解码为 GeoJSON FeatureCollection，
 * 产物可直接注入 `<oas-map>` 的 `geojson` property（含 normalizeGeoJson 归一口径）。
 * 纯函数零组件依赖：arcs delta 解码 + 量化 transform 反解、负索引弧段反向拼接、
 * Polygon / MultiPolygon 几何与 `properties` 透传（world-atlas countries-110m 实测全通过）。
 *
 * 容错（与组件层「不抛错」同口径）：
 * - 非面要素几何（Point / LineString 等）跳过并 devWarn 一次；
 * - 非法 / 退化环（索引越界、坍缩环、3 点 2 独立点的零面积环）跳过该环、要素保留
 *   （无有效环的要素整体跳过），devWarn 一次；
 * - **嵌套 GeometryCollection 不支持**（只支持一层 GeometryCollection / 顶层面对象）：
 *   返回 null + devWarn（嵌套集合展开语义不明，fail-closed 与 transform 畸形拒绝同口径）；
 * - 非法输入（非对象 / 非 Topology / transform 畸形 / 坐标含非有限值等）按非法点跳过或
 *   返回 null + devWarn 一次（每次调用至多一条）；
 * - 有效 feature 为 0 时返回 null（组件据此走空态占位）。
 */
import { devWarn } from '../../../shared/dev-warn.js'
import type { GeoFeature, GeoFeatureCollection } from '../map-geometry.js'

/** 量化拓扑的 transform（delta 累加值 × scale + translate → 真实坐标） */
interface TopoTransform {
  scale: [number, number]
  translate: [number, number]
}

type Pt = [number, number]

/** transform 形状校验（scale / translate 各为二元有限数值组），畸形返回 null */
function validTransform(value: unknown): TopoTransform | null {
  if (!value || typeof value !== 'object') return null
  const rec = value as Record<string, unknown>
  const pair = (v: unknown): v is [number, number] =>
    Array.isArray(v) &&
    v.length === 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1])
  if (!pair(rec.scale) || !pair(rec.translate)) return null
  return { scale: [rec.scale[0], rec.scale[1]], translate: [rec.translate[0], rec.translate[1]] }
}

/**
 * 解码全部弧段：量化拓扑（有 transform）按 delta 累加 + 反解；非量化拓扑坐标对直用。
 * 单点非法（非数组 / 非数值 / 非有限——NaN / Infinity 按非法输入处理）时跳过该点
 * （不中断弧段），弧段整体缺失按空弧段处理（拼接端再兜底）。
 */
function decodeArcs(arcs: unknown, transform: TopoTransform | null): Pt[][] {
  const out: Pt[][] = []
  if (!Array.isArray(arcs)) return out
  const sx = transform ? transform.scale[0] : 1
  const sy = transform ? transform.scale[1] : 1
  const tx = transform ? transform.translate[0] : 0
  const ty = transform ? transform.translate[1] : 0
  for (const arc of arcs) {
    const pts: Pt[] = []
    if (Array.isArray(arc)) {
      let x = 0
      let y = 0
      for (const p of arc) {
        // 非有限坐标（NaN / Infinity）按非法输入跳过。量化拓扑下坏点跳过会让 delta
        // 累加器少算该步——后续点相对严格 TopoJSON 语义错位；若改为坏点仍参与累加，
        // NaN 会传染整个弧段全部报废，两害取其轻。真实数据源（world-atlas 等）无坏点，
        // 此错位仅低概率手工构造对象可触发。
        if (
          !Array.isArray(p) ||
          typeof p[0] !== 'number' ||
          typeof p[1] !== 'number' ||
          !Number.isFinite(p[0]) ||
          !Number.isFinite(p[1])
        )
          continue
        if (transform) {
          x += p[0]
          y += p[1]
          pts.push([x * sx + tx, y * sy + ty])
        } else {
          pts.push([p[0], p[1]])
        }
      }
    }
    out.push(pts)
  }
  return out
}

/**
 * 弧段索引列表 → 闭合环坐标。负索引 n 取弧 ~n 并反向（TopoJSON 拼接口径）；
 * 后续弧段跳过首点（= 上一弧段末点的拓扑接点）；相邻重复点去重后显式闭合（首尾同点）。
 * 独立点 < 3（无法成面）或任一索引非法返回 null（消费端跳过该要素）。
 * 独立点计数与渲染层 map-geometry ringToPath 同口径：环尾闭合点（回到首点，如 [A,B,A]
 * 的尾点）不算独立点——3 点 2 独立点是零面积退化环，判退化丢弃。
 */
function ringFromArcs(indices: unknown, arcs: Pt[][]): Pt[] | null {
  if (!Array.isArray(indices)) return null
  const ring: Pt[] = []
  for (const idx of indices) {
    if (typeof idx !== 'number' || !Number.isInteger(idx)) return null
    const arc = arcs[idx >= 0 ? idx : ~idx]
    if (!arc || arc.length === 0) return null
    const pts = idx >= 0 ? arc : [...arc].reverse()
    for (let i = ring.length === 0 ? 0 : 1; i < pts.length; i++) ring.push(pts[i]!)
  }
  const cleaned: Pt[] = []
  for (const p of ring) {
    const last = cleaned[cleaned.length - 1]
    if (!last || last[0] !== p[0] || last[1] !== p[1]) cleaned.push(p)
  }
  if (cleaned.length < 3) return null
  const first = cleaned[0]!
  const last = cleaned[cleaned.length - 1]!
  const closed = first[0] === last[0] && first[1] === last[1]
  // 独立点数：已闭合环的尾点并入首点语义（ringToPath 同则），未闭合环全点计数
  const distinct = closed ? cleaned.length - 1 : cleaned.length
  if (distinct < 3) return null
  if (!closed) cleaned.push([first[0], first[1]])
  return cleaned
}

/** Polygon 的环组（非法环跳过、有效环保留——与渲染层 map-geometry 环容错同口径；无有效环 → null） */
function polygonRings(value: unknown, arcs: Pt[][]): Pt[][] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const rings: Pt[][] = []
  for (const indices of value) {
    const ring = ringFromArcs(indices, arcs)
    if (ring) rings.push(ring)
  }
  return rings.length > 0 ? rings : null
}

/** 归一 GeoFeature（properties 仅收普通对象，缺失 / 非对象 → null，与组件归一口径一致） */
function featureOf(type: 'Polygon' | 'MultiPolygon', coordinates: unknown, properties: unknown): GeoFeature {
  return {
    type: 'Feature',
    geometry: { type, coordinates },
    properties:
      properties && typeof properties === 'object' && !Array.isArray(properties)
        ? (properties as Record<string, unknown>)
        : null,
  }
}

/**
 * TopoJSON Topology → GeoJSON FeatureCollection。
 * @param objectName 目标对象名（Topology.objects 的键）；缺省取第一个 GeometryCollection，
 *   无 GeometryCollection 时取第一个对象。显式名不存在返回 null。
 */
export function topoToGeo(topology: unknown, objectName?: string): GeoFeatureCollection | null {
  const warnOnce = (() => {
    let warned = false
    return (message: string): void => {
      if (warned) return
      warned = true
      devWarn(message)
    }
  })()
  const invalid = (reason: string): null => {
    warnOnce(`[oas-map] topoToGeo：非法 TopoJSON 输入（${reason}），已返回 null`)
    return null
  }
  if (!topology || typeof topology !== 'object') return invalid('非对象输入')
  const t = topology as Record<string, unknown>
  if (t.type !== 'Topology') return invalid('type 非 Topology')
  if (!Array.isArray(t.arcs)) return invalid('arcs 缺失')
  const objects = t.objects
  if (!objects || typeof objects !== 'object') return invalid('objects 缺失')
  // transform 存在但畸形 → 拒绝（量化 delta 当绝对坐标会得错形，宁可空态不渲染错图）
  let transform: TopoTransform | null = null
  if (t.transform !== undefined && t.transform !== null) {
    transform = validTransform(t.transform)
    if (!transform) return invalid('transform 畸形')
  }
  const objRec = objects as Record<string, unknown>
  let collection: unknown
  if (typeof objectName === 'string' && objectName.trim() !== '') {
    // 查表用 trim 后值（与组件属性读侧的 trim 口径一致：带空白的名字也能命中）
    collection = objRec[objectName.trim()]
  } else {
    const entries = Object.values(objRec)
    collection = entries.find((o) => (o as Record<string, unknown> | null)?.type === 'GeometryCollection') ?? entries[0]
  }
  if (!collection || typeof collection !== 'object')
    return invalid(objectName ? `对象 ${objectName} 不存在` : 'objects 为空')
  const colRec = collection as Record<string, unknown>
  const geoms =
    colRec.type === 'GeometryCollection'
      ? colRec.geometries
      : colRec.type === 'Polygon' || colRec.type === 'MultiPolygon'
        ? [collection]
        : null
  if (!Array.isArray(geoms)) return invalid('目标对象既非 GeometryCollection 也非面要素')
  const arcs = decodeArcs(t.arcs, transform)
  const features: GeoFeature[] = []
  for (const g of geoms) {
    if (!g || typeof g !== 'object') continue
    const rec = g as Record<string, unknown>
    if (rec.type === 'GeometryCollection') {
      // 嵌套 GeometryCollection 不支持（fail-closed：嵌套集合的展开语义不明，宁可不渲染
      // 错图，与 transform 畸形拒绝同口径）——返回 null 走组件空态
      return invalid('不支持嵌套 GeometryCollection（只支持一层 GeometryCollection / 顶层面对象）')
    } else if (rec.type === 'Polygon') {
      const rings = polygonRings(rec.arcs, arcs)
      if (rings) features.push(featureOf('Polygon', rings, rec.properties))
      else
        warnOnce(
          '[oas-map] topoToGeo：拓扑含非法 / 退化环（索引越界 / 坍缩环），已跳过相应环（无有效环的要素整体跳过）',
        )
    } else if (rec.type === 'MultiPolygon') {
      if (!Array.isArray(rec.arcs)) {
        warnOnce(
          '[oas-map] topoToGeo：拓扑含非法 / 退化环（索引越界 / 坍缩环），已跳过相应环（无有效环的要素整体跳过）',
        )
        continue
      }
      const polygons: Pt[][][] = []
      for (const poly of rec.arcs) {
        const rings = polygonRings(poly, arcs)
        if (rings) polygons.push(rings)
      }
      if (polygons.length > 0) features.push(featureOf('MultiPolygon', polygons, rec.properties))
      else
        warnOnce(
          '[oas-map] topoToGeo：拓扑含非法 / 退化环（索引越界 / 坍缩环），已跳过相应环（无有效环的要素整体跳过）',
        )
    } else {
      // Point / LineString / MultiLineString / GeometryCollection 等非面要素：组件只收 Polygon / MultiPolygon
      warnOnce(
        '[oas-map] topoToGeo：拓扑含非面要素几何（Point / LineString 等），已跳过（组件只收 Polygon / MultiPolygon）',
      )
    }
  }
  if (features.length === 0) return invalid('无有效面要素')
  return { type: 'FeatureCollection', features }
}
