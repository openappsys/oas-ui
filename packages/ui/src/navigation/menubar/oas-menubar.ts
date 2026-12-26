import { isImeKeyEvent } from '@oas-ui/core/ime'
import { escapeAttr } from '@oas-ui/core/escape'
import { OASElement } from '@oas-ui/core/oas-element'
import { safeUrl } from '../../shared/safe-url.js'
import type { MenuItem, MenuItemKind } from '../menu/index.js'
// 图标查表走 @oas-ui/icons 运行时（registerIcon 自定义优先、内置集兜底，与 oas-icon 同源）；
// 不经 oas-icon 组件模块——避免把整个 <oas-icon> 拉进 menubar 按需链
import { lookupIcon } from '@oas-ui/icons/runtime'
import { menuPath } from '@oas-ui/icons/icons/menu'
import { isRtl } from '../../shared/direction.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'
import { getViewportRect } from '../../overlay/floating/index.js'
import { devWarn } from '../../shared/dev-warn.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { resolveOverlayPortalTarget } from '../../shared/overlay-z.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

export interface MenubarItem extends MenuItem {
  /** Alt 访问键（可选，单字符）；缺省时取 label 首个 ASCII 字母或数字 */
  accessKey?: string
  /** 快捷键提示（如 "Ctrl+N"）；自动绑定 document 级 keydown，命中即触发该项 select */
  shortcut?: string
  /** checkbox 半选态（仅 kind="checkbox" 项生效）：渲染 aria-checked="mixed" + 减号视觉；由宿主计算父子联动后随 items JSON 传入 */
  indeterminate?: boolean
  /** 选中后保持菜单展开（仅 action 项有意义）：action 缺省选中即收起整条级联，keepOpen 让个别动作项退出该默认（如「最近打开」需要连续点选的场景） */
  keepOpen?: boolean
}

function firstAscii(label?: string): string | undefined {
  const m = label?.match(/[a-zA-Z0-9]/)
  return m?.[0]
}

/**
 * editable-shortcuts="safe" 档让路的编辑键清单（Ctrl/Cmd + 键，e.key 小写比对，大小写不敏感）：
 * 复制 / 粘贴 / 剪切 / 全选 / 撤销 / 重做——编辑器内这些组合必须交给浏览器原生编辑行为。
 */
const EDITABLE_EDIT_KEYS = new Set(['c', 'v', 'x', 'a', 'z', 'y'])

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
:host([hidden]) {
  display: none;
}
.bar {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: var(--oas-space-1);
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
}
.top-wrap {
  position: relative;
}
.top-item {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-3);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  white-space: nowrap;
}
.top-item:hover,
.top-item.active,
.top-item[aria-expanded='true'] {
  background: var(--oas-color-bg-hover);
}
.top-item:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.top-item[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}
.top-item .icon {
  margin-inline-end: var(--oas-space-1);
}
/* ===== 竖排 menubar：bar 纵向排布，顶级项整行可点 ===== */
:host([orientation='vertical']) .bar {
  flex-direction: column;
  align-items: stretch;
}
:host([orientation='vertical']) .top-item {
  justify-content: flex-start;
  width: 100%;
}
:host([orientation='vertical']) .bar-items {
  flex-direction: column;
  align-items: stretch;
  width: 100%;
}
:host([orientation='vertical']) .top-wrap {
  width: 100%;
}
/* ===== start/end 具名插槽（logo/头像装饰位）：有内容才显示，键盘 roving 天然跳过（非 top-item） ===== */
.bar-start,
.bar-end {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  flex-shrink: 0;
}
.bar-start[hidden],
.bar-end[hidden] {
  display: none;
}
.bar-start {
  margin-inline-end: var(--oas-space-1);
}
.bar-end {
  margin-inline-start: var(--oas-space-1);
}
/* 顶级项容器：独立 flex 行（与 start/end 插槽并存），水平溢出收纳测量以此为宽 */
.bar-items {
  display: flex;
  align-items: center;
  gap: var(--oas-space-1);
  flex: 1 1 auto;
  min-width: 0;
}
/* ===== 水平溢出收纳：超宽顶级项收进「···」收纳弹层（仅水平模式） ===== */
.top-wrap[data-collapsed] {
  display: none;
}
.more-item {
  flex-shrink: 0;
}
/* 选中项被收纳时「···」高亮：与条上选中项同风格 */
.more-item.child-selected {
  color: var(--oas-color-primary);
  font-weight: 500;
}
/* 收纳弹层对齐收纳项书写方向末端（在条尾端展开不会越出容器被裁）；
   与一级下拉的 side/align 类互斥——syncSubmenuPositions 对该弹层跳过几何类注入。
   inset 逻辑化：RTL 自动镜像为左端展开 */
.submenu.more-popup {
  inset-inline-start: auto;
  inset-inline-end: 0;
}
/* ===== 整栏 disabled：降饱和 + 禁指针（键盘拦截走 JS） ===== */
:host([disabled]) .bar,
:host([disabled]) .hamburger-wrap {
  opacity: 0.5;
  pointer-events: none;
}
.submenu {
  display: none;
  list-style: none;
  margin: 0;
  padding: var(--oas-space-1);
  position: absolute;
  top: 100%;
  /* 逻辑 inset：LTR 贴父项左缘、RTL 贴父项右缘（书写方向起点），汉堡面板同规则自动镜像 */
  inset-inline-start: 0;
  min-width: 160px;
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-md);
  /* 磨砂玻璃接线（浮层 surface）：变量缺省回落 none / transparent 零影响（与 dropdown 同口径） */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000));
}
.submenu.open {
  display: block;
}
/* 级联子菜单：向书写方向终点侧浮出（LTR 右 / RTL 左，逻辑 inset 自动镜像） */
.submenu .submenu {
  top: calc(-1 * var(--oas-space-1));
  inset-inline-start: 100%;
}
/* 视口边界翻转（JS 检测后切类）：级联子菜单浮出侧不足向起点侧回折；一级下拉终点缘不足
   对齐父项终点缘回折；底部不足向上。inset 全逻辑化——RTL 下各翻转类自动镜像到对称侧 */
.submenu .submenu.flip-left {
  inset-inline-start: auto;
  inset-inline-end: 100%;
}
.submenu.flip-right {
  inset-inline-start: auto;
  inset-inline-end: 0;
}
.submenu.flip-up {
  top: auto;
  bottom: 100%;
}
.submenu .submenu.flip-up {
  top: auto;
  bottom: calc(-1 * var(--oas-space-1));
}
/* ===== 一级下拉：side/align/offset 定位（--popup-offset 由 JS 内联注入） =====
   side 属性是显式物理方位 API（side="right" 即物理右侧，RTL 不镜像）——保留物理 inset；
   side 缺省（水平 bottom / 竖排随书写方向）与 align start/end 走逻辑 inset 自动镜像 */
.submenu.popup-first.side-top {
  top: auto;
  bottom: calc(100% + var(--popup-offset, 4px));
}
.submenu.popup-first.side-bottom {
  top: calc(100% + var(--popup-offset, 4px));
  bottom: auto;
}
.submenu.popup-first.side-right {
  left: calc(100% + var(--popup-offset, 4px));
  top: 0;
  right: auto;
}
.submenu.popup-first.side-left {
  left: auto;
  right: calc(100% + var(--popup-offset, 4px));
  top: 0;
}
/* align：仅对水平弹出的下拉生效（side top/bottom）；start/end 逻辑化（RTL 自动对调） */
.submenu.popup-first.side-top.align-start,
.submenu.popup-first.side-bottom.align-start {
  inset-inline-start: 0;
  inset-inline-end: auto;
}
.submenu.popup-first.side-top.align-center,
.submenu.popup-first.side-bottom.align-center {
  left: 50%;
  right: auto;
  transform: translateX(-50%);
}
.submenu.popup-first.side-top.align-end,
.submenu.popup-first.side-bottom.align-end {
  inset-inline-start: auto;
  inset-inline-end: 0;
}
/* align：竖弹（side left/right）沿垂直轴对齐 */
.submenu.popup-first.side-left.align-center,
.submenu.popup-first.side-right.align-center {
  top: 50%;
  transform: translateY(-50%);
}
.submenu.popup-first.side-left.align-end,
.submenu.popup-first.side-right.align-end {
  top: auto;
  bottom: 0;
}
/* 一级下拉视口翻转（offset 感知；align-center 翻转时清除 translate 防偏移）；
   flip-right 逻辑 inset：LTR 右对齐回折、RTL 自动镜像为左对齐回折 */
