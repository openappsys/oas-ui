import { describe, it, expect } from 'vitest'
import {
  MAP_INSET_MAX,
  INSET_POSITIONS,
  normalizeMapInsets,
  createInsetProjection,
  filterFeaturesInRegion,
  insetIndicatorRect,
  regionFeatureCollection,
} from './inset.js'
import { mercatorRaw, createProjection, VIEWBOX_PAD_RATIO, type GeoFeatureCollection } from './map-geometry.js'

/** 两省最小 GeoJSON（Polygon + MultiPolygon），与 oas-map.test 同源口径 */
const FC: GeoFeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: '甲省', adcode: 100 },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [100, 30],
            [102, 30],
            [102, 32],
            [100, 32],
            [100, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { name: '乙省', adcode: 200 },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [110, 30],
              [112, 30],
              [112, 32],
              [110, 32],
              [110, 30],
            ],
          ],
        ],
      },
    },
  ],
}

/** 缺省宿主渲染宽（与组件层 DEFAULT_MAP_WIDTH 同口径） */
const HOST_WIDTH = 520

describe('normalizeMapInsets（非法项跳过 + 缺省补齐）', () => {
  it('合法项补齐缺省：position=bottom-right、width=宿主宽 30%、label=null', () => {
    const { insets, invalidCount } = normalizeMapInsets(
      [{ region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 } }],
      HOST_WIDTH,
    )
    expect(invalidCount).toBe(0)
    expect(insets.length).toBe(1)
    expect(insets[0]!.position).toBe('bottom-right')
    expect(insets[0]!.width).toBe(Math.round(HOST_WIDTH * 0.3))
    expect(insets[0]!.label).toBeNull()
    expect(insets[0]!.region).toEqual({ lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 })
    expect(insets[0]!.index).toBe(0)
  })

  it('显式 position / width / label 原样保留（window 序号按保留顺序）', () => {
    const { insets, invalidCount } = normalizeMapInsets(
      [
        { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, label: '窗一' },
        {
          region: { lonMin: 109, latMin: 29, lonMax: 113, latMax: 33 },
          position: 'top-left',
          width: 200,
          label: '窗二',
        },
      ],
      HOST_WIDTH,
    )
    expect(invalidCount).toBe(0)
    expect(insets.length).toBe(2)
    expect(insets[0]!.index).toBe(0)
    expect(insets[1]!.index).toBe(1)
    expect(insets[1]!.position).toBe('top-left')
    expect(insets[1]!.width).toBe(200)
    expect(insets[1]!.label).toBe('窗二')
  })

  it('width 超主图宽截到主图宽（防荒诞覆盖布局）', () => {
    const { insets, invalidCount } = normalizeMapInsets(
      [{ region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, width: 99_999 }],
      HOST_WIDTH,
    )
    expect(invalidCount).toBe(0)
    expect(insets[0]!.width).toBe(HOST_WIDTH)
  })

  it('非法项逐类跳过并计数（对象缺 region / 坐标非有限 / min≥max / 越界 / position / width / label）', () => {
    const bad = [
      'not-an-object',
      42,
      {}, // region 缺失
      { region: { lonMin: 103, latMin: 29, lonMax: 99, latMax: 33 } }, // lonMin ≥ lonMax
      { region: { lonMin: 99, latMin: 33, lonMax: 103, latMax: 29 } }, // latMin ≥ latMax
      { region: { lonMin: Number.NaN, latMin: 29, lonMax: 103, latMax: 33 } }, // 非有限
      { region: { lonMin: 99, latMin: 29, lonMax: Number.POSITIVE_INFINITY, latMax: 33 } },
      { region: { lonMin: -181, latMin: 29, lonMax: 103, latMax: 33 } }, // 经度越界
      { region: { lonMin: 99, latMin: -91, lonMax: 103, latMax: 33 } }, // 纬度越界
      { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, position: 'middle' }, // 非法位置
      { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, width: 0 },
      { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, width: -40 },
      { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, width: Number.NaN },
      { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, label: 42 }, // label 非字符串
    ]
    const { insets, invalidCount } = normalizeMapInsets(bad, HOST_WIDTH)
    expect(insets.length, '全部非法项跳过').toBe(0)
    expect(invalidCount).toBe(bad.length)
  })

  it('position 允许四个角位（逐次归一，避开 2 窗上限）；label 空白串按无标签', () => {
    const region = { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }
    const positions: string[] = []
    for (const position of INSET_POSITIONS) {
      const { insets, invalidCount } = normalizeMapInsets([{ region, position }], HOST_WIDTH)
      expect(invalidCount).toBe(0)
      positions.push(insets[0]!.position)
    }
    expect(positions).toEqual(['bottom-right', 'bottom-left', 'top-right', 'top-left'])
    const blank = normalizeMapInsets(
      [{ region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, label: '   ' }],
      HOST_WIDTH,
    )
    expect(blank.invalidCount).toBe(0)
    expect(blank.insets[0]!.label).toBeNull()
  })

  it('null / undefined = 无窗无告警计数；非数组 = 计 1 非法', () => {
    expect(normalizeMapInsets(null, HOST_WIDTH)).toEqual({ insets: [], invalidCount: 0 })
    expect(normalizeMapInsets(undefined, HOST_WIDTH)).toEqual({ insets: [], invalidCount: 0 })
    const bad = normalizeMapInsets('oops', HOST_WIDTH)
    expect(bad.insets.length).toBe(0)
    expect(bad.invalidCount).toBe(1)
  })

  it(`最多 ${MAP_INSET_MAX} 窗：多余合法项丢弃并计入非法（devWarn 语义）`, () => {
    const item = { region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 } }
    const { insets, invalidCount } = normalizeMapInsets(
      [item, { ...item, region: { lonMin: 109, latMin: 29, lonMax: 113, latMax: 33 } }, { ...item }],
      HOST_WIDTH,
    )
    expect(insets.length).toBe(MAP_INSET_MAX)
    expect(insets.map((i) => i.index)).toEqual([0, 1])
    expect(invalidCount).toBe(1)
  })

  it('宿主宽非法回退缺省渲染宽（SSR / 无布局帧）', () => {
    const { insets } = normalizeMapInsets([{ region: { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 } }], 0)
    expect(insets[0]!.width).toBe(Math.round(520 * 0.3))
  })
})

