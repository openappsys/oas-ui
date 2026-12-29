/**
 * OAS-UI 服务端渲染（SSR）渲染器 —— `renderToString`。
 *
 * 能力：在 Node 环境用 happy-dom 起最小 DOM shim，按需装载白名单组件后按入参写 attributes 与 light DOM，
 * 触发首次 render，再把 shadowRoot 序列化为 Declarative Shadow DOM（DSD）`<template shadowrootmode="open">`，
 * 输出完整宿主 HTML 字符串。浏览器拿到该快照无需 JS 即可呈现结构与样式，upgrade 后复用已有 shadow root
 * 照常接管交互（基类已有 DSD 防御）。
 *
 * 范围：白名单纯展示组件（button/tag/empty/divider/typography）+ 数据组件（table/tree/select/transfer/
 * toggle-group 等，数据走 JSON attribute 声明式通道，property 优先）+ 测量组件闪动治理试点（affix/
 * ellipsis/scroll-area，快照为未校正态，浏览器 upgrade 后 rAF 校正）+ 表单组件批次 1（input/textarea/
 * checkbox/radio/switch/slider/input-number/rate/auto-complete/combobox/cascader/tree-select/mentions/
 * date-picker/time-picker/calendar/upload/color-picker/toggle-button/pin-input/dynamic-input/dynamic-tags/
 * editable/form/form-item 等，快照含骨架与已选值；下拉面板默认关闭态、上传列表为空态属预期）+
 * 反馈组件批次 2（alert/progress/spin/skeleton/result/backdrop/modal/drawer/popconfirm，可见态直出快照；
 * modal/drawer 默认关闭态为宿主骨架、popconfirm 为隐藏气泡，服务端直出 visible/open 时快照含完整弹层）+
 * 数据展示组件批次 3（card/avatar/avatar-group/image/qrcode/watermark/collapse/descriptions/timeline/list/
 * carousel/statistic/countdown/chart/code/equation/log/masonry/comment/marquee/number-animation/gradient-text/
 * aspect-ratio/virtual-list 及四个子组件 collapse-item/descriptions-item/timeline-item/list-item：
 * 纯展示组件直出完整快照；chart/code/equation 为同步确定性渲染（SVG/高亮/公式全部纯计算，非 canvas/异步）；
 * 动态组件 carousel/countdown/number-animation/marquee 快照为初始帧/初始值，动画与计时由客户端接管；
 * virtual-list 快照为 scrollTop=0 的首屏窗口行 + 上下 padding 占位，升级后按同属性重算窗口不变）+
 * 导航布局组件批次 4（tabs/tab-panel/bottom-navigation/pagination/steps/segmented/breadcrumb/anchor/
 * back-top/menu/dropdown/context-menu/menubar/navigation-menu/toolbar/command/tour/hover-card/splitter/
 * flex/page-header/float-button/speed-dial/layout/sider/header/content/footer/sidebar/container/grid/
 * grid-item：静态结构组件直出完整快照；浮层触发类 dropdown/context-menu/hover-card/command/tour 面板
 * 默认关闭、快照为触发器骨架；menu/menubar/navigation-menu/toolbar 为可见菜单结构直出快照）+
 * 白名单收尾批次 5（badge/button-group/icon/kbd/label/link/space/visually-hidden 纯展示组件直出完整
 * 快照；tooltip/popover 浮层触发类默认关闭、快照为触发器 slot 原样 + 关闭态气泡骨架；config-provider/
 * app 框架级容器无自身视觉、快照为子树原样 + 容器属性就位，嵌套子组件由嵌套递归序列化覆盖；
 * theme-editor 为开发工具组件、SSR 意义低，评估后排除）+ SSR 白名单补位批次（scheduler/gantt/barcode
 * 漏登记补齐，数据走 JSON attribute 声明式通道：scheduler 由 page-show-date 固定锚定面板月 +
 * events JSON 声明事件，gantt 时间窗口由 tasks JSON 决定，barcode 纯编码器同步直出 SVG——三者均
 * 同步确定性渲染、无测量/rAF 依赖，快照与升级后结构严格一致）+ SSR 白名单补位批次 2
 * （form 收尾 knob/questionnaire + conversation 五件 bubble/attachment/message-scroller/
 * marker/message-row + workbench 构件族 titlebar/statusbar/inspector/action-bar 及各自子件：
 * 纯展示/骨架组件直出完整快照；questionnaire 步骤内容走 slot 声明式通道；scroller 快照为
 * 初始滚动位，升级后 rAF 初始定位不改变宿主几何；全部组件有 hydrate() 覆写、真水合接管）+
 * 相对时间展示（relative-time：快照按服务端 Date.now() 直出相对文案与 `<time datetime>`，
 * 升级后按客户端时钟重算；未开启 auto-refresh 时渲染路径不访问浏览器全局）+
 * map 线收尾（数据地图 oas-map：geojson/values/insets 走 JSON attribute 声明式通道，
 * 同步确定性渲染——投影/色阶/图例全部纯计算，无测量依赖；RO 只用于升级后按真实容器宽
 * 校正，SSR 段不挂载，快照走默认 520 渲染帧；oas-map-render 事件 SSR 段无监听者、
 * 快照属性契约不受污染；oas-map-drill（loadLevel 函数字柄不可序列化）与
 * oas-map-points 的 map 为元素引用属性：两者归入 NOT_SSR 的 C 类定态，源码 reason 字段名为 'pending'）+ commerce 与布局占位批次
 * （commerce 12 件 price/submit-bar/product-card/member-card/cart/goods-list/order-list/
 * order-card/category/ecard/logistics/goods-action + layout 2 件 safe-area/status-bar：
 * 纯 attribute / JSON attribute 声明式通道，全部补齐 hydrate() 真水合；内嵌 oas-price 的
 * 五件经 ssrNestedShadowTags 将 shadow 内子组件一并序列化为嵌套 DSD，保证无 JS 时价格
 * 文本可见且升级后宿主高度零漂移；ecard 互斥 radio name 按 isSsrRuntime 闸门不进快照、
 * 升级后补写；cart/ecard 原生 input 同步 checked/value 属性使无 JS 表单初值可见）。
 *
 * 嵌套递归序列化：serializeLightDom 对 light DOM 中 shadow 内容非空的子元素（不论其 tag 是否在
 * WHITELIST）都包嵌套 `<template shadowrootmode="open">`（含 fingerprintFor 的 meta 指纹）；
 * 无 shadowRoot / shadow 为空的子节点按普通标签 + 递归 light DOM 输出。注意目录入口副作用：
 * 装载某白名单目录 index.ts 也会注册同目录的非白名单子件（如 menu 目录注册 oas-menu-item），
 * 这类子件一旦在 DOM 中 upgrade 出非空 shadow 也会走嵌套 DSD；未注册子件不 upgrade、按普通标记输出。
 * `<template>` 元素 children.length 恒为 0，走 outerHTML 不深入 .content 注入嵌套 DSD。
 * 浏览器 upgrade 时基类 tryHydrate 核 tag 与 data-oas-ssr-v 后调子类 hydrate()；未覆写 hydrate()
 * 的类基类默认返回 false，回退 render() 全量重建（安全兜底，非全部子件都走真水合接管）。
 * 实现为单遍字符串直拼（serializeLightDom）：每个子组件 shadow 只序列化一次，不经 live DOM 插模板往返。
 *
 * 为什么按需装载（而不是 `import('@oas-ui/ui')` 全量）：
 * - 全量入口会求值全部组件目录（早期方案评估时快照为 153 个 index.ts / 209 个 tag——仅作历史
 *   体积/装载背景记录，当前组件目录与 tag 数以源码与 manifest 实测为准；每个目录 index.ts 的
 *   define 副作用 + 各自依赖图），当时测试环境首次 renderToString 实测约 1.8~3.5s；
 * - 本渲染器按 tag 只动态 import 对应组件目录（如 `@oas-ui/ui/basic/button`），白名单组件
 *   早期首载实测 < 200ms（同上，历史参考值）。目录 index.ts 的 define 副作用注册到 shim 的
 *   customElements 上（shim 在 import 之前先装好），无需手动 define，安全；目录内其他子件也会一并 define；
 * - 嵌套场景预装载（ensureNestedTags）把 slotHTML 中出现的 WHITELIST tag 按需 import 装载，
 *   确保其目录入口已执行、元素可 upgrade 出 shadowRoot 供序列化。
 * - 为什么不走 `@oas-ui/ui/ssr`（Node-safe 类导出入口）：该入口 re-export 全部组件类，
 *   import 任一具名导出都会求值全部类文件（模块装载量不降，只是不 define）；
 *   单独 `@oas-ui/ui/basic/button/oas-button` 子路径与 ui exports 的 `./*` 通配
 *   （映射到 `dist/<目录>/index.js`）形态不符不可达；目录 index 才是真正的按需最小单元。
 *
 * 为什么是 async：
 * - ESM 静态 import 会提升，无法保证「先装 DOM shim 再求值组件类」的顺序；
 * - 故组件目录一律在首次 renderToString 内动态 import（shim 先装好再装载）；
 * - 之后模块已缓存，调用开销仅为渲染本身。同一进程内多次调用幂等。
 *
 * 用法：
 * ```ts
 * import { renderToString } from '@oas-ui/ssr'
 * const html = await renderToString('oas-button', { type: 'primary' }, '提交', { locale: 'zh-CN' })
 * // => '<oas-button type="primary"><template shadowrootmode="open">…</template>提交</oas-button>'
 * ```
 *
 * locale 请求局部化：显式 `opts.locale` 只影响本次调用及嵌套子树——内部用本次调用独立的
 * 临时 `<oas-config-provider locale>` 就近注入（渲染段同步、输出不含 provider 包装、
 * `try/finally` 清理），不改全局 locale、渲染段不触发 locale/translator 广播
 * （i18n registry 一次性装载副作用除外）；未传 locale 保持
 * 旧行为（沿用调用时全局 locale）。多请求并发（含冷加载）逐请求语言正确，无需加锁。
 * RenderLocale 覆盖内置语言名子集（含 ar / he / fa 三种 RTL），按需装载语言包；未注册 locale
 * devWarn 一次并回退内置 en（不借用可能变化的全局 locale）。
 * 自定义语言包建议在**首次 renderToString 之后**再 registerLocale（首次渲染会建立 shim 单例
 * 并装载 registry，宿主无需自管装载顺序；DOM 全局仅在渲染在途窗口内挂载到 globalThis，全部
 * 在途调用完成后按原描述符恢复，不常驻污染宿主进程的 Event/navigator/window 等全局）。`@oas-ui/i18n`
 * 主入口本身裸 Node 安全——仅依赖翻译器核心，可直接 import 与 registerLocale；需要 DOM 环境
 * （`class extends HTMLElement`，裸 Node 下求值会抛 `HTMLElement is not defined`）的是
 * `@oas-ui/core` / `@oas-ui/ui` 主入口与组件模块。渲染器内部即按「先进入 shim 作用域、再动态 import
 * i18n/组件、最后同步渲染」的顺序执行。
 *
 * Node 安全说明：本模块的静态导入只含纯数据（i18n 语言包）与 happy-dom（shim），
 * 不经过 `@oas-ui/core` 主入口——它求值 `class extends HTMLElement`，需要全局
 * HTMLElement 已就位，故组件与 core 一律走首次 renderToString 内的动态 import（shim 先装好再装载）。
 */
