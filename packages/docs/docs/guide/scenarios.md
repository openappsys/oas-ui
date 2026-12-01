---
description: 按你要构建的场景反查该用哪些组件与配方——电商结算、大数据表格、表单录入、AI 对话、移动页面、可视化排期、导航框架、反馈浮层、主题国际化、SSR 集成、后台仪表盘、登录注册、日程预约、工单审批、搜索筛选、消息通知、文件上传、数据导入导出。
---

# 按场景找组件

组件分类菜单回答「X 是什么」，本页回答「我要做 Z，该用哪几件」。每个场景给出推荐组件与配套配方/指南；拿不准就先点场景，再按链接组装。

## 电商结算与购物车

购物车、结算、订单的完整链路。

- 组件：[cart 购物车](/components/cart)、[order-list 订单列表](/components/order-list)、[sku 规格选择](/components/sku)、[coupon 优惠券](/components/coupon)、[address 地址簿](/components/address)、[time-select 配送时段](/components/time-select)
- 配方/指南：[秒杀与限时抢购](/guide/flash-sale)、[领券中心](/guide/coupon-center)、[库存紧张提示](/guide/stock-alert)

## 商品详情与营销落地页

商品呈现、转化与活动氛围。

- 组件：[product-card 商品卡](/components/product-card)、[goods-list 商品列表](/components/goods-list)、[sku 规格选择](/components/sku)、[countdown 倒计时](/components/countdown)、[image 图片](/components/image)
- 配方/指南：[商品详情页骨架](/guide/product-detail)、[秒杀与限时抢购](/guide/flash-sale)、[库存紧张提示](/guide/stock-alert)

## 后台大数据表格

万行级以上数据的表格方案选型与配套能力。

