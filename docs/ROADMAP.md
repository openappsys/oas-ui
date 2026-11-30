# OAS-UI Roadmap

版本遵循 SemVer。v1.0.0 为首个正式发布。每个版本 = 一个可独立交付/可试用的里程碑。

## 未发布

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **table 插件机制（T18，轨二）** | .plugins 实例注入（12 成员 Host API / 语义契约九条 / 仲裁三条）+ 示范插件（localStorage 视图状态持久化）+ 单测 17 用例 + e2e 三浏览器 | ✅ 已实现，随下次 minor 发布 |
| **table 分段计时测量台（T14）** | 五模式 × 五段实测（CDP 弱网/CPU 降频档位）+ 公开实测表 + perf:table 脚本 | ✅ 已实现，随下次 minor 发布 |
| **table 单元格右键菜单（T15）** | oas-cell-context 协议（组合制：table 派发事件，宿主以 contextmenu/menu 组合）+ recipe + 键盘可达 | ✅ 已实现，随下次 minor 发布 |
| **Excel 导入配方（T16）** | SheetJS 宿主侧解析配方（xlsx → 列映射 → 灌入 → 校验回显）+ 锚点校验门禁 | ✅ 已实现，随下次 minor 发布 |
| **边角用例加固（T17）** | 11 条高风险边角回归（虚拟滚动×排序/过滤/骤减、列虚拟×编辑、render-chunk×编辑、占位行、树×虚拟、分组×虚拟、编辑校验、windowed 越界、上下文菜单×淘汰） | ✅ 已实现，随下次 minor 发布 |
| **渲染签名税修复（T19）** | `renderSignature()` 排除 `data` + 属性边界脏判定——10 万行场景切换 selected 单次 9.7ms→0.1ms @1×（≈97×，实测口径见 `docs/perf-baseline.md` §5） | ✅ 已实现，随下次 minor 发布 |
| **card 语义状态变体（issue #2）** | `type` = success/warning/danger/info（tint 口径全 token，缺省零漂移）+ zh/en 文档 demo | ✅ 已实现，随下次 minor 发布 |
| **文档叙事补缺（T11）** | 《状态管理配方》《数据获取配方》两篇 guide + getting-started 价值区前置 | ✅ 已实现，随下次 minor 发布 |
| **oas-address 区划 N 级（issue #2）** | 1~10 级深度自适应级联 + `regionPath` 全路径双 key（旧三 key 零漂移）+ 环守卫/截断告警 | ✅ 已实现，随下次 minor 发布 |
| **基础表单三件（issue #2）** | form 内置 phone/email 规则 + input 信用卡格式化预设（Luhn/品牌，表现层边界）+ 国家选择配方 | ✅ 已实现，随下次 minor 发布 |
| **无障碍双通道（issue #2）** | axe 逐页 418/418 双语言 + NVDA 真实读屏实测通道（5 场景）+ form 错误可访问性修复 | ✅ 已实现，随下次 minor 发布 |

## v2.6.9（schema-form V2 与组件完善批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **批 1：V2 数组体系** | array-table 行内编辑（单元格常驻编辑器派）/ form-list 复制排序 / 结构重建行数快照 | ✅ 已完成（v2.6.9） |
| **批 2：V2 数据流** | convert/transform 双钩子 / 异步选项加载窄面 / 表达式函数库扩至 ~20 | ✅ 已完成（v2.6.9）（设计稿先行） |
| **批 3：组件完善** | cropper 平移 / SKU 弹层 / drag 惯性 / coupon 层叠 / barrage 重连 | ✅ 已完成（v2.6.9） |

## v2.6.9（V2 增强与长尾清欠批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **批 4：schema-form V2 增强** | array-table 列宽拖拽 / 列序重排 / 跨行粘贴 / 值联动 value / 异步 convert / dateAdd month / 切换不丢数据 | ✅ 已完成（v2.6.9） |
| **批 5：测试长尾** | drag-start e2e / 模式组 RTL e2e / a11y 生成器断言重构 | ✅ 已完成（v2.6.9） |
| **批 6：组件级转正** | coupon z-index / 嵌套极限测试 / barrage RTL 重连与 reduced-motion / drag 惯性 e2e | ✅ 已完成（v2.6.9） |

## v2.6.9（新组件能力补强批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **P0 4 条** | submit-bar 安全区+占位配方 / goods-action loading / address 编辑入口 / address 删除+saving 态 | ✅ 已完成（v2.6.9） |
| **P1 7 条** | submit-bar tip / coupon 分组与「不用券」出口 / coupon 多选 / number-keyboard 附加键 / barrage items+auto-play / share-sheet 描述 / address 自定义校验 | ✅ 已完成（v2.6.9） |
| **P2 4 条** | rolling-text 方向与手动控制 / pin-input 说明栏 / goods-action 类型与自定义色 / address 区划编码档 | ✅ 已完成（v2.6.9） |

## v2.6.9（追加批：虚拟化 / 交易闭环 / 问卷引擎 / 交互长尾）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **批 A：大数组虚拟化 + 上传体验** | form-list/array-table 虚拟滚动 / image-picker 压缩+EXIF / cropper 触控板缩放 / number-keyboard 长按连删 | ✅ 已完成（v2.6.9） |
| **批 B：交易链路闭环** | oas-cart 购物车 / oas-order-card 订单卡片 / oas-product-card 商品卡片（commerce 新组件 ×3） | ✅ 已完成（v2.6.9） |
| **批 C：问卷引擎** | questionnaire 逻辑跳转谓词（复用 expr 引擎）/ 评分汇总（score-rules + oas-score） | ✅ 已完成（v2.6.9） |
| **批 D：交互长尾** | coupon 多券叠加 / barrage 点赞·屏蔽 / drag 吸附点 / Z1·Z2 测试长尾 | ✅ 已完成（v2.6.9） |

## v2.6.9（电商扩容与包体分级批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **包体分级约定** | 组件本体冻结大众功能集 / 重增强走 L3 能力子路径（不内联本体、族入口不 re-export）/ commerce 逐链预算档 / 族级分级决策记入 architecture §3.1 | ✅ 已完成（v2.6.9） |
| **增强子批（已有组件 ×5）** | cart 滑动会话收口 ×3 / cropper 任意角度覆盖 + 边界滚轮放行 / sku 焦点保持 + open 悬空收口 / drag phase 字段 + 时长口径 + 抢占落盘 / barrage clear 续播 | ✅ 已完成（v2.6.9） |
| **新组件 ×6** | oas-filter 筛选栏 / oas-search-bar 搜索栏 / oas-goods-list 商品列表容器 / oas-order-list 订单列表容器（或降级配方）/ oas-logistics 物流时间线 / oas-member-card 会员卡 | ✅ 已完成（v2.6.9） |
| **场景配方层** | 秒杀 / 领券中心 / 库存紧张提示 / 详情页骨架（guide + demo，不做新组件） | ✅ 已完成（v2.6.9） |
| **L3 能力包三件** | commerce/cart/batch 批量操作 / commerce/filter/persist 条件持久化 / commerce/goods-list/paged 服务端分页（均 helper 型，三账制首次应用） | ✅ 已完成（v2.6.9） |
| **shared 原语下沉批** | shared/bottom-reach + shared/listbox + shared/flip-up 三内核 + direction-dom 拆分 + 八处接入（含 RTL 键盘镜像修复） | ✅ 已完成（v2.6.9） |

## v2.6.9（复用基建配套批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **五组件逐链预算档** | form/select / form/input / form/picker / basic/button / feedback/bottom-sheet 按需链测量与独立预算档 | ✅ 已完成（v2.6.9） |
| **CDN 族包体积门禁** | dist/cdn 11 族包逐档预算 + 覆盖 fail closed（新族包缺档 / 残档红灯） | ✅ 已完成（v2.6.9） |
| **跨族边单向依赖登记 + 环检测** | scripts/check-family-deps.mjs（Tarjan SCC + family-deps-registry + CI 接线），登记即审批 | ✅ 已完成（v2.6.9） |
| **select / invoice chevron 统一** | 内联 path 改消费 @oas-ui/icons chevronDownPath，消除几何漂移 | ✅ 已完成（v2.6.9） |

## v2.6.9（文档站 SEO：语言机制去跳转化）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **语言机制去跳转化** | 移除浏览器语言自动跳转（URL 即真源）；显式偏好深链跳转保留；语言提示条 + 导航分段切换器（中/EN）承接引导 | ✅ 已完成（v2.6.9） |
| **SEO 产物** | sitemap 每 URL 注入 git `<lastmod>`（浅克隆宁缺勿假）+ 补齐 x-default；340 页 frontmatter `description` 全量 | ✅ 已完成（v2.6.9） |

## v2.6.9（电商组件族 commerce）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **commerce 新族 10 件** | oas-sku / oas-coupon / oas-submit-bar / oas-goods-action / oas-address（含 contact 模式）/ oas-invoice / oas-ecard / oas-category / oas-price / oas-time-select，覆盖交易链路业务件 | ✅ 已完成（v2.6.9） |

## v2.6.9（移动端与工具组件批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **form 族增补 4 件** | oas-number-keyboard（含车牌键盘变体）/ oas-code-button / oas-image-picker / oas-image-cropper | ✅ 已完成（v2.6.9） |
| **overlay / data / layout / feedback 增补 8 件** | oas-share-sheet / oas-curtain；oas-rolling-text / oas-barrage；oas-safe-area / oas-status-bar；oas-offline / oas-page-loading | ✅ 已完成（v2.6.9） |

## v2.6.9（schema-form）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **schema-form** | JSON 声明式表单渲染层（DSL 全景调研 → 两轮设计评审 → V1a/V1b 实现两轮评审收口）；与 questionnaire 分工 = 字段渲染 vs 流程编排 | ✅ 已完成（v2.6.9，V1a+V1b 全量；V2 array-table/值变换待后续） |

## v2.6.9（问卷填写端缺口）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **矩阵题 / 排序题** | oas-matrix（行×列矩阵选择，radio/checkbox 双模式）/ oas-rank（名次排序选择）——问卷填写端标配题型，通用表单件 | ✅ 已完成（v2.6.9） |

## v2.6.9（可捞件与 schema-form 尾巴批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **oas-time-select / oas-drag** | 配送时段选择（commerce 族）/ 自由拖拽浮块（overlay 族） | ✅ 已完成（v2.6.9） |
| **schema-form 配置通道 + 补测** | matrix/rank 经 uiSchema 数据配置（回纳已知控件表）+ 嵌套数组受控整写补测试 | ✅ 已完成（v2.6.9） |

## v2.6.8（table 公共能力补齐批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **批 A：无限滚动 + cursor 分页** | `infinite` 属性（scroll 底部自动 `load-more`）+ `appendRows()` 追加通道 + cursor 字段 + 底部 loading/到底态 + 闸门 | ✅ 已完成（v2.6.8） |
| **批 B：服务端分组/聚合** | server 行模型下 `groupBy` 协议 + 服务端聚合值 + 混合行渲染 + 层级折叠 | ✅ 已完成（v2.6.8） |
| **批 C：数据层缓存** | helper TTL/去重/后台刷新/purge/LRU 上界 + groupBy/cursor 键维度 | ✅ 已完成（v2.6.8） |
| **批 D：渲染组织** | `render-chunk` 时间切片（首帧 N 行 + rAF 逐帧追加 + 代次守卫） | ✅ 已完成（v2.6.8） |
| **批 E：CSS 抽取** | 内联样式分层拆分（style/base + features），逐字节等价、零视觉变化 | ✅ 已完成（v2.6.8） |
| **批 F：server 导出全量 + 列序持久化** | `exportRows()` 全量导出（宿主取数）+ 列序放行（行序仍禁用） | ✅ 已完成（v2.6.8） |

## v2.6.8（table 缺口补齐续批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **批 G：infinite 缓冲上界与淘汰** | 缓冲上界 `max-loaded-rows`（超界淘汰最旧行），防长会话内存线性增长 | ✅ 已完成（v2.6.8） |
| **批 H：server 分组空值组表达** | `groupKey` 空串/空值 = 空值组（渲染走既有「（空）」文案），不再剔除；测试 + 文档 | ✅ 已完成（v2.6.8） |
| **批 I：server 全表合计行** | `summary-scope="all"` 在 server 模式由宿主提供合计值（`summary-values` 属性或响应扩展），不再禁用 | ✅ 已完成（v2.6.8） |

## v2.6.8（table 组合边界收口）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **table 组合边界收口** | 分批 × print 全量输出；分批末帧滚动恢复与真实滚动优先；infinite 淘汰后累计行号跨事件/ARIA/快照/range 同源；server 分组固定列接线与 label 固定区/续格拆分；helper × infinite 创建时 devWarn | ✅ 已完成（v2.6.8） |
| **table WebKit 时序用例治理** | 过滤面板触屏 / auto-height / fill-handle / 浮层编辑器四条用例改确定性语义等待与稳定几何，恢复单次双击并移除 WebKit 隔离 | ✅ 已完成（v2.6.8） |

## v2.6.8（gantt 任务网格面板批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **gantt 任务网格面板** | `task-columns` 声明式多列（与 oas-table `columns` 契约同构）+ `checkable` 复选列（全选/半选三态，复用既有 `oas-selection-change`，不新增事件名）+ 列头行；行高与横条同源（单滚动/虚拟窗口，零同步胶水）；RTL/暗色/DSD/forced-colors 沿用；`show-effort` 与 task-columns 同开时网格优先（保留 effort 列需显式声明）；演进口径写死（排序/过滤将来复用 table/model，禁第二套行模型）；工单排产形态 demo（zh/en）+ e2e 三引擎 | ✅ 已完成（v2.6.8） |

## v2.6.8（table 双形态批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **table 双形态（数据层公开 + 渲染扩展点完整化）** | 公共库三档用户（开箱即用 / 自定义外观 / 只要数据）：① 数据层纯函数公开（`@oas-ui/ui/data/table/model`，零 DOM 依赖行模型管道：过滤→排序→分页→分组→展平→可见集；组件内部改为同源调用，零行为漂移）② `structural-render` 四槽补空态/loading/分页器槽 + 状态接入 ctx ③ 双形态工程（两个 L3 入口、双份文档测试、主链零增量）。框架无关（SSR/worker/程序化驱动可用） | ✅ 已完成（v2.6.8） |

## v2.6.8（table server 行模型批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **table server 行模型（外部分页模式升级，缺口收窄版）** | 数据不全在前端的企业场景：排序/过滤责任移交服务端。属性 `row-model`（`client` 缺省 / `server` opt-in；生效前提 `total` 在场）+ 请求协议 `oas-rows-request`（detail `{ requestId, start, end, sortModel, filterValues, reason, totalKnown }`，requestId 权威去重、晚到回写由宿主侧校验）+ 时序规则（排序/过滤/页大小变更重置 `current=1`；失败保留旧数据 + 错误条 + `oas-rows-error`）+ `refreshRows()` 强刷入口 + 能力闸门矩阵（导出仅当前页 devWarn/合计/分组/拖拽禁用等 ~10 项逐一声明）+ 宿主侧 `createServerSource` helper（seq/abort/requestId 校验/refresh，与 windowed 宿主 helper 同族）。落点：核内单文件模块 + advanced 同族 helper；`windowed` 优先互斥守卫。文档配方区新增选用决策表与互斥规则。client 渲染签名金本位测试先行，零行为漂移 | ✅ 已完成（v2.6.8） |
| **table 测试债捎带** | `qa-regression/table.spec.ts` + `table-server.spec.ts` 断言质量收口：waitForTimeout 3 处改条件等待（键盘滚动落点 ×2、竞态慢响应 resolve 观测 ×1）；OS 绝对量 6 处（4 处改数据驱动现算比较，2 处请求计数按客户端协议语义登记例外）；另将 server 行模型批引入的弱断言 34 条逐条改精确契约（loading 行文案 / 分页器属性 / 编辑器实例 / 样式源规则等）；`qa:audit:check` 四维全绿 | ✅ 已完成（v2.6.8） |

## v2.6.8（P1/P2 组件能力批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **kanban 列折叠与列合计** | `collapsible`（默认关零变化）：列头折叠钮/窄条显示列名+卡片数/点击展开；列底 `summary` 合计（缺席不渲染）；i18n ×16；持久化不做（宿主受控） | ✅ 已完成（v2.6.8） |
| **list/sidebar 键盘重排** | 焦点条目 Alt+↑/↓ 逐条移动 + `oas-reorder`/`oas-change` 新序事件；aria-keyshortcuts；disabled 跳过 | ✅ 已完成（v2.6.8） |
| **comment 输入与 resolve** | 内置输入行（Enter 提交/Shift+Enter 换行，`oas-submit`）；resolve 态（条目 resolved 字段→折叠样式 + 触发钮，`resolvable="false"` 关闭）；i18n ×16 | ✅ 已完成（v2.6.8） |
| **收件人 chips 输入（input 族）** | 粘贴拆分（;/, /换行/空白）/Enter 成 chip/Backspace 回编辑/内联校验（非法邮箱红描边 + `oas-invalid`）/`value` 双通道/`max` 超限 `oas-exceed-limit`/重复去重 | ✅ 已完成（v2.6.8） |
| **upload `capture`** | 透传 file input capture（user/environment/在场=user），移动端直调相机；桌面忽略 | ✅ 已完成（v2.6.8） |
| **code 语言扩充** | +sh/bash/python/sql/diff/markdown/yaml（既有正则架构内扩展，零第三方库）；非法 lang 回落纯文本 | ✅ 已完成（v2.6.8） |
| **countdown 后台记账语义** | 验证 document.hidden 漂移→时间戳记账 + visibilitychange 校正无跳变；tick/value 语义不变 | ✅ 已完成（v2.6.8） |
| **equation 编辑实时预览** | 焦点编辑态输入 LaTeX → 实时/失焦渲染预览；value 双通道；失败回退源码 + devWarn；Esc 取消 | ✅ 已完成（v2.6.8） |

## v2.6.8（P0 组件能力批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **scheduler 冲突校验 + 时刻块键盘可达** | 新属性 `conflict-check`（opt-in）：同日同时段重叠检测（半开区间纯函数）+ `.event.conflict` 视觉标记 + `oas-event-conflict` 幂等事件（detail `{ id, conflicts }`，消解发空数组）；时刻块补键盘路径（←/→ 整天改期 RTL 镜像、Alt+←/→ 缩放 end ±15min、aria-keyshortcuts）；i18n `scheduler.conflict` ×16。拖改期/拉伸已存在不重复 | ✅ 已完成（v2.6.8） |
| **chart 横向条 + 自定义 tooltip（opt-in）** | `type="horizontal-bar"`（数值轴底部/分类左缘/RTL 不镜像）；`options.tooltip` 布尔（默认关，原生 `<title>` 边界不破）+ property `tooltipFormatter`；开启后 shadow 单例浮层（part="tooltip"，反色 token，table cell-tooltip 模式 + computePosition）+ `oas-chart-tooltip` 事件宿主可 preventDefault 接管；i18n `chart.horizontal-bar` ×16 | ✅ 已完成（v2.6.8） |
| **oas-scanner 新组件（data 组）** | 相机扫码：`active` 驱动 getUserMedia + 原生 `BarcodeDetector`（不引第三方解码库）；`oas-scan`（detail `{ value, format? }`）/`oas-error`（not-supported/permission/camera）幂等；无相机/无权限自动降级手动输入（`manual` 显式开）；不进 SSR 白名单（TAG_ENTRY 登记 + docs/ssr.md 计数）；forced-colors 焦点兜底 | ✅ 已完成（v2.6.8） |
| **oas-signature 新组件（data 组）** | 签名板：canvas 笔迹（pointer 捕获/touch-action none/DPR 倍率/token 实色解析/resize 保留笔迹）；`value`（dataURL 双通道）/`pen-size`/`pen-color`/`height`/`disabled`/`readonly`/`clearable`；`oas-change`（笔画结束，幂等）+ `clear()`/`toDataURL()`；role=img + i18n aria-label；forced-colors 文档注明限制；不进 SSR 白名单；form-associated 二期 | ✅ 已完成（v2.6.8） |

