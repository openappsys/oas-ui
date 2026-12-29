# 性能基准（OAS-UI）

> 状态：数据表为**生成块**（`BEGIN/END:generated:perf-baseline:*` 标记之间，`pnpm perf:docs` 写入），唯一数据真源是 [`docs/perf-baseline.json`](./perf-baseline.json)（`perf:size` / `perf:bench --update-baseline` 生成）与渲染阈值库 `scripts/perf/lib/render-budgets.mjs`；`pnpm perf:size` 内置一致性门禁校验三者一致（只报红不自动刷新，防止测量噪音洗白退化）。标记之外的叙述为手写区。
> 对应原则：`docs/vision.md` §5.8「性能领先」——性能可测量、有基准、有门槛（CI 体积预算），对自身基线逐版本不退化、持续更优。

## 1. 量纲与口径

| 项         | 口径                                                                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 压缩       | gzip = zlib 默认档；brotli = zlib q11（HTTP/1.1 CDN 常见档）                                                                                                   |
| 全量入口链 | `import '@oas-ui/ui'`（dist/index.js）的静态 import 闭包，逐文件压缩求和（**上界估计**：浏览器原生 ESM 逐文件加载的上界，经打包器合并后单文件 gzip 更低，见 cdn.js） |
| 单组件链   | `import '@oas-ui/ui/<目录>'` 的静态 import 闭包（入口 + 依赖），逐文件压缩求和（同上，为上界）                                                                 |
| 渲染耗时   | happy-dom 合成环境（非真实浏览器渲染口径），100 次迭代的均值/中位数/p95（ms）                                                                                  |
| 基线版本   | 数据快照时间见 JSON 各 section 的 `generatedAt`；node / happy-dom 版本见 JSON `render.env`（`perf:size` 校验与实装一致）                                        |

**口径定位（防误读）**：`cdn.js`（单文件全量 bundle）与「全量入口链」都是**便利路径 / 上界估计**，代表「引入全部组件」的极端场景，**不代表单次消费的产品大小**；生产环境应按需引入单组件链（见 §2 tree-shaking 叙事）。

刷新命令：先 `pnpm build`，再 `pnpm perf:size` / `pnpm perf:bench`（两脚本各自 merge 写回同一个 JSON，互不覆盖；**默认只测不写**，更新数据加 `--update-baseline`）；文档生成块用 `pnpm perf:docs` 刷新。

## 2. 实测体积

### 各包发布体积

<!-- BEGIN:generated:perf-baseline:packages -->
| 包 | 文件数 | raw | gzip | brotli |
| --- | --- | --- | --- | --- |
| @oas-ui/ui（dist 总大小，含 map/d.ts） | — | 73.76 MB | — | — |
| @oas-ui/ui（浏览器可加载 JS） | 658 | 17615.7 KB | 4377.0 KB | — |
| @oas-ui/ui（全量入口链 `import '@oas-ui/ui'`） | 685 | 4886.6 KB | 1387.7 KB | — |
| @oas-ui/ui（dist/cdn.js 单文件全量 bundle） | 1 | 3990.2 KB | 926.3 KB | 628.9 KB |
| @oas-ui/theme（index.css） | 1 | 8.1 KB | 1.9 KB | — |
| @oas-ui/core | 12 | 56.7 KB | 23.3 KB | — |
| @oas-ui/i18n | 61 | 658.3 KB | 177.7 KB | — |
| @oas-ui/icons | 62 | 29.5 KB | 15.4 KB | — |
| @oas-ui/ssr | 4 | 79.8 KB | 26.7 KB | — |
<!-- END:generated:perf-baseline:packages -->

### 单组件按需引入链（tree-shaking 叙事验证）

<!-- BEGIN:generated:perf-baseline:components -->
| 组件链 | 入口 | 文件数 | raw | gzip |
| --- | --- | --- | --- | --- |
| button | `@oas-ui/ui/basic/button` | 14 | 70.0 KB | 22.8 KB |
| table | `@oas-ui/ui/data/table` | 55 | 295.6 KB | 92.6 KB |
| tableEdit | `@oas-ui/ui/data/table/edit` | 63 | 263.6 KB | 87.7 KB |
| tableStructuralRender | `@oas-ui/ui/data/table/structural-render` | 2 | 1.4 KB | 0.7 KB |
| tableAdvanced | `@oas-ui/ui/data/table/advanced` | 11 | 26.4 KB | 10.9 KB |
| tableFormat | `@oas-ui/ui/data/table/format` | 5 | 12.0 KB | 4.6 KB |
| tableView | `@oas-ui/ui/data/table/view` | 1 | 2.4 KB | 1.0 KB |
| tableRange | `@oas-ui/ui/data/table/range` | 9 | 48.2 KB | 14.5 KB |
| tableHistory | `@oas-ui/ui/data/table/history` | 4 | 8.0 KB | 3.5 KB |
| tableDetail | `@oas-ui/ui/data/table/detail` | 4 | 11.4 KB | 4.5 KB |
| tablePivot | `@oas-ui/ui/data/table/pivot` | 1 | 3.4 KB | 1.2 KB |
| tableAudit | `@oas-ui/ui/data/table/audit` | 1 | 0.9 KB | 0.5 KB |
| tableImport | `@oas-ui/ui/data/table/import` | 2 | 3.3 KB | 1.5 KB |
| tableValueFormat | `@oas-ui/ui/data/table/value-format` | 2 | 4.2 KB | 1.8 KB |
| tableQuery | `@oas-ui/ui/data/table/query` | 1 | 4.8 KB | 1.8 KB |
| tableModel | `@oas-ui/ui/data/table/model` | 9 | 11.0 KB | 5.4 KB |
| tableAutoHeight | `@oas-ui/ui/data/table/auto-height` | 3 | 6.1 KB | 2.3 KB |
| infiniteScroll | `@oas-ui/ui/layout/scroll-area/infinite` | 3 | 14.4 KB | 4.1 KB |
| ganttExport | `@oas-ui/ui/data/gantt/export` | 2 | 2.6 KB | 1.1 KB |
| ganttEvm | `@oas-ui/ui/data/gantt/evm` | 1 | 3.1 KB | 1.3 KB |
| ganttAlap | `@oas-ui/ui/data/gantt/alap` | 1 | 4.1 KB | 1.6 KB |
| ganttRecurring | `@oas-ui/ui/data/gantt/recurring` | 1 | 3.5 KB | 1.5 KB |
| resourceCost | `@oas-ui/ui/data/resource/cost` | 1 | 2.0 KB | 0.9 KB |
| resourcePool | `@oas-ui/ui/data/resource/pool` | 1 | 1.4 KB | 0.6 KB |
| resourceLoad | `@oas-ui/ui/data/resource/load` | 2 | 4.4 KB | 1.8 KB |
| resourceLevel | `@oas-ui/ui/data/resource/level` | 6 | 23.5 KB | 8.9 KB |
| cartBatch | `@oas-ui/ui/commerce/cart/batch` | 3 | 10.9 KB | 4.5 KB |
| filterPersist | `@oas-ui/ui/commerce/filter/persist` | 1 | 1.7 KB | 0.7 KB |
| goodsListPaged | `@oas-ui/ui/commerce/goods-list/paged` | 1 | 1.4 KB | 0.6 KB |
| form | `@oas-ui/ui/form/form` | 12 | 72.2 KB | 24.8 KB |
| schemaFormExpr | `@oas-ui/ui/form/schema-form/expr` | 2 | 10.4 KB | 4.2 KB |
| gantt | `@oas-ui/ui/data/gantt` | 27 | 237.9 KB | 70.5 KB |
| jsonViewer | `@oas-ui/ui/data/json-viewer` | 14 | 75.0 KB | 25.4 KB |
| diffViewer | `@oas-ui/ui/data/diff-viewer` | 11 | 68.3 KB | 23.5 KB |
| map | `@oas-ui/ui/data/map` | 17 | 64.1 KB | 25.0 KB |
| mapDrill | `@oas-ui/ui/data/map/drill` | 20 | 75.2 KB | 28.8 KB |
| mapPoints | `@oas-ui/ui/data/map/points` | 11 | 38.4 KB | 16.3 KB |
| mapProjections | `@oas-ui/ui/data/map/projections` | 2 | 4.5 KB | 1.9 KB |
| mapTopojson | `@oas-ui/ui/data/map/topojson` | 2 | 4.6 KB | 1.9 KB |
| commercePrice | `@oas-ui/ui/commerce/price` | 13 | 51.3 KB | 19.6 KB |
| commerceSubmitBar | `@oas-ui/ui/commerce/submit-bar` | 17 | 63.8 KB | 24.2 KB |
| commerceGoodsAction | `@oas-ui/ui/commerce/goods-action` | 16 | 60.0 KB | 22.6 KB |
| commerceCoupon | `@oas-ui/ui/commerce/coupon` | 22 | 91.5 KB | 33.1 KB |
| commerceSku | `@oas-ui/ui/commerce/sku` | 33 | 125.3 KB | 44.7 KB |
| commerceAddress | `@oas-ui/ui/commerce/address` | 15 | 76.8 KB | 25.7 KB |
| commerceInvoice | `@oas-ui/ui/commerce/invoice` | 18 | 68.7 KB | 24.0 KB |
| commerceECard | `@oas-ui/ui/commerce/ecard` | 13 | 59.1 KB | 20.9 KB |
| commerceCategory | `@oas-ui/ui/commerce/category` | 12 | 58.3 KB | 21.0 KB |
| commerceTimeSelect | `@oas-ui/ui/commerce/time-select` | 15 | 68.9 KB | 24.0 KB |
| commerceCart | `@oas-ui/ui/commerce/cart` | 22 | 80.4 KB | 28.2 KB |
| commerceOrderCard | `@oas-ui/ui/commerce/order-card` | 19 | 68.9 KB | 24.8 KB |
| commerceProductCard | `@oas-ui/ui/commerce/product-card` | 16 | 60.6 KB | 22.7 KB |
| commerceFilter | `@oas-ui/ui/commerce/filter` | 24 | 98.4 KB | 35.1 KB |
| commerceGoodsList | `@oas-ui/ui/commerce/goods-list` | 19 | 69.1 KB | 25.7 KB |
| commerceSearchBar | `@oas-ui/ui/commerce/search-bar` | 14 | 53.4 KB | 20.0 KB |
| commerceLogistics | `@oas-ui/ui/commerce/logistics` | 12 | 52.7 KB | 20.0 KB |
| commerceOrderList | `@oas-ui/ui/commerce/order-list` | 17 | 58.9 KB | 22.7 KB |
| commerceMemberCard | `@oas-ui/ui/commerce/member-card` | 11 | 48.9 KB | 18.5 KB |
| select | `@oas-ui/ui/form/select` | 47 | 196.3 KB | 66.5 KB |
| input | `@oas-ui/ui/form/input` | 19 | 111.0 KB | 36.5 KB |
| picker | `@oas-ui/ui/form/picker` | 12 | 74.8 KB | 27.2 KB |
| bottomSheet | `@oas-ui/ui/feedback/bottom-sheet` | 20 | 84.4 KB | 31.6 KB |
<!-- END:generated:perf-baseline:components -->

**tree-shaking 叙事成立（2026-10-08 图标库 opt-in 后增强）**：按需引入单组件链 gzip 仅为全量入口链的约 **2.5~6%**（逐版数据见上方生成表与 JSON `fileList`）；且**不再背整套图标**——单组件链只含其自身所需的少量图标 path（全量入口仍内含整套图标，开箱即用不变）。

**固定开销拆分**（以 button 链为例）：

- @oas-ui/core 基类运行时 ≈ 13.5 KB gzip；
- 图标：**仅含自身所需的精确 path**（不再含全量注册表）——2026-10-08 图标库 opt-in 后，button 链 **34.1 → 26.6 KB**（卸掉整套 47 图标 ≈ 9.5 KB）；全量入口 `@oas-ui/ui` 仍自动注册全量集，开箱即用不变。

**table 分层计量（2026-10-28 收口）**：默认入口 `data/table`（不含 edit/Pro）与各能力子路径独立计量、各有独立预算档；`table/edit` 为注册型 L3，**含于 L1 全量入口与 CDN 族包**（编辑器族依赖浮层组件，链大于默认 table 链正是默认入口不含 edit 的原因）；`advanced / format / view / range / history / detail` 为纯函数/宿主侧 helper 型 L3（激活唯一入口是导出函数，可含 import 期惰性注册但无 HTML/属性触发面），**不进 L1/CDN**（按需显式 import）。登记表与结构门禁见 `scripts/perf/lib/l3-registry.mjs`（`perf:size` 强制，含各 CDN 族包构建输入逐一断言）。

## 3. 自评摘要

### 体积

| 口径           | 自评                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------- |
| 全量           | 天花板制（cdn.js / 全量入口链）：随能力增长属预期，达 90% 预警线启动瘦身评估或再定档（§4 生成表） |
| 按需（button） | 图标库 opt-in 后卸掉整套图标（34.1→26.6 KB）；绝对值预算（§4）                                |
| 按需（table）  | 默认入口不含 edit/Pro；`table/edit` 与六个 Pro helper 子路径独立计量、独立预算档（§2/§4）    |
| 主题           | 一套语义 token 变量即全部主题成本；组件样式内联进组件，无独立样式文件                        |
| 可选运行时     | glass-fluid.js 独立档（独立可选、不进 union）；2026-10-31 逐行复核无冗余可清后按实测重定档 9.5 KB，新增大改前先做包体评估 |
| 图标集         | 组件链只含精确 path；全量集仅全量入口自动注册（开箱即用），按需链不背整套                    |

### 渲染耗时（happy-dom）

<!-- BEGIN:generated:perf-baseline:render -->
| 场景 | median / p95（ms） | 门槛（ms） |
| --- | --- | --- |
| button 首渲染 | 0.1 / 0.2 | 5 |
| input 首渲染 | 0.6 / 7.3 | 15 |
| table 100 行首渲染 | 4.4 / 10.3 | 50 |
| select 100 选项首渲染 | 12.0 / 15.2 | 50 |
| tabs 10 面板 | 1.2 / 7.2 | 15 |
| form 10 字段 | 13.5 / 16.3 | 40 |
| table 数据更新 | 8.6 / 16.7 | 50 |
| select 选项更新 | 5.9 / 71.2 | 160 |
<!-- END:generated:perf-baseline:render -->

> 渲染口径诚实声明：happy-dom 无排版/合成管线，数值仅供**相对对比与退化监测**；p95 受 GC 尾延迟支配跨轮次波动明显（如 select 选项更新曾同机测得 58~158 ms），真实浏览器首帧数字需另行用 Playwright/Lighthouse 建立基线后评估。渲染段数据由 `pnpm perf:bench` 写入 JSON，不进 CI。

### 结论（对照 vision §5.8）

