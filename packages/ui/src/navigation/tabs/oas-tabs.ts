import { OASElement } from '@oas-ui/core/oas-element'
import { lookupIcon } from '@oas-ui/icons/runtime'
import { chevronDownPath } from '@oas-ui/icons/icons/chevron-down'
import { chevronLeftPath } from '@oas-ui/icons/icons/chevron-left'
import { chevronRightPath } from '@oas-ui/icons/icons/chevron-right'
import { chevronUpPath } from '@oas-ui/icons/icons/chevron-up'
import { morePath } from '@oas-ui/icons/icons/more'
import { plusPath } from '@oas-ui/icons/icons/plus'
import { TOUCH_TARGET_CSS } from '../../shared/touch-target.js'
import { isRtl } from '../../shared/direction.js'
import { safeUrl } from '../../shared/safe-url.js'
import { stableHash36 } from '../../shared/stable-id.js'
import { normalizeSizeStrict, ALL_SIZES } from '../../shared/size.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import type { OASTabPanel } from './oas-tab-panel.js'
import { registeredTabsCapabilities, onTabsCapabilityRegistered } from './oas-tabs-capability.js'
import { devWarn } from '../../shared/dev-warn.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { getViewportRect } from '../../overlay/floating/index.js'

export type TabsSize = 'xs' | 'small' | 'medium' | 'large' | 'xl'

/** 非法 size 告警：回落 medium 并在 dev 下 console.warn 一次（同值去重）；sm/md/lg 别名由 shared/size 静默映射，不告警 */
const warnedSizes = new Set<string>()
function warnInvalidSize(raw: string): void {
  if (warnedSizes.has(raw)) return
  warnedSizes.add(raw)
  devWarn(`[oas-tabs] 非法 size "${raw}"，已回落 medium；合法值：xs/small/medium/large/xl`)
}

export type TabsPanelMode = 'keep' | 'lazy' | 'destroy'
export type TabsActivation = 'auto' | 'manual'

/** 面板/标签稳定 id 序列（模块级唯一，跨实例不冲突） */
const VALID_PANEL_MODES: readonly TabsPanelMode[] = ['keep', 'lazy', 'destroy']

/** 非法 panel-mode 归一化：回落 keep 并在 dev 下 console.warn 一次（同值去重） */
function normalizePanelMode(raw: string): TabsPanelMode {
  if ((VALID_PANEL_MODES as readonly string[]).includes(raw)) return raw as TabsPanelMode
  if (!warnedModes.has(raw)) {
    warnedModes.add(raw)
    devWarn(`[oas-tabs] 非法 panel-mode "${raw}"，已回落 keep；合法值：keep/lazy/destroy`)
  }
  return 'keep'
}

const warnedModes = new Set<string>()

/**
 * manager 能力（manager 能力包 controller）在宿主渲染/更新管线上的挂接点。
 *
 * 核心（OASTabs）不实现任何管理交互，仅保留逐标签渲染挂接：能力包经能力注册表
 * （oas-tabs-capability.js）注入后，update 构建标签时委托给本接口方法；未注入能力时
 * manager 专属交互（editable 双击重命名 / context-menu 右键菜单 / sortable 拖拽排序）
 * 静默失效并在 dev 下告警一次。
 */
export interface TabsManagerCapability {
  /** 单个标签构建完成后的渲染装饰（目前 = sortable 拖拽：draggable + 拖拽事件 → oas-reorder）。
      核心每次重建标签时调用；未开启 sortable 或 disabled 标签由能力自行跳过。 */
  decorateTab(tab: HTMLElement, tablist: HTMLElement, value: string, disabled: boolean): void
}

/** manager 能力未注入的告警文案（仅纯核入口 navigation/tabs/core 消费者会触发；主路径已默认内含能力） */
const TABS_MANAGER_CAPABILITY_HINT =
  '[oas-tabs] manager 能力未注入：检测到 context-menu / sortable / editable 配置但能力缺失，相关配置已静默失效。主路径 @oas-ui/ui/navigation/tabs 已默认内含该能力；仅纯核路径 navigation/tabs/core 需要显式 import "@oas-ui/ui/navigation/tabs/manager"（import 即注册）或改从主路径引入。'

/** manager 能力告警去重（同值去重，同控件惯例） */
const warnedManagerCapability = new Set<string>()

/** dev 告警：manager 配置但能力未注入（页面级仅告警一次） */
function warnManagerNotImported(): void {
  if (warnedManagerCapability.has(TABS_MANAGER_CAPABILITY_HINT)) return
  warnedManagerCapability.add(TABS_MANAGER_CAPABILITY_HINT)
  devWarn(TABS_MANAGER_CAPABILITY_HINT)
}

const STYLE = `
:host {
  display: block;
  width: 100%;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
:host([hidden]) {
  display: none;
}
.tablist {
  display: flex;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  padding: var(--oas-space-2) var(--oas-space-4);
  cursor: pointer;
  border: none;
  background: none;
  font-size: var(--oas-font-size-md);
  color: var(--oas-color-text-secondary);
  font-family: inherit;
  /* 激活下划线走 box-shadow inset（不占位、不被 overflow 裁剪），故不再需要
     border-bottom 占位与 margin-bottom:-1px 溢出重叠（占位会与 box-shadow 叠加变粗） */
  /* 标签不压缩不换行：溢出由滚动/更多下拉处理，而非挤压文字竖排（justified 均分模式以 flex:1 覆盖） */
  flex-shrink: 0;
  white-space: nowrap;
  /* 激活下划线用 ::after 伪元素（独立 2px 盒子，绝对定位，渲染精确无 box-shadow 亚像素伪影）；
     tab 需 relative 作为定位父级 */
  position: relative;
}
/* tab 即链接（panel 设 href 渲染 <a>）：去链接默认下划线/颜色，继承 tab 样式 */
a.tab {
  text-decoration: none;
  color: var(--oas-color-text-secondary);
}
a.tab[aria-selected='true'] {
  color: var(--oas-color-primary);
}
/* 下划线基座：默认透明占位（不占布局），各方向尺寸由位置类覆盖 */
.tab::after {
  content: '';
  position: absolute;
  background: transparent;
}
/* top（默认）/bottom：底部或顶部横线；left/right：侧边竖线 */
:host(:not(.oas-tabs--vertical)) .tab::after {
  left: 0;
  right: 0;
  bottom: 0;
  height: var(--oas-tabs-indicator-size, 2px);
}
:host(.oas-tabs--bottom) .tab::after {
  bottom: auto;
  top: 0;
}
:host(.oas-tabs--left) .tab::after {
  left: auto;
  right: 0;
  top: 0;
  bottom: 0;
  width: var(--oas-tabs-indicator-size, 2px);
  height: auto;
}
:host(.oas-tabs--right) .tab::after {
  left: 0;
  top: 0;
  bottom: 0;
  width: var(--oas-tabs-indicator-size, 2px);
  height: auto;
}
.tab[aria-selected='true'] {
  color: var(--oas-color-primary);
  font-weight: 500;
}
/* line 模式（非 card）激活下划线显主色；card 模式有独立边框连通机制，不叠加 */
:host(:not(.oas-tabs--card)) .tab[aria-selected='true']::after {
  background: var(--oas-tabs-indicator-color, var(--oas-color-primary));
}
/* 非激活项 hover 反馈：文字与背景向激活态靠拢一档（选中项 hover 不变） */
.tab:not([aria-selected='true']):hover {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.panel {
  padding-top: var(--oas-space-4);
}

/* 图标 tab：icon 属性 / slot="icon" 渲染的图标位（装饰性，读屏隐藏） */
.tab-icon {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  font-size: var(--oas-font-size-md);
  color: inherit;
}
.tab-icon svg {
  display: block;
}

/* 新增按钮（addable）：native button，+ 图标，focus 环可见；nav 内固定（滚动区外） */
.tab-add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  margin-inline-start: var(--oas-space-1);
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-sm);
  background: none;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  font-family: inherit;
}
.tab-add[hidden] {
  display: none;
}
.tab-add:hover {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.tab-add:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}

/* actions 操作区插槽：nav 内固定（滚动区外，溢出时不随标签滚动被遮挡，与 + 按钮同惯例）；
   位于 + 按钮之后；slotchange 驱动显隐（无内容不占位） */
.tabs-actions {
  display: inline-flex;
  align-items: center;
  align-self: center;
  flex-shrink: 0;
  margin-inline-start: var(--oas-space-2);
}
.tabs-actions[hidden] {
  display: none;
}
/* 纵向（left/right）：nav 列向，操作区随流排列在标签栏下方 */
:host(.oas-tabs--vertical) .tabs-actions {
  margin-inline-start: 0;
  margin-top: var(--oas-space-1);
}

/* tab 徽标：数字/文本小圆角标签（颜色走 --oas-tabs-badge-bg/-color 开口，默认 danger） */
.tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  box-sizing: border-box;
  padding: 0 var(--oas-space-1);
  border-radius: 8px;
  background: var(--oas-tabs-badge-bg, var(--oas-color-danger));
  color: var(--oas-tabs-badge-color, var(--oas-color-text-on-danger));
  font-size: var(--oas-font-size-xs);
  line-height: 16px;
  white-space: nowrap;
}

/* 关闭按钮：span（非原生 button）——原生 button 会被 axe 视为 tablist 的
   不允许子元素/与 role=tab 构成交互嵌套；tabindex=-1 可脚本聚焦（读屏可激活），
   不进 Tab 顺序（避免嵌套交互违规），Enter/Space 由组件内 keydown 处理 */
.tab-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  cursor: pointer;
  color: var(--oas-color-text-secondary);
}
.tab-close:hover {
  color: var(--oas-color-text-primary);
  background: var(--oas-color-bg-hover);
}
.tab-close:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}

/* 卡片式（type=card）：标签带边框、激活标签与面板连通、四边有线 */
:host(.oas-tabs--card) .nav {
  border-bottom: none;
}
:host(.oas-tabs--card) .tablist {
  gap: var(--oas-space-1);
}
:host(.oas-tabs--card) .tab {
  border: 1px solid var(--oas-color-border);
  border-bottom: none;
  border-radius: var(--oas-radius-md) var(--oas-radius-md) 0 0;
  margin-bottom: -1px;
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
:host(.oas-tabs--card) .tab[aria-selected='true'] {
  position: relative;
  z-index: 1;
  border-bottom: 1px solid var(--oas-color-bg);
  background: var(--oas-color-bg);
}
/* 卡片式非激活项 hover：浮起面向内容底色靠拢（激活是 bg，非激活是 bg-hover） */
:host(.oas-tabs--card) .tab:not([aria-selected='true']):hover {
  background: color-mix(in srgb, var(--oas-color-bg-hover) 50%, var(--oas-color-bg));
}
:host(.oas-tabs--card) .panel {
  margin-top: -1px;
  padding: var(--oas-space-4);
  border: 1px solid var(--oas-color-border);
  border-radius: 0 var(--oas-radius-md) var(--oas-radius-md) var(--oas-radius-md);
  background: var(--oas-color-bg);
}

/* 标签位置：bottom（面板在上、标签在下） */
:host(.oas-tabs--bottom) {
  display: flex;
  flex-direction: column;
}
:host(.oas-tabs--bottom) .nav {
  order: 1;
  border-bottom: none;
  border-top: 1px solid var(--oas-color-border);
}
:host(.oas-tabs--bottom) .tablist {
  border-bottom: none;
}
:host(.oas-tabs--bottom) .panel {
  order: 0;
  padding-top: 0;
  padding-bottom: var(--oas-space-4);
}
:host(.oas-tabs--bottom) .tab {
  border-bottom: none;
  border-top: none;
  margin-bottom: 0;
  margin-top: 0;
}
:host(.oas-tabs--bottom:not(.oas-tabs--card)) .tab[aria-selected='true'] {
  border-bottom-color: transparent;
  border-top-color: transparent;
}

/* 标签位置：left / right（标签纵向排列、面板在旁） */
:host(.oas-tabs--vertical) {
  display: flex;
  align-items: stretch;
}
:host(.oas-tabs--vertical) .nav {
  flex-shrink: 0;
  /* 纵向无「顶底横线」：去掉默认 border-bottom，避免 left/right 叠 border-right/left 时残留底部横线 */
  border-bottom: none;
}
:host(.oas-tabs--vertical) .tablist {
  flex-direction: column;
  border-bottom: none;
}
:host(.oas-tabs--vertical) .tab {
  border-bottom: none;
  margin-bottom: 0;
}
:host(.oas-tabs--vertical) .panel {
  padding-top: 0;
  flex: 1;
  min-width: 0;
}
:host(.oas-tabs--left) .nav {
  border-right: 1px solid var(--oas-color-border);
}
:host(.oas-tabs--left) .tab {
  border-right: none;
  margin-right: 0;
}
:host(.oas-tabs--left) .panel {
  padding-left: var(--oas-space-4);
}
:host(.oas-tabs--right) .nav {
  order: 1;
  border-left: 1px solid var(--oas-color-border);
}
:host(.oas-tabs--right) .tab {
  border-left: none;
  margin-left: 0;
  /* 镜像 left：内容右对齐贴标签栏右边缘 */
  justify-content: flex-end;
}
:host(.oas-tabs--right) .panel {
  order: 0;
  padding-right: var(--oas-space-4);
}

/* card 卡片式 + bottom：镜像顶部连通 */
:host(.oas-tabs--card.oas-tabs--bottom) .nav {
  border-top: none;
}
:host(.oas-tabs--card.oas-tabs--bottom) .tab {
  border-bottom: 1px solid var(--oas-color-border);
  border-top: none;
  border-radius: 0 0 var(--oas-radius-md) var(--oas-radius-md);
  margin-bottom: 0;
  margin-top: -1px;
}
:host(.oas-tabs--card.oas-tabs--bottom) .tab[aria-selected='true'] {
  border-top: 1px solid var(--oas-color-bg);
}
:host(.oas-tabs--card.oas-tabs--bottom) .panel {
  margin-top: 0;
  margin-bottom: -1px;
  border-radius: var(--oas-radius-md) var(--oas-radius-md) 0 0;
}

/* card 卡片式 + 纵向：独立盒式（每标签全边框圆角、面板独立） */
:host(.oas-tabs--card.oas-tabs--vertical) .tablist {
  border: none;
  gap: var(--oas-space-1);
}
:host(.oas-tabs--card.oas-tabs--vertical) .tab {
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  margin: 0;
  background: var(--oas-color-bg-hover);
}
:host(.oas-tabs--card.oas-tabs--vertical) .tab[aria-selected='true'] {
  border: 1px solid var(--oas-color-primary);
  border-bottom: 1px solid var(--oas-color-primary);
  background: var(--oas-color-bg);
}
:host(.oas-tabs--card.oas-tabs--vertical) .panel {
  margin: 0;
  border-radius: var(--oas-radius-md);
}

/* disabled 标签：视觉降饱和 + 禁点光标（ui-spec §2.3） */
.tab[aria-disabled='true'] {
  opacity: 0.6;
  cursor: not-allowed;
}
.tab[aria-disabled='true']:hover {
  color: var(--oas-color-text-secondary);
  background: none;
}

/* size 档位：CSS 变量开口，五档对齐 ui-spec §2.1；字号/内边距随档位 */
:host(.oas-tabs--xs) .tab {
  font-size: var(--oas-font-size-xs);
  padding: var(--oas-space-1) var(--oas-space-2);
}
:host(.oas-tabs--small) .tab {
  font-size: var(--oas-font-size-sm);
  padding: var(--oas-space-1_5) var(--oas-space-3);
}
:host(.oas-tabs--large) .tab {
  font-size: var(--oas-font-size-lg);
  padding: var(--oas-space-2_5) var(--oas-space-5);
}
:host(.oas-tabs--xl) .tab {
  font-size: var(--oas-font-size-xl);
  padding: var(--oas-space-3) var(--oas-space-6);
}

/* centered：标签栏整体居中（横向时） */
:host(.oas-tabs--centered) .tablist {
  justify-content: center;
}

/* justified：标签均分占满宽度 */
:host(.oas-tabs--justified) .tab {
  flex: 1;
  justify-content: center;
}

/* ===== 溢出滚动：nav 容器承载布局（替代原 tablist 容器角色），tablist 可滚动 ===== */
.nav {
  display: flex;
  align-items: stretch;
  position: relative;
  min-width: 0;
  border-bottom: 1px solid var(--oas-color-border);
}
/* 横向（默认）：nav 行向，tablist 横向滚动 */
.tablist {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none; /* 隐藏原生滚动条，由箭头控制 */
  -ms-overflow-style: none;
}
.tablist::-webkit-scrollbar {
  display: none;
}

/* 滚动箭头：flex 项（出现时不占位跳动由 hidden 控制），视觉次要、禁用降饱和 */
.scroll-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  align-self: stretch;
  width: 28px;
  border: none;
  background: var(--oas-color-bg);
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  font-family: inherit;
  padding: 0;
}
.scroll-btn[hidden] {
  display: none;
}
/* RTL：横向滚动箭头图标镜像（prev/next 指向随书写方向反转；纵向箭头不镜像） */
:host([data-rtl]) .scroll-btn svg {
  transform: scaleX(-1);
}
.scroll-btn:hover:not(:disabled) {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.scroll-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.scroll-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* 纵向（left/right）：nav 列向，tablist 纵向滚动，箭头上下排列 */
:host(.oas-tabs--vertical) .nav {
  flex-direction: column;
}
:host(.oas-tabs--vertical) .tablist {
  overflow-x: hidden;
  overflow-y: auto;
  min-width: auto;
  min-height: 0;
}
:host(.oas-tabs--vertical) .scroll-btn {
  width: auto;
  align-self: stretch;
  height: 24px;
}

/* ===== more 溢出：滚动 + 视口外镜像下拉（通用） =====
   tab 全部渲染、tablist 可滚动（沿用默认 overflow-x:auto）；more 下拉列出
   当前滚动视口外的 tab 作快捷跳转，点选平滑滚动到可见区。无 display 收缩。 */
.more-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  align-self: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: var(--oas-radius-sm);
  background: none;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  font-family: inherit;
  padding: 0;
}
.more-btn[hidden] {
  display: none;
}
.more-btn:hover {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.more-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 选中项被收进更多 → 更多按钮主色高亮标识 */
.more-btn.more-btn--active {
  color: var(--oas-color-primary);
  font-weight: 500;
}
.more-dropdown {
  position: absolute;
  top: 100%;
  inset-inline-end: 0;
  z-index: 10;
  min-width: 120px;
  max-height: 280px;
  margin: 0;
  padding: var(--oas-space-1);
  background: var(--oas-color-bg-elevated);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-md);
  display: flex;
  flex-direction: column;
}
.more-dropdown[hidden] {
  display: none;
}
.more-search {
  flex-shrink: 0;
  margin-bottom: var(--oas-space-1);
  padding: var(--oas-space-1) var(--oas-space-2);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-sm);
  font-family: inherit;
  outline: none;
}
.more-search[hidden] {
  display: none;
}
.more-search:focus-visible {
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
}
.more-list {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.more-item {
  display: flex;
  align-items: center;
  width: 100%;
  text-align: start;
  padding: var(--oas-space-1_5) var(--oas-space-3);
  border: none;
  border-radius: var(--oas-radius-sm);
  background: none;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
}
/* 搜索过滤隐藏：.more-item 的 display:flex 会覆盖 [hidden] 的 UA display:none，
   必须显式补 hidden 规则，否则过滤后数据层 hidden 但视觉仍显示（机制对≠感知对） */
.more-item[hidden] {
  display: none;
}
.more-item:hover {
  background: var(--oas-color-bg-hover);
}
.more-item:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.more-item[aria-current='true'] {
  color: var(--oas-color-primary);
  font-weight: 500;
}

/* ===== animated：选中态过渡 + 面板淡入（只动 color/border/opacity，不碰 layout） ===== */:host(.oas-tabs--animated) .tab {
  transition:
    color var(--oas-transition-base) var(--oas-ease-out),
    border-color var(--oas-transition-base) var(--oas-ease-out),
    background-color var(--oas-transition-base) var(--oas-ease-out);
}
:host(.oas-tabs--animated) .panel ::slotted(oas-tab-panel) {
  animation: oas-tabs-fade-in var(--oas-transition-base) var(--oas-ease-out);
}
@keyframes oas-tabs-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* ===== stacked：图标在上、文字在下（纵向堆叠） ===== */
:host(.oas-tabs--stacked) .tab {
  flex-direction: column;
  gap: var(--oas-space-1);
}

/* ===== hide-indicator：隐藏激活指示线（line 模式 ::after） ===== */
:host(.oas-tabs--hide-indicator) .tab::after {
  display: none;
}

/* ===== reserve-selected-space：选中加粗（font-weight 500）防抖 =====
   ::before 用 attr(data-label) 预载选中态文字宽度（不可见、height:0 不占高、参与撑宽），
   选中/未选中 tab 宽度一致，切换不抖动 */
:host(.oas-tabs--reserve-space) .tab-label::before {
  content: attr(data-label);
  display: block;
  height: 0;
  overflow: hidden;
  visibility: hidden;
  font-weight: 500;
}
/* 触摸目标抬升：coarse pointer 下页签最小高度 ≥44px（token 开口可调） */
${TOUCH_TARGET_CSS}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .tab-add:focus-visible,
  .tab-close:focus-visible,
  .scroll-btn:focus-visible,
  .more-btn:focus-visible,
  .more-item:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
  /* 更多面板内搜索框：基规则压掉 UA outline，焦点环走 :focus-visible */
  .more-search:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
/* 降低动态：面板淡入停用（面板默认 opacity:1，静态直接呈现，无隐形态风险） */
@media (prefers-reduced-motion: reduce) {
  :host(.oas-tabs--animated) .panel ::slotted(oas-tab-panel) {
    animation: none;
  }
}
`

