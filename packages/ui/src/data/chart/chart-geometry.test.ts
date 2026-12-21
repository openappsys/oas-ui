import { describe, it, expect } from 'vitest'
import {
  normalizeLabelOptions,
  formatChartValue,
  estimateLabelWidth,
  thinLabelBoxes,
  gaugeRatio,
  gaugeAngleDeg,
  polarPoint,
  gaugeArcPath,
  gaugeScaleTicks,
  gaugeNeedlePointer,
  gaugeNeedlePendulum,
  gaugeBandArcs,
  funnelLayerWidths,
  funnelLayers,
  type LabelBox,
} from './chart-geometry.js'

describe('normalizeLabelOptions（options.label 归一）', () => {
  it('true / false 等价 { show: true } / { show: false }', () => {
    expect(normalizeLabelOptions(true)).toEqual({ show: true })
    expect(normalizeLabelOptions(false)).toEqual({ show: false })
  })

  it('对象收合法 show 布尔与合法 position 枚举，非法值丢弃', () => {
    expect(normalizeLabelOptions({ show: true, position: 'top' })).toEqual({ show: true, position: 'top' })
    expect(normalizeLabelOptions({ show: false })).toEqual({ show: false })
    expect(normalizeLabelOptions({ position: 'inside' })).toEqual({ position: 'inside' })
    // 非法 position / 非布尔 show 丢弃
    expect(normalizeLabelOptions({ position: 'left' })).toEqual({})
    expect(normalizeLabelOptions({ show: 'yes' })).toEqual({})
    expect(normalizeLabelOptions({ show: 1, position: 'top' })).toEqual({ position: 'top' })
    // 合法字段与非法字段混写：只收合法部分
    expect(normalizeLabelOptions({ show: true, position: 'nope', extra: 1 })).toEqual({ show: true })
  })

  it('未设置 / 非对象原始值保持 undefined（不产生标签配置）', () => {
    expect(normalizeLabelOptions(undefined)).toBeUndefined()
    expect(normalizeLabelOptions(null)).toBeUndefined()
    expect(normalizeLabelOptions('yes')).toBeUndefined()
    expect(normalizeLabelOptions(1)).toBeUndefined()
    expect(normalizeLabelOptions([])).toBeUndefined()
  })
})

describe('formatChartValue（常驻标签数值文案，千分位 + 最多 2 位小数）', () => {
  it('千分位分组：3600 → 3,600（zh-CN / en-US）', () => {
    expect(formatChartValue(3600, 'zh-CN')).toBe('3,600')
    expect(formatChartValue(3600, 'en-US')).toBe('3,600')
  })

  it('最多 2 位小数：44.16 原样；44.567 收 2 位', () => {
    expect(formatChartValue(44.16, 'zh-CN')).toBe('44.16')
    expect(formatChartValue(44.567, 'zh-CN')).toBe('44.57')
  })

  it('locale 感知小数分隔符：de-DE 逗号', () => {
    expect(formatChartValue(3.5, 'de-DE')).toBe('3,5')
  })

  it('非法 locale 不抛错（固定回退）', () => {
    expect(() => formatChartValue(3600, 'xx-YY-ZZZ')).not.toThrow()
    expect(formatChartValue(3600, 'xx-YY-ZZZ')).toBe('3,600')
    expect(formatChartValue(3600, '')).toBe('3,600')
  })

  it('0 与负数的稳定输出', () => {
    expect(formatChartValue(0, 'zh-CN')).toBe('0')
    expect(formatChartValue(-1234.5, 'en-US')).toBe('-1,234.5')
  })
})

describe('estimateLabelWidth（12px 字形保守估宽）', () => {
  it('CJK 逐字 12、数字 7.4、空格 4、宽拉丁 12', () => {
    expect(estimateLabelWidth('一月')).toBe(24)
    expect(estimateLabelWidth('10')).toBeCloseTo(14.8, 5)
    expect(estimateLabelWidth(' ')).toBe(4)
    expect(estimateLabelWidth('W')).toBe(12)
    expect(estimateLabelWidth('m')).toBe(10.5)
    expect(estimateLabelWidth('-')).toBe(4.5)
    expect(estimateLabelWidth('a')).toBe(6.6)
    expect(estimateLabelWidth('')).toBe(0)
  })
})

