/**
 * 有意不纳入 SSR 白名单的组件清单（唯一结构化来源）。
 *
 * 与 WHITELIST 的关系：
 * - WHITELIST ∪ NOT_SSR = 全部 ui 组件 tag；
 * - 两个集合不得重叠、不得重复；
 * - 新增组件必须二选一，否则 whitelist-coverage 守卫红灯。
 *
 * reason 取值：
 * - subcomponent：由父组件承载渲染，无独立 SSR 语义；
 * - imperative：命令式 API 动态创建，初始 DOM 中不存在实例；
 * - dev-tool：开发期工具，SSR 价值低；
 * - client-only：宿主受控的客户端浮层/容器，或本质依赖浏览器运行时能力/DOM 状态（camera、canvas、本地文件、
 *   元素引用等）的组件（详见下方 C 类定态口径与逐项 note）；
 * - enhancement：Light-DOM 增强型组件——服务端由组件包导出的专用纯渲染函数直出语义 DOM
 *   （客户端加载后原位接管），并非「客户端专属」；仅因不走 DSD 快照渲染器而登记于此。
 * - pending：历史枚举名（scaffold 新建组件的默认登记原因）；当前剩余 3 项 reason='pending' 条目
 *   （map-drill / map-points / password-strength）已按定态口径归入 C 类——均因不可序列化 property/DOM 引用
 *   而定态不 SSR，不再属于「后续可推进」的 A/B 候选（见下方定态口径第 30 行说明）。
 *
 * 不 SSR 定态口径（长尾审计 + sidenav 增强型新增，原 A 类 26 项分两批、B 类 2 项再一批全部转正后，
 * 全量 51 项 = A 0 / B 0 / C 50 / enhancement 1）：
 * - C 真不能 SSR / 无 SSR 语义（50 项）：subcomponent 31（父件白名单化后嵌套递归序列化已覆盖，
 *   无独立快照语义）、imperative 5（无初始 DOM）、dev-tool 1、client-only 10（浏览器 API 本质
 *   依赖：canvas / getUserMedia / 元素引用 / localStorage 判定等，逐项 note 写明）+ 3 个带
 *   不可序列化 property 的 pending（oas-map-drill / oas-map-points / oas-password-strength，
 *   函数字柄或元素引用，理由见各自 note）；
 * - A 可转正（0 项，已全部转入 WHITELIST）：原 A 类 26 项已全部完成核查并白名单化，当前 NOT_SSR
 *   内不再存在「仅缺登记翻转即可 SSR」的 A 类条目；
 * - B 条件可转正（0 项，已全部转入 WHITELIST）：原 B 类 2 项已按既定语义完成落地并白名单化——
 *   oas-number-keyboard（SSR 渲染段 isSsrRuntime 闸门跳过洗牌直出自然序，客户端 update 正常洗牌）、
 *   oas-page-loading（SSR 段按 portal=off 语义原位直出 open 骨架，客户端可正常建 portal 会话）；
 *   当前 NOT_SSR 内剩余 pending reason 条目仅为带不可序列化 property 的 C 类（3 项），note 写明边界。
 * - enhancement 独立形态（1 项）：Light-DOM 增强型（服务端专用纯渲染函数直出 + 客户端原位
 *   接管），不属于 A/B/C 三分类——它并非「不能 SSR」（SSR 语义由组件包渲染出口直接兑现），
 *   仅因不走 DSD 快照渲染器而登记于此（oas-sidenav，详见其 note）。
 *
 * 注：conversation 组件已全部收口到 WHITELIST，历史上的 `conversation-pending`
 * 原因已删除（不再保留无引用的死类型）。
 */
export type NotSsrReason = 'subcomponent' | 'imperative' | 'dev-tool' | 'client-only' | 'enhancement' | 'pending'

export interface NotSsrEntry {
  /** 组件 tag，例如 oas-menu-item */
  readonly tag: string
  readonly reason: NotSsrReason
  /** 子件所属父件（可选，仅用于矩阵展示） */
  readonly parent?: string
  /** 补充说明（可选） */
  readonly note?: string
}

