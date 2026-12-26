import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASFormElement } from '@oas-ui/core/form-element'
import { beginScrub, scrubValueAt, SCRUB_PX_PER_STEP } from '../../shared/scrub.js'
import { resolveElementLocale } from '../../shared/element-locale.js'
import { devWarn } from '../../shared/dev-warn.js'

/**
 * OASInputNumber 数字输入框。
 *
 * 核心契约：
 * - 内层为 input[type=text] + inputmode=decimal（格式化显示的前提），手动补 spinbutton aria
 * - 值模型：`value` attribute 为数字串；空串/缺省 = 空值（null 语义，未填 ≠ 0）
 * - 提交制：键入过程不派发、不写回；失焦 / Enter / 步进 / 滚轮 / 清空 时提交
 *   （setAttribute('value', …) 写回宿主 + 派发 oas-change，detail.value 为 number | null）
 * - form-associated：FormData 收集（键入期间走实时解析值，空值/非法 → 空串）、
 *   form.reset()、fieldset disabled 联动、required 校验链（valueMissing）
 * - 键入越界不打断输入（临时 data-out-of-range 红显），失焦矫正（钳制 + 吸附）
 * - 格式化双层：声明式 format/grouping/precision（Intl 语义）+ formatter/parser 函数 property
 */

/** 长按连击：按住 800ms 后每 100ms 步进一次（内置常量，不开放属性） */
const HOLD_DELAY_MS = 800
const REPEAT_INTERVAL_MS = 100

const VALID_VARIANTS = ['outlined', 'filled', 'borderless'] as const
const VALID_ALIGNS = ['left', 'center', 'right'] as const

const warnedValues = new Set<string>()

/** 非法值告警：dev 下 console.warn 一次（同值去重），值本身走调用处的回落 */
function warnOnce(kind: string, raw: string, fallback: string, valid: readonly string[]): void {
  const key = `${kind}:${raw}`
  if (warnedValues.has(key)) return
  warnedValues.add(key)
  devWarn(`[oas-input-number] 非法 ${kind} "${raw}"，已回落 ${fallback}；合法值：${valid.join('/')}`)
}

/** 枚举归一化：合法值原样返回，空/非法值回落默认并告警（空值静默回落） */
function normalizeChoice(kind: string, raw: string, fallback: string, valid: readonly string[]): string {
  if (raw === '') return fallback
  if ((valid as readonly string[]).includes(raw)) return raw
  warnOnce(kind, raw, fallback, valid)
  return fallback
}

/** 步进/吸附修约小数位上限：双精度约 15-17 位有效十进制精度，15 位足以吞掉步进合成残渣 */
const MAX_STEP_DECIMALS = 15

/**
 * 数字的十进制小数位（含科学计数法：String 对 <1e-6 / ≥1e21 走指数形式，如 1e-7 → 7）。
 * 上限钳制 MAX_STEP_DECIMALS，保证 toFixed 参数恒在安全域（toFixed 只接受 0–100）；
 * 非有限数 → 0。
 */
function decimalsOf(n: number): number {
  if (!Number.isFinite(n)) return 0
  const s = String(Math.abs(n))
  const expIdx = s.indexOf('e')
  if (expIdx >= 0) {
    // 指数形式：小数位 = 尾数小数位 − 指数（1.5e-7 → 1 − (−7) = 8；1e+21 → max(0, 0−21) = 0）
    const mantissa = s.slice(0, expIdx)
    const dot = mantissa.indexOf('.')
    const mantDecimals = dot < 0 ? 0 : mantissa.length - dot - 1
    return Math.min(Math.max(0, mantDecimals - Number(s.slice(expIdx + 1))), MAX_STEP_DECIMALS)
  }
  const dot = s.indexOf('.')
  if (dot < 0) return 0
  return Math.min(s.length - dot - 1, MAX_STEP_DECIMALS)
}

/** 按十进制小数位修约（吞二进制浮点残渣，如 0.1+0.2 → 0.3）；位数钳制 0–15 防 toFixed 越界 */
function roundToDecimals(n: number, digits: number): number {
  if (!Number.isFinite(n)) return n
  const d = Math.max(0, Math.min(MAX_STEP_DECIMALS, Math.floor(digits)))
  return Number(n.toFixed(d))
}

/**
 * 小数分隔符按规范化 locale 键控缓存（进程级只读、多实例/多 locale 互不污染）。
 * 曾为单值缓存（`string | null` 进程缓存一次终身复用）：多 locale SSR 请求互相污染、
 * `setLocale` 切换后小数分隔符滞留、与 `Intl.NumberFormat(undefined)` 的宿主 locale 混用。
 * 容量上限（FIFO 淘汰，对齐 chart ticks 的 FORMATTER_CACHE_MAX = 64）：宿主持续注入
 * 不同动态 locale 时 Map 不无限增长。
 */
const LOCALE_CACHE_MAX = 64
const decimalSeparatorCache = new Map<string, string>()

