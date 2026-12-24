import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { topoToGeo } from './index.js'
import { createProjection, type GeoFeature } from '../map-geometry.js'
import { normalizeGeoJson } from '../map-geometry.js'

/** 组装量化拓扑（delta 编码 + transform）的最小 fixture */
function topo(transform: unknown, arcs: unknown, geometries: unknown) {
  return {
    type: 'Topology',
    transform,
    arcs,
    objects: {
      main: { type: 'GeometryCollection', geometries },
    },
    bbox: [0, 0, 10, 10],
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('topoToGeo（TopoJSON → GeoJSON FeatureCollection）', () => {
  it('量化拓扑：delta 解码 + transform 反解 → 闭合 Polygon 环 + properties 透传', () => {
    // transform: scale [1,1] translate [0,0] → 解码坐标 = delta 累加
    // arc0 首点绝对值 [10,10]，后续为 delta：→ (10,10)(20,10)(20,20)(10,20) 闭环
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [10, 10],
          [10, 0],
          [0, 10],
          [-10, 0],
        ],
      ],
      [{ type: 'Polygon', arcs: [[0]], properties: { name: '甲区' } }],
    )
    const fc = topoToGeo(topoJson)
    // 与字符串精确相等即隐含非 null（弱断言审计口径：不用 not.toBeNull）
    expect(fc?.type).toBe('FeatureCollection')
    expect(fc!.features).toHaveLength(1)
    const f = fc!.features[0]!
    expect(f.type).toBe('Feature')
    expect(f.properties).toEqual({ name: '甲区' })
    expect(f.geometry.type).toBe('Polygon')
    // 拓扑环拼接后显式闭合（GeoJSON 面环口径：首尾同点）
    expect(f.geometry.coordinates).toEqual([
      [
        [10, 10],
        [20, 10],
        [20, 20],
        [10, 20],
        [10, 10],
      ],
    ])
    // 产物可直接喂组件的归一化通道（geojson property 契约）：精确到 feature 数
    expect(normalizeGeoJson(fc)?.features).toHaveLength(1)
  })

  it('量化反解：scale/translate 真实生效（坐标 = delta×scale + translate）', () => {
    const topoJson = topo(
      { scale: [0.5, 0.25], translate: [100, 200] },
      [
        [
          [4, 8],
          [4, 0],
          [0, 4],
          [-4, 0],
        ],
      ],
      [{ type: 'Polygon', arcs: [[0]], properties: null }],
    )
    const fc = topoToGeo(topoJson)!
    // (4,8) → (102,202)；(8,8) → (104,202)；(8,10) → (104,203)；(4,10) → (102,203)
    expect(fc!.features[0]!.geometry.coordinates).toEqual([
      [
        [102, 202],
        [104, 202],
        [104, 203],
        [102, 203],
        [102, 202],
      ],
    ])
  })

  it('多弧段环拼接：接点去重 + 负索引反向 + 显式闭合', () => {
    // arc0: (0,0) → (10,0)；arc1: 存储为 (10,10) → delta (0,-10) 终点 (10,0)
    // 环 [0, ~1]：arc0 正向 + arc1 反向 = (10,0) → (10,10)
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [10, 0],
        ],
        [
          [10, 10],
          [0, -10],
        ],
      ],
      [{ type: 'Polygon', arcs: [[0, -2]], properties: { name: '拼环' } }],
    )
    const fc = topoToGeo(topoJson)!
    expect(fc!.features[0]!.geometry.coordinates).toEqual([
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 0],
      ],
    ])
  })

  it('MultiPolygon 与多要素 + properties 透传', () => {
    // 面一：单个 arc 三角环；面二：单 arc 三角环（位移过的另一 arc）
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
        [
          [100, 100],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      [
        { type: 'MultiPolygon', arcs: [[[0]], [[1]]], properties: { name: '多面区', code: 42 } },
        { type: 'Polygon', arcs: [[0]], properties: { name: '单面区' } },
      ],
    )
    const fc = topoToGeo(topoJson)!
    expect(fc!.features).toHaveLength(2)
    const [multi, single] = fc!.features
    expect(multi!.geometry.type).toBe('MultiPolygon')
    expect((multi!.geometry.coordinates as unknown[][][]).length).toBe(2)
    // 面一精确坐标断言（arc0 delta 解码 + 显式闭合）：防 delta 累加 / 闭合逻辑回漂
    expect(multi!.geometry.coordinates).toEqual([
      [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 0],
        ],
      ],
      [
        [
          [100, 100],
          [110, 100],
          [110, 110],
          [100, 100],
        ],
      ],
    ])
    expect(multi!.properties).toEqual({ name: '多面区', code: 42 })
    expect(single!.properties).toEqual({ name: '单面区' })
  })

  it('含洞 Polygon（外环 + 洞环）全部保留', () => {
    // 外环 arc0（逆时针正方形），洞环 arc1（内部小正方形）
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [20, 0],
          [0, 20],
          [-20, 0],
        ],
        [
          [5, 5],
          [5, 0],
          [0, 5],
          [-10, -10],
        ],
      ],
      [{ type: 'Polygon', arcs: [[0], [1]], properties: { name: '带洞区' } }],
    )
    const fc = topoToGeo(topoJson)!
    const coords = fc!.features[0]!.geometry.coordinates as number[][][]
    expect(coords).toHaveLength(2)
    expect(coords[0]).toHaveLength(5)
    expect(coords[1]).toHaveLength(5)
  })

  it('Point / LineString 等非面要素跳过并 devWarn 一次（不抛错）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      [
        { type: 'Point', arcs: [[5, 5]], properties: { name: '点' } },
        { type: 'LineString', arcs: [[0]], properties: { name: '线' } },
        { type: 'Polygon', arcs: [[0]], properties: { name: '面' } },
      ],
    )
    const fc = topoToGeo(topoJson)!
    expect(fc!.features).toHaveLength(1)
    expect(fc!.features[0]!.properties).toEqual({ name: '面' })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('topoToGeo')
  })

  it('非法输入返回 null + devWarn（非对象 / 非 Topology / 缺 arcs / 缺 objects）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(topoToGeo(null)).toBeNull()
    expect(topoToGeo('x')).toBeNull()
    expect(topoToGeo({ type: 'FeatureCollection', features: [] })).toBeNull()
    expect(topoToGeo({ type: 'Topology' })).toBeNull()
    expect(topoToGeo({ type: 'Topology', arcs: [] })).toBeNull()
    expect(topoToGeo({ type: 'Topology', arcs: [], objects: {} })).toBeNull()
    // transform 存在但畸形 → 非法输入（量化 delta 当绝对坐标会得错形）
    expect(
      topoToGeo({
        type: 'Topology',
        arcs: [],
        transform: { scale: [1] },
        objects: { a: { type: 'GeometryCollection', geometries: [] } },
      }),
    ).toBeNull()
    expect(warn.mock.calls.length).toBeGreaterThanOrEqual(6)
    for (const call of warn.mock.calls) expect(String(call[0])).toContain('topoToGeo')
  })

  it('退化环只丢环不丢要素（与渲染层 map-geometry 环容错同口径）', () => {
    // 现实依据：Natural Earth 110m 拓扑存在坍缩为单点的退化环（如朝鲜的小岛面）——
    // 整要素跳过会丢掉可见的国家主体，丢环保留要素与 map-geometry ringToPath 同则
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ], // 正常三角环
        [
          [100, 100],
          [0, 0],
        ], // delta 后坍缩为重复点 → 退化环
        [
          [200, 200],
          [0, 0],
        ], // 全部环退化的面
      ],
      [{ type: 'MultiPolygon', arcs: [[[0], [1]], [[2]]], properties: { name: '带退化环' } }],
    )
    const fc = topoToGeo(topoJson)!
    expect(fc!.features).toHaveLength(1)
    const coords = fc!.features[0]!.geometry.coordinates as number[][][][]
    expect(coords, '退化环所在的面被丢弃（该面无有效环）').toHaveLength(1)
    expect(coords[0], '有效环保留、退化环被丢').toHaveLength(1)
  })

  it('弧段索引越界 / 非整数 → 环（无有效环则要素）跳过 + devWarn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      [
        { type: 'Polygon', arcs: [[99]], properties: { name: '坏索引' } },
        { type: 'Polygon', arcs: [[0.5]], properties: { name: '非整数' } },
        { type: 'Polygon', arcs: [[0]], properties: { name: '好要素' } },
      ],
    )
    const fc = topoToGeo(topoJson)!
    expect(fc!.features).toHaveLength(1)
    expect(fc!.features[0]!.properties).toEqual({ name: '好要素' })
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('全部几何被跳过 → 返回 null（组件据此走空态）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [[[0, 0]]],
      [{ type: 'Point', arcs: [[1, 1]], properties: null }],
    )
    expect(topoToGeo(topoJson)).toBeNull()
    expect(warn).toHaveBeenCalled()
  })

  it('objectName 显式指定目标对象；缺省取首个 GeometryCollection', () => {
    const make = () => ({
      type: 'Topology',
      transform: { scale: [1, 1], translate: [0, 0] },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      objects: {
        land: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', arcs: [[0]], properties: { name: 'land' } }],
        },
        countries: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', arcs: [[0]], properties: { name: 'countries' } }],
        },
      },
    })
    expect(topoToGeo(make())!.features[0]!.properties).toEqual({ name: 'land' })
    expect(topoToGeo(make(), 'countries')!.features[0]!.properties).toEqual({ name: 'countries' })
    expect(topoToGeo(make(), 'missing')).toBeNull()
  })

  it('对象级单几何（非 GeometryCollection 的 Polygon）也接受', () => {
    const topoJson = {
      type: 'Topology',
      transform: { scale: [1, 1], translate: [0, 0] },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      objects: { single: { type: 'Polygon', arcs: [[0]], properties: { name: '单体' } } },
    }
    const fc = topoToGeo(topoJson)!
    expect(fc!.features).toHaveLength(1)
    expect(fc!.features[0]!.properties).toEqual({ name: '单体' })
  })

  it('无 transform 的非量化拓扑：坐标对直用（不 delta 累加）', () => {
    const topoJson = {
      type: 'Topology',
      arcs: [
        [
          [10, 10],
          [20, 10],
          [20, 20],
          [10, 20],
        ],
      ],
      objects: {
        main: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]], properties: null }] },
      },
    }
    const fc = topoToGeo(topoJson)!
    expect(fc!.features[0]!.geometry.coordinates).toEqual([
      [
        [10, 10],
        [20, 10],
        [20, 20],
        [10, 20],
        [10, 10],
      ],
    ])
  })
  it('3 点 2 独立点的零面积环（[A,B,A]）判退化丢弃（与 map-geometry ringToPath 口径一致）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        // delta: (0,0) → (10,0) → (0,0)：绝对点 [A,B,A]——3 点 2 独立点的零面积环
        [
          [0, 0],
          [10, 0],
          [-10, 0],
        ],
        // 正常三角环（对照：同要素内退化环丢弃、有效环保留）
        [
          [100, 100],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      [{ type: 'Polygon', arcs: [[0], [1]], properties: { name: '带零面积环' } }],
    )
    const fc = topoToGeo(topoJson)!
    expect(fc!.features).toHaveLength(1)
    const coords = fc!.features[0]!.geometry.coordinates as number[][][]
    expect(coords, '零面积环丢弃、有效环保留').toHaveLength(1)
    expect(coords[0]).toEqual([
      [100, 100],
      [110, 100],
      [110, 110],
      [100, 100],
    ])
    // 环级丢弃静默（要素保留）：只有无有效环的要素整体跳过才 devWarn（既有口径一致）
    expect(warn).not.toHaveBeenCalled()
  })

  it('弧段内非有限坐标（NaN）按非法输入跳过：量化 delta 不被污染、后续点继续累加', () => {
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [Number.NaN, 5], // 坏点：跳过且 delta 不累加（错位取舍见 decodeArcs 实现注释）
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      [{ type: 'Polygon', arcs: [[0]], properties: null }],
    )
    const fc = topoToGeo(topoJson)!
    // 坏点跳过后，后续 delta 从上一有效点累加：(0,0) → (10,0) → (10,10) → (0,0)
    expect(fc!.features[0]!.geometry.coordinates).toEqual([
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 0],
      ],
    ])
  })

  it('objectName 查表用 trim 后值（带空白名字可命中）', () => {
    const make = () => ({
      type: 'Topology',
      transform: { scale: [1, 1], translate: [0, 0] },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      objects: {
        countries: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', arcs: [[0]], properties: { name: 'countries' } }],
        },
      },
    })
    expect(topoToGeo(make(), '  countries  ')!.features[0]!.properties).toEqual({ name: 'countries' })
  })

  it('嵌套 GeometryCollection 不支持：返回 null + 准确告警（fail-closed）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const topoJson = topo(
      { scale: [1, 1], translate: [0, 0] },
      [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
      [
        {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', arcs: [[0]], properties: { name: '内层' } }],
        },
      ],
    )
    expect(topoToGeo(topoJson)).toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('嵌套 GeometryCollection')
  })
})