export const NOT_SSR: readonly NotSsrEntry[] = [
  // 子件：由父组件承载渲染
  { tag: 'oas-anchor-item', reason: 'subcomponent', parent: 'oas-anchor' },
  { tag: 'oas-anchor-target', reason: 'subcomponent', parent: 'oas-anchor' },
  {
    tag: 'oas-bottom-navigation-item',
    reason: 'subcomponent',
    parent: 'oas-bottom-navigation',
  },
  { tag: 'oas-breadcrumb-item', reason: 'subcomponent', parent: 'oas-breadcrumb' },
  { tag: 'oas-breadcrumb-separator', reason: 'subcomponent', parent: 'oas-breadcrumb' },
  {
    tag: 'oas-button-group-separator',
    reason: 'subcomponent',
    parent: 'oas-button-group',
  },
  { tag: 'oas-command-item', reason: 'subcomponent', parent: 'oas-command' },
  {
    tag: 'oas-context-menu-divider',
    reason: 'subcomponent',
    parent: 'oas-context-menu',
  },
  {
    tag: 'oas-context-menu-group',
    reason: 'subcomponent',
    parent: 'oas-context-menu',
  },
  {
    tag: 'oas-context-menu-item',
    reason: 'subcomponent',
    parent: 'oas-context-menu',
  },
  { tag: 'oas-dropdown-divider', reason: 'subcomponent', parent: 'oas-dropdown' },
  { tag: 'oas-dropdown-group', reason: 'subcomponent', parent: 'oas-dropdown' },
  { tag: 'oas-dropdown-item', reason: 'subcomponent', parent: 'oas-dropdown' },
  { tag: 'oas-menu-divider', reason: 'subcomponent', parent: 'oas-menu' },
  { tag: 'oas-menu-group', reason: 'subcomponent', parent: 'oas-menu' },
  { tag: 'oas-menu-item', reason: 'subcomponent', parent: 'oas-menu' },
  { tag: 'oas-menubar-divider', reason: 'subcomponent', parent: 'oas-menubar' },
  { tag: 'oas-menubar-group', reason: 'subcomponent', parent: 'oas-menubar' },
  { tag: 'oas-menubar-item', reason: 'subcomponent', parent: 'oas-menubar' },
  {
    tag: 'oas-navigation-menu-group',
    reason: 'subcomponent',
    parent: 'oas-navigation-menu',
  },
  {
    tag: 'oas-navigation-menu-item',
    reason: 'subcomponent',
    parent: 'oas-navigation-menu',
  },
  { tag: 'oas-option', reason: 'subcomponent', parent: 'oas-select' },
  { tag: 'oas-sidebar-divider', reason: 'subcomponent', parent: 'oas-sidebar' },
  { tag: 'oas-sidebar-item', reason: 'subcomponent', parent: 'oas-sidebar' },
  { tag: 'oas-swatch-group', reason: 'subcomponent', parent: 'oas-swatch' },
  { tag: 'oas-table-column', reason: 'subcomponent', parent: 'oas-table' },
  { tag: 'oas-toggle-item', reason: 'subcomponent', parent: 'oas-toggle-group' },
  { tag: 'oas-toolbar-input', reason: 'subcomponent', parent: 'oas-toolbar' },
  { tag: 'oas-toolbar-separator', reason: 'subcomponent', parent: 'oas-toolbar' },
  {
    tag: 'oas-toolbar-toggle-item',
    reason: 'subcomponent',
    parent: 'oas-toolbar-toggle',
  },
  { tag: 'oas-toolbar-toggle', reason: 'subcomponent', parent: 'oas-toolbar' },

  // 命令式组件：无初始 DOM
  { tag: 'oas-message', reason: 'imperative' },
  { tag: 'oas-notification', reason: 'imperative' },
  { tag: 'oas-toast', reason: 'imperative' },
  { tag: 'oas-snackbar', reason: 'imperative' },
  { tag: 'oas-loading-bar', reason: 'imperative' },

  // 客户端专属容器
  {
    tag: 'oas-bottom-sheet',
    reason: 'client-only',
    note: '宿主受控浮层容器，服务端直出展开态无意义',
  },
  { tag: 'oas-theme-editor', reason: 'dev-tool', note: '开发期主题编辑面板' },
  { tag: 'oas-scanner', reason: 'client-only', note: 'getUserMedia 相机能力仅客户端可用' },
  { tag: 'oas-signature', reason: 'client-only', note: 'canvas 笔迹绘制仅客户端可用' },
  {
    tag: 'oas-password-strength',
    reason: 'pending',
    note: '维持不 SSR：核心输入源为运行时 DOM 引用（for 指向密码输入框，MutationObserver 换绑 + slotchange 监听），SSR 快照无输入值可评、只能空态直出；scoreFn 为函数字柄不可序列化（同 oas-map-drill loadLevel 口径）',
  },
  { tag: 'oas-image-picker', reason: 'client-only', note: 'File / objectURL 选图仅客户端可用' },
  { tag: 'oas-image-cropper', reason: 'client-only', note: 'canvas 裁剪与舞台测量仅客户端可用' },
  { tag: 'oas-share-sheet', reason: 'client-only', note: '受控浮层与焦点管理依赖客户端交互' },
  { tag: 'oas-curtain', reason: 'client-only', note: '首次弹出判定依赖 localStorage' },
  {
    tag: 'oas-drag',
    reason: 'client-only',
    note: '拖拽依赖指针事件与元素几何测量；位置记忆依赖 localStorage',
  },
  { tag: 'oas-offline', reason: 'client-only', note: '依赖 navigator.onLine 与 online/offline 事件' },
  { tag: 'oas-barrage', reason: 'client-only', note: '轨道排期依赖 DOM 测量与计时器' },
  {
    tag: 'oas-map-drill',
    reason: 'pending',
    note: 'SSR 白名单化未立项：loadLevel 为函数字柄（不可序列化），attribute 通道无法承载钻取编排——维持 pending',
  },
  {
    tag: 'oas-map-points',
    reason: 'pending',
    note: 'SSR 白名单化未立项：map 为元素引用属性，SSR 快照无绑定对象；其 SSR 形态为空层，水合后随 oas-map 逐帧派发的 oas-map-render 事件重定位标注点',
  },

  // Light-DOM 增强型：服务端专用纯渲染函数直出 + 客户端原位接管（不走 DSD 快照渲染器）
  {
    tag: 'oas-sidenav',
    reason: 'enhancement',
    note: 'Light-DOM 增强型站点导航链接树（直接 extends HTMLElement，无 shadow，DSD 快照渲染器不适用）：服务端用 @oas-ui/ui/navigation/sidenav/render 的 renderSidenavHtml + renderSidenavStyleTag 直出导航子树与样式（无 JS 链接全部可见可点），浏览器加载组件后原位接管已有 DOM（节点身份不变）；纯渲染出口零 DOM 依赖、裸 Node 可执行',
  },
]

export const NOT_SSR_TAGS: ReadonlySet<string> = new Set(NOT_SSR.map((entry) => entry.tag))
