import { isSsrRuntime } from './ssr-runtime.js'
import { getRegisteredOverlayMaxZ } from './overlay-z.js'
import { resolveDefaultPortalTarget } from './overlay-fullscreen.js'
import {
  getPortalOriginalEvent,
  registerBridgedRoot,
  registerHostPair,
  trackClone,
  unregisterBridgedRoot,
  unregisterHostPair,
} from './portal-event-origin.js'
import {
  clearConfigContextAnchor,
  closestLogicalOverlay,
  isWithinLogicalSubtree,
  setConfigContextAnchor,
} from '@oas-ui/core/config-context'
import { adoptSharedStyle } from '@oas-ui/core/oas-element'

/**
 * 浮层 portal 共享设施。
 *
 * 解决的问题：shadow 内原位 `position: fixed` 的浮层，在含 transform / filter /
 * backdrop-filter / will-change / contain(paint|layout|strict|content) 祖先处，
 * fixed 包含块被改写为该祖先（CSS 规范行为）——面板锚定错位、全屏遮罩退化成祖先盒。
 * 本库 modal / drawer / bottom-sheet 等组件自带 backdrop-filter（玻璃质感），组件互相
 * 嵌套（modal 内放 select）即可触发，非「敌意宿主」才有的边角场景。
 *
 * 方案（浮层库通行的 portal-by-default 策略）：打开时把面板移入 body 级
 * portal 宿主（`position: fixed; inset: 0; pointer-events: none` + 独立 open shadow
 * 注入同一份 STYLE），fixed 坐标系不变、定位坐标照用、样式作用域保真；关闭时面板移回
 * 组件 shadow（引用与监听随节点保留）。
 *
 * 配套消解（portal 的已知副作用）：
 * - **CSS 变量 / 主题继承断裂**（面板脱离宿主 DOM 链后，宿主级 `--oas-*` 与 `.dark`
 *   主题上下文丢失）：`forwardVars` 把组件 STYLE 引用到的全部自定义属性，按所属组件
 *   元素的 computed 解析值复制到宿主 inline style——主题解析值随值带走。STYLE 外引用
 *   的变量经 `extraVars` 补充。
 * - **主题动态切换**（面板打开期间切 `.dark` / `data-theme`，宿主 inline 转发值会停留
 *   旧主题）：共享主题监听（documentElement/body 的 class/data-theme/data-mode/style
 *   属性观察 + prefers-color-scheme media 兜底）在主题变化时对全部活跃会话重跑
 *   `forwardVars`；首个会话挂载启动、最后一个 destroy 断开，无会话时零常驻开销。
 * - **Fullscreen 适配**（shared/overlay-fullscreen）：body 级宿主在全屏期间被渲染屏蔽——
 *   缺省挂载目标按全屏状态解析（owner 在全屏元素逻辑子树内挂入全屏元素，否则 body，
 *   显式 target 不劫持），并挂共享 fullscreenchange 监听（同主题监听的成对启停模式）对
 *   自动目标会话无损迁移挂载点（session.retarget 移动宿主，不销毁会话、不丢焦点）。
 * - **宿主脚手架守卫**：消费方传入的全量 STYLE 常含裸 `:host`（或镜像属性命中的 `:host([...])`）
 *   几何/画色/溢出/过渡规则——它们会命中承载 shadow 的宿主脚手架本身（inline 未设 width/height/
 *   background/box-shadow/border-radius/overflow/transform/transition/min-width 等项）。注入样式在
 *   组件 STYLE 之后、`@media print` 之前统一追加 `:host` 守卫，只复位宿主自身脚手架属性，不动自定义
 *   属性与继承排版属性，也不影响 `:host(...) 后代` 规则；与消费方自带守卫幂等共存。
 * - **打印媒体隐藏**：宿主 shadow 注入样式尾部统一追加 `@media print` 的 `:host{display:none}`，
 *   打印输出不含浮层（不删 DOM、不派发关闭，切回屏幕自动恢复开态）。
 * - **`::part` 定位迁移**：面板 part 在 portal 宿主 shadow 内，组件级
 *   `oas-x::part(y)` 因面板脱离组件 shadow 而不再解析；宿主是 light DOM 元素并带稳定
 *   类名 `oas-portal-<component>`，文档作用域 `.oas-portal-<component>::part(y)` 原生
 *   可达（::part 直接命中宿主 shadow 内的 part，无需也不存在 exportparts 转发；
 *   `forwardVars` 的变量通道仍是首选样式路径）。
 * - **slot 桥接**：`slotSelector` 命中的宿主 light 节点移入 portal 宿主 light DOM，
 *   经面板 shadow 的同名 slot 继续渲染；关闭时移回。
 *
 * 事件注意：面板移入 portal 宿主 shadow 后，事件 retarget 到宿主元素——消费方的
 * 「外点/焦点判定」需按 composedPath / 宿主元素感知（popover / select 接入处有同款处理）。
 *
 * SSR 安全：模块顶层不触碰 window/document；`mountOverlayPortal` 在无 document 环境
 * 或 SSR 渲染段（shim 提供 window/document 但标记 `__OAS_SSR__`）返回 null——宿主以
 * open 直出时 update 会走到挂载入口，不设守卫会把面板搬出元素 shadow、DSD 快照缺面板。
 *
 * top-layer 后端（opt-in）：`backend: 'top-layer'` 且环境支持 `HTMLDialogElement.showModal`
 * 时，宿主改用原生 `<dialog data-oas-top-layer-host>` 并 `showModal()` 进入浏览器顶层——
 * 从标准层面免疫祖先 `transform` / `z-index` 包含块捕获与原生模态背景屏蔽。UA 默认盒
 * 由 inline 重置为与 portal 宿主一致的 fixed 全屏几何，`::backdrop` 透明（视觉遮罩仍由
 * 组件内部 `.mask` 承载）。不支持 / showModal 抛错时自动回退普通 div portal。`cancel`
 * 事件（Esc 触发）始终 `preventDefault()` 阻止浏览器直接关闭，交给消费方的既有 Esc 层栈
 * 逐层退出（保留关闭动画与事件链）。
 *
 * 非模态顶层（`modalTopLayer: false`，供 `no-mask` 浮层使用）：`showModal()` 会把背景原生
 * inert 并移入焦点，与非模态契约冲突——改用 `popover="manual"` + `showPopover()` 进入同一
 * 顶层（同样免疫祖先包含块与页面 z-index），但不屏蔽背景、不抢焦、不锁定页面交互；宿主
 * 采用 `<div popover="manual">`（原生支持 attachShadow，且 `:popover-open` 即打开态真源，
 * 嵌套浮层归属解析无需依赖 dialog.open）。不支持 `showPopover` 或调用抛错时同样回退 div portal。
 */

/** portal 宿主标记属性前缀：`data-oas-<component>-portal` */
const HOST_ATTR_PREFIX = 'data-oas-'
/** portal 宿主类名前缀：`oas-portal-<component>`（宿主级 ::part 定位钩子） */
const HOST_CLASS_PREFIX = 'oas-portal-'
/** top-layer 宿主标记属性（嵌套浮层归属解析标记） */
const TOP_LAYER_HOST_ATTR = 'data-oas-top-layer-host'
/** top-layer 宿主 `::backdrop` 透明：视觉遮罩统一由内部 `.mask` 承载，避免双重变暗 */
const TOP_LAYER_BACKDROP_CSS = ':host::backdrop { background: transparent; }\n::backdrop { background: transparent; }'
/** 普通 portal 宿主盒模型防御声明 */
const PORTAL_HOST_CSS =
  'position: fixed; inset: 0; display: block; margin: 0; padding: 0; border: 0; box-sizing: border-box; pointer-events: none;'
/** top-layer `<dialog>` 宿主：重置 UA 盒（fixed 全屏、透明、无边框/内边距） */
const TOP_LAYER_HOST_CSS =
  'position: fixed; inset: 0; display: block; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; box-sizing: border-box; background: transparent; color: inherit; overflow: visible; pointer-events: none;'
/** 活跃 portal 宿主集合（层级协调用；destroy 时移除） */
const activeHosts = new Set<HTMLElement>()
/** 活跃 portal 会话集合（主题变化时逐会话重跑 forwardVars；destroy 时移除） */
const themeSessions = new Set<OverlayPortalSession>()
/**
 * 参与全屏迁移的活跃会话账本：仅「创建时未显式传 target」的会话入账——显式 target 是
 * append-to / 自定义容器语义，尊重调用方不迁移。destroy 时移除。
 */
const autoTargetSessions = new Set<OverlayPortalSession>()

/**
 * 非 portal 浮层纳入层级账本的显隐选择器：modal / drawer 的遮罩与面板是 fixed 层，
 * 原位栖身于组件 shadow（drawer 显隐属性是 visible 非 open）。不纳入则「modal 内嵌下拉」
 * （responsive 指南承诺的首要场景）的下拉宿主被 modal 遮罩整个压住。新浮层组件接入
 * portal 时把其显隐选择器加进本清单。
 */
const OVERLAY_VISIBLE_SELECTORS = ['oas-modal[visible]', 'oas-drawer[visible]']
/**
 * modal/drawer 层级元素契约：公开 part 选择器（内部同仓组件，模板均已标注
 * part="mask"/"dialog"/"panel"——公开 part 比私有 class 名稳定，模板重构不破坏账本）。
 */
const OVERLAY_LAYER_SELECTOR = '[part="mask"], [part="dialog"], [part="panel"]'

/**
 * 主题载体属性清单：documentElement / body 上这些属性变化即视为主题变化——
 * class（`.dark` 切换）、data-theme / data-mode（声明式主题开关）、style（根级
 * 内联 `--oas-*` token 覆写）。不开 subtree：转发只写 portal 宿主（body 子级）
 * 的 inline style，宿主不在观察目标内，天然无「转发 → 回调 → 再转发」回环。
 */
const THEME_ATTRS = ['class', 'data-theme', 'data-mode', 'style']

/**
 * 打印媒体隐藏：portal 宿主（连同面板与桥接 slot 内容）在打印输出中整体不可见——浮层是
 * 屏幕交互态，打印文档里保留会盖住正文且与打印布局错位。宿主级 `:host` 规则不删 DOM、
 * 不派发关闭事件，切回屏幕媒体自动恢复原开态（PRD 浮层宿主表面适配④）。
 */