// —— demo fixture 护栏（真实 world-110m 数据口径，防数据管线回漂）——
// fixture 是 demo 页真实渲染的数据：跨 ±180° 的反子午线环会渲染成横贯全图的水平色带
// （主流 geo 库靠球面裁剪兜底，本组件坐标直出 px 无裁剪，必须由数据管线拆分保证）；
// 中国要素为完整区划口径（与 world-simplified 世界图 fixture 同口径）。

/** world-110m demo fixture（TopoJSON）：与文档站 demo 共用一份（跨包只读） */
const WORLD_110M_PATH = resolve(import.meta.dirname, '../../../../../docs/docs/public/demo/world-110m.json')

/** geometry 的全部环（Polygon: [outer]；MultiPolygon: 各面环拼接） */
function fixtureRings(feature: GeoFeature): number[][][] {
  const coords = feature.geometry.coordinates as number[][][] | number[][][][]
  return feature.geometry.type === 'Polygon' ? (coords as number[][][]) : (coords as number[][][][]).flat()
}

describe('topoToGeo：world-110m demo fixture 护栏（真实渲染数据口径）', () => {
  const fc = topoToGeo(JSON.parse(readFileSync(WORLD_110M_PATH, 'utf-8')))
  expect(fc?.type, 'fixture 应解码为 FeatureCollection（非法输入才是 null）').toBe('FeatureCollection')

  it('所有环无反子午线跳变（跨 ±180° 的环会渲染成横贯全图的水平色带）', () => {
    const offenders: string[] = []
    for (const feature of fc!.features) {
      const name = String(feature.properties?.name ?? '?')
      for (const ring of fixtureRings(feature)) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i]!
          const b = ring[(i + 1) % ring.length]! // 含环尾闭合边
          if (Math.abs(b[0]! - a[0]!) > 180) {
            // 唯一容许：南极洲底边（两端纬度 ≤ -60 的极区闭合弦，墨卡托下贴地图底缘无视觉副作用）
            if (a[1]! <= -60 && b[1]! <= -60) continue
            offenders.push(`${name} @pt${i}: [${a[0]},${a[1]}] -> [${b[0]},${b[1]}]`)
          }
        }
      }
    }
    expect(offenders, `存在反子午线跳变环（需在 fixture 管线拆分）：\n${offenders.join('\n')}`).toEqual([])
  })

  it('中国区划完整口径：无独立离岛要素，China 含全部并环', () => {
    const names = fc!.features.map((f) => f.properties?.name)
    expect(names, '无独立离岛要素（完整区划口径）').not.toContain('Taiwan')
    const china = fc!.features.find((f) => f.properties?.name === 'China')
    expect(china, 'China 要素必须存在').toBeDefined()
    // 岛内框 bbox（lon 120–122, lat 22–25.5）：China 必须含落在此框内的环（并环成功的直接证据）
    const islandRings = fixtureRings(china!).filter((ring) => {
      const lons = ring.map((p) => p[0]!)
      const lats = ring.map((p) => p[1]!)
      return (
        Math.min(...lons) >= 119.5 && Math.max(...lons) <= 122.6 && Math.min(...lats) >= 20 && Math.max(...lats) <= 25.6
      )
    })
    expect(islandRings.length, 'China 应含岛内环（bbox 落在岛内框内）').toBeGreaterThanOrEqual(1)
    // 低纬环带（完整区划口径：中国要素含本岛+海南+岛内环+低纬环）：整体位于 20°N 以南的环
    // ≥6（JD 源 10 环中 8 环全落 <20°N，其中 2 个 2 独立点零面积退化环被 topoToGeo 既有
    // 容错丢弃——与渲染层 ringToPath 同口径，world-simplified 版同样不可见），最南缘 ≈3.4°N
    const southSeaRings = fixtureRings(china!).filter((ring) => Math.max(...ring.map((p) => p[1]!)) < 20)
    expect(
      southSeaRings.length,
      'China 应含 ≥6 个整体位于 20°N 以南的低纬环（有效环，防并入回漂）',
    ).toBeGreaterThanOrEqual(6)
    const chinaMinLat = Math.min(
      ...fixtureRings(china!)
        .flat()
        .map((p) => p[1]!),
    )
    expect(chinaMinLat, `China 最南缘应 ≈3.4°N（最南环带，实测 ${chinaMinLat}）`).toBeGreaterThan(3.2)
    expect(chinaMinLat, 'China 最南缘不得越过 3.2°N（round 1 位 + 量化精度护栏）').toBeLessThan(3.6)
  })

  it('数据层完整性：China 拓扑面数 = 13（本岛+海南+岛内环+10 低纬环，解码容错前）', () => {
    // topoToGeo 会丢弃 2 独立点零面积退化环（组件既有容错），数据层完整性须在原始
    // Topology 上断言：China.arcs 面数 = 13，与 world-simplified 版中国口径一致
    const topo = JSON.parse(readFileSync(WORLD_110M_PATH, 'utf-8')) as {
      objects: { countries: { geometries: { properties?: { name?: string }; type: string; arcs: number[][][] }[] } }
    }
    const china = topo.objects.countries.geometries.find((g) => g.properties?.name === 'China')
    expect(china, 'China 要素必须存在').toBeDefined()
    expect(china!.type, 'China 应为 MultiPolygon').toBe('MultiPolygon')
    expect(china!.arcs.length, 'China 拓扑面数应 = 13（本岛+海南+岛内环+10 低纬环；管线幂等不双并）').toBe(13)
  })

  it('防护：全 feature 投影坐标必须在投影帧内（解码越界即渲染越界）', () => {
    // 目标宽 800 → svgWidth = 800（等比帧宽直出）；解码越界会让帧内坐标越界
    const proj = createProjection(fc!, 800)
    expect(proj?.svgWidth ?? 0).toBe(800)
    const W = proj!.svgWidth
    const H = proj!.svgHeight
    const offenders: string[] = []
    for (const feature of fc!.features) {
      for (const ring of fixtureRings(feature)) {
        for (const p of ring) {
          const pt = proj!.project(p[0]!, p[1]!)
          if (!pt) {
            offenders.push(`${feature.properties?.name}: 不可投影点 [${p[0]},${p[1]}]`)
            continue
          }
          if (pt.x < 0 || pt.x > W || pt.y < 0 || pt.y > H) {
            offenders.push(`${feature.properties?.name}: [${p[0]},${p[1]}] -> (${pt.x},${pt.y}) 越出 ${W}x${H} 帧`)
          }
        }
      }
    }
    expect(offenders, `渲染坐标越出投影帧（解码错误或数据越界）：\n${offenders.slice(0, 10).join('\n')}`).toEqual([])
  })
})