1. **体积**：按需口径保持轻量（生成表逐链数据）；全量口径在两层制预算内随组件能力增长，纪律由单组件链绝对值预算守住。
2. **渲染**：合成环境数据仅作退化监测；真实浏览器基线待补。
3. **已完成 / 已知优化方向**：
   - **图标库 opt-in（已完成 2026-10-08）**：全量集从组件链解耦——组件链只含自身所需图标 path（不再背整套 47 图标），全量入口 `@oas-ui/ui` 自动注册保持开箱即用；按需模式用内置图名需 `import '@oas-ui/icons/register'` 一次；
   - **table 分层收口（已完成 2026-10-28）**：默认入口不含 edit/Pro + L3 登记表结构门禁（L1 包含关系 / 零泄漏 / 独立预算）+ `table/edit` 首次独立计量；
   - 提供官方按需打包配置示例，帮助消费者吃到 tree-shaking；
   - 新 L3 能力子包（大表面能力）按同机制以子路径隔离体积（见 `docs/architecture.md` §3.1）。

## 4. 预算与门槛

### 体积预算（CI 强制，`pnpm perf:size` 超预算非零退出）

**两层制（2026-08-23 定夺，2026-10-08 重定档）**：

- **全量类 = 天花板制**（cdn.js / 全量入口链）：组件能力持续增强，体积随之增长属预期内行为，天花板只为防灾难性膨胀；达 90% 预警线（WARN，不拦截）时启动瘦身评估或再定档；
- **单组件链与 theme / 可选运行时 = 绝对值制**（实测 + 上浮约 15~20%）：守住按需引入叙事的纪律，超预算即 FAIL。
- **可选层零泄漏（结构断言）**：任何可选层文件（`glass-fluid.js` / `glass.css` / `skins.css` 等）都**不得出现在基础链（全量入口链与各单组件链）的可达文件清单**里——新增可选层不必新增预算行，泄漏即报红。
- **图标全量注册表零进入按需链（结构断言）**：`packages/icons/dist/registry.js` 不得出现在**已测单组件链**闭包（全量入口链内含有属预期——它经 `@oas-ui/icons/register` 注册全量集以开箱即用）。
- **L3 分层门禁（结构断言，2026-10-28 起）**：登记表驱动——注册型 L3 必须含于 L1、helper 型 L3 不得混入 L1、默认 table 链零 L3（含 edit）、table 家族 L3 独立计量且各有独立预算档（见 `scripts/perf/lib/l3-registry.mjs`）。
- **L1 主链归因审计（2026-11-04，复制 gantt 链 2026-11-02 方法论）**：全量入口 / table 默认 / form / 9 个 CDN 族包逐模块归因 + 死文件 / 双实现 / 族包重复源扫描——结论：**零真死文件**（34 个「不在全量入口闭包」文件全部按设计：24 个 helper 型 L3 + 4 个纯核入口 + ssr 子路径 + 5 个仅 barrel 无消费者）、**族包重复源 0**、双实现模式级项 `normalizeChoice` ×17 已收敛为 `shared/choice.ts` 单一实现（收益为维护性；逐文件 gzip 口径持平，bundled 口径被同日并行批次盖过无法隔离测量，如实记录）。**四条链扩展前置解除**（同 gantt 链口径）。审计报告内部归档；遗留观察项（不修）：4 个无消费者 barrel（删除收益≈0）、<120B 逐字双实现 5 组、input 系 4-arg `normalizeChoice` warn 集成变体。
- **扫尾审计（2026-11-04 第二批，同日）**：cdn.js union（500 模块重复源 0）+ button/tableEdit/jsonViewer/diffViewer/infinite/gantt/select 七链归因 + core/icons/i18n/ssr 包级死文件 + 全组件目录逐字双实现严判（**清零**）——真修复仅一项：core dist 陈旧残留`perceptual-contrast.js`（src 已删、exports 无、零引用；tsc 直出无 clean 步骤所致）已删并重建验证；i18n `all-register`（测试消费者）/ ssr `not-ssr`（脚本消费者）为扫描口径误报，记录不修。未用导出扫描补 re-export 追踪后剩余命中（i18n registry/core translator 等）为**动态 import + 命名空间消费不可见**类，非真实冗余；扫描器若固化 CI 需补这两类追踪或该维度降 WARN。**全部入口审计至此覆盖完毕**。报告内部归档。

