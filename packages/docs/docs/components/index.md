---
description: OAS-UI 提供框架无关的 Web Components 组件，按用途划分为 13 个分组；本页逐组列出全部组件文档（组件总数随版本演进，以页面清单与侧栏为准）。点击组件名可查看完整文档与示例。
---

# 组件总览

OAS-UI 提供框架无关的 Web Components 组件，按用途划分为 13 个分组；本页逐组列出全部组件文档（组件总数随版本演进，以页面清单与侧栏为准）。点击组件名可查看完整文档与示例。

> **标识说明**：组件名后的 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span> 表示**移动端形态组件**——推荐移动端/H5 使用；桌面端可正常渲染，但通常有桌面替代件（详见[移动端适配](/guide/mobile)）。

## 基础组件

- [Badge 徽标](/components/badge) —— 数字/状态徽标，通常用于消息计数或新内容提示。
- [Button 按钮](/components/button) —— 基础按钮组件，原生 `<button>` 增强。
- [ButtonGroup 按钮组](/components/button-group) —— 按钮组：将多个 `oas-button` 组合为一个选值组，相邻按钮圆角合并、hover 只亮当前项。
- [Divider 分割线](/components/divider) —— 区隔内容的水平/垂直分割线。
- [Icon 图标](/components/icon) —— 原创线性图标集，按名渲染内联 SVG，tree-shakable。
- [Kbd 键盘按键](/components/kbd) —— 键盘快捷键展示组件，`keys` 按空格拆分自动渲染多块并用 `+` 连接；非交互组件。
- [Label 标签](/components/label) —— 表单标签组件，`for` 指向目标控件 id，点击代理聚焦目标控件；支持必填星号与星号位置。
- [Link 链接](/components/link) —— 原生 `<a>` 增强的文字链接。
- [Space 间距](/components/space) —— 水平/垂直等距布局容器。
- [Tag 标签](/components/tag) —— 用于标记和分类的小型标签。
- [Typography 排版](/components/typography) —— 文本、标题、段落排版组件。
- [VisuallyHidden 视觉隐藏](/components/visually-hidden) —— 内容对屏幕阅读器可见、视觉上不可见的容器。常用于辅助说明文案、表单校验提示等无障碍场景。

## 布局组件

- [AspectRatio 等比容器](/components/aspect-ratio) —— 按指定宽高比锁定容器尺寸，宽度 100%、高度由比例推导，内容铺满并按比例裁切；无子内容时仍按比例占位。
- [Container 容器](/components/container) —— 定宽居中容器：按 `size` 映射 `--oas-container-*` 宽度 token，`margin-inline: auto` 居中（逻辑属性，RTL 自动合规），`max-width: min(100%, token)` 保证窄屏不溢出。
- [Flex 弹性布局](/components/flex) —— 基于 CSS Flexbox 的布局容器，通过属性控制方向、主轴/交叉轴对齐、间距与换行。
- [Grid 栅格](/components/grid) —— 24 栅格布局系统，配合 `oas-grid-item` 划分列宽，支持间距、偏移与自定义总列数；设置 `columns` 后切换为自动等分布局（simple-grid）。
- [Layout 布局](/components/layout) —— 经典的顶部 + 侧栏 + 内容 + 底部页面骨架，配合语义化子组件使用。
- [Masonry 瀑布流](/components/masonry) —— 基于 CSS columns 的瀑布流布局容器，子项自动均分到各列且不被拆分。
- [SafeArea 安全区占位 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/safe-area) —— 移动端嵌入宿主时按 `env(safe-area-inset-*)` 预留刘海/底部手势区高度，`size` 可显式覆盖。
- [ScrollArea 滚动区域](/components/scroll-area) —— 包裹内容并接管滚动条外观的容器：细条自定义滚动条、hover 变粗，`auto-hide` 时仅在滚动/悬停时显示，滚动事件节流派发。
- [Sidebar 侧栏](/components/sidebar) —— 可折叠侧栏：桌面端 `collapsed` 收窄为图标条，移动端（窄于 `mobile-breakpoint`，默认 768px）自动切换为覆盖式抽屉 + 遮罩，点击外部 / 关闭按钮 / Esc 收起。
- [Splitter 分割面板](/components/splitter) —— 可调整左右面板宽度的分割组件，支持鼠标拖拽与键盘方向键调整。
- [StatusBar 状态栏占位 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/status-bar) —— 预留顶部状态栏高度，`height` / `color` 覆盖尺寸与前景色，插槽放宿主绘制的状态内容。

## 录入组件

