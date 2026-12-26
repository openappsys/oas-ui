import { OASElement } from '@oas-ui/core/oas-element'
import { normalizeShortSize } from '../../shared/size.js'
import type { ReactiveController } from '@oas-ui/core/oas-element'
import { closestLogicalOverlay, isWithinLogicalSubtree } from '@oas-ui/core/config-context'
import { checkCirclePath } from '@oas-ui/icons/icons/check-circle'
import { errorPath } from '@oas-ui/icons/icons/error'
import { infoPath } from '@oas-ui/icons/icons/info'
import { warningPath } from '@oas-ui/icons/icons/warning'
import { lockBodyScroll, pushEscapeLayer } from '../../shared/overlay-stack.js'
import { acquireModalInert } from '../../shared/overlay-inert.js'
import {
  collectLogicalPortalHosts,
  getActiveOverlayMaxZ,
  isTopLayerDialogSupported,
  mountOverlayPortal,
} from '../../shared/overlay-portal.js'
import type { OverlayPortalSession } from '../../shared/overlay-portal.js'
import { getFullscreenElement, resolveDefaultPortalTarget } from '../../shared/overlay-fullscreen.js'
import { registerOverlayLayer, resolveOverlayPortalTarget } from '../../shared/overlay-z.js'
import { getViewportRect, type ViewportRect } from '../../overlay/floating/index.js'
import { registeredModalCapabilities, onModalCapabilityRegistered } from './oas-modal-capability.js'

export type ModalVariant = 'info' | 'success' | 'warning' | 'error'

/** 开合动画预设（P3）：zoom（默认，fade + scale）/ fade（仅透明度）/ none（无过渡） */
export type ModalTransition = 'zoom' | 'fade' | 'none'

/** 尺寸预设档位（P19，width 显式值时优先） */
export type ModalSizePreset = 'sm' | 'lg'

/** 关闭来源：before-close 拦截与 oas-close 事件 detail.source */
export type ModalCloseSource = 'ok' | 'cancel' | 'close-btn' | 'mask' | 'esc' | 'programmatic'

/** 关闭来源 → 动作语义（A32：✕/遮罩/Esc 归为 close，取消按钮归为 cancel，确定归为 confirm） */
const CLOSE_ACTION: Record<ModalCloseSource, 'confirm' | 'cancel' | 'close'> = {
  ok: 'confirm',
  cancel: 'cancel',
  'close-btn': 'close',
  mask: 'close',
  esc: 'close',
  programmatic: 'close',
}

/** 语义变体 → 内置图标 path 常量（精确导入，不拉全量注册表） */
const SEMANTIC_ICONS: Record<ModalVariant, string> = {
  info: infoPath,
  success: checkCirclePath,
  warning: warningPath,
  error: errorPath,
}

/**
 * 打开中的模态栈（模块级 registry，跨实例共享；与 drawer 栈同构）：
 * - 入栈序即打开序：z-index 随栈深递增（多 modal 同开后开者置顶，mask/dialog 各占一档）
 * - Esc / 焦点陷阱 / confirm-on-enter 只由栈顶 modal 接管——按打开序而非 DOM 序判定
 *   （宿主以任意顺序插入节点时 DOM 序与打开序不一致，旧 DOM 序判定会误关先开者）
 */
const modalStack: OASModal[] = []

function pushModalStack(el: OASModal): void {
  if (!modalStack.includes(el)) modalStack.push(el)
}

function removeModalStack(el: OASModal): void {
  const idx = modalStack.indexOf(el)
  if (idx >= 0) modalStack.splice(idx, 1)
}

/** 同步全部打开 modal 的 z-index（栈深变化时全栈重算，上层栈深随打开序收紧） */
function syncModalStackZ(): void {
  for (const m of modalStack) m.applyZ()
}

/** P23 shake 动画总时长（CSS 300ms + 余量，用于移除 class 保证可重播） */
const SHAKE_MS = 360

/** visualViewport 可视带夹取的安全边距（px）：软键盘/捏合缩放时标题与关闭钮不贴边 */
const VV_SAFE_GAP = 8
/** 视口读数亚像素抖动容差（px）：避免浮点取整把正常视口误判为压缩 */
const VV_SHRINK_EPSILON = 0.5

/**
 * 最大化/还原按钮图标（原创手绘：窗口方框 / 双窗叠层，组件专属语义 chrome——
 * 内置图标集暂无对应名，不为其单独扩注册表；后续如多处复用可评估升级为内置）。
 */
const MAXIMIZE_ICON = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><rect x="2.75" y="2.75" width="10.5" height="10.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`
const RESTORE_ICON = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><rect x="2.75" y="5.75" width="7.5" height="7.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.5 5.5v-1a2 2 0 0 1 2-2h4.75a2 2 0 0 1 2 2v4.75a2 2 0 0 1-2 2h-1" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`

const STYLE = `
/* 宿主常驻渲染：显隐由 mask/dialog 的 visibility + opacity 驱动（P3：开合动画需要
   关闭态先渲染成「隐藏起点」才能过渡到打开态；fixed 子元素不产生宿主盒占位） */
:host {
  display: block;
}
:host([hidden]) {
  display: none;
}
.mask {
  position: fixed;
  inset: 0;
  background: var(--oas-modal-mask-bg, var(--oas-color-overlay));
  /* 遮罩模糊可选：--oas-modal-mask-blur 开口，默认 0 无模糊（性能/语义由宿主决定） */
  backdrop-filter: blur(var(--oas-modal-mask-blur, 0px));
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050));
  /* P3 遮罩淡入淡出：visibility 延迟隐藏（关闭动画播完才让位给下层交互） */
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
.mask[hidden] {
  display: none;
}
.dialog {
  position: fixed;
  top: 100px;
  /* 水平居中不用 transform：fixed + 行内轴两端归零 + margin-inline auto（transform 会让后代
      position:fixed 的浮层以其为包含块，modal 内 select 等下拉按视口算的坐标被错位解释） */
  inset-inline: 0;
  margin-inline: auto;
  /* 外缘描边计入宽度：默认外宽精确 520px 不膨胀，max-height/全屏 100% 同口径 */
  box-sizing: border-box;
  width: 520px;
  min-width: 360px;
  max-width: 90vw;
  /* 视口高度保护：小窗口下不溢出（标题/关闭钮始终可达），超出部分由 body 滚动承载；
     dvh 跟随移动浏览器工具栏伸缩，由下方 @supports (height: 100dvh) 块接入（var() 形式
     不能靠双声明顺序回退——computed-value 阶段失效会回到初始值，不是上一条声明） */
  max-height: var(--oas-modal-max-height, 90vh);
  display: flex;
  flex-direction: column;
  background: var(--oas-color-bg);
  /* 面板外缘结构描边：暗色下底色与遮罩压暗背景接近、投影不可见，靠 token 描边保持面板辨识度 */
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-lg);
  /* 圆角裁切：no-footer 时 body 直角背景会盖掉下圆角（父圆角不裁子背景），
     overflow hidden 裁切修复；fixed 后代浮层（select 下拉）不受祖先 overflow 裁切
     （dialog 静息态 transform:none 不构成包含块），P17 无回归 */
  overflow: hidden;
  box-shadow: var(--oas-shadow-lg);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时 blur=none / ring=transparent，零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  z-index: calc(calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050)) + 1);
  font-family: inherit;
  color: var(--oas-color-text-primary);
  /* P3 开合动画：fade + scale（transform/opacity，性能纪律）。transform 声明只在
     data-closed 规则里出现——静息打开态 transform 归 none，后代 position:fixed
     浮层（select 下拉等）不以其为包含块（P17 回归；居中不用 transform 同因）。
     P22：transform-origin 走 CSS 变量（点击位置动画原点），无记录时回退 center */
  opacity: 0;
  visibility: hidden;
  transform-origin: var(--oas-modal-origin-x, center) var(--oas-modal-origin-y, center);
  transition:
    opacity var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    transform var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s linear var(--oas-transition-base, 180ms);
}
/* 关闭态缩放起点：仅 data-closed 存在时写 transform（打开静息态无 transform） */
.dialog[data-closed] {
  transform: scale(0.96);
}
/* dvh 支持时跟随动态视口（移动工具栏伸缩）；不支持的环境保留基础规则的 vh 上限 */
@supports (height: 100dvh) {
  .dialog {
    max-height: var(--oas-modal-max-height, 90dvh);
  }
}
.dialog[data-open] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    transform var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s;
}
/* transition 预设：fade = 仅透明度（关闭态不缩放）；none = 无过渡即时显隐 */
:host([transition='fade']) .dialog[data-closed] {
  transform: none;
}
:host([transition='none']) .mask,
:host([transition='none']) .dialog {
  transition: none;
}
:host([transition='none']) .dialog[data-closed] {
  transform: none;
}
/* 垂直居中：data-centered 由 update() 增量同步；inset 0 + margin auto（不用 transform，同上）。
   height: fit-content 必不可少——fixed + inset:0 且 height:auto 会按 CSS 2.1 §10.6.4 规则 1
   拉伸填满视口；height 非 auto 后 §10.7 规则 2 才把剩余空间均分给上下 auto margin，
   短内容保持自然高精确居中，超高内容仍受 max-height 封顶；移除 centered 自动回落 height:auto */
.dialog[data-centered] {
  inset: 0;
  margin: auto;
  height: fit-content;
}
/* 顶部贴边：position="top" 时贴视口顶缘（默认 top:100px；与 centered 互斥，同时设置时后置规则生效） */
:host([position='top']) .dialog {
  top: 0;
}
/* 可拖拽：标题栏抓取、触摸不滚动；拖拽中禁止选中文本（状态属性 dragging 与用户属性 draggable 区分） */
:host([draggable]) .header {
  cursor: move;
  touch-action: none;
}
:host([dragging]) {
  user-select: none;
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--oas-space-4);
  border-bottom: 1px solid var(--oas-color-border);
}
/* 标题栏右侧按钮组（最大化 / ✕）：flex 收拢，间距走 space-1 */
.header-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
}
.title {
  font-weight: 600;
  font-size: var(--oas-font-size-lg);
}
.close-btn {
  cursor: pointer;
  border: none;
  background: none;
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-secondary);
}
.close-btn:hover {
  color: var(--oas-color-text-primary);
}
.close-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 最大化/还原按钮（maximizable 时显示）：与 ✕ 同视觉语言（描边图标 + 文本次要色） */
.max-btn {
  cursor: pointer;
  border: none;
  background: none;
  color: var(--oas-color-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}
.max-btn:hover {
  color: var(--oas-color-text-primary);
}
.max-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.max-btn svg {
  display: block;
}
.max-btn[hidden] {
  display: none;
}
.body {
  padding: var(--oas-space-4);
  font-size: var(--oas-font-size-md);
  line-height: 1.6;
  /* 超出滚动：flex 子项收缩锚定（min-height 归零才允许被 max-height 限住） */
  overflow-y: auto;
  flex: 1;
  min-height: 0;
  background-color: var(--oas-color-bg);
  /* 滚动边缘指示（CSS-only scroll shadow）仅在真可滚时启用（data-scrollable）：覆盖层与
     base 同 token——默认主题下叠色隐形，玻璃材质下 base+cover 叠出更深色带（实抓白条纹） */
  background-image: none;
}
.body[data-scrollable] {
  background-image:
    linear-gradient(var(--oas-color-bg) 30%, transparent),
    linear-gradient(transparent, var(--oas-color-bg) 70%),
    radial-gradient(farthest-side at 50% 0, rgba(0, 0, 0, 0.12), transparent),
    radial-gradient(farthest-side at 50% 100%, rgba(0, 0, 0, 0.12), transparent);
  background-repeat: no-repeat;
  background-size:
    100% 24px,
    100% 24px,
    100% 12px,
    100% 12px;
  background-attachment: local, local, scroll, scroll;
}
/* sticky-footer：开启后正文区在 --oas-modal-body-max-height（默认 60vh）内滚动，
   页脚常驻对话框底部（flex 列布局自然吸底）不随正文滚走；全屏态正文应填满视口，
   故 data-fullscreen 下不施加该限高。默认关闭——不设 sticky-footer 时无任何影响（非破坏） */
:host([sticky-footer]) .dialog:not([data-fullscreen]) .body {
  max-height: var(--oas-modal-body-max-height, 60vh);
}
/* dvh 支持时正文区限高跟随动态视口；不支持的环境保留上面的 vh 上限 */
@supports (height: 100dvh) {
  :host([sticky-footer]) .dialog:not([data-fullscreen]) .body {
    max-height: var(--oas-modal-body-max-height, 60dvh);
  }
}
/* 描述区（P14：description 插槽承载内容，dialog aria-describedby 关联）；默认隐藏 */
.description {
  padding-top: var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-text-secondary);
}
.description[hidden] {
  display: none;
}
/* 媒体区插槽（slot="media"）：图标 / 插图 / 缩略图等富媒体承载，正文顶部居中；
   有内容才显示（hidden 由 update() 同步），无内容不占位、不留白 */
