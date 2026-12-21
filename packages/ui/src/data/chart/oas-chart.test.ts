import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale, registerLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import de from '@oas-ui/i18n/de'
import '@oas-ui/i18n'
import { OASConfigProvider } from '../../framework/config-provider/index.js'
import { OASChart } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
const SINGLE = JSON.stringify([
  { label: '一月', value: 10 },
  { label: '二月', value: 20 },
  { label: '三月', value: 15 },
])

const MULTI = JSON.stringify({
  labels: ['一月', '二月', '三月'],
  series: [
    { name: 'A', data: [10, 20, 15] },
    { name: 'B', data: [5, 8, 12] },
  ],
})

function mount(attrs: Record<string, string> = {}): OASChart {
  const el = new OASChart()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 遗留单测原位路径（tooltip portal 流由真浏览器 e2e 覆盖）
  el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function svgOf(el: OASChart): SVGSVGElement {
  return el.shadowRoot!.querySelector('svg')!
}

/** 在 config-provider 子树内挂载 chart（刻度 locale 走就近 provider 注入） */
function mountInProvider(locale: string, attrs: Record<string, string> = {}): OASChart {
  const provider = new OASConfigProvider()
  provider.setAttribute('locale', locale)
  document.body.appendChild(provider)
  const el = new OASChart()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  provider.appendChild(el)
  return el
}

/** 与组件 estimateLabelWidth 同口径的独立复算（用于断言占位） */
function estWidth(s: string): number {
  let w = 0
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0
    if (cp >= 0x2e80) w += 12
    else if (ch === ' ' || ch === '\t') w += 4
    else if (ch === 'M' || ch === 'W' || ch === '@' || ch === '%') w += 12
    else if (ch === 'm' || ch === 'w') w += 10.5
    else if (ch >= 'A' && ch <= 'Z') w += 8.3
    else if (ch >= '0' && ch <= '9') w += 7.4
    else if (ch === '-' || ch === '.' || ch === ':' || ch === '/') w += 4.5
    else w += 6.6
  }
  return w
}

function wrapperOf(el: OASChart): HTMLElement {
  return el.shadowRoot!.querySelector('[part="wrapper"]')!
}

function emptyOf(el: OASChart): HTMLElement {
  return el.shadowRoot!.querySelector('[part="empty"]')!
}