## v2.6.8（SSR 与文档工程批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **SSR 与文档工程批** | `@oas-ui/ssr/polyfill` 新子路径（Firefox DSD 运行期注入伴侣，setHTMLUnsafe 特性探测 + 递归嵌套 DSD + 幂等）+ Nuxt/Next 双 fixture 跨引擎冒烟三用例；ssr.md 浏览器支持矩阵修正 + 运行时边界节（Edge 诚实口径）+ 缓存与高并发宿主配方节；导航形态组合 guide 页 ×2（zh/en，六个形态 live demo + 双轨组合口径）；遗留清理（kanban 折叠钮 aria-label 带列名、chips-input 全角分隔符、equation 退出事件） | ✅ 已完成（v2.6.8） |

## v2.6.8（源码卫生守卫批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **源码卫生守卫三维度** | `qa:audit:check` 新增未使用 CSS 类 / 魔法间距 / 孪生协议判定防增量维度（例外精确到文件与定位并带 reason，阈值默认 0，只读、无自动修复）；i18n 死键沿用既有 `EXPECTED_DEAD` 双向断言，不重复建维度 | ✅ 已完成（v2.6.8） |

## v2.6.8（password-strength 组件）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **oas-password-strength** | 密码强度独立指示组件（不包裹输入框）：`for` 关联 / slot 自动发现密码输入；内置 0–4 五档评分（有效长度三档（CJK 每字按 3 计）+ 五类字符多样性 + 常见弱口令精确命中惩罚/重复/连续段惩罚）；`level` 受控、`levels` 文案覆盖、`score-fn` 自定义评分 property；`oas-score-change` 事件；分段条全 token 配色（暗色自动），宽 `--oas-password-strength-width` 可调；`part="bar"` 承载 `role="meter"`（host generic）；i18n 16 语言五档文案；45 单测 + qa-regression 8 条 + demo-coverage 探针 | ✅ 已完成（v2.6.8） |

## v2.6.7（工具链）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **开发/CI 运行时升级到 Node 26 LTS** | `.nvmrc` 24.22.2 → **26.13.0**（Active LTS，2026-10-28 起，EOL 2029-04）；`@types/node` ^24.19.2 → ^26.6.6 与运行时对齐；CI / Release 均读 `.nvmrc` 自动跟随；`release.yml` 的 npm@12 说明同步。**`engines.node` 保持 `^22.18.0 \|\| ^24.0.0 \|\| >=26.0.0` 不变**——组件库不在 minor 抬高消费方最低 Node，Node 22 / 24 仍在支持窗口内。**配套**：8 个发布子包补齐同一 `engines.node`（根 `engines` 不被 npm 消费方继承）；CI 新增 `node-compat` matrix（22.18.0 / 24.22.2，各跑 test + build）守住兼容窗口。验证：typecheck / 全量单测 12320 / build / perf:size / api / llms / ssr / stats / smoke+console e2e 311 | ✅ 已完成（v2.6.7） |
| **依赖升级到当前最新（无 major）** | `pnpm outdated -r` 清零：biome 2.6.4 / vitest 5.1.0 / vite 8.3.5 / happy-dom 21.0.4 / markdownlint-cli2 0.24.0 / shiki 4.6.0 / @nuxt 4.6.4 / react 19.3.1 / vue 3.5.44 / 插件同步；`biome migrate` + 性能档案刷新。验证：单测 12320 / build / perf:size / api / llms / ssr / stats / lint:md / e2e 608 | ✅ 已完成（v2.6.7） |

## v2.6.7（T 批：demands 编号立项）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **T5 tree 虚拟滚动** | `virtual`/`item-height` + 1 万节点验证；连带修 checked 闭包 O(n²) 与 vlist 尾随帧重建 bug | ✅ 已完成（v2.6.7） |
| **T6 upload 三件套** | `storage-key` 持久化 + form 一等公民 + 错误摘要条（4 key ×10 语言） | ✅ 已完成（v2.6.7） |
| **T8+T12 范围预设与技能** | date-picker `ranges` + 倒置交换 + confirm start/end；resource `skills` + `show-skills` chips | ✅ 已完成（v2.6.7） |
| **T10 gantt 资源池** | `pool` 超配检测 + `oas-resource-conflict` 幂等事件 + `computeResourceConflicts` 导出 | ✅ 已完成（v2.6.7） |
| **T11 table 三 L3** | pivot/value-format/query 按需子路径（61 单测 + 3 预算档）；resourcePool 转 capability 口径 | ✅ 已完成（v2.6.7） |
| **T15 组合配方** | recipes：Action Sheet / 终端 / JSON 对照（零组件改动） | ✅ 已完成（v2.6.7） |
| **T4 command 多级导航** | `children` + `levelLoader`、面包屑、Esc/→/← 逐级、`oas-navigate` | ✅ 已完成（v2.6.7） |
| **T10 负荷视图** | `show-resource-load` 面板 + `computeResourceLoad` L3（19 单测 + 预算档）；review 修 reflow/高度上限 | ✅ 已完成（v2.6.7） |
| **T11 values-change** | upload detail 加 value 键 + NO_WRITEBACK 防回环（9 单测含无回环证据） | ✅ 已完成（v2.6.7） |
| **T12 axe 扩 guide** | 26 页全扫 9 组修复（含 checkbox 组件级 aria-label 镜像）；baselineKey 消歧 | ✅ 已完成（v2.6.7） |
| **T13 form 链审计** | 无安全冗余；core 子路径导出=架构级候选；form 行文案待版本刷新 | ✅ 已完成（v2.6.7） |
| **T14 WSL 容器模式** | `--container` wslc 模式（.nvmrc 推导镜像，Node 随 .nvmrc 升级自动跟随）+ pnpm 12.5.1 就位 | ✅ 已完成（v2.6.7） |
| **fill-handle 批** | table 拖拽填充柄（auto 语义序列推导 + 真浏览器两层根因修复 + 三引擎 e2e 8 条；默认链零增量，range 档 13.4/15） | ✅ 已完成（v2.6.7） |
| **Z3/Z6 批（gantt 性能债）** | 超配检测扫描线化（等价性对拍实证）+ 负荷面板桶条列虚拟化（列窗口同源数学）；gantt 链持平 | ✅ 已完成（v2.6.7） |
| **Z2 gantt 超配自动排程避让（B 路线）** | `levelConflicts()` 方法 + 纯引擎 gantt-level.ts（判据同源 computeResourceConflicts；受害者排序 disabled/days 空集/mso 不让位 → deadline 后让位 → startMs 晚 → 输入序后；day 步进保墙钟 + 收敛后工作日吸附 + 复检续迭代 + maxIter 截断如实回报）；事件序 oas-level → updateTasks → tasks-change，零移动零事件零 history；引擎单测（机制/DST 对拍/朴素参考 500 组对拍/边界）+ 组件测试 + zh/en 文档 demo | ✅ 已完成（v2.6.7） |
| **Z5/Z8 批（a11y 与降耗重验）** | 六组件 aria-labelledby 镜像（axe 终审零违规）；Z5=content-visibility 降耗重验维持原判（首帧锚定失准纯 CSS 不可修，注释+文档对齐实证）；Z7=windowed 混合模型语义确认为设计（文档化+测试固化），销项 | ✅ 已完成（v2.6.7） |
| **pool 可选化批（Z4/Z9）** | ResourcePool 双通道（createResourcePool 实例隔离 + gantt resourcePool 属性）；Z9 调查=设计差异不修关闭 | ✅ 已完成（v2.6.7） |
| **gantt 资源增强批** | 分配编辑（编辑弹窗配方+未登记只读 chip）+ `levelConflicts` reassign 改派模式（日期不动/目标不新冲突/unresolved 如实）+ group-by-resource 泳道行尾内嵌负荷缩略（24 格峰值/token/forced-colors）+ 资源日历进避让权威口径固化；gantt 链 69.3/80 | ✅ 已完成（v2.6.7） |
| **scheduler 视图批** | `view="resource-timeline"` 第 7 档：行=资源/连续日轴跨多天/事件跨列横条；band-span 交互提取共享（拖拽/手柄/键盘/移出轴跟随）；分层 ≤3 + 轴 ≤400 守卫；i18n ×10 | ✅ 已完成（v2.6.7） |
| **gantt 模块化批** | 7390→5161 行四模块拆分（style/types/utils/helpers；API 零漂移；+2.9 KB 边界成本归因存档） | ✅ 已完成（v2.6.7） |
| **oas-mdca 消费反馈批（T8-T12）** | menubar action 收起 + keep-open 例外 + shortcuts-in-editable；tree height="fill" 三防自适应 + 懒加载所有权警告 + 展开持久化示例 | ✅ 已完成（v2.6.7） |
| **Z12-Z15 长尾收口批** | reassign 候选日历过滤 + 冲突检测入口去重 + SSR/引用相等文档；CSV 引号/TSV 嗅探健壮性 + 填充柄几何/a11y + overlay 混合输入 + outside-dismiss 桥接键 + apt 重试闭环 | ✅ 已完成（v2.6.7） |
| **审查修复批（v2.6.6 后 review 收口）** | 跨根可访问名实质修复（Z8 二次修正）+ row-auto-height 三缺陷（C1 回填跳/I1 隐藏可见/I2 补偿钳制）+ 负荷缓存跨池失效 | ✅ 已完成（v2.6.7） |
| **table 补齐小批** | TSV/CSV 导入 L3 helper（`data/table/import`：嗅探 + RFC 4180 状态机 + 重名后缀 + 不齐如实计数，16 单测 + 预算档 1.75 KB）；打印视图（print 媒体感知全量渲染：虚拟行/列窗口展开、windowed 守卫切片口径、打印几何 CSS，单测 5 + e2e 3）；主链 63.7→64.2 KB 预警线内 | ✅ 已完成（v2.6.7） |

## v2.6.7（决策批：再捞待决项按原则清零）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **外点关闭统一通道全库迁移** | shared/outside-dismiss 双通道（click + coarse pointerup）扩到 19 组件（表单浮层 9 + data/nav/workbench 余部 + overlay 管理器）；tabs-manager 打开手势免疫；overlay onOutside 手势去重；conventions 静态守卫防回流；hasTouch e2e 锁行为 | ✅ 已完成（v2.6.7） |
| **table 滚动竞态修复** | 真实根因=浏览器焦点 reveal 延迟覆盖同帧键盘写入；滚动写入版本戳 + 意图守卫（手势即解除）+ focus preventScroll；三引擎 e2e「滚动帧内 Ctrl+Home/End 不回滚」 | ✅ 已完成（v2.6.7） |
| **gantt 冲突行对比度 + 预算再定档** | conflict 默认色 danger→danger-text（light 4.54 / dark 8.59 AA 达标，亮暗 e2e 断言）；链预算 70→75 KB（P2 审计无冗余，预警机制再定档出口） | ✅ 已完成（v2.6.7） |
| **小额债清零** | core 表单 label 移除后回退名立即写回（空窗消除）；packages/i18n 包级 vitest.config（裸跑与根跑同绿） | ✅ 已完成（v2.6.7） |

## v2.6.7（再捞清零批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **WebKit 全量 e2e + 6 处跨引擎缺陷修复** | webkit project 放开为全量 qa-regression（1276 用例）；修复：外点关闭触屏 pointerup 通道（popover/dropdown/hover-card/popconfirm）、表单回退名让位外部 label（core + 5 组件）、slider RTL/reverse 方向键接管、sidebar 抽屉回焦回落触发钮、marquee 切轴相位钉名；每处单测 + 三引擎 e2e 回归；CI e2e-webkit 3 分片 | ✅ 已完成（v2.6.7） |
| **forced-colors 焦点环库级批** | 88 组件 `@media (forced-colors: active)` 焦点兜底（CanvasText 1px outline，inset 用 -1px），常规渲染零变化；forced-colors.spec.ts 计算样式断言（chromium） | ✅ 已完成（v2.6.7） |
| **i18n 8 语言补译 + placeholder 守卫** | jsonViewer/diffViewer/gantt/resource 30 key 英文残留补译（ja/ko/de/fr/es/pt/ru/ar）+ 11 条错译校正；completeness 新增 placeholder token 序列守卫 | ✅ 已完成（v2.6.7） |
| **测试机制批（断言 lint / WSL 通道 / soak / gantt 审计）** | qa:audit 新增 os-absolute-assertions 维度（存量 79→40，CI 增量上限）；`release:rehearse:wsl`（WSL Linux 重放，SKIP 语义）；`test:soak`（N 轮重复 + flaky 矩阵）；gantt 链归因审计（无冗余，扩展前置解除） | ✅ 已完成（v2.6.7） |

## v2.6.7（交互补全与文档批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **D1-4：多行/动态行高（三件套）** | ① 非虚拟多行文档口径 + e2e 固化（探针实证现状已可用）② 虚拟截断 + wrap 三态列定义（修长文本撑破定高几何的真缺口，非虚拟零变化）③ `row-auto-height` 逐行动态行高（注册型 L3 2.0KB/预算 2.8KB：RO 测量 + (行身份,行内偏移) 锚定 + 收缩轮询 + 编辑豁免 + **windowed 混合模型**（切片内实测+切片外预估拼接前缀和、像素相交请求映射）；零新增 devWarn——column-virtual 直组合/merge 既有边界/windowed 直接做掉）+ 雪崩修复（请求先于清空派发 + st 直传 + stableClearBody 垫高——顺带修复定高 windowed 真实浏览器滚动回填缺陷） | ✅ 已完成（v2.6.7） |
| **D1-3：windowed × 树形懒装载（hasChildren 契约）** | 拍平模型坐标口径不变：切片行 hasChildren 元数据触发树形模式，toggle 只派发 oas-expand（宿主控制 expanded/total/平铺回填 + depth 缩进）；新增 scrollToRow 公共方法（收起锚定宿主底座，清吞滚动守卫）；嵌套 children 维持 legacy 忽略；零变化红线（T4 锁纯 windowed 请求语义）；单测 T1-T6b + demo e2e 懒展开闭环（含锚定复位）+ zh/en 契约文档 | ✅ 已完成（v2.6.7） |
| **D1-2：table/audit 审计记录器（helper 型 L3）** | 订阅 oas-edit 事件流按 行 key×列 环形记录 旧值→新值+原始形态+时间戳；与 history 撤销栈正交（不回放不撤销）；内存环形 500 可配、不持久化；预算档 0.75 KB 实测 0.5 KB；单测 6 + e2e 历史链 + zh/en 文档（含 structural-render 审计浮层食谱） | ✅ 已完成（v2.6.7） |
| **D1-1：编辑校验收口（validate 文档化 + oas-edit-invalid + 视觉修复）** | 列 validate 拦截能力此前已实现但零文档；补事件（detail.message）、zh/en 校验节 + demo、api 语料；修复失败态被行 hover/选中底压住的特异性缺陷 + 错误消息浮层化；单测 + e2e | ✅ 已完成（v2.6.7） |
| **D1：table 结构级渲染能力（structural-render，注册型 L3）** | 表头行/表头叶子格/正文行/正文单元格四槽结构接管（「内容级 render 管不了结构」的补位通道）：默认装配后调用 + 每轮现读 property（无闭包缓存）；tr/td 随窗口重建、监听随销毁；property 通道 + 非函数槽静默忽略；L3 登记 + 预算档 1.2 KB（实测 0.6 KB，默认 table 链零增量、零泄漏断言）；单测 6 + demo e2e + zh/en 文档 | ✅ 已完成（v2.6.7） |
| **D2：L1 主链归因审计批** | 全量入口 / table 默认 / form / 9 族包逐模块归因 + 四类冗余扫描（复制 gantt 链方法论）：零真死文件、族包重复源 0；双实现 `normalizeChoice` ×17 收敛为 `shared/choice.ts` 单一实现（15 直改 + 2 空 fallback 等价改写；input/input-number 4-arg warn 变体保留本地）；全量单测 12257 + Chromium e2e 2566 绿；收益为维护性（gzip 持平如实记录）。扩展前置解除，结论入 perf-baseline.md。**同日扫尾批**：cdn union + 七链 + 四包级死文件——清 core dist 陈旧残留 1 项，其余无冗余/误报类记录；D2 全部入口覆盖完毕 | ✅ 已完成（v2.6.7） |
| **resource 直方图行 hover 补齐** | `.row.load` 与泳道行同口径 hover（用户反馈驱动：直方图区与泳道区观感不一致）；行/行头同 `--oas-resource-row-hover-bg` token 链，`hover="false"` 逐元素还原，收进 `@media (hover: hover)`；单测 + e2e | ✅ 已完成（v2.6.7） |
| **框架集成指南补强（guide/frameworks，zh/en）** | 新增「全局属性劫持（`title`）」小节（React property 不落 attribute → ref + setAttribute 兜底）；`packages/react` 定位公开口径（参考出处可 vendor、不发布 npm、不做框架 wrapper）；补齐 Svelte（事件属性大小写敏感，Svelte 5 官方文档核实）/ Angular（CUSTOM_ELEMENTS_SCHEMA）/ Astro（零特殊处理）三小节，「先选路径」覆盖七框架 | ✅ 已完成（v2.6.7） |

## v2.6.7（i18n 语言代码归一 + 多语言扩充）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **BCP 47 归一/别名 + 7 个语言包（`zh-Hant` / `pt-BR` / `hi` / `th` / `uk` / `he` / `fa`）** | 新增 core `normalizeLocaleTag` / `stripLocaleExtensions`（语言小写 / Script 首字母大写 / 地区大写 / 扩展小写 / 下划线转连字符 / 扩展可剥离、私有段不剥离）并在 core 按 locale 名翻译器查找处归一；i18n 新增 `canonicalizeLocale` 别名层：`zh` / `zh-Hans` / `zh-CN` / `zh-SG` → `zh-CN`，`zh-TW` / `zh-HK` / `zh-MO` / `zh-Hant` → `zh-Hant`，`pt` → `pt-BR`，`en-US` / `en-GB` → `en`、`es-419` → `es`、`ar-EG` → `ar`、`hi-IN` → `hi`、`th-TH` → `th`、`uk-UA` → `uk`、`he-IL` / `iw` → `he`、`fa-IR` → `fa` 等；`pt-PT` 不与 `pt-BR` 混用；`setLocale` / `loadLocale` / `getDirection` / `registerLocale` / config-provider locale / SSR `RenderLocale` 全链路生效。新增 `@oas-ui/i18n/zh-Hant`（繁体 + 台湾术语）、`pt-BR`（`pt` 兼容别名）、`hi` / `th` / `uk` / `he` / `fa`（he/fa 为 RTL）；`RenderLocale` 增加对应语种。回归：core normalize/strip、i18n registry 别名/扩展、SSR 别名/RTL/冷加载竞态、config-provider 扩展标签、theme-editor 16 locale；文档 + CHANGELOG | ✅ 已完成（v2.6.7） |

## v2.6.7（select chip 形态）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **`oas-select` chip 形态 + Option 首元素字段（属性面板编辑模式组件化）** | `variant` 第 4 值 `chip`：紧凑胶囊触发器（高 24px 走 `--oas-select-chip-height` token、弱底 hover 微强调、无边框框选感、宽度随内容收缩）；`Option.dot` 色点（8px，CSS 颜色值清洗后内联写 background）与 `Option.avatarText` 迷你头像（16px 取首字符，对齐库内头像 token 缺省），选项行首与 chip 触发器首按 `dot > avatarText > icon` 渲染首元素槽；子元素通道 `<oas-option dot avatar-text>` 同款映射与运行时刷新；单选点选即 oas-change、空值走 placeholder、键盘全等价、size/status/multiple 可组合；非法值静默清洗。单测（chip 全量组 + 既有零回归）+ Chromium qa-regression（Vue demo 属性存活 + 容器底部 fixed 翻转不被裁切 + 外点/Esc 关闭 + 选中即改首元素更新）+ 中英文档「属性面板模式」节与 workflow 状态色点 demo + API 生成物同步 | ✅ 已完成（v2.6.7） |