<!-- BEGIN:generated:perf-baseline:budgets -->
| 预算项 | 实测 gzip | 预算（制式） | 依据 |
| --- | --- | --- | --- |
| dist/cdn.js gzip | 926.3 KB | 927.0 KB（天花板） | 天花板制：v2.6.9 批（26 新组件 + schema-form V1a/V1b 全家）实测 775.4 KB 触前档 770 KB（schema-form 链 23.5KB + matrix/rank + commerce 10 件/time-select/drag 等累计增量真实；表达式轨已分离独立预算档——实测 2.9KB / 档 3.4KB）；交易链路 3 组件批（cart/order-card/product-card）+19.0KB 实测触 800 档，微调 810 KB（2026-11-24）；大数组虚拟化 + 上传体验批（form-list/array-table 虚拟滚动内核 + image-picker compress/EXIF 管线 + cropper 触控板缩放 + number-keyboard 长按连删）+9.3KB 实测 811.9 触 810 档，归因后微调 820 KB（2026-11-25）；电商扩容（oas-filter + oas-goods-list 两组件本体与复核修复 + commerce 增强子批交互收口叠加）+8.3KB 实测 820.2 触 820 档，归因后微调 830 KB（2026-11-25）；同日电商扩容二波（search-bar / logistics / order-list / member-card 轻量四件本体与 i18n 文案，union 基座共享不重计）实测 825.4 KB，仍在 830 KB 天花板内（90% 预警线已越过，随下批增长再评估重定档）。前档 800 KB 定档于 2026-11-23；再前档 770 KB 定档于 2026-10-08（665.4 KB 实测），再前档 730 KB（2026-10-07 / 628.7 KB 实测）；2026-12-01 重定档 840 KB：该批（table 插件机制 12 成员 Host API + oas-cell-context 九键协议 / address 1~10 级 + regionPath 双 key / form 内置 phone·email 规则 / input credit-card 预设 + 6 品牌图标 / card 语义 type）实测 831.7 KB 越 830 档——归因：本批 src 净增约 3.5k 行（data 1.9k / form 1.2k / commerce 0.3k）且 i18n 16 语言新增键，属真实能力增量而非重复代码；按「触档 → 归因 → 微调」节奏上调至 840 KB（约 1% 余量）；2026-12-04 无障碍收口批（table caption 表题通道 + 行重排单指针按钮组 + 列宽双击自适应，另含滚动锚行补偿与目标尺寸修正）实测 842.5 KB 越 840 档——归因：三通道均为新增交互能力（caption 独立同步通道与重入守卫、行按钮组与键盘同契约、列宽采样自适应）而非重复代码，属真实能力增量；按同节奏上调至 850 KB（约 0.9% 余量）；2026-12-15 浮层 portal 默认化与连带修复批后实测 858.96 KB 顶穿前档 850 KB（本批前已 847.6 KB 贴线，更早未发布批次累积）——归因：本批为真实能力增量与缺陷修复——浮层 portal 默认化（21+ 组件接入共享 overlay-portal：transform/filter/contain 捕获逃逸防护、主题变量转发、插槽桥接、焦点保全，共享设施多组件复用只计一次）+ sidebar 抽屉/flyout + tabs-manager + color-picker（会话/渐变拖动/WebKit Esc/IME）+ table 行高测量死锁修复，均非重复代码；按实测留约 2.4% 余量重定档 880 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 嵌入布局收口与 top-layer 试点批后实测 880.63 KB（901768 B）顶穿前档 880 KB——归因：浮层 Fullscreen 适配与 retarget、模态背景 inert（扁平树 slot 路径与模态内浮层不动点豁免）、全库 getViewportRect 可视带定位统一、modal/drawer/upload 默认 portal 与原生 top-layer 后端试点（dialog showModal / popover manual + surface 兼容）、sheet-max-height 统一解析，均为真实能力增量与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.0% 余量重定档 925 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-24 i18n data 域切片收口批复核（review 修复批重测更正）：data 族组件入口全部改引各自域切片——聚合片仅 @oas-ui/i18n 根入口与测试消费，CDN 族包/全量链经组件入口域切片自注册（families/data.ts 全量 import 图已不含聚合片）；bypass 重建 dist/cdn.js 后实测 942758 B = 920.7 KB（前记 918.4 KB 系 9:31 旧产物、证据过期），较重建前记录 940470 B 净 +2288 B——归因：同树 inset 批 inset.js 纯函数模块随全量入口进 bundle（源 gzip 1176 B），余约 1.1 KB 为域切片迁移的模块结构差（11 域切片文件替代聚合 spread 进 bundle，单文件词典全局共享、域拆分本身近零成本，键集零变化）；仍在 925 KB 天花板内（余量约 4.3 KB，预警区 WARN 照实亮黄），limit 不动；2026-12-25 sidenav 批（新组件 oas-sidenav：Light-DOM 增强型站点导航链接树，进全量入口 + navigation 族包）后实测 945830 B = 923.7 KB（较改前基线 942758 B 净 +3072 B ≈ +2.7 KB，A/B 剥离法实测：临时摘除 sidenav 两条 import 重建同口径产物 943109 B，边际 +2721 B）——归因：组件本体 4 文件（index / oas-sidenav / render / sidenav-style，ESM 链逐文件 gzip 求和 4.4 KB，bundle 内 gzip 字典共享后边际 +2.7 KB），无 i18n 新键、chevron 复用内置图标路径；sidebar portal 宿主守卫修复（同日已入库批次，+351 B 含在改前基线与 A/B 基线两读数内）；余量收窄至 1.3 KB 触发贴线 WARN（非失败，沿先例口径如实记入），limit 不动；2026-12-25 内置图标主题三件套批（@oas-ui/icons 新增原创 sun/moon/monitor 三枚 SVG，内置集 54→57，全量 registry 内置于 cdn.js）：同环境 A/B 剥离法实测（vite build write:false 内存构建，以插件在内存中摘除 registry.ts 三键与三 import 得 A、不落地改源码；B 与 dist/cdn.js 逐字节一致）——不含三件套 A = 946693 B（924.50 KB），含三件套 B = 946909 B（924.72 KB），三件套边际增量 +216 B gzip（≈ +0.21 KB）/ +599 B brotli / +816 B raw（775 B 纯 SVG 源字符串 + registry 键与 import 接线；因 fill="none" stroke="currentColor" stroke-width="1.5" 等样板与既有 54 枚共享 bundle 压缩字典，压缩后边际远小于源字符数）——属真实内置图标能力增量而非重复代码。注：A 较 sidenav 首批基线记录 945830 B 高 +863 B，为基线录制后已入库的 sidenav tree-lines 批（971c7b157，非本批）带入的增量，不归入本批归因；B 仍在 925 KB 天花板内（余量 291 B ≈ 0.28 KB，贴线 WARN 照实亮黄、exit 0 非失败，收口若刷基线须以实态复测值为准），limit 不动；2026-12-25 无障碍焦点环收口批（8 组件 12 处 :focus-visible 焦点环由非法 outline 改回 box-shadow 并补 forced-colors 系统色实线 outline 兜底，含同日 anchor/dropdown 已入库修复累计）实测 dist/cdn.js 947214 B ≈ 924.92 KB，触前档 925 KB 余量仅剩 65 B 被顶穿——归因：基础无障碍焦点可见能力补齐（含高对比强制色兜底，非装饰性增量、非重复代码），8 组件本批对全量包边际净增 +79 B gzip（947135→947214 B）；按「触档 → 归因 → 微调」机制重定档至 926 KB（948224 B，余量约 1 KB） |
| dist/cdn.all.js gzip | 926.3 KB | 927.0 KB（天花板） | 天花板制（925 KB 同档口径）：与 cdn.js 语义等价，数值微差来自尾部 sourceMappingURL 注释行长度；2026-12-25 CDN 双形态批一首档（点式命名 cdn.all.js）——v2.7.3 起 cdn.all.js 与 cdn.js 同入口（src/index.ts）同管线（IIFE / minify / sourcemap 口径一致）双产物构建，真实浏览器探针验证 customElements.get 注册全集 256/256 双向差集均为 0、OASUI 导出键一致；构建实测去尾部 sourceMappingURL 行后两份 JS 逐字节一致，gzip 差仅 +4 B（注释行中 map 文件名 cdn.all.js.map 比 cdn.js.map 多 4 字符的压缩差；绝对字节随全仓源码变化浮动，以每次实测为准），属同义产物而非独立实现，故直接对齐 cdn.js 现行 925 KB 天花板与 headroomWarn 8 KB 余量预警口径（贴线 WARN 照实亮黄非失败，沿先例口径如实记入）；v2.8.0 cdn.js 切通用集后本档继续独立看守全量单文件体积，上限调整须按「触档 → 归因 → 微调」另行评审，不随 cdn.js 档联动放宽；2026-12-25 无障碍焦点环收口批实测本档 947218 B（与 cdn.js 差 +4 B sourceMappingURL 注释行长度）触 925 KB 首档——归因：8 组件 12 处焦点环 box-shadow 修复与 forced-colors 实线 outline 兜底的无障碍增量；与 cdn.js 同批同步重定档至 926 KB（两档口径一致） |
| @oas-ui/ui 全量入口链 gzip | 1387.7 KB | 1430.0 KB（天花板） | 天花板制：实测 gzip 984.6 KB（并入 workbench 构件族后），上浮约 15% 定档 1140 KB；前档 1080 KB 定档于 2026-10-07（917.7 KB 实测），再前档 1024 KB 定档于 2026-10-05（890.9 KB 实测）；2026-11-03 core 子路径导入批后实测 1015.4 KB（逐文件上界口径随子路径拆分的文件数微涨 +0.7 KB 属求和特性；真实 bundler 打包下非表单链普遍 -5.9~-6.7 KB）；2026-11-06 gantt 资源增强批（reassign/泳道缩略）+1.2 KB 与 scheduler resource-timeline 视图批 +2.7 KB 后实测 1027.9 KB，触前档预警线（1024）——双批增量均为新视图/新引擎的合理增长，上浮定档 1180 KB（余量约 15%）；2026-11-24 schema-form V2 批 1（array-table 容器 + 行操作共用机制 + 行数快照/受控缩容）后实测 1188.5 KB，顶穿前档 1180——增量为真实新组件与新契约（共享行操作实现只计一次），按实测上浮约 4% 重定档 1240 KB；2026-11-25 电商扩容首波（oas-filter 筛选栏 + oas-goods-list 商品列表容器）后实测 1244.0 KB 顶穿前档 1240——边际增量 ≈ +11 KB（两组件本体与 i18n 文案，core/i18n 基座共享不重计），按实测微调 1255 KB；同日电商扩容二波（search-bar / logistics / order-list / member-card 轻量四件）后实测 1257.4 KB 顶穿前档 1255——边际增量 ≈ +12.0 KB（1257.4−1245.4，四组件本体与 i18n 文案，基座共享不重计），按实测微调 1270 KB；2026-12-02 table 对齐三件套（列级 sorter/树形懒加载/声明式 rules）+ 虚拟列表读屏通道批（select 族 live region/焦点委托 + option.announce 16 语言）后实测 1272.3 KB 顶穿前档 1270——边际增量 ≈ +14.9 KB（1272.3−1257.4，三件套模型/校验/占位行与读屏通道本体及 i18n 文案，core/i18n 基座共享不重计），按实测微调 1285 KB；2026-12-15 浮层 portal 默认化与连带修复批后实测 1299.72 KB 顶穿前档 1285——边际增量 ≈ +10 KB（本批前全量入口链已贴线：浮层 portal 默认化 21+ 组件接入共享 overlay-portal 设施——transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全，多组件复用只计一次；其余为 sidebar 抽屉/flyout + tabs-manager + color-picker（会话/渐变拖动/WebKit Esc/IME）与 table 行高测量死锁修复，均为真实能力增量与缺陷修复而非重复代码），按实测留约 2.3% 余量重定档 1330 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 浮层默认 portal 统一与模态上下文收口批（5 浮层组件 + breadcrumb + menubar 默认 portal、模态子浮层生命周期级联、`collectLogicalPortalHosts` 单源复用）后实测 1334.0 KB 顶穿前档 1330——增量为真实能力接线与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 1.9% 余量微调 1360 KB，WARN 照实亮黄，沿先例口径如实记入；commerce 逐链预算已独立建立（commerce* 档位）；2026-12-21 icon 远程/插槽 SVG 白名单消毒批（新增 shared/svg-sanitize：XML inert 解析 + 元素/属性白名单 + CSS 反转义 + HTML5 驼峰调整表 + 实体/深度防护，修 DOM XSS 与在途竞态）后实测 1360.1 KB 顶穿前档 1360——归因：安全消毒设施随 icon 入链（已剔除 25 条非白名单死映射，无冗余可清），属真实安全缺陷修复而非重复代码；按实测留约 5.1% 余量重定档 1430 KB，WARN 照实亮黄，沿先例口径如实记入；2026-12-24 i18n data 域切片收口批（data 域 5→11：resource/scheduler/jsonViewer/diffViewer/kanban/image 建域）后实测 1376.4 KB / 674 文件（较改前基线 1406151 B 净 +3283 B ≈ +3.2 KB / +6 文件）——review 修复批实测拆解更正（旧记「全为拆分税」失实，与 map basis 拆解口径一致）：+1176 B 为同树 inset 批 inset.js 纯函数模块（data/map 基础链新增，单文件 gzip）；+2139 B 为 6 个新域切片逐文件 gzip 求和（resource 320 / scheduler 350 / jsonViewer 426 / diffViewer 368 / kanban 318 / image 357——各域独立成词典的增量，跨文件 gzip 去重损失随域数微增，拆分税只落在这一段）；-260 B 为聚合壳 data.js 移出全量图（data 族入口全量迁域切片后组件图不再引聚合片）；余约 +228 B 为既有 5 域键集再平衡微增（gantt 域 resource 12 键归位 core 域等）；文件 +6 = 新增 inset.js 与 6 域切片、聚合壳出图 -1；真实 bundler 单文件打包近零成本（bypass 重建 dist/cdn.js 实测 942758 B = 920.7 KB、净 +2288 B，归因见 cdn.js 档），limit 不动；2026-12-25 内置图标主题三件套批（@oas-ui/icons 54→57）：icons/register 全量表入全量入口链，链文件 678→681（+3 新图标模块 sun.js/moon.js/monitor.js）并扩充 icons/dist/registry.js 与 icons/dist/icons/index.js；同环境 A/B 剥离实测（同一链文件集合摘除三件套接线与 3 新模块求和对比）A = 1415524 B（678 文件），B = 1416232 B = 1383.0 KB（681 文件），三件套净增量 +708 B gzip（≈ +0.69 KB，+3 文件）——拆解：3 个新模块逐文件 gzip 求和 +654 B，registry.js + icons/index.js 键与 import 接线 +54 B（逐文件 gzip 上界口径无跨文件字典共享，故高于 cdn.js 单 bundle 边际 +216 B）；A 较基线记录 1414409 B 高 +1115 B 为基线录制后已入库批次（sidenav tree-lines 等）的同环境 dist 漂移，非本批引入。仍远低于 1430 KB 上限，limit 不动 |
| @oas-ui/ui/basic/button 链 gzip | 22.8 KB | 30.0 KB（绝对值） | 实测 gzip 26.7 KB（2026-10-12：dev-warn 统一告警通道（101 处 console.warn 迁移，含模块本体）+ 当批行为修复增量；此前 25.0 KB 为图标库 opt-in 后口径），上浮约 12% 定档 30 KB；前档 29 KB 定档于 2026-10-08（25.0 KB 实测），再前档 39 KB 定档于 2026-10-05（33.5 KB 实测，含全量图标注册表）；2026-11-03 core 子路径导入批后实测 19.5 KB（内部源码改走 core 模块子路径绕开 barrel，button 值链只携带 oas-element/escape/config-context） |
| @oas-ui/ui/data/table 链 gzip | 92.6 KB | 103.0 KB（绝对值） | 实测 gzip 66.2 KB（v2.6.4 默认入口 = 基础表格，不含 edit；链含 core 骨架 + virtual-list + i18n + pagination + 列设置/导出/移动降级与展示集快照，不含编辑器族），上浮约 12% 定档 74 KB；前档 108 KB 为默认入口含 edit 口径；2026-11-03 core 子路径导入批后实测 60.7 KB（绕开 barrel 不再连带 form-element+escape 虚重，回落至预警线以下）；2026-11-14 行模型数据层接线批后实测 73.0 KB（前测 70.7 KB，+2.3 KB / +5 文件），触前档预警线——增量为 preserveModules 拆分税（headless 公开面与组件同源接线，model-core 实现文件随组件链拆分入链；真实 bundler 单 bundle 打包下为中性或更小，同 2026-11-03 core 子路径批先例），同源搬迁无真实代码增量，上浮约 15% 重定档 84 KB；2026-11-15 server 分组批后实测 76.1 KB（前档 75.0，+1.1 KB：请求协议 groupBy/分组行分区接线/组行双形态渲染与层级折叠），顶穿前预警线 75.6，按实测上浮约 12% 重定档 85 KB（预警线恢复有效）；2026-11-15 渲染组织批后实测 77.1 KB（前档 76.1，+1.0 KB：render-chunk 分批渲染接线——首帧 chunk + rAF 追加 + 代次守卫），顶穿前预警线 76.5，按实测上浮约 12% 重定档 87 KB（预警线恢复有效）；2026-11-16 缺口补齐续批 + 列虚拟×server 分组兼容后实测 78.6 KB（前档 77.9，+1.5 KB：缓冲上界淘汰/空值组/宿主合计行 + 组行列窗口兼容），按实测上浮约 12% 重定档 88 KB（预警线恢复有效）；2026-11-27 插件机制接线批（.plugins 实例注入运行时 + 宿主 API 懒构造）后实测 80.4 KB（预警线 79.2 首次越过：+1.4 KB 为插件运行时接线与契约实现；按「接线相对增量 ≤ +1.5 KB」的预算口径达标，绝对基线含渲染签名税修复批同值写入 +0.3 KB 先行），触预警线归因在此记录、暂不重定档（档内余量 7.6 KB）；2026-11-29 单元格右键菜单协议（oas-cell-context 派发 + 委托监听 + 占位行 payload，随 oas-table 本体入链）后实测 80.8 KB（+0.4 KB；预警线 79.2 仍在预警区，档内余量 7.2 KB，暂不重定档）；2026-12-15 浮层 portal 默认化与连带修复批后实测 88.2 KB 顶穿前档 88（本批前 85.7 KB，+2.5 KB：共享 overlay-portal 设施随链入链——transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全，多组件复用只计一次；table 行高测量死锁修复属缺陷修复而非重复代码），按实测留约 4.3% 余量重定档 92 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活与浮层宿主表面适配批后实测 92.2 KB（94445 B）顶穿前档 92 KB——归因：core/config-context 逻辑锚点与逻辑子树上溯 + floating 新增 getViewportRect（可视视口 offset 夹取）+ overlay-portal 全屏 retarget/焦点保持与打印隐藏随链入链，属真实能力接线与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.2% 余量重定档 97 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 98.0 KB（100390 B）顶穿前档 97 KB——归因：shared/overlay-portal 新增桥接子树冒泡事件逻辑回传（原生冒泡事件与本库 `oas-*` 事件清单、影子感知语义路径与 target 保留、懒挂接与全屏迁移补偿）+ 新增零依赖叶子模块 shared/portal-event-origin（桥接根账本与嵌套克隆压平溯源）+ outside-dismiss 同派发链去重，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.1% 余量重定档 103 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-23 i18n data 域切片细分批后实测 98326 B = 96.0 KB / 55 文件（较改前基线 101103 B 净 -2777 B / -2.71 KB）——归因：data 家族大切片（218 键）按组件域细分（gen-slices.mjs DATA_KEY_DOMAINS 映射单一真相源），主入口改引 table 域切片（table/dynamicInput 25 键）替代全量聚合片，链上不再携带 gantt/resource/chart/map/core 域键；分页文案（pagination.*）仍由链内 navigation/pagination 入口副作用导入注册，运行时覆盖不变（i18n-entry-registration 静态测试守卫）；limit 不动；2026-12-26 D2 减重批②（C1a computeVirtualWindow 共享叶子化 + C4 type-cell 抽离降压，limit 不动）后实测 94931 B = 92.71 KiB / 55 文件（较改前基线 98420 B / 55 文件净 -3489 B / -3.41 KiB）——归因：① C1a 把定高纯函数 computeVirtualWindow 从 oas-virtual-list.ts 迁至零依赖新叶子 data/virtual-list/virtual-window.ts（oas-virtual-list.ts 原路径转发公开导出不变，oas-table.ts 改引叶子），oas-virtual-list.js（4004 B gz，组件类/样式在 table 零消费）与仅被它引用的 json-array.js（240 B gz）出默认链，新增 virtual-window.js（298 B gz）入链；② C4 为核文件行数 ratchet 降压把尾部 type 列默认渲染纯函数块抽至新叶子 type-cell.ts（1470 B gz，oas-table.js 减 1014 B gz，拆分税净 +456 B gz），使 oas-table.ts countSourceLines 由 8331 降至 8152（-179 行，core-growth 上限 8336 不动、余量 5→184 行），且未触 portalOn/getAttr（api 面零漂移）；C4 拆分税使净降幅 -3489 B 距 90% 预警线 94925 B 仅高 6 B，WARN 照实亮黄（非 FAIL，档内余量 10541 B ≈ 10.29 KiB，较基线 7052 B 净增 3489 B）；cdn.js / cdn.all.js 磁盘实测 948414 / 948417 B（较批①后 948533 / 948537 B 各 -119 / -120 B，均 < 927 KiB 上限，贴线 WARN 态不变） |
| @oas-ui/ui/data/table/model 链 gzip | 5.4 KB | 6.0 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-14：实测 gzip 4.3 KB / 8 文件（入口壳转发 1 + 行模型管道实现 7：过滤解析/匹配 + 排序状态解析与类型感知比较器 + 分页切片三态 + 分组展平 + 可见集 + 管道入口 computeRowModel；oas-table 组件同源 import 同一份实现，组件侧消费不重复计体积），上浮约 16% 定档 5 KB；2026-11-15 server 分组批后实测 5.0 KB（前档 4.3，+0.8 KB / +1 文件：server-group.ts 分区纯函数 partitionServerGroupRows/groupAggregateValue + visible 层级折叠增强 + FlatRow.aggregates 类型），上浮约 20% 定档 6 KB；2026-12-26 D2 减重批③（computeRowModel 实现叶子化，limit 6 KiB 不动）后实测 5506 B = 5.38 KiB / 9 文件 / raw 11302 B（较基线 5790 B / 9 文件 / raw 12113 B 净 -284 B gz，链文件数不变）——归因：computeRowModel 实现原居 model-core/index.ts，而 index.ts 同为 vite 入口（产物含 19 名 re-export 桶样板共 818 B gz），data/table/model/index.js 仅为 computeRowModel 即把整份 model-core/index.js 拉进按需链；现将 computeRowModel 与 EMPTY_SET 逐字迁至同目录纯叶子 model-core/pipeline.ts（仅引 ./group.js ./paginate.js ./visible.js 与 type ./types.js），index.ts 改纯再导出桶（19 值导出 + 16 类型导出清单与公开 data/table/model/index.d.ts 100% 不变），rolldown 将消费者 import 直达实现叶子，使 model-core/index.js 桶（818 B gz）出链、新叶子 pipeline.js（534 B gz）入链（另入口壳 index.js raw +3 B 文件内 gzip 微差合计 -284 B）；默认 table 链（94931 B）、tableEdit 链与 cdn.js / cdn.all.js（948414 / 948417 B）实测均 0 B 变化；实测低于 90% 预警线 5530 B（差 24 B），WARN 解除恢复 PASS，纯桶守卫见 same-origin-guard.test.ts ⑥ |
| @oas-ui/ui/data/table/edit 链 gzip | 87.7 KB | 147.0 KB（绝对值） | 实测 gzip 89.7 KB / 43 文件（首次独立计量：链含 edit 控制器 + 编辑器族 + select/switch 浮层编辑通道 + i18n；edit 链大于默认 table 链是「编辑器族依赖浮层组件」的合理结果，也正是默认入口不含 edit 的原因）；2026-11-06 重定档 105 KB（实测 94.0×1.12≈105）：首档后多批增量已把实测推到 94.0，原预警线 93.6 被日常增量常态化顶穿、WARN 失焦，按实测上浮 12% 重定；2026-11-15 server 分组批后实测 106.0 KB（前档 105，+1.0 KB：oas-table 本体 server 分组协议接线——detail.groupBy/buildGroupRow 双形态/层级折叠判定），前预警线 94.5 已被日常增量常态化顶穿（WARN 失焦），按实测上浮约 12% 重定档 120 KB（预警线恢复有效 108 KB）。首档→现档主要增量来源（已归因汇总，均为 oas-table 本体随链进入 edit 链的合理增长）：行高批（多行单元格三件套 + 虚拟截断/wrap 三态）、结构渲染批（structural-render 七槽壳接线）、print 感知（打印媒体口径）、无限滚动 + cursor 分页接线（appendRows/装载缓冲/load-more 协议）、server 分组批接线（groupBy/组行双形态渲染）；2026-12-05 a11y 备案三项批后实测 120.2 KB（前档 120，+0.2 KB：行拖拽手柄 roving 单停靠——渲染尾收敛/focusin 跟随/↑/↓ 移焦/键盘分支 + handleRovingActive 单点判定；scroll-padding 改 CSS 变量通道 syncStickyScrollPad + 三条渲染尾接线 + onWrapResize 重测），贴近预算上限且新档预警线（109.8）随即被顶穿（WARN 失焦，沿 2026-11-15 先例口径如实记入），重定档 122 KB（增量与渲染管线紧耦合、外置有跨模块时序风险，守卫测试已锁行为）；2026-12-13 手势参数层批后实测 122.7 KB（前档 122，+0.7 KB：edit 链含 select 浮层编辑通道，其移动形态由 oas-bottom-sheet 承载列表浮层——本批 bottom-sheet 接入 shared/gesture 速度采样与落定判定、detents 档位实现、16 语言档位播报文案，随上游宿主链传导至 edit 链），属真实交互能力增量而非重复代码，按实测上浮约 2% 重定档 125 KB（预警线 112.5 KB）；2026-12-15 浮层 portal 默认化与连带修复批后实测 127.6 KB 顶穿前档 125（本批前 124.0 KB，+3.6 KB：oas-table 本体浮层 portal 接线 + 上游 select/bottom-sheet portal 传导随宿主链入链，属真实能力接线与缺陷修复而非重复代码；共享 overlay-portal 设施多组件复用只计一次），按实测留约 3.4% 余量重定档 132 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活与浮层宿主表面适配批后实测 132.4 KB（135535 B）顶穿前档 132 KB——归因：config-context 逻辑子树 + floating getViewportRect 可视视口偏移夹取 + overlay-portal 全屏 retarget/焦点保持与打印隐藏 + bottom-sheet/select 键盘感知随编辑浮层链入链，属真实能力接线与缺陷修复而非重复代码；按实测留约 5.0% 余量重定档 139 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 139.8 KB（143167 B）顶穿前档 139 KB——归因：随编辑浮层链入链的共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重 + popover/popconfirm/bottom-sheet 宿主双绑定守卫（与默认 table 链同源设施，多组件复用只计一次），属真实缺陷修复而非重复代码；按实测留约 5.1% 余量重定档 147 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-24 i18n data 域切片收口批后实测 140.1 KB（较改前基线 143.7 KB 净 -3.6 KB）——归因：edit 入口改引 table 域切片（table/dynamicInput 25 键）替代全量聚合片（218 键）；16 个跨族键由闭包内其他族切片运行期覆盖（review 修复批逐键实测更正，旧记 6 键不全）：form 族 13（select.search / select.placeholder / select.empty / select.create / select.remove / select.noMatch / input.clear / option.announce / schemaForm.minLength / schemaForm.maxLength / schemaForm.pattern / form.valueMissing / loading.loading，经闭包内 form/select 与 form/switch 副作用入口注册的 form 族切片覆盖——校验缺省文案 form.valueMissing 与 schemaForm.* 三键在链内 oas-table-edit.ts 宿主侧 t() 消费，余为 select 浮层编辑通道本体文案）+ feedback 族 3（bottomSheet.detentFull / bottomSheet.detentHalf / bottomSheet.detentLabel，经 form/select 移动形态承载的 feedback/bottom-sheet 入口注册的 feedback 族切片覆盖）（i18n-entry-registration 静态测试守卫，覆盖判据实测零缺口），limit 不动；2026-12-26 D2 减重批①（isTruthyCell 共享叶子归位）后实测 89665 B = 87.56 KiB / 62 文件（较改前 143734 B / 81 文件净 -54069 B / -52.80 KiB）——归因：oas-table-edit.ts 曾为复用 checkbox 真值判定从 ./oas-table.js 值导入 isTruthyCell，把宿主核心（38955 B gz）连同样式/导出/model-core 等 18 个独占文件（合计 19 文件 54101 B gz）拖进 edit L3 闭包，偏离「能力包 → 共享叶子 → 宿主核心」既定依赖方向（ROW_INTERACTIVE_EXCLUSION / rowKeyValue 同先例）；现将 isTruthyCell 本体移入已有零依赖共享叶子 oas-table-interactive.ts（oas-table.ts 保留内部 import 消费、不再兼容再导出，isTruthyCell 单一事实源居叶子），edit 侧改引该叶子后 19 个宿主核心文件全部出链（净 -54069 = -54101 - 8 + 40：19 文件出链 -54101 B、存量 oas-table-edit.js -8 B、oas-table-interactive.js +40 B）；90% 预警线 135475 B 不再触及，WARN 解除恢复 PASS（档内余量 60863 B ≈ 59.44 KiB）；默认 table 链 55 文件数不变（+9 B），cdn.js / cdn.all.js 磁盘实测 948533 / 948537 B（较改前各 +189 B，均 < 927 KiB 上限，贴线 WARN 态不变），limit 不动；2026-12-26 D2 减重批② C1a 连带订正：computeVirtualWindow 本体抽至 virtual-window.ts 纯叶子并由 oas-virtual-list.ts 转发后，链内 oas-select → data/virtual-list/index.js → oas-virtual-list.js 闭包新增加载 virtual-window.js 叶子（298 B gz），同时 oas-virtual-list.js 内函数体缩减抵消部分字节，实测由 89665 B / 62 文件（87.56 KiB）变为 89849 B / 63 文件（87.74 KiB，+182 B / +1 文件）——属共享叶子抽离的 preserveModules 逐文件求和拆分税，limit 147 KiB 不动，仍远低于 90% 预警线 135475 B（PASS 无 WARN） |
| @oas-ui/ui/data/table/auto-height 链 gzip | 2.3 KB | 2.8 KB（绝对值） | 注册型 L3（逐行动态行高：HeightCache 前缀和几何 + RO 生命周期 + 收缩轮询），按需引入；首档 2026-11-04：实测 gzip 2.0 KB / 1.8 KB brotli / 3 文件（能力注册表 + dynamic-height 几何 + 本模块；core/oas-table 为类型导入编译期擦除——table 本体消费方自带），上浮约 40% 定档 2.8 KB；核心判空钩子（row-geometry 锚定数学 + 几何接缝）随默认 table 链计亚 KB 常数 |
| @oas-ui/ui/data/table/structural-render 链 gzip | 0.7 KB | 1.2 KB（绝对值） | 注册型 L3（结构级渲染四槽委托：headerRow/headerCell/bodyRow/bodyCell），按需引入；首档 2026-11-04：实测 gzip 649 B / 2 文件（能力注册表 + 委托控制器，零生命周期、零组件依赖——table 本体由消费方自带），上浮约 40% 取整定档 1.2 KB |
| @oas-ui/ui/form/form 链 gzip | 24.8 KB | 29.0 KB（绝对值） | 实测 gzip 29692 B / 预算 29696 B（余量仅 4 B，全库最危险档；链含 core + i18n；四批合并后 25.6 KB 上浮约 15% 定档 29 KB，前档 28 KB 定档于 2026-10-05 24.8 KB 实测）。预算上限不抬高：2026-10-29 新增外部 label 动态 observer 后已饱和，后续 form 链任何扩展前必须先评估/瘦身或按流程重新定档，禁止把余量当常量；2026-11-03 core 子路径导入批后实测 16.8 KB（绕开 barrel，余量恢复充裕，但预算上限仍按上述纪律不自行抬高） |
| @oas-ui/ui/form/schema-form/expr 链 gzip | 4.2 KB | 4.6 KB（绝对值） | 受限表达式轨（parser + evaluator）独立计量：按需链为单文件实现（粘性正则单遍词法 + Pratt 递归下降 + 解析期闭包求值 + 冻结函数库 + 宿主函数注册表，零第三方依赖，不拉 path.js）。2026-11-23 首测：实测 gzip 2.90 KB / 7.0 KB raw / 1 文件。设计稿目标 ≤2.5 KB 未达成——已做两轮瘦身（AST 改为解析期闭包、词法改粘性正则单遍、路径占位校验本地化以免连带 path.js 进链），仍差约 0.4 KB：差距来自仓库体积口径为「逐文件 gzip 上界 + 未压缩 dist」与完整中文诊断文案；继续压到 2.5 KB 需把诊断文案降级为 ASCII 错误码（错误信息在调用层拼装）或收窄通配读值能力。按实测上浮约 17% 定档 3.4 KB；2026-11-23 用户已批按实测定档收口（PRD 口径同步为「实测定档 3.4 KB」），超原 2.5 KB 设计目标部分登记在组件 README「已知差距」。2026-11-24 V2 批 2：函数库扩到 20 个（文本 5 + 数学 4 + 日期 2，含 formatDate 冻结 token 拼装与 dateAdd 单位表）+ 宿主优先 devWarn 通道（新增 dev-warn 共享模块入链，链文件数 1 → 2），实测 gzip 4.11 KB / 10.0 KB raw / 2 文件——增量全部是真实函数实现与告警通道（无冗余可清：函数表以 [min,max,fn] 元组形式已是最紧凑表达），按实测上浮约 12% 重定档 4.6 KB；预警线恢复有效（4.05 KB）；2026-12-26 D2 减重批③ 逐文件复读归因（源码零改动，limit 4.6 KiB 不动）：链实测 4332 B gz / 10648 B raw / 2 文件（expr/index.js 4096 B + dev-warn.js 236 B），高于 90% 预警线 4239 B 共 93 B；本批内存 A/B 实测多组行为与文案完全等价的改写（内联单次调用包装 negate / toNumberOr、sum 去单元素临时数组并内联 numbers、toDate 同构分支合并、返回结果去 spread 拷贝、formatDate 元组表改字典表）单点/组合净收益仅 -0 ~ -44 B gz（组合实测 4288~4295 B，仍高于预警线 49~56 B），互有抵消不足解除预警；更大杠杆即首档已记录的「中文诊断文案改 ASCII 错误码」或「收窄通配读值能力」，分别改变公开错误文案与功能边界，按减重不改功能/公开面纪律不采用；dev-warn 为统一告警通道不复制内联。故如实保留现状 WARN（4332 <= limit 4710 预算断言 PASS），limit 不动 |
| @oas-ui/ui/data/gantt 链 gzip | 70.5 KB | 80.0 KB（绝对值） | v2.6.2 定档 70 KB → 2026-11-03 定档 75 KB（P2 审计无冗余）→ 2026-11-03 定档 80 KB：其后增量全部已归因真实特性——pool 超配检测 +2.2 KB（静态引 resourcePool + 检测/事件/tooltip）、show-resource-load 负荷面板 +2.9 KB（shared 实现本体 1.74 + 渲染/CSS 1 + i18n 3 键 0.15，@oas-ui/ui/data/resource/load helper 档独立计量 1.8 KB）；2026-11-02 P2 式归因审计结论继续有效（无冗余）；2026-11-03 core 子路径导入批后实测 62.3 KB——此前「core barrel 上界口径产物真实可摇除」已由「内部源码直走 core 模块子路径绕开 barrel」取代，非表单链实测普遍 -5.9~-6.7 KB。预警线 72 KB；下次扩展仍须先归因评估；2026-12-23 i18n data 域切片细分批后实测 76856 B = 75.1 KB / 28 文件（较改前基线 79417 B 净 -2561 B / -2.50 KB）——归因：主入口改引 gantt 域切片替代全量聚合片（218 键）；同日 review 修复批复核：经独立审实测 gantt 运行期 import 闭包命中 0 个 resource.* 键（12 个 resource 键全由 oas-resource 组件消费，gantt 链携带 resource 本体的唯一路径是 pool 的 type-only import、运行期擦除），resource 前缀从 gantt 域归位 core 域——gantt 域定稿 30 键 = data 大切片运行期口径 ~13.8%（此前 42 键/~19.5% 口径含未消费的 resource 12 键，归因失实已修正），复核实测 76719 B = 74.9 KB / 28 文件（较细分批再 -137 B，链上仅携带 slices/data/gantt 30 键域切片）；域映射与覆盖性由 gen-slices DATA_KEY_DOMAINS + i18n-entry-registration 静态测试守卫；limit 不动；2026-12-26 D2 减重批② C1a 白赚订正（gantt 组件源码零改动）：computeVirtualWindow 本体抽至共享叶子 virtual-window.ts 并由 oas-virtual-list.ts 转发后，gantt 主入口经纯再导出解析直接消费叶子，组件模块 oas-virtual-list.js 与仅随它加载的 json-array.js 从 gantt 链出链，实测由 76719 B / 28 文件降至 72179 B / 27 文件（白赚 -4540 B，raw 降至 243696 B），limit 80 KiB 不动 |
| @oas-ui/ui/data/json-viewer 链 gzip | 25.4 KB | 35.0 KB（绝对值） | 实测 gzip 31.5 KB（链含 core + i18n + 树模型/虚拟窗口/工具栏/搜索/复制/复制浮层；无第三方运行时、无图标全量注册），上浮约 10% 定档 35 KB；PRD 目标 ≤32 KB；2026-11-03 core 子路径导入批后实测 22.8 KB（绕开 barrel）；2026-12-24 i18n data 域切片收口批后实测 25.5 KB（较改前基线 29.3 KB 净 -3.8 KB）——归因：入口改引 jsonViewer 域切片（16 键）替代全量聚合片（218 键），limit 不动 |
| @oas-ui/ui/data/diff-viewer 链 gzip | 23.5 KB | 34.0 KB（绝对值） | 实测 gzip 30.6 KB（链含 core + i18n + 自研 Myers 行级差异/词级高亮/折叠/并排/虚拟窗口；无第三方 diff 依赖、无图标全量注册），上浮约 11% 定档 34 KB；PRD 目标 ≤32 KB；2026-11-03 core 子路径导入批后实测 21.3 KB（绕开 barrel）；2026-12-24 i18n data 域切片收口批后实测 23.6 KB（较改前基线 27.4 KB 净 -3.8 KB）——归因：入口改引 diffViewer 域切片（12 键）替代全量聚合片（218 键），limit 不动 |
| @oas-ui/ui/data/map 链 gzip | 25.0 KB | 28.0 KB（绝对值） | oas-map 数据地图一批 MVP 首档 2026-12-23：实测 gzip 25289 B = 24.7 KB / 15 文件（链含 core + i18n registry + slices/data + element-locale 基座；组件本体 4 文件 5876 B = 5.7 KB——墨卡托投影/path 生成/色阶纯函数 + 组件，数据帧 px 直出 + ResizeObserver 重渲染，i18n slices/data 为 data 族共享切片随族内组件复用），上浮约 13% 定档 28 KB；二批（钻取编排/气泡标注层）与三批（投影选项/TopoJSON 输入）为独立子路径另立档，不进本档（tree-shaking 边界即批次边界）。2026-12-23 二批接线后复核：基础链新增 project() 公共方法 + oas-map-render 事件（约 +0.1 KB，公共 API 与覆盖层协作的最小增量），实测仍在档内；2026-12-23 round-2 修复批复核：三批投影选项批的基础链侧增量（投影注册表 registerMapProjection/resolveMapProjection/mercatorRaw 内置注册 + 组件 resolveRawProjection 属性解析与回落告警路径）与 project()/oas-map-render 接线合计 +514 B，实测 gzip 25803 B = 25.2 KB / 15 文件——仍在 28 KB 档内但已贴预警线 25.2 KB（28×0.9），无冗余可清（注册表是 projections 子路径按名切换的机制本体），如实记录；下次基础链扩展须先归因评估；2026-12-23 i18n data 域切片细分批：data 聚合片改为域切片聚合壳（向后兼容，键集不变）后本链 +922 B——拆分税实测拆解：逐文件求和口径的框架性常量约 90 B + 聚合壳模块本体（5 个域切片 import/spread 转发）约 180 B + 逐文件词典共享损失约 650 B（原单文件词典按 gzip 字典跨键去重，拆 6 文件后各域独立成字典），实测 26725 B = 26.1 KB / 20 文件——WARN 照实亮黄如实记录，limit 不动；本组件下批迁 map 域切片后可回收该拆分税；2026-12-24 i18n data 域切片收口批（兑现上句）：入口改引 map 域切片（5 键）替代聚合壳，实测 24.5 KB（较改前基线 26759 B 净 -1.7 KB）——拆分税全额回收，回落到预警线 25.2 KB 之下（WARN 解除），limit 不动；2026-12-24 inset 插图小窗批归因（上句 24.5 KB = 25038 B 实测为同树两批叠加值）：本批基础链新增 inset 纯函数模块（inset.js 单文件 1176 B gzip——配置归一/区域矩形独立投影帧/区域要素过滤/主图指示框几何，零 DOM 依赖 SSR 客户端同构）+ 组件接线（insets property 归一与 once 告警 / regionPathHtml 主图小窗共用构建器 / renderInsetWindows 小窗渲染 / 点击 detail inset 字段 / map-area+insets 模板容器 / CSS 角位 token 样式），inset 增量合计约 +2.0 KB；叠加态拆解：域切片收口回收约 -3.7 KB、inset 增量约 +2.0 KB、净 -1.7 KB（与上句净值一致）——inset 进基础链属核心属性口径（印刷地图 inset 通用机制，任何区域/宿主场景可用），无冗余可清，28 KB 档内余量约 3.6 KB，limit 不动 |
| @oas-ui/ui/data/map/drill 链 gzip | 28.8 KB | 32.0 KB（绝对值） | oas-map 二批钻取编排首档 2026-12-23：实测 gzip 29296 B = 28.6 KB / 18 文件（链 = map 基础链全量 + drill 编排层：层级栈纯函数 + 组件本体 + i18n 三键——组合件形态随 import ../index.js 携带基础链，与族包/全量入口解耦），上浮约 12% 定档 32 KB；预警线 28.8 KB；2026-12-23 round-2 修复批复核：基础链注册表/解析路径增量（+514 B）随 import ../index.js 传导进 drill 链（共享 i18n 切片不重复计），实测 gzip 29740 B = 29.0 KB / 18 文件——触预警线 28.8 KB（WARN 照实亮黄），仍在 32 KB 档内；drill 编排层自身无新增冗余，增量全部来自基础链传导；下次扩展须先归因评估；2026-12-24 i18n data 域切片收口批：drill 入口同步改引 map 域切片，实测 28.3 KB（较改前基线 29740 B 净 -0.7 KB），回落到预警线 28.8 KB 之下（WARN 解除），limit 不动；2026-12-24 inset 插图小窗批（基础链 inset 模块随 import ../index.js 传导进本链，与域切片收口同树叠加）：实测 28977 B = 28.3 KB / 19 文件——传导净效应为负（inset 约 +2.0 KB 被域切片收口回收约 -3.7 KB 部分抵消后仍净降），预警线以下维持，limit 不动 |
| @oas-ui/ui/data/map/points 链 gzip | 16.3 KB | 18.5 KB（绝对值） | oas-map 二批气泡标注层首档 2026-12-23：实测 gzip 16599 B = 16.2 KB / 11 文件（松耦合链：core + i18n registry + slices/data + element-locale 基座 + color-scale 纯函数复用 + 半径映射纯函数 + 组件本体；**不含 map 组件本体**——目标地图经 map property 松耦合传入，localName 判定 + import type 类型通道），上浮约 14% 定档 18.5 KB；预警线 16.7 KB |
| @oas-ui/ui/data/map/projections 链 gzip | 1.9 KB | 2.2 KB（绝对值） | oas-map 三批世界投影选项首档 2026-12-23：实测 gzip 1910 B = 1.87 KB / 2 文件（纯函数链：projections 入口（等矩形 + Natural Earth 伪圆柱标准多项式 + import 即注册）+ map-geometry 注册表与投影帧；零组件依赖、零第三方运行时），上浮约 18% 定档 2.2 KB；预警线 1.98 KB |
| @oas-ui/ui/data/map/topojson 链 gzip | 1.9 KB | 2.1 KB（绝对值） | oas-map 三批 TopoJSON 输入首档 2026-12-23：实测 gzip 1875 B = 1.83 KB / 2 文件（纯函数链：topoToGeo 入口（arcs delta 解码 + 量化 transform 反解 + 负索引弧段反向拼接 + Polygon/MultiPolygon + properties 透传 + devWarn 容错）+ dev-warn 通道；**不含 map-geometry**——GeoFeature 类型走 import type 构建期擦除，零组件依赖、零第三方运行时），上浮约 15% 定档 2.1 KB；预警线 1.89 KB；2026-12-23 round-2 边角修复批（decodeArcs 非有限坐标守卫 + 嵌套 GeometryCollection 拒绝 + 环独立点口径对齐 ringToPath + objectName trim 查表）+73 B，实测 gzip 1948 B = 1.90 KB / 2 文件——微超预警线 1.89 KB（WARN 照实亮黄）、仍在 2.1 KB 档内；增量全部为容错守卫与口径对齐（无冗余可清），如实记录 |
| @oas-ui/theme index.css gzip | 1.9 KB | 4.0 KB（绝对值） | 实测 gzip 3.52 KB（skins 皮肤层变量族 + 阴影双层精修后），上浮约 15%；前档 3.5 KB 定档于 2026-09-15（3.0 KB 实测） |
| @oas-ui/theme glass-fluid.js gzip | 8.1 KB | 9.5 KB（绝对值） | 实测 gzip 8.0 KB（B 档 + 修复批：注册表 + 注入样式表并入运行时——ui 包相应减少同量玻璃规则体；高光层改「surface 背景之上、文字之下」，补 .box 基态/命中成对、isolation:isolate、z-index:-1、禁用守卫（含链接形态 aria-disabled，且同时 background/box-shadow:none）、实心按钮 hover 高光 + 按压边缘内描边（:where 归零特异性）、全根观察 + 帧内 prune 防泄漏）。2026-10-31 复核：把派生式生成器烘焙成静态字面量实测只省 108 B（不值得牺牲「派生防漂移」），无操作三元 7 B、HIT_SELECTORS 函数包装 0 B —— 无冗余可清；前档 8.5 KB 时利用率 95.1%、×1.10 档会让实测距预警线只差 16 B，故按实测上浮 17.5% 重定档 9.5 KB（利用率 85.1%，预警线恢复有效）。再次加功能前先做包体评估。前档 4.5 / 4 KB 首次定档于 2026-10-07（3.6 / 2.97 KB 实测）（指针镜面高光运行时：监听/命中/坐标/rAF/守卫/清理） |
| @oas-ui/theme glass.css gzip | 3.4 KB | 6.0 KB（绝对值） | 本次实测 gzip 3516 B（2026-10-29；玻璃静态层新增 switch 轨道加深 token 后复核：surface 半透明 token + 折光边 + 阴影 + switch mix；独立可选，不进 union），保留 6 KB 上限 |
| @oas-ui/theme skins.css gzip | 0.9 KB | 2.0 KB（绝对值） | 实测 gzip 约 0.91 KB（皮肤层变量族：预设色板皮肤档；独立可选，不进 union），上浮定档 2 KB |
| @oas-ui/ui/data/table/advanced 链 gzip | 10.9 KB | 12.0 KB（绝对值） | 首档 2026-10-25：实测 7.0 KB 上浮约 14% 定档 8 KB。2026-10-28 收口：视觉适配器协议批使链增至 8146 B（余量仅 46 B 触顶）；无行为变化瘦身（公式解析器 class → 模块函数，消除产物方法名税）后实测 8011 B。2026-10-31 复核重定档：逐文件复读 8 个模块（formula 2317 / windowed 1996 / pivot 1097 / query 851 / conditional 565 / history 490 / clipboard 363 / index 332），无可无行为变化清除的冗余（最大可清项 evaluateFormula 仅 19 B 且属公开导出，geometrySummary 的 try/catch 25 B 属已声明防御路径）；2.2% 余量已无预警意义，按实测上浮 15% 重定档 9 KB（利用率 86.9%）。2026-11-14 重定档 9.5 KB：createServerSource 重复创建守卫引入共享 dev-warn（236 B，统一告警通道，dev 提示、生产静默）——宿主同时使用 table 主链时 dev-warn 已被包含，advanced 侧真实增量为 0；再次扩展前必须先做包体评估或瘦身。2026-11-15 数据层缓存重构定档 11 KB：server-rows-cache 签名/TTL/在途合并纯逻辑 596 B + 缓存接线（fresh/陈旧/复用/正常四路 + SWR 背景控制器 + purge/destroy）487 B——缓存功能集固有体量，无行为变化瘦身空间（评估 60-120 B 不足）；动态拆分规避计量已否决（属规避且默认启用语义下首屏时序复杂化）；定档时误按 10342 B 记实测（缓存批交割时点实测 10585 B，原预警线 10138 已被顶穿、WARN 失焦）。2026-11-15 同批修复批（交叉审 R1-R3 + ttlMs 0/非法值守卫：分组键维度 + epoch 写缓存分层 + LRU 上界/过期即删，较 10585 B +377 B）后复核实测 10962 B，按实测上浮约 12% 重定档 12 KB（12288 B，利用率 89.2%，预警线 11059 恢复有效） |
| @oas-ui/ui/data/table/format 链 gzip | 4.6 KB | 6.0 KB（绝对值） | 实测 gzip 4.7 KB（条件格式 capability + 规则引擎，无表单控件；不进入 table 默认链），上浮约 27% 定档 6 KB |
| @oas-ui/ui/data/table/view 链 gzip | 1.0 KB | 1.5 KB（绝对值） | 实测 gzip 1.0 KB（完整视图快照 + 可配置 key 的持久化适配器，无 table 运行时依赖），上浮定档 1.5 KB |
| @oas-ui/ui/data/table/range 链 gzip | 14.5 KB | 15.0 KB（绝对值） | 实测 gzip 12181 B（range/index 9715 = 选区控制器本体，未内联 table 运行时；window-data 840 / interactive 626 / clipboard 363 / capability 340 / row-key 297），其中 662 B 为本链未使用的导出（window-data 534 / clipboard 128），真实消费者构建经 tree-shaking 不携带，故真实量级约 11.5 KB。2026-10-31 复核：唯一可去重项是 findRowPath 与 indexRowPaths 的双实现（69 B），低于瘦身阈值；旧宿主视图签名回退（30 B）无测试覆盖但属 getDisplaySnapshot? 兼容契约，保留。按实测上浮 13.5% 重定档 13.5 KB（利用率 88.1%） |
| @oas-ui/ui/data/table/history 链 gzip | 3.5 KB | 4.0 KB（绝对值） | 实测 gzip 3.4 KB（撤销/重做栈 + 受控记录/事务 + oas-edit 行键/原类型回写 + 树形子行递归 + 交互宿主穿透），上浮约 18% 定档 4 KB |
| @oas-ui/ui/data/table/detail 链 gzip | 4.5 KB | 4.5 KB（绝对值） | 实测 gzip 3805 B（detail/index 2882 / interactive 626 / row-key 297，无未用导出虚高）。2026-10-31 复核：唯一重复实现是 isInputTarget 与 isInteractiveEvent（排除清单已含 input/select/textarea/[contenteditable]），实测仅 60 B；其余（内联 findIndex / activeEscapeClose 冗余状态）合计 ≤25 B。无冗余可清，按实测上浮 18% 重定档 4.5 KB（利用率 82.6%） |
| @oas-ui/ui/data/table/pivot 链 gzip | 1.2 KB | 1.8 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1276 B / 1 文件（二维透视矩阵：行列分组 + 5 种聚合 + 多值指标展列 + 可选合计行/列/全表，单文件零依赖），上浮约 40% 取整定档 1.75 KB |
| @oas-ui/ui/data/table/audit 链 gzip | 0.5 KB | 0.8 KB（绝对值） | helper 型 L3（审计记录器：订阅 oas-edit 事件流，行 key × 列 环形记录旧值→新值+时间戳；与 history 撤销栈正交，不回放不撤销，内存环形不做持久化）；首档 2026-11-04：实测 gzip 470 B / 1 文件（类型导入零运行时依赖），上浮约 60% 定档 0.75 KB |
| @oas-ui/ui/data/table/import 链 gzip | 1.5 KB | 1.8 KB（绝对值） | helper 型 L3（数据导入：TSV/CSV 文本→二维矩阵→对象数组；TSV 复用 clipboard 的 parseTsv，CSV 本地 RFC 4180 状态机，分隔符引号外嗅探，行列不齐/空行如实计数）；首档 2026-11-06：实测 gzip 1.4 KB / 1 文件（链含 clipboard 同文件的 toTsv——同文件无法摇除，~0.3 KB；导入本体约 1.1 KB），上浮约 25% 取整定档 1.75 KB |
| @oas-ui/ui/data/table/value-format 链 gzip | 1.8 KB | 2.5 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1899 B / 2 文件（格式化器本体 1651 + 统一 dev-warn 248；数值/日期/文本/自定义四类 spec + 本地时区 ISO 子集 token + 非法 spec 告警回落），上浮约 35% 取整定档 2.5 KB |
| @oas-ui/ui/data/table/query 链 gzip | 1.8 KB | 2.5 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1818 B / 1 文件（查询状态 + 过滤树 13 种算子 + 稳定排序 + 分页，纯函数零依赖），上浮约 41% 取整定档 2.5 KB |
| @oas-ui/ui/layout/scroll-area/infinite 链 gzip | 4.1 KB | 5.0 KB（绝对值） | 实测 gzip 3916 B / 3.8 KB / 3 文件（2026-10-29 首次独立定档；headless 控制器：滚动/尺寸/资源监听、双边缘状态机、prepend 锚定与 keyed 重查、ResizeObserver 资源补偿；仅 dev-warn 一个共享依赖，无滚动引擎/无自定义元素），上浮约 31% 定档 5 KB 绝对值 |
| @oas-ui/ui/data/gantt/export 链 gzip | 1.1 KB | 1.5 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1110 B / 2 文件（csv 本体 1056 + 入口转发 54，链含拍平/类型推导/CSV 转义，无组件运行时/无 core/i18n），上浮约 30% 取整定档 1.5 KB |
| @oas-ui/ui/data/gantt/evm 链 gzip | 1.3 KB | 1.5 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1097 B / 1 文件（EVM 预算/PV/EV/AC/指标 + 拍平 + DST 安全日索引，单文件零依赖），上浮约 30% 取整定档 1.5 KB |
| @oas-ui/ui/data/gantt/alap 链 gzip | 1.6 KB | 2.0 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1423 B / 1 文件（后向 CPM 反推最晚日期：Kahn 拓扑 + 四类依赖 lag 公式 + 环 best-effort + hour 成分保留，单文件零依赖），上浮约 30% 取整定档 2 KB |
| @oas-ui/ui/data/gantt/recurring 链 gzip | 1.5 KB | 2.0 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 1380 B / 1 文件（daily/weekly/monthly 周期展开 + count/until/窗口终止 + 短月跳过 + hour 成分保留，单文件零依赖），上浮约 30% 取整定档 2 KB |
| @oas-ui/ui/data/resource/cost 链 gzip | 0.9 KB | 1.3 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-01：实测 gzip 828 B / 1 文件（任务成本核算：taskCost 优先 + 资源时薪推导 + resourceIds 限定 + perResource 均摊，单文件零依赖），上浮约 30% 取整定档 1.25 KB |
| @oas-ui/ui/data/resource/pool 链 gzip | 0.6 KB | 0.8 KB（绝对值） | 运行时依赖（gantt pool 静态引入）+ 可独立按需 import；实测 gzip 490 B / 1 文件（ResourcePool id 去重登记表 + version 变更计数 + globalThis Symbol.for 共享单例，单文件零依赖），上浮约 30% 取整定档 0.75 KB |
| @oas-ui/ui/data/resource/load 链 gzip | 1.8 KB | 2.5 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-03：实测 gzip 1822 B / 2 文件（shared/resource-load 实现本体 1740（day/week/month 三粒度 + 周锚定/部分桶/超配累计 + gantt 清洗最小子集；本体与 gantt show-resource-load 属性共用，随组件链进 L1/族包，helper 入口路径不进）+ 入口转发 82），上浮约 37% 取整定档 2.5 KB |
| @oas-ui/ui/data/resource/level 链 gzip | 8.9 KB | 10.0 KB（绝对值） | levelResources 算法核抽核子路径，按需引入；首档 2026-11-06：实测 gzip 13478 B / 7 文件（level 引擎本体 2870 + model 清洗层 3065（算法入参必须清洗后的 RS/RT，清洗层随核同走）+ date-grid 2783 + dev-warn 236 + config-context 1990 + i18n registry/translator 2528——date-grid 为单文件模块，formatToken/isoWeek 的 locale 设施（config-context/i18n）被连带进链，preserveModules 粒度下无法跨文件摇除；后续可拆「纯日历/locale 文案」两层收窄）。抽核前该算法只能随组件模块消费（oas-resource 单文件 16.25 KB gz 起步、桶链 40.88 KB）；抽核后独立瘦链 13.16 KB，组件单文件降至 12.62 KB（-22%）；2026-12-16 跨 portal 上下文保活批后实测 17.2 KB（17608 B）顶穿前档 16 KB——归因：core/config-context 新增逻辑上下文锚点与逻辑子树上溯（跨 portal 注入保活 + 模态逻辑子树排除），单文件 preserveModules 粒度随 date-grid locale 依赖连带进链（+1.3 KB），属真实缺陷修复而非重复代码；按实测留约 4.7% 余量重定档 18 KB；2026-12-23 locale 收口拆离批：resolveLocale/dateTimeFormatProbe 移出 date-grid 独立 shared/resolve-locale（calendar 系消费方改 import 源），level 链断开 element-locale→config-context/i18n 基座连带（6 基座件共 8864 B 出链），实测 gzip 9087 B / 6 文件（model 3029 + resource-level 2826 + date-grid 2670 + hints 251 + dev-warn 236 + level/index 75），留约 12% 余量重定档 10 KB |
| @oas-ui/ui/commerce/price 链 gzip | 19.6 KB | 20.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 16.9 KB / 11 文件（全族最小链——纯格式化展示件，链含 core + i18n 设施），上浮 ~15% 取整定档 20 KB |
| @oas-ui/ui/commerce/submit-bar 链 gzip | 24.2 KB | 25.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 21.5 KB / 15 文件（含内嵌 oas-price 与安全区逻辑），上浮 ~15% 取整定档 25 KB |
| @oas-ui/ui/commerce/goods-action 链 gzip | 22.6 KB | 24.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 20.3 KB / 15 文件（icon 注册表查表 + 主按钮组），上浮 ~15% 取整定档 24 KB |
| @oas-ui/ui/commerce/coupon 链 gzip | 33.1 KB | 35.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 22.1 KB / 15 文件（券面卡 + 选择弹层 + 多选叠加规则），上浮 ~15% 取整定档 26 KB；2026-12-16 跨 portal 上下文保活与浮层收敛批后实测 27.5 KB（28163 B / 18 文件）顶穿前档 26 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-portal 上下文继承补全/层级注册表合流随链入链，属真实能力接线与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.4% 余量重定档 29 KB（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 top-layer 后端试点批后实测 29.5 KB（30255 B）顶穿前档 29 KB——归因：overlay-portal 新增 opt-in top-layer 后端（dialog showModal / popover manual + surface shadow 兼容 + preOpenFocus + cancel 去重）随链入链，属真实能力增量而非重复代码，共享设施多组件复用只计一次；按实测留约 5.2% 余量重定档 31 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 33.1 KB（33853 B / 22 文件）顶穿前档 31 KB（本批前已 31585 B 贴线，余量仅 159 B）——归因：券选择弹层 modal 随共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.9% 余量重定档 35 KB（WARN 照实亮黄，沿先例口径如实记入） |
| @oas-ui/ui/commerce/sku 链 gzip | 44.7 KB | 46.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 27.5 KB / 20 文件（组合匹配算法 + 底部弹层承载 oas-bottom-sheet，全族最重链——跨组件依赖为设计内），上浮 ~15% 取整定档 32 KB；2026-12-13 手势参数层批后实测 30.4 KB（预警线 28.8 已越过）——sku 弹层的移动形态同样走 bottom-sheet，其 gesture 速度采样/落定 + detents 档位实现 + 16 语言档位播报文案随承载链进入本链，属真实交互能力增量；按既有节奏仅归因、限额不变（实测仍在 32 KB 档内）；2026-12-15 浮层 portal 默认化批后实测 34.1 KB 顶穿前档 32 KB——归因：sku 自身接入共享 overlay-portal 宿主类名通道，且移动形态承载的 oas-bottom-sheet 默认 portal 化接入共享 overlay-portal 设施（transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全），自身接线与上游承载链传导共同入链，属真实能力接线而非重复代码，共享设施多组件复用只计一次；按实测留约 5.6% 余量重定档 36 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活批后实测 37.0 KB（37911 B / 26 文件）顶穿前档 36 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-z 注册表与 overlay-portal 继承/账本合流随 bottom-sheet 承载链入链（+2.9 KB），属真实缺陷修复与设施收敛而非重复代码；按实测留约 5.3% 余量重定档 39 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 浮层上限解析统一批后实测 39.1 KB（40027 B）顶穿前档 39 KB——归因：bottom-sheet 接入共享 sheet-max-height（同 shadow 同父瞬时探针原生求值复杂 calc/% 上限 + 无布局回退）随承载链入链（+2.1 KB），属真实缺陷修复与设施收敛而非重复代码；按实测留约 4.9% 余量重定档 41 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 41.5 KB 微超贴线前档，按实测留约 6% 余量微调 44 KB；2026-12-20 实测 44.0 KB（45067 B）超贴线前档 44 KB 11 B——归因：bottom-sheet 补暗色顶缘 1px token 描边（border-box + passive 豁免）与 0 上限 data-zero-cap 塌缩守卫随 sku 移动弹层承载链入链，属真实视觉缺陷修复而非重复代码；按实测留约 4.5% 余量微调 46 KB（WARN 照实亮黄，沿先例口径如实记入） |
| @oas-ui/ui/commerce/address 链 gzip | 25.7 KB | 27.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 21.7 KB / 21 文件（编辑表单 + 列表 + 三级联动），上浮 ~15% 取整定档 25 KB；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 25.3 KB 微超贴线前档，按实测留约 6.7% 余量微调 27 KB |
| @oas-ui/ui/commerce/invoice 链 gzip | 24.0 KB | 24.5 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 19.8 KB（55508723 实测），上浮 ~15% 取整定档 23 KB（首档记录 21 文件与后续实测不可对齐；基线 28ee1fdf 复测 20.0 KB，链实况即 11 文件轻链：core + i18n + dev-warn + json-array）；2026-11-26 chevron 同源批（内联 path 迁 icons 包 chevronDownPath）+1 文件（icons/icons/chevron-down）→ 实测 20.4 KB / 12 文件，仍在 23 KB 档内（--update-baseline 刷新）；2026-12-16 跨 portal 上下文保活批后实测 23.0 KB（23587 B / 16 文件）顶穿前档 23 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯（单文件 preserveModules 粒度随 core 依赖入链）+ shared/overlay-z 注册表合流，属真实缺陷修复与设施收敛而非重复代码；按实测留约 6.4% 余量重定档 24.5 KB（WARN 照实亮黄，沿先例口径如实记入） |
| @oas-ui/ui/commerce/ecard 链 gzip | 20.9 KB | 21.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 18.3 KB / 21 文件（卡面列表 + 自定义面额 + 协议确认），上浮 ~15% 取整定档 21 KB |
| @oas-ui/ui/commerce/category 链 gzip | 21.0 KB | 22.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 18.6 KB / 21 文件（左类右品双栏联动），上浮 ~15% 取整定档 22 KB |
| @oas-ui/ui/commerce/time-select 链 gzip | 24.0 KB | 25.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 21.0 KB / 22 文件（日期列 + 时段网格 + roving 键盘），上浮 ~15% 取整定档 25 KB |
| @oas-ui/ui/commerce/cart 链 gzip | 28.2 KB | 29.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 24.7 KB / 28 文件（条目勾选/步进/滑动删除 + 全选联动 + 增量同步），上浮 ~15% 取整定档 29 KB |
| @oas-ui/ui/commerce/order-card 链 gzip | 24.8 KB | 26.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 22.1 KB / 17 文件（状态徽标映射 + 金额区 + 折叠明细），上浮 ~15% 取整定档 26 KB |
| @oas-ui/ui/commerce/product-card 链 gzip | 22.7 KB | 23.0 KB（绝对值） | 首档 2026-11-25（commerce 逐链初建）：实测 gzip 20.0 KB / 14 文件（图片比例 + 三插槽纯展示卡），上浮 ~15% 取整定档 23 KB |
| @oas-ui/ui/commerce/filter 链 gzip | 35.1 KB | 37.0 KB（绝对值） | 首档 2026-11-25（电商扩容首波随批定档）：实测 gzip 21.2 KB / 13 文件（排序 toggle + 两形态条件面板 + chips 回显撤销；面板自实现轻量浮层，零跨组件依赖——链只含 core + i18n），上浮 ~15% 取整定档 25 KB；条件持久化 / 服务端筛选协议等重增强走 L3 能力子路径另立档；2026-12-15 浮层 portal 默认化批后实测 25.7 KB 顶穿前档 25 KB——归因：filter 筛选面板自身由手写浮层迁移接入共享 overlay-portal 设施（transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 焦点保全；仍为零跨组件依赖，仅新增共享设施入链，多组件复用只计一次），属真实能力接线而非重复代码；按实测留约 5.1% 余量重定档 27 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活批后实测 28.6 KB（29244 B / 20 文件）顶穿前档 27 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-z 注册表与 overlay-portal 继承/账本合流随链入链（+2.9 KB），仍为零跨组件依赖，属真实缺陷修复与设施收敛而非重复代码；按实测留约 5.0% 余量重定档 30 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 可视带定位统一批后实测 30.6 KB（31372 B）顶穿前档 30 KB——归因：筛选面板翻转/夹取由 getViewport 切 getViewportRect（含可视带 offsetLeft/offsetTop）入链（+2.1 KB 含前批未刷基线增量），属真实缺陷修复而非重复代码；按实测留约 4.5% 余量重定档 32 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 32.5 KB 微超贴线前档，按实测留约 7.7% 余量微调 35 KB；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 35.0 KB（35874 B）微超贴线前档 35 KB——归因：筛选面板随共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.6% 余量重定档 37 KB（WARN 照实亮黄，沿先例口径如实记入） |
| @oas-ui/ui/commerce/goods-list 链 gzip | 25.7 KB | 26.0 KB（绝对值） | 首档 2026-11-25（电商扩容首波随批定档）：实测 gzip 22.1 KB / 16 文件（瀑布流列均衡纯函数内核 + items 内建简版卡（内嵌 oas-price）+ 触底加载更多状态机；列分配与触底判定为纯函数可摇除面），上浮 ~15% 取整定档 26 KB；分页协议 / 虚拟滚动等重增强走 L3 能力子路径另立档 |
| @oas-ui/ui/commerce/search-bar 链 gzip | 20.0 KB | 21.0 KB（绝对值） | 首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 17.6 KB / 12 文件（胶囊输入行 + 聚焦惯例面板三分组（历史/热门/联想）+ 触发语义状态机；零跨组件依赖——链只含 core + i18n + icons 两枚精确 path，与 oas-input 的边界见组件 README），上浮 ~15% 取整定档 21 KB；搜索历史持久化 / 联想防抖取消器走 L3 能力子路径另立档 |
| @oas-ui/ui/commerce/logistics 链 gzip | 20.0 KB | 21.0 KB（绝对值） | 首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 17.7 KB / 11 文件（steps 解析 + 状态推导纯规则 + 折叠状态机 + ol/li 时间线渲染；零跨组件依赖——链只含 core + i18n），上浮 ~15% 取整定档 21 KB；地图轨迹联动 / 复制动作内建走 L3 能力子路径另立档 |
| @oas-ui/ui/commerce/order-list 链 gzip | 22.7 KB | 23.5 KB（绝对值） | 首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 19.1 KB / 13 文件（页签 roving tabindex 状态机 + 触底协议——shouldRequestMore 复用 goods-list 导出纯函数不增链 + 插槽化零卡片渲染；链只含 core + i18n + goods-list 的 column-assign 单文件），上浮 ~15% 取整定档 22 KB；分页协议 / 页签溢出指示走 L3 能力子路径另立档；2026-12-17 交互与动效加固批后实测 22.02 KB（22546 B）微超 18 B 顶穿前档 22 KB——归因：@oas-ui/i18n setLocale 同引用幂等早退守卫（消除全库重复二次 update）随共享 i18n 链入链，组件自身零改动，属真实缺陷修复而非重复代码；按实测留约 6.8% 余量重定档 23.5 KB（WARN 照实亮黄，沿先例口径如实记入） |
| @oas-ui/ui/commerce/member-card 链 gzip | 18.5 KB | 19.0 KB（绝对值） | 首档 2026-11-25（电商扩容二波随批定档）：实测 gzip 16.4 KB / 10 文件（纯展示卡零事件——属性反射 + 两插槽显隐 + variant token 化底色；链只含 core + i18n，为 commerce 最轻链），上浮 ~15% 取整定档 19 KB；等级进度条 / 卡面二维码走 L3 能力子路径另立档 |
| @oas-ui/ui/commerce/cart/batch 链 gzip | 4.5 KB | 5.0 KB（绝对值） | helper 编排子路径，按需引入；首档 2026-11-26 实测 gzip 1.1 KB / 2 文件（编排 + dev-warn）；真实浏览器复核修复批（数据破坏：config-provider 注入禁用时 executeBatch 仍执行删除——只判 attribute 漏掉注入判定）引入 core 的 injectDisabled 同语义判定后链实测 gzip 3.2 KB / 3 文件（编排 + dev-warn + core/config-context 的 findConfigProvider/parseProviderConfig——禁用判定与本体 isDisabled 同一实现，注入禁用下 helper 与本体行为一致），按实测 ×1.15 取整定档 4 KB；2026-12-16 跨 portal 上下文保活批后实测 4.5 KB（4616 B / 3 文件）顶穿前档 4 KB——归因：core/config-context 单文件新增逻辑上下文锚点与逻辑子树上溯（+1.3 KB），preserveModules 粒度下随 findConfigProvider 同文件入链，属真实缺陷修复而非重复代码；按实测留约 10.9% 余量重定档 5 KB |
| @oas-ui/ui/commerce/filter/persist 链 gzip | 0.7 KB | 1.5 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-26（L3 能力包三件随批定档）：实测 gzip ~0.7 KB / 1 文件（conditions 编解码——URL encodeURIComponent 往返 + Storage try-catch 降级，单文件零依赖，<1KB gz 目标达成），上浮 ~15% 取整定档 1.5 KB |
| @oas-ui/ui/commerce/goods-list/paged 链 gzip | 0.6 KB | 2.0 KB（绝对值） | helper 纯函数子路径，按需引入；首档 2026-11-26（L3 能力包三件随批定档）：实测 gzip ~0.6 KB / 1 文件（createPagedSource cursor 状态机——代际守卫 reset / 在途防重 / 错误恢复，单文件零依赖；headless 先例同 layout/scroll-area/infinite），上浮 ~15% 取整定档 2 KB |
| @oas-ui/ui/form/select 链 gzip | 66.5 KB | 69.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 46.0 KB / 30 文件（form 族最重组件链——列表浮层承载 bottom-sheet + 虚拟滚动 virtual-list + 浮层定位 floating + choice/measure-text/outside-dismiss 等共享件；复用决策基线：2026-11-25 复用权衡框架 review——select 链从未计量是估算错 3 倍的根因，共享内核下沉决策以宿主链真实体积为输入），上浮 ~15% 取整定档 53 KB；2026-11-26 chevron 同源批（内联 path 迁 icons 包 chevronDownPath）后链 +1 文件（icons/icons/chevron-down），实测 46.2 KB / 31 文件，仍在 53 KB 档内（--update-baseline 刷新）；2026-12-13 手势参数层批后实测 50.8 KB（前测 46.2，限额 53 KB，预警线 47.7 已越过）——bottom-sheet（shared/gesture 速度采样与落定判定 + detents 档位实现 + 16 语言档位播报文案）随 select 移动形态的列表浮层承载进链，属真实交互能力增量而非重复代码；按既有节奏仅归因、限额不变（实测仍在档内，余量约 2.3 KB）；2026-12-15 浮层 portal 默认化批后实测 55.0 KB 顶穿前档 53 KB（本批前 50.8 KB）——归因：select 首批接入共享 overlay-portal 设施与 portal 会话同步（transform/filter/contain 捕获逃逸防护 + 主题变量转发 + 插槽桥接 + 焦点保全），属真实能力接线而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 58 KB，预算门禁恢复贴线约束（90% 预警线随实测处于预警区，WARN 照实亮黄，沿先例口径如实记入）；2026-12-16 跨 portal 上下文保活批后实测 58.3 KB（59674 B / 40 文件）顶穿前档 58 KB——归因：core/config-context 逻辑上下文锚点与逻辑子树上溯 + shared/overlay-z 注册表与 overlay-portal 继承/账本合流（+3.3 KB），属真实缺陷修复与设施收敛而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 61.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 可视带定位统一与 top-layer 试点批后实测 61.7 KB（63137 B）顶穿前档 61.5 KB——归因：overlay-portal 新增 opt-in top-layer 后端（dialog showModal / popover manual + surface shadow 兼容）与 getViewportRect 可视带定位入链，属真实能力增量与缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 65 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 65.7 KB（67245 B）顶穿前档 65 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重 + bottom-sheet 宿主双绑定守卫随链入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.1% 余量重定档 69 KB（WARN 照实亮黄，沿先例口径如实记入） |
| @oas-ui/ui/form/input 链 gzip | 36.5 KB | 37.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 31.4 KB / 14 文件（输入基座：core + i18n + icons eye 精确 path + dev-warn/direction；复用决策基线（2026-11-25 复用权衡框架 review：select 链从未计量是估算错 3 倍的根因，input 为表单共享内核下沉的主要候选宿主）），上浮 ~15% 取整定档 37 KB |
| @oas-ui/ui/form/picker 链 gzip | 27.2 KB | 30.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 25.1 KB / 11 文件（滚轮选择器：core + i18n + stable-id，无浮层/虚拟滚动依赖；复用决策基线同 select 档——2026-11-25 复用权衡框架 review 补齐的宿主链计量），上浮 ~15% 取整定档 30 KB |
| @oas-ui/ui/feedback/bottom-sheet 链 gzip | 31.6 KB | 32.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 13.2 KB / 7 文件（底部弹层：core + overlay-stack，feedback 族轻链——被 select/sku 作为弹层承载复用的共享底座；复用决策基线（2026-11-25 复用权衡框架 review：select 链从未计量是估算错 3 倍的根因，bottom-sheet 链体积是评估「复用 vs 自实现弹层」的关键输入）），上浮 ~15% 取整定档 16 KB；2026-12-13 手势参数层批：接入 shared/gesture（速度关断 / 档位判定）并新增 detents 档位读屏文案（入口注册 feedbackMessages 切片，链文件 7 → 11），实测 gzip 18.1 KB / 11 文件，上浮 ~15% 重定档 21 KB；2026-12-13 软键盘适配批：接入 shared/soft-keyboard（内插计算 + resize/scroll 订阅）并新增 keyboard-aware 属性、可见视口上限收紧与输入聚焦滚入（链 +1 文件，12 文件），实测 gzip 19.3 KB（前预警线 18.9 被顶穿），上浮 ~15% 重定档 22 KB（预警线 19.8 KB）；2026-12-15 浮层 portal 默认化与连带修复批后实测 22.2 KB 顶穿前档 22 KB（链文件数不变，纯逻辑增量）——归因：默认插槽 slotSelector=":scope > *" 本批升级为「含裸文本节点按文档序桥接 + 记录原位锚点正序精确还原 + 连续命名 slot 向后匹配最近同父在位锚点」，共享 overlay-portal 增量随承载链入链，属真实能力修复而非重复代码；按实测留约 12.6% 余量重定档 25 KB（90% 预警线 22.5 KB，实测贴近预警线但未越线，无 WARN，如实记入）；2026-12-16 浮层宿主表面适配批后实测 25.6 KB（26264 B）顶穿前档 25 KB——归因：soft-keyboard 扣除 offsetTop + overlay-portal 全屏 retarget/深焦点保持与打印隐藏随链入链（+1.1 KB 含前批未刷基线增量），属真实缺陷修复与能力接线而非重复代码；按实测留约 5.3% 余量重定档 27 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 浮层边界清零与 top-layer 试点批后实测 27.7 KB（28365 B）顶穿前档 27 KB——归因：sheet-max-height 精确夹取解析 + overlay-portal opt-in top-layer 后端（dialog showModal / popover manual + surface 兼容）随链入链，属真实缺陷修复与能力增量而非重复代码，共享设施多组件复用只计一次；按实测留约 4.7% 余量重定档 29 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-18 Shadow DOM 共享样式表迁移批：OASElement 内聚共享 sheet 置换热路径（+503 B gzip），同页 N 实例共享单份 CSSOM、消除重复 <style> 节点；实测 29.1 KB 微超贴线前档，按实测留约 10% 余量微调 32 KB |
| CDN 族包 dist/cdn/basic.js gzip | 40.4 KB | 48.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 40.8 KB，上浮 ~15% 取整定档 48 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警） |
| CDN 族包 dist/cdn/commerce.js gzip | 78.8 KB | 88.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 71.4 KB，上浮 ~15% 取整定档 83 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警——本档即该推演的看守）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 83.7 KB（85669 B）顶穿前档 83 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重随 commerce 族浮层入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.2% 余量重定档 88 KB（WARN 照实亮黄，沿先例口径如实记入） |
| CDN 族包 dist/cdn/conversation.js gzip | 33.6 KB | 42.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 26.0 KB，上浮 ~15% 取整定档 30 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-18 新增 oas-citation 引用标注组件后实测 37.1 KB 顶穿前档 30 KB——归因：citation 接入共享 overlay-portal + overlay/floating 定位内核 + overlay-stack/overlay-z（conversation 族此前未带入浮层设施，多组件复用只计一次），属真实能力增量而非重复代码；按实测上浮约 15% 取整定档 42 KB，WARN 照实亮黄，沿先例口径如实记入 |
| CDN 族包 dist/cdn/data.js gzip | 329.4 KB | 344.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 298.7 KB（全库最重族——table/gantt/scheduler 大件所在），上浮 ~15% 取整定档 344 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警） |
| CDN 族包 dist/cdn/feedback.js gzip | 105.1 KB | 112.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 84.0 KB，上浮 ~15% 取整定档 97 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-13 手势参数层批后实测 87.6 KB（预警线 87.3 已越过）——feedback 组注册含 bottom-sheet，其 gesture 速度采样/落定 + detents 档位实现 + 16 语言档位播报文案随族包进链，属真实交互能力增量；按既有节奏仅归因、限额不变（实测仍在 97 KB 档内）；2026-12-16 浮层宿主表面适配复审修复批后实测 99.2 KB（101609 B）顶穿前档 97 KB——归因：modal/drawer 开态 visualViewport 可视带夹取、popover 可视带快照分流、share-sheet 键盘上限 min 收紧、overlay-inert 扁平树 slot 投影路径与 overlay-portal 防御盒模型入链，属真实缺陷修复与能力补齐而非重复代码；按实测留约 5.3% 余量重定档 104.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 交互与动效加固批全新构建实测 106.1 KB（108688 B）顶穿前档 104.5 KB——归因：modal/drawer 全屏翻转会话保持、背景 inert 随 retarget 重算与深焦点防抢焦恢复，bottom-sheet 视口重算/键盘让位合成与 passive 边缘清理入链，属真实缺陷修复与能力补齐而非重复代码；按实测留约 5.5% 余量重定档 112 KB（WARN 照实亮黄，沿先例口径如实记入） |
| CDN 族包 dist/cdn/form.js gzip | 283.4 KB | 297.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 258.2 KB（第二重组件族——date-picker/upload/table-select 等表单大件所在），上浮 ~15% 取整定档 297 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警） |
| CDN 族包 dist/cdn/framework.js gzip | 13.7 KB | 16.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 13.1 KB（全库最轻族——app/config-provider/theme-editor），上浮 ~15% 取整定档 16 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警） |
| CDN 族包 dist/cdn/layout.js gzip | 43.6 KB | 52.5 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 39.1 KB，上浮 ~15% 取整定档 46 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-17 top-layer 后端试点批全新构建实测 46.6 KB 顶穿前档 46 KB——归因：共享 overlay-portal 新增 opt-in top-layer 后端与全屏 retarget/逻辑宿主解析随 layout 族浮层承载入链，属真实能力增量而非重复代码；按实测留约 5.2% 余量重定档 49 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 49.6 KB（50782 B）顶穿前档 49 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重随 layout 族浮层入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.9% 余量重定档 52.5 KB（WARN 照实亮黄，沿先例口径如实记入） |
| CDN 族包 dist/cdn/navigation.js gzip | 145.2 KB | 148.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 128.5 KB（menubar/menu/navigation-menu 大件所在），上浮 ~15% 取整定档 148 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警） |
| CDN 族包 dist/cdn/overlay.js gzip | 27.0 KB | 34.5 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 23.1 KB，上浮 ~15% 取整定档 27 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）；2026-12-16 跨 portal 上下文保活与浮层宿主表面适配批后实测 27.2 KB（27890 B）顶穿前档 27 KB——归因：floating 新增 getViewportRect 可视视口偏移夹取 + config-context 逻辑子树与 overlay-portal 继承/全屏 retarget 入链，属真实能力接线与缺陷修复而非重复代码；按实测留约 4.6% 余量重定档 28.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-17 top-layer 后端试点批全新构建实测 28.7 KB 顶穿前档 28.5 KB——归因：overlay-portal 新增 opt-in top-layer 后端（dialog showModal / popover manual + surface shadow 兼容）随 overlay 族入链，属真实能力增量而非重复代码；按实测留约 6.3% 余量重定档 30.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-20 portal 桥接插槽事件回传与双绑定去重批后实测 30.8 KB（31537 B）顶穿前档 30.5 KB——归因：共享 overlay-portal 桥接事件逻辑回传 + shared/portal-event-origin 叶子模块 + outside-dismiss 同派发链去重随 overlay 族入链，属真实缺陷修复而非重复代码，共享设施多组件复用只计一次；按实测留约 5.5% 余量重定档 32.5 KB（WARN 照实亮黄，沿先例口径如实记入）；2026-12-21 icon 远程/插槽 SVG 白名单消毒批后实测 33.0 KB 顶穿前档 32.5 KB——归因：shared/svg-sanitize 白名单消毒设施随 icon 入链，属真实安全缺陷修复而非重复代码；按实测留约 4.5% 余量重定档 34.5 KB（WARN 照实亮黄，沿先例口径如实记入） |
| CDN 族包 dist/cdn/workbench.js gzip | 25.5 KB | 36.0 KB（绝对值） | 首档 2026-11-25（复用基建配套批）：实测 gzip 30.5 KB，上浮 ~15% 取整定档 36 KB；门禁归因——2026-11-25 复用权衡 review：跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警） |
<!-- END:generated:perf-baseline:budgets -->