/** 淘汰最旧缓存项（Map 保序，keys().next() 即最旧）——正常宿主 locale 集合有限不会触顶 */
function evictOldest<T>(cache: Map<string, T>): void {
  if (cache.size >= LOCALE_CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
}

function decimalSeparatorForLocale(locale: string): string {
  const hit = decimalSeparatorCache.get(locale)
  if (hit !== undefined) return hit
  let sep = '.'
  try {
    sep = new Intl.NumberFormat(locale).formatToParts(1.1).find((p) => p.type === 'decimal')?.value ?? '.'
  } catch {
    sep = '.'
  }
  evictOldest(decimalSeparatorCache)
  decimalSeparatorCache.set(locale, sep)
  return sep
}

/**
 * locale 数字系统信息（解析归一用，按 locale 键控缓存，同上限 FIFO）：
 * - `digitMap`：该 locale 数字字符 → ASCII 数字（由 `Intl.NumberFormat(locale, { useGrouping: false })`
 *   格式化 0..9 动态建立的反向映射——零硬编码 Unicode 码表，天然覆盖任意 ICU 数字系统
 *   （arab / arabext / beng / latn…）；纯 ASCII 数字系统映射为空表（快路径直通）。
 * - `decimal`：该 locale 的小数分隔符（与 `decimalSeparatorForLocale` 同源，一次探针两用）。
 * - `asciiCommaAsDecimal`：decimal 非 ASCII 时，ASCII 逗号是否可作小数分隔符的输入容错
 *   （fa/ar-EG 官方分组符为 U+066C ٬——ASCII 逗号不承担任何官方职责，而物理键盘敲不出 ٫，
 *   容错归一符合用户直觉；bn 等官方即用 ASCII 逗号作分组的 locale 不启用，避免破坏千分位语义）。
 */
interface LocaleDigitInfo {
  digitMap: Map<string, string>
  decimal: string
  asciiCommaAsDecimal: boolean
}
const digitInfoCache = new Map<string, LocaleDigitInfo>()

function digitInfoForLocale(locale: string): LocaleDigitInfo {
  const hit = digitInfoCache.get(locale)
  if (hit) return hit
  const digitMap = new Map<string, string>()
  let decimal = '.'
  try {
    const fmt = new Intl.NumberFormat(locale, { useGrouping: false })
    for (let n = 0; n <= 9; n++) {
      const ch = fmt.format(n)
      if (ch !== String(n)) digitMap.set(ch, String(n))
    }
    decimal = fmt.formatToParts(1.1).find((p) => p.type === 'decimal')?.value ?? '.'
  } catch {
    /* Intl 不可用：空映射 + '.' 兜底（解析退化为 ASCII 直通） */
  }
  const info: LocaleDigitInfo = {
    digitMap,
    decimal,
    asciiCommaAsDecimal: decimal !== '.' && !/^[\u0000-\u007f]$/.test(decimal),
  }
  evictOldest(digitInfoCache)
  digitInfoCache.set(locale, info)
  return info
}

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
  /* 尺寸档位（sm/md/lg）内部变量：控件高度 + 字号联动，仅引用 token */
  --oas-input-number-height: var(--oas-control-height-md);
  --oas-input-number-font: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
:host([size='sm']),
:host([size='small']) {
  --oas-input-number-height: var(--oas-control-height-sm);
  --oas-input-number-font: var(--oas-font-size-sm);
}
:host([size='lg']),
:host([size='large']) {
  --oas-input-number-height: var(--oas-control-height-lg);
  --oas-input-number-font: var(--oas-font-size-lg);
}
.wrapper {
  position: relative;
  display: inline-flex;
  align-items: stretch;
  width: 100%;
}
/* inner 只承载 input（block 流，宽度 == input 边框盒）：suffix/clear/controls 全部
   absolute 锚定 inner 右缘（即 input 右缘）右侧叠加，占位由 input 的
   padding-inline-end 按「叠加元素集合」让位——与 oas-input 内嵌前后缀同构。
   曾现 bug：inner 为 inline-flex 且 suffix/clear 在流内，input width:100% 被挤压后
   inner 比 input 宽（suffix/clear 顶出 input 右缘），absolute controls 锚 inner 右缘
   随之外溢 16px；suffix/clear 本身也渲染在 input 边框外 */
.inner {
  position: relative;
  flex: 1;
  min-width: 0;
  display: block;
}
input {
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: var(--oas-input-number-height);
  padding-inline-start: var(--oas-space-3);
  /* 右侧叠加区让位：步进钮区（right 形态：4 右偏移 + 20 宽 + 4 间隙 = 28，历史变量可覆盖） */
  padding-inline-end: var(--oas-input-number-controls-pad, 54px);
  border: 1px solid var(--oas-color-border);
  /* compact/button-group 圆角合并协议：--oas-button-group-radius 优先，独立使用回落自身圆角 */
  border-radius: var(--oas-button-group-radius, var(--oas-radius-md));
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-input-number-font);
  font-family: inherit;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
  /* 触屏放行纵向滚动：水平位移让给数字 scrub（pointer 接管），竖直滑动不困在输入框 */
  touch-action: pan-y;
}
input:hover {
  border-color: var(--oas-color-primary);
}
input:focus {
  outline: none;
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
input:disabled {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
input:disabled:hover {
  border-color: var(--oas-color-border);
}
input[readonly] {
  cursor: default;
}
/* scrub 拖动中：ew-resize 指示横向微调 + 抑制文本选择（拖动只改值） */
input[data-scrubbing] {
  cursor: ew-resize;
  user-select: none;
}

/* ---- variant 形态：filled 填充 / borderless 无框（默认 outlined 走基础样式；对齐 oas-input 变体语义） ---- */
:host([data-variant='filled']) input {
  border-color: transparent;
  background: var(--oas-color-bg-hover);
}
:host([data-variant='filled']) input:hover {
  border-color: var(--oas-color-border);
}
:host([data-variant='filled']) input:focus {
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
:host([data-variant='filled']) input:disabled {
  background: var(--oas-color-bg-disabled);
}
:host([data-variant='borderless']) input {
  border-color: transparent;
  background: transparent;
}
:host([data-variant='borderless']) input:hover {
  border-color: transparent;
}
:host([data-variant='borderless']) input:focus {
  border-color: transparent;
  box-shadow: none;
}
:host([data-variant='borderless']) input:disabled {
  background: transparent;
}
/* both 形态的 −/+ 按钮同档跟随形态（filled 填充底 / borderless 去框），选择器特异性高于基础 both 规则 */
:host([data-variant='filled'][controls-position='both']) .controls button {
  border-color: transparent;
  background: var(--oas-color-bg-hover);
}
:host([data-variant='filled'][controls-position='both']) .controls button:hover {
  border-color: var(--oas-color-border);
}
:host([data-variant='borderless'][controls-position='both']) .controls button {
  border-color: transparent;
  background: transparent;
}
:host([data-variant='borderless'][controls-position='both']) .controls button:hover {
  border-color: transparent;
}

/* ---- 校验态（status 属性）与表单校验钩子（aria-invalid） ---- */
:host([aria-invalid='true']) input,
:host([status='error']) input {
  border-color: var(--oas-color-danger);
}
:host([status='warning']) input {
  border-color: var(--oas-color-warning);
}
:host([status='success']) input {
  border-color: var(--oas-color-success);
}
:host([status='error']) input:focus,
:host([aria-invalid='true']) input:focus {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([status='warning']) input:focus {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([status='success']) input:focus {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
/* 键入越界临时红显（失焦矫正后由组件移除；排在 status 之后，越界优先） */
:host([data-out-of-range]) input,
:host([data-out-of-range]) input:focus {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}

/* ---- 内嵌前后缀（prefix / suffix 文案 + 同名插槽） ---- */
.affix {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1;
  display: inline-flex;
  align-items: center;
  flex: none;
  max-width: 50%;
  overflow: hidden;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-input-number-font);
  white-space: nowrap;
  user-select: none;
  pointer-events: none;
}
/* prefix 内嵌叠加（left 锚 input 左缘内）：与 suffix 同构；input 左侧按让位协议预留 */
[part='prefix'] {
  inset-inline-start: var(--oas-space-3);
}
:host([prefix-text]) input,
:host([data-slot-prefix]) input {
  padding-inline-start: var(--oas-space-8, 40px);
}
:host([disabled]) .affix,
:host([data-disabled]) .affix {
  color: var(--oas-color-text-disabled);
}
.affix[hidden] {
  display: none;
}
/* 后缀叠加锚点（right 形态）：清除钮恒占位（clearable 即预留，值清空不跳动），
   后缀贴清除钮左侧；无清除钮时后缀贴步进钮左侧 */
[part='suffix'] {
  inset-inline-end: calc(4px + var(--oas-input-number-controls-w, 50px) + var(--oas-space-1) + 16px + var(--oas-space-1));
}
:host(:not([clearable])) [part='suffix'] {
  inset-inline-end: calc(4px + var(--oas-input-number-controls-w, 50px) + var(--oas-space-1));
}
/* input 右侧按叠加元素集合让位（与 oas-input 的 [clearable]/[suffix-text] 让位协议同构） */
:host([clearable]) input {
  padding-inline-end: calc(var(--oas-input-number-controls-pad, 54px) + 16px + var(--oas-space-1));
}
:host([suffix-text]) input,
:host([data-slot-suffix]) input {
  padding-inline-end: calc(var(--oas-input-number-controls-pad, 54px) + 24px + var(--oas-space-1));
}
:host([clearable][suffix-text]) input,
:host([clearable][data-slot-suffix]) input {
  padding-inline-end: calc(
    var(--oas-input-number-controls-pad, 54px) + 16px + var(--oas-space-1) + 24px + var(--oas-space-1)
  );
}

/* ---- 清除按钮（clearable，空值语义入口）：右侧叠加区，锚 input 右缘、步进钮左侧 ---- */
.clear-btn {
  appearance: none;
  border: none;
  background: transparent;
  flex: none;
  padding: 2px;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  display: inline-flex;
  border-radius: 50%;
  z-index: 1;
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  inset-inline-end: calc(4px + var(--oas-input-number-controls-w, 50px) + var(--oas-space-1));
}
/* WCAG 2.5.8 目标尺寸（Minimum）：清除钮 16×16 → 命中区全指针 ≥24×24（::before 透明热区）。
   右缘与步进钮盒相切（步进钮绘制在后、命中优先），点击归属不歧义 */
.clear-btn::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
.clear-btn:hover {
  color: var(--oas-color-text-primary);
}
.clear-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.clear-btn[hidden] {
  display: none;
}

/* ---- 步进按钮（默认 right 形态：右侧横排 [-] [+]，WCAG 2.5.8 达标：每钮 24×24） ---- */
.controls {
  position: absolute;
  inset-inline-end: 4px;
  inset-block: 4px;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: 2px;
  z-index: 1;
}
.controls button {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0;
  flex: none;
  width: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--oas-color-text-secondary);
  border-radius: 2px;
  user-select: none;
}
.controls button:hover {
  color: var(--oas-color-text-primary);
  background: var(--oas-color-bg-hover);
}
.controls button:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.controls button[disabled] {
  cursor: not-allowed;
  opacity: 0.5;
}
.controls svg {
  width: 8px;
  height: 8px;
}
/* ---- right-stacked 形态：右侧上下箭头（2.1 及更早视觉）——显式兼容选项，不满足
   WCAG 2.5.8（堆叠两钮纵向共享控件高、每钮物理上限 16px），文档声明白名单 ---- */
:host([controls-position='right-stacked']) .controls {
  --oas-input-number-controls-w: 20px;
  flex-direction: column-reverse;
  gap: 0;
}
:host([controls-position='right-stacked']) .controls button {
  flex: 1;
  width: 20px;
}
:host([controls-position='right-stacked']) input {
  padding-inline-end: 28px;
}
/* both 形态下图标放大一号（+/- 语义比箭头更需要可读性） */
.controls .icon-sign {
  display: none;
}

/* ---- both 形态：两侧 - / + 按钮（flex 流式布局，display:contents 解包 controls 容器） ---- */
:host([controls-position='both']) .inner {
  order: 0;
}
:host([controls-position='both']) .controls {
  position: static;
  inset: auto;
  display: contents;
}
:host([controls-position='both']) .controls button {
  position: relative;
  flex: none;
  width: 32px;
  height: var(--oas-input-number-height);
  border: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  border-radius: 0;
}
:host([controls-position='both']) [part='down'] {
  border-radius: var(--oas-button-group-radius, var(--oas-radius-md)) 0 0
    var(--oas-button-group-radius, var(--oas-radius-md));
}
:host([controls-position='both']) [part='down']:hover {
  border-color: var(--oas-color-primary);
}
/* both 形态 [-] 钮贴在 input 左缘外（32px），内嵌 prefix 右移一个钮位 + 让位同步 */
:host([controls-position='both']) [part='prefix'] {
  inset-inline-start: calc(32px + var(--oas-space-2));
}
:host([controls-position='both'][prefix-text]) input,
:host([controls-position='both'][data-slot-prefix]) input {
  padding-inline-start: calc(32px + var(--oas-space-2) + var(--oas-space-8, 40px));
}
:host([controls-position='both']) [part='up'] {
  border-radius: 0 var(--oas-button-group-radius, var(--oas-radius-md))
    var(--oas-button-group-radius, var(--oas-radius-md)) 0;
}
:host([controls-position='both']) [part='up']:hover {
  border-color: var(--oas-color-primary);
}
:host([controls-position='both']) input {
  padding-inline-end: var(--oas-space-3);
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}
/* both 形态 [+] 钮贴在 input 右缘外（32px），右侧叠加锚点与让位同步右移一个钮位 */
:host([controls-position='both']:not([controls='false'])) .clear-btn {
  inset-inline-end: calc(32px + var(--oas-space-1));
}
:host([controls-position='both']) [part='suffix'] {
  inset-inline-end: calc(32px + var(--oas-space-1) + 16px + var(--oas-space-1));
}
:host([controls-position='both']:not([clearable])) [part='suffix'] {
  inset-inline-end: calc(32px + var(--oas-space-1));
}
:host([controls-position='both'][clearable]) input {
  padding-inline-end: calc(var(--oas-space-3) + 16px + var(--oas-space-1));
}
:host([controls-position='both'][clearable][suffix-text]) input,
:host([controls-position='both'][clearable][data-slot-suffix]) input {
  padding-inline-end: calc(var(--oas-space-3) + 16px + var(--oas-space-1) + 24px + var(--oas-space-1));
}
:host([controls-position='both']) .controls .icon-chevron {
  display: none;
}
:host([controls-position='both']) .controls .icon-sign {
  display: block;
  width: 10px;
  height: 10px;
}

/* ---- controls="false" 显隐：置于 both 形态规则之后（同特异性时后定义者胜，隐藏恒生效） ---- */
:host([controls='false']) .controls {
  display: none;
}
:host([controls='false']) input,
:host([controls='false'][controls-position='both']) input {
  padding-inline-end: var(--oas-space-3);
  border-start-end-radius: var(--oas-button-group-radius, var(--oas-radius-md));
  border-end-end-radius: var(--oas-button-group-radius, var(--oas-radius-md));
}
/* controls=false 时无步进钮区，叠加锚点与让位回落常规内边距基准 */
:host([controls='false']) .clear-btn {
  inset-inline-end: var(--oas-space-3);
}
:host([controls='false']:not([clearable])) [part='suffix'] {
  inset-inline-end: var(--oas-space-3);
}
:host([controls='false'][clearable]) [part='suffix'] {
  inset-inline-end: calc(var(--oas-space-3) + 16px + var(--oas-space-1));
}
:host([controls='false'][clearable]) input,
:host([controls='false'][controls-position='both'][clearable]) input {
  padding-inline-end: calc(var(--oas-space-3) + 16px + var(--oas-space-1));
}
:host([controls='false'][clearable][suffix-text]) input,
:host([controls='false'][controls-position='both'][clearable][suffix-text]) input,
:host([controls='false'][clearable][data-slot-suffix]) input,
:host([controls='false'][controls-position='both'][clearable][data-slot-suffix]) input {
  padding-inline-end: calc(var(--oas-space-3) + 16px + var(--oas-space-1) + 24px + var(--oas-space-1));
}
:host([controls='false']:not([clearable])[suffix-text]) input,
:host([controls='false']:not([clearable])[data-slot-suffix]) input,
:host([controls='false'][controls-position='both']:not([clearable])[suffix-text]) input,
:host([controls='false'][controls-position='both']:not([clearable])[data-slot-suffix]) input {
  padding-inline-end: calc(var(--oas-space-3) + 24px + var(--oas-space-1));
}

/* ---- align 数字对齐：left/center/right 映射逻辑 text-align（RTL 下自动镜像，RTL 安全） ---- */
:host([data-align='left']) input {
  text-align: start;
}
:host([data-align='center']) input {
  text-align: center;
}
:host([data-align='right']) input {
  text-align: end;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  input:focus,
  .clear-btn:focus-visible,
  .controls button:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

export class OASInputNumber extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'value',
      'min',
      'max',
      'step',
      'disabled',
      'precision',
      'label',
      'controls',
      'controls-position',
      'prefix-text',
      'suffix-text',
      'format',
      'grouping',
      'size',
      'readonly',
      'status',
      'placeholder',
      'wheel',
      'step-strictly',
      'clearable',
      'variant',
      'align',
      'decimal-separator',
      // 生效 locale（格式化与缺省小数分隔符）：自身 `locale` > config-provider > 全局
      // （resolveElementLocale 链，非法标签安全回落）。运行时切换即时重刷失焦回显
      'locale',
      'autofocus',
      // 数值 scrub 开关（默认开，"false" 关）：数字区按住横移像素计步改值
      'scrub',
      // required 仅驱动原生校验链（valueMissing），不透传内层 input（内层非 number 类型）
      'required',
    ]
  }

  /**
   * @apiProperty 当前值（公开读通道）：等价既有 getFormValue() 语义——内部 input 在场读实时解析值
   * （显示文本解析为数字串；空值/非法键入为空串），否则读 `value` 属性快照。
   */
  get value(): string {
    return this.getFormValue() ?? ''
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性并走 writeDisplay() 强制回显
   * （无视聚焦保护、复位键入脏标记，是本组件既有的「属性 → 内部控件」强制应用路径）。
   * 同值 `setAttribute` 不触发 attributeChangedCallback，writeDisplay 保证赋值在任何情况下
   * 都生效。不派发任何事件。
   */
  set value(v: string) {
    const next = v == null ? '' : String(v)
    this.setAttribute('value', next)
    this.writeDisplay()
  }

  /** 函数式格式化通道：优先于声明式 format/grouping/precision（attribute 传不了函数的等价能力） */
  get formatter(): ((value: number) => string) | null {
    return this._formatter
  }
  set formatter(fn: ((value: number) => string) | null) {
    this._formatter = typeof fn === 'function' ? fn : null
    this.writeDisplay()
  }

  /** 函数式解析通道：把显示文本还原为数值（与 formatter 成对；返回非有限数按非法处理） */
  get parser(): ((text: string) => number) | null {
    return this._parser
  }
  set parser(fn: ((text: string) => number) | null) {
    this._parser = typeof fn === 'function' ? fn : null
  }

  private _formatter: ((value: number) => string) | null = null
  private _parser: ((text: string) => number) | null = null

  private input: HTMLInputElement | null = null
  private upBtn: HTMLButtonElement | null = null
  private downBtn: HTMLButtonElement | null = null
  private clearBtn: HTMLButtonElement | null = null

  /**
   * 键入脏标记：input 事件置位，提交后复位；Esc / 非法还原（writeDisplay）时复位。
   * 派发条件 = 脏标记 || 值实际变化——既覆盖「清空后再失焦重报 null」，又保证
   * change+blur 双序列与 Esc 取消路径不重复/不误发。
   */
  private dirty = false

  /**
   * 键入时生效 locale 快照（首次置脏时记录，提交/还原后复位）：聚焦中切 locale 后，
   * 失焦提交必须按「键入时 locale」解析显示文本（如 de 的 `2,5` 是 2.5），按切换后的
   * locale 解析会把旧形态文本误读成错值（`2,5` → 25）；未键入时快照为空串，失焦直接
   * 按新 locale 重排已提交值，不解析旧形态文本（不静默改值/不误派事件）。
   */
  private typingLocale = ''

  /** 长按连击计时器（启动即占用，松手/离焦/断连统一清理） */
  private holdTimer: number | null = null
  private repeatTimer: number | null = null

  /** 数字 scrub 状态（null = 未在 scrub；单指针独占） */
  private scrubState: {
    id: number
    anchor: ReturnType<typeof beginScrub>
    active: boolean
    /** 按下时的已提交值（值未变化时松手不派发 change） */
    startValue: number | null
  } | null = null

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <span class="wrapper" part="wrapper">
        <span class="affix" part="prefix" hidden><slot name="prefix"><span data-fallback></span></slot></span>
        <span class="inner" part="inner">
          <input part="input" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" role="spinbutton" />
          <span class="affix" part="suffix" hidden><slot name="suffix"><span data-fallback></span></slot></span>
          <button class="clear-btn" part="clear" type="button" hidden aria-label="">
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </span>
        <span class="controls" part="controls">
          <button part="down" type="button">
            <svg class="icon-chevron" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 2.5 L4 5.5 L7 2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <svg class="icon-sign" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 4 H7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
          <button part="up" type="button">
            <svg class="icon-chevron" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 5.5 L4 2.5 L7 5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <svg class="icon-sign" viewBox="0 0 8 8" aria-hidden="true"><path d="M1 4 H7 M4 1 V7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
        </span>
      </span>
    `
  }

  /** 缓存节点引用 + 绑定输入/步进/清除/滚轮事件（render 与水合路径共用） */
  private bind(): void {
    this.input = this.shadow.querySelector('input')
    this.upBtn = this.shadow.querySelector('button[part="up"]')
    this.downBtn = this.shadow.querySelector('button[part="down"]')
    this.clearBtn = this.shadow.querySelector('button[part="clear"]')

    // 键入过程：容忍中间态，不提交；仅同步 aria / 越界红显 / 按钮态 / 清除按钮显隐。
    // oas-input 对齐 oas-input 既有契约：detail { value } 携带当前显示文本（未提交语义，string）
    this.input?.addEventListener('input', () => {
      this.emit('input', { value: this.input?.value ?? '' })
      this.onTyping()
    })
    // 提交制：失焦（change 先于 blur 触发，二者共用幂等提交）与 Enter
    this.input?.addEventListener('change', () => this.commitFromInput())
    this.input?.addEventListener('blur', () => {
      this.commitFromInput()
      // oas-blur 在提交后派发：detail { value } 为提交后的组件值（number | null，对齐 oas-change）
      this.emit('blur', { value: this.committedValue() })
    })
    // oas-focus：detail { value } 为当前已提交值（number | null）
    this.input?.addEventListener('focus', () => {
      this.emit('focus', { value: this.committedValue() })
    })
    this.input?.addEventListener('keydown', (e) => this.onKeydown(e))
    // 数字 scrub（像素锚定计步）：按下记录锚点，横移 ≥ 一个计步单位激活
    this.input?.addEventListener('pointerdown', (e) => this.beginPointerScrub(e as PointerEvent))
    // 滚轮步进（wheel 属性显式开启 + 聚焦时；preventDefault 需非 passive）
    this.input?.addEventListener('wheel', (e) => this.onWheel(e), {
      passive: false,
    })

    // 步进按钮：click 覆盖键盘激活与快速点击；pointerdown 启动长按连击
    this.upBtn?.addEventListener('click', () => this.stepBy(1))
    this.downBtn?.addEventListener('click', () => this.stepBy(-1))
    this.upBtn?.addEventListener('pointerdown', () => this.startHold(1))
    this.downBtn?.addEventListener('pointerdown', () => this.startHold(-1))
    const stop = (): void => this.stopHold()
    this.upBtn?.addEventListener('pointerup', stop)
    this.upBtn?.addEventListener('pointerleave', stop)
    this.upBtn?.addEventListener('pointercancel', stop)
    this.downBtn?.addEventListener('pointerup', stop)
    this.downBtn?.addEventListener('pointerleave', stop)
    this.downBtn?.addEventListener('pointercancel', stop)

    // 清除按钮：一键回到空值态（未填 ≠ 0）
    this.clearBtn?.addEventListener('click', () => {
      if (!this.input || this.injectDisabled() || this.hasAttr('readonly')) return
      this.emit('clear', {})
      this.commit(null)
      this.input.focus()
    })

    // 内嵌前后缀 slot：light DOM 分发内容增减时同步显隐
    const slotPrefix = this.shadow.querySelector<HTMLSlotElement>('slot[name="prefix"]')
    const slotSuffix = this.shadow.querySelector<HTMLSlotElement>('slot[name="suffix"]')
    slotPrefix?.addEventListener('slotchange', () => this.syncAffixes())
    slotSuffix?.addEventListener('slotchange', () => this.syncAffixes())

    // autofocus：转发到内部 input（原生 autofocus 不穿透 shadow，挂载后手动聚焦一次，对齐 oas-input/button pattern）
    if (this.hasAttr('autofocus')) {
      queueMicrotask(() => this.input?.focus())
    }
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（主输入与步进按钮存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('input')) return false
    if (!this.shadow.querySelector('button[part="up"]')) return false
    if (!this.shadow.querySelector('button[part="down"]')) return false
    this.bind()
    return true
  }

  /** 断连时清理长按连击计时器与 scrub 监听（孤儿计时器/监听会在组件移除后继续步进） */
  override disconnectedCallback(): void {
    this.stopHold()
    this.finishScrubListeners()
    this.scrubState = null
    super.disconnectedCallback()
  }

  /** 宿主（React 19 / Vue 绑定）按 `key in el` 对 `prefix`/`suffix` 走 property 写入；`Element.prefix` 是只读 getter，
   *  不遮蔽会崩掉宿主（React 下整棵树白屏）；`suffix` 无 DOM 对应，仅为对称与 property 通道一并遮蔽。用 defineProperty
   *  在原型上遮蔽并反射到规范属性 `prefix-text`/`suffix-text`，使 `prefix`/`suffix` 在 attribute 与 property 两条通道都可用。
   *  （不用 TS 访问器 override：遮蔽 getter-only 基类成员会触发 TS4113/4114 死锁。） */
  static {
    for (const [name, attr] of [
      ['prefix', 'prefix-text'],
      ['suffix', 'suffix-text'],
    ] as const) {
      Object.defineProperty(this.prototype, name, {
        configurable: true,
        get(this: OASInputNumber): string {
          return this.getAttribute(attr) ?? ''
        },
        set(this: OASInputNumber, value: string | null): void {
          if (value == null) this.removeAttribute(attr)
          else this.setAttribute(attr, value)
        },
      })
    }
  }

  protected override update(): void {
    const i = this.input
    if (!i) return
    this.normalizeLegacyAlias('prefix-text', 'prefix')
    this.normalizeLegacyAlias('suffix-text', 'suffix')
    const disabled = this.injectDisabled()
    const readonly = this.hasAttr('readonly')
    const min = this.getAttr('min', '')
    const max = this.getAttr('max', '')

    // 镜像最终禁用态到宿主 data-disabled（供 :host([data-disabled]) 样式消费，覆盖注入场景）
    this.toggleAttribute('data-disabled', disabled)

    // 形态/对齐镜像（枚举归一，非法值告警）。未设置时不写 data-*（走基础样式/浏览器默认），
    // 避免给宿主叠加属性改变 SSR 快照属性序列；显式设置时镜像供 CSS 消费。
    const variantRaw = this.getAttr('variant', '')
    if (variantRaw === '') this.removeAttribute('data-variant')
    else this.setAttribute('data-variant', normalizeChoice('variant', variantRaw, 'outlined', VALID_VARIANTS))
    const alignRaw = this.getAttr('align', '')
    if (alignRaw === '') this.removeAttribute('data-align')
    else this.setAttribute('data-align', normalizeChoice('align', alignRaw, 'left', VALID_ALIGNS))

    i.disabled = disabled
    i.readOnly = readonly
    i.placeholder = this.getAttr('placeholder', '')
    if (readonly) i.setAttribute('aria-readonly', 'true')
    else i.removeAttribute('aria-readonly')
    if (min !== '') i.setAttribute('aria-valuemin', min)
    else i.removeAttribute('aria-valuemin')
    if (max !== '') i.setAttribute('aria-valuemax', max)
    else i.removeAttribute('aria-valuemax')
    // 内置文案走 locale registry（label 属性 > placeholder > 内置文案，setLocale 切换自动刷新）
    this.setFallbackInnerLabel(
      this.getAttr('label', '') || this.getAttr('placeholder', '') || this.t('inputNumber.defaultLabel'),
    )
    this.upBtn?.setAttribute('aria-label', this.t('inputNumber.increase'))
    this.downBtn?.setAttribute('aria-label', this.t('inputNumber.decrease'))
    // 清除按钮可访问名称复用 input.clear（语义一致的既有 key）
    this.clearBtn?.setAttribute('aria-label', this.t('input.clear'))

    this.syncAffixes()
    // 聚焦中的键入文本不被受控回显打断；失焦时按受控值回显
    if (this.shadow.activeElement !== i) {
      const text = this.formatDisplay(this.committedValue())
      if (i.value !== text) i.value = text
    }
    this.syncAriaValue()
    this.syncControls()
    this.syncClear()
    // 原生表单数据 + 校验链同步（form-associated；无 name 时浏览器自动不提交）。
    // 步进/清空的提交经 setAttribute('value', …) 走到这里；键入走 onTyping 的直连同步。
    this.syncFormValue()
    this.syncValidity()
  }

  // ---------- 值模型 ----------

  /** 已提交值（受控源：value attribute；'' | 'null' | 'NaN' 或非法 → null 空值态） */
  private committedValue(): number | null {
    const raw = this.getAttr('value', '').trim()
    if (raw === '' || raw === 'null' || raw === 'NaN') return null
    const v = Number(raw)
    return Number.isFinite(v) ? v : null
  }

  /**
   * 表单值快照（form-associated）：数字的字符串形式；空值/非法键入 → ''
   * （对齐原生 number 输入的 badInput 语义，绝不把 'NaN' 之类字面量写进 FormData）。
   * 键入期间返回实时解析值（提交制只约束事件派发与写回，不约束 FormData）。
   */
  protected override getFormValue(): string | null {
    if (!this.input) {
      // render 前：从 value 属性取快照（'null'/'NaN'/非法串同按空值处理）
      const v = this.committedValue()
      return v === null ? '' : String(v)
    }
    const parsed = this.parseText(this.input.value)
    if (parsed === null || Number.isNaN(parsed)) return ''
    return String(parsed)
  }

  /** 必填未满足：required 且表单值为空串 */
  private requiredMissing(): boolean {
    if (!this.hasAttr('required')) return false
    return this.getFormValue() === ''
  }

  /** 冻结：注入禁用或只读（两者都不可写、不可步进） */
  private isFrozen(): boolean {
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  /** 原生校验链同步：required 且值为空 → valueMissing（flag 为 true 时 message 按 Chromium 契约必须非空） */
  private syncValidity(): void {
    if (this.requiredMissing()) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 表单 reset：经 writeDisplay 恢复 value 属性回显并复位脏标记（内含 FormData/校验链重同步），不派发事件 */
  protected override resetFormValue(): void {
    this.writeDisplay()
  }

  /**
   * 解析显示文本为数值（三态）：
   * null = 空值；NaN = 非法（键入容忍、失焦还原）；number = 有效
   *
   * `locale` 为文本形态所属的 locale（缺省当前生效 locale）：先按该 locale 的数字系统把
   * 非 ASCII 数字字符归一为 0-9，再把该 locale 小数分隔符与显式 decimal-separator 归一为
   * '.'，最后走既有多小数点收敛与装饰字符剥离——fa/ar-EG/bn 等非拉丁数字 locale 的
   * 显示文本与键入文本才能正确回读（否则非 ASCII 数字会被装饰字符剥离丢成 NaN/错值）。
   */
  private parseText(text: string, locale: string = this.resolvedLocale()): number | null {
    const raw = text.trim()
    if (raw === '') return null
    if (this._parser) {
      try {
        const v = this._parser(raw)
        return typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN
      } catch {
        return Number.NaN
      }
    }
    const info = digitInfoForLocale(locale)
    let normalized = raw
    // 该 locale 数字字符 → ASCII 0-9（映射为空 = 纯 ASCII 数字系统，直通零开销）
    if (info.digitMap.size > 0) {
      for (const [digit, ascii] of info.digitMap) normalized = normalized.split(digit).join(ascii)
    }
    // 小数分隔符归一到 '.'：locale 小数分隔符（fa 的 ٫ 等）；ASCII 逗号输入容错（仅非拉丁
    // decimal locale 启用，见 LocaleDigitInfo 注释）；decimal-separator 显式值优先同权归一
    if (info.decimal !== '.' && info.decimal !== '') normalized = normalized.split(info.decimal).join('.')
    if (info.asciiCommaAsDecimal) normalized = normalized.split(',').join('.')
    const explicit = this.getAttr('decimal-separator', '')
    if (explicit !== '' && explicit !== '.') normalized = normalized.split(explicit).join('.')
    // 多小数点收敛：分组符与小数符混用时（如 de 的 "1.234,5" → "1.234.5"）仅保留最后一个作小数点
    const lastDot = normalized.lastIndexOf('.')
    if (lastDot >= 0) {
      const head = normalized.slice(0, lastDot)
      if (head.includes('.')) normalized = head.split('.').join('') + normalized.slice(lastDot)
    }
    // 声明式格式化配套解析：剥离分组符/货币符号等装饰字符后取数字
    const cleaned = normalized.replace(/[^0-9eE+.\-]/g, '')
    if (cleaned === '') return Number.NaN
    let v = Number(cleaned)
    if (this.getAttr('format', '') === 'percent') v = v / 100
    return Number.isFinite(v) ? v : Number.NaN
  }

  /**
   * 生效 locale：自身 `locale` > config-provider > 全局（resolveElementLocale 统一链，
   * 与 rate/table/chart 同源；非法标签安全回落）。驱动 Intl 显示格式化与缺省小数分隔符
   * （SSR / 跨 locale 部署确定性场景建议显式设置或由 config-provider 统一注入）。
   */
  private resolvedLocale(): string {
    return resolveElementLocale(this, this.getAttr('locale'))
  }

  /** 小数分隔符：decimal-separator 属性优先，缺省生效 locale 的小数分隔符（与 Intl 格式化同源） */
  private decimalSeparatorValue(): string {
    const explicit = this.getAttr('decimal-separator', '')
    return explicit !== '' ? explicit : decimalSeparatorForLocale(this.resolvedLocale())
  }

  /** 把文本中的 from 分隔符替换为配置的小数分隔符（sep === from 时原样返回） */
  private applyDecimalSeparator(text: string, from: string): string {
    const sep = this.decimalSeparatorValue()
    return sep === from ? text : text.split(from).join(sep)
  }

  /** 显示格式化：null → ''；函数式 formatter 优先；否则按 Intl 语义的声明式选项 */
  private formatDisplay(v: number | null): string {
    if (v === null) return ''
    if (this._formatter) {
      try {
        const s = this._formatter(v)
        return typeof s === 'string' ? s : String(v)
      } catch {
        return String(v)
      }
    }
    const opts = this.intlOptions()
    if (opts) {
      try {
        // Intl 输出按生效 locale 小数分隔符，再按配置（decimal-separator）替换
        const locale = this.resolvedLocale()
        return this.applyDecimalSeparator(
          new Intl.NumberFormat(locale, opts).format(v),
          decimalSeparatorForLocale(locale),
        )
      } catch {
        return String(v)
      }
    }
    // 无声明式格式：JS 数字串固定用 '.'，按配置替换为小数分隔符（生效 locale 分隔符）
    return this.applyDecimalSeparator(String(v), '.')
  }

  /** 声明式格式化选项（format/grouping/precision → Intl.NumberFormatOptions）；无任何声明时返回 null */
  private intlOptions(): Intl.NumberFormatOptions | null {
    const fmt = this.getAttr('format', '')
    const precision = this.getAttr('precision', '')
    const opts: Intl.NumberFormatOptions = {}
    if (fmt === 'percent') {
      opts.style = 'percent'
    } else if (fmt.startsWith('currency:')) {
      opts.style = 'currency'
      opts.currency = fmt.slice('currency:'.length).trim()
    } else if (fmt.startsWith('unit:')) {
      opts.style = 'unit'
      opts.unit = fmt.slice('unit:'.length).trim()
    }
    if (this.hasAttr('grouping')) opts.useGrouping = true
    if (precision !== '') {
      const d = Math.max(0, Math.min(100, Math.floor(Number(precision) || 0)))
      opts.minimumFractionDigits = d
      opts.maximumFractionDigits = d
    }
    const hasAny = fmt !== '' || this.hasAttr('grouping') || precision !== ''
    return hasAny ? opts : null
  }

  /**
   * 提交前归一：step-strictly 吸附 → min/max 钳制 → precision 定位。
   * step-strictly 步进基点是 min（有限数时）否则 0——0 基点会把 min 偏移的网格吸错档
   * （min=0.35 step=0.1 输入 0.42 曾吸成 0.4 而非网格点 0.45）；吸附合成后按参与值的
   * 十进制小数位清理浮点残渣，再走 clamp（显式 precision 仍是最高优先的值约束）。
   */
  private normalizeCommit(v: number): number {
    let out = v
    const step = Number(this.getAttr('step', '1')) || 1
    if (this.hasAttr('step-strictly')) {
      const minRaw = this.getAttr('min', '')
      const minNum = Number(minRaw)
      const base = minRaw !== '' && Number.isFinite(minNum) ? minNum : 0
      out = base + Math.round((out - base) / step) * step
      out = roundToDecimals(out, Math.max(decimalsOf(step), decimalsOf(base), decimalsOf(out)))
    }
    out = this.clamp(out)
    return out
  }

  private clamp(n: number): number {
    const min = this.getAttr('min', '')
    const max = this.getAttr('max', '')
    let v = n
    if (max !== '') v = Math.min(v, Number(max))
    if (min !== '') v = Math.max(v, Number(min))
    const precision = this.getAttr('precision', '')
    // 上限 100：toFixed 只接受 0–100，超大精度（precision="1000"）会抛 RangeError（与 intlOptions 的钳制同口径）
    if (precision !== '') v = Number(v.toFixed(Math.max(0, Math.min(100, Math.floor(Number(precision) || 0)))))
    return v
  }

  /** 提交：写回宿主 value 属性（数字串或空串）+ 回显 + 派发 oas-change（脏或值变化时） */
  private commit(v: number | null): void {
    const s = v === null ? '' : String(v)
    const prev = this.getAttribute('value') ?? ''
    const changed = prev !== s
    // 先判定再回显（writeDisplay 会复位脏标记）
    const shouldEmit = this.dirty || changed
    if (changed) this.setAttribute('value', s)
    this.writeDisplay()
    if (shouldEmit) this.emit('change', { value: v })
  }

  /** 强制回显受控值（无视聚焦保护）：提交 / Esc 还原 / 非法还原 / 外部 formatter 变化时使用 */
  private writeDisplay(): void {
    const i = this.input
    if (!i) return
    const text = this.formatDisplay(this.committedValue())
    if (i.value !== text) i.value = text
    this.removeAttribute('data-out-of-range')
    this.dirty = false
    this.typingLocale = ''
    this.syncAriaValue()
    this.syncControls()
    this.syncClear()
    // 强制回显点同步 FormData：Esc 还原 / 同值提交等路径不改 value 属性（不触发 update），在此兜底防漏
    this.syncFormValue()
    this.syncValidity()
  }

  // ---------- 交互 ----------

  /** 键入过程：同步 aria / 越界红显 / 边界按钮态；不提交（置脏标记） */
  private onTyping(): void {
    const i = this.input
    if (!i) return
    // 首次置脏时快照键入时 locale（此后切换 locale 不改变本次键入文本的形态归属）
    if (!this.dirty) this.typingLocale = this.resolvedLocale()
    this.dirty = true
    const parsed = this.parseText(i.value, this.typingLocale || this.resolvedLocale())
    if (parsed !== null && !Number.isNaN(parsed)) {
      this.syncAriaValue(parsed)
      this.toggleAttribute('data-out-of-range', this.isOutOfRange(parsed))
      this.syncControls(parsed)
    } else {
      // 中间态（"-"、"1."）与非法文本不做红显，失焦统一处理
      this.removeAttribute('data-out-of-range')
      this.syncControls()
    }
    this.syncClear()
    // 键入也是值变化点：FormData 走实时解析值（提交制只约束事件派发与写回，不约束 FormData）
    this.syncFormValue()
    this.syncValidity()
  }

  /** 失焦 / Enter 提交：空 → null；非法 → 还原；有效 → 归一（吸附 + 钳制 + 定位） */
  private commitFromInput(): void {
    const i = this.input
    if (!i) return
    if (this.isFrozen()) {
      this.writeDisplay()
      return
    }
    // 未键入（dirty=false）：文本是上次按旧 locale 排的已提交值形态，不得按当前 locale 误解析
    // （如 de 的 1,50 按 en 会读成 150）——直接按当前生效 locale 重排已提交值，零事件零改值
    if (!this.dirty) {
      this.writeDisplay()
      return
    }
    const parsed = this.parseText(i.value, this.typingLocale || this.resolvedLocale())
    if (parsed === null) {
      this.commit(null)
    } else if (Number.isNaN(parsed)) {
      this.writeDisplay()
    } else {
      this.commit(this.normalizeCommit(parsed))
    }
  }

  private onKeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      this.stepBy(1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      this.stepBy(-1)
    } else if (e.key === 'Enter') {
      this.commitFromInput()
    } else if (e.key === 'Escape') {
      // 取消路径：仅确有脏值（本次键入未提交）时还原并消费；无脏值时纯空操作零消费——
      // Esc 继续冒泡，由外层浮层（modal/drawer 层栈）正常关闭。IME 组合态（isComposing）
      // 的 Esc 是「取消组词」不是「取消输入」：不还原（吞组合文本）、不消费（吞外层 Esc）
      if (!this.dirty || isImeKeyEvent(e)) return
      e.preventDefault()
      this.writeDisplay()
    }
  }

  private onWheel(e: WheelEvent): void {
    if (!this.hasAttr('wheel')) return
    if (this.isFrozen()) return
    if (this.input && this.shadow.activeElement !== this.input) return
    if (e.deltaY === 0) return
    e.preventDefault()
    this.stepBy(e.deltaY < 0 ? 1 : -1)
  }

  // ---------- 数字 scrub（像素锚定计步：按下记锚点，横移每 4px 计一步，拖回锚点恢复基准值） ----------

  /** scrub 开关：默认开；scrub="false" 显式关闭（例如宿主要保留数字框原生文本选择手势） */
  private scrubOff(): boolean {
    return this.getAttr('scrub', 'true') === 'false'
  }

  /** 拖拽启动被拦：scrub 关闭或冻结（短路顺序与拆分前一致） */
  private scrubBlocked(): boolean {
    if (this.scrubOff()) return true
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  /** 触屏不启用 scrub：点按即聚焦弹键盘（文本键入优先），且防 scrub 与系统手势打架 */
  private isCoarsePointer(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(pointer: coarse)').matches
  }

  /** 输入框按下：记录锚点（像素 + 基准值），挂 window 级 move/up；不 preventDefault（保留聚焦） */
  private beginPointerScrub(e: PointerEvent): void {
    if (this.scrubState) return
    if (this.scrubBlocked()) return
    if (this.isCoarsePointer()) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const i = this.input
    if (!i) return
    // 基准值：当前键入文本 > 已提交值 > min > 0（空值也 scrub，从可用起点计步）
    const parsed = this.parseText(i.value)
    const committed = this.committedValue()
    const minRaw = this.getAttr('min', '')
    const base =
      parsed !== null && !Number.isNaN(parsed) ? parsed : (committed ?? (minRaw !== '' ? Number(minRaw) || 0 : 0))
    this.scrubState = {
      id: e.pointerId,
      anchor: beginScrub(e.clientX, base),
      active: false,
      startValue: committed,
    }
    window.addEventListener('pointermove', this.onScrubMove)
    window.addEventListener('pointerup', this.onScrubUp)
    window.addEventListener('pointercancel', this.onScrubUp)
  }

  private onScrubMove = (e: PointerEvent): void => {
    const s = this.scrubState
    const i = this.input
    if (!s || e.pointerId !== s.id || !i) return
    if (!s.active) {
      // 激活阈值 = 一个计步单位：不足视为普通点击（保聚焦/文本选择），达到即接管
      if (Math.abs(e.clientX - s.anchor.anchorX) < SCRUB_PX_PER_STEP) return
      s.active = true
      i.setAttribute('data-scrubbing', '')
      // 收起拖动前可能已启动的文本选区（按住拖动不再带原生文本选择跑）
      document.getSelection()?.removeAllRanges()
      try {
        i.setSelectionRange(i.value.length, i.value.length)
        i.setPointerCapture(e.pointerId)
      } catch {
        /* 选区/捕获不可用不阻断 scrub */
      }
    }
    e.preventDefault()
    const step = Number(this.getAttr('step', '1')) || 1
    const minRaw = this.getAttr('min', '')
    const maxRaw = this.getAttr('max', '')
    const precisionRaw = this.getAttr('precision', '')
    const v = scrubValueAt(s.anchor, e.clientX, step, e.shiftKey, e.altKey, {
      min: minRaw !== '' ? Number(minRaw) : undefined,
      max: maxRaw !== '' ? Number(maxRaw) : undefined,
      precision: precisionRaw !== '' ? Number(precisionRaw) || 0 : undefined,
    })
    // 对齐键入语义：写显示文本（过格式化通道）+ 派发 oas-input，不写回 value 属性（提交制）
    const text = this.formatDisplay(v)
    if (i.value !== text) i.value = text
    this.emit('input', { value: text })
    // scrub 值已夹取不会越界；aria/按钮态跟随实时值（与键入过程同款反馈）
    this.removeAttribute('data-out-of-range')
    this.syncAriaValue(v)
    this.syncControls(v)
  }

  private onScrubUp = (e: PointerEvent): void => {
    const s = this.scrubState
    if (!s || e.pointerId !== s.id) return
    this.scrubState = null
    this.finishScrubListeners()
    const i = this.input
    i?.removeAttribute('data-scrubbing')
    try {
      i?.releasePointerCapture(e.pointerId)
    } catch {
      /* 已释放 */
    }
    if (!s.active) return // 普通点击：交给浏览器聚焦/选中文本
    // 提交制收口：解析最终显示文本归一提交（写回 value 属性 + oas-change；值未变化不派发）
    const parsed = i ? this.parseText(i.value) : Number.NaN
    this.commit(parsed === null || Number.isNaN(parsed) ? s.startValue : this.normalizeCommit(parsed))
  }

  /** 摘除 window 级 scrub 监听（松手/断连共用；幂等） */
  private finishScrubListeners(): void {
    window.removeEventListener('pointermove', this.onScrubMove)
    window.removeEventListener('pointerup', this.onScrubUp)
    window.removeEventListener('pointercancel', this.onScrubUp)
  }

  /** 步进：base 取当前键入值，空值/非法回落已提交值 → 空值再回落 min（有 min 时）或 0 */
  private stepBy(dir: 1 | -1): void {
    const i = this.input
    if (!i || this.injectDisabled() || this.hasAttr('readonly')) return
    const step = Number(this.getAttr('step', '1')) || 1
    const min = this.getAttr('min', '')

    let base: number
    const parsed = this.parseText(i.value)
    if (parsed !== null && !Number.isNaN(parsed)) {
      base = parsed
    } else {
      const committed = this.committedValue()
      base = committed ?? (min !== '' ? Number(min) : 0)
    }
    // 步进加法只清理本次运算产生的二进制浮点残渣（0.1+0.2 → 0.3 而非 0.30000000000000004）：
    // 修约位数 = base/step 的十进制小数位较大者（上限 15）。normalizeCommit 无 step-strictly 时
    // 不做任何值变换，因此未开 step-strictly 时用户手动键入值的精度不被此修约波及。
    const summed = roundToDecimals(base + step * dir, Math.max(decimalsOf(base), decimalsOf(step)))
    this.commit(this.normalizeCommit(summed))
  }

  /** 长按连击：pointerdown 启动（仅计时）；快速点击的步进由 release 后的 click 承担 */
  private startHold(dir: 1 | -1): void {
    this.stopHold()
    if (this.isFrozen()) return
    this.holdTimer = window.setTimeout(() => {
      this.repeatTimer = window.setInterval(() => this.stepBy(dir), REPEAT_INTERVAL_MS)
    }, HOLD_DELAY_MS)
  }

  private stopHold(): void {
    if (this.holdTimer !== null) {
      window.clearTimeout(this.holdTimer)
      this.holdTimer = null
    }
    if (this.repeatTimer !== null) {
      window.clearInterval(this.repeatTimer)
      this.repeatTimer = null
    }
  }

  // ---------- 状态同步 ----------

  private isOutOfRange(v: number): boolean {
    const min = this.getAttr('min', '')
    const max = this.getAttr('max', '')
    if (max !== '' && v > Number(max)) return true
    if (min !== '' && v < Number(min)) return true
    return false
  }

  /** spinbutton aria 值：aria-valuenow（数值态）+ aria-valuetext（格式化显示 ≠ 数字串时） */
  private syncAriaValue(v?: number | null): void {
    const i = this.input
    if (!i) return
    const val = v !== undefined ? v : this.committedValue()
    if (typeof val === 'number') {
      i.setAttribute('aria-valuenow', String(val))
      const display = this.formatDisplay(val)
      if (display !== String(val)) i.setAttribute('aria-valuetext', display)
      else i.removeAttribute('aria-valuetext')
    } else {
      i.removeAttribute('aria-valuenow')
      i.removeAttribute('aria-valuetext')
    }
  }

  /** 边界按钮态：空值按 min（有 min 时）或 0 参与判定；readonly 全禁 */
  private syncControls(parsed?: number): void {
    if (!this.upBtn || !this.downBtn) return
    const disabled = this.injectDisabled()
    const readonly = this.hasAttr('readonly')
    const min = this.getAttr('min', '')
    const max = this.getAttr('max', '')
    const v =
      parsed !== undefined && parsed !== null && !Number.isNaN(parsed)
        ? parsed
        : (this.committedValue() ?? (min !== '' ? Number(min) : 0))
    this.upBtn.disabled = disabled || readonly || (max !== '' && v >= Number(max))
    this.downBtn.disabled = disabled || readonly || (min !== '' && v <= Number(min))
  }

  private syncClear(): void {
    if (!this.clearBtn || !this.input) return
    this.clearBtn.hidden = !this.shouldShowClear()
  }

  private shouldShowClear(): boolean {
    return (
      this.hasAttr('clearable') &&
      !this.injectDisabled() &&
      !this.hasAttr('readonly') &&
      this.input !== null &&
      this.parseText(this.input.value) !== null
    )
  }

  /** 内嵌前后缀：prefix/suffix 文案（attribute 写 slot fallback）+ slot 分发内容驱动显隐。
   *  slot 分发时给 host 打 data-slot-prefix/suffix（驱动 input 两侧让位选择器，与 oas-input 同构） */
  private syncAffixes(): void {
    const renderAffix = (part: string, text: string): void => {
      const el = this.shadow.querySelector<HTMLElement>(`[part="${part}"]`)
      if (!el) return
      const slotEl = el.querySelector<HTMLSlotElement>('slot')
      const fallback = el.querySelector<HTMLElement>('[data-fallback]')
      if (fallback) fallback.textContent = text
      // 注意不能用 flatten:true——空 slot 的扁平化结果会包含 fallback 子节点，导致恒判有内容
      const slotHasContent =
        slotEl !== null && slotEl.assignedNodes().some((n) => n.nodeType === 1 || (n.textContent ?? '').trim() !== '')
      el.hidden = text === '' && !slotHasContent
      if (part === 'suffix' || part === 'prefix') {
        const mark = `data-slot-${part}`
        if (slotHasContent) this.setAttribute(mark, '')
        else this.removeAttribute(mark)
      }
    }
    renderAffix('prefix', this.getAttr('prefix-text', ''))
    renderAffix('suffix', this.getAttr('suffix-text', ''))
  }

  /** label 点击聚焦委托：把焦点交给 shadow 内主输入（配合 oas-form-item 的 label 点击代理） */
  override focus(options?: FocusOptions): void {
    this.shadow.querySelector<HTMLInputElement>('input')?.focus(options)
  }
}

// 声明合并：为运行期用 defineProperty 遮蔽定义的 prefix/suffix 兼容属性补类型
export interface OASInputNumber {
  /** 前缀兼容属性（遮蔽只读 Element.prefix，映射到规范属性 prefix-text） */
  prefix: string
  /** 后缀兼容属性（无 DOM 对应，为对称与 property 通道一并遮蔽，映射到规范属性 suffix-text） */
  suffix: string
}
