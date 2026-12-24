import { describe, it, expect } from 'vitest'
import {
  MAX_MERCATOR_LAT,
  mercatorX,
  mercatorY,
  normalizeGeoJson,
  projectedBounds,
  createProjection,
  registerMapProjection,
  resolveMapProjection,
  ringToPath,
  featureToPath,
  regionKeyOf,
  countRings,
  type GeoFeatureCollection,
  type MapProjection,
  type MapRawProjection,
} from './map-geometry.js'

const DEG2RAD = Math.PI / 180

/** 简化两省（Polygon + MultiPolygon 各一），测试与 demo 之外的稳定最小几何 */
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

describe('mercatorX / mercatorY（墨卡托投影）', () => {
  it('赤道与本初子午线过原点', () => {
    expect(mercatorX(0)).toBe(0)
    expect(mercatorY(0)).toBeCloseTo(0, 12)
  })

  it('经度线性（弧度）', () => {
    expect(mercatorX(180)).toBeCloseTo(Math.PI, 10)
    expect(mercatorX(-180)).toBeCloseTo(-Math.PI, 10)
  })

  it('纬度对称且非线性；极值夹到 Web 墨卡托边界', () => {
    expect(mercatorY(60)).toBeCloseTo(mercatorY(-60) * -1, 10)
    // 精确值（与实现同式）：ln(tan(π/4 + 60°·π/360)) ≈ 1.31696
    expect(mercatorY(60)).toBeCloseTo(Math.log(Math.tan(Math.PI / 4 + (60 * Math.PI) / 360)), 10)
    // 纬度越高增长越快（非线性）
    expect(mercatorY(60) - mercatorY(30)).toBeGreaterThan(mercatorY(30) - mercatorY(0))
    // 超界纬度夹到 ±MAX_MERCATOR_LAT，不发散
    expect(mercatorY(89.9999)).toBe(mercatorY(MAX_MERCATOR_LAT))
    expect(Number.isFinite(mercatorY(90))).toBe(true)
  })
})

describe('normalizeGeoJson（非法 GeoJSON 容错）', () => {
  it('合法 FeatureCollection 原样收下', () => {
    const out = normalizeGeoJson(FC)
    // 精确契约：合法输入原样收下（几何引用与属性逐字段保留），而非仅「非空」
    expect(out!.features[0]).toEqual(FC.features[0])
    expect(out!.features.length).toBe(2)
  })

  it('非对象 / 缺 features / 非 FeatureCollection 类型 → null', () => {
    expect(normalizeGeoJson(null)).toBeNull()
    expect(normalizeGeoJson(undefined)).toBeNull()
    expect(normalizeGeoJson('not json')).toBeNull()
    expect(normalizeGeoJson(42)).toBeNull()
    expect(normalizeGeoJson({ type: 'Feature' })).toBeNull()
    expect(normalizeGeoJson({ type: 'FeatureCollection' })).toBeNull()
    expect(normalizeGeoJson({ type: 'FeatureCollection', features: 'x' })).toBeNull()
  })

  it('无效 feature 被过滤（geometry 非 Polygon/MultiPolygon 或缺失）', () => {
    const raw = {
      type: 'FeatureCollection',
      features: [
        FC.features[0],
        { type: 'Feature', properties: { name: '点' }, geometry: { type: 'Point', coordinates: [0, 0] } },
        { type: 'Feature', properties: { name: '无几何' } },
        null,
        'str',
      ],
    }
    const out = normalizeGeoJson(raw)
    // 精确契约：过滤后留下的必须是甲省（点要素 / 无几何 / null / 字符串全被剔除）
    expect(out!.features[0]!.properties?.['name']).toBe('甲省')
    expect(out!.features.length).toBe(1)
  })

  it('全部 feature 无效 → null（组件据此走空态）', () => {
    const raw = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }],
    }
    expect(normalizeGeoJson(raw)).toBeNull()
  })
})