## v2.6.6（menubar 可编辑焦点 shortcut 开关）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **`oas-menubar` 可编辑焦点 shortcut 开关（`editable-shortcuts`）** | 新属性控制可编辑焦点（`input` / `textarea` / `select` / `contenteditable`）内已定义 shortcut 放行粒度：缺省 / `all`（默认，现行行为不变——Ctrl/Cmd 组合与 F 功能键全放行，向后兼容）/ `safe`（编辑键 `Ctrl/Cmd + C/V/X/A/Z/Y` 大小写不敏感让路给原生编辑，「Ctrl+S 可用、Ctrl+C 让路」，其余照常）/ `none`（可编辑焦点内一律不放行）；非法值回落 `all` + devWarn 恰一次（同值去重）；`observedAttributes` 运行时切换即时生效；未放行不 `preventDefault`。menubar 单测「输入上下文守卫」组扩展 8 条（safe/none/非法值/逐态切换/既有回归全保）+ 中英文档三态说明改写（保留风险说明）+ API 生成物同步 | ✅ 已完成（v2.6.6） |

## v2.6.6（gantt / resource 二期核心扩展批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **gantt / resource 二期核心扩展（4 项 opt-in，默认关）** | ① gantt `show-effort` 工时列：行标签区两列（名称 \| 工时），`GanttTask.effort`（天，可小数，纯展示不参与排程；负数/非有限清洗丢弃）右对齐 + 单元格可读名 i18n `gantt.effortValue`（带单位文案，与 resource「成本 N」前缀方案对齐）+ 列头 i18n `gantt.effort` ×10 语言，列宽 token `--oas-gantt-effort-width`，超大值科学计数；② gantt `show-status-line` + `status-date`：时间轴状态竖线（token `--oas-gantt-status-line-color`，缺省 warning 族；关闭态不解析 status-date）+ 条内计划进度刻度（**含端日粒度**口径：status 日与 start 的日历日差含当日 clamp 工期，与 `computeEvm` planned 同构，`data-plan-ratio` 0-1 供宿主消费；里程碑二值、summary 不画，只画刻度不染色不告警）；③ gantt 多基线：新接口 `GanttBaseline { id, start, end?, progress? }` + `GanttTask.baselines`（清洗层逐条校验；单 `baseline` 字段**读侧归一** `[{ id: 'default', ... }]`、不物化派生数组——updateTask/updateTasks 改/删单字段即时生效）+ `baseline-id` 属性（缺省第一条、未命中回落并实例级告警一次）+ `computeVariance(tasks, baselineId?)` 可选第二参数（既有调用不破坏）；④ resource `show-cost`：泳道行头成本合计 Σ(**托管轴内**任务天数 × 8h × `ResourceItem.costRate`) 两位小数无货币符号（有 range-* 按轴端点求交、不随刻度档漂移），费率缺失/非法 lane 不显示，随数据/日期窗口在 update() 重算，i18n `resource.cost` ×10 语言。全部默认关、默认视觉零变化；单测（gantt 26 + resource 8 条新用例，含 updateTask 读改写回归组与 evm 跨包对表）+ 中英文档 + API 表 + CHANGELOG（含保留键透传契约变化声明） | ✅ 已完成（v2.6.6） |

## v2.6.6（gantt / resource Pro helper 分包批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **6 个按需 helper 子路径（gantt / resource Pro 分包一期）** | `@oas-ui/ui/data/gantt/export`（toCsv：拍平 + 默认列 + CSV 转义 + bom）、`@oas-ui/ui/data/gantt/evm`（computeEvm：budget/PV/EV/AC/spi/cpi）、`@oas-ui/ui/data/gantt/alap`（computeLateDates：fs/ss/ff/sf + lag 反向 CPM、环 best-effort）、`@oas-ui/ui/data/gantt/recurring`（expandRecurring：daily/weekly/monthly + count/until/窗口）、`@oas-ui/ui/data/resource/cost`（computeCost：taskCost 优先 + resourceIds 限定 + perResource 均摊）、`@oas-ui/ui/data/resource/pool`（ResourcePool + globalThis Symbol.for 单例）。helper 纯函数、零 core/i18n/customElements/CSS、无模块级副作用；组件核心一行不动；不进 L1/CDN 族包（perf:size 6 条 helper 型 L3 登记 + 独立预算档锁定，首档 2026-11-01：export 1.5 / evm 1.5 / alap 2 / recurring 2 / cost 1.25 / pool 0.75 KB gzip，实测 1110/1097/1423/1380/828/490 B）；56 条单测 + 全量门禁 | ✅ 已完成（v2.6.6） |

## v2.6.6（测试质量：qa:audit 还债）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **固定等待清理 + 弱断言全量还债** | `waitForTimeout` **440 → 26**（四批；26 处全部为已登记例外——时间流逝语义 / 否定断言 / 测量仪器与无统一信号，逐处带 `audit-exception` 注释）。弱断言 **1967 → 0**：单测 1549（U1a–U9 九批）+ e2e 418（W1/E1–E3 四批）共约 1900 处全部换成精确值 / 精确契约 / 下界+理由 / 删冗余（禁换皮），门禁 `maxWeak` 锁到 **0**（零增量容忍）；精确值绑定实现细节处已注释，重构时按新实现更新 | ✅ 已完成（v2.6.6） |

## v2.6.6（issue 反馈批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **`oas-select` 选项图标（`Option.icon`）** | `options` JSON 与 `<oas-option icon>` 支持 `@oas-ui/icons` 图标名；下拉项、单选触发器、多选 chip 统一渲染 `icon + label`；图标 `aria-hidden`，未知图标回退纯文本 + 一次 devWarn；富内容走现有 `oas-option-render` / option 模板逃生口；单测 + Chromium qa-regression + zh/en 文档/API/暗色/console 收口 | ✅ 已完成（v2.6.6） |
| **文档站 issue 反馈收口** | 组件侧栏数据抽离 `sidebar.ts` 单一数据源，中文/英文侧栏与总览页保留语义分组、组内按 slug 字母排序，`sidebar-order.test.ts` 防漂移，llms 生成器同步；英文浏览器首访 `/` / `/index.html` 自动进 `/en/` 并保留 query/hash，深链不做语言猜测，显式 `oas-lang` 仍全站生效、自动猜测不持久化；首页 docs-site e2e 收口 | ✅ 已完成（v2.6.6） |
| **`oas-gantt` 斑马纹 × 周末/假日列视觉修正** | 周末/假日列底色改相对 `--oas-color-bg` 的不透明混合，斑马行上的周末/假日列不再吸收条纹色；`stripe` 保持 opt-in（默认关），虚拟滚动 demo 新增真实开关；像素级 dark 回归 + demo 开关交互回归 | ✅ 已完成（v2.6.6） |
| **`oas-gantt` 行高对齐修正** | `row-height` 属性映射 `--oas-gantt-row-height`（与 height 属性同协议），左侧行名高度与网格行高同源，修复 `row-height≠36` 时行名 36px 缺省高度与 32px 网格逐行叠压错位；单测（token 协议 3 条）+ 几何级 e2e（行名/条纹顶底边对齐） | ✅ 已完成（v2.6.6） |
| **`oas-gantt` / `oas-resource` 行 hover（默认开，`hover="false"` 关闭）** | 鼠标移入行名/任务条（gantt）或泳道（resource）整行点亮，左右同底色；新 token `--oas-gantt-row-hover-bg` / `--oas-resource-row-hover-bg`（与斑马纹、条 hover 独立）；gantt 时间轴单元素装饰层挂绝对行号（虚拟滚动窗口内重建，条纹 < hover < 选中）；resource 纯 CSS（行 + sticky 行头，关闭时逐元素还原基础底色）；单测 + e2e（真实 hover 几何对齐/暗色/关闭/console） | ✅ 已完成（v2.6.6） |

## v2.6.6（Bubble 气泡尾巴）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **`oas-bubble` opt-in 尾巴（`tail`）** | `tail="none"（默认）\| "auto" \| "start" \| "end"`：`auto` 跟随有效对齐（显式 `align` 或容器 text-align 继承反射）；实底变体在底部外角画弧形尾巴（颜色与表面同源，暗色适配），`outline` 退化为底部外角收小圆角，`muted`/`ghost` 无表面不画；逻辑属性 RTL 镜像，装饰性伪元素不进 DOM/读屏；分组由宿主只给同发送者连续消息的最后一条加 tail；新增 `--oas-bubble-tail-size` / `--oas-bubble-tail-offset` / `--oas-bubble-tail-corner-radius`；SSR 首帧按显式 align 落侧。单测 + 真实浏览器 e2e + zh/en 文档/API/CHANGELOG | ✅ 已完成（v2.6.6） |

## v2.6.6（包体止损批）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **i18n 默认语言包按家族切片（包体止损）** | 内置 zh-CN 拆成 9 个家族切片（basic / conversation / data / feedback / form / framework / layout / navigation / workbench）：`locales/zh-CN.ts` 单一事实源 + `scripts/i18n/gen-slices.mjs` 生成 `slices/<family>.ts`（`--check` 防漂移接入完备性单测）；消费形态为「值导入 + 显式调用」（`registerDefaultMessages(<family>Messages)`，不依赖模块副作用）；新子路径 `@oas-ui/i18n/registry`（无默认文案）与 `@oas-ui/i18n/slices/<family>`，公共入口 `@oas-ui/i18n` 行为不变（9 切片全量注册）；`getLocale().messages` 语义为「已加载的切片」（整包 `@oas-ui/i18n/zh-CN` 不变）；跨家族 key 重复写入每个消费族、8 个死键归 framework；i18n 发布产物 `removeComments`（d.ts 保留文档）+ `sideEffects` 补 `./dist/registry.js`。实测按需链 gzip（dist 静态闭包口径）：form 28.9→22.4 KB、table 68.8→64.3 KB、gantt 66.7→61.1 KB、json-viewer 34.0→28.4 KB、diff-viewer 32.7→27.1 KB，helper 链（table/advanced、range、detail、glass-fluid）不变；顺带修复打包消费方（含 CDN）默认语言包被摇掉导致 raw key（`perf:size` 新增 `[CDN 默认文案]` 断言锁定）。非目标：其余 9 个语言包不动、不改 key/文案、不做跨语言回退。验收：全量单测 11805、`node scripts/i18n/gen-slices.mjs --check` 防漂移、`perf:size` | ✅ 已完成（v2.6.6） |

| **4 条贴边链预算重定档（包体止损）** | 对 `table/advanced`（7.8/8.0）、`table/range`（11.9/13）、`table/detail`（3.7/4）、`theme glass-fluid`（8.1/8.5）逐文件复读：可安全移除项合计仅 136 B（最大项是 range 的 `findRowPath` 双实现 69 B、detail 的 `isInputTarget` 重复 60 B），**无冗余可清**；此前 2.2%~5.1% 余量使 90% 预警线失去意义。按实测上浮 13.5%~18% 重定档 9 / 13.5 / 4.5 / 9.5 KB（利用率 86.9% / 88.1% / 82.6% / 85.1%），依据写入各条 `basis`；`glass-fluid` 原「暂不瘦身/不重定档」结论被本次逐行复核替换 | ✅ 已完成（v2.6.6） |

## v2.6.6（发布门禁机械化）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **发布核查机械化（五层清单落地为工具）** | ① `pnpm release:rehearse`：直接解析 `.github/workflows/ci.yml` 的 `test` job 步骤逐条本地重放（CI 改步骤自动跟随，不再依赖手工清单），加两份本地加严（`check-trace --all` / `lint:md`）；`--with-e2e` 复刻全量浏览器 e2e（= CI e2e + e2e-webkit），`--with-ssr-e2e` 复刻 `ssr-fixtures` job（两 fixture install/build/typecheck + 两套 fixture e2e，跳过 `--with-deps`）。三层证据落 `<git-dir>/oas-release-rehearsal.json`（同 SHA 按层累积、换 SHA 重置、失败层写 `ok:false`、执行期 HEAD 漂移不写）。② `scripts/release-check.mjs` 新增定版检查：ROADMAP/PRD 不得残留未定版状态字样（旧「待发布」组标题/状态列）、目标版本标题不得是计划态、`deprecations.json` `currentVersion` 必须同步；新增 `--ref <committish>` 把文件内容类检查改为核**该提交的树**（tag 树），与 tag 不一致直接失败。③ `pre-push` 推 `v*` tag 的 release 路由双校：tag 树定版（`--ref`）+ 本 SHA 三层 rehearse 证据（annotated tag 对象 sha 先解引用到提交）。④ `docs/engineering.md` §5 与私有纪律同步为「工具为权威、清单为说明」。回归：64 条脚本自测（含 v2.6.5 事故形态复刻：磁盘已定版 / tag 树残留 → `--ref` 必须拦下） | ✅ 已完成（v2.6.6） |

