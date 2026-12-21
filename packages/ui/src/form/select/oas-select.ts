// 注册 oas-virtual-list（OASVirtualList 仅作类型用，需裸 import 保住注册副作用）
import '../../data/virtual-list/index.js'
import type { OASVirtualList } from '../../data/virtual-list/index.js'
// 注册 oas-bottom-sheet（移动端底部抽屉承载件，需裸 import 保住注册副作用）
import '../../feedback/bottom-sheet/index.js'
import type { OASBottomSheet } from '../../feedback/bottom-sheet/index.js'
import { watchMobileSheetMode } from '../../shared/mobile-sheet.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { computePosition, getViewportRect, type Placement } from '../../overlay/floating/index.js'
import { resolveDirection } from '../../shared/direction.js'
import { resolveRovingMove } from '../../shared/listbox.js'
import { isVirtualListCarrying } from '../../shared/virtual-list.js'
import { measureMaxTextWidth } from '../../shared/measure-text.js'
import { cssVarPx } from '../../shared/css-var.js'
import { TOUCH_TARGET_CSS } from '../../shared/touch-target.js'
import { lookupIcon } from '@oas-ui/icons/runtime'
// 下拉箭头 path 与 icons 包同源（几何唯一来源：消除与 chevron-down 的漂移失同步——
// 复用基建配套批 2026-11-25；.chevron 的 -3px 留白补偿按该几何推导，两侧同步才成立）
import { chevronDownPath } from '@oas-ui/icons/icons/chevron-down'
import { hintUnresolvedIcon } from '../../shared/icon-hint.js'
import { cloneSlotContent } from '../../shared/slot-template.js'
import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASFormElement } from '@oas-ui/core/form-element'
import { normalizeChoice } from '../../shared/choice.js'

/**
 * 下拉列表 id：combobox 的 `aria-controls` 目标（展开态必填，axe aria-required-attr）。
 * 常量即可——id 在 shadow 根内作用域隔离，同页多实例互不冲突；面板常驻 DOM（只被 hidden/class 收起），
 * 引用不会悬空（不留 `aria-valid-attr-value` 缺口）。
 */
const LISTBOX_ID = 'oas-select-listbox'

export interface Option {
  label: string
  value: string
  disabled?: boolean
  /** 选项分组标题：同一组连续渲染组标题（不可选），组内选项缩进 */
  group?: string
  /** 选项前置图标名：走 @oas-ui/icons 查表协议；未注册时回退纯文本并 devWarn 一次 */
  icon?: string
  /**
   * 选项色点：CSS 颜色值（token 名 / var() / hex 等任意颜色写法），选项行首与
   * chip 触发器首渲染 8px 圆点（清洗后内联写 background，非法值静默丢弃）；
   * 与 avatarText 同时给时 dot 优先（首元素槽只取一个）。
   */
  dot?: string
  /**
   * 迷你头像文本：取首字符渲染 16px 圆形头像（形态对齐库内头像 token 缺省：
   * primary 实底 + on-primary 字色）；与 dot 同时给时 dot 优先。
   */
  avatarText?: string
}

/** size 尺寸档（对齐 oas-input：small/medium/large，控高走 --oas-control-height-* token） */
const VALID_SIZES = ['small', 'medium', 'large'] as const
/** variant 形态（对齐 oas-input 三值枚举 + chip 第 4 值：属性面板紧凑胶囊编辑形态） */
const VALID_VARIANTS = ['outlined', 'filled', 'borderless', 'chip'] as const
/** status 校验态：success / warning / error（error 联动 aria-invalid） */
const VALID_STATUSES = ['error', 'warning', 'success'] as const

/** 枚举归一化：合法值原样返回，空/非法值静默回落默认（非法值不告警，保持输出干净） */

/**
 * Option.dot 清洗：仅保留可安全内联进 style.background 的颜色值字符串。
 * 拒绝含注入面字符（`;{<>"'` 与反斜杠/换行）的值与空值——非法值静默丢弃不渲染
 * （快照确定性：清洗后的合法值经 style 属性赋值写入，语法校验交给浏览器）。
 */
function sanitizeDot(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim()
  if (s === '' || /[;{}<>"'\\\r\n]/.test(s)) return undefined
  return s
}

/** Option.avatarText 清洗：仅保留非空字符串（textContent 通道天然安全）；空/非字符串丢弃 */
function sanitizeAvatarText(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim()
  return s === '' ? undefined : s
}

/** dot/avatarText 清洗落位：非法值不进渲染模型（合法值保留、非法键删除，detail 序列化保持干净） */
function withLeadingFields(o: Option): Option {
  const { dot, avatarText, ...rest } = o
  const next: Option = rest as Option
  const d = sanitizeDot(dot)
  if (d !== undefined) next.dot = d
  const a = sanitizeAvatarText(avatarText)
  if (a !== undefined) next.avatarText = a
  return next
}

/**
 * 多选 value property 归一（框架把静态 JSON attribute 写成 property 的 SPA 场景）：
 * 字符串先按 JSON 数组解析（`'["a","b"]'` → `['a','b']`）；解析失败/非数组按单值；
 * 空串 / null → 空数组。字符串直接 `[String(v)]` 会被整串当单值并双重编码。
 */
function coerceMultiValues(v: string | string[] | null | undefined): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x))
  if (v == null || v === '') return []
  const s = String(v)
  if (s.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(s)
      if (Array.isArray(parsed)) return parsed.map((x) => String(x))
    } catch {
      /* 非法 JSON：按单值处理（不抛） */
    }
  }
  return [s]
}

/** 选项行样式（非虚拟模式渲染在 select 自身 shadow；虚拟模式需注入到 vlist shadow，两处共用） */
const OPTION_STYLE = `
.option {
  padding: var(--oas-space-2) var(--oas-space-3);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-primary);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--oas-space-1);
}
.option:hover {
  background: var(--oas-color-bg-hover);
}
.option.active {
  background: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
}
.option.grouped {
  padding-inline-start: calc(var(--oas-space-3) + var(--oas-space-4));
}
.option[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}
/* 焦点委托（虚拟模式活动行承载真实焦点）：视觉指示由 .active 高亮承担，
   UA 默认焦点环会在行内再画一圈与高亮重复；强制色下高亮底色被系统覆盖，
  改回系统色实线焦点环（WCAG 2.4.7） */
.option:focus-visible {
  outline: none;
}
@media (forced-colors: active) {
  .option:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: -1px;
  }
}
.option .check {
  visibility: hidden;
}
.option[aria-selected='true'] .check {
  visibility: visible;
}
.option-icon {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: currentColor;
}
.option-icon svg {
  display: block;
  width: 1em;
  height: 1em;
}
.option-label {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
}
.option-label > * {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
`

/** 虚拟模式注入 oas-virtual-list 的 shadow：选项行占满 item、整行可高亮 */
const VIRTUAL_ROW_STYLE = `
[part="item"] {
  display: flex;
  align-items: center;
}
[part="item"] .option {
  flex: 1;
  height: 100%;
  box-sizing: border-box;
}
${OPTION_STYLE}
`

