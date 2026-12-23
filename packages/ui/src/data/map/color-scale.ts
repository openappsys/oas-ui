/**
 * map 色阶纯函数模块（内部模块，不进公开 API）。
 *
 * 契约：
 * - 零 DOM、零颜色解析：着色输出是 CSS `color-mix()` 表达式字符串，混合由浏览器按当前
 *   主题求值——默认端点 `var(--oas-color-bg)` → `var(--oas-color-primary)`（token 蓝系渐变，
 *   暗色 / 高对比自动跟随），零裸色值；`colors` property 覆盖端点同样原样进表达式（含
 *   CSS 变量），不做 JS 端解析（SSR / 客户端同一字符串，逐字节确定）；
 * - 占位比压缩到 25–96%（而非 0–100%）：**下限 25% 保证最低值区域在白色海图底上可辨**
 *   （12% 的 `color-mix(primary 12%, bg)` ≈ 近白微蓝，小面积 / 小尺度渲染的最低值区域配白描边
 *   视觉完全消失——真浏览器截图实锤），且与无数据灰底（--oas-color-bg-hover）可区分；
 *   上限 96% 保留一点底色柔化（纯主色块视觉过硬）；
 * - 连续色阶 = t 精确映射占位比；bins 分级 = 等宽分箱后取档位代表点 (i+0.5)/N 的占位比；
 * - `bins` 非法（非 2–12 整数）回退 0 = 连续。
 */

/** 分级段数合法区间 */
export const BIN_MIN = 2
export const BIN_MAX = 12

/** 占位比压缩区间（%） */
/**
 * 占位比压缩区间下限（%）。
 *
 * **25 是可辨性下限，不是可调品味值**：最低值区域（t=0）落在 `color-mix(primary 25%, bg)`，
 * 在白色海图底上有明确可辨的蓝色成分，且与无数据灰底（--oas-color-bg-hover）可区分——
 * 曾用 12% 时最低值档的小面积 / 小尺度区域 ≈ 近白微蓝，视觉完全消失（真浏览器截图实锤）。
 * 上限同理：96% 给最高值保留一点底色柔化（纯主色块视觉过硬）。
 * 全部着色路径（连续 / bins 档位 / 图例渐变）共用本常量，改一处全局统一。
 */
const PCT_FLOOR = 25
const PCT_CEIL = 96

/** 默认渐变端点（token 蓝系：底色 → 主色） */
export const DEFAULT_FROM = 'var(--oas-color-bg)'
export const DEFAULT_TO = 'var(--oas-color-primary)'

/**
 * 归一化 `bins` 属性：仅 2–12 整数收下；其余（越界 / 非整数 / 非有限 / 非数值）→ 0 = 连续色阶。
 */
export function normalizeBins(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return 0
  if (raw < BIN_MIN || raw > BIN_MAX) return 0
  return raw
}

/**
 * 归一化 `colors` property：非空字符串二元数组才收；其余 → null = 默认 token 渐变。
 * 端点色原样进 color-mix 表达式（不解析：hex / rgb / CSS 变量 / 具名色均可）。
 */
export function normalizeColors(raw: unknown): [string, string] | null {
  if (!Array.isArray(raw) || raw.length !== 2) return null
  const [from, to] = raw as unknown[]
  if (typeof from !== 'string' || typeof to !== 'string') return null
  if (from.trim() === '' || to.trim() === '') return null
  return [from, to]
}

/** 数值域：仅有限数值参与；空 / 全非法 → null */
export function valueExtent(values: Record<string, unknown> | null): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const v of Object.values(values ?? {})) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    if (v < min) min = v
    if (v > max) max = v
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

/** 值 → 0..1 归一；越界夹取、max <= min 恒 0、非有限恒 0 */
export function valueRatio(v: number, min: number, max: number): number {
  if (!Number.isFinite(v) || !(max > min)) return 0
  const t = (v - min) / (max - min)
  return Math.min(1, Math.max(0, t))
}

/** t（0..1）→ 占位比 %（25–96 压缩，下限动机见 PCT_FLOOR）；非有限按 0 */
function scalePct(t: number): number {
  const clamped = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0
  return PCT_FLOOR + Math.round(clamped * (PCT_CEIL - PCT_FLOOR))
}

/**
 * 端点插值原语：`color-mix(in srgb, ${to} ${round(t*100)}%, ${from})`——t=0 纯 from、
 * t=1 纯 to。pct 为 to 的占比。
 */
export function blendExpr(t: number, from: string, to: string): string {
  const clamped = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0
  return `color-mix(in srgb, ${to} ${Math.round(clamped * 100)}%, ${from})`
}

/** 区域填充表达式：t 精确映射（连续色阶）；colors 覆盖端点，缺省走 token 蓝系 */
export function regionFillExpr(t: number, colors: readonly [string, string] | null): string {
  const from = colors ? colors[0] : DEFAULT_FROM
  const to = colors ? colors[1] : DEFAULT_TO
  return blendExpr(scalePct(t) / 100, from, to)
}

/**
 * 分级档位索引：t 等宽分箱（floor(t×N)），t=1 钳到末档；bins<1 / 非有限 → 0。
 */
export function binIndex(t: number, bins: number): number {
  if (!Number.isFinite(t) || !Number.isInteger(bins) || bins < 1) return 0
  const i = Math.floor(Math.min(1, Math.max(0, t)) * bins)
  return Math.min(bins - 1, i)
}

/** 档位代表点（i+0.5)/N 的 t */
function binRepresentativeT(i: number, bins: number): number {
  return (i + 0.5) / bins
}

/** 分级档位填充表达式：档位代表色（同档同色）；colors 覆盖端点同 regionFillExpr */
export function binFillExpr(bin: number, bins: number, colors: readonly [string, string] | null): string {
  const index = binIndex(bin, bins)
  return regionFillExpr(binRepresentativeT(index, bins), colors)
}

/**
 * 图例渐变条背景（连续模式）：5 个均匀 stop（0/25/50/75/100%）的 linear-gradient，
 * stop 色与区域填充同一表达式族（colors 覆盖同步生效）。
 */
export function legendGradientExpr(colors: readonly [string, string] | null): string {
  const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => `${regionFillExpr(t, colors)} ${t * 100}%`)
  return `linear-gradient(90deg, ${stops.join(', ')})`
}

/** 分级档位区间（等宽）：bin 越界夹取；bins<1 退化全域 */
export function binRange(bin: number, bins: number, min: number, max: number): { lo: number; hi: number } {
  if (!Number.isInteger(bins) || bins < 1) return { lo: min, hi: max }
  const index = Math.min(bins - 1, Math.max(0, bin))
  const span = (max - min) / bins
  return { lo: min + index * span, hi: min + (index + 1) * span }
}