import zhCN from '@oas-ui/i18n/zh-CN'
import en from '@oas-ui/i18n/en'
import type { Locale } from '@oas-ui/i18n'
// 服务端注册内置图标集：图标库 opt-in 后，组件动态图名需内置集在场才能渲染；
// 服务端（DSD 快照）与客户端全量入口保持一致——否则 <oas-icon name>/icon="check" 等快照为空。
import '@oas-ui/icons/register'
import { SSR_SNAPSHOT_VERSION } from '@oas-ui/core/ssr-version'
import { ensureShim, enterShimScope, exitShimScope } from './shim.js'

/**
 * 渲染器开放的白名单 tag。
 * 纯展示组件（render 只依赖 attributes）+ 数据组件（table/tree/select/transfer/toggle-group，
 * 数据走 JSON attribute 声明式通道、非虚拟模式同步渲染、快照可序列化数据行/选项）+ 测量组件闪动治理
 * 试点（affix/ellipsis/scroll-area：SSR 快照为未校正态，浏览器端 rAF 校正，属设计语义）+ 表单组件
 * 批次 1（DSD 白名单化：template/bind/hydrate 拆分，快照为骨架/已选值/关闭态下拉）+ 反馈组件批次 2
 * （可见态反馈组件 + 浮层组件，命令式组件 message/notification/toast/snackbar/loading-bar/confirm
 * 无初始 DOM 不纳入）+ 数据展示组件批次 3（纯展示组件直出快照；chart/code/equation 同步确定性渲染；
 * 动态组件快照为初始帧，动画客户端接管；virtual-list 快照为首屏窗口 + padding 占位）+
 * 导航布局组件批次 4（静态结构组件直出快照；浮层触发类面板默认关闭、快照为触发器骨架；
 * menu/menubar/navigation-menu/toolbar 可见菜单结构直出快照；layout 多 tag 组件走嵌套递归序列化）+
 * 白名单收尾批次 5（badge/button-group/icon/kbd/label/link/space/visually-hidden 纯展示组件直出完整
 * 快照；tooltip/popover 浮层触发类快照为触发器 slot 原样 + 关闭态气泡骨架；config-provider/app
 * 框架级容器快照为子树原样；theme-editor 开发工具组件 SSR 意义低，排除）+
 * SSR 白名单补位批次（scheduler/gantt/barcode 漏登记补齐：数据走 JSON attribute 声明式通道，
 * 同 calendar/kanban/table/qrcode 类，同步确定性渲染、无测量依赖）+
 * SSR 白名单补位批次 2（form 收尾 knob/questionnaire + conversation 五件 bubble/attachment/
 * message-scroller/marker/message-row + workbench 构件族 titlebar/statusbar/inspector/action-bar
 * 及各自子件，纯展示/骨架直出快照，全部组件有 hydrate() 真水合覆写）+
 * SSR 白名单收口九件（conversation message-actions/tool-call、form swatch/picker、
 * feedback pull-refresh/notice-bar、data image-group/swipe-cell、navigation index-bar：
 * 数据走 JSON attribute 声明式通道；定时器/手势/document 监听断开清理、重连恢复；
 * 测量只用于升级后校正，SSR 快照结构由属性决定。swatch-group 与 bottom-sheet 仍不纳入）+
 * map 线收尾（oas-map：geojson/values/insets 走 JSON attribute 声明式通道，同步确定性渲染；
 * drill/points 因函数字柄 / 元素引用属性维持 NOT_SSR）+ commerce 与布局占位批次 14 件
 * （price/submit-bar/product-card/member-card/safe-area/status-bar + cart/goods-list/
 * order-list/order-card/category/ecard/logistics/goods-action：全部有 hydrate() 真水合覆写，
 * 内嵌 oas-price 的宿主声明 ssrNestedShadowTags 输出嵌套 DSD 价格快照）+ A 类收口 12 件
 * （交易 coupon/sku/filter/address/invoice/time-select/search-bar + 表单 matrix/rank/chips-input/
 * code-button + 展示 rolling-text：JSON attribute / 纯 attribute / slot 声明通道；coupon/filter
 * 只承诺关闭态直出、sku 只承诺 layout="embedded" 内嵌形态直出，portal 弹层 open 直出不纳入承诺；
 * time-select 显式 start-date 固定日期锚点、缺省按渲染端本地当天日期；rolling-text 快照为静止数字帧；
 * address/invoice 的 shadow 内 IDREF 前缀去自增化、address/invoice/matrix/search-bar/sku 原生表单初值
 * 经共享助手同步 value/checked/selected/textarea 文本内容属性使快照与升级后 DOM 一致）
 * + B 类收口 2 件（number-keyboard 渲染段按 isSsrRuntime 跳过洗牌直出自然序、客户端 update 正常洗牌；
 * page-loading SSR 段按 portal=off 语义原位直出 open 骨架、客户端可正常建 portal 会话）——
 * 至此 not-ssr.ts 原 A / B 类候选全部清零，剩余 NOT_SSR 为 C 类 50 项 + enhancement 1 项（共 51 项）。
 */