const PRINT_HIDE_CSS = '@media print{:host{display:none!important}}'

/**
 * portal 宿主脚手架守卫（拼在消费方 STYLE 之后、PRINT_HIDE_CSS 之前）：
 * 宿主是 position:fixed; inset:0 的透明穿透脚手架，视觉遮罩与面板样式由宿主 shadow 内层节点承载。
 * 组件 `:host` 盒模型/画色规则一旦命中宿主（含 mirrorHostAttrs 镜像激活的 `:host([...])`），会压窄
 * 宿主宽度、画底色/阴影/圆角、加 overflow 裁剪或 transform 包含块；守卫统一以 `!important` 复位——
 * 当前全库组件 `:host` 盒/画色规则均无 `!important`（此时守卫 !important 必胜）；少数 !important 的
 * `:host([hidden]) display:none` 所在组件未镜像 hidden（不命中），组件自带 @media print 隐藏与屏幕守卫
 * 在打印下由后位 PRINT_HIDE_CSS 收口（display:none!important 后位胜）。
 * 级联边界：无参数 `:host` 特异度为 (0,1,0)，若未来出现带 `!important` 的 `:host([attr])`（0,2,0）或新增
 * mirrorHostAttrs 激活此类规则，守卫不敌特异度更高的 important——届时须同步扩展守卫覆盖对应选择器。
 * min-width:0 防 select reserve-width 的 :host min-width: var(--oas-select-reserve) 顶宽宿主。
 */
const PORTAL_HOST_GUARD_CSS =
  ':host{display:block!important;width:auto!important;height:auto!important;min-width:0!important;background:none!important;box-shadow:none!important;border:none!important;border-radius:0!important;margin:0!important;padding:0!important;overflow:visible!important;transform:none!important;transition:none!important}'

/**
 * 全屏共享监听事件清单：标准 + Safari 旧版前缀（同一回调双挂，引擎触发其一即迁移）。
 */
const FULLSCREEN_EVENTS = ['fullscreenchange', 'webkitfullscreenchange'] as const

/**
 * 原生冒泡事件清单：桥接子树内可能产生的标准 UI / 表单 / 剪贴板 / 拖拽 / 组合 / 展开 / 动画
 * 冒泡事件。DOM 无通配事件监听，转发通道按显式清单登记；不冒泡的事件（focus / blur /
 * mouseenter / mouseleave / pointerenter / pointerleave / scroll / load / error 等）不在此列
 * ——非冒泡事件本就不会到达宿主监听，转发过滤同样按 e.bubbles 兜底排除。
 *
 * 有意不登记 `pointerrawupdate`（更新粒度过细，无委托价值）。`pointermove` / `mousemove` /
 * `drag` 等移动类**保留**：与 `touchmove` / `dragover` 口径一致——插槽内签名 / 取色 / 拖拽
 * 过程中，宿主与框架根容器的 move 委托必须可达；克隆为轻量重派发，实测无逐帧性能问题。
 */
const PORTAL_NATIVE_FORWARD_EVENTS = [
  // 指针 / 鼠标（enter/leave 类不冒泡，不列）
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'pointerdown',
  'pointercancel',
  'pointermove',
  'pointerup',
  'pointerover',
  'pointerout',
  'gotpointercapture',
  'lostpointercapture',
  'mousedown',
  'mouseup',
  'mousemove',
  'mouseover',
  'mouseout',
  'wheel',
  // 触控
  'touchstart',
  'touchend',
  'touchmove',
  'touchcancel',
  // 键盘
  'keydown',
  'keyup',
  'keypress',
  // 表单 / 输入 / 组合
  'input',
  'beforeinput',
  'change',
  'submit',
  'reset',
  'invalid',
  'select',
  'selectstart',
  'formdata',
  'search',
  'compositionstart',
  'compositionupdate',
  'compositionend',
  // 焦点（冒泡变体）
  'focusin',
  'focusout',
  // 拖拽（enter/leave 与 over/end 冒泡保留，drag 过程事件一并转发保障拖拽委托）
  'dragstart',
  'dragenter',
  'drag',
  'dragleave',
  'dragover',
  'drop',
  'dragend',
  // 剪贴板
  'copy',
  'cut',
  'paste',
  // 展开 / 收起（details / popover / slot）
  'toggle',
  'beforetoggle',
  'slotchange',
  // 动画 / 过渡（桥接子树内动画完成通知宿主场景）
  'animationstart',
  'animationend',
  'animationcancel',
  'animationiteration',
  'transitionstart',
  'transitionend',
  'transitionrun',
  'transitioncancel',
  // 滚动 / 内容可见性 / 安全策略 / 全屏（Fullscreen API 标准均冒泡）
  'scrollend',
  'contentvisibilityautostatechange',
  'securitypolicyviolation',
  'fullscreenchange',
  'fullscreenerror',
] as const

/**
 * 本库 oas-* 冒泡事件名（去 `oas-` 前缀存储，挂接时统一拼前缀——转发事件恒带前缀，清单
 * 体积按裸名收敛）。组件事件经 OASElement.emit 统一 bubbles: true + composed: true 派发，
 * 事件名从源码静态核对登记（emit 字面量 / 三元字面量 / new CustomEvent + bubbles / 动态
 * 参数人工核对形态扫描）。由 overlay-portal-events.test.ts 的静态扫描守卫对账——未来新增
 * 冒泡事件漏登记即红灯，不依赖人工记忆维护。
 */
const PORTAL_LIB_FORWARD_EVENT_NAMES =
  `action action-click activate active active-change add after-close after-open after-show back batch before-add before-change before-close before-collapse blur calendar-change cancel cell-click cell-context cell-render change chart-tooltip check check-all clear click close closed collapse collapse-change collapse-click collapse-item-click column-order column-reorder column-resize complete confirm copied copy copy-error count create crop day-click delete dependencies-change destroy detail-change diff-change dismiss done download drag drag-end drag-start duplicate edit edit-cancel edit-invalid editing end-reached enter error event-click event-conflict events-change exceed exceed-limit expand expand-change expanded-change export filter-change finish focus goto highlight-end highlight-start history-change hover hunk-toggle input input-value-change invalid item item-click item-render level like limit-blocked load load-error load-more map-render maximize menu-toggle mode-change move navigate node-dragend node-dragleave node-dragover node-dragstart node-drop node-rename node-render offline ok online open open-change opened option-render overflow overload page-change panel-change parse-error paste preview preview-change preview-nav progress progress-change range-change range-copy range-paste range-request range-write reach-bottom reaction region-click refresh reject remind remove rename reorder reparent require-more reschedule reset resize resolve resource-conflict retry row-click row-dblclick row-render row-reorder row-reset rows-error rows-request scale-change scan score score-change scroll scroll-state search search-change seek select select-change select-invalid selection-change send skip sort-change start step step-validate stop submit success suggestion-select tab-change tab-contextmenu tag-render task-add task-change task-click task-dblclick task-render tasks-change title-change title-select toggle toolbar-render trigger upload validate validate-fail values-change view-change visibility-change visible-change whole-remove window-action window-error window-request`.split(
    ' ',
  )

/**
 * portal 桥接事件转发清单（原生清单 + 本库 oas-* 带前缀全集）：宿主按清单逐个挂冒泡监听。
 * 导出供静态守卫测试对账（源码冒泡事件全集 ⊆ 本清单）。
 */
export const PORTAL_FORWARDED_EVENTS: readonly string[] = [
  ...PORTAL_NATIVE_FORWARD_EVENTS,
  ...PORTAL_LIB_FORWARD_EVENT_NAMES.map((name) => `oas-${name}`),
]

/**
 * 事件溯源与桥接归属判定收敛于零依赖叶子模块 `shared/portal-event-origin.ts`：桥接根账本、
 * 宿主 → 承载元素映射、克隆 → 根原事件压平溯源与宿主双绑定守卫的顺序无关判定都在该模块，
 * `outside-dismiss` 等非 portal 链只 import 叶子模块（不拖入整个浮层模块）。
 */

/** 全屏共享监听在跑标记：首个会话挂载启动、末会话 destroy 断开（零常驻监听） */
let fullscreenListening = false

/**
 * 最近一次落在自动目标 portal 宿主子树内的深活动元素（focusin 捕获通道维护）。
 *
 * 存在原因：全屏引擎的 focusing steps 在派发 fullscreenchange **之前**执行——portal 面板
 * 物理链在全屏子树外时，引擎把焦点移交全屏元素（migration 快照取不到原控件）。此通道
 * 只记录 portal 宿主内焦点、忽略引擎/外部焦点移交（不在宿主内不覆盖），迁移时兜底恢复。
 * 焦点此后被用户移到宿主外（如点了别的控件）不清除——恢复前按「迁移后焦点确已不在宿主
 * 子树内」复核，误恢复面收窄到「最后宿主内焦点 + 全屏迁移 + 焦点已被引擎接管」的组合，
 * 语义为「迁移保焦点」的兜底。
 */
let lastPortalFocus: HTMLElement | null = null

/** 沿 shadowRoot.activeElement 下钻取深活动元素（桥接 light 节点天然直达） */
function deepActiveElement(): HTMLElement | null {
  let deep = document.activeElement as HTMLElement | null
  while (deep && deep.shadowRoot && deep.shadowRoot.activeElement) {
    deep = deep.shadowRoot.activeElement as HTMLElement
  }
  return deep
}

/**
 * 影子感知包含判定：node 是否落在 root 的宿主子树内（沿 parentNode + ShadowRoot.host 上溯）。
 * `Node.contains` 不跨 shadow 边界——面板搬进宿主 shadow 后，宿主 shadow 内节点对宿主
 * contains 恒 false，焦点快照/兜底恢复/迁移后复核必须用本判定。
 */
function containsDeep(root: HTMLElement, node: Node): boolean {
  let n: Node | null = node
  while (n) {
    if (n === root) return true
    if (n instanceof ShadowRoot) {
      n = n.host
      continue
    }
    n = n.parentNode
  }
  return false
}

/** focusin 捕获：焦点落进任一自动目标宿主子树时记录（引擎移交到宿主外不覆盖） */
function trackPortalFocus(): void {
  if (autoTargetSessions.size === 0) return
  const deep = deepActiveElement()
  if (!deep) return
  for (const s of autoTargetSessions) {
    // 宿主元素自身（无 shadow 内深焦点）不是有效控件记录——引擎/top-layer 聚焦 dialog 宿主
    // 时不得覆盖此前记录的宿主内控件（全屏退出兜底恢复依赖该记录）
    if (deep !== s.host && containsDeep(s.host, deep)) {
      lastPortalFocus = deep
      return
    }
  }
}