## v2.6.5（2026-10-31 发布）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **工作台悬浮面板 `oas-floating-panel`（Task 12）** | 新增 workbench 族非模态悬浮面板：`open` / `rect` / `panel-title` / `movable` / `resizable` / `boundary` / `boundary-padding` / `min` / `max` / `initial-focus` + `show()` / `close()` / `bringToFront()`；`before-close`（可取消）/ `open-change` / `move` / `resize` / `activate` 固定 detail；宿主锚点 + `position: absolute`（不 portal、不改宿主层级），几何纯函数（四边/四角缩放、极小边界、min>max 退化、RTL 键位、取整）；族内叠放恒定 overlay 档（z-index 不随 open 次数增长、断开摘除接任）；指针（第二指针忽略、capture 失败回退、pointercancel/blur/Esc 取消零事件）+ 键盘等价（方向键移动、Shift+方向键缩放）；焦点进入/归还、断连清理重连；SSR 白名单 175 + 禁 JS 快照可见 + 真水合；10 locale、中英文档页、CHANGELOG。不做 portal/持久化/窗口管理器/模态遮罩。fix round 1（独立复核）：coarse 44px 手柄不再覆盖标题栏/关闭钮（标题栏层级更高 + 上侧手柄从标题栏下沿起算，真实触摸拖拽/关闭回归）；Esc 层跟随置前（A/B 同开、点 A 置前后 Esc 关 A）；forced-colors 焦点 outline 兜底；`rect` property 兼容字符串（Vue property 通道）；单面板首帧即打开补写最前档 z；断开期间改 `open` 的 Esc/叠放/焦点副作用加 `isConnected` 守卫、重连补齐；Minor：activate source 收窄、`set open` presence 约定、hydrate 校验标题栏/关闭钮与标题 id 写回、边界取整/根树限定/viewport clientWidth、标题栏分隔线 token、主键过滤、告警台账上限、键盘缩放映射文档与注释。fix round 2：富标题实测（ResizeObserver 写回 `--oas-floating-panel-titlebar-height`，48px 标题下顶部/上角手柄可命中可缩放；断开释放、重连重挂、SSR 用默认 token）；coarse 缩放带代价记档（内容顶部约 44px 缩放带，小 min 建议调大或关闭 resizable）；触摸关闭前等待两帧；Minor：总览计数 147、`FloatingPanelProps.rect` 放宽字符串/对象、boundary 根树优先 + document 回退、forced-colors emulateMedia 真实断言、首帧打开独立 fixture、首帧打开不建焦点归还基线。fix round 3：无标题面板 aria-label 回落修复（title 槽判据改 `assignedNodes()` 非 flatten，fallback 不再被当标题；插槽动态清空/填回切换；labelledby 指向真实 title id；无标题面板纳入 axe）；嵌套组件 shadow 内焦点关闭后归还（`parentNode` → `ShadowRoot.host` 组合链判定）；`min="0"` 语义定为非正回落缺省 160,96 并记档 + 单测；初始 rect 在边界外首次拖动瞬移与手势中改 boundary/min/max 不生效记档；`before-close` 重入 `close()` 加守卫（只派发一次）。fix round 4：内容滚动区键盘可达——真实溢出且打开时才补 `tabindex="0"`、不溢出/关闭移除（不留永久 Tab 停靠点，同 list/resource/scheduler 口径），`ResizeObserver` 同观察内容盒与已分配内容元素 + `slotchange` + `update()` 复判，断开释放/重连复判；焦点环复用 `--oas-focus-ring`（inset，不被框体裁切）+ forced-colors outline 兜底；demo 恢复真溢出的「构建日志」面板并重新纳入 axe，qa 断言溢出可 Tab 聚焦并真实键盘滚动、不溢出无停靠点、axe `scrollable-region-focusable` 零违规 | ✅ 已完成（v2.6.5） |
| **Next / Nuxt 生产 fixture 与真实浏览器性能基线（Task 11）** | `packages/ssr/fixtures/{next,nuxt}` 独立依赖图（各自 lockfile、不入根 workspace、不随 npm 分发）：Next 16 App Router + React 19、Nuxt 4 + Vue 3，生产构建 + e2e（`*.e2e.ts` + `playwright.ssr.config.ts`，端口 4301/4302，零重试）；覆盖冷/热混合 locale（zh-CN / en-US / ar 逐 ID）、禁 JS DSD、真水合不重建（style 标记 + 指纹 meta 消费）、tool-call 单次事件、console/pageerror 零。Nuxt 4 isCustomElement 修正为 `nuxt.options.vue.compilerOptions`；DSD 渲染放入常驻 worker 线程，避免 happy-dom 全局 shim 破坏同进程 Vue SSR。新增 `perf:browser` / `perf:browser:check` + `docs/perf-browser-baseline.json`：CSR 5 warmup + 3×30、DSD 2 warmup + 3×15、Chromium + workers=1、原始样本 + 每轮 min/median/p95 + 环境元数据；数值只 WARN 不阻断，仅测量无效非零退出。fix round 1：`perf:browser` 样本校验收紧（不吞 NaN / 每指标 finite / count === rounds×perRound / LCP 未采集写 null 并失败 / 写盘前同校验 + 自测）；`RenderLocale` 扩为内置语言名子集（含 ar，未注册 locale devWarn + 回退 en）；`@nuxt/kit` peer 放宽为兼容 3.16+ 与 4.x；Next fixture 包边界文档明示（文件 URL 加载主仓 dist ≠ npm 安装 `@oas-ui/next`）；Next 16 `OasRegistry` 限制文档化并转 follow-up。fix round 2：`locale` 类型改为 `RenderLocale` 与 `string & {}` 的联合 + 首次 `renderToString` 后再 `registerLocale` 的 bootstrap 顺序文档与 node 环境独立测试；性能基线脏工作树（参照/本次）不计同 SHA 噪声、脏参照只 WARN、`roundStats[].count` 校验，干净工作树重刷基线；Next fixture 描述与 PRD/architecture/engineering 改为「fixture 不覆盖 npm 安装 / exports 路径，当前无 pack smoke」；补 `devWarn` production 静默测试 | ✅ 已完成（v2.6.5） |
| **Next 16 `OasRegistry` 服务端求值适配（Task 11 follow-up，维护批 M1 落地）** | `@oas-ui/next` 的 `OasRegistry` 模块顶层副作用改为浏览器守卫下的动态导入（`if (typeof window !== 'undefined') void import('@oas-ui/ui')`）：Next 16 App Router 的 Client Component 服务端预渲染阶段安全跳过（不再求值 `HTMLElement`），客户端仍在模块求值时注册（早于水合，不延后到 `useEffect`）。回归：node 环境导入不抛 + 透传契约（`client.ssr.test.ts`）、happy-dom 轮询注册（`client.test.ts`）；Next fixture 改为真实消费 `<OasRegistry>`（替换 `useEffect` workaround，语言包静态 import 同步注册先于组件 upgrade），保留 DSD/水合/tool-call/locale 断言 11/11；README / docs/ssr.md / 中英 SSR 指南撤销临时写法 | ✅ 已完成（v2.6.5） |
| **工具链：CI/CD 升级 Node 24 LTS（22.18.0 → 24.22.2）** | `.nvmrc` 升 Node 24 LTS Krypton 线最新 patch；`release.yml` 的 npm 锁定 `npm@11` → `npm@12`（npm 12 要求 Node ≥ 22.22.2，Node 24.22.2 满足——原锁定理由消失）；`@types/node` ^22.18.0 → ^24.19.2（类型与 CI 运行时对齐）。`engines` 保持 `^22.18.0 \|\| ^24.0.0 \|\| >=26.0.0` 宽容不变。验证：build / typecheck / 全量 test 11792 / 全量 e2e 4031 / qa:audit:check / stats / deprecations / ssr / api / llms / trace 全绿（本地 node 26；CI Node 24 首跑随 push 验证） | ✅ 已完成（v2.6.5） |
| **维护批 M2：SSR 快照确定性全量收口 + splitter 折叠语义收紧** | ① 全部含 id 输出的白名单组件（全量 17 个：M1 已收 index-bar / picker，本批补齐其余 15 个）快照 id 逐字节确定：floating-panel 标题 id / popconfirm 气泡与标题 id / avatar-group 溢出面板 id / stepper 步骤 tab id / chart 面积渐变 id / tooltip tip id / menu 菜单项 id 前缀 / tabs tab 与 panel 关联 id / navigation-menu viewport 与子面板 id / switch / checkbox / radio / radio-group（互斥 name 不进快照，水合恢复）/ command listbox 与 vlist id / popover 面板 id，从模块级或静态自增计数改身份属性派生（`stable-id.ts` FNV-1a base36；avatar-group/tabs 按子元素外征、chart 按系列索引；懒派生一次实例内不变，防 title 吸收/内容变更导致 aria 关联漂移）；stepper 面板 `id` 不再由组件代生成（同 `steps` 多实例文档级 duplicate id）——宿主显式 `id` 才同步 `aria-controls`（宿主撤 id 同步清理悬空引用），面板命名由 `aria-labelledby`（派生 tab id，flat tree 解析）承担；表驱动 18 形态 + 全白名单 175 tag 穷尽实测（`whitelist-determinism.test.ts`）锁「同属性两次渲染逐字节相等」+ 反向断言（不同属性 → 不同 id）。② splitter 折叠语义收紧：面板数变化时折叠态整体收敛（`collapsed` 移除 + 全展开 + 快照落盘）——light DOM 子元素无稳定身份，按索引保留会把折叠错配到存活面板（零宽在「删被折叠面板本身」顺序下复发）；组件页更新语义说明 | ✅ 已完成（v2.6.5） |
| **字节格式化 helper 与 Upload IEC 迁移（Task 9C）** | 新增 `@oas-ui/core/format-byte` 纯函数 `formatByte(bytes, { locale, unitSystem, precision })`：默认 IEC（`B`/`KiB`/`MiB`…，1024 进制）、`precision: 1`、`locale: en-US`（确定性 SSR），`unitSystem: 'si'` 走 1000 进制；进位阈值按进制幂、舍入触顶升档、档位封顶 `EiB`/`EB`，`B` 档取整、非 `B` 档定点小数，`0`/`-0` 与负数符号、非法/非有限安全空态，非法 locale 回落 en-US；仅子路径导出、零 DOM、Node 可直接导入。`oas-upload` 文件大小显示从旧 `KB` 迁移到 IEC `KiB`/`MiB`（用户已批准的可见变化），不改大小计算与上传主流程、仅扩展 `max-size` 的可解析写法（新增 IEC `KiB`/`MiB`/`GiB`/`TiB`/`PiB`/`EiB` 与 `TB`，均按 1024 进制；非空不可解析值按「不限制」并在开发环境 devWarn 一次，生产构建告警被摇掉即静默不限制；乘积溢出夹到 `MAX_SAFE_INTEGER`，正数写法舍入到 0 按 1 字节，显式 `0` 仍不限制），不迁移其他组件、不新增第二份格式化实现 | ✅ 已完成（v2.6.5） |
| **SSR 白名单收口九件与跨引擎 DSD（Task 10）** | `@oas-ui/ssr` 白名单 165 → 174、NOT_SSR 47 → 38（总数 212 守恒）：conversation `oas-message-actions` / `oas-tool-call`、form `oas-swatch` / `oas-picker`、feedback `oas-pull-refresh` / `oas-notice-bar`、data `oas-image-group` / `oas-swipe-cell`、navigation `oas-index-bar` 真水合接管；`hydrate()` 采纳快照节点并恢复 raw 缓存、`update()` 不重建结构，缺关键结构/关键子结构回退 render（index-bar 逐节条目数、message-actions 按钮数、image-group 共享预览宿主）；SSR 段不启动真实计时器/滚动联动/document 广播监听，连接态计时器与监听断开清理、重连重新登记（进行中手势按取消回弹、不跨摘挂续传），单次交互一次事件；index-bar 不可达跳转目标落定后保持用户选中项；快照结构由属性决定（picker 初始滚动位来自 value（无 JS 仍可原生滚动，但选中换算/回写不生效）、swipe-cell 内容层偏移 0 且宿主显式 open 时宽度 0 不删属性、index-bar header UID 稳定、image-group update 内同步收集子图）；`oas-swatch-group` / `oas-bottom-sheet` 保持不纳入。新增 Firefox/WebKit 各跑一次的最小跨引擎 DSD smoke（Chromium 由主 spec 覆盖；无 DSD 时断言 shadowRoot===null 并走 CSR 替代断言），主 DSD spec 补 9 tag fixture。fix round 1：九件复核修复四类连接/手势缺陷 + 跨引擎守卫分支不可能断言。fix round 2：notice-bar `scrollable` 快照不物化内嵌 marquee（禁 JS 正文两遍/高度翻倍）、`tryHydrate()` 快照版本闸门（缺失/不等回退 render）+ 五件关键子结构校验、`isSsrRuntime` 唯一实现收口、index-bar 分节 `role=group`、picker 空列 IDREF 与实例 uid、notice-bar aria-live / swipe-cell `open` 语义文档收敛 | ✅ 已完成（v2.6.5） |
| **相对时间展示组件（Task 9B）** | 新增独立 `oas-relative-time`（data 族）：`value` 接受 epoch 毫秒 / ISO 8601 / `Date`（property），`locale`、`numeric`（auto/always）、`auto-refresh`；shadow 内 `<time datetime>` 语义 + 机器可读 UTC ISO；单位秒/分/时/天/月/年按固定因子四舍五入并进位（触及下一单位上限即进位），文案由 `Intl.RelativeTimeFormat` 产出（过去负/未来正）；非法值安全空态（无 raw/NaN/datetime）、非法 locale 回落 provider → 全局 i18n → en-US；`auto-refresh` 按单位节流（秒级 1s、其余 30s），`visibilitychange` 隐藏暂停/恢复立即重算、断开清理定时器与监听、重连恢复，未开启零全局监听；DSD 真水合、SSR 无浏览器 DOM 引用；不新增事件/方法/插槽、不并入 countdown/statistic、不改 Task 9A | ✅ 已完成（v2.6.5） |
| **无限滚动 headless 控制器（Task 9A）** | 新增 `@oas-ui/ui/layout/scroll-area/infinite` 无渲染控制器 `createInfiniteScroll` / `InfiniteScrollController`：消费 `oas-scroll-area` shadow viewport 或任意滚动根；`direction` bottom/top/both、`threshold`、`reverse`；双 edge 独立 `idle/loading/error/complete` 状态机，同 edge 去重、不同 edge 并发；`load/retry/complete/reset/destroy` 与请求代际（迟到结果不写状态不回调、`signal` 中止）；top 加载按首个可见项 + `data-key`（可配 `keyAttribute`，缺省回落 id）补偿 scrollTop，keyed 替换重查、静态 root 下 content getter 在 update/结果落地刷新（容器整体替换仍补偿）、未补偿时停在边缘封锁自动续载、ResizeObserver/资源 load 处理异步撑高、scroll 回声不释放、读者真实滚动接管；detach 先拆环境再 abort/emit（idle 回调内 update 不新起请求）；`root` 支持 Element/惰性 getter/null，无 DOM/SSR 安全降级且手动 load 可用；不新增视觉组件、不复制滚动引擎 | ✅ 已完成（v2.6.5） |
| **Splitter opt-in 尺寸持久化（Task 8B）** | 新增 `storage-key`：无 key 零存储访问；版本化快照覆盖 legacy `percent` / multi `sizes` / 折叠态与折叠前尺寸；显式初始属性 > 合法存储 > 默认值，恢复零事件；坏 JSON / 版本或形状不符 / get/set 异常安全降级；写入合并（拖拽不逐 pointermove 同步写，pointerup flush）；改 key 不自动重载、同 key 在线实例不 live sync；SSR/DSD 水合零存储访问；修复 multi 连接前显式 `collapsed` 被首渲染误删 | ✅ 已完成（v2.6.5） |
| **主题组合收口（final fix wave）** | back-top：`theme="light"` 维持「浅色表面」文档语义（暗色页默认白底，不改回隐式继承），`dark` 是自动反色变体（暗色页需深色按钮走 `primary`/覆盖 token），补三变体暗色 computed 回归 + CHANGELOG 可见变化；ThemeEditor：预览桶兼容根 class 式暗色（`html.dark` 等）、`[data-theme]` 祖先优先，观察根 class 运行时变化并 reconcile，导出/读取前 `syncPreviewTheme()`，补 `.dark` 双套导出/落预览与运行时切换真实浏览器回归及高对比/自定义主题边界文档；system head 引导：provider 离开 system 时交接 root，交接 provider 连接期间 MQL/storage 不得抢回 root，断开/恢复 system 交还，四份脚本规范化一致性 + DSD 双向回归；switch：checked loading spinner 吃 `--oas-switch-on-color`（浅色自定义轨可见），扩 glass+loading fixture 与 `data-glass` 在场断言；ThemeEditor 同行合法写入清胶粘草稿、数字输入非法态可见红边；perf 档案按门禁重生成（form 链 4 B 余量风险入档） | ✅ 已完成（v2.6.5） |
| **ThemeEditor light/dark 双套编辑与原子导入导出** | 新增 `editing-theme`（默认/非法回落 light，只选编辑桶不控制预览）与独立 light/dark overrides；旧扁平导入导出/preset/reset 保持当前桶语义，`reset(theme?)` 支持单套清除；新增 `exportThemes()` / 原子 `importThemes()`（完整校验后一次提交，非法项零部分写入）；用户事件补真实 `theme`，切桶/导入/reset 保持搜索/折叠/焦点；10 locale，中英档案同步，继续 NOT_SSR | ✅ 已完成（v2.6.5） |
| **ConfigProvider 系统自动主题与可选存储** | 新增 `theme="system"`（requested/effective 分离、MQL 实时通知）与可选 `theme-storage-key`（显式偏好恢复/保存、异常降级、重选 system 解除旧覆盖）；SSR 确定性 light + storage/MQL 零访问 + 同步 head 防闪；监听断连清理/重连恢复；显式 light 完整 token 支持嵌套 dark 局部回浅；缺失/空 theme 与显式主题名旧语义不变 | ✅ 已完成（v2.6.5） |
| **switch 玻璃轨道内文案 36 格对比度矩阵** | 2 主题 × 2 checked × 3 真实底色（页面/灰卡/`bg-elevated`）× 3 交互态（静止/hover/press）真实采样门禁：总数恰好 36（去重后 21 个可区分结果档、15 个不同分数，不为分数重复加戏）、静止/hover ≥60、press ≥45；press 由真实指针 `:active` 采样 `--oas-glass-sheen-press`；选中态文字改实色 `--oas-color-text-on-primary`，浅色玻璃轨道经 `--oas-glass-switch-track-mix` 微调，dark/实心回退 100%，自定义 `color` 钉 100% 保持原轨道色；checked loading spinner 与轨道内文案同源吃 `--oas-switch-on-color`（浅色自定义轨可见；自定义中色轨门限 15，不宣称统一 35），disabled/loading 另做 computed 可读性回归；保留 40×22 几何、键盘/指针、动态高光清理、RTL、disabled/loading 与消费点纪律，不改 ConfigProvider/ThemeEditor；glass token 仍只作用于根，局部 provider 继承边界文档化、不扩大作用域 | ✅ 已完成（v2.6.5） |
| **table/detail selectByKey 等待** | 未命中等待改为显式 `waitForRow` opt-in：默认 windowed 未命中恢复 no-op（保留选中/面板、零事件）、普通模式未命中清空；`AbortSignal` 可取消，等待只由数据命中/显式取消/abort 终止（模式、`windowed`/`total` 变化与批次不参与）；close/select/点击/Enter/Esc/destroy/row-key/新键取消；仅等待时 Esc 限本实例表格/面板、无 window 全局兜底 | ✅ 已完成（v2.6.5） |
| **异步选中与视觉窗口协议** | table/detail `selectByKey` 显式 `waitForRow` + `AbortSignal` 可取消等待（已完成，见上）；表格视觉映射与可选视觉协议已收口（`visual-total` / `visual-start`、`oas-window-request` 视觉字段、expand>12 请求映射，见 PRD 本批）；`advanced/windowed.ts` 数据源助手已接入可选 `visual` 适配器（回填重新求值 geometry 齐写视觉属性、请求优先按视觉区间映射取数、映射/geometry 非法走统一 `oas-window-error` 可重试），本地映射修复切片内坐标错位、跨切片由可选协议保证 | ✅ 已完成（v2.6.5） |
| **table/range tabindex 所有权** | 禁用 range 仅在仍持有最后写入值时恢复原 tabindex；拥有期间外部改写保留外部值，grid-navigation 接管不回写陈旧原值 | ✅ 已完成（v2.6.5） |
| **advanced windowed source 维护** | 覆盖判定改读表格当前切片（外部清空/替换 data、换窗后重新拉取）；`fetchRows` 同步 throw 与 rejection 统一清在途标记 + 一次 `oas-window-error`，同窗口可重试 | ✅ 已完成（v2.6.5） |
| **table windowed × `row.expand` 视觉槽位** | 双坐标记账（数据行号 abs / 视觉 flow）：行内嵌 expand 占独立视觉槽位，滚动总高稳定不漂移，多展开与已装载的全量末行 expand 可见；切片越界时越界行及其 expand 不渲染、最后合法数据行的 expand 保留；数据行号/ARIA 不变（遗留的「请求仍按数据 total 均匀网格猜测、展开数 > buffer + WINDOW_MARGIN 时快速跨界视觉重锚」已由「异步选中与视觉窗口协议」批的请求映射收口） | ✅ 已完成（v2.6.5） |
| **JSON 查看器渲染热路径** | 滚动/键盘/`scrollToPath` 复用可见行；行渲染签名命中跳过 DOM 重建；activeIndex 单次计算；搜索祖先集缓存；自定义 toggle 模板变更强制重建行 DOM | ✅ 已完成（v2.6.5） |
| **table/core 迁移准备** | 编辑能力/晚加入测试改走默认入口 `@oas-ui/ui/data/table`；`table/core` 仍是 deprecated 别名，按 v2.6.5 计划移除 | ✅ 已完成（v2.6.5） |
| **sidebar 嵌套头像行首槽位** | 带头像的嵌套子项隐藏空图标占位，避免重复间距；普通无图标子项保留 18px 缩进占位 | ✅ 已完成（v2.6.5） |
| **SSR locale 请求局部化** | 显式 `opts.locale` 只影响本次调用及嵌套子树：本次调用独立临时 config-provider 就近注入同步渲染，输出不含 provider 包装，不改全局 locale、零广播，`try/finally` 清理；未传 locale 保持旧行为（调用时全局 locale）。冷/热并发混合多语言逐请求正确，无全局 mutex | ✅ 已完成（v2.6.5） |
| **Release 同 SHA 质量门禁** | release workflow 拆为 verify-quality → publish：verify 只接受同 SHA、同仓库完整 CI（ci.yml）completed+success（pending/failure/空结果/非 CI workflow 一律 fail closed）；publish 固定 checkout 验证 SHA + 完整历史，先跑 `release:check` 严格模式（tag 必须解析到 HEAD、HEAD==GITHUB_SHA、非 semver 拒绝）再 build/api:check/发布；权限各自最小（verify 不给 publish 额外权限），本地「tag≠HEAD 仅警告」兼容 | ✅ 已完成（v2.6.5） |
| **CDN i18n（组件内置文案切换）** | 主入口 `@oas-ui/ui` 与 9 个 CDN 族包新增唯一 registry 透传导出 `setLocale`（IIFE 暴露为 `OASUI.setLocale`；`loadLocale`/`t`/`onLocaleChange` 等不进导出面，不改 ssr.ts）：中文 `setLocale('zh-CN')` 同步切；英文动态 import 与 IIFE 同版本的纯数据 `@oas-ui/i18n/dist/en.js` 后 `setLocale(module.default)`（成功缓存、失败可重试、迟到结果由宿主 gate）。官方模板 admin-pro/cdn 与 cdn-mpa 接入同链路（离线 mock 按真实文件路径回填、bump-cdn 同时校验 theme/ui/i18n 三个 pin） | ✅ 已完成（v2.6.5） |
| **form/combobox 未升级读取** | `oas-form` 读取文档序中尚未升级的 `oas-combobox` 时按空值 `''` 处理，不再把 `undefined` 送入 `startsWith` 导致崩溃；`packages/ui/qa-regression/form-unupgraded-combobox.spec.ts` 在 Chromium + Firefox 锁定零 pageerror 与空值读取语义 | ✅ 已完成（v2.6.5） |
| **chart 小数刻度与标签留白** | 新建内部 `data/chart/ticks.ts`（`{max,step,values}`）：nice 步长序列仅 `1/2/2.5/5/10×10^n`，单/双轴/radar/堆叠柱共用；标签精度随步长走动态 `Intl.NumberFormat`，移除显示层 `Math.round`；浮点噪声 15 位收口，≥1e6 / <1e-4 步长用科学计数；左轴与双轴右轴按实际标签宽动态留白（不新增公共 API/硬编码加宽）；接受并记录 90→100、双轴右轴 10→10，文档明示任意量程顶格可能接近 2 倍；fix round 1 补浮点尾差顺延（max 严格 ≥ rawMax）、上溢/下溢/非有限极值有限降级、非法 locale 回退 + formatter 缓存、de-DE/ar 边界；fix round 2 去掉 nextNiceStep 的 `10 ** exponent` 下溢依赖（2/5/8/10×MIN 不再误判 MAX_VALUE），fallback 固定 en-US、随机量级覆盖 -324..308 + 顶格上界；单测 + SSR + 真实 getBBox（dark/RTL/console/非法 locale 零 pageerror）固化 | ✅ 已完成（v2.6.5） |

