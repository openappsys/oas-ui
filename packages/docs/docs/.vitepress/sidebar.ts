import type { DefaultTheme } from 'vitepress'

/**
 * 组件导航单一数据源：中文/英文 sidebar 与总览页共用同一顺序。
 * 分组保留产品语义；组内按 URL slug 字母排序，新增组件后可稳定查找。
 *
 * 分组口径：**文档导航分组按「用户要做什么」划分（心智分组），与源码
 * `packages/ui/src/<族>/` 的工程分组独立演化**——源码目录为打包/依赖边界服务
 * （families 的 CDN 族包、体量预算按族计量），文档分组为检索服务，两者不必一一对应。
 * 特别注意源码 `overlay/`（curtain / drag / floating / share-sheet）与文档「浮层组件」
 * （tooltip / popover / hover-card / popconfirm / dropdown / context-menu 等带锚点的浮层原语）
 * 语义不同，勿按同名互推。
 */

/**
 * 组件分组侧栏（中文）。英文侧栏由 enComponentSidebar 派生：
 * 分组名走 enGroupNames 映射，条目名取组件英文名，链接加 /en 前缀。
 */
export const componentSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: '基础组件',
    collapsed: false,
    items: [
      { text: 'Badge 徽标', link: '/components/badge' },
      { text: 'Button 按钮', link: '/components/button' },
      { text: 'ButtonGroup 按钮组', link: '/components/button-group' },
      { text: 'Divider 分割线', link: '/components/divider' },
      { text: 'Icon 图标', link: '/components/icon' },
      { text: 'Kbd 键盘按键', link: '/components/kbd' },
      { text: 'Label 标签', link: '/components/label' },
      { text: 'Link 链接', link: '/components/link' },
      { text: 'Space 间距', link: '/components/space' },
      { text: 'Tag 标签', link: '/components/tag' },
      { text: 'Typography 排版', link: '/components/typography' },
      { text: 'VisuallyHidden 视觉隐藏', link: '/components/visually-hidden' },
    ],
  },
  {
    text: '布局组件',
    collapsed: false,
    items: [
      { text: 'AspectRatio 等比容器', link: '/components/aspect-ratio' },
      { text: 'Container 容器', link: '/components/container' },
      { text: 'Flex 弹性布局', link: '/components/flex' },
      { text: 'Grid 栅格', link: '/components/grid' },
      { text: 'Layout 布局', link: '/components/layout' },
      { text: 'Masonry 瀑布流', link: '/components/masonry' },
      { text: 'SafeArea 安全区占位', link: '/components/safe-area' },
      { text: 'ScrollArea 滚动区域', link: '/components/scroll-area' },
      { text: 'Sidebar 侧栏', link: '/components/sidebar' },
      { text: 'Splitter 分割面板', link: '/components/splitter' },
      { text: 'StatusBar 状态栏占位', link: '/components/status-bar' },
    ],
  },
  {
    // 录入：把值送进表单的控件（文本框 / 拾取器 / 文件类），按「用户在填什么」聚合，
    // 与「选中与调节」（在既有选项里选/调）分开——找开关不必再翻输入框。
    text: '录入组件',
    collapsed: true,
    items: [
      { text: 'AutoComplete 自动完成', link: '/components/auto-complete' },
      { text: 'Calendar 日历', link: '/components/calendar' },
      { text: 'Cascader 级联选择', link: '/components/cascader' },
      { text: 'ChipsInput 标签输入', link: '/components/chips-input' },
      { text: 'CodeButton 验证码按钮', link: '/components/code-button' },
      { text: 'Combobox 组合框', link: '/components/combobox' },
      { text: 'DatePicker 日期选择', link: '/components/date-picker' },
      { text: 'DynamicInput 动态列表', link: '/components/dynamic-input' },
      { text: 'Editable 就地编辑', link: '/components/editable' },
      { text: 'ImageCropper 图片裁剪', link: '/components/image-cropper' },
      { text: 'ImagePicker 图片选择', link: '/components/image-picker' },
      { text: 'Input 输入框', link: '/components/input' },
      { text: 'InputNumber 数字输入', link: '/components/input-number' },
      { text: 'Mentions 提及', link: '/components/mentions' },
      { text: 'NumberKeyboard 数字键盘', link: '/components/number-keyboard' },
      { text: 'PasswordStrength 密码强度', link: '/components/password-strength' },
      { text: 'Picker 滚轮选择器', link: '/components/picker' },
      { text: 'PinInput 验证码', link: '/components/pin-input' },
      { text: 'Select 选择器', link: '/components/select' },
      { text: 'Textarea 文本域', link: '/components/textarea' },
      { text: 'TimePicker 时间选择', link: '/components/time-picker' },
      { text: 'Transfer 穿梭框', link: '/components/transfer' },
      { text: 'TreeSelect 树选择', link: '/components/tree-select' },
      { text: 'Upload 上传', link: '/components/upload' },
    ],
  },
  {
    // 选中与调节：在既有选项集合里选择（勾选 / 单选 / 开关）或调节连续值（滑杆 / 旋钮 / 评分）。
    text: '选中与调节',
    collapsed: true,
    items: [
      { text: 'Checkbox 复选框', link: '/components/checkbox' },
      { text: 'ColorPicker 颜色选择器', link: '/components/color-picker' },
      { text: 'Knob 旋钮', link: '/components/knob' },
      { text: 'Radio 单选框', link: '/components/radio' },
      { text: 'Rank 排序题', link: '/components/rank' },
      { text: 'Rate 评分', link: '/components/rate' },
      { text: 'Segmented 分段器', link: '/components/segmented' },
      { text: 'Slider 滑块', link: '/components/slider' },
      { text: 'Swatch 色板', link: '/components/swatch' },
      { text: 'Switch 开关', link: '/components/switch' },
      { text: 'ToggleButton 切换按钮', link: '/components/toggle-button' },
      { text: 'ToggleGroup 切换组', link: '/components/toggle-group' },
    ],
  },
  {
    // 表单编排：组织多个字段的容器与流程件（校验 / 布局 / 步骤 / 声明式渲染）。
    // form-item / form-list 内嵌在 Form 页，不单独占条目。
    text: '表单编排',
    collapsed: true,
    items: [
      { text: 'DynamicTags 动态标签', link: '/components/dynamic-tags' },
      { text: 'Form 表单', link: '/components/form' },
      { text: 'Matrix 矩阵题', link: '/components/matrix' },
      { text: 'Questionnaire 多步问答', link: '/components/questionnaire' },
      { text: 'SchemaForm 声明式表单', link: '/components/schema-form' },
    ],
  },
  {
    // 浮层：需要锚点定位或临时覆盖的「层」。判据是交互形态（锚点/遮罩 + 一次性关闭），
    // 不是用途——所以从反馈与导航两侧收拢到一起，查浮层只翻一组。
    text: '浮层组件',
    collapsed: true,
    items: [
      { text: 'ContextMenu 右键菜单', link: '/components/context-menu' },
      { text: 'Dropdown 下拉菜单', link: '/components/dropdown' },
      { text: 'HoverCard 悬停卡片', link: '/components/hover-card' },
      { text: 'Popconfirm 气泡确认', link: '/components/popconfirm' },
      { text: 'Popover 气泡卡片', link: '/components/popover' },
      { text: 'Tooltip 文字提示', link: '/components/tooltip' },
    ],
  },
  {
    text: '反馈组件',
    collapsed: true,
    items: [
      { text: 'Alert 警告提示', link: '/components/alert' },
      { text: 'Backdrop 遮罩', link: '/components/backdrop' },
      { text: 'BottomSheet 底部抽屉', link: '/components/bottom-sheet' },
      { text: 'Confirm 确认框', link: '/components/confirm' },
      { text: 'Curtain 幕帘', link: '/components/curtain' },
      { text: 'Drag 自由拖拽', link: '/components/drag' },
      { text: 'Drawer 抽屉', link: '/components/drawer' },
      { text: 'Empty 空状态', link: '/components/empty' },
      { text: 'LoadingBar 顶部加载', link: '/components/loading-bar' },
      { text: 'Message 消息提示', link: '/components/message' },
      { text: 'Modal 对话框', link: '/components/modal' },
      { text: 'NoticeBar 通告栏', link: '/components/notice-bar' },
      { text: 'Notification 通知', link: '/components/notification' },
      { text: 'Offline 断网提示', link: '/components/offline' },
      { text: 'PageLoading 整页加载', link: '/components/page-loading' },
      { text: 'Progress 进度条', link: '/components/progress' },
      { text: 'PullRefresh 下拉刷新', link: '/components/pull-refresh' },
      { text: 'Result 结果页', link: '/components/result' },
      { text: 'ShareSheet 分享面板', link: '/components/share-sheet' },
      { text: 'Skeleton 骨架屏', link: '/components/skeleton' },
      { text: 'Snackbar 消息条', link: '/components/snackbar' },
      { text: 'Spin 加载中', link: '/components/spin' },
      { text: 'Toast 轻提示', link: '/components/toast' },
    ],
  },
  {
    text: '导航组件',
    collapsed: true,
    items: [
      { text: 'Affix 固钉', link: '/components/affix' },
      { text: 'Anchor 锚点', link: '/components/anchor' },
      { text: 'AppBar 应用栏', link: '/components/app-bar' },
      { text: 'BackTop 回到顶部', link: '/components/back-top' },
      { text: 'BottomNavigation 底部导航', link: '/components/bottom-navigation' },
      { text: 'Breadcrumb 面包屑', link: '/components/breadcrumb' },
      { text: 'Command 命令面板', link: '/components/command' },
      { text: 'FloatButton 悬浮按钮', link: '/components/float-button' },
      { text: 'IndexBar 索引栏', link: '/components/index-bar' },
      { text: 'Menu 菜单', link: '/components/menu' },
      { text: 'Menubar 应用菜单栏', link: '/components/menubar' },
      { text: 'NavigationMenu 多级导航', link: '/components/navigation-menu' },
      { text: 'PageHeader 页头', link: '/components/page-header' },
      { text: 'Pagination 分页', link: '/components/pagination' },
      { text: 'SpeedDial 悬浮动作', link: '/components/speed-dial' },
      { text: 'Stepper 步骤面板', link: '/components/stepper' },
      { text: 'Steps 步骤条', link: '/components/steps' },
      { text: 'Tabs 标签页', link: '/components/tabs' },
      { text: 'Toolbar 工具栏', link: '/components/toolbar' },
      { text: 'Tour 引导', link: '/components/tour' },
    ],
  },
  {
    text: '工作台构件',
    collapsed: true,
    items: [
      { text: 'ActionBar 操作栏', link: '/components/action-bar' },
      { text: 'FloatingPanel 悬浮面板', link: '/components/floating-panel' },
      { text: 'Inspector 属性检视面板', link: '/components/inspector' },
      { text: 'StatusBar 状态栏', link: '/components/statusbar' },
      { text: 'TitleBar 标题栏', link: '/components/titlebar' },
    ],
  },
  {
    text: '数据展示组件',
    collapsed: true,
    items: [
      { text: 'Avatar 头像', link: '/components/avatar' },
      { text: 'Barcode 条码', link: '/components/barcode' },
      { text: 'Barrage 弹幕', link: '/components/barrage' },
      { text: 'Card 卡片', link: '/components/card' },
      { text: 'Carousel 轮播', link: '/components/carousel' },
      { text: 'Chart 图表', link: '/components/chart' },
      { text: 'Code 代码块', link: '/components/code' },
      { text: 'Collapse 折叠面板', link: '/components/collapse' },
      { text: 'Collapsible 折叠面板', link: '/components/collapsible' },
      { text: 'Comment 评论', link: '/components/comment' },
      { text: 'Countdown 倒计时', link: '/components/countdown' },
      { text: 'Descriptions 描述列表', link: '/components/descriptions' },
      { text: 'DiffViewer 文本差异', link: '/components/diff-viewer' },
      { text: 'Ellipsis 文本省略', link: '/components/ellipsis' },
      { text: 'Equation 数学公式', link: '/components/equation' },
      { text: 'Gantt 甘特图', link: '/components/gantt' },
      { text: 'GradientText 渐变文字', link: '/components/gradient-text' },
      { text: 'Highlight 文本高亮', link: '/components/highlight' },
      { text: 'Image 图片', link: '/components/image' },
      { text: 'JSONViewer JSON 查看器', link: '/components/json-viewer' },
      { text: 'Kanban 看板', link: '/components/kanban' },
      { text: 'List 列表', link: '/components/list' },
      { text: 'Log 日志流', link: '/components/log' },
      { text: 'Marquee 跑马灯', link: '/components/marquee' },
      { text: 'NumberAnimation 数字滚动', link: '/components/number-animation' },
      { text: 'QRCode 二维码', link: '/components/qrcode' },
      { text: 'RelativeTime 相对时间', link: '/components/relative-time' },
      { text: 'Resource 资源负载', link: '/components/resource' },
      { text: 'RollingText 翻滚文本', link: '/components/rolling-text' },
      { text: 'Scanner 扫码器', link: '/components/scanner' },
      { text: 'Scheduler 日程调度', link: '/components/scheduler' },
      { text: 'Signature 签名板', link: '/components/signature' },
      { text: 'Statistic 统计数值', link: '/components/statistic' },
      { text: 'SwipeCell 滑动操作', link: '/components/swipe-cell' },
      { text: 'Table 表格', link: '/components/table' },
      { text: 'Timeline 时间线', link: '/components/timeline' },
      { text: 'Tree 树', link: '/components/tree' },
      { text: 'VirtualList 虚拟列表', link: '/components/virtual-list' },
      { text: 'Watermark 水印', link: '/components/watermark' },
    ],
  },
  {
    text: '电商组件',
    collapsed: true,
    items: [
      { text: 'Address 地址', link: '/components/address' },
      { text: 'Cart 购物车', link: '/components/cart' },
      { text: 'Category 分类', link: '/components/category' },
      { text: 'Coupon 优惠券', link: '/components/coupon' },
      { text: 'ECard 电子卡', link: '/components/ecard' },
      { text: 'Filter 筛选栏', link: '/components/filter' },
      { text: 'GoodsAction 商品导航', link: '/components/goods-action' },
      { text: 'GoodsList 商品列表容器', link: '/components/goods-list' },
      { text: 'Invoice 发票', link: '/components/invoice' },
      { text: 'Logistics 物流时间线', link: '/components/logistics' },
      { text: 'MemberCard 会员卡', link: '/components/member-card' },
      { text: 'OrderCard 订单卡片', link: '/components/order-card' },
      { text: 'OrderList 订单列表容器', link: '/components/order-list' },
      { text: 'Price 价格', link: '/components/price' },
      { text: 'ProductCard 商品卡片', link: '/components/product-card' },
      { text: 'SearchBar 搜索栏', link: '/components/search-bar' },
      { text: 'SKU 商品规格', link: '/components/sku' },
      { text: 'SubmitBar 结算栏', link: '/components/submit-bar' },
      { text: 'TimeSelect 配送时段', link: '/components/time-select' },
    ],
  },
  {
    text: '会话组件',
    collapsed: true,
    items: [
      { text: 'Attachment 附件', link: '/components/attachment' },
      { text: 'Bubble 气泡', link: '/components/bubble' },
      { text: 'Marker 会话标记', link: '/components/marker' },
      { text: 'MessageActions 消息操作', link: '/components/message-actions' },
      { text: 'MessageRow 消息行', link: '/components/message-row' },
      { text: 'MessageScroller 会话滚动容器', link: '/components/message-scroller' },
      { text: 'PromptInput 提示词输入', link: '/components/prompt-input' },
      { text: 'ToolCall 工具调用', link: '/components/tool-call' },
    ],
  },
  {
    text: '框架级容器',
    collapsed: true,
    items: [
      { text: 'App 消息上下文', link: '/components/app' },
      { text: 'ConfigProvider 全局配置', link: '/components/config-provider' },
      { text: 'ThemeEditor 主题编辑器', link: '/components/theme-editor' },
    ],
  },
]

