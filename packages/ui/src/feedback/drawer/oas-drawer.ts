import { OASElement } from '@oas-ui/core/oas-element'
import { isWithinLogicalSubtree } from '@oas-ui/core/config-context'
import { lockBodyScroll, pushEscapeLayer } from '../../shared/overlay-stack.js'
import { acquireModalInert } from '../../shared/overlay-inert.js'
import { getActiveOverlayMaxZ, isTopLayerDialogSupported, mountOverlayPortal } from '../../shared/overlay-portal.js'
import type { OverlayPortalSession } from '../../shared/overlay-portal.js'
import { getFullscreenElement, resolveDefaultPortalTarget } from '../../shared/overlay-fullscreen.js'
import { registerOverlayLayer, resolveOverlayPortalTarget } from '../../shared/overlay-z.js'
import { isRtl } from '../../shared/direction.js'
import { getViewportRect, type ViewportRect } from '../../overlay/floating/index.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'

/**
 * 滑出方向（横向管宽、纵向管高）：
 * left / right / top / bottom 为显式物理方向（RTL 不翻转）；
 * start / end 为逻辑方向（start = 行首侧：LTR 左 / RTL 右；end = 行尾侧：LTR 右 / RTL 左）。
 */
export type DrawerPlacement = 'left' | 'right' | 'top' | 'bottom' | 'start' | 'end'

/** 关闭来源：before-close 拦截与 oas-close 事件 detail.source（'resize' 为预留成员——当前无关闭路径派发；oas-resize 是拖拽调宽事件，非关闭来源） */
export type DrawerCloseSource = 'ok' | 'cancel' | 'close' | 'mask' | 'esc' | 'swipe' | 'resize' | 'api' | 'external'

/**
 * 打开中的抽屉栈（模块级 registry，跨实例共享）：
 * - 入栈序即层级序：z-index 随栈深递增（嵌套抽屉后开者置顶）
 * - Esc / 焦点陷阱只由栈顶抽屉接管（逐层关闭）
 * - 焦点归还只在「自己是最后打开的浮层」时执行（不抢下层抽屉/模态焦点）
 */
const drawerStack: OASDrawer[] = []

function pushStack(el: OASDrawer): void {
  if (!drawerStack.includes(el)) drawerStack.push(el)
}

function popStack(el: OASDrawer): void {
  const idx = drawerStack.indexOf(el)
  if (idx >= 0) drawerStack.splice(idx, 1)
}

/** 栈顶抽屉（无则 null） */
function topDrawer(): OASDrawer | null {
  return drawerStack[drawerStack.length - 1] ?? null
}

/** 栈内是否有可见模态浮层（跨组件协作：Esc 不穿透到下层抽屉） */
function hasVisibleModal(): boolean {
  return document.querySelectorAll('oas-modal[visible]').length > 0
}

/** 同步全部打开抽屉的 z-index（层级变化时全栈重算） */
function syncStackZ(): void {
  for (const d of drawerStack) d.applyZ()
}

/** body 滚动锁走共享设施（与 modal/tour 共用同一计数，避免两套锁互相覆盖原值） */

const STYLE = `
:host {
  display: block;
}
:host([hidden]) {
  display: none;
}
.mask {
  position: fixed;
  inset: 0;
  background: var(--oas-color-overlay);
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s linear var(--oas-transition-base, 180ms);
}
.mask[data-open] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s;
}
/* no-mask 无遮罩模式：遮罩整体不渲染（display:none 兜底，防 UA 规则被后续 display 声明压过） */
.mask[hidden] {
  display: none;
}
.panel {
  position: fixed;
  display: flex;
  flex-direction: column;
  background: var(--oas-color-bg);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  visibility: hidden;
  /* transform/opacity 驱动动画（性能纪律）；height 参与 snap 吸附过渡 */
  transition:
    transform var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    height var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s linear var(--oas-transition-base, 180ms);
}
.panel[data-open] {
  visibility: visible;
  transition:
    transform var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    height var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s;
}
/* 四向物理定位：data-placement 写入已解析的物理侧（left/right/top/bottom 物理语义 RTL 不翻转；
   start/end 逻辑方向由 JS 按书写方向解析后写入）；初始位移在关闭方向的相反侧 */
.panel[data-placement='left'] {
  inset-block: 0;
  left: 0;
  width: 320px;
  max-width: 90vw;
  transform: translateX(-100%);
  box-shadow: 4px 0 16px color-mix(in srgb, var(--oas-color-overlay) 25%, transparent);
}
.panel[data-placement='right'] {
  inset-block: 0;
  right: 0;
  width: 320px;
  max-width: 90vw;
  transform: translateX(100%);
  box-shadow: -4px 0 16px color-mix(in srgb, var(--oas-color-overlay) 25%, transparent);
}
.panel[data-placement='top'] {
  inset-inline: 0;
  top: 0;
  height: 320px;
  max-height: 90vh;
  /* vh → dvh 双声明（移动工具栏伸缩跟随动态视口；旧引擎忽略本行回退 vh） */
  max-height: 90dvh;
  transform: translateY(-100%);
  box-shadow: 0 4px 16px color-mix(in srgb, var(--oas-color-overlay) 25%, transparent);
}
.panel[data-placement='bottom'] {
  inset-inline: 0;
  bottom: 0;
  height: 320px;
  max-height: 90vh;
  /* vh → dvh 双声明（移动工具栏伸缩跟随动态视口；旧引擎忽略本行回退 vh） */
  max-height: 90dvh;
  transform: translateY(100%);
  box-shadow: 0 -4px 16px color-mix(in srgb, var(--oas-color-overlay) 25%, transparent);
}
/* 打开位必须在四向关闭位规则之后（同特异性后置覆盖）：data-open 时 transform 归零滑入视口 */
.panel[data-open] {
  transform: none;
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2, 8px);
  padding: var(--oas-space-4, 16px);
  border-bottom: 1px solid var(--oas-color-border);
}
.header[hidden] {
  display: none;
}
.title {
  font-weight: 600;
  font-size: var(--oas-font-size-lg, 16px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-2, 8px);
}
.header-actions[hidden] {
  display: none;
}
.close-btn {
  cursor: pointer;
  border: none;
  background: none;
  font-size: var(--oas-font-size-md, 14px);
  line-height: 1;
  padding: var(--oas-space-1, 4px);
  border-radius: var(--oas-radius-sm, 4px);
  color: var(--oas-color-text-secondary);
  font-family: inherit;
}
.close-btn:hover {
  color: var(--oas-color-text-primary);
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--oas-space-4, 16px);
  font-size: var(--oas-font-size-md, 14px);
  line-height: 1.6;
}
.footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--oas-space-2, 8px);
  padding: var(--oas-space-4, 16px);
  border-top: 1px solid var(--oas-color-border);
}
/* footer 插槽包裹容器（如 <span slot="footer">）：<slot> 为 display:contents，
   包裹容器成为单个 flex 项，补 inline-flex + 同 .footer 的 gap 分隔内部按钮；
   文档侧作者样式优先级高于 ::slotted，消费方自定义布局不受影响 */
.footer ::slotted([slot='footer']) {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-2, 8px);
}
.footer-actions {
  display: inline-flex;
  gap: var(--oas-space-2, 8px);
}
.footer-actions[hidden] {
  display: none;
}
.btn {
  min-width: 64px;
  height: var(--oas-control-height-md, 32px);
  padding: 0 var(--oas-space-3, 12px);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md, 6px);
  background: var(--oas-color-bg);
  font-size: var(--oas-font-size-md, 14px);
  cursor: pointer;
  font-family: inherit;
}
.btn[part='ok'] {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
}
.btn[disabled] {
  opacity: 0.6;
  cursor: default;
}
/* 确定按钮 loading：内置 spinner（keyframes 作用域隔离于本 shadow） */
.spinner {
  display: inline-block;
  width: 1em;
  height: 1em;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: oas-drawer-spin 0.8s linear infinite;
  vertical-align: -0.125em;
  margin-inline-end: var(--oas-space-1, 4px);
}
.spinner[hidden] {
  display: none;
}
/* 内容加载态：骨架占位 + 内容隐藏 */
.skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-3, 12px);
  padding: var(--oas-space-2, 8px);
}
.skeleton[hidden] {
  display: none;
}
.skeleton-row {
  height: var(--oas-control-height-md, 32px);
  border-radius: var(--oas-radius-sm, 4px);
  background: color-mix(in srgb, var(--oas-color-text-primary) 9%, transparent);
  animation: oas-drawer-pulse 1.2s var(--oas-ease-out, ease-in-out) infinite;
}
/* 拖拽把手（swipe 关闭 / snap 吸附）：贴关闭方向的对侧边缘 */
.handle {
  position: absolute;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  touch-action: none;
  color: var(--oas-color-text-secondary);
}
.handle[hidden] {
  display: none;
}
.handle::after {
  content: '';
  display: block;
  background: var(--oas-color-border-strong);
}
.panel[data-placement='bottom'] .handle {
  top: var(--oas-space-2, 8px);
  left: 50%;
  transform: translateX(-50%);
  width: 48px;
  height: 16px;
}
.panel[data-placement='bottom'] .handle::after {
  width: 36px;
  height: 4px;
  border-radius: 2px;
}
.panel[data-placement='top'] .handle {
  bottom: var(--oas-space-2, 8px);
  left: 50%;
  transform: translateX(-50%);
  width: 48px;
  height: 16px;
}
.panel[data-placement='top'] .handle::after {
  width: 36px;
  height: 4px;
  border-radius: 2px;
}
.panel[data-placement='left'] .handle,
.panel[data-placement='right'] .handle {
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 48px;
}
.panel[data-placement='left'] .handle {
  right: var(--oas-space-2, 8px);
}
.panel[data-placement='left'] .handle::after {
  width: 4px;
  height: 36px;
  border-radius: 2px;
}
.panel[data-placement='right'] .handle {
  left: var(--oas-space-2, 8px);
}
.panel[data-placement='right'] .handle::after {
  width: 4px;
  height: 36px;
  border-radius: 2px;
}
/* 边缘拖拽条（resizable）：贴自由边；悬停/聚焦/拖拽中亮主色 */
.rail {
  position: absolute;
  z-index: 3;
  touch-action: none;
}
.rail[hidden] {
  display: none;
}
.rail::after {
  content: '';
  position: absolute;
  background: transparent;
  transition: background var(--oas-transition-fast, 120ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1));
}
.rail:hover::after,
.rail:focus-visible::after,
.panel[data-resizing] .rail::after {
  background: var(--oas-color-primary);
}
.panel[data-placement='left'] .rail,
.panel[data-placement='right'] .rail {
  inset-block: 0;
  width: 6px;
  cursor: col-resize;
}
.panel[data-placement='left'] .rail {
  right: 0;
}
.panel[data-placement='right'] .rail {
  left: 0;
}
.panel[data-placement='top'] .rail,
.panel[data-placement='bottom'] .rail {
  inset-inline: 0;
  height: 6px;
  cursor: row-resize;
}
.panel[data-placement='top'] .rail {
  bottom: 0;
}
.panel[data-placement='bottom'] .rail {
  top: 0;
}
.panel[data-placement='left'] .rail::after,
.panel[data-placement='right'] .rail::after {
  inset-block: 0;
  width: 2px;
  border-radius: 2px;
}
.panel[data-placement='left'] .rail::after {
  right: 2px;
}
.panel[data-placement='right'] .rail::after {
  left: 2px;
}
.panel[data-placement='top'] .rail::after,
.panel[data-placement='bottom'] .rail::after {
  inset-inline: 0;
  height: 2px;
  border-radius: 2px;
}
.panel[data-placement='top'] .rail::after {
  bottom: 2px;
}
.panel[data-placement='bottom'] .rail::after {
  top: 2px;
}
/* 拖拽/吸附中：禁用文本选中 + 关过渡（transform/height 由 JS 直驱） */
.panel[data-swiping],
.panel[data-resizing] {
  user-select: none;
  transition: none;
}
@keyframes oas-drawer-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes oas-drawer-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  /* 特异性须压过 .mask[data-open] / .panel[data-open]（0,2,0）：仅写 .mask/.panel 会在开态失效 */
  :host .mask,
  :host .panel,
  :host .mask[data-open],
  :host .panel[data-open] {
    transition: none;
  }
}
/* 强对比模式下 background 被 UA 剥掉（实测透明）→ 拖拽指示条不可见；以系统色实线 outline 代替
   （outline 不参与布局，指示条位置/宽度与常模一致；对齐 splitter 的既有兜底口径） */
@media (forced-colors: active) {
  .rail::after {
    outline: 1px solid;
    outline-offset: -1px;
  }
}

@media print {
  /* 打印媒体隐藏浮层（原位未 portal 时无宿主级规则可依赖）：打印不该带走遮罩与抽屉 */
  :host {
    display: none !important;
  }
}
`

