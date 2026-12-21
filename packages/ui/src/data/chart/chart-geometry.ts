/**
 * chart 纯函数几何与标签布局模块（内部模块，不进公开 API）。
 *
 * 契约：
 * - 零 DOM 依赖：SSR 快照与客户端渲染共用，同一输入输出逐字节确定（无模块级随机 / 自增 id）；
 * - `normalizeLabelOptions` 归一 `options.label`：boolean 等价 `{ show }`，对象只收合法
 *   `show` 布尔与合法 `position` 枚举，非法值丢弃；未设置返回 undefined（既有输出零漂移）；
 * - `formatChartValue` 常驻标签数值文案：生效 locale 的 `Intl.NumberFormat`
 *   （千分位分组 + 最多 2 位小数），非法 locale 固定回退 en-US 不抛错（SSR / 客户端一致）；
 * - gauge / funnel 几何为纯计算（角度 / 弧路径 / 梯形层），组件层只做字符串拼装与转义。
 */

export type ChartLabelPosition = 'top' | 'bottom' | 'right' | 'inside' | 'outside'

/** `options.label` 的归一形态（常驻数据标签） */
export interface ChartLabelOptions {
  show?: boolean
  position?: ChartLabelPosition
}

/** 合法的标签方位枚举 */
const LABEL_POSITIONS: ReadonlySet<string> = new Set(['top', 'bottom', 'right', 'inside', 'outside'])

/**
 * 归一化 `options.label`：
 * - `true` → `{ show: true }`；`false` → `{ show: false }`；
 * - 对象 → 只收合法 `show` 布尔与合法 `position` 枚举，非法值丢弃（收不到合法字段返回 `{}`）；
 * - 其余（undefined / null / 原始值 / 数组）→ `undefined`（调用方保持未设置语义，零漂移）。
 */
export function normalizeLabelOptions(raw: unknown): ChartLabelOptions | undefined {
  if (raw === true) return { show: true }
  if (raw === false) return { show: false }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const rec = raw as Record<string, unknown>
  const out: ChartLabelOptions = {}
  if (typeof rec.show === 'boolean') out.show = rec.show
  if (typeof rec.position === 'string' && LABEL_POSITIONS.has(rec.position)) {
    out.position = rec.position as ChartLabelPosition
  }
  return out
}

// ==================== 常驻标签数值文案 ====================

/** 非法 locale 的固定回退（与 ticks 同口径：不依赖运行环境默认值，双端快照一致） */
const FALLBACK_LOCALE = 'en-US'

/** NumberFormat 缓存（locale 键控，FIFO 上限淘汰，防宿主持续注入不同非法 locale 撑爆内存） */
const VALUE_FORMATTER_CACHE_MAX = 64
const valueFormatterCache = new Map<string, Intl.NumberFormat>()

/** 构造（或复用）标签数值 formatter；非法 locale 回退一次 en-US，Intl 整体不可用再退化 toFixed */
function valueFormatterFor(locale: string): Intl.NumberFormat {
  const cached = valueFormatterCache.get(locale)
  if (cached) return cached
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: 2 }
  let formatter: Intl.NumberFormat
  try {
    formatter = new Intl.NumberFormat(locale, options)
  } catch {
    try {
      formatter = new Intl.NumberFormat(FALLBACK_LOCALE, options)
    } catch {
      formatter = { format: (value: number) => value.toFixed(2) } as unknown as Intl.NumberFormat
    }
  }
  if (valueFormatterCache.size >= VALUE_FORMATTER_CACHE_MAX) {
    const oldest = valueFormatterCache.keys().next().value
    if (oldest !== undefined) valueFormatterCache.delete(oldest)
  }
  valueFormatterCache.set(locale, formatter)
  return formatter
}

/**
 * 常驻标签数值文案：千分位分组 + 最多 2 位小数（如 `3,600` / `44.16`）。
 * 非有限值直接字符串化（渲染层哨兵，不静默显示 0）；非法 locale 固定回退 en-US 不抛错。
 */