describe('OASChart', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('默认 line 类型渲染折线 SVG（path + 数据点）', () => {
    const el = mount({ data: SINGLE })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('.line-path').length).toBe(1)
    expect(svg.querySelectorAll('.dot').length).toBe(3)
  })

  it('type=bar 渲染柱状 rect', () => {
    const el = mount({ type: 'bar', data: SINGLE })
    expect(svgOf(el).querySelectorAll('.bar').length).toBe(3)
  })

  it('type=pie 渲染扇区 path 且带数值 title', () => {
    const el = mount({ type: 'pie', data: SINGLE })
    const slices = svgOf(el).querySelectorAll('.slice')
    expect(slices.length).toBe(3)
    expect(slices[0]!.querySelector('title')!.textContent).toContain('一月')
  })

  it('type=pie 扇区配色 8 色循环：第 5 类不回落首色（c4），第 9 类才回到 c0', () => {
    const make = (n: number) => {
      const labels = Array.from({ length: n }, (_, i) => `S${i + 1}`)
      return mount({
        type: 'pie',
        data: JSON.stringify({ labels, series: [{ name: 'P', data: labels.map(() => 1) }] }),
      })
    }
    const five = [...svgOf(make(5)).querySelectorAll('.slice')].map((s) => s.getAttribute('class') ?? '')
    expect(five[0]).toContain('c0')
    expect(five[4], '第 5 类使用第 5 个配色（不回落到 c0）').toContain('c4')
    const nine = [...svgOf(make(9)).querySelectorAll('.slice')].map((s) => s.getAttribute('class') ?? '')
    expect(nine[8], '第 9 类回到 c0（8 色循环）').toContain('c0')
    // 深色变体由 token 提供：c4..c7 规则引用 preset text token
    const el = make(1)
    const css = readShadowStyleText(el.shadowRoot!)
    for (const [cls, token] of [
      ['c4', '--oas-preset-purple-text'],
      ['c5', '--oas-preset-cyan-text'],
      ['c6', '--oas-preset-magenta-text'],
      ['c7', '--oas-preset-geekblue-text'],
    ] as const) {
      expect(css).toContain(`.${cls} { color: var(${token}); }`)
    }
  })

  it('type=area 渲染面积图：折线 + 填充 path（填充闭合到基线）', () => {
    const el = mount({ type: 'area', data: SINGLE })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('.line-path').length).toBe(1)
    expect(svg.querySelectorAll('.dot').length).toBe(3)
    const d = svg.querySelector('.area-path')!.getAttribute('d')!
    expect(d.startsWith('M')).toBe(true)
    // 基线 y = PAD.t + plotH = 16 + 234 = 250，填充必须闭合到基线
    expect(d).toContain('250.0')
    expect(d.endsWith('Z')).toBe(true)
  })

  it('type=area smooth：折线 path 收尾到最后数据点（不与末点脱节）', () => {
    const el = mount({ type: 'area', options: '{"smooth":true}', data: MULTI })
    const svg = svgOf(el)
    const dots = [...svg.querySelectorAll('.dot')]
    const lastDot = dots[dots.length - 1]! // 末系列末点
    const lx = lastDot.getAttribute('cx')!
    const ly = lastDot.getAttribute('cy')!
    const d = svg.querySelectorAll('.line-path')[1]!.getAttribute('d')!
    // path 末尾必须含末点坐标（收尾段连接末点），不得脱节
    expect(d).toContain(lx)
    expect(d).toContain(ly)
  })

  // 缺陷回归：中点二次贝塞尔（midpoint smoothing）曲线在点间中点穿过、不过数据点致 dot 偏离。
  // smooth 改用 Catmull-Rom 转三次贝塞尔，曲线经过每个数据点（ECharts/Chart.js 同模式）
  it('type=line smooth：曲线经过每个数据点（dot 落在线上）', () => {
    const el = mount({ type: 'line', options: '{"smooth":true}', data: MULTI })
    const svg = svgOf(el)
    const d = svg.querySelectorAll('.line-path')[1]!.getAttribute('d')!
    // Catmull-Rom 转三次贝塞尔：path 用 C 命令（中点法是 Q，曲线不过点致 dot 偏离）
    expect(d, 'smooth 应用三次贝塞尔（C）而非中点法（Q）').toContain(' C ')
    const dots = [...svg.querySelectorAll('.dot')].slice(3) // 系列 B 的 3 个数据点
    for (const dot of dots) {
      const xy = `${dot.getAttribute('cx')} ${dot.getAttribute('cy')}`
      expect(d, `曲线应经过数据点 (${xy})`).toContain(xy)
    }
  })

  it('type=area 默认无渐变：无 linearGradient，填充走 swatch 半透明', () => {
    const el = mount({ type: 'area', data: SINGLE })
    const svg = svgOf(el)
    expect(svg.querySelector('linearGradient')).toBeNull()
    expect(svg.querySelector('.area-path')!.getAttribute('style')).toBeNull()
  })

  it('type=area options.gradient=true：填充用垂直渐变（顶部系列色→底部透明）', () => {
    const el = mount({ type: 'area', options: '{"gradient":true}', data: MULTI })
    const svg = svgOf(el)
    const grads = svg.querySelectorAll('linearGradient')
    expect(grads.length).toBe(2) // 每系列一个
    const area = svg.querySelectorAll('.area-path')[0]!
    expect(area.getAttribute('style')).toMatch(/fill:\s*url\(#oas-chart-ag-\d+\)/)
    const stops = grads[0]!.querySelectorAll('stop')
    expect(stops.length).toBe(2)
    expect(stops[0]!.getAttribute('stop-opacity')).toBe('0.35') // 顶实
    expect(stops[1]!.getAttribute('stop-opacity')).toBe('0') // 底透明
  })

  it('type=donut 渲染镂空扇区（内弧半径小于外弧半径）', () => {
    const el = mount({ type: 'donut', data: SINGLE })
    const slices = svgOf(el).querySelectorAll('.slice')
    expect(slices.length).toBe(3)
    const d = slices[0]!.getAttribute('d')!
    const radii = [...d.matchAll(/A ([\d.]+) ([\d.]+)/g)].map((m) => Number(m[1]))
    expect(radii.length).toBe(2)
    expect(radii[0]!).toBe(116) // 外半径 = min(520,280)/2 - 24
    expect(radii[1]!).toBeCloseTo(71.92, 2) // 内半径 = 0.62 × 外半径
    expect(radii[1]!).toBeLessThan(radii[0]!)
  })

  it('type=polar-area 渲染等角扇区：扇区数 = 分类数，title 带数值（半径编码不显示占比）', () => {
    const el = mount({ type: 'polar-area', data: SINGLE })
    const slices = svgOf(el).querySelectorAll('.slice')
    expect(slices.length).toBe(3)
    expect(slices[0]!.querySelector('title')!.textContent).toBe('一月: 10')
    // 半径编码（玫瑰图）≠ 占比心智：title 不含百分比
    expect(slices[0]!.querySelector('title')!.textContent).not.toContain('%')
  })

  it('type=polar-area 半径随值线性缩放（最大值满半径）', () => {
    const el = mount({
      type: 'polar-area',
      data: JSON.stringify({ labels: ['a', 'b', 'c'], series: [{ name: 'S', data: [10, 20, 30] }] }),
    })
    const slices = svgOf(el).querySelectorAll('.slice')
    const radii = [...slices].map((s) => {
      const m = s.getAttribute('d')!.match(/A ([\d.]+) /)!
      return Number(m[1])
    })
    // 值 10/20/30 → 半径比 1:2:3（最大值满半径）
    expect(radii[2]! / radii[0]!).toBeCloseTo(3, 1)
    expect(radii[1]! / radii[0]!).toBeCloseTo(2, 1)
  })

  it('type=polar-area 等角：每扇区弧跨度相同（= 360/n）', () => {
    const el = mount({ type: 'polar-area', data: SINGLE })
    const slices = [...svgOf(el).querySelectorAll('.slice')]
    // 扇区 path：M cx cy L x1 y1 A r r 0 f 1 x2 y2 Z——由 L 与 A 端点反解起止角
    const spans = slices.map((s) => {
      const d = s.getAttribute('d')!
      const m = d.match(/^M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) A [\d.]+ [\d.]+ \d \d 1 ([\d.]+) ([\d.]+) Z$/)!
      const cx = Number(m[1])
      const cy = Number(m[2])
      const a1 = (Math.atan2(Number(m[4]) - cy, Number(m[3]) - cx) * 180) / Math.PI
      const a2 = (Math.atan2(Number(m[6]) - cy, Number(m[5]) - cx) * 180) / Math.PI
      return (a2 - a1 + 360) % 360
    })
    for (const span of spans) expect(span).toBeCloseTo(120, 0) // 360/3
  })

  it('type=polar-area 值为 0 的扇区不抛错、title 正确', () => {
    const el = mount({
      type: 'polar-area',
      data: JSON.stringify({ labels: ['a', 'b'], series: [{ name: 'S', data: [5, 0] }] }),
    })
    const slices = svgOf(el).querySelectorAll('.slice')
    expect(slices.length).toBe(2)
    expect(slices[1]!.querySelector('title')!.textContent).toBe('b: 0')
  })

  // 缺陷回归：单分类时整圆 arc 起止点重合（M cx cy L x1 y1 A r r 0 1 1 x1 y1），SVG 规范省略该 arc，
  // 扇区退化为一条半径线（getBBox 宽 0）。改用 <circle> 才画得出整圆。
  it('type=polar-area 单分类：渲染整圆扇区（非退化弧线）', () => {
    const el = mount({
      type: 'polar-area',
      data: JSON.stringify({ labels: ['东'], series: [{ name: 'S', data: [5] }] }),
    })
    const slices = svgOf(el).querySelectorAll('.slice')
    expect(slices.length).toBe(1)
    const slice = slices[0]!
    expect(slice.tagName.toLowerCase()).toBe('circle')
    expect(Number(slice.getAttribute('r'))).toBeCloseTo(116, 1)
    expect(slice.querySelector('title')!.textContent).toBe('东: 5')
  })

  it('type=radar 渲染径向网格 + 维度轴线 + 系列多边形与顶点 title', () => {
    const el = mount({
      type: 'radar',
      data: JSON.stringify({
        labels: ['速度', '稳定', '续航'],
        series: [
          { name: 'A', data: [80, 92, 75] },
          { name: 'B', data: [90, 70, 82] },
        ],
      }),
    })
    const svg = svgOf(el)
    // 同心网格环（默认 polygon，不含中心点）：4 层
    expect(svg.querySelectorAll('polygon.grid-ring').length).toBe(4)
    // 维度轴线 = 维度数
    expect(svg.querySelectorAll('line.radar-axis').length).toBe(3)
    // 每系列一个填充多边形 + 一个描边多边形
    expect(svg.querySelectorAll('.radar-area').length).toBe(2)
    expect(svg.querySelectorAll('path.radar-line').length).toBe(2)
    // 顶点数据点 = 维度 × 系列，title 为「维度: 值」
    const dots = svg.querySelectorAll('circle.dot')
    expect(dots.length).toBe(6)
    expect(dots[0]!.querySelector('title')!.textContent).toBe('速度: 80')
    // 图例复用（多系列）
    const legend = el.shadowRoot!.querySelector('[part="legend"]')!
    expect(legend.hasAttribute('hidden')).toBe(false)
    expect(legend.textContent).toContain('A')
  })

  it('type=radar options.max 全局量程：值为 max 一半的顶点落在半径中点', () => {
    const el = mount({
      type: 'radar',
      options: '{"max":100}',
      data: JSON.stringify({ labels: ['甲', '乙'], series: [{ name: 'S', data: [50, 100] }] }),
    })
    const dots = [...svgOf(el).querySelectorAll('circle.dot')]
    // 顶轴（-90°）维度「甲」值 50/max100 → 顶点在中心正上方半个半径处；「乙」值 100 在正下方满半径（双维度等角 180°）
    const cy = 140
    const r = Math.min(520, 280) / 2 - 40
    const y0 = Number(dots[0]!.getAttribute('cy'))
    const y1 = Number(dots[1]!.getAttribute('cy'))
    expect(cy - y0).toBeCloseTo(r / 2, 0)
    expect(y1 - cy).toBeCloseTo(r, 0)
  })

  it('type=radar 缺省量程走 nice 序列：顶格 90 → 100（契约接受的顶格放大）', () => {
    const el = mount({
      type: 'radar',
      data: JSON.stringify({ labels: ['甲', '乙'], series: [{ name: 'S', data: [50, 90] }] }),
    })
    const dots = [...svgOf(el).querySelectorAll('circle.dot')]
    const cy = 140
    const r = Math.min(520, 280) / 2 - 40
    // 旧契约：niceTicks step = ceil(90/4)=23，量程顶 92。新契约步长序列仅
    // 1/2/2.5/5/10×10^n：90/4=22.5 → 25，量程顶 100（brief 明确接受 90→100）。
    // 顶点按 值/100 线性落半径：「甲」在顶轴（-90°），「乙」在正下方（90°，双维 180°）。
    expect(cy - Number(dots[0]!.getAttribute('cy'))).toBeCloseTo(r * (50 / 100), 0)
    expect(Math.abs(Number(dots[1]!.getAttribute('cy')) - cy)).toBeCloseTo(r * (90 / 100), 0)
    // 刻度值随新顶格：25/50/75/100（旧为 23/46/69/92）
    expect([...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual([
      '25',
      '50',
      '75',
      '100',
    ])
  })

  // 缺陷回归：options.max 非 4 倍数时 step 为小数，此前 Math.round 会产出重复/失真刻度
  // （max=10 → step 2.5 → 1/3/5/8/10），改用保留小数的格式化。
  it('type=radar options.max 非 4 倍数：刻度值保留小数（无重复刻度）', () => {
    const el = mount({
      type: 'radar',
      options: '{"max":10}',
      data: JSON.stringify({ labels: ['甲', '乙', '丙'], series: [{ name: 'S', data: [5, 8, 3] }] }),
    })
    const ticks = [...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent)
    expect(ticks).toEqual(['2.5', '5', '7.5', '10'])
  })

  // 小数刻度（Task 8A）：nice 步长序列仅 1/2/2.5/5/10×10^n，标签精度随步长动态化。
  it('type=line 小数量程 0.01：y 轴步长 0.0025、标签保留四位小数，数据顶到轴顶', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify([
        { label: 'a', value: 0.0025 },
        { label: 'b', value: 0.01 },
      ]),
    })
    const svg = svgOf(el)
    const labels = [...svg.querySelectorAll('text.axis-text')]
    expect(labels.map((t) => t.textContent)).toEqual(['0', '0.0025', '0.005', '0.0075', '0.01'])
    // 0.01 值顶到 PAD.t（旧契约步长 ceil(0.01/4)=1、量程顶 4，数据全压底）
    const dots = [...svg.querySelectorAll('circle.dot')]
    expect(Number(dots[1]!.getAttribute('cy'))).toBeCloseTo(16, 0)
  })

  it('type=bar 小数量程 0.2：y 轴步长 0.05、标签为小数（不再整步抬到 4）', () => {
    const el = mount({
      type: 'bar',
      data: JSON.stringify([
        { label: 'a', value: 0.05 },
        { label: 'b', value: 0.2 },
      ]),
    })
    const labels = [...svgOf(el).querySelectorAll('text.axis-text')]
    expect(labels.map((t) => t.textContent)).toEqual(['0', '0.05', '0.1', '0.15', '0.2'])
  })

  it('顶格契约：raw max 90 → 100（nice 步长 25），数据不再按 92 落位', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify([
        { label: 'a', value: 50 },
        { label: 'b', value: 90 },
      ]),
    })
    const svg = svgOf(el)
    expect([...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual([
      '0',
      '25',
      '50',
      '75',
      '100',
    ])
    const dots = [...svg.querySelectorAll('circle.dot')]
    // 90/100 × 234 → y = 16 + 23.4 = 39.4（约）；旧 92 量程为 41.2
    expect(Number(dots[1]!.getAttribute('cy'))).toBeCloseTo(16 + 234 - (90 / 100) * 234, 0)
  })

  it('浮点噪声：0.3 量程 → 0.1 步长，标签不出现 0.30000000000000004', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify([
        { label: 'a', value: 0.1 },
        { label: 'b', value: 0.3 },
      ]),
    })
    const labels = [...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent ?? '')
    expect(labels).toEqual(['0', '0.1', '0.2', '0.3', '0.4'])
    expect(labels.some((l) => l.includes('0000000'))).toBe(false)
  })

  it('科学计数：大步长量程用紧凑科学计数标签', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify([
        { label: 'a', value: 2.5e8 },
        { label: 'b', value: 1e9 },
      ]),
    })
    const svg = svgOf(el)
    expect([...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual([
      '0',
      '2.5E8',
      '5E8',
      '7.5E8',
      '1E9',
    ])
    const dots = [...svg.querySelectorAll('circle.dot')]
    expect(Number(dots[1]!.getAttribute('cy'))).toBeCloseTo(16, 0)
  })

  it('科学计数：极小小步长（<1e-4）同样紧凑，避免 0.00001 撑爆标签列', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify([
        { label: 'a', value: 1e-5 },
        { label: 'b', value: 4e-5 },
      ]),
    })
    expect([...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual([
      '0',
      '1E-5',
      '2E-5',
      '3E-5',
      '4E-5',
    ])
  })

  // 宽度断言是「估算模型」自校验（不依赖真实字体度量）；真实裁切由
  // qa-regression/chart.spec.ts 的 getBBox 在 Chromium/Firefox 双引擎覆盖。
  it('标签按需留白（估算模型）：左侧小数刻度按标签宽度扩 padL', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify([
        { label: 'a', value: 0.0025 },
        { label: 'b', value: 0.01 },
      ]),
    })
    const svg = svgOf(el)
    const ticks = [...svg.querySelectorAll('text.axis-text')] as SVGTextElement[]
    // 0.0025 估算宽 41.5 > 旧固定左留白可容纳的 34，必须按需扩展
    for (const t of ticks) {
      const left = Number(t.getAttribute('x')) - estWidth(t.textContent ?? '')
      expect(left, `估算模型：刻度 ${t.textContent} 左缘不越出 viewBox`).toBeGreaterThanOrEqual(0)
    }
    // 网格线随 padL 右移（x1 不再是固定 42），右缘仍为单轴 508
    for (const line of svg.querySelectorAll('line.axis-line')) {
      expect(Number(line.getAttribute('x1'))).toBeGreaterThan(42)
      expect(Number(line.getAttribute('x2'))).toBe(508)
    }
  })

  it('双轴小数刻度（估算模型）：左右轴各自动态精度，右轴按标签宽度留白', () => {
    const el = mount({
      type: 'line',
      options: '{"yAxis":[{"name":"L"},{"name":"R"}]}',
      data: JSON.stringify({
        labels: ['a'],
        series: [
          { name: 'A', data: [0.2] },
          { name: 'B', data: [0.01], yAxisIndex: 1 },
        ],
      }),
    })
    const svg = svgOf(el)
    const texts = [...svg.querySelectorAll('text.axis-text')] as SVGTextElement[]
    const left = texts.filter((t) => t.getAttribute('text-anchor') === 'end')
    const right = texts.filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(left.map((t) => t.textContent)).toEqual(['0', '0.05', '0.1', '0.15', '0.2'])
    expect(right.map((t) => t.textContent)).toEqual(['0', '0.0025', '0.005', '0.0075', '0.01'])
    for (const t of right) {
      const edge = Number(t.getAttribute('x')) + estWidth(t.textContent ?? '')
      expect(edge, `估算模型：右轴刻度 ${t.textContent} 右缘不越出 viewBox`).toBeLessThanOrEqual(520)
    }
    // 右轴留白按 0.0075 标签宽（41.5）+ 间距 + 余量扩展；网格右缘随之左移
    for (const line of svg.querySelectorAll('line.axis-line')) {
      expect(Number(line.getAttribute('x2'))).toBeLessThan(478)
    }
  })

  it('type=radar options.max 小数量程：刻度按动态精度保留四位小数', () => {
    const el = mount({
      type: 'radar',
      options: '{"max":0.01}',
      data: JSON.stringify({ labels: ['甲', '乙', '丙'], series: [{ name: 'S', data: [0.005, 0.008, 0.003] }] }),
    })
    expect([...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual([
      '0.0025',
      '0.005',
      '0.0075',
      '0.01',
    ])
  })

  it('provider locale=de-DE：刻度小数分隔符为逗号（0,05），与默认 locale 可区分', () => {
    const el = mountInProvider('de-DE', {
      type: 'bar',
      data: JSON.stringify([{ label: 'a', value: 0.2 }]),
    })
    expect([...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual([
      '0',
      '0,05',
      '0,1',
      '0,15',
      '0,2',
    ])
  })

  // 回归：非法 BCP-47 locale（自定义名 / 非 ASCII）曾被原样直传 Intl.NumberFormat 抛 RangeError，
  // 异常从 Chart.update 冒出 → 整图空白；现生效 locale 走统一校验链（shared/element-locale），
  // 非法标签安全回落，图表照常渲染。（zh_CN 下划线写法已按库统一契约归一为 zh-CN，不再属非法）
  it.each(['custom-locale', '中文-locale'])('provider locale=%s（非法）：刻度回退 default，图表仍渲染', (locale) => {
    const el = mountInProvider(locale, {
      type: 'bar',
      data: JSON.stringify([{ label: 'a', value: 0.2 }]),
    })
    expect(svgOf(el).querySelectorAll('rect.bar').length).toBe(1)
    const labels = [...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent ?? '')
    expect(labels).toHaveLength(5)
    expect(
      labels.some((l) => /0[.,]05/.test(l)),
      `刻度仍可读：${labels.join('|')}`,
    ).toBe(true)
  })

  it('type=radar options.max 非有限（Infinity / NaN）：normalize 丢弃并回退 nice 序列', () => {
    for (const max of [Number.POSITIVE_INFINITY, Number.NaN]) {
      const el = mount({
        type: 'radar',
        data: JSON.stringify({ labels: ['甲', '乙'], series: [{ name: 'S', data: [50, 90] }] }),
      })
      el.options = { max }
      const svg = svgOf(el)
      expect([...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual(['25', '50', '75', '100'])
      for (const dot of svg.querySelectorAll('circle.dot')) {
        expect(Number.isFinite(Number(dot.getAttribute('cy')))).toBe(true)
      }
    }
  })

  it('type=radar radarShape=circle：网格换同心圆（无 polygon 网格）', () => {
    const el = mount({
      type: 'radar',
      options: '{"radarShape":"circle"}',
      data: JSON.stringify({ labels: ['甲', '乙', '丙'], series: [{ name: 'S', data: [1, 2, 3] }] }),
    })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('circle.grid-ring').length).toBe(4)
    expect(svg.querySelector('polygon.grid-ring')).toBeNull()
  })

  it('type=radar 维度名在顶点外侧（每维度一个 text）', () => {
    const el = mount({
      type: 'radar',
      data: JSON.stringify({ labels: ['甲', '乙', '丙'], series: [{ name: 'S', data: [1, 2, 3] }] }),
    })
    const texts = [...svgOf(el).querySelectorAll('text.axis-label')]
    expect(texts.map((t) => t.textContent)).toEqual(['甲', '乙', '丙'])
  })

  it('X 轴标签密集时按可用宽度自动抽稀（36 个日标签不再重叠）', () => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const el = mount({
      type: 'line',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] }),
    })
    const xs = [...svgOf(el).querySelectorAll('text.axis-label')].map((t) => Number(t.getAttribute('x')))
    expect(xs.length).toBeGreaterThanOrEqual(2)
    expect(xs.length).toBeLessThan(36)
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(30)
  })

  it('X 轴边缘标签仅在越出 viewBox 时内对齐：短标签首端保持居中、末端 end（不被裁切）', () => {
    const el = mount({ type: 'line', data: SINGLE }) // 一月/二月/三月，首末点贴绘图区边缘
    const texts = [...svgOf(el).querySelectorAll('text.axis-label')] as SVGTextElement[]
    expect(texts[0]!.getAttribute('style') ?? '', '首标签未越出 viewBox，保持居中').toBe('')
    expect(texts[texts.length - 1]!.getAttribute('style') ?? '', '末标签右缘越过 viewBox → end').toContain(
      'text-anchor:end',
    )
    expect(texts[1]!.getAttribute('style') ?? '', '中间标签保持居中').toBe('')
    // 估算边界：首标签左缘 ≥ 0、末标签右缘 ≤ 520（viewBox 内）
    const maxW = Math.max(...['一月', '二月', '三月'].map(estWidth))
    const xs = texts.map((t) => Number(t.getAttribute('x')))
    expect(xs[0]! - maxW / 2).toBeGreaterThanOrEqual(0)
    expect(xs[2]!).toBeLessThanOrEqual(520)
  })

  it('密集水平标签贴边对齐后不与相邻标签叠字（末端剔除相撞项）', () => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const el = mount({
      type: 'line',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] }),
    })
    const texts = [...svgOf(el).querySelectorAll('text.axis-label')] as SVGTextElement[]
    const bounds = texts.map((t) => {
      const x = Number(t.getAttribute('x'))
      const w = estWidth(t.textContent ?? '')
      const style = t.getAttribute('style') ?? ''
      return style.includes('start') ? [x, x + w] : style.includes('end') ? [x - w, x] : [x - w / 2, x + w / 2]
    })
    for (let i = 1; i < bounds.length; i++) {
      expect(bounds[i]![0]!, `第 ${i} 个标签左缘不压前一个右缘`).toBeGreaterThanOrEqual(bounds[i - 1]![1]! - 0.5)
    }
    expect(texts.length, '仍按宽度抽稀').toBeLessThan(36)
    expect(texts[texts.length - 1]!.getAttribute('style') ?? '').toContain('text-anchor:end')
    expect(bounds[bounds.length - 1]![1]!, '末标签右缘不越出 viewBox').toBeLessThanOrEqual(520)
  })

  it('柱状图密集标签：居中/端点对齐后按自身宽度避让，不与相邻标签叠字', () => {
    const labels = Array.from({ length: 20 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const el = mount({
      type: 'bar',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] }),
    })
    const texts = [...svgOf(el).querySelectorAll('text.axis-label')] as SVGTextElement[]
    const bounds = texts.map((t) => {
      const x = Number(t.getAttribute('x'))
      const w = estWidth(t.textContent ?? '')
      const style = t.getAttribute('style') ?? ''
      return style.includes('start') ? [x, x + w] : style.includes('end') ? [x - w, x] : [x - w / 2, x + w / 2]
    })
    for (let i = 1; i < bounds.length; i++) {
      expect(bounds[i]![0]!, `柱状第 ${i} 个标签不叠前一个`).toBeGreaterThanOrEqual(bounds[i - 1]![1]! - 0.5)
    }
    expect(texts.length, '仍按宽度抽稀').toBeLessThan(20)
    expect(texts.length, '不因端点避让被过度剔除').toBeGreaterThanOrEqual(5)
    // 柱状标签不应被推到相邻柱上：首标签仍是 band 中心（未越出 viewBox 时保持 middle）
    expect(texts[0]!.getAttribute('style') ?? '').toBe('')
  })

  it('混合宽度标签：首端长标签参与渲染且与相邻标签不叠字', () => {
    const labels = Array.from({ length: 36 }, (_, i) => String(i + 1))
    labels[0] = 'September 2026'
    const el = mount({
      type: 'line',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] }),
    })
    const texts = [...svgOf(el).querySelectorAll('text.axis-label')] as SVGTextElement[]
    const bounds = texts.map((t) => {
      const x = Number(t.getAttribute('x'))
      const w = estWidth(t.textContent ?? '')
      const style = t.getAttribute('style') ?? ''
      return style.includes('start') ? [x, x + w] : style.includes('end') ? [x - w, x] : [x - w / 2, x + w / 2]
    })
    for (let i = 1; i < bounds.length; i++) {
      expect(bounds[i]![0]!, `混合宽度第 ${i} 个标签不叠前一个`).toBeGreaterThanOrEqual(bounds[i - 1]![1]! - 0.5)
    }
    expect(
      texts.some((t) => t.textContent === 'September 2026'),
      '长标签不能被静默丢掉',
    ).toBe(true)
    expect(texts.length, '仍抽稀').toBeLessThan(36)
  })

  it('X 轴标签不密集时全量渲染（不抽稀）', () => {
    const el = mount({ type: 'line', data: MULTI })
    expect(svgOf(el).querySelectorAll('text.axis-label').length).toBe(3)
  })

  it('xLabelRotate=45：标签加 rotate 变换并左锚（列首在刻度下、向右下倾斜）', () => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const el = mount({
      type: 'line',
      options: '{"xLabelRotate":45}',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] }),
    })
    const texts = [...svgOf(el).querySelectorAll('text.axis-label')]
    expect(texts.length, '按旋转后包围盒宽度抽稀后 12 个刻度').toBe(12)
    for (const t of texts) {
      expect(t.getAttribute('transform') ?? '').toMatch(/^rotate\(45 /)
      expect(t.getAttribute('style')).toContain('text-anchor:start')
    }
    // 旋转后仍按「旋转后包围盒宽度」抽稀兜底：33×cos45 + 12×sin45 = 31.8（+ 间隙）
    const xs = texts.map((t) => Number(t.getAttribute('x')))
    expect(xs.length).toBeLessThan(36)
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(31)
  })

  it('xLabelRotate=90：竖排标签横向仅占一个字高，同数据下渲染数显著多于默认抽稀', () => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const mk = (options: string) =>
      mount({
        type: 'line',
        options,
        data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] }),
      })
    const flat = svgOf(mk('{}')).querySelectorAll('text.axis-label').length
    const rot = mk('{"xLabelRotate":90}')
    const texts = [...svgOf(rot).querySelectorAll('text.axis-label')]
    expect(texts.length).toBeGreaterThan(flat)
    for (const t of texts) expect(t.getAttribute('transform') ?? '').toMatch(/^rotate\(90 /)
    // 竖排不掉字：每个分类留一个标签时也不重叠（footprint ≈ 12 ≤ 相邻间距）
    const xs = texts.map((t) => Number(t.getAttribute('x')))
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(12)
  })

  it('xLabelRotate 旋转时给标签腾出底部留白（绘图区上移、不越出 viewBox）', () => {
    const labels = Array.from({ length: 36 }, (_, i) => `09-${String(i + 1).padStart(2, '0')}`)
    const data = JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i) }] })
    const baselineY = (options: string): number => {
      const svg = svgOf(mount({ type: 'line', options, data }))
      const lines = [...svg.querySelectorAll('line.axis-line')]
      return Math.max(...lines.map((l) => Number(l.getAttribute('y1'))))
    }
    const flatLine = baselineY('{}') // 基线=最下一条网格线 y = PAD.t + plotH
    const rotLine = baselineY('{"xLabelRotate":45}')
    expect(rotLine).toBeLessThan(flatLine) // 绘图区变矮（底留白变大）
    const labelsY = [
      ...svgOf(mount({ type: 'line', options: '{"xLabelRotate":45}', data })).querySelectorAll('text.axis-label'),
    ].map((t) => Number(t.getAttribute('y')))
    // 标签基线落在基线之下，且旋转后文字底不会越出 viewBox 高度 280
    const rad = Math.PI / 4
    const maxDrop = Math.max(...labels.map((s) => [...s].length)) * 6.6 * Math.sin(rad)
    expect(Math.max(...labelsY) + maxDrop).toBeLessThan(280)
  })

  it('xLabelRotate 非法/越界值：非数字按 0（无 transform），超范围夹到 0–90', () => {
    const labels = ['a', 'b', 'c']
    const data = JSON.stringify({ labels, series: [{ name: 'S', data: [1, 2, 3] }] })
    const transformOf = (options: string): (string | null)[] =>
      [...svgOf(mount({ type: 'line', options, data })).querySelectorAll('text.axis-label')].map((t) =>
        t.getAttribute('transform'),
      )
    for (const bad of ['{}', '{"xLabelRotate":"45"}', '{"xLabelRotate":-10}', '{"xLabelRotate":null}']) {
      expect(transformOf(bad), bad).toEqual([null, null, null])
    }
    expect(transformOf('{"xLabelRotate":200}')[0] ?? '').toMatch(/^rotate\(90 /)
  })

  it('type=radar aria-label 缺省走 i18n（雷达图）', () => {
    const el = mount({ type: 'radar', data: SINGLE })
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('雷达图')
  })

  it('type=bar 双轴：右轴刻度贴右缘（anchor start）、网格右缘扩到 478、右刻度数与左轴同（alignTicks）', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"销量"},{"name":"增长率"}]}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [5, 10], yAxisIndex: 1 },
        ],
      }),
    })
    const svg = svgOf(el)
    // 左轴 raw max 100 → nice 序列 step 25 / top 100；右轴 raw max 10 → 以主轴档数（4 段）为锚
    // 共用同一 nice 序列：10/4=2.5 正落在序列档，step 2.5 / top 10（旧 ceil 口径为 step 3 / top 12）。
    // 契约明确接受右轴 10 → 10：数据 10 顶到轴顶，不再留 2 格空量程。
    const texts = [...svg.querySelectorAll('text.axis-text')]
    const left = texts.filter((t) => t.getAttribute('text-anchor') === 'end')
    const right = texts.filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(left.map((t) => t.textContent)).toEqual(['0', '25', '50', '75', '100'])
    expect(right.map((t) => t.textContent)).toEqual(['0', '2.5', '5', '7.5', '10'])
    // 右轴刻度贴右缘（x = W - 42 + 8 = 486）
    for (const t of right) expect(Number(t.getAttribute('x'))).toBe(486)
    // 网格右缘扩到双轴 padR（x2 = 520 - 42 = 478；单轴是 508）
    for (const line of svg.querySelectorAll('line.axis-line')) expect(Number(line.getAttribute('x2'))).toBe(478)
  })

  it('双轴轴名渲染在轴顶（左轴名靠轴起、右轴名贴右缘收）', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"销量"},{"name":"增长率"}]}',
      data: JSON.stringify({
        labels: ['a'],
        series: [
          { name: 'A', data: [50] },
          { name: 'B', data: [5], yAxisIndex: 1 },
        ],
      }),
    })
    const names = [...svgOf(el).querySelectorAll('text.axis-name')]
    expect(names.map((t) => t.textContent)).toEqual(['销量', '增长率'])
    expect(Number(names[0]!.getAttribute('x'))).toBe(42)
    expect(Number(names[1]!.getAttribute('x'))).toBe(478)
    expect(names[0]!.getAttribute('text-anchor')).toBe('start')
    expect(names[1]!.getAttribute('text-anchor')).toBe('end')
  })

  it('series.yAxisIndex=1 按右轴比例落位（bar 高度用右轴量程）', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"L"},{"name":"R"}]}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [5, 10], yAxisIndex: 1 },
        ],
      }),
    })
    const bars = [...svgOf(el).querySelectorAll('rect.bar')]
    const plotH = 234
    // 左轴量程 100：A 值 100 满高；右轴量程 10（2.5×4）：B 值 10 → 满高（旧量程 12 时为 10/12×234）
    expect(Number(bars[1]!.getAttribute('y'))).toBeCloseTo(16, 0) // A 值 100 → 顶到 PAD.t
    expect(Number(bars[3]!.getAttribute('height'))).toBeCloseTo((10 / 10) * plotH, 0)
    expect(Number(bars[3]!.getAttribute('y'))).toBeCloseTo(16, 0) // B 值 10 同样顶到 PAD.t
    // 对照：若误用左轴量程 100，高度会是 10/100×234=23.4——明显不同
    expect(Number(bars[3]!.getAttribute('height'))).toBeGreaterThan(100)
  })

  it('type=line 双轴：右轴系列的点按右轴量程落 y', () => {
    const el = mount({
      type: 'line',
      options: '{"yAxis":[{"name":"L"},{"name":"R"}]}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [5, 10], yAxisIndex: 1 },
        ],
      }),
    })
    const dots = [...svgOf(el).querySelectorAll('circle.dot')]
    // B 值 10（右轴量程 10，新契约 10→10）→ y = 16 + 234 - 10/10×234 = 16；
    // 若误用左轴（量程 100）→ y = 230.6；旧右轴量程 12 时为 155。
    expect(Number(dots[3]!.getAttribute('cy'))).toBeCloseTo(16 + 234 - (10 / 10) * 234, 0)
  })

  it('缺省单轴：无右轴刻度、网格右缘 508（行为不变）', () => {
    const el = mount({ type: 'bar', data: MULTI })
    const svg = svgOf(el)
    const right = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(right.length).toBe(0)
    for (const line of svg.querySelectorAll('line.axis-line')) expect(Number(line.getAttribute('x2'))).toBe(508)
  })

  it('yAxis 只有一项（无右轴）不启用双轴；yAxisIndex 非法值归 0（并入左轴量程）', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"L"}]}',
      data: JSON.stringify({
        labels: ['a'],
        series: [
          { name: 'A', data: [50] },
          { name: 'B', data: [200], yAxisIndex: 2 },
        ],
      }),
    })
    const svg = svgOf(el)
    // 无右轴刻度
    const right = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(right.length).toBe(0)
    // yAxisIndex=2 归 0：左轴量程并入 B(200) → step 50 top 200
    const left = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'end')
    expect(left.map((t) => t.textContent)).toEqual(['0', '50', '100', '150', '200'])
  })

  // 缺陷回归：PRD 声明 yAxis[i].name 可选，但此前 normalizeOptions 要求 name 为字符串，
  // yAxis:[{},{}] 被整体丢弃 → 双轴未启用。现条目存在即占位（无名轴）。
  it('options.yAxis 轴名可选：[{},{}] 也启用双轴（无名轴不渲染轴名）', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{},{}]}',
      data: JSON.stringify({
        labels: ['a'],
        series: [
          { name: 'A', data: [50] },
          { name: 'B', data: [5], yAxisIndex: 1 },
        ],
      }),
    })
    const svg = svgOf(el)
    const right = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(right.length).toBe(5)
    expect(svg.querySelectorAll('text.axis-name').length).toBe(0)
  })

  // 缺陷回归（review 定向）：仅声明 options.yAxis 双项但无任何系列 yAxisIndex:1 绑定时，
  // 此前仍渲染右轴——maxForAxis(1)=0 产出 5 个 0 刻度的假轴。改为不渲染未绑定右轴（含轴名）。
  it('声明右轴但无系列绑定：不渲染右轴刻度与轴名（按单轴渲染，网格右缘 508）', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"销量"},{"name":"增长率"}]}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [20, 30] }, // 无 yAxisIndex → 全在左轴
        ],
      }),
    })
    const svg = svgOf(el)
    // 无右轴刻度（anchor=start 仅右轴使用）
    const right = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(right.length).toBe(0)
    // 无轴名（含声明的左/右 name——单轴路径不渲染轴名）
    expect(svg.querySelectorAll('text.axis-name').length).toBe(0)
    // 网格右缘走单轴 padR（508，非双轴 478）
    for (const line of svg.querySelectorAll('line.axis-line')) expect(Number(line.getAttribute('x2'))).toBe(508)
  })

  // 类型矫正：attribute JSON 手写 "yAxisIndex":"1"（字符串）此前 === 1 判假被丢弃、静默归左轴。
  it('series.yAxisIndex 字符串 "1" 矫正为数字：右轴照常启用', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"L"},{"name":"R"}]}',
      data: '{"labels":["a","b"],"series":[{"name":"A","data":[50,100]},{"name":"B","data":[5,10],"yAxisIndex":"1"}]}',
    })
    const svg = svgOf(el)
    const right = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(right.length).toBe(5)
    // 字符串 "0" 与非法值归左轴缺省：不触发右轴误绑（此处左轴量程并入全系列）
    const left = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'end')
    expect(left.length).toBe(5)
  })

  // 双轴启用要求两侧都有绑定系列：全部系列绑右（左轴空置）同样不渲染 0 刻度假轴，按单轴渲染
  it('全部系列绑右轴（左轴空置）：按单轴渲染，不产出左轴 0 刻度假轴', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"L"},{"name":"R"}]}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100], yAxisIndex: 1 },
          { name: 'B', data: [5, 10], yAxisIndex: 1 },
        ],
      }),
    })
    const svg = svgOf(el)
    // 无右轴刻度（单轴路径）
    const right = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start')
    expect(right.length).toBe(0)
    // 左轴刻度按全系列量程重算（100 → step 25 top 100），非 0 刻度假轴
    const left = [...svg.querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'end')
    expect(left.map((t) => t.textContent)).toEqual(['0', '25', '50', '75', '100'])
    expect(svg.querySelectorAll('text.axis-name').length).toBe(0)
  })

  // 图型切换（type 属性变更）走 svg.innerHTML 整体重绘：不得残留旧图型节点
  it('type 属性切换重建图形：radar → bar 无旧图型节点残留', () => {
    const el = mount({
      type: 'radar',
      data: JSON.stringify({ labels: ['甲', '乙', '丙'], series: [{ name: 'S', data: [1, 2, 3] }] }),
    })
    expect(svgOf(el).querySelectorAll('polygon.grid-ring').length).toBe(4)
    el.setAttribute('type', 'bar')
    const svg = svgOf(el)
    expect(svg.querySelectorAll('polygon.grid-ring').length).toBe(0)
    expect(svg.querySelectorAll('line.radar-axis').length).toBe(0)
    expect(svg.querySelectorAll('rect.bar').length).toBe(3)
  })

  // 缺陷回归：draw 层序文档承诺固定 bar → area → line，但 overlay 此前按声明顺序渲染，
  // 线先声明时会被后声明的面积层盖住。按层序 rank 稳定排序根治。
  it('combo 层序固定 bar → area → line：line 先声明也压在面积层之下', () => {
    const el = mount({
      type: 'bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'L', data: [5, 10], type: 'line' },
          { name: 'A', data: [20, 30], type: 'area' },
          { name: 'B', data: [50, 100] },
        ],
      }),
    })
    const svg = svgOf(el)
    const bar = svg.querySelector('rect.bar')!
    const area = svg.querySelector('.area-path')!
    const line = svg.querySelector('.line-path')!
    expect(bar.compareDocumentPosition(area) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(area.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('combo（bar 顶层 + line 覆盖）：柱与线共存，线点对齐 band 中心（非纯折线的端点对齐）', () => {
    const el = mount({
      type: 'bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: '销量', data: [50, 100] },
          { name: '增长率', data: [5, 10], type: 'line' },
        ],
      }),
    })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('rect.bar').length).toBe(2) // 仅柱型系列出柱
    expect(svg.querySelectorAll('.line-path').length).toBe(1)
    expect(svg.querySelectorAll('circle.dot').length).toBe(2) // 柱不带 dot，线型系列 2 点
    // 线点对齐柱组 band 中心：plotW=466、bandW=233 → 中心 158.5 / 391.5
    const dots = [...svg.querySelectorAll('circle.dot')]
    expect(Number(dots[0]!.getAttribute('cx'))).toBeCloseTo(158.5, 0)
    expect(Number(dots[1]!.getAttribute('cx'))).toBeCloseTo(391.5, 0)
    // 柱宽按柱型系列数（1）算：bandW×0.45 = 104.9（不是双系列柱的 0.72/2）
    expect(Number(svg.querySelector('rect.bar')!.getAttribute('width'))).toBeCloseTo(233 * 0.45, 0)
    // 层序：bar 层先于 line 层（线盖柱的通行读法）
    const bar = svg.querySelector('rect.bar')!
    const line = svg.querySelector('.line-path')!
    expect(bar.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('柱组在 band 内居中：柱组中心 = 分类标签/折线点所在的 band 中心', () => {
    // rect.bar 顺序为 series-major（si×n + i）；按分类取组内各系列的极值算组中心
    const centered = (el: OASChart, n: number, m: number): void => {
      const bars = [...svgOf(el).querySelectorAll('rect.bar')]
      expect(bars.length).toBe(n * m)
      for (let i = 0; i < n; i++) {
        const group = Array.from({ length: m }, (_, si) => bars[si * n + i]!)
        const left = Math.min(...group.map((b) => Number(b.getAttribute('x'))))
        const right = Math.max(...group.map((b) => Number(b.getAttribute('x')) + Number(b.getAttribute('width'))))
        expect((left + right) / 2).toBeCloseTo([158.5, 391.5][i]!, 0)
      }
    }
    // combo（1 柱 + 1 线）：折线点在 band 中心，柱组中心须与之重合
    const combo = mount({
      type: 'bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: '销量', data: [50, 100] },
          { name: '增长率', data: [5, 10], type: 'line' },
        ],
      }),
    })
    centered(combo, 2, 1)
    expect(Number(svgOf(combo).querySelector('circle.dot')!.getAttribute('cx'))).toBeCloseTo(158.5, 0)
    centered(
      mount({ type: 'bar', data: JSON.stringify({ labels: ['a', 'b'], series: [{ name: '销量', data: [50, 100] }] }) }),
      2,
      1,
    )
    centered(
      mount({
        type: 'bar',
        data: JSON.stringify({
          labels: ['a', 'b'],
          series: [
            { name: 'A', data: [50, 100] },
            { name: 'B', data: [30, 60] },
          ],
        }),
      }),
      2,
      2,
    )
  })

  it('combo（bar 顶层 + area 覆盖）：面积层闭合到基线', () => {
    const el = mount({
      type: 'bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: '销量', data: [50, 100] },
          { name: '成本', data: [20, 30], type: 'area' },
        ],
      }),
    })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('rect.bar').length).toBe(2)
    expect(svg.querySelectorAll('.area-path').length).toBe(1)
    const d = svg.querySelector('.area-path')!.getAttribute('d')!
    expect(d.endsWith('Z')).toBe(true)
    expect(d).toContain('250.0') // 基线闭合
  })

  it('combo（line 顶层 + bar 覆盖）：纯折线图中混入柱系列', () => {
    const el = mount({
      type: 'line',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [20, 30], type: 'bar' },
        ],
      }),
    })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('rect.bar').length).toBe(2)
    expect(svg.querySelectorAll('.line-path').length).toBe(1) // 仅线型系列 A 画折线；柱系列不画线
  })

  it('combo 继承与回退：无 type 覆盖走纯柱；非法 type（pie）静默回退顶层型', () => {
    const inherit = mount({
      type: 'bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [20, 30] },
        ],
      }),
    })
    expect(inherit.shadowRoot!.querySelectorAll('rect.bar').length).toBe(4)
    expect(inherit.shadowRoot!.querySelector('.line-path')).toBeNull()

    const fallback = mount({
      type: 'bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [20, 30], type: 'pie' },
        ],
      }),
    })
    expect(fallback.shadowRoot!.querySelector('.slice')).toBeNull()
    expect(fallback.shadowRoot!.querySelectorAll('rect.bar').length).toBe(4)
  })

  it('combo × 双轴：line 覆盖系列绑右轴（yAxisIndex=1），点按右轴量程落 y', () => {
    const el = mount({
      type: 'bar',
      options: '{"yAxis":[{"name":"销量"},{"name":"增长率"}]}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: '销量', data: [50, 100] },
          { name: '增长率', data: [5, 10], type: 'line', yAxisIndex: 1 },
        ],
      }),
    })
    const dots = [...svgOf(el).querySelectorAll('circle.dot')]
    // 右轴量程 10（raw max 10 → nice 序列 step 2.5 × 4）；值 10 → y = 16+234-10/10×234 = 16
    // （旧 ceil 量程 12 时为 155；契约接受 10→10）
    expect(Number(dots[dots.length - 1]!.getAttribute('cy'))).toBeCloseTo(16 + 234 - (10 / 10) * 234, 0)
  })

  it('type=stacked-bar 多系列堆叠（段高之和=分类总高，不超绘图区）', () => {
    const el = mount({ type: 'stacked-bar', data: MULTI })
    const svg = svgOf(el)
    const bars = svg.querySelectorAll('.bar')
    expect(bars.length).toBe(6)
    // 分类合计 [15, 28, 27] → nice 序列 step 10 / 顶格 40，刻度直接可断言
    expect([...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent)).toEqual(['0', '10', '20', '30', '40'])
    // 分类「一月」：系列 A(10) 在底、系列 B(5) 叠其上
    const a = bars[0]!
    const b = bars[1]!
    const yA = Number(a.getAttribute('y'))
    const hA = Number(a.getAttribute('height'))
    const yB = Number(b.getAttribute('y'))
    const hB = Number(b.getAttribute('height'))
    // y 与 height 各自 toFixed(1)：段边最多 0.1 user 单位舍入差（远低于 1 显示像素）；
    // 理论容差 0.15，不放宽到整数档。
    expect(Math.abs(yB + hB - yA), '堆叠段边缘首尾相接（≤0.1 渲染舍入）').toBeLessThanOrEqual(0.15)
    // 最大分类合计 28 / 顶格 40 → 最高柱顶 = 250 - 28/40×234 = 86.2（属性已 toFixed(1)）
    const topOfTallest = Math.min(...[...bars].map((bar) => Number(bar.getAttribute('y'))))
    expect(Math.abs(250 - topOfTallest - (28 / 40) * 234), '最大合计占量程比例').toBeLessThanOrEqual(0.15)
    // 柱体不超出绘图区：顶 ≥ PAD.t(16)、底 ≤ PAD.t + plotH(250)
    expect(yB).toBeGreaterThanOrEqual(16)
    expect(yA + hA).toBeLessThanOrEqual(250)
  })

  // 边界固化：series.type / yAxisIndex 只被直角坐标系 bar/line/area（含组合）消费；
  // 堆叠柱等图型忽略系列级覆盖（全部按各自图型渲染，不混排）。
  it('stacked-bar 忽略系列级 type/yAxisIndex（不进入组合图分支）', () => {
    const el = mount({
      type: 'stacked-bar',
      data: JSON.stringify({
        labels: ['a'],
        series: [
          { name: 'A', data: [10] },
          { name: 'B', data: [20], type: 'line', yAxisIndex: 1 },
        ],
      }),
    })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('rect.bar').length).toBe(2)
    expect(svg.querySelector('.line-path')).toBeNull()
  })

  it('对象格式多系列：折线每系列一条 path', () => {
    const el = mount({ data: MULTI })
    expect(svgOf(el).querySelectorAll('.line-path').length).toBe(2)
  })

  it('多系列柱状 rect 数量 = 分类数 × 系列数', () => {
    const el = mount({ type: 'bar', data: MULTI })
    expect(svgOf(el).querySelectorAll('.bar').length).toBe(6)
  })

  it('数据更新后重渲染（svg 节点不变）', () => {
    const el = mount({ data: SINGLE })
    const svg = svgOf(el)
    el.setAttribute('data', JSON.stringify([{ label: 'A', value: 1 }]))
    expect(svgOf(el)).toBe(svg)
    expect(svg.querySelectorAll('.dot').length).toBe(1)
  })

  it('property data 优先于 attribute', () => {
    const el = mount({ data: SINGLE })
    el.data = [{ label: 'P', value: 7 }]
    expect(svgOf(el).querySelectorAll('.dot').length).toBe(1)
  })

  it('空数据/非法 JSON 显示空态占位，不渲染图形', () => {
    const el = mount({ data: '[]' })
    expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
    expect(emptyOf(el).textContent).toContain('暂无数据')
    el.setAttribute('data', 'not-json{{{')
    expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
    expect(svgOf(el).querySelector('.line-path')).toBeNull()
  })

  it('aria-label 默认按类型走 i18n，自定义属性优先', () => {
    const el = mount({ data: SINGLE })
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('折线图')
    el.setAttribute('type', 'pie')
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('饼图')
    el.setAttribute('aria-label', '本季度销量')
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('本季度销量')
  })

  it('每个数据点 title 提供悬停数值', () => {
    const el = mount({ data: SINGLE })
    const dots = svgOf(el).querySelectorAll('.dot')
    expect(dots[0]!.querySelector('title')!.textContent).toBe('一月: 10')
  })

  it('locale 切换空态文案更新', () => {
    const el = mount({ data: '[]' })
    setLocale(en)
    expect(emptyOf(el).textContent).toContain('No data')
    setLocale('zh-CN')
    expect(emptyOf(el).textContent).toContain('暂无数据')
  })

  it('系列配色 class 存在（c0/c1）', () => {
    const el = mount({ data: MULTI })
    const paths = svgOf(el).querySelectorAll('.line-path')
    expect(paths[0]!.classList.contains('c0')).toBe(true)
    expect(paths[1]!.classList.contains('c1')).toBe(true)
  })

  it('多系列显示图例', () => {
    const el = mount({ data: MULTI })
    const legend = el.shadowRoot!.querySelector('[part="legend"]')!
    expect(legend.hasAttribute('hidden')).toBe(false)
    expect(legend.textContent).toContain('A')
    expect(legend.textContent).toContain('B')
  })

  // 安全回归：options.colors 由宿主提供，注入 SVG 前必须先转义。
  // 此前直接拼进 `style="color:${color}"`/`stop-color="${col}"`，恶意值可引号逃逸、
  // 注入事件属性（hover 即执行）或额外 SVG 节点（DOM 注入）。
  it('options.colors 恶意值不逃逸属性：不注入事件属性、不多出节点（line/polar/gradient 三注入面）', () => {
    const evtPayload = 'red" onmouseover="globalThis.__pwned=1'
    const line = mount({ data: SINGLE, options: JSON.stringify({ colors: [evtPayload, evtPayload, evtPayload] }) })
    for (const p of svgOf(line).querySelectorAll('path')) {
      expect(p.hasAttribute('onmouseover'), 'style 属性不得被引号逃逸注入事件属性').toBe(false)
    }
    line.remove()

    const nodePayload = 'blue"><circle r="999"'
    const polar = mount({
      type: 'polar-area',
      data: JSON.stringify({ labels: ['a'], series: [{ name: 'S', data: [5] }] }),
      options: JSON.stringify({ colors: [nodePayload] }),
    })
    expect(
      [...svgOf(polar).querySelectorAll('circle')].some((c) => c.getAttribute('r') === '999'),
      '颜色值不得闭合属性注入额外节点',
    ).toBe(false)
    polar.remove()

    const stopPayload = 'red"/>"><rect width="999"'
    const area = mount({
      type: 'area',
      options: JSON.stringify({ gradient: true, colors: [stopPayload, stopPayload] }),
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'S', data: [1, 2] },
          { name: 'T', data: [2, 1] },
        ],
      }),
    })
    expect(
      [...svgOf(area).querySelectorAll('rect')].some((r) => r.getAttribute('width') === '999'),
      'gradient stop-color 不得被逃逸注入节点',
    ).toBe(false)
    area.remove()
  })

  it('options.colors 正常值（含 CSS 变量 / 逗号 / 括号）转义后语义不变', () => {
    const el = mount({ data: SINGLE, options: JSON.stringify({ colors: ['var(--oas-color-primary, #3b82f6)'] }) })
    const path = svgOf(el).querySelector('.line-path')!
    expect(path.getAttribute('style')).toBe('color:var(--oas-color-primary, #3b82f6)')
  })

  it('options.colors 同时作用于折线与 dot：宿主自定义色时线/点同色', () => {
    const el = mount({
      type: 'line',
      data: SINGLE,
      options: JSON.stringify({ colors: ['rgb(1, 2, 3)'] }),
    })
    const svg = svgOf(el)
    expect(svg.querySelector('.line-path')!.getAttribute('style')).toBe('color:rgb(1, 2, 3)')
    const dots = [...svg.querySelectorAll<SVGCircleElement>('circle.dot')]
    expect(dots.length).toBe(3)
    for (const dot of dots) expect(dot.getAttribute('style')).toBe('color:rgb(1, 2, 3)')
  })

  // yAxisIndex 契约：仅数字 1 / 字符串 "1"（数值 1）绑右轴，其余非法值归左轴。
  // 此前 `Number(rec.yAxisIndex) === 1` 会把 true / [1] 数值强制转换成 1 误绑右轴。
  it('series.yAxisIndex 非法类型（true / [1]）归左轴，不因数值强制转换误绑右轴', () => {
    const opt = '{"yAxis":[{"name":"L"},{"name":"R"}]}'
    for (const bad of [true, [1], false, null] as unknown[]) {
      const el = mount({
        type: 'bar',
        options: opt,
        data: JSON.stringify({
          labels: ['a', 'b'],
          series: [
            { name: 'A', data: [50, 100] },
            { name: 'B', data: [5, 10], yAxisIndex: bad },
          ],
        }),
      })
      const right = [...svgOf(el).querySelectorAll('text.axis-text')].filter(
        (t) => t.getAttribute('text-anchor') === 'start',
      )
      expect(right.length, `yAxisIndex=${JSON.stringify(bad)} 应归左轴（无右轴刻度）`).toBe(0)
      el.remove()
    }
    const ok = mount({
      type: 'bar',
      options: opt,
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [50, 100] },
          { name: 'B', data: [5, 10], yAxisIndex: 1 },
        ],
      }),
    })
    expect(
      [...svgOf(ok).querySelectorAll('text.axis-text')].filter((t) => t.getAttribute('text-anchor') === 'start').length,
    ).toBe(5)
  })
})