/** size 预设档位宽度（对齐主流抽屉尺寸；纵向 placement 时映射为高度） */
const SIZE_PRESETS: Record<string, string> = {
  small: '256px',
  medium: '378px',
  large: '736px',
}

/** 关闭阈值：拖拽位移超过面板尺寸的该比例即关闭（移动端抽屉通行惯例） */
const SWIPE_CLOSE_RATIO = 0.35
/** 快速滑动判定：位移/时长（px/ms），超过且位移足够即视为意图关闭 */
const SWIPE_VELOCITY = 0.8
const SWIPE_VELOCITY_MIN_DIST = 30
/** 视口读数亚像素抖动容差（px）：避免浮点取整把正常视口误判为压缩 */
const VV_SHRINK_EPSILON = 0.5

export class OASDrawer extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'visible',
      'title',
      'label',
      'placement',
      'dir',
      'no-footer',
      'no-mask-close',
      'no-mask',
      'width',
      'height',
      'size',
      'no-scroll-lock',
      'no-focus-trap',
      'ok-text',
      'cancel-text',
      'loading',
      'ok-loading',
      'destroy-on-close',
      'append-to',
      'portal',
      'z-index',
      'resizable',
      'resize-min',
      'resize-max',
      'no-esc-close',
      'no-close-btn',
      'no-header',
      'swipeable',
      'snap-points',
      'initial-focus',
      // 模态背景 inert 屏蔽开关（缺省 on；off 回退不改背景）
      'inert-background',
      // top-layer 后端开关（opt-in；不支持环境自动回退 portal）
      'top-layer',
    ]
  }

  /**
   * 确定按钮点击时不自动关闭、只派发 oas-ok，由宿主决定关闭时机。
   * 仅命令式 drawer API（异步 onOk）内部使用，避免异步流程中抽屉先关后 loading。
   */
  deferOkClose = false

  // 节点引用（panel/mask 可能被移入 append-to portal shadow，引用随 DOM 移动保持有效）
  private mask: HTMLElement | null = null
  private panel: HTMLElement | null = null
  private header: HTMLElement | null = null
  private titleSlot: HTMLSlotElement | null = null
  private titleFallback: HTMLElement | null = null
  private headerActions: HTMLElement | null = null
  private closeBtn: HTMLButtonElement | null = null
  private bodySlot: HTMLSlotElement | null = null
  private skeleton: HTMLElement | null = null
  private footerActions: HTMLElement | null = null
  private footerEl: HTMLElement | null = null
  private footerSlot: HTMLSlotElement | null = null
  private headerActionsSlot: HTMLSlotElement | null = null
  private okBtn: HTMLButtonElement | null = null
  private cancelBtn: HTMLButtonElement | null = null
  private rail: HTMLElement | null = null
  private handle: HTMLElement | null = null
  /** 运行时协调偏移：打开边沿/栈序变化时测一次外部浮层并记忆，普通 update 复用不重测（防内部下拉引发自抬） */
  private zOffset = 0
  /** 已做外部协调的栈深指纹（-1=本轮未协调；栈深变化即重测） */
  private zCoordinatedLevel = -1
  /**
   * append-to portal 会话（mask/panel 经层容器搬入宿主 shadow 后引用仍有效）；
   * portalLayer 为层容器引用（destroy 还原后拆解回模板原位）。
   */
  private portalSession: OverlayPortalSession | null = null
  private portalLayer: HTMLElement | null = null
  /** 挂载中守卫：设施末尾的 bridgeSlots → onHostMutation → update 重入时 session 尚未赋值 */
  private portalMounting = false
  /** 自动目标会话存活期已确认的全屏元素（识别全屏翻转先于 fullscreenchange 的竞争窗口） */
  private portalFsElement: HTMLElement | null = null
  private portalFsTracking = false
  private portalFsHost: HTMLElement | null = null
  /** 当前 portal 宿主内最近聚焦的内层控件（全屏引擎 focusing steps 移交焦点前的记忆） */
  private lastPortalInnerFocus: HTMLElement | null = null
  /** 全屏事件派发时焦点已被引擎移出内层控件，待宿主迁移落定且焦点真实恢复后清除 */
  private fsFocusRestoreNeeded = false
  /** 本次全屏切换是否涉及本浮层锚定（owner 处于新/旧全屏元素逻辑子树内） */
  private fsRestoreInSubtree = false
  /** 宿主当前父节点（MutationObserver 侦测 retarget 实际搬移完成时机） */
  private portalFsParent: ParentNode | null = null
  private portalFsParentObserver: MutationObserver | null = null
  private readonly onPortalHostFocusIn = (): void => {
    const host = this.portalFsHost
    // 引擎吞焦后的全屏迁移期间冻结记忆：top-layer 重开 showModal() 聚焦首个控件不得覆盖原焦点
    if (!host || this.fsFocusRestoreNeeded) return
    const deep = this.resolveDeepActiveElement()
    if (deep && deep !== host && this.containsHostDeep(host, deep)) {
      this.lastPortalInnerFocus = deep
    }
  }
  private readonly onPortalFsParentMutation = (): void => {
    const host = this.portalFsHost
    if (!host || host.parentNode === this.portalFsParent) return
    this.observePortalFsParent(host.parentNode)
    this.settlePortalAfterFullscreen(true)
  }
  private readonly onPortalFullscreenChange = (): void => {
    const prevFs = this.portalFsElement
    const nextFs = getFullscreenElement(document)
    this.portalFsElement = nextFs
    const host = this.portalFsHost
    if (!host || !this.isOpen) return
    // 仅 owner 处于新/旧全屏逻辑子树内才允许补焦；无关元素进出全屏不把焦点拉回屏外浮层
    this.fsRestoreInSubtree =
      (nextFs != null && isWithinLogicalSubtree(this, nextFs)) ||
      (prevFs != null && isWithinLogicalSubtree(this, prevFs))
    const deep = this.resolveDeepActiveElement()
    const fsRaw = nextFs
    const engineTookFocus =
      deep == null ||
      deep === document.body ||
      deep === document.documentElement ||
      deep === this ||
      deep === host ||
      (fsRaw != null && deep === fsRaw)
    const innerActive = deep && deep !== host && this.containsHostDeep(host, deep) ? deep : null
    if (innerActive) this.lastPortalInnerFocus = innerActive
    const target = innerActive ?? this.lastPortalInnerFocus
    // 焦点已在宿主内层控件（跨父级搬移可能丢焦）或已被引擎移交宿主外时，登记迁移后焦点复核
    if (
      this.fsRestoreInSubtree &&
      target &&
      this.containsHostDeep(host, target) &&
      (engineTookFocus || innerActive != null)
    ) {
      this.fsFocusRestoreNeeded = true
    }
    // 部分引擎（Chromium 真实全屏）共享迁移在捕获后的后续检查点执行：先排一次微任务兜底，
    // 宿主实际搬移则由 portalFsParentObserver 在 retarget 完成后再次触发落定。
    queueMicrotask(() => this.settlePortalAfterFullscreen(false))
  }
  /** 显式浮层层登记注销函数（registerOverlayLayer 返回；destroyPortal 注销） */
  private portalLayerRelease: (() => void) | null = null
  /** 组件 light DOM 直接子节点观察器（portal 态补桥接开态新增子节点；重连后 update 幂等重建） */
  private lightChildObserver: MutationObserver | null = null
  /** 打开边沿 initial-focus 未命中（先打开后填内容）：桥接补入后按原选择器补焦一次 */
  private pendingInitialFocus = false
  /** 打开边沿回退聚焦实际命中的深活动控件（判定后续补焦是否抢焦的锚点；已移焦/关闭即清空） */
  private initialFocusFallbackEl: HTMLElement | null = null

  // 状态
  private isOpen = false
  private wasOpen = false
  private previousFocus: HTMLElement | null = null
  /** 共享滚动锁释放句柄（幂等；关闭/断开释放） */
  private releaseScrollLock: (() => void) | null = null
  /** 共享 Esc 层释放句柄（打开时压栈、关闭/断开退栈） */
  private releaseEscapeLayer: (() => void) | null = null
  /** 模态背景 inert 句柄（打开时获取、关闭/切 off/断连时释放；幂等） */
  private releaseDrawerInert: (() => void) | null = null
  /** 施加 inert 时登记的 portal 宿主引用（宿主变化时重取句柄刷新豁免路径） */
  private inertPortalHost: HTMLElement | null = null
  private pendingCloseSource: DrawerCloseSource = 'external'
  /** title 吸收缓存：宿主原生 title 被移除后的标题真值（null=无标题） */
  private titleCache: string | null = null
  /** 动画序号：每次开/关启动自增，旧的动画结束回调据此失效（快速切换防串扰） */
  private animSeq = 0
  /** 当前在途动画的清理句柄（新一轮动画开始/断连时立即调用，避免旧监听与定时器残留） */
  private pendingAnimCleanup: (() => void) | null = null
  /** visualViewport 订阅目标（缓存实例，保证 remove 与 add 严格成对，不随全局 getter 替换漂移） */
  private vvTarget: VisualViewport | null = null
  /** visualViewport 变化的 rAF 节流句柄（null = 无挂起） */
  private vvRaf: number | null = null
  /** 本轮是否写入了可视带夹取内联样式（恢复/关闭/断连时据此幂等清理） */
  private vvApplied = false

  /** 标题插槽是否有真实内容（元素节点或非空白文本）——slot 覆盖属性文案的判空依据 */
  private hasSlotContent(slot: HTMLSlotElement): boolean {
    return slot.assignedNodes().some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="mask" part="mask"></div>
      <div class="panel" part="panel" role="dialog" aria-modal="true" aria-labelledby="oas-drawer-title" data-placement="right">
        <div class="header" part="header">
          <span class="title" id="oas-drawer-title" part="title"><slot name="title"><span class="title-text"></span></slot></span>
          <span class="header-actions" part="header-actions" hidden><slot name="header-actions"></slot></span>
          <button class="close-btn" part="close" aria-label="">✕</button>
        </div>
        <div class="handle" part="handle" aria-hidden="true" hidden></div>
        <div class="body" part="body">
          <div class="skeleton" part="skeleton" aria-hidden="true" hidden>
            <div class="skeleton-row"></div>
            <div class="skeleton-row"></div>
            <div class="skeleton-row"></div>
          </div>
          <slot></slot>
        </div>
        <div class="rail" part="rail" role="separator" tabindex="0" hidden></div>
        <div class="footer" part="footer">
          <slot name="footer"></slot>
          <span class="footer-actions" part="footer-actions">
            <button class="btn" part="cancel" type="button"></button>
            <button class="btn" part="ok" type="button"><span class="spinner" part="spinner" hidden></span><span class="ok-label"></span></button>
          </span>
        </div>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定交互事件（render 与水合路径共用） */
  private bind(): void {
    this.mask = this.shadow.querySelector('.mask')
    this.panel = this.shadow.querySelector('.panel')
    this.header = this.shadow.querySelector('.header')
    this.titleSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="title"]')
    this.titleFallback = this.shadow.querySelector('.title-text')
    this.headerActions = this.shadow.querySelector('.header-actions')
    this.closeBtn = this.shadow.querySelector('.close-btn')
    this.bodySlot = this.shadow.querySelector('slot:not([name])')
    this.skeleton = this.shadow.querySelector('.skeleton')
    this.footerActions = this.shadow.querySelector('.footer-actions')
    this.footerEl = this.shadow.querySelector('.footer')
    this.footerSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="footer"]')
    this.headerActionsSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="header-actions"]')
    this.okBtn = this.shadow.querySelector('[part="ok"]')
    this.cancelBtn = this.shadow.querySelector('[part="cancel"]')
    this.rail = this.shadow.querySelector('.rail')
    this.handle = this.shadow.querySelector('.handle')

    // 遮罩关闭只响应 mask 本体：mask 与 panel 是兄弟节点（模板同层并排），panel 内点击
    // 冒泡路径本就不经过 mask，无需在 panel 上 stopPropagation（那样会阻断 document 级
    // 根事件委托——React 等宿主收不到 panel 内原生 click；点遮罩本体仍由下方处理器关闭）。
    this.mask?.addEventListener('click', () => {
      if (this.hasAttr('no-mask-close')) return
      this.requestClose('mask')
    })
    this.cancelBtn?.addEventListener('click', () => this.requestClose('cancel'))
    this.closeBtn?.addEventListener('click', () => this.requestClose('close'))
    this.okBtn?.addEventListener('click', () => this.handleOkClick())

    // 拖拽关闭 / snap 吸附：从把手或标题栏起手（body 排除防滚动冲突）
    this.handle?.addEventListener('pointerdown', (e) => this.startSwipe(e as PointerEvent))
    this.header?.addEventListener('pointerdown', (e) => this.startSwipe(e as PointerEvent))

    // resizable：边缘拖拽条 pointer 拖拽 + 方向键微调
    this.rail?.addEventListener('pointerdown', (e) => this.startRailDrag(e as PointerEvent))
    this.rail?.addEventListener('keydown', (e) => this.onRailKey(e as KeyboardEvent))

    // 命名插槽内容增减（slot 覆盖属性文案）时重刷
    this.titleSlot?.addEventListener('slotchange', () => this.update())
    this.shadow
      .querySelector<HTMLSlotElement>('slot[name="footer"]')
      ?.addEventListener('slotchange', () => this.update())
    this.shadow
      .querySelector<HTMLSlotElement>('slot[name="header-actions"]')
      ?.addEventListener('slotchange', () => this.update())

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Tab') this.trapFocus(e)
    }
    document.addEventListener('keydown', onKey)
    this.onCleanup(() => document.removeEventListener('keydown', onKey))

    // no-mask 无遮罩模式的外部点击关闭（PRD P2）：无遮罩可点时「点外部」接替遮罩点击的
    // 关闭职责。pointerdown 而非 click——打开抽屉的那次点击（先 pointerdown 后 click 的
    // 时序）落点时抽屉尚未打开，天然不会自我关闭；capture 捕获防中间层 stopPropagation。
    const onDocPointerDown = (e: PointerEvent): void => {
      if (!this.isOpen || !this.hasAttr('no-mask')) return
      // 嵌套抽屉只由栈顶响应（同 Esc 逐层关约定）；模态置顶时外部点击归模态层
      if (topDrawer() !== this) return
      if (hasVisibleModal()) return
      // no-mask-close 禁止遮罩关闭的契约在此同样生效：点外部是遮罩点击在无遮罩下的接替通道
      if (this.hasAttr('no-mask-close')) return
      if (this.panel && e.composedPath().includes(this.panel)) return
      this.requestClose('mask')
    }
    document.addEventListener('pointerdown', onDocPointerDown, true)
    this.onCleanup(() => document.removeEventListener('pointerdown', onDocPointerDown, true))

    // 拖拽中的全局 move/up/cancel 兜底清理（start 时按需注册，断开时保险移除）
    this.onCleanup(() => {
      document.removeEventListener('pointermove', this.onSwipeMove)
      document.removeEventListener('pointerup', this.endSwipe)
      document.removeEventListener('pointercancel', this.cancelSwipe)
      document.removeEventListener('pointermove', this.onRailDrag)
      document.removeEventListener('pointerup', this.endRailDrag)
      document.removeEventListener('pointercancel', this.endRailDrag)
    })
  }

  override connectedCallback(): void {
    // 动画清理只注册一次（每次连接一条）：不再每次动画向基类 cleanupFns 追加闭包
    this.onCleanup(() => this.clearPendingAnim())
    super.connectedCallback()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 断开连接：出栈 + 全栈重算（层级收紧，对齐 modal 同款）+ 释放共享锁（防抽屉未 closed 就被移除时残留栈/锁） */
  override disconnectedCallback(): void {
    // 打开态直接拔除：插槽节点还原宿主元素、portal 宿主移除（不留孤儿宿主与散落 light 内容）
    this.destroyPortal()
    this.releaseViewportFit()
    this.releaseDrawerInert?.()
    this.releaseDrawerInert = null
    this.inertPortalHost = null
    popStack(this)
    // 中间层被直接拔除（未走 close()）时，上层栈深随出栈收紧；出栈幂等，空栈重算零副作用
    syncStackZ()
    this.releaseScrollLock?.()
    this.releaseScrollLock = null
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
    // 打开态断开：重置边沿标记，重连后 update() 重新走 startOpen（重获滚动锁与 Esc 层）
    this.isOpen = false
    // 关闭动画中途断开：oas-closed 永无机会派发（动画回调已随断连清理），同步复位 wasOpen
    // 并递增动画代次使旧回调彻底失效——重连后 closing=false，命令式 dispose 不再永久等待
    this.wasOpen = false
    this.pendingInitialFocus = false
    this.initialFocusFallbackEl = null
    this.animSeq++
    super.disconnectedCallback()
  }

  /** 真水合：校验 SSR 快照结构（mask 与 panel 存在）后直接接管，跳过 shadow 重建。
   *  title 吸收下宿主无 title 属性（SSR 快照同此）——从快照标题区恢复缓存 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.mask')) return false
    if (!this.shadow.querySelector('.panel')) return false
    const snapTitle = this.shadow.querySelector('[part="title"]')?.textContent ?? ''
    if (snapTitle !== '') this.titleCache = snapTitle
    this.bind()
    return true
  }

  /** 编程关闭（命令式 API handle / 宿主主动）：绕过 before-close 拦截，立即开始关闭动画 */
  close(): void {
    if (!this.isOpen) return
    this.pendingCloseSource = 'api'
    this.removeAttribute('visible')
  }

  /** 公开：当前是否可见（同步查询） */
  get opened(): boolean {
    return this.isOpen
  }

  /** 公开：是否处于关闭动画中（命令式 API 据此判定是否需等待 oas-closed 后销毁） */
  get closing(): boolean {
    return !this.isOpen && this.wasOpen
  }

  /** 确定点击：ok-loading 中忽略；deferOkClose（命令式异步 onOk）只派发事件；否则走关闭流程 */
  private handleOkClick(): void {
    if (this.hasAttr('ok-loading')) return
    if (this.deferOkClose) {
      this.emit('ok')
      return
    }
    if (!this.isOpen) return
    if (!this.emit('before-close', { source: 'ok' }, { cancelable: true })) return
    this.pendingCloseSource = 'ok'
    this.emit('ok')
    this.removeAttribute('visible')
  }

  /** 关闭请求（✕/取消/遮罩/Esc/手势）：cancelable before-close 拦截，放行后移除 visible */
  private requestClose(source: DrawerCloseSource): void {
    if (!this.isOpen) return
    if (!this.emit('before-close', { source }, { cancelable: true })) return
    this.pendingCloseSource = source
    this.removeAttribute('visible')
  }

  /**
   * 宽度解析：显式 width 优先于 size；size 支持预设档位（small/medium/large）
   * 或具体值（纯数字视为 px，或直接是长度/百分比），无法解析时回退空串（用 CSS 默认）。
   * 纵向抽屉（top/bottom）显式 height 优先——height 属性只作用于纵向（横向静默忽略），
   * 非法值回退 width/size 既有解析。
   */
  private resolveDimension(): string {
    if (!this.isHorizontal()) {
      const h = this.getAttr('height')
      if (h) {
        if (/^\d+(\.\d+)?$/.test(h)) return `${h}px`
        if (/^\d+(\.\d+)?(px|rem|em|vw|vh|%)$/.test(h)) return h
      }
    }
    const explicit = this.getAttr('width')
    if (explicit) return explicit
    const size = this.getAttr('size')
    if (!size) return ''
    const preset = SIZE_PRESETS[normalizeSize(size, THREE_SIZES, size)]
    if (preset) return preset
    if (/^\d+(\.\d+)?$/.test(size)) return `${size}px`
    if (/^\d+(\.\d+)?(px|rem|em|vw|vh|%)$/.test(size)) return size
    return ''
  }

  /**
   * 有效滑出方向（统一解析口）：left/right/top/bottom 原样保留物理语义；
   * start/end 逻辑方向经 shared/direction 的 isRtl 解析为物理侧
   * （start → LTR left / RTL right；end → LTR right / RTL left）。
   * 尺寸轴、CSS data-placement、可视带夹取、调宽与手势共用本方法，portal on/off 一致。
   */
  private resolvedPlacement(): string {
    const p = this.getAttr('placement', 'right')
    if (p === 'start') return isRtl(this) ? 'right' : 'left'
    if (p === 'end') return isRtl(this) ? 'left' : 'right'
    return p
  }

  private isHorizontal(): boolean {
    const p = this.resolvedPlacement()
    return p === 'left' || p === 'right'
  }

  /** 横向管宽、纵向管高：placement 决定 width/size 落在哪个维度；
   *  bottom/top 配 snap-points 时吸附到最高吸附点（覆盖常规尺寸解析；拖拽/吸附过程中不覆盖） */
  private applyDimension(): void {
    const panel = this.panel
    if (!panel) return
    const p = this.resolvedPlacement()
    if (this.hasAttr('snap-points') && (p === 'bottom' || p === 'top') && !this.railDragging && !this.swiping) {
      const pts = this.snapPointsPx()
      if (pts.length > 0) {
        panel.style.height = `${pts[pts.length - 1]!}px`
        panel.style.width = ''
        return
      }
    }
    const dim = this.resolveDimension()
    if (this.isHorizontal()) {
      panel.style.width = dim
      panel.style.height = ''
    } else {
      panel.style.height = dim
      panel.style.width = ''
    }
  }

  /**
   * z-index 计算：显式 z-index 属性覆盖默认 overlay 档位；嵌套层级叠加栈深偏移
   * （mask/panel 各占一档：level*2 / level*2+1，相邻层 mask 与 panel 不再同值）。
   * 真实浏览器运行时协调：栈顶可见 drawer 检测既有活跃浮层（portal 宿主 / 其它 drawer，
   * 不含可见 modal——modal 档恒高于 drawer 档，产品语义不变）最大层级 ≥ 自身名义档位时
   * 整体抬到 maxZ+1，保证后开 drawer 恒盖住先开浮层遗留的下拉宿主；happy-dom 解析不出
   * calc() 数值（NaN）→ 自动回落上方确定性公式，单测稳定。
   */
  applyZ(): void {
    const level = Math.max(0, drawerStack.indexOf(this))
    const explicit = this.getAttr('z-index')
    const explicitNum = explicit !== '' && Number.isFinite(Number(explicit)) ? Number(explicit) : null
    const base =
      explicitNum !== null
        ? `var(--oas-z-index-base, 0) + ${explicitNum}`
        : `var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040)`
    const visible = this.hasAttr('visible')
    // 外部协调只在打开边沿与栈序变化时做一轮（栈深指纹判定）；普通 update 复用已记忆偏移——
    // 打开后再展开的内部下拉（select 等 portal 宿主）不再被误当外部高层自抬遮罩。
    // 真实浏览器：栈顶可见 drawer 检测既有活跃浮层（不含可见 modal——modal 档恒高于 drawer
    // 档，产品语义不变）；happy-dom 解析不出 calc() 数值（NaN）→ 零偏移回落确定性公式。
    if (visible && drawerStack.length > 0 && drawerStack[drawerStack.length - 1] === this) {
      if (this.zCoordinatedLevel !== drawerStack.length) {
        this.zCoordinatedLevel = drawerStack.length
        const nominal = this.nominalTierZ(explicitNum, level)
        const maxZ = Number.isFinite(nominal) ? getActiveOverlayMaxZ(this, { ignoreWithinVisibleModal: true }) : NaN
        this.zOffset = Number.isFinite(maxZ) && Number.isFinite(nominal) && maxZ >= nominal ? maxZ + 1 - nominal : 0
      }
    } else if (!visible || drawerStack.length === 0) {
      this.zOffset = 0
      this.zCoordinatedLevel = -1
    }
    const tail = level * 2 + this.zOffset
    if (this.mask) this.mask.style.zIndex = `calc(${base} + ${tail})`
    if (this.panel) this.panel.style.zIndex = `calc(${base} + ${tail + 1})`
    // portal 宿主跟随 mask 档位（append-to 模式：宿主 z 落根层叠上下文，替代旧裸宿主 z=0 锁死）
    this.syncPortalZ()
  }

  /**
   * 名义档位数值（--oas-z-index-base + 档位/显式值 + 栈深偏移）：真实浏览器按 computed
   * 自定义属性解析，缺省 token 镜像 CSS var() 回退值（主题只定义 --oas-z-overlay，
   * --oas-z-index-base 是 config-provider 可选覆盖、CSS 回退 0）；happy-dom 无主题注入时
   * 层坐标解析不出数值由 maxZ=NaN 兜底跳过协调。
   */
  private nominalTierZ(explicitNum: number | null, level: number): number {
    if (typeof getComputedStyle !== 'function' || !this.mask) return NaN
    const cs = getComputedStyle(this.mask)
    const parseOr = (raw: string, fallback: number): number => {
      const n = Number.parseInt(raw, 10)
      return Number.isFinite(n) ? n : fallback
    }
    const baseNum = parseOr(cs.getPropertyValue('--oas-z-index-base'), 0)
    const tierNum = explicitNum ?? parseOr(cs.getPropertyValue('--oas-z-overlay'), 1040)
    return baseNum + tierNum + level * 2
  }

  /** 滚动锁尚未建立（未禁用锁且未持有句柄）时持锁 */
  private acquireScrollLock(): void {
    if (this.hasAttr('no-scroll-lock')) return
    if (!this.releaseScrollLock) this.releaseScrollLock = lockBodyScroll()
  }

  /** inert-background 开关：缺省 on；显式 off 回退不改背景（浮层宿主表面适配 ②） */
  private inertBackgroundOn(): boolean {
    return this.getAttr('inert-background', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 背景 inert 同步（update 内、显隐边沿之前调用）：visible + 模态（无 no-mask）+ 已连接 +
   * 开关 on 时持有句柄；portal 宿主变化时刷新豁免根——共享层对同模态重复获取原位更新
   * `getPortalHost` 并作废旧句柄，不重排栈序（下层抽屉热拆 append-to 不得抢走上层栈顶）。
   * 先于显隐边沿——关闭边沿的焦点还原（onClosed → restoreFocus）要求背景已恢复可聚焦；
   * 断连态 update 重入（slotchange 复活路径）由 isConnected 门控只走释放分支，防被移除
   * 元素在微任务里重新屏蔽背景。
   */
  private syncDrawerInert(): void {
    // top-layer 模态由浏览器原生屏蔽背景，不重复手动 acquire（已有手动句柄同步释放）；
    // 环境不支持 showModal 回退 portal 后端时恢复手动 inert
    const topLayer = this.portalSession?.backend === 'top-layer'
    const want =
      !topLayer && this.hasAttr('visible') && !this.hasAttr('no-mask') && this.isConnected && this.inertBackgroundOn()
    const host = this.portalSession?.host ?? null
    if (want && (!this.releaseDrawerInert || this.inertPortalHost !== host)) {
      this.inertPortalHost = host
      this.releaseDrawerInert = acquireModalInert(this, { getPortalHost: () => this.portalSession?.host ?? null })
    } else if (!want && this.releaseDrawerInert) {
      this.releaseDrawerInert()
      this.releaseDrawerInert = null
      this.inertPortalHost = null
    }
  }

  // ===== visualViewport 可视带适配（软键盘 / 捏合缩放把可视带在布局视口内推移或压缩） =====

  /** 布局视口可用尺寸（不含经典滚动条，与 visualViewport 同口径）：优先 documentElement.client*，回退 inner* */
  private layoutViewportSize(): { width: number; height: number } {
    if (typeof window === 'undefined') return { width: 0, height: 0 }
    const docEl = typeof document !== 'undefined' ? document.documentElement : null
    return {
      width: docEl && docEl.clientWidth > 0 ? docEl.clientWidth : window.innerWidth,
      height: docEl && docEl.clientHeight > 0 ? docEl.clientHeight : window.innerHeight,
    }
  }

  /** 可视带是否相对布局视口发生偏移或收缩（无 visualViewport 时 getViewportRect 回退布局视口 → false） */
  private isViewportShrunk(rect: ViewportRect): boolean {
    if (typeof window === 'undefined') return false
    const layout = this.layoutViewportSize()
    return (
      rect.offsetTop > VV_SHRINK_EPSILON ||
      rect.offsetLeft > VV_SHRINK_EPSILON ||
      rect.height < layout.height - VV_SHRINK_EPSILON ||
      rect.width < layout.width - VV_SHRINK_EPSILON
    )
  }

  /** visualViewport 变化 → rAF 节流走 update（幂等同步尺寸/placement 后重算可视带夹取） */
  private onVvChange = (): void => {
    if (this.vvRaf != null) cancelAnimationFrame(this.vvRaf)
    this.vvRaf = requestAnimationFrame(() => {
      this.vvRaf = null
      if (!this.isConnected) return
      this.update()
    })
  }

  /** 订阅定态（幂等）：仅打开且已连接时持有 visualViewport resize + scroll（缓存实例成对摘除） */
  private syncVvSubscription(active: boolean): void {
    const next = active && typeof window !== 'undefined' ? (window.visualViewport ?? null) : null
    if (this.vvTarget === next) return
    if (this.vvTarget) {
      this.vvTarget.removeEventListener('resize', this.onVvChange)
      this.vvTarget.removeEventListener('scroll', this.onVvChange)
    }
    this.vvTarget = next
    if (next) {
      next.addEventListener('resize', this.onVvChange)
      next.addEventListener('scroll', this.onVvChange)
    }
  }

  /** 读取声明的 max-height / max-width（px）：调用前须先清掉本轮夹取内联，避免读到自身回写值 */
  private resolveDeclaredCap(prop: 'maxHeight' | 'maxWidth', fallbackRatio: number): number {
    const panel = this.panel
    const layoutSize = prop === 'maxHeight' ? window.innerHeight : window.innerWidth
    if (panel && typeof getComputedStyle === 'function') {
      const px = /^(\d+(?:\.\d+)?)px$/.exec(getComputedStyle(panel)[prop].trim())
      if (px) return Number.parseFloat(px[1]!)
    }
    return layoutSize * fallbackRatio
  }

  /** 清除本轮可视带夹取写入的内联样式；width/height 经 applyDimension 还原（不影响 size/resizable/snap） */
  private clearViewportFit(): void {
    if (!this.vvApplied) return
    this.vvApplied = false
    const panel = this.panel
    if (panel) {
      panel.style.top = ''
      panel.style.right = ''
      panel.style.bottom = ''
      panel.style.left = ''
      panel.style.maxWidth = ''
      panel.style.maxHeight = ''
    }
    if (this.mask) {
      this.mask.style.top = ''
      this.mask.style.right = ''
      this.mask.style.bottom = ''
      this.mask.style.left = ''
      this.mask.style.width = ''
      this.mask.style.height = ''
    }
    this.applyDimension()
  }

  /** 退订 vv 监听并取消挂起 rAF（幂等） */
  private unbindViewportFit(): void {
    this.syncVvSubscription(false)
    if (this.vvRaf != null) {
      cancelAnimationFrame(this.vvRaf)
      this.vvRaf = null
    }
  }

  /** 退订 + 取消挂起 rAF + 清除夹取内联（断连即时清理入口，幂等） */
  private releaseViewportFit(): void {
    this.unbindViewportFit()
    this.clearViewportFit()
  }

  /** 把 .mask 与 .panel 按可视带夹取：左右抽屉撑满带高，顶/底抽屉贴带顶/带底，水平不越带 */
  private applyViewportFit(rect: ViewportRect): void {
    const panel = this.panel
    if (!panel || typeof window === 'undefined') return
    const layout = this.layoutViewportSize()
    const bandLeft = rect.offsetLeft
    const bandTop = rect.offsetTop
    const bandRight = bandLeft + rect.width
    const bandBottom = bandTop + rect.height

    // 先撤上一轮夹取上限再读声明值，防 getComputedStyle 读到自身回写值
    panel.style.maxHeight = ''
    panel.style.maxWidth = ''
    this.vvApplied = true

    if (this.mask) {
      this.mask.style.top = `${bandTop}px`
      this.mask.style.left = `${bandLeft}px`
      this.mask.style.right = 'auto'
      this.mask.style.bottom = 'auto'
      this.mask.style.width = `${rect.width}px`
      this.mask.style.height = `${rect.height}px`
    }

    const p = this.resolvedPlacement()
    panel.style.top = 'auto'
    panel.style.right = 'auto'
    panel.style.bottom = 'auto'
    panel.style.left = 'auto'

    if (p === 'left' || p === 'right') {
      panel.style.top = `${bandTop}px`
      panel.style.height = `${rect.height}px`
      panel.style.maxHeight = `${rect.height}px`
      panel.style.maxWidth = `${Math.max(0, Math.min(this.resolveDeclaredCap('maxWidth', 0.9), rect.width))}px`
      if (p === 'left') {
        panel.style.left = `${bandLeft}px`
      } else {
        const box = panel.getBoundingClientRect()
        const w = panel.offsetWidth || box.width
        panel.style.left = `${Math.max(bandLeft, bandRight - w)}px`
      }
      return
    }

    panel.style.left = `${bandLeft}px`
    panel.style.width = `${rect.width}px`
    panel.style.maxHeight = `${Math.max(0, Math.min(this.resolveDeclaredCap('maxHeight', 0.9), rect.height))}px`
    if (p === 'top') {
      panel.style.top = `${bandTop}px`
    } else {
      // 贴底锚定：top=auto + bottom=布局视口高-可视带底，高度过渡/改 height/resizable/snap 期间
      // 底缘始终贴可视带底，不再同步测 offsetHeight（同帧读到的是 180ms 过渡起点旧高）
      panel.style.top = 'auto'
      panel.style.bottom = `${Math.max(0, layout.height - bandBottom)}px`
    }
  }

  /** 可视带适配定态（update 末尾调用）：visible && isConnected 时订阅并按需夹取，否则退订（关闭动画后清零） */
  private syncViewportFit(visible: boolean): void {
    const active = visible && this.isConnected && typeof window !== 'undefined'
    if (!active) {
      this.unbindViewportFit()
      // 关闭动画期间保留夹取内联，防面板在关闭过渡首帧跳回布局视口；onClosed / 断连再清。
      // 非关闭流程（从未打开或动画已结束）立即清。
      if (!this.wasOpen && !this.isOpen) this.clearViewportFit()
      return
    }
    const rect = getViewportRect()
    this.syncVvSubscription(true)
    if (!this.isViewportShrunk(rect)) {
      this.clearViewportFit()
      return
    }
    this.applyViewportFit(rect)
  }

  /** 打开动画：入栈、锁滚动、记录来源焦点、移入初始焦点、data-open 驱动 CSS 过渡 */
  private onOpenStart(): void {
    // 断连重入守卫（I-1）：打开态直接 remove() 时，destroyPortal 还原插槽会异步触发
    // slotchange → update() 重入——此刻 isConnected 已为 false，若继续走完整打开路径会重新
    // lockBodyScroll / pushStack / pushEscapeLayer：元素已不在文档，锁与栈无人释放，页面滚动
    // 被永久锁死、幽灵 Esc 层吞掉后续浮层的 Esc、新开抽屉层级膨胀。保持 isOpen=false：重连时
    // connectedCallback → update() 正常走完整 onOpenStart()（重新加锁/入栈/派发 open）。
    if (!this.isConnected) return
    this.isOpen = true
    this.wasOpen = true
    pushStack(this)
    this.acquireScrollLock()
    // 共享 Esc 层：仅当自己是栈顶且无可见模态（模态置顶时 Esc 归模态）时消费；
    // no-esc-close 仍消费（不穿透关掉下层）但不关闭自己
    if (!this.releaseEscapeLayer) {
      this.releaseEscapeLayer = pushEscapeLayer({
        name: 'drawer',
        active: () => this.hasAttr('visible') && topDrawer() === this && !hasVisibleModal(),
        handle: () => {
          if (this.hasAttr('no-esc-close')) return true
          this.requestClose('esc')
          return true
        },
      })
    }
    // previousFocus 只在模态语义下记录——no-mask 不抢焦点，关闭时也不得把焦点拉回（对齐 oas-modal.ts 先例）；
    // top-layer showModal 已抢走焦点，取设施记录的挂载前活跃元素（焦点归还原点）
    if (!this.hasAttr('no-mask')) {
      this.previousFocus = this.portalSession?.preOpenFocus ?? (document.activeElement as HTMLElement)
    }
    this.emit('open')
    syncStackZ()
    this.mask?.setAttribute('data-open', '')
    this.panel?.setAttribute('data-open', '')
    this.panel?.removeAttribute('data-swiping')
    this.panel?.style.removeProperty('transform')
    // no-mask（非模态）不抢焦点（对齐 modal no-mask 契约：交互留在页面其余部分）
    if (!this.hasAttr('no-mask')) this.focusInitial()
    this.emitOnAnimEnd(
      () => {
        this.emit('opened')
        this.emit('after-open')
      },
      () => this.isOpen,
    )
  }

  /** 关闭动画：派发 oas-close（含来源）、出栈（立即让位下层抽屉）、移除 data-open、动画结束后收尾 */
  private onCloseStart(): void {
    this.isOpen = false
    this.pendingInitialFocus = false
    this.initialFocusFallbackEl = null
    const source = this.pendingCloseSource
    this.pendingCloseSource = 'external'
    this.emit('close', { source })
    // 取消语义路径（取消按钮/遮罩/Esc）派发 oas-cancel，与确认关闭（oas-ok）区分；
    // ✕/手势/编程关闭不走取消语义（P1-17：oas-cancel 只在取消语义关闭时派发）
    if (source === 'cancel' || source === 'mask' || source === 'esc') this.emit('cancel', { source })
    // 关闭即出栈：Esc 逐层关与焦点陷阱立即让位下层抽屉（动画结束后不再重复出栈）
    popStack(this)
    syncStackZ()
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
    this.mask?.removeAttribute('data-open')
    this.panel?.removeAttribute('data-open')
    this.panel?.removeAttribute('data-swiping')
    this.panel?.style.removeProperty('transform')
    this.emitOnAnimEnd(
      () => this.onClosed(),
      () => !this.isOpen,
    )
  }

  /**
   * 焦点还原（dialog 焦点返回契约，与 oas-modal.ts restoreFocus 同口径）：
   * 优先宿主自身 `focus()`；触发元素是不可聚焦的自定义元素宿主（如 oas-button，宿主无
   * tabindex、focus() 为 no-op）时，退化到其 shadow 内第一个可见可聚焦控件——否则从这类
   * 组件打开抽屉再关闭（Esc/关闭钮），焦点会丢到 body（NVDA zh drawer 场景实抓）。
   */
  private restoreFocus(target: HTMLElement | null): void {
    if (!target) return
    target.focus()
    const landed = document.activeElement
    if (landed === target || (landed instanceof Node && target.contains(landed))) return
    this.firstVisibleFocusable(target.shadowRoot)?.focus()
  }

  /** shadow 内第一个真正可聚焦的控件：排除 disabled/hidden 属性与 CSS 隐藏（display:none 聚焦无效） */
  private firstVisibleFocusable(root: ShadowRoot | null): HTMLElement | null {
    if (!root) return null
    const candidates = root.querySelectorAll<HTMLElement>(
      'button:not([disabled]):not([hidden]), [href], input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), [tabindex]:not([tabindex="-1"]):not([hidden])',
    )
    for (const el of candidates) {
      if (el.offsetParent !== null || el.getClientRects().length > 0) return el
    }
    return null
  }

  /** 关闭动画完成：closed（兼容别名）+ after-close（规范名，对齐 alert/backdrop 的 after-* 家族）+ 滚动解锁 + 焦点归还 + destroy-on-close */
  private onClosed(): void {
    this.emit('closed')
    this.emit('after-close')
    // 关闭过渡已在 portal 内播完（会话保留至动画结束），此处回收：插槽节点还原宿主、宿主移除
    this.destroyPortal()
    this.clearViewportFit()
    this.releaseScrollLock?.()
    this.releaseScrollLock = null
    // 焦点归属守卫：焦点已在别处生效（上层浮层的陷阱/用户点击）且不在本层可达区域内 →
    // 尊重现状不归还（此时本层是被编程关闭的下层，归还反而抢上层焦点）；焦点在本层内或
    // body（本层刚隐藏失焦）→ 归还到打开前位置——关上层时 previousFocus 正是下层内/触发
    // 钮，即想要的落点。曾用「栈空且无模态」对称守卫——popStack 后 topDrawer() 已是下层，
    // 方向性反了。可达区判定用 isWithinDrawerTree（含 portal 宿主与插槽内容——portal 态
    // 插槽聚焦物理不在组件子树）。no-mask 从未记录 previousFocus，天然不归还。
    const ae = document.activeElement
    const focusOwnedElsewhere = !!ae && ae !== document.body && !this.isWithinDrawerTree(ae)
    if (!focusOwnedElsewhere) this.restoreFocus(this.previousFocus)
    this.previousFocus = null
    this.wasOpen = false
    if (this.hasAttr('destroy-on-close')) this.replaceChildren()
  }

  /** 取消在途动画的监听与兜底定时器（幂等；新一轮动画开始/断连时调用） */
  private clearPendingAnim(): void {
    const cleanup = this.pendingAnimCleanup
    this.pendingAnimCleanup = null
    cleanup?.()
  }

  /**
   * 动画结束监听：transitionend 或兜底计时（reduced-motion / 环境无过渡）二选一；
   * 新一轮动作先清理上一轮残留监听/定时器。
   */
  private emitOnAnimEnd(cb: () => void, guard: () => boolean): void {
    const panel = this.panel
    const seq = ++this.animSeq
    this.clearPendingAnim()
    if (!panel) {
      if (guard()) cb()
      return
    }
    let done = false
    const cleanup = (): void => {
      clearTimeout(timer)
      panel.removeEventListener('transitionend', onEnd)
      if (this.pendingAnimCleanup === cleanup) this.pendingAnimCleanup = null
    }
    const finish = (): void => {
      if (done) return
      done = true
      cleanup()
      if (seq !== this.animSeq) return
      if (guard()) cb()
    }
    const onEnd = (e: Event): void => {
      // 只认面板自身的过渡（子元素过渡不早触发 opened/closed）
      if (e.target !== panel) return
      finish()
    }
    const timer = setTimeout(finish, this.animFallbackMs(panel))
    panel.addEventListener('transitionend', onEnd)
    this.pendingAnimCleanup = cleanup
  }

  /** 动画时长（reduced-motion 降级为 0） */
  private animMs(): number {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 200
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200
  }

  /**
   * 动画兜底计时（ms）：读取面板 computed `transition-duration` 多段最大值 + 60ms 余量，
   * 使宿主经 `--oas-transition-base` 自定义更长过渡时兜底不早于真实 `transitionend`；
   * 无 `getComputedStyle` / 空串 / 全 0s / 任一段解析失败时回退 `animMs() + 60`。
   */
  private animFallbackMs(el: HTMLElement): number {
    const fallback = this.animMs() + 60
    if (typeof getComputedStyle !== 'function') return fallback
    try {
      const raw = getComputedStyle(el).transitionDuration
      if (typeof raw !== 'string' || raw.trim() === '') return fallback
      let maxMs = 0
      for (const part of raw.split(',')) {
        const m = /^\s*(\d*\.?\d+)\s*(ms|s)\s*$/i.exec(part)
        if (!m) return fallback
        const value = Number.parseFloat(m[1]!)
        if (!Number.isFinite(value)) return fallback
        const ms = m[2]!.toLowerCase() === 's' ? value * 1000 : value
        if (ms > maxMs) maxMs = ms
      }
      return maxMs > 0 ? maxMs + 60 : fallback
    } catch {
      return fallback
    }
  }

  /** 初始焦点：initial-focus 选择器（面板内优先，其次 light DOM）命中则聚焦，否则回退 ✕/首个可聚焦 */
  private focusInitial(): void {
    const panel = this.panel
    const sel = this.getAttr('initial-focus')
    let target: HTMLElement | null = null
    if (sel) {
      // portal 态：light DOM 兜底查询走宿主元素（桥接插槽内容在 portal 宿主 light DOM）
      const inPanel = panel?.querySelector<HTMLElement>(sel)
      target =
        inPanel ??
        this.querySelector<HTMLElement>(sel) ??
        this.portalSession?.host.querySelector<HTMLElement>(sel) ??
        null
    }
    this.pendingInitialFocus = !!sel && !target
    if (!target && this.closeBtn && !this.closeBtn.hidden) target = this.closeBtn
    if (!target) target = this.getFocusables()[0] ?? null
    target?.focus()
    // 记录实际获得焦点的回退控件（深活动元素）：后续异步补入 initial-focus 目标时，
    // 仅当焦点仍在该回退控件（或 body/组件壳/宿主）才补焦；用户已 Tab 到其他控件则不抢焦
    this.initialFocusFallbackEl = this.pendingInitialFocus ? this.resolveDeepActiveElement() : null
  }

  // ===== 焦点陷阱（P3，复用 modal 同构） =====

  /**
   * 抽屉内可聚焦元素（按 DOM 顺序）：穿透 `<slot>.assignedNodes()` 收集插槽内控件
   * （插槽按钮须进入 Tab 陷阱圈，否则焦点从插槽项 Tab 时因 active 判定失位漏出 body）；
   * 祖先带 hidden / display:none（如 no-footer 隐藏的内置按钮区）时整棵子树剔除——
   * 不可见控件不得占据陷阱圈的首末位（否则循环边界分支失效致焦点漏出对话框）。
   */
  private getFocusables(): HTMLElement[] {
    const panel = this.panel
    if (!panel) return []
    const out: HTMLElement[] = []
    const walk = (node: Node, hiddenAncestor: boolean): void => {
      if (node instanceof HTMLSlotElement) {
        const hidden = hiddenAncestor || node.hidden === true
        for (const n of node.assignedNodes()) walk(n, hidden)
        return
      }
      if (node instanceof ShadowRoot) {
        for (const c of node.children) walk(c, hiddenAncestor)
        return
      }
      if (!(node instanceof HTMLElement)) return
      const hidden = hiddenAncestor || node.hidden === true || this.isDisplayNone(node)
      if (!hidden && this.isFocusableEl(node)) out.push(node)
      if (node.shadowRoot) walk(node.shadowRoot, hidden)
      for (const c of node.children) walk(c, hidden)
    }
    walk(panel, false)
    return out
  }

  /** 元素（及其祖先链上游由调用方累计）是否 display:none——happy-dom 等环境解析不出时按可见处理 */
  private isDisplayNone(el: HTMLElement): boolean {
    return typeof getComputedStyle === 'function' && getComputedStyle(el).display === 'none'
  }

  /** 元素自身是否可聚焦（焦点陷阱候选；祖先级 hidden/display:none 由 getFocusables 遍历时累计剔除） */
  private isFocusableEl(el: HTMLElement): boolean {
    return el.matches(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
  }

  /** 解析当前真实聚焦元素（happy-dom 把 shadow 焦点重定向为宿主，需回退 shadowRoot.activeElement） */
  private resolveActive(): HTMLElement | null {
    const ae = document.activeElement
    if (!ae) return null
    // 陷阱圈收集的是穿透嵌套 shadow 的内层原生控件（如 oas-button 的内层按钮）：焦点落在
    // 嵌套自定义元素内时 document.activeElement 是宿主——继续向下解析到真实焦点控件，
    // 首末位比较才成立（否则 Tab/Shift+Tab 在圈边界的拦截失效，焦点漏出对话框）
    const descend = (el: HTMLElement): HTMLElement => {
      let cur = el
      while (cur.shadowRoot?.activeElement) cur = cur.shadowRoot.activeElement as HTMLElement
      return cur
    }
    if (this.panel?.contains(ae)) return descend(ae as HTMLElement)
    // portal 态：插槽内容聚焦在宿主 light DOM（不是 panel 的 DOM 子代）——按可达区域识别；
    // 焦点在宿主 shadow 内时浏览器把 activeElement 重定向为宿主 div，须翻出真实聚焦元素
    //（否则陷阱圈的首末位比较永不相等，边界拦截失效致焦点漏出对话框）
    const portalHost = this.portalSession?.host
    if (portalHost?.contains(ae)) {
      return descend(
        ae === portalHost
          ? ((portalHost.shadowRoot?.activeElement as HTMLElement) ?? (ae as HTMLElement))
          : (ae as HTMLElement),
      )
    }
    // inline 模式：插槽内容是宿主元素的 light DOM 子节点（不在 panel 子树）——同样识别并向下解析
    if (this.contains(ae)) return descend(ae as HTMLElement)
    if (ae === this) {
      const inner = this.shadow.activeElement as HTMLElement | null
      return inner ? descend(inner) : null
    }
    return null
  }

  /** 焦点是否落在抽屉可达区域（shadow 内，或 slot 分配的 light DOM 树，穿透嵌套 shadow） */
  private isWithinDrawerTree(node: Node | null): boolean {
    // portal 态：slot 分配的 light DOM 桥接在宿主元素（portal 宿主）内——向上爬链不会经过
    // 组件元素，需把 portal 宿主一并视为可达区域（否则插槽内控件聚焦被误判逃逸拉回）
    const portalHost = this.portalSession?.host ?? null
    while (node) {
      if (node === this || node === this.shadow || node === portalHost) return true
      if (node instanceof ShadowRoot) node = node.host
      else node = node.parentNode
    }
    return false
  }

  /** Tab/Shift+Tab 圈内循环；仅栈顶抽屉接管；无聚焦元素时不拦截 */
  private trapFocus(e: KeyboardEvent): void {
    if (!this.isOpen) return
    if (topDrawer() !== this) return
    if (this.hasAttr('no-focus-trap')) return
    // no-mask（非模态）：页面可点可见时不圈禁 Tab（对齐 modal no-mask 既有契约与 dialog.show() 语义）
    if (this.hasAttr('no-mask')) return
    const focusables = this.getFocusables()
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = this.resolveActive()
    if (active == null && !this.isWithinDrawerTree(document.activeElement)) {
      e.preventDefault()
      first.focus()
      return
    }
    if (active && e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
      return
    }
    if (active && !e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  // ===== resizable（P12，参照 sidebar resizable 同构：rail 拖拽 + 方向键） =====

  private railDragging = false
  private railStart = 0
  private railStartDim = 0

  private resizeMinPx(): number {
    return Number(this.getAttr('resize-min', '160')) || 160
  }
  private resizeMaxPx(): number {
    return Number(this.getAttr('resize-max', '1000')) || 1000
  }

  private startRailDrag(e: PointerEvent): void {
    if (!this.hasAttr('resizable') || !this.isOpen) return
    if (e.button !== 0 && e.pointerType !== 'touch') return
    e.preventDefault()
    this.railDragging = true
    this.railStart = this.isHorizontal() ? e.clientX : e.clientY
    this.railStartDim = this.currentDimensionPx()
    this.panel?.setAttribute('data-resizing', '')
    document.addEventListener('pointermove', this.onRailDrag)
    document.addEventListener('pointerup', this.endRailDrag, { once: true })
    // 触摸被系统抢占只有 pointercancel（无 pointerup）：cancel 复用 endRailDrag 收尾
    // （保留当前尺寸 + 摘 data-resizing + 派发 oas-resize），并成对摘除 pointerup 一次性监听
    document.addEventListener('pointercancel', this.endRailDrag)
  }

  private onRailDrag = (e: PointerEvent): void => {
    if (!this.railDragging) return
    // 自由边朝向：left→右拖变宽(+)、right→左拖变宽(-)、top→下拖变高(+)、bottom→上拖变高(-)
    let delta: number
    const p = this.resolvedPlacement()
    if (p === 'left') delta = e.clientX - this.railStart
    else if (p === 'right') delta = this.railStart - e.clientX
    else if (p === 'top') delta = e.clientY - this.railStart
    else delta = this.railStart - e.clientY
    this.setDimensionPx(this.railStartDim + delta)
  }

  private endRailDrag = (): void => {
    if (!this.railDragging) return
    this.railDragging = false
    this.panel?.removeAttribute('data-resizing')
    document.removeEventListener('pointermove', this.onRailDrag)
    // 成对摘除：cancel 触发时 pointerup 的 once 监听残留（反之亦然）
    document.removeEventListener('pointerup', this.endRailDrag)
    document.removeEventListener('pointercancel', this.endRailDrag)
    this.emit('resize', { size: this.currentDimensionPx() })
  }

  /**
   * 当前主轴尺寸（px）：横向取宽、纵向取高；主轴属性优先（横向 width / 纵向 height），
   * 纵向回落 width（历史「width/size 纵向映射」通道，snap 吸附等存量场景依赖），
   * 再回落实际盒尺寸。
   */
  private currentDimensionPx(): number {
    const horizontal = this.isHorizontal()
    const fromAxis = parseInt(this.getAttr(horizontal ? 'width' : 'height'), 10)
    if (Number.isFinite(fromAxis) && fromAxis > 0) return fromAxis
    if (!horizontal) {
      const fromWidth = parseInt(this.getAttr('width'), 10)
      if (Number.isFinite(fromWidth) && fromWidth > 0) return fromWidth
    }
    const panel = this.panel
    if (!panel) return 320
    return horizontal ? panel.getBoundingClientRect().width : panel.getBoundingClientRect().height
  }

  /** 方向键微调（±8px；Home/End 跳 min/max），每次派发 oas-resize */
  private onRailKey(e: KeyboardEvent): void {
    if (!this.hasAttr('resizable')) return
    const horizontal = this.isHorizontal()
    const cur = this.currentDimensionPx()
    const step = 8
    let next: number | null = null
    if (horizontal) {
      if (e.key === 'ArrowRight') next = cur + step
      else if (e.key === 'ArrowLeft') next = cur - step
    } else {
      if (e.key === 'ArrowDown') next = cur + step
      else if (e.key === 'ArrowUp') next = cur - step
    }
    if (next === null && e.key === 'Home') next = this.resizeMinPx()
    if (next === null && e.key === 'End') next = this.resizeMaxPx()
    if (next === null) return
    e.preventDefault()
    this.setDimensionPx(next)
    this.emit('resize', { size: this.currentDimensionPx() })
  }

  private setDimensionPx(px: number): void {
    const clamped = Math.round(Math.min(this.resizeMaxPx(), Math.max(this.resizeMinPx(), px)))
    // 写回主轴对应属性：横向 width、纵向 height（P1-16 起纵向抽屉有显式 height 通道）
    this.setAttribute(this.isHorizontal() ? 'width' : 'height', `${clamped}px`)
  }

  // ===== mobile 手势（P7：swipe 关闭 + snap 吸附 + 拖拽把手） =====

  private swiping = false
  private swipeStartX = 0
  private swipeStartY = 0
  private swipeStartTime = 0
  private swipeMoved = 0

  private swipeEnabled(): boolean {
    if (this.hasAttr('swipeable')) return true
    return this.hasAttr('snap-points') && this.resolvedPlacement() === 'bottom'
  }

  private startSwipe(e: PointerEvent): void {
    if (!this.swipeEnabled() || !this.isOpen) return
    if (e.button !== 0 && e.pointerType !== 'touch') return
    // 把手/标题栏上的按钮点击不误触拖拽
    if ((e.target as Element | null)?.closest('button')) return
    e.preventDefault()
    this.swiping = true
    this.swipeStartX = e.clientX
    this.swipeStartY = e.clientY
    this.swipeStartTime = performance.now()
    this.swipeMoved = 0
    this.panel?.setAttribute('data-swiping', '')
    document.addEventListener('pointermove', this.onSwipeMove)
    document.addEventListener('pointerup', this.endSwipe, { once: true })
    // 触摸被系统手势抢占只有 pointercancel：走 cancelSwipe（回弹取消，不做阈值判定防误关）
    document.addEventListener('pointercancel', this.cancelSwipe)
  }

  private onSwipeMove = (e: PointerEvent): void => {
    if (!this.swiping || !this.panel) return
    const p = this.resolvedPlacement()
    // 关闭方向位移：bottom→下、top→上、left→右、right→左；反向拖拽钳制为 0
    let dx = 0
    let dy = 0
    if (p === 'bottom') dy = Math.max(0, e.clientY - this.swipeStartY)
    else if (p === 'top') dy = Math.max(0, this.swipeStartY - e.clientY)
    else if (p === 'left') dx = Math.max(0, e.clientX - this.swipeStartX)
    else if (p === 'right') dx = Math.max(0, this.swipeStartX - e.clientX)
    this.swipeMoved = Math.max(dx, dy)
    if (dy !== 0) this.panel.style.transform = `translateY(${dy}px)`
    if (dx !== 0) this.panel.style.transform = `translateX(${dx}px)`
  }

  private endSwipe = (): void => {
    if (!this.swiping) return
    this.swiping = false
    const panel = this.panel
    this.panel?.removeAttribute('data-swiping')
    document.removeEventListener('pointermove', this.onSwipeMove)
    // 成对摘除：pointerup 触发时 cancelSwipe 监听残留摘除
    document.removeEventListener('pointercancel', this.cancelSwipe)
    const moved = this.swipeMoved
    const dim = this.currentDimensionPx() || 320
    const dt = Math.max(1, performance.now() - this.swipeStartTime)
    const fast = moved > SWIPE_VELOCITY_MIN_DIST && moved / dt > SWIPE_VELOCITY
    if (moved > dim * SWIPE_CLOSE_RATIO || fast) {
      panel?.style.removeProperty('transform')
      this.requestClose('swipe')
      return
    }
    // 未达阈值：bottom/top 且有 snap-points → 吸附最近点；否则回弹（清 transform）
    panel?.style.removeProperty('transform')
    const p = this.resolvedPlacement()
    if ((p === 'bottom' || p === 'top') && this.hasAttr('snap-points')) this.snapToNearest(moved)
  }

  /** pointercancel（触摸被系统手势抢占）：回弹取消——不做阈值判定（防系统手势误关抽屉）、不吸附 */
  private cancelSwipe = (): void => {
    if (!this.swiping) return
    this.swiping = false
    this.panel?.removeAttribute('data-swiping')
    document.removeEventListener('pointermove', this.onSwipeMove)
    // 成对摘除：cancel 触发时 pointerup 的 once 监听残留摘除
    document.removeEventListener('pointerup', this.endSwipe)
    this.panel?.style.removeProperty('transform')
  }

  /** 解析吸附点：≤1 为视口比例，>1 为像素 */
  private snapPointsPx(): number[] {
    const raw = this.getAttr('snap-points')
    if (!raw) return []
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800
    const out: number[] = []
    for (const part of raw.split(',')) {
      const n = Number(part.trim())
      if (!Number.isFinite(n) || n <= 0) continue
      out.push(n <= 1 ? Math.round(n * vh) : Math.round(n))
    }
    return out.sort((a, b) => a - b)
  }

  /** 释放后吸附到距离目标高度最近的吸附点（目标 = 打开高度 - 关闭方向位移） */
  private snapToNearest(closedDist: number): void {
    const panel = this.panel
    const points = this.snapPointsPx()
    if (!panel || points.length === 0) return
    const current = this.currentDimensionPx() || points[points.length - 1]!
    const target = Math.max(points[0]!, current - closedDist)
    let nearest = points[0]!
    let best = Infinity
    for (const pt of points) {
      const d = Math.abs(pt - target)
      if (d < best) {
        best = d
        nearest = pt
      }
    }
    panel.style.height = `${nearest}px`
    this.emit('resize', { size: nearest })
  }

  // ===== portal / append-to（P11 + 缺省 portal="on"：共享 portal 设施——插槽桥接 + 上下文转发） =====

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退组件 shadow 原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 组件 light DOM 直接子节点观察器（幂等，重连后 update 重建）：
   * portal 态下组件子节点已桥接进 portal 宿主（组件自身 shadow 无默认 slot），宿主框架
   * 条件渲染（v-if 等）或宿主后续向组件壳 appendChild 时，经 update → ensurePortal 复用
   * 分支 bridgeSlots 补桥接进宿主；原位态（无 session）由原生 slot 投影，同样尝试一次
   * 迟到 initial-focus 补焦，保持两种承载形态行为一致。
   */
  private ensureLightChildObserver(): void {
    if (this.lightChildObserver || typeof MutationObserver !== 'function') return
    const observer = new MutationObserver(() => {
      if (this.portalSession) this.update()
      this.tryRestoreInitialFocus()
    })
    observer.observe(this, { childList: true })
    this.lightChildObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.lightChildObserver = null
    })
  }

  /** 解析当前深活动元素（沿 open shadowRoot.activeElement 下钻；shadow 焦点重定向为宿主时还原真实控件） */
  private resolveDeepActiveElement(): HTMLElement | null {
    let cur = document.activeElement as HTMLElement | null
    while (cur?.shadowRoot?.activeElement) cur = cur.shadowRoot.activeElement as HTMLElement
    return cur
  }

  /**
   * 是否需补焦迟到的 initial-focus 目标：
   * - 打开边沿未命中、仍处打开连接态才候选；关闭/断连/属性移除即清空待补焦状态。
   * - 仅当深活动元素仍是打开时记录的回退控件（或 body / 组件壳 / portal 宿主本身）才补焦；
   *   用户已 Tab / 点击到面板内其他具体控件时清除标记、不抢焦。
   */
  private shouldRestoreInitialFocus(): boolean {
    const inactive =
      !this.pendingInitialFocus || !this.hasAttr('visible') || !this.isConnected || !this.getAttr('initial-focus')
    if (inactive) {
      this.pendingInitialFocus = false
      this.initialFocusFallbackEl = null
      return false
    }
    const active = this.resolveDeepActiveElement()
    const onFallback =
      active == null ||
      active === document.body ||
      active === document.documentElement ||
      active === this ||
      active === this.portalSession?.host ||
      (this.initialFocusFallbackEl != null && active === this.initialFocusFallbackEl)
    if (!onFallback) {
      this.pendingInitialFocus = false
      this.initialFocusFallbackEl = null
    }
    return onFallback
  }

  /** 尝试补焦迟到的 initial-focus 目标（与 focusInitial 同查找序）：命中则聚焦并清空待补焦状态 */
  private tryRestoreInitialFocus(): void {
    if (!this.shouldRestoreInitialFocus()) return
    const sel = this.getAttr('initial-focus')
    const match =
      this.panel?.querySelector<HTMLElement>(sel) ??
      this.querySelector<HTMLElement>(sel) ??
      this.portalSession?.host.querySelector<HTMLElement>(sel) ??
      null
    if (!match) return
    this.pendingInitialFocus = false
    this.initialFocusFallbackEl = null
    match.focus()
  }

  /**
   * portal 会话同步（update 内、显隐边沿之前调用）：
   * - 未设 append-to 且 `portal="on"`（缺省）、组件直连 document：打开即挂入
   *   `resolveDefaultPortalTarget` 解析的 body 级（或全屏内）宿主；`portal="off"` / SSR /
   *   内嵌他组件 shadow（getRootNode() !== document）恒回退组件 shadow 原位。
   * - 显式 `append-to` 非空时优先于 `portal` 开关与默认目标；选择器未命中 / 目标不存在：
   *   还原原位。
   * - 已有会话且宿主落位未变：复用——刷新变量转发、补桥接（打开期间宿主侧新增的插槽
   *   内容）、校准宿主层级；幂等。
   * - 需要新建：把 .mask + .panel 装进层容器（单会话整体搬运，遮罩与面板同开同关相对序
   *   保留），经共享设施搬入目标内宿主 shadow。宿主 open shadow 注入同一份 STYLE 保样式
   *   作用域；`:scope > *` 桥接全部 light 子节点（含裸文本）——旧裸宿主只搬 mask/panel、
   *   不桥接 light 内容，默认/命名插槽全部 0×0 消失即此根因。inheritContext 开启继承排版
   *   上下文（direction/font/color）转发，嵌套主题与 RTL 随宿主链解析值进 portal；
   *   mirrorHostAttrs 镜像 STYLE 里全部 `:host([...])` 规则消费的宿主状态属性（本组件
   *   STYLE 逐项核对仅 hidden——placement/显隐等状态属性都在面板/遮罩节点上，随搬移保留）。
   * - 拒挂场景（SSR 渲染段 / 断连瞬间）：设施返回 null，destroyPortal 拆层容器还原。
   */
  private ensurePortal(): void {
    // 挂载目标解析：显式 append-to 非空时走共享协议（overlay-z 单一真源，显式目标优先、
    // 不受 portal="off" 影响，选择器未命中返回 null 立即拆回）；未设 append-to 时仅
    // visible + portalOn + 直连 document 取全屏感知默认目标（resolveDefaultPortalTarget），
    // 否则 null 恒原位（SSR / 内嵌他组件 shadow / portal="off"）。关闭态不挂 portal——
    // append-to 与 portal 只约束打开态的挂载目标。
    const sel = this.getAttr('append-to').trim()
    const hasExplicitTarget = sel !== ''
    const explicitTarget = hasExplicitTarget ? resolveOverlayPortalTarget(sel, this.hasAttr('visible')) : null
    const target = hasExplicitTarget
      ? explicitTarget
      : this.hasAttr('visible') && this.portalOn() && this.getRootNode() === document
        ? resolveDefaultPortalTarget(this)
        : null
    if (!target) {
      // 关闭动画中保留会话：关闭过渡在 portal 内播完（同帧拆会重置过渡致面板瞬消），
      // 动画结束回调（onClosed）再回收；断连由 disconnectedCallback 立即拆，不受此影响。
      // 关闭动画中重新 visible：下方复用分支直接续播，无需重建。
      // 保留条件 = visible 不在（本 update 即将关闭或关闭动画中——ensurePortal 先于显隐
      // 边沿执行，故用 wasOpen 判定）且曾打开。append-to 为空/选择器无效或开态切 portal="off"
      //（属性侧原因，visible 仍在）→ 立即拆：用户意图是退出/迁移 portal，即时还原组件 shadow。
      const closing = !this.hasAttr('visible') && this.wasOpen
      if (closing) return
      this.destroyPortal()
      return
    }
    // 生效后端与模态形态：no-mask 非模态走 popover="manual"（showPopover 进顶层但不 inert
    // 背景、不抢焦）；模态走 showModal()。仅在支持对应能力的环境启用，否则回退 portal
    const modalTopLayer = !this.hasAttr('no-mask')
    const wantBackend: 'portal' | 'top-layer' =
      this.hasAttr('top-layer') && isTopLayerDialogSupported(modalTopLayer) ? 'top-layer' : 'portal'
    if (this.portalSession) {
      const layerInHost = this.portalSession.host.shadowRoot?.contains(this.portalLayer)
      const sameTopLayerMode =
        wantBackend !== 'top-layer' || (this.portalSession.modalTopLayer ?? true) === modalTopLayer
      const sameTarget = this.portalSession.host.parentNode === target
      // 全屏切换竞争窗口（Firefox 退出全屏 resize 先于 fullscreenchange）：fullscreenElement 已翻转、
      // 宿主仍挂在旧全屏容器内。自动目标会话复用原会话，交由随后的 fullscreenchange 共享监听经
      // retarget 无损迁移（保宿主引用、面板状态与深焦点恢复），不在此 destroy + 重建。
      const pendingFsTransition =
        !hasExplicitTarget &&
        !sameTarget &&
        this.portalFsTracking &&
        getFullscreenElement(document) !== this.portalFsElement
      // 落位比对按 parentNode：默认目标在全屏元素即组件自身时为 owner.shadowRoot
      //（ShadowRoot 的 parentElement 为 null），跨 HTMLElement/ShadowRoot 均能正确复用；
      // 后端变化（开态动态切 top-layer / 回退）或模态形态变化（开态切 no-mask）时重建会话
      if (
        layerInHost &&
        this.portalSession.backend === wantBackend &&
        sameTopLayerMode &&
        (sameTarget || pendingFsTransition)
      ) {
        this.portalSession.forwardVars()
        this.portalSession.bridgeSlots()
        this.syncPortalZ()
        return
      }
      this.destroyPortal()
    }
    if (!this.isConnected) return
    const mask = this.mask
    const panel = this.panel
    if (!mask || !panel) return
    // 挂载重入守卫：mountOverlayPortal 末尾 bridgeSlots 把 light 子节点搬入宿主 → onHostMutation
    // → update → ensurePortal 再次进入；此时 this.portalSession 尚未赋值，复用判定不命中会走
    // 新建路径（双宿主 + 前一会话孤儿）。挂载中直接放行，外层调用完成后照常收尾。
    if (this.portalMounting) return
    this.portalMounting = true
    let session: OverlayPortalSession | null = null
    try {
      const layer = document.createElement('div')
      layer.className = 'drawer-layer'
      layer.append(mask, panel)
      this.shadow.appendChild(layer)
      this.portalLayer = layer
      session = mountOverlayPortal({
        component: 'drawer',
        style: STYLE,
        panel: layer,
        owner: this,
        backend: wantBackend,
        modalTopLayer,
        onCancel: () => {
          // 顶层宿主 cancel（Esc）：浏览器直接关闭已被设施阻止，交给既有 Esc 层栈同口径
          // 语义——仅栈顶抽屉且无可见模态响应、no-esc-close 消费但不关；Esc 键路径已先
          // 经 overlay-stack 关闭时 isOpen 已复位，此处自然 no-op（不双关）
          if (!this.isOpen || !this.hasAttr('visible')) return
          if (topDrawer() !== this || hasVisibleModal()) return
          if (this.hasAttr('no-esc-close')) return
          this.requestClose('esc')
        },
        // 未显式指定 append-to 时不透传 target：设施内部同样按 resolveDefaultPortalTarget(owner)
        // 落位，并把会话登记进 fullscreenchange 无损迁移账本（显式 append-to 尊重调用方不迁移）
        ...(explicitTarget ? { target: explicitTarget } : {}),
        slotSelector: ':scope > *',
        inheritContext: true,
        mirrorHostAttrs: ['hidden'],
        onHostMutation: () => this.update(),
      })
    } finally {
      this.portalMounting = false
    }
    if (!session) {
      // SSR 渲染段 / 断连瞬间的挂载请求被拒：层容器立即拆解还原，不留结构性偏差
      this.destroyPortal()
      return
    }
    this.portalSession = session
    if (explicitTarget) this.stopPortalFsTracking()
    else this.startPortalFsTracking(session.host)
    // 显式浮层层登记：宿主进层级账本（嵌套 shadow / 层级归属判定跨树可达），destroy 注销
    this.portalLayerRelease = registerOverlayLayer(session.host, this)
    this.syncPortalZ()
  }

  /** 影子感知包含判定：node 是否落在 portal 宿主内（含宿主 shadow 子树与桥接 light 节点） */
  private containsHostDeep(host: HTMLElement, node: Node | null): boolean {
    let cur: Node | null = node
    while (cur) {
      if (cur === host) return true
      cur = cur instanceof ShadowRoot ? cur.host : cur.parentNode
    }
    return false
  }

  /**
   * 自动目标会话存活期跟踪全屏元素翻转与宿主内焦点（destroy 成对摘除，零常驻监听）。
   * 挂 window 捕获阶段：无论 fullscreenchange 派发在 document（AT_TARGET 按注册序触发）还是
   * 全屏元素（冒泡），都先于 document 上的共享迁移监听执行，准确记录迁移前引擎吞焦状态。
   */
  private startPortalFsTracking(host: HTMLElement): void {
    if (this.portalFsTracking || typeof document === 'undefined' || typeof window === 'undefined') return
    this.portalFsElement = getFullscreenElement(document)
    this.portalFsHost = host
    this.lastPortalInnerFocus = null
    this.fsFocusRestoreNeeded = false
    this.fsRestoreInSubtree = false
    window.addEventListener('fullscreenchange', this.onPortalFullscreenChange, true)
    window.addEventListener('webkitfullscreenchange', this.onPortalFullscreenChange, true)
    host.addEventListener('focusin', this.onPortalHostFocusIn)
    this.observePortalFsParent(host.parentNode)
    this.portalFsTracking = true
  }

  private stopPortalFsTracking(): void {
    if (!this.portalFsTracking || typeof document === 'undefined' || typeof window === 'undefined') return
    window.removeEventListener('fullscreenchange', this.onPortalFullscreenChange, true)
    window.removeEventListener('webkitfullscreenchange', this.onPortalFullscreenChange, true)
    this.portalFsHost?.removeEventListener('focusin', this.onPortalHostFocusIn)
    this.portalFsParentObserver?.disconnect()
    this.portalFsParentObserver = null
    this.portalFsParent = null
    this.portalFsHost = null
    this.lastPortalInnerFocus = null
    this.fsFocusRestoreNeeded = false
    this.fsRestoreInSubtree = false
    this.portalFsTracking = false
    this.portalFsElement = null
  }

  /** 监听宿主当前父节点的直接子节点变化（仅在宿主自身被 retarget 搬移时触发，同级增删忽略） */
  private observePortalFsParent(parent: ParentNode | null): void {
    this.portalFsParent = parent
    if (typeof MutationObserver !== 'function') return
    if (!this.portalFsParentObserver) {
      this.portalFsParentObserver = new MutationObserver(this.onPortalFsParentMutation)
    }
    this.portalFsParentObserver.disconnect()
    if (parent) this.portalFsParentObserver.observe(parent, { childList: true })
  }

  /**
   * 全屏迁移落定后（fullscreenchange 微任务 + 宿主父节点搬移观察器双通道，覆盖同步与跨任务 retarget）：
   * 1. 宿主迁入/迁出全屏容器后重算背景 inert 豁免路径（同模态原位刷新豁免根，不重排栈序）——
   *    否则普通 portal 抽屉的宿主迁入原背景全屏容器时，容器残留 inert 会把整个抽屉屏蔽。
   * 2. 仅全屏切换涉及本浮层锚定（或确实发生宿主搬移）时才补焦，无关元素进出全屏不把焦点拉回屏外浮层；
   *    补焦仅限焦点仍处引擎接管态或落在本宿主内（外部/嵌套浮层真实控件已接管时不抢焦）。
   * 3. 确有后续搬移时保留标记至搬移落定；已到最终落位（搬移完成或无后续搬移）时，无论补焦成败
   *    （如目标已 disabled 不可聚焦）都清除标记解除记忆冻结，保证后续用户聚焦正常更新记忆。
   */
  private settlePortalAfterFullscreen(fromParentMove: boolean): void {
    if (!this.isOpen) return
    const session = this.portalSession
    if (!session) return
    if (this.releaseDrawerInert) {
      this.releaseDrawerInert = acquireModalInert(this, { getPortalHost: () => this.portalSession?.host ?? null })
    }
    if (!this.fsFocusRestoreNeeded) return
    if (!fromParentMove && !this.fsRestoreInSubtree) {
      this.fsFocusRestoreNeeded = false
      return
    }
    const target = this.lastPortalInnerFocus
    const host = session.host
    if (!target || !target.isConnected || !this.containsHostDeep(host, target)) {
      this.fsFocusRestoreNeeded = false
      return
    }
    // 宿主仍待迁往新全屏目标时，随后的 retarget 搬移仍可能重置焦点——保留标记至搬移落定
    const pendingMove = !this.getAttr('append-to').trim() && resolveDefaultPortalTarget(this) !== host.parentNode
    const settled = fromParentMove || !pendingMove
    const deep = this.resolveDeepActiveElement()
    if (deep === target) {
      if (settled) this.fsFocusRestoreNeeded = false
      return
    }
    const fsRaw = getFullscreenElement(document)
    const stillEngineOrHost =
      deep == null ||
      deep === document.body ||
      deep === document.documentElement ||
      deep === this ||
      deep === host ||
      (fsRaw != null && deep === fsRaw) ||
      this.containsHostDeep(host, deep)
    if (!stillEngineOrHost) {
      this.fsFocusRestoreNeeded = false
      return
    }
    target.focus({ preventScroll: true })
    if (settled) this.fsFocusRestoreNeeded = false
  }

  /**
   * 宿主层级跟随 mask 档位：宿主不传名义 z（挂载期协调对空 z 跳过），由 applyZ 重算后
   * 把 mask 的 z 值同步到宿主 inline——宿主 fixed + z 在根层叠上下文参与竞争（旧裸宿主
   * `z-index: 0` 锁死低层叠上下文，显式 z-index / 栈深档位全部失效即此根因）；多抽屉
   * 同开按各自宿主档位排序，与原位语义一致。关闭态清空：关闭态档位不泄漏进共享设施的
   * 层级账本（防「下拉宿主被关闭态抽屉档位永久抬高」的层序反转）。
   */
  private syncPortalZ(): void {
    const session = this.portalSession
    if (!session) return
    const z = this.hasAttr('visible') ? (this.mask?.style.zIndex ?? '') : ''
    session.host.style.zIndex = z
  }

  /**
   * portal 会话回收：设施按锚点把层容器还原回组件 shadow、插槽节点按原文档序还原到宿主
   * 元素、宿主移除无孤儿；随后拆解层容器，mask/panel 回模板原位（style 之后）——幂等。
   * 无会话可拆时（拒挂路径残留的层容器）同样兜底拆解还原。
   */
  private destroyPortal(): void {
    const session = this.portalSession
    this.portalSession = null
    this.portalLayer = null
    this.stopPortalFsTracking()
    this.portalLayerRelease?.()
    this.portalLayerRelease = null
    session?.destroy()
    const layer = this.shadow.querySelector<HTMLElement>('.drawer-layer')
    if (!layer) return
    const mask = layer.querySelector<HTMLElement>('.mask')
    const panel = layer.querySelector<HTMLElement>('.panel')
    if (mask) this.shadow.appendChild(mask)
    if (panel) this.shadow.appendChild(panel)
    layer.remove()
  }

  protected override update(): void {
    const panel = this.panel
    if (!panel) return
    // 子节点观察器幂等挂载（断连 cleanup 置 null 后，重连 update 重建）
    this.ensureLightChildObserver()
    const visible = this.hasAttr('visible')

    // portal / append-to 会话同步（会话同步先行，对齐移动抽屉先例）：开→整层落位宿主后再走
    // 打开边沿（聚焦/开合动画在 portal 内生效）；关→关闭过渡在 portal 内播完再于 onClosed
    // 拆会话还原。插在显隐边沿之前。
    this.ensurePortal()

    // 背景 inert 同步先于显隐边沿（关闭焦点还原要求背景已恢复可聚焦，对齐 modal 同款）
    this.syncDrawerInert()

    // 显隐边沿：只在状态翻转时驱动动画（增量同步避免重复触发）
    if (visible && !this.isOpen) this.onOpenStart()
    else if (!visible && this.isOpen) this.onCloseStart()

    panel.setAttribute('aria-hidden', String(!visible))
    // no-mask（非模态）：aria-modal=false（页面可交互时不向读屏谎报模态；对齐 dialog.show() 语义）
    panel.setAttribute('aria-modal', this.hasAttr('no-mask') ? 'false' : 'true')
    this.applyZ()
    // 可视带夹取的关闭过渡中跳过声明尺寸回写：保留夹取的 width/height 至 onClosed → clearViewportFit
    // 恢复，防四向抽屉关闭首帧宽度/高度瞬间塌缩
    if (!(this.vvApplied && !visible && this.wasOpen)) {
      this.applyDimension()
    }
    panel.setAttribute('data-placement', this.resolvedPlacement())

    // title 吸收：title 渲染进可见标题区后即从宿主移除——title 是原生全局属性，
    // 残留在宿主上会让整组件悬停弹出浏览器原生提示（与可见标题重复的视觉干扰）。
    // 状态机：属性在场（含空串）= 宿主意图（写入新值/空串清空）→ 更新缓存并移除；
    // 属性缺席 = 内部吸收后的常态（或宿主 removeAttribute，此时保持已渲染标题）。
    if (this.hasAttribute('title')) {
      const raw = this.getAttr('title', '')
      this.titleCache = raw === '' ? null : raw
      this.removeAttribute('title')
    }
    // title 双通道：slot 有真实内容时隐藏兜底 span（富内容优先），无则渲染 titleCache 文本
    if (this.titleSlot && this.titleFallback) {
      this.titleFallback.textContent = this.titleCache ?? ''
      this.titleFallback.hidden = this.hasSlotContent(this.titleSlot)
    }
    // 关闭按钮 aria-label / 隐藏
    if (this.closeBtn) {
      this.closeBtn.setAttribute('aria-label', this.t('drawer.close'))
      this.closeBtn.hidden = this.hasAttr('no-close-btn')
    }
    // 标题区可整体隐藏
    if (this.header) this.header.hidden = this.hasAttr('no-header')
    // 可访问名：有标题文本时 aria-labelledby 优先（label 属性作兜底）；无标题区或无标题文本时
    // 没有可引用的标题元素——移除 aria-labelledby（防指向 hidden 元素），改由 label 转发
    // aria-label 承担名称，避免 no-header 抽屉成为无名 dialog（no-mask + no-header 的
    // 动作面板场景需要宿主显式命名）。
    const label = this.getAttr('label', '')
    const hasTitle = this.hasAttr('no-header')
      ? false
      : !!this.titleCache?.trim() || (this.titleSlot ? this.hasSlotContent(this.titleSlot) : false)
    if (hasTitle) panel.setAttribute('aria-labelledby', 'oas-drawer-title')
    else panel.removeAttribute('aria-labelledby')
    if (label) panel.setAttribute('aria-label', label)
    else panel.removeAttribute('aria-label')

    // 确定/取消文案（ok-text/cancel-text 覆盖 locale）与 loading 态
    const loading = this.hasAttr('loading')
    if (this.skeleton) this.skeleton.hidden = !loading
    if (this.bodySlot) this.bodySlot.hidden = loading
    if (this.okBtn) {
      const okText = this.getAttr('ok-text') || this.t('drawer.ok')
      this.okBtn.setAttribute('aria-label', okText)
      this.okBtn.querySelector<HTMLElement>('.ok-label')!.textContent = okText
      const okLoading = this.hasAttr('ok-loading')
      const spinner = this.okBtn.querySelector<HTMLElement>('.spinner')
      if (spinner) spinner.hidden = !okLoading
      this.okBtn.disabled = loading || okLoading
      this.okBtn.setAttribute('aria-busy', String(okLoading))
    }
    if (this.cancelBtn) {
      const cancelText = this.getAttr('cancel-text') || this.t('drawer.cancel')
      this.cancelBtn.setAttribute('aria-label', cancelText)
      this.cancelBtn.textContent = cancelText
      this.cancelBtn.disabled = loading
    }
    // footer：no-footer 或 footer 插槽有内容时隐藏内置按钮组；无 footer 时整体隐藏
    const footerSlotUsed = this.footerSlot ? this.hasSlotContent(this.footerSlot) : false
    if (this.footerEl) this.footerEl.style.display = this.hasAttr('no-footer') ? 'none' : ''
    if (this.footerActions) this.footerActions.hidden = footerSlotUsed

    // header-actions 插槽：空时隐藏容器
    if (this.headerActions) {
      this.headerActions.hidden = this.headerActionsSlot ? !this.hasSlotContent(this.headerActionsSlot) : true
    }

    // resizable：rail 显隐 + aria（方向随 placement）
    if (this.rail) {
      const show = this.hasAttr('resizable') && this.isOpen
      this.rail.hidden = !show
      if (show) {
        this.rail.setAttribute('aria-orientation', this.isHorizontal() ? 'vertical' : 'horizontal')
        this.rail.setAttribute('aria-label', this.t('drawer.resize'))
      }
    }
    // swipeable/snap：拖拽把手显隐
    if (this.handle) this.handle.hidden = !this.swipeEnabled() || !this.isOpen

    // no-mask 无遮罩模式：遮罩不渲染（hidden 移出渲染树与命中测试；DOM 结构保持稳定，
    // 水合/portal 移动路径不受影响）
    if (this.mask) this.mask.hidden = this.hasAttr('no-mask')

    // visualViewport 可视带适配（浮层宿主表面适配 ③）：软键盘/捏合缩放时把遮罩与面板夹取进可视带
    this.syncViewportFit(visible)
    // 原位态（portal="off" / 内嵌 shadow）下 update 末尾同步尝试一次迟到 initial-focus 补焦
    if (!this.portalSession) this.tryRestoreInitialFocus()
  }
}
