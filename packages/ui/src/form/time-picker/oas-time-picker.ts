import { isImeKeyEvent } from '@oas-ui/core/ime'
import { escapeHtml } from '@oas-ui/core/escape'
import { OASFormElement } from '@oas-ui/core/form-element'
import { formatToken } from '../calendar/date-grid.js'
import { resolveLocale } from '../../shared/resolve-locale.js'
import { resolveTimezone, wallClockIn } from '../date-picker/timezone.js'
// 注册 oas-bottom-sheet（移动端底部抽屉承载件，需裸 import 保住注册副作用）
import '../../feedback/bottom-sheet/index.js'
import type { OASBottomSheet } from '../../feedback/bottom-sheet/index.js'
import { watchMobileSheetMode } from '../../shared/mobile-sheet.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { computePosition, getViewportRect, type Placement } from '../../overlay/floating/index.js'
import { resolveDirection } from '../../shared/direction.js'
import { devWarn } from '../../shared/dev-warn.js'
import { normalizeChoice } from '../../shared/choice.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'

const STYLE = `
 :host {
  display: inline-block;
  position: relative;
  font-family: inherit;
  width: 180px;
  /* 尺寸档内部控高变量（data-size 镜像切换；不占公开 API，外部请用 size 属性） */
  --_ch: var(--oas-control-height-md);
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
  padding-block: 0;
  padding-inline-start: var(--oas-space-3);
  padding-inline-end: var(--oas-space-8, 40px);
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
/* ---- size 尺寸档：字号/padding 联动（默认 medium 走基础样式） ---- */
:host([data-size='small']) .trigger {
  font-size: var(--oas-font-size-sm);
  padding-inline-start: var(--oas-space-2);
}
:host([data-size='large']) .trigger {
  font-size: var(--oas-font-size-lg);
  padding-inline-start: var(--oas-space-4);
}
.trigger:hover:not(:disabled) {
  border-color: var(--oas-color-primary);
}
.trigger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger[aria-expanded='true'] {
  border-color: var(--oas-color-primary);
}
.trigger:disabled {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
.trigger::placeholder {
  color: var(--oas-color-text-secondary);
}
.trigger[readonly] {
  cursor: default;
}
/* ---- status 校验态：success / warning / error（error 兼容宿主 aria-invalid 通道） ---- */
:host([data-status='success']) .trigger {
  border-color: var(--oas-color-success);
}
:host([data-status='success']) .trigger:focus-visible {
  border-color: var(--oas-color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-success) 30%, transparent);
}
:host([data-status='warning']) .trigger {
  border-color: var(--oas-color-warning);
}
:host([data-status='warning']) .trigger:focus-visible {
  border-color: var(--oas-color-warning);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-warning) 30%, transparent);
}
:host([data-status='error']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([data-status='error']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
:host([aria-invalid='true']) .trigger {
  border-color: var(--oas-color-danger);
}
:host([aria-invalid='true']) .trigger:focus-visible {
  border-color: var(--oas-color-danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--oas-color-danger) 30%, transparent);
}
.chevron {
  position: absolute;
  inset-inline-end: var(--oas-space-3);
  top: 50%;
  transform: translateY(-50%);
  color: var(--oas-color-text-secondary);
  pointer-events: none;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
}
.trigger[aria-expanded='true'] ~ .chevron {
  transform: translateY(-50%) rotate(180deg);
}
.clear-btn {
  position: absolute;
  inset-inline-end: var(--oas-space-7, 30px);
  top: 50%;
  transform: translateY(-50%);
  appearance: none;
  border: none;
  background: transparent;
  padding: 2px;
  margin: 0;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--oas-radius-sm);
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
[part='dropdown'] {
  /* fixed + computePosition 锚定 trigger（与 date-picker/select 同定位契约）：
     逃出祖先 overflow 容器，空间不足自动翻转/视口夹取 */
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
  padding: var(--oas-space-2);
  display: none;
}
[part='dropdown'].open {
  display: block;
}
/* 移动形态（data-mobile-sheet）：bottom-sheet 底部抽屉承载，dropdown 静态化内嵌
   （容器/手势/安全区由 oas-bottom-sheet 统一承载，不再 fixed 锚定；
   时分秒列在抽屉内容区内各自滚动） */
:host([data-mobile-sheet]) [part='dropdown'] {
  position: static;
  z-index: auto;
  border: none;
  box-shadow: none;
  border-radius: 0;
  padding: var(--oas-space-2);
  top: auto !important;
  left: auto !important;
  width: auto !important;
  max-height: none;
}
/* 时间列选项触控目标抬升：移动形态（抽屉内）选项行最小高度对齐触摸目标 token
   （--oas-touch-target-min，theme 默认 44px；flex 垂直居中保持可读），
   PC 基础行高不受影响；各列在抽屉内容区内独立滚动 */
:host([data-mobile-sheet]) [part='dropdown'] .option {
  min-height: var(--oas-touch-target-min, 44px);
  display: flex;
  align-items: center;
  justify-content: center;
}
.presets {
  display: flex;
  flex-wrap: wrap;
  gap: var(--oas-space-1);
  margin-bottom: var(--oas-space-2);
  padding-bottom: var(--oas-space-2);
  border-bottom: 1px solid var(--oas-color-border);
}
.presets[hidden] {
  display: none;
}
.preset {
  appearance: none;
  border: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  border-radius: var(--oas-radius-sm);
  padding: var(--oas-space-1) var(--oas-space-2);
  cursor: pointer;
  transition: color var(--oas-transition-fast) var(--oas-ease-out),
    border-color var(--oas-transition-fast) var(--oas-ease-out);
}
.preset:hover {
  border-color: var(--oas-color-primary);
  color: var(--oas-color-primary);
}
.preset:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
.columns {
  display: flex;
  gap: var(--oas-space-1);
  max-height: 220px;
}
.column-group {
  display: flex;
  gap: var(--oas-space-1);
  flex: 1;
  min-width: 0;
}
.range-sep {
  align-self: center;
  color: var(--oas-color-text-secondary);
  padding: 0 var(--oas-space-1);
}
/* 列间接缝线走逻辑属性：flex 在 RTL 自动反向，接缝随书写方向跟随；
   原「每列尾侧有线、末列无线」等价转换为「每列起始侧有线、首列无线」 */
.column {
  flex: 1;
  overflow-y: auto;
  border-inline-start: 1px solid var(--oas-color-border);
}
.column-group .column:first-child {
  border-inline-start: none;
}
.columns > .column:first-child {
  border-inline-start: none;
}
.option {
  appearance: none;
  display: block;
  width: 100%;
  border: none;
  background: transparent;
  padding: var(--oas-space-1) 0;
  text-align: center;
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  color: var(--oas-color-text-primary);
  cursor: pointer;
  border-radius: var(--oas-radius-sm);
}
.option:hover:not(.disabled) {
  background: var(--oas-color-bg-hover);
}
.option:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
.option.selected {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
.option.selected:hover {
  background: var(--oas-color-primary-hover);
}
.option.disabled {
  color: var(--oas-color-text-disabled);
  cursor: not-allowed;
}
.footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-top: var(--oas-space-2);
  padding-top: var(--oas-space-2);
  border-top: 1px solid var(--oas-color-border);
}
.footer button {
  appearance: none;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
  color: var(--oas-color-primary);
  border-radius: var(--oas-radius-sm);
  padding: var(--oas-space-1) var(--oas-space-2);
}
.footer button:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-primary-hover);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .trigger:focus-visible,
  .clear-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

type TimeUnit = 'h' | 'm' | 's'
/** 列单位含 am/pm（use12-hours 时第四列） */
type ColumnUnit = TimeUnit | 'ampm'

interface TimeParts {
  h: number
  m: number
  s: number
}

interface PresetItem {
  label: string
  value: string
}

/** placement 合法取值：12 向（与 date-picker 同契约） */
const VALID_PLACEMENTS: readonly Placement[] = [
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
]

const VALID_SIZES = THREE_SIZES
const VALID_STATUSES = ['error', 'warning', 'success'] as const

/**
 * 面板 id：combobox 的 `aria-controls` 目标（展开态必填，axe aria-required-attr）。
 * 常量即可——id 在 shadow 根内作用域隔离；面板常驻 DOM（只被 class 收起），引用不悬空。
 */
const DROPDOWN_ID = 'oas-time-picker-dropdown'

function pad(v: number): string {
  return String(v).padStart(2, '0')
}

function parseTime(value: string): TimeParts | null {
  const m = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(value)
  if (!m) return null
  const p = { h: Number(m[1]), m: Number(m[2]), s: Number(m[3] ?? 0) }
  if (p.h > 23 || p.m > 59 || p.s > 59) return null
  return p
}

function partsToString(p: TimeParts): string {
  return `${pad(p.h)}:${pad(p.m)}:${pad(p.s)}`
}

export class OASTimePicker extends OASFormElement {
  /** 原生表单集成（label for / FormData / reset / fieldset disabled）；沿静态原型链已可继承，显式声明便于阅读与检索 */
  static override formAssociated = true

  static override get observedAttributes(): string[] {
    return [
      'value',
      'format',
      'step',
      'disabled',
      'disabled-skip',
      'clearable',
      'size',
      'status',
      'portal',
      'readonly',
      'open',
      'use12-hours',
      'is-range',
      'placement',
      'placeholder',
      'hide-disabled-options',
      'label',
      // 时区锚点：「此刻」按钮与默认时刻推导按指定 IANA 时区（缺省 local）
      'timezone',
      // 表单关联通道：required 驱动原生校验链（valueMissing）；name 变化需重同步范围 FormData 的 entry key
      'name',
      'required',
    ]
  }

  private triggerEl: HTMLInputElement | null = null
  private dropdown: HTMLElement | null = null
  /** portal 会话：默认开启——面板移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private columnsEl: HTMLElement | null = null
  /** 移动端底部抽屉承载件（oas-bottom-sheet；PC 形态 passive 透传） */
  private sheetEl: OASBottomSheet | null = null
  private openState = false
  /** 展开态下面板是否已初始化（防 update 重入 boot） */
  /** 起止两侧的时刻状态（单值长度 1，is-range 长度 2） */
  private sides: TimeParts[] = [{ h: 0, m: 0, s: 0 }]
  private committedValue = ''
  /** 上次同步进 sides 的 value 原文（update 时识别外部改值） */
  private lastSyncedValue = ''
  /** 初始值基线（form.reset 恢复目标）：初始渲染/受控写入跟随 value 属性刷新（form-associated） */
  private initialValue: string | null = null
  /** 用户交互脏标记（对齐原生 dirty 语义）：置位后基线冻结，reset 恢复基线并清脏 */
  private valueDirty = false
  private activeColumn = 0
  private units: TimeUnit[] = ['h', 'm', 's']
  /** 手输中标记：update 不回写 input.value 打断输入 */
  private typing = false
  /** 焦点在组件内：内部转移不派发 oas-focus/oas-blur */
  private focusWithin = false
  /** 非法 placement 仅告警一次 */
  private placementWarned = false
  /** 非法 timezone 仅告警一次 */
  private timezoneWarned = false
  /** 弹层内容尺寸观察器（bind 时创建，打开时挂到 dropdown——内容撑宽后重定位） */
  private dropdownGrowObserver: ResizeObserver | null = null
  /** aria-invalid 由 status=error 设置的所有权标志 */
  private invalidByStatus = false
  private _disabledTime:
    | ((parts: TimeParts) => { hours?: number[]; minutes?: number[]; seconds?: number[] } | null)
    | null = null
  private _presets: PresetItem[] | null = null

  /** @apiProperty 禁用时刻回调（回调无法用 attribute 表达；按当前时刻上下文求值） */
  get disabledTime():
    | ((parts: TimeParts) => { hours?: number[]; minutes?: number[]; seconds?: number[] } | null)
    | null {
    return this._disabledTime
  }

  set disabledTime(fn:
    | ((parts: TimeParts) => { hours?: number[]; minutes?: number[]; seconds?: number[] } | null)
    | null,) {
    this._disabledTime = fn
    if (this.isConnected && this.openState) this.renderColumns(false)
  }

  /** @apiProperty 快捷时刻预设数组（与 date-picker shortcuts 心智成对；赋值即重渲列） */
  get presets(): PresetItem[] | null {
    return this._presets
  }

  set presets(items: PresetItem[] | null) {
    this._presets = Array.isArray(items) ? items : null
    if (this.isConnected) this.renderPresets()
  }

  /**
   * 受控 open：属性即真相——在场=展开、移除=收起。宿主手势只派发
   * oas-open-change 通知宿主，由宿主决定是否增删属性，组件不强制写回；
   * 宿主自己写属性吸收状态时不回派事件（host 已知，避免双向绑定回环）。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered) {
      if (newValue !== null && !this.openState) {
        this.bootPanel(false)
      } else if (newValue === null && this.openState) {
        this.closeSync()
      }
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  private isRangeOn(): boolean {
    return this.hasAttr('is-range')
  }

  /** 冻结：注入禁用或只读（此刻按钮 / 清空一律不可写） */
  private isFrozen(): boolean {
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  /** 受控 open 属性在场但内部尚未展开：update 时补 boot 面板 */
  private openRequested(): boolean {
    if (!this.hasAttribute('open')) return false
    return !this.openState
  }

  private use12(): boolean {
    return this.hasAttr('use12-hours')
  }

  /** 生效时区（IANA 名）；缺省返回 null（宿主本地），非法回落本地并仅告警一次 */
  private effectiveTimezone(): string | null {
    const raw = this.getAttr('timezone', '')
    if (!raw.trim()) return null
    const tz = resolveTimezone(raw)
    if (!tz && !this.timezoneWarned) {
      this.timezoneWarned = true
      devWarn(`[oas-time-picker] 非法 timezone "${raw}"，已回落宿主本地时区`)
    }
    return tz
  }

  /** 生效时区下的「此刻」墙钟（本地 Date 装载目标时区分量），供「此刻」按钮/默认推导使用 */
  private nowInZone(): Date {
    return wallClockIn(this.effectiveTimezone())
  }

  /**
   * 视口 resize / 祖先滚动重定位（类字段引用：addEventListener 规范去重 + onReconnect 幂等重挂；
   * 同引用供弹层撑宽 ResizeObserver 复用）。仅展开态有意义（收起时无操作）。
   */
  private repositionOnViewportChange = (): void => {
    if (this.openState) this.positionDropdown()
  }

  /** 断开重连重绑（core onReconnect 钩子）：window resize/scroll 监听 cleanup 摘除后恢复
      （类字段引用，重挂不叠）；展开态下缩放/滚动下拉面板跟随重定位不失效 */
  protected override onReconnect(): void {
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, true)
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, true))
    // 重连补挂 visualViewport 跟随并登记清理（cleanup 已在断连时清空，下次断连据此摘除）
    window.visualViewport?.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('resize', this.repositionOnViewportChange))
    window.visualViewport?.addEventListener('scroll', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('scroll', this.repositionOnViewportChange))
    // watchMobileSheetMode 重挂（同 date-picker 的漏挂实抓；onCleanup 注册幂等）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
    // 开态断连重连：onCleanup 摘掉了外点监听并销毁 portal 会话，openState 仍为 true 时
    // update 不重走 syncDropdown——这里显式恢复（外点/portal 重建）
    if (this.openState) this.syncDropdown()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="picker" part="picker">
        <input class="trigger" part="trigger" type="text" role="combobox"
          aria-haspopup="listbox" aria-expanded="false" aria-controls="${DROPDOWN_ID}" autocomplete="off" spellcheck="false" />
        <button class="clear-btn" part="clear" type="button" hidden aria-label="">
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
        <svg class="chevron" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <oas-bottom-sheet part="sheet" passive portal="off">
          <div class="dropdown" part="dropdown" id="${DROPDOWN_ID}">
            <div class="presets" part="presets" hidden></div>
            <div class="columns" part="columns"></div>
            <div class="footer">
              <button type="button" class="now" part="now"></button>
            </div>
          </div>
        </oas-bottom-sheet>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定触发器/面板/外部点击事件（render 与水合路径共用） */
  private bind(): void {
    this.triggerEl = this.shadow.querySelector<HTMLInputElement>('[part="trigger"]')
    this.dropdown = this.shadow.querySelector<HTMLElement>('[part="dropdown"]')
    this.columnsEl = this.shadow.querySelector<HTMLElement>('[part="columns"]')
    // 面板可达性锚点（幂等补齐）：水合接管旧快照时模板不重建，id/aria-controls 由这里兜底
    this.dropdown?.setAttribute('id', DROPDOWN_ID)
    this.triggerEl?.setAttribute('aria-controls', DROPDOWN_ID)
    // 移动端底部抽屉承载件：oas-close（下滑/backdrop/Esc）→ 同步收起
    this.sheetEl = this.shadow.querySelector<OASBottomSheet>('oas-bottom-sheet')
    this.sheetEl?.addEventListener('oas-close', () => this.requestOpen(false))
    this.triggerEl?.addEventListener('click', () => this.toggle())
    this.triggerEl?.addEventListener('keydown', (e) => this.handleTriggerKey(e as KeyboardEvent))
    this.triggerEl?.addEventListener('input', () => {
      this.typing = true
    })
    this.triggerEl?.addEventListener('blur', () => this.commitTyped())
    const clearBtn = this.shadow.querySelector<HTMLButtonElement>('[part="clear"]')
    clearBtn?.addEventListener('mousedown', (e) => e.preventDefault())
    // 键盘激活标记：Enter/Space 触发 click 前先置位，清空后把焦点交还 trigger（鼠标路径不抢焦点，避免移动端弹键盘）
    let clearViaKeyboard = false
    clearBtn?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') clearViaKeyboard = true
    })
    clearBtn?.addEventListener('click', (e) => {
      e.stopPropagation()
      const viaKeyboard = clearViaKeyboard
      clearViaKeyboard = false
      this.clearValue()
      if (viaKeyboard) this.triggerEl?.focus()
    })
    // 面板内点击不触发「外部点击确认」：选项点击会重渲列 DOM
    this.dropdown?.addEventListener('click', (e) => e.stopPropagation())
    this.dropdown?.addEventListener('keydown', (e) => this.handleDropdownKey(e as KeyboardEvent))
    // 此刻按钮：填入当前时刻并确认关闭
    this.shadow.querySelector<HTMLElement>('[part="now"]')?.addEventListener('click', () => {
      if (this.isFrozen()) return
      const n = this.nowInZone()
      const p = { h: n.getHours(), m: n.getMinutes(), s: n.getSeconds() }
      this.sides = this.isRangeOn() ? [p, p] : [p]
      const detail = this.commitValue()
      this.requestOpen(false)
      this.emit('confirm', { value: detail })
      this.syncTrigger()
    })
    // 焦点事件：组件整体获得/失去焦点派发 oas-focus / oas-blur
    const wrapper = this.shadow.querySelector<HTMLElement>('.picker')
    wrapper?.addEventListener('focusin', () => {
      if (this.focusWithin) return
      this.focusWithin = true
      this.emit('focus')
    })
    wrapper?.addEventListener('focusout', (e) => {
      if (!this.focusWithin) return
      const related = (e as FocusEvent).relatedTarget
      if (related instanceof Node && wrapper.contains(related)) return
      this.focusWithin = false
      this.emit('blur')
    })
    this.onCleanup(() => removeOutsideDismiss(this.handleOutsideClick))
    this.onCleanup(() => document.removeEventListener('keydown', this.handleDocTabKey, true))
    // 视口 resize / 祖先滚动时重定位（仅展开态）
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, true)
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, true))
    // visualViewport 双事件：软键盘/捏合缩放推移可视带（offsetTop/height 变）时窗口 scroll/resize 不触发，面板据此重定位
    window.visualViewport?.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('resize', this.repositionOnViewportChange))
    window.visualViewport?.addEventListener('scroll', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('scroll', this.repositionOnViewportChange))
    // 弹层内容撑宽（spinner 列渲染晚于首次定位）后 popupRect 过期：RO 跟随尺寸变化重定位。
    // RTL 审计实抓：end 对齐曾按 60px 旧宽算 left，内容撑到 198px 后右溢 27px
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(this.repositionOnViewportChange)
      this.onCleanup(() => ro.disconnect())
      // dropdown 在 render 后才存在：绑定推迟到首次打开（见 watchDropdownGrowth）
      this.dropdownGrowObserver = ro
    }
    // 视口/指针形态变化（缩放/横竖屏/设备仿真）时重判定移动/PC 形态（不强刷）
    this.onCleanup(watchMobileSheetMode(() => this.resyncMobileMode()))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（trigger/dropdown/columns/bottom-sheet 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="trigger"]')) return false
    if (!this.shadow.querySelector('[part="dropdown"]')) return false
    if (!this.shadow.querySelector('[part="columns"]')) return false
    if (!this.shadow.querySelector('oas-bottom-sheet')) return false
    this.bind()
    return true
  }

  override disconnectedCallback(): void {
    // open 态断连回收 portal 会话（不留孤儿宿主）
    this.portalSession?.destroy()
    this.portalSession = null
    // onReconnect 重挂的外点监听无 cleanup 登记位（重连 → 再断连净泄漏）——幂等摘除
    removeOutsideDismiss(this.handleOutsideClick)
    document.removeEventListener('keydown', this.handleDocTabKey, true)
    super.disconnectedCallback()
  }

  protected override update(): void {
    // 移动形态同步：coarse pointer（触屏）或窄视口（<768px）→ bottom-sheet 底部抽屉承载
    this.syncMobileMode()
    this.syncSizeStatus()
    // form.reset 基线：初始渲染/受控写入（非用户交互的属性变化）跟随 value 属性刷新；
    // 用户交互置脏后基线冻结（与原生 dirty checkedness 同思路）
    if (!this.valueDirty) {
      const raw = this.getAttr('value', '')
      this.initialValue = raw === '' ? null : raw
    }
    this.syncTrigger()
    this.renderPresets()
    if (this.openRequested()) this.bootPanel(false)
    if (this.openState) {
      // 面板打开时外部 value 变化需同步内部 sides（受控模式下改属性即时反映；
      // lastSyncedValue 守卫避免无关节点属性变化冲掉面板内未提交的点选）
      const raw = this.getAttr('value', '')
      if (raw !== this.lastSyncedValue) {
        this.sides = this.parseSides()
        this.lastSyncedValue = raw
      }
      this.renderColumns(false)
    }
    // 原生表单数据 + 校验链同步（form-associated；无 name 时浏览器自动不提交）
    this.syncFormValue()
    this.syncValidity()
  }

  // ---- 开合（受控 open / oas-open-change） ----

  private toggle(): void {
    if (this.injectDisabled()) return
    if (this.openState) this.cancel()
    else this.requestOpen(true)
  }

  private requestOpen(next: boolean): void {
    if (this.hasAttribute('open')) {
      this.emit('open-change', { open: next })
      return
    }
    if (next) {
      if (this.openState) return
      this.bootPanel(true)
      this.emit('open-change', { open: true })
      return
    }
    if (!this.openState) return
    this.closeSync()
    this.emit('open-change', { open: false })
  }

  private bootPanel(focusNow: boolean): void {
    this.units = this.parseUnits(this.getAttr('format', 'HH:mm:ss'))
    this.sides = this.parseSides()
    this.lastSyncedValue = this.getAttr('value', '')
    this.committedValue = this.normalizedValue()
    this.activeColumn = 0
    this.typing = false
    this.openState = true
    this.syncDropdown()
    this.renderColumns(focusNow)
  }

  private closeSync(): void {
    this.openState = false
    this.typing = false
    this.syncDropdown()
    this.syncTrigger()
  }

  private cancel(): void {
    // 取消：恢复展开前已提交的值
    this.sides = this.parseSides()
    this.requestOpen(false)
  }

  private confirm(): void {
    if (this.hasAttr('readonly')) {
      this.requestOpen(false)
      return
    }
    const detail = this.commitValue()
    this.requestOpen(false)
    this.emit('confirm', { value: detail })
    this.syncTrigger()
  }

  /** 提交当前 parts（is-range 起止自动排序），有 diff 才写值派发 oas-change；返回 detail */
  private commitValue(): string | string[] {
    const next = this.currentValue()
    const nextRaw = this.isRangeOn() ? JSON.stringify(next) : (next as string)
    const detail: string | string[] = this.isRangeOn() ? (next as string[]) : next
    if (nextRaw !== this.committedValue) {
      // 用户交互置脏：冻结 reset 基线（须先于 setAttribute——回调内 update 会读脏标记）
      this.valueDirty = true
      this.setAttribute('value', nextRaw)
      this.emit('change', { value: detail })
      this.committedValue = nextRaw
    }
    // 值变化点同步原生表单数据 + 校验链（属性同值时无回调、不触发 update，这里兜底）
    this.syncFormValue()
    this.syncValidity()
    return detail
  }

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步（桌面展开且非 off → 面板移入宿主；移动形态/off/收起 → 拆会话还原） */
  private syncPortalSession(): void {
    // 非受控开合（requestOpen）只写内部开态不反射 open 属性——want 须读 openState，
    // 否则默认用法下 portal 永不挂载（死代码）
    const want = this.openState && !this.isMobileSheet() && this.portalOn()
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
      component: 'time-picker',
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
    if (!this.dropdown || !this.triggerEl) return
    this.dropdown.classList.toggle('open', this.openState)
    this.triggerEl.setAttribute('aria-expanded', String(this.openState))
    this.syncPortalSession()
    if (this.openState) {
      addOutsideDismiss(this.handleOutsideClick)
      // Safari/WebKit 键盘可达兜底（document 级 capture，面板开着时挂、关闭时摘）：
      // 「面板开 + 焦点在 body」形态（宿主编程开面板/焦点被移走）下 trigger/面板 keydown
      // 通道全部收不到，Tab 后面板悬空不收。capture 才能在 document 层先看到 body 上的 keydown。
      document.addEventListener('keydown', this.handleDocTabKey, true)
      // 移动形态：bottom-sheet 承载容器（设置 open 展开底部抽屉）；PC 形态：computePosition 锚定 trigger
      if (this.isMobileSheet()) {
        this.sheetEl?.setAttribute('open', '')
      } else {
        this.sheetEl?.removeAttribute('open')
        this.positionDropdown()
        // 首帧定位后内容仍会撑宽（spinner 列渲染）：RO 兜一次 + 一帧后复位
        this.dropdownGrowObserver?.observe(this.dropdown)
        requestAnimationFrame(() => {
          if (this.openState) this.positionDropdown()
        })
      }
    } else {
      this.sheetEl?.removeAttribute('open')
      this.dropdownGrowObserver?.disconnect()
      removeOutsideDismiss(this.handleOutsideClick)
      this.syncPortalSession()
      // 兜底监听随面板关闭摘除（与外点关闭完全同生命周期）
      document.removeEventListener('keydown', this.handleDocTabKey, true)
    }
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

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    // 面板 portal 到 body 级宿主后，面板/宿主在 path 中但不在 this 与 shadow 内——按「组件内」判定
    const inPortal = this.portalSession
      ? path.includes(this.portalSession.host) || path.includes(this.dropdown!)
      : false
    if (!path.includes(this) && !inPortal && !path.some((n) => n instanceof Node && this.shadow.contains(n))) {
      this.confirm()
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
    // Esc capture 补听（WebKit/Safari 平台惯例：鼠标点击 <input> 不移动焦点——展开后焦点
    // 仍在 body，本地 trigger/面板 keydown 通道收不到，与本函数 Tab 补听同源）。焦点在组件
    // 外且面板仍开只可能来自点击自身 trigger（外点已被 outside-dismiss 收面板）：capture
    // 阶段消费（防穿透关掉底层 modal）+ 关闭 + 焦点归还 trigger（对齐本地 Esc 路径）。
    // 焦点在组件内交本地通道处置。IME 组合期 Esc 用于取消组词，不关不消费。
    if (e.key === 'Escape') {
      if (isImeKeyEvent(e)) return
      if (e.defaultPrevented) return
      const path = e.composedPath()
      if (path.includes(this) || (this.portalSession && path.includes(this.portalSession.host))) return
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
    // 判定用 composedPath（而非 e.target + contains）：嵌套 shadow 场景 target 会 retarget
    // 到外层宿主导致误判「组件外」，与 handleOutsideClick 同款写法
    const path = e.composedPath()
    if (path.includes(this) || (this.portalSession && path.includes(this.portalSession.host))) return
    this.requestOpen(false)
  }

  // ---- 值解析 / 格式化 ----

  /** 当前 value 属性解析为两侧 parts（单值长度 1） */
  private parseSides(): TimeParts[] {
    const raw = this.getAttr('value', '')
    if (this.isRangeOn()) {
      try {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr) && arr.length === 2) {
          return [parseTime(String(arr[0])) ?? { h: 0, m: 0, s: 0 }, parseTime(String(arr[1])) ?? { h: 0, m: 0, s: 0 }]
        }
      } catch {
        /* 非法 JSON 走空态 */
      }
      return [
        { h: 0, m: 0, s: 0 },
        { h: 0, m: 0, s: 0 },
      ]
    }
    return [parseTime(raw) ?? { h: 0, m: 0, s: 0 }]
  }

  /** 当前 parts 序列化为值串（range 起止自动排序） */
  private currentValue(): string | string[] {
    if (!this.isRangeOn()) return partsToString(this.sides[0]!)
    const [a, b] = [partsToString(this.sides[0]!), partsToString(this.sides[1]!)]
    return a <= b ? [a, b] : [b, a]
  }

  /** value 属性的规范形态（空值时 range 为 JSON 空串对） */
  private normalizedValue(): string {
    const raw = this.getAttr('value', '')
    if (!raw) return ''
    return this.isRangeOn() ? JSON.stringify(this.parseSides().map(partsToString)) : raw
  }

  /** 12 小时制的 am/pm 本地化词（走 Intl dayPeriod，locale 通道） */
  private ampmWords(): { am: string; pm: string } {
    const locale = resolveLocale(this)
    const partsOf = (hour: number): string => {
      const parts = new Intl.DateTimeFormat(locale, {
        hour: 'numeric',
        hourCycle: 'h11',
      }).formatToParts(new Date(2000, 0, 1, hour, 0, 0))
      return parts.find((p) => p.type === 'dayPeriod')?.value ?? (hour < 12 ? 'AM' : 'PM')
    }
    return { am: partsOf(1), pm: partsOf(13) }
  }

  private hour12Of(h: number): number {
    const v = h % 12
    return v === 0 ? 12 : v
  }

  /** 手输解析：24h `H:mm[:ss]` 或 12h `h:mm[:ss] + 上午/下午词`（词走 Intl 本地化） */
  private parseInputTime(text: string): TimeParts | null {
    const s = text.trim()
    if (!s) return null
    const words = this.ampmWords()
    let pm = false
    let hadPeriod = false
    let body = s
    for (const [word, isPm] of [
      [words.pm, true],
      [words.am, false],
    ] as [string, boolean][]) {
      const re = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      if (re.test(body)) {
        pm = isPm
        hadPeriod = true
        body = body.replace(re, '').trim()
      }
    }
    const enPm = /\bpm\b/i.test(body)
    const enAm = /\bam\b/i.test(body)
    if (enPm || enAm) {
      pm = enPm
      hadPeriod = true
      body = body.replace(/\b[ap]m\b/i, '').trim()
    }
    const p = parseTime(body)
    if (!p) return null
    if (hadPeriod) {
      if (pm && p.h < 12) p.h += 12
      else if (!pm && p.h === 12) p.h = 0
      else if (p.h > 12) return null
    }
    return p
  }

  // ---- 步进 / 禁用 ----

  /** step 解析：JSON 三元组 {"h","m","s"}；单数字向后兼容 = 分钟步进 */
  private stepSteps(): { h: number; m: number; s: number } {
    const raw = this.getAttr('step', '')
    if (raw) {
      try {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const num = (v: unknown): number =>
            typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.floor(v) : 1
          return { h: num(parsed.h), m: num(parsed.m), s: num(parsed.s) }
        }
      } catch {
        /* 非法 JSON 走单数字通道 */
      }
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 1) return { h: 1, m: Math.floor(n), s: 1 }
    }
    return { h: 1, m: 1, s: 1 }
  }

  /** 当前列的可选值与禁用集合（disabledTime 按该侧当前时刻上下文求值） */
  private unitOptions(unit: ColumnUnit, sideIdx: number): { values: number[]; disabled: Set<number> } {
    if (unit === 'ampm') {
      return { values: [0, 1], disabled: new Set<number>() }
    }
    const steps = this.stepSteps()
    const step = unit === 'h' ? steps.h : unit === 'm' ? steps.m : steps.s
    const count = unit === 'h' ? (this.use12() ? 12 : 24) : 60
    const start = unit === 'h' && this.use12() ? 1 : 0
    const values: number[] = []
    for (let v = 0; v < count; v += step) values.push(start + v)
    const disabled = new Set<number>()
    const dt = this._disabledTime?.(this.sides[sideIdx] ?? this.sides[0]!)
    if (dt) {
      const list = unit === 'h' ? dt.hours : unit === 'm' ? dt.minutes : unit === 's' ? dt.seconds : null
      if (list) {
        for (const raw of list) {
          if (unit === 'h' && this.use12()) {
            // 12h 小时列：按当前上下午语境换算出显示值
            const ctx = this.sides[sideIdx] ?? this.sides[0]!
            const h24 = raw
            const isPm = h24 >= 12
            const v12 = h24 % 12 === 0 ? 12 : h24 % 12
            const periodMatch = isPm === ctx.h >= 12
            if (periodMatch) disabled.add(v12)
          } else {
            disabled.add(raw)
          }
        }
      }
    }
    return { values, disabled }
  }

  /** 值 → 列显示值（12h 小时列取 1-12 表示；ampm 列 0=am 1=pm） */
  private displayValueOf(unit: ColumnUnit, parts: TimeParts): number {
    if (unit === 'ampm') return parts.h >= 12 ? 1 : 0
    if (unit === 'h' && this.use12()) return this.hour12Of(parts.h)
    return parts[unit]
  }

  /** 列显示值 → 写回 parts（12h 小时列保持当前上下午语境；ampm 列切换上下午） */
  private applyColumnValue(unit: ColumnUnit, parts: TimeParts, v: number): void {
    if (unit === 'ampm') {
      const isPm = v === 1
      const h12 = this.hour12Of(parts.h)
      parts.h = isPm ? (h12 % 12) + 12 : h12 % 12
      return
    }
    if (unit === 'h' && this.use12()) {
      parts.h = parts.h >= 12 ? (v % 12) + 12 : v % 12
      return
    }
    parts[unit] = v
  }

  /** 就近吸附：值不在步进集合时取距离最近的选项（仅显示，不主动改值） */
  private nearestOf(values: number[], v: number): number {
    let best = values[0] ?? 0
    let bestDist = Infinity
    for (const cand of values) {
      const dist = Math.abs(cand - v)
      if (dist < bestDist) {
        best = cand
        bestDist = dist
      }
    }
    return best
  }

  // ---- 列渲染 / 键盘 ----

  private parseUnits(format: string): TimeUnit[] {
    const units: TimeUnit[] = []
    if (/[Hh]/.test(format)) units.push('h')
    if (/m/.test(format)) units.push('m')
    if (/s/.test(format)) units.push('s')
    return units.length > 0 ? units : ['h', 'm', 's']
  }

  /** 扁平列描述：每侧的时分秒列（+12h 时的 am/pm 列） */
  private columnList(): { side: number; unit: ColumnUnit }[] {
    const out: { side: number; unit: ColumnUnit }[] = []
    for (let s = 0; s < this.sides.length; s++) {
      for (const u of this.units) out.push({ side: s, unit: u })
      if (this.use12()) out.push({ side: s, unit: 'ampm' })
    }
    return out
  }

  private unitLabel(unit: ColumnUnit): string {
    if (unit === 'ampm') {
      const w = this.ampmWords()
      return `${w.am} / ${w.pm}`
    }
    if (unit === 'h') return this.t('timePicker.hour')
    if (unit === 'm') return this.t('timePicker.minute')
    return this.t('timePicker.second')
  }

  private renderColumns(focusNow: boolean): void {
    const cols = this.columnsEl
    if (!cols) return
    cols.innerHTML = ''
    const list = this.columnList()
    const single = this.sides.length === 1
    const groupOf: HTMLElement[] = []
    if (!single) {
      for (let s = 0; s < this.sides.length; s++) {
        const g = document.createElement('div')
        g.className = 'column-group'
        g.setAttribute('data-side', s === 0 ? 'start' : 'end')
        cols.appendChild(g)
        groupOf.push(g)
        if (s === 1) {
          const sep = document.createElement('span')
          sep.className = 'range-sep'
          sep.textContent = '~'
          cols.insertBefore(sep, g)
        }
      }
    }
    list.forEach((desc, i) => {
      const parts = this.sides[desc.side]!
      const parent = single ? cols : groupOf[desc.side]!
      const col = document.createElement('div')
      col.className = 'column'
      col.setAttribute('role', 'listbox')
      col.setAttribute('aria-label', this.unitLabel(desc.unit))
      const { values, disabled } = this.unitOptions(desc.unit, desc.side)
      const current = this.displayValueOf(desc.unit, parts)
      const shown = values.includes(current) ? current : this.nearestOf(values, current)
      if (desc.unit === 'ampm') {
        const words = this.ampmWords()
        for (const v of [0, 1]) {
          const btn = this.createOption(String(v), v === 0 ? words.am : words.pm, v === shown, false, () => {
            this.applyColumnValue('ampm', parts, v)
            this.activeColumn = i
            this.renderColumns(true)
          })
          col.appendChild(btn)
        }
      } else {
        for (const v of values) {
          const isDisabled = disabled.has(v)
          // hide-disabled-options：禁用选项直接不渲染（隐藏而非灰显）；
          // 键盘跳禁与就近吸附基于值集合运算，不依赖选项 DOM，行为不受影响
          if (isDisabled && this.hasAttr('hide-disabled-options')) continue
          const btn = this.createOption(String(v), pad(v), v === shown, isDisabled, () => {
            this.applyColumnValue(desc.unit, parts, v)
            this.activeColumn = i
            this.renderColumns(true)
          })
          col.appendChild(btn)
        }
      }
      parent.appendChild(col)
    })
    if (focusNow) {
      const colNodes = [...cols.querySelectorAll<HTMLElement>('.column')]
      const col = colNodes[this.activeColumn]
      const option =
        col?.querySelector<HTMLButtonElement>('.option.selected') ??
        col?.querySelector<HTMLButtonElement>('.option:not(.disabled)')
      option?.focus()
      option?.scrollIntoView?.({ block: 'center' })
    }
  }

  private createOption(
    dataValue: string,
    text: string,
    selected: boolean,
    disabled: boolean,
    onPick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'option'
    btn.setAttribute('role', 'option')
    btn.setAttribute('data-value', dataValue)
    btn.textContent = text
    btn.setAttribute('aria-selected', String(selected))
    btn.tabIndex = selected ? 0 : -1
    if (selected) btn.classList.add('selected')
    if (disabled) {
      btn.classList.add('disabled')
      btn.setAttribute('aria-disabled', 'true')
    }
    btn.addEventListener('click', () => {
      if (disabled) return
      onPick()
    })
    return btn
  }

  /** presets 快捷时刻按钮列（与 date-picker shortcuts 视觉成对） */
  private renderPresets(): void {
    const wrap = this.shadow.querySelector<HTMLElement>('[part="presets"]')
    if (!wrap) return
    const items = this._presets
    if (!items || items.length === 0) {
      wrap.hidden = true
      wrap.innerHTML = ''
      return
    }
    wrap.hidden = false
    wrap.innerHTML = items
      .map(
        (it, i) =>
          `<button type="button" class="preset" part="preset" data-index="${i}">${escapeHtml(it.label)}</button>`,
      )
      .join('')
    for (const btn of wrap.querySelectorAll<HTMLButtonElement>('.preset')) {
      const idx = Number(btn.dataset.index)
      btn.addEventListener('click', () => {
        const item = items[idx]
        if (!item || this.hasAttr('readonly')) return
        const p = parseTime(item.value)
        if (!p) return
        // 用户交互置脏：冻结 reset 基线（须先于 setAttribute——回调内 update 会读脏标记）
        this.valueDirty = true
        if (this.isRangeOn()) {
          const value = [item.value, item.value]
          this.setAttribute('value', JSON.stringify(value))
          this.emit('change', { value })
        } else {
          this.setAttribute('value', partsToString(p))
          this.emit('change', { value: partsToString(p) })
        }
        this.requestOpen(false)
        this.syncTrigger()
      })
    }
  }

  private handleTriggerKey(e: KeyboardEvent): void {
    if (this.injectDisabled()) return
    // 展开态 Tab（触发器输入框上）：先提交手输再收面板，然后放行（不 preventDefault）——
    // 收面板（closeSync）会复位 typing 并回写显示，若不先提交，随后浏览器焦点迁移触发的
    // blur → commitTyped 因 !typing 早退，手输完整合法值被静默丢弃（语义定案：手输完整
    // 合法值 + Tab = 值已提交）。非法/空手输在 commitTyped 内回退显示（非破坏，Esc=取消
    // 语义不受影响）。浏览器在默认行为里计算 Tab 目标时面板区已不可见，原生顺序导航落到
    // 面板外下一可聚焦元素（Shift+Tab 反向同理）。关闭态无面板可收，幂等放行。
    if (e.key === 'Tab') {
      if (this.openState) {
        this.commitTyped()
        this.requestOpen(false)
      }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault()
      this.commitTyped()
      if (!this.openState) this.requestOpen(true)
      else {
        // 已展开：焦点送进当前列（输入框 → 面板）
        const colNodes = [...(this.columnsEl?.querySelectorAll<HTMLElement>('.column') ?? [])]
        colNodes[this.activeColumn]?.querySelector<HTMLButtonElement>('.option.selected')?.focus()
      }
    } else if (e.key === 'Escape' && this.openState) {
      // IME 组合中的 Esc 用于取消组词，不收起面板
      if (isImeKeyEvent(e)) return
      // 开态真实收起即消费：preventDefault + stopPropagation（事件不再传给底层 modal/drawer）
      e.preventDefault()
      e.stopPropagation()
      this.revertInput()
      this.cancel()
    }
  }

  private handleDropdownKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      this.adjustActive(e.key === 'ArrowUp' ? 1 : -1)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      this.moveColumn(e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      this.jumpColumn('first')
    } else if (e.key === 'End') {
      e.preventDefault()
      this.jumpColumn('last')
    } else if (e.key === 'Enter') {
      e.preventDefault()
      this.confirm()
    } else if (e.key === 'Escape') {
      // 开态才消费 + IME 组合态不消费（Esc 交还输入法/继续传给底层 modal/drawer）
      if (isImeKeyEvent(e) || !this.openState) return
      e.preventDefault()
      e.stopPropagation()
      this.cancel()
    } else if (e.key === 'Tab') {
      // 面板内 Tab（列选项/预设/此刻钮上，含 Shift+Tab 反向）：确认提交 + 收面板 + 焦点还
      // trigger，不 preventDefault——与外点关闭同口径（离板未显式取消 = 提交，Esc 才是取消）；
      // 不还焦则浏览器以 display:none 内节点为起点算 Tab 目标会落 body，还焦后顺序导航从
      // trigger 继续。readonly 时 confirm 内部只收面板不提交。
      this.confirm()
      this.triggerEl?.focus()
    }
  }

  /** ↑↓ 调整当前列（跳过禁用项，回绕；ampm 列切换上下午） */
  private adjustActive(delta: 1 | -1): void {
    const desc = this.columnList()[this.activeColumn]
    if (!desc) return
    const parts = this.sides[desc.side]!
    if (desc.unit === 'ampm') {
      this.applyColumnValue('ampm', parts, parts.h >= 12 ? 0 : 1)
      this.renderColumns(true)
      return
    }
    const { values, disabled } = this.unitOptions(desc.unit, desc.side)
    const current = this.displayValueOf(desc.unit, parts)
    let idx = values.indexOf(current)
    if (idx < 0) idx = values.indexOf(this.nearestOf(values, current))
    if (idx < 0) return
    for (let step = 0; step < values.length; step++) {
      idx = (idx + delta + values.length) % values.length
      if (!disabled.has(values[idx]!)) {
        this.applyColumnValue(desc.unit, parts, values[idx]!)
        break
      }
    }
    this.renderColumns(true)
  }

  private moveColumn(dir: 1 | -1): void {
    const n = this.columnList().length
    this.activeColumn = (this.activeColumn + dir + n) % n
    this.renderColumns(true)
  }

  /** Home/End：跳当前列首/末个可选值（跳过禁用） */
  private jumpColumn(which: 'first' | 'last'): void {
    const desc = this.columnList()[this.activeColumn]
    if (!desc || desc.unit === 'ampm') return
    const parts = this.sides[desc.side]!
    const { values, disabled } = this.unitOptions(desc.unit, desc.side)
    const ordered = which === 'first' ? values : [...values].reverse()
    const target = ordered.find((v) => !disabled.has(v))
    if (target !== undefined) {
      this.applyColumnValue(desc.unit, parts, target)
      this.renderColumns(true)
    }
  }

  // ---- 触发器（输入框化 + 手输通道） ----

  private syncTrigger(): void {
    const i = this.triggerEl
    if (!i) return
    const disabled = this.injectDisabled()
    const readonly = this.hasAttr('readonly')
    i.disabled = disabled
    i.readOnly = disabled || readonly || this.isRangeOn()
    const placeholder = this.getAttr('placeholder', this.t('timePicker.placeholder'))
    i.placeholder = placeholder
    // 可访问命名：label 属性（表单标签，对齐 oas-select 契约）> placeholder 回退；
    // 走基类通道——外部 <label for> 已转发名称时让位（value property 赋值 / locale 切换都会
    // 直调 update()，不经 runUpdateAndNotify 的尾部 re-sync，直写会踩掉外部名）
    this.setFallbackInnerLabel(this.getAttr('label', '') || placeholder)
    if (!this.typing) i.value = this.displayText()
    const nowBtn = this.shadow.querySelector<HTMLElement>('[part="now"]')
    if (nowBtn) nowBtn.textContent = this.t('calendar.today')
    const clearBtn = this.shadow.querySelector<HTMLElement>('[part="clear"]')
    if (clearBtn) {
      clearBtn.setAttribute('aria-label', this.t('input.clear'))
      clearBtn.hidden = !(this.hasAttr('clearable') && !disabled && !readonly && this.getAttr('value', '') !== '')
    }
  }

  /** trigger 显示文本（24h 走 format token；12h 走 Intl 12 小时制；range 显示起止） */
  private displayText(): string {
    const raw = this.getAttr('value', '')
    if (!raw) return ''
    const locale = resolveLocale(this)
    const format = this.getAttr('format', 'HH:mm:ss')
    const one = (p: TimeParts): string => {
      if (this.use12()) {
        const bag: Intl.DateTimeFormatOptions = {
          hour: '2-digit',
          hourCycle: 'h11',
        }
        if (/m/.test(format)) bag.minute = '2-digit'
        if (/s/.test(format)) bag.second = '2-digit'
        return new Intl.DateTimeFormat(locale, bag).format(new Date(2000, 0, 1, p.h, p.m, p.s))
      }
      return formatToken(new Date(2000, 0, 1, p.h, p.m, p.s), format, locale)
    }
    const sides = this.parseSides()
    if (this.isRangeOn()) return `${one(sides[0]!)} ~ ${one(sides[1]!)}`
    return one(sides[0]!)
  }

  /** 手输提交：合法 → 写值派发 oas-change；非法/为空 → 回退原显示（非破坏） */
  private commitTyped(): void {
    const i = this.triggerEl
    if (!i || !this.typing) return
    this.typing = false
    if (this.isRangeOn() || this.hasAttr('readonly') || this.injectDisabled()) {
      i.value = this.displayText()
      return
    }
    const p = this.parseInputTime(i.value)
    if (p) {
      const value = partsToString(p)
      if (value !== this.getAttr('value', '')) {
        // 用户交互置脏：冻结 reset 基线（须先于 setAttribute——回调内 update 会读脏标记）
        this.valueDirty = true
        this.setAttribute('value', value)
        this.emit('change', { value })
        return
      }
    }
    i.value = this.displayText()
  }

  /** Esc/取消：丢弃未提交键入，回退当前值显示 */
  private revertInput(): void {
    this.typing = false
    const i = this.triggerEl
    if (i) i.value = this.displayText()
  }

  /** clearable：清空值并派发 oas-clear + oas-change（空值）；readonly 拦截 */
  private clearValue(): void {
    if (this.isFrozen()) return
    const prev = this.getAttr('value', '')
    if (prev === '') return
    let prevDetail: string | string[] = prev
    if (this.isRangeOn()) {
      try {
        const arr = JSON.parse(prev)
        if (Array.isArray(arr)) prevDetail = arr.map(String)
      } catch {
        /* 保持原串 */
      }
    }
    // 用户交互置脏：清空后的值不回写 reset 基线（与原生「用户清空不改善通初始值」一致）
    this.valueDirty = true
    this.removeAttribute('value')
    this.emit('clear', { value: prevDetail })
    this.emit('change', { value: '' })
    this.syncTrigger()
    // 值变化点同步原生表单数据 + 校验链（属性移除路径经 update 已同步，这里兜底）
    this.syncFormValue()
    this.syncValidity()
    this.triggerEl?.focus()
  }

  /**
   * @apiProperty 当前值（公开读通道）：等价既有 getFormValue() 语义的当前值，形态与 oas-change detail 一致——
   * 单值为 value 属性原串（空 → 空串）；is-range 为 JSON 数组解析后的字符串数组
   * （非法 JSON → 空数组）。
   */
  get value(): string | string[] {
    const raw = this.getAttr('value', '')
    if (raw === '') return ''
    if (!this.isRangeOn()) return raw
    try {
      const arr: unknown = JSON.parse(raw)
      if (Array.isArray(arr)) return arr.map(String)
    } catch {
      /* 非法 JSON → 空数组 */
    }
    return []
  }

  /**
   * 程序性写值（受控赋值即生效语义）：数组写 JSON 序列化受控 `value` 属性，空值移除属性
   * （与内部清空路径一致）；update() 强制应用（同值 `setAttribute` 不触发
   * attributeChangedCallback），展开态经组件既有 lastSyncedValue 守卫同步面板 sides——
   * 同值写入不冲掉面板内未提交点选，异值写入即时反映。不派发任何事件、不动 valueDirty
   * （受控写入跟随刷新 reset 基线，用户交互置脏后基线冻结的既有语义不变）。
   */
  set value(v: string | string[] | null) {
    if (Array.isArray(v)) {
      this.setAttribute('value', JSON.stringify(v.map(String)))
    } else {
      const next = v == null ? '' : String(v)
      if (next === '') this.removeAttribute('value')
      else this.setAttribute('value', next)
    }
    if (this.hasRendered) this.update()
  }

  // ---- 原生表单集成（form-associated） ----

  /**
   * 表单值快照（form-associated）：
   * - 单值：value 属性字符串（组件现有 value 格式）；无选中 → null（FormData 不含此项）
   * - 范围：原生「两条 entry」语义，key 为 `${name}-start` / `${name}-end`；两侧皆空 → null；
   *   只选一半（JSON 缺侧或一侧非法）→ 两条都写（空侧空串）
   */
  protected override getFormValue(): string | FormData | null {
    const raw = this.getAttr('value', '')
    if (!this.isRangeOn()) return raw === '' ? null : raw
    let start = ''
    let end = ''
    try {
      const arr = JSON.parse(raw)
      if (Array.isArray(arr)) {
        const s0 = arr.length > 0 ? String(arr[0]) : ''
        const s1 = arr.length > 1 ? String(arr[1]) : ''
        start = parseTime(s0) ? s0 : ''
        end = parseTime(s1) ? s1 : ''
      }
    } catch {
      /* 非法 JSON 走全空 */
    }
    if (start === '' && end === '') return null
    const fd = new FormData()
    const name = this.getAttr('name', '')
    fd.append(`${name}-start`, start)
    fd.append(`${name}-end`, end)
    return fd
  }

  /** 必填未满足：required 且表单值为 null（范围模式语义由 getFormValue 决定） */
  private requiredMissing(): boolean {
    if (!this.hasAttr('required')) return false
    return this.getFormValue() === null
  }

  /** 原生校验链同步：required 且无选中（范围模式为两侧皆空）→ valueMissing（flag 为 true 时 message 按 Chromium 契约必须非空） */
  private syncValidity(): void {
    if (this.requiredMissing()) {
      this.setValidity({ valueMissing: true }, this.t('form.valueMissing'))
    } else {
      this.setValidity({})
    }
  }

  /** 表单 reset：恢复初始值基线并清脏（受控源为 value 属性），不派发事件（与原生 reset 一致） */
  protected override resetFormValue(): void {
    this.valueDirty = false
    this.typing = false
    if (this.initialValue === null) this.removeAttribute('value')
    else this.setAttribute('value', this.initialValue)
    // 属性同值/缺席时无回调、不触发 update，UI 兜底刷新（触发器显示文本/清除钮显隐）
    this.syncTrigger()
    this.syncFormValue()
    this.syncValidity()
  }

  /** shadow 内真实焦点目标：触发器 input。显式覆盖，避免默认选择器误中清除钮（tabindex=-1）等 */
  protected override get innerControl(): HTMLElement | null {
    return this.triggerEl
  }

  // ---- 浮层定位（fixed + computePosition，与 date-picker 同契约） ----

  private resolvePlacement(): Placement {
    const raw = this.getAttr('placement', 'bottom-start')
    if ((VALID_PLACEMENTS as readonly string[]).includes(raw)) return raw as Placement
    if (!this.placementWarned) {
      this.placementWarned = true
      devWarn(
        `[oas-time-picker] 非法 placement "${raw}"，已回落 bottom-start（支持 12 向：top/bottom/left/right × start/end）`,
      )
    }
    return 'bottom-start'
  }

  private positionDropdown(): void {
    if (!this.dropdown || !this.triggerEl) return
    if (this.isMobileSheet()) return // 移动形态由 bottom-sheet 承载，跳过 fixed 锚定
    const anchorRect = this.triggerEl.getBoundingClientRect()
    // 先撑宽再测量/定位：dropdown 为 content-box（padding 8px + border 1px），首开时时间列尚未渲染，
    // 撑宽前测会按固有宽度算 left → 写完 width 实宽变大，首帧右缘越出视口避让边距
    this.dropdown.style.width = `${Math.max(anchorRect.width, 120)}px`
    const popupRect = this.dropdown.getBoundingClientRect()
    const viewport = getViewportRect()
    const {
      top,
      left,
      placement: actual,
    } = computePosition(anchorRect, popupRect, this.resolvePlacement(), viewport, 4, true, {
      collisionPadding: 8,
      direction: resolveDirection(this),
    })
    this.dropdown.style.top = `${top}px`
    this.dropdown.style.left = `${left}px`
    this.dropdown.setAttribute('data-placement', actual)
  }

  /** size/status 镜像到宿主 data-*（供 :host([data-*]) 样式消费），error 联动 aria-invalid */
  private syncSizeStatus(): void {
    const size = normalizeSize(this.injectValue('size', 'medium'), VALID_SIZES, 'medium')
    this.setAttribute('data-size', size)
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
}
