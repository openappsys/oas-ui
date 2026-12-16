import { isSsrRuntime } from './ssr-runtime.js'

/**
 * 底部浮层（bottom-sheet / share-sheet）声明上限 `max-height` 的统一解析器。
 *
 * 解决的解析盲区：
 * - `none` / 空串：表示无声明上限，返回 `null`（调用方只按可视带收紧，不能落回比例猜测值把面板夹小）；
 * - 纯 `%`（如 `50%`）：部分引擎对 `max-height` 百分比在 computed 中保留 `%`，优先借探针按真实
 *   fixed 包含块（视口或 transform 祖先）求值，无布局环境回退按布局视口高折算，不回退 80%/85% 撑大；
 * - 含 `%` 的 `calc()` / `min()` / `max()` / `clamp()` 等复杂表达式：computed 保留表达式字符串，
 *   优先借同 shadow 瞬时隐藏探针让浏览器原生 CSS 引擎精确求值，无需手写 CSS 表达式解析器。
 *
 * 调用约定：调用方须先清除上一轮收紧写入的内联 `maxHeight`（或写回属性基础值）再调用，
 * 避免把上一帧的收紧结果误当声明上限，导致键盘部分收起后无法回弹。
 *
 * SSR / 无布局安全：模块顶层不触碰 `window` / `document`；SSR 运行段或无 `getComputedStyle`
 * 时直接回退布局视口 × `fallbackRatio`；happy-dom 等无布局环境探针测得 0 时走确定性直解。
 */

/** 纯像素长度（真实浏览器 computed 已把 vh/dvh/rem 等折算为 px） */
const PX_RE = /^(\d*\.?\d+)px$/i

/** 纯百分比（包含块为视口，按布局视口高折算） */
const PCT_RE = /^(\d*\.?\d+)%$/

/** 视口高度单位（无布局环境对 dvh 等不折算时的直解回退） */
const VIEWPORT_HEIGHT_RE = /^(\d*\.?\d+)(dvh|svh|lvh|vh)$/i

/** 简单双项 calc：calc(<num>% ± <num>px) / calc(<num>px ± <num>px) / 双百分比加减 */
const CALC_TWO_TERM_RE = /^calc\(\s*(-?\d*\.?\d+)(%|px)\s*([+-])\s*(-?\d*\.?\d+)(%|px)\s*\)$/i

/** 瞬时探针标记属性（便于测试断言探针已回收、无残留） */
const PROBE_ATTR = 'data-oas-sheet-probe'

/** 探针期望高度（px）：配合 computed max-height 判定是否发生确定夹取（含 0px 与 ≥ 该值的超大上限） */
const PROBE_DESIRED_HEIGHT = 100000

/** CSS 全局关键字：不由探针求值（如 inherit 会继承父级 max-height，失去声明语义） */
const CSS_WIDE_KEYWORDS = new Set(['initial', 'inherit', 'unset', 'revert', 'revert-layer'])

/** 无布局/测试环境下的简单表达式直解；无法直解返回 null */
function parseSimpleExpression(raw: string, layout: number): number | null {
  const px = PX_RE.exec(raw)
  if (px) return Number.parseFloat(px[1]!)

  const pct = PCT_RE.exec(raw)
  if (pct) return (layout * Number.parseFloat(pct[1]!)) / 100

  const viewport = VIEWPORT_HEIGHT_RE.exec(raw)
  if (viewport) return (layout * Number.parseFloat(viewport[1]!)) / 100

  const calc = CALC_TWO_TERM_RE.exec(raw)
  if (calc) {
    const toPx = (num: string, unit: string): number =>
      unit.toLowerCase() === '%' ? (layout * Number.parseFloat(num)) / 100 : Number.parseFloat(num)
    const a = toPx(calc[1]!, calc[2]!)
    const b = toPx(calc[4]!, calc[5]!)
    return Math.max(0, calc[3] === '+' ? a + b : a - b)
  }

  return null
}

/**
 * 读取探针的布局高度（px）：以 computed `max-height` 精确判定是否发生确定夹取，不靠高度阈值猜测。
 * 1. computed `max-height` 为 `none`（如不定高包含块的 `%`）或空串（无布局环境未解析）：
 *    声明未产生可测夹取，返回 `null` 交上层走既有回退；
 * 2. computed `max-height` 已解析为纯 px（含 `0px` 与任意超大上限）：直接返回该精确解析值，
 *    不受探针基准高 `PROBE_DESIRED_HEIGHT` 截断，亦无需触发布局读取；
 * 3. `getComputedStyle(probe).height`：真实浏览器对 fixed 元素返回夹取后的 used height
 *    （布局 px 真值，不受祖先 `transform: scale()` / `zoom` 视觉缩放影响，且保留小数）：
 *    - 有限且 `0 <= height < PROBE_DESIRED_HEIGHT`：已被压低（**含夹到 `0px`**），直接采信；
 *    - 达到期望高度：`offsetHeight` / `rect` 证实布局满高（上限 ≥ 期望高度）时照实返回；
 *      无布局引擎的满高缺省值不采信；
 * 4. `probe.offsetHeight` → `probe.getBoundingClientRect().height`：computed `height` 不可读时的
 *    整数布局 px 与末位回退；`0` 仅在 computed `height` 缺失时采信，避免把无布局 0 当上限。
 */
