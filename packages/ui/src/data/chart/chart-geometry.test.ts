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
  gaugeNeedleLine,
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

  it('gaugeNeedleLine 黄金串（等宽圆头指针线）：四档比例端点', () => {
    // 组件同参：len=138（r-30）、tail=12（轴后尾点）；(x1,y1) 尾 → (x2,y2) 尖
    // 返回原始数字（组件渲染时才 toFixed），断言用 toBeCloseTo 隔离 sin(π) 类浮点噪声
    const needle = (ratio: number): { x1: number; y1: number; x2: number; y2: number } =>
      gaugeNeedleLine(260, 224, 138, 12, ratio)
    const expectLine = (
      line: { x1: number; y1: number; x2: number; y2: number },
      e: [number, number, number, number],
    ): void => {
      expect(line.x1).toBeCloseTo(e[0]!, 1)
      expect(line.y1).toBeCloseTo(e[1]!, 1)
      expect(line.x2).toBeCloseTo(e[2]!, 1)
      expect(line.y2).toBeCloseTo(e[3]!, 1)
    }
    // ratio 0（180° 指左）：尾 (272, 224) → 尖 (122, 224)
    expectLine(needle(0), [272, 224, 122, 224])
    // ratio 0.5（90° 指上）：尾 (260, 236) → 尖 (260, 86)
    expectLine(needle(0.5), [260, 236, 260, 86])
    // ratio 1（0° 指右）：尾 (248, 224) → 尖 (398, 224)
    expectLine(needle(1), [248, 224, 398, 224])
    // ratio 0.6792（57.744°）：尾 (253.6, 234.15) → 尖 (333.7, 107.3)
    expectLine(needle(0.6792), [253.6, 234.15, 333.7, 107.3])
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