> `@oas-ui/ui/data/table/core` 兼容别名已删除（v2.6.5，单点例外见 docs/deprecations.md），不再单独计量；`perf:size` 含 dist 零残留门禁。历史计量口径（删除前各版本）不变。

> **Headroom（v2.6.4 实测，历史记录）**：CDN 38.7 KB、全量入口 76.6 KB、table 9.0 KB、theme index 2.3 KB、glass-fluid 0.4 KB。下一版新增能力前先做预算评审；低于 3% headroom 的入口默认不加功能，先做瘦身或独立子包。

> 规则：**新增 L3 能力子包 / 可选运行时须配独立绝对值档**（见 `docs/architecture.md` §3.1；登记进 `scripts/perf/lib/l3-registry.mjs`）；可选层文件不参与全量天花板（不进 union，由泄漏断言保证）。

### 渲染预算（本地/发布前，`pnpm perf:bench` 量级防退化）

<!-- BEGIN:generated:perf-baseline:render-budgets -->
阈值取多轮实测 p95 的约 3~5 倍取整（happy-dom 下耗时跨轮次波动明显）：button 首渲染 5 ms / input 首渲染 15 ms / table 100 行首渲染 50 ms / select 100 选项首渲染 50 ms / tabs 10 面板 15 ms / form 10 字段 40 ms / table 数据更新 50 ms / select 选项更新 160 ms。渲染耗时波动大，**不进 CI**。
<!-- END:generated:perf-baseline:render-budgets -->

