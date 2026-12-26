import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASElement } from '@oas-ui/core/oas-element'
import { resolveDirection, isRtl } from '../../shared/direction.js'
import { devWarn } from '../../shared/dev-warn.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'
// 注册 oas-bottom-sheet（移动端底部抽屉承载件，需裸 import 保住注册副作用）
import '../../feedback/bottom-sheet/index.js'
import type { OASBottomSheet } from '../../feedback/bottom-sheet/index.js'
import { watchMobileSheetMode } from '../../shared/mobile-sheet.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { computePosition, getViewportRect, type Placement } from '../../overlay/floating/index.js'
import { TOUCH_TARGET_CSS } from '../../shared/touch-target.js'
import { cloneSlotContent } from '../../shared/slot-template.js'
// 注册 oas-virtual-list（OASVirtualList 仅作类型用，需裸 import 保住注册副作用）
import '../../data/virtual-list/index.js'
import type { OASVirtualList } from '../../data/virtual-list/index.js'

export interface CascaderOption {
  label: string
  value: string
  children?: CascaderOption[]
  disabled?: boolean
  /** 懒加载标记：true=叶子（无子级、不触发加载）；false/缺省且设置 el.load 时展开会触发加载 */
  isLeaf?: boolean
}

/** 懒加载函数（仅 property 通道 `el.load = fn`）：path 为根时 option 为 null */
export type CascaderLoadFn = (node: {
  option: CascaderOption | null
  path: string[]
  depth: number
}) => Promise<CascaderOption[]>

/** 自定义搜索过滤（仅 property 通道 `el.filter = fn`）：path 为完整路径（各级 option） */
export type CascaderFilterFn = (query: string, path: CascaderOption[]) => boolean

/** 多选值策略：all=全部勾选节点；parentFirst=父级代表子级；onlyLeaf=只保留叶子 */
type ValueMode = 'all' | 'parentFirst' | 'onlyLeaf'

const VALID_SIZES = THREE_SIZES
const VALID_STATUSES = ['error', 'warning', 'success'] as const
const VALID_VALUE_MODES = ['all', 'parentFirst', 'onlyLeaf'] as const
/** 悬停展开延时：跨行扫过时避免误展开（近似悬停安全区） */
const HOVER_EXPAND_DELAY = 120
/** 已告警过的非法 value 原值（模块内同值去重，避免受控重试刷屏） */
const warnedInvalidValues = new Set<string>()

/** 列虚拟滚动阈值：列项数超过它才启用虚拟（短列全量渲染，避免 1~2 项的子级列也撑满固定高度） */
const VIRTUAL_COLUMN_THRESHOLD = 50

/**
 * 面板容器 id：combobox 的 `aria-controls` 目标（展开态必填，axe aria-required-attr）。
 * 指向常驻的 `.panels` 容器而非单列 listbox——列随钻取增删、空态/加载态无列，
 * 引用单列会在这些状态悬空（`aria-valid-attr-value` 缺口）。id 在 shadow 根内作用域隔离。
 */
const PANELS_ID = 'oas-cascader-panels'

/** 枚举归一化：合法值原样返回，空/非法回落默认（静默，不告警） */
function pickValid(raw: string, fallback: string, valid: readonly string[]): string {
  return (valid as readonly string[]).includes(raw) ? raw : fallback
}

/** 选项行样式（非虚拟列渲染在组件自身 shadow；虚拟列需注入到 vlist shadow，两处共用） */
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
.option[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}
.option .label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.arrow {
  margin-inline-start: var(--oas-space-2);
  font-size: var(--oas-font-size-xs);
  color: inherit;
  opacity: 0.7;
  flex-shrink: 0;
  /* 装饰字形方向确定性：› 是 Bidi Mirroring 字符（RTL 下 UA 自动镜像为 ‹），不隔离则
     CSS scaleX(-1) 双重翻转回朝右；隔离后字形恒为 ›，朝向全权交给下方 transform 规则 */
  direction: ltr;
  unicode-bidi: isolate;
}
/* RTL 层级前进方向朝左：› 字符镜像朝左（面板在 portal 宿主 shadow 内，:host([data-rtl]) 不命中
   组件宿主——箭头渲染时按 isRtl 打元素级 data-rtl 标记，后代选择器在面板 shadow 内生效） */