- [AutoComplete 自动完成](/components/auto-complete) —— 输入即推荐，支持键盘上下选择、回车确认、Esc 关闭。
- [Calendar 日历](/components/calendar) —— 日历组件，月/年两种模式，支持选中、禁用日期、周号与键盘网格导航；日期描述走 `Intl.DateTimeFormat`（locale 感知）。
- [Cascader 级联选择](/components/cascader) —— 多级联动选择，支持任意层级提交与路径回显。
- [ChipsInput 标签输入](/components/chips-input) —— 收件人/标签式输入：粘贴自动拆分、Enter 成 chip、Backspace 回编辑、邮箱内联校验（非法红描边 + oas-invalid）、max 上限、重复去重。
- [CodeButton 验证码按钮](/components/code-button) —— 验证码发送按钮：点击派发 `oas-send`，内置倒计时冷却与重发，支持自定义内容插槽。
- [Combobox 组合框](/components/combobox) —— 输入框即控件的可过滤单选组合框：**常显可编辑的输入框**显示选中项 label，输入实时过滤选项，选中后 `value` 取 `option.value`。
- [DatePicker 日期选择](/components/date-picker) —— 日期选择器，支持单日期、日期范围、月份与日期时间四种类型，键盘可操作，`Intl.DateTimeFormat` 格式化。
- [DynamicInput 动态列表](/components/dynamic-input) —— 数组字段的增删编辑，每行复用 `oas-input` 组件，支持受控/非受控双模式。
- [Editable 就地编辑](/components/editable) —— 点击/回车/空格进入编辑态，Enter 提交、Esc 取消，空值提交默认非破坏。
- [ImageCropper 图片裁剪](/components/image-cropper) —— 图片裁剪：固定/自由比例裁剪框、缩放、90° 旋转，导出 Blob / dataURL，可作上传前处理。
- [ImagePicker 图片选择](/components/image-picker) —— 多图选择：点击或拖拽选图、缩略图网格、排序与删除、数量上限，`files` 交给上传链路。
- [Input 输入框](/components/input) —— 原生 `<input>` 增强的基础输入组件。
- [InputNumber 数字输入](/components/input-number) —— 原生 `<input type="number">` 增强，带步进按钮并支持范围约束。
- [Mentions 提及](/components/mentions) —— 输入 `@` 触发建议浮层的提及输入组件，适合 @成员 / @任务 等场景。
- [NumberKeyboard 数字键盘 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/number-keyboard) —— 数字键盘：随机乱序、完成/删除键、车牌号布局（省份简称 + 字母 + 数字），组件内支持物理键盘输入。
- [PasswordStrength 密码强度](/components/password-strength) —— 密码强度独立指示条：`for` 关联或 slot 自动发现密码输入，内置 0–4 五档评分与弱口令惩罚，受控/自定义评分双模式。
- [Picker 滚轮选择器 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/picker) —— 移动式滚轮列选择：独立多列 / 级联树两形态，原生滚动惯性 + 吸附，键盘可达，form-associated 直接进原生表单。
- [PinInput 验证码](/components/pin-input) —— 分格验证码输入，支持键盘方向键移动、Backspace 回退、粘贴自动分发。
- [Select 选择器](/components/select) —— 下拉选择器，支持单选、多选、分组、可清空、远程搜索与自定义创建，键盘可操作。
- [Textarea 文本域](/components/textarea) —— 原生 `<textarea>` 增强，支持高度自适应与尺寸调整。
- [TimePicker 时间选择](/components/time-picker) —— 时间选择器，下拉时分列选择，`↑`/`↓` 调整、`Enter` 确认、`Esc` 取消，支持步进间隔。
- [Transfer 穿梭框](/components/transfer) —— 左右双面板 + 中间穿梭按钮，支持搜索过滤与键盘操作。
- [TreeSelect 树选择](/components/tree-select) —— 树形结构选择，支持父子级联多选。
- [Upload 上传](/components/upload) —— 点击或拖拽选择文件，展示文件列表与上传进度。

## 选中与调节