/** 视口矩形 mock：happy-dom 无排版，getBoundingClientRect 恒零（浮层定位输入需显式给） */
function mockRect(el: Element, r: { left: number; top: number; width: number; height: number }): void {
  const rect = {
    ...r,
    x: r.left,
    y: r.top,
    right: r.left + r.width,
    bottom: r.top + r.height,
    toJSON: () => r,
  } as DOMRect
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect)
}

function tipOf(el: OASChart): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')
}

function hover(shape: Element): void {
  shape.dispatchEvent(new Event('pointerover', { bubbles: true }))
}

describe('OASChart 横向条形图（type=horizontal-bar）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('dir')
    setLocale('zh-CN')
  })

  it('条从绘图区左缘向右增长：同起点、宽度按值比例、首个分类在最上且等厚', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE })
    const bars = [...svgOf(el).querySelectorAll<SVGRectElement>('rect.bar')]
    expect(bars.length, '单系列横向条数量 = 分类数').toBe(3)
    const xs = bars.map((b) => Number(b.getAttribute('x')))
    expect(new Set(xs).size, '所有条共享左缘起点').toBe(1)
    const widths = bars.map((b) => Number(b.getAttribute('width')))
    expect(widths[1]! / widths[0]!, '值 20 的条宽是值 10 的两倍').toBeCloseTo(2, 1)
    expect(widths[2]! / widths[0]!, '值 15 的条宽是值 10 的 1.5 倍').toBeCloseTo(1.5, 1)
    const ys = bars.map((b) => Number(b.getAttribute('y')))
    expect(ys[0]! < ys[1]! && ys[1]! < ys[2]!, '分类自上而下排列（首分类在最上）').toBe(true)
    expect(new Set(bars.map((b) => b.getAttribute('height'))).size, '单系列条等厚').toBe(1)
  })

  it('数值轴在底部：竖网格线（x1=x2）+ 刻度文字在轴下方居中，量程走 nice 刻度', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE })
    const svg = svgOf(el)
    const lines = [...svg.querySelectorAll<SVGLineElement>('line.axis-line')]
    expect(lines.length, 'nice 刻度 5 档 → 5 条网格线').toBe(5)
    for (const l of lines) {
      expect(l.getAttribute('x1'), '横向条网格线是竖线').toBe(l.getAttribute('x2'))
      expect(Number(l.getAttribute('y1'))).toBe(16) // PAD.t
      expect(Number(l.getAttribute('y2'))).toBe(254) // 轴基线（底部）
    }
    const ticks = [...svg.querySelectorAll('text.axis-text')]
    expect(ticks.map((t) => t.textContent)).toEqual(['0', '5', '10', '15', '20'])
    for (const t of ticks) {
      expect(t.getAttribute('text-anchor'), '底部刻度文字居中对齐网格线').toBe('middle')
      expect(Number(t.getAttribute('y')), '刻度文字在轴基线下方').toBeGreaterThan(254)
    }
  })

  it('分类标签贴左缘（右对齐、不压绘图区），标签宽计入左留白不被裁切', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE })
    const svg = svgOf(el)
    const cats = [...svg.querySelectorAll('text.category-label')]
    expect(cats.map((c) => c.textContent)).toEqual(['一月', '二月', '三月'])
    const firstGridX = Number(svg.querySelector('line.axis-line')!.getAttribute('x1'))
    for (const c of cats) {
      expect(Number(c.getAttribute('x')), '标签锚点贴绘图区左缘（留 8 间隙）').toBe(firstGridX - 8)
      expect(c.getAttribute('class'), '分类标签走专用类（锚点在样式里给 end）').toContain('category-label')
    }
    // 首标签左缘 = 锚点 - 标签宽，仍须落在 viewBox 内（列宽按实际标签宽推导）
    const firstX = Number(cats[0]!.getAttribute('x'))
    expect(firstX - 24, '首标签不越出 viewBox 左界').toBeGreaterThanOrEqual(0)
  })

  it('数据点带原生 title（文案与竖向柱状同口径）', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE })
    const bar = svgOf(el).querySelector('rect.bar')!
    expect(bar.querySelector('title')!.textContent).toBe('一月: 10')
  })

  it('aria-label 缺省走 i18n 的 chart.horizontal-bar', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE })
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('横向条形图')
  })

  it('多系列：每分类带内分组（系列数 × 分类数），忽略系列级 type（不进组合图分支）', () => {
    const el = mount({
      type: 'horizontal-bar',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'A', data: [1, 2] },
          { name: 'B', data: [2, 1], type: 'line' },
        ],
      }),
    })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('rect.bar').length, '2 分类 × 2 系列').toBe(4)
    expect(svg.querySelectorAll('.line-path').length, '横向条不进入 combo 分支').toBe(0)
    // 同分类两个系列垂直相邻不重叠：y 不同、height 相同、间隙 ≥ 0
    const bars = [...svg.querySelectorAll<SVGRectElement>('rect.bar')]
    const y0 = Number(bars[0]!.getAttribute('y'))
    const h0 = Number(bars[0]!.getAttribute('height'))
    const y1 = Number(bars[1]!.getAttribute('y'))
    expect(y1, '第二系列在第一系列下方').toBeGreaterThanOrEqual(y0 + h0)
  })

  it('密集分类：按行高垂直抽稀（不叠字），首行保留', () => {
    const labels = Array.from({ length: 24 }, (_, i) => `C${i + 1}`)
    const el = mount({
      type: 'horizontal-bar',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => i + 1) }] }),
    })
    const cats = [...svgOf(el).querySelectorAll('text.category-label')]
    expect(cats.length, '24 行放不下 24 个标签时必须抽稀').toBeLessThan(24)
    expect(cats.length, '抽稀后仍需保留可读的若干标签').toBeGreaterThan(1)
    expect(cats[0]!.textContent, '首分类标签保留').toBe('C1')
    const ys = cats.map((c) => Number(c.getAttribute('y')))
    for (let i = 1; i < ys.length; i++) {
      expect(ys[i]! - ys[i - 1]!, '相邻标签行距 ≥ 行高（不叠字）').toBeGreaterThanOrEqual(14)
    }
  })

  it('RTL 不镜像：dir=rtl 下渲染产出与 LTR 逐字节一致（svg direction 钉死 ltr）', () => {
    const ltr = mount({ type: 'horizontal-bar', data: SINGLE })
    const ltrHtml = svgOf(ltr).innerHTML
    const css = readShadowStyleText(ltr.shadowRoot!)
    expect(css, 'svg 文字方向钉死 ltr').toContain('direction: ltr')
    ltr.remove()
    document.documentElement.setAttribute('dir', 'rtl')
    const rtl = mount({ type: 'horizontal-bar', data: SINGLE })
    expect(svgOf(rtl).innerHTML, 'RTL 下横向条几何与 LTR 完全一致').toBe(ltrHtml)
  })

  it('空数据仍走空态占位', () => {
    const el = mount({ type: 'horizontal-bar', data: '[]' })
    expect(emptyOf(el).hasAttribute('hidden')).toBe(false)
    expect(svgOf(el).hasAttribute('hidden')).toBe(true)
  })
})

