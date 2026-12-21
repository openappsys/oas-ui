import { escapeText, escapeAttr } from '@oas-ui/core/escape'
import { OASElement } from '@oas-ui/core/oas-element'
import { computePosition, getViewportRect } from '../../overlay/floating/index.js'
import { resolveDirection } from '../../shared/direction.js'
import { resolveElementLocale } from '../../shared/element-locale.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { formatTick, niceTicks, type ChartTicks } from './ticks.js'
import {
  formatChartValue,
  estimateLabelWidth,
  normalizeLabelOptions,
  thinLabelBoxes,
  gaugeRatio,
  gaugeAngleDeg,
  polarPoint,
  gaugeBandArcs,
  gaugeArcPath,
  gaugeScaleTicks,
  gaugeNeedlePendulum,
  gaugeNeedlePointer,
  funnelLayers,
  type ChartLabelOptions,
  type ChartLabelPosition,
} from './chart-geometry.js'

export type { ChartLabelOptions, ChartLabelPosition }

export type ChartType =
  | 'line'
  | 'bar'
  | 'pie'
  | 'area'
  | 'donut'
  | 'stacked-bar'
  | 'radar'
  | 'polar-area'
  | 'horizontal-bar'
  | 'gauge'
  | 'funnel'

export interface ChartDatum {
  label: string
  value: number
}

export interface ChartSeries {
  name: string
  data: number[]
  /** 系列级图型覆盖（组合图）：'bar' | 'line' | 'area'，缺省/非法继承顶层 type */
  type?: 'bar' | 'line' | 'area'
  /** 系列绑定的 y 轴下标（双轴）：0 左（默认）| 1 右；仅直角坐标系图型消费 */
  yAxisIndex?: 0 | 1
}

export interface ChartData {
  labels: string[]
  series: ChartSeries[]
}

/** 单个数据点的悬停上下文（opt-in 浮层与 `oas-chart-tooltip` 事件共用同一形状） */
export interface ChartTooltipContext {
  /** 分类标签（`data.labels[i]`） */
  label: string
  /** 该数据点的数值 */
  value: number
  /** 系列名（单系列数组数据/无名系列不提供） */
  seriesName?: string
  /** 系列下标（饼系按分类着色，恒为 0） */
  seriesIndex: number
  /** 占比（整数百分比；仅饼/环形图按分类份额给出，其余图型不提供） */
  percent?: number
}

export interface ChartOptions {
  /** 折线平滑曲线（默认 false） */
  smooth?: boolean
  /** 自定义系列配色（覆盖默认 token 色，可传 CSS 变量或任意色值） */
  colors?: string[]
  /** 是否显示图例（默认多系列时显示） */
  showLegend?: boolean
  /** 面积图垂直渐变填充（默认 false 纯色半透明；true 时顶部系列色 0.35 → 底部全透明） */
  gradient?: boolean
  /** radar 全局量程上限（缺省取全系列 max 走 niceTicks；v1 全局统一量程，不做 per-dim） */
  max?: number
  /** radar 网格形态：'polygon' 同心多边形（默认）| 'circle' 同心圆 */
  radarShape?: 'polygon' | 'circle'
  /** 双轴：y 轴数组。第 2 项存在且两侧均有 series.yAxisIndex 绑定系列才启用双轴（缺侧按单轴，不渲染空轴）；name 为轴名（渲染在轴顶） */
  yAxis?: [{ name?: string }, { name?: string }?]
  /**
   * x 轴分类标签旋转角度（0–90 度，默认 0）。缺省 0 时标签水平、按可用宽度自动抽稀（autoSkip）；
   * >0 时标签绕刻度锚点顺时针旋转（列首贴刻度向右下倾斜），并按旋转后包围盒宽度继续抽稀兜底，
   * 同时抬高绘图区为标签腾出底部留白。非法/非数字按 0，超范围夹到 0–90。
   */
  xLabelRotate?: number
  /** gauge 量程下限（默认 0；有限数才收；max <= min 时量程整体回退 0..100） */
  min?: number
  /** gauge 指针形态：'pendulum' 摆锤式长三角（默认，尖朝轴心、宽底贴近刻度带）| 'pointer' 尖朝外细针（锐利针尖对准刻度，主流图表库惯例）；缺省/非法值按 pendulum */
  needle?: 'pendulum' | 'pointer'
  /** gauge 分块刻度带：2..40 整数才收（缺省/非法 = 连续轨道零漂移）；分块替代单条轨道，块间 4° 间隙 */
  segments?: number
  /** 分块刻度带配色（按块序循环，可传 CSS 变量/色值）；仅 segments 分块时生效，缺省全部走轨道 token——可与 segments 搭配做量程色阶（色深编码量程区间，读屏由 aria 冗余） */
  bandColors?: string[]
  /**
   * 常驻数据标签：`true` 等价 `{ show: true }`；缺省/`false` 关闭（既有输出零漂移）。
   * `position` 缺省按图型选位（折线/面积/雷达点上方、柱顶外侧、横向条右端、饼/环外侧、
   * 漏斗自动内外），仅接受该图型支持的枚举值，非法/不支持值回退缺省。
   */
  label?: boolean | ChartLabelOptions
  /**
   * opt-in 自定义悬停浮层（默认 false）：关闭时只用原生 `<title>`（零浮层节点）；
   * 开启后在 shadow 内建单例浮层（`part="tooltip"`），并在 hover 数据图元时派发
   * `oas-chart-tooltip`（宿主 `preventDefault()` 即接管、不显示默认浮层）。
   */
  tooltip?: boolean
}

/** 默认系列配色（只用 token，含暗色变体）；8 色循环，避免 >4 类别回落首色 */
const PALETTE = [
  'var(--oas-color-primary)',
  'var(--oas-color-success)',
  'var(--oas-color-warning)',
  'var(--oas-color-danger)',
  'var(--oas-preset-purple-text)',
  'var(--oas-preset-cyan-text)',
  'var(--oas-preset-magenta-text)',
  'var(--oas-preset-geekblue-text)',
]

/** 折线图配色类：color 继承 → 元素 stroke/fill 用 currentColor */
const SWATCH_CLASSES = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']

/** 环形图镂空比例（内半径 = 外半径 × 该值） */
const DONUT_HOLE_RATIO = 0.62
/** 饼系 inside 标签的质心半径比例（pie：0.6r；donut 用环带中线 (ir+r)/2；polar 用扇区半径中线） */
const SECTOR_LABEL_INNER_RATIO = 0.6
/** 扇区常驻标签的最小角跨度（度）：过小扇区跳过防叠字 */
const SECTOR_LABEL_MIN_SWEEP = 15
/** gauge 半圆几何（viewBox 内）：圆心与半径 */
const GAUGE_CX = 260
const GAUGE_CY = 224
const GAUGE_R = 168
/** 漏斗绘图区：梯形居中于 x=210、满宽 340（右侧预留 140px 放外侧标签），纵向 20..260 */
const FUNNEL_CX = 210
const FUNNEL_MAX_W = 340
const FUNNEL_TOP_Y = 20
const FUNNEL_BOTTOM_Y = 260
const FUNNEL_GAP = 4

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
[part='wrapper'] {
  display: block;
}
svg {
  display: block;
  width: 100%;
  height: auto;
  /* 图表文字 anchor 全按几何方位给出（刻度贴左/右缘、radar 顶点外推）。
     direction 是继承属性：宿主 dir=rtl 会翻转 text-anchor start/end 的视觉语义
     （刻度压进绘图区、轴名裁出 viewBox）——图表是坐标语义内容，与书写方向正交
     （同 equation/code 的 direction:ltr 先例），在此钉死 ltr */
  direction: ltr;
}
[hidden] {
  display: none !important;
}
.axis-line {
  stroke: var(--oas-color-border);
}
.axis-text {
  fill: var(--oas-color-text-secondary);
  font-size: 12px;
}
.axis-label {
  fill: var(--oas-color-text-secondary);
  font-size: 12px;
  text-anchor: middle;
}
/* 双轴轴名（轴顶标注，text-anchor 由渲染按左右归属给出） */
.axis-name {
  fill: var(--oas-color-text-secondary);
  font-size: 11px;
}
/* 系列配色：通过 color 继承到 SVG 元素（stroke/fill 用 currentColor） */
.c0 { color: var(--oas-color-primary); }
.c1 { color: var(--oas-color-success); }
.c2 { color: var(--oas-color-warning); }
.c3 { color: var(--oas-color-danger); }
.c4 { color: var(--oas-preset-purple-text); }
.c5 { color: var(--oas-preset-cyan-text); }
.c6 { color: var(--oas-preset-magenta-text); }
.c7 { color: var(--oas-preset-geekblue-text); }
/* 折线 */
.line-path {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.dot {
  fill: currentColor;
  stroke: var(--oas-color-bg);
  stroke-width: 1.5;
}
/* 面积图填充：折线下方半透明区域（多系列叠加时仍可读） */
.area-path {
  fill: currentColor;
  opacity: 0.18;
}
/* 柱状 */
.bar {
  fill: currentColor;
}
/* 横向条分类标签：贴绘图区左缘（右对齐）。锚点写在样式里而非表现属性——
   .axis-label 的 text-anchor: middle 会压过表现属性，横向条需要 end 对齐 */
.category-label {
  fill: var(--oas-color-text-secondary);
  font-size: 12px;
  text-anchor: end;
}
/* 饼图 */
.slice {
  fill: currentColor;
  stroke: var(--oas-color-bg);
  stroke-width: 1;
}
/* 径向网格参考圈（polar-area 同心圈 / radar 圆形网格）：token 描边、无填充 */
.grid-ring {
  fill: none;
  stroke: var(--oas-color-border);
}
/* 雷达图：维度轴线和量程网格同 token，系列轮廓走折线描边规格 */
.radar-axis {
  stroke: var(--oas-color-border);
}
.radar-line {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.radar-area {
  fill: currentColor;
  opacity: 0.18;
}
/* 图例 */
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--oas-space-3);
  margin-top: var(--oas-space-2);
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: currentColor;
}
/* ===== 常驻数据标签（options.label）：纯文本数值，anchor/位置由渲染按方位给出 ===== */
.data-label {
  fill: var(--oas-color-text-primary);
  font-size: 12px;
}
/* 数据标签落在色块内部（柱内 / 条内 inside）：对比文字走 bg token（暗色自动可读） */
.data-label.on-shape {
  fill: var(--oas-color-bg);
}
/* ===== 指针仪表盘（type="gauge"）：180° 上半圆轨道 + 数值弧 + 指针 + 弧心读数 ===== */
.gauge-track {
  fill: none;
  stroke: var(--oas-color-bg-hover);
  stroke-width: 14;
  stroke-linecap: round;
}
/* 分块刻度带：端口平头（butt），块间 4° 间隙才干净；color 走 token、stroke 恒 currentColor——
   bandColors 内联 color 由此被消费（与 needle/arc 同机制），缺省继承轨道 token 色 */
.gauge-band {
  color: var(--oas-color-bg-hover);
  stroke: currentColor;
  fill: none;
  stroke-width: 14;
  stroke-linecap: butt;
}
.gauge-arc {
  fill: none;
  stroke: currentColor;
  stroke-width: 14;
  stroke-linecap: round;
}
/* 分块模式数值弧：随带区内缩、端口平头（与分块带对齐，不遮块间间隙）；连续模式 round 不变 */
.gauge-arc.banded {
  stroke-linecap: butt;
}
.gauge-tick {
  stroke: var(--oas-color-border);
}
.gauge-value {
  fill: var(--oas-color-text-primary);
  font-size: 24px;
  font-weight: 600;
}
.gauge-needle {
  fill: currentColor;
}
.gauge-hub {
  fill: currentColor;
  stroke: var(--oas-color-bg);
  stroke-width: 1.5;
}
/* ===== 转化漏斗图（type="funnel"）：纵向梯形层，1px 底色描边分隔（与饼系同口径） ===== */
.funnel-layer {
  fill: currentColor;
  stroke: var(--oas-color-bg);
  stroke-width: 1;
}
/* 空态 */
.empty {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 160px;
  padding: var(--oas-space-4);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
/* ===== opt-in 自定义悬停浮层（options.tooltip）=====
   反色浮层与 tooltip 组件同源 token（暗色自动可读）；fixed 定位 + 视口夹取由 floating 引擎计算；
   pointer-events:none 防浮层遮挡数据图元触发 pointerout 抖动。
   节点只在 tooltip 开启时创建（默认零浮层节点），关闭即销毁。 */
.chart-tooltip {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + 1000);
  max-width: min(60vw, 360px);
  box-sizing: border-box;
  padding: var(--oas-space-1) var(--oas-space-2);
  background: var(--oas-tooltip-bg, var(--oas-color-text-primary));
  color: var(--oas-tooltip-color, var(--oas-color-bg));
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-sm);
  line-height: 1.6;
  word-break: break-word;
  pointer-events: none;
  display: none;
}
.chart-tooltip[data-visible='true'] {
  display: block;
}
/* 数据更新动画：prefers-reduced-motion 时全局/局部关闭 */
@media (prefers-reduced-motion: no-preference) {
  .bar.animate {
    transform-box: fill-box;
    transform-origin: bottom;
    animation: oas-chart-grow 0.5s var(--oas-ease-out);
  }
  /* 横向条从左侧基线向右生长（与竖条的自底向上互补） */
  .bar.horizontal.animate {
    transform-origin: left;
    animation-name: oas-chart-grow-x;
  }
  .slice.animate,
  .line-path.animate,
  .dot.animate,
  .area-path.animate,
  .radar-area.animate,
  .radar-line.animate {
    animation: oas-chart-fade 0.5s var(--oas-ease-out);
  }
}
@keyframes oas-chart-grow {
  from { transform: scaleY(0); }
}
@keyframes oas-chart-grow-x {
  from { transform: scaleX(0); }
}
@keyframes oas-chart-fade {
  from { opacity: 0; }
}
/* 高对比模式（forced-colors: active）兜底：反色底/文字被系统色覆盖后浮层与页面同色难辨 →
   1px 系统色描边保住边界（描边落在浮层自身盒内，不参与定位计算） */