.arrow[data-rtl] {
  transform: scaleX(-1);
}
/* 多选复选框（视觉态由行 aria-selected 驱动，样式与 tree-select 一致） */
.check {
  width: 16px;
  height: 16px;
  border: 1px solid var(--oas-color-border);
  border-radius: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--oas-color-text-on-primary);
  font-size: var(--oas-font-size-xs);
  box-sizing: border-box;
}
.option[aria-selected='true'] .check {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
}
.check.half {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  opacity: 0.6;
}
`

/** 虚拟列注入 oas-virtual-list 的 shadow：选项行占满 item、整行可高亮（对齐 select） */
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
  font-family: inherit;
  width: 240px;
  /* 面板高度 CSS 变量开口：宿主覆盖即可调高（默认 240px），不占属性 API（对齐 select） */
  --oas-cascader-dropdown-height: 240px;
}
:host([hidden]) {
  display: none;
}
.wrapper {
  position: relative;
}
.trigger {
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  min-height: var(--oas-control-height-md);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2);
  padding: 0 var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  cursor: pointer;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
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
.trigger[disabled] {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
/* ---- size 尺寸档位（默认 medium 走基础样式；高度对齐 --oas-control-height-* token） ---- */
:host([data-size='small']) .trigger {
  min-height: var(--oas-control-height-sm);
  font-size: var(--oas-font-size-sm);
}
:host([data-size='large']) .trigger {
  min-height: var(--oas-control-height-lg);
  font-size: var(--oas-font-size-lg);
}
/* ---- status 校验态：error / warning / success（error 兼容宿主 aria-invalid 通道） ---- */
:host([data-status='error']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([data-status='warning']) .trigger {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) .trigger:focus-visible {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([data-status='success']) .trigger {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) .trigger:focus-visible {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
:host([aria-invalid='true']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) .trigger[aria-expanded='true'] {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
.placeholder {
  color: var(--oas-color-text-secondary);
}
.value {
  display: flex;
  flex-wrap: wrap;
  gap: var(--oas-space-1);
  min-width: 0;
  flex: 1;
  text-align: start;
  /* 多行标签时省略单行末级文本 */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.4;
}
:host([max-tag-count]) .value {
  flex-wrap: nowrap;
  /* max-tag-count 折叠模式：单行不换行、不出横向滚动条，放不下的标签折叠为 +N */
  overflow: hidden;
}
.chevron {
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  /* 多行标签时箭头固定首行对齐，不随触发器长高漂浮（与 select 一致）；12px 为箭头高度 */
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
  flex-shrink: 0;
}
:host([data-size='small']) .chevron {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='large']) .chevron {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
}
.trigger[aria-expanded='true'] .chevron {
  transform: rotate(180deg);
}
/* 自定义后缀图标（template[slot="suffix-icon"]）：对齐 .chevron 的首行对齐与展开旋转样式 */
.suffix-icon {
  display: inline-flex;
  align-items: center;
  color: var(--oas-color-text-secondary);
  flex-shrink: 0;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
}
:host([data-size='small']) .suffix-icon {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='large']) .suffix-icon {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
}
.suffix-icon[hidden] {
  display: none;
}
.chevron[hidden] {
  display: none;
}
.trigger[aria-expanded='true'] .suffix-icon {
  transform: rotate(180deg);
}
/* ---- loading 加载态：触发器 spinner（替代 chevron 位）+ aria-busy；面板内显示加载占位 ---- */
.spinner {
  display: inline-block;
  box-sizing: border-box;
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: oas-cascader-spin 0.8s linear infinite;
  flex-shrink: 0;
  /* 多行标签时 spinner 固定首行对齐（与 .chevron 一致） */
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
}
:host([data-size='small']) .spinner {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='large']) .spinner {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
}
.spinner[hidden] {
  display: none;
}
@keyframes oas-cascader-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation-duration: 0.01ms;
  }
}
.clear-btn {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  color: var(--oas-color-text-secondary);
  font-size: 1em;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--oas-radius-sm);
  flex-shrink: 0;
  position: relative;
  /* 多行标签时清空按钮固定首行对齐（与 .chevron 一致） */
  align-self: flex-start;
  margin-top: calc((var(--oas-control-height-md) - 12px) / 2);
}
/* WCAG 2.5.8 目标尺寸（Minimum）：清空钮 16×12 → 命中区全指针 ≥24×24（::before 透明热区） */
.clear-btn::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
:host([data-size='small']) .clear-btn {
  margin-top: calc((var(--oas-control-height-sm) - 12px) / 2);
}
:host([data-size='large']) .clear-btn {
  margin-top: calc((var(--oas-control-height-lg) - 12px) / 2);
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
/* ---- 多选标签（chips） ---- */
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
.chip[hidden] {
  display: none;
}
.chip .chip-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.chip .remove {
  appearance: none;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0 2px;
  color: var(--oas-color-text-secondary);
  font-size: 1em;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  position: relative;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：chip 移除 × 12×12 → 命中区全指针 ≥24×24（::before 透明热区） */
.chip .remove::before {
  content: '';
  position: absolute;
  inset: 50% auto auto 50%;
  width: 24px;
  height: 24px;
  transform: translate(-50%, -50%);
}
.chip .remove:hover {
  color: var(--oas-color-text-primary);
}
.chip .remove:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
  border-radius: var(--oas-radius-sm);
}
/* 折叠计数 chip：仅在显式设置 max-tag-count 且需要折叠时插入 */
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
  cursor: default;
}
.chip-plus[hidden] {
  display: none;
}
/* 复用浮层定位引擎：fixed + computePosition 锚定 trigger 下方，逃出祖先 overflow 容器，
   空间不足自动翻转避让（与 combobox/select 同一浮层契约） */
.dropdown {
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
  padding: 0 var(--oas-space-1) var(--oas-space-1);
  min-width: 0 !important;
  top: auto !important;
  left: auto !important;
}
/* 多级面板在窄屏横向可滑：bottom-sheet 内容区纵向滚动，列级面板横向滚动互不干扰 */
:host([data-mobile-sheet]) .panels {
  max-width: 100%;
  overflow-x: auto;
}
:host([data-mobile-sheet]) .panel {
  flex-shrink: 0;
}
.search-input {
  box-sizing: border-box;
  width: 100%;
  height: var(--oas-control-height-md);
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
.search-input[hidden] {
  display: none;
}
.panels {
  display: flex;
}
.panel {
  min-width: 120px;
  max-height: var(--oas-cascader-dropdown-height, 240px);
  overflow-y: auto;
  padding: var(--oas-space-1);
}
.panel + .panel {
  border-inline-start: 1px solid var(--oas-color-border);
}
.search-results {
  min-width: 180px;
  max-height: 240px;
  overflow-y: auto;
  padding: var(--oas-space-1);
}
${OPTION_STYLE}
.empty {
  padding: var(--oas-space-3);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
  min-width: 120px;
}
/* 触摸目标抬升：coarse pointer 下级联选项行最小高度 ≥44px（token 开口可调） */
${TOUCH_TARGET_CSS}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .trigger:focus-visible,
  .clear-btn:focus-visible,
  .chip .remove:focus-visible,
  .search-input:focus {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 面板弹出方向合法值（12 向，对齐浮层引擎 Placement；非法值回落 bottom） */
const VALID_PLACEMENTS = [
  'top',
  'top-start',
  'top-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
  'right',
  'right-start',
  'right-end',
] as const

export class OASCascader extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'value',
      'placeholder',
      'options',
      'disabled',
      'change-on-select',
      'show-all-levels',
      'disabled-skip',
      'multiple',
      'check-strictly',
      'value-mode',
      'filterable',
      'clearable',
      'separator',
      'expand-trigger',
      'size',
      'status',
      'loading',
      'field-names',
      'open',
      'portal',
      'max-tag-count',
      // 能力缺口 P2：触发器可访问名称 / 面板 12 向弹出方向
      'label',
      'placement',
      // 能力缺口 ：面板列虚拟滚动（对齐 select 契约；长列窗口渲染 + item-height 定高）
      'virtual',
      'item-height',
      // dir：全局约定属性（不进 API 表），运行时切方向即时重判定（子菜单箭头镜像）
      'dir',
    ]
  }

  private triggerEl: HTMLButtonElement | null = null
  private dropdown: HTMLElement | null = null
  /** portal 会话：默认开启——面板移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private panelsEl: HTMLElement | null = null
  private searchInputEl: HTMLInputElement | null = null
  private spinnerEl: HTMLElement | null = null
  private chevronEl: HTMLElement | null = null
  private suffixIconEl: HTMLElement | null = null
  /** 移动端底部抽屉承载件（oas-bottom-sheet；PC 形态 passive 透传） */
  private sheetEl: OASBottomSheet | null = null
  private _options: CascaderOption[] = []

  /** Vue/React 会把 options 识别为实例属性走 property 赋值；setter 反射到 attribute 统一解析链路 */
  get options(): CascaderOption[] {
    return this._options
  }
  set options(value: CascaderOption[] | string) {
    this.setAttribute('options', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /** 懒加载函数（仅 property 通道） */
  private _load: CascaderLoadFn | null = null
  get load(): CascaderLoadFn | null {
    return this._load
  }
  set load(fn: CascaderLoadFn | null) {
    this._load = typeof fn === 'function' ? fn : null
    if (this.hasRendered) this.syncDropdown()
  }

  /** 自定义搜索过滤（仅 property 通道） */
  private _filter: CascaderFilterFn | null = null
  get filter(): CascaderFilterFn | null {
    return this._filter
  }
  set filter(fn: CascaderFilterFn | null) {
    this._filter = typeof fn === 'function' ? fn : null
    if (this.hasRendered && this.isOpen()) this.renderPanels()
  }

  override connectedCallback(): void {
    super.connectedCallback()
    // 升级前被赋过的函数 property（expando 遮蔽原型访问器，setter 不会触发）回收到 property 通道
    for (const name of ['load', 'filter'] as const) {
      if (Object.prototype.hasOwnProperty.call(this, name)) {
        const own = (this as unknown as Record<string, unknown>)[name]
        delete (this as unknown as Record<string, unknown>)[name]
        ;(this as unknown as Record<string, unknown>)[name] = own
      }
    }
  }

  private lastOpenState = false
  /** 组件内部正在写 open 属性（区分宿主受控写入；内部写入仍派发 open-change） */
  private internalOpenWrite = false
  /** 本次 update 的 open 变化来自宿主属性写入（不回派 open-change） */
  private openFromHost = false
  private activePath: string[] = []
  private activePanel = 0
  private activeRow = 0
  private panelsData: CascaderOption[][] = []
  private searchResults: string[][] = []
  private searchActive = 0
  /** 搜索词（filterable 时非空则渲染扁平路径结果） */
  private query = ''
  /** 组件内焦点在持标记（focusin/focusout 去重，组件内转移不误报） */
  private focusWithin = false
  /** field-names 字段别名（JSON attribute 通道，对齐 tree-select 契约；isLeaf 恒读原始键名） */
  private fields = { label: 'label', value: 'value', children: 'children', disabled: 'disabled' }
  /** 懒加载运行态：路径 → 已加载子级 / 加载中 / 根级加载中 */
  private loadedChildren = new Map<string, CascaderOption[]>()
  private loadingPaths = new Set<string>()
  private loadedRoots: CascaderOption[] | null = null
  private loadingRoot = false
  /** 悬停展开计时（expand-trigger=hover） */
  private hoverTimer: ReturnType<typeof setTimeout> | null = null
  private hoverPendingDepth: number | null = null

  /**
   * @apiProperty 当前值：单选为选中路径 `string[]`（无选中为空数组）；`multiple` 为选中
   * 路径集合 `string[][]`（与本组件 oas-change detail 形态一致）。
   */
  get value(): string[] | string[][] {
    return this.isMultiple() ? this.currentPaths() : this.currentPath()
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性（JSON）并强制 update 重渲触发器
   * 展示（chips/文本），不派发任何事件。单选接受路径数组 `string[]`；多选接受路径集合
   * `string[][]`（也容忍扁平 `string[]` 视为单条路径）。同值 `setAttribute` 不触发
   * attributeChangedCallback，显式 update 保证生效。
   */
  set value(v: string[] | string[][] | null) {
    // 运行时容忍 JSON 字符串：框架（Vue 按「key in el」）会把静态 value attribute 的 JSON 字符串
    // 直接写成 property。先 JSON.parse 归一（非法 → 回落属性通道，不覆盖既有受控值 + devWarn 一次）。
    let input: unknown = v
    if (typeof input === 'string') {
      const raw = input.trim()
      if (raw === '') {
        input = []
      } else {
        try {
          input = JSON.parse(raw)
        } catch {
          this.warnInvalidValue(v)
          return
        }
      }
    }
    if (input == null) input = []
    if (!Array.isArray(input)) {
      this.warnInvalidValue(v)
      return
    }
    const arr = input as unknown[]
    const nested = arr.length > 0 && Array.isArray(arr[0])
    if (this.isMultiple()) {
      let paths: string[][]
      if (nested) paths = arr.map((p) => (Array.isArray(p) ? p.map(String) : []))
      else if (arr.length) paths = [arr.map(String)]
      else paths = []
      this.setAttribute('value', JSON.stringify(paths))
    } else {
      let path: string[]
      if (nested) path = ((arr[0] as unknown[]) ?? []).map(String)
      else path = arr.map(String)
      this.setAttribute('value', JSON.stringify(path))
    }
    if (this.hasRendered) this.update()
  }

  /** 非法 value property 诊断：同值只告警一次，保留 no-op 语义（不覆盖属性通道既有受控值） */
  private warnInvalidValue(v: unknown): void {
    let key: string
    try {
      key = typeof v === 'string' ? v : (JSON.stringify(v) ?? String(v))
    } catch {
      key = String(v)
    }
    if (warnedInvalidValues.has(key)) return
    warnedInvalidValues.add(key)
    devWarn(
      '[oas-cascader] value property 收到非法数据（应为路径数组 / 路径集合或其 JSON 字符串），已忽略；' +
        '静态 JSON 属性通道仍是权威值',
    )
  }

  constructor() {
    super()
    // 宿主预设 open 属性时首帧即为展开态：不产生 open-change 事件（与受控组件惯例一致）
    this.lastOpenState = this.hasAttribute('open')
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <button class="trigger" part="trigger" type="button" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${PANELS_ID}">
          <span class="value" part="value"></span>
          <span class="clear-btn" part="clear" role="button" tabindex="0" hidden aria-label="">
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </span>
          <span class="spinner" part="spinner" aria-hidden="true" hidden></span>
          <svg class="chevron" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="suffix-icon" part="suffix-icon" hidden></span>
        </button>
        <oas-bottom-sheet part="sheet" passive>
          <div class="dropdown" part="dropdown" tabindex="-1">
            <input class="search-input" part="search-input" type="text" hidden autocomplete="off" />
            <div class="panels" part="panels" id="${PANELS_ID}"></div>
          </div>
        </oas-bottom-sheet>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定触发器/面板键盘/搜索/清空/外部点击事件（render 与水合路径共用） */
  private bind(): void {
    this.triggerEl = this.shadow.querySelector('.trigger')
    this.dropdown = this.shadow.querySelector('.dropdown')
    this.panelsEl = this.shadow.querySelector('.panels')
    this.searchInputEl = this.shadow.querySelector('.search-input')
    this.spinnerEl = this.shadow.querySelector('.spinner')
    this.chevronEl = this.shadow.querySelector('.chevron')
    this.suffixIconEl = this.shadow.querySelector('.suffix-icon')
    // 面板可达性锚点（幂等补齐）：水合接管旧快照时模板不重建，id/aria-controls 由这里兜底
    this.panelsEl?.setAttribute('id', PANELS_ID)
    this.triggerEl?.setAttribute('aria-controls', PANELS_ID)
    this.syncPanelNames()
    // 移动端底部抽屉承载件：oas-close（下滑/backdrop/Esc）→ 同步收起
    this.sheetEl = this.shadow.querySelector<OASBottomSheet>('oas-bottom-sheet')
    this.sheetEl?.addEventListener('oas-close', () => this.setOpen(false))

    this.dropdown?.addEventListener('keydown', (e: KeyboardEvent) => this.handleDropdownKey(e))
    this.triggerEl?.addEventListener('click', () => this.toggle())
    this.triggerEl?.addEventListener('keydown', (e: KeyboardEvent) => this.handleTriggerKey(e))
    this.shadow.querySelector('.clear-btn')?.addEventListener('click', (e) => {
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
    this.searchInputEl?.addEventListener('input', () => this.handleSearchInput())
    this.searchInputEl?.addEventListener('keydown', (e: KeyboardEvent) => this.handleSearchKey(e))
    // 焦点事件：组件整体获得/失去焦点派发 oas-focus / oas-blur（P1-22）
    //（trigger↔搜索框↔chip 按钮的组件内转移不误报，离开组件才 blur；对齐 select 同构）
    const wrapper = this.shadow.querySelector<HTMLElement>('.wrapper')
    wrapper?.addEventListener('focusin', () => {
      if (this.focusWithin) return
      this.focusWithin = true
      this.emit('focus', { value: this.isMultiple() ? this.currentPaths() : this.currentPath() })
    })
    wrapper?.addEventListener('focusout', (e: FocusEvent) => {
      if (!this.focusWithin) return
      const related = e.relatedTarget
      if (related instanceof Node && wrapper.contains(related)) return
      this.focusWithin = false
      this.emit('blur', { value: this.isMultiple() ? this.currentPaths() : this.currentPath() })
    })
    this.onCleanup(() => {
      removeOutsideDismiss(this.handleOutsideClick)
      document.removeEventListener('keydown', this.handleDocTabKey, true)
      this.cancelHover()
    })
    // 视口/指针形态变化（缩放/横竖屏/设备仿真）时重判定移动/PC 形态（不强刷）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
    // 视口 resize / 祖先滚动重定位（对齐 date-picker 先例）：capture 捕获滚动以覆盖任何可滚动祖先
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, { capture: true, passive: true })
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, { capture: true }))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（trigger/dropdown/panels/bottom-sheet 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.trigger')) return false
    if (!this.shadow.querySelector('.dropdown')) return false
    if (!this.shadow.querySelector('.panels')) return false
    if (!this.shadow.querySelector('oas-bottom-sheet')) return false
    this.bind()
    return true
  }

  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话（不留孤儿宿主）
    this.portalSession?.destroy()
    this.portalSession = null
    // 视口跟随摘除 + 在途 rAF 取消（幽灵全局监听族防线）
    this.releaseViewportFollow()
    super.disconnectedCallback()
  }

  /**
   * 断开重连重绑（core onReconnect 钩子）：cleanup 已摘掉外点/Tab 兜底、形态观察与视口跟随
   * 监听，重连须重挂（类字段引用 + addEventListener 规范去重，重挂不叠）；开态断连重连后
   * update → syncDropdown 路径自带 positionDropdown 重排，滚动跟随不失效。
   */
  protected override onReconnect(): void {
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, { capture: true, passive: true })
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, { capture: true }))
  }

  protected override update(): void {
    // 移动形态同步：coarse pointer（触屏）或窄视口（<768px）→ bottom-sheet 底部抽屉承载
    this.syncMobileMode()
    // 字段别名先行：options 解析依赖当前字段映射
    this.parseFieldNames()
    this.parseOptions()
    this.mirrorSizeStatus()
    this.searchInputEl?.setAttribute('aria-label', this.t('select.search'))
    this.syncTrigger()
    // 列名跟随触发器名（label/placeholder/locale 变化随 update 刷新；收起态无面板即空转）
    this.syncPanelNames()
    this.syncSuffixIcon()
    this.syncDropdown()
  }

  // ---------- 配置读取 ----------

  private isOpen(): boolean {
    return this.hasAttr('open')
  }

  private isMultiple(): boolean {
    return this.hasAttr('multiple')
  }

  private isStrictly(): boolean {
    return this.isMultiple() && this.hasAttr('check-strictly')
  }

  private valueModeSetting(): ValueMode {
    return pickValid(this.getAttr('value-mode', 'all'), 'all', VALID_VALUE_MODES) as ValueMode
  }

  private separatorText(): string {
    return this.getAttr('separator', ' / ')
  }

  /** 默认 true（完整路径，与存量行为一致）；show-all-levels="false" 收窄为仅末级 */
  private showAllLevelsOn(): boolean {
    return this.getAttr('show-all-levels', 'true') !== 'false'
  }

  private isFilterable(): boolean {
    return this.hasAttr('filterable')
  }

  private searchMode(): boolean {
    return this.isFilterable() && this.query.trim() !== ''
  }

  // ---------- 数据解析 ----------

  /**
   * field-names 字段别名解析（JSON attribute 通道，对齐 tree-select 既有契约）：
   * `{ label, value, children, disabled }` 四键可选，缺省/非法 JSON/非对象回落默认字段；
   * isLeaf/loaded 不参与别名（恒读原始键名，与 tree-select 契约一致）。
   */
  private parseFieldNames(): void {
    const def = { label: 'label', value: 'value', children: 'children', disabled: 'disabled' }
    const raw = this.getAttr('field-names', '')
    if (!raw) {
      this.fields = def
      return
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.fields = def
        return
      }
      const pick = (key: keyof typeof def): string => {
        const v = parsed[key]
        return typeof v === 'string' && v !== '' ? v : def[key]
      }
      this.fields = {
        label: pick('label'),
        value: pick('value'),
        children: pick('children'),
        disabled: pick('disabled'),
      }
    } catch {
      this.fields = def
    }
  }

  private parseOptions(): void {
    try {
      const parsed = JSON.parse(this.getAttr('options', '[]'))
      this._options = this.normalizeOptionList(parsed)
    } catch {
      this._options = []
    }
  }

  /** 按当前 field-names 别名归一为组件内部 option 形状（懒加载结果同样经此通道） */
  private normalizeOptionList(input: unknown): CascaderOption[] {
    if (!Array.isArray(input)) return []
    const out: CascaderOption[] = []
    for (const raw of input) {
      if (!raw || typeof raw !== 'object') continue
      const rec = raw as Record<string, unknown>
      const value = rec[this.fields.value]
      if (typeof value !== 'string') continue
      const node: CascaderOption = {
        label: typeof rec[this.fields.label] === 'string' ? (rec[this.fields.label] as string) : value,
        value,
      }
      if (rec[this.fields.disabled]) node.disabled = true
      if (rec['isLeaf'] === true) node.isLeaf = true
      const kids = rec[this.fields.children]
      if (Array.isArray(kids)) node.children = this.normalizeOptionList(kids)
      out.push(node)
    }
    return out
  }

  private currentPath(): string[] {
    try {
      const parsed = JSON.parse(this.getAttr('value', '[]'))
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []
    } catch {
      return []
    }
  }

  private currentPaths(): string[][] {
    try {
      const parsed = JSON.parse(this.getAttr('value', '[]'))
      return Array.isArray(parsed)
        ? parsed.filter((p): p is string[] => Array.isArray(p) && p.every((v) => typeof v === 'string'))
        : []
    } catch {
      return []
    }
  }

  // ---------- 树解析（含懒加载合并） ----------

  private roots(): CascaderOption[] {
    return this._options.length > 0 ? this._options : (this.loadedRoots ?? [])
  }

  /** 节点子级：静态 children 优先，其次懒加载结果（path 为到该节点的完整路径） */
  private childrenOf(option: CascaderOption, path: string[]): CascaderOption[] {
    if (option.children?.length) return option.children
    return this.loadedChildren.get(kOf(path)) ?? []
  }

  private needLazyLoad(path: string[], option: CascaderOption): boolean {
    if (option.children?.length) return false
    if (option.isLeaf === true) return false
    if (!this._load) return false
    const key = kOf(path)
    return !this.loadedChildren.has(key) && !this.loadingPaths.has(key)
  }

  private isExpandable(option: CascaderOption, path: string[]): boolean {
    if (option.children?.length) return true
    if (this.needLazyLoad(path, option)) return true
    return this.childrenOf(option, path).length > 0
  }

  private nodeAt(path: string[]): CascaderOption | undefined {
    let list = this.roots()
    let node: CascaderOption | undefined
    const walked: string[] = []
    for (const v of path) {
      node = list.find((o) => o.value === v)
      if (!node) return undefined
      walked.push(v)
      list = this.childrenOf(node, walked)
    }
    return node
  }

  /** 可勾选后代路径（排除 disabled 节点本身；disabled 子树的后代仍可勾选，与 tree-select 一致） */
  private selectableDescendantPaths(path: string[], node: CascaderOption): string[][] {
    const out: string[][] = []
    const walk = (list: CascaderOption[], prefix: string[]): void => {
      for (const o of list) {
        const p = [...prefix, o.value]
        if (!o.disabled) out.push(p)
        walk(this.childrenOf(o, p), p)
      }
    }
    walk(this.childrenOf(node, path), path)
    return out
  }

  // ---------- 勾选模型（多选） ----------

  /** 内部完整勾选键集（策略无关，驱动复选框展示）：value 出发的级联闭包 + 自底向上归一化 */
  private checkedKeySet(): Set<string> {
    const paths = this.currentPaths()
    if (this.isStrictly()) return new Set(paths.map(kOf))
    const checked = new Set<string>()
    for (const p of paths) {
      checked.add(kOf(p))
      const node = this.nodeAt(p)
      if (node) for (const d of this.selectableDescendantPaths(p, node)) checked.add(kOf(d))
    }
    this.normalizeCascade(checked)
    return checked
  }

  /** 自底向上归一化：全部可勾选子级选中时父级入集，否则移出（半选不出现在键集） */
  private normalizeCascade(checked: Set<string>): void {
    const walk = (list: CascaderOption[], prefix: string[]): void => {
      for (const o of list) {
        const path = [...prefix, o.value]
        const kids = this.childrenOf(o, path).filter((c) => !c.disabled)
        if (kids.length === 0) continue
        walk(kids, path)
        if (kids.every((k) => checked.has(kOf([...path, k.value])))) checked.add(kOf(path))
        else checked.delete(kOf(path))
      }
    }
    walk(this.roots(), [])
  }

  /** 勾选键集 → 按 value-mode 派生对外值（DFS 序）；树外未知路径原样保留 */
  private applyStrategy(checked: Set<string>): string[][] {
    const out: string[][] = []
    const mode = this.valueModeSetting()
    const walk = (list: CascaderOption[], prefix: string[]): void => {
      for (const o of list) {
        const path = [...prefix, o.value]
        const kids = this.childrenOf(o, path)
        if (checked.has(kOf(path))) {
          if (mode === 'onlyLeaf') {
            if (kids.length === 0) out.push(path)
          } else if (mode === 'parentFirst') {
            if (prefix.length === 0 || !checked.has(kOf(prefix))) out.push(path)
          } else {
            out.push(path)
          }
        }
        if (kids.length > 0) walk(kids, path)
      }
    }
    walk(this.roots(), [])
    const known = new Set(out.map(kOf))
    for (const p of this.currentPaths()) {
      if (!known.has(kOf(p)) && !this.nodeAt(p)) out.push(p)
    }
    return out
  }

  /** 展示用路径集：字面 value（chips 与 value 严格一致，与 tree-select 同约定）；
   *  级联收敛（子级全选父级进值）只在交互提交时发生，不改写宿主预设的展示 */
  private displayPaths(): string[][] {
    return this.currentPaths()
  }

  private isHalfChecked(path: string[], checked: Set<string>): boolean {
    if (this.isStrictly()) return false
    const node = this.nodeAt(path)
    if (!node) return false
    return this.selectableDescendantPaths(path, node).some((d) => checked.has(kOf(d)))
  }

  /** 切换勾选：strict 字面翻转；级联翻转整棵子树后归一化再按策略提交 */
  private toggleCheck(path: string[]): void {
    const key = kOf(path)
    if (this.isStrictly()) {
      const cur = this.currentPaths()
      const next = cur.some((p) => kOf(p) === key) ? cur.filter((p) => kOf(p) !== key) : [...cur, path]
      this.commitMultiple(next)
      return
    }
    const checked = this.checkedKeySet()
    const node = this.nodeAt(path)
    if (checked.has(key)) {
      checked.delete(key)
      if (node) for (const d of this.selectableDescendantPaths(path, node)) checked.delete(kOf(d))
    } else {
      // 级联模式下子级未加载的父节点语义不确定（无法级联到未知后代）：先展开加载，不做勾选
      if (node && this.needLazyLoad(path, node)) return
      checked.add(key)
      if (node) for (const d of this.selectableDescendantPaths(path, node)) checked.add(kOf(d))
    }
    this.normalizeCascade(checked)
    this.commitMultiple(this.applyStrategy(checked))
  }

  private commitMultiple(paths: string[][]): void {
    this.setAttribute('value', JSON.stringify(paths))
    this.emit('change', { value: paths })
  }

  private commitSingle(path: string[]): void {
    this.setAttribute('value', JSON.stringify(path))
    this.emit('change', { value: path })
    this.setOpen(false)
  }

  // ---------- 懒加载 ----------

  private ensureRootLazyLoad(): void {
    const fn = this._load
    if (!fn) return
    if (this.roots().length > 0 || this.loadedRoots || this.loadingRoot) return
    this.loadingRoot = true
    // 打开瞬间已渲染过空态：置 loading 后立即重渲染，保证首帧即「加载中」
    if (this.hasRendered && this.isOpen()) this.renderPanels()
    fn({ option: null, path: [], depth: 0 }).then(
      (children) => {
        this.loadedRoots = this.normalizeOptionList(children)
        this.loadingRoot = false
      },
      () => {
        this.loadingRoot = false
      },
    )
    // 加载落定后若仍展开则重渲染（.then 链尾统一处理）
    void this.rerenderAfterLoad()
  }

  private loadChildren(path: string[], option: CascaderOption): void {
    const fn = this._load
    if (!fn) return
    const key = kOf(path)
    this.loadingPaths.add(key)
    fn({ option, path, depth: path.length }).then(
      (children) => {
        this.loadedChildren.set(key, this.normalizeOptionList(children))
        this.loadingPaths.delete(key)
      },
      () => {
        this.loadingPaths.delete(key)
      },
    )
    void this.rerenderAfterLoad()
  }

  /** 懒加载链尾：冲刷微任务后在仍展开时重渲染面板 */
  private async rerenderAfterLoad(): Promise<void> {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, 0))
    if (this.isOpen()) this.renderPanels()
  }

  // ---------- 开合（受控 open 属性为唯一状态源） ----------

  /** 组件内部写 open（用户交互路径）：标记为内部写入，事件照常派发 */
  private setOpen(open: boolean): void {
    if (this.hasAttr('open') === open) return
    this.internalOpenWrite = true
    try {
      if (open) this.setAttribute('open', '')
      else this.removeAttribute('open')
    } finally {
      this.internalOpenWrite = false
    }
  }

  /** 受控 open：宿主直接写属性吸收状态时不回派 oas-open-change（host 已知，避免双向绑定回环） */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered && !this.internalOpenWrite) {
      this.openFromHost = true
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  private toggle(): void {
    if (this.injectDisabled()) return
    this.setOpen(!this.isOpen())
  }

  /** 展开态同步：面板显隐、aria、首帧渲染/聚焦、浮层定位、oas-open-change（仅状态翻转时派发） */
  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步（桌面展开且非 off → 面板移入宿主；移动形态/off/收起 → 拆会话还原） */
  private syncPortalSession(): void {
    const want = this.isOpen() && !this.isMobileSheet() && this.portalOn()
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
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
      component: 'cascader',
      style: STYLE,
      panel: this.dropdown,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      mirrorHostAttrs: ['data-size', 'data-status', 'data-mobile-sheet', 'dir'],
      inheritContext: true,
    })
  }

  /** 面板内后代查询（双位置） */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  private syncDropdown(): void {
    const dropdown = this.dropdown
    const trigger = this.triggerEl
    if (!dropdown || !trigger) {
      // 早退也要复位宿主写入标记，防残留吞掉下一次内部交互事件（对齐 dropdown）
      this.openFromHost = false
      return
    }
    const open = this.isOpen()
    const transitioned = open !== this.lastOpenState
    dropdown.classList.toggle('open', open)
    trigger.setAttribute('aria-expanded', String(open))
    this.syncPortalSession()
    if (this.searchInputEl) this.searchInputEl.hidden = !(open && this.isFilterable())
    if (transitioned && open) {
      this.initTrail()
      this.renderPanels()
      if (this.isFilterable()) this.searchInputEl?.focus()
      else dropdown.focus()
    }
    if (open) {
      addOutsideDismiss(this.handleOutsideClick)
      // Safari/WebKit 键盘可达兜底（document 级 capture，面板开着时挂、关闭时摘）：
      // 点击 trigger 不移动焦点（Safari/WebKit 平台惯例），面板打开后焦点仍在 body——
      // trigger/面板 keydown 通道全部收不到，Tab 后面板悬空不收。capture 才能在 document
      // 层先看到 body 上的 keydown。
      document.addEventListener('keydown', this.handleDocTabKey, true)
      this.ensureRootLazyLoad()
    } else {
      removeOutsideDismiss(this.handleOutsideClick)
      this.syncPortalSession()
      // 兜底监听随面板关闭摘除（与外点关闭完全同生命周期）
      document.removeEventListener('keydown', this.handleDocTabKey, true)
      this.cancelHover()
    }
    if (open && !transitioned) this.renderPanels()
    if (open) {
      // 移动形态：bottom-sheet 承载容器（设置 open 展开底部抽屉）；PC 形态：computePosition 锚定 trigger
      if (this.isMobileSheet()) {
        this.sheetEl?.setAttribute('open', '')
      } else {
        this.sheetEl?.removeAttribute('open')
        this.positionDropdown()
      }
    } else {
      this.sheetEl?.removeAttribute('open')
    }
    this.lastOpenState = open
    if (transitioned && !this.openFromHost) this.emit('open-change', { open })
    this.openFromHost = false
  }

  /** 移动形态判定：触屏（coarse pointer）或窄视口（<768px）→ 面板由 bottom-sheet 底部抽屉承载 */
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

  /** 打开时的浏览轨迹初始化：单选对齐当前值路径；多选对齐首个勾选路径 */
  private initTrail(): void {
    this.activePath = this.isMultiple() ? (this.currentPaths()[0] ?? []) : this.currentPath()
    this.activePanel = 0
    this.activeRow = 0
    this.query = ''
    this.searchActive = 0
    if (this.searchInputEl) this.searchInputEl.value = ''
  }

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    const inPortal = this.portalSession ? path.includes(this.portalSession.host) : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.setOpen(false)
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
    // Esc capture 补听（WebKit/Safari 平台惯例：鼠标点击 <button> 不移动焦点——展开后焦点
    // 仍在 body，本地 trigger/面板 keydown 通道收不到，与本函数 Tab 补听同源）。焦点在组件
    // 外且面板仍开只可能来自点击自身 trigger（外点已被 outside-dismiss 收面板）：capture
    // 阶段消费（防穿透关掉底层 modal）+ 关闭 + 焦点归还 trigger（对齐本地 Esc 路径）。
    // 焦点在组件内交本地通道处置。IME 组合期 Esc 用于取消组词，不关不消费。
    if (e.key === 'Escape') {
      if (isImeKeyEvent(e)) return
      if (e.defaultPrevented) return
      const path = e.composedPath()
      if (path.includes(this) || (this.portalSession && path.includes(this.portalSession.host))) return
      if (!this.isOpen()) return
      // 仅接管「焦点悬空在 body/documentElement」的 WebKit 点击未聚焦形态；
      // 焦点已被上层浮层/其他可聚焦元素接管（如后开的 modal B）时放行，交由 overlay-stack / 宿主处理
      const active = document.activeElement
      if (active && active !== document.body && active !== document.documentElement) return
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
      this.triggerEl?.focus()
      return
    }
    if (e.key !== 'Tab') return
    // 修饰键组合（切标签页等）非「离开面板」意图，不收面板
    if (e.altKey || e.ctrlKey || e.metaKey) return
    // 判定用 composedPath（而非 e.target + contains）：嵌套 shadow 场景 target 会 retarget
    // 到外层宿主导致误判「组件外」，与 handleOutsideClick 同款写法
    // portal 态：面板/宿主在 path 中但不在 this 内——按「组件内」判定
    const path = e.composedPath()
    if (path.includes(this) || (this.portalSession && path.includes(this.portalSession.host))) return
    this.setOpen(false)
  }

  /** 面板弹出方向：placement 属性（12 向，对齐浮层引擎 Placement），非法值回落 bottom。
   *  方法名避开 placement 属性同名（单词无大小写分叉，property 赋值 el.placement 会
   *  遮蔽原型方法，故不叫 placement()） */
  private placementMode(): Placement {
    const raw = this.getAttr('placement', 'bottom')
    return ((VALID_PLACEMENTS as readonly string[]).includes(raw) ? raw : 'bottom') as Placement
  }

  /** 复用浮层定位引擎：锚定 trigger，12 向 placement + 空间不足自动翻转/避让；最小宽度对齐 trigger（面板可自然加宽） */
  /**
   * 视口 resize / 祖先滚动重定位（rAF 节流：滚动事件高频，直调会每帧强制同步布局）。
   * capture 捕获以覆盖任何可滚动祖先——portal 面板 fixed 定位不随 overflow 容器滚动，
   * 祖先容器滚动时按触发器新 rect 重算否则脱锚（对齐 date-picker 同名先例）。
   * 类字段引用：addEventListener 规范去重 + onReconnect 幂等重挂。仅展开态有意义
   * （positionDropdown 内部自带移动形态 bottom-sheet 承载早退）。
   */
  private followRaf: number | null = null
  private repositionOnViewportChange = (): void => {
    if (this.followRaf != null) cancelAnimationFrame(this.followRaf)
    this.followRaf = requestAnimationFrame(() => {
      this.followRaf = null
      if (this.isOpen()) this.positionDropdown()
    })
  }

  /** 摘除视口跟随并清挂起重定位（断连统一收尾，幂等） */
  private releaseViewportFollow(): void {
    window.removeEventListener('resize', this.repositionOnViewportChange)
    window.removeEventListener('scroll', this.repositionOnViewportChange, { capture: true })
    if (this.followRaf != null) {
      cancelAnimationFrame(this.followRaf)
      this.followRaf = null
    }
  }

  private positionDropdown(): void {
    if (this.isMobileSheet()) return // 移动形态由 bottom-sheet 承载，跳过 fixed 锚定
    if (!this.dropdown || !this.triggerEl) return
    const anchorRect = this.triggerEl.getBoundingClientRect()
    const panelRect = this.dropdown.getBoundingClientRect()
    const { top, left } = computePosition(
      anchorRect,
      panelRect,
      this.placementMode(),
      getViewportRect(),
      undefined,
      undefined,
      { direction: resolveDirection(this) },
    )
    this.dropdown.style.top = `${top}px`
    this.dropdown.style.left = `${left}px`
    this.dropdown.style.minWidth = `${anchorRect.width}px`
  }

  // ---------- 面板渲染 ----------

  private renderPanels(): void {
    const container = this.panelsEl
    if (!container) return
    container.innerHTML = ''
    this.panelsData = []
    this.searchResults = []

    // 显式 loading（P1-20）：宿主数据加载中，面板只显示加载占位（复用 loading.loading 文案）
    if (this.hasAttr('loading')) {
      container.appendChild(this.statusEl(this.t('loading.loading')))
      if (this.isOpen()) this.positionDropdown()
      return
    }

    if (this.searchMode()) {
      this.renderSearchResults(container)
      if (this.isOpen()) this.positionDropdown()
      return
    }

    const roots = this.roots()
    if (roots.length === 0) {
      container.appendChild(this.statusEl(this.loadingRoot ? this.t('loading.loading') : this.t('empty.noData')))
      if (this.isOpen()) this.positionDropdown()
      return
    }

    let list = roots
    for (let depth = 0; ; depth++) {
      this.renderColumn(container, list, depth)
      this.panelsData.push(list)
      const sel = this.activePath[depth]
      if (sel === undefined) break
      const node = list.find((o) => o.value === sel)
      if (!node) break
      const childPath = this.activePath.slice(0, depth + 1)
      const kids = this.childrenOf(node, childPath)
      if (kids.length > 0) {
        list = kids
        continue
      }
      if (this.loadingPaths.has(kOf(childPath))) {
        const loading = this.statusEl(this.t('loading.loading'))
        loading.classList.add('panel', 'loading-col')
        loading.removeAttribute('role')
        container.appendChild(loading)
      }
      break
    }
    this.syncActiveHighlight()
    if (this.isOpen()) this.positionDropdown()
  }

  private statusEl(text: string): HTMLElement {
    const status = document.createElement('div')
    status.className = 'empty'
    status.setAttribute('role', 'status')
    status.textContent = text
    return status
  }

  /**
   * 面板列可访问名：镜像触发器名（触发器的 aria-label 已是「外部 label > label 属性 > 值文本 >
   * placeholder」的解析结果），不引入新文案。role=listbox 无名即 axe aria-input-field-name（serious）。
   */
  private panelName(): string {
    const named = this.triggerEl?.getAttribute('aria-label')?.trim() ?? ''
    return named || this.getAttr('placeholder', this.t('cascader.placeholder'))
  }

  /** 已渲染列名重同步（触发器改名后调用；搜索态结果列同在 `.panels` 容器内，一并覆盖；
   *  虚拟列的可见 listbox 在 vlist shadow 内（panel 已降级 group）——经 items-aria-label 同步，
   * 改名不停旧值（终审实抓） */
  private syncPanelNames(): void {
    const container = this.panelsEl
    if (!container) return
    const name = this.panelName()
    for (const box of container.querySelectorAll<HTMLElement>('[role="listbox"]')) {
      if (box.getAttribute('aria-label') !== name) box.setAttribute('aria-label', name)
    }
    for (const vlist of container.querySelectorAll<HTMLElement>('oas-virtual-list')) {
      if (vlist.getAttribute('items-aria-label') !== name) vlist.setAttribute('items-aria-label', name)
    }
  }

  /**
   * 选项行 label 渲染：template[slot="option"] 克隆 + [data-option-label] 绑定展示文本，
   * 缺省回落纯文本（对齐 select/tree-select 的模板惯例；面板行与搜索结果行两路共用）。
   * 克隆走共享工具，兼容静态 HTML（content）与框架 CSR 直插（元素 childNodes）双形态。
   */
  private fillOptionLabel(labelEl: HTMLElement, text: string): void {
    const tpl = this.querySelector('template[slot="option"]')
    if (tpl instanceof HTMLTemplateElement) {
      labelEl.appendChild(cloneSlotContent(tpl))
      const binder = labelEl.querySelector('[data-option-label]')
      if (binder) binder.textContent = text
    } else {
      labelEl.textContent = text
    }
  }

  /** 虚拟滚动定高：默认 36（与 oas-virtual-list 默认一致，匹配选项行视觉高度；对齐 select） */
  private virtualItemHeight(): number {
    const raw = this.getAttr('item-height', '36')
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? 36 : n
  }

  /** 面板高度：--oas-cascader-dropdown-height CSS 变量开口（默认 240px，对齐 select）。
   *  computed 优先（覆盖继承/类样式等场景），inline style 兜底（宿主直设 host 内联的主通道） */
  private dropdownHeight(): number {
    const raw =
      getComputedStyle(this).getPropertyValue('--oas-cascader-dropdown-height').trim() ||
      this.style.getPropertyValue('--oas-cascader-dropdown-height').trim()
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) || n <= 0 ? 240 : n
  }

  private renderColumn(container: HTMLElement, list: CascaderOption[], depth: number): void {
    const panel = document.createElement('div')
    panel.className = 'panel'
    panel.setAttribute('part', 'panel')
    panel.setAttribute('role', 'listbox')
    // 列名镜像触发器可访问名（role=listbox 无名 → axe aria-input-field-name）
    panel.setAttribute('aria-label', this.panelName())
    if (this.isMultiple()) panel.setAttribute('aria-multiselectable', 'true')
    const checked = this.checkedKeySet()
    const selected = this.activePath[depth]
    // 列虚拟滚动（对齐 select 契约）：长列复用 oas-virtual-list 仅渲染可见窗口；
    // 短列（≤阈值）全量渲染，避免 1~2 项的子级列也撑满固定高度
    const useVirtual = this.hasAttr('virtual') && list.length > VIRTUAL_COLUMN_THRESHOLD
    const vlist = useVirtual ? this.buildVirtualColumn(panel, list, depth, checked, selected) : null
    container.appendChild(panel)
    if (vlist) {
      // panel 入文档后 vlist 才连接并同步渲染窗口：此刻注入行样式并喂入数据
      const ok = this.connectVirtualColumn(vlist, list)
      if (!ok) {
        // vlist 不可用（未升级/无 shadow，防御性回退）：清半建态，回退全量渲染
        panel.innerHTML = ''
        panel.style.maxHeight = ''
        panel.style.overflow = ''
        this.renderRowsInto(panel, list, depth, checked, selected)
      }
      return
    }
    this.renderRowsInto(panel, list, depth, checked, selected)
  }

  /** 非虚拟列：全量逐行渲染（也在虚拟回退路径复用） */
  private renderRowsInto(
    panel: HTMLElement,
    list: CascaderOption[],
    depth: number,
    checked: Set<string>,
    selected: string | undefined,
  ): void {
    list.forEach((option, index) => {
      const path = [...this.activePath.slice(0, depth), option.value]
      panel.appendChild(this.createRow(option, path, depth, index, checked, selected))
    })
  }

  /**
   * 虚拟列准备（panel 尚未入文档）：解除面板自身 max-height/overflow（滚动交给 vlist 视口，
   * 避免嵌套滚动条）+ 建 vlist 元素 + 挂 oas-item 监听（连接即同步渲染，监听必须先于连接）。
   */
  private buildVirtualColumn(
    panel: HTMLElement,
    list: CascaderOption[],
    depth: number,
    checked: Set<string>,
    selected: string | undefined,
  ): OASVirtualList {
    panel.style.maxHeight = 'none'
    panel.style.overflow = 'visible'
    const vlist = document.createElement('oas-virtual-list') as OASVirtualList
    vlist.className = 'vlist'
    vlist.setAttribute('part', 'virtual-list')
    vlist.setAttribute('height', String(this.dropdownHeight()))
    vlist.setAttribute('item-height', String(this.virtualItemHeight()))
    vlist.addEventListener('oas-item', ((
      e: CustomEvent<{ index: number; item: CascaderOption; element: HTMLElement }>,
    ) => {
      const detail = e.detail
      if (!detail || !detail.item || !detail.element) return
      const path = [...this.activePath.slice(0, depth), detail.item.value]
      const row = this.createRow(detail.item, path, depth, detail.index, checked, selected)
      detail.element.appendChild(row)
      // 窗口重渲染后高亮态由本处落定（滚动/下钻后 active 行回到窗口时保持高亮）
      if (depth === this.activePanel && detail.index === this.activeRow) row.classList.add('active')
    }) as EventListener)
    panel.appendChild(vlist)
    return vlist
  }

  /** vlist 连接后收尾：注入行样式 + 视口键盘可达性交给 dropdown 键盘流 + 喂数据。不可用时返回 false */
  private connectVirtualColumn(vlist: OASVirtualList, list: CascaderOption[]): boolean {
    const vroot = vlist.shadowRoot
    if (!vroot) return false
    if (!vroot.querySelector('style[data-oas-cascader-rows]')) {
      const style = document.createElement('style')
      style.setAttribute('data-oas-cascader-rows', '')
      style.textContent = VIRTUAL_ROW_STYLE
      vroot.appendChild(style)
    }
    // 视口保持默认可 Tab 聚焦（vlist viewportFocusable 默认 true）：搜索/长列溢出时视口
    // 是滚动区，不可聚焦触 axe scrollable-region-focusable（serious，交互态门禁实抓）；
    // 选项高亮跟随仍由 dropdown 键盘流写 scrollTop（scrollActiveRowIntoView），两者不冲突
    // 虚拟列：可见 role=listbox 在 vlist shadow 内（select 虚拟模式同款，axe 实证干净）——
    // 宿主 panel 降级 group（listbox 空直接子节点触发 aria-required-children），可访问名
    // 经 items-aria-label 透传；行 role 走 item-role=presentation（行内 .option 自带 role=option）
    const panelEl = vlist.parentElement
    if (panelEl && panelEl.getAttribute('role') === 'listbox') {
      panelEl.setAttribute('role', 'group')
      panelEl.setAttribute('aria-label', this.panelName())
    }
    vlist.setAttribute('items-role', 'listbox')
    vlist.setAttribute('item-role', 'presentation')
    vlist.setAttribute('items-aria-label', this.panelName())
    vlist.items = list
    return true
  }

  /** 构建一个选项行（多选含复选框；展开式节点带箭头），click/mouseenter 行为按模式分派 */
  private createRow(
    option: CascaderOption,
    path: string[],
    depth: number,
    index: number,
    checked: Set<string>,
    selected: string | undefined,
  ): HTMLElement {
    const expandable = this.isExpandable(option, path)
    const row = document.createElement('div')
    row.className = 'option'
    row.setAttribute('role', 'option')
    row.setAttribute('aria-selected', String(this.isMultiple() ? checked.has(kOf(path)) : option.value === selected))
    row.setAttribute('aria-disabled', String(option.disabled ?? false))
    row.setAttribute('data-index', String(index))

    if (this.isMultiple()) {
      const check = document.createElement('span')
      check.className = 'check'
      check.setAttribute('aria-hidden', 'true')
      const on = checked.has(kOf(path))
      const half = !on && this.isHalfChecked(path, checked)
      check.classList.toggle('half', half)
      check.textContent = on ? '✓' : half ? '—' : ''
      check.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation()
        if (option.disabled) return
        this.toggleCheck(path)
      })
      row.appendChild(check)
    }

    const label = document.createElement('span')
    label.className = 'label'
    this.fillOptionLabel(label, option.label)
    row.appendChild(label)

    if (expandable) {
      const arrow = document.createElement('span')
      arrow.className = 'arrow'
      arrow.setAttribute('aria-hidden', 'true')
      // RTL 元素级镜像标记：面板（含 .arrow）在 portal 宿主 shadow 内，:host([data-rtl]) 不命中
      // 组件宿主——按组件实例的 isRtl 打标，面板 shadow 里的 .arrow[data-rtl] 规则据此生效
      arrow.toggleAttribute('data-rtl', isRtl(this))
      arrow.textContent = '›'
      row.appendChild(arrow)
    }

    row.addEventListener('click', () => {
      if (option.disabled) return
      if (expandable) {
        this.drill(depth, option)
        // 单选 + change-on-select：点击任意层级（含父级）立即提交当前路径
        if (!this.isMultiple() && this.hasAttr('change-on-select')) this.commitSingle([...this.activePath])
        return
      }
      if (this.isMultiple()) this.toggleCheck(path)
      else this.commitSingle(path)
    })

    row.addEventListener('mouseenter', () => {
      // 同列/更浅列的悬停取代 pending 展开；更深列（子级面板内）不打断父级
      if (this.hoverPendingDepth !== null && depth <= this.hoverPendingDepth) this.cancelHover()
      if (this.getAttr('expand-trigger', 'click') !== 'hover' || option.disabled || !expandable) return
      this.scheduleHoverExpand(depth, option)
    })

    return row
  }

  private renderSearchResults(container: HTMLElement): void {
    this.searchResults = this.searchResultPaths()
    if (this.searchResults.length === 0) {
      container.appendChild(this.statusEl(this.t('select.noMatch')))
      return
    }
    const listbox = document.createElement('div')
    listbox.className = 'search-results'
    listbox.setAttribute('role', 'listbox')
    // 搜索结果列名同镜像触发器（role=listbox 无名 → axe aria-input-field-name）
    listbox.setAttribute('aria-label', this.panelName())
    if (this.isMultiple()) listbox.setAttribute('aria-multiselectable', 'true')
    const checked = this.checkedKeySet()
    const singleValue = kOf(this.currentPath())
    this.searchResults.forEach((path, index) => {
      const row = document.createElement('div')
      row.className = 'option'
      row.setAttribute('role', 'option')
      row.setAttribute('aria-selected', String(this.isMultiple() ? checked.has(kOf(path)) : kOf(path) === singleValue))
      row.setAttribute('data-index', String(index))
      if (index === this.searchActive) row.classList.add('active')
      const label = document.createElement('span')
      label.className = 'label'
      this.fillOptionLabel(label, this.pathToText(path))
      row.appendChild(label)
      row.addEventListener('click', () => {
        if (this.isMultiple()) this.toggleCheck(path)
        else this.commitSingle(path)
      })
      row.addEventListener('mousemove', () => {
        if (this.searchActive === index) return
        this.searchActive = index
        this.syncSearchActive()
      })
      listbox.appendChild(row)
    })
    container.appendChild(listbox)
    this.syncSearchActive()
  }

  /** 搜索：路径各级 label 拼接匹配（默认），或 el.filter 自定义（仅已加载节点参与） */
  private searchResultPaths(): string[][] {
    const query = this.query.trim()
    const out: string[][] = []
    const lower = query.toLowerCase()
    const walk = (list: CascaderOption[], prefix: string[], optPath: CascaderOption[]): void => {
      for (const o of list) {
        const path = [...prefix, o.value]
        const op = [...optPath, o]
        const hit = this._filter ? this._filter(query, op) : op.some((n) => n.label.toLowerCase().includes(lower))
        if (hit) out.push(path)
        walk(this.childrenOf(o, path), path, op)
      }
    }
    walk(this.roots(), [], [])
    return out
  }

  // ---------- 交互 ----------

  private drill(depth: number, option: CascaderOption): void {
    this.cancelHover()
    this.activePath[depth] = option.value
    this.activePath.length = depth + 1
    this.activePanel = depth + 1
    this.activeRow = 0
    const path = [...this.activePath]
    if (this.needLazyLoad(path, option)) this.loadChildren(path, option)
    this.renderPanels()
  }

  private scheduleHoverExpand(depth: number, option: CascaderOption): void {
    this.cancelHover()
    this.hoverPendingDepth = depth
    this.hoverTimer = setTimeout(() => {
      this.hoverTimer = null
      this.hoverPendingDepth = null
      this.drill(depth, option)
    }, HOVER_EXPAND_DELAY)
  }

  private cancelHover(): void {
    if (this.hoverTimer !== null) {
      clearTimeout(this.hoverTimer)
      this.hoverTimer = null
    }
    this.hoverPendingDepth = null
  }

  private handleTriggerKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    // 展开态 Tab（trigger 本体/清空钮/chip 移除钮上同规）：先收面板再放行（不 preventDefault）——
    // 浏览器在默认行为里计算 Tab 目标时面板区已不可见，原生顺序导航落到面板外下一可聚焦元素
    // （Shift+Tab 反向同理）。内嵌按钮的早退豁免只适用于 Enter/Space 触发原生按钮行为，Tab 必须先走
    // 收面板。关闭态无面板可收，不派发事件（幂等放行）。
    if (e.key === 'Tab') {
      if (this.isOpen()) this.setOpen(false)
      return
    }
    // 焦点在 trigger 内嵌按钮（清空/移除 chip）时不响应，交给按钮原生行为
    if ((e.target as Element).closest('.clear-btn, .chip .remove')) return
    if (e.key === 'Escape') {
      // 开态才消费：真实收起面板（preventDefault + stopPropagation，事件不再传给底层
      // modal/drawer）；关闭态不吞 Esc、不派发事件（Esc 继续传给底层浮层）
      if (!this.isOpen()) return
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
    } else if (!this.isOpen()) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        this.setOpen(true)
      }
    }
  }

  private handleDropdownKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    // 搜索框自有键盘流（见 handleSearchKey），不在此重复处理
    if (e.target === this.searchInputEl) return
    if (e.key === 'Tab') {
      // 展开态 Tab（焦点在面板容器 tabindex=-1 上，含 Shift+Tab 反向）：先收面板 + 焦点还
      // trigger，不 preventDefault——容器随面板 display:none 隐藏，不还焦则浏览器以隐藏内节点
      // 为起点算 Tab 目标会落 body；还焦后顺序导航从 trigger 继续。
      this.setOpen(false)
      this.triggerEl?.focus()
      return
    }
    if (this.searchMode()) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        this.moveSearch(1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        this.moveSearch(-1)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        this.selectSearchActive()
      } else if (e.key === 'Escape') {
        // 搜索态首次 Esc = 清 query（可见动作即消费，不传给底层 modal/drawer）
        e.preventDefault()
        e.stopPropagation()
        this.clearQuery()
      }
      return
    }
    const panels = this.panelsData
    if (e.key === 'Escape') {
      // 开态真实收起即消费：preventDefault + stopPropagation（事件不再传给底层 modal/drawer）
      e.preventDefault()
      e.stopPropagation()
      this.setOpen(false)
      this.triggerEl?.focus()
      return
    }
    if (panels.length === 0) return
    const panel = panels[this.activePanel] ?? panels[panels.length - 1]!
    const enabled = panel.map((o, idx) => (o.disabled ? -1 : idx)).filter((i) => i >= 0)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const cur = enabled.indexOf(this.activeRow)
      this.activeRow = enabled[(cur + 1) % enabled.length] ?? enabled[0] ?? 0
      this.syncActiveHighlight()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const cur = enabled.indexOf(this.activeRow)
      this.activeRow = enabled[(cur - 1 + enabled.length) % enabled.length] ?? enabled[enabled.length - 1] ?? 0
      this.syncActiveHighlight()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      const option = panel[this.activeRow]
      if (!option || option.disabled) return
      const path = [...this.activePath.slice(0, this.activePanel), option.value]
      if (this.isExpandable(option, path)) this.drill(this.activePanel, option)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      if (this.activePanel > 0) {
        this.activePanel -= 1
        this.activeRow = 0
        this.activePath.length = this.activePanel
        this.renderPanels()
      } else {
        this.setOpen(false)
      }
    } else if (e.key === 'Enter' || (e.key === ' ' && this.isMultiple())) {
      e.preventDefault()
      this.activateRow()
    }
  }

  /** 面板高亮行激活（Enter/Space）：等价于点击该行（多选=勾选，单选=下钻/提交） */
  private activateRow(): void {
    const panel = this.panelsData[this.activePanel]
    const option = panel?.[this.activeRow]
    if (!option || option.disabled) return
    const path = [...this.activePath.slice(0, this.activePanel), option.value]
    const expandable = this.isExpandable(option, path)
    if (expandable) {
      if (this.isMultiple()) {
        // 级联模式下子级未加载的父节点不可直接勾选 → 转为下钻（触发加载）
        if (!this.isStrictly() && this.needLazyLoad(path, option)) {
          this.drill(this.activePanel, option)
          return
        }
        this.toggleCheck(path)
        return
      }
      if (this.hasAttr('change-on-select')) {
        this.commitSingle(path)
        return
      }
      this.drill(this.activePanel, option)
      return
    }
    if (this.isMultiple()) this.toggleCheck(path)
    else this.commitSingle(path)
  }

  private handleSearchInput(): void {
    if (!this.searchInputEl) return
    this.query = this.searchInputEl.value
    this.searchActive = 0
    this.emit('search', { value: this.query })
    this.renderPanels()
  }

  private handleSearchKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      // IME 组合中的 Esc 用于取消组词，不消费不清 query（面板保持打开）
      if (isImeKeyEvent(e)) return
      e.preventDefault()
      e.stopPropagation()
      if (this.query.trim() !== '') this.clearQuery()
      else {
        this.setOpen(false)
        this.triggerEl?.focus()
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      this.moveSearch(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      this.moveSearch(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      this.selectSearchActive()
    } else if (e.key === 'Tab') {
      // 展开态 Tab：先收面板 + 焦点还 trigger，不 preventDefault——搜索框随面板 display:none
      // 隐藏，不把焦点还回 trigger，浏览器会以 display:none 内节点为起点算 Tab 目标而落 body；
      // 还焦后浏览器从 trigger 起算下一可聚焦元素（Shift+Tab 反向同理）。IME 组合期交还输入法。
      if (!isImeKeyEvent(e)) {
        this.setOpen(false)
        this.triggerEl?.focus()
      }
    }
  }

  private moveSearch(dir: 1 | -1): void {
    const n = this.searchResults.length
    if (n === 0) return
    this.searchActive = (this.searchActive + dir + n) % n
    this.syncSearchActive()
  }

  private selectSearchActive(): void {
    const path = this.searchResults[this.searchActive]
    if (!path) return
    if (this.isMultiple()) this.toggleCheck(path)
    else this.commitSingle(path)
  }

  private clearQuery(): void {
    this.query = ''
    if (this.searchInputEl) {
      this.searchInputEl.value = ''
      this.searchInputEl.focus()
    }
    this.renderPanels()
  }

  /**
   * 键盘高亮增量同步：面板行（列内 active 行）或搜索结果行。
   * 虚拟列下行在 vlist shadow 内（open shadow 可跨根查询），按 data-index 精确匹配——
   * 旧实现的「按渲染行位置夹取 activeRow」在窗口渲染下会错位（窗口只是全集子序列），已改精确匹配；
   * 高亮行不在窗口时由 scroll 跟随把窗口带过来（oas-item 重渲染时按 activeRow 落 active class）。
   */
  private syncActiveHighlight(): void {
    if (this.searchMode()) {
      this.syncSearchActive()
      return
    }
    const panel = this.dropdown?.querySelectorAll<HTMLElement>('.panel')[this.activePanel]
    if (!panel) return
    const rowsEl = [...panel.querySelectorAll<HTMLElement>('.option[data-index]')]
    for (const vl of panel.querySelectorAll('oas-virtual-list')) {
      const vroot = (vl as OASVirtualList).shadowRoot
      if (vroot) rowsEl.push(...vroot.querySelectorAll<HTMLElement>('.option[data-index]'))
    }
    for (const r of rowsEl) {
      r.classList.toggle('active', Number(r.getAttribute('data-index')) === this.activeRow)
    }
    // 滚动跟随无条件执行（对齐 select 机制）：activeRow 不在窗口时先把视口带过去，
    // vlist 随 scroll 重算窗口，oas-item 重渲染时按 activeRow 落 active class
    this.scrollActiveRowIntoView(panel, this.activeRow)
  }

  /** 高亮行滚动跟随：虚拟列写 vlist 视口 scrollTop（对齐 select 机制），普通列走 scrollIntoView */
  private scrollActiveRowIntoView(panel: HTMLElement, index: number): void {
    const vlist = panel.querySelector('oas-virtual-list') as OASVirtualList | null
    if (vlist) {
      const ih = this.virtualItemHeight()
      const vp = vlist.shadowRoot?.querySelector<HTMLElement>('.viewport')
      if (!vp) return
      const top = index * ih
      const vh = vp.clientHeight || 240
      const cur = vp.scrollTop
      if (top < cur) vp.scrollTop = Math.max(0, top)
      else if (top + ih > cur + vh) vp.scrollTop = Math.max(0, top + ih - vh)
      return
    }
    panel.querySelector<HTMLElement>(`.option[data-index="${index}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }

  private syncSearchActive(): void {
    const box = this.dropdown?.querySelector<HTMLElement>('.search-results')
    if (!box) return
    for (const r of box.querySelectorAll<HTMLElement>('.option')) {
      r.classList.toggle('active', Number(r.getAttribute('data-index')) === this.searchActive)
    }
  }

  // ---------- 触发器 ----------

  private mirrorSizeStatus(): void {
    // size 就近读取 config-provider 注入（与全局密度联动），status 仅自身属性
    const size = normalizeSize(this.injectValue('size', 'medium'), VALID_SIZES, 'medium')
    this.setAttribute('data-size', size)
    const status = pickValid(this.getAttr('status', ''), '', VALID_STATUSES)
    if (status) this.setAttribute('data-status', status)
    else this.removeAttribute('data-status')
    // error 态同步 trigger aria-invalid（warning/success 不是「无效」语义，不标）
    if (this.triggerEl) {
      if (status === 'error') this.triggerEl.setAttribute('aria-invalid', 'true')
      else this.triggerEl.removeAttribute('aria-invalid')
    }
  }

  private pathLabels(path: string[]): string[] {
    const labels: string[] = []
    let list = this.roots()
    const walked: string[] = []
    for (const v of path) {
      const node = list.find((o) => o.value === v)
      labels.push(node?.label ?? v)
      if (!node) {
        list = []
        continue
      }
      walked.push(v)
      list = this.childrenOf(node, walked)
    }
    return labels
  }

  private pathToText(path: string[]): string {
    const labels = this.pathLabels(path)
    return this.showAllLevelsOn() ? labels.join(this.separatorText()) : (labels[labels.length - 1] ?? '')
  }

  private intAttr(name: string): number | null {
    const raw = this.getAttr(name, '').trim()
    if (raw === '') return null
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? null : n
  }

  private syncTrigger(): void {
    if (!this.triggerEl) return
    const placeholder = this.getAttr('placeholder', this.t('cascader.placeholder'))
    // label：触发器可访问名称（对齐 oas-select 契约），优先于占位/值文本回退
    const label = this.getAttr('label', '')
    const disabled = this.injectDisabled()
    const valueEl = this.triggerEl.querySelector<HTMLElement>('.value')!
    this.triggerEl.disabled = disabled

    // loading 加载态（P1-20）：触发器 spinner 替代 chevron 位 + aria-busy 播报忙态
    const loading = this.hasAttr('loading')
    if (this.spinnerEl) this.spinnerEl.hidden = !loading
    if (loading) this.triggerEl.setAttribute('aria-busy', 'true')
    else this.triggerEl.removeAttribute('aria-busy')

    const hasValue = this.isMultiple() ? this.currentPaths().length > 0 : this.currentPath().length > 0
    const clearBtn = this.shadow.querySelector<HTMLElement>('.clear-btn')
    if (clearBtn) {
      clearBtn.hidden = !(this.hasAttr('clearable') && !disabled && hasValue)
      clearBtn.setAttribute('aria-label', this.t('input.clear'))
    }

    if (!hasValue) {
      valueEl.innerHTML = ''
      const ph = document.createElement('span')
      ph.className = 'placeholder'
      ph.textContent = placeholder
      valueEl.appendChild(ph)
      this.triggerEl.setAttribute('aria-label', label || placeholder)
      return
    }

    if (this.isMultiple()) {
      this.renderChips(valueEl)
      this.triggerEl.setAttribute(
        'aria-label',
        label ||
          this.displayPaths()
            .map((p) => this.pathToText(p))
            .join('、'),
      )
    } else {
      const text = this.pathToText(this.currentPath())
      valueEl.textContent = text
      this.triggerEl.setAttribute('aria-label', label || text)
    }
  }

  /**
   * 后缀图标同步：template[slot="suffix-icon"] 替换默认 chevron（展开旋转样式同容器生效）；
   * loading 时自定义图标与 chevron 一并让位 spinner。
   * 克隆走共享工具，兼容静态 HTML（content）与框架 CSR 直插（元素 childNodes）双形态。
   * 注意 chevron 是 svg：SVGElement 无 hidden IDL 属性（属性赋值是 expando 假隐藏），显隐一律走 attribute。
   */
  private syncSuffixIcon(): void {
    const tpl = this.querySelector('template[slot="suffix-icon"]')
    const custom = tpl instanceof HTMLTemplateElement ? tpl : null
    const hasCustom = custom !== null
    const loading = this.hasAttr('loading')
    if (this.suffixIconEl) {
      this.suffixIconEl.innerHTML = ''
      if (custom) this.suffixIconEl.appendChild(cloneSlotContent(custom))
      this.suffixIconEl.hidden = loading || !hasCustom
    }
    this.chevronEl?.toggleAttribute('hidden', loading || hasCustom)
  }

  /** 多选标签：路径文本 chip + 单独移除；max-tag-count 显式设置时按数量折叠为 +N */
  private renderChips(valueEl: HTMLElement): void {
    valueEl.innerHTML = ''
    const paths = this.displayPaths()
    const raw = this.hasAttr('max-tag-count') ? this.intAttr('max-tag-count') : null
    const limit = raw !== null && raw >= 0 ? raw : Number.POSITIVE_INFINITY
    const shown = paths.slice(0, limit)
    const allLabels = paths.map((p) => this.pathToText(p))
    for (const p of shown) {
      const text = this.pathToText(p)
      const chip = document.createElement('span')
      chip.className = 'chip'
      const labelEl = document.createElement('span')
      labelEl.className = 'chip-label'
      labelEl.textContent = text
      const rm = document.createElement('span')
      rm.className = 'remove'
      rm.setAttribute('role', 'button')
      // 键盘可达：chip 移除钮进入 Tab 序，Enter/Space 显式移除（role=button 无原生键盘激活）
      rm.setAttribute('tabindex', '0')
      rm.setAttribute('aria-label', this.t('select.remove', { label: text }))
      rm.textContent = '×'
      rm.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation()
        this.toggleCheck(p)
      })
      rm.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        e.stopPropagation()
        this.toggleCheck(p)
        // chip 重建后原焦点节点已移除——把焦点交还 trigger，键盘用户不丢位置
        this.triggerEl?.focus()
      })
      chip.append(labelEl, rm)
      valueEl.appendChild(chip)
    }
    if (this.hasAttr('max-tag-count')) {
      const plus = document.createElement('span')
      plus.className = 'chip-plus'
      plus.setAttribute('part', 'tag-more')
      valueEl.appendChild(plus)
      this.collapseOverflowChips(valueEl, plus, allLabels, shown.length)
    }
  }

  /** 单行（max-tag-count 折叠模式）放不下时把放不下的标签收进 +N（不换行、不出横向滚动条） */
  private collapseOverflowChips(
    valueEl: HTMLElement,
    plus: HTMLElement,
    allLabels: string[],
    renderedCount: number,
  ): void {
    const chips = [...valueEl.querySelectorAll<HTMLElement>('.chip:not(.chip-plus)')]
    let hidden = allLabels.length - renderedCount
    if (hidden === 0 && valueEl.scrollWidth <= valueEl.clientWidth) {
      plus.remove()
      return
    }
    const applyPlus = (): void => {
      plus.hidden = false
      plus.textContent = `+${hidden}`
      plus.setAttribute('title', allLabels.slice(allLabels.length - hidden).join('、'))
    }
    applyPlus()
    for (let i = chips.length - 1; i >= 0; i--) {
      if (valueEl.scrollWidth <= valueEl.clientWidth) break
      const c = chips[i]
      if (!c) continue
      c.hidden = true
      hidden++
      applyPlus()
    }
  }

  /** clearable：清空值并派发 oas-clear（detail 为被清空前的值）+ oas-change（空值） */
  private clearValue(): void {
    if (this.injectDisabled()) return
    if (this.isMultiple()) {
      const prev = this.currentPaths()
      this.setAttribute('value', '[]')
      this.emit('clear', { value: prev })
      this.emit('change', { value: [] })
    } else {
      const prev = this.currentPath()
      this.removeAttribute('value')
      this.emit('clear', { value: prev })
      this.emit('change', { value: [] })
    }
    this.triggerEl?.focus()
  }

  /** label 点击聚焦委托：把焦点交给 shadow 内 trigger（配合 oas-form-item 的 label 点击代理） */
  override focus(options?: FocusOptions): void {
    this.shadow.querySelector<HTMLButtonElement>('.trigger')?.focus(options)
  }
}

/** 路径键：JSON 序列化避免值内分隔符歧义 */
function kOf(path: string[]): string {
  return JSON.stringify(path)
}