## v2.6.4（已发布）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **N01 JSON 查看器** | 新组件 `oas-json-viewer`（data 族）：`data`/`text` 双通道、折叠树、搜索、JSONPath 复制、树虚拟滚动、完整键盘/a11y、SSR 水合；展开/收起图标支持模板插槽自定义；只读，不含编辑/校验/查询/Diff | ✅ 已发布 v2.6.4 |
| **N02 文本 Diff 查看器** | 新组件 `oas-diff-viewer`（data 族）：`old-text`/`new-text` 双文本、行内/并排、未修改折叠、行级 + 词级高亮、行号/统计、只读、键盘/a11y、SSR；JSON 走格式化文本，不做结构 diff/编辑/合并 | ✅ 已发布 v2.6.4 |
| **N04 日志 ANSI（可行子集）** | `oas-log` 新增 opt-in `ansi`：16 / 256 / truecolor 前景背景、常用样式、非 SGR 控制序列剔除、`light-dark()` 双主题感知对比度校正；不做终端模拟 / PTY / OSC 8 | ✅ 已发布 v2.6.4 |
| **N05 文件浏览器 recipe** | `oas-tree directory` + 宿主工具栏 / 面包屑 / 选中路径 / `oas-node-rename` 回写组合方案（zh / en 文档）；不新建独立文件树组件 | ✅ 已发布 v2.6.4 |
| **N06 数据网格高级能力** | 新增 `@oas-ui/ui/data/table/advanced` 纯函数入口：透视、安全公式列、查询构建器、TSV、通用撤销栈、windowed 数据源助手；主 `table` / `table/edit` 边界不变（v2.6.4 起 `table/core` 为 deprecated 别名） | ✅ 已发布 v2.6.4 |
| **N06 Pro 能力（第一批）** | `@oas-ui/ui/data/table/format` 条件格式（规则引擎 + 单元格/整行装饰）、`@oas-ui/ui/data/table/view` 视图状态捕获/应用；独立子路径、默认不加载 | ✅ 已发布 v2.6.4 |
| **N06 Pro 能力（第二批）** | `@oas-ui/ui/data/table/range` 区域选择 + TSV 剪贴板（行键锚定 / 键盘扩展 / 粘贴事件）、`table/history` 撤销重做、`table/detail` 主从详情；独立子路径、默认不加载 | ✅ 已发布 v2.6.4 |
| **N06 Pro 能力（第三批）** | range 剪贴板闭环（表头复制/cut/写回/填充柄/多选区/键盘窗口）、history 受控记录与事务、view 持久化适配器、detail 按行键选中与多实例收尾；全部 headless，不新增 Pro 产品 UI | ✅ 已发布 v2.6.4 |
| **table 默认入口语义切换** | `@oas-ui/ui/data/table` 改为基础表格（不含 edit）；编辑改为显式 `@oas-ui/ui/data/table/edit`；`@oas-ui/ui` 全量入口保留 edit；`table/core` 标记 deprecated，v2.6.5 移除 | ✅ 已发布 v2.6.4 |

## 独立项目（不纳入 v2.6.4）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **N03 Markdown 渲染器** | 独立项目 `oas-markdown`：安全、零依赖 Markdown → HTML（标题/段落/引用/列表/代码/行内/链接图片，HTML 转义 + URL 白名单）；代码高亮 / 目录锚点 / 流式渲染留后续 | 🚧 v0.1 已启动（独立仓） |

## v2.6.5（已发布）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **移除 table/core 别名** | 删除 `@oas-ui/ui/data/table/core`；迁移路径统一为 `@oas-ui/ui/data/table`（需要编辑时补 `table/edit`） | ✅ 已完成（v2.6.5 发布；用户批准的 minor 单点例外，DEP-EXPORT-0001） |

## v2.6.3（已发布）

| 范围 | 内容 | 状态 |
| --- | --- | --- |
| **date-picker 范围手输** | `daterange` / `datetimerange` / `monthrange` / `yearrange` 触发器开放键入，按 `separator` 拆分起止；倒置/越界/非法回退；与面板提交共用 value 契约 | ✅ 已发布 v2.6.3 |
| **sidebar 行内容** | `renderLabel` property 函数通道，Node/字符串/null 三态，富内容不反射 attribute/SSR | ✅ 已发布 v2.6.3 |
| **barcode 扩展码制** | GS1-128 / UPC-E / Codabar / MSI；保留原 6 码制与 `format` 回退 | ✅ 已发布 v2.6.3 |
| **scheduler 跨日连续条与重复扩展** | 周视图全天连续条 + 横向拖动；`byMonth` / `byMonthDay` / `bySetPos` / `exDates`；ICS `EXDATE` / `VALARM` / 区间过滤 | ✅ 已发布 v2.6.3 |
| **scheduler 跨日终点缩放 + 起止编辑 + 单步撤销** | 末端手柄/`Alt+←→` 只改 `endDate`，重叠条分层；时间块顶缘改 `start`（15 分钟吸附）；同日非法区间拒绝；`canUndo` / `undo()` | ✅ 已发布 v2.6.3 |
| **gantt 项目分组与偏差徽标** | `project` + `group-by-project` 合成项目根摘要；`show-variance` 行名偏差徽标 | ✅ 已发布 v2.6.3 |
| **resource 利用率与日历交换** | `computeUtilization` / `suggestAssignments` / `exportResourceCalendars` / `importResourceCalendars` | ✅ 已发布 v2.6.3 |
| **scheduler 资源分组与第二时区** | `resources[].group` 分组标题行 + `secondary-timezone` 第二时区刻度 | ✅ 已发布 v2.6.3 |
| **gantt 内建撤销/重做** | opt-in `history` + `undo()` / `redo()` / `clearHistory()` + `oas-history-change` | ✅ 已发布 v2.6.3 |
| **resource 热力图与技能矩阵** | `heatmap` 热力格/图例/title + `skill-matrix` 技能矩阵视图 | ✅ 已发布 v2.6.3 |
| **scheduler 定时跨日连续条 + 日期窗口 recipe** | 定时跨日事件顶部连续条（带时刻标签）+ 宿主日期窗口取数示例 | ✅ 已发布 v2.6.3 |
| **gantt 逐资源日历/班次** | `resources` + `GanttTask.resources`；工作日交集/假期并集驱动 auto-schedule；资源泳道 + hour 班次交集吸附 | ✅ 已发布 v2.6.3 |
| **conversation prompt-input** | 新组件：多行自增高、提交/停止、建议项、附件/操作/页脚插槽 | ✅ 已发布 v2.6.3 |
| **scheduler 日期窗口托管协议** | `range-start` / `range-end` + `oas-range-request`，按视图可见范围请求 | ✅ 已发布 v2.6.3 |
| **AI 会话接入 recipe** | prompt-input + message-scroller 流式/停止/失败重试示例 | ✅ 已发布 v2.6.3 |
| **API methods 扫描 + WebKit 抽样** | `api:scan/api:gen` 输出方法表；WebKit smoke 子集纳入 e2e | ✅ 已发布 v2.6.3 |
| **AI 会话流式可访问性** | `message-scroller.announce()` 独立 status 区；`bubble.streaming`；prompt-input aria-busy/readonly 停止；recipe 逐 token 滚底与重试重复用户行修复 | ✅ 已发布 v2.6.3 |
| **废弃 API 台账** | `docs/deprecations.json` + `deprecations:check`；别名/事件双发/已移除墓碑结构化登记，removeIn 由用户定 | ✅ 已发布 v2.6.3 |
| **conversation 消息操作与工具调用** | `oas-message-actions` + `oas-tool-call`；操作只派发事件，工具卡只展示数据 | ✅ 已发布 v2.6.3 |

## 版本规划

| 版本        | 内容                                                                                                                                                                                                                                                       | 状态      |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **v0.1.0**  | 工程骨架：monorepo（pnpm）+ Vite library 构建 + Vitest + Playwright 基础设施 + CI 脚本 + `OASElement` 基类 + theme token（light/dark）+ 首个组件 Button 全链路跑通（含视觉/无障碍基线）                                                                    | ✅ 已完成 |
| **v0.2.0**  | 地基组件：icon（SVG 集+按需）、tag、badge、space、divider、link、typography（text/title/paragraph）；文档站骨架（Vitepress + 组件 demo 页）；构建补课（d.ts 产出、多入口 exports、tree-shaking 验证）；`OASElement` 增量渲染重构                           | ✅ 已完成 |
| **v0.3.0**  | 表单组 I：input、textarea、checkbox、radio、switch、slider、input-number、rate —— 受控/非受控双模式 + 原生元素优先                                                                                                                                         | ✅ 已完成 |
| **v0.4.0**  | 表单组 II：select（单选/多选）、auto-complete、cascader、tree-select、form（声明式校验 + aria-invalid 注入）                                                                                                                                               | ✅ 已完成 |
| **v0.5.0**  | 反馈组：message、notification（命令式 API）、modal + confirm、drawer、popconfirm、alert、progress、loading-bar、spin、skeleton、empty、result；overlay 管理器 + z-index token                                                                              | ✅ 已完成 |
| **v0.6.0**  | 浮层基础设施：定位引擎 + 焦点陷阱 + tooltip、popover、dropdown、menu、breadcrumb、tour、anchor、back-top、contextmenu、hover-card                                                                                                                          | ✅ 已完成 |
| **v0.7.0**  | 导航与布局：tabs、pagination、steps、segmented、affix、splitter、flex、page-header、float-button、layout、grid                                                                                                                                             | ✅ 已完成 |
| **v0.8.0**  | 数据展示重头：table（排序/分页/空态/loading/多选）、tree、card、avatar、image、collapse、descriptions、timeline、list、carousel                                                                                                                            | ✅ 已完成 |
| **v0.9.0**  | 主题与可访问性收官：多主题（light/dark/高对比）+ 自定义主题文档 + 全组件 axe 无障碍审计 + React/Vue 双宿主 playground                                                                                                                                      | ✅ 已完成 |
| **v0.10.0** | 国际化：locale registry（`@oas-ui/i18n`，`setLocale()` 全局切换）+ 语言包 zh-CN/en（tree-shakable）+ 全组件内置文案改造为 locale key + locale-completeness 类型约束测试 + Intl.* 数字/日期格式化规矩 + RTL 逻辑 CSS 属性规矩（全量 RTL 视觉审计挪 v1.x） | ✅ 已完成 |
| **v0.11.0** | 框架级容器（自 v1.6 前移）：config-provider（全局注入 locale/size/theme，收编 v0.10 的 registry）+ app（消息上下文容器，与 config-provider 配套）                                                                                                          | ✅ 已完成 |
| **v1.0.0**  | 正式发布：npm 发布、文档站上线、CHANGELOG、贡献指南、SSR 边界策略文档                                                                                                                                                                                      | ✅ 已完成 |

> v1.0 核心集约 68 件，覆盖通用组件库高频部分；长尾按下列 v1.x 版本推进至 100% 覆盖（约 115~120 件）。

## v1.x 规划（组件长尾，目标 100% 覆盖）