describe('OASChart opt-in 自定义 tooltip（options.tooltip）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const withTip = (attrs: Record<string, string> = {}): OASChart =>
    mount({ data: SINGLE, options: '{"tooltip":true}', ...attrs })

  it('默认未开启：shadow 内零浮层节点，图形也不带 tooltip 元数据（默认行为零变化）', () => {
    const el = mount({ data: SINGLE })
    expect(tipOf(el), '未开启时不得出现任何浮层节点').toBeNull()
    expect(svgOf(el).querySelector('[data-chart-datum]'), '未开启时不注入元数据属性').toBeNull()
    const el2 = mount({ type: 'bar', data: SINGLE })
    expect(tipOf(el2)).toBeNull()
  })

  it('tooltip=true：单例浮层存在且默认隐藏（part/role 契约，多次更新不重复创建）', () => {
    const el = withTip()
    const tip = tipOf(el)!
    expect(tip, '浮层单例存在').toBeInstanceOf(HTMLElement)
    expect(tip.getAttribute('role')).toBe('tooltip')
    expect(tip.getAttribute('data-visible')).toBe('false')
    expect(tip.textContent).toBe('')
    el.setAttribute('data', MULTI)
    el.setAttribute('options', '{"tooltip":true,"smooth":true}')
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length, '浮层是单例').toBe(1)
    expect(tipOf(el)!.getAttribute('data-visible'), '重绘后保持隐藏').toBe('false')
  })

  it('pointerover 显示浮层（默认文案 label: value，锚点按 getBoundingClientRect 定位），pointerout 隐藏', () => {
    const el = withTip({ type: 'bar' })
    const tip = tipOf(el)!
    const shape = svgOf(el).querySelector('rect.bar')!
    mockRect(shape, { left: 100, top: 120, width: 40, height: 20 })
    hover(shape)
    expect(tip.getAttribute('data-visible')).toBe('true')
    expect(tip.textContent).toBe('一月: 10')
    // top-start 锚点 + gap 6：left = 锚点 left、top = 锚点 top - 浮层高 - 6（happy-dom 浮层零尺寸）
    expect(tip.style.left).toBe('100px')
    expect(tip.style.top).toBe('114px')
    shape.dispatchEvent(new Event('pointerout', { bubbles: true }))
    expect(tip.getAttribute('data-visible')).toBe('false')
  })

  it('非数据图元（网格线）触发 pointerover 不显示浮层', () => {
    const el = withTip({ type: 'bar' })
    const tip = tipOf(el)!
    hover(svgOf(el).querySelector('line.axis-line')!)
    expect(tip.getAttribute('data-visible')).toBe('false')
  })

  it('tooltipFormatter（property 通道）覆盖文案并收到 ctx（多系列带 seriesName/seriesIndex）', () => {
    const el = withTip({ type: 'bar', data: MULTI })
    const calls: unknown[] = []
    el.tooltipFormatter = (ctx) => {
      calls.push(ctx)
      return `${ctx.seriesName}/${ctx.label}=${ctx.value}#${ctx.seriesIndex}`
    }
    const bars = [...svgOf(el).querySelectorAll('rect.bar')]
    hover(bars[3]!) // 系列 B 的第 1 个分类
    expect(tipOf(el)!.textContent).toBe('B/一月=5#1')
    expect(calls[0]).toEqual({ label: '一月', value: 5, seriesName: 'B', seriesIndex: 1 })
  })

  it('饼图 ctx.percent：与原生 title 的占比整数一致；单系列单条不带 seriesName', () => {
    const el = mount({
      type: 'pie',
      options: '{"tooltip":true}',
      data: JSON.stringify([
        { label: 'a', value: 1 },
        { label: 'b', value: 3 },
      ]),
    })
    el.tooltipFormatter = (ctx) => `${ctx.percent}`
    hover(svgOf(el).querySelectorAll('.slice')[0]!)
    expect(tipOf(el)!.textContent).toBe('25')
    el.tooltipFormatter = (ctx) => String(ctx.seriesName)
    hover(svgOf(el).querySelectorAll('.slice')[0]!)
    expect(tipOf(el)!.textContent, '未命名系列不注入 seriesName').toBe('undefined')
  })

  it('默认文案带系列名与占比（饼图）', () => {
    const el = mount({
      type: 'donut',
      options: '{"tooltip":true}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [{ name: '份额', data: [1, 3] }],
      }),
    })
    hover(svgOf(el).querySelectorAll('.slice')[0]!)
    expect(tipOf(el)!.textContent).toBe('份额 · a: 1 (25%)')
  })

  it('oas-chart-tooltip：detail 为 ctx、可穿出 shadow；preventDefault 接管后不显示默认浮层', () => {
    const el = withTip({ type: 'bar' })
    const seen: unknown[] = []
    const onDoc = (e: Event): void => {
      seen.push((e as CustomEvent).detail)
      e.preventDefault()
    }
    document.addEventListener('oas-chart-tooltip', onDoc)
    hover(svgOf(el).querySelector('rect.bar')!)
    document.removeEventListener('oas-chart-tooltip', onDoc)
    expect(seen, '事件冒泡并穿出 shadow（宿主可接管）').toEqual([{ label: '一月', value: 10, seriesIndex: 0 }])
    expect(tipOf(el)!.getAttribute('data-visible'), '宿主接管 → 不显示默认浮层').toBe('false')

    const el2 = withTip({ type: 'bar' })
    const seen2: unknown[] = []
    el2.addEventListener('oas-chart-tooltip', (e) => seen2.push((e as CustomEvent).detail))
    hover(svgOf(el2).querySelector('rect.bar')!)
    expect(seen2.length).toBe(1)
    expect(tipOf(el2)!.getAttribute('data-visible'), '未接管 → 显示默认浮层').toBe('true')
  })

  it('数据重绘与页面滚动时隐藏浮层', () => {
    const el = withTip({ type: 'bar' })
    const tip = tipOf(el)!
    const shape = svgOf(el).querySelector('rect.bar')!
    hover(shape)
    expect(tip.getAttribute('data-visible')).toBe('true')
    el.setAttribute('data', MULTI)
    expect(tip.getAttribute('data-visible'), '数据重绘即隐藏').toBe('false')

    hover(svgOf(el).querySelector('rect.bar')!)
    expect(tip.getAttribute('data-visible')).toBe('true')
    document.dispatchEvent(new Event('scroll'))
    expect(tip.getAttribute('data-visible'), '页面滚动即隐藏').toBe('false')
  })

  it('options.tooltip 关闭后销毁浮层节点（零孤儿）', () => {
    const el = withTip()
    expect(tipOf(el), '关闭前浮层节点存在').toBeInstanceOf(HTMLElement)
    el.setAttribute('options', '{"tooltip":false}')
    expect(tipOf(el), '关闭后不得残留浮层节点').toBeNull()
  })

  // SSR（DSD）快照可能已带浮层节点：水合不重建 shadow，必须复用/清理而不是再建一个
  it('shadow 内已有浮层节点（快照/水合路径）：开启时复用不重复创建，关闭时一并清除', () => {
    const el = mount({ data: SINGLE })
    const stray = document.createElement('div')
    stray.setAttribute('part', 'tooltip')
    el.shadowRoot!.appendChild(stray)
    el.setAttribute('options', '{"tooltip":true}')
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length, '复用既有节点，不重复创建').toBe(1)
    expect(tipOf(el), '复用后登记为单例（可正常显隐）').toBe(stray)
    el.setAttribute('options', '{"tooltip":false}')
    expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length, '关闭时连快照残留一并清除').toBe(0)
  })

  it('formatter 抛错/返回非字符串时回退默认文案（不中断 hover）', () => {
    const el = withTip({ type: 'bar' })
    el.tooltipFormatter = () => {
      throw new Error('boom')
    }
    hover(svgOf(el).querySelector('rect.bar')!)
    expect(tipOf(el)!.textContent).toBe('一月: 10')
    el.tooltipFormatter = (() => 42) as unknown as typeof el.tooltipFormatter
    hover(svgOf(el).querySelector('rect.bar')!)
    expect(tipOf(el)!.textContent).toBe('一月: 10')
  })

  it('数据标签含引号/尖括号：元数据不逃逸属性，浮层按纯文本渲染', () => {
    const evil = 'x" onmouseover="globalThis.__pwn=1" <b>'
    const el = mount({
      type: 'bar',
      options: '{"tooltip":true}',
      data: JSON.stringify([{ label: evil, value: 3 }]),
    })
    const rect = svgOf(el).querySelector('rect.bar')!
    expect(rect.hasAttribute('onmouseover'), '属性不得被引号逃逸注入事件').toBe(false)
    expect(rect.querySelector('b'), '标签文本不得闭合属性注入节点').toBeNull()
    hover(rect)
    const tip = tipOf(el)!
    expect(tip.textContent, '浮层原文呈现').toBe(`${evil}: 3`)
    expect(tip.querySelector('b'), '浮层内容按纯文本写入（不解析 HTML）').toBeNull()
  })

  it('CSS 契约：浮层走反色 token + forced-colors 边界兜底', () => {
    const el = withTip()
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.chart-tooltip\s*\{[^}]*var\(--oas-tooltip-bg/)
    expect(css).toMatch(/\.chart-tooltip\s*\{[^}]*var\(--oas-tooltip-color/)
    expect(css).toMatch(/@media \(forced-colors: active\) \{[^}]*\.chart-tooltip/)
  })
})