export const WHITELIST = [
  'oas-button',
  'oas-tag',
  'oas-tag-group',
  'oas-compact',
  'oas-empty',
  'oas-divider',
  'oas-text',
  'oas-title',
  'oas-paragraph',
  'oas-table',
  'oas-kanban',
  'oas-affix',
  'oas-ellipsis',
  'oas-scroll-area',
  'oas-tree',
  'oas-select',
  'oas-input',
  'oas-textarea',
  'oas-checkbox',
  'oas-checkbox-group',
  'oas-radio',
  'oas-radio-group',
  'oas-switch',
  'oas-slider',
  'oas-input-number',
  'oas-rate',
  'oas-auto-complete',
  'oas-combobox',
  'oas-cascader',
  'oas-tree-select',
  'oas-mentions',
  'oas-date-picker',
  'oas-time-picker',
  'oas-calendar',
  'oas-upload',
  'oas-transfer',
  'oas-color-picker',
  'oas-toggle-button',
  'oas-toggle-group',
  'oas-pin-input',
  'oas-dynamic-input',
  'oas-dynamic-tags',
  'oas-editable',
  'oas-form',
  'oas-form-item',
  'oas-form-list',
  'oas-array-table',
  'oas-alert',
  'oas-progress',
  'oas-spin',
  'oas-skeleton',
  'oas-skeleton-item',
  'oas-result',
  'oas-backdrop',
  'oas-modal',
  'oas-drawer',
  'oas-popconfirm',
  'oas-card',
  'oas-avatar',
  'oas-avatar-group',
  'oas-image',
  'oas-qrcode',
  'oas-watermark',
  'oas-collapse',
  'oas-collapse-item',
  'oas-collapsible',
  'oas-descriptions',
  'oas-descriptions-item',
  'oas-timeline',
  'oas-timeline-item',
  'oas-list',
  'oas-list-item',
  'oas-carousel',
  'oas-statistic',
  'oas-countdown',
  'oas-relative-time',
  'oas-chart',
  'oas-code',
  'oas-equation',
  'oas-log',
  'oas-masonry',
  'oas-comment',
  'oas-marquee',
  'oas-number-animation',
  'oas-gradient-text',
  'oas-aspect-ratio',
  'oas-virtual-list',
  'oas-json-viewer',
  'oas-diff-viewer',
  // —— DSD 批次 4：导航布局组件白名单化 ——
  'oas-tabs',
  'oas-tab-panel',
  'oas-bottom-navigation',
  'oas-pagination',
  'oas-steps',
  'oas-segmented',
  'oas-breadcrumb',
  'oas-anchor',
  'oas-back-top',
  'oas-menu',
  'oas-dropdown',
  'oas-context-menu',
  'oas-menubar',
  'oas-navigation-menu',
  'oas-toolbar',
  'oas-scope-bar',
  'oas-command',
  'oas-tour',
  'oas-hover-card',
  'oas-splitter',
  'oas-flex',
  'oas-page-header',
  'oas-float-button',
  'oas-speed-dial',
  'oas-layout',
  'oas-header',
  'oas-sider',
  'oas-content',
  'oas-footer',
  'oas-sidebar',
  'oas-container',
  'oas-grid',
  'oas-grid-item',
  // —— DSD 批次 5：白名单收尾（基础纯展示 + 浮层触发 + 框架级容器） ——
  'oas-badge',
  'oas-button-group',
  'oas-icon',
  'oas-kbd',
  'oas-label',
  'oas-link',
  'oas-space',
  'oas-visually-hidden',
  'oas-tooltip',
  'oas-popover',
  'oas-config-provider',
  'oas-app',
  // —— SSR 白名单补位：导航组件（app-bar 应用栏，可见结构直出） ——
  'oas-app-bar',
  // —— SSR 白名单补位：stepper 步骤面板（v2.3.2 遗留的「DSD 白名单后续批次」补位） ——
  'oas-stepper',
  'oas-stepper-panel',
  // —— SSR 白名单补位：highlight 文本命中高亮（同步确定性渲染，纯展示直出） ——
  'oas-highlight',
  // —— SSR 白名单补位：scheduler/gantt/barcode 漏登记补齐（数据走 JSON attribute 声明式通道，同 calendar/kanban/table/qrcode 类） ——
  'oas-scheduler',
  'oas-gantt',
  'oas-barcode',
  // —— SSR 白名单补位：resource 资源负载/泳道视图（数据走 JSON attribute 声明式通道，同 gantt/scheduler 类） ——
  'oas-resource',
  // —— SSR 白名单补位批次 2：form 收尾（knob/questionnaire）+ conversation 五件 + workbench 构件族
  //    （titlebar/statusbar/inspector/action-bar 全部 tag；浮层与输入交互默认关闭/空态直出骨架） ——
  'oas-knob',
  'oas-questionnaire',
  'oas-schema-form',
  'oas-bubble',
  'oas-attachment',
  'oas-attachment-group',
  'oas-citation',
  'oas-message-scroller',
  'oas-marker',
  'oas-message-row',
  'oas-prompt-input',
  'oas-titlebar',
  'oas-traffic-lights',
  'oas-statusbar',
  'oas-statusbar-item',
  'oas-inspector',
  'oas-inspector-tabs',
  'oas-inspector-section',
  'oas-inspector-row',
  'oas-action-bar',
  'oas-action-bar-button',
  'oas-action-bar-well',
  'oas-statistic-well',
  'oas-task-progress-well',
  'oas-transport-well',
  'oas-music-well',
  // —— workbench 悬浮面板（非模态工具窗；close 态 display:none 直出，open 态属性决定位置） ——
  'oas-floating-panel',
  // —— SSR 白名单收口：移动端/会话剩余 standalone 九件（swatch-group / bottom-sheet 仍不纳入） ——
  'oas-message-actions',
  'oas-tool-call',
  'oas-swatch',
  'oas-picker',
  'oas-pull-refresh',
  'oas-notice-bar',
  'oas-image-group',
  'oas-swipe-cell',
  'oas-index-bar',
  // —— SSR map 线收尾：数据地图 choropleth（geojson/values/insets 走 JSON attribute 声明式通道，
  //    同步确定性渲染、无测量/rAF 依赖；RO 只用于升级后按真实容器宽校正，SSR 段不挂） ——
  'oas-map',
  // —— SSR commerce 12 件 + layout 占位 2 件（纯 attribute / JSON attribute 通道，全部补齐 hydrate 真水合） ——
  'oas-price',
  'oas-submit-bar',
  'oas-product-card',
  'oas-member-card',
  'oas-safe-area',
  'oas-status-bar',
  'oas-cart',
  'oas-goods-list',
  'oas-order-list',
  'oas-order-card',
  'oas-category',
  'oas-ecard',
  'oas-logistics',
  'oas-goods-action',
  // —— SSR A 类收口 12 件（交易/表单/工具：coupon/sku/filter 关闭态与内嵌形态承诺，其余属性/JSON/slot 直出） ——
  'oas-coupon',
  'oas-sku',
  'oas-filter',
  'oas-address',
  'oas-invoice',
  'oas-time-select',
  'oas-matrix',
  'oas-rank',
  'oas-chips-input',
  'oas-code-button',
  'oas-search-bar',
  'oas-rolling-text',
  'oas-number-keyboard',
  'oas-page-loading',
] as const

export type WhiteListTag = (typeof WHITELIST)[number]

/** 白名单 tag 查找集（O(1)；renderToString 入参校验与 ensureNestedTags 扫描共用） */
const WHITELIST_SET: ReadonlySet<string> = new Set<string>(WHITELIST)

/**
 * 内置语言包名（与 `@oas-ui/i18n` 的 `LocaleName` 一致）。
 * 显式传入时渲染器按需装载对应语言包并注册到 i18n registry；
 * 未列出的名字视为「未注册 locale」：devWarn 一次并回退内置 `en`（见 renderToString 文档）。
 */
export type RenderLocale =
  | 'zh-CN'
  | 'zh-Hant'
  | 'en'
  | 'ja'
  | 'ko'
  | 'de'
  | 'fr'
  | 'es'
  | 'pt'
  | 'pt-BR'
  | 'ru'
  | 'ar'
  | 'hi'
  | 'th'
  | 'uk'
  | 'he'
  | 'fa'

export interface RenderToStringOptions {
  /**
   * 内置文案语言，或宿主已通过 `registerLocale()` 注册的自定义 locale 名。
   * 显式传入只影响本次调用及嵌套子树；不传则沿用当前全局 locale（默认 zh-CN）。
   *
   * 类型为 `RenderLocale | (string & {})`：内置语言名保留字面量补全，同时允许任意自定义 locale 名
   * （不强制 `as` 断言）。自定义语言包建议在**首次 `renderToString` 之后**再 `registerLocale()`
   * （首次渲染即装好 DOM shim 与 registry；`@oas-ui/i18n` 主入口本身裸 Node 安全，可直接
   * import 与 `registerLocale()`，需要 DOM 环境的是 `@oas-ui/core` / `@oas-ui/ui` 主入口）；
   * 未注册的名字仍会 devWarn 一次并回退内置 `en`。
   */
  locale?: RenderLocale | (string & {})
}

