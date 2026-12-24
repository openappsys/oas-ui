import { escapeAttr } from '@oas-ui/core/escape'
import { OASElement } from '@oas-ui/core/oas-element'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'
// 图标渲染走 @oas-ui/icons 运行时查表（registerIcon 自定义优先、内置集兜底，与 oas-icon 同源），
// 不经 oas-icon 组件模块——避免把整个 <oas-icon> 拉进 sidebar 按需链
import { lookupIcon } from '@oas-ui/icons/runtime'
import { isRtl } from '../../shared/direction.js'
import { computePosition, getViewportRect } from '../../overlay/floating/index.js'

/** 菜单项操作按钮：悬停项时出现，点击派发 `oas-action` */
export interface SidebarItemAction {
  icon?: string
  value: string
  label: string
}

/** 菜单项：label 必填；value 用于 `oas-select` 事件；icon 在折叠态显示（可选） */
export interface SidebarItem {
  label: string
  value: string
  icon?: string
  /** 图标颜色（可选）：显式时固定该色，优先于禁用/激活态默认色；任意 CSS 色值 */
  iconColor?: string
  /** 分组名（可选）：连续同组项在组首项前渲染组标题节点（纯展示、不可点） */
  group?: string
  /** 徽标计数（可选）：项右侧小圆角徽标 */
  badge?: string | number
  /** 行首头像图片 URL（可选）：优先于 avatarText/avatarColor；装饰性，名称由 label 提供 */
  avatar?: string
  /** 行首头像文字（可选）：无图时渲染首字母/缩写圆（配 avatarColor；缺省底色走主色） */
  avatarText?: string
  /** 行首头像底色（可选）：任意 CSS 色值；有文字时自动按底色明暗择深/浅字保对比度 */
  avatarColor?: string
  /** 嵌套子菜单（可选）：有 children 的项渲染为可展开/收起的父项 */
  children?: SidebarItem[]
  /** 禁用（可选）：不可聚焦/不可点；键盘重排的墙——自身不可移动、不作为交换目标 */
  disabled?: boolean
  /** 项操作按钮（可选）：悬停项时出现在右侧 */
  actions?: SidebarItemAction[]
}

/** 行内容渲染器：返回 Node 直接挂载、字符串按纯文本渲染、null/undefined 回退 label（property 通道，函数不可序列化） */
export type SidebarLabelRenderer = (item: SidebarItem) => Node | string | null

/** 分组独立高亮：group 名 → 选中值（字符串 = 同组单选；数组 = 同组多选） */
export type SidebarActiveByGroup = Record<string, string | string[]>

/** 分隔线条目：`{type:'divider'}` 在菜单中渲染分隔线 */
export interface SidebarDivider {
  type: 'divider'
}

export type SidebarEntry = SidebarItem | SidebarDivider

/** 默认移动端断点（px，窄于此视口宽度时抽屉化） */
const DEFAULT_BREAKPOINT = 768

/** 键盘重排快捷键声明（项按钮 aria-keyshortcuts） */
const KEYBOARD_MOVE_SHORTCUTS = 'Alt+ArrowUp Alt+ArrowDown'

/**
 * 子元素通道数据属性白名单：组件 childObserver 与抽屉 portal 宿主转发（hostAttributeFilter）
 * 共用同一份——桥接态载体高频 style 写入等无关属性不逐帧触发消费方全量重建。
 */
const CHILD_ATTR_FILTER = [
  'value',
  'icon',
  'icon-color',
  'group',
  'badge',
  'avatar',
  'avatar-text',
  'avatar-color',
  'disabled',
]

const STYLE = `
:host {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: var(--oas-sidebar-width, 220px);
  height: 100%;
  min-width: 0;
  background: var(--oas-sidebar-bg, var(--oas-color-bg-hover));
  font-family: inherit;
  transition: width var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1));
}
:host([hidden]) {
  display: none;
}
:host([collapsed]) {
  width: var(--oas-sidebar-collapsed-width, 64px);
}
/* 在 oas-sider 轨道内：填满轨道（宽度契约「sider 管轨道、sidebar 填满」）。
   :host-context(oas-sider) 特异性 (0,1,1) 高于 :host 默认宽 (0,1,0) 稳覆盖；
   低于 [collapsed]/[data-mobile] (0,2,0)，折叠态与移动抽屉态不受影响 */
:host-context(oas-sider) {
  width: 100%;
}
/* 移动端：宿主不占布局空间（抽屉/触发按钮均为 fixed 定位） */
:host([data-mobile]) {
  width: auto;
  height: auto;
  background: none;
}
aside {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  box-sizing: border-box;
  overflow-y: auto;
}
/* 移动端：面板变覆盖式抽屉（inset-inline-start 逻辑属性，RTL 自动对齐） */
:host([data-mobile]) .panel {
  position: fixed;
  inset-block: 0;
  inset-inline-start: 0;
  width: min(var(--oas-sidebar-width, 220px), 80vw);
  max-width: 80vw;
  background: var(--oas-color-bg);
  /* 活动边缘分隔线（逻辑属性：LTR 落右缘 / RTL 落左缘）：覆盖式抽屉暗色下投影近乎不可见，
     无实线边则与背景融为一体；桌面态不加边，避免与宿主/布局既有边框叠加 */
  border-inline-end: 1px solid var(--oas-color-border);
  /* 方向性投影：投影侧随停靠侧（placement 物理语义） */
  box-shadow: 4px 0 16px rgba(0, 0, 0, 0.12);
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040));
  visibility: hidden;
  transform: translateX(-100%);
  transition:
    transform var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s var(--oas-transition-base, 180ms);
}
/* RTL 移动抽屉：贴视觉右缘（inset-inline-start 逻辑镜像），关闭态藏到右外（transform 物理向量手动镜像）；
   仅限移动态——桌面侧栏不是抽屉，translation 会把整个面板移出宿主 */
:host([data-mobile][data-rtl]) .panel {
  transform: translateX(100%);
  /* 方向性投影：投影侧随停靠侧（placement 物理语义） */
  box-shadow: -4px 0 16px rgba(0, 0, 0, 0.12);
}
:host([data-mobile]) .panel.drawer-open {
  visibility: visible;
  transform: translateX(0);
  transition:
    transform var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s;
}
/* 移动端遮罩 */
.mask {
  position: fixed;
  inset: 0;
  background: var(--oas-color-overlay);
  z-index: calc(calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040)) - 1);
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s var(--oas-transition-base, 180ms);
}
.mask.open {
  opacity: 1;
  visibility: visible;
  transition:
    opacity var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s;
}
/* 桌面端隐藏移动态元素 */
:host(:not([data-mobile])) .mask,
:host(:not([data-mobile])) [part='trigger'] {
  display: none;
}
:host([data-mobile]) [part='toggle'] {
  display: none;
}
/* 桌面折叠：只显示图标，隐藏头/体/脚与菜单 label */
:host(:not([data-mobile])[collapsed]) .head,
:host(:not([data-mobile])[collapsed]) .body,
:host(:not([data-mobile])[collapsed]) .foot {
  display: none;
}
:host(:not([data-mobile])[collapsed]) .item {
  justify-content: center;
  padding-inline: 0;
  /* 徽标角标定位锚点 */
  position: relative;
}
:host(:not([data-mobile])[collapsed]) .item .label {
  display: none;
}
/* 折叠态徽标：改为图标右上角紧凑角标（绝对定位不占布局、不撑出 64px 图标条；
   默认药丸内联布局在窄条里会溢出成白条） */
:host(:not([data-mobile])[collapsed]) .item-badge {
  position: absolute;
  inset-block-start: 2px;
  inset-inline-end: 2px;
  margin-inline-start: 0;
  min-width: 14px;
  height: 14px;
  padding: 0 2px;
  border-radius: 7px;
  font-size: 9px;
  line-height: 14px;
  /* 深底浅字强对比（角标在图标上方，浅底小字会糊） */
  background: var(--oas-sidebar-badge-bg, var(--oas-color-primary));
  color: var(--oas-sidebar-badge-color, #fff);
}
/* 头 / 体 / 脚 */
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2, 8px);
  padding: var(--oas-space-3, 12px);
}
/* hide-toggle 且 header 槽为空时整体塌陷（否则留下 12px*2 的纯占位死缝） */
.head[hidden] {
  display: none;
}
[part='close'] {
  border: none;
  background: none;
  padding: var(--oas-space-1, 4px);
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  font-size: var(--oas-font-size-md, 14px);
  font-family: inherit;
}
[part='close']:hover {
  color: var(--oas-color-text-primary);
}
.body {
  padding: var(--oas-space-3, 12px);
}
.foot {
  /* 常驻页脚：留在 .panel 滚动容器内，sticky 以 panel 为参照钉底（桌面/移动抽屉同一套）。
     不能把 .foot 移出 .panel：移动抽屉 panel 是 fixed，footer 会掉进页面流。 */
  position: sticky;
  bottom: 0;
  z-index: 1;
  margin-top: auto;
  padding: var(--oas-space-3, 12px);
  /* 不透明背景：导航内容从 footer 下方穿过 */
  background: var(--oas-sidebar-bg, var(--oas-color-bg-hover));
}
.foot[hidden] {
  display: none;
}
/* 菜单 */
.nav {
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1, 4px);
  padding: var(--oas-space-2, 8px);
}
.item {
  display: flex;
  align-items: center;
  gap: var(--oas-space-3, 12px);
  width: 100%;
  min-height: var(--oas-control-height-lg, 40px);
  padding: 0 var(--oas-space-3, 12px);
  border: none;
  background: none;
  border-radius: var(--oas-radius-md, 6px);
  cursor: pointer;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md, 14px);
  font-family: inherit;
  white-space: nowrap;
  text-align: start;
}
.item:hover {
  background: var(
    --oas-sidebar-item-hover-bg,
    color-mix(in srgb, var(--oas-color-text-primary) 6%, transparent)
  );
}
/* 禁用项：弱化文字/图标色 + 禁止光标；原生 disabled 不可聚焦、不触发点击 */
.item:disabled {
  color: var(--oas-color-text-disabled);
  cursor: not-allowed;
}
.item:disabled:hover {
  background: none;
}
.item:disabled .icon {
  color: var(--oas-color-text-disabled);
}
.item.active {
  background: color-mix(in srgb, var(--oas-color-primary) 14%, transparent);
  color: var(--oas-color-primary-text);
  font-weight: 500;
}
/* active 项 hover 也有反馈：主色浅调加深一档（原与常态同色调，hover 无变化） */
.item.active:hover {
  background: color-mix(in srgb, var(--oas-color-primary) 20%, transparent);
}
.item.active .icon {
  color: var(--oas-color-primary-text);
}
/* child-selected：激活后代的父项指示（比 active 浅一档；折叠图标条下子项隐身，
   激活态经父项图标主色保留可见；父项非当前页，不加粗不设 aria-current） */
.item.child-selected {
  background: color-mix(in srgb, var(--oas-color-primary) 10%, transparent);
}
.item.child-selected .icon {
  color: var(--oas-color-primary-text);
}
.item[hidden] {
  display: none;
}
.item .icon {
  flex-shrink: 0;
  width: var(--oas-control-height-md, 32px);
  text-align: center;
  font-size: var(--oas-font-size-lg, 16px);
  color: var(--oas-color-text-secondary);
}
.item .label {
  overflow: hidden;
  text-overflow: ellipsis;
}
/* renderLabel 返回 Node 时用纵向容器承载富内容（双行文本/徽标组合等），
   默认 label 仍保持单行省略；折叠态沿用 .label 的隐藏规则 */
.item .label.label-custom {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
}
.item .label.label-custom > * {
  max-width: 100%;
  min-width: 0;
}
/* 行首头像：图片或首字母圆（18px，与徽标同档；间距由 .item 的 gap 提供，RTL 自动镜像）。
   底色取自 --oas-sidebar-avatar-color 的 18% 淡底 + 55% 色环；文字恒用主题字色——
   任意宿主色直铺作文字底会低对比（亮蓝上白字），刻意不那样做。 */
.item-avatar {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 18px;
  block-size: 18px;
  border-radius: 50%;
  overflow: hidden;
  box-sizing: border-box;
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  user-select: none;
  background: color-mix(
    in srgb,
    var(--oas-sidebar-avatar-color, var(--oas-color-primary)) 18%,
    var(--oas-color-bg-elevated)
  );
  color: var(--oas-color-text-primary);
  box-shadow: inset 0 0 0 1px
    color-mix(in srgb, var(--oas-sidebar-avatar-color, var(--oas-color-primary)) 55%, transparent);
}
.item-avatar-img {
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
}
/* 组标题：弱化小标题，纯展示不可点；折叠态隐藏（同 .item .label） */
.group-title {
  padding: var(--oas-space-2, 8px) var(--oas-space-3, 12px) var(--oas-space-1, 4px);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs, 12px);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
:host(:not([data-mobile])[collapsed]) .group-title {
  display: none;
}
/* 徽标：项右侧小圆角计数（色值走 --oas-sidebar-badge-* 开口，默认主色浅调） */
.item-badge {
  flex-shrink: 0;
  margin-inline-start: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  box-sizing: border-box;
  padding: 0 var(--oas-space-1, 4px);
  border-radius: 9px;
  background: var(--oas-sidebar-badge-bg, color-mix(in srgb, var(--oas-color-primary) 14%, transparent));
  color: var(--oas-sidebar-badge-color, var(--oas-color-primary-text));
  font-size: var(--oas-font-size-xs, 12px);
  line-height: 18px;
  white-space: nowrap;
}
/* 嵌套父项：展开箭头（展开时旋转） */
.chevron {
  flex-shrink: 0;
  margin-inline-start: auto;
  display: inline-flex;
  color: var(--oas-color-text-secondary);
  transition: transform var(--oas-transition-fast, 120ms) var(--oas-ease-out);
}
.item[aria-expanded='true'] .chevron {
  transform: rotate(90deg);
}
.item-badge + .chevron {
  margin-inline-start: var(--oas-space-2, 8px);
}
/* 嵌套子菜单容器：缩进 + 左侧引导线（类名 .submenu 与嵌套按钮 .item.sub 区分，避免样式串扰）。
   展开/收起平滑动画：grid-template-rows 0fr↔1fr 过渡（免 JS 测量），visibility 联动
   （收起时出渲染树/无障碍树/防聚焦——替代 display:none 的语义兜底，但可过渡） */
.submenu {
  display: grid;
  grid-template-rows: 0fr;
  visibility: hidden;
  margin-inline-start: calc(var(--oas-control-height-md, 32px) / 2 + var(--oas-space-3, 12px));
  /* 缩进收敛（实测评估）：容器 padding 12→6，配合子项图标占位 24→18，
     子项 label 距引导线 61→49px——无图标子项不再显空肥，层级仍清晰 */
  padding-inline-start: var(--oas-space-1_5, 6px);
  /* 引导线对比度：text-primary 12% 混色（亮暗双主题自适应） */
  border-inline-start: 1px solid color-mix(in srgb, var(--oas-color-text-primary) 12%, transparent);
  transition:
    grid-template-rows var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s linear var(--oas-transition-base, 180ms);
}
.submenu:not([hidden]) {
  grid-template-rows: 1fr;
  visibility: visible;
  transition:
    grid-template-rows var(--oas-transition-base, 180ms) var(--oas-ease-out, cubic-bezier(0.2, 0, 0.2, 1)),
    visibility 0s;
}
.submenu-inner {
  overflow: hidden;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1, 4px);
}
@media (prefers-reduced-motion: reduce) {
  .submenu,
  .submenu:not([hidden]) {
    transition: none;
  }
}
/* 父项与子树容器：btn 与 submenu 之间留呼吸——无 gap 时父项底色（active/child-selected）
   与子项 hover 底色上下贴死「黏在一起」（实测观感） */
.item-block {
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1, 4px);
}
/* ===== 折叠图标条态的子菜单 flyout（collapsed × 树形 children）=====
   父项不是页面（点击开合面板），子项才是导航目标；面板 fixed 定位、定位引擎锚定父项
   inline-end（RTL 镜像到左）、碰撞避让。hover 延迟开合 + Esc/外部点击关闭。 */
.flyout {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040));
  min-width: 180px;
  max-width: 260px;
  background: var(--oas-color-bg-elevated);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-lg);
  padding: var(--oas-space-1);
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-1, 4px);
  max-height: 70vh;
  overflow-y: auto;
}
.flyout[hidden] {
  display: none;
}
/* flyout 内子项占满宽度（视觉对齐弹层惯例）；折叠态 .item 布局规则
   （:host(:not([data-mobile])[collapsed]) .item，0,4,0）会误伤 flyout 内子项——
   选择器带完整 :host 前缀（0,5,0）压过折叠态规则 */
:host(:not([data-mobile])[collapsed]) .flyout .item {
  width: 100%;
  justify-content: flex-start;
  height: var(--oas-control-height-md);
  padding: 0 var(--oas-space-2);
}
:host(:not([data-mobile])[collapsed]) .flyout .item .label {
  display: inline;
}
:host(:not([data-mobile])[collapsed]) .flyout .item .label.label-custom {
  display: flex;
}
@media (prefers-reduced-motion: reduce) {
  .flyout {
    transition: none;
  }
}
.item.sub .icon {
  width: 18px;
}
/* 项操作按钮：默认隐藏，悬停/聚焦项时出现 */
.item-actions {
  flex-shrink: 0;
  margin-inline-start: auto;
  display: none;
  align-items: center;
  gap: var(--oas-space-1, 4px);
}
.item:hover .item-actions,
.item:focus-within .item-actions {
  display: inline-flex;
}
.item-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: var(--oas-radius-sm, 4px);
  background: none;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  font-size: var(--oas-font-size-sm, 13px);
  font-family: inherit;
}
.item-action:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
/* 分隔线 */
.divider {
  height: 1px;
  margin: var(--oas-space-2, 8px) var(--oas-space-3, 12px);
  background: var(--oas-color-border);
}
/* 边缘拖拽条（resizable）：贴宿主右缘，桌面态显示；折叠/移动态隐藏 */
[part='rail'] {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  width: 6px;
  margin-inline-end: -3px;
  cursor: col-resize;
  touch-action: none;
  z-index: 1;
}
/* WCAG 2.5.8 目标尺寸（Minimum）：rail 6px 宽 → 命中宽 ≥24（::before 透明热区，视觉零变化；
   与 splitter 分隔条同款——rail 是 splitter 同族交互，命中宽不能差异对待） */
[part='rail']::before {
  content: '';
  position: absolute;
  inset-block: 0;
  /* WCAG 2.5.8 目标尺寸（审计收口）：把手 6px（右缘随 -3px margin 伸出宿主）→
   * 命中区 ≥24 且全部落在宿主盒内真实可达：定向向宿主内侧扩 21px（补偿 3px 伸出，
   * 21 + 3 宿主内 + 6 把手 = 24 有效命中；外侧贴宿主边缘不扩——RTL 逻辑属性自动镜像） */
  inset-inline-start: -21px;
  inset-inline-end: 0;
}
[part='rail']::after {
  content: '';
  position: absolute;
  inset-block: 0;
  inset-inline-start: 2px;
  width: 2px;
  background: transparent;
  border-radius: 2px;
  transition: background var(--oas-transition-fast, 120ms) var(--oas-ease-out);
}
[part='rail']:hover::after,
[part='rail']:focus-visible::after,
:host([data-resizing]) [part='rail']::after {
  background: var(--oas-color-primary);
}
:host(:not([data-mobile])[collapsed]) [part='rail'],
:host([data-mobile]) [part='rail'] {
  display: none;
}
:host {
  position: relative;
}
:host([data-resizing]) {
  user-select: none;
  transition: none;
}
/* 骨架屏：loading 态脉冲骨架行（与宿主 bg-hover 底色区分开，用主文字色低透明度混色） */
.skeleton {
  height: var(--oas-control-height-lg, 40px);
  border-radius: var(--oas-radius-md, 6px);
  background: color-mix(in srgb, var(--oas-color-text-primary) 9%, transparent);
  animation: oas-sidebar-pulse 1.2s var(--oas-ease-out, ease-in-out) infinite;
}
@keyframes oas-sidebar-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}
/* expand-on-hover：折叠图标条悬停临时展开（视觉态，不改 collapsed 受控）。
   data-flyout-open：flyout 开态宿主标记——指针移入 portal 面板后宿主不再 :hover，
   无此状态则侧栏收回 64px、面板悬空在原展开位；规则与 :hover 完全同构 */
:host(:not([data-mobile])[collapsed][expand-on-hover]:hover),
:host(:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) {
  width: var(--oas-sidebar-width, 220px);
  position: relative;
  z-index: calc(var(--oas-z-dropdown, 1000) + 1);
  /* 方向性投影：投影侧随停靠侧（placement 物理语义） */
  box-shadow: 4px 0 16px rgba(0, 0, 0, 0.12);
}
:host([data-rtl]:not([data-mobile])[collapsed][expand-on-hover]:hover),
:host([data-rtl]:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) {
  /* 方向性投影：投影侧随停靠侧（placement 物理语义） */
  box-shadow: -4px 0 16px rgba(0, 0, 0, 0.12);
}
:host(:not([data-mobile])[collapsed][expand-on-hover]:hover) .item .label,
:host(:not([data-mobile])[collapsed][expand-on-hover]:hover) .group-title,
:host(:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) .item .label,
:host(:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) .group-title {
  display: inline;
}
:host(:not([data-mobile])[collapsed][expand-on-hover]:hover) .group-title,
:host(:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) .group-title {
  display: block;
}
:host(:not([data-mobile])[collapsed][expand-on-hover]:hover) .item,
:host(:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) .item {
  justify-content: flex-start;
  padding-inline: var(--oas-space-3, 12px);
}
:host(:not([data-mobile])[collapsed][expand-on-hover]:hover) .item[hidden],
:host(:not([data-mobile])[collapsed][expand-on-hover][data-flyout-open]) .item[hidden] {
  display: flex;
}
/* side=right：移动抽屉从行内末端滑入、触发按钮在行内末端（逻辑映射，RTL 自动换边） */
:host([data-mobile][side='right']) .panel {
  inset-inline-start: auto;
  inset-inline-end: 0;
  transform: translateX(100%);
  /* 方向性投影：投影侧随停靠侧（placement 物理语义） */
  box-shadow: -4px 0 16px rgba(0, 0, 0, 0.12);
}
:host([data-mobile][side='right']) .panel.drawer-open {
  transform: translateX(0);
}
:host([data-mobile][side='right']) [part='trigger'] {
  inset-inline-start: auto;
  inset-inline-end: var(--oas-space-4, 16px);
}
/* side=right + RTL：抽屉贴视觉左缘，关闭态藏到左外 */
:host([data-mobile][side='right'][data-rtl]) .panel {
  transform: translateX(-100%);
  /* 方向性投影：投影侧随停靠侧（placement 物理语义） */
  box-shadow: 4px 0 16px rgba(0, 0, 0, 0.12);
}
:host([data-mobile][side='right'][data-rtl]) .panel.drawer-open {
  transform: translateX(0);
}
/* variant=floating：悬浮形态（外边距 + 圆角 + 阴影） */
:host([variant='floating']) {
  margin: var(--oas-space-3, 12px);
  height: calc(100% - var(--oas-space-3, 12px) * 2);
  border-radius: var(--oas-radius-lg, 10px);
  background: var(--oas-sidebar-bg, var(--oas-color-bg));
  box-shadow: var(--oas-shadow-md);
  overflow: hidden;
}
/* variant=inset：内嵌形态（外边距 + 圆角 + 背景对比） */
:host([variant='inset']) {
  margin: var(--oas-space-3, 12px);
  height: calc(100% - var(--oas-space-3, 12px) * 2);
  border-radius: var(--oas-radius-lg, 10px);
  background: var(--oas-sidebar-bg, var(--oas-color-bg-hover));
  overflow: hidden;
}
:host([variant='floating']) aside,
:host([variant='inset']) aside {
  border-radius: inherit;
}
/* 折叠切换按钮 */
[part='toggle'] {
  flex-shrink: 0;
  height: var(--oas-control-height-lg, 40px);
  border: none;
  border-top: 1px solid var(--oas-color-border);
  background: none;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  font-size: var(--oas-font-size-sm, 13px);
  font-family: inherit;
}
[part='toggle']:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
}
/* 移动端抽屉触发按钮（固定悬浮，在遮罩层级之下） */
[part='trigger'] {
  position: fixed;
  top: var(--oas-space-4, 16px);
  inset-inline-start: var(--oas-space-4, 16px);
  width: var(--oas-control-height-lg, 40px);
  height: var(--oas-control-height-lg, 40px);
  border: none;
  border-radius: var(--oas-radius-md, 6px);
  background: var(--oas-color-bg-elevated);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-lg, 16px);
  font-family: inherit;
  cursor: pointer;
  box-shadow: var(--oas-shadow-sm);
  z-index: calc(calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040)) - 1);
}
[part='trigger']:hover {
  background: var(--oas-color-bg-hover);
}
@media (prefers-reduced-motion: reduce) {
  :host,
  .panel,
  .mask {
    transition: none;
  }
}
/* ===== 粗指针触控目标 xl 档 48px（移动端基线；细指针桌面保持 lg 档不变；.item.sub 子项同类名一并覆盖） ===== */
@media (pointer: coarse) {
  .item {
    min-height: var(--oas-control-height-xl, 48px);
  }
}
/* 强对比模式下 background 被 UA 剥掉（实测透明）→ 拖拽指示条不可见；以系统色实线 outline 代替
   （outline 不参与布局，指示条位置/宽度与常模一致；对齐 splitter 的既有兜底口径） */
@media (forced-colors: active) {
  [part='rail']::after {
    outline: 1px solid;
    outline-offset: -1px;
  }
}
`

