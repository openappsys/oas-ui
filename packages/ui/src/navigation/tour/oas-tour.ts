import { OASElement } from '@oas-ui/core/oas-element'
import { resolveDirection } from '../../shared/direction.js'
import { lockBodyScroll, pushEscapeLayer } from '../../shared/overlay-stack.js'
import { acquireModalInert } from '../../shared/overlay-inert.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { registerOverlayLayer } from '../../shared/overlay-z.js'
import { computePosition, getViewportRect, type Placement } from '../../overlay/floating/index.js'

/** 弹层方位：12 向 + center（无目标/对话框模式居中） */
export type TourPlacement = Placement | 'center'

export interface TourMaskConfig {
  /** 遮罩颜色（token 或 CSS 色值） */
  color?: string
  /** 附加样式（如 opacity） */
  style?: string
}

/** 按钮透传属性表（kebab 属性名 → 值） */
export type TourButtonProps = Record<string, string>

export interface TourHint {
  /** 记忆键（dismissable 时写入 localStorage） */
  id?: string
  selector?: string
  /** 目标（属性 JSON 通道仅字符串；元素/函数走 steps property 的 target 字段形态） */
  title?: string
  description?: string
  placement?: Placement
  /** 关闭后持久化记忆（localStorage `oas-tour-hint-${id}`） */
  dismissable?: boolean
}

export interface TourStep {
  /** 目标选择器（attribute JSON 通道） */
  selector?: string
  /** 目标多形态：selector 字符串 / HTMLElement / 函数（property 通道，JSON 无法表达函数） */
  target?: string | HTMLElement | (() => HTMLElement | null)
  title?: string
  description?: string
  /** cover 封面图片 URL（富内容插槽 slot="cover" 优先于 cover 字段） */
  cover?: string
  placement?: TourPlacement
  /** step 级遮罩覆盖：false 关闭（非模态）/ { color, style } 定制 */
  mask?: boolean | TourMaskConfig
  type?: 'default' | 'primary'
  /** 高亮内边距（数字=padding，px）或 { padding, radius, offset }；
   *  offset 为高亮外扩间距（number = 四周同值 / [水平, 垂直] 双轴），与 padding 正交 */
  gap?: number | { padding?: number; radius?: number; offset?: number | [number, number] }
  /** popup / dialog（无目标居中对话框） */
  mode?: 'popup' | 'dialog'
  /** 等待目标出现（毫秒），超时按 skipMissingElement 决定跳过或 fallback */
  waitForElement?: number
  /** 目标缺失/等待超时：跳过该步骤（默认停在当前步骤） */
  skipMissingElement?: boolean
  /** 点击高亮区推进（交互式引导「点这里试试」） */
  advanceOnClick?: boolean
  /** 禁止高亮区交互（拦截层覆盖目标） */
  disabledInteraction?: boolean
  /** 高亮区可点击（拦截层隐藏，点击穿透目标） */
  targetAreaClickable?: boolean
  hidePrev?: boolean
  hideSkip?: boolean
  hideNext?: boolean
  nextButtonProps?: TourButtonProps
  prevButtonProps?: TourButtonProps
  skipButtonProps?: TourButtonProps
  finishButtonProps?: TourButtonProps
}

const STYLE = `
:host {
  display: none;
}
/* portal（append-to）模式：portal host 是普通 div、镜像的是 data-open 而非 open 属性，
   只认 [open] 会让 portal host 永隐（display:none → 内部全 0×0）——须同时认 data-open */
:host([open]),
:host([data-open]) {
  display: block;
}
:host([hidden]) {
  display: none;
}
:host([hints]) {
  display: block;
}

/* ===== 遮罩层（4 段围孔方案：上下左右条围出目标孔，孔内点击穿透到目标） ===== */
.overlay {
  position: fixed;
  inset: 0;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  display: none;
  pointer-events: none;
}
:host([open]) .overlay {
  display: block;
}
/* portal（append-to）模式：overlay 移入 portal host shadow 后，:host 变成 portal host，
   其无 open 属性导致 :host([open]) 不命中、整层永隐——由 ensurePortal 在 portal host 上
   镜像 open 态（data-open 属性）驱动显示，与 :host([open]) 规则互为两处作用域的分支 */
:host([data-open]) .overlay {
  display: block;
}
.mask-seg {
  position: fixed;
  background: var(--oas-tour-mask-color, var(--oas-color-overlay));
  pointer-events: auto;
  /* 与 .highlight 同参的位置过渡：步骤切换时遮罩孔与高亮框同步就位，避免短暂错位 */
  transition: top var(--oas-transition-base) var(--oas-ease-out),
    left var(--oas-transition-base) var(--oas-ease-out),
    width var(--oas-transition-base) var(--oas-ease-out),
    height var(--oas-transition-base) var(--oas-ease-out);
}
.highlight {
  position: fixed;
  box-sizing: border-box;
  border: 2px solid var(--oas-color-primary);
  border-radius: var(--oas-radius-md);
  pointer-events: none;
  transition: top var(--oas-transition-base) var(--oas-ease-out),
    left var(--oas-transition-base) var(--oas-ease-out),
    width var(--oas-transition-base) var(--oas-ease-out),
    height var(--oas-transition-base) var(--oas-ease-out);
}
.hl-interceptor {
  position: fixed;
  pointer-events: auto;
  background: transparent;
}

/* ===== 弹层 ===== */
.popup {
  position: fixed;
  z-index: 3;
  /* 弹层必须可交互（含按钮）：.overlay 是 pointer-events:none（点穿遮罩区走 mask-click 行为），
     弹层不补 auto 会继承 none → 整个弹窗点击透明、点击穿透到下层遮罩被误判外部点击而关闭 */
  pointer-events: auto;
  /* 定位待定：滚动把目标带进视口期间先不显示（避免按错位的目标位置闪现），
     scrollend 定位正确后才显示；无 transition（过渡会软化隐藏导致闪现） */
  opacity: 1;
  background: var(--oas-tour-popup-bg, var(--oas-color-bg));
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-lg);
  padding: var(--oas-space-4);
  min-width: 240px;
  max-width: min(360px, calc(100vw - 24px));
  font-family: inherit;
  color: var(--oas-color-text-primary);
  /* 磨砂玻璃接线（容器级 surface）：ring 合入原 outline:none 槽位（默认 transparent 等价无边） */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
}
.popup.oas-tour-pending {
  opacity: 0;
  pointer-events: none;
}
.popup[data-type='primary'] {
  background: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
}
.popup[data-type='primary'] .desc {
  color: var(--oas-color-text-on-primary);
  opacity: 0.85;
}
.popup[data-type='primary'] .step-count {
  color: var(--oas-color-text-on-primary);
  opacity: 0.85;
}
.popup[data-type='primary'] .btn {
  background: transparent;
  border-color: var(--oas-color-text-on-primary);
  color: var(--oas-color-text-on-primary);
}
.popup[data-type='primary'] .btn[part='next'] {
  background: var(--oas-color-text-on-primary);
  border-color: var(--oas-color-text-on-primary);
  color: var(--oas-color-primary);
}
.popup[data-type='primary'] .close {
  color: var(--oas-color-text-on-primary);
}
.popup[data-type='primary'] .bullet[aria-current='true'] {
  background: var(--oas-color-text-on-primary);
}
.popup[data-type='primary'] .progress {
  background: var(--oas-color-text-on-primary);
}

/* 进度条 */
.progress {
  height: 3px;
  width: 0;
  background: var(--oas-color-primary);
  border-radius: 2px;
  transition: width var(--oas-transition-base) var(--oas-ease-out);
}

/* 关闭按钮 */
.close {
  position: absolute;
  top: var(--oas-space-2);
  right: var(--oas-space-2);
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-tertiary, var(--oas-color-text-secondary));
  cursor: pointer;
  font-family: inherit;
  line-height: 1;
}
.close:hover {
  background: var(--oas-color-fill, var(--oas-color-bg-hover));
  color: var(--oas-color-text-primary);
}
.close svg {
  width: 14px;
  height: 14px;
  display: block;
}

/* cover 封面 */
.cover,
.cover-img {
  margin: calc(-1 * var(--oas-space-4)) calc(-1 * var(--oas-space-4)) var(--oas-space-3);
  border-radius: var(--oas-radius-md) var(--oas-radius-md) 0 0;
}
.cover-img {
  display: block;
  width: calc(100% + 2 * var(--oas-space-4));
  max-width: none;
  object-fit: cover;
}
/* hidden 属性会被本类 .cover-img{display:block} 作者级覆盖，需显式补回（与 card .cover-img[hidden]
   同款兜底：步骤无 cover 时 img.hidden=true，缺此规则弹层内渲染空 img 占位） */
.cover-img[hidden] {
  display: none;
}
.cover img {
  display: block;
  width: 100%;
}

.title {
  font-weight: 600;
  font-size: var(--oas-font-size-lg);
}
.desc {
  margin-top: var(--oas-space-2);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  line-height: 1.6;
  min-height: 1.2em;
}
.footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: var(--oas-space-4);
  flex-wrap: wrap;
  gap: var(--oas-space-2);
}
.step-count {
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.bullets {
  display: flex;
  gap: var(--oas-space-1);
  align-items: center;
}
.bullet {
  width: 6px;
  height: 6px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--oas-color-border);
  cursor: pointer;
  transition: background var(--oas-transition-base) var(--oas-ease-out);
}
.bullet:hover {
  background: var(--oas-color-text-secondary);
}
.bullet[aria-current='true'] {
  background: var(--oas-color-primary);
}
.actions {
  display: flex;
  gap: var(--oas-space-2);
}
/* actions 插槽包裹容器（如 <div slot="actions">）：<slot> 为 display:contents，
   包裹容器成为单个 flex 项，补 inline-flex + 同 .actions 的 gap 分隔内部按钮；
   文档侧作者样式优先级高于 ::slotted，消费方自定义布局不受影响 */
.actions ::slotted([slot='actions']) {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-2);
}
.btn {
  height: var(--oas-control-height-sm);
  padding: 0 var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-bg);
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
.btn:hover {
  border-color: var(--oas-color-primary);
  color: var(--oas-color-primary);
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn[part='next'] {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
}
.btn[part='next']:hover {
  border-color: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
  opacity: 0.9;
}

/* ===== 移动端触摸目标：coarse pointer 下关闭钮与步骤钮抬到 --oas-touch-target-min（默认 44px） ===== */
@media (pointer: coarse) {
  /* 关闭钮是固定 24px 方形小钮：整钮放大成 44px 触控方块（图标保持 14px 视觉尺寸） */
  .close {
    width: var(--oas-touch-target-min, 44px);
    height: var(--oas-touch-target-min, 44px);
  }
  /* 步骤钮（上一步/下一步/跳过等）最小高度抬升，固定 height 被 min-height 覆盖 */
  .btn {
    min-height: var(--oas-touch-target-min, 44px);
  }
}

/* 不再显示 */
.dont-show {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  margin-top: var(--oas-space-3);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  cursor: pointer;
}
.dont-show input {
  accent-color: var(--oas-color-primary);
}

/* 箭头：形状走 token（--oas-tour-arrow-width/height 默认 12px；--oas-tour-arrow-radius 默认 0），
   方块旋转 45°，底色随弹层（default 用弹层底、primary 用主色） */
.arrow {
  position: absolute;
  width: var(--oas-tour-arrow-width, 12px);
  height: var(--oas-tour-arrow-height, 12px);
  border-radius: var(--oas-tour-arrow-radius, 0);
  background: var(--oas-tour-popup-bg, var(--oas-color-bg));
  transform: rotate(45deg);
  pointer-events: none;
}
.popup[data-type='primary'] .arrow {
  background: var(--oas-color-primary);
}
.popup[data-placement^='bottom'] .arrow {
  top: calc(var(--oas-tour-arrow-height, 12px) / -2);
}
.popup[data-placement^='top'] .arrow {
  bottom: calc(var(--oas-tour-arrow-height, 12px) / -2);
}
.popup[data-placement^='left'] .arrow {
  right: calc(var(--oas-tour-arrow-width, 12px) / -2);
}
.popup[data-placement^='right'] .arrow {
  left: calc(var(--oas-tour-arrow-width, 12px) / -2);
}
/* 交叉轴：center 居中（既有视觉为「中心 -2px」偏移，分量换算保持）；start/end 靠侧，
   偏移走 --oas-tour-arrow-align-offset 默认 16px（命名取 align-offset 与 tooltip 统一） */
.popup[data-placement='top'] .arrow,
.popup[data-placement='bottom'] .arrow {
  left: calc(50% - var(--oas-tour-arrow-width, 12px) / 2 + 2px);
}
.popup[data-placement='top-start'] .arrow,
.popup[data-placement='bottom-start'] .arrow {
  left: var(--oas-tour-arrow-align-offset, 16px);
}
.popup[data-placement='top-end'] .arrow,
.popup[data-placement='bottom-end'] .arrow {
  right: var(--oas-tour-arrow-align-offset, 16px);
}
.popup[data-placement='left'] .arrow,
.popup[data-placement='right'] .arrow {
  top: calc(50% - var(--oas-tour-arrow-height, 12px) / 2 + 2px);
}
.popup[data-placement='left-start'] .arrow,
.popup[data-placement='right-start'] .arrow {
  top: var(--oas-tour-arrow-align-offset, 16px);
}
.popup[data-placement='left-end'] .arrow,
.popup[data-placement='right-end'] .arrow {
  bottom: var(--oas-tour-arrow-align-offset, 16px);
}
.popup[data-placement='center'] .arrow {
  display: none;
}

/* ===== hints 信标模式（常驻脉冲点） ===== */
.hints {
  display: none;
}
:host([hints]) .hints {
  display: block;
}
.beacon {
  position: fixed;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: var(--oas-color-primary);
  cursor: pointer;
  transform: translate(-50%, -50%);
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--oas-color-primary) 40%, transparent);
  animation: oas-tour-pulse 2s infinite;
}
.beacon::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: var(--oas-color-primary);
  opacity: 0.6;
}
@keyframes oas-tour-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--oas-color-primary) 45%, transparent);
  }
  70% {
    box-shadow: 0 0 0 12px transparent;
  }
  100% {
    box-shadow: 0 0 0 0 transparent;
  }
}
@media (prefers-reduced-motion: reduce) {
  .beacon {
    animation: none;
  }
  .highlight {
    transition: none;
  }
  .mask-seg {
    transition: none;
  }
}
.hint-popup {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  background: var(--oas-tour-popup-bg, var(--oas-color-bg));
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-lg);
  padding: var(--oas-space-3) var(--oas-space-4);
  min-width: 200px;
  max-width: 300px;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
.hint-title {
  font-weight: 600;
  font-size: var(--oas-font-size-base, var(--oas-font-size-md));
}
.hint-desc {
  margin-top: var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
  line-height: 1.5;
}
.hint-actions {
  margin-top: var(--oas-space-3);
  text-align: end;
}
`