function readProbeLayoutHeight(probe: HTMLElement): number | null {
  const probeCs = getComputedStyle(probe)
  const maxHeight = (probeCs.maxHeight ?? '').trim()
  if (maxHeight === 'none' || maxHeight === '') return null

  const resolvedMaxPx = PX_RE.exec(maxHeight)
  if (resolvedMaxPx) return Number.parseFloat(resolvedMaxPx[1]!)

  const computed = Number.parseFloat(probeCs.height)
  if (Number.isFinite(computed) && computed >= 0 && computed < PROBE_DESIRED_HEIGHT) return computed

  const offset = probe.offsetHeight
  const rect = probe.getBoundingClientRect().height
  if (Number.isFinite(computed) && computed >= PROBE_DESIRED_HEIGHT) {
    if (
      (Number.isFinite(offset) && offset >= PROBE_DESIRED_HEIGHT) ||
      (Number.isFinite(rect) && rect >= PROBE_DESIRED_HEIGHT)
    ) {
      return computed
    }
  }

  const computedMissing = !Number.isFinite(computed)
  if (Number.isFinite(offset) && offset >= 0) {
    if ((offset > 0 && offset < PROBE_DESIRED_HEIGHT) || (offset === 0 && computedMissing)) {
      return offset
    }
  }

  if (Number.isFinite(rect) && rect >= 0) {
    if ((rect > 0 && rect < PROBE_DESIRED_HEIGHT) || (rect === 0 && computedMissing)) return rect
  }
  return null
}

/**
 * 借浏览器原生 CSS 引擎求值 `%` / 复杂 `max-height` 表达式。
 *
 * 探针挂在 `sheet` 的**同父节点**（同一 shadow root、同一 fixed 包含块上下文），而非 `sheet` 内部：
 * 两个 sheet 面板在展开态都带 `transform: translateY(0)` 且为纵向 flex 容器——挂进内部会把
 * fixed 包含块改写成面板自身（`%` 相对面板高度而非视口求值）并触发 flex 收缩。
 * 与面板同父可保证 portal 开关、捕获祖先、全屏迁移等所有形态下包含块与继承上下文完全一致。
 */
function measureWithProbe(sheet: HTMLElement, raw: string, cs: CSSStyleDeclaration): number | null {
  if (CSS_WIDE_KEYWORDS.has(raw.toLowerCase())) return null
  const doc = sheet.ownerDocument
  const parent = sheet.parentNode
  if (!doc || !parent || !sheet.isConnected) return null

  const probe = doc.createElement('div')
  probe.setAttribute(PROBE_ATTR, '')
  probe.style.cssText =
    `position: fixed; visibility: hidden; pointer-events: none; height: ${PROBE_DESIRED_HEIGHT}px; ` +
    'margin: 0; padding: 0; border: 0; box-sizing: border-box;'
  probe.style.maxHeight = raw
  // 引擎拒绝该声明时不测量（否则期望高度的满高会被误当上限）
  if (!probe.style.maxHeight) return null

  // computed 值通常已完成 var() 替换；若个别环境仍保留 var()，把 sheet 的自定义属性复制到探针保真
  if (raw.includes('var(') && typeof cs.length === 'number' && typeof cs.getPropertyValue === 'function') {
    for (let i = 0; i < cs.length; i++) {
      const name = cs[i]
      if (name?.startsWith('--')) probe.style.setProperty(name, cs.getPropertyValue(name))
    }
  }

  try {
    parent.appendChild(probe)
    return readProbeLayoutHeight(probe)
  } catch {
    return null
  } finally {
    probe.remove()
  }
}

/**
 * 解析浮层声明的 max-height 上限（px）；null 表示无声明上限（仅按可视带收紧）。
 *
 * @param sheet 浮层面板元素（调用前须已清除上一轮收紧的内联 maxHeight）
 * @param cssVarName 组件上限自定义属性名（如 `--oas-bottom-sheet-max-height`）
 * @param fallbackRatio 未设自定义变量且无法直解时的布局视口回退比例（bottom-sheet 0.85 / share-sheet 0.8）
 */
export function resolveSheetMaxHeightPx(sheet: HTMLElement, cssVarName: string, fallbackRatio: number): number | null {
  const layout = typeof window !== 'undefined' && Number.isFinite(window.innerHeight) ? window.innerHeight : 0
  if (typeof window === 'undefined' || isSsrRuntime() || typeof getComputedStyle !== 'function') {
    return layout * fallbackRatio
  }

  const cs = getComputedStyle(sheet)
  const raw = (cs.maxHeight ?? '').trim()
  if (raw === '' || raw === 'none') return null

  // 快路径：纯 px 已是布局 px，无需挂探针
  const directPx = PX_RE.exec(raw)
  if (directPx) return Number.parseFloat(directPx[1]!)

  // 纯 % 与复杂表达式（含 % 的 calc / clamp / min / max 等）：优先浏览器原生精确求值。
  // 纯 % 也走探针——portal="off" 且祖先带 transform 时 fixed 包含块是该祖先而非视口。
  const measured = measureWithProbe(sheet, raw, cs)
  if (measured != null) return measured

  // 无布局/测试环境回退：纯 % / 简单双项 calc / 视口单位直解
  const fallback = parseSimpleExpression(raw, layout)
  if (fallback != null) return fallback

  // 仍无法解析：宿主显式设置了自定义上限则只按可视带收紧（绝不猜比例放大）；未设才用组件缺省比例
  const custom = typeof cs.getPropertyValue === 'function' ? (cs.getPropertyValue(cssVarName) ?? '').trim() : ''
  return custom !== '' ? null : layout * fallbackRatio
}
