import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASElement } from '@oas-ui/core/oas-element'
import { resolveDirection } from '../../shared/direction.js'
import { stableHash36 } from '../../shared/stable-id.js'
import { cssVarPx } from '../../shared/css-var.js'
import { closePath } from '@oas-ui/icons/icons/close'
import { computePosition, getViewportRect, type Placement, type ViewportRect } from '../../overlay/floating/index.js'
import { registeredPopoverCapabilities, onPopoverCapabilityRegistered } from './oas-popover-capability.js'
import { devWarn } from '../../shared/dev-warn.js'
import { normalizeSize, THREE_SIZES } from '../../shared/size.js'
import { isSsrRuntime } from '../../shared/ssr-runtime.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { coordinateOverlayHostZ, mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { isPortalBridgedEvent } from '../../shared/portal-event-origin.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'

/** 面板与触发器的默认间距（offset 主轴缺省值，与 computePosition 的 GAP 一致） */
const GAP = 8
/** 箭头中心到面板圆角边的最短距离；箭头宽高改走 --oas-popover-arrow-width/height token（运行时读取，缺省 12px） */
const ARROW_PAD = 8
/** 开合动画时长（ms）：入场/退场 keyframes 与 JS 退场隐藏延时共用，改这里需同步下方 CSS 的 `animation` 时长 */
const ANIM_MS = 150
/** hover 触发开/合防抖延时缺省值（ms）：无延时 hover 会闪开闪关 */
const HOVER_DELAY = 150
const HOVER_HIDE_DELAY = 100
/** 视口边缘夹取默认边距（px），collision-padding 属性可配 */
const COLLISION_PAD = 4
/** mousedown 触发后同一次按压内合成 click 的吞没时间窗（ms，防双路径叠加切换） */
const MOUSE_SUPPRESS_MS = 350
/** 指针坐标打开（右键光标 / 触屏长按）后抬手合成 click 的收尾守卫窗口（ms）：
 * 窗口内 click 视为手势收尾不参与 tap 切换，防「长按打开 → 抬手即关」 */
const POINTER_OPEN_GUARD_MS = 800
/** 面板全部命名 slot（portal 桥接 / destroy-on-hide 暂存 / hide-empty 判空共用） */
const SLOT_NAMES = ['content', 'title', 'header', 'footer', 'description'] as const

/** SLOT_NAMES 的联合选择器（querySelector 用） */
const SLOT_SELECTOR = SLOT_NAMES.map((n) => `[slot="${n}"]`).join(', ')

/** 12 向 placement 的主轴基向（跨轴对齐后缀 -start/-end 由定位引擎另行应用） */
type PlacementBase = 'top' | 'bottom' | 'left' | 'right'
/** 交叉轴对齐后缀：''=居中，start/end=面板边贴合锚点边 */
type Align = '' | 'start' | 'end'

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
/* 整体禁用：视觉降饱和（ui-spec disabled 状态约定）+ 交互由 JS 全部拦截 */
:host([disabled]) {
  opacity: 0.6;
  cursor: not-allowed;
}
.panel {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000));
  /* 面板组件级变量（宿主可覆写，fallback 走全局 token——dark 主题由 token 变体自动跟随）：
     --pop-bg/--pop-border 为面板与箭头共用的内部派生变量，颜色变体只覆写这两个变量 */
  --pop-bg: var(--oas-popover-bg, var(--oas-color-bg));
  --pop-border: var(--oas-popover-border, var(--oas-color-border));
  background: var(--pop-bg);
  border: 1px solid var(--pop-border);
  border-radius: var(--oas-popover-radius, var(--oas-radius-md));
  box-shadow: var(--oas-popover-shadow, var(--oas-shadow-md));
  padding: var(--oas-popover-padding, var(--oas-space-4));
  min-width: var(--oas-popover-min-width, 200px);
  color: var(--oas-color-text-primary);
  /* 磨砂玻璃接线（容器级 surface）：ring 合入原 outline:none 槽位（默认 transparent 等价无边） */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  /* portal（append-to）时 host 为 pointer-events:none（不吞页面指针），
     面板显式 auto 保持可交互；非 portal 下与默认值等价 */
  pointer-events: auto;
}
/* 尺寸档（size，默认 medium）：只覆写 --oas-popover-* 档位变量，非法值回落 medium */
.panel[data-size='small'] {
  --oas-popover-padding: var(--oas-space-2);
  --oas-popover-min-width: 160px;
  --oas-popover-font-size: var(--oas-font-size-sm);
}
.panel[data-size='large'] {
  --oas-popover-padding: var(--oas-space-6);
  --oas-popover-min-width: 280px;
  --oas-popover-font-size: var(--oas-font-size-lg);
}
.panel[aria-hidden='true'] {
  display: none;
}
/* 退场动画期间（oas-closing）：语义上已关闭（aria-hidden 立即落地，AT 不滞后），
   视觉上继续显示播完反向动画 */
.panel[aria-hidden='true'].oas-closing {
  display: block;
}
.panel[hidden] {
  display: none;
}
/* modal 形态：面板抬到遮罩之上（遮罩走 --oas-z-overlay，面板在其 +1 层） */
.panel.oas-modal {
  z-index: calc(calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040)) + 1);
}
/* 颜色变体：语义色 tint 底 + 语义色描边，全部由 token 派生的 color-mix 构成，
   dark 主题自动跟随（token 已含 dark 变体）；箭头底色/描边走同一组 --pop-* 变量 */
.panel[data-color='primary'] {
  --pop-bg: color-mix(in srgb, var(--oas-color-primary) 10%, var(--oas-color-bg));
  --pop-border: color-mix(in srgb, var(--oas-color-primary) 40%, transparent);
}
.panel[data-color='success'] {
  --pop-bg: color-mix(in srgb, var(--oas-color-success) 10%, var(--oas-color-bg));
  --pop-border: color-mix(in srgb, var(--oas-color-success) 40%, transparent);
}
.panel[data-color='warning'] {
  --pop-bg: color-mix(in srgb, var(--oas-color-warning) 10%, var(--oas-color-bg));
  --pop-border: color-mix(in srgb, var(--oas-color-warning) 40%, transparent);
}
.panel[data-color='danger'] {
  --pop-bg: color-mix(in srgb, var(--oas-color-danger) 10%, var(--oas-color-bg));
  --pop-border: color-mix(in srgb, var(--oas-color-danger) 40%, transparent);
}
/* 头部：标题 + 关闭按钮（closable 时显示） */
.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--oas-space-2);
  margin-bottom: var(--oas-space-2);
}
.head.oas-empty {
  display: none;
}
.title {
  font-weight: 600;
  font-size: var(--oas-popover-font-size, var(--oas-font-size-md));
}
.title:empty {
  display: none;
}
.close-btn {
  display: none;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--oas-color-text-secondary);
  padding: 0;
  width: 18px;
  height: 18px;
  cursor: pointer;
  border-radius: var(--oas-radius-sm);
}
.panel.oas-closable .close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.close-btn:hover:not([hidden]) {
  color: var(--oas-color-text-primary);
  background: var(--oas-color-bg-hover);
}
.close-btn:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.close-btn[hidden] {
  display: none;
}
.close-btn svg {
  display: block;
  width: 1em;
  height: 1em;
}
.body {
  font-size: var(--oas-popover-font-size, var(--oas-font-size-md));
  line-height: 1.6;
}
/* 补充说明区（slot="description"）：次要文本，aria-describedby 关联 */
.description {
  margin-top: var(--oas-space-2);
  font-size: var(--oas-font-size-sm);
  line-height: 1.6;
  color: var(--oas-color-text-secondary);
}
.description.oas-empty {
  display: none;
}
/* 底部操作区（slot="footer"）：与正文以分隔线区隔 */
.foot {
  margin-top: var(--oas-space-2);
  padding-top: var(--oas-space-3);
  border-top: 1px solid var(--pop-border);
}
.foot.oas-empty {
  display: none;
}
/* scrollable：面板内滚动——头/尾固定、正文区滚动（flex 列布局 + min-height:0 让
   overflow 生效；max-height 由 JS 按 available-height / 视口约束写入） */
.panel[data-scrollable] .panel-inner {
  display: flex;
  flex-direction: column;
}
.panel[data-scrollable] .body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
/* 开合动画：入场/退场 fade+scale，动画放在内层 .panel-inner 上、且 .panel 自身不参与 transform，
   保证定位计算读到的面板矩形不受缩放动画影响；transform-origin 由 JS 按 placement 写入
   --oas-origin-x/y（自定义属性继承到内层），决定「从哪条边向外展开」 */
.panel-inner {
  transform-origin: var(--oas-origin-x, center) var(--oas-origin-y, center);
}
.panel:not([aria-hidden='true']) .panel-inner {
  animation: oas-pop-in ${ANIM_MS}ms var(--oas-ease-out);
}
.panel.oas-closing .panel-inner {
  animation: oas-pop-out ${ANIM_MS}ms var(--oas-ease-in-out);
}
@keyframes oas-pop-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes oas-pop-out {
  from {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(0.96);
  }
}
/* 减少动效偏好：禁用开合动画（退场时 JS 检测到 reduce 直接隐藏，不等动画时长） */
@media (prefers-reduced-motion: reduce) {
  .panel-inner {
    animation: none;
  }
}
/* 箭头：12px 菱形旋转 45°，底色与面板同色（--pop-bg），按 data-placement 基向落在面板对应边上，
   尖端指向触发元素。旋转后原 border-top/right/bottom/left 依次对应菱形右上/右下/左下/左上边，
   取「汇于尖端」的两条外露边带边框色（--pop-border），与面板 1px 描边无缝衔接。
   十字轴默认居中（var(--arrow-x/y) 兜底 calc(50% - 箭头尺寸/2)，默认 6px）；面板被视口避让偏移时
   由 JS 写内联偏移，箭头始终指向触发元素（popover 恒跟锚点，无 arrow-point-at-center 开关——
   tooltip/dropdown/hover-card/tour 的同名开关是「默认面板居中、开启后跟锚点」语义，本组件默认即跟锚点）。
   12 向 placement 使 data-placement 带 -start/-end 后缀，落边规则用属性前缀匹配（^=）。 */