describe('createInsetProjection（区域矩形独立投影帧）', () => {
  const REGION = { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 }

  it('区域四角投影全部落在帧内且贴边（含 4% 留白），帧宽 = 目标宽', () => {
    const proj = createInsetProjection(REGION, 160, null, mercatorRaw)
    // 帧不成立（null）时下方解引用即抛错使本用例失败——不写弱断言
    expect(proj?.svgWidth).toBe(160)
    for (const [lon, lat] of [
      [REGION.lonMin, REGION.latMin],
      [REGION.lonMax, REGION.latMin],
      [REGION.lonMax, REGION.latMax],
      [REGION.lonMin, REGION.latMax],
    ] as const) {
      const pt = proj!.project(lon, lat)!
      expect(pt.x).toBeGreaterThanOrEqual(0)
      expect(pt.x).toBeLessThanOrEqual(proj!.svgWidth)
      expect(pt.y).toBeGreaterThanOrEqual(0)
      expect(pt.y).toBeLessThanOrEqual(proj!.svgHeight)
    }
    // 区域角点应贴近帧边缘（留白比例内）：pad = max(w,h)×4%，区域宽小于高时横向留白
    // 占帧宽比例略升（实测 ~5.1%）——断言取 6% 上界，守住「区域支配窗内可视域」语义
    const left = proj!.project(REGION.lonMin, REGION.latMin)!
    const right = proj!.project(REGION.lonMax, REGION.latMax)!
    expect(left.x).toBeLessThanOrEqual(proj!.svgWidth * 0.06)
    expect(right.x).toBeGreaterThanOrEqual(proj!.svgWidth * 0.94)
  })

  it('同输入同输出（SSR / 客户端逐字节一致契约）', () => {
    const a = createInsetProjection(REGION, 160, null, mercatorRaw)
    const b = createInsetProjection(REGION, 160, null, mercatorRaw)
    expect(a!.svgWidth).toBe(b!.svgWidth)
    expect(a!.svgHeight).toBe(b!.svgHeight)
    expect(a!.project(110, 10)).toEqual(b!.project(110, 10))
  })

  it('零尺寸区域（退化）返回 null（组件层跳过该窗）', () => {
    expect(createInsetProjection({ lonMin: 10, latMin: 10, lonMax: 10, latMax: 10 }, 160, null, mercatorRaw)).toBeNull()
  })

  it('区域高宽比决定帧高（纬度跨度大 → 窗更高）', () => {
    const wide = createInsetProjection({ lonMin: 0, latMin: 0, lonMax: 60, latMax: 6 }, 200, null, mercatorRaw)
    const tall = createInsetProjection({ lonMin: 0, latMin: 0, lonMax: 6, latMax: 60 }, 200, null, mercatorRaw)
    // 帧不成立时 typeof 判定先失败（不给 null 解引用弱断言留位）
    expect(typeof wide?.svgHeight).toBe('number')
    expect(typeof tall?.svgHeight).toBe('number')
    expect(tall!.svgHeight, '高区域帧高应显著大于宽区域').toBeGreaterThan(wide!.svgHeight)
  })
})