describe('thinLabelBoxes（确定性贪心碰撞抽稀）', () => {
  const box = (
    index: number,
    cx: number,
    baseline: number,
    width: number,
    anchor: LabelBox['anchor'] = 'middle',
  ): LabelBox => ({
    index,
    cx,
    baseline,
    width,
    anchor,
  })

  it('首个候选必保留；与已放置盒（含 4px 间距）相交的后续候选跳过', () => {
    const kept = thinLabelBoxes([box(0, 100, 100, 40), box(1, 130, 100, 40), box(2, 200, 100, 40)])
    expect(kept.map((b) => b.index)).toEqual([0, 2])
  })

  it('anchor start / end 的盒范围按锚点方向展开', () => {
    // start：[cx, cx+w]；end：[cx-w, cx]
    const kept = thinLabelBoxes([box(0, 100, 100, 40, 'start'), box(1, 110, 100, 40, 'end')])
    expect(kept.map((b) => b.index)).toEqual([0])
  })

  it('垂直方向错开足够（≥ gap）时互不遮挡、全部保留', () => {
    const kept = thinLabelBoxes([box(0, 100, 100, 40), box(1, 100, 130, 40)])
    expect(kept.map((b) => b.index)).toEqual([0, 1])
  })

  it('结果确定性：同一输入重复调用输出一致（SSR 逐字节确定的基石）', () => {
    const boxes = Array.from({ length: 20 }, (_, i) => box(i, 40 + i * 22, 100, 30))
    const a = thinLabelBoxes(boxes)
    const b = thinLabelBoxes(boxes)
    expect(a).toEqual(b)
    expect(a.map((x) => x.index)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18])
  })
})