describe('projectedBounds（投影空间包围盒）', () => {
  it('覆盖全部环点', () => {
    const fc = normalizeGeoJson(FC)!
    const b = projectedBounds(fc)!
    // 精确契约：Bounds 四字段结构完整（下方逐字段值断言消费）
    expect(Object.keys(b).sort()).toEqual(['maxX', 'maxY', 'minX', 'minY'])
    // 甲省 100..102°E，乙省 110..112°E
    expect(b.minX).toBeCloseTo(mercatorX(100), 10)
    expect(b.maxX).toBeCloseTo(mercatorX(112), 10)
    expect(b.minY).toBeCloseTo(mercatorY(30), 10)
    expect(b.maxY).toBeCloseTo(mercatorY(32), 10)
  })

  it('空集合 → null', () => {
    expect(projectedBounds({ type: 'FeatureCollection', features: [] })).toBeNull()
  })
})

describe('createProjection（目标盒 px 直出 + 等比缩放）', () => {
  const TW = 520

  /** 数据帧（含 paddingRatio 留白）的期望几何：供断言精确值复算 */
  function frameOf(fc: ReturnType<typeof normalizeGeoJson>, ratio: number) {
    const b = projectedBounds(fc!)!
    const w = b.maxX - b.minX
    const h = b.maxY - b.minY
    const pad = Math.max(w, h) * ratio
    return { b, w, h, pad, frameW: w + pad * 2, frameH: h + pad * 2 }
  }

  it('svg 输出尺寸随目标宽：svgWidth=520、svgHeight 按数据宽高比推导；path 非空', () => {
    const fc = normalizeGeoJson(FC)!
    const proj = createProjection(fc, TW, null, 0.04)!
    // 精确契约：投影帧携带 px 格式化通道（固定 2 位小数，path 拼装同精度）
    expect(proj.format(3.14159)).toBe('3.14')
    const f = frameOf(fc, 0.04)
    expect(proj.svgWidth).toBe(TW)
    // 高按数据宽高比推导（height:auto 等比体验的 px 等价）
    expect(proj.svgHeight).toBe(Math.round(f.frameH * (TW / f.frameW)))
    for (const feature of fc.features) {
      expect(featureToPath(feature, proj)).not.toBe('')
    }
  })

  it('y 轴翻转（北纬更高 → svg px y 更小）', () => {
    const fc = normalizeGeoJson(FC)!
    const proj = createProjection(fc, TW, null, 0)!
    // 墨卡托缺省帧内 project 恒非 null（返回 null 仅发生于自定义原始投影不可投影点）
    const top = proj.project(101, 32)!
    const bottom = proj.project(101, 30)!
    expect(top.y).toBeLessThan(bottom.y)
  })

  it('同一输入两次创建输出逐字节一致（SSR 确定性）', () => {
    const fc = normalizeGeoJson(FC)!
    const a = createProjection(fc, TW, null, 0.04)!
    const b = createProjection(fc, TW, null, 0.04)!
    expect(a.svgWidth).toBe(b.svgWidth)
    expect(a.svgHeight).toBe(b.svgHeight)
    expect(featureToPath(fc.features[0]!, a)).toBe(featureToPath(fc.features[0]!, b))
  })

  it('px 坐标非负且内容 ⊆ [0, svgWidth]×[0, svgHeight]（四极点 + 中点，防错位 / 出界回归）', () => {
    const fc = normalizeGeoJson(FC)!
    const proj = createProjection(fc, TW, null, 0.04)!
    // fixture 覆盖经度 100..112°E、纬度 30..32°N：四角 + 跨省中点全部落在 svg 可视域内
    const extremes: Array<[number, number, string]> = [
      [100, 30, '最西南'],
      [100, 32, '最西北'],
      [112, 30, '最东南'],
      [112, 32, '最东北'],
      [106, 31, '跨省中点'],
    ]
    for (const [lon, lat, label] of extremes) {
      // 墨卡托缺省帧内 project 恒非 null（返回 null 仅发生于自定义原始投影不可投影点）
      const p = proj.project(lon, lat)!
      expect(p.x, `${label} (${lon},${lat}) px x=${p.x} 应 ≥ 0`).toBeGreaterThanOrEqual(0)
      expect(p.x, `${label} px x 不得超出 svg 右缘 ${proj.svgWidth}`).toBeLessThanOrEqual(proj.svgWidth)
      expect(p.y, `${label} (${lon},${lat}) px y=${p.y} 应 ≥ 0`).toBeGreaterThanOrEqual(0)
      expect(p.y, `${label} px y 不得超出 svg 下缘 ${proj.svgHeight}`).toBeLessThanOrEqual(proj.svgHeight)
    }
  })

  it('留白比例语义：数据 px 占比 = 数据外延 / 数据帧，ratio 增大占比变小；非法 ratio 回退紧贴', () => {
    const fc = normalizeGeoJson(FC)!
    const dataSpan = (proj: MapProjection): number => {
      let minX = Infinity
      let maxX = -Infinity
      for (const [lon, lat] of [
        [100, 30],
        [112, 32],
      ] as const) {
        const p = proj.project(lon, lat)!
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
      }
      return maxX - minX
    }
    // ratio=0：数据紧贴满宽
    const p0 = createProjection(fc, TW, null, 0)!
    expect(dataSpan(p0) / p0.svgWidth).toBeCloseTo(1, 3)
    // 显式 ratio=0.1：占比 = w / (w + 2×span×0.1)
    const f01 = frameOf(fc, 0.1)
    const p1 = createProjection(fc, TW, null, 0.1)!
    expect(dataSpan(p1) / p1.svgWidth).toBeCloseTo(f01.w / f01.frameW, 3)
    // 缺省 = 0.04
    const f04 = frameOf(fc, 0.04)
    const pd = createProjection(fc, TW)!
    expect(dataSpan(pd) / pd.svgWidth).toBeCloseTo(f04.w / f04.frameW, 3)
    // 非法 ratio（-1 / NaN）回退 0：紧贴数据
    const pn = createProjection(fc, TW, null, -1)!
    expect(dataSpan(pn) / pn.svgWidth).toBeCloseTo(1, 3)
    const pn2 = createProjection(fc, TW, null, Number.NaN)!
    expect(dataSpan(pn2) / pn2.svgWidth).toBeCloseTo(1, 3)
  })

  it('世界尺度与小省尺度同 ratio：px 直出后小省 scale 放大不丢精度（数据占比一致）', () => {
    // 世界形态：经度 -180..180（墨卡托 x 跨度 2π ≈ 6.28 rad）；小省形态：0.02° 跨度
    const make = (name: string, lonA: number, lonB: number, latA: number, latB: number) =>
      normalizeGeoJson({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [lonA, latA],
                  [lonB, latA],
                  [lonB, latB],
                  [lonA, latB],
                  [lonA, latA],
                ],
              ],
            },
          },
        ],
      })!
    const world = make('全球', -180, 180, -60, 60)
    const tiny = make('小省', 100, 100.02, 30, 30.02)
    const pw = createProjection(world, TW, null, 0.04)!
    const pt = createProjection(tiny, TW, null, 0.04)!
    const fw = frameOf(world, 0.04)
    const ft = frameOf(tiny, 0.04)
    // 数据 px 占比 = 数据外延 / 数据帧：两个尺度同公式（比例语义与数据单位无关）
    const worldCorners = [pw.project(-180, -60), pw.project(180, 60)]
    const tinyCorners = [pt.project(100, 30), pt.project(100.02, 30.02)]
    const worldPxW = Math.abs(worldCorners[0]!.x - worldCorners[1]!.x)
    const tinyPxW = Math.abs(tinyCorners[0]!.x - tinyCorners[1]!.x)
    expect(worldPxW / pw.svgWidth).toBeCloseTo(fw.w / fw.frameW, 3)
    expect(tinyPxW / pt.svgWidth).toBeCloseTo(ft.w / ft.frameW, 3)
    // 小省在 520px 目标下被 scale 放大：path 坐标有足够的 px 精度（2 位小数 = 0.01px）
    expect(tinyPxW, '小省数据应被等比放大到可见宽度（固定位数不再丢有效数字）').toBeGreaterThan(100)
  })

  it('显式 targetHeight 盒约束：等比 min 缩放 + 居中，数据完整落盒', () => {
    const fc = normalizeGeoJson(FC)!
    const TH = 200
    const proj = createProjection(fc, TW, TH, 0.04)!
    const f = frameOf(fc, 0.04)
    const scale = Math.min(TW / f.frameW, TH / f.frameH)
    expect(proj.svgWidth).toBe(TW)
    expect(proj.svgHeight).toBe(Math.round(f.frameH * scale))
    expect(proj.svgHeight).toBeLessThanOrEqual(TH)
    // 宽方向有居中留边（盒比例 ≠ 帧比例）——有效帧内 project 恒非 null（返回 null 仅
    // 发生于原始投影不可投影点，墨卡托缺省帧不适用），用非空断言收紧类型
    const p = proj.project(100, 30)!
    expect(p.x).toBeGreaterThanOrEqual(0)
    expect(p.y).toBeGreaterThanOrEqual(0)
    const pMax = proj.project(112, 32)!
    expect(pMax.x).toBeLessThanOrEqual(proj.svgWidth)
    expect(pMax.y).toBeLessThanOrEqual(proj.svgHeight)
  })

  it('targetWidth 非法回退默认 520（SSR / 无布局口径）', () => {
    const fc = normalizeGeoJson(FC)!
    expect(createProjection(fc, 0, null, 0.04)!.svgWidth).toBe(520)
    expect(createProjection(fc, -100, null, 0.04)!.svgWidth).toBe(520)
    expect(createProjection(fc, Number.NaN, null, 0.04)!.svgWidth).toBe(520)
  })

  it('退化几何（全部点重合 → 帧宽高为 0）返回 null（scale 会是 Infinity，输出 NaN 高度）', () => {
    const collapsed = normalizeGeoJson({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: '点省' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [100, 30],
                [100, 30],
                [100, 30],
                [100, 30],
              ],
            ],
          },
        },
      ],
    })!
    expect(createProjection(collapsed, 520, null, 0.04)).toBeNull()
  })
})