- [Checkbox 复选框](/components/checkbox) —— 原生 `<input type="checkbox">` 增强，支持半选与多选组。
- [ColorPicker 颜色选择器](/components/color-picker) —— 触发色块弹出调色面板，支持预设色、HSV 与 RGB 输入。
- [Knob 旋钮](/components/knob) —— 把连续/离散值映射为圆周角度的旋钮控件，为参数密集面板（音频/工业/3D）设计；支持圆周 + 直线拖拽两种交互与双击复位。
- [Radio 单选框](/components/radio) —— 原生 `<input type="radio">` 增强，支持单选组与受控 value。
- [Rank 排序题](/components/rank) —— 点击 / 键盘把选项加入排名序列（名次徽标），已选项可上移 / 下移 / 取消；支持部分排名与 `min-ranks` 下限校验，名次变化经 aria-live 播报。
- [Rate 评分](/components/rate) —— 星级评分，支持键盘方向键调节，默认点击已选中的同一颗星可清空。
- [Segmented 分段器](/components/segmented) —— 单选的线性分段选择器，用于轻度筛选 / 切换视图，`role="radiogroup"`，可禁用单项。
- [Slider 滑块](/components/slider) —— 原生 `<input type="range">` 增强的滑动条。
- [Swatch 色板](/components/swatch) —— 内联预设色快选与展示的色块件：主题色/标签色/收藏色等不开面板直接选色场景；色块件 + 选择组（单选/多选，roving 键盘导航）。
- [Switch 开关](/components/switch) —— `role="switch"` 的开关按钮。
- [ToggleButton 切换按钮](/components/toggle-button) —— `aria-pressed` 二态切换按钮，按下态使用主色底。
- [ToggleGroup 切换组](/components/toggle-group) —— 单选/多选互斥的按钮组：单选组用 radio 语义、多选组用 checkbox 语义，键盘方向键切换，受控 `value`。

## 表单编排