/**
 * 门户宿主守卫块：mountOverlayPortal 会把传入的 STYLE 原样注入门户宿主（body 级 div）的
 * shadow，STYLE 头部的 :host 几何/底色规则（width 220px / [collapsed] 64px、height 100%、
 * 侧栏底色、width 过渡）随之命中宿主——宿主 inline 是 fixed inset:0，LTR 下 left+width
 * 过约束忽略 right，宿主被压成侧栏宽的底色条钉在视口左缘（用户侧观感：左缘多出一条
 * 「滚动条」状色条）。面板自身 position:fixed，定位与宿主几何无关，守卫只重置 :host
 * 自身属性；:host(...) 前缀的后代规则（如折叠态 .flyout .item 布局）不受影响。
 * 几何/底色归 overlay-portal 的 PORTAL_HOST_CSS inline 盒模型管。
 * 前提：三个会话的 mirrorHostAttrs 只含 collapsed/data-mobile/data-rtl/side，对应
 * :host(...) 规则以后代选择器为主、无额外宿主几何——守卫未覆盖的属性（position/
 * overflow/border 等）当前无泄漏源。未来若给会话新增镜像 variant/expand-on-hover 等
 * 带 :host(...) 宿主几何规则的属性，其规则会静默命中宿主泄漏，须同步扩展守卫块。
 */
const PORTAL_HOST_GUARD = `
:host {
  display: block !important;
  width: auto !important;
  height: auto !important;
  min-width: 0 !important;
  background: none !important;
  transition: none !important;
}
`

/**
 * oas-sidebar —— 与 layout/sider 对齐的可折叠侧栏。
 *
 * 属性（kebab-case）：
 * - `collapsed`：受控折叠，收窄为图标条（无 icon 的菜单项隐藏）
 * - `accordion`：手风琴互斥展开（同级只留一个展开的子菜单）
 * - `items`：菜单 JSON `[{label, value, icon?, iconColor?, group?, badge?, children?, actions?}]`，支持分隔项
 * - `active`：当前激活菜单项 value（受控，外部赋值/点击均可驱动高亮迁移与重绘）
 * - `width`：展开宽度，默认走 `--oas-sidebar-width` token
 * - `mobile-breakpoint`：移动端断点（px，默认 768），窄于此视口时变覆盖式抽屉
 * - `drawer-open`：移动端抽屉态（受控，Esc/遮罩点击自动移除）
 * - `hide-toggle`：隐藏底部折叠按钮
 * - `loading`：骨架加载态，值为骨架行数（默认 4）
 * - `expand-on-hover`：折叠图标条悬停时临时展开（视觉态，不改 collapsed 受控值）
 * - `shortcut`：启用 Ctrl/Cmd+B 折叠切换快捷键
 * - `side`：停靠侧 left（默认）/ right
 * - `variant`：形态 sidebar（默认，通栏）/ floating（悬浮圆角投影）/ inset（内嵌圆角边框）
 * - `resizable`：右/左边缘拖拽调宽（折叠态禁用）
 * - `resize-min` / `resize-max`：拖拽宽度上下限（px，默认 160 / 480）
 * - `portal`：浮层挂载（缺省 on）——移动抽屉与折叠 flyout 打开时移入 body 级 portal 宿主，
 *   规避 transform / filter / backdrop-filter / contain 祖先改写 fixed 包含块（组件互相嵌套
 *   即可触发）；`off` 回退原位。主题变量/继承排版上下文经设施转发，原位还原保结构不变
 *
 * 事件：
 * - `oas-collapse`：detail `{ collapsed }`，折叠切换时派发（含快捷键）
 * - `oas-select`：detail `{ value, label, group? }`，选中菜单项时派发（受控迁移同时派发；group 供宿主按组写回 active-by-group）
 * - `oas-action`：detail `{ value, action, label }`，菜单项操作按钮点击时派发
 * - `oas-resize`：detail `{ width }`，拖拽松手 / 复位微调结束时派发
 * - `oas-reorder`：键盘重排（Alt+↑/↓ 逐条交换）派发，detail `{ index, from, to, key? }`
 *   （from/to 为同级数组内位次，index 为移动后新位次与 to 同值，key 为项 value）
 * - `oas-change`：键盘重排落定后派发，detail `{ value }`——value 为新序（SidebarEntry[] 副本）
 *
 * 键盘重排：焦点项 Alt+ArrowUp/ArrowDown 与同级相邻项交换位置，焦点跟随被移项（防失焦），
 * 项按钮声明 `aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"`。disabled 项为墙；分隔线与
 * 组界（相邻项 group 不同）同为墙；flyout 内子项不重排（面板重建即关，焦点无处跟随）。
 * Up/Down 为纵向语义，RTL 不影响。
 *
 * 移动端抽屉：遮罩 + 点击外部/关闭按钮/Esc 收起；断点回桌面自动关抽屉，无孤儿浮层。
 *
 * 折叠 flyout 键盘：Enter/Space/ArrowDown 在父项上打开面板并把焦点送入首项（portal 态
 * 面板不在自然 Tab 序内），↑/↓/Home/End 在面板内移动焦点，Esc 关闭回焦父项。flyout 开态
 * 期间宿主带 `data-flyout-open` 状态属性（expand-on-hover 悬停展开规则以它维持展开，
 * 指针移入 portal 面板后侧栏不收回）。
 */