const enGroupNames: Record<string, string> = {
  基础组件: 'Basic',
  布局组件: 'Layout',
  录入组件: 'Field',
  选中与调节: 'Choice & Adjustment',
  表单编排: 'Form Composition',
  浮层组件: 'Overlay',
  反馈组件: 'Feedback',
  导航组件: 'Navigation',
  工作台构件: 'Workbench',
  数据展示组件: 'Data Display',
  电商组件: 'Commerce',
  会话组件: 'Conversation',
  框架级容器: 'Framework Containers',
}

export const enComponentSidebar: DefaultTheme.SidebarItem[] = componentSidebar.map((group) => ({
  text: enGroupNames[group.text as string] ?? group.text,
  collapsed: group.collapsed,
  items: (group.items ?? []).map((item) => ({
    text: (item.text as string).split(' ')[0],
    link: `/en${item.link}`,
  })),
}))

/**
 * 非组件资源入口：动效（指向设计 Token 页的「动效」锚点）。
 *
 * - 刻意**不进 componentSidebar**：它不是组件，不参与组件总览与组件计数
 *   （总览页断言 `sections.length === componentSidebar.length` 依赖这一边界）。
 * - 中英页的标题锚点不同（中文 `#动效` / 英文 `#motion`），故两侧各给显式链接，
 *   不走 enComponentSidebar 的自动 `/en` 前缀派生（那会把中文锚点带进英文页）。
 */
export const motionNavItemZh: DefaultTheme.SidebarItem = {
  text: '动效（过渡 / 缓动 / 减弱动效）',
  link: '/guide/tokens#动效',
}

export const motionNavItemEn: DefaultTheme.SidebarItem = {
  text: 'Motion (transitions / easings / reduced motion)',
  link: '/en/guide/tokens#motion',
}