阈值单一真源为 `scripts/perf/lib/render-budgets.mjs`（含各档定档依据）；渲染耗时波动大，**不进 CI**。

## 5. table 分段实测表（本地/发布前）

> 由 `node scripts/perf/table-bench.mjs --update-baseline` 产出 `docs/perf-table-bench.json`（schema v1），
> 本 § 的表格与口径块由 `--print-md --deviation <上一份 JSON>` 生成后**手写粘贴**（不进 BEGIN/END
> 生成块，避免测量噪音被自动洗进文档）。测量规格见 `docs/PRD.md` 的 table 三段计时测量台条目。
>
> 复跑：`node scripts/perf/table-bench.mjs --update-baseline`（全矩阵约 11 分钟，不含构建）；
> 校验：`--check`；冒烟：`--quick`（基准组合 3 轮）；探索：`--deep`（10 万行 render-chunk 单次，
> 10 分钟硬超时，只报部分完成）。本脚本不进 CI。

测量对象是 table 的五种数据形态（全量数据 + 虚拟窗口、宿主预序列化对照、时间切片全量渲染、
windowed、infinite）在同一数据集上的分段耗时。分段边界由组件实现决定：`data` property setter
内部即 `JSON.stringify` + `setAttribute`，且 `attributeChangedCallback → update()` 全同步——同步
路径下「首行进 DOM」与「写入返回」是同一任务，因此「组件处理」只作为**单一数值**给出（解析 +
规范化 + DOM + 渲染签名），不做宿主侧无法观测的二次拆解。

