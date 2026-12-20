import { OASElement } from '@oas-ui/core/oas-element'
import { isImeKeyEvent } from '@oas-ui/core/ime'
import { isRtl } from '../../shared/direction.js'
import { stableHash36 } from '../../shared/stable-id.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { registerOverlayLayer } from '../../shared/overlay-z.js'
import { acquireModalInert } from '../../shared/overlay-inert.js'
import '../../data/virtual-list/index.js'
import type { OASVirtualList } from '../../data/virtual-list/index.js'

export interface CommandItem {
  /** 显示文案 */
  label: string
  /** 选中值（oas-select detail.value） */
  value: string
  /** 搜索关键词（可选），参与 label 之外的匹配 */
  keywords?: string[]
  /** 分组名（可选），同组项渲染分组标题 */
  group?: string
  disabled?: boolean
  /** 项图标：SVG path d 字符串或完整 <svg> 标记（宿主数据，视为可信内容） */
  icon?: string
  /** 快捷键标注（右对齐 kbd），如 "meta+p" / "ctrl+shift+s" */
  shortcut?: string
  /** 副标题（description） */
  description?: string
  /**
   * 声明式多级子级：选中进入下一级（不派发 oas-select，派发 oas-navigate { path, level }）。
   * 与 page 子页通道并存，同时存在时 children 优先；清洗递归（非法项丢弃、深度上限 8 层）。
   * 空数组 + levelLoader 组合为动态子级占位（loader 按路径拉取）；空数组无 loader 视为普通命令。
   */
  children?: CommandItem[]
  /** 子页命令（嵌套页面）：选中进入子页，Esc/空搜索词 Backspace 面包屑回退 */
  page?: CommandItem[]
  /** 视图插槽名：选中进入 `<slot name="view-{view}">`（面板内嵌表单/视图） */
  view?: string
  /** 忽略过滤强制显示（创建型入口） */
  forceMount?: boolean
  /** 渲染为分隔行（不可导航/不可选中） */
  separator?: boolean
}

/** levelLoader 上下文：path 为从根到当前项的层级 key（value）路径，index 为当前项在其所在层级的可见索引 */
export interface CommandLevelContext {
  path: string[]
  index: number
}

/** 动态子级加载器：声明式 children 优先；返回数组（同步或 Promise），结果按路径缓存 */
export type CommandLevelLoader = (ctx: CommandLevelContext) => CommandItem[] | Promise<CommandItem[]>

interface PageEntry {
  title: string
  view: string | null
  items: CommandItem[]
  /** 本级 key 路径（children 多级导航用；根为 []；page/view 通道恒 []） */
  path: string[]
  /** children 多级页标记（pop/面包屑跳转时事件分流：oas-navigate vs oas-page-change） */
  kind?: 'children'
  /** 入口项图标（面包屑各级显示；首层无 icon 时回落内置根图标） */
  icon?: string
}

/** 当前级动态拉取状态（children loader 通道） */
interface LevelRequest {
  path: string[]
  item: CommandItem
  index: number
}

interface RecentEntry {
  value: string
  label: string
  icon?: string
  shortcut?: string
  description?: string
}

interface ScoredItem {
  item: CommandItem
  score: number
}

/** 快捷键标注的符号映射（键名 → 符号；未命中按字面大写渲染） */
const SHORTCUT_SYMBOLS: Record<string, string> = {
  meta: '⌘',
  cmd: '⌘',
  command: '⌘',
  ctrl: '⌃',
  control: '⌃',
  shift: '⇧',
  alt: '⌥',
  option: '⌥',
  opt: '⌥',
  esc: '⎋',
  escape: '⎋',
  enter: '↵',
  return: '↵',
  backspace: '⌫',
  delete: '⌦',
  tab: '⇥',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  space: '␣',
  spacebar: '␣',
}

const MAX_RECENTS = 10

/**
 * children 多级深度上限（第 8 层可达，更深层截断）：
 * 声明式数据可能超深甚至循环引用（property 通道传对象引用），递归清洗按深度截断防栈炸。
 */
const MAX_LEVEL_DEPTH = 8

/** 面包屑首层默认图标（入口项无 icon 时标示根级；path 以 currentColor 描边，颜色走 token） */
const ROOT_BREADCRUMB_ICON = 'M3 10.5 12 3l9 7.5M5.5 9.5V20h13V9.5M9.5 20v-5.5h5V20'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
.overlay {
  position: fixed;
  inset: 0;
  background: var(--oas-color-overlay);
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 20vh;
  /* append-to portal host 为 pointer-events:none（不吞页面指针，pointer-events 可继承）——
     遮罩与面板显式恢复可交互 */
  pointer-events: auto;
}
/* 开合过渡：overlay 整体淡入（背景遮罩 + 面板随父淡入）、panel 自身轻微上移；
   只动 transform/opacity（command 无浮层定位测量，不污染测量；reduced-motion 关闭） */