/**
 * fullscreenchange：按当前全屏状态对全部自动目标会话无损迁移挂载点（retarget 移动宿主，
 * 不销毁会话——面板引用 / 桥接账本 / 锚点 / 焦点全部保持）。逐会话按其 owner 重算目标：
 * owner 在全屏逻辑子树内迁入 fs、否则回落 body；已在目标父级的会话跳过。迁移后焦点确已
 * 不在宿主子树内时，按 lastPortalFocus 兜底恢复原控件（见上）。
 */
function migrateAllToFullscreenTarget(): void {
  for (const s of autoTargetSessions) {
    const owner = (s.host as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
    if (!owner || !owner.isConnected) continue
    const next = resolveDefaultPortalTarget(owner)
    if (next === s.host.parentNode) continue
    const fallback =
      lastPortalFocus &&
      lastPortalFocus.isConnected &&
      (s.host === lastPortalFocus || containsDeep(s.host, lastPortalFocus))
        ? lastPortalFocus
        : null
    s.retarget(next)
    if (fallback) {
      // 兜底恢复仅限「引擎重置/移交」情形：迁移后深焦点为空 / body / documentElement /
      // 全屏元素（引擎 focusing steps 在事件派发前把焦点移出物理链在子树外的 portal 面板）。
      // 若用户在下拉打开期间主动聚焦了页面/全屏容器内的其他控件（deep 为真实可聚焦元素），
      // 不得抢回面板——迁移保焦点的语义是「保住被引擎打断的焦点」，不是「把焦点拽回浮层」。
      const deep = deepActiveElement()
      const fsRaw =
        document.fullscreenElement ??
        (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement
      // 引擎把焦点移到宿主元素自身（top-layer dialog 的引擎焦点落点）同样视为引擎接管：
      // 它不是有效控件，按最近 portal 内焦点兜底恢复
      const engineReset =
        deep == null ||
        deep === document.body ||
        deep === document.documentElement ||
        (fsRaw != null && deep === fsRaw) ||
        deep === s.host
      if (engineReset) {
        const stillIn = deep != null && deep !== s.host && containsDeep(s.host, deep)
        if (!stillIn) fallback.focus({ preventScroll: true })
      }
    }
  }
}

/** 启动全屏共享监听（幂等）；SSR 渲染段不启动 */
function startFullscreenWatcher(): void {
  if (fullscreenListening || typeof document === 'undefined') return
  if (isSsrRuntime()) return
  for (const type of FULLSCREEN_EVENTS) document.addEventListener(type, migrateAllToFullscreenTarget)
  document.addEventListener('focusin', trackPortalFocus, true)
  fullscreenListening = true
}

/** 断开全屏共享监听（末个自动目标会话 destroy 时调用；幂等） */
function stopFullscreenWatcher(): void {
  if (!fullscreenListening) return
  for (const type of FULLSCREEN_EVENTS) document.removeEventListener(type, migrateAllToFullscreenTarget)
  document.removeEventListener('focusin', trackPortalFocus, true)
  fullscreenListening = false
  lastPortalFocus = null
}

/** 主题共享监听状态：首个会话挂载启动、最后一个 destroy 断开（零常驻开销） */
let themeObserver: MutationObserver | null = null
let themeMedia: MediaQueryList | null = null
let themeMediaHandler: (() => void) | null = null
/** 防重入护栏：刷新期间再入直接跳过（observer 目标不含宿主，正常路径不会触发，纯防御） */
let refreshingVars = false

/**
 * color-scheme 合法值校验：`normal` 或 `[light|dark]+`（可带一个 `only`），其余跳过。
 * computed 解析在部分环境可能产出非标准串，写入宿主会形成无效声明（继承断裂），非法即跳过。
 */
function isValidColorScheme(raw: string): boolean {
  const tokens = raw.trim().toLowerCase().split(/\s+/)
  if (tokens.length === 0) return false
  if (tokens.includes('normal')) return tokens.length === 1
  if (tokens.length > 3) return false
  const schemeCount = tokens.filter((t) => t === 'light' || t === 'dark').length
  const onlyCount = tokens.filter((t) => t === 'only').length
  return schemeCount >= 1 && onlyCount <= 1 && schemeCount + onlyCount === tokens.length
}

/** 主题变化：对全部活跃会话重跑变量转发（宿主 inline 转发值跟随新主题） */
function refreshAllThemeVars(): void {
  if (refreshingVars) return
  refreshingVars = true
  try {
    for (const s of themeSessions) s.forwardVars()
  } finally {
    refreshingVars = false
  }
}

/** 启动主题共享监听（幂等）；无 observer/matchMedia 能力的环境各自静默降级 */
function startThemeWatcher(): void {
  if (themeObserver || themeMedia) return
  // SSR 渲染段不启动任何异步观察器（挂载入口已拦，此处双保险）
  if (isSsrRuntime()) return
  if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    themeObserver = new MutationObserver(refreshAllThemeVars)
    const docEl = document.documentElement
    if (docEl) themeObserver.observe(docEl, { attributes: true, attributeFilter: THEME_ATTRS })
    if (document.body) themeObserver.observe(document.body, { attributes: true, attributeFilter: THEME_ATTRS })
  }
  // 系统级主题切换（prefers-color-scheme 变化不改任何 DOM 属性）走 media 兜底
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      const mql = window.matchMedia('(prefers-color-scheme: dark)')
      if (mql && typeof mql.addEventListener === 'function') {
        const handler = () => refreshAllThemeVars()
        mql.addEventListener('change', handler)
        themeMedia = mql
        themeMediaHandler = handler
      }
    } catch {
      // 无 matchMedia 实现的环境静默降级（仅损失系统主题兜底，属性监听不受影响）
    }
  }
}

/** 断开主题共享监听（最后一个会话 destroy 时调用；幂等） */
function stopThemeWatcher(): void {
  themeObserver?.disconnect()
  themeObserver = null
  if (themeMedia && themeMediaHandler) {
    try {
      themeMedia.removeEventListener('change', themeMediaHandler)
    } catch {
      // 同 startThemeWatcher：环境不支持时静默
    }
  }
  themeMedia = null
  themeMediaHandler = null
}