/** 内置语言包的装载器：zh-CN / en 静态引入（默认路径），其余按需动态引入。 */
const LOCALE_LOADERS: Record<RenderLocale, () => Promise<{ default: Locale }>> = {
  'zh-CN': async () => ({ default: zhCN }),
  'zh-Hant': () => import('@oas-ui/i18n/zh-Hant'),
  en: async () => ({ default: en }),
  ja: () => import('@oas-ui/i18n/ja'),
  ko: () => import('@oas-ui/i18n/ko'),
  de: () => import('@oas-ui/i18n/de'),
  fr: () => import('@oas-ui/i18n/fr'),
  es: () => import('@oas-ui/i18n/es'),
  pt: () => import('@oas-ui/i18n/pt-BR'), // 兼容别名：历史 pt 文案即巴西葡语
  'pt-BR': () => import('@oas-ui/i18n/pt-BR'),
  ru: () => import('@oas-ui/i18n/ru'),
  ar: () => import('@oas-ui/i18n/ar'),
  hi: () => import('@oas-ui/i18n/hi'),
  th: () => import('@oas-ui/i18n/th'),
  uk: () => import('@oas-ui/i18n/uk'),
  he: () => import('@oas-ui/i18n/he'),
  fa: () => import('@oas-ui/i18n/fa'),
}

const RENDER_LOCALES = Object.keys(LOCALE_LOADERS) as RenderLocale[]

function isRenderLocale(value: string): value is RenderLocale {
  return (RENDER_LOCALES as readonly string[]).includes(value)
}

/**
 * SSR（DSD）快照格式版本：嵌入每个快照 shadow 内容最前的 `data-oas-ssr-v`。
 * 单一真相源在 `@oas-ui/core/ssr-version`（零 DOM 依赖、裸 Node 安全的纯常量模块），
 * core 客户端水合闸门（oas-element）与服务端指纹共同引用它——两处不可能漂移
 * （`src/index.test.ts` 仍有三方相等断言兜底）；快照语义/结构变更时递增该常量。
 *
 * 导出给宿主构造 SSR 片段缓存键（避免硬编码字面量），读取本常量不安装 DOM shim、裸 Node 安全：
 * 本模块对 `@oas-ui/core` 的静态依赖仅限该纯常量子路径，不经过求值 `class extends HTMLElement`
 * 的 core 主入口。注意：本常量仅标识快照格式版本；跨部署持久缓存（Redis / CDN / KV）还须以
 * 宿主构建 ID 或 `@oas-ui/ui` 版本作命名空间——组件 patch/minor 升级不改变格式版本，
 * 但可能改变渲染输出。
 */
export { SSR_SNAPSHOT_VERSION }
/**
 * 生成真水合指纹 meta：嵌入 DSD 快照 shadow 内容最前面（style 之前）。
 * meta 元素在 shadow 内无副作用（UA 样式 display:none，不影响布局），
 * 组件 upgrade 时基类据 `data-oas-ssr` 值判定快照归属 tag，命中则跳过 shadow 重建接管。
 */
function fingerprintFor(tag: string): string {
  return `<meta data-oas-ssr="${tag}" data-oas-ssr-v="${SSR_SNAPSHOT_VERSION}">`
}

/**
 * 白名单 tag → 组件目录入口映射（经 @oas-ui/ui exports 的 `./*` 通配可达：
 * `@oas-ui/ui/basic/button` → `dist/basic/button/index.js`，vitest 走 alias 到 src 目录 index.ts）。
 * typography 三兄弟共用 `basic/typography` 目录，checkbox/radio 各含单控件与 group 两个 tag，
 * 装载一次即注册全部相关 tag。
 */