/**
 * oas-tab-panel 自身参与标签渲染的属性白名单（observer 回调内收窄用）。observe 层不再设
 * attributeFilter（插槽后代任意属性需可见），panel 自身属性在此收窄——hidden/class/id 等
 * 组件内部写入或宿主无关属性不入：update 每次都写 panel.hidden（非激活面板恒 true，同值
 * setAttribute 同样派发 attributes 记录），全放行会形成 update → record → update 回声循环。
 */
const PANEL_RENDER_ATTRS = [
  'title',
  'label',
  'disabled',
  'badge',
  'icon',
  'icon-only',
  'value',
  'href',
  'target',
  'rel',
  'editable',
]

export class OASTabs extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'active',
      'type',
      'closable',
      'addable',
      'tab-position',
      'size',
      'centered',
      'justified',
      'without-scroll-controls',
      'more',
      'panel-mode',
      'activation',
      'animated',
      'sortable',
      'trigger',
      'allow-deactivation',
      'stacked',
      'hide-indicator',
      'scroll-position',
      'reserve-selected-space',
      'hide-content',
      'items',
      'context-menu',
      // manager 右键菜单浮层挂载开关：缺省 on（打开态菜单搬入 body 级 portal 宿主，规避捕获
      // 祖先的 fixed 包含块改写），off 回退原位；会话同步由 manager 能力 hostUpdated 驱动
      'portal',
      // 宿主 aria-label：命名内部 tablist（内部标签栏无可见名称来源，见 update 的转发注释）
      'aria-label',
      // tabindex 透传（标签钮）：覆盖 roving 缺省，全部标签钮写同值
      'tabindex',
      // 书写方向：dir 变化触发重算 data-rtl 与滚动/方向键镜像
      'dir',
    ]
  }

  private panels: OASTabPanel[] = []
  private observer: MutationObserver | null = null
  /** 面板 → 稳定 id（WeakMap：元素移除即释放，重建不漂移） */
  private panelIds = new WeakMap<Element, string>()
  /** tabpanel 语义容器（shadow 内 .panel）的稳定 id */
  private regionId = ''

  /** title 悬停提示吸收缓存（value → { 文本, 来源面板 }）：panel title 被吸收后由缓存驱动渲染幂等；
   *  owner 记录吸收来源元素——宿主删除旧面板再建同名 value 新面板时（closable 场景），
   *  缓存 owner 与新面板元素不同即判失效（防旧 title 复活） */
  private titleCache = new Map<string, { text: string; owner: Element | null }>()
  /** 新增按钮引用（重建后更新；用于焦点归属捕获与恢复） */
  private addBtn: HTMLButtonElement | null = null
  /** 上次重建时的面板数（判断「点击 + 后宿主是否新增了面板」） */
  private prevPanelCount = -1
  /** 溢出检测（ResizeObserver 监听 tablist 尺寸变化） */
  private resizeObserver: ResizeObserver | null = null
  /** more 下拉展开态 */
  private moreOpen = false
  /** more 下拉 portal 会话（缺省 on：开态搬入 body 级宿主；关闭/切 off/断连拆会话还原原位） */
  private morePortal: OverlayPortalSession | null = null
  /** more 下拉的共享 Esc 层释放句柄（开态压栈、关态/断连幂等释放） */
  private releaseEscapeLayer: (() => void) | null = null
  /** more 开态滚动/缩放跟随监听标记（随会话幂等挂载/摘除） */
  private moreFollowBound = false
  /** more 滚动/缩放重定位 rAF 句柄（0 = 无待执行帧） */
  private moreFollowRaf = 0
  /** 面板子节点暂存（lazy/destroy 模式：未激活面板内容移出 DOM 暂存） */
  private stash = new WeakMap<HTMLElement, DocumentFragment>()
  /** lazy 模式已访问过的面板 value（访问过即常驻，不再暂存） */
  private visited = new Set<string>()
  /** manager 能力 controller（经能力注册表注入；无则 manager 交互静默失效 + dev 告警） */
  private managerCap: TabsManagerCapability | null = null
  /** 已注入能力名（attachCapabilities 幂等去重） */
  private attachedCaps = new Set<string>()
  /** 能力晚加入订阅的退订函数（connected 期订阅、disconnected 退订防泄漏） */
  private unsubCaps: (() => void) | undefined = undefined
  /** 上次渲染的激活值（active 变化时滚动到可见；初始化为 undefined 以跳过首渲染滚动） */
  private prevActiveValue: string | undefined = undefined
  /** items 数据驱动同步中标志（防止生成 panel 触发 MutationObserver 导致 update 无限循环） */
  private itemsSyncing = false
  /** 上次已同步的 items 原文（同一字符串不重建；value 序列相同但文案/徽标/图标变化时也必须重建） */
  private lastItemsRaw: string | null = null
  /** 上次构建 tablist 的结构签名（激活态不参与；null = 尚无缓存，首个 update 必然走重建） */
  private lastStructureSig: string | null = null
  /** 结构签名用元素身份 token 表（WeakMap：元素移除即释放；面板与 slot 子元素共用） */
  private sigTokens = new WeakMap<Element, string>()
  private sigTokenSeq = 0
  /**
   * 插槽脏版本号表（[slot="label"|"icon"|"close-icon"] 元素 → 单调递增整数）：宿主改写插槽
   * 内容（文本节点 characterData 或插槽子节点增删）时 observer 命中即递增并 update()，
   * 结构签名以「元素身份 token + 版本号」承载内容变化（见 slotTokenOf）：
   * 1) 切换激活等高频 update 不再逐次序列化插槽 innerHTML（此前每次 update 读 3×N 次）；
   * 2) 宿主改写插槽内容即时刷新标签（此前 observer 不监听 characterData，要等下次切换
   *    激活才由 innerHTML 懒比对发现）。
   * WeakMap 键随元素移除释放，无需手动清理。
   */
  private slotVersions = new WeakMap<Element, number>()

  /**
   * 能力注入：构造时快照已注册能力 + connected 期订阅晚加入（注册可能晚于元素构造——
   * 入口求值顺序、打包器重排、按需「先组件后能力」、动态 import 等场景）。
   * 未 import 的能力不注入（其渲染挂接点由 managerCap 判空跳过）。
   */
  constructor() {
    super()
    this.attachCapabilities()
  }

  override connectedCallback(): void {
    // 订阅晚加入 + catch-up 置于 super 之前：首渲染前能力就位（宿主未 rendered 时
    // addController 把 hostConnected 延后到基类渲染后的控制器循环，语义不变），
    // 首帧即带能力装饰；断开期间若有注册，重连时经 attachCapabilities 幂等补齐
    this.unsubCaps = onTabsCapabilityRegistered(() => this.attachCapabilities())
    this.attachCapabilities()
    super.connectedCallback()
  }

  override disconnectedCallback(): void {
    // onReconnect 重挂的外点监听无 cleanup 登记位（重连 → 再断连净泄漏）——幂等摘除
    removeOutsideDismiss(this.handleMoreDocClick)
    // 开态断连：先复位展开态并把面板置回隐藏态（还原路径全程隐藏，无可见闪动；重连后
    // render 重建 shadow 前旧节点状态一致），再回收 portal 会话——面板还原 detached shadow、
    // body 级宿主移除，不留孤儿
    if (this.moreOpen) {
      this.moreOpen = false
      const dropdown =
        this.morePortal?.host.shadowRoot?.querySelector<HTMLElement>('.more-dropdown') ??
        this.shadow.querySelector<HTMLElement>('.more-dropdown')
      if (dropdown) dropdown.hidden = true
    }
    this.destroyMorePortal()
    // 共享 Esc 层即时幂等释放（断连后不得留幽灵层吞掉后续 Esc）
    this.releaseEscape()
    this.unsubCaps?.()
    this.unsubCaps = undefined
    super.disconnectedCallback()
  }

  /** 幂等注入：按 name 去重，已注入的能力不重复 addController */
  private attachCapabilities(): void {
    for (const { name, factory } of registeredTabsCapabilities()) {
      if (this.attachedCaps.has(name)) continue
      this.attachedCaps.add(name)
      const controller = factory(this)
      this.addController(controller)
      if (name === 'manager') this.managerCap = controller as unknown as TabsManagerCapability
    }
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(hideContent = false): string {
    return `
      <style>${STYLE}</style>
      <div class="nav" part="nav">
        <button class="scroll-btn scroll-start" part="scroll-start" type="button" hidden aria-hidden="true" tabindex="-1"></button>
        <div class="tablist" part="tablist" role="tablist"></div>
        <button class="more-btn" part="more-button" type="button" hidden></button>
        <button class="tab-add" part="add-button" type="button" role="button" hidden></button>
        <div class="tabs-actions" part="tabs-actions" hidden><slot name="actions"></slot></div>
        <button class="scroll-btn scroll-end" part="scroll-end" type="button" hidden aria-hidden="true" tabindex="-1"></button>
        <div class="more-dropdown" part="more-dropdown" role="menu" hidden>
          <input class="more-search" part="more-search" type="text" hidden />
          <div class="more-list"></div>
        </div>
      </div>
      ${hideContent ? '' : '<div class="panel" part="panel"><slot></slot></div>'}
    `
  }

  /**
   * 面板 MutationObserver 统一挂载（bind 与 onReconnect 共用——回调与监听口径单一来源，
   * 消除两份内联实现漂移）。监听口径（subtree 全开，attributes 无 filter，回调内收窄）：
   * - childList：直接子面板增删（target===this）→ update；插槽子树内容变化（target 为插槽
   *   元素或其后代）与面板直接子级带 slot 标记的元素增删 → 脏版本号递增 / update——面板内容
   *   区深处的流式增删属内容自治，不触发整排标签栏重建；
   * - attributes：oas-tab-panel 自身渲染相关属性（白名单收窄——hidden/class 等属组件内部
   *   写入或宿主无关属性，全放行会因 update 自写自触发形成回声循环）；插槽元素自身或后代的
   *   任意属性变更（name/class/style/…）→ 脏版本号递增 + update；slot 属性新增/移除/改名
   *   （面板直接子级）→ update（重建时重扫面板插槽配置）；
   * - characterData：插槽子树文本变化 → 脏版本号递增 + update（即时刷新，不再等下次切换
   *   激活才由签名懒比对发现）；非插槽区域的文本变化不触发。
   * 批处理：不早退——遍历完整批完成全部脏版本递增后批末统一 update（早退会丢弃同批后续
   * 记录的脏标记，且旧 innerHTML 懒比对兜底已移除，标签将永久陈旧）。
   * update 自身对 light DOM 的合法写入（title 吸收移除、items 生成面板、lazy/destroy 暂存
   * 搬运）会再次触发回调，由结构签名幂等（插槽查找含暂存 Fragment，搬运不改指纹）/
   * lastItemsRaw / 恢复插槽逐等比对（slotCloneEqual，仅实际变化才递增版本）收敛，无循环。
   */
  private mountPanelObserver(): void {
    this.observer = new MutationObserver((mutations) => {
      // 一批记录合并为至多一次 update（批内先完成全部脏版本递增，签名一次算准）
      let structural = false
      for (const m of mutations) {
        if (m.type === 'childList') {
          if (m.target === this) {
            structural = true
            continue
          }
          // 插槽子树内容变化（target 为插槽元素或其后代，localName 不限）→ 脏版本号
          const slotEl = this.slotElOf(m.target)
          if (slotEl) {
            this.markSlotDirty(slotEl)
            structural = true
            continue
          }
          if ((m.target as HTMLElement).localName === 'oas-tab-panel') {
            const nodes = [...m.addedNodes, ...m.removedNodes]
            for (const n of nodes) {
              if (n.nodeType !== 1) continue
              const hit = this.slotElOf(n)
              // 恢复自暂存的插槽元素与标签钮现有克隆逐等比对（slotCloneEqual），仅实际变化才
              // 递增脏版本：destroy/lazy 纯切换的恢复搬运保持签名一致走复用（标签钮节点引用
              // 稳定，不整排重建）；暂存期间宿主改写的内容在此被判变化 → 递增 → 重建刷新克隆；
              // 宿主新增插槽元素无对应克隆 → 视为变化照常递增（新元素本就换身份 token，
              // 版本号此处冗余但无害）
              if (hit && !this.slotCloneEqual(hit)) this.markSlotDirty(hit)
            }
            if (nodes.some((n) => n.nodeType === 1 && (n as HTMLElement).hasAttribute('slot'))) structural = true
          }
          continue
        }
        if (m.type === 'characterData') {
          const slotEl = this.slotElOf(m.target)
          if (slotEl) {
            this.markSlotDirty(slotEl)
            structural = true
          }
          continue
        }
        if (m.type === 'attributes') {
          const target = m.target as HTMLElement
          if (target.localName === 'oas-tab-panel' && target.parentElement === this) {
            // 本实例直接子面板自身：渲染相关属性白名单收窄（hidden 等内部写入不入——update
            // 每次都写 panel.hidden，同值 setAttribute 同样派发记录，全放行即回声死循环）；
            // parentElement 收窄防嵌套内层 tabs 的面板属性变更误触本实例 update
            if (m.attributeName !== null && PANEL_RENDER_ATTRS.includes(m.attributeName)) structural = true
            continue
          }
          // 插槽元素自身/后代的任意属性变更 → 脏版本号（name/class/style/… 全覆盖）
          const slotEl = this.slotElOf(target)
          if (slotEl) {
            this.markSlotDirty(slotEl)
            structural = true
            continue
          }
          // slot 属性新增/移除/改名（面板直接子级）：重建重扫插槽配置（元素此刻可能已
          // 不带 label/icon/close-icon 标记，上面的 slotElOf 不命中，需单独判定）
          if (
            m.attributeName === 'slot' &&
            target.parentElement?.localName === 'oas-tab-panel' &&
            target.parentElement.parentElement === this
          ) {
            structural = true
          }
        }
      }
      if (structural) this.update()
    })
    this.observer.observe(this, {
      childList: true,
      attributes: true,
      characterData: true,
      subtree: true,
    })
    this.onCleanup(() => {
      this.observer?.disconnect()
      this.observer = null
    })
  }

  /** 插槽脏标记：版本号递增（签名含版本号 → 下次 update 判定签名失效 → 重建刷新克隆） */
  private markSlotDirty(slotEl: Element): void {
    this.slotVersions.set(slotEl, (this.slotVersions.get(slotEl) ?? 0) + 1)
  }

  /**
   * 沿最近元素祖先向上查 [slot="label"|"icon"|"close-icon"] 标记元素；命中口径与
   * slotTokenOf 的扫描面一致——必须为本实例直接子面板（:scope > oas-tab-panel）的直接子级。
   * 祖先链上遇到不属本实例扫描面的插槽标记（嵌套 [slot] 标记、内层 tabs 领地）时继续向上
   * 走而非放弃——外层插槽可能仍在更上层（其内容含内层子树，同样需要刷新）；宿主级插槽
   * （add-icon/actions）不在面板内，walk 至 this 即止。移除场景父链已断（parentElement 为
   * null）时返回 null——元素已不在面板内，无需脏标记（增删本身已由结构签名承载）。
   */
  private slotElOf(node: Node): Element | null {
    let el: Element | null = node.nodeType === 1 ? (node as Element) : node.parentElement
    while (el) {
      if (el === this) return null
      // 暂存 Fragment 场景自然终止：span 挂在 DocumentFragment 下时 parentElement 返回
      // null（Fragment 非 Element），el 不会走到 Fragment 自身；暂存期间的内容变化不在此
      // 判脏，由恢复搬运时的逐等比对承载（见 slotCloneEqual）
      const slot = el.getAttribute('slot')
      if (slot === 'label' || slot === 'icon' || slot === 'close-icon') {
        const panel = el.parentElement
        if (panel && panel.localName === 'oas-tab-panel' && panel.parentElement === this) return el
        // 不属本实例扫描面：继续上溯（嵌套标记的内层不命中，外层插槽仍可能命中）
      }
      el = el.parentElement
    }
    return null
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    const tablist = this.shadow.querySelector('.tablist')
    tablist?.addEventListener('keydown', (e) => this.handleKey(e as KeyboardEvent))
    // 标签级右键原生事件通道：宿主自建菜单拿 value/index/坐标（下游 oas-md-ka 需求，
    // 免去对 shadow 内部结构的几何猜测）；capture 阶段挂载，先于 manager 的 bubble 委托
    // 触发——preventDefault 时 stopPropagation 能真正阻断内建菜单
    tablist?.addEventListener('contextmenu', (e) => this.handleTabContextMenu(e as MouseEvent), { capture: true })
    // 宿主增删 oas-tab-panel（如 closable 场景外部移除面板）时增量刷新标签栏；宿主改写
    // panel 渲染相关属性或插槽内容时即时刷新标签栏，无需等无关 update。
    // observer 创建/回调/监听口径单一来源见 mountPanelObserver（与 onReconnect 共用）。
    this.mountPanelObserver()
    // + 按钮（template 占位，update 按需显隐）：click → oas-add
    this.shadow.querySelector('.tab-add')?.addEventListener('click', () => {
      this.emit('add', { label: this.t('tabs.newTab') })
    })
    // actions 操作区：slot 内容变化驱动显隐（无内容不占位）；初始同步覆盖水合路径
    const actionsSlot = this.shadow.querySelector('.tabs-actions slot')
    actionsSlot?.addEventListener('slotchange', () => this.syncActionsVisibility())
    this.syncActionsVisibility()
    this.bindScroll()
    this.bindMore()
  }

  /** actions 操作区显隐：slot 有分配元素即显示，无内容隐藏（不占位） */
  private syncActionsVisibility(): void {
    const box = this.shadow.querySelector<HTMLElement>('.tabs-actions')
    const slot = box?.querySelector('slot')
    if (!box || !slot) return
    box.hidden = slot.assignedElements().length === 0
  }

  /**
   * 标签级右键原生事件通道（2026-09-26 下游需求）：
   * 右键某个标签 → 派发可取消的 `oas-tab-contextmenu`，detail = { value, index, clientX, clientY, originalEvent }。
   * 宿主 preventDefault 时：内建菜单（context-menu 属性）与浏览器默认菜单全抑止（stopPropagation 阻断 manager 委托）；
   * 不拦截时内建菜单照常（manager 委托走原有路径）。空白处（nav 背景）右键不派发。
   */
  private handleTabContextMenu(e: MouseEvent): void {
    const btn = (e.target as HTMLElement).closest?.('[role="tab"][data-value]') as HTMLElement | null
    if (!btn) return
    const value = btn.getAttribute('data-value')
    if (!value) return
    const tablist = this.shadow.querySelector('.tablist')
    const tabs = tablist ? [...tablist.querySelectorAll<HTMLElement>('[role="tab"][data-value]')] : []
    const index = tabs.indexOf(btn)
    const notCanceled = this.emit(
      'tab-contextmenu',
      { value, index, clientX: e.clientX, clientY: e.clientY, originalEvent: e },
      { cancelable: true },
    )
    if (!notCanceled) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  /** 键盘触发路径（ContextMenu 键 / Shift+F10）：聚焦标签按按钮中心坐标派发同一事件 */
  private handleTabContextKey(e: KeyboardEvent): void {
    if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return
    const btn = (e.target as HTMLElement).closest?.('[role="tab"][data-value]') as HTMLElement | null
    if (!btn) return
    e.preventDefault()
    const value = btn.getAttribute('data-value')
    if (!value) return
    const tablist = this.shadow.querySelector('.tablist')
    const tabs = tablist ? [...tablist.querySelectorAll<HTMLElement>('[role="tab"][data-value]')] : []
    const index = tabs.indexOf(btn)
    const r = btn.getBoundingClientRect()
    const notCanceled = this.emit(
      'tab-contextmenu',
      { value, index, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, originalEvent: e },
      { cancelable: true },
    )
    if (!notCanceled) e.stopPropagation()
  }

  protected override render(): void {
    // hide-content：纯导航模式（tabs 当导航条，不渲染面板区），宿主接管内容/路由
    this.shadow.innerHTML = this.template(this.hasAttr('hide-content'))
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（tablist 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.tablist')) return false
    // title 吸收缓存从快照按钮恢复（SSR 侧已吸收 panel title 进按钮；客户端 titleCache 是空实例，
    // 后续 update() 会按缓存重渲染——不恢复会把快照里的按钮 title 擦掉）
    for (const btn of this.shadow.querySelectorAll<HTMLElement>('[role="tab"][data-value][title]')) {
      const value = btn.getAttribute('data-value')
      if (!value) continue
      const owner = [...this.children].find((c) => c.localName === 'oas-tab-panel' && c.getAttribute('value') === value)
      this.titleCache.set(value, { text: btn.getAttribute('title') ?? '', owner: owner ?? null })
    }
    this.bind()
    return true
  }

  /**
   * items 数据驱动：items 属性（JSON 数组 [{label, value, title?, icon?, badge?, disabled?, href?,
   * target?, rel?, closable?, editable?, iconOnly?}]）存在时生成对应 oas-tab-panel 子元素。
   * 与子元素并存时 items 优先（清掉非 items 生成的面板）。itemsSyncing 守卫防止
   * MutationObserver 触发的 update 无限循环。
   */
  private syncItemsToPanels(): void {
    const raw = this.getAttr('items', '')
    if (!raw) return
    if (this.itemsSyncing) return
    if (raw === this.lastItemsRaw) return
    let items: Array<Record<string, unknown>> = []
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) items = parsed
    } catch {
      return
    }
    this.itemsSyncing = true
    this.lastItemsRaw = raw
    try {
      // 清掉现有直接子面板（items 优先，子元素忽略）
      for (const p of [...this.querySelectorAll(':scope > oas-tab-panel')]) p.remove()
      for (const item of items) {
        const panel = document.createElement('oas-tab-panel')
        if (typeof item.label === 'string') panel.setAttribute('label', item.label)
        if (typeof item.value === 'string') panel.setAttribute('value', item.value)
        if (typeof item.title === 'string') panel.setAttribute('title', item.title)
        if (typeof item.icon === 'string') panel.setAttribute('icon', item.icon)
        if (item.badge != null) panel.setAttribute('badge', String(item.badge))
        if (item.disabled) panel.setAttribute('disabled', '')
        if (typeof item.href === 'string') {
          const href = safeUrl(item.href)
          if (href) panel.setAttribute('href', href)
          else panel.removeAttribute('href')
        }
        if (typeof item.target === 'string') panel.setAttribute('target', item.target)
        if (typeof item.rel === 'string') panel.setAttribute('rel', item.rel)
        if (item.closable) panel.setAttribute('closable', '')
        if (item.editable) panel.setAttribute('editable', '')
        if (item.iconOnly) panel.setAttribute('icon-only', '')
        this.appendChild(panel)
      }
    } finally {
      this.itemsSyncing = false
    }
  }

  /**
   * 属性变更入口：aria-label 只命名内部 tablist（不改变任何渲染输入），走轻量直写——
   * 避免整栏重建导致焦点/滚动位置抖动；其余属性照常走 update。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'aria-label' && this.hasRendered) {
      this.syncTablistAriaLabel()
      return
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 宿主 aria-label → 内部 tablist（见 update 内注释）；缺省不写 */
  private syncTablistAriaLabel(): void {
    const tablist = this.shadow.querySelector<HTMLElement>('.tablist')
    if (!tablist) return
    const label = this.getAttribute('aria-label')?.trim()
    if (label) tablist.setAttribute('aria-label', label)
    else tablist.removeAttribute('aria-label')
  }

  /** 结构签名用元素身份 token：同一元素恒同 token（WeakMap，元素移除即释放） */
  private sigTokenOf(el: Element): string {
    let token = this.sigTokens.get(el)
    if (!token) {
      token = `#${++this.sigTokenSeq}`
      this.sigTokens.set(el, token)
    }
    return token
  }

  /**
   * 面板插槽子元素查找（label / icon / close-icon 通用）：先查面板现存子节点，未命中再查
   * destroy/lazy 暂存 Fragment（syncPanelContent 会把非激活面板子节点移入暂存——暂存中的
   * 插槽仍是该面板标签位的唯一来源，签名与标签重建都必须能读到，否则插槽标签回落为
   * label 属性文本，且切换激活时签名失配误判结构变化、每次切换整排重建）。
   */
  private panelSlotChild(panel: Element, slot: string): Element | null {
    for (const child of panel.children) {
      if (child.getAttribute('slot') === slot) return child
    }
    const frag = this.stash.get(panel as HTMLElement)
    if (frag) {
      for (const child of frag.children) {
        if (child.getAttribute('slot') === slot) return child
      }
    }
    return null
  }

  /**
   * 面板直接子元素中指定 slot 的身份 + 脏版本号指纹（无则空串）——label/icon/close-icon 克隆
   * 进标签位。身份（元素替换）与内容变化一并入签名：元素替换走身份 token；内容变化由
   * MutationObserver 递增的脏版本号承载（见 slotVersions）——切换激活等高频 update 不再逐次
   * 序列化 innerHTML，宿主改写插槽内容后 observer 命中即递增版本并 update，标签即时刷新。
   * 查找经 panelSlotChild 覆盖 destroy/lazy 暂存 Fragment：暂存/恢复搬运不改变指纹（token 与
   * 版本都挂在元素上），切换激活的签名保持一致，走原位复用而非整排重建。
   */
  private slotTokenOf(panel: Element, slot: string): string {
    const child = this.panelSlotChild(panel, slot)
    return child ? `${this.sigTokenOf(child)}:${this.slotVersions.get(child) ?? 0}` : ''
  }

  /**
   * 插槽元素与标签钮内现有克隆是否逐等一致（destroy/lazy 恢复搬运的新鲜度判定）：
   * 克隆经 cloneNode 保留 slot 属性，按钮内按 [slot=…] 即可取回；isEqualNode 深比较属性与
   * 子树（暂存期间宿主改写的内容在此暴露为不一致）。无对应标签钮/克隆（宿主新增插槽元素等）
   * 返回 false → 调用方按变化处理（递增版本 → 重建刷新），宁多建不冒陈旧克隆风险。
   * 渲染变体本就不消费该插槽的形态直接返回 true（无需判脏，避免每次切换误判变化引发
   * 多余重建；这些配置属性本身在结构签名中，宿主改动即走重建）：
   * - slot="icon" 且 icon 属性命中图标表（rebuildTabs 同口径：属性命中时不克隆插槽，属性
   *   未命中表仍回落插槽克隆，故此处用 lookupIcon 判定而非仅 hasAttribute）；
   * - slot="label" 且 icon-only（纯图标标签以 aria-label 兜底，不渲染 label 位）；
   * - slot="close-icon" 且未开启 closable（无关闭钮）。
   */
  private slotCloneEqual(slotEl: Element): boolean {
    const panel = slotEl.parentElement
    const slot = slotEl.getAttribute('slot')
    if (!panel || !slot) return false
    if (slot === 'icon' && lookupIcon(panel.getAttribute('icon') ?? '') !== undefined) return true
    if (slot === 'label' && panel.hasAttribute('icon-only')) return true
    if (slot === 'close-icon' && !this.hasAttr('closable')) return true
    const btn = this.findTabByValue(panel.getAttribute('value') ?? '')
    const clone = btn?.querySelector(`[slot="${slot}"]`) ?? null
    return clone ? clone.isEqualNode(slotEl) : false
  }

  /**
   * 面板生效 title 文本（与按钮最终呈现一致）：未吸收的 title 属性优先（重建路径会把
   * 新属性覆写进缓存并吸收移除，见 rebuildTabs）；无属性时取有效缓存（owner 与面板相同，
   * 缓存属旧面板判废返回空）。
   */
  private effectiveTitleOf(panel: Element, value: string): string {
    const attr = panel.getAttribute('title')
    if (attr !== null) return attr
    const cached = this.titleCache.get(value)
    return cached && cached.owner === panel ? cached.text : ''
  }

  /**
   * 结构签名：覆盖所有影响标签钮结构与内容的输入。激活态（active）不参与——切换激活属
   * 状态变化，走原位增量同步（见 update）。签名一致即「结构未变」，可安全复用现有按钮节点。
   * 覆盖面：
   * - 面板元素序列（元素身份 + 顺序 + value）；
   * - 每个面板参与渲染的属性：label / disabled / href（safeUrl 归一后）/ target / rel /
   *   icon / icon-only / badge / editable / 生效 title 文本（含已吸收进缓存的）；
   * - [slot="label"] / [slot="icon"] / [slot="close-icon"] 子元素存在性、身份与脏版本号
   *   指纹（内容变化经 observer 递增版本号——身份不变仅内容变化时同样触发重建刷新克隆，
   *   且切换激活不再逐次序列化 innerHTML；查找覆盖 destroy/lazy 暂存 Fragment，搬运不改
   *   指纹，切换激活的签名保持一致走复用）；
   * - 宿主级结构/文案配置：type / tab-position / size / centered / justified / closable /
   *   addable / sortable / trigger / reserve-selected-space / hide-content / tabindex 透传值 /
   *   items 原文 / 当前内置文案（语言包切换后 tabs.close 文本变化 → 签名失效 →
   *   重建刷新关闭钮 aria-label）。
   *   其中 size / centered / justified / tab-position 等仅影响宿主 class 的项属**保守口径**：
   *   入签名宁可多重建、不冒陈旧 DOM 风险，并非键序契约强制（收窄属可选优化）。
   */
  private buildStructureSignature(reserveSpace: boolean): string {
    const sig: unknown[] = [
      this.getAttr('type', 'line'),
      this.getAttr('tab-position', 'top'),
      this.getAttr('size', 'medium'),
      this.hasAttr('centered'),
      this.hasAttr('justified'),
      this.hasAttr('closable'),
      this.hasAttr('addable'),
      this.hasAttr('sortable'),
      this.getAttr('trigger', 'click'),
      reserveSpace,
      this.hasAttr('hide-content'),
      this.getAttribute('tabindex'),
      this.lastItemsRaw,
      this.t('tabs.close'),
    ]
    for (const panel of this.panels) {
      const value = panel.getAttribute('value') ?? ''
      sig.push([
        this.sigTokenOf(panel),
        value,
        panel.getAttribute('label'),
        panel.hasAttribute('disabled'),
        safeUrl(panel.getAttribute('href')),
        panel.getAttribute('target'),
        panel.getAttribute('rel'),
        panel.getAttribute('icon'),
        panel.hasAttribute('icon-only'),
        panel.getAttribute('badge'),
        panel.hasAttribute('editable'),
        this.effectiveTitleOf(panel, value),
        this.slotTokenOf(panel, 'label'),
        this.slotTokenOf(panel, 'icon'),
        this.slotTokenOf(panel, 'close-icon'),
      ])
    }
    return JSON.stringify(sig)
  }

  protected override update(): void {
    // RTL 逻辑方向化钩子：CSS :host([data-rtl]) 写镜像规则（滚动箭头图标翻转等）
    this.toggleAttribute('data-rtl', isRtl(this))
    // tabindex 透传（标签钮）：属性在场即覆盖 roving 缺省（全部标签钮写同值），
    // 移除即恢复 roving；属性保留在宿主不吸收（-1 场景宿主自身不进 Tab 序，无副作用）
    const tabindexPassthrough = this.getAttribute('tabindex')
    // items 数据驱动：items 属性存在时按其生成 oas-tab-panel（与子元素并存时 items 优先）
    this.syncItemsToPanels()
    // 只取直接子面板：嵌套 tabs（panel 内再放 oas-tabs）的面板归内层管理，不误抓
    this.panels = [...this.querySelectorAll(':scope > oas-tab-panel')] as OASTabPanel[]
    // manager 能力未 import 但检测到 context-menu / sortable / editable 配置 → dev 告警（同值去重）
    this.warnManagerCapability()
    const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
    if (!tablist) return
    // 样式变体：line（下划线，默认）/ card（卡片式）
    const type = this.getAttr('type', 'line')
    // 标签栏位置：top（默认）/ left / right / bottom
    const position = this.getAttr('tab-position', 'top')
    const vertical = position === 'left' || position === 'right'
    this.classList.toggle('oas-tabs--card', type === 'card')
    this.classList.toggle('oas-tabs--vertical', vertical)
    this.classList.toggle('oas-tabs--left', position === 'left')
    this.classList.toggle('oas-tabs--right', position === 'right')
    this.classList.toggle('oas-tabs--bottom', position === 'bottom')
    // size 五档（非法值归一化回落一次 medium）；centered/justified 布局
    const sizeRaw = this.getAttr('size', 'medium')
    const { value: size, isValid: sizeValid } = normalizeSizeStrict(sizeRaw, ALL_SIZES, 'medium')
    if (!sizeValid) warnInvalidSize(sizeRaw)
    for (const s of ALL_SIZES) this.classList.toggle(`oas-tabs--${s}`, s === size)
    this.classList.toggle('oas-tabs--centered', this.hasAttr('centered'))
    this.classList.toggle('oas-tabs--justified', this.hasAttr('justified'))
    this.classList.toggle('oas-tabs--animated', this.hasAttr('animated'))
    this.classList.toggle('oas-tabs--stacked', this.hasAttr('stacked'))
    this.classList.toggle('oas-tabs--hide-indicator', this.hasAttr('hide-indicator'))
    this.classList.toggle('oas-tabs--reserve-space', this.hasAttr('reserve-selected-space'))
    const closable = this.hasAttr('closable')
    const addable = this.hasAttr('addable')
    const triggerHover = this.getAttr('trigger', 'click') === 'hover'
    const reserveSpace = this.hasAttr('reserve-selected-space')
    // tabpanel 语义容器（hide-content 纯导航模式不渲染面板区，此时不写 aria-controls）
    const regionEl = this.shadow.querySelector<HTMLElement>('.panel')

    // 重建前捕获 tablist 内焦点归属（动态增删后焦点恢复的依据）
    const focused = this.captureFocused()
    const added = focused?.type === 'add' && this.panels.length > this.prevPanelCount
    this.prevPanelCount = this.panels.length

    tablist.className = `tablist${vertical ? ' tablist--vertical' : ''}`
    // 宿主 aria-label → 内部 tablist 可访问名：tablist 自身没有可见标签（role=tablist 不接受
    // caption/legend 关联），宿主命名是唯一通道——同页多组 tabs 靠它区分，读屏不再只播报
    // 「标签栏」。缺省不写（无内置文案可回落，避免伪造无意义名称）；只写 tablist，
    // tabpanel 的 aria-labelledby 链保持不变。
    this.syncTablistAriaLabel()
    // 激活值解析：宿主设了 active 属性就用其值（含 allow-deactivation 取消后的 ''=无选中态）；
    // 未设 active 属性才回退第一项
    const active = this.hasAttr('active') ? this.getAttr('active', '') : ''
    const hasActiveAttr = this.hasAttr('active')
    const firstValue = this.panels[0]?.getAttribute('value') ?? ''
    const resolvedActive = hasActiveAttr ? active : firstValue

    // ===== 结构签名 + 原位复用判定（WAI-ARIA APG Tabs：切换激活不销毁重建标签钮） =====
    // 签名覆盖所有影响按钮结构与内容的输入（见 buildStructureSignature），激活态（active）
    // 不参与——切换激活属状态变化，应原位增量同步而非整排重建。签名一致且现有按钮数与
    // 面板数一致、逐位置 data-value 吻合时复用节点。
    const sig = this.buildStructureSignature(reserveSpace)
    const existingTabs = [...tablist.querySelectorAll<HTMLElement>('[role="tab"][data-value]')]
    const reused =
      this.lastStructureSig === sig &&
      existingTabs.length === this.panels.length &&
      this.panels.every(
        (panel, idx) => existingTabs[idx]?.getAttribute('data-value') === (panel.getAttribute('value') ?? ''),
      )

    if (reused) {
      // ===== 原位增量同步：复用现有按钮节点，仅写激活相关状态 =====
      // 不清空 tablist、不重建按钮：焦点天然保留在原节点（下方 restoreFocus 跳过）、读屏不再
      // 重复播报整个 tablist、CSS 过渡不被重置、无布局/GC 开销。其余共享尾部（+ 按钮、面板
      // 显隐、aria-labelledby、滚动箭头、more、激活滚动定位）照常执行。
      this.panels.forEach((panel, idx) => {
        const btn = existingTabs[idx]
        if (!btn) return
        const value = panel.getAttribute('value') ?? ''
        const isSelected = resolvedActive !== '' && value === resolvedActive
        const disabled = panel.hasAttribute('disabled')
        btn.setAttribute('aria-selected', String(isSelected))
        // tabindex 口径与重建路径一致：宿主透传覆盖 roving（disabled 恒 -1 不可聚焦）
        if (tabindexPassthrough !== null && !disabled) btn.setAttribute('tabindex', tabindexPassthrough)
        else btn.setAttribute('tabindex', isSelected && !disabled ? '0' : '-1')
        // manager 能力装饰照常施加（与重建路径同钩子）：能力晚加入（sortable 一直在场、
        // 签名不变）时装饰从未执行过，复用路径必须补齐；decorateTab 自带幂等守卫
        //（draggable 已置即跳过），重复调用安全
        this.managerCap?.decorateTab(btn, tablist, value, disabled)
      })
    } else {
      // ===== 结构变化：完整重建 + 更新签名缓存 =====
      this.rebuildTabs({
        tablist,
        closable,
        type,
        tabindexPassthrough,
        regionEl,
        reserveSpace,
        triggerHover,
        resolvedActive,
      })
      this.lastStructureSig = sig
    }

    // 新增按钮（addable）：nav 内固定（滚动区外），溢出时不随标签滚动被遮挡，始终可见。
    // role=button（不再是 tablist 占位 tab——tablist 只含真 tab，更符合 axe aria-required-children）；
    // Enter/Space 原生触发 click → oas-add；tabindex=0 进 Tab 顺序。
    const add = this.shadow.querySelector<HTMLButtonElement>('.tab-add')
    this.addBtn = null
    if (add) {
      if (addable) {
        add.hidden = false
        add.removeAttribute('aria-hidden')
        add.setAttribute('tabindex', '0')
        add.setAttribute('aria-label', this.t('tabs.add'))
        // slot="add-icon" 自定义新增图标（克隆 host 直接子元素），fallback 默认 +
        let slotAdd: HTMLElement | null = null
        for (const child of this.children) {
          if (child.getAttribute('slot') === 'add-icon') {
            slotAdd = child as HTMLElement
            break
          }
        }
        if (slotAdd) {
          add.innerHTML = ''
          add.appendChild(slotAdd.cloneNode(true))
        } else {
          add.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">${plusPath}</svg>`
        }
        this.addBtn = add
      } else {
        add.hidden = true
        add.setAttribute('aria-hidden', 'true')
        add.setAttribute('tabindex', '-1')
      }
    }

    // 面板显隐：与上方选中解析一致——宿主设了 active（含 '' 无选中态）就用其值，未设才回退第一项
    const selected = hasActiveAttr ? active : firstValue
    const panelMode = normalizePanelMode(this.getAttr('panel-mode', 'keep'))
    for (const panel of this.panels) {
      const value = panel.getAttribute('value') ?? ''
      const isActive = selected !== '' && value === selected
      panel.hidden = !isActive
      this.syncPanelContent(panel, value, isActive, panelMode)
    }

    // tabpanel 语义容器（tabs shadow 内的 .panel）：role/可访问名称/可聚焦入口。
    // tab 与 panel 同根 → aria-controls / aria-labelledby 均为有效 IDREF（跨 shadow 引用会被
    // axe 判 aria-valid-attr-value，浏览器无障碍树也不建立关联）。
    const region = regionEl
    if (region) {
      region.id = this.panelRegionId()
      region.setAttribute('role', 'tabpanel')
      region.setAttribute('tabindex', '0')
      const activeTab = selected !== '' ? this.findTabByValue(selected) : null
      if (activeTab) region.setAttribute('aria-labelledby', activeTab.id)
      else region.removeAttribute('aria-labelledby')
    }

    // 重建后恢复焦点（点击 + / 关闭 / 方向键切换后焦点不丢）；原位更新路径节点未销毁、
    // 焦点天然保留在原节点上，不执行恢复（避免把焦点强拉回标签栏，如 hover 触发场景）
    if (!reused) this.restoreFocus(focused, added)
    // 重建后重新检测溢出（标签增删/尺寸变化后箭头显隐同步）
    this.syncScrollControls()
    this.syncMore()
    // active 变化（含宿主 setAttribute 驱动，如新增面板后激活）→ 新激活标签滚到可见区域；
    // 溢出时新增/激活的标签可能在最右/最左被遮挡。首渲染不滚（prevActiveValue 初始化占位）。
    const activeNow = this.getAttr('active', '') || firstValue
    if (this.prevActiveValue === undefined) {
      this.prevActiveValue = activeNow
    } else if (activeNow !== this.prevActiveValue) {
      this.prevActiveValue = activeNow
      // scroll-position：激活滚动定位策略（auto/nearest 默认、start/center/end）；横向管 inline、纵向管 block
      const pos = this.getAttr('scroll-position', 'auto')
      const align = pos === 'auto' ? 'nearest' : (pos as ScrollLogicalPosition)
      const vertical = this.isVertical()
      this.findTabByValue(activeNow)?.scrollIntoView({
        block: vertical ? align : 'nearest',
        inline: vertical ? 'nearest' : align,
        behavior: 'smooth',
      })
    }
  }

  /**
   * 完整重建路径（结构签名变化时）：清空 tablist 后逐面板重建标签钮。
   * 输入均为「影响按钮结构与内容」的渲染因素；激活态仅经 resolvedActive 参与
   * aria-selected / tabindex 初值——切换激活不再走本路径（见 update 的原位分支）。
   */
  private rebuildTabs(ctx: {
    tablist: HTMLElement
    closable: boolean
    type: string
    tabindexPassthrough: string | null
    regionEl: HTMLElement | null
    reserveSpace: boolean
    triggerHover: boolean
    resolvedActive: string
  }): void {
    const { tablist, closable, type, tabindexPassthrough, regionEl, reserveSpace, triggerHover, resolvedActive } = ctx
    // 滚动位置保留：清空子节点会把 tablist 滚动归零（浏览器按新 scrollWidth/scrollHeight
    // 钳制）——重建前后保存恢复，重连/增删面板/插槽刷新不再把溢出滚动位置打回起点
    //（首渲 prev=0 恢复零值属零操作）
    const prevScrollLeft = tablist.scrollLeft
    const prevScrollTop = tablist.scrollTop
    tablist.innerHTML = ''
    // 存活面板 value 集合：循环后清理 titleCache 中已删除面板的缓存
    // （防 closable 删面板后再加同名无 title 新面板时旧 title 复活）
    const liveValues = new Set<string>()
    this.panels.forEach((panel, idx) => {
      const value = panel.getAttribute('value') ?? ''
      // tab ↔ tabpanel 语义链：tab 与 panel 区域的 id 对都在 tabs shadow 内（跨 shadow IDREF
      // 在 axe/规范中无效），面板数据载体不写 ARIA，由 shadow 内的 .panel 区域承载 tabpanel 语义
      const panelId = this.panelIdOf(panel)
      liveValues.add(value)
      const isSelected = resolvedActive !== '' && value === resolvedActive
      const disabled = panel.hasAttribute('disabled')
      // tab 即链接：panel 设 href 时渲染 <a>（锚点语义：右键新窗口/中键打开/SEO 可爬）；
      // 否则 button。role=tab 保持不变
      const href = safeUrl(panel.getAttribute('href'))
      const btn = document.createElement(href ? 'a' : 'button') as HTMLElement
      btn.className = 'tab'
      btn.classList.toggle('tab--card', type === 'card')
      btn.setAttribute('part', 'tab')
      btn.setAttribute('role', 'tab')
      btn.setAttribute('aria-selected', String(isSelected))
      btn.id = `${panelId}-tab`
      if (regionEl) btn.setAttribute('aria-controls', this.panelRegionId())
      if (href) {
        btn.setAttribute('href', href)
        const target = panel.getAttribute('target')
        const rel = panel.getAttribute('rel')
        if (target) btn.setAttribute('target', target)
        if (rel) btn.setAttribute('rel', rel)
        else if (target === '_blank') btn.setAttribute('rel', 'noopener noreferrer')
      }
      // tabindex：缺省 roving（仅选中标签进 Tab 顺序，其余 -1；disabled 恒 -1 不可聚焦）；
      // 宿主 tabindex 透传时覆盖 roving——全部标签钮写同值（disabled 恒 -1）
      if (tabindexPassthrough !== null && !disabled) btn.setAttribute('tabindex', tabindexPassthrough)
      else btn.setAttribute('tabindex', isSelected && !disabled ? '0' : '-1')
      if (disabled) {
        btn.setAttribute('aria-disabled', 'true')
        if (!href) (btn as HTMLButtonElement).disabled = true
      }
      btn.setAttribute('data-value', value)

      // 图标：icon 属性（lookupIcon 查表内联 SVG）优先；否则取面板直接子元素
      // [slot="icon"] 克隆进图标位（装饰性，读屏隐藏）；destroy/lazy 暂存中的插槽同样命中
      //（panelSlotChild 兜底查暂存 Fragment）
      const iconName = panel.getAttribute('icon')
      const iconContent = iconName ? lookupIcon(iconName) : undefined
      const slotIcon = iconContent ? null : (this.panelSlotChild(panel, 'icon') as HTMLElement | null)
      if (iconContent || slotIcon) {
        const iconEl = document.createElement('span')
        iconEl.className = 'tab-icon'
        iconEl.setAttribute('aria-hidden', 'true')
        if (iconContent) {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
          svg.setAttribute('viewBox', '0 0 16 16')
          svg.setAttribute('width', '1em')
          svg.setAttribute('height', '1em')
          svg.setAttribute('aria-hidden', 'true')
          svg.setAttribute('focusable', 'false')
          svg.innerHTML = iconContent
          iconEl.appendChild(svg)
        } else if (slotIcon) {
          iconEl.appendChild(slotIcon.cloneNode(true))
        }
        btn.appendChild(iconEl)
      }

      const label = document.createElement('span')
      label.className = 'tab-label'
      // slot="label" 自定义标签内容（通用的 slot 定制，fallback 到 label 属性纯文本）；
      // 克隆面板直接子元素 [slot="label"]（该元素不被面板默认 slot 投影，专供标签位使用）；
      // destroy/lazy 暂存中的插槽同样命中（panelSlotChild 兜底查暂存 Fragment）
      const slotLabel = this.panelSlotChild(panel, 'label') as HTMLElement | null
      // icon-only：纯图标标签（无文字），aria-label 兜底可访问名称
      const iconOnly = panel.hasAttribute('icon-only')
      if (iconOnly) {
        btn.setAttribute('aria-label', panel.getAttribute('label') ?? value)
      } else if (slotLabel) label.appendChild(slotLabel.cloneNode(true))
      else {
        const text = panel.getAttribute('label') ?? ''
        label.textContent = text
        // reserve-selected-space：data-label 供 ::before 预载选中态（font-weight 500）宽度，
        // 选中加粗不撑宽 tab、不抖动
        if (reserveSpace) label.setAttribute('data-label', text)
      }
      // icon-only：纯图标标签不渲染 label（文字）
      if (!iconOnly) btn.appendChild(label)

      // 徽标：数字或文本，紧邻标题（part="badge" 供宿主 ::part 定制；色值走 --oas-tabs-badge-* 变量）
      const badge = panel.getAttribute('badge')
      if (badge) {
        const badgeEl = document.createElement('span')
        badgeEl.className = 'tab-badge'
        badgeEl.setAttribute('part', 'badge')
        badgeEl.textContent = badge
        btn.appendChild(badgeEl)
      }

      // title 悬停提示透传（吸收 pattern，下游 oas-md-ka 需求：长标题截断时 hover 看全文，
      // 免宿主直写 shadow 内部约定）——panel title 读入缓存并写入按钮，同时从 panel 宿主移除
      // （防 panel 内容区出现原生 tooltip，对齐 ui-spec 原生全局属性吸收约定）
      if (panel.hasAttribute('title')) {
        this.titleCache.set(value, { text: panel.getAttribute('title') ?? '', owner: panel })
        panel.removeAttribute('title')
      }
      let cachedTitle = this.titleCache.get(value)
      // 缓存属已删除的旧面板（删后重建同名 value 的新面板元素不同，或 SSR hydrate 时未找到
      // 对应面板留下 owner=null 的孤儿项）——判失效不复活旧 title
      if (cachedTitle && cachedTitle.owner !== panel) {
        this.titleCache.delete(value)
        cachedTitle = undefined
      }
      if (cachedTitle) btn.setAttribute('title', cachedTitle.text)
      else btn.removeAttribute('title')

      // 关闭按钮：span tabindex=-1（无 role，避免 axe nested-interactive 判为
      // 可交互控件嵌套 / tablist 不允许子元素）；读屏可经 aria-label 命名并激活，
      // Enter/Space 走组件内 keydown
      if (closable) {
        const close = document.createElement('span')
        close.className = 'tab-close'
        close.setAttribute('tabindex', '-1')
        close.setAttribute('aria-label', this.t('tabs.close'))
        // slot="close-icon" 自定义关闭图标（克隆面板直接子元素），fallback 默认 ×；
        // destroy/lazy 暂存中的插槽同样命中（panelSlotChild 兜底查暂存 Fragment）
        const slotClose = this.panelSlotChild(panel, 'close-icon') as HTMLElement | null
        if (slotClose) close.appendChild(slotClose.cloneNode(true))
        else
          close.innerHTML = `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
        close.addEventListener('click', (e: Event) => {
          e.stopPropagation()
          this.emit('close', { key: value })
        })
        close.addEventListener('keydown', (e: Event) => {
          const k = e as KeyboardEvent
          if (k.key !== 'Enter' && k.key !== ' ') return
          k.preventDefault()
          k.stopPropagation()
          this.emit('close', { key: value })
        })
        btn.appendChild(close)
      }

      btn.addEventListener('click', () => this.activate(value))
      // trigger:hover：悬停即切换（disabled 不触发）；不抢焦点（focus:false）——悬停是
      // 指针通道，若在 activate 末尾聚焦新标签，会把键盘用户的焦点从当前控件上抢走
      if (triggerHover && !disabled) {
        btn.addEventListener('mouseenter', () => this.activate(value, { focus: false }))
      }

      // manager 能力：sortable 拖拽装饰（draggable + 原生 HTML5 拖拽 → oas-reorder）。
      // 委托能力包在每次重建时对每个标签施加（节点全新故不会重复监听）；未注入能力时静默跳过
      this.managerCap?.decorateTab(btn, tablist, value, disabled)
      tablist.appendChild(btn)
    })
    // 恢复滚动位置（浏览器按新内容尺寸自动钳制越界值；在 titleCache 清理前统一收尾）
    tablist.scrollLeft = prevScrollLeft
    tablist.scrollTop = prevScrollTop
    for (const cached of [...this.titleCache.keys()]) {
      if (!liveValues.has(cached)) this.titleCache.delete(cached)
    }
  }
  /** 溢出滚动箭头：ResizeObserver 监听溢出变化 + scroll 事件更新箭头可用态 */
  private bindScroll(): void {
    const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
    if (!tablist) return
    const start = this.shadow.querySelector('.scroll-start') as HTMLButtonElement | null
    const end = this.shadow.querySelector('.scroll-end') as HTMLButtonElement | null
    if (!start || !end) return
    // 箭头 aria-label 走 locale（ui-spec §2.3 文案禁硬编码）
    start.setAttribute('aria-label', this.t('tabs.scrollPrev'))
    end.setAttribute('aria-label', this.t('tabs.scrollNext'))
    const vertical = this.isVertical()
    const prevSvg = vertical ? chevronUpPath : chevronLeftPath
    const nextSvg = vertical ? chevronDownPath : chevronRightPath
    start.innerHTML = `<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false">${prevSvg}</svg>`
    end.innerHTML = `<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false">${nextSvg}</svg>`
    start.addEventListener('click', () => this.scrollTabs(-1))
    end.addEventListener('click', () => this.scrollTabs(1))
    tablist.addEventListener(
      'scroll',
      () => {
        this.syncScrollControls()
        // more 模式：滚动时视口外集合变化，更新下拉镜像
        if (this.hasAttr('more')) {
          this.updateMoreOffview()
          if (this.moreOpen) {
            this.renderMoreDropdown()
            // 列表内容变化（项数增减）影响面板高度 → portal 态重定位（幂等，原位态 no-op）
            this.syncMorePortal()
          }
        }
      },
      { passive: true },
    )
    // 滚轮滑动：横向标签栏溢出时滚轮纵向滚动转为横向滑动标签（浏览器标签栏交互惯例）；
    // 仅溢出时 preventDefault 拦截（不溢出放行页面纵向滚动）；纵向标签栏滚轮本就纵向，无需转换。
    // RTL：横向 scrollLeft 为负值区间 [-max, 0]，前进方向与 LTR 相反（delta 取反，同 scroll-area）
    tablist.addEventListener(
      'wheel',
      (e: Event) => {
        const we = e as WheelEvent
        if (this.isVertical()) return
        const overflow = tablist.scrollWidth > tablist.clientWidth + 1
        if (!overflow) return
        // deltaY 优先（纵向滚轮转横向），兼顾触控板横向 deltaX
        const delta = Math.abs(we.deltaY) >= Math.abs(we.deltaX) ? we.deltaY : we.deltaX
        if (delta === 0) return
        we.preventDefault()
        tablist.scrollLeft += !this.isVertical() && isRtl(this) ? -delta : delta
      },
      { passive: false },
    )
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.syncScrollControls()
        // more 模式：resize 时也要同步 more 按钮可视与 offview（此前漏掉 → 缩窗不出现/扩窗不撤回）
        this.syncMore()
      })
      this.resizeObserver.observe(tablist)
      this.onCleanup(() => {
        this.resizeObserver?.disconnect()
        this.resizeObserver = null
      })
    }
    this.syncScrollControls()
  }

  private isVertical(): boolean {
    const pos = this.getAttr('tab-position', 'top')
    return pos === 'left' || pos === 'right'
  }

  /** 点击箭头滚动一段（约一个视口的 60%）。
   *  RTL：横向 scrollLeft 为负值区间，滚动方向镜像（dir 取反；纵向不镜像） */
  private scrollTabs(dir: 1 | -1): void {
    const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
    if (!tablist) return
    const vertical = this.isVertical()
    const mirror = !vertical && isRtl(this) ? -1 : 1
    const amount = (vertical ? tablist.clientHeight : tablist.clientWidth) * 0.6 * dir * mirror
    if (vertical) tablist.scrollBy({ top: amount, behavior: 'smooth' })
    else tablist.scrollBy({ left: amount, behavior: 'smooth' })
  }

  /** 按溢出与滚动位置同步箭头显隐/可用态（可外部触发：ResizeObserver / scroll / update）。
   *  RTL：横向 scrollLeft ∈ [-max, 0]——书写起点（右端）为 0、终点（左端）为 -max，
   *  atStart/atEnd 按该语义换算（同 scroll-area 正例的 min/max 语义） */
  private syncScrollControls(): void {
    const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
    const start = this.shadow.querySelector('.scroll-start') as HTMLButtonElement | null
    const end = this.shadow.querySelector('.scroll-end') as HTMLButtonElement | null
    if (!tablist || !start || !end) return
    // more 模式（收缩下拉）与滚动箭头互斥：more 开启时不走滚动箭头
    const showControls = !this.hasAttr('without-scroll-controls') && !this.hasAttr('more')
    const vertical = this.isVertical()
    const scrollSize = vertical ? tablist.scrollHeight : tablist.scrollWidth
    const clientSize = vertical ? tablist.clientHeight : tablist.clientWidth
    const scrollPos = vertical ? tablist.scrollTop : tablist.scrollLeft
    const overflow = showControls && scrollSize > clientSize + 1
    start.hidden = !overflow
    end.hidden = !overflow
    if (!overflow) return
    // 到书写起点禁用 prev、到书写终点禁用 next（阈值 1px 容差）
    let atStart: boolean
    let atEnd: boolean
    if (!vertical && isRtl(this)) {
      const max = scrollSize - clientSize
      atStart = scrollPos >= -1
      atEnd = scrollPos <= -(max - 1)
    } else {
      atStart = scrollPos <= 1
      atEnd = scrollPos + clientSize >= scrollSize - 1
    }
    start.disabled = atStart
    end.disabled = atEnd
    start.setAttribute('aria-disabled', String(atStart))
    end.setAttribute('aria-disabled', String(atEnd))
  }

  /**
   * more 下拉外点收起（宿主 document 级，composed 跨 shadow）——类字段引用：
   * addEventListener 规范去重 + onReconnect 幂等重挂。命中检测对 shadow 节点即时查询
   * （.more-btn / .more-dropdown 是 template 固定结构，断开重连后节点与监听同存）。
   * portal 态下拉在 body 级宿主 shadow 内（composedPath 含宿主 div）——宿主上的点击与
   * 下拉内点击同样不算外点，真实外点照常收起。
   */
  private handleMoreDocClick = (e: Event): void => {
    if (!this.moreOpen) return
    const path = e.composedPath()
    const moreBtn = this.shadow.querySelector('.more-btn')
    const moreDropdown = this.moreQuery('.more-dropdown')
    if (!moreBtn || !moreDropdown) return
    const inPortal = this.morePortal ? path.includes(this.morePortal.host) : false
    if (!inPortal && !path.includes(moreBtn) && !path.includes(moreDropdown)) {
      this.moreOpen = false
      this.syncMoreDropdown()
    }
  }

  /** 断开重连重绑（core onReconnect 钩子）：document click 外点收起监听 cleanup 摘除后恢复
      （类字段引用，重挂不叠）；more 溢出下拉的外点收起交互不失效 */
  protected override onReconnect(): void {
    addOutsideDismiss(this.handleMoreDocClick)
    // 重连后若 more 下拉仍处于开态则补挂共享 Esc 层（armEscapeLayer 幂等；关闭态为空操作）
    if (this.moreOpen && this.isConnected) this.armEscapeLayer()
    // 面板 MutationObserver 重建（cleanup 已 disconnect **且置 null**——null 守卫重建生效；
    // 与首连共用 mountPanelObserver，监听口径单一来源）+ 现存插槽元素全量补脏标记一次：
    // 断连期间 observer 已断开，宿主改写的插槽内容版本号未递增，重连触发的 update 会因
    // 签名未变走复用、陈旧克隆不自愈——补标记保证紧随其后的 update 立即重建刷新（仅带
    // 插槽的 tabs 重连时多一次重建，正常切换零开销）
    if (!this.observer) {
      this.mountPanelObserver()
      for (const panel of this.querySelectorAll(':scope > oas-tab-panel')) {
        for (const child of panel.children) {
          const slot = child.getAttribute('slot')
          if (slot === 'label' || slot === 'icon' || slot === 'close-icon') this.markSlotDirty(child)
        }
      }
    }
    // 溢出 ResizeObserver 重建（同款 null 守卫）
    if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
      const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
      if (tablist) {
        this.resizeObserver = new ResizeObserver(() => {
          this.syncScrollControls()
          this.syncMore()
        })
        this.resizeObserver.observe(tablist)
        this.onCleanup(() => {
          this.resizeObserver?.disconnect()
          this.resizeObserver = null
        })
      }
    }
    // scroll-start/end 的 click/scroll/wheel 监听**不**重挂：它们挂在 render 一次性模板节点上
    //（render 不重建、断开时节点随 shadow 整体回收语义不变——监听随节点存活，无需重挂；
    // 此前 onReconnect 调 bindScroll() 会叠加匿名监听致点击跳两次（本批新引入的叠加回归，定点复审实抓）
  }

  /** more 溢出收缩：绑定更多按钮点击弹/收下拉、外部点击收起 */
  private bindMore(): void {
    const moreBtn = this.shadow.querySelector('.more-btn') as HTMLButtonElement | null
    if (!moreBtn) return
    moreBtn.setAttribute('aria-label', this.t('tabs.more'))
    moreBtn.setAttribute('aria-haspopup', 'menu')
    moreBtn.setAttribute('aria-expanded', 'false')
    moreBtn.innerHTML = `<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false">${morePath}</svg>`
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.moreOpen = !this.moreOpen
      this.syncMoreDropdown()
    })
    // moreBtn 键盘：Enter/Space/ArrowDown 打开并聚焦第一个可见项（键盘可达溢出标签）
    moreBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault()
        if (!this.moreOpen) {
          this.moreOpen = true
          this.syncMoreDropdown()
        }
        this.focusFirstMoreItem()
      } else if (e.key === 'Escape' && this.moreOpen) {
        e.preventDefault()
        this.closeMore()
      }
    })
    // 外部点击收起（宿主 document 级，composed 跨 shadow）——类字段监听（bindMore 链挂载）
    addOutsideDismiss(this.handleMoreDocClick)
    this.onCleanup(() => removeOutsideDismiss(this.handleMoreDocClick))
    // 开态滚动/缩放跟随监听断连兜底摘除
    this.onCleanup(() => this.syncMoreScrollFollow(false))
    // 搜索框输入实时过滤收起项；键盘 ArrowDown 进入列表项、Escape 收起
    const search = this.shadow.querySelector('.more-search') as HTMLInputElement | null
    search?.addEventListener('input', () => {
      this.renderMoreDropdown()
      // 过滤改变可见项数 → 面板高度收缩；上翻态 top 依赖面板高，开态须重算定位（幂等，原位态 no-op）
      if (this.moreOpen) this.syncMorePortal()
    })
    // 搜索框内点击不冒泡收起下拉；键盘：输入不冒泡（过滤），ArrowDown 进列表、Escape 收起
    search?.addEventListener('click', (e) => e.stopPropagation())
    search?.addEventListener('keydown', (e) => {
      e.stopPropagation()
      const ke = e as KeyboardEvent
      if (ke.key === 'ArrowDown') {
        ke.preventDefault()
        this.focusFirstMoreItem()
      } else if (ke.key === 'Escape') {
        ke.preventDefault()
        this.closeMore()
      }
    })
    // 下拉容器键盘导航：ArrowUp/Down/Home/End 遍历可见项、Enter/Space 激活、Escape 收起回 moreBtn
    const moreDropdown = this.shadow.querySelector('.more-dropdown') as HTMLElement | null
    moreDropdown?.addEventListener('keydown', (e) => this.onMoreDropdownKey(e))
  }

  // ==================== more 下拉 portal 会话 ====================

  /**
   * more 下拉 portal 开关：缺省 `on`（portal-by-default 契约），`portal="off"` 回退原位。
   * manager 右键菜单（getPortalOn）复用同一 `portal` 属性；字面量 `on` 供 api 扫描推断类型/默认值。
   */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** 下拉双位置查询：开态面板可能已在 portal 宿主 shadow 内（组件 shadow 查不到） */
  private moreQuery<T extends Element>(selector: string): T | null {
    return (
      (this.shadow.querySelector(selector) as T | null) ??
      (this.morePortal?.host.shadowRoot?.querySelector(selector) as T | null) ??
      null
    )
  }

  /**
   * 焦点下钻：面板搬入 portal 宿主后，焦点元素位于宿主 shadow 内，this.shadow.activeElement
   * 为 null——沿 document.activeElement 逐层下钻 open shadow 链取真实焦点（原位态同样成立：
   * document.activeElement = 宿主 → shadow.activeElement = 面板内元素）。
   */
  private activeDeep(): Node | null {
    let e = this.ownerDocument.activeElement as Node | null
    while (e instanceof HTMLElement && e.shadowRoot && e.shadowRoot.activeElement) {
      e = e.shadowRoot.activeElement
    }
    return e
  }

  /**
   * portal 会话同步（打开态且 portal 开且宿主直连 document → 下拉搬入宿主；否则拆会话还原）。
   * 幂等：已有会话且面板在内时仅刷新变量转发 + 重定位（标签增删/尺寸变化/动态切属性复用）；
   * mount 返回 null（SSR 渲染段/未连接）时保持原位不报错。
   */
  private syncMorePortal(): void {
    const dropdown = this.moreQuery('.more-dropdown') as HTMLElement | null
    // 内嵌豁免：宿主被承载进其他组件 shadow（getRootNode !== document）时恒原位——
    // 面板搬出嵌入上下文会让宿主级主题/事件边界双双断裂
    const want = !!dropdown && this.moreOpen && this.portalOn() && this.isConnected && this.getRootNode() === document
    if (!want) {
      this.destroyMorePortal()
      return
    }
    if (this.morePortal) {
      if (this.morePortal.host.shadowRoot?.contains(dropdown)) {
        this.morePortal.forwardVars()
        this.positionMoreDropdown()
        this.syncMoreScrollFollow(true)
        return
      }
      this.destroyMorePortal()
    }
    this.morePortal = mountOverlayPortal({
      component: 'tabs-more',
      style: STYLE,
      panel: dropdown,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      inheritContext: true,
    })
    this.positionMoreDropdown()
    this.syncMoreScrollFollow(true)
  }

  /** 拆 portal 会话还原原位（幂等；面板常驻宿主 shadow，下次打开复用同一节点）并清 inline 定位 */
  private destroyMorePortal(): void {
    this.syncMoreScrollFollow(false)
    this.morePortal?.destroy()
    this.morePortal = null
    this.clearMorePortalPosition()
  }

  /**
   * more 开态滚动/窗口尺寸跟随：打开且 portal 会话在场时挂 window scroll（capture 覆盖嵌套
   * 滚动容器，passive）+ resize，rAF 节流重算 fixed 坐标；关闭/切 off/断连幂等摘除。
   * 口径：跟随重定位而非滚动即关——不重建列表项（避免滚动中销毁面板内焦点），仅按触发钮
   * 最新视口坐标重定位；触发钮滚出视口时下拉夹在视口安全边距内，外点/Esc/点选照常收起。
   */
  private syncMoreScrollFollow(active: boolean): void {
    if (typeof window === 'undefined') return
    const follow = active && this.moreOpen && this.isConnected && !!this.morePortal
    if (follow && !this.moreFollowBound) {
      this.moreFollowBound = true
      window.addEventListener('scroll', this.handleMoreFollow, { capture: true, passive: true })
      window.addEventListener('resize', this.handleMoreFollow)
      // visualViewport 双事件：软键盘/捏合缩放推移可视带时窗口 scroll/resize 往往不触发
      window.visualViewport?.addEventListener?.('resize', this.handleMoreFollow)
      window.visualViewport?.addEventListener?.('scroll', this.handleMoreFollow)
    } else if (!follow && this.moreFollowBound) {
      this.moreFollowBound = false
      window.removeEventListener('scroll', this.handleMoreFollow, { capture: true })
      window.removeEventListener('resize', this.handleMoreFollow)
      window.visualViewport?.removeEventListener?.('resize', this.handleMoreFollow)
      window.visualViewport?.removeEventListener?.('scroll', this.handleMoreFollow)
      if (this.moreFollowRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.moreFollowRaf)
        this.moreFollowRaf = 0
      }
    }
  }

  private handleMoreFollow = (): void => {
    if (!this.moreOpen || !this.morePortal || !this.isConnected) return
    if (typeof requestAnimationFrame === 'function') {
      if (this.moreFollowRaf) cancelAnimationFrame(this.moreFollowRaf)
      this.moreFollowRaf = requestAnimationFrame(() => {
        this.moreFollowRaf = 0
        if (!this.moreOpen || !this.morePortal || !this.isConnected) return
        this.positionMoreDropdown()
      })
    } else {
      this.positionMoreDropdown()
    }
  }

  /** 清 portal 态 inline 定位残留（position/top/left/bottom/inset-inline-end/max-width），还原组件 CSS 原位语义 */
  private clearMorePortalPosition(): void {
    const dropdown = this.shadow.querySelector<HTMLElement>('.more-dropdown')
    if (!dropdown) return
    dropdown.style.removeProperty('position')
    dropdown.style.removeProperty('top')
    dropdown.style.removeProperty('left')
    dropdown.style.removeProperty('bottom')
    dropdown.style.removeProperty('inset-inline-end')
    dropdown.style.removeProperty('max-width')
  }

  /** happy-dom 等无布局环境 offsetWidth/Height 为 0——定位兜底尺寸（与单测常量一致） */
  private static readonly MORE_DROPDOWN_FALLBACK_W = 160
  private static readonly MORE_DROPDOWN_FALLBACK_H = 200

  /**
   * portal 态 fixed 定位：按「更多」触发钮 getBoundingClientRect 锚定——
   * - 右对齐（逻辑终点侧对齐）：LTR 面板右缘贴按钮右缘；RTL 镜像为左缘贴按钮左缘；
   * - 触发钮下方弹出（间距 6px）；下方放不下且上方容得下时向上翻；
   * - 越界夹取（左右缘各留 8px 边距，按可视带界定）；宽度上限 = 可视带宽 - 16px（桌面偏移 0 等价 100vw - 16px）。
   * 关闭态/原位态不调用（inline 定位随 destroyMorePortal 清除）。
   */
  private positionMoreDropdown(): void {
    const dropdown = this.moreQuery('.more-dropdown') as HTMLElement | null
    const moreBtn = this.shadow.querySelector<HTMLElement>('.more-btn')
    if (!dropdown || !moreBtn) return
    const rect = moreBtn.getBoundingClientRect()
    // 定位与夹取边界 = 可视带 [offsetLeft, offsetLeft + width] × [offsetTop, offsetTop + height]
    const vp = getViewportRect()
    const bandLeft = vp.offsetLeft
    const bandRight = vp.offsetLeft + vp.width
    const bandTop = vp.offsetTop
    const bandBottom = vp.offsetTop + vp.height
    const margin = 8
    const gap = 6
    // 测量前清对侧 inset-inline-end（组件 CSS 自带 inset-inline-end:0，LTR 映射 right:0）：
    // portal 态统一由 inline left 锚定，不清会让 fixed 下拉左右同时非 auto 拉伸至视口右缘
    dropdown.style.position = 'fixed'
    dropdown.style.setProperty('inset-inline-end', 'auto')
    dropdown.style.bottom = 'auto'
    const w = dropdown.offsetWidth || OASTabs.MORE_DROPDOWN_FALLBACK_W
    const h = dropdown.offsetHeight || OASTabs.MORE_DROPDOWN_FALLBACK_H
    const rtl = isRtl(this)
    // 逻辑终点侧对齐：RTL 书写终点在物理左 → 面板左缘贴按钮左缘
    let left = rtl ? rect.left : rect.right - w
    let top = rect.bottom + gap
    // 越界夹取（越界一侧收进可视带边距内；宽超可视带时贴起点侧边距）
    if (left + w > bandRight - margin) left = bandRight - margin - w
    if (left < bandLeft + margin) left = bandLeft + margin
    // 下方放不下且上方容得下 → 向上翻（顶 = 按钮顶 - 间距 - 面板高）
    if (top + h > bandBottom - margin && rect.top - gap - h >= bandTop + margin) {
      top = rect.top - gap - h
    }
    // 触发钮滚出可视带上缘时夹在可视带安全边距内（跟随口径见 syncMoreScrollFollow）
    if (top < bandTop + margin) top = bandTop + margin
    dropdown.style.top = `${Math.round(top)}px`
    dropdown.style.left = `${Math.round(left)}px`
    // 宽度上限按可视带宽度收（桌面偏移 0 时与 calc(100vw - 16px) 等价）
    dropdown.style.maxWidth = `${Math.max(0, Math.round(vp.width - 16))}px`
  }

  /** 当前可见的下拉项（未被搜索过滤隐藏的 menuitem；面板在 portal 时宿主 shadow 内查询） */
  private visibleMoreItems(): HTMLElement[] {
    return [
      ...this.shadow.querySelectorAll<HTMLElement>('.more-item'),
      ...(this.morePortal?.host.shadowRoot?.querySelectorAll<HTMLElement>('.more-item') ?? []),
    ].filter((i) => !i.hidden)
  }

  /** 聚焦第一个可见下拉项（打开后首焦点落第一项，非搜索框） */
  private focusFirstMoreItem(): void {
    this.visibleMoreItems()[0]?.focus()
  }

  /** 收起下拉并回焦 moreBtn（键盘路径闭环）；focus:false 用于共享 Esc 层焦点在菜单外时不抢焦 */
  private closeMore(opts: { focus?: boolean } = {}): void {
    if (!this.moreOpen) return
    this.moreOpen = false
    this.syncMoreDropdown()
    if (opts.focus === false) return
    const moreBtn = this.shadow.querySelector('.more-btn') as HTMLButtonElement | null
    moreBtn?.focus({ preventScroll: true })
  }

  /** 真实焦点是否落在 more 下拉面板或 more 触发钮内（拆会话前先判定，兼容 portal 与原位两种形态） */
  private isFocusWithinMore(): boolean {
    const active = this.activeDeep() as HTMLElement | null
    if (!active) return false
    const moreBtn = this.shadow.querySelector('.more-btn')
    if (moreBtn && (active === moreBtn || moreBtn.contains(active))) return true
    const dropdown = this.moreQuery<HTMLElement>('.more-dropdown')
    return !!dropdown && (active === dropdown || dropdown.contains(active))
  }

  /**
   * 压入共享 Esc 层（对齐 breadcrumb / dropdown 配方）：焦点在菜单外时按 Esc 也只收 more 下拉
   * （不抢焦），消费后不穿透底层 modal/drawer；焦点在菜单/触发钮内则回焦触发钮。
   */
  private armEscapeLayer(): void {
    if (this.releaseEscapeLayer) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'tabs-more',
      active: () => this.moreOpen,
      handle: () => {
        const focusInMore = this.isFocusWithinMore()
        this.closeMore({ focus: focusInMore })
        return true
      },
    })
  }

  /** 幂等释放共享 Esc 层并置空，防幽灵层吞掉后续 Esc */
  private releaseEscape(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  /** 下拉容器键盘导航（监听挂下拉节点上，portal 态随节点搬运存活；焦点经下钻取真实值） */
  private onMoreDropdownKey(e: Event): void {
    const ke = e as KeyboardEvent
    const items = this.visibleMoreItems()
    const activeEl = this.activeDeep() as HTMLElement | null
    const idx = activeEl ? items.indexOf(activeEl) : -1
    if (ke.key === 'Escape') {
      ke.preventDefault()
      this.closeMore()
      return
    }
    if (ke.key === 'ArrowDown' || ke.key === 'ArrowUp' || ke.key === 'Home' || ke.key === 'End') {
      if (!items.length) return
      ke.preventDefault()
      let next = 0
      if (ke.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length
      else if (ke.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length
      else if (ke.key === 'Home') next = 0
      else next = items.length - 1
      items[next]?.focus()
      return
    }
    if (ke.key === 'Enter' || ke.key === ' ') {
      // 激活当前聚焦项（真实使用时 keydown 源自聚焦项冒泡；用焦点下钻值更稳，不依赖 event.target）
      const focused = this.activeDeep() as HTMLElement | null
      if (focused && focused.classList.contains('more-item')) {
        ke.preventDefault()
        focused.click()
      }
    }
  }

  /**
   * more 溢出策略：测量每个 tab 宽度累积，超出 nav 可用宽度（扣除更多按钮占位）的
   * tab 标 data-overflowed 收进「更多」下拉。仅 more 属性开启时生效（与滚动箭头互斥）。
   */
  /**
   * more 模式（通用做法）：滚动 + 视口外镜像下拉。tab 全部渲染、tablist 可滚动
   *（不 display:none 收缩），more 下拉列出「当前滚动视口之外的 tab」作快捷跳转；
   * 点选下拉项 → scrollIntoView 平滑滚动到可见区 + 激活（激活项与相邻项因连续排布
   * 自然一起进入视口）。
   */
  private syncMore(): void {
    const moreBtn = this.shadow.querySelector('.more-btn') as HTMLButtonElement | null
    const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
    if (!moreBtn || !tablist) return
    if (!this.hasAttr('more')) {
      moreBtn.hidden = true
      // more 模式关闭时同步收起（开态残留则拆 portal 会话/清 inline，防悬挂）
      this.moreOpen = false
      this.syncMoreDropdown()
      return
    }
    // 溢出才有更多按钮（more 按钮占用在 nav 固定区）。溢出即意味着有 tab 不完全可见
    //（部分滚出也算，进下拉），故下拉必非空——无需额外判空
    const overflow = tablist.scrollWidth > tablist.clientWidth + 1
    moreBtn.hidden = !overflow
    if (!overflow) {
      this.moreOpen = false
      this.syncMoreDropdown()
      return
    }
    this.updateMoreOffview()
    this.renderMoreDropdown()
    // 开态（标签增删/尺寸变化路径）：定位随触发钮新位置刷新——经 syncMorePortal 幂等同步
    //（portal 态 forwardVars + 重定位；原位态 want 不成立即 no-op，不写 inline 定位）
    if (this.moreOpen) this.syncMorePortal()
  }

  /** 计算并标记「不完全可见」的 tab（data-offview；两端滚出 + 部分滚出），滚动/resize 时更新。
   *  RTL：横向 scrollLeft 为负值，物理可见区间起点换算为 scrollWidth - clientWidth + scrollLeft */
  private updateMoreOffview(): void {
    const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
    if (!tablist || !this.hasAttr('more')) return
    const vertical = this.isVertical()
    const rtl = !vertical && isRtl(this)
    const scrollStart = vertical ? tablist.scrollTop : tablist.scrollLeft
    const clientSize = vertical ? tablist.clientHeight : tablist.clientWidth
    // RTL：scrollStart 为负值，物理视口区间 = [scrollWidth - clientWidth + scrollLeft, + clientWidth]
    const viewStart = rtl ? tablist.scrollWidth - clientSize + scrollStart : scrollStart
    const viewEnd = viewStart + clientSize
    for (const t of this.shadow.querySelectorAll<HTMLElement>('[role="tab"][data-value]')) {
      const start = vertical ? t.offsetTop : t.offsetLeft
      const end = start + (vertical ? t.offsetHeight : t.offsetWidth)
      // 不完全可见即收进 more（部分滚出也算；floor 容差避免 0.5px 抖动）
      const offview = start < viewStart || Math.floor(end) > Math.floor(viewEnd)
      t.toggleAttribute('data-offview', offview)
    }
  }

  /** 渲染更多下拉内容（当前滚动视口之外的 tab 列表，作快捷跳转；面板在 portal 时宿主内查询） */
  private renderMoreDropdown(): void {
    const dropdown = this.moreQuery('.more-dropdown') as HTMLElement | null
    const list = this.moreQuery('.more-list') as HTMLElement | null
    const search = this.moreQuery('.more-search') as HTMLInputElement | null
    if (!dropdown || !list) return
    list.innerHTML = ''
    const offview = [...this.shadow.querySelectorAll<HTMLElement>('[role="tab"][data-value][data-offview]')]
    const active = this.getAttr('active', '') || (this.panels[0]?.getAttribute('value') ?? '')
    // 搜索框：视口外项较多时才有意义（>5 个才显示搜索）
    const showSearch = offview.length > 5
    if (search) {
      search.hidden = !showSearch
      if (showSearch) search.setAttribute('aria-label', this.t('tabs.more'))
    }
    const keyword = (search?.value ?? '').trim().toLowerCase()
    for (const tab of offview) {
      const value = tab.getAttribute('data-value') ?? ''
      const panel = this.panels.find((p) => (p.getAttribute('value') ?? '') === value)
      const labelText = panel?.getAttribute('label') ?? value
      const item = document.createElement('button')
      item.className = 'more-item'
      item.setAttribute('type', 'button')
      item.setAttribute('role', 'menuitem')
      item.setAttribute('data-value', value)
      item.setAttribute('aria-current', String(value === active))
      item.textContent = labelText
      // 搜索过滤：不匹配的视口外项隐藏
      if (keyword && !labelText.toLowerCase().includes(keyword)) item.hidden = true
      item.addEventListener('click', () => {
        this.moreOpen = false
        this.syncMoreDropdown()
        // 点选视口外项：平滑滚动到可见区（激活项与相邻项因连续排布自然一起进入视口）+ 激活
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
        this.activate(value)
      })
      list.appendChild(item)
    }
  }

  /** 同步更多下拉展开态（portal 会话先于聚焦：先搬移后聚焦，跨 shadow 聚焦不丢失） */
  private syncMoreDropdown(): void {
    const dropdown = this.moreQuery('.more-dropdown') as HTMLElement | null
    const moreBtn = this.shadow.querySelector('.more-btn') as HTMLButtonElement | null
    if (!dropdown || !moreBtn) return
    dropdown.hidden = !this.moreOpen
    moreBtn.setAttribute('aria-expanded', String(this.moreOpen))
    // 共享 Esc 层随开态配平：开态且已连接时压栈（幂等），关闭态/断连态幂等释放（重连后 update 补挂）
    if (this.moreOpen && this.isConnected) this.armEscapeLayer()
    else this.releaseEscape()
    if (this.moreOpen) {
      this.renderMoreDropdown()
      // portal 落位先行（先搬移后聚焦：先聚焦后搬移会跨 shadow 丢焦点——select 同款次序）
      this.syncMorePortal()
      // 打开时清空搜索；首焦点落第一个可见项（非搜索框，键盘用户直达溢出标签）
      const search = this.moreQuery('.more-search') as HTMLInputElement | null
      if (search && !search.hidden) search.value = ''
      this.focusFirstMoreItem()
    } else {
      // 关闭：拆会话还原原位 + 清 inline 定位残留
      this.syncMorePortal()
    }
  }

  /**
   * 面板内容显隐策略：keep=hidden 保留（默认）；lazy=未访问的未激活面板子节点暂存，
   * 首次激活挂载并标记 visited（此后常驻）；destroy=切换即卸载非激活面板子节点、激活时重挂。
   * 暂存/恢复操作的是面板 light DOM 子节点（Fragment 承载）：搬运经面板级 childList 记录
   * 进入 observer 回调（subtree 观测面板内部），恢复的插槽元素与标签钮现有克隆逐等比对
   * （slotCloneEqual）后仅实际变化才递增版本——纯切换收敛为原位复用不整排重建，暂存期间
   * 宿主改写的插槽内容则在激活时经比对暴露、重建刷新克隆。
   */
  private syncPanelContent(panel: HTMLElement, value: string, isActive: boolean, mode: TabsPanelMode): void {
    if (mode === 'keep') return
    if (isActive) {
      // 激活：若曾暂存则恢复子节点，并标记已访问
      const frag = this.stash.get(panel)
      if (frag) {
        panel.appendChild(frag)
        this.stash.delete(panel)
      }
      this.visited.add(value)
      return
    }
    // 未激活：lazy 仅暂存「未访问过」的；destroy 一律暂存
    const shouldStash = mode === 'destroy' || (mode === 'lazy' && !this.visited.has(value))
    if (shouldStash && !this.stash.has(panel) && panel.childNodes.length > 0) {
      const frag = document.createDocumentFragment()
      while (panel.firstChild) frag.appendChild(panel.firstChild)
      this.stash.set(panel, frag)
    }
  }

  private handleKey(e: KeyboardEvent): void {
    // 标签级右键键盘路径（ContextMenu 键 / Shift+F10）：与鼠标右键同一事件契约
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      this.handleTabContextKey(e)
      return
    }
    // 可聚焦值 = 非 disabled 面板（disabled 不参与键盘导航循环）
    const enabledValues = this.panels
      .filter((p) => !p.hasAttribute('disabled'))
      .map((p) => p.getAttribute('value') ?? '')
    if (enabledValues.length === 0) return
    const manual = this.getAttr('activation', 'auto') === 'manual'
    const active = this.getAttr('active', '') || enabledValues[0] || ''
    const idx = enabledValues.indexOf(active)
    // 横向形态方向键跟随书写方向：RTL 下 ArrowRight = prev（ARIA 横向 tab 键序随 dir 镜像）
    const horizontalRtl = !this.isVertical() && isRtl(this)
    const nextKey = horizontalRtl ? 'ArrowLeft' : 'ArrowRight'
    const prevKey = horizontalRtl ? 'ArrowRight' : 'ArrowLeft'
    if (e.key === nextKey || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = enabledValues[(idx + 1) % enabledValues.length] ?? ''
      if (manual) this.moveFocus(next)
      else this.activate(next)
    } else if (e.key === prevKey || e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = enabledValues[(idx - 1 + enabledValues.length) % enabledValues.length] ?? ''
      if (manual) this.moveFocus(prev)
      else this.activate(prev)
    } else if (manual && (e.key === 'Enter' || e.key === ' ')) {
      // 手动激活：Enter/Space 切换当前聚焦的标签（读屏/键盘确认语义）
      const focused = (this.shadow.activeElement as HTMLElement)?.closest?.(
        '[role="tab"][data-value]',
      ) as HTMLElement | null
      const value = focused?.getAttribute('data-value')
      if (value) {
        e.preventDefault()
        this.activate(value)
      }
    } else if (e.key === 'Home' || e.key === 'End') {
      // Home/End：焦点跳到第一个/最后一个可聚焦标签（APG 键序）；auto 即切换、manual 仅移焦点
      //（与方向键同口径：disabled 标签不参与——enabledValues 已过滤）
      e.preventDefault()
      const next = e.key === 'Home' ? (enabledValues[0] ?? '') : (enabledValues[enabledValues.length - 1] ?? '')
      if (!next) return
      if (manual) this.moveFocus(next)
      else this.activate(next)
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      // 溢出时 PageDown/PageUp 滚动一屏（键盘可达的溢出滚动）；RTL 横向滚动方向镜像
      const tablist = this.shadow.querySelector('.tablist') as HTMLElement | null
      if (!tablist) return
      const vertical = this.isVertical()
      const size = vertical ? tablist.clientHeight : tablist.clientWidth
      const overflow = vertical
        ? tablist.scrollHeight > tablist.clientHeight + 1
        : tablist.scrollWidth > tablist.clientWidth + 1
      if (!overflow) return
      e.preventDefault()
      const mirror = !vertical && isRtl(this) ? -1 : 1
      const amount = size * (e.key === 'PageDown' ? 1 : -1) * mirror
      if (vertical) tablist.scrollBy({ top: amount, behavior: 'smooth' })
      else tablist.scrollBy({ left: amount, behavior: 'smooth' })
    }
  }

  /** 手动激活模式：移动 roving 焦点（更新 tabindex + 聚焦）但不切换 active */
  private moveFocus(value: string): void {
    const tablist = this.shadow.querySelector('.tablist')
    if (!tablist) return
    for (const el of tablist.querySelectorAll<HTMLElement>('[role="tab"][data-value]')) {
      const isTarget = el.getAttribute('data-value') === value
      el.setAttribute('tabindex', isTarget ? '0' : '-1')
      if (isTarget) el.focus({ preventScroll: true })
    }
  }

  /**
   * manager 能力宿主面（TabsManagerHost）：
   * - translateText：翻译内置文案（命名避开 DOM 保留属性 translate，HTMLElement.translate 为布尔）
   * - refreshTabs：面板属性已变更后触发标签栏重建（重命名提交/取消路径）
   * - notifyManager：派发 manager 结果事件（事件名以字面量集中于此，供 api 扫描静态识别；
   *   未 import manager 能力时不会有任何调用）
   */
  /** 翻译内置文案（就近 config-provider / locale；能力 controller 与外部模板经此取词） */
  translateText(key: string, params?: Record<string, string | number>): string {
    return this.t(key, params)
  }

  /**
   * 刷新标签栏（重命名写回 label 后重建 tablist 恢复结构；能力 controller 专用）
   * 重命名编辑框替换了按钮内的 .tab-label，提交/取消两条路都要恢复标签结构——
   * 此处显式失效结构签名强制走完整重建（重命名取消不改 label 属性、签名不变，
   * 常规 update 会原位复用而残留编辑框）。
   */
  refreshTabs(): void {
    this.lastStructureSig = null
    this.update()
  }

  /** 派发 manager 能力结果事件（add/close/rename/reorder；detail 由能力 controller 组好） */
  notifyManager(kind: 'add' | 'close' | 'rename' | 'reorder', detail: unknown): void {
    this.emit(kind, detail)
  }

  /** 右键菜单浮层挂载开关（manager 能力经宿主面读取）：缺省 on（portal-by-default），`portal="off"` 回退原位 */
  getPortalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** manager 能力未注入但检测到其配置时 dev 告警（同值去重，提示纯核消费者显式 import manager 能力包或换回主路径） */
  private warnManagerCapability(): void {
    if (this.managerCap) return
    const needsManager =
      this.hasAttr('context-menu') || this.hasAttr('sortable') || this.panels.some((p) => p.hasAttribute('editable'))
    if (needsManager) warnManagerNotImported()
  }

  private activate(value: string, opts: { focus?: boolean } = {}): void {
    // disabled 面板不可激活（键盘已跳过；此处防御性守卫，防宿主直接 setAttribute 到 disabled 值时面板错位）
    const panel = this.panels.find((p) => (p.getAttribute('value') ?? '') === value)
    if (panel?.hasAttribute('disabled')) return
    const current = this.getAttr('active', '') || (this.panels[0]?.getAttribute('value') ?? '')
    // 重复点击已激活标签：allow-deactivation 时取消激活（无选中态），否则不重建不派发
    //（无谓 rebuild 会销毁双击目标，导致浏览器不派发 dblclick，editable 重命名失效）
    if (value === current) {
      if (this.hasAttr('allow-deactivation')) {
        if (!this.emit('before-change', { value: '' }, { cancelable: true })) return
        this.setAttribute('active', '')
        this.emit('change', { value: '' })
        this.update()
      }
      return
    }
    // oas-before-change：切换前拦截点（cancelable），宿主 preventDefault 可 veto 本次切换
    if (!this.emit('before-change', { value }, { cancelable: true })) return
    this.setAttribute('active', value)
    this.emit('change', { value })
    this.update()
    // 激活后焦点落到新激活标签（方向键/点击切换时 roving tabindex 同步）；
    // hover 通道传 focus:false，不抢键盘焦点
    if (opts.focus !== false) this.findTabByValue(value)?.focus({ preventScroll: true })
  }

  /**
   * 捕获标签栏区域当前焦点的归属：'add'（+ 按钮，在 nav 固定区）| 'tab'/'close' + 标签 value |
   * null（焦点不在标签栏内，如初始渲染/宿主聚焦他处）。
   * 注意：焦点在 shadow DOM 内时 document.activeElement 只返回宿主，
   * 必须用 this.shadow.activeElement 才能拿到真正聚焦的元素。
   */
  private captureFocused(): { type: 'tab' | 'close' | 'add'; value: string } | null {
    const nav = this.shadow.querySelector('.nav')
    const tablist = this.shadow.querySelector('.tablist')
    const active = this.shadow.activeElement
    if (!nav || !nav.contains(active)) return null
    // + 按钮在 nav 固定区（滚动区外）
    if (this.addBtn && active === this.addBtn) return { type: 'add', value: '' }
    if (!tablist || !tablist.contains(active)) return null
    const btn = (active as HTMLElement).closest('[role="tab"]')
    if (!btn) return null
    const close = (active as HTMLElement).closest('.tab-close')
    return {
      type: close ? 'close' : 'tab',
      value: (btn as HTMLElement).getAttribute('data-value') ?? '',
    }
  }

  /** 重建后按捕获的焦点归属恢复焦点；标签被移除时落到当前选中标签 */
  private restoreFocus(focused: { type: 'tab' | 'close' | 'add'; value: string } | null, added: boolean): void {
    if (!focused) return
    if (focused.type === 'add') {
      // + 按钮触发且宿主新增了面板 → 焦点落到新标签（最后追加的面板）；
      // 否则仍留在 + 按钮
      const target = added ? this.lastTabButton() : this.addBtn
      target?.focus({ preventScroll: true })
      return
    }
    const btn = this.findTabByValue(focused.value)
    if (btn) {
      const target = focused.type === 'close' ? btn.querySelector<HTMLElement>('.tab-close') : btn
      ;(target ?? btn).focus({ preventScroll: true })
    } else {
      // 焦点所在标签已被移除 → 落到当前选中标签
      this.shadow.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true })
    }
  }

  /** 面板稳定 id：按面板元素缓存（每次重建不漂移，元素删除后自然失效） */
  private panelIdOf(panel: Element): string {
    let id = this.panelIds.get(panel)
    if (!id) {
      // 面板 id 由面板外征派生（FNV-1a base36）：SSR 快照逐字节确定，不再依赖模块级计数。
      // 已知口径：同 value+label+文本的两个面板（宿主使用错误态）会派生同 id——shadow 内
      // 解析无串扰；宿主应保证面板 value 唯一（与 tabs 的 value 关联语义一致）
      const seed = `${panel.getAttribute('value') ?? ''}\u0000${panel.getAttribute('label') ?? ''}\u0000${panel.textContent ?? ''}`
      id = `oas-tab-panel-${stableHash36(seed)}`
      this.panelIds.set(panel, id)
    }
    return id
  }

  /** tabpanel 语义容器（shadow 内 .panel）稳定 id */
  private panelRegionId(): string {
    if (!this.regionId) {
      const seed = Array.from(this.querySelectorAll('oas-tab-panel'))
        .map((el) => `${el.getAttribute('value') ?? ''}\u0000${el.getAttribute('label') ?? ''}`)
        .join('\u0001')
      this.regionId = `oas-tabs-panel-${stableHash36(seed)}`
    }
    return this.regionId
  }

  private findTabByValue(value: string): HTMLElement | null {
    const tablist = this.shadow.querySelector('.tablist')
    if (!tablist) return null
    // 限定带 data-value 的真实标签（排除 + 占位 tab）
    for (const el of tablist.querySelectorAll<HTMLElement>('[role="tab"][data-value]')) {
      if (el.getAttribute('data-value') === value) return el
    }
    return null
  }

  private lastTabButton(): HTMLElement | null {
    const tablist = this.shadow.querySelector('.tablist')
    if (!tablist) return null
    // 限定带 data-value 的真实标签（+ 占位 tab 在末尾，不能作为「最后追加的面板」落焦点）
    const tabs = tablist.querySelectorAll<HTMLElement>('[role="tab"][data-value]')
    return tabs.length ? (tabs[tabs.length - 1] ?? null) : null
  }
}