describe('gauge 几何（180° 上半圆）', () => {
  it('gaugeRatio：值夹取到 [0,1]；非有限归 0', () => {
    expect(gaugeRatio(50, 0, 100)).toBe(0.5)
    expect(gaugeRatio(120, 0, 100)).toBe(1)
    expect(gaugeRatio(-5, 0, 100)).toBe(0)
    expect(gaugeRatio(50, 0, 200)).toBe(0.25)
    expect(gaugeRatio(Number.NaN, 0, 100)).toBe(0)
  })

  it('gaugeAngleDeg：ratio 0 → 180°（左端）、1 → 0°（右端）、0.5 → 90°（正上）', () => {
    expect(gaugeAngleDeg(0)).toBe(180)
    expect(gaugeAngleDeg(1)).toBe(0)
    expect(gaugeAngleDeg(0.5)).toBe(90)
    expect(gaugeAngleDeg(0.25)).toBeCloseTo(135, 9)
  })

  it('polarPoint：数学角（90° 正上，y 轴向下翻转）', () => {
    expect(polarPoint(100, 100, 50, 180).x).toBeCloseTo(50, 9)
    expect(polarPoint(100, 100, 50, 180).y).toBe(100)
    expect(polarPoint(100, 100, 50, 90).x).toBeCloseTo(100, 9)
    expect(polarPoint(100, 100, 50, 90).y).toBeCloseTo(50, 9)
    expect(polarPoint(100, 100, 50, 0).x).toBeCloseTo(150, 9)
    expect(polarPoint(100, 100, 50, 0).y).toBeCloseTo(100, 9)
    expect(polarPoint(100, 100, 50, 270).x).toBeCloseTo(100, 9)
    expect(polarPoint(100, 100, 50, 270).y).toBeCloseTo(150, 9)
  })

  it('gaugeArcPath：从 180° 左端扫到比例角；0.5 恰好到顶点', () => {
    expect(gaugeArcPath(260, 224, 168, 0.5)).toBe('M 92.0 224.0 A 168 168 0 0 1 260.0 56.0')
    // 满量程 180°：与 θ≤180° 短弧口径一致 large=0
    expect(gaugeArcPath(260, 224, 168, 1)).toBe('M 92.0 224.0 A 168 168 0 0 1 428.0 224.0')
    // 零量程：不产出弧（零长 round-cap 路径会在浏览器画出圆点）
    expect(gaugeArcPath(260, 224, 168, 0)).toBe('')
  })

  it('gaugeArcPath 黄金串：0.6792（θ=57.744°，端点 ≈ (349.7, 81.9)）恒走短弧 large=0', () => {
    // 5175 实测回归：θ<180° 时 large=1 会被浏览器画成 360°−θ 长弧绕底一圈（>50% 读数弧带断裂畸形）
    expect(gaugeArcPath(260, 224, 168, 0.6792)).toBe('M 92.0 224.0 A 168 168 0 0 1 349.7 81.9')
  })

  it('gaugeArcPath NaN 防御：非有限 ratio 返回空串（不产出 NaN 坐标路径）', () => {
    expect(gaugeArcPath(260, 224, 168, Number.NaN)).toBe('')
    expect(gaugeArcPath(260, 224, 168, Number.POSITIVE_INFINITY)).toBe('')
  })

  it('gaugeNeedlePointer 黄金串（尖朝外细针）：四档三点', () => {
    // 组件同参：len=150（r-18）、tail=12（底边收于轴心后短尾）、杆半宽 2.5；三点序 = tip → 底角1 → 底角2
    // 返回原始数字，断言用 toBeCloseTo 隔离 sin(π) 类浮点噪声
    const needle = (ratio: number): Array<{ x: number; y: number }> => gaugeNeedlePointer(260, 224, 150, 12, ratio)
    const expectPolygon = (pts: Array<{ x: number; y: number }>, e: Array<[number, number]>): void => {
      expect(pts.length, '细针三点').toBe(3)
      pts.forEach((p, i) => {
        expect(p.x, `点 ${i} x`).toBeCloseTo(e[i]![0], 1)
        expect(p.y, `点 ${i} y`).toBeCloseTo(e[i]![1], 1)
      })
    }
    // ratio 0（180° 指左）：尖 (110, 224)、底边中心 (272, 224)±2.5（竖直）
    expectPolygon(needle(0), [
      [110, 224],
      [272, 221.5],
      [272, 226.5],
    ])
    // ratio 0.5（90° 指上）：尖 (260, 74)、底边中心 (260, 236)±2.5（水平）
    expectPolygon(needle(0.5), [
      [260, 74],
      [262.5, 236],
      [257.5, 236],
    ])
    // ratio 1（0° 指右）：尖 (410, 224)、底边中心 (248, 224)±2.5
    expectPolygon(needle(1), [
      [410, 224],
      [248, 226.5],
      [248, 221.5],
    ])
    // ratio 0.6792（57.744°）：尖 (340.1, 97.1)、底边中心 (253.6, 234.1)±2.5
    expectPolygon(needle(0.6792), [
      [340.1, 97.1],
      [255.7, 235.5],
      [251.5, 232.8],
    ])
  })

  it('gaugeNeedlePendulum 黄金串（摆锤式长三角：锐利针尖朝轴心、宽底贴刻度带）：四档三点', () => {
    // 组件同参：len=150（r-18，宽底贴近弧带内缘）、halfW=8；三点序 = apex(轴心) → base+perp → base-perp
    // 返回原始数字，断言用 toBeCloseTo 隔离 sin(π) 类浮点噪声
    const needle = (ratio: number): Array<{ x: number; y: number }> => gaugeNeedlePendulum(260, 224, 150, 8, ratio)
    const expectPolygon = (pts: Array<{ x: number; y: number }>, e: Array<[number, number]>): void => {
      expect(pts.length, '摆锤三点').toBe(3)
      pts.forEach((p, i) => {
        expect(p.x, `点 ${i} x`).toBeCloseTo(e[i]![0], 1)
        expect(p.y, `点 ${i} y`).toBeCloseTo(e[i]![1], 1)
      })
    }
    // ratio 0（180° 指左）：apex 轴心、宽底 (110, 224)±8（竖直展开）
    expectPolygon(needle(0), [
      [260, 224],
      [110, 216],
      [110, 232],
    ])
    // ratio 0.5（90° 指上）：宽底 (260, 74)±8（水平展开）
    expectPolygon(needle(0.5), [
      [260, 224],
      [268, 74],
      [252, 74],
    ])
    // ratio 1（0° 指右）：宽底 (410, 224)±8
    expectPolygon(needle(1), [
      [260, 224],
      [410, 232],
      [410, 216],
    ])
    // ratio 0.6792（57.744°）：base = (340.1, 97.1)、perp·8 → (346.8, 101.4) / (333.3, 92.9)
    expectPolygon(needle(0.6792), [
      [260, 224],
      [346.8, 101.4],
      [333.3, 92.9],
    ])
  })

  it('gaugeBandArcs：180° 半圆等分 count 段、段间 gapDeg 间隙（分块刻度带）', () => {
    // count=5、gap=4°：segSpan 36°、双侧各收 2°；段 0 = 极点(178°)→极点(146°)、段 4 = 极点(34°)→极点(2°)
    const arcs = gaugeBandArcs(260, 224, 168, 5, 4)
    expect(arcs.length, '5 块').toBe(5)
    expect(arcs[0]).toBe('M 92.1 218.1 A 168 168 0 0 1 120.7 130.1')
    expect(arcs[4]).toBe('M 399.3 130.1 A 168 168 0 0 1 427.9 218.1')
    // 段弧扫角 34° ≤ 180°：large-arc 恒 0（弧串内含 "0 0 1"）
    for (const d of arcs) expect(d).toContain(' 0 0 1 ')
    // gapDeg=0：首段名义起点精确落在 180°（极点 (92.0, 224.0)），末段终点落在 0°（428.0, 224.0）
    const noGap = gaugeBandArcs(260, 224, 168, 5, 0)
    expect(noGap[0]).toBe('M 92.0 224.0 A 168 168 0 0 1 124.1 125.3')
    expect(noGap[4]).toBe('M 395.9 125.3 A 168 168 0 0 1 428.0 224.0')
    // 段中角 (i+0.5)/count 处被本段覆盖（收口后 from < mid < to）：解析段 0 起终点反推角度区间
    // 段 0（gap 4°）覆盖 ratio [0.0111, 0.1889]，中角 0.1 在内——由 d 首末端点距圆心均 = r 且夹角 34° 佐证
    expect(arcs.length).toBe(noGap.length)
    // 防御：gapDeg 非有限/负值按 0；超大 gap 收敛保证段弧非空（不产出零长弧）
    expect(gaugeBandArcs(260, 224, 168, 5, Number.NaN).length).toBe(5)
    expect(gaugeBandArcs(260, 224, 168, 5, -3).length).toBe(5)
    const huge = gaugeBandArcs(260, 224, 168, 5, 90)
    expect(huge.length).toBe(5)
    for (const d of huge) expect(d.includes('NaN')).toBe(false)
    // 整体内缩：首段起于半间隙（gap 4° → 178°）、末段止于 1−gapRatio/2（2°），不触半圆两端
    const first = arcs[0]!.match(/^M ([\d.]+) ([\d.]+)/)!
    expect(Number(first[1]), '首段起点 x = 极点(178°)').toBeCloseTo(polarPoint(260, 224, 168, 178).x, 1)
    expect(Number(first[2]), '首段起点 y = 极点(178°)').toBeCloseTo(polarPoint(260, 224, 168, 178).y, 1)
    const last = arcs[4]!.match(/ ([\d.]+) ([\d.]+)$/)!
    expect(Number(last[1]), '末段终点 x = 极点(2°)').toBeCloseTo(polarPoint(260, 224, 168, 2).x, 1)
    expect(Number(last[2]), '末段终点 y = 极点(2°)').toBeCloseTo(polarPoint(260, 224, 168, 2).y, 1)
  })

  it('gaugeArcPath span：数值弧跨度重映射进带区内缩区（分块模式）', () => {
    // span {from: 4/180, to: 1−4/180}（分块带区内缩区）+ ratio 0.25：
    // 起点角 = 180 − 4 = 176°（不贴死 180°）、止点角 = 180 − 47 = 133°
    expect(gaugeArcPath(260, 224, 168, 0.25, { from: 4 / 180, to: 1 - 4 / 180 })).toBe(
      'M 92.4 212.3 A 168 168 0 0 1 145.4 101.1',
    )
    // span 显式 {0,1} 与缺省逐字节一致（零漂移）
    expect(gaugeArcPath(260, 224, 168, 1, { from: 0, to: 1 })).toBe('M 92.0 224.0 A 168 168 0 0 1 428.0 224.0')
    expect(gaugeArcPath(260, 224, 168, 1)).toBe('M 92.0 224.0 A 168 168 0 0 1 428.0 224.0')
    // span 下值映射线性不变：0 仍无弧、满值到 span.to（角 4° = 1−gapRatio 处）
    expect(gaugeArcPath(260, 224, 168, 0, { from: 4 / 180, to: 1 - 4 / 180 })).toBe('')
    expect(gaugeArcPath(260, 224, 168, 1, { from: 4 / 180, to: 1 - 4 / 180 })).toBe(
      'M 92.4 212.3 A 168 168 0 0 1 427.6 212.3',
    )
  })

  it('gaugeScaleTicks：4 等分 5 档（min / 25% / 50% / 75% / max）', () => {
    const ticks = gaugeScaleTicks(0, 100)
    expect(ticks.map((t) => t.ratio)).toEqual([0, 0.25, 0.5, 0.75, 1])
    expect(ticks.map((t) => t.value)).toEqual([0, 25, 50, 75, 100])
    const scaled = gaugeScaleTicks(20, 60)
    expect(scaled.map((t) => t.value)).toEqual([20, 30, 40, 50, 60])
  })
})