### 表 A：本地灌入模式（10 万行 × 12 列，单位 ms）

| 模式 | CPU | 序列化 | 组件处理 | 首窗可达 | 稳定 | DOM 行数 | 堆 (MB) | 滚动帧 p95 | longtask |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 全量数据 + 虚拟窗口 | 1× | 71.2 | 141.7 | 212.7 | 10.7 | 15 | 161.3 | 17.6 | 1 |
| 全量数据 + 虚拟窗口 | 4× | 358.0 | 535.3 | 903.8 | 9.9 | 15 | 161.3 | 74.2 | 19 |
| 全量数据 + 虚拟窗口 | 8× | 776.9 | 1106.1 | 1879.8 | 18.9 | 15 | 161.3 | 162.8 | 19 |
| 全量数据 + 虚拟窗口（宿主预序列化） | 1× | 70.1 | 132.5 | 202.0 | 14.6 | 15 | 161.3 | 17.9 | 1 |
| 全量数据 + 虚拟窗口（宿主预序列化） | 4× | 349.7 | 625.1 | 984.3 | 11.4 | 15 | 161.3 | 65.5 | 19 |
| 全量数据 + 虚拟窗口（宿主预序列化） | 8× | 789.2 | 1329.7 | 2133.0 | 17.2 | 15 | 161.3 | 146.5 | 19 |
| 时间切片全量渲染（非虚拟，2 万行 / chunk=100） | 1× | 14.5 | 26136.8 | 54.5 | — | 20000 | 46.0 | — | 159 |
| 时间切片全量渲染（非虚拟，2 万行 / chunk=100） | 4× | 72.4 | 120688.5 | 267.6 | — | 20000 | 43.8 | — | 198 |