describe('OASChart locale 属性（刻度格式化生效 locale 链：自身 > provider > 全局）', () => {
  /** 小数量程数据：刻度 0/0.05/0.1/0.15/0.2，de 用逗号小数（0,05）与 zh/en 的点号可区分 */
  const DECIMAL_DATA = JSON.stringify([{ label: 'a', value: 0.2 }])

  function axisTexts(el: OASChart): string[] {
    return [...svgOf(el).querySelectorAll('text.axis-text')].map((t) => t.textContent ?? '')
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    registerLocale(de)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('locale="de_DE"（下划线别名归一）：刻度小数分隔符为逗号（0,05）', () => {
    const el = mount({ type: 'bar', data: DECIMAL_DATA, locale: 'de_DE' })
    const texts = axisTexts(el)
    expect(
      texts.some((t) => t === '0,05'),
      `de 刻度：${texts.join('|')}`,
    ).toBe(true)
    expect(
      texts.some((t) => t === '0.05'),
      '不得残留默认点号形态',
    ).toBe(false)
  })

  it('运行时切换 locale 属性即时刷新（de_DE → en-US：0,05 → 0.05）', () => {
    const el = mount({ type: 'bar', data: DECIMAL_DATA, locale: 'de_DE' })
    expect(axisTexts(el).some((t) => t === '0,05')).toBe(true)
    el.setAttribute('locale', 'en-US')
    const texts = axisTexts(el)
    expect(
      texts.some((t) => t === '0.05'),
      `en-US 刻度：${texts.join('|')}`,
    ).toBe(true)
    expect(texts.some((t) => t === '0,05')).toBe(false)
  })

  it('provider locale 运行时切换即时刷新（de-DE → en-US）', () => {
    const provider = new OASConfigProvider()
    provider.setAttribute('locale', 'de-DE')
    document.body.appendChild(provider)
    const el = new OASChart()
    el.setAttribute('type', 'bar')
    el.setAttribute('data', DECIMAL_DATA)
    el.setAttribute('portal', 'off')
    provider.appendChild(el)
    expect(axisTexts(el).some((t) => t === '0,05')).toBe(true)
    provider.setAttribute('locale', 'en-US')
    const texts = axisTexts(el)
    expect(
      texts.some((t) => t === '0.05'),
      `provider 切换后：${texts.join('|')}`,
    ).toBe(true)
    expect(texts.some((t) => t === '0,05')).toBe(false)
  })

  it('全局 setLocale 切换即时刷新（de → en：0,05 → 0.05）；自身 locale 缺席才走全局', () => {
    const el = mount({ type: 'bar', data: DECIMAL_DATA })
    setLocale('de')
    expect(
      axisTexts(el).some((t) => t === '0,05'),
      '全局 de 生效',
    ).toBe(true)
    setLocale('en')
    expect(
      axisTexts(el).some((t) => t === '0.05'),
      '全局 en 切换刷新',
    ).toBe(true)
  })

  it('自身 locale 优先于全局（全局 de 下自身 en-US 仍点号）', () => {
    setLocale('de')
    const el = mount({ type: 'bar', data: DECIMAL_DATA, locale: 'en-US' })
    const texts = axisTexts(el)
    expect(
      texts.some((t) => t === '0.05'),
      `自身属性优先：${texts.join('|')}`,
    ).toBe(true)
    expect(texts.some((t) => t === '0,05')).toBe(false)
  })

  // 别名表外的自定义名（en-150，译文复用 en = 同译文）走对象通道 setLocale：
  // 新 Locale 对象必通知订阅者，chart update 重解析生效 locale——防未来渲染快路径
  // 把「译文未变」的 locale 切换吞掉（对齐 table renderSignature 含 locale 的口径）
  it('同译文自定义名 locale 对象切换（de → en-150）即时刷新且渲染完整', () => {
    registerLocale({ ...en, name: 'en-150' })
    const el = mount({ type: 'bar', data: DECIMAL_DATA })
    setLocale('de')
    expect(axisTexts(el).some((t) => t === '0,05')).toBe(true)
    setLocale('en-150')
    const texts = axisTexts(el)
    expect(
      texts.some((t) => t === '0.05'),
      `同译文切换后：${texts.join('|')}`,
    ).toBe(true)
    expect(texts.some((t) => t === '0,05')).toBe(false)
    expect(svgOf(el).querySelectorAll('rect.bar').length, '图形完整不回归').toBe(1)
  })
})

describe('OASChart visualViewport offset（可视带推移）', () => {
  const originalW = window.innerWidth
  const originalH = window.innerHeight
  let savedVv: PropertyDescriptor | undefined

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    Object.defineProperty(window, 'visualViewport', {
      value: { width: 760, height: 380, offsetLeft: 40, offsetTop: 120, scale: 1 },
      configurable: true,
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
    else delete (window as { visualViewport?: unknown }).visualViewport
    Object.defineProperty(window, 'innerWidth', { value: originalW, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: originalH, configurable: true })
  })

  it('可视带 [40, 800] × [120, 500]：上方空间按带顶 120 判定翻转到下方，水平从带左缘夹取', () => {
    const el = mount({ type: 'bar', data: SINGLE, options: '{"tooltip":true}' })
    const tip = tipOf(el)!
    const shape = svgOf(el).querySelector('rect.bar')!
    mockRect(shape, { left: 20, top: 200, width: 40, height: 20 })
    mockRect(tip, { left: 0, top: 0, width: 150, height: 100 })
    hover(shape)
    expect(tip.getAttribute('data-visible')).toBe('true')
    // 旧按 [0, 380] 判 200-100-6=94 ≥ 0 保持 top-start（top=94 带外）；带顶 120 → 翻 bottom-start（top=226）
    expect(tip.style.top).toBe('226px')
    expect(tip.style.left, 'left 初值 20 < 带左缘 40 → 夹到 44').toBe('44px')
  })
})

// ==================== 常驻数据标签（options.label + labelFormatter） ====================

describe('OASChart 常驻数据标签（options.label）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const labelOf = (el: OASChart): SVGTextElement[] =>
    [...svgOf(el).querySelectorAll('text.data-label')] as SVGTextElement[]

  it('零漂移：九型默认（未开 label）渲染零标签节点；options="{}" 与无 options 的 SVG 逐字节一致', () => {
    const types = ['line', 'bar', 'pie', 'area', 'donut', 'stacked-bar', 'radar', 'polar-area', 'horizontal-bar']
    for (const type of types) {
      const el = mount({ type, data: SINGLE })
      expect(labelOf(el).length, `${type} 默认无 data-label 节点`).toBe(0)
      expect(svgOf(el).querySelectorAll('.gauge-track, .funnel-layer').length, `${type} 无 gauge/funnel 节点`).toBe(0)
    }
    for (const type of types) {
      const plain = mount({ type, data: MULTI })
      const withEmpty = mount({ type, data: MULTI, options: '{}' })
      expect(svgOf(withEmpty).innerHTML === svgOf(plain).innerHTML, `${type} options="{}" 零漂移`).toBe(true)
    }
  })

  it('line 默认 position top：点上方 8px、anchor middle；点贴轴顶时基线夹到 12 不裁切', () => {
    const el = mount({ type: 'line', data: SINGLE, options: '{"label":true}' })
    const labels = labelOf(el)
    expect(labels.length).toBe(3)
    const dots = [...svgOf(el).querySelectorAll<SVGCircleElement>('circle.dot')]
    labels.forEach((t, i) => {
      const cx = Number(dots[i]!.getAttribute('cx'))
      const cy = Number(dots[i]!.getAttribute('cy'))
      expect(Number(t.getAttribute('x'))).toBeCloseTo(cx, 1)
      expect(Number(t.getAttribute('y')), `点 ${i} 上方 8px（贴顶夹 12）`).toBe(Math.max(cy - 8, 12))
      expect(t.getAttribute('text-anchor')).toBe('middle')
      expect(t.textContent, '默认文案为千分位数值（无分类名）').toBe(String(i === 0 ? '10' : i === 1 ? '20' : '15'))
    })
  })

  it('line position bottom：基线在点下方 18px', () => {
    const el = mount({ type: 'line', data: SINGLE, options: '{"label":{"show":true,"position":"bottom"}}' })
    const labels = labelOf(el)
    const dots = [...svgOf(el).querySelectorAll<SVGCircleElement>('circle.dot')]
    labels.forEach((t, i) => {
      expect(Number(t.getAttribute('y'))).toBeCloseTo(Number(dots[i]!.getAttribute('cy')) + 18, 1)
    })
  })

  it('line 不支持的 position（right）回退默认 top', () => {
    const el = mount({ type: 'line', data: SINGLE, options: '{"label":{"show":true,"position":"right"}}' })
    const labels = labelOf(el)
    const dots = [...svgOf(el).querySelectorAll<SVGCircleElement>('circle.dot')]
    expect(Number(labels[0]!.getAttribute('y'))).toBe(Math.max(Number(dots[0]!.getAttribute('cy')) - 8, 12))
  })

  it('line 千分位：3600 → 3,600；label:false 与缺省一致（零标签）', () => {
    const el = mount({ type: 'line', data: '[{"label":"a","value":3600}]', options: '{"label":true}' })
    expect(labelOf(el)[0]!.textContent).toBe('3,600')
    const off = mount({ type: 'line', data: SINGLE, options: '{"label":false}' })
    expect(labelOf(off).length).toBe(0)
  })

  it('密集点贪心抽稀：36 点只保留不相交盒，首个点必保留', () => {
    const labels = Array.from({ length: 36 }, (_, i) => `d${i + 1}`)
    const el = mount({
      type: 'line',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: labels.map((_, i) => 1000 + i * 7) }] }),
      options: '{"label":true}',
    })
    const kept = labelOf(el)
    expect(kept.length, '36 点抽稀后显著减少').toBeLessThan(36)
    expect(kept.length, '仍保留可读的若干标签').toBeGreaterThan(4)
    // 第一个候选必保留（贪心从首个开始）
    const first = kept[0]!
    const firstDot = svgOf(el).querySelectorAll<SVGCircleElement>('circle.dot')[0]!
    expect(Number(first.getAttribute('x'))).toBeCloseTo(Number(firstDot.getAttribute('cx')), 1)
  })

  it('labelFormatter（property 通道）覆盖常驻文案并收到 ctx；置 null 恢复默认；改属性即重绘', () => {
    const el = mount({ type: 'line', data: SINGLE, options: '{"label":true}' })
    expect(labelOf(el)[0]!.textContent).toBe('10')
    el.labelFormatter = (ctx) => `${ctx.label}=${ctx.value}pt`
    expect(labelOf(el)[0]!.textContent, '改 labelFormatter 触发重绘').toBe('一月=10pt')
    el.labelFormatter = null
    expect(labelOf(el)[0]!.textContent, '置 null 恢复默认文案').toBe('10')
    expect(el.labelFormatter, 'getter 返回 null').toBeNull()
  })

  it('labelFormatter 异常 / 非字符串返回回退默认文案；返回值纯文本转义防 XSS', () => {
    const el = mount({ type: 'line', data: SINGLE, options: '{"label":true}' })
    el.labelFormatter = () => {
      throw new Error('boom')
    }
    expect(labelOf(el)[0]!.textContent).toBe('10')
    el.labelFormatter = (): string => 42 as unknown as string
    expect(labelOf(el)[0]!.textContent, '非字符串回退默认').toBe('10')
    const evil = '<img src=x onerror=alert(1)>'
    el.labelFormatter = () => evil
    const t = labelOf(el)[0]!
    expect(t.textContent).toBe(evil)
    expect(svgOf(el).innerHTML.includes('<img'), '返回串经 escapeText，不注入元素').toBe(false)
  })

  it('bar 默认 top：柱顶外侧 4px；inside 放柱内顶部（对比色类）；矮柱回退外侧', () => {
    const el = mount({ type: 'bar', data: SINGLE, options: '{"label":true}' })
    const bars = [...svgOf(el).querySelectorAll<SVGRectElement>('rect.bar')]
    const labels = labelOf(el)
    expect(labels.length).toBe(3)
    labels.forEach((t, i) => {
      expect(Number(t.getAttribute('y'))).toBeCloseTo(Number(bars[i]!.getAttribute('y')) - 4, 1)
      expect(t.getAttribute('text-anchor')).toBe('middle')
    })
    const inside = mount({ type: 'bar', data: SINGLE, options: '{"label":{"show":true,"position":"inside"}}' })
    const inLabels = labelOf(inside)
    inLabels.forEach((t, i) => {
      const bar = svgOf(inside).querySelectorAll<SVGRectElement>('rect.bar')[i]!
      expect(Number(t.getAttribute('y'))).toBeCloseTo(Number(bar.getAttribute('y')) + 14, 1)
    })
    // 矮柱（值 1 → 高 11.7 < 20）inside 回退外侧
    const short = mount({
      type: 'bar',
      data: '[{"label":"a","value":1},{"label":"b","value":20}]',
      options: '{"label":{"show":true,"position":"inside"}}',
    })
    const shortBars = [...svgOf(short).querySelectorAll<SVGRectElement>('rect.bar')]
    const shortLabels = labelOf(short)
    expect(Number(shortLabels[0]!.getAttribute('y'))).toBeCloseTo(Number(shortBars[0]!.getAttribute('y')) - 4, 1)
    expect(Number(shortLabels[1]!.getAttribute('y'))).toBeCloseTo(Number(shortBars[1]!.getAttribute('y')) + 14, 1)
  })

  it('bar inside 类走对比色 token（on-shape 用 bg token）', () => {
    const el = mount({ type: 'bar', data: SINGLE, options: '{"label":{"show":true,"position":"inside"}}' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.data-label\.on-shape\s*\{[^}]*var\(--oas-color-bg\)/)
    expect(labelOf(el)[0]!.getAttribute('class')).toContain('on-shape')
  })

  it('horizontal-bar 默认 right：条右端外侧 4px、anchor start；右缘不越出 viewBox（padR 动态加大）', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE, options: '{"label":true}' })
    const bars = [...svgOf(el).querySelectorAll<SVGRectElement>('rect.bar')]
    const labels = labelOf(el)
    expect(labels.length).toBe(3)
    labels.forEach((t, i) => {
      const rightEdge = Number(bars[i]!.getAttribute('x')) + Number(bars[i]!.getAttribute('width'))
      expect(Number(t.getAttribute('x'))).toBeCloseTo(rightEdge + 4, 1)
      expect(t.getAttribute('text-anchor')).toBe('start')
      // 文本锚点不得越出 viewBox 右缘（padR 已按标签估宽动态加大）
      expect(Number(t.getAttribute('x'))).toBeLessThanOrEqual(518)
    })
  })

  it('horizontal-bar inside：条内右端 anchor end；窄条回退外侧', () => {
    const el = mount({ type: 'horizontal-bar', data: SINGLE, options: '{"label":{"show":true,"position":"inside"}}' })
    const bars = [...svgOf(el).querySelectorAll<SVGRectElement>('rect.bar')]
    const labels = labelOf(el)
    labels.forEach((t, i) => {
      const rightEdge = Number(bars[i]!.getAttribute('x')) + Number(bars[i]!.getAttribute('width'))
      expect(Number(t.getAttribute('x'))).toBeCloseTo(rightEdge - 4, 1)
      expect(t.getAttribute('text-anchor')).toBe('end')
    })
    const narrow = mount({
      type: 'horizontal-bar',
      data: '[{"label":"a","value":1},{"label":"b","value":100}]',
      options: '{"label":{"show":true,"position":"inside"}}',
    })
    const nb = svgOf(narrow).querySelector<SVGRectElement>('rect.bar')!
    const nl = labelOf(narrow)[0]!
    const rightEdge = Number(nb.getAttribute('x')) + Number(nb.getAttribute('width'))
    expect(Number(nl.getAttribute('x')), '窄条 inside 回退外侧').toBeCloseTo(rightEdge + 4, 1)
    expect(nl.getAttribute('text-anchor')).toBe('start')
  })

  it('pie 默认 outside：扇区中角外侧 10px、anchor 按左右半区；文案追加占比', () => {
    const el = mount({ type: 'pie', data: SINGLE, options: '{"label":true}' })
    const labels = labelOf(el)
    expect(labels.map((t) => t.textContent)).toEqual(['10 (22%)', '20 (44%)', '15 (33%)'])
    const anchors = labels.map((t) => t.getAttribute('text-anchor'))
    expect(anchors[0]).toBe('start')
    expect(anchors[1]).toBe('start')
    expect(anchors[2], '左半区 end').toBe('end')
    labels.forEach((t, i) => {
      // 外推点距圆心 = r + 10 = 126
      const x = Number(t.getAttribute('x'))
      const y = Number(t.getAttribute('y'))
      const dist = Math.hypot(x - 260, y - 4 - 140)
      expect(dist, `扇区 ${i} 标签在 r+10 处`).toBeCloseTo(126, 0)
    })
  })

  it('pie 过小扇区跳过 outside 标签（防叠字）；inside 放扇区质心', () => {
    const small = mount({
      type: 'pie',
      data: '[{"label":"a","value":1},{"label":"b","value":40},{"label":"c","value":40}]',
      options: '{"label":true}',
    })
    expect(labelOf(small).length, 'sweep < 15° 的扇区跳过').toBe(2)
    const inside = mount({ type: 'pie', data: SINGLE, options: '{"label":{"show":true,"position":"inside"}}' })
    const labels = labelOf(inside)
    expect(labels.length).toBe(3)
    const dist = Math.hypot(Number(labels[0]!.getAttribute('x')) - 260, Number(labels[0]!.getAttribute('y')) - 4 - 140)
    expect(dist, '质心在 0.6r = 69.6 附近').toBeCloseTo(69.6, 0)
  })

  it('donut inside 质心在环带中线（(ir+r)/2 ≈ 94）；polar-area outside 不带占比', () => {
    const donut = mount({ type: 'donut', data: SINGLE, options: '{"label":{"show":true,"position":"inside"}}' })
    const labels = labelOf(donut)
    const dist = Math.hypot(Number(labels[0]!.getAttribute('x')) - 260, Number(labels[0]!.getAttribute('y')) - 4 - 140)
    expect(dist).toBeCloseTo(94, 0)
    const polar = mount({ type: 'polar-area', data: SINGLE, options: '{"label":true}' })
    expect(labelOf(polar).map((t) => t.textContent)).toEqual(['10', '20', '15'])
  })

  it('pie 标签纵向象限：标签 y 与扇区中角 sin 符号一致（屏幕角，非镜像）', () => {
    const el = mount({
      type: 'pie',
      options: '{"label":true}',
      data: '[{"label":"a","value":40},{"label":"b","value":35},{"label":"c","value":25}]',
    })
    const labels = labelOf(el)
    expect(labels.length).toBe(3)
    // mid 屏幕角：S1 -18°（右上，sin<0）、S2 117°（左下，sin>0）、S3 225°（左上，sin<0）
    const offsets = labels.map((t) => Number(t.getAttribute('y')) - 4 - 140)
    expect(offsets[0], 'S1 中线上方').toBeLessThan(0)
    expect(Math.sign(offsets[1]!), 'S2 中线下方（sin>0）').toBe(1)
    expect(offsets[2], 'S3 中线上方').toBeLessThan(0)
    // 精确值（r+10 = 126 外推）：126·sin(mid)
    expect(offsets[0]).toBeCloseTo(-38.9, 0)
    expect(offsets[1]).toBeCloseTo(112.3, 0)
    expect(offsets[2]).toBeCloseTo(-89.1, 0)
    // inside 同走屏幕角（扇区质心也在真实方位）
    const inside = mount({
      type: 'pie',
      options: '{"label":{"show":true,"position":"inside"}}',
      data: '[{"label":"a","value":40},{"label":"b","value":35},{"label":"c","value":25}]',
    })
    const iOff = Number(labelOf(inside)[0]!.getAttribute('y')) - 4 - 140
    expect(iOff, 'inside：S1 质心在中线上方').toBeLessThan(0)
    expect(iOff).toBeCloseTo(69.6 * Math.sin((-18 * Math.PI) / 180), 0)
  })

  it('labelFormatter ctx 带真实系列信息（多系列 seriesIndex/seriesName）', () => {
    const el = mount({ type: 'line', data: MULTI, options: '{"label":true}' })
    const seen: Array<Record<string, unknown>> = []
    el.labelFormatter = (ctx) => {
      seen.push({ ...ctx })
      return 'X'
    }
    expect(labelOf(el).map((t) => t.textContent)).toEqual(['X', 'X', 'X', 'X', 'X', 'X'])
    expect(seen).toEqual([
      { label: '一月', value: 10, seriesIndex: 0, seriesName: 'A' },
      { label: '二月', value: 20, seriesIndex: 0, seriesName: 'A' },
      { label: '三月', value: 15, seriesIndex: 0, seriesName: 'A' },
      { label: '一月', value: 5, seriesIndex: 1, seriesName: 'B' },
      { label: '二月', value: 8, seriesIndex: 1, seriesName: 'B' },
      { label: '三月', value: 12, seriesIndex: 1, seriesName: 'B' },
    ])
  })

  it('惰性求值：label 未开启时不调用宿主 formatter；开启后逐标签调用', () => {
    const el = mount({ type: 'line', data: SINGLE })
    let calls = 0
    el.labelFormatter = () => {
      calls++
      return 'F'
    }
    expect(labelOf(el).length, '未开启无标签').toBe(0)
    expect(calls, '未开启 formatter 零调用').toBe(0)
    el.setAttribute('options', '{"label":true}')
    expect(labelOf(el).length, '开启后 3 标签').toBe(3)
    expect(calls, '开启后每标签一次调用').toBe(3)
    expect(labelOf(el)[0]!.textContent).toBe('F')
  })

  it('stacked-bar 段顶标签 + combo bar 系列标签', () => {
    const stacked = mount({ type: 'stacked-bar', data: MULTI, options: '{"label":true}' })
    expect(labelOf(stacked).length, '6 段标签全部保留（垂直错位 + 水平间距足够，不触发抽稀）').toBe(6)
    const combo = mount({
      type: 'bar',
      options: '{"label":true}',
      data: JSON.stringify({
        labels: ['a', 'b'],
        series: [
          { name: 'S', data: [1, 2] },
          { name: 'L', data: [3, 4], type: 'line' },
        ],
      }),
    })
    // bar 系列有标签（线系列无），1 值矮柱顶部标签存在
    expect(labelOf(combo).length).toBe(2)
  })

  it('radar 默认 top：顶点上方 8px', () => {
    const el = mount({ type: 'radar', data: SINGLE, options: '{"max":20,"label":true}' })
    const labels = labelOf(el)
    expect(labels.length).toBe(3)
    const dots = [...svgOf(el).querySelectorAll<SVGCircleElement>('circle.dot')]
    expect(Number(labels[0]!.getAttribute('y'))).toBeCloseTo(Number(dots[0]!.getAttribute('cy')) - 8, 1)
  })
})