.media {
  display: block;
  text-align: center;
  margin-bottom: var(--oas-space-3);
}
.media[hidden] {
  display: none;
}
.media ::slotted(img),
.media ::slotted(svg) {
  max-width: 100%;
  height: auto;
}
.footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-4);
  border-top: 1px solid var(--oas-color-border);
}
/* footer 插槽自定义内容：<slot> 为 display:contents 不生成盒，直接子项由 .footer 的 flex gap 分隔；
   单个包裹容器（如 <span slot="footer">）内多按钮补同 .footer-actions 的 inline-flex + gap */
.footer ::slotted([slot='footer']) {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-2);
}
.footer-actions {
  display: inline-flex;
  gap: var(--oas-space-2);
}
.footer-actions[hidden] {
  display: none;
}
.btn {
  min-width: 64px;
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  font-size: var(--oas-font-size-md);
  cursor: pointer;
  font-family: inherit;
}
.btn[part='ok'] {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
  color: var(--oas-color-text-on-primary);
}
/* 语义变体图标（type 属性）：正文顶部居中，颜色随语义（info 用 primary） */
.semantic-icon {
  display: block;
  text-align: center;
  font-size: 36px;
  line-height: 1;
  margin-bottom: var(--oas-space-3);
  color: var(--oas-color-primary);
}
.semantic-icon svg {
  width: 1em;
  height: 1em;
  fill: currentColor;
}
.semantic-icon[hidden] {
  display: none;
}
:host([type='success']) .semantic-icon {
  color: var(--oas-color-success);
}
:host([type='warning']) .semantic-icon {
  color: var(--oas-color-warning);
}
:host([type='error']) .semantic-icon {
  color: var(--oas-color-danger);
}
/* 全屏：铺满视口、无圆角/边距；规则后置 + 更高特异性，优先级高于 centered/width/draggable。
   data-fullscreen 由 update() 同步：显式 fullscreen 属性与 fullscreen-breakpoint 断点
   命中共用同一标记（CSS 与宿主属性解耦），覆盖下方 data-open/data-closed 的 transform */
.dialog[data-fullscreen] {
  inset: 0;
  width: 100%;
  max-width: 100%;
  height: 100%;
  max-height: none;
  /* 全屏铺满视口：去除外缘描边，避免视口四缘残留 1px 边线 */
  border: 0;
  border-radius: 0;
  transform: none;
}
/* 全屏下拖拽语义失效：标题栏不显示 move 光标、恢复触摸默认行为
   （specificity/顺序压过 :host([draggable]) .header 的 move 光标） */
.dialog[data-fullscreen] .header {
  cursor: default;
  touch-action: auto;
}
/* P23 防误关反馈：before-close 被拦截时对话框 shake（只走 transform keyframes，
   提示「此路径不可关闭」）；class 由 JS 在动画结束后移除，保证可重播 */
.dialog.oas-shake {
  animation: oas-modal-shake 300ms var(--oas-ease-in-out, cubic-bezier(0.4, 0, 0.2, 1));
}
@keyframes oas-modal-shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-10px);
  }
  75% {
    transform: translateX(10px);
  }
}
/* 确定按钮 loading：内置 spinner（复用按钮的 oas-spin 动效，shadow 内 keyframes 隔离） */
.spinner {
  display: inline-block;
  width: 1em;
  height: 1em;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: oas-spin 0.8s linear infinite;
  vertical-align: -0.125em;
  margin-inline-end: var(--oas-space-1);
}
.spinner[hidden] {
  display: none;
}
:host([loading]) .btn[part='ok'] {
  opacity: 0.6;
  cursor: default;
}
@keyframes oas-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  * {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
  .dialog.oas-shake {
    animation: none;
  }
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .close-btn:focus-visible,
  .max-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}

