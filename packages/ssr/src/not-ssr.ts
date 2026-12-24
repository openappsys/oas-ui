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
 * - client-only：宿主受控的客户端浮层/容器；
 * - enhancement：Light-DOM 增强型组件——服务端由组件包导出的专用纯渲染函数直出语义 DOM
 *   （客户端加载后原位接管），并非「客户端专属」；仅因不走 DSD 快照渲染器而登记于此。
 * - pending：SSR 尚未立项，后续可推进（scaffold 新建组件的默认登记原因）。
 *
 * 不 SSR 定态口径（2026-12 长尾审计 + sidenav 增强型新增，全量 79 项 = A 26 / B 2 / C 50 / enhancement 1）：
 * - C 真不能 SSR / 无 SSR 语义（50 项）：subcomponent 31（父件白名单化后嵌套递归序列化已覆盖，
 *   无独立快照语义）、imperative 5（无初始 DOM）、dev-tool 1、client-only 10（浏览器 API 本质
 *   依赖：canvas / getUserMedia / 元素引用 / localStorage 判定等，逐项 note 写明）+ 3 个带
 *   不可序列化 property 的 pending（oas-map-drill / oas-map-points / oas-password-strength，
 *   函数字柄或元素引用，理由见各自 note）；
 * - A 可转正（26 项，note 以「可转正路线」开头）：数据型 property 已走 JSON attribute 双通道
 *   或纯 attribute 通道，渲染路径同步确定性（或测量已有确定性回退 + 升级后校正，同 oas-map
 *   RO 先例）——转正 = 登记翻转 + WHITELIST/TAG_ENTRY 补映射 + fixture 验证，不缺机制；
 * - B 条件可转正（2 项，note 写明缺的机制）：oas-number-keyboard（random 洗牌 Math.random
 *   在渲染路径，快照不确定，需先定「SSR 段禁用洗牌」语义）、oas-page-loading（主场景 open 态
 *   直出受 portal 搬移与快照子树边界冲突，需先定「portal × SSR」语义）。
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
  {
    tag: 'oas-chips-input',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——value 已走 JSON attribute 双通道（setter 回写 attribute、writeBack 防回环），模板纯函数；clipboard 仅粘贴事件期引用',
  },
  { tag: 'oas-scanner', reason: 'client-only', note: 'getUserMedia 相机能力仅客户端可用' },
  { tag: 'oas-signature', reason: 'client-only', note: 'canvas 笔迹绘制仅客户端可用' },
  {
    tag: 'oas-password-strength',
    reason: 'pending',
    note: '维持不 SSR：核心输入源为运行时 DOM 引用（for 指向密码输入框，MutationObserver 换绑 + slotchange 监听），SSR 快照无输入值可评、只能空态直出；scoreFn 为函数字柄不可序列化（同 oas-map-drill loadLevel 口径）',
  },
  {
    tag: 'oas-price',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute 通道（value/min/max/original/trend 等全在 observedAttributes），Intl.NumberFormat 裸 Node 安全，模板确定性输出',
  },
  {
    tag: 'oas-submit-bar',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute 通道（total/label/action-text 等），无浏览器 API 依赖',
  },
  {
    tag: 'oas-goods-action',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——items/actions 已走 JSON attribute 双通道（setter 回写 attribute）',
  },
  {
    tag: 'oas-coupon',
    reason: 'pending',
    note: '可转正路线：登记翻转即可（关闭态直出承诺，同 oas-dropdown 浮层触发类先例）——list 已走 JSON attribute 双通道；portal 会话仅 open 路径建，关闭态快照确定性；open 态直出涉 portal 快照边界（附注见 oas-page-loading）',
  },
  {
    tag: 'oas-sku',
    reason: 'pending',
    note: '可转正路线：登记翻转即可（关闭态直出承诺）——specs/skus/value/quantity 已走 JSON attribute 双通道；matchMedia 有 typeof 守卫、SSR 段确定性回退默认布局；sheet 测量仅 open 路径',
  },
  {
    tag: 'oas-address',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——value/items/regions 已走 JSON attribute 双通道（数据通道同已白名单化的 oas-cascader / oas-tree-select 先例）',
  },
  {
    tag: 'oas-invoice',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——contents/save-titles 已走 JSON attribute 双通道；getBoundingClientRect 仅保存抬头弹层 open 路径，关闭态快照确定性',
  },
  { tag: 'oas-ecard', reason: 'pending', note: '可转正路线：登记翻转即可——cards 已走 JSON attribute 双通道' },
  { tag: 'oas-category', reason: 'pending', note: '可转正路线：登记翻转即可——categories 已走 JSON attribute 双通道' },
  {
    tag: 'oas-time-select',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——days/slots/slots-override/value 已走 JSON attribute 双通道；start-date 供宿主固定日期锚点（同 oas-scheduler page-show-date 先例）；Intl 与日期计算裸 Node 安全',
  },
  {
    tag: 'oas-cart',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——items 已走 JSON attribute 双通道；滑动删除等指针交互仅事件期，快照为静态列表 + 合计骨架',
  },
  {
    tag: 'oas-order-card',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——items/status-map 已走 JSON attribute 双通道',
  },
  {
    tag: 'oas-product-card',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute 通道（image/title/price/original-price 等），无浏览器 API 依赖',
  },
  {
    tag: 'oas-filter',
    reason: 'pending',
    note: '可转正路线：登记翻转即可（关闭态直出承诺，同 oas-dropdown 浮层触发类先例）——sorts/groups/conditions 已走 JSON attribute 双通道；portal 与面板测量仅 open 路径',
  },
  {
    tag: 'oas-goods-list',
    reason: 'pending',
    note: '可转正路线：登记翻转即可（快照为未校正态，同 oas-map RO 先例）——items 已走 JSON attribute 双通道；列分配为纯函数内核（column-assign.ts），clientWidth=0 确定性回退 2 列轮转，升级后 ResizeObserver 按真实容器宽重排',
  },
  {
    tag: 'oas-search-bar',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute 通道（value/placeholder 等）；history/hot 历史词走 slot 声明式通道（同 oas-questionnaire 步骤内容先例），组件自身不读写 localStorage',
  },
  {
    tag: 'oas-logistics',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——steps 已走 JSON attribute 双通道；展开/收起为 attribute 态',
  },
  {
    tag: 'oas-order-list',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——tabs 已走 JSON attribute 双通道；触底加载交互仅事件期，快照为静态列表骨架',
  },
  {
    tag: 'oas-member-card',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute 通道（grade/variant/expire），无浏览器 API 依赖',
  },
  {
    tag: 'oas-number-keyboard',
    reason: 'pending',
    note: '可转正路线：条件转正（B 类）——random 洗牌用 Math.random 在渲染路径（shuffle 于 update 内调用），SSR 快照键序不确定且两次渲染输出不同；需先定「SSR 段禁用洗牌、快照自然序 + 升级后重排」语义（或种子化洗牌），再登记翻转',
  },
  {
    tag: 'oas-code-button',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute 通道（cooldown/disabled/loading）；setInterval 仅倒计时激活期，快照为初始未冷却态',
  },
  { tag: 'oas-image-picker', reason: 'client-only', note: 'File / objectURL 选图仅客户端可用' },
  { tag: 'oas-image-cropper', reason: 'client-only', note: 'canvas 裁剪与舞台测量仅客户端可用' },
  {
    tag: 'oas-matrix',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——rows/columns/value 已走 JSON attribute 双通道（writeJsonAttr 回写）；template 注释自证「SSR 快照与客户端渲染共用同一份模板」的同构预留',
  },
  { tag: 'oas-rank', reason: 'pending', note: '可转正路线：登记翻转即可——options/value 已走 JSON attribute 双通道' },
  { tag: 'oas-share-sheet', reason: 'client-only', note: '受控浮层与焦点管理依赖客户端交互' },
  { tag: 'oas-curtain', reason: 'client-only', note: '首次弹出判定依赖 localStorage' },
  {
    tag: 'oas-drag',
    reason: 'client-only',
    note: '拖拽依赖指针事件与元素几何测量；位置记忆依赖 localStorage',
  },
  { tag: 'oas-offline', reason: 'client-only', note: '依赖 navigator.onLine 与 online/offline 事件' },
  {
    tag: 'oas-page-loading',
    reason: 'pending',
    note: '可转正路线：条件转正（B 类）——关闭态直出可行（纯 attribute 通道），但主场景 open 态直出受 portal 搬移影响：面板移入 body 级宿主后不在 renderToString 序列化子树内、快照丢面板；需先定「portal × SSR」语义（SSR 段 portal=off 原位直出，对齐 oas-modal open 直出先例），再登记翻转',
  },
  {
    tag: 'oas-rolling-text',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——value 已走 JSON attribute 双通道；offsetWidth 仅为强制 reflow 重启动画的惯用法（不参与逻辑分支），快照为初始帧，动画客户端接管（同 oas-countdown / oas-number-animation 先例）',
  },
  { tag: 'oas-barrage', reason: 'client-only', note: '轨道排期依赖 DOM 测量与计时器' },
  {
    tag: 'oas-safe-area',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 CSS env(safe-area-inset-*) 占位件，模板纯函数、零 JS 浏览器 API 依赖',
  },
  {
    tag: 'oas-status-bar',
    reason: 'pending',
    note: '可转正路线：登记翻转即可——纯 attribute + CSS 变量注入，模板纯函数、零 JS 浏览器 API 依赖',
  },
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