- 组件：[table 表格](/components/table)（虚拟滚动 / windowed 服务端窗口 / infinite 无限加载 / render-chunk 时间切片）
- 配方/指南：[服务端窗口取数](/guide/windowed-data)、[数据获取配方](/guide/data-fetching)、[单元格右键菜单](/components/table#单元格右键菜单-oas-cell-context)、[table 插件机制](/components/table#插件机制-plugins-实例注入)

## 表单与数据录入

从简单录入到 schema 驱动的复杂表单。

- 组件：[form 表单](/components/form)（含 phone/email 内置校验规则）、[schema-form 模式表单](/components/schema-form)、[input 输入框](/components/input)（含信用卡格式化预设）、[select 选择器](/components/select)、[cascader 级联](/components/cascader)、[date-picker 日期选择](/components/date-picker)、[upload 上传](/components/upload)
- 配方/指南：[多维表格式记录编辑表单](/guide/recipes#多维表格式记录编辑表单)、[状态管理配方](/guide/state-management)

## 移动端页面

窄屏、触控与移动导航形态。

- 组件：[address 地址簿](/components/address)、[bottom-sheet 底部弹层](/components/bottom-sheet)、[drawer 抽屉](/components/drawer)、[list 列表](/components/list)、[pull-refresh 下拉刷新](/components/pull-refresh)
- 配方/指南：[Action Sheet 移动端动作菜单](/guide/recipes#action-sheet-移动端动作菜单)、[桌面地址表单](/guide/recipes#桌面地址表单)（桌面场景用配方，不用 address 组件）

## AI 对话界面

流式对话、提示输入与消息呈现。

- 组件：[prompt-input 提示输入](/components/prompt-input)、[message-scroller 消息滚动区](/components/message-scroller)、[bubble 气泡](/components/bubble)
- 配方/指南：[AI 会话接入](/guide/ai-chat)、[AI 会话配方（thinking 折叠 + 流式气泡 + 消息动作）](/guide/recipes#ai-会话-thinking-折叠块-流式气泡-消息动作)

## 数据可视化与项目排期

图表、甘特与资源调度。

- 组件：[chart 图表](/components/chart)、[gantt 甘特图](/components/gantt)、[scheduler 排程](/components/scheduler)
- 配方/指南：[资源管理示例](/guide/resource-management)、[多项目甘特树 + 资源项目优先级](/guide/recipes#多项目甘特树-资源项目优先级)、[表格内嵌图表 sparkline](/guide/recipes#表格内嵌图表-把-sparkline-放进单元格)

## 看板与记录管理

任务流转与多维记录视图。

- 组件：[kanban 看板](/components/kanban)、[card 卡片](/components/card)、[tag 标签](/components/tag)
- 配方/指南：[看板驱动任务流转](/guide/recipes#看板驱动任务流转)、[画册视图（按字段分组的卡片墙）](/guide/recipes#画册视图-按字段分组的卡片墙)、[日历视图（记录按日期铺格）](/guide/recipes#日历视图-记录按日期铺格)

## 导航与页面框架

应用骨架与导航组合。

- 组件：[sidebar 侧栏](/components/sidebar)、[menubar 菜单栏](/components/menubar)、[tabs 标签页](/components/tabs)、[breadcrumb 面包屑](/components/breadcrumb)、[titlebar 标题栏](/components/titlebar)、[page-header 页头](/components/page-header)
- 配方/指南：[导航形态组合](/guide/navigation-patterns)

## 反馈与浮层

操作反馈、确认与信息承载。

- 组件：[modal 对话框](/components/modal)、[drawer 抽屉](/components/drawer)、[message 全局提示](/components/message)、[notification 通知](/components/notification)、[popconfirm 气泡确认](/components/popconfirm)、[tooltip 文字提示](/components/tooltip)、[popover 气泡卡片](/components/popover)、[hover-card 悬浮卡片](/components/hover-card)

## 主题、皮肤与国际化

换肤、暗色、磨砂质感与 16 语言。

- 组件/能力：CSS 变量 token 全覆盖、light/dark 双主题、RTL 全组件逻辑方向化
- 配方/指南：[主题与自定义](/guide/theming)、[设计 Token](/guide/tokens)、[皮肤画廊](/guide/skins)、[磨砂玻璃画廊](/guide/glass)

## 管理后台仪表盘

数据总览、指标卡与趋势图。

- 组件：[card 卡片](/components/card)、[statistic 统计数值](/components/statistic)、[progress 进度条](/components/progress)、[chart 图表](/components/chart)、[badge 徽标](/components/badge)、[descriptions 描述列表](/components/descriptions)
- 配方/指南：[数据获取配方](/guide/data-fetching)、[状态管理配方](/guide/state-management)

## 登录注册与账号安全

表单校验、密码强度与验证码输入。

- 组件：[form 表单](/components/form)（内置 phone / email 校验规则）、[input 输入框](/components/input)、[password-strength 密码强度](/components/password-strength)、[pin-input 验证码输入](/components/pin-input)、[button 按钮](/components/button)、[result 结果页](/components/result)
- 配方/指南：[状态管理配方](/guide/state-management)、[无障碍](/guide/accessibility)

## 日程与预约

排期、日历与倒计时。

- 组件：[scheduler 日程](/components/scheduler)、[calendar 日历](/components/calendar)、[date-picker 日期选择](/components/date-picker)、[time-select 时间选择](/components/time-select)、[countdown 倒计时](/components/countdown)
- 配方/指南：[服务端窗口取数](/guide/windowed-data)、[日历视图配方](/guide/recipes#日历视图-记录按日期铺格)

## 工单与审批流

流转步骤、时间线与讨论。

- 组件：[steps 步骤条](/components/steps)、[timeline 时间线](/components/timeline)、[comment 评论](/components/comment)、[tag 标签](/components/tag)、[descriptions 描述列表](/components/descriptions)、[empty 空状态](/components/empty)
- 配方/指南：[状态管理配方](/guide/state-management)

## 搜索筛选与发现

关键词搜索、条件筛选与级联选择。

- 组件：[search-bar 搜索栏](/components/search-bar)、[filter 筛选](/components/filter)、[auto-complete 自动补全](/components/auto-complete)、[select 选择器](/components/select)、[cascader 级联选择](/components/cascader)
- 配方/指南：[数据获取配方](/guide/data-fetching)、[国家选择配方](/guide/recipes#国家选择-带国旗)

## 消息通知与触达

通知、消息与未读徽标。

- 组件：[notification 通知](/components/notification)、[message 消息](/components/message)、[badge 徽标](/components/badge)、[list 列表](/components/list)、[tabs 标签页](/components/tabs)
- 配方/指南：[状态管理配方](/guide/state-management)

## 文件上传与媒体

上传、附件与图片展示。

- 组件：[upload 上传](/components/upload)、[attachment 附件](/components/attachment)、[image 图片](/components/image)、[avatar 头像](/components/avatar)
- 配方/指南：[数据获取配方](/guide/data-fetching)

## 数据导入导出

表格数据的批量进出与结果反馈。

- 组件：[table 表格](/components/table)（内建 TSV/CSV 导入与导出）、[upload 上传](/components/upload)、[message 消息](/components/message)、[button 按钮](/components/button)
- 配方/指南：[数据导入（table/import）](/components/table#数据导入-table-import-helper-型-l3)、[二进制 Excel 导入配方](/components/table#二进制-excel-导入配方-sheetjs-宿主侧解析)

## SSR 与框架集成

服务端渲染与各框架接入。

- 组件/能力：DSD 快照直出 + 真水合、`@oas-ui/next` / `@oas-ui/nuxt` 适配层
- 配方/指南：[SSR 边界策略](/guide/ssr)（四种接法与适用边界）、[框架接入（React、Vue 等）](/guide/frameworks)、[快速开始](/guide/getting-started)

---

没找到你的场景？到 [recipes 场景方案](/guide/recipes) 看完整配方集，或提 issue 告诉我们缺什么。