| 版本 | 内容 | 状态 |
| --- | --- | --- |
| **v1.1** 基础补充 | button-group、label、kbd、visually-hidden；增强：flex→wrap/stack、grid→simple-grid、tag→chip | ✅ 已完成 |
| **v1.2** 日期时间族 | date-picker、time-picker、calendar、countdown、statistic | ✅ 已完成 |
| **v1.3** 表单增强 | upload、transfer、mentions、color-picker、toggle-button、**pin-input**、**dynamic-input**、**dynamic-tags**、**editable**；增强：input→addon、textarea→autosize | ✅ 已完成 |
| **v1.4** 数据增强 | virtual-list、table 固定列/虚拟滚动、tree 虚拟化、image-preview、qrcode、watermark、**ellipsis**；增强：progress→circle | ✅ 已完成 |
| **v1.5** 命令与导航增强 | command（命令面板）、menubar、navigation-menu、toolbar、scroll-area、toggle-group、speed-dial、**toast**、**snackbar**、**backdrop** | ✅ 已完成 |
| **v1.6** 内容与展示长尾 | chart、code、log、marquee、number-animation、gradient-text、equation、aspect-ratio、masonry、comment | ✅ 已完成 |
| **v1.7** 框架级容器长尾 | theme-editor、bottom-navigation、sidebar、**container**（config-provider/app 已前移 v0.11.0） | ✅ 已完成 |
| **v1.8** 收尾 | combobox（可过滤单选组合框，区别于 select/auto-complete 定位）+ 文档站中英双语与完善（英文参考页与 demo 英文化、本地搜索、组件总览、CHANGELOG 页、图标墙、API 表自动化） | ✅ 已完成 |
| **v1.9** SSR/DSD + 发布冲刺 | 第一阶段 ✅：ssr 渲染器 + Node-safe 入口 + 白名单试点。第二阶段 ✅：真水合、闪动治理、数据通道（table/tree/select）、白名单 13 tag、grid 栅格表单（oas-form-item）、CHANGELOG 回填、首载优化（22ms）。第三阶段 ✅：尺寸档位扩展（size 五档 xs~xl，button/tag/switch/space/spin + 非法值回落告警）。第四阶段 ✅：DSD 彻底落地——白名单 123/124 tag（五批全量推进；v1.9 时点数据——当前 177，见 ssr.md）、嵌套组件递归序列化、CDN 单文件 bundle（gzip ~116KB）、ssr.md 摘实验转正。框架集成插件 ✅：`@oas-ui/nuxt`（Nuxt 3 module，isCustomElement + theme 注入 + SSR helper）+ `@oas-ui/next`（RSC OasComponent + OasRegistry 客户端注册引导），SSR 开箱即用。已发布：npm（OIDC Trusted Publishing）+ 文档站上线（自定义域名） | ✅ 已完成 |
| **v1.9.1** | 工程性能（v1.9 PATCH）：e2e 大文件并行化——demo-coverage 10.4min→38s、code 8.3min→45s、visual 6.9min→46s，chromium 全量 ~15min→4.1min（CI 3-shard 每 shard 17min→~5min）；消灭固定等待改自动等待；CI webServer 跳过重复 docs build。另含文档站 GA 统计、GA pageerror 修复、Cloudflare 部署命令修复（全量 `pnpm build`）、dark 断言竞态修复、`OAStour`→`OASTour` 类名规范化 | ✅ 已完成 |
| **v2.0** 能力补齐第一批 | P0：upload 照片墙（picture-card/picture）+ 拖拽 + oas-exceed/oas-preview；date-picker shortcuts/disabled-date/multiple；select 自定义渲染（oas-option-render/oas-tag-render）+ 虚拟滚动；form inline 行内布局；table 行内编辑 + 吸顶行；modal 全屏 + 命令式确认（loading）；card 封面/操作区/hoverable/clickable；badge 缎带 ribbon；avatar 徽标 + fallback；tree 自定义节点 + 目录模式；image 懒加载。P1：transfer 搜索/单向/虚拟滚动；notification 进度条/可滚动；slider 输入联动/自定义滑块/reverse/range；calendar 自定义单元格/月年模式切换；message 分组/更新；tabs 动态增删 + 图标；steps 点状/导航模式；breadcrumb 折叠/省略 | ✅ 已完成 |
| **v2.1** basic 族组件增强 | button 增强（variant 形态/color/wave/auto-insert-space/circle/icon-position/href/plain/target/autofocus/wrap）+ button-group（pill 胶囊/分隔符/嵌套组/拆分按钮）+ icon（spin/rotate/flip/图标库注册/动画预设/duotone）+ floating 箭头（tooltip/popover/dropdown arrow/arrow-point-at-center/auto-adjust-overflow）+ tag-group（标签组：单选/多选选值组）+ tag 增强（预设色板、dot/processing 状态点、avatar 适配、hit/strong/multiline）+ badge 增强（standalone 独立徽标、color 全模式、offset 偏移、status 状态点、size 小尺寸、attention 吸引动画、corner 四角定位、overlap 圆形内收、ribbon-form 形态体系、premium、ribbon-size/direction/anchor）+ table 增强（size 密度档位 small/medium/large，CSS 变量开口可覆盖）+ space 增强（separator 分隔符+自定义插槽、justify 分布、reverse 反向、size 数组、fill/fill-ratio 填满、响应式断点简写 direction/size、行内嵌入 demo）+ **oas-compact**（相邻表单控件贴边合并边框组件：vertical/disabled/block）+ 展示型组件字号继承（11 组件）+ 官网首页 v2（hero oas-table 标志性 demo + 3 场景卡 + HTML 代码速览 + 真实 perf 数据 + CTA 收尾）+ button demo 自定义色 WCAG AA 达标 + **六件深挖收尾**：divider（variant 四线型/inset·middle 缩进/size 三档/strong/6 CSS 变量/vertical 撑满）、link（underline 三态/icon+icon-position/external 自动 target·rel/info 语义色/underline 变量开口）、typography（修饰六布尔/tag 换标签/depth/line-clamp/copy-text/ellipsis-suffix/actions 操作条）、kbd（variant 四形态/size 三档/color 统一协议）、label（error/disabled/colon/tooltip 组合演示/color）、visually-hidden（focusable 焦点显形）+ **code 深挖**（inline 行内代码/word-wrap/trim/size 四档/variant 四形态/color 统一协议）+ **无障碍体系**：感知对比度审计（自实现公式）、-text 达标 token 体系（22 预设/语义）、color 属性统一协议（ui-spec §4.1）、dark 语义色达标（primary/danger 粉彩亮化）、a11y/qa-regression 断言大幅扩充、API 表自动化（api:scan/api:gen，35 条空描述补录）+ **集成反馈批次**（oas-md-ka 真实集成反馈）：slider/input-number 受控写回、modal 视口高度保护、tabs hover 反馈、间距中间档 token、集成 FAQ 页；menubar shortcut/多组 value/kind 未纳入（待排期） | ✅ 已完成 |
| **v2.1.1** | 文档补丁（组件 API 零变更）：8 个发布包 README 中英双语化（单文件 `[中文](#中文) \| [English](#english)` 锚点切换，默认中文在上，顶部与 English 段前各一条切换栏）+ CDN 引用版本号 `@1`→`@2`（随主版本 2.x 解析最新 v2.1.x） | ✅ 已完成 |
| **v2.1.2** | 集成反馈第二批（菜单族）：menubar/menu 多组单选独立勾选（`value` 支持 JSON 对象按组 id 作用域，`type:"group"` 项 value 作组 id）、动作项 `kind="action"`（menuitem 无勾选态、不写回 value、emit 带 kind）、menubar `shortcut` 快捷键（kbd 视觉 + document keydown 自动绑定）、事件 detail 联合类型 api:scan 改进、e2e CI flaky 修复（demo-coverage 探针 upgrade 等待 + 事件缺失自动重试） | ✅ 已完成 |
| **v2.1.3** | Tabs 能力补齐：disabled/size 五档/centered/justified/溢出滚动+箭头/more（滚动+视口外镜像下拉+搜索+点选平滑滚动）/panel-mode(keep/lazy/destroy)/activation/animated/before-change 拦截/editable 重命名/sortable 拖拽/嵌套/slot=label 自定义 + 二次补缺（滚轮滑动/新增滚到可见/+ 按钮固定/更多下拉搜索定位）+ 能力复核补齐（trigger:hover/allow-deactivation/stacked/icon-only/指示线定制/reserve-space 防抖/tab 即链接/hide-content 纯导航/items 数据驱动/scroll-position/PageUp-Down/add-close 图标 slot）+ 下划线 ::after 渲染修复 + 首页页脚 logo/底部空白/版权行间距 | ✅ 已完成 |
| **v2.1.4** | basic 族 12 组件复核补齐（能力补齐）：button（icon-end 双侧/loading 保宽+文本+异步 auto/disabled-focusable/download/rel）+ button-group（spread/variant/round 透传）+ tag（close-icon/close-label/loading 异步关闭/checked-icon）+ badge（bordered 描边/徽标 icon/aria-live 播报/outline/size 三档）+ typography（align/weight/numeric/mark 变量开口）+ ellipsis（direction start/middle）+ link（download/size/loading）+ divider（垂直内容对齐/文字方向/垂直 inset/middle 缩进）+ kbd（语义键名映射）+ label（size/weight）+ space（弹簧占位 demo）+ button 链体积预算上调 | ✅ 已完成 |
| **v2.1.5** | menu/dropdown/contextmenu 能力补齐：menu（checkbox 多选项/danger/href 链接项/max-height/typeahead/mode=inline 就地展开/expanded 受控/accordion 手风琴/水平溢出收纳「···」+ 弹层选中反馈/close-on-select 选中收起策略）+ dropdown（trigger 多选/hover 防抖/placement 12 向/oas-open-change/disabled/hide-on-click/开合动画/close-on-scroll/offset）+ contextmenu（长按触发/show(x,y) 编程式/受控 open/右键别处关闭/close-on-scroll）+ 实测修复（inline hover-click 抵消/flex 并排/role 嵌套 axe 违规/水平浮层裁剪/「···」自收与弹层截断/inline 误收起） | ✅ 已完成 |
| **v2.2.2** | 导航与浮层族 11 组件能力补齐（全量）：tooltip（placement 12 向/trigger 多选/延迟分离/富内容/Esc+describedby/interactive/动画/skip-delay/portal/color 变体/箭头形态）+ popover（hover 触发/width 同宽/初始焦点/关闭按钮/modal 化/碰撞细调）+ hover-card（浮层可悬停立身修复/富内容/箭头/role 修正）+ breadcrumb（icon/图标分隔符/真实链接/折叠可配/项下拉/键盘导航/JSON-LD SEO）+ anchor（滚动容器/落点偏移/嵌套/横向/滚动联动/墨水条/affix/oas-anchor-target）+ back-top（visibility-height 自动显隐/target/插槽/进度环/expand/reverse）+ tour（placement 12 向/滚动重定位/step 级覆盖/hints 信标/不再显示记忆/多页引导）+ command（图标/kbd 标注/loading/外部过滤/hotkey 可配/open-change/嵌套页面/最近使用/虚拟滚动/多选；豁免：内置模糊搜索并入打包勾选特性）+ menubar（checkbox/typeahead/open 受控/click 首开/汉堡收纳/竖排）+ navigation-menu（大面板网格/延迟开合/viewport 动画/indicator/backdrop；disclosure navigation 语义）+ toolbar（toggle/separator/input 新部件/orientation/溢出收纳/is-attached）+ 浮层定位引擎 12 向升级 + 实测修复（toolbar SSR 误判/popover aria-hidden 滞后/back-top 水合竞态） | ✅ 已完成 |
| **v2.2.3** | 导航与浮层族复核批：tooltip/popover 之外 9 件按组件深挖流程复核——tour 7 缺陷修复（keydown 重连/portal 插槽桥接/箭头指向/auto-reposition 实装/aria-modal/过渡对齐）+ 4 能力（gap 双轴/point-at-center/indicators/actions 插槽）；hover-card 滚动跟随默认开 + sticky 三档 + collision-boundary（含坐标系缺陷修复）；command 动画/aria-controls/append-to + keydown 重连修复；breadcrumb 子元素声明式通道试点（oas-breadcrumb-item/separator，双通道架构）+ collapse-click + ellipsis 裁剪修复；anchor oas-click 分离 + resize 重算 + block=nearest；menubar href 真链接 + 溢出收纳「···」（含 SSR 零宽误判三连修，水合漂移 38px 根治）+ indeterminate + start/end 插槽；navigation-menu 箭头跟随 bug 修复 + 碰撞翻转 + 面板内二级子导航 + 营销位插槽；back-top 滚动祖先自动探测 + 拖拽 + tooltip 读屏；toolbar 重连丢失修复 + 镜像 menuitemcheckbox + start/end 插槽 + 溢出收纳防收缩修复；缺陷固化回归 6 条。**实测第二批**：浮层箭头全家族统一 12px + merge 贴角描边三修（popover/hover-card）；tour 5 连修；icons arrow-up/down 方向修复 + generate 原子化；layout/sidebar/sider/table 模板缺陷 9 项（active 受控/drawer-open 观察/sider slot 判据/折叠联动/宽度变量/cell render Node/[hidden]）；select 下拉 fixed 定位逃出 overflow；tabs more offview 语义纠偏（部分滚出计入，空下拉消除）；menubar shortcut 契约（修饰键+键/单键 F1-F12 绑定）；sidebar items.group 分组标题；tabs tab-badge 颜色开口（--oas-tabs-badge-bg/-color + part=badge）；全量 3280 单测 + e2e 969 + 对比度门禁 0 违规 | ✅ 已完成 |
| **v2.2.4** | layout 域深挖批（实测第三批）：**tabs** 右键操作菜单 context-menu（新建/关闭/关闭其他/关闭左侧所有/关闭右侧所有/关闭全部——oas-add/oas-close 契约复用、菜单项中性「新建」宿主可 setLocale 覆盖、menu 模式键盘 roving）+ more 下拉键盘可达（无障碍缺陷）；**sidebar** 能力全量补齐（嵌套子菜单/折叠 tooltip/键盘导航/shortcut/badge/divider/loading 骨架屏/expand-on-hover/variant 三形态/side=right/actions/多 sidebar）+ 内置 resizable 拖拽调宽（rail/resize-min-max/键盘微调/oas-resize）+ hover 零对比修复 + 嵌套子菜单两视觉缺陷修复 + splitter 组合修复；**layout** 视口锁定 viewport 属性（100dvh 锁定、顶栏/底栏固定、侧栏/内容各自独立滚动）+ sider/sidebar 宽度契约（内嵌自动对齐：host-context 填满轨道/卸轨道 padding/折叠跟随）；**其他**：modal 滚动边缘指示、card 无 title 空占位修复、icons generate 并发竞态 + EPERM 重试加固、品牌标识定稿 <(w)> 紧凑版 + favicon 全套、docs 首页分隔光带补齐；工程坑记录（:host(:has()) Chromium scoped CSS 不生效 / ::slotted 特异性层级）；全量 3318 单测 + e2e 1370 + perf:size 六项 PASS | ✅ 已完成 |
| **v2.2.5** | 双通道推广 + sidebar 深挖批：**子元素声明式通道三批 12 组件**（导航系 menu/menubar/navigation-menu/anchor → 浮层族 dropdown/context-menu/command → 布局表单族 sidebar/bottom-navigation/select/toggle-group/toolbar-toggle；items 显式优先/子元素收敛同一路径/MutationObserver；virtual-list 豁免）；**sidebar 深挖批**：hide-toggle/accordion 手风琴/嵌套平滑动画（grid 0fr/1fr+visibility 联动+reduced-motion 降级）/嵌套机制无限级（3 级实证）/图标通道打通 registerIcon 正路+iconColor/--oas-sidebar-bg 背景开口/child-selected 激活后代指示 + 折叠态系列修复（父项死交互/徽标角标/hidden 失效根治/底色粘连/缩进收敛/引导线对比度）；**date-picker 浮层定位引擎**（fixed+computePosition 锚定+placement 12 向+碰撞翻转+range 宽面板，模板右缘被裁修复）；**radius scale 补全五档**（xs 2/xl 14）；**icons +4**（organization/tree/language/translate，translate 两轮字形修正）；**chart** 面积图 gradient 渐变填充 + smooth 曲线末点脱节修复；全量 3419 单测 + e2e 1372 + perf:size 六项 PASS | ✅ 已完成 |
| **v2.2.6** | sidebar 内置图标配 iconColor 生效修复（path 的 currentColor 替换）+ 图标着色 demo 补内置图标场景；全量 3423 单测 + e2e 1372 + perf:size 六项 PASS | ✅ 已完成 |
| **v2.2.7** | table 组件能力补齐（列显隐/列拖拽重排/列宽/多列排序/序号列/省略号/多级表头/内置分页/列过滤/合并单元格/子元素声明式声明列/单元格模板/自定义列头/编辑校验）+ core 增 ReactiveController 注入协议 + tabs 纵向 nav 底线修复 + table 列拖拽精确化/过滤触发器 focus-visible 修复；全量 3471 单测 + perf:size/perf:bench PASS + table 页 a11y/dark/visual/console/smoke 全 PASS | ✅ 已完成 |
| **v2.2.8** | form 图标 + oas-form collectFields 覆盖常用控件 + oas-layout side 属性（左/右/顶菜单）+ core escapeHtml/escapeText/escapeAttr 工具 + 统一 HTML 转义（5 组件）+ table 行点击忽略交互控件（内嵌 popconfirm 原生自驱动）+ popconfirm detail.source + avatar text 属性契约；全量 3482 单测 + typecheck/build/api:check 全绿 | ✅ 已完成 |
| **v2.2.9** | 布局组能力补齐三批（排布四原语：grid 行列距分离/断点/order/对齐/自宽列 + flex 补档/填满/断点 + container 流体/突破；交互容器：splitter 垂直/折叠/复位/延迟/手柄/像素/多面板 + scroll-area 编程滚动/阴影/贴底/到底/RTL；展示容器：masonry 响应式列数/行列距/fresh/column 指定列 + aspect-ratio 预定义 token/number）+ masonry items 数据驱动 + table summary-scope 合计范围（含聚合性能记忆化）+ docs 分组重构/首访语言适配/grid demo 色块梯度；修复 grid 单值 gap 被长hand清空（真实浏览器 CSSOM 顺序敏感）+ e2e 基建 locale 锁定与 demo-coverage 补全；全量 3589 单测 + e2e 1378 + typecheck/build/api:check 全绿 | ✅ 已完成 |
| **v2.3.0** | 框架级容器能力补齐：config-provider 四通道（config 组件级默认配置/direction RTL/z-index 起始值层序保持/disabled 全局禁用+双侧豁免）+ oas-app message/notification 全局配置与宿主注册栈式 + theme-editor 五件（颜色函数双通道/importJson+exportCss/preset 预设/数字滑块/折叠搜索）+ modal 命令式确认框（confirm/语义变体/异步 onOk 加载态/挂 app 容器）+ table 行内编辑退出修复；全量 3677 单测 + e2e 1380 + 对比度审计 0 不达标 + typecheck/build/api:check 全绿 | ✅ 已完成 |
| **v2.3.1** | table 可编辑单元格可感知线索（hover 淡底色+cursor: text/铅笔图标 hover 显现/title 双击提示，sticky 不透底、编辑退出图标重挂，保持双击护文本选中）；全量 3682 单测 + e2e 1382 + typecheck/build/api:check 全绿 | ✅ 已完成 |
| **v2.3.2** | 导航组七组件深挖收口 + **oas-stepper 步骤面板一体机**（新组件）：双组件同构 tabs 模式——oas-stepper（步骤头：steps/current 双向/linear 禁跳/clickable 默认 true/direction horizontal·vertical/size 五档）+ oas-stepper-panel（value 关联序号，仅 current 匹配可见，内容走默认插槽）；oas-change{index} 跳步事件（bubbles+composed）；键盘/ARIA：tablist+tab 语义、roving tabindex 左右/上下+Home/End、Enter/Space 激活（linear 禁跳）、tabpanel+aria-labelledby 关联；SSR template/hydrate 双路径（DSD 白名单后续批次）；demo 中英双版（基础/线性禁跳/竖向/面板联动/自定义步骤内容插槽） | ✅ 已完成 |
| **v2.4.0** | **源码目录统一到文档站语义七组**（breaking：floating 拆空归位 navigation/feedback/layout/framework、layout 6 件归 navigation、data 2 件归 layout，ESM 旧路径直接 breaking 不保留别名，exports 收敛四键）+ **CDN 族包多入口**（七族 IIFE 产物 dist/cdn/<族>.js 族包自包含 + cdn.js 全量保留，≤2 族引族包/≥3 族引全量）+ **title 双轨**（title 吸收 14 组件消除原生 tooltip + slot=title 富内容通道，ui-spec 吸收约定成文）+ **15 组件能力增强**（alert/notification/message/toast/drawer/snackbar/popconfirm/backdrop/spin/loading-bar/popover/tooltip/modal 三期/color-picker 两期）+ qa-regression 拆 55 spec（巨石串行→文件级并行）+ E2E_PORT 端口覆盖；修复：popconfirm 打开焦点从未生效 + demo-coverage wait 步从未执行（欠账清零 33→0）；全量 4970 单测 + e2e 1612 + typecheck/build/api:check/trace 全绿 | ✅ 已完成 |
| **v2.4.1** | **组件内能力子包（按需打包第三层 L3）**：table/edit、tabs/manager、modal/prompt、popover/contextmenu、color-picker/designer 五子包（import 即注册、顺序随意）+ **能力注册表晚加入订阅**（时序竞态全场景自愈）+ **反馈/基础/布局组能力收尾**（progress 14 项并集 / skeleton 重构 + 新子组件 oas-skeleton-item 七形态 / empty 七项 / result 403·404·500+状态图标真 SVG 化 / tag icon-end / grid columns 断点简写 + min-child-width / FAQ 组合模式章节）；修复：table 真实双击进行内编辑不生效（dblclick 不派发实锤，改手工判定委托）+ 进/出编辑列宽行高跳变（占位保贡献+绝对定位+同槽叠放零跳变）+ progress SSR 空属性噪声 + predev 拓扑序；全量 5142 单测 + e2e 1616 + typecheck/build/api:check/trace 全绿 | ✅ 已完成 |
| **v2.5.0** | **数据组+表单组能力收口 + prefix 冲突根治**：表单组——date-picker 全形态补齐（quarter/datetimerange/monthrange/yearrange/week）+ dynamic-tags 编辑/validate + editable icon/dblclick + calendar 键盘扩展+decade 快速跳年+min/max 翻页边界；mentions 全量（trigger 多触发符/oas-search/整段删除 whole/type=input 单行/IME 守卫/中文紧贴触发）。数据组——tree 节点重命名+motion 过渡；list 分组吸顶+行交互；virtual-list 动态行高；watermark 转 canvas 引擎+grayscale 灰阶+fullscreen 全屏+tile 自适应+空容器兜底；log 搜索过滤；gradient-text 描边；carousel 卡片模式+显式暂停钮；countdown 正计时；ellipsis 多行省略+suffix 保留+点文本展开；card selectable 可选中卡；image-group 图集容器（新组件）+image 自定义工具栏。**prefix/suffix→prefix-text/suffix-text 改名**（DOM 内建只读 prefix 与 Vue property 赋值冲突根治，纯 HTML 遗留别名保留）。**L3 子路径语义修正（回归根治）**：v2.4.1 能力子包拆出后子路径入口变 core-only、既有子路径消费者能力静默失效——tabs/table/modal/color-picker/popover 五组件主路径恢复默认带能力、新增各组件 `/core` 纯核路径作显式瘦身 opt-in、dev 告警文案翻转，每组件入口语义测试对（主路径激活 / 纯核静默+告警）。修复：list 选中 hover 不可读、watermark 空宿主塌缩、image trapFocus Tab 逃逸、select 字段映射 demo 时序。全量 6731 单测 + typecheck/build/api:check/trace/perf:size（预算重定档）/perf:bench 全绿 + e2e 全绿 | ✅ 已完成 |
| **v2.5.1** | **移动端专项（bottom-sheet 浮层协议 + 触摸/触屏适配）**：**oas-bottom-sheet 底部抽屉承载件**（新组件，feedback 族；backdrop/drag handle/Esc 关闭 + safe-area-inset-bottom + 焦点陷阱 + max-height + open 受控 + oas-close{reason} + passive 透传保 SSR/客户端结构一致）+ **select/date-picker/cascader/tree-select/time-picker/combobox 移动形态接入**（coarse pointer 或 <768px 自动把下拉切底部抽屉，PC 不变）+ 触摸目标 ≥44px（--oas-touch-target-min + pointer:coarse）+ tooltip/hover-card/popover/dropdown 触屏 tap 切换 + switch 块级整行热区。修复：bottom-sheet 族归属（overlay/→feedback/）+ tree-select 受控 open demo 默认收起。**P4 浮层视口适配**：新增共享 `getViewport()`——碰撞边界优先 visualViewport（软键盘/浏览器工具栏/捏合缩放），回退 innerWidth/innerHeight；17 处浮层边界构造统一消费 + popover constrainMaxHeight 同步。全量 6879 单测（第二批硬伤+缺口收口：upload 触屏操作可达 / transfer 窄屏堆叠+按钮排序 / stepper 窄屏滚动 / tag×+button 触控目标 / 全库浮层选项触控抬升 / 横幅 vw 保护 / popconfirm 触屏降级 / transfer·dynamic-tags·table DnD 触屏替代 / navigation-menu 顶级收纳 / image pinch 双指缩放 / 4 处视觉实抓缺陷修复）+ typecheck/build/api:check/trace 全绿 + e2e（移动仿真 qa + 全量 docs-site：smoke/dark/code/visual/console-sweep/vue-prop-hijack/a11y/interaction）全绿 + **bottom-navigation 胶囊形态（pill）**：`pill` 布尔让整条栏呈浮动胶囊——`tablist` 全圆角（`--oas-radius-full` 开口）+ 四周描边（替代通栏顶边分隔线）+ 轻投影；宿主左右让出留白、`fixed` 下再加底部留白四边悬浮；留白/投影走 `--oas-bottom-navigation-pill-inset` / `--oas-bottom-navigation-pill-shadow` 变量开口；默认关闭（零破坏），语义/受控/键盘契约不变 | ✅ 已完成 |
| **v2.5.2** | **国际化扩充（多语言 + 按需加载 + RTL 公共机制）**：内置语言包由 2 种扩到 10 种——`zh-CN`（默认）/ `en` / `ja` / `ko` / `de` / `fr` / `es` / `pt` / `ru` / `ar`（RTL），每包与 `zh-CN` key 全集一致（completeness 测试兜底）；主入口仅带 `zh-CN`，其余为独立子路径（tree-shakable）并提供 `loadLocale(name)` 动态 `import()` 按需加载；`Locale.dir` + `getDirection()` + `resolveDirection()`（config-provider > 祖先 `dir` > `document.dir` > locale）+ `computePosition(direction)` 组成 RTL 公共机制（select / combobox / auto-complete / tree-select / date-picker / time-picker / mentions 的 start/end 对齐镜像）；`getWeekStart` 由写死改为 locale 感知（查表 + `Intl.Locale` 回退）。日期/数字沿用原生 `Intl`，新增语言无需额外翻译。**边界**：其余组件纯 CSS 逻辑属性（硬编码 left/right/padding/text-align/transform）的 RTL 审计另开专项 | ✅ 已完成 |
| **v2.5.3** | **RTL 逻辑方向化：全组件铺开（承接 v2.5.2 边界）**：浮层定位接线补全（avatar-group/table/popconfirm/popover/tooltip/color-picker/cascader/dropdown/tour 统一传 direction）+ hover-card 自研定位镜像 + menu 级联子菜单逻辑 inset/翻转 isRtl + 全库物理 CSS 逻辑属性改造（margin/padding/border/text-align → inline/block 逻辑值）+ 方向敏感行为镜像（switch knob/slider 滑选/rate 半星/segmented·toggle-group·radio-group·dynamic-tags·tabs·toolbar·navigation-menu 方向键/menubar 汉堡与级联/steps 序号与 arrow 形态/sidebar 折叠与拖拽/splitter 拖拽 delta）+ 代码与公式内容 LTR 锁定 + dir 观察重判定（10 组件 observedAttributes）+ 方向判定收敛 shared/direction 单源；显式物理 API（badge corner/float-button/drawer·timeline·sidebar side 等）保留。全量 6968 单测 + typecheck/build/api:check/trace 全绿 | ✅ 已完成 |
| **v2.5.4** | **导航组件批次**：**oas-app-bar 应用栏**（新组件，navigation 族——标题属性/slot 双通道 + leading 汉堡钮 `oas-menu-toggle` + `slot="actions"` 操作区 + 超宽 overflow「···」收纳 + `hide-on-scroll` 滚动折叠 + `slot="extended"` 扩展区 + `position` 四形态 + `elevated` 投影；RTL 逻辑属性 + coarse 触控 44px + role=banner + SSR/DSD 双路径 + i18n `appBar.*` 4 键 10 语言）+ **oas-float-button 家族扩展**（single/group/menu 三模式 + 受控 `expanded`/`oas-expand-change` + `trigger` 三种 + `expand-direction` 四向 RTL 镜像 + 链接化 + 徽标 99+ 封顶）+ **RTL 第二批**（6 组件方向键镜像 + carousel 轨道/箭头逻辑化 + scroll-area 收敛方向单源 + 浮层面板物理 CSS 逻辑化收口 + 物理方向 CSS 约定守卫白名单化） + **API 规范统一**（size 词表互认 / closed→after-close·exceed→exceed-limit 兼容双发 / 阴影三档 token）+ **qa-regression 补位 10 组件**（41 用例）+ 修复 speed-dial 展开自动聚焦失效 + stepper 连接线 RTL 镜像缺失 + translator 广播隔离；修复 float-button `trigger="manual"` 完全受控语义 + demo-coverage 探针精化（shadow 主钮 `part=btn` 精确定位）+ release:check 版本一致性硬校验 + perf 天花板重定档  **oas-editable 原地编辑**（无缝输入框 + 镜像宽度自适应 + 展示态迟到模板填充；修「[hidden] 规则缺失致非原地」与「空模板不渲染」两处模型缺失）+ **API 表工具链**（CSS 变量出口收割入表 + 插槽收割扩展（light-DOM 标记式/代码式）+ API 段统一版式与按需「说明」列 + 补齐 68+ 条插槽说明）+ carousel 卡片模式 RTL P0×2 修复 + table 死 token 改主题化 color-mix + 感知质量（CSS 变量引用守卫 + a11y 自动收集全页）+ snackbar 阴影入 token + markdownlint/stats 收口 | ✅ 已完成 |
| **v2.5.5** | **组件笔误修复 + 文档示例对齐 + 工程门禁收口**：**oas-select chevron 图标笔误**（内联 V 形 path 多一段回折线，自 v2.5.1 起带病发布；几何长度 21.31 vs 规范 11.31）+ **源码级守卫**（全组件 `class=chevron` 的 path 对齐 icons 的 `chevron-down`，补上 visual.spec 只截图不比对的门禁缺口）；**oas-button-group `pill` 端部改由组容器整形**（`radius-full` + `overflow: clip`，端弧按较短边夹紧，纵向端部才是半圆）+ 纵向端钮外侧留白收口 `space-4`；**文档站语言适配两处回环**（首访适配脚本与 lang watcher 互踢致 zh 浏览器整页打开 `/en/` 无限跳转；`/en/` 改显式路径优先、不再按浏览器语言回弹）；**radio/checkbox 自定义指示器示例重做**（dev 下内联 `<template slot>` 内容被 Vue 吞空、SVG 表现属性里的 `var()` 跨引擎脆弱、`mask` 剪影兼容问题 → 直接元素通道 + `currentColor` + `::part()`）；README 补官方示例模板站链接；工程：CI 门禁收口（`stats:check` 前置 `perf:size` + tooltip 几何改静止态测量，容差不变）、`perf:size`/`perf:bench` 默认只测不写、`release-check` 适配层提醒、pre-commit 增 stats 门禁。全量 7103 单测 + e2e 2111 passed + typecheck/build/api:check/stats:check/lint:md/perf:size 全绿 | ✅ 已完成 |
| **v2.5.6** | **无障碍一致性 + 二维码美化 + 原生表单集成（form-associated）+ marquee/SSR/sidebar 修复**：感知对比度门禁（117 页双主题逐文本节点实测打分，<60 零容忍 + 自检，axe 存量 ratchet）+ 设计级 a11y 冲突收口（card/list 去缺省交互角色、splitter 折叠钮移出 separator、progress 内嵌文字、qrcode role=img 归位）+ 存量对比度债务清偿（浅底文字改主题 `-text` 文字安全档，档值改 OKLCH 规则推导 + 守卫）；**qrcode 美化**（dot-shape / corner-shape / gradient / icon-hide-dots，渲染拆纯函数层并与 download 共用核心）；**form-associated**（core OASFormElement 基类 + 15 表单组件：label for 原生关联 + 命名转发、FormData 多形态收集、reset 基线统一、fieldset 防自锁、required 校验链 i18n ×10）；**marquee / SSR 构建环 / sidebar 修复**（marquee 循环接缝三连修、ui↔ssr 构建环断开、pnpm 12.5.1 等依赖升级、sidebar 抽屉开合方法公开 + ui-spec 命令式开合约定、[hidden] 兜底、perf 预算重定档） | ✅ 已完成 |
| **v2.5.7** | **qrcode 形状化体积压缩**：rounded/dots 数据区由逐模块 `<use>` 改「合并路径 + 1×1 `userSpaceOnUse` pattern 平铺」——逐像素等价（visual 基线零漂移），体积回落 square 量级（145×145 实测 ~88.3 KB vs 旧 ~323.8 KB）；**渐变 × 形状化修复**：形状化下 gradient 转 userSpaceOnUse 跨整码连续（原 pattern 内逐模块退化），square 渲染零变化；**RTL 全量视觉审计两轮**：静态 117 页双跑几何 sweep（`scripts/e2e/rtl-audit.mjs`，解析期注入 dir + 壳层中性化）117/117 全净 + 交互态 20 浮层打开态——实抓修复 7 处（pagination 箭头镜像 / scroll-area thumb 起点锚定 / theme-editor 色值 LTR 隔离 / upload trigger 模板通道 / typography actions-position=start 失效 / speed-dial 收起态幽灵横向滚动 / time-picker 弹层内容撑宽后 end 对齐右溢）+ 浮层定位引擎零尺寸弹层不翻转（翻转曾抵消 RTL 镜像）；**`[hidden]` 兜底全量收口**：CDN 全量实证 66 组件失效（2.5.6 只收 8 处），79 文件全量补规则 + grid 内联 display / anchor-target 边角 + style-conventions 守卫固化，sweep 复验归零；**stepper 进 DSD 白名单**（v2.3.2 遗留补位）：whitelist +127→129 tag、快照直出 + 真水合 + 面板联动交互 e2e 固化，docs ssr.md 白名单同步；**oas-swatch + oas-swatch-group 新组件**（色板独立件：color/size/shape/nothing/mixed/selected/label + 选择组单选 radiogroup/多选 checkbox + roving 键盘 RTL 镜像 + 组禁用 data-group-disabled 通道，i18n ×10）；**oas-button compound 双行变体**（slot="description" 副文本行 → data-compound 切双行布局，高度自适应不锁尺寸档）；**oas-sidebar 折叠态树形子菜单 flyout**（点击/hover 开合 + 定位引擎 inline-end 锚定 RTL 镜像 + 嵌套内联展开 + Esc/外部点击/单开互斥；父项点击不再派发父项 select——契约变更）；**oas-tabs 两件**（标签级右键原生事件 oas-tab-contextmenu（可取消，preventDefault 全抑止内建与浏览器菜单；Menu/Shift+F10 键盘路径）+ oas-tab-panel title 悬停提示透传（吸收 pattern 进按钮原生 tooltip，宿主改写跟随））；**能力缺口 P1 立项批 29 项**（表单体系：form disabled/scroll-to-first-error/Rule.validator/validate-trigger/initial-values/oas-values-change + checkbox true-value/false-value + select label + button 原生表单提交属性组；输入一致性：input autofocus/autocomplete/loading/inputmode + input-number focus/blur/input 事件组；弹层：modal z-index + drawer height/oas-cancel + auto-complete variant/focus/blur + cascader loading/field-names/focus/blur；数据导航：select variant + table show-header + tabs actions 插槽 + tree oas-expand/拖拽事件组 + calendar range + carousel draggable + menu open-on-hover）；**oas-divider 线型扩展**（double-dashed/double-dotted 双线变体 + 类映射/双层渐变/加高容器回归）；**能力缺口 D 类立项批 27 条**（oas-highlight 新组件（文本命中高亮）+ code 行高亮/diff/折叠 + auto-complete/cascader 虚拟滚动 + date/time-picker 时区 + input mask + table 导出/键盘网格导航/行拖拽 + form-list 嵌套表单 + menu 搜索/shortcut + tree 全选 + list/carousel/splitter/progress/masonry/modal/marquee/color-picker/slider/upload-crop 长尾——D11 chart 雷达图按「chart 不深挖」既定决定排除）；**工程**：vitest 关闭隔离尝试回退（isolate 真关击穿 18 条模块态用例，已回退默认并立档）、文档站 code bidi 隔离、vision.md 复盘归档；**能力缺口 P2 立项批 31 组/38 条**（长尾增强：原生属性透传补齐（input minlength/pattern/spellcheck、image width/height/referrerpolicy、avatar srcset）+ 插槽开口（button loading-icon、calendar header、select suffix-icon/clear-icon/suffix/prefix、date-picker suffix-icon/prefix-icon、input clear-icon、cascader option/suffix-icon、table filter-icon、tree-select suffix-icon）+ 尺寸档位补齐（steps/timeline/tree/text/dropdown size 族）+ 表单体系长尾（form size/colon/help/status-icon/validate-messages、radio-group required）+ 数据组件增强（table table-layout/hover/indent-size/row-expandable/max-height/单元格事件、tree block-node/selectable、transfer pagination/oas-scroll、descriptions items 通道）+ 弹层长尾（drawer no-mask、affix/modal 层级开口、auto-complete/cascader placement、date-picker separator/default-time、time-picker hide-disabled-options/label）+ 事件通道补齐（upload oas-progress、select oas-create、tabs tabindex）——语义覆盖为准，命名一律走本库惯例） | ✅ 已完成 |
| **v2.5.8** | **table 字段类型系统 + 分组视图 + kanban + 单元格性能专项**（多维表格类场景评估立项，2026-09-28）：列 `type` 十种内建字段（badge/进度/星级/货币等展示渲染 + 复用 editComponent 编辑通道）+ `group-by` 分节折叠视图 + **oas-kanban 看板**（新组件 data 族：声明式列/卡片 + 拖拽换列 + 触屏按钮降级）+ `cell-tooltip` 单例浮层与内存回归基线 | ✅ 已完成 |
| **v2.5.8** | **编辑器完成度 + kanban 二期 + core 重连架构 + 文档批**（评估立项续批）：table 浮层编辑器通道（select/date-picker 挂载 + 浮层交互不误提交 + Esc 双层级）+ multi-select 编辑器换多选组件 + kanban 列重排/WIP 限制/卡片多选/泳道 + core 断开重连重绑统一语义（table/kanban 先行接线）+ 表单视图 recipe 与 i18n 自定义语言包指南 | ✅ 已完成 |
| **v2.5.8** | **demands 修复 + onReconnect 受益者接线 + kanban RTL/键盘长尾 + token 烧债**：swatch-group 首帧时序防护（白板子项判空 + microtask 重试）+ form 两段式提交双通道回归；oas-affix/carousel 接 onReconnect（carousel 匿名监听全类字段化）+ filter panel 监听生命周期化；kanban RTL 逻辑方向化（落点/指示线/键盘/按钮全镜像）+ 键盘多选 Space 与 Alt 方向键移动；--oas-color-text-secondary-strong 安全档（kanban 页违规归零、table 8→2、totals 276→265） | ✅ 已完成 |
| **v2.5.8** | **全仓监听复核 + 画册/日历 recipe**：51 文件 document/window 监听重连甄别台账（A 打开态/B 自愈/C 常驻/D 一次性）+ C 类 8 组件接 onReconnect + 漏挂系列补齐（sidebar mq / date-picker·time-picker watchMobileSheetMode / menubar mobileMq / navigation-menu·tabs observer）；badge 默认色对换 secondary-strong（table 违规清零）；画册（分组卡片墙）+ 日历（cell-render 铺格）recipe 中英 | ✅ 已完成 |
| **v2.5.8** | **宿主属性撞名遮蔽 + 文档批修复 + 宿主/CDN 验证**：`prefix`/`suffix`/`blur`/`mentions` 遮蔽只读 DOM 访问器/方法（`Object.defineProperty` 原型遮蔽 + 映射规范属性，恢复 715e20b8 误删的 property 通道，React/Vue/HTML 全通道可用）+ 撞名守卫 ratchet + property 通道回归；recipes 三个 demo 修复（内联 script setup 落 DemoBlock 槽内不执行 → 页级脚本 + 修正 API 契约）+ i18n/faq 文档修正 + guide 页纳入 console-sweep；React 宿主 prefix 崩溃根治 + playground smoke + CDN kanban 一致性 + a11y carousel autoplay flaky 修复 | ✅ 已完成 |
| **v2.5.9** | **表单读值通道 + 默认校验时机根治**：oas-input 及「字符串输入系」（textarea / input-number / auto-complete / mentions / combobox）公开 `value` property（get/set，对齐原生 `input.value`：读 getFormValue 语义当前值、写受控属性并即时回写内部控件、不派发事件）+ oas-form 默认 `validate-trigger` 由 `change` 改 `input`（边输入边校验，错误在点击提交前即结算，根治 `oas-modal` 包裹内两段式提交被错误文案布局位移吞点击；`change`/`blur` 档保留 + 已出错字段输入实时复校）+ 两段式回归改真实 `oas-modal` + 真实指针点击 + 字段级异步校验 vs 提交跨路径竞态修复（提交/reset 作废在途字段级异步校验，`fieldValidateSeq.clear()`） | ✅ 已完成 |
| **v2.5.9** | **主题皮肤预设 + 默认视觉精修**：`@oas-ui/theme/skins.css` 6 套品牌色皮肤（`data-skin` 叠加 `data-theme`、仅覆盖主色、派生档自动跟随、opt-in 无副作用）+ 默认阴影改现代分层投影（default 更好看） | ✅ 已完成 |
| **v2.5.9** | **oas-calendar `events` 排期条目通道**：声明式 `[{date,title?,color?}]` → 格内圆点 / `+N` 徽标 + 当日行内条目浮层（`oas-cell-render` 保留兜底；不含跨日/拖拽/周视图——Scheduler 另行立项） | ✅ 已完成 |
| **v2.5.9** | **oas-scheduler 日程调度组件（L3 能力子包，四期）**：P0 月视图 + events CRUD（芯片/+N + `oas-event-click`/`oas-day-click`/`oas-events-change`）；P1 周/日视图 + 拖拽移动/缩放；P2 重复规则（RRULE 子集）+ 提醒；P3 时区 + 日程视图 | ✅ 已完成 |
| **v2.5.9** | **移动原生形态批**（2026-10-04 立项：桌面能力偏重，移动原生交互 5 项真缺口）：**oas-notice-bar**（通告栏：marquee 引擎复用 + 图标/可关闭/action）+ **oas-index-bar**（索引栏：字母侧栏点/拖跳转 + scrollspy 联动）+ **oas-pull-refresh**（下拉刷新：手势/滚动协调 + 阻力曲线 + 状态机 i18n）+ **oas-swipe-cell**（滑动操作：横滑露按钮 + 吸附开合 + 单开互斥 + 键盘可达）+ **oas-picker**（滚轮选择器：scroll-snap 惯性轮 + 多列联动 + listbox 语义 + form-associated） | ✅ 已完成 |
| **v2.5.9** | **液态玻璃材质层**（2026-10-04 立项）：`glass.css` 玻璃皮肤包（surface token 半透明明暗双档 + border/radius/shadow 材质档，opt-in 独立文件）+ `--oas-glass-blur`/`--oas-glass-ring` 全局材质效果变量（默认零影响；立项时曾拟名 specular，实现定为 ring）+ surface 组件统一接线扫面（约 20-30 件，含移动原生批新组件）+ 感知对比度实测门禁（代表性背景 <60 零容忍）；边界：折射动态效果不做、行级/长列表不上 blur | ✅ 已完成 |
| **v2.6.0**（2026-10-07） | **玻璃边缘折射 v1**（承接液态玻璃批如实口径，范围纪律=Apple 定义域：data-URI 自包含边缘环带置换滤镜（中间恒不变形；shadow DOM 内 `url(#id)` 跨树不可解析，故用内联）+ 9 组件消费（button/switch/slider/app-bar/bottom-navigation/message/toast/snackbar/notification，缺省回落 none 零副作用）+ 状态例外（button 组合书写/三类禁用守卫/app-bar 弹层自动关）+ 引擎边界如实（Chromium 生效、Firefox 无感降级）+ 画廊 controls 展示；内容面板与动态流动感不进本批） | ✅ 已完成 |
| **v2.6.0**（2026-10-07） | **oas-gantt 甘特图组件**（新组件，data 族；项目排期语义与 scheduler 约会语义互补）：行树 WBS（摘要条 = 子级并集 + 折叠展开集合）+ 任务条/里程碑/摘要条三形态 + 进度；依赖连线 FS/SS/FF/SF（SVG 单画布）；时间刻度六档双层表头（列宽压窄时辅刻度按 N 抽稀，防日号堆叠）+ 拖拽吸附；拖拽三件套（改期/拉伸/进度，pointerup 收口 + Esc 取消 + 键盘改期）；只读三级 + 任务级禁用；今日线/周末/假日底色；行虚拟滚动 + scrollToTask/updateTask 方法；扁平 parent 数据契约（children 拍平兼容）+ i18n ×10 | ✅ 已完成 |
| **v2.6.0**（2026-10-07） | **oas-barcode 一维条码（data 族新组件）**：第一期 6 码制——CODE128（auto A/B/C 子集自动切换）/ EAN-13 / EAN-8 / UPC-A / CODE39 / ITF-14，编码器纯函数层零依赖原创实现（GS1 mod10 校验位自动补算与合法性校验）；非法输入三类（charset/length/checksum）错误占位 + `oas-invalid` 事件接管；可扫性内建（margin 静区下限护栏 + warn 一次、bar-width clamp、EAN/UPC 护条延伸、默认深条白底 dark 可扫）；HRI 人读文字（display-value/text-position/font-size/text-margin）；SVG-only 输出 + role=img + download() 离屏 4× 栅格化；宽度由内容决定（不设 size/width）；i18n ×10 + qa-regression 固化。后续期边界：force A/B/C、GS1-128、UPC-E、MSI/Codabar、EAN addon、bearer bar | ✅ 已完成 |
| **v2.6.0**（2026-10-07） | **chart 图型扩展**（场景缺口 D11 随 BI 议题翻盘立项，2026-10-06；只补四类不做全面深挖）：`type` 新值 `radar`（labels 即维度 + `options.max` 全局量程 + `radarShape` polygon/circle 网格 + 顶点 title/图例复用）与 `polar-area`（等角扇区 + 半径编码值 + 同心参考圈，tooltip 原始数值非占比）+ **combo 系列级混排**（不设 type 值：`series[].type` bar/line/area 覆盖 + band 中心对齐 + bar→area→line 固定层序）+ **双轴**（`options.yAxis` 数组 + `series.yAxisIndex` 归属 + **alignTicks 主轴档数锚定**刻度对齐 + 右轴渲染/轴名/padR 扩展）；i18n ×10 + qa-regression 四图型/RTL 固化 + 文档 zh/en | ✅ 已完成 |
| **v2.6.1** | **液态玻璃动态流动感 v1**（承接玻璃批：静态近似 v2.5.9 + 边缘折射 v2.6.0 之后补「随交互变形」第一层）：指针跟随镜面高光（@oas-ui/theme/glass-fluid.js 运行时——单文档 pointermove + composedPath 命中 + rAF 合批 + 元素本地归一坐标变量；**高光样式表由运行时按注册表经 adoptedStyleSheets 注入对应 shadow 根，组件源码零玻璃规则体/零标记**，高光层 `isolation`+负 z-index 落在文字之下不冲淡标签）+ 按压收紧（纯 CSS 高光/阴影，不动 transform 防与 wave/拖拽语义冲突）+ 9 控件域消费（button/switch/slider/app-bar/bottom-navigation/message/toast/snackbar/notification）；**实心语义色/自定义色按钮 hover 有高光、按压走边缘内描边（不提亮，守白字对比度）**，对比度门禁玻璃面 hover ≥60 / 按压 ≥45、实心按钮 hover ≥45 / 基线 ≥60；reduced-motion / 粗指针 / HC 不启用，无 data-glass 零监听；内容面板与背景响应式实时高光不进本批 | ✅ 已完成 |
| **v2.6.2** | **玻璃静态边缘折射移除（跨浏览器一致性）**：Chromium 执行 / Firefox 忽略 data-URI SVG 位移滤镜，导致同组件轮廓锯齿与视觉尺寸分叉；移除 9 个控件上的静态折射与 `--oas-glass-refraction`，保留半透明、backdrop 模糊、折光边、阴影和指针动态高光；API/文档同步，回归锁住“控件不消费位移滤镜” | ✅ 已完成 |
| **待办** | **可选高级玻璃包（glass-pro，条件立项）**：WebGL2/WebGPU 采样可控背景（video/canvas/image）实现真实透镜/色散/环境高光；不采样任意 DOM，需动态加载、WebGPU→WebGL2→Frosted→实心四档降级、低端机 60fps 验收；现在不建包，等真实媒体背景场景再立项 | ⏳ 待定 |
| **v2.6.1** | **oas-float-button group 自渲染子钮**（`actions` 通道——group 复用 menu 的 actions JSON 在 shadow 内自渲染圆形子钮，根治宿主页 CSS 经 ::slotted 覆盖子钮视觉的缺陷；href 链接化 + rel 补全、label 气泡纯 CSS 显隐、oas-select 复用、键盘容器委托 + 焦点保持；slot="action" 保留为自定义子钮通道（宿主自填元素/组件/框架响应式内容，非废弃）、与 actions 二选一、并存以 actions 为准；子钮阴影 sm→md 两路同步） | ✅ 已完成 |
| **v2.6.1** | **oas-knob 旋钮组件**（新组件，form 族；参数密集面板：音频/工业/3D）：三档手势 interaction（cursor 圆周方位角增量 / axis 线性拖拽 / auto 前几像素解析一次锁定）+ 相对手势（按下不写值/无移动零操作/主指针独占）+ Shift 精调 + 双击/Ctrl 复位（default-value 缺省回落 min）+ 值弧与双极零位（include-arc + start-point）+ indicator line/dot + start-angle/end-angle 扫角 + show-value/unit/format/formatValue 三通道 + wheel 滚轮（默认关）+ 键盘全键位 + role=slider ARIA + reverse/RTL 镜像 + size 三档 + 取消回滚 + SSR 双路径 + i18n ×10 | ✅ 已完成 |
| **v2.6.1** | **conversation 会话组件族首批五件**（新族目录 conversation/，与 oas-comment 并存不合并）：oas-bubble 气泡表面（align/variant 六变体/loading 打字指示）+ oas-attachment 附件行（状态机五态/进度/缩略图/内置操作钮/href 触发器）+ oas-message-scroller 会话滚动容器（AI 式 auto-scroll 底部跟随 / IM 式 pin-to-bottom 钉底 / 跳底按钮 / scrollToEnd·scrollToStart·scrollToMessage / near-bottom 检测 / prepend 保位（首节点位移精确结算 + 异步资源保位锚 message-id 重查）/ 首屏防跳 data-pending-scroll / default-position start·end·last-anchor / 轮次锚定 turn-anchor + prev-peek / role=log ARIA；可见性追踪（后续已实现 track-visible））+ oas-marker 会话标记（三变体/icon 槽/分隔线语义纪律）+ oas-message-row 消息行（四插槽/align 双向/status 五态/grouped 聚拢/头像底对齐）；i18n ×10 + RTL 逻辑属性 + 暗色 token + DSD 可水合 | ✅ 已完成 |
| **v2.6.1** | **oas-questionnaire 多步问答组件（新，form 族）**：步骤驱动的表单流程编排层——每步面板内一个 `<oas-form>` 零侵入复用校验内核；单步门控（next 未过不放行 + `oas-step-validate`，prev 不校验）/ 可选步跳过（跳过步退出参与步集合，重新进入恢复）/ `oas-before-change` 宿主自定跳转（含分支挂点）/ 进度自渲染（「第 n / m 步」+ `role=progressbar`）/ 面板常驻不卸载（回退值保留）/ 提交重校全部参与步 + `oas-submit` 跨步汇总（取值=校验=参与步：hidden / 已跳过不计；需全量可读内部 form） / 方法 next·prev·goto·validate·submit·getValues·reset / current 受控 / hidden 步出流程 / 键盘 ARIA（aria-current + aria-live + progressbar）/ RTL 逻辑属性 / i18n ×10 + **oas-form 公开 `validate()`**（纯校验入口：同步错误态返回 Promise<boolean>，不发提交事件、不滚动——外部门控复用校验内核） | ✅ 已完成 |
| **v2.6.1** | **专业密度 C 批**（`oas-collapsible` 新组件 + 三组件能力增量）：**oas-collapsible 单面板自折叠原语**（新组件，data 族放 data/collapsible/ 邻近 collapse——open 受控/非受控双模式（属性值语义 + 写回）+ default-open + oas-toggle + header 属性/slot 双通道 + template[slot=toggle] + disabled + aria-expanded/controls + 无 JS 可见退化 + SSR 双路径）+ **oas-list-item**（slot="icon"/"image" 前置媒体 + href/target/rel 整行链接（覆盖 `<a>` + aria 名称 + extra 置上层 + 链接行不派 oas-click））+ **menu 系 slot="leading" 前置媒体**（menu-item/dropdown-item/context-menu-item 数据载体统一提取工具 + label 前渲染优先于 icon + loading 替位 + oas-menu items property 对象通道（携带节点直传））+ **typography 内容块**（tag 白名单 blockquote/ul·ol·li·dl 系/table 系 + 解包投影 + 块级跳过 ellipsis + token 边条与列表/表格样式）；文档 zh/en ×5 页（新页 collapsible 进自动收集面）+ 单测 44 + e2e 11 + api:check 双向 0 | ✅ 已完成 |
| **v2.6.1** | **工作台构件族**（新族 workbench，4 主件 + 8 子件）：**oas-titlebar**（窗口 chrome——drag 拖动契约 + 常用交互子件枚举式自动 no-drag + `window-actions` 内建窗口操作钮 `oas-window-action` + editable 文档井 + compact/large 两档 + 安全区变量开口）+ **oas-statusbar**/-item（底部静默状态条——左右分段 + 语义色/旋转/可点单元格 `oas-item-click`，role=status）+ **oas-inspector**/-tabs/-section/-row（属性检视面板——胶囊 tab 条 + 自建折叠分节 + 键值/控件行 + 混合值 + 行级复位，complementary）+ **oas-action-bar**/-button/-well + statistic-well + task-progress-well（底部命令条——theme 三表体（恒深表面 token `--oas-color-ink*`）+ active/active-tint/plain 按钮 `oas-action` + 统计/任务进度读数井 `oas-cancel`；媒体 transport/music 井延后 v2）；i18n ×10 + 文档 zh/en ×4 页 + qa-regression 固化（titlebar 拖动区契约 / inspector 分节折叠 / statusbar 项点击 / action-bar 事件 + console 零告警 + 暗色）；**oas-traffic-lights**（macOS 交通灯子件：三圆点 + 悬停符号 + `oas-window-action`，置 titlebar `slot="leading"` 得 macOS 形态） | ✅ 已完成 |
| **v2.6.1** | **图标库 opt-in（`@oas-ui/icons`）**：内置图标全量集从组件链解耦——组件动态图名走 `lookupIcon`（`@oas-ui/icons/runtime`）、内部固定 chrome 图标走精确 path（`@oas-ui/icons/icons/<name>`），按需链卸掉整套图标（button 34.1→25.0、table 101.6→93.2 KB gzip）；内置集改为 **opt-in 注册**（`@oas-ui/icons/register`——全量入口与各 CDN 族包自动注册、开箱即用不变），全量数据移至 `@oas-ui/icons/registry`。**破坏性（迁移）**：按需引入用内置图名需显式 `import '@oas-ui/icons/register'` 一次；主入口不再导出 `iconRegistry`/`iconNames`（改从 `/registry`）；`perf:size` 增「图标全量注册表不进按需链」断言 + CDN/族包内置图标回归锁（详见 CHANGELOG 迁移段） | ✅ 已完成 |
| **v2.6.1** | **oas-swipe-cell 双侧滑动**：新增 `slot="actions-start"`（inline-start 侧，右滑露出），与 `slot="actions"`（inline-end，左滑）可**同项同时在位**；开态由布尔升级为侧向（新增 `open-side` 属性；`open` 布尔保留=任一侧开；`oas-open` detail 增 `{ side }`）；同一手势双向吸附、跨 0 跨侧切换、同 cell 互斥（仅一侧开）；`side` 保留为单槽旧用法兼容；RTL 逻辑镜像；a11y 两组各自 role=group。 | ✅ 已完成 |
| **v2.6.1** | **专业密度 A 批**（数值密集录入四件）：**数值 scrub 像素锚定计步**（shared/scrub 纯函数：按 4px 计步、Shift 精调 ×0.2 / Alt 超精调 ×0.04 与 knob 同口径无加速档、拖回锚点恢复基准值、位移不足一步视作点击）——`oas-slider` 读数框 + `oas-input-number` 数字区（提交制写回），触屏不启用 + `touch-action` 放行纵向滚动；slider `reset-value` 双击轨道复位（回落 min、mark 吸附、单值模式）；`oas-collapse-item` `summary` 折叠态摘要（收起报值/展开隐藏/单行省略号）；`oas-dropdown`/`oas-select` `reserve-width`（opt-in 锁最宽选项宽，切值不抖，shared measure-text 三级降级量测，内容变化重测）；slider 专业属性 `precision`/`value-width`/`accent-color`/`show-track`；i18n 复用既有键、docs zh/en ×5 + api-descriptions + qa-regression 五 spec 真交互回归 | ✅ 已完成 |
| **v2.6.1** | **表单一致性补齐批**：**oas-combobox `multiple` 多选**（对齐 select 多选契约——JSON 数组值 + 可移除已选标签 + `max-count` 上限拦截 `oas-exceed-limit` + `max-tag-count` 折叠 `+N` + `oas-change` detail 数组口径 + 原生「同名多条」FormData；多选形态描边上移 `.control` 容器，单选零变化）+ **oas-switch `description` / `variant="card"`**（副文本 slot/属性双通道对齐 checkbox/radio；卡片形态整卡可点、选中描边着色）+ **oas-toggle-button / oas-toggle-group `variant`**（solid/outlined/filled/text 对齐 button 形态体系；组级透传；与 attached/vertical/status 正交）；单测 RED→GREEN + qa-regression 真交互回归 + 文档 zh/en ×4 页 + API 语料同步 | ✅ 已完成 |
| **v2.6.1** | **能力补全批（4 新组件 + 多组件增强）**：新组件 `oas-scope-bar`（过滤药丸行，单选/多选 + roving 键盘）/`oas-transport-well`（媒体运输井，时间码 + 键盘 seek 派发 `oas-seek`）/`oas-music-well`（bars/beats/tempo/meter 读数）/`oas-attachment-group`（横向吸附滚动 + 边缘渐隐）；增强 `oas-button` `active`/`active-tint`、`oas-slider` `track` 色轨/`levels`/`thumb="pointer\|round"`、`oas-questionnaire` 条件分支/`animated`/`shortcuts`、`oas-input` 块级 addon、`oas-date-picker` `caption-layout="dropdown"`、`oas-card` `density="compact"`、`oas-scroll-area` `type` 枚举、`oas-modal` `slot="media"`+`sticky-footer`、`oas-table` `total`、`oas-toggle-button` `icon-toggled`、`oas-inspector-row` `align-top`/`striped`、`oas-marker` `status`/`shimmer`、`oas-bubble` `reactions`、`oas-message-scroller` `track-visible`；对比度修复（button text 变体 active / inspector 斑马行标签 / info 文字色 token）；单测 9710 + 全量 e2e 3262 passed | ✅ 已完成 |
| **v2.6.2** | **oas-gantt 任务管理创作能力**（承接 v2.6.0 与后续纵深批）：命令式增删改七方法（`addTask`/`moveTask`/`duplicateTask`/`addDependency`/`removeDependency`/`updateDependency`/`updateTasks`）+ `oas-task-add` 事件 + `creatable` 行内新建（行尾「＋」/双击空白按日期建，默认关）+ `zoomIn`/`zoomOut`/`fit` 缩放 + gantt.md「任务管理」完整示例段（含 oas-modal+oas-form 详情编辑）；边界：关键路径/联动排程/undo-redo/导出/内建编辑弹窗仍归宿主 | ✅ 已完成 |
| **v2.6.2** | **oas-gantt 任务管理增强**：依赖联动排程（`auto-schedule` 默认关，FS/SS/FF/SF 最小前推 + 级联 + 环安全 + 跳过 disabled/摘要，派发 `oas-reschedule`）+ 框选多任务（列表行带 / 时间轴条相交，修饰键） + 拖拽建任务（`creatable` 时间轴空白拖出区间）；边界：关键路径/lag-lead/资源/undo-redo/内建弹窗/图片导出仍归宿主 | ✅ 已完成 |
| **v2.6.2** | **oas-gantt 排程深化**：依赖 lag/lead（`GanttDependency.lag` 天，可负，并入 auto-schedule 四型约束）+ 关键路径（`show-critical-path` 默认关，CPM 正/反向算总时差，时差=0 高亮 `.critical`）；边界：资源/undo-redo/内建弹窗/图片导出/工作日日历/约束类型仍归宿主 | ✅ 已完成 |
| **v2.6.2** | **oas-gantt 排程约束与工作日日历**：任务约束（`constraint` asap/snet/mso/fnlt + `constraintDate`，auto-schedule 生效）+ 工作日日历（`workdays` opt-in + 复用 holidays，前推吸附工作日）+ 工程修正（lag 清零删键 / 依赖图 SCC 环内让位 / CP 拓扑序 O(V+E) / 示例补 lag）；边界：资源平衡/ALAP/工时班次不做 | ✅ 已完成 |
| **v2.6.2** | **oas-resource 资源负载 / 泳道视图**（新组件，data 族）：`resources`（含 capacity）+ `tasks`（含 `resources` 分配）→ 资源泳道（共享时间轴）+ 负载直方图（超载高亮）；事件 `oas-overload`/`oas-task-click`/`oas-tasks-change`；纯函数 `levelResources()`（不自动回写）；边界：排程/平衡引擎、资源成本/工时日历、模板一律不做（模板归 oas-ui-templates） | ✅ 已完成 |
| **v2.6.2** | **发布后规模与生命周期收口**：真实浏览器 Playwright 规模回归（table 10 万行、gantt/resource 大数据、message-scroller 可见性滚动、overlay SPA 重挂监听）；`track-visible` 改 IntersectionObserver + `data-visible`（保留无 IO 回退）；`oas-button` 补 `formenctype`；清理死声明并同步 `perf-baseline.md` | ✅ 已完成 |
| **v2.6.3** | **调度/排程收口 + AI 会话补件 + 平台质量批**：scheduler 日期窗口托管、跨日连续条（全天/定时、拖动/末端缩放/Alt 键盘/RTL/分层）、时间块双缘编辑、非法区间拦截与单步 undo；gantt 项目分组/偏差徽标、内建 history、逐资源日历与 hour 班次交集；resource 容量日历/技能匹配/优先级均载/热力图/技能矩阵；date-picker 范围手输、sidebar 行内容/头像/分组高亮、barcode 扩至 10 码制；prompt-input 与 message-actions/tool-call；API methods 自动生成、WebKit 抽样、构建期 CSS 注释剥离与堆内存回归 | ✅ 已完成 |
| **v2.6.4** | **数据查看与表格高级能力 + 平台质量收口**：新增 json-viewer / diff-viewer、log ANSI、table advanced 与 format/view/range/history/detail 独立入口；table 默认入口去 edit、core 转 deprecated；Tree Shift 范围选择、VirtualList keyboard、i18n 双实例共享、Form 错误关联、Sidebar footer 常驻；补齐 SSR/API/性能门禁与中文英文档，修复控制串、嵌套输入控件与移动抽屉焦点边界 | ✅ 已完成 |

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