export class OASSidebar extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'collapsed',
      'accordion',
      'items',
      'width',
      'mobile-breakpoint',
      'active',
      'active-by-group',
      'drawer-open',
      'hide-toggle',
      'loading',
      'expand-on-hover',
      'shortcut',
      'side',
      'variant',
      'resizable',
      'resize-min',
      'resize-max',
      'portal',
    ]
  }

  private _items: SidebarEntry[] = []

  /** Vue/React 会把 items 识别为实例属性走 property 赋值；setter 反射到 attribute 统一解析链路 */
  get items(): SidebarEntry[] {
    return this._items
  }
  set items(value: SidebarEntry[] | string) {
    this.setAttribute('items', typeof value === 'string' ? value : JSON.stringify(value))
  }

  private _renderLabel: SidebarLabelRenderer | null = null

  /**
   * 自定义行内容：property 函数通道（不可序列化，不进 attribute/SSR；SSR 回退 label）
   * @apiProperty
   */
  get renderLabel(): SidebarLabelRenderer | null {
    return this._renderLabel
  }
  set renderLabel(fn: SidebarLabelRenderer | null) {
    const next = typeof fn === 'function' ? fn : null
    if (next === this._renderLabel) return
    this._renderLabel = next
    if (this.isConnected) this.update()
  }
  private mq: MediaQueryList | null = null
  /** 展开的嵌套父项 value 集合（父项点击切换） */
  private expanded = new Set<string>()
  /** 嵌套父项含激活子项时自动展开（记录已自动展开的，避免渲染循环反复重置用户手动操作） */
  private autoExpanded = new Set<string>()
  /** 子元素通道观察器：light DOM 里 oas-sidebar-item/divider 增删或属性/文本变化 → 重解析渲染 */
  private childObserver: MutationObserver | null = null
  /** 上一次 update 的移动抽屉展开态（打开入焦/关闭回焦的边沿判定） */
  private drawerPrevOpen = false
  /** 抽屉打开前的焦点元素（关闭时归还；取自 shadow.activeElement 才能拿到内部触发钮） */
  private drawerReturnFocus: HTMLElement | null = null
  /** 共享 Esc 层释放句柄（移动抽屉打开时压栈） */
  private releaseEscapeLayer: (() => void) | null = null
  /** 抽屉 dialog 可访问名称是否由本组件写入（关闭时只清除自己写的） */
  private appliedDrawerLabel = false
  /** 移动抽屉 portal 会话：drawer-open 期间遮罩+面板整层移入 body 级宿主（off 回退原位） */
  private drawerPortal: OverlayPortalSession | null = null
  /** 折叠 flyout portal 会话：单开互斥，与 flyoutOpen 同生命周期（off 回退原位） */
  private flyoutPortal: OverlayPortalSession | null = null
  /**
   * 移动触发钮 portal 会话：触发钮与抽屉面板同为 fixed 定位，捕获祖先（transform / contain
   * 等改写 fixed 包含块）会一并命中入口按钮——抽屉经 portal 逃逸后触发钮仍被捕获（错位/被裁），
   * 打开入口失联。独立轻量会话且 data-mobile 期间常驻（关闭抽屉不销毁——关闭态触发钮同样需要
   * 逃逸），仅切桌面 / portal="off" / 断连时拆解还原。
   */
  private triggerPortal: OverlayPortalSession | null = null
  /**
   * 跨 shadow 搬移焦点保全快照：抽屉面板/触发钮正处于聚焦态时搬回或搬入宿主 shadow，
   * 浏览器会把焦点丢到 body（真浏览器与 happy-dom 一致实测）——会话拆解/新建前记录
   * 深焦点，搬移完成后若焦点确已丢失且目标仍连接则补焦（restoreReparentedFocus）。
   */
  private reparentFocusKeeper: HTMLElement | null = null
  /**
   * 本轮 update 的深焦点快照源：同拍双会话（触发钮+抽屉）路径下，第一个搬移就会把焦点丢到
   * body——各搬移点各自现读会读到 body、快照失效。统一在 update() 会话同步入口读一次，
   * 供本轮全部搬移点共用（restoreDrawerFocus 归还焦点之后、会话同步之前；断连时清除）。
   */
  private reparentFocusSnapshot: HTMLElement | null = null

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 抽屉层内后代查询（双位置）：原位在组件 shadow；portal 态面板/遮罩在宿主 shadow
   * （对齐 select/backdrop 先例——面板搬移后组件内 shadow 作用域查询落空）。
   */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.drawerPortal?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  /** 跨位置集合查询：组件 shadow + 抽屉层宿主 + flyout 宿主（节点同一时刻只在其一，不重复计数） */
  private overlayQueryAll<T extends Element = Element>(selector: string): T[] {
    const out = [...this.shadow.querySelectorAll<T>(selector)]
    for (const root of [this.drawerPortal?.host.shadowRoot, this.flyoutPortal?.host.shadowRoot]) {
      if (root) out.push(...root.querySelectorAll<T>(selector))
    }
    return out
  }

  /** 触发钮跨位置查询（双位置）：portal 态在触发钮宿主 shadow，原位在组件 shadow */
  private triggerQuery<T extends HTMLElement = HTMLElement>(): T | null {
    return (
      this.shadow.querySelector<T>('[part="trigger"]') ??
      this.triggerPortal?.host.shadowRoot?.querySelector<T>('[part="trigger"]') ??
      null
    )
  }

  /**
   * 深层活动元素（portal 感知）：面板搬入宿主后焦点 retarget——从 document.activeElement
   * （焦点所在 shadow 链的顶层宿主）逐层下钻 open shadow 取真实焦点（Tab 陷阱位次/打开
   * 入焦幂等判定/键盘导航位次的前提，否则「焦点在面板内」被误判为「焦点在面板外」，
   * ↑/↓ 会永远卡在首/末项）。不先读组件 shadow.activeElement：焦点在其它 shadow 树
   * （portal 宿主 / slotted 自定义元素内部）时跨树查询会直接抛错。
   */
  private deepActiveElement(): HTMLElement | null {
    let active = this.ownerDocument.activeElement as HTMLElement | null
    for (let depth = 0; active?.isConnected && (active as HTMLElement).shadowRoot && depth < 8; depth++) {
      const inner = (active as HTMLElement).shadowRoot!.activeElement as HTMLElement | null
      if (!inner || inner === active) break
      active = inner
    }
    return active
  }

  /**
   * 移动触发钮 portal 会话同步：data-mobile 生效且 portal 开启且组件根为 document 且非 SSR
   * 且连接中时，把 `[part='trigger']` 移入 body 级轻量宿主（独立会话，不复用抽屉会话的层
   * 容器——关闭抽屉须回收抽屉宿主，而关闭态触发钮仍需逃逸捕获祖先，故仅切桌面 /
   * portal="off" / 断连时拆解还原）。
   *
   * 会话同步先于抽屉会话（update 调用序即层序前提）：触发钮宿主先挂，后挂的抽屉宿主经
   * mountOverlayPortal 的层级协调（maxZ+1）抬升到触发钮宿主之上，遮罩/面板整层盖住触发钮
   * （打开态不可误点）；computed z-index 解析不出的环境（happy-dom）由挂载 DOM 序兜底
   * （后挂者后绘）。复用判定按「触发钮是否仍驻留宿主 shadow」：渲染路径重建 shadow 后
   * 旧钮脱挂、新钮已在组件 shadow，此时先摘旧钮再拆会话重挂——destroy 的原位还原不会
   * 产生第二颗触发钮。
   *
   * 嵌套 shadow 宿主（getRootNode 非 document）保守不迁移：触发钮保持原位（抽屉 portal
   * 不受影响）；此类宿主的捕获场景留待按需扩展。
   */
  private syncTriggerPortal(): void {
    const want =
      this.hasAttribute('data-mobile') &&
      this.portalOn() &&
      this.isConnected &&
      !isSsrRuntime() &&
      this.getRootNode() === document
    if (!want) {
      this.destroyTriggerPortal()
      return
    }
    if (this.triggerPortal) {
      const hostTrigger = this.triggerPortal.host.shadowRoot?.querySelector<HTMLElement>('[part="trigger"]') ?? null
      const shadowTrigger = this.shadow.querySelector<HTMLElement>('[part="trigger"]')
      if (hostTrigger && !shadowTrigger) {
        // 健康复用：触发钮仍驻留宿主 shadow，仅重镜像状态属性 + 刷新变量转发
        this.triggerPortal.forwardVars()
        return
      }
      // 会话失配（渲染路径重建 shadow / 外力还原）：旧钮仍在宿主内而组件 shadow 已有新钮时
      // 先摘旧钮，防 destroy 原位还原出第二颗触发钮；随后拆会话按现势重挂
      hostTrigger?.remove()
      this.destroyTriggerPortal()
    }
    const trigger = this.shadow.querySelector<HTMLElement>('[part="trigger"]')
    if (!trigger) return
    // 搬入宿主前焦点在触发钮 → 记快照：搬入丢焦后补焦到宿主内的触发钮（portal="on" 热切链路）。
    // 快照源用 update 入口的统一快照（同拍双会话首个搬移丢焦后现读失效）
    const deepBefore = this.reparentFocusSnapshot ?? this.deepActiveElement()
    if (deepBefore === trigger) this.reparentFocusKeeper = trigger
    const session = mountOverlayPortal({
      component: 'sidebar-trigger',
      // STYLE 末尾拼门户宿主守卫：防止组件 :host 规则命中宿主（几何/底色虽被 :host([data-mobile])
      // 重置，但 width 过渡仍漏在宿主上；与 drawer/flyout 会话同模式，完整闭合裸 STYLE 面）
      style: STYLE + PORTAL_HOST_GUARD,
      panel: trigger,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040))',
      // 触发钮定位规则以 :host([data-mobile])（显示）与 :host([data-mobile][side='right'])
      // （贴行内末端）为前提——状态属性镜像到宿主 div；RTL 物理换边随 inheritContext 的
      // direction 转发生效（inset-inline-* 逻辑属性自动镜像）
      mirrorHostAttrs: ['data-mobile', 'side'],
      inheritContext: true,
    })
    if (!session) {
      this.reparentFocusKeeper = null
      return
    }
    this.triggerPortal = session
    this.restoreReparentedFocus()
  }

  /** 拆解触发钮 portal 会话：触发钮按原位锚点还原回组件 shadow，宿主移除（幂等）；
   *  搬回前焦点在触发钮上时经快照补焦（热切换 portal 的焦点连续性） */
  private destroyTriggerPortal(): void {
    const session = this.triggerPortal
    this.triggerPortal = null
    if (session) {
      const hostTrigger = session.host.shadowRoot?.querySelector<HTMLElement>('[part="trigger"]')
      const deep = this.reparentFocusSnapshot ?? this.deepActiveElement()
      if (hostTrigger && deep === hostTrigger) this.reparentFocusKeeper = deep
    }
    session?.destroy()
    this.restoreReparentedFocus()
  }

  /** 焦点是否已丢到 body/documentElement（跨 shadow 搬移丢焦标志；焦点未丢则不抢焦） */
  private focusDroppedToBody(): boolean {
    const doc = this.ownerDocument
    const active = doc.activeElement
    return active === null || active === doc.body || active === doc.documentElement
  }

  /**
   * 搬移后焦点恢复（一次性消费快照）：焦点确已丢到 body 且快照目标仍连接时补焦回目标；
   * 目标此刻不可聚焦（hidden/disabled——如切桌面后触发钮隐藏、focus 无效）时回落面板
   * 关闭钮（打开态抽屉内恒可见），关闭钮也不可用则不抢焦（焦点保持 body 与既有行为一致）。
   */
  private restoreReparentedFocus(): void {
    const keeper = this.reparentFocusKeeper
    this.reparentFocusKeeper = null
    if (!keeper || !keeper.isConnected) return
    if (!this.focusDroppedToBody()) return
    keeper.focus({ preventScroll: true })
    if (this.focusDroppedToBody()) {
      const close = this.panelQuery<HTMLElement>('[part="close"]')
      if (close && !close.hidden) close.focus({ preventScroll: true })
    }
  }

  /**
   * 移动抽屉 portal 会话同步（dropdown/contextmenu 先例：会话同步先行——开→整层落位宿主后
   * 再聚焦/播过渡；关→还原原位后再落关闭态，关闭过渡在组件 shadow 原位播完）。
   *
   * 遮罩与面板同开同关，用单会话包一层容器（`.drawer-layer`）：宿主 z 名义 overlay 档，
   * 内部遮罩 z-1 / 面板 z overlay 的既有相对序原样保留；`data-mobile` / `data-rtl` / `side`
   * 经宿主状态镜像落在宿主 div 上（面板的 side/RTL 定位与 transition 状态镜像的前提）。
   * 层容器按需创建、关闭即拆解还原——关闭态结构与 template 严格一致（SSR/DSD 无偏差）。
   */
  private syncDrawerPortal(drawerOpen: boolean): void {
    const want = drawerOpen && this.portalOn()
    if (!want) {
      this.destroyDrawerPortal()
      return
    }
    // 拒挂场景（SSR 渲染段 / 断连瞬间）不建层容器直接返回：挂载必被拒，先建的层容器只会
    // 残留在组件 shadow（面板脱位到 aside 外），重连水合后还会嵌套出第二层
    if (!this.isConnected || isSsrRuntime()) return
    if (this.drawerPortal) {
      // 会话复用判定按「层容器是否仍在宿主 shadow 内」：渲染路径重建 shadow 后重挂防孤儿宿主
      if (this.drawerPortal.host.shadowRoot?.querySelector('.drawer-layer')) {
        this.drawerPortal.forwardVars()
        // open 期间宿主侧新增的插槽内容补桥接（幂等：已桥接节点原地不动）
        this.drawerPortal.bridgeSlots()
        return
      }
      this.destroyDrawerPortal()
    }
    const panel = this.shadow.querySelector<HTMLElement>('.panel')
    const mask = this.shadow.querySelector<HTMLElement>('.mask')
    if (!panel || !mask) return
    const layer = document.createElement('div')
    layer.className = 'drawer-layer'
    layer.append(mask, panel)
    this.shadow.appendChild(layer)
    // 面板搬入宿主前焦点在面板内（重挂链路）→ 记快照：搬入丢焦后补焦（不抢外部焦点）。
    // 快照源用 update 入口的统一快照（同拍双会话首个搬移丢焦后现读失效）
    const deepBeforeMount = this.reparentFocusSnapshot ?? this.deepActiveElement()
    if (deepBeforeMount && layer.contains(deepBeforeMount)) this.reparentFocusKeeper = deepBeforeMount
    const session = mountOverlayPortal({
      component: 'sidebar-drawer',
      // STYLE 末尾拼门户宿主守卫：防止组件 :host 几何/底色规则命中宿主（左缘色条根因）
      style: STYLE + PORTAL_HOST_GUARD,
      panel: layer,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040))',
      mirrorHostAttrs: ['data-mobile', 'data-rtl', 'side'],
      inheritContext: true,
      // slot 桥接：面板搬入宿主 shadow 后 header/默认/footer 三个 <slot> 的投影前提是
      // light 内容同在宿主 light DOM——不桥接则抽屉 header/正文/页脚全黑洞。trigger/toggle/
      // rail 均在 shadow 内，light 子节点全属 panel 插槽内容或子元素通道数据载体
      // （载体自身 display:none 不渲染，搬移无视觉副作用）
      slotSelector: ':scope > *',
      // 桥接后 slot 节点的后续增删发生在宿主侧（子元素通道观察器只看组件 light DOM，
      // 收不到）——宿主变化回灌 update 重解析，子元素通道增删不失聪。
      // 属性通知走数据属性白名单（与 childObserver 同一份）：载体高频 style 写入等
      // 无关属性不逐帧触发全量重建
      onHostMutation: () => this.update(),
      hostAttributeFilter: CHILD_ATTR_FILTER,
    })
    if (!session) {
      // SSR 渲染段 / 断连瞬间的打开请求：层容器立即拆解还原，不留结构性偏差
      this.reparentFocusKeeper = null
      this.destroyDrawerPortal()
      return
    }
    this.drawerPortal = session
    this.restoreReparentedFocus()
  }

  /**
   * 拆解抽屉 portal 会话：会话还原层容器（含遮罩+面板）回组件 shadow，再把两者拆回模板
   * 原位（panel 回 aside 的 toggle 之前、mask 回 shadow 根末位）并移除空容器——幂等。
   * 无会话可拆时（拒挂路径残留的层容器）同样兜底拆解还原。
   */
  private destroyDrawerPortal(): void {
    const session = this.drawerPortal
    this.drawerPortal = null
    if (session) {
      // 搬回前深焦点在层容器面板内 → 记快照：跨 shadow 搬回后浏览器丢焦到 body，随后补焦
      // （开态热切换 portal="off" 的焦点连续性；正常关闭路径焦点已在 update 早段归还，
      // 快照为空，不影响既有焦点流）。快照源用 update 入口的统一快照——同拍双会话时首个
      // 搬移已丢焦，现读会读到 body 而失效
      const layer = session.host.shadowRoot?.querySelector<HTMLElement>('.drawer-layer')
      const deep = this.reparentFocusSnapshot ?? this.deepActiveElement()
      if (layer && deep && layer.contains(deep)) this.reparentFocusKeeper = deep
    }
    session?.destroy()
    // 双保险兜底：拒挂路径没有会话，但层容器可能已建——同样拆解还原，
    // 防「重连嵌套 2 层 / 面板落到 aside 外」的结构性偏差
    const layer = this.shadow.querySelector<HTMLElement>('.drawer-layer')
    if (layer) {
      const panel = layer.querySelector<HTMLElement>('.panel')
      const mask = layer.querySelector<HTMLElement>('.mask')
      const aside = this.shadow.querySelector<HTMLElement>('aside')
      const toggle = this.shadow.querySelector<HTMLElement>('[part="toggle"]')
      if (panel && aside && toggle) aside.insertBefore(panel, toggle)
      if (mask) this.shadow.appendChild(mask)
      layer.remove()
    }
    this.restoreReparentedFocus()
  }

  /**
   * flyout portal 会话同步：打开态且非 off → 面板移入宿主后再定位（fixed 视口坐标系不变，
   * 先定位后搬移会按旧包含块算坐标）；复用判定按「面板仍在宿主 shadow 内」——每次渲染重建
   * DOM 后旧面板脱挂，判定不命中即拆旧会话重挂（防孤儿宿主）。
   */
  private syncFlyoutPortal(flyout: HTMLElement): void {
    if (!this.portalOn()) return
    if (this.flyoutPortal) {
      if (this.flyoutPortal.host.shadowRoot?.contains(flyout)) {
        this.flyoutPortal.forwardVars()
        return
      }
      this.detachFlyoutPortal()
    }
    const session = mountOverlayPortal({
      component: 'sidebar-flyout',
      // STYLE 末尾拼门户宿主守卫：防止组件 :host 几何/底色规则命中宿主（左缘色条根因）
      style: STYLE + PORTAL_HOST_GUARD,
      panel: flyout,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040))',
      // 折叠态 `.flyout .item` 布局规则以 :host(:not([data-mobile])[collapsed]) 为前提
      mirrorHostAttrs: ['collapsed'],
      inheritContext: true,
    })
    if (!session) return
    this.flyoutPortal = session
    // portal 态 focusout 通道：面板搬入宿主 shadow 后，焦点移出面板的事件经宿主冒泡——
    // 宿主级监听兜住（面板自身监听同在路径上，收口按归属幂等；监听随宿主回收，会话销毁
    // 即失效）
    session.host.addEventListener('focusout', (e) => this.handleFlyoutFocusOut(flyout, e))
  }

  /** flyout 会话回收：面板还原回原父（item-block），宿主移除（幂等） */
  private detachFlyoutPortal(): void {
    this.flyoutPortal?.destroy()
    this.flyoutPortal = null
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <aside part="root">
        <div class="panel" part="panel">
          <div class="head" part="head">
            <slot name="header"></slot>
            <button part="close" type="button" hidden>✕</button>
          </div>
          <nav class="nav" part="nav"></nav>
          <div class="body" part="body"><slot></slot></div>
          <div class="foot" part="foot"><slot name="footer"></slot></div>
        </div>
        <button part="toggle" type="button" aria-expanded="true"></button>
        <div part="rail" role="separator" aria-orientation="vertical" tabindex="0" hidden></div>
      </aside>
      <button part="trigger" type="button" hidden><svg viewBox="0 0 16 16" width="1.25em" height="1.25em" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3 4.5 H13 M3 8 H13 M3 11.5 H13"/></svg></button>
      <div class="mask" part="mask"></div>
    `
  }

  /** 缓存节点引用 + 绑定事件 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.shadow.querySelector('.mask')?.addEventListener('click', () => this.closeDrawer())
    this.shadow.querySelector('[part="close"]')?.addEventListener('click', () => this.closeDrawer())
    // header 槽内容增删 → 重新判定头部是否塌陷（hide-toggle + 空槽）
    this.shadow.querySelector('slot[name="header"]')?.addEventListener('slotchange', () => this.update())
    // footer 槽内容增删 → 空 footer 隐藏（避免 sticky 后底部常驻空白带）
    this.shadow.querySelector('slot[name="footer"]')?.addEventListener('slotchange', () => this.update())
    this.shadow.querySelector('[part="trigger"]')?.addEventListener('click', () => this.openDrawer())
    this.shadow.querySelector('[part="toggle"]')?.addEventListener('click', () => this.toggleCollapsed())

    document.addEventListener('keydown', this.handleDocKeydown)
    this.onCleanup(() => this.releaseDrawerEscape())

    // flyout 外部点击关闭（pointerdown 在 shadow 外落到别处即关）
    document.addEventListener('pointerdown', this.handleDocPointerDown, true)

    // flyout 打开期间页面滚动/缩放：关闭（fixed 定位脱锚，对齐浮层组件 close-on-scroll 惯例）；
    // 组件内部滚动（.nav 滚动 / flyout 自身超长滚动）不关——锚点未位移，仅放行内部滚动源
    window.addEventListener('scroll', this.handleViewportScrollResize, true)
    window.addEventListener('resize', this.handleViewportScrollResize)
    // 全局监听统一由 detachGlobalListeners 幂等摘除（onReconnect 重挂后二次断开同样兜底）
    this.onCleanup(() => this.detachGlobalListeners())

    // 菜单键盘导航：↑/↓ 在可见项间移动焦点（Home/End 跳首末；Enter/Space 走原生 button 激活）
    const nav = this.shadow.querySelector('.nav')
    nav?.addEventListener('keydown', (e) => this.onNavKey(e))

    // 边缘拖拽条（resizable）：pointer 拖拽调宽 + 方向键微调
    const rail = this.shadow.querySelector<HTMLElement>('[part="rail"]')
    rail?.addEventListener('pointerdown', (e) => this.startRailDrag(e))
    rail?.addEventListener('keydown', (e) => this.onRailKey(e))
    this.syncRailAria()

    this.syncMq()
  }

  override disconnectedCallback(): void {
    // 基类 onCleanup 一次性执行后会清空；断开时主动释放抽屉 Esc 层，重连后由 open 边沿重压
    this.releaseDrawerEscape()
    // portal 会话回收（开态 el.remove() 不留孤儿宿主——宿主与 document/window 监听随会话清账；
    // 重连后由 connectedCallback 的 update 首帧按打开边沿重建）
    // 断连路径不做焦点保全（补焦无意义）：清空快照源，destroy 内现读也不会误设 keeper
    this.reparentFocusSnapshot = null
    this.destroyDrawerPortal()
    this.destroyTriggerPortal()
    this.detachFlyoutPortal()
    // flyout 开态同步复位：开态属瞬态 UI（hover/键盘开启），重连后不自动还原；不复位会让
    // 在途 focusout 收口检查链仍以「归属本面板」通过首行校验继续空转重排。data-flyout-open
    // 同步清除，宿主框架读属性不残留。会话序号随断连递增——在途收口链作废，重连后重开
    // 同值面板（data-parent 相同）不被旧链误关
    this.flyoutOpen = null
    this.flyoutSessionSeq++
    this.syncFlyoutOpenAttr()
    // onReconnect 重挂的 document/window/mq 监听不再有 cleanup 兜底，组件自身幂等再摘一次
    this.detachGlobalListeners()
    // open 边沿状态复位：断连期间对 drawer-open 的增删不走 update 的边沿判定；不复位的话重连后
    // 首帧会把「已开」当成「此前已开过」，打开边沿失效 → 不再重新入焦（见 ensureDrawerFocus 注释）
    this.drawerPrevOpen = false
    super.disconnectedCallback()
  }

  /** 幂等摘除全局监听（onCleanup 与 disconnectedCallback 共用；重连后 onReconnect 重挂也不残留） */
  private detachGlobalListeners(): void {
    document.removeEventListener('keydown', this.handleDocKeydown)
    document.removeEventListener('pointerdown', this.handleDocPointerDown, true)
    document.removeEventListener('pointermove', this.onRailDrag)
    document.removeEventListener('pointerup', this.endRailDrag)
    document.removeEventListener('pointercancel', this.endRailDrag)
    window.removeEventListener('scroll', this.handleViewportScrollResize, true)
    window.removeEventListener('resize', this.handleViewportScrollResize)
    this.mq?.removeEventListener('change', this.mqListener)
  }

  /**
   * document keydown：Esc 逐层退出（折叠态 flyout 优先于抽屉关闭）+ ctrl/cmd+b 折叠切换
   * （仅 shortcut 属性开启时，避免默认劫持全局键）。类字段引用：addEventListener 规范
   * 去重 + onReconnect 幂等重挂。
   */
  private handleDocKeydown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      // 折叠态 flyout 优先于抽屉关闭（Esc 逐层退出）；移动抽屉的 Esc 走共享层栈
      if (this.flyoutOpen !== null) {
        this.closeAllFlyouts(true)
        return
      }
    }
    // 移动抽屉打开时最小焦点约束：Tab/Shift+Tab 在面板内循环（焦点从面板外按 Tab 也拉回面板）
    if (e.key === 'Tab' && this.mq?.matches && this.hasAttr('drawer-open')) {
      const focusables = this.drawerFocusables()
      if (focusables.length === 0) return
      // 组合路径首项是嵌套 shadow 中的真实控件；程序派发到 document 时回退深层活动元素
      // （portal 态焦点 retarget 到宿主 div，须下钻宿主 shadow 取真实焦点，否则位次误判）
      const [eventTarget] = e.composedPath()
      const active = eventTarget instanceof HTMLElement ? eventTarget : this.deepActiveElement()
      const idx = active ? focusables.indexOf(active) : -1
      e.preventDefault()
      const next =
        idx < 0
          ? e.shiftKey
            ? focusables.length - 1
            : 0
          : (idx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length
      focusables[next]?.focus()
      return
    }
    if (
      this.hasAttr('shortcut') &&
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      !e.altKey &&
      e.key.toLowerCase() === 'b'
    ) {
      e.preventDefault()
      this.toggleCollapsed()
    }
  }

  /** 面板内可聚焦元素（shadow 树 + slotted light DOM；按 DOM 顺序，排除 hidden/disabled/inert） */
  private drawerFocusables(): HTMLElement[] {
    const panel = this.panelQuery<HTMLElement>('.panel')
    const out: HTMLElement[] = []
    if (!panel) return out
    const selector =
      'button:not([disabled]):not([hidden]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    const walk = (node: Node): void => {
      if (node instanceof HTMLSlotElement) {
        for (const n of node.assignedNodes({ flatten: true })) walk(n)
        return
      }
      if (node instanceof HTMLElement) {
        if (node.matches(selector) && !node.hasAttribute('inert')) out.push(node)
        if (node.shadowRoot) walk(node.shadowRoot)
        for (const c of node.children) walk(c)
        return
      }
      if (node instanceof ShadowRoot) {
        for (const c of node.children) walk(c)
        return
      }
      for (const c of node.childNodes) walk(c)
    }
    walk(panel)
    return out
  }

  /** 抽屉打开入焦：首个 nav 项优先，空菜单回退关闭钮（均在面板内，保证焦点不落 body） */
  private focusDrawerInitial(): void {
    const firstNav = this.panelQuery<HTMLElement>('.nav button.item, .nav [href], .nav [tabindex="0"]')
    const close = this.panelQuery<HTMLElement>('[part="close"]')
    ;(firstNav ?? close)?.focus({ preventScroll: true })
  }

  /**
   * 打开入焦的幂等保证：浏览器在 click 默认动作里可能把焦点还给被点按钮（触发钮），
   * 同步 focus 之后再补一个微任务检查——焦点仍在面板外才重新入焦（已入焦不重复）。
   */
  private ensureDrawerFocus(): void {
    // 微任务可能在断开连接之后执行（宿主已从文档移除）：shadow.activeElement 在断连态不稳定，
    // 直接跳过——重连后的打开态由 update 的打开边沿重新入焦
    if (!this.isConnected || !this.mq?.matches || !this.hasAttr('drawer-open')) return
    const panel = this.panelQuery<HTMLElement>('.panel')
    const active = this.deepActiveElement()
    // 焦点在 slotted 复合组件（oas-input 等）内部控件上时：深层活动元素是组件 shadow 内的
    // 真实控件（contains 穿不过 shadow 边界），document.activeElement 是组件宿主本身
    // （light DOM 层可判）——两层任一命中「抽屉内」即不抢焦；portal 态宿主链同理
    const insideDrawer = (el: HTMLElement | null): boolean =>
      !!el &&
      (panel?.contains(el) === true ||
        (el !== this && this.contains(el)) ||
        this.drawerPortal?.host.contains(el) === true)
    const shallow = this.ownerDocument.activeElement as HTMLElement | null
    if (insideDrawer(active) || insideDrawer(shallow)) return
    this.focusDrawerInitial()
  }

  /** 抽屉关闭回焦：优先归还打开前焦点，兜底触发钮（必须在设置 aria-hidden 之前调用）。
   *  「打开前焦点」不可归还时（body/documentElement——WebKit 点击按钮不移动焦点，鼠标用户的
   *  焦点从未进过触发器）回落到触发钮：键盘用户按 Esc 关闭后焦点必须停在一个可继续 Tab 的
   *  位置，而不是丢回 body。 */
  private restoreDrawerFocus(): void {
    const target = this.drawerReturnFocus
    this.drawerReturnFocus = null
    // 触发钮跨位置查询（portal 态触发钮在宿主 shadow，回焦目标不丢）
    const trigger = this.triggerQuery<HTMLElement>()
    const restorable = !!target?.isConnected && target !== document.body && target !== document.documentElement
    const next = restorable ? target : trigger
    next?.focus({ preventScroll: true })
  }

  /** 移动抽屉的 Esc 走共享层栈（LIFO：抽屉在 modal 之下时不抢 Esc） */
  private armDrawerEscape(): void {
    if (this.releaseEscapeLayer) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'sidebar-drawer',
      active: () =>
        this.mq?.matches === true && this.hasAttr('drawer-open') && !document.querySelector('oas-modal[visible]'),
      handle: () => {
        this.closeDrawer()
        return true
      },
    })
  }

  private releaseDrawerEscape(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  /** flyout 外部点击关闭（pointerdown 在 shadow 外落到别处即关）——类字段引用（重连幂等重挂） */
  private handleDocPointerDown = (e: PointerEvent): void => {
    if (this.flyoutOpen === null) return
    const path = e.composedPath()
    if (path.includes(this)) return
    // portal 态：面板搬入宿主后事件 retarget 到宿主 div——宿主在路径内即「内部」
    if (this.flyoutPortal && path.includes(this.flyoutPortal.host)) return
    this.closeAllFlyouts(false)
  }

  /** flyout 打开期间页面滚动/缩放关闭——类字段引用（重连幂等重挂）；组件内部滚动不关 */
  private handleViewportScrollResize = (e?: Event): void => {
    if (this.flyoutOpen === null) return
    if (e && e.type === 'scroll') {
      const path = e.composedPath()
      if (path.includes(this)) return
      // portal 态滚动源判定扩宿主：flyout 自身超长滚动发生在宿主 shadow 内（锚点未位移不脱锚）
      if (this.flyoutPortal && path.includes(this.flyoutPortal.host)) return
    }
    this.closeAllFlyouts(false)
  }

  /** 断开重连重绑（core onReconnect 钩子）：document keydown/pointerdown 与 window
      scroll/resize 监听 cleanup 摘除后恢复（类字段引用，重挂不叠）——Esc 退出、
      外点关闭、滚动脱锚关闭与 ctrl/cmd+b 快捷键重连不失效 */
  protected override onReconnect(): void {
    document.addEventListener('keydown', this.handleDocKeydown)
    document.addEventListener('pointerdown', this.handleDocPointerDown, true)
    window.addEventListener('scroll', this.handleViewportScrollResize, true)
    window.addEventListener('resize', this.handleViewportScrollResize)
    // 共享 Esc 层在断开时已释放：抽屉仍处于打开态则重挂（否则重连后 Esc 失效）
    if (this.hasAttr('drawer-open')) this.armDrawerEscape()
    // mq change 监听恢复（cleanup 摘除后 syncMq 的 media 未变 early-return 不会重挂——
    // 直接补挂（mq 实例在断开期未变，change 回调恢复；媒体变化时 update 的 syncMq 会重建）
    this.mq?.addEventListener('change', this.mqListener)
  }

  /** rail 拖拽：以 width 属性为唯一事实源（update 会写入 CSS 变量，不冲突） */
  private railDragging = false
  private railStartX = 0
  private railStartWidth = 0

  private resizeMinPx(): number {
    return Number(this.getAttr('resize-min', '160')) || 160
  }
  private resizeMaxPx(): number {
    return Number(this.getAttr('resize-max', '480')) || 480
  }

  private startRailDrag(e: Event): void {
    const pe = e as PointerEvent
    if (pe.button !== 0 && pe.pointerType !== 'touch') return
    e.preventDefault()
    this.railDragging = true
    this.railStartX = pe.clientX
    this.railStartWidth = this.getBoundingClientRect().width
    this.setAttribute('data-resizing', '')
    document.addEventListener('pointermove', this.onRailDrag)
    document.addEventListener('pointerup', this.endRailDrag, { once: true })
    // 触摸被系统抢占只有 pointercancel：cancel 复用 endRailDrag 收尾（保留当前宽度 + 派发
    // oas-resize），并成对摘除 pointerup 一次性监听
    document.addEventListener('pointercancel', this.endRailDrag)
  }

  private onRailDrag = (e: PointerEvent): void => {
    if (!this.railDragging) return
    // side=right（行内末端）的侧栏向行内起点拖才变宽（delta 取反）；RTL 下 rail 视觉换边，再取反
    const sign = (this.getAttr('side') === 'right' ? -1 : 1) * (isRtl(this) ? -1 : 1)
    const next = this.railStartWidth + sign * (e.clientX - this.railStartX)
    this.setWidthPx(next)
  }

  private endRailDrag = (): void => {
    if (!this.railDragging) return
    this.railDragging = false
    this.removeAttribute('data-resizing')
    document.removeEventListener('pointermove', this.onRailDrag)
    // 成对摘除：cancel 触发时 pointerup 的 once 监听残留摘除
    document.removeEventListener('pointerup', this.endRailDrag)
    document.removeEventListener('pointercancel', this.endRailDrag)
    this.emit('resize', { width: this.currentWidthPx() })
  }

  /** 当前宽度 px（width 属性优先，回落实际盒宽） */
  private currentWidthPx(): number {
    const fromAttr = parseInt(this.getAttr('width', '0'), 10)
    return Number.isFinite(fromAttr) && fromAttr > 0 ? fromAttr : this.getBoundingClientRect().width
  }

  /** 方向键微调宽度（±8px；Home/End 跳最小/最大）；RTL 下 rail 视觉换边，方向语义随之镜像 */
  private onRailKey(e: Event): void {
    const ke = e as KeyboardEvent
    const step = 8
    const sign = (this.getAttr('side') === 'right' ? -1 : 1) * (isRtl(this) ? -1 : 1)
    const cur = this.currentWidthPx()
    if (ke.key === 'ArrowRight') {
      ke.preventDefault()
      this.setWidthPx(cur + sign * step)
    } else if (ke.key === 'ArrowLeft') {
      ke.preventDefault()
      this.setWidthPx(cur - sign * step)
    } else if (ke.key === 'Home') {
      ke.preventDefault()
      this.setWidthPx(this.resizeMinPx())
    } else if (ke.key === 'End') {
      ke.preventDefault()
      this.setWidthPx(this.resizeMaxPx())
    } else {
      return
    }
    this.emit('resize', { width: this.currentWidthPx() })
  }

  private setWidthPx(px: number): void {
    const clamped = Math.round(Math.min(this.resizeMaxPx(), Math.max(this.resizeMinPx(), px)))
    this.setAttribute('width', `${clamped}px`)
    this.syncRailAria(clamped)
  }

  /** 可聚焦 separator 的 aria 值三件套（当前宽度 px），随拖拽/方向键同步 */
  private syncRailAria(value?: number): void {
    const rail = this.shadow.querySelector<HTMLElement>('[part="rail"]')
    if (!rail) return
    const v = value ?? Math.round(this.currentWidthPx())
    rail.setAttribute('aria-valuemin', String(this.resizeMinPx()))
    rail.setAttribute('aria-valuemax', String(this.resizeMaxPx()))
    rail.setAttribute('aria-valuenow', String(v))
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（panel 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.panel')) return false
    this.bind()
    return true
  }

  /** matchMedia 变化：断点穿越时重新判定（抽屉关闭逻辑收敛在 update） */
  private mqListener = (): void => {
    this.update()
  }

  private syncMq(): void {
    const bp = Number(this.getAttr('mobile-breakpoint', String(DEFAULT_BREAKPOINT))) || DEFAULT_BREAKPOINT
    const media = `(max-width: ${bp}px)`
    if (this.mq && this.mq.media === media) return
    this.mq?.removeEventListener('change', this.mqListener)
    this.mq = window.matchMedia?.(media) ?? null
    this.mq?.addEventListener('change', this.mqListener)
  }

  /** 菜单键盘导航：ArrowDown/Up 移动焦点、Home/End 跳首末；Alt+↑/↓ 键盘重排（逐条交换） */
  private onNavKey(e: Event): void {
    const ke = e as KeyboardEvent
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ke.key)) return
    // flyout 内的按键由面板级处理器（onFlyoutKey）接管——原位时 flyout 在 nav 内，
    // 事件两级都会收到，这里让位避免双重位移；portal 态事件根本到不了 nav
    if ((e.target as HTMLElement).closest?.('[part="flyout"]')) return
    // 键盘重排：Alt+↑/↓ 逐条交换（焦点跟随被移项）；不命中重排时落回原焦点导航
    if (ke.altKey && !ke.ctrlKey && !ke.metaKey && !ke.shiftKey) {
      const btn = e
        .composedPath()
        .find((n): n is HTMLElement => n instanceof HTMLElement && n.getAttribute('part') === 'item')
      if (btn?.dataset.value != null && this.moveItemByKeyboard(btn, ke.key === 'ArrowDown' ? 1 : -1)) return
    }
    const items = this.overlayQueryAll<HTMLElement>('.nav [part="item"]').filter(
      (b) => !b.hidden && !b.hasAttribute('disabled'),
    )
    if (!items.length) return
    e.preventDefault()
    // 深层活动元素：portal 态焦点在宿主 shadow 内（retarget 到宿主 div），读组件 shadow
    // 的 activeElement 恒为空 → 位次误判 -1 → ↑/↓ 永远卡在末/首项
    const activeEl = this.deepActiveElement()
    const idx = activeEl ? items.indexOf(activeEl) : -1
    let next = 0
    if (ke.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length
    else if (ke.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length
    else if (ke.key === 'Home') next = 0
    else next = items.length - 1
    items[next]?.focus()
  }

  /** 在 items 模型中定位 value 所在同级数组与位次（嵌套 children 递归） */
  private findSiblingEntries(value: string): { list: SidebarEntry[]; index: number } | null {
    const walk = (entries: SidebarEntry[]): { list: SidebarEntry[]; index: number } | null => {
      const i = entries.findIndex((en) => !('type' in en) && (en as SidebarItem).value === value)
      if (i >= 0) return { list: entries, index: i }
      for (const en of entries) {
        if ('type' in en) continue
        const kids = (en as SidebarItem).children
        if (kids) {
          const found = walk(kids)
          if (found) return found
        }
      }
      return null
    }
    return walk(this._items)
  }

  /** 子元素通道：按同级位次物理交换 light DOM 数据载体元素（update 重解析后渲染新序） */
  private swapChildEntries(value: string, from: number, to: number): void {
    const itemEl = this.queryChildCarriers().find((el) => el.getAttribute('value') === value)
    const container = itemEl?.parentElement
    if (!container) return
    const els = [...container.children].filter(
      (c) => c.tagName === 'OAS-SIDEBAR-ITEM' || c.tagName === 'OAS-SIDEBAR-DIVIDER',
    )
    const a = els[from]
    const b = els[to]
    if (!a || !b) return
    if (from < to) container.insertBefore(a, b.nextSibling)
    else container.insertBefore(a, b)
  }

  /**
   * 键盘重排执行：焦点项与同级相邻项交换位置，焦点跟随被移项（防失焦），
   * 派发 oas-reorder { index, from, to, key } 与 oas-change { value }（新序）。
   *
   * 墙（零位移零事件，返回 false）：首/末边界、disabled 项（自身与相邻目标同禁）、
   * 分隔线相邻、组界（相邻项 group 不同）、flyout 内子项（面板重建即关，焦点无处跟随）。
   * items 属性通道交换后回写 items 属性（受控持久化，新序可追溯）；子元素通道物理交换
   * light DOM 子项。
   */
  private moveItemByKeyboard(btn: HTMLElement, dir: 1 | -1): boolean {
    // flyout 内子项不重排：重绘后 flyout 关闭，焦点目标隐藏
    if (btn.closest('[part="flyout"]')) return false
    const value = btn.dataset.value ?? ''
    const found = this.findSiblingEntries(value)
    if (!found) return false
    const { list, index: from } = found
    const to = from + dir
    if (to < 0 || to >= list.length) return false
    const a = list[from] as SidebarItem
    const b = list[to]!
    // 墙：分隔线相邻、disabled 项（自身与目标同禁）、组界（相邻项 group 不同）
    if ('type' in b) return false
    const bb = b as SidebarItem
    if (a.disabled || bb.disabled) return false
    if ((a.group ?? '') !== (bb.group ?? '')) return false
    // 执行交换：items 属性通道回写 items 属性（受控持久化）；子元素通道物理交换 light DOM 子项
    list[from] = bb
    list[to] = a
    if (this.hasAttribute('items')) {
      this.setAttribute('items', JSON.stringify(this._items))
    } else {
      this.swapChildEntries(value, from, to)
      this.update()
    }
    // 焦点跟随被移项（重绘后按 value 找回按钮；抽屉打开时面板在 portal 宿主 shadow 内）。
    // 按 dataset.value 遍历查找：值含引号/反斜杠时拼属性选择器会抛 SyntaxError，
    // 焦点跟随与 reorder/change 事件全断
    const moved = this.overlayQueryAll<HTMLElement>('[part="item"]').find((b) => b.dataset.value === value)
    moved?.focus()
    this.emit('reorder', { index: to, from, to, key: a.value })
    this.emit('change', { value: list.slice() })
    return true
  }

  /** 具名插槽是否有可感知内容（元素或非空文本；注释/纯空白的 footer 视为空） */
  private hasSlotContent(name: string): boolean {
    const slot = this.panelQuery<HTMLSlotElement>(`slot[name="${name}"]`)
    return (
      slot
        ?.assignedNodes({ flatten: true })
        .some(
          (node) =>
            node.nodeType === 1 /* Element */ ||
            (node.nodeType === 3 /* Text */ && (node.textContent ?? '').trim() !== ''),
        ) ?? false
    )
  }

  protected override update(): void {
    // RTL 书写方向标记（移动抽屉滑入方向/阴影投影/rail 拖拽语义镜像用；见 shared/direction 消费约定）
    this.toggleAttribute('data-rtl', isRtl(this))
    // 子元素通道观察器（重连后重建；items 属性显式时子元素被忽略，观察器空转无副作用）
    this.ensureChildObserver()
    this.syncMq()
    const mobile = this.mq?.matches ?? false
    // 桌面态不允许残留抽屉浮层（防孤儿）
    if (!mobile && this.hasAttr('drawer-open')) this.removeAttribute('drawer-open')
    const drawerOpen = mobile && this.hasAttr('drawer-open')

    if (mobile) this.dataset.mobile = 'true'
    else delete this.dataset.mobile

    const drawerJustOpened = drawerOpen && !this.drawerPrevOpen
    const drawerJustClosed = !drawerOpen && this.drawerPrevOpen
    // 关闭回焦必须在 aria-hidden 落地之前（否则焦点被 aria-hidden 面板吞掉丢到 body）
    if (drawerJustClosed) this.restoreDrawerFocus()
    // width 属性 → 覆盖展开宽度 token。必须先于 portal 会话同步：打开态改宽经复用分支的
    // forwardVars 按组件 computed 解析值刷新宿主，后写会转发旧值、面板宽度停在旧值
    const width = this.getAttr('width')
    if (width) this.style.setProperty('--oas-sidebar-width', width)
    else this.style.removeProperty('--oas-sidebar-width')
    // portal 会话同步先行（dropdown/contextmenu 先例；会话同步在焦点归还之后——关闭回焦目标
    // 是组件 shadow 内的触发钮/打开前元素，不依赖面板位置）：开→遮罩+面板落位宿主后再聚焦/
    // 播进入过渡（先聚焦后搬移会跨 shadow 丢焦点）；关→还原原位后再落关闭态（过渡原位播完）
    // 触发钮会话先于抽屉会话：抽屉宿主后挂，层级协调把它抬到触发钮宿主之上（遮罩/面板
    // 盖住触发钮的前提）；同拍挂载时挂载序即层序，顺序不得对调（同拍路径回归见
    // sidebar-trigger-portal e2e 与 portal 移动触发钮单测的「同拍挂载」组）
    // 跨 shadow 搬移焦点快照统一入口：同拍双会话首个搬移即丢焦，各搬移点现读会失效——
    // 在归还焦点（drawerJustClosed 已早段处理）之后、任何搬移之前读一次供本轮共用
    this.reparentFocusSnapshot = this.deepActiveElement()
    this.syncTriggerPortal()
    this.syncDrawerPortal(drawerOpen)
    // flyout 开态宿主标记（expand-on-hover 展开规则的联动前提）随 update 兜底同步
    this.syncFlyoutOpenAttr()

    const panel = this.panelQuery<HTMLElement>('.panel')
    if (panel) {
      panel.classList.toggle('drawer-open', drawerOpen)
      if (mobile && drawerOpen) {
        // 移动抽屉按模态对话框暴露：role=dialog + aria-modal + 可访问名称（存于面板内）
        panel.setAttribute('role', 'dialog')
        panel.setAttribute('aria-modal', 'true')
        if (!panel.hasAttribute('aria-label') && !panel.hasAttribute('aria-labelledby')) {
          panel.setAttribute('aria-label', this.t('sidebar.nav'))
          this.appliedDrawerLabel = true
        }
        panel.removeAttribute('aria-hidden')
      } else {
        panel.removeAttribute('role')
        panel.removeAttribute('aria-modal')
        if (this.appliedDrawerLabel) {
          panel.removeAttribute('aria-label')
          this.appliedDrawerLabel = false
        }
        // 仅移动端做 aria-hidden（桌面面板常驻可见，不能隐藏）
        if (mobile) panel.setAttribute('aria-hidden', 'true')
        else panel.removeAttribute('aria-hidden')
      }
    }
    this.panelQuery<HTMLElement>('.mask')?.classList.toggle('open', drawerOpen)

    const toggle = this.shadow.querySelector<HTMLElement>('[part="toggle"]')
    const trigger = this.triggerQuery<HTMLElement>()
    const close = this.panelQuery<HTMLElement>('[part="close"]')
    if (toggle) toggle.hidden = mobile || this.hasAttr('hide-toggle')
    if (trigger) trigger.hidden = !mobile
    if (close) close.hidden = !drawerOpen
    // 头部塌陷：hide-toggle 且 header 槽为空时（关闭按钮也隐藏）不留纯占位；
    // 移动抽屉打开时关闭按钮需要容器，保留头部。
    const head = this.panelQuery<HTMLElement>('[part="head"]')
    if (head) head.hidden = this.hasAttr('hide-toggle') && !this.hasSlotContent('header') && !drawerOpen
    // 常驻 footer：空槽时连 padding 一起隐藏，避免 sticky 后底部常驻空白带
    const foot = this.panelQuery<HTMLElement>('[part="foot"]')
    if (foot) foot.hidden = !this.hasSlotContent('footer')

    // 内置文案走 locale registry（setLocale 切换自动重刷 update）
    this.panelQuery<HTMLElement>('.nav')?.setAttribute('aria-label', this.t('sidebar.nav'))
    if (toggle) {
      const collapsed = this.hasAttr('collapsed')
      toggle.setAttribute('aria-expanded', String(!collapsed))
      toggle.setAttribute('aria-label', collapsed ? this.t('sidebar.expand') : this.t('sidebar.toggle'))
      // 箭头语义 = 折叠图标条的展开方向（视觉）：RTL 下视觉换边，字符随之镜像
      const rtl = isRtl(this)
      toggle.textContent = collapsed ? (rtl ? '«' : '»') : rtl ? '»' : '«'
    }
    if (trigger) trigger.setAttribute('aria-label', this.t('sidebar.openMenu'))
    if (close) close.setAttribute('aria-label', this.t('sidebar.closeMenu'))

    // 边缘拖拽条：仅桌面 + resizable + 非折叠时显示；aria-label 走 locale
    const rail = this.shadow.querySelector<HTMLElement>('[part="rail"]')
    if (rail) {
      const showRail = this.hasAttr('resizable') && !mobile && !this.hasAttr('collapsed')
      rail.hidden = !showRail
      if (showRail) rail.setAttribute('aria-label', this.t('sidebar.resize'))
    }

    // 移动端抽屉始终展示完整项；桌面折叠态只保留图标项
    this.renderItems(this.hasAttr('collapsed') && !mobile)

    // 打开边沿（nav 已渲染）：记录归还焦点 + 聚焦面板内首项 + 压入 Esc 层。
    // 归还焦点取深层活动元素（焦点在 slotted 自定义元素内部/portal 宿主时也能拿到真实目标）
    if (drawerJustOpened) {
      this.drawerReturnFocus = this.deepActiveElement()
      this.armDrawerEscape()
      this.focusDrawerInitial()
      queueMicrotask(() => this.ensureDrawerFocus())
    } else if (drawerJustClosed) {
      this.releaseDrawerEscape()
    }
    this.drawerPrevOpen = drawerOpen

    // rail aria 三件套随 width/resize-min/max 属性变更同步（bind 早期 rect 可能为 0，也不得残留）
    this.syncRailAria()
  }

  private renderItems(collapsed: boolean): void {
    const nav = this.panelQuery<HTMLElement>('.nav')
    if (!nav) return
    // 重绘焦点保全快照（必须先于 flyout 会话拆解）：焦点在 portaled flyout 内时，
    // detachFlyoutPortal 跨 shadow 搬移面板会把焦点丢 body——后置快照只能拿到 body，
    // 恢复逻辑整体失效。内层控件兼容：深层焦点可能是项内嵌元素（富内容 label 等），
    // 按最近 [part="item"] 归位；原焦点在 flyout 内时记录所属面板（目标行重绘后随面板
    // 收起不可聚焦，恢复时回落对应父项按钮）
    const deepBefore = this.deepActiveElement()
    const focusAnchor = this.nearestItemAncestor(deepBefore)
    const focusFlyout = (focusAnchor?.closest?.('[part="flyout"]') as HTMLElement | null) ?? null
    const focusParentValue = focusFlyout?.dataset.parent ?? null
    const focusKeepValue =
      focusAnchor && (nav.contains(focusAnchor) || focusFlyout != null) ? (focusAnchor.dataset.value ?? null) : null
    // flyout 状态重置：nav 重建时 flyout DOM 同步销毁，flyoutOpen 不得残留旧值
    // （否则宿主改 active/items 后，同一父项首次点击被判「再点关闭」空转一次）；
    // portal 会话一并回收——旧面板已随重建作废，不拆会话会留孤儿宿主。
    // 会话序号随重绘递增：旧面板 DOM 作废，在途收口链按会话作废（重绘后重开不被旧链误关）
    this.flyoutOpen = null
    this.flyoutSessionSeq++
    this.syncFlyoutOpenAttr()
    this.clearFlyoutTimers()
    this.detachFlyoutPortal()
    // 双通道：items 属性显式设置时数据驱动优先；否则解析子元素收敛到同一 items 模型渲染
    if (this.hasAttribute('items')) this.parseItems()
    else this.parseChildItems()
    nav.innerHTML = ''
    // loading 骨架屏：渲染脉冲骨架行，不渲染菜单
    if (this.hasAttr('loading')) {
      const n = Math.max(1, Number(this.getAttr('loading', '4')) || 4)
      for (let i = 0; i < n; i++) {
        const row = document.createElement('div')
        row.className = 'skeleton'
        row.setAttribute('part', 'skeleton')
        row.setAttribute('aria-hidden', 'true')
        nav.appendChild(row)
      }
      return
    }
    const active = this.getAttr('active', '')
    const byGroup = this.activeByGroupMap()
    let currentGroup: string | undefined
    for (const entry of this._items) {
      if ('type' in entry && entry.type === 'divider') {
        currentGroup = undefined
        const divider = document.createElement('div')
        divider.className = 'divider'
        divider.setAttribute('part', 'divider')
        divider.setAttribute('role', 'separator')
        nav.appendChild(divider)
        continue
      }
      const item = entry as SidebarItem
      const group = item.group?.trim()
      // 组首项前渲染组标题（纯展示、part=group；无 group 或换组时插入）
      if (group && group !== currentGroup) {
        const title = document.createElement('div')
        title.className = 'group-title'
        title.setAttribute('part', 'group')
        title.textContent = group
        nav.appendChild(title)
      }
      currentGroup = group || undefined
      nav.appendChild(this.renderItem(item, collapsed, active, 0, byGroup))
    }
    // 重绘焦点恢复：同值项仍存在且可聚焦（排除 hidden 自身/祖先与禁用——重绘后的 flyout
    // 默认收起，面板内目标行不可聚焦）则焦点跟随（preventScroll 防重排时视口跳动）；
    // 原焦点在 flyout 内且目标行不可聚焦时回落对应父项按钮（键盘起点不丢 body），
    // 父项自身不可聚焦（重绘后 disabled/hidden）时再回落首个可聚焦导航项；全部不可聚焦
    // 则不调用 focus（不把外部焦点抢进菜单）。
    // 恢复仅限焦点本就在菜单内（不抢外部焦点）
    if (focusKeepValue != null) {
      const items = this.overlayQueryAll<HTMLElement>('[part="item"]')
      const focusable = (b: HTMLElement) => !b.hidden && !b.closest('[hidden]') && !b.hasAttribute('disabled')
      const restored = items.find((b) => b.dataset.value === focusKeepValue && focusable(b))
      if (restored) {
        restored.focus({ preventScroll: true })
      } else if (focusParentValue != null) {
        const parent = items.find((b) => b.dataset.value === focusParentValue && focusable(b))
        const fallback = parent ?? items.find((b) => focusable(b))
        fallback?.focus({ preventScroll: true })
      }
    }
  }

  /**
   * 最近 [part="item"] 祖先（跨 shadow 边界）：closest() 不穿 shadow——深层焦点落在嵌套
   * shadow 控件（富内容 label 内的自定义控件等）内部时拿不到所属菜单项，焦点归位整体失效。
   * 沿 parentNode 上行、遇 ShadowRoot 换其 host 继续，直到命中 item 或走出树。
   */
  private nearestItemAncestor(start: Node | null): HTMLElement | null {
    let cur: Node | null = start
    while (cur instanceof Element || cur instanceof ShadowRoot) {
      if (cur instanceof Element && cur.matches('[part="item"]')) return cur as HTMLElement
      cur = cur instanceof ShadowRoot ? cur.host : cur.parentNode
    }
    return null
  }

  /** 分组独立高亮（受控）：group → 值；数组即同组多选。非法 JSON/非对象/非字符串值静默忽略 */
  private activeByGroupMap(): SidebarActiveByGroup {
    const raw = this.getAttr('active-by-group', '')
    if (!raw) return {}
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return {}
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: SidebarActiveByGroup = {}
    for (const [group, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[group] = v
      else if (Array.isArray(v)) out[group] = v.filter((x): x is string => typeof x === 'string')
    }
    return out
  }

  /** 渲染单个菜单项（含徽标/操作/嵌套子项；collapsed=桌面图标条态） */
  private renderItem(
    item: SidebarItem,
    collapsed: boolean,
    active: string,
    depth: number,
    byGroup: SidebarActiveByGroup = {},
  ): HTMLElement {
    const hasChildren = !!item.children?.length
    // 行首头像也算「折叠态可见内容」：有头像的成员行在图标条里保留（avatarColor 单独无内容，不算）
    const hasAvatar = !!(item.avatar || item.avatarText)
    // 折叠图标条态 + 树形父项：走 flyout 子菜单（父项不是页面，点击开合面板——
    // 此前曾把父项点击退化为派发 select 修「死交互」，但父项 value 不是可导航页面，
    // 用户侧仍无任何可达子页的路径；flyout 才是主流侧栏惯例）
    const flyoutMode = collapsed && hasChildren && (!!item.icon || hasAvatar)
    const effectiveHasChildren = hasChildren && !collapsed
    const btn = document.createElement('button')
    btn.className = 'item'
    btn.setAttribute('part', 'item')
    btn.type = 'button'
    btn.setAttribute('aria-label', item.label)
    btn.dataset.value = item.value
    // 禁用项：原生 disabled（不可聚焦、不触发点击）；键盘重排的墙（自身不可移动、不作为交换目标）
    if (item.disabled) btn.disabled = true
    // 键盘重排快捷键声明（禁用项不参与重排，不声明）
    else btn.setAttribute('aria-keyshortcuts', KEYBOARD_MOVE_SHORTCUTS)
    if (depth > 0) btn.classList.add('sub')
    // 导航当前页（aria-current）与分组筛选高亮（aria-pressed）是两套独立语义，可同项共存：
    // - active：单值「当前页」，全侧栏至多一个，not toggle
    // - active-by-group：按 group 各自受控（string 单选 / string[] 多选），组内所有项都带 aria-pressed
    const isNavActive = !hasChildren && item.value === active
    const groupSel = item.group != null ? byGroup[item.group] : undefined
    const groupInScope = item.group != null && Object.hasOwn(byGroup, item.group)
    const isGroupActive =
      !hasChildren &&
      groupSel != null &&
      (Array.isArray(groupSel) ? groupSel.includes(item.value) : groupSel === item.value)
    if (isNavActive || isGroupActive) btn.classList.add('active')
    if (isNavActive) btn.setAttribute('aria-current', 'page')
    if (!hasChildren && groupInScope) btn.setAttribute('aria-pressed', String(isGroupActive))
    // 激活后代指示：父项（含折叠态纯图标项）带 child-selected 主色淡底——
    // 折叠图标条下子项隐身，激活态经父项保留可见（父项非当前页，不设 aria-current）
    if (hasChildren && active && this.findActiveChild(item.children!, active)) {
      btn.classList.add('child-selected')
    }
    const avatar = this.renderAvatar(item)
    if (avatar) btn.appendChild(avatar)
    const icon = document.createElement('span')
    icon.className = 'icon'
    const iconSvg = item.icon ? this.iconSvg(item.icon, item.iconColor) : null
    if (iconSvg) {
      icon.innerHTML = iconSvg
    } else if (item.icon) {
      // 非注册表名下的自定义图标名：回退文本（不静默丢失）
      icon.textContent = item.icon
    } else if (depth > 0 && !avatar) {
      // 嵌套无图标且无头像项保留图标占位（保持子项文字缩进对齐父项 label 右侧）；
      // 头像已承担行首视觉内容，不能再叠加空图标占位与第二个 gap。
      icon.setAttribute('aria-hidden', 'true')
    } else {
      icon.hidden = true
    }
    const label = document.createElement('span')
    label.className = 'label'
    const custom = this._renderLabel ? this._renderLabel(item) : null
    if (custom && typeof custom === 'object' && 'nodeType' in custom) {
      label.classList.add('label-custom')
      label.appendChild(custom as Node)
    } else if (custom != null) {
      label.textContent = String(custom)
    } else {
      label.textContent = item.label
    }
    btn.append(icon, label)
    // 徽标：项右侧小圆角计数
    if (item.badge != null && item.badge !== '') {
      const badge = document.createElement('span')
      badge.className = 'item-badge'
      badge.setAttribute('part', 'badge')
      badge.textContent = String(item.badge)
      btn.appendChild(badge)
    }
    // 嵌套父项：右侧展开箭头；点击切换展开（不派发 select）。
    // 折叠图标条态（effectiveHasChildren=false）跳过此分支，走下方普通项点击
    let subWrap: HTMLElement | null = null
    if (effectiveHasChildren) {
      // 含激活子项的父项自动展开（一次，不打断用户后续手动收起）
      const hasActiveChild = this.findActiveChild(item.children!, active)
      if (hasActiveChild && !this.autoExpanded.has(item.value)) {
        this.expanded.add(item.value)
        this.autoExpanded.add(item.value)
      }
      const expanded = this.expanded.has(item.value)
      btn.setAttribute('aria-expanded', String(expanded))
      const chevron = document.createElement('span')
      chevron.className = 'chevron'
      chevron.setAttribute('aria-hidden', 'true')
      chevron.innerHTML = this.chevronSvg()
      btn.appendChild(chevron)
      subWrap = document.createElement('div')
      subWrap.className = 'submenu'
      subWrap.setAttribute('part', 'submenu')
      subWrap.hidden = !expanded
      // grid 高度动画的必需结构：内层 overflow 裁剪（0fr 行高裁剪内容）
      const subInner = document.createElement('div')
      subInner.className = 'submenu-inner'
      subWrap.appendChild(subInner)
      for (const child of item.children!) {
        if ('type' in child && (child as SidebarDivider).type === 'divider') {
          const d = document.createElement('div')
          d.className = 'divider'
          d.setAttribute('part', 'divider')
          d.setAttribute('role', 'separator')
          subInner.appendChild(d)
        } else {
          subInner.appendChild(this.renderItem(child as SidebarItem, collapsed, active, depth + 1, byGroup))
        }
      }
      btn.addEventListener('click', () => {
        if (this.expanded.has(item.value)) {
          this.expanded.delete(item.value)
        } else {
          // accordion 同级互斥（与 menu 同语义）：展开前收起同级的其他展开父项。
          // 不做全量 update（重渲染会让新 submenu 生而展开、过渡无初态可播）——
          // 外科手术式同步被收起项的 DOM（同元素 hidden/aria 切换，双方过渡都能播）
          if (this.hasAttr('accordion')) {
            for (const sib of this.siblingValuesOf(item.value)) {
              if (!this.expanded.has(sib)) continue
              this.expanded.delete(sib)
              const sibBtn = this.overlayQueryAll<HTMLElement>(`[part="item"][data-value="${sib}"]`)[0]
              if (sibBtn) {
                sibBtn.setAttribute('aria-expanded', 'false')
                const sibSub = sibBtn.closest('.item-block')?.querySelector<HTMLElement>('[part="submenu"]')
                if (sibSub) sibSub.hidden = true
              }
            }
          }
          this.expanded.add(item.value)
        }
        btn.setAttribute('aria-expanded', String(this.expanded.has(item.value)))
        subWrap!.hidden = !this.expanded.has(item.value)
      })
    } else if (!flyoutMode) {
      btn.addEventListener('click', () => {
        this.emit('select', {
          value: item.value,
          label: item.label,
          group: item.group,
        })
        if (this.hasAttr('drawer-open')) this.closeDrawer()
      })
    }
    // 项操作按钮：悬停项时出现；点击派发 oas-action（不触发 select/展开）
    if (item.actions?.length) {
      const actions = document.createElement('span')
      actions.className = 'item-actions'
      for (const action of item.actions) {
        const actionBtn = document.createElement('button')
        actionBtn.className = 'item-action'
        actionBtn.setAttribute('part', 'action')
        actionBtn.type = 'button'
        actionBtn.setAttribute('aria-label', action.label)
        const aSvg = action.icon ? this.iconSvg(action.icon) : null
        if (aSvg) actionBtn.innerHTML = aSvg
        else actionBtn.textContent = action.label
        actionBtn.addEventListener('click', (e) => {
          e.stopPropagation()
          this.emit('action', {
            value: item.value,
            action: action.value,
            label: action.label,
          })
        })
        actions.appendChild(actionBtn)
      }
      btn.appendChild(actions)
    }
    // 折叠态无图标项整体隐藏（仅保留图标）；有行首头像的项也算「有可视内容」，保留
    if (collapsed && !item.icon && !hasAvatar) btn.hidden = true
    // 折叠态 + 树形父项：flyout 子菜单（父项不是页面——点击开合面板；子项才是导航目标）
    if (collapsed && hasChildren && (item.icon || hasAvatar)) {
      const block = document.createElement('div')
      block.className = 'item-block'
      const flyout = this.buildFlyout(item, active, byGroup)
      block.append(btn, flyout)
      btn.setAttribute('aria-haspopup', 'true')
      btn.setAttribute('aria-expanded', 'false')
      // click 的 detail=0 判定键盘激活（Enter/Space 原生激活与编程激活 detail 恒 0，指针
      // 点击 ≥1）——替代实例级粘性标记：标记在激活被拦截（宿主 preventDefault 等）时残留，
      // 会让后续纯 hover 打开误抢焦点
      btn.addEventListener('click', (e) => this.toggleFlyout(item.value, btn, flyout, (e as MouseEvent).detail === 0))
      // ArrowDown 直开面板 + 入焦首项（父项按 Tab/方向键可入面板，portal 态面板不在自然
      // Tab 序内）；Enter/Space 走 button 原生 click（detail=0 键盘激活语义）
      btn.addEventListener('keydown', (e) => {
        const ke = e as KeyboardEvent
        if (ke.key === 'ArrowDown') {
          ke.preventDefault()
          if (this.flyoutOpen !== item.value) this.toggleFlyout(item.value, btn, flyout)
          if (this.flyoutOpen === item.value) this.focusFlyoutFirst(flyout)
          // 面板级处理已完整接管该键（含焦点迁移），阻断 nav 级处理器二次位移
          // （原位时事件会继续冒泡进 nav，portal 态 nav 本就不在事件路径上）
          e.stopPropagation()
        }
      })
      // hover 延迟开合（宽限防掠过抖动）
      btn.addEventListener('pointerenter', () => this.scheduleFlyoutOpen(item.value, btn, flyout))
      block.addEventListener('pointerleave', () => this.scheduleFlyoutClose(flyout))
      // 键盘：Enter/Space 经 button 原生 click 已覆盖；Esc 在组级 keydown（bind 时挂）
      return block
    }
    // 折叠态：图标项/头像项包 tooltip（label 提示，placement=right）。
    // expand-on-hover 悬停会展开出 label，hover 不再弹 tooltip；但键盘 focus 不会触发展开，
    // 因此保留 focus 通道（trigger=focus），避免键盘用户只剩一个无文字图标。
    let out: HTMLElement = btn
    if (collapsed && (item.icon || hasAvatar) && !hasChildren) {
      const tip = document.createElement('oas-tooltip')
      tip.setAttribute('content', item.label)
      tip.setAttribute('placement', 'right')
      if (this.hasAttr('expand-on-hover')) tip.setAttribute('trigger', 'focus')
      tip.appendChild(btn)
      out = tip as unknown as HTMLElement
    }
    if (subWrap) {
      const frag = document.createElement('div')
      frag.className = 'item-block'
      frag.append(out, subWrap)
      // 折叠态嵌套父项的子树隐藏
      if (collapsed) subWrap.hidden = true
      return frag
    }
    return out
  }

  /** 递归查找激活子项（用于父项自动展开） */
  private findActiveChild(children: SidebarEntry[], active: string): boolean {
    for (const c of children) {
      if ('type' in c && c.type === 'divider') continue
      const item = c as SidebarItem
      if (item.value === active) return true
      if (item.children && this.findActiveChild(item.children, active)) return true
    }
    return false
  }

  // ===== 折叠图标条态的子菜单 flyout（collapsed × 树形 children）=====

  /** 当前打开的 flyout 父项 value（单开互斥） */
  private flyoutOpen: string | null = null
  private flyoutHoverTimer: ReturnType<typeof setTimeout> | null = null
  private flyoutLeaveTimer: ReturnType<typeof setTimeout> | null = null
  /** hover 延迟开合阈值（ms）：开 150 防掠过误开、关 300 留移向面板的宽限 */
  private static readonly FLYOUT_OPEN_DELAY = 150
  private static readonly FLYOUT_CLOSE_DELAY = 300
  /** focusout 收口暂态空窗的宏任务重试封顶（次）：防合成事件无真实焦点迁移时无限重排 */
  private static readonly FLYOUT_FOCUS_DEFER_LIMIT = 5
  /** 在途 focusout 收口检查链去重记录（面板 → 会话序号）：portal 态同一次 focusout 经面板/
   *  宿主两级监听各进一次，只保留一条链；按「面板 + 会话序号」判定——同会话重复进入去重，
   *  新会话可重新排程不被旧链占位阻塞，旧链退出只清自己序号的记录 */
  private flyoutFocusCheckPending = new WeakMap<HTMLElement, number>()
  /** flyout 会话单调递增序号：开新面板（toggleFlyout）、全局关闭（closeAllFlyouts）、nav
   *  重绘（renderItems）、断连（disconnectedCallback）时递增。在途空窗收口链若只比对
   *  data-parent 字符串，断连重连/同拍关开后同值重开（parent 相同）会通过归属校验——旧链
   *  把次世代面板当「焦点在外」误关；链回调以捕获的会话序号校验归属，会话更替即作废退出 */
  private flyoutSessionSeq = 0

  /** 构建 flyout 面板：子项按展开态渲染（嵌套子树内联可展开），叶子子项点击派发 select 后关面板 */
  private buildFlyout(item: SidebarItem, active: string, byGroup: SidebarActiveByGroup = {}): HTMLElement {
    const flyout = document.createElement('div')
    flyout.className = 'flyout'
    flyout.setAttribute('part', 'flyout')
    flyout.setAttribute('role', 'menu')
    flyout.dataset.parent = item.value
    flyout.hidden = true
    for (const child of item.children!) {
      if ('type' in child && (child as SidebarDivider).type === 'divider') {
        const d = document.createElement('div')
        d.className = 'divider'
        d.setAttribute('part', 'divider')
        d.setAttribute('role', 'separator')
        flyout.appendChild(d)
      } else {
        const node = this.renderItem(child as SidebarItem, false, active, 1, byGroup)
        // flyout 内所有菜单按钮挂 menuitem 语义（根节点 + 嵌套子树内按钮）
        if (node.matches?.('[part="item"]')) node.setAttribute('role', 'menuitem')
        for (const btn of node.querySelectorAll<HTMLElement>('[part="item"]')) btn.setAttribute('role', 'menuitem')
        flyout.appendChild(node)
      }
    }
    // 叶子子项点击后关闭面板（select 已由子项自身派发）；嵌套父项的内联展开不关面板
    flyout.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest?.('[part="item"]') as HTMLElement | null
      if (!btn) return
      if (btn.querySelector('.chevron')) return // 嵌套父项：内联展开，不关面板
      this.closeAllFlyouts(false)
    })
    // hover 链路关键补丁：指针进入面板时取消一切开合计时——btn↔flyout 之间有定位 gap，
    // 穿越 gap 会触发 block 的 pointerleave（关闭计时已启动），flyout 自身若无 pointerenter
    // 处理器，面板会在指针已在面板内悬停时仍于 300ms 后被关闭（实抓 hover 链路断裂）
    flyout.addEventListener('pointerenter', () => this.clearFlyoutTimers())
    // 指针移出面板（移向空白，不再回到任何块/面板/其它项）：启动关闭计时——与 block 级
    // pointerleave 同源分流（归属校验/焦点驻留守卫都在 scheduleFlyoutClose 内）；移回父项
    // 触发其 pointerenter 清计时，移向其它项由该项 pointerenter 清计时重排，面板内键盘
    // 焦点驻留期间既有驻留守卫保持面板不被摘走。监听随节点走（原位/portal 宿主双位置生效）
    flyout.addEventListener('pointerleave', () => this.scheduleFlyoutClose(flyout))
    // 键盘焦点驻留面板：pointerleave 启动的关闭计时立即取消——焦点在面板内时面板不得被
    // hover 关闭计时摘走（裸 hidden 会把焦点丢到 body）；焦点离开后由外点/Esc 等路径收口
    flyout.addEventListener('focusin', () => this.clearFlyoutLeaveTimer())
    // 键盘导航（监听随节点走，原位/portal 宿主双位置同源）：↑/↓/Home/End 在面板内
    // 可见项间移动焦点——portal 态 nav 级监听收不到面板内事件，不补则面板内 ↑/↓ 失效
    flyout.addEventListener('keydown', (e) => this.onFlyoutKey(e))
    // 焦点移出面板收口（Tab / 点击面板外可聚焦元素）：portal 态 Tab 出面板会落到 body、
    // 浮层悬空且开态标记残留——focusout 是唯一可靠的「焦点已走」信号。监听随节点走
    // （原位/portal 宿主内都在事件路径上）
    flyout.addEventListener('focusout', (e) => this.handleFlyoutFocusOut(flyout, e))
    return flyout
  }

  /** flyout 面板内可聚焦的菜单项（排除 hidden 子树与禁用项，按 DOM 序） */
  private flyoutItems(flyout: HTMLElement): HTMLElement[] {
    return [...flyout.querySelectorAll<HTMLElement>('[part="item"]')].filter(
      (b) => !b.hidden && !b.closest('[hidden]') && !b.hasAttribute('disabled'),
    )
  }

  /** 键盘打开的入焦：面板首项（焦点从父项进入面板，Tab 不再跳过面板内容）。
   *  preventScroll：面板是 fixed 浮层，「滚到可视」无意义——不加会让聚焦动作触发页面
   *  滚动事件，被 scroll 关闭路径误判为脱锚、面板刚开即关（真浏览器实测抓到）。 */
  private focusFlyoutFirst(flyout: HTMLElement): void {
    this.flyoutItems(flyout)[0]?.focus({ preventScroll: true })
  }

  /** flyout 面板级键盘导航：↑/↓ 循环移动、Home/End 跳首末（面板外焦点 ↓ 从首项、↑ 从末项进入） */
  private onFlyoutKey(e: Event): void {
    const ke = e as KeyboardEvent
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ke.key)) return
    const flyout = e.currentTarget as HTMLElement
    const items = this.flyoutItems(flyout)
    if (!items.length) return
    e.preventDefault()
    const activeEl = this.deepActiveElement()
    const idx = activeEl ? items.indexOf(activeEl) : -1
    let next = 0
    if (ke.key === 'ArrowDown') next = idx < 0 ? 0 : (idx + 1) % items.length
    else if (ke.key === 'ArrowUp') next = idx < 0 ? items.length - 1 : (idx - 1 + items.length) % items.length
    else if (ke.key === 'Home') next = 0
    else next = items.length - 1
    items[next]?.focus()
  }

  /** flyout 开态宿主标记：expand-on-hover 的悬停展开规则以它维持展开——指针移入 portal
   *  面板后宿主不再 :hover，无标记则侧栏收回 64px、面板悬空在原展开位（视觉断裂） */
  private syncFlyoutOpenAttr(): void {
    this.toggleAttribute('data-flyout-open', this.flyoutOpen !== null)
  }

  /** 开合 flyout：单开互斥 + 定位引擎锚定父项 inline-end（RTL 镜像）+ 碰撞避让 */
  private toggleFlyout(value: string, btn: HTMLElement, flyout: HTMLElement, keyboardOpen = false): void {
    if (this.flyoutOpen === value) {
      this.closeAllFlyouts(true)
      return
    }
    // 互斥切换前：深层焦点驻留旧面板内时先归还旧父项——直接 hidden/搬移旧宿主会把焦点丢 body
    const oldOpen = this.flyoutOpen
    if (oldOpen !== null) {
      const oldFlyout = this.overlayQueryAll<HTMLElement>('[part="flyout"]').find((f) => f.dataset.parent === oldOpen)
      if (oldFlyout && this.deepFocusInFlyout(oldFlyout)) {
        const oldBtn = this.overlayQueryAll<HTMLElement>('[part="item"][aria-haspopup="true"]').find(
          (b) => b.dataset.value === oldOpen,
        )
        oldBtn?.focus()
      }
    }
    this.closeAllFlyouts(false)
    flyout.hidden = false
    btn.setAttribute('aria-expanded', 'true')
    this.flyoutOpen = value
    // 开新面板 = 新会话：旧检查链（若在途）按会话序号作废，不得处置新面板
    this.flyoutSessionSeq++
    this.syncFlyoutOpenAttr()
    // portal 会话先行于定位：面板落位宿主后再量测/定位（fixed 视口坐标系不变；
    // 先定位后搬移会按旧包含块算坐标，捕获祖先下面板落点错位）
    this.syncFlyoutPortal(flyout)
    this.positionFlyout(btn, flyout)
    // 键盘打开（click detail=0 的 Enter/Space 原生激活）：焦点移入面板首项（portal 态
    // Tab 的自然 DOM 序不经过面板——键盘打开必须主动把焦点送进去）；指针/hover 打开不动焦点
    if (keyboardOpen) this.focusFlyoutFirst(flyout)
  }

  private positionFlyout(btn: HTMLElement, flyout: HTMLElement): void {
    const anchorRect = btn.getBoundingClientRect()
    const popupRect = flyout.getBoundingClientRect()
    const { top, left, placement } = computePosition(anchorRect, popupRect, 'right-start', getViewportRect(), 4, true, {
      collisionPadding: 8,
      direction: isRtl(this) ? 'rtl' : 'ltr',
    })
    flyout.style.top = `${top}px`
    flyout.style.left = `${left}px`
    flyout.dataset.placement = placement
  }

  /** 关闭全部 flyout；refocus=true 时焦点回到父项（Esc 路径） */
  private closeAllFlyouts(refocus: boolean): void {
    const openValue = this.flyoutOpen
    this.flyoutOpen = null
    // 会话终结：在途 focusout 收口链按会话序号作废——同拍关开后重开同值面板（data-parent
    // 相同）不被旧链当「焦点在外」误关
    this.flyoutSessionSeq++
    this.syncFlyoutOpenAttr()
    this.clearFlyoutTimers()
    // 会话先行拆解（面板还原回组件 shadow）再统一落关闭态——原位 hidden 切换与原实现一致
    this.detachFlyoutPortal()
    for (const flyout of this.overlayQueryAll<HTMLElement>('[part="flyout"]')) {
      flyout.hidden = true
    }
    for (const btn of this.overlayQueryAll<HTMLElement>('[part="item"][aria-haspopup="true"]')) {
      btn.setAttribute('aria-expanded', 'false')
      if (refocus && openValue !== null && btn.dataset.value === openValue) btn.focus()
    }
  }

  private clearFlyoutTimers(): void {
    if (this.flyoutHoverTimer) clearTimeout(this.flyoutHoverTimer)
    if (this.flyoutLeaveTimer) clearTimeout(this.flyoutLeaveTimer)
    this.flyoutHoverTimer = null
    this.flyoutLeaveTimer = null
  }

  /** 只清 hover 关闭计时（焦点驻留面板时取消关闭，不影响 hover 开计时） */
  private clearFlyoutLeaveTimer(): void {
    if (this.flyoutLeaveTimer) clearTimeout(this.flyoutLeaveTimer)
    this.flyoutLeaveTimer = null
  }

  /**
   * 焦点移出 flyout 收口（Tab 过末项 / 点击面板外可聚焦元素）：事件内同步判 relatedTarget
   * （新焦点目标，焦点迁移过程中已确定）——不用微任务延迟：Tab 导航在 blur 派发与焦点落地
   * 之间有微任务检查点，延迟到微任务再拆宿主会把导航目标从树里摘掉（Tab 落 body、面板
   * 提前关闭）。relatedTarget 在面板内（面板内移动）/对应父项按钮上（面板内 Shift+Tab 回
   * 父项）→ 保持打开；其余（落外部元素 / null = 焦点出文档）→ 关闭且不抢焦
   * （closeAllFlyouts(false)）。互斥切换/Esc/外点等路径先行收口时 flyoutOpen 已移交或清空，
   * 按归属幂等返回。
   *
   * 例外：portal 态焦点落点在本组件 shadow 内时（回父项 / 移其它导航项），relatedTarget
   * 跨 shadow retarget 为共同边界宿主——组件顶层时即组件自身；组件嵌在消费方自定义元素
   * shadow 内时是外层宿主（isComposedAncestor 跨 shadow 祖先判定），原始落点元素拿不到
   * （真浏览器实测）——走微任务分支，焦点落地后按 deepActiveElement 实测分流。该分支落点
   * 全在 this.shadow 内，微任务延迟不会把外部 Tab 落点从树里摘掉；外部落点（relatedTarget
   * 为外部元素或 null）不走此分支，保持同步关闭。
   *
   * 空窗兜底：Chromium/WebKit 键盘顺序导航在 focusout 与 focusin 之间插入微任务检查点，
   * 收口微任务恰在空窗执行时 deepActiveElement 读到暂态 body（新落点尚未 focusin）——
   * 不能据此判离开，改排宏任务 setTimeout 待焦点落地再执行同一套幂等分流（编程 .focus()
   * 无空窗，微任务直接命中落点）。重试封顶：合成事件无真实焦点迁移/焦点永久悬空时不得
   * 无限重排成常驻计时器；封顶后追加一次 rAF 终检（双 rAF 跨帧恢复焦点的框架过渡需要
   * 一整帧窗口，5×0ms 前台仅 4-7ms 不够）——终检读到落点按同一套分流（落地父项保持
   * 打开），仍空窗才按「已离开」收口且不抢焦；落点在本组件树内时 closeAllFlyouts 只拆
   * portal 宿主，不摘组件 shadow 内导航落点。
   *
   * 去重：portal 态同一次 focusout 事件经面板自身与宿主两级监听各进一次（事件路径重叠），
   * 按「面板 + 会话序号」记在途检查链，同会话重复进入直接返回；断连/关开/重绘使会话序号
   * 递增，旧链回调按捕获序号幂等退出（只清自己的记录），次世代面板不受旧链处置。
   * relatedTarget 为文档级根（Document/body/documentElement）不算跨 shadow 祖先（见
   * isComposedAncestor）——body.focus() 等明确落点走同步关闭，不进空窗重试链。
   */
  private handleFlyoutFocusOut(flyout: HTMLElement, e: Event): void {
    if (this.flyoutOpen === null || this.flyoutOpen !== flyout.dataset.parent) return
    const next = (e as FocusEvent).relatedTarget as Node | null
    if (next && flyout.contains(next)) return
    if (next && this.flyoutPortal?.host.contains(next)) return
    if (next === this || this.isComposedAncestor(next)) {
      // 会话捕获：链回调只处置捕获时的会话——断连重连/同拍关开后同值重开（data-parent 相同）
      // 的次世代面板不归旧链管
      const seq = this.flyoutSessionSeq
      // 去重（按面板 + 会话序号）：同一次 focusout 在 portal 态经面板自身与宿主两级监听各进
      // 一次，同会话在途检查链已存在时直接返回——防双链并发重排、重复计时与断连后双倍空转；
      // 新会话序号不同可重新排程，不被旧链占位阻塞
      if (this.flyoutFocusCheckPending.get(flyout) === seq) return
      this.flyoutFocusCheckPending.set(flyout, seq)
      let deferred = 0
      // 链终止一律清去重记录；旧链只清自己序号的记录——新会话链（若已重新排程）不受牵连
      const clearOwnPending = (): void => {
        if (this.flyoutFocusCheckPending.get(flyout) === seq) this.flyoutFocusCheckPending.delete(flyout)
      }
      // 会话失效判定：会话更替（断连重连/同拍关开/重绘重建）/面板节点已出树/flyoutOpen 已
      // 复位或易主（hover 关闭计时兜底裸关不经过 closeAllFlyouts，归属校验兜住）——旧链幂等
      // 退出，不空转、不处置次世代面板
      const isStale = (): boolean =>
        seq !== this.flyoutSessionSeq ||
        !flyout.isConnected ||
        this.flyoutOpen === null ||
        this.flyoutOpen !== flyout.dataset.parent
      // 收口分流（deepActiveElement 实测落点）：焦点驻留面板内保持打开；落对应父项保持打开；
      // 落其它导航项或焦点出文档关闭且不抢焦。链终止（幂等退出/收口/保持打开）一律清去重记录
      const finalize = (): void => {
        clearOwnPending()
        if (isStale()) return
        // 终检窗口（双 rAF / 重试尾拍）内焦点已回到面板内（deepFocusInFlyout 含其 portal
        // 宿主）→ 保持打开，不摘面板
        if (this.deepFocusInFlyout(flyout)) return
        const deep = this.deepActiveElement()
        const parent = this.overlayQueryAll<HTMLElement>('[part="item"][aria-haspopup="true"]').find(
          (b) => b.dataset.value === flyout.dataset.parent,
        )
        if (parent && deep && (parent === deep || parent.contains(deep))) return
        // 落侧栏其它导航项（如 Shift+Tab 到上一项）或焦点已出文档：关闭且不抢焦
        this.closeAllFlyouts(false)
      }
      const check = (): void => {
        // 会话已更替/先行收口（Esc/外点/互斥切换/hover 关闭计时兜底）后归属失效：首行幂等
        // 退出，不空转
        if (isStale()) {
          clearOwnPending()
          return
        }
        const deep = this.deepActiveElement()
        if (!deep || deep === this.ownerDocument.body) {
          // 键盘导航空窗：焦点暂态落 body（新落点尚未 focusin），改排宏任务待落地再分流
          if (deferred++ < OASSidebar.FLYOUT_FOCUS_DEFER_LIMIT) {
            setTimeout(check, 0)
            return
          }
          // 重试用尽仍空窗：追加一帧 rAF 终检再收口——框架过渡常以双 rAF 跨帧恢复焦点，
          // 5×0ms 前台仅 4-7ms 不够（下一帧仍无落点才关闭；期间焦点落地父项或回到面板内
          // 则保持打开）。只追加这一次、不循环，防泄漏上限保留
          requestAnimationFrame(() => requestAnimationFrame(finalize))
          return
        }
        finalize()
      }
      queueMicrotask(check)
      return
    }
    if (next) {
      const parent = this.overlayQueryAll<HTMLElement>('[part="item"][aria-haspopup="true"]').find(
        (b) => b.dataset.value === flyout.dataset.parent,
      )
      if (parent && (parent === next || parent.contains(next))) return
    }
    this.closeAllFlyouts(false)
  }

  /**
   * target 是否为 boundary 的跨 shadow 后代（沿 parentNode / ShadowRoot.host 上溯）：面板内
   * renderLabel 等自定义通道传入带 open shadow 的节点时，deepActiveElement 下钻拿到的是
   * shadow 内元素——Node.contains 不跨边界，须 composed 上溯才能判出「焦点仍在面板内」。
   *
   * boundary 命中检查先于文档级根早退；早退语义覆盖 boundary 为普通元素或 body（唯一调用方
   * deepFocusInFlyout 传 flyout/portal 宿主 div，均为普通元素）：boundary 为 body 时自反与
   * 后代照常判 true，与原生 contains 一致。不对 document / documentElement 边界声称与原生
   * contains 完全等价：boundary 为二者且目标在 body 内时，上溯会在 body 处提前终止（判
   * false），而原生 contains 对同一目标判 true。未命中且抵达文档级根（ownerDocument /
   * body / documentElement）即终止（后代判定不可能再成立，文档级根是焦点空窗的暂态落点
   * 或 body.focus() 这类明确落点）；boundary 为空恒 false。
   */
  private isComposedWithin(target: Node | null, boundary: Node | null | undefined): boolean {
    if (!target || !boundary) return false
    const doc = this.ownerDocument
    let cur: Node | null = target
    while (cur) {
      if (cur === boundary) return true
      if (cur === doc || cur === doc.body || cur === doc.documentElement) return false
      cur = cur.parentNode ?? (cur instanceof ShadowRoot ? cur.host : null)
    }
    return false
  }

  /**
   * next 是否为 this 的跨 shadow 祖先（沿 parentNode / ShadowRoot.host 上溯）：组件嵌在
   * 消费方自定义元素 shadow 内时，portal 态 focusout 的 relatedTarget retarget 共同边界是
   * 外层宿主而非组件自身——只判 `next === this` 会让「回父项/移导航项」落进同步关闭路径
   * 误关面板。
   *
   * 与 isComposedWithin 算法同构但不可参数反序委托：`isComposedWithin(next, this)` 在
   * shadow 嵌套下会把「外层宿主 retarget」误判失败、「组件内元素」误判命中（两个方向
   * 不对称——组件在宿主 shadow 内时，从宿主沿 light-DOM parentNode 上溯永远到不了
   * shadow 后代组件），保留独立命名防调用点参数顺序误用
   * （四轮复审 M-1 用例与 M-2 去重用例锁死这两个方向）。
   *
   * 文档级根（Document / body / documentElement）不算祖先：它们是焦点空窗的暂态落点或
   * body.focus() 这类明确落点，命中返回 false 使其落入同步关闭路径——误进空窗重试链会在
   * WebKit 下拖延数十毫秒才关。上溯途中抵达文档级根即终止（祖先判定不可能再成立）。
   */
  private isComposedAncestor(next: Node | null): boolean {
    if (!next) return false
    const doc = this.ownerDocument
    if (next === doc || next === doc.body || next === doc.documentElement) return false
    let cur: Node | null = this
    while (cur && cur !== doc && cur !== doc.body && cur !== doc.documentElement) {
      if (cur === next) return true
      cur = cur.parentNode ?? (cur instanceof ShadowRoot ? cur.host : null)
    }
    return false
  }

  /** 深层焦点是否驻留在给定 flyout（含其 portal 宿主）内——焦点 retarget 后须下钻并跨 shadow 边界判定 */
  private deepFocusInFlyout(flyout: HTMLElement): boolean {
    const deep = this.deepActiveElement()
    if (!deep) return false
    if (this.isComposedWithin(deep, flyout)) return true
    const host = this.flyoutPortal?.host
    return !!host && this.isComposedWithin(deep, host)
  }

  private scheduleFlyoutOpen(value: string, btn: HTMLElement, flyout: HTMLElement): void {
    this.clearFlyoutTimers()
    this.flyoutHoverTimer = setTimeout(() => {
      if (this.flyoutOpen !== value) this.toggleFlyout(value, btn, flyout)
    }, OASSidebar.FLYOUT_OPEN_DELAY)
  }

  private scheduleFlyoutClose(flyout: HTMLElement): void {
    this.clearFlyoutTimers()
    this.flyoutLeaveTimer = setTimeout(() => {
      // 归属分流：关闭计时只对其「归属面板」的会话生效——掠过未开项再移出的场景（hover A
      // 开面板 → 指针掠过 B 未满开延迟 → 移出到空白）会排下 B 的关闭计时，到点时 flyoutOpen
      // 是 A 不是 B。不按归属分流会把全局会话清空（data-flyout-open/Esc/外点全部失效）并误拆
      // A 的 portal 会话（A 面板还原后 hidden=false 卡死不可关）；此处只兜底收起该面板与其
      // 父项展开标记，不动全局会话
      if (this.flyoutOpen !== flyout.dataset.parent) {
        flyout.hidden = true
        const strayParent = this.overlayQueryAll<HTMLElement>('[part="item"][aria-haspopup="true"]').find(
          (b) => b.dataset.value === flyout.dataset.parent,
        )
        strayParent?.setAttribute('aria-expanded', 'false')
        return
      }
      // 深层焦点驻留面板/其 portal 宿主内（指针离开但键盘焦点还在面板里操作）：驻留期间
      // 不关闭——裸 hidden 会把焦点丢到 body，改归还父项又会打断面板内键盘导航；待焦点
      // 离开后由外点/Esc/互斥切换等既有路径收口
      if (this.deepFocusInFlyout(flyout)) {
        this.flyoutLeaveTimer = null
        return
      }
      flyout.hidden = true
      this.flyoutOpen = null
      this.syncFlyoutOpenAttr()
      // portal 会话随关闭回收（面板还原回 item-block，宿主移除无孤儿）
      this.detachFlyoutPortal()
      // 父项展开标记复位：portal 态面板不在 item-block 内，须跨位置按归属父项查找
      const parent = this.overlayQueryAll<HTMLElement>('[part="item"][aria-haspopup="true"]').find(
        (b) => b.dataset.value === flyout.dataset.parent,
      )
      parent?.setAttribute('aria-expanded', 'false')
    }, OASSidebar.FLYOUT_CLOSE_DELAY)
  }

  /** accordion 同级互斥：返回与 value 同级（同一父数组内）的其他可展开父项 value */
  private siblingValuesOf(value: string): string[] {
    const findSiblings = (entries: SidebarEntry[]): string[] | null => {
      const values = entries.filter((e): e is SidebarItem => !('type' in e)).map((i) => i.value)
      if (values.includes(value)) {
        return entries
          .filter((e): e is SidebarItem => !('type' in e))
          .filter((i) => i.value !== value && !!i.children?.length)
          .map((i) => i.value)
      }
      for (const e of entries) {
        if ('type' in e) continue
        const item = e as SidebarItem
        if (item.children) {
          const found = findSiblings(item.children)
          if (found) return found
        }
      }
      return null
    }
    return findSiblings(this._items) ?? []
  }

  /**
   * 行首头像：`avatar`（图片 URL，property 赋值不拼 HTML）优先；否则 `avatarText` 渲染首字母圆。
   * 装饰性节点（aria-hidden）：可读名称由行 label / aria-label 提供，避免读屏重复播报。
   * 底色只作「淡底 + 色环」的着色源（自定义属性 --oas-sidebar-avatar-color），首字母恒用主题字色——
   * 任意宿主色直接当文字底色会出现低对比（如亮蓝上白字），这样在明暗两主题下都稳定达标。
   */
  private renderAvatar(item: SidebarItem): HTMLElement | null {
    // 只有 avatarColor 没有图/文字时不产生可视内容（避免空圆环）
    if (!item.avatar && !item.avatarText) return null
    const av = document.createElement('span')
    av.className = 'item-avatar'
    av.setAttribute('part', 'avatar')
    av.setAttribute('aria-hidden', 'true')
    av.style.setProperty('--oas-sidebar-avatar-color', item.avatarColor ?? 'var(--oas-color-primary)')
    if (item.avatar) {
      const img = document.createElement('img')
      img.className = 'item-avatar-img'
      img.alt = ''
      img.src = item.avatar
      av.appendChild(img)
    } else {
      av.classList.add('item-avatar-text')
      av.textContent = item.avatarText ?? ''
    }
    return av
  }

  private chevronSvg(): string {
    return `<svg viewBox="0 0 16 16" width="0.9em" height="0.9em" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4.5 L10 8 L6 11.5"/></svg>`
  }

  /** 图标名（查表：registerIcon 自定义优先，其次内置注册表）→ 内联 SVG。
   *  iconColor 显式时固定该色（优先于禁用/激活态默认色）；缺省 currentColor 随态着色。
   *  内置单色 path 自带 stroke="currentColor"——iconColor 显式时需把 path 的 currentColor 也替换，
   *  否则 path 元素级属性压过 svg 外层 stroke，颜色永远 currentColor（内置图标配 iconColor 场景）；
   *  自定义注册的彩色 SVG（path 自带具体色 stroke/fill）天然兼容，无需替换 */
  private iconSvg(name: string, iconColor?: string): string | null {
    const path = lookupIcon(name)
    if (!path) return null
    const stroke = iconColor || 'currentColor'
    const strokeAttr = escapeAttr(stroke)
    const coloredPath = iconColor ? path.replace(/stroke="currentColor"/g, () => `stroke="${strokeAttr}"`) : path
    return `<svg viewBox="0 0 16 16" width="1.25em" height="1.25em" aria-hidden="true" focusable="false" fill="none" stroke="${strokeAttr}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${coloredPath}</svg>`
  }

  private parseItems(): void {
    try {
      const parsed = JSON.parse(this.getAttr('items', '[]'))
      this._items = Array.isArray(parsed)
        ? parsed.map((e): SidebarEntry | null => this.parseEntry(e)).filter((e): e is SidebarEntry => e !== null)
        : []
    } catch {
      this._items = []
    }
  }

  /** 递归解析条目：divider 直通；item 校验 label/value，children 递归校验 */
  private parseEntry(e: unknown): SidebarEntry | null {
    if (!e || typeof e !== 'object') return null
    const entry = e as Record<string, unknown>
    if (entry.type === 'divider') return { type: 'divider' }
    if (typeof entry.label !== 'string' || typeof entry.value !== 'string') return null
    const item: SidebarItem = {
      label: entry.label,
      value: entry.value,
      icon: typeof entry.icon === 'string' ? entry.icon : undefined,
      iconColor: typeof entry.iconColor === 'string' ? entry.iconColor : undefined,
      group: typeof entry.group === 'string' ? entry.group : undefined,
      badge:
        typeof entry.badge === 'string' || typeof entry.badge === 'number'
          ? (entry.badge as string | number)
          : undefined,
      avatar: typeof entry.avatar === 'string' ? entry.avatar : undefined,
      avatarText: typeof entry.avatarText === 'string' ? entry.avatarText : undefined,
      avatarColor: typeof entry.avatarColor === 'string' ? entry.avatarColor : undefined,
      disabled: entry.disabled === true ? true : undefined,
      actions: Array.isArray(entry.actions)
        ? (entry.actions as unknown[])
            .filter(
              (a): a is SidebarItemAction =>
                !!a &&
                typeof (a as SidebarItemAction).value === 'string' &&
                typeof (a as SidebarItemAction).label === 'string',
            )
            .map((a) => ({ icon: a.icon, value: a.value, label: a.label }))
        : undefined,
      children: Array.isArray(entry.children)
        ? ((entry.children as unknown[])
            .map((c) => this.parseEntry(c))
            .filter((c): c is SidebarItem => c !== null && (c as SidebarItem).label !== undefined) as SidebarItem[])
        : undefined,
    }
    return item
  }

  // ===== 子元素声明式通道 =====

  /**
   * 子元素通道数据载体查询：portal 抽屉打开期间载体已随 slot 桥接迁入宿主 light DOM，
   * 查询源跟着载体走（键盘重排的物理交换等自省路径同源，不因搬移失明）。
   */
  private queryChildCarriers(): HTMLElement[] {
    const bridged = this.drawerPortal?.host
    const root = bridged?.isConnected ? bridged : this
    return [...root.querySelectorAll<HTMLElement>('oas-sidebar-item')]
  }

  /** 子元素通道解析层：把 light DOM 的 `<oas-sidebar-item>` / `<oas-sidebar-divider>`
   *  收敛为内部 _items 模型（与 parseItems 单一渲染路径，renderItems 无感）。 */
  private parseChildItems(): void {
    // portal 抽屉打开期间数据载体已桥接进宿主 light DOM——解析源必须跟着载体走，
    // 否则重解析读到空 children 把菜单清空；关抽屉后会话拆解已还原载体，源自动切回
    const bridged = this.drawerPortal?.host
    const source = bridged?.isConnected ? Array.from(bridged.children) : Array.from(this.children)
    this._items = this.parseChildLevel(source)
  }

  /** 解析一层子元素为 SidebarEntry[]（仅识别数据载体元素，其余 light DOM 内容忽略） */
  private parseChildLevel(elements: HTMLCollection | Element[]): SidebarEntry[] {
    const items: SidebarEntry[] = []
    for (const child of Array.from(elements)) {
      if (child.tagName === 'OAS-SIDEBAR-ITEM') {
        items.push(this.childToSidebarItem(child))
      } else if (child.tagName === 'OAS-SIDEBAR-DIVIDER') {
        items.push({ type: 'divider' })
      }
    }
    return items
  }

  /** 单个 <oas-sidebar-item> → SidebarItem（默认插槽文本为 label，属性对齐 items 字段；
      嵌套子元素递归为 children。children 内分隔线仅子元素通道支持；items JSON 通道的
      children 不支持分隔线——parseEntry 会过滤无 label 条目） */
  private childToSidebarItem(el: Element): SidebarItem {
    const item: SidebarItem = {
      label: this.childLabel(el),
      value: el.getAttribute('value') ?? '',
    }
    const icon = el.getAttribute('icon')
    if (icon) item.icon = icon
    const iconColor = el.getAttribute('icon-color')
    if (iconColor) item.iconColor = iconColor
    const group = el.getAttribute('group')
    if (group) item.group = group
    const badge = el.getAttribute('badge')
    if (badge) {
      // 数字语义：纯数字字符串转 number，其余保留 string（对齐 SidebarItem.badge 的 string|number）
      item.badge = /^\d+$/.test(badge) ? Number(badge) : badge
    }
    const avatar = el.getAttribute('avatar')
    if (avatar) item.avatar = avatar
    const avatarText = el.getAttribute('avatar-text')
    if (avatarText) item.avatarText = avatarText
    const avatarColor = el.getAttribute('avatar-color')
    if (avatarColor) item.avatarColor = avatarColor
    if (el.hasAttribute('disabled')) item.disabled = true
    const children = this.parseChildLevel(el.children)
    if (children.length > 0) item.children = children as SidebarItem[]
    return item
  }

  /** 默认插槽 label 文本：跳过嵌套数据载体元素（其文本属于子菜单而非 label） */
  private childLabel(el: Element): string {
    let text = ''
    for (const node of el.childNodes) {
      if (node instanceof Element) {
        const tag = node.tagName
        if (tag === 'OAS-SIDEBAR-ITEM' || tag === 'OAS-SIDEBAR-DIVIDER') continue
      }
      text += node.textContent ?? ''
    }
    return text.trim()
  }

  /**
   * 子元素通道观察器：只监听 light DOM 子元素（数据载体增删/属性/文本变化 → 重解析）。
   * 组件自身动作不写 light DOM，无需自引用守卫；挂 update() 首行（断开重连后重建，幂等）。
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
      attributeFilter: [...CHILD_ATTR_FILTER],
    })
    this.childObserver = observer
    this.onCleanup(() => {
      observer.disconnect()
      this.childObserver = null
    })
  }

  /** 桌面折叠切换：受控属性 + 派发事件供宿主响应 */
  private toggleCollapsed(): void {
    const collapsed = this.hasAttr('collapsed')
    if (collapsed) this.removeAttribute('collapsed')
    else this.setAttribute('collapsed', '')
    this.emit('collapse', { collapsed: !collapsed })
    this.update()
  }

  /**
   * 公开：编程打开移动抽屉，等价于点击内置触发按钮（`part="trigger"`）。
   * 仅移动端生效：桌面态设置后由 update 立即回收，不残留浮层；已打开时幂等。
   * 写入 `drawer-open` 受控属性，宿主可观察/回写；不额外派发事件（沿用既有语义）。
   */
  public openDrawer(): void {
    if (this.hasAttr('drawer-open')) return
    this.setAttribute('drawer-open', '')
    this.update()
  }

  /**
   * 公开：编程关闭移动抽屉，等价于点击遮罩 / 关闭按钮 / 按 Esc。
   * 未打开时幂等；移除 `drawer-open` 受控属性，宿主可观察/回写。
   */
  public closeDrawer(): void {
    if (!this.hasAttr('drawer-open')) return
    this.removeAttribute('drawer-open')
    this.update()
  }
}
