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
import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASFormElement } from '@oas-ui/core/form-element'
import { normalizeChoice } from '../../shared/choice.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'
import { isVirtualListCarrying } from '../../shared/virtual-list.js'

interface Option {
  label: string
  value: string
  disabled?: boolean
  /** 选项分组标题：同一组连续渲染组标题（不可选），组内选项缩进（与 oas-select 同一 JSON 契约） */
  group?: string
}

const VALID_SIZES = THREE_SIZES
const VALID_STATUSES = ['error', 'warning', 'success'] as const

/** 枚举归一化：合法值原样返回，空/非法值静默回落默认 */

/**
 * 多选 value property 归一（框架把静态 JSON attribute 写成 property 的 SPA 场景）：
 * 字符串先按 JSON 数组解析（`'["apple","banana"]'` → `['apple','banana']`）；
 * 解析失败/非数组按单值；空串 → 空数组。字符串直接 `[String(v)]` 会把整串当单值并双重编码。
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

/** 选项行样式（非虚拟模式渲染在 combobox 自身 shadow；虚拟模式注入到 vlist shadow，两处共用） */
const OPTION_STYLE = `
.option {
  padding: var(--oas-space-2) var(--oas-space-3);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-primary);
}
.option:hover,
.option.active {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
.option.grouped {
  padding-inline-start: calc(var(--oas-space-3) + var(--oas-space-4));
}
.option[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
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
  font-family: inherit;
  width: 240px;
}
:host([hidden]) {
  display: none;
}
.wrapper {
  position: relative;
}
input {
  appearance: none;
  box-sizing: border-box;
  width: 100%;
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
}
input:hover {
  border-color: var(--oas-color-primary);
}
input:focus {
  outline: none;
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
/* ---- size 尺寸档位（默认 medium 走基础样式；高度对齐 --oas-control-height-* token） ---- */
:host([data-size='small']) input {
  height: var(--oas-control-height-sm);
  font-size: var(--oas-font-size-sm);
}
:host([data-size='large']) input {
  height: var(--oas-control-height-lg);
  font-size: var(--oas-font-size-lg);
}
/* ---- status 校验态：success / warning / error（error 兼容宿主 aria-invalid 通道） ---- */
:host([data-status='success']) input {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) input:focus {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
:host([data-status='warning']) input {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) input:focus {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([data-status='error']) input {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) input:focus {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([aria-invalid='true']) input {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) input:focus {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
input:disabled {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
input:disabled:hover {
  border-color: var(--oas-color-border);
}
/* ---- multiple 多选形态：描边/聚焦上移到 .control 容器，input 变无边框弹性过滤字段 ----
   单选形态 .control 为 display: contents（无盒、零影响）；多选时 .control 即控件本体，
   已选 chips 与过滤输入框同居一个描边容器（对齐 oas-select 多选触发器形态） */
.control {
  display: contents;
}
:host([multiple]) .control {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-1);
  box-sizing: border-box;
  width: 100%;
  min-height: var(--oas-control-height-md);
  padding: var(--oas-space-1) var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  cursor: text;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
}
:host([multiple]) .control:hover {
  border-color: var(--oas-color-primary);
}
:host([multiple]) .control:focus-within {
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
:host([multiple][data-size='small']) .control {
  min-height: var(--oas-control-height-sm);
}
:host([multiple][data-size='large']) .control {
  min-height: var(--oas-control-height-lg);
}
:host([multiple]) input {
  flex: 1 1 48px;
  min-width: 48px;
  width: auto;
  height: auto;
  min-height: calc(var(--oas-control-height-md) - 12px);
  padding: 0;
  border: none;
  background: transparent;
}
:host([multiple]) input:focus {
  box-shadow: none;
}
:host([multiple][data-size='small']) input {
  min-height: calc(var(--oas-control-height-sm) - 12px);
}
:host([multiple][data-size='large']) input {
  min-height: calc(var(--oas-control-height-lg) - 12px);
}
:host([multiple]) input:disabled {
  background: transparent;
}
/* 状态/禁用/aria-invalid 视觉上移 .control（input 无边框后 border-color 不再可见） */
:host([multiple][data-status='success']) .control {
  border-color: var(--oas-color-success);
}
:host([multiple][data-status='warning']) .control {
  border-color: var(--oas-color-warning);
}
:host([multiple][data-status='error']) .control,
:host([multiple][aria-invalid='true']) .control {
  border-color: var(--oas-color-danger);
}
:host([multiple]) .control:has(input:disabled) {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
}
/* max-tag-count 折叠模式：单行不换行、不出横向滚动条（未设置时默认换行自适应增高） */
:host([multiple][max-tag-count]) .control {
  flex-wrap: nowrap;
  overflow: hidden;
}
/* 已选标签（chip）：结构与视觉对齐 oas-select 的 .chip 契约 */
.chip {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: 20px;
  max-width: 100%;
  flex-shrink: 0;
  gap: var(--oas-space-1);
  background: var(--oas-color-bg-hover);
  border-radius: var(--oas-radius-sm);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-primary);
}
.chip > span:first-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.chip[hidden] {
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
}
.chip button:hover {
  color: var(--oas-color-text-primary);
}
.chip button:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 折叠计数 chip：仅在显式设置 max-tag-count 且超量时插入 DOM */
.chip-plus {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: 20px;
  flex-shrink: 0;
  background: var(--oas-color-bg-hover);
  border-radius: var(--oas-radius-sm);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
}
.chip-plus[hidden] {
  display: none;
}
/* clearable 时给清空按钮让位 */
:host([clearable]) input {
  padding-inline-end: var(--oas-space-8, 40px);
}
.clear-btn {
  position: absolute;
  inset-inline-end: var(--oas-space-2);
  top: 50%;
  transform: translateY(-50%);
  appearance: none;
  border: none;
  background: transparent;
  padding: 2px;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  z-index: 2;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：清除钮 16×16 → 命中区全指针 ≥24×24（::before 透明热区） */
.clear-btn::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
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
/* 复用浮层定位引擎：position: fixed + computePosition 锚定 input 下方，空间不足自动翻转避让 */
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
   （容器/手势/安全区由 oas-bottom-sheet 统一承载，dropdown 不再 fixed 锚定；
   选项列表在抽屉内容区内滚动） */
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
/* 选项行触控目标抬升：移动形态（抽屉内）选项行最小高度对齐触摸目标 token
   （--oas-touch-target-min，theme 默认 44px；flex 垂直居中保持可读），
   PC 基础行高不受影响；列表在抽屉内容区内滚动 */
:host([data-mobile-sheet]) .option {
  min-height: var(--oas-touch-target-min, 44px);
  display: flex;
  align-items: center;
}
.listbox {
  max-height: 240px;
  overflow-y: auto;
}
.option-group {
  padding: var(--oas-space-2) var(--oas-space-3) var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  user-select: none;
  cursor: default;
}
${OPTION_STYLE}
.empty {
  padding: var(--oas-space-3);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
/* 虚拟模式活动项播报器：与输入框同树的常驻 live region（视觉隐藏但读屏可达，
   不用 display:none——那会把 live region 一并隐藏） */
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
  input:focus,
  .chip button:focus-visible,
  .clear-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

export class OASCombobox extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'value',
      'placeholder',
      'options',
      'disabled',
      'clearable',
      'loading',
      'filterable',
      'size',
      'status',
      'open',
      'virtual',
      'portal',
      'item-height',
      'readonly',
      // multiple 多选（对齐 oas-select 多选语义：JSON 数组值 + chips + max-count/max-tag-count）
      'multiple',
      'max-count',
      'max-tag-count',
      'disabled-skip',
      // required 仅驱动原生校验链（valueMissing）
      'required',
      // name：多选 FormData「同名多条」的 entry key 在 syncFormValue 时按此读取，
      // 运行时改名须重同步（同 oas-select）；无 name 浏览器不提交，单选值通道不受影响
      'name',
      // autocomplete 透传内层 input（缺省回落 off：combobox 自绘下拉，浏览器自动补全默认关闭）
      'autocomplete',
    ]
  }

  private input: HTMLInputElement | null = null
  private dropdown: HTMLElement | null = null
  /** portal 会话：默认开启——下拉面板移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private listbox: HTMLElement | null = null
  private clearBtn: HTMLButtonElement | null = null
  private controlEl: HTMLElement | null = null
  private vlist: OASVirtualList | null = null
  /** 移动端底部抽屉承载件（oas-bottom-sheet；PC 形态 passive 透传） */
  private sheetEl: OASBottomSheet | null = null
  private _options: Option[] = []
  /** 上次 open 状态（null = 未初始化，首帧不派发 oas-open-change） */
  private prevOpen: boolean | null = null
  /** 本展开周期是否已做过「展开即播报」（异步选项晚于展开到达时补播一次；关闭时重置） */
  private openAnnounced = false
  /** 播报代次：写入/清空/收起递增——同文案重写的写回微任务校验代次未变且开态才写回，
   * 防旧文案在「更新播报之后 / 面板收起之后」写回（幽灵播报，对齐 tree-select 同名守卫） */
  private announceSeq = 0
  /** 同文案「清空-写回」在途的目标文案（null = 无在途写回）：syncOpenAnnouncement 早退
   *  判据的参与项——在途写回未被作废时不能只按 live.textContent === next 早退，否则
   *  「同拍回绕清空 + 选项同步清空」会让微任务幽灵写回旧文案、恢复选项后同文案静默
   *  （复核 I-4）。微任务执行、被新写入取代、代次作废、播报清空时复位 */
  private pendingAnnounceText: string | null = null
  /** 本次 update 的 open 变化是否来自宿主直接写属性（宿主已知状态，不回派事件） */
  private openFromHost = false
  /** 组件内部正在写宿主 open 属性（attributeChangedCallback 据此不视作宿主写入） */
  private internalOpenWrite = false
  /** 初始 value 基线（form.reset 恢复目标；null = 空基线）：初始渲染/受控写入跟随 value 属性刷新 */
  private initialValue: string | null = null
  /** 用户交互脏标记（对齐原生 dirty value 语义）：置位后基线冻结，reset 恢复基线并清脏 */
  private valueDirty = false

  /** Vue/React 会把 options 识别为实例属性走 property 赋值；setter 反射到 attribute 统一解析链路 */
  get options(): Option[] {
    return this._options
  }
  set options(value: Option[] | string) {
    this.setAttribute('options', typeof value === 'string' ? value : JSON.stringify(value))
  }

  /** 自定义过滤函数（仅 property 通道：`el.filter = fn`，WC attribute 无法传函数）。
   *  签名 `(option, query) => boolean`；置 null 恢复默认 label 子串过滤；filterable="false" 时不参与（不做本地过滤）。 */
  private _filter: ((option: Option, query: string) => boolean) | null = null
  /** @apiProperty 自定义过滤函数：`(option, query) => boolean`；置 null 恢复默认 label 子串过滤 */
  get filter(): ((option: Option, query: string) => boolean) | null {
    return this._filter
  }
  set filter(fn: ((option: Option, query: string) => boolean) | null) {
    this._filter = typeof fn === 'function' ? fn : null
    if (this.hasAttr('open')) this.renderListbox()
  }

  /**
   * @apiProperty 当前值（公开读通道）：单选——等价既有 getFormValue() 语义，选中值（`value` 属性）
   * 优先，无选中时键入草稿兜底（datalist 语义），双空回落空串。注意 label/值分离：
   * 输入框显示的是选中项 label，此处读的是受控值本身。
   * 多选——选中值字符串数组（`value` 属性 JSON），无选中为空数组（草稿不参与多选取值）。
   */
  get value(): string | string[] {
    if (this.isMultiple()) return this.currentValues()
    // 单选：等价 getFormValue() 单选分支（选中值优先，无选中时键入草稿兜底，双空空串）
    const v = this.getAttr('value', '')
    if (v !== '') return v
    return this.query !== '' ? this.query : ''
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性并走 revert() 路径——清键入
   * 草稿、单选按 labelOf(选中值) 回显（本组件既有的受控显示路径）、多选重渲 chips。
   * 同值 `setAttribute` 不触发 attributeChangedCallback，revert() 保证赋值在任何情况下都
   * 生效。不派发任何事件。
   */
  set value(v: string | string[]) {
    if (this.isMultiple()) {
      // 字符串按 JSON 数组归一：SPA 下静态 value JSON attribute 会被框架写成 property 字符串
      this.setAttribute('value', JSON.stringify(coerceMultiValues(v)))
    } else {
      const next = v == null || Array.isArray(v) ? '' : String(v)
      this.setAttribute('value', next)
    }
    this.revert()
  }

  private activeIndex = 0
  /** 用户正在输入的过滤词（未选中前不覆盖受控 value，失焦/Esc 回退为选中项 label） */
  private query = ''
  /** IME 组合中（compositionstart → compositionend）：键盘整段交还输入法（与 auto-complete 同口径） */
  private composing = false
  /** 常驻 live region（虚拟模式活动项播报；水合快照可能不带，bind 时兜底创建） */
  private announcerEl: HTMLElement | null = null

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <div class="control" part="control">
          <input part="input" role="combobox" aria-haspopup="listbox" aria-autocomplete="list"
            aria-expanded="false" aria-controls="combobox-list" autocomplete="off" />
        </div>
        <button class="clear-btn" part="clear" type="button" hidden aria-label="">
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
        <oas-bottom-sheet part="sheet" passive>
          <div class="dropdown" part="dropdown">
            <div class="listbox" part="listbox" role="listbox" id="combobox-list"></div>
            <oas-virtual-list class="vlist" part="virtual-list" hidden></oas-virtual-list>
          </div>
        </oas-bottom-sheet>
      </div>
      <div class="a11y-live" role="status" aria-live="polite" aria-atomic="true"></div>
    `
  }

  /** 缓存节点引用 + 绑定输入/失焦/键盘/清空/虚拟列表/外部点击事件（render 与水合路径共用） */
  private bind(): void {
    this.input = this.shadow.querySelector('input')
    this.dropdown = this.shadow.querySelector('.dropdown')
    this.listbox = this.shadow.querySelector('.listbox')
    this.clearBtn = this.shadow.querySelector('.clear-btn')
    this.controlEl = this.shadow.querySelector('.control')
    this.vlist = this.shadow.querySelector<OASVirtualList>('oas-virtual-list')
    // 播报通道：live region 必须先于内容变化就位（连接后才写入才播报），水合快照缺省时兜底创建
    this.ensureAnnouncer()
    // 移动端底部抽屉承载件：oas-close（下滑/backdrop/Esc）→ 同步收起
    this.sheetEl = this.shadow.querySelector<OASBottomSheet>('oas-bottom-sheet')
    this.sheetEl?.addEventListener('oas-close', () => this.closePanel())

    this.input?.addEventListener('focus', () => this.openPanel())
    this.input?.addEventListener('blur', () => this.handleBlur())
    this.input?.addEventListener('input', () => this.handleInput())
    // IME 组合态跟踪（与 auto-complete 同口径）：组合期 keydown 整段交还输入法；组合期
    // input 是拼音中间态，不进 query/过滤/派发；compositionend 后用最终组合串补跑一次
    this.input?.addEventListener('compositionstart', () => {
      this.composing = true
    })
    this.input?.addEventListener('compositionend', () => {
      this.composing = false
      this.handleInput()
    })
    this.input?.addEventListener('keydown', (e: KeyboardEvent) => this.handleKey(e))
    // 点击面板/清空按钮不触发 input blur：mousedown 里 preventDefault 阻止默认失焦
    this.dropdown?.addEventListener('mousedown', (e: MouseEvent) => e.preventDefault())
    this.clearBtn?.addEventListener('mousedown', (e: MouseEvent) => e.preventDefault())
    this.clearBtn?.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation()
      this.clearValue()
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
    this.onCleanup(() => document.removeEventListener('keydown', this.handleDocTabKey, true))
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

  /** 真水合：校验 SSR 快照结构（输入框/下拉/listbox/bottom-sheet 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('input')) return false
    if (!this.shadow.querySelector('.dropdown')) return false
    if (!this.shadow.querySelector('.listbox')) return false
    if (!this.shadow.querySelector('oas-bottom-sheet')) return false
    this.bind()
    return true
  }

  /**
   * 受控 open 回声抑制：宿主直接写属性吸收状态时不回派 oas-open-change（宿主已知，
   * 避免双向绑定回环）；组件内部交互（点击/键盘/触屏）仍照常派发。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered && !this.internalOpenWrite) {
      this.openFromHost = true
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 组件内部写宿主 open 属性：标记内部写入，attributeChangedCallback 不视作宿主写入 */
  private writeOpenAttr(open: boolean): void {
    this.internalOpenWrite = true
    try {
      if (open) this.setAttribute('open', '')
      else this.removeAttribute('open')
    } finally {
      this.internalOpenWrite = false
    }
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
    // 消费宿主写入标记（同步复位：属性写入无 open 迁移时也不留脏标志）
    const openFromHost = this.openFromHost
    this.openFromHost = false
    // 移动形态同步：coarse pointer（触屏）或窄视口（<768px）→ bottom-sheet 底部抽屉承载
    this.syncMobileMode()
    this.parseOptions()
    const i = this.input
    if (!i) return
    const placeholder = this.getAttr('placeholder', this.t('select.placeholder'))
    // disabled 就近读取全局禁用注入（组件显式 disabled > 豁免 > provider 注入）
    const disabled = this.injectDisabled()
    const readonly = this.hasAttr('readonly')
    // 受控 open：readonly/disabled 下强制收起（只读优先于展开意图）
    const open = this.hasAttr('open') && !disabled && !readonly
    // 仅「收起→展开」迁移时滚动跟随选中项（宿主在展开期间的属性变更不拉扯视口）
    const opening = this.prevOpen === false && open

    // open 状态迁移 → oas-open-change（仅内部交互引起的变化派发；宿主写属性静默）
    if (this.prevOpen !== null && this.prevOpen !== open && !openFromHost) {
      this.emit('open-change', { open })
    }
    this.prevOpen = open

    const multiple = this.isMultiple()
    const values = this.currentValues()
    // form.reset 恢复基线：初始渲染/受控写入（非用户交互的属性变化）跟随 value 属性刷新；
    // 用户交互置脏后基线冻结（空值/空数组映射为 null 基线）
    if (!this.valueDirty) this.initialValue = values.length === 0 ? null : this.getAttr('value', '')

    // 尺寸/校验态镜像（size 就近读取 config-provider 注入，与全局密度联动）
    const size = normalizeSize(this.injectValue('size', 'medium'), VALID_SIZES, 'medium')
    this.setAttribute('data-size', size)
    const status = normalizeChoice(this.getAttr('status', ''), '', VALID_STATUSES)
    if (status) this.setAttribute('data-status', status)
    else this.removeAttribute('data-status')

    i.placeholder = placeholder
    i.disabled = disabled
    i.readOnly = readonly
    // autocomplete 透传：宿主显式值原样镜像；缺省回落 off（浏览器自动补全默认关闭）
    const autocomplete = this.getAttribute('autocomplete')
    i.setAttribute('autocomplete', autocomplete != null && autocomplete !== '' ? autocomplete : 'off')
    // 内建命名回退（placeholder，缺省 = locale 的 select.placeholder）：走基类通道，
    // 外部 <label for> 已转发名称时让位（property 赋值 / locale 回落都会直调 update()，
    // 直写 setAttribute 会踩掉外部名）
    this.setFallbackInnerLabel(placeholder)
    if (status === 'error') i.setAttribute('aria-invalid', 'true')
    else i.removeAttribute('aria-invalid')
    // 受控 value 外部变化回填 label：仅单选、未展开且未输入时覆盖（避免打断正在输入/过滤；
    // 多选输入框只承载过滤词，已选状态由 chips 展示）
    if (!multiple && !open && this.query === '') {
      const label = this.labelOf(values[0] ?? '')
      if (i.value !== label) i.value = label
    }
    if (this.clearBtn) {
      this.clearBtn.setAttribute('aria-label', this.t('input.clear'))
      // readonly 与 disabled 分立：只读值不可改，清空按钮一并隐藏（对齐 oas-select）
      this.clearBtn.hidden = !(this.hasAttr('clearable') && !disabled && !readonly && values.length > 0)
    }
    // 多选：已选 chips 增量重渲（readonly/disabled 不带移除按钮；max-tag-count 折叠）
    if (multiple) this.syncChips(values, readonly || disabled)

    // 展开态同步：面板显隐 / aria / 列表渲染 / 定位
    this.dropdown?.classList.toggle('open', open)
    i.setAttribute('aria-expanded', String(open))
    if (open) {
      // 高亮当前选中项（可见列表内），否则回到首项（多选取第一个已选项）
      const firstSelected = values[0] ?? ''
      const idx = this.visibleOptions().findIndex((o) => o.value === firstSelected)
      this.activeIndex = Math.max(idx, 0)
      this.renderListbox()
      if (opening) {
        this.scrollActiveIntoView()
      }
      // portal 会话先行（对齐 auto-complete.renderDropdown 顺序）：展开播报依赖会话落位后的
      // 形态判定——后置会让首次展开 portalSession 仍为 null，非虚拟 + portal=on（默认形态）
      // 的展开播报漏发且 openAnnounced 滞留 false，后续无关属性 update 才突兀补播。
      // 幂等：会话已建立时仅 forwardVars，不重复搬移。
      this.syncPortalSession()
      // 虚拟模式展开即播报当前高亮项——activedescendant 跨 shadow 不被 AT 解析，
      // 不在此走通道的话展开后只知道「有列表」，不知道落在哪一项。
      // 异步选项晚于展开到达（loading→数据）时 opening 已是 false，按「本展开周期
      // 已播报」标记补播一次（每周期只播一次；过滤/收缩重渲染的播报刷新由
      // renderListbox → syncOpenAnnouncement 按高亮项变化处理）
      if (!this.openAnnounced && this.announceActiveInVirtual()) this.openAnnounced = true
      addOutsideDismiss(this.handleOutsideClick)
      // Safari/WebKit 键盘可达兜底（document 级 capture，面板开着时挂、关闭时摘）：
      // 「面板开 + 焦点在 body」形态（宿主编程开面板/焦点被移走）下 input keydown 通道
      // 收不到，Tab 后面板悬空不收。capture 才能在 document 层先看到 body 上的 keydown。
      document.addEventListener('keydown', this.handleDocTabKey, true)
      // 移动形态：bottom-sheet 承载容器（设置 open 展开底部抽屉）；PC 形态：computePosition 锚定 input
      if (this.isMobileSheet()) {
        this.sheetEl?.setAttribute('open', '')
      } else {
        this.sheetEl?.removeAttribute('open')
        this.positionDropdown()
      }
      // 搬移后幂等补同步：renderListbox 末尾的 syncActive 跑在搬移前（portalSession 未建立
      // 时写了 activedescendant），面板进宿主后该 IDREF 悬空（axe aria-valid-attr-value 实抓）
      // ——对齐 context-menu「打开分支 sync 先行 + 末尾幂等 sync 双调」先例
      this.syncActive()
    } else {
      this.sheetEl?.removeAttribute('open')
      removeOutsideDismiss(this.handleOutsideClick)
      this.syncPortalSession()
      // 兜底监听随面板关闭摘除（与外点关闭完全同生命周期）
      document.removeEventListener('keydown', this.handleDocTabKey, true)
      i.removeAttribute('aria-activedescendant')
      // 播报周期随面板收起结束：作废在途写回微任务 + 同步清空播报器——面板已关，任何写回
      // 都是幽灵播报（openAnnounced 重置保持既有语义：下次展开重新计数）
      this.clearAnnouncement()
      this.openAnnounced = false
    }

    // 原生表单数据 + 校验链同步（form-associated；无 name 浏览器自动不提交）
    this.syncFormValue()
    this.syncValidity()
  }

  /**
   * 表单值快照（form-associated）：
   * - 单选：选中值优先（value 属性）；无选中时草稿文本兜底（datalist 语义——草稿失焦经
   *   revert() 丢弃、此处即回 null）；双空 → null（FormData 不含此项）
   * - 多选：原生「同名多条」语义——返回含多条同名 entry 的 FormData（key 取 name 属性），
   *   无选中 → null（草稿不参与多选取值，值恒来自选项集合）；**无 name 亦返回 null**——
   *   FormData 通道由组件自建 entry，不受浏览器「无 name 不提交」兜底保护，须显式拦下避免空名 entry
   */
  protected override getFormValue(): string | FormData | null {
    if (this.isMultiple()) {
      const values = this.currentValues()
      if (values.length === 0) return null
      const name = this.getAttr('name', '')
      if (name === '') return null
      const fd = new FormData()
      for (const v of values) fd.append(name, v)
      return fd
    }
    const v = this.getAttr('value', '')
    if (v !== '') return v
    return this.query !== '' ? this.query : null
  }

  /** 原生校验链同步：required 判空——多选按选中集是否为空，单选/草稿按 getFormValue（无 name 不参与，见上） */
  private syncValidity(): void {
    // 多选不能用 getFormValue()===null 作判据：无 name 时它恒为 null，会把「有选中」误判 valueMissing
    const missing = this.isMultiple() ? this.currentValues().length === 0 : this.getFormValue() === null
    if (this.requiredMissing(missing)) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 必填缺失判定：未声明 required 即不拦截；缺失标志由调用处按多选/单选口径算好传入 */
  private requiredMissing(missing: boolean): boolean {
    if (!this.hasAttr('required')) return false
    return missing
  }

  /** 表单 reset：恢复初始基线（清脏 + 按基线恢复 value 属性与显示文本），不派发事件（与原生 reset 一致） */
  protected override resetFormValue(): void {
    this.valueDirty = false
    this.query = ''
    if (this.initialValue === null) this.removeAttribute('value')
    else this.setAttribute('value', this.initialValue)
    if (this.input) {
      if (this.isMultiple()) this.input.value = ''
      else this.input.value = this.initialValue === null ? '' : this.labelOf(this.initialValue)
    }
    this.syncFormValue()
    this.syncValidity()
  }

  /** 移动形态判定：触屏（coarse pointer）或窄视口（<768px）→ 下拉由 bottom-sheet 底部抽屉承载 */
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

  /** 移动/PC 形态切换时重同步：重跑 update（内重判定形态 + 展开态重排承载方式） */
  private resyncMobileMode(): void {
    this.update()
  }

  /** 当前 value 对应的选项 label（无匹配项时回退原始 value，无值回空串） */
  private labelOf(value: string): string {
    if (value === '') return ''
    return this._options.find((o) => o.value === value)?.label ?? value
  }

  /** 多选形态判定（multiple 属性在场） */
  private isMultiple(): boolean {
    return this.hasAttr('multiple')
  }

  /** 当前选中值数组：多选解析 value 属性 JSON（非法/非数组回落空）；单选为 0/1 元素 */
  private currentValues(): string[] {
    const raw = this.getAttr('value', this.isMultiple() ? '[]' : '')
    if (this.isMultiple()) {
      try {
        const parsed: unknown = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
      } catch {
        return []
      }
    }
    return raw === '' ? [] : [raw]
  }

  /** 值数组反查完整 option 对象（label/value/group/disabled 全量；未匹配为 null，宿主无需再反查） */
  private optionsOf(values: string[]): Array<Option | null> {
    return values.map((v) => this._options.find((o) => o.value === v) ?? null)
  }

  /** max-count 多选上限（仅 multiple 生效；未设置/非法/<=0 视为无上限；单选行为不变） */
  private maxCountLimit(): number | null {
    if (!this.isMultiple()) return null
    const raw = this.getAttr('max-count', '').trim()
    if (raw === '') return null
    const n = Number.parseInt(raw, 10)
    return !Number.isNaN(n) && n >= 1 ? n : null
  }

  /** 多选已达上限（已选项仍可取消，未选项禁止新增） */
  private limitReached(): boolean {
    const max = this.maxCountLimit()
    return max !== null && this.currentValues().length >= max
  }

  /** 上限拦截：超限时未选项的新增一律拒绝并派发 oas-exceed-limit（detail: { value, max }） */
  private blockedByLimit(value: string): boolean {
    if (!this.limitReached() || this.currentValues().includes(value)) return false
    this.emit('exceed-limit', { value, max: this.maxCountLimit() })
    return true
  }

  /**
   * 多选已选 chips 增量重渲：先移除旧 chip，再按选中序插到 input 之前（保持输入框兜底居后）。
   * noRemove 时不带移除按钮（readonly 值只读、disabled 不可交互，均与 oas-select 的分立语义一致）；
   * max-tag-count 显式设置时超量折叠为 +N chip（title 汇总被折叠 label）。
   */
  private syncChips(values: string[], noRemove: boolean): void {
    const control = this.controlEl
    const input = this.input
    if (!control || !input) return
    for (const old of [...control.querySelectorAll<HTMLElement>('.chip')]) old.remove()
    // max-tag-count：仅显式设置时才按数量折叠；未设置时标签默认换行展示
    // intAttr 通道（与 cascader/select 同型，manifest 类型推断为 number）
    const raw = this.intAttr('max-tag-count')
    const limit = raw !== null && raw >= 0 ? raw : Number.POSITIVE_INFINITY
    const shown = values.slice(0, limit)
    const allLabels = values.map((v) => this.labelOf(v))
    for (const v of shown) {
      const label = this.labelOf(v)
      const chip = document.createElement('span')
      chip.className = 'chip'
      chip.setAttribute('part', 'chip')
      const labelEl = document.createElement('span')
      labelEl.className = 'chip-label'
      labelEl.textContent = label
      chip.appendChild(labelEl)
      if (!noRemove) {
        const rm = document.createElement('button')
        rm.setAttribute('aria-label', this.t('select.remove', { label }))
        rm.textContent = '×'
        // 与 dropdown/clear-btn 同纪律：mousedown preventDefault 阻止默认失焦——
        // 否则点移除钮先 blur input（handleBlur → closePanel），面板在移除生效前意外收起
        rm.addEventListener('mousedown', (e: MouseEvent) => e.preventDefault())
        rm.addEventListener('click', (e: MouseEvent) => {
          e.stopPropagation()
          this.removeValue(v)
        })
        chip.appendChild(rm)
      }
      control.insertBefore(chip, input)
    }
    // 折叠计数 chip：仅在显式设置 max-tag-count 且有折叠时插入
    if (raw !== null && values.length > shown.length) {
      const plus = document.createElement('span')
      plus.className = 'chip chip-plus'
      plus.textContent = `+${values.length - shown.length}`
      plus.setAttribute('title', allLabels.slice(shown.length).join('、'))
      control.insertBefore(plus, input)
    }
  }

  private parseOptions(): void {
    try {
      const parsed = JSON.parse(this.getAttr('options', '[]'))
      this._options = Array.isArray(parsed) ? parsed.filter((o): o is Option => o && typeof o.value === 'string') : []
    } catch {
      this._options = []
    }
  }

  /** filterable 默认 true：属性缺失或空值都视为可过滤，仅 filterable="false" 关闭本地过滤 */
  private isFilterable(): boolean {
    return this.getAttr('filterable', 'true') !== 'false'
  }

  private visibleOptions(): Option[] {
    if (!this.isFilterable()) return this._options
    const q = this.query.trim()
    if (q === '') return this._options
    if (this._filter) return this._options.filter((o) => this._filter!(o, q))
    const lq = q.toLowerCase()
    return this._options.filter((o) => o.label.toLowerCase().includes(lq))
  }

  // ---- 开合（受控 open 属性为唯一状态源，内部开合同步写属性） ----

  /** 冻结判定：父级注入禁用或自身只读，两条通道任一成立即不响应开合/输入/清空 */
  private isFrozen(): boolean {
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  private openPanel(): void {
    if (this.isFrozen()) return
    if (!this.hasAttr('open')) this.writeOpenAttr(true)
  }

  private closePanel(): void {
    if (this.hasAttr('open')) this.writeOpenAttr(false)
  }

  /** 失焦/Esc/点击外部时回退：单选恢复为当前选中项 label（默认非破坏）；多选仅丢弃过滤词（输入框清空） */
  private handleBlur(): void {
    // 组合态兜底复位：个别环境可能丢发 compositionend，残留 true 会把后续按键全部吞掉
    //（含 Tab——焦点掉落修复会失效）。blur 即组合必然中断，复位安全。
    this.composing = false
    if (this.injectDisabled()) return
    this.revert()
    this.closePanel()
  }

  private revert(): void {
    if (!this.input) return
    this.query = ''
    if (this.isMultiple()) {
      this.input.value = ''
      this.syncFormValue()
      this.syncValidity()
      return
    }
    this.input.value = this.labelOf(this.getAttr('value', ''))
    // 草稿丢弃是值变化点（datalist 语义下草稿曾是表单值的一部分）
    this.syncFormValue()
    this.syncValidity()
  }

  private handleInput(): void {
    if (!this.input) return
    if (this.isFrozen()) return
    // IME 组合期守卫（与 auto-complete 的 scheduleFilter 守卫同口径）：拼音中间态不进
    // query、不派发 oas-input(source:search)、不过滤（列表保持组合前状态）；compositionend
    // 后统一用最终组合结果补跑一次本方法（bind 里 compositionend handler）
    if (this.composing) return
    this.query = this.input.value
    // source: 'search' 标记过滤词事件——宿主（oas-form）不得把它当字段值回写
    this.emit('input', { value: this.query, source: 'search' })
    // datalist 语义：无选中时草稿即表单值（有选中项时选中值优先，getFormValue 内判定）
    this.syncFormValue()
    this.syncValidity()
    // 输入视为展开交互（焦点必然在输入框）
    this.activeIndex = 0
    if (!this.hasAttr('open')) this.writeOpenAttr(true)
    else this.renderListbox()
  }

  private handleKey(e: KeyboardEvent): void {
    if (this.isFrozen()) return
    // IME 组合期整段守卫（与 auto-complete 同口径）：Enter/方向键/Tab/Esc 全键交还输入法
    // （确认候选/移动候选光标/切窗），不触发选中、移动与收面板。此前仅 Tab 分支有
    // !e.isComposing 单点检查，组合期 Enter 会误选中高亮项（交叉审实抓）。
    if (this.composing || isImeKeyEvent(e)) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      this.moveActive(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      this.moveActive(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      this.selectActive()
    } else if (e.key === 'Escape') {
      // 仅开态消费（preventDefault + stopPropagation + revert + closePanel）：嵌在 modal/
      // popover 内时一次 Esc 只关面板。关闭态零消费——preventDefault 会被 overlay-stack 的
      // defaultPrevented 早退拦成「外层 modal 关不掉」（modal 内关闭态 combobox 按 Esc 实抓
      // 路径），草稿回退仍由 blur 链路兜底（handleBlur → revert，PRD 契约「失焦未选中时
      // 回退为当前选中项 label」，Esc 关闭契约仅指开态）。IME 组合态沿用上方整段守卫。
      if (this.hasAttr('open')) {
        e.preventDefault()
        e.stopPropagation()
        this.revert()
        this.closePanel()
      }
    } else if (e.key === 'Tab') {
      // 打开态 Tab：先同步收起面板再放行（不 preventDefault）——浏览器在默认行为里
      // 计算 Tab 目标时面板区已不可见，原生顺序导航落到面板外下一可聚焦元素
      // （shiftKey 反向同理）。此前无此分支：目标落在面板内（vlist 视口等），随后的
      // blur 链路同步隐藏面板使目标失效，迁移中断焦点落 body。草稿回退仍由该
      // blur 链路承担（handleBlur → revert），此处只负责「目标计算前先关面板」；
      // IME 组合期 Tab 已在上方整段守卫交还输入法。
      this.closePanel()
    }
  }

  /** 键盘移动高亮：增量同步（不重建 DOM）+ 滚动跟随（虚拟窗口/普通列表两路） */
  private moveActive(dir: 1 | -1): void {
    const n = this.visibleOptions().length
    if (n === 0) return
    this.activeIndex = (this.activeIndex + dir + n) % n
    this.syncActive()
    this.scrollActiveIntoView()
    // 虚拟模式 activedescendant 跨 shadow 不被 AT 解析——焦点必须留在输入框（打字语义），
    // 活动项文本改走 live region 播报
    this.announceActiveInVirtual()
  }

  // ===== 虚拟模式活动项读屏通道（combobox 需打字，焦点留在输入框 → live region） =====

  /** 虚拟列表是否正在承载可见选项（loading/空态/分组回退时 vlist 隐藏，同树 listbox 可读） */
  private virtualListActive(): boolean {
    // combobox 开态反射 open 属性（读 attribute 口径），与其余读 openState 的组件同谓词不同源
    return isVirtualListCarrying(this.hasAttr('open'), this.hasAttr('virtual'), this.vlist)
  }

  private announceActiveInVirtual(): boolean {
    // portal 态面板与输入框异树——activedescendant IDREF 跨 shadow 断链，任何形态都改走
    // live region 播报（原位态维持旧行为：仅虚拟模式需要）——对齐 auto-complete 同名门槛
    if (!this.virtualListActive() && !this.portalSession) return false
    const list = this.visibleOptions()
    const option = list[this.activeIndex]
    if (!option) return false
    this.writeAnnouncement(
      this.t('option.announce', { label: option.label, index: this.activeIndex + 1, total: list.length }),
    )
    return true
  }

  /**
   * 开态播报刷新：过滤重置 / 选项收缩夹取 / 列表重渲染导致当前高亮项变化时，同步刷新
   * live region（残留旧项文案会让读屏用户听到已不存在的选项）；列表清空（过滤无匹配 /
   * 异步清空）时清空播报防残留。仅在 live region 播报通道（虚拟承载 / portal）生效——
   * 原位非虚拟走 activedescendant 同树可读；live 已有文案时也进入（清空场景需走到写入）。
   * 高亮项未变（文案相同）时跳过，避免无关属性 update 引发重复播报。
   */
  private syncOpenAnnouncement(): void {
    if (!this.hasAttr('open')) return
    const live = this.ensureAnnouncer()
    // 通道失活早退须「无在途写回」：同文案清空的写回微任务在途时（列表恰好同步清空、
    // vlist 隐藏失活）早退会让微任务幽灵写回旧文案（复核 I-4）
    if (
      !this.virtualListActive() &&
      !this.portalSession &&
      live.textContent === '' &&
      this.pendingAnnounceText === null
    )
      return
    const list = this.visibleOptions()
    const option = list[this.activeIndex]
    const next = option
      ? this.t('option.announce', { label: option.label, index: this.activeIndex + 1, total: list.length })
      : ''
    // 在途写回未作废（pendingAnnounceText 非空）时不得早退：live 此刻是「清空待写回」态，
    // 早退会让微任务幽灵写回旧文案、恢复后同文案早退静默（复核 I-4）
    if (this.pendingAnnounceText === null && live.textContent === next) return
    this.writeAnnouncement(next)
    // 本展开周期已有播报：update 内「展开即播报」分支据此跳过，避免同文案重写
    if (next !== '') this.openAnnounced = true
  }

  /**
   * 写 live region：整段文本替换（aria-atomic）——连按方向键时每项都是一次内容变化，
   * AT 可打断重读；同文案重复先清空再下一拍写入，保证“变化”真实发生。
   * 写回微任务带代次守卫：期间发生更新播报或面板收起（代次递增）即作废，
   * 防旧文案在「更新文案之后 / 面板收起之后」写回（旧微任务覆盖新文案 / 幽灵播报，
   * 对齐 tree-select/select 同名守卫）。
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
        if (seq !== this.announceSeq || !this.hasAttr('open')) return
        this.pendingAnnounceText = null
        live.textContent = text
      })
      return
    }
    this.pendingAnnounceText = null
    live.textContent = text
  }

  /**
   * 清空播报并作废在途写回微任务（播报周期终结点统一走这里：面板收起等）。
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
    const option = this.visibleOptions()[this.activeIndex]
    if (option && !option.disabled) this.selectValue(option)
  }

  /**
   * 选中：
   * - 单选——value 置 option.value（受控属性）、输入框显示 label、关闭下拉并派发 oas-change
   *   （detail: { value }，既有口径不变）。
   * - 多选——toggle 语义（再点已选项取消）；面板保持展开、过滤词清空；oas-change detail
   *   对齐 oas-select 多选口径（{ value: string[], options: Array<Option|null> }）；
   *   max-count 达上限时未选项拒绝新增并派发 oas-exceed-limit。
   */
  private selectValue(option: Option): void {
    if (this.isMultiple()) {
      const current = this.currentValues()
      const adding = !current.includes(option.value)
      // 上限拦截放最前：被拒时不得污染 query/valueDirty（对齐 oas-select 在 selectValue 之前拦截）
      if (adding && this.blockedByLimit(option.value)) return
      // 用户选择置脏：冻结 reset 基线（须在 setAttribute 之前，防止 update 把基线刷成新值）
      this.valueDirty = true
      this.query = ''
      const next = adding ? [...current, option.value] : current.filter((v) => v !== option.value)
      this.setAttribute('value', JSON.stringify(next))
      if (this.input) this.input.value = ''
      this.emit('change', { value: next, options: this.optionsOf(next) })
      // 保持面板展开（多选连续挑选），列表按新选中态重渲
      this.renderListbox()
      this.syncFormValue()
      this.syncValidity()
      return
    }
    // 用户选择置脏：冻结 reset 基线（须在 setAttribute 之前，防止 update 把基线刷成新值）
    this.valueDirty = true
    this.query = ''
    this.setAttribute('value', option.value)
    this.closePanel()
    if (this.input) this.input.value = option.label
    this.emit('change', { value: option.value })
    // setAttribute 已触发 update 同步；属性同值不触发时兜底
    this.syncFormValue()
    this.syncValidity()
  }

  /** chip 移除按钮：移除单个已选值（多选专用），事件口径与选中 toggle 一致 */
  private removeValue(value: string): void {
    if (this.isFrozen()) return
    this.valueDirty = true
    const next = this.currentValues().filter((v) => v !== value)
    this.setAttribute('value', JSON.stringify(next))
    this.emit('change', { value: next, options: this.optionsOf(next) })
    this.syncFormValue()
    this.syncValidity()
  }

  /** clearable：清空值并派发 oas-clear（detail 为被清空前的值）+ oas-change（空值口径随模式）；readonly 拦截（值只读不可改） */
  private clearValue(): void {
    if (this.isFrozen()) return
    // 用户清空置脏：reset 应恢复清空前的基线（对齐原生「用户交互不改默认值」）
    this.valueDirty = true
    const prev = this.currentValues()
    this.query = ''
    if (this.isMultiple()) {
      this.setAttribute('value', '[]')
      if (this.input) this.input.value = ''
      this.emit('clear', { value: [...prev] })
      this.emit('change', { value: [], options: [] })
      this.renderListbox()
      this.syncFormValue()
      this.syncValidity()
      return
    }
    this.closePanel()
    this.removeAttribute('value')
    if (this.input) {
      this.input.value = ''
      this.input.focus()
    }
    this.emit('clear', { value: prev[0] ?? '' })
    this.emit('change', { value: '' })
    // value 属性原本不在场时 removeAttribute 不触发 update，兜底同步
    this.syncFormValue()
    this.syncValidity()
  }

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    // portal 感知：面板移入 body 级宿主后，面板内点击的 path 含宿主而不含组件——按「组件内」判定
    const inPortal = this.portalSession
      ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
      : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.revert()
      this.closePanel()
    }
  }

  /**
   * Safari/WebKit 键盘可达兜底（document 级 capture，面板开着时挂、关闭时摘）：
   * 「面板开 + 焦点在 body」形态下 input keydown 通道收不到——Tab 后面板悬空不收。
   * - target 在组件外 → 收面板（closePanel，与 input 既有 Tab 分支同口径：草稿回退仍由
   *   blur → revert 链路承担）、放行导航（不 preventDefault）；
   * - target 在组件内 → 不拦，既有 input 通道处置。
   * IME 组合期整段交还输入法（this.composing / isImeKeyEvent(e) 双查，与 handleKey 同口径）。
   */
  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * portal 会话同步：桌面展开且非 off → 下拉面板移入 body 级宿主（fixed 视口坐标系不变，
   * positionDropdown 坐标照用）；移动形态（bottom-sheet 静态承载）、off、收起 → 拆会话还原。
   * 过滤输入框在 wrapper（不随面板 portal），聚焦链无跨树问题。
   */
  private syncPortalSession(): void {
    const want = this.hasAttr('open') && !this.isMobileSheet() && this.portalOn()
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
      component: 'combobox',
      style: STYLE,
      panel: this.dropdown,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      // 宿主状态镜像（data-size 等规则前提；data-mobile-sheet 供 `:host([data-mobile-sheet])
      // .dropdown/.option` 面板规则在 portal shadow 内消费）
      mirrorHostAttrs: ['data-size', 'data-status', 'data-mobile-sheet'],
      inheritContext: true,
    })
  }

  /** portal 宿主解析（多实例安全）：按 owner 反向引用匹配本实例的 portal 宿主 */
  private portalHostEl(): HTMLElement | null {
    if (this.portalSession) return this.portalSession.host
    const hosts = document.querySelectorAll<HTMLElement>('.oas-portal-combobox')
    for (const h of hosts) {
      if ((h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === this) return h
    }
    return null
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
    // Esc capture 补听（WebKit/Safari 平台惯例：鼠标点击 <input> 不移动焦点——展开后焦点
    // 仍在 body，本地 input keydown 通道收不到，与本函数 Tab 补听同源）。焦点在组件外且
    // 面板仍开只可能来自点击自身 input（外点已被 outside-dismiss 收面板）：capture 阶段
    // 消费（防穿透关掉底层 modal）+ revert + closePanel（对齐本地 Esc 语义：恢复为当前
    // 选中 label 再收面板）+ 焦点归还输入框。焦点在组件内交本地通道处置。IME 组合期
    // Esc 用于取消组词，不关不消费（对齐本地分支）。
    if (e.key === 'Escape') {
      if (this.composing || isImeKeyEvent(e)) return
      if (e.defaultPrevented) return
      const path = e.composedPath()
      if (path.includes(this) || (this.dropdown && path.includes(this.dropdown))) return
      if (!this.hasAttr('open')) return
      // 仅接管「焦点悬空在 body/documentElement」的 WebKit 点击未聚焦形态；
      // 焦点已被上层浮层/其他可聚焦元素接管（如后开的 modal B）时放行，交由 overlay-stack / 宿主处理
      const active = document.activeElement
      if (active && active !== document.body && active !== document.documentElement) return
      e.preventDefault()
      e.stopPropagation()
      // 焦点归还必须在关闭之前：input focus 会触发 handleFocus 展开面板，先关后还焦会被
      // 重开（body→focus 顺序实测 aria-expanded 回 true）；先还焦再 revert+closePanel，
      // 最终态关闭且焦点留在输入框
      this.input?.focus()
      this.revert()
      this.closePanel()
      return
    }
    if (e.key !== 'Tab') return
    if (this.composing || isImeKeyEvent(e)) return
    // 修饰键组合（切标签页等）非「离开面板」意图，不收面板
    if (e.altKey || e.ctrlKey || e.metaKey) return
    // 判定用 composedPath（而非 e.target + contains）：嵌套 shadow 场景 target 会 retarget
    // 到外层宿主导致误判「组件外」，与 handleOutsideClick 同款写法
    const path = e.composedPath()
    if (path.includes(this) || (this.dropdown && path.includes(this.dropdown))) return
    this.closePanel()
  }

  // ---- 列表渲染（普通 / 分组 / 虚拟三路） ----

  /** 虚拟滚动定高：默认 36（与 oas-virtual-list 默认一致，匹配选项行视觉高度） */
  private virtualItemHeight(): number {
    const raw = this.getAttr('item-height', '36')
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? 36 : n
  }

  /** 虚拟模式可用判定：开启 virtual、vlist 已连接、且候选没有分组（分组行高不定，不适配定高窗口） */
  private canVirtualize(list: Option[]): boolean {
    if (!this.hasAttr('virtual')) return false
    if (!this.vlist) return false
    return !list.some((o) => o.group !== undefined)
  }

  private renderListbox(): void {
    const listbox = this.listbox
    if (!listbox) return
    listbox.innerHTML = ''

    // loading 占位态：宿主请求期间下拉显示加载文案（role="status" 播报）
    if (this.hasAttr('loading')) {
      this.setVirtualVisible(false)
      // 空态/加载态容器降级 group（select 同款）：listbox 无 option 子节点触发
      // aria-required-children（status role 不是合法 option 子节点）
      listbox.setAttribute('role', 'group')
      const status = document.createElement('div')
      status.className = 'empty'
      status.setAttribute('role', 'status')
      status.textContent = this.t('combobox.loading')
      listbox.appendChild(status)
      this.finishListRender()
      return
    }

    const list = this.visibleOptions()
    this.activeIndex = Math.min(this.activeIndex, Math.max(list.length - 1, 0))

    // 空态：options 为空展示 empty，过滤无匹配展示 noMatch（role="status" 供读屏播报）
    if (list.length === 0) {
      this.setVirtualVisible(false)
      // 空态容器降级 group（同 loading 态，见上）
      listbox.setAttribute('role', 'group')
      const status = document.createElement('div')
      status.className = 'empty'
      status.setAttribute('role', 'status')
      status.textContent = this._options.length === 0 ? this.t('combobox.empty') : this.t('combobox.noMatch')
      listbox.appendChild(status)
      this.finishListRender()
      return
    }
    // 有选项：容器恢复 listbox 语义（空态/加载态曾降级 group，见上）
    listbox.setAttribute('role', 'listbox')

    // 虚拟滚动：大数据量时复用 oas-virtual-list 仅渲染可见窗口；
    // 带 group 的选项回退非虚拟全量渲染（组标题是不同行高的流式分隔，虚拟定高模型不适配）；
    // vlist 缺失（如手写 DSD 快照无此元素）时同样回退全量渲染，避免静默空下拉
    if (this.canVirtualize(list)) {
      this.renderVirtualList(list)
      this.finishListRender()
      return
    }

    this.setVirtualVisible(false)
    const selected = this.currentValues()
    let prevGroup: string | undefined
    let idx = 0
    for (const option of list) {
      // 分组标题：组字段变化时插入（不可选，仅展示）
      if (option.group !== undefined && option.group !== prevGroup) {
        const groupEl = document.createElement('div')
        groupEl.className = 'option-group'
        groupEl.textContent = option.group
        listbox.appendChild(groupEl)
      }
      prevGroup = option.group
      this.createOptionRow(option, idx, selected, listbox)
      idx++
    }
    this.finishListRender()
  }

  /**
   * 构建一个选项行（角色/aria/高亮/点击/增量 mousemove），非虚拟与虚拟（vlist oas-item）两路共用。
   * selected 驱动 aria-selected（多选多项为 true）；max-count 达上限时未选项渲染 aria-disabled
   * （置灰拦截，已选项仍可取消）——只读渲染，不在此处派发 exceed-limit（该事件只在实际交互时发）。
   */
  private createOptionRow(option: Option, optionIdx: number, selected: string[], container: HTMLElement): void {
    const isSelected = selected.includes(option.value)
    const blockedByLimit = !isSelected && this.limitReached()
    const row = document.createElement('div')
    row.className = 'option'
    if (option.group !== undefined) row.classList.add('grouped')
    row.setAttribute('part', 'option')
    row.setAttribute('role', 'option')
    row.setAttribute('aria-selected', String(isSelected))
    row.setAttribute('aria-disabled', String(option.disabled || blockedByLimit))
    row.id = `combobox-option-${optionIdx}` // aria-activedescendant 锚点（shadow 内 id 作用域隔离）
    row.setAttribute('data-index', String(optionIdx))
    if (optionIdx === this.activeIndex) row.classList.add('active')
    row.textContent = option.label
    row.addEventListener('click', () => {
      if (option.disabled) return
      this.selectValue(option)
    })
    row.addEventListener('mousemove', () => {
      if (this.activeIndex === optionIdx) return
      this.activeIndex = optionIdx
      this.syncActive()
    })
    container.appendChild(row)
  }

  /** 虚拟模式：切到 vlist 渲染（保证行样式/视口键盘可达性）并喂入可见选项 */
  private renderVirtualList(visible: Option[]): void {
    const vlist = this.vlist
    if (!vlist) return
    this.setVirtualVisible(true)
    // 行样式注入 vlist shadow（虚拟行在 vlist shadow 内，combobox 自身样式够不到）
    const vlistRoot = vlist.shadowRoot
    if (vlistRoot && !vlistRoot.querySelector('style[data-oas-combobox-rows]')) {
      const style = document.createElement('style')
      style.setAttribute('data-oas-combobox-rows', '')
      style.textContent = VIRTUAL_ROW_STYLE
      vlistRoot.appendChild(style)
    }
    // 视口保持默认可 Tab 聚焦（vlist viewportFocusable 默认 true）：建议列表溢出时视口
    // 是滚动区，不可聚焦触 axe scrollable-region-focusable（serious，交互态门禁 cascader
    // 同款实抓）；高亮行滚动跟随仍由 combobox 键盘流写 scrollTop，两者不冲突
    vlist.setAttribute('items-role', 'listbox')
    vlist.setAttribute('item-role', 'presentation')
    // 可见 role=listbox 的可访问名（镜像 input 名，select 虚拟模式同款）——无名 listbox 触
    // axe aria-input-field-name serious（交互态门禁虚拟 demo 实抓）
    vlist.setAttribute(
      'items-aria-label',
      this.input?.getAttribute('aria-label')?.trim() ||
        this.getAttr('placeholder', '').trim() ||
        this.t('select.placeholder'),
    )
    vlist.setAttribute('height', '240')
    vlist.setAttribute('item-height', String(this.virtualItemHeight()))
    vlist.items = visible
  }

  /** 与 cascader/select 同型的数值属性读取器（空值/非法回落 null） */
  private intAttr(name: string): number | null {
    const raw = this.getAttr(name, '').trim()
    if (raw === '') return null
    const n = Number.parseInt(raw, 10)
    return Number.isNaN(n) ? null : n
  }

  private setVirtualVisible(visible: boolean): void {
    if (this.listbox) this.listbox.hidden = visible
    if (this.vlist) this.vlist.hidden = !visible
  }

  /** 键盘导航滚动跟随：虚拟模式滚 vlist 视口，普通模式滚 listbox（高亮项保持可见） */
  private scrollActiveIntoView(): void {
    const vlist = this.vlist
    if (vlist && !vlist.hidden) {
      const ih = this.virtualItemHeight()
      const vp = vlist.shadowRoot?.querySelector<HTMLElement>('.viewport')
      if (!vp) return
      const top = this.activeIndex * ih
      const vh = vp.clientHeight || 240
      const cur = vp.scrollTop
      if (top < cur) vp.scrollTop = Math.max(0, top)
      else if (top + ih > cur + vh) vp.scrollTop = Math.max(0, top + ih - vh)
      return
    }
    if (!this.listbox) return
    const row = this.listbox.querySelector<HTMLElement>(`#combobox-option-${this.activeIndex}`)
    if (!row) return
    const top = row.offsetTop
    const bottom = row.offsetTop + row.offsetHeight
    const vh = this.listbox.clientHeight
    const cur = this.listbox.scrollTop
    if (top < cur) this.listbox.scrollTop = Math.max(0, top)
    else if (bottom > cur + vh) this.listbox.scrollTop = Math.max(0, bottom - vh)
  }

  /** 高亮/aria 增量同步（不重建 DOM）+ 开态播报刷新：renderListbox 各分支统一收尾 */
  private finishListRender(): void {
    this.syncActive()
    this.syncOpenAnnouncement()
  }

  /** 高亮/aria 增量同步（不重建 DOM）：虚拟滚动下窗口随 scroll 重算后行内 class 由 createOptionRow 落定 */
  private syncActive(): void {
    const rows = this.renderedOptionRows()
    for (const row of rows) {
      const idx = Number(row.getAttribute('data-index'))
      row.classList.toggle('active', idx === this.activeIndex)
    }
    this.syncAriaActiveDescendant(rows)
  }

  /** 已渲染的选项行：非虚拟在 listbox、虚拟在 vlist shadow（open shadow 可跨根查询） */
  private renderedOptionRows(): HTMLElement[] {
    const out: HTMLElement[] = []
    if (this.listbox) out.push(...this.listbox.querySelectorAll<HTMLElement>('.option[data-index]'))
    const vroot = this.vlist?.shadowRoot
    if (vroot) out.push(...vroot.querySelectorAll<HTMLElement>('.option[data-index]'))
    return out
  }

  /**
   * input 的 aria-activedescendant 指向高亮行（仅展开时），随窗口滚动保持有效。
   * 以「目标行已实际渲染」为准（rows 里查得到对应 id）而非数据长度：loading / 空态下
   * 选项行被清空只渲染 role=status 占位，按数据长度写 IDREF 会指向不存在的节点
   * （悬空引用，axe aria-valid-attr-value critical 实抓）；loading 结束重渲染后自动恢复。
   */
  private syncAriaActiveDescendant(rows: HTMLElement[]): void {
    const i = this.input
    if (!i) return
    const n = this.visibleOptions().length
    const rowExists = rows.some((r) => r.id === `combobox-option-${this.activeIndex}`)
    // portal 态不写 activedescendant：选项行在宿主 shadow 内，跨 shadow IDREF 不被 AT 解析
    // （悬空引用，axe aria-valid-attr-value 实抓）；虚拟承载态同理：行渲染在嵌套 vlist 的
    // 内层 shadow，与 portal 无关——两种形态活动项播报都走 live region（对齐 auto-complete）
    if (
      this.hasAttr('open') &&
      !this.hasAttr('loading') &&
      !this.portalSession &&
      !this.virtualListActive() &&
      n > 0 &&
      this.activeIndex >= 0 &&
      this.activeIndex < n &&
      rowExists
    ) {
      i.setAttribute('aria-activedescendant', `combobox-option-${this.activeIndex}`)
    } else {
      i.removeAttribute('aria-activedescendant')
    }
  }

  /** 复用浮层定位引擎：锚定输入框下方，空间不足自动翻转/避让，宽度对齐输入框、左缘对齐（bottom-start） */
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
      if (this.hasAttr('open')) this.positionDropdown()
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
    if (!this.dropdown || !this.input) return
    if (this.isMobileSheet()) return // 移动形态由 bottom-sheet 承载，跳过 fixed 锚定
    // 多选形态锚定控件容器（chips + input 同居的描边盒子；display:contents 单选态无盒，仍锚 input）
    const anchor: HTMLElement = this.isMultiple() && this.controlEl ? this.controlEl : this.input
    const anchorRect = anchor.getBoundingClientRect()
    // 先撑宽再测量/定位：dropdown 为 auto 宽度，撑宽前测会按固有宽度算 left → 首次展开偏右。
    this.dropdown.style.width = `${anchorRect.width}px`
    const panelRect = this.dropdown.getBoundingClientRect()
    const { top, left } = computePosition(
      anchorRect,
      panelRect,
      'bottom-start' as Placement,
      getViewportRect(),
      8,
      true,
      { direction: resolveDirection(this) },
    )
    this.dropdown.style.top = `${top}px`
    this.dropdown.style.left = `${left}px`
  }
}