describe('funnel 几何（纵向梯形层）', () => {
  it('funnelLayerWidths：按 v/max 等比，0 值给最小 2px 可见细条', () => {
    expect(funnelLayerWidths([100, 60, 30], 340)).toEqual([340, 204, 102])
    expect(funnelLayerWidths([100, 0], 340)).toEqual([340, 2])
    expect(funnelLayerWidths([0, 0], 340)).toEqual([2, 2])
  })

  it('funnelLayers：首层顶宽 = 自身宽（限定降序数据：v[0]=max 时即满宽）、末层底宽 = 自身宽；相邻层边界严格衔接', () => {
    const layers = funnelLayers([100, 60, 30], 340, { topY: 20, bottomY: 260, gap: 4 })
    expect(layers.length).toBe(3)
    const layerH = (240 - 2 * 4) / 3
    // 第 0 层（降序首层：v[0]=max → 自身宽 = maxW = 340）
    expect(layers[0]!.topW).toBe(340)
    expect(layers[0]!.bottomW).toBe(204)
    expect(layers[0]!.topY).toBeCloseTo(20, 9)
    expect(layers[0]!.bottomY).toBeCloseTo(20 + layerH, 9)
    // 第 1 层顶宽 = 第 0 层底宽（衔接）
    expect(layers[1]!.topW).toBe(layers[0]!.bottomW)
    expect(layers[1]!.topY).toBeCloseTo(20 + layerH + 4, 9)
    // 末层底宽 = 自身宽
    expect(layers[2]!.bottomW).toBe(102)
    expect(layers[2]!.bottomY).toBeCloseTo(260, 9)
  })

  it('funnelLayers 首层宽失真回归：非降序数据首层顶宽 = 自身宽（不再强制 maxW）', () => {
    // [50,100,30]：widths = [170, 340, 102]，首层顶宽 170（非满宽 340）
    const layers = funnelLayers([50, 100, 30], 340, { topY: 20, bottomY: 260, gap: 4 })
    expect(layers[0]!.topW).toBe(170)
    expect(layers[0]!.bottomW).toBe(340)
    expect(layers[1]!.topW).toBe(340)
    expect(layers[1]!.bottomW).toBe(102)
    expect(layers[2]!.topW).toBe(102)
    // 边界仍严格衔接
    expect(layers[1]!.topW).toBe(layers[0]!.bottomW)
    expect(layers[2]!.topW).toBe(layers[1]!.bottomW)
    // [0,100,0]：首层 0 值 → 顶宽 2px 细条（宽失真修复的边界样本）
    const zeroFirst = funnelLayers([0, 100, 0], 340, { topY: 20, bottomY: 260, gap: 4 })
    expect(zeroFirst[0]!.topW).toBe(2)
    expect(zeroFirst[0]!.bottomW).toBe(340)
    expect(zeroFirst[2]!.bottomW).toBe(2)
  })

  it('funnelLayerWidths / funnelLayers NaN 防御：非有限值按 0 参与（2px 细条）', () => {
    expect(funnelLayerWidths([100, Number.NaN], 340)).toEqual([340, 2])
    expect(funnelLayerWidths([Number.NaN, Number.POSITIVE_INFINITY, 100], 340)).toEqual([2, 2, 340])
    const layers = funnelLayers([Number.NaN, 100], 340, { topY: 20, bottomY: 260, gap: 4 })
    expect(layers[0]!.topW).toBe(2)
    expect(layers[0]!.bottomW).toBe(340)
    expect(layers[1]!.topW).toBe(340)
    expect(layers[1]!.bottomW).toBe(340)
  })

  it('funnelLayers 单层：顶宽 = 底宽 = maxW（矩形段）', () => {
    const layers = funnelLayers([80], 340, { topY: 20, bottomY: 260, gap: 4 })
    expect(layers.length).toBe(1)
    expect(layers[0]!.topW).toBe(340)
    expect(layers[0]!.bottomW).toBe(340)
    expect(layers[0]!.bottomY).toBeCloseTo(260, 9)
  })
})