export function formatChartValue(value: number, locale: string): string {
  if (!Number.isFinite(value)) return String(value)
  return valueFormatterFor(locale).format(value)
}

// ==================== 标签盒估算与贪心碰撞抽稀 ====================

/**
 * 标签宽估算（12px 字形，user 单位）：CJK 12；宽拉丁字形按实测上界偏保守取，
 * 避免低估导致叠字 / 裁切。与组件既有刻度列宽推导同口径。
 */
export function estimateLabelWidth(s: string): number {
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

/** 标签候选盒：锚点 (cx, baseline) + 估宽 + 文字锚向（盒范围由锚向推导） */
export interface LabelBox {
  /** 候选原始下标（抽稀后据此回填保留哪些点） */
  index: number
  /** 锚点 x（user 单位） */
  cx: number
  /** 文字基线 y（user 单位） */
  baseline: number
  /** 估算文本宽 */
  width: number
  /** SVG text-anchor 语义 */
  anchor: 'start' | 'middle' | 'end'
}

/** 盒的垂直占位：12px 字形基线上方 10、下方 2 */
const BOX_ASCENT = 10
const BOX_DESCENT = 2

/** 盒的实际左右缘（按锚向展开） */
function boxSpan(b: LabelBox): { left: number; right: number } {
  if (b.anchor === 'start') return { left: b.cx, right: b.cx + b.width }
  if (b.anchor === 'end') return { left: b.cx - b.width, right: b.cx }
  return { left: b.cx - b.width / 2, right: b.cx + b.width / 2 }
}

/** 两盒是否相交（含 gap 间距扩张：任一方向净距不足 gap 即视为相交） */
export function boxesOverlap<T extends LabelBox, U extends LabelBox>(a: T, b: U, gap: number): boolean {
  const sa = boxSpan(a)
  const sb = boxSpan(b)
  const horizontal = sa.left <= sb.right + gap && sb.left <= sa.right + gap
  const vertical =
    a.baseline - BOX_ASCENT <= b.baseline + BOX_DESCENT + gap &&
    b.baseline - BOX_ASCENT <= a.baseline + BOX_DESCENT + gap
  return horizontal && vertical
}

/**
 * 确定性贪心碰撞抽稀：按候选顺序遍历，与任一已保留盒（含 gap 间距）相交则跳过。
 * 首个候选必然保留（已放置集为空）；输入顺序即优先级（宿主数据顺序）。
 * 纯函数无状态：同一输入重复调用输出一致（SSR 逐字节确定的基石）。
 * 泛型保留候选的自带扩展字段（调用方随盒传递渲染所需的额外标注）。
 */
export function thinLabelBoxes<T extends LabelBox>(boxes: T[], gap = 4): T[] {
  const kept: T[] = []
  for (const candidate of boxes) {
    if (!kept.some((k) => boxesOverlap(k, candidate, gap))) kept.push(candidate)
  }
  return kept
}

// ==================== gauge（指针仪表盘）几何 ====================

/** 比例：值夹取到 [min, max] 并归一到 0..1；非有限值归 0（渲染防御） */
export function gaugeRatio(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || !(max > min)) return 0
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

/** 比例 → 数学角（度）：0 → 180°（左端水平）、1 → 0°（右端水平）、0.5 → 90°（正上） */
export function gaugeAngleDeg(ratio: number): number {
  return 180 - ratio * 180
}

/** 数学角（度）→ 平面点（SVG y 轴向下：90° 为正上方） */
export function polarPoint(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) }
}

/**
 * 数值弧路径：默认从 180° 左端沿上半圆扫到比例角（顺时针 sweep=1）。
 * 可选 span 把跨度重映射进带区内缩区（分块刻度带模式）：起点 = span.from、
 * 终点 = span.from + ratio·(span.to − span.from)——值映射线性不变（0 仍无弧、1 到 span.to），
 * 段扫角 ≤ span 宽度 ≤ 180° 恒走短弧（sweep=1，large-arc 恒 0）。
 * 零比例返回空串（零长子路径配 round linecap 会被浏览器画成圆点，直接不渲染弧元素）。
 */