/** 从 STYLE 文本抽取引用到的自定义属性名（`var(--x` 形态，去重保序） */
function collectStyleVars(style: string): string[] {
  const names: string[] = []
  const seen = new Set<string>()
  for (const m of style.matchAll(/var\(\s*(--[\w-]+)/g)) {
    const name = m[1]!
    if (!seen.has(name)) {
      seen.add(name)
      names.push(name)
    }
  }
  return names
}

/**
 * 特性检测：当前环境是否支持 top-layer 后端。
 * `modal = true`（缺省）检测原生 `<dialog>.showModal()`；`modal = false` 检测非模态
 * `showPopover()`（popover="manual" 进顶层但不屏蔽背景）。SSR 渲染段与无 document 环境返回 false。
 */
export function isTopLayerDialogSupported(modal = true): boolean {
  if (typeof document === 'undefined' || isSsrRuntime()) return false
  if (modal) {
    const dialog = document.createElement('dialog') as HTMLDialogElement | null
    return typeof dialog?.showModal === 'function'
  }
  // 非模态宿主为 <div popover="manual">，直接检测 div 上的 showPopover 能力
  const el = document.createElement('div') as (HTMLElement & { showPopover?: unknown }) | null
  return typeof el?.showPopover === 'function'
}

/** portal 会话：消费方持有（挂载期间），destroy 完整回收 */
export interface OverlayPortalSession {
  /** body 级（或自定义目标内）的 portal 宿主元素 */
  readonly host: HTMLElement
  /**
   * 实际生效后端：请求 top-layer 但环境不支持/失败时回退为 'portal'。
   * 可选仅为兼容既有外部会话桩（真实 mountOverlayPortal 返回的会话始终带此字段）。
   */
  readonly backend?: 'portal' | 'top-layer'
  /**
   * top-layer 会话的模态形态：模态为 true（showModal），非模态 popover 为 false；
   * 非 top-layer 会话为 undefined。供消费方在开态切换 no-mask 时判定是否需重建会话。
   */
  readonly modalTopLayer?: boolean
  /**
   * top-layer 的 showModal() 调用前的活跃元素（焦点归还原点）：浏览器 showModal 会把焦点
   * 移给 dialog，组件在打开边沿记录上一焦点时必须取该值而非已被移走的 document.activeElement。
   * 非 top-layer 会话为 null。
   */
  readonly preOpenFocus?: HTMLElement | null
  /** 变量转发：宿主链 computed 解析值复制到宿主 inline style（挂载时与主题变化时由共享监听自动刷新） */
  forwardVars(): void
  /** slot 桥接：宿主 light 节点中命中 slotSelector 的移入 portal 宿主（幂等） */
  bridgeSlots(): void
  /**
   * 无损迁移挂载目标：宿主整体移入 `nextTarget`（面板/桥接节点/锚点/inline 样式/焦点全部
   * 保持，会话不销毁重建——消费方持有的会话引用继续有效）。Fullscreen 适配的动态迁移底座：
   * fullscreenchange 时共享监听按 owner 位置重算目标后调用。owner 逻辑子树方向（host→owner
   * →owner.parentNode）不是环——fs===owner 形态的 `owner.shadowRoot` / owner 自身是合法目标。
   * 成功（含目标即当前父的 no-op）返回 true；`nextTarget` 为宿主自身或宿主后代（挂入即
   * DOM 环）、宿主已断连（迁移会复活幽灵宿主）时拒绝并返回 false，DOM 不动。
   */
  retarget(nextTarget: HTMLElement | ShadowRoot): boolean
  /** 完整回收：面板移回组件 shadow、slot 节点移回宿主、portal 宿主移除（幂等） */
  destroy(): void
}
export interface OverlayPortalOptions {
  /** 组件标识：宿主标记 `data-oas-<component>-portal` + 类名 `oas-portal-<component>` */
  component: string
  /** 组件 STYLE 全文（注入 portal 宿主 open shadow 保样式作用域；变量抽取同源） */
  style: string
  /** 待搬移的面板/遮罩元素（须为 owner.shadow 内节点） */
  panel: HTMLElement
  /** 所属组件元素：变量转发源 + 面板/slot 节点回收目标 */
  owner: HTMLElement
  /**
   * portal 目标容器：显式传入即尊重调用方（append-to 语义 / 自定义容器），不做全屏劫持；
   * 缺省按全屏状态解析——owner 在全屏元素逻辑子树内挂入全屏元素，否则 document.body
   * （resolveDefaultPortalTarget）。创建时未显式传 target 的会话参与 fullscreenchange 动态迁移。
   */
  target?: HTMLElement
  /** 宿主 z-index（CSS 值；面板自身 CSS 的 z-index 语义不变） */
  zIndex?: string
  /** 需桥接进宿主 light DOM 的 slot 节点选择器（如 popover 的命名 slot 集合）；不传不桥接 */
  slotSelector?: string
  /** STYLE 外需额外转发的自定义属性名 */
  extraVars?: string[]
  /** 变量转发开关（缺省开；迁移期需要与旧版逐字节对齐的消费方可关） */
  forwardVars?: boolean
  /**
   * portal 宿主 light DOM 变化转发：消费方的子元素通道观察器只看自身 light DOM——桥接后
   * slot 节点搬到宿主内，其后续增删（如用户动态移除 template[slot]）发生在宿主侧，观察器
   * 收不到。设此回调后，宿主 childList/attributes/characterData 变化会触发它（消费方据此
   * 重跑自身同步，如 update()），避免「桥接后动态变化失聪」。
   */
  onHostMutation?: () => void
  /**
   * 宿主状态属性镜像：列表中的宿主属性（如 `data-size` / `data-variant`）会同步到 portal
   * 宿主元素上——组件 STYLE 里的 `:host([data-size='small']) .panel` 规则在 portal shadow
   * 内以宿主 div 为 :host，无镜像则这些规则全部失明（size 字号失效的根因）。挂载与
   * forwardVars 刷新时同步；宿主侧移除则镜像移除。
   */
  mirrorHostAttrs?: string[]
  /**
   * 继承排版上下文转发：direction / font-family / font-size / font-weight / font-style /
   * line-height / letter-spacing / text-align / color / writing-mode / color-scheme 这类
   * **继承型**属性不走 var 通道，portal 后面板会退回浏览器默认（RTL 反转、字号/字重/
   * 对齐/文字色断裂）。开启后 forwardVars 按宿主 computed 解析值一并转发到宿主 inline
   * style；color-scheme 仅在 computed 值合法（normal / [light|dark]+ 可带 only）时写入。
   */
  inheritContext?: boolean
  /**
   * 宿主 light DOM 属性通知白名单（onHostMutation 的 attributes 过滤）：消费方桥接载体只
   * 关心少量数据属性时传入——载体高频 style 写入等无关属性不再触发消费方重解析（全量
   * 重建）。未传保持全量属性通知（既有消费方行为不变）。
   */
  hostAttributeFilter?: string[]
  /**
   * 宿主后端：`'portal'`（缺省，body 级 div 宿主）或 `'top-layer'`（opt-in，原生
   * `<dialog>.showModal()` 顶层宿主）。top-layer 仅在支持 `showModal` 的环境生效，否则
   * 自动回退 portal 后端。
   */
  backend?: 'portal' | 'top-layer'
  /**
   * top-layer 模态形态（缺省 `true`）：`true` 用 `<dialog>.showModal()`（原生模态背景屏蔽）；
   * `false` 用 `popover="manual"` + `showPopover()` 进顶层（非模态：不 inert 背景、不抢焦，
   * 供 `no-mask` 浮层使用）。仅 `backend: 'top-layer'` 时生效；不支持时回退 `'portal'`。
   */
  modalTopLayer?: boolean
  /**
   * 顶层宿主 `cancel` 事件回调（Esc 触发的浏览器关闭请求）：设施已 `preventDefault()`
   * 阻止浏览器直接关闭，调用方在此把 Esc 交给既有 Esc 层栈 / 关闭链（需自行去重）。
   */
  onCancel?: () => void
}

/**
 * 挂载 portal：面板移入宿主 shadow、变量转发、slot 桥接。宿主级 `::part` 定位无需额外
 * 处理——宿主本身是 light DOM 元素，面板 part 在其 shadow 内，文档作用域
 * `.oas-portal-<component>::part(y)` 原生可达。无 document（SSR）返回 null；
 * owner 未连接返回 null（断开瞬间的打开请求不落孤儿）。
 */
export function mountOverlayPortal(options: OverlayPortalOptions): OverlayPortalSession | null {
  if (typeof document === 'undefined') return null
  // SSR 渲染段不挂载：渲染 shim 同样提供 window/document（仅标记 __OAS_SSR__），
  // 宿主以 open 直出时 update 会走到这里——挂载会把面板搬出元素 shadow，DSD 快照缺面板结构
  if (isSsrRuntime()) return null
  const {
    component,
    style,
    panel,
    owner,
    target,
    zIndex,
    slotSelector,
    extraVars,
    forwardVars = true,
    onHostMutation,
    mirrorHostAttrs,
    inheritContext,
    hostAttributeFilter,
    backend,
    modalTopLayer = true,
    onCancel,
  } = options
  if (!panel || !owner) return null
  if (!owner.isConnected) return null

  /** 当前生效后端：请求 top-layer 且环境支持对应模态形态时启用，打开失败时回落 portal */
  let activeBackend: 'portal' | 'top-layer' =
    backend === 'top-layer' && isTopLayerDialogSupported(modalTopLayer) ? 'top-layer' : 'portal'
  /** 非模态 popover 当前是否已由本会话打开（destroy 幂等与选择器降级兜底） */
  let popoverShown = false
  /**
   * 构建宿主（div / dialog / popover div）：标记/类名/锚点/反向引用/盒模型重置/注入样式。
   * 模态顶层用 `<dialog>`，非模态顶层用 `<div popover="manual">`（两者进入同一 top layer，
   * 后者不触发原生模态 inert 与抢焦，且原生支持 attachShadow）。
   * `<dialog>` 在部分环境（含真实浏览器）不支持 attachShadow：此时在 dialog 内建一层
   * surface 元素承载 shadow（样式/面板/桥接），并把 dialog.shadowRoot 映射到该 shadow，
   * 既有按宿主 shadow 查询的消费方与层级/焦点判定保持兼容。返回实际承载 shadow 的宿主
   * `shadowHost`（`:host` 规则与 slot 分配的目标）。
   */
  const buildHost = (
    kind: 'portal' | 'top-layer',
  ): { host: HTMLElement; root: ShadowRoot; shadowHost: HTMLElement } => {
    const el = kind === 'top-layer' && modalTopLayer ? document.createElement('dialog') : document.createElement('div')
    if (kind === 'top-layer') {
      el.setAttribute(TOP_LAYER_HOST_ATTR, '')
      if (!modalTopLayer) el.setAttribute('popover', 'manual')
    }
    el.setAttribute(`${HOST_ATTR_PREFIX}${component}-portal`, '')
    el.className = `${HOST_CLASS_PREFIX}${component}`
    // 跨 portal 上下文锚点：宿主 → 所属组件元素。桥接内容（面板/slot 节点）搬进宿主后物理
    // DOM 链与原祖先断开——config-provider 注入（disabled/locale/size/config）沿物理链查找
    // 全部失联，桥接后动态挂载的组件更是连 provider 订阅都挂不上。登记锚点后 core 的
    // findConfigProvider 在宿主处跳回 owner 原祖先链，注入查找与变更通知（provider 属性变化
    // → notifyConfigProviders → 已订阅组件 update()）照常触达桥接内容。先于一切节点搬移登记
    //（桥接搬移会触发子组件 disconnect/connected 重连，重连时锚点必须已就位）。
    setConfigContextAnchor(el, owner)
    // owner 反向引用：多实例同开时，消费方/测试按 owner 匹配自己的 portal 宿主（类名会撞）
    ;(el as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner = owner
    // 防御性盒模型：宿主可能被挂进非 body 目标树（fs === owner 时落 owner.shadowRoot，
    // 或宿主自定义全屏容器），目标树的裸 div / `*` 规则（padding / border / box-sizing）
    // 会污染宿主盒并连带改面板包含块——inline 归零保证宿主几何只由本设施决定。
    // top-layer 另需重置 `<dialog>` UA 默认盒（margin auto / width fit-content / border /
    // background / overflow）为与 portal 宿主一致的 fixed 全屏几何。
    el.style.cssText =
      (kind === 'top-layer' ? TOP_LAYER_HOST_CSS : PORTAL_HOST_CSS) + (zIndex ? ` z-index: ${zIndex};` : '')
    let shadowHost: HTMLElement = el
    let shadow: ShadowRoot
    if (kind === 'top-layer') {
      try {
        shadow = el.attachShadow({ mode: 'open' })
      } catch {
        // 真实浏览器不允许 `<dialog>` attachShadow：内建 surface 承载 shadow，dialog 保持
        // 顶层宿主身份（文档树内可查询、含嵌套浮层归属标记）
        const surface = document.createElement('div')
        surface.setAttribute('data-oas-portal-surface', '')
        surface.style.cssText =
          'position: fixed; inset: 0; display: block; width: 100%; height: 100%; pointer-events: none;'
        el.appendChild(surface)
        shadowHost = surface
        shadow = surface.attachShadow({ mode: 'open' })
        try {
          // 对外兼容：按宿主 shadow 查询的既有消费方/测试继续命中 surface 的 shadow
          Object.defineProperty(el, 'shadowRoot', { configurable: true, get: () => shadow })
        } catch {
          // 极端环境不可覆写时保留原生 null（内部均经 shadowHost/root 引用访问）
        }
        // dialog 位于文档树（非 shadow）：backdrop 规则写入 dialog light DOM 的 style
        const backdropStyle = document.createElement('style')
        backdropStyle.textContent = 'dialog[data-oas-top-layer-host]::backdrop { background: transparent; }'
        el.appendChild(backdropStyle)
      }
    } else {
      shadow = el.attachShadow({ mode: 'open' })
    }
    // 宿主样式走共享 adoptedStyleSheets（同组件多个浮层宿主共享同一 sheet）；不支持环境回退 <style>
    const fullCss = `${style}${kind === 'top-layer' ? TOP_LAYER_BACKDROP_CSS : ''}${PORTAL_HOST_GUARD_CSS}${PRINT_HIDE_CSS}`
    if (!adoptSharedStyle(shadow, fullCss)) {
      shadow.innerHTML = `<style>${fullCss}</style>`
    }
    return { host: el, root: shadow, shadowHost }
  }
  let { host, root, shadowHost } = buildHost(activeBackend)
  /** top-layer showModal 前的活跃元素（焦点归还用） */
  let preOpenFocus: HTMLElement | null = null
  /** top-layer 宿主的 cancel 监听句柄（destroy 摘除） */
  let cancelHandler: ((e: Event) => void) | null = null

  /** 非模态 popover 是否处于 :popover-open（选择器引擎不支持该伪类时回退内部记账） */
  const isPopoverOpen = (el: HTMLElement): boolean => {
    try {
      return el.matches(':popover-open')
    } catch {
      return popoverShown
    }
  }

  /** 打开顶层宿主：模态走 showModal()，非模态走 showPopover()；不支持/抛错返回 false */
  const openTopLayer = (el: HTMLElement): boolean => {
    try {
      if (modalTopLayer) {
        ;(el as HTMLDialogElement).showModal()
      } else {
        const pop = el as HTMLElement & { showPopover?: () => void }
        if (typeof pop.showPopover !== 'function') return false
        pop.showPopover()
        popoverShown = true
      }
      return true
    } catch {
      return false
    }
  }

  /** 关闭顶层宿主：模态 close() 解除原生 inert，非模态 hidePopover() 退出顶层（幂等） */
  const closeTopLayer = (el: HTMLElement): void => {
    if (modalTopLayer) {
      const dialog = el as HTMLDialogElement
      try {
        if (dialog.open) dialog.close()
      } catch {
        // 已断连/环境不支持时 close 可能抛错：忽略，继续既有回收
      }
    } else {
      const pop = el as HTMLElement & { hidePopover?: () => void }
      try {
        if (popoverShown && typeof pop.hidePopover === 'function') pop.hidePopover()
      } catch {
        // 同上：忽略关闭异常，继续回收
      } finally {
        popoverShown = false
      }
    }
  }
  // 原位还原锚点：面板原生父级与位次（面板可能不是 shadow 根的直接子——如 select 的 dropdown
  // 原生在 oas-bottom-sheet light DOM 内；destroy 必须插回原父原位，否则宿主结构被改写）
  const originalParent = panel.parentNode
  const originalNext = panel.nextSibling

  // 宿主 light DOM 变化转发（桥接后 slot 节点的后续增删在宿主侧发生，消费方观察器看不到）
  let hostObserver: MutationObserver | null = null

  /**
   * 桥接账本：每个被搬移节点的原位锚点（原生父 + 搬移前 nextSibling）。
   * destroy 按锚点精确插回原位次——旧实现一律 owner.appendChild 会把节点全堆到末尾、
   * 丢失与未桥接节点的原始相对位次。锚点失效（原位次节点被移除）回落原父末尾。
   */
  const bridged: Array<{ node: Node; parent: Node; next: Node | null }> = []

  /**
   * 桥接子树冒泡事件回传监听（断链修复的转发通道）：
   *
   * bridgeSlots 把 owner 的 light DOM 子节点物理搬进宿主后，桥接子树的冒泡事件物理祖先链
   * 变为 `child → … → shadowHost → 目标容器`，不再经过 owner——owner 上的事件委托与框架
   * 根容器（如应用挂载根）的事件委托同时失联。DOM 无通配事件监听，在宿主（host，顶层形态
   * 为 dialog 时 shadowHost 是其内 surface——挂 host 保证 shadowHost / surface 及宿主自身
   * 既有监听先执行完，转发器最后截断）上按 PORTAL_FORWARDED_EVENTS 逐个挂冒泡监听，命中
   * 过滤的事件**截断原事件后续冒泡**并克隆派发到 owner 上回传——克隆沿 owner 逻辑链冒泡，
   * body / document 等公共祖先恰好收到 1 次（不截断则原事件与克隆各冒一次，公共祖先双收）。
   *
   * 命中过滤（全部满足才转发）：bridged 非空；事件冒泡且非原生 `cancel`（top-layer dialog
   * 的 Esc 事件走专用 onCancel 通道）；非本会话克隆（会话级 WeakSet 防重入，嵌套 portal 逐层
   * 回传不受影响）；target 不在 owner 物理子树内（未命中 slotSelector 留在 owner 的节点原生
   * 冒泡已过 owner，防双发）；来源归属桥接子树（target 本身或 shadowHost 前路径任一节点落在
   * 某桥接子树内，覆盖裸 light 子树 / 桥接自定义元素 shadow 内部原生事件 / 嵌套内层克隆三类；
   * 面板自身不在 bridged，不误转发）。
   *
   * fs===owner 形态（宿主挂 owner.shadowRoot）与普通 body 形态无特判差异：原事件一律在宿主
   * 处截断，克隆从 owner 向上重派发（绝不向下重入自身 shadow）——composed 与非 composed 均
   * 恰回传 1 次。
   *
   * 取消与拦截同步：owner 侧监听对克隆 preventDefault / stopPropagation 时，回传到原事件
   * （dispatchEvent 返回 false / 原事件停止向目标容器继续冒泡）——语义与节点未搬移时一致。
   */
  let bridgeForwardTeardown: (() => void) | null = null
  /** 转发监听在跑标记：懒挂接（首次实际桥接才挂）+ 幂等重入防叠 */
  let bridgeForwardAttached = false
  const ownClones = new WeakSet<Event>()
  const attachBridgeForwarding = (): void => {
    // 懒挂接：无 slotSelector / 已挂接直接跳过。tooltip / select 等大量浮层 slotSelector 常
    // 匹配 0 个节点（bridged 为空），按需挂接消除「纯挂纯删」的整批监听开销
    if (!slotSelector || bridgeForwardAttached) return
    const hostEl = host
    const forwardHandler = (e: Event): void => {
      // 会话级重入守卫：仅拦本会话派发的克隆（随会话回收）。嵌套 portal 的内层克隆属外层
      // 会话未见，由外层逐层继续转发；不用 composedPath().includes(owner) 判重——其语义链
      // 经 ShadowRoot.host 上溯会把外层 owner 也含进来，混合 fs===owner 嵌套下内层事件被
      // 误判「已送达」而丢失
      if (ownClones.has(e)) return
      if (bridged.length === 0 || !e.bubbles || e.type === 'cancel') return
      const path = e.composedPath()
      // host 处的 target 已被引擎跨 shadow 边界重定向（桥接自定义元素 shadow 内部原生事件
      // 的 target 为桥接子组件元素；宿主 light 子树内裸节点为节点自身）
      const t = e.target as Node | null
      if (!t || owner.contains(t)) return
      // 来源段：原事件路径中 shadowHost 之前的完整前缀（事件源 → 宿主间的扁平/逻辑祖先链）
      const cut = path.indexOf(shadowHost)
      const src = cut > 0 ? path.slice(0, cut) : [t]
      // 来源归属：target 本身或前缀上任一节点落在某桥接子树内。覆盖三类：① 裸 light 子树
      // 事件（target 即桥接节点/其内部节点）；② 桥接自定义元素 shadow 内部原生事件（前缀含
      // 桥接元素本体）；③ 嵌套 portal 内层克隆（前缀含内层 owner，内层 owner 属于外层
      // bridged）——面板自身不在 bridged，不误转发
      const inBridge = (n: EventTarget): boolean =>
        n === t
          ? bridged.some((b) => b.node === t || (b.node as Element).contains?.(t))
          : bridged.some((b) => b.node === n || (b.node as Element).contains?.(n as Node))
      if (!src.some(inBridge)) return
      // WebKit 引擎约束：keydown（key === 'Tab'）冒泡监听中同步重派发克隆会**立即提交原生
      // 焦点导航**（focusout 先行触发、焦点落到 body），随后的焦点陷阱（挂 document / 宿主）
      // 看到 activeElement 已被引擎接管而无法 preventDefault 回绕（Chromium / Firefox 无此
      // 行为）。Tab 一律不经克隆重派发、也不截断原事件——原始可信 Tab keydown 沿宿主 →
      // body → document 原生冒泡，库内 modal / drawer / curtain / bottom-sheet 的焦点陷阱
      // 均挂 document 或宿主，原生路径完整可达
      if (e.type === 'keydown' && (e as KeyboardEvent).key === 'Tab') return
      // 截断原事件向目标容器的后续冒泡，改由克隆沿 owner 逻辑链冒泡——公共祖先（body /
      // document 等）只收 1 次（不截断则原事件与克隆各冒一次，双收）。fs===owner 形态（宿主
      // 挂 owner.shadowRoot）与普通 body 形态在此完全统一：原事件在宿主处截断后，克隆从
      // owner **向上**重派发，绝不向下重入自身 shadow，无形态特判。宿主上的组件双绑定监听
      // （历史断链补偿）由 portal-event-origin 的桥接归属判定跳过原事件路径（与监听注册
      // 顺序无关），owner 克隆回传是唯一有效处理路径
      e.stopPropagation()
      // 克隆：同类型同构造器保字段（WebIDL 字典读原型 getter）；CustomEvent 显式兜底 detail
      //（部分环境构造器不拷贝 detail）
      let clone: Event
      if (typeof CustomEvent === 'function' && e instanceof CustomEvent) {
        clone = new CustomEvent(e.type, {
          bubbles: true,
          composed: e.composed,
          cancelable: e.cancelable,
          detail: (e as CustomEvent).detail,
        })
      } else {
        const Ctor = e.constructor as new (type: string, init?: EventInit) => Event
        try {
          clone = new Ctor(e.type, e)
        } catch {
          clone = new Event(e.type, { bubbles: true, composed: e.composed, cancelable: e.cancelable })
        }
      }
      if (e.defaultPrevented && clone.cancelable) clone.preventDefault()
      // 克隆 target 保真为宿主处重定向后的事件源（见上方 t 注释；部分环境原型 getter 只读，
      // 以实例 own property 覆写并兜底——极端环境覆写失败时克隆回落默认 target 语义）
      try {
        Object.defineProperty(clone, 'target', {
          configurable: true,
          get: () => t,
        })
      } catch {
        // ignore：覆写不可用时保留克隆默认 target
      }
      // 影子感知逻辑链：owner 起沿 parentNode 上溯，遇 ShadowRoot 跳 host（owner 嵌套于其他
      // 组件 shadow 内时逻辑链不被截断），止于 document 后补 window
      const chain: EventTarget[] = []
      for (let n: Node | null = owner; n; n = n.parentNode ?? (n instanceof ShadowRoot ? n.host : null)) chain.push(n)
      if (chain[chain.length - 1] === document) chain.push(window)
      // composedPath 双形态（返回副本，防监听方修改共享数组影响后续监听）：
      // - 派发引擎锁定传播前的读取（eventPhase 仍为 NONE）返回逻辑链（owner 居首）——
      //   happy-dom 的传播遍历以 event.composedPath() 为传播真源，若首元素是事件源会把 owner
      //   在 atTarget 与冒泡阶段各触发一次（双收）；owner 居首则冒泡自 owner 的下一跳开始，
      //   owner 恰触发一次。真实浏览器的传播引擎在派发时内部锁定路径，不调用覆写的
      //   composedPath，此形态在真实浏览器不生效（无副作用）。
      // - 其余读取（监听方视角，传播中 eventPhase 非 NONE）返回语义路径：事件源段（shadowHost
      //   前缀，含中间组件世系——宿主监听方与外层容器上的浮层外点判定
      //   path.includes(this) 依赖完整世系，截断会把插槽内浮层误判外部点击而误关）+ owner
      //   影子感知逻辑链。
      // 取舍：事件派发完全结束（eventPhase 复位 NONE）后再读克隆（如异步队列事后复核）拿到
      // 的是逻辑链（owner 居首）——传播中读取（含捕获阶段监听）均为语义路径。
      const semantic: EventTarget[] = cut > 0 ? [...src, ...chain] : [t, ...chain]
      ;(clone as Event & { composedPath: () => EventTarget[] }).composedPath = () =>
        clone.eventPhase === 0 ? [...chain] : [...semantic]
      ownClones.add(clone)
      // 克隆溯源登记（写入时压平到根原事件）：外点捕获等同一同步派发链按根原事件去重
      trackClone(clone, e)
      const notPrevented = owner.dispatchEvent(clone)
      if (!notPrevented && e.cancelable) e.preventDefault()
      if (clone.cancelBubble) e.stopPropagation()
    }
    for (const type of PORTAL_FORWARDED_EVENTS) hostEl.addEventListener(type, forwardHandler)
    bridgeForwardAttached = true
    bridgeForwardTeardown = () => {
      for (const type of PORTAL_FORWARDED_EVENTS) hostEl.removeEventListener(type, forwardHandler)
      bridgeForwardAttached = false
    }
  }

  const session: OverlayPortalSession = {
    // getter：showModal 失败回退时宿主替换（dialog → div），会话引用保持有效
    get host() {
      return host
    },
    get backend() {
      return activeBackend
    },
    get modalTopLayer() {
      return activeBackend === 'top-layer' ? modalTopLayer : undefined
    },
    get preOpenFocus() {
      return preOpenFocus
    },
    forwardVars() {
      if (typeof getComputedStyle !== 'function') return
      // 宿主状态属性镜像：`:host([data-size='small'])` 类规则在 portal shadow 以宿主 div
      // 为 :host——无镜像则整批状态规则失明（size 字号失效根因）。宿主侧移除则镜像同步移除。
      for (const attr of mirrorHostAttrs ?? []) {
        const v = owner.getAttribute(attr)
        if (v !== null) shadowHost.setAttribute(attr, v)
        else shadowHost.removeAttribute(attr)
      }
      // 继承排版上下文：继承型属性不走 var 通道，portal 后面板会退回浏览器默认
      //（RTL 反转、字号/字重/对齐/文字色断裂）——按 computed 转发；color-scheme 非法值跳过
      const inheritNames = inheritContext
        ? [
            'direction',
            'font-family',
            'font-size',
            'font-weight',
            'font-style',
            'line-height',
            'letter-spacing',
            'text-align',
            'color',
            'writing-mode',
            'color-scheme',
          ]
        : []
      if (!forwardVars && !inheritContext && !mirrorHostAttrs?.length) return
      // 变量通道由 forwardVars 开关独占管辖（关闭时 STYLE 引用变量与 extraVars 一律不写，
      // 即便 inheritContext 开启——继承通道只管继承型排版属性清单，两通道互不越权）
      for (const name of [
        ...(forwardVars ? [...collectStyleVars(style), ...(extraVars ?? [])] : []),
        ...inheritNames,
      ]) {
        const value = getComputedStyle(owner).getPropertyValue(name).trim()
        // 空值不写：happy-dom 等环境解析不出自定义属性时保持静默，不污染宿主
        if (!value) continue
        if (name === 'color-scheme' && !isValidColorScheme(value)) continue
        host.style.setProperty(name, value)
      }
    },
    bridgeSlots() {
      if (!slotSelector) return
      // 全量桥接模式（`:scope > *`，backdrop / bottom-sheet / curtain / sidebar 的默认
      // slot 通道）：按文档序搬移 owner 全部子节点——含裸文本节点与节点间空白文本节点
      // （无名 `<slot>` 本就投影裸文本，querySelectorAll 只搬 Element 会丢文本）。其它
      // slotSelector（如命名 slot 的 `:scope > [slot]`）保持只搬命中 Element。
      const nodes: Node[] =
        slotSelector === ':scope > *' ? Array.from(owner.childNodes) : Array.from(owner.querySelectorAll(slotSelector))
      /** 搬移前桥接账本规模：0→正数（首个实际桥接节点入账）即懒挂接转发监听 */
      const bridgedBefore = bridged.length
      for (const n of nodes) {
        // 宿主挂进 owner light DOM 时（fs===owner 无 shadow 形态）`:scope > *` 会命中宿主自身
        // ——搬进自身抛 DOMException 且留半挂载现场，显式跳过
        if (n === host || n === shadowHost) continue
        if (bridged.some((b) => b.node === n)) continue
        if (n.parentNode == null) continue
        bridged.push({ node: n, parent: n.parentNode, next: n.nextSibling })
        // 桥接根入账：宿主双绑定守卫（portal-event-origin）按此判定事件源归属（顺序无关）
        registerBridgedRoot(n)
        // 桥接节点须挂进实际 shadow 宿主（`:host` slot 候选）：dialog 顶层宿主在真实浏览器
        // 以 surface 承载 shadow 时，dialog 的 light 子节点不会被 surface shadow 的 slot 分配
        shadowHost.appendChild(n)
      }
      if (bridgedBefore === 0 && bridged.length > 0) attachBridgeForwarding()
    },
    retarget(nextTarget: HTMLElement | ShadowRoot): boolean {
      // 守卫一：宿主自身后代（含宿主本身）——DOM 不允许挂入自身后代（HierarchyRequestError），
      // 显式拒绝不抛错
      if (nextTarget === host || host.contains(nextTarget)) return false
      // 守卫二（幽灵防御）：宿主被外力拔除后迁移会把它重新挂回文档（页外幽灵宿主），拒绝——
      // 断连会话由消费方 destroy 回收，不在此复活
      if (!host.isConnected) return false
      // 幂等：目标即当前父级，no-op 成功（置于守卫之后——当前父若为非法目标同样拒绝，
      // 行为与注释一致）
      if (nextTarget === host.parentNode) return true
      // 焦点快照（I-1）：同文档搬移 shadow host 会把焦点重置到 body（真实浏览器行为）——
      // 搬移前记录宿主子树内的深活动元素（沿 shadowRoot.activeElement 下钻；影子感知包含
      // 判定覆盖宿主 shadow 内焦点与桥接 light 节点）
      let snapshot: HTMLElement | null = null
      const deep = deepActiveElement()
      // 宿主元素自身（非其 shadow 内控件）不算有效焦点快照——引擎/top-layer 会把焦点落到
      // dialog 宿主（WebKit 点击宿主内控件即如此），重开 focusing steps 的落点应保留而非被
      // 「还原到宿主」覆盖
      if (deep && deep !== host && containsDeep(host, deep)) snapshot = deep
      // top-layer 宿主：跨父级搬移可能被引擎移除出 top-layer 并关闭（dialog 退出 :modal；
      // popover 退出 :popover-open）——记录打开态，迁移后若被关闭则重开恢复顶层（不丢状态）
      const topLayerActive = activeBackend === 'top-layer'
      const wasOpen = topLayerActive && (modalTopLayer ? (host as HTMLDialogElement).open === true : popoverShown)
      // 物理搬移宿主：CSS 变量已 inline 转发在宿主上，移动父节点不丢样式、不触发 slot 还原；
      // activeHosts / 锚点 / 宿主观察器登记的都是宿主引用，移动后无需重登记
      nextTarget.appendChild(host)
      // 迁移后按需补挂桥接事件转发监听（懒挂接的迁移补偿）：迁移不重建宿主、监听随节点
      // 保留，此处只为「挂载时 0 命中、迁移前才桥接」的会话补挂。幂等：已挂接直接跳过
      if (bridged.length > 0) attachBridgeForwarding()
      if (topLayerActive && wasOpen) {
        if (modalTopLayer) {
          const dialog = host as HTMLDialogElement
          let stillModal = dialog.open
          try {
            stillModal = dialog.matches(':modal')
          } catch {
            // 选择器能力缺失环境退回 open 判定
          }
          if (!stillModal) {
            // 真实浏览器跨父级搬移 open 的模态 dialog 会退出 top layer（open 属性仍 true）；
            // 需先 close() 再 showModal() 重新入顶层（直接 showModal 会抛已打开）
            closeTopLayer(dialog)
            if (!openTopLayer(dialog)) {
              try {
                if (!dialog.open) dialog.showModal()
              } catch {
                // 重开失败不抛错打断迁移流程
              }
            }
          }
        } else if (!isPopoverOpen(host)) {
          // 跨父级搬移使 popover 退出 :popover-open：重新 showPopover() 回到顶层
          openTopLayer(host)
        }
      }
      // 焦点恢复：搬移后焦点可能被引擎重置到 body/documentElement/null，也可能被 top-layer
      // 重开（showModal 的 focusing steps）移入宿主（dialog 自身或首个可聚焦控件）——两种情形
      // 都按快照还原迁移前控件；焦点仍在快照上或已被用户/引擎保留在宿主外其他控件则不抢焦
      const deepNow = deepActiveElement()
      const focusLost = deepNow == null || deepNow === document.body || deepNow === document.documentElement
      const focusTakenIntoHost = deepNow != null && (deepNow === host || containsDeep(host, deepNow))
      if (snapshot && snapshot.isConnected && deepNow !== snapshot && (focusLost || focusTakenIntoHost)) {
        snapshot.focus({ preventScroll: true })
      }
      return true
    },
    destroy() {
      // top-layer 宿主先离开顶层（close 解除原生模态 inert），再执行既有还原/移除
      if (cancelHandler) {
        host.removeEventListener('cancel', cancelHandler)
        cancelHandler = null
      }
      // 桥接事件转发监听随会话回收（重开走新会话新挂接，不叠监听）
      if (bridgeForwardTeardown) {
        bridgeForwardTeardown()
        bridgeForwardTeardown = null
      }
      if (activeBackend === 'top-layer') {
        closeTopLayer(host)
      }
      // 观察器随会话回收（先断，避免回收过程自身触发回调）
      hostObserver?.disconnect()
      hostObserver = null
      // 还原 pointer-events inline（挂载时为穿过宿主 none 写入的 auto）
      panel.style.removeProperty('pointer-events')
      // 原位还原：插回原父原位次。原位锚点可能因面板挂载期间的宿主侧 DOM 变化而失效
      //（originalNext 被移除时 insertBefore 抛 NotFoundError）——校验锚点有效性 + try/finally
      // 保证任何异常下面板都还原、宿主都不残留。
      const ownerRoot = owner.shadowRoot ?? (owner as HTMLElement & { shadow?: ShadowRoot }).shadow
      // 原父有效性：连接中，或仍是 owner 子树的一员（open 态 owner.remove() 后 destroy 时
      // originalParent 已断连但仍属 owner 子树——按子树归属还原原位次，重连后结构不变；
      // 旧判定要求 isConnected 会把 select 的 .dropdown（原生父是嵌套的 oas-bottom-sheet
      // light 节点）错塞到 ownerRoot 末尾，重连后移动形态找不到 dropdown）
      const parentInOwnerSubtree =
        originalParent != null &&
        (originalParent === ownerRoot || (ownerRoot != null && ownerRoot.contains(originalParent)))
      try {
        if (root.contains(panel)) {
          if (originalParent && (originalParent.isConnected || parentInOwnerSubtree)) {
            if (originalNext && originalNext.parentNode === originalParent) {
              originalParent.insertBefore(panel, originalNext)
            } else {
              originalParent.appendChild(panel)
            }
          } else if (ownerRoot) {
            ownerRoot.appendChild(panel)
          }
        }
        // slot 节点按原位锚点**正文档序**插回：正序下每个节点的 next 锚点若仍在原父下则
        // insertBefore 精确复原位次；锚点是尚未还原的桥接兄弟节点时，向后扫描账本找「还原序
        // 上紧跟其后、当前已在原父下」的最近下游锚点——后续桥接兄弟尚未还原（在宿主内）时沿
        // 其原位锚点链展开到首个在位节点（未桥接节点或先还原的兄弟），整段后续均无在位锚点
        // （尾部无未桥接节点 / 锚点全失效）才顺延原父末尾。单步 appendChild 会把节点插到未
        // 桥接的尾部节点之后（连续命名 slot + 尾部未桥接节点场景乱序：[header, footer, hidden]
        // 还原成 [hidden, footer, header]）。旧逆序实现在打开期间宿主侧动态增删（末尾追加节点 /
        // 锚点前插入 / 锚点移除）时会打乱桥接节点与未桥接节点的相对位次（两节点 [A,B] 后追加
        // C 还原成 [A,C,B]）。锚点失效（原位次节点被移除）→ 原父仍可达（连接中或属 owner 子树）
        // 回落原父末尾；原父彻底脱离 → owner 兜底（不产生孤儿）。已不在宿主内的账本项
        // （外力移除/已还原）跳过——destroy 幂等。
        for (let i = 0; i < bridged.length; i++) {
          const { node, parent, next } = bridged[i]!
          if (!shadowHost.contains(node)) continue
          if (parent && next && next.parentNode === parent) {
            parent.insertBefore(node, next)
          } else if (parent && (parent.isConnected || owner.contains(parent))) {
            // 下游锚点扫描：后续账本项同父的，其自身已在原父下（先还原/外力移回）即为锚点；
            // 否则其原位 next 锚点在位也是锚点（该项还原时会插到 next 之前，本节点在其之前）
            let anchor: Node | null = null
            for (let j = i + 1; j < bridged.length; j++) {
              const entry = bridged[j]!
              if (entry.parent !== parent) continue
              if (entry.node.parentNode === parent) {
                anchor = entry.node
                break
              }
              if (entry.next && entry.next.parentNode === parent) {
                anchor = entry.next
                break
              }
            }
            if (anchor) parent.insertBefore(node, anchor)
            else parent.appendChild(node)
          } else {
            owner.appendChild(node)
          }
          // 桥接根出账（与 bridgeSlots 入账对称）
          unregisterBridgedRoot(node)
        }
        bridged.length = 0
      } finally {
        host.remove()
        // 锚点随会话回收：宿主销毁后其内节点不得再经锚点跳到 owner 链（回落物理链语义）
        clearConfigContextAnchor(host)
        activeHosts.delete(host)
        // 宿主 → 承载元素映射随会话回收（桥接归属判定的前置账本对称清理）
        unregisterHostPair(host)
        // 主题刷新账本回收：最后一个会话销毁即断开共享监听（零常驻开销）
        if (themeSessions.delete(session) && themeSessions.size === 0) stopThemeWatcher()
        // 全屏迁移账本回收：末个自动目标会话销毁即断开共享监听（零常驻开销）
        if (autoTargetSessions.delete(session) && autoTargetSessions.size === 0) stopFullscreenWatcher()
      }
    },
  }

  // 挂载主流程带半挂载回滚：任一步骤抛错即 destroy 回滚已登记的账本/监听/宿主节点
  // （面板还原原位、共享监听按账本空断开），不留半挂载现场，异常原样上抛调用方
  try {
    // 先挂宿主、后搬面板：面板不经历「脱离文档」窗口（跨 shadow 搬移会丢焦点/触发断开语义）。
    // 挂载目标：显式 target 尊重调用方（append-to / 自定义容器，不做全屏劫持）；缺省按全屏
    // 状态解析——owner 在全屏元素逻辑子树内挂入全屏元素（fs===owner 时为 owner 自身
    // shadowRoot，面板跟随全屏可见），否则 body（body 级宿主的全屏感知默认值，见
    // overlay-fullscreen.ts）
    const mountTarget: ParentNode = target ?? resolveDefaultPortalTarget(owner)
    mountTarget.appendChild(host)
    // 宿主 → 承载元素映射登记（桥接归属判定的前置账本）：top-layer 回退重建宿主后重新登记
    registerHostPair(host, shadowHost)
    if (activeBackend === 'top-layer') {
      preOpenFocus = document.activeElement as HTMLElement | null
      if (!openTopLayer(host)) {
        // 打开失败（浏览器策略拒绝 / 非顶层可用形态）：回退普通 div portal，
        // 清理失败宿主与锚点后按既有流程挂载
        clearConfigContextAnchor(host)
        host.remove()
        activeBackend = 'portal'
        popoverShown = false
        ;({ host, root, shadowHost } = buildHost('portal'))
        mountTarget.appendChild(host)
        registerHostPair(host, shadowHost)
      }
    }
    if (activeBackend === 'top-layer') {
      cancelHandler = (e: Event) => {
        // Esc 触发的原生关闭请求：阻止浏览器直接关闭（保住关闭动画与 oas-close 事件链），
        // 由消费方转交既有 Esc 层栈逐层退出
        e.preventDefault()
        onCancel?.()
      }
      host.addEventListener('cancel', cancelHandler)
    }
    // 桥接事件转发监听为懒挂接：bridgeSlots() 首个实际桥接节点入账时才挂（最终 shadowHost
    // 已就位；retarget 只移动宿主不重建，监听保持有效）——0 命中会话零监听开销
    // 跨组件层级协调：全部宿主平铺 body，名义 z（calc 表达式）在各组件间不可比——
    // 高层级浮层（遮罩/抽屉 z≥1040）内嵌套低层级下拉（z=1000）时，下拉宿主会被外层
    // 遮罩整个盖住（不可见不可点）。挂载时按既有宿主的实际计算层级取 max：新宿主名义值
    // 不高于既有 max 时抬到 max+1（新开浮层恒在既有浮层之上，LIFO 语义；成对组件
    // [遮罩 z低 / 面板 z高] 顺序挂载时名义相对序保留——后挂面板名义更高、不被抬升）。
    // happy-dom 等环境 computed z-index 解析不出数值时跳过协调（NaN 守卫）。
    // 注意：append-to 模式不扫——自建宿主 inline z=0 自成 stacking context，内部层级不与
    // 页面 z 竞争（扫描无收益）；且关闭态遮罩的静态 z 会泄漏进账本（关闭态 modal 的
    // mask z=1050 仍在 computed），把下拉永久抬高造成层序反转。
    coordinateOverlayHostZ(host)
    activeHosts.add(host)
    // 主题联动：会话入账本 + 确保共享监听在跑（首个会话挂载启动；面板打开期间用户
    // 切 .dark / data-theme 或系统 prefers-color-scheme 变化时自动重跑 forwardVars，
    // 消费方无需各自监听主题）
    themeSessions.add(session)
    startThemeWatcher()
    // 全屏联动：自动目标会话入迁移账本 + 确保共享监听在跑（首个自动目标会话挂载启动；面板
    // 打开期间用户进出全屏时，未显式传 target 的会话按 owner 位置无损迁移挂载点，显式 target
    // 不参与迁移也不为此常驻监听——纯显式 target 页面零全屏监听开销）
    if (target == null) autoTargetSessions.add(session)
    if (autoTargetSessions.size > 0) startFullscreenWatcher()
    root.appendChild(panel)
    // portal 宿主 pointer-events:none（不吞页面点击）——面板与内部内容需要恢复接收事件。
    // inline 写 auto（宿主级 none 不再阻断）；destroy 时移除 inline 还原组件 CSS 语义。
    panel.style.pointerEvents = 'auto'

    if (onHostMutation) {
      hostObserver = new MutationObserver((records) => {
        // 宿主自身属性变更（forwardVars 写 inline style、mirrorHostAttrs 写镜像属性）不算内容
        // 变化——纳入会形成「转发 → 回调 → update → 转发」死循环；子元素的属性变化
        // （如桥接载体的 badge/disabled）照常触发消费方重解析
        const contentChanged = records.some(
          (record) => record.type !== 'attributes' || (record.target !== host && record.target !== shadowHost),
        )
        if (contentChanged) onHostMutation()
      })
      // childList/subtree/characterData + attributes（含子树）：桥接进宿主 light DOM 的子元素
      // 载体后续属性变化也要送达消费方（子元素通道桥接态不耳鸣）；宿主自身属性由上方过滤排除。
      // attributeFilter 按消费方白名单透传（未传 undefined = 全量属性通知，既有行为不变）
      hostObserver.observe(host, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        ...(hostAttributeFilter?.length ? { attributeFilter: hostAttributeFilter } : {}),
      })
    }
    session.forwardVars()
    session.bridgeSlots()
  } catch (e) {
    session.destroy()
    throw e
  }
  return session
}

/**
 * 只读遍历当前活跃 portal 宿主集合（内部设施协作：模态背景 inert 按逻辑子树豁免栈顶
 * 交互面内打开的 append-to 浮层宿主）。宿主元素带 `__overlayPortalOwner` 反向引用，
 * 会话 destroy 时自动移出集合。
 */
export function getActivePortalHosts(): ReadonlySet<HTMLElement> {
  return activeHosts
}

/**
 * 收集锚点逻辑子树内打开的活跃 portal 宿主（不含锚点自身）：
 * 从 `getActivePortalHosts()` 中筛选已连接、带 `__overlayPortalOwner` 且
 * `isWithinLogicalSubtree(owner, a)` 命中任一锚点的宿主；每收进一个宿主即并入锚点集合
 * 继续多趟收敛，覆盖跨 shadow / slot 桥接 /「浮层内再开浮层」的多跳 portal，且与宿主
 * 登记先后无关。返回按收敛顺序去重的宿主数组（overlay-inert 豁免与 modal 焦点圈共用单源）。
 */
export function collectLogicalPortalHosts(anchors: Iterable<Element>): HTMLElement[] {
  const exemptAnchors = new Set<Element>(anchors)
  const out: HTMLElement[] = []
  const activePortalHosts = getActivePortalHosts()
  const maxPasses = activePortalHosts.size
  for (let pass = 0; pass < maxPasses && exemptAnchors.size > 0; pass++) {
    let added = false
    for (const h of activePortalHosts) {
      if (out.includes(h) || exemptAnchors.has(h) || !h.isConnected) continue
      const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner
      if (!owner) continue
      if (![...exemptAnchors].some((a) => isWithinLogicalSubtree(owner, a))) continue
      out.push(h)
      exemptAnchors.add(h)
      added = true
    }
    if (!added) break
  }
  return out
}

/** getActiveOverlayMaxZ 的可选行为开关 */
export interface OverlayMaxZOptions {
  /**
   * 跳过可见 modal 的全部层级与其内部宿主（modal 层 / owner 落在可见 modal 子树内的
   * portal 宿主）。drawer 层级协调专用：modal 档位恒高于 drawer 档位（产品语义），drawer
   * 不得因 modal 相关浮层把自己抬到 modal 之上；modal 自身协调不开启（modal 是最高档，
   * 后开 modal 要盖住一切既有浮层遗留的下拉宿主）。
   */
  ignoreWithinVisibleModal?: boolean
}

/**
 * 当前活跃浮层的最大数值 z-index（只读辅助；NaN 跳过不可解析层）。
 *
 * 统计范围：全部活跃 portal 宿主（owner 落在 exclude 子树内的跳过）+ 可见 modal/drawer
 * 的遮罩/面板层（公开 part 契约选择器）。真实浏览器中供 modal/drawer 打开时检测「既有
 * 浮层遗留的下拉宿主」并把自身抬到 max+1；happy-dom 等环境 computed z-index（calc 表达
 * 式）解析不出数值 → 返回 NaN，调用方回落确定性档位公式，单测稳定。
 *
 * exclude：调用方组件元素——自身层与自身子树内发起的 portal 宿主不计入（打开/重算时
 * 不得自己抬高自己，也不得盖住自己内容里正打开的下拉）。
 */
export function getActiveOverlayMaxZ(exclude?: Element, options?: OverlayMaxZOptions): number {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function' || isSsrRuntime()) {
    return NaN
  }
  let maxZ = NaN
  const bumpNum = (z: number): void => {
    if (Number.isFinite(z) && (Number.isNaN(maxZ) || z > maxZ)) maxZ = z
  }
  const bump = (raw: string | undefined): void => {
    if (!raw) return
    bumpNum(Number.parseInt(raw, 10))
  }
  const inExcludeSubtree = (el: Element | null | undefined): boolean => isWithinLogicalSubtree(el, exclude)
  for (const h of activeHosts) {
    const owner = (h as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner ?? null
    if (inExcludeSubtree(owner)) continue
    if (options?.ignoreWithinVisibleModal && closestLogicalOverlay(owner, 'oas-modal[visible]')) continue
    bump(getComputedStyle(h).zIndex)
  }
  for (const overlaySel of OVERLAY_VISIBLE_SELECTORS) {
    // drawer 协调：可见 modal 的层不纳入（modal 恒高于 drawer，不得反向抬升）
    if (options?.ignoreWithinVisibleModal && overlaySel === 'oas-modal[visible]') continue
    // 组件名（'oas-modal[visible]' → 'modal'）：portal 形态的层宿主标记 [data-oas-<comp>-portal]
    const comp = overlaySel.slice(0, overlaySel.indexOf('[')).replace('oas-', '')
    const portalSelector = `[data-oas-${comp}-portal]`
    for (const el of document.querySelectorAll(overlaySel)) {
      if (inExcludeSubtree(el)) continue
      // 层物理位置二选一（mountOverlayPortal 搬移语义保证不同时在两处 → 不重复计数；
      // 两处都扫 → portal 形态不漏计）：原位形态在组件 shadow；portal 形态随面板整体移入
      // 该组件的 [data-oas-<comp>-portal] 宿主 shadow（宿主 shadow 注入同一份 STYLE，
      // part 契约层同样可查）。宿主按 __overlayPortalOwner 与 el 配对（多实例各归各）。
      const roots: Array<ShadowRoot | null | undefined> = [
        (el as HTMLElement & { shadowRoot?: ShadowRoot | null }).shadowRoot,
      ]
      for (const portalHost of document.querySelectorAll<HTMLElement>(portalSelector)) {
        if ((portalHost as HTMLElement & { __overlayPortalOwner?: HTMLElement }).__overlayPortalOwner === el) {
          roots.push(portalHost.shadowRoot)
        }
      }
      for (const root of roots) {
        for (const layer of root?.querySelectorAll(OVERLAY_LAYER_SELECTOR) ?? []) {
          bump(getComputedStyle(layer).zIndex)
        }
      }
    }
  }
  // 显式层级注册表合流：原生 shadow 内自持 fixed 层（floating-panel frame 等，打开/置前
  // 时入账）与不走本设施的 append-to 宿主（tooltip/hover-card/command/tour）经
  // registerOverlayLayer 登记——上面的 portal 宿主与 modal/drawer 扫描通道都看不到它们，
  // 不合流则这类面板内部打开的下拉（select 等 portal 浮层）会被面板整个盖住。
  // exclude/options 原样透传：自身子树排除与 modal 归属跳过口径保持一致。
  bumpNum(getRegisteredOverlayMaxZ(exclude, options))
  return maxZ
}

/**
 * 对浮层宿主执行与挂载同源的 LIFO 层级协调：按当前活跃浮层最大数值 z 查询，
 * 宿主名义 computed z 可解析且 `maxZ >= nominal` 时抬升至 `maxZ + 1`（后开/切模态的
 * 浮层恒在既有浮层之上）；computed z 不可解析（如 happy-dom 的 calc 表达式）时跳过。
 * 已挂载会话重算（如开态切 modal）须传 `exclude = owner`，避免把自身与自身子树内
 * 发起的浮层计入而无限自抬。
 */
export function coordinateOverlayHostZ(host: HTMLElement, exclude?: Element): void {
  if (typeof getComputedStyle !== 'function') return
  const detected = getActiveOverlayMaxZ(exclude)
  const maxZ = Number.isFinite(detected) ? detected : 0
  const nominal = Number.parseInt(getComputedStyle(host).zIndex, 10)
  if (Number.isFinite(nominal) && maxZ >= nominal) {
    host.style.zIndex = String(maxZ + 1)
  }
}

/** portal 宿主类名：`oas-portal-<component>`（消费方组装文档/测试用） */
export function portalHostClass(component: string): string {
  return `${HOST_CLASS_PREFIX}${component}`
}

/** 浮层 portal 挂载目标解析结果 */
export interface PortalTargetResolution {
  /** 是否由显式 append-to 指定目标 */
  explicit: boolean
  /** 显式目标元素（未设 append-to、选择器未命中或非法时为 null） */
  target: HTMLElement | null
  /** 是否应挂载到 portal（显式目标命中优先；缺省要求 portal 开启且宿主直连 document） */
  usePortal: boolean
}

/**
 * 统一解析浮层 portal 挂载目标（多组件共享的挂载前导判定）：
 * - 显式 `append-to` 优先：`body` 直取 body，其余走 querySelector，非法选择器静默回落原位；
 * - 未设 `append-to`：`portal` 非 `off`（大小写不敏感）且宿主根节点直连 `document`
 *   才挂默认 portal（嵌套 shadow / 断连宿主回退原位）。
 * 只读纯函数，不修改 DOM。
 */
export function resolvePortalTarget(owner: Element, appendTo: string, portalAttr: string): PortalTargetResolution {
  const sel = appendTo.trim()
  const explicit = sel !== ''
  let target: HTMLElement | null = null
  if (explicit) {
    try {
      target = sel === 'body' ? document.body : (document.querySelector(sel) as HTMLElement | null)
    } catch {
      // 非法选择器：保持 null 回落原位
    }
  }
  return {
    explicit,
    target,
    usePortal: explicit ? !!target : portalAttr.trim().toLowerCase() !== 'off' && owner.getRootNode() === document,
  }
}