- [DynamicTags 动态标签](/components/dynamic-tags) —— 输入框回车/逗号提交生成标签，支持去重、上限与键盘删除。
- [Form 表单](/components/form) —— 原生 `<form>` 增强，支持按 `rules` 规则对内部字段做校验与提交。
- [FormItem 表单项](/components/form#栅格表单布局) —— `oas-form-item`：label + 控件容器 + 错误提示位，在 `layout="grid"` 的表单内按 `span` 栅格占列。
- [FormList 动态字段组](/components/form#动态字段组-form-list) —— `oas-form-list`：表单内可增删的字段行组，行模板克隆 + 字段 `name` 自动索引化（嵌套 values），校验/提交随主表。
- [Matrix 矩阵题](/components/matrix) —— 行（子问题）× 列（选项）的矩阵选择：行内单选 / 多选、行级或全表级必答校验、fieldset + legend 行标题与方向键行内导航。
- [Questionnaire 多步问卷](/components/questionnaire) —— 步骤驱动的表单流程编排器：步骤头 + 进度（第 n / m 步）+ 每步独立面板 + 逐步校验门控；每个步骤内嵌一个 `<oas-form>`，复用 `oas-form` 内核。
- [SchemaForm 声明式表单](/components/schema-form) —— 一份 JSON schema + uiSchema 声明式描述表单：编译为渲染计划挂载 form 族控件树，值管理与字段校验走 form 内核，错误注入、数组级校验、联动求值由组件承载。

## 浮层组件

- [ContextMenu 右键菜单](/components/context-menu) —— 在包裹区域内右键弹出菜单，菜单定位在鼠标位置。
- [Dropdown 下拉菜单](/components/dropdown) —— 点击触发器展开菜单，浮层定位到触发元素旁。
- [HoverCard 悬停卡片](/components/hover-card) —— hover / 聚焦触发，可配置延迟的预览卡片。
- [Popconfirm 气泡确认](/components/popconfirm) —— 在触发元素旁显示确认气泡，常用于删除等危险操作前的二次确认。
- [Popover 气泡卡片](/components/popover) —— 点击触发，可承载标题、正文与自定义内容的浮层面板。
- [Tooltip 文字提示](/components/tooltip) —— 简单的文字提示气泡，hover 或键盘聚焦触发。

## 反馈组件

- [Alert 警告提示](/components/alert) —— 内嵌式提示条，用于展示成功、信息、警告或错误信息，支持自定义标题与关闭按钮。
- [Backdrop 遮罩](/components/backdrop) —— 全屏半透明遮罩，支持 `transparent`/`blur` 变体与 body 滚动锁定；`open=false` 时自动卸载节点，不留孤儿 DOM。
- [BottomSheet 底部抽屉 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/bottom-sheet) —— feedback 移动端底部抽屉承载件：下滑把手/点遮罩/Esc 关闭、safe-area 与焦点陷阱内置，`passive` 模式作浮层 PC 形态结构占位。
- [Confirm 确认框](/components/confirm) —— 命令式确认对话框，基于 Promise，底层复用 `oas-modal`。
- [Curtain 幕帘](/components/curtain) —— 一次性全屏浮层，首次进入自动弹出、关闭后本地记忆不再打扰，支持 `reset()` 清除记忆。
- [Drag 自由拖拽](/components/drag) —— 任意子元素包装成可拖拽浮块：指针统一拖拽（4px 阈值内视为点击）、边界钳制（视口或选择器）、方向轴限制、可选惯性与位置记忆、键盘方向键微调与 aria-live 位置播报。
- [Drawer 抽屉](/components/drawer) —— 从侧边滑出的面板，常用于筛选条件、详情信息等场景。
- [Empty 空状态](/components/empty) —— 空数据时的占位展示，支持自定义描述、自定义插画与尺寸、隐藏插画与操作区。
- [LoadingBar 顶部加载](/components/loading-bar) —— 页面顶部的全局加载进度条，命令式 API 驱动。
- [Message 消息提示](/components/message) —— 命令式全局消息提示，支持类型、自定义时长与手动关闭。
- [Modal 对话框](/components/modal) —— 模态对话框，用于需要用户确认或输入的中断场景。
- [NoticeBar 通告栏](/components/notice-bar) —— 页面顶部/区块内通告条：图标 + 超长横向滚动文本 + 多条纵向轮播 + 可关闭 + action 链接。
- [Notification 通知](/components/notification) —— 右上角通知卡片，支持标题、描述、时长与类型。
- [Offline 断网提示](/components/offline) —— 监听 online/offline 事件，断网显示提示条/块、恢复自动消失，首帧按 `navigator.onLine` 判定不闪。
- [PageLoading 整页加载](/components/page-loading) —— 全屏遮罩 + 转菊花/骨架/进度三形态，`show()` / `close()` 编程控制并派发 `oas-close`。
- [Progress 进度条](/components/progress) —— 显示任务执行进度，支持线形与圆环两种形态、状态色与隐藏文字。
- [PullRefresh 下拉刷新 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/pull-refresh) —— 移动端下拉刷新容器：列表滚到顶部继续下拉露出指示区（阻力曲线跟手），过阈值释放派发 oas-refresh 并停驻；宿主完成后移除 refreshing，组件播成功文案回弹复位。
- [Result 结果页](/components/result) —— 操作结果反馈页，支持成功、失败、警告、信息四种状态。
- [ShareSheet 分享面板 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/share-sheet) —— 底部弹出宫格渠道 + 取消，点击渠道派发 `oas-select` 后自动关闭，支持标题/取消文案覆盖。
- [Skeleton 骨架屏](/components/skeleton) —— 加载时的占位骨架，支持头像、标题、多行段落与流光动画。
- [Snackbar 消息条](/components/snackbar) —— 底部（或顶部）弹出的轻量反馈条，`open` 属性受控，可带操作按钮，默认 4 秒后派发 `oas-close` 由外部负责关闭。
- [Spin 加载中](/components/spin) —— 加载指示器，可单独使用，也可包裹内容并叠加遮罩。
- [Toast 轻提示](/components/toast) —— 命令式全局轻提示，支持成功/错误/警告/信息/加载态、操作按钮与 promise 链，默认 3 秒自动关闭。

## 导航组件

- [Affix 固钉](/components/affix) —— 将内容吸附在视口顶部，页面滚动到指定偏移后自动固定，常用于固定表格操作栏、工具栏等。
- [Anchor 锚点](/components/anchor) —— 滚动监听当前章节并自动高亮，点击锚点平滑滚动定位。
- [AppBar 应用栏](/components/app-bar) —— 页面顶部应用栏布局条：标题 + 操作区 + overflow 收纳 + 滚动折叠 + 扩展区，`role="banner"`，汉堡钮派发 `oas-menu-toggle` 并同步 `aria-expanded`。
- [BackTop 回到顶部](/components/back-top) —— 固定于视口角落的回到顶部按钮，点击平滑滚动到页面顶部。
- [BottomNavigation 底部导航 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/bottom-navigation) —— 移动端底部导航栏：`role="navigation"` + 当前项 `aria-current="page"` 同步，全部可用项 Tab 可达、方向键增强移动焦点、Enter/Space 选中，激活项主色 + 图标，顶部细分隔线。
- [Breadcrumb 面包屑](/components/breadcrumb) —— 展示页面层级路径，末项为当前页（不可点击）。
- [Command 命令面板](/components/command) —— 命令面板（⌘K / Ctrl+K）——搜索过滤、键盘选择、Enter 执行。`open` 受控：可由外部设置，也可用 ⌘K 全局快捷键或 Esc 关闭（关闭时派发 `oas-select` / 移除 `open`）。
- [FloatButton 悬浮按钮](/components/float-button) —— 默认固定于页面右下角的圆形操作按钮，常用于「新建」「反馈」等快捷操作，支持角标与自定义图标。
- [IndexBar 索引栏](/components/index-bar) —— 移动端分节列表 + 字母索引导航：点按/拖拽字母跳转分节，滚动反向联动当前字母高亮。
- [Menu 菜单](/components/menu) —— 独立的菜单列表，支持选中态与键盘导航。
- [Menubar 应用菜单栏](/components/menubar) —— 桌面应用式顶部菜单条（文件 / 编辑 / 视图），点击 / 悬停展开子菜单（级联浮出），支持方向键、`Alt` 访问键与焦点陷阱。
- [NavigationMenu 多级导航](/components/navigation-menu) —— 网站式多级导航栏：悬停 / 键盘展开子菜单（级联浮出），带 `href` 的叶子项渲染为链接。
- [PageHeader 页头](/components/page-header) —— 页面头部信息区，支持标题、副标题、返回按钮与右侧操作区，常用于详情页、编辑页顶部。
- [Pagination 分页](/components/pagination) —— 数据分页导航，支持页码省略、前后翻页、自定义相邻页码数、总数展示、每页条数切换与快速跳转。
- [Sidenav 站点导航](/components/sidenav) —— Light-DOM 增强型站点导航链接树：SSR 直出无 JS 可用的分组导航，浏览器原位接管折叠开合与当前页高亮。
- [SpeedDial 悬浮动作](/components/speed-dial) —— 悬浮主按钮 + 展开子动作列表，常用于「新建/分享」等快捷操作；`aria-expanded` 同步，点击外部/Esc 收起，无孤儿浮层。
- [Stepper 步骤面板](/components/stepper) —— 步骤驱动的分步内容面板一体机：头部步骤条（可点击跳步）+ 联动内容面板（仅当前步显示），向导 / 表单分步 / 结账流程场景；`oas-stepper` + `oas-stepper-panel` 配套（同构 tabs 的 value 关联模式）。
- [Steps 步骤条](/components/steps) —— 引导用户按流程完成任务的步骤指示器，支持等待 / 进行中 / 完成 / 错误四种状态、纵向排布与可点击跳转。
- [Tabs 标签页](/components/tabs) —— 标签式内容切换，支持键盘方向键导航；未激活面板通过 `hidden` 隐藏。`oas-tabs` + `oas-tab-panel` 配套使用。
- [Toolbar 工具栏](/components/toolbar) —— 工具按钮组容器：`role="toolbar"` + `aria-label`，`Tab` 进入后方向键在按钮间移动（roving tabindex，只聚焦当前项）。
- [Tour 引导](/components/tour) —— 分步功能引导，带全屏遮罩与目标高亮。

## 工作台构件

- [ActionBar 动作条](/components/action-bar) —— 底部命令条 + 读数井容器：命令按钮组 + 统计/任务进度/媒体传输/音乐节拍读数井，多种表面（charcoal/dark/light）；与 `oas-toolbar`（工具栏角色）分工。
- [FloatingPanel 悬浮面板](/components/floating-panel) —— 非模态工具窗：宿主属性驱动 `open` / `rect`，标题栏拖动 + 八向缩放 + 族内恒定 overlay 叠放（只有最前一档），指针与键盘等价可操作；不做 portal、无遮罩与焦点陷阱。
- [Inspector 属性检查器](/components/inspector) —— 右侧（或左侧）对象编辑面板：tab 条 + 可折叠分节 + 标签/控件行；`role="complementary"`，与 `oas-sidebar`（导航菜单）分工：inspector 检查并编辑对象属性。
- [StatusBar 状态栏](/components/statusbar) —— 底部静默信息条：左右分段单元格 + 可点击 + 后台活动旋转指示 + 警告/错误级语义色；与 `oas-footer` 分工：statusbar 承载状态词汇（计数/选中/同步态），footer 做实体页脚。
- [TitleBar 标题栏](/components/titlebar) —— 窗口标题栏与应用级 chrome：可拖动区 + 窗口控制/文档井 + 紧凑/常规两档；面向桌面壳（Electron/Tauri）与「窗口化」Web 工作台。

## 数据展示组件

- [Avatar 头像](/components/avatar) —— 用于展示用户或对象头像，支持文字占位与图片两种形态。
- [Barcode 条码](/components/barcode) —— 基于**纯 TypeScript 零依赖编码器**（自研）的一维条码组件，第一期 6 码制（CODE128/EAN-13/EAN-8/UPC-A/CODE39/ITF-14），可扫性约束内建（静区护栏/固定白底），输出内联 SVG，可下载。
- [Barrage 弹幕](/components/barrage) —— 流式轨道弹幕，按速度漂过、同轨道防重叠，`max-active` 控制密度，`pause()` / `clear()` 控制。
- [Card 卡片](/components/card) —— 用于承载一组相关内容的信息容器。
- [Carousel 轮播](/components/carousel) —— 用于在同一可视区域循环展示多屏内容，支持手动切换与自动播放。
- [Chart 图表](/components/chart) —— 自研 SVG 图表组件（零第三方图表引擎），支持折线 / 柱状 / 饼图 / 面积 / 环形 / 堆叠柱状 / 雷达 / 极坐标面积 / 横向条形 + 组合图与双轴，数据更新自动重绘，`prefers-reduced-motion` 时关闭动画。
- [Code 代码块](/components/code) —— 代码块组件（自研正则 token 高亮，零第三方高亮引擎），支持常见语言基础着色、行号与复制按钮。
- [Collapse 折叠面板](/components/collapse) —— 用于将内容收纳在可折叠的面板中，聚焦关键信息。
- [Collapsible 折叠容器](/components/collapsible) —— 单区开折叠原语：一个可自由管控的单区折叠容器；collapse 是「多区 + 手风琴」的编排集合，collapsible 是独立单件，适合文件树节点、详情折叠区等场景。
- [Comment 评论](/components/comment) —— 纯展示的评论块容器，通过插槽组装作者头像、名称、时间、内容与操作区；支持嵌套子评论自动缩进。
- [Countdown 倒计时](/components/countdown) —— 倒计时组件，实时刷新、支持天/时/分/秒格式化模板，到达终点派发 `oas-finish`，断开连接自动清理计时器。
- [Descriptions 描述列表](/components/descriptions) —— 用于成组展示只读信息，适合详情页场景。
- [DiffViewer 文本差异](/components/diff-viewer) —— 只读文本 Diff：行级 + 词级高亮、行内/并排、未修改折叠、虚拟滚动、键盘与读屏支持。
- [Ellipsis 文本省略](/components/ellipsis) —— 用于长文本的自动省略，支持单行/多行截断，溢出时悬停展示全文 tooltip，也可展开/收起。
- [Equation 数学公式](/components/equation) —— 数学公式组件（自研简化 LaTeX 子集，零第三方公式引擎），覆盖高中/大学常用公式：上下标、分数、根号、求和/积分（带上下限）、希腊字母与常用运算符。
- [Gantt 甘特图](/components/gantt) —— 项目排期组件：行树 WBS + 任务条/里程碑/摘要条 + FS/SS/FF/SF 依赖连线 + 六档时间刻度 + 拖拽改期/拉伸/改进度 + 只读三级 + 行虚拟滚动。
- [GradientText 渐变文字](/components/gradient-text) —— 以渐变色填充文字的纯展示组件，`background-clip: text` 实现；默认走主题 token 双色渐变，支持任意色标数组与方向。无事件。
- [Highlight 文本高亮](/components/highlight) —— 文本命中高亮：`text` + `highlight`（空格多词或 JSON 数组）命中片段渲染为 `<mark>`（token 配色，dark 自适应），支持大小写/整词/重音三开关，内容重算后派发 `oas-count`。
- [Image 图片](/components/image) —— 用于展示图片资源，支持可选预览能力。
- [JSONViewer JSON 查看器](/components/json-viewer) —— 只读 JSON 树：折叠展开、搜索、JSONPath 复制、固定行高虚拟滚动、键盘与读屏支持。
- [Kanban 看板](/components/kanban) —— 列 + 卡片的看板视图：拖拽换列/列内排序/列重排/WIP 限制/卡片多选/泳道分带，落定派发 oas-change。
- [List 列表](/components/list) —— 用于展示同类信息集合，可承载标题、描述与扩展操作。
- [Log 日志流](/components/log) —— 等宽字体的日志展示容器，支持增量追加与"贴底"自动滚动，适合构建控制台/构建输出等场景。
- [Map 数据地图](/components/map) — 分区着色数据地图（choropleth），区划 GeoJSON 与数值全部宿主注入；连续色阶缺省、bins 分级切换、无数据中性底色，点击派发 `oas-region-click`。事件：`oas-region-click`。
- [Marquee 跑马灯](/components/marquee) —— 循环水平滚动展示长内容的纯展示组件，内容经 slot 无缝循环；支持悬停暂停与 `prefers-reduced-motion` 静态降级。无事件。
- [NumberAnimation 数字滚动](/components/number-animation) —— 数字从当前值缓动到目标值的动画组件，到目标值停止并派发 `oas-finish`；`prefers-reduced-motion` 时直接跳目标，断开连接自动取消 rAF 无泄漏。
- [QRCode 二维码](/components/qrcode) —— 基于**纯 TypeScript 零依赖编码器**（自研）的二维码组件，输出内联 SVG，可扫码、可下载。
- [RelativeTime 相对时间](/components/relative-time) —— 本地化相对时间展示（`Intl.RelativeTimeFormat`），内层 `<time datetime>` 语义；可选 `auto-refresh` 按页面可见性自动刷新，非法/缺失值渲染安全空态。
- [Resource 资源负载](/components/resource) —— 资源泳道 + 负载直方图：按资源展示任务分配、容量与超载高亮，纯视图层，不自动回写排程。
- [RollingText 翻滚文本](/components/rolling-text) —— 数字/字符逐位翻滚，值变化按列滚动，支持前缀后缀与小数精度。
- [Scanner 扫码器](/components/scanner) —— 相机扫码：active 驱动 getUserMedia + 原生 BarcodeDetector 识别，命中派 oas-scan；无相机/无权限自动降级手动输入。
- [Scheduler 日程](/components/scheduler) —— 月视图日程组件：日格事件芯片（标题 + 色条）+ events 读写通道 + CRUD 方法与事件，纯 UI 态。
- [Signature 签名板](/components/signature) —— canvas 签名板：pointer 笔迹捕获 + value 双通道受控 + oas-change，多指过滤/单点不成笔，resize 保留笔迹。
- [Statistic 统计数值](/components/statistic) —— 统计数值展示，`Intl.NumberFormat` 千分位与精度（locale 感知），支持前后缀与骨架屏加载占位。
- [SwipeCell 滑动操作 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/swipe-cell) —— 列表项横向滑动露出操作按钮组：默认插槽为内容层、`slot="actions"` 为操作区，向 inline-start 滑开、按 `threshold` 吸附开合；单开互斥、外点/滚动关闭、Esc 关闭、操作按钮键盘可达；`oas-open` / `oas-close` 落定派发。
- [Table 表格](/components/table) —— 用于以行列表格形式展示结构化数据，支持排序、行选中、多选与加载态，可与分页组件联动。
- [Timeline 时间线](/components/timeline) —— 用于按时间顺序展示一系列事件节点。
- [Tree 树](/components/tree) —— 用于展示层级数据，支持选中、展开、多选、懒加载与节点拖拽。
- [VirtualList 虚拟列表](/components/virtual-list) —— 用于大数据量列表的视口窗口渲染：只渲染可见项（含上下缓冲），首尾 padding 占位撑起滚动高度，滚动事件按 rAF 节流。通用渲染原语，供 table / tree 复用。
- [Watermark 水印](/components/watermark) —— 容器级水印层，铺在内容之上且不拦截任何交互，适合敏感信息防泄露。

## 电商组件

- [Address 地址](/components/address) —— 地址簿：地址编辑（联系人 / 省市区三级联动 / 详细地址 / 默认地址）+ 地址列表（单选 / 默认标记）+ 联系人轻模式；省市区数据由宿主注入。
- [Cart 购物车列表](/components/cart) —— `items` JSON 驱动的购物车：条目勾选（全选 + 半选联动）、内建数量步进（含库存上限钳制）、按钮 / 滑动两种删除形态，以及选中合计与 `oas-change` 回传。
- [Category 分类](/components/category) —— 左类右品双栏联动：左侧多级类目树、右侧当前类子类宫格与商品位，支持键盘树导航与外部受控高亮。
- [Coupon 优惠券](/components/coupon) —— 券面卡片（面额 / 门槛 / 有效期 / 状态语义色）+ 选择弹层，过期、已使用、未达门槛等不可用态完整覆盖。
- [ECard 电子卡](/components/ecard) —— 电子卡 / 储值卡购买：卡面单选列表、自定义面额、协议勾选与确认提交，卡面与面额范围由宿主注入。
- [Filter 筛选栏](/components/filter) —— 列表页筛选闭环：排序项（综合 / 销量 / 价格升降 toggle）+ 条件面板（下拉 / 半屏抽屉两形态，单选 / 多选组）+ 已选条件 chips 逐项撤销与一键重置；`conditions` JSON 双通道 + `oas-change`。
- [GoodsAction 商品导航 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span>](/components/goods-action) —— 商品底部导航：icon 按钮组（含角标）+ 主按钮组，JSON 数据驱动。
- [GoodsList 商品列表容器](/components/goods-list) —— 商品列表闭环：瀑布流（列数自适应 / 固定 + 按累计高度最短列均衡放置）/ 纵向列表两形态；`items` JSON 双通道渲染内建简版卡，卡片位插槽整体替换为自定义卡；触底 `oas-load-more` + loading / 到底态与空态插槽。
- [Invoice 发票](/components/invoice) —— 发票信息表单：个人 / 企业抬头切换、税号校验、发票内容选择与已保存抬头选择弹层。
- [Logistics 物流时间线](/components/logistics) —— 物流跟踪时间线：`steps` JSON 双通道（最新在前惯例，`reverse` 可翻转）+ 当前节点高亮（`state` 缺省按序推导）+ 折叠展开（只看最新 2 条）+ 复制单号 / 复制地址动作插槽；`ol/li` 合法时间线语义。
- [MemberCard 会员卡](/components/member-card) —— 等级 / 权益卡：等级徽章（可见文本即等级标识，不只靠颜色）+ 权益插槽 + 有效期 + 操作区按钮插槽；底色 `solid` / `gradient` 两档 token 化，暗色自动跟随；纯展示零事件。
- [OrderCard 订单卡片](/components/order-card) —— 订单列表 / 详情卡：订单号 + 可配置状态徽标（语义色映射）+ 条目摘要 + 金额区（实付 / 划线原价 / 已优惠）+ 可折叠明细与操作按钮插槽。
- [OrderList 订单列表容器](/components/order-list) —— 订单列表闭环：状态页签（`tabs` JSON 双通道 + 键盘 roving tabindex）+ 订单卡列表插槽（宿主放 order-card / 自定义卡，本体不内建卡片渲染）+ 触底加载更多（哨兵协议）+ 空态；附 tabs + order-card 手工组装配方版，二选一。
- [Price 价格](/components/price) —— 价格格式化：币种 / 千分位 / 划线价 / 区间价 + 涨跌趋势箭头。
- [ProductCard 商品卡片](/components/product-card) —— 商品卡片：图片（比例可配）+ 标题两行截断 + 现价与划线价 + 标签 / 促销 / 按钮插槽，纵向与横向两形态。
- [SearchBar 搜索栏](/components/search-bar) —— 移动端搜索惯例封装：胶囊输入框 + 清除 / 取消 / 搜索触发（Enter / 搜索钮，空值不派发）+ 历史词与热门词插槽（持久化归宿主）+ 联想位插槽，空值 / 有值自动分组切换。
- [SKU 商品规格](/components/sku) —— 规格组与 SKU 组合匹配、缺货置灰、可选路径提示与数量步进。
- [SubmitBar 结算栏](/components/submit-bar) —— 底部结算栏：扩展区 + 合计金额 + 主按钮（加载 / 禁用 / 危险态）。
- [TimeSelect 配送时段](/components/time-select) —— 配送时段选择：日期列（今日起 N 天）+ 时段网格，尽快送达 / 预约配送两模式，休息与满约两种不可选语义，日期与时段网格各自 roving tabindex 键盘导航。

## 会话组件

- [Attachment 附件](/components/attachment) —— 会话附件卡：媒体（图片/缩略图）+ 文件名/元信息 + 上传状态机 + 操作按钮（下载/删除/打开），适合会话内发文件、AI 对话图片附件等场景。
- [Bubble 气泡](/components/bubble) —— 会话消息内容承载面：纯渲染内容气泡（变体/边框/圆角/尾部修饰 + 内容），不掺头像/时间/操作态；与 `oas-message-row` 组合成完整消息，适合 AI 对话、IM 与自然会话流。
- [Citation 引用标注](/components/citation) —— 行内引用标注：上标数字角标或来源标题胶囊，悬停 / 聚焦 / 点击打开出处预览卡，支持多出处列表、受控 open、危险 URL 降级与 portal 浮层。
- [Marker 会话标记](/components/marker) —— 会话时间/系统事件标记：日期、状态、边界分隔的轻量文本分隔线，如 IM 的「今天 10:00」时间分隔或群聊的「系统事件」；AI 式对话中的状态分隔也适用。
- [MessageRow 消息行](/components/message-row) —— 会话消息行（布局壳）：头尾插槽承载头像/名称，默认插槽内嵌 `oas-bubble`，footer 承载发送状态/操作；支持对齐方向与聚类分组。
- [MessageScroller 会话滚动容器](/components/message-scroller) —— 会话滚动容器（不持有消息数据）：滚动意图模型——用户在底部时跟随新内容（AI 式），或始终钉底（IM 式）；内置回底按钮；支持历史前插位置保持、异步资源位置保持、轮次锚定（AI「回到最后问题」）、可选的视口内可见性追踪。

## 框架级容器

- [App 消息上下文](/components/app) —— message / notification / loadingBar 等命令式 API 的宿主容器。app 容器存在时，消息挂载到 app 内（而非 `document.body`）；可与 config-provider 配套使用。
- [ConfigProvider 全局配置](/components/config-provider) —— 全局配置的注入入口，统一管理包裹子树的 `locale` / `size` / `theme`。组件读取顺序：自身属性 > config-provider > 全局默认。
- [ThemeEditor 主题编辑器](/components/theme-editor) —— 实时编辑 `--oas-*` 主题 token：颜色 token 用颜色选择器、数字 token 用数字输入框（去单位显示、写回带原单位），编辑即时写入宿主 CSS 变量，子树实时继承预览。默认按颜色 / 字号 / 间距 / 圆角 / 控件高度分组展示。
