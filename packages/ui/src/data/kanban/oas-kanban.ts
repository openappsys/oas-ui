import { OASElement } from '@oas-ui/core/oas-element'
import { isRtl } from '../../shared/direction.js'
import { devWarn } from '../../shared/dev-warn.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { HeightCache, computeDynamicWindow } from '../virtual-list/dynamic-height.js'

/** 列定义：`columns` 属性（JSON）元素结构 */
export interface KanbanColumn {
  key: string
  title: string
  /** WIP 限制：列卡片数（泳道模式下跨带合计）超过该值 → 列头计数转 warning 色 + data-over-limit 标记（提示语义非阻断，拖入照常落定）；缺省/0/负数 = 不限制 */
  limit?: number
  /** 可选强调色：CSS 颜色或 token（如 `var(--oas-color-danger)`）——列头顶部 3px 横条；
   *  缺省无强调（零视觉变化）。颜色是装饰，不承载唯一信息 */
  color?: string
  /** 可选列合计值（数值）：存在时列底渲染合计行（label 走 i18n kanban.total）；缺席/非有限数值不渲染。
   *  数值由宿主业务定义（工时/金额等），随宿主数据更新重新渲染（走既有数据通道，无新事件） */
  summary?: number
}

/** 卡片：`cards` 属性（JSON）元素结构——`id` 唯一标识、`column` 为所属列 key，其余字段任意 */
export type KanbanCard = Record<string, unknown> & {
  /** 可选强调色：CSS 颜色或 token（如 `var(--oas-color-danger)`）——卡片内嵌左侧 3px 竖条；
   *  缺省无强调（零视觉变化）。颜色是装饰，不承载唯一信息 */
  color?: string
}

/**
 * 自定义卡片渲染（renderCard property 函数通道）：`(card) => Node | string`。
 * 返回 Node 直接挂载；返回字符串按 textContent 渲染（防注入，不解析 HTML）。
 * 函数不可序列化：不进 observedAttributes / SSR 快照（文档注明）。
 */
export type KanbanCardRenderer = (card: KanbanCard) => Node | string

/** oas-change 事件 detail 契约：id 为卡片标识，from/to 为列 key，index 为落点在目标列的位置 */
export interface KanbanChangeDetail {
  id: string
  from: string
  to: string
  index: number
  /** 多选批量移动（多选拖拽）才有：全部选中卡 id（按数据序，ids[0] === id）；单卡移动不带本字段 */
  ids?: string[]
  /** 跨泳道落定才有：泳道字段值 from → to（原始值口径，空值泳道为 ''）；同带移动不带本字段 */
  swimlane?: { from: string; to: string }
}

/** oas-column-reorder 事件 detail 契约：from/to 为移动列的原/新位次（新位次 = 重排后该列最终所在下标），keys 为重排后的列 key 全序 */
export interface KanbanColumnReorderDetail {
  from: number
  to: number
  keys: string[]
}

/** oas-collapse-change 事件 detail 契约：columnId 为列 key，collapsed 为切换后的折叠状态 */
export interface KanbanCollapseChangeDetail {
  columnId: string
  collapsed: boolean
}

// 列体虚拟化的阈值/取值。
//
// 只有「列体是真滚动视口」（宿主有高度约束 → 列体有确定高度 + 内容溢出）时才虚拟化；
// 宿主无高度约束时列体按内容自长（既有行为），虚拟化无意义——运行期由 isScrollViewport 判定。
/** 视口高度下限：clientHeight 低于此视为不可测/无约束（happy-dom、列体未布局），回落全量渲染 */
const MIN_MEASURABLE_VIEWPORT = 10
/** 卡片预估步距默认值（卡高 + 列内 gap）：未实测卡片的兜底初值，可经 card-estimate 属性 /
 *  --oas-kanban-card-step CSS 变量覆盖（属性 > 变量 > 此默认；唯一真源，经 cardEstimate() 进 HeightCache.configure） */
const ESTIMATED_CARD_STEP = 68
/** 上下预渲染卡数（缓冲，滚动方向切换不出现空白） */
const CARD_WINDOW_BUFFER = 6
/** 列内 gap 兜底值（getComputedStyle 不可用时；等于 --oas-space-2） */
const CARD_GAP_FALLBACK = 8
/** 卡片优先级强调色变量名：内联写在卡片上，`.card::before` 竖条读取（缺省透明） */
const CARD_COLOR_VAR = '--oas-kanban-card-color'
/** 列优先级强调色变量名：内联写在列容器/列头上，`.column-head::before` 横条读取（缺省透明） */
const COLUMN_COLOR_VAR = '--oas-kanban-column-color'

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
}
/* 尊重 [hidden] 语义：:host display:block 会覆盖 UA 的 [hidden]{display:none}，需显式补 */
:host([hidden]) {
  display: none;
}
.kanban {
  display: flex;
  gap: var(--oas-space-3);
  align-items: stretch;
  /* 高度约束（「列体独立纵向滚动」文档行为的前提）：板体吃满宿主高度，列才有确定高度
     可供列体内滚；宿主无 height 时 100% 解析为 auto（内容高），零影响。
     缺此行板体按内容自长溢出宿主盒子，会盖住宿主后续兄弟内容（实抓） */
  height: 100%;
}
/* 泳道模式：板体纵向排布（列头行 + 各泳道带横贯）；宿主设 height 时带内容超高由板体
   自身纵向滚动兜底（带不内滚）——宿主无 height 时内容自适应无滚动条，零影响 */
.kanban.swimlane {
  flex-direction: column;
  gap: var(--oas-space-3);
  overflow-y: auto;
}
.column {
  flex: 1 1 0;
  min-width: var(--oas-kanban-column-min-width, 220px);
  display: flex;
  flex-direction: column;
  background: var(--oas-color-bg-hover);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  overflow: hidden;
}
.column-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
  background: var(--oas-color-bg-hover);
  border-bottom: 1px solid var(--oas-color-border);
}
/* 列优先级强调色（可选列字段 color）：列头顶部 3px 横条，逻辑属性横贯（RTL 自动镜像）；
   缺色时透明（默认零视觉变化）；伪元素不参与命中，不改变列宽/布局。颜色是装饰，不承载唯一信息 */
.column-head::before {
  content: '';
  position: absolute;
  inset-inline: 0;
  top: 0;
  height: 3px;
  background: var(--oas-kanban-column-color, transparent);
  /* 跟随列头圆角：普通模式列头无圆角（由 .column overflow 裁切），泳道模式列头独立圆角 */
  border-radius: inherit;
  pointer-events: none;
}
/* 泳道模式：列头行内的列头是独立小容器（整边框），宽度与列单元格对齐 */
.lane-header {
  display: flex;
  gap: var(--oas-space-3);
}
.lane-header .column-head {
  flex: 1 1 0;
  min-width: var(--oas-kanban-column-min-width, 220px);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  border-bottom: 1px solid var(--oas-color-border);
}
.column-title {
  min-width: 0;
  font-weight: var(--oas-font-weight-medium, 500);
  font-size: var(--oas-font-size-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.column-count {
  flex: none;
  min-width: 20px;
  margin-inline-start: auto;
  padding: 0 var(--oas-space-1);
  text-align: center;
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  background: var(--oas-color-bg);
  border-radius: var(--oas-radius-full, 999px);
}
/* WIP 超限：计数转 warning 色（明暗两套 token 由主题提供，保证可读） */
.column-count.over-limit {
  color: var(--oas-color-warning-text);
}
/* 列头拖拽手柄（列重排）：HTML5 DnD；键盘 ←/→ 亦可换序 */
.column-drag {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-xs, 4px);
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: grab;
}
.column-drag:active {
  cursor: grabbing;
}
.column-drag:hover,
.column-drag:focus-visible {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.column-drag:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.column-drag svg {
  display: block;
  width: 12px;
  height: 12px;
}
/* 列拖动视觉：源列头淡化 + 列间插入指示线（与卡片拖拽同视觉语言：inset 主色线，方向换轴为纵向） */
.column-head.drag-source {
  opacity: 0.45;
}
.column-head.drop-before {
  box-shadow: inset 3px 0 0 var(--oas-color-primary);
}
.column-head.drop-after {
  box-shadow: inset -3px 0 0 var(--oas-color-primary);
}
/* RTL 逻辑方向化：列间指示线 before/after 视觉镜像（落点判定已按 dir 翻转，此处对齐视觉） */
:host([data-rtl]) .column-head.drop-before {
  box-shadow: inset -3px 0 0 var(--oas-color-primary);
}
:host([data-rtl]) .column-head.drop-after {
  box-shadow: inset 3px 0 0 var(--oas-color-primary);
}
/* 触屏列移动按钮：prev/next 语义 = 向 inline-start/end 移（prev 恒 DOM -1 / next 恒 +1——
   LTR 视觉左/右、RTL 视觉右/左，均向 start/end，无方向分支）。RTL 镜像全部在表现层：
   图标按执行方向互换、aria-label 读对侧文案（图标/执行/读屏三者一致） */
/* 触屏列移动按钮：coarse 显示，边界项 aria-disabled（PC 态 display:none 零影响） */
.column-nav {
  flex: none;
  display: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-xs, 4px);
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
}
.column-nav:hover,
.column-nav:focus-visible {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.column-nav:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.column-nav[aria-disabled='true'] {
  opacity: 0.45;
  cursor: default;
}
.column-nav[aria-disabled='true']:hover {
  color: var(--oas-color-text-secondary);
  background: transparent;
}
.column-nav svg {
  display: block;
  width: 12px;
  height: 12px;
}
@media (pointer: coarse) {
  .column-nav {
    display: inline-flex;
  }
}
/* 列折叠按钮（collapsible 开启时出现于列头；泳道模式不渲染——带矩阵无窄条形态）：
   chevron 指 inline-start（收起方向），RTL 按 data-rtl 镜像 */
.column-collapse {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-xs, 4px);
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
}
.column-collapse:hover,
.column-collapse:focus-visible {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.column-collapse:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.column-collapse svg {
  display: block;
  width: 12px;
  height: 12px;
}
:host([data-rtl]) .column-collapse svg {
  transform: scaleX(-1);
}
/* 折叠窄条：纵向列名 + 卡片数（点击整条展开）；宽度收窄后其余列 flex:1 自动占满剩余空间。
   窄条不接受拖入（无列体容器，落点查询 .column-body/.lane-cell 不命中） */
.column-rail {
  flex: 0 0 auto;
  width: var(--oas-kanban-rail-width, 44px);
  min-height: var(--oas-kanban-column-min-height, 60px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-1);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
  font: inherit;
  cursor: pointer;
  overflow: hidden;
}
.column-rail:hover,
.column-rail:focus-visible {
  border-color: var(--oas-color-border-strong);
  color: var(--oas-color-primary);
}
.column-rail:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 纵向列名：中文直立、拉丁随书写模式旋转（text-orientation: mixed），超高省略 */
.rail-title {
  max-height: var(--oas-kanban-rail-title-max-height, 180px);
  overflow: hidden;
  writing-mode: vertical-rl;
  text-orientation: mixed;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-weight: var(--oas-font-weight-medium, 500);
  font-size: var(--oas-font-size-sm);
}
.rail-count {
  flex: none;
  margin-top: auto;
  min-width: 20px;
  padding: 0 var(--oas-space-1);
  text-align: center;
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  background: var(--oas-color-bg);
  border-radius: var(--oas-radius-full, 999px);
}
/* 列合计行（列定义 summary 存在时列底渲染；summary 缺席零渲染零视觉变化） */
.column-summary {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oas-space-2);
  padding: var(--oas-space-2) var(--oas-space-3);
  border-top: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg-hover);
  font-size: var(--oas-font-size-sm);
}
.summary-label {
  color: var(--oas-color-text-secondary);
}
.summary-value {
  font-weight: var(--oas-font-weight-medium, 500);
  font-variant-numeric: tabular-nums;
  color: var(--oas-color-text-primary);
}
/* 列体独立纵向滚动：高度约束来自宿主（:host 设 height / 容器拉伸） */
.column-body {
  flex: 1;
  min-height: var(--oas-kanban-column-min-height, 60px);
  padding: var(--oas-space-2);
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-2);
  overflow-y: auto;
  /* 虚拟化窗口重建（上下占位 + 卡片增删）会触发 Chrome 滚动锚定，把滚轮增量逐帧放大成
     加速循环（滚一下直接到底），必须禁用锚定（同 oas-virtual-list 先例） */
  overflow-anchor: none;
}
/* 列体虚拟化：窗口外的卡片用上下占位撑起（列内滚动范围与全量渲染一致）。
   占位高度（该侧未渲染卡片的步距合计）与 margin-top（抵消 flex gap，使占位高恰等于真实卡片
   偏移）由 JS 按实测行高/gap 写内联；pointer-events:none 保证点击/拖拽落点穿透到列体 */
.column-body > .vpad {
  flex: none;
  width: 100%;
  pointer-events: none;
}
.card {
  position: relative;
  background: var(--oas-color-bg-elevated);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  padding: var(--oas-space-2) var(--oas-space-3);
  font-size: var(--oas-font-size-sm);
  cursor: grab;
}
/* 卡片优先级强调色（可选卡片字段 color）：3px 内嵌左侧竖条（inset-inline-start 逻辑属性，
   RTL 自动镜像到右侧）；缺色时透明（默认零视觉变化）；伪元素不参与命中、不改变盒模型。
   只做侧边强调条，不整卡改背景/边框（避免噪音与对比度风险）。颜色是装饰，不承载唯一信息 */