const TAG_ENTRY: Record<WhiteListTag, string> = {
  'oas-button': '@oas-ui/ui/basic/button',
  'oas-tag': '@oas-ui/ui/basic/tag',
  // tag-group 与 tag 同目录，装载一次注册两个 tag
  'oas-tag-group': '@oas-ui/ui/basic/tag',
  // compact 与 space 同目录，装载一次注册两个 tag
  'oas-compact': '@oas-ui/ui/basic/space',
  'oas-empty': '@oas-ui/ui/feedback/empty',
  'oas-divider': '@oas-ui/ui/basic/divider',
  'oas-text': '@oas-ui/ui/basic/typography',
  'oas-title': '@oas-ui/ui/basic/typography',
  'oas-paragraph': '@oas-ui/ui/basic/typography',
  'oas-table': '@oas-ui/ui/data/table',
  'oas-kanban': '@oas-ui/ui/data/kanban',
  'oas-affix': '@oas-ui/ui/navigation/affix',
  'oas-ellipsis': '@oas-ui/ui/data/ellipsis',
  'oas-scroll-area': '@oas-ui/ui/layout/scroll-area',
  'oas-tree': '@oas-ui/ui/data/tree',
  'oas-select': '@oas-ui/ui/form/select',
  'oas-input': '@oas-ui/ui/form/input',
  'oas-textarea': '@oas-ui/ui/form/textarea',
  'oas-checkbox': '@oas-ui/ui/form/checkbox',
  'oas-checkbox-group': '@oas-ui/ui/form/checkbox',
  'oas-radio': '@oas-ui/ui/form/radio',
  'oas-radio-group': '@oas-ui/ui/form/radio',
  'oas-switch': '@oas-ui/ui/form/switch',
  'oas-slider': '@oas-ui/ui/form/slider',
  'oas-input-number': '@oas-ui/ui/form/input-number',
  'oas-rate': '@oas-ui/ui/form/rate',
  'oas-auto-complete': '@oas-ui/ui/form/auto-complete',
  'oas-combobox': '@oas-ui/ui/form/combobox',
  'oas-cascader': '@oas-ui/ui/form/cascader',
  'oas-tree-select': '@oas-ui/ui/form/tree-select',
  'oas-mentions': '@oas-ui/ui/form/mentions',
  'oas-date-picker': '@oas-ui/ui/form/date-picker',
  'oas-time-picker': '@oas-ui/ui/form/time-picker',
  'oas-calendar': '@oas-ui/ui/form/calendar',
  'oas-upload': '@oas-ui/ui/form/upload',
  'oas-transfer': '@oas-ui/ui/form/transfer',
  'oas-color-picker': '@oas-ui/ui/form/color-picker',
  'oas-toggle-button': '@oas-ui/ui/form/toggle-button',
  'oas-toggle-group': '@oas-ui/ui/form/toggle-group',
  'oas-pin-input': '@oas-ui/ui/form/pin-input',
  'oas-dynamic-input': '@oas-ui/ui/form/dynamic-input',
  'oas-dynamic-tags': '@oas-ui/ui/form/dynamic-tags',
  'oas-editable': '@oas-ui/ui/form/editable',
  'oas-form': '@oas-ui/ui/form/form',
  'oas-form-item': '@oas-ui/ui/form/form-item',
  'oas-form-list': '@oas-ui/ui/form/form-list',
  'oas-array-table': '@oas-ui/ui/form/array-table',
  'oas-alert': '@oas-ui/ui/feedback/alert',
  'oas-progress': '@oas-ui/ui/feedback/progress',
  'oas-spin': '@oas-ui/ui/feedback/spin',
  'oas-skeleton': '@oas-ui/ui/feedback/skeleton',
  'oas-skeleton-item': '@oas-ui/ui/feedback/skeleton',
  'oas-result': '@oas-ui/ui/feedback/result',
  'oas-backdrop': '@oas-ui/ui/feedback/backdrop',
  'oas-modal': '@oas-ui/ui/feedback/modal',
  'oas-drawer': '@oas-ui/ui/feedback/drawer',
  'oas-popconfirm': '@oas-ui/ui/feedback/popconfirm',
  'oas-card': '@oas-ui/ui/data/card',
  'oas-avatar': '@oas-ui/ui/data/avatar',
  'oas-avatar-group': '@oas-ui/ui/data/avatar-group',
  'oas-image': '@oas-ui/ui/data/image',
  'oas-qrcode': '@oas-ui/ui/data/qrcode',
  'oas-watermark': '@oas-ui/ui/data/watermark',
  'oas-collapse': '@oas-ui/ui/data/collapse',
  'oas-collapse-item': '@oas-ui/ui/data/collapse',
  'oas-collapsible': '@oas-ui/ui/data/collapsible',
  'oas-descriptions': '@oas-ui/ui/data/descriptions',
  'oas-descriptions-item': '@oas-ui/ui/data/descriptions',
  'oas-timeline': '@oas-ui/ui/data/timeline',
  'oas-timeline-item': '@oas-ui/ui/data/timeline',
  'oas-list': '@oas-ui/ui/data/list',
  'oas-list-item': '@oas-ui/ui/data/list',
  'oas-carousel': '@oas-ui/ui/data/carousel',
  'oas-statistic': '@oas-ui/ui/data/statistic',
  'oas-countdown': '@oas-ui/ui/data/countdown',
  'oas-relative-time': '@oas-ui/ui/data/relative-time',
  'oas-chart': '@oas-ui/ui/data/chart',
  'oas-code': '@oas-ui/ui/data/code',
  'oas-equation': '@oas-ui/ui/data/equation',
  'oas-log': '@oas-ui/ui/data/log',
  'oas-masonry': '@oas-ui/ui/layout/masonry',
  'oas-comment': '@oas-ui/ui/data/comment',
  'oas-marquee': '@oas-ui/ui/data/marquee',
  'oas-number-animation': '@oas-ui/ui/data/number-animation',
  'oas-gradient-text': '@oas-ui/ui/data/gradient-text',
  'oas-aspect-ratio': '@oas-ui/ui/layout/aspect-ratio',
  'oas-virtual-list': '@oas-ui/ui/data/virtual-list',
  'oas-json-viewer': '@oas-ui/ui/data/json-viewer',
  'oas-diff-viewer': '@oas-ui/ui/data/diff-viewer',
  // —— DSD 批次 4：导航布局组件（layout 多 tag 目录一次装载注册全部） ——
  'oas-tabs': '@oas-ui/ui/navigation/tabs',
  'oas-tab-panel': '@oas-ui/ui/navigation/tabs',
  'oas-bottom-navigation': '@oas-ui/ui/navigation/bottom-navigation',
  'oas-pagination': '@oas-ui/ui/navigation/pagination',
  'oas-steps': '@oas-ui/ui/navigation/steps',
  'oas-segmented': '@oas-ui/ui/form/segmented',
  'oas-breadcrumb': '@oas-ui/ui/navigation/breadcrumb',
  'oas-anchor': '@oas-ui/ui/navigation/anchor',
  'oas-back-top': '@oas-ui/ui/navigation/back-top',
  'oas-menu': '@oas-ui/ui/navigation/menu',
  'oas-dropdown': '@oas-ui/ui/navigation/dropdown',
  'oas-context-menu': '@oas-ui/ui/navigation/contextmenu',
  'oas-menubar': '@oas-ui/ui/navigation/menubar',
  'oas-navigation-menu': '@oas-ui/ui/navigation/navigation-menu',
  'oas-toolbar': '@oas-ui/ui/navigation/toolbar',
  'oas-scope-bar': '@oas-ui/ui/navigation/toolbar',
  'oas-command': '@oas-ui/ui/navigation/command',
  'oas-tour': '@oas-ui/ui/navigation/tour',
  'oas-hover-card': '@oas-ui/ui/feedback/hover-card',
  'oas-splitter': '@oas-ui/ui/layout/splitter',
  'oas-flex': '@oas-ui/ui/layout/flex',
  'oas-page-header': '@oas-ui/ui/navigation/page-header',
  'oas-float-button': '@oas-ui/ui/navigation/float-button',
  'oas-speed-dial': '@oas-ui/ui/navigation/speed-dial',
  'oas-layout': '@oas-ui/ui/layout/layout',
  'oas-header': '@oas-ui/ui/layout/layout',
  'oas-sider': '@oas-ui/ui/layout/layout',
  'oas-content': '@oas-ui/ui/layout/layout',
  'oas-footer': '@oas-ui/ui/layout/layout',
  'oas-sidebar': '@oas-ui/ui/layout/sidebar',
  'oas-container': '@oas-ui/ui/layout/container',
  'oas-grid': '@oas-ui/ui/layout/grid',
  'oas-grid-item': '@oas-ui/ui/layout/grid',
  // —— DSD 批次 5：白名单收尾 ——
  'oas-badge': '@oas-ui/ui/basic/badge',
  'oas-button-group': '@oas-ui/ui/basic/button-group',
  'oas-icon': '@oas-ui/ui/basic/icon',
  'oas-kbd': '@oas-ui/ui/basic/kbd',
  'oas-label': '@oas-ui/ui/basic/label',
  'oas-link': '@oas-ui/ui/basic/link',
  'oas-space': '@oas-ui/ui/basic/space',
  'oas-visually-hidden': '@oas-ui/ui/basic/visually-hidden',
  'oas-tooltip': '@oas-ui/ui/feedback/tooltip',
  'oas-popover': '@oas-ui/ui/feedback/popover',
  'oas-config-provider': '@oas-ui/ui/framework/config-provider',
  'oas-app': '@oas-ui/ui/framework/app',
  // —— SSR 白名单补位：导航组件（app-bar 可见结构直出） ——
  'oas-app-bar': '@oas-ui/ui/navigation/app-bar',
  // stepper 与 stepper-panel 同目录，装载一次注册两个 tag
  'oas-stepper': '@oas-ui/ui/navigation/stepper',
  'oas-stepper-panel': '@oas-ui/ui/navigation/stepper',
  // —— SSR 白名单补位：highlight 文本命中高亮 ——
  'oas-highlight': '@oas-ui/ui/data/highlight',
  // —— SSR 白名单补位：scheduler/gantt/barcode（漏登记补齐） ——
  'oas-scheduler': '@oas-ui/ui/data/scheduler',
  'oas-gantt': '@oas-ui/ui/data/gantt',
  'oas-barcode': '@oas-ui/ui/data/barcode',
  // —— SSR 白名单补位：resource 资源负载/泳道视图 ——
  'oas-resource': '@oas-ui/ui/data/resource',
  // —— SSR 白名单补位批次 2：form 收尾 + conversation 五件 + workbench 构件族 ——
  'oas-knob': '@oas-ui/ui/form/knob',
  'oas-questionnaire': '@oas-ui/ui/form/questionnaire',
  'oas-schema-form': '@oas-ui/ui/form/schema-form',
  'oas-bubble': '@oas-ui/ui/conversation/bubble',
  'oas-attachment': '@oas-ui/ui/conversation/attachment',
  'oas-attachment-group': '@oas-ui/ui/conversation/attachment',
  'oas-citation': '@oas-ui/ui/conversation/citation',
  'oas-message-scroller': '@oas-ui/ui/conversation/message-scroller',
  'oas-marker': '@oas-ui/ui/conversation/marker',
  'oas-message-row': '@oas-ui/ui/conversation/message-row',
  'oas-prompt-input': '@oas-ui/ui/conversation/prompt-input',
  'oas-titlebar': '@oas-ui/ui/workbench/titlebar',
  'oas-traffic-lights': '@oas-ui/ui/workbench/titlebar',
  // statusbar-item 与 statusbar 同目录，装载一次注册两个 tag
  'oas-statusbar': '@oas-ui/ui/workbench/statusbar',
  'oas-statusbar-item': '@oas-ui/ui/workbench/statusbar',
  // inspector 四 tag 同目录，装载一次注册全部
  'oas-inspector': '@oas-ui/ui/workbench/inspector',
  'oas-inspector-tabs': '@oas-ui/ui/workbench/inspector',
  'oas-inspector-section': '@oas-ui/ui/workbench/inspector',
  'oas-inspector-row': '@oas-ui/ui/workbench/inspector',
  // action-bar 七 tag 同目录，装载一次注册全部
  'oas-action-bar': '@oas-ui/ui/workbench/action-bar',
  'oas-action-bar-button': '@oas-ui/ui/workbench/action-bar',
  'oas-action-bar-well': '@oas-ui/ui/workbench/action-bar',
  'oas-statistic-well': '@oas-ui/ui/workbench/action-bar',
  'oas-task-progress-well': '@oas-ui/ui/workbench/action-bar',
  'oas-transport-well': '@oas-ui/ui/workbench/action-bar',
  'oas-music-well': '@oas-ui/ui/workbench/action-bar',
  'oas-floating-panel': '@oas-ui/ui/workbench/floating-panel',
  // —— SSR 白名单收口：conversation / form / feedback / data / navigation 九件 ——
  'oas-message-actions': '@oas-ui/ui/conversation/message-actions',
  'oas-tool-call': '@oas-ui/ui/conversation/tool-call',
  // swatch 与 swatch-group 同目录；group 仍不纳入白名单（仅随目录注册）
  'oas-swatch': '@oas-ui/ui/form/swatch',
  'oas-picker': '@oas-ui/ui/form/picker',
  'oas-pull-refresh': '@oas-ui/ui/feedback/pull-refresh',
  'oas-notice-bar': '@oas-ui/ui/feedback/notice-bar',
  'oas-image-group': '@oas-ui/ui/data/image-group',
  'oas-swipe-cell': '@oas-ui/ui/data/swipe-cell',
  'oas-index-bar': '@oas-ui/ui/navigation/index-bar',
  // —— SSR map 线收尾：数据地图（与 drill/points 同目录，装载 index 只注册 oas-map 本体） ——
  'oas-map': '@oas-ui/ui/data/map',
  // —— SSR commerce 12 件 + layout 占位 2 件（其中 5 个含内嵌 oas-price 的组件源码各自 import '../price/index.js'
  //    注册子件，渲染器再按各自 ssrNestedShadowTags 把其 shadow 输出为嵌套 DSD） ——
  'oas-price': '@oas-ui/ui/commerce/price',
  'oas-submit-bar': '@oas-ui/ui/commerce/submit-bar',
  'oas-product-card': '@oas-ui/ui/commerce/product-card',
  'oas-member-card': '@oas-ui/ui/commerce/member-card',
  'oas-safe-area': '@oas-ui/ui/layout/safe-area',
  'oas-status-bar': '@oas-ui/ui/layout/status-bar',
  'oas-cart': '@oas-ui/ui/commerce/cart',
  'oas-goods-list': '@oas-ui/ui/commerce/goods-list',
  'oas-order-list': '@oas-ui/ui/commerce/order-list',
  'oas-order-card': '@oas-ui/ui/commerce/order-card',
  'oas-category': '@oas-ui/ui/commerce/category',
  'oas-ecard': '@oas-ui/ui/commerce/ecard',
  'oas-logistics': '@oas-ui/ui/commerce/logistics',
  'oas-goods-action': '@oas-ui/ui/commerce/goods-action',
  // —— SSR A 类收口 12 件（目录 index 各自注册本件 tag；sku 内嵌 oas-price 由 sku 源码 import price 注册） ——
  'oas-coupon': '@oas-ui/ui/commerce/coupon',
  'oas-sku': '@oas-ui/ui/commerce/sku',
  'oas-filter': '@oas-ui/ui/commerce/filter',
  'oas-address': '@oas-ui/ui/commerce/address',
  'oas-invoice': '@oas-ui/ui/commerce/invoice',
  'oas-time-select': '@oas-ui/ui/commerce/time-select',
  'oas-matrix': '@oas-ui/ui/form/matrix',
  'oas-rank': '@oas-ui/ui/form/rank',
  'oas-chips-input': '@oas-ui/ui/form/chips-input',
  'oas-code-button': '@oas-ui/ui/form/code-button',
  'oas-search-bar': '@oas-ui/ui/commerce/search-bar',
  'oas-rolling-text': '@oas-ui/ui/data/rolling-text',
  // —— SSR B 类收口 2 件（number-keyboard 按 isSsrRuntime 跳过洗牌自然序；page-loading 由 portal 拒挂守卫原位直出） ——
  'oas-number-keyboard': '@oas-ui/ui/form/number-keyboard',
  'oas-page-loading': '@oas-ui/ui/feedback/page-loading',
}