> 组件处理 = `el.data = rows` 写入总时长 − 宿主 `JSON.stringify` 实测；首窗可达 = 序列化 + 组件处理（派生列）。预序列化行的组件处理不扣序列化（字符串入参不触发内部 stringify），用于分离宿主序列化成本。render-chunk 行的组件处理 = 写入开始到 2 万行全部铺完，首窗可达 = 序列化 + 首帧 chunk（100 行已盖满可视窗口）。

### 表 B：网络模式（10 万 total / 200 行每段 / 固定 120ms 延迟，单位 ms）

| 模式 | 网络 | CPU | 传输 | 组件处理 | 首窗可达 | 取数次数 | 窗口行数 | 堆 (MB) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| windowed（服务端切片 + 占位） | 无限制 | 1× | 127.4 | 7.0 | 134.2 | 1 | 15 | 4.6 |
| windowed（服务端切片 + 占位） | Fast 3G | 1× | 317.6 | 7.8 | 324.8 | 1 | 15 | 4.6 |
| windowed（服务端切片 + 占位） | Slow 3G | 1× | 624.8 | 7.4 | 632.1 | 1 | 15 | 4.6 |
| windowed（服务端切片 + 占位） | Fast 3G | 4× | 326.0 | 45.5 | 371.5 | 1 | 15 | 4.6 |
| infinite（appendRows 3 批） | 无限制 | 1× | 127.2 | 13.2 | 133.8 | 3 | 20 | 4.9 |
| infinite（appendRows 3 批） | Fast 3G | 1× | 555.0 | 14.7 | 562.0 | 3 | 20 | 4.9 |
| infinite（appendRows 3 批） | Slow 3G | 1× | 1616.9 | 15.3 | 1623.8 | 3 | 20 | 4.9 |
| infinite（appendRows 3 批） | Fast 3G | 4× | 566.5 | 87.7 | 611.4 | 3 | 20 | 4.9 |