const STYLE = `
 :host {
  display: inline-block;
  position: relative;
  font-family: inherit;
  width: 220px;
  /* 尺寸档内部控高变量（data-size 镜像切换；不占公开 API，外部请用 size 属性） */
  --_ch: var(--oas-control-height-md);
  /* 下拉高度 CSS 变量开口：宿主覆盖即可调高（默认 240px），不占属性 API */
  --oas-select-dropdown-height: 240px;
  /* reserve-width 锁宽通道：JS 写量测值，缺省 0px 无副作用（不占宿主盒） */
  min-width: var(--oas-select-reserve, 0px);
}
:host([hidden]) {
  display: none;
}
:host([data-size='small']) {
  --_ch: var(--oas-control-height-sm);
}
:host([data-size='large']) {
  --_ch: var(--oas-control-height-lg);
}
.trigger {
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--_ch);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2);
  padding: 0 var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  /* compact/button-group 圆角合并协议：--oas-button-group-radius 优先，独立使用回落自身圆角 */
  border-radius: var(--oas-button-group-radius, var(--oas-radius-md));
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  cursor: pointer;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
}
/* ---- size 尺寸档：字号/padding/chip 控高联动（默认 medium 走基础样式） ---- */
:host([data-size='small']) .trigger {
  font-size: var(--oas-font-size-sm);
  padding: 0 var(--oas-space-2);
}
:host([data-size='large']) .trigger {
  font-size: var(--oas-font-size-lg);
  padding: 0 var(--oas-space-4);
}
:host([data-size='small']) :is(.chip, .chip-plus) {
  height: 16px;
}
:host([data-size='large']) :is(.chip, .chip-plus) {
  height: 26px;
}
:host([data-size='small']) .search-input {
  font-size: var(--oas-font-size-sm);
}
:host([data-size='large']) .search-input {
  font-size: var(--oas-font-size-lg);
}
/* ---- variant 形态：filled 填充 / borderless 无框（默认 outlined 走基础样式）。
     置于 status 规则之前：同特异性时后定义的 status 语义色胜出（对齐 oas-input 排序） ---- */
:host([data-variant='filled']) .trigger {
  border-color: transparent;
  background: var(--oas-color-bg-hover);
}
:host([data-variant='filled']) .trigger:hover {
  border-color: var(--oas-color-border);
}
:host([data-variant='filled']) .trigger:focus-visible,
:host([data-variant='filled']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
:host([data-variant='filled']) .trigger[disabled] {
  background: var(--oas-color-bg-disabled);
}
:host([data-variant='borderless']) .trigger {
  border-color: transparent;
  background: transparent;
}
:host([data-variant='borderless']) .trigger:hover {
  border-color: transparent;
}
:host([data-variant='borderless']) .trigger:focus-visible,
:host([data-variant='borderless']) .trigger[aria-expanded='true'] {
  border-color: transparent;
  box-shadow: none;
}
:host([data-variant='borderless']) .trigger[disabled] {
  background: transparent;
}
/* ---- variant=chip：属性面板紧凑胶囊触发器形态（属性面板编辑模式）。
     形态优先级：chip 规则置于 filled/borderless 之后——同特异性（:host[attr] .trigger）
     时后定义胜出，chip 形态以自身 CSS 为主（弱底胶囊、无边框框选感）；status 语义色块
     在其后定义照常胜出（chip 基态无边框，语义色仅作用于 focus/expanded 描边与焦点环，
     与 borderless 的表现口径一致）。size 档字号仍联动（chip 不覆写字号），控高以
     --oas-select-chip-height token 为准、不随 size 档变化 ---- */
:host([data-variant='chip']) {
  /* chip 形态宽度随内容收缩（属性面板字段值胶囊心智）；auto-width 属性叠加无冲突 */
  width: auto;
}
:host([data-variant='chip']) .trigger {
  /* 紧凑胶囊：高度走 --oas-select-chip-height token（缺省 24px，宿主覆盖即可调）；
     min-height 而非固定高——multiple 组合下标签换行时触发器仍可增高 */
  min-height: var(--oas-select-chip-height, 24px);
  width: fit-content;
  max-width: 100%;
  padding: 0 var(--oas-space-2);
  gap: var(--oas-space-1);
  /* 弱底胶囊、无边框框选感（选中态不描边，与 Linear 属性面板形态一致）：
     仅 focus-visible / expanded 出焦点环（继承基础样式的 box-shadow 通道） */
  border: none;
  border-radius: calc(var(--oas-select-chip-height, 24px) / 2);
  background: var(--oas-color-bg-hover);
}
:host([data-variant='chip']) .trigger:hover {
  /* hover 微强调：弱底上叠一层文字色低透明混合（深一档，不出框） */
  background: color-mix(in srgb, var(--oas-color-text-primary) 8%, var(--oas-color-bg-hover));
}
:host([data-variant='chip']) .trigger:focus-visible,
:host([data-variant='chip']) .trigger[aria-expanded='true'] {
  border-color: transparent;
}
:host([data-variant='chip']) .trigger[disabled] {
  background: var(--oas-color-bg-disabled);
}
/* chip 态尾部图标首行对齐修正：基础样式的 margin-top 按标准控高算，chip 高度更矮，居中即可 */
:host([data-variant='chip']) :is(.chevron, .clear-btn, .suffix-icon) {
  align-self: center;
  margin-top: 0;
}
/* chip 首元素槽：dot 8px 色点 / avatarText 16px 迷你头像（icon 复用既有 .value-icon） */
.chip-dot {
  width: 8px;
  height: 8px;
  flex-shrink: 0;
  border-radius: 50%;
  /* 颜色经 dot 字段清洗后内联写入 background（快照确定性：非法值不落 DOM） */
}
.chip-avatar {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  /* 对齐库内头像 token（oas-avatar 的宿主开口 --oas-avatar-bg / --oas-avatar-on-color）：
     主题无 --oas-color-avatar-* 族，缺省回落 primary 实底 + on-primary 字色（暗色走 token 变体） */
  background: var(--oas-avatar-bg, var(--oas-color-primary));
  color: var(--oas-avatar-on-color, var(--oas-color-text-on-primary));
  font-size: 10px;
  line-height: 1;
  font-weight: 500;
  user-select: none;
}
/* chip 态选中项 label：单行省略（胶囊内放不下不折行不撑高） */
.chip-value-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  max-width: 100%;
}
.trigger:hover {
  border-color: var(--oas-color-primary);
}
.trigger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger[aria-expanded='true'] {
  border-color: var(--oas-color-primary);
}
.trigger[aria-readonly='true'] {
  /* readonly：可聚焦可复制但不弹层——光标不指示可点开 */
  cursor: default;
}
/* ---- status 校验态：success / warning / error（宿主自设 aria-invalid 等效 error 视觉，置于此处统一胜出） ---- */
:host([data-status='success']) .trigger {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) .trigger:focus-visible,
:host([data-status='success']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
:host([data-status='warning']) .trigger {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) .trigger:focus-visible,
:host([data-status='warning']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([data-status='error']) .trigger,
:host([aria-invalid='true']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) .trigger:focus-visible,
:host([data-status='error']) .trigger[aria-expanded='true'],
:host([aria-invalid='true']) .trigger:focus-visible,
:host([aria-invalid='true']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
.trigger[disabled] {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
.value {
  display: flex;
  flex-wrap: wrap;
  gap: var(--oas-space-1);
  min-width: 0;
  flex: 1;
  text-align: start;
  /* 默认换行：标签放不下时换行、触发器自适应增高；折叠仅在显式设置 max-tag-count 时启用 */
}
.value-icon {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: currentColor;
}
.value-icon svg {
  display: block;
  width: 1em;
  height: 1em;
}
:host([max-tag-count]) .value {
  flex-wrap: nowrap;
  /* max-tag-count 折叠模式：单行不换行、不出横向滚动条，放不下的标签折叠为 +N（见 collapseOverflowChips） */
  overflow: hidden;
}
/* filled 变体的占位/加号 chip：fill 底把次级色对比拉低到 <60（交互态门禁虚拟 demo 实抓），
   用强次级 token 提回达标（light ≈78 / dark ≈63，压各自 filled 底） */
:host([data-variant='filled']) :is(.placeholder, .chip-plus) {
  color: var(--oas-color-text-secondary-strong);
}
.placeholder {
  color: var(--oas-color-text-secondary);
}
.chip {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: 20px;
  flex-shrink: 0;
  max-width: 100%;
  gap: var(--oas-space-1);
  background: var(--oas-color-bg-hover);
  border-radius: var(--oas-radius-sm);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-primary);
}
/* 超长标签在 chip 内省略，避免超出容器横向溢出（换行模式下单个标签无法再折行） */
.chip .chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.chip-icon {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: currentColor;
}
.chip-icon svg {
  display: block;
  width: 1em;
  height: 1em;
}
/* 自定义标签模板（template[slot="tag"]）渲染时：标签容器改为 flex 布局，子元素各自省略 */
.chip .chip-label {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  min-width: 0;
}
.chip[hidden] {
  display: none;
}
/* 折叠计数 chip：样式同 .chip，颜色次要；仅在需要折叠时才插入 DOM */
.chip-plus {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: 20px;
  flex-shrink: 0;
  gap: var(--oas-space-1);
  background: var(--oas-color-bg-hover);
  border-radius: var(--oas-radius-sm);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
}
.chip-plus[hidden] {
  display: none;
}
.chip button {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  color: var(--oas-color-text-secondary);
  font-size: 1em;
  line-height: 1;
  position: relative;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：chip 移除 × 11×12 → 命中区全指针 ≥24×24（::before 透明热区，
   视觉 × 不变；超出可视图标部分仍属按钮，chip 内相邻目标无歧义） */
.chip button::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
.chevron {
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  /* 多行标签时箭头固定首行对齐，不随触发器长高漂浮（随尺寸档控高联动） */
  align-self: flex-start;
  margin-top: calc((var(--_ch) - 12px) / 2);
  flex-shrink: 0;
  /* viewBox 留白补偿：笔画横跨 4→12（viewBox 16，渲染 12px），两侧各 3px 视觉留白——
     右侧补偿后笔画到边框 ≈ 12px，与左侧文字内距对称 */
  margin-inline-end: -3px;
}
.trigger[aria-expanded='true'] .chevron {
  transform: rotate(180deg);
}
.clear-btn {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  margin: 0;
  color: var(--oas-color-text-secondary);
  font-size: 1em;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  border-radius: var(--oas-radius-sm);
  flex-shrink: 0;
  position: relative;
  /* 多行标签时清除按钮固定首行对齐，不随触发器长高漂浮（与 .chevron 一致，随尺寸档联动） */
  align-self: flex-start;
  margin-top: calc((var(--_ch) - 12px) / 2);
}
/* WCAG 2.5.8 目标尺寸（Minimum）：清除钮 16×12 → 命中区全指针 ≥24×24（::before 透明热区）。
   与触发器动作不同（清空 vs 展开面板），热区覆在触发器条带上属嵌入目标命中扩展 */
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
.clear-btn svg {
  width: 12px;
  height: 12px;
  display: block;
}
/* 自定义清空图标（template[slot="clear-icon"]）在场时隐藏默认 × svg（svg 无 hidden IDL，走 attribute） */
.clear-btn svg[hidden] {
  display: none;
}
.clear-icon {
  display: inline-flex;
  align-items: center;
}
.clear-icon[hidden] {
  display: none;
}
/* ---- 触发器前后缀与自定义后缀图标（template[slot=prefix/suffix/suffix-icon] 克隆目标） ---- */
.prefix,
.suffix {
  display: inline-flex;
  align-items: center;
  color: var(--oas-color-text-secondary);
  flex: none;
}
.prefix[hidden],
.suffix[hidden] {
  display: none;
}
.suffix-icon {
  display: inline-flex;
  align-items: center;
  color: var(--oas-color-text-secondary);
  flex-shrink: 0;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  /* 多行标签时固定首行对齐（与 .chevron 一致，随尺寸档控高联动） */
  align-self: flex-start;
  margin-top: calc((var(--_ch) - 12px) / 2);
}
.suffix-icon[hidden] {
  display: none;
}
.chevron[hidden] {
  display: none;
}
/* 自定义后缀图标替换 chevron 后，展开旋转样式同容器生效 */
.trigger[aria-expanded='true'] .suffix-icon {
  transform: rotate(180deg);
}
/* ---- 触发器下方提示文案（hint 属性，aria-describedby 关联） ---- */
.hint {
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  margin-top: var(--oas-space-1);
  line-height: 1.5;
}
.hint[hidden] {
  display: none;
}
/* ---- auto-width：触发器宽度随选中项收缩（host 让出固定宽度，行内收缩适配内容） ---- */
:host([auto-width]) {
  width: auto;
}
.dropdown {
  /* fixed + computePosition 锚定 trigger 下方：逃出祖先 overflow 容器（模态滚动 body 等），
     不再为该容器贡献溢出逼出滚动条（与 combobox 同思路，见 oas-select 定位契约） */
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000));
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-md);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  padding: var(--oas-space-1);
  display: none;
}
.dropdown.open {
  display: block;
}
/* 移动形态（data-mobile-sheet）：bottom-sheet 底部抽屉承载，dropdown 变静态内嵌内容
   （容器/手势/安全区由 oas-bottom-sheet 统一承载，dropdown 不再 fixed 锚定） */
:host([data-mobile-sheet]) .dropdown {
  position: static;
  z-index: auto;
  border: none;
  box-shadow: none;
  border-radius: 0;
  padding: 0;
  width: auto !important;
  top: auto !important;
  left: auto !important;
}
.search-input {
  box-sizing: border-box;
  width: 100%;
  height: var(--_ch);
  margin-bottom: var(--oas-space-1);
  padding: 0 var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
}
.search-input:focus {
  outline: none;
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
/* ---- 下拉头尾插槽容器（template[slot="header"/"footer"] 克隆目标；键盘焦点不进入） ---- */
.dropdown-header,
.dropdown-footer {
  padding: var(--oas-space-2) var(--oas-space-3);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-primary);
}
.dropdown-header {
  border-bottom: 1px solid var(--oas-color-border);
  margin-bottom: var(--oas-space-1);
}
.dropdown-footer {
  border-top: 1px solid var(--oas-color-border);
  margin-top: var(--oas-space-1);
}
.listbox {
  max-height: var(--oas-select-dropdown-height, 240px);
  overflow-y: auto;
}
.option-group {
  padding: var(--oas-space-2) var(--oas-space-3) var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  user-select: none;
  cursor: default;
}
.option-group + .option-group {
  margin-top: var(--oas-space-2);
}
${OPTION_STYLE}
.create-option {
  color: var(--oas-color-primary);
}
.empty {
  padding: var(--oas-space-3);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
/* 触摸目标抬升：coarse pointer 下 option 行最小高度 ≥44px（token 开口可调）。
   只进 select 自身 shadow——虚拟模式行高由 vlist 布局数学固定（item-height），
   不在 vlist 注入，避免行高与定位数学打架 */
${TOUCH_TARGET_CSS}

/* 虚拟模式活动项播报器：与输入框/触发器同树的常驻 live region（视觉隐藏但读屏可达，
   不用 display:none——那会把 live region 一并隐藏）。activedescendant 跨 shadow 的 IDREF
   不被 AT 解析，活动项文本经此通道播报 */
.a11y-live {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .trigger:focus-visible,
  .clear-btn:focus-visible,
  .search-input:focus {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

export class OASSelect extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'value',
      'placeholder',
      'options',
      'disabled',
      'multiple',
      'searchable',
      'clearable',
      'remote',
      'loading',
      'portal',
      'max-tag-count',
      'allow-create',
      'virtual',
      // 能力缺口 ：多选时已选选项从下拉列表隐藏（清空/取消后回到列表）
      'hide-selected',
      'item-height',
      'disabled-skip',
      'size',
      'status',
      'variant',
      'label',
      'open',
      'max-count',
      'placement',
      'readonly',
      'debounce',
      // 能力缺口 P2 长尾组：搜索输入受控/箭头开关/自动聚焦/首项高亮/加载文案/保留关键词/tabindex 透传/自适应宽/提示文案
      'input-value',
      'show-arrow',
      'autofocus',
      'default-active-first-option',
      'loading-text',
      'reserve-keyword',
      'tabindex',
      'auto-width',
      'hint',
      // 触发器预留最宽选项宽（opt-in）：切换选中值时触发器尺寸不抖动
      'reserve-width',
      // 表单关联通道：required 驱动原生校验链（valueMissing）；name 变化需重同步多选 FormData 的 entry key
      'name',
      'required',
    ]
  }

  private triggerEl: HTMLButtonElement | null = null
  private dropdown: HTMLElement | null = null
  /** 下拉面板 portal 会话（默认开启：打开时面板移入 body 级宿主，规避 transform/backdrop-filter/contain 祖先的 fixed 包含块捕获；`portal="off"` 回退原位） */
  private portalSession: OverlayPortalSession | null = null
  private listbox: HTMLElement | null = null
  private vlist: OASVirtualList | null = null
  /** 移动端底部抽屉承载件（oas-bottom-sheet；PC 形态 passive 透传） */
  private sheetEl: OASBottomSheet | null = null
  private _options: Option[] = []
  /** 子元素通道观察器：light DOM 里 oas-option 增删或属性/文本变化 → 重解析渲染 */
  private childObserver: MutationObserver | null = null
  /**
   * 触发器名称观察器：外部 `<label for>` 文本变化走基类共享 observer 直接改 trigger 的 aria-label，
   * 不经本组件 update()——listbox 的面板名需同步跟住（写入落在 listbox 自身，不回激本观察器）。
   */
  private nameObserver: MutationObserver | null = null

  /** Vue/React 会把 options 识别为实例属性走 property 赋值；setter 反射到 attribute 统一解析链路 */
  get options(): Option[] {
    return this._options
  }
  set options(value: Option[] | string) {
    this.setAttribute('options', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /**
   * 自定义本地过滤函数（JS property 通道，attribute 传不了函数）：
   * `(query, option) => boolean`，query 为原始输入（trim 后未转小写），option 为完整选项对象。
   * 仅本地过滤模式生效（remote 模式数据面过滤由宿主负责）；置 null 回落默认 label includes。
   */
  filterMethod: ((query: string, option: Option) => boolean) | null = null

  /** 受控展开（property 通道反射 attribute，宿主框架 :open 绑定可达）；getter 返回当前生效展开态 */
  get open(): boolean {
    return this.openState
  }
  set open(value: boolean | string) {
    // presence 语义：静态 `<oas-select open>` 经框架 property 通道写入的是空串 `''`，
    // 空串必须视为展开；仅 false / 'false' 收起。
    const on = value !== false && value !== 'false' && value != null
    if (on) {
      this.setAttribute('open', '')
    } else {
      this.removeAttribute('open')
      // 属性不在场时 removeAttribute 不触发 attributeChangedCallback，非受控展开态需直接收起
      if (this.openState) {
        this.openState = false
        this.syncDropdown()
      }
    }
  }

  private activeIndex = 0
  private openState = false
  /** 常驻 live region（虚拟模式活动项播报；水合快照可能不带，bind 时兜底创建） */
  private announcerEl: HTMLElement | null = null
  /** 播报代次：写入/清空/收起递增——同文案重写的写回微任务校验代次未变且开态才写回，
   * 防旧文案在「更新播报之后 / 面板收起之后」写回（幽灵播报，对齐 tree-select 同名守卫） */
  private announceSeq = 0
  /** 同文案「清空-写回」在途的目标文案（null = 无在途写回）：syncOpenAnnouncement 早退
   *  判据的参与项——在途写回未被作废时不能只按 live.textContent === next 早退，否则
   *  「同拍回绕清空 + 选项同步清空」会让微任务幽灵写回旧文案、恢复选项后同文案静默
   *  （复核 I-4）。微任务执行、被新写入取代、代次作废、播报清空时复位 */
  private pendingAnnounceText: string | null = null
  /** 焦点委托标记：真实焦点落在 vlist 选项行（跨 shadow roving focus） */
  private rowFocusActive = false
  /** 窗口重建后的焦点回填排队标记（防同帧多次排队） */
  private rowFocusRestoreQueued = false
  /** allow-create 时无匹配展示的「创建 xxx」行状态 */
  private createVisible = false
  private createLabel = ''
  /** allow-create 已创建选项持久层（源数据每轮重解析，创建项不随源刷新丢失） */
  private createdOptions: Option[] = []
  /** 焦点在组件内（trigger/搜索框/chip 按钮任一）：内部转移不派发 oas-focus/oas-blur */
  private focusWithin = false
  /** remote 防抖派发计时器 */
  private inputTimer: number | null = null
  /** aria-invalid 由 status=error 设置的所有权标志（清理时只移除自己设置的，不动宿主自设值） */
  private invalidByStatus = false
  /**
   * @apiProperty 当前值：单选为选中值字符串（无选中回落空串）；`multiple` 时为选中值数组
   * （等价既有 currentValues()，与 oas-change detail 一致）。
   */
  get value(): string | string[] {
    const values = this.currentValues()
    return this.hasAttr('multiple') ? values : (values[0] ?? '')
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性（多选 JSON 数组）并强制 update
   * 重建列表选中态与触发器回显，不派发任何事件。同值 `setAttribute` 不触发
   * attributeChangedCallback，显式 update 保证生效。
   */
  set value(v: string | string[]) {
    if (this.hasAttr('multiple')) {
      this.setAttribute('value', JSON.stringify(coerceMultiValues(v)))
    } else {
      const s = Array.isArray(v) ? (v[0] ?? '') : v == null ? '' : String(v)
      this.setAttribute('value', s)
    }
    if (this.hasRendered) this.update()
  }

  /** 初始选中基线（form.reset 恢复目标）：初始渲染/受控写入跟随 value 属性刷新（多选为数组快照） */
  private initialValue: string[] = []
  /** 用户交互脏标记（对齐原生 dirty 语义）：置位后基线冻结，reset 恢复基线并清脏 */
  private valueDirty = false

  /**
   * 受控 open：属性即真相——在场=展开、移除=收起（宿主手势只派发
   * oas-open-change 通知宿主，由宿主决定是否增删属性，组件不强制写回）。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue) {
      this.openState = newValue !== null
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <button class="trigger" part="trigger" type="button" role="combobox"
          aria-haspopup="listbox" aria-expanded="false" aria-controls="${LISTBOX_ID}">
          <span class="prefix" part="prefix" hidden></span>
          <span class="value" part="value"></span>
          <span class="clear-btn" part="clear" role="button" tabindex="0" hidden aria-label="">
            <svg class="clear-default" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            <span class="clear-icon" part="clear-icon" hidden></span>
          </span>
          <span class="suffix" part="suffix" hidden></span>
          <span class="suffix-icon" part="suffix-icon" hidden></span>
          <svg class="chevron" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${chevronDownPath}</svg>
        </button>
        <div class="hint" part="hint" id="oas-select-hint" hidden></div>
        <oas-bottom-sheet part="sheet" passive>
          <div class="dropdown" part="dropdown">
            <input class="search-input" part="search-input" type="text" hidden />
            <div class="dropdown-header" part="header" hidden></div>
            <div class="listbox" part="listbox" role="listbox" id="${LISTBOX_ID}"></div>
            <oas-virtual-list class="vlist" part="virtual-list" hidden></oas-virtual-list>
            <div class="dropdown-footer" part="footer" hidden></div>
          </div>
        </oas-bottom-sheet>
      </div>
      <div class="a11y-live" role="status" aria-live="polite" aria-atomic="true"></div>
    `
  }

  /** 缓存节点引用 + 绑定触发器/搜索/清空/虚拟列表事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.triggerEl = this.shadow.querySelector('.trigger')
    this.dropdown = this.shadow.querySelector('.dropdown')
    this.listbox = this.shadow.querySelector('.listbox')
    this.vlist = this.shadow.querySelector<OASVirtualList>('oas-virtual-list')
    // 列表可达性锚点（幂等补齐）：水合接管旧快照时模板不重建，id/aria-controls 由这里兜底
    this.listbox?.setAttribute('id', LISTBOX_ID)
    this.triggerEl?.setAttribute('aria-controls', LISTBOX_ID)
    // 播报通道：live region 必须先于内容变化就位（连接后才写入才播报），水合快照缺省时兜底创建
    this.ensureAnnouncer()
    this.watchTriggerName()
    // 移动端底部抽屉承载件：oas-close（下滑/backdrop/Esc）→ 同步收起
    this.sheetEl = this.shadow.querySelector<OASBottomSheet>('oas-bottom-sheet')
    this.sheetEl?.addEventListener('oas-close', () => this.requestOpen(false))

    this.shadow.querySelector<HTMLInputElement>('.search-input')?.addEventListener('input', (e) => {
      const v = (e.target as HTMLInputElement).value
      const searchInput = this.shadow.querySelector<HTMLInputElement>('.search-input')
      if (searchInput) searchInput.setAttribute('data-query', v)
      // remote 模式下过滤交给宿主：组件不本地过滤，只派发 oas-input 供宿主请求；
      // debounce > 0 时按窗口合并派发（默认 0 立即，不干扰现状；本地过滤不受影响）
      if (this.hasAttr('remote')) {
        if (this.inputTimer !== null) window.clearTimeout(this.inputTimer)
        const delay = this.inputDebounce()
        if (delay > 0) {
          this.inputTimer = window.setTimeout(() => {
            this.inputTimer = null
            // source: 'search' 标记搜索词事件——宿主（oas-form）不得把它当字段值回写
            this.emit('input', { value: v, source: 'search' })
          }, delay)
        } else {
          this.emit('input', { value: v, source: 'search' })
        }
      }
      // input-value 受控镜像：用户输入写回属性（DOM 为真相，宿主可监听/读取），
      // 属性变化经 update 重渲染；值未变化时这里兜底刷一次列表
      if (this.getAttribute('input-value') !== v) this.setAttribute('input-value', v)
      else this.renderListbox()
      this.emit('input-value-change', { value: v })
    })
    this.shadow
      .querySelector<HTMLInputElement>('.search-input')
      ?.addEventListener('keydown', (e: KeyboardEvent) => this.handleSearchKey(e))
    this.shadow.querySelector<HTMLButtonElement>('.clear-btn')?.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation()
      this.clearValue()
    })
    // 清空钮在 Tab 序内（role=button 无原生键盘激活），Enter/Space 显式清空；不冒泡成 trigger 展开
    this.shadow.querySelector<HTMLElement>('.clear-btn')?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      e.stopPropagation()
      this.clearValue()
      // 清空后按钮隐藏（焦点目标消失）——把焦点交还 trigger，键盘用户不丢位置
      this.triggerEl?.focus()
    })

    this.triggerEl?.addEventListener('click', () => this.toggle())
    this.triggerEl?.addEventListener('keydown', (e: KeyboardEvent) => this.handleTriggerKey(e))
    // 焦点委托：焦点进入 vlist 选项行后，键盘事件从行内冒泡到 vlist（trigger 收不到）
    this.vlist?.addEventListener('keydown', (e: KeyboardEvent) => this.handleRowKey(e))
    // 焦点落在 vlist 选项行内即记为「持有列表焦点」，窗口重建/关闭时据此回填。
    // searchable 例外：焦点通道是搜索框（打字语义），行拿到焦点一律是误入——指针按下
    // tabindex=-1 的行会触发浏览器默认聚焦、抢走搜索框焦点，此后按键全落行上（交叉审）。
    // 这里把焦点还给搜索框且不建立委托态（行 mousedown 已 preventDefault，此处是兜底）。
    this.vlist?.addEventListener('focusin', (e: FocusEvent) => {
      if (this.hasAttr('searchable')) {
        // 仅「选项行被聚焦」需要还给搜索框（指针 mousedown 的默认聚焦路径）；
        // 视口本身是可聚焦滚动区（axe scrollable-region-focusable），焦点留在视口上
        // 才能继续 Tab 走出组件——对它做重定向会把 Tab 序困在搜索框
        const path = typeof e.composedPath === 'function' ? e.composedPath() : []
        const focused = (path[0] as Element | undefined) ?? (this.deepActiveElement() as Element | null)
        if (!focused?.classList?.contains('option')) return
        const input = this.panelQuery<HTMLInputElement>('.search-input')
        if (input) input.focus()
        return
      }
      this.rowFocusActive = true
    })
    // 窗口重建会销毁聚焦行：滚动重算后把焦点还给活动行
    this.vlist?.addEventListener('oas-scroll', () => this.restoreRowFocusSoon())
    // autofocus：原生 autofocus 不穿透 shadow，挂载后手动聚焦 trigger 一次（对齐 oas-input 转接 pattern）
    if (this.hasAttr('autofocus')) {
      queueMicrotask(() => this.triggerEl?.focus())
    }
    // 焦点事件：组件整体获得/失去焦点派发 oas-focus / oas-blur
    //（trigger↔搜索框↔chip 按钮的组件内转移不误报，离开组件才 blur）
    const wrapper = this.shadow.querySelector<HTMLElement>('.wrapper')
    wrapper?.addEventListener('focusin', () => {
      if (this.focusWithin) return
      this.focusWithin = true
      this.emit('focus')
    })
    wrapper?.addEventListener('focusout', (e: FocusEvent) => {
      if (!this.focusWithin) return
      // portal 感知：焦点移入 portaled 面板（宿主 shadow）时，真实浏览器把 relatedTarget
      // retarget 为宿主元素——命中即组件内转移；relatedTarget 为 null 的环境（happy-dom 不
      // retarget）用微任务复核 deepActiveElement（含 portal 爬链），仍在组件/面板内则不派发
      const related = e.relatedTarget
      if (
        (related instanceof Node && (wrapper.contains(related) || this.portalSession?.host.contains(related))) ||
        related === this.portalSession?.host
      ) {
        return
      }
      if (related === null) {
        queueMicrotask(() => {
          if (this.deepActiveElement()) return
          this.focusWithin = false
          this.emit('blur')
        })
        return
      }
      this.focusWithin = false
      this.emit('blur')
    })
    // 虚拟滚动：复用 oas-virtual-list 的窗口计算，把每个可见项渲染为选项行
    this.vlist?.addEventListener('oas-item', ((
      e: CustomEvent<{ index: number; item: Option; element: HTMLElement }>,
    ) => {
      const detail = e.detail
      if (detail && detail.item && detail.element) {
        this.createOptionRow(detail.item, detail.index, this.currentValues(), detail.element)
      }
    }) as EventListener)
    this.onCleanup(() => removeOutsideDismiss(this.handleOutsideClick))
    this.onCleanup(() => this.portalSession?.destroy())
    this.onCleanup(() => document.removeEventListener('keydown', this.handleDocTabKey, true))
    this.onCleanup(() => {
      if (this.inputTimer !== null) window.clearTimeout(this.inputTimer)
    })
    // 视口/指针形态变化（缩放/横竖屏/设备仿真）时重判定移动/PC 形态（不强刷）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
  }

  override disconnectedCallback(): void {
    // onReconnect 重挂的外点/Tab 监听无 cleanup 登记位（重连 → 再断连净泄漏：孤儿面板驻留 +
    // document 监听残留，detached 组件仍响应 Tab/点击）——幂等摘除（对齐 date-picker 同款）
    removeOutsideDismiss(this.handleOutsideClick)
    document.removeEventListener('keydown', this.handleDocTabKey, true)
    // vv 跟随摘除：断连期间可视带变化不再驱动断连面板重定位（幽灵全局监听族防线）
    this.releaseVvFollow()
    this.portalSession?.destroy()
    this.portalSession = null
    super.disconnectedCallback()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（trigger/dropdown/listbox 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.trigger')) return false
    if (!this.shadow.querySelector('.dropdown')) return false
    if (!this.shadow.querySelector('.listbox')) return false
    this.bind()
    return true
  }

  /**
   * 断开重连重绑（core onReconnect 钩子）：cleanup 已把触发器名称观察器摘掉，重连须重挂——
   * 否则外部 `<label for>` 后续改名不再刷新 listbox 名（只在 update/开合时补一次）。
   * 观察器实例由 watchTriggerName 复用（`if (!this.nameObserver)` 防重复创建，observe 幂等）。
   */
  protected override onReconnect(): void {
    this.watchTriggerName()
    // M-4 对齐：移动断点观察器重挂（bind 注册一次、cleanup dispose、重连不重挂——
    // 重连后缩放/横竖屏不再重判定形态；date-picker 同款先例；onCleanup 注册幂等）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
  }

  protected override update(): void {
    // 移动形态同步：coarse pointer（触屏）或窄视口（<768px）→ bottom-sheet 底部抽屉承载
    this.syncMobileMode()
    // 子元素通道观察器（重连后重建；options 属性显式时子元素被忽略，观察器空转无副作用）
    this.ensureChildObserver()
    // tabindex 委托（宿主属性转移到内部 trigger）
    this.syncTabindex()
    this.parseOptions()
    // form.reset 基线：初始渲染/受控写入（非用户交互的属性变化）跟随 value 属性刷新；
    // 用户交互置脏后基线冻结（与原生 dirty checkedness 同思路）
    if (!this.valueDirty) this.initialValue = this.currentValues()
    // size/status 镜像（size 就近读取 config-provider 注入，与全局密度联动）
    this.syncSizeStatus()
    // 下拉头尾插槽（header/footer template 克隆）
    this.syncDropdownChrome()
    // input-value 受控同步（先于列表渲染，预设查询词参与过滤）
    this.syncInputValue()
    // 内置文案走 locale registry（zh-CN 默认，setLocale 切换自动刷新）
    this.panelQuery<HTMLInputElement>('.search-input')?.setAttribute('aria-label', this.t('select.search'))
    this.renderListbox()
    this.syncTrigger()
    // 面板名跟随触发器名（label/placeholder/locale 变化随 update 刷新）
    this.syncListboxName()
    // 触发器前后缀/自定义图标 + 下方提示文案
    this.syncTriggerAffixes()
    this.syncHint()
    // reserve-width：触发器预留最宽选项宽（options/子元素变化随 update 自动重测）
    this.syncReserveWidth()
    // 原生表单数据 + 校验链同步（form-associated；无 name 时浏览器自动不提交）
    this.syncFormValue()
    this.syncValidity()
    // 展开态同步（初始 open 属性、展开中的属性变化重定位等）
    this.syncDropdown()
  }

  /**
   * tabindex 委托：宿主 tabindex 转移到内部 trigger（组合控件无原生 tabindex 通道）。
   * 宿主属性写完即移除——避免宿主 + trigger 双 Tab 停靠点；宿主再设任意值（含同值）
   * 会重新委托（幂等收敛）；非法整数值视为不参与 Tab 序（移除 trigger tabindex）。
   */
  private syncTabindex(): void {
    const raw = this.getAttribute('tabindex')
    if (raw !== null) {
      this.removeAttribute('tabindex')
      if (this.triggerEl) {
        const n = Number.parseInt(raw, 10)
        if (Number.isNaN(n)) this.triggerEl.removeAttribute('tabindex')
        else this.triggerEl.tabIndex = n
      }
    }
  }

  /**
   * input-value 受控同步（searchable 搜索框）：属性在场即为真相源——预设/外部更新
   * 同步进搜索框（含 data-query 查询镜像）并参与过滤；属性缺席走非受控内部状态。
   */
  private syncInputValue(): void {
    if (!this.hasAttribute('input-value')) return
    const v = this.getAttr('input-value', '')
    const input = this.panelQuery<HTMLInputElement>('.search-input')
    if (!input) return
    if (input.value !== v) input.value = v
    if (input.getAttribute('data-query') !== v) input.setAttribute('data-query', v)
  }

  /** show-arrow：默认显示下拉箭头；显式 "false" 关闭（suffix-icon 模板在场时优先替换） */
  private showArrowOn(): boolean {
    return this.getAttr('show-arrow', 'true') !== 'false'
  }

  /**
   * 触发器前后缀插槽与图标替换：
   * - template[slot="prefix"/"suffix"] 克隆进触发器前后缀容器（缺省隐藏）
   * - template[slot="suffix-icon"] 替换默认 chevron（展开旋转样式同容器生效）
   * - template[slot="clear-icon"] 替换清空按钮默认 × 图标
   * 注意：svg 元素无 hidden IDL 属性（SVGElement 无该通道），显隐一律走 attribute。
   */
  private syncTriggerAffixes(): void {
    const trigger = this.triggerEl
    if (!trigger) return
    this.fillAffix('.prefix', 'prefix')
    this.fillAffix('.suffix', 'suffix')
    const iconBox = trigger.querySelector<HTMLElement>('.suffix-icon')
    const chevron = trigger.querySelector('.chevron')
    if (iconBox && chevron) {
      const tpl = this.querySelector('template[slot="suffix-icon"]')
      if (tpl instanceof HTMLTemplateElement) {
        iconBox.innerHTML = ''
        iconBox.appendChild(cloneSlotContent(tpl))
        iconBox.hidden = false
        chevron.setAttribute('hidden', '')
      } else {
        iconBox.innerHTML = ''
        iconBox.hidden = true
        chevron.toggleAttribute('hidden', !this.showArrowOn())
      }
    }
    const clearBtn = this.shadow.querySelector<HTMLElement>('.clear-btn')
    const clearSvg = clearBtn?.querySelector('svg')
    const clearBox = clearBtn?.querySelector<HTMLElement>('.clear-icon')
    if (clearBtn && clearSvg && clearBox) {
      const tpl = this.querySelector('template[slot="clear-icon"]')
      if (tpl instanceof HTMLTemplateElement) {
        clearBox.innerHTML = ''
        clearBox.appendChild(cloneSlotContent(tpl))
        clearBox.hidden = false
        clearSvg.setAttribute('hidden', '')
      } else {
        clearBox.innerHTML = ''
        clearBox.hidden = true
        clearSvg.removeAttribute('hidden')
      }
    }
  }

  /** 前后缀插槽容器：有 template[slot] 则克隆填充并显示，否则清空隐藏 */
  private fillAffix(selector: string, slot: string): void {
    const el = this.triggerEl?.querySelector<HTMLElement>(selector)
    if (!el) return
    const tpl = this.querySelector(`template[slot="${slot}"]`)
    if (tpl instanceof HTMLTemplateElement) {
      el.innerHTML = ''
      el.appendChild(cloneSlotContent(tpl))
      el.hidden = false
    } else {
      el.innerHTML = ''
      el.hidden = true
    }
  }

  /** hint：触发器下方提示文案（aria-describedby 关联，读屏可达），空值隐藏 */
  private syncHint(): void {
    const hint = this.shadow.querySelector<HTMLElement>('.hint')
    if (!hint) return
    const text = this.getAttr('hint', '')
    hint.textContent = text
    hint.hidden = text === ''
    if (!this.triggerEl) return
    if (text) this.triggerEl.setAttribute('aria-describedby', 'oas-select-hint')
    else this.triggerEl.removeAttribute('aria-describedby')
  }

  // ===== reserve-width：触发器预留最宽选项（切值不抖） =====

  /**
   * 测最宽选项 label + placeholder 文本宽，经 `--oas-select-reserve` 变量锁宿主
   * min-width（opt-in `reserve-width`；与 auto-width 组合最典型——宽度随内容收缩后
   * 由预留值托底，切换选中值不抖）。文本量测走 shared 三级降级（canvas → 离屏 span
   * → 估算），options/子元素变化经 update 自动重测；带 Option.icon / dot / avatarText
   * 首元素的选项额外补首元素宽 + 行 gap，避免首元素进入选中态后触发器变宽。文本宽为近似值（触发器 chrome
   * 余量经 --oas-select-reserve-pad 开口调整），目标是「切换不抖」而非像素级排版。
   */
  private syncReserveWidth(): void {
    if (!this.hasAttr('reserve-width')) {
      if (this.style.getPropertyValue('--oas-select-reserve') !== '') {
        this.style.removeProperty('--oas-select-reserve')
      }
      return
    }
    const texts = this._options.map((o) => o.label)
    const placeholder = this.getAttr('placeholder', this.t('select.placeholder'))
    if (placeholder) texts.push(placeholder)
    const cs = getComputedStyle(this)
    const w = measureMaxTextWidth(texts, { fontSize: cs.fontSize, fontFamily: cs.fontFamily })
    // 带 leading 首元素（icon / dot / avatarText）的选项额外补一个首元素宽 + 行 gap，
    // 避免首元素进入选中态后触发器变宽
    const hasIcon = this._options.some(
      (o) => (typeof o.icon === 'string' && o.icon !== '') || o.dot !== undefined || o.avatarText !== undefined,
    )
    const iconAllowance = hasIcon ? (Number.parseFloat(cs.fontSize) || 16) + 4 : 0
    if (w <= 0 && !hasIcon) {
      // 无可计量测文本（无选项且无 placeholder）：无预留，写 0 不占宿主盒
      this.style.setProperty('--oas-select-reserve', '0px')
      return
    }
    const pad = cssVarPx(this, '--oas-select-reserve-pad', 46)
    this.style.setProperty('--oas-select-reserve', `${Math.ceil(w + pad + iconAllowance)}px`)
  }

  /** 移动形态判定：触屏（coarse pointer）或窄视口（<768px）→ 下拉由 bottom-sheet 底部抽屉承载 */
  /**
   * 面板内后代查询（双位置）：面板默认 portal 到 body 级宿主 shadow——运行期重查询面板后代
   * （搜索框 / create 行 / listbox 等）须先查组件 shadow、落空再查 portal 宿主 shadow。
   * 连接期一次性捕获的引用（dropdown/listbox/vlist）不受影响（节点身份随搬移保留）。
   */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  /**
   * portal 开关（**默认开启**）：`portal="off"`（大小写不敏感）回退原位——打开时
   * 面板 portal 到 body 级宿主，规避 transform / filter / backdrop-filter / contain 祖先的
   * fixed 包含块捕获。缺省（含空/非法值）原位（与旧版行为一致）。
   *
   * 为什么默认不翻转：portal 侧尚有三类待消解副作用——① 宿主状态属性镜像（`:host([data-size])`
   * 等规则在 portal shadow 不命中）；② direction / font / color 等继承排版上下文需快照转发；
   * ③ `aria-activedescendant` 跨 shadow 断链（NVDA 不解析，读屏播报需改通道）。三项收口前
   * 默认保持原位（见 demands T9 成熟清单）；现在启用 portal 的宿主接受这些已知边界。
   */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * portal 会话同步（open 分支末尾调用）：桌面形态 + portal 开 → 面板移入 body 级宿主
   * （fixed 视口坐标系不变，positionDropdown 的坐标照用）；移动形态（bottom-sheet 静态承载）、
   * portal 关、面板关闭 → 拆会话面板回 shadow。已挂会话时仅刷新变量转发（宿主变量/主题变化跟新）。
   * alreadyOpen：调用时面板是否已处于展开态（syncDropdown 的 wasOpen）——开态中途动态切
   * portal（属性翻转）会在此迁移承载形态，跨 shadow 后 activedescendant IDREF 悬空、播报
   * 形态改变，需按最终形态补同步（首次展开的通道裁决仍由开分支 wasOpen 门控统一收口，
   * 这里不抢跑——activeIndex 尚未由开分支重算，抢跑会用旧高亮项抢播）。
   */
  private syncPortalSession(alreadyOpen = false): void {
    const want = this.openState && !this.isMobileSheet() && this.portalOn()
    if (!want) {
      if (!this.portalSession) return
      this.portalSession.destroy()
      this.portalSession = null
      this.resyncCrossShadowA11y(alreadyOpen)
      return
    }
    if (!this.dropdown) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(this.dropdown)) {
        this.portalSession.forwardVars()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    this.portalSession = mountOverlayPortal({
      component: 'select',
      style: STYLE,
      panel: this.dropdown,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      // 桥接后 slot 节点在宿主侧的后续增删转发回组件同步（owner 观察器看不到宿主侧）
      onHostMutation: () => this.update(),
      // 宿主状态镜像（:host([data-size]) 类规则前提）+ 继承排版上下文（direction/font/color）
      mirrorHostAttrs: ['data-size', 'data-variant', 'data-invalid', 'data-mobile-sheet'],
      inheritContext: true,
    })
    this.resyncCrossShadowA11y(alreadyOpen)
  }

  /**
   * 开态中途跨 shadow 迁移后的读屏通道补同步（仅面板已展开的迁移会跑；首开/收起由
   * syncDropdown 分支收尾统一裁决）：面板跨树后 IDREF 悬空须移除、回同树后恢复；
   * live 播报形态随迁移重算（跨树补播、回同树由同文案早退保持稳定）。
   */
  private resyncCrossShadowA11y(alreadyOpen: boolean): void {
    if (!alreadyOpen || !this.openState) return
    this.syncAriaActiveDescendant()
    this.syncOpenAnnouncement()
  }

  private isMobileSheet(): boolean {
    if (typeof window === 'undefined') return false
    if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) return true
    return window.innerWidth < 768
  }

  /** 移动形态同步：移动端 bottom-sheet 去 passive 变容器、宿主打 data-mobile-sheet（dropdown 静态化）；PC 恢复 passive */
  private syncMobileMode(): void {
    const mobile = this.isMobileSheet()
    this.toggleAttribute('data-mobile-sheet', mobile)
    this.sheetEl?.toggleAttribute('passive', !mobile)
  }

  /** 移动/PC 形态切换时重同步：重判定形态 + 展开态重排承载方式（syncDropdown 的 PC 分支自带 positionDropdown） */
  private resyncMobileMode(): void {
    this.syncMobileMode()
    this.syncDropdown()
  }

  /** 冻结：注入禁用或只读（展开/清空一律不可写） */
  private isFrozen(): boolean {
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  private toggle(): void {
    if (this.isFrozen()) return
    this.requestOpen(!this.openState)
  }

  /**
   * 展开/收起请求（trigger 点击/键盘/外部点击/选中收起的统一入口）。
   * 非受控：直接应用并派发 oas-open-change；受控（open 属性在场）：只派发事件不强制写回——
   * 视觉由 open 属性决定，宿主监听事件决定是否增删属性。
   */
  private requestOpen(next: boolean): void {
    if (this.hasAttribute('open')) {
      this.emit('open-change', { open: next })
      return
    }
    this.openState = next
    this.syncDropdown()
    this.emit('open-change', { open: next })
  }

  private syncDropdown(): void {
    if (!this.dropdown || !this.triggerEl) return
    const wasOpen = this.dropdown.classList.contains('open')
    this.dropdown.classList.toggle('open', this.openState)
    this.triggerEl.setAttribute('aria-expanded', String(this.openState))
    // portal 会话先于聚焦：searchable 展开聚焦搜索框必须在面板进入最终宿主之后，
    // 否则搬移跨 shadow 再次丢焦点（C-1 根因——聚焦被搬移作废）
    this.syncPortalSession(wasOpen)
    // 开合切换重同步面板名：axe 交互态审计在展开后才扫 listbox
    this.syncListboxName()
    const searchInput = this.panelQuery<HTMLInputElement>('.search-input')
    if (searchInput) {
      searchInput.hidden = !this.hasAttr('searchable')
      // 仅「收起→展开」瞬间聚焦搜索框；展开中的属性变化重同步不抢焦点
      if (this.openState && !wasOpen && this.hasAttr('searchable')) {
        searchInput.focus()
      }
    }
    const mobile = this.isMobileSheet()
    if (this.openState) {
      addOutsideDismiss(this.handleOutsideClick)
      // Safari/WebKit 键盘可达兜底：点击按钮不移动焦点（macOS 平台惯例），面板打开后
      // 焦点仍在 body——trigger/面板 keydown 通道全部收不到，Tab 后面板悬空不收（Esc 同样）。
      // document 级 capture 补听 Tab（body 上的 keydown 不冒泡到组件，capture 才能在
      // document 层先看到）；摘除与外点关闭同生命周期（见下方 else 分支）。
      document.addEventListener('keydown', this.handleDocTabKey, true)
      // 移动形态：bottom-sheet 承载容器（设置 open 展开底部抽屉）；PC 形态：computePosition 锚定 trigger
      if (mobile) {
        this.sheetEl?.setAttribute('open', '')
      } else {
        this.sheetEl?.removeAttribute('open')
        this.positionDropdown()
      }
      // 展开时重读下拉高度变量（宿主改 --oas-select-dropdown-height 后无需触发属性变化，重开即生效）
      this.vlist?.setAttribute('height', String(this.dropdownHeight()))
      if (!wasOpen) {
        // default-active-first-option：展开高亮首个可见项（缺省高亮当前选中项）
        if (this.hasAttr('default-active-first-option')) {
          this.activeIndex = 0
        } else {
          const current = this.currentValues()
          const idx = current.length > 0 ? this.visibleOptions().findIndex((o) => o.value === current[0]) : 0
          this.activeIndex = Math.max(idx, 0)
        }
        this.scrollActiveIntoView()
        this.syncActive()
        // 展开即告知当前高亮项——通道分形态由 syncActiveAnnouncement 裁决（防双播）：
        // 非 searchable 虚拟 → 焦点入活动行（AT 读焦点，成功不播报）；searchable 跨 shadow
        // 与非 searchable portal → live region 播报；原位同树 → activedescendant 可读不播报。
        // wasOpen 门控天然每展开周期一次；异步选项晚于展开（loading→数据）时本分支播不出
        // （列表空），由 renderListbox 收尾的 syncOpenAnnouncement 刷新补上
        const rowFocused = this.syncActiveSpeech()
        this.syncActiveAnnouncement(rowFocused)
      }
    } else {
      this.sheetEl?.removeAttribute('open')
      removeOutsideDismiss(this.handleOutsideClick)
      this.syncPortalSession()
      // 兜底监听随面板关闭摘除（与外点关闭完全同生命周期）
      document.removeEventListener('keydown', this.handleDocTabKey, true)
      this.syncAriaActiveDescendant()
      // 焦点委托在虚拟选项行时关闭面板：行随窗口/面板销毁，焦点必须回触发器（否则掉到 body）
      if (this.rowFocusActive) {
        this.rowFocusActive = false
        if (this.focusInsideRows()) this.triggerEl?.focus()
      }
      // 播报周期随面板收起结束：作废在途写回微任务 + 同步清空播报器——面板已关，任何写回
      // 都是幽灵播报（对齐 tree-select 同名收尾）
      this.clearAnnouncement()
    }
    // 可视视口跟随定态收尾（幂等）：PC 展开态订阅，其余形态摘除
    this.syncVvFollow()
  }

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    // 面板 portal 到 body 级宿主后，面板/宿主在 path 中但不在 this 与 shadow 内——按「组件内」判定
    const inPortal = this.portalSession
      ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
      : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.requestOpen(false)
    }
  }

  /**
   * document 级 Tab / Esc 兜底（capture，仅展开态挂载、关闭即摘）：
   * - Tab = 焦点在组件外时收面板并放行导航（Safari 点击不聚焦的降级形态）；
   * - Esc = WebKit 点击未聚焦（焦点落 body）时消费并关闭还焦，焦点在组件内交本地
   *   通道处置（不双通道重复关闭）；capture 阶段消费，阻断穿透到底层 modal/drawer；
   *   IME 组合期 Esc 交还输入法（对齐本地 Esc 分支）；受控 open 时只派发指令，
   *   面板收起依赖宿主响应 oas-open-change（Esc 已消费，veto 对齐 drawer/popover 先例）。
   */
  private handleDocTabKey = (e: KeyboardEvent): void => {
    // 判定用 composedPath（而非 e.target + contains）：嵌套 shadow 场景 target 会 retarget
    // 到外层宿主导致误判「组件外」，与 handleOutsideClick 同款写法
    const path = e.composedPath()
    // Esc capture 补听（WebKit/Safari 平台惯例：鼠标点击 <button> 不移动焦点——展开后焦点
    // 仍在 body，trigger/搜索/行三条本地 keydown 通道全部收不到，与本函数 Tab 补听同源）。
    // 焦点在组件外且面板仍开只可能来自点击自身 trigger（外点已被 outside-dismiss 收面板）：
    // capture 阶段消费（preventDefault + stopPropagation，阻断冒泡到 document 冒泡层的
    // overlay-stack，防穿透关掉底层 modal）+ 关闭 + 焦点归还 trigger（与本地 Esc 路径一致）。
    // 焦点在组件内/自身面板内交本地通道处置（不双通道重复关闭）。IME 组合期 Esc 用于取消
    // 组词，不关不消费（对齐本地 Esc 分支）。受控 open 时 requestOpen 只派发事件，面板收起
    // 依赖宿主响应 oas-open-change（Esc 已消费，对齐 drawer/popover veto 先例）。
    if (e.key === 'Escape') {
      if (isImeKeyEvent(e)) return
      if (e.defaultPrevented) return
      if (path.includes(this) || (this.dropdown && path.includes(this.dropdown))) return
      if (!this.openState) return
      // 仅接管「焦点悬空在 body/documentElement」的 WebKit 点击未聚焦形态；
      // 焦点已被上层浮层/其他可聚焦元素接管（如后开的 modal B）时放行，交由 overlay-stack / 宿主处理
      const active = document.activeElement
      if (active && active !== document.body && active !== document.documentElement) return
      e.preventDefault()
      e.stopPropagation()
      this.requestOpen(false)
      this.triggerEl?.focus()
      return
    }
    if (e.key !== 'Tab') return
    // 修饰键组合（切标签页等）非「离开面板」意图，不收面板
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (path.includes(this) || (this.dropdown && path.includes(this.dropdown))) return
    this.requestOpen(false)
  }

  /**
   * fixed 定位：宽度对齐 trigger（同 combobox），左缘对齐 trigger 左缘（bottom-start/top-start）。
   * placement：auto（默认）= 下方优先 + 空间不足自动翻转（现状行为）；
   * top / bottom = 强制方向不翻转不避让（宿主显式指定时尊重声明，可能溢出视口）。
   */
  private positionDropdown(): void {
    if (!this.dropdown || !this.triggerEl) return
    const anchorRect = this.triggerEl.getBoundingClientRect()
    // 先按 trigger 宽度撑开面板，再测量/定位：dropdown 是 auto 宽度（固有宽度=选项文字宽，远小于
    // trigger），若在撑开前测量，对齐会按塌缩宽度算 left → 首次展开偏右；再次展开因内联宽度仍在才对齐。
    // min-width 而非 width：面板 ≥ trigger 宽，同时随最长选项增宽——chip 变体 trigger 按内容收缩
    // （远窄于选项文案），width=trigger 宽会让选项文字换行（pm 详情抽屉实测）
    this.dropdown.style.minWidth = `${anchorRect.width}px`
    const panelRect = this.dropdown.getBoundingClientRect()
    const raw = this.getAttr('placement', 'auto')
    const forced = raw === 'top' || raw === 'bottom'
    const { top, left } = computePosition(
      anchorRect,
      panelRect,
      (forced ? `${raw}-start` : 'bottom-start') as Placement,
      getViewportRect(),
      8,
      !forced,
      { direction: resolveDirection(this) },
    )
    this.dropdown.style.top = `${top}px`
    this.dropdown.style.left = `${left}px`
  }

  /** vv 跟随的 rAF 句柄（null = 无挂起重定位） */
  private vvRaf: number | null = null

  /** 视口/祖先滚动/窗口缩放变化（vv 事件 + window scroll/resize）→ rAF 节流重定位 */
  private onVvChange = (): void => {
    if (typeof window === 'undefined') return
    if (this.vvRaf != null) cancelAnimationFrame(this.vvRaf)
    this.vvRaf = requestAnimationFrame(() => {
      this.vvRaf = null
      // 关闭 / 移动形态（bottom-sheet 承载，面板静态内嵌无 fixed 定位）不重定位
      if (!this.openState || this.isMobileSheet()) return
      this.positionDropdown()
    })
  }

  /**
   * 可视视口 + 祖先滚动跟随定态（幂等）：PC 展开态订阅 vv resize/scroll（软键盘弹出/收起把可视带在
   * 布局视口内推移时不触发窗口 scroll/resize——iOS offset 型键盘，fixed 面板必须据此重定位
   * 贴合可视带）+ window scroll（capture 捕获任何可滚动祖先——portal 面板 fixed 定位不随
   * overflow 容器滚动，祖先容器滚动时按 trigger 新 rect 重算，否则脱锚）/ window resize。
   * window 段的挂接不依赖 visualViewport 存在（无 vv 环境同样要跟随）；关闭或移动形态摘除。
   * syncDropdown 两个分支收尾统一调用（重连路径经 update → syncDropdown 恢复）。
   */
  private syncVvFollow(): void {
    if (!this.openState || this.isMobileSheet()) {
      this.releaseVvFollow()
      return
    }
    window.addEventListener('scroll', this.onVvChange, { capture: true, passive: true })
    window.addEventListener('resize', this.onVvChange)
    const vv = typeof window === 'undefined' ? null : window.visualViewport
    if (!vv) return
    vv.addEventListener('resize', this.onVvChange)
    vv.addEventListener('scroll', this.onVvChange)
  }

  /** 摘除 vv + window 跟随并清挂起重定位（关闭 / 移动形态 / 断连统一走这里，幂等） */
  private releaseVvFollow(): void {
    const vv = typeof window === 'undefined' ? null : window.visualViewport
    window.removeEventListener('scroll', this.onVvChange, { capture: true })
    window.removeEventListener('resize', this.onVvChange)
    vv?.removeEventListener('resize', this.onVvChange)
    vv?.removeEventListener('scroll', this.onVvChange)
    if (this.vvRaf != null) {
      cancelAnimationFrame(this.vvRaf)
      this.vvRaf = null
    }
  }

  /** trigger 键盘：Esc 关闭；关闭态 Enter/Space/↑/↓ 展开（readonly 拦截）；展开态 ↑/↓ 移动、Enter 选中 */
  private handleTriggerKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    if (e.key === 'Tab') {
      // 展开态 Tab（trigger 本体/清空钮/chip 上同规）：先收面板再放行（不 preventDefault）——
      // 浏览器在默认行为里计算 Tab 目标时面板区已不可见，原生顺序导航落到面板外下一可聚焦
      // 元素（Shift+Tab 反向同理）。清空钮/chip 的早退豁免只适用于 Enter/Space 触发原生按钮
      // 行为，Tab 必须先走收面板。受控 open 时 requestOpen 只派发事件，面板收起依赖宿主响应
      // oas-open-change（与 Esc/外点同口径）。关闭态无面板可收，不派发事件（幂等放行）。
      if (this.openState) this.requestOpen(false)
      return
    }
    // 焦点在 trigger 内嵌按钮（清空/移除 chip）时不响应，交给按钮原生行为
    if ((e.target as Element).closest('.clear-btn, .chip button')) return
    if (e.key === 'Escape') {
      // 开态才消费：真实收起面板（preventDefault + stopPropagation，事件不再传给底层
      // modal/drawer）；关闭态不吞 Esc、不派发事件（Esc 继续传给底层浮层）
      if (!this.openState) return
      e.preventDefault()
      e.stopPropagation()
      this.requestOpen(false)
    } else if (!this.openState) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (this.hasAttr('readonly')) return
        this.requestOpen(true)
      }
    } else {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        this.moveActive(e.key)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        this.moveActive(e.key)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        this.selectActive()
      }
    }
  }

  /** 搜索框键盘：↑/↓ 移动、Enter 选中、Esc 关闭并还焦 trigger、Tab 收面板还焦 trigger */
  private handleSearchKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      // IME 组合期的 Esc 用于取消组词，不关面板不还焦（对齐下方 Tab 分支与 cascader 先例）
      if (isImeKeyEvent(e)) return
      // 开态才消费（真实收起即 preventDefault + stopPropagation，不传给底层 modal/drawer）；
      // 关闭态不吞 Esc
      if (!this.openState) return
      e.preventDefault()
      e.stopPropagation()
      this.requestOpen(false)
      this.triggerEl?.focus()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      this.moveActive(e.key)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      this.moveActive(e.key)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      this.selectActive()
    } else if (e.key === 'Tab') {
      // 打开态 Tab：先收面板 + 焦点还 trigger，不 preventDefault——搜索框随面板 display:none
      // 隐藏，不把焦点还回 trigger，浏览器会以 display:none 内节点为起点算 Tab 目标而落 body；
      // 还焦后浏览器从 trigger 起算下一可聚焦元素（Shift+Tab 反向同理）。IME 组合期交还输入法。
      if (!isImeKeyEvent(e)) {
        this.requestOpen(false)
        this.triggerEl?.focus()
      }
    }
  }

  /**
   * 虚拟列表行键盘（焦点委托）：焦点在 vlist 选项行时，事件经 vlist 冒泡到这里
   * （trigger 的 keydown 收不到）。语义与 handleTriggerKey 展开态分支一致，
   * 另补 Esc/Tab 的「关闭 + 焦点回触发器」——行会随面板/窗口销毁，不能把焦点留死在里面。
   */
  private handleRowKey(e: KeyboardEvent): void {
    if (this.injectDisabled() || this.isFrozen()) return
    // 系统/浏览器级组合键（Ctrl+↓ 等）不劫持
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      this.moveActive(e.key)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      this.selectActive()
    } else if (e.key === 'Escape') {
      // 开态才消费（真实收起即 preventDefault + stopPropagation，不传给底层 modal/drawer）
      if (!this.openState) return
      e.preventDefault()
      e.stopPropagation()
      this.requestOpen(false)
      this.triggerEl?.focus()
    } else if (e.key === ' ') {
      // 行上 Space 与 Enter 同义：选中当前活动行（单选选中后收起，多选 toggle 保持
      // 展开连续挑选，行为完全对齐行上 Enter）——契约统一。此前仅拦默认滚动
      // 不选中，行上选中语义统一收敛到 Enter/Space 两键。
      e.preventDefault()
      this.selectActive()
    } else if (e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
      // 本组件行导航契约只支持 ↑/↓（见 moveActive 注释），这四键不做跳转；
      // 同时拦掉默认滚动，防止「按了没反应但视口跳了」的错觉
      e.preventDefault()
    } else if (e.key === 'Tab') {
      // 不 preventDefault：收起面板并把焦点交还触发器后，顺序导航从触发器继续
      this.requestOpen(false)
      this.triggerEl?.focus()
    }
  }

  /** 可导航行数：可见选项 +（allow-create 无匹配时的「创建」行） */
  private navigableCount(): number {
    return this.visibleOptions().length + (this.createVisible ? 1 : 0)
  }

  /**
   * 移动高亮：增量同步（不重建 DOM）——虚拟滚动下重建会打断窗口渲染，
   * 改走 scrollActiveIntoView + syncActive（class / aria-activedescendant / 选中态）。
   * 键序解析 / 回绕由 shared/listbox 内核承担（本组只支持上下方向键，无 Home/End）。
   */
  private moveActive(key: string): void {
    const next = resolveRovingMove(key, {
      count: this.navigableCount(),
      current: this.activeIndex,
      keys: ['ArrowDown', 'ArrowUp'],
    })
    if (next === null) return
    this.activeIndex = next
    this.scrollActiveIntoView()
    this.syncActive()
    // 焦点委托与播报裁决（防双播）：焦点通道成功即由 AT 读焦点，失败才走 live region 兜底
    const rowFocused = this.syncActiveSpeech()
    this.syncActiveAnnouncement(rowFocused)
  }

  // ===== 虚拟模式活动项读屏通道（activedescendant 跨 shadow 不被 AT 解析） =====

  /** 虚拟列表是否正在承载可见选项（loading/空态/分组回退时 vlist 隐藏，不需要跨树通道） */
  private virtualActive(): boolean {
    return isVirtualListCarrying(this.openState, this.hasAttr('virtual'), this.vlist)
  }

  /**
   * 活动项变更后的读屏通道（分形态双通道）：
   * - 无文本输入：把真实焦点移入 vlist 选项行（roving focus 跨 shadow，AT 对焦点元素必可读；
   *   无打字需求，焦点离开触发器无代价）
   * - 需打字（searchable）：焦点必须留在搜索框，活动项播报由 syncActiveAnnouncement 统一裁决
   *
   * 非虚拟模式不走这里——activedescendant 与触发器同树，AT 本就解析得到。
   * 返回焦点委托是否成功（供 syncActiveAnnouncement 决定是否需要 live region 兜底）。
   */
  private syncActiveSpeech(): boolean {
    if (!this.virtualActive() || this.hasAttr('searchable')) return false
    return this.focusActiveRow()
  }

  /**
   * 活动项播报通道总入口（防真实读屏双播：焦点朗读与 live 播报二选一）：
   * - searchable + 跨 shadow（虚拟承载 / portal）：焦点必须留搜索框打字，live region 是唯一活动项通道
   * - searchable + 原位同树：activedescendant 同 shadow 可解析，不播报
   * - 非 searchable + portal（非虚拟承载）：焦点留触发器，选项行在 body 宿主 shadow，跨 shadow 需播报
   * - 非 searchable 虚拟原位：roving focus 承担朗读（AT 读焦点元素），委托成功不播报防双播；
   *   委托失败（活动行不在渲染窗口等）时 live region 兜底，不留静默死键
   * - 原位同树非虚拟：activedescendant 同树可解析，不进任何 live 分支
   */
  private syncActiveAnnouncement(rowFocused: boolean): void {
    if (!this.openState) return
    if (this.hasAttr('searchable')) {
      if (this.virtualActive() || this.portalSession) this.announceActiveInVirtual()
      return
    }
    if (this.virtualActive()) {
      if (!rowFocused) this.announceActiveInVirtual()
      return
    }
    if (this.portalSession) this.announceActiveInVirtual()
  }

  /** 虚拟列表里 data-index 对应的选项行（行在 vlist shadow 内，open shadow 可跨根查询） */
  private vlistRowAt(index: number): HTMLElement | null {
    const vroot = this.vlist?.shadowRoot
    if (!vroot) return null
    return vroot.querySelector<HTMLElement>(`.option[data-index="${index}"]`)
  }

  /** 焦点移入活动行（scroll 已由 scrollActiveIntoView 处理，聚焦不再触发滚动） */
  private focusActiveRow(): boolean {
    // searchable：焦点通道是搜索框，任何时候都不把焦点挪进行（打字语义优先，见 bind 的 focusin 分流）
    if (this.hasAttr('searchable')) return false
    const row = this.vlistRowAt(this.activeIndex)
    if (!row) return false
    this.rowFocusActive = true
    row.focus({ preventScroll: true })
    return true
  }

  /**
   * 窗口重建（滚动越界/数据变化）会销毁当前聚焦行，焦点掉出列表：把焦点还给活动行。
   * 只在「焦点本来就在行内」的委托态生效，且等一微任务——重建在 vlist 内部同步完成，
   * 新行此刻才挂回文档。
   */
  private restoreRowFocusSoon(): void {
    // searchable：焦点通道是搜索框——运行时翻转 searchable 后遗留的委托标记在这里清掉，
    // 否则下面的「回填失败」会把焦点从搜索框拉回触发器（记录项的廉价自愈）
    if (this.hasAttr('searchable')) {
      this.rowFocusActive = false
      return
    }
    if (!this.rowFocusActive || !this.virtualActive() || this.rowFocusRestoreQueued) return
    this.rowFocusRestoreQueued = true
    queueMicrotask(() => {
      this.rowFocusRestoreQueued = false
      if (!this.rowFocusActive || !this.virtualActive()) return
      if (this.focusInsideRows()) return
      // 焦点在面板内但不在选项行（header/footer 插槽的可聚焦元素被点击/Tab 到达）——
      // 尊重用户焦点，不回填（复审 Minor 1：旧行销毁不应把焦点从插槽元素拽回列表）。
      // 双通道判定：deepActiveElement 拿 shadow 内真实焦点（插槽元素 retarget 到 slot），
      // document.activeElement 兜底 light DOM 插槽子元素（happy-dom/浏览器 retarget 差异）
      const inPanel = (n: Element | null): boolean =>
        !!n && n !== this && n !== this.triggerEl && (this.dropdown?.contains(n) === true || this.contains(n))
      if (inPanel(this.deepActiveElement()) || inPanel(this.ownerDocument.activeElement)) return
      if (this.focusActiveRow()) return
      // 活动行被滚出窗口（鼠标滚轮等）时行已不存在：焦点回触发器——面板保持展开、
      // Esc 仍可关闭。下一次方向键经 scrollActiveIntoView（vlist.scrollToIndex，窗口同步重建）
      // 先把活动行带回窗口再聚焦，不会出现「按键静默无反应」的死键（交叉审）
      this.rowFocusActive = false
      this.triggerEl?.focus()
    })
  }

  /** 穿透 shadow 的活动元素（happy-dom 无焦点时读取 shadow.activeElement 会抛错，浏览器不受影响） */
  private deepActiveElement(): Element | null {
    try {
      let el: Element | null = this.shadow.activeElement
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
      // portal 链：焦点在 body 级 portal 宿主 shadow 内时 activeElement retarget 到宿主元素，
      // 从宿主 shadow 继续下钻（面板移出本 shadow 后，本链够不到 portal 侧）
      if (el === null && this.portalSession && this.ownerDocument.activeElement === this.portalSession.host) {
        el = this.portalSession.host.shadowRoot?.activeElement ?? null
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement
      }
      return el
    } catch {
      return null
    }
  }

  /** 焦点是否仍在 vlist 选项行内（行可能已被重建移除，isConnected 兜底） */
  private focusInsideRows(): boolean {
    const el = this.deepActiveElement()
    if (!el || !el.isConnected) return false
    return el.getRootNode() === this.vlist?.shadowRoot
  }

  /**
   * 跨 shadow 形态的活动项播报（门槛内置，播报成功返回 true）：
   * portal 态面板与触发器异树、虚拟承载行恒渲染在 vlist 内层 shadow——两种形态
   * activedescendant IDREF 都不被 AT 解析，活动项文本统一写 live region（「选项文本，N 之 M」）；
   * 原位同树非虚拟走 activedescendant（同 shadow 可解析），守卫直接跳过不重复播报。
   * loading / 空态无实际选项行时不播（IDREF 侧由 syncAriaActiveDescendant 的行存在性门控对应）。
   * 对齐 combobox/auto-complete 同名门槛。
   */
  private announceActiveInVirtual(): boolean {
    if (!this.virtualActive() && !this.portalSession) return false
    const next = this.activeAnnounceText()
    if (!next) return false
    this.writeAnnouncement(next)
    return true
  }

  /**
   * 当前活动项的播报文案（含创建行）：allow-create 无匹配时活动项可指向「创建 xxx」行——
   * 该行不在 visibleOptions 里（按 label 生成文案需读 i18n select.create），缺失分支曾静默
   * （visibleOptions[activeIndex] 越界 → 不播/清空，读屏不知道高亮落在创建行）。
   * 计数口径含创建行（与 navigableCount 一致）；index 按创建行的实际行位（可见序末行）取值，
   * 不直接用 activeIndex（过滤收缩后残留的越界 activeIndex 不落进播报口径）。
   */
  private activeAnnounceText(): string {
    const visible = this.visibleOptions()
    if (this.createVisible && this.activeIndex >= visible.length) {
      const label = this.t('select.create', { label: this.createLabel })
      return this.t('option.announce', { label, index: visible.length + 1, total: visible.length + 1 })
    }
    const option = visible[this.activeIndex]
    return option
      ? this.t('option.announce', { label: option.label, index: this.activeIndex + 1, total: visible.length })
      : ''
  }

  /**
   * 开态播报刷新：过滤重置 / 选项收缩 / 列表重渲染导致当前高亮项口径变化时，同步刷新
   * live region（残留旧项文案会让读屏用户听到已不存在的选项）；列表清空（过滤无匹配 /
   * loading / 异步清空）时清空播报防残留。仅在 live region 播报形态生效——非 searchable
   * 虚拟由 roving focus 承担朗读（AT 读焦点元素，portal 与否都成立：portal 下
   * focusActiveRow 照样把真实焦点委托进 vlist 行），焦点委托生效（rowFocusActive）时
   * 整个形态跳过防双播并顺手清掉残留 live 文案；仅委托失败（活动行不在窗口等）才落到
   * live 兜底。高亮项口径未变（文案相同）时跳过，避免无关属性 update 引发重复播报。
   */
  private syncOpenAnnouncement(): void {
    if (!this.openState) return
    if (!this.hasAttr('searchable') && this.virtualActive() && this.rowFocusActive) {
      this.clearAnnouncement()
      return
    }
    const live = this.ensureAnnouncer()
    // 通道失活早退须「无在途写回」：同文案清空的写回微任务在途时（列表恰好同步清空、
    // vlist 隐藏失活）早退会让微任务幽灵写回旧文案（复核 I-4）
    if (!this.virtualActive() && !this.portalSession && live.textContent === '' && this.pendingAnnounceText === null)
      return
    const next = this.activeAnnounceText()
    // 在途写回未作废（pendingAnnounceText 非空）时不得早退：live 此刻是「清空待写回」态，
    // 早退会让微任务幽灵写回旧文案、恢复后同文案早退静默（复核 I-4）
    if (this.pendingAnnounceText === null && live.textContent === next) return
    this.writeAnnouncement(next)
  }

  /**
   * 写 live region：整段文本替换（aria-atomic）——连按方向键时每项都是一次内容变化，
   * AT 可打断重读；同文案重复先清空再下一拍写入，保证「变化」真实发生。
   * 写回微任务带代次守卫：期间发生更新播报或面板收起（代次递增）即作废，
   * 防旧文案在「更新文案之后 / 面板收起之后」写回（旧微任务覆盖新文案 / 幽灵播报）。
   * 在途窗口以 pendingAnnounceText 标记目标文案：syncOpenAnnouncement 据此识别
   * 「live 已清空但写回未落定」，不得按同文案早退（复核 I-4）。
   */
  private writeAnnouncement(text: string): void {
    const live = this.ensureAnnouncer()
    const seq = ++this.announceSeq
    if (text === '') {
      // 清空播报（列表清空/活动项越界）：直接落地并作废在途写回——空文本无需
      // 「同文案重触发」语义，任何在途写回都是幽灵播报
      this.pendingAnnounceText = null
      live.textContent = ''
      return
    }
    if (live.textContent === text) {
      live.textContent = ''
      this.pendingAnnounceText = text
      queueMicrotask(() => {
        if (seq !== this.announceSeq || !this.openState) return
        this.pendingAnnounceText = null
        live.textContent = text
      })
      return
    }
    this.pendingAnnounceText = null
    live.textContent = text
  }

  /**
   * 清空播报并作废在途写回微任务（播报周期终结点统一走这里：面板收起 / 焦点委托接管等）。
   * 只清文本不递增代次的话，在途的同文案写回微任务会在清空后幽灵写回（复核 I-4）。
   */
  private clearAnnouncement(): void {
    this.announceSeq++
    this.pendingAnnounceText = null
    if (this.announcerEl) this.announcerEl.textContent = ''
  }

  /** 常驻播报器：bind 时先就位（连接后写入才播报），水合快照缺此节点时补建 */
  private ensureAnnouncer(): HTMLElement {
    if (this.announcerEl?.isConnected) return this.announcerEl
    const existing = this.shadow.querySelector<HTMLElement>('.a11y-live')
    if (existing) {
      this.announcerEl = existing
      return existing
    }
    const live = document.createElement('div')
    live.className = 'a11y-live'
    live.setAttribute('role', 'status')
    live.setAttribute('aria-live', 'polite')
    live.setAttribute('aria-atomic', 'true')
    this.shadow.appendChild(live)
    this.announcerEl = live
    return live
  }

  private selectActive(): void {
    const visible = this.visibleOptions()
    if (this.createVisible && this.activeIndex >= visible.length) {
      if (this.blockedByLimit(this.createLabel)) return
      this.createOption()
      return
    }
    const option = visible[this.activeIndex]
    if (!option || option.disabled) return
    if (this.blockedByLimit(option.value)) return
    this.selectValue(option.value)
  }

  /**
   * 当前下拉可见选项：
   * - remote 模式：不做本地过滤（过滤交给宿主，直接渲染 options）
   * - 本地模式：有查询词时按 label 过滤（filterMethod 设置时走自定义函数）
   * - hide-selected（仅多选）：已选选项从下拉隐藏（值集变化 → 重渲染自动回到列表）
   */
  private visibleOptions(): Option[] {
    if (this.hasAttr('remote')) return this._options
    const q = this.currentQuery()
    let list: Option[]
    if (q === '') {
      list = this._options
    } else if (typeof this.filterMethod === 'function') {
      // 自定义过滤函数（JS property 通道）：收到原始查询词与完整 option 对象
      list = this._options.filter((o) => this.filterMethod?.(q, o) === true)
    } else {
      const lower = q.toLowerCase()
      list = this._options.filter((o) => o.label.toLowerCase().includes(lower))
    }
    if (this.hasAttr('hide-selected') && this.hasAttr('multiple')) {
      const selected = this.currentValues()
      if (selected.length > 0) list = list.filter((o) => !selected.includes(o.value))
    }
    return list
  }

  /** 搜索框原始查询词（trim 后，保留原始大小写供「创建」用） */
  private currentQuery(): string {
    return (this.panelQuery<HTMLInputElement>('.search-input')?.getAttribute('data-query') ?? '').trim()
  }

  /** 虚拟滚动定高：默认 36（与 oas-virtual-list 默认一致，匹配选项行视觉高度） */
  private virtualItemHeight(): number {
    const raw = this.getAttr('item-height', '36')
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? 36 : n
  }

  private renderListbox(): void {
    const listbox = this.listbox
    if (!listbox) return
    listbox.innerHTML = ''
    this.createVisible = false

    // loading 占位态：remote 模式下宿主请求期间显示（文案 loading-text 优先，缺省走 locale）
    if (this.hasAttr('loading')) {
      this.setVirtualVisible(false)
      // 空态/加载态容器降级 group（transfer 同款）：listbox 无 option 子节点触发
      // aria-required-children（review 实抓，交互态门禁空数据 demo 实证）
      listbox.setAttribute('role', 'group')
      const loading = document.createElement('div')
      loading.className = 'empty'
      loading.textContent = this.getAttr('loading-text', '') || this.t('loading.loading')
      listbox.appendChild(loading)
      this.syncActive()
      this.syncOpenAnnouncement()
      return
    }

    const visible = this.visibleOptions()
    const query = this.currentQuery()

    if (visible.length === 0) {
      this.setVirtualVisible(false)
      // allow-create：无匹配时展示「创建 xxx」行（选中后以输入值新建选项）——
      // 该行是合法 option 子节点，容器必须保持 listbox（降级 group 会让 option 成孤儿，
      // 触 axe aria-required-parent critical，终审实抓）
      const createRow = this.hasAttr('allow-create') && query !== ''
      listbox.setAttribute('role', createRow ? 'listbox' : 'group')
      if (createRow) {
        this.createVisible = true
        this.createLabel = query
        const row = document.createElement('div')
        row.className = 'option create-option'
        row.setAttribute('role', 'option')
        row.setAttribute('aria-selected', 'false')
        row.id = `opt-${visible.length}` // aria-activedescendant 指向创建行
        if (this.activeIndex === visible.length) row.classList.add('active')
        const label = document.createElement('span')
        label.textContent = this.t('select.create', { label: query })
        row.append(label)
        row.addEventListener('click', () => this.createOption())
        row.addEventListener('mousemove', () => {
          this.activeIndex = visible.length
          this.syncActive()
        })
        listbox.appendChild(row)
      } else {
        const empty = document.createElement('div')
        empty.className = 'empty'
        this.fillEmpty(empty, query ? this.t('select.noMatch') : this.t('select.empty'))
        listbox.appendChild(empty)
      }
      this.syncActive()
      this.syncOpenAnnouncement()
      return
    }

    // 有选项：容器恢复 listbox 语义（空态/加载态曾降级 group，见上）——虚拟分支提前 return，
    // 放在分支前保证虚拟/非虚拟两路都还原（终审：三组件对齐）
    listbox.setAttribute('role', 'listbox')

    // 虚拟滚动：大数据量时复用 oas-virtual-list 仅渲染可见窗口；
    // 带 group 的选项回退非虚拟全量渲染（组标题是不同行高的流式分隔，虚拟定高模型不适配）；
    // vlist 缺失（如手写 DSD 快照无此元素）时同样回退全量渲染，避免静默空下拉
    if (this.hasAttr('virtual') && this.vlist && !visible.some((o) => o.group !== undefined)) {
      this.renderVirtualList(visible)
      this.syncActive()
      this.syncOpenAnnouncement()
      return
    }

    this.setVirtualVisible(false)
    const values = this.currentValues()
    let prevGroup: string | undefined
    let optionIdx = 0
    for (const option of visible) {
      // 分组标题：组字段变化时插入（不可选，仅展示）
      if (option.group !== undefined && option.group !== prevGroup) {
        const groupEl = document.createElement('div')
        groupEl.className = 'option-group'
        groupEl.textContent = option.group
        listbox.appendChild(groupEl)
      }
      prevGroup = option.group
      this.createOptionRow(option, optionIdx, values, listbox)
      optionIdx++
    }
    this.syncActive()
    this.syncOpenAnnouncement()
  }

  /** Option.icon 渲染为装饰性 SVG；未注册图标提示一次并回退纯文本 */
  private optionIconElement(icon: string | undefined, className: string): HTMLElement | null {
    if (!icon) return null
    const path = lookupIcon(icon)
    if (!path) {
      hintUnresolvedIcon(icon)
      return null
    }
    const box = document.createElement('span')
    box.className = className
    box.setAttribute('aria-hidden', 'true')
    box.innerHTML =
      '<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false" ' +
      `fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
    return box
  }

  /**
   * 选项首元素槽（优先级 dot > avatarText > icon，契约见 Option 字段注释）：
   * - dot：8px 色点（清洗后的颜色值内联写 background，快照确定性）
   * - avatarText：16px 迷你头像（取首字符；token 缺省 primary 底 + on-primary 字）
   * - icon：@oas-ui/icons 图标（未注册回退 null → 纯文本）
   * chip 触发器与下拉选项行共用（iconClass 区分两处图标样式挂点）。
   */
  private optionLeadingElement(option: Option | undefined, iconClass: string): HTMLElement | null {
    if (!option) return null
    if (option.dot) {
      const dotEl = document.createElement('span')
      dotEl.className = 'chip-dot'
      dotEl.setAttribute('aria-hidden', 'true')
      dotEl.style.background = option.dot
      return dotEl
    }
    if (option.avatarText) {
      const avEl = document.createElement('span')
      avEl.className = 'chip-avatar'
      avEl.setAttribute('aria-hidden', 'true')
      avEl.textContent = [...option.avatarText][0] ?? ''
      return avEl
    }
    return this.optionIconElement(option.icon, iconClass)
  }

  /** 构建一个选项行（角色/aria/高亮/点击/自定义渲染），非虚拟与虚拟（vlist oas-item）两路共用 */
  private createOptionRow(option: Option, optionIdx: number, values: string[], container: HTMLElement): void {
    const row = document.createElement('div')
    row.className = 'option'
    if (option.group !== undefined) row.classList.add('grouped')
    row.setAttribute('part', 'option')
    row.setAttribute('role', 'option')
    row.setAttribute('aria-selected', String(values.includes(option.value)))
    // max-count 达上限：未选项禁用置灰（已选项仍可取消），与选项自身 disabled 同视觉
    const disabledByLimit = !values.includes(option.value) && this.limitReached()
    row.setAttribute('aria-disabled', String(option.disabled === true || disabledByLimit))
    row.id = `opt-${optionIdx}` // aria-activedescendant 锚点（shadow 内 id 作用域隔离，无宿主冲突）
    row.setAttribute('data-index', String(optionIdx))
    // 焦点委托：虚拟行在 vlist shadow 内，可被程序聚焦（-1 不进 Tab 序）——
    // 无文本输入的虚拟模式把真实焦点移入活动行，AT 对焦点元素必可读
    if (this.isVirtualContainer(container)) row.tabIndex = -1
    if (optionIdx === this.activeIndex) row.classList.add('active')
    // 首元素槽：dot > avatarText > icon（chip 触发器与选项行同一优先级）
    const leading = this.optionLeadingElement(option, 'option-icon')
    const label = document.createElement('span')
    label.className = 'option-label'
    this.fillOptionLabel(label, option)
    const check = document.createElement('span')
    check.className = 'check'
    check.textContent = '✓'
    if (leading) row.append(leading, label, check)
    else row.append(label, check)
    row.addEventListener('click', () => {
      if (option.disabled) return
      if (this.blockedByLimit(option.value)) return
      this.selectValue(option.value)
    })
    // searchable：行不接收指针焦点——虚拟行 tabindex=-1，mousedown 默认会聚焦行并从搜索框
    // 抢走焦点（打字中断，交叉审）；阻止默认聚焦后 click/选择链路不受影响
    if (this.hasAttr('searchable')) {
      row.addEventListener('mousedown', (e: MouseEvent) => e.preventDefault())
    }
    row.addEventListener('mousemove', () => {
      if (this.activeIndex === optionIdx) return
      this.activeIndex = optionIdx
      this.syncActive()
      // 委托态（真实焦点已在行内，AT 读的是焦点行）：焦点跟随指针高亮移动——
      // 否则 Enter 选中 activeIndex 行，而焦点/播报还停在另一行，键盘语义言行不一
      if (this.rowFocusActive && this.focusInsideRows()) row.focus({ preventScroll: true })
    })
    container.appendChild(row)
    // 自定义选项渲染：宿主可监听改写 element（图标/富文本），机制与 virtual-list 的 oas-item 一致
    this.emit('option-render', { index: optionIdx, option, element: label })
  }

  /** 空态渲染：template[slot="empty"] 克隆覆盖默认空态/无匹配文案（两态共用） */
  private fillEmpty(emptyEl: HTMLElement, fallbackText: string): void {
    const tpl = this.querySelector('template[slot="empty"]')
    if (tpl instanceof HTMLTemplateElement) {
      emptyEl.appendChild(cloneSlotContent(tpl))
    } else {
      emptyEl.textContent = fallbackText
    }
  }

  /**
   * size/status 镜像到宿主 data-*（供 :host([data-*]) 样式消费）。
   * size 就近读取 config-provider 注入（与全局密度联动）；status=error 联动 aria-invalid——
   * 所有权标志保证清理时只移除 status 设置的，不动宿主自设的 aria-invalid。
   */
  private syncSizeStatus(): void {
    const size = normalizeChoice(this.injectValue('size', 'medium'), 'medium', VALID_SIZES)
    this.setAttribute('data-size', size)
    // variant 形态镜像（非法值静默回落 outlined，对齐 oas-input）
    const variant = normalizeChoice(this.getAttr('variant', ''), 'outlined', VALID_VARIANTS)
    this.setAttribute('data-variant', variant)
    const status = normalizeChoice(this.getAttr('status', ''), '', VALID_STATUSES)
    if (status) this.setAttribute('data-status', status)
    else this.removeAttribute('data-status')
    if (status === 'error') {
      if (!this.hasAttribute('aria-invalid')) this.invalidByStatus = true
      this.setAttribute('aria-invalid', 'true')
    } else if (this.invalidByStatus) {
      this.invalidByStatus = false
      this.removeAttribute('aria-invalid')
    }
  }

  /**
   * 下拉头尾插槽：template[slot="header"] / template[slot="footer"] 克隆进下拉头尾
   * （header 在搜索框之下、选项之上；footer 在选项之下）。
   * 注意：键盘 ↑/↓ 导航不进入头尾区——交互内容建议建模为选项（如「全选」选项）或由宿主自管焦点。
   */
  private syncDropdownChrome(): void {
    this.syncSlotChrome('header', '.dropdown-header')
    this.syncSlotChrome('footer', '.dropdown-footer')
  }

  private syncSlotChrome(slot: string, selector: string): void {
    // 容器在下拉面板内（默认 portal 后面板在宿主 shadow）——双位置查询
    const container = this.panelQuery<HTMLElement>(selector)
    if (!container) return
    const tpl = this.querySelector(`template[slot="${slot}"]`)
    if (tpl instanceof HTMLTemplateElement) {
      container.innerHTML = ''
      container.appendChild(cloneSlotContent(tpl))
      container.hidden = false
    } else {
      container.innerHTML = ''
      container.hidden = true
    }
  }

  /** 选项 label 渲染：template[slot="option"] 克隆 + [data-option-label] 绑定，缺省回落纯文本 */
  private fillOptionLabel(labelEl: HTMLElement, option: Option): void {
    const tpl = this.querySelector('template[slot="option"]')
    if (tpl instanceof HTMLTemplateElement) {
      labelEl.appendChild(cloneSlotContent(tpl))
      const binder = labelEl.querySelector('[data-option-label]')
      if (binder) binder.textContent = option.label
    } else {
      labelEl.textContent = option.label
    }
  }

  /** 虚拟模式：切到 vlist 渲染（保证行样式/视口键盘可达性）并喂入可见选项 */
  private renderVirtualList(visible: Option[]): void {
    const vlist = this.vlist
    if (!vlist) return
    this.setVirtualVisible(true)
    // 行样式注入 vlist shadow（虚拟行在 vlist shadow 内，select 自身样式够不到）
    const vlistRoot = vlist.shadowRoot
    if (vlistRoot && !vlistRoot.querySelector('style[data-oas-select-rows]')) {
      const style = document.createElement('style')
      style.setAttribute('data-oas-select-rows', '')
      style.textContent = VIRTUAL_ROW_STYLE
      vlistRoot.appendChild(style)
    }
    // 视口保持默认可 Tab 聚焦：此前的 removeAttribute 实际不生效（vlist items setter 同步
    // update → syncViewportFocusable 立即加回，review B 观察项 2）——且滚动区可聚焦本就是
    // axe scrollable-region-focusable 的正确语义，删掉这行无效代码、订正注释
    vlist.setAttribute('items-role', 'listbox')
    vlist.setAttribute('item-role', 'presentation')
    // 可见 role=listbox 在 vlist shadow 内——宿主 aria-controls 指向 shadow 里的 .listbox 是
    // axe 合法的既有节点（跨树指 vlist 内部反而制造悬空 IDREF），可访问名经 items-aria-label
    // 透传到真正的列表容器（无名 listbox 触 aria-input-field-name serious，review 实抓）
    vlist.setAttribute('items-aria-label', this.listboxAccessibleName())
    vlist.setAttribute('height', String(this.dropdownHeight()))
    vlist.setAttribute('item-height', String(this.virtualItemHeight()))
    vlist.items = visible
    // 数据/过滤变化重喂 items 会重建窗口行（销毁聚焦行）：焦点委托态下把焦点还给活动行
    this.restoreRowFocusSoon()
  }

  /** 下拉高度：--oas-select-dropdown-height CSS 变量开口（默认 240px，宿主可覆盖；支持 "300px"/"300" 写法）。
   *  computed 优先（覆盖继承/类样式等场景），inline style 兜底（宿主直设 host 内联的主通道） */
  private dropdownHeight(): number {
    const raw =
      getComputedStyle(this).getPropertyValue('--oas-select-dropdown-height').trim() ||
      this.style.getPropertyValue('--oas-select-dropdown-height').trim()
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) || n <= 0 ? 240 : n
  }

  private setVirtualVisible(visible: boolean): void {
    if (this.listbox) this.listbox.hidden = visible
    if (this.vlist) this.vlist.hidden = !visible
  }

  /**
   * 虚拟滚动：让 activeIndex 所在项进入视口。走 vlist.scrollToIndex 公共契约而非直写
   * scrollTop——即时模式下它同步重建窗口，调用后目标行 DOM 必已存在（直写 scrollTop 要等
   * scroll 事件/rAF 才重算，期间的 focusActiveRow 会扑空，委托态回退后下一次方向键静默
   * 失效，交叉审 ）。
   */
  private scrollActiveIntoView(): void {
    const vlist = this.vlist
    if (!vlist || vlist.hidden) return
    vlist.scrollToIndex(this.activeIndex, { align: 'auto' })
  }

  /** 高亮/aria 增量同步（不重建 DOM）：虚拟滚动下窗口随 scroll 重算后行内 class 由 createOptionRow 落定 */
  private syncActive(): void {
    for (const row of this.renderedOptionRows()) {
      const idx = Number(row.getAttribute('data-index'))
      row.classList.toggle('active', idx === this.activeIndex)
    }
    const visibleLen = this.visibleOptions().length
    const create = this.panelQuery('.create-option')
    if (create) {
      create.classList.toggle('active', this.createVisible && this.activeIndex >= visibleLen)
    }
    this.syncAriaActiveDescendant()
    // 活动项播报不走这里：syncActive 是热路径（mousemove/滚动窗口重建都调），播报裁决收敛到
    // moveActive 尾部与展开收尾的 syncActiveAnnouncement（防双播矩阵）+ renderListbox 收尾的
    // syncOpenAnnouncement（对齐 combobox 播报时机，防同文案反复触发）
  }

  /** 行容器是否为虚拟列表（vlist 的 item 元素）：虚拟行需额外可程序聚焦（焦点委托） */
  private isVirtualContainer(container: HTMLElement): boolean {
    return container !== this.listbox
  }

  /** 已渲染的选项行：非虚拟在 listbox、虚拟在 vlist shadow（open shadow 可跨根查询） */
  private renderedOptionRows(): HTMLElement[] {
    const out: HTMLElement[] = []
    const listbox = this.panelQuery('.listbox')
    if (listbox) out.push(...listbox.querySelectorAll<HTMLElement>('.option[data-index]'))
    const vroot = this.vlist?.shadowRoot
    if (vroot) out.push(...vroot.querySelectorAll<HTMLElement>('.option[data-index]'))
    return out
  }

  /**
   * combobox 的 aria-activedescendant 指向高亮行（仅展开时），随窗口滚动保持有效。
   * 以「目标行已实际渲染」为准（同树 listbox 里查得到对应 id）而非数据长度：loading / 空态下
   * 选项行被清空只渲染占位，按数据长度写 IDREF 会指向不存在的节点（悬空引用，axe
   * aria-valid-attr-value critical 实抓）；loading 结束重渲染后自动恢复。
   * 跨 shadow 形态一律不写：portal 态选项行在宿主 shadow 内、虚拟承载行恒渲染在嵌套
   * oas-virtual-list 的内层 shadow（与 portal 无关）——IDREF 跨树不被 AT 解析（悬空引用），
   * 活动项播报统一走 live region（announceActiveInVirtual，对齐 combobox/tree-select）。
   */
  private syncAriaActiveDescendant(): void {
    if (!this.triggerEl) return
    if (!this.openState) {
      this.triggerEl.removeAttribute('aria-activedescendant')
      return
    }
    const n = this.navigableCount()
    const rowExists = !this.hasAttr('loading') && !!this.panelQuery(`#opt-${this.activeIndex}`)
    if (
      !this.hasAttr('loading') &&
      !this.portalSession &&
      !this.virtualActive() &&
      n > 0 &&
      this.activeIndex >= 0 &&
      this.activeIndex < n &&
      rowExists
    ) {
      this.triggerEl.setAttribute('aria-activedescendant', `opt-${this.activeIndex}`)
    } else {
      this.triggerEl.removeAttribute('aria-activedescendant')
    }
  }

  /**
   * listbox 可访问名镜像触发器（不引入新文案）：触发器的 aria-label 已是「外部 label > label 属性 >
   * placeholder」的解析结果，面板名直接复用它；读取为空时回落 placeholder 文案。
   * 展开态下 axe 会扫到 role=listbox，无名即 aria-input-field-name（serious）。
   */
  private syncListboxName(): void {
    const listbox = this.listbox
    if (!listbox) return
    const name = this.listboxAccessibleName()
    if (listbox.getAttribute('aria-label') !== name) listbox.setAttribute('aria-label', name)
    // 虚拟模式可见列表在 vlist shadow 内：同步透传名（items-aria-label → .items 容器）
    this.vlist?.setAttribute('items-aria-label', name)
  }

  /** listbox 可访问名：触发器 aria-label 优先，回落 placeholder（与触发器名一致，axe 契约） */
  private listboxAccessibleName(): string {
    return (
      this.triggerEl?.getAttribute('aria-label')?.trim() ||
      this.getAttr('placeholder', '').trim() ||
      this.t('select.placeholder')
    )
  }

  /** 观察触发器 aria-label（外部 label 转发/动态改名两路都落在该属性上），变化即回写面板名 */
  private watchTriggerName(): void {
    if (!this.triggerEl) return
    if (!this.nameObserver) {
      this.nameObserver = new MutationObserver(() => this.syncListboxName())
      this.onCleanup(() => {
        this.nameObserver?.disconnect()
        this.nameObserver = null
      })
    }
    // observe 幂等（同节点重复调用只重置选项），重连/重渲染路径不叠加实例
    this.nameObserver.observe(this.triggerEl, { attributes: true, attributeFilter: ['aria-label'] })
    this.syncListboxName()
  }

  /** max-count 多选上限（仅 multiple 生效；未设置/非法值视为无上限；单选行为不变） */
  private maxCountLimit(): number | null {
    if (!this.hasAttr('multiple')) return null
    const n = this.intAttr('max-count')
    return n !== null && n > 0 ? n : null
  }

  /** 多选已达上限（当前选中数 >= max-count；已选项仍可取消，未选项禁止新增） */
  private limitReached(): boolean {
    const max = this.maxCountLimit()
    return max !== null && this.currentValues().length >= max
  }

  /** 上限拦截：超限时未选项的点击/键盘/创建一律拒绝并派发 oas-exceed-limit（detail: { value, max }） */
  private blockedByLimit(value: string): boolean {
    if (!this.limitReached() || this.currentValues().includes(value)) return false
    this.emit('exceed-limit', { value, max: this.maxCountLimit() })
    return true
  }

  /** remote 模式 oas-input 派发防抖窗口（ms；默认 0 立即派发不干扰现状） */
  private inputDebounce(): number {
    const n = this.intAttr('debounce')
    return n !== null && n > 0 ? n : 0
  }

  /** 值数组反查完整 option 对象（label/value/group/disabled 全量；未匹配为 null，宿主无需再反查） */
  private optionsOf(values: string[]): Array<Option | null> {
    return values.map((v) => this._options.find((o) => o.value === v) ?? null)
  }

  private selectValue(value: string): void {
    // 用户交互置脏：冻结 reset 基线（本组件交互会写回 value 属性，须与「受控写入刷新基线」区分）
    this.valueDirty = true
    if (this.hasAttr('multiple')) {
      const current = this.currentValues()
      const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
      this.setAttribute('value', JSON.stringify(next))
      this.emit('change', { value: next, options: this.optionsOf(next) })
    } else {
      // 焦点在虚拟选项行内（指针点行/行上 Enter）：setAttribute 会同步 update 重建窗口，
      // 聚焦行随即被销毁、焦点掉 body——先记下，选中收起后把焦点交还触发器
      const focusInRows = this.focusInsideRows()
      this.setAttribute('value', value)
      this.emit('change', { value, option: this.optionsOf([value])[0] })
      this.requestOpen(false)
      if (focusInRows && !this.hasAttr('searchable')) this.triggerEl?.focus()
    }
    this.syncTrigger()
    // searchable 默认选中后清空搜索词（reserve-keyword 保留，对齐 tree-select 契约）；
    // 先清词再重渲染，列表恢复/保持对应状态
    if (this.hasAttr('searchable') && !this.hasAttr('reserve-keyword')) this.clearSearchQuery()
    this.renderListbox()
    // 值变化点同步原生表单数据 + 校验链（属性同值时无回调、不触发 update，这里兜底）
    this.syncFormValue()
    this.syncValidity()
  }

  /** 搜索词清空（选中后默认清空；reserve-keyword 保留）：搜索框值、查询镜像与 input-value 写回一并复位 */
  private clearSearchQuery(): void {
    const input = this.panelQuery<HTMLInputElement>('.search-input')
    if (input) {
      input.value = ''
      input.setAttribute('data-query', '')
    }
    if (this.getAttribute('input-value') !== '') this.setAttribute('input-value', '')
  }

  /** clearable：清空值并派发 oas-clear（detail 为被清空前的值）+ oas-change（空值）；readonly 拦截（值只读不可改） */
  private clearValue(): void {
    if (this.isFrozen()) return
    // 用户交互置脏：清空后的选中集不回写 reset 基线（与原生「用户清空不改善通初始值」一致）
    this.valueDirty = true
    const prev = this.currentValues()
    if (this.hasAttr('multiple')) {
      this.setAttribute('value', '[]')
      this.emit('clear', { value: [...prev] })
      this.emit('change', { value: [], options: [] })
    } else {
      this.removeAttribute('value')
      this.emit('clear', { value: prev[0] ?? '' })
      this.emit('change', { value: '', option: null })
    }
    this.syncTrigger()
    this.renderListbox()
    // 值变化点同步原生表单数据 + 校验链（属性移除路径经 update 已同步，这里兜底）
    this.syncFormValue()
    this.syncValidity()
    this.triggerEl?.focus()
  }

  /** allow-create：以输入值创建选项并纳入选中（max-count 达上限时拦截并派发 oas-exceed-limit） */
  private createOption(): void {
    const label = this.createLabel.trim()
    if (label === '') return
    if (this.blockedByLimit(label)) return
    // 创建项进持久层（parseOptions 每轮重解析源数据，直接 push 会被下一轮抹掉）
    if (!this.createdOptions.some((c) => c.value === label)) {
      this.createdOptions.push({ label, value: label })
    }
    this.createVisible = false
    // 新选项创建即派发 oas-create（detail 携带创建文本；随后正常走选中/变更链路）
    this.emit('create', { value: label, label })
    this.selectValue(label)
  }

  private currentValues(): string[] {
    const raw = this.getAttr('value', this.hasAttr('multiple') ? '[]' : '')
    if (this.hasAttr('multiple')) {
      try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []
      } catch {
        return []
      }
    }
    return raw === '' ? [] : [raw]
  }

  private parseOptions(): void {
    // 双通道：options 属性显式设置时数据驱动优先；否则解析子元素收敛到同一 options 模型渲染。
    // 收敛点在虚拟/非虚拟两条渲染路径之前的唯一数据入口，两路径都吃到子元素通道数据
    let base: Option[]
    if (this.hasAttribute('options')) {
      try {
        const parsed = JSON.parse(this.getAttr('options', '[]'))
        base = Array.isArray(parsed)
          ? parsed.filter((o): o is Option => o && typeof o.value === 'string').map(withLeadingFields)
          : []
      } catch {
        base = []
      }
    } else {
      base = this.parseChildOptions()
    }
    // allow-create 创建的选项持久（源数据刷新/重渲染不丢失，已选 label 与 detail.option 可反查）；
    // 源数据后来补上同值选项时以源为准（去重）
    const created = this.createdOptions.filter((c) => !base.some((b) => b.value === c.value))
    this._options = [...base, ...created]
  }

  // ===== 子元素声明式通道 =====

  /** 解析 light DOM 的 `<oas-option>` 数据载体为 Option[]（其余 light DOM 内容忽略） */
  private parseChildOptions(): Option[] {
    const options: Option[] = []
    for (const child of Array.from(this.children)) {
      if (child.tagName === 'OAS-OPTION') options.push(this.childToOption(child))
    }
    return options
  }

  /** 单个 <oas-option> → Option（默认插槽文本为 label，属性对齐 options 字段；dot/avatar-text 走同款清洗） */
  private childToOption(el: Element): Option {
    const option: Option = { label: this.childLabel(el), value: el.getAttribute('value') ?? '' }
    if (el.hasAttribute('disabled')) option.disabled = true
    const group = el.getAttribute('group')
    if (group) option.group = group
    const icon = el.getAttribute('icon')
    if (icon) option.icon = icon
    const dot = sanitizeDot(el.getAttribute('dot'))
    if (dot !== undefined) option.dot = dot
    const avatarText = sanitizeAvatarText(el.getAttribute('avatar-text'))
    if (avatarText !== undefined) option.avatarText = avatarText
    return option
  }

  /** 默认插槽 label 文本（trim） */
  private childLabel(el: Element): string {
    let text = ''
    for (const node of el.childNodes) {
      text += node.textContent ?? ''
    }
    return text.trim()
  }

  /**
   * 子元素通道观察器：只监听 light DOM 子元素（数据载体增删/属性/文本变化 → 重解析）。
   * 组件自身动作不写 light DOM，无需自引用守卫。
   */
  private ensureChildObserver(): void {
    if (this.childObserver) return
    const observer = new MutationObserver(() => {
      this.update()
    })
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: ['value', 'disabled', 'group', 'icon', 'dot', 'avatar-text', 'slot'],
    })
    this.childObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childObserver = null
    })
  }

  private intAttr(name: string): number | null {
    const raw = this.getAttr(name, '').trim()
    if (raw === '') return null
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? null : n
  }

  /** 单行（max-tag-count 折叠模式）放不下时把放不下的标签收进 +N（不换行、不出横向滚动条） */
  private collapseOverflowChips(
    valueEl: HTMLElement,
    plus: HTMLElement,
    allLabels: string[],
    renderedCount: number,
  ): void {
    const chips = [...valueEl.querySelectorAll<HTMLElement>('.chip:not(.chip-plus)')]
    let hidden = allLabels.length - renderedCount // 已按 max-tag-count 折叠的数量
    // 无需折叠且单行放得下：移除 +N，不占位
    if (hidden === 0 && valueEl.scrollWidth <= valueEl.clientWidth) {
      plus.remove()
      return
    }
    const applyPlus = () => {
      plus.hidden = false
      plus.textContent = `+${hidden}`
      plus.setAttribute('title', allLabels.slice(allLabels.length - hidden).join('、'))
    }
    applyPlus()
    // 从后往前收起，直到单行放得下
    for (let i = chips.length - 1; i >= 0; i--) {
      if (valueEl.scrollWidth <= valueEl.clientWidth) break
      const c = chips[i]
      if (!c) continue
      c.hidden = true
      hidden++
      applyPlus()
    }
  }

  private syncTrigger(): void {
    if (!this.triggerEl) return
    const placeholder = this.getAttr('placeholder', this.t('select.placeholder'))
    // disabled 就近读取全局禁用注入（组件显式 disabled > 豁免 > provider 注入）
    const disabled = this.injectDisabled()
    // readonly 与 disabled 表单语义分立：可聚焦可复制、不弹层、值不可改
    const readonly = this.hasAttr('readonly')
    const values = this.currentValues()
    const valueEl = this.triggerEl.querySelector<HTMLElement>('.value')!

    this.triggerEl.disabled = disabled
    // aria-label：label 属性（表单标签，对齐 oas-input 契约）> placeholder 回退；
    // 走基类通道——外部 <label for> 已转发名称时让位（value property 赋值 / locale 切换
    // 都会直调 update()，不经 runUpdateAndNotify 的尾部 re-sync，直写会踩掉外部名）
    this.setFallbackInnerLabel(this.getAttr('label', '') || placeholder)
    if (readonly) this.triggerEl.setAttribute('aria-readonly', 'true')
    else this.triggerEl.removeAttribute('aria-readonly')

    // 清空按钮：clearable && 有值 && 未禁用 && 非只读 时显示
    const clearBtn = this.shadow.querySelector<HTMLButtonElement>('.clear-btn')
    if (clearBtn) {
      clearBtn.hidden = !(this.hasAttr('clearable') && !disabled && !readonly && values.length > 0)
      clearBtn.setAttribute('aria-label', this.t('input.clear'))
    }

    if (values.length === 0) {
      valueEl.innerHTML = ''
      const ph = document.createElement('span')
      ph.className = 'placeholder'
      ph.textContent = placeholder
      valueEl.appendChild(ph)
      return
    }

    if (this.hasAttr('multiple')) {
      valueEl.innerHTML = ''
      // max-tag-count：仅显式设置时才按数量折叠；未设置时标签默认换行展示（flex-wrap: wrap 见 CSS）
      const raw = this.hasAttr('max-tag-count') ? this.intAttr('max-tag-count') : null
      const limit = raw !== null && raw >= 0 ? raw : Number.POSITIVE_INFINITY
      const shown = values.slice(0, limit)
      const allLabels = values.map((v) => this._options.find((o) => o.value === v)?.label ?? v)
      for (const v of shown) {
        const option = this._options.find((o) => o.value === v)
        const label = option?.label ?? v
        const chip = document.createElement('span')
        chip.className = 'chip'
        const icon = this.optionIconElement(option?.icon, 'chip-icon')
        if (icon) chip.append(icon)
        const labelEl = document.createElement('span')
        this.fillTagLabel(labelEl, v, label)
        chip.append(labelEl)
        // readonly：值只读——chip 不带移除按钮（与清空按钮一致的分立语义）
        if (!readonly) {
          const rm = document.createElement('button')
          rm.setAttribute('aria-label', this.t('select.remove', { label }))
          rm.textContent = '×'
          rm.addEventListener('click', (e: MouseEvent) => {
            e.stopPropagation()
            this.selectValue(v)
          })
          chip.append(rm)
        }
        valueEl.appendChild(chip)
      }
      // 折叠计数 chip：仅在显式设置 max-tag-count 时插入（数量折叠 + 超宽折叠合并计数）
      if (this.hasAttr('max-tag-count')) {
        const plus = document.createElement('span')
        plus.className = 'chip chip-plus'
        valueEl.appendChild(plus)
        this.collapseOverflowChips(valueEl, plus, allLabels, shown.length)
      }
    } else {
      const value = values[0] ?? ''
      const option = this._options.find((o) => o.value === value)
      valueEl.innerHTML = ''
      if (this.isChipVariant() && option) {
        // chip 触发器形态：首元素槽（dot > avatarText > icon）+ 选中项 label 单行省略
        //（chevron 由模板既有节点承担；空值走上方 placeholder 分支，chip 态同样生效）
        const leading = this.optionLeadingElement(option, 'value-icon')
        if (leading) valueEl.append(leading)
        const text = document.createElement('span')
        text.className = 'chip-value-text'
        text.textContent = option.label
        valueEl.append(text)
      } else {
        const icon = this.optionIconElement(option?.icon, 'value-icon')
        if (icon) valueEl.append(icon)
        valueEl.append(document.createTextNode(option?.label ?? value))
      }
    }
  }

  /** chip 形态判定（variant 归一化后比较；data-variant 镜像由 syncSizeStatus 承担） */
  private isChipVariant(): boolean {
    return normalizeChoice(this.getAttr('variant', ''), 'outlined', VALID_VARIANTS) === 'chip'
  }

  /** 标签（chip）渲染：template[slot="tag"] 克隆 + [data-tag-label] 绑定；随后派发 oas-tag-render 供宿主改写 */
  private fillTagLabel(labelEl: HTMLElement, value: string, label: string): void {
    labelEl.className = 'chip-text'
    const tpl = this.querySelector('template[slot="tag"]')
    if (tpl instanceof HTMLTemplateElement) {
      labelEl.innerHTML = ''
      labelEl.appendChild(cloneSlotContent(tpl))
      const binder = labelEl.querySelector('[data-tag-label]')
      if (binder) binder.textContent = label
      labelEl.classList.add('chip-label')
    } else {
      labelEl.textContent = label
    }
    this.emit('tag-render', { value, label, element: labelEl })
  }

  /**
   * 表单值快照（form-associated）：
   * - 单选：选中值字符串（value 属性；无选中 → null，FormData 不含此项）
   * - 多选：原生「同名多条」语义——返回含多条同名 entry 的 FormData（key 取 name 属性），
   *   无选中 → null；**无 name 亦返回 null**——FormData 通道由组件自建 entry，不受浏览器
   *   「无 name 不提交」兜底保护，须显式拦下避免空名 entry（对齐 combobox 多选同款拦截）
   */
  protected override getFormValue(): string | FormData | null {
    const values = this.currentValues()
    if (values.length === 0) return null
    if (!this.hasAttr('multiple')) return values[0] ?? null
    const name = this.getAttr('name', '')
    if (name === '') return null
    const fd = new FormData()
    for (const v of values) fd.append(name, v)
    return fd
  }

  /** 必填未满足：required 且值缺失（多选看选中集、单选看表单值） */
  private requiredMissing(): boolean {
    // 多选不能用 getFormValue()===null 作判据：无 name 时它恒为 null，会把「有选中」误判
    // valueMissing——多选按选中集是否为空判定（对齐 combobox 同款分流）
    const missing = this.hasAttr('multiple') ? this.currentValues().length === 0 : this.getFormValue() === null
    if (!this.hasAttr('required')) return false
    return missing
  }

  /** 原生校验链同步：required 且无选中 → valueMissing（flag 为 true 时 message 按 Chromium 契约必须非空） */
  private syncValidity(): void {
    if (this.requiredMissing()) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 表单 reset：恢复初始选中基线并清脏（受控源为 value 属性），不派发事件（与原生 reset 一致） */
  protected override resetFormValue(): void {
    this.valueDirty = false
    const baseline = this.initialValue
    if (baseline.length === 0) {
      this.removeAttribute('value')
    } else if (this.hasAttr('multiple')) {
      this.setAttribute('value', JSON.stringify(baseline))
    } else {
      this.setAttribute('value', baseline[0] ?? '')
    }
    // 属性同值/缺席时无回调、不触发 update，UI 兜底刷新（触发器显隐与下拉选中态）
    this.syncTrigger()
    this.renderListbox()
    this.syncValidity()
  }

  /** shadow 内真实焦点目标：触发器 button。基类默认选择器会误中隐藏搜索框/清空钮（同为可聚焦元素），必须覆盖 */
  protected override get innerControl(): HTMLElement | null {
    return this.triggerEl
  }

  /** label 点击聚焦委托：把焦点交给 shadow 内 trigger（配合 oas-form-item 的 label 点击代理） */
  override focus(options?: FocusOptions): void {
    this.shadow.querySelector<HTMLButtonElement>('.trigger')?.focus(options)
  }
}