.card::before {
  content: '';
  position: absolute;
  inset-inline-start: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--oas-kanban-card-color, transparent);
  border-start-start-radius: var(--oas-radius-sm);
  border-end-start-radius: var(--oas-radius-sm);
  pointer-events: none;
}
.card[draggable='true']:active {
  cursor: grabbing;
}
.card:hover {
  border-color: var(--oas-color-border-strong);
}
.card:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 多选选中态：token 色描边 + 主色弱底（color-mix 与 badge/button 同机制，暗色自适应） */
.card[data-selected] {
  border-color: var(--oas-color-primary);
  background: color-mix(in srgb, var(--oas-color-primary) 8%, var(--oas-color-bg-elevated));
}
.card-title {
  display: block;
  /* 右侧让位触屏移动按钮（coarse 下可见） */
  padding-inline-end: var(--oas-space-4);
}
/* 拖拽源淡化 + 落点插入指示线（与表格行拖拽同视觉语言：inset 主色线） */
.card.drag-source {
  opacity: 0.45;
}
.card.drop-before {
  box-shadow: inset 0 2px 0 var(--oas-color-primary);
}
.card.drop-after {
  box-shadow: inset 0 -2px 0 var(--oas-color-primary);
}
.column-body.drop-tail,
.lane-cell.drop-tail {
  box-shadow: inset 0 -2px 0 var(--oas-color-primary);
}
.empty-column,
.empty-cell {
  border: 1px dashed var(--oas-color-border-strong);
  border-radius: var(--oas-radius-sm);
  padding: var(--oas-space-4);
  text-align: center;
  color: var(--oas-color-text-secondary-strong);
  font-size: var(--oas-font-size-sm);
}
/* 泳道带：横向分带横贯各列（带头行 + 列单元格矩阵） */
.lane {
  background: var(--oas-color-bg-hover);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  overflow: hidden;
}
.lane-head {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: var(--oas-space-1) var(--oas-space-3);
  background: var(--oas-color-bg-hover);
  border-bottom: 1px solid var(--oas-color-border);
}
.lane-label {
  font-weight: var(--oas-font-weight-medium, 500);
  font-size: var(--oas-font-size-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lane-count {
  flex: none;
  min-width: 20px;
  padding: 0 var(--oas-space-1);
  text-align: center;
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  background: var(--oas-color-bg);
  border-radius: var(--oas-radius-full, 999px);
}
/* 折叠箭头：默认横向 ›，展开态旋成纵向下（与 table 分节头同语义） */
.lane-toggle {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-xs, 4px);
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
  transition: transform var(--oas-transition-base, 0.2s) var(--oas-ease-out, ease-out);
}
.lane-toggle.open {
  transform: rotate(90deg);
}
.lane-toggle:hover,
.lane-toggle:focus-visible {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.lane-toggle:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.lane-body {
  display: flex;
  gap: var(--oas-space-3);
  padding: var(--oas-space-2);
}
.lane.lane-collapsed .lane-body {
  display: none;
}
.lane-cell {
  flex: 1 1 0;
  min-width: var(--oas-kanban-column-min-width, 220px);
  min-height: var(--oas-kanban-column-min-height, 60px);
  display: flex;
  flex-direction: column;
  gap: var(--oas-space-2);
}
/* 触屏移动按钮：HTML5 DnD（dragstart）触屏不可用，coarse 下提供移动菜单替代。
   PC 态 display:none 零视觉/无障碍影响；箭头为原创内联 SVG */
.card-move {
  display: none;
  position: absolute;
  top: 2px;
  inset-inline-end: 2px;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: var(--oas-radius-xs, 4px);
  background: transparent;
  color: var(--oas-color-text-secondary);
  cursor: pointer;
}
.card-move svg {
  display: block;
  width: 12px;
  height: 12px;
}
.card-move:hover,
.card-move:focus-visible {
  color: var(--oas-color-primary);
  background: var(--oas-color-bg-hover);
}
.card-move:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
@media (pointer: coarse) {
  .card-move {
    display: inline-flex;
  }
}
/* 触屏移动菜单：fixed 浮层（不受列体 overflow 裁剪），Esc/外点/滚动关闭 */
.move-menu {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + 1000);
  min-width: 120px;
  max-height: 260px;
  overflow: auto;
  padding: var(--oas-space-1);
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-md);
}
.move-menu [role='menuitem'] {
  display: block;
  width: 100%;
  text-align: start;
  padding: var(--oas-space-1) var(--oas-space-2);
  border: none;
  border-radius: var(--oas-radius-sm);
  background: transparent;
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-sm);
  cursor: pointer;
  white-space: nowrap;
}
.move-menu [role='menuitem']:hover {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-primary);
}
.move-menu [role='menuitem']:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.move-menu [role='menuitem'][aria-disabled='true'] {
  opacity: 0.45;
  cursor: default;
}
.move-menu [role='menuitem'][aria-disabled='true']:hover {
  background: transparent;
  color: var(--oas-color-text-primary);
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .column-drag:focus-visible,
  .column-nav:focus-visible,
  .column-collapse:focus-visible,
  .column-rail:focus-visible,
  .card:focus-visible,
  .lane-toggle:focus-visible,
  .card-move:focus-visible,
  .move-menu [role='menuitem']:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 移动按钮图标（原创内联 SVG：上下双箭头，组件专属语义美术） */
const MOVE_ICON =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 6l3-3 3 3M5 10l3 3 3-3"/></svg>'

/** 列拖拽手柄图标（原创内联 SVG：2×3 握点阵） */
const DRAG_ICON =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="5.5" cy="3.5" r="1.2"/><circle cx="10.5" cy="3.5" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12.5" r="1.2"/><circle cx="10.5" cy="12.5" r="1.2"/></svg>'

/** 列移动按钮图标（原创内联 SVG：左/右单箭头） */
const NAV_LEFT_ICON =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 3L5 8l5 5"/></svg>'
const NAV_RIGHT_ICON =
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 3l5 5-5 5"/></svg>'

/** 列折叠按钮图标（与移动按钮同语言的单 chevron，指 inline-start 收起方向；RTL 由 CSS 镜像） */
const COLLAPSE_ICON = NAV_LEFT_ICON

/** 卡片拖拽落点（目标列 key + 目标泳道值（无泳道为 null）+ 视觉插入位） */
interface KanbanDropTarget {
  column: string
  lane: string | null
  index: number
}

/**
 * 列体虚拟化状态（按列 key 缓存）。
 * - cache：高度表（每项 = 卡高 + 列内 gap 的「步距」，动态行高实测回写）；
 * - start/end：上次渲染的窗口（窗口未变则跳过 DOM 重建）；
 * - mode：full = 全量渲染（视口不可测/内容不溢出/列体非滚动视口）；window = 窗口 + 上下占位。
 */
interface KanbanColumnVirtualState {
  cache: HeightCache
  start: number
  end: number
  mode: 'full' | 'window'
}

/**
 * 列卡片只读视图：窗口渲染只需要「列内卡数」与「按位取卡」两个能力。
 * 滚动帧热路径用索引切片视图（columnCards：按 columnIndex 下标间接访问 _cards），
 * 避免每帧把该列卡片全量过滤/复制成数组（单列 10 万卡 = 每帧 10 万次 filter）。
 * 视图仅在单次同步调用栈内创建并消费（不跨帧持有——_cards 变更必经 update() 重建索引）。
 */
interface KanbanColumnCards {
  readonly length: number
  /** 第 index 张（列内绝对位次）；越界返回 undefined（与数组取值同语义） */
  at(index: number): KanbanCard | undefined
}

/**
 * oas-kanban —— 看板（列 + 卡片拖拽）。
 *
 * 数据通道（与 oas-table 惯例一致：attribute JSON + property 双通道，非受控回写 + attribute 反射）：
 * - `columns`：JSON 数组 `[{ key, title, limit? }]` 列定义（limit 为 WIP 限制，提示语义）；
 * - `cards`：JSON 数组 `[{ id, column, title, ...任意字段 }]`，`column` 为所属列 key；
 * - 拖放后改写数据并**回写 cards attribute**，同时派发 `oas-change`；
 * - `renderCard` property 函数在场时数据不反射回 attribute（内存持有，函数不可序列化）；
 * - 列重排回写 columns attribute（列定义无函数通道，恒反射）。
 * - `card-estimate`：未测卡片的预估步距 px（默认 68；非法/≤0 回落默认）——列体虚拟化
 *   首帧/未测区窗口与占位的估算基准，实测回写后自动收敛真值；亦可经 CSS 变量
 *   `--oas-kanban-card-step` 兜底（属性优先于变量；变量变更经任一 update 通道生效）。
 *
 * 交互：
 * - 卡片 HTML5 DnD 拖拽：换列 + 列内排序；落点插入指示线；拖回原位零操作；
 * - 卡片多选：Ctrl/Cmd+点击逐枚切换、Shift+点击同单元格（同列同泳道带）范围选；
 *   多选拖拽任选一枚 → 全部选中卡移动到落点（一条 oas-change，detail 加 ids）；
 *   空白处点击 / Esc 清空多选；普通点击 = 单选该枚；
 * - 列拖拽重排：列头手柄 HTML5 DnD（键盘 ←/→ 同效）→ 派发 `oas-column-reorder`（from/to/keys）；
 * - 触屏降级：卡片移动按钮 + 列头左移/右移按钮（pointer:coarse 显示，边界 aria-disabled）；
 * - 泳道：`swimlane-by="字段key"` 按字段值横向分带（带头：字段值 + 计数 + 折叠箭头，
 *   默认全展开，折叠状态在数据变化时保留）；跨带拖拽 = 改泳道字段值；
 *   拖拽悬停折叠带头自动展开（只切类不重建 DOM，拖拽不中断）；
 * - WIP 限制：列 `limit` 超限 → 列头计数 warning 色 + data-over-limit 标记（提示非阻断）；
 * - 列折叠：`collapsible`（在场布尔，默认关——默认视觉零变化）开启后普通模式列头出现折叠按钮，
 *   点击把列折叠为窄条（纵向列名 + 卡片数，点击窄条展开）；折叠状态在数据变化时保留；
 *   `collapsed-columns`（JSON 字符串数组，列 key）为宿主受控折叠集合：宿主写属性 → 解析进折叠
 *   集合并重建（受控写回）；用户折叠/展开交互只派发 `oas-collapse-change`、不写回属性
 *   （受控输入通道，pull-refresh `refreshing` 同口径——宿主监听事件自行决定是否回写）；
 *   非法 JSON/非数组静默回退空集 + 一次 devWarn（合法值解析成功重置告警标志）；
 *   泳道模式下不提供列折叠（带矩阵无窄条形态），该属性无效果；
 * - 列合计：列定义 `summary`（数值）存在时列底渲染合计行（label 走 i18n `kanban.total`）；
 *   `summary` 缺席/非有限数值的列不渲染（多列各自独立）；数值随宿主数据更新重新渲染；
 *   泳道模式下不渲染合计行（列已拆入带，无列底）；
 * - 键盘可达：卡片 tabindex=0（listitem）；非空列体/单元格 role=list + aria-label（空不带 list 语义）；
 *   卡片 aria-posinset/aria-setsize 携带「容器内绝对位次 + 全量数」（虚拟化下读屏不把渲染窗口当整列）；
 * - 空列/空单元格占位走 i18n（`kanban.emptyColumn`），`empty-column-text` 属性可覆盖；
 *   泳道空值归「（空）」带（`kanban.groupEmpty`，与 table 分组空值同语义）。
 *
 * 事件（bubbles + composed）：
 * - `oas-change`：拖放/菜单移动落定后派发，detail `{ id, from, to, index, ids?, swimlane? }`——
 *   from/to 为列 key，index 为落点在目标列的插入位（移除移动卡后的口径）；
 *   多选拖拽加 ids（全部选中 id，首枚与 id 一致）；跨泳道落定加 swimlane { from, to }。
 * - `oas-column-reorder`：列重排落定后派发，detail `{ from, to, keys }`。
 * - `oas-collapse-change`：列折叠/展开后派发，detail `{ columnId, collapsed }`（columnId 为列 key）。
 */
export class OASKanban extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'columns',
      'cards',
      'empty-column-text',
      'swimlane-by',
      'dir',
      'card-estimate',
      'collapsible',
      'collapsed-columns',
      'portal',
    ]
  }

  private _columns: KanbanColumn[] = []
  private _cards: KanbanCard[] = []
  /** 已解析的 cards attribute 原文（变化才重解析，renderCard 在场不阻断首帧解析） */
  private _cardsRaw = ''
  /** renderCard property 函数在场：数据内存持有，不反射 cards attribute（同 table 函数列先例） */
  private _renderCard: KanbanCardRenderer | null = null
  /** 已解析的 swimlane-by 值缓存（变化时清空泳道折叠残留，同 table group-by 先例） */
  private _swimlaneByCache: string | null = null
  /** 已解析的 collapsed-columns attribute 原文（变化才重解析——受控输入通道：
   *  用户折叠交互只改内部集合不写回属性，原文未变时内部态保留） */
  private _collapsedColumnsRaw: string | null = null
  /** 非法 collapsed-columns 已告警标志（合法值解析成功重置——一次 devWarn，json-viewer expanded 同口径） */
  private collapsedWarned = false

  /** 卡片多选选中集（id；内部状态不进 attribute，Esc/空白点击/普通点击/移动落定清空） */
  private selectedIds = new Set<string>()
  /** 范围选锚点（最后点击的卡片 id） */
  private anchorId = ''
  /** 泳道折叠状态（原始字段值集合，''=空值带；数据变化保留，swimlane-by 变化清空） */
  private collapsedLanes = new Set<string>()

  /** 列折叠状态（列 key 集合；collapsible 关闭时不渲染窄条；数据变化保留，列删除后残留无害） */
  private collapsedSet = new Set<string>()

  /** 拖拽源卡片 id 集（多选拖拽为全部选中 id；空 = 无进行中卡片拖拽；不依赖 dataTransfer——部分环境 DragEvent 不带） */
  private dragIds: string[] = []
  /** 拖拽源卡片所在列 key 集（列体虚拟化：这些列的窗口在拖拽期间冻结，避免重建 DOM 中断拖拽） */
  private dragSourceColumns = new Set<string>()
  /** 列拖拽起始位次（-1 = 无进行中列拖拽）与落点位次（移除后插入位） */
  private colDragFrom = -1
  private colDropTo = -1
  /** 最近一次卡片 dragover 计算的落点（目标列 + 泳道 + 视觉插入位），drop 时据此落定 */
  private dropTarget: KanbanDropTarget | null = null
  /** 触屏移动菜单：当前打开的卡片 id 与锚点按钮（同一时刻至多一个） */
  private menuCardId = ''
  private menuAnchor: HTMLButtonElement | null = null
  /** portal 会话：默认开启——移动菜单移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private menuSession: OverlayPortalSession | null = null

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  // ==================== 列体虚拟化（大列只渲染可视窗口） ====================

  /** 各列虚拟化状态（按列 key；update() 重建整板时清空重算，防卡片顺序变化后高度表错位） */
  private columnStates = new Map<string, KanbanColumnVirtualState>()
  /** 滚动合帧待处理列 key（同帧多次滚动合并为一次窗口重算） */
  private pendingVirtualColumns = new Set<string>()
  private virtualRaf = 0
  /** 卡片高度实测观察器（窗口内卡片；无 ResizeObserver 环境安全跳过，退回预估值） */
  private cardResizeObserver: ResizeObserver | null = null
  /** 板体尺寸观察器（宿主高度/窗口尺寸变化后重算各列窗口） */
  private boardResizeObserver: ResizeObserver | null = null
  /** 诊断计数：列体窗口实际渲染次数（窗口未变的滚动/重算不增，供测试断言「不重建」） */
  private columnWindowPaints = 0
  /** 诊断计数（仅内部诊断，测试断言用）：索引视图取卡次数——滚动帧窗口同步只按索引切片访问
   *  窗口内卡片（O(窗口)），该计数不随卡总量增长（修复前 syncColumnWindow 每帧全量 filter） */
  private columnWindowScans = 0
  /** 按列卡片索引（列 key → _cards 下标数组，保持数据序）：update() 时一次性重建——滚动帧
   *  窗口同步据此切片访问（O(窗口)），不再每帧对 _cards 全量 filter；列顺序/卡片顺序/
   *  data-index 绝对位次/拖拽落点/计数/WIP 语义与实时 filter 完全一致 */
  private columnIndex = new Map<string, number[]>()
  /** 未测卡片预估步距的 CSS 变量兜底缓存（--oas-kanban-card-step 原文）：update() 时读一次，
   *  滚动帧/实测回写热路径不再读样式（getComputedStyle 有强制样式计算开销，不进每帧） */
  private cardStepVarCache: string | null = null

  get columns(): KanbanColumn[] {
    return this._columns
  }
  set columns(value: KanbanColumn[] | string) {
    this.setAttribute('columns', typeof value === 'string' ? value : JSON.stringify(value))
  }

  get cards(): KanbanCard[] {
    return this._cards
  }
  set cards(value: KanbanCard[] | string) {
    if (typeof value === 'string') {
      this.setAttribute('cards', value)
      return
    }
    if (this._renderCard) {
      // renderCard 在场：函数不可序列化、数据不反射 attribute——直接内存持有
      this._cards = Array.isArray(value) ? value.slice() : []
      this.runUpdateAndNotify()
      return
    }
    this.setAttribute('cards', JSON.stringify(value))
  }

  /**
   * @apiProperty 自定义卡片渲染：`(card) => Node | string`（函数无法用 attribute 表达；
   * 在场时数据不反射 cards attribute——函数不可序列化，数据由宿主持有）。
   * 返回 Node 直接挂载；返回字符串按纯文本渲染（防注入）。置 null 恢复默认 title 渲染。
   */
  get renderCard(): KanbanCardRenderer | null {
    return this._renderCard
  }
  set renderCard(fn: KanbanCardRenderer | null) {
    this._renderCard = typeof fn === 'function' ? fn : null
    this.runUpdateAndNotify()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="kanban" part="kanban"></div>
    `
  }

  /** 真水合：校验 SSR 快照结构（看板容器与列/泳道存在）后直接接管，跳过 shadow 重建（oas-table 同款先例） */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.kanban')) return false
    if (!this.shadow.querySelector('.column') && !this.shadow.querySelector('.lane')) return false
    this.bind()
    return true
  }

  /** 断开重连重绑（core onReconnect 钩子）：bind() 幂等重入——shadow 根委托全部类字段
      引用（addEventListener 规范去重），cleanup 断开已清空故重新注册 */
  protected override onReconnect(): void {
    this.bind()
  }

  /** 缓存节点引用 + 事件委托绑定 + 注册清理（render/hydrate/onReconnect 共用路径） */
  private bind(): void {
    const root = this.shadow
    // 拖拽事件委托到 shadow 根：列/卡片/泳道重建无需重绑（dragstart 触屏不可用，触屏走按钮）
    root.addEventListener('dragstart', this.handleDragStart)
    root.addEventListener('dragover', this.handleDragOver)
    root.addEventListener('drop', this.handleDrop)
    root.addEventListener('dragend', this.handleDragEnd)
    // 点击委托：触屏移动按钮开菜单 / 菜单项落定 / 列移动按钮 / 泳道折叠 / 卡片多选
    root.addEventListener('click', this.handleClick)
    // shadow 内滚动（列体 overflow-y）必须另挂 shadow 根：scroll 是 non-composed 事件，
    // 不跨 shadow 边界——document capture 收不到列体滚动（实证），菜单会悬停原地脱锚
    root.addEventListener('scroll', this.handleDocumentScroll, true)
    // Esc 关菜单/清多选 + 列手柄键盘换序（shadow 内 keydown 不冒泡出宿主，shadow 根监听够用）
    root.addEventListener('keydown', this.handleKeydown)
    // 列体虚拟化：卡片高度实测 + 板体尺寸变化重算（SSR/无 ResizeObserver 环境安全跳过）
    if (typeof ResizeObserver !== 'undefined') {
      if (!this.cardResizeObserver) {
        this.cardResizeObserver = new ResizeObserver((entries) => this.handleCardResize(entries))
      }
      if (!this.boardResizeObserver) {
        this.boardResizeObserver = new ResizeObserver(() => this.scheduleVirtualSync([]))
      }
    }
    const board = root.querySelector('.kanban')
    if (board) this.boardResizeObserver?.observe(board)
    this.onCleanup(() => {
      // 只关菜单（closeMenu 内部顺带摘 document 级监听——监听生命周期跟菜单走，
      // openMenu 挂 / closeMenu 摘；重连后再开菜单自然重挂，无「断开摘除后重连失效」）
      this.closeMenu()
      // 列体虚拟化：撤销合帧回调与观察器（重连由 bind 幂等重挂）
      if (this.virtualRaf) cancelAnimationFrame(this.virtualRaf)
      this.virtualRaf = 0
      this.pendingVirtualColumns.clear()
      this.cardResizeObserver?.disconnect()
      this.cardResizeObserver = null
      this.boardResizeObserver?.disconnect()
      this.boardResizeObserver = null
    })
  }

  /** document 级外点/滚动关菜单监听：openMenu 时挂、closeMenu 时摘（幂等）——
      监听生命周期跟菜单走而非组件 bind（组件断开重连后 bind 不重跑，挂 bind 里会永久失效） */
  private menuDocBound = false
  private bindMenuDocument(): void {
    if (this.menuDocBound) return
    this.menuDocBound = true
    addOutsideDismiss(this.handleOutsideClick)
    document.addEventListener('scroll', this.handleDocumentScroll, true)
  }
  private unbindMenuDocument(): void {
    if (!this.menuDocBound) return
    this.menuDocBound = false
    removeOutsideDismiss(this.handleOutsideClick)
    document.removeEventListener('scroll', this.handleDocumentScroll, true)
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.runUpdateAndNotify()
  }

  protected override update(): void {
    // RTL 逻辑方向化钩子：列重排落点/指示线/键盘 ←→/触屏按钮按 data-rtl 镜像（库先例）
    this.toggleAttribute('data-rtl', isRtl(this))
    // 卡片预估步距的 CSS 变量兜底：update() 读一次并缓存（本方法内后续 configure/窗口/占位
    // 全部走缓存值，滚动帧热路径不再碰 getComputedStyle）。CSS 变量无内建变更通知——宿主
    // 改变量后经任一触发 update 的通道（属性/数据/locale/config/重连）自然重算窗口与占位
    this.cardStepVarCache =
      typeof getComputedStyle === 'function' ? getComputedStyle(this).getPropertyValue('--oas-kanban-card-step') : null
    // 数据重渲染前先关菜单（菜单项引用的列/卡序即将重建，防孤儿态）
    this.closeMenu()
    this.parse()
    // 按列索引一次性重建（此时 _cards 已最新）：滚动帧窗口同步按索引切片 O(窗口)，
    // 不再每帧对 _cards 全量 filter
    this.rebuildColumnIndex()
    const board = this.shadow.querySelector<HTMLElement>('.kanban')
    if (!board) return
    // 整板重建前记录各列滚动位置：数据变更（含拖拽落定回写）不该把列体滚回顶部
    const scrollPos = new Map<string, number>()
    for (const colEl of board.querySelectorAll<HTMLElement>('.column[data-key]')) {
      const key = colEl.getAttribute('data-key') ?? ''
      const prev = colEl.querySelector<HTMLElement>('.column-body')
      if (key && prev && prev.scrollTop > 0) scrollPos.set(key, prev.scrollTop)
    }
    board.innerHTML = ''
    // 卡片顺序/数量可能已变：清空各列高度表与待处理列（防止实测行高错位、旧窗口残留）
    this.columnStates.clear()
    this.pendingVirtualColumns.clear()
    if (this.hasLanes) {
      board.classList.add('swimlane')
      this.buildWithLanes(board)
      return
    }
    board.classList.remove('swimlane')
    const built: Array<{ col: KanbanColumn; cards: KanbanColumnCards; body: HTMLElement }> = []
    for (const col of this._columns) {
      // 列折叠（collapsible 开启时）：折叠列渲染为窄条（纵向列名 + 卡片数），无列体不进虚拟化
      if (this.collapsibleOn && this.collapsedSet.has(col.key)) {
        board.appendChild(this.buildColumnRail(col))
        continue
      }
      const cards = this.columnCards(col.key)
      const { column, body } = this.buildColumn(col, cards.length)
      board.appendChild(column)
      built.push({ col, cards, body })
    }
    // 列体填充延后到挂载后：虚拟化窗口依赖列体 clientHeight（挂载前不可测）
    for (const { col, cards, body } of built) {
      this.fillColumnBody(col, cards, body, scrollPos.get(col.key) ?? 0)
    }
    // 首帧后再校一次（宿主高度/布局在本帧内才稳定的场景：窗口过小会留空白）
    this.scheduleVirtualSync([...this.columnStates.keys()])
  }

  /** 属性解析：JSON 非法/非数组回退空数组；cards 按 attribute 原文变化重解析
      （renderCard 在场一刀切跳过会让「renderCard 先于连接赋值」的宿主首帧拿到空板——实抓） */
  private parse(): void {
    const cols = this.parseJsonArray('columns')
    this._columns = cols.filter(
      (c): c is KanbanColumn => c != null && typeof c === 'object' && typeof (c as { key?: unknown }).key === 'string',
    )
    const cardsRaw = this.getAttribute('cards') ?? ''
    if (cardsRaw !== this._cardsRaw) {
      this._cardsRaw = cardsRaw
      this._cards = this.parseJsonArray('cards') as KanbanCard[]
    }
    // 泳道字段变化：旧字段值的折叠残留无意义，清空（同 table group-by 先例）
    const swimlaneBy = this.getAttr('swimlane-by', '').trim()
    if (swimlaneBy !== this._swimlaneByCache) {
      this._swimlaneByCache = swimlaneBy
      this.collapsedLanes.clear()
    }
    // collapsed-columns 受控解析：attribute 原文变化才重建折叠集合（原文未变时用户交互
    // 写入的内部态保留；用户交互零属性写回——pull-refresh refreshing 同口径）
    const collapsedRaw = this.getAttribute('collapsed-columns')
    if (collapsedRaw !== this._collapsedColumnsRaw) {
      this._collapsedColumnsRaw = collapsedRaw
      this.collapsedSet = this.parseCollapsedColumnsAttr(collapsedRaw)
    }
  }

  /** collapsed-columns 受控解析：JSON 字符串数组 → 列 key 集合（非字符串成员过滤）；
   *  非法 JSON/非数组静默回退空集 + 一次 devWarn（合法值解析成功重置告警标志） */
  private parseCollapsedColumnsAttr(raw: string | null): Set<string> {
    if (raw == null || raw.trim() === '') return new Set()
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) throw new Error('not-array')
      this.collapsedWarned = false
      return new Set(parsed.filter((k): k is string => typeof k === 'string'))
    } catch {
      if (!this.collapsedWarned) {
        this.collapsedWarned = true
        devWarn('[oas-kanban] collapsed-columns 需要 JSON 字符串数组（列 key），已回退空集')
      }
      return new Set()
    }
  }

  /** 受控折叠集合内容比较（echo 判定）：同 size 且逐项命中 */
  private sameCollapsedSet(a: Set<string>, b: Set<string>): boolean {
    if (a.size !== b.size) return false
    for (const key of a) if (!b.has(key)) return false
    return true
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    // collapsed-columns 受控回显（echo）短路：宿主监听 oas-collapse-change 同步回写相同内容
    // （受控惯例链：用户折叠 → 事件 → 宿主回写属性）时，解析结果与当前内部集合内容相等 →
    // 跳过基类 update——整板重建会销毁刚聚焦的窄条/折叠钮，键盘焦点跌落 body（复审实抓）。
    // 原文真变化（内容不等）→ 走基类正常路径（update → parse 按原文变化重解析覆盖，含非法
    // JSON 空集语义不变）。原文缓存不在本路径同步：parse() 的「原文变化才重解析」判定照常
    // 工作（echo 短路后若其它通道触发 parse，重复解析内容相等覆盖，无视觉影响）。
    if (name === 'collapsed-columns' && this.hasRendered) {
      const next = this.parseCollapsedColumnsAttr(newValue)
      if (this.sameCollapsedSet(next, this.collapsedSet)) return
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  private parseJsonArray(name: string): unknown[] {
    const raw = this.getAttribute(name)
    if (raw == null) return []
    try {
      const parsed: unknown = JSON.parse(raw)
      return Array.isArray(parsed) ? (parsed as unknown[]) : []
    } catch {
      /* 非法 JSON 忽略，保持空数组 */
      return []
    }
  }

  /** 重建按列索引：列 key → 卡片在 _cards 中的下标数组（保持数据序，与实时 filter 同序同员）。
   * update() 时一次构建（O(卡总量)），滚动帧据此切片（O(窗口)）而非每帧全量 filter */
  private rebuildColumnIndex(): void {
    this.columnIndex.clear()
    for (let i = 0; i < this._cards.length; i++) {
      const card = this._cards[i]
      if (!card) continue
      const key = String(card.column ?? '')
      const idxs = this.columnIndex.get(key)
      if (idxs) idxs.push(i)
      else this.columnIndex.set(key, [i])
    }
  }

  /**
   * 列卡片只读视图（索引切片）：滚动帧热路径按 columnIndex 间接取卡，只触碰窗口内卡片，
   * 与旧实现 `_cards.filter(...)` 语义严格一致（同 length / 同序 / 同成员）。
   * 视图按单次同步调用栈消费设计（renderColumnWindow → paint 同栈完成）。
   */
  private columnCards(key: string): KanbanColumnCards {
    const indices = this.columnIndex.get(key)
    return {
      length: indices?.length ?? 0,
      at: (index: number) => {
        this.columnWindowScans++ // 仅内部诊断：索引取卡计数（断言滚动帧不遍历全量）
        const idx = indices?.[index]
        return idx == null ? undefined : this._cards[idx]
      },
    }
  }

  /** 卡片在列内的绝对位次（未命中返回 -1）：键盘移动回焦等事件级路径用（非每帧热路径） */
  private indexInColumn(key: string, id: string): number {
    const indices = this.columnIndex.get(key) ?? []
    for (let i = 0; i < indices.length; i++) {
      if (String(this._cards[indices[i]!]?.id ?? '') === id) return i
    }
    return -1
  }

  /** 泳道字段 key（swimlane-by 属性，trim 后空 = 无泳道） */
  private get swimlaneField(): string {
    return this.getAttr('swimlane-by', '').trim()
  }

  private get hasLanes(): boolean {
    return this.swimlaneField !== ''
  }

  /** 卡片的泳道字段值（原始值口径；缺失/null/空白 = '' 空值带，与 table 分组空值同语义） */
  private laneOf(card: KanbanCard): string {
    const field = this.swimlaneField
    if (field === '') return ''
    const v = card[field]
    return v == null || String(v).trim() === '' ? '' : String(v)
  }

  /** 泳道带显示名：空值带走 i18n（kanban.groupEmpty） */
  private laneLabel(lane: string): string {
    return lane === '' ? this.t('kanban.groupEmpty') : lane
  }

  /** 泳道值列表（按参与渲染的卡片首次出现序；缺失/空归 ''） */
  private laneValues(cards: KanbanCard[]): string[] {
    const out: string[] = []
    for (const c of cards) {
      const v = this.laneOf(c)
      if (!out.includes(v)) out.push(v)
    }
    return out
  }

  /** WIP 限制解析：有限正数生效（向下取整），缺省/0/负数/非数值 = 不限制（返回 0） */
  private columnLimit(col: KanbanColumn): number {
    const n = Number((col as { limit?: unknown }).limit)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  }

  /** WIP 超限判定（按列聚合；泳道模式下跨带合计）：limit>0 且卡数 > limit */
  private isOverLimit(col: KanbanColumn, count: number): boolean {
    const limit = this.columnLimit(col)
    return limit > 0 && count > limit
  }

  /** 空列/空单元格占位文案：属性覆盖 > i18n */
  private emptyColumnTextValue(): string {
    const custom = this.getAttr('empty-column-text', '')
    if (custom !== '') return custom
    return this.t('kanban.emptyColumn')
  }

  /** 泳道模式渲染：列头行（重排手柄/计数所在）+ 每个泳道带一条（带头 + 列单元格矩阵） */
  private buildWithLanes(board: HTMLElement): void {
    const header = document.createElement('div')
    header.className = 'lane-header'
    header.setAttribute('part', 'lane-header')
    // WIP 超限列集合（按列跨带聚合）：列头计数标记 + 该列全部单元格标记（CSS 开口）
    const overCols = new Set(
      this._columns
        .filter((col) => this.isOverLimit(col, this._cards.filter((c) => String(c.column ?? '') === col.key).length))
        .map((col) => col.key),
    )
    for (const col of this._columns) {
      const count = this._cards.filter((c) => String(c.column ?? '') === col.key).length
      header.appendChild(this.buildColumnHead(col, count, overCols.has(col.key)))
    }
    board.appendChild(header)
    // 只为可渲染（列 key 命中）的卡片建带：未命中列的游卡不产生泳道
    const cards = this._cards.filter((c) => this._columns.some((col) => col.key === String(c.column ?? '')))
    for (const lane of this.laneValues(cards)) {
      board.appendChild(
        this.buildLane(
          lane,
          cards.filter((c) => this.laneOf(c) === lane),
          overCols,
        ),
      )
    }
  }

  /** 构建单个泳道带：带头（折叠箭头 + 字段值 + 计数）+ 列单元格矩阵 */
  private buildLane(lane: string, laneCards: KanbanCard[], overCols: Set<string>): HTMLElement {
    const laneEl = document.createElement('div')
    laneEl.className = 'lane'
    laneEl.setAttribute('part', 'lane')
    laneEl.setAttribute('data-lane', lane)
    const collapsed = this.collapsedLanes.has(lane)
    if (collapsed) laneEl.classList.add('lane-collapsed')

    const head = document.createElement('div')
    head.className = 'lane-head'
    head.setAttribute('part', 'lane-head')
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = `lane-toggle${collapsed ? '' : ' open'}`
    toggle.setAttribute('part', 'lane-toggle')
    toggle.setAttribute('aria-label', this.t('kanban.toggleLane'))
    toggle.setAttribute('aria-expanded', String(!collapsed))
    toggle.textContent = '›'
    const label = document.createElement('span')
    label.className = 'lane-label'
    label.setAttribute('part', 'lane-label')
    label.textContent = this.laneLabel(lane)
    const count = document.createElement('span')
    count.className = 'lane-count'
    count.setAttribute('part', 'lane-count')
    count.textContent = String(laneCards.length)
    head.append(toggle, label, count)

    const body = document.createElement('div')
    body.className = 'lane-body'
    body.setAttribute('part', 'lane-body')
    for (const col of this._columns) {
      body.appendChild(
        this.buildLaneCell(
          col,
          lane,
          laneCards.filter((c) => String(c.column ?? '') === col.key),
          overCols.has(col.key),
        ),
      )
    }
    laneEl.append(head, body)
    return laneEl
  }

  /** 构建单元格（带 × 列）：空显示占位（不带 list 语义）；非空 role=list + 可读名称 */
  private buildLaneCell(col: KanbanColumn, lane: string, cards: KanbanCard[], overLimit: boolean): HTMLElement {
    const cell = document.createElement('div')
    cell.className = 'lane-cell'
    cell.setAttribute('part', 'lane-cell')
    cell.setAttribute('data-column', col.key)
    cell.setAttribute('data-count', String(cards.length))
    if (overLimit) cell.setAttribute('data-over-limit', '')
    if (cards.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'empty-cell'
      empty.setAttribute('part', 'empty-cell')
      empty.textContent = this.emptyColumnTextValue()
      cell.appendChild(empty)
      return cell
    }
    cell.setAttribute('role', 'list')
    cell.setAttribute('aria-label', `${col.title} - ${this.laneLabel(lane)}`)
    // 单元格全量口径同列体（F2）：卡片 aria-posinset/aria-setsize 按单元格内位次/总数
    for (const [i, card] of cards.entries()) cell.appendChild(this.buildCard(card, i, cards.length))
    return cell
  }

  /** 写入/清除元素上的强调色变量。缺省（非字符串/空串）→ 移除变量并清空 style 属性，
   *  保证无 color 时零额外标记（默认零视觉变化）；数据变化/窗口重建后由建卡/建列路径按最新值重写，
   *  因此复用节点不会残留旧色。 */
  private applyAccent(el: HTMLElement, name: string, value: unknown): void {
    const color = typeof value === 'string' ? value.trim() : ''
    if (color !== '') {
      el.style.setProperty(name, color)
      return
    }
    el.style.removeProperty(name)
    if (el.style.cssText === '') el.removeAttribute('style')
  }

  /** 构建列头（两种模式共用）：手柄 + 标题 + 触屏移动按钮 + 计数（WIP 超限标记在此） */
  private buildColumnHead(col: KanbanColumn, count: number, overLimit: boolean): HTMLElement {
    const head = document.createElement('div')
    head.className = 'column-head'
    head.setAttribute('part', 'column-head')
    head.setAttribute('data-key', col.key)
    // 列强调色写列头本身：泳道模式下列头无 .column 祖先（不依赖继承），普通模式与列容器同值
    this.applyAccent(head, COLUMN_COLOR_VAR, col.color)
    if (overLimit) head.setAttribute('data-over-limit', '')

    const handle = document.createElement('button')
    handle.type = 'button'
    handle.className = 'column-drag'
    handle.setAttribute('part', 'column-drag')
    handle.setAttribute('draggable', 'true')
    handle.setAttribute('aria-label', this.t('kanban.dragColumn'))
    handle.innerHTML = DRAG_ICON
    const title = document.createElement('span')
    title.className = 'column-title'
    title.setAttribute('part', 'column-title')
    title.textContent = col.title

    // 触屏列移动按钮（coarse 显示）：HTML5 DnD 替代路径，边界 aria-disabled。
    // RTL 下 prev/next 的 DOM 序方向与 aria-label 同步互换（navDelta 翻转 + 读对侧文案——
    // 读屏「列右移」时实际执行的就是向右移（物理方向文案曾致读屏方向相反）
    const idx = this._columns.findIndex((c) => c.key === col.key)
    const rtl = this.hasAttribute('data-rtl')
    const prev = document.createElement('button')
    prev.type = 'button'
    prev.className = 'column-nav'
    prev.setAttribute('part', 'column-nav')
    prev.dataset.nav = 'prev'
    prev.setAttribute('aria-label', this.t(rtl ? 'kanban.moveRight' : 'kanban.moveLeft'))
    prev.setAttribute('aria-disabled', String(idx <= 0))
    // RTL 下 prev（视觉向 start 移 = DOM -1 的视觉右移）配右箭头、next 配左箭头——
    // 图标/执行/读屏三者一致（prev 恒 DOM -1 = 向 inline-start 移，无方向分支）
    prev.innerHTML = rtl ? NAV_RIGHT_ICON : NAV_LEFT_ICON
    const next = document.createElement('button')
    next.type = 'button'
    next.className = 'column-nav'
    next.setAttribute('part', 'column-nav')
    next.dataset.nav = 'next'
    next.setAttribute('aria-label', this.t(rtl ? 'kanban.moveLeft' : 'kanban.moveRight'))
    next.setAttribute('aria-disabled', String(idx < 0 || idx >= this._columns.length - 1))
    next.innerHTML = rtl ? NAV_LEFT_ICON : NAV_RIGHT_ICON

    const countEl = document.createElement('span')
    countEl.className = 'column-count'
    countEl.setAttribute('part', 'column-count')
    countEl.textContent = String(count)
    if (overLimit) countEl.classList.add('over-limit')

    // 列折叠按钮（collapsible 开启 + 普通模式；泳道带矩阵无窄条形态不提供）。
    // 用 this.hasLanes 现场判定（两种模式共用本方法）：泳道下不渲染，保持零标记
    const parts: HTMLElement[] = [handle, title, prev, next]
    if (!this.hasLanes && this.collapsibleOn) {
      const collapse = document.createElement('button')
      collapse.type = 'button'
      collapse.className = 'column-collapse'
      collapse.setAttribute('part', 'column-collapse')
      collapse.setAttribute('aria-expanded', 'true')
      collapse.setAttribute('aria-label', `${this.t('kanban.collapse')}：${col.title}`)
      collapse.innerHTML = COLLAPSE_ICON
      parts.push(collapse)
    }
    parts.push(countEl)
    head.append(...parts)
    return head
  }

  /** 构建单列骨架（列头 + 空列体 + 可选合计行）：列体卡片填充延后到挂载后（虚拟化窗口需可测的列体高度） */
  private buildColumn(col: KanbanColumn, count: number): { column: HTMLElement; body: HTMLElement } {
    const overLimit = this.isOverLimit(col, count)
    const column = document.createElement('div')
    column.className = 'column'
    column.setAttribute('part', 'column')
    column.setAttribute('data-key', col.key)
    this.applyAccent(column, COLUMN_COLOR_VAR, col.color)
    if (overLimit) column.setAttribute('data-over-limit', '')

    const head = this.buildColumnHead(col, count, overLimit)

    const body = document.createElement('div')
    body.className = 'column-body'
    body.setAttribute('part', 'column-body')
    // 容器卡片总数（虚拟化下列内只渲染窗口，拖拽落点/范围选需要绝对口径的总数）
    body.setAttribute('data-count', String(count))
    column.append(head, body)
    // 列合计（summary 存在才渲染；缺席零渲染零视觉变化）
    const summary = this.columnSummary(col)
    if (summary != null) column.appendChild(this.buildColumnSummary(summary))
    return { column, body }
  }

  /** collapsible 在场布尔（列折叠开关；默认关——默认视觉零变化） */
  private get collapsibleOn(): boolean {
    return this.hasAttr('collapsible')
  }

  /** 列合计值解析：数值/数字字符串且有限 → 数值；null/空串/对象/非有限数值 → null（不渲染合计行） */
  private columnSummary(col: KanbanColumn): number | null {
    const v = (col as { summary?: unknown }).summary
    if (typeof v === 'number') return Number.isFinite(v) ? v : null
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v)
      return Number.isFinite(n) ? n : null
    }
    return null
  }

  /** 列底合计行：label 走 i18n kanban.total；数值原样渲染（不做本地化格式，避免环境差异） */
  private buildColumnSummary(value: number): HTMLElement {
    const footer = document.createElement('div')
    footer.className = 'column-summary'
    footer.setAttribute('part', 'column-summary')
    const label = document.createElement('span')
    label.className = 'summary-label'
    label.setAttribute('part', 'summary-label')
    label.textContent = this.t('kanban.total')
    const valueEl = document.createElement('span')
    valueEl.className = 'summary-value'
    valueEl.setAttribute('part', 'summary-value')
    valueEl.textContent = String(value)
    footer.append(label, valueEl)
    return footer
  }

  /** 折叠窄条（列容器替代形态）：纵向列名 + 卡片数；原生 button（Enter/Space 激活展开） */
  private buildColumnRail(col: KanbanColumn): HTMLElement {
    const rail = document.createElement('button')
    rail.type = 'button'
    rail.className = 'column-rail'
    rail.setAttribute('part', 'column-rail')
    rail.setAttribute('data-key', col.key)
    rail.setAttribute('aria-expanded', 'false')
    rail.setAttribute('aria-label', `${this.t('kanban.expand')}：${col.title}`)
    rail.title = col.title
    const title = document.createElement('span')
    title.className = 'rail-title'
    title.setAttribute('part', 'rail-title')
    title.textContent = col.title
    const count = document.createElement('span')
    count.className = 'rail-count'
    count.setAttribute('part', 'rail-count')
    count.textContent = String(this.columnCards(col.key).length)
    rail.append(title, count)
    return rail
  }

  /**
   * 切换列折叠：更新折叠集合 → 整板重建（窄条与列是两种结构形态，不做增量切类）→
   * 焦点回对应控件（折叠 ↔ 窄条，键盘路径不跌落 body）→ 派发 oas-collapse-change。
   * 折叠集合为受控通道（collapsed-columns 属性）：用户交互只改内部集合 + 发事件，
   * 零属性写回（pull-refresh refreshing 同口径）；宿主完全受控时监听事件回写属性，
   * 属性原文变化经 parse() 重解析（collapsible 关闭时一律渲染普通列）。
   */
  private toggleColumnCollapse(key: string): void {
    if (!this._columns.some((c) => c.key === key)) return
    const collapsed = !this.collapsedSet.delete(key)
    if (collapsed) this.collapsedSet.add(key)
    this.runUpdateAndNotify()
    const active = collapsed
      ? this.shadow.querySelector<HTMLElement>(`.column-rail[data-key="${key}"]`)
      : this.shadow.querySelector<HTMLElement>(`.column-head[data-key="${key}"] .column-collapse`)
    active?.focus({ preventScroll: true })
    this.emit('collapse-change', { columnId: key, collapsed } satisfies KanbanCollapseChangeDetail)
  }

  /** 填充列体（挂载后调用）：空列占位 / 全量渲染 / 虚拟化窗口渲染 */
  private fillColumnBody(col: KanbanColumn, cards: KanbanColumnCards, body: HTMLElement, scrollTop = 0): void {
    if (cards.length === 0) {
      // 空列不设 role=list：axe aria-required-children 要求 list 必有 listitem 子元素，
      // 空列无卡片时 list 语义不成立（列头 aria-label 已提供列名可达性）
      const empty = document.createElement('div')
      empty.className = 'empty-column'
      empty.setAttribute('part', 'empty-column')
      empty.textContent = this.emptyColumnTextValue()
      body.appendChild(empty)
      return
    }
    body.setAttribute('role', 'list')
    body.setAttribute('aria-label', col.title)
    // 容器级总量语义：role=list 无合法的容器级计数属性（aria-rowcount 仅 table/grid/treegrid、
    // aria-setsize 属 listitem）——全量口径由每张卡片的 aria-posinset/aria-setsize 携带，
    // 机器可读总量走 data-count。
    // 滚动监听挂在列体自身（scroll 既不冒泡也不跨 shadow 边界；列体随整板重建，节点丢弃即解绑）
    body.addEventListener('scroll', this.handleColumnScroll, { passive: true })
    this.renderColumnWindow(col.key, cards, body, { force: true, scrollTop })
  }

  // ==================== 列体虚拟化内核（窗口计算 / 渲染 / 实测回写） ====================

  /**
   * 未测卡片的预估步距（px）：`card-estimate` 属性 > `--oas-kanban-card-step` CSS 变量 > 默认 68。
   * 属性在场但非法/≤0 → 直接回落默认（显式非法视为宿主笔误，静默纠偏、不落变量兜底）；
   * 变量仅在属性缺席时消费（原文取 update() 时的缓存，本方法可安全用于滚动帧热路径）。
   * 唯一真源：结果只进 HeightCache.configure，窗口/占位/padding 一律经高度表派生。
   */
  private cardEstimatePx(): number {
    const attrRaw = this.getAttribute('card-estimate')
    if (attrRaw != null) {
      const n = Number(attrRaw)
      return Number.isFinite(n) && n > 0 ? n : ESTIMATED_CARD_STEP
    }
    const raw = this.cardStepVarCache?.trim() ?? ''
    if (raw !== '') {
      const n = Number.parseFloat(raw)
      if (Number.isFinite(n) && n > 0) return n
    }
    return ESTIMATED_CARD_STEP
  }

  private ensureColumnState(key: string): KanbanColumnVirtualState {
    let state = this.columnStates.get(key)
    if (!state) {
      state = { cache: new HeightCache(), start: 0, end: 0, mode: 'full' }
      this.columnStates.set(key, state)
    }
    return state
  }

  /** 列内 gap（flex row-gap 实测；不可用/无 gap 时兜底 --oas-space-2） */
  private cardGap(body: HTMLElement): number {
    const raw = typeof getComputedStyle === 'function' ? getComputedStyle(body).rowGap : ''
    const gap = Number.parseFloat(raw)
    return Number.isFinite(gap) && gap >= 0 ? gap : CARD_GAP_FALLBACK
  }

  /** 高度表前缀和视图（长度 count+1，供 computeDynamicWindow 二分） */
  private prefixOf(cache: HeightCache, count: number): number[] {
    const arr: number[] = new Array(count + 1)
    for (let i = 0; i <= count; i++) arr[i] = cache.offsetOf(i)
    return arr
  }

  /**
   * 列体是否为真滚动视口：内容溢出可视高（宿主有高度约束时列体高度确定、内容溢出）。
   * 宿主无高度约束时列体按内容自长（内容永远等于可视高）——虚拟化无意义且会留大片占位。
   */
  private isScrollViewport(body: HTMLElement): boolean {
    return body.scrollHeight > body.clientHeight + 1
  }

  /**
   * 计算并渲染列体窗口，返回是否重建了 DOM。
   *
   * - 窗口覆盖全部卡片 / 视口不可测（happy-dom、列体未布局）→ 全量渲染（既有行为零变化）；
   * - 真滚动视口 → 只渲染可视窗口 + 上下占位（滚动范围同全量渲染）；
   * - 窗口未变且非 force → 跳过（滚动过程同窗口反复合成不重建 DOM，保焦点与节点标识）。
   */
  private renderColumnWindow(
    key: string,
    cards: KanbanColumnCards,
    body: HTMLElement,
    opts: { force?: boolean; scrollTop?: number } = {},
  ): boolean {
    const state = this.ensureColumnState(key)
    state.cache.configure(cards.length, this.cardEstimatePx())
    const vh = body.clientHeight
    let mode: KanbanColumnVirtualState['mode'] = 'full'
    let start = 0
    let end = cards.length
    let scrollTop = 0
    if (vh > MIN_MEASURABLE_VIEWPORT) {
      const gap = this.cardGap(body)
      const total = state.cache.total()
      scrollTop = Math.min(Math.max(0, opts.scrollTop ?? body.scrollTop), Math.max(0, total - gap - vh))
      const win = computeDynamicWindow(
        this.prefixOf(state.cache, cards.length),
        cards.length,
        scrollTop,
        vh,
        CARD_WINDOW_BUFFER,
      )
      if (win.start > 0 || win.end < cards.length) {
        mode = 'window'
        start = win.start
        end = win.end
      }
    }
    if (!opts.force && state.mode === mode && state.start === start && state.end === end) return false
    state.mode = mode
    state.start = start
    state.end = end
    this.paintColumnWindow(body, cards, start, end, state, mode === 'window')
    if (mode === 'window' && !this.isScrollViewport(body)) {
      // 列体内容不溢出可视高 = 列体不是滚动视口（宿主无高度约束 → 列体按内容自长）：
      // 占位撑高没有可滚动目标反而会留大片空白 → 回落全量渲染（与既有行为一致）
      state.mode = 'full'
      state.start = 0
      state.end = cards.length
      this.paintColumnWindow(body, cards, 0, cards.length, state, false)
      return true
    }
    if (mode === 'window' && scrollTop > 0) body.scrollTop = scrollTop
    return true
  }

  /** 渲染列体窗口：上下占位（虚拟化时）+ 窗口内卡片；重建不得把键盘焦点跌出卡片 */
  private paintColumnWindow(
    body: HTMLElement,
    cards: KanbanColumnCards,
    start: number,
    end: number,
    state: KanbanColumnVirtualState,
    virtualized: boolean,
  ): void {
    // 焦点保持：同 id 新节点回焦（稳定 data-id 即复用键）；已滚出窗口则回焦该列首个渲染卡
    const active = this.shadowActiveElement()
    const focusId =
      active && active.classList.contains('card') && active.closest('.column-body') === body
        ? active.getAttribute('data-id')
        : null
    const gap = this.cardGap(body)
    this.cardResizeObserver?.disconnect()
    body.replaceChildren()
    if (virtualized) body.appendChild(this.buildVacancy('vpad-top', state.cache.offsetOf(start), gap))
    for (let i = start; i < end; i++) {
      const card = cards.at(i)
      if (!card) continue
      const el = this.buildCard(card, i, cards.length)
      body.appendChild(el)
      if (virtualized) this.cardResizeObserver?.observe(el)
    }
    if (virtualized) {
      const rest = Math.max(0, state.cache.total() - state.cache.offsetOf(end))
      body.appendChild(this.buildVacancy('vpad-bottom', rest, gap))
    }
    this.columnWindowPaints++
    if (focusId != null) {
      const els = [...body.querySelectorAll<HTMLElement>('.card')]
      ;(els.find((c) => c.getAttribute('data-id') === focusId) ?? els[0])?.focus({ preventScroll: true })
    }
  }

  /**
   * 当前 shadow 根内的活动元素（焦点保持用）。
   * 环境兜底：活动元素落在已脱离文档的 shadow 树时（happy-dom 的 detached 树 host 链断裂）读取会抛，
   * 此时按「无焦点」处理——不影响真实浏览器（活动元素被移除时浏览器已把焦点交还 body）。
   */
  private shadowActiveElement(): HTMLElement | null {
    try {
      return this.shadow.activeElement as HTMLElement | null
    } catch {
      return null
    }
  }

  /** 虚拟化占位块：height = 该侧未渲染卡片的步距合计；margin-top = -gap 抵消 flex gap（占位高即真实偏移） */
  private buildVacancy(part: string, height: number, gap: number): HTMLElement {
    const el = document.createElement('div')
    el.className = `vpad ${part}`
    el.setAttribute('part', part)
    // 占位对读屏无意义；role=presentation 避免破坏 list/listitem 层级（axe 要求 list 只有 listitem）
    el.setAttribute('role', 'presentation')
    el.setAttribute('aria-hidden', 'true')
    el.style.height = `${Math.max(0, height)}px`
    el.style.marginTop = `${-gap}px`
    return el
  }

  /**
   * 列体滚动：同步重算窗口（不经 rAF）。
   *
   * 浏览器对 scroll 事件本就按帧合流（同一元素一帧至多派发一次），再经 rAF 合帧没有任何
   * 合并收益，反而把窗口重算推迟到下一帧：程序化跳滚（scrollTo / 滚动条大幅跳滚）把
   * scrollTop 一步拉远后，本帧按旧窗口上屏——视口整个落在占位区，出现整帧空白（真浏览器
   * 实测，三列同时跳滚时逐列复现；连续滚轮因逐帧位移小而无感）。同步重算读的就是事件
   * 派发时刻的实时 scrollTop，每帧至多一次 O(窗口) 重建，成本与 rAF 合帧相同、少一帧空白。
   */
  private handleColumnScroll = (e: Event): void => {
    const body = e.currentTarget as HTMLElement | null
    const key = body?.closest('.column')?.getAttribute('data-key')
    if (!key) return
    // 拖拽进行中冻结「拖拽源所在列」的窗口：列体边缘自动滚动会重建 DOM，拖拽源节点被移除
    // 可能中断拖拽。目标列不受限（自动滚动继续出卡）；落点位次由卡片 data-index 绝对口径计算，
    // 不依赖窗口外 DOM，故冻结不静默失效；拖拽结束（handleDragEnd）补做一次重算把跳过的滚动回正
    if (this.dragIds.length > 0 && this.dragSourceColumns.has(key)) return
    this.syncColumnWindow(key)
  }

  /**
   * 合帧调度列体窗口重算（板体尺寸变化 / 拖拽结束补算 / update 收尾等非滚动触发源：
   * 这些来源可能同帧批量触发，保留 rAF 合帧；滚动路径不经此处——见 handleColumnScroll）。
   * keys 为空表示「全部列」（板体尺寸变化）。
   */
  private scheduleVirtualSync(keys: string[]): void {
    if (keys.length === 0) for (const key of this.columnStates.keys()) this.pendingVirtualColumns.add(key)
    else for (const key of keys) this.pendingVirtualColumns.add(key)
    if (this.virtualRaf) return
    this.virtualRaf = requestAnimationFrame(() => {
      this.virtualRaf = 0
      const pending = [...this.pendingVirtualColumns]
      this.pendingVirtualColumns.clear()
      for (const key of pending) this.syncColumnWindow(key)
    })
  }

  /** 按列 key 重算窗口（滚动合帧/尺寸变化后的实际重建入口；窗口未变则不重建 DOM） */
  private syncColumnWindow(key: string): void {
    if (!this.columnStates.has(key)) return
    const column = [...this.shadow.querySelectorAll<HTMLElement>('.column[data-key]')].find(
      (c) => c.getAttribute('data-key') === key,
    )
    const body = column?.querySelector<HTMLElement>('.column-body')
    if (!body) return
    // 索引切片视图（O(窗口)）：滚动帧不再对 _cards 全量 filter
    this.renderColumnWindow(key, this.columnCards(key), body, { force: false })
  }

  /**
   * 键盘移动后回焦同 id 卡片（对齐 table edit 的 focusCell 先例）。
   * 列体虚拟化下移动落点可能落在目标列渲染窗口之外（大列尾部）——此时把该列滚到卡片所在偏移
   * 并重渲染窗口，卡片进入窗口后回焦；不做则焦点卡脱离文档、焦点跌落到宿主。
   */
  private focusCardById(id: string): void {
    const find = (): HTMLElement | null =>
      [...this.shadow.querySelectorAll<HTMLElement>('.card')].find((c) => c.getAttribute('data-id') === id) ?? null
    const rendered = find()
    if (rendered) {
      rendered.focus({ preventScroll: true })
      return
    }
    const card = this._cards.find((c) => String(c.id ?? '') === id)
    const key = String(card?.column ?? '')
    const state = this.columnStates.get(key)
    const column = [...this.shadow.querySelectorAll<HTMLElement>('.column[data-key]')].find(
      (c) => c.getAttribute('data-key') === key,
    )
    const body = column?.querySelector<HTMLElement>('.column-body')
    if (!card || !state || !body) return
    const index = this.indexInColumn(key, id)
    if (index < 0) return
    this.renderColumnWindow(key, this.columnCards(key), body, { force: true, scrollTop: state.cache.offsetOf(index) })
    find()?.focus({ preventScroll: true })
  }

  /**
   * 窗口内卡片高度实测回写（动态行高）：与高度表差异 ≥0.5px 才更新；
   * 视口上方卡片变高/变矮会平移可视内容，按位移补偿列体 scrollTop（视觉锚定，滚动不跳动），
   * 随后重渲染受影响列（占位高度依赖最新偏移）。
   */
  private handleCardResize = (entries: ResizeObserverEntry[]): void => {
    const touched = new Map<string, { body: HTMLElement; deltaAbove: number }>()
    let changed = false
    for (const entry of entries) {
      const el = entry.target as HTMLElement
      const colEl = el.closest('.column')
      const key = colEl?.getAttribute('data-key') ?? ''
      const body = colEl?.querySelector<HTMLElement>('.column-body')
      const index = Number(el.getAttribute('data-index'))
      const state = this.columnStates.get(key)
      if (!body || !state || !Number.isFinite(index)) continue
      const height = entry.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight
      if (!Number.isFinite(height) || height <= 0) continue
      const step = height + this.cardGap(body)
      const old = state.cache.heightAt(index)
      if (!state.cache.measure(index, step)) continue
      changed = true
      const prev = touched.get(key) ?? { body, deltaAbove: 0 }
      if (state.cache.offsetOf(index) < body.scrollTop) prev.deltaAbove += step - old
      touched.set(key, prev)
    }
    if (!changed) return
    for (const [key, { body, deltaAbove }] of touched) {
      if (deltaAbove !== 0) body.scrollTop += deltaAbove
      // 索引切片视图：实测回写发生在滚动绘制后的 RO 回调里（同样可能是每帧级频率），
      // 不走全量 filter
      this.renderColumnWindow(key, this.columnCards(key), body, { force: true })
    }
  }

  /**
   * 构建单卡：默认渲染 title；renderCard 在场时按其返回挂载（Node 直挂 / 字符串 textContent）。
   * `index` 为卡片在所在容器（列体 / 单元格）内的绝对位次——虚拟化下窗口外卡片不在 DOM，
   * 拖拽落点与范围选一律以 data-index 为口径（非虚拟化时与 DOM 序等价）；
   * `total` 为所在容器全量卡数（index >= 0 时必传，供 aria-setsize 读屏总量口径）。
   */
  private buildCard(card: KanbanCard, index = -1, total = 0): HTMLElement {
    const el = document.createElement('div')
    el.className = 'card'
    el.setAttribute('part', 'card')
    el.setAttribute('data-id', String(card.id ?? ''))
    // 卡片强调色：每次建卡按当前数据写（窗口滚动/数据回写重建时自然跟随；无 color 清干净）
    this.applyAccent(el, CARD_COLOR_VAR, card.color)
    if (index >= 0) {
      el.setAttribute('data-index', String(index))
      // 读屏总量口径：虚拟化下窗口外卡片不在 DOM，listitem 必须自报「容器内绝对位次 +
      // 容器全量数」（aria-posinset 1 基 / aria-setsize 全量），否则读屏把渲染窗口当成整列。
      // 下限防御：setsize 不小于 posinset（调用方均传真实全量，此处仅防误用）。
      el.setAttribute('aria-posinset', String(index + 1))
      el.setAttribute('aria-setsize', String(Math.max(total, index + 1)))
    }
    el.setAttribute('draggable', 'true')
    el.setAttribute('tabindex', '0')
    el.setAttribute('role', 'listitem')
    if (this.selectedIds.has(String(card.id ?? ''))) el.setAttribute('data-selected', '')
    const title = typeof card.title === 'string' ? card.title : ''
    if (title !== '') el.setAttribute('aria-label', title)

    if (this._renderCard) {
      const out = this._renderCard(card)
      if (out instanceof Node) el.appendChild(out)
      else el.appendChild(document.createTextNode(String(out)))
    } else {
      const span = document.createElement('span')
      span.className = 'card-title'
      span.textContent = title
      el.appendChild(span)
    }

    // 触屏移动按钮（coarse 显示）：HTML5 DnD 的替代路径
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'card-move'
    btn.setAttribute('part', 'card-move')
    btn.setAttribute('aria-label', this.t('kanban.moveCard'))
    btn.setAttribute('aria-haspopup', 'menu')
    btn.setAttribute('aria-expanded', 'false')
    btn.innerHTML = MOVE_ICON
    el.appendChild(btn)
    return el
  }

  // ==================== 多选（Ctrl/Shift 点击 + 多选拖拽） ====================

  /** 直接同步 DOM 选中态（不重渲染：重渲染会打断拖拽/焦点） */
  private paintSelection(): void {
    for (const card of this.shadow.querySelectorAll<HTMLElement>('.card')) {
      const id = card.getAttribute('data-id') ?? ''
      if (this.selectedIds.has(id)) card.setAttribute('data-selected', '')
      else card.removeAttribute('data-selected')
    }
  }

  private clearSelection(): void {
    if (this.selectedIds.size === 0) return
    this.selectedIds.clear()
    this.anchorId = ''
    this.paintSelection()
  }

  /** 卡片键盘移动（Alt+方向键）：Alt+←/→ 换列（inline 方向，RTL 镜像）、Alt+↑/↓ 列内移动。
      选中集（selectedIds 非空）批量走 applyMultiMove（一条 oas-change 带 ids），单卡走 applyMove——
      与拖拽/触屏菜单同一条 oas-change 契约（Alt+↑↓ 对齐 table 行重排的键盘先例） */
  private keyboardMove(card: HTMLElement, key: string): void {
    const id = card.getAttribute('data-id') ?? ''
    const cardData = this._cards.find((c) => String(c.id ?? '') === id)
    if (!cardData) return
    const from = String(cardData.column ?? '')
    const lane = this.laneOf(cardData)
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      // 列内移动：菜单上移/下移同款语义（down 传视觉位 +2 经原位换算，见 handleMenuItemClick 注释）
      const siblings = this._cards.filter((c) => String(c.column ?? '') === from && this.laneOf(c) === lane)
      const idx = siblings.indexOf(cardData)
      const delta = key === 'ArrowUp' ? idx - 1 : Math.min(idx + 2, siblings.length)
      if (delta < 0) return
      this.applyMove(id, from, delta, lane)
      return
    }
    // Alt+←/→ 换列：inline 方向邻列（RTL 镜像）；落点 = 目标列尾部（对齐菜单「移到列」语义）
    const rtl = this.hasAttribute('data-rtl')
    const colIdx = this._columns.findIndex((c) => c.key === from)
    if (colIdx < 0) return
    const delta = key === 'ArrowRight' ? (rtl ? -1 : 1) : rtl ? 1 : -1
    const toCol = this._columns[colIdx + delta]
    if (!toCol) return
    const toKey = toCol.key
    const tailIndex = this._cards.filter((c) => String(c.column ?? '') === toKey && this.laneOf(c) === lane).length
    if (this.selectedIds.size > 0) {
      this.applyMultiMove([...this.selectedIds], toKey, tailIndex, lane)
      return
    }
    this.applyMove(id, toKey, tailIndex, lane)
  }

  /** 卡片点击多选语义：Ctrl/Cmd 切换、Shift 同单元格范围选、普通点击单选 */
  private handleCardClick(e: MouseEvent, card: HTMLElement): void {
    const id = card.getAttribute('data-id') ?? ''
    if (e.ctrlKey || e.metaKey) {
      if (this.selectedIds.has(id)) this.selectedIds.delete(id)
      else this.selectedIds.add(id)
      this.anchorId = id
      this.paintSelection()
      return
    }
    if (e.shiftKey) {
      const range = this.rangeFromAnchor(id)
      this.selectedIds = new Set(range ?? [id])
      this.anchorId = id
      this.paintSelection()
      return
    }
    this.selectedIds = new Set([id])
    this.anchorId = id
    this.paintSelection()
  }

  /** 锚点到指定卡的同单元格范围（不同单元格/无锚点返回 null——调用方退化为单选该枚） */
  private rangeFromAnchor(clickedId: string): string[] | null {
    if (!this.anchorId || this.anchorId === clickedId) return null
    const cards = [...this.shadow.querySelectorAll<HTMLElement>('.card')]
    const anchorEl = cards.find((c) => c.getAttribute('data-id') === this.anchorId)
    const clickedEl = cards.find((c) => c.getAttribute('data-id') === clickedId)
    if (!anchorEl || !clickedEl) return null
    const container = clickedEl.closest('.column-body, .lane-cell')
    if (!container || anchorEl.closest('.column-body, .lane-cell') !== container) return null
    const ids = [...container.querySelectorAll<HTMLElement>('.card')].map((c) => c.getAttribute('data-id') ?? '')
    const a = ids.indexOf(this.anchorId)
    const b = ids.indexOf(clickedId)
    if (a < 0 || b < 0) return null
    return ids.slice(Math.min(a, b), Math.max(a, b) + 1)
  }

  // ==================== HTML5 DnD 拖拽（卡片换列/排序 + 列重排） ====================

  private handleDragStart = (e: Event): void => {
    const target = e.target as HTMLElement | null
    // 列头手柄 → 列重排拖拽
    const handle = target?.closest?.('.column-drag') as HTMLElement | null
    if (handle) {
      this.startColumnDrag(e, handle)
      return
    }
    const card = target?.closest?.('.card') as HTMLElement | null
    if (!card) return
    this.colDragFrom = -1
    this.colDropTo = -1
    this.dropTarget = null
    const id = card.getAttribute('data-id') ?? ''
    // 多选拖拽：拖的是选中卡且选中集 > 1 → 移动全部选中卡（数据序）；否则单卡
    this.dragIds =
      card.hasAttribute('data-selected') && this.selectedIds.size > 1
        ? this._cards.filter((c) => this.selectedIds.has(String(c.id ?? ''))).map((c) => String(c.id ?? ''))
        : [id]
    // 拖拽源所在列：这些列的窗口在拖拽期间冻结（重建会移除拖拽源节点、可能中断拖拽），
    // 其它列（拖拽目标）仍可重建——跨列拖拽时列体自动滚动能继续出卡
    this.dragSourceColumns = new Set(
      this._cards.filter((c) => this.dragIds.includes(String(c.id ?? ''))).map((c) => String(c.column ?? '')),
    )
    card.classList.add('drag-source')
    const de = e as DragEvent
    if (de.dataTransfer) {
      de.dataTransfer.effectAllowed = 'move'
      de.dataTransfer.setData('text/plain', this.dragIds.join(','))
    }
  }

  private handleDragOver = (e: Event): void => {
    if (this.colDragFrom >= 0) {
      this.handleColumnDragOver(e)
      return
    }
    if (this.dragIds.length === 0) return
    e.preventDefault()
    const de = e as DragEvent
    if (de.dataTransfer) de.dataTransfer.dropEffect = 'move'
    const target = e.target as HTMLElement | null
    // 拖拽悬停折叠泳道带头：自动展开（只切类不重建 DOM，拖拽不中断）
    const laneEl = target?.closest?.('.lane') as HTMLElement | null
    if (laneEl?.classList.contains('lane-collapsed')) this.expandLane(laneEl)
    const hoverCard = target?.closest?.('.card') as HTMLElement | null
    // 卡片容器：无泳道 .column-body；泳道模式 .lane-cell
    const container = (hoverCard ?? target)?.closest?.('.column-body, .lane-cell') as HTMLElement | null
    if (!container) {
      this.clearDropMarks()
      this.dropTarget = null
      return
    }
    const column = container.classList.contains('lane-cell')
      ? (container.getAttribute('data-column') ?? '')
      : (container.closest('.column')?.getAttribute('data-key') ?? '')
    const lane = container.closest('.lane')?.getAttribute('data-lane') ?? null
    if (!this._columns.some((c) => c.key === column)) {
      this.clearDropMarks()
      this.dropTarget = null
      return
    }
    if (hoverCard && this.dragIds.includes(hoverCard.getAttribute('data-id') ?? '')) {
      // 悬在拖动集自身上：无落点指示（拖回原位由 drop 判定）
      this.clearDropMarks()
      this.dropTarget = null
      return
    }
    const rendered = [...container.querySelectorAll<HTMLElement>('.card')]
    // 落点口径：卡片 data-index（容器内绝对位次）+ 容器 data-count（总数）。
    // 虚拟化下列内只渲染可视窗口，DOM 序看不到窗口外卡片——用 DOM 序推断会算出偏小的落点
    //（把卡丢到窗口首/尾附近就会错位）；data-index 在非虚拟化时与 DOM 序严格等价。
    const indexOf = (el: HTMLElement): number => {
      const n = Number(el.getAttribute('data-index'))
      return Number.isFinite(n) && n >= 0 ? n : rendered.indexOf(el)
    }
    const countAttr = Number(container.getAttribute('data-count'))
    const total = Number.isFinite(countAttr) ? countAttr : rendered.length
    let index: number
    let before: boolean
    let markCard = hoverCard
    if (hoverCard) {
      const rect = hoverCard.getBoundingClientRect()
      before = de.clientY < rect.top + rect.height / 2
      index = indexOf(hoverCard) + (before ? 0 : 1)
    } else {
      // 悬在卡片间隙/容器空白（gap/padding 区）：按 clientY 找下方最近卡插其前，
      // 否则容器尾——旧版一律列尾会让间隙松手的卡片飞列尾（实抓）
      const next = rendered.find((c) => c.getBoundingClientRect().top > de.clientY)
      if (next && this.dragIds.includes(next.getAttribute('data-id') ?? '')) {
        // 「下方最近卡」在拖动集内（悬在源卡正上方间隙）：视同悬在自身——原位零操作、无落点指示
        this.clearDropMarks()
        this.dropTarget = null
        return
      }
      if (next) {
        before = true
        index = indexOf(next)
        markCard = next
      } else {
        before = false
        index = total
      }
    }
    this.dropTarget = { column, lane, index }
    this.paintDropMark(container, markCard, before)
  }

  private handleDrop = (e: Event): void => {
    if (this.colDragFrom >= 0) {
      const from = this.colDragFrom
      const to = this.colDropTo
      this.clearAllDragMarks()
      this.dragIds = []
      this.dragSourceColumns.clear()
      this.colDragFrom = -1
      this.colDropTo = -1
      if (to >= 0) this.applyColumnReorder(from, to)
      return
    }
    if (this.dragIds.length === 0) return
    e.preventDefault()
    const ids = this.dragIds
    const target = this.dropTarget
    this.clearAllDragMarks()
    this.dragIds = []
    this.dragSourceColumns.clear()
    this.dropTarget = null
    if (!target) return
    this.applyMultiMove(ids, target.column, target.index, target.lane)
  }

  private handleDragEnd = (): void => {
    // 取消路径（Esc/拖出窗口/无效落点）：零操作，只清指示与状态，无孤儿标记
    this.clearAllDragMarks()
    this.dragIds = []
    this.dragSourceColumns.clear()
    this.colDragFrom = -1
    this.colDropTo = -1
    this.dropTarget = null
    // 拖拽期间跳过的列体窗口重算在此补做（列体边缘自动滚动后窗口需回正）；
    // 落定成功时数据已回写并整板重建，这里的重算因窗口未变而空跑（无额外 DOM 抖动）
    if (this.columnStates.size > 0) this.scheduleVirtualSync([])
  }

  /** 指示线：目标卡 before/after 插入线；容器尾/空容器给尾部标记 */
  private paintDropMark(container: HTMLElement, hoverCard: HTMLElement | null, before: boolean): void {
    this.clearDropMarks()
    if (hoverCard) {
      hoverCard.classList.add(before ? 'drop-before' : 'drop-after')
    } else {
      container.classList.add('drop-tail')
    }
  }

  private clearDropMarks(): void {
    for (const el of this.shadow.querySelectorAll('.drop-before, .drop-after, .drop-tail')) {
      el.classList.remove('drop-before', 'drop-after', 'drop-tail')
    }
  }

  /** 拖拽终了清全部标记（含源淡化）；dragover 期间只清落点标记（clearDropMarks）——
      源淡化必须贯穿拖拽全程（否则指针一移动淡化即消失，drag-source 形同虚设） */
  private clearAllDragMarks(): void {
    this.clearDropMarks()
    for (const el of this.shadow.querySelectorAll('.drag-source')) el.classList.remove('drag-source')
  }

  /**
   * 落定移动（单卡）：更新内存数据 → 回写 cards attribute（renderCard 在场时仅内存）→ 派发 oas-change。
   * index 语义（与 detail 契约一致）：目标容器在「移除卡片自身后」的插入位。
   * targetLane：目标泳道值（null = 保持卡片原泳道——菜单移动/无泳道场景）。
   * 拖回原单元格原位零操作（不派发、不回写）。
   */
  private applyMove(id: string, toKey: string, visualIndex: number, targetLane: string | null = null): void {
    const pos = this._cards.findIndex((c) => String(c.id ?? '') === id)
    if (pos < 0) return
    const card = this._cards[pos]!
    const from = String(card.column ?? '')
    if (!this._columns.some((c) => c.key === toKey)) return
    const fromLane = this.laneOf(card)
    const lane = targetLane ?? fromLane
    const laneChanged = this.hasLanes && lane !== fromLane
    // 自身在原单元格（列 × 泳道）中的位次（原位判定基准：数组序与渲染分组序一致）
    const originIndex = this._cards
      .slice(0, pos)
      .filter((c) => String(c.column ?? '') === from && this.laneOf(c) === fromLane).length
    let index = visualIndex
    if (from === toKey && lane === fromLane) {
      // 同单元格：视觉位含自身——先判原位（视觉位为 oi 或 oi+1 都等于没动），再换算为移除后的插入位
      if (index === originIndex || index === originIndex + 1) return
      if (index > originIndex) index -= 1
    }
    const rest = this._cards.filter((_, i) => i !== pos)
    const moved: KanbanCard = { ...card }
    if (from !== toKey) moved.column = toKey
    if (laneChanged) moved[this.swimlaneField] = lane
    // 目标单元格锚点插入：index 处目标卡之前；超出则目标单元格区段末尾
    const match = (c: KanbanCard): boolean => String(c.column ?? '') === toKey && this.laneOf(c) === lane
    const targetIds = rest.filter(match).map((c) => String(c.id ?? ''))
    let insertAt: number
    if (index < targetIds.length) {
      insertAt = rest.findIndex((c) => String(c.id ?? '') === targetIds[index])
    } else if (targetIds.length > 0) {
      insertAt = rest.findIndex((c) => String(c.id ?? '') === targetIds[targetIds.length - 1]!) + 1
    } else {
      insertAt = rest.length
    }
    rest.splice(insertAt, 0, moved)
    this._cards = rest
    this.writeBackCards()
    this.emit('change', {
      id,
      from,
      to: toKey,
      index,
      ...(laneChanged ? { swimlane: { from: fromLane, to: lane } } : {}),
    } satisfies KanbanChangeDetail)
  }

  /**
   * 落定移动（多选入口）：单卡走 applyMove 保持既有契约（detail 不带 ids）；
   * 多卡一次性移动全部选中卡（保持数据相对顺序），index 为移除全部选中卡后的目标容器插入位，
   * 派发一条 oas-change（ids + 首枚口径的 from/swimlane）。
   * 零操作判定：移动前后整组数据逐字相同（原位多选拖拽）则不派发、不回写。
   */
  private applyMultiMove(ids: string[], toKey: string, visualIndex: number, targetLane: string | null): void {
    const wanted = new Set(ids)
    const selected = this._cards.filter((c) => wanted.has(String(c.id ?? '')))
    if (selected.length === 0) return
    if (selected.length === 1) {
      this.applyMove(ids[0]!, toKey, visualIndex, targetLane)
      return
    }
    if (!this._columns.some((c) => c.key === toKey)) return
    // 零操作判定前对 this._cards 取快照引用（供签名比对），不复用 JSON.stringify
    //（renderCard 内存对象循环引用会抛、函数字段被丢——交叉审实抓）
    const beforeRef = this._cards
    const first = selected[0]!
    const from = String(first.column ?? '')
    const fromLane = this.laneOf(first)
    const lane = targetLane ?? fromLane
    // 视觉位换算：visualIndex 基于移除前的目标容器，扣除其中位次在插入点之前、将被移走的选中卡
    const preList = this._cards.filter((c) => String(c.column ?? '') === toKey && this.laneOf(c) === lane)
    const removedBefore = preList
      .slice(0, Math.max(0, visualIndex))
      .filter((c) => wanted.has(String(c.id ?? ''))).length
    const index = Math.max(0, visualIndex) - removedBefore
    const rest = this._cards.filter((c) => !wanted.has(String(c.id ?? '')))
    const movedCards = selected.map((card) => {
      const moved: KanbanCard = { ...card }
      if (String(moved.column ?? '') !== toKey) moved.column = toKey
      if (this.hasLanes && this.laneOf(moved) !== lane) moved[this.swimlaneField] = lane
      return moved
    })
    const match = (c: KanbanCard): boolean => String(c.column ?? '') === toKey && this.laneOf(c) === lane
    const targetIds = rest.filter(match).map((c) => String(c.id ?? ''))
    let insertAt: number
    if (index < targetIds.length) {
      insertAt = rest.findIndex((c) => String(c.id ?? '') === targetIds[index])
    } else if (targetIds.length > 0) {
      insertAt = rest.findIndex((c) => String(c.id ?? '') === targetIds[targetIds.length - 1]!) + 1
    } else {
      insertAt = rest.length
    }
    for (const moved of movedCards) {
      rest.splice(insertAt, 0, moved)
      insertAt++
    }
    // 零操作判定：id+column+泳道 三元签名比对（原位移动/未变 → 零操作；跨列/跨带/换序必检出）。
    // 不用 JSON.stringify：renderCard 通道下 cards 是宿主内存对象（循环引用会抛、函数字段被丢——
    // 交叉审实抓）；不用引用比较：移动卡是新展开对象（引用必不同，原位会误判有变化）
    const laneKey = this.hasLanes ? this.swimlaneField : null
    const sigOf = (list: KanbanCard[]): string =>
      list
        .map((c) => `${String(c.id ?? '')}${String(c.column ?? '')}${laneKey ? String(c[laneKey] ?? '') : ''}`)
        .join('|')
    if (sigOf(rest) === sigOf(beforeRef)) return
    this._cards = rest
    this.clearSelection()
    this.writeBackCards()
    const laneChanged = this.hasLanes && lane !== fromLane
    this.emit('change', {
      id: String(first.id ?? ''),
      from,
      to: toKey,
      index,
      ids: selected.map((c) => String(c.id ?? '')),
      ...(laneChanged ? { swimlane: { from: fromLane, to: lane } } : {}),
    } satisfies KanbanChangeDetail)
  }

  /** cards 回写：renderCard 在场时仅内存（函数不可序列化）；否则反射 attribute（触发重渲染） */
  private writeBackCards(): void {
    if (this._renderCard) {
      this.runUpdateAndNotify()
    } else {
      this.setAttribute('cards', JSON.stringify(this._cards))
    }
  }

  // ==================== 列拖拽重排 ====================

  private startColumnDrag(e: Event, handle: HTMLElement): void {
    const head = handle.closest('.column-head') as HTMLElement | null
    const key = head?.getAttribute('data-key') ?? ''
    const from = this._columns.findIndex((c) => c.key === key)
    if (from < 0) return
    this.dragIds = []
    this.dragSourceColumns.clear()
    this.dropTarget = null
    this.colDragFrom = from
    this.colDropTo = -1
    head!.classList.add('drag-source')
    const de = e as DragEvent
    if (de.dataTransfer) {
      de.dataTransfer.effectAllowed = 'move'
      de.dataTransfer.setData('text/plain', key)
    }
  }

  /** 列拖拽悬停：目标头左半/右半 → 移除后插入位（to === 原位则无指示） */
  private handleColumnDragOver(e: Event): void {
    if (this.colDragFrom < 0) return
    e.preventDefault()
    const de = e as DragEvent
    if (de.dataTransfer) de.dataTransfer.dropEffect = 'move'
    const head = (e.target as HTMLElement | null)?.closest?.('.column-head') as HTMLElement | null
    if (!head) {
      this.clearDropMarks()
      this.colDropTo = -1
      return
    }
    const h = this._columns.findIndex((c) => c.key === (head.getAttribute('data-key') ?? ''))
    if (h < 0) {
      this.clearDropMarks()
      this.colDropTo = -1
      return
    }
    const rect = head.getBoundingClientRect()
    // RTL 逻辑方向化：左半区在 LTR=before（inline-start）、RTL=after（inline-end）——按 dir 翻转
    const before = de.clientX < rect.left + rect.width / 2 !== this.hasAttribute('data-rtl')
    const visual = h + (before ? 0 : 1)
    const to = visual > this.colDragFrom ? visual - 1 : visual
    if (to === this.colDragFrom) {
      // 紧邻原位：零操作，无指示
      this.clearDropMarks()
      this.colDropTo = -1
      return
    }
    this.colDropTo = to
    this.clearDropMarks()
    head.classList.add(before ? 'drop-before' : 'drop-after')
  }

  /**
   * 落定列重排：只重排列定义（卡片数据不动——分组按 key 跟随），回写 columns attribute
   * （列定义无函数通道，恒反射）→ 派发 oas-column-reorder { from, to, keys }。
   * to 为移除后的插入位（即重排后该列最终位次）；to === from 原位零操作。
   */
  private applyColumnReorder(from: number, to: number): void {
    if (from < 0 || from >= this._columns.length) return
    if (to < 0 || to > this._columns.length - 1) return
    if (to === from) return
    const cols = this._columns.slice()
    const [moved] = cols.splice(from, 1)
    cols.splice(to, 0, moved!)
    this._columns = cols
    this.setAttribute('columns', JSON.stringify(cols))
    this.emit('column-reorder', { from, to, keys: cols.map((c) => c.key) } satisfies KanbanColumnReorderDetail)
  }

  // ==================== 触屏移动菜单（coarse 降级）+ 列移动按钮 + 泳道折叠 ====================

  private handleClick = (e: Event): void => {
    const target = e.target as HTMLElement | null
    const moveBtn = target?.closest?.('.card-move') as HTMLButtonElement | null
    if (moveBtn) {
      const card = moveBtn.closest('.card') as HTMLElement | null
      if (card) this.openMenu(card.getAttribute('data-id') ?? '', moveBtn)
      return
    }
    if (target?.closest?.('.move-menu')) {
      this.handleMenuItemClick(target as HTMLElement)
      return
    }
    const navBtn = target?.closest?.('.column-nav') as HTMLElement | null
    if (navBtn) {
      this.handleColumnNav(navBtn)
      return
    }
    // 列折叠窄条（点击展开）/ 列头折叠按钮（点击折叠）
    const rail = target?.closest?.('.column-rail') as HTMLElement | null
    if (rail) {
      this.toggleColumnCollapse(rail.getAttribute('data-key') ?? '')
      return
    }
    const collapseBtn = target?.closest?.('.column-collapse') as HTMLElement | null
    if (collapseBtn) {
      this.toggleColumnCollapse(collapseBtn.closest('.column-head')?.getAttribute('data-key') ?? '')
      return
    }
    const laneToggle = target?.closest?.('.lane-toggle') as HTMLElement | null
    if (laneToggle) {
      this.handleLaneToggle(laneToggle)
      return
    }
    // 列拖拽手柄点击零操作（拖拽走 DnD，键盘换序在 keydown）
    if (target?.closest?.('.column-drag')) return
    const card = target?.closest?.('.card') as HTMLElement | null
    if (card) {
      this.handleCardClick(e as MouseEvent, card)
      return
    }
    // 空白处点击：清空多选
    this.clearSelection()
  }

  /** 外点关菜单（document capture）：事件路径含菜单或触发按钮则忽略 */
  private handleOutsideClick = (e: Event): void => {
    if (!this.menuCardId) return
    const path = e.composedPath()
    if (
      (this.menuAnchor && path.includes(this.menuAnchor)) ||
      path.some((n) => n instanceof Element && n.classList.contains('move-menu'))
    ) {
      return
    }
    this.closeMenu()
  }

  private handleKeydown = (e: Event): void => {
    const key = (e as KeyboardEvent).key
    const ke = e as KeyboardEvent
    const target = e.target as HTMLElement | null
    // 卡片键盘多选：Space 切换选中（与 Ctrl+click 等价的键盘路径——焦点卡逐枚加选/退选）。
    // renderCard 自定义内容内的可聚焦交互元素（button/input/a 等）Space 让路其原生激活语义
    const card = target?.closest?.('.card') as HTMLElement | null
    if (card && key === ' ') {
      if ((e.target as HTMLElement).closest('button, a, input, select, textarea, [role="button"], [role="link"]'))
        return
      e.preventDefault()
      const id = card.getAttribute('data-id') ?? ''
      if (this.selectedIds.has(id)) this.selectedIds.delete(id)
      else this.selectedIds.add(id)
      this.anchorId = id
      this.paintSelection()
      return
    }
    // 卡片键盘移动：Alt+←/→ 换列（inline 方向，RTL 镜像）、Alt+↑/↓ 列内移动——
    // ←/→ 选中集优先（批量一条 oas-change），↑/↓ 列内恒单卡（批量换序的列内位置语义复杂，
    // 第一期单卡）；无选中回退焦点卡；事件契约与拖拽/菜单同一条 oas-change。
    // 移动后焦点卡随重建脱离文档——回焦同 id 新卡（对齐 table edit 的 focusCell 先例）
    if (card && ke.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) {
      e.preventDefault()
      this.keyboardMove(card, key)
      const movedId = card.getAttribute('data-id') ?? ''
      this.focusCardById(movedId)
      return
    }
    // 列手柄键盘换序：←/→（键盘可达；触屏按钮之外的第三条路径）——RTL 下 ←/→ 视觉方向与 DOM 序互换
    if (target?.closest?.('.column-drag') && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      e.preventDefault()
      const head = target.closest('.column-head') as HTMLElement | null
      const idx = this._columns.findIndex((c) => c.key === (head?.getAttribute('data-key') ?? ''))
      if (idx < 0) return
      const rtl = this.hasAttribute('data-rtl')
      const delta = key === 'ArrowRight' ? (rtl ? -1 : 1) : rtl ? 1 : -1
      this.applyColumnReorder(idx, idx + delta)
      return
    }
    if (key === 'Escape') {
      if (this.menuCardId) this.closeMenu()
      else this.clearSelection()
    }
  }

  /** 打开移动菜单：上移/下移（同单元格边界禁用）+ 其它列名（菜单第一期只作用于按钮所在单卡） */
  private openMenu(cardId: string, anchor: HTMLButtonElement): void {
    this.closeMenu()
    const card = this._cards.find((c) => String(c.id ?? '') === cardId)
    if (!card) return
    const from = String(card.column ?? '')
    const lane = this.laneOf(card)
    // 同单元格（列 × 泳道）内兄弟序：上移/下移只在单元格内换位
    const siblings = this._cards.filter((c) => String(c.column ?? '') === from && this.laneOf(c) === lane)
    const idx = siblings.indexOf(card)

    const menu = document.createElement('div')
    menu.className = 'move-menu'
    menu.setAttribute('part', 'move-menu')
    menu.setAttribute('role', 'menu')
    const addItem = (label: string, action: string, disabled: boolean): void => {
      const item = document.createElement('button')
      item.type = 'button'
      item.setAttribute('role', 'menuitem')
      item.dataset.action = action
      item.textContent = label
      if (disabled) item.setAttribute('aria-disabled', 'true')
      menu.appendChild(item)
    }
    addItem(this.t('kanban.moveUp'), 'up', idx <= 0)
    addItem(this.t('kanban.moveDown'), 'down', idx < 0 || idx >= siblings.length - 1)
    for (const col of this._columns) {
      if (col.key === from) continue
      addItem(col.title, `to:${col.key}`, false)
    }

    // fixed 定位锚在按钮下方（右缘对齐；happy-dom 无布局全 0 不影响断言路径）
    this.shadow.appendChild(menu)
    // 菜单落位 portal 宿主后再定位（fixed 坐标在宿主内语义不变；portal="off" 不搬）
    if (this.portalOn()) {
      this.menuSession?.destroy()
      this.menuSession =
        mountOverlayPortal({
          component: 'kanban',
          style: STYLE,
          panel: menu,
          owner: this,
          zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
          mirrorHostAttrs: ['dir'],
          inheritContext: true,
        }) ?? null
    }
    const rect = anchor.getBoundingClientRect()
    const menuRect = menu.getBoundingClientRect()
    const top = rect.bottom + 4
    menu.style.top = `${Math.max(4, top)}px`
    const left = rect.right - menuRect.width
    menu.style.left = `${Math.max(4, left)}px`

    this.menuCardId = cardId
    this.menuAnchor = anchor
    anchor.setAttribute('aria-expanded', 'true')
    this.bindMenuDocument()
    // 键盘可达（ARIA menu 惯例）：开菜单焦点移交首项，↑↓ 漫游、Home/End 跳首尾、Esc 关菜单回焦锚点
    const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    items.forEach((it) => (it.tabIndex = -1))
    const first = items.find((it) => it.getAttribute('aria-disabled') !== 'true') ?? items[0]
    if (first) {
      first.tabIndex = 0
      first.focus()
    }
    menu.addEventListener('keydown', (e: KeyboardEvent) => {
      const enabled = items.filter((it) => it.getAttribute('aria-disabled') !== 'true')
      if (enabled.length === 0) return
      const cur = enabled.indexOf(this.shadow.activeElement as HTMLElement)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const next =
          e.key === 'ArrowDown'
            ? enabled[(cur + 1 + enabled.length) % enabled.length]
            : enabled[(cur - 1 + enabled.length) % enabled.length]
        enabled.forEach((it) => (it.tabIndex = it === next ? 0 : -1))
        next!.focus()
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        const target = e.key === 'Home' ? enabled[0] : enabled[enabled.length - 1]
        enabled.forEach((it) => (it.tabIndex = it === target ? 0 : -1))
        target!.focus()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        // 阻断冒泡：菜单 Esc 只关菜单，不让根级 Esc 处理顺带清空多选
        e.stopPropagation()
        const anchor = this.menuAnchor
        this.closeMenu()
        anchor?.focus()
      }
    })
  }

  private closeMenu = (): void => {
    this.unbindMenuDocument()
    // 拆 portal 会话（面板还原组件 shadow 后由下方 remove 移除）
    this.menuSession?.destroy()
    this.menuSession = null
    if (!this.menuCardId) return
    this.shadow.querySelector('.move-menu')?.remove()
    this.menuAnchor?.setAttribute('aria-expanded', 'false')
    this.menuAnchor = null
    this.menuCardId = ''
  }

  /** document 级滚动关菜单：菜单自身滚动豁免（composedPath 含 .move-menu 时保留——
      菜单超高（max-height 260px）时滚动菜单不应被关闭，否则够不到下方列项） */
  private handleDocumentScroll = (e: Event): void => {
    if (!this.menuCardId) return
    if (e.composedPath().some((n) => n instanceof HTMLElement && n.classList?.contains('move-menu'))) return
    this.closeMenu()
  }

  private handleMenuItemClick = (item: HTMLElement): void => {
    if (item.getAttribute('aria-disabled') === 'true') return
    const action = item.dataset.action ?? ''
    const cardId = this.menuCardId
    this.closeMenu()
    if (!cardId) return
    const card = this._cards.find((c) => String(c.id ?? '') === cardId)
    if (!card) return
    const from = String(card.column ?? '')
    const lane = this.laneOf(card)
    if (action === 'up' || action === 'down') {
      const siblings = this._cards.filter((c) => String(c.column ?? '') === from && this.laneOf(c) === lane)
      const idx = siblings.indexOf(card)
      // 下移传 idx+2 而非 idx+1：applyMove 同单元格原位判定把「原位+1」视为没动（拖到紧随
      // 其后 = 原位零操作），idx+1 会被静默吞掉——触屏「下移」曾因此恒为死按钮（实抓）；
      // idx+2 经 applyMove 的 index>originIndex → index-=1 换算后恰为正确插入位
      const index = action === 'up' ? idx - 1 : Math.min(idx + 2, siblings.length)
      if (index < 0) return
      this.applyMove(cardId, from, index)
      return
    }
    if (action.startsWith('to:')) {
      const toKey = action.slice(3)
      // 移到目标列同带（泳道不变）末尾：index = 目标单元格当前卡数（与拖拽落点同语义）
      const count = this._cards.filter((c) => String(c.column ?? '') === toKey && this.laneOf(c) === lane).length
      this.applyMove(cardId, toKey, count)
    }
  }

  // ==================== 泳道折叠 / 触屏列移动 ====================

  /** 折叠/展开泳道（只切类不重建 DOM：折叠态切换不打断拖拽/焦点，数据变化时状态保留） */
  private handleLaneToggle(toggle: HTMLElement): void {
    const laneEl = toggle.closest('.lane') as HTMLElement | null
    if (!laneEl) return
    const lane = laneEl.getAttribute('data-lane') ?? ''
    if (this.collapsedLanes.has(lane)) {
      this.expandLane(laneEl)
    } else {
      this.collapsedLanes.add(lane)
      laneEl.classList.add('lane-collapsed')
      toggle.setAttribute('aria-expanded', 'false')
      toggle.classList.remove('open')
    }
  }

  private expandLane(laneEl: HTMLElement): void {
    const lane = laneEl.getAttribute('data-lane') ?? ''
    if (!this.collapsedLanes.delete(lane)) return
    laneEl.classList.remove('lane-collapsed')
    const toggle = laneEl.querySelector('.lane-toggle')
    toggle?.setAttribute('aria-expanded', 'true')
    toggle?.classList.add('open')
  }

  /** 触屏列移动按钮（coarse）：左移/右移一位，边界 aria-disabled 拦截 */
  private handleColumnNav(btn: HTMLElement): void {
    if (btn.getAttribute('aria-disabled') === 'true') return
    const head = btn.closest('.column-head') as HTMLElement | null
    const idx = this._columns.findIndex((c) => c.key === (head?.getAttribute('data-key') ?? ''))
    if (idx < 0) return
    // prev/next 语义 = 向 inline-start/end 移——prev 恒 DOM -1、next 恒 +1（LTR 视觉左/右、
    // RTL 视觉右/左——均向 start/end ✓ 无方向分支；aria-disabled 的 DOM 边界天然对齐）
    const navDelta = btn.dataset.nav === 'next' ? 1 : -1
    this.applyColumnReorder(idx, idx + navDelta)
  }
}