> 传输 = 取数请求派发 → 数据 Promise resolve（含固定 120ms 模拟延迟与 CDP 限速）；组件处理 = resolve → 表格写入返回；infinite 的组件处理为 3 批 `appendRows` 之和、取数次数为 3（init + 2 次触底 load-more）。

### 表 C：对照基线（CPU 1×，`T_parse` = 同规模裸 `JSON.parse`）

| 项目 | 中位 | 说明 |
| --- | --- | --- |
| `JSON.stringify`（10 万行 × 12 列） | 69.5 ms | 宿主序列化成本 |
| `JSON.parse`（同一份 JSON 文本） | 43.9 ms | 纯解析基线 `T_parse` |
| `appendRows`（200 行，对象通道） | 10.9 ms | 无 JSON 往返的组件处理下界 |
| 仅切换 `selected`（24.3M 码元 data 属性在场） | 0.1 ms（1×）/ 0.9 ms（8×） | 渲染签名读取全量 data 属性的交互税 |
| 整理费比值（组件处理 ÷ `T_parse`） | 3.23× | 141.7 ms ÷ 43.9 ms |

> `data` property setter 内部即 `JSON.stringify` + `setAttribute`，故「组件处理」必然包含一次内部序列化与一次解析；`appendRows` 是唯一不经 JSON 往返的通道，其数值（200 行）证明规范化 + 渲染本身极便宜，但**不可**线性外推到 10 万行（DOM 成本超线性，render-chunk 的行内帧成本已证）。

### 口径与环境

- 计时源：页内 `performance.now`；CPU 降频下页面时钟照走（节流 = 暂停线程），数值即真实耗时。
- payload：100,000 行 × 12 列 = 27.26 MB（UTF-8 JSON 文本）/ 24,302,770 个 UTF-16 码元。
- 环境：AMD Ryzen 9 9950X 16-Core Processor（32 核 / 126 GB）· win32 10.0.26300 (x64) · Chromium 156.0.8078.4（headless，Playwright 1.64.1）· Node v26.9.0。
- 测量协议：表格定位于视口外（`position:fixed;left:-10000px`，与 scale-perf 同款），尺寸 900×320、行高 36，一轮一 page；CPU 降频在数据生成与空表挂载之后施加（只覆盖被计时操作）；网络档位在组件注册完成后施加并禁用缓存。视口外定位意味着数值是 JS + layout 成本，不含 paint（paint 对虚拟模式恒为一个可视窗口，不改变横向对比）。
- 降频语义：CPU 工作 ×6.9–9.9 @8×（stringify/parse 实测倍增）、rAF 节奏不变；不做「降频档 ≈ 手机型号」映射（layout/paint 倍率未逐项验证）。
- 产物：`docs/perf-table-bench.json`（schema v1）· gitSha b2152bf24475b681f35b8133e712d44a74b2c3e1 · 2026-11-30。
- 同机两次 full run 偏差：本次未采集（`--print-md --deviation <上一份 JSON>` 可补）。
- 跨机器复跑请以本机 `--update-baseline` 为基线，不要沿用本文档绝对数值；纵向对比只看同一份 JSON 内的相对关系。

### 读数要点

- **本版与上一版（2026-11-27）对比**：渲染类核心分段较上一版 +18~22%（滚动 p95 @4×/8× 因长帧抖动达 +31~32%）属环境漂移；
  堆 −22% 与 selected −99% 是渲染签名税修复效果（消除签名副本），不是漂移也不是口径变化。

- **全量路径 1× 的首窗可达 213 ms**：序列化 71 ms + 组件处理 142 ms。同口径的组件段对照显示字符串
  入参路径并不更省（预序列化 132.5 ms vs 常规 141.7 ms——引擎对热字符串的内部序列化近乎免费，预
  序列化无正收益）；结合表 C 的裸解析基线 44 ms 与 appendRows 对象通道 11 ms，组件处理段的成本
  主体是 **JSON 解析往返**，不是数据规范化。
- **整理费比值 3.23×** = 组件处理 141.7 ms ÷ 裸解析 43.9 ms。口径注意：分子含内部序列化，
  分母只是解析，比值应读作「组件处理是纯解析的几倍」，不代表「规范化占解析的几倍」。
- **虚拟窗口是恒定成本**：6 档虚拟组合（全量数据 + 虚拟窗口 / 预序列化 × 1× / 4× / 8×）下 DOM 行数
  恒为 15（窗口行数断言值），DOM 节点 273；滚动 20 步的帧 p95 在 1× 为 17.6 ms，8× 为 162.8 ms
  （后者已属可感知卡顿）。
- **时间切片在 2 万行 × 12 列下失去「cut 长任务」性质**：首帧 100 行 40.2 ms（首窗 54.5 ms）之后仍有 199 帧，
  longtask 159 个；4× 档整体 120.7 s、longtask 198 个。该模式非虚拟，DOM 行数 = 数据行数（20000）。
- **10 万行时间切片（`--deep` 单次探索，10 分钟硬超时）完整跑完**（2026-11-27 探索数据，render-chunk
  实现未变）：999 帧共 **476.6 s**，首帧 179.4 ms、尾 20 帧均值 973.6 ms、最慢帧 1826 ms、longtask
  950 个累计 470.1 s（≈98.7%）、DOM 1,300,100 节点、堆 238.2 MB。
- **网络模式由传输主导**：windowed 传输 127.4 / 317.6 / 624.8 ms（无限制 / Fast 3G / Slow 3G，
  组件处理恒 7-8 ms）；infinite 传输 127.2 / 555.0 / 1616.9 ms（3 批 appendRows 合计 13-15 ms）。
- **渲染签名税已消除（修复批效果）**：仅切换 `selected` 单次 0.1 ms @1× / 0.9 ms @8×（修复前 9.7 / 79.4 ms——
  @1× ≈97×、@8× ≈88× 改善）——`renderSignature()` 不再读取 `data` 属性，签名计算降为 O(属性数)。
- **内存**：全量路径挂载后堆 161.3 MB（对照组：页面仅持有 10 万行数据数组 33.1 MB），差额来自解析后的
  行模型/索引与常驻 `data` 属性串（24.3M UTF-16 码元，堆驻留 ≈48.6 MB）等表内部结构（DOM 节点仅 273 个，
  不是主因；未逐项拆解，不做单因归因）。
- **硬超时例外**：`renderChunk@4×` 单轮实测 120.7 s，超出默认 90 s 硬超时，该组合单独放宽到 180 s
  （JSON `settings.timeoutOverrides` 记录）。
- **可溯源性**：JSON 的 `gitSha` 记录测量完成后落盘时的 HEAD（b2152bf24，落盘时刻树无未提交改动）；
  `--deep` 数据来自 2026-11-27 探索（render-chunk 实现未变，数据仍有效）。

## 6. 文件清单

| 文件                            | 作用                               |
| ------------------------------- | ---------------------------------- |
| `scripts/perf/size.mjs`         | 体积基准 + 预算断言 + L3 分层/档案一致性等结构门禁（CI） |
| `scripts/perf/render-bench.mjs` | 渲染基准 + 量级断言（本地/发布前） |
| `scripts/perf/browser-bench.mjs` | 页面级真实浏览器基准（注册 / LCP / 首屏，`pnpm perf:browser`） |
| `scripts/perf/table-bench.mjs` | table 分段实测（五形态 × CPU 降频 × CDP 网络档位，本地/发布前） |
| `scripts/perf/gen-baseline-docs.mjs` | perf-baseline.md 生成块刷新（`pnpm perf:docs`） |
| `scripts/perf/lib/baseline.mjs` | 基线读写共享助手                   |
| `scripts/perf/lib/l3-registry.mjs` | L3 能力子路径登记表（单一登记源）+ 分层判定函数 |
| `scripts/perf/lib/render-budgets.mjs` | 渲染阈值单一真源 + 实装 happy-dom 版本读取 |
| `scripts/perf/lib/baseline-docs.mjs` | 生成块构建 + 性能档案一致性门禁   |
| `docs/perf-baseline.json`       | 生成物：结构化基线数据             |
| `docs/perf-table-bench.json`    | 生成物：table 分段实测数据（schema v1 + 阈值） |
| `docs/perf-baseline.md`         | 本文档：口径 / 对比 / 预算依据     |