.submenu.popup-first.side-bottom.flip-right,
.submenu.popup-first.side-top.flip-right {
  inset-inline-start: auto;
  inset-inline-end: 0;
}
.submenu.popup-first.side-right.flip-left {
  left: auto;
  right: calc(100% + var(--popup-offset, 4px));
}
.submenu.popup-first.side-left.flip-right {
  right: auto;
  left: calc(100% + var(--popup-offset, 4px));
}
.submenu.popup-first.flip-up {
  top: auto;
  bottom: calc(100% + var(--popup-offset, 4px));
}
.submenu.popup-first.flip-down {
  bottom: auto;
  top: calc(100% + var(--popup-offset, 4px));
}
/* ===== 方向感知动画：开口方向（transform-origin 由 JS 注入）+ 缩放淡入 ===== */
.submenu.open {
  animation: oas-menubar-pop var(--oas-transition-base) var(--oas-ease-out);
}
@keyframes oas-menubar-pop {
  from {
    opacity: 0;
    scale: 0.96;
  }
  to {
    opacity: 1;
    scale: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .submenu.open {
    animation: none;
  }
}
/* ===== show-arrow：一级下拉弹出层指向触发器的视觉箭头 ===== */
:host([show-arrow]) .submenu.popup-first::before {
  content: '';
  position: absolute;
  width: 12px;
  height: 12px;
  background: var(--oas-color-bg);
  z-index: -1;
}
:host([show-arrow]) .submenu.popup-first.side-bottom::before {
  top: -6px;
  border-left: 1px solid var(--oas-color-border);
  border-top: 1px solid var(--oas-color-border);
  transform: rotate(45deg);
}
:host([show-arrow]) .submenu.popup-first.side-bottom.align-start::before {
  inset-inline-start: 12px;
}
:host([show-arrow]) .submenu.popup-first.side-bottom.align-center::before {
  left: 50%;
  margin-left: -5px;
}
:host([show-arrow]) .submenu.popup-first.side-bottom.align-end::before {
  inset-inline-start: auto;
  inset-inline-end: 12px;
}
:host([show-arrow]) .submenu.popup-first.side-top::before {
  bottom: -6px;
  border-right: 1px solid var(--oas-color-border);
  border-bottom: 1px solid var(--oas-color-border);
  transform: rotate(45deg);
}
/* side-top 的 align 定位（与 side-bottom 对称）：缺省无 inset 时 position:absolute
   落在面板内容起始位（书写起点缘附近），对齐终点缘时箭头会偏移不指触发器 */
:host([show-arrow]) .submenu.popup-first.side-top.align-start::before {
  inset-inline-start: 12px;
}
:host([show-arrow]) .submenu.popup-first.side-top.align-center::before {
  left: 50%;
  margin-left: -5px;
}
:host([show-arrow]) .submenu.popup-first.side-top.align-end::before {
  inset-inline-start: auto;
  inset-inline-end: 12px;
}
:host([show-arrow]) .submenu.popup-first.side-right::before {
  left: -6px;
  top: 50%;
  margin-top: -5px;
  border-top: 1px solid var(--oas-color-border);
  border-right: 1px solid var(--oas-color-border);
  transform: rotate(45deg);
}
:host([show-arrow]) .submenu.popup-first.side-left::before {
  right: -6px;
  top: 50%;
  margin-top: -5px;
  border-bottom: 1px solid var(--oas-color-border);
  border-left: 1px solid var(--oas-color-border);
  transform: rotate(45deg);
}
.subitem {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  font-size: var(--oas-font-size-md);
  white-space: nowrap;
}
.subitem .label {
  flex: 1;
  min-width: 0;
  text-align: start;
}
.subitem:hover,
.subitem.active {
  background: var(--oas-color-bg-hover);
}
.subitem[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}
.subitem[aria-checked='true'] {
  color: var(--oas-color-primary);
  font-weight: 500;
}
/* danger 破坏性项：红色语义（文字+图标同色系） */
.subitem.danger {
  color: var(--oas-color-danger);
}
.subitem.danger:hover,
.subitem.danger.active {
  background: color-mix(in srgb, var(--oas-color-danger) 12%, transparent);
  color: var(--oas-color-danger);
}
.icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1em;
  height: 1em;
  flex-shrink: 0;
  color: inherit;
}
.subitem .icon {
  margin-inline-end: var(--oas-space-2);
}
.icon svg {
  display: block;
  width: 1em;
  height: 1em;
}
.check {
  opacity: 0;
}
.subitem[aria-checked='true'] .check {
  opacity: 1;
}
/* checkbox 勾选框：方块边框（未勾空框、勾选主色填充+✓），与 radio 的 ✓ 区分 */
.check--box {
  width: 14px;
  height: 14px;
  border: 1px solid var(--oas-color-border-strong);
  border-radius: var(--oas-radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  opacity: 1;
}
.subitem[role='menuitemcheckbox'][aria-checked='true'] .check--box {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
}
.subitem[role='menuitemcheckbox'][aria-checked='true'] .check--box::after {
  content: '✓';
  color: var(--oas-color-text-on-primary);
  font-size: var(--oas-font-size-xs);
  line-height: 1;
}
/* checkbox 半选态（indeterminate）：aria-checked="mixed" → 主色方块 + 居中横线减号（原创 CSS，token 取色） */
.subitem[role='menuitemcheckbox'][aria-checked='mixed'] .check--box {
  background: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
}
.subitem[role='menuitemcheckbox'][aria-checked='mixed'] .check--box::before {
  content: '';
  width: 8px;
  height: 2px;
  background: var(--oas-color-text-on-primary);
  border-radius: 1px;
}
.shortcut {
  margin-inline-start: var(--oas-space-3);
  padding: 0 var(--oas-space-1);
  font-size: var(--oas-font-size-sm);
  font-family: var(--oas-font-family-mono, monospace);
  color: var(--oas-color-text-primary);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-xs);
  background: var(--oas-color-bg-hover);
  line-height: 1.6;
  flex-shrink: 0;
}
.arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-inline-start: var(--oas-space-3);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-sm);
  flex-shrink: 0;
}
.arrow svg {
  display: block;
  width: 1em;
  height: 1em;
}
/* RTL：指向书写终点的子菜单 chevron 镜像为指向另一侧 */
:host([data-rtl]) .arrow svg {
  transform: scaleX(-1);
}
.group {
  list-style: none;
  margin-top: var(--oas-space-2);
  padding: var(--oas-space-1) var(--oas-space-3);
  cursor: default;
}
.group:first-child {
  margin-top: 0;
}
.group-label {
  display: block;
  font-size: var(--oas-font-size-sm);
  font-weight: 500;
  color: var(--oas-color-text-secondary);
  white-space: nowrap;
}
.divider {
  list-style: none;
  height: 1px;
  margin: var(--oas-space-1) 0;
  background: var(--oas-color-border);
  cursor: default;
}
/* ===== 移动端汉堡收纳（breakpoint 生效时 bar 隐藏、汉堡按钮+弹出面板接管） ===== */
.hamburger-wrap {
  position: relative;
  display: none;
}
:host(.oas-menubar--mobile) .bar {
  display: none;
}
:host(.oas-menubar--mobile) .hamburger-wrap {
  display: inline-block;
}
.hamburger {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--oas-color-text-primary);
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-3);
  border-radius: var(--oas-radius-sm);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.hamburger:hover {
  background: var(--oas-color-bg-hover);
}
.hamburger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.hamburger .icon {
  width: 1.25em;
  height: 1.25em;
  margin: 0;
}
.hamburger-panel {
  min-width: 180px;
}
/* ===== 粗指针触控目标 xl 档 48px（移动端基线；细指针桌面保持紧凑档不变） ===== */
@media (pointer: coarse) {
  .top-item {
    height: auto;
    min-height: var(--oas-control-height-xl);
  }
  .hamburger {
    height: auto;
    min-height: var(--oas-control-height-xl);
    min-width: var(--oas-control-height-xl);
  }
  .subitem {
    min-height: var(--oas-control-height-xl);
  }
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .top-item:focus-visible,
  .hamburger:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

export class OASMenubar extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'items',
      'value',
      'open',
      'trigger',
      'loop',
      'disabled',
      'side',
      'align',
      'offset',
      'show-arrow',
      'close-on-select',
      'orientation',
      'breakpoint',
      // 可编辑焦点内 shortcut 行为三态开关：缺省/"all"（现行全放行）/"safe"（编辑键让路）/"none"（一律不放行）
      'editable-shortcuts',
      // 可编辑焦点内 shortcut 放行总开关（布尔，缺省关）：开启后可编辑焦点内 shortcut 照常派发，
      // 覆盖 editable-shortcuts 三态限制（编辑器场景宿主显式退出防误触基线）
      'shortcuts-in-editable',
      // 书写方向：dir 变化触发重算 data-rtl（弹出侧/开口方向/翻转判定随方向重同步）
      'dir',
      // 子菜单默认 portal 开关（缺省 on，off 回退原位）与显式挂载目标（非空优先）
      'portal',
      'append-to',
    ]
  }

  /** 子菜单 portal 会话条目：按逻辑深度有序管理（销毁时深→浅还回锚点） */
  private portalSessions = new Map<
    HTMLElement,
    {
      session: OverlayPortalSession
      /** 锚点：一级为触发器按钮、多级嵌套为父项 li */
      anchor: HTMLElement
      /** 逻辑深度（chainOf(parent).length；「···」收纳弹层为 1） */
      depth: number
      /** 会话创建时的显式 append-to 目标（null = 缺省全屏感知目标） */
      explicitTarget: HTMLElement | null
    }
  >()
  /** portal 会话同步防重入（mountOverlayPortal 搬移节点期间的保护） */
  private portalSyncing = false
  /** 跨宿主悬停桥：延迟收起定时器（120ms） */
  private hoverCloseTimer: ReturnType<typeof setTimeout> | null = null
  /** 共享 Esc 层释放句柄（开态压栈，关闭/断连释放） */
  private releaseEscapeLayer: (() => void) | null = null
  /**
   * 面板从 portal 宿主还回组件 shadow 的瞬间，浏览器可能对同一点击事件链上的祖先项补发
   * 合成 mouseenter（实际并不在指针下，Chromium 实测 `:hover` 为 false）——若直接响应
   * hoverExpand 会把刚收起的菜单立刻重新打开。还原后一个任务周期内抑制 hover 展开。
   */
  private hoverSuppressed = false
  private hoverSuppressTimer: ReturnType<typeof setTimeout> | null = null

  private itemsList: MenubarItem[] = []
  private barEl: HTMLElement | null = null
  private hamburgerBtn: HTMLButtonElement | null = null
  private hamburgerPanel: HTMLElement | null = null
  /** 上次解析的 items 属性原文，未变化时跳过全量重建（value 变化只增量同步勾选） */
  private lastItemsAttr: string | null = null
  /** 子元素通道签名：items 属性未设时轻量比对 light DOM 数据载体结构，变化才全量重建 */
  private lastChildSig = ''
  /** 子元素通道观察器：light DOM 里 oas-menubar-item/group/divider 增删或属性/文本变化 → 重解析渲染 */
  private childObserver: MutationObserver | null = null
  /** 键盘导航当前层级的祖先 value 链（空 = 顶级菜单行） */
  private activeStack: string[] = []
  private activeIndex = 0
  private expanded = new Set<string>()
  private keyboardMode = false
  /** 移动端汉堡面板打开态（独立于 expanded——expanded 只表达级联展开路径） */
  private hamburgerOpen = false
  /** 移动端模式（breakpoint 命中）：bar 隐藏、汉堡接管 */
  private mobileMode = false
  private mobileMq: MediaQueryList | null = null
  private mobileMqQuery = ''
  /** 上一次顶级打开值（null = 未初始化，首帧不派发 oas-open-change，同 tooltip/popover/dropdown） */
  private prevOpenValue: string | null = null
  /** 上一次非法 editable-shortcuts 值（同实例同值只 devWarn 一次，对齐仓库 warnOnce 惯例） */
  private lastInvalidEditableShortcuts: string | null = null
  /** typeahead 字符缓冲（连续输入定位匹配项）+ 超时定时器 */
  private typeaheadBuffer = ''
  private typeaheadTimer: ReturnType<typeof setTimeout> | null = null
  /** 水平溢出收纳：被收纳顶级项的 value 列表（弹层镜像 + 键盘导航用） */
  private collapsedValues: string[] = []
  /** 水平溢出收纳项「···」的容器引用（渲染时捕获，syncOverflowCollapse 更新显隐与弹层内容） */
  private moreItemEl: HTMLElement | null = null
  /** 水平溢出收纳的 ResizeObserver（容器宽度变化时重算收纳） */
  private overflowObserver: ResizeObserver | null = null

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="bar" part="bar" role="menubar">
        <div class="bar-start" part="bar-start" role="presentation" hidden><slot name="start"></slot></div>
        <div class="bar-items" part="bar-items" role="presentation"></div>
        <div class="bar-end" part="bar-end" role="presentation" hidden><slot name="end"></slot></div>
      </div>
      <div class="hamburger-wrap">
        <button type="button" class="hamburger" part="hamburger" aria-haspopup="menu" aria-expanded="false"></button>
        <ul class="submenu hamburger-panel" part="submenu" role="menu"></ul>
      </div>
    `
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.barEl = this.shadow.querySelector('.bar')
    this.hamburgerBtn = this.shadow.querySelector<HTMLButtonElement>('.hamburger')
    this.hamburgerPanel = this.shadow.querySelector('.hamburger-panel')
    // 汉堡按钮图标（组件自身 chrome，精确导入 menuPath——不依赖内置集注册在场）
    if (this.hamburgerBtn) {
      const ic = this.createIconFromPath(menuPath)
      if (ic) this.hamburgerBtn.appendChild(ic)
      this.hamburgerBtn.setAttribute('aria-label', this.t('menubar.menu'))
    }
    this.barEl?.addEventListener('keydown', (e) => this.handleKey(e as KeyboardEvent))
    this.hamburgerPanel?.addEventListener('keydown', (e) => this.handleKey(e as KeyboardEvent))
    // 鼠标移出整个菜单栏时收起所有浮层：
    // portal 模式（桌面默认）下子菜单挂在 body 级宿主，移出 bar 到面板之间存在跨宿主间隙——
    // 改为 120ms 延迟收起，进入任一子菜单 portal 宿主 / 菜单栏即取消定时器；
    // portal="off" 保持原有立即收起语义。
    this.barEl?.addEventListener('mouseleave', () => {
      if (this.expanded.size === 0 && this.activeStack.length === 0) return
      if (this.portalActive()) {
        this.scheduleHoverClose()
        return
      }
      this.collapseHoverState()
    })
    this.barEl?.addEventListener('mouseenter', () => this.clearHoverCloseTimer())
    // 移动端：鼠标移出汉堡面板收起级联（保留面板本身）
    this.hamburgerPanel?.addEventListener('mouseleave', () => {
      if (!this.hamburgerOpen) return
      this.expanded.clear()
      this.activeStack = []
      this.syncOpen()
      this.syncActive()
      this.syncRoving()
    })
    this.hamburgerBtn?.addEventListener('click', () => {
      this.keyboardMode = false
      if (this.isBarDisabled()) return
      this.toggleHamburger()
    })
    this.hamburgerBtn?.addEventListener('keydown', (e) => {
      const ev = e as KeyboardEvent
      if (ev.key !== 'ArrowDown' && ev.key !== 'Enter' && ev.key !== ' ') return
      ev.preventDefault()
      if (this.isBarDisabled()) return
      this.keyboardMode = true
      this.toggleHamburger(true)
      this.activeIndex = 0
      this.syncOpen()
      this.syncActive()
      this.syncRoving()
      this.focusCurrent()
    })
    // 移动端外部点击关闭汉堡面板 + typeahead 定时器清理 + 溢出收纳 RO
    this.bindDocListeners()
  }

  /**
   * document 级监听 + 水平溢出收纳观察器（render/hydrate 与断开重连路径共用）。
   * 全部类字段引用/幂等结构：addEventListener 同引用规范去重；onCleanup 断开时清空、
   * 重连重注册不叠；RO 旧实例已随 cleanup disconnect，重建覆盖引用安全。
   */
  private bindDocListeners(): void {
    // 移动端外部点击关闭汉堡面板
    document.addEventListener('pointerdown', this.handleDocumentPointerDown)
    this.onCleanup(() => document.removeEventListener('pointerdown', this.handleDocumentPointerDown))
    document.addEventListener('keydown', this.handleDocumentKey)
    this.onCleanup(() => document.removeEventListener('keydown', this.handleDocumentKey))
    // typeahead 缓冲定时器：断开连接时清理，避免残留
    this.onCleanup(() => {
      if (this.typeaheadTimer) clearTimeout(this.typeaheadTimer)
      this.typeaheadTimer = null
    })
    // 水平溢出收纳：仅水平模式容器宽度变化时重算（竖排/移动端汉堡不收纳）
    if (typeof ResizeObserver !== 'undefined') {
      this.overflowObserver = new ResizeObserver(() => this.syncOverflowCollapse())
      this.overflowObserver.observe(this)
      this.onCleanup(() => this.overflowObserver?.disconnect())
    }
  }

  /** 断开重连重绑（core onReconnect 钩子）：document keydown/pointerdown 监听与收纳 RO
      cleanup 摘除后恢复——菜单栏键盘导航/typeahead/外点关闭/溢出收纳重连不失效 */
  protected override onReconnect(): void {
    this.bindDocListeners()
    // mobileMq change 监听恢复（cleanup 摘除后 syncMobileMode 的 query 未变 early-return 不重挂——直接补挂）
    this.mobileMq?.addEventListener('change', this.handleMq)
    // 断连时已销毁全部 portal 会话并释放 Esc 层：重连按保留的展开态补挂会话与共享 Esc 层
    // （随后 connectedCallback 尾部的 update 会再次幂等同步）
    this.syncSubmenuPortals()
    this.syncEscapeLayer()
  }

  override disconnectedCallback(): void {
    // 断连：回收全部 portal 会话（面板还回 detached shadow）、清悬停定时器、释放共享 Esc 层；
    // 展开态保留，重连由 onReconnect + update 按开态补挂。
    this.clearHoverCloseTimer()
    if (this.hoverSuppressTimer) clearTimeout(this.hoverSuppressTimer)
    this.hoverSuppressTimer = null
    this.destroyAllPortals()
    this.releaseEscape()
    super.disconnectedCallback()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（bar 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.bar')) return false
    this.bind()
    // 快照可能烤有零宽环境的误判收纳态（或宿主宽度与快照期不同）——
    // 水合后等真实布局重算一次（update 的 rAF 重算不覆盖 hydrate 路径）
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (this.isConnected) this.syncOverflowCollapse()
      })
    }
    return true
  }

  /** 方向判定：[dir] 命中优先、跨 shadow / portal 漏判时回退 computed（仅客户端）；SSR 段不读 computed */
  private resolveRtl(): boolean {
    return isSsrRuntime() ? isRtl(this) : isRtl(this, { computed: true })
  }

  protected override update(): void {
    // 子元素通道观察器（重连后重建；items 属性显式时子元素被忽略，观察器空转无副作用）
    this.ensureChildObserver()
    // 双通道：items 属性显式设置时数据驱动优先；否则解析子元素收敛到同一 items 模型渲染。
    // items 通道沿用增量比对（原文未变化跳过全量重建）；子元素通道按结构签名比对
    if (this.hasAttribute('items')) {
      const itemsAttr = this.getAttr('items', '[]')
      if (itemsAttr !== this.lastItemsAttr) {
        this.lastItemsAttr = itemsAttr
        this.lastChildSig = ''
        this.parseItems()
        this.pruneState()
        this.renderMenubar()
      }
    } else {
      const sig = this.childSig()
      if (sig !== this.lastChildSig || this.lastItemsAttr !== null) {
        this.lastChildSig = sig
        this.lastItemsAttr = null
        this.parseChildItems()
        this.pruneState()
        this.renderMenubar()
      }
    }
    this.barEl?.setAttribute('aria-label', this.t('menubar.label'))
    this.barEl?.setAttribute('aria-disabled', String(this.isBarDisabled()))
    // RTL 逻辑方向化钩子：CSS :host([data-rtl]) 写镜像规则（chevron 翻转等）
    this.toggleAttribute('data-rtl', this.resolveRtl())
    this.syncOrientation()
    this.syncBarSlots()
    this.syncOpenFromAttr()
    // 顶级打开值迁移 → oas-open-change（受控 setAttribute 与 click/hover/键盘触发都会走到这里）
    const openValue = this.openTopValue()
    if (this.prevOpenValue !== null && this.prevOpenValue !== openValue) {
      this.emit('open-change', { value: openValue, open: openValue !== '' })
    }
    this.prevOpenValue = openValue
    this.syncSelection()
    this.syncMobileMode()
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
    // 渲染后检测水平溢出收纳（仅水平模式）；requestAnimationFrame 等 flex 布局完成
    // （update 在 render 后但布局可能未完成，此时 clientWidth/offsetWidth 不可靠）
    if (this.getAttr('orientation') !== 'vertical' && !this.mobileMode) {
      requestAnimationFrame(() => this.syncOverflowCollapse())
    }
  }

  /** start/end 具名插槽容器：有内容才显示（logo/头像位；键盘 roving 天然跳过——非 [part="top-item"]） */
  private syncBarSlots(): void {
    if (!this.shadow) return
    for (const name of ['start', 'end']) {
      const wrap = this.shadow.querySelector<HTMLElement>(`[part="bar-${name}"]`)
      if (!wrap) continue
      wrap.hidden = this.querySelectorAll(`[slot="${name}"]`).length === 0
    }
  }

  /** 竖排形态类（供 CSS 与测试定位） */
  private syncOrientation(): void {
    this.barEl?.classList.toggle('vertical', this.getAttr('orientation') === 'vertical')
  }

  /** open 属性受控：驱动内部展开状态。顶级未变时保留级联展开；值变化才整体切换 */
  private syncOpenFromAttr(): void {
    const raw = this.getAttr('open', '')
    const currentTop = this.openTopValue()
    if (raw === '') {
      if (currentTop !== '') {
        this.expanded.clear()
        this.activeStack = []
      }
      return
    }
    if (currentTop === raw) return
    const chain = this.chainOf(raw)
    if (chain.length === 0) return // 无效值忽略
    this.expanded = new Set(chain)
    this.activeStack = chain.slice(0, -1)
  }

  private parseItems(): void {
    try {
      const parsed = JSON.parse(this.getAttr('items', '[]'))
      this.itemsList = Array.isArray(parsed)
        ? parsed.filter((i): i is MenubarItem => {
            if (!i || typeof i !== 'object') return false
            if (i.type === 'divider') return true
            if (i.type === 'group') return Array.isArray(i.children)
            return typeof i.value === 'string'
          })
        : []
    } catch {
      this.itemsList = []
    }
  }

  // ===== 子元素声明式通道 =====

  /** 子元素通道签名：轻量序列化 light DOM 数据载体（tag + 属性 + 文本），供增量比对跳过无变化重建 */
  private childSig(): string {
    const walk = (el: Element): string => {
      let s = `${el.tagName}:`
      for (const a of Array.from(el.attributes)) s += `${a.name}=${a.value};`
      s += `#${el.textContent ?? ''}[${Array.from(el.children).map(walk).join(',')}]`
      return s
    }
    return Array.from(this.children).map(walk).join('|')
  }

  /**
   * 子元素通道解析层：把 light DOM 的 `<oas-menubar-item>` / `<oas-menubar-group>` /
   * `<oas-menubar-divider>` 收敛为内部 items 模型（与 parseItems 单一渲染路径，
   * 后续 pruneState/render 全部无感）。
   */
  private parseChildItems(): void {
    this.itemsList = this.parseChildLevel(this.children)
  }

  /** 解析一层子元素为 MenubarItem[]（仅识别数据载体元素，其余 light DOM 内容忽略） */
  private parseChildLevel(elements: HTMLCollection | Element[]): MenubarItem[] {
    const items: MenubarItem[] = []
    for (const child of Array.from(elements)) {
      if (child.tagName === 'OAS-MENUBAR-ITEM') {
        items.push(this.childToItem(child))
      } else if (child.tagName === 'OAS-MENUBAR-GROUP') {
        items.push(this.childToGroup(child))
      } else if (child.tagName === 'OAS-MENUBAR-DIVIDER') {
        items.push({ type: 'divider' })
      }
    }
    return items
  }

  /** 单个 <oas-menubar-item> → MenubarItem（字段映射以 MenubarItem 接口为准；嵌套子元素递归为 children） */
  private childToItem(el: Element): MenubarItem {
    const item: MenubarItem = { label: this.childLabel(el) }
    const value = el.getAttribute('value')
    if (value) item.value = value
    if (el.hasAttribute('disabled')) item.disabled = true
    const icon = el.getAttribute('icon')
    if (icon) item.icon = icon
    const iconColor = el.getAttribute('icon-color')
    if (iconColor) item.iconColor = iconColor
    const kind = el.getAttribute('kind')
    if (kind) item.kind = kind as MenuItemKind
    if (el.hasAttribute('danger')) item.danger = true
    const href = el.getAttribute('href')
    if (href) item.href = href
    const target = el.getAttribute('target')
    if (target) item.target = target
    const rel = el.getAttribute('rel')
    if (rel) item.rel = rel
    const shortcut = el.getAttribute('shortcut')
    if (shortcut) item.shortcut = shortcut
    const accessKey = el.getAttribute('access-key')
    if (accessKey) item.accessKey = accessKey
    if (el.hasAttribute('keep-open')) item.keepOpen = true
    if (el.hasAttribute('indeterminate')) item.indeterminate = true
    const children = this.parseChildLevel(el.children)
    if (children.length > 0) item.children = children
    return item
  }

  /** 单个 <oas-menubar-group> → 分组项（label/value 属性 + 子元素平铺 children） */
  private childToGroup(el: Element): MenubarItem {
    const item: MenubarItem = { type: 'group', label: el.getAttribute('label') ?? '' }
    const value = el.getAttribute('value')
    if (value) item.value = value
    const children = this.parseChildLevel(el.children)
    if (children.length > 0) item.children = children
    return item
  }

  /** 默认插槽 label 文本：跳过嵌套数据载体元素（其文本属于子菜单而非 label） */
  private childLabel(el: Element): string {
    let text = ''
    for (const node of el.childNodes) {
      if (node instanceof Element) {
        const tag = node.tagName
        if (tag === 'OAS-MENUBAR-ITEM' || tag === 'OAS-MENUBAR-GROUP' || tag === 'OAS-MENUBAR-DIVIDER') {
          continue
        }
      }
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
      attributeFilter: [
        'value',
        'disabled',
        'icon',
        'icon-color',
        'kind',
        'danger',
        'href',
        'target',
        'rel',
        'shortcut',
        'access-key',
        'keep-open',
        'indeterminate',
        'label',
        'slot',
      ],
    })
    this.childObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childObserver = null
    })
  }

  /** 数据变化后清理失效的展开/导航状态 */
  private pruneState(): void {
    const valid = new Set<string>()
    const collect = (items: MenuItem[]): void => {
      for (const i of items) {
        if (i.value != null) valid.add(i.value)
        if (i.children) collect(i.children)
      }
    }
    collect(this.itemsList)
    for (const v of [...this.expanded]) {
      if (!valid.has(v)) this.expanded.delete(v)
    }
    this.activeStack = this.activeStack.filter((v) => valid.has(v))
    const n = this.topItems().length
    if (n === 0) {
      this.activeIndex = 0
      return
    }
    if (this.activeIndex >= n) this.activeIndex = 0
  }

  /** 顶级菜单项（当前解析后的数据） */
  private topItems(): MenubarItem[] {
    return this.itemsList
  }

  /** 整栏 disabled（组件语义）：顶级/子项/键盘/shortcut/accessKey 全部拦截 */
  private isBarDisabled(): boolean {
    return this.hasAttr('disabled')
  }

  /** hover 展开生效（trigger=hover 首开语义，或已有菜单打开时的 hover 切换） */
  private isHoverExpansionEnabled(): boolean {
    if (this.getAttr('trigger') === 'hover') return true
    return this.expanded.size > 0
  }

  /** loop 循环导航开关：缺省 true（保持既有循环行为），仅显式 "false" 关闭 */
  private loopEnabled(): boolean {
    return this.getAttr('loop', '') !== 'false'
  }

  /** 弹出侧：显式 side 属性优先（显式物理方位，RTL 不镜像）；缺省水平=bottom、
      竖排=书写起点侧延伸方向（LTR right / RTL left 逻辑镜像） */
  private popupSide(): string {
    const s = this.getAttr('side', '')
    if (s) return s
    if (this.getAttr('orientation') === 'vertical') return this.resolveRtl() ? 'left' : 'right'
    return 'bottom'
  }

  /** 弹出对齐：缺省 start */
  private popupAlign(): string {
    const a = this.getAttr('align', '')
    return a || 'start'
  }

  /** 弹出偏移（px）：缺省 4 */
  private popupOffset(): number {
    const raw = this.getAttr('offset', '')
    if (raw === '') return 4
    const n = Number(raw)
    return Number.isFinite(n) ? n : 4
  }

  /** 当前键盘导航层级的可导航项（group 内联展开，divider/组标题跳过）；
      水平模式顶级追加「···」收纳项（overflow 收纳的顶级项在弹层内展开） */
  private currentItems(): MenuItem[] {
    let items: MenuItem[] = this.itemsList
    for (const v of this.activeStack) {
      if (v === '__more__') {
        // 收纳弹层层级：返回被收纳的顶级项（镜像数据，与 DOM 弹层镜像一一对应）
        return this.flattenLevel(
          this.itemsList.filter((i) => i.value != null && this.collapsedValues.includes(i.value)),
        )
      }
      const parent = items.find((i) => i.value === v)
      if (!parent || !parent.children) return []
      items = parent.children
    }
    const flat = this.flattenLevel(items)
    const more = this.morePseudoItem()
    if (more) flat.push(more as MenuItem)
    return flat
  }

  /** 收纳项「···」的伪数据项：仅水平模式且有被收项时存在（children = 被收顶级项） */
  private morePseudoItem(): MenubarItem | null {
    if (this.mobileMode) return null
    if (this.getAttr('orientation') === 'vertical') return null
    if (this.collapsedValues.length === 0) return null
    return {
      label: '···',
      value: '__more__',
      children: this.itemsList.filter((i) => i.value != null && this.collapsedValues.includes(i.value)),
    }
  }

  /** 收纳弹层 DOM 元素（键盘导航在弹层内时的查询作用域；覆盖原位与 portal 宿主两位置） */
  private moreSubmenu(): HTMLElement | null {
    return this.queryMenu<HTMLElement>('[part="submenu"][data-parent="__more__"]')
  }

  private flattenLevel(items: MenuItem[]): MenuItem[] {
    const flat: MenuItem[] = []
    const walk = (list: MenuItem[]): void => {
      for (const i of list) {
        if (i.type === 'divider') continue
        if (i.type === 'group') {
          if (i.children) walk(i.children)
          continue
        }
        flat.push(i)
      }
    }
    walk(items)
    return flat
  }

  private chainOf(value: string): string[] {
    const chain: string[] = []
    const walk = (items: MenuItem[], trail: string[]): boolean => {
      for (const item of items) {
        if (item.value === value) {
          chain.push(...trail, value)
          return true
        }
        if (item.children) {
          const nextTrail = item.value != null ? [...trail, item.value] : trail
          if (walk(item.children, nextTrail)) return true
        }
      }
      return false
    }
    walk(this.itemsList, [])
    return chain
  }

  private findItem(value: string): MenuItem | undefined {
    let found: MenuItem | undefined
    const walk = (items: MenuItem[]): void => {
      for (const item of items) {
        if (item.value === value) found = item
        else if (item.children) walk(item.children)
      }
    }
    walk(this.itemsList)
    return found
  }

  /** 当前打开/激活路径的顶级菜单 value（activeStack 首位，缺省取 expanded 首值） */
  private openTopValue(): string {
    if (this.activeStack.length > 0) return this.activeStack[0]!
    const first = [...this.expanded][0]
    return first ?? ''
  }

  /** 当前激活子菜单所在顶级项的索引（键盘上下文）；收纳弹层内指向「···」收纳项 */
  private parentTopIndex(): number {
    const first = this.activeStack[0]
    if (first == null) return -1
    if (first === '__more__') return this.topLevelItems().length - 1
    return this.topItems().findIndex((i) => i.value === first)
  }

  /** 顶级导航项（含收纳项「···」，若存在）——键盘/焦点索引统一以此为准 */
  private topLevelItems(): MenuItem[] {
    const flat = this.flattenLevel(this.itemsList)
    const more = this.morePseudoItem()
    if (more) flat.push(more as MenuItem)
    return flat
  }

  /** 全量渲染一次（含所有子菜单与汉堡面板），显隐由 .open class 控制，不随 hover 重建 */
  private renderMenubar(): void {
    const barEl = this.barEl
    if (!barEl) return
    const itemsEl = barEl.querySelector<HTMLElement>('.bar-items')
    const container = itemsEl ?? barEl
    // 重建前先按深度销毁全部子菜单 portal 会话（面板还回原位，防旧宿主孤儿与锚点悬空）
    this.destroyAllPortals()
    container.innerHTML = ''
    this.itemsList.forEach((item, idx) => {
      const wrap = document.createElement('div')
      wrap.className = 'top-wrap'
      // wrap 带 data-value 供水平溢出收纳测量/镜像定位（键盘按钮 data-value 只供 roving 定位）
      if (item.value != null) wrap.dataset.value = item.value
      const hasChildren = !!item.children?.length
      // 叶子项带 href 渲染为 <a>（真链接：SEO/中键新开/右键新窗口天然可用），保留 oas-select 派发
      const btn = document.createElement(hasChildren || !item.href ? 'button' : 'a')
      btn.className = 'top-item'
      btn.setAttribute('part', 'top-item')
      if (!hasChildren && item.href) {
        const href = safeUrl(item.href)
        if (href) btn.setAttribute('href', href)
        if (item.target) btn.setAttribute('target', item.target)
        if (item.target === '_blank') {
          if (!item.rel) btn.setAttribute('rel', 'noopener')
          else if (!/\bnoopener\b/i.test(item.rel)) btn.setAttribute('rel', `${item.rel} noopener`)
        }
      }
      btn.setAttribute('type', 'button')
      btn.setAttribute('role', 'menuitem')
      btn.setAttribute('aria-haspopup', 'menu')
      btn.setAttribute('aria-expanded', 'false')
      btn.setAttribute('tabindex', '-1')
      btn.setAttribute('aria-disabled', String((item.disabled ?? false) || this.isBarDisabled()))
      if (item.value != null) btn.dataset.value = item.value
      if (item.label) btn.setAttribute('aria-label', item.label)
      if (item.icon) {
        const ic = this.createIcon(item.icon, 'icon', item.iconColor)
        if (ic) btn.appendChild(ic)
      }
      if (item.label) btn.append(document.createTextNode(item.label))
      btn.addEventListener('focus', () => {
        this.activeIndex = idx
        this.syncActive()
      })
      btn.addEventListener('click', () => {
        this.keyboardMode = false
        if (item.disabled || this.isBarDisabled()) return
        if (item.children?.length) this.toggleExpand(item.value ?? '')
        else this.select(item)
      })
      btn.addEventListener('mouseenter', () => {
        this.keyboardMode = false
        if (item.disabled || this.isBarDisabled()) return
        // click 首开语义：无开态时 hover 不展开（需点击首开）；一旦有菜单打开，hover 顶级项切换
        if (this.isHoverExpansionEnabled()) this.hoverExpand(item.value ?? '')
      })
      wrap.appendChild(btn)
      if (item.children?.length) {
        const ul = document.createElement('ul')
        ul.className = 'submenu popup-first'
        ul.setAttribute('part', 'submenu')
        ul.setAttribute('role', 'menu')
        ul.dataset.parent = item.value ?? ''
        this.renderSubLevel(ul, item.children, '')
        wrap.appendChild(ul)
      }
      container.appendChild(wrap)
    })
    // 水平溢出收纳「···」：仅水平模式渲染（竖排/移动端汉堡不收纳）；默认隐藏，溢出时 syncOverflowCollapse 显示
    if (!this.mobileMode && this.getAttr('orientation') !== 'vertical') {
      const moreWrap = document.createElement('div')
      moreWrap.className = 'top-wrap'
      moreWrap.dataset.value = '__more__'
      const moreBtn = document.createElement('button')
      moreBtn.className = 'top-item more-item'
      moreBtn.setAttribute('part', 'top-item')
      moreBtn.setAttribute('type', 'button')
      moreBtn.setAttribute('role', 'menuitem')
      moreBtn.setAttribute('aria-haspopup', 'menu')
      moreBtn.setAttribute('aria-expanded', 'false')
      moreBtn.setAttribute('tabindex', '-1')
      moreBtn.dataset.value = '__more__'
      moreBtn.setAttribute('aria-label', this.t('menubar.more'))
      moreBtn.textContent = '···'
      moreBtn.hidden = true
      moreBtn.addEventListener('click', () => {
        this.keyboardMode = false
        if (this.isBarDisabled()) return
        this.toggleExpand('__more__')
      })
      moreBtn.addEventListener('mouseenter', () => {
        this.keyboardMode = false
        if (this.isBarDisabled()) return
        if (this.isHoverExpansionEnabled()) this.hoverExpand('__more__')
      })
      const moreSub = document.createElement('ul')
      moreSub.className = 'submenu popup-first more-popup'
      moreSub.setAttribute('part', 'submenu')
      moreSub.setAttribute('role', 'menu')
      moreSub.dataset.parent = '__more__'
      moreWrap.appendChild(moreBtn)
      moreWrap.appendChild(moreSub)
      container.appendChild(moreWrap)
      // 初始态整体隐藏（壳 + 按钮都藏）：溢出时由 syncOverflowCollapse 显示。
      // 若只藏按钮，SSR 序列化时壳仍占位（rAF 未来得及跑），快照宽度含空壳、
      // 升级后重算隐藏 → 水合前后布局漂移
      moreWrap.hidden = true
      this.moreItemEl = moreWrap
    }
    // 汉堡面板内容（与 bar 同一份 items 数据，顶级项渲染为 subitem）
    if (this.hamburgerPanel) {
      this.hamburgerPanel.innerHTML = ''
      this.renderSubLevel(this.hamburgerPanel, this.itemsList, '')
    }
  }

  /**
   * 递归渲染一层子菜单。scope = 当前叶子归属的 radio 组 id（最近 `type:"group"` 祖先的
   * `value` 字段；无组为 ''）；group 递归时把组 id 传下去。checkbox 项不参与 radio 组。
   */
  private renderSubLevel(container: HTMLElement, items: MenuItem[], scope: string): void {
    for (const item of items) {
      if (item.type === 'divider') {
        const li = document.createElement('li')
        li.className = 'divider'
        li.setAttribute('part', 'divider')
        li.setAttribute('role', 'separator')
        // aria-hidden 与 role=separator 语义互斥（同设会让 role 对 AT 失效），只保留 role
        container.appendChild(li)
        continue
      }
      if (item.type === 'group') {
        const li = document.createElement('li')
        li.className = 'group'
        li.setAttribute('role', 'none')
        const label = document.createElement('span')
        label.className = 'group-label'
        label.textContent = item.label ?? ''
        li.appendChild(label)
        container.appendChild(li)
        // 组 id = 该 group 的 value；未声明 value 的 group 不改变作用域（沿用外层）
        const nextScope = item.value != null ? item.value : scope
        if (item.children) this.renderSubLevel(container, item.children, nextScope)
        continue
      }
      const hasChildren = !!item.children && item.children.length > 0
      const action = !hasChildren && item.kind === 'action'
      const checkbox = !hasChildren && item.kind === 'checkbox'
      // 叶子项带 href 渲染为 <a>（真链接语义），有子菜单的父项仍是 li
      const li = document.createElement(!hasChildren && item.href ? 'a' : 'li') as HTMLElement
      li.className = 'subitem'
      li.setAttribute('part', 'item')
      li.setAttribute(
        'role',
        hasChildren ? 'menuitem' : action ? 'menuitem' : checkbox ? 'menuitemcheckbox' : 'menuitemradio',
      )
      li.setAttribute('tabindex', '-1')
      if (!hasChildren && item.href) {
        const href = safeUrl(item.href)
        if (href) li.setAttribute('href', href)
        if (item.target) li.setAttribute('target', item.target)
        if (item.target === '_blank') {
          if (!item.rel) li.setAttribute('rel', 'noopener')
          else if (!/\bnoopener\b/i.test(item.rel)) li.setAttribute('rel', `${item.rel} noopener`)
        }
      }
      if (item.value != null) li.dataset.value = item.value
      li.setAttribute('aria-disabled', String((item.disabled ?? false) || this.isBarDisabled()))
      if (item.label) li.setAttribute('aria-label', item.label)
      // 组作用域标记：radio 叶子带所在组 id（无组为 ''），checkbox/action 不参与 radio 组
      if (!hasChildren && !action && !checkbox) li.dataset.scope = scope
      if (item.danger) li.classList.add('danger')
      if (item.icon) {
        const ic = this.createIcon(item.icon, 'icon', item.iconColor)
        if (ic) li.appendChild(ic)
      }
      const label = document.createElement('span')
      label.className = 'label'
      label.textContent = item.label ?? ''
      if (hasChildren) {
        li.setAttribute('aria-haspopup', 'menu')
        li.setAttribute('aria-expanded', 'false')
        li.appendChild(label)
        li.append(this.createChevron())
        li.addEventListener('click', () => {
          this.keyboardMode = false
          if (item.disabled || this.isBarDisabled()) return
          this.toggleExpand(item.value ?? '')
        })
        li.addEventListener('mouseenter', () => {
          this.keyboardMode = false
          if (item.disabled || this.isBarDisabled()) return
          this.hoverExpand(item.value ?? '')
        })
        const sub = document.createElement('ul')
        sub.className = 'submenu'
        sub.setAttribute('part', 'submenu')
        sub.setAttribute('role', 'menu')
        sub.dataset.parent = item.value ?? ''
        this.renderSubLevel(sub, item.children!, '')
        li.appendChild(sub)
      } else if (!action) {
        if (checkbox) {
          const mixed = (item as MenubarItem).indeterminate === true
          // 半选态由宿主数据驱动（aria-checked=mixed），DOM 标记供 syncSelection 增量同步时沿用
          if (mixed) li.dataset.mixed = 'true'
          li.setAttribute('aria-checked', mixed ? 'mixed' : String(this.isChecked(item.value)))
        } else {
          li.setAttribute('aria-checked', String(item.value === this.selectedValueOf(scope)))
        }
        const check = document.createElement('span')
        check.className = checkbox ? 'check check--box' : 'check'
        if (!checkbox) check.textContent = '✓'
        li.appendChild(check)
        li.appendChild(label)
        if ((item as MenubarItem).shortcut) {
          const kbd = document.createElement('kbd')
          kbd.className = 'shortcut'
          kbd.textContent = (item as MenubarItem).shortcut!
          li.appendChild(kbd)
        }
        li.addEventListener('click', () => {
          this.keyboardMode = false
          if (item.disabled || this.isBarDisabled()) return
          this.select(item, scope)
        })
        li.addEventListener('mouseenter', () => {
          this.keyboardMode = false
          if (item.disabled || this.isBarDisabled()) return
          this.hoverExpand(item.value ?? '')
        })
      } else {
        li.appendChild(label)
        if ((item as MenubarItem).shortcut) {
          const kbd = document.createElement('kbd')
          kbd.className = 'shortcut'
          kbd.textContent = (item as MenubarItem).shortcut!
          li.appendChild(kbd)
        }
        li.addEventListener('click', () => {
          this.keyboardMode = false
          if (item.disabled || this.isBarDisabled()) return
          this.select(item, scope)
        })
        li.addEventListener('mouseenter', () => {
          this.keyboardMode = false
          if (item.disabled || this.isBarDisabled()) return
          this.hoverExpand(item.value ?? '')
        })
      }
      container.appendChild(li)
    }
  }

  /** 图标名（查表：registerIcon 自定义优先，其次内置注册表）→ 内联 SVG。
   *  iconColor 显式时固定该色（优先于选中/禁用态默认色）；缺省 currentColor 随态着色。
   *  内置单色 path 自带 stroke="currentColor"——iconColor 显式时把 path 的 currentColor 也替换，
   *  否则 path 元素级属性压过 svg 外层 stroke（与 sidebar iconSvg 对齐） */
  private createIcon(icon: string, className = 'icon', iconColor?: string): HTMLElement | null {
    const content = lookupIcon(icon)
    if (!content) return null
    return this.createIconFromPath(content, className, iconColor)
  }

  /** 已解析 path 内容 → 内联 SVG（createIcon 的下游；组件固定 chrome 也可直接喂精确 path 常量） */
  private createIconFromPath(content: string, className = 'icon', iconColor?: string): HTMLElement | null {
    const stroke = iconColor || 'currentColor'
    const coloredContent = iconColor
      ? content.replace(/stroke="currentColor"/g, () => `stroke="${escapeAttr(stroke)}"`)
      : content
    const span = document.createElement('span')
    span.className = className
    span.setAttribute('aria-hidden', 'true')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 16 16')
    svg.setAttribute('width', '1em')
    svg.setAttribute('height', '1em')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('focusable', 'false')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', stroke)
    svg.setAttribute('stroke-width', '1.5')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    svg.innerHTML = coloredContent
    span.appendChild(svg)
    return span
  }

  private createChevron(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'arrow'
    span.setAttribute('aria-hidden', 'true')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 16 16')
    svg.setAttribute('width', '1em')
    svg.setAttribute('height', '1em')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('focusable', 'false')
    svg.innerHTML =
      '<path d="M6 4 L10 8 L6 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'
    span.appendChild(svg)
    return span
  }

  /**
   * value 属性解析为组作用域映射：纯字符串 → { '': value }（根作用域，兼容现有全局命中）；
   * JSON 对象（如 {"mode":"preview"}）→ 原样作为组 id → 选中值映射
   */
  private valueMap(): Record<string, string> {
    const raw = this.getAttr('value', '')
    if (!raw) return {}
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {}
    return { '': raw }
  }

  /** 指定组作用域的选中值（无命中返回 undefined） */
  private selectedValueOf(scope: string): string | undefined {
    return this.valueMap()[scope]
  }

  /** 写回 value：仅根作用域 → 纯字符串（兼容现有）；含命名组 → JSON 对象 */
  private writeValue(map: Record<string, string>): void {
    const keys = Object.keys(map)
    if (keys.length === 1 && keys[0] === '') this.setAttribute('value', map[''] ?? '')
    else this.setAttribute('value', JSON.stringify(map))
  }

  /** checkbox 勾选集（value 为 JSON 数组时解析，否则空集） */
  private checkedSet(): Set<string> {
    const raw = this.getAttr('value', '')
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((v): v is string => typeof v === 'string'))
      }
    } catch {
      // 非数组：空勾选集
    }
    return new Set()
  }

  /** checkbox 项是否勾选（在勾选集内） */
  private isChecked(value: string | undefined): boolean {
    return value != null && this.checkedSet().has(value)
  }

  /** 当前菜单查询根：移动端 = 汉堡面板；桌面 = bar（原位子菜单 + 顶级项）+ 各 portal 宿主 shadow */
  private menuRoots(): Array<ShadowRoot | HTMLElement> {
    if (this.mobileMode) return this.hamburgerPanel ? [this.hamburgerPanel] : []
    const roots: Array<ShadowRoot | HTMLElement> = []
    if (this.barEl) roots.push(this.barEl)
    for (const entry of this.portalSessions.values()) {
      const sr = entry.session.host.shadowRoot
      if (sr) roots.push(sr)
    }
    return roots
  }

  /** 勾选同步根：组件 shadow（含汉堡镜像）+ 全部 portal 宿主 shadow */
  private selectionRoots(): ParentNode[] {
    const roots: ParentNode[] = []
    if (this.shadow) roots.push(this.shadow)
    for (const entry of this.portalSessions.values()) {
      const sr = entry.session.host.shadowRoot
      if (sr) roots.push(sr)
    }
    return roots
  }

  /** 跨菜单根查询（组件 shadow / 汉堡面板 + 活跃子菜单 portal 宿主 shadow） */
  private queryMenu<T extends HTMLElement>(selector: string): T | null {
    for (const root of this.menuRoots()) {
      const hit = root.querySelector<T>(selector)
      if (hit) return hit
    }
    return null
  }

  /** 键盘导航当前作用域根：移动端汉堡面板 / 收纳弹层层级 = 收纳弹层本身；桌面 = 菜单根全集 */
  private navRoots(): ParentNode[] {
    if (this.mobileMode && this.hamburgerPanel) return [this.hamburgerPanel]
    if (this.activeStack[0] === '__more__') {
      const more = this.moreSubmenu()
      return more ? [more] : []
    }
    return this.menuRoots()
  }

  private queryNav<T extends HTMLElement>(selector: string): T | null {
    for (const root of this.navRoots()) {
      const hit = root.querySelector<T>(selector)
      if (hit) return hit
    }
    return null
  }

  /** 键盘路径的叶子作用域：从 DOM li 的 data-scope 读取（无组为 ''） */
  private scopeOf(value: string): string {
    const li = this.queryMenu<HTMLElement>(`[part="item"][data-value="${value}"]`)
    return li?.dataset.scope ?? ''
  }

  /** value 变化 → 轻量同步叶子项勾选态（aria-checked，不重建 DOM）；action 项无勾选态 */
  private syncSelection(): void {
    if (!this.shadow) return
    const map = this.valueMap()
    const checked = this.checkedSet()
    for (const root of this.selectionRoots()) {
      for (const li of root.querySelectorAll<HTMLElement>('[part="item"]')) {
        // 带子菜单的项是父节点，无勾选态
        if (li.getAttribute('aria-haspopup') === 'menu') continue
        // action 项（role=menuitem 且无 data-scope）不参与勾选，不设 aria-checked
        if (li.getAttribute('role') === 'menuitem' && !li.hasAttribute('data-scope')) {
          li.removeAttribute('aria-checked')
          continue
        }
        if (li.getAttribute('role') === 'menuitemcheckbox') {
          // indeterminate（宿主数据传入，DOM 标记 dataset.mixed）→ aria-checked=mixed，不随勾选集改写
          li.setAttribute(
            'aria-checked',
            li.dataset.mixed === 'true' ? 'mixed' : String(checked.has(li.dataset.value ?? '')),
          )
          continue
        }
        const scope = li.dataset.scope ?? ''
        li.setAttribute('aria-checked', String(li.dataset.value === map[scope]))
      }
    }
  }

  /** 展开状态 → .open class + aria-expanded（不重建 DOM）；同时写回 open 属性（非受控通道）。
      桌面模式只同步 bar 内的子菜单，移动模式只同步汉堡面板内的子菜单（另一侧 display:none 不参与，
      避免隐藏树残留 .open 干扰 openSubmenus 计数与 Tab 陷阱范围）。 */
  private syncOpen(): void {
    if (!this.shadow) return
    for (const btn of this.shadow.querySelectorAll<HTMLElement>('[part="top-item"]')) {
      const open = this.expanded.has(btn.dataset.value ?? '')
      btn.setAttribute('aria-expanded', String(open))
    }
    if (this.mobileMode) {
      if (this.hamburgerPanel) {
        for (const ul of this.hamburgerPanel.querySelectorAll<HTMLElement>('[part="submenu"]')) {
          ul.classList.toggle('open', this.expanded.has(ul.dataset.parent ?? ''))
        }
      }
    } else {
      // 桌面：组件 shadow 内的 bar 子菜单 + 已挂出 portal 宿主 shadow 内的子菜单统一同步显隐
      // （已搬入宿主的子菜单不在 barEl 查询范围内，需双位置覆盖，关闭时才能摘掉 .open 触发还原）
      const roots: ParentNode[] = []
      if (this.barEl) roots.push(this.barEl)
      for (const entry of this.portalSessions.values()) {
        const sr = entry.session.host.shadowRoot
        if (sr) roots.push(sr)
      }
      for (const root of roots) {
        for (const ul of root.querySelectorAll<HTMLElement>('[part="submenu"]')) {
          ul.classList.toggle('open', this.expanded.has(ul.dataset.parent ?? ''))
        }
      }
    }
    if (this.hamburgerPanel) {
      this.hamburgerPanel.classList.toggle('open', this.hamburgerOpen)
    }
    if (this.hamburgerBtn) {
      this.hamburgerBtn.setAttribute('aria-expanded', String(this.hamburgerOpen))
    }
    // 内部展开态写回 open 属性（受控/非受控双模式：宿主可监听 oas-open-change 接管）
    const value = this.openTopValue()
    if (this.getAttr('open', '') !== value) this.setAttribute('open', value)
    // 会话先于定位：面板落位最终宿主后再量尺寸写坐标
    this.syncSubmenuPortals()
    this.syncEscapeLayer()
    this.syncSubmenuPositions()
  }

  // ===== 子菜单默认 portal 会话管理 =====

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退局部 absolute */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** 显式 append-to 解析（空串返回 null；未命中选择器返回 null） */
  private resolveAppendTarget(): HTMLElement | null {
    const appendTo = this.getAttr('append-to', '').trim()
    if (appendTo === '') return null
    return resolveOverlayPortalTarget(appendTo, true)
  }

  /**
   * 当前子菜单 portal 是否生效：
   * 基础条件 = 桌面 + 已连接 + 直连 document（移动端汉堡 / SSR / 内嵌他组件 shadow 恒原位）；
   * 其上显式 `append-to`（非空且选择器命中）优先于 `portal` 开关——与全库「`append-to` 优先」契约对齐；
   * 无显式目标时才看 `portalOn()`（缺省 on，off 回退原位）。
   */
  private portalActive(): boolean {
    if (this.mobileMode || !this.isConnected) return false
    if (this.getRootNode() !== document) return false
    const appendTo = this.getAttr('append-to', '').trim()
    if (appendTo !== '') return this.resolveAppendTarget() !== null
    return this.portalOn()
  }

  /** 子菜单逻辑深度：一级 / 收纳弹层 = 1，多级嵌套按 chainOf 路径长度递增 */
  private submenuDepth(ul: HTMLElement): number {
    const parent = ul.dataset.parent ?? ''
    if (parent === '__more__') return 1
    if (!parent) return 0
    return Math.max(1, this.chainOf(parent).length)
  }

  /** 子菜单锚点：一级下拉 / 收纳弹层 = 容器内顶级触发器按钮；多级嵌套 = 父项 li */
  private submenuAnchor(ul: HTMLElement): HTMLElement | null {
    if (ul.classList.contains('popup-first')) {
      const wrap = ul.parentElement
      return wrap?.querySelector<HTMLElement>(':scope > [part="top-item"]') ?? wrap
    }
    return ul.parentElement
  }

  /** 是否为多级嵌套子菜单（原位沿 DOM 祖先判定；portal 态按所属会话 + popup-first 类判定） */
  private isNestedSubmenu(sub: HTMLElement): boolean {
    if (sub.classList.contains('popup-first')) return false
    if (this.portalSessions.has(sub)) return true
    return !!sub.parentElement?.closest('[part="submenu"]')
  }

  /** 跨宿主包含判定：节点是否落在菜单树（组件 shadow 或任一子菜单 portal 宿主子树）内 */
  private isInMenuTree(target: EventTarget | null): boolean {
    if (!(target instanceof Node)) return false
    let node: Node | null = target
    while (node) {
      if (node === this) return true
      for (const entry of this.portalSessions.values()) {
        if (node === entry.session.host) return true
      }
      if (node instanceof ShadowRoot) {
        node = node.host
        continue
      }
      node = node.parentNode
    }
    return false
  }

  /** 逐层下钻取真实深活动元素（穿透 shadow / portal 宿主） */
  private activeDeep(): Element | null {
    let active: Element | null = document.activeElement
    try {
      while (active && active.shadowRoot && active.shadowRoot.activeElement) {
        active = active.shadowRoot.activeElement
      }
    } catch {
      return active
    }
    return active
  }

  /** 门守卫：按需挂载打开的子菜单、必要时拆解失效会话（深→浅销毁、浅→深挂载） */
  private syncSubmenuPortals(): void {
    if (!this.shadow || this.portalSyncing) return
    const active = this.portalActive()
    if (!active) {
      this.destroyAllPortals()
      return
    }
    const appendTo = this.getAttr('append-to', '').trim()
    const hasExplicitTarget = appendTo !== ''
    const explicitTarget = hasExplicitTarget ? this.resolveAppendTarget() : null
    // append-to 非空优先：选择器未命中回退原位（不挂 portal）
    if (hasExplicitTarget && !explicitTarget) {
      this.destroyAllPortals()
      return
    }
    const openUls: HTMLElement[] = []
    for (const root of this.menuRoots()) {
      for (const ul of root.querySelectorAll<HTMLElement>('[part="submenu"].open')) {
        if (ul.classList.contains('hamburger-panel')) continue
        if (!openUls.includes(ul)) openUls.push(ul)
      }
    }
    const openSet = new Set(openUls)
    // 1) 拆解不再打开 / 目标变更 / 宿主断连的会话（深度从深到浅，先还回内层再还回一级）
    const stale: Array<[HTMLElement, number]> = []
    for (const [ul, entry] of this.portalSessions) {
      if (
        !openSet.has(ul) ||
        entry.explicitTarget !== explicitTarget ||
        !entry.session.host.isConnected ||
        !entry.session.host.shadowRoot?.contains(ul)
      ) {
        stale.push([ul, entry.depth])
      }
    }
    stale.sort((a, b) => b[1] - a[1])
    for (const [ul] of stale) this.destroyPortalSession(ul)
    // 2) 复用会话：刷新变量/状态属性镜像（data-rtl / show-arrow）与继承上下文
    for (const ul of openUls) {
      const entry = this.portalSessions.get(ul)
      if (entry) entry.session.forwardVars()
    }
    // 3) 新挂载打开的子菜单（浅→深：父面板先落位，嵌套锚点 li 随父面板进入宿主后仍可测量）
    const toMount = openUls
      .filter((ul) => !this.portalSessions.has(ul))
      .map((ul) => ({ ul, depth: this.submenuDepth(ul) }))
      .sort((a, b) => a.depth - b.depth)
    if (toMount.length === 0) return
    this.portalSyncing = true
    try {
      for (const { ul, depth } of toMount) {
        const anchor = this.submenuAnchor(ul)
        if (!anchor) continue
        const session = mountOverlayPortal({
          component: 'menubar',
          style: STYLE,
          panel: ul,
          owner: this,
          zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
          inheritContext: true,
          // data-rtl 驱动 portal shadow 内 chevron 镜像；show-arrow 驱动一级下拉箭头伪元素
          mirrorHostAttrs: ['data-rtl', 'show-arrow'],
          ...(explicitTarget ? { target: explicitTarget } : {}),
        })
        if (!session) continue
        this.attachPortalListeners(ul, session.host)
        this.portalSessions.set(ul, { session, anchor, depth, explicitTarget })
      }
    } finally {
      this.portalSyncing = false
    }
  }

  /** portal 宿主事件桥：跨宿主悬停取消定时器 / 面板 mouseleave 延迟收起 / 键盘导航冒泡接手 */
  private attachPortalListeners(ul: HTMLElement, host: HTMLElement): void {
    ul.addEventListener('keydown', this.handlePortalKey)
    ul.addEventListener('mouseenter', this.handlePortalEnter)
    ul.addEventListener('mouseleave', this.handlePortalLeave)
    host.addEventListener('mouseenter', this.handlePortalEnter)
  }

  private handlePortalKey = (e: Event): void => {
    this.handleKey(e as KeyboardEvent)
  }

  private handlePortalEnter = (): void => {
    this.clearHoverCloseTimer()
  }

  private handlePortalLeave = (e: Event): void => {
    const related = (e as MouseEvent).relatedTarget as EventTarget | null
    if (!this.isInMenuTree(related)) this.scheduleHoverClose()
  }

  /** 还原面板 DOM 后短暂抑制合成 mouseenter 触发的 hover 展开（见 hoverSuppressed 注释） */
  private suppressSyntheticHover(): void {
    this.hoverSuppressed = true
    if (this.hoverSuppressTimer) clearTimeout(this.hoverSuppressTimer)
    this.hoverSuppressTimer = setTimeout(() => {
      this.hoverSuppressTimer = null
      this.hoverSuppressed = false
    }, 0)
  }

  /** 销毁单个子菜单 portal 会话：面板还回锚点（原位 CSS 零内联残留），宿主零孤儿 */
  private destroyPortalSession(ul: HTMLElement): void {
    const entry = this.portalSessions.get(ul)
    if (!entry) return
    this.suppressSyntheticHover()
    this.portalSessions.delete(ul)
    ul.removeEventListener('keydown', this.handlePortalKey)
    ul.removeEventListener('mouseenter', this.handlePortalEnter)
    ul.removeEventListener('mouseleave', this.handlePortalLeave)
    entry.session.host.removeEventListener('mouseenter', this.handlePortalEnter)
    const { anchor } = entry
    entry.session.destroy()
    if (ul.parentElement !== anchor) anchor.appendChild(ul)
    this.clearPortalPosition(ul)
  }

  /** 按深度从深到浅销毁全部会话（关闭/切模式/重建/断连统一收口） */
  private destroyAllPortals(): void {
    if (this.portalSessions.size === 0) return
    const entries = [...this.portalSessions.entries()].sort((a, b) => b[1].depth - a[1].depth)
    for (const [ul] of entries) this.destroyPortalSession(ul)
  }

  /** 清 portal 态写入的内联定位与位移，还原组件 CSS 的原位 absolute + 逻辑 inset 语义 */
  private clearPortalPosition(sub: HTMLElement): void {
    this.clearPositionInline(sub)
    sub.style.removeProperty('transform')
  }

  /** 清定位相关内联属性（不动 --popup-offset / transform-origin 等原位几何变量） */
  private clearPositionInline(sub: HTMLElement): void {
    sub.style.removeProperty('position')
    sub.style.removeProperty('inset-inline-start')
    sub.style.removeProperty('inset-inline-end')
    sub.style.removeProperty('left')
    sub.style.removeProperty('top')
    sub.style.removeProperty('right')
    sub.style.removeProperty('bottom')
  }

  // ===== 跨宿主悬停桥（120ms 延迟收起） =====

  private clearHoverCloseTimer(): void {
    if (this.hoverCloseTimer) clearTimeout(this.hoverCloseTimer)
    this.hoverCloseTimer = null
  }

  private scheduleHoverClose(): void {
    this.clearHoverCloseTimer()
    this.hoverCloseTimer = setTimeout(() => {
      this.hoverCloseTimer = null
      this.collapseHoverState()
    }, 120)
  }

  /** 悬停延迟收起到点：清空展开态并同步 DOM/portal 会话 */
  private collapseHoverState(): void {
    if (this.expanded.size === 0 && this.activeStack.length === 0) return
    this.activeStack = []
    this.expanded.clear()
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
  }

  // ===== 共享 Esc 层 =====

  private syncEscapeLayer(): void {
    const openNow = this.expanded.size > 0 || (this.mobileMode && this.hamburgerOpen)
    if (openNow && this.isConnected) this.armEscapeLayer()
    else this.releaseEscape()
  }

  private armEscapeLayer(): void {
    if (this.releaseEscapeLayer) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'menubar',
      active: () => this.expanded.size > 0 || (this.mobileMode && this.hamburgerOpen),
      handle: () => {
        const hadOpen = this.expanded.size > 0 || (this.mobileMode && this.hamburgerOpen)
        if (!hadOpen) return false
        const focusInMenu = this.isInMenuTree(this.activeDeep())
        const parentIdx = this.parentTopIndex()
        const topValue = this.openTopValue()
        this.clearHoverCloseTimer()
        this.activeStack = []
        this.expanded.clear()
        if (this.mobileMode) this.hamburgerOpen = false
        this.syncOpen()
        this.syncActive()
        this.syncRoving()
        if (focusInMenu) {
          if (this.mobileMode) {
            this.hamburgerBtn?.focus()
          } else {
            let idx = parentIdx
            if (idx < 0) idx = this.topLevelItems().findIndex((i) => i.value === topValue)
            if (idx >= 0) this.activeIndex = idx
            const top = this.topLevelItems()[this.activeIndex]
            if (top?.value != null) {
              this.shadow.querySelector<HTMLElement>(`[part="top-item"][data-value="${top.value}"]`)?.focus()
            }
          }
        }
        return true
      },
    })
  }

  private releaseEscape(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  /**
   * 子菜单视口边界翻转 + 一级下拉定位几何。翻转由样式表类表达，本方法只做测量与切类；
   * 多级嵌套逐级检测（DOM 序外层先于内层，内层 rect 反映外层翻转后的真实布局）。
   * 回折/上弹边界一律取**视口**（含安全边距）：bar/bar-items/top-wrap 均无 overflow 裁剪，
   * 面板本就允许越出 bar 盒（拿 bar 缘当边界会把未越视口的面板全部误回折）；
   * 显式 `side`/`orientation` 走物理方位判定，不走此缺省分支。
   * 测量抗污染：宽度/高度一律用 offsetWidth/offsetHeight（transform 免疫）——
   * 进场动画 scale 0.96→1 会污染 getBoundingClientRect 的宽高（同帧测量取到动画起点），
   * 位置仍用 getBoundingClientRect（父项不受动画影响；子项原点即自身左上角，scale 不位移）。
   */
  private syncSubmenuPositions(): void {
    if (!this.shadow) return
    const margin = 8
    // 视口边界 = 可视带 [offsetLeft, offsetLeft + width] × [offsetTop, offsetTop + height]
    // （getViewportRect：visualViewport 优先；桌面偏移 0 与旧 innerWidth/innerHeight 逐像素一致）
    const vp = getViewportRect()
    const bandLeft = vp.offsetLeft
    const bandRight = vp.offsetLeft + vp.width
    const bandTop = vp.offsetTop
    const bandBottom = vp.offsetTop + vp.height
    const rtl = this.resolveRtl()
    // 运行时切方向（根级/祖先 dir 变化不触发本组件 update）→ 面板同步时刷新镜像开关，
    // 保证 CSS 逻辑 inset 按 RTL/LTR 正确应用（否则沿用上次形态，顶级面板会溢出视口）
    this.toggleAttribute('data-rtl', rtl)
    // 运行时 dir 变化未走 update：portal 宿主 data-rtl 镜像同步刷新（否则 chevron/箭头沿用旧方向）
    for (const entry of this.portalSessions.values()) {
      const host = entry.session.host
      if (host.hasAttribute('data-rtl') !== rtl) entry.session.forwardVars()
    }
    const openSubs: HTMLElement[] = []
    if (this.mobileMode) {
      openSubs.push(...this.shadow.querySelectorAll<HTMLElement>('[part="submenu"].open'))
    } else {
      for (const root of this.menuRoots()) {
        openSubs.push(...root.querySelectorAll<HTMLElement>('[part="submenu"].open'))
      }
    }
    for (const sub of openSubs) {
      const portalEntry = this.portalSessions.get(sub)
      if (portalEntry) {
        // portal 态：锚点视口矩形 + 面板 offset 尺寸 → position:fixed 物理 left/top（翻转判定 + 8px 夹取）
        this.positionPortaledSubmenu(sub, portalEntry.anchor, vp)
        continue
      }
      // 原位态：清掉可能残留的 portal 内联定位（不触碰 --popup-offset / transform-origin）
      this.clearPositionInline(sub)
      // 级联子菜单的父项是 li；一级下拉的容器是 div（wrap），closest('li') 为 null 时回退直接父元素
      const parentItem = (sub.closest('li') ?? sub.parentElement) as HTMLElement | null
      if (!parentItem) continue
      const parentRect = parentItem.getBoundingClientRect()
      const parentLeft = parentRect.left
      const parentRight = parentRect.right
      const itemWidth = parentItem.offsetWidth
      const subWidth = sub.offsetWidth
      const subHeight = sub.offsetHeight
      // 先复位纵向翻转类再测量：翻转类会改变面板实际位置，带着上次结果再测会让判定自相印证
      // （上一拍翻上去了，这一拍量到的顶缘已不再越底 → 被误判翻回）。横向回折类只依赖父项几何。
      sub.classList.remove('flip-up', 'flip-down')
      const isNested = this.isNestedSubmenu(sub)
      if (isNested) {
        // 级联：浮出侧（书写终点侧）空间不足回折、底部不足向上。
        // RTL 下面板贴父项左缘向左浮出，改检父项左缘减面板宽是否越出视口左缘
        const overflowsEnd = rtl
          ? parentLeft - subWidth < bandLeft + margin
          : parentLeft + itemWidth + subWidth > bandRight - margin
        sub.classList.toggle('flip-left', overflowsEnd)
        sub.classList.remove('flip-right')
        const subTop = sub.getBoundingClientRect().top
        sub.classList.toggle('flip-up', subTop + subHeight > bandBottom - margin)
        sub.classList.remove('flip-down')
      } else {
        const side = this.popupSide()
        if (side === 'right') {
          // 显式物理 side：判定保持物理（与 side 类的物理 inset 对应，RTL 不镜像）
          sub.classList.toggle('flip-left', parentLeft + itemWidth + subWidth > bandRight - margin)
          sub.classList.remove('flip-right')
        } else if (side === 'left') {
          sub.classList.toggle('flip-right', parentLeft - subWidth < bandLeft + margin)
          sub.classList.remove('flip-left')
        } else if (rtl) {
          // 缺省（bottom）RTL：面板贴父项右缘向左展开，检左缘溢出——边界只取可视带左缘。
          // bar/bar-items/top-wrap 均无 overflow 裁剪（面板越出 bar 正常可见），bar 缘不是裁切
          // 边界：拿它当边界会让 bar 落在面板必经路径上的项全部误回折（回折落到组件左缘甚至组件外）。
          // 回折后（贴父项左缘向右展开）补可视带右缘二次校验：回折会把面板顶出可视带右缘时保持不回折，
          // 确保面板右缘不越可视带。
          const flips = parentRight - subWidth < bandLeft + margin && parentLeft + subWidth <= bandRight - margin
          sub.classList.toggle('flip-right', flips)
          sub.classList.remove('flip-left')
        } else {
          // 缺省（bottom）LTR：面板贴父项左缘向右展开，检右缘溢出——边界只取可视带右缘
          sub.classList.toggle('flip-right', parentLeft + subWidth > bandRight - margin)
          sub.classList.remove('flip-left')
        }
        const subTop = sub.getBoundingClientRect().top
        if (side === 'top') {
          sub.classList.toggle('flip-down', subTop < bandTop + margin)
          sub.classList.remove('flip-up')
        } else {
          sub.classList.toggle('flip-up', subTop + subHeight > bandBottom - margin)
          sub.classList.remove('flip-down')
        }
        // 翻转后清除 align-center 的 translate，避免双重位移
        if (
          sub.classList.contains('flip-up') ||
          sub.classList.contains('flip-down') ||
          sub.classList.contains('flip-left') ||
          sub.classList.contains('flip-right')
        ) {
          sub.style.transform = 'none'
        }
      }
    }
    // 一级下拉几何类（side/align/offset）+ 方向感知动画开口；收纳弹层跳过（固定右对齐 .more-popup）
    const popupFirstEls: HTMLElement[] = []
    for (const root of this.mobileMode ? [this.shadow] : this.menuRoots()) {
      popupFirstEls.push(...root.querySelectorAll<HTMLElement>('.popup-first'))
    }
    for (const sub of popupFirstEls) {
      if (sub.dataset.parent === '__more__') continue
      const side = this.popupSide()
      const align = this.popupAlign()
      sub.classList.remove('side-top', 'side-bottom', 'side-left', 'side-right')
      sub.classList.add(`side-${side}`)
      sub.classList.remove('align-start', 'align-center', 'align-end')
      sub.classList.add(`align-${align}`)
      sub.style.setProperty('--popup-offset', `${this.popupOffset()}px`)
      sub.style.transformOrigin = this.popupOrigin(sub)
    }
    for (const sub of openSubs) {
      sub.style.transformOrigin = this.popupOrigin(sub)
    }
  }

  /**
   * portal 态子菜单定位：锚点视口矩形 + 面板 offset 尺寸计算物理 `left/top`（position:fixed）。
   * 复用既有翻转判定（一级按 side/align/offset，多级按书写终点侧浮出；收纳弹层对齐书写终点缘），
   * 并夹取进可视带 [band + 8px, band - 8px]；清掉冲突逻辑 inset 与 align-center 位移。
   */
  private positionPortaledSubmenu(
    sub: HTMLElement,
    anchor: HTMLElement,
    vp: { offsetLeft: number; offsetTop: number; width: number; height: number },
  ): void {
    const margin = 8
    const bandLeft = vp.offsetLeft
    const bandRight = vp.offsetLeft + vp.width
    const bandTop = vp.offsetTop
    const bandBottom = vp.offsetTop + vp.height
    const rtl = this.resolveRtl()
    const rect = anchor.getBoundingClientRect()
    const anchorW = anchor.offsetWidth || rect.width
    const anchorH = anchor.offsetHeight || rect.height
    const w = sub.offsetWidth
    const h = sub.offsetHeight
    const offset = this.popupOffset()
    const side = this.popupSide()
    const align = this.popupAlign()
    let left = rect.left
    let top = rect.bottom + offset

    if (this.isNestedSubmenu(sub)) {
      // 多级嵌套：向书写终点侧浮出（LTR 右 / RTL 左），不足回折；纵向与父项顶对齐（-4px）
      const overflowsEnd =
        vp.width > 0 && (rtl ? rect.left - w < bandLeft + margin : rect.right + w > bandRight - margin)
      sub.classList.toggle('flip-left', overflowsEnd)
      sub.classList.remove('flip-right')
      left = overflowsEnd ? (rtl ? rect.right : rect.left - w) : rtl ? rect.left - w : rect.right
      top = rect.top - 4
      if (vp.height > 0 && top + h > bandBottom - margin) {
        sub.classList.add('flip-up')
        top = rect.bottom + 4 - h
      } else {
        sub.classList.remove('flip-up')
      }
      sub.classList.remove('flip-down')
    } else if (sub.dataset.parent === '__more__') {
      // 收纳弹层：对齐触发器书写终点缘（LTR 右 / RTL 左），不足回折到起点缘
      const alignEndLeft = rtl ? rect.left : rect.right - w
      const overflowsStart =
        vp.width > 0 && (rtl ? alignEndLeft + w > bandRight - margin : alignEndLeft < bandLeft + margin)
      sub.classList.toggle('flip-right', overflowsStart)
      sub.classList.remove('flip-left')
      left = overflowsStart ? (rtl ? rect.right - w : rect.left) : alignEndLeft
      top = side === 'top' ? rect.top - offset - h : rect.bottom + offset
      if (side === 'top') {
        const down = vp.height > 0 && top < bandTop + margin
        sub.classList.toggle('flip-down', down)
        sub.classList.remove('flip-up')
        if (down) top = rect.bottom + offset
      } else {
        const up = vp.height > 0 && top + h > bandBottom - margin
        sub.classList.toggle('flip-up', up)
        sub.classList.remove('flip-down')
        if (up) top = rect.top - offset - h
      }
    } else if (side === 'right' || side === 'left') {
      // 显式物理方位（竖排）：RTL 不镜像；纵向按 align 对齐后再做底缘翻转
      if (side === 'right') {
        const flipLeft = vp.width > 0 && rect.right + offset + w > bandRight - margin
        sub.classList.toggle('flip-left', flipLeft)
        sub.classList.remove('flip-right')
        left = flipLeft ? rect.left - offset - w : rect.right + offset
      } else {
        const flipRight = vp.width > 0 && rect.left - offset - w < bandLeft + margin
        sub.classList.toggle('flip-right', flipRight)
        sub.classList.remove('flip-left')
        left = flipRight ? rect.right + offset : rect.left - offset - w
      }
      if (align === 'center') top = rect.top + anchorH / 2 - h / 2
      else if (align === 'end') top = rect.bottom - h
      else top = rect.top
      if (vp.height > 0 && top + h > bandBottom - margin) {
        sub.classList.add('flip-up')
        top = rect.top - offset - h
      } else {
        sub.classList.remove('flip-up')
      }
      sub.classList.remove('flip-down')
    } else {
      // 一级下拉（bottom/top）：水平按 align 逻辑对齐，纵向按 side + offset
      if (align === 'center') left = rect.left + anchorW / 2 - w / 2
      else if (align === 'end') left = rtl ? rect.left : rect.right - w
      else left = rtl ? rect.right - w : rect.left
      if (rtl) {
        const flips = vp.width > 0 && rect.right - w < bandLeft + margin && rect.left + w <= bandRight - margin
        sub.classList.toggle('flip-right', flips)
        sub.classList.remove('flip-left')
        if (flips) left = rect.left
      } else {
        const flips = vp.width > 0 && rect.left + w > bandRight - margin
        sub.classList.toggle('flip-right', flips)
        sub.classList.remove('flip-left')
        if (flips) left = rect.right - w
      }
      if (side === 'top') {
        top = rect.top - offset - h
        const down = vp.height > 0 && top < bandTop + margin
        sub.classList.toggle('flip-down', down)
        sub.classList.remove('flip-up')
        if (down) top = rect.bottom + offset
      } else {
        top = rect.bottom + offset
        const up = vp.height > 0 && top + h > bandBottom - margin
        sub.classList.toggle('flip-up', up)
        sub.classList.remove('flip-down')
        if (up) top = rect.top - offset - h
      }
    }

    // 夹取进可视带（8px 安全边距）；可视带比面板窄时以左/上缘为准
    if (vp.width > 0) {
      const minLeft = bandLeft + margin
      const maxLeft = bandRight - margin - w
      left = maxLeft < minLeft ? minLeft : Math.min(Math.max(left, minLeft), maxLeft)
    }
    if (vp.height > 0) {
      const minTop = bandTop + margin
      const maxTop = bandBottom - margin - h
      top = maxTop < minTop ? minTop : Math.min(Math.max(top, minTop), maxTop)
    }

    // 物理 fixed 坐标写入；清掉冲突逻辑 inset（side/align 类仍保留作状态钩子与箭头对齐）
    sub.style.position = 'fixed'
    sub.style.setProperty('inset-inline-start', 'auto')
    sub.style.setProperty('inset-inline-end', 'auto')
    sub.style.right = 'auto'
    sub.style.bottom = 'auto'
    sub.style.left = `${Math.round(left)}px`
    sub.style.top = `${Math.round(top)}px`
    // align-center 类的 transform: translateX/Y(-50%) 在物理坐标下会双重位移，强制归零
    sub.style.transform = 'none'
  }

  /** 弹出动画开口方向：一级按 side/align，级联向浮出侧（flip 回折反向）；翻转后开口反向；
      收纳弹层固定对齐书写终点缘。RTL 下逻辑侧镜像（收纳弹层左端、级联浮出侧向左） */
  private popupOrigin(sub: HTMLElement): string {
    const rtl = this.resolveRtl()
    if (sub.dataset.parent === '__more__') {
      const endSide = rtl ? 'left' : 'right'
      return sub.classList.contains('flip-up') ? `bottom ${endSide}` : `top ${endSide}`
    }
    const isNested = this.isNestedSubmenu(sub)
    // 级联：origin 取面板贴父项一侧（浮出侧的反向缘）；RTL 浮出侧镜像
    if (isNested) {
      const outward = rtl ? 'left' : 'right'
      return sub.classList.contains('flip-left') ? `${outward === 'right' ? 'left' : 'right'} top` : `${outward} top`
    }
    const side = this.popupSide()
    const ax = this.popupAlignX()
    const flippedUp = sub.classList.contains('flip-up')
    const flippedDown = sub.classList.contains('flip-down')
    if (side === 'bottom') return flippedUp ? `bottom ${ax}` : `top ${ax}`
    if (side === 'top') return flippedDown ? `top ${ax}` : `bottom ${ax}`
    // side left/right 为显式物理方位（与物理 inset 类对应），origin 不随 RTL 镜像
    if (side === 'right') return 'left center'
    return 'right center'
  }

  /** align 的物理轴向映射（transform-origin 用）：start/end 是逻辑语义，按书写方向落物理侧 */
  private popupAlignX(): string {
    const a = this.popupAlign()
    if (a === 'center') return 'center'
    const end = a === 'end'
    return this.resolveRtl() ? (end ? 'left' : 'right') : end ? 'right' : 'left'
  }

  /**
   * 水平溢出收纳：水平模式容器宽度不足时，超宽顶级项收进末尾「···」收纳弹层。
   * 仅水平模式；竖排/移动端汉堡不收纳（各自形态不需要）。
   * 测量用 offsetWidth/clientWidth（transform 免疫）；先复位再测量——collapsed 项 display:none
   * 宽为 0，直接量会把「已收纳状态」误判成「无溢出」（RO 再次触发时全部弹回）。
   */
  private syncOverflowCollapse(): void {
    const barEl = this.barEl
    if (!barEl) return
    if (this.getAttr('orientation') === 'vertical' || this.mobileMode) {
      this.collapsedValues = []
      return
    }
    const itemsEl = barEl.querySelector<HTMLElement>('.bar-items') ?? barEl
    const moreWrap = this.moreItemEl
    const topEls = [...itemsEl.querySelectorAll<HTMLElement>(':scope > .top-wrap')]
    const dataEls = topEls.filter((w) => w.dataset.value !== '__more__')
    if (dataEls.length === 0) return
    // 零宽守卫：SSR shim / 未布局环境 clientWidth=0 而项宽可读，会误判全溢出——
    // 把全部项收进「···」烤进快照，升级后无真实容器约束永远恢复不了。
    // 零宽时不判定（保持全部可见 + 收纳项隐藏），等真实布局（rAF/ResizeObserver）再算。
    if (itemsEl.clientWidth <= 0) {
      dataEls.forEach((w) => w.removeAttribute('data-collapsed'))
      this.collapsedValues = []
      if (moreWrap) {
        moreWrap.hidden = true
        const moreBtn = moreWrap.querySelector<HTMLElement>('.more-item')
        if (moreBtn) moreBtn.hidden = true
      }
      return
    }
    // 复位再测量
    dataEls.forEach((w) => w.removeAttribute('data-collapsed'))
    if (moreWrap) moreWrap.hidden = true
    // 显示收纳项量出其宽度（有溢出时它要占位，可用宽度须扣除；无溢出最后会再隐藏）
    let moreWidth = 0
    if (moreWrap) {
      moreWrap.hidden = false
      moreWidth = moreWrap.offsetWidth
      moreWrap.hidden = true
    }
    const avail = itemsEl.clientWidth
    let acc = 0
    let firstOverflow = -1
    dataEls.forEach((w, i) => {
      acc += w.offsetWidth
      if (firstOverflow === -1 && acc > avail) firstOverflow = i
    })
    let hasOverflow = firstOverflow !== -1
    if (hasOverflow && moreWidth > 0) {
      // 有溢出：收纳项自身占 moreWidth，重算首个溢出项（可用宽度 - 收纳项宽）
      const avail2 = avail - moreWidth
      acc = 0
      firstOverflow = -1
      dataEls.forEach((w, i) => {
        acc += w.offsetWidth
        if (firstOverflow === -1 && acc > avail2) firstOverflow = i
      })
      if (firstOverflow === -1) firstOverflow = dataEls.length - 1 // 兜底：至少收一项腾位
    }
    dataEls.forEach((w, i) => {
      w.toggleAttribute('data-collapsed', hasOverflow && i >= firstOverflow)
    })
    this.collapsedValues = hasOverflow
      ? dataEls
          .filter((_, i) => i >= firstOverflow)
          .map((w) => w.dataset.value ?? '')
          .filter(Boolean)
      : []
    // 收纳项「···」显隐 + 弹层内容（被收项镜像，点击选中对应 value）
    if (!moreWrap) return
    moreWrap.hidden = !hasOverflow
    const moreBtn = moreWrap.querySelector<HTMLElement>('.more-item')
    if (moreBtn) moreBtn.hidden = !hasOverflow
    const moreSub = moreWrap.querySelector<HTMLElement>('[part="submenu"]')
    if (moreSub && hasOverflow) {
      moreSub.innerHTML = ''
      for (const v of this.collapsedValues) {
        const item = this.findItem(v)
        if (item) moreSub.appendChild(this.buildMoreMirror(item))
      }
    }
    // 「···」高亮：选中项（radio 根值 / checkbox 勾选集）被收纳时，收纳项显示选中态
    // （选中项在溢出弹层里条上看不到 ✓，由收纳指示器本身高亮表达"选中项在其中"）+ aria-current 供读屏
    const checked = this.checkedSet()
    const rootValue = this.selectedValueOf('')
    const selectedInside = hasOverflow && this.collapsedValues.some((v) => v === rootValue || checked.has(v))
    moreBtn?.classList.toggle('child-selected', selectedInside)
    if (selectedInside) moreBtn?.setAttribute('aria-current', 'true')
    else moreBtn?.removeAttribute('aria-current')
  }

  /**
   * 收纳弹层镜像项：被收顶级项按叶子项渲染（保留 kind 语义与 href 链接）。
   * 限制记录：被收纳的含子菜单顶级项在弹层内不展开级联子菜单，按叶子项点选
   * （弹层内展开子菜单需嵌套浮层 + 焦点链翻倍，本期只支持叶子语义，与 menu 收纳行为一致）。
   */
  private buildMoreMirror(item: MenuItem): HTMLElement {
    const checkbox = item.kind === 'checkbox'
    const action = item.kind === 'action'
    const mixed = checkbox && (item as MenubarItem).indeterminate === true
    const li = document.createElement(item.href ? 'a' : 'li') as HTMLElement
    li.className = 'subitem more-mirror'
    li.setAttribute('part', 'item')
    li.setAttribute('role', action ? 'menuitem' : checkbox ? 'menuitemcheckbox' : 'menuitemradio')
    li.setAttribute('tabindex', '-1')
    if (item.href) {
      const href = safeUrl(item.href)
      if (href) li.setAttribute('href', href)
      if (item.target) li.setAttribute('target', item.target)
      if (item.target === '_blank') {
        if (!item.rel) li.setAttribute('rel', 'noopener')
        else if (!/\bnoopener\b/i.test(item.rel)) li.setAttribute('rel', `${item.rel} noopener`)
      }
    }
    if (item.value != null) li.dataset.value = item.value
    if (mixed) li.dataset.mixed = 'true'
    li.setAttribute('aria-disabled', String((item.disabled ?? false) || this.isBarDisabled()))
    if (item.label) li.setAttribute('aria-label', item.label)
    if (item.danger) li.classList.add('danger')
    if (item.icon) {
      const ic = this.createIcon(item.icon, 'icon', item.iconColor)
      if (ic) li.appendChild(ic)
    }
    if (!action) {
      li.setAttribute(
        'aria-checked',
        mixed ? 'mixed' : String(checkbox ? this.isChecked(item.value) : item.value === this.selectedValueOf('')),
      )
      const check = document.createElement('span')
      check.className = checkbox ? 'check check--box' : 'check'
      if (!checkbox) check.textContent = '✓'
      li.appendChild(check)
    }
    const label = document.createElement('span')
    label.className = 'label'
    label.textContent = item.label ?? ''
    li.appendChild(label)
    li.addEventListener('click', (e: Event) => {
      e.stopPropagation()
      this.keyboardMode = false
      if (item.disabled || this.isBarDisabled()) return
      this.select(item, '')
    })
    li.addEventListener('mouseenter', () => {
      this.keyboardMode = false
      if (item.disabled || this.isBarDisabled()) return
      this.hoverExpand(item.value ?? '')
    })
    return li
  }

  /** 键盘激活态 → .active class（不重建 DOM）；跨组件 shadow + 活跃子菜单 portal 宿主 */
  private syncActive(): void {
    for (const root of this.navRoots()) {
      for (const el of root.querySelectorAll('.active')) el.classList.remove('active')
    }
    const item = this.currentItems()[this.activeIndex]
    if (!item || item.value == null) return
    const selector = this.mobileMode || this.activeStack.length > 0 ? '[part="item"]' : '[part="top-item"]'
    this.queryNav<HTMLElement>(`${selector}[data-value="${item.value}"]`)?.classList.add('active')
  }

  /** roving tabindex：仅当前顶级项可 Tab 到达；整栏 disabled 时全部 -1 */
  private syncRoving(): void {
    for (const btn of this.shadow.querySelectorAll<HTMLElement>('[part="top-item"]')) {
      btn.setAttribute('tabindex', '-1')
    }
    for (const root of this.menuRoots()) {
      for (const li of root.querySelectorAll<HTMLElement>('[part="item"]')) {
        li.setAttribute('tabindex', '-1')
      }
    }
    if (this.isBarDisabled()) return
    const topIdx = this.activeStack.length === 0 ? this.activeIndex : this.parentTopIndex()
    // 顶级序列含收纳项「···」（topLevelItems 而非 topItems）
    const top = this.topLevelItems()[topIdx]
    if (top?.value != null) {
      const sel = this.mobileMode ? '[part="item"]' : '[part="top-item"]'
      const el = this.mobileMode
        ? this.hamburgerPanel?.querySelector<HTMLElement>(`${sel}[data-value="${top.value}"]`)
        : this.shadow.querySelector<HTMLElement>(`${sel}[data-value="${top.value}"]`)
      el?.setAttribute('tabindex', '0')
    }
  }

  /** 把焦点移到当前层级激活项（仅键盘模式；hover/点击不移动焦点） */
  private focusCurrent(): void {
    if (!this.keyboardMode) return
    if (this.mobileMode && this.activeStack.length === 0 && !this.hamburgerOpen) {
      this.hamburgerBtn?.focus()
      return
    }
    if (this.activeStack.length === 0) {
      // 顶级序列含收纳项「···」（topLevelItems 而非 topItems）；顶级项恒在组件 shadow 内
      const top = this.topLevelItems()[this.activeIndex]
      if (top?.value == null) return
      if (this.mobileMode) {
        this.hamburgerPanel?.querySelector<HTMLElement>(`[part="item"][data-value="${top.value}"]`)?.focus()
      } else {
        this.shadow.querySelector<HTMLElement>(`[part="top-item"][data-value="${top.value}"]`)?.focus()
      }
      return
    }
    const item = this.currentItems()[this.activeIndex]
    if (!item || item.value == null) return
    this.queryNav<HTMLElement>(`[part="item"][data-value="${item.value}"]`)?.focus()
  }

  /** hover：级联展开到该项所在路径（同级互斥），同步导航上下文但不移动焦点 */
  private hoverExpand(value: string): void {
    if (!value) return
    // DOM 还原瞬间浏览器补发的合成 mouseenter（指针实际不在该项上）不触发重开
    if (this.hoverSuppressed) return
    // 菜单项 mouseenter / 悬停路径切换即取消待执行的延迟收起（跨宿主悬停桥）
    this.clearHoverCloseTimer()
    // 收纳项「···」：非数据项，直接切到其展开态（弹层 = 被收项镜像）
    if (value === '__more__') {
      const next = new Set(['__more__'])
      if (next.size === this.expanded.size && [...next].every((v) => this.expanded.has(v))) return
      this.expanded = next
      this.activeStack = ['__more__']
      this.syncOpen()
      this.syncActive()
      this.syncRoving()
      return
    }
    const chain = this.chainOf(value)
    if (chain.length === 0) return
    const item = this.findItem(value)
    const open = item?.children?.length ? chain : chain.slice(0, -1)
    const next = new Set(open)
    if (next.size === this.expanded.size && [...next].every((v) => this.expanded.has(v))) return
    this.expanded = next
    this.activeStack = chain.slice(0, -1)
    const levelItems = this.currentItems()
    const idx = levelItems.findIndex((i) => i.value === value)
    if (idx >= 0) this.activeIndex = idx
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
  }

  /** 点击：展开/收起子菜单 */
  private toggleExpand(value: string): void {
    this.clearHoverCloseTimer()
    // 收纳项「···」：非数据项，直接切换其展开态（不走 chainOf——不在 items 树里）
    if (value === '__more__') {
      const next = new Set(this.expanded)
      if (next.has('__more__')) next.delete('__more__')
      else next.add('__more__')
      this.expanded = next
      this.activeStack = [...next]
      this.syncOpen()
      this.syncActive()
      this.syncRoving()
      return
    }
    if (this.expanded.has(value)) {
      this.expanded = new Set(this.chainOf(value).slice(0, -1))
      this.activeStack = [...this.expanded]
    } else {
      const chain = this.chainOf(value)
      this.expanded = new Set(chain)
      this.activeStack = chain.slice(0, -1)
      const levelItems = this.currentItems()
      const idx = levelItems.findIndex((i) => i.value === value)
      if (idx >= 0) this.activeIndex = idx
    }
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
  }

  private select(item: MenuItem, scope = '', restoreFocusTop = true): void {
    // action 项：动作语义，不参与 value 选中态（不写回、不打勾），只通知宿主
    if (item.kind === 'action') {
      this.emit('select', { value: item.value, kind: 'action' })
    } else if (item.kind === 'checkbox') {
      // checkbox 项：多选勾选集，value 为 JSON 数组；点击切换存留
      const checked = this.checkedSet()
      const v = item.value ?? ''
      if (checked.has(v)) checked.delete(v)
      else checked.add(v)
      this.setAttribute('value', JSON.stringify([...checked]))
      this.emit('select', { value: item.value, checked: checked.has(v) })
    } else {
      // radio 项：按组作用域写回（非受控通道）。组内更新该组选中值，其余组保留；
      // 无组（scope=''）保持纯字符串 value 兼容现有
      const map = this.valueMap()
      map[scope] = item.value ?? ''
      this.writeValue(map)
      this.emit('select', { value: item.value })
    }
    // 收起策略（kind 语义优先，全局开关兜底）：
    // - action：缺省收起整条级联（桌面菜单惯例）；item 级 keepOpen 例外（宿主显式退出默认行为）
    // - checkbox/radio：组选择语义，缺省保持展开（连续勾选 / 换选场景）
    // - 全局 close-on-select="false"：action 也不收（整体连选场景）
    // 收起只走非受控路径：内部态清空 → syncOpen 写回 open 属性 → oas-open-change 派发；
    // 受控宿主监听事件拉回 open 即保持展开（组件不绕过事件链擅自覆盖宿主受控值）
    if (item.kind === 'action' && (item as MenubarItem).keepOpen !== true && this.closeOnSelectEnabled()) {
      // 可编辑焦点内触发的 shortcut 不把焦点抢到菜单栏（编辑器 Ctrl+S 后光标留在原地）
      if (restoreFocusTop) {
        this.collapseAndFocusTop()
      } else {
        // 不抢焦点路径也要同步 DOM（弹层 .open 清空 + open 属性写回），不能只清内部态
        this.collapseToTop()
        this.syncOpen()
        this.syncActive()
        this.syncRoving()
      }
    } else {
      this.syncSelection()
    }
  }

  /** close-on-select：缺省 true（桌面菜单栏选中即收，共识默认）；
      显式 close-on-select="true"/"false" 覆盖缺省 */
  private closeOnSelectEnabled(): boolean {
    // 布尔属性语义：存在即 true（含 close-on-select="" 空值），仅显式 "false" 关闭；
    // 未设置（hasAttr 为 false）时按缺省收（与 menu 的 hasAttr+缺省模式一致）
    if (!this.hasAttr('close-on-select')) return true
    return this.getAttr('close-on-select', '') !== 'false'
  }

  /** 收起全部浮层并聚焦回打开子菜单的顶级项（菜单栏行为）；返回是否有实际收起（供 Esc 决定是否消费） */
  private collapseAndFocusTop(): boolean {
    const hadOpen = this.expanded.size > 0 || this.hamburgerOpen
    const parentIdx = this.parentTopIndex()
    const topValue = this.openTopValue()
    this.clearHoverCloseTimer()
    this.activeStack = []
    this.expanded.clear()
    if (this.mobileMode) this.hamburgerOpen = false
    if (parentIdx >= 0) {
      this.activeIndex = parentIdx
    } else {
      const idx = this.topLevelItems().findIndex((i) => i.value === topValue)
      if (idx >= 0) this.activeIndex = idx
    }
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
    this.focusCurrent()
    return hadOpen
  }

  /** 键盘进入子菜单：展开并聚焦第一个/最后一个可用子项 */
  private enterSubmenu(item: MenuItem, focusLast = false): void {
    if (!item.children?.length) return
    this.activeStack.push(item.value ?? '')
    this.expanded = new Set(this.activeStack)
    const children = this.currentItems()
    const enabled = children.map((c, i) => (c.disabled ? -1 : i)).filter((i) => i >= 0)
    this.activeIndex = enabled.length > 0 ? (focusLast ? enabled[enabled.length - 1]! : enabled[0]!) : 0
  }

  /** 键盘返回父级：收起子菜单并聚焦父级项 */
  private leaveSubmenu(): void {
    const value = this.activeStack.pop()
    this.expanded = new Set(this.activeStack)
    const parentLevel = this.currentItems()
    this.activeIndex = parentLevel.findIndex((i) => i.value === value)
    if (this.activeIndex < 0) this.activeIndex = 0
  }

  /** 一级子菜单返回顶级：关闭并聚焦回父级顶级项（ARIA menubar） */
  private leaveOrCloseSubmenu(): void {
    if (this.activeStack.length > 1) {
      this.leaveSubmenu()
    } else {
      this.collapseAndFocusTop()
    }
  }

  private collapseToTop(): void {
    this.clearHoverCloseTimer()
    this.activeStack = []
    this.expanded.clear()
  }

  private moveActive(enabled: number[], dir: 1 | -1): void {
    const len = enabled.length
    if (len === 0) return
    if (this.activeIndex < 0) {
      this.activeIndex = dir === 1 ? enabled[0]! : enabled[len - 1]!
      return
    }
    const cur = enabled.indexOf(this.activeIndex)
    if (!this.loopEnabled()) {
      const next = cur + dir
      if (next >= 0 && next < len) this.activeIndex = enabled[next]!
      return
    }
    this.activeIndex = enabled[(cur + dir + len) % len]!
  }

  private moveTopTo(total: number, target: number): void {
    if (total === 0) return
    if (this.loopEnabled()) this.activeIndex = ((target % total) + total) % total
    else this.activeIndex = Math.min(Math.max(target, 0), total - 1)
  }

  private handleKey(e: KeyboardEvent): void {
    if (this.isBarDisabled()) return
    const atTop = this.activeStack.length === 0
    const vert = this.getAttr('orientation') === 'vertical' || this.mobileMode
    const items = this.currentItems()
    const enabled = items.map((i, idx) => (i.disabled ? -1 : idx)).filter((i) => i >= 0)
    if (enabled.length === 0) return
    this.keyboardMode = true
    const active = items[this.activeIndex]
    const openOrSelect = (): void => {
      if (!active || active.disabled) return
      if (active.children?.length) this.enterSubmenu(active)
      else this.select(active, this.scopeOf(active.value ?? ''))
    }
    const moveTop = (dir: 1 | -1): void => {
      this.collapseToTop()
      this.moveActive(enabled, dir)
    }
    if (atTop && !vert) {
      // 水平顶级：左右移动、下/上开子菜单
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        moveTop(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        moveTop(1)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (active && !active.disabled && active.children?.length) this.enterSubmenu(active)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (active && !active.disabled && active.children?.length) this.enterSubmenu(active, true)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openOrSelect()
      } else if (e.key === 'Escape') {
        // 有实际收起才消费（真实收起才 preventDefault）；顶级无展开子菜单且汉堡未开时
        // 纯空操作零消费——Esc 继续冒泡，由外层浮层（modal/drawer 层栈）正常关闭
        if (this.collapseAndFocusTop()) e.preventDefault()
      } else if (e.key === 'Home') {
        e.preventDefault()
        this.activeIndex = enabled[0]!
      } else if (e.key === 'End') {
        e.preventDefault()
        this.activeIndex = enabled[enabled.length - 1]!
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        this.typeahead(e.key)
      } else {
        return
      }
    } else if (atTop && vert) {
      // 竖排/移动端汉堡顶级：上下移动、右/Enter 开子菜单
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveTop(1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveTop(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (active && !active.disabled && active.children?.length) this.enterSubmenu(active)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openOrSelect()
      } else if (e.key === 'Escape') {
        // 有实际收起才消费：汉堡开启时收汉堡、有展开子菜单时收子菜单；两者皆无时
        // 纯空操作零消费（Esc 冒泡给外层浮层，同水平顶级分支口径）
        if (this.collapseAndFocusTop()) e.preventDefault()
      } else if (e.key === 'Home') {
        e.preventDefault()
        this.activeIndex = enabled[0]!
      } else if (e.key === 'End') {
        e.preventDefault()
        this.activeIndex = enabled[enabled.length - 1]!
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        this.typeahead(e.key)
      } else {
        return
      }
    } else {
      // 子菜单层：上下移动、左右进入/返回、Enter 选中、Esc 收起
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        this.leaveOrCloseSubmenu()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (active && !active.disabled && active.children?.length) {
          this.enterSubmenu(active)
        } else {
          // 叶子项：关闭子菜单并移到下一个顶级项（ARIA menubar）
          const parentIdx = this.parentTopIndex()
          this.collapseToTop()
          this.moveTopTo(this.topItems().length, parentIdx + 1)
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        this.moveActive(enabled, 1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        this.moveActive(enabled, -1)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openOrSelect()
      } else if (e.key === 'Escape') {
        // 子菜单层：collapseAndFocusTop 必真实收起（activeStack 非空）——按返回值消费
        if (this.collapseAndFocusTop()) e.preventDefault()
      } else if (e.key === 'Home') {
        e.preventDefault()
        this.activeIndex = enabled[0]!
      } else if (e.key === 'End') {
        e.preventDefault()
        this.activeIndex = enabled[enabled.length - 1]!
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        this.typeahead(e.key)
      } else {
        return
      }
    }
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
    this.focusCurrent()
  }

  /** typeahead：缓冲字符序列，跳转当前层 label 匹配的项（startsWith 优先，includes 兜底），超时 500ms 重置 */
  private typeahead(char: string): void {
    this.typeaheadBuffer += char.toLowerCase()
    if (this.typeaheadTimer) clearTimeout(this.typeaheadTimer)
    this.typeaheadTimer = setTimeout(() => {
      this.typeaheadBuffer = ''
    }, 500)
    const items = this.currentItems()
    const buf = this.typeaheadBuffer
    // 匹配：label startsWith 优先，无则 includes
    const match = (pred: (s: string) => boolean) =>
      items.findIndex((i) => !i.disabled && i.label && pred(i.label.toLowerCase()))
    let idx = match((s) => s.startsWith(buf))
    if (idx === -1) idx = match((s) => s.includes(buf))
    if (idx === -1) return
    this.activeIndex = idx
    const item = items[idx]
    if (item) {
      const sel = this.mobileMode || this.activeStack.length > 0 ? '[part="item"]' : '[part="top-item"]'
      const el = this.queryNav<HTMLElement>(`${sel}[data-value="${item.value}"]`)
      el?.focus({ preventScroll: true })
    }
  }

  /**
   * 输入上下文判定：事件原始目标（composedPath 首项，穿透 shadow）是否是可编辑控件。
   * 输入法组合中同样视为输入上下文（Esc/Alt 组合交给输入法）。
   */
  private isEditableKeyboardTarget(e: KeyboardEvent): boolean {
    if (isImeKeyEvent(e)) return true
    const target = e.composedPath()[0] ?? e.target
    if (!(target instanceof HTMLElement)) return false
    const tag = target.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
  }

  /**
   * editable-shortcuts 属性归一（三态开关，运行时切换即时生效）：
   * - 缺省 / "all"：现行行为——带 Ctrl/Cmd 的已定义 shortcut 与 F1–F24 单键在可编辑焦点内照常触发
   *   （默认不变，向后兼容）；
   * - "safe"：编辑键让路——编辑键 = Ctrl/Cmd + C/V/X/A/Z/Y（大小写不敏感），即「Ctrl+S 保存可达、
   *   Ctrl+C 让路给浏览器原生复制」；其余形态照旧；
   * - "none"：可编辑焦点内一律不放行（所有已定义 shortcut 让路给控件）。
   * 非法值回落 "all" 并 devWarn 一次（同实例同值只告警一次，避免每次按键刷屏）。
   */
  private editableShortcutsMode(): 'all' | 'safe' | 'none' {
    const raw = this.getAttr('editable-shortcuts', '')
    if (raw === 'safe') return 'safe'
    if (raw === 'none') return 'none'
    if (raw !== '' && raw !== 'all' && this.lastInvalidEditableShortcuts !== raw) {
      this.lastInvalidEditableShortcuts = raw
      devWarn(`[oas-menubar] 非法 editable-shortcuts "${raw}"，已回落 all；合法值：all/safe/none`)
    }
    return 'all'
  }

  /**
   * 可编辑焦点内仍可触发的 shortcut 形态（行为由 editable-shortcuts 属性控制，三态见
   * editableShortcutsMode）：
   * - Ctrl / Cmd 组合（Ctrl+S / Cmd+N 等编辑器核心动作；AltGr 带 altKey，不会命中 Ctrl-only 绑定）
   * - F1–F24 单键功能键（不产生文本、不移动光标）
   * 其余（普通字符、方向/编辑键、Alt 访问键）一律让路。
   * "safe" 档下编辑键（Ctrl/Cmd + C/V/X/A/Z/Y）额外让路；"none" 档下一律不放行。
   */
  private shortcutAllowedInEditable(e: KeyboardEvent): boolean {
    const mode = this.editableShortcutsMode()
    if (mode === 'none') return false
    const isFuncKey = /^f\d{1,2}$/.test(e.key.toLowerCase())
    if (mode === 'safe') {
      // safe 档：F 功能键照常；Ctrl/Cmd 组合中编辑键（C/V/X/A/Z/Y，大小写不敏感）让路
      if (isFuncKey) return true
      if (e.ctrlKey || e.metaKey) return !EDITABLE_EDIT_KEYS.has(e.key.toLowerCase())
      return false
    }
    // all 档（缺省）：Ctrl/Cmd 组合全放行，F 功能键放行
    if (e.ctrlKey || e.metaKey) return true
    return isFuncKey
  }

  /**
   * shortcuts-in-editable：可编辑焦点内 shortcut 放行总开关（布尔属性，缺省关）。
   * 开启后 INPUT / TEXTAREA / SELECT / contenteditable（含编辑器 contentDOM——
   * contenteditable 元素的 isContentEditable 天然覆盖）聚焦时 shortcut 照常派发，
   * 覆盖 editable-shortcuts 三态限制——编辑器类应用主动作面就是编辑器，宿主以此显式
   * 退出防误触基线；缺省关 = editable-shortcuts 机制原样（向后兼容，防误触不变）。
   * 布尔属性语义：存在即 true（含空值），仅显式 "false" 关闭；运行时切换即时生效
   * （keydown 时现读，无需重渲染）。
   */
  private shortcutsInEditableEnabled(): boolean {
    if (!this.hasAttr('shortcuts-in-editable')) return false
    return this.getAttr('shortcuts-in-editable', '') !== 'false'
  }

  /** 文档级键盘：shortcut 快捷键 + Alt 访问键 + Alt 聚焦 + 子菜单 Tab 焦点陷阱 */
  private handleDocumentKey = (e: KeyboardEvent): void => {
    if (this.isBarDisabled()) return
    // IME 组合中一律让路（含带修饰键的组合，交给输入法）
    if (isImeKeyEvent(e)) return
    const editable = this.isEditableKeyboardTarget(e)
    // 快捷键（shortcut 字段）：命中即触发对应项 select（Ctrl+N / Ctrl+Shift+S / F9 等）。
    // 可编辑上下文守卫（2026-11-01 下游编辑器需求）：带 Ctrl/Meta 的组合键与 F1–F24 单键
    // 仍生效（编辑器内 Ctrl+S 保存必须可达）；普通可打印字符、方向/编辑键、Alt 访问键与
    // AltGr 组合继续让路，不劫持输入与光标。
    // 放行粒度由 editable-shortcuts 属性控制（三态：all / safe / none，见 shortcutAllowedInEditable）；
    // shortcuts-in-editable 总开关开启时不做粒度判定，可编辑焦点内 shortcut 一律照常派发。
    const shortcutItem = this.matchShortcut(e)
    if (shortcutItem) {
      if (editable && !this.shortcutsInEditableEnabled() && !this.shortcutAllowedInEditable(e)) return
      e.preventDefault()
      if (shortcutItem.disabled) return
      this.keyboardMode = true
      // 可编辑焦点内触发的 shortcut 不抢焦点（保持编辑器光标）；其余场景沿用原行为
      this.select(shortcutItem, this.scopeOf(shortcutItem.value ?? ''), !editable)
      return
    }
    // 其余文档级按键（Alt 访问键 / Alt 聚焦 / Tab 陷阱）在可编辑焦点内一律让路
    if (editable) return
    // Alt 单独按下：聚焦菜单栏第一个可用顶级项（移动端聚焦汉堡按钮）
    if (e.key === 'Alt' && !e.ctrlKey && !e.metaKey) {
      if (this.mobileMode) {
        e.preventDefault()
        this.keyboardMode = true
        this.hamburgerBtn?.focus()
        return
      }
      const first = this.topItems().findIndex((i) => !i.disabled)
      if (first < 0) return
      e.preventDefault()
      this.keyboardMode = true
      this.collapseToTop()
      this.activeIndex = first
      this.syncOpen()
      this.syncActive()
      this.syncRoving()
      this.focusCurrent()
      return
    }
    // Alt + 访问键：打开对应顶级菜单并聚焦首子项（移动端：开汉堡面板后进入该菜单）
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.length === 1) {
      const idx = this.topItems().findIndex((it) => {
        if (it.disabled) return false
        const ak = it.accessKey ?? firstAscii(it.label)
        return ak != null && ak.toLowerCase() === e.key.toLowerCase()
      })
      if (idx >= 0) {
        e.preventDefault()
        this.keyboardMode = true
        this.activeIndex = idx
        if (this.mobileMode) {
          if (!this.hamburgerOpen) this.toggleHamburger(true)
          const item = this.topItems()[idx]
          if (item?.children?.length) this.enterSubmenu(item)
          this.syncOpen()
          this.syncActive()
          this.syncRoving()
          this.focusCurrent()
          return
        }
        this.collapseToTop()
        const item = this.topItems()[idx]
        if (item?.children?.length) this.enterSubmenu(item)
        this.syncOpen()
        this.syncActive()
        this.syncRoving()
        this.focusCurrent()
      }
      return
    }
    // 焦点陷阱：子菜单打开时 Tab 在打开的子项间循环（移动端在汉堡面板内循环）
    if (e.key === 'Tab' && (this.mobileMode ? this.hamburgerOpen : this.expanded.size > 0)) {
      const focusable = this.openSubmenuItems()
      if (focusable.length === 0) return
      e.preventDefault()
      // 逐层下钻真实焦点（portal 态焦点在宿主 shadow 内，this.shadow.activeElement 为 null 会恒跳首项）
      const deep = this.activeDeep()
      const current = focusable.indexOf(deep as HTMLElement)
      const next = e.shiftKey ? (current - 1 + focusable.length) % focusable.length : (current + 1) % focusable.length
      focusable[next]?.focus()
    }
  }

  /** 当前最深层打开子菜单的可用子项（Tab 陷阱范围；跨组件 shadow + portal 宿主，按逻辑深度取最深） */
  private openSubmenuItems(): HTMLElement[] {
    if (!this.shadow) return []
    const openUls: HTMLElement[] = []
    if (this.mobileMode) {
      if (this.hamburgerPanel) {
        openUls.push(...this.hamburgerPanel.querySelectorAll<HTMLElement>('.submenu.open'))
      }
    } else {
      for (const root of this.menuRoots()) {
        openUls.push(...root.querySelectorAll<HTMLElement>('.submenu.open'))
      }
    }
    if (openUls.length === 0) return []
    let deepest = openUls[0]!
    let bestDepth = -1
    for (const ul of openUls) {
      const depth = this.mobileMode && ul.classList.contains('hamburger-panel') ? 0 : this.submenuDepth(ul)
      if (depth >= bestDepth) {
        bestDepth = depth
        deepest = ul
      }
    }
    return [...deepest.querySelectorAll<HTMLElement>('[part="item"]')].filter(
      (li) => li.getAttribute('aria-disabled') !== 'true',
    )
  }

  /** 移动端外点关闭汉堡面板；桌面 portal 开态外点收起（路径含组件或任一子菜单宿主则豁免） */
  private handleDocumentPointerDown = (e: PointerEvent): void => {
    if (this.mobileMode) {
      if (!this.hamburgerOpen) return
      if (e.composedPath().includes(this)) return
      this.toggleHamburger(false)
      return
    }
    if (this.expanded.size === 0 && this.activeStack.length === 0) return
    if (!this.portalActive()) return
    const path = e.composedPath()
    if (path.includes(this)) return
    for (const entry of this.portalSessions.values()) {
      if (path.includes(entry.session.host)) return
    }
    this.clearHoverCloseTimer()
    this.collapseToTop()
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
  }

  /** 汉堡面板开关（移动端导航入口） */
  private toggleHamburger(force?: boolean): void {
    const next = force ?? !this.hamburgerOpen
    if (!next) {
      this.hamburgerOpen = false
      this.expanded.clear()
      this.activeStack = []
      this.syncOpen()
      this.syncActive()
      this.syncRoving()
      return
    }
    this.hamburgerOpen = true
    this.syncOpen()
  }

  /** breakpoint 属性 → matchMedia 监听（窄宽命中即切移动模式）；桌面模式无 breakpoint 时永远 false */
  private syncMobileMode(): void {
    const bp = this.getAttr('breakpoint', '')
    const query = bp ? `(max-width: ${bp}px)` : ''
    if (query === this.mobileMqQuery) {
      this.setMobileMode(query ? (this.mobileMq?.matches ?? false) : false)
      return
    }
    this.mobileMq?.removeEventListener('change', this.handleMq)
    this.mobileMq = null
    this.mobileMqQuery = query
    if (!query || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      this.setMobileMode(false)
      return
    }
    const mq = window.matchMedia(query)
    this.mobileMq = mq
    mq.addEventListener('change', this.handleMq)
    this.onCleanup(() => mq.removeEventListener('change', this.handleMq))
    this.setMobileMode(mq.matches)
  }

  private handleMq = (e: MediaQueryListEvent): void => {
    this.setMobileMode(e.matches)
  }

  private setMobileMode(on: boolean): void {
    if (this.mobileMode === on) return
    this.mobileMode = on
    // 模式切换：收起全部浮层/汉堡，避免残留展开态
    this.hamburgerOpen = false
    this.expanded.clear()
    this.activeStack = []
    this.classList.toggle('oas-menubar--mobile', on)
    this.barEl?.classList.toggle('mobile', on)
    this.syncOpen()
    this.syncActive()
    this.syncRoving()
  }

  /** 解析快捷键字符串并匹配键盘事件；支持 Ctrl/Cmd/Shift/Alt 组合（如 "Ctrl+Shift+S"） */
  private matchShortcut(e: KeyboardEvent): MenuItem | undefined {
    const key = e.key.toLowerCase()
    const find = (items: MenuItem[]): MenuItem | undefined => {
      for (const item of items) {
        if (item.children?.length) {
          const found = find(item.children)
          if (found) return found
          continue
        }
        const sc = (item as MenubarItem).shortcut
        if (!sc) continue
        const parts = sc.split('+').map((p) => p.trim())
        const hitKey = parts[parts.length - 1]!.toLowerCase()
        const mods = new Set(parts.slice(0, -1).map((p) => p.toLowerCase()))
        // 绑定规则：「修饰键+键」直接绑定（如 Ctrl+N）；单键仅限 F 功能键（正则 ^f\d{1,2}$，
        // 未钳 F1-F12 范围——f0/f13+ 同样放行）可绑定，
        // 其余单键（字母/数字/Delete/Esc 等）仅作展示不绑定，避免劫持全局键盘输入
        if (mods.size === 0 && !/^f\d{1,2}$/.test(hitKey)) continue
        const ctrl = mods.has('ctrl') || mods.has('control')
        const meta = mods.has('meta') || mods.has('cmd') || mods.has('command')
        const shift = mods.has('shift')
        const alt = mods.has('alt') || mods.has('option')
        if (e.ctrlKey === ctrl && e.metaKey === meta && e.shiftKey === shift && e.altKey === alt && key === hitKey) {
          return item
        }
      }
      return undefined
    }
    return find(this.itemsList)
  }
}