// ==================== 指针仪表盘（type="gauge"） ====================

describe('OASChart 指针仪表盘（type="gauge"）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const GAUGE = JSON.stringify([{ label: '达成率', value: 67.92 }])

  it('渲染轨道弧 / 数值弧 / 5 档刻度线与刻度值 / 指针 / 轴心 / 弧心数值与标题', () => {
    const el = mount({ type: 'gauge', data: GAUGE })
    const svg = svgOf(el)
    expect(svg.querySelectorAll('path.gauge-track').length).toBe(1)
    expect(svg.querySelectorAll('path.gauge-arc').length).toBe(1)
    expect(svg.querySelectorAll('line.gauge-tick').length).toBe(5)
    const axisTexts = [...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent ?? '')
    expect(
      axisTexts.filter((s) => s !== '达成率'),
      '刻度值 0..100（标题除外，无 gauge-tick-text 死类）',
    ).toEqual(['0', '25', '50', '75', '100'])
    expect(axisTexts, '分类标题走 axis-text token').toContain('达成率')
    expect(svg.innerHTML.includes('gauge-tick-text'), '不渲染 gauge-tick-text 死类').toBe(false)
    expect(svg.querySelectorAll('polygon.gauge-needle').length).toBe(1)
    expect(svg.querySelectorAll('circle.gauge-hub').length).toBe(1)
    const value = svg.querySelector('text.gauge-value')!
    expect(value.textContent, '弧心数值按 locale 千分位格式化').toBe('67.92')
    const titleTexts = [...svg.querySelectorAll('text.axis-text')].map((t) => t.textContent)
    expect(titleTexts, '分类标题（axis-text token）').toContain('达成率')
  })

  it('指针形态 options.needle：pointer 尖朝外（首点=针尖在外）、缺省/非法值仍摆锤（首点=轴心）', () => {
    const pointer = mount({ type: 'gauge', data: GAUGE, options: '{"needle":"pointer"}' })
    const pointerPts = svgOf(pointer).querySelector('polygon.gauge-needle')!.getAttribute('points')!.split(' ')
    const [px, py] = pointerPts[0]!.split(',').map(Number) as [number, number]
    expect(px, 'pointer 首点 = 针尖 x（贴刻度带，≠圆心）').toBeCloseTo(340.1, 1)
    expect(py, 'pointer 首点 = 针尖 y').toBeCloseTo(97.1, 1)
    expect(Math.hypot(px - 260, py - 224), '针尖距圆心 ≈ 150（r-18）').toBeCloseTo(150, 0)
    // 缺省：摆锤（首点 = 轴心）
    const pendulum = mount({ type: 'gauge', data: GAUGE })
    expect(
      svgOf(pendulum).querySelector('polygon.gauge-needle')!.getAttribute('points')!.startsWith('260.0,224.0'),
    ).toBe(true)
    // 非法值与空对象回退摆锤
    for (const opt of ['{"needle":"sword"}', '{}']) {
      const el = mount({ type: 'gauge', data: GAUGE, options: opt })
      expect(
        svgOf(el).querySelector('polygon.gauge-needle')!.getAttribute('points')!.startsWith('260.0,224.0'),
        `${opt} 回退摆锤`,
      ).toBe(true)
    }
  })

  it('分块刻度带 options.segments：5 段替代连续轨道；缺省零漂移（1 track 0 band）', () => {
    const banded = mount({ type: 'gauge', data: '[{"label":"达成率","value":25}]', options: '{"segments":5}' })
    const bs = svgOf(banded)
    expect(bs.querySelectorAll('path.gauge-band').length, '5 块分带').toBe(5)
    expect(bs.querySelectorAll('path.gauge-track').length, '连续轨道被分带替代').toBe(0)
    expect(bs.querySelectorAll('path.gauge-arc').length, '数值弧仍连续覆盖').toBe(1)
    // 数值弧随带区内缩：起点 176°（x ≈ 92.4 ≠ 92.0 贴死）、带 banded 平头修饰类
    const arc = bs.querySelector('path.gauge-arc')!
    expect(arc.getAttribute('d')!.startsWith('M 92.4 212.3'), '数值弧起点随带区内缩（176°）').toBe(true)
    expect(arc.getAttribute('class'), '分块模式带 banded 平头修饰类').toContain('banded')
    const css = readShadowStyleText(banded.shadowRoot!)
    expect(css).toMatch(/\.gauge-arc\.banded\s*\{[^}]*stroke-linecap: butt/)
    const plain = mount({ type: 'gauge', data: GAUGE })
    expect(svgOf(plain).querySelectorAll('path.gauge-track').length, '缺省连续轨道（零漂移）').toBe(1)
    expect(svgOf(plain).querySelectorAll('path.gauge-band').length).toBe(0)
    expect(
      svgOf(plain).querySelector('path.gauge-arc')!.getAttribute('class'),
      '连续模式数值弧无 banded 类（圆头满幅）',
    ).not.toContain('banded')
    expect(
      svgOf(plain).querySelector('path.gauge-arc')!.getAttribute('d')!.startsWith('M 92.0 224.0'),
      '连续起点贴 180°',
    ).toBe(true)
    // 非法值回退连续轨道：1（<2）、非整数、99（>40）、字符串
    for (const opt of ['{"segments":1}', '{"segments":2.5}', '{"segments":99}', '{"segments":"x"}']) {
      const el = mount({ type: 'gauge', data: GAUGE, options: opt })
      expect(svgOf(el).querySelectorAll('path.gauge-band').length, `${opt} 不分块`).toBe(0)
      expect(svgOf(el).querySelectorAll('path.gauge-track').length).toBe(1)
    }
  })

  it('bandColors 按块序循环配色（内联 style，colorStyle 转义口径）；缺省不带 style 走轨道 token', () => {
    const el = mount({ type: 'gauge', data: GAUGE, options: '{"segments":5,"bandColors":["#e7f5ff","#a5d8ff"]}' })
    const bands = [...svgOf(el).querySelectorAll<SVGPathElement>('path.gauge-band')]
    expect(bands.length).toBe(5)
    expect(bands[0]!.getAttribute('style'), '块 0 用色 1').toContain('color:#e7f5ff')
    // 内联 color 已落在 element.style（currentColor 消费机制：CSS 正则锁定 color→stroke 链路，
    // 计算样式由浏览器 e2e 复核——happy-dom 的 getComputedStyle 对 SVG 元素不可用，无法算 currentColor）
    expect(bands[0]!.style.color, '块 0 内联 color 进 element.style').toBe('#e7f5ff')
    expect(bands[1]!.getAttribute('style'), '块 1 用色 2').toContain('color:#a5d8ff')
    expect(bands[2]!.getAttribute('style'), '块 2 循环回色 1').toContain('color:#e7f5ff')
    expect(bands[4]!.getAttribute('style'), '块 4（第 5 块）循回色 1（两色循环 0,1,0,1,0）').toContain('color:#e7f5ff')
    const token = mount({ type: 'gauge', data: GAUGE, options: '{"segments":5}' })
    expect(
      svgOf(token).querySelector('path.gauge-band')!.hasAttribute('style'),
      '缺省走轨道 token（无内联 style）',
    ).toBe(false)
    // CSS 契约：分块端口平头（butt）、轨道 round；分块带必须走 currentColor 机制消费内联 color
    // （显式 stroke token 会让 bandColors 视觉无效——5175 实测实证）
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.gauge-band\s*\{[^}]*stroke-linecap: butt/)
    expect(css).toMatch(/\.gauge-band\s*\{[^}]*color: var\(--oas-color-bg-hover\)[^}]*stroke: currentColor/)
    expect(css).toMatch(/\.gauge-track\s*\{[^}]*stroke-linecap: round/)
  })

  it('needle normalize：仅收 pendulum/pointer 枚举，缺省/非法保持 undefined（property 通道直击 setter）', () => {
    const ok = mount({ type: 'gauge', data: GAUGE })
    ok.options = { needle: 'pointer' }
    expect((ok.options as { needle?: string }).needle).toBe('pointer')
    const defaultP = mount({ type: 'gauge', data: GAUGE })
    defaultP.options = { needle: 'pendulum' }
    expect((defaultP.options as { needle?: string }).needle).toBe('pendulum')
    const bad = mount({ type: 'gauge', data: GAUGE })
    bad.options = { needle: 'sword' }
    expect((bad.options as { needle?: string }).needle).toBeUndefined()
    const none = mount({ type: 'gauge', data: GAUGE })
    none.options = {}
    expect((none.options as { needle?: string }).needle).toBeUndefined()
  })

  it('指针黄金串（摆锤式长三角：锐利针尖朝轴心）与轴心 hover 元数据', () => {
    const el = mount({ type: 'gauge', data: GAUGE, options: '{"tooltip":true}' })
    const svg = svgOf(el)
    const needle = svg.querySelector('polygon.gauge-needle')!
    expect(needle.getAttribute('points'), '摆锤三点（len=r-18、halfW=8、67.92 档）').toBe(
      '260.0,224.0 346.8,101.4 333.3,92.9',
    )
    const hub = svg.querySelector('circle.gauge-hub')!
    expect(hub.querySelector('title')!.textContent, '轴心 title 与弧/针同口径').toBe('达成率: 67.92')
    expect(hub.hasAttribute('data-chart-datum'), '轴心带 datum 元数据（无 hover 死区）').toBe(true)
  })

  it('数值弧从 180° 左端扫到比例角（67.92 → 122.3° 短弧）；满量程不越界', () => {
    const el = mount({ type: 'gauge', data: GAUGE })
    const d = svgOf(el).querySelector('path.gauge-arc')!.getAttribute('d')!
    expect(d.startsWith('M 92.0 224.0'), '起点在 180° 左端').toBe(true)
    expect(d).toContain('A 168 168 0 0 1')
    const full = mount({ type: 'gauge', data: '[{"label":"a","value":120}]' })
    const fd = svgOf(full).querySelector('path.gauge-arc')!.getAttribute('d')!
    expect(fd, '越界夹取到 max：半圆整弧到右端 428').toBe('M 92.0 224.0 A 168 168 0 0 1 428.0 224.0')
  })

  it('越界夹取：负值归 min（无数值弧）；min/max 量程（75/50..100 → 比例 0.5 顶点）', () => {
    const neg = mount({ type: 'gauge', data: '[{"label":"a","value":-5}]' })
    expect(svgOf(neg).querySelector('path.gauge-arc'), 'ratio 0 不渲染弧（round-cap 零长圆点）').toBeNull()
    const scaled = mount({ type: 'gauge', data: '[{"label":"a","value":75}]', options: '{"min":50,"max":100}' })
    const d = svgOf(scaled).querySelector('path.gauge-arc')!.getAttribute('d')!
    expect(d, '比例 0.5 → 弧到顶点 (260, 56)').toBe('M 92.0 224.0 A 168 168 0 0 1 260.0 56.0')
  })

  it('max 非有限或 max <= min 回退 0..100', () => {
    const el = mount({ type: 'gauge', data: '[{"label":"a","value":50}]', options: '{"max":10,"min":100}' })
    const d = svgOf(el).querySelector('path.gauge-arc')!.getAttribute('d')!
    expect(d, '回退 0..100：50 → 比例 0.5 顶点').toBe('M 92.0 224.0 A 168 168 0 0 1 260.0 56.0')
    const bad = mount({ type: 'gauge', data: '[{"label":"a","value":50}]', options: '{"max":null}' })
    expect(svgOf(bad).querySelector('path.gauge-arc')).toBeInstanceOf(SVGPathElement)
  })

  it('aria-label 缺省走 i18n 并拼接标题；自定义属性优先', () => {
    const el = mount({ type: 'gauge', data: GAUGE })
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('仪表盘: 达成率')
    const bare = mount({ type: 'gauge', data: '[{"label":"","value":10}]' })
    expect(wrapperOf(bare).getAttribute('aria-label'), '空标题不拼接').toBe('仪表盘')
    const custom = mount({ type: 'gauge', data: GAUGE, 'aria-label': '自定义' })
    expect(wrapperOf(custom).getAttribute('aria-label')).toBe('自定义')
  })

  it('label:false / {show:false} 隐藏弧心数值与分类标题；labelFormatter 自定义弧心文案并收到标题/值 ctx', () => {
    const off = mount({ type: 'gauge', data: GAUGE, options: '{"label":false}' })
    expect(svgOf(off).querySelector('text.gauge-value')).toBeNull()
    // 分类标题（axis-text）同步隐藏：axis-text 仅剩 5 个刻度值（不含「达成率」）
    const offTitles = [...svgOf(off).querySelectorAll('text.axis-text')].map((t) => t.textContent)
    expect(offTitles, '分类标题随 label:false 隐藏').not.toContain('达成率')
    expect(offTitles.length, '刻度值不受影响').toBe(5)
    const off2 = mount({ type: 'gauge', data: GAUGE, options: '{"label":{"show":false}}' })
    expect(svgOf(off2).querySelector('text.gauge-value')).toBeNull()
    // 惰性求值：label 关闭时宿主 formatter 零调用
    let calls = 0
    off.labelFormatter = () => {
      calls++
      return 'F'
    }
    expect(calls, 'label:false 下 formatter 零调用').toBe(0)
    // 开启（缺省显示）：formatter 收到标题/值 ctx
    const seen: Array<Record<string, unknown>> = []
    const el = mount({ type: 'gauge', data: GAUGE })
    el.labelFormatter = (ctx) => {
      seen.push({ ...ctx })
      return `达标 ${ctx.value}%`
    }
    expect(svgOf(el).querySelector('text.gauge-value')!.textContent).toBe('达标 67.92%')
    expect(seen, 'gauge ctx：标题/值/系列下标 0/无名系列不注入').toEqual([
      { label: '达成率', value: 67.92, seriesIndex: 0 },
    ])
  })

  it('配色：options.colors[0] 覆盖数值弧与指针（color 内联 style）；缺省走 primary（c0）', () => {
    const el = mount({ type: 'gauge', data: GAUGE, options: '{"colors":["#123456"]}' })
    expect(svgOf(el).querySelector('path.gauge-arc')!.getAttribute('style')).toContain('color:#123456')
    expect(svgOf(el).querySelector('polygon.gauge-needle')!.getAttribute('style')).toContain('color:#123456')
    const plain = mount({ type: 'gauge', data: GAUGE })
    expect(svgOf(plain).querySelector('path.gauge-arc')!.getAttribute('class')).toContain('c0')
  })

  it('title 与 datumAttrs：options.tooltip 开启时 hover 出浮层并派发 oas-chart-tooltip', () => {
    const el = mount({ type: 'gauge', data: GAUGE, options: '{"tooltip":true}' })
    const arc = svgOf(el).querySelector('path.gauge-arc')!
    expect(arc.querySelector('title')!.textContent).toBe('达成率: 67.92')
    expect(arc.hasAttribute('data-chart-datum')).toBe(true)
    const needle = svgOf(el).querySelector('polygon.gauge-needle')!
    expect(needle.querySelector('title')!.textContent).toBe('达成率: 67.92')
    const tip = tipOf(el)!
    hover(arc)
    expect(tip.getAttribute('data-visible')).toBe('true')
    expect(tip.textContent).toBe('达成率: 67.92')
    // 事件派发
    const seen: unknown[] = []
    el.addEventListener('oas-chart-tooltip', (e) => seen.push((e as CustomEvent).detail))
    hover(needle)
    expect(seen.length).toBe(1)
  })

  it('RTL 不镜像：dir=rtl 下渲染产出与 LTR 逐字节一致', () => {
    const ltr = mount({ type: 'gauge', data: GAUGE })
    const ltrHtml = svgOf(ltr).innerHTML
    ltr.remove()
    document.documentElement.setAttribute('dir', 'rtl')
    const rtl = mount({ type: 'gauge', data: GAUGE })
    expect(svgOf(rtl).innerHTML).toBe(ltrHtml)
  })
})