/** localStorage 读写防御（SSR 无 localStorage / 隐私模式抛异常） */
function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 隐私模式/禁用存储：静默降级为不记忆 */
  }
}

export class OASTour extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'open',
      'current',
      'steps',
      'placement',
      'arrow',
      'arrow-point-at-center',
      'mask',
      'type',
      'gap',
      'keyboard',
      'show-close',
      'close-icon',
      'mask-click-behavior',
      'target-area-clickable',
      'disabled-interaction',
      'scroll-into-view-options',
      'scroll-padding',
      'auto-reposition',
      'progress-text',
      'show-progress',
      'show-bullets',
      'indicators',
      'hide-prev',
      'hide-skip',
      'hide-next',
      'hide-counter',
      'next-button-props',
      'prev-button-props',
      'skip-button-props',
      'finish-button-props',
      'advance-on-click',
      'mode',
      'lock-scroll',
      'close-on-press-escape',
      'wait-for-element',
      'skip-missing-element',
      'z-index',
      'append-to',
      'portal',
      'dont-show-again',
      'storage-key',
      'persist',
      'typewriter',
      'typewriter-speed',
      'hints',
      // 模态背景 inert 屏蔽开关（缺省 on；off 回退不改背景；仅 dialog 步骤施加）
      'inert-background',
    ]
  }

  private _steps: TourStep[] = []
  /** property 通道：raw 步骤对象（可含函数/元素 target）；优先于 attribute JSON */
  private _stepsRaw: TourStep[] | null = null
  private currentIndex = 0
  private highlight: HTMLElement | null = null
  private popup: HTMLElement | null = null
  private overlay: HTMLElement | null = null
  private interceptor: HTMLElement | null = null
  private maskSegs: HTMLElement[] = []
  private hintsEl: HTMLElement | null = null
  private hintPopupEl: HTMLElement | null = null
  private typewriterTimer: ReturnType<typeof setInterval> | null = null
  /** 当前打字机内容标识（步骤 + 速率 + 文案）：同标识的无关 update 不清空重打 */
  private typewriterKey = ''
  private waitTimer: ReturnType<typeof setTimeout> | null = null
  private followRaf = 0
  private followOpen = false
  private prevOpen: boolean | null = null
  /** 当前高亮的步骤 index（生命周期事件去重：仅 index 变化时派发 highlight-start/end） */
  private hlIndex = -1
  /** dont-show-again 勾选态 */
  private dontShowChecked = false
  /** persist 是否已恢复过（防重复恢复） */
  private persistRestored = false
  /** 共享 portal 会话（overlay 为 panel；hints / hint-popup 多 fixed 节点随迁同宿主） */
  private portalSession: OverlayPortalSession | null = null
  /** 当前会话挂载时使用的显式 append-to 目标；null 表示自动目标会话（参与全屏无损迁移） */
  private portalExplicitTarget: HTMLElement | null = null
  /** portal 挂载中重入守卫：会话内桥接插槽节点触发 slotchange → update → ensurePortal */
  private portalSyncing = false
  /** portal 期间监听组件 light DOM 直接子节点增删，及时桥接新增命名插槽（关闭/原位零开销） */
  private slotBridgeObserver: MutationObserver | null = null
  /** 显式层级账本注销句柄（挂载入账宿主、销毁注销） */
  private releaseOverlayLayer: (() => void) | null = null
  /** hints 激活的 hint 下标（null = 无气泡） */
  private activeHint: number | null = null
  /** 打开时焦点元素（关闭后归还） */
  private prevFocused: HTMLElement | null = null
  /** advance-on-click 挂在目标上的 click 监听是否已绑定 */
  private advanceBound = false
  /** advance-on-click 实际挂载监听的元素引用（unbind 用记录值而非重新解析，防 goTo 改 current 后解绑错目标） */
  private advanceTarget: HTMLElement | null = null
  /** document keydown 监听是否已绑定（断开重连由 update 幂等重挂，参照 back-top 的 updateScrollTarget 守卫模式） */
  private keydownBound = false
  /** 共享滚动锁释放句柄（lock-scroll；幂等） */
  private releaseScrollLock: (() => void) | null = null
  /** 共享 Esc 层释放句柄（open 期间压栈） */
  private releaseEscapeLayer: (() => void) | null = null
  /** 模态背景 inert 句柄（dialog 步骤打开时获取、切步/关闭/切 off/断连时释放；幂等） */
  private releaseTourInert: (() => void) | null = null
  /** 施加 inert 时登记的 portal 宿主引用（宿主变化时重取句柄刷新豁免路径） */
  private inertPortalHost: HTMLElement | null = null

  /** inert-background 开关：缺省 on；显式 off 回退不改背景（浮层宿主表面适配 ②） */
  private inertBackgroundOn(): boolean {
    return this.getAttr('inert-background', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 当前步骤的模态形态：step.mode 优先于全局 mode 属性（对齐 resolvePlacement 同口径）。
   * 仅 dialog 步骤（居中弹层 + 全屏遮罩）屏蔽背景——popup 信标/气泡步骤保留目标与页面
   * 可交互语义，不施加 inert。
   */
  private currentStepMode(): string {
    const step = this._steps[this.currentIndex]
    return step?.mode ?? this.getAttr('mode', 'popup')
  }

  /**
   * 背景 inert 同步（update 内 open 解析后调用）：open + 已连接 + 开关 on + 当前步骤
   * mode === 'dialog' 时持有句柄；portal 宿主变化时刷新豁免根——共享层对同模态重复获取
   * 原位更新 `getPortalHost` 并作废旧句柄，不重排栈序（下层 tour 热拆 append-to 不得抢走
   * 上层栈顶）。切到非 dialog 步骤 / 关闭 / 切 off / 断连即时释放。
   * 断连态 update 重入（slotchange 复活路径）由 isConnected 门控只走释放分支，防被移除
   * 元素在微任务里重新屏蔽背景。
   */
  private syncTourInert(open: boolean): void {
    const want = open && this.isConnected && this.inertBackgroundOn() && this.currentStepMode() === 'dialog'
    const host = this.portalSession?.host ?? null
    if (want && (!this.releaseTourInert || this.inertPortalHost !== host)) {
      this.inertPortalHost = host
      this.releaseTourInert = acquireModalInert(this, { getPortalHost: () => this.portalSession?.host ?? null })
    } else if (!want && this.releaseTourInert) {
      this.releaseTourInert()
      this.releaseTourInert = null
      this.inertPortalHost = null
    }
  }

  /** 当前深焦点是否已落在 tour 浮层可达区域（先下钻嵌套 shadow 深焦点，再沿扁平父链上溯判定） */
  private isFocusWithinTour(): boolean {
    const portalHost = this.portalSession?.host ?? null
    // 闭合 shadow（mode:'closed'）宿主内：外部无法下钻 host.shadowRoot，而组件自身 getRootNode()
    // 可达该 ShadowRoot——焦点落在 tour 子树（含插槽 light DOM 控件）时其 activeElement 为 this 或其后代
    const root = this.getRootNode()
    const rootActive = root instanceof ShadowRoot ? root.activeElement : null
    if (rootActive && (rootActive === this || this.contains(rootActive))) return true
    // tour 嵌在其它组件 shadow 内时，document.activeElement 被重定向为外层 shadow host，
    // 须先下钻到真实深焦点，再沿扁平父链（assignedSlot → ShadowRoot.host → parentNode）上溯
    let deep: Element | null = document.activeElement
    while (deep?.shadowRoot?.activeElement) deep = deep.shadowRoot.activeElement
    let node: Node | null = deep
    while (node) {
      if (node === this || node === this.popup || node === portalHost) return true
      if (node instanceof Element && node.assignedSlot) {
        node = node.assignedSlot
        continue
      }
      node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null)
    }
    return false
  }

  override disconnectedCallback(): void {
    // 基类 onCleanup 一次性执行后会清空；断开时主动释放滚动锁与 Esc 层，重连后由 open 边沿重获
    this.restoreScrollLock()
    this.syncEscapeLayer(false)
    // 背景 inert 句柄随断连释放（与滚动锁/Esc 层同批；重连后由 update 的 dialog 步骤分支重获）
    this.syncTourInert(false)
    // 断连兜底销毁 portal（幂等）：拆会话还原 overlay/hints/hint-popup、注销层级账本、无孤儿宿主
    this.destroyPortal()
    // destroyPortal 还原插槽节点会触发 slotchange → update()（异步微任务）：断连态下各挂载
    // 分支由 isConnected 门控只走释放分支，此处再幂等释放一次兜底（防还原路径同步触发 update）
    this.restoreScrollLock()
    this.syncEscapeLayer(false)
    this.syncTourInert(false)
    // 重连后 update 重挂的 keydown/滚动跟随监听不再有 cleanup 兜底，组件自身幂等再摘一次
    this.unbindKeydown()
    this.unbindFollow()
    // 挂起的等待/打字机计时器与 advance 监听：断开即清，防回调在断开后重新挂监听
    this.clearTypewriter()
    this.typewriterKey = ''
    if (this.waitTimer) {
      clearTimeout(this.waitTimer)
      this.waitTimer = null
    }
    this.advanceTarget?.removeEventListener('click', this.onAdvance)
    this.advanceTarget = null
    super.disconnectedCallback()
  }

  /** Vue/React 会把 steps 识别为实例属性走 property 赋值；字符串反射到 attribute 统一解析链路 */
  get steps(): TourStep[] | string {
    if (this._stepsRaw) return this._stepsRaw
    return this._steps
  }
  set steps(value: TourStep[] | string) {
    if (typeof value === 'string') {
      this._stepsRaw = null
      this.setAttribute('steps', value)
      return
    }
    // property 对象通道：保留函数/元素 target（JSON.stringify 会丢，故不反射）
    this._stepsRaw = Array.isArray(value) ? value : null
    this.update()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="overlay" part="overlay">
        <div class="mask-seg mask-top" part="mask-top" data-mask-seg="top"></div>
        <div class="mask-seg mask-bottom" part="mask-bottom" data-mask-seg="bottom"></div>
        <div class="mask-seg mask-left" part="mask-left" data-mask-seg="left"></div>
        <div class="mask-seg mask-right" part="mask-right" data-mask-seg="right"></div>
        <div class="highlight" part="highlight" aria-hidden="true"></div>
        <div class="hl-interceptor" part="highlight-interceptor" aria-hidden="true"></div>
        <div class="popup" part="popup" role="dialog" aria-modal="true" tabindex="-1">
          <div class="progress" part="progress" aria-hidden="true"></div>
          <button class="close" part="close" type="button"></button>
          <div class="cover" part="cover"><slot name="cover"></slot></div>
          <img class="cover-img" part="cover-img" alt="" hidden />
          <div class="title" part="title"></div>
          <div class="desc" part="desc"></div>
          <div class="footer">
            <div class="step-count" part="step-count"></div>
            <div class="bullets" part="bullets"></div>
            <slot name="indicators" part="indicators"></slot>
            <div class="actions" part="actions">
              <button class="btn" part="skip" type="button"></button>
              <button class="btn" part="prev" type="button"></button>
              <button class="btn" part="next" type="button"></button>
              <slot name="actions"></slot>
            </div>
          </div>
          <label class="dont-show" part="dont-show">
            <input type="checkbox" />
            <span class="dont-show-text"></span>
          </label>
          <span class="arrow" part="arrow" data-popper-arrow aria-hidden="true"></span>
        </div>
      </div>
      <div class="hints" part="hints"></div>
      <div class="hint-popup" part="hint-popup" hidden>
        <div class="hint-title"></div>
        <div class="hint-desc"></div>
        <div class="hint-actions">
          <button class="btn" part="hint-dismiss" type="button"></button>
        </div>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.overlay = this.shadow.querySelector('.overlay')
    this.highlight = this.shadow.querySelector('.highlight')
    this.popup = this.shadow.querySelector('.popup')
    this.interceptor = this.shadow.querySelector('.hl-interceptor')
    this.maskSegs = [...this.shadow.querySelectorAll<HTMLElement>('.mask-seg')]
    this.hintsEl = this.shadow.querySelector('.hints')
    this.hintPopupEl = this.shadow.querySelector('.hint-popup')
    this.shadow.querySelector('[part="next"]')?.addEventListener('click', () => this.next())
    this.shadow.querySelector('[part="prev"]')?.addEventListener('click', () => this.prev())
    this.shadow.querySelector('[part="skip"]')?.addEventListener('click', () => this.skip())
    this.shadow.querySelector('[part="close"]')?.addEventListener('click', () => this.close())
    this.shadow.querySelector('[part="bullets"]')?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[part="bullet"]') as HTMLButtonElement | null
      if (b) this.goTo(Number(b.dataset.index))
    })
    this.shadow.querySelector('[part="dont-show"] input')?.addEventListener('change', (e) => {
      this.dontShowChecked = (e.target as HTMLInputElement).checked
    })
    this.shadow.querySelector('[part="hint-dismiss"]')?.addEventListener('click', () => this.dismissHint())
    // 遮罩点击行为：四段遮罩共用 handler
    for (const seg of this.maskSegs) {
      seg.addEventListener('click', () => this.onMaskClick())
    }
    // 高亮拦截层：advance-on-click 时点击推进（interceptor 是默认显示层）
    this.interceptor?.addEventListener('click', () => {
      if (this.hasAttr('advance-on-click')) this.next()
    })
    // 命名插槽内容变化（宿主动态塞入/移除 slot 内容）→ 增量同步显隐
    for (const s of this.shadow.querySelectorAll<HTMLSlotElement>('slot')) {
      s.addEventListener('slotchange', () => this.update())
    }
    this.onCleanup(() => {
      this.clearTypewriter()
      this.typewriterKey = ''
      if (this.waitTimer) clearTimeout(this.waitTimer)
      this.unbindFollow()
      this.destroyPortal()
      this.restoreScrollLock()
      this.syncEscapeLayer(false)
      this.unbindAdvance()
      this.unbindKeydown()
    })
  }

  /** 键盘：Esc 取消 + ←/→ 推进（可开关）。幂等重挂：首次 render 后断开重连
   *  由 update() 每次调用本方法恢复（参照 back-top updateScrollTarget 的守卫模式）。
   *  isConnected 门控：断连态（destroyPortal 还原插槽 → slotchange → update 的微任务）
   *  不挂文档级监听——否则留下幽灵 keydown 监听继续推进已脱离实例；重连由 update() 幂等补挂 */
  private bindKeydown(): void {
    if (!this.isConnected || this.keydownBound) return
    this.keydownBound = true
    document.addEventListener('keydown', this.onKey)
    this.onCleanup(() => this.unbindKeydown())
  }

  private unbindKeydown(): void {
    if (!this.keydownBound) return
    this.keydownBound = false
    document.removeEventListener('keydown', this.onKey)
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.hasAttr('open')) return
    // Esc 由共享层栈接管（LIFO，避免一次 Esc 连带关闭 modal/drawer 等更上层）
    if (e.key === 'ArrowRight' && this.getAttr('keyboard', 'true') !== 'false') {
      e.preventDefault()
      this.next()
    } else if (e.key === 'ArrowLeft' && this.getAttr('keyboard', 'true') !== 'false') {
      e.preventDefault()
      this.prev()
    }
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（overlay 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.overlay')) return false
    this.bind()
    return true
  }

  private parseSteps(): void {
    if (this._stepsRaw) {
      this._steps = this._stepsRaw.filter((s) => s && (typeof s.title === 'string' || s.target || s.selector))
      return
    }
    try {
      const parsed = JSON.parse(this.getAttr('steps', '[]'))
      this._steps = Array.isArray(parsed)
        ? parsed.filter((s): s is TourStep => s && (typeof s.selector === 'string' || typeof s.title === 'string'))
        : []
    } catch {
      this._steps = []
    }
  }

  /** 目标解析多形态：函数 > 元素 > selector 字符串 */
  private resolveTarget(step: TourStep): HTMLElement | null {
    const t = step.target
    if (typeof t === 'function') {
      const el = t()
      return el instanceof HTMLElement ? el : null
    }
    if (t instanceof HTMLElement) return t
    const sel = step.selector ?? (typeof t === 'string' ? t : '')
    if (!sel) return null
    return document.querySelector<HTMLElement>(sel)
  }

  private next(): void {
    if (this.currentIndex >= this._steps.length - 1) {
      this.finish()
      return
    }
    this.goTo(this.currentIndex + 1)
  }

  private prev(): void {
    if (this.currentIndex <= 0) return
    this.goTo(this.currentIndex - 1)
  }

  /** 跳步统一入口：更新 current 属性 + 派发 oas-step + 增量同步 */
  private goTo(index: number): void {
    if (index < 0 || index > this._steps.length - 1) return
    this.currentIndex = index
    this.setAttribute('current', String(index))
    this.emit('step', {
      index,
      current: index,
      total: this._steps.length,
      next: index < this._steps.length - 1 ? index + 1 : null,
      prev: index > 0 ? index - 1 : null,
    })
    this.update()
  }

  private skip(): void {
    this.emit('skip', { index: this.currentIndex, total: this._steps.length })
    this.cancel('skip')
  }

  private close(): void {
    this.emit('close', { index: this.currentIndex, total: this._steps.length })
    this.cancel('close')
  }

  private finish(): void {
    this.emit('finish', { index: this.currentIndex, total: this._steps.length })
    this.maybeSaveDontShow()
    this.removeAttribute('open')
  }

  /** 取消统一入口：派发 oas-cancel + 可选「不再显示」记忆 + 关闭 */
  private cancel(source: 'skip' | 'esc' | 'close' | 'mask' | 'dont-show-again'): void {
    this.emit('cancel', { index: this.currentIndex, total: this._steps.length, source })
    this.maybeSaveDontShow()
    this.removeAttribute('open')
  }

  /** 遮罩点击行为：close / next / none */
  private onMaskClick(): void {
    const behavior = this.getAttr('mask-click-behavior', 'close')
    if (behavior === 'close') this.cancel('mask')
    else if (behavior === 'next') this.next()
    // none：忽略
  }

  private maybeSaveDontShow(): void {
    if (!this.hasAttr('dont-show-again') || !this.dontShowChecked) return
    safeSet(this.storageKeyValue(), '1')
  }

  private storageKeyValue(): string {
    return this.getAttr('storage-key', 'oas-tour-dismiss')
  }

  /** 引导打开前置校验：「不再显示」命中则拦截（派发 oas-dismiss 保持受控宿主知情） */
  private dismissedBefore(): boolean {
    if (!this.hasAttr('dont-show-again')) return false
    if (safeGet(this.storageKeyValue()) !== '1') return false
    this.emit('dismiss', {})
    return true
  }

  /** 锁滚动：打开时走共享计数锁（与 modal/drawer 共存），关闭/清理释放并恢复宿主原值。
   *  isConnected 门控：断连态（destroyPortal 还原插槽 → slotchange → update 的微任务）
   *  只走释放分支——否则断连瞬间复活滚动锁，body 永久锁死；重连由 update() 幂等补挂 */
  private applyScrollLock(open: boolean): void {
    const want = open && this.hasAttr('lock-scroll') && this.isConnected
    if (want) {
      if (!this.releaseScrollLock) this.releaseScrollLock = lockBodyScroll()
    } else {
      this.releaseScrollLock?.()
      this.releaseScrollLock = null
    }
  }
  private restoreScrollLock(): void {
    this.releaseScrollLock?.()
    this.releaseScrollLock = null
  }

  /** Esc 层压栈/退栈：open 期间才参与共享 LIFO 栈（关闭向下层让位）。
   *  isConnected 门控：断连态（destroyPortal 还原插槽 → slotchange → update 的微任务）
   *  不压栈——否则留下幽灵 Esc 层抢在可见浮层之前消费按键（吞键）；重连由 update() 幂等补挂 */
  private syncEscapeLayer(open: boolean): void {
    if (open && this.isConnected) {
      if (this.releaseEscapeLayer) return
      this.releaseEscapeLayer = pushEscapeLayer({
        name: 'tour',
        active: () => this.hasAttr('open'),
        handle: () => {
          if (this.getAttr('close-on-press-escape', 'true') === 'false') return true
          this.cancel('esc')
          return true
        },
      })
      return
    }
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  /**
   * append-to 挂载点：overlay 走共享 portal 会话宿主（STYLE 注入 + STYLE 引用变量按宿主
   * computed 转发 + 主题联动重转发 + 继承排版上下文转发 + 显式层级账本入账）。
   * tour 是「遮罩分段 + 高亮 + 弹层」多 fixed 节点结构：共享会话以 overlay 为 panel，
   * hints / hint-popup 两个同 shadow 的 fixed 节点随迁同一宿主（保持单宿主单会话，结构
   * 与显隐规则不变）；拆除时由 destroyPortal 一并还原。
   */
  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位（显式 append-to 优先） */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  private ensurePortal(): void {
    const sel = this.getAttr('append-to', '').trim()
    const hasExplicitTarget = sel !== ''
    // 显式 append-to 优先；未设 append-to 时仅「打开 + portalOn + 直连 document」挂自动目标宿主
    // （省略 target，走 resolveDefaultPortalTarget + 全屏自动迁移账本），否则回退原位
    const explicitTarget = hasExplicitTarget
      ? sel === 'body'
        ? document.body
        : (document.querySelector(sel) as HTMLElement | null)
      : null
    if (
      !this.overlay ||
      (hasExplicitTarget
        ? !explicitTarget
        : !this.hasAttr('open') || !this.portalOn() || this.getRootNode() !== document)
    ) {
      this.destroyPortal()
      return
    }
    if (this.portalSyncing) return // 挂载中重入（slotchange → update → ensurePortal）：等挂载完成
    const reusable =
      this.portalSession &&
      (explicitTarget
        ? this.portalExplicitTarget === explicitTarget && this.portalSession.host.parentNode === explicitTarget
        : this.portalExplicitTarget === null)
    if (reusable) {
      // 已挂会话：重跑变量转发（宿主局部变量 / 继承上下文 / mirrorHostAttrs 随 update 刷新）
      // + 增量桥接（宿主动态插入插槽节点后的同步）——复用分支不刷新会让开态动态改 hints /
      // 追加插槽内容静默失效
      this.portalSession!.forwardVars()
      this.portalSession!.bridgeSlots()
      return
    }
    this.destroyPortal()
    this.portalSyncing = true
    try {
      const session = mountOverlayPortal({
        component: 'tour',
        style: STYLE,
        panel: this.overlay,
        owner: this,
        ...(explicitTarget ? { target: explicitTarget } : {}),
        zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050))',
        slotSelector: '[slot="cover"], [slot="indicators"], [slot="actions"]',
        inheritContext: true,
        // hints 信标开关镜像：portal shadow 的 `:host([hints]) .hints` 显示规则前提
        mirrorHostAttrs: ['hints'],
      })
      if (!session) return
      this.portalSession = session
      this.portalExplicitTarget = explicitTarget
      // portal shadow 内 :host 是宿主 div，:host([open]) 不命中——镜像 open 态驱动 overlay 显示
      if (this.hasAttr('open')) session.host.setAttribute('data-open', '')
      // 通用约定给面板写 inline pointer-events:auto——overlay 容器的 CSS 语义是 none
      // （遮罩段/弹层各自恢复 auto，容器 auto 会吞掉高亮孔洞的穿透点击）
      this.overlay.style.pointerEvents = 'none'
      // hints / hint-popup 随迁同一宿主（共享会话只搬 panel=overlay，多 fixed 节点自行搬运）
      const root = session.host.shadowRoot
      if (this.hintsEl && root && !root.contains(this.hintsEl)) root.appendChild(this.hintsEl)
      if (this.hintPopupEl && root && !root.contains(this.hintPopupEl)) root.appendChild(this.hintPopupEl)
      this.releaseOverlayLayer = registerOverlayLayer(session.host, this)
      // portal 期间面板 slot 在宿主 shadow 内，组件 light DOM 新增命名插槽不会触发面板
      // slotchange——观察直接子节点增删仅做桥接，由桥接后的 slotchange 走既有一次 update，
      // 避免「观察器直调 update + slotchange 再 update」放大为多次完整重渲染
      if (typeof MutationObserver === 'function' && !this.slotBridgeObserver) {
        this.slotBridgeObserver = new MutationObserver(() => {
          this.portalSession?.bridgeSlots()
        })
        this.slotBridgeObserver.observe(this, { childList: true })
      }
    } finally {
      this.portalSyncing = false
    }
  }

  /** 命名插槽桥接由共享会话承担（slotSelector：cover / indicators / actions） */

  private destroyPortal(): void {
    this.slotBridgeObserver?.disconnect()
    this.slotBridgeObserver = null
    // 先摘引用：移回插槽节点会触发 slotchange → 重入 update → destroyPortal，重入直接短路
    const session = this.portalSession
    this.portalSession = null
    this.portalExplicitTarget = null
    this.releaseOverlayLayer?.()
    this.releaseOverlayLayer = null
    if (!session) return
    // overlay 之外的两个 fixed 节点（hints / hint-popup）由本方法自行还原——
    // 会话 destroy 只负责回滚 panel（overlay，按原父原位次插回）
    const root = session.host.shadowRoot
    for (const el of [this.hintsEl, this.hintPopupEl]) {
      if (el && root?.contains(el)) this.shadow.appendChild(el)
    }
    session.destroy()
  }

  /** 滚动/resize 重定位：capture 捕获容器滚动 + resize，rAF 节流。
   *  isConnected 门控：断连态（destroyPortal 还原插槽 → slotchange → update 的微任务）
   *  只走释放分支——不重挂 window 监听；重连由 update() 幂等补挂 */
  private syncFollow(open: boolean): void {
    if (typeof window === 'undefined') return
    const track = (open || this.hasAttr('hints')) && this.isConnected
    if (track && !this.followOpen) {
      this.followOpen = true
      window.addEventListener('scroll', this.onFollowScroll, { capture: true, passive: true })
      window.addEventListener('resize', this.onFollowScroll)
      // visualViewport 双事件：软键盘/捏合缩放推移可视带时窗口 scroll/resize 往往不触发
      window.visualViewport?.addEventListener?.('resize', this.onFollowScroll)
      window.visualViewport?.addEventListener?.('scroll', this.onFollowScroll)
      // scrollend：平滑滚动到目标结束后（不再有 scroll 事件）精确定位一次——
      // 长距离 smooth 滚动期间 scroll 事件的 rAF 定位可能跟不上/未触发，弹窗卡在错位处
      // （首次打开目标在视口外时尤为明显）。scrollend 只在滚动完全停止后派发一次，兜底纠偏。
      window.addEventListener('scrollend', this.onScrollEnd)
      this.onCleanup(() => {
        window.removeEventListener('scroll', this.onFollowScroll, { capture: true })
        window.removeEventListener('resize', this.onFollowScroll)
        window.removeEventListener('scrollend', this.onScrollEnd)
        window.visualViewport?.removeEventListener?.('resize', this.onFollowScroll)
        window.visualViewport?.removeEventListener?.('scroll', this.onFollowScroll)
      })
    } else if (!track && this.followOpen) {
      this.unbindFollow()
    }
  }

  private unbindFollow(): void {
    if (!this.followOpen) return
    this.followOpen = false
    window.removeEventListener('scroll', this.onFollowScroll, { capture: true })
    window.removeEventListener('resize', this.onFollowScroll)
    window.removeEventListener('scrollend', this.onScrollEnd)
    window.visualViewport?.removeEventListener?.('resize', this.onFollowScroll)
    window.visualViewport?.removeEventListener?.('scroll', this.onFollowScroll)
  }

  private onFollowScroll = (): void => {
    cancelAnimationFrame(this.followRaf)
    this.followRaf = requestAnimationFrame(() => {
      if (this.hasAttr('hints')) this.renderHints()
      if (this.hasAttr('open')) this.position()
    })
  }

  /** scrollend 兜底：平滑滚动停止后精确重定位并显示弹窗（滚动期间处于定位待定隐藏态） */
  private onScrollEnd = (): void => {
    cancelAnimationFrame(this.followRaf)
    if (this.hasAttr('open')) {
      this.position()
      this.popup?.classList.remove('oas-tour-pending')
    }
  }

  /** 目标是否需要滚动才能完整进入可视带（决定是否进入「定位待定」隐藏期，防按错位位置闪现）。
   *  边界走 getViewportRect（visualViewport 优先，含 offsetLeft/offsetTop）：软键盘/浏览器工具栏
   *  压缩或推移后的可见区域才算数。 */
  private targetNeedsScroll(target: HTMLElement): boolean {
    const r = target.getBoundingClientRect()
    const vp = getViewportRect()
    const bandLeft = vp.offsetLeft
    const bandTop = vp.offsetTop
    return r.top < bandTop || r.bottom > bandTop + vp.height || r.left < bandLeft || r.right > bandLeft + vp.width
  }

  /** advance-on-click：目标可交互时在目标上临时挂 click 推进监听 */
  private bindAdvance(target: HTMLElement | null): void {
    this.unbindAdvance()
    if (!target || !this.hasAttr('advance-on-click')) return
    const step = this._steps[this.currentIndex]
    if (step?.advanceOnClick === false) return
    if (step && this.getAttr('target-area-clickable', 'false') === 'false' && !step.targetAreaClickable) {
      // interceptor 显示时点击走 interceptor，无需挂目标
      return
    }
    target.addEventListener('click', this.onAdvance)
    // 记录实际绑定元素：unbind 用记录值解绑（goTo 已先改 current，重新解析会解绑错目标导致旧监听残留）
    this.advanceTarget = target
    this.advanceBound = true
  }
  private unbindAdvance(): void {
    if (!this.advanceBound) return
    this.advanceTarget?.removeEventListener('click', this.onAdvance)
    this.advanceTarget = null
    this.advanceBound = false
  }
  private onAdvance = (): void => {
    this.next()
  }

  private clearTypewriter(): void {
    if (this.typewriterTimer) {
      clearInterval(this.typewriterTimer)
      this.typewriterTimer = null
    }
  }

  /** 打字机动画：逐字渲染描述（typewriter 开关，typewriter-speed 控制速率）；同步骤同文案幂等 */
  private startTypewriter(text: string): void {
    const desc = this.popup?.querySelector<HTMLElement>('[part="desc"]')
    if (!desc) return
    // typewriter 是 opt-in 布尔属性：仅当属性在场且不为 'false' 时启用。用 `!== 'false'` 判定，
    // 故兜底值给 '' 即可（bare 写法 getAttribute 返回 ''，'' !== 'false' → 开）；给 'true' 会让
    // api:scan 把该属性默认值误标为 true（opt-in 的默认应为关）。
    const typewriterOn = this.hasAttr('typewriter') && this.getAttr('typewriter', '') !== 'false'
    const speed = Math.max(1, Number(this.getAttr('typewriter-speed', '20')) || 20)
    const key = `${this.currentIndex}|${typewriterOn ? speed : 0}|${text}`
    // 同一步骤同一描述的打字中/已完成状态，无关 update（如插槽桥接触发的 slotchange）不重打
    if (key === this.typewriterKey) return
    this.typewriterKey = key
    this.clearTypewriter()
    if (!typewriterOn) {
      desc.textContent = text
      return
    }
    let i = 0
    desc.textContent = ''
    this.typewriterTimer = setInterval(() => {
      i++
      desc.textContent = text.slice(0, i)
      if (i >= text.length) this.clearTypewriter()
    }, speed)
  }

  /** gap 解析：数字 → { padding }；JSON 对象 → { padding, radius, offsetH, offsetV } */
  private resolveGap(step: TourStep): {
    padding: number
    radius: string
    offsetH: number
    offsetV: number
  } {
    const raw = step.gap ?? this.getAttr('gap', '')
    let padding = 4
    let radius = 'var(--oas-radius-md)'
    let offsetH = 0
    let offsetV = 0
    // offset 双轴：number 四周同值 / [水平, 垂直] 数组
    const applyOffset = (o: unknown): void => {
      if (typeof o === 'number' && Number.isFinite(o)) {
        offsetH = o
        offsetV = o
      } else if (Array.isArray(o) && o.length >= 2) {
        offsetH = typeof o[0] === 'number' && Number.isFinite(o[0]) ? o[0] : 0
        offsetV = typeof o[1] === 'number' && Number.isFinite(o[1]) ? o[1] : 0
      }
    }
    if (typeof raw === 'number') padding = raw
    else if (typeof raw === 'string' && raw !== '') {
      const n = Number(raw)
      if (Number.isFinite(n)) padding = n
      else {
        try {
          const o = JSON.parse(raw)
          if (o && typeof o === 'object') {
            if (typeof o.padding === 'number') padding = o.padding
            if (typeof o.radius === 'number') radius = `${o.radius}px`
            else if (typeof o.radius === 'string') radius = o.radius
            if ('offset' in o) applyOffset((o as { offset?: unknown }).offset)
          }
        } catch {
          /* 非法 gap 回落默认 */
        }
      }
    } else if (raw && typeof raw === 'object') {
      const o = raw as {
        padding?: number
        radius?: number | string
        offset?: number | [number, number]
      }
      if (typeof o.padding === 'number') padding = o.padding
      if (typeof o.radius === 'number') radius = `${o.radius}px`
      else if (typeof o.radius === 'string') radius = o.radius
      if (o.offset !== undefined) applyOffset(o.offset)
    }
    return { padding, radius, offsetH, offsetV }
  }

  /** mask 解析：boolean 开关 + { color, style } 定制 */
  private resolveMask(step: TourStep): { show: boolean; color: string; style: string } {
    const raw = step.mask ?? this.getAttr('mask', 'true')
    let show = true
    let color = ''
    let style = ''
    if (typeof raw === 'boolean') show = raw
    else if (typeof raw === 'object' && raw) {
      show = true
      color = raw.color ?? ''
      style = raw.style ?? ''
    } else if (typeof raw === 'string') {
      if (raw === 'false') show = false
      else if (raw === 'true') show = true
      else {
        try {
          const o = JSON.parse(raw)
          if (o && typeof o === 'object') {
            show = true
            color = o.color ?? ''
            style = o.style ?? ''
          }
        } catch {
          show = raw !== 'false'
        }
      }
    }
    return { show, color, style }
  }

  /** placement 解析：step 优先 + center（dialog 模式或目标缺失） */
  private resolvePlacement(step: TourStep, hasTarget: boolean): TourPlacement {
    const mode = step.mode ?? this.getAttr('mode', 'popup')
    if (mode === 'dialog' || !hasTarget) return 'center'
    const p = step.placement ?? (this.getAttr('placement', 'bottom') as TourPlacement)
    return p
  }

  /** 按钮显隐 + props 透传。
   *  弹层内部件一律从 this.popup 查询：append-to portal 期间 popup 已移入 portal host shadow，
   *  this.shadow 查询会落空（曾缺陷：portal 后步骤推进时 syncButtons 等取 null 崩溃） */
  private syncButtons(step: TourStep): void {
    const popup = this.popup!
    const last = this.currentIndex >= this._steps.length - 1
    const hide = (part: 'prev' | 'skip' | 'next', stepFlag?: boolean): boolean =>
      stepFlag ?? this.hasAttr(`hide-${part}`)
    const setHidden = (part: 'prev' | 'skip' | 'next' | 'step-count', hidden: boolean): void => {
      const el = popup.querySelector<HTMLElement>(`[part="${part}"]`)
      if (el) el.style.display = hidden ? 'none' : ''
    }
    setHidden('prev', hide('prev', step.hidePrev))
    setHidden('skip', hide('skip', step.hideSkip))
    setHidden('next', hide('next', step.hideNext))
    setHidden('step-count', this.hasAttr('hide-counter'))
    const nextBtn = popup.querySelector<HTMLButtonElement>('[part="next"]')!
    nextBtn.textContent = last ? this.t('tour.finish') : this.t('tour.next')
    const prevBtn = popup.querySelector<HTMLButtonElement>('[part="prev"]')!
    prevBtn.textContent = this.t('tour.prev')
    prevBtn.disabled = this.currentIndex === 0
    const skipBtn = popup.querySelector<HTMLButtonElement>('[part="skip"]')!
    skipBtn.textContent = this.t('tour.skip')
    // 按钮 props 透传：全局 + step 级合并（step 优先）。
    // 末步 next 按钮即「完成」按钮，故末步叠加 finish props（global → step 覆盖其上）。
    const setBtnProps = (domPart: string, props: TourButtonProps): void => {
      const btn = popup.querySelector<HTMLElement>(`[part="${domPart}"]`)
      if (!btn) return
      for (const [k, v] of Object.entries(props)) {
        if (v === '') btn.setAttribute(k, '')
        else btn.setAttribute(k, v)
      }
    }
    const globalProps = (key: string): TourButtonProps => this.parseProps(this.getAttr(`${key}-button-props`, ''))
    setBtnProps('prev', { ...globalProps('prev'), ...step.prevButtonProps })
    setBtnProps('skip', { ...globalProps('skip'), ...step.skipButtonProps })
    setBtnProps(
      'next',
      last
        ? {
            ...globalProps('next'),
            ...step.nextButtonProps,
            ...globalProps('finish'),
            ...step.finishButtonProps,
          }
        : { ...globalProps('next'), ...step.nextButtonProps },
    )
    // 自定义动作区插槽：宿主塞入 slot="actions" 内容时隐藏整个内置按钮区
    const actionsSlot = popup.querySelector<HTMLSlotElement>('slot[name="actions"]')
    if (actionsSlot && actionsSlot.assignedNodes({ flatten: true }).length > 0) {
      setHidden('prev', true)
      setHidden('skip', true)
      setHidden('next', true)
    }
  }

  private parseProps(raw: string): TourButtonProps {
    if (!raw) return {}
    try {
      const o = JSON.parse(raw)
      return o && typeof o === 'object' ? o : {}
    } catch {
      return {}
    }
  }

  /** 步骤计数 / 进度文本模板 / 进度条 / 指示器（弹层内部件从 this.popup 查，portal 兼容） */
  private syncCounter(step: TourStep): void {
    const popup = this.popup!
    const total = this._steps.length
    const index = this.currentIndex
    const counter = popup.querySelector<HTMLElement>('[part="step-count"]')!
    const template = this.getAttr('progress-text', '')
    const indicators =
      step.mode === 'dialog' || this.getAttr('indicators', 'dots') === 'number' || template
        ? 'number'
        : this.getAttr('indicators', 'dots')
    if (template) {
      counter.textContent = template
        .replace(/\{\{current\}\}/g, String(index + 1))
        .replace(/\{\{total\}\}/g, String(total))
    } else if (indicators === 'number') {
      counter.textContent = `${index + 1} / ${total}`
    } else {
      counter.textContent = ''
    }
    // 进度条：show-progress 时宽度 = (current+1)/total
    const bar = popup.querySelector<HTMLElement>('[part="progress"]')!
    if (this.hasAttr('show-progress')) {
      bar.style.display = ''
      bar.style.width = `${((index + 1) / total) * 100}%`
    } else {
      bar.style.display = 'none'
    }
    // 圆点指示器（show-bullets）
    const bullets = popup.querySelector<HTMLElement>('[part="bullets"]')!
    if (this.hasAttr('show-bullets')) {
      bullets.style.display = ''
      bullets.setAttribute('aria-label', this.t('tour.progress'))
      bullets.innerHTML = this._steps
        .map(
          (_, i) =>
            `<button class="bullet" part="bullet" type="button" data-index="${i}" aria-current="${i === index}" aria-label="${i + 1}"></button>`,
        )
        .join('')
    } else {
      bullets.style.display = 'none'
    }
    // 自定义指示器插槽：宿主塞入 slot="indicators" 内容时，隐藏内置圆点/数字指示器
    const indicatorsSlot = popup.querySelector<HTMLSlotElement>('slot[name="indicators"]')
    if (indicatorsSlot && indicatorsSlot.assignedNodes({ flatten: true }).length > 0) {
      counter.style.display = 'none'
      bullets.style.display = 'none'
    }
  }

  /** cover 富内容：slot="cover" 插槽优先，否则 step.cover 图片（弹层内部件从 this.popup 查，portal 兼容） */
  private syncCover(step: TourStep): void {
    const popup = this.popup!
    const cover = popup.querySelector<HTMLElement>('[part="cover"]')!
    const img = popup.querySelector<HTMLImageElement>('.cover-img')!
    const hasSlot = cover.querySelector('slot')!.assignedNodes({ flatten: true }).length > 0
    if (hasSlot) {
      img.hidden = true
      cover.hidden = false
      return
    }
    cover.hidden = true
    if (step.cover) {
      img.hidden = false
      img.src = step.cover
    } else {
      img.hidden = true
      img.removeAttribute('src')
    }
  }

  /** 关闭按钮：show-close 开关 + close-icon 自定义内容 */
  private syncClose(): void {
    const btn = this.popup!.querySelector<HTMLElement>('[part="close"]')!
    btn.style.display = this.hasAttr('show-close') && this.getAttr('show-close', 'true') === 'false' ? 'none' : ''
    btn.setAttribute('aria-label', this.t('tour.close'))
    const icon = this.getAttr('close-icon', '')
    if (icon) {
      btn.innerHTML = icon
    } else if (!btn.querySelector('svg')) {
      btn.innerHTML =
        '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11"/></svg>'
    }
  }

  /** 不再显示 checkbox 文案（locale） */
  private syncDontShow(): void {
    const popup = this.popup!
    const label = popup.querySelector<HTMLElement>('[part="dont-show"]')!
    const checked = popup.querySelector<HTMLInputElement>('[part="dont-show"] input')!
    if (this.hasAttr('dont-show-again')) {
      label.style.display = ''
      popup.querySelector<HTMLElement>('.dont-show-text')!.textContent = this.t('tour.dontShowAgain')
      // 勾选态不被重复 update 清掉（用户已勾选）
      if (!this.dontShowChecked) checked.checked = false
    } else {
      label.style.display = 'none'
    }
  }

  /** 定位：高亮（4 段遮罩 + 边框）与弹层（computePosition 12 向 + 翻转 + 避让） */
  private position(): void {
    if (!this.overlay || !this.highlight || !this.popup || !this.interceptor) return
    const step = this._steps[this.currentIndex]
    if (!step) return
    const target = this.resolveTarget(step)
    const gap = this.resolveGap(step)
    const mask = this.resolveMask(step)
    const placement = this.resolvePlacement(step, !!target)
    // 定位边界走 getViewportRect（visualViewport 优先，含 offsetLeft/offsetTop）：软键盘/工具栏
    // 压缩或推移可视带时遮罩与弹层按可见带避让
    const vp = getViewportRect()
    const bandLeft = vp.width ? vp.offsetLeft : 0
    const bandTop = vp.height ? vp.offsetTop : 0
    const bandRight = bandLeft + (vp.width || 800)
    const bandBottom = bandTop + (vp.height || 600)
    const viewport = {
      width: vp.width || 800,
      height: vp.height || 600,
      offsetLeft: bandLeft,
      offsetTop: bandTop,
    }
    const p = gap.padding
    const oh = gap.offsetH
    const ov = gap.offsetV

    // 遮罩 4 段 + 高亮框 + 拦截层（有目标时）
    this.highlight.style.display = 'block'
    if (target) {
      const r = target.getBoundingClientRect()
      const top = r.top - p - ov
      const left = r.left - p - oh
      const w = r.width + (p + oh) * 2
      const h = r.height + (p + ov) * 2
      const holeRight = r.right + p + oh
      const holeBottom = r.bottom + p + ov
      this.highlight.style.top = `${top}px`
      this.highlight.style.left = `${left}px`
      this.highlight.style.width = `${w}px`
      this.highlight.style.height = `${h}px`
      this.highlight.style.borderRadius = gap.radius
      this.interceptor.style.display = this.allowTargetInteraction(step) ? 'none' : 'block'
      this.interceptor.style.top = `${top}px`
      this.interceptor.style.left = `${left}px`
      this.interceptor.style.width = `${w}px`
      this.interceptor.style.height = `${h}px`
      // 4 段遮罩：上下左右围孔（孔 = 目标 + padding + offset 外扩），四段铺满可视带
      // [bandLeft, bandRight] × [bandTop, bandBottom]（桌面偏移 0 = 旧 [0, width] × [0, height]）
      const segs: Record<string, { top: number; left: number; width: number; height: number }> = {
        top: {
          top: bandTop,
          left: bandLeft,
          width: viewport.width,
          height: Math.max(0, top - bandTop),
        },
        bottom: {
          top: holeBottom,
          left: bandLeft,
          width: viewport.width,
          height: Math.max(0, bandBottom - holeBottom),
        },
        left: { top, left: bandLeft, width: Math.max(0, left - bandLeft), height: h },
        right: {
          top,
          left: holeRight,
          width: Math.max(0, bandRight - holeRight),
          height: h,
        },
      }
      for (const seg of this.maskSegs) {
        const s = segs[seg.dataset.maskSeg ?? ''] ?? segs.top!
        seg.style.top = `${s.top}px`
        seg.style.left = `${s.left}px`
        seg.style.width = `${s.width}px`
        seg.style.height = `${s.height}px`
      }
      this.bindAdvance(target)
    } else {
      this.highlight.style.display = 'none'
      this.interceptor.style.display = 'none'
      for (const seg of this.maskSegs) seg.style.display = 'none'
      this.bindAdvance(null)
    }

    // 遮罩显隐 + 颜色/样式
    for (const seg of this.maskSegs) {
      seg.style.display = mask.show ? '' : 'none'
      if (mask.color) seg.style.background = mask.color
      else seg.style.removeProperty('background')
    }
    // aria-modal 随模态性同步：mask 关闭 = 非模态，降级读屏语义（WCAG 惯例）
    this.popup.setAttribute('aria-modal', mask.show ? 'true' : 'false')
    // 按最终态确定性重建内联样式：先清旧 mask.style / z-index 残留，再补当前 mask.style、
    // portal 容器穿透与 z-index 属性（mask.style 拼接在原 fixed/inset 之后，保留其覆盖语义）
    this.overlay.style.cssText = mask.style ? `position: fixed; inset: 0; ${mask.style}` : ''
    if (this.portalSession) this.overlay.style.pointerEvents = 'none'
    if (this.hasAttr('z-index')) this.overlay.style.zIndex = this.getAttr('z-index')

    // 弹层定位
    if (placement === 'center') {
      this.popup.style.top = '50%'
      this.popup.style.left = '50%'
      this.popup.style.transform = 'translate(-50%, -50%)'
      this.popup.setAttribute('data-placement', 'center')
      return
    }
    if (!target) return
    const anchor = target.getBoundingClientRect()
    const popupRect = this.popup.getBoundingClientRect()
    // auto-reposition：true（默认）开启溢出翻转 + 视口避让；false 保持声明 placement 不做避让
    const autoAdjust = this.getAttr('auto-reposition', 'true') !== 'false'
    const {
      top,
      left,
      placement: actual,
    } = computePosition(anchor, popupRect, placement as Placement, viewport, 8, autoAdjust, {
      direction: resolveDirection(this),
    })
    this.popup.style.top = `${top}px`
    this.popup.style.left = `${left}px`
    this.popup.style.transform = ''
    this.popup.setAttribute('data-placement', actual)
    this.positionArrow(anchor, actual)
  }

  /** 箭头交叉轴指向（与 hover-card positionArrow 同源）：
   *  - -start/-end 对齐 placement：CSS 固定 16px 在弹层被视口夹取/目标比弹层窄时会错指——
   *    按锚点中心投影写内联偏移并夹取在弹层边内；
   *  - arrow-point-at-center 显式开启：center 对齐在弹层被夹取偏移后仍指向锚点中心；
   *  - 其余（center 对齐且无 point-at-center）保持 CSS calc(50% - 4px) 居中兜底。
   *  tour 无 merge 形态（箭头永远居中于锚点投影），无需 hover-card 的 arrow-merge 守卫。 */
  /** 箭头需精确指向锚点中心（start/end 对齐或显式开启 arrow-point-at-center）；否则保持 CSS 居中 */
  private shouldPointArrowAtCenter(aligned: boolean): boolean {
    if (aligned) return true
    return this.hasAttr('arrow-point-at-center')
  }

  private positionArrow(anchorRect: DOMRect, placement: string): void {
    if (!this.popup) return
    if (placement === 'center') return
    if (this.getAttr('arrow', 'true') === 'false') return
    const arrow = this.popup.querySelector<HTMLElement>('[data-popper-arrow]')
    if (!arrow) return
    arrow.style.left = ''
    arrow.style.top = ''
    const aligned = placement.endsWith('-start') || placement.endsWith('-end')
    if (!this.shouldPointArrowAtCenter(aligned)) return
    const vertical = placement.startsWith('top') || placement.startsWith('bottom')
    const rect = this.popup.getBoundingClientRect()
    const popupEdge = vertical ? parseFloat(this.popup.style.left) : parseFloat(this.popup.style.top)
    const anchorCrossCenter = vertical ? anchorRect.left + anchorRect.width / 2 : anchorRect.top + anchorRect.height / 2
    const size = vertical ? rect.width : rect.height
    if (!Number.isFinite(size) || size <= 0) return
    // 锚点中心映射到弹层局部坐标，夹取到弹层边内（4px 边距），避免箭头探出弹层
    const local = anchorCrossCenter - popupEdge
    const clamped = Math.max(4, Math.min(local, size - 4))
    if (Math.abs(clamped - size / 2) <= 0.5) return // 与弹层中心重合 → 走 CSS 居中
    if (vertical) arrow.style.left = `${clamped - 4}px`
    else arrow.style.top = `${clamped - 4}px`
  }

  /** 高亮区交互开关：拦截层显示 = 禁止交互（target-area-clickable 放行） */
  private allowTargetInteraction(step: TourStep): boolean {
    if (step.disabledInteraction) return false
    if (typeof step.targetAreaClickable === 'boolean') return step.targetAreaClickable
    // target-area-clickable 是布尔属性：bare（无值）时 getAttribute 返回 ''，
    // getAttr(...)!=='false' 同时兼容 bare / ="true" / ="false"（同 typewriter 修法）
    return this.hasAttr('target-area-clickable') && this.getAttr('target-area-clickable', '') !== 'false'
  }

  /** 目标滚动到视口 + scroll-padding 生效（scroll-margin 标准方案） */
  private scrollToTarget(target: HTMLElement): void {
    const optsRaw = this.getAttr('scroll-into-view-options', '')
    let opts: ScrollIntoViewOptions = { behavior: 'smooth', block: 'center' }
    if (optsRaw) {
      try {
        opts = { ...opts, ...JSON.parse(optsRaw) }
      } catch {
        /* 非法 JSON 回落默认 */
      }
    }
    const pad = this.getNum('scroll-padding', 0)
    if (pad > 0) target.style.scrollMargin = `${pad}px`
    target.scrollIntoView?.(opts)
  }

  private getNum(name: string, fallback: number): number {
    const raw = this.getAttr(name, '')
    if (raw === '') return fallback
    const v = Number(raw)
    return Number.isFinite(v) && v >= 0 ? v : fallback
  }

  /** persist：多页引导状态持久化（localStorage），连接时恢复 */
  private restorePersist(): void {
    if (this.persistRestored || !this.hasAttr('persist')) return
    this.persistRestored = true
    try {
      const s = JSON.parse(safeGet(this.storageKeyValue()) ?? 'null')
      if (s && s.open === true) {
        this.setAttribute('open', '')
        if (typeof s.current === 'number') this.setAttribute('current', String(s.current))
      }
    } catch {
      /* 损坏数据忽略 */
    }
  }

  private savePersist(): void {
    if (!this.hasAttr('persist') || !this.persistRestored) return
    safeSet(this.storageKeyValue(), JSON.stringify({ open: this.hasAttr('open'), current: this.currentIndex }))
  }

  /** hints 信标：常驻脉冲点 + 点击气泡 + dismiss 记忆（与 open 无关，常驻渲染） */
  private renderHints(): void {
    if (typeof window === 'undefined') return
    const container = this.hintsEl
    const bubble = this.hintPopupEl
    if (!container || !bubble) return
    const raw = this.getAttr('hints', '[]')
    let hints: TourHint[] = []
    try {
      const parsed = JSON.parse(raw)
      hints = Array.isArray(parsed) ? parsed : []
    } catch {
      hints = []
    }
    container.innerHTML = ''
    const visible: Array<{ hint: TourHint; el: HTMLElement; rect: DOMRect }> = []
    hints.forEach((hint, i) => {
      if (!hint.selector) return
      if (hint.dismissable && hint.id && safeGet(`oas-tour-hint-${hint.id}`) === '1') return
      const target = document.querySelector<HTMLElement>(hint.selector)
      if (!target) return
      const r = target.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) return
      const btn = document.createElement('button')
      btn.className = 'beacon'
      btn.setAttribute('part', 'beacon')
      btn.type = 'button'
      btn.style.left = `${r.left + r.width / 2}px`
      btn.style.top = `${r.top + r.height / 2}px`
      btn.setAttribute('aria-label', hint.title ?? this.t('tour.hint'))
      btn.addEventListener('click', () => this.openHint(i, hint, target))
      container.appendChild(btn)
      visible.push({ hint, el: btn, rect: r })
    })
    if (this.activeHint !== null) {
      const entry = visible[this.activeHint]
      if (!entry) {
        this.activeHint = null
        bubble.hidden = true
        return
      }
      bubble.hidden = false
      bubble.querySelector<HTMLElement>('.hint-title')!.textContent = entry.hint.title ?? ''
      bubble.querySelector<HTMLElement>('.hint-desc')!.textContent = entry.hint.description ?? ''
      bubble.querySelector<HTMLElement>('[part="hint-dismiss"]')!.textContent = this.t('tour.hintGotIt')
      const bubbleRect = bubble.getBoundingClientRect()
      const hintVp = getViewportRect()
      const { top, left } = computePosition(
        entry.rect,
        bubbleRect,
        entry.hint.placement ?? 'top',
        {
          width: hintVp.width || 800,
          height: hintVp.height || 600,
          offsetLeft: hintVp.width ? hintVp.offsetLeft : 0,
          offsetTop: hintVp.height ? hintVp.offsetTop : 0,
        },
        8,
        true,
        { direction: resolveDirection(this) },
      )
      bubble.style.top = `${top}px`
      bubble.style.left = `${left}px`
    }
  }

  private openHint(index: number, _hint: TourHint, _target: HTMLElement): void {
    this.activeHint = index
    this.renderHints()
  }

  private dismissHint(): void {
    if (this.activeHint !== null) {
      const raw = this.getAttr('hints', '[]')
      try {
        const hints = JSON.parse(raw) as TourHint[]
        const hint = hints[this.activeHint]
        if (hint?.dismissable && hint.id) safeSet(`oas-tour-hint-${hint.id}`, '1')
      } catch {
        /* 忽略 */
      }
    }
    this.activeHint = null
    if (this.hintPopupEl) this.hintPopupEl.hidden = true
    this.renderHints()
  }

  protected override update(): void {
    if (!this.highlight || !this.popup) return
    // 键盘监听幂等重挂：首次 render 绑定的监听在断开时被 cleanup 移除，重连必须恢复
    this.bindKeydown()
    this.parseSteps()
    this.restorePersist()
    this.currentIndex = Math.min(Math.max(Number(this.getAttr('current', '0')) || 0, 0), this._steps.length - 1)
    const open = this.hasAttr('open')
    if (open && this.dismissedBefore()) {
      this.removeAttribute('open')
      // 惰性移除 open 的路径同样走一次释放（此前 open 期间可能已施加 dialog 步骤 inert）
      this.syncTourInert(false)
      return
    }
    // hints 信标常驻渲染（与 open 无关）
    this.renderHints()
    this.applyScrollLock(open)
    this.syncEscapeLayer(open)
    // portal 会话先于 inert 建立（对齐 modal/drawer/command：首轮豁免路径即指向 portal 宿主，
    // 避免先把原位移空壳豁免、挂载后再二次重取句柄）
    if (open) this.ensurePortal()
    // 模态背景 inert（浮层宿主表面适配 ②）：仅 dialog 模态步骤屏蔽背景，
    // 切到 popup 信标/气泡步骤、关闭、切 off、断连即时释放。
    // 施加前记录焦点：popup → dialog 切步时背景焦点在 Chromium 中仍停留在刚被 inert 的元素上
    // （部分引擎/场景会清到 body），先留存施加前的活动元素作首开来源兜底；同时以句柄在不在
    // 判定「非模态 → 模态」激活边沿。
    const hadInert = this.releaseTourInert !== null
    const focusBeforeInert = document.activeElement as HTMLElement | null
    this.syncTourInert(open)
    const enteredModal = open && !hadInert && this.releaseTourInert !== null
    this.syncClose()
    this.syncDontShow()
    // 箭头显隐：arrow 布尔属性默认 true（显示），arrow="false" 隐藏（元素与 ::part(arrow) 保留）
    const arrow = this.popup!.querySelector<HTMLElement>('[data-popper-arrow]')
    if (arrow) arrow.hidden = this.getAttr('arrow', 'true') === 'false'
    this.syncButtons(this._steps[this.currentIndex] ?? {})
    // open 状态迁移：true → false 派发 oas-destroy（外部移除 open 也覆盖）
    if (this.prevOpen === true && !open) {
      this.emit('destroy', { index: this.currentIndex, total: this._steps.length })
      this.hlIndex = -1
    }
    this.prevOpen = open
    // 焦点管理：首开记录来源并聚焦弹层；进入 dialog 模态（含 popup → dialog 切步、inert
    // off → on）且深焦点不在浮层内时移入弹层（不留在 body / 背景）；切回 popup 不抢焦；
    // 关闭归还最初来源焦点。
    if (!open && this.prevFocused) {
      this.prevFocused.focus?.()
      this.prevFocused = null
    } else if (open && this.prevFocused === null) {
      this.prevFocused = focusBeforeInert
      if (!this.isFocusWithinTour()) this.popup.focus({ preventScroll: true })
    } else if (enteredModal && !this.isFocusWithinTour()) {
      this.popup.focus({ preventScroll: true })
    }
    if (!open) {
      this.clearTypewriter()
      this.typewriterKey = ''
      this.unbindAdvance()
      this.destroyPortal()
      this.savePersist()
      this.syncFollow(false)
      return
    }
    this.savePersist()
    const step = this._steps[this.currentIndex]
    if (!step) return
    this.popup!.querySelector<HTMLElement>('[part="title"]')!.textContent = step.title ?? ''
    this.startTypewriter(step.description ?? '')
    this.syncCounter(step)
    this.syncCover(step)
    // 弹层 type（default/primary）data 同步（CSS 类选择器钩子）
    this.popup.setAttribute('data-type', step.type ?? this.getAttr('type', 'default'))
    // 生命周期：步骤高亮（index 变化才派发，防重复 update）
    if (this.hlIndex !== this.currentIndex) {
      this.hlIndex = this.currentIndex
      this.emit('highlight-start', { index: this.currentIndex, total: this._steps.length })
    }
    // 异步步骤：目标缺失 → waitForElement 轮询等待 / skipMissingElement 跳过
    const target = this.resolveTarget(step)
    const wait = step.waitForElement ?? this.getNum('wait-for-element', 0)
    if (!target && wait > 0) {
      this.highlight.style.display = 'none'
      if (this.waitTimer) clearTimeout(this.waitTimer)
      this.waitTimer = setTimeout(() => {
        const t2 = this.resolveTarget(step)
        if (t2) {
          this.update()
          return
        }
        const skip = step.skipMissingElement ?? this.hasAttr('skip-missing-element')
        if (skip && this.currentIndex < this._steps.length - 1) {
          this.goTo(this.currentIndex + 1)
        } else {
          this.position() // fallback：仍定位（居中弹层）
        }
      }, wait)
      return
    }
    if (target) this.scrollToTarget(target)
    // 滚动目标进视口期间弹窗进入「定位待定」：先隐藏（防按错位目标位置闪现），
    // scrollend 定位正确后移除 class 显示。目标无位移/已在视口时无需待定。
    if (target && this.targetNeedsScroll(target)) {
      this.popup?.classList.add('oas-tour-pending')
    }
    this.position()
    this.syncFollow(open)
    this.emit('highlight-end', { index: this.currentIndex, total: this._steps.length })
  }
}