/** 已装载的组件目录 import promise（按 tag 缓存；Node ESM 模块缓存兜底去重）。 */
const tagLoaded = new Map<string, Promise<void>>()

/**
 * 装载单个白名单 tag 对应的组件目录（index.ts 的 define 副作用注册到 shim 的 customElements）。幂等。
 */
function ensureTag(tag: string): Promise<void> {
  const cached = tagLoaded.get(tag)
  if (cached) return cached
  const spec = TAG_ENTRY[tag as WhiteListTag]
  if (!spec) {
    // 防御性兜底：renderToString 已按 WHITELIST 校验，正常不可达
    throw new Error(`[oas-ui/ssr] 未知白名单 tag「${tag}」：无对应组件目录映射`)
  }
  // 必须先装 shim：组件类求值需要全局 HTMLElement/customElements 已就位
  ensureShim()
  const loading = import(spec)
    .then(() => undefined)
    .catch((e) => {
      // 装载失败不缓存 rejected promise：失败后重置，后续请求可重试
      // （对齐 ensureI18nReady / ensureLocalePack 口径；否则首次装载失败会让该 tag
      // 在本进程内永久失败）
      if (tagLoaded.get(tag) === loading) tagLoaded.delete(tag)
      throw e
    })
  tagLoaded.set(tag, loading)
  return loading
}

let i18nReady: Promise<typeof import('@oas-ui/i18n')> | null = null

/**
 * 单一 i18n registry ready Promise：首次显式 locale 渲染时装载 i18n registry，
 * 之后所有并发请求共享这一份 Promise——不再有第二条冷加载路径。幂等。
 *
 * 注意：这里只装载 registry，不 setLocale——显式 locale 走本次调用的临时 provider，
 * 不动全局 locale、渲染段不触发 locale/translator 广播（唯一的广播副作用是首次
 * import 触发的一次性 syncTranslator 装载；旧行为里唯一的 setLocale 全局切换
 * 已从渲染器移除，宿主侧的全局 setLocale 语义不受影响）。
 */
function ensureI18nReady(): Promise<typeof import('@oas-ui/i18n')> {
  if (!i18nReady) {
    // 防御性先装 shim：@oas-ui/i18n 主入口本身裸 Node 安全（registry 仅依赖 core/translator），
    // 但其依赖图可能演进，且显式 locale 路径后续必动态 import core——shim 先就位不依赖装载顺序假设
    ensureShim()
    i18nReady = import('@oas-ui/i18n').catch((e) => {
      // 装载失败不缓存 rejected ready Promise：失败后重置，后续请求可重试（对齐旧 ensureI18n 语义）
      i18nReady = null
      throw e
    })
  }
  return i18nReady
}

/** 已注册到 i18n registry 的内置语言包（按 locale 名缓存装载 Promise，失败不缓存）。 */
const localeReady = new Map<RenderLocale, Promise<void>>()

/**
 * 按需装载并注册内置语言包（幂等；并发请求共享同一 Promise）。
 * zh-CN / en 走静态导入，其余内置语言包走动态 import——不用到就不进模块图。
 */
function ensureLocalePack(locale: RenderLocale): Promise<void> {
  const cached = localeReady.get(locale)
  if (cached) return cached
  const loading = (async () => {
    const api = await ensureI18nReady()
    // registered-first（与 i18n loadLocale 契约一致）：宿主已注册同名/同 canonical 的自定义包时
    // 不覆盖它。zh-CN 例外——默认 registry 可能只注册了切片，SSR 需要整包补全。
    if (locale !== 'zh-CN') {
      const { getLocaleTranslator } = await import('@oas-ui/core')
      if (getLocaleTranslator(locale)) return
    }
    const pack = await LOCALE_LOADERS[locale]()
    // loader 等待期间宿主可能已注册自定义包：resolve 后再做一次 registered-first 检查，
    // 且检查与 registerLocale 之间不能再有 await（避免新的竞态窗口）。
    if (locale !== 'zh-CN') {
      const { getLocaleTranslator } = await import('@oas-ui/core')
      if (getLocaleTranslator(locale)) return
    }
    api.registerLocale(pack.default)
  })().catch((error) => {
    localeReady.delete(locale)
    throw error
  })
  localeReady.set(locale, loading)
  return loading
}

/** 已告警过的未知 locale（逐进程去重，避免逐请求刷屏）。 */
const warnedLocales = new Set<string>()

/**
 * 解析显式 locale：
 * - 内置语言名 → 按需装载语言包后原样使用；
 * - 宿主已 `registerLocale()` 的自定义 locale → 按名交给临时 config-provider（旧行为保留）；
 * - 其余 → devWarn 一次并回退内置 `en`（确定性回退，不借用可能变化的全局 locale）。
 *
 * @returns 实际写入临时 `<oas-config-provider locale>` 的名字
 */