describe('ringToPath / featureToPath（环结构 → SVG path）', () => {
  it('环闭合：首 M 尾 Z', () => {
    const fc = normalizeGeoJson(FC)!
    const proj = createProjection(fc, 0)!
    const ring = (FC.features[0]!.geometry.coordinates as unknown[][])[0]!
    const d = ringToPath(ring, proj)!
    expect(d.startsWith('M ')).toBe(true)
    expect(d.endsWith(' Z')).toBe(true)
  })

  it('MultiPolygon 嵌套环保留：洞与多面各成子路径（不拍平）', () => {
    const withHole = {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { name: '环中环' },
          geometry: {
            type: 'MultiPolygon' as const,
            coordinates: [
              // 面 1：外环 + 洞
              [
                [
                  [0, 0],
                  [10, 0],
                  [10, 10],
                  [0, 10],
                  [0, 0],
                ],
                [
                  [2, 2],
                  [4, 2],
                  [4, 4],
                  [2, 4],
                  [2, 2],
                ],
              ],
              // 面 2：仅外环
              [
                [
                  [20, 0],
                  [30, 0],
                  [30, 10],
                  [20, 10],
                  [20, 0],
                ],
              ],
            ],
          },
        },
      ],
    }
    const fc = normalizeGeoJson(withHole)!
    const proj = createProjection(fc, 0)!
    const d = featureToPath(fc.features[0]!, proj)
    // 3 个环 = 3 条子路径（3 个 M 与 3 个 Z），洞未被拍掉
    expect(countRings(d)).toBe(3)
    expect((d.match(/M /g) ?? []).length).toBe(3)
    expect((d.match(/ Z/g) ?? []).length).toBe(3)
  })

  it('非法环（点数不足 / 坐标非有限）被跳过，不抛错', () => {
    const fc = normalizeGeoJson(FC)!
    const proj = createProjection(fc, 0)!
    expect(
      ringToPath(
        [
          [0, 0],
          [1, 1],
        ],
        proj,
      ),
    ).toBeNull()
    expect(
      ringToPath(
        [
          [0, 0],
          [1, 1],
          [NaN, 3],
          [2, 2],
          [0, 0],
        ],
        proj,
      ),
    ).toBeNull()
    expect(ringToPath('x', proj)).toBeNull()
  })

  it('环内相邻重复点去重（含环尾闭合点）', () => {
    const fc = normalizeGeoJson(FC)!
    const proj = createProjection(fc, 0)!
    const ring = [
      [100, 30],
      [100, 30],
      [102, 30],
      [102, 32],
      [100, 32],
      [100, 30],
    ]
    const d = ringToPath(ring, proj)!
    // M + 独立 3 条 L（重复起点与闭合尾点已去重）+ Z
    expect((d.match(/L /g) ?? []).length).toBe(3)
  })
})

