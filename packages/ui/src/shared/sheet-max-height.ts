import { isSsrRuntime } from './ssr-runtime.js'

/**
 * 底部浮层（bottom-sheet / share-sheet）声明上限 `max-height` 的统一解析器。
 *
 * 解决的解析盲区：
 * - `none` / 空串：表示无声明上限，返回 `null`（调用方只按可视带收紧，不能落回比例猜测值把面板夹小）；
 * - 纯 `%`（如 `50%`）：部分引擎对 `max-height` 百分比在 computed 中保留 `%`，fixed 包含块为视口时
 *   按布局视口高折算，不能回退 80%/85% 把较小自定义上限撑大；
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
 * 借浏览器原生 CSS 引擎求值复杂 `max-height` 表达式。
 *
 * 探针挂在 `sheet` 的**同父节点**（同一 shadow root、同一 fixed 包含块上下文），而非 `sheet` 内部：
 * 两个 sheet 面板在展开态都带 `transform: translateY(0)` 且为纵向 flex 容器——挂进内部会把
 * fixed 包含块改写成面板自身（`%` 相对面板高度而非视口求值）并触发 flex 收缩。
 * 与面板同父可保证 portal 开关、捕获祖先、全屏迁移等所有形态下包含块与继承上下文完全一致。
 */
function measureWithProbe(sheet: HTMLElement, raw: string, cs: CSSStyleDeclaration): number | null {
  const doc = sheet.ownerDocument
  const parent = sheet.parentNode
  if (!doc || !parent || !sheet.isConnected) return null

  const probe = doc.createElement('div')
  probe.setAttribute(PROBE_ATTR, '')
  probe.style.cssText =
    'position: fixed; visibility: hidden; pointer-events: none; height: 100000px; ' +
    'margin: 0; padding: 0; border: 0; box-sizing: border-box;'
  probe.style.maxHeight = raw
  // 引擎拒绝该声明时不测量（否则 100000px 的期望高度会被误当上限）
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
    const height = probe.getBoundingClientRect().height
    return Number.isFinite(height) && height > 0 ? height : null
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

  // 快路径：纯 px / 纯 % 无需挂探针
  const direct = PX_RE.exec(raw) ?? PCT_RE.exec(raw)
  if (direct) return parseSimpleExpression(raw, layout)

  // 复杂表达式（含 % 的 calc / clamp / min / max 等）：优先浏览器原生精确求值
  const measured = measureWithProbe(sheet, raw, cs)
  if (measured != null) return measured

  // 无布局/测试环境回退：简单双项 calc / 视口单位直解
  const fallback = parseSimpleExpression(raw, layout)
  if (fallback != null) return fallback

  // 仍无法解析：宿主显式设置了自定义上限则只按可视带收紧（绝不猜比例放大）；未设才用组件缺省比例
  const custom = typeof cs.getPropertyValue === 'function' ? (cs.getPropertyValue(cssVarName) ?? '').trim() : ''
  return custom !== '' ? null : layout * fallbackRatio
}