async function resolveRenderLocale(locale: string): Promise<string> {
  // 与 i18n registry 使用同一套 BCP 47 归一/别名（zh-TW → zh-Hant、pt → pt-BR、en_US → en）
  const { canonicalizeLocale } = await import('@oas-ui/i18n/registry')
  const canonical = canonicalizeLocale(locale)
  if (isRenderLocale(canonical)) {
    await ensureLocalePack(canonical)
    return canonical
  }
  await ensureI18nReady()
  // core 的动态 import 在 shim 之后：core 主入口求值 `class extends HTMLElement`
  // （@oas-ui/i18n 主入口本身裸 Node 安全，其 registry 仅依赖 core/translator）
  const { getLocaleTranslator } = await import('@oas-ui/core')
  if (getLocaleTranslator(canonical)) return canonical
  if (!warnedLocales.has(locale)) {
    warnedLocales.add(locale)
    devWarn(
      `[oas-ui/ssr] 未注册的 locale「${locale}」${canonical !== locale ? `（归一为「${canonical}」）` : ''}：已回退内置 en。可用内置语言：${RENDER_LOCALES.join(' / ')}；` +
        '自定义 locale 请先调用 @oas-ui/i18n 的 registerLocale() 注册。',
    )
  }
  await ensureLocalePack('en')
  return 'en'
}

/**
 * dev 告警通道（本包自包含实现，避免静态依赖 ui 源码）：生产 `NODE_ENV === 'production'`
 * 时静默；裸 ESM / CDN 无 process 时 catch 兜底为 false 照常告警。
 */
const IS_PROD: boolean = (() => {
  try {
    return process.env.NODE_ENV === 'production'
  } catch {
    return false
  }
})()

function devWarn(message: string): void {
  if (IS_PROD) return
  if ((globalThis as { __OAS_DEV_WARN_OFF__?: boolean }).__OAS_DEV_WARN_OFF__) return
  console.warn(message)
}

/**
 * 渲染白名单组件为含 DSD 快照的宿主 HTML 字符串。
 *
 * @param tag 白名单组件标签（完整清单见 `WHITELIST` 与 `docs/ssr-matrix.md`），
 *   非白名单标签抛错
 * @param attrs 宿主 attributes（kebab-case 键），值在序列化时做 & " < > 完整 HTML 转义
 * @param slotHTML 注入 light DOM 的 HTML 片段（默认插槽内容）；内部已 upgrade 且 shadow 非空的
 *   子元素会被递归序列化为嵌套 DSD（shadowRoot innerHTML + 指纹 meta 包成 template 插到内容最前）；
 *   无 shadow / 未 upgrade 子元素保留普通标记。
 * @param opts 选项（locale 为内置语言名或已注册的自定义 locale 名；未注册时 devWarn 并回退 en）
 */
export async function renderToString(
  tag: string,
  attrs: Record<string, string> = {},
  slotHTML = '',
  opts: RenderToStringOptions = {},
): Promise<string> {
  if (!WHITELIST_SET.has(tag)) {
    throw new Error(
      `[oas-ui/ssr] 非白名单 tag「${tag}」：renderToString 仅支持 ${WHITELIST.join('、')}。` +
        '非白名单组件并非全部只能客户端渲染：子组件标签由父组件承载渲染（嵌套在 light DOM 时按 shadow 非空规则递归序列化），' +
        '命令式与浏览器运行时专属组件不做服务端快照；oas-sidenav 支持 SSR（Light DOM 增强型，不走 DSD renderToString），' +
        '请改用 @oas-ui/ui/navigation/sidenav/render 的 renderSidenavHtml 与 renderSidenavStyleTag 服务端直出',
    )
  }

  // 全局 shim 仅在「动态装载（含 await import）+ 同步渲染临界区」在途期间挂到 globalThis：
  // 计数跨全部并发在途调用，未全部落定前不提前恢复（冷动态 import 求值仍需 HTMLElement/customElements）；
  // 归零后在 finally 恢复原描述符，使宿主原生 EventTarget 在随后的定时器回调里用原生 Event 派发。
  enterShimScope()
  try {
    await ensureTag(tag)
    // 嵌套序列化前置：ensureNestedTags 只主动预装载 slotHTML 里出现的 WHITELIST tag（否则不 upgrade、
    // 无 shadowRoot 可序列化）。非白名单 tag 不在此预装载，但若已被目录入口副作用 define（同目录兄弟子件），
    // 仍会在 innerHTML 解析挂载时 upgrade 并由 serializeLightDom 按「shadow 非空」规则包进嵌套 DSD。
    await ensureNestedTags(slotHTML)
    let effectiveLocale: string | null = null
    if (opts.locale) {
      // 内置语言包按需装载；未注册 locale 显式 devWarn 并回退 en（不静默借用全局 locale）
      effectiveLocale = await resolveRenderLocale(opts.locale)
      // 本次调用的临时 provider 依赖 config-provider 组件已注册（findConfigProvider 按 tag 名就近查找）
      await ensureTag('oas-config-provider')
    }

    // 显式 locale 路径（本轮改动语义）：locale 只影响本次请求及嵌套子树——在共享 document 内
    // 创建本次调用独立的临时 <oas-config-provider locale>，目标元素挂其下，组件 t() 就近读取
    // provider 的 locale 翻译器。渲染前后的准备（临时 provider 创建 / 装载）都在 await 之后完成，
    // 下面的临界区全程同步、无 await（create → 挂载 → render/update → 嵌套 DSD → 快照提取），
    // 且每个请求的临时 provider 相互独立，单线程下多请求交错调用互不串语言，无需全局 mutex。
    // 未传 locale 保持旧行为：沿用调用时全局 locale（i18n registry 的全局 translator），不建 provider。
    const { document } = ensureShim()
    let el: HTMLElement | null = null
    let provider: HTMLElement | null = null
    try {
      if (effectiveLocale) {
        provider = document.createElement('oas-config-provider')
        provider.setAttribute('locale', effectiveLocale)
      }
      el = document.createElement(tag)
      for (const [name, value] of Object.entries(attrs)) {
        el.setAttribute(name, value)
      }
      if (slotHTML) {
        el.innerHTML = slotHTML
      }

      // appendChild 触发 connectedCallback → render() + update()（与浏览器首帧行为一致）
      const host = document.body ?? document.documentElement
      // 目标必须挂在 provider 之下：t() 沿祖先链就近读取 locale 注入（含 slot 内嵌套子组件）
      host.appendChild(provider ?? el)
      if (provider) provider.appendChild(el)

      // 嵌套递归序列化：不再向 live DOM 插入 <template>（旧实现「shadowRoot.innerHTML →
      // 临时 template 的 innerHTML 重解析 → el.innerHTML 再序列化」三段式已移除），改由
      // serializeLightDom 在提取输出时单遍字符串直拼——每个子组件的 shadow 只序列化一次，
      // 输出与旧实现逐字节一致（浏览器解析该 HTML 时子组件由 HTML 解析器附加 shadow root）。

      // shadowRoot 序列化为 DSD template 内容；宿主标签手动序列化：
      // happy-dom 的属性序列化只转义 & 与 "，不转义 < / >（属性值内的 < 可逃逸出属性），
      // 故这里自行做完整转义，同时保留组件在宿主侧同步的属性（如 oas-tag 的 role/tabindex）。
      const shadowHtml = serializeHostShadowHtml(el)
      const attrsHtml: string[] = []
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes.item(i)
        if (!attr) continue
        attrsHtml.push(` ${attr.name}="${escapeAttr(attr.value)}"`)
      }
      const tagName = el.tagName.toLowerCase()
      // light DOM 用处理后的实时序列化结果（保留组件对 light DOM 的同步，如 tabs 给非激活
      // panel 加 hidden、checkbox-group 给子项同步 checked），而非原始 slotHTML 入参；
      // 序列化在字符串直拼时完成，不经「解析回 DOM」往返
      const lightHtml = serializeLightDom(el)
      // 前瞻：若基类未来启用 shadowrootdelegatesfocus / shadowrootclonable / shadowrootserializable
      // 等声明式 shadow 属性，此处模板属性、@oas-ui/ssr/polyfill 映射与 SSR_SNAPSHOT_VERSION 须三者同步递增
      return `<${tagName}${attrsHtml.join('')}><template shadowrootmode="open">${fingerprintFor(tagName)}${shadowHtml}</template>${lightHtml}</${tagName}>`
    } finally {
      // try/finally 清理本次调用的临时 DOM（含异常中断路径），绝不把 provider / 目标宿主留在共享 document
      el?.remove()
      provider?.remove()
    }
  } finally {
    exitShimScope()
  }
}