@media print {
  /* 打印媒体隐藏浮层（原位未 portal 时无宿主级规则可依赖）：打印不该带走遮罩与对话框 */
  :host {
    display: none !important;
  }
}
`

export class OASModal extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'visible',
      'title',
      'no-footer',
      'no-cancel',
      'no-mask-close',
      'no-esc-close',
      'no-close-btn',
      'no-scroll-lock',
      'no-focus-trap',
      'destroy-on-close',
      'append-to',
      'portal',
      'position',
      'initial-focus',
      'role',
      'width',
      'z-index',
      'centered',
      'draggable',
      'fullscreen',
      'maximizable',
      'loading',
      'type',
      'ok-text',
      'cancel-text',
      'focus-ok',
      // —— 二期：P3 动画 / P8 no-mask / P18 trigger / P19 尺寸与断点 / P21 confirmOnEnter ——
      'transition',
      'no-mask',
      'trigger',
      'size',
      'fullscreen-breakpoint',
      'confirm-on-enter',
      // —— 三期：media 媒体区插槽（无属性）+ sticky-footer 页脚吸底 ——
      'sticky-footer',
      // 模态背景 inert 屏蔽开关（缺省 on；off 回退不改背景）
      'inert-background',
      // top-layer 后端开关（opt-in；不支持环境自动回退 portal）
      'top-layer',
    ]
  }

  /** 尺寸预设 → 宽度（width 属性显式时优先；非法 size 回退主题默认 520px） */
  private static readonly SIZE_PRESETS: Record<ModalSizePreset, string> = {
    sm: '400px',
    lg: '720px',
  }

  /** 已注入的能力 controller（能力模块 import 时经注册表按名注入；核心不感知具体能力） */
  private modalCapabilities = new Map<string, ReactiveController>()
  /** 已注入能力名（attachCapabilities 幂等去重） */
  private attachedCaps = new Set<string>()
  /** 能力晚加入订阅的退订函数（connected 期订阅、disconnected 退订防泄漏） */
  private unsubCaps: (() => void) | undefined = undefined

  /**
   * 能力注入：构造时快照已注册能力 + connected 期订阅晚加入（注册可能晚于元素构造——
   * 入口求值顺序、打包器重排、按需「先组件后能力」、动态 import 等场景）。
   * 未 import 的能力不注入（命令式层按名取不到时静默失效 + dev 告警）。
   * prompt 输入/校验 machinery 不在核心实现：核心只保留「宿主 + 委托点」。
   */
  constructor() {
    super()
    this.attachCapabilities()
  }

  override connectedCallback(): void {
    // 订阅晚加入 + catch-up 置于 super 之前：命令式 prompt 会话总是对「已连接宿主」执行，
    // 宿主先 attach 再走基类渲染/控制器 hostConnected，晚注册的会话委托点即时就绪
    this.unsubCaps = onModalCapabilityRegistered(() => this.attachCapabilities())
    this.attachCapabilities()
    // 动画清理只注册一次（每次连接一条）：不再每次动画向基类 cleanupFns 追加闭包
    this.onCleanup(() => this.clearPendingAnim())
    super.connectedCallback()
  }

  /**
   * 断开重连：恢复断连期间被设 visible 的打开态。断连降级路径只同步了开态标记
   * （未入栈/未锁/未压 Esc 层/未派发 open），这里把它复位为未开——交给基类
   * connectedCallback 末尾的 update 走正常打开边沿（先落数据态再 startOpen，焦点
   * 目标已处于可见态，与常规打开时序一致）。事件全周期恰好一次：降级路径未派发过。
   * 未入栈判定兼容两条到达路径：降级开态（isOpen 已 true）与断连期间设过又清的
   * 常规态（isOpen 本就 false，复位无操作，update 无边沿）。
   */
  protected override onReconnect(): void {
    // 外层默认 portal 打开会物理搬移内层 modal 触发断连重连：cleanup 已摘除全局监听，须幂等重绑
    this.bindGlobalListeners()
    if (this.hasAttr('visible') && this.isOpen && !modalStack.includes(this)) this.isOpen = false
  }

  override disconnectedCallback(): void {
    // 打开态直接拔除：插槽节点还原宿主元素、portal 宿主移除（不留孤儿宿主与散落 light 内容）
    this.destroyPortal()
    this.releaseViewportFit()
    this.releaseModalInert?.()
    this.releaseModalInert = null
    this.inertPortalHost = null
    this.releaseScrollLock?.()
    this.releaseScrollLock = null
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
    // 打开态断开：出栈（防幽灵栈深抬高后续 modal）+ 重置边沿标记，
    // 重连后 update() 会重新走 startOpen（重新入栈、重获滚动锁与 Esc 层）
    removeModalStack(this)
    syncModalStackZ()
    this.isOpen = false
    // 关闭动画中途断开：oas-closed 永无机会派发（动画回调已随断连清理），同步复位 wasOpen
    // 并递增动画代次使旧回调彻底失效——重连后 closing=false，命令式 dispose 不再永久等待
    this.wasOpen = false
    this.pendingInitialFocus = false
    this.initialFocusFallbackEl = null
    this.deferredFocusRestore = false
    this.animSeq++
    this.unsubCaps?.()
    this.unsubCaps = undefined
    super.disconnectedCallback()
  }

  /** 幂等注入：按 name 去重，已注入的能力不重复 addController */
  private attachCapabilities(): void {
    for (const { name, factory } of registeredModalCapabilities()) {
      if (this.attachedCaps.has(name)) continue
      this.attachedCaps.add(name)
      const controller = factory(this)
      this.addController(controller)
      this.modalCapabilities.set(name, controller)
    }
  }

  /** 按名取已注入能力 controller（命令式层委托点；未 import 对应能力返回 null） */
  getModalCapability<T>(name: string): T | null {
    return (this.modalCapabilities.get(name) as T | undefined) ?? null
  }

  private previousFocus: HTMLElement | null = null
  /** 顶层模态焦点归还延迟到关闭动画结束（dialog.close() 解除原生模态 inert 之后） */
  private deferredFocusRestore = false
  /** 共享滚动锁释放句柄（打开时获取、关闭/断开时释放；幂等） */
  private releaseScrollLock: (() => void) | null = null
  /** 共享 Esc 层释放句柄（打开时压栈、关闭/断开时退栈） */
  private releaseEscapeLayer: (() => void) | null = null
  /** 模态背景 inert 句柄（打开时获取、关闭/切 off/断连时释放；幂等） */
  private releaseModalInert: (() => void) | null = null
  /** 施加 inert 时登记的 portal 宿主引用（宿主变化时重取句柄刷新豁免路径） */
  private inertPortalHost: HTMLElement | null = null
  /** 状态机：isOpen = visible 属性在场；wasOpen = 曾打开过（closing 期间 / 断开兜底解锁判定） */
  private isOpen = false
  private wasOpen = false
  /** 动画序号：每次开/关自增，旧的动画结束回调据此失效（快速切换防串扰） */
  private animSeq = 0
  /** 当前在途动画的清理句柄（新一轮动画开始/断连时立即调用，避免旧监听与定时器残留） */
  private pendingAnimCleanup: (() => void) | null = null
  /** title 吸收缓存：宿主原生 title 被移除后的标题真值（null=无标题） */
  private titleCache: string | null = null
  /** 关闭来源暂存：close() 记下意图，update() 关闭分支派发 oas-close 时消费并复位 */
  private pendingCloseSource: ModalCloseSource = 'programmatic'
  /**
   * append-to portal 会话（mask/dialog 经层容器搬入宿主 shadow 后引用仍有效）；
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
  /** 打开边沿 initial-focus 未命中（如命令式 prompt 先打开后填输入框）：桥接补入后按原选择器补焦一次 */
  private pendingInitialFocus = false
  /** 打开边沿回退聚焦实际命中的深活动控件（判定后续补焦是否抢焦的锚点；已移焦/关闭即清空） */
  private initialFocusFallbackEl: HTMLElement | null = null

  // P22：打开瞬间的指针位置（document capture pointerdown 记录；键盘/无近期点击时回退居中）
  private pointerX = 0
  private pointerY = 0
  private pointerTime = 0
  /** P22 点击原点时间窗：超过该时长不当作「本次打开触发的点击」 */
  private static readonly ORIGIN_MAX_AGE = 800

  // P18 trigger：声明式触发元素 + 点击处理器（移除 visible 时按当前绑定解绑）
  private triggerEl: Element | null = null
  private lastTriggerId = ''

  // 节点引用缓存（append-to 会把 mask/dialog 移入 portal shadow，引用随移动保持有效）
  private mask: HTMLElement | null = null
  private dialog: HTMLElement | null = null
  private header: HTMLElement | null = null
  private titleSlot: HTMLSlotElement | null = null
  private titleFallback: HTMLElement | null = null
  private closeBtn: HTMLButtonElement | null = null
  private maxBtn: HTMLButtonElement | null = null
  private okBtn: HTMLButtonElement | null = null
  private cancelBtn: HTMLElement | null = null
  private footerEl: HTMLElement | null = null
  private footerSlot: HTMLSlotElement | null = null
  private footerActions: HTMLElement | null = null
  private semanticIcon: HTMLElement | null = null
  private descriptionEl: HTMLElement | null = null
  private descriptionSlot: HTMLSlotElement | null = null
  private mediaEl: HTMLElement | null = null
  private mediaSlot: HTMLSlotElement | null = null

  /** 插槽是否有真实内容（元素节点或非空白文本）——slot 覆盖属性文案的判空依据 */
  private hasSlotContent(slot: HTMLSlotElement): boolean {
    return slot.assignedNodes().some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
  }

  /**
   * 确定按钮点击时不自动关闭、只派发 oas-ok，由宿主决定关闭时机。
   * 仅 confirm/prompt 命令式 API（异步 onOk）内部使用，避免异步流程中 modal 先关后 loading。
   */
  deferOkClose = false

  // 拖拽状态：dragging 为内部状态属性（未观察），draggable 为用户属性
  private dragging = false
  private dragStartX = 0
  private dragStartY = 0
  private dragOriginLeft = 0
  private dragOriginTop = 0
  /** 用户拖拽落点（可视带夹取临时覆盖后，可视带恢复时还原拖拽位置而非跳回 CSS 初始位） */
  private draggedPosition: { left: number; top: number } | null = null

  /** visualViewport 订阅目标（缓存实例，保证 remove 与 add 严格成对，不随全局 getter 替换漂移） */
  private vvTarget: VisualViewport | null = null
  /** visualViewport 变化的 rAF 节流句柄（null = 无挂起） */
  private vvRaf: number | null = null
  /** 本轮是否写入了可视带夹取内联样式（恢复/关闭/断连时据此幂等清理） */
  private vvApplied = false
  /** 本轮夹取是否写过全屏 height（退出 fullscreen / 最大化还原后据此清除残留） */
  private vvWroteFullscreen = false

  // maximizable：内部最大化态（非受控属性）——最大化等同 fullscreen 语义
  // （并入 effectiveFullscreen，data-fullscreen CSS/拖拽失效/宽度清除全部复用既有链路）；
  // 显式 fullscreen 属性下按钮隐藏（宿主已强制全屏，切换无意义）
  private maximized = false

  /** 运行时协调偏移：打开边沿/栈序变化时测一次外部浮层并记忆，普通 update 复用不重测（防内部下拉引发自抬） */
  private zOffset = 0
  /** 已做外部协调的栈深指纹（-1=本轮未协调；栈深变化即重测） */
  private zCoordinatedLevel = -1

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="mask" part="mask"></div>
      <div class="dialog" part="dialog" role="dialog" aria-modal="true" aria-labelledby="oas-modal-title">
        <div class="header" part="header">
          <span class="title" id="oas-modal-title" part="title"><slot name="title"><span class="title-text"></span></slot></span>
          <span class="header-actions">
            <!-- maximizable：标题栏最大化/还原按钮（update 增量同步显隐/图标/aria） -->
            <button class="max-btn" part="maximize" type="button" aria-label="" hidden></button>
            <!-- P27：close-icon 插槽覆盖默认 ✕（富内容自定义关闭图标） -->
            <button class="close-btn" part="close" aria-label=""><slot name="close-icon">✕</slot></button>
          </span>
        </div>
        <div class="body" part="body">
          <!-- 媒体区（slot="media"）：有内容才显示，无内容不占位（update 同步 hidden） -->
          <div class="media" part="media" hidden><slot name="media"></slot></div>
          <span class="semantic-icon" part="semantic-icon" aria-hidden="true" hidden></span>
          <div class="description" part="description" id="oas-modal-desc" hidden>
            <slot name="description"></slot>
          </div>
          <slot></slot>
        </div>
        ${
          this.hasAttr('no-footer')
            ? ''
            : `
        <div class="footer" part="footer">
          <slot name="footer"></slot>
          <span class="footer-actions" part="footer-actions">
            <button class="btn" part="cancel" type="button"></button>
            <button class="btn" part="ok" type="button">
              <span class="spinner" part="spinner" hidden></span>
              <span class="ok-label"></span>
            </button>
          </span>
        </div>`
        }
      </div>
    `
  }

  /** 缓存节点引用 + 绑定交互事件（render 与水合路径共用） */
  private bind(): void {
    this.mask = this.shadow.querySelector('.mask')
    this.dialog = this.shadow.querySelector('.dialog')
    this.header = this.shadow.querySelector('.header')
    this.titleSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="title"]')
    this.titleFallback = this.shadow.querySelector('.title-text')
    this.closeBtn = this.shadow.querySelector<HTMLButtonElement>('.close-btn')
    this.maxBtn = this.shadow.querySelector<HTMLButtonElement>('.max-btn')
    this.okBtn = this.shadow.querySelector<HTMLButtonElement>('[part="ok"]')
    this.cancelBtn = this.shadow.querySelector<HTMLElement>('[part="cancel"]')
    this.footerEl = this.shadow.querySelector('.footer')
    this.footerSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="footer"]')
    this.footerActions = this.shadow.querySelector('.footer-actions')
    this.semanticIcon = this.shadow.querySelector('.semantic-icon')
    this.descriptionEl = this.shadow.querySelector('#oas-modal-desc')
    this.descriptionSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="description"]')
    this.mediaEl = this.shadow.querySelector('.media')
    this.mediaSlot = this.shadow.querySelector<HTMLSlotElement>('slot[name="media"]')

    // 遮罩关闭只响应 mask 本体：mask 与 dialog 是兄弟节点（模板同层并排），dialog 内点击
    // 冒泡路径本就不经过 mask，无需在 dialog 上 stopPropagation（那样会阻断 document 级
    // 根事件委托——React 等宿主收不到 dialog 内原生 click；点遮罩本体仍由下方处理器关闭）。
    this.mask?.addEventListener('click', () => {
      if (this.hasAttr('no-mask-close')) return
      this.close('mask')
    })
    this.cancelBtn?.addEventListener('click', () => this.close('cancel'))
    this.closeBtn?.addEventListener('click', () => this.close('close-btn'))
    this.maxBtn?.addEventListener('click', () => this.toggleMaximize())
    this.okBtn?.addEventListener('click', () => this.pressOk())

    // 可拖拽：标题栏 pointerdown 启动，move/up 监听在 document 保证指针移出仍跟随
    this.header?.addEventListener('pointerdown', (e) => this.startDrag(e as PointerEvent))

    // 命名插槽内容增减（slot 覆盖属性文案）时重刷双通道
    this.titleSlot?.addEventListener('slotchange', () => this.update())
    this.shadow.querySelector('.body slot')?.addEventListener('slotchange', () => this.update())
    this.footerSlot?.addEventListener('slotchange', () => this.update())
    this.descriptionSlot?.addEventListener('slotchange', () => this.update())
    this.mediaSlot?.addEventListener('slotchange', () => this.update())
    this.bindGlobalListeners()
  }

  // P22：capture 阶段记录指针位置（先于宿主 click 处理器触发，作为动画原点候选）
  private recordPointer = (e: Event): void => {
    const pe = e as PointerEvent
    this.pointerX = pe.clientX
    this.pointerY = pe.clientY
    this.pointerTime = performance.now()
  }

  // P19 fullscreen-breakpoint：视口尺寸变化时重算全屏态（仅在打开期间重算，避免空转）
  private onWindowResize = (): void => {
    if (this.hasAttr('visible')) this.update()
  }

  private onDocumentKey = (e: KeyboardEvent): void => {
    if (e.key === 'Enter') {
      // P21 confirm-on-enter：显式开启 + 无文本输入控件 + 焦点不在原生按钮上时回车=确定
      if (this.shouldConfirmOnEnter()) {
        e.preventDefault()
        this.pressOk()
      }
      return
    }
    if (e.key === 'Tab') this.trapFocus(e)
  }

  /** 摘除 document / window 全局监听与拖拽/触发器残留（幂等，供 cleanup 与重绑前调用） */
  private unbindGlobalListeners = (): void => {
    document.removeEventListener('pointerdown', this.recordPointer, true)
    window.removeEventListener('resize', this.onWindowResize)
    document.removeEventListener('keydown', this.onDocumentKey)
    document.removeEventListener('pointermove', this.onDrag)
    document.removeEventListener('pointerup', this.endDrag)
    document.removeEventListener('pointercancel', this.endDrag)
    if (this.triggerEl) {
      this.triggerEl.removeEventListener('click', this.onTriggerClick)
      this.triggerEl = null
    }
  }

  /**
   * 幂等绑定 document / window 全局监听（首连 bind 与断开重连 onReconnect 共用）：
   * 先摘后绑防重复触发，注册同一清理函数；二次断连/重连后监听净增为 0。
   */
  private bindGlobalListeners(): void {
    this.unbindGlobalListeners()
    document.addEventListener('pointerdown', this.recordPointer, true)
    window.addEventListener('resize', this.onWindowResize)
    document.addEventListener('keydown', this.onDocumentKey)
    this.onCleanup(this.unbindGlobalListeners)
  }

  /**
   * 「确定」语义统一入口（确定按钮点击 / P21 回车确认共用）：
   * - loading 中忽略（禁止重复触发）
   * - deferOkClose（命令式异步 onOk）：不自动关闭、只派发 oas-ok，由宿主决定关闭时机
   * - 声明式：走 close('ok') 完整关闭链（before-close 拦截 → oas-ok → 移除 visible）
   */
  private pressOk(): void {
    if (this.hasAttr('loading')) return
    if (this.deferOkClose) {
      this.emit('ok')
      return
    }
    this.close('ok')
  }

  /**
   * P21 回车确认判定：confirm-on-enter 显式开启（默认 false）、弹窗内无文本输入控件、
   * 且焦点不在原生交互控件上（避免与按钮原生 Enter 激活 / 输入流程冲突）。
   * 文本输入控件 = input(文本类) / textarea / select / contenteditable（radio/checkbox 不算）。
   */
  private shouldConfirmOnEnter(): boolean {
    if (!this.hasAttr('confirm-on-enter')) return false
    if (!this.hasAttr('visible')) return false
    if (!this.isTopmost()) return false
    const focusables = this.getFocusables()
    const hasTextInput = focusables.some((el) => {
      if (el.isContentEditable) return true
      const tag = el.tagName
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type
        return type !== 'radio' && type !== 'checkbox'
      }
      return false
    })
    if (hasTextInput) return false
    // 真实焦点（happy-dom 会把 shadow 焦点重定向为宿主，回退 shadowRoot.activeElement）
    const ae = this.resolveActive() ?? (document.activeElement as HTMLElement | null)
    if (ae && ae !== this && ae !== document.body) {
      // 焦点在按钮/链接/role=button 上：交还原生 Enter 激活，避免双触发
      if (ae instanceof HTMLButtonElement) return false
      if (ae.matches('a[href], [role="button"], input[type="radio"], input[type="checkbox"]')) {
        return false
      }
      if (this.isFocusable(ae) && focusables.includes(ae)) {
        // 对话框内的其他可聚焦控件（如可聚焦链接）不拦截
        return !ae.matches('a[href]')
      }
    }
    return true
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（mask 与 dialog 存在）后直接接管，跳过 shadow 重建。
   *  title 吸收下宿主无 title 属性（SSR 快照同此）——从快照标题区恢复缓存，
   *  防水合后首次 update 把标题清掉（aria-labelledby 指向的标题区不受影响） */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.mask')) return false
    if (!this.shadow.querySelector('.dialog')) return false
    const snapTitle = this.shadow.querySelector('[part="title"]')?.textContent ?? ''
    if (snapTitle !== '') this.titleCache = snapTitle
    this.bind()
    return true
  }

  private startDrag(e: PointerEvent): void {
    if (!this.hasAttr('draggable')) return
    // 全屏铺满视口，拖拽语义失效（优先级：fullscreen > draggable；断点自动全屏/最大化同判）
    if (this.effectiveFullscreen()) return
    if (e.button !== 0 && e.pointerType !== 'touch') return
    // 标题栏上的关闭/最大化按钮不触发拖动
    if ((e.target as Element | null)?.closest('[part="close"], .max-btn')) return
    e.preventDefault()
    const dialog = this.dialog
    if (!dialog) return
    const rect = dialog.getBoundingClientRect()
    this.dragging = true
    this.dragStartX = e.clientX
    this.dragStartY = e.clientY
    this.dragOriginLeft = rect.left
    this.dragOriginTop = rect.top
    this.setAttribute('dragging', '')
    // dragging 不在 observedAttributes（内部状态属性）——portal 态下镜像不会随 update 刷新，显式同步
    this.portalSession?.forwardVars()
    document.addEventListener('pointermove', this.onDrag)
    document.addEventListener('pointerup', this.endDrag)
    // 触摸被系统手势抢占/捕获丢失时只有 pointercancel（无 pointerup）：漏挂会把拖拽监听
    // 悬挂到组件销毁——无按键移动鼠标弹窗持续幽灵跟随。cancel 复用 endDrag 收尾（幂等守卫
    // + 末态补钳保持当前钳制位置，无松手副作用），对齐 slider/color-picker 先例
    document.addEventListener('pointercancel', this.endDrag)
  }

  /** P16 拖拽钳制：把候选坐标夹在视口内（可视带压缩时夹在可视带 8px 边距内，杜绝拖进键盘下方） */
  private clampToViewport(x: number, y: number): { x: number; y: number } {
    const dialog = this.dialog
    // 用布局宽高（offsetWidth/offsetHeight）而非 getBoundingClientRect：后者含 transform，
    // 开场缩放动画进行中会被低估几个像素，钳出的右/下缘随动画回稳越出视口
    const w = dialog?.offsetWidth ?? 0
    const h = dialog?.offsetHeight ?? 0
    if (typeof window !== 'undefined') {
      const rect = getViewportRect()
      if (this.isViewportShrunk(rect)) {
        const minX = rect.offsetLeft + VV_SAFE_GAP
        const minY = rect.offsetTop + VV_SAFE_GAP
        const maxX = Math.max(minX, rect.offsetLeft + rect.width - VV_SAFE_GAP - w)
        const maxY = Math.max(minY, rect.offsetTop + rect.height - VV_SAFE_GAP - h)
        return { x: Math.min(maxX, Math.max(minX, x)), y: Math.min(maxY, Math.max(minY, y)) }
      }
    }
    const layout = this.layoutViewportSize()
    const maxX = Math.max(0, layout.width - w)
    const maxY = Math.max(0, layout.height - h)
    return { x: Math.min(maxX, Math.max(0, x)), y: Math.min(maxY, Math.max(0, y)) }
  }

  private onDrag = (e: PointerEvent): void => {
    if (!this.dragging) return
    const dialog = this.dialog
    if (!dialog) return
    // 内联 left/top 覆盖 CSS 居中定位；清居中相关（margin auto/right/inset）防 margin auto
    // 与内联 left 冲突（居中已从 transform 改 margin auto 方案）
    dialog.style.transform = 'none'
    dialog.style.margin = '0'
    dialog.style.right = 'auto'
    dialog.style.inset = 'auto'
    const nextX = this.dragOriginLeft + e.clientX - this.dragStartX
    const nextY = this.dragOriginTop + e.clientY - this.dragStartY
    const { x, y } = this.clampToViewport(nextX, nextY)
    dialog.style.left = `${x}px`
    dialog.style.top = `${y}px`
    this.draggedPosition = { left: x, top: y }
  }

  private endDrag = (): void => {
    if (!this.dragging) return
    this.dragging = false
    this.removeAttribute('dragging')
    this.portalSession?.forwardVars()
    document.removeEventListener('pointermove', this.onDrag)
    document.removeEventListener('pointerup', this.endDrag)
    document.removeEventListener('pointercancel', this.endDrag)
    // 末态补钳：拖拽中的钳制用 pointermove 时刻的实时宽高，松手后内容/样式后 settle
    // 宽度可能微增几个像素，右/下边缘随之越出视口——按最终实际rect补钳一次兜底
    // （无布局环境 rect 全 0，补钳无意义且会误归零，跳过）
    const dialog = this.dialog
    if (dialog && dialog.style.left) {
      const rect = dialog.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        const { x, y } = this.clampToViewport(rect.left, rect.top)
        dialog.style.left = `${x}px`
        dialog.style.top = `${y}px`
        this.draggedPosition = { left: x, top: y }
      }
    }
  }

  /** 当前是否栈顶可见 modal（Esc/焦点陷阱/confirm-on-enter 只由栈顶接管；按打开序非 DOM 序） */
  private isTopmost(): boolean {
    if (!this.hasAttr('visible')) return false
    // 断连成员不接管：已渲染但被移出文档的 modal 即使残留栈内（时序缝隙/历史遗留），
    // 也不得劫持 Esc/焦点陷阱——否则文档内真正的栈顶 modal 关不掉
    if (!this.isConnected) return false
    // 从栈顶向下找第一个仍在文档中的可见成员为实际栈顶：跳过断连残留节点
    for (let i = modalStack.length - 1; i >= 0; i--) {
      const top = modalStack[i]!
      if (top.isConnected && top.hasAttr('visible')) return top === this
    }
    return false
  }

  /** 元素是否可聚焦（焦点陷阱候选） */
  private isFocusable(el: HTMLElement): boolean {
    return el.matches(
      'button:not([disabled]):not([hidden]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )
  }

  /**
   * 深度优先收集对话框内可聚焦元素：shadow 内元素 + slot 分配的 light DOM 树
   * （穿透嵌套自定义元素的 inner shadow）。保证 prompt 输入框等 light DOM 控件
   * 进入 Tab 陷阱序（PB5）。祖先带 hidden / display:none（如 no-footer 隐藏的内置
   * 按钮区）时整棵子树剔除——不可见控件不得占据陷阱圈的首末位（否则 Tab 循环
   * 以「永不聚焦的隐藏项」为边界，边界分支失效致焦点漏出对话框）。
   */
  private collectFocusables(node: Node, out: HTMLElement[], hiddenAncestor = false): void {
    if (node instanceof HTMLSlotElement) {
      const hidden = hiddenAncestor || node.hidden === true
      for (const n of node.assignedNodes()) this.collectFocusables(n, out, hidden)
      return
    }
    if (node instanceof HTMLElement) {
      const hidden = hiddenAncestor || node.hidden === true || this.isDisplayNone(node)
      if (!hidden && this.isFocusable(node)) out.push(node)
      if (node.shadowRoot) this.collectFocusables(node.shadowRoot, out, hidden)
      for (const c of node.children) this.collectFocusables(c, out, hidden)
      return
    }
    if (node instanceof ShadowRoot) {
      for (const c of node.children) this.collectFocusables(c, out, hiddenAncestor)
    }
  }

  /** 元素（及其祖先链上游由调用方累计）是否 display:none——happy-dom 等环境解析不出时按可见处理 */
  private isDisplayNone(el: HTMLElement): boolean {
    return typeof getComputedStyle === 'function' && getComputedStyle(el).display === 'none'
  }

  /**
   * 当前 modal 逻辑子树内子组件打开的 portal 宿主（不含 modal 自身 portal 宿主）：
   * 与 overlay-inert 共用 collectLogicalPortalHosts 单源判定——modal 内 breadcrumb 菜单 /
   * select 下拉 / popover 等默认 portal 面板虽挂在 body 级兄弟宿主，仍属本模态交互面；
   * 嵌套 modal 仅栈顶接管，且只收集本层逻辑子树（不把外层旁路浮层拉进内层圈）。
   */
  private getChildPortalHosts(): HTMLElement[] {
    const ownHost = this.portalSession?.host ?? null
    const hosts = collectLogicalPortalHosts(ownHost ? [this, ownHost] : [this])
    return ownHost ? hosts.filter((h) => h !== ownHost) : hosts
  }

  /** 对话框内可聚焦元素（modal 自身 + 各子组件 portal 宿主内控件，按 DOM 序去重合并；hidden/disabled 排除） */
  private getFocusables(): HTMLElement[] {
    const out: HTMLElement[] = []
    if (this.dialog) this.collectFocusables(this.dialog, out)
    const childHosts = this.getChildPortalHosts()
    if (childHosts.length > 0) {
      const seen = new Set(out)
      for (const host of childHosts) {
        if (!host.shadowRoot) continue
        const extra: HTMLElement[] = []
        this.collectFocusables(host.shadowRoot, extra)
        for (const el of extra) {
          if (seen.has(el)) continue
          seen.add(el)
          out.push(el)
        }
      }
    }
    return out
  }

  /**
   * 解析当前真实聚焦元素。
   * 真实浏览器对 open shadow DOM 返回内层元素；happy-dom 重定向为宿主（document.activeElement = host），
   * 需回退 shadowRoot.activeElement 获取真实焦点。
   */
  private resolveActive(): HTMLElement | null {
    const ae = document.activeElement
    if (!ae) return null
    // 陷阱圈收集的是穿透嵌套 shadow 的内层原生控件（如 oas-input 的内层输入框）：焦点落在
    // 嵌套自定义元素内时 document.activeElement 是宿主——继续向下解析到真实焦点控件，
    // 首末位比较才成立（否则 Tab/Shift+Tab 在圈边界的拦截失效，焦点漏出对话框）
    const descend = (el: HTMLElement): HTMLElement => {
      let cur = el
      while (cur.shadowRoot?.activeElement) cur = cur.shadowRoot.activeElement as HTMLElement
      return cur
    }
    if (this.dialog && this.dialog.contains(ae)) return descend(ae as HTMLElement)
    // portal 态：插槽内容聚焦在宿主 light DOM（不是 dialog 的 DOM 子代）——按可达区域识别；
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
    // 子组件 portal 宿主（如 modal 内 breadcrumb 菜单 / popover 面板）：宿主自身或桥接进宿主的
    // light DOM 子节点聚焦时，与 modal 自身 portal 宿主同规向下解析真实内层控件
    for (const childHost of this.getChildPortalHosts()) {
      if (childHost === ae || childHost.contains(ae)) {
        return descend(
          ae === childHost
            ? ((childHost.shadowRoot?.activeElement as HTMLElement) ?? (ae as HTMLElement))
            : (ae as HTMLElement),
        )
      }
    }
    // inline 模式：插槽内容是宿主元素的 light DOM 子节点（不在 dialog 子树）——同样识别并向下解析
    if (this.contains(ae)) return descend(ae as HTMLElement)
    if (ae === this) {
      const inner = this.shadow.activeElement as HTMLElement | null
      return inner ? descend(inner) : null
    }
    return null
  }

  /**
   * 焦点是否落在 modal 的可达区域：shadow 内元素，或 slot 分配的 light DOM 树
   * （含嵌套自定义元素，穿透其 inner shadow）。用于判断 Tab 是否逃逸出对话框——
   * 否则焦点在嵌套表单控件（如 slot 内 oas-input 的内层 input）时会被误判为逃逸并拉回。
   */
  private isWithinModalTree(node: Node | null): boolean {
    // portal 态：slot 分配的 light DOM 桥接在宿主元素（portal 宿主）内——向上爬链不会经过
    // 组件元素，需把 portal 宿主一并视为可达区域（否则插槽内控件聚焦被误判逃逸拉回）；
    // 子组件打开的 portal 宿主（菜单/下拉面板）同属本模态交互面，向上爬链命中即视为圈内
    const portalHost = this.portalSession?.host ?? null
    const childHosts = new Set(this.getChildPortalHosts())
    while (node) {
      if (node === this || node === this.shadow || node === portalHost) return true
      if (childHosts.size > 0 && node instanceof HTMLElement && childHosts.has(node)) return true
      if (node instanceof ShadowRoot) node = node.host
      else node = node.parentNode
    }
    return false
  }

  /**
   * active 是否落在「自带 Tab 焦点陷阱的内层子浮层」portal 宿主内：
   * 内层浮层（popover[trap-focus]/[modal]、command）打开时才挂 document keydown，监听序晚于
   * modal 首连注册的 onKey——若 modal 先在合并圈边界拦截并把焦点拉出内层浮层，内层 focusout
   * 会误关浮层或与其陷阱互相拉扯。命中时 modal 让位，交内层陷阱在自身面板内循环。
   */
  private isWithinTrappingChildPortal(active: HTMLElement | null): boolean {
    if (!active) return false
    const childHosts = new Set(this.getChildPortalHosts())
    if (childHosts.size === 0) return false
    let node: Node | null = active
    while (node) {
      if (node instanceof HTMLElement && childHosts.has(node)) {
        const owner = (node as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
        if (!owner?.isConnected || !owner.hasAttribute('open')) return false
        if (owner.tagName === 'OAS-POPOVER') {
          return owner.hasAttribute('trap-focus') || owner.hasAttribute('modal')
        }
        if (owner.tagName === 'OAS-COMMAND') return true
        return false
      }
      node = node instanceof ShadowRoot ? node.host : node.parentNode
    }
    return false
  }

  /** 焦点陷阱：Tab/Shift+Tab 在对话框内循环，焦点逃逸则拉回；多实例仅最上层接管；
   *  P8 no-mask（非模态）时关闭——用户可与页面其余部分交互（对齐 HTML dialog.show()） */
  private trapFocus(e: KeyboardEvent): void {
    if (!this.hasAttr('visible')) return
    if (!this.isTopmost()) return
    if (this.hasAttr('no-focus-trap')) return
    if (this.hasAttr('no-mask')) return
    const focusables = this.getFocusables()
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = this.resolveActive()
    // 内层自带 Tab 陷阱的浮层优先接管本次 Tab（含其面板内首末位回绕）
    if (this.isWithinTrappingChildPortal(active)) return
    // 逃逸判定：真实焦点不在 modal 树（shadow 或 slot 内容）内
    if (active == null && !this.isWithinModalTree(document.activeElement)) {
      // 焦点逃逸出对话框（含尚未移入）：Tab 拉回首个可聚焦元素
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

  /**
   * 关闭请求（确定/取消/✕/遮罩/Esc/编程）：cancelable oas-before-close 拦截，
   * preventDefault 则拦截并触发 shake 反馈（P23 提示「此路径不可关闭」），放行后移除
   * visible——由 update() 关闭边沿派发 oas-close（含来源/动作）+ 播关闭动画，
   * 动画结束派发 oas-closed（P3）。
   * 确定路径额外保留 oas-ok 事件（声明式确定点击的历史语义）。
   * programmatic（命令式 handle.close / destroyAllModal）绕过拦截——编程关闭必须可靠，
   * 宿主误拦截不得让 handle.close() 失效（对齐 drawer 的 api 关闭语义）。
   */
  close(source: ModalCloseSource): void {
    if (!this.hasAttr('visible')) return
    if (source !== 'programmatic' && !this.emit('before-close', { source }, { cancelable: true })) {
      this.shake()
      return
    }
    if (source === 'ok') this.emit('ok')
    this.pendingCloseSource = source
    this.removeAttribute('visible')
  }

  /** 公开：当前是否可见（同步查询，命令式销毁时序用） */
  get opened(): boolean {
    return this.isOpen
  }

  /** 公开：是否处于关闭动画中（命令式层据此判定是否需要等 oas-closed 后再销毁 DOM） */
  get closing(): boolean {
    return !this.isOpen && this.wasOpen
  }

  // ===== P3 开合动画与生命周期事件（oas-open → oas-opened；关闭 → oas-closed） =====

  /** 滚动锁尚未建立（未禁用锁且未持有句柄）时持锁 */
  private acquireScrollLock(): void {
    if (this.hasAttr('no-scroll-lock')) return
    if (!this.releaseScrollLock) this.releaseScrollLock = lockBodyScroll()
  }

  /** 打开边沿（同步）：入栈 → 锁滚动 → 记录来源焦点 → 聚焦 → 派发 open → 全栈层级重算 → 动画结束后派发 opened */
  private startOpen(): void {
    // 断连降级：已渲染但被移出文档的元素被设 visible 时只同步开态数据标记——不入栈、
    // 不持滚动锁、不压 Esc 层、不抢焦、不派发 open（断连元素无视觉无焦点语义，完整
    // 路径会让幽灵栈顶劫持 isTopmost、锁死页面滚动）。重连时由 onReconnect 补走完整路径
    if (!this.isConnected) {
      this.isOpen = true
      this.wasOpen = true
      return
    }
    this.isOpen = true
    this.wasOpen = true
    pushModalStack(this)
    this.acquireScrollLock()
    if (!this.releaseEscapeLayer) {
      this.releaseEscapeLayer = pushEscapeLayer({
        name: 'modal',
        // 与 Tab 陷阱同口径：只有 isTopmost（打开序栈顶）的 modal 才响应 Esc
        active: () => this.isTopmost(),
        // 层栈顶部即当前 modal：no-esc-close 要消费（不能穿透关掉下层），只是不关闭自己
        handle: () => {
          if (this.hasAttr('no-esc-close')) return true
          this.close('esc')
          return true
        },
      })
    }
    if (!this.hasAttr('no-mask')) {
      // P8 非模态不抢焦点（对齐 HTML dialog.show()，交互留在页面其余部分）；
      // top-layer showModal 已抢走焦点，取设施记录的挂载前活跃元素（焦点归还原点）
      this.previousFocus = this.portalSession?.preOpenFocus ?? (document.activeElement as HTMLElement)
      this.focusInitial()
    }
    this.deferredFocusRestore = false
    this.emit('open')
    // 全栈层级重算：新入栈成员按栈深取档，其余成员校准（幂等）
    syncModalStackZ()
    this.applyClickOrigin()
    this.emitOnAnimEnd(
      () => {
        this.emit('opened')
        this.emit('after-open')
      },
      () => this.isOpen,
    )
  }

  /**
   * 焦点还原（dialog 焦点返回契约）：优先宿主自身 `focus()`；
   * 宿主是不可聚焦的自定义元素（如 oas-button，宿主无 tabindex、未开 delegatesFocus）时，
   * 退化到其 shadow 内第一个可聚焦控件——否则从这类组件打开对话框时，关闭后焦点会丢到 body。
   */
  private restoreFocus(target: HTMLElement | null): void {
    if (!target) return
    target.focus()
    const landed = document.activeElement
    if (landed === target || (landed instanceof Node && target.contains(landed))) return
    const inner = this.firstVisibleFocusable(target.shadowRoot)
    inner?.focus()
  }

  /**
   * shadow 内第一个「真正可聚焦」的控件：排除 disabled / hidden 属性，且排除 CSS 隐藏
   * （display:none 的元素 focus() 是 no-op——modal 的 .max-btn 默认 hidden，曾致嵌套对话框
   * 焦点还原落到它而失败掉 body）。
   */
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

  /**
   * 关闭边沿：同步部分对齐一期时序（焦点还原 → 重置拖拽/原点 → 关闭事件 → 解锁），
   * 随后播关闭动画，动画结束由 emitOnAnimEnd 回调 onClosed（oas-closed + 可选销毁内容）。
   */
  private finishClose(): void {
    this.isOpen = false
    this.pendingInitialFocus = false
    this.initialFocusFallbackEl = null
    // 关闭边沿先级联收起逻辑子树内非模态子浮层：防关闭动画期间子浮层悬在遮罩上，
    // 及 portal="off" 模态关闭后子组件 body 级宿主残留可见
    this.closeChildOverlays()
    // 关闭即出栈：Esc 逐层关与焦点陷阱立即让位下层 modal（动画结束后不再重复出栈）
    removeModalStack(this)
    syncModalStackZ()
    // 焦点归属守卫（drawer 同款）：焦点已在别处生效（上层浮层的陷阱/用户点击）且不在
    // 本层可达区域内 → 尊重现状不归还（此时本层是被编程关闭的下层，归还反而把焦点从上层
    // 抢出）；焦点在本层内或 body（本层刚隐藏失焦）→ 归还到打开前位置。可达区判定用
    // isWithinModalTree（含 portal 宿主与插槽内容——portal 态插槽聚焦物理不在组件子树）。
    if (this.portalSession?.backend === 'top-layer') {
      // 顶层模态在关闭动画播完前 dialog 仍开着（背景原生 inert），此刻 focus 触发元素会被
      // 屏蔽成 no-op——归还延迟到 onClosed 的 destroyPortal()（dialog.close）之后
      this.deferredFocusRestore = this.previousFocus != null
    } else {
      const ae = document.activeElement
      const focusOwnedElsewhere = !!ae && ae !== document.body && !this.isWithinModalTree(ae)
      if (!focusOwnedElsewhere) this.restoreFocus(this.previousFocus)
      this.previousFocus = null
      this.deferredFocusRestore = false
    }
    if (this.dragging) this.endDrag()
    this.draggedPosition = null
    const dialog = this.dialog
    if (dialog) {
      // 可视带压缩态保留夹取 top/left 至 onClosed，防关闭过渡首帧跳回 CSS 初始位；
      // 拖拽写入的覆盖内联（right:auto / inset:auto / margin:0）随非压缩路径的关闭收尾清零：
      // 残留 right:auto + margin:0 会压过 CSS 的 inset-inline:0 + margin-inline:auto 水平居中
      // （重开钉死左缘），centered 下 margin:0 还压掉 margin:auto 垂直居中。压缩态此处不动
      // 内联几何，由 onClosed → clearViewportFit 在关闭过渡结束后统一清零（margin/right/bottom
      // 同口径，无孪生路径漏清）。inset 简写须显式清（happy-dom 等环境不做简写→长手展开）。
      if (!this.vvApplied) {
        dialog.style.left = ''
        dialog.style.top = ''
        dialog.style.right = ''
        dialog.style.bottom = ''
        dialog.style.inset = ''
        dialog.style.margin = ''
        dialog.style.marginTop = ''
        dialog.style.marginBottom = ''
        dialog.style.marginLeft = ''
        dialog.style.marginRight = ''
      }
      dialog.style.transform = ''
      dialog.style.removeProperty('--oas-modal-origin-x')
      dialog.style.removeProperty('--oas-modal-origin-y')
    }
    const source = this.pendingCloseSource
    this.pendingCloseSource = 'programmatic'
    // 关闭事件：detail 全量携带来源与动作（P12/A32）；非确定路径保留 oas-cancel 旧语义
    this.emit('close', { source, action: CLOSE_ACTION[source] })
    if (source !== 'ok') this.emit('cancel')
    this.releaseScrollLock?.()
    this.releaseScrollLock = null
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
    this.emitOnAnimEnd(
      () => this.onClosed(),
      () => !this.isOpen,
    )
  }

  /**
   * 关闭边沿级联收起本模态逻辑子树内的非模态子浮层（默认 portal 与 portal="off" 同规）：
   * - open 属性族（popover / tooltip / hover-card / tour / citation 等）经宿主写属性口径移除 open，
   *   子组件静默吸收，不误发 oas-cancel / oas-finish / oas-open-change（tour 外部移除 open
   *   按既有契约派发 oas-destroy 生命周期事件）；
   * - select / tree-select 双模展开走 open=false 静默收起；breadcrumb 调 closeDropdowns()；
   *   command 调 closeSilent()（不发 open-change、不抢跑 previousFocus 回焦）；
   * - tooltip / popover / popconfirm 的 virtual 模式（虚锚点、open 完全由宿主控制，与 Esc 层 /
   *   外点关闭同口径）不参与级联收起：modal 关闭不篡改宿主受控 open 状态。
   *   注意 select / tree-select / command 等组件的 virtual 是虚拟滚动，语义不同，照常收起；
   * - 作用域取「组件壳 + 自身 portal 宿主 + 逻辑子树多跳子 portal 宿主及其 __overlayPortalOwner」
   *   （覆盖子组件 shadow 内自建浮层），并以 closestLogicalOverlay(el, 'oas-modal') === this
   *   过滤，归属嵌套子 modal 的浮层不越级收；
   * - 嵌套 oas-modal / oas-drawer 不在选择器内：嵌套模态有独立栈与生命周期，父关不连带关子模态。
   */
  private closeChildOverlays(): void {
    const ownHost = this.portalSession?.host ?? null
    const childHosts = collectLogicalPortalHosts(ownHost ? [this, ownHost] : [this])
    const scopes: ParentNode[] = [this, ...(ownHost ? [ownHost] : []), ...childHosts]
    const selector =
      'oas-breadcrumb, oas-popover, oas-tooltip, oas-hover-card, oas-citation, oas-select, oas-tree-select, oas-command, oas-tour, ' +
      'oas-dropdown, oas-popconfirm, oas-cascader, oas-auto-complete, oas-combobox, ' +
      'oas-date-picker, oas-time-picker, oas-color-picker'
    const seen = new Set<Element>()
    const closeOne = (el: Element): void => {
      if (seen.has(el)) return
      seen.add(el)
      // 仅收归属本层 modal 的子浮层；嵌套子 modal 内的浮层由内层自身关闭边沿处理
      if (closestLogicalOverlay(el, 'oas-modal') !== this) return
      if (el.tagName === 'OAS-BREADCRUMB') {
        ;(el as HTMLElement & { closeDropdowns?: () => void }).closeDropdowns?.()
      } else if (el.tagName === 'OAS-COMMAND') {
        ;(el as HTMLElement & { closeSilent?: () => void }).closeSilent?.()
      } else if (el.tagName === 'OAS-SELECT' || el.tagName === 'OAS-TREE-SELECT') {
        // select / tree-select 双模展开：open 属性受控 + 无属性时内部 openState 非受控；
        // 写 open=false 同时收起两路且不派发 oas-open-change
        ;(el as HTMLElement & { open: boolean }).open = false
      } else if (
        (el.tagName === 'OAS-TOOLTIP' || el.tagName === 'OAS-POPOVER' || el.tagName === 'OAS-POPCONFIRM') &&
        el.hasAttribute('virtual')
      ) {
        // virtual 模式（虚锚点）：open 完全由宿主控制，modal 关闭不改写宿主受控状态
      } else if (el.hasAttribute('open')) {
        el.removeAttribute('open')
      }
    }
    for (const scope of scopes) {
      for (const el of scope.querySelectorAll(selector)) closeOne(el)
    }
    // 子组件 shadow 模板内自建的浮层不在 light DOM 查询范围：portal 宿主 __overlayPortalOwner 直接纳入候选
    for (const host of childHosts) {
      const owner = (host as HTMLElement & { __overlayPortalOwner?: Element }).__overlayPortalOwner
      if (owner?.matches(selector)) closeOne(owner)
    }
  }

  /** 关闭动画完成：oas-closed（兼容别名）+ oas-after-close（规范名，对齐 after-* 家族）+ destroy-on-close 清空 light DOM 内容 */
  private onClosed(): void {
    this.emit('closed')
    this.emit('after-close')
    // 关闭过渡已在 portal 内播完（会话保留至动画结束），此处回收：插槽节点还原宿主、宿主移除
    this.destroyPortal()
    this.clearViewportFit()
    const pendingFocus = this.previousFocus
    this.previousFocus = null
    if (this.deferredFocusRestore) {
      this.deferredFocusRestore = false
      if (pendingFocus) {
        const ae = document.activeElement
        const focusOwnedElsewhere =
          !!ae && ae !== document.body && ae !== document.documentElement && !this.isWithinModalTree(ae)
        if (!focusOwnedElsewhere) this.restoreFocus(pendingFocus)
      }
    }
    this.wasOpen = false
    if (this.hasAttr('destroy-on-close')) this.replaceChildren()
  }

  /** 打开聚焦目标（一期行为保持）：initial-focus 优先 → focus-ok → 缺省取消按钮 → 回退 ok/✕ */
  private focusInitial(): void {
    let target: HTMLElement | null = null
    const initSel = this.getAttr('initial-focus')
    if (initSel) {
      // portal 态：light DOM 兜底查询走宿主元素（桥接插槽内容在 portal 宿主 light DOM）
      target =
        this.dialog?.querySelector<HTMLElement>(initSel) ??
        this.querySelector<HTMLElement>(initSel) ??
        this.portalSession?.host.querySelector<HTMLElement>(initSel) ??
        null
    }
    this.pendingInitialFocus = !!initSel && !target
    if (!target && this.hasAttr('focus-ok')) {
      target = this.okBtn
    } else if (!target && this.cancelBtn && !this.hasAttr('no-cancel')) {
      target = this.cancelBtn
    }
    if (!target) target = this.okBtn ?? this.closeBtn
    target?.focus()
    // 记录实际获得焦点的回退控件（深活动元素）：后续异步补入 initial-focus 目标时，
    // 仅当焦点仍在该回退控件（或 body/组件壳/宿主）才补焦；用户已 Tab 到其他控件则不抢焦
    this.initialFocusFallbackEl = this.pendingInitialFocus ? this.resolveDeepActiveElement() : null
  }

  /**
   * P22 点击位置动画原点：打开瞬间若存在「足够新且在视口内」的指针记录，
   * 把 transform-origin（CSS 变量）指向该点击点（缩放从点击处展开）；否则回退 center。
   */
  private applyClickOrigin(): void {
    const dialog = this.dialog
    if (!dialog || typeof window === 'undefined') return
    const age = performance.now() - this.pointerTime
    const fresh = this.pointerTime > 0 && age <= OASModal.ORIGIN_MAX_AGE
    const inside =
      this.pointerX >= 0 &&
      this.pointerX <= window.innerWidth &&
      this.pointerY >= 0 &&
      this.pointerY <= window.innerHeight
    if (!fresh || !inside) {
      dialog.style.removeProperty('--oas-modal-origin-x')
      dialog.style.removeProperty('--oas-modal-origin-y')
      return
    }
    const rect = dialog.getBoundingClientRect()
    dialog.style.setProperty('--oas-modal-origin-x', `${this.pointerX - rect.left}px`)
    dialog.style.setProperty('--oas-modal-origin-y', `${this.pointerY - rect.top}px`)
  }

  /** 取消在途动画的监听与兜底定时器（幂等；新一轮动画开始/断连时调用） */
  private clearPendingAnim(): void {
    const cleanup = this.pendingAnimCleanup
    this.pendingAnimCleanup = null
    cleanup?.()
  }

  /**
   * 动画结束监听：transitionend（只认对话框自身）或兜底计时二选一；
   * transition="none"（无过渡可播）→ 同步回调，命令式销毁时序无 timer 依赖。
   * animSeq 自增使快速开关时旧回调失效（防串扰）；新一轮动作先清理上一轮残留监听/定时器。
   */
  private emitOnAnimEnd(cb: () => void, guard: () => boolean): void {
    const dialog = this.dialog
    const seq = ++this.animSeq
    this.clearPendingAnim()
    if (this.getAttr('transition') === 'none' || !dialog) {
      if (guard()) cb()
      return
    }
    let done = false
    const cleanup = (): void => {
      clearTimeout(timer)
      dialog.removeEventListener('transitionend', onEnd)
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
      // 只认对话框自身的 transform/opacity 过渡：visibility 为 0s 离散切换，
      // 其 transitionend 会立即触发（若算完成会让 opened/closed 提前派发）
      if (e.target !== dialog) return
      const prop = (e as TransitionEvent).propertyName
      if (prop === 'visibility') return
      finish()
    }
    const timer = setTimeout(finish, this.animFallbackMs(dialog))
    dialog.addEventListener('transitionend', onEnd)
    this.pendingAnimCleanup = cleanup
  }

  /** 动画时长（reduced-motion 降级为 0；CSS 同步关闭过渡，计时只作兜底） */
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

  // ===== P19 尺寸预设 + fullscreen-breakpoint 断点 =====

  /** 尺寸解析：显式 width 优先于 size 预设（sm/lg，等价接受 small/large）；非法 size 回退空串（CSS 主题默认） */
  private resolveDimension(): string {
    const explicit = this.getAttr('width')
    if (explicit) return explicit
    const sizeKey = normalizeShortSize(this.getAttr('size'), '')
    return sizeKey === 'sm' || sizeKey === 'lg' ? OASModal.SIZE_PRESETS[sizeKey] : ''
  }

  /** fullscreen-breakpoint 命中：视口宽度低于阈值（px 数值）自动全屏 */
  private bpFullscreen(): boolean {
    const bp = Number(this.getAttr('fullscreen-breakpoint'))
    if (!Number.isFinite(bp) || bp <= 0 || typeof window === 'undefined') return false
    return window.innerWidth < bp
  }

  // ===== z-index（P1-15：显式层级覆盖，对齐 drawer applyZ 同构） =====

  /**
   * z-index 计算：显式 z-index 属性覆盖默认 modal 档位（--oas-z-modal）；
   * 两种取值都叠加在 config-provider 的 --oas-z-index-base 起始值之上（层序共存）。
   * 显式 z-index 保持既有行为逐字节不变（calc(base) / calc(base+1)，不叠加栈深偏移——
   * 使用方自管层级语义）；缺省档位按打开序栈深递增：level=0 保持 calc(base)/calc(base+1)，
   * level>0 mask/dialog 各占一档（level*2 / level*2+1，多 modal 同开不撞车）。
   * 真实浏览器运行时协调：只在打开边沿与栈序变化时做一轮（栈深指纹判定）——检测既有活跃
   * 浮层最大计算层级 ≥ 自身名义档位时记下协调偏移，后续普通 update 复用偏移不再重测。
   * 每次 update 都重测会让「打开后才展开的内部下拉」（select 等 portal 宿主，portal 态下
   * 桥接在宿主 light DOM、不在组件物理子树）被误当外部高层，遮罩自抬盖住自家下拉。
   * happy-dom 解析不出 calc() 数值（NaN）→ 协调零偏移，回落确定性公式，单测稳定。
   * 仅栈顶可见成员参与协调——非栈顶成员若也按 maxZ 抬升，全栈重算时会互相越位破坏 LIFO。
   */
  applyZ(): void {
    const explicit = this.getAttr('z-index')
    const explicitNum = explicit !== '' && Number.isFinite(Number(explicit)) ? Number(explicit) : null
    const base =
      explicitNum !== null
        ? `var(--oas-z-index-base, 0) + ${explicitNum}`
        : `var(--oas-z-index-base, 0) + var(--oas-z-modal, 1050)`
    const level = Math.max(0, modalStack.indexOf(this))
    const visible = this.hasAttr('visible')
    if (visible && modalStack.length > 0 && modalStack[modalStack.length - 1] === this) {
      if (this.zCoordinatedLevel !== modalStack.length) {
        this.zCoordinatedLevel = modalStack.length
        const nominal = this.nominalTierZ(explicitNum, level)
        const maxZ = Number.isFinite(nominal) ? getActiveOverlayMaxZ(this) : NaN
        this.zOffset = Number.isFinite(maxZ) && Number.isFinite(nominal) && maxZ >= nominal ? maxZ + 1 - nominal : 0
      }
    } else {
      // 关闭或非栈顶：关闭即清零（下次打开重测）；非栈顶保留自身已记忆偏移
      if (!visible || modalStack.length === 0) {
        this.zOffset = 0
        this.zCoordinatedLevel = -1
      }
    }
    const tail = explicitNum === null ? level * 2 + this.zOffset : this.zOffset
    if (this.mask) {
      this.mask.style.zIndex = tail > 0 ? `calc(${base} + ${tail})` : `calc(${base})`
    }
    if (this.dialog) {
      this.dialog.style.zIndex = `calc(${base} + ${tail + 1})`
    }
    // portal 宿主跟随 mask 档位（append-to 模式：宿主 z 落根层叠上下文，替代旧裸宿主 z=0 锁死）
    this.syncPortalZ()
  }

  /**
   * 名义档位数值（--oas-z-index-base + 档位/显式值 + 栈深偏移）：真实浏览器按 computed
   * 自定义属性解析，缺省 token 镜像 CSS var() 回退值（主题只定义 --oas-z-modal，
   * --oas-z-index-base 是 config-provider 可选覆盖、CSS 回退 0）；happy-dom 无主题注入时
   * 层坐标解析不出数值由 maxZ=NaN 兜底跳过协调。显式 z-index 不叠加栈深偏移（与写入值
   * 的既有行为一致）。
   */
  private nominalTierZ(explicitNum: number | null, level: number): number {
    if (typeof getComputedStyle !== 'function' || !this.mask) return NaN
    const cs = getComputedStyle(this.mask)
    const parseOr = (raw: string, fallback: number): number => {
      const n = Number.parseInt(raw, 10)
      return Number.isFinite(n) ? n : fallback
    }
    const baseNum = parseOr(cs.getPropertyValue('--oas-z-index-base'), 0)
    const tierNum = explicitNum ?? parseOr(cs.getPropertyValue('--oas-z-modal'), 1050)
    return explicitNum !== null ? baseNum + tierNum : baseNum + tierNum + level * 2
  }

  /** 生效全屏态：显式 fullscreen 属性 ∪ 断点自动全屏 ∪ maximizable 最大化态
   * （最大化等同 fullscreen 语义，update 里统一写 data-fullscreen） */
  private effectiveFullscreen(): boolean {
    return this.maximized || this.hasAttr('fullscreen') || this.bpFullscreen()
  }

  // ===== maximizable 最大化/还原 =====

  /** 最大化/还原切换：先同步 DOM（data-fullscreen 等），再派发 oas-maximize（detail.maximized） */
  private toggleMaximize(): void {
    this.maximized = !this.maximized
    this.update()
    this.emit('maximize', { maximized: this.maximized })
  }

  /**
   * 最大化/还原按钮的无障碍名：走 locale（`modal.maximize` / `modal.restore`）；
   * i18n 包收录该 key 前 t() 回退 key 本身——组件侧英文兜底（收录后自动跟随 locale）。
   */
  private maximizeLabel(): string {
    const key = this.maximized ? 'modal.restore' : 'modal.maximize'
    const label = this.t(key)
    return label === key ? (this.maximized ? 'Restore' : 'Maximize') : label
  }

  // ===== P18 声明式 trigger（语法糖：仅 setAttribute('visible')，不动受控模型） =====

  private onTriggerClick = (): void => {
    if (!this.hasAttr('visible')) this.setAttribute('visible', '')
  }

  /** inert-background 开关：缺省 on；显式 off 回退不改背景（浮层宿主表面适配 ②） */
  private inertBackgroundOn(): boolean {
    return this.getAttr('inert-background', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 背景 inert 同步（update 末尾调用）：visible + 模态（无 no-mask）+ 已连接 + 开关 on 时
   * 持有句柄；portal 宿主变化（动态挂载/迁移 append-to）时刷新豁免根——共享层对同模态
   * 重复获取原位更新 `getPortalHost` 并作废旧句柄，不重排栈序（下层模态热拆 append-to
   * 不得抢走上层模态的栈顶）。
   * 关闭/切 off/断连即时释放——断连态 update 重入（slotchange 复活路径）由 isConnected
   * 门控只走释放分支，防止被移除的元素在微任务里重新屏蔽背景。
   */
  private syncModalInert(): void {
    // top-layer 模态由浏览器原生屏蔽背景，不重复手动 acquire（已有手动句柄同步释放）；
    // 环境不支持 showModal 回退 portal 后端时恢复手动 inert
    const topLayer = this.portalSession?.backend === 'top-layer'
    const want =
      !topLayer && this.hasAttr('visible') && !this.hasAttr('no-mask') && this.isConnected && this.inertBackgroundOn()
    const host = this.portalSession?.host ?? null
    if (want && (!this.releaseModalInert || this.inertPortalHost !== host)) {
      this.inertPortalHost = host
      this.releaseModalInert = acquireModalInert(this, { getPortalHost: () => this.portalSession?.host ?? null })
    } else if (!want && this.releaseModalInert) {
      this.releaseModalInert()
      this.releaseModalInert = null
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

  /** visualViewport 变化 → rAF 节流走 update（幂等同步全屏/居中/宽度后重算可视带夹取） */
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

  /**
   * 读取声明的 max-height / max-width（px）：调用前须先清掉本轮夹取内联，避免读到自身回写值。
   * 真实浏览器 computed 已把 vh/dvh/var() 解析成 px；无布局环境回退解析宿主变量或 CSS 默认比例。
   */
  private resolveDeclaredCap(prop: 'maxHeight' | 'maxWidth', fallbackRatio: number): number {
    const dialog = this.dialog
    const layoutSize = prop === 'maxHeight' ? window.innerHeight : window.innerWidth
    if (dialog && typeof getComputedStyle === 'function') {
      const px = /^(\d+(?:\.\d+)?)px$/.exec(getComputedStyle(dialog)[prop].trim())
      if (px) return Number.parseFloat(px[1]!)
      if (prop === 'maxHeight') {
        const rawVar = getComputedStyle(this).getPropertyValue('--oas-modal-max-height').trim()
        const parsed = this.parseLengthPx(rawVar, layoutSize)
        if (parsed !== null) return parsed
      }
    }
    return layoutSize * fallbackRatio
  }

  /** 简单长度换算（px / vh / dvh / vw / %）；calc / rem 等无法静态换算时返回 null 走回退 */
  private parseLengthPx(raw: string, base: number): number | null {
    const m = /^(\d+(?:\.\d+)?)(px|vh|dvh|vw|%)?$/i.exec(raw.trim())
    if (!m) return null
    const n = Number.parseFloat(m[1]!)
    const unit = (m[2] ?? 'px').toLowerCase()
    return unit === 'px' ? n : (n / 100) * base
  }

  /** 清除本轮可视带夹取写入的内联样式（不触碰 width/size；有用户拖拽落点时还原拖拽位置） */
  private clearViewportFit(): void {
    if (!this.vvApplied) return
    this.vvApplied = false
    const dialog = this.dialog
    if (!dialog) return
    dialog.style.top = ''
    dialog.style.right = ''
    dialog.style.bottom = ''
    dialog.style.maxHeight = ''
    dialog.style.maxWidth = ''
    dialog.style.minWidth = ''
    dialog.style.marginTop = ''
    dialog.style.marginBottom = ''
    dialog.style.marginLeft = ''
    dialog.style.marginRight = ''
    // 拖拽写入的 inset:auto 简写一并清零（真实浏览器清四长手后简写自动消失，此处显式清
    // 兜底 happy-dom 等不做简写→长手展开的环境，避免单测 mock 可视带场景残留 cssText）
    dialog.style.inset = ''
    if (this.effectiveFullscreen() || this.vvWroteFullscreen) {
      dialog.style.height = ''
    }
    this.vvWroteFullscreen = false
    if (this.effectiveFullscreen()) {
      dialog.style.left = ''
      dialog.style.width = ''
    } else if (this.draggedPosition) {
      dialog.style.left = `${this.draggedPosition.left}px`
      dialog.style.top = `${this.draggedPosition.top}px`
      dialog.style.right = 'auto'
      dialog.style.bottom = 'auto'
      dialog.style.margin = '0'
    } else {
      dialog.style.left = ''
    }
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

  /** 把 .dialog 夹取进可视带（留 VV_SAFE_GAP 边距）；遮罩保持全屏覆盖以屏蔽带外交互 */
  private applyViewportFit(rect: ViewportRect): void {
    const dialog = this.dialog
    if (!dialog || typeof window === 'undefined') return
    const layout = this.layoutViewportSize()
    const bandLeft = rect.offsetLeft
    const bandTop = rect.offsetTop
    const bandRight = bandLeft + rect.width
    const bandBottom = bandTop + rect.height

    // 先撤上一轮夹取上限再读声明值，防 getComputedStyle 读到自身回写值形成收敛锁死
    dialog.style.maxHeight = ''
    dialog.style.maxWidth = ''
    this.vvApplied = true

    if (this.effectiveFullscreen()) {
      this.vvWroteFullscreen = true
      dialog.style.top = `${bandTop}px`
      dialog.style.left = `${bandLeft}px`
      dialog.style.right = 'auto'
      dialog.style.bottom = 'auto'
      dialog.style.width = `${rect.width}px`
      dialog.style.height = `${rect.height}px`
      dialog.style.minWidth = '0px'
      dialog.style.maxWidth = `${rect.width}px`
      dialog.style.maxHeight = `${rect.height}px`
      dialog.style.margin = '0'
      return
    }
    if (this.vvWroteFullscreen) {
      // 退出 fullscreen / 最大化还原：清除上一轮全屏写入的 height 与 margin（下方按需重建）
      this.vvWroteFullscreen = false
      dialog.style.height = ''
      dialog.style.margin = ''
    }

    const availLeft = bandLeft + VV_SAFE_GAP
    const availTop = bandTop + VV_SAFE_GAP
    const availRight = bandRight - VV_SAFE_GAP
    const availBottom = bandBottom - VV_SAFE_GAP
    const declaredMaxWidth = this.resolveDeclaredCap('maxWidth', 0.9)
    const declaredMaxHeight = this.resolveDeclaredCap('maxHeight', 0.9)
    // 放开 CSS min-width:360px，捏合缩放窄可视带（<360px）下 max-width 才能生效不横向溢出
    dialog.style.minWidth = '0px'
    dialog.style.maxWidth = `${Math.max(0, Math.min(declaredMaxWidth, availRight - availLeft))}px`
    dialog.style.maxHeight = `${Math.max(0, Math.min(declaredMaxHeight, availBottom - availTop))}px`

    // 与 CSS 特异性一致：position="top" 规则后置压过 data-centered
    const centered = this.hasAttr('centered') && this.getAttr('position') !== 'top'
    const box = dialog.getBoundingClientRect()
    const w = dialog.offsetWidth || box.width

    if (centered && !this.draggedPosition && !this.dragging) {
      // 可视带内居中交给 CSS margin:auto：top/bottom 限定可视带边界，max-height 小于带高时
      // 触发 CSS 2.1 §10.7 规则 2 把剩余空间均分给上下 auto margin——无需 JS 测高（首开同步
      // 布局瞬态/后续插槽内容增减均自动保持居中），且不写 transform（不成为后代 fixed 包含块）
      dialog.style.top = `${bandTop}px`
      dialog.style.bottom = `${Math.max(0, layout.height - bandBottom)}px`
      dialog.style.marginTop = ''
      dialog.style.marginBottom = ''
    } else {
      const h = dialog.offsetHeight || box.height
      let top: number
      if (this.dragging) {
        top = Number.parseFloat(dialog.style.top) || box.top
      } else if (this.draggedPosition) {
        top = Math.min(Math.max(availTop, this.draggedPosition.top), Math.max(availTop, availBottom - h))
      } else {
        const declaredTop = this.getAttr('position') === 'top' ? 0 : 100
        top = Math.max(declaredTop, availTop)
      }
      dialog.style.top = `${top}px`
      dialog.style.bottom = ''
      dialog.style.marginTop = ''
      dialog.style.marginBottom = ''
      dialog.style.maxHeight = `${Math.max(0, Math.min(declaredMaxHeight, availBottom - top))}px`
    }

    // 水平方向：拖拽（含 centered 拖拽后）两轴统一按用户落点夹取；可视带横向偏离布局视口时
    // 在带内居中（不用 transform，避免成为后代 fixed 包含块）；纯纵向键盘压缩保持 CSS auto 居中
    if (this.dragging) return
    if (this.draggedPosition) {
      const left = Math.min(Math.max(availLeft, this.draggedPosition.left), Math.max(availLeft, availRight - w))
      dialog.style.left = `${left}px`
      dialog.style.right = 'auto'
      dialog.style.marginLeft = '0'
      dialog.style.marginRight = '0'
    } else if (bandLeft > VV_SHRINK_EPSILON || bandRight < layout.width - VV_SHRINK_EPSILON) {
      const left = bandLeft + Math.max(VV_SAFE_GAP, (rect.width - w) / 2)
      dialog.style.left = `${left}px`
      dialog.style.right = 'auto'
      dialog.style.marginLeft = '0'
      dialog.style.marginRight = '0'
    } else {
      dialog.style.left = ''
      dialog.style.right = ''
      dialog.style.marginLeft = ''
      dialog.style.marginRight = ''
    }
  }

  /** 可视带适配定态（update 末尾调用）：visible && isConnected 时订阅并按需夹取，否则退订（关闭动画后清零） */
  private syncViewportFit(visible: boolean): void {
    const active = visible && this.isConnected && typeof window !== 'undefined'
    if (!active) {
      this.unbindViewportFit()
      // 关闭动画期间保留夹取内联，防对话框在关闭过渡首帧跳回布局视口；onClosed / 断连再清。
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

  /** trigger 绑定：按属性值解析元素并挂点击监听；元素不存在时静默（下次 update 重试） */
  private syncTrigger(): void {
    const id = this.getAttr('trigger')
    if (id === this.lastTriggerId && this.triggerEl) return
    if (this.triggerEl) {
      this.triggerEl.removeEventListener('click', this.onTriggerClick)
      this.triggerEl = null
    }
    this.lastTriggerId = id
    if (!id) return
    const target = document.getElementById(id)
    if (!target) return
    target.addEventListener('click', this.onTriggerClick)
    this.triggerEl = target
  }

  // ===== P23 shake 防误关反馈 =====

  private shakeTimer: ReturnType<typeof setTimeout> | null = null
  private shake(): void {
    const dialog = this.dialog
    if (!dialog) return
    // 移除 + 强制重排再添加，保证连续拦截也能重播
    dialog.classList.remove('oas-shake')
    void dialog.offsetWidth
    dialog.classList.add('oas-shake')
    if (this.shakeTimer) clearTimeout(this.shakeTimer)
    this.shakeTimer = setTimeout(() => dialog.classList.remove('oas-shake'), SHAKE_MS)
  }

  protected override update(): void {
    const dialog = this.dialog
    if (!dialog) return
    // 子节点观察器幂等挂载（断连 cleanup 置 null 后，重连 update 重建）
    this.ensureLightChildObserver()
    const visible = this.hasAttr('visible')
    const okBtn = this.okBtn
    const cancelBtn = this.cancelBtn
    const loading = this.hasAttr('loading')
    // 滚动边缘指示仅真可滚时启用（见 .body 样式注释）；经 dialog 引用查询——portal 态下
    // dialog 已搬入宿主 shadow，this.shadow.querySelector 找不到它
    const bodyEl = this.dialog?.querySelector('.body')
    bodyEl?.toggleAttribute('data-scrollable', bodyEl.scrollHeight > bodyEl.clientHeight + 1)

    // P3 可见性数据态先行：data-open/data-closed 驱动 CSS 过渡；mask 显隐（P8）同步
    // （先落数据态再走边沿副作用，打开聚焦时元素已处于可见态可被真实浏览器聚焦）
    if (visible) {
      dialog.setAttribute('data-open', '')
      dialog.removeAttribute('data-closed')
    } else {
      dialog.removeAttribute('data-open')
      dialog.setAttribute('data-closed', '')
    }
    const mask = this.mask
    if (mask) {
      if (visible) mask.setAttribute('data-open', '')
      else mask.removeAttribute('data-open')
      // P8 no-mask：遮罩不渲染（非模态，通知/画布类浮层场景）
      mask.hidden = this.hasAttr('no-mask')
    }
    // no-mask（非模态）aria-modal=false——页面可交互时不向读屏谎报模态
    // （对齐 dialog.show() 语义与 drawer no-mask 同款修复）
    dialog.setAttribute('aria-modal', this.hasAttr('no-mask') ? 'false' : 'true')

    // portal / append-to 会话同步（会话同步先行，对齐移动抽屉先例）：开→整层落位宿主后再走
    // 打开边沿（聚焦/开合动画在 portal 内生效）；关→关闭过渡在 portal 内播完再于 onClosed
    // 拆会话还原。插在显隐边沿之前、数据态落位之后。
    this.ensurePortal()

    // 背景 inert 同步必须先于显隐边沿：关闭边沿的焦点还原（restoreFocus）要求背景已恢复
    // 可聚焦——释放晚于还原时 opener.focus() 落在仍 inert 的背景上成 no-op，焦点丢在模态
    this.syncModalInert()

    // 显隐边沿：只在状态翻转时驱动（锁滚动 + 焦点管理 / 还原 + 关闭事件 + 解锁 + 动画）
    if (visible && !this.isOpen) this.startOpen()
    else if (!visible && this.isOpen) this.finishClose()

    dialog.setAttribute('aria-hidden', String(!visible))
    // role 语义（P24）：命令式确认/语义变体用 alertdialog，声明式缺省 dialog
    dialog.setAttribute('role', this.getAttr('role', 'dialog'))
    // P19：显式 fullscreen ∪ 断点自动全屏 → data-fullscreen 驱动 CSS 铺满；
    // 同时清除内联 width/拖拽定位，防止覆盖全屏布局
    const fullscreen = this.effectiveFullscreen()
    if (fullscreen) dialog.setAttribute('data-fullscreen', '')
    else dialog.removeAttribute('data-fullscreen')
    if (fullscreen) {
      // 可视带夹取的关闭过渡中（visible 已移除、onClosed 未触发）：保留夹取几何至
      // onClosed → clearViewportFit，防全屏对话框关闭首帧跳回 (0,0)
      if (!(this.vvApplied && !visible && this.wasOpen)) {
        this.draggedPosition = null
        dialog.style.width = ''
        dialog.style.left = ''
        dialog.style.top = ''
      }
      dialog.style.transform = ''
    } else {
      // 宽度：显式 width 优先于 size 预设（sm/lg），未设置时回退 CSS 主题默认 520px
      dialog.style.width = this.resolveDimension()
    }
    // 垂直居中：data-centered 驱动 CSS 布局，增删同步
    if (this.hasAttr('centered')) dialog.setAttribute('data-centered', '')
    else dialog.removeAttribute('data-centered')
    // z-index：显式 z-index 覆盖默认 modal 档位（缺省/非法值镜像档位 token，dialog 恒高 1）
    this.applyZ()
    // title 吸收：title 渲染进可见标题区后即从宿主移除——title 是原生全局属性，
    // 残留在宿主上会让整组件悬停弹出浏览器原生提示（与可见标题重复的视觉干扰）。
    // 状态机：属性在场（含空串）= 宿主意图（写入新值/空串清空）→ 更新缓存并移除；
    // 属性缺席 = 内部吸收后的常态（或宿主 removeAttribute，此时保持已渲染标题，
    // 清空请用 title=""）。缓存驱动渲染，吸收触发的二次 update 幂等。
    if (this.hasAttribute('title')) {
      const raw = this.getAttr('title', '')
      this.titleCache = raw === '' ? null : raw
      this.removeAttribute('title')
    }
    // title 双通道：slot 有真实内容时隐藏兜底 span（富内容优先），无则渲染 titleCache 文本；
    // aria-labelledby 指向标题区容器（part="title"，id 保留在容器上），slot 化后可访问名不丢
    const titleSlot = this.titleSlot
    const titleFallback = this.titleFallback
    if (titleSlot && titleFallback) {
      titleFallback.textContent = this.titleCache ?? ''
      titleFallback.hidden = this.hasSlotContent(titleSlot)
    }
    // 内置文案走 locale registry（zh-CN 默认，setLocale 切换自动刷新）；ok-text/cancel-text 可覆盖
    this.closeBtn?.setAttribute('aria-label', this.t('modal.close'))
    // ✕ 显隐（P4 三开关之一）
    if (this.closeBtn) this.closeBtn.hidden = this.hasAttr('no-close-btn')
    // maximizable：最大化/还原按钮显隐 + aria/图标随内部最大化态切换；
    // 显式 fullscreen 属性下宿主已强制全屏，切换无意义 → 按钮隐藏；
    // maximizable 被移除时若处于最大化：静默还原（不残留无按钮可退出的全屏态）
    if (this.maxBtn) {
      const showMax = this.hasAttr('maximizable') && !this.hasAttr('fullscreen')
      if (!showMax && this.maximized) {
        this.maximized = false
        // 最大化态翻转需重算 data-fullscreen/内联宽度（递归 update 一次，幂等）
        this.update()
        return
      }
      this.maxBtn.hidden = !showMax
      this.maxBtn.setAttribute('aria-label', this.maximizeLabel())
      this.maxBtn.innerHTML = this.maximized ? RESTORE_ICON : MAXIMIZE_ICON
    }
    if (okBtn) {
      const okText = this.getAttr('ok-text') || this.t('modal.ok')
      okBtn.setAttribute('aria-label', okText)
      okBtn.querySelector<HTMLElement>('.ok-label')!.textContent = okText
      // loading：禁用确定 + aria-busy + spinner，禁止重复触发
      okBtn.disabled = loading
      okBtn.setAttribute('aria-busy', String(loading))
      const spinner = okBtn.querySelector<HTMLElement>('.spinner')
      if (spinner) spinner.hidden = !loading
    }
    if (cancelBtn) {
      const cancelText = this.getAttr('cancel-text') || this.t('modal.cancel')
      // no-cancel：隐藏取消按钮（hidden 属性，焦点陷阱选择器同步排除）
      cancelBtn.hidden = this.hasAttr('no-cancel')
      cancelBtn.setAttribute('aria-label', cancelText)
      cancelBtn.textContent = cancelText
    }
    // 语义变体图标（type 属性）：path 常量映射；无 type / 非法值隐藏
    const semanticIcon = this.semanticIcon
    if (semanticIcon) {
      const iconPath = SEMANTIC_ICONS[this.getAttr('type') as ModalVariant]
      if (iconPath) {
        semanticIcon.hidden = false
        semanticIcon.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${iconPath}</svg>`
      } else {
        semanticIcon.hidden = true
        semanticIcon.innerHTML = ''
      }
    }
    // footer：no-footer 隐藏整个底部；footer 插槽有内容时隐藏内置按钮组（P5）
    if (this.footerEl) this.footerEl.style.display = this.hasAttr('no-footer') ? 'none' : ''
    if (this.footerActions) {
      this.footerActions.hidden = this.footerSlot ? this.hasSlotContent(this.footerSlot) : false
    }
    // 媒体区（slot="media"）：有内容才显示（无内容不占位，对齐 alert-dialog 媒体区语义）
    if (this.mediaEl) {
      this.mediaEl.hidden = !(this.mediaSlot && this.hasSlotContent(this.mediaSlot))
    }
    // aria-describedby（P14）：宿主属性透传优先，其次 description 插槽，否则移除关联
    const hostDescribedby = this.getAttribute('aria-describedby')
    if (hostDescribedby) {
      dialog.setAttribute('aria-describedby', hostDescribedby)
    } else if (this.descriptionSlot && this.hasSlotContent(this.descriptionSlot)) {
      if (this.descriptionEl) this.descriptionEl.hidden = false
      dialog.setAttribute('aria-describedby', 'oas-modal-desc')
    } else {
      if (this.descriptionEl) this.descriptionEl.hidden = true
      dialog.removeAttribute('aria-describedby')
    }

    // P18 trigger：声明式触发元素（仅 setAttribute('visible')，不动受控模型）
    this.syncTrigger()

    // visualViewport 可视带适配（浮层宿主表面适配 ③）：软键盘/捏合缩放时把 dialog 夹取进可视带
    this.syncViewportFit(visible)
    // 原位态（portal="off" / 内嵌 shadow）下 update 末尾同步尝试一次迟到 initial-focus 补焦
    if (!this.portalSession) this.tryRestoreInitialFocus()
  }

  // ===== portal / append-to（P7 + 缺省 portal="on"：共享 portal 设施——插槽桥接 + 上下文转发） =====

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退组件 shadow 原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 组件 light DOM 直接子节点观察器（幂等，重连后 update 重建）：
   * portal 态下组件子节点已桥接进 portal 宿主（组件自身 shadow 无默认 slot），宿主框架
   * 条件渲染（v-if 等）或命令式 API（confirm/prompt/options）后续向组件壳 appendChild 时，
   * 经 update → ensurePortal 复用分支 bridgeSlots 补桥接进宿主；原位态（无 session）由原生
   * slot 投影，同样尝试一次迟到 initial-focus 补焦，保持两种承载形态行为一致。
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
   *   用户已 Tab / 点击到对话框内其他具体控件时清除标记、不抢焦。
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
      this.dialog?.querySelector<HTMLElement>(sel) ??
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
   * - 需要新建：把 .mask + .dialog 装进层容器（单会话整体搬运，遮罩与面板同开同关相对序
   *   保留），经共享设施搬入目标内宿主 shadow。宿主 open shadow 注入同一份 STYLE 保样式
   *   作用域；`:scope > *` 桥接全部 light 子节点（含裸文本）——旧裸宿主只搬 mask/dialog、
   *   不桥接 light 内容，默认/命名插槽全部 0×0 消失即此根因。inheritContext 开启继承排版
   *   上下文（direction/font/color）转发，嵌套主题与 RTL 随宿主链解析值进 portal；
   *   mirrorHostAttrs 镜像 STYLE 里全部 `:host([...])` 规则消费的宿主状态属性（逐项核对
   *   本组件 STYLE：hidden/transition/position/draggable/dragging/sticky-footer/type/loading）。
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
    const dialog = this.dialog
    if (!mask || !dialog) return
    // 挂载重入守卫：mountOverlayPortal 末尾 bridgeSlots 把 light 子节点搬入宿主 → onHostMutation
    // → update → ensurePortal 再次进入；此时 this.portalSession 尚未赋值，复用判定不命中会走
    // 新建路径（双宿主 + 前一会话孤儿）。挂载中直接放行，外层调用完成后照常收尾。
    if (this.portalMounting) return
    this.portalMounting = true
    let session: OverlayPortalSession | null = null
    try {
      const layer = document.createElement('div')
      layer.className = 'modal-layer'
      layer.append(mask, dialog)
      this.shadow.appendChild(layer)
      this.portalLayer = layer
      session = mountOverlayPortal({
        component: 'modal',
        style: STYLE,
        panel: layer,
        owner: this,
        backend: wantBackend,
        modalTopLayer,
        onCancel: () => {
          // 顶层宿主 cancel（Esc）：浏览器直接关闭已被设施阻止，交给既有 Esc 层栈同口径
          // 语义——仅栈顶响应、no-esc-close 消费但不关；Esc 键路径已先经 overlay-stack
          // 关闭时 visible 已移除，此处自然 no-op（不双关）
          if (!this.hasAttr('visible')) return
          if (!this.isTopmost()) return
          if (this.hasAttr('no-esc-close')) return
          this.close('esc')
        },
        // 未显式指定 append-to 时不透传 target：设施内部同样按 resolveDefaultPortalTarget(owner)
        // 落位，并把会话登记进 fullscreenchange 无损迁移账本（显式 append-to 尊重调用方不迁移）
        ...(explicitTarget ? { target: explicitTarget } : {}),
        slotSelector: ':scope > *',
        inheritContext: true,
        mirrorHostAttrs: [
          'hidden',
          'transition',
          'position',
          'draggable',
          'dragging',
          'sticky-footer',
          'type',
          'loading',
        ],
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
   *    否则普通 portal 模态的宿主迁入原背景全屏容器时，容器残留 inert 会把整个模态屏蔽。
   * 2. 仅全屏切换涉及本浮层锚定（或确实发生宿主搬移）时才补焦，无关元素进出全屏不把焦点拉回屏外浮层；
   *    补焦仅限焦点仍处引擎接管态或落在本宿主内（外部/嵌套浮层真实控件已接管时不抢焦）。
   * 3. 确有后续搬移时保留标记至搬移落定；已到最终落位（搬移完成或无后续搬移）时，无论补焦成败
   *    （如目标已 disabled 不可聚焦）都清除标记解除记忆冻结，保证后续用户聚焦正常更新记忆。
   */
  private settlePortalAfterFullscreen(fromParentMove: boolean): void {
    if (!this.isOpen) return
    const session = this.portalSession
    if (!session) return
    if (this.releaseModalInert) {
      this.releaseModalInert = acquireModalInert(this, { getPortalHost: () => this.portalSession?.host ?? null })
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
   * `z-index: 0` 锁死低层叠上下文，显式 z-index / 栈深档位全部失效即此根因）；多 modal
   * 同开按各自宿主档位排序，与原位语义一致。关闭态清空：关闭态档位不泄漏进共享设施的
   * 层级账本（防「下拉宿主被关闭态 modal 档位永久抬高」的层序反转）。
   */
  private syncPortalZ(): void {
    const session = this.portalSession
    if (!session) return
    const z = this.hasAttr('visible') ? (this.mask?.style.zIndex ?? '') : ''
    session.host.style.zIndex = z
  }

  /**
   * portal 会话回收：设施按锚点把层容器还原回组件 shadow、插槽节点按原文档序还原到宿主
   * 元素、宿主移除无孤儿；随后拆解层容器，mask/dialog 回模板原位（style 之后）——幂等。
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
    const layer = this.shadow.querySelector<HTMLElement>('.modal-layer')
    if (!layer) return
    const mask = layer.querySelector<HTMLElement>('.mask')
    const dialog = layer.querySelector<HTMLElement>('.dialog')
    if (mask) this.shadow.appendChild(mask)
    if (dialog) this.shadow.appendChild(dialog)
    layer.remove()
  }
}