export function gaugeArcPath(
  cx: number,
  cy: number,
  r: number,
  ratio: number,
  span?: { from: number; to: number },
): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return ''
  const clamped = Math.min(1, ratio)
  const from = span ? span.from : 0
  const to = span ? span.from + clamped * (span.to - span.from) : clamped
  const start = polarPoint(cx, cy, r, 180 - from * 180)
  const end = polarPoint(cx, cy, r, 180 - to * 180)
  // 半圆量程扫角 θ ≤ 180°，恒走短弧（sweep=1 自左端顺时针过顶），large-arc 恒 0；
  // θ<180° 时误置 1 会被浏览器画成 360°−θ 长弧绕底一圈（>50% 读数弧带断裂畸形，5175 实测实证）
  return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 0 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`
}

/** 量程刻度：4 等分 5 档（min / 25% / 50% / 75% / max），ratio 供几何定位、value 供格式化 */
export function gaugeScaleTicks(min: number, max: number): Array<{ ratio: number; value: number }> {
  return [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({ ratio, value: min + ratio * (max - min) }))
}

/**
 * 尖朝外细针（主流图表库惯例）：细长三角，锐利针尖对准刻度、底边收于轴心后短尾。
 * 三点轮廓（组件 toFixed 后拼 SVG points 串）：tip（锐利针尖 = 圆心 + dir·len）→ 底角1 → 底角2。
 * dir = 针向单位向量（极点角）、perp = 垂直单位向量；底边中心 = 圆心 − dir·tail，
 * 两底角 = 底边中心 ± perp·2.5。
 */
export function gaugeNeedlePointer(
  cx: number,
  cy: number,
  len: number,
  tail: number,
  ratio: number,
): Array<{ x: number; y: number }> {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0))
  const angle = gaugeAngleDeg(clamped)
  const rad = (angle * Math.PI) / 180
  const cosA = Math.cos(rad)
  const sinA = Math.sin(rad)
  const dirX = cosA
  const dirY = -sinA
  const perpX = -dirY
  const perpY = dirX
  const shaftHalfW = 2.5
  const baseCenter = { x: cx - dirX * tail, y: cy - dirY * tail }
  const tip = { x: cx + dirX * len, y: cy + dirY * len }
  return [
    tip,
    { x: baseCenter.x + perpX * shaftHalfW, y: baseCenter.y + perpY * shaftHalfW },
    { x: baseCenter.x - perpX * shaftHalfW, y: baseCenter.y - perpY * shaftHalfW },
  ]
}

/**
 * 摆锤式长三角指针：锐利针尖落在轴心（轴心圆覆盖针尖）、宽底平行贴近刻度带——Excel
 * 仪表盘惯例，针尖朝轴心、读数由宽底在刻度带上的位置指示。
 * 三点轮廓（组件 toFixed 后拼 SVG points 串）：apex（恒为圆心）→ base+perp·halfW → base−perp·halfW。
 * dir = 针向单位向量（极点角）、perp = 垂直单位向量；宽底中心 base = 圆心 + dir·len，
 * 两底角 = base ± perp·halfW。
 */
export function gaugeNeedlePendulum(
  cx: number,
  cy: number,
  len: number,
  halfW: number,
  ratio: number,
): Array<{ x: number; y: number }> {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0))
  const angle = gaugeAngleDeg(clamped)
  const rad = (angle * Math.PI) / 180
  const cosA = Math.cos(rad)
  const sinA = Math.sin(rad)
  const dirX = cosA
  const dirY = -sinA
  const perpX = -dirY
  const perpY = dirX
  const base = { x: cx + dirX * len, y: cy + dirY * len }
  return [
    { x: cx, y: cy },
    { x: base.x + perpX * halfW, y: base.y + perpY * halfW },
    { x: base.x - perpX * halfW, y: base.y - perpY * halfW },
  ]
}

/**
 * 分块刻度带：把 180° 半圆等分为 count 段弧，段间各留 gapDeg 间隙——Excel 仪表盘分块惯例
 * （可配组件 bandColors 做量程色阶：块序对应量程区间，色深编码量程，读屏由 aria 冗余通道兜底）。
 * 整体内缩：segLen = 1/count − gapRatio（gapRatio = gapDeg/180），段 i 起点 = gapRatio/2 +
 * i·(segLen + gapRatio)、终点 = 起点 + segLen——首段起于半间隙、末段止于 1 − gapRatio/2
 * （首尾各留半间隙内缩，刻度带不触半圆两端，对齐分段仪表盘惯例），内部间隙不变。
 * 段弧复用 gaugeArcPath 弧公式（起点角 = 180−ratio·180，sweep 过顶，段扫角 ≤ 180/count < 180°
 * 故 large-arc 恒 0）；gapDeg 非有限/负值按 0，超大 gap 收敛到段跨度一半保证段弧非空。
 */
export function gaugeBandArcs(cx: number, cy: number, r: number, count: number, gapDeg: number): string[] {
  const safeCount = Number.isInteger(count) && count >= 2 ? Math.floor(count) : 0
  if (safeCount === 0) return []
  const segSpan = 180 / safeCount
  const requestedGap = Number.isFinite(gapDeg) && gapDeg > 0 ? gapDeg : 0
  const gap = Math.min(requestedGap, segSpan * 0.5)
  const gapRatio = gap / 180
  const segLen = 1 / safeCount - gapRatio
  const arcs: string[] = []
  for (let i = 0; i < safeCount; i++) {
    const from = gapRatio / 2 + i * (segLen + gapRatio)
    const to = from + segLen
    const start = polarPoint(cx, cy, r, 180 - from * 180)
    const end = polarPoint(cx, cy, r, 180 - to * 180)
    arcs.push(`M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 0 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`)
  }
  return arcs
}

// ==================== funnel（转化漏斗）几何 ====================

/** 各阶段宽度：按 v/max 等比；非有限值按 0 参与、0 值给最小 2px（可见细条，不消失） */
export function funnelLayerWidths(values: number[], maxW: number): number[] {
  const safe = values.map((v) => (Number.isFinite(v) ? Math.max(0, v) : 0))
  const max = Math.max(0, ...safe)
  return safe.map((v) => Math.max(2, (max > 0 ? v / max : 0) * maxW))
}

/** 单层梯形几何（宽为顶 / 底边宽度，x 居中由组件换算） */
export interface FunnelLayer {
  index: number
  topW: number
  bottomW: number
  topY: number
  bottomY: number
}

/**
 * 漏斗分层：自上而下按数据顺序排 n 层（层间 gap）。第 i 层梯形顶部展示第 i 阶段宽、
 * 底部展示第 i+1 阶段宽（末层底宽 = 自身宽矩形收尾）——相邻层边界宽度严格相等
 * （layer_i.bottomW = layer_{i+1}.topW），斜边自然衔接成漏斗。首层顶宽 = 自身宽
 * （降序数据即 maxW 满宽；非降序/首层 0 值按真实比例，不再强制满宽失真）。
 * 层高均分（可用高扣除层间距）；非有限值经 funnelLayerWidths 按 0 参与。
 */
export function funnelLayers(
  values: number[],
  maxW: number,
  opts: { topY: number; bottomY: number; gap: number },
): FunnelLayer[] {
  const n = values.length
  if (n === 0) return []
  const widths = funnelLayerWidths(values, maxW)
  const available = Math.max(0, opts.bottomY - opts.topY - (n - 1) * opts.gap)
  const layerH = available / n
  return values.map((_, i) => ({
    index: i,
    topW: widths[i]!,
    bottomW: i === n - 1 ? widths[i]! : widths[i + 1]!,
    topY: opts.topY + i * (layerH + opts.gap),
    bottomY: opts.topY + i * (layerH + opts.gap) + layerH,
  }))
}