describe('regionKeyOf（区域键提取）', () => {
  it('按指定键取值并字符串化', () => {
    const f = FC.features[0]!
    expect(regionKeyOf(f, 'name')).toBe('甲省')
    expect(regionKeyOf(f, 'adcode')).toBe('100')
  })

  it('键缺失 / properties 缺失 / 非标量值 → null', () => {
    expect(regionKeyOf(FC.features[0]!, 'missing')).toBeNull()
    const noProps = { type: 'Feature' as const, properties: null, geometry: FC.features[0]!.geometry }
    expect(regionKeyOf(noProps, 'name')).toBeNull()
    const objVal = {
      type: 'Feature' as const,
      properties: { name: { nested: 1 } },
      geometry: FC.features[0]!.geometry,
    }
    expect(regionKeyOf(objVal, 'name')).toBeNull()
  })
})

describe('registerMapProjection / resolveMapProjection（投影注册表）', () => {
  // 隔离命名空间：注册表是模块级的，测试用独特名防污染其他用例 / 子路径内置注册
  it('内置 mercator 可解析', () => {
    expect(typeof resolveMapProjection('mercator')).toBe('function')
  })

  it('未注册名返回 null', () => {
    expect(resolveMapProjection('no-such-projection')).toBeNull()
  })

  it('注册后可解析；同名覆盖', () => {
    const raw: MapRawProjection = (lon, lat) => ({ x: lon, y: lat })
    registerMapProjection('test-projection-a', raw)
    expect(resolveMapProjection('test-projection-a')).toBe(raw)
    const raw2: MapRawProjection = (lon, lat) => ({ x: lat, y: lon })
    registerMapProjection('test-projection-a', raw2)
    expect(resolveMapProjection('test-projection-a')).toBe(raw2)
  })

  it('名字去首尾空白后注册 / 解析', () => {
    const raw: MapRawProjection = () => ({ x: 0, y: 0 })
    registerMapProjection('  test-projection-b  ', raw)
    expect(resolveMapProjection('test-projection-b')).toBe(raw)
  })

  it('非法注册静默忽略（非字符串名 / 空白名 / 非函数）', () => {
    registerMapProjection(42 as unknown as string, () => ({ x: 0, y: 0 }))
    registerMapProjection('   ', () => ({ x: 0, y: 0 }))
    registerMapProjection('test-projection-c', undefined as unknown as MapRawProjection)
    expect(resolveMapProjection('42')).toBeNull()
    expect(resolveMapProjection('test-projection-c')).toBeNull()
  })

  it('resolve 非字符串输入返回 null', () => {
    expect(resolveMapProjection(undefined as unknown as string)).toBeNull()
    expect(resolveMapProjection(null as unknown as string)).toBeNull()
  })
})