@media (forced-colors: active) {
  .chart-tooltip[data-visible='true'] {
    border: 1px solid CanvasText;
  }
}
`

// 内部坐标系（viewBox），width:100% 等比缩放
const W = 520
const H = 280
const PAD = { l: 42, r: 12, t: 16, b: 30 }
/** 双轴模式右缘留白（对称左轴刻度列宽） */
const PAD_R_DUAL = 42
/** y 轴刻度档数（区间数）；radar 4 层网格同口径 */
const TICK_SEGMENTS = 4
/** y 轴刻度文字与轴线的间距（user 单位，既有值） */
const TICK_GAP = 8
/** 字形抗锯齿余量：按标签实测宽推导留白时在贴边处留 2 user 单位，不靠拍脑袋加宽 */
const TICK_EDGE = 2
/** x 轴旋转标签：轴基线到标签锚点的间距（user 单位） */
const X_LABEL_GAP = 10
/** x 轴旋转标签：行高余量（font-size 12px 的布局行盒 ≈14px，用于算底留白与竖排占宽） */
const X_LABEL_LINE = 14
/** 横向条形图底部留白：轴基线 + 刻度文字（12px 行盒，文字基线在轴下方 16 user 单位） */
const HB_PAD_B = 26
/** 横向条形图刻度文字与轴基线的距离（文字基线） */
const HB_TICK_DY = 16

/**
 * oas-chart —— 自研 SVG 图表（零第三方引擎）。
 *
 * 属性（kebab-case）：
 * - `type`：line / bar / pie / area / donut / stacked-bar / radar / polar-area / horizontal-bar /
 *   gauge / funnel，默认 line
 * - `data`：JSON 字符串（数组单系列 `[{label,value}]` 或对象多系列
 *   `{labels:[...], series:[{name,data:[...]}]}`），property `data` 优先
 * - `options`：JSON 字符串（smooth / colors / showLegend / gradient / max / min / needle / radarShape /
 *   xLabelRotate / yAxis / tooltip / label）
 * - `locale`：刻度与轴文本格式化的生效 locale（自身 > config-provider > 全局，非法标签安全回落）
 * - property 通道：`tooltipFormatter` / `labelFormatter`（函数，JSON 无法表达，只能走 JS）
 *
 * 渲染：SVG path/rect/circle 手写折线/柱状/横向条/饼图/面积/环形/堆叠柱状/雷达/极区/仪表盘/漏斗；
 * 坐标轴刻度 + 网格线；每个数据点带原生 `<title>` 悬停显示数值（`options.tooltip` 开启后叠加
 * 内置浮层）；`options.label` 开启常驻数据标签（纯文本、按图型选位、贪心碰撞抽稀）；
 * 数据更新整体重绘（qrcode 同模式）。
 * 颜色只用 token（primary/success/warning/danger 系列，可 options.colors 覆盖）。
 * ARIA：容器 role="img" + aria-label（组件属性优先，缺省按类型走 i18n；gauge 拼接标题）。
 * 空态：无/非法数据 → 空态占位。
 */
export class OASChart extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'type',
      'data',
      'options',
      'aria-label',
      'portal',
      // 刻度/轴文本格式化的生效 locale（自身 > provider > 全局，非法标签安全回落；详见 shared/element-locale）
      'locale',
    ]
  }

  private dataProp: ChartData | null = null
  private optionsProp: ChartOptions | null = null
  /** portal 会话：默认开启——浮层移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private tooltipSession: OverlayPortalSession | null = null

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步（浮层可见 → 移入宿主；隐藏 → 拆会话还原） */
  private syncTooltipPortal(): void {
    const moved = this.tooltipEl
    if (!moved || moved.getAttribute('data-visible') !== 'true' || !this.portalOn()) {
      this.tooltipSession?.destroy()
      this.tooltipSession = null
      return
    }
    if (this.tooltipSession) {
      if (this.tooltipSession.host.shadowRoot?.contains(moved)) {
        this.tooltipSession.forwardVars()
        return
      }
      this.tooltipSession.destroy()
      this.tooltipSession = null
    }
    const session = mountOverlayPortal({
      component: 'chart',
      style: STYLE,
      panel: moved,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + 1000)',
      mirrorHostAttrs: ['dir'],
      inheritContext: true,
    })
    if (!session) return
    this.tooltipSession = session
  }

  /** 当前渲染是否开启内置浮层（update 时随 options 同步，hover 判定直接读） */
  private tooltipOn = false
  /** 单例浮层节点（开启时才创建，关闭即销毁） */
  private tooltipEl: HTMLElement | null = null
  /** 宿主自定义文案函数（property 通道；JSON 表达不了函数，attribute 无此能力） */
  private formatterFn: ((ctx: ChartTooltipContext) => string) | null = null
  /** 常驻数据标签自定义文案函数（property 通道，与 tooltipFormatter 同协议） */
  private labelFormatterFn: ((ctx: ChartTooltipContext) => string) | null = null

  get data(): unknown {
    return this.dataProp
  }

  set data(value: unknown) {
    this.dataProp = this.normalizeData(value)
    if (this.isConnected) this.update()
  }

  get options(): unknown {
    return this.optionsProp
  }

  set options(value: unknown) {
    this.optionsProp = this.normalizeOptions(value)
    if (this.isConnected) this.update()
  }

  /**
   * @apiProperty 自定义悬停文案：`el.tooltipFormatter = (ctx) => string`，返回串按纯文本写入浮层
   * （不解析 HTML）；置 null 恢复默认文案（`系列名 · 分类: 值`，饼系带占比）。仅 `options.tooltip`
   * 开启时参与渲染；函数无法用 attribute 表达，只有 property 通道。
   */
  get tooltipFormatter(): ((ctx: ChartTooltipContext) => string) | null {
    return this.formatterFn
  }

  set tooltipFormatter(fn: ((ctx: ChartTooltipContext) => string) | null) {
    this.formatterFn = typeof fn === 'function' ? fn : null
    // 文案在 hover 时才求值：无需重绘 SVG，收起当前浮层避免残留旧文案
    this.hideTooltip()
  }

  /**
   * @apiProperty 自定义常驻数据标签文案：`el.labelFormatter = (ctx) => string`，返回串按纯文本
   * 写入 SVG 标签（不解析 HTML，防注入）；置 null 恢复默认数值文案（locale 千分位，饼/环/漏斗
   * 追加占比）。与 `tooltipFormatter` 完全同协议：非函数置 null、返回非字符串或抛错回退默认文案
   * 且不中断渲染。常驻标签是渲染期静态输出——赋值后若标签处于显示状态即触发 `update()` 重绘
   * （gauge 弧心数值缺省显示，同样即时生效）。函数无法用 attribute 表达，只有 property 通道。
   */
  get labelFormatter(): ((ctx: ChartTooltipContext) => string) | null {
    return this.labelFormatterFn
  }

  set labelFormatter(fn: ((ctx: ChartTooltipContext) => string) | null) {
    this.labelFormatterFn = typeof fn === 'function' ? fn : null
    // 常驻标签随渲染静态输出：改文案必须重绘（未连接时由首连渲染自然应用）
    if (this.isConnected) this.update()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper" role="img" aria-label="">
        <svg class="chart" part="chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="presentation" focusable="false"></svg>
        <div class="legend" part="legend" hidden></div>
        <div class="empty" part="empty" hidden></div>
      </div>
    `
  }

  /**
   * 缓存节点引用与事件绑定（render 与水合路径共用，一次生命周期只走其中一条）。
   * 图形渲染由 update 驱动重绘，但 svg 容器稳定——hover 委托挂在 svg 上；
   * 页面级滚动隐藏用 document capture（scroll 不冒泡）。
   */
  private bind(): void {
    this.bindListeners()
    this.onCleanup(() => {
      this.unbindListeners()
      this.destroyTooltip()
    })
  }

  /** 事件绑定（幂等：同 handler 同 target 由 addEventListener 规范去重；重连路径复用） */
  private bindListeners(): void {
    const svg = this.shadow.querySelector('svg')
    svg?.addEventListener('pointerover', this.handlePointerOver)
    svg?.addEventListener('pointerout', this.handlePointerOut)
    document.addEventListener('scroll', this.handleDocScrollForTooltip, true)
  }

  private unbindListeners(): void {
    const svg = this.shadow.querySelector('svg')
    svg?.removeEventListener('pointerover', this.handlePointerOver)
    svg?.removeEventListener('pointerout', this.handlePointerOut)
    document.removeEventListener('scroll', this.handleDocScrollForTooltip, true)
  }

  /** 断开重连：cleanup 已摘除 document 级监听，此处恢复（svg shadow 内监听本就不随断开失效） */
  protected override onReconnect(): void {
    this.bindListeners()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（svg 骨架存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('svg')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    const wrapper = this.shadow.querySelector<HTMLElement>('[part="wrapper"]')
    const svg = this.shadow.querySelector<SVGSVGElement>('svg')
    const legend = this.shadow.querySelector<HTMLElement>('[part="legend"]')
    const empty = this.shadow.querySelector<HTMLElement>('[part="empty"]')
    if (!wrapper || !svg || !legend || !empty) return

    const type = this.getAttr('type', 'line') as ChartType
    const data = this.resolveData()
    const options = this.resolveOptions()

    // aria-label：组件属性优先，缺省按类型走 i18n（gauge 拼接分类标题）
    wrapper.setAttribute('aria-label', this.getAttribute('aria-label') ?? this.defaultAria(type, data))

    // 浮层生命周期：重绘先收起（旧图形即将被替换）；开启才建单例、关闭即销毁（默认零浮层节点）
    this.hideTooltip()
    this.tooltipOn = options.tooltip === true
    if (this.tooltipOn) this.ensureTooltip()
    else this.destroyTooltip()

    if (!data || data.series.length === 0 || data.labels.length === 0) {
      svg.setAttribute('hidden', '')
      legend.setAttribute('hidden', '')
      empty.removeAttribute('hidden')
      empty.textContent = this.t('chart.empty')
      return
    }
    svg.removeAttribute('hidden')
    empty.setAttribute('hidden', '')

    const maxPoints = Math.max(...data.series.map((s) => s.data.length), 0)
    if (maxPoints === 0) {
      svg.setAttribute('hidden', '')
      legend.setAttribute('hidden', '')
      empty.removeAttribute('hidden')
      empty.textContent = this.t('chart.empty')
      return
    }

    svg.innerHTML = this.renderBody(type, data, options)
    this.renderLegend(legend, data, options)
  }

  /** 缺省 aria：按类型走 i18n；gauge 单值读数带标题时拼接 `: 标题`（与弧心读数呼应） */
  private defaultAria(type: ChartType, data: ChartData | null): string {
    const base = this.t(`chart.${type}`)
    if (type === 'gauge') {
      const title = data?.labels[0] ?? ''
      if (title) return `${base}: ${title}`
    }
    return base
  }

  /** 渲染主体图形（九型 + gauge / funnel + combo 系列级混排） */
  private renderBody(type: ChartType, data: ChartData, options: ChartOptions): string {
    if (type === 'gauge') return this.renderGauge(data, options)
    if (type === 'funnel') return this.renderFunnel(data, options)
    if (type === 'pie') return this.renderPie(data, options)
    if (type === 'donut') return this.renderDonut(data, options)
    if (type === 'stacked-bar') return this.renderStackedBars(data, options)
    if (type === 'horizontal-bar') return this.renderHorizontalBars(data, options)
    if (type === 'polar-area') return this.renderPolarArea(data, options)
    if (type === 'radar') return this.renderRadar(data, options)
    if (type === 'area') {
      return this.isCombo(data, type) ? this.renderCombo(data, options, type) : this.renderArea(data, options)
    }
    if (type === 'bar') {
      return this.isCombo(data, type) ? this.renderCombo(data, options, type) : this.renderBars(data, options)
    }
    // line（含未知 type 回退）
    return this.isCombo(data, 'line') ? this.renderCombo(data, options, 'line') : this.renderLine(data, options)
  }

  /**
   * 雷达图：labels 即维度名（与折线/柱状共享同一数据心智），每维度等角（顶轴 12 点方向起、顺时针）。
   * 量程：options.max 全局统一量程（缺省取全系列 max 走 niceTicks）；网格默认同心多边形，
   * options.radarShape='circle' 换同心圆；刻度值沿顶轴标注；维度名在顶点外侧。
   * 每系列一个半透明填充多边形 + 描边轮廓，顶点数据点带原生 `<title>`（维度名: 值）。
   */
  private renderRadar(data: ChartData, options: ChartOptions): string {
    const dims = data.labels.length
    if (dims === 0) return ''

    const cx = W / 2
    const cy = H / 2
    const r = Math.min(W, H) / 2 - 40

    // 量程：options.max 优先（全局统一量程，4 等分）；缺省走共用 nice 刻度
    const locale = this.tickLocale()
    let scaleMax: number
    let step: number
    if (options.max != null && options.max > 0) {
      scaleMax = options.max
      step = options.max / 4
    } else {
      const ticks = niceTicks(this.maxValue(data), TICK_SEGMENTS)
      scaleMax = ticks.max
      step = ticks.step
    }

    const angleAt = (k: number): number => ((-90 + (k * 360) / dims) * Math.PI) / 180
    const pointAt = (k: number, ratio: number): { x: number; y: number } => ({
      x: cx + r * ratio * Math.cos(angleAt(k)),
      y: cy + r * ratio * Math.sin(angleAt(k)),
    })
    const polygonAt = (ratio: number): string =>
      Array.from({ length: dims }, (_, k) => {
        const p = pointAt(k, ratio)
        return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      }).join(' ')

    let out = ''

    // 同心网格：4 层（不含中心点）；radarShape=circle 用同心圆，缺省同心多边形
    const circle = options.radarShape === 'circle'
    for (let i = 1; i <= 4; i++) {
      const ratio = i / 4
      if (circle) {
        out += `<circle class="grid-ring" cx="${cx}" cy="${cy}" r="${(r * ratio).toFixed(1)}"></circle>`
      } else {
        out += `<polygon class="grid-ring" points="${polygonAt(ratio)}"></polygon>`
      }
    }

    // 维度轴线：中心 → 顶点
    for (let k = 0; k < dims; k++) {
      const p = pointAt(k, 1)
      out += `<line class="radar-axis" x1="${cx}" y1="${cy}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}"></line>`
    }

    // 刻度值沿顶轴标注（i=1..4 档）；精度随 step 动态化（共享 ticks.formatTick），
    // options.max 非 4 倍数时同样精确保留（避免 Math.round 失真/重复）
    for (let i = 1; i <= 4; i++) {
      const y = cy - r * (i / 4)
      out += `<text class="axis-text" x="${cx + 5}" y="${(y + 3).toFixed(1)}" text-anchor="start">${formatTick(step * i, step, locale)}</text>`
    }

    // 维度名：顶点外侧（按方位选 text-anchor 与基线偏移）。
    // 顶轴（dy≈-1）维度名与最大刻度值同处顶点，偏移量按 |dy| 放大，保证文字不与刻度值相撞
    for (let k = 0; k < dims; k++) {
      const p = pointAt(k, 1)
      const dx = Math.cos(angleAt(k))
      const dy = Math.sin(angleAt(k))
      const anchor = Math.abs(dx) < 0.3 ? 'middle' : dx > 0 ? 'start' : 'end'
      const labelY = p.y + (dy < -0.3 ? -6 - 7 * Math.abs(dy) : dy > 0.3 ? 12 : 4)
      const labelX = p.x + (Math.abs(dx) < 0.3 ? 0 : dx > 0 ? 6 : -6)
      out += `<text class="axis-label" x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}">${this.escapeText(data.labels[k] ?? '')}</text>`
    }

    // 系列多边形：填充（半透明）+ 描边 + 顶点 title
    const labelPts: Array<{
      x: number
      y: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []
    data.series.forEach((series, si) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      const pts = series.data.map((v, k) => pointAt(k, Math.max(0, (Number(v) || 0) / (scaleMax || 1))))
      const d = pts.map((p, k) => `${k === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z'
      const points = pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      const style = this.colorStyle(color)
      out += `<polygon class="radar-area ${cls} animate" points="${points}"${style}></polygon>`
      out += `<path class="radar-line ${cls} animate" d="${d}" fill="none"${style}></path>`
      pts.forEach((p, k) => {
        const label = this.datumLabel(data.labels[k] ?? '', series.data[k] ?? 0)
        out += `<circle class="dot ${cls} animate" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5"${style}${this.datumAttrs(options, data.labels[k] ?? '', series.data[k] ?? 0, si, series.name)}><title>${this.escapeAttr(label)}</title></circle>`
        labelPts.push({
          x: p.x,
          y: p.y,
          label: data.labels[k] ?? '',
          value: Number(series.data[k]) || 0,
          seriesIndex: si,
          seriesName: series.name,
        })
      })
    })
    return out + this.renderDotLabels(options, labelPts)
  }

  /**
   * 直角坐标系轴上下文（renderLine/renderBars/renderArea 共用）：
   * 单轴=全系列左轴 niceTicks；双轴=按 series.yAxisIndex 分组各算量程，
   * 副轴以主轴档数为锚 alignTicks 重算 niceStep（刻度错位误读根治）。
   * 双轴启用双条件：options.yAxis 声明了右轴 **且** 两侧都有绑定系列——
   * 仅声明无绑定（或全部系列绑右、左轴空置）时按单轴渲染，不产出 5 个 0 刻度的假轴（含轴名与 padR 扩展）。
   */
  private axisContext(
    data: ChartData,
    options: ChartOptions,
  ): {
    plotL: number
    padR: number
    plotW: number
    plotH: number
    dual: boolean
    xLabel: { rot: number; padB: number; padR: number; y: number }
    ticksFor: (axis: 0 | 1) => ChartTicks
    yAt: (axis: 0 | 1, v: number) => number
    grid: (plotH: number) => string
  } {
    const xLabel = this.xLabelLayout(data.labels, options)
    const plotH = H - PAD.t - xLabel.padB
    const hasLeft = data.series.some((s) => this.axisOf(s) === 0)
    const hasRight = data.series.some((s) => this.axisOf(s) === 1)
    const dual = this.isDualAxis(options) && hasLeft && hasRight
    const left = dual
      ? niceTicks(this.maxForAxis(data, 0), TICK_SEGMENTS)
      : niceTicks(this.maxValue(data), TICK_SEGMENTS)
    // alignTicks：以主轴档数（左轴刻度数 - 1 段）为锚，副轴同档数重算 nice 步长。
    // 两轴共用同一 nice 序列与标签精度推导；右轴 raw max 10 → 2.5 档 / 顶格 10（契约接受 10→10）。
    const right = dual ? niceTicks(this.maxForAxis(data, 1), left.values.length - 1) : null
    const locale = this.tickLocale()
    const leftLabels = left.values.map((v) => formatTick(v, left.step, locale))
    const rightLabels = right ? right.values.map((v) => formatTick(v, right.step, locale)) : []
    // 标签按需留白：左侧刻度列宽由实际格式化文本推导（小数/科学计数不再压出 viewBox）；
    // 双轴右缘对称推导，单轴仍用 PAD.r / 旋转标签的 xLabel.padR。
    const plotL = Math.max(PAD.l, this.tickLabelGutter(leftLabels))
    const padR = dual ? Math.max(PAD_R_DUAL, xLabel.padR, this.tickLabelGutter(rightLabels)) : xLabel.padR
    const plotW = Math.max(1, W - plotL - padR)
    const ticksFor = (axis: 0 | 1): ChartTicks => (axis === 1 && right ? right : left)
    const yAt = (axis: 0 | 1, v: number): number => {
      const t = ticksFor(axis)
      return PAD.t + plotH - (t.max > 0 ? (v / t.max) * plotH : 0)
    }
    const grid = (ph: number): string =>
      this.renderGrid(left, ph, {
        padL: plotL,
        padR,
        rightTicks: right,
        rightLabels,
        leftLabels,
        names: dual ? [options.yAxis?.[0]?.name, options.yAxis?.[1]?.name] : undefined,
      })
    return { plotL, padR, plotW, plotH, dual, xLabel, ticksFor, yAt, grid }
  }

  /** 刻度列宽：最宽标签 + 轴间距 + 字形余量（user 单位，跟随实际格式化文本） */
  private tickLabelGutter(labels: string[]): number {
    const maxW = labels.reduce((m, s) => Math.max(m, this.estimateLabelWidth(s)), 0)
    return maxW + TICK_GAP + TICK_EDGE
  }

  /** 图表刻度 locale：自身 `locale` 属性 > 就近 config-provider 注入 > 全局 locale
   *  （resolveElementLocale 统一链：下划线别名归一 + BCP 47 规范化 + Intl 支持度校验，
   *  非法标签安全回落，不再把原始值直传 Intl）；运行时切属性/切全局均经 update() 全量重绘生效 */
  private tickLocale(): string {
    return resolveElementLocale(this, this.getAttr('locale'))
  }

  /** 折线图：网格 + y 刻度 + x 分类 + 每系列 path + 数据点 title */
  private renderLine(data: ChartData, options: ChartOptions): string {
    const { plotL, plotW, plotH, xLabel, yAt, grid } = this.axisContext(data, options)
    const n = data.labels.length

    let out = grid(plotH)
    out += this.renderXLabels(data.labels, plotL, plotW, 'top', xLabel)

    const stepX = n > 1 ? plotW / (n - 1) : plotW / 2
    const xAt = (i: number): number => plotL + (n > 1 ? i * stepX : stepX)

    const labelPts: Array<{
      x: number
      y: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []
    data.series.forEach((series, si) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      const axis = this.axisOf(series)
      const pts = series.data.map((v, i) => ({ x: xAt(i), y: yAt(axis, v) }))
      const path = options.smooth
        ? this.smoothPath(pts)
        : pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      out += `<path class="line-path ${cls} animate" d="${path}"${this.colorStyle(color)}></path>`
      pts.forEach((p, i) => {
        const label = this.datumLabel(data.labels[i] ?? '', series.data[i] ?? 0)
        out += `<circle class="dot ${cls} animate" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', series.data[i] ?? 0, si, series.name)}><title>${this.escapeAttr(label)}</title></circle>`
        labelPts.push({
          x: p.x,
          y: p.y,
          label: data.labels[i] ?? '',
          value: Number(series.data[i]) || 0,
          seriesIndex: si,
          seriesName: series.name,
        })
      })
    })
    return out + this.renderDotLabels(options, labelPts)
  }

  /** 面积图：折线 + 闭合到基线的半透明填充（多系列叠加显示） */
  private renderArea(data: ChartData, options: ChartOptions): string {
    const { plotL, plotW, plotH, xLabel, yAt, grid } = this.axisContext(data, options)
    const n = data.labels.length

    let out = grid(plotH)
    out += this.renderXLabels(data.labels, plotL, plotW, 'top', xLabel)

    // 渐变填充（可选）：每系列一个垂直 linearGradient（顶部系列色 0.35 → 底部全透明），
    // id 模块级递增防同页多实例冲突；area-path 用内联 style 覆盖 CSS 的 currentColor+opacity
    const useGrad = options.gradient === true
    let defs = ''

    const stepX = n > 1 ? plotW / (n - 1) : plotW / 2
    const xAt = (i: number): number => plotL + (n > 1 ? i * stepX : stepX)
    const baseY = PAD.t + plotH

    const labelPts: Array<{
      x: number
      y: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []
    data.series.forEach((series, si) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      const axis = this.axisOf(series)
      const pts = series.data.map((v, i) => ({ x: xAt(i), y: yAt(axis, v) }))
      const path = options.smooth
        ? this.smoothPath(pts)
        : pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      // 填充：折线 + 末点垂线到底 + 沿基线回到首点 + 闭合
      const lastI = Math.min(n, series.data.length) - 1
      const fill = `${path} L ${xAt(lastI).toFixed(1)} ${baseY.toFixed(1)} L ${xAt(0).toFixed(1)} ${baseY.toFixed(1)} Z`
      let areaStyle = this.colorStyle(color)
      if (useGrad) {
        // 渐变 id 按系列索引派生（svg 恒在组件 shadow 内，id 作用域天然隔离——同页多实例
        // 互不串色；SSR 快照逐字节确定，不再依赖模块级自增计数）
        const gid = `oas-chart-ag-${si}`
        const col = color ?? PALETTE[si % PALETTE.length] ?? ''
        defs += `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${this.escapeAttr(col)}" stop-opacity="0.35"/><stop offset="1" stop-color="${this.escapeAttr(col)}" stop-opacity="0"/></linearGradient>`
        areaStyle = ` style="fill:url(#${gid});opacity:1"`
      }
      out += `<path class="area-path ${cls} animate" d="${fill}"${areaStyle}></path>`
      out += `<path class="line-path ${cls} animate" d="${path}"${this.colorStyle(color)}></path>`
      pts.forEach((p, i) => {
        const label = this.datumLabel(data.labels[i] ?? '', series.data[i] ?? 0)
        out += `<circle class="dot ${cls} animate" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', series.data[i] ?? 0, si, series.name)}><title>${this.escapeAttr(label)}</title></circle>`
        labelPts.push({
          x: p.x,
          y: p.y,
          label: data.labels[i] ?? '',
          value: Number(series.data[i]) || 0,
          seriesIndex: si,
          seriesName: series.name,
        })
      })
    })
    return defs + out + this.renderDotLabels(options, labelPts)
  }

  /** combo 判定：顶层型 ∈ 直角坐标系三型，且任一系列覆盖为不同有效型（无覆盖走纯型渲染，零回归） */
  private isCombo(data: ChartData, topType: 'line' | 'bar' | 'area'): boolean {
    return data.series.some((s) => {
      const t = s.type
      return (t === 'bar' || t === 'line' || t === 'area') && t !== topType
    })
  }

  /** 系列级有效图型：series.type ∈ bar/line/area 覆盖，缺省/非法静默回退顶层 type */
  private seriesType(series: ChartSeries, topType: 'line' | 'bar' | 'area'): 'line' | 'bar' | 'area' {
    const t = series.type
    return t === 'bar' || t === 'line' || t === 'area' ? t : topType
  }

  /** combo 叠加层层序 rank：area 先于 line（线盖面，面不遮线）；bar 单独在先不参与排序 */
  private layerRank(t: 'line' | 'bar' | 'area'): number {
    return t === 'line' ? 1 : 0
  }

  /**
   * 组合图（系列级混排）：无独立 combo type 值，顶层 type 为缺省系列型、series.type 逐系列覆盖。
   * 共享同一 x 分类轴，line/area 的点对齐柱组 band 中心（与纯折线的端点对齐是关键差异）；
   * 绘制层序固定 bar → area → line（线盖柱的通行读法，不暴露 order）；柱宽按柱型系列数计算
   * （混排下 1 柱 1 线时柱不腰斩）；双轴（series.yAxisIndex）经 axisContext 通用；配色/图例按
   * 原始系列下标（与图例顺序一致）。area 层为半透明纯色填充（gradient 仅纯 area 型支持）。
   */
  private renderCombo(data: ChartData, options: ChartOptions, topType: 'line' | 'bar' | 'area'): string {
    const { plotL, plotW, plotH, xLabel, ticksFor, yAt, grid } = this.axisContext(data, options)
    const n = data.labels.length

    let out = grid(plotH)
    out += this.renderXLabels(data.labels, plotL, plotW, 'middle', xLabel)

    const bandW = plotW / n
    const xAt = (i: number): number => plotL + i * bandW + bandW / 2
    const baseY = PAD.t + plotH

    const resolved = data.series.map((series, si) => ({
      series,
      si,
      t: this.seriesType(series, topType),
    }))
    const barSeries = resolved.filter((r) => r.t === 'bar')
    // 层序固定 bar → area → line：overlay 按层序 rank 稳定排序（同层保留声明顺序），
    // 与图例/配色无关（颜色仍取原始系列下标 si）
    const overlay = resolved
      .filter((r) => r.t !== 'bar')
      .slice()
      .sort((a, b) => this.layerRank(a.t) - this.layerRank(b.t))

    // bar 层
    const m = barSeries.length
    const gap = m > 1 ? 1 : 0
    const barW = m > 1 ? (bandW * 0.72) / m : bandW * 0.45
    // 柱组整体居中于 band（组中心 = 折线/面积点所在的 band 中心），而非首系列贴左
    const offset = (bandW - (m * barW + (m - 1) * gap)) / 2
    const barLabels: Array<{
      x: number
      width: number
      topY: number
      height: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []
    barSeries.forEach(({ series, si }, bi) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      const ticks = ticksFor(this.axisOf(series))
      series.data.forEach((v, i) => {
        const h = ticks.max > 0 ? Math.max(0, (v / ticks.max) * plotH) : 0
        const x = plotL + i * bandW + offset + bi * (barW + gap)
        const y = baseY - h
        const label = this.datumLabel(data.labels[i] ?? '', v)
        out += `<rect class="bar ${cls} animate" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, barW).toFixed(1)}" height="${h.toFixed(1)}" rx="2"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', v, si, series.name)}><title>${this.escapeAttr(label)}</title></rect>`
        barLabels.push({
          x,
          width: barW,
          topY: y,
          height: h,
          label: data.labels[i] ?? '',
          value: Number(v) || 0,
          seriesIndex: si,
          seriesName: series.name,
        })
      })
    })

    // area 层（含描边）→ line 层（combo 只给 bar 系列常驻标签——柱顶读数是主读数，线系列标签会与柱顶叠加）
    overlay.forEach(({ series, si, t }) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      const axis = this.axisOf(series)
      const pts = series.data.map((v, i) => ({ x: xAt(i), y: yAt(axis, v) }))
      const path = options.smooth
        ? this.smoothPath(pts)
        : pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      if (t === 'area') {
        const lastI = Math.min(n, series.data.length) - 1
        const fill = `${path} L ${xAt(lastI).toFixed(1)} ${baseY.toFixed(1)} L ${xAt(0).toFixed(1)} ${baseY.toFixed(1)} Z`
        out += `<path class="area-path ${cls} animate" d="${fill}"${this.colorStyle(color)}></path>`
      }
      out += `<path class="line-path ${cls} animate" d="${path}"${this.colorStyle(color)}></path>`
      pts.forEach((p, i) => {
        const label = this.datumLabel(data.labels[i] ?? '', series.data[i] ?? 0)
        out += `<circle class="dot ${cls} animate" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', series.data[i] ?? 0, si, series.name)}><title>${this.escapeAttr(label)}</title></circle>`
      })
    })
    return out + this.renderBarLabels(options, barLabels)
  }

  /** 柱状图：网格 + 分组柱 rect + x 分类 + title */
  private renderBars(data: ChartData, options: ChartOptions): string {
    const { plotL, plotW, plotH, xLabel, ticksFor, grid } = this.axisContext(data, options)
    const n = data.labels.length
    const m = data.series.length

    let out = grid(plotH)
    out += this.renderXLabels(data.labels, plotL, plotW, 'middle', xLabel)

    const bandW = plotW / n
    const gap = m > 1 ? 1 : 0
    const barW = m > 1 ? (bandW * 0.72) / m : bandW * 0.45
    // 柱组整体居中于 band（组中心 = 分类轴标签/折线点所在的 band 中心），而非首系列贴左
    const offset = (bandW - (m * barW + (m - 1) * gap)) / 2

    const barLabels: Array<{
      x: number
      width: number
      topY: number
      height: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []
    data.series.forEach((series, si) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      const ticks = ticksFor(this.axisOf(series))
      series.data.forEach((v, i) => {
        const h = ticks.max > 0 ? Math.max(0, (v / ticks.max) * plotH) : 0
        const x = plotL + i * bandW + offset + si * (barW + gap)
        const y = PAD.t + plotH - h
        const label = this.datumLabel(data.labels[i] ?? '', v)
        out += `<rect class="bar ${cls} animate" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, barW).toFixed(1)}" height="${h.toFixed(1)}" rx="2"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', v, si, series.name)}><title>${this.escapeAttr(label)}</title></rect>`
        barLabels.push({
          x,
          width: barW,
          topY: y,
          height: h,
          label: data.labels[i] ?? '',
          value: Number(v) || 0,
          seriesIndex: si,
          seriesName: series.name,
        })
      })
    })
    return out + this.renderBarLabels(options, barLabels)
  }

  /**
   * 横向条形图：数值轴在底部（竖网格线 + 刻度文字居中于轴下方）、分类标签贴左缘、条从左向右增长。
   * 数据口径与 `bar` 完全一致（数组单系列 / 对象多系列），多系列在分类带内上下分组（组内 1px 间隙）。
   * 与书写方向正交：RTL 下不镜像（svg `direction: ltr` 钉死，几何恒为视口左→右增长）；
   * 不参与组合图与双轴（单一数值轴语义，系列级 type/yAxisIndex 忽略——与 stacked-bar 同口径）。
   */
  private renderHorizontalBars(data: ChartData, options: ChartOptions): string {
    const n = data.labels.length
    const m = data.series.length
    const plotT = PAD.t
    const axisY = H - HB_PAD_B
    const plotH = Math.max(1, axisY - plotT)

    // 值轴刻度：全系列共用一套（横向条不启用副轴）
    const ticks = niceTicks(this.maxValue(data), TICK_SEGMENTS)
    const locale = this.tickLocale()
    const labels = ticks.values.map((v) => formatTick(v, ticks.step, locale))

    // 左留白 = 分类标签列宽（按实际标签宽推导，长标签不被裁切）；
    // 右留白至少容纳末刻度标签的半宽（末刻度居中于绘图区右端）。
    // 常驻标签开启（外侧位置）时再按数值标签估宽加大右留白——文本盒不越出 viewBox 右缘。
    const catGutter = data.labels.reduce((mx, s) => Math.max(mx, estimateLabelWidth(s)), 0) + TICK_GAP + TICK_EDGE
    const plotL = Math.max(PAD.r, catGutter)
    const lastTickW = estimateLabelWidth(labels[labels.length - 1] ?? '')
    let padR = Math.max(PAD.r, lastTickW / 2 + TICK_EDGE)
    if (this.labelEnabled(options)) {
      const locale = this.tickLocale()
      const maxNumW = data.series.reduce(
        (mx, s) =>
          s.data.reduce((m2, v) => Math.max(m2, estimateLabelWidth(formatChartValue(Number(v) || 0, locale))), mx),
        0,
      )
      padR = Math.max(padR, TICK_GAP + maxNumW + TICK_EDGE)
    }
    const plotW = Math.max(1, W - plotL - padR)

    // 竖网格线 + 底部刻度（刻度文字在轴基线下方，text-anchor=middle 对齐网格线）
    let out = ''
    const lines = ticks.values.length
    for (let i = 0; i < lines; i++) {
      const x = plotL + (i / (lines - 1)) * plotW
      out += `<line class="axis-line" x1="${x.toFixed(1)}" y1="${plotT}" x2="${x.toFixed(1)}" y2="${axisY}"></line>`
      out += `<text class="axis-text" x="${x.toFixed(1)}" y="${axisY + HB_TICK_DY}" text-anchor="middle">${labels[i] ?? ''}</text>`
    }

    out += this.renderCategoryLabels(data.labels, plotL, plotH / n, plotT)

    const band = plotH / n
    const gap = m > 1 ? 1 : 0
    const barH = m > 1 ? (band * 0.72) / m : band * 0.45
    // 条组整体居中于分类带（与竖条「柱组居中于 band」同口径）
    const offset = (band - (m * barH + (m - 1) * gap)) / 2

    const barLabels: Array<{
      right: number
      centerY: number
      width: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []
    data.series.forEach((series, si) => {
      const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
      const color = options.colors?.[si]
      series.data.forEach((raw, i) => {
        const v = Number(raw) || 0
        const w = ticks.max > 0 ? Math.max(0, (v / ticks.max) * plotW) : 0
        const y = plotT + i * band + offset + si * (barH + gap)
        const label = this.datumLabel(data.labels[i] ?? '', v)
        out += `<rect class="bar horizontal ${cls} animate" x="${plotL.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, barH).toFixed(1)}" rx="2"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', v, si, series.name)}><title>${this.escapeAttr(label)}</title></rect>`
        barLabels.push({
          right: plotL + w,
          centerY: y + barH / 2,
          width: w,
          label: data.labels[i] ?? '',
          value: v,
          seriesIndex: si,
          seriesName: series.name,
        })
      })
    })
    return out + this.renderHorizontalLabels(options, barLabels)
  }

  /**
   * 横向条分类标签（贴绘图区左缘、右对齐）：按行高垂直抽稀，避免密集分类叠字；
   * 与 x 轴水平抽稀同一取舍——只抽标签、不抽数据。行高不足时端点不与上一行硬挤
   * （叠字优先级高于保留末分类），末行在整步网格上时自然保留。
   */
  private renderCategoryLabels(labels: string[], plotL: number, band: number, plotT: number): string {
    const n = labels.length
    if (n === 0) return ''
    const need = X_LABEL_LINE + 2
    const step = band > 0 ? Math.max(1, Math.ceil(need / band)) : 1
    let out = ''
    for (let i = 0; i < n; i += step) {
      const cy = plotT + i * band + band / 2
      out += `<text class="category-label" x="${(plotL - TICK_GAP).toFixed(1)}" y="${(cy + 4).toFixed(1)}">${this.escapeText(labels[i] ?? '')}</text>`
    }
    return out
  }

  /** 堆叠柱状图：每分类各系列自底向上堆叠，柱高=分类合计，刻度按合计计算 */
  private renderStackedBars(data: ChartData, options: ChartOptions): string {
    const xLabel = this.xLabelLayout(data.labels, options)
    const plotH = H - PAD.t - xLabel.padB
    const n = data.labels.length
    const m = data.series.length

    // 堆叠基准：每分类各系列之和的最大值
    const stackMax = Math.max(
      0,
      ...data.labels.map((_, i) => data.series.reduce((acc, s) => acc + Math.max(0, s.data[i] ?? 0), 0)),
    )
    const ticks = niceTicks(stackMax, TICK_SEGMENTS)
    const locale = this.tickLocale()
    const labels = ticks.values.map((v) => formatTick(v, ticks.step, locale))
    const plotL = Math.max(PAD.l, this.tickLabelGutter(labels))
    const plotW = Math.max(1, W - plotL - xLabel.padR)
    const bandW = plotW / n
    const barW = bandW * 0.6

    let out = this.renderGrid(ticks, plotH, { padL: plotL, padR: xLabel.padR, leftLabels: labels })
    out += this.renderXLabels(data.labels, plotL, plotW, 'middle', xLabel)

    const segLabels: Array<{
      x: number
      width: number
      topY: number
      height: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }> = []

    data.labels.forEach((_, i) => {
      let acc = 0
      data.series.forEach((series, si) => {
        const v = Math.max(0, series.data[i] ?? 0)
        const cls = SWATCH_CLASSES[si % SWATCH_CLASSES.length]!
        const color = options.colors?.[si]
        const h = ticks.max > 0 ? (v / ticks.max) * plotH : 0
        const y = PAD.t + plotH - acc - h
        const x = plotL + i * bandW + (bandW - barW) / 2
        const title = this.datumLabel(data.labels[i] ?? '', v)
        out += `<rect class="bar ${cls} animate" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, barW).toFixed(1)}" height="${h.toFixed(1)}" rx="2"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', v, si, series.name)}><title>${this.escapeAttr(title)}</title></rect>`
        segLabels.push({
          x,
          width: barW,
          topY: y,
          height: h,
          label: data.labels[i] ?? '',
          value: v,
          seriesIndex: si,
          seriesName: series.name,
        })
        acc += h
      })
    })
    return out + this.renderBarLabels(options, segLabels)
  }

  /** 饼图：每数据一段扇区 path + 百分比 title */
  private renderPie(data: ChartData, options: ChartOptions): string {
    const values = data.series[0]?.data ?? []
    const total = values.reduce((a, b) => a + Math.max(0, b), 0)
    if (total <= 0) return ''

    const cx = W / 2
    const cy = H / 2
    const r = Math.min(W, H) / 2 - 24

    let out = ''
    let labels = ''
    let angle = -90
    values.forEach((raw, i) => {
      const v = Math.max(0, raw)
      const sweep = (v / total) * 360
      const a1 = (angle * Math.PI) / 180
      const a2 = ((angle + sweep) * Math.PI) / 180
      const large = sweep > 180 ? 1 : 0
      const x1 = cx + r * Math.cos(a1)
      const y1 = cy + r * Math.sin(a1)
      const x2 = cx + r * Math.cos(a2)
      const y2 = cy + r * Math.sin(a2)
      const cls = SWATCH_CLASSES[i % SWATCH_CLASSES.length]!
      const color = options.colors?.[i]
      const percent = Math.round((v / total) * 100)
      const label = `${this.datumLabel(data.labels[i] ?? '', v)} (${percent}%)`
      out += `<path class="slice ${cls} animate" d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', v, 0, data.series[0]?.name, percent)}><title>${this.escapeAttr(label)}</title></path>`
      labels += this.sectorLabel(
        options,
        data.labels[i] ?? '',
        v,
        percent,
        cx,
        cy,
        r,
        angle + sweep / 2,
        sweep,
        r * SECTOR_LABEL_INNER_RATIO,
        data.series[0]?.name,
      )
      angle += sweep
    })
    return out + labels
  }

  /** 环形图：饼图镂空（内半径 = 外半径 × DONUT_HOLE_RATIO），每段环带 arc + 百分比 title */
  private renderDonut(data: ChartData, options: ChartOptions): string {
    const values = data.series[0]?.data ?? []
    const total = values.reduce((a, b) => a + Math.max(0, b), 0)
    if (total <= 0) return ''

    const cx = W / 2
    const cy = H / 2
    const r = Math.min(W, H) / 2 - 24
    const ir = r * DONUT_HOLE_RATIO

    let out = ''
    let labels = ''
    let angle = -90
    values.forEach((raw, i) => {
      const v = Math.max(0, raw)
      const sweep = (v / total) * 360
      const a1 = (angle * Math.PI) / 180
      const a2 = ((angle + sweep) * Math.PI) / 180
      const large = sweep > 180 ? 1 : 0
      const x1 = cx + r * Math.cos(a1)
      const y1 = cy + r * Math.sin(a1)
      const x2 = cx + r * Math.cos(a2)
      const y2 = cy + r * Math.sin(a2)
      const ix1 = cx + ir * Math.cos(a2)
      const iy1 = cy + ir * Math.sin(a2)
      const ix2 = cx + ir * Math.cos(a1)
      const iy2 = cy + ir * Math.sin(a1)
      const cls = SWATCH_CLASSES[i % SWATCH_CLASSES.length]!
      const color = options.colors?.[i]
      const percent = Math.round((v / total) * 100)
      const label = `${this.datumLabel(data.labels[i] ?? '', v)} (${percent}%)`
      out += `<path class="slice ${cls} animate" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} L ${ix1.toFixed(1)} ${iy1.toFixed(1)} A ${ir} ${ir} 0 ${large} 0 ${ix2.toFixed(1)} ${iy2.toFixed(1)} Z"${this.colorStyle(color)}${this.datumAttrs(options, data.labels[i] ?? '', v, 0, data.series[0]?.name, percent)}><title>${this.escapeAttr(label)}</title></path>`
      labels += this.sectorLabel(
        options,
        data.labels[i] ?? '',
        v,
        percent,
        cx,
        cy,
        r,
        angle + sweep / 2,
        sweep,
        (ir + r) / 2,
        data.series[0]?.name,
      )
      angle += sweep
    })
    return out + labels
  }

  /**
   * 极坐标面积图（玫瑰图）：每分类等角扇区（跨度 = 360/n），半径编码数值（最大值满半径）。
   * 单系列（取 series[0]，与 pie/donut 同心智）；不显示占比百分比（半径是量级刻度不是份额）。
   * 同心参考圈（1/3、2/3、满半径）提供径向读数依据，不标刻度数字。
   */
  private renderPolarArea(data: ChartData, options: ChartOptions): string {
    const values = data.series[0]?.data ?? []
    const maxV = Math.max(0, ...values.map((v) => Number(v) || 0))
    if (maxV <= 0) return ''

    const cx = W / 2
    const cy = H / 2
    const r = Math.min(W, H) / 2 - 24

    // 同心参考圈：径向量级读数依据（token 描边、无填充）
    let out = ''
    for (const ratio of [1 / 3, 2 / 3, 1]) {
      out += `<circle class="grid-ring" cx="${cx}" cy="${cy}" r="${(r * ratio).toFixed(1)}"></circle>`
    }

    const n = values.length
    const sweep = 360 / n
    let angle = -90
    let labels = ''
    values.forEach((raw, i) => {
      const v = Math.max(0, Number(raw) || 0)
      const ri = (v / maxV) * r
      const cls = SWATCH_CLASSES[i % SWATCH_CLASSES.length]!
      const color = options.colors?.[i]
      const label = this.datumLabel(data.labels[i] ?? '', v)
      const tip = this.datumAttrs(options, data.labels[i] ?? '', v, 0, data.series[0]?.name)
      // 极区不带占比（半径是量级刻度不是份额）
      labels += this.sectorLabel(
        options,
        data.labels[i] ?? '',
        v,
        undefined,
        cx,
        cy,
        ri,
        angle + sweep / 2,
        sweep,
        ri * 0.5,
        data.series[0]?.name,
      )
      // 单分类（整圆）：SVG arc 起止点重合会被规范省略，改用 <circle> 才画得出来
      if (n === 1) {
        out += `<circle class="slice ${cls} animate" cx="${cx}" cy="${cy}" r="${ri.toFixed(1)}"${this.colorStyle(color)}${tip}><title>${this.escapeAttr(label)}</title></circle>`
        angle += sweep
        return
      }
      const a1 = (angle * Math.PI) / 180
      const a2 = ((angle + sweep) * Math.PI) / 180
      const large = sweep > 180 ? 1 : 0
      const x1 = cx + ri * Math.cos(a1)
      const y1 = cy + ri * Math.sin(a1)
      const x2 = cx + ri * Math.cos(a2)
      const y2 = cy + ri * Math.sin(a2)
      out += `<path class="slice ${cls} animate" d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${ri.toFixed(1)} ${ri.toFixed(1)} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z"${this.colorStyle(color)}${tip}><title>${this.escapeAttr(label)}</title></path>`
      angle += sweep
    })
    return out + labels
  }

  /**
   * 扇区常驻标签（pie / donut / polar-area 共用）：
   * - `show: false` 或扇区角跨度过小时跳过（防叠字）；
   * - 缺省 outside：扇区中角外推 10px，按左右半区定 text-anchor（正上/正下 middle）；
   * - `position: 'inside'`：放在扇区质心（insideR 由调用方按图型给出：pie 0.6r、donut 环带中线、polar 半径中线）。
   * 坐标用屏幕角公式（x = cx + r·cos，y = cy + r·sin，与扇区 path 同一坐标语义）——
   * 误用数学角 polarPoint（y = cy − r·sin）会把所有标签关于水平中线镜像（5175 实测实证）。
   * 标签文本走 labelText（formatter 优先，纯文本转义）。
   */
  private sectorLabel(
    options: ChartOptions,
    label: string,
    value: number,
    percent: number | undefined,
    cx: number,
    cy: number,
    r: number,
    midDeg: number,
    sweepDeg: number,
    insideR: number,
    seriesName?: string,
  ): string {
    if (!this.labelEnabled(options)) return ''
    if (sweepDeg < SECTOR_LABEL_MIN_SWEEP) return ''
    const text = this.labelText(label, value, percent, 0, seriesName)
    const pos: ChartLabelPosition = this.labelOptOf(options).position === 'inside' ? 'inside' : 'outside'
    const rad = (midDeg * Math.PI) / 180
    const cosx = Math.cos(rad)
    const sinx = Math.sin(rad)
    if (pos === 'inside') {
      const x = cx + insideR * cosx
      const y = cy + insideR * sinx
      return `<text class="data-label" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${this.escapeText(text)}</text>`
    }
    const x = cx + (r + 10) * cosx
    const y = cy + (r + 10) * sinx
    const anchor = cosx > 0.2 ? 'start' : cosx < -0.2 ? 'end' : 'middle'
    return `<text class="data-label" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${anchor}">${this.escapeText(text)}</text>`
  }

  /**
   * 水平网格线 + y 轴刻度文字（单轴：左轴；双轴：网格线按左轴画、右轴刻度贴右缘标注，
   * 避免双网格视觉混乱；轴名渲染在轴顶。刻度档数两轴一致（alignTicks 锚定））
   */
  private renderGrid(
    ticks: ChartTicks,
    plotH: number,
    opts?: {
      padL?: number
      padR?: number
      rightTicks?: ChartTicks | null
      leftLabels?: string[]
      rightLabels?: string[]
      names?: [string?, string?]
    },
  ): string {
    const padL = opts?.padL ?? PAD.l
    const padR = opts?.padR ?? PAD.r
    const right = opts?.rightTicks ?? null
    const names = opts?.names
    const locale = this.tickLocale()
    const leftLabels = opts?.leftLabels ?? ticks.values.map((v) => formatTick(v, ticks.step, locale))
    const rightLabels = opts?.rightLabels ?? (right ? right.values.map((v) => formatTick(v, right.step, locale)) : [])
    let out = ''
    const lines = ticks.values.length
    for (let i = 0; i < lines; i++) {
      const ratio = i / (lines - 1)
      const y = PAD.t + plotH - ratio * plotH
      out += `<line class="axis-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"></line>`
      out += `<text class="axis-text" x="${padL - TICK_GAP}" y="${(y + 4).toFixed(1)}" text-anchor="end">${leftLabels[i] ?? ''}</text>`
      if (right) {
        out += `<text class="axis-text" x="${W - padR + TICK_GAP}" y="${(y + 4).toFixed(1)}" text-anchor="start">${rightLabels[i] ?? ''}</text>`
      }
    }
    if (names?.[0]) {
      out += `<text class="axis-name" x="${padL}" y="10" text-anchor="start">${this.escapeText(names[0])}</text>`
    }
    if (names?.[1]) {
      out += `<text class="axis-name" x="${W - padR}" y="10" text-anchor="end">${this.escapeText(names[1])}</text>`
    }
    return out
  }

  /**
   * x 轴标签布局：旋转角（0 disables 旋转）与随之而变的底/右留白、标签锚点 y。
   * 旋转时按「旋转后包围盒」估宽（宽×cos + 行高×sin），底留白 = 间隙 + 宽×sin + 行高，
   * 绘图区随之变矮（plotH 由 axisContext/调用方按 padB 重算）；右留白至少容下最右标签的横向投影。
   */
  private xLabelLayout(
    labels: string[],
    options: ChartOptions,
  ): { rot: number; padB: number; padR: number; y: number } {
    const raw = options.xLabelRotate
    const rot = typeof raw === 'number' && Number.isFinite(raw) ? Math.min(90, Math.max(0, raw)) : 0
    if (rot === 0) return { rot: 0, padB: PAD.b, padR: PAD.r, y: H - 8 }
    const maxW = labels.reduce((m, s) => Math.max(m, this.estimateLabelWidth(s)), 0)
    const rad = (rot * Math.PI) / 180
    const padB = X_LABEL_GAP + maxW * Math.sin(rad) + X_LABEL_LINE
    return { rot, padB, padR: Math.max(PAD.r, maxW * Math.cos(rad) + 2), y: H - padB + X_LABEL_GAP }
  }

  /**
   * x 轴分类文字（折线对齐点、柱状对齐柱组中线）。
   * 间距不足时按可用宽度自动抽稀（每 k 个渲染一个），与主流图表库的 autoSkip 一致，
   * 避免密集分类（如 36 个日标签）叠加成一团；宽度按 user 单位估算——SVG 等比缩放，比例不变。
   * `layout.rot > 0` 时标签绕锚点顺时针旋转（列首贴刻度、向右下倾斜），按旋转后横向投影继续抽稀兜底。
   */
  private renderXLabels(
    labels: string[],
    plotL: number,
    plotW: number,
    anchor: 'top' | 'middle',
    layout: { rot: number; y: number } = { rot: 0, y: H - 8 },
  ): string {
    const n = labels.length
    if (n === 0) return ''
    const bandW = plotW / n
    const spacing = anchor === 'middle' ? bandW : n > 1 ? plotW / (n - 1) : plotW
    const maxW = labels.reduce((m, s) => Math.max(m, this.estimateLabelWidth(s)), 0)
    const rad = (layout.rot * Math.PI) / 180
    // 水平时占宽=文字宽；旋转后占宽=横向投影 宽×cos + 行高×sin（竖排时仅剩一个字高）
    const footprint = layout.rot > 0 ? maxW * Math.cos(rad) + X_LABEL_LINE * Math.sin(rad) : maxW
    const need = footprint + (layout.rot > 0 ? 2 : 6)
    const step = spacing > 0 ? Math.max(1, Math.ceil(need / spacing)) : 1
    const idx: number[] = []
    for (let i = 0; i < n; i += step) idx.push(i)
    const last = n - 1
    const cxOf = (i: number): number =>
      anchor === 'middle' ? plotL + i * bandW + bandW / 2 : n > 1 ? plotL + (i * plotW) / (n - 1) : plotL + plotW / 2
    const leftEdge = 0
    const rightEdge = W
    const widthOf = (i: number): number => this.estimateLabelWidth(labels[i] ?? '')
    // 端点真正越出 **viewBox** 时才改锚点（绘图区左右留白本身还能容纳半宽，过早内移会让标签压到相邻柱上）。
    // 对齐后端点向绘图区内多伸半个字宽，需按**各标签自身宽度**剔除会与其相撞的相邻标签，否则叠字。
    const lastClamped = layout.rot === 0 && cxOf(last) + widthOf(last) / 2 > rightEdge - 0.5
    if (idx[idx.length - 1] !== last && ((last - idx[idx.length - 1]!) * spacing >= need || lastClamped)) {
      idx.push(last)
    }
    /** 标签实际占位（user 单位）：越出 viewBox 时锚点内移，按自身宽度算左右缘 */
    const spanOf = (i: number): { left: number; right: number } => {
      const cx = cxOf(i)
      const w = widthOf(i)
      if (cx - w / 2 < leftEdge + 0.5) return { left: cx, right: cx + w }
      if (cx + w / 2 > rightEdge - 0.5) return { left: cx - w, right: cx }
      return { left: cx - w / 2, right: cx + w / 2 }
    }
    let draw = idx
    if (layout.rot === 0 && idx.length > 1) {
      draw = [...idx]
      const gap = 2
      // 保留首末两端，只剔除与端点真重叠的中间标签
      while (draw.length > 2) {
        const first = spanOf(draw[0]!)
        const next = spanOf(draw[1]!)
        if (next.left >= first.right + gap) break
        draw.splice(1, 1)
      }
      while (draw.length > 2) {
        const lastSpan = spanOf(draw[draw.length - 1]!)
        const prev = spanOf(draw[draw.length - 2]!)
        if (prev.right <= lastSpan.left - gap) break
        draw.splice(draw.length - 2, 1)
      }
    }
    const textAttrs = (cx: number, w: number): string => {
      if (layout.rot > 0) {
        return ` transform="rotate(${layout.rot} ${cx.toFixed(1)} ${layout.y})" style="text-anchor:start"`
      }
      // 越出 viewBox 的端点向内对齐（首 start / 末 end）
      if (cx - w / 2 < leftEdge + 0.5) return ' style="text-anchor:start"'
      if (cx + w / 2 > rightEdge - 0.5) return ' style="text-anchor:end"'
      return ''
    }
    let out = ''
    for (const i of draw) {
      const cx = cxOf(i)
      out += `<text class="axis-label" x="${cx.toFixed(1)}" y="${layout.y}"${textAttrs(cx, widthOf(i))}>${this.escapeText(labels[i] ?? '')}</text>`
    }
    return out
  }

  /** 标签宽估算（user 单位，axis-label 12px）：纯函数实现抽在 chart-geometry（组件复用同一口径） */
  private estimateLabelWidth(s: string): number {
    return estimateLabelWidth(s)
  }

  // ==================== 常驻数据标签（options.label / labelFormatter） ====================

  /** 九型常驻标签开关：`options.label.show === true` 才显示（缺省/boolean false 关闭）——
   *  既有九型在未开 label 时 SVG 输出逐字节零漂移。 */
  private labelEnabled(options: ChartOptions): boolean {
    return this.labelOptOf(options).show === true
  }

  /** gauge / funnel 标签开关：缺省显示（读数本体 / 漏斗阶段标签），显式 `show: false` 关闭 */
  private labelShowing(options: ChartOptions): boolean {
    return this.labelOptOf(options).show !== false
  }

  /** `options.label` 的对象形态（boolean 通道无 position；normalize 后恒为对象，此为类型收窄） */
  private labelOptOf(options: ChartOptions): ChartLabelOptions {
    return options.label && typeof options.label === 'object' ? options.label : {}
  }

  /**
   * 常驻标签文案：labelFormatter 优先（与 tooltip 同协议：非字符串/抛错回退默认，不中断渲染；
   * ctx 携带真实 seriesIndex/seriesName）；缺省 = locale 千分位数值（`maximumFractionDigits: 2`），
   * `percent` 给定时追加 `(xx%)`，`withName` 时前置分类名（漏斗 `标签 数值 (xx%)` 口径）。
   * 调用方必须先判标签开关再调本方法（惰性求值：未开启标签不得调用宿主 formatter）。
   */
  private labelText(
    label: string,
    value: number,
    percent?: number,
    seriesIndex = 0,
    seriesName?: string,
    withName = false,
  ): string {
    if (this.labelFormatterFn) {
      try {
        const ctx: ChartTooltipContext = { label, value, seriesIndex }
        if (seriesName) ctx.seriesName = seriesName
        if (percent != null) ctx.percent = percent
        const out: unknown = this.labelFormatterFn(ctx)
        if (typeof out === 'string') return out
      } catch {
        /* 宿主 formatter 异常不影响渲染：回退默认文案 */
      }
    }
    const num = formatChartValue(value, this.tickLocale())
    const body = percent != null ? `${num} (${percent}%)` : num
    return withName && label ? `${label} ${body}` : body
  }

  /**
   * 点状标签（line / area / radar）：点上方 8px（贴轴顶夹到 12 不裁切）或下方 18px，
   * anchor middle；候选盒跨系列统一走确定性贪心碰撞抽稀（首个候选必保留）。
   * 仅消费 top/bottom 枚举，其余 position 回退 top。
   * 候选只带几何与数据（不含成品文案）：开关判定通过后才调 labelText 算文案（惰性求值）。
   */
  private renderDotLabels(
    options: ChartOptions,
    points: Array<{ x: number; y: number; label: string; value: number; seriesIndex: number; seriesName?: string }>,
  ): string {
    if (!this.labelEnabled(options) || points.length === 0) return ''
    const pos: ChartLabelPosition = this.labelOptOf(options).position === 'bottom' ? 'bottom' : 'top'
    const boxes = points.map((p, index) => {
      const text = this.labelText(p.label, p.value, undefined, p.seriesIndex, p.seriesName)
      return {
        index,
        cx: p.x,
        baseline: pos === 'top' ? Math.max(p.y - 8, 12) : p.y + 18,
        width: estimateLabelWidth(text),
        anchor: 'middle' as const,
        text,
      }
    })
    return thinLabelBoxes(boxes)
      .map(
        (b) =>
          `<text class="data-label" x="${b.cx.toFixed(1)}" y="${b.baseline.toFixed(1)}" text-anchor="middle">${this.escapeText(b.text)}</text>`,
      )
      .join('')
  }

  /**
   * 柱状标签（bar / stacked-bar / combo bar 系列）：柱顶外侧 4px（贴轴顶夹 12），
   * `position: 'inside'` 放柱内顶部（对比色文字），柱高不足 20 回退外侧；anchor middle + 贪心抽稀。
   * 候选只带几何与数据，开关判定通过后才算文案（惰性求值）。
   */
  private renderBarLabels(
    options: ChartOptions,
    bars: Array<{
      x: number
      width: number
      topY: number
      height: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }>,
  ): string {
    if (!this.labelEnabled(options) || bars.length === 0) return ''
    const wantInside = this.labelOptOf(options).position === 'inside'
    const boxes = bars.map((b, index) => {
      const text = this.labelText(b.label, b.value, undefined, b.seriesIndex, b.seriesName)
      const inside = wantInside && b.height >= 20
      return {
        index,
        cx: b.x + b.width / 2,
        baseline: inside ? b.topY + 14 : Math.max(b.topY - 4, 12),
        width: estimateLabelWidth(text),
        anchor: 'middle' as const,
        inside,
        text,
      }
    })
    return thinLabelBoxes(boxes)
      .map((b) => {
        const cls = b.inside ? 'data-label on-shape' : 'data-label'
        return `<text class="${cls}" x="${b.cx.toFixed(1)}" y="${b.baseline.toFixed(1)}" text-anchor="middle">${this.escapeText(b.text)}</text>`
      })
      .join('')
  }

  /**
   * 横向条标签（horizontal-bar）：缺省条右端外侧 4px（anchor start）；
   * `position: 'inside'` 放条内右端（anchor end、对比色文字），条宽不足（< 文本宽 + 12）回退外侧。
   * 右缘越界由 renderHorizontalBars 的 padR 动态加大兜底（默认数值文案不越出 viewBox）。
   * 候选只带几何与数据，开关判定通过后才算文案（惰性求值）。
   */
  private renderHorizontalLabels(
    options: ChartOptions,
    bars: Array<{
      right: number
      centerY: number
      width: number
      label: string
      value: number
      seriesIndex: number
      seriesName?: string
    }>,
  ): string {
    if (!this.labelEnabled(options) || bars.length === 0) return ''
    const wantInside = this.labelOptOf(options).position === 'inside'
    const boxes = bars.map((b, index) => {
      const text = this.labelText(b.label, b.value, undefined, b.seriesIndex, b.seriesName)
      const w = estimateLabelWidth(text)
      const inside = wantInside && b.width >= w + 12
      return {
        index,
        cx: inside ? b.right - 4 : b.right + 4,
        baseline: b.centerY + 4,
        width: w,
        anchor: (inside ? 'end' : 'start') as 'end' | 'start',
        inside,
        text,
      }
    })
    return thinLabelBoxes(boxes)
      .map((b) => {
        const cls = b.inside ? 'data-label on-shape' : 'data-label'
        return `<text class="${cls}" x="${b.cx.toFixed(1)}" y="${b.baseline.toFixed(1)}" text-anchor="${b.anchor}">${this.escapeText(b.text)}</text>`
      })
      .join('')
  }

  // ==================== 指针仪表盘（type="gauge"） ====================

  /**
   * 指针仪表盘：单值读数（`series[0].data[0]`，标题取 `labels[0]`）。
   * 180° 上半圆轨道 + 数值弧（从 180° 左端扫到比例角）+ 4 等分刻度（min/25%/50%/75%/max）+
   * 指针与轴心 + 弧心下方大号数值（缺省显示，`label: false` 隐藏）与分类标题。
   * 量程 `options.min`（默认 0）.. `options.max`（默认 100；非有限或 max<=min 回退 0..100），
   * 值越界夹取；配色 `options.colors[0]` 缺省 primary；无入场动画（读数本体，不随动画闪动）。
   */
  private renderGauge(data: ChartData, options: ChartOptions): string {
    const title = data.labels[0] ?? ''
    const series = data.series[0]
    const rawValue = Number(series?.data[0])
    const value = Number.isFinite(rawValue) ? rawValue : 0
    let min = typeof options.min === 'number' && Number.isFinite(options.min) ? options.min : 0
    let max = typeof options.max === 'number' && Number.isFinite(options.max) ? options.max : 100
    if (!(max > min)) {
      min = 0
      max = 100
    }
    const ratio = gaugeRatio(value, min, max)
    const cx = GAUGE_CX
    const cy = GAUGE_CY
    const r = GAUGE_R
    const cls = SWATCH_CLASSES[0]!
    const style = this.colorStyle(options.colors?.[0])
    const tip = this.datumLabel(title, value)
    const attrs = this.datumAttrs(options, title, value, 0, series?.name)
    const locale = this.tickLocale()

    let out = ''
    // 分块刻度带（options.segments 2..40）：N 段弧替代单条轨道，块间 4° 间隙；bandColors 按块序循环
    // （可做量程色阶）；缺省连续轨道（round 端帽）零漂移。数值弧连续覆盖在分块带之上。
    const bands =
      typeof options.segments === 'number' && options.segments >= 2 ? gaugeBandArcs(cx, cy, r, options.segments, 4) : []
    if (bands.length > 0) {
      const bandColors = options.bandColors ?? []
      bands.forEach((d, bi) => {
        const color = bandColors.length > 0 ? bandColors[bi % bandColors.length] : undefined
        out += `<path class="gauge-band" d="${d}"${this.colorStyle(color)}></path>`
      })
    } else {
      out += `<path class="gauge-track" d="${gaugeArcPath(cx, cy, r, 1)}"></path>`
    }
    // 数值弧：比例 0 时不渲染（零长子路径配 round linecap 会被画成圆点）；
    // 分块模式随带区内缩（banded 平头端帽 + 值映射线性不变），连续模式圆头满幅零漂移
    const banded = bands.length > 0
    const gapRatio = 4 / 180
    const arc = banded
      ? gaugeArcPath(cx, cy, r, ratio, { from: gapRatio, to: 1 - gapRatio })
      : gaugeArcPath(cx, cy, r, ratio)
    if (arc)
      out += `<path class="gauge-arc${banded ? ' banded' : ''} ${cls}" d="${arc}"${style}${attrs}><title>${this.escapeAttr(tip)}</title></path>`
    // 刻度线 + 刻度值（4 等分 5 档）
    const step = (max - min) / 4
    for (const t of gaugeScaleTicks(min, max)) {
      const angle = gaugeAngleDeg(t.ratio)
      const p1 = polarPoint(cx, cy, r + 6, angle)
      const p2 = polarPoint(cx, cy, r + 14, angle)
      out += `<line class="gauge-tick" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}"></line>`
      const tp = polarPoint(cx, cy, r + 30, angle)
      const anchor = t.ratio === 0 ? 'end' : t.ratio === 1 ? 'start' : 'middle'
      out += `<text class="axis-text" x="${tp.x.toFixed(1)}" y="${(tp.y + 4).toFixed(1)}" text-anchor="${anchor}">${this.escapeText(formatTick(t.value, step, locale))}</text>`
    }
    // 指针（形态 options.needle 可切：缺省摆锤式长三角；'pointer' 尖朝外细针）+ 轴心
    // （title 与 datumAttrs 同数值弧，hover 读数一致；摆锤针尖被轴心圆覆盖）
    const needlePoints =
      options.needle === 'pointer'
        ? gaugeNeedlePointer(cx, cy, r - 18, 12, ratio)
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ')
        : gaugeNeedlePendulum(cx, cy, r - 18, 8, ratio)
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ')
    out += `<polygon class="gauge-needle ${cls}" points="${needlePoints}"${style}${attrs}><title>${this.escapeAttr(tip)}</title></polygon>`
    out += `<circle class="gauge-hub ${cls}" cx="${cx}" cy="${cy}" r="6"${style}${attrs}><title>${this.escapeAttr(tip)}</title></circle>`
    // 弧心读数（缺省显示；label: false / {show:false} 隐藏数值与标题）+ 分类标题
    if (this.labelShowing(options)) {
      out += `<text class="gauge-value" x="${cx}" y="${cy + 34}" text-anchor="middle">${this.escapeText(this.labelText(title, value, undefined, 0, series?.name))}</text>`
      if (title) {
        out += `<text class="axis-text" x="${cx}" y="${cy + 50}" text-anchor="middle">${this.escapeText(title)}</text>`
      }
    }
    return out
  }

  // ==================== 转化漏斗图（type="funnel"） ====================

  /**
   * 转化漏斗图：单系列多阶段（取 `series[0]`，与 pie/donut 同心智），自上而下按数据顺序居中
   * 排布梯形；第 i 层顶部展示第 i 阶段宽、底部展示第 i+1 阶段宽（末层底宽 = 自身宽收尾），
   * 相邻层边界宽度严格相等自然衔接；首层顶宽 = 首阶段自身宽（降序数据即满宽起步）；负值夹 0，
   * 0 值给最小 2px 可见细条；全 0 不画。
   * 逐阶段循环 token 配色（options.colors 可覆盖）、1px 底色描边分隔；`<title>` 与 tooltip 的
   * `percent` 均为相对首阶段的整数转化率（首阶段为 0 时不给）。
   * 标签缺省显示 `标签 数值 (xx%)`：宽梯形（≥ 文本估宽 + 16）放内部居中，窄梯形放右侧；
   * `position: 'inside' | 'outside'` 可强制（inside 放不下仍回退外侧防溢出）。
   */
  private renderFunnel(data: ChartData, options: ChartOptions): string {
    const series = data.series[0]
    const values = (series?.data ?? []).map((v) => {
      const n = Number(v)
      return Number.isFinite(n) ? Math.max(0, n) : 0
    })
    const n = values.length
    const max = Math.max(0, ...values)
    if (n === 0 || max <= 0) return ''

    const layers = funnelLayers(values, FUNNEL_MAX_W, { topY: FUNNEL_TOP_Y, bottomY: FUNNEL_BOTTOM_Y, gap: FUNNEL_GAP })
    const first = values[0]!
    const showLabel = this.labelShowing(options)
    const forced = this.labelOptOf(options).position
    let out = ''
    // 标签候选统一收集（几何与文案先在开关判定内算好），末尾过贪心碰撞抽稀（层多防叠字）
    const labelBoxes: Array<{
      index: number
      cx: number
      baseline: number
      width: number
      anchor: 'start' | 'middle' | 'end'
      text: string
    }> = []
    layers.forEach((layer, i) => {
      const v = values[i]!
      const x1 = FUNNEL_CX - layer.topW / 2
      const x2 = FUNNEL_CX + layer.topW / 2
      const x3 = FUNNEL_CX + layer.bottomW / 2
      const x4 = FUNNEL_CX - layer.bottomW / 2
      const cls = SWATCH_CLASSES[i % SWATCH_CLASSES.length]!
      const color = options.colors?.[i]
      const percent = first > 0 ? Math.round((v / first) * 100) : undefined
      const name = data.labels[i] ?? ''
      const tip = percent != null ? `${this.datumLabel(name, v)} (${percent}%)` : this.datumLabel(name, v)
      const d = `M ${x1.toFixed(1)} ${layer.topY.toFixed(1)} L ${x2.toFixed(1)} ${layer.topY.toFixed(1)} L ${x3.toFixed(1)} ${layer.bottomY.toFixed(1)} L ${x4.toFixed(1)} ${layer.bottomY.toFixed(1)} Z`
      out += `<path class="funnel-layer ${cls}" d="${d}"${this.colorStyle(color)}${this.datumAttrs(options, name, v, 0, series?.name, percent)}><title>${this.escapeAttr(tip)}</title></path>`
      if (showLabel) {
        const text = this.labelText(name, v, percent, 0, series?.name, true)
        const textW = estimateLabelWidth(text)
        // 自动：宽层内部居中、窄层右侧；强制 outside 直接外侧；强制 inside 放不下仍回退外侧（防溢出）
        const fitsInside = layer.topW >= textW + 16
        const inside = forced !== 'outside' && fitsInside
        const baseline = (layer.topY + layer.bottomY) / 2 + 4
        if (inside) {
          labelBoxes.push({ index: i, cx: FUNNEL_CX, baseline, width: textW, anchor: 'middle', text })
        } else {
          // 外侧标签右缘夹取：ax + 文本宽越出 viewBox（W-4）时锚点夹回右缘并改 anchor end
          let ax = FUNNEL_CX + Math.max(layer.topW, layer.bottomW) / 2 + 8
          let anchor: 'start' | 'end' = 'start'
          if (ax + textW > W - 4) {
            anchor = 'end'
            ax = W - 4
          }
          labelBoxes.push({ index: i, cx: ax, baseline, width: textW, anchor, text })
        }
      }
    })
    return (
      out +
      thinLabelBoxes(labelBoxes)
        .map(
          (b) =>
            `<text class="data-label" x="${b.cx.toFixed(1)}" y="${b.baseline.toFixed(1)}" text-anchor="${b.anchor}">${this.escapeText(b.text)}</text>`,
        )
        .join('')
    )
  }

  private renderLegend(legend: HTMLElement, data: ChartData, options: ChartOptions): void {
    const show = data.series.length > 1 && options.showLegend !== false
    legend.hidden = !show
    if (!show) return
    legend.innerHTML = data.series
      .map((s, i) => {
        const cls = SWATCH_CLASSES[i % SWATCH_CLASSES.length]!
        const color = options.colors?.[i]
        return `<span class="legend-item"><i class="legend-dot ${cls}"${this.colorStyle(color)}></i><span class="legend-name">${this.escapeText(s.name)}</span></span>`
      })
      .join('')
  }

  private datumLabel(label: string, value: number): string {
    return `${label}: ${value}`
  }

  /**
   * 数据图元的 tooltip 元数据。仅在 `options.tooltip` 开启时输出——默认渲染字节不变
   * （默认行为零变化，也不给未开启的图表加无用属性）。值全部转义后注入，
   * hover 委托据此还原 ctx，事件回调里不必反查数据表。
   */
  private datumAttrs(
    options: ChartOptions,
    label: string,
    value: number,
    seriesIndex: number,
    seriesName?: string,
    percent?: number,
  ): string {
    if (options.tooltip !== true) return ''
    let out = ` data-chart-datum data-tip-label="${this.escapeAttr(label)}" data-tip-value="${this.escapeAttr(String(value))}" data-tip-series-index="${seriesIndex}"`
    if (seriesName) out += ` data-tip-series="${this.escapeAttr(seriesName)}"`
    if (percent != null) out += ` data-tip-percent="${this.escapeAttr(String(percent))}"`
    return out
  }

  // ==================== opt-in 自定义浮层（options.tooltip） ====================

  /**
   * 取（或惰性建）单例浮层：render 重建 shadow 后旧节点脱离文档，按 isConnected 检查重建。
   * DSD 水合路径不重建 shadow——快照里已带浮层节点时直接接管，避免重复创建两个浮层。
   */
  private ensureTooltip(): HTMLElement {
    if (this.tooltipEl?.isConnected) return this.tooltipEl
    const existing = this.shadow.querySelector<HTMLElement>('[part="tooltip"]')
    if (existing) {
      this.tooltipEl = existing
      return existing
    }
    const el = document.createElement('div')
    el.className = 'chart-tooltip'
    el.setAttribute('part', 'tooltip')
    el.setAttribute('role', 'tooltip')
    el.setAttribute('data-visible', 'false')
    this.shadow.appendChild(el)
    this.tooltipEl = el
    return el
  }

  /** 显示浮层：文案 + top-start 锚定数据图元 + 视口夹取（与 table cell-tooltip 同源 floating 引擎） */
  private showTooltip(shape: Element, ctx: ChartTooltipContext): void {
    const el = this.ensureTooltip()
    // 纯文本写入（formatter 返回值不解析 HTML）
    el.textContent = this.tooltipText(ctx)
    el.setAttribute('data-visible', 'true')
    // 浮层落位 portal 宿主后再定位（fixed 坐标在宿主内语义不变）
    this.syncTooltipPortal()
    const pos = computePosition(
      shape.getBoundingClientRect(),
      el.getBoundingClientRect(),
      'top-start',
      getViewportRect(),
      6,
      true,
      {
        direction: resolveDirection(this),
      },
    )
    el.style.left = `${pos.left}px`
    el.style.top = `${pos.top}px`
  }

  /** 隐藏浮层（拆 portal 会话还原面板；单例节点保留复用） */
  private hideTooltip(): void {
    this.tooltipEl?.setAttribute('data-visible', 'false')
    this.tooltipSession?.destroy()
    this.tooltipSession = null
  }

  /** 销毁浮层节点（tooltip 关闭 / 断开连接清理用；默认零孤儿浮层） */
  private destroyTooltip(): void {
    this.tooltipSession?.destroy()
    this.tooltipSession = null
    this.tooltipEl?.remove()
    this.tooltipEl = null
    // DSD 快照可能带出未登记的浮层节点：一并清掉（关闭即销毁，不留残余）
    let stray = this.shadow.querySelector('[part="tooltip"]')
    while (stray) {
      stray.remove()
      stray = this.shadow.querySelector('[part="tooltip"]')
    }
  }

  /** 从数据图元的元数据属性还原 ctx（未开启 tooltip 的图形不带这些属性 → null） */
  private ctxOfShape(shape: Element): ChartTooltipContext | null {
    const label = shape.getAttribute('data-tip-label')
    if (label == null) return null
    const rawValue = Number(shape.getAttribute('data-tip-value'))
    const rawIndex = Number(shape.getAttribute('data-tip-series-index'))
    const seriesName = shape.getAttribute('data-tip-series')
    const rawPercent = shape.getAttribute('data-tip-percent')
    const ctx: ChartTooltipContext = {
      label,
      value: Number.isFinite(rawValue) ? rawValue : 0,
      seriesIndex: Number.isFinite(rawIndex) ? rawIndex : 0,
    }
    if (seriesName) ctx.seriesName = seriesName
    if (rawPercent != null) {
      const percent = Number(rawPercent)
      if (Number.isFinite(percent)) ctx.percent = percent
    }
    return ctx
  }

  /** 浮层文案：宿主 formatter 优先（抛错/返回非字符串回退默认，不打断 hover） */
  private tooltipText(ctx: ChartTooltipContext): string {
    if (this.formatterFn) {
      try {
        const out: unknown = this.formatterFn(ctx)
        if (typeof out === 'string') return out
      } catch {
        /* 宿主 formatter 异常不影响浮层：回退默认文案 */
      }
    }
    return this.defaultTooltipText(ctx)
  }

  /** 默认文案：`分类: 值`（带系列名时前置，饼系追加占比），与原生 `<title>` 同口径 */
  private defaultTooltipText(ctx: ChartTooltipContext): string {
    const base = this.datumLabel(ctx.label, ctx.value)
    const text = ctx.seriesName ? `${ctx.seriesName} · ${base}` : base
    return ctx.percent != null ? `${text} (${ctx.percent}%)` : text
  }

  /** pointerover 委托：命中数据图元先派发 `oas-chart-tooltip`，未被 preventDefault 才显示默认浮层 */
  private handlePointerOver = (e: Event): void => {
    if (!this.tooltipOn) return
    const target = e.target as Element | null
    const shape = typeof target?.closest === 'function' ? target.closest('[data-chart-datum]') : null
    if (!shape || !this.shadow.contains(shape)) {
      this.hideTooltip()
      return
    }
    const ctx = this.ctxOfShape(shape)
    if (!ctx) {
      this.hideTooltip()
      return
    }
    // 先派发：宿主 preventDefault() 即接管（接管则不显示默认浮层）
    const notPrevented = this.emit('chart-tooltip', ctx, { cancelable: true })
    if (!notPrevented) {
      this.hideTooltip()
      return
    }
    this.showTooltip(shape, ctx)
  }

  /** pointerout 委托：离开数据图元即隐藏（浮层 pointer-events:none 不会自遮挡） */
  private handlePointerOut = (e: Event): void => {
    if (!this.tooltipOn) return
    const target = e.target as Element | null
    if (typeof target?.closest === 'function' && target.closest('[data-chart-datum]')) this.hideTooltip()
  }

  /** 页面级/外层容器滚动时隐藏浮层（scroll 不冒泡，document capture 捕获——浮层滞留原位） */
  private handleDocScrollForTooltip = (): void => {
    if (!this.tooltipOn) return
    this.hideTooltip()
  }

  private maxValue(data: ChartData): number {
    let max = 0
    for (const s of data.series) for (const v of s.data) max = Math.max(max, Number(v) || 0)
    return max
  }

  /** 双轴声明检测：options.yAxis 第 2 项存在（仅声明；实际启用还需两侧均有绑定系列，见 axisContext） */
  private isDualAxis(options: ChartOptions): boolean {
    return Array.isArray(options.yAxis) && options.yAxis.length > 1 && options.yAxis[1] != null
  }

  /** 系列绑定的 y 轴（缺省/非法值归左轴 0） */
  private axisOf(series: ChartSeries): 0 | 1 {
    return series.yAxisIndex === 1 ? 1 : 0
  }

  /** 指定轴的量程基准：该轴绑定系列的 max（无绑定系列 → 0） */
  private maxForAxis(data: ChartData, axis: 0 | 1): number {
    let max = 0
    for (const s of data.series) {
      if (this.axisOf(s) !== axis) continue
      for (const v of s.data) max = Math.max(max, Number(v) || 0)
    }
    return max
  }

  /** 折线平滑：Catmull-Rom 转三次贝塞尔——曲线经过每个数据点（端点处重用端点；控制点由相邻点 1/6 张力算出）。
      此前中点二次贝塞尔（midpoint smoothing）曲线在点间中点穿过、不过数据点，dot 偏离（实测"点不在线上"） */
  private smoothPath(pts: Array<{ x: number; y: number }>): string {
    if (pts.length < 2) return pts.length === 1 ? `M ${pts[0]!.x} ${pts[0]!.y}` : ''
    const f = (n: number): string => n.toFixed(1)
    const n = pts.length
    let d = `M ${f(pts[0]!.x)} ${f(pts[0]!.y)}`
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]! // 前前点（首段重用首点）
      const p1 = pts[i]!
      const p2 = pts[i + 1]!
      const p3 = pts[Math.min(n - 1, i + 2)]! // 后后点（末段重用末点）
      const c1x = p1.x + (p2.x - p0.x) / 6
      const c1y = p1.y + (p2.y - p0.y) / 6
      const c2x = p2.x - (p3.x - p1.x) / 6
      const c2y = p2.y - (p3.y - p1.y) / 6
      d += ` C ${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2.x)} ${f(p2.y)}`
    }
    return d
  }

  private resolveData(): ChartData | null {
    if (this.dataProp) return this.dataProp
    return this.normalizeData(this.getAttr('data', ''))
  }

  private normalizeData(value: unknown): ChartData | null {
    if (value == null || value === '') return null
    let parsed: unknown = value
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value)
      } catch {
        return null
      }
    }
    if (Array.isArray(parsed)) {
      const labels: string[] = []
      const data: number[] = []
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue
        const rec = item as Record<string, unknown>
        const label = rec.label != null ? String(rec.label) : ''
        const num = Number(rec.value)
        if (label === '') continue
        labels.push(label)
        data.push(Number.isFinite(num) ? num : 0)
      }
      if (labels.length === 0) return null
      return { labels, series: [{ name: '', data }] }
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>
      const labels = Array.isArray(obj.labels) ? obj.labels.map((l) => String(l)) : []
      const series = Array.isArray(obj.series)
        ? obj.series
            .map((s): ChartSeries | null => {
              if (!s || typeof s !== 'object') return null
              const rec = s as Record<string, unknown>
              const data = Array.isArray(rec.data)
                ? rec.data.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0))
                : []
              if (data.length === 0) return null
              const name = rec.name != null ? String(rec.name) : ''
              const type: ChartSeries['type'] | undefined =
                rec.type === 'bar' || rec.type === 'line' || rec.type === 'area' ? rec.type : undefined
              // yAxisIndex 类型矫正：数字 1 / 字符串 "1"（含 "1.0"/"01" 等数值 1 的写法）绑右轴，
              // 其余（true/false/null/[1]/1.9/"2"…）一律归左轴缺省——不用 Number() 全量强制转换，
              // 否则 true/[1] 会被转成 1 误绑右轴（与「缺省/非法值归左轴」契约冲突）
              const rawAxis: unknown = rec.yAxisIndex
              const yAxisIndex: ChartSeries['yAxisIndex'] | undefined =
                (typeof rawAxis === 'number' && rawAxis === 1) ||
                (typeof rawAxis === 'string' && rawAxis.trim() !== '' && Number(rawAxis) === 1)
                  ? 1
                  : undefined
              const outSeries: ChartSeries = { name, data }
              if (type) outSeries.type = type
              if (yAxisIndex) outSeries.yAxisIndex = yAxisIndex
              return outSeries
            })
            .filter((s): s is ChartSeries => s !== null)
        : []
      if (labels.length === 0 || series.length === 0) return null
      return { labels, series }
    }
    return null
  }

  private resolveOptions(): ChartOptions {
    if (this.optionsProp) return this.optionsProp
    return this.normalizeOptions(this.getAttr('options', ''))
  }

  private normalizeOptions(value: unknown): ChartOptions {
    if (value == null || value === '') return {}
    let parsed: unknown = value
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value)
      } catch {
        return {}
      }
    }
    if (!parsed || typeof parsed !== 'object') return {}
    const obj = parsed as Record<string, unknown>
    const out: ChartOptions = {}
    if (typeof obj.smooth === 'boolean') out.smooth = obj.smooth
    if (typeof obj.showLegend === 'boolean') out.showLegend = obj.showLegend
    if (typeof obj.gradient === 'boolean') out.gradient = obj.gradient
    if (typeof obj.max === 'number' && Number.isFinite(obj.max)) out.max = obj.max
    // gauge 量程下限：有限数才收（负值合法；max <= min 的回退在 renderGauge 内统一处理）
    if (typeof obj.min === 'number' && Number.isFinite(obj.min)) out.min = obj.min
    // gauge 指针形态：仅收 pendulum/pointer 枚举，缺省/非法保持 undefined（按 pendulum 渲染）
    if (obj.needle === 'pendulum' || obj.needle === 'pointer') out.needle = obj.needle
    // gauge 分块刻度带：整数 2..40 才收（缺省/非法 = 连续轨道零漂移）
    if (typeof obj.segments === 'number' && Number.isInteger(obj.segments) && obj.segments >= 2 && obj.segments <= 40) {
      out.segments = obj.segments
    }
    // 分块刻度带配色：按块序循环（与 colors 同口径转义）
    if (Array.isArray(obj.bandColors)) out.bandColors = obj.bandColors.map((c) => String(c))
    // 常驻数据标签：boolean 等价 { show }，对象只收合法字段；未设置保持 undefined（零漂移）
    const label = normalizeLabelOptions(obj.label)
    if (label) out.label = label
    if (typeof obj.xLabelRotate === 'number' && Number.isFinite(obj.xLabelRotate)) out.xLabelRotate = obj.xLabelRotate
    if (obj.radarShape === 'circle' || obj.radarShape === 'polygon') out.radarShape = obj.radarShape
    if (typeof obj.tooltip === 'boolean') out.tooltip = obj.tooltip
    if (Array.isArray(obj.colors)) out.colors = obj.colors.map((c) => String(c))
    if (Array.isArray(obj.yAxis)) {
      // 轴名可选：条目存在即占位（缺名 = 无名轴）；仅第 2 项非空才启用右轴。
      // 非对象/缺 name 的条目按「存在但无名」处理（yAxis:[{},{}] 是合法双轴声明）
      const axes = obj.yAxis.slice(0, 2).map((a): { name?: string } | undefined => {
        if (a == null) return undefined
        if (typeof a !== 'object') return {}
        const name = (a as Record<string, unknown>).name
        return typeof name === 'string' ? { name } : {}
      })
      if (axes[0]) out.yAxis = [axes[0], axes[1]]
    }
    return out
  }

  private escapeText(text: string): string {
    return escapeText(text)
  }

  private escapeAttr(text: string): string {
    return escapeAttr(text)
  }

  /**
   * 系列配色内联 style：色值来自宿主 options.colors，必须先转义再注入属性。
   * 否则恶意值（含 `"`）可引号逃逸注入事件属性/额外 SVG 节点（DOM 注入）。
   */
  private colorStyle(color: string | undefined): string {
    return color ? ` style="color:${this.escapeAttr(color)}"` : ''
  }
}