.arrow {
  position: absolute;
  width: var(--oas-popover-arrow-width, 12px);
  height: var(--oas-popover-arrow-height, 12px);
  border-radius: var(--oas-popover-arrow-radius, 0);
  box-sizing: border-box;
  background: var(--pop-bg);
  transform: rotate(45deg);
  pointer-events: none;
}
/* placement 基向=bottom：面板在触发元素下方 → 箭头悬面板顶边、尖朝上 → 外露边=右上(border-top)+左上(border-left) */
.panel[data-placement^='bottom'] .arrow {
  top: calc(var(--oas-popover-arrow-height, 12px) / -2);
  left: var(--arrow-x, calc(50% - var(--oas-popover-arrow-width, 12px) / 2));
  border-top: 1px solid var(--pop-border);
  border-left: 1px solid var(--pop-border);
}
/* placement 基向=top：面板在触发元素上方 → 箭头悬面板底边、尖朝下 → 外露边=右下(border-right)+左下(border-bottom) */
.panel[data-placement^='top'] .arrow {
  bottom: calc(var(--oas-popover-arrow-height, 12px) / -2);
  left: var(--arrow-x, calc(50% - var(--oas-popover-arrow-width, 12px) / 2));
  border-right: 1px solid var(--pop-border);
  border-bottom: 1px solid var(--pop-border);
}
/* placement 基向=left：面板在触发元素左侧 → 箭头悬面板右边、尖朝右 → 外露边=右上(border-top)+右下(border-right) */
.panel[data-placement^='left'] .arrow {
  right: calc(var(--oas-popover-arrow-width, 12px) / -2);
  top: var(--arrow-y, calc(50% - var(--oas-popover-arrow-height, 12px) / 2));
  border-top: 1px solid var(--pop-border);
  border-right: 1px solid var(--pop-border);
}
/* placement 基向=right：面板在触发元素右侧 → 箭头悬面板左边、尖朝左 → 外露边=左上(border-left)+左下(border-bottom) */
.panel[data-placement^='right'] .arrow {
  left: calc(var(--oas-popover-arrow-width, 12px) / -2);
  top: var(--arrow-y, calc(50% - var(--oas-popover-arrow-height, 12px) / 2));
  border-left: 1px solid var(--pop-border);
  border-bottom: 1px solid var(--pop-border);
}
 /* arrow-merge：直角三角与面板角共边融合（通用形态，仅 *-start/*-end 生效，
     center placement 不触发）。箭头为不旋转的 8px 方块整悬面板外、贴齐角两边，clip-path
     裁成直角三角——直角顶点贴面板角点，两条直角边与面板角两边共线，斜边 45° 朝面板内，
     尖端从角点正交外探 8px 指向锚点侧（视觉是「面板角本身伸出的直角尖」）。
     面板有 1px 描边，箭头描边策略（汇于尖端的两条外露边都要有轮廓线，同菱形箭头惯例）：
     - 直角边（贴面板边）：border 1px（--pop-border），盒贴角让位 1px（主轴边外 -8px 压进
       面板描边带、起止侧边 -1px）后与面板描边带共带续接；
     - 斜边（汇于尖端的主要外露边）：45°/135° 渐变带补 1px 法向线——斜边恰为盒的对角线，
       垂直于渐变轴且落在 50% 等值线上，clip 保留三角内侧 1px。主对角线（左上→右下）
       配 45deg、反对角线配 135deg。曾缺陷：斜边不描边，尖端轮廓缺失，观感是
       「无轮廓的白色补丁」而非箭头（实测 P3）。
     逐向写死（不能用 $='-start'/'-end' 后缀匹配——它对 12 向恒取顶角/恒写水平轴，
     见 tooltip 同款教训）：bottom 系悬顶边（start→左上角、end→右上角）、top 系
     悬底边（start→左下角、end→右下角）、left 系悬右边（start→右上角、end→右下角）、
      right 系悬左边（start→左上角、end→左下角） */
  /* merge 固定 8px 盒（独立于标准 12px 菱形）：8px 贴角几何契约按 8px 校准。
     贴边（靠面板的那条边）是融合边——不应有描边线，只在外露的两条边（一条直角边 + 斜边）留描边，
     才能像 tooltip 那样干净地和面板角融合。 */
  .panel[data-arrow-merge] .arrow {
    width: 8px;
    height: 8px;
  }
  .panel[data-placement='bottom-start'][data-arrow-merge] .arrow {
   top: -8px;
   left: -1px;
   transform: none;
   border: none;
   border-left: 1px solid var(--pop-border);

   background: linear-gradient(45deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(0% 0%, 0% 100%, 100% 100%);
 }
 .panel[data-placement='bottom-end'][data-arrow-merge] .arrow {
   top: -8px;
   right: -1px;
   left: auto;
   transform: none;
   border: none;
   border-right: 1px solid var(--pop-border);

   background: linear-gradient(135deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(100% 0%, 0% 100%, 100% 100%);
 }
 .panel[data-placement='top-start'][data-arrow-merge] .arrow {
   bottom: -8px;
   left: -1px;
   transform: none;
   border: none;
   border-left: 1px solid var(--pop-border);

   background: linear-gradient(135deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(0% 0%, 100% 0%, 0% 100%);
 }
 .panel[data-placement='top-end'][data-arrow-merge] .arrow {
   bottom: -8px;
   right: -1px;
   left: auto;
   transform: none;
   border: none;
   border-right: 1px solid var(--pop-border);

   background: linear-gradient(45deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(0% 0%, 100% 0%, 100% 100%);
 }
 .panel[data-placement='left-start'][data-arrow-merge] .arrow {
   right: -8px;
   top: -1px;
   transform: none;
   border: none;
   border-top: 1px solid var(--pop-border);

   background: linear-gradient(135deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(0% 0%, 100% 0%, 0% 100%);
 }
 .panel[data-placement='left-end'][data-arrow-merge] .arrow {
   right: -8px;
   bottom: -1px;
   top: auto;
   transform: none;
   border: none;
   border-bottom: 1px solid var(--pop-border);

   background: linear-gradient(45deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(0% 0%, 0% 100%, 100% 100%);
 }
 .panel[data-placement='right-start'][data-arrow-merge] .arrow {
   left: -8px;
   top: -1px;
   transform: none;
   border: none;
   border-top: 1px solid var(--pop-border);

   background: linear-gradient(45deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(0% 0%, 100% 0%, 100% 100%);
 }
 .panel[data-placement='right-end'][data-arrow-merge] .arrow {
   left: -8px;
   bottom: -1px;
   top: auto;
   transform: none;
   border: none;
   border-bottom: 1px solid var(--pop-border);

   background: linear-gradient(135deg, var(--pop-bg) 0 calc(50% - 1px), var(--pop-border) calc(50% - 1px) calc(50% + 1px), var(--pop-bg) calc(50% + 1px));
   clip-path: polygon(100% 0%, 0% 100%, 100% 100%);
 }
.panel[data-placement='bottom-start'][data-arrow-merge] {
  border-top-left-radius: 0;
}
.panel[data-placement='bottom-end'][data-arrow-merge] {
  border-top-right-radius: 0;
}
.panel[data-placement='top-start'][data-arrow-merge] {
  border-bottom-left-radius: 0;
}
.panel[data-placement='top-end'][data-arrow-merge] {
  border-bottom-right-radius: 0;
}
.panel[data-placement='left-start'][data-arrow-merge] {
  border-top-right-radius: 0;
}
.panel[data-placement='left-end'][data-arrow-merge] {
  border-bottom-right-radius: 0;
}
.panel[data-placement='right-start'][data-arrow-merge] {
  border-top-left-radius: 0;
}
.panel[data-placement='right-end'][data-arrow-merge] {
  border-bottom-left-radius: 0;
}
/* modal 遮罩：固定铺满视口，z 低于面板（--oas-z-overlay）；JS 控制 oas-show 类显隐 */
.backdrop {
  position: fixed;
  inset: 0;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040));
  background: var(--oas-color-overlay);
  display: none;
  /* portal 宿主 pointer-events:none 不吞页面指针，遮罩显式 auto 保持点击关闭可交互 */
  pointer-events: auto;
}
.backdrop.oas-show {
  display: block;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .close-btn:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/**
 * modal 化滚动锁：不移除滚动条（overflow:hidden 会移除滚动条→视口变宽→页面/固定元素位移），
 * 改为拦截滚动行为（wheel / touchmove / 滚动方向键），滚动条保持可见 → 视口宽度不变 → 零位移。
 * 计数器保证多个 modal 同时打开时，只有最后一个关闭才解除拦截。模式同 oas-backdrop 的 lock-scroll。
 */
let modalScrollCount = 0

const SCROLL_KEYS = new Set([' ', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

function preventModalScroll(e: Event): void {
  e.preventDefault()
}

function preventModalScrollKeydown(e: KeyboardEvent): void {
  const t = e.target as HTMLElement | null
  // 输入类控件内不拦截（保留正常输入），仅拦截会滚动页面的按键
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
  if (SCROLL_KEYS.has(e.key)) e.preventDefault()
}

function lockModalScroll(): void {
  if (modalScrollCount === 0) {
    window.addEventListener('wheel', preventModalScroll, { passive: false })
    window.addEventListener('touchmove', preventModalScroll, {
      passive: false,
    })
    window.addEventListener('keydown', preventModalScrollKeydown, {
      passive: false,
    })
  }
  modalScrollCount++
}

function unlockModalScroll(): void {
  modalScrollCount = Math.max(0, modalScrollCount - 1)
  if (modalScrollCount === 0) {
    window.removeEventListener('wheel', preventModalScroll)
    window.removeEventListener('touchmove', preventModalScroll)
    window.removeEventListener('keydown', preventModalScrollKeydown)
  }
}

// 模块级浮层栈：所有打开中的 popover 按打开先后排序（后开者在上），
// 共享一个 document keydown 处理器——一次 Esc 只关闭最顶层（嵌套时即最内层），
// 实现「嵌套下 Esc 关闭层级」。栈空时自动移除监听，无孤儿。
//
// Esc 归属：每个打开的 popover 同时压入 shared/overlay-stack 的共享 Esc 层
// （压栈/释放在类内 armEscapeLayer/disarmEscapeLayer，随 registerLayer/unregisterLayer
// 的类内调用点同步执行）——层栈是文档级 Esc 唯一收口点，保证 modal/drawer 内打开的
// popover 也能先于底层模态层收到 Esc（文档级监听按注册顺序触发，modal 先开时其层会先消费 Esc，
// 本模块自己的 document 监听只作层栈不可达时的兜底，两通道经消费互斥不会双重关闭）。
const openLayers: OASPopover[] = []

function registerLayer(p: OASPopover): void {
  // 断连实例不入栈：attributeChangedCallback 在断连后仍会跑 update，无守卫会把断连实例
  // 压入 openLayers 并绑定 document keydown——Esc 仍会「关闭」断连实例并消费事件。
  // 重连由 onReconnect 补注册（与共享 Esc 层的 isConnected 守卫同口径）。
  if (!p.isConnected) return
  if (openLayers.includes(p)) return
  openLayers.push(p)
  if (openLayers.length === 1) document.addEventListener('keydown', onDocumentKey)
}

function unregisterLayer(p: OASPopover): void {
  const i = openLayers.indexOf(p)
  if (i === -1) return
  openLayers.splice(i, 1)
  if (openLayers.length === 0) document.removeEventListener('keydown', onDocumentKey)
}

function onDocumentKey(e: KeyboardEvent): void {
  // 内层控件/弹层已消费的 Esc 不再关 popover；IME 组合中的 Esc 用于取消组合，不关浮层
  if (e.defaultPrevented || isImeKeyEvent(e)) return
  if (e.key !== 'Escape') return
  // P4：从栈顶向下找最近一个可 Esc 关闭的层（close-on-escape=false 的层跳过不挡下层）；
  // P5：closeWith 内派发 oas-before-close，preventDefault 即拦截（顶层拦截优先，不继续关下层）。
  // 与共享层 handle() 统一口径：实际关闭才回焦；veto（before-close 拦截）也消费不穿透——
  // Esc 已归属本层，决定不关不连带底层。层栈常驻时本兜底不可达（共享层先消费）。
  for (let i = openLayers.length - 1; i >= 0; i--) {
    const top = openLayers[i]
    if (!top) continue
    if (top.getAttribute('close-on-escape') === 'false') continue
    const closed = top.closeWith('escape')
    if (closed) top.restoreFocus()
    e.preventDefault()
    e.stopPropagation()
    return
  }
}

/** contextmenu 能力包（feedback/popover/contextmenu）在宿主上的挂接点。
 *  OASPopover 在右键族分支（contextmenu 触发、placement/size 断点简写解析）检测到该能力
 *  即委托调用；能力缺失（core-only）时回落基础行为（右键基础开面板、断点简写取基础值）
 *  并 dev 告警（见 warnContextmenuCapability）。 */
export interface PopoverContextmenuCapability {
  /** 右键触发：以指针坐标为锚点打开面板（光标定位；门控与 preventDefault 由宿主 bind 完成） */
  openAtCursor(e: MouseEvent): void
  /** 断点简写生效值解析：按当前视口宽度取生效值（"bottom md:right" 协议同 space/grid） */
  resolveResponsive(raw: string): string
}

/** contextmenu 能力未注入的告警文案（仅纯核入口 feedback/popover/core 消费者会触发；主路径已默认内含能力） */
const CONTEXTMENU_CAPABILITY_HINT =
  '[oas-popover] contextmenu 能力未注入：检测到 trigger=contextmenu / long-press-delay / placement·size 断点简写配置，右键光标定位、触屏长按与断点响应已静默失效（trigger=contextmenu 的基础右键触发仍可用）。主路径 @oas-ui/ui/feedback/popover 已默认内含该能力；仅纯核路径 feedback/popover/core 需要显式 import "@oas-ui/ui/feedback/popover/contextmenu"（import 即注册）或改从主路径引入。'

/** contextmenu 能力告警去重（同值去重，同控件惯例） */
const warnedContextmenuCapability = new Set<string>()

/** dev 告警：右键族配置但 contextmenu 能力未注入（页面级仅告警一次） */
function warnContextmenuNotImported(): void {
  if (warnedContextmenuCapability.has(CONTEXTMENU_CAPABILITY_HINT)) return
  warnedContextmenuCapability.add(CONTEXTMENU_CAPABILITY_HINT)
  devWarn(CONTEXTMENU_CAPABILITY_HINT)
}

export class OASPopover extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'open',
      'title',
      'content',
      'placement',
      'virtual',
      'virtual-x',
      'virtual-y',
      'virtual-anchor',
      'focus-on-open',
      'arrow',
      'auto-adjust-overflow',
      // —— A2/A3/触发方式与延迟 ——
      'trigger',
      'hover-delay',
      'hover-hide-delay',
      'open-delay',
      'close-delay',
      'long-press-delay',
      'disabled',
      // —— 宽度 / 双轴偏移 ——
      'width',
      'same-width',
      'offset',
      // —— 初始焦点 ——
      'initial-focus',
      // —— portal ——
      'append-to',
      'portal',
      // —— 碰撞细调 ——
      'collision-padding',
      'fallback-placements',
      'hide-when-detached',
      // —— 关闭按钮 / 声明式关层 / 颜色变体 ——
      'closable',
      'color',
      // —— modal / trigger-keys / fresh / auto-close / arrow-merge ——
      'modal',
      'trigger-keys',
      'fresh',
      'auto-close',
      'arrow-merge',
      // —— 能力增强批次：焦点陷阱 / 关闭开关 / 尺寸 / 高度约束 / 滚动 ——
      'trap-focus',
      'close-on-outside',
      'close-on-escape',
      'size',
      'available-height',
      'scrollable',
      'close-on-scroll',
      // —— 能力增强批次：焦点归还 / 空态 / 粘滞 / 选择关闭 / 内容销毁 / 断点 / 纯面板 ——
      'final-focus',
      'hide-empty',
      'sticky',
      'dismiss-on-select',
      'destroy-on-hide',
      'render-panel',
    ]
  }

  private panel: HTMLElement | null = null
  private backdrop: HTMLElement | null = null
  private closeBtn: HTMLButtonElement | null = null
  private anchor: Element | null = null
  /** 上一次 update() 的 open 状态，用于区分「打开瞬间」与「已打开后的属性微调」 */
  private wasOpen = false
  /** 上次 open 状态（null = 未初始化，首帧不派发事件，同 tooltip） */
  private prevOpen: boolean | null = null
  /** 组件内部写 open 属性期间置位：attributeChangedCallback 据此区分内部写入 */
  private internalOpenWrite = false
  /** 本次 update 的 open 迁移来自宿主直接属性写入：吸收状态、不回派 oas-open-change */
  private openFromHost = false
  /** open 迁移序号（单调递增）：update() 检测到 open 迁移即递增（吸收/派发都算处理）。
   *  外层在自身迁移点捕获序号，收尾仅当序号未变（期间无嵌套 update 处理过迁移）才补发
   *  oas-open-change——重入往返回到外层 open 值时嵌套已各自派发，外层尾包不重复（复核 I-3） */
  private openTransitionSeq = 0
  /** 内容是否已写入过（fresh 冻结语义：关闭状态非 fresh 时不重写内容，首次连接需写以覆盖 SSR 初始值） */
  private contentWritten = false
  /** title 吸收缓存：宿主原生 title 被移除后的标题真值（null=无标题）。
   *  fresh 冻结下 titleCache 随冻结 gate 一起冻结（缓存不更新、DOM 不重写），语义不变 */
  private titleCache: string | null = null

  /** 标题插槽是否有真实内容（元素节点或非空白文本）——slot 覆盖属性文案的判空依据 */
  private hasTitleSlotContent(slot: HTMLSlotElement): boolean {
    return slot.assignedNodes().some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent ?? '').trim() !== '')
  }

  /** 任意命名 slot 是否有真实内容（元素节点或非空白文本）——header/footer/description 判空通用 */
  private slotHasContent(slot: HTMLSlotElement): boolean {
    return this.hasTitleSlotContent(slot)
  }

  /** 自渲染空内容元素集合：void 元素 + 替换元素——自身不渲染子树、出现即构成内容
   *  （img/input 等直挂命名 slot 不再误判为空）。按 localName 小写匹配（SVG 元素
   *  tagName 大小写敏感，localName 在 HTML 文档恒小写） */
  private static readonly SELF_RENDERING_TAGS: ReadonlySet<string> = new Set([
    // void 元素
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
    // 替换元素
    'audio',
    'canvas',
    'iframe',
    'object',
    'picture',
    'svg',
    'video',
  ])

  /** P15 内容节点判据：非空白文本算内容；注释节点（含 Vue SSR fragment 锚点
   *  <!--[--><!--]-->）与其它非文本非元素节点一律不算；元素节点按可渲染性判定
   *  （见 elementHasRenderableContent） */
  private isRealContentNode(n: Node): boolean {
    if (n.nodeType === Node.ELEMENT_NODE) return this.elementHasRenderableContent(n as Element)
    if (n.nodeType !== Node.TEXT_NODE && n.nodeType !== Node.CDATA_SECTION_NODE) return false
    return (n.textContent ?? '').trim() !== ''
  }

  /** 元素是否带可渲染内容：void/替换元素自身即内容；已升级的自定义元素在自身 shadow
   *  渲染子树（light DOM 常为空，如 <oas-icon>）——出现即构成内容，不按空容器递归误判；
   *  容器递归子节点——空白文本与嵌套空容器不算（空 <div></div> / <span> </span> 保持既有
   *  判空契约：空包裹节点不弹空白面板）；template（内容不直接渲染）与显式 hidden
   *  （视觉不可见）判空 */
  private elementHasRenderableContent(el: Element): boolean {
    if (el.localName === 'template') return false
    if (el.hasAttribute('hidden')) return false
    if (OASPopover.SELF_RENDERING_TAGS.has(el.localName)) return true
    // 自定义元素（含构造期已挂 shadow 的升级元素；尚未升级但已注册的按同口径放行）
    if (el.shadowRoot != null) return true
    if (typeof customElements !== 'undefined' && customElements.get(el.localName) != null) return true
    for (const child of el.childNodes) {
      if (this.isRealContentNode(child)) return true
    }
    return false
  }

  /** P22 暂存记录是否在案且暂存子树仍有真实内容（destroy-on-hide 关闭后命名 slot 节点改名
   *  暂存；宿主 light DOM 与 portal 宿主双查——append-to 挂载期节点物理位置在两者间摆渡）。
   *  只验「有暂存标记」不够：空节点（如空 <div slot="footer">）关闭后同样被打上暂存标记，
   *  宿主随后清空唯一真实内容时，标记在案会让判空放行 → 再点触发器弹空白面板。故复用
   *  isRealContentNode 检查暂存根节点的子树——注意跳过暂存动作自身加在根节点上的 hidden
   *  属性（那是暂存态标记而非内容为空），因此不把根节点整体喂给 elementHasRenderableContent
   *  （其 hidden 短路会恒判空），改为逐子节点判定 */
  private hasStashedSlots(): boolean {
    for (const root of this.stashScope()) {
      for (const n of root.querySelectorAll<HTMLElement>('[data-oas-popover-stash]')) {
        // 暂存根节点带 hidden（暂存态）：从子节点层判定内容，绕开根 hidden 短路
        for (const child of n.childNodes) {
          if (this.isRealContentNode(child)) return true
        }
      }
    }
    return false
  }

  /** P15 hide-empty 判空：无标题/正文/任一命名 slot 内容即空面板（closable 关闭按钮不算内容）。
   *  命名 slot 判空按「面板 slot 的实际分配」（assignedNodes）口径——append-to 挂载把节点
   *  物理搬进 portal 宿主，且 slotchange 在桥接瞬间同步重入（此时 portalSession 句柄尚未
   *  赋值），按物理位置查宿主/组件 light DOM 都会在搬出/搬回瞬间翻转判空结果，驱动
   *  syncPortal 重放拆/挂乒乓死循环（复核 I-1）；assignedNodes 不随物理位置变化，判空
   *  全程恒定。slot 缺失（异常快照无面板结构）回落物理位置查询，不留静默盲区 */
  private isEmptyPopup(): boolean {
    if ((this.titleCache ?? '') !== '') return false
    if (this.getAttr('content', '') !== '') return false
    // P22 暂存节点纳入内容判据：requestOpen 在 update 恢复挂载（unstash）之前判空，关闭后
    // 节点已改名脱离分配——按暂存记录归还判据，否则 hide-empty + destroy-on-hide 有内容
    // 面板关闭后无法再次打开。暂存记录只在关闭态存在（打开瞬间 update 开头 unstash 清空），
    // hide-empty 的空内容拦截（无 slot 节点从未暂存）不受影响
    if (this.hasStashedSlots()) return false
    if (this.panel) {
      for (const name of SLOT_NAMES) {
        const slot = this.panel.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)
        if (slot) {
          for (const n of slot.assignedNodes()) {
            if (this.isRealContentNode(n)) return false
          }
          continue
        }
        for (const n of this.querySelectorAll<HTMLElement>(`[slot="${name}"]`)) {
          if (this.isRealContentNode(n)) return false
        }
        const host = this.portalSession?.host
        for (const n of host?.querySelectorAll<HTMLElement>(`[slot="${name}"]`) ?? []) {
          if (this.isRealContentNode(n)) return false
        }
      }
      return true
    }
    for (const n of this.querySelectorAll<HTMLElement>(SLOT_SELECTOR)) {
      if (this.isRealContentNode(n)) return false
    }
    return true
  }

  // —— P22 destroy-on-hide：关闭后销毁内容（slot 节点 slot 名改写脱离分配 + hidden，属性文本清空）——

  /** destroy-on-hide 暂存/恢复的查找范围：宿主 light DOM + portal 宿主——append-to 关闭
   *  路径 destroyContent 先于 syncPortal(false) 执行（命名 slot 节点尚桥接在 portal 宿主），
   *  单查宿主 light DOM 会漏标，stash 在 append-to 下永不生效（与 hasStashedSlots 双查
   *  口径一致）。无重入隐患：stash 的属性改动不触发宿主 childList，portal 会话未挂
   *  onHostMutation（宿主属性变化不转发） */
  private stashScope(): ParentNode[] {
    const scope: ParentNode[] = [this]
    if (this.portalSession) scope.push(this.portalSession.host)
    return scope
  }

  /** 销毁面板内容：宿主 light DOM 节点不删（宿主资产），改写 slot 名脱离面板分配并 hidden */
  private stashSlots(): void {
    for (const root of this.stashScope()) {
      for (const n of root.querySelectorAll<HTMLElement>(SLOT_SELECTOR)) {
        n.dataset.oasPopoverStash = n.getAttribute('slot') ?? 'content'
        n.setAttribute('slot', 'oas-popover-stash')
        n.hidden = true
      }
    }
  }

  /** 打开瞬间恢复挂载：slot 名还原、hidden 摘除（分配恢复）；查找范围同 stashSlots 双查 */
  private unstashSlots(): void {
    for (const root of this.stashScope()) {
      for (const n of root.querySelectorAll<HTMLElement>('[slot="oas-popover-stash"]')) {
        const orig = n.dataset.oasPopoverStash ?? 'content'
        delete n.dataset.oasPopoverStash
        n.setAttribute('slot', orig)
        n.hidden = false
      }
    }
  }

  /** 关闭时销毁面板内容呈现（重开由 update 恢复挂载并按属性重写） */
  private destroyContent(): void {
    if (!this.panel) return
    this.destroyed = true
    this.stashSlots()
    const contentEl = this.panel.querySelector<HTMLElement>('[part="content"]')
    if (contentEl) contentEl.textContent = ''
    const fallback = this.panel.querySelector<HTMLElement>('.title-text')
    if (fallback) fallback.textContent = ''
    this.contentWritten = false
    this.syncHead()
    this.syncFoot()
    this.syncDescription()
  }
  /** hover 开/合防抖计时器 + 通用开/合延迟计时器 */
  private openTimer: ReturnType<typeof setTimeout> | null = null
  private closeTimer: ReturnType<typeof setTimeout> | null = null
  /** 退场动画结束后的隐藏延时计时器 */
  private closeAnimTimer: ReturnType<typeof setTimeout> | null = null
  /** auto-close 自动关闭计时器 */
  private autoCloseTimer: ReturnType<typeof setTimeout> | null = null
  /** modal 焦点陷阱监听是否已挂 */
  private trapBound = false
  /** 滚动/尺寸变化重定位监听是否已挂 */
  private scrollFollow = false
  private scrollRaf = 0
  /** modal 滚动锁是否已挂（幂等守卫：open 期间多次 update 不重复加锁） */
  private modalLocked = false
  /** portal host 容器（目标容器内的 div + 独立 shadow，样式作用域保真） */
  private portalSession: OverlayPortalSession | null = null
  /** 当前会话挂载时使用的显式 append-to 目标；null 表示自动目标会话（参与全屏无损迁移） */
  private portalExplicitTarget: HTMLElement | null = null
  /** 当前会话挂载时的 modal 态：仅开态切 modal 时才重算宿主层级，普通 update 保留挂载期 LIFO 抬升 */
  private portalModal: boolean | null = null
  /**
   * syncPortal 重入守卫：mountOverlayPortal 内 bridgeSlots 同步搬移命名 slot 节点会触发
   * slotchange → update → syncPortal 重入，此刻 portalSession 尚未赋值仍为 null——重入
   * 二次挂载会覆盖会话句柄，首个会话泄漏（关闭后 body 残留孤儿 portal 宿主）。挂载/拆除
   * 全程置位，重入只标脏（pendingPortalSync），由外层循环重放（含 8 轮上限兜底，见
   * syncPortal——复核 I-1/M-1）。
   */
  private syncingPortal = false
  /** portal 期间监听组件 light DOM 直接子节点增删，及时桥接新增命名插槽（关闭/原位零开销） */
  private slotBridgeObserver: MutationObserver | null = null
  /** 指针坐标（右键光标 / 触屏长按触点）锚点矩形——contextmenu 能力包注入后由 openAtPoint
   *  写入（打开期间按指针定位，关闭清除；滚动重定位回到锚点）。
   *  保持到关闭而非一次性消费：title 吸收（removeAttribute('title') → attributeChangedCallback）
   *  会触发嵌套 update（外层 wasOpen 尚未置 true），一次性消费会让嵌套轮回落锚点定位覆盖指针 */
  private cursorRect: DOMRect | null = null
  /** contextmenu 能力 controller（经能力注册表注入；无则右键族增强静默失效 + dev 告警） */
  private ctxCap: PopoverContextmenuCapability | null = null
  /** 已注入能力名（attachCapabilities 幂等去重） */
  private attachedCaps = new Set<string>()
  /** 能力晚加入订阅的退订函数（connected 期订阅、disconnected 退订防泄漏） */
  private unsubCaps: (() => void) | undefined = undefined
  /** mousedown 触发的时间戳：同一次按压的合成 click 在时间窗内吞没（防双路径叠加切换） */
  private lastMousedownToggle = -MOUSE_SUPPRESS_MS
  /** trigger-keys 切换的时间戳：同一次按键的合成 click 在时间窗内吞没（P2 幂等守卫） */
  private lastKeydownToggle = -MOUSE_SUPPRESS_MS
  /** 指针坐标打开（右键光标 / 触屏长按）时刻：tap 降级下抬手合成 click 在守卫窗口内跳过切换 */
  private lastPointerOpenAt = 0
  /** 上一次观察到的滚动 / 可视视口快照（打开瞬间与每次 onScroll/onResize 更新）：滞留 scroll
   *  事件防御与「用户滚动 vs 可视带推移」分流依据——scrollY 变化按用户滚动处理
   *  （close-on-scroll 生效）；scrollY 未变而 vv 几何（offsetTop/offsetLeft/width/height）
   *  变化仅重定位 */
  private lastScrollY = Number.NaN
  private lastVvTop = Number.NaN
  private lastVvLeft = Number.NaN
  private lastVvWidth = Number.NaN
  private lastVvHeight = Number.NaN
  /** 同帧 resize 标记：窗口尺寸变化会被动回夹 scrollY（浏览器随后派发 scroll 事件），
   *  此时只能重定位、绝不能按用户滚动触发 close-on-scroll */
  private resizePending = false
  /** destroy-on-hide：内容已销毁（打开瞬间恢复挂载） */
  private destroyed = false
  /** P13 关闭后焦点归还目标（property 通道，优先于 final-focus 选择器属性） */
  finalFocusEl: HTMLElement | null = null
  /** 本连接周期的清理函数是否已注册（基类 disconnectedCallback 会执行并清空 cleanupFns，
   *  重连需重挂；本标志防同一连接周期重复注册） */
  private lifecycleBound = false
  /** 共享 Esc 层释放句柄（开态压栈 / 关态与断连释放；幂等；随 Esc 栈注册点同步） */
  private releaseEscapeLayer: (() => void) | null = null

  /**
   * 压入共享 Esc 层（update 打开瞬间与 onReconnect 调用；幂等）。断连态（isConnected=false）
   * 不压——attributeChangedCallback 在断连后仍会跑 update，压入幽灵层会吞掉后续 Esc
   * （重连时 onReconnect 再补压）。
   *
   * 层栈（shared/overlay-stack）是文档级 Esc 唯一收口点、LIFO 顺序——modal/drawer 内打开的
   * popover 由此保证先于底层模态层收到 Esc（本组件自己的 document 监听按注册顺序排在
   * modal 的层之后，没有这层时 Esc 会被 modal 先消费、关错层）。被 oas-before-close 拦截
   * 未实际关闭时仍消费不穿透（对齐 drawer no-esc-close 先例：Esc 已归属本层，决定不关，
   * 底层 modal/drawer 不得连带；组件内 onDocumentKey 的 fall-through 仅作层栈不可达时的兜底）。
   */
  private armEscapeLayer(): void {
    if (this.releaseEscapeLayer) return
    if (!this.isConnected) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'popover',
      active: () => this.hasAttr('open') && this.getAttribute('close-on-escape') !== 'false',
      handle: () => {
        if (!this.closeWith('escape')) return true
        this.restoreFocus()
        return true
      },
    })
  }

  /** 释放共享 Esc 层（幂等；置空句柄以便重开后重新压栈到栈顶） */
  private disarmEscapeLayer(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  /**
   * 能力注入：构造时快照已注册能力 + connected 期订阅晚加入（注册可能晚于元素构造——
   * 入口求值顺序、打包器重排、按需「先组件后能力」、动态 import 等场景）。
   * 未 import 的能力不注入（其右键族分支由 ctxCap 判空回落 core 行为 + dev 告警）。
   */
  constructor() {
    super()
    this.attachCapabilities()
  }

  override connectedCallback(): void {
    // 订阅晚加入 + catch-up 置于 super 之前：contextmenu 能力 hostConnected 会向触发元素
    // 绑 touch 监听/挂断点——先 attach 再走基类渲染 + 控制器 hostConnected，锚点就绪即绑定
    this.unsubCaps = onPopoverCapabilityRegistered(() => this.attachCapabilities())
    this.attachCapabilities()
    super.connectedCallback()
  }

  /** 断开连接时拆除 portal + 能力晚加入退订（面板与 slot 节点移回、host 移除，不留孤儿于 body） */
  override disconnectedCallback(): void {
    this.destroyPortal()
    // 断连兜底释放（幂等）：destroyPortal 还原插槽后，真实浏览器会在微任务里经
    // slotchange → update 重入 update——外点 / 焦点陷阱 / modal 滚动锁 / 滚动跟随 /
    // autoClose 若在此滞留，断连期间仍会锁整页滚动、吞按键、驱动断连实例关闭。
    // 基类 cleanup 再兜一层（全幂等），挂载分支另有 isConnected 门控（未连接只释放不挂载），
    // 三层防线收敛同一目标
    this.unbindOutside()
    if (this.trapBound) {
      this.trapBound = false
      document.removeEventListener('keydown', this.onTrapKey)
    }
    if (this.modalLocked) {
      this.modalLocked = false
      unlockModalScroll()
    }
    if (this.scrollFollow) {
      this.scrollFollow = false
      window.removeEventListener('scroll', this.onScroll, { capture: true })
      window.removeEventListener('resize', this.onResize)
      window.visualViewport?.removeEventListener('resize', this.onResize)
      window.visualViewport?.removeEventListener('scroll', this.onScroll)
      this.resetScrollState()
    }
    if (this.autoCloseTimer) {
      clearTimeout(this.autoCloseTimer)
      this.autoCloseTimer = null
    }
    this.unsubCaps?.()
    this.unsubCaps = undefined
    super.disconnectedCallback()
    // 基类已执行并清空 cleanupFns（Esc 栈 / 外点 / 计时器 / modal 锁 / 滚动跟随全部摘除）：
    // 复位「已注册」标记供重连重挂；焦点陷阱监听已被 cleanup 摘除，trapBound 同步复位，
    // 否则重连后 syncModal 认为陷阱仍在而永不重挂（Tab 逃逸）。复位放在 super 之后——
    // super 内的 cleanup 以 trapBound 为条件摘监听，提前复位会漏摘。
    this.lifecycleBound = false
    this.trapBound = false
  }

  /**
   * 断开重连（append/re-parent/路由缓存摘挂）：基类 cleanup 已摘除文档级监听，这里幂等重挂。
   * 打开态重连是关键路径——Esc 层随断开被 unregisterLayer 移出模块栈，而 update() 的
   * 「打开瞬间」分支被 wasOpen=true 跳过，不重压则 Esc 永久失效。
   * 注意：不把 wasOpen 置 false——那会让 update() 走打开瞬间分支跑 applyInitialFocus，
   * 重连时抢走用户当前焦点（重连不是打开动作）。
   */
  /** 面板未挂载或未打开（重连 / 滚动跟随路径的公共关闭判定） */
  private isPanelClosed(): boolean {
    if (!this.panel) return true
    return !this.hasAttr('open')
  }

  /** 触发通道整体失效（virtual 触发模式或 disabled 禁用，各触发入口的公共 gate） */
  private isTriggerBlocked(): boolean {
    if (this.hasAttr('virtual')) return true
    return this.hasAttr('disabled')
  }

  protected override onReconnect(): void {
    this.bindLifecycle()
    if (this.isPanelClosed()) return
    // 先压共享层再登记模块栈：层栈监听先于模块兜底监听绑定（注册顺序即触发顺序）
    this.armEscapeLayer()
    registerLayer(this)
    if (!this.hasAttr('virtual')) this.bindOutside()
    this.syncScrollFollow(true)
  }

  /** 幂等注入：按 name 去重，已注入的能力不重复 addController */
  private attachCapabilities(): void {
    for (const { name, factory } of registeredPopoverCapabilities()) {
      if (this.attachedCaps.has(name)) continue
      this.attachedCaps.add(name)
      const controller = factory(this)
      this.addController(controller)
      if (name === 'contextmenu') this.ctxCap = controller as PopoverContextmenuCapability
    }
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    const closeIcon = closePath
    return `
      <style>${STYLE}</style>
      <slot></slot>
      <div class="panel" part="panel" role="dialog" aria-hidden="true">
        <div class="panel-inner" part="inner">
          <div class="head" part="head" id="pop-head">
            <div class="title" id="pop-title" part="title"><slot name="title"><span class="title-text"></span></slot></div>
            <slot name="header"></slot>
            <button class="close-btn" part="close" type="button" aria-label="关闭" hidden>
              <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false">${closeIcon}</svg>
            </button>
          </div>
          <div class="body" part="body"><div class="content" part="content"></div><slot name="content"></slot></div>
          <div class="description" id="pop-desc" part="description"><slot name="description"></slot></div>
          <div class="foot" part="foot"><slot name="footer"></slot></div>
        </div>
        <span class="arrow" part="arrow" data-popper-arrow aria-hidden="true"></span>
      </div>
      <div class="backdrop" part="backdrop" aria-hidden="true"></div>
    `
  }

  /** 缓存节点引用 + 绑定触发/外部点击 + 注册清理（render 与水合路径共用） */
  private bind(): void {
    this.panel = this.shadow.querySelector('.panel')
    this.backdrop = this.shadow.querySelector('.backdrop')
    this.closeBtn = this.shadow.querySelector<HTMLButtonElement>('.close-btn')
    this.anchor = this.querySelector(':scope > *') ?? this

    // 面板 id 由 title/content 身份派生（FNV-1a base36）：SSR 快照逐字节确定。
    // panel 的落点有两形态——默认在组件 shadow、`append-to` portal 时移入 portal host 的
    // 独立 shadowRoot；而锚点是宿主 light DOM 元素，两种形态的锚点 aria-controls 都是
    // 跨 shadow IDREF（读屏不解析，为 portal 与非 portal 一致的既有已知限制，非 id
    // 策略引入）。panel 恒在某棵 shadow tree 内，document 级不存在撞号，同内容多实例
    // 同 id 无串扰。SSR 水合快照复用已有 id，缺失（异常/旧快照）时按当前属性派生补写
    if (this.panel && !this.panel.id) {
      this.panel.id = `oas-popover-panel-${stableHash36(`${this.getAttr('title', '')}\u0000${this.getAttr('content', '')}`)}`
    }
    // P1 绑定时机：触发元素挂 aria-haspopup（开/关态的 expanded/controls 在 update 同步）
    this.syncAnchorAria(false)

    // —— 触发方式（trigger，空格分隔多选；运行时改 trigger 走同一监听，处理内按当前属性 gate）——
    this.anchor?.addEventListener('click', () => {
      // mousedown / trigger-keys 切换后同一次按压的合成 click 吞没（时间窗守卫，防双路径叠加切换）
      const now = performance.now()
      if (now - this.lastMousedownToggle < MOUSE_SUPPRESS_MS) return
      if (now - this.lastKeydownToggle < MOUSE_SUPPRESS_MS) return
      if (this.isTriggerBlocked()) return
      // 触屏降级（P3）：coarse pointer 且 trigger 含 hover 时，点击通道接管 tap 切换
      // （hover 通道已停用；fine pointer 不含 click 时点击仍不响应，行为不变）
      const tapToggle = this.tapToggleOnCoarse()
      if (!this.hasTrigger('click') && !tapToggle) return
      // 指针坐标打开（右键光标 / 触屏长按）后抬手的合成 click 是手势收尾，跳过本次切换，
      // 避免「长按打开 → 抬手即被 tap 切换关掉」
      if (tapToggle && this.hasAttr('open') && Date.now() - this.lastPointerOpenAt < POINTER_OPEN_GUARD_MS) return
      this.toggle()
    })
    // P24 mousedown 触发：按下即切换（无需抬起，比 click 快一拍）
    this.anchor?.addEventListener('mousedown', (e) => {
      if (this.isTriggerBlocked()) return
      if (!this.hasTrigger('mousedown')) return
      e.preventDefault()
      this.lastMousedownToggle = performance.now()
      this.toggle()
    })
    this.anchor?.addEventListener('contextmenu', (e) => {
      if (this.isTriggerBlocked()) return
      if (!this.hasTrigger('contextmenu')) return
      e.preventDefault()
      // trigger=contextmenu 的「右键触发开面板」是 core 行为（锚定触发元素打开）；
      // 光标定位（以右键触点为锚点）委托 contextmenu 能力包——能力缺失时回落基础
      // 右键打开（不定位光标），右键族增强静默失效并 dev 告警（见 warnContextmenuCapability）
      if (this.ctxCap) this.ctxCap.openAtCursor(e as MouseEvent)
      else this.requestOpen()
    })
    // 触屏长按 / 断点 matchMedia 监听已随「右键族 machinery」外置到 contextmenu 能力包
    // （feedback/popover/contextmenu）：能力注入后由 controller 的 hostConnected 绑定。
    // hover 触发：悬停宿主（含触发元素）开、移出宿主/浮层面板关；面板入/出也监听，
    // 使悬停区域 = 宿主 + 面板（跨 8px 间隙移动不闪关）
    this.addEventListener('mouseenter', this.onHoverEnter)
    this.addEventListener('mouseleave', this.onHoverLeave)
    this.panel?.addEventListener('mouseenter', this.onPanelEnter)
    this.panel?.addEventListener('mouseleave', this.onPanelLeave)
    // 命名 slot 内容增减时重刷面板（遵守 fresh 冻结语义——关闭态非 fresh 且
    // 已写入过内容时，slot 变更不重写面板，与 syncText 冻结 gate 一致；打开/首次写入正常同步）
    this.panel?.querySelectorAll('slot').forEach((s) =>
      s.addEventListener('slotchange', () => {
        if (!this.hasAttr('open') && !this.hasAttr('fresh') && this.contentWritten) return
        this.update()
      }),
    )
    // focus 触发：聚焦开、失焦（焦点移出宿主/面板）关
    this.addEventListener('focusin', this.onFocusIn)
    this.addEventListener('focusout', this.onFocusOut)
    // trigger-keys：指定按键在触发元素聚焦时切换开合（P2 默认 Enter/Space，可覆盖）
    this.anchor?.addEventListener('keydown', (e) => {
      const ke = e as KeyboardEvent
      if (this.hasAttr('render-panel')) return
      const keys = this.getAttr('trigger-keys', 'Enter Space')
        .split(/\s+/)
        .filter(Boolean)
        .map((k) => (k === 'Space' ? ' ' : k)) // 空格键的 key 值是字面空格
      if (!keys.includes(ke.key)) return
      if (this.isTriggerBlocked()) return
      if (ke.repeat) return
      // P2 幂等守卫：preventDefault 阻止原生 button 的 Enter/Space 合成 click（单路径）；
      // 时间窗再吞没残余合成 click（个别浏览器 keyup 期派发 click 的边缘行为），open 态不重复触发
      e.preventDefault()
      this.lastKeydownToggle = performance.now()
      this.toggle()
    })
    // 外部点击关闭（面板移入 body 后 composedPath 仍含面板自身，见 handleOutside）
    this.bindLifecycle()
    // 关闭按钮（P5：统一走可取消关闭入口）
    this.closeBtn?.addEventListener('click', () => {
      if (this.closeWith('close-btn')) this.restoreFocus()
    })
    // 声明式关层：内容内 data-popover="close" 元素点击即关。
    // 双绑宿主 + 面板：宿主监听覆盖常规场景（happy-dom 亦不实现 slotted 事件穿 shadow），
    // 面板监听覆盖 append-to portal 后（面板在 body，事件不再经宿主）；open 守卫保证双触发幂等
    const onDeclarativeClose = (e: MouseEvent): void => {
      if (!this.hasAttr('open')) return
      const closer = e
        .composedPath()
        .find(
          (n) =>
            n instanceof HTMLElement && n.hasAttribute('data-popover') && n.getAttribute('data-popover') === 'close',
        )
      if (!closer) return
      if (this.closeWith('declarative')) this.restoreFocus()
    }
    this.addEventListener('click', onDeclarativeClose)
    this.panel?.addEventListener('click', onDeclarativeClose)
    this.addEventListener('click', this.onDismissSelect)
    // modal backdrop 点击关闭（点击遮罩即点击外部；P5 可取消）
    this.backdrop?.addEventListener('click', () => {
      if (!this.hasAttr('modal')) return
      this.closeWith('backdrop')
    })
  }

  // P21 dismiss-on-select：面板内容点击（命名 slot 内容 / 面板内部）视为完成选择即关闭
  // （可被 before-close 拦截）。触发元素（默认 slot）不触发——点开即关是反直觉的荒谬行为。
  // portal 期间桥接插槽节点位于 portal 宿主 light DOM，宿主上同步挂摘本监听。
  private readonly onDismissSelect = (e: MouseEvent): void => {
    if (!this.hasAttr('open') || !this.hasAttr('dismiss-on-select')) return
    const path = e.composedPath()
    const inPanel = path.includes(this.panel as unknown as EventTarget)
    const inNamedSlot = path.some(
      (n) => n instanceof HTMLElement && (SLOT_NAMES as readonly string[]).includes(n.getAttribute('slot') ?? ''),
    )
    if (!inPanel && !inNamedSlot) return
    this.closeWith('dismiss')
  }

  /** portal 宿主侧包装：桥接子树事件由转发器截断并沿 owner 逻辑链回传处理，此处跳过防双跑 */
  private readonly onPortalHostDismissSelect = (e: MouseEvent): void => {
    const s = this.portalSession
    if (!s) return
    if (!isPortalBridgedEvent(s.host, e)) this.onDismissSelect(e)
  }

  /**
   * 连接期清理注册（Esc 层 / 外点 / 计时器 / modal 锁与焦点陷阱 / 滚动跟随 / portal 兜底）。
   *
   * 基类 disconnectedCallback 执行并清空 cleanupFns，重连（onReconnect）必须重新注册，
   * 否则第二次断开时 Esc 层滞留模块栈、文档监听与计时器无主。lifecycleBound 守卫同一
   * 连接周期只注册一次（bind 与水合路径都可能进、重连再进不叠）。
   */
  private bindLifecycle(): void {
    if (this.lifecycleBound) return
    this.lifecycleBound = true
    // 外部点击关闭（面板移入 body 后 composedPath 仍含面板自身，见 handleOutside）+ Esc 栈
    this.onCleanup(() => {
      this.disarmEscapeLayer()
      unregisterLayer(this)
    })
    this.onCleanup(() => this.unbindOutside())
    // 计时器统一清理（hover 防抖 + 通用延迟 + 退场隐藏 + auto-close），断开连接无孤儿。
    // （contextmenu 能力的触屏长按计时器由该 controller 自管：hostDisconnected 清理）
    this.onCleanup(() => {
      if (this.openTimer) clearTimeout(this.openTimer)
      if (this.closeTimer) clearTimeout(this.closeTimer)
      if (this.closeAnimTimer) clearTimeout(this.closeAnimTimer)
      if (this.autoCloseTimer) clearTimeout(this.autoCloseTimer)
    })
    // modal 滚动锁与焦点陷阱随打开挂接，断开连接兜底解除（open 期间直接拔 DOM 不留孤儿）
    this.onCleanup(() => {
      if (this.trapBound) document.removeEventListener('keydown', this.onTrapKey)
      if (this.modalLocked) {
        this.modalLocked = false
        unlockModalScroll()
      }
    })
    // 滚动/尺寸变化重定位监听（scroll 用 capture 捕获嵌套容器滚动）
    this.onCleanup(() => {
      window.removeEventListener('scroll', this.onScroll, { capture: true })
      window.removeEventListener('resize', this.onResize)
      window.visualViewport?.removeEventListener('resize', this.onResize)
      window.visualViewport?.removeEventListener('scroll', this.onScroll)
      this.resetScrollState()
    })
    // portal 拆除兜底（disconnectedCallback 已显式调用，cleanup 再兜一层，幂等无孤儿）
    this.onCleanup(() => this.destroyPortal())
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
  }

  /** 真水合：校验 SSR 快照结构（面板骨架存在）后直接接管，跳过 shadow 重建。
   *  title 吸收下宿主无 title 属性（SSR 快照同此）——从快照标题区恢复缓存，
   *  防水合后首次 update 把标题清掉（fresh 冻结 gate 对缓存同样生效） */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.panel')) return false
    const snapTitle = this.shadow.querySelector('[part="title"]')?.textContent ?? ''
    if (snapTitle !== '') this.titleCache = snapTitle
    this.bind()
    return true
  }

  // —— 触发方式（trigger）——

  /** trigger 触发方式列表：'click'/'hover'/'focus'/'contextmenu'/'mousedown'/'manual' 空格分隔多选，默认 click；
   *  P25 render-panel：纯面板渲染无触发语义，一律按 manual 处理 */
  private triggerList(): string[] {
    if (this.hasAttr('render-panel')) return ['manual']
    return this.getAttr('trigger', 'click').split(/\s+/).filter(Boolean)
  }

  private hasTrigger(t: 'click' | 'hover' | 'focus' | 'contextmenu' | 'mousedown'): boolean {
    return this.triggerList().includes(t)
  }

  /** 触屏检测（pointer: coarse），与 tooltip / hover-card / select 的 isMobileSheet 同一模式 */
  private isCoarsePointer(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(pointer: coarse)').matches
  }

  /**
   * 触屏降级（P3）：coarse pointer 且 trigger 含 hover。触屏 tap 会合成 mouseenter/focusin
   * 与 click 连发——hover/focus 打开通道在 coarse 下停用（停用即「tap 切换」语义：点按开、
   * 再点按/外点关），点击通道接管切换；fine pointer 行为完全不变。manual 由 triggerList
   * 天然排除（不含 hover）。
   */
  private tapToggleOnCoarse(): boolean {
    return this.isCoarsePointer() && this.hasTrigger('hover')
  }

  // —— contextmenu 能力宿主面（contextmenu 能力包 controller 经 PopoverContextmenuHost 接口访问宿主）——

  /** 触发元素（能力 controller 绑定 touch 手势的目标；bind 解析后固定，同 anchor）。
   *  用方法而非 getter 暴露：能力宿主面不进入 API 扫描产物（public getter 会被记为组件属性） */
  public getTriggerAnchor(): Element | null {
    return this.anchor
  }

  /** 右键/触屏长按手势门控：非 virtual / 非 disabled / trigger 含 contextmenu
   *  （render-panel 回落 manual，hasTrigger 已处理） */
  public hasContextmenuTrigger(): boolean {
    return !this.hasAttr('virtual') && !this.hasAttr('disabled') && this.hasTrigger('contextmenu')
  }

  /**
   * 以指针坐标（右键光标 / 触屏长按触点）为锚点打开面板：写入光标触点矩形（打开期间
   *  update 按该矩形定位，关闭清除、滚动重定位回到锚点，见 cursorRect）后走常规开请求。
   * contextmenu 能力包调用；无能力包时 contextmenu 右键回落锚点定位打开。
   */
  public openAtPoint(x: number, y: number): void {
    this.cursorRect = {
      left: x,
      top: y,
      right: x,
      bottom: y,
      width: 0,
      height: 0,
    } as DOMRect
    // 记录指针坐标打开时刻：触屏长按抬手的合成 click 在收尾守卫窗口内跳过 tap 切换
    this.lastPointerOpenAt = Date.now()
    this.requestOpen()
  }

  /** 请求宿主重算（contextmenu 能力包断点跨越 matchMedia change → 重解析 placement/size 生效值） */
  public requestRefresh(): void {
    this.update()
  }

  private toggle(): void {
    if (this.hasAttr('open')) this.requestClose(false, 'trigger')
    else this.requestOpen()
  }

  /**
   * open 属性变化分发：宿主直接写属性（增删 open）视为「吸收状态」——更新视觉但不回派
   * oas-open-change（宿主已知，避免受控双向绑定回环）；组件内部触发（点击/外点/Esc 等经
   * writeOpenAttr 写入）照常派发。首帧渲染前不置位（append 前的属性是初始值，非迁移）。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered && !this.internalOpenWrite) {
      this.openFromHost = true
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 内部 open 属性写入：置位 internalOpenWrite，attributeChangedCallback 不标记宿主来源 */
  private writeOpenAttr(open: boolean): void {
    this.internalOpenWrite = true
    try {
      if (open) this.setAttribute('open', '')
      else this.removeAttribute('open')
    } finally {
      this.internalOpenWrite = false
    }
  }

  /** open 状态写入（组件内部触发路径汇聚到这里；宿主直接写属性走吸收分支，不回派事件） */
  private setOpen(open: boolean): void {
    this.writeOpenAttr(open)
  }

  /**
   * P5 统一关闭入口（可取消）：派发 cancelable 的 oas-before-close（detail.source 标注来源），
   * preventDefault 即阻止关闭。各关闭入口（trigger / outside / escape / close-btn /
   * declarative / backdrop / auto / dismiss / scroll）全部汇聚到这里。
   * 公开：模块级 Esc 处理器（openLayers 栈）调用。
   */
  closeWith(source: string): boolean {
    if (!this.hasAttr('open')) return false
    if (!this.emit('before-close', { source }, { cancelable: true })) return false
    this.writeOpenAttr(false)
    return true
  }

  /** 可取消检查（不实际关闭）：requestClose 延迟路径在计时前拦截 */
  private canClose(source: string): boolean {
    if (!this.hasAttr('open')) return false
    return this.emit('before-close', { source }, { cancelable: true })
  }

  /** 通用开请求：open-delay 延迟（hover 路径回落 hover-delay，见 openDelay）；
   *  P15 hide-empty：无内容面板不打开（受控 setAttribute 不拦——面板视觉 gate 见 update） */
  private requestOpen(hover = false): void {
    if (this.isTriggerBlocked()) return
    if (this.hasAttr('hide-empty') && this.isEmptyPopup()) return
    this.clearCloseTimer()
    const delay = this.openDelayMs(hover)
    if (delay > 0) {
      this.clearOpenTimer()
      this.openTimer = setTimeout(() => this.setOpen(true), delay)
    } else {
      this.setOpen(true)
    }
  }

  /** 通用关请求：close-delay 延迟（hover 路径回落 hover-hide-delay）；P5 计时前拦截 */
  private requestClose(hover = false, source = 'trigger'): void {
    if (this.hasAttr('virtual')) return
    if (!this.canClose(source)) return
    this.clearOpenTimer()
    const delay = this.closeDelayMs(hover)
    if (delay > 0) {
      this.clearCloseTimer()
      this.closeTimer = setTimeout(() => {
        if (this.hasAttr('open')) this.setOpen(false)
      }, delay)
    } else {
      this.setOpen(false)
    }
  }

  /** 开延迟：hover 路径优先 hover-delay，回落 open-delay，再回落默认 150；非 hover 用 open-delay（默认 0） */
  private openDelayMs(hover: boolean): number {
    if (hover) {
      const h = Number.parseInt(this.getAttr('hover-delay', ''), 10)
      if (Number.isFinite(h) && h >= 0) return h
      const g = Number.parseInt(this.getAttr('open-delay', ''), 10)
      if (Number.isFinite(g) && g >= 0) return g
      return HOVER_DELAY
    }
    const n = Number.parseInt(this.getAttr('open-delay', ''), 10)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }

  /** 关延迟：hover 路径优先 hover-hide-delay，回落 close-delay，再回落默认 100；非 hover 用 close-delay（默认 0） */
  private closeDelayMs(hover: boolean): number {
    if (hover) {
      const h = Number.parseInt(this.getAttr('hover-hide-delay', ''), 10)
      if (Number.isFinite(h) && h >= 0) return h
      const g = Number.parseInt(this.getAttr('close-delay', ''), 10)
      if (Number.isFinite(g) && g >= 0) return g
      return HOVER_HIDE_DELAY
    }
    const n = Number.parseInt(this.getAttr('close-delay', ''), 10)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }

  private clearOpenTimer(): void {
    if (this.openTimer) {
      clearTimeout(this.openTimer)
      this.openTimer = null
    }
  }

  private clearCloseTimer(): void {
    if (this.closeTimer) {
      clearTimeout(this.closeTimer)
      this.closeTimer = null
    }
  }

  private onHoverEnter = (): void => {
    if (this.tapToggleOnCoarse()) return // 触屏降级：coarse 下 hover 打开停用（tap 切换接管）
    if (this.hasTrigger('hover')) this.requestOpen(true)
  }

  private onHoverLeave = (e: MouseEvent): void => {
    if (!this.hasTrigger('hover')) return
    // 触屏降级：tap 合成的 mouseleave 不得关掉刚 tap 打开的面板（关闭走 tap/外点）
    if (this.tapToggleOnCoarse()) return
    // 指针移到浮层面板（shadow 内）或宿主 light DOM 内不关：悬停区域 = 宿主 + 面板
    if (this.hoverTargetInside(e.relatedTarget)) return
    this.requestClose(true)
  }

  private onPanelEnter = (): void => {
    if (!this.hasTrigger('hover')) return
    if (this.tapToggleOnCoarse()) return // 触屏降级：无 hover 语义
    this.clearCloseTimer()
  }

  private onPanelLeave = (e: MouseEvent): void => {
    if (!this.hasTrigger('hover')) return
    // 触屏降级：tap 合成的 mouseleave 不得关掉刚 tap 打开的面板
    if (this.tapToggleOnCoarse()) return
    if (this.hoverTargetInside(e.relatedTarget)) return
    this.requestClose(true)
  }

  /** 指针/焦点移到的目标是否仍在「宿主 + 浮层面板」区域内（跨 shadow 时 relatedTarget 已 retarget 到 shadow host） */
  private hoverTargetInside(rel: EventTarget | null): boolean {
    if (!rel || !(rel instanceof Node)) return false
    if (this.contains(rel) || this.shadow.contains(rel)) return true
    const host = this.portalSession?.host
    return !!host && (rel === host || host.contains(rel) || (host.shadowRoot?.contains(rel) ?? false))
  }

  private onFocusIn = (): void => {
    if (this.tapToggleOnCoarse()) return // 触屏降级：tap 会 focusin+click 连发，打开统一走 tap 切换
    if (this.hasTrigger('focus')) this.requestOpen()
  }

  private onFocusOut = (e: FocusEvent): void => {
    if (!this.hasTrigger('focus')) return
    // 触屏降级：焦点迁移不关闭（tap 打开的面板的关闭走 tap/外点）
    if (this.tapToggleOnCoarse()) return
    if (this.hoverTargetInside(e.relatedTarget)) return
    this.requestClose()
  }

  /** portal 宿主侧包装：桥接子树事件由转发器截断并沿 owner 逻辑链回传处理，此处跳过防双跑
   *  （归属判定与监听注册顺序无关——打开时插槽后置、运行中动态追加均正确） */
  private readonly onPortalHostFocusOut = (e: FocusEvent): void => {
    const s = this.portalSession
    if (!s) return
    if (!isPortalBridgedEvent(s.host, e)) this.onFocusOut(e)
  }

  // —— 外部点击 / Esc / 焦点还原 ——

  private handleOutside = (e: MouseEvent): void => {
    if (!this.hasAttr('open')) return
    // P4 close-on-outside 开关（默认 true 保持现行为）
    if (this.getAttr('close-on-outside', 'true') === 'false') return
    const path = e.composedPath()
    // 面板（含 portal 到 body 后）与宿主都在路径内视为内部点击
    if (path.includes(this) || path.includes(this.panel as unknown as EventTarget)) return
    if (this.portalSession && path.includes(this.portalSession.host)) return
    if (path.some((n) => n instanceof Node && this.shadow.contains(n))) return
    this.closeWith('outside')
  }

  /**
   * 外点关闭监听挂接（与虚锚点互斥：virtual 由宿主控制生命周期）。
   *
   * 除 document 级 click 外补一条 **pointerup（触屏/笔）** 通道：WebKit 对非交互目标上的
   * tap 只派发 pointer 事件、不合成兼容 click（真机实测：tap 在 div 上只有 pointerdown/
   * pointerup），移动端 Safari 同源行为使 document 级 click 外点关闭失效——共享
   * shared/outside-dismiss 的既有口径（pointer 事件在触屏路径始终可达）。
   */
  private bindOutside(): void {
    // 断连态不挂全局外点监听（断连后微任务 slotchange / 属性通道仍会跑 update 的复活窗口）：
    // 未连接只释放不挂载，重连由 connectedCallback → update 幂等补挂（popconfirm 同口径）
    if (!this.isConnected) {
      this.unbindOutside()
      return
    }
    addOutsideDismiss(this.handleOutside)
  }

  private unbindOutside(): void {
    removeOutsideDismiss(this.handleOutside)
  }

  /**
   * Esc 关闭后焦点还原到触发元素（公开：模块级 Esc 处理器与宿主均可调用）。
   * P13 final-focus：归还目标可配——finalFocusEl property > final-focus 选择器 > 触发元素。
   * virtual 模式无真实锚点，跳过（宿主自行管理焦点；配置了 final-focus/finalFocusEl 仍生效）。
   */
  restoreFocus(): void {
    const sel = this.getAttr('final-focus', '').trim()
    const target = this.finalFocusEl ?? (sel ? document.querySelector<HTMLElement>(sel) : null)
    if (target) {
      target.focus()
      return
    }
    if (this.hasAttr('virtual')) return
    this.focusAnchor()
  }

  /**
   * 焦点归还到触发元素：触发元素是不可聚焦的自定义元素宿主（如 oas-button，无 tabindex、
   * focus() 为 no-op）时，退化到其 shadow 内第一个可见可聚焦控件——否则 Esc 关闭后焦点掉 body
   * （NVDA 实测：popover 从 oas-button 打开，Esc 后 activeElement=BODY）。
   */
  private focusAnchor(): void {
    const anchor = this.anchor as HTMLElement | null
    if (!anchor) return
    anchor.focus()
    const landed = document.activeElement
    if (landed === anchor || (landed instanceof Node && anchor.contains(landed))) return
    const inner = this.firstVisibleFocusable(anchor.shadowRoot)
    inner?.focus()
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

  /** P1 触发元素 ARIA 关联三时机（绑定/开/关）：haspopup + expanded（随面板实际可见态）+ controls（面板 id）。
   *  virtual（宿主自管触发器）与 render-panel（无触发语义）跳过；
   *  SSR 渲染端跳过（快照为关闭态骨架，浏览器水合后 bind/update 补齐——同测量组件未校正态惯例） */
  private syncAnchorAria(showPanel: boolean): void {
    if (isSsrRuntime()) return
    const anchor = this.anchor
    if (!anchor || !(anchor instanceof HTMLElement)) return
    if (this.hasAttr('virtual') || this.hasAttr('render-panel') || anchor === this) return
    anchor.setAttribute('aria-haspopup', 'dialog')
    anchor.setAttribute('aria-expanded', String(showPanel))
    if (this.panel?.id) anchor.setAttribute('aria-controls', this.panel.id)
  }

  // —— 定位（12 向 / 双轴偏移 / 碰撞细调 / 宽度）——
  // （触屏长按 machinery 已外置到 contextmenu 能力包，见 oas-popover-contextmenu.ts）

  /** 虚拟锚点矩形（同 tooltip 的 virtual 语义）：virtual-x/y 视口坐标 > virtual-anchor 元素选择器 > 无锚点 */
  private virtualRect(): DOMRect | null {
    const x = parseFloat(this.getAttr('virtual-x'))
    const y = parseFloat(this.getAttr('virtual-y'))
    if (Number.isFinite(x) && Number.isFinite(y)) {
      return {
        left: x,
        top: y,
        right: x,
        bottom: y,
        width: 0,
        height: 0,
      } as DOMRect
    }
    const sel = this.getAttr('virtual-anchor')
    if (sel) {
      const el = document.querySelector(sel)
      if (el) return el.getBoundingClientRect()
    }
    return null
  }

  /** 计算当前锚点矩形：虚拟坐标 > 虚拟锚点元素 > 默认宿主锚点。
   *  P25 render-panel：无触发语义，定位回落 virtual 坐标/锚点（无则不定位，宿主用 append-to 自行摆放） */
  private anchorRect(): DOMRect | null {
    if (this.hasAttr('virtual') || this.hasAttr('render-panel')) return this.virtualRect()
    return this.anchor?.getBoundingClientRect() ?? null
  }

  /** offset 双轴偏移：主轴 distance + 交叉轴 skid（"12" 或 "12, 20"），缺省 8 / 0 */
  private parseOffset(): { distance: number; skid: number } {
    const d = Number.parseInt(this.getAttr('offset', String(GAP)).split(',')[0]?.trim() ?? '', 10)
    const s = Number.parseInt(this.getAttr('offset', String(GAP)).split(',')[1]?.trim() ?? '', 10)
    const distance = Number.isFinite(d) && d >= 0 ? d : GAP
    const skid = Number.isFinite(s) ? s : 0
    return { distance, skid }
  }

  /** collision-padding：视口边缘夹取边距（px），默认 4 */
  private collisionPaddingPx(): number {
    const n = Number.parseInt(this.getAttr('collision-padding', ''), 10)
    return Number.isFinite(n) && n >= 0 ? n : COLLISION_PAD
  }

  /** fallback-placements：回退序列（逗号或空格分隔），空 = 走默认翻转 */
  private fallbackList(): string[] {
    return this.getAttr('fallback-placements', '')
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }

  /** 某 placement 的主轴基向在可视视口内是否放得下（含间距，边距按 collision-padding；边界含可视带偏移） */
  private fitsMain(
    placement: string,
    anchorRect: DOMRect,
    panelRect: DOMRect,
    distance: number,
    padding: number,
    viewport: ViewportRect,
  ): boolean {
    const main = /^(top|bottom|left|right)/.exec(placement.trim())?.[1] as PlacementBase | undefined
    switch (main) {
      case 'top':
        return anchorRect.top - panelRect.height - distance >= viewport.offsetTop + padding
      case 'bottom':
        return anchorRect.bottom + panelRect.height + distance <= viewport.offsetTop + viewport.height - padding
      case 'left':
        return anchorRect.left - panelRect.width - distance >= viewport.offsetLeft + padding
      case 'right':
        return anchorRect.right + panelRect.width + distance <= viewport.offsetLeft + viewport.width - padding
      default:
        return false
    }
  }

  /** 锚点矩形与可视视口是否有交集（hide-when-detached 判定；边界含可视带偏移） */
  private detached(anchorRect: DOMRect, viewport: ViewportRect): boolean {
    const right = viewport.offsetLeft + viewport.width
    const bottom = viewport.offsetTop + viewport.height
    return (
      anchorRect.left > right ||
      anchorRect.right < viewport.offsetLeft ||
      anchorRect.top > bottom ||
      anchorRect.bottom < viewport.offsetTop
    )
  }

  /**
   * 面板定位：委托共享定位引擎 computePosition（12 向 placement + 主轴翻转保留对齐后缀 +
   * 交叉轴 skidding + collisionPadding 视口夹取），双轴偏移 offset 拆为 gap 与 skidding 传入。
   * fallback-placements 非空时（自定义回退序列）：请求 + 回退逐项 fit，首个 fit 者胜出，
   * 全不 fit 取序列末位（引擎夹取兜底）；未设置回退序列走引擎默认主轴翻转。
   * hide-when-detached：锚点完全脱离视口时面板隐藏（P18 sticky=always 优先——贴边不隐藏）。
   * anchorOverride：指针坐标锚点矩形（右键光标/触屏长按，contextmenu 能力写入；打开期间持续生效）。
   */
  private position(anchorOverride?: DOMRect): void {
    if (!this.panel) return
    let anchorRect = anchorOverride ?? this.anchorRect()
    if (!anchorRect) return
    const viewport = getViewportRect()
    const sticky = this.getAttr('sticky', 'partial')
    const detachedNow = this.detached(anchorRect, viewport)
    // hide-when-detached：锚点完全脱离视口 → 面板隐藏（打开语义保留，避免孤悬屏外）；
    // sticky=always 优先（锚点滚出后贴视口边缘不消失）
    if (this.hasAttr('hide-when-detached') && sticky !== 'always') {
      this.panel.hidden = detachedNow
      if (detachedNow) return
    }
    // P18 sticky=always 且锚点脱离：锚点矩形夹到视口内（面板贴边保位），
    // 跳过主动翻转（按声明 placement 保位，避免滚动时对向翻转跳动；引擎夹取仍生效）
    const stickToEdge = sticky === 'always' && detachedNow
    if (stickToEdge) anchorRect = this.clampRectToViewport(anchorRect, viewport)
    const panelRect = this.panel.getBoundingClientRect()
    const autoAdjust = this.getAttr('auto-adjust-overflow', 'true') !== 'false'
    const padding = this.collisionPaddingPx()
    const { distance, skid } = this.parseOffset()
    // P23 断点简写解析（"bottom md:right" 按当前视口宽度取生效值）
    const requested = this.resolveResponsive(this.getAttr('placement', 'top'))
    const fallbacks = this.fallbackList()

    let actual = requested
    if (fallbacks.length > 0) {
      if (autoAdjust && !stickToEdge) {
        const candidates = [requested, ...fallbacks]
        actual =
          candidates.find((p) => this.fitsMain(p, anchorRect, panelRect, distance, padding, viewport)) ??
          candidates[candidates.length - 1]!
      } else {
        actual = requested
      }
    }

    const r = computePosition(anchorRect, panelRect, actual as Placement, viewport, distance, autoAdjust, {
      direction: resolveDirection(this),
      skidding: skid,
      collisionPadding: padding,
    })
    this.panel.style.top = `${r.top}px`
    this.panel.style.left = `${r.left}px`
    this.panel.setAttribute('data-placement', r.placement)
    this.setAnimOrigin(r.placement)
    this.positionArrow(anchorRect, r.placement)
    this.syncMaxHeight(r.placement, anchorRect)
  }

  /** 锚点矩形夹取到可视视口内（sticky=always 贴边保位的锚点侧等价矩形；边界含可视带偏移） */
  private clampRectToViewport(r: DOMRect, viewport: ViewportRect): DOMRect {
    const pad = this.collisionPaddingPx()
    const offLeft = viewport.offsetLeft
    const offTop = viewport.offsetTop
    const w = Math.min(r.width, viewport.width - pad * 2)
    const h = Math.min(r.height, viewport.height - pad * 2)
    const left = Math.max(offLeft + pad, Math.min(r.left, offLeft + viewport.width - pad - w))
    const top = Math.max(offTop + pad, Math.min(r.top, offTop + viewport.height - pad - h))
    return {
      left,
      top,
      right: left + w,
      bottom: top + h,
      width: w,
      height: h,
    } as DOMRect
  }

  /**
   * P9 available-height / P10 scrollable：面板最大高度约束。
   * available-height → 主轴方向可视视口剩余空间；scrollable 单独开启时兜底同值（滚动有界）；
   * 两者都未开启不约束（现行为）。水平放置（left/right）按可视视口高约束。
   * 可视带被软键盘/捏合缩放推移时按 [offsetTop, offsetTop+height] 扣减，不按布局视口。
   */
  private syncMaxHeight(placement: string, anchorRect: DOMRect): void {
    if (!this.panel) return
    const constrain = this.hasAttr('available-height') || this.hasAttr('scrollable')
    if (!constrain) {
      this.panel.style.maxHeight = ''
      return
    }
    const pad = this.collisionPaddingPx()
    const { distance } = this.parseOffset()
    const vp = getViewportRect()
    let avail: number
    if (placement.startsWith('top')) avail = anchorRect.top - vp.offsetTop - distance - pad
    else if (placement.startsWith('bottom')) avail = vp.offsetTop + vp.height - anchorRect.bottom - distance - pad
    else avail = vp.height - pad * 2
    this.panel.style.maxHeight = `${Math.max(avail, 0)}px`
  }

  // —— 断点简写生效值（协议同 space/grid：基础值 + 空格分隔 `断点:值`，mobile-first min-width） ——
  // 断点响应 machinery 属于 contextmenu 能力包（见 oas-popover-contextmenu.ts）：
  // 生效值解析委托该能力；core-only 回落基础值（断点适配静默失效，配置会 dev 告警）

  /** 断点简写生效值：能力注入时委托 contextmenu controller 按视口宽度解析；
   *  能力缺失（core-only）时回落基础值（忽略 `断点:值` 分段） */
  private resolveResponsive(raw: string): string {
    if (this.ctxCap) return this.ctxCap.resolveResponsive(raw)
    const tokens = raw.trim().split(/\s+/)
    const base = tokens[0] ?? ''
    return base.includes(':') ? '' : base
  }

  /**
   * 开合动画原点（transform-origin）随 placement 感知方向：
   * 主轴方向决定「从哪条边向外展开」（bottom 系列从顶边、top 系列从底边、left 系列从右边、right 系列从左边），
   * -start/-end 把交叉轴原点贴到对齐边，未对齐时居中。写入 --oas-origin-x/y，内层 .panel-inner 继承消费。
   */
  private setAnimOrigin(placement: string): void {
    const base = placement.startsWith('top')
      ? 'top'
      : placement.startsWith('bottom')
        ? 'bottom'
        : placement.startsWith('left')
          ? 'left'
          : 'right'
    const align: Align = placement.endsWith('-start') ? 'start' : placement.endsWith('-end') ? 'end' : ''
    const cross = (s: string, e: string): string => (align === 'start' ? s : align === 'end' ? e : 'center')
    const originX = base === 'top' || base === 'bottom' ? cross('left', 'right') : base === 'left' ? 'right' : 'left'
    const originY = base === 'left' || base === 'right' ? cross('top', 'bottom') : base === 'top' ? 'bottom' : 'top'
    this.panel?.style.setProperty('--oas-origin-x', originX)
    this.panel?.style.setProperty('--oas-origin-y', originY)
  }

  /** arrow 布尔属性：默认 true（显示箭头），仅 arrow="false" 隐藏 */
  private showArrow(): boolean {
    return this.getAttr('arrow', 'true') !== 'false'
  }

  /**
   * 箭头定位：箭头永远指向锚点在面板指向边的中心投影（夹取在面板边内）——面板被
   * 视口边缘 clamp 平移后箭头仍跟随锚点，不停在面板中点。
   * 全 placement 生效（center 未 clamp 时计算值即面板中心，与 CSS 兜底一致）；
   * arrow-merge 除外：箭头由 CSS 钉死面板角点（直角三角贴角共边），内联偏移会让三角盒
   * 脱离角点、破坏与面板角的共边衔接——跳过指向计算。
   * 12 向 placement 下按基向判断主轴（data-placement 前缀匹配）。
   */
  private positionArrow(anchorRect: DOMRect, placement: string): void {
    if (!this.panel) return
    const arrow = this.panel.querySelector<HTMLElement>('[data-popper-arrow]')
    if (!arrow) return
    arrow.style.removeProperty('--arrow-x')
    arrow.style.removeProperty('--arrow-y')
    if (!this.showArrow()) return
    if (this.hasAttr('arrow-merge')) return
    const panelRect = this.panel.getBoundingClientRect()
    const clampV = (v: number, max: number): number => Math.max(ARROW_PAD, Math.min(v, max))
    // 箭头宽高走 token（与 CSS 同一真源）：宿主改形状时 clamp 边界同步跟随
    const arrowW = cssVarPx(this, '--oas-popover-arrow-width', 12)
    const arrowH = cssVarPx(this, '--oas-popover-arrow-height', 12)
    if (placement.startsWith('top') || placement.startsWith('bottom')) {
      const center = anchorRect.left + anchorRect.width / 2
      const x = clampV(center - panelRect.left - arrowW / 2, panelRect.width - ARROW_PAD - arrowW)
      arrow.style.setProperty('--arrow-x', `${x}px`)
    } else {
      const center = anchorRect.top + anchorRect.height / 2
      const y = clampV(center - panelRect.top - arrowH / 2, panelRect.height - ARROW_PAD - arrowH)
      arrow.style.setProperty('--arrow-y', `${y}px`)
    }
  }

  /**
   * 宽度定制：width 数字 → px；'trigger' → 与触发元素同宽；其余按 CSS 值（如 50%、240px）。
   * same-width（能力缺口）：面板宽度=触发器宽度的布尔快捷通道（width 属性未显式设置时生效，
   * 显式 width 优先），并内联归零 min-width 保证「严格等宽」不被面板默认 min-width 抬杠，
   * 退出（移除属性/改走显式 width）时归还 CSS 兜底。虚拟 0 尺寸点位（宽 0）视为未设置，
   * 保留 min-width 兜底。
   */
  private syncWidth(): void {
    if (!this.panel) return
    const raw = this.getAttr('width', '').trim()
    if (this.hasAttr('same-width') && raw === '') {
      const r = this.anchorRect()
      if (r && r.width > 0) {
        // 严格等宽按 border-box 写（面板 padding/border 含在内，否则渲染比触发器宽出 padding×2）
        this.panel.style.boxSizing = 'border-box'
        this.panel.style.width = `${r.width}px`
        this.panel.style.minWidth = '0px'
      }
      return
    }
    this.panel.style.minWidth = ''
    this.panel.style.boxSizing = ''
    if (!raw) {
      this.panel.style.width = ''
      return
    }
    if (raw === 'trigger') {
      const r = this.anchorRect()
      if (r && r.width > 0) this.panel.style.width = `${r.width}px`
      return
    }
    const n = Number(raw)
    this.panel.style.width = Number.isFinite(n) && raw !== '' ? `${n}px` : raw
  }

  // —— 初始焦点与焦点移入 ——

  /**
   * 打开瞬间的焦点策略（优先级：modal 必聚焦 > initial-focus 指定选择器 > focus-on-open 首个可聚焦）：
   * - modal：焦点必须进面板（遮罩 + 焦点锁的模态语义），走 focusPanel
   * - initial-focus：按选择器定位元素（宿主 light DOM 优先，含 slot 内容），解析不到回落
   * - focus-on-open：面板内首个可聚焦元素
   */
  private applyInitialFocus(): void {
    if (this.hasAttr('modal')) {
      this.focusPanel()
      return
    }
    const sel = this.getAttr('initial-focus', '').trim()
    if (sel) {
      const target = this.querySelector<HTMLElement>(sel) ?? document.querySelector<HTMLElement>(sel)
      if (target) {
        target.focus()
        return
      }
    }
    if (this.hasAttr('focus-on-open')) this.focusPanel()
  }

  /**
   * 把焦点移入面板内容（键盘可达）：
   * 优先面板内（shadow + 命名插槽 light DOM）第一个可聚焦元素；
   * 无可聚焦元素时让面板自身可编程聚焦（tabindex=-1，不进 Tab 序）。
   */
  private focusPanel(): void {
    if (!this.panel) return
    const sel = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    const inShadow = this.panel.querySelector<HTMLElement>(sel)
    if (inShadow && !inShadow.hasAttribute('hidden')) {
      inShadow.focus()
      return
    }
    const slot = this.panel.querySelector<HTMLSlotElement>('slot[name="content"]')
    const nodes = slot ? slot.assignedNodes({ flatten: true }) : []
    for (const n of nodes) {
      if (!(n instanceof HTMLElement)) continue
      const f = n.matches(sel) ? n : n.querySelector<HTMLElement>(sel)
      if (f) {
        f.focus()
        return
      }
    }
    this.panel.setAttribute('tabindex', '-1')
    this.panel.focus()
  }

  // —— portal（append-to）——

  /** 重入标脏：syncPortalInner 执行期间（挂载/拆除）再入的 syncPortal 请求不丢弃，外层循环重放 */
  private pendingPortalSync = false

  /**
   * portal 同步（重入安全）。portal 挂载（样式作用域保真 + slot 内容桥接）：
   * 打开且设置 append-to 时，面板移入目标容器内的 portal host（div + 独立 open shadow，
   * STYLE 注入其中）。曾缺陷：裸 appendChild 到 body——面板脱离 shadow 树后 scoped CSS
   * 全部失效（position:fixed / 背景 / 边框 / 圆角丢失），以 static 掉到文档流末尾、
   * 随页面滚动乱飘（「Portal 面板不能稳定」）。定位基于视口坐标（fixed），移出后计算
   * 不受宿主影响；关闭移回原 shadow，host 销毁无孤儿。
   * host 不吞指针（pointer-events:none），面板自身显式 auto（STYLE .panel 规则）保持可交互；
   * modal 形态 host z 序抬到遮罩（--oas-z-overlay）之上，普通形态 --oas-z-dropdown。
   * slot 桥接：面板内 <slot name="content"> 的分配只看「直接 host」——面板搬进新 shadow 后
   * 原宿主 light DOM 的 [slot=content] 节点分配不到。桥接做法：把这些节点同步移入 portal
   * host 的 light DOM（物理同 host，分配恢复），关闭时移回宿主。
   *
   * 重入语义：挂载/拆除期间（mountOverlayPortal 桥接 slot 同步触发 slotchange → update →
   * syncPortal）的再入请求不丢弃——标脏后由外层循环按「当前最新 open / append-to」重算
   * 目标态重放，直至无新重入稳定。曾：直接 return 丢弃重入 → 挂载中收到的关闭/换目标
   * 请求丢失（孤儿宿主滞留 / 宿主滞留旧目标）、拆除中收到的打开请求丢失（会话为空 +
   * wasOpen 与 open 失配 + Esc 层栈失衡失效）。
   */
  private syncPortal(open: boolean): void {
    if (this.syncingPortal) {
      this.pendingPortalSync = true
      return
    }
    this.syncingPortal = true
    try {
      let pass = open
      // 重放硬上限（8 轮）：重入标脏后按最新属性重算目标态重放，正常 2~3 轮收敛；判空/
      // 目标态异常振荡（如 hide-empty 口径随桥接翻转）时超限强制拆会话收敛并告警一次，
      // 杜绝任何未知同步死循环（Chromium 挂死 / happy-dom OOM——复核 I-1 兜底）
      for (let round = 0; round < 8; round++) {
        this.pendingPortalSync = false
        this.syncPortalInner(pass)
        if (!this.pendingPortalSync) return
        // 有重入发生：按当前最新属性重算目标态再跑一轮（挂载/拆除的副作用可能再次触发
        // 重入，循环直至稳定；每轮都按最新态幂等同步，与 update 的 showPanel 口径一致）
        pass = this.hasAttr('open') && !(this.hasAttr('hide-empty') && this.isEmptyPopup())
      }
      this.pendingPortalSync = false
      this.destroyPortal()
      devWarn('popover portal 同步重放超限（目标态持续振荡），已强制拆除 portal 会话收敛')
    } finally {
      this.syncingPortal = false
    }
  }

  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位（显式 append-to 优先） */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 宿主层级：modal 形态抬到遮罩档之上，普通形态走下拉档（开态切 modal 时同步刷新） */
  private portalZIndex(): string {
    return this.hasAttr('modal')
      ? 'calc(calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040)) + 1)'
      : 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))'
  }

  private syncPortalInner(open: boolean): void {
    const sel = this.getAttr('append-to', '').trim()
    const hasExplicitTarget = sel !== ''
    // 显式 append-to 优先于 portal 开关；未设 append-to 时仅「打开 + portalOn + 直连 document」
    // 挂自动目标宿主（省略 target，走 resolveDefaultPortalTarget + 全屏自动迁移账本），
    // 否则（关闭 / portal="off" / SSR / 内嵌他组件 shadow / 显式目标未命中）拆会话回退原位。
    const explicitTarget = hasExplicitTarget
      ? sel === 'body'
        ? document.body
        : document.querySelector<HTMLElement>(sel)
      : null
    if (
      !this.panel ||
      !open ||
      (hasExplicitTarget ? !explicitTarget : !this.portalOn() || this.getRootNode() !== document)
    ) {
      this.destroyPortal()
      return
    }
    const reusable =
      this.portalSession &&
      (explicitTarget
        ? this.portalExplicitTarget === explicitTarget && this.portalSession.host.parentNode === explicitTarget
        : this.portalExplicitTarget === null)
    if (reusable) {
      // 会话复用：先按 owner 最新 computed 刷新宿主转发（变量 + 继承排版上下文），再补桥接——
      // 开态期间 owner 的 computed 变化（嵌套 provider 切主题 / 宿主级变量覆写）经 update 到达
      // 这里，不刷新则面板停留旧主题/旧色。自动目标会话的挂载点迁移由共享全屏监听无损完成。
      // 仅 modal 态翻转时重算宿主层级（先落名义档再走同源 LIFO 协调）；普通 update 不重写
      // inline z-index，保留挂载期（含 title 吸收嵌套 update）已完成的 LIFO 抬升。
      const modal = this.hasAttr('modal')
      if (this.portalModal !== modal) {
        this.portalModal = modal
        this.portalSession!.host.style.zIndex = this.portalZIndex()
        coordinateOverlayHostZ(this.portalSession!.host, this)
      }
      this.portalSession!.forwardVars()
      this.portalSession!.bridgeSlots()
      return
    }
    this.destroyPortal()
    const session = mountOverlayPortal({
      component: 'popover',
      style: STYLE,
      panel: this.panel,
      owner: this,
      ...(explicitTarget ? { target: explicitTarget } : {}),
      zIndex: this.portalZIndex(),
      slotSelector: SLOT_SELECTOR,
      // 变量转发 + 继承排版上下文：宿主级 --oas-popover-* 覆写随面板进 portal（断链消解），
      // direction / font-size 等继承型排版属性按 computed 转发（RTL/字号跟随宿主），
      // 与其它浮层组件的 portal 策略一致
      inheritContext: true,
    })
    if (!session) return
    this.portalSession = session
    this.portalExplicitTarget = explicitTarget
    this.portalModal = this.hasAttr('modal')
    // modal 遮罩与面板同宿主随迁：留在组件 shadow 会被祖先 transform / overflow:hidden 捕获裁剪，
    // 全视口遮罩退化成卡片盒。先于 panel 插入保持遮罩在下、面板在上的相对位次。
    const hostRoot = session.host.shadowRoot
    if (this.backdrop && hostRoot && !hostRoot.contains(this.backdrop)) {
      hostRoot.insertBefore(this.backdrop, this.panel)
    }
    // focusout / dismiss-on-select 通道扩 portal 宿主：面板桥接后焦点离开与插槽点击不再冒泡到
    // 组件宿主，在 portal 宿主上补挂同款监听（内部移动/内部判定均已识别宿主，不误触发）
    session.host.addEventListener('focusout', this.onPortalHostFocusOut)
    session.host.addEventListener('click', this.onPortalHostDismissSelect)
    // portal 期间面板 slot 在宿主 shadow 内，组件 light DOM 新增命名插槽不会触发面板
    // slotchange——观察直接子节点增删触发 update 补桥接（重入由 syncPortal 标脏收敛，无回环）
    if (typeof MutationObserver === 'function' && !this.slotBridgeObserver) {
      this.slotBridgeObserver = new MutationObserver(() => {
        if (this.portalSession) this.update()
      })
      this.slotBridgeObserver.observe(this, { childList: true })
    }
  }

  /** portal 拆除：面板与遮罩移回原 shadow（引用与监听保留），slot 节点移回宿主，宿主移除无孤儿 */
  private destroyPortal(): void {
    this.slotBridgeObserver?.disconnect()
    this.slotBridgeObserver = null
    if (this.portalSession) {
      const session = this.portalSession
      session.host.removeEventListener('focusout', this.onPortalHostFocusOut)
      session.host.removeEventListener('click', this.onPortalHostDismissSelect)
      // 先还原遮罩：session.destroy() 按挂载时记录的原父与原 nextSibling 锚点精确插回面板位次
      const hostRoot = session.host.shadowRoot
      if (this.backdrop && hostRoot?.contains(this.backdrop)) {
        this.shadow.appendChild(this.backdrop)
      }
      session.destroy()
      this.portalSession = null
    }
    this.portalExplicitTarget = null
    this.portalModal = null
  }

  // —— modal——

  /**
   * modal 化同步：backdrop 显隐 + aria-modal + 滚动锁 + 焦点陷阱。
   * P3 trap-focus：焦点陷阱与遮罩解耦——modal 或 trap-focus 任一开启都挂陷阱
   * （表单浮层 Tab 不逃逸，无需遮罩）；遮罩/aria-modal/滚动锁仍为 modal 专属。
   * 滚动锁带幂等守卫（open 期间多次 update 不重复加锁，关闭/断开恰好解一次）；
   * 陷阱仅最上层接管（openLayers 栈序，嵌套时内层优先）。
   */
  private syncModal(show: boolean): void {
    const isModal = this.hasAttr('modal') && show
    const trap = show && (isModal || this.hasAttr('trap-focus'))
    this.panel?.classList.toggle('oas-modal', isModal)
    if (isModal) this.panel?.setAttribute('aria-modal', 'true')
    else this.panel?.removeAttribute('aria-modal')
    this.backdrop?.classList.toggle('oas-show', isModal)
    // 断连态只释放不挂载（复活窗口同 bindOutside）：document keydown 陷阱与滚动锁是全局
    // 副作用，断连期间重挂会锁整页滚动、吞滚动方向键；重连由 connectedCallback → update
    // 幂等补挂
    const mountable = this.isConnected
    if (trap && mountable && !this.trapBound) {
      this.trapBound = true
      document.addEventListener('keydown', this.onTrapKey)
    } else if ((!trap || !mountable) && this.trapBound) {
      this.trapBound = false
      document.removeEventListener('keydown', this.onTrapKey)
    }
    if (isModal && mountable && !this.modalLocked) {
      this.modalLocked = true
      lockModalScroll()
    } else if ((!isModal || !mountable) && this.modalLocked) {
      this.modalLocked = false
      unlockModalScroll()
    }
  }

  /** 当前是否为最上层需要接管焦点陷阱的层（modal 或 trap-focus；嵌套时仅最内层接管） */
  private isTopModal(): boolean {
    const trappable = openLayers.filter(
      (l) => l.hasAttribute('open') && (l.hasAttribute('modal') || l.hasAttribute('trap-focus')),
    )
    return trappable[trappable.length - 1] === this
  }

  /** 面板可聚焦区域：shadow 内可聚焦元素 + slot 内容（host light DOM）中可聚焦元素 */
  private getFocusables(): HTMLElement[] {
    const sel = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    const out: HTMLElement[] = []
    if (this.panel) {
      for (const el of this.panel.querySelectorAll<HTMLElement>(sel)) {
        if (!el.hidden) out.push(el)
      }
    }
    // portal 期间命名 slot 节点桥接在 portal 宿主 light DOM（已不在 this 下），两处合并查
    const slotScopes: ParentNode[] = this.portalSession ? [this, this.portalSession.host] : [this]
    for (const scope of slotScopes) {
      for (const n of scope.querySelectorAll<HTMLElement>(SLOT_SELECTOR)) {
        // slot 内容自身即可聚焦元素（如 <button slot="content">）也要计入
        if (!n.hidden && n.matches(sel)) out.push(n)
        for (const el of n.querySelectorAll<HTMLElement>(sel)) {
          if (!el.hidden) out.push(el)
        }
      }
    }
    return out
  }

  /** 焦点是否落在面板可聚焦区域内（穿透 slot 内容与嵌套 shadow） */
  private isWithinPanel(node: Node | null): boolean {
    while (node) {
      if (node === this.panel) return true
      if (node instanceof ShadowRoot) node = node.host
      else if (
        node instanceof HTMLElement &&
        (SLOT_NAMES as readonly string[]).includes(node.getAttribute('slot') ?? '')
      )
        return true
      else node = node.parentNode
    }
    return false
  }

  /** 沿 shadowRoot.activeElement 下钻取深活动元素（原位与 portal 宿主跨 shadow 焦点均适用） */
  private resolveActive(): HTMLElement | null {
    let ae: Element | null = document.activeElement
    while (ae?.shadowRoot?.activeElement) ae = ae.shadowRoot.activeElement
    return ae as HTMLElement | null
  }

  /** 焦点陷阱：Tab/Shift+Tab 在面板内循环，焦点逃逸则拉回；多实例仅最上层 modal 接管 */
  private onTrapKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Tab') return
    if (!this.isTopModal()) return
    const focusables = this.getFocusables()
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = this.resolveActive()
    if (active == null || !this.isWithinPanel(active)) {
      e.preventDefault()
      first.focus()
      return
    }
    if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
      return
    }
    if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  // —— 内容（fresh）/ 其余属性同步 ——

  /**
   * fresh 语义：默认（无 fresh）关闭状态下不重写 content/title（冻结，打开时写入最新值）；
   * fresh 开启时关闭状态也持续更新。首次写入始终放行（覆盖 SSR 初始内容）。
   * title 吸收：title 渲染进可见标题区后即从宿主移除（card 同款状态机）——吸收块位于
   * 冻结 gate 之后，fresh 冻结期间缓存与 DOM 一并冻结（冻结对缓存生效，语义不变）；
   * 打开/首次写入时吸收并缓存驱动渲染，宿主无残留原生悬浮提示。
   */
  private syncText(): void {
    if (!this.panel) return
    // P22 destroy-on-hide：销毁后关闭态不重写（打开瞬间 update 开头恢复挂载并复位标志）
    if (this.destroyed && !this.hasAttr('open')) return
    const open = this.hasAttr('open')
    if (!open && !this.hasAttr('fresh') && this.contentWritten) return
    this.contentWritten = true
    // 状态机：属性在场（含空串）= 宿主意图（写入新值/空串清空）→ 更新缓存并移除；
    // 属性缺席 = 内部吸收后的常态（或宿主 removeAttribute，此时保持已渲染标题，
    // 清空请用 title=""）。缓存驱动渲染，吸收触发的二次 update 幂等。
    if (this.hasAttribute('title')) {
      const raw = this.getAttr('title', '')
      this.titleCache = raw === '' ? null : raw
      this.removeAttribute('title')
    }
    // 从 this.panel 查（而非 this.shadow）：portal（append-to）期间面板在 portal host 的
    // shadow 内，原 shadow 查询会落空
    // title 双通道：属性文本写入兜底 span；slot="title" 有真实内容时以插槽为准（兜底隐藏）。
    // P11 header 接管：slot="header" 有内容时整个标题区让位（兜底一并隐藏）
    const titleEl = this.panel.querySelector<HTMLElement>('[part="title"]')
    const titleSlot = this.panel.querySelector<HTMLSlotElement>('slot[name="title"]')
    const titleFallback = this.panel.querySelector<HTMLElement>('.title-text')
    const headerSlot = this.panel.querySelector<HTMLSlotElement>('slot[name="header"]')
    const hasHeader = headerSlot ? this.slotHasContent(headerSlot) : false
    const title = this.titleCache ?? ''
    let hasSlotTitle = false
    if (titleEl && titleSlot && titleFallback) {
      hasSlotTitle = this.hasTitleSlotContent(titleSlot)
      titleFallback.textContent = title
      titleFallback.hidden = hasSlotTitle || hasHeader
    } else if (titleEl) {
      // 降级：无 slot 结构（旧版 SSR 快照）直接写标题区文本
      titleEl.textContent = title
    }
    this.panel.querySelector<HTMLElement>('[part="content"]')!.textContent = this.getAttr('content', '')
  }

  /** 头部显隐：无标题且非 closable 时整行折叠（关闭按钮仍保留在 DOM）；
   *  closable 时面板挂 oas-closable 类——close-btn 默认 display:none，
   *  可见性由 `.panel.oas-closable .close-btn` 规则驱动（hidden 只管冗余语义）。
   *  标题判空走双通道：titleCache（属性通道）或 title 插槽有真实内容都算有标题；
   *  P11 header 插槽有内容时接管头部（标题区让位、head 不折叠、aria-labelledby 指向 head 容器）；
   *  syncText 先于本方法执行（吸收已更新缓存；冻结期间缓存与 DOM 同步冻结，
   *  判空与所见一致） */
  private syncHead(): void {
    const head = this.panel?.querySelector<HTMLElement>('.head')
    if (!head) return
    const titleSlot = this.panel?.querySelector<HTMLSlotElement>('slot[name="title"]')
    const headerSlot = this.panel?.querySelector<HTMLSlotElement>('slot[name="header"]')
    const hasSlotTitle = titleSlot ? this.hasTitleSlotContent(titleSlot) : false
    const hasHeader = headerSlot ? this.slotHasContent(headerSlot) : false
    const hasTitle = (this.titleCache ?? '') !== '' || hasSlotTitle
    const titleEl = this.panel?.querySelector<HTMLElement>('[part="title"]')
    if (titleEl) titleEl.hidden = hasHeader && !hasSlotTitle ? true : false
    head.classList.toggle('oas-empty', !hasTitle && !hasHeader && !this.hasAttr('closable'))
    // aria-labelledby：header 接管时指向 head 容器（header 内容构成可访问名），否则指向标题区
    if (hasHeader) this.panel?.setAttribute('aria-labelledby', 'pop-head')
    else if (hasTitle) this.panel?.setAttribute('aria-labelledby', 'pop-title')
    else this.panel?.removeAttribute('aria-labelledby')
    this.panel?.classList.toggle('oas-closable', this.hasAttr('closable'))
    this.closeBtn?.toggleAttribute('hidden', !this.hasAttr('closable'))
    this.closeBtn?.setAttribute('aria-label', this.t('popover.close'))
  }

  /** P11 footer：底部操作区显隐（slot="footer" 有真实内容才显示） */
  private syncFoot(): void {
    const foot = this.panel?.querySelector<HTMLElement>('[part="foot"]')
    if (!foot) return
    const slot = foot.querySelector<HTMLSlotElement>('slot[name="footer"]')
    const has = slot ? this.slotHasContent(slot) : false
    foot.classList.toggle('oas-empty', !has)
  }

  /** P7 description：补充说明区显隐 + 面板 aria-describedby 关联（有内容才关联） */
  private syncDescription(): void {
    const box = this.panel?.querySelector<HTMLElement>('[part="description"]')
    if (!box || !this.panel) return
    const slot = box.querySelector<HTMLSlotElement>('slot[name="description"]')
    const has = slot ? this.slotHasContent(slot) : false
    box.classList.toggle('oas-empty', !has)
    if (has) this.panel.setAttribute('aria-describedby', box.id)
    else this.panel.removeAttribute('aria-describedby')
  }

  /** P6 size 尺寸档（small/medium/large）：面板写 data-size（CSS 档位变量覆写）；非法值回落 medium。
   *  P23 断点简写（"small md:large"）按当前视口宽度取生效值 */
  private syncSize(): void {
    const raw = this.resolveResponsive(this.getAttr('size', 'medium')).trim()
    const s = normalizeSize(raw, THREE_SIZES, 'medium')
    this.panel?.setAttribute('data-size', s)
  }

  /** P10 scrollable：面板内滚动开关（data-scrollable → CSS flex 列布局 + body 区 overflow） */
  private syncScrollable(): void {
    this.panel?.toggleAttribute('data-scrollable', this.hasAttr('scrollable'))
  }

  /** 颜色变体：合法语义色写 data-color（CSS 走 token 派生变量），未知值保持中性 */
  private syncColor(): void {
    const c = this.getAttr('color', '').trim()
    const valid = c === 'primary' || c === 'success' || c === 'warning' || c === 'danger'
    if (valid) this.panel?.setAttribute('data-color', c)
    else this.panel?.removeAttribute('data-color')
  }

  /** arrow-merge：面板写 data-arrow-merge，CSS 仅在 *-start/*-end 位置应用直角三角贴角共边与圆角归零 */
  private syncArrowMerge(): void {
    this.panel?.toggleAttribute('data-arrow-merge', this.hasAttr('arrow-merge'))
  }

  /** auto-close：打开后计时自动关闭（open 期间重设；关闭/重开时清理）；P5 可被 before-close 拦截 */
  private syncAutoClose(open: boolean): void {
    if (this.autoCloseTimer) {
      clearTimeout(this.autoCloseTimer)
      this.autoCloseTimer = null
    }
    // 断连态不重挂计时器（复活窗口同 bindOutside：断连实例不得被计时关闭）；重连由 update 补挂
    if (!open || !this.isConnected) return
    const ms = Number.parseInt(this.getAttr('auto-close', ''), 10)
    if (Number.isFinite(ms) && ms > 0) {
      this.autoCloseTimer = setTimeout(() => this.closeWith('auto'), ms)
    }
  }

  /** 断点简写是否被使用（placement/size 含 `断点:值` 分段）——core-only 告警判定之一 */
  private usesBreakpointShorthand(v: string): boolean {
    return /(^|\s)[A-Za-z]+:/.test(v)
  }

  /** contextmenu 能力未注入但检测到右键族配置时 dev 告警（同值去重，提示纯核消费者显式 import 能力包或换回主路径）。
   *  placement/size 判空走原生 getAttribute（不落 getAttr 默认值——API 扫描器按 getAttr
   *  推断文档默认，空串回退会覆盖 position/syncSize 的 'top'/'medium' 语义默认）。 */
  private warnContextmenuCapability(): void {
    if (this.ctxCap) return
    const trigger = this.getAttr('trigger', 'click').split(/\s+/).filter(Boolean)
    const usesRightClickFamily =
      trigger.includes('contextmenu') ||
      this.hasAttribute('long-press-delay') ||
      this.usesBreakpointShorthand(this.getAttribute('placement') ?? '') ||
      this.usesBreakpointShorthand(this.getAttribute('size') ?? '')
    if (usesRightClickFamily) warnContextmenuNotImported()
  }

  // —— 滚动/尺寸变化重定位 ——

  /**
   * 滚动/窗口尺寸变化时重定位：打开期间监听 scroll（capture 捕获嵌套容器滚动）与 resize，
   * rAF 节流。虚拟坐标点（视口坐标不随滚动变化）不跟随；真实锚点 / virtual-anchor 元素跟随。
   * P14 close-on-scroll：滚动即关闭（可取消）优先于重定位（仅用户滚动触发，resize 不触发）。
   * P18 sticky=off：不跟随重定位；与 close-on-scroll 正交——同设 close-on-scroll 时仍挂监听，
   * 用户真实滚动即关闭，resize 只刷新快照不重定位；两者皆无才不挂监听。
   */
  private syncScrollFollow(open: boolean): void {
    if (typeof window === 'undefined') return
    // 断连态不挂滚动跟随（幽灵全局监听族：断连期间滚动驱动断连面板、close-on-scroll 关闭
    // 断连实例）；未连接按不跟随配平（释放既有监听），重连由 connectedCallback → update 补挂
    const closeOnScroll = this.hasAttr('close-on-scroll')
    const track =
      open &&
      this.isConnected &&
      !this.hasVirtualPoint() &&
      (closeOnScroll || this.getAttr('sticky', 'partial') !== 'off')
    if (track && !this.scrollFollow) {
      this.scrollFollow = true
      window.addEventListener('scroll', this.onScroll, {
        capture: true,
        passive: true,
      })
      // resize 与 scroll 分通道：尺寸变化只重定位，绝不触发 close-on-scroll
      window.addEventListener('resize', this.onResize)
      // visualViewport 双事件：软键盘弹出/捏合缩放把可视带在布局视口内推移时（offsetTop/height 变），
      // 窗口 scroll/resize 常常不触发（iOS offset 型键盘），面板必须据此重定位贴合可视带
      window.visualViewport?.addEventListener('resize', this.onResize)
      window.visualViewport?.addEventListener('scroll', this.onScroll)
      // 跟随启动瞬间记录快照（覆盖打开、hide-empty 恢复显示、重连重挂等全部进入跟随的路径）
      this.snapshotScrollState()
    } else if (!track && this.scrollFollow) {
      this.scrollFollow = false
      window.removeEventListener('scroll', this.onScroll, { capture: true })
      window.removeEventListener('resize', this.onResize)
      window.visualViewport?.removeEventListener('resize', this.onResize)
      window.visualViewport?.removeEventListener('scroll', this.onScroll)
      this.resetScrollState()
    } else if (!track) {
      // 不监听（sticky=off 且无 close-on-scroll / virtual 点 / 关闭）同样清快照：下次监听重新取样，不沿用陈值
      this.resetScrollState()
    }
  }

  private hasVirtualPoint(): boolean {
    const x = parseFloat(this.getAttr('virtual-x'))
    const y = parseFloat(this.getAttr('virtual-y'))
    return Number.isFinite(x) && Number.isFinite(y)
  }

  /** 读取当前可视视口几何快照（无 visualViewport 或字段非数值时为 NaN，比较用 Object.is 视为不变） */
  private readVvSnapshot(): { top: number; left: number; width: number; height: number } {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    const num = (v: number | undefined): number => (typeof v === 'number' ? v : Number.NaN)
    return {
      top: num(vv?.offsetTop),
      left: num(vv?.offsetLeft),
      width: num(vv?.width),
      height: num(vv?.height),
    }
  }

  /** 记录当前滚动 / 可视视口快照（打开与跟随启动瞬间调用） */
  private snapshotScrollState(): void {
    if (typeof window === 'undefined') return
    this.lastScrollY = window.scrollY
    const vv = this.readVvSnapshot()
    this.lastVvTop = vv.top
    this.lastVvLeft = vv.left
    this.lastVvWidth = vv.width
    this.lastVvHeight = vv.height
  }

  /** 复位滚动 / 可视视口快照并取消待执行帧（关闭 / 断连 / 停止跟随，避免滞留回调驱动已拆面板） */
  private resetScrollState(): void {
    if (this.scrollRaf !== 0) {
      cancelAnimationFrame(this.scrollRaf)
      this.scrollRaf = 0
    }
    this.lastScrollY = Number.NaN
    this.lastVvTop = Number.NaN
    this.lastVvLeft = Number.NaN
    this.lastVvWidth = Number.NaN
    this.lastVvHeight = Number.NaN
    this.resizePending = false
  }

  /**
   * 重定位统一调度（rAF 合并）：resize 与 scroll 同帧竞争时 resize 优先——窗口拉高会把
   * 滚动范围压小、浏览器被动回夹 scrollY 并派发 scroll 事件，此时不得误判为用户滚动关闭面板。
   */
  private scheduleScrollWork(): void {
    if (this.scrollRaf !== 0) cancelAnimationFrame(this.scrollRaf)
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0
      // 断连后不再驱动面板定位/关闭（防对已拆面板调 position()）
      if (!this.isConnected) return
      const resized = this.resizePending
      this.resizePending = false
      if (this.isPanelClosed()) return
      if (resized) {
        // resize 通道：只刷新滚动/可视带快照，按 sticky 决定是否重定位，绝不走 closeWith('scroll')
        this.snapshotScrollState()
        if (this.getAttr('sticky', 'partial') !== 'off') this.position()
        return
      }
      // 滞留 scroll 事件防御：滚动发生在打开之前（scroll 事件 task 异步派发、晚于打开执行，
      // 如 scrollIntoViewIfNeeded 后立即触发打开），scrollY 与上次快照差 ≤1px 且可视带未变化 →
      // 无有效变化，不重定位（会把右键光标/长按触点的指针定位覆盖回锚点）也不触发 close-on-scroll。
      // 分流口径：
      // - scrollY 实际变化超过 1px 且同帧 vv offsetTop/offsetLeft 未变 = 用户滚动 →
      //   close-on-scroll 时关闭，否则跟随重定位；
      // - scrollY 未变/≤1px 但 vv 几何（offsetTop/offsetLeft/width/height 任一）变化 = 可视带
      //   被软键盘/缩放推移（含 iOS 仅高度收缩、offsetTop 恒 0 的输入框在上半屏场景）→ 只重定位，
      //   不触发 close-on-scroll；
      // - 两者皆无 = 滞留事件/噪声，直接忽略。
      const vv = this.readVvSnapshot()
      const scrollY = window.scrollY
      const delta = Number.isFinite(this.lastScrollY) ? Math.abs(scrollY - this.lastScrollY) : 0
      const vvOffsetChanged = !Object.is(vv.top, this.lastVvTop) || !Object.is(vv.left, this.lastVvLeft)
      const vvGeometryChanged =
        vvOffsetChanged || !Object.is(vv.width, this.lastVvWidth) || !Object.is(vv.height, this.lastVvHeight)
      const userScroll = delta > 1 && !vvOffsetChanged
      if (!userScroll && !vvGeometryChanged) return
      // 记录本次观察值作为下次比较基线（vv 推移后不锁存：后续真实滚动仍判定为用户滚动）
      this.lastScrollY = scrollY
      this.lastVvTop = vv.top
      this.lastVvLeft = vv.left
      this.lastVvWidth = vv.width
      this.lastVvHeight = vv.height
      // P14 close-on-scroll：用户滚动即关闭（可取消），优先于跟随重定位
      if (userScroll && this.hasAttr('close-on-scroll')) {
        this.closeWith('scroll')
        return
      }
      // P18 sticky=off：不跟随重定位（仅因 close-on-scroll 挂监听时走到这里）
      if (this.getAttr('sticky', 'partial') !== 'off') this.position()
    })
  }

  private onResize = (): void => {
    this.resizePending = true
    this.scheduleScrollWork()
  }

  private onScroll = (): void => {
    this.scheduleScrollWork()
  }

  /** 父层关闭时级联关闭嵌套子浮层（popover / tooltip / hover-card / citation / dropdown / popconfirm）。
   *  语义口径：父层移除子层 open 属性等同「宿主写属性」，子层静默吸收、不回派 oas-open-change
   *  （与全库受控口径一致；宿主需感知级联结果时观察子层 open 属性或用 MutationObserver）。
   *  不做 hover-card 组内那种内部写：父层无法安全调用异类组件的私有写入口。 */
  private closeNested(): void {
    const sel = 'oas-popover, oas-tooltip, oas-hover-card, oas-citation, oas-dropdown, oas-popconfirm'
    const scopes: ParentNode[] = this.portalSession ? [this, this.portalSession.host] : [this]
    for (const scope of scopes) {
      scope.querySelectorAll<HTMLElement>(sel).forEach((el) => el.removeAttribute('open'))
    }
  }

  /** 退场动画：aria-hidden 立即落地（语义状态不滞后于动画，Esc 栈/测试契约同步可见），
      挂 oas-closing 类让面板保持显示播完反向 fade/scale，动画时长后清类。 */
  private playClose(): void {
    const panel = this.panel
    if (!panel) return
    panel.setAttribute('aria-hidden', 'true')
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) return
    panel.classList.add('oas-closing')
    if (this.closeAnimTimer) clearTimeout(this.closeAnimTimer)
    this.closeAnimTimer = setTimeout(() => {
      this.closeAnimTimer = null
      // 退场期间被重开：open 分支已移除 oas-closing，这里只兜底
      if (this.hasAttr('open')) return
      panel.classList.remove('oas-closing')
    }, ANIM_MS)
  }

  protected override update(): void {
    if (!this.panel) return
    // contextmenu 能力未注入但检测到右键族配置（trigger=contextmenu / long-press-delay /
    // placement·size 断点简写）→ dev 告警（同值去重；能力注入后此处短路）
    this.warnContextmenuCapability()
    const open = this.hasAttr('open')
    // P22 destroy-on-hide：打开瞬间恢复内容挂载（unstash 后 syncText 按首次写入路径重写）
    if (open && this.destroyed) {
      this.destroyed = false
      this.unstashSlots()
      this.contentWritten = false
    }
    // P15 hide-empty：无内容面板不显示（触发路径 requestOpen 已拦；受控 setAttribute 在此视觉 gate）
    const showPanel = open && !(this.hasAttr('hide-empty') && this.isEmptyPopup())
    // 整体禁用：aria-disabled 同步（仅 disabled 时设置，避免 SSR 快照宿主带 aria-disabled="false"；
    // 视觉降饱和走 CSS :host([disabled])）
    if (this.hasAttr('disabled')) this.setAttribute('aria-disabled', 'true')
    else this.removeAttribute('aria-disabled')
    // 内容与头部（fresh 冻结语义见 syncText）
    this.syncText()
    this.syncHead()
    this.syncFoot()
    this.syncDescription()
    this.syncSize()
    this.syncScrollable()
    this.syncColor()
    this.syncArrowMerge()
    // P1 触发元素 ARIA 关联（expanded 随面板实际可见态）
    this.syncAnchorAria(showPanel)
    // 箭头显隐：arrow 布尔属性默认 true（显示），arrow="false" 隐藏；元素与 ::part(arrow) 保留
    const arrowEl = this.panel.querySelector<HTMLElement>('[data-popper-arrow]')
    if (arrowEl) arrowEl.hidden = !this.showArrow()
    // open 状态迁移 → oas-open-change（内部触发派发；宿主直接写属性静默吸收，同 tooltip）。
    // 迁移序号在捕获点递增：期间任何嵌套 update 处理过迁移都会推进序号，收尾比对即知
    // 本轮迁移是否已被嵌套吸收/派发（复核 I-3）
    const transition = this.prevOpen !== null && this.prevOpen !== open
    const seqAtTransition = transition ? ++this.openTransitionSeq : this.openTransitionSeq
    const openChanged = transition && !this.openFromHost
    this.openFromHost = false
    this.prevOpen = open
    if (open) {
      if (!this.wasOpen) {
        // 先压共享层再登记模块栈：层栈监听先于模块兜底监听绑定（注册顺序即触发顺序）
        this.armEscapeLayer()
        registerLayer(this)
        // 打开瞬间记录滚动 / 可视视口快照（滞留 scroll 事件防御与用户滚动/可视带分流，见 onScroll）
        this.snapshotScrollState()
      }
      // virtual 模式下生命周期由宿主控制，不注册外部点击关闭
      if (!this.hasAttr('virtual')) this.bindOutside()
      else this.unbindOutside()
      this.panel.classList.remove('oas-closing')
      this.panel.setAttribute('aria-hidden', String(!showPanel))
      this.syncWidth()
      this.syncPortal(showPanel)
      // 重入关闭防御（复核 I-2）：syncPortal 挂载期间的嵌套 update 可能已把 open 关掉
      // （宿主重入 removeAttribute('open')）——此刻若仍按捕获时 open=true 继续跑开分支
      // 副作用，applyInitialFocus 会把焦点偷进已关闭面板。重读 open，失配即跳过剩余
      // 副作用，直接落到末尾终态校准（按最终 open 配平层栈/外点/模态/滚动跟随）。
      if (this.hasAttr('open') === open) {
        this.syncModal(showPanel)
        // 打开瞬间的焦点策略（modal 必聚焦 > initial-focus > focus-on-open）——在面板
        // aria-hidden=false（display 解除）之后执行：真实浏览器对 display:none 元素的
        // focus() 静默失败（面板 fallback 聚焦路径曾收不进焦点，e2e 实测）
        if (!this.wasOpen) {
          this.applyInitialFocus()
        }
        // 指针坐标锚点（右键光标 / 触屏长按触点，由 contextmenu 能力经 openAtPoint 写入）：
        // 打开期间一律按该矩形定位（cursorRect 生命周期 = 写入 → 打开期间持续生效 → 关闭清除。
        // 不能只看「打开瞬间」：title 吸收的 removeAttribute 会触发嵌套 update（完整跑完并置
        // wasOpen=true），外层余下分支会以锚点定位覆盖指针点）；滚动/尺寸重定位走 onScroll
        // 的锚点路径（指针点无滚动语义）
        if (this.cursorRect) {
          this.position(this.cursorRect)
        } else {
          this.position()
        }
        this.syncScrollFollow(showPanel)
        this.syncAutoClose(showPanel)
      }
    } else {
      this.clearOpenTimer()
      this.clearCloseTimer()
      this.syncAutoClose(false)
      // 指针坐标锚点随关闭清除（下次右键/长按由能力重新写入）
      this.cursorRect = null
      if (this.wasOpen) {
        this.playClose()
        // P22 destroy-on-hide：关闭即销毁内容呈现（DOM 卸载，重开恢复挂载）
        if (this.hasAttr('destroy-on-hide')) this.destroyContent()
      } else {
        this.panel.setAttribute('aria-hidden', 'true')
      }
      if (this.wasOpen) this.closeNested()
      this.disarmEscapeLayer()
      unregisterLayer(this)
      this.unbindOutside()
      this.syncPortal(false)
      this.syncModal(false)
      this.syncScrollFollow(false)
    }
    // 重入校准：syncPortal 挂载/拆除进行中同步改 open/append-to 时，嵌套 update 已按最终
    // 属性态跑完对应分支（open-change 亦由嵌套派发或按宿主写属性口径吸收），外层收尾不得
    // 用过期的 open 捕获覆盖 wasOpen——曾滞留失配（属性已关 wasOpen=true → 重开跳过压层
    // Esc 永久失效；属性已开 wasOpen=false + 层栈已拆 → 视觉展开 Esc 失效）。层栈/外点
    // 监听/模态态按最终 open 属性配平（arm/disarm/register/unregister/bindOutside 均幂等）。
    const finalOpen = this.hasAttr('open')
    if (finalOpen !== open) {
      this.wasOpen = finalOpen
      if (finalOpen) {
        this.armEscapeLayer()
        registerLayer(this)
        if (!this.hasAttr('virtual')) this.bindOutside()
        this.syncModal(true)
        this.syncScrollFollow(true)
        this.syncAutoClose(true)
        this.position()
      } else {
        this.panel.setAttribute('aria-hidden', 'true')
        this.disarmEscapeLayer()
        unregisterLayer(this)
        this.unbindOutside()
        this.syncModal(false)
        this.syncScrollFollow(false)
        this.syncAutoClose(false)
      }
    } else {
      this.wasOpen = open
      // 全部 DOM 状态提交后再派发：监听器内同步反向写 open 会触发嵌套 update，
      // 外层不得在事件后继续用旧 open 覆盖，避免受控回写时序失配。
      // 序号未变（期间无嵌套 update 处理过 open 迁移）才补发——重入往返回到外层
      // open 值时嵌套已各自派发，外层尾包不重复（复核 I-3）
      if (openChanged && this.openTransitionSeq === seqAtTransition) this.emit('open-change', { open })
    }
  }
}