/**
 * 预装载 slotHTML 里出现的 WHITELIST tag（确保嵌套白名单子组件已 upgrade）。
 * 幂等：只调用 ensureTag（内部按 tag 缓存）；不在 WHITELIST 的 tag 此处不主动装载
 * （但可能已被先前装载的目录入口副作用注册——序列化层按 shadow 是否存在处理，见 serializeLightDom）。
 */
async function ensureNestedTags(slotHTML: string): Promise<void> {
  if (!slotHTML) return
  // 正则提取自定义元素 tag（含 '-' 的标签名），不建 DOM、无副作用
  const found = new Set<string>()
  for (const m of slotHTML.matchAll(/<\s*([a-z][a-z0-9-]*)/gi)) {
    const name = m[1]!.toLowerCase()
    if (name.includes('-') && WHITELIST_SET.has(name)) found.add(name)
  }
  for (const name of found) {
    await ensureTag(name)
  }
}

/**
 * 嵌套递归序列化（单遍字符串直拼）：遍历 el 的 light DOM，把 shadowRoot.innerHTML 非空的子元素
 * （由 serializeHostShadowHtml 返回非空串判定，不检查 WHITELIST_SET）包成
 * `<template shadowrootmode="open">…</template>`（含 fingerprintFor(childTag)）写进输出字符串——
 * 子元素 shadow 只序列化一次，不经临时 template 重解析往返。多层级嵌套递归覆盖。
 * 浏览器解析该 HTML 时由 HTML 解析器附加 shadow root；upgrade 时 tryHydrate 核对 tag/version 后调
 * hydrate()，未覆写 hydrate() 的子件基类默认返回 false，安全回退 render() 全量重建。
 *
 * 语义与旧 querySelectorAll('*') 方案一致：
 * - void 元素与 `<template>` 的 `children.length` 恒为 0，天然走原生 `outerHTML` 分支
 *   （happy-dom 序列化 template 元素时包含其 content，已探测验证）；
 * - `<template>` 不下钻 `.content`——模板内容里的子组件不注入嵌套 DSD，与旧实现
 *   「querySelectorAll('*') 不进入模板内容」的行为一致。
 */
let lightDomSerializer: XMLSerializer | null = null

/**
 * 元素标签名（带命名空间前缀时保留前缀）：SVG/MathML 命名空间内的 XML 风格标签（如
 * `<foo:bar>`）的 `prefix` 非空，序列化开/闭标签都须保留 `foo:`——只取 `localName` 会
 * 输出 `<bar></bar>`，输入输出不对称且破坏浏览器端命名空间语义。HTML 元素与 SVG 驼峰
 * 元素（foreignObject / linearGradient）`prefix` 恒为 null，返回小写/原大小写 localName，
 * 行为与既有实现一致。
 */
function qualifiedTagName(el: Element): string {
  return el.prefix ? `${el.prefix}:${el.localName}` : el.localName
}

/**
 * 取宿主开标签：由 el 自身属性表直拼（免 cloneNode——克隆已 upgrade 的自定义元素会执行
 * 其构造器，happy-dom 下 new 一个带 shadowRoot 的废弃实例，引入潜在的构造器全局副作用）。
 * 属性值仅转义 & 与 "——对齐 happy-dom HTML 属性序列化口径（仅转义 `&` 与 `"`，NBSP 原样保留）；
 * 根宿主开标签仍用既有 4 字符 `escapeAttr` 完整转义防 < / > 逃逸，两处口径不同属有意设计。
 */
function serializeOpenTag(el: Element): string {
  let attrs = ''
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes.item(i)
    if (!attr) continue
    attrs += ` ${attr.name}="${attr.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`
  }
  return `<${qualifiedTagName(el)}${attrs}>`
}

/**
 * 单遍序列化 light DOM 为字符串：
 * - 文本 / 注释节点走 XMLSerializer（happy-dom 的文本转义与 HTML 序列化同规范：& < > 与
 *   不换行空格，注释原样）；
 * - 已 upgrade 且 shadow 非空的子元素 → 开标签 + 嵌套 DSD（指纹 + shadow 内容）+ 递归
 *   序列化其 light DOM + 闭标签；
 * - 其余元素按有无子元素分别走原生 outerHTML 或「开标签 + 递归 + 闭标签」。
 */
function serializeLightDom(parent: Element): string {
  lightDomSerializer ??= new (ensureShim().window.XMLSerializer as unknown as new () => XMLSerializer)()
  const serializer = lightDomSerializer
  let out = ''
  for (const node of parent.childNodes) {
    if (node.nodeType !== 1) {
      out += serializer.serializeToString(node)
      continue
    }
    const child = node as Element
    // 复用宿主 shadow 序列化规则：未声明 ssrNestedShadowTags 的子组件等价于 innerHTML（逐字节不变）；
    // 已声明的子组件（如 light DOM 里的 oas-order-card）则连同其 shadow 内 oas-price 嵌套 DSD 一并输出
    const shadowHtml = serializeHostShadowHtml(child as HTMLElement)
    if (shadowHtml !== '') {
      const childTag = child.tagName.toLowerCase()
      const closeTag = `</${qualifiedTagName(child)}>`
      out += `${serializeOpenTag(child)}<template shadowrootmode="open">${fingerprintFor(childTag)}${shadowHtml}</template>${serializeLightDom(child)}${closeTag}`
    } else if (child.children.length === 0) {
      out += child.outerHTML
    } else {
      const closeTag = `</${qualifiedTagName(child)}>`
      out += `${serializeOpenTag(child)}${serializeLightDom(child)}${closeTag}`
    }
  }
  return out
}

/** 属性值 HTML 转义（& " < >），防止注入闭合引号/标签 */
function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * 宿主 shadow 内容序列化（单遍字符串直拼，不建 <template> 元素、不重解析）：
 * - 默认（组件未声明 `static ssrNestedShadowTags`）：直接返回 `shadowRoot.innerHTML`，
 *   与既有全部白名单组件的历史输出逐字节一致；
 * - 显式声明 `ssrNestedShadowTags` 的组件（如内嵌 `<oas-price>` 的结算栏/商品卡/购物车/
 *   商品列表/订单卡）：渲染器原生只序列化外层 shadow innerHTML，shadow 内嵌套自定义元素
 *   不会自动携带自身 shadow——这里把命中名单且已 upgrade 的子组件 shadow 一并包成
 *   嵌套 `<template shadowrootmode="open">`（含子组件自身指纹 meta），原生解析期 DSD
 *   与 polyfill 均可递归挂载；浏览器 upgrade 后父子各自按指纹走真水合，无 JS 时子组件
 *   文本完整可见、宿主几何不跳变。
 */
function serializeHostShadowHtml(el: HTMLElement): string {
  const shadow = el.shadowRoot
  if (!shadow) return ''
  const nestedTags = (el.constructor as { ssrNestedShadowTags?: readonly string[] }).ssrNestedShadowTags
  if (!nestedTags || nestedTags.length === 0) return shadow.innerHTML
  return serializeShadowChildren(shadow, new Set<string>(nestedTags))
}

function serializeShadowChildren(parent: ParentNode, nestedTags: ReadonlySet<string>): string {
  const serializer = (lightDomSerializer ??= new (
    ensureShim().window.XMLSerializer as unknown as new () => XMLSerializer
  )())
  let out = ''
  for (const node of Array.from(parent.childNodes)) {
    if (node.nodeType !== 1) {
      out += serializer.serializeToString(node)
      continue
    }
    const child = node as Element
    const tagName = child.tagName.toLowerCase()
    // <style> 内为 CSS 原文：走原生 outerHTML 序列化，不做文本节点 XML 转义
    if (tagName === 'style') {
      out += child.outerHTML
      continue
    }
    const closeTag = `</${qualifiedTagName(child)}>`
    const childShadow = (child as HTMLElement).shadowRoot
    if (nestedTags.has(tagName) && childShadow && childShadow.innerHTML !== '') {
      out += `${serializeOpenTag(child)}<template shadowrootmode="open">${fingerprintFor(tagName)}${childShadow.innerHTML}</template>${serializeLightDom(child)}${closeTag}`
    } else if (child.childNodes.length === 0) {
      out += child.outerHTML
    } else {
      out += `${serializeOpenTag(child)}${serializeShadowChildren(child, nestedTags)}${closeTag}`
    }
  }
  return out
}