describe('filterFeaturesInRegion（区域外要素不渲染）', () => {
  it('区域只覆盖甲省 → 只保留甲省；覆盖全部 → 全保留', () => {
    const onlyJia = filterFeaturesInRegion(FC, { lonMin: 99, latMin: 29, lonMax: 103, latMax: 33 }, mercatorRaw)
    expect(onlyJia.length).toBe(1)
    expect(onlyJia[0]!.properties?.name).toBe('甲省')
    const all = filterFeaturesInRegion(FC, { lonMin: 90, latMin: 20, lonMax: 120, latMax: 40 }, mercatorRaw)
    expect(all.length).toBe(2)
  })

  it('区域不与任何要素相交（远海）→ 空数组（组件渲染空窗不抛错）', () => {
    const none = filterFeaturesInRegion(FC, { lonMin: 0, latMin: 0, lonMax: 5, latMax: 5 }, mercatorRaw)
    expect(none).toEqual([])
  })
})

describe('insetIndicatorRect（主图指示框几何）', () => {
  it('矩形角点 → 左上原点 + 宽高（与同帧投影极值逐值一致，format 同精度）', () => {
    const REGION = { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 }
    const proj = createInsetProjection(REGION, 160, null, mercatorRaw)
    // proj 为 null 时解引用即抛错使本用例失败（矩形区域对 160 宽恒成立）——不写弱断言
    const xs = [
      proj!.project(REGION.lonMin, REGION.latMin)!.x,
      proj!.project(REGION.lonMax, REGION.latMin)!.x,
      proj!.project(REGION.lonMax, REGION.latMax)!.x,
      proj!.project(REGION.lonMin, REGION.latMax)!.x,
    ]
    const ys = [
      proj!.project(REGION.lonMin, REGION.latMin)!.y,
      proj!.project(REGION.lonMax, REGION.latMin)!.y,
      proj!.project(REGION.lonMax, REGION.latMax)!.y,
      proj!.project(REGION.lonMin, REGION.latMax)!.y,
    ]
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const rect = insetIndicatorRect(REGION, proj!)
    // 与现算极值逐值相等（rect 字符串经 proj.format = toFixed(2)，format 反解同精度）
    expect(rect?.x).toBe(proj!.format(minX))
    expect(rect?.y).toBe(proj!.format(minY))
    expect(rect?.width).toBe(proj!.format(Math.max(...xs) - minX))
    expect(rect?.height).toBe(proj!.format(Math.max(...ys) - minY))
    // 区域矩形完整落在同帧可视域内
    expect(Number(rect?.x)).toBeGreaterThanOrEqual(0)
    expect(Number(rect?.y)).toBeGreaterThanOrEqual(0)
    expect(Number(rect?.x) + Number(rect?.width)).toBeLessThanOrEqual(proj!.svgWidth)
    expect(Number(rect?.y) + Number(rect?.height)).toBeLessThanOrEqual(proj!.svgHeight)
  })
})

describe('inset 与主图留白比例同源常量', () => {
  it('共用 map-geometry 单一 VIEWBOX_PAD_RATIO（0.04），inset 帧与按同常量建的主图帧逐值一致', () => {
    expect(VIEWBOX_PAD_RATIO).toBe(0.04)
    const region = { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 }
    const insetProj = createInsetProjection(region, 180, 140)
    const mainProj = createProjection(regionFeatureCollection(region), 180, 140, VIEWBOX_PAD_RATIO)
    expect(insetProj !== null && mainProj !== null).toBe(true)
    if (!insetProj || !mainProj) return
    expect(insetProj.svgWidth).toBe(mainProj.svgWidth)
    expect(insetProj.svgHeight).toBe(mainProj.svgHeight)
    const samplePoints: Array<[number, number]> = [
      [106, 2],
      [122, 24],
      [114, 13],
    ]
    for (const [lon, lat] of samplePoints) {
      expect(insetProj.project(lon, lat)).toEqual(mainProj.project(lon, lat))
    }
  })
})