## v2.6.3 已交付

- **已交付（v2.6.3）：resource 容量日历 + 技能匹配 + 优先级均载**——支持逐日容量、半天/假期、requiredSkills、task priority / projectOrder；无日历数据时保持旧语义。详见 PRD v2.6.3 段。

- **已交付（v2.6.3）：gantt 截止日 + 浮时 + 基线差异**——deadline / show-float（总浮时/自由浮时）/ baseline.progress / computeVariance；无新字段时零渲染变化。详见 PRD v2.6.3 段。

- **已交付（v2.6.3）：scheduler 资源行窗口 + 宿主展开重复 + 打印**——windowed/total/window-start/oas-window-request；跨窗口 repeat 由宿主展开；@media print 与 beforeprint 全量渲染。详见 PRD v2.6.3 段。

## 后续 backlog（按需立项）

- **数据密集型规模化（v2.6.2 已交付）**：`oas-gantt` / `oas-resource` 时间轴**列虚拟化**（长跨度横向窗口 + rAF 合帧 + 容器尺寸自愈）；**服务端行窗口协议**（`shared/window-data.ts`：`windowed` + `total` + `window-start` + `oas-window-request`，`range-start`/`range-end` 宿主托管时间轴 + `oas-range-request`）落地于 table / gantt / resource；`oas-resource` 泳道与负载**行虚拟化**、`oas-kanban` 列体卡片虚拟化、`oas-scheduler` 资源行与小时轴虚拟化（含修复资源视图滚动跳顶）；`oas-table` / `oas-gantt` **增量渲染**（选择/汇总不重算全量）。
- **同属百万级缺口——本批已补齐**：tree / list 的 windowed 协议与行数 a11y 元数据（tree=根节点切片、list=行切片；见 CHANGELOG `[2.6.2]`）；`oas-kanban` 预估卡片步长可配（`card-estimate` / `--oas-kanban-card-step`）。
- **本批已补齐（续）**：`oas-chart` x 轴标签自动抽稀与 `options.xLabelRotate` 旋转；`oas-resource` 可读性开关（`show-load-values` / `show-overload-badge` / `bar-label`）、泳道表头吸顶与资源配色；`oas-gantt` 行斑马纹（`stripe`）；`oas-kanban` 卡片/列优先级强调色（`color`）；指南页「服务端窗口取数」与「资源管理」组合示例；数据属性与可聚焦性修复（gantt lag 安全域与写回单通道、scheduler now/限高/可聚焦、table 焦点回锚/滚动缓存、list/menu/rate setter）。
- **数据属性行为修复（v2.6.2 已交付）**：index-bar `sections` property 与 own property 回收；cascader/select/toggle-group/slider/tree-select/combobox 多值 `value` 字符串（tree-select 含单选对象与树外 label 回显）、virtual-list `items` 字符串；menu 结构过滤双通道；splitter `sizes` property（JSON/CSV 双格式、非法不覆盖受控 attribute、own 遮蔽回收）；gantt lag 域收紧/写回域守卫/事件序/切片越界告警/tree 行位 ARIA；table 横向滚动回锚；scheduler 时间线刷新手势守卫；bubble 继承对齐 rAF 单飞；`vue-prop-hijack` 逐实例属性值与实际渲染门禁扩展（含 property 字符串注入探针）；windowed 虚拟化 ARIA + axe 回归。
- **属性通道边界修复（v2.6.2 已交付）**：card `shadow` 属性与基类 ShadowRoot 字段分通道（字符串写 attribute、`null`/`undefined` 回缺省、异型忽略并告警一次）；select / swipe-cell 布尔 `open` 的 presence 语义（空串视为打开）；`collision-guard` 撞名检查合并基类实例成员并识别原型 `defineProperty` 遮蔽。
- 语言包扩展：10 种内置（v2.5.2）后按社区真实需求增补
- 专业域纵深：scheduler 与 gantt 已立项（见 PRD v2.6.2 段）；媒体读数井不做

> 历史 backlog 已全部落地并随版本归档：SSR/DSD 全阶段（v1.9）、grid 栅格表单（v1.9）、API 表格自动化（v1.8）、全量 RTL 视觉审计静态+交互态（v2.5.7 批次）、形状化二维码体积压缩（v2.5.7 批次）；能力缺口 P1/P2 清单（v2.5.7）与后续能力清单（2026-10 批次）亦已清零，详见上方版本表。