.overlay:not([hidden]) {
  animation: oas-command-fade 160ms var(--oas-ease-out);
}
.overlay:not([hidden]) .panel {
  animation: oas-command-rise 160ms var(--oas-ease-out);
}
@keyframes oas-command-fade {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes oas-command-rise {
  from {
    transform: translateY(8px);
  }
  to {
    transform: translateY(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .overlay:not([hidden]),
  .overlay:not([hidden]) .panel {
    animation: none;
  }
}
.overlay[hidden] {
  display: none;
}
.panel {
  box-sizing: border-box;
  width: 560px;
  max-width: 90vw;
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-lg);
  box-shadow: var(--oas-shadow-lg);
  color: var(--oas-color-text-primary);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.breadcrumb {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-bottom: 1px solid var(--oas-color-border);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.breadcrumb[hidden] {
  display: none;
}
.back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  line-height: 1;
  cursor: pointer;
}
.back:hover {
  background: var(--oas-color-bg-hover);
}
.back:focus-visible {
  box-shadow: var(--oas-focus-ring);
  outline: none;
}
.crumbs {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  overflow: hidden;
  white-space: nowrap;
  min-width: 0;
}
.crumb + .crumb::before {
  content: '/';
  margin-inline-end: var(--oas-space-1);
  color: var(--oas-color-text-disabled);
}
.crumb {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 中间级：可点按钮（跳转到该级） */
button.crumb {
  padding: 2px var(--oas-space-1);
  border: none;
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-secondary);
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
}
button.crumb:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
button.crumb:focus-visible {
  box-shadow: var(--oas-focus-ring);
  outline: none;
}
/* 当前级：非交互强调 */
.crumb-current {
  color: var(--oas-color-text-primary);
  font-weight: 600;
}
.crumb-icon {
  display: inline-flex;
  align-items: center;
  flex: none;
}
.crumb-icon svg {
  width: 12px;
  height: 12px;
  display: block;
}
.search {
  box-sizing: border-box;
  width: 100%;
  height: var(--oas-control-height-lg);
  padding: 0 var(--oas-space-3);
  border: none;
  border-bottom: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-lg);
  font-family: inherit;
  outline: none;
}
.search:focus {
  box-shadow: inset 0 -2px 0 var(--oas-color-primary);
}
.body {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.list {
  max-height: 40vh;
  overflow-y: auto;
  padding: var(--oas-space-1);
}
.list[hidden] {
  display: none;
}
.vlist[hidden] {
  display: none;
}
.group {
  padding: var(--oas-space-2) var(--oas-space-3) var(--oas-space-1);
  font-size: var(--oas-font-size-xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--oas-color-text-secondary);
}
.option {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-primary);
}
.option:hover {
  background: var(--oas-color-bg-hover);
}
.option.active,
.option.active:hover {
  background: var(--oas-color-primary);
  color: var(--oas-color-bg);
}
.option[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}
.option-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
}
.option-icon svg {
  width: 16px;
  height: 16px;
  display: block;
}
.option-main {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
  flex: 1;
}
.option-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.option-desc {
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.option.active .option-desc {
  color: var(--oas-color-bg);
  opacity: 0.8;
}
mark.hl {
  background: color-mix(in srgb, var(--oas-color-primary) 20%, transparent);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}
.option.active mark.hl {
  background: color-mix(in srgb, var(--oas-color-bg) 25%, transparent);
}
.option-shortcut {
  margin-inline-start: auto;
  flex: none;
}
.option-shortcut kbd {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 5px;
  background: var(--oas-color-bg-hover);
  border: 1px solid var(--oas-color-border-strong);
  border-radius: var(--oas-radius-sm);
  box-shadow: inset 0 -2px 0 var(--oas-color-border);
  font-size: 11px;
  color: var(--oas-color-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', Menlo, monospace;
}
.option-shortcut kbd .sep {
  color: var(--oas-color-text-disabled);
}
.option.active .option-shortcut kbd {
  background: color-mix(in srgb, var(--oas-color-bg) 20%, transparent);
  border-color: color-mix(in srgb, var(--oas-color-bg) 40%, transparent);
  box-shadow: none;
  color: var(--oas-color-bg);
}
.check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--oas-color-primary);
  font-size: 12px;
}
.check[hidden] {
  display: none;
}
.option.active .check {
  color: var(--oas-color-bg);
}
.separator {
  height: 1px;
  margin: var(--oas-space-1) var(--oas-space-3);
  background: var(--oas-color-border);
}
.loading-row {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-4) var(--oas-space-3);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.spinner {
  width: 14px;
  height: 14px;
  flex: none;
  border: 2px solid var(--oas-color-border-strong);
  border-top-color: var(--oas-color-primary);
  border-radius: 50%;
  animation: oas-command-spin 0.8s linear infinite;
}
@keyframes oas-command-spin {
  to {
    transform: rotate(360deg);
  }
}
/* children loader 错误态：错误文案 + 重试按钮 */
.error-row {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-4) var(--oas-space-3);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.retry {
  flex: none;
  border: 1px solid var(--oas-color-border-strong);
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-primary);
  padding: 2px var(--oas-space-2);
  font-family: inherit;
  font-size: var(--oas-font-size-xs);
  cursor: pointer;
}
.retry:hover {
  background: var(--oas-color-bg-hover);
}
.retry:focus-visible {
  box-shadow: var(--oas-focus-ring);
  outline: none;
}
.empty {
  padding: var(--oas-space-5);
  text-align: center;
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
}
.empty[hidden] {
  display: none;
}
/* 子级空结果的「返回上级」行 */
.empty-back {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  margin-top: var(--oas-space-2);
  padding: var(--oas-space-1) var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-primary);
  font-family: inherit;
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
}
.empty-back:hover {
  background: var(--oas-color-bg-hover);
}
.empty-back:focus-visible {
  box-shadow: var(--oas-focus-ring);
  outline: none;
}
.empty-back[hidden] {
  display: none;
}
/* ===== 移动端触摸目标：coarse pointer 下选项行/返回钮最小高度抬到 --oas-touch-target-min ===== */
@media (pointer: coarse) {
  .option,
  .back,
  button.crumb,
  .retry,
  .empty-back {
    min-height: var(--oas-touch-target-min, 44px);
  }
}
.view {
  padding: var(--oas-space-3);
}
.view[hidden] {
  display: none;
}
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-top: 1px solid var(--oas-color-border);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
}
.footer[hidden] {
  display: none;
}
.hints {
  display: flex;
  align-items: center;
  gap: var(--oas-space-3);
}
.hints[hidden] {
  display: none;
}
.hint {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
}
.hint kbd {
  padding: 0 var(--oas-space-1);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-bg-hover);
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', Menlo, monospace;
  font-size: 10px;
  color: var(--oas-color-text-secondary);
}
.confirm {
  flex: none;
  border: none;
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
  padding: var(--oas-space-1) var(--oas-space-3);
  font-size: var(--oas-font-size-xs);
  font-family: inherit;
  cursor: pointer;
}
.confirm:hover {
  background: var(--oas-color-primary-hover);
}
.confirm:focus-visible {
  box-shadow: var(--oas-focus-ring);
  outline: none;
}
.confirm[hidden] {
  display: none;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .back:focus-visible,
  button.crumb:focus-visible,
  .retry:focus-visible,
  .empty-back:focus-visible,
  .confirm:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
  /* 搜索框原用 inset 下划线阴影标示焦点 */
  .search:focus {
    outline: 1px solid CanvasText;
    outline-offset: -1px;
    box-shadow: none;
  }
}
`

export class OASCommand extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'items',
      'open',
      'value',
      'selected',
      'hotkey',
      'should-filter',
      'loading',
      'limit',
      'recent',
      'recent-storage-key',
      'close-on-select',
      'multiple',
      'virtual',
      'item-height',
      'append-to',
      'portal',
      // 模态背景 inert 屏蔽开关（缺省 on；off 回退不改背景）
      'inert-background',
    ]
  }

  private itemsList: CommandItem[] = []
  /** 当前页可见项（根 = items 属性，子页 = item.page 快照，children 级 = 声明子级或 loader 结果） */
  private activeItems: CommandItem[] = []
  /** 当前级 key 路径（根为 []；children 进入累积，返回/跳转恢复） */
  private activePath: string[] = []
  private overlayEl: HTMLElement | null = null
  private panelEl: HTMLElement | null = null
  private listEl: HTMLElement | null = null
  private searchEl: HTMLInputElement | null = null
  private breadcrumbEl: HTMLElement | null = null
  private backBtn: HTMLButtonElement | null = null
  private crumbsEl: HTMLElement | null = null
  private vlist: OASVirtualList | null = null
  private viewEl: HTMLElement | null = null
  private viewSlotEl: HTMLSlotElement | null = null
  private footerEl: HTMLElement | null = null
  private hintsEl: HTMLElement | null = null
  private footerSlotEl: HTMLSlotElement | null = null
  private emptyEl: HTMLElement | null = null
  private emptyTextEl: HTMLElement | null = null
  private emptySlotEl: HTMLSlotElement | null = null
  private confirmEl: HTMLButtonElement | null = null
  /** 当前过滤后可见项（不含分组标题/分隔行），与渲染顺序一一对应 */
  private visibleItems: CommandItem[] = []
  private activeIndex = 0
  /**
   * 上一次渲染的可见序列签名（value 序列）。
   * 列表重建 / 过滤结果变化时 activeIndex 归零，避免 Enter 命中旧索引项；
   * 仅无关属性触发的重渲染（序列不变）保留方向键高亮。
   */
  private visibleSig = ''
  private searchQuery = ''
  /** IME 组合态标记：防 Safari 确认候选的 Enter 已置 isComposing=false 但 compositionend 未派发时误执行命令 */
  private composing = false
  private wasOpen = false
  /** 级联静默收起标记：closeSilent() 期间置位，onClose 跳过 open-change 与 previousFocus 抢焦 */
  private suppressCloseEffects = false
  /** 断连重连待补焦标记：onReconnect 置位，紧随的重连 update() 末尾消费（不重跑 onOpen） */
  private reconnectFocusPending = false
  private previousFocus: HTMLElement | null = null
  private optionSeq = 0
  /** 嵌套页面堆栈（根为空数组） */
  private pages: PageEntry[] = []
  private activeView: string | null = null
  private recents: RecentEntry[] = []
  private recentsLoaded = false
  private multiValues: string[] = []
  private _filter: ((query: string, items: CommandItem[]) => CommandItem[]) | null = null
  /** levelLoader property 通道（声明式 children 优先；结果按路径缓存） */
  private _levelLoader: CommandLevelLoader | null = null
  /** loader 结果缓存（key = path 串接；实例级；换 loader 清空） */
  private levelCache = new Map<string, CommandItem[]>()
  /** 当前级 loader 拉取态（null = 无拉取） */
  private levelPending: LevelRequest | null = null
  /** 当前级 loader 错误态（null = 无错误；重试按钮消费） */
  private levelError: LevelRequest | null = null
  /** 拉取序号（竞态守卫：pending 期间离开该级后，过期 resolve 不应用不写缓存） */
  private levelSeq = 0
  /** 子级空结果的「返回上级」行 */
  private emptyBackEl: HTMLButtonElement | null = null
  /** 共享 portal 会话（STYLE 注入 + 变量转发 + 主题联动 + 插槽桥接随会话托管） */
  private portalSession: OverlayPortalSession | null = null
  /** 当前会话挂载时使用的显式 append-to 目标；null 表示自动目标会话（参与全屏无损迁移） */
  private portalExplicitTarget: HTMLElement | null = null
  /** portal 挂载中重入守卫（防挂载中途的重入同步拆/挂产生孤儿宿主） */
  private portalSyncing = false
  /** 显式层级账本注销句柄（挂载入账、销毁注销） */
  private releaseOverlayLayer: (() => void) | null = null
  /** listbox 容器 id（由 value 身份派生、实例内不变；同 value 实例共享 id，shadow 内解析无串扰；aria-controls 指向） */
  private listboxId = ''
  private vlistId = ''
  /** document keydown 幂等重挂守卫（断开重连后 update() 恢复，防丢失） */
  private keyBound = false
  /** document keydown 处理器（bind 时注入实现；幂等重挂保证 remove 用同一引用） */
  private onDocumentKey: ((e: KeyboardEvent) => void) | null = null
  /** 子元素通道观察器：light DOM 里 oas-command-item 增删或属性/文本变化 → 重解析渲染 */
  private childObserver: MutationObserver | null = null
  /** 模态背景 inert 句柄（打开时获取、关闭/切 off/断连时释放；幂等） */
  private releaseCommandInert: (() => void) | null = null
  /** 施加 inert 时登记的 portal 宿主引用（宿主变化时重取句柄刷新豁免路径） */
  private inertPortalHost: HTMLElement | null = null

  /** inert-background 开关：缺省 on；显式 off 回退不改背景（浮层宿主表面适配 ②） */
  private inertBackgroundOn(): boolean {
    return this.getAttr('inert-background', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 背景 inert 同步（update 内、syncPortal 之后、显隐边沿之前调用）：open + 已连接 + 开关 on
   * 时持有句柄（打开即模态——全屏遮罩 + 焦点圈禁，无 no-mask 回退通道）；portal 宿主变化时
   * 刷新豁免根——共享层对同模态重复获取原位更新 `getPortalHost` 并作废旧句柄，不重排栈序
   * （下层 command 热拆 append-to 不得抢走上层栈顶）。关闭边沿必须先于 onClose 归还焦点释放
   * ——真实浏览器对仍带 inert 的背景子树调用 focus() 是 no-op。断连即时释放，防被移除元素
   * 在断连微任务里重新屏蔽背景。
   */
  private syncCommandInert(): void {
    const want = this.hasAttr('open') && this.isConnected && this.inertBackgroundOn()
    const host = this.portalSession?.host ?? null
    if (want && (!this.releaseCommandInert || this.inertPortalHost !== host)) {
      this.inertPortalHost = host
      this.releaseCommandInert = acquireModalInert(this, { getPortalHost: () => this.portalSession?.host ?? null })
    } else if (!want && this.releaseCommandInert) {
      this.releaseCommandInert()
      this.releaseCommandInert = null
      this.inertPortalHost = null
    }
  }

  /** property 通道（Vue/React 把 items 识别为实例属性走赋值；setter 反射到 attribute 统一解析链路） */
  get items(): CommandItem[] {
    return this.itemsList
  }
  set items(value: CommandItem[] | string) {
    try {
      this.setAttribute('items', typeof value === 'string' ? value : JSON.stringify(value))
    } catch {
      /* 序列化失败（如循环引用 children）静默保留旧值；解析侧清洗另有深度截断防炸 */
    }
  }

  /**
   * @apiProperty 动态子级加载器（property 函数通道，回调无法用 attribute 表达）：
   * `(ctx: { path: string[], index: number }) => CommandItem[] | Promise<CommandItem[]>`。
   * 声明式 `children` 优先；`children: []` 的项进入时按路径调用 loader（结果按路径缓存，
   * 同 path 不重复调用，换 loader 自动清空）；Promise 期间当前级显示加载态（spinner + aria-busy），
   * 抛错/返回非数组显示错误行 + 重试。
   */
  get levelLoader(): CommandLevelLoader | null {
    return this._levelLoader
  }
  set levelLoader(fn: CommandLevelLoader | null) {
    this._levelLoader = typeof fn === 'function' ? fn : null
    this.levelCache.clear()
    if (this.isConnected) this.renderList()
  }

  /** 自定义过滤函数通道（property 赋值；should-filter=false 时忽略，过滤交给宿主） */
  get filter(): ((query: string, items: CommandItem[]) => CommandItem[]) | null {
    return this._filter
  }
  set filter(fn: ((query: string, items: CommandItem[]) => CommandItem[]) | null) {
    this._filter = typeof fn === 'function' ? fn : null
    if (this.isConnected) this.renderList()
  }

  /** 当前搜索词（空态插槽宿主读取 / 外部过滤场景可读） */
  get query(): string {
    return this.searchQuery
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="overlay" part="overlay" hidden>
        <div class="panel" part="panel" role="dialog" aria-modal="true">
          <div class="breadcrumb" part="breadcrumb" hidden>
            <button class="back" part="back" type="button"></button>
            <div class="crumbs" part="crumbs"></div>
          </div>
          <input class="search" part="search" type="text" role="combobox"
            aria-autocomplete="list" aria-expanded="true"
            aria-keyshortcuts="ArrowDown ArrowUp Enter ArrowRight ArrowLeft Escape Backspace" />
          <div class="body" part="body">
            <div class="list" part="list" role="listbox"></div>
            <oas-virtual-list class="vlist" part="virtual-list" hidden></oas-virtual-list>
            <div class="view" part="view" hidden></div>
            <div class="empty" part="empty" hidden>
              <span class="empty-text" part="empty-text"></span>
              <button class="empty-back" part="empty-back" type="button" hidden></button>
              <slot name="empty"></slot>
            </div>
          </div>
          <div class="footer" part="footer" hidden>
            <span class="hints" part="hints"></span>
            <slot name="footer"></slot>
            <button class="confirm" part="confirm" type="button" hidden></button>
          </div>
        </div>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.overlayEl = this.shadow.querySelector('.overlay')
    this.panelEl = this.shadow.querySelector('.panel')
    this.listEl = this.shadow.querySelector('.list')
    this.searchEl = this.shadow.querySelector('.search')
    this.breadcrumbEl = this.shadow.querySelector('.breadcrumb')
    this.backBtn = this.shadow.querySelector('.back')
    this.crumbsEl = this.shadow.querySelector('.crumbs')
    this.vlist = this.shadow.querySelector<OASVirtualList>('oas-virtual-list')
    this.viewEl = this.shadow.querySelector('.view')
    this.footerEl = this.shadow.querySelector('.footer')
    this.hintsEl = this.shadow.querySelector('.hints')
    this.footerSlotEl = this.shadow.querySelector('slot[name="footer"]')
    this.emptyEl = this.shadow.querySelector('.empty')
    this.emptyTextEl = this.shadow.querySelector('.empty-text')
    this.emptySlotEl = this.shadow.querySelector('slot[name="empty"]')
    this.emptyBackEl = this.shadow.querySelector('.empty-back')
    this.confirmEl = this.shadow.querySelector('.confirm')
    // aria-controls：listbox / 虚拟列表容器 id 由 value 身份派生（FNV-1a base36）——
    // bind 在 SSR 渲染路径同样执行（id 进快照），自增序号会让快照不可复现；
    // 懒派生一次实例内不变，SSR 与客户端、同属性多次渲染逐字节一致。
    // 已知口径：search 的 aria-controls 为跨 shadow IDREF（默认形态 listbox 在组件
    // shadow；append-to portal 只搬 overlay 容器，search 仍在组件 shadow），读屏不
    // 解析——与家族内 popover/tooltip 同一口径，非 id 策略引入。
    if (!this.listboxId) {
      this.listboxId = `oas-command-list-${stableHash36(this.getAttr('value', ''))}`
      this.vlistId = `oas-command-vlist-${this.listboxId.split('-').pop()}`
    }
    this.listEl?.setAttribute('id', this.listboxId)
    this.vlist?.setAttribute('id', this.vlistId)

    this.searchEl?.addEventListener('input', () => {
      const v = this.searchEl?.value ?? ''
      // 受控/非受控都实时更新内部查询（列表响应式）；受控时属性由宿主回写
      this.searchQuery = v
      this.activeIndex = 0
      this.emit('input', { value: v })
      this.renderList()
    })
    // 插槽内容动态变化（宿主往 footer/empty 塞内容）时重新同步显隐
    this.footerSlotEl?.addEventListener('slotchange', () => this.syncFooter())
    this.emptySlotEl?.addEventListener('slotchange', () => {
      if (this.emptyEl && !this.emptyEl.hidden) this.showEmpty(this.searchQuery.trim())
    })
    this.searchEl?.addEventListener('compositionstart', () => {
      this.composing = true
    })
    this.searchEl?.addEventListener('compositionend', () => {
      this.composing = false
    })
    this.searchEl?.addEventListener('keydown', (e) => this.handleSearchKey(e as KeyboardEvent))
    // 点击遮罩空白处关闭
    this.overlayEl?.addEventListener('click', (e: MouseEvent) => {
      if ((e.target as HTMLElement).classList.contains('overlay')) this.close()
    })
    this.backBtn?.addEventListener('click', () => this.popPage())
    this.emptyBackEl?.addEventListener('click', () => this.popPage())
    this.confirmEl?.addEventListener('click', () => this.confirmMulti())
    // 虚拟滚动：复用 oas-virtual-list 的窗口计算，把每个可见项渲染为选项行
    this.vlist?.addEventListener('oas-item', ((
      e: CustomEvent<{
        index: number
        item: CommandItem
        element: HTMLElement
      }>,
    ) => {
      const d = e.detail
      if (d && d.item && d.element) this.fillOptionRow(d.element, d.item, d.index)
    }) as EventListener)

    const onDocumentKey = (e: KeyboardEvent): void => {
      // 唤起快捷键（可配置 / "false" 关闭）
      const combos = this.hotkeyCombos()
      if (combos) {
        for (const combo of combos) {
          if (this.matchesCombo(e, combo)) {
            e.preventDefault()
            this.toggle()
            return
          }
        }
      }
      if (e.key === 'Escape' && this.hasAttr('open')) {
        e.preventDefault()
        // 嵌套页面：Esc 先回退子页，根层才关闭
        if (this.pages.length > 0) this.popPage()
        else this.close()
        return
      }
      // 焦点陷阱：打开时 Tab 在面板内循环
      if (e.key === 'Tab' && this.hasAttr('open')) this.trapTab(e)
    }
    this.onDocumentKey = onDocumentKey
    this.updateDocumentKey()
    // append-to portal 会话随断连回收（面板回 shadow、宿主移除、层级账本注销——不留孤儿宿主）
    this.onCleanup(() => this.destroyPortal())
  }

  /**
   * 幂等重挂 document keydown（hotkey 唤起 / Esc 关闭 / Tab 焦点陷阱）。
   * 缺陷修复：bind() 仅 render 时执行一次，断开重连后 cleanup 已移除监听但不再重挂——
   * 重连后 hotkey / Esc / Tab 陷阱全部失效（与 tour 同款）。update() 每次连接都调用本方法，
   * keyBound 守卫保证同周期内不重复挂载、断开时 cleanup 复位标记。
   */
  private updateDocumentKey(): void {
    if (this.keyBound || !this.onDocumentKey) return
    this.keyBound = true
    document.addEventListener('keydown', this.onDocumentKey)
    this.onCleanup(() => {
      this.keyBound = false
      if (this.onDocumentKey) document.removeEventListener('keydown', this.onDocumentKey)
    })
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 断连兜底销毁 portal（幂等）：拆会话还原 overlay、注销层级账本，无孤儿宿主 */
  override disconnectedCallback(): void {
    this.destroyPortal()
    this.releaseCommandInert?.()
    this.releaseCommandInert = null
    this.inertPortalHost = null
    super.disconnectedCallback()
  }

  /**
   * 断连重连（<KeepAlive> / StrictMode 摘挂）：基类 connectedCallback 在本钩子之后同步执行 update()。
   * 这里只打补焦标记，待 update() 重挂 document keydown / inert / portal 后统一补焦搜索框——
   * 不重跑 onOpen()（避免清空搜索词/多选/子页状态或重发 open-change），也不抢外部已有焦点。
   */
  protected override onReconnect(): void {
    this.reconnectFocusPending = true
  }

  /** 真水合：校验 SSR 快照结构（overlay/list 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.overlay')) return false
    if (!this.shadow.querySelector('.list')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    // 子元素通道观察器（重连后重建；items 属性显式时子元素被忽略，观察器空转无副作用）
    this.ensureChildObserver()
    if (this.pages.length === 0) this.parseItems()
    const open = this.hasAttr('open')
    // 断开重连恢复 document keydown（幂等，见 updateDocumentKey 注释）
    this.updateDocumentKey()
    if (this.overlayEl) this.overlayEl.hidden = !open
    if (this.panelEl) this.panelEl.setAttribute('aria-label', this.t('command.label'))
    if (this.searchEl) {
      this.searchEl.setAttribute('aria-label', this.t('command.search'))
      this.searchEl.placeholder = this.t('command.placeholder')
    }
    // 受控 value（搜索词）：外部回写 / 初始值同步输入框
    if (this.hasAttr('value')) {
      const v = this.getAttr('value', '')
      if (v !== this.searchQuery) {
        this.searchQuery = v
        if (this.searchEl) this.searchEl.value = v
      }
    }
    // append-to portal 会话先于 inert 与显隐边沿建立（首轮豁免路径即指向 portal 宿主；
    // 首开时 syncPortal 不抢焦，由 onOpen 记录来源焦点后再聚焦搜索框）
    this.syncPortal()
    // 背景 inert 必须先于显隐边沿：关闭边沿 onClose 归还焦点时背景已恢复可聚焦，
    // 否则真实浏览器对仍 inert 的背景触发器 focus() 为 no-op，焦点滞留面板/落 body
    this.syncCommandInert()
    // 打开：记录来源焦点并聚焦输入框；关闭：归还焦点；两个方向都派发 oas-open-change
    if (open && !this.wasOpen) {
      this.onOpen()
    } else if (!open && this.wasOpen) {
      this.onClose()
    }
    this.renderList()
    // 受控 selected（当前项）：外部值定位高亮（renderList 之后，visibleItems 已就绪）
    if (this.hasAttr('selected')) {
      this.syncActiveFromValue(this.getAttr('selected', ''))
      this.syncActive()
    }
    this.syncBreadcrumb()
    this.syncFooter()
    if (this.reconnectFocusPending) {
      this.reconnectFocusPending = false
      this.restorePanelFocus()
    }
  }

  /** 深焦点当前是否落在面板交互面内（含自身 shadow 与 portal 宿主 shadow） */
  private isPanelFocusTarget(node: Node): boolean {
    if (this.overlayEl && containsDeep(this.overlayEl, node)) return true
    const host = this.portalSession?.host
    return !!host && containsDeep(host, node)
  }

  /** 焦点是否已丢出面板且未落在外部独立控件上（body / null / 外层宿主空焦点） */
  private focusLostFromPanel(): boolean {
    if (typeof document === 'undefined') return false
    const active = document.activeElement
    if (active === null || active === document.body || active === document.documentElement) return true
    const deep = deepActiveElement()
    if (!deep) return true
    if (this.isPanelFocusTarget(deep)) return false
    // 外层宿主（含 shadow 链祖先）：摘挂期间内部焦点被重置为空，仍视为面板丢焦；外部独立控件不抢焦
    return deep !== document.body && deep.contains(this)
  }

  /** 开态热拆 portal / 断连重连后的焦点补位：仅补焦搜索框，不清状态、不派发事件 */
  private restorePanelFocus(): void {
    if (!this.hasAttr('open') || !this.wasOpen || !this.isConnected || !this.searchEl) return
    if (!this.focusLostFromPanel()) return
    this.searchEl.focus({ preventScroll: true })
  }

  private onOpen(): void {
    this.wasOpen = true
    this.previousFocus = document.activeElement as HTMLElement
    // 每次打开从根页开始（嵌套页面/视图/多选状态复位；loader 结果缓存保留——同 path 不重复调）
    this.pages = []
    this.activePath = []
    this.activeView = null
    this.multiValues = []
    this.levelPending = null
    this.levelError = null
    // 受控 value：不重置（保留宿主值）；非受控：清空搜索词
    if (this.hasAttr('value')) {
      this.searchQuery = this.getAttr('value', '')
    } else {
      this.searchQuery = ''
    }
    if (this.searchEl) this.searchEl.value = this.searchQuery
    this.activeIndex = 0
    this.ensureRecentsLoaded()
    if (this.searchEl) this.searchEl.focus()
    this.emit('open-change', { open: true })
  }

  private onClose(): void {
    this.wasOpen = false
    const silent = this.suppressCloseEffects
    if (!silent) this.previousFocus?.focus()
    this.previousFocus = null
    this.pages = []
    this.activePath = []
    this.activeView = null
    this.levelPending = null
    this.levelError = null
    if (!silent) this.emit('open-change', { open: false })
  }

  private toggle(): void {
    if (this.hasAttr('open')) this.close()
    else this.setAttribute('open', '')
  }

  private close(): void {
    this.removeAttribute('open')
  }

  /**
   * 公开：静默收起命令面板（供父浮层关闭边沿级联调用）：
   * 不派发 oas-open-change、不抢跑 previousFocus 回焦（焦点归还由父浮层统一负责）；
   * 用户 Esc / 点选 / 关闭钮及宿主常规 removeAttribute('open') 的既有事件与回焦行为不变。
   */
  closeSilent(): void {
    if (!this.hasAttr('open')) return
    this.suppressCloseEffects = true
    try {
      this.removeAttribute('open')
    } finally {
      this.suppressCloseEffects = false
    }
  }

  private parseItems(): void {
    // 双通道：items 属性显式设置时数据驱动优先；否则解析子元素收敛到同一 items 模型渲染
    if (this.hasAttribute('items')) {
      try {
        const parsed: unknown = JSON.parse(this.getAttr('items', '[]'))
        this.itemsList = this.cleanItems(parsed, 0)
      } catch {
        this.itemsList = []
      }
    } else {
      this.itemsList = this.parseChildItems()
    }
    this.activeItems = this.itemsList
  }

  // ==================== children 多级清洗 ====================

  /**
   * items 树递归清洗：非法项丢弃（label/value 非字符串）、children 深度上限 8 层截断
   * （超深/循环引用防栈炸）。children 清洗后保留字段（含空数组——levelLoader 动态子级占位）；
   * page 子页通道同步浅清洗（与既有 pushPage 进入时的逐层 filter 条件一致，行为不变）。
   */
  private cleanItems(items: unknown, depth: number): CommandItem[] {
    if (!Array.isArray(items) || depth > MAX_LEVEL_DEPTH) return []
    const out: CommandItem[] = []
    for (const raw of items) {
      if (!isCommandItemLike(raw)) continue
      out.push(this.cleanItem(raw, depth))
    }
    return out
  }

  private cleanItem(src: CommandItem, depth: number): CommandItem {
    const item: CommandItem = { label: src.label, value: src.value }
    if (typeof src.group === 'string') item.group = src.group
    if (src.disabled === true) item.disabled = true
    if (typeof src.icon === 'string') item.icon = src.icon
    if (typeof src.shortcut === 'string') item.shortcut = src.shortcut
    if (typeof src.description === 'string') item.description = src.description
    if (typeof src.view === 'string') item.view = src.view
    if (src.forceMount === true) item.forceMount = true
    if (src.separator === true) item.separator = true
    if (Array.isArray(src.keywords)) {
      const kws = src.keywords.filter((k): k is string => typeof k === 'string' && k.length > 0)
      if (kws.length > 0) item.keywords = kws
    }
    // children：声明式多级（第 8 层之后的子级截断；空数组保留 = loader 动态占位）
    if (Array.isArray(src.children) && depth < MAX_LEVEL_DEPTH) {
      item.children = this.cleanItems(src.children, depth + 1)
    }
    // page：既有子页通道（不限深，逐层清洗条件与 pushPage 一致，行为不变）
    if (Array.isArray(src.page)) {
      const page = this.cleanItems(src.page, depth + 1)
      if (page.length > 0) item.page = page
    }
    return item
  }

  // ==================== 子元素声明式通道 ====================

  /**
   * 子元素通道解析层：把 light DOM 的 `<oas-command-item>` 收敛为内部 items 模型
   * （与 parseItems 单一渲染路径，后续 renderList/键盘/事件全部无感）。
   */
  private parseChildItems(): CommandItem[] {
    return this.parseChildLevel(this.children)
  }

  /** 解析一层子元素为 CommandItem[]（仅识别数据载体元素，其余 light DOM 内容忽略） */
  private parseChildLevel(elements: HTMLCollection | Element[]): CommandItem[] {
    const items: CommandItem[] = []
    for (const child of Array.from(elements)) {
      if (child.tagName === 'OAS-COMMAND-ITEM') items.push(this.childToItem(child))
    }
    return items
  }

  /**
   * 单个 <oas-command-item> → CommandItem（默认插槽文本为 label，属性对齐 items 字段；
   * keywords 逗号拆分 trim 去空；forceMount/separator 为布尔属性；
   * 直接子 oas-command-item 递归为 page 子页）。
   */
  private childToItem(el: Element): CommandItem {
    const item: CommandItem = {
      label: this.childLabel(el),
      // value 为必填字段：载体未声明时给空串（与 items 通道一致不消费无 value 的选择语义）
      value: el.getAttribute('value') ?? '',
    }
    const group = el.getAttribute('group')
    if (group) item.group = group
    if (el.hasAttribute('disabled')) item.disabled = true
    const icon = el.getAttribute('icon')
    if (icon) item.icon = icon
    const shortcut = el.getAttribute('shortcut')
    if (shortcut) item.shortcut = shortcut
    const description = el.getAttribute('description')
    if (description) item.description = description
    const view = el.getAttribute('view')
    if (view) item.view = view
    if (el.hasAttribute('force-mount')) item.forceMount = true
    if (el.hasAttribute('separator')) item.separator = true
    const keywords = el.getAttribute('keywords')
    if (keywords) {
      const kws = keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
      if (kws.length > 0) item.keywords = kws
    }
    const children = this.parseChildLevel(el.children)
    if (children.length > 0) item.page = children
    return item
  }

  /** 默认插槽 label 文本：跳过嵌套 oas-command-item 数据载体（其文本属于子页而非 label） */
  private childLabel(el: Element): string {
    let text = ''
    for (const node of el.childNodes) {
      if (node instanceof Element && node.tagName === 'OAS-COMMAND-ITEM') continue
      text += node.textContent ?? ''
    }
    return text.trim()
  }

  /**
   * 子元素通道观察器：只监听 light DOM 子元素（数据载体增删/属性/文本变化 → 重解析）。
   * 防自身动作循环：append-to 的插槽桥接（syncPortal 把 empty/footer/view-* 节点移入/
   * 移出 portal host）也是组件自身对 light DOM 的写入，会产生 childList 记录——用
   * isChildChannelMutation 过滤，只响应 oas-command-item 相关变化，桥接空转不重渲染。
   */
  private ensureChildObserver(): void {
    if (this.childObserver) return
    const observer = new MutationObserver((records) => {
      if (!records.some((r) => this.isChildChannelMutation(r))) return
      this.update()
    })
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
      attributeFilter: [
        'value',
        'group',
        'disabled',
        'icon',
        'shortcut',
        'description',
        'view',
        'force-mount',
        'separator',
        'keywords',
        'slot',
      ],
    })
    this.childObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childObserver = null
    })
  }

  /** 突变记录是否属于子元素通道（oas-command-item 增删/属性/文本）；其余（如插槽桥接的
      empty/footer/view-* 节点搬运）与本通道无关，跳过避免自身动作触发无谓重渲染 */
  private isChildChannelMutation(record: MutationRecord): boolean {
    if (record.type === 'attributes') {
      return record.target instanceof Element && record.target.tagName === 'OAS-COMMAND-ITEM'
    }
    if (record.type === 'characterData') {
      // 文本节点变化：向上找最近的元素祖先，落在 oas-command-item 内才算
      let node: Node | null = record.target
      while (node && !(node instanceof Element)) node = node.parentNode
      return node instanceof Element && node.tagName === 'OAS-COMMAND-ITEM'
    }
    // childList：变更发生在 oas-command-item 内（如 label 文本整体替换，target 即该载体、
    // added/removed 为文本节点）；或新增/移除的节点是 oas-command-item、子树内含 oas-command-item
    if (record.target instanceof Element && record.target.tagName === 'OAS-COMMAND-ITEM') return true
    for (const n of [...record.addedNodes, ...record.removedNodes]) {
      if (!(n instanceof Element)) continue
      if (n.tagName === 'OAS-COMMAND-ITEM') return true
      if (n.querySelector('oas-command-item')) return true
      // 命名插槽载体（empty/footer/view-*）增删：portal 期间需重跑 update 补桥接/拆桥
      const slot = n.getAttribute('slot')
      if (slot === 'empty' || slot === 'footer' || slot?.startsWith('view-')) return true
    }
    return false
  }

  // ==================== 唤起快捷键 ====================

  /** 解析 hotkey 属性 → 组合列表；"false"/空 返回 null（关闭内置监听） */
  private hotkeyCombos(): string[][] | null {
    const raw = this.getAttr('hotkey', 'mod+k')
    if (raw === '' || raw === 'false') return null
    return raw
      .split(',')
      .map((c) =>
        c
          .trim()
          .toLowerCase()
          .split('+')
          .map((t) => t.trim())
          .filter(Boolean),
      )
      .filter((c) => c.length > 0)
  }

  /** 严格匹配：所需修饰键必须按下；未要求的 shift/alt 不得按下（防误触） */
  private matchesCombo(e: KeyboardEvent, combo: string[]): boolean {
    const key = combo[combo.length - 1]!
    const mods = combo.slice(0, -1)
    let ok = true
    if (mods.includes('mod')) {
      ok = e.metaKey || e.ctrlKey
    } else {
      if (mods.some((m) => m === 'meta' || m === 'cmd' || m === 'command') && !e.metaKey) ok = false
      if (mods.some((m) => m === 'ctrl' || m === 'control') && !e.ctrlKey) ok = false
    }
    const needAlt = mods.some((m) => m === 'alt' || m === 'option' || m === 'opt')
    const needShift = mods.includes('shift')
    if (needAlt !== e.altKey) ok = false
    if (needShift !== e.shiftKey) ok = false
    if (e.key.toLowerCase() !== key) ok = false
    return ok
  }

  // ==================== 键盘操作 ====================

  private handleSearchKey(e: KeyboardEvent): void {
    // IME 组合态：方向键/Enter 留给输入法候选窗，不拦截、不移动高亮、不执行命令
    if (isImeKeyEvent(e) || this.composing) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      this.moveActive(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      this.moveActive(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // 视图模式：Enter 交给插槽内的表单，不接管
      if (this.activeView) return
      this.selectActive()
    } else if (e.key === (isRtl(this) ? 'ArrowLeft' : 'ArrowRight')) {
      // 进入子级：仅当前项可达下一级（声明式 children 或 children:[] + loader）时接管，否则保留光标移动。
      // RTL 下层级前进方向朝左（对齐 oas-menu 同款镜像），物理键随书写方向换向
      if (this.activeView || this.hasAttr('multiple')) return
      const item = this.visibleItems[this.activeIndex]
      if (item && this.canEnterLevel(item)) {
        e.preventDefault()
        this.select(item, this.activeIndex)
      }
    } else if (e.key === (isRtl(this) ? 'ArrowRight' : 'ArrowLeft')) {
      // 返回上级：有上级才接管；视图/搜索输入场景保留光标移动。RTL 下回退方向朝右（menu 同款）
      if (this.activeView || this.pages.length === 0) return
      e.preventDefault()
      this.popPage()
    } else if (e.key === 'Backspace' && this.searchQuery === '' && this.pages.length > 0) {
      // 空搜索词 Backspace 回退子页（分页模式）
      e.preventDefault()
      this.popPage()
    }
  }

  private moveActive(dir: 1 | -1): void {
    const n = this.visibleItems.length
    if (n === 0) return
    // 跳过 disabled 项（最多绕一圈回到自身）
    for (let i = 1; i <= n; i++) {
      const idx = (this.activeIndex + dir * i + n) % n
      if (!this.visibleItems[idx]!.disabled) {
        this.activeIndex = idx
        break
      }
    }
    this.emitActive()
    this.scrollActiveIntoView()
    this.syncActive()
  }

  private emitActive(): void {
    const item = this.visibleItems[this.activeIndex]
    if (!item) return
    this.emit('active', { value: item.value })
  }

  private selectActive(): void {
    const item = this.visibleItems[this.activeIndex]
    if (item) this.select(item, this.activeIndex)
  }

  /** 当前项是否可进入下一级：声明式 children 非空，或 children:[] + loader（动态子级占位） */
  private canEnterLevel(item: CommandItem): boolean {
    if (!Array.isArray(item.children)) return false
    return item.children.length > 0 || !!this._levelLoader
  }

  private select(item: CommandItem, index = this.activeIndex): void {
    if (!item || item.disabled || item.separator) return
    if (this.activeView) return
    // 多选模式：Enter/点击只切换勾选，批量执行走 footer 确认
    if (this.hasAttr('multiple')) {
      this.toggleMulti(item)
      return
    }
    // children 多级：导航不派发 oas-select，派发 oas-navigate { path, level }
    if (this.canEnterLevel(item)) {
      this.enterLevel(item, index)
      return
    }
    // 嵌套页面 / 视图：导航不派发 oas-select
    if (item.page) {
      this.pushPage(item)
      return
    }
    if (item.view) {
      this.pushView(item)
      return
    }
    this.execute(item)
  }

  private execute(item: CommandItem): void {
    this.emit('select', { value: item.value })
    this.recordRecent(item)
    if (this.getAttr('close-on-select', '') !== 'false') this.close()
  }

  // ==================== 嵌套页面 / 面包屑 ====================

  private pushPage(item: CommandItem): void {
    if (!item.page || item.page.length === 0) return
    this.pages.push({
      title: item.label,
      view: null,
      items: this.activeItems,
      path: [...this.activePath],
      icon: item.icon,
    })
    this.activeItems = item.page.filter(
      (i): i is CommandItem => !!i && typeof i.label === 'string' && typeof i.value === 'string',
    )
    this.activeView = null
    this.searchQuery = ''
    if (this.searchEl) this.searchEl.value = ''
    this.activeIndex = 0
    this.syncBreadcrumb()
    this.renderList()
    this.emit('page-change', { title: item.label, depth: this.pages.length, direction: 'push' })
  }

  /**
   * children 多级进入：选中带可达子级的项（声明式 children 或 children:[] + loader）。
   * 导航动作即派发 oas-navigate（宿主感知层级路径变化）；loader 结果异步后到时只更新数据不重派事件。
   */
  private enterLevel(item: CommandItem, index: number): void {
    this.pages.push({
      title: item.label,
      view: null,
      items: this.activeItems,
      path: [...this.activePath],
      kind: 'children',
      icon: item.icon,
    })
    this.activePath = [...this.activePath, item.value]
    this.searchQuery = ''
    if (this.searchEl) this.searchEl.value = ''
    this.activeIndex = 0
    this.emit('navigate', { path: [...this.activePath], level: this.activePath.length })
    const hasStatic = Array.isArray(item.children) && item.children.length > 0
    if (hasStatic) {
      this.activeItems = item.children as CommandItem[]
      this.levelPending = null
      this.levelError = null
      this.syncBreadcrumb()
      this.renderList()
      return
    }
    // 动态子级：loader 拉取（缓存命中直接渲染，否则 loading 态 → 数据/错误行）
    this.activeItems = []
    this.startLevelLoad(item, index)
  }

  /** 动态子级拉取：缓存命中直接应用；否则 pending 渲染加载行，Promise 就绪后应用或转错误态 */
  private startLevelLoad(item: CommandItem, index: number): void {
    const loader = this._levelLoader
    const path = [...this.activePath]
    const key = path.join('\u0000')
    const cached = this.levelCache.get(key)
    if (cached) {
      this.activeItems = cached
      this.levelPending = null
      this.levelError = null
      this.syncBreadcrumb()
      this.renderList()
      return
    }
    const seq = ++this.levelSeq
    this.levelPending = { path, item, index }
    this.levelError = null
    this.syncBreadcrumb()
    this.renderList()
    if (!loader) return // 防御：select 已保证可达才进入；无 loader 时静置加载行（外部可换 loader 补数据）
    Promise.resolve()
      .then(() => loader({ path: [...path], index }))
      .then((result) => {
        if (seq !== this.levelSeq || this.levelPending?.path.join('\u0000') !== key) return
        // 返回非数组视为非法 → 错误行（不写缓存，重试重新调用）
        if (!Array.isArray(result)) {
          this.showLevelError(path, item, index)
          return
        }
        // loader 结果同构清洗：非法项丢弃；children 深度按当前层号折算（累计不超过 8 层）
        const cleaned = this.cleanItems(result, path.length)
        this.levelCache.set(key, cleaned)
        this.levelPending = null
        this.activeItems = cleaned
        this.activeIndex = 0
        this.syncBreadcrumb()
        this.renderList()
      })
      .catch(() => {
        if (seq !== this.levelSeq || this.levelPending?.path.join('\u0000') !== key) return
        this.showLevelError(path, item, index)
      })
  }

  /** loader 错误态：pending → error（错误行 + 重试按钮） */
  private showLevelError(path: string[], item: CommandItem, index: number): void {
    this.levelPending = null
    this.levelError = { path, item, index }
    this.syncBreadcrumb()
    this.renderList()
  }

  /** 重试当前级 loader：错误不缓存，重试必然重新调用 */
  private retryLevel(): void {
    const err = this.levelError
    if (!err) return
    this.activeItems = []
    this.startLevelLoad(err.item, err.index)
  }

  private pushView(item: CommandItem): void {
    const view = item.view
    if (!view) return
    this.pages.push({
      title: item.label,
      view,
      items: this.activeItems,
      path: [...this.activePath],
      icon: item.icon,
    })
    this.activeView = view
    this.searchQuery = ''
    if (this.searchEl) this.searchEl.value = ''
    this.activeIndex = 0
    this.syncBreadcrumb()
    this.renderList()
    this.emit('page-change', { title: item.label, depth: this.pages.length, direction: 'push' })
    this.emit('view-change', { view, title: item.label })
  }

  private popPage(): void {
    const popped = this.popPageCore()
    if (!popped) return
    // 事件分流：children 多级页 → oas-navigate（层级路径语义）；page/view 通道 → 既有 oas-page-change
    if (popped.kind === 'children') {
      this.emit('navigate', { path: [...this.activePath], level: this.activePath.length })
    } else {
      this.emit('page-change', { title: popped.title, depth: this.pages.length, direction: 'pop' })
    }
  }

  /**
   * 弹出一级（无导航事件）：恢复栈顶快照 + 搜索词/高亮/loader 态复位。
   * popPage 与面包屑跳转共用；返回被弹页（空栈返回 null）。
   */
  private popPageCore(): PageEntry | null {
    const page = this.pages.pop()
    if (!page) return null
    this.levelPending = null
    this.levelError = null
    this.activePath = [...page.path]
    if (page.view) {
      this.activeView = null
      if (this.viewSlotEl) {
        this.viewSlotEl.remove()
        this.viewSlotEl = null
      }
      this.emit('view-change', { view: '', title: '' })
    } else {
      this.activeItems = page.items
    }
    this.searchQuery = ''
    if (this.searchEl) this.searchEl.value = ''
    this.activeIndex = 0
    // 回到根页：从 items 属性重读（根 items 可能已被宿主更新）
    if (this.pages.length === 0) this.parseItems()
    this.syncBreadcrumb()
    this.renderList()
    return page
  }

  /** 面包屑跳转：点击第 i 级 crumb → 逐级弹出恢复到该级；导航事件统一派发一次 */
  private jumpToCrumb(crumbIndex: number): void {
    const targetLen = crumbIndex + 1
    if (this.pages.length <= targetLen) return
    let lastPopped: PageEntry | null = null
    let sawChildren = false
    while (this.pages.length > targetLen) {
      const p = this.popPageCore()
      if (!p) break
      lastPopped = p
      if (p.kind === 'children') sawChildren = true
    }
    if (!lastPopped) return
    if (sawChildren) {
      this.emit('navigate', { path: [...this.activePath], level: this.activePath.length })
    } else {
      this.emit('page-change', { title: lastPopped.title, depth: this.pages.length, direction: 'pop' })
    }
  }

  private syncBreadcrumb(): void {
    const bc = this.breadcrumbEl
    const back = this.backBtn
    const crumbs = this.crumbsEl
    if (!bc || !back || !crumbs) return
    const n = this.pages.length
    bc.hidden = n === 0
    if (n === 0) {
      // 根层：恢复面板基础 label
      this.panelEl?.setAttribute('aria-label', this.t('command.label'))
      return
    }
    // nav 地标语义（面包屑导航区）
    bc.setAttribute('role', 'navigation')
    bc.setAttribute('aria-label', this.t('command.label'))
    // 面板 aria-label 带层级路径（读屏可感知当前所在层级）
    const titles = this.pages.map((p) => p.title)
    this.panelEl?.setAttribute('aria-label', `${this.t('command.label')} — ${titles.join(' / ')}`)
    back.textContent = '‹'
    back.setAttribute('aria-label', this.t('command.back'))
    crumbs.replaceChildren()
    for (let i = 0; i < n; i++) {
      const p = this.pages[i]!
      const current = i === n - 1
      let el: HTMLElement
      if (current) {
        el = document.createElement('span')
        el.setAttribute('aria-current', 'location')
      } else {
        const btn = document.createElement('button')
        btn.type = 'button'
        // 面包屑各级标题可点击跳转（逐级弹出恢复到该级）
        btn.addEventListener('click', () => this.jumpToCrumb(i))
        el = btn
      }
      el.className = `crumb ${current ? 'crumb-current' : 'crumb-link'}`
      el.setAttribute('part', current ? 'crumb-current' : 'crumb')
      // 各级图标：入口项 icon；首层无 icon 回落内置根图标（标示层级起点）
      const icon = p.icon ?? (i === 0 ? ROOT_BREADCRUMB_ICON : null)
      if (icon) {
        const ic = document.createElement('span')
        ic.className = 'crumb-icon'
        ic.setAttribute('aria-hidden', 'true')
        ic.innerHTML = this.iconMarkup(icon)
        el.appendChild(ic)
      }
      el.appendChild(document.createTextNode(p.title))
      crumbs.appendChild(el)
    }
  }

  // ==================== 最近使用 / 历史 ====================

  private recentStorageKeyValue(): string {
    const k = this.getAttr('recent-storage-key', '')
    return k ? `oas-command:recent:${k}` : ''
  }

  private ensureRecentsLoaded(): void {
    if (this.recentsLoaded || !this.hasAttr('recent')) return
    this.recentsLoaded = true
    const key = this.recentStorageKeyValue()
    if (!key) return
    try {
      if (typeof localStorage === 'undefined') return
      const raw = localStorage.getItem(key)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          this.recents = parsed
            .filter((r): r is RecentEntry => !!r && typeof r === 'object' && typeof r.value === 'string')
            .slice(0, MAX_RECENTS)
        }
      }
    } catch {
      /* 解析失败忽略，保持空最近列表 */
    }
  }

  private recordRecent(item: CommandItem): void {
    if (!this.hasAttr('recent')) return
    const entry: RecentEntry = { value: item.value, label: item.label }
    if (item.icon) entry.icon = item.icon
    if (item.shortcut) entry.shortcut = item.shortcut
    if (item.description) entry.description = item.description
    this.recents = [entry, ...this.recents.filter((r) => r.value !== entry.value)].slice(0, MAX_RECENTS)
    const key = this.recentStorageKeyValue()
    if (!key) return
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, JSON.stringify(this.recents))
      }
    } catch {
      /* 持久化失败（隐私模式等）静默忽略 */
    }
  }

  // ==================== 多选命令 ====================

  private toggleMulti(item: CommandItem): void {
    if (item.disabled || item.separator) return
    const i = this.multiValues.indexOf(item.value)
    if (i >= 0) this.multiValues.splice(i, 1)
    else this.multiValues.push(item.value)
    this.emit('change', { values: [...this.multiValues] })
    this.renderList()
    this.syncFooter()
  }

  private confirmMulti(): void {
    if (this.multiValues.length === 0) return
    this.emit('select', { values: [...this.multiValues] })
    if (this.hasAttr('recent')) {
      for (const v of this.multiValues) {
        const item = this.activeItems.find((i) => i.value === v)
        if (item) this.recordRecent(item)
      }
    }
    if (this.getAttr('close-on-select', '') !== 'false') this.close()
  }

  // ==================== 列表渲染 ====================

  private limitValue(): number {
    const n = Number.parseInt(this.getAttr('limit', '50'), 10)
    return Number.isNaN(n) || n < 1 ? 50 : n
  }

  /** coarse pointer 判定（SSR/测试环境无 matchMedia 时回落 false） */
  private coarsePointer(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    )
  }

  private virtualItemHeight(): number {
    const n = Number.parseInt(this.getAttr('item-height', '36'), 10)
    const base = Number.isNaN(n) || n < 1 ? 36 : n
    // coarse 下行高抬到触摸目标下限（44 = --oas-touch-target-min 默认值），
    // 保证虚拟列表定高步长与实际行高一致（与 CSS 的 min-height 抬升对齐，不错位）
    return this.coarsePointer() ? Math.max(base, 44) : base
  }

  /** 过滤 + 打分排序（should-filter=false 时不做本地过滤；filter 函数优先于内置） */
  private computeVisible(): CommandItem[] {
    const raw = this.searchQuery.trim()
    const q = raw.toLowerCase()
    if (this.getAttr('should-filter', 'true') === 'false') return this.activeItems
    if (this._filter) return this._filter(raw, this.activeItems)
    if (!q) return this.activeItems
    const scored = this.activeItems
      .map((item): ScoredItem | null => {
        const label = item.label.toLowerCase()
        const idx = label.indexOf(q)
        let score = 0
        if (idx === 0) score = 4
        else if (idx > 0) score = 3
        else if ((item.keywords ?? []).some((k) => k.toLowerCase().includes(q))) score = 2
        if (score === 0) return null
        return { item, score }
      })
      .filter((s): s is ScoredItem => s !== null)
    // 稳定排序：同分保持数组原序（ES2019 起 sort 稳定）
    scored.sort((a, b) => b.score - a.score)
    return scored.map((s) => s.item)
  }

  // ==================== append-to（家族一致：portal host 独立 shadow + STYLE 注入 + 插槽桥接） ====================

  /**
   * portal 挂载：打开且设置 append-to 时把整个 overlay 移入目标容器的共享 portal 会话宿主
   * （div + 独立 open shadow + STYLE 注入，样式作用域保真）。迁到共享设施后获得：STYLE
   * 引用变量的按宿主 computed 转发、主题变化自动重转发、继承排版上下文转发与显式层级
   * 账本入账；light DOM 的插槽节点（empty/footer/view-*）由会话桥接——面板内 slot 元素
   * 移入 portal shadow 后，分配源变成宿主 light DOM，不桥接则跨 host 断供。
   * 幂等：host 已挂在同一目标容器时重跑变量转发与增量桥接（宿主动态插入插槽节点后的同步）。
   */
  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位（显式 append-to 优先） */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  private syncPortal(): void {
    const sel = this.getAttr('append-to', '').trim()
    const hasExplicitTarget = sel !== ''
    // 显式 append-to 优先；未设 append-to 时仅「打开 + portalOn + 直连 document」挂自动目标宿主
    // （省略 target，走 resolveDefaultPortalTarget + 全屏自动迁移账本），否则回退原位
    const explicitTarget = hasExplicitTarget ? (sel === 'body' ? document.body : this.queryPortalTarget(sel)) : null
    if (
      !this.overlayEl ||
      !this.hasAttr('open') ||
      (hasExplicitTarget ? !explicitTarget : !this.portalOn() || this.getRootNode() !== document)
    ) {
      this.destroyPortal()
      return
    }
    if (this.portalSyncing) return // 挂载中重入：等挂载完成
    const reusable =
      this.portalSession &&
      (explicitTarget
        ? this.portalExplicitTarget === explicitTarget && this.portalSession.host.parentNode === explicitTarget
        : this.portalExplicitTarget === null)
    if (reusable) {
      // 已挂会话：重跑变量转发（宿主局部变量 / 继承上下文随 update 刷新）+ 增量桥接
      this.portalSession!.forwardVars()
      this.portalSession!.bridgeSlots()
      return
    }
    this.destroyPortal()
    this.portalSyncing = true
    try {
      const session = mountOverlayPortal({
        component: 'command',
        style: STYLE,
        panel: this.overlayEl,
        owner: this,
        ...(explicitTarget ? { target: explicitTarget } : {}),
        zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))',
        slotSelector: '[slot="empty"], [slot="footer"], [slot^="view-"]',
        inheritContext: true,
      })
      if (!session) return
      this.portalSession = session
      this.portalExplicitTarget = explicitTarget
      // overlay CSS 本就 pointer-events:auto（遮罩与面板可交互），与通用约定的 inline auto 一致
      this.releaseOverlayLayer = registerOverlayLayer(session.host, this)
      // 开态中途挂载/迁移 portal 时跨 shadow 搬移会重置焦点链（Chromium 实测焦点落回 body），
      // 搬移完成补聚焦；首开边沿（wasOpen=false）与断连重连（reconnectFocusPending 交由
      // update 末尾 restorePanelFocus 判定外部焦点）不在此抢焦
      if (this.hasAttr('open') && this.wasOpen && !this.reconnectFocusPending) this.searchEl?.focus()
    } finally {
      this.portalSyncing = false
    }
  }

  /** 解析 append-to 目标容器（非法选择器回落 null，静默留在原 shadow） */
  private queryPortalTarget(sel: string): HTMLElement | null {
    try {
      return document.querySelector(sel)
    } catch {
      return null
    }
  }

  /**
   * portal 拆除：overlay 移回原 shadow，插槽节点移回宿主，宿主移除无孤儿（层级账本同步注销）。
   * 开态热拆 append-to 时，跨 shadow 搬移会把面板内焦点重置到 body——拆前快照深焦点是否在
   * portal 宿主内，搬回后先重算 inert 摘除组件壳残留 inert，再于确已丢焦且组件连接开态时
   * 补焦搜索框（真实浏览器对 inert 子树 focus 为 no-op；外部已有焦点不抢）。
   */
  private destroyPortal(): void {
    const session = this.portalSession
    const deep = session ? deepActiveElement() : null
    const hadPanelFocus = !!session && !!deep && containsDeep(session.host, deep)
    this.releaseOverlayLayer?.()
    this.releaseOverlayLayer = null
    session?.destroy()
    this.portalSession = null
    this.portalExplicitTarget = null
    if (session) {
      this.syncCommandInert()
      if (hadPanelFocus) this.restorePanelFocus()
    }
  }

  private renderList(): void {
    const listEl = this.listEl
    const emptyEl = this.emptyEl
    const vlist = this.vlist
    if (!listEl || !emptyEl) return
    // append-to：幂等同步 portal 挂载（打开时 overlay 移入目标容器；关闭/未配置时拆回）
    this.syncPortal()
    // aria-controls：默认指向常规 listbox（虚拟滚动路径再覆写为虚拟列表容器）
    this.searchEl?.setAttribute('aria-controls', this.listboxId)
    this.visibleItems = []

    // 视图模式：隐藏列表/空态，展示动态插槽（无可见项，下次渲染列表时重新归零）
    if (this.activeView) {
      this.visibleSig = ''
      this.syncView()
      return
    }
    this.viewEl?.setAttribute('hidden', '')

    const q0 = this.searchQuery.trim()

    // children loader 拉取态（当前级）：复用 loading 占位形态 + aria-busy
    if (this.levelPending) {
      this.visibleSig = ''
      listEl.hidden = false
      if (vlist) vlist.hidden = true
      emptyEl.hidden = true
      listEl.setAttribute('aria-busy', 'true')
      listEl.innerHTML = ''
      listEl.appendChild(this.buildLoadingRow())
      this.searchEl?.removeAttribute('aria-activedescendant')
      return
    }
    // children loader 错误态（当前级）：错误文案 + 重试按钮
    if (this.levelError) {
      this.visibleSig = ''
      listEl.hidden = false
      if (vlist) vlist.hidden = true
      emptyEl.hidden = true
      listEl.removeAttribute('aria-busy')
      listEl.innerHTML = ''
      const row = document.createElement('div')
      row.className = 'error-row'
      row.setAttribute('part', 'error-row')
      row.setAttribute('role', 'alert')
      const text = document.createElement('span')
      text.textContent = this.t('command.loadError')
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.className = 'retry'
      retry.setAttribute('part', 'retry')
      retry.textContent = this.t('command.retry')
      retry.addEventListener('click', () => this.retryLevel())
      row.append(text, retry)
      listEl.appendChild(row)
      this.searchEl?.removeAttribute('aria-activedescendant')
      return
    }
    listEl.removeAttribute('aria-busy')

    // loading 态：占位行 + aria-busy
    if (this.hasAttr('loading')) {
      this.visibleSig = ''
      listEl.hidden = false
      if (vlist) vlist.hidden = true
      emptyEl.hidden = true
      listEl.setAttribute('aria-busy', 'true')
      listEl.innerHTML = ''
      listEl.appendChild(this.buildLoadingRow())
      this.searchEl?.removeAttribute('aria-activedescendant')
      return
    }
    listEl.removeAttribute('aria-busy')

    let visible = this.computeVisible()
    // 最近使用：空搜索词时置顶（reorder 去重），虚拟/子页不启用
    const recentsShown = this.hasAttr('recent') && q0 === '' && !this.hasAttr('virtual') && this.pages.length === 0
    let recentRows: CommandItem[] = []
    if (recentsShown) {
      recentRows = this.recents.slice(0, MAX_RECENTS)
      const recentValues = new Set(recentRows.map((r) => r.value))
      visible = visible.filter((i) => !recentValues.has(i.value))
    }
    // 虚拟滚动：有分组/最近项时回退全量渲染（定高模型不适配组标题）
    const hasGroups = this.activeItems.some((i) => i.group !== undefined)
    const showVirtual = !!vlist && this.hasAttr('virtual') && !hasGroups && !recentsShown && q0 === ''
    if (!showVirtual && visible.length > this.limitValue()) {
      visible = visible.slice(0, this.limitValue())
    }
    // forceMount 项：忽略过滤强制渲染（追加在尾部）
    const forced = this.activeItems.filter((i) => i.forceMount && !visible.includes(i) && !recentRows.includes(i))
    visible = [...visible, ...forced]

    if (showVirtual) {
      this.visibleItems = visible
      this.syncVisibleSignature(visible)
      emptyEl.hidden = true
      listEl.hidden = true
      vlist.hidden = false
      vlist.setAttribute('items-role', 'listbox')
      vlist.setAttribute('item-role', 'option')
      vlist.setAttribute('height', '320')
      vlist.setAttribute('item-height', String(this.virtualItemHeight()))
      vlist.items = visible
      // aria-controls：虚拟模式下 listbox 角色在虚拟列表容器上
      this.searchEl?.setAttribute('aria-controls', this.vlistId)
      return
    }

    listEl.hidden = false
    if (vlist) vlist.hidden = true
    listEl.innerHTML = ''

    // 可见序列签名：过滤结果变化 / 列表重建 → activeIndex 归零（Enter 总命中当前列表正确项）；
    // 序列未变的无关重渲染保留用户的方向键高亮
    this.syncVisibleSignature([...recentRows, ...visible.filter((i) => !i.separator)])

    if (visible.length === 0 && recentRows.length === 0) {
      this.showEmpty(q0)
      return
    }
    emptyEl.hidden = true
    this.searchEl?.removeAttribute('aria-activedescendant')

    // 最近使用组置顶
    if (recentRows.length > 0) {
      const g = document.createElement('div')
      g.className = 'group'
      g.setAttribute('role', 'presentation')
      g.textContent = this.t('command.recent')
      listEl.appendChild(g)
      for (const r of recentRows) {
        const row = document.createElement('div')
        this.fillOptionRow(row, r, this.visibleItems.length)
        listEl.appendChild(row)
        this.visibleItems.push(r)
      }
    }

    // 常规分组 + 行
    let prevGroup: string | undefined
    for (const item of visible) {
      if (item.separator) {
        const sep = document.createElement('div')
        sep.className = 'separator'
        sep.setAttribute('part', 'separator')
        sep.setAttribute('role', 'separator')
        listEl.appendChild(sep)
        continue
      }
      // 分组标题：group 变化时插入（空分组不渲染）
      if (item.group !== prevGroup && item.group) {
        const g = document.createElement('div')
        g.className = 'group'
        g.setAttribute('role', 'presentation')
        g.textContent = item.group
        listEl.appendChild(g)
        prevGroup = item.group
      }
      const row = document.createElement('div')
      this.fillOptionRow(row, item, this.visibleItems.length)
      listEl.appendChild(row)
      this.visibleItems.push(item)
    }

    if (this.activeIndex >= this.visibleItems.length) this.activeIndex = 0
    this.syncActive()
  }

  /** 加载占位行（外部 loading 属性与 children loader pending 共用形态） */
  private buildLoadingRow(): HTMLElement {
    const row = document.createElement('div')
    row.className = 'loading-row'
    row.setAttribute('part', 'loading')
    const spinner = document.createElement('span')
    spinner.className = 'spinner'
    spinner.setAttribute('aria-hidden', 'true')
    const text = document.createElement('span')
    text.textContent = this.t('command.loading')
    row.append(spinner, text)
    return row
  }

  private showEmpty(q: string): void {
    const emptyEl = this.emptyEl
    const emptyTextEl = this.emptyTextEl
    const listEl = this.listEl
    const vlist = this.vlist
    if (!emptyEl || !emptyTextEl) return
    if (listEl) listEl.hidden = true
    if (vlist) vlist.hidden = true
    emptyEl.hidden = false
    // 空态插槽：slot="empty" 有内容时隐藏默认文案与返回行（宿主接管整个空态渲染）
    const hasSlot = (this.emptySlotEl?.assignedNodes().length ?? 0) > 0
    emptyTextEl.hidden = hasSlot
    // 子级空结果：显示「返回上级」行（根层无该行）
    if (this.emptyBackEl) {
      this.emptyBackEl.hidden = hasSlot || this.pages.length === 0
      this.emptyBackEl.textContent = this.t('command.back')
    }
    emptyTextEl.textContent = q
      ? this.t('command.noResults', { query: this.searchQuery.trim() })
      : this.t('command.empty')
    this.searchEl?.removeAttribute('aria-activedescendant')
  }

  private syncView(): void {
    const viewEl = this.viewEl
    const listEl = this.listEl
    const emptyEl = this.emptyEl
    const vlist = this.vlist
    const view = this.activeView
    if (!viewEl || !listEl || !emptyEl) return
    listEl.hidden = true
    if (vlist) vlist.hidden = true
    emptyEl.hidden = true
    viewEl.hidden = false
    // 动态插槽：<slot name="view-{view}">（light DOM 里 slot="view-{view}" 的内容在此展示）
    if (!this.viewSlotEl || this.viewSlotEl.getAttribute('name') !== `view-${view}`) {
      if (this.viewSlotEl) this.viewSlotEl.remove()
      const slot = document.createElement('slot')
      slot.setAttribute('name', `view-${view}`)
      slot.setAttribute('part', 'view-slot')
      this.viewSlotEl = slot
      viewEl.replaceChildren(slot)
    }
    this.searchEl?.removeAttribute('aria-activedescendant')
  }

  /** 构建一个选项行（非虚拟与虚拟 oas-item 两路共用） */
  private fillOptionRow(row: HTMLElement, item: CommandItem, shownIndex: number): void {
    row.classList.add('option')
    row.setAttribute('part', 'option')
    row.setAttribute('role', 'option')
    row.setAttribute('aria-disabled', String(item.disabled ?? false))
    row.setAttribute(
      'aria-selected',
      String(this.hasAttr('multiple') ? this.multiValues.includes(item.value) : shownIndex === this.activeIndex),
    )
    row.setAttribute('data-value', item.value)
    row.setAttribute('data-index', String(shownIndex))
    row.setAttribute('tabindex', '-1')
    row.id = `oas-command-opt-${this.optionSeq++}`
    if (shownIndex === this.activeIndex) row.classList.add('active')
    row.replaceChildren()

    // 左图标
    if (item.icon) {
      const ic = document.createElement('span')
      ic.className = 'option-icon'
      ic.setAttribute('part', 'option-icon')
      ic.innerHTML = this.iconMarkup(item.icon)
      row.appendChild(ic)
    }
    // 主文案（label + 匹配高亮）+ 副标题
    const main = document.createElement('span')
    main.className = 'option-main'
    const label = document.createElement('span')
    label.className = 'option-label'
    label.setAttribute('part', 'option-label')
    this.fillLabel(label, item.label)
    main.appendChild(label)
    if (item.description) {
      const desc = document.createElement('span')
      desc.className = 'option-desc'
      desc.setAttribute('part', 'option-desc')
      desc.textContent = item.description
      main.appendChild(desc)
    }
    row.appendChild(main)
    // 右对齐快捷键标注
    if (item.shortcut) {
      const sc = document.createElement('span')
      sc.className = 'option-shortcut'
      sc.setAttribute('part', 'option-shortcut')
      this.fillShortcut(sc, item.shortcut)
      row.appendChild(sc)
    }
    // 多选勾选
    if (this.hasAttr('multiple')) {
      const ck = document.createElement('span')
      ck.className = 'check'
      ck.setAttribute('part', 'check')
      ck.textContent = '✓'
      ck.hidden = !this.multiValues.includes(item.value)
      row.appendChild(ck)
    }
    row.addEventListener('click', () => this.select(item, shownIndex))
    row.addEventListener('mousemove', () => {
      if (item.disabled || shownIndex === this.activeIndex) return
      this.activeIndex = shownIndex
      this.emitActive()
      this.syncActive()
    })
  }

  /** label 渲染：搜索词命中段包 <mark class="hl">（搜索反馈） */
  private fillLabel(labelEl: HTMLElement, label: string): void {
    const q = this.searchQuery.trim().toLowerCase()
    labelEl.replaceChildren()
    if (q) {
      const idx = label.toLowerCase().indexOf(q)
      if (idx >= 0) {
        if (idx > 0) labelEl.appendChild(document.createTextNode(label.slice(0, idx)))
        const mark = document.createElement('mark')
        mark.className = 'hl'
        mark.textContent = label.slice(idx, idx + q.length)
        labelEl.appendChild(mark)
        if (idx + q.length < label.length) {
          labelEl.appendChild(document.createTextNode(label.slice(idx + q.length)))
        }
        return
      }
    }
    labelEl.textContent = label
  }

  /** 快捷键标注渲染：符号映射 + 大写键名 */
  private fillShortcut(el: HTMLElement, shortcut: string): void {
    const kbd = document.createElement('kbd')
    const parts = shortcut
      .split('+')
      .map((p) => p.trim())
      .filter(Boolean)
    parts.forEach((p, i) => {
      if (i > 0) {
        const sep = document.createElement('span')
        sep.className = 'sep'
        sep.setAttribute('aria-hidden', 'true')
        sep.textContent = ' '
        kbd.appendChild(sep)
      }
      const cap = document.createElement('span')
      const symbol = SHORTCUT_SYMBOLS[p.toLowerCase()]
      if (symbol) cap.textContent = symbol
      else if (p.toLowerCase() === 'mod') cap.textContent = isMacPlatform() ? '⌘' : 'Ctrl'
      else cap.textContent = p.toUpperCase()
      kbd.appendChild(cap)
    })
    el.appendChild(kbd)
  }

  /** 项图标：path d 字符串 → <svg>；以 "<" 开头视为完整标记直接注入 */
  private iconMarkup(icon: string): string {
    const t = icon.trim()
    if (t.startsWith('<')) return t
    return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${t}"/></svg>`
  }

  // ==================== 高亮/aria 同步 ====================

  /** 已渲染的选项行：非虚拟在 listbox、虚拟在 vlist shadow（open shadow 可跨根查询） */
  private renderedOptionRows(): HTMLElement[] {
    const out: HTMLElement[] = []
    const listEl = this.listEl
    if (listEl) out.push(...listEl.querySelectorAll<HTMLElement>('[part="option"]'))
    const vlist = this.vlist
    if (vlist && !vlist.hidden && vlist.shadowRoot) {
      out.push(...vlist.shadowRoot.querySelectorAll<HTMLElement>('[part="option"]'))
    }
    return out
  }

  /** 高亮同步（不重建 DOM）：class / aria-selected / aria-activedescendant */
  private syncActive(): void {
    for (const row of this.renderedOptionRows()) {
      const idx = Number(row.getAttribute('data-index'))
      row.classList.toggle('active', idx === this.activeIndex)
      row.setAttribute('aria-selected', String(idx === this.activeIndex))
    }
    const activeRow = this.renderedOptionRows().find((r) => Number(r.getAttribute('data-index')) === this.activeIndex)
    if (activeRow && this.searchEl) {
      this.searchEl.setAttribute('aria-activedescendant', activeRow.id)
    } else {
      this.searchEl?.removeAttribute('aria-activedescendant')
    }
  }

  /** 受控 selected：按 value 定位高亮项（当前可见列表内） */
  private syncActiveFromValue(value: string): void {
    if (!value) return
    const idx = this.visibleItems.findIndex((i) => i.value === value)
    if (idx >= 0) this.activeIndex = idx
  }

  /**
   * 可见序列签名比对：序列（value 顺序）变化即视为列表重建/过滤结果变化 → activeIndex 归零。
   * 只在渲染前调用（随后行渲染用 activeIndex 决定 active/aria-selected）。
   */
  private syncVisibleSignature(rows: CommandItem[]): void {
    const sig = rows.map((i) => i.value).join('\u0000')
    if (sig === this.visibleSig) return
    this.visibleSig = sig
    this.activeIndex = 0
  }

  /** 虚拟滚动：让 activeIndex 所在项进入视口（happy-dom 下手动派发 scroll 重算窗口） */
  private scrollActiveIntoView(): void {
    const vlist = this.vlist
    if (vlist && !vlist.hidden) {
      const vp = vlist.shadowRoot?.querySelector<HTMLElement>('.viewport')
      if (!vp) return
      const ih = this.virtualItemHeight()
      const top = this.activeIndex * ih
      const vh = vp.clientHeight || 240
      const cur = vp.scrollTop
      if (top < cur) vp.scrollTop = Math.max(0, top)
      else if (top + ih > cur + vh) vp.scrollTop = Math.max(0, top + ih - vh)
      vp.dispatchEvent(new Event('scroll'))
      return
    }
    // 非虚拟列表共用同一键盘模型：activeIndex 同样要滚进容器可视区
    const list = this.listEl
    if (!list || list.hidden) return
    const row = list.querySelector<HTMLElement>(`[part="option"][data-index="${this.activeIndex}"]`)
    if (!row) return
    const rowH = row.offsetHeight || 0
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (row.offsetTop + rowH > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop + rowH - list.clientHeight
    }
  }

  // ==================== footer ====================

  private syncFooter(): void {
    const footer = this.footerEl
    const hints = this.hintsEl
    const confirm = this.confirmEl
    if (!footer || !hints || !confirm) return
    const open = this.hasAttr('open')
    const inView = !!this.activeView
    footer.hidden = !open || inView
    if (footer.hidden) return
    // 默认快捷键提示条（footer 插槽有内容时隐藏）
    const hasSlot = (this.footerSlotEl?.assignedNodes().length ?? 0) > 0
    hints.hidden = hasSlot
    if (!hasSlot) this.fillHints()
    // 多选确认按钮：有勾选时显示
    const showConfirm = this.hasAttr('multiple') && this.multiValues.length > 0
    confirm.hidden = !showConfirm
    if (showConfirm) confirm.textContent = this.t('command.multiRun', { n: this.multiValues.length })
  }

  private fillHints(): void {
    const hints = this.hintsEl
    if (!hints) return
    hints.replaceChildren()
    const add = (keys: string, text: string): void => {
      const hint = document.createElement('span')
      hint.className = 'hint'
      const kbd = document.createElement('kbd')
      kbd.textContent = keys
      const label = document.createElement('span')
      label.textContent = text
      hint.append(kbd, label)
      hints.appendChild(hint)
    }
    add('↑↓', this.t('command.footer.navigate'))
    add('↵', this.t('command.footer.select'))
    add('esc', this.t('command.footer.close'))
  }

  /** 焦点陷阱：Tab / Shift+Tab 在搜索框与可见选项（+返回/确认按钮）间循环；视图模式不拦截 */
  private trapTab(e: KeyboardEvent): void {
    if (this.activeView) return
    const focusable = [
      this.searchEl,
      ...this.renderedOptionRows().filter((r) => r.getAttribute('aria-disabled') !== 'true'),
    ]
    if (this.pages.length > 0 && this.backBtn) focusable.push(this.backBtn)
    // 面包屑中间级可点按钮一并进循环
    if (this.crumbsEl) focusable.push(...this.crumbsEl.querySelectorAll<HTMLButtonElement>('button.crumb'))
    if (this.levelError && this.listEl) {
      focusable.push(...this.listEl.querySelectorAll<HTMLButtonElement>('button.retry'))
    }
    if (this.emptyEl && !this.emptyEl.hidden && this.emptyBackEl && !this.emptyBackEl.hidden) {
      focusable.push(this.emptyBackEl)
    }
    if (this.confirmEl && !this.confirmEl.hidden) focusable.push(this.confirmEl)
    const list = focusable.filter((el): el is HTMLElement => el !== null)
    if (list.length === 0) return
    e.preventDefault()
    // 用当前焦点所在的 shadow root 定位：append-to portal 期间面板在 portal 会话宿主的
    // shadow 内，取 portal shadow 的 activeElement；非 portal 走自身 shadow
    // （happy-dom 下 document.activeElement 只会回到宿主，真实浏览器里两者一致）。
    const activeRoot = this.portalSession?.host.shadowRoot ?? this.shadow
    const current = list.indexOf(activeRoot.activeElement as HTMLElement)
    const next = e.shiftKey ? (current - 1 + list.length) % list.length : (current + 1) % list.length
    list[next]?.focus()
  }
}

/** mod 快捷键标注的平台符号（仅展示用；匹配本身不区分平台） */
function isMacPlatform(): boolean {
  try {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
    return /Mac|iPhone|iPad|iPod/i.test(ua)
  } catch {
    return false
  }
}

/** 命令项形态判定（清洗丢弃非法项：label/value 必须为字符串） */
function isCommandItemLike(v: unknown): v is CommandItem {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as CommandItem).label === 'string' &&
    typeof (v as CommandItem).value === 'string'
  )
}

/** 沿 shadowRoot.activeElement 下钻取深活动元素（跨 shadow 边界） */
function deepActiveElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  let deep = document.activeElement as HTMLElement | null
  while (deep && deep.shadowRoot && deep.shadowRoot.activeElement) {
    deep = deep.shadowRoot.activeElement as HTMLElement
  }
  return deep
}

/** 影子感知包含判定：node 是否落在 root 子树内（沿 parentNode + ShadowRoot.host 上溯，Node.contains 不跨 shadow） */
function containsDeep(root: Node, node: Node): boolean {
  let cur: Node | null = node
  while (cur) {
    if (cur === root) return true
    if (cur instanceof ShadowRoot) {
      cur = cur.host
      continue
    }
    cur = cur.parentNode
  }
  return false
}