describe('createProjection 自定义原始投影', () => {
  it('缺省参数零漂移：与显式 mercator 帧逐字节一致', () => {
    const fc = normalizeGeoJson(FC)!
    const def = createProjection(fc, 520, null, 0.04)!
    const explicit = createProjection(fc, 520, null, 0.04, resolveMapProjection('mercator')!)!
    expect(def.svgWidth).toBe(explicit.svgWidth)
    expect(def.svgHeight).toBe(explicit.svgHeight)
    const samples: Array<[number, number]> = [
      [100, 30],
      [102, 32],
      [-180, 0],
      [0, 85.0511],
    ]
    for (const [lon, lat] of samples) {
      expect(def.project(lon, lat)).toEqual(explicit.project(lon, lat))
    }
  })

  it('自定义线性投影生效：投影空间坐标按自定义函数计算', () => {
    const fc = normalizeGeoJson(FC)!
    // 放大 2 倍的自定义墨卡托：x = 2·λ、y = 2·mercatorY（纯缩放，环结构不变）
    const raw: MapRawProjection = (lonDeg, latDeg) => ({
      x: mercatorX(lonDeg) * 2,
      y: mercatorY(latDeg) * 2,
    })
    // 无留白帧：x = (px − minX)·(tw / frameW)，归一位置可直接手算核对
    const proj = createProjection(fc, 520, null, 0, raw)!
    const b = projectedBounds(fc, raw)!
    const mx = mercatorX(101) * 2
    const expectedX = ((mx - b.minX) / (b.maxX - b.minX)) * 520
    // 投影帧输出按帧精度舍入（px 固定 2 位小数，0.01px 远低于视觉阈值）
    expect(proj.project(101, 31)!.x).toBeCloseTo(expectedX, 2)
  })

  it('raw 返回 null 的点：整环放弃（形状完整性口径，与非法点同则）', () => {
    const fc = normalizeGeoJson(FC)!
    // 恰好拒绝甲省环上的单点 (102, 32)：该环放弃 → 甲省 d 为空；乙省环不受影响
    const raw: MapRawProjection = (lonDeg, latDeg) =>
      lonDeg === 102 && latDeg === 32 ? null : { x: mercatorX(lonDeg), y: mercatorY(latDeg) }
    const proj = createProjection(fc, 520, null, 0.04, raw)!
    expect(featureToPath(FC.features[0]!, proj)).toBe('')
    expect(countRings(featureToPath(FC.features[1]!, proj))).toBe(1)
  })

  it('不同投影改变数据帧宽高比（equirect vs mercator 世界尺度假想数据）', () => {
    // 跨赤道至高纬的假想数据：墨卡托纬度非线性拉伸 → 帧高明显大于等矩形线性帧
    const fc = normalizeGeoJson({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: null,
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-170, -60],
                [170, -60],
                [170, 70],
                [-170, 70],
                [-170, -60],
              ],
            ],
          },
        },
      ],
    })!
    const merc = createProjection(fc, 520, null, 0.04)!
    const eqri: MapRawProjection = (lonDeg, latDeg) => ({ x: lonDeg * DEG2RAD, y: latDeg * DEG2RAD })
    const equa = createProjection(fc, 520, null, 0.04, eqri)!
    // 等矩形高纬不拉伸 → 帧高更小（宽同、宽高比不同）
    expect(equa.svgHeight).toBeLessThan(merc.svgHeight)
    expect(equa.svgWidth).toBe(merc.svgWidth)
  })
})