// ==================== 转化漏斗图（type="funnel"） ====================

describe('OASChart 转化漏斗图（type="funnel"）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const labelOf = (el: OASChart): SVGTextElement[] =>
    [...svgOf(el).querySelectorAll('text.data-label')] as SVGTextElement[]

  const FUNNEL = JSON.stringify({
    labels: ['简历', '初筛', '面试', '录用'],
    series: [{ name: '招聘', data: [200, 100, 50, 10] }],
  })

  it('渲染 4 层梯形（相邻层边界宽度衔接）；首层满宽、末层自身宽收尾', () => {
    const el = mount({ type: 'funnel', data: FUNNEL })
    const layers = [...svgOf(el).querySelectorAll<SVGPathElement>('path.funnel-layer')]
    expect(layers.length).toBe(4)
    const ws = layers.map((p) => {
      const nums = (p.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
      return nums
    })
    // layer0: M 40 20 L 380 20（顶宽 340，cx=210 居中）
    expect(ws[0]![0]).toBeCloseTo(40, 1)
    expect(ws[0]![2]).toBeCloseTo(380, 1)
    // layer0 底部两 x 与 layer1 顶部两 x 一致（衔接；注意底部序为右→左、顶部序为左→右）
    const bottom0 = [ws[0]![4], ws[0]![6]]
    const top1 = [ws[1]![0], ws[1]![2]]
    expect(top1[0]).toBeCloseTo(bottom0[1]!, 1)
    expect(top1[1]).toBeCloseTo(bottom0[0]!, 1)
    const bottom1 = [ws[1]![4], ws[1]![6]]
    const top2 = [ws[2]![0], ws[2]![2]]
    expect(top2[0]).toBeCloseTo(bottom1[1]!, 1)
    expect(top2[1]).toBeCloseTo(bottom1[0]!, 1)
    // 末层顶宽 = 底宽（自身 17）
    expect(Math.abs(ws[3]![2]! - ws[3]![0]!)).toBeCloseTo(Math.abs(ws[3]![6]! - ws[3]![4]!), 1)
  })

  it('0 值阶段给最小 2px 细条；全 0 返回空图形；单层矩形', () => {
    const zero = mount({
      type: 'funnel',
      data: JSON.stringify({ labels: ['a', 'b', 'c'], series: [{ name: 'S', data: [100, 0, 50] }] }),
    })
    const layers = [...svgOf(zero).querySelectorAll<SVGPathElement>('path.funnel-layer')]
    const nums = (layers[1]!.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
    expect(nums[2]! - nums[0]!, '0 值层宽 = 2px').toBeCloseTo(2, 1)
    const allZero = mount({
      type: 'funnel',
      data: JSON.stringify({ labels: ['a', 'b'], series: [{ name: 'S', data: [0, 0] }] }),
    })
    expect(svgOf(allZero).innerHTML, '全 0 不画').toBe('')
    const single = mount({
      type: 'funnel',
      data: JSON.stringify({ labels: ['a'], series: [{ name: 'S', data: [80] }] }),
    })
    const sl = svgOf(single).querySelector<SVGPathElement>('path.funnel-layer')!
    const sn = (sl.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
    expect(sn[2]! - sn[0]!, '单层顶宽 = 340').toBeCloseTo(340, 1)
    expect(Math.abs(sn[6]! - sn[4]!), '单层底宽 = 340（矩形）').toBeCloseTo(340, 1)
  })

  it('title 与 tooltip ctx：percent 为相对首阶段的整数转化率；首阶段 0 不给 percent', () => {
    const el = mount({ type: 'funnel', data: FUNNEL, options: '{"tooltip":true}' })
    const titles = [...svgOf(el).querySelectorAll('path.funnel-layer title')].map((t) => t.textContent)
    expect(titles).toEqual(['简历: 200 (100%)', '初筛: 100 (50%)', '面试: 50 (25%)', '录用: 10 (5%)'])
    const el2 = mount({
      type: 'funnel',
      options: '{"tooltip":true}',
      data: JSON.stringify({ labels: ['a', 'b'], series: [{ name: 'S', data: [0, 5] }] }),
    })
    const seen: Array<Record<string, unknown>> = []
    el2.addEventListener('oas-chart-tooltip', (e) => seen.push((e as CustomEvent).detail as Record<string, unknown>))
    const layer = svgOf(el2).querySelector('.funnel-layer[data-chart-datum]')!
    layer.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(seen[0]!.label).toBe('a')
    expect('percent' in seen[0]!, '首阶段为 0 时不给 percent').toBe(false)
  })

  it('datumAttrs 完整（label/value/seriesName）；配色按阶段循环 c0..，1px 底色描边', () => {
    const el = mount({ type: 'funnel', data: FUNNEL, options: '{"tooltip":true}' })
    const first = svgOf(el).querySelector<SVGPathElement>('path.funnel-layer')!
    expect(first.getAttribute('data-tip-label')).toBe('简历')
    expect(first.getAttribute('data-tip-value')).toBe('200')
    expect(first.getAttribute('data-tip-series')).toBe('招聘')
    expect(first.getAttribute('data-tip-series-index')).toBe('0')
    const classes = [...svgOf(el).querySelectorAll('path.funnel-layer')].map((p) => p.getAttribute('class'))
    expect(classes[0]).toContain('c0')
    expect(classes[3]).toContain('c3')
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toMatch(/\.funnel-layer\s*\{[^}]*var\(--oas-color-bg\)/)
  })

  it('options.colors 按阶段覆盖；label 显示「标签 数值 (xx%)」：宽层 inside 居中、窄层外侧', () => {
    const el = mount({ type: 'funnel', data: FUNNEL, options: '{"colors":["#111","#222","#333","#444"]}' })
    const layers = [...svgOf(el).querySelectorAll('path.funnel-layer')]
    expect(layers[0]!.getAttribute('style')).toContain('color:#111')
    expect(layers[3]!.getAttribute('style')).toContain('color:#444')
    const labels = [...svgOf(el).querySelectorAll('text.data-label')]
    expect(labels.length).toBe(4)
    expect(labels[0]!.textContent).toBe('简历 200 (100%)')
    expect(labels[0]!.getAttribute('text-anchor'), '宽层 inside 居中').toBe('middle')
    expect(Number(labels[0]!.getAttribute('x'))).toBeCloseTo(210, 1)
    expect(labels[3]!.getAttribute('text-anchor'), '窄层外侧').toBe('start')
    expect(Number(labels[3]!.getAttribute('x')), '外侧锚在梯形右缘 + 8').toBeCloseTo(226.5, 1)
  })

  it('强制 position outside / inside；inside 放不下回退外侧；label:false 隐藏全部标签', () => {
    const outside = mount({ type: 'funnel', data: FUNNEL, options: '{"label":{"show":true,"position":"outside"}}' })
    const anchors = [...svgOf(outside).querySelectorAll('text.data-label')].map((t) => t.getAttribute('text-anchor'))
    expect(anchors.every((a) => a === 'start')).toBe(true)
    const inside = mount({ type: 'funnel', data: FUNNEL, options: '{"label":{"show":true,"position":"inside"}}' })
    const insideAnchors = [...svgOf(inside).querySelectorAll('text.data-label')].map((t) =>
      t.getAttribute('text-anchor'),
    )
    expect(insideAnchors[0]).toBe('middle')
    expect(insideAnchors[3], '末层 17px 放不下 → 回退外侧').toBe('start')
    const off = mount({ type: 'funnel', data: FUNNEL, options: '{"label":false}' })
    expect(svgOf(off).querySelectorAll('text.data-label').length).toBe(0)
    // 惰性求值：label 关闭时宿主 formatter 零调用
    let calls = 0
    off.labelFormatter = () => {
      calls++
      return 'F'
    }
    expect(calls, 'label:false 下 formatter 零调用').toBe(0)
  })

  it('funnel labelFormatter ctx：带 seriesName 与首阶段转化率 percent（首层 100%）', () => {
    const el = mount({ type: 'funnel', data: FUNNEL, options: '{"label":true}' })
    const seen: Array<Record<string, unknown>> = []
    el.labelFormatter = (ctx) => {
      seen.push({ ...ctx })
      return `${ctx.label}·${ctx.percent}`
    }
    const texts = labelOf(el).map((t) => t.textContent)
    expect(texts, 'formatter 逐层生效（200/100/50/10 → round 相对首阶段）').toEqual([
      '简历·100',
      '初筛·50',
      '面试·25',
      '录用·5',
    ])
    expect(seen.length).toBe(4)
    expect(seen[0], '首层 ctx（seriesName + percent 100）').toEqual({
      label: '简历',
      value: 200,
      seriesIndex: 0,
      seriesName: '招聘',
      percent: 100,
    })
    expect(seen[3], '末层 ctx（percent 5）').toEqual({
      label: '录用',
      value: 10,
      seriesIndex: 0,
      seriesName: '招聘',
      percent: 5,
    })
  })

  it('funnel 标签抽稀：多层窄梯形外侧标签过碰撞抽稀（层多不叠字）', () => {
    const labels = Array.from({ length: 16 }, (_, i) => `阶段${i + 1}`)
    const values = labels.map((_, i) => 1600 - i * 95)
    const el = mount({
      type: 'funnel',
      options: '{"label":true}',
      data: JSON.stringify({ labels, series: [{ name: 'S', data: values }] }),
    })
    const n = labelOf(el).length
    expect(n, '16 层外侧标签（层中距 15.25 < 盒高+间距）必须抽稀').toBeLessThan(16)
    expect(n, '仍保留若干标签').toBeGreaterThan(4)
    // 保留的标签相互不叠字（垂直距 ≥ 盒高 + 间距）
    const ys = labelOf(el)
      .map((t) => Number(t.getAttribute('y')))
      .sort((a, b) => a - b)
    for (let i = 1; i < ys.length; i++) {
      expect(ys[i]! - ys[i - 1]!, '相邻保留标签不叠').toBeGreaterThanOrEqual(14)
    }
  })

  it('funnel 外侧标签右缘夹取：超宽文本锚点夹回右缘并改 anchor end', () => {
    const el = mount({
      type: 'funnel',
      options: '{"label":{"show":true,"position":"outside"}}',
      data: JSON.stringify({
        labels: ['超长阶段名称用于撑爆右侧留白的测试标签'],
        series: [{ name: 'S', data: [100] }],
      }),
    })
    const t = labelOf(el)[0]!
    expect(t.getAttribute('text-anchor'), '被夹改 end').toBe('end')
    expect(Number(t.getAttribute('x')), '锚点夹到右缘 W-4').toBe(516)
  })

  it('负值夹 0；aria-label 缺省走 i18n（漏斗图）；RTL 逐字节一致', () => {
    const el = mount({ type: 'funnel', data: FUNNEL })
    expect(wrapperOf(el).getAttribute('aria-label')).toBe('漏斗图')
    const neg = mount({
      type: 'funnel',
      data: JSON.stringify({ labels: ['a', 'b'], series: [{ name: 'S', data: [100, -5] }] }),
    })
    const layers = [...svgOf(neg).querySelectorAll<SVGPathElement>('path.funnel-layer')]
    const nums = (layers[1]!.getAttribute('d') ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? []
    expect(nums[2]! - nums[0]!, '负值夹 0 → 2px 细条').toBeCloseTo(2, 1)
    const ltr = mount({ type: 'funnel', data: FUNNEL })
    const ltrHtml = svgOf(ltr).innerHTML
    ltr.remove()
    document.documentElement.setAttribute('dir', 'rtl')
    const rtl = mount({ type: 'funnel', data: FUNNEL })
    expect(svgOf(rtl).innerHTML).toBe(ltrHtml)
  })
})
