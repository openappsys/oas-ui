# OAS-UI Roadmap

版本遵循 SemVer。v1.0.0 为首个正式发布。每个版本 = 一个可独立交付/可试用的里程碑。

## v2.7.3（2026-12-29）

> 状态 = 实现进度（✅ 已完成 / 🚧 进行中 / 📋 待开发）。每行「范围」链到需求段（PRD）或交付记录（CHANGELOG）；内容列只写一句范围，契约与验收见链接。

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**SSR 条件 B 类收口 2 件**](./PRD.md#v273ssr-条件-b-类收口-2-件转正207-白名单ab-类可转正清单清零) | number-keyboard 自然序快照 + page-loading open 原位直出（207，A/B 清零） | ✅ |
| [**SSR 白名单扩批二：表单与交易收尾 12**](./PRD.md#v273ssr-白名单扩批二表单与交易收尾-12-件转正205-白名单a-类清零) | 12 件转正（193→205，A 类清零）+ native-state 表单初值助手 | ✅ |
| [**SSR 白名单扩批一：commerce 12 + 布局占位 2**](./PRD.md#v273ssr-白名单扩批一commerce-12-件--布局占位-2-件转正193-白名单) | 14 件转正（179→193）+ 嵌套 DSD 序列化器 + 最小 hydrate | ✅ |
| [**CDN 双形态先行**](./CHANGELOG.md) | cdn.all.js 全量单文件先行（跨 2.8.0 语义不变） | ✅ |
| [**内置图标增补：主题切换三件套**](./PRD.md#v273内置图标增补主题切换三件套sun--moon--monitor) | sun/moon/monitor 三图标，原创 path 对齐既有风 | ✅ |
| [**oas-map 数据地图**](./PRD.md#v273oas-map-数据地图choropleth) | 分区着色 + 钻取/气泡层/投影/TopoJSON/插图小窗，纯 SVG 零依赖 | ✅ |
| [**theme-editor 降按需**](./PRD.md#v273theme-editor-降按需族包自包含语义收窄) | 非 framework 族不再内联主题编辑器，framework 族与子路径按需 | ✅ |
| [**oas-sidenav 站点导航**](./PRD.md#v273oas-sidenav-站点导航链接树) | Light-DOM 增强型链接导航树：SSR 直出无 JS 可用 + 原位接管 | ✅ |
| [**dropdown 箭头跟随触发器中心**](./PRD.md#v273oas-dropdown-箭头默认跟随触发器中心投影) | 箭头默认恒指触发器中心投影，修对齐与偏移指空 | ✅ |

## 未定版规划（2.8.0 方向）

> 状态 = 实现进度（✅ 已完成 / 🚧 进行中 / 📋 待开发）。每行「范围」链到需求段（PRD）或交付记录（CHANGELOG）；内容列只写一句范围，契约与验收见链接。

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**cdn.js 语义翻转**](./PRD.md#v273cdn-双形态cdnalljs-新增--v280-cdnjs-语义翻转v280) | cdn.js 翻转通用集：全量减 commerce/workbench/conversation 三族 | 🚧 |

## v2.7.2（2026-12-22）

> 状态 = 实现进度（✅ 已完成 / 🚧 进行中 / 📋 待开发）。每行「范围」链到需求段（PRD）或交付记录（CHANGELOG）；内容列只写一句范围，契约与验收见链接。

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**chart 数据标签与仪表盘/漏斗图**](./PRD.md#v272oas-chart-常驻数据标签与仪表盘--漏斗图扩展) | `options.label` 常驻标签 + `gauge` 指针仪表 + `funnel` 漏斗图 | ✅ |
| [**嵌入布局与浮层上下文收口**](./PRD.md#v272嵌入任意布局与浮层上下文收口) | 浮层默认 portal + 跨 portal 上下文锚点 + 统一层级账本 | ✅ |
| [**浮层宿主表面适配**](./PRD.md#v272浮层宿主表面适配) | Fullscreen 挂载 + 模态背景 inert + 软键盘视口 + 打印矩阵 | ✅ |
| [**浮层细节与既有缺口收口**](./PRD.md#v272浮层细节与既有缺口收口) | 浮层上限解析统一 + popover 解耦 + command 补焦 + inert 栈序与动画清理 | ✅ |
| [**全库可视带定位与模态默认 portal**](./PRD.md#v272全库可视带定位统一与模态默认-portal) | 20 处视口 API 统一 + modal/drawer 缺省 portal 翻转 | ✅ |
| [**upload 浮层 portal 与 top-layer 试点**](./PRD.md#v272upload-浮层-portal-与-top-layer-后端试点) | upload 预览/裁剪默认 portal + modal/drawer top-layer 后端试点 | ✅ |
| [**交互、动效与门禁加固收尾**](./PRD.md#v272交互与动效及门禁加固收尾) | drawer reduce / i18n 幂等 / 全屏焦点 / 手势取消 / 门禁与 e2e 加固 | ✅ |
| [**锚定浮层默认 portal 统一**](./PRD.md#v272锚定浮层默认-portal-统一与嵌入布局契约校准) | 5 浮层组件与 breadcrumb 默认 portal + 嵌入指南校准 | ✅ |
| [**tabs 系 Esc 层与嵌入边界收尾**](./PRD.md#v272tabs-系浮层-esc-层补齐与嵌入边界契约收尾) | tabs more/右键菜单共享 Esc 层 + 不做项契约记档 | ✅ |
| [**menubar 子菜单默认 portal 与嵌入边界终稿**](./PRD.md#v272menubar-子菜单默认-portal-与嵌入边界终稿) | menubar 桌面多级子菜单默认 portal + append-to 优先 + 共享 Esc 层 | ✅ |
| [**单测环境分流与 IME 守卫统一**](./PRD.md#v272单测环境分流与-ime-守卫统一及-ci-红项修复) | Vitest node/dom 双项目 + core/ime 谓词归一 + CI 红项修复 | ✅ |
| [**Agent 按需读取契约与宿主接线体检**](./PRD.md#v272agent-按需读取契约与宿主接线只读体检) | 单页 .md / manifest / deprecations 镜像 + doctor 只读体检 | ✅ |
| [**组件反例与无障碍对比度语料**](./PRD.md#v272组件反例与无障碍状态对比度单源语料) | antiPatterns / accessibilityMatrix 单源语料 + 6 高频件回填 | ✅ |
| [**oas-citation 引用标注**](./PRD.md#v272oas-citation-引用标注) | 行内 number/label 引用 + 多出处预览卡 + 安全降级 | ✅ |
| [**单测拆分与轻量 e2e fixture**](./PRD.md#v272单测拆分与轻量-e2e-fixture-通道) | resource/gantt 拆分 + virtual 最小集 + gotoFixture 首批迁移 | ✅ |
| [**废弃 API 迁移检查与安全修复**](./PRD.md#v272废弃-api-迁移检查与安全自动修复) | migrate dry-run / --apply（17 自动 + 5 人工）+ WebKit Tab 契约修正 | ✅ |
| [**Tailwind v4 桥与样式元数据**](./PRD.md#v272tailwind-v4-token-桥与-css-变量部件元数据) | theme/tailwind.css + 变量公开/派生标记 + part visualProps | ✅ |
| [**Shadow DOM 共享样式表迁移**](./PRD.md#v272shadow-dom-共享样式表adoptedstylesheets迁移) | core 共享 sheet + OASElement 置换 + portal 同步 + DSD 兼容 | ✅ |
| [**image 预览点图动作与遮罩开关**](./PRD.md#v272oas-image-预览点图动作与遮罩开关) | preview-image-action 四模式 + preview-mask-closable + 拖拽守卫 | ✅ |
| [**SSR 快照版本常量与缓存命名空间**](./PRD.md#v272ssr-快照版本常量导出与宿主缓存命名空间契约) | 导出 SSR_SNAPSHOT_VERSION + 跨部署缓存命名空间契约 | ✅ |
| [**SSR 闭环与组件格式化上下文**](./PRD.md#v272ssr-序列化闭环与组件格式化上下文显性化) | 版本单源 + 前缀/重试/缓存边界 + table/rate locale·时区 + tabs 插槽脏标记 | ✅ |
| [**locale 解析统一与 tabs destroy 签名修复**](./PRD.md#v272locale-解析全库统一与-tabs-destroy-暂存签名修复) | locale 收敛 + chart/input-number + tabs 零重建 + Next proxy | ✅ |

## v2.7.1（2026-12-09）

> 状态 = 实现进度（✅ 已完成 / 🚧 进行中 / 📋 待开发）。每行「范围」链到需求段（PRD）或交付记录（CHANGELOG）；内容列只写一句范围，契约与验收见链接。

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**对比度存量清偿**](./PRD.md#v271对比度存量清偿axe-比值法-ratchet-清零) | axe 比值法 576→0：token 精算微调 + 语义修正 + 实底配方统一 | ✅ |
| [**导航重组（文档层）**](./PRD.md#v271导航重组文档层) | 表单三段拆分 + 浮层收拢 + 动效入口 + StatusBar 辨析 | ✅ |

## v2.7.0（2026-12-06）

> 状态 = 实现进度（✅ 已完成 / 🚧 进行中 / 📋 待开发）。每行「范围」链到需求段（PRD）或交付记录（CHANGELOG）；内容列只写一句范围，契约与验收见链接。

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**table 插件机制**](./PRD.md#v270table-插件机制轨二-plugins-实例注入) | `.plugins` 实例注入（Host API 12 成员）+ 示范插件 | ✅ |
| [**table 三段计时测量台**](./PRD.md#v270table-三段计时测量台设计稿-v2--评审定稿) | 五模式 × 五段实测（弱网 / CPU 降频）+ 公开实测表 | ✅ |
| [**table 单元格右键菜单**](./PRD.md#v270table-单元格右键菜单协议组合制) | `oas-cell-context` 协议：指针 + 键盘双通道，菜单宿主渲染 | ✅ |
| [**table 渲染签名税**](./PRD.md#v270table-渲染签名税修复含行为变更) | `renderSignature()` 排除 `data` + 属性边界脏判定 | ✅ |
| [**Excel 导入配方**](./CHANGELOG.md) | SheetJS 宿主侧解析（xlsx → 列映射 → 灌入 → 校验回显） | ✅ |
| [**边角用例加固**](./CHANGELOG.md) | 11 条高风险边角回归（虚拟 × 排序 / 编辑 / 树 / 分组） | ✅ |
| [**文档叙事补缺**](./CHANGELOG.md) | 《状态管理配方》《数据获取配方》两篇 guide | ✅ |
| [**card 语义变体**](./PRD.md#v270card-语义状态变体用户反馈) | `type` = success / warning / danger / info（tint 单档） | ✅ |
| [**address 区划 N 级**](./PRD.md#v270oas-address-区划-n-级) | 1~10 级自适应 + `regionPath` 全路径（旧三 key 零漂移） | ✅ |
| [**基础表单三件**](./PRD.md#v270基础表单能力三件) | form phone/email 规则 + input 信用卡格式化 + 国家选择配方 | ✅ |
| [**无障碍双通道**](./PRD.md#v270无障碍双通道无障碍承诺axe-全量--真实读屏) | axe 418 页双语言 + 交互态 axe 187 页 + NVDA 41 场景 + 交互态/读屏真缺陷清零 | ✅ |
| [**文档站骨架自产自用**](./PRD.md#v270文档站骨架自产自用--静态站点未升级态退化壳发现性自用承诺) | DemoBlock 改用 `oas-card` + `theme/fallback.css` + 卡片背景通道 | ✅ |
| [**场景映射扩容**](./CHANGELOG.md) | 场景→组件映射 12 → 20 场景（zh/en，锚点全量校验） | ✅ |
| [**table 三件套 + 读屏通道**](./PRD.md#v270table-对齐三件套--虚拟列表读屏通道) | table sorter/树懒加载/rules + 虚拟列表 NVDA 播报双通道 | ✅ |
| [**notice-bar 公告条三特性**](./PRD.md#v270notice-bar-站点公告条三特性) | variant solid 实心 + size sm 密度 + link 整条链接 | ✅ |
| [**IDE 支持三件套**](./PRD.md#v270ide-支持三件套cem--类型增强--编辑器片段) | CEM 清单随包发布 + HTMLElementTagNameMap 全量增强 + 编辑器片段与接入指南 | ✅ |

## v2.6.9（2026-11-26）

### schema-form V2 与组件完善批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**批 1：V2 数组体系**](./CHANGELOG.md#269---2026-11-26) | array-table 行内编辑（单元格常驻编辑器派）/ form-list 复制排序 / 结构重建行数快照 | ✅ 已完成（v2.6.9） |
| [**批 2：V2 数据流**](./CHANGELOG.md#269---2026-11-26) | convert/transform 双钩子 / 异步选项加载窄面 / 表达式函数库扩至 ~20 | ✅ 已完成（v2.6.9）（设计稿先行） |
| [**批 3：组件完善**](./CHANGELOG.md#269---2026-11-26) | cropper 平移 / SKU 弹层 / drag 惯性 / coupon 层叠 / barrage 重连 | ✅ 已完成（v2.6.9） |

### V2 增强与长尾清欠批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**批 4：schema-form V2 增强**](./CHANGELOG.md#269---2026-11-26) | array-table 列宽拖拽 / 列序重排 / 跨行粘贴 / 值联动 value / 异步 convert… | ✅ 已完成（v2.6.9） |
| [**批 5：测试长尾**](./CHANGELOG.md#269---2026-11-26) | drag-start e2e / 模式组 RTL e2e / a11y 生成器断言重构 | ✅ 已完成（v2.6.9） |
| [**批 6：组件级转正**](./CHANGELOG.md#269---2026-11-26) | coupon z-index / 嵌套极限测试 / barrage RTL 重连与 reduced-motion… | ✅ 已完成（v2.6.9） |

### 新组件能力补强批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**P0 4 条**](./CHANGELOG.md#269---2026-11-26) | submit-bar 安全区+占位配方 / goods-action loading / address 编辑入口… | ✅ 已完成（v2.6.9） |
| [**P1 7 条**](./CHANGELOG.md#269---2026-11-26) | submit-bar tip / coupon 分组与「不用券」出口 / coupon 多选… | ✅ 已完成（v2.6.9） |
| [**P2 4 条**](./CHANGELOG.md#269---2026-11-26) | rolling-text 方向与手动控制 / pin-input 说明栏… | ✅ 已完成（v2.6.9） |

### 追加批：虚拟化 / 交易闭环 / 问卷引擎 / 交互长尾

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**大数组虚拟化 + 上传体验**](./CHANGELOG.md#269---2026-11-26) | form-list/array-table 虚拟滚动 / image-picker 压缩+EXIF… | ✅ 已完成（v2.6.9） |
| [**交易链路闭环**](./CHANGELOG.md#269---2026-11-26) | oas-cart 购物车 / oas-order-card 订单卡片… | ✅ 已完成（v2.6.9） |
| [**问卷引擎**](./CHANGELOG.md#269---2026-11-26) | questionnaire 逻辑跳转谓词（复用 expr 引擎）/ 评分汇总（score-rules + oas-）… | ✅ 已完成（v2.6.9） |
| [**交互长尾**](./CHANGELOG.md#269---2026-11-26) | coupon 多券叠加 / barrage 点赞·屏蔽 / drag 吸附点 / 测试长尾 | ✅ 已完成（v2.6.9） |

### 电商扩容与包体分级批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**包体分级约定**](./CHANGELOG.md#269---2026-11-26) | 组件本体冻结大众功能集 / 重增强走 L3 能力子路径（不内联本体…） | ✅ 已完成（v2.6.9） |
| [**增强子批（已有组件 ×5）**](./CHANGELOG.md#269---2026-11-26) | cart 滑动会话收口 ×3 / cropper 任意角度覆盖 + 边界滚轮放行… | ✅ 已完成（v2.6.9） |
| [**新组件 ×6**](./CHANGELOG.md#269---2026-11-26) | oas-filter 筛选栏 / oas-search-bar 搜索栏… | ✅ 已完成（v2.6.9） |
| [**场景配方层**](./CHANGELOG.md#269---2026-11-26) | 秒杀 / 领券中心 / 库存紧张提示 / 详情页骨架（guide + demo，不做新组件） | ✅ 已完成（v2.6.9） |
| [**L3 能力包三件**](./CHANGELOG.md#269---2026-11-26) | commerce/cart/batch 批量操作 / commerce/filter/persist 条件持久化… | ✅ 已完成（v2.6.9） |
| [**shared 原语下沉批**](./CHANGELOG.md#269---2026-11-26) | shared/bottom-reach + shared/listbox + shared/flip-up 三内核… | ✅ 已完成（v2.6.9） |

### 复用基建配套批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**五组件逐链预算档**](./CHANGELOG.md#269---2026-11-26) | form/select / form/input / form/picker / basic/button… | ✅ 已完成（v2.6.9） |
| [**CDN 族包体积门禁**](./CHANGELOG.md#269---2026-11-26) | dist/cdn 11 族包逐档预算 + 覆盖 fail closed（新族包缺档 / 残档红灯） | ✅ 已完成（v2.6.9） |
| [**跨族边单向依赖登记 + 环检测**](./CHANGELOG.md#269---2026-11-26) | scripts/check-family-deps.mjs（Tarjan SCC + family-deps-）… | ✅ 已完成（v2.6.9） |
| [**select / invoice chevron 统一**](./CHANGELOG.md#269---2026-11-26) | 内联 path 改消费 @oas-ui/icons chevronDownPath，消除几何漂移 | ✅ 已完成（v2.6.9） |

### 文档站 SEO：语言机制去跳转化

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**语言机制去跳转化**](./CHANGELOG.md#269---2026-11-26) | 移除浏览器语言自动跳转（URL 即真源）；显式偏好深链跳转保留；语言提示条 + 导航分段切换器（中/EN）承接引导 | ✅ 已完成（v2.6.9） |
| [**SEO 产物**](./CHANGELOG.md#269---2026-11-26) | sitemap 每 URL 注入 git `<lastmod>`（浅克隆宁缺勿假）+ 补齐 x-default… | ✅ 已完成（v2.6.9） |

### 电商组件族 commerce

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**commerce 新族 10 件**](./CHANGELOG.md#269---2026-11-26) | oas-sku / oas-coupon / oas-submit-bar / oas-goods-action… | ✅ 已完成（v2.6.9） |

### 移动端与工具组件批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**form 族增补 4 件**](./CHANGELOG.md#269---2026-11-26) | oas-number-keyboard（含车牌键盘变体）/ oas-code-button… | ✅ 已完成（v2.6.9） |
| [**overlay / data / layout / feedback 增补 8 件**](./CHANGELOG.md#269---2026-11-26) | oas-share-sheet / oas-curtain；oas-rolling-text… | ✅ 已完成（v2.6.9） |

### schema-form

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**schema-form**](./CHANGELOG.md#269---2026-11-26) | JSON 声明式表单渲染层（DSL 全景调研 → 两轮设计评审 → V1a/V1b 实现两轮评审收口） | ✅ 已完成（v2.6.9，V1a+V1b 全量；V2 array-table/值变换待后续） |

### 问卷填写端缺口

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**矩阵题 / 排序题**](./CHANGELOG.md#269---2026-11-26) | oas-matrix（行×列矩阵选择，radio/checkbox 双模式）/ oas-rank（名次排序选择）——问… | ✅ 已完成（v2.6.9） |

### 可捞件与 schema-form 尾巴批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**oas-time-select / oas-drag**](./CHANGELOG.md#269---2026-11-26) | 配送时段选择（commerce 族）/ 自由拖拽浮块（overlay 族） | ✅ 已完成（v2.6.9） |
| [**schema-form 配置通道 + 补测**](./CHANGELOG.md#269---2026-11-26) | matrix/rank 经 uiSchema 数据配置（回纳已知控件表）+ 嵌套数组受控整写补测试 | ✅ 已完成（v2.6.9） |

## v2.6.8（2026-11-18）

### table 公共能力补齐批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**无限滚动 + cursor 分页**](./CHANGELOG.md#268---2026-11-18) | `infinite` 属性（scroll 底部自动 `load-more`）+ `appendRows()` 追加通道… | ✅ 已完成（v2.6.8） |
| [**服务端分组/聚合**](./CHANGELOG.md#268---2026-11-18) | server 行模型下 `groupBy` 协议 + 服务端聚合值 + 混合行渲染 + 层级折叠 | ✅ 已完成（v2.6.8） |
| [**数据层缓存**](./CHANGELOG.md#268---2026-11-18) | helper TTL/去重/后台刷新/purge/LRU 上界 + groupBy/cursor 键维度 | ✅ 已完成（v2.6.8） |
| [**渲染组织**](./CHANGELOG.md#268---2026-11-18) | `render-chunk` 时间切片（首帧 N 行 + rAF 逐帧追加 + 代次守卫） | ✅ 已完成（v2.6.8） |
| [**CSS 抽取**](./CHANGELOG.md#268---2026-11-18) | 内联样式分层拆分（style/base + features），逐字节等价、零视觉变化 | ✅ 已完成（v2.6.8） |
| [**server 导出全量 + 列序持久化**](./CHANGELOG.md#268---2026-11-18) | `exportRows()` 全量导出（宿主取数）+ 列序放行（行序仍禁用） | ✅ 已完成（v2.6.8） |

### table 缺口补齐续批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**infinite 缓冲上界与淘汰**](./CHANGELOG.md#268---2026-11-18) | 缓冲上界 `max-loaded-rows`（超界淘汰最旧行），防长会话内存线性增长 | ✅ 已完成（v2.6.8） |
| [**server 分组空值组表达**](./CHANGELOG.md#268---2026-11-18) | `groupKey` 空串/空值 = 空值组（渲染走既有「（空）」文案），不再剔除；测试 + 文档 | ✅ 已完成（v2.6.8） |
| [**server 全表合计行**](./CHANGELOG.md#268---2026-11-18) | `summary-scope="all"` 在 server 模式由宿主提供合计值（`summary-values`）… | ✅ 已完成（v2.6.8） |

### table 组合边界收口

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**table 组合边界收口**](./CHANGELOG.md#268---2026-11-18) | 分批 × print 全量输出；分批末帧滚动恢复与真实滚动优先… | ✅ 已完成（v2.6.8） |
| [**table WebKit 时序用例治理**](./CHANGELOG.md#268---2026-11-18) | 过滤面板触屏 / auto-height / fill-handle… | ✅ 已完成（v2.6.8） |

### gantt 任务网格面板批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**gantt 任务网格面板**](./CHANGELOG.md#268---2026-11-18) | `task-columns` 声明式多列（与 oas-table `columns` 契约同构） | ✅ 已完成（v2.6.8） |

### table 双形态批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**table 双形态（数据层公开 + 渲染扩展点完整化）**](./CHANGELOG.md#268---2026-11-18) | 公共库三档用户（开箱即用 / 自定义外观…） | ✅ 已完成（v2.6.8） |

### table server 行模型批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**table server 行模型（外部分页模式升级，缺口收窄版）**](./CHANGELOG.md#268---2026-11-18) | 数据不全在前端的企业场景：排序/过滤责任移交服务端。属性 `row-model`（`client` 缺省…） | ✅ 已完成（v2.6.8） |
| [**table 测试债捎带**](./CHANGELOG.md#268---2026-11-18) | `qa-regression/table.spec.ts` + `table-server.spec.ts` 断言质量… | ✅ 已完成（v2.6.8） |

### P1/P2 组件能力批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**kanban 列折叠与列合计**](./CHANGELOG.md#268---2026-11-18) | `collapsible`（默认关零变化）：列头折叠钮/窄条显示列名+卡片数/点击展开… | ✅ 已完成（v2.6.8） |
| [**list/sidebar 键盘重排**](./CHANGELOG.md#268---2026-11-18) | 焦点条目 Alt+↑/↓ 逐条移动 + `oas-reorder`/`oas-change` 新序事件… | ✅ 已完成（v2.6.8） |
| [**comment 输入与 resolve**](./CHANGELOG.md#268---2026-11-18) | 内置输入行（Enter 提交/Shift+Enter 换行，`oas-submit`） | ✅ 已完成（v2.6.8） |
| [**收件人 chips 输入（input 族）**](./CHANGELOG.md#268---2026-11-18) | 粘贴拆分（;/, /换行/空白）/Enter 成 chip/Backspace 回编辑/内联校验（非法邮箱红描边）… | ✅ 已完成（v2.6.8） |
| [**upload `capture`**](./CHANGELOG.md#268---2026-11-18) | 透传 file input capture（user/environment/在场=user），移动端直调相机；桌面忽略 | ✅ 已完成（v2.6.8） |
| [**code 语言扩充**](./CHANGELOG.md#268---2026-11-18) | +sh/bash/python/sql/diff/markdown/yaml（既有正则架构内扩展，零第三方库） | ✅ 已完成（v2.6.8） |
| [**countdown 后台记账语义**](./CHANGELOG.md#268---2026-11-18) | 验证 document.hidden 漂移→时间戳记账 + visibilitychange 校正无跳变… | ✅ 已完成（v2.6.8） |
| [**equation 编辑实时预览**](./CHANGELOG.md#268---2026-11-18) | 焦点编辑态输入 LaTeX → 实时/失焦渲染预览；value 双通道；失败回退源码 + devWarn；Esc 取消 | ✅ 已完成（v2.6.8） |

### P0 组件能力批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**scheduler 冲突校验 + 时刻块键盘可达**](./CHANGELOG.md#268---2026-11-18) | 新属性 `conflict-check`（opt-in）：同日同时段重叠检测（半开区间纯函数） | ✅ 已完成（v2.6.8） |
| [**chart 横向条 + 自定义 tooltip（opt-in）**](./CHANGELOG.md#268---2026-11-18) | `type="horizontal-bar"`（数值轴底部/分类左缘/RTL 不镜像） | ✅ 已完成（v2.6.8） |
| [**oas-scanner 新组件（data 组）**](./CHANGELOG.md#268---2026-11-18) | 相机扫码：`active` 驱动 getUserMedia + 原生 `BarcodeDetector`（不引第三方解） | ✅ 已完成（v2.6.8） |
| [**oas-signature 新组件（data 组）**](./CHANGELOG.md#268---2026-11-18) | 签名板：canvas 笔迹（pointer 捕获/touch-action none/DPR 倍率/token 实色解） | ✅ 已完成（v2.6.8） |

### SSR 与文档工程批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**SSR 与文档工程批**](./CHANGELOG.md#268---2026-11-18) | `@oas-ui/ssr/polyfill` 新子路径（Firefox DSD 运行期注入伴侣…） | ✅ 已完成（v2.6.8） |

### 源码卫生守卫批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**源码卫生守卫三维度**](./CHANGELOG.md#268---2026-11-18) | `qa:audit:check` 新增未使用 CSS 类 / 魔法间距… | ✅ 已完成（v2.6.8） |

### password-strength 组件

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**oas-password-strength**](./CHANGELOG.md#268---2026-11-18) | 密码强度独立指示组件（不包裹输入框）：`for` 关联 / slot 自动发现密码输入… | ✅ 已完成（v2.6.8） |

## v2.6.7（2026-11-08）

### 工具链

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**开发/CI 运行时升级到 Node 26 LTS**](./CHANGELOG.md#267---2026-11-08) | `.nvmrc` 24.22.2 → **26.13.0**（Active LTS，2026-10-28 起…） | ✅ 已完成（v2.6.7） |
| [**依赖升级到当前最新（无 major）**](./CHANGELOG.md#267---2026-11-08) | `pnpm outdated -r` 清零：biome 2.6.4 / vitest 5.1.0… | ✅ 已完成（v2.6.7） |

### 需求单立项批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**tree 虚拟滚动**](./CHANGELOG.md#267---2026-11-08) | `virtual`/`item-height` + 1 万节点验证… | ✅ 已完成（v2.6.7） |
| [**upload 三件套**](./CHANGELOG.md#267---2026-11-08) | `storage-key` 持久化 + form 一等公民 + 错误摘要条（4 key ×10 语言） | ✅ 已完成（v2.6.7） |
| [**范围预设与技能**](./CHANGELOG.md#267---2026-11-08) | date-picker `ranges` + 倒置交换 + confirm start/end… | ✅ 已完成（v2.6.7） |
| [**gantt 资源池**](./CHANGELOG.md#267---2026-11-08) | `pool` 超配检测 + `oas-resource-conflict` 幂等事件… | ✅ 已完成（v2.6.7） |
| [**table 三 L3**](./CHANGELOG.md#267---2026-11-08) | pivot/value-format/query 按需子路径（61 单测 + 3 预算档） | ✅ 已完成（v2.6.7） |
| [**组合配方**](./CHANGELOG.md#267---2026-11-08) | recipes：Action Sheet / 终端 / JSON 对照（零组件改动） | ✅ 已完成（v2.6.7） |
| [**command 多级导航**](./CHANGELOG.md#267---2026-11-08) | `children` + `levelLoader`、面包屑、Esc/→/← 逐级、`oas-navigate` | ✅ 已完成（v2.6.7） |
| [**负荷视图**](./CHANGELOG.md#267---2026-11-08) | `show-resource-load` 面板 + `computeResourceLoad` L3（19 单测）… | ✅ 已完成（v2.6.7） |
| [**values-change**](./CHANGELOG.md#267---2026-11-08) | upload detail 加 value 键 + NO_WRITEBACK 防回环（9 单测含无回环证据） | ✅ 已完成（v2.6.7） |
| [**axe 扩 guide**](./CHANGELOG.md#267---2026-11-08) | 26 页全扫 9 组修复（含 checkbox 组件级 aria-label 镜像）；baselineKey 消歧 | ✅ 已完成（v2.6.7） |
| [**form 链审计**](./CHANGELOG.md#267---2026-11-08) | 无安全冗余；core 子路径导出=架构级候选；form 行文案待版本刷新 | ✅ 已完成（v2.6.7） |
| [**WSL 容器模式**](./CHANGELOG.md#267---2026-11-08) | `--container` wslc 模式（.nvmrc 推导镜像…） | ✅ 已完成（v2.6.7） |
| [**fill-handle 批**](./CHANGELOG.md#267---2026-11-08) | table 拖拽填充柄（auto 语义序列推导 + 真浏览器两层根因修复 + 三引擎 e2e 8 条；默认链零增量…） | ✅ 已完成（v2.6.7） |
| [**批（gantt 性能债）**](./CHANGELOG.md#267---2026-11-08) | 超配检测扫描线化（等价性对拍实证）+ 负荷面板桶条列虚拟化（列窗口同源数学）；gantt 链持平 | ✅ 已完成（v2.6.7） |
| [** gantt 超配自动排程避让（B 路线）**](./CHANGELOG.md#267---2026-11-08) | `levelConflicts()` 方法 + 纯引擎 gantt-level.ts（判据同源）… | ✅ 已完成（v2.6.7） |
| [**批（a11y 与降耗重验）**](./CHANGELOG.md#267---2026-11-08) | 六组件 aria-labelledby 镜像（axe 终审零违规） | ✅ 已完成（v2.6.7） |
| [**pool 可选化批**](./CHANGELOG.md#267---2026-11-08) | ResourcePool 双通道（createResourcePool 实例隔离 + gantt）… | ✅ 已完成（v2.6.7） |
| [**gantt 资源增强批**](./CHANGELOG.md#267---2026-11-08) | 分配编辑（编辑弹窗配方+未登记只读 chip）+ `levelConflicts` reassign 改派模式（日期不） | ✅ 已完成（v2.6.7） |
| [**scheduler 视图批**](./CHANGELOG.md#267---2026-11-08) | `view="resource-timeline"` 第 7 档：行=资源/连续日轴跨多天/事件跨列横条… | ✅ 已完成（v2.6.7） |
| [**gantt 模块化批**](./CHANGELOG.md#267---2026-11-08) | 7390→5161 行四模块拆分（style/types/utils/helpers；API 零漂移…） | ✅ 已完成（v2.6.7） |
| [**oas-mdca 消费反馈批**](./CHANGELOG.md#267---2026-11-08) | menubar action 收起 + keep-open 例外 + shortcuts-in-editable… | ✅ 已完成（v2.6.7） |
| [**Z12-Z15 长尾收口批**](./CHANGELOG.md#267---2026-11-08) | reassign 候选日历过滤 + 冲突检测入口去重 + SSR/引用相等文档… | ✅ 已完成（v2.6.7） |
| [**审查修复批（v2.6.6 后 review 收口）**](./CHANGELOG.md#267---2026-11-08) | 跨根可访问名实质修复（二次修正）+ row-auto-height 三缺陷（回填跳/ 隐藏可见）… | ✅ 已完成（v2.6.7） |
| [**table 补齐小批**](./CHANGELOG.md#267---2026-11-08) | TSV/CSV 导入 L3 helper（`data/table/import`：嗅探 + RFC 4180 状态机）… | ✅ 已完成（v2.6.7） |

### 决策批：再捞待决项按原则清零

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**外点关闭统一通道全库迁移**](./CHANGELOG.md#267---2026-11-08) | shared/outside-dismiss 双通道（click + coarse pointerup）扩到 19 组… | ✅ 已完成（v2.6.7） |
| [**table 滚动竞态修复**](./CHANGELOG.md#267---2026-11-08) | 真实根因=浏览器焦点 reveal 延迟覆盖同帧键盘写入… | ✅ 已完成（v2.6.7） |
| [**gantt 冲突行对比度 + 预算再定档**](./CHANGELOG.md#267---2026-11-08) | conflict 默认色 danger→danger-text（light 4.54…） | ✅ 已完成（v2.6.7） |
| [**小额债清零**](./CHANGELOG.md#267---2026-11-08) | core 表单 label 移除后回退名立即写回（空窗消除） | ✅ 已完成（v2.6.7） |

### 再捞清零批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**WebKit 全量 e2e + 6 处跨引擎缺陷修复**](./CHANGELOG.md#267---2026-11-08) | webkit project 放开为全量 qa-regression（1276 用例） | ✅ 已完成（v2.6.7） |
| [**forced-colors 焦点环库级批**](./CHANGELOG.md#267---2026-11-08) | 88 组件 `@media (forced-colors: active)` 焦点兜底（CanvasText 1px）… | ✅ 已完成（v2.6.7） |
| [**i18n 8 语言补译 + placeholder 守卫**](./CHANGELOG.md#267---2026-11-08) | jsonViewer/diffViewer/gantt/resource 30 key 英文残留补译（ja/ko/de） | ✅ 已完成（v2.6.7） |
| [**测试机制批（断言 lint / WSL 通道 / soak / gantt 审计）**](./CHANGELOG.md#267---2026-11-08) | qa:audit 新增 os-absolute-assertions 维度（存量 79→40，CI 增量上限） | ✅ 已完成（v2.6.7） |

### 交互补全与文档批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**D1-4：多行/动态行高（三件套）**](./CHANGELOG.md#267---2026-11-08) | ① 非虚拟多行文档口径 + e2e 固化（探针实证现状已可用）② 虚拟截断 + wrap 三态列定义（修长文本撑破定高） | ✅ 已完成（v2.6.7） |
| [**D1-3：windowed × 树形懒装载（hasChildren 契约）**](./CHANGELOG.md#267---2026-11-08) | 拍平模型坐标口径不变：切片行 hasChildren 元数据触发树形模式… | ✅ 已完成（v2.6.7） |
| [**D1-2：table/audit 审计记录器（helper 型 L3）**](./CHANGELOG.md#267---2026-11-08) | 订阅 oas-edit 事件流按 行 key×列 环形记录 旧值→新值+原始形态+时间戳… | ✅ 已完成（v2.6.7） |
| [**D1-1：编辑校验收口（validate 文档化 + oas-edit-invalid + 视觉修复）**](./CHANGELOG.md#267---2026-11-08) | 列 validate 拦截能力此前已实现但零文档；补事件（detail.message） | ✅ 已完成（v2.6.7） |
| [**D1：table 结构级渲染能力（structural-render，注册型 L3）**](./CHANGELOG.md#267---2026-11-08) | 表头行/表头叶子格/正文行/正文单元格四槽结构接管（「内容级 render 管不了结构」的补位通道）：默认装配后调用… | ✅ 已完成（v2.6.7） |
| [**D2：L1 主链归因审计批**](./CHANGELOG.md#267---2026-11-08) | 全量入口 / table 默认 / form… | ✅ 已完成（v2.6.7） |
| [**resource 直方图行 hover 补齐**](./CHANGELOG.md#267---2026-11-08) | `.row.load` 与泳道行同口径 hover（用户反馈驱动：直方图区与泳道区观感不一致） | ✅ 已完成（v2.6.7） |
| [**框架集成指南补强（guide/frameworks，zh/en）**](./CHANGELOG.md#267---2026-11-08) | 新增「全局属性劫持（`title`）」小节（React property 不落 attribute → ref）… | ✅ 已完成（v2.6.7） |

### i18n 语言代码归一 + 多语言扩充

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**BCP 47 归一/别名 + 7 个语言包（`zh-Hant` / `pt-BR` / `hi` / `th` / `uk` / `he` / `fa`）**](./CHANGELOG.md#267---2026-11-08) | 新增 core `normalizeLocaleTag`… | ✅ 已完成（v2.6.7） |

### select chip 形态

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**`oas-select` chip 形态 + Option 首元素字段（属性面板编辑模式组件化）**](./CHANGELOG.md#267---2026-11-08) | `variant` 第 4 值 `chip`：紧凑胶囊触发器（高 24px 走… | ✅ 已完成（v2.6.7） |

## v2.6.6（2026-11-01）

### menubar 可编辑焦点 shortcut 开关

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**`oas-menubar` 可编辑焦点 shortcut 开关（`editable-shortcuts`）**](./CHANGELOG.md#266---2026-11-01) | 新属性控制可编辑焦点（`input` / `textarea` / `select`…） | ✅ 已完成（v2.6.6） |

### gantt / resource 二期核心扩展批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**gantt / resource 二期核心扩展（4 项 opt-in，默认关）**](./CHANGELOG.md#266---2026-11-01) | ① gantt `show-effort` 工时列：行标签区两列（名称 \| 工时） | ✅ 已完成（v2.6.6） |

### gantt / resource Pro helper 分包批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**6 个按需 helper 子路径（gantt / resource Pro 分包一期）**](./CHANGELOG.md#266---2026-11-01) | `@oas-ui/ui/data/gantt/export`（toCsv：拍平 + 默认列 + CSV 转义）… | ✅ 已完成（v2.6.6） |

### 测试质量：qa:audit 还债

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**固定等待清理 + 弱断言全量还债**](./CHANGELOG.md#266---2026-11-01) | `waitForTimeout` **440 → 26**（四批；26 处全部为已登记例外——时间流逝语义…） | ✅ 已完成（v2.6.6） |

### issue 反馈批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**`oas-select` 选项图标（`Option.icon`）**](./CHANGELOG.md#266---2026-11-01) | `options` JSON 与 `<oas-option icon>` 支持 `@oas-ui/icons` 图标名… | ✅ 已完成（v2.6.6） |
| [**文档站 issue 反馈收口**](./CHANGELOG.md#266---2026-11-01) | 组件侧栏数据抽离 `sidebar.ts` 单一数据源，中文/英文侧栏与总览页保留语义分组… | ✅ 已完成（v2.6.6） |
| [**`oas-gantt` 斑马纹 × 周末/假日列视觉修正**](./CHANGELOG.md#266---2026-11-01) | 周末/假日列底色改相对 `--oas-color-bg` 的不透明混合，斑马行上的周末/假日列不再吸收条纹色… | ✅ 已完成（v2.6.6） |
| [**`oas-gantt` 行高对齐修正**](./CHANGELOG.md#266---2026-11-01) | `row-height` 属性映射 `--oas-gantt-row-height`（与 height 属性同协议） | ✅ 已完成（v2.6.6） |
| [**`oas-gantt` / `oas-resource` 行 hover（默认开，`hover="false"` 关闭）**](./CHANGELOG.md#266---2026-11-01) | 鼠标移入行名/任务条（gantt）或泳道（resource）整行点亮，左右同底色… | ✅ 已完成（v2.6.6） |

### Bubble 气泡尾巴

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**`oas-bubble` opt-in 尾巴（`tail`）**](./CHANGELOG.md#266---2026-11-01) | `tail="none"（默认）\| "auto" \| "start" \| "end"`：`auto` 跟随有效对… | ✅ 已完成（v2.6.6） |

### 包体止损批

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**i18n 默认语言包按家族切片（包体止损）**](./CHANGELOG.md#266---2026-11-01) | 内置 zh-CN 拆成 9 个家族切片（basic / conversation / data…） | ✅ 已完成（v2.6.6） |
| [**4 条贴边链预算重定档（包体止损）**](./CHANGELOG.md#266---2026-11-01) | 对 `table/advanced`（7.8/8.0）、`table/range`（11.9/13） | ✅ 已完成（v2.6.6） |

### 发布门禁机械化

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**发布核查机械化（五层清单落地为工具）**](./CHANGELOG.md#266---2026-11-01) | ① `pnpm release:rehearse`：直接解析 `.github/workflows/ci.yml` 的… | ✅ 已完成（v2.6.6） |

## v2.6.5（2026-10-31）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**工作台悬浮面板 `oas-floating-panel`（Task 12）**](./CHANGELOG.md#265---2026-10-31) | 新增 workbench 族非模态悬浮面板：`open` / `rect` / `panel-title`… | ✅ 已完成（v2.6.5） |
| [**Next / Nuxt 生产 fixture 与真实浏览器性能基线（Task 11）**](./CHANGELOG.md#265---2026-10-31) | `packages/ssr/fixtures/{next,nuxt}` 独立依赖图（各自 lockfile…） | ✅ 已完成（v2.6.5） |
| [**Next 16 `OasRegistry` 服务端求值适配（Task 11 follow-up，维护批落地）**](./CHANGELOG.md#265---2026-10-31) | `@oas-ui/next` 的`OasRegistry` 模块顶层副作用改为浏览器守卫下的动态导入（… | ✅ 已完成（v2.6.5） |
| [**工具链：CI/CD 升级 Node 24 LTS（22.18.0 → 24.22.2）**](./CHANGELOG.md#265---2026-10-31) | `.nvmrc` 升 Node 24 LTS Krypton 线最新 patch… | ✅ 已完成（v2.6.5） |
| [**维护批 ：SSR 快照确定性全量收口 + splitter 折叠语义收紧**](./CHANGELOG.md#265---2026-10-31) | ① 全部含 id 输出的白名单组件（全量 17 个： 已收 index-bar / picker…） | ✅ 已完成（v2.6.5） |
| [**字节格式化 helper 与 Upload IEC 迁移（Task 9C）**](./CHANGELOG.md#265---2026-10-31) | 新增 `@oas-ui/core/format-byte` 纯函数… | ✅ 已完成（v2.6.5） |
| [**SSR 白名单收口九件与跨引擎 DSD（Task 10）**](./CHANGELOG.md#265---2026-10-31) | `@oas-ui/ssr` 白名单 165 → 174… | ✅ 已完成（v2.6.5） |
| [**相对时间展示组件（Task 9B）**](./CHANGELOG.md#265---2026-10-31) | 新增独立 `oas-relative-time`（data 族）：`value` 接受 epoch 毫秒… | ✅ 已完成（v2.6.5） |
| [**无限滚动 headless 控制器（Task 9A）**](./CHANGELOG.md#265---2026-10-31) | 新增 `@oas-ui/ui/layout/scroll-area/infinite` 无渲染控制器… | ✅ 已完成（v2.6.5） |
| [**Splitter opt-in 尺寸持久化（Task 8B）**](./CHANGELOG.md#265---2026-10-31) | 新增 `storage-key`：无 key 零存储访问；版本化快照覆盖 legacy `percent`… | ✅ 已完成（v2.6.5） |
| [**主题组合收口（final fix wave）**](./CHANGELOG.md#265---2026-10-31) | back-top：`theme="light"` 维持「浅色表面」文档语义（暗色页默认白底，不改回隐式继承） | ✅ 已完成（v2.6.5） |
| [**ThemeEditor light/dark 双套编辑与原子导入导出**](./CHANGELOG.md#265---2026-10-31) | 新增 `editing-theme`（默认/非法回落 light…） | ✅ 已完成（v2.6.5） |
| [**ConfigProvider 系统自动主题与可选存储**](./CHANGELOG.md#265---2026-10-31) | 新增 `theme="system"`（requested/effective 分离…） | ✅ 已完成（v2.6.5） |
| [**switch 玻璃轨道内文案 36 格对比度矩阵**](./CHANGELOG.md#265---2026-10-31) | 2 主题 × 2 checked × 3 真实底色（页面/灰卡/`bg-elevated`）× 3 交互态（静止）… | ✅ 已完成（v2.6.5） |
| [**table/detail selectByKey 等待**](./CHANGELOG.md#265---2026-10-31) | 未命中等待改为显式 `waitForRow` opt-in：默认 windowed 未命中恢复 no-op（保留选中）… | ✅ 已完成（v2.6.5） |
| [**异步选中与视觉窗口协议**](./CHANGELOG.md#265---2026-10-31) | table/detail `selectByKey` 显式 `waitForRow` + `AbortSignal`… | ✅ 已完成（v2.6.5） |
| [**table/range tabindex 所有权**](./CHANGELOG.md#265---2026-10-31) | 禁用 range 仅在仍持有最后写入值时恢复原 tabindex；拥有期间外部改写保留外部值… | ✅ 已完成（v2.6.5） |
| [**advanced windowed source 维护**](./CHANGELOG.md#265---2026-10-31) | 覆盖判定改读表格当前切片（外部清空/替换 data、换窗后重新拉取） | ✅ 已完成（v2.6.5） |
| [**table windowed × `row.expand` 视觉槽位**](./CHANGELOG.md#265---2026-10-31) | 双坐标记账（数据行号 abs / 视觉 flow）：行内嵌 expand 占独立视觉槽位，滚动总高稳定不漂移… | ✅ 已完成（v2.6.5） |
| [**JSON 查看器渲染热路径**](./CHANGELOG.md#265---2026-10-31) | 滚动/键盘/`scrollToPath` 复用可见行；行渲染签名命中跳过 DOM 重建… | ✅ 已完成（v2.6.5） |
| [**table/core 迁移准备**](./CHANGELOG.md#265---2026-10-31) | 编辑能力/晚加入测试改走默认入口 `@oas-ui/ui/data/table`… | ✅ 已完成（v2.6.5） |
| [**sidebar 嵌套头像行首槽位**](./CHANGELOG.md#265---2026-10-31) | 带头像的嵌套子项隐藏空图标占位，避免重复间距；普通无图标子项保留 18px 缩进占位 | ✅ 已完成（v2.6.5） |
| [**SSR locale 请求局部化**](./CHANGELOG.md#265---2026-10-31) | 显式 `opts.locale` 只影响本次调用及嵌套子树：本次调用独立临时 config-provider 就近注入… | ✅ 已完成（v2.6.5） |
| [**Release 同 SHA 质量门禁**](./CHANGELOG.md#265---2026-10-31) | release workflow 拆为 verify-quality → publish：verify 只接受同… | ✅ 已完成（v2.6.5） |
| [**CDN i18n（组件内置文案切换）**](./CHANGELOG.md#265---2026-10-31) | 主入口 `@oas-ui/ui` 与 9 个 CDN 族包新增唯一 registry 透传导出 `setLocale`… | ✅ 已完成（v2.6.5） |
| [**form/combobox 未升级读取**](./CHANGELOG.md#265---2026-10-31) | `oas-form` 读取文档序中尚未升级的 `oas-combobox` 时按空值 `''` 处理… | ✅ 已完成（v2.6.5） |
| [**chart 小数刻度与标签留白**](./CHANGELOG.md#265---2026-10-31) | 新建内部 `data/chart/ticks.ts`（`{max,step,values}`）：nice 步长序列仅… | ✅ 已完成（v2.6.5） |

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**移除 table/core 别名**](./CHANGELOG.md#265---2026-10-31) | 删除 `@oas-ui/ui/data/table/core`… | ✅ 已完成（v2.6.5 发布；经批准的 minor 单点例外） |

## v2.6.4（2026-10-26）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [** JSON 查看器**](./CHANGELOG.md#264---2026-10-26) | 新组件`oas-json-viewer`（data 族）：`data`/`text` 双通道、折叠树、搜索… | ✅ 已发布 v2.6.4 |
| [**文本 Diff 查看器**](./CHANGELOG.md#264---2026-10-26) | 新组件`oas-diff-viewer`（data 族）：`old-text`/`new-text` 双文本… | ✅ 已发布 v2.6.4 |
| [**日志 ANSI（可行子集）**](./CHANGELOG.md#264---2026-10-26) | `oas-log` 新增 opt-in `ansi`：16 / 256 / truecolor 前景背景、常用样式… | ✅ 已发布 v2.6.4 |
| [**文件浏览器 recipe**](./CHANGELOG.md#264---2026-10-26) | `oas-tree directory` + 宿主工具栏 / 面包屑 / 选中路径… | ✅ 已发布 v2.6.4 |
| [**数据网格高级能力**](./CHANGELOG.md#264---2026-10-26) | 新增`@oas-ui/ui/data/table/advanced` 纯函数入口：透视、安全公式列、查询构建器… | ✅ 已发布 v2.6.4 |
| [** Pro 能力（第一批）**](./CHANGELOG.md#264---2026-10-26) | `@oas-ui/ui/data/table/format` 条件格式（规则引擎 + 单元格/整行装饰） | ✅ 已发布 v2.6.4 |
| [** Pro 能力（第二批）**](./CHANGELOG.md#264---2026-10-26) | `@oas-ui/ui/data/table/range` 区域选择 + TSV 剪贴板（行键锚定 / 键盘扩展…） | ✅ 已发布 v2.6.4 |
| [** Pro 能力（第三批）**](./CHANGELOG.md#264---2026-10-26) | range 剪贴板闭环（表头复制/cut/写回/填充柄/多选区/键盘窗口）、history 受控记录与事务… | ✅ 已发布 v2.6.4 |
| [**table 默认入口语义切换**](./CHANGELOG.md#264---2026-10-26) | `@oas-ui/ui/data/table` 改为基础表格（不含 edit） | ✅ 已发布 v2.6.4 |

## 独立项目（不纳入 v2.6.4）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [** Markdown 渲染器**](./CHANGELOG.md) | 独立项目`oas-markdown`：安全… | 🚧 v0.1 已启动（独立仓） |

## v2.6.3（2026-10-22）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| [**date-picker 范围手输**](./CHANGELOG.md#263---2026-10-22) | `daterange` / `datetimerange` / `monthrange`… | ✅ 已发布 v2.6.3 |
| [**sidebar 行内容**](./CHANGELOG.md#263---2026-10-22) | `renderLabel` property 函数通道，Node/字符串/null 三态… | ✅ 已发布 v2.6.3 |
| [**barcode 扩展码制**](./CHANGELOG.md#263---2026-10-22) | GS1-128 / UPC-E / Codabar / MSI；保留原 6 码制与 `format` 回退 | ✅ 已发布 v2.6.3 |
| [**scheduler 跨日连续条与重复扩展**](./CHANGELOG.md#263---2026-10-22) | 周视图全天连续条 + 横向拖动；`byMonth` / `byMonthDay` / `bySetPos`… | ✅ 已发布 v2.6.3 |
| [**scheduler 跨日终点缩放 + 起止编辑 + 单步撤销**](./CHANGELOG.md#263---2026-10-22) | 末端手柄/`Alt+←→` 只改 `endDate`，重叠条分层；时间块顶缘改 `start`（15 分钟吸附） | ✅ 已发布 v2.6.3 |
| [**gantt 项目分组与偏差徽标**](./CHANGELOG.md#263---2026-10-22) | `project` + `group-by-project` 合成项目根摘要… | ✅ 已发布 v2.6.3 |
| [**resource 利用率与日历交换**](./CHANGELOG.md#263---2026-10-22) | `computeUtilization` / `suggestAssignments`… | ✅ 已发布 v2.6.3 |
| [**scheduler 资源分组与第二时区**](./CHANGELOG.md#263---2026-10-22) | `resources[].group` 分组标题行 + `secondary-timezone` 第二时区刻度 | ✅ 已发布 v2.6.3 |
| [**gantt 内建撤销/重做**](./CHANGELOG.md#263---2026-10-22) | opt-in `history` + `undo` / `redo`… | ✅ 已发布 v2.6.3 |
| [**resource 热力图与技能矩阵**](./CHANGELOG.md#263---2026-10-22) | `heatmap` 热力格/图例/title + `skill-matrix` 技能矩阵视图 | ✅ 已发布 v2.6.3 |
| [**scheduler 定时跨日连续条 + 日期窗口 recipe**](./CHANGELOG.md#263---2026-10-22) | 定时跨日事件顶部连续条（带时刻标签）+ 宿主日期窗口取数示例 | ✅ 已发布 v2.6.3 |
| [**gantt 逐资源日历/班次**](./CHANGELOG.md#263---2026-10-22) | `resources` + `GanttTask.resources`… | ✅ 已发布 v2.6.3 |
| [**conversation prompt-input**](./CHANGELOG.md#263---2026-10-22) | 新组件：多行自增高、提交/停止、建议项、附件/操作/页脚插槽 | ✅ 已发布 v2.6.3 |
| [**scheduler 日期窗口托管协议**](./CHANGELOG.md#263---2026-10-22) | `range-start` / `range-end` + `oas-range-request`，按视图可见范围请求 | ✅ 已发布 v2.6.3 |
| [**AI 会话接入 recipe**](./CHANGELOG.md#263---2026-10-22) | prompt-input + message-scroller 流式/停止/失败重试示例 | ✅ 已发布 v2.6.3 |
| [**API methods 扫描 + WebKit 抽样**](./CHANGELOG.md#263---2026-10-22) | `api:scan/api:gen` 输出方法表；WebKit smoke 子集纳入 e2e | ✅ 已发布 v2.6.3 |
| [**AI 会话流式可访问性**](./CHANGELOG.md#263---2026-10-22) | `message-scroller.announce` 独立 status 区… | ✅ 已发布 v2.6.3 |
| [**废弃 API 台账**](./CHANGELOG.md#263---2026-10-22) | `docs/deprecations.json` + `deprecations:check`… | ✅ 已发布 v2.6.3 |
| [**conversation 消息操作与工具调用**](./CHANGELOG.md#263---2026-10-22) | `oas-message-actions` + `oas-tool-call`；操作只派发事件，工具卡只展示数据 | ✅ 已发布 v2.6.3 |
| [**resource 容量日历 / 技能匹配 / 均载**](./CHANGELOG.md#263---2026-10-22) | 逐日容量 + 半天/假日 + `requiredSkills` + priority 均载 | ✅ 已完成（v2.6.3） |
| [**gantt 截止日 / 浮时 / 基线差异**](./CHANGELOG.md#263---2026-10-22) | `deadline` / `show-float`（总浮时·自由浮时）/ `baseline` 差异 | ✅ 已完成（v2.6.3） |
| [**scheduler 资源行窗口 / 打印**](./CHANGELOG.md#263---2026-10-22) | `windowed` / `total` / `window-start` + 打印视图 | ✅ 已完成（v2.6.3） |

## 早期版本（v1.0.0 及更早，每行一版）

| 版本        | 内容                                                                                                                                                                                                                                                       | 状态      |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| [**v0.1.0**](./CHANGELOG.md) | 工程骨架：monorepo（pnpm）+ Vite library 构建 + Vitest + Playwright… | ✅ 已完成 |
| [**v0.2.0**](./CHANGELOG.md) | 地基组件：icon（SVG 集+按需）、tag、badge、space、divider、link… | ✅ 已完成 |
| [**v0.3.0**](./CHANGELOG.md) | 表单组 I：input、textarea、checkbox、radio、switch、slider… | ✅ 已完成 |
| [**v0.4.0**](./CHANGELOG.md) | 表单组 II：select（单选/多选）、auto-complete、cascader、tree-select… | ✅ 已完成 |
| [**v0.5.0**](./CHANGELOG.md) | 反馈组：message、notification（命令式 API）、modal + confirm、drawer… | ✅ 已完成 |
| [**v0.6.0**](./CHANGELOG.md) | 浮层基础设施：定位引擎 + 焦点陷阱 + tooltip、popover、dropdown、menu… | ✅ 已完成 |
| [**v0.7.0**](./CHANGELOG.md) | 导航与布局：tabs、pagination、steps、segmented、affix、splitter、flex… | ✅ 已完成 |
| [**v0.8.0**](./CHANGELOG.md) | 数据展示重头：table（排序/分页/空态/loading/多选）、tree、card、avatar、image… | ✅ 已完成 |
| [**v0.9.0**](./CHANGELOG.md) | 主题与可访问性收官：多主题（light/dark/高对比）+ 自定义主题文档 + 全组件 axe 无障碍审计… | ✅ 已完成 |
| [**v0.10.0**](./CHANGELOG.md) | 国际化：locale registry（`@oas-ui/i18n`…） | ✅ 已完成 |
| [**v0.11.0**](./CHANGELOG.md) | 框架级容器（自 v1.6 前移）：config-provider（全局注入 locale/size/theme…） | ✅ 已完成 |
| [**v1.0.0**](./CHANGELOG.md#100---2026-08-08) | 正式发布：npm 发布、文档站上线、CHANGELOG、贡献指南、SSR 边界策略文档 | ✅ 已完成 |

> v1.0 核心集约 68 件，覆盖通用组件库高频部分；长尾按下列 v1.x 版本推进至 100% 覆盖（约 115~120 件）。

## v1.x–v2.6.2（每行一版，细节见链接）

| 版本 | 内容 | 状态 |
| --- | --- | --- |
| [**v1.1**](./CHANGELOG.md) 基础补充 | button-group、label、kbd、visually-hidden；增强：flex→wrap/stack… | ✅ 已完成 |
| [**v1.2**](./CHANGELOG.md) 日期时间族 | date-picker、time-picker、calendar、countdown、statistic | ✅ 已完成 |
| [**v1.3**](./CHANGELOG.md) 表单增强 | upload、transfer、mentions、color-picker、toggle-button… | ✅ 已完成 |
| [**v1.4**](./CHANGELOG.md) 数据增强 | virtual-list、table 固定列/虚拟滚动、tree 虚拟化、image-preview、qrcode… | ✅ 已完成 |
| [**v1.5**](./CHANGELOG.md) 命令与导航增强 | command（命令面板）、menubar、navigation-menu、toolbar、scroll-area… | ✅ 已完成 |
| [**v1.6**](./CHANGELOG.md) 内容与展示长尾 | chart、code、log、marquee、number-animation、gradient-text… | ✅ 已完成 |
| [**v1.7**](./CHANGELOG.md) 框架级容器长尾 | theme-editor、bottom-navigation、sidebar… | ✅ 已完成 |
| [**v1.8**](./CHANGELOG.md) 收尾 | combobox（可过滤单选组合框，区别于 select/auto-complete 定位）+ 文档站中英双语与完善… | ✅ 已完成 |
| [**v1.9**](./CHANGELOG.md) SSR/DSD + 发布冲刺 | 第一阶段 ✅：ssr 渲染器 + Node-safe 入口 + 白名单试点。第二阶段 ✅：真水合、闪动治理… | ✅ 已完成 |
| [**v1.9.1**](./CHANGELOG.md#191---2026-08-13) | 工程性能（v1.9 PATCH）：e2e 大文件并行化——demo-coverage 10.4min→38s… | ✅ 已完成 |
| [**v2.0**](./CHANGELOG.md) 能力补齐第一批 | P0：upload 照片墙（picture-card/picture）+ 拖拽 + oas-exceed/oas-… | ✅ 已完成 |
| [**v2.1**](./CHANGELOG.md) basic 族组件增强 | button 增强（variant 形态/color/wave/auto-insert-space/circle）… | ✅ 已完成 |
| [**v2.1.1**](./CHANGELOG.md#211---2026-08-20) | 文档补丁（组件 API 零变更）：8 个发布包 README 中英双语化（单文件双语言）… | ✅ 已完成 |
| [**v2.1.2**](./CHANGELOG.md#212---2026-08-20) | 集成反馈第二批（菜单族）：menubar/menu 多组单选独立勾选（`value` 支持 JSON 对象按组 id）… | ✅ 已完成 |
| [**v2.1.3**](./CHANGELOG.md#213---2026-08-21) | Tabs 能力补齐：disabled/size 五档/centered/justified/溢出滚动+箭头/more… | ✅ 已完成 |
| [**v2.1.4**](./CHANGELOG.md#214---2026-08-22) | basic 族 12 组件复核补齐（能力补齐）：button（icon-end 双侧/loading 保宽+文本+异步） | ✅ 已完成 |
| [**v2.1.5**](./CHANGELOG.md#215---2026-08-22) | menu/dropdown/contextmenu 能力补齐：menu（checkbox 多选项/danger）… | ✅ 已完成 |
| [**v2.2.2**](./CHANGELOG.md) | 导航与浮层族 11 组件能力补齐（全量）：tooltip（placement 12 向/trigger 多选/延迟分离） | ✅ 已完成 |
| [**v2.2.3**](./CHANGELOG.md#223---2026-08-25) | 导航与浮层族复核批：tooltip/popover 之外 9 件按组件深挖流程复核——tour 7 缺陷修复… | ✅ 已完成 |
| [**v2.2.4**](./CHANGELOG.md#224---2026-08-25) | layout 域深挖批（实测第三批）：**tabs** 右键操作菜单 context-menu（新建/关闭/关闭其他）… | ✅ 已完成 |
| [**v2.2.5**](./CHANGELOG.md#225---2026-08-26) | 双通道推广 + sidebar 深挖批：**子元素声明式通道三批 12 组件**（导航系 menu/menubar）… | ✅ 已完成 |
| [**v2.2.6**](./CHANGELOG.md#226---2026-08-26) | sidebar 内置图标配 iconColor 生效修复（path 的 currentColor 替换）+ 图标着色… | ✅ 已完成 |
| [**v2.2.7**](./CHANGELOG.md#227---2026-08-27) | table 组件能力补齐（列显隐/列拖拽重排/列宽/多列排序/序号列/省略号/多级表头/内置分页/列过滤/合并单元格）… | ✅ 已完成 |
| [**v2.2.8**](./CHANGELOG.md#228---2026-08-27) | form 图标 + oas-form collectFields 覆盖常用控件 + oas-layout side 属… | ✅ 已完成 |
| [**v2.2.9**](./CHANGELOG.md#229---2026-08-28) | 布局组能力补齐三批（排布四原语：grid 行列距分离/断点/order/对齐/自宽列 + flex 补档/填满/断点）… | ✅ 已完成 |
| [**v2.3.0**](./CHANGELOG.md#230---2026-08-28) | 框架级容器能力补齐：config-provider 四通道（config 组件级默认配置/direction RTL）… | ✅ 已完成 |
| [**v2.3.1**](./CHANGELOG.md#231---2026-08-28) | table 可编辑单元格可感知线索（hover 淡底色+cursor: text/铅笔图标 hover 显现）… | ✅ 已完成 |
| [**v2.3.2**](./CHANGELOG.md#232---2026-08-31) | 导航组七组件深挖收口 + **oas-stepper 步骤面板一体机**（新组件）：双组件同构 tabs 模式——… | ✅ 已完成 |
| [**v2.4.0**](./CHANGELOG.md#240---2026-09-01) | **源码目录统一到文档站语义七组**（breaking：floating 拆空归位 navigation）… | ✅ 已完成 |
| [**v2.4.1**](./CHANGELOG.md#241---2026-09-06) | **组件内能力子包（按需打包第三层 L3）**：table/edit、tabs/manager… | ✅ 已完成 |
| [**v2.5.0**](./CHANGELOG.md#250---2026-09-09) | **数据组+表单组能力收口 + prefix 冲突根治**：表单组——date-picker 全形态补齐… | ✅ 已完成 |
| [**v2.5.1**](./CHANGELOG.md#251---2026-09-13) | 移动端专项（bottom-sheet 浮层协议 + 触摸/触屏适配）：oas-bottom-sheet 底… | ✅ 已完成 |
| [**v2.5.2**](./CHANGELOG.md#252---2026-09-13) | **国际化扩充（多语言 + 按需加载 + RTL 公共机制）**：内置语言包由 2 种扩到 10 种——`zh-CN`… | ✅ 已完成 |
| [**v2.5.3**](./CHANGELOG.md#253---2026-09-14) | **RTL 逻辑方向化：全组件铺开（承接 v2.5.2 边界）**：浮层定位接线补全（avatar-group）… | ✅ 已完成 |
| [**v2.5.4**](./CHANGELOG.md#254---2026-09-16) | **导航组件批次**：**oas-app-bar 应用栏**（新组件…） | ✅ 已完成 |
| [**v2.5.5**](./CHANGELOG.md#255---2026-09-17) | **组件笔误修复 + 文档示例对齐 + 工程门禁收口**：**oas-select chevron 图标笔误**（内联） | ✅ 已完成 |
| [**v2.5.6**](./CHANGELOG.md#256---2026-09-23) | 无障碍一致性 + 二维码美化 + 原生表单集成（form-associated）+ marquee/SSR… | ✅ 已完成 |
| [**v2.5.7**](./CHANGELOG.md#257---2026-09-27) | **qrcode 形状化体积压缩**：rounded/dots 数据区由逐模块 `<use>` 改「合并路径 + 1×」 | ✅ 已完成 |
| [**v2.5.8**](./CHANGELOG.md#258---2026-10-03) | **table 字段类型系统 + 分组视图 + kanban + 单元格性能专项**（多维表格类场景评估立项…） | ✅ 已完成 |
| [**v2.5.8**](./CHANGELOG.md#258---2026-10-03) | **编辑器完成度 + kanban 二期 + core 重连架构 + 文档批**（评估立项续批）：table 浮层编辑… | ✅ 已完成 |
| [**v2.5.8**](./CHANGELOG.md#258---2026-10-03) | 需求单修复 + onReconnect 受益者接线 + kanban RTL/键盘长尾 + token… | ✅ 已完成 |
| [**v2.5.8**](./CHANGELOG.md#258---2026-10-03) | **全仓监听复核 + 画册/日历 recipe**：51 文件 document/window 监听重连甄别台账（A）… | ✅ 已完成 |
| [**v2.5.8**](./CHANGELOG.md#258---2026-10-03) | **宿主属性撞名遮蔽 + 文档批修复 + 宿主/CDN 验证**：`prefix`/`suffix`/`blur`… | ✅ 已完成 |
| [**v2.5.9**](./CHANGELOG.md#259---2026-10-05) | **表单读值通道 + 默认校验时机根治**：oas-input 及「字符串输入系」（textarea…） | ✅ 已完成 |
| [**v2.5.9**](./CHANGELOG.md#259---2026-10-05) | **主题皮肤预设 + 默认视觉精修**：`@oas-ui/theme/skins.css` 6 套品牌色皮肤（… | ✅ 已完成 |
| [**v2.5.9**](./CHANGELOG.md#259---2026-10-05) | **oas-calendar `events` 排期条目通道**：声明式… | ✅ 已完成 |
| [**v2.5.9**](./CHANGELOG.md#259---2026-10-05) | oas-scheduler 日程调度组件（L3 能力子包…） | ✅ 已完成 |
| [**v2.5.9**](./CHANGELOG.md#259---2026-10-05) | **移动原生形态批**（2026-10-04 立项：桌面能力偏重…） | ✅ 已完成 |
| [**v2.5.9**](./CHANGELOG.md#259---2026-10-05) | **液态玻璃材质层**（2026-10-04 立项）：`glass.css` 玻璃皮肤包（surface token）… | ✅ 已完成 |
| [**v2.6.0**](./CHANGELOG.md#260---2026-10-07)（2026-10-07） | **玻璃边缘折射 v1**（承接液态玻璃批如实口径…） | ✅ 已完成 |
| [**v2.6.0**](./CHANGELOG.md#260---2026-10-07)（2026-10-07） | **oas-gantt 甘特图组件**（新组件，data 族…） | ✅ 已完成 |
| [**v2.6.0**](./CHANGELOG.md#260---2026-10-07)（2026-10-07） | **oas-barcode 一维条码（data 族新组件）**：第一期 6 码制——CODE128（auto A/B）… | ✅ 已完成 |
| [**v2.6.0**](./CHANGELOG.md#260---2026-10-07)（2026-10-07） | **chart 图型扩展**（场景缺口随 BI 议题翻盘立项，2026-10-06…） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **液态玻璃动态流动感 v1**（承接玻璃批：静态近似 v2.5.9 + 边缘折射 v2.6.0 之后补「随交互变形」） | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **玻璃静态边缘折射移除（跨浏览器一致性）**：Chromium 执行… | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **oas-float-button group 自渲染子钮**（`actions` 通道——group 复用）… | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **oas-knob 旋钮组件**（新组件，form 族…） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **conversation 会话组件族首批五件**（新族目录 conversation…） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | oas-questionnaire 多步问答组件（新…） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | 专业密度 C 批（`oas-collapsible` 新组件 + 三组件能力增量）：oas-… | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **工作台构件族**（新族 workbench…） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **图标库 opt-in（`@oas-ui/icons`）**：内置图标全量集从组件链解耦——组件动态图名走… | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **oas-swipe-cell 双侧滑动**：新增 `slot="actions-start"`（inline-）… | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **专业密度 A 批**（数值密集录入四件）：**数值 scrub 像素锚定计步**（shared/scrub 纯函数） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **表单一致性补齐批**：**oas-combobox `multiple` 多选**（对齐 select 多选契约—） | ✅ 已完成 |
| [**v2.6.1**](./CHANGELOG.md#261---2026-10-13) | **能力补全批（4 新组件 + 多组件增强）**：新组件 `oas-scope-bar`（过滤药丸行…） | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **oas-gantt 任务管理创作能力**（承接 v2.6.0 与后续纵深批）：命令式增删改七方法（… | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **oas-gantt 任务管理增强**：依赖联动排程（`auto-schedule` 默认关…） | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **oas-gantt 排程深化**：依赖 lag/lead（`GanttDependency.lag` 天，可负…） | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **oas-gantt 排程约束与工作日日历**：任务约束（`constraint` asap/snet/mso）… | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **oas-resource 资源负载 / 泳道视图**（新组件…） | ✅ 已完成 |
| [**v2.6.2**](./CHANGELOG.md#262---2026-10-19) | **发布后规模与生命周期收口**：真实浏览器 Playwright 规模回归（table 10 万行…） | ✅ 已完成 |

> **注（可选工具包）**：`@oas-ui/react` 桥接包**不单独发布**，降级为仓库内可选工具包——React 19 原生「`on` + 全小写字面量」写法（`<oas-button onoas-submit={...}>`）即可监听 `oas-*`；桥接 hooks（`useOasEvent`/`useOasEvents`）供需要 camelCase 惯例 / TS 类型 / React 17-18 兼容的宿主按需使用，不随版本发布、不写入发布清单（详见 PRD）。

> 组件总数：v1.0 核心集约 68 件；v1.x 长尾推进至约 115~120 件，100% 覆盖。原 13 个未排期组件已全部分配：轻量基础组件（button-group/label/kbd/visually-hidden）提到最前的 v1.1（独立、无前置依赖、快速交付），其余按功能族归到 v1.3/v1.4/v1.5/v1.7，无遗漏。

## 版本号规则

- **MINOR（0.x.0）**：每个路线图功能块一个 MINOR 版本
- **PATCH（0.x.y）**：当前功能块内的 bug 修复
- 版本号同步位置：`package.json`（各包）+ 文档站侧栏版本号

## 质量门槛（每个版本发布前，对应 docs/engineering.md）

1. `pnpm test` 全绿（单测 + 行为测试）
2. `pnpm typecheck` 零错误
3. `pnpm build` 成功（含 d.ts 产出）
4. `pnpm test:e2e` Playwright 通过（交互 + 视觉基线 + axe 无障碍）
5. 该版本组件 demo 在文档站可用、React/Vue 宿主各一个页面跑通
6. PRD 版本段更新（含测试数）+ 本 ROADMAP 状态更新
7. 涉及 Shadow DOM 样式/组件的改动提交前必跑 `pnpm build`（vitest/jsdom 抓不到 scoped CSS 语法错误）

## 后续 backlog（按需立项）

- 语言包扩展：10 种内置（v2.5.2）后按社区真实需求增补
- 专业域纵深：scheduler 与 gantt 已立项（见 PRD v2.6.2 段）；媒体读数井不做
- **待办**：**可选高级玻璃包（glass-pro，条件立项）**：WebGL2/WebGPU 采样可控背景（video）…

> 历史 backlog 已全部落地并随版本归档：SSR/DSD 全阶段（v1.9）、grid 栅格表单（v1.9）、API 表格自动化（v1.8）、全量 RTL 视觉审计静态+交互态（v2.5.7 批次）、形状化二维码体积压缩（v2.5.7 批次）；能力缺口 P1/P2 清单（v2.5.7）与后续能力清单（2026-10 批次）亦已清零，详见上方版本表。
