# Changelog

## [未发布]

- **fix(ssr)：裸 Node SSR 下浮层组件插槽触发器 EventTarget 品牌校验错误根治——v2.7.3 及更早版本缺陷**（发布后审计实抓）：`renderToString` 给 dropdown/popconfirm/popover/tooltip 传 `<oas-button>` 插槽触发器时首渲抛 `Value of "this" must be of type EventTarget`（shim 17 项全局缺 EventTarget + button 监听包装捕获全局原生方法遇跨 realm 品牌校验）；修法 = shim 补第 18 项同域 EventTarget（自建/收养双模式）+ patchEventListener 改从元素自身原型链取原生方法（跨 realm 免疫）；新增裸 Node 环境 4 组件带触发器渲染/逐字节确定性回归并纳入 determinism 门禁（219 子进程扫掠全过）；非白名单报错文案改准（oas-sidenav 可 SSR 形态指引 renderSidenavHtml）；guide/skill 的临时 workaround 段改版本无关历史表述
- **fix(types)：公开类型导出面补齐 + scanner 插槽名归一 + 语料修正——发布后审计 TS 负向探针 5/5 转绿**：`CouponInput` 收窄 `list` 入参（仅 amount 必填；`CouponData` 留读/事件契约）；包入口补导出 `ButtonVariant`/`ButtonHtmlType`/`GeoFeatureCollection`/`MapInsetConfig`/`MapValues`/`OASMap`/`ScrollBlock`/`CouponInput`；7 个公开 `*Size` 类型补 `sm/md/lg` 等价（全库 27 个逐一核查）；scanner 把 `template[slot="x"]` 选择器串归一为裸槽名（28 manifest 变更），52 条语料键同步重写 + coupon list schema 补 `exclusiveGroup?` + dropdown 默认槽/placement/items 语料改准（items 顶层按 value 过滤的实测行为固化）
- **docs(components)：sidenav 死链修复（JSON href 是锚点门禁盲区真因）+ map 措辞 + coupon SSR 边界节 + button aria-haspopup 三元组 DemoBlock**（zh/en）；**锚点门禁加固**：跨页目标不存在不再静默跳过（白名单机制）+ 补 JSON 冒号形态 href 正则，sidenav 类死链漏检路径闭环
- **docs(archive)：docs/ssr.md 七处与实测对齐**（嵌套 DSD 真实规则/coupon-filter 拆开/useEffect 残句/收养模式）+ next fixture README 口径更新 + **ROADMAP 图例「已实现待发布」→「已完成」+ CDN 双形态行拆分**（2.7.3 段 ✅ 链 CHANGELOG + 新增「未定版规划（2.8.0 方向）」组 🚧 链 PRD）

## [2.7.3] - 2026-12-29

- **fix(dropdown)：hover 抑制改「时间盒 + 原面板矩形」双判定——根治 Esc 后 hover 重开的引擎事件时序死锁（run 3071 webkit-4 红）**：原 suppress 仅靠面板 mouseleave 清除，webkit 未合成 enter 时无 leave → 抑制永久卡死重开永不发生；纯时间盒方案经 CPU 满载探针实证会被晚到合成 mouseenter（携带真实面板内坐标）打穿致菜单原地重开——最终双判定：指针在原面板矩形内继续拦截（不论时延），出矩形且过 hover-hide-delay 即过期放行；不新增定时器，复用既有 hover-delay 常量与清理路径；3 条可控时钟单测 + webkit 16 核满载 ×3 首过实证。附 table 分页条 landmark 用例 firefox 挂载超时 5s→15s（runner 饥饿第三起实证）

- **fix(docs,a11y)：anchor「标题插槽」演示滚动框裁剪消除（obscured 3→0，CI 口径余量恢复 5-7）+ dropdown-portal-hover webkit 时序硬化（settle 根修 + 轮询 4s→10s）——修 run 3069 两片 e2e 红**：前者根因是 12-27 标题插槽 DemoBlock 落地时未重生成 a11y skipped 基线，240px 框恒定 3 个跨界/折下文本节点被判 partially obscured 吃光余量（CI 字体漂移即过线）；修复 = 框加高 440px + 间距 token 化 + 无文本底部占位（滚动语义保留 2 倍+，全部文字入首屏，折叠线落空白区，对字宽漂移免疫）+ 英文文案行数精简。后者根因是 Esc 关闭的 hoverSuppress 依赖 mouseleave 清除，webkit 对背靠背 mouse.move 事件合成乱序会永久吞 hover——面板外 settle 200ms 排空事件后再移回按钮（延续文件既有 evaluate+setTimeout 写法绕开 waitForTimeout 阈值顶格）；a11y 基线不动

- **fix(a11y)：button 转发 aria-haspopup + popconfirm 锚点补 aria-haspopup="dialog"——修 axe idref 跨 shadow 解析引发的四红 a11y 单元（CI run 3065 main-1/2/3 + 本地第 4 红）**：ffb6bbf6e 转发 aria-controls/expanded 到内部原生按钮但缺 haspopup 一角，axe preCheck 对无 haspopup 元素走 serious fail（面板在 shadow/portal，getRootNode idref 必失败）；button 侧与 aria-controls 同模式镜像转发（水合/重连/链接模式全路径覆盖 + 2 用例），popconfirm 侧按 APG 三角补锚点 haspopup="dialog"（token 合法口径，面板 role=alertdialog 不变）→ 宿主与内部按钮同走 axe incomplete 分支，interactive-a11y 194/194 全首次过、陈旧豁免条目同步清除；SSR 快照三元组钉值断言同步（与既有 expanded/controls SSR 行为一致）

- **test(anchor)：平滑滚动动画用例轮询化硬化——修 CI 共享 runner 高负载红（run 3061 红因之三）**：根因为测试虚拟时钟基线早于组件 startTime（其间 mount/定位等真实开销在负载下形成 15~50ms 偏移），固定帧数泵帧后插值进度近乎 0、cubic 前段舍入为 0-1px；「等待达成」类断言改 expect.poll 泵帧轮询（期望值逐字不变）、「打断即停」类即时语义保留同步（断言不变弱），20 轮 CPU 满载压测 0 失败

- **test(gantt)：资源冲突性能闸负载自适应硬化——根治共享 runner 高负载下的墙钟比值误红（CI run 3061 红因之二）**：两万任务 min-of-5 增长比闸在 CPU 超订下大小窗口非对称拉伸（small ~2ms 可挑出未打断样本、large ~23ms 必叠时间片尾巴），比值虚高与算法无关（实测 CI 25.8× 对应拉伸 2.1×，真 O(n²) ~40×+）。改法：500 任务×20 次/批校准探针取 min-of-3 得慢速因子（基线 7.5ms 本机实测留余量，防「探针报轻载、大窗已爆」漏判）；比值阈值 20×√因子（factor=2→28.3、3→34.6 均仍 <40 抓得住 O(n²)，线性会追平信号故弃）；因子 ≥5 跳过比值闸但灾难兜底 600ms×因子强制在线；非法校准读数回退 factor=1 防假绿。新增注入式分支单测（正常/中度/极慢/NaN 四分支）+ 3 处变异验证全抓红，10 连跑 0 失败

- **fix(test)：sidenav 子进程测试缺则自构建——修 CI 三 job `pnpm test` 红（fresh checkout 产物依赖）**：`render.test.ts` 的独立 Node 子进程用例直接 import 真实 dist（icons runtime + ui render + core escape），本地 dev watch 使产物恒在故永不触发；CI test 先于 build 且 fresh 检出无 dist 必红。修法：beforeAll 缺产物（或 FORCE_BUILD 门控）时自构建——ui/core 缺走 `pnpm -r --filter @oas-ui/ui... build`（与 predev 同拓扑过滤器，一次含 core/icons/i18n；单跑 ui build 在全新检出闭环不了有实证），仅 icons 缺走 icons build；构建后复检 fail loud；产物已齐零开销。9 条分支用例 + 假 pnpm 端到端 hook 验证（Node 24/26 双版本 6 场景全过），全量单测 17,490 绿
- **fix(e2e)：SSR 水合对拍扫掠补 `oas-coupon` 合法样本——解 CI 三个红分片（chromium/firefox/webkit 同源）**：白名单批二（60968411d）把 oas-coupon 转正并加 hydrate 时漏同步 `ssr-hydration-sweep.spec.ts` 的 SAMPLE_ATTRS——空属性水合走卡片模式缺 amount 触发既定 devWarn，console 零告警断言三引擎必红；按 determinism 侧逐字段对齐补 list 列表模式样本（双侧同源同步），三引擎 RED→GREEN 实测闭环

- **fix(ssr)：shim 全局安装改「收养已存在」模式——根治 Node 低并发/版本调度下的注册表分裂 flake（CI node-compat 双红根因）**：`enterShimScope` 原把 globalThis 的 window/document/customElements 等 17 项整体替换为 shim 自建 Window——在途窗口（渲染段内 await 动态装载）与客户端全量注册链（684 模块秒级导入）交叠时组件注册被劈进两个注册表，`packages/next` 客户端注册测试轮询超时（Node 24 + CI self-hosted 低并发下交叠概率升高，Node 26 本地全绿故潜伏两日）。改法：环境已有 DOM 关键全局时跳过替换、收养进 shim 状态（renderToString 与组件同一 realm，反消旧实现跨 Window instanceof 风险）、仅补齐缺失项（裸 Node SSR 路径字节级等价）；新增 4 个确定性用例（环境收养/双 Window 交叠门控/半成品环境/交错退出）；anchor 测试 4 处弱断言强化为具体 DOM 事实（修另一来源的 qa:audit 红）；next 客户端测试轮询加共享注册表兜底——Node 24/26 双版本全量 17,481 单测绿 + release:check:test 358/358 双绿，异模型交叉审 6 项怀疑全排除收口

- **fix(docs-theme)：首页框架桥接卡塌缩修复（容器查询契约违规消费方）**：`552d40dca` 起卡片 href 形态 `<a class="card-link">` 带 `container-type: inline-size`（inline-size 封壳使子树固有宽度贡献为 0，源码注释明确记载 shrink-to-fit 宿主须显式给宽）；首页主题 `.hcode-bridge` 恰是给 `<oas-card>` 宿主 `display:flex` 的违规场景——`<a>` 成 flex item 后宽度塌 0，卡片文字竖排单字。修法不动组件契约：宿主收回 flex（回落 block），「图标左名称右」布局经卡片既有 `part="body"` 以 `::part()` 落进 shadow 内实现；真实浏览器探针实证修前 linkW=0 → 修后 99.2% 宿主宽、横排单行、明暗/宽窄四组合零 pageError；新增首页几何回归用例（qa-regression misc：链接与 body 宽 ≥ 宿主 80% + 桥接名横排）

- **feat(anchor)：新增链接行首内距公开变量 `--oas-anchor-link-padding-inline-start`**：目录文字与竖向轨道的行首间距此前只能经 `oas-anchor::part(link)` 或全局 spacing token 间接调整，现提供专用变量——缺省随 size 档位回退 8px / 8px / 12px（与原先逐像素一致），设置后只调整行首一侧内距、行尾不变，逻辑属性在 RTL 下自动作用于行首侧；粗指针触摸抬升块不写 padding 简写、不会覆盖该变量；anchor 页「标题插槽」章节说明与 DemoBlock 同步演示（示例设 16px 观察宽松行首间距）

- **feat(anchor)：新增可选 `heading` 标题插槽（`part="heading"`）+ 轨道上下内缩公开变量 + 拆分 anchor-target 独立源文件**：标题经 `slot="heading"` 投影进导航容器、渲染在列表之前并纳入竖向轨道范围——标题与目录条目同处一条轨道、活动墨水条相对同一 `<nav>` 坐标系定位（链接 `offsetTop` 自动后移，定位算法零改动）；插槽为空时容器 `hidden` 零占位、行为与原先逐像素一致；`--oas-anchor-rail-inset-top` / `--oas-anchor-rail-inset-bottom`（缺省回退 `--oas-space-1`）供消费者收为 `0px` 使轨道从标题行顶贯通到最后一条目录；旧 SSR 快照缺 `.heading` 节点时水合安全回退完整重建；`slot="heading"` 内容不参与子元素锚点项解析（数据通道天然隔离）；横向模式下标题独占一行不挤压横向条目；`OASAnchorTarget` 拆出独立源文件（组件源码扫描按文件归属收集 part/CSS 变量，分文件避免彼此 API 面串扰，公开 API 不变）；zh/en 文档补「标题插槽」章节与 API 描述（slot/cssVars）；anchor 全量单测 81 例（新增 8 例覆盖插槽显隐/两模式隔离/动态增删/新旧快照水合/变量缺省）

- **feat(ui)：size 词表全库统一——`sm/md/lg` 与 `small/medium/large` 任何组件等价接受（ui-spec §112 承诺兑现）**：83 个含 size 属性标签全覆盖（39 JS 归一走共享 normalizeSize/normalizeShortSize、10 CSS 层全称缩写选择器同规则块同体、28 已等价补锁测试、3 纯数值/长度语义记录不适用）；根治 `input-number` 只认 sm/lg 致 small/large 落默认、`price` 全称非法、form 表级下发拦缩写等存量错位——`size="sm"` 时 button/input/select 等同高一致；特殊词表逐项定制（modal 预设映射/drawer 查表前归一/progress 仅 line 形态/popover 响应式解析后归一/avatar 补 sm·md·lg=24·32·40px），内部 data-size/token 键零漂移；api-descriptions 71 处 size 说明补别名口径（zh/en）；TDD RED（48 文件 50 用例红）→ GREEN 17,466 单测全过，cdn 档内余量 73 B（THREE_SIZES 收敛/ALIASES 恒等映射移除/normalizeShortSize 内部共享三件零功能减重贴档）；异模型交叉审 7 项怀疑全排除收口

- **feat(drawer)：增量支持逻辑方向 placement="start"/"end"（物理 left/right 契约不变）+ 修复 start/end 入参塌陷**：浏览器探针定性——物理 `left/right` 在 RTL 下落位本就正确（PRD「显式物理 API 保留」契约，不可翻转）；真 bug 是 `start`/`end` 入参匹配不到任何四向 CSS 规则且横向尺寸轴失效，退化成静态位悬空小盒（LTR/RTL 落点还相同）。修法 = `resolvedPlacement()` 单源解析（`start`→LTR left/RTL right，`end` 反之，走共享 isRtl 优先级链含 config-provider 注入），8 处读取统一收编、data-placement 写解析后物理值（既有 CSS 把手/阴影/滑入方向零新增规则零漂移），observedAttributes 增 `dir` 运行时切换重解析，portal on/off 天然一致；16 组几何三引擎 e2e + 开态切 dir 动态换边
- **fix(docs)：全站原生 `window.confirm` 覆盖清除（页面 + 全局主题双覆盖点）+ confirm 纯函数页接入真实 API 对账门禁**：confirm 组件页 `window.confirm = confirm` 与 `.vitepress/theme/index.ts` 全局 `w.confirm = mod.confirm`（SPA 全站覆盖、别名赋值 grep 不可见）双清除，改非撞名 `window.oasConfirm` 句柄 + onUnmounted 清理；confirm.spec 原测试本就依赖污染原生函数，改写句柄并新增「挂载交互+SPA 离开全程原生 confirm 身份不变」三引擎回归；纯函数模块页结构性无法走 api:gen——`check-manual-pages.mjs` 新增纯函数契约双向对账（模块↔包根入口↔md 方法表/参数键/返回值/非空说明）与 `auditNoConfirmOverride` 护栏（拦 `.confirm =` 任意别名赋值，覆盖 md 与主题），7 测试含 10+ 变异检出防假绿；submit-bar 英文页「Currency and precision」章节对齐中文同序

- **docs(demo)：disabled 演示覆盖盲区收口——提取器补 injectDisabled 消费识别（45 组件纳入扫描）+ 6 组件页补宿主级禁用 demo（zh/en）**：demo-coverage 取值提取器原只扫 4 个 helper，漏 `injectDisabled()` 消费组件；扩面后新扫出 6 个真缺（action-bar/schema-form/tree/drag/segmented/toggle-group）逐一补「整组禁用切换」可交互 demo（宿主 disabled 属性 + 切换按钮 + 状态反馈行），无豁免绕过；`demo-coverage` e2e 343 过 + smoke/visual 401 过；独立模型定点审抓出 schema-form 初始态文案行为矛盾（补初始 disabled）与 tree 文案失实（补 checkable），真实浏览器复验闭环

- **chore(release)：适配层未 bump 硬拦（warn 升 exit 1 + 前移至定版检查前 + --ref 核 tag 树）——堵 nuxt 源码已改版本未动被 publish-skip-existing 漏发**：改造后实证拦得住当前实况（nuxt 2 提交改动未 bump 被 exit 1 拦下，周一定版 bump 后消除）；rehearse SSR_FIXTURES 补 astro/nuxt-firefox 与 ci.yml ssr-fixtures job 逐条对齐（含「不许硬塞 astro typecheck」自锁测试）；CHANGELOG 新增字面 `\n` 门禁（R12 挂 docs:check，围栏代码块与行内反引号白名单）；PRD 数字口径同步（sidenav 变量 29、CDN ceiling 927、page-loading 撤回守卫句、核文件行数基线表述校准）；perf-baseline.md 存量 MD037 修复（周一 rehearse lint:md 拦路清账）

- **fix(navigation-menu,menubar)：磨砂玻璃漏接补全与视口宽度自我锁死根治（中文四字标签折行修复）**：`oas-navigation-menu` 的 `.viewport` / `.sub-panel` / `.overflow-panel` 三规则块与 `oas-menubar` 的 `ul.submenu` 补接 `-webkit-backdrop-filter` / `backdrop-filter: var(--oas-glass-blur, none)` 与 `outline: 1px solid var(--oas-glass-ring, transparent)`（`outline-offset: -1px`，未引 glass.css 时回落 `none` / `transparent` 默认外观零影响）；`--vp-w` 自我锁死根治——`syncViewportSize()` 量宽前临时复位 `--vp-w` 为 `auto` 解除上一轮 px 钉死（同一同步任务内读回写回不触发中间帧），原位窄包含块 `scrollWidth` 被压回 `min-width` 200px 时按 icon + gap + 标题固有单行宽（临时 `max-content` + `nowrap` 批量测量、finally 恢复原内联样式）推算下限抬升，短标签下限 < 200px 不抬升保持默认观感，不直接对整个面板设 `max-content` 防长描述撑超宽回折；先写目标 `--vp-w` 再量 `--vp-h` 使高度与最终宽度折行一致（防营销位溢出），0 尺寸不可测不写入并挂 ResizeObserver / rAF 待测自愈，量宽/量高异常恢复原 `--vp-w` 不残留临时值；CSS `min-width: 200px` 与 `width: var(--vp-w, auto)` 设计不动，`portal="on"` / `portal="off"` 两态三引擎实测验证，单测补三规则块与 menubar 变量消费、portal on/off 量宽/下限/高度顺序/0 尺寸/异常恢复断言，经两轮跨模型交叉审查收口（零 Critical/Important）
- **perf(ui)：减重批④——全量入口链归因证实无系统性浪费 + 菜单族子元素解析去重（-350 B gz）**：全库五维系统排查（跨组件值导入边删边子图边际、死代码 A/B、未用 CSS、i18n 738 键覆盖、图标注册契约）证实批①②③的「纯函数值导入连带子图」模式在全量闭包结构性不存在（组件本就该在场，删边边际恒 0 B）；WARN 属天花板制 90% 预警线既定亮黄（实测 1,386.0 KB / 预算 1,400.0 KB、档内余量 43+ KiB，非失败）——唯一干净正收益刀 M-menu 落地：`oas-dropdown` 与 `oas-context-menu` 子元素解析四方法（parseChildLevel/childToMenuItem/childToGroup/childLabel，60+ 行逐字重复）抽为参数化纯函数并入 `oas-menu-item.ts`（标签名前缀参数化，行为逐字等价；dist 实测函数体单一事实源、消费者纯 import），全量链 1,419,582 → 1,419,232 B gz，cdn 双档随动 -170/-169 B；防回归双锁：dropdown 行为断言 + context-menu 组件级接线用例（字段全等 + group 嵌套 + divider 分支）；独立三标尺审核可收口 + 死 import 清理与回归补齐闭环
- **perf(ui)：减重批③——`table/model` 链 5.65 → 5.38 KB（-284 B，WARN 解除 PASS）；`schema-form/expr` 链如实保留 WARN（无安全冗余可清）**：model 链归因抓「同桶跨链冗余加载」——`computeRowModel` 与 vite 桶 `model-core/index.ts` 同居，L3 链为拿一函数被迫加载整份 818 B 桶壳（含 19 名 re-export 样板）；修法 = 函数体迁新建零依赖叶子 `pipeline.ts`、桶留纯再导出（rolldown 直达叶子，公开 19 导出/16 类型与 `index.d.ts` 零漂移），防回流守卫⑥（纯桶检测：function/class/容器含泛型/const-let 全形态，12 自测）+ model-core 文件数登记 9→10；`expr` 链经 20+ 组等价改写 A/B 取证（最优 -44 B，距解 WARN 需 94 B），证明体量由真实语法与中文诊断文案固有信息量决定——两条可行杠杆（诊断改错误码/收窄通配读值）都碰公开行为，不硬凑、basis 如实记档；全量单测 17,377 绿、release:check:test 344 绿、perf:size exit 0（model PASS / expr WARN 档内 PASS、cdn 0 B 变化），独立三标尺审核可收口 + 守卫加固与 A/B 日志补档闭环
- **perf(ui)：减重批②——table 默认链同构修复 + 核文件降压（gantt/scheduler/resource 白赚共 -14.2 KB）**：C1a=`computeVirtualWindow` 纯函数叶子化（`virtual-window.ts` 零依赖叶子，逐字搬迁 + 原路径转发，公开子路径签名 100% 不变；`oas-table.ts` 不再为 16 行数学函数背 528 行组件类——出链 4,244 B）+ 审后统一修（tree/gantt/list/scheduler/resource 五消费者 import 直引叶子，产物逐字节不变、消除对打包器再导出穿透的能力依赖）；C4=`oas-table.ts` 尾部 180 行列类型渲染纯函数抽 `type-cell.ts`（核文件 **8,331 → 8,152 行**、ratchet 余量 5 → 184；拆分税 +456 B 为如实代价）；链终态：table 94,931 B（**-3,489 B**，超预警线 6 B WARN 如实亮黄、档内余量 10.29 KiB——行数空间优先）、tableEdit 89,849 B（PASS）、**gantt 72,179 B（白赚 -4,540 B）/ scheduler -4,812 B / resource -4,812 B（源码零改动）**；cdn 双档 -119/-120 B（927 档内余量回升至 834/831 B）；防复发守卫⑤（双向断言含 must-contain 防内联绕过）+ basis 三档订正（limit 全不动）；独立三标尺审核可收口 + 审后统一修落地
- **perf(ui)：D2 减重批①——`data/table/edit` 链 140.37 → 87.56 KB（-52.80 KB，WARN 解除 PASS）**：归因实抓依赖方向破坏——`oas-table-edit.ts`（L3 能力包）为复用 checkbox 真值判定曾**值导入宿主核心** `oas-table.js` 的 `isTruthyCell`，把宿主核心（38,955 B gz）连同样式/导出/model-core 等 18 个独占文件（合计 19 文件 54,101 B gz）拖进 edit 按需闭包，偏离「能力包 → 共享叶子 → 宿主核心」既定方向；修法 = `isTruthyCell` 本体移入既有零依赖共享叶子 `oas-table-interactive.ts`（宿主保留内部 import 消费、按审核实证删除会被 tree-shake 的假再导出——d.ts 与 dist 导出集恢复一致），edit 侧改引叶子后 19 个宿主文件全部出链（A/B 内存双构建自校验与磁盘逐字节一致）；防复发双守卫：`same-origin-guard.test.ts` 静态查「edit 能力包对宿主核心零值导入」（含副作用/动态字面量 import 提取，12 条自测）+ `qa-regression/table.spec.ts` 三引擎真实模块加载断言（L3 闭包不含 oas-table.js，反向断言非空转实证）；默认 table 链 +9 B、cdn 两档 +189 B（927 档内余量 715/711 B）；`size.mjs` basis 归因落笔（limit 147 KB 不动）；独立三标尺审核主逻辑可收口 + 三处审后修复（basis 数字订正 54101/删假再导出/守卫补动态 import）全部闭环
- **fix(menu,menubar)：RTL 方向判定不一致根治（portal 态祖先 dir 漏判 + 首帧收敛）**：`oas-menu`/`oas-menubar` 加 `resolveRtl()` helper（`isSsrRuntime()` 门控 + `closest('[dir]')` 未命中回退 computed direction，模块既有参数，共享层默认值不动——84 个 isRtl 消费方零影响）；根因是 `closest` 不跨 shadow/portal 边界且 `forwardVars` 在 portal 搬移同步栈尾部才写继承 direction、首帧 update 读不到终值——`oas-menu` 补单次微任务校准（按 tick 去重 + 断连守卫 + 同值幂等，SSR 不排），portal 与 `portal="off"` 两态 `data-rtl`/箭头镜像/键盘方向三态一致；三引擎真浏览器 RED→GREEN（基线 6 红实证），menubar 箭头测量先开菜单过滤可见盒（Chromium 对 display:none 子树 computed transform 恒返 none 的引擎规则）；cdn 边际 +135 B gzip 随 927 KiB 定档入账（A/B 归因归档）
- **fix(ssr) + perf(ui)：shim 计数作用域根治 fixture 服务端噪音 + 死导出 10+1 清除**：`@oas-ui/ssr` 渲染全局改为**计数作用域**——`renderToString` 进入时快照原生描述符并安装 happy-dom 全局（含全部在途并发渲染），归零即按原描述符精确恢复（原生 Event/navigator 访问器原样还原），跨模块副本经 well-known Symbol 共享 `{shim, depth, snapshot}`（同一 Window/注册表，双实例非嵌套交错进出零泄漏，反例序列与 RED 实证归档）；Next fixture 服务端 stderr 实测 **54,516 B / 132 个 Event 冲突错 → 0**，astro/nuxt 同口径清零，渲染快照字节零变化（207 tag 确定性与 23 条 fixture e2e 全绿）；Nuxt 同进程混跑 worker 隔离结论保留（在途窗口语义如实更新七处文档）；死导出按 exports 封禁实证（外部按包名不可达）清除 10 个公共类型导出 + 删除 `isMobileSheetMode` 死函数，`dead-exports` 目标候选 10 → 0（全仓报告 168 为未立项既有候选，不越界）
- **chore(minor 清零批 ①③④)：dropdown 注释口径收敛 + INSET/VIEWBOX 留白常量同源 + inset resize 跟随 e2e**：① `oas-dropdown` mirrorHostAttrs 注释收敛为如实描述（方向性通道预留，当前无 :dir() 消费者，与 oas-context-menu 同契约）；③ `INSET_PAD_RATIO`/`VIEWBOX_PAD_RATIO` 同值重复常量收为单一来源（落 `map-geometry.ts` 叶子模块，零环依赖；`createProjection` 默认值同源；新增行为级契约用例——inset 投影与主图投影逐值相等，任何一边改不一致即红，RED→GREEN 实证）；④ 新增 inset resize 跟随 e2e（改宿主宽触发 RO → 断言 inset 宽 = 新主图宽 × 30% 前后比值一致；反向断言必红实证带实测值 574/172→356/107；零 waitForTimeout；map.spec 三引擎 39/39 全绿）
- **feat(ssr)：条件 B 类收口 2 件转正（205 → 207，A/B 类可转正清单清零）**：`oas-number-keyboard` 按三标尺选定方案甲（通行「服务端确定性 + 客户端增强」）——`isSsrRuntime()` 闸门使 SSR 快照跳过洗牌直出自然序（照 `oas-ecard` 先例，快照逐字节一致），浏览器 upgrade 后真随机洗牌（安全语义 = 每次客户端挂载真随机；无 JS 键盘完整可用）；`oas-page-loading` 方案甲——核实既有 `mountOverlayPortal` SSR 拒挂守卫已使 open 快照按 `portal="off"` 语义原位直出（`.mask` 留 shadow），仅补最小 `hydrate()`；审后断言加固落地 `number-keyboard` 洗牌 stub 强断言（`Math.random` 可控序列 + Fisher-Yates 9 次调用计数，反写 RED 实证防「恒自然序退化」假绿）；`page-loading` hydrate 结构守卫因 2 B 预算冲突撤回（`oas-icon` 先例本无守卫，不为其破预算或动档位）；`ssr:check` 258 = 207 + 51（剩 C 50 + enhancement 1）、`packages/ssr` 209 单测、DSD 三引擎 e2e 28+6、fixture 33 宿主全量、全量 17,360 单测绿、release:check:test 344 绿；cdn 边际 +3 B 内（守卫撤回后双档余量 +5/+2 B），独立三标尺审核可收口
- **feat(ssr)：白名单扩批二——表单与交易收尾 12 件转正（193 → 205，A 类可转正清单清零）**：`coupon`（列表关闭态直出）/`sku`（显式 `layout="embedded"`，缺省窄屏切 popup 不承诺）/`filter`（关闭态直出）/`address`/`invoice`/`time-select`（未传 `start-date` 取服务端当天）/`matrix`/`rank`/`chips-input`/`code-button`（恒初始未冷却帧）/`search-bar`（聚焦前收起态 + defaultValue 同步）/`rolling-text`（静止数字帧承诺）；新增共享助手 `packages/ui/src/shared/native-state.ts`（`syncInputValue`/`syncInputChecked`/`syncOptionsSelected` 表单初值内容属性同步单一真源，address/invoice/sku/matrix 复用 TDD 落地）——确立「表单初值必须经组件 `update()` 同步内容属性」契约（序列化器反射方案实验证伪撤回）；`address`/`invoice` 固定 uid 去自增；`matrix` 修复 roving tabindex 按旧 `input.checked` 计算的首帧错位 bug（按 `rowValue` 单遍）；`invoice` 水合改声明式容器事件委托（签名去 `type`）——RED 实证顺带修复「切多次类型后方向键一次触发 3 次 oas-change」的重复监听潜伏缺陷；`packages/ssr` 单测 204、`ssr:check` 258 = 205 + 53（剩 B 2 / C 50 / enhancement 1）、DSD 三引擎 e2e 27+6、fixture 31 宿主全量、全量 17351 单测绿、release:check:test 344 绿；cdn.js 边际 +180 B（A/B 归因，A1 为 698 B 不可比），926 KiB 档内余量 +8 B 贴线 WARN 如实（发布收口统一处理）
- **feat(ssr)：白名单扩批一——commerce 12 件 + 布局占位 2 件转正（179 → 193）**：`price`/`submit-bar`/`product-card`/`member-card`/`cart`/`goods-list`/`order-list`/`order-card`/`category`/`ecard`/`logistics`/`goods-action` + `safe-area`/`status-bar` 14 件入 `@oas-ui/ssr` 白名单；新增 opt-in `ssrNestedShadowTags` 序列化器（5 件 shadow 内嵌 `oas-price` 输出嵌套 DSD——既有 179 件原路径字节零漂移，读取次数契约不变）；14 件各补最小 `hydrate()`（校验骨架 + bind，upload 同构；真水合节点同一性由 `sameAnchor` 引用断言锁死）；`cart`/`ecard` 同步原生 `checked`/`value` 属性；`ecard` 按 radio-group/segmented 先例 `isSsrRuntime()` 闸门快照不写 radio `name`、升级补写恢复互斥；无 JS 快照可见价格（嵌套 DSD）与表单初值；三引擎 DSD e2e + Next/Nuxt/Astro 19 宿主全量（Firefox 原生 DSD/polyfill 降级）绿、全量 17332 单测绿、release:check:test 344 绿；cdn.js 边际 +698 B gzip（A/B 剥离归因），926 KiB 档内余量 188 B WARN 如实；独立三标尺审核可收口（0 阻塞）
- **fix(dropdown) + docs：portal 上下文继承补齐（inheritContext + dir 镜像）与注释事实对齐**：`oas-dropdown` 是 42 个 portal 调用点中唯一未开 `inheritContext` 的组件——默认 portal 下菜单面板 `.menu-anchor`/`.item` 的 `font-family`/`direction`/`color` 继承断链退回 body 默认（三引擎实测 81 条断言 RED：RTL 容器内 direction 全变 ltr、局部字体与文字色丢失；`portal="off"` 对照正常）；补 `inheritContext: true` + `mirrorHostAttrs: ['dir']`（与 `oas-context-menu` 同契约）后三引擎 0 失败，方向性通道（HTML `dir`/`:dir()`）与排版通道（computed direction/font/color）双通道补齐；新增 `dropdown-portal-hover.spec.ts` 回归锁（三引擎绿）；`oas-select` portal JSDoc 修正（默认 on、空/非法值亦开、去掉内部编号引用）+ `select-portal.spec.ts` 头注对齐；`table/style/base.ts` `:host-context` 注释按三引擎实测统一（仅 Chromium 支持、全库仅 sidebar/log 两处兜底、主题适配走 token 继承）——零 CSS 规则改动
- **fix(deprecations)：theme-editor 隐式附带移除台账状态对齐代码实装事实**：theme-editor 隐式附带已在 theme-editor 降按需批（e8c8a4181）移除（dist/cdn/basic.js 实测 oas-theme-editor 0 次），台账原误记 `state: announced` 与 `removeIn: 2.7.5`（误导下游 2.7.3 后仍可用旧行为）→ 改为 `state: removed` 与 `removeIn: 2.7.3`（随 v2.7.3 生效），deprecations test/check/gen 全绿

- **fix(dropdown)：菜单箭头默认始终指向触发器中心投影，并修正写反的属性文档**：此前 `oas-dropdown` 箭头虽默认显示，但未设 `arrow-point-at-center` 时固定在面板正中——`placement` 采用 `-start`/`-end` 后缀对齐（如顶栏右侧 `bottom-end`）且菜单宽于触发器时，面板中心落在触发器水平投影区间之外，箭头指向旁边空白；普通居中 `bottom` 被视口边缘避让挤偏时同样与触发器脱节。现默认行为改为：只要 `arrow !== 'false'`，箭头恒对准触发器中心在面板交叉轴上的投影并按安全边距（`ARROW_PAD`）夹取（含视口避让偏移后）；与面板居中重合（差值 ≤0.5px）时不写内联 `--arrow-x`/`--arrow-y`、保持 CSS 居中兜底（普通居中未偏移场景 DOM 与像素零变化）；写一轴清另一轴、`arrow="false"` 清两轴。`arrow-point-at-center` 保留在公开属性中作兼容（非 major 不移除属性，设与不设行为一致，IDE `custom-elements.json` 类型仍为 `boolean`；`api-manifest` 与 API 表格类型列按扫描器原生规则展示 `—`）。同步修正此前中英文档正文、API 描述、CSS 注释与测试标题把该属性写反的文案；`dropdown.md` 新增 `bottom-end` 窄按钮宽菜单默认跟随 demo。回归：单测扩充并加桩矩形与实算 `style.left`/`style.top` 自洽硬断言；新增 `qa-regression/dropdown-arrow.spec.ts` 三引擎覆盖 `bottom-end` 浅/暗、视口右缘挤偏、居中、`arrow="false"`、RTL，箭头中心与触发器中心差 ≤2px 且与宽面板中心差 >10px。
- **chore(core-deps)：新增 core 依赖方向门禁（AST 解析 + 真仓库锁进 CI）**：新增 `scripts/check-core-deps.mjs`（`pnpm core-deps:check`）——用 TypeScript 编译器 AST 提取导入说明符（兼容经典 createSourceFile 与 TS 7 `typescript/sync`，覆盖静态/import type/export from/import-equals/动态 import 字符串/ImportType 类型查询；每文件 finally 释放租约并关闭 API 子进程），四类红线：上层包（@oas-ui/ui/i18n/icons/theme）含类型导入禁、相对导入逃逸 `packages/core/src` 禁、第三方与 `node:` 裸导入禁（浏览器/SSR 共用运行时契约）、`core/package.json` 三类依赖字段（含空对象）禁；`.ts/.tsx/.mts/.cts` 后缀全覆盖；`scripts/check-core-deps.test.mjs` 23 用例（2 条**真实 core 源码与 package.json 扫描断言** + 21 条临时目录合成红绿用例，每个夹具 try/finally 清理零残留）直接接入 `release:check:test`（CI 既有步骤自动覆盖真仓库锁）；RED 实证：临时 .mts 违规文件既触发 CLI exit 1 也触发真仓库锁测试失败，清理即转绿

- **fix(overlay-portal)：门户宿主 :host 样式泄漏跨组件统一治理（设施层宿主脚手架守卫）**：AST 全量审计 42 处 mountOverlayPortal 调用（44 逻辑会话）——除 sidebar 外另有 8 个调用点（9 会话：select/auto-complete/cascader/combobox/date-picker/time-picker/tree-select 七组件宿主被压成 180–240px 宽、select reserve-width 时 min-width 顶至 526px；table 过滤/tooltip 宿主被加 overflow:hidden 与圆角），多数因底色透明未显色；在 shared/overlay-portal.ts 的 fullCss 统一拼接 `PORTAL_HOST_GUARD_CSS`（13 项 :host !important 复位 display/width/height/min-width/background/box-shadow/border/border-radius/margin/padding/overflow/transform/transition），置于组件样式与 backdrop 之后、PRINT_HIDE_CSS 之前（打印后位胜与 top-layer backdrop 均实测不破）；sidebar 原有局部守卫冗余删除、三处恢复 `style: STYLE`（同时治好其字面量触发的 style-conventions 全量单测红）；注释写明级联特异度边界（不敌未来带 !important 的高特异度 :host([attr]) 规则）；新增 overlay-portal.test 2 条 + portal-host-style.spec.ts 8 条真 computed 三引擎锁（前 7 条修前 RED 6 红实证）

- **fix(icon)：icon-hint 开发期「图标未解析」假阳性告警修正**：此前只查 `lookupIcon` 内联表且只等一帧——远程库（`library`）/ `iconfont-url` 通道图标本不在该表、demo 异步 `import()` 后 `registerIcon` 或补挂属性又晚于一帧，icon 页稳定误报 9 条。现改为多通道判定（`getIconLibrary` 库已注册 / iconfont 来源 / 动态 `isResolved` 闭包）+ `ICON_HINT_GRACE_MS = 1000` 宽限窗口到期终查，宽限内已解析直接早退不排 timer；生产 `IS_PROD` 与 `dev-warn` 同原形静态剔除（生产 chunk 实测 0 提示文案）；并发同名不互相吞告警（review 抓 `pending` 集合假阴性后改各实例独立计时 + `hinted` 告警去重 + `isResolved` try 兜底）；真缺失仍在窗口后恰告警 1 次。单测扩充（假时钟双边界 + 并发同名回归，select 既有用例同步窗口契约强化非弱化）；`icon.spec` 新增多通道真实渲染 + 空态兜底用例（review 抓生产 preview 下恒真的 console 告警断言已删并注明归属）；5175 dev 实测 zh/en icon 页未解析告警 **9 → 0**（57 图墙全渲染）、注入真缺失名 ~1s 后恰告警 1 次

- **chore(build)：ui Vite 配置 import 补全 .ts 扩展名（消除 configLoader native 前瞻警告）**：`vite.config.ts` / `vite.cdn.config.ts` 的 `strip-css-comments` 导入写全 `.ts` 后缀，前置适配未来 `configLoader: 'native'` 默认模式；根 `tsconfig.json` 加 `noEmit` + `allowImportingTsExtensions: true`（根配置仅用于类型检查，包构建各有 build tsconfig 不受影响）；实测 `loadConfigFromFile` 两配置 stderr 警告由 2 处降为 0、真实 cdn 双产物构建 exit 0、根 typecheck exit 0

- **fix(attachment,bubble,message-scroller,message,pull-refresh,curtain,share-sheet,attachment-group) 等 8 组件焦点环修复**：此前 8 个组件共 12 处 `:focus-visible` 把 `box-shadow` 阴影 token `--oas-focus-ring`（`0 0 0 2px …`）写进 `outline`（7 处裸变量、5 处 `2px solid`），非法 CSS 被浏览器整条丢弃致常规模式键盘焦点环不可见；统一改为 `outline: none` + `box-shadow: var(--oas-focus-ring)`（原负 `outline-offset` 的 5 处滚动容器/紧凑格改用 `box-shadow: inset var(--oas-focus-ring)` 内嵌防 overflow 裁切），并逐文件补一组 `@media (forced-colors: active)` 合并选择器规则（`outline: 1px solid CanvasText` + `box-shadow: none`）防止 `outline: none` 合法化后高对比强制色下阴影被弃用又丢焦点环（WCAG 2.4.7，独立复核抓出并闭环）。`style-conventions.test.ts` 新增全库守卫禁止 `outline` 声明引用 `--oas-focus-ring`（支持 `var()` 内空白、块注释剥离保留行号、自测精确行号断言）防复发；新增 `qa-regression/focus-ring-token.spec.ts` 覆盖全部 12 个选择器真键盘 `:focus-visible` 焦点环与强制色回退（Chromium/Firefox/WebKit 三引擎全过）。配套收尾：① 中英 `anchor.md` 滚动 demo 段落留白调为紧凑 `min-height`（2 节 80px / 3 节 48px）并在容器末尾加无文本占位 `<div>` 提供滚动余量，全部 15 个容器可滚、点击落点不触底 clamp，且文字盒中心不越出可视窗口被 axe 误判遮挡——中英 anchor 页 axe `skipped` 保持在原基线内，`a11y-contrast-baseline.json` 未改；② 还清本批早前测试引入的 `qa:audit` 门禁超基线项（5 处弱断言改非弱断言、4 处顶层 `waitForTimeout` 改页内多次采样窗口，`qa:audit:check` 恢复 `waitForTimeout 30 / 弱断言 0` 通过）；③ 新增 `qa-regression/dropdown-portal-hover.spec.ts` 在无 `portal="off"` 补丁干扰的干净文件里覆盖默认 portal 下点击回声吸收与 Esc 关闭后不重开，anchor 焦点环键盘测试兼容 WebKit 默认 Tab 跳过链接的系统策略；④ `size.mjs` 的 `cdn.js` 与 `cdn.all.js` 两档 ceiling 由 925 KB 重定档至 926 KB（本批全量包净增约 +0.08 KB，`basis` 已分别记归因），自检与全量 `perf:size` 通过

- **docs(icons)：图标文档事实对齐**：icon.md 中英文末「图标名一览」补齐 6 个 `credit-card-*`（51→57，核对脚本实测集合与顺序均与 `iconNames` 零差集、画廊实测 57 格无空渲染、内置图名 0 未解析告警）；`packages/icons/README` 中英修正四处事实漂移（`24×24 viewBox` → `16×16` 由 oas-icon 提供 + 内联片段含 circle/rect/path 子图形非仅 path 字符串；`registerIconLibrary` 漏第一个 `name` 参数 → `registerIconLibrary(name, { resolver, ... })`；iconfont 归错通道 → 注明 `iconfont-url` 属性通道；`registerIconAlias` 补 `(alias, target)` 形参）并补列 `./icons/<name>` 单图标按需子路径

- **feat(cdn)：CDN 双形态批一——新增全量单文件 `dist/cdn.all.js`（cdn.js 语义翻转第一阶段）**：`dist/cdn.all.js` = 全量 11 族，与 `dist/cdn.js` 同入口同管线双产物构建（IIFE/minify/sourcemap 一致），去尾部 sourceMappingURL 行后两份 JS 逐字节一致（gzip 差仅 +4 B 文件名长度差）；真实浏览器隔离上下文等价探针验证 customElements 注册全集 256/256 双向差集为 0、OASUI 导出键一致（探针脚本与结果归档）；`perf:size` 增独立预算档（925 KiB ceiling + `headroomWarn` 余量预警）与双侧 fail-closed 覆盖检查（产物缺失/缺档/非 ceiling/漏预警/limit 非法均拦基线写入，self-test 54→61）；`cdn-icons` e2e 增 11 族跨族抽样（review 实抓 `?.querySelector(...) !== null` 假绿断言改 `?? null` 修复后三引擎 9/9）；`doctor` check-host 同步认 `dist/cdn.all.js` 为官方全量入口（防新文档推荐路径被误报内部 dist，补双断言测试锁）；CDN 引入文档中英加预告行（v2.7.3 起全量可固定用 cdn.all.js）；**`cdn.js` 本批语义与 limit 一字未动**——语义翻转（全量→通用）排期 v2.8.0 独立批次，迁移路径已公告
- **fix(dropdown)：修复 `trigger="click hover"` 下点击回声误关、悬停定时器竞态与关闭后自动重开**：`trigger` 多选声明支持 `"click hover"` 共存，此前存在三类缺陷：① `toggle()` 未区分打开来源，鼠标悬停已展开菜单后再点击触发按钮会直接切为关闭（且鼠标仍停触发器上不再触发 `mouseenter` 导致菜单关死）；② 定时器竞态（`mouseenter` 后 `hover-delay` 内已 click 打开，迟到的悬停定时器把已开菜单误标为 `openedByHover` 使下一次点击关闭被误吸收；`mouseenter` 后快速先开后关，迟到的定时器把菜单重新打开）；③ 悬停菜单经 Esc/选中项关闭时 portal 回收把面板插回宿主，指针仍停在原坐标触发浏览器合成 `mouseenter` 导致约 `hover-delay` 后菜单自动重开。现 `toggle()` 统一作废未触发的悬停待开定时器，并在「已打开且由 hover 展开且含 click 触发」时吸收该次点击回声（保持打开、不重复派发 `oas-open-change`、不抢焦点，再次点击正常关闭）；悬停待开定时器回调先清句柄且在菜单已开时早退不覆写来源；新增 `hoverSuppress` 抑制位——仅真实从开到关迁移时置位，在指针真正离开「宿主 + 面板」联合区域或用户点击触发器时解除，期间忽略合成 `mouseenter`（初始挂载即关闭态不置位，首次悬停不受影响）。纯 `click`、纯 `hover` 与 coarse 触屏 tap 路径零行为变化，公开属性/d.ts 零漂移；单测 118 条全绿、`qa-regression` dropdown 三套件双引擎 70 条全过

- **docs(anchor) + fix(anchor)：官方滚动 demo 内容高度补全使示例真实可滚，并修复键盘焦点环被非法 outline 值丢弃的问题**：`anchor.md` 中英页 12 个滚动容器内 `<p>` 补自然 `min-height` 段落留白（不改文案/id/结构），此前 `target-offset` 虚线落点、`block=center`、`animation=false`、立即定位、`offset`/`bounds`、事件与基础子元素通道共 7 个容器 `scrollHeight === clientHeight` 完全不可滚、另有 4 个容器余量仅 62~82px 不足以演示多节高亮迁移；修复后全部容器 `maxScroll` 充裕（266~698px）且不触底 clamp，落点虚线与目标顶盒对齐误差实测 0px；`qa-regression/anchor.spec.ts` 新增 3 条官方页真点回归（全页 `scroll-container` 可滚护栏、关键落点真点几何、受控与 offset/bounds 手动滚动边界）锁定；另将 `[part='link']:focus-visible` 的 `outline: var(--oas-focus-ring)`（`--oas-focus-ring` 为阴影值，作 outline 非法被 UA 丢弃导致常规模式焦点环不可见）修正为 `box-shadow: var(--oas-focus-ring)`，保留 forced-colors 实线 outline 兜底，补单测守卫与键盘焦点 e2e

- **fix(anchor)：修复点击目录项平滑滚动只滚几像素即停、高亮跳回上一节的问题**：此前点击后逐帧滚动触发 scroll 联动高亮，写回 `active` 属性引起 `update` 无条件重建滚动监听（`attachSpy`→`detachSpy` 取消 `scrollRafId`），把刚启动的动画自行取消并回改高亮；逐帧 `window.scrollTo(0, y)` 未指定 `instant`，在页面 CSS `scroll-behavior:smooth` 下与原生平滑互相重启并清零横向滚动；手算落点绕过目标 CSS `scroll-margin-top` 致标题落到固定头遮挡区；断连清理由一次性 `onCleanup` 注册，二次断连漏清监听。现改为：平滑动画期间抑制滚动高亮抢占（`animating`/`hold`）、`detachSpy` 不再取消滚动动画帧、`attachSpy` 幂等仅在容器变化时重绑、落点后保持目标高亮直到用户滚离落点（容差 2px）或外部改写/移除 `active`；逐帧与立即定位统一走显式 `behavior:'instant'` 并保留横向滚动位置；`block=start` 未显式设 `target-offset` 与项级偏移时尊重目标 `scroll-margin-top`（与原生锚点定位一致）；滚轮/触摸可主动打断动画并交还当前视口高亮，支持 `prefers-reduced-motion` 立即到位；改由 `disconnectedCallback` 覆写保证每次断连都停动画摘监听、重连恢复 spy；容器 `nearest` 可见性判断统一按相对可视口坐标计算（修正原容器内容坐标比较偏差）。新增单测与 `qa-regression/anchor.spec.ts` 真浏览器回归（视口/容器 `scroll-behavior:smooth` 落点与单次 `oas-change`、途中改属性不中断、`animation=false` 立即到位且保留横向滚动、滚轮打断、受控 `active` 接管、断连重连），三引擎回归通过，`cdn.js` 体积预算内通过

- **feat(icons)：内置图标增补——主题切换三件套 sun / moon / monitor（54 → 57）**：补齐主题开关场景标准三态图标（对应 config-provider `theme` light/dark/system 三态），宿主做三态主题切换不再自绘 SVG；三枚原创 path 对齐既有集风（16 网格、currentColor 着色；sun/monitor 单描边 1.5 + `fill="none"` + round 连接）：sun = 居中圆 + 8 短射线（45° 均布，内径 4.9/外径 6.6）；moon = 双弧单 path **实心**月牙（`fill="currentColor"` 渲染，几何同描边版：**40° 斜置**，双角连线相对竖直向右上倾 40°——真实月牙姿态，天文上为傍晚蛾眉月朝向；外弧经左缘 + 内弧内凹夹出月牙，沿倾斜对称轴厚度 3.9，e2e getPointAtLength 800 段采样 + 圆环/透镜/错角度负向判红固化防回归；实现中自抓初版内弧 sweep 方向错成圆环缺陷，单测锁精确 d）；monitor = 圆角屏 + 支架底座（跟随系统态）；**真相源纪律**：`svg/*.svg` 为唯一真相源（`generate.mts` 全量生成 .ts/barrel/registry）——初版只写 .ts 漏写 SVG 源，用户重启 dev 触发 predev 生成器重建被抹（本批根治：补 SVG 源 + 官方 generate 幂等验证 + 隔离副本重跑零漂移）；单测 5 条（moon 精确 d 锁 + sun 角度/半径等距加固）+ icon spec 三引擎 15/15 零重试（含图标墙异步等待 flake 根治 + moon 几何厚度浏览器断言）；链归因（cdn.js +216 B gzip / 全量入口链 +708 B，A/B 脚本与 JSON 归档）——**cdn.js 余量降至 291 B（924.72/925 KB），下批全量内置内容须先减重或重定档**；独立 review 七面全核（moon 几何 W3C 端点参数化实算复核、生成物零手改、归因数字逐项对账），零 Critical/Important 收口

- **fix(sidebar)：portal 宿主被组件 :host 样式命中——视口左缘悬停色条修复**（用户实报 bug）：`oas-sidebar` 三处 `mountOverlayPortal`（折叠 flyout / 移动抽屉 / 移动触发钮）传全量 `STYLE`，其 `:host` 几何/底色规则（width 220/64px、侧栏底色、width 过渡）在宿主 shadow 内命中宿主自身（flyout 会话镜像 `collapsed`），宿主 inline `fixed inset:0` 过约束忽略 right → 被压成 64/220px 宽、满屏高、带侧栏底色、钉视口左缘的色条（暗色下形似滚动条；悬停 flyout 开现、收起即消）；修法 = `PORTAL_HOST_GUARD` 守卫块（`:host` 几何/底色 `!important` 归位，面板自身 fixed 定位零影响，`:host(...)` 后代规则不受影响）拼入三处调用点；e2e 固化三条宿主锁（透明 + 满视口 + 无 width 过渡；flyout 用例修复前 RED 实证底色条 `rgb(244,244,245)`，drawer/trigger 经 review 加固 transitionProperty 判别断言——退回裸 STYLE 必红实证）；独立 review 六面无产品问题（12 组 :host 规则逐条核对、print 隐藏保留实证、`display:block!important` 封闭性评估）；守卫注释记镜像属性前提（新增镜像须同步扩守卫）

- **feat(navigation)：新增 oas-sidenav 站点导航链接树（Light-DOM 增强型终态架构）**：组件直接 `extends HTMLElement`（无 Shadow DOM），服务端用 `@oas-ui/ui/navigation/sidenav/render` 纯渲染出口（`renderSidenavHtml` + `renderSidenavStyleTag`，裸 Node 零 DOM 依赖）直出导航子树与样式——无 JS 时面板全展开、链接原生可点；浏览器加载后原位接管（节点身份不变），挂 `.is-enhanced` 启用 grid 0fr/1fr 折叠动画与 chevron 旋转（`:dir(rtl)` 双向），收起面板 `inert` 收敛焦点，样式标签全文档去重注入；纯 CSR 空标签复用同一模板。`items`/`value`/`expanded` attribute + property 双通道：`value` 增量移动 `aria-current="page"`（至多一个）、`expanded` 程序化写只同步不派发、用户点击开合才派发 `oas-expand-change`（bubbles + composed）、仅 `items` 变更重建内部 DOM；`expanded` 缺席按当前 `value` 命中叶子的祖先分组播种。无障碍：无 `role="menu"`/menuitem 语义、链接天然 Tab 序、分组 `aria-expanded`/`aria-controls`、id 由宿主 id 前缀 + 索引路径派生多实例不冲突、`href` 协议白名单过滤（`javascript:` 不输出）+ 全转义防注入；公开 `--oas-sidenav-*` CSS 变量 29 个（颜色全走 token，暗色自适应）。默认皮肤：无竖向导轨线、子列表逻辑起点缩进（`--oas-sidenav-indent` 默认 16px）、当前页淡底胶囊 + 胶囊内左侧 3×14px 短指示条、顶层分组 10px 呼吸间距（`--oas-sidenav-section-gap`）、无图标/未知图标不输出图标槽位（纯文字组名紧凑对齐）。注册面：全量入口 + navigation 族包 + `@oas-ui/ui/navigation/sidenav/render` 独立出口（Node 构建期直出用）；SSR 分类新增 `enhancement` 独立形态（`not-ssr.ts` 登记说明：服务端专用渲染函数直出 + 客户端原位接管，不走 DSD 快照渲染器），ssr-matrix 刷新（258 行 = 179 白名单 + 79 不 SSR）；中英文档页 5 DemoBlock（预渲染/CSR/受控/嵌套禁用外链/主题定制）+ 侧栏与总览页登记；单测共 72 用例（含纯 Node 渲染与防漂移）+ `qa-regression/sidenav.spec.ts` 浏览器回归；另支持布尔属性 `tree-lines`（property `treeLines`，默认关闭）开启分组竖向连接线，纯样式驱动无 JS 亦生效

- **docs(ssr)：不 SSR 定态口径——78 个长尾组件三分类审计**（挂账⑤销账）：**A 可转正 26**（数据 property 已走/可走 JSON attribute 双通道或纯 attribute，note 逐条写转正路线照哪个先例——纯展示六件/commerce 八件/关闭态直出三件/复杂数据三件/表单工具六件）/ **B 条件可转正 2**（oas-number-keyboard：random 洗牌 Math.random 在渲染路径，需先定「SSR 段自然序 + 升级后重排」语义；oas-page-loading：open 直出需先定 portal × SSR 语义，机制已具备——mountOverlayPortal 有 SSR 拒挂守卫、modal open 直出先例同构）/ **C 真不能 50**（31 subcomponent 无独立快照语义 + 5 命令式 + 1 dev-tool + 10 client-only + 3 新定态 map-drill/map-points/password-strength，逐项理由落 note 行号证据）；`not-ssr.ts` 头注释定态口径段 + 31 条 note 改写（只注释零行为）+ docs/ssr.md 定态节 + ssr-matrix 生成物刷新（257 = 179 + 78 不变）；独立 review 六面全核（A 类抽样 10 件源码实证 note 全部属实），零 Critical/Important 收口；A 类 26 件转正清单按收益排序待立项

- **perf(size)：cdn.js 贴线余量预警机制**（挂账⑥销账）：dist/cdn.js 档新增 `headroomWarn` 维度——gzip 距档上限余量 < 8 KB（`CDN_HEADROOM_WARN_BYTES`，一批基础链能力典型增量 2~6 KB + 缓冲）时打醒目 WARN 含行动指引（下一批基础链能力前先立项减重或申请重定档，勿静默贴线）；预警不是失败（不触发预算 FAIL、基线 JSON 行为不变）；纯函数判定 + self-test 9 条红绿临界断言（恰 8 KB 不出 / 8 KB−1 出 / 超预算归 FAIL 管）；当前实态触发预警（920.7 / 925.0，余量 4.3 KB）

- **docs(popover)：same-width 与触发器同宽 demo 补块**（scenario D 类终态复核唯一尾巴销账）：popover.md/en 新增「与触发器同宽（same-width）」小节——下拉筛选面板两行对照（短内容拉齐 220px / 长内容裁到 90px 换行收进，紧邻「宽度定制（width）」形成自动等宽 vs 显式定宽对照），「显式 width 优先」优先级句入边界说明；preview 量测实证（trigger 220 = panel 220、min-width 归零 200→0；trigger 90 = panel 90，长内容换行拉高 213px）+ 亮暗双截图识图终审；既有 same-width 回归用例复跑通过

- **test(e2e)：bottom-sheet 真鼠标慢速拖拽覆盖补洞**（批 B 挂账销账）：dragSheet 合成通道之外补真指针路径——`page.mouse` 按把手中心命中（真命中测试 + 原生 pointer 事件序列），拖拽中双采样断言跟手位移≈指针累计位移（toBeCloseTo 内含零位移假绿拦截）+ 单调递增，松手后回弹归位/open 在场/零 close 强断言链；速度安全由步距数学保证（3px/步 × 最坏 dt 8ms = 0.375 < 0.5 FLICK 线，对照批 B 误诊根因 6px × 9ms = 0.67）；webkit ×10 压测全首过（日志归档）；review 零 Critical/Important 收口

- **test(e2e)：挂账小项批 B——3 例单引擎偶发观察项根治**（demands 12-23 三条「复发再查」销账）：① bottom-sheet 顶缘（webkit 压测 2/20 复现，指针轨迹埋点实锤：真鼠标 CDP 步进 dt=9ms → 0.67px/ms 误触 flick 快滑判定——测试激励歧义非组件缺陷）：激励改 dragSheet 合成通道（30px/1000ms，「慢速」成为激励定义）+ dragSheet 泛化 portal/原位双路径把手（9 个既有原位调用方零行为变化）；② wcag22 tag 热区（firefox 压测 6/20 复现，哨兵三连——readiness 门对 synth 用例直接放行，满载 chunk 迟到探针空转）：门禁改等 `customElements.get` 注册（注册是升级前置事实）+ 门预算 15s→30s（压测实证注册重尾，正常路径 <1.5s 提前解除）；③ dropdown spinner（chromium 负载型，53 次压测未复现——观察链 4 次 CDP 往返跨 demo 的 1500ms 恢复窗）：两段观察原子化（谓词内单任务快照 items 属性 + 穿透两层 shadow 元素态，判定取值同帧，断言集更全）；修后压测 20/20、20/20、30/30+54/54 首过；断言逐条语义等价映射（review 抽验无弱化无恒真）；独立 review 零 Critical/Important 收口

- **test(e2e) + perf + fix(barrage)：挂账小项批 A**（demands 销账 3 项）：① perf:size/render-bench 基线写入器落盘改经 biome stdin 格式化（pretty 输入 + biome = 与已提交基线逐字节一致、format:check 免手动跟进、cwd 固定仓库根，实测幂等）；② 同款 flaky 面统一——`helpers.ts` 新增共享 `waitForHydration`（等 Vue `#app.__vue_app__` 信号 + polling 250 解耦 rAF 饥饿，demo-source 改为共享导入防双份漂移）+ `up()` 与 misc/demo/barrage 各处 waitForFunction 补 polling 250（修 review 实抓的 options 误传 arg 静默失效）；③ oas-barrage 重连定位 epoch 五处 `Date.now()` → `performance.now()`（免系统时钟跳变影响负延迟定位，TDD：系统时钟拨快 1 小时重连仍按实际流逝定位，RED→GREEN 实证）；review 2I 2M 全闭环

- **test(e2e)：flaky 根治批（三条复发观察项，诊断→压测取证→语义不变量→修前后对照）**：barrage 断开重连（firefox 负载型）——读位移/记时戳/摘挂合并单 evaluate 原子化（两轮 CDP 间隙归零）+ waitForFunction 解耦 rAF（polling 250）+ 新增负延迟机制锚点（幅度 = 摘挂前进度 + 摘挂时长，容差 150ms = x 断言 30px 时间等价，残差口径 = mount→首帧一帧级延迟），RTL 同修；demo-source icon CDN 块（firefox 1/25 压测复现）——等 Vue hydration 信号 `#app.__vue_app__`（Vue/VitePress 源码核验语义）+ 折叠钮改 host dispatchEvent 通道（坐标位移免疫），同文件 4 处 toggle 统一；table 切片回填行高（webkit 6/20 压测复现、恒差 −54/−72 非抖动）——根因 = 文档站 web 字体落地前回退字体度量基线虚高，基线改几何静默采样 + `document.fonts.ready` 确定性门 + 回访轮询收窄 1s；修后压测 40/40（firefox）/ 15/15（webkit）首过；禁只加超时/重试、禁弱断言退化（qa:audit 门禁佐证）；「负载型不修组件」判定经独立 review 核验成立（组件零 rAF，flake 属测试测量伪影）；独立 review 两轮（第 2 轮实抓修复批单位错位回归并闭环）；同款未修项记入挂账
- **feat(map)：oas-map SSR 白名单化（SSR 矩阵 178→179）**：`geojson`/`values`/`insets` 接入 JSON attribute 双通道（照 table 先例进 observedAttributes；property setter 反射 attribute + 源标记短路保 drill 的 values 引用同一性契约；attributeChangedCallback 统一解析、非法 JSON 容错 devWarn）；`bind()` 加 `isSsrRuntime()` 守卫（SSR 段不挂 RO/异步面，水合后正常重挂）；`@oas-ui/ssr` 白名单 + TAG_ENTRY 接入（ssr-dsd fixture：禁 JS 快照逐项可见 + upgrade 几何零漂移逐字段断言；同数据两次 renderToString 逐字节一致含 legend+insets）；Next/Nuxt fixture 各加 map 快照用例（含逐 locale 断言，12/12 三引擎）；`oas-map-drill`/`oas-map-points` 维持 pending 并注明理由（loadLevel 函数字柄 / map 元素引用属性不可序列化）；docs ssr.md/ssr-matrix（257 = 179 白名单 + 78 不 SSR）/api-descriptions（三属性移 attrs 双通道文案）/map.md 同步；独立 review 运行期复现攻击双通道环路失败（设计自证），零 Critical/Important 收口

- **feat(map)：oas-map 插图小窗（insets，基础链能力增补）**：`insets` property 注入 1–2 个附属放大视口（宿主指定经纬度区域/角位/宽度/标签），窗内对同一份 geojson/values 独立投影帧渲染、区域外要素不渲染；窗内区域全交互（hover 高亮/title/点击——`oas-region-click` detail 附 `inset` 与 `insetIndex`）；主图对 inset 区域画虚线指示框；非法项跳过 + devWarn 一次；点击委托收敛至 wrapper（主图+小窗统一通道，既有 detail 语义零漂移）；forced-colors/direction/reduced-motion 同口径；文档中英加「插图小窗（insets）」节（世界图 + 低纬环带放大窗演示）；单测 192（inset 纯函数 15 + 组件 8）+ qa-regression ⑩ 真浏览器回归（整数深内点探针十字邻域全命中、指示框与投影帧逐值一致，三引擎 36 用例）；map 链实测 25.0 KB / 16 文件（档 28 KB 内，WARN 解除）

- **perf(i18n)：slices/data 域切片收口批（10 域全迁 + resource 真实建域）**：域映射扩至 10 具名域（+resource/scheduler/jsonViewer/diffViewer/kanban/image，建域口径 = ≥12 键且消费方收敛）；28 个 data 族入口全部迁出聚合壳（专属域 11 + core 16 + tree 特例双域 core+table——其全选标签真实复用 table.selectAll）；聚合壳保留（仅 i18n 根入口与测试消费）+ 聚合壳回退回归锁（RED 实证）；链收益：table/edit -3.6 / json-viewer -3.8 / diff-viewer -3.8 / map -1.7 KB（map/drill WARN 解除）；cdn.js 重建实测 920.7 KB（档内，键集零变化）；cdn-i18n 重写器 camelCase 域名修复（e2e 实抓）；新增 7 条用户可见 zh 文案锁；独立 review 归因三处全部闭环

- **fix(map)：世界图中国要素几何补全与绘制顺序校正（两份 world fixture）**：`world-110m.json` 管线中国要素几何补全（3→13 面、南缘 3.40°N，与 world-simplified 同源指纹一致）；两 fixture 的 China 要素均排至数组末位（最后绘制）——邻国粗化多边形不再压住中国低纬环带，hover/命中归属中国（低纬环带真实坐标 e2e 固化，三引擎 33 用例）；数据层完整性护栏（China 拓扑面数 = 13）+ 单测护栏（低纬环 ≥6 / 最南缘 3.4°N）+ 像素级改前后 diff 实证

- **perf(i18n)：slices/data 按组件域细分（gantt 链 -2.7 KB / table 链 -2.7 KB，单链口径）**：`@oas-ui/i18n/slices/data` 由单一大切片拆为 `data/{core,gantt,table,chart,map}` 域切片 + 全量聚合壳（并集 = 原 218 键零丢键、零文案变化、既有消费者向后兼容）；gen-slices 管线新增 `DATA_KEY_DOMAINS` 域划分映射（单一真相源）；仅迁移两高收益消费方（gantt 入口 30 键域切片 / table 入口 25 键含 dynamicInput）；独立 review 实抓 resource 误归 gantt（运行期闭包 0 命中，归位 core、gantt 再降 137 B）与恒真测试路径（改 registry 直引 + RED 实证）与 sideEffect 记账假绿判据（改目标入口实际注册键集 + 哨兵断言）——全部闭环；`package.json` 显式补 `./slices/data/*` 导出（Node/Vite/TS 双 mode/自研解析器五方实测）；新增 data-domains 回归锁（并集/互斥/前缀/聚合等价）与 gantt 空态、table 分页 zh 文案 e2e 断言；覆盖判据升级后 161 入口全绿

- **feat(map)：oas-map 三批——投影选项与 TopoJSON 输入（独立子路径按需）**：`map-geometry` 抽象原始投影型 + 模块级注册表（`registerMapProjection` / `resolveMapProjection`，同名覆盖、未注册 devWarn 一次回落墨卡托），`oas-map` 新增 `projection` 属性（缺省 mercator **零漂移**——随机 40 帧 800 点逐 path 比对实证）；`@oas-ui/ui/data/map/projections` 子路径 import 即注册 `equirectangular`（等矩形）与 `natural-earth`（标准多项式，系数注释注明来源），re-export 注册 API + `mercatorRaw`（宿主可注册自定义投影/恢复内置）；`@oas-ui/ui/data/map/topojson` 子路径 `topoToGeo` 纯函数（arcs delta 解码 + 量化反解 + 负索引反向拼接 + 接点去重闭合 + Polygon/MultiPolygon 含洞 + properties 透传 + 退化环丢环保留要素 + 非法输入 null 容错五则）；fixture world-110m（world-atlas countries-110m 重编码版：反子午线环切分 + 完整区划并环，管线固化可复现）；文档中英加「投影选项」（oas-segmented 真切换 demo）与「TopoJSON 输入」两节 + region-key/adcode 演示节；单测 167 用例（投影数学手算/注册表/零漂移/topoToGeo 全路径与容错）+ qa-regression 30 用例三引擎（投影切换真点击帧高确定性 / topojson 176 面着色 + 岛内点 isPointInFill 几何命中中国 + 反色带 DOM 防护）+ demo-coverage 两条补齐（COMPONENT_STEPS 点击配方 + legend/locale/region-key 真实演示）；新立 `data/map/projections`（1.9 KB / 档 2.2）与 `data/map/topojson`（1.9 KB / 档 2.1）两独立预算档，四子路径补登 L3 登记表（helper 型）；基础链 25.2 KB（+514 B 注册机制，贴预警线、归因入 basis）；独立 review 9 项发现（反子午线色带/来源口径/project() 文档/basis/L3 登记/容错边角）全部闭环

- **feat(map)：oas-map 二批——钻取编排与气泡标注层（独立子路径按需）**：`@oas-ui/ui/data/map/drill` 的 `<oas-map-drill>` 组合件——宿主注入初始 `geojson`/`values` + `loadLevel(key, properties) => Promise<GeoJSON|null>` 下一级数据源，消费内部 `oas-region-click` 换级（层级栈 + 面包屑任意级回跳 + 返回上一级 + 透明度渐变过渡（reduced-motion 关）+ loading 态（aria-busy + spinner + 降透明））；并发守卫（epoch 指针：回跳 / 数据换新 / 钩子换新即作废在途响应并**立即**解除 loading——永不 resolve 的宿主钩子无悬挂 spinner）；`loadLevel` 失败 / null / 抛错保持现状并 devWarn 一次；内部事件 stopPropagation 拦截 + drill 边界单次 re-dispatch（detail 附 `level`，契约：宿主监听用默认冒泡阶段，捕获阶段会双收——文档已注明）；`@oas-ui/ui/data/map/points` 的 `<oas-map-points>` 气泡层——`map` 属性松绑定（零值引用不进链）、监听 `oas-map-render` 用 `project()` 帧定位、半径 6–18px 按 value 线性（无值中档）、token color-mix 同族配色、整层 pointer-events:none 仅气泡可交互、换绑解绑 + 断开重连重挂监听；oas-map 本体小增量（基础链 24.9 KB / 28 KB 档内）：公共方法 `project(lon, lat)`（当前渲染帧 px 坐标）+ 每有效渲染帧派发 `oas-map-render`（detail 含 `svgWidth/svgHeight/project`，供任意覆盖层同步）；i18n 16 语言补 `map.drillNav/drillRoot/drillBack`；文档中英各加两节（广东省市级下钻演示 fixture 31KB 运行时 fetch + 主要城市气泡演示）；单测 124 用例（drill 23 + points 17 + 本体含 project 帧语义 / 竞态守卫 / 重连跟随）+ qa-regression 21 用例三引擎（真点下钻换级 / re-dispatch 单收 / 气泡穿透命中）；新立 `data/map/drill`（28.6 KB / 档 32 KB）与 `data/map/points`（16.2 KB / 档 18.5 KB）两独立预算档；两子路径不进全量入口与族包（tree-shaking 边界即批次边界）

- **feat(map)：新增 oas-map 数据地图（choropleth）一批 MVP**：纯 SVG 零依赖分区着色地图，与 `oas-chart` 同族的自研渲染。`geojson` / `values` property 注入（区划边界与业务数值全部宿主外置，组件零区划数据自带），`region-key` 属性指定区域键（默认 `name`，可指 `adcode` 等）、`bins` 属性 2–12 分级配色（非法回退连续）、`legend` 属性控制色阶图例（默认开）、`colors` 渐变端点覆盖；墨卡托投影按数据包围盒自适应，投影/路径生成/色阶收敛 `data/map/map-geometry.ts` 与 `color-scale.ts` 纯函数模块（同输入逐字节确定）；悬停高亮 + 每区域原生 `<title>`（区域名 + 数值走生效 locale 的 `Intl.NumberFormat`）+ 点击派发 `oas-region-click`（`detail` 含 `key` / `properties` / `value`）；svg `role="img"` + i18n 16 语言 `map.ariaLabel` / `map.noData` 缺省文案；空 `values` 纯底图、非法 geojson `devWarn` 容错不抛错；全部颜色走 CSS 变量 token（含暗色变体，色阶为 `color-mix()` 表达式随主题自适应），`direction: ltr`、`prefers-reduced-motion` 关动画、`forced-colors` 系统色映射，`fill-rule="evenodd"` 洞环与嵌套岛保留；数据帧 px 直出 + `ResizeObserver` 重渲染（规避 Chromium shadow root 内 SVG viewBox 缩放命中测试失效的引擎缺陷，点击/悬停/原生提示全走原生命令通道）；注册面：`@oas-ui/ui/data/map` 子路径 + 全量入口 + data 族包 + overlay-portal `region-click` 转发 + SSR pending 登记（property 通道，白名单化为独立批次）；中英文档页 4 DemoBlock（世界地图 / 连续色阶 / bins 分级 / 无数据回退）+ 演示数据运行时 fetch（中国区划来自公开 DataV.GeoAtlas、世界国界来自 Natural Earth，数值均为演示数据）；单测 75 用例（投影/色阶/容错/locale/确定性/内容 ⊆ 可视窗与数据占比通杀断言/RO-rAF 生命周期）+ `qa-regression/map.spec.ts` 真点击/悬停回归 12 用例三引擎（含小 bbox 区域点击 detail 断言、悬停高亮 computed style 前后对比、多 demo 回归）；性能新立 `data/map` 独立预算档（实测 24.7 KB / 15 文件，上浮约 13% 定档 28 KB，二三批能力独立子路径另立档）

- **refactor(families)：theme-editor 自族包基座降为按需（仅 framework 族内联，子路径显式引入；deprecations 台账已登记）**：theme-editor 不再随 basic/commerce/conversation/data/feedback/form/layout/navigation/overlay/workbench 十个族包的基座隐式附带（族包基座内联收敛为 config-provider/app 两件），仅 framework 族包保留内联；CDN 消费方需用时显式加载 `dist/cdn/framework.js`，ESM 消费方按需 import `@oas-ui/ui/framework/theme-editor` 子路径，中英文 getting-started 指南与废弃台账（package-export 面）同步登记迁移路径，其余组件 API 面不变

- **perf(ui)：date-grid 拆离 locale 统一收口断开 resource/level 瘦链基座连带 + 运行时死导出清偿**：① `resolveLocale`/`dateTimeFormatProbe` 自 date-grid 拆出独立 `shared/resolve-locale.ts`（统一收口约束注释随函数迁移），calendar/date-picker/time-picker/gantt/scheduler/resource/statistic/number-animation 8 个消费源文件与 `date-grid.test.ts` 改 import 源——resource/level 瘦链不再连带 element-locale→config-context/locale-tag/i18n registry 基座（6 件共 8.7 KB 出链），实测 17.7→8.9 KB（-49.7%），性能预算档按新实测重定 18→10 KB（兑现该档 basis 中「拆纯日历/locale 两层收窄」的预告）；对外 API 面零变化（`api:check` 过，level 链闭包 6 文件基座零残留）；② 运行时死导出清偿 59 符号 / 27 文件（只去 `export` 关键字保留声明与 JSDoc：theme/oklab 11、gantt-utils 9、list-row-ops 8 等重灾区；`qa:dead-exports` 运行时候选 65→6，剩余 6 个保守跳过——2 个有真实消费方（`whenTagDefined` 28 页 / `onUpgraded` 14 页文档页运行时消费且有守卫测试固化）、4 个全仓零引用但属能力查询/语义工具面保守保留（仍留在 qa:dead-exports 报告））；③ 重复串外提（`:host` hidden 块 / z-index calc / SVG 命名空间）实施后实测 gzip 负收益（fullEntry +5.4 / cdn.js +23.4——gzip 字典窗口使文件内重复串边际成本趋零，而常量 import + 插值为净增字节），已完整回滚零残留（翻案条件：构建期宏替换 / 编译时字符串共享方案）；验证：全量单测 16975 绿、全量 e2e 10068 绿、typecheck / format / api:check / qa:audit:check（阈值模式）/ dist CSS 注释零残留全绿，浏览器实测 statistic `de-DE` 千分位与 calendar zh/en 周起始 locale 三级链

## [2.7.2] - 2026-12-22

- **feat(chart)：oas-chart 新增数据点常驻标签、指针仪表盘（`type="gauge"`）与转化漏斗图（`type="funnel"`）**：① **常驻数据标签** `options.label`（布尔或 `{ show, position }`，缺省关闭、既有九型渲染零漂移）——折线/面积/雷达点上方（可 `bottom`）、柱顶外侧（可 `inside` 对比色）、横向条右端（可 `inside`，右缘按默认文案自动加大不越出 viewBox）、饼/环/极区扇区外侧（可 `inside`，过小扇区跳过防叠字），密集点按估算文本盒做确定性贪心碰撞抽稀防叠字；新增 `labelFormatter` property（与 `tooltipFormatter` 同协议：ctx 带真实 `seriesIndex`/`seriesName`/饼系与漏斗 `percent`，返回纯文本防注入，异常回退默认文案，标签关闭时零调用惰性求值），数值文案走生效 locale 千分位（最多 2 位小数）；② **指针仪表盘**——单值读数（`series[0].data[0]`，标题取 `labels[0]`），180° 上半圆轨道 + 数值弧（large-arc 恒短弧过顶）+ 4 等分刻度线/值 + **摆锤式长三角指针（默认，`options.needle` 可切尖朝外细针 `pointer`）**+ 轴心圆 + 弧心数值与分类标题（缺省显示，`label:false` 同时隐藏两者），量程 `options.min`/`max`（默认 0–100，越界夹取、非有限或 `max<=min` 回退），刻度值走 `formatTick` locale 口径，分块刻度带（`options.segments` + `bandColors`，块间 4° 间隙、可量程色阶）；③ **转化漏斗图**——单系列多阶段自上而下居中梯形，相邻阶段顶/底宽衔接、宽度按 `value/max` 等比（0 值给 2px 细条、负值夹 0、非有限按 0），逐阶段循环 token 配色，`title`/`options.tooltip`/`labelFormatter` 带相对首阶段整数转化率，标签按层宽自动内外（可强制）并过碰撞抽稀、外侧右缘夹取防越界；④ **工程**：纯几何/布局算法抽 `data/chart/chart-geometry.ts` 零 DOM 模块（SSR 逐字节确定），i18n 16 语言补 `chart.gauge`/`chart.funnel` 缺省 aria 文案，SVG 恒 `direction:ltr`、暗色走 token 变体、读数本体不做入场动画；中英 `chart.md` 增三节（独立 DemoBlock：折线/柱状标签开关、labelFormatter、67.92 仪表盘、7 级招聘漏斗）+ 边界与降级说明；新增纯函数 27 用例 + 组件 60+ 用例 + 浏览器回归（饼标签象限、gauge 结构、funnel 衔接与转化率、标签零漂移面），`perf:size` 预算内零上调

- **fix(tooltip),docs(tooltip)：修复自定义箭头 `--oas-tooltip-arrow-width` / `--oas-tooltip-arrow-height` 非等宽高时旋转矩形畸变的问题**：此前箭头直接将矩形 `width: W; height: H; transform: rotate(45deg)`——`22×8` 旋转后外接盒达 `21.2×21.2px`（宽扁变胖菱形且压触发器），`8×20 + radius 3px` 四顶点偏心、尖端实为矩形圆角（窄高变歪斜疙瘩）；现保留未显式设置宽高 token 时的默认 `12×12` 旋转方块路径不变（锚点间距/窄气泡圆角封顶等既有契约零漂移），一旦显式设置 `arrow-width` / `arrow-height`（非 `merge`）即切换为真实三角几何：`clip-path` 裁出底宽 `W` × 高 `H` 对称三角、底边贴齐面板边，`radius > 0` 时仅对尖端做二次贝塞尔圆角（底角保持直角无缝贴合），三角探出量超过 `offset` 时自动抬高主轴间距（至少留 2px 不压触发器），并适配 `align-offset` / `side` / `arrow-point-at-center`；中英 `tooltip.md` 补明两种形态契约，新增单测与四向浏览器几何回归，并同步 `overlay-arrow.spec.ts` 中 tooltip 自定义箭头的贴边外探（`-H`）与尖端 `clip-path` 圆角断言（默认旋转方块与 `merge` 路径断言不变）

- **fix(form-item)：修复下方帮助文案与校验错误/警告提示紧贴上方控件（0px 间距）的问题**：`.control` 内 `<slot>` 与 `.help-text` / `.error-text` / `.warning-text` 均为普通块流且未设顶部间距，实测提示文字直接贴住输入框或按钮下边框；现三类提示统一补 `margin-top: var(--oas-space-1)`（4px，对齐 `oas-input` 内部提示与 `.field` 标签间距），控件与提示间及 help 与错误并存时均保持 4px 呼吸感，不改 `.control` 布局模式、行内多控件并排不受影响

- **docs(components),docs(guide)：为 10 个移动端形态组件新增 `Ⓜ` 标识与选型图例**：在文档站中英侧栏与「组件总览」为 `safe-area` / `status-bar` / `pull-refresh` / `bottom-navigation` / `swipe-cell` / `number-keyboard` / `bottom-sheet` / `picker` / `share-sheet` / `goods-action` 统一追加 `Ⓜ` 徽标（`index-bar` 为 Pointer Events + 键盘双端通用索引件，`search-bar` 为原生 search 输入 + `hide-cancel` 可隐藏取消钮的双端搜索组合件，桌面字体/素材索引与电商/内容站头部搜索同样适用，均不标注 `Ⓜ`，并同步拓宽 `index-bar.md` / `search-bar.md` 中英定位说明）（显式指定 `Segoe UI Symbol` / `Noto Sans Symbols 2` / `Apple Symbols` 单色符号字体栈，防止部分 Chromium 内核回退到 `Segoe UI Emoji` 彩色字体导致徽标变蓝且忽略主题色；颜色跟随明暗主题 token 且对比度达 WCAG AA，RTL 逻辑间距）；「组件总览」与「移动端适配」指南（中英）补图例与名单说明——`Ⓜ` 表示推荐移动端/H5 使用的形态件（非「仅限移动端」：`safe-area` / `status-bar` 依赖 `env(safe-area-inset-*)` 基本仅限移动宿主，其余 8 个桌面端均支持鼠标与物理键盘、仅有更顺手的桌面替代件），`cart` / `sku` / `submit-bar` 及 `select` / `sidebar` 等双端自适应组件不标注；侧栏样式经主题 `href$=` 选择器实现，不改 `sidebar.ts` 条目结构与面包屑 JSON-LD；同步修正「移动端适配」指南中英 frontmatter 残留计数（12 → 10）

- **fix(mentions)：修复 `type="input"` 单行形态下 placeholder/输入文字贴下边框与清除按钮顶到下缘的问题**：基础 `textarea` 的上下 `padding`（md 各 8px，sm/lg 同理）未在单行模式清零——`border-box` 32px 扣除上下边框 2px 与上下 padding 16px 后内容区仅 14px，却设了 32px `line-height`，行盒溢出把文字基线压向下边框；现于 `:host([type='input']) textarea` 设 `padding-block: 0` 并将三档尺寸 `line-height` 改为 `calc(var(--oas-control-height-*) - 2px)` 精确扣除边框，清除按钮 `:host([type='input']) .clear-btn` 改为 `top: 50%` + `translateY(-50%)` 垂直居中；多行形态样式不变；同步刷新 `packages/ui/custom-elements.json` 中 mentions `clear` 部件的 `visualProps: ["type"]`

- **fix(editable),docs(editable)：修复 `multiline` 展示态换行塌缩为单行，以及失焦/受控退出抢焦导致外部切换按钮无法退出编辑的问题**：① `multiline` 编辑态用 `textarea` 保留换行，但展示态 `.display` 未设 `white-space`，`\n` 被按 `normal` 折叠成空格——现对 `:host([multiline]) .display` 及自定义展示模板 `[data-display-value]` 设 `white-space: pre-line`，展示与编辑换行一致（长行仍正常软换行，单行模式不变）；② `handleBlur` 失焦提交与宿主移除 `editing` 受控退出此前均无条件调用 `focusTrigger()` 抢回焦点——现失焦提交跳过抢焦（对齐 `chips-input` `fromBlur` 先例）、受控移除 `editing` 走不抢焦取消路径，Enter/Esc/确认/取消按钮仍正常回焦；③ 中英 `editable.md` 受控切换示例补 `mousedown` `preventDefault()` 与用法说明，避免外部按钮 `mousedown` 先触发 `blur` 退出、`click` 再读到已退出状态而反向切回编辑；新增单测与真实浏览器连续点击回归

- **fix(dynamic-input)：修复「添加」按钮与上方输入框行零间距贴合的问题**：`.rows` 内部行距为 `--oas-space-2`，但末行与 `.add` 虚线按钮之间无任何间距（实测 `0px` 贴合）；现补 `.rows:not(:empty) + .add { margin-top: var(--oas-space-2) }`，有行时与行距一致（对齐 `oas-form-list` 添加按钮），0 行空态不额外产生顶部空白

- **fix(chips-input)：修复 chip 回编辑清空文本后再按 `Backspace` 卡死在空编辑框、无法删除空 chip 的问题**：主输入框为空按 `Backspace` 会将末位 chip 转为 `.chip-edit` 编辑框，但 `onEditKeydown` 仅处理 `Enter` / `Escape`——用户删空编辑文字后再按 `Backspace` 无任何响应，空 chip 残留且焦点无法回到主输入框；现补空值 `Backspace` 分支复用既有 `commitEdit(idx)`（空值即 `removeChip` 并回焦主输入框），支持连续按 `Backspace` 逐个删除 chip，非空编辑态保持原生逐字删除；中英 `chips-input.md` 补明连续删除说明，新增单测与真实浏览器可信按键回归

- **fix(watermark)：修复动态修改 `text` 水印文字不更新与跨 DPR 屏幕不重绘的问题**：`textBackground()` 的 canvas 平铺缓存键此前仅含 `[options, resolved]`（宽高/旋转/字号/字体与解析色），漏了 `text` 本体与 `devicePixelRatio`——运行时把 `text="机密A"` 改为 `text="机密B"` 时缓存键不变，直接复用旧 `tileUrl` 导致水印永远停留在首次文字，窗口跨不同缩放屏拖拽亦不重新按 DPR 绘制；现将 `text` 与 `dpr` 纳入缓存键（与 `imageBackground` 口径一致），文字变更即时重绘、同参重复 `update()` 仍命中缓存零冗余绘制，并补动态改字与 DPR 变化回归单测

- **fix(tree)：修复节点拖拽可落入自身后代导致宿主更新数据后子树成环消失的问题**：此前 `oas-tree` 拖拽仅拦截 `dragKey === dropKey`（自身），把父节点拖到其子/孙节点（`before` / `after` / `inner`）仍会派发 `oas-node-dragover` 与 `oas-node-drop`——按文档契约由宿主移动 `data` 后，被拖子树挂到自身后代下，从根数组不可达而在界面整体消失；现于 `guardDrop()` 基于既有 `parentIndex` 沿父链上溯（O(深度)，带异常数据步数上限），内置拒绝拖入自身与任意后代（优先于 `allowDrop`，根空白落点不受影响），拒绝时不派发事件、不显示插入线；中英 `tree.md` 补明防成环契约并补回归单测

- **fix(statistic)：修复非数值 `value` 直出 `NaN` / `∞` 与越界 `precision` 抛 `RangeError` 崩溃**：`formatNumber()` 此前直接 `Number(value)` 传入 `Intl.NumberFormat`——`value="abc"` / `NaN` / `±Infinity` 会渲染出 `"NaN"` 或 `"∞"`，`precision="200"` 等越界值触发未捕获 `RangeError: minimumFractionDigits value is out of range`；现对齐 `number-animation` 契约：`value` 非有限数回落 `0`，`precision` 夹取为 `0~20` 整数，非法输入零异常；中英 `statistic.md` 补明容错口径并补边界单测

- **fix(modal),fix(drawer),fix(sidebar),fix(splitter),fix(table)：修复拖拽/缩放过程中 `pointercancel` 未收尾导致的「幽灵拖拽」**：5 个组件（`modal` 标题栏拖拽、`drawer` 缩放轨与下滑手势、`sidebar` 缩放轨、`splitter` 分栏拖拽、`table` 列设置列宽拖拽）此前仅在 `pointerup` 摘除 `pointermove` 监听——触摸被系统手势抢占或指针捕获丢失（`pointercancel` / `lostpointercapture`）时不触发 `pointerup`，无按键移动鼠标仍持续拖拽/缩放面板；现成对补挂 `pointercancel`（列宽拖拽含 `lostpointercapture`）并与 `pointerup` 共享幂等收尾（`drawer` 下滑手势 cancel 回弹不误关），断开连接清理同步覆盖
- **fix(slider)：修复 `thumbObserver` 卸载未断开泄漏与断开重连后轨道 `ResizeObserver` 永久失效**：`bind()` 创建的自定义滑块 `MutationObserver` 此前未注册 `onCleanup` 断开（元素移除后仍被回调闭包持有）；轨道 `ResizeObserver` 断连清理后因子类未实现 `onReconnect()` 而无法恢复——现将两类观察器收敛为幂等绑定/解绑方法并在 `onReconnect()` 重挂，确保卸载零残留、重连后自定义把手内容同步与轨道尺寸跟随正常且不叠加实例

- **fix(select),fix(auto-complete),fix(cascader),fix(combobox),fix(date-picker),fix(tree-select),fix(time-picker)：修复 WebKit/Safari 点击展开下拉后按 Esc 无法关闭并穿透底层模态框的问题**：macOS Safari / WebKit 平台惯例下鼠标点击按钮或输入框不移动焦点（焦点留在 `body`），7 个下拉组件的 `Escape` 此前仅由组件内部 `keydown` 处理——虽在展开态挂了 `document` capture 兜底（`handleDocTabKey`），但只处理了 `Tab`：WebKit 下点击展开后直接按 Esc 面板不关闭，在 `modal` / `drawer` 内还会冒泡到 `overlay-stack` 误关底层模态框；现于 `handleDocTabKey` 补齐 `Escape` 分支（IME 组合态与 `defaultPrevented` 早退、焦点在组件/自身面板内交还本地通道避免双通道重复处理、仅当焦点悬空于 `body`/`documentElement` 时 capture 阶段 `preventDefault` + `stopPropagation` 阻断穿透，按各组件本地 Esc 语义关闭并归还焦点——`combobox` 先还焦再 `revert + closePanel` 防聚焦重开；焦点已被后开上层模态框等可聚焦元素接管时放行，不抢上层浮层 Esc），零新增常驻监听；新增 42 条单测与三引擎 `dropdown-escape-focus.spec.ts` 回归（含 modal 嵌套只关下拉不关模态框、底层下拉展开时上层模态框优先响应 Esc）

- **fix(slider),test(e2e),docs(rate),docs(slider)：修复 `slider` 的 `labels` property 写入撞 FACE 只读访问器崩溃，并补齐表单演示与守卫自测**：① `OASSlider` 的 `labels` 观察属性（逐把手可访问名 JSON）与 `OASFormElement` 的 FACE 标准只读 `get labels()` 同名且无 setter，宿主框架按 `key in el` 走 property 写入时抛 `TypeError`——现按原型 `defineProperty` 双通道先例补齐 setter（字符串/数组映射回 `labels` 属性、`null` 清除、异型静默忽略），getter 原样转发基类 FACE 关联 `label` NodeList 读语义，零破坏；② `collision-guard.spec.ts` 的 `scanObservedAttributes` 提取属性前补 `stripCommentsPreservingStrings` 剥离行/块注释（保留字符串字面量内的 `//`），修掉注释中 `'form'` 被误识别为观察属性的假阳性，并补扫描器自测；③ `rate.md` / `slider.md` 中英页补齐「原生表单集成（FormData / `required` 校验 / `reset`）」演示与契约说明，消除 T77 新增 `name` / `required` 后的 `demo-coverage` 缺口

- **fix(icon)：修复 `src` / 非 sprite `library` 远程 SVG 未消毒导致的 DOM XSS 漏洞，并消除在途请求覆盖与宿主属性残留**：此前 `fetchSvg()` 拉取远程 SVG 文本后经 HTML `div.innerHTML` 解析并直接写入 Shadow DOM，恶意 SVG 中的 `<foreignObject><img onerror=…>` 会在页面源真实执行脚本，外层 `<svg onload=…>` 亦会被复制到宿主元素；现新增内部白名单消毒模块 `shared/svg-sanitize`——以 XML inert 文档解析（`image/svg+xml`，不触发资源加载与事件，拒绝 `<!DOCTYPE>`/`<!ENTITY>` 防实体膨胀并限制嵌套深度），仅保留图形/渐变/裁剪/遮罩/滤镜/文本等安全元素（剔除 `<script>` / `<foreignObject>` / `<image>` / SMIL 动画等整棵子树），剥离 `on*` 事件、`srcdoc`/`is`/`autofocus`/`tabindex`/`xml:base`、非 `#fragment` 的 `href`/`xlink:href`（阻断 `javascript:` 与 `data:image/svg+xml` 经 `<use>` 执行）及经 CSS 反转义后含危险协议或外部 `url(...)` 的样式/表现属性（封堵 `\75rl(...)` 混淆），再按主文档 SVG 命名空间重建，并兼容 HTML5 驼峰标签/属性调整（`viewbox`→`viewBox`、`<lineargradient>`→`linearGradient`）、裸 `<path>`/`<g>` 片段与裸 `&` 文本；slot 插槽内联 SVG 克隆同步接入消毒；同时修复 `src` 在途期间切换 `name` / slot / 空态未使 `fetchId` 失效导致迟到响应覆盖新图标的问题，清理上一轮根节点表现属性并将宿主属性复制收敛为 SVG 表现属性白名单（不再覆盖 `syncAppearance` 的内联样式与 ARIA 状态）；中英文 `icon.md` 补明消毒契约，新增 40 条单测与真实浏览器 `security.spec.ts` XSS 回归

- **fix(modal)：补齐对话框面板 1px 描边修复暗色辨识度，并修复 `centered` 短内容拉伸、footer 插槽按钮贴合与拖拽重开定位残留**：① `.dialog` 增加 `border: 1px solid var(--oas-color-border)` 并以 `box-sizing: border-box` 保持默认 `520px` 外宽不膨胀（`[data-fullscreen]` 置 `border: 0` 防全屏视口溢出），与 `oas-popover` / `oas-drawer` / `oas-select` / `oas-command` 面板描边口径一致——此前暗色下面板底色（`#18181b`）与 60% 黑遮罩压暗背景（`rgb(9,9,10)`）明度对比仅 `1.12:1` 且黑色投影不可见，补齐 token 描边后描边对遮罩背景对比达 `2.58:1`；② `.dialog[data-centered]` 补 `height: fit-content`——此前 `inset: 0; margin: auto` 在 `height: auto` 下按 CSS 2.1 §10.6.4 规则 1 把对话框拉伸填满整个视口（800px 视口实测高达 720px），现短内容按自然高度收缩并真正垂直居中，超高内容仍受 `max-height` 与可视带夹取封顶；③ 新增 `.footer ::slotted([slot='footer']) { display: inline-flex; align-items: center; gap: var(--oas-space-2); }`，修复 `<span slot="footer">` 等包裹容器内多个自定义按钮间距为 0 贴合的问题（`<slot>` 为 `display: contents`，直接 `[slot=footer]` 子项仍由 `.footer` 的 flex `gap` 分隔，左右对齐语义不变，文档侧样式可覆盖）；④ 修复 `draggable` 拖拽后关闭再打开定位永久偏移——此前 `onDrag` 写入的内联 `right: auto` / `inset: auto` / `margin: 0` 在关闭收尾未清零，重开时压过 CSS `margin: auto` 使对话框钉死左缘（实测水平中心偏差 380px），现非可视带压缩路径在 `finishClose` 清零、可视带压缩路径由 `onClosed → clearViewportFit` 统一收口，重开恢复精确居中
- **fix(drawer),fix(notification),fix(bottom-sheet)：修复浮层 footer 包裹按钮贴合与底部面板暗色顶缘辨识度**：① `oas-drawer` 与 `oas-notification` 补齐 footer 包裹容器布局（`.footer ::slotted([slot='footer'])`，notification 同步覆盖命令式 `footer` Node 注入的 `.footer slot[name='footer'] > *` fallback 通道）——此前 `<span slot="footer">` 等单个包裹容器内多个按钮因 `<slot>` 为 `display: contents` 而间距为 `0` 贴合，现统一按 `--oas-space-2`（`8px`）横向分隔，文档侧自定义布局仍可覆盖；② `oas-bottom-sheet` `.sheet` 增加 `border-top: 1px solid var(--oas-color-border)` 并以 `box-sizing: border-box` 保持内联/CSS `max-height` 外高精确不膨胀（`:host([passive]) .sheet` 同步置 `border-top: 0`，避免 `tree-select` / `time-picker` 等 PC 透传占位复用形态多出横线），修复暗色下面板底色与遮罩压暗背景接近、向上黑色投影不可见导致的顶缘辨识度不足
- **fix(comment),fix(popconfirm),fix(tour),fix(card),fix(page-header),fix(alert),fix(prompt-input)：修复动作组插槽包裹按钮间距为 0 贴合的问题**：`comment`（`actions`）、`popconfirm`（`actions`）、`tour`（`actions`）、`card`（`extra` / `actions`）、`page-header`（`extra`）、`alert`（`action`）、`prompt-input`（`actions`）统一补 `::slotted([slot=…]) { display: inline-flex; align-items: center; gap: <同容器 gap token>; }`——此前 `<slot>` 为 `display: contents`，`<span>` / `<div>` 包裹多个按钮时成为单个 flex 项且内部无间距（实测 `0px`）；`popconfirm` `.actions` 同步补 `gap: var(--oas-space-2)`，修复多个直接 `[slot="actions"]` 按钮贴合（仅内置按钮时单 flex 项零副作用）；文档侧作者样式优先级高于 `::slotted`，自定义布局仍可覆盖
- **fix(pagination)：修复外部收缩 `total` / 调大 `page-size` 或传入越界 `current` 时属性与视图失同步、不派发 `oas-change`**：此前 `update()` 仅将钳制后的页码写入局部变量渲染——UI 显示合法页（如第 1 页），宿主 `current` 属性仍停留旧越界值（如 `5` / `99`），按 `oas-change` 拉取服务端数据的受控宿主在筛选收缩总数后仍按旧页码拉取空数据；现对越界状态经微任务复核快照后回写钳制后的 `current` 属性并派发一次 `oas-change`（`detail: { page, pageSize }`，与既有切条数/跳转契约一致），带序号去重与断连失效守卫，合法页码与用户交互零额外事件、无受控回声循环
- **fix(radio),fix(slider),fix(rate)：修复 `radio-group` 原生表单重复提交，并补齐 `slider` / `rate` 原生表单关联（FACE）**：① 实测 `new FormData(form)` 中 `<oas-radio-group name="gender">` 除组自身提交 `gender=f` 外，组内被选中的子 `<oas-radio>` 因被 `collect()` 写入内部互斥名 `oas-radio-group-N` 且同样继承 `OASFormElement`，额外泄漏一条 `[oas-radio-group-N, f]`（组无 `name` 时亦泄漏内部名）——现组托管子项 `getFormValue()` 返回 `null`，由组作为唯一提交者（托管标记 `data-group-managed` 仅在客户端运行时写入、不进 SSR 快照，并以组祖先判定兜底），独立 `<oas-radio name="x">` 提交语义不变；② `oas-slider` 与 `oas-rate` 此前继承 `OASElement`，设 `name` 在原生 `<form>` 中完全不提交——现接入 `OASFormElement`：支持 `name` / `required` / `form` 属性、`FormData` 收集（slider 单值提交数值串、`range` 按范围惯例提交 `name-start` / `name-end`、多把手同名多条；rate 提交当前分值）、`fieldset[disabled]` 联动、`required` 空值 `valueMissing` 校验及 `form.reset()` 按未脏刷新/置脏冻结基线还原且不派发事件
- **fix(image-picker)：修复 RTL 下缩略图前移/后移排序按钮箭头方向相反**：`createOp` 原固定输出 `prev='←'` / `next='→'`，而 `←` / `→` 不在 Unicode 双向镜像表内不会自动翻转——RTL 下网格自右向左排列，前移（索引 -1）视觉朝右应为 `→`、后移（索引 +1）视觉朝左应为 `←`；现对齐 `oas-image` 图集翻页键镜像先例按 `isRtl` 换向，`observedAttributes` 补 `dir` 支持运行时切换即时刷新
- **fix(breadcrumb),fix(tree),fix(category),fix(collapse),fix(collapsible),fix(table),fix(cascader),fix(tree-select),fix(command)：修复 RTL 下层级方向箭头朝向错误与 command 子菜单键盘方向相反**：① 文本字形 `›` / `>` / `<` 在 `direction: rtl` 下会被浏览器按 Unicode 双向镜像（Bidi Mirroring）自动翻转，再叠 CSS `scaleX(-1)` 或 JS 字符互换会发生双重否定（既有 `oas-tree` / `oas-category` 折叠态亦因此误朝右）——现对 `tree` / `table` / `collapse-item` / `collapsible` / `cascader` / `tree-select` / `category` 的装饰性文本箭头显式声明 `direction: ltr; unicode-bidi: isolate` 阻断自动镜像，由 CSS `scaleX(-1)`（含 `cascader` / `tree-select` portal 面板元素级 `data-rtl` 标记）统一保证折叠朝左、展开朝下；`breadcrumb` 文本分隔符撤掉 JS 互换、交由原生双向镜像正确处理（`/` 等中性字符与自定义 Node 不受影响），仅对不参与文本镜像的 SVG 方向图标（`chevron-right/left`、`arrow-right/left`）施加 `scaleX(-1)`；② `oas-command` 子菜单键盘进出由硬编码 `ArrowRight` 进 / `ArrowLeft` 退改为对齐 `oas-menu` 的书写方向感知（RTL 下 `ArrowLeft` 进子级、`ArrowRight` 回上级，LTR 不变）
- **fix(select),fix(auto-complete),fix(combobox),fix(cascader),fix(tree-select),fix(mentions)：修复祖先滚动容器滚动或窗口缩放时下拉面板滞留原位脱锚**：6 个表单下拉组件此前仅依赖展开时一次性定位（`select` 仅订阅 `visualViewport`，不含祖先 `overflow:auto` 容器滚动）——实测外层滚动 80px 时触发器随之上移、portal 面板停在原视口坐标（间距由 8px 拉大到 88px）；现对齐 `oas-date-picker` 先例补齐 `window` `scroll`（`capture: true, passive: true`）与 `resize` 跟随（`rAF` 节流、仅 PC 展开态生效、关闭/移动形态/断连成对摘除且 `onReconnect` 重挂），滚动或缩放时面板实时贴合触发器
- **fix(transfer)：修复目标侧拖拽排序按 Esc 取消或拖出窗口松手时放置指示线残留**：`decorateDraggableRow` 的 `dragend` 此前仅移除源行自身的 `drop-before` / `drop-after`，而 HTML5 DnD 取消时不保证对最后悬停的目标行触发 `dragleave`，导致目标行指示线残留至下次重渲染；现收敛 `clearDropIndicators()` 在 `dragover` 命中时先清兄弟行、在 `dragend` 清理全列表指示器（与 `oas-tree` / `oas-tabs-manager` 口径一致）
- **fix(input-number),fix(slider)：修复数字步进浮点残渣、`step-strictly` 未按 `min` 对齐与精细刻度截断**：① `oas-input-number` 步进按钮/方向键（`stepBy`）原直接裸浮点相加（如 `0.1 + 0.2` 回显与 `value` 变为 `0.30000000000000004` 并随事件派发），现按操作数十进制小数位做精确舍入（支持科学计数法步长，不截断未开 `step-strictly` 时的手动键入精度）；② `step-strictly` 归一由 `Math.round(v / step) * step` 改为以 `min`（有限数时，否则 `0`）为步进基点并清理浮点残渣——修复 `min="0.35" step="0.1"` 时 `0.42` 误吸到网格外的 `0.4`（应为 `0.45`）及 `0.7000000000000001` 尾差；③ `oas-slider` `show-stops` 刻度生成由硬编码 `toFixed(4)` 改为按 `min` / `step` 小数位舍入，修复 `step="0.00005"` 等 5 位以上小数的刻度重叠
- **test(e2e)：`routeDistModules` 统一规范化无扩展名 `@oas-ui/*` 子路径导入为 `.js` 规范 URL**：原样 ESM 路由下 `@oas-ui/core/config-context` 与 `./config-context.js` 因 URL 字符串不同会被浏览器实例化为两份模块（`consumers` 订阅表与 i18n registry 分裂），现与 Node/Vite `exports` 解析对齐保证单例；`config-provider.spec.ts` 补跨 portal（默认 `portal="on"` 的 `modal`）动态切换 `locale` / `disabled` / `size` 的三引擎回归
- **fix(search-bar),fix(command),fix(toolbar-input),fix(gantt),fix(tree),fix(tabs-manager),fix(titlebar),fix(pagination)：修复文本输入框在输入法（IME）组合态按 Enter 确认候选时误触发提交/选中/重命名/跳页**：此前 8 个组件的 Enter 键处理未判定组合态，中文/日文/韩文输入选词按 Enter 时被 `preventDefault()` 拦截候选上屏并直接执行动作；现对齐 `oas-comment` / `oas-prompt-input` 先例接入 `@oas-ui/core/ime` 的 `isImeKeyEvent`，持久输入框（`search-bar` / `command` / `toolbar-input`）叠加 `compositionstart` / `compositionend` 标志位双保险（兼容 Safari 事件时序），行内编辑与跳转输入框（`gantt` / `tree` / `tabs-manager` / `titlebar` / `pagination`）在 Enter 分支首行早退——组合态不拦截默认行为、不派发动作，候选上屏后普通 Enter 恢复正常语义
- **feat(a11y)：补齐 14 个组件 Shadow DOM `prefers-reduced-motion: reduce` 减弱动效降级**：`link` / `list` / `qrcode` / `timeline-item` / `notification` / `progress` / `skeleton-item` / `skeleton` / `pin-input` / `switch` / `tree-select` / `menu` / `steps` / `tabs` 此前在 Shadow DOM 内定义无限旋转、骨架微光、脉冲、进度条纹/不确定态流动及面板淡入动画，但文档全局减弱动效媒体查询无法穿透 Shadow DOM；现于各组件 `STYLE` 末尾补降级规则——无限动画统一 `animation: none` 保留静态可读形态（规避 `0.01ms` 高频 strobing 风险），`switch` 滑块位移过渡降为 `0.01ms`，`tabs` 面板淡入直呈（默认 `opacity: 1`），`notification` JS 自动关闭计时不变；新增三引擎 `reduced-motion.spec.ts`（reduce 停止 + no-preference 恢复对照 + 静态非隐形断言）
- **test(e2e)：轻量 fixture 通道统一直连 watch 实时 ESM `dist/`，消除陈旧 `cdn.js` 盲区**：`qa-regression/helpers.ts` 新增 `routeDistModules()`（统一 `__qa_dist_{ui,core,i18n,icons}__` 路由、importmap 裸导入解析、无扩展名补 `.js`、根目录包含性 + `isFile` 防护、404 明细收集、`WeakMap` 幂等与可选 `transformUi`）、`DIST_IMPORTMAP` 与 `fixtureThemeCss()`；`gotoFixture` 由加载不在 dev watch 覆盖范围的 `dist/cdn.js` 切换为直连 `packages/ui/dist/index.js` 模块图，26 个既有调用 spec 零改动获得实时产物；同时收敛 `modal` / `modal-drawer-keyboard` / `drawer` / `notification` / `bottom-sheet` / `ssr-hydration-sweep` / `infinite-scroll` / `table-infinite` / `table-server` / `table` 10 个 spec 各自重复的 dist 静态路由与 importmap 样板（净删重复代码，断言语义零变更）；导出共享 `isSpecConsoleNoise()` 供 `infinite-scroll` / `table` 本地控制台收集器复用同一豁免清单，消除文档站第三方统计脚本 cookie 覆盖告警在 Firefox 下的噪音误红
- **fix(bottom-sheet)：修复 `max-height` 上限为 `0px` 时仍残留 1px 顶缘横线的问题**：`syncMaxHeight()` 复用 `resolveSheetMaxHeightPx` 在属性 `0`、内联 `0px`、CSS 变量 `0px` 与键盘夹取至 0 四条路径统一同步 `data-zero-cap`，命中时置 `border-top-width: 0` 保持完全塌缩不可见，恢复正上限自动还原 1px 顶边
- **test(api-docs)：消除 `--check` 漂移自测并发篡改真实 `affix.md` 的竞态**：原用例直接改写工作树 `packages/docs/docs/components/affix.md` 再于 `finally` 还原，多进程并发执行 `release:check:test` 时会把其他进程的篡改中间态读作原文并回写留盘（偶发误红 / 工作树污染）；现 `gen.mjs` 支持可选 `OAS_API_DOCS_ZH_DIR` / `OAS_API_DOCS_EN_DIR` 目录覆盖（缺省路径不变），自测改为在系统临时目录复制单页夹具执行 `--check` 并断言 `1 页有漂移`，零真实文件写入、并发安全且显著提速
- **fix(sidebar)：修复移动端覆盖式抽屉在暗色下活动边缘融入背景、辨识度不足的问题**：`:host([data-mobile]) .panel` 增加 `border-inline-end: 1px solid var(--oas-color-border)`（`.panel` 既有 `box-sizing: border-box` 保持抽屉外宽精确不膨胀，逻辑属性自动适配 LTR/RTL），替代暗色下近乎不可见的 `rgba(0,0,0,0.12)` 单向投影作为边缘轮廓；桌面非移动态不叠加边框
- **fix(slider)：修复 SSR 水合重复创建把手与缺省值被原生 range 复位为中点的问题**：`hydrate()` 此前仅校验轨道容器存在即返回，未将 DSD 快照已有的把手 `input` / 自定义滑块气泡 / 数值输入框 / 隐藏兼容槽收养进实例数组，导致 `update()` 向已有 SSR 节点再追加一套把手与气泡（残留可聚焦的旧 `role="slider"` 与重复 `part="tip"`）；现按文档序收养既有节点并复用统一的 `bindThumb` / `bindNumInput` 监听绑定（幂等，缺关键结构仍回退全量 `render()`）；同时修复 `value` 缺省时 `r.value = ''` 触发浏览器原生 range 中点复位（`0..100` → `50`，与 SSR 快照及组件缺省 `0` 不一致）的问题，缺省值统一按 `0` 夹取到 `[min, max]`，SSR 与客户端首渲/水合一致；新增 DSD 快照升级单测与三引擎真实浏览器水合回归，并补全 SSR 白名单 178 组件「DSD 快照 → 浏览器升级」水合对拍回归（可聚焦控件数与可见文本零非预期漂移）
- **fix(input-number)：新增 `locale` 属性并接入统一 `resolveElementLocale` 链，修复 SSR 水合漂移与分隔符缓存污染**：`format` / `grouping` / `precision` 的 `Intl.NumberFormat` 格式化与缺省小数分隔符改按「自身 `locale` > `oas-config-provider` > 全局」生效 locale 解析（替代原 `Intl.NumberFormat(undefined)` 宿主默认值，修复 SSR 服务端与浏览器默认 ICU 不同时的失焦回显水合漂移；自身属性 / `config-provider` / 全局 `setLocale` 切换即时刷新失焦回显，不覆盖聚焦键入文本）；原进程级单值 `localeDecimalSeparatorCache` 改为按规范化 locale 键控缓存，修复多 locale 实例并存与 SSR 同进程连续请求间的分隔符交叉污染；同步补齐中英 `locale` 演示、API 描述与单测 / SSR 跨请求隔离 / 三引擎 e2e 回归
- **fix(ui)：portal 桥接插槽冒泡事件回传组件宿主与框架根容器，并消除双绑定与外点重复派发**：`slotSelector` 把 `modal` / `drawer` / `popover` / `curtain` 等组件的 light DOM 子节点物理搬入 body 级宿主后，子树冒泡事件（原生 `click` / `change` / `input` 等与本库 `oas-*` 事件）的物理父链不再经过组件元素 `owner`，导致 `owner.addEventListener` 与框架根容器事件委托同时失联（如 modal 内 checkbox 的 `oas-change` 无法驱动外层列显隐）。现于 `host` 冒泡阶段按「原生冒泡事件 + 本库 `oas-*` 事件」清单懒挂接（首次实际桥接及 `retarget` 迁移补偿，0 命中零监听开销），将命中桥接子树的事件克隆回传 `owner`：保留 `CustomEvent.detail`、宿主处跨 shadow 重定向后的 `e.target`、含完整中间逻辑世系的 `composedPath()`（影子感知祖先链 + `window`，返回副本）及 `preventDefault` / `stopPropagation` 同步，并截断原事件后续冒泡使公共祖先冒泡阶段恰收 1 次；嵌套 portal 按会话级克隆重入守卫逐层回传，非 `composed` 冒泡事件与全屏宿主形态统一补偿；`Tab` `keydown` 不做同步克隆重派发，规避 WebKit 在 `keydown` 中重入 `dispatchEvent` 提前提交焦点导航的引擎约束，保障焦点陷阱正常回绕。新增零依赖叶子模块 `shared/portal-event-origin`（桥接根账本 + 与注册顺序无关的桥接事件判定 + 嵌套克隆写入时压平溯源），`popover` / `popconfirm` / `bottom-sheet` 宿主侧历史补挂监听按桥接归属跳过已回传原事件，`outside-dismiss` 对同一同步派发链的克隆按根原事件 + handler 去重（普通非 portal 事件路径不变），根治 `before-close` 否决场景单次交互双发；新增共享层行为与源码冒泡事件静态守卫单测、组件集成回归及真实浏览器 portal 回归（动态追加插槽、嵌套浮层、Tab 焦点循环）；`chart` 文档补齐 `locale` 中英可交互演示，chart 浮层回归迁入独立 fixture 隔离页面目录滚动干扰；`table` / `table-edit` / `coupon` / `filter` / `select` 链与 `commerce` / `layout` / `overlay` CDN 族包共 8 条贴线体积预算按实测归因微调（留约 5~6% 余量）
- **refactor(ui),feat(chart)：locale 解析统一收口 `resolveLocaleCandidates`，`oas-chart` 新增 `locale` 属性**：`shared/element-locale.ts` 抽出纯候选解析 `resolveLocaleCandidates`（下划线别名归一 + BCP 47 规范化 + 消费者可注入的 Intl 支持度探针，默认 `NumberFormat`），`relative-time`（删除私有重复实现，导出签名不变，注入 `RelativeTimeFormat` 探针，`zh_CN` / `en_US` 等下划线写法按库统一契约归一生效）、`calendar/date-grid.ts` 的 `resolveLocale`（注入 `DateTimeFormat` 探针并读取宿主自身 `locale` 属性，calendar / date-picker / time-picker / gantt / resource / scheduler / statistic / number-animation 共用，calendar / gantt / resource / scheduler 自身 `locale` 短路一并移除，修复下划线或非法自身/注入标签直传 `Intl.DateTimeFormat` 抛 `RangeError`）与 `oas-chart` 全部委托统一实现；`oas-chart` 新增 `locale` 属性（自身 > `config-provider` > 全局，运行时切换即时重绘刻度小数分隔符，刻度轴恒 `useGrouping: false` 设计不变）；`@oas-ui/core` README 中英子路径清单补全 `format-byte` / `ime` / `locale-tag` / `ssr-version`
- **fix(tabs),test(ssr)：`<oas-tabs>` `destroy` / `lazy` 暂存插槽签名感知与 Next fixture `proxy` 迁移、跨 ICU 断言加固**：① 新增 `panelSlotChild` 同时查找面板 live 子节点与 `stash` Fragment，`slotTokenOf` 与 `rebuildTabs` 三处插槽查找共用——修复 `panel-mode="destroy"` 下激活面板插槽仍在暂存中时被误判签名变化，导致每次切换整排重建且标签回落为 `label` 属性的问题；恢复搬运经 `slotCloneEqual`（`isEqualNode`）与按钮内现有克隆比对，仅实际变化才递增脏版本——纯切换按钮节点保持同一引用零重建，暂存期间改写插槽内容则精确重建刷新；API 扫描器 `scanSlotAttrRefs` 同步识别 `panelSlotChild(panel, '<slot>')` 取槽调用，防重构后 manifest / CEM 丢失公开插槽；② Next 16 fixture `middleware.ts` 迁移为 `proxy.ts`（`export function proxy`，对齐 Next 16.4 文件约定，消除构建弃用告警）；③ `oas-table` 瑞士德语（`de-CH`）千分位断言由硬编码 `'` 改为对照平台 `new Intl.NumberFormat('de-CH').format(...)` 并排除 `de` 与宿主默认，消除 Node 22（CLDR `'` U+0027）与 Node 24/26（`’` U+2019）跨版本标点差异误红
- **feat(table,rate)：新增 `locale` 与 `timezone` 属性，数值与日期格式化跟随组件有效上下文**：`oas-table` 与 `oas-rate` 新增 `locale` 属性（自身属性 > `config-provider locale` > 全局 locale，经共享 `resolveElementLocale` 先 `normalizeLocaleTag` 兼容下划线别名（`de_DE` / `en_US`），再做 BCP 47 规范化与 `Intl.NumberFormat.supportedLocalesOf` 支持度校验，结构非法或 Intl 不支持的标签逐级安全回落，不抛 `RangeError` 亦不静默借用宿主默认 locale），修复 table 数字/货币列 `toLocaleString()` 与 rate 分值 `new Intl.NumberFormat()` 此前未传 locale 导致 SSR / 不同默认 ICU locale 进程下格式漂移的问题；`rate` 分值 `Intl.NumberFormat` 改按 locale 键控缓存，运行时切换 locale 即时重建不滞留旧格式；`oas-table` 新增 `timezone` 属性（缺省 `''` 保持宿主本地时区、浏览器端零破坏；显式合法 IANA 时区经共享 `datePartInTimezone` 以 `Intl.DateTimeFormat.formatToParts` 输出 `YYYY-MM-DD`，纯 `YYYY-MM-DD` 串任意时区原样直通，非法时区回落本地并实例级 `devWarn` 一次），展示、导出 CSV/Excel 与 ellipsis title 三路一致，消除 SSR 与浏览器跨 `TZ` 水合日期偏差；生效 locale 纳入 `renderSignature`（自定义同译文 locale 如 `de` ↔ `de-CH-1901` 运行时切换不被渲染快路径跳过），时区 `Intl.DateTimeFormat` 按 `timeZone` 缓存；`table` 单元格格式化解析外置 `shared/timezone-date.ts`（`createCellFormatResolver` 闭包 memo），核文件行数保持 ≤ 8,336 棘轮内；新增 table 18 条 + rate 5 条 + 共享 locale/时区 10 条聚焦单测（钉宿主 `TZ` 鉴别防恒绿，覆盖下划线别名、不支持标签回落与同译文 locale 运行时切换）与中英 API / 手写说明
- **perf(tabs)：插槽内容改 `MutationObserver` 脏版本号追踪，切换激活零 `innerHTML` 序列化且修改即时刷新**：此前 `slotTokenOf` 在每次 `update()`（含每次点击切换激活）对每个面板的 `label` / `icon` / `close-icon` 插槽读取 `child.innerHTML` 拼结构签名（20 个带 SVG 图标标签每次切换序列化数十 KB 字符串），且 observer 未监听 `characterData` 致宿主改插槽文案要等下次切换才懒发现；现合并首连与 `onReconnect` 两处重复 observer 为统一 `mountPanelObserver()` 工厂并补 `characterData: true`，命中直接子面板 `[slot=label|icon|close-icon]` 子树（嵌套 tabs 与宿主级插槽不互串）即递增 `WeakMap<Element, number>` 脏版本号并批末合并一次 `update()`；`slotTokenOf` 改读「元素身份 token + 脏版本号」，高频切换零 HTML 序列化，插槽 `textContent` / `innerHTML` / 文本节点 `data` 及插槽自身/后代属性修改即时刷新标签（批内记录全量遍历不早退丢标记，动态 `slot` 增删/改名与断连期间改写后重连亦即时收敛），`rebuildTabs` 重建前后保持 `scrollLeft` / `scrollTop`（文档内结构重建不归零）；新增 18 条聚焦单测（即时刷新多通道、切换零 `innerHTML` 读取、面板默认插槽内容自治、items / destroy 收敛、重连与嵌套隔离、滚动位置保持）
- **fix(ssr)：快照版本单源化、带前缀外元素保留、`ensureTag` 失败可重试与缓存配方规范化**：① `SSR_SNAPSHOT_VERSION` 收敛至新建 DOM-free 子路径 `@oas-ui/core/ssr-version`（零 DOM、裸 Node 安全），`@oas-ui/core` 主入口 / `core/oas-element` 与 `@oas-ui/ssr` 均改为引用并 re-export（既有导入路径完全兼容，消除两包各写字面量 `'1'` 的漂移面）；② 嵌套 light DOM 序列化新增 `qualifiedTagName`（``el.prefix ? `${prefix}:${localName}` : localName``），修复 `<svg><foo:bar>` 等 SVG/MathML 带前缀元素在 `serializeOpenTag` 下丢前缀的结构回归；③ `ensureTag` 动态装载失败时清除 `tagLoaded` 缓存（对齐 `ensureI18nReady` / `ensureLocalePack`），修复首次瞬时加载失败导致该 tag 进程内永久失败；④ README（中英）`cachedRenderToString` 配方入口规范化 `attrs`（键排序 + `String(value)` 归一，缓存键与输出 HTML 字节双规范，防键序不同 miss 与纯 JS `undefined` 值键值漂移），补隐性全局态（`registerDefaultMessages` / 同名 `registerLocale` / 动态 `registerIcon` / 默认 ICU locale 与 `TZ` 须纳入 `cacheNamespace`）、`slotHTML` 未净化原始 HTML 信任边界与 `setHTMLUnsafe` 运行期注入提示；嵌套单测补前缀元素与 `<script>`/`<style>` raw text 回归，灾难兜底放宽至 500ms
- **feat(ssr)：导出 `SSR_SNAPSHOT_VERSION` 并明确跨部署缓存命名空间契约**：`@oas-ui/ssr` 公开导出只读常量 `SSR_SNAPSHOT_VERSION`（当前 `'1'`，与 `@oas-ui/core` 水合版本闸门严格相等、与快照内嵌 `data-oas-ssr-v` 一致，读取不安装 DOM shim、裸 Node 安全），宿主构造 SSR 片段缓存键可直接引用、免硬编码字面量；README（中英）`cachedRenderToString` 配方改用该导出常量并新增 `cacheNamespace` 参数，明确两层缓存版本契约——进程内 `Map` 缓存引用 `SSR_SNAPSHOT_VERSION` 即可（重启即失效），跨部署持久缓存（Redis / CDN / KV）须以应用构建 ID（如 `process.env.BUILD_ID`）、CI commit SHA 或 `@oas-ui/ui` 版本作命名空间，防组件 patch/minor 升级（格式版本未变但模板/样式/文案/light DOM 同步已变）跨部署命中陈旧 HTML；中英文 SSR 指南、`docs/ssr.md`、`docs/PRD.md` / `docs/ROADMAP.md` 同步，新增公开导出相等性与裸 Node 零 shim 副作用单测（SSR 全包 165/165 绿）
- **perf(ssr)：嵌套 DSD 改单遍字符串序列化并补宿主侧缓存配方**：`renderToString` 嵌套子组件序列化由「`shadowRoot.innerHTML` → 临时 `<template>` `innerHTML` 重解析 → 外层 `innerHTML` 再序列化」改为 `serializeLightDom` 单遍字符串直拼——子组件 shadow 只序列化一次，开标签由 `serializeOpenTag` 按 `localName` + 属性表直拼（属性仅转义 `&` 与 `"`，与 HTML 序列化规范逐字节一致；不用 `cloneNode(false)`，避免触发组件构造器产生废弃实例），void 元素与 `<template>`（不下钻 `.content`）走原生 `outerHTML`；白名单查找改模块级 `Set`（O(1)）。全 178 白名单 × 2 组与复杂嵌套 / SVG `foreignObject` / raw text 等场景与旧实现逐字节对拍零差异；`oas-space` 嵌套 20 个 `oas-tag` 热路径 min-of-10 由约 10.2ms 降至约 5.0ms（约 2×）；新增 11 条嵌套单测（`createElement('template')` 与 `cloneNode` 零调用 + `shadowRoot.innerHTML` 恰好读取 21 次单遍零重复读确定性护栏 + 4/20 tag shadow 读取数 N+1 线性确定性护栏与 200ms 宽灾难兜底 + 结构兼容与并发零残留），SSR 全包 164/164 绿；`@oas-ui/ssr` README 补完整类型化 `cachedRenderToString` 宿主侧记忆化配方，中英文 SSR 指南同步单遍序列化与缓存键约束（缓存键含 tag / 属性序列 / slotHTML / 生效 locale / `data-oas-ssr-v`，locale 仅作键不回写 `opts` 以保留全局 translator 定制，时间相关组件禁缓存），`docs/ssr.md` 同步嵌套递归序列化与 locale 说明，并校准「裸 Node 导入 `@oas-ui/i18n` 抛错」的过时说明（主入口仅依赖 `core/translator` 裸 Node 安全，需 DOM shim 的是 `@oas-ui/core` / `@oas-ui/ui` 主入口与组件模块）
- **fix(tabs)：切换激活改为原位复用标签钮，保持焦点连续并避免读屏重复播报整个 tablist**：此前 `OASTabs.update()` 每次切换激活都无条件 `tablist.innerHTML = ''` 销毁重建整排 `[role="tab"]` 按钮（点击后旧按钮 `isConnected === false`），破坏焦点连续性、导致 NVDA / VoiceOver 丢失控件上下文并重复播报、重置颜色/下划线过渡并增加布局/GC 开销；按 WAI-ARIA APG Tabs 推荐做法引入结构签名（覆盖面板元素序列/身份/渲染属性、`[slot="label"|"icon"|"close-icon"]` 身份与 `innerHTML` 内容指纹、宿主结构与 `sortable` 配置、`items` 原文及 locale 文案，激活态不参与）——签名未变且按钮数吻合时**原位复用按钮节点**，仅增量同步 `aria-selected` 与 roving `tabindex`、补挂 manager 能力装饰（含能力晚加入），并跳过 `restoreFocus`（节点未销毁焦点天然保留，`trigger="hover"` 切换不再销毁聚焦节点或抢输入框焦点）；签名变化仍走完整重建，`refreshTabs()`（重命名提交/取消）显式失效签名防编辑框残留；补齐标签栏 `Home` / `End` 跳首末可聚焦标签键序（auto 即切、manual 仅移焦），`MutationObserver` 补听 `label` / `disabled` / `badge` / `icon` / `icon-only` / `value` / `href` / `target` / `rel` 使面板属性变更即时刷新；新增 19 条单测与 2 条三引擎 e2e（切换前 `ElementHandle` 持有节点贯穿真实点击/键盘/hover 全程断言 `isConnected === true`，旧实现实证必红），tabs 单测 236/236、三引擎相关套件 96/96 全绿
- **test(e2e)：收敛 WebKit 27.2 高负载下六处浮层/滚动回归的时序采样（零组件 bug、零断言放宽）**：① `time-picker` / `category` / `sidebar-trigger-portal`：合成器 transform 过渡在起步前主线程先暴露目标态致提前放行、随后采到中途值（`304px` / `-165px` / 旋转 27°），改为「观测 `running/pending` 后静息到位」主通道 +「已耗时 ≥ `transitionDuration + transitionDelay` 且连续 ≥2 次稳定采样在目标位」兜底（人为延迟首采 250ms 实测旧谓词死锁、新谓词 ~300ms 收敛），`category` 升级为 6 分量矩阵 `1e-3` 精度断言；② `auto-complete`：内部 `activeIndex` 同步更新而 `oas-virtual-list` 窗口 DOM 在 `scroll` 的 rAF 回调重建，渲染窗口 `.active` 改 `expect.poll` 收敛，同步 live region / `aria-activedescendant` 契约保持即时断言；③ `tour`：合成器平滑滚动饿死主线程 rAF，改 `scroll` 事件（capture，`scrollend` 前）∪ rAF 双通道采样，保留「≥1 个严格中间位置」与「`scrollend` 前弹窗全隐藏」，以条件收敛替代固定 `2500ms` 并补 `try/finally` 监听清理；④ `scroll-area`：滚轮后 thumb 位置在 rAF `syncThumbs()` 更新，拖拽前等 thumb 就位且期望公式改用与组件同源的 `vp.clientWidth - thumbW`（1920px 视口误差 1.3074px → 0.0041px），改从 thumb 中心起拖；三引擎 93/93、WebKit 多轮满载压测全绿
- **test(scale-perf)：滚动帧预算改采「帧内主动工作量」，剔除宿主 CPU 调度空闲噪声**：原「写 scrollTop → 下一 rAF」墙钟间隔采样在高负载 CI 下把 OS 调度抢占计入 p95（受控过载实证：空闲无滚动 rAF p95 亦达 154ms，而组件真实工作 table 4~8ms/帧、message-scroller 0~1ms/帧）；改为页面内探针累计 scroll/scrollend 监听、rAF、IO、RO 回调同步耗时 + 回调后强制样式/布局耗时，补一帧显示节拍保持同量纲，等 `load`/字体/首屏水合落定后测 3 轮取每步最小值（注释明确：持续性每步回归必检出，低占空比间歇性卡顿可能被滤除的口径边界）；**预算阈值零改动**，`finally` 中先 `el.remove()` 再 `probe.restore()`；新增采样器自测：scroll / rAF / IO 三通道分别注入 50ms 同步忙等均被计入且 50ms 预算断言必红；三引擎 24/24 全绿
- **fix(theme)：补 TypeScript 7 类型解析入口，根治 `import '@oas-ui/theme'` 报 `TS2882`**：新增 `index.d.ts`（`export {}`，纯 CSS 副作用入口零 JS 导出，具名/默认导入分别由 `TS2305` / `TS1192` 拒绝），`package.json` 顶层 `types` 改为 `./index.d.ts`（兼容 `node10` 解析），`exports["."]` 改为 `{ "types": "./index.d.ts", "default": "./index.css" }`（打包器/Node 忽略 `types` 条件仍加载 CSS，运行时零变化），`files` 补录 `index.d.ts`；新增 `types-entry.test.ts` 跑真实 `tsc` 验证四种导入形态并附旧清单 `TS2882` 负对照；同步移除 Next fixture 临时本地 shim，无 shim 下 `typecheck` / `next build` / SSR e2e 8/8 全绿
- **fix(ui)：修复 WebKit 27+ 标准 `line-clamp` 简写重置 `-webkit-line-clamp` 致多行截断失效，加固 `oas-ellipsis` 溢出测量**：WebKit 27+ 将标准 `line-clamp: N` 按 CSS Overflow 4 简写实现，写在 `-webkit-line-clamp` 后会把后者重置为 `none`（Chromium/Firefox 视为别名不受影响）；移除 `ellipsis`（`.text.multi` / `.mirror.multi`）、`typography`、`cart`、`goods-list`、`product-card`、`alert` 共 6 组件 7 处并存的无前缀 `line-clamp` 声明；`oas-ellipsis` 多行溢出判定与镜像二分改为**不钳制普通块镜像自然高度 vs `rows × 行高`**（行高从 computed style 解析，含无单位折算与 `normal` 安全兜底），不再依赖 `-webkit-box` 钳制下实现相关的 `scrollHeight - clientHeight`；`style-conventions.test.ts` 新增「同规则块禁止 `-webkit-line-clamp` 与 `line-clamp` 并存」静态守卫（附 7 组自测，全仓 0 违规）；WebKit 27.2 下 `ellipsis` / `product-card` / `tooltip` 转绿，三引擎相关套件全绿
- **fix(a11y)：NVDA 走查脚本 `nvda-check.mjs` 补浮层 portal 感知查询，双浏览器全量 45/45 通过**：浮层默认 portal 化后，`modal` / `drawer` / `select` / `popover` / `date-picker` / `time-picker` / `color-picker` / `cascader` / `tree-select` 等面板已迁至 `body` 级 `[data-oas-<comp>-portal]` 宿主 shadow 内，旧场景仍在组件自身 `shadowRoot` 查面板并断言 `document.activeElement === 'OAS-MODAL'` 导致 15 条误报；通过 `addInitScript` 注入统一 `portalHostOf` / `queryPanel` / `queryAllPanel` / `deepActiveElement` / `isFocusWithin`（按 `__overlayPortalOwner` 精确匹配宿主，兼容 `portal="off"` 原位），焦点圈闭改按深活动元素归属判定；`select` / `select virtual` 活动项断言对齐组件 portal 态真实播报契约（宿主内 `.option.active` + 组件 shadow 内 `role="status"` live region 文案硬断言 / 真实焦点委托进 vlist 行，保留展开态与 NVDA 播报差分，零放宽）；Chromium 与 Firefox（IA2）全量 43 场景（45 条记录）实测 **45/45 通过**
- **chore(ssr)：Next fixture 升级 TypeScript `7.1.2`（精确锁）**：`packages/ssr/fixtures/next` 由 `^5.9.3` 升至 `7.1.2`（与主仓对齐；Nuxt / Astro fixture 因 Volar 工具链保持 `^5.9.3`）；适配 TS 7 新增的 `TS2882`（不可解析的副作用导入由静默跳过改为报错，由 `@oas-ui/theme` 正式类型入口统一解决）；注入 `.tsx` / 新增文件 / `.next/types` 类型错误均非零退出并精确指认，`typecheck` 约 0.2s、`next build` 5.4s、SSR e2e（Chromium 5 + Firefox 3）8/8 全绿
- **fix(ssr)：修复 Nuxt fixture `typecheck` 空转绿并覆盖四面项目引用**：`packages/ssr/fixtures/nuxt` 根目录此前缺 `tsconfig.json`，`nuxt typecheck` 调无参 `vue-tsc --noEmit` 找不到项目而静默 exit 0（注入类型错误仍通过）；补齐 Nuxt 4 官方 solution-style `tsconfig.json`（`files: []` + references 指向 `.nuxt/tsconfig.{app,server,shared,node}.json`，命中 `@nuxt/cli` 项目引用检测自动执行 `vue-tsc -b --noEmit`，app / server / shared / node 共 2400+ 文件真实受检），`vue-tsc` ^3.2.6→^3.4.3（`typescript` 保持 ^5.9.3，兼容 `vue-tsc` 经典语言服务），`vue-router` ^4.6.3→^5.4.0（对齐 Nuxt 4.6.3 自身依赖，解析其内置 `vue-router/volar/sfc-route-blocks` 插件路径并消除双副本）；`typecheck` 显式改走 `vue-tsc -b --noEmit --force` 强制全量复核（消除本地仅改 `link:` 依赖 `.d.ts` 时 `shared` 项目 UpToDate 跳过的缓存盲区），并新增 `tsconfig.client.json` 将 DSD 客户端入口 `client/oas-client.ts` 与 `vite.client.config.ts` 纳入 `tsc` 检查（补 `@types/node` ^22.18.0 对齐 engines）；注入 script / 模板 / server / 客户端入口类型错误及仅改依赖 `.d.ts` 签名均非零退出并精确指认行列，还原后零告警通过（全量约 3.5s），fixture build 与 SSR e2e（Chromium 7 + Firefox 3）全绿
- **chore(deps)：升级测试与构建工具链并适配 TS 7.1 / Biome 2.6.11**：`@playwright/test` 1.65.2→1.66.1（浏览器内核 Chromium 1260 / Firefox 1589 / WebKit 2413）、`typescript` ^7.0.2→^7.1.2、`@biomejs/biome` 2.6.10→2.6.11、`vite` ^8.4.1→^8.4.4、`@types/node` ^26.6.11→^26.6.12；配套适配 `scripts/api-docs/scan.mjs` 对 TS 7.1 的三处变更（`unstable/sync` 与 `unstable/ast` 转正为 `sync`/`ast`、`createSnapshot` 首建快照入口拆分、`getSourceFile` 统一绝对路径，新旧双兼容且 254 个组件 manifest 零漂移），同步 `biome.json` `$schema` 至 2.6.11 并按新规则格式化 12 个组件文件的短联合类型（纯格式零语义变化）。验证：全量单测 463 文件 16443 用例 / build / typecheck / format（0 warning 0 info）/ qa:audit:check / api:check / release:check:test 318 / perf:size / llms / ssr / stats / lint:md / e2e 三引擎布局几何族与组件 762 / Chromium 全站冒烟+console+axe+视觉+暗色 1605 / AX 树快照 2 全绿
- **test(ui)：容器查询守卫与共享 RO 防回归强化、捏合放大（`scale>1`）浮层夹取判别测试**：① 容器查询跨目录共享登记从「`.some()` 放行」升级为「消费制校验」——缺理由（空白/空串/缺省）不再静默豁免，同目录冗余、完全重复、声明/查询已删等两侧均未消费的登记报 `stale`，兼容 1 声明 N 查询扇出 / N 声明 1 查询扇入 / 声明目录已自配对；② `container-breakpoint` 补「同帧 12 个混合 entry 先集中读再集中写」与「同容器 8 订阅者共享缓存零重复 `gBCR`」防读写交错回归；③ `floating` 补 `scale=2` 同矩形单测（含真实 `scale=1` 对照与 `afterEach` 卸桩兜底）与三引擎 e2e 精确几何断言（`right/bottom` 钳制不变量 + `left/top ±2px`，拦截忽略 `offsetLeft/offsetTop` 回归）；零生产代码与阈值改动
- **test(a11y)：NVDA 真实读屏走查补充 `citation` / `image-preview` / `drag-inertia` 场景（40 → 43）**：覆盖引用触发器展开语义与卡内来源链接播报（中英双语）、图片预览浮层关闭钮播报与点图关闭焦点归还、拖拽惯性滑行终值与 live 区坐标播报；语音比对归一化连字符（NVDA 合成器将 `OAS-UI` 读作 `OAS UI`），DOM/ARIA 硬断言保持严格；Chromium 与 Firefox（IA2）真实 NVDA 增量各 4 条记录（合计 8/8）实跑通过
- **test(e2e)：`drag` / `floating-panel` / `overlay-z-registry` 补交互期 console/pageerror 零告警闭环并修复 `dt=1ms` 用例舞台压缩抖动**：`helpers.ts` 新增共享 `captureConsole` / `expectConsoleClean`（仅精确豁免 GA 与 Firefox 引擎级 `scroll-linked positioning` 提示）；`dt=1ms` 用例舞台设 `1600px` 并解除 demo flex 容器的 `flex-shrink` / `max-width` 压缩（原 inline width 被压回 574px 致高负载掉帧贴边），加舞台真实宽度 ≥1590 护栏断言，Firefox 30 连跑与三引擎全绿
- **chore(biome)：`$schema` 对齐 CLI `2.6.10`**：消除 `format:check` 常驻配置版本迁移提示（仅版本号变更，规则零改动）
- **fix(drag)：惯性初速改「末段真实速度优先 + 亚 8ms 连发回退窗口」采样，修复 WebKit 甩动瞬移/不滑**：原单点差分 `Math.max(1, timeStamp - lastT)` 在引擎同帧连发子移动（`dt≈1ms`）时算出数十倍虚假尖峰速度，松手首帧即瞬移撞边；改复用 `shared/gesture` 的 `createVelocitySampler`（8ms `dtFloor`）——按轴取末段 `dt ≥ 8ms` 的真实段速度（停住的轴如实取 0、65~100ms 掉帧不归零、不受按下静止/慢拖旧点摊薄），仅末段 `<8ms` 同帧连发回退末 3 点窗口均值摊薄尖峰，窗口仍 `<8ms` 归 0 安全降级；摩擦 0.95/16ms、800ms 真实时长上限、100ms 静止判定与双 phase 事件契约不变；补 8 条单测（非对称坐标双轴、转弯停住、死区与尖峰回归），`drag.spec.ts` 惯性物理用例改确定性时间戳合成输入 + 取 `phase='release'` 同步事件消松手读数竞态，新增浏览器端 `dt=1ms` 不瞬移回归
- **test(e2e)：14 个通用独立 fixture 收口到共享 `gotoFixture`**（含 `modal-drawer-keyboard` 去 `routeKey` 与 `modal-inert` 的 `openIsolatedPage`，`openSharedInertPage` 原生 ESM 模块图保留）：`breadcrumb-portal` / `overlay-default-portal` / `hover-card` / `overlay-arrow` / `floating-panel` / `overlay-z-registry` / `sheet-max-height` / `time-picker-rtl-first-open` / `upload-portal` / `viewport-band-*` / `visual-viewport-offset` 去除私有 `cdn.js` 路由与重复 HTML/console 脚手架（净删 271 行），统一走带主题 token、UTF-8、`__oasFixtureReady` 与 console/pageerror 收集的共享通道；CDN 族包、动态 `dist/` 子模块与原生共享 ESM 等专用路由保留；断言零改动，三引擎全绿
- **test(resource)：拆分 resource 虚拟化慢单测并消除首帧超额全量渲染**：`resource-virtual.test.ts`（48 用例 / 240 断言逐一相等）按横向列窗口 / 纵向行窗口 / 服务端窗口拆为 3 个聚焦文件，共享设施上移 `resource-test-utils.ts`；新增可还原的原型级视口桩（`beforeEach` 安装、`afterEach` 仅删自补 getter），消除 happy-dom 首连 `clientWidth=0` 回落全量渲染后再窗口化的重复 DOM 开销，48 用例墙钟约 20s → 4s（「视口不可测回落全量」路径与 1096 列全量冒烟保留）
- **chore(biome)：排除 CEM 生成物 `custom-elements.json` 的 `files.maxSize` 告警**：`format:check` 恢复 0 warning（生成物仍由 `ide:generate` 生成与 `api:check` 校验）
- **test(e2e)：修复共享样式表迁移跨浏览器回归**：`__oasShadowStyleText` 优先读共享 sheet 源文本 `__oasCssText`（修复 Firefox/WebKit CSSOM 剔除 `-webkit-app-region: drag` 与 `-moz-range-track` 导致的拖拽区/滑轨断言误报）；玻璃注入断言更新为「1 张组件共享静态表 + 1 张玻璃高光共享表」并锁首末 sheet 同实例；`modal-inert` 共享设施页 importmap 补 `@oas-ui/core/oas-element` 映射；虚拟树 DOM 上界改按窗口行数与结构元素几何合同现算（模板 `<style>` 迁共享表后精确减 1）；modal/drawer 关闭过渡中段采样改 rAF 轮询过渡真实启动（替代高负载下可能落在首帧刷新前的固定 60ms 采样，阈值不变）
- **fix(image)：私有方法改名 `resolvePreviewImageAction` 消除属性 camelCase 撞名**：原私有方法 `previewImageAction()` 与新属性 `preview-image-action` 的 camelCase 同名，宿主框架按 `'previewImageAction' in el` 走 property 写入时会以 own property 遮蔽原型方法导致内部调用 `TypeError`；改名后公开属性名不变，补「原型无同名成员 + 同名 expando 写入下 `close` / `zoom-or-close` 点图仍正常」回归单测，`collision-guard` 全绿
- **feat(image)：新增预览点图动作 `preview-image-action` 与遮罩开关 `preview-mask-closable`**：`oas-image` 与 `oas-image-group`（透传共享预览宿主）支持四种点图模式——`none`（默认，点图无动作，向后兼容防拖拽误关）/ `close`（纯看图单击或轻点大图即关闭）/ `zoom-or-close`（未达最大倍率时以点击位置为锚点放大一档，旋转/翻转下锚点公式严格成立；达最大倍率后点击关闭）/ `zoom`（未达最大倍率放大一档，达最大倍率还原 1× 不关闭）；内置单指 >4px 位移与双指捏合手势守卫（拖拽平移/捏合松手不触发点图动作），光标随动作与倍率在 `zoom-in` / `zoom-out` / `grab` / `grabbing` 间同步；`preview-mask-closable="false"` 可禁用点击遮罩关闭（Esc / 关闭钮 / 点图动作不受影响）；补 14 条单测、三引擎 e2e、中英 demo 与反模式说明
- **perf(core,ui)：Shadow DOM 静态样式迁移共享样式表（adoptedStyleSheets）**：`OASElement` 内聚轻量热路径（按 CSS 文本缓存唯一 `CSSStyleSheet`，`adoptSharedStyle` 含跨 realm 赋值异常回退），在 `render()` / DSD `hydrate()` / `update()` 后幂等将 shadow 顶层裸静态 `<style>` 置换为全文档共享 sheet——同页 N 个同组件实例（含 `mountOverlayPortal` 浮层宿主）仅持有 1 份 CSSOM、零重复 `<style>` 节点；SSR 运行段保留 `<style>` 供 DSD 快照序列化防 FOUC，水合接管后切换为共享 sheet；`flex` / `grid` / `grid-item` / `space` / `masonry` 动态断点样式转为实例级 sheet 并保持「静态在前、动态在后」层叠顺序（异常回退 `<style data-oas-dynamic-style>`）；新增 `style-tools` 的 `acquireSharedStyle` 引用计数通道，`table` 主从明细与选区插件改走该通道（修复明细选中行在 hover / 选中同存时被静态规则反超的层叠反转，并修正原 `[data-detail-selected='true']` 与空值属性不匹配的死选择器）；热路径内聚优化使每组件链体积净增控制在 +495 B gzip，`commerce/sku`（41→44 KB）/ `commerce/address`（25→27 KB）/ `commerce/filter`（32→35 KB）/ `feedback/bottom-sheet`（29→32 KB）四条原贴线链按归因微调
- **feat(citation)：新增 oas-citation 引用标注组件（会话组件族第 9 件）**：面向 AI 回答与技术文章出处的行内标注与预览卡——`variant="number"`（默认/非法值归一，上标数字角标）与 `variant="label"`（来源图标 + 标题紧凑胶囊，超长省略，多个横排即组成底部参考来源清单）；外置 `source` / `sources`（单/多出处，非空 `sources` 优先）与 `number`（缺省按出处数量兜底，空态惰性虚线占位），`open` 受控/非受控双模（宿主写属性/property 静默吸收不回派），`portal`（缺省 `on`）/ `append-to` 与全库浮层契约一致（SSR/DSD 水合与内嵌 shadow 恒原位）；预览卡支持悬停（120ms 跨宿主桥）/ 聚焦 / 点击开合、多出处纵向列表与矮视口动态 `max-height` 内部滚动（`overscroll-behavior: contain`）、键盘 `ArrowDown`/`Enter`/`Space` 显式入卡聚焦来源链接、Esc（共享 Esc 层不穿透 modal）回焦触发器、卡内文字点击选中不误关、父 `modal` / `popover` 关闭级联静默收起；`url` / `icon` 经 `safeUrl` 白名单校验（危险协议降级不可点纯文本、图标失败回退内置 SVG），全文本节点渲染零 XSS；`label` 变体可访问名跟随 `title` 插槽可见文本（含纯文本动态更新，满足 Label in Name），含 forced-colors 焦点实线回退与 16 语言包；接入 SSR 白名单（178）、CDN 族包（conversation 族包预算按共享浮层设施入族归因微调至 42 KB）、中英组件文档（含反例与无障碍矩阵语料）、35 条单测与 17 条三引擎 e2e；顺带修复 `scripts/ssr/matrix.mjs` 对多文件拆分单测组件（gantt / resource 等）的覆盖误标；抽取共享 `resolvePortalTarget`（`shared/overlay-portal`）统一引用卡与 hover-card 的 portal 目标解析，并修复 hover-card 非法 `append-to` 选择器未捕获异常的问题
- **feat(theme,api-docs)：Tailwind v4 token 桥与 CSS 变量公开/派生、部件视觉属性元数据**：① 新增 `@oas-ui/theme/tailwind.css`（`@theme reference inline` 映射 14 语义色 + 5 圆角 + 7 间距档 + 5 字号到既有 `--oas-*`，零硬编码色值、暗色/高对比自动跟随；间距档按 Tailwind 标准像素 4/8/12/16/20/24/32px 精确对齐 `--oas-space-1/2/3/4/4_5/5/6`，单测锁定像素防错位；`packages/theme/README.md` 补用法与 Shadow DOM 边界说明）。② `api:scan` 为 `cssVars` 自动推导 `visibility`（public/private，sticky-public 保证既有 `## API` 已发布变量绝不静默删榜，仅 7 个未发布内部几何/测量中间量标 private）、`derived` + `formula`（286 项含 `var()`/`calc()`/`color-mix()` 派生式）、`defaultToken`（263 项），并新增 `parts` 扫描与 `visualProps` 推导（219 组件 1647 个 part，243 个带视觉属性）；同步写入 `custom-elements.json`（CEM），组件 `## API` CSS 变量表过滤 private 并标注「派生」，已有 Parts 表（notice-bar / pull-refresh）补视觉属性列，生成链幂等
- **feat(doctor)：废弃 API 迁移检查与安全自动修复脚本，修正 WebKit 跨 shadow Tab 断言**：新增零依赖 `scripts/doctor/migrate.mjs`（`pnpm run migrate <目标> [--apply] [--json]`），以 `docs/deprecations.json` 为唯一台账推导 `auto-fixable`（17 条非 removed 别名：10 组表单 prefix/suffix、mentions prefix→trigger、modal/drawer opened/closed→after-open/after-close、exceed→exceed-limit、after-show→after-open）与 `manual`（5 条 removed 态方法/导出/CSS 变量/包入口）；默认 dry-run 只读出逐文件清单， `--apply` 仅对模板/JSX 中词边界清晰的安全别名做机械替换（写前内存全量校验切片/区间/长度、写后复检清零、异常回滚，幂等），自测挂入 `release:check:test`；中英《AI / Agent 接入》指南同步补充用法；`overlay-default-portal.spec.ts` 修正 WebKit 原位 Tab 断言（不再断言 WebKit 原生 Tab 跨嵌套 shadow + slot 边界推进到取消钮，改为断言中间项不 `preventDefault` 劫持、不落地 BODY，并显式聚焦取消钮验证圈首末确定性回绕，其余同步读焦点改 `expect.poll`）
- **test(ci)：超长单测拆分、虚拟滚动用例语义最小集与轻量 e2e fixture 通道**：① `oas-resource.test.ts`（4457 行）与 `oas-gantt.test.ts`（10080 行）按领域拆分为 9 个聚焦测试文件（共享 fixture 提取为 `resource-test-utils.ts` / `gantt-test-utils.ts`），断言计数逐一相等（801 / 1677 零增删），消除单文件独占 worker 墙钟瓶颈；`array-table/virtual.test.ts` 定位慢因为每行重复克隆 `oas-form-item` 包装，改用轻量行模板并将超窗数据收敛为语义最小集（保留 1000 行性能冒烟与全部窗口边界断言，单文件 13.26s → 5.25s）。② `qa-regression/helpers.ts` 新增 `gotoFixture` 轻量通道（`page.route` 虚拟路由直出内联主题 token 的最小 HTML + 真实构建产物 `dist/cdn.js`，支持亮/暗、RTL、统一 console/pageerror 收集），新增 `fixture-infra.spec.ts` 自测；首批迁移 `tooltip-virtual-esc` / `tabs-manager-portal` / `escape-layering` / `overlay-stack` 并收口 `tabs-escape-layer` / `menubar-portal` 私有路由，三引擎用例级耗时下降约 40~55%；文档站 demo/视觉/a11y 类 spec 保持原通道双轨运行
- **feat(api-docs)：组件反例与无障碍状态×对比度单源语料生成链**：`docs/api-descriptions.{zh,en}.json` 支持可选 `antiPatterns`（反例与边界）与 `accessibilityMatrix`（目标 / WCAG 准则 / 要求比值 / 覆盖状态，支持 `Disabled` 豁免态标注），由 `api:gen` 幂等渲染进组件页 `## API` 末尾（`#### 反例与边界` / `#### 无障碍状态与对比度`）并随 `llms:gen` 进入全文语料，竖线自动转义、`api:check` 可检出漂移；首批回填 `button` / `input` / `select` / `modal` / `tag` / `table` 中英双语语料；`select` / `modal` / `table` 页原滞留于 `## API` 末尾的手写补充说明收束至独立 `## 备注` / `## Notes` 小节；生成器单测（`pnpm api:test`）挂入 `release:check:test`
- **feat(docs)：Agent 按需读取契约与宿主接线只读体检**：文档站构建期（`buildEnd`）将 `docs/api-manifest/*.json` 与 `docs/deprecations.json` 镜像至站点产物 `/api-manifest/` 与 `/deprecations.json`（仅写产物、不占 `public/`），`llms.txt` 与 `skills/using-oas-ui` 登记「单页 `.md` 镜像 → `api-manifest` → `deprecations.json` → 跨组件检索再读 `llms-full.txt`」的按需读取优先级；新增零第三方依赖只读体检 `scripts/doctor/check-host.mjs`（`pnpm run doctor <目标>`，支持源码/模板/构建产物与 `--json`，检查 theme 缺失、标签未注册、内部 `dist` 误引、硬编码色值、Vue 同名属性劫持与图标注册，标签注册关系从实际源码/产物静态推导，兼容循环元组注册与压缩反引号字面量），自测挂入 `release:check:test`；新增中英《AI / Agent 接入》指南页
- **feat(core)：统一 IME 组合态判定谓词 `isImeKeyEvent` 并全仓归一**：新增 `@oas-ui/core/ime` 子路径与主入口导出（`isComposing` 或旧引擎 `keyCode === 229` 兜底，兼容原生 `KeyboardEvent` / `InputEvent` 与框架合成事件的结构类型 `ImeKeyEventLike`）；移除 4 处私有 `isComposing` 拷贝与 20 余处裸 `isComposing` 判定（统一走共享谓词，保留各组件 `compositionstart/end` 状态双通道与既有短路顺序，不引入包装 hook）；附静态扫描守卫禁止生产源码回流私有拷贝与裸 `keyCode === 229`
- **test(ci)：Vitest 单测环境分流为 node / dom 双项目**：`vitest.config.ts` 采用 `test.projects` 拆分——75 个经 import 闭包核查与实跑验证的纯逻辑测试（算法/模型/源码扫描/SSR）走 `node` 环境（配最小 `vitest.setup.node.ts` 注册内置图标集），其余 374 个文件走 `happy-dom`（`dom` 项目）；新增测试默认落 `dom` 零配置安全，全量文件数与用例数零删减，两项目支持 `--project=node` / `--project=dom` 独立运行并受 `VITEST_MAX_WORKERS` 统一约束
- **fix(ui)：模态级联收起跳过 virtual 宿主受控浮层并加固高并发 e2e 与体积档位**：`oas-modal` 关闭边沿级联收起跳过 `oas-tooltip` / `oas-popover` / `oas-popconfirm` 的 `virtual` 虚锚点模式（`open` 由宿主完全控制，不再被 `removeAttribute('open')` 误关；`select` / `tree-select` / `command` 的 `virtual` 为虚拟滚动，照常收起）；`message-scroller` 可见性 demo 补 `auto-scroll` 覆盖首帧后异步追加行的贴底跟随；WebKit 原位 Tab 焦点断言改条件轮询消除原生异步推进竞态；全量入口链 gzip 天花板按归因由 1330 KB 微调至 1360 KB（实测 1334.0 KB，共享设施多组件复用只计一次）
- **feat(ui)：menubar 桌面子菜单默认 portal 化与嵌入收口**：`oas-menubar` 新增 `portal`（缺省 `on`，`off` 回退局部 `absolute`）与 `append-to`（非空且命中时优先于 `portal` 开关，未命中回退原位）；桌面模式一级下拉、「···」收纳弹层与多级嵌套子菜单经共享 `mountOverlayPortal` 挂入全屏感知的默认宿主（移动端汉堡面板、SSR 与内嵌他组件 shadow 恒原位），逃逸祖先 `transform` / `filter` / `backdrop-filter` / `overflow: hidden` 捕获与裁剪；深度有序会话管理（关闭 / 收敛 / `items` 重建 / 断连按深度从深到浅销毁并把面板还回锚点，原位零内联残留、零孤儿 `.oas-portal-menubar` 宿主）；跨宿主悬停桥（portal 态菜单栏 `mouseleave` 120ms 延迟收起，进入菜单栏 / 子菜单宿主 / 嵌套项取消）；portal 态视口矩形物理定位与既有翻转判定夹取；键盘 / 焦点 / Tab 陷阱跨宿主查询与勾选同步，开态接入共享 Esc 层（焦点在菜单内回焦顶级项、在菜单外不抢焦、不穿透底层 modal）与桌面 portal 外点收起，并防 DOM 还原瞬间合成 `mouseenter` 重开；中英《响应式布局》指南、组件文档与 API 生成物同步默认 portal 覆盖清单及 `portal` / `append-to` 说明
- **fix(ui)：tabs 系浮层接入共享 Esc 层与嵌入边界契约补记**：`oas-tabs`「更多」下拉与 `oas-tabs-manager` 标签右键菜单接入共享 `overlay-stack` Esc 层（修复模态内按 Esc 连带关闭底层模态；焦点在菜单内回焦触发器、在菜单外不抢焦，关闭 / 断连无幽灵层）；中英《响应式布局》指南补记 `menubar` 子菜单、`slider` 值气泡、固定宿主悬浮钮（`float-button` / `speed-dial`）与非模态 `top-layer` 后端的嵌入边界契约
- **feat(ui)：popover / tooltip / hover-card / command / tour 与 breadcrumb 默认 portal 统一及模态子浮层生命周期收口**：`oas-popover` / `oas-tooltip` / `oas-hover-card` / `oas-command` / `oas-tour` 与 `oas-breadcrumb`（折叠「…」与项级下拉菜单）新增 `portal` 属性（缺省 `on`，`off` 回退组件 shadow 原位），未设 `append-to` 且直连 document 打开时经共享 `mountOverlayPortal` 挂入全屏感知的默认宿主（显式 `append-to` 优先，SSR 与内嵌他组件 shadow 恒原位），逃逸 `transform` / `filter` / `backdrop-filter` / `overflow: hidden` 祖先捕获与裁剪；`oas-modal` 焦点陷阱与 `overlay-inert` 复用共享 `collectLogicalPortalHosts` 逻辑子树活跃宿主收集，合并圈识别子组件 portal 控件并在边界让位内层自带陷阱的 `popover[trap-focus]` / `popover[modal]` / `command`；`oas-modal` 断开重连幂等重绑全局监听（嵌套模态随外层 portal 搬移后 Tab 陷阱与 `confirm-on-enter` 保持有效）；父 `oas-modal` 关闭边沿按最近逻辑模态归属级联静默收起非模态子浮层（含子组件 shadow 内自建浮层，不连带关闭嵌套 `modal` / `drawer`，不误发 `oas-open-change` / `oas-cancel` / `oas-finish`，`oas-tour` 既有 `oas-destroy` 契约保持）；`oas-breadcrumb` 下拉接入共享 Esc 层（焦点外移仅收菜单不抢焦，`update` 重建保持 LIFO 栈位，断连清空展开态）并新增 `closeDropdowns()`；`oas-tree-select` 新增可写 `open` property、`oas-command` 新增 `closeSilent()` 静默收起通道；中英《响应式布局》指南同步校准默认 portal 清单、恒原位豁免（视口锚定 / 全屏水印与加载 / `menubar` 子菜单 / `floating-panel` `absolute` 定位）与组合边界
- **perf(ci)：e2e 耗时均衡分片（含超大文件用例级拆分）与自托管 runner 并发预算**：新增 `scripts/e2e/plan-shards.mjs`，按 `--list` 单元与历史耗时（`scripts/e2e/shard-durations.json`）做确定性 LPT 装箱 + 局部搜索，对超过 `max(60s, 公平份额 × 0.35)` 的超大文件自动拆成单条用例 `[project] › file › ...titlePath` 参与装箱（采用 Playwright 原生 `›` U+203A 分隔以兼容标题内 ASCII `>`；含 `›`/换行/重复标题/严格段前缀重叠/`CONTRAST_BASELINE=update` 基线 spec 不拆守卫），默认 `--durations` 与 `--out` 锚定仓库根（清单输出至 `.e2e-shards/`，避开 Playwright 启动清空 `test-results/` 导致 ENOENT），`--harvest` 按报告实际 `results[].duration` 累计（含重试）并对 >60s 重文件额外收割单条用例耗时、对文件级 0 命中陈旧单条 key 打印告警（部分改名不阻断；自测仅对基线已覆盖单元断言命中质量，新增无基线 spec 不计入分母不误红；分片生成写盘前内置 `assertPlanCoverage` 零丢失零重复零未知 fail-closed 不变量，并提供 `--verify` 供 build 后一键核验（默认纯内存校验不写盘，显式 `--out` 才落盘），脚本自测兼容 build 前执行——纯函数与合成清单用例照跑，依赖真实 `--list` 的用例在 workspace dist 未构建时显式跳过），首版基线由真实 CI 分片报告经一次性按分片中位数归一化生成；CI `e2e`（6 片）与 `e2e-webkit`（4 片）改以 `--test-list` 执行，消除大文件独占整片造成的耗时倾斜（不减少任何用例与断言）；新增 `scripts/e2e/run-shard.mjs` 与 `scripts/e2e/host-workers.mjs`，GitHub 托管与自托管 runner 共用同一 workflow（仅在 step 级 `env` 以标准 `runner.environment == 'self-hosted'` 表达式注入显式配置，无平台专用分叉）：GitHub 托管独立 VM 保持 main 每片 4 workers、webkit 每片 2 workers；自托管 12 CPU 栈显式配置 `OAS_HOST_E2E_BUDGET=12`（目标预算）与 `VITEST_MAX_WORKERS=3`（可按部署机核数调整，不按 `os.cpus()` 推算），main `--max-workers=3 --min-workers=2`、webkit `--max-workers=2 --min-workers=1`，按活跃分片心跳槽位动态收敛各片 `E2E_WORKERS`（main 保底 2 在极端共存允许全机约 14~16 workers（12 CPU 的 ~1.17~1.33 倍）利用浏览器等待空窗，稳态 6 片×2=12 / 4 片×3=12，10 片共存约 58min < 100min 超时；默认错峰 `3000+(shard-1)*500ms`，job 超时 100/70min，非法预算或 `--min-workers` 报错退出 1，心跳瞬时损坏自愈），避免 CPU 超卖、外层 cgroup 节流与调度抖动；配套 `node --test` 自测接入 `release:check:test`，`docs/engineering.md` §2 同步调参与 `--harvest` 滚动校准方法
- **fix(ui)：减少动效、全屏焦点与 i18n 幂等修复**：`oas-drawer` 修复 `prefers-reduced-motion: reduce` 下开态过渡未被停用的问题（开/关过渡均停用）；`oas-modal` / `oas-drawer` 修复 Firefox 退出全屏时 `resize` 先于 `fullscreenchange` 触发会话重建丢焦的问题（全屏翻转窗口复用会话经 `retarget` 迁移），并修复普通 portal 迁入全屏容器后背景 `inert` 未重算致浮层不可点、top-layer 重开 `showModal()` 焦点被抢到关闭钮的问题；`@oas-ui/i18n` `setLocale` 对相同已注册语言包幂等早退（同名新对象覆盖仍正常通知），文档站 `Layout.vue` 改用 `getLocaleName()` 比较，消除每次进页全库二次 `update()`
- **fix(ui)：bottom-sheet 视口重算、软键盘补位与 passive 边缘闭环，统一手势取消语义**：`oas-bottom-sheet` 视口 resize/横竖屏切换按新面板高度重算半开停驻位移（拖拽中不抢手势）；`keyboard-aware` 在 `visualViewport.offsetTop > 0` 时经 `--oas-keyboard-inset` 抬升贴底面板（与拖拽 `transform` 正交合成，拖拽落定后应用）；切入 `passive` 或断开时拆除 portal 归位静态展示并清空内联位移与键盘夹取上限，`passive` 下 resize 与把手按键不再写回位移；焦点陷阱补真实断言；`oas-swipe-cell` `pointercancel` 统一为回到手势前稳态、零事件零震动（对齐 `oas-pull-refresh`）
- **perf(ui)：容器测量两阶段合批与样式守卫升级**：`shared/container-breakpoint` 改模块级共享 `ResizeObserver`，帧内先批量读 `contentBoxSize` / `contentRect` 再统一写缓存派发（消除一帧 N 次交错强制 reflow），同宽去重、末订阅释放清缓存保首发；dvh 豁免升级为 snippet 级精确匹配并拦截任意 `@supports` 块内字面量 `vh`；容器查询成对守卫支持同组件目录跨文件聚合与跨目录登记白名单
- **test(e2e)：脆弱等待加固与显式 reduce 覆盖**：`popover` P23 断点用例改等升级水合 + 偏出重滚收敛等待；`schema-form` matrix/rank 用例去 `force: true` 并补提交前勾选与回显断言；新增 modal/drawer 显式 `reducedMotion: 'reduce'` 即时关闭/回收/回焦与全屏往返宿主保持/焦点恢复三引擎 e2e；`tree` 补动态 `field-names` 后 `aria-disabled` 同步单测；`architecture.md` §A signal 补规划未落地标注
- **fix(ui)：time-picker 首开首帧 RTL 横向越界修复**：`positionDropdown` 将内联宽度写入前移至测量与 `computePosition` 之前（首开列未渲染时原按固有宽夹取、写宽后右缘越界），首开同步帧即按真实边框盒宽度夹取
- **test(ci)：高负载共享 runner 测试时序与性能微基准加固**：modal/drawer 关闭中段采样用 600ms 慢过渡并验证变量穿透 portal 宿主；swipe-cell 合成指针显式受控 `timeStamp` 防调度抖动误判甩动；table 打印→屏显恢复等待对齐 20s；scheduler windowed 改同步挂载 + `expect.poll`；gantt 两万任务绝对灾难兜底调至 600ms（保留 `ratio < 20` 线性增长主判据）；SSR 热渲染改 min-of-5 滤单次 GC/调度长尾

- **feat(ui)：upload 预览/裁剪默认 portal 与 modal/drawer 原生 top-layer 后端试点**：`oas-upload` 新增 `portal` 属性（缺省 `on`，`off` 回退原位），预览与裁剪遮罩经共享 portal 逃逸 `transform` / `overflow: hidden` 卡片裁剪，窄容器舞台缩放改由 `ResizeObserver` 写 `data-crop-scale` 并镜像到 portal 宿主（与原 `@container` 双通道一致），`picture-card` 缩略图补键盘可聚焦与预览关闭回焦；`mountOverlayPortal` 新增 `backend: 'portal' | 'top-layer'`（缺省 `portal`），`modal` / `drawer` 新增 `top-layer` opt-in 属性——模态经 `<dialog>.showModal()` 进入浏览器 top-layer（内建 surface 承载 shadow 兼容 `::part` 与层级账本），`no-mask` 非模态经 Popover API 进 top-layer 不锁背景，嵌套浮层自动归入所属顶层宿主，`cancel` 去重接入 Esc 栈，不支持环境自动回退 `portal`
- **feat(ui)：modal / drawer 默认 portal（`portal="on"` 缺省，`off` 回退原位）**：未设 `append-to` 时打开默认挂入 body 级（或 Fullscreen 全屏内）宿主，显式 `append-to` 优先，SSR 与内嵌他组件 shadow 恒原位——根治缺省原位在 `transform` / `filter` / `contain` / `overflow: hidden` 卡片内遮罩缩成卡片、面板偏移的问题；保留关闭动画播完再拆会话、全插槽逐字节还原、焦点圈禁/归还、背景 `inert` 与层级栈；新增壳内动态子节点自动补桥接（防宿主框架条件渲染/命令式后填内容滞留壳内不可见）与晚填 `initial-focus` 精确补焦；修复 `modal.options().update({ content })` / `prompt.update({ content })` 在桥接态查不到正文段落而静默失效的问题；portal 态 `::part` 走 `.oas-portal-modal::part(...)` / `.oas-portal-drawer::part(...)`
- **fix(ui)：全库浮层定位统一走可视视口矩形 `getViewportRect`**：form 下拉族（auto-complete / cascader / combobox / date-picker / mentions / time-picker / tree-select / color-picker）、data（avatar-group / chart / table 过滤面板与单元格提示）、feedback（tooltip / hover-card / popconfirm）、navigation（breadcrumb / context-menu / dropdown / navigation-menu / tour / tabs more 与右键菜单 / menu / menubar / toolbar）、sidebar flyout 与 commerce filter 全部从旧 `getViewport()` / 手写 `innerWidth/innerHeight` 切换为 `getViewportRect()`，翻转与夹取边界统一为 `[offsetLeft, offsetLeft+width] × [offsetTop, offsetTop+height]`（桌面偏移 0 逐像素不变），已有滚动跟随机制的组件同步补齐 `visualViewport` resize/scroll 重定位
- **fix(ui)：浮层边界清零——sheet 上限精确夹取、inert 栈序保持与模态动画监听治理**：`shared/sheet-max-height` 以探针 computed `max-height !== 'none'` 精确区分未夹取与夹取到 `0px` / 超大值（小包含块负值 `calc()` 不再回退按视口放大）；`overlay-inert` 同模态重复获取原位更新 `getPortalHost` 并以代次作废旧句柄（modal / drawer / command / tour 刷新分支不再先释放再重取，下层模态热拆 `append-to` 不抢栈顶），还原与施加跳过断连节点；`modal` / `drawer` 动画结束回调改单槽 `pendingAnimCleanup`（新动画即取消旧定时器与监听，过期回调亦先清理，`cleanupFns` 不随开关次数累积）
- **fix(ui,ssr)：浮层上限解析统一、popover 滚动解耦、command 非破坏补焦与 ssr 冷装载守卫**：新增共享 `shared/sheet-max-height`（`px` / `none` 直解，`%` 与含 `%` 的 `calc()` / `clamp()` 经同 shadow 同父瞬时探针由浏览器原生 CSS 引擎按真实 fixed 包含块求值，读取布局 px 不受祖先 `scale`/`zoom` 二次缩放，显式自定义上限只收紧不放大），`bottom-sheet` / `share-sheet` 统一接入消孪生；`popover` 的 `sticky="off"` 与 `close-on-scroll` 正交解耦（关闭跟随不再连带禁用滚动关闭，仅视口变化不重定位，拆除时取消挂起 rAF）；`command` 开态热拆 `append-to`（拆会话后先释放空壳 `inert` 再补焦）与断连重连（`<KeepAlive>` / StrictMode）非破坏性补焦搜索框，保留搜索词/子页/多选状态且不重发 `open-change`；`ssr` 冷装载守卫改为环境兜底宽天花板 + 二次渲染相对倍率（带绝对下限）断言，消除多核并行调度抖动
- **fix(ui)：全量三引擎 e2e 连带修复（模态内浮层 inert 豁免与多级导航跨树 ARIA）**：模态背景 `inert` 按不动点豁免 `owner` 位于栈顶模态逻辑子树内的活跃 portal 宿主（修 modal 内已打开的 `append-to` tooltip / select 被误屏蔽不可点，嵌套模态仍只豁免栈顶路径）；`navigation-menu` 默认 portal 态省略跨 shadow 无法解析的悬空 `aria-controls`（保留 `aria-expanded` / `aria-haspopup`，收纳弹层子项判定改读数据模型），消除 axe `aria-valid-attr-value` 违规
- **feat(ui)：modal / drawer / command / tour 模态背景 `inert` 屏蔽**：新增 `inert-background` 属性（缺省 `on`，`off` 回退不改背景）——模态激活时沿组合祖先链对背景兄弟子树施加 `inert`（跨 Shadow DOM 与 portal 宿主判定，阻断读屏虚拟光标、页内查找与语音控制触达背景；嵌套模态仅栈顶路径豁免，栈顶关闭自动回退下一层；关闭、切 `off`、断连含打开带插槽直接 `remove()` 均精确还原宿主原有 `inert`）；`modal`（无 `no-mask`）/ `drawer` 原位形态同步补 `@media print` 隐藏；修复跨 Shadow DOM 承载时宿主被误设 `inert` 自锁的问题
- **feat(ui)：浮层 Fullscreen 适配与打印媒体隐藏**：`owner` 处于 `document.fullscreenElement`（含 `webkitFullscreenElement`）逻辑子树内时，未显式指定 `target` 的 portal 自动挂入全屏元素（页外被屏蔽组件不挂入防幽灵浮层），新增 `OverlayPortalSession.retarget()` 配合共享 `fullscreenchange` 监听（首个自动目标会话启动、末会话销毁断开）在进出全屏时无损迁移宿主（保留面板引用、插槽桥接、变量与焦点，显式 `append-to` 不劫持）；全部 portal 宿主 shadow 注入样式统一追加 `@media print` 隐藏规则，打印不叠印浮层、不删 DOM 不派发关闭事件，切回屏幕恢复原开态
- **fix(ui)：`visualViewport` 偏移与软键盘遮挡适配**：新增 `getViewportRect()`（含 `offsetLeft` / `offsetTop`，保留 `getViewport()` 既有契约）并纳入 `computePosition` 翻转与双轴夹取；`getKeyboardInset()` 扣除 `offsetTop` 修 iOS 键盘推起时遮挡高估；`popover` / `select` 开态订阅 `visualViewport` 的 `resize` + `scroll` 重定位（键盘推移不触发 `close-on-scroll`）；`share-sheet` 补键盘感知高度收紧；修 `floating` 桶导出对齐
- **feat(ui)：tabs more 下拉 / navigation-menu 面板 / sidebar 移动端触发钮默认 portal**：`oas-tabs` 的 `.more-dropdown` 与 `oas-navigation-menu` 的 `.viewport` / `.overflow-panel` / `.backdrop` 新增 `portal` 属性（缺省 `on`，`off` 回退原位 absolute），开态经共享 portal 逃逸 `overflow: hidden` 圆角卡片与滚动容器裁剪，按触发器视口坐标锚定并保留宽高动画、碰撞翻转、RTL 镜像、变量/上下文转发与键盘导航；`oas-sidebar` 移动端 `position: fixed` 浮动触发钮在 `portal="on"` 下挂入独立轻量宿主（先于抽屉会话挂载保证遮罩盖钮），修复 `transform` / `contain` 宿主内触发钮被捕获错位致抽屉无法打开的问题，切桌面 / `off` / 断连逐字节还原；并修复收纳弹层与 more 下拉对侧 inset 拉伸、开态动态 `backdrop` 层级反超、滚动/缩放跟随、`--vp-w` 宽窄切换粘滞与过渡中帧误判、上翻箭头同步及热切 `portal` 焦点丢失

- **fix(core,ui)：config-provider 上下文跨 portal 保活与排版继承补全**：新增逻辑上下文锚点（`setConfigContextAnchor` / `isWithinLogicalSubtree` / `closestLogicalOverlay`），插槽子组件物理搬入 body 级 portal 宿主后仍沿原 `owner` 祖先链解析 `disabled` / `size` / `locale` / `config` 注入并响应动态切换（含多层嵌套 portal 与桥接后动态新增组件）；`inheritContext` 补全 `font-size` / `font-weight` / `font-style` / `letter-spacing` / `text-align` / `writing-mode` / `color-scheme` 转发；修复 `forwardVars: false` 与 `inheritContext` 同传时变量仍被转发的开关漏洞；`popover` 开启变量与上下文转发并在会话复用时刷新
- **fix(ui)：modal / drawer `append-to` 迁移共享 portal**：根治手写裸宿主仅搬面板导致全部默认/命名插槽内容 0×0 丢失、无变量与 RTL 转发的问题；遮罩 + 面板层容器迁移 `mountOverlayPortal`，全插槽（含裸文本与 `<template slot>`）桥接并逐字节原位还原，补齐 portal 态焦点陷阱（含插槽边界焦点项）、关闭过渡播完再拆会话、宿主层级跟随与断连无孤儿回收
- **feat(ui)：统一浮层层级注册表 `shared/overlay-z` 与自建 portal 族收敛**：新增显式层注册/注销与逻辑子树排除（修复 `floating-panel` 内下拉被面板盖住、`append-to` 模态/嵌套 shadow 逃出层级扫描、modal 自抬遮罩盖住内部下拉/tooltip）；`floating-panel` 打开/置前入账；`tooltip` / `hover-card` / `command` / `tour` 的 `append-to` 迁移共享 `mountOverlayPortal`（补齐变量/RTL 转发、层级入账、重连二次断连无孤儿宿主、`command` 跨 shadow 打开聚焦与 `tour` 复用刷新）

- **feat(ui)：color-picker 浮层默认 portal（`portal="on"` 缺省，`off` 回退原位）**：颜色面板打开时先搬入 body 级宿主再切显隐与锚定定位，规避捕获祖先的 fixed 包含块改写；纯色与渐变模式（designer 的 2D 色域/hue/stop 轨道与增删 stop）在 portal 态照常拖动编辑；inline 与内嵌承载件恒原位，开态动态切主题即时跟随；并修复 WebKit/Safari 点击按钮不移动焦点致 Esc 失效、渐变端点手柄凸出侧按下跳位与默认文本宽度下拖动落点偏移问题
- **feat(ui)：tabs manager 右键菜单默认 portal（`portal="on"` 缺省，`off` 回退原位）**：标签右键/触屏长按批量关闭菜单打开时移入 body 级宿主（先搬移后视口夹取定位与首项聚焦），关闭还原原位常驻复用；开态动态切档即时生效，外点/触屏抬手免疫/方向键导航在 portal 态保持
- **feat(ui)：sidebar 浮层默认 portal（`portal="on"` 缺省，`off` 回退原位）**：移动端抽屉（遮罩 + 面板层容器，含 header/body/footer 插槽桥接与子元素通道按载体解析）与折叠态子菜单 flyout 打开时移入 body 级宿主，规避 transform/filter/contain 捕获祖先的 fixed 包含块改写；关闭/断开/SSR 拒挂完整还原模板结构；浮动角标钮属常驻控件不搬移；外点/滚动/Esc/方向键/Tab 陷阱扩宿主与深层焦点下钻，键盘打开 flyout 焦点入首项、Esc 回父项，`expand-on-hover` 在 flyout 驻留期间保持展开
- **fix(ui)：overlay-portal 动态主题切换变量刷新**：新增共享主题监听（`documentElement`/`body` 主题属性观察 + `prefers-color-scheme` 兜底，首个会话挂载启动、末会话销毁断开），修复面板打开期间切换明暗主题时宿主转发变量停留旧主题的问题
- **fix(ui)：table `row-auto-height` 测量收敛死锁修复**：收缩探测原挂在测量事件上（事件驱动而非轮询），放行行真高恰等于缓存值时测量无变化不触发重渲染、探测断链，实测行高停滞在首几行、滚动总高不收敛；改为链式 rAF 自驱放行未测行 + 渲染代次挡板（同代次不重复放行防「真高等于预估高」空转、整帧重建换代次防钳回漏测，全部测完自然终止）+ 首帧补观测 + 跨世代待测状态清理
- **fix(ui)：badge 缎带卡片坍缩、premium 暗色对比度与 bookmark 横挂裁字**：card 容器查询节点的子树固有宽度贡献为 0，在 flex 行 / `oas-badge` 包裹等收缩上下文且无显式宽度时卡片坍缩为边框宽（`card` 文档补收缩上下文契约，badge 缎带/质感 demo 补显式宽度）；premium 金属质感由多色渐变 + 文字祖先 `drop-shadow` 改为实底 `--oas-preset-gold` + inset 高光刻感（修复暗色下对比度合成回退误判）；bookmark 横挂改用 `top: calc(50% - 16px)` 定位消除 transform 合成层与 clip-path 光栅化裁字，燕尾尖角改 12px 定深 + 物理内边距避让 + 文字防压缩；zigzag 锯齿端补内边距防切首字母
- **fix(ui)：form-list 虚拟滚动 WebKit 末行不可达**：窗口换帧由「清空再插入」改为「先挂新帧再移除旧帧」，消除清空瞬间内容高度骤降触发 WebKit 就地夹小 `scrollTop` 且不回弹；补目标滚动位恢复与贴底保持
- **fix(ui)：tree-select 虚拟模式高亮项读屏播报**：选项行在嵌套虚拟列表 shadow 内，跨 shadow `aria-activedescendant` 不被辅助技术解析；补常驻 live region（与触发器同树），展开即播报、异步选项晚到补播、方向键移动播报「label，N 之 M」，虚拟承载态不再写悬空 `aria-activedescendant`
- **fix(ui)：多 modal / drawer 栈深层级与层叠账本对齐**：modal 引入打开序栈与栈深 z-index（`isTopmost` 改按打开序，显式 `z-index` 契约不变），drawer 栈深改 `level*2` 消除相邻层 mask/panel 同值撞车且断连出栈全栈重算；新增 `getActiveOverlayMaxZ` 协调，后开 modal/drawer 恒盖住先开浮层遗留的下拉 portal 宿主；层级账本扫描改用公开 `[part="mask"/"dialog"/"panel"]` 选择器；table 开态动态切 `portal` 走轻量直写通道重归位浮层，不触发整表重建、不打断进行中的单元格编辑
- **fix(ui)：嵌套浮层 Esc 逐层退出**：`overlay-stack` 尊重 `e.defaultPrevented`（内层已消费不再向下关模态层）；`color-picker` / `popover` / `tooltip` / `popconfirm` / `avatar-group` / `curtain` 统一迁入 `pushEscapeLayer`（修复先开 modal 时 `stopImmediatePropagation` 拦截自建监听收不到 Esc、先开弹层时一次 Esc 双关、`virtual` 受控 tooltip 吞 Esc 死锁、curtain 抢关插槽内 popover 留孤儿）；`oas-menu` / `menubar` / `input-number` 及表单下拉族仅在真实收起/清空/还原时消费 Esc（修复 dropdown/context-menu 聚焦菜单按 Esc 失效与关闭态吞 Esc），并补齐搜索框与输入组件的 IME 组合态守卫；修复页面存在在屏 snackbar（如语言提示丸）时 `OASSnackbar.onEscapeKey` 抢关最老通知并 `preventDefault()` 吞掉全页浮层 Esc 的问题（有活跃浮层时无归属 Esc 放行给层栈，焦点在 snackbar 内仍只关该条，宿主本地消费摆脱监听注册时序依赖）；修复 snackbar / toast 断连重连（re-parent / KeepAlive）后本地 Esc 监听与 toast 外部暂停/滑动监听丢失的问题
- **fix(ui)：overlay-portal 裸文本桥接与原位精确还原**：`slotSelector=":scope > *"` 按文档序搬移含裸文本节点在内的全部子节点（修复 bottom-sheet/backdrop/curtain/sidebar 裸文本丢失）；桥接节点记录原位锚点，关闭时按文档序正序还原并在锚点未就位时向后匹配最近同父在位锚点（修复动态追加/连续命名 slot 乱序）；修正 `exportparts` 失真注释（light DOM 宿主级 `.oas-portal-<component>::part(y)` 原生可达）；修复 popover `hide-empty` 命名 slot 桥接判空翻转死循环、`destroy-on-hide` 关闭后无法重开、void/自渲染组件误判为空与注释节点误判为内容的问题
- **fix(ui)：badge 燕尾侧挂方向与锚点组合冲突治理**：`bookmark` 侧挂（`ribbon-direction="left"`/`"right"`）按物理挂载侧收敛 `ribbon-anchor`——同侧边中/角锚点折算贴顶/居中/贴底且优先于 `ribbon-vertical`，对侧与顶/底边中矛盾配置实例级 `devWarn` 一次并回落方向默认位；STYLE 补后置防御块清理冲突 inset/translate 合成变量，杜绝浮空错位；`down` × 8 锚点零回归，zh/en 文档补组合契约节
- **fix(ui)：下拉族虚拟与 portal 承载读屏通道全族对齐**：`select` / `tree-select` / `combobox` / `auto-complete` 统一「跨 shadow（`portal="on"` 或 `virtual`）不写悬空 `aria-activedescendant`、同树非虚拟保留 IDREF」；`select` 以 `syncActiveAnnouncement(rowFocused)` 裁决焦点朗读与 live 播报二选一（非 searchable 虚拟 roving focus 成功不写 live 防双播、失败兜底）；`combobox` 展开播报会话先行，`auto-complete` 收起清空 live region 防同项重开静默；各组件过滤/异步收缩刷新播报，开态切 `loading` 不写指向不存在节点的 IDREF

- **feat(ui)：浮层 portal 共享设施 + select 实验性 opt-in（嵌入合规第一步，默认路径不变）**：新增共享设施 `shared/overlay-portal`（body 级宿主 + open shadow 样式注入 + STYLE 变量按宿主 computed 解析值转发 + slot 桥接 + 原父原位还原 + 宿主变化转发回调 + top-layer 后端预留）；`oas-select` 新增 `portal="on"` 实验性开关——打开时面板 portal 到 body 级宿主，transform / filter / backdrop-filter / contain 祖先内锚定精确（原位 fixed 会被捕获错位，审计实测 +17~670px），关闭即还原原位；**缺省即 portal**（三类副作用已消解：宿主状态镜像 / direction·font·color 继承转发 / portal 态 live region 读屏通道，`portal="off"` 回退原位）；表格编辑通道指针抑制 portal 感知；真浏览器回归固化（transform 祖先锚定精确 + 回收 + 交互流 + 原位对照）

- **feat(ui)：栅格 span 容器口径（`oas-grid[breakpoint-scope="container"]`，与视口口径并存）**：新增 opt-in 属性 `breakpoint-scope`（缺省 / `viewport` = 原视口断点，零行为变化；非法值 dev 告警一次后回落视口）。设为 `container` 时，其子项 `span` / `offset` 的断点改按**本栅格宿主的实际宽度**判定——组件被嵌进窄栏 / 窄卡片而窗口很宽时也能正确切换。宿主同时挂 `container-type: inline-size` + `container-name: oas-grid`（定为宽 block 才挂；命名容器对外暴露，宿主可直接写 `@container oas-grid (...)` 定制后代样式）。判定分工：`grid-column` 写在子项根上、`@container` 不能查询容器自身，故子项经 `ResizeObserver` 观察宿主宽度 + min-width 级联映射（`shared/container-breakpoint`：同一宿主多子项共享一个观察器；无 `ResizeObserver` 回落基础值；SSR 首帧按基础值、客户端观察后落定）；口径切换时栅格主动驱动子项重算。`columns` 断点简写仍按视口（自动等分的骨架列数，与 `span` 互斥）。单测（四象限矩阵 / 缺省零变化 / 动态宽度 / 口径切换 / 孤立子项 / columns 模式忽略）+ chromium e2e（1280 窗口 + 320px 宿主：容器口径堆叠、视口口径不切换、宿主放宽还原）
- **refactor(masonry)：列数断点迁移容器口径（可见行为变化）**：`columns` 断点简写从「按视口宽度」改为「按本组件宿主宽度」——规则由 `:host` 的 `@media` 换成 `@container oas-masonry`（宿主 `container-type: inline-size` + 命名容器；规则写在 shadow 内 `.masonry` 上，因为容器自身不可自查询；宿主同时声明 `inline-size: 100%`，放进 flex / grid 父级不会被尺寸包含压成 0 宽）。变量分两层：公开覆盖通道 `--oas-masonry-columns` 优先，容器命中值 `--oas-masonry-columns-cq` 兜底（宿主覆盖不再被断点规则夺权）。钉列（子项 `column`）与 `sequential` 的当前列数改由 JS 观察宿主宽度得到，命中列数变化才重跑 DOM 重排（同一区间内的尺寸抖动不重排）。可见变化：文档正文列内（约 570px）断点简写回落到基础值——响应式演示改为 `2 md:3 lg:4`、钉列演示改用固定 `columns="4"`，不再按窗口宽取 4 列。单测（规则文本 / 宽度穿越重排 / 同区间不重排）+ 既有 e2e 更新
- **refactor(category,matrix)：窄容器适配迁移容器口径（可见行为变化）**：`oas-category`（窄容器类目树折到商品区上方、单列）与 `oas-matrix`（窄容器行标题移到单元格上方）的 `@media (max-width: 480px)` 换成 `@container oas-category|oas-matrix (max-width: 480px)`，宿主挂 `container-type: inline-size` + 命名容器 + `inline-size: 100%`（尺寸包含下必须自带定宽，否则放进 flex / grid 父级会被压成 0 宽——实抓：category 首版漏了宽声明，文档站 flex demo 块里类目树被压成竖排单字）。可见变化：这两处窄形态从此按**组件自身宽度**触发，窗口宽但嵌在窄栏时同样生效。单测（style-conventions 命名成对 + 迁移后无视口宽度媒体查询 + 容器型宿主定宽守卫）+ chromium e2e（320px 容器触发、放宽还原）
- **refactor(masonry / category / matrix)：容器化的两条落地约束（补记）**：三者宿主无条件容器化——`container-type: inline-size` 同时带来 layout containment，宿主成为 absolute / fixed 后代的包含块（放进组件内部的浮层，定位基准会被宿主捕获，`/guide/responsive` 已备案）；同时宿主声明 `inline-size: 100%`，flex 行内多个并排时宽度分配从「内容宽」变为「basis 100% 后再 shrink 均分」
- **feat(flex,space)：断点口径 opt-in 容器口径（`breakpoint-scope="container"`）**：`oas-flex` 的 `direction` / `gap` 与 `oas-space` 的 `direction` / `size` 断点简写支持按组件自身宽度判定。`oas-flex` 走 CSS（`.wrap` 是容器后代，规则 `@container oas-flex`，宿主 `inline-size: 100%`，公开变量 `--oas-flex-direction` / `--oas-flex-gap` 仍最优先）；`oas-space` 的响应式值写在宿主自身、`@container` 不能自查询，故由 JS 观察自身宽度（**不挂 `container-type`**：space 允许被宿主改成 `inline-flex`，尺寸包含会把行内盒压塌）。两者缺省仍是视口口径（零行为变化），非法值告警一次后回落。单测（容器口径取值 / 窄缩回 / reverse / vertical 优先 / 非法值）+ chromium e2e
- **docs：容器口径第二阶段**——`/guide/responsive` 补「保留视口口径的组件与理由」（grid `columns`、三件默认口径、用户偏好/设备能力、文档站骨架）、容器型宿主「同时声明宽度」约定与容器口径清单更新（zh/en）；`grid` 页新增「容器口径的断点」段 + 双口径对照 demo；`masonry` / `category` / `matrix` / `flex` / `space` 组件页同步容器口径说明与 API（`breakpoint-scope` 及 CSS 变量说明，`api:gen` 重生成）

- **feat(ui)：软键盘适配通用化（`shared/soft-keyboard`）+ bottom-sheet 键盘感知（默认开、`keyboard-aware` 可关）**：新增共享模块——`getKeyboardInset`（内插 = `innerHeight - visualViewport.height`：iOS offset 型等于键盘高，Android resize 型为 0——布局已让位，再顶一次是二次偏移，双平台口径写进注释）、`isSoftKeyboardVisible`（默认阈值 120px，工具栏伸缩 ~60-100px 不误判，阈值可配）、`subscribeSoftKeyboard`（`visualViewport` 的 `resize` + `scroll` 双监听、内插不变不回调、订阅即回调当前值、清理摘除全部监听、SSR / 桌面返回空函数），列为构建入口供宿主配方使用（`@oas-ui/ui/shared/soft-keyboard`）。`oas-bottom-sheet` 展开态默认订阅：键盘可见时面板 `max-height` 收紧到 `min(既有上限, 可见视口高 - 上下各 8px 安全余量)`，收起即恢复；面板内文本输入获得焦点（含 slot 内容与嵌套自定义元素的输入）时按 `scrollIntoView({ block: 'nearest' })` 滚入可见区；新增三态属性 `keyboard-aware`（缺省开启、`off` 关闭且大小写不敏感、非法值回落开启），`passive` 模式完全退出，关闭 / 断开即退订。吸底栏让位不进组件（位置属宿主配方），以 `transform` 抬升示例记入 `/guide/mobile`。单测（内插计算 / 阈值 / 去重 / 清理 / SSR + 上限收紧与恢复 / opt-out / passive / 聚焦滚动）+ chromium e2e（`visualViewport` 桩模拟键盘内插）固化
- **feat(bottom-sheet)：下滑速度关断（默认开）+ 半开档位 `detents`（含可见行为变化）**：下滑关闭判定从固定 80px 位移阈值升级为**速度优先**——快速甩下（速度 ≥ 0.5px/ms，与 swipe-cell 同口径）无论位移多少都派 `oas-close { reason: 'drag' }`，慢速拖拽需滑过面板高度一半才请求关闭（无布局环境回落 80px）；`oas-close` 协议与受控 `open` 不变。可选 `detents="half"` 开启半开档位：下滑到面板半高吸附停驻（宿主镜像 `data-detent="half"`，全开为 `"full"`），再次下滑越过判定请求关闭，向上拖回全开；把手同时升级为键盘可操作的档位切换控件（`role="button"` + `aria-expanded`，`Enter` / `Space` 切换），档位变化经面板内 `role="status"` 隐藏状态区播报（i18n `bottomSheet.detent*`，16 语言同步）；未启用 `detents` 时把手维持 `aria-hidden` 装饰语义、零新行为
- **refactor(ui)：新增 `shared/gesture` 手势参数层，swipe-cell / pull-refresh 迁移接入（行为不变）**：把三组件各自内联的 pointer 会话、方向锁、速度窗口与落定判定收敛为单源原语——`beginGesture` / `trackGesture` / `finishGesture`（down→move→up/cancel 封账、`pointerId` 过滤、捕获包装 try/catch）、`lockGestureAxis`（8px 门槛、45° 判纵向、锁定后不可改判）、`createVelocitySampler`（末 N 点窗口化速度、dt 下限 8ms 回退 0）、`settleDirection`（flick 0.5px/ms 优先，否则位移阈值）；纯函数 + 可注入时间，SSR 安全。swipe-cell 的 FLICK / dt≥8ms / 阈值 40 / cancel 视为松手、pull-refresh 的 threshold / max-pull / 渐近阻力 / cancel 强制回弹零事件等数值与语义逐项保持，既有单测原样全绿；新增 gesture 单测（速度矩阵、方向锁 45° 边界、dt=0 回退、取消语义）；工程清单与 `/guide/mobile` 登记「手势优先走 shared/gesture」

- **fix(a11y)：tree 禁用节点与 checkbox 达限锁定项补 `aria-disabled`（读屏可感知禁用）**：走查发现两组件「视觉禁用但辅助技术无感」——tree 节点的 `data-disabled`（节点级 `disabled`、`field-names` 别名、整树 `disabled` 传导三条路径同一渲染入口）与 checkbox-group 数量达限锁定的 `data-limit-blocked` 此前都只走视觉通道；现给 treeitem 与内层原生 checkbox 同步 `aria-disabled="true"`，启用/解锁时移除、不置 `"false"`（与 menu 现有禁用语义同口径；锁定项仍可聚焦、点击回传 `oas-limit-blocked`，不改成原生 disabled），项自身 disabled 已由原生属性承载语义不重复挂；单测覆盖禁用标记/启用无残留/整树传导/动态切换，qa-regression 固化；windowed 虚拟行路径由单测覆盖，tree / checkbox 双语文档无障碍段与 ui-spec §2.3 同步登记
- **feat(ui)：触觉反馈（haptics）跨组件能力**：新增 `shared/haptics`（Vibration API 封装）——档位 `tap` / `success` / `warning` / `error`；三态属性 `haptics`（`auto` 默认仅粗指针设备 / `on` 强制但只绕过设备门控 / `off` 关闭，非法值按 auto）；门控优先级「全局开关 → `prefers-reduced-motion: reduce` → 设备门控」，前两者任何属性都不能越过；SSR 与无 `navigator.vibrate`（iOS Safari / 桌面）静默降级，不抛错不改交互结果。试点接线：number-keyboard（按键真正产生输入/删除，长按连删只在首删）、swipe-cell（手势落定且开态真正变化）、pull-refresh（越过阈值触发刷新，`success` 档）。宿主经 `@oas-ui/ui/shared/haptics` 的 `setHapticsEnabled` 全站关闭（该入口进构建入口，避免全局开关被 tree-shake）；新增单测与真实浏览器 e2e（vibrate 调用记录 + off/on/reduced-motion 三态）；指南 `/guide/mobile` + 三组件文档 + ui-spec §2.2 登记 + CEM 同步
- **fix(ui)：视口高度上限 vh → dvh 渐进增强**：bottom-sheet / modal / drawer / share-sheet / navigation-menu / upload / image / coupon / filter 与 layout 视口锁定模式的整屏高度上限改用动态视口单位——字面量用相邻双声明（`90vh` 后 `90dvh`），`var()` 形式用 `@supports (height: 100dvh)` 门控（变量替换后值非法属 computed-value 阶段失效，会回到初始值而**不是**上一条声明，故 var() 不能靠顺序回退）；`var()` 形态的宿主覆盖通道不受 dvh 分支影响（纯字面量组件无变量通道，上限由组件内定）；移动浏览器地址栏/工具栏伸缩时底边与对话框不再被遮；源码守卫扫描两种形态并自测（字面量要求相邻同值 dvh，var() 要求 @supports 块内同变量 dvh）

- **feat(ui)：容器查询首批试点（transfer / upload / time-select / card）**：architecture「容器查询优先」原则落地（原仅 2/192 组件使用）——transfer 双面板 480px 视口堆叠改容器口径（嵌入窄侧栏/窄卡片时视口宽也正确堆叠）、upload 400/340px 两档与 time-select 480px 迁移容器口径、card 新增窄容器堆叠形态（`orientation="horizontal"` 横向卡在 ≤480px 容器自动退化封面在上内容在下，宽容器保持左图右文，默认纵向卡零变化）；命名容器规范（`container-name: oas-<name>` + 查询带名防嵌套误命中）+ 防塌缩三规（container-type 只挂定宽节点/高度查询需外部给高/卡片容器挂 shadow 最外层 wrapper）；单测命名成对守卫（有 container-name 必有同名查询）+ e2e 窄容器嵌入固化（桌面视口 1280 + 宿主 320px 定宽——真正区分容器口径与视口口径）；新增指南 `/guide/responsive`（容器口径 vs 视口口径选型 + 防塌缩约定 + 浏览器下限 Baseline Widely 2025-08 / iOS 16+）；transfer 宿主由「内容收缩宽度」改为「占满容器宽度」（容器查询需要确定宽度，属必要代价），需要收缩布局的宿主自行约束宽度

- **docs：英文总览页 StatusBar 显示名与侧栏对齐**：`status-bar` 条目显示名改 "StatusBar (Mobile)"（与 A 批侧栏 `enItemNames` 同一套显示名），`statusbar` 保持 "StatusBar"，描述行不动
- **fix(scheduler)：`.day.outside` 排除选中/范围类（预防性护栏）**：与 calendar 跨月选中格修复同口径——`:not(.selected):not(.range-start):not(.range-end)`；当前 scheduler 无这些状态类，属零行为变更的护栏（防未来加选中视觉时被 outside 弱化覆盖）
- **test(a11y)：NVDA 走查脚本支持 `--only` 单场景与 `--list`**：40 个场景以 open() 边界登记（重名加序号），`--only <scenario>` 单场景跑、`--list` 列场景、未知名早校验（早于网络与 NVDA 动作）；无 `--only` 时全量跑行为不变——单项验证成本从全量 40 场景降到单场景
- **test(e2e)：tour typewriter 采样改为等增长**：固定 `150ms × 5` 采样改「循环采样直到出现增长（上限 5s）+ 收尾补采」——断言语义不变（首值 < 末值、单调不减），消除固定窗口的时序脆弱；本地 webkit + firefox × 4 重复稳定
- **fix(release)：verify-quality 兼容 gitea Actions**：gitea runner 无 gh CLI（v2.7.1 发布时 verify-quality 因 `spawnSync gh ENOENT` fail closed）——环境判定（`GITEA_ACTIONS=true`，Gitea 会同时注入 `GITHUB_*` 故不能用它认环境）→ gitea 分支用 `GITHUB_API_URL` 的 actions/runs API 查同 SHA CI run（token 取 `GITHUB_TOKEN`/`GITEA_TOKEN`），`normalizeGiteaRun` 纯函数把 Gitea 单值状态归一化为 GitHub 的 status+conclusion 形状（未知状态 → completed + 原值，自然 fail closed）——**判定矩阵只走 `evaluateCiRuns`，不出现第二套放行逻辑**；GitHub 分支零改动（gh api 原样）；本地 mock 验证 38 passed（含 gitea 绿放行 + run 在跑/API 500/响应异常三态 fail closed）

- **fix(docs)：语言提示丸按实测矩形让开顶栏**：窄宽度（≤1024）+ 语言提示条同现时，提示丸（fixed 覆盖层，y=12~52 落在 64px 顶栏带内）压住「指南」与「设计 Token」左端致视觉截断——根因是覆盖层遮挡而非布局挤压；`LangHint.vue` offset 改实测自适应（量提示丸矩形与顶栏可交互控件求交，相交则下移至顶栏实测高 + 8px，否则保持栏内浮放；不写死断点——提示丸宽度随文案/语言变化），resize/文案/可见性变化重算；homepage.spec 加提示丸让位回归守卫（1024 下不与搜索框/导航项相交、导航项不截断）
- **test(e2e)：时序敏感断言改轮询收敛/快照断言（CI flake 根治）**：tour 滚动帧数（前置信号 ≥2→≥1，真不变量「每个中间帧都隐藏」保留）与 append-to=body（poll 成功后再读一次的竞态改轮询返回快照）、table-server hover/idle 颜色（过渡中途取色改 poll 收敛终态）、tree-select 移动端抽屉（5s waitForFunction 改 poll 10s 含形态标记）、marquee 速度通道（布局落定前轮询收敛再精确断言）、conversation track-visible（二次读取改收敛快照）——语义不变（验证目标原样），只消除时序竞态；本地 firefox+webkit 重复跑稳定（tour 36/36、目标用例各 4 passed、全文件 105 passed）

- **docs(site)：英文侧栏 StatusBar 同名区分**：`status-bar`（移动端状态栏占位）与 `statusbar`（桌面底栏）在 en 侧栏同文（en 名派生 `text.split(' ')[0]` 缺陷）——新增 `enItemNames` 按链接定向覆盖表（`status-bar` → "StatusBar (Mobile)"，组件英文名/页面标题/API 契约不动）+ 侧栏显示名唯一性守卫（同文撞名必须显式区分）
- **chore(deps)：测试工具链精确锁**：`@guidepup/guidepup` ^0.41.0→0.41.0、`@guidepup/playwright` ^0.21.0→0.21.0、`shiki` ^4.6.0→4.6.1（lock 实际解析版本）——测试/构建工具链补丁漂移防护（guidepup 补丁改 NVDA 驱动→走查漂移、shiki 补丁改高亮→e2e 漂移），lock 仅改 3 行 specifier（frozen-lockfile 复核零解析漂移）

## [2.7.1] - 2026-12-09

- **fix(a11y)：axe 比值法对比度存量清偿（576→0）**：① 8 个文字色 token 保 hue 精算微调——text-secondary `#71717a→#6e6e77`、success-text `#11813a→#117e39`、warning-text `#a75c05→#9f5705`、danger-text `#d82525→#cd2323`、magenta/red/volcano/blue/geekblue-text 同法（blue 压深后与 geekblue 色距 7.7<8 触发派生守卫，双值联动退让 ΔE≥8）；② steps 的 extra/optional 弱化说明文字误用禁用色（2.56:1）→ 修正为 secondary；③ primary 本色做文字的场景（steps finish 箭头格、anchor current、category 选中、code/alert 展开钮，3.97-3.98:1）→ 归位 `--oas-color-primary-text` 安全档；④ success/warning 实底白字 3.18-3.29:1 → 统一 button 既有掺深配方（color-mix 掺 text-primary 80%/78%）推广至 badge、notice-bar solid、progress、statusbar、toggle-button pressed、alert filled、popconfirm（dark 掺亮变深字），danger/primary 实底 axe 实测达标保持本色；⑤ button 实底副文本 alpha 混合 axe 合成后 4.08/4.31 双踩线 → 直接用 on 档不透明；⑥ typography 深度档硬编码 mix 4.07/4.49 踩线 → token 化（secondary-strong/secondary/disabled）；⑦ log ANSI 映射加 WCAG 4.5 双门禁（保 hue 向底色混合，可读性优先于内容保真的既有立场延续）；⑧ docs 暗色内联代码底归位 `--oas-color-ink`、正文链接色归位 `--oas-color-primary-text`；⑨ grid 占位格 18.66px 大文字档蹭豁免（复核驳回）→ 回常规字号 + 实底 sink 换 text-primary 压深（14px 白字手算 5.68 真达标）+ `text-wrap: balance` 折行均衡 + 栅格 stretch 同行等高；感知对比度三档硬闸保持全绿，基线 `a11y-contrast-baseline.json` totals.ratio 576→0（明暗双主题 427 用例绿）
- **fix(a11y)：禁用色语义复核——视觉弱化元素归位可读通道**：走查发现部分元素只是视觉弱化（走 disabled 色，依赖 axe 禁用豁免跳过对比度评估）并非真禁用——calendar/scheduler 非当月日期（可点击选中相邻月/触发 day-click）、coupon 过期/已用面额（用户必须读的信息）、comment 已解决态作者/时间/回复/引用（回看解决过程必须读）、typography depth-3（弱化档 API，与 depth-2 视觉合并、属性 API 不变）从禁用色（2.56:1 不可读）归位 secondary 通道（白底 ≈4.98:1 真实达标；coupon 弱化底/accent 色条、comment 划线等状态视觉保留）；menu 的 disabled 项、calendar 的 min/max/disabledDate 格为 aria-disabled 真禁用，保留不动（对照组）；需要真禁用语义显式用 `type="disabled"`（映射保留）。基线重生成 totals.exempt 1342→52、ratio 保持 0
- **fix(a11y)：可读性隐藏债清偿（axe 不扫 hover 的补账）**：category 返回钮 hover 文字从 primary 原色（on 白 4.29 压线）归位 `--oas-color-primary-text`（≈5.4:1，边框保持 primary 视觉语义不变）；log 彩色 ANSI 底前景兜底 `readableOnBackground` 补 WCAG 4.5 门禁（与 truecolor 映射双门禁同口径）——有显式前景双达标原样保留、不达标保 hue 校正，黑白兜底仅限无前景场景（不再丢弃用户指定色丢 ANSI 语义；红底黑字产物从「改白」变为「向白混的近白浅灰」，单测同步）；NVDA 走查 cascader 场景初始触发器名称断言收紧为 aria-label 实词锚点（旧裸「区」被 Firefox 角色词「区域」污染出假过），Firefox 侧名称未播报登记为走查观察项（IA2 暴露差异，组件语义在 DOM aria-label，不修组件）
- **feat(a11y)：NVDA 走查通道支持 Firefox 组合**：`scripts/a11y/nvda-check.mjs` 新增 `--browser <chromium|firefox>`（默认 chromium 零破坏）——NVDA 对 Firefox 走 IA2 桥接，Guidepup 驱动 NVDA 本身与浏览器无关；Firefox 启动不带 chromium 专有 flag（检测到 NVDA 自动启用 IA2）。实测：NVDA+Chromium 基线 41/41 全绿（回归证明）、NVDA+Firefox 41/41 全绿零断言修改（6 处播报措辞差异在既有中英容错正则内；cascader 初始触发器名称 Firefox 侧未播报登记为走查观察项——IA2 暴露差异，DOM aria-label 在，不修组件）
- **build：perf:bench 加大 Node 堆上限至 8GB**（happy-dom DOM retained 随组件面增长，100 迭代的 table/select/form 用例超默认 4GB 堆实测 OOM；8GB 一次通过，8 项预算断言全 PASS）
- **fix(a11y)：calendar 跨月选中格文字被 outside 弱化覆盖**：点击交互翻月后 selectedDate 落在视图外周 → 该格同时带 outside 与 selected 类，T50 新增的 outside 弱化规则与 .selected 同特异性、源顺序在后 → 跨月选中格的实底白字被弱化色覆盖（light #6e6e77 on #0b6cff / dark #c6c6ce on #9ecdff，交互态 axe 实证）——旧禁用色时代同被覆盖但被 axe 禁用豁免掩盖，归位 secondary 后暴露；修复：outside 规则加 `:not(.selected):not(.range-start):not(.range-end)`（同族 range 端点一并保护），实底文字保持 on 档对比（light 白 on primary axe 4.56 / dark 深字 on 亮蓝 ≈9.97）；typography.spec depth 断言同步 T50 视觉收口语义（depth-2 === depth-3 同色、各档不复用禁用色与主色）
- **fix(a11y)：qa:audit 守卫清偿**：ANSI 16 色板定义（light-dark 明暗双值，terminal 固有调色板）与 premium 缎带金属刻字（近黑凹刻 + 顶部高光，金底派生皮肤固定装饰色）登记 color-literal 例外（snippet 漂移安全匹配 + reason，共 18 条）；a11y.spec 反证自检断言精确化——删页不一致条数从 `toBeGreaterThanOrEqual(1)` 改为数据派生精确断言（非零键计数现算，消 qa:audit 弱断言违规）；`node --test scripts/qa/assert-audit.test.mjs` 41/41 全绿
- **docs：导航重组（文档层，组件零增删）**
- **docs(a11y)：无障碍声明升级——WCAG 2.1 AA 符合**：1.4.3 对比度全站清零（axe 比值法违规 576→0、感知三档硬闸保持全绿、真禁用豁免属合规豁免）→ SC 1.4.3 与 WCAG 2.1 Level AA 由「部分符合」升级为「**符合**」（整体保持部分符合——2.5.8 目标尺寸仍有声明豁免项）；已知问题 2 清偿（删除线留痕、编号不重排）；读屏器覆盖更新为 NVDA（Windows，Chromium 与 Firefox 双浏览器，41 场景）+ TalkBack（Android 15 模拟器，AX 树逐开关验证），VoiceOver（macOS 走查包已执行 / iOS）与 JAWS 如实保留待补；测试方法第 4 层扩展双浏览器与 TalkBack；typography depth-3 / coupon 弱化态 / statusbar 实底配方的文档与 CSS 变量默认值表同步（api-descriptions 源头 + api:gen 正确流程）：表单组 41 拆为录入 24 / 选中与调节 12 / 表单编排 5（组内保持 slug 字母序）；新增浮层组 6（tooltip / popover / hover-card / popconfirm / dropdown / context-menu，自反馈与导航两侧收拢）；反馈 27→23 更名「反馈组件」、导航 22→20；新增独立指南页 `/guide/motion`（zh/en：设计原则 + 四 token 详解 + 减弱动效 + 宿主复用示例，侧栏指南区与「设计 Token」并列；tokens 页回到索引形态、动效行链到指南页）；`status-bar` / `statusbar` 两页补「与 X 的分工」辨析行与空格分隔的检索词行（本地搜索按空白分词，句中词不建索引——「底栏」「刘海」实测生效）；zh/en 侧栏、zh/en 总览与 `llms.txt` 五处随 `sidebar.ts` 单一数据源再生；导航守卫新增四条（每页恰在一组 / 浮层收拢 / 表单三段并集守恒 / 动效锚点与真实标题一致）

## [2.7.0] - 2026-12-06

- **fix(switch,slider)：高对比模式兜底**：`forced-colors: active` 下两组件形态全凭底色 + 阴影，系统强制背景后整体消失（真机走查实测：白轨道白滑块不可辨）——回系统色找回形态：switch 轨道 `CanvasText` 描边、滑块 unchecked=`CanvasText`/checked=`Highlight`；slider 轨道 `CanvasText`、选中段与拇指 `Highlight` + 2px `Canvas` 环；qa-regression 固化 2 例锁可计算系统色（原生 range 拇指被 UA 钉透明为硬限制，值位置由选中段边界色表达，已在 spec 注记）

- **test(e2e)：toolbar-toggle 透明色断言改按 alpha 判定**：原按序列化字符串比 `rgba(0, 0, 0, 0)`——`transparent` 的计算值序列化跨引擎/主题不同（`rgba(127,185,255,0)` 同样全透明），字符串比对是误报源；改为解析 alpha（`transparent` / `rgba()` / `color(srgb … / a)` 三形态），未选中断言 `alpha === 0`、可区分断言选中 `alpha === 1`
- **test(e2e)：snackbar 链接色用例 flake 修复**：根因是该用例在 beforeEach 之外二次 `goto` 同一页——全新 document 里 `window.sbOpen` 要等 demo `<script setup>` 的 async import 回调跑完才定义，点击 inline `onclick` 抛 ReferenceError、`open` 没设上（组件打开链路本身同步，不存在「打开慢」）；删冗余 goto、按 demo 标题+按钮文本锚定、等待改 `expect.poll` 定向 `#sb-slot.oas-open`。修好后暴露第二层：WebKit 下链接色读取落在文档站 `a` 颜色过渡的 ~120ms 插值窗口（实测逐帧采样），断言改为 poll 收敛到主色
- **test(e2e)：navigation-menu / tooltip 三条 rAF 悬挂 flake 修复**：`tooltip merge 8 向`（firefox 120s 整测超时）与 `navigation-menu 垂直指示条`（webkit predicate 5s 超时）均为 headless 停帧时页面内 `rAF` 链不 resolve——前者改 Node 侧 `expect.poll` 几何/状态收敛（与渲染帧解耦），后者改按 `data-value` 唯一定位 + 几何对齐收敛（15s 窗）；同族隐患 `navigation-menu` 浮层 hidden→visible 用例的 5 处 `await raf()` 改 rAF 与 50ms 定时器竞速（渲染健康时 rAF 先到，停帧时定时器兜底）
- **fix(carousel)：补 `prefers-reduced-motion`**：切页滑动位移（`.track` transform 过渡）在减少动效偏好下置 `transition: none`（瞬时落定）；autoplay 与暂停按钮逻辑不动（WCAG 2.2.2 已由显式暂停钮满足）
- **docs：无障碍页双语对齐**：en 补「AX 树快照审计（本地 opt-in）」条目（zh 有 en 缺）与无障碍声明页正文链接；zh/en 引导句去掉写死的条数（「两条补充通道」实际列 4 条）
- **ci：新增 `pack:check` 发布包内容门禁**：对 8 个可发布包跑 `npm pack --dry-run --json`（只读、不产 tarball）校验 tarball 清单——`exports` 每个条件值全覆盖、`files` 声明兑现、包级必需清单（ui 的 `custom-elements.json` / `dist/types/tag-names.d.ts` / CDN 产物）、`src/` 与测试文件零泄漏；自测随 `release:check:test` 执行，CI 在 build 之后强制（防「exports/files 指到没进包的文件」）
- **test(e2e)：conversation `track-visible` 断言改几何现算期望**：原断言以「滚动前可见集快照」为对照基线，视口容得下全部行时按构造必假红（CI 实挂）；改为现场按「与视口正面积相交」现算期望集并与 `visibleMessageIds` deep-equals，「滚动改变可见集」与 `oas-visible-change` 文案改为几何期望确实变化时的条件断言
- **test(e2e)：interactive-a11y calendar 页分片**：23 个 demo 从「cap 12 抽样」改为 3 片全扫（复用 select 的分片机制），单片本地实测 64–69s、按 CI/本地 ≥5× 投影定 480s 档——修 CI 满载下两次撞满 480s；date-picker 实测 39.3s 不分片
- **test(e2e)：select / tree-select 的 WebKit Tab 契约启用**：document 级收面板兜底落地后，原「加固后启用」的跳过理由已过期；两条用例移除 WebKit 跳过，按引擎分支断言（WebKit 口径：面板收起 + 焦点不落 body / 不卡组件内部）
- **fix(navigation-menu)：补 `prefers-reduced-motion`**：面板方向位移（`from-start`/`from-end`）与二级面板滑入动画在减少动效偏好下置 `animation: none`（含 RTL 镜像选择器，同特异性靠源顺序压住）
- **fix(swatch)：`shape="circle"` 圆角补兜底**：`--oas-radius-full` 全仓未定义，原 `var(--oas-radius-full)` 无兜底导致 `border-radius` 声明整条失效（圆形渲染成 rounded）；补 `999px` 回退并加样式断言
- **docs：anchor 页假 token 修正**：`--oas-text-secondary` 全仓未定义（正确名 `--oas-color-text-secondary`），照抄会拿到空变量
- **chore：包级 tsconfig 去增量缓存**：8 个包移除 `composite: true`（根 tsconfig 已先行移除）——增量缓存会让 `tsc --noEmit` 假绿（干净树 50 错、带缓存仅 1 错）
- **fix(ide)：opt-in 类型增强产物落 `dist/types`，修「增强空转 + 仓库 typecheck 假绿」**：tag-names.d.ts 生成内容按 dist/types 镜像布局写相对导入，此前却落包根——导入从包根解析不到任何 .d.ts（全部退化为 any）：消费方 `/// <reference types="@oas-ui/ui/tag-names" />` 空转，且包根文件被仓库根 tsconfig 的 `packages/**` include 扫入、全仓 DOM 查询/创建类型退化（干净树 `pnpm typecheck` 50 错、本地增量缓存下假绿 1 错）。现改落 `dist/types/tag-names.d.ts`（相对导入可解析、不进仓库 tsconfig 作用域，真正 opt-in），`exports["./tag-names"]` 指向随动、`files` 移除包根文件；根 tsconfig 移除 `composite`（不再产出/复用 tsconfig.tsbuildinfo，typecheck 每次全量真校验）；`generate.mjs --check` 增两条守卫：导入说明符必须从产物目录解析到真实 .d.ts、包根残留 tag-names.d.ts 即红并提示删除
- **docs(ci)：zh/en 结构对齐门禁进 CI**：`pnpm docs:zh-en`——双语页形状三指标（##/### 标题层级序列 / DemoBlock 数 / `## API` 节表格数据行数）逐对比对，任一侧单方面增删章节/示例/API 行即红；现存漂移登记 `scripts/docs-sync/zh-en-baseline.json`（带 reason，双向锁死：未登记漂移红、修复后陈旧条目红）。自测 `pnpm docs:zh-en:test` 8 用例。首扫 211 对抓出 resource.md 真漂移（「容量日历」### 误挂「泳道成本合计」节 + 泳道成本节位置与 en 错位）已修复归零、零基线；语义等价（措辞）归抽样语义审，不在此门禁
- **fix(table)：吸顶表头 scroll-padding 改走 CSS 变量通道（`--oas-table-sticky-scroll-pad`）**：宿主 `::part(scroll)` 覆盖可生效（此前内联样式压制）；容器隐藏期间测量 0 不写入、尺寸恢复后经 ResizeObserver 路径重测补写（SC 2.4.11 隐藏-显示循环后焦点预留不再静默失效）；show-header 关闭判定修正为「无表头行」（thead 空壳恒在，原判定不可达）
- **feat(table)：行拖拽手柄改 roving Tab 停靠**：非 grid 形态单一 Tab 停靠点（初始首行、焦点跟随、其余 `-1`）+ ↑/↓ 在手柄间移焦（首末夹取不环绕、焦点行随移焦滚入视口）；Enter/Space 进重排模式契约不变；grid-navigation 形态维持 `-1` + Alt+↑/↓——大表键盘穿行成本 O(n)→O(1)
- **test(table)：补 column-settings data-key 属性比对守卫单测**：宿主 columns 含引号/反斜杠 key 时列拖拽与列宽 pointer 路径不抛选择器异常、写回原样无损（此前提及该守卫的提交信息补交付）；顺带修复 a11y 测试 table 夹具未设 columns 的退化态
- **test(e2e)：满载时序竞态条件等待修复（目标命中区族 + image-cropper 键盘探针，CI shard 实挂）**：wcag22-delta 命中区族探测前先 `waitDefined` 等宿主组件注册（15s 预算，把满载下模块脚本晚载的主要时延变成确定性等待），调用点对就绪哨兵（`host/target not found` / `target not visible`）做 3 次条件重试（`settle` 间隔）；**语义修正**：重试只认就绪哨兵（原实现键在 `!r.ok` 上，真实命中区测量缺口也会被重试）——`9/9`/`2/9` 等真实采样结果立即返回不重试、判定标准零放宽，耗尽仍按失败处理；image-cropper 方向键用例同款三层加固：`waitDefined` 注册等待 + 实例就绪确定性等待（宿主已升级 + 裁剪框 `[tabindex="0"]` 存在且可见）前置，`find` 落空返回 `null` 走 `probeWithRetry` 兜底渲染时序，键击真实失败照常即败

### 新增

- **IDE 支持三件套**：构建期生成 custom-elements.json（CEM 2.1，属性/事件/插槽随 api-manifest 同源）随包发布（包根 + package.json customElements 字段）；opt-in 类型增强 tag-names.d.ts（`dist/types/` 内，消费方一行引用显式启用；TS DOM API 返回组件类型 + 类 property 类型检查，模板属性校验需语言服务器插件）；.vscode/oas-ui.code-snippets 常用组件片段与 /guide/ide 编辑器接入指南（主流编辑器/WebStorm/任意 TS 项目）；编辑器支持走 CEM 开放标准，不自研 IDE 插件（定夺：DevTools 检查器记备选）
- **docs(ci)：zh/en 结构对齐门禁进 CI**：`pnpm docs:zh-en`——双语页形状三指标（##/### 标题层级序列 / DemoBlock 数 / `## API` 节表格数据行数）逐对比对，任一侧单方面增删章节/示例/API 行即红；现存漂移登记 `scripts/docs-sync/zh-en-baseline.json`（带 reason，双向锁死：未登记漂移红、修复后陈旧条目红）。自测 `pnpm docs:zh-en:test` 8 用例。首扫 211 对抓出 resource.md 真漂移（「容量日历」### 误挂「泳道成本合计」节 + 泳道成本节位置与 en 错位）已修复归零、零基线；语义等价（措辞）归抽样语义审，不在此门禁
- **a11y：schema-form boolean 字段标题关联 switch 可访问名（AX 快照通道首扫实抓）**：boolean 字段（`type: boolean` → `oas-switch`）的 title 此前渲染为独立文本、未与控件关联（AX 树中开关无名，axe 静态全绿——AX 快照通道首扫实抓）——渲染层对 oas-switch 控件注入 `aria-label`（字段 title 优先、缺省回落字段键，与 form-item 可见标签同源 Label in Name），普通形态与 array-table 行内形态共用同一路径；AX 通道豁免清零、基线重跑 420 页无名交互角色 0 处
- **test(ssr)：Astro SSR fixture**：`packages/ssr/fixtures/astro` 真实工程（Astro 5 + @astrojs/node standalone SSR，端口 4303）——服务端按请求调 `@oas-ui/ssr` 的 `renderToString` 输出 DSD（`set:html` 注入），客户端 polyfill → 语言包 → 组件注册水合；e2e 5 用例（冷/热混合 locale 逐 ID 语言正确且互不串扰 / 禁 JS 时 DSD 快照可见 / 水合复用 shadow root 不重建 / tool-call 交互事件恰好一次 / console 与 pageerror 零）+ 暗色 RTL 截图核对；`ci.yml` ssr-fixtures job 扩展 astro 段；实测确认 Astro 服务端与 `@oas-ui/ssr` 同进程可用（无需 nuxt 式 worker 隔离）——「框架无关 SSR」补上第三点实证
- **a11y：AX 树快照审计通道（一期，AT 消费视角）**：`pnpm test:ax`（opt-in，不占 CI 时长）——`ariaSnapshot` 读浏览器实际吐给辅助技术的 AX 树，专抓「DOM/aria 正确但映射失真」类缺口：① 全站约 400 页交互角色可访问名逐页 ratchet（只许降不许升）；② 10 个关键组件角色契约（table/tree/tablist/combobox 等映射必须出现）；③ 组件升级等待前置（DCL 时自定义元素未注册的失真快照规避）。首扫实抓 switch 页 demo 开关全无可访问名（axe 静态全绿、AX 树暴露）——48 个 demo（zh/en 各 24）已补 `aria-label`

- **feat(table)：caption 表题通道（WCAG 1.3.1 收口）**：`caption` 属性（纯文本）与 `caption` 插槽（富内容，优先）双通道——渲染为内部 `<table>` 的 `<caption>`（结构化程序化表题，HTML-AAM 中优先于 aria-label 作为可访问名来源；`part="caption"` 可定制样式，不设置时不渲染）。运行时更新不整表重建（独立同步通道）；**修复排查中发现的 slot fallback 自驱动无限循环**：`assignedNodes({flatten:true})` 会把 slot 自身 fallback 算作 slotted，与「无 slotted 时插 fallback」互相驱动（实测 5s 内 5.5 万次调用、页面主线程卡死）——改为宿主 children 直接判定 + 快速意图短路 + 同值不写
- **feat(table)：行重排单指针按钮组（SC 2.5.7 收口）**：hover 行尾浮出上移/下移 24×24 按钮（触屏常显），点击每次移动一格并派发同契约 `oas-row-reorder`（`tabindex=-1`——键盘走 Alt+↑/↓ 不膨胀 Tab 序）。**定位在最后数据 td 内**（`tr{position:relative}` + absolute 子元素会触发 Chromium 表格行布局死循环/页面挂起——真浏览器实测定位并规避）
- **feat(table)：列宽双击自适应（SC 2.5.7 收口）**：双击列缘 resize 热区按该列内容与表头实测最大宽自适应（采样 `th.cellIndex` 对齐数据 td，夹取 [40, 800]），派发同契约 `oas-column-resize`——三类拖拽交互（列重排 / 行重排 / 列宽）至此全部具备单指针非拖拽替代（2.5.7 → 符合）
- **qa：断言质量门禁修复（CI 绿）**：wcag22-delta 固定等待全部改语义等待（两帧 + idle，零 `waitForTimeout` 字面；`probeWithRetry` 同通道）、弱断言全部精确化（`toBeInstanceOf`/契约值）；table-edit-focus-return 固定等待改两帧 settle；核文件行数基线随本批正当增量调整并留痕（7805→8175，含外置评估）；魔法间距 / 硬编码色值例外按当前实现同步（行号漂移转 snippet 模式防复发）

- **feat(input-number)：步进钮三形态——默认右侧横排达标（WCAG 2.5.8 全清零）+ 两侧大按钮 + 旧视觉兼容选项**：`controls-position` 扩展为三值——`right`（**新默认**：右侧横排 `[-] [+]` 两个 24×24 按钮，满足 2.5.8；DOM 序「减在前」与视觉左减右加一致、读屏/Tab 序同步）、`both`（既有两侧 `−/+` 大按钮 32×控件高，满足 2.5.8，order 冗余规则同步清理）、`right-stacked`（**显式兼容选项**：右侧上下箭头旧视觉——堆叠两钮纵向共享 32px 控件高、每钮物理上限 16px，文档声明不满足 2.5.8，存量宿主视觉零破坏）。input 右侧让位变量 `--oas-input-number-controls-pad` 默认 28→54（横排双钮占位；stacked 形态内覆盖回 28）。三形态真浏览器实测（24×24 / 32×32 / 20×12）+ 点击交互（5→4→5）+ DOM 序与视觉序断言 + 守卫断言；文档 zh/en 三形态说明与 demo、API 语料同步。2.5.8 最终口径：**组件默认形态全部达标，唯一非达标项为显式声明的兼容选项**
- **a11y：table 列重排单指针替代收口（SC 2.5.7 达标推进）**：fine 指针下 hover 列头即显形重排钮——鼠标用户获得可见可点的非拖拽重排入口（点击与键盘 Enter / 触屏同契约 `oas-column-order`；disabled 钮 hover 保持隐身；隐形态 pointer-events:none 不截获指针不变）。此前仅键盘聚焦显形（鼠标路径缺失，2.5.7 对列重排部分符合）——收口后 2.5.7 未满足面收窄为行重排与列宽调拨（行内按钮组 / 列缘双击自适应两方案待设计评审，声明页已知问题 4 同步）。真浏览器 hover→显形→点击→派发全链实证 + 三引擎新用例；列头定位全部改 data-key 属性比对（宿主 columns 含引号反斜杠时不再抛选择器异常）；声明页「评估的边界与可靠性」节、VPAT 脚本 SC 登记同步
- **a11y：traffic-lights 间距例外成立 + sidebar rail 定向内扩+ 可视化组件目标尺寸全清零**：**traffic-lights 窗控圆点间距** gap 8→13px（组件级 token `--oas-traffic-lights-gap`）——点 12px + 中心距 25 → 相邻 24px 圆不相交，Spacing 例外成立（与 carousel 同款收法；视觉：三点间距 +5px）；**sidebar 拖拽把手定向内扩**：rail 6px（右缘随 -3px margin 伸出宿主）的命中区定向向宿主内侧扩 21px——bounding box 27px ≥24 且宿主内有效命中 24px（WCAG 2.5.8 口径达标；RTL 逻辑属性自动镜像；真浏览器实测内侧真点命中归属 rail）；**可视化组件**：scheduler 日期钮/事件芯片/更多钮 min-height 24、跨日条与时间线资源条 height 24（月视图格高 84 不变、绝对定位覆盖层不影响行高）；resource 泳道条高 token 缺省 20→24（CSS+JS 同源读取、行高 36 兜住）；gantt 条高 token 缺省 22→24、里程碑 ::before 横扩至 24、连线命中带 stroke-width 12→24（透明无视觉变化）
- **a11y：密集组例外清零（SC 2.5.8 收尾——R2/R11/R13/R15 全部达标）**：① **carousel 指示点间距** gap 8→13px（组件级 token `--oas-carousel-dot-gap` 可接管）——点 12px + 中心距 25 → 相邻 24px 圆不相交，Spacing 例外在数学上成立；同时消除相邻热区相触的命中归属歧义（sweep 门禁的实际通过路径是 ::before 热区自身覆盖，gap 值为 WCAG 数学达标项，二者独立）；② **index-bar 字母行距** 21→25.2（纵向 padding 1px→3px）——间距例外成立（视觉：字母行距 +4px，索引条总高随字母数线性增加）；③ **pagination xs 档钮高** 20→24px（档内覆盖，紧凑分页 24px 为通行形态）——直接达标；④ **table 勾选格整格委托**：点 td 空白等效点击选择框（有效命中=整格 40×行高 ≥24，契约零变化 + `cursor:pointer` 限数据行的可发现性配套）；⑤ **tree 勾选框 label 热区**：原生 input 不渲染伪元素——label 包裹 + ::before 25px 热区（提层防节点文字盖住命中）+ 点击委托直调勾选状态通道（`toggleCheckByKey`）+ `stopPropagation`（热区点击不连带行选中/展开）+ 委托去重窗（防 label 默认激活转发与委托双重翻转互相抵消——Chromium/happy-dom 双实证）；⑥ **tree check-all label 化**：点文字等效点全选框；⑦ **transfer** 维持 listbox 行语义（checkbox 为视觉回显、命中=整行，本就达标）。新守卫断言 + 真浏览器实证五项（点距 25/行距 25.2/xs 高 24/格空白点击翻转/tree 盒外 3.5px 真点勾选）
- **a11y：WCAG 2.2 delta 全组件审计与机械修复（2026-12 无障碍基准线——EAA 执法 + EN 301 549 v4.1.1 过渡 WCAG 2.2 AA）**：**SC 2.5.8 Target Size** 全组件目标尺寸机械修复（命中区外扩、视觉零变化）——tag/chips-input/dynamic-tags 关闭与排序钮、input 族 clear-btn 与眼睛钮、select/cascader/combobox/auto-complete/date-picker/mentions/time-picker/tree-select 清空钮与 chip 移除钮、rate 星形、carousel 指示点、table 排序/展开/筛选/行拖拽手柄、tree 展开钮、gantt 按钮、switch 轨道、splitter 分隔条与折叠钮、slider 原生输入命中盒、diff-viewer 折叠钮、traffic-lights 圆点、index-bar 字母；**SC 2.4.11 Focus Not Obscured**——table 吸顶表头下滚动容器按表头实测高写 `scroll-padding-block-start`（键盘导航滚入行不再被表头遮挡）；**slider 叠层输入修正**——range/multi 的 absolute 叠层显式归零 margin（基础负 margin 与 inset 双算曾致命中盒整体上移 2px、原生拇指偏离轨道）；基础规则块轴 -2px 之外行轴同步归零（UA 对 range 的 2px margin 未归零会让输入右移 2px、自定义滑块与原生拇指水平错位）；密集相邻组（轮播点/索引字母/红绿灯圆点等 24px 圆间距例外不成立的目标）如实登记审计报告不冒充达标。全组件审计（2.5.7 拖拽替代逐组件核查 / 3.2.6 / 3.3.7 / 3.3.8 适用性）已全量完成
- **feat(table)：列重排与列宽键盘替代（WCAG 2.5.7 Dragging Movements）**：桌面（fine pointer）下列头重排钮从`display:none`（触屏专属）改为隐身保留 Tab 序——absolute 零布局占位 + `opacity:0` + `pointer-events:none`，键盘聚焦（`:focus-visible`）原地显形（贴列头右缘、避开列宽拖拽热区），Enter 激活与触屏点击同契约（`oas-column-order`）；disabled（首列上移/末列下移）同特异度显式隐身；列头控件聚焦态`Ctrl+←/→` 16px 步进调宽（下限 40px 与指针拖拽同口径，`oas-column-resize` 同契约）；重排/调宽写回触发重渲染后按列 rAF 归还焦点——连续重排/持续调宽不断（每按一次丢焦的单发式通道等于没有）
- **feat(table)：行拖拽键盘重排模式（WCAG 2.5.7）**：行拖拽手柄从`tabindex=-1` 改为可 Tab（非 grid 形态），Enter/Space 进入重排模式（`data-kb-reorder` 显色标记 + aria-label 切换为模式指引——i18n key `table.rowReorderKeyboard` 16 语言），↑/↓ 逐行交换即时提交（与网格 Alt+↑/↓ 同契约`oas-row-reorder`），Enter/Esc/Tab 结束、指针拖拽打断、宿主回写重渲染后 rAF 焦点/标记迁回被移动行、归还放弃时同步收尾会话、focusout 兜底（指针离场即收尾防模式常驻与静默重排）；grid-navigation 形态手柄收归 -1 不参与（该形态走既有 Alt+↑/↓），Esc 消费阻断冒泡（表在 dialog 内时退出模式不连带关闭浮层）；row key 只做属性比对不拼选择器（宿主数据含引号反斜杠时不再抛未捕获异常）
- **fix(button)：宿主 `aria-expanded` 转发到内部原生按钮（DemoBlock 折叠钮展开态读屏可见）**：宿主为无 role 的 generic 元素，读屏不消费其 aria-expanded；现宿主属性值同步内部按钮（observedAttributes 纳入 `aria-expanded`，动态翻转实时同步、宿主移除时一并移除，严格遵循 ARIA 允许属性）；API 表与说明文案同步收录
- **docs(a11y)：公开无障碍声明页 zh/en + VPAT 式合规汇编脚本（GOV.UK/Salesforce SLDS 通行模式）**：`guide/accessibility-statement`（zh/en 七节：声明范围/符合标准/符合状态/已知问题/测试方法/反馈渠道/复审计划）——WCAG 2.1 AA 达标 + 2.2 delta 审计进行中的如实声明，四层测试门禁（静态 axe 418 页 / 对比度逐节点 11.7 万采样 / 交互态 axe 187 页 / NVDA 41 场景）入册，llms 镜像随新页再生；`scripts/a11y/gen-acr.mjs` VPAT 表汇编脚本（55 SC：A 35/AA 20，2.2 delta 全部 Not Evaluated 不冒充已核查、人工项显式标注、未知 SC 报错，输出路径可指定）
- **test(a11y)：目标尺寸双层门禁**：`a11y-target-size.test.ts` 样式守卫（28 用例锁热区实现形态——含 table 展开钮 inset 负扩互斥断言防 coarse 触控回归、slider 叠层 margin 归零断言、col-move disabled 隐身/coarse 44/强制色焦点环断言）；`qa-regression/wcag22-delta.spec.ts` 全站巡检门（Part1 修复后命中区 3×3 采样 / Part2 键盘替代真行为—— 显形+Enter 重排、 会话全流程（宿主同步回写 + 连按 ↓ 到行尾）、 步进连按、swipe-cell Tab 显露 / Part3 scroll-padding / Part4 187 页全站 sweep 命中感知三层判定 + 24px 圆间距例外 + 密集同动作组整组评估 + 登记缺口活性哨兵；三引擎 654 用例全绿）
- **notice-bar：站点公告条三特性**：① `variant="solid"` 实心变体——四档 type 各自语义色实心底 + `--oas-color-text-on-*` 反白文字/图标/action/关闭钮，暗色走 token 暗色变体（默认 `tint` 零变化，非法值回落 + devWarn）；② `size="sm"` slim 密度档——padding 收紧 + 字号降档 + 关闭/动作钮同步缩小（实测 28px vs md 37px，走马灯/轮播同生效；`medium`/`small` 全称别名等价）；③ `link` + `href` 整条链接模式——整条 bar `role="link"` 可点（含走马灯/轮播内容）+ 键盘 Enter + 焦点环落整条 + `target` 透传 + 隐藏原生锚点承载导航（防 click 自激循环）；**关闭钮排除在链接激活外**（点 × 只关闭不跳转）；无 href（含 `javascript:` 被安全过滤）时 link 无效 + devWarn 一次
- **table：列级自定义排序 `sorter`**：`TableColumn.sorter?: (a, b) => number`（整行签名，property 函数通道）——列级比较函数完全接管该列排序（内建类型感知比较器不参与），multi-sort 主/次级键同样生效；抛错防御：`sortRows` 捕获后**整列降级为内建比较器并整体重排序**（每轮严格单一序、跨引擎确定；poison 不跨排序会话残留）+ 同列去重告警一次，NaN 归零；server/windowed/infinite 远端排序下自然失效（文档声明）。headless 模型 `compareRows` 第 5 参 + `ColumnSorter` 类型公开；修复 columns property setter 含函数列检测名单漏 `sorter` 的静默丢函数缺陷（检测递归进 `children` 子列 + 识别 `rules[].pattern` 的 RegExp，attribute 通道误传函数字符串一次性 devWarn）。
- **table：树形懒加载子节点**：行元数据 `hasChildren: true`（无 children 数组）即懒加载父行——点击展开本地写 expanded + 派发 `oas-expand { key, expanded, lazy: true }`（复用既有事件，无新事件名）+ 父行下渲染加载占位行（`::part(lazy-row)`、`aria-busy="true"`、spin + i18n 文案、缩进随层级）；宿主回填 children 重喂 data 后占位被真实子行替换、后续事件不带 lazy；失败/取消归宿主（移除 hasChildren 退化叶子）。windowed 通道同一 detail 形状但不渲染本地占位、不写本地 expanded（守卫契约不变）；虚拟滚动窗口路径不注入占位行（定高几何契约，文档声明边界）但父行补 `aria-busy="true"`（AT 可感知等待中）。**升级注意**：client 模式开始消费 `hasChildren` 是行为变更——既有数据若带同名字段会出现展开钮，未接 `oas-expand` 时占位行常驻（文档 zh/en 已给两种关闭方式）。
- **table：声明式校验 `rules`**：`TableColumn.rules?: TableValidationRule[]`（`required/minLength/maxLength/pattern/message/trigger` 纯配置对象，property 与 attribute JSON 双通道，`<oas-table-column rules='...'>` 子元素通道同支持）——优先级 `validate > rules > date 内置`；trigger 缺省 `blur`（提交时校验）、`'change'` 为编辑器输入即时校验（错误即时显示/清除且**同步增删 `data-invalid`**——修正后红底/内环随错误条一起消失，IME 组词中途不误报、上屏补校验，不派发事件、提交仍全量校验）；错误展示复用编辑态既有通道（`.edit-error` + `oas-edit-invalid` + danger token）；空值约定：required 管空值、格式类规则对空值跳过，minLength/maxLength 按 trim 后值长度；非法 pattern 字符串 fail-closed（视为不匹配）+ devWarn；缺省文案复用 `form.valueMissing` / `schemaForm.{minLength,maxLength,pattern}`（跨家族切片已登记）；`TableValidationRule` 进 public barrel。
- **a11y：虚拟列表读屏播报通道**：虚拟模式 `aria-activedescendant` 跨 shadow 的 NVDA 实测缺口（㊴ 定性：DOM 契约正确、AT 不解析跨树 IDREF）分形态修复——**select 虚拟 + 非 searchable**：活动项变更把真实焦点移入 vlist 选项行（roving focus 跨 shadow 无 IDREF 障碍，行上 ↑↓/Enter/Esc/Tab 全键盘流，关闭/选中回触发器，窗口重建微任务回填焦点）；**select 虚拟 + searchable / combobox / auto-complete 虚拟**：焦点留输入框，宿主自身 shadow 内视觉隐藏 live region（role=status + aria-live=polite + aria-atomic）播报「选项文本，N 之 M」（新 i18n key `option.announce`，16 语言）；非虚拟模式不写（activedescendant 同树可读，避免重复播报）；activedescendant 原样保留（未来引擎支持跨树时自动生效）。**展开即播报/聚焦当前高亮项**（每展开周期一次；异步选项晚于展开到达时数据落地补播一次，loading/空态不播）；窗口重建回填焦点尊重用户在面板插槽元素内的焦点（不拽回列表）；行上 Space/Home/End/PageUp/PageDown 拦截默认滚动；修复指针点选行后焦点掉 body 的既存缺陷。NVDA 场景 ㊴ 重写 + 新增 ㊴b/㊵。
- **a11y：交互态 axe 审计进 CI（静态扫描的补集）**：新增 `interactive-a11y.spec.ts`——静态 axe 只看页面默认态，打开的对话框、展开的下拉、点选后的选中/错误态都不在扫描对象里；本通道逐 demo 触发真实点击（每页 cap 6 个 demo、首个可用触发器），对点击后的 DOM 跑同一套 axe 规则，light/dark 双主题，zh 组件页 187 页全量。门禁口径与静态 spec 一致：serious/critical 零容忍（误报节点走带真实性校验的节点级豁免台账：stepper/popconfirm/app-bar 三条跨树 IDREF 误报，豁免必须实际命中且目标全树可解析、引用方/目标树侧匹配）+ 感知对比度三档硬闸（<60/<45/<30 零容忍）+ axe 比值违规对静态基线 ratchet。首轮扫描即抓出 13 页交互态真缺陷（见下）。
- **a11y：NVDA 实测通道 20→38 场景**：en 通道新增 date-picker（grid 焦点 + ArrowRight 移动）、time-picker（列 listbox 选值回填）、color-picker（面板 dialog + 滑块可达性）、cascader（逐级菜单 + 叶子选中回填）、tree-select（下拉树 + 叶子选中）、slider（键盘大步进）、rate（方向键设值）、transfer（双侧 listbox 穿梭）、virtual-list（roving 播报差分）、drag（方向键微移 + live 位置契约）十场景；并新增 **zh 页抽验通道**八场景（button/modal/select/checkbox/drawer/pagination/message/form）——组件 i18n aria-label 与 demo 文案在 zh 页是中文，en 通道读不到这条支路。38/38 通过。
- **a11y：表单拾取器交互态契约修复（交互态 axe 首轮实抓）**：① select/cascader/time-picker/date-picker 的 `role="combobox"` 触发器常挂 `aria-controls` 指向 shadow 内面板 id（此前展开态缺该必需属性）；② 下拉面板 `role="listbox"` 补可访问名（镜像触发器 aria-label/placeholder，select 经名称观察器跟随外部 `<label for>` 改名，重连后重挂）；③ date-picker range 双月历导航钮空 `aria-label` 修复（此前 axe `button-name` 命中）；④ range 月/年档不再给无 row 子节点的容器挂 `role="grid"`（消除 `aria-required-children`，与单栏写法对齐）。
- **a11y：反馈/导航组件交互态修复（交互态 axe 首轮实抓）**：① loading-bar `role="progressbar"` 补可访问名（i18n 16 语言「加载进度/Loading progress」，locale 切换自动重刷）；② notification 可滚动长文本描述在内容溢出时设 `tabindex="0"`（消除 `scrollable-region-focusable`，未溢出不设不占 Tab 序）；③ action-bar plain 选中态文字从纯 tint 色（#e11d48 压 ink 表体感知分仅 28.01，<30 硬闸命中）改为 color-mix 派生安全档（新组件级 token `--oas-action-bar-active-text` 可显式接管，charcoal 表体派生值感知分 70.5）并顺手修复按压态误命纯 tint 实底；④ snackbar 暗色下 slotted 链接色接管为 token（`--oas-snackbar-link-color`，此前继承文档站品牌色 #a8b1ff 压 elevated 底感知分 53.55 <60）。
- **docs(a11y)：文档站人工项四修复（审计产出）**：① 首页 main 地标（`.VPHome` 水合后挂 `role=main`，SPA 切页挂/摘同步）+ footer 显式 `contentinfo`（role=main 祖先链下隐式映射失效的 HTML-AAM 边界）；② 标题跳级修复（HomeFooter h4→h3、tokens 页 h3→h2，scoped 样式逐项中和视觉零变化）；③ DemoBlock 折叠钮 aria-label=「{标题}：查看/收起代码」（40-77 个同名钮消歧；oas-button 不在 observedAttributes 的 aria-label 经 requestUpdate 手动重转发实现随状态同步，2.5.3 label-in-name 合规）；④ button 页原生表单示例补 aria-label（未命名 form 地标）
- **fix(form)：dropdown 动作菜单语义修正 + value 转发矩阵三缺陷（WCAG 4.1.2）**：动作项 demo/文档补 `kind:"action"` → role=menuitem（原缺省 menuitemradio+aria-checked=false——动作项误标选项组语义）；menu 可访问名三级修正（宿主 aria-label > 触发器可访问名 > 「打开菜单」回落——此前所有 dropdown 的 ul[role=menu] 都误叫「导航」）；value 转发矩阵三缺陷：checkbox 数组串被当裸串回写致勾选集清空（改同步 menu 自身形态 value）、action 项选择污染宿主 value（不写回只派发）、无 value 动作项点击不关闭（照常派发+关闭；非 action 无 value 维持旧 no-op）
- **docs(a11y)：markdown 表 th scope=col 全站注入（WCAG 1.3.1）+ 内置名本地化（W4/W10，3.1.1）**：markdown.config 重写 th_open——zh/en 同管线 5210 th 全带 scope="col"（手写 HTML 表作者自理）；VitePress 2.0.0-alpha.20 移除按 lang 自动翻译机制——root locale 补 lang=zh-CN + themeConfig 中文键（跳到主内容/主导航/侧边导航/菜单/返回顶部/上一页/下一页/本页目录/外观/切换语言/键帽），Sidebar Navigation 等 3 处上游硬编码走构建期补丁，en 页零污染实测
- **fix(form)：cascader / tree-select / time-picker 打开态 Tab 契约补齐**：与 select 族同口径——cascader 三通道（trigger 含清空钮/chip 前置收面板 / 面板容器 / filterable 搜索框含 IME 守卫+还焦）、tree-select trigger+搜索框+面板级通道（交叉审补）、time-picker Tab=确认收面板（与该组件外点关闭同口径；readonly 只收面板不提交）；date-picker / color-picker 实测定性后**不套**「Tab 收面板」（datetime 的 confirm 钮与 color-picker 面板键盘选色依赖 Tab 通道，套用会切断键盘完成路径），改以守卫 e2e 固化既有键盘能力；confirm 可达性断言引擎无关化（firefox 对可滚动列容器多一个 Tab 停靠点）
- **fix(form)：Safari/WebKit 键盘可达兜底**：Safari/WebKit 点击按钮不移动焦点（macOS 平台惯例）→ 打开面板后焦点在 body，trigger/面板 keydown 通道全部失效（面板悬空、Esc 失灵）。六族面板开的生命周期挂 document 级 Tab capture——焦点在组件内（正常浏览器/编程聚焦）走既有通道不干预，焦点在组件外先收面板再放行原生导航；combobox/auto-complete 组合期豁免，time-picker 纯收起不提交；webkit 真实鼠标 e2e 六族回归（修复前 webkit 全挂）
- **feat(table)：排序键盘可达（WCAG 2.1.1/4.1.2）**：可排序 th 内加原生排序按钮（Enter/Space 激活，复用 sortBy 既有路径零行为漂移）、方向字形 aria-hidden、th `aria-sort` 三态同步、键盘触发后焦点保持（全量渲染重建后按列重查归还）；forced-colors 焦点环回退
- **fix(table)：编辑真实鼠标路径两缺陷**：① 真实双击切格曾静默拆编辑（已输内容零事件丢弃）——行点击在「编辑进行中 × 可编辑格」让位：校验通过提交旧格并在新格开编辑，被拦截留旧格派 `oas-edit-invalid`（恰 1 次）；checkable 表双路 dblclick 回声去重；② 宿主在 `oas-edit-invalid` 监听器移焦 → submitEdit↔focusout 同步递归（实测单次失焦 22 次 invalid 直至栈溢出）——`submitting` 守卫（save/restore）斩断
- **fix(form)：拾取器打开态 Tab 掉 body 修复 + Space 契约统一**：combobox/auto-complete/select 打开态按 Tab 此前焦点落 body——根因是浏览器计算 Tab 目标时面板仍开（目标落面板内可聚焦元素），随后的 blur 收面板使目标失效、迁移中断；现三处 keydown 加 Tab 分支「先同步收面板、不 preventDefault」，原生顺序导航自然落到面板外下一可聚焦元素（Shift+Tab 反向同理，IME 组合期守卫不收）。select 行上 Space 从「仅拦滚动」改为选中活动行（单选收起/多选 toggle，与 Enter 完全同义）；trigger 键既有语义不动（展开态 Enter=选中受既有回归与 APG 契约锁定）。交叉审补齐：select searchable 搜索框通道同契约（Tab 收面板 + 焦点还 trigger，组合期守卫；清空钮/chip 上 Tab 同规收面板）；combobox IME 组合期守卫补齐（`!isComposing`，组合期 Tab 交还输入法不收面板）
- **fix(table)：编辑焦点交还收敛统一 focus 通道**：切格被校验拦截时的焦点交还残存一份只覆盖原生编辑器的平行实现（`td.querySelector('input, select')` 查不到组件/浮层编辑器），且外部 attribute-only 自定义元素编辑器（无基类 focus 委托）交还真失效；现 `focusEditor` 统一三路（submitEdit 失败/切格中止/label 点击）——组件覆写 focus() 委托 → 穿透 shadow 找可输入控件 → light DOM 兜底 → 宿主兜底（选择器排除 hidden input）
- **test(a11y)：interactive-a11y 台账落盘改仓库根 `test-results/`**：findings/anchorMisses json 原落 `packages/ui/test-results/`（CI 三处 upload-artifact 只传根目录，失败时台账不可见）；落盘改根对齐上传路径，ci.yml 零改动
- **a11y：drawer 焦点归还修复（NVDA zh drawer 场景实抓）**：关闭边沿的焦点归还是裸 `previousFocus.focus()`——来源是不可聚焦的自定义元素宿主（如 oas-button）时为 no-op，Esc 关闭后焦点掉 body；现与 modal/popover 同口径退化到来源 shadow 内第一个可见可聚焦控件（单测 +1）。

- **theme：静态站点「未升级态退化壳」`@oas-ui/theme/fallback.css`（opt-in）**：自定义元素在脚本注册前是 `:not(:defined)` 状态——浏览器只按内联元素处理，没有 shadow 外壳，SSG/SSR 产物首屏会出现「内容裸奔 → JS 跑完突然变成卡片」的闪烁与布局跳动。新增可选样式入口，用规范内的 `:not(:defined)` 给容器上基础外壳（底色/描边/圆角复用与组件 `:host` 同一批语义 token，升级前后视觉不跳变），零运行时、零行为变更；当前覆盖 `oas-card`（文档站骨架容器），`fallback.test.ts` 守住「只许 `:not(:defined)`、只许 token、必须补 hidden/borderless 属性态」。DSD（Declarative Shadow DOM）预渲染是该项的终局方案，需组件核心支持复用已有 shadowRoot + 构建管线改造，另立专项跟踪。
- **docs：TokenShowcase 代码片段迁移 `oas-code`（应用尽用）**：设计 Token 页「代码自定义主题」的纯文本 `<pre>` 改为 `oas-code`（language=css + copyable）——自研高亮与复制反馈（已复制态）由组件承担，删除本地 `.ts-code` 样式
- **docs：DemoBlock 代码区迁移 `oas-code`（应用尽用）**：示例代码区由手写 Shiki `<pre>` + 手写复制钮改为自有 `oas-code` 整体承担——自研 token 高亮、`copyable` 内建复制钮（`oas-copy` 事件）、语言标 toolbar；`:script` 演示拆 ts/html 双块（各自可复制），footer 经 `::part` 去自带边框/圆角融入卡片。同步确立测试契约：demo 内容按钮必在 `.demo-block__body` 内，qa-regression 全部按钮查询显式 body 作用域化（不再靠 DOM 序 first-match）
- **docs：DemoBlock 骨架改用自有组件 `oas-card`（自产自用落地）**：演示块外壳（描边/圆角/底色）由 `oas-card` 提供，演示块只保留 head / body / code 分区与折叠交互；卡片 body 的默认内边距与字号经 `::part(body)` 归零/还原，避免与分区留白叠加。配套引入 `@oas-ui/theme/fallback.css` 保证静态首屏不闪。二期进一步把标题与折叠钮迁入卡片的 `title` / `extra` 插槽（视觉经 slot 属性选择器与 `::part(header)` 对齐，全站视觉基线 188/188 零回归）。

- **card：标题区/底条区背景通道（CSS 自定义属性）**：新增 `--oas-card-header-bg` / `--oas-card-footer-bg`（默认 transparent，宿主经自定义属性穿透注入，如 `var(--oas-color-bg-hover)`）——非透明时上/下两角随卡片圆角（纵向布局由 header/footer 自带圆角裁切，横向布局由 `.card` 整体裁切，封面在场时标题区圆角自动让位）；零新属性、零行为变更，API 表已收录。
- **a11y：modal 焦点返回修复（NVDA 实抓）+ NVDA 场景扩到 8 个**：① 从不可聚焦的自定义元素宿主（如 `oas-button`，宿主无 tabindex、未开 delegatesFocus）打开对话框时，`previousFocus.focus()` 是 no-op、关闭后焦点丢到 body——焦点还原现在会退化到宿主 shadow 内第一个可聚焦控件（单测 +2、qa-regression e2e +1）；② NVDA 实测通道从 5 场景扩到 8 场景：新增 select（combobox 展开 + `aria-activedescendant` 选项播报）、tabs（`aria-selected` 差分 + 选中态播报，排除「未选中」误配）、dialog-close（焦点返回契约实证）；button/form 场景补「DOM 焦点复核 + 读播报前重激活前台」守卫（其他窗口抢焦点时不再误读）。
- **a11y：live region 播报两处修复（NVDA 14 场景实抓）**：① **form 校验错误**——`role="alert"` 此前在内容写入之后才设置，读屏把带内容的「新 alert 区域」当作初始内容跳过；现调整为「先让带 role 的空区域进 DOM、再写内容」，空提交的错误可被播报。② **message toast**——`role="status"` 对「连接时就位的内容」不播报（polite live region 只播报进入 DOM 后的变化）；新增**常驻视觉隐藏 announcer**（`role="status"` + `aria-live="polite"` + `aria-atomic`），消息文本统一写入其中（先清空再下一拍写入，同文本连发也能播报），toast 自身的 role=status 语义不变、不重复发声。
- **a11y：嵌套对话框焦点返回修复**：上层 modal 经 Esc 关闭时，焦点还原的 shadow 退化查找命中了带 `hidden` 属性的 `.max-btn`（`display:none`，focus() 为 no-op）导致焦点掉 body；现改为「第一个**可见**可聚焦控件」（排除 disabled/hidden 属性 + CSS 隐藏），嵌套场景焦点正确回到下层对话框（单测 +1）。
- **a11y：popover 焦点归还修复（NVDA ⑳ 实抓）**：`restoreFocus()` 直接 `anchor.focus()`——触发元素是不可聚焦的自定义元素宿主（如 oas-button）时为 no-op，Esc 关闭后焦点掉 body；现与 modal 同口径退化到触发元素 shadow 内第一个可见可聚焦控件（单测 +1）。NVDA 实测通道扩到 20 场景（新增 notification/drawer 焦点陷阱/upload 进度/table 单元格编辑/pagination/popover 焦点归还），20/20 通过。
- **fix(table)：无 href 的 `<a>` 不再被 `isInteractiveEvent` 误判为交互宿主**：oas-card 的整卡包装 `<a class="card-link">`（无 href）会进入卡片内任何事件的 composedPath，导致 table 的行手势 / 编辑键盘 / range 键盘扩展与粘贴被一律早退（DemoBlock 迁移到 oas-card 后实发：Shift+方向键区域扩展塌缩成单格）。按 HTML 规范，无 href 的 `<a>` 是占位锚点、不属交互内容——现在跳过判定（单测 +4、table 全量单测 1318 绿、table e2e 复跑通过）。
- **card：容器模式（无 href 渲染 `<div>`，有 href 才渲染 `<a>`）**：此前卡片无论有无 href 都把内容裹进 `<a class="card-link">`——无 href 的占位锚点会把内部交互内容包进非语义元素，其 composedPath 还会让卡片内组件的事件被误判为「落在交互宿主上」（table 手势曾因此被杀）。现按 HTML 规范分流：无 href = 通用 `<div>` 容器，有 href = `<a>` 链接（承载 href/target/rel）。配套把 `bind()` 拆为「宿主级（click/keydown 只挂一次）+ shadow 级（插槽监听每次渲染重绑）」，href 在场性变化时重渲染换标签、宿主监听不重复、插槽内容保留（单测 +4）。
- **docs：DemoBlock 代码区迁入卡片 footer 槽（三期）**：代码区从默认插槽（body）改挂 `slot="footer"`，并用 `v-if` 替代 `v-show`——收起时插槽为空、卡片 footer 自动隐藏不挂边框，展开时卡片 footer 呈现代码区；卡片底条的默认 flex/padding/实线 border 经 `::part(footer)` 归零，演示块自己的虚线分隔与代码排版接管。至此演示块的外壳/标题/折叠钮/代码区全部落在 oas-card 的结构插槽上（title/extra/footer）。
- **docs：场景→组件映射扩到 20 个场景**：在原有 12 个（电商结算 / 商品详情 / 大数据表格 / 表单录入 / 移动端 / AI 对话 / 可视化排期 / 看板 / 导航 / 反馈浮层 / 主题国际化 / SSR）之上新增 8 个——管理后台仪表盘、登录注册与账号安全、日程与预约、工单与审批流、搜索筛选与发现、消息通知与触达、文件上传与媒体、数据导入导出；zh/en 同步，全部组件与配方锚点经 `check:md-anchors` 校验。

- **质量加固批（B 组：把「已记录未修」的验证缺口全部补上）**：① **对比度三档独立断言**——此前只断言 `<60 === 0`，`below30` / `below45` 只进基线从不断言；现三档各自断言为 0（防止将来把硬闸改成「≤基线」时把两档静默放行），并按修复后的实际值重生成全量基线（dark/`guide/ssr` 的 5 个 below60 记录归零）。② **address 环守卫真正可测**——深度计算抽为纯函数 `regionDepthOf`（组件侧只留告警去重与截断），5 条单测覆盖自引用 / 两节点互指 / 菱形共享节点 / 多分支取最大 / 空数组；同时修正环边语义：环边不贡献深度（自引用记 1，此前记 2）。③ **DemoBlock 逐页精确对账**——原来的「全站注入总量 > 5000」地板换成逐页等式：每页注入的 `source` 数 === 可见开标签数 − 自闭合数（当前 392 页 / 5,458 块零偏差），另加「重复注入幂等」断言。④ **L3 登记表补第二根轴**——`kind` 只表达打包包含策略，新增 `registersOnImport` 显式声明模块加载副作用（`format` / `range` 及 5 个注册型条目为 true），由 `perf:size` 静态检查 + 自测红绿两侧守住；`architecture.md` §3.1 同步说明「两个轴不要混读」。

- **docs：三层文档边界收口 + 门禁 `docs:check`**：① **ROADMAP 索引层压缩**——274 行内容列从平均 308 字（最长 3243 字）压到 **≤60 字**（总量 72,195 → 13,510 字，−81%），每行挂链接（已发布 → CHANGELOG 版本段；未发布 → PRD 需求段）；② **结构收口**——同一版本不再拆成多个章节（v2.6.9 原 12 个 `##`、v2.6.5 分散两处），统一为「一个版本 = 一个 `##`，批次 = `###` 子章节」，并补各版本发布日期（`##` 章节 50 → 14，`###` 批次 38）；③ **新门禁 `pnpm docs:check`**（自测 `pnpm docs:test`，19 项）：R1 内容列 ≤60 字 / R2 状态三值 / R3 必带链接 / R4 锚点可解析（自带 GitHub slug 实现，含 `\p{No}` 剥离）/ R5 PRD 二级标题不重名 / R6 版本段与 CHANGELOG 对齐 / R7 行内标记成对 / R8 版本章节唯一 / R9 版本日期与 CHANGELOG 一致 / R10 表格行批名必须加粗；CI `test` job 接线，`release:rehearse` 自动跟随。配套把分工规则写进 `AGENTS.md` 与 `engineering.md` §4。
- **docs/a11y：交叉复核发现项修复**：① `oas-form` 的 `status` 通道转发改为**记录改动前原值并原样还原**（宿主手设的 `status="warning"` 在表单转有效后回到 warning，而不是被删掉——此前注释承诺「宿主设的不动」但实现会移除）；② PRD 事实校正：信用卡 Luhn 实为 `luhnCheck()` 纯函数导出（配 `rules[].validator`），单元格右键菜单 detail 实为**九键**（补 `placeholder`）；③ 配方页国旗表述统一（emoji 区域指示符「零资源」但 Windows 下显示字母码，与同页要点一致，zh/en 同步）；④ `pnpm a11y:nvda` harness 口径如实化：删掉从未使用的日志切片死代码，注释改为「命令式驱动 + settle + lastSpokenPhrase」的真实机制，button 场景补**可访问名称**断言（浏览器可访问性树真值 `button "Primary"`），checkbox 场景改**前后差分 + DOM `checked` 真值**（区分勾选方向）。

- **docs：dark 主题 warning 容器的行内 code 对比度修复**：VitePress 默认黄色 `--vp-c-warning-1`（#f9b44e）压在 warning 容器 code 底（#584818）上感知分仅 56.3，低于 a11y 硬闸 <60——worker 隔离警示块（guide/ssr）纳入逐页 axe 门禁后暴露，同类 input/timeline/menubar/marquee 页同受保护；dark 侧提亮为 #ffd88a（黄系色相不变），light 默认达标不动。
- **a11y：axe 扫遍全部组件页双语言 + NVDA 读屏实测通道 + form 校验错误可访问性修复（issue #2 无障碍承诺，v2.7.0）**：① axe 逐页审计从「zh 组件页 + 双 guide」（231 页）扩展到**全部组件页双语言（418 页）**——en 组件页此前从未被 axe 扫过，是真实覆盖缺口；基线按 `en/` 前缀消歧登记，生成作业新增「scope 区域为空」守卫（报出页面名而非 axe 谜语）。② 新增 `pnpm a11y:nvda` 本地 opt-in 通道：Guidepup 驱动本机真实 NVDA，Playwright 有头浏览器 + Win32 前台激活制造焦点，断言 5 个关键场景的真实朗读文本（button 名称/角色/聚焦、modal 对话框角色+焦点入内、form 校验错误断言性播报、table 表格角色、checkbox 勾选状态）。③ **NVDA 实抓真缺陷并修复**：裸字段（非 form-item 包裹）的校验错误 div 此前无 `role`、无 id、无 `aria-describedby`——错误既不主动播报也无法从字段聚焦读到；现错误位带稳定 id + `role="alert"`（warning 为 `role="status"`）并与字段 `aria-describedby` 程序化关联（提示消失时解除关联）；且无效态经字段组件的**公开 `status` 通道转发**（oas-input 等把 `aria-invalid` 落到 shadow 内可聚焦控件——NVDA 实测聚焦时播报「错误的输入」）。
- **address：区划 N 级扩展（上限 10 级，v2.7.0）**：级联下拉数由`regions` 实际数据深度自适应（1~10 级，两级就传两级），超过 10 级截断并 devWarn；`regions` 属性含循环引用时忽略写入并告警（property 通道防御 + 深度计算环守卫）。**值契约双 key 并存**：`province`/`city`/`district` 恒为路径前三级（≤3 级与旧行为逐字一致），新增`regionPath: string[]` 完整路径（任意深度，`oas-change`/`oas-submit` detail 同时携带）；`value-format="code"` 时路径逐级输出编码。第 4 级起可访问名称走 i18n `address.regionLevel` 插值（16 语言）。
- **form：内置 `phone` / `email` 校验规则预设（基础表单能力①）**：`rules` 新增 `phone` / `email` 布尔预设，与 `required` / `minLength` / `maxLength` / `pattern` / `validator` 同层——`phone` 默认中国大陆手机号段（`1[3-9]\d{9}`），`email` 走实用 RFC 子集（拒绝空白、多 `@`、缺段等明显非法，不过度严格）；两者与 `pattern` 同口径，非 `required` 时空值跳过（「未填」不是格式错误）。失败文案走 i18n 16 语言（新增 `form.invalidPhone` / `form.invalidEmail`），优先级 `rule.message` 字段级显式消息 > `validate-messages` 表级模板（`ValidateMessages` 新增 `phone` / `email` 键，支持 `${value}` 插值）> locale 默认。zh/en 文档新增「内置 phone / email 规则」节与可交互 demo（非法值提交出错误文案、改对即清、提交结果回显）；单测 +11、qa-regression e2e +1。

- **card：语义状态变体 `type`**：新增 `success` / `warning` / `danger` / `info` 四档语义面——语义色 6% 混底（与 selectable 选中态同一混底口径）+ 语义色描边，随 light / dark / high-contrast 主题档自动换值，全走 token（info 无本色 token，取主题的本色锚 `--oas-color-info-text`）；与 `variant` / `density` / `orientation` / `selectable` 正交可叠加，选中态 primary 描边优先（交互态压过静态装饰，`borderless` 叠加时只留语义底不出描边）。纯 CSS 消费（`:host([type="..."])`）零 JS、SSR 快照安全；非法值静默按缺席（不告警）、无 ARIA 变更——语义不由颜色单独承载，文档注明需配合标题/图标/文案。zh/en 文档新增「语义状态」节（4 档 + 叠加 demo）；副文案自动取次级文字安全档 `--oas-color-text-secondary-strong`（6% 混底属弱化背景，普通 secondary 落在该底上仅 4.4:1 不达 AA——对比度门禁实抓）；单测 +9、qa-regression e2e +1（4 档计算样式 / 缺省零漂移 / 非法值 / 选中优先）；体积：basic 族包 gzip 40.9 KB（预算 48 KB，增量 ≈ +0.1 KB）。

- **table 二进制 Excel 导入配方（SheetJS，宿主侧解析）**：zh/en 文档「数据导入」章节内新增配方小节——`.xlsx` 是 zip + XML 的 OOXML 包、`.xls` 是 OLE2/CFB 二进制（BIFF），两者都不是纯文本，超出内建通道 `table/import`（TSV/CSV 文本，按需引入）能力面，配方给宿主侧 SheetJS 解析全链路：安装走官方分发渠道 `npm i https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`（npm registry 停在 0.18.5 含已知 advisory；包名仍为 `xlsx`，`import('xlsx')` 动态导入不变——组件与 CDN 链零新增依赖、首屏零加载）、`cellDates: true` 日期解析与时区陷阱（落库存零补位 ISO 串 `YYYY-MM-DD` 并透传列 `type: 'date'`——排序才按时间；勿 `toISOString()` 防 UTC 偏移偏一天、勿存 `toLocaleDateString` 展示串防码点排序错乱）、`header: 1` 数组形态表头 + 显式 `ColumnSpec` 列映射表（对象形态的重名 / 空名表头会改名 `_1` / `__EMPTY…` 致键对不上，不推荐）、`defval` 补空 / `blankrows` 空行过滤、列缺失容错（文件级告警、按空值灌入）、行数上限保护（循环内真实截断计数——空行不计入误报；`XLSX.read` 同步全量解析，大文件建议 Worker + `sheetRows` 提前封顶）、灌入（columns / data property 通道）与校验回显（`role="status"` 播报、`finally` 清 file input、导入行数 + 提示 / 失败如实反馈）；附内建通道 vs SheetJS 分工对照表（粘贴板 / 文本走内建、二进制 / 多表 / 真类型上 SheetJS）、导出闭环提示（`exportable` / `exportRows`；`exportable` 的 `.xls` 是 SpreadsheetML 文本，SheetJS 可读回）与 `file.arrayBuffer()` 浏览器下限（Chrome 76+ / Firefox 69+ / Safari 14+）。形态为纯代码块（无 live demo——CDN 动态 import 在离线 / e2e 环境不可靠且随 CDN 版本腐坏，文档站保持零外部运行时依赖）。核心永不内置导入（依赖重量 + 业务域逻辑），excel-adapter L3 包待真实需求另立。

- **table 分段计时测量台（性能基建）**：新增 `scripts/perf/table-bench.mjs`——同数据集（10 万行 × 12 列真实感字段）对 table 五种数据形态（全量数据 + 虚拟窗口 / 宿主预序列化对照 / 时间切片全量渲染 / windowed / infinite）跑「传输 / 序列化 / 组件处理 / 首窗可达 / 稳定」分段实测，含 CDP 弱网（Fast 3G / Slow 3G）与 CPU 降频（1× / 4× / 8×）档位；补充维度含滚动帧 p95、longtask 计数、DOM 节点数、`oas-window-request` 取数次数与堆占用（CDP `Performance.getMetrics`）。产物 `docs/perf-table-bench.json`（schema v1，`--check` 阈值防退化 + `--self-test` 红绿自证）、公开实测表落 `docs/perf-baseline.md`；本地脚本不进 CI，现有 perf 门禁零漂移。

- **guide：《状态管理配方》与《数据获取配方》两篇跨组件/应用级配方 + getting-started 叙事前置**：Web Components 生态语焉不详的四痛点（状态管理 / 数据获取 / 样式隔离 / 性能优化）中，前两者此前散落各处未钉成一篇——新增 `guide/state-management`（受控与非受控 / URL 驱动双向同步 / localStorage 存储同步（引用 table 示范插件真实 API）/ form 聚合提交与 schema-form 受控 values，四场景各配完整可拷贝代码与坑清单）与 `guide/data-fetching`（windowed / infinite / server 三协议职责分工速查 / createServerSource 与 createWindowedSource 缓存范式（TTL / SWR / LRU / refresh / destroy）/ combobox / auto-complete / tree / cascader 懒加载点位对照 / 选型决策表 / 组件已兜底与宿主必须兜底的竞态分工两侧清单）。getting-started 首屏前置两类深水区能力（10 万行虚拟滚动数据表 / 任意组件接服务端数据）并深链新 guide；样式隔离与性能两痛点以一段带过（Shadow DOM + token / 按需入口 + CI 预算门禁）。sidebar zh/en 注册；table.md 四节交叉链接。

- **table 单元格右键菜单协议（`oas-cell-context`，组合制）**：表体右键与 `Shift+F10` / `ContextMenu` 键派发 `oas-cell-context`（bubbles + composed + cancelable），detail = `{ rowKey, rowIndex, columnIndex, columnId, cell, row, anchor:{x,y,width,height}, pointer:{x,y}|null, placeholder }`——`rowIndex` 与 `oas-cell-click`/ARIA 同口径；鼠标带 `pointer`，键盘为 `null` 且 `anchor` 为焦点单元格；windowed 未装载切片 / 虚拟窗口外留白命中时 `placeholder: true`、`row: null`。**table 不做 preventDefault**（无宿主菜单时保留浏览器原生右键菜单）；键盘触发下宿主在该事件上 `preventDefault()` 即抑制原生菜单（避免双菜单）；键盘合成的 contextmenu（button=0）去重不重复派发。组行 / 展开行 / 表头不派发。zh/en 文档新增「单元格右键菜单」节：payload 表、触发面、`preventDefault` 归属、虚拟化与占位行、`oas-context-menu`（内含 `oas-menu`）完整 recipe 与可交互 demo，并如实记录两条集成陷阱（`oas-context-menu` 打开时注册的 doc 级「别处右键关闭」会看到同一次打开事件 → 宿主需 `stopPropagation` 或 `queueMicrotask`；`close-on-scroll` 为 window 级捕获，表格场景建议关掉）。单测 +12、qa-regression e2e +4（三引擎）。体积：table 链 +0.4 KB（80.8 KB / 88 KB 档）、edit 链 113.8 KB（120 KB 档）、cdn.js 828.3 KB / 830 KB——均在档内，未调档。

- **table 插件机制（`.plugins` 实例注入）**：新增公开 property `plugins: TablePlugin[]`——轨二实例注入是第三方唯一的扩展形态（轨一 `registerTableCapability` 仍是官方能力包分发机制，不作为第三方契约）。`TablePluginHostApi` 面：事件 `on`/`off` + `emit`（走组件派发通道，`defaultPrevented` 优先）、公开 props 读写 + `requestUpdate`、`rowKey`/`rowByKey`、`scrollToRow`/`getDisplaySnapshot`、`translateText`、`setCapabilityOptions`、`onCleanup`；**不暴露宿主元素与 shadow root**。语义契约：未连接赋值延到 connected 首渲染前 setup（装饰进首帧）、已连接按 `name` diff（移除 → cleanup、新增 → setup、其余保持）、重名保留首个、setup 抛错单插件隔离且不重试、cleanup 逆序且抛错吞掉、断开全量 cleanup + 重连重 setup、空数组运行时零开销（宿主 API 懒构造）。仲裁：插件名与官方能力同名拒绝 setup（能力 > 插件），插件写 `columns[].render` 只作用于单元格内容阶段、能力装饰链（edit/format/range）随后执行且不可被插件移除。SSR：插件为 property 通道（无 attribute 映射、属性-only 快照天然不含插件），并处理「定义前赋值被 expando 遮蔽」（connected 时迁回访问器）。文档（zh/en）新增「插件机制」节：两轨制定位、API 表、语义契约表、仲裁规则、视图状态持久化示范插件（sort / filter → localStorage，挂载恢复）、`createPlugin` 工厂范式、SSR 与水合 caveat；`plugins` 进 API Property 表与语料。单测 +17（含示范插件真实用例与 SSR/水合结构断言）、qa-regression e2e +3。体积：table 链 +1.37 KB gzip（80.36 KB / 88 KB 档；设计基线 78.7 KB 为渲染签名税修复前口径，本批实测前基线 79.00 KB）、edit 链 113.28 KB（120 KB 档）——均在档内。

- **table 高风险边角回归批（11 条）**：`oas-table-edge-cases.test.ts`——虚拟滚动 × 排序/过滤/数据骤减、列虚拟 × 编辑、render-chunk × 编辑、占位行、树形 × 虚拟、分组 × 虚拟、编辑校验、windowed 越界、上下文菜单 × 缓冲淘汰等组合边角的 RED 验证回归（先证红再转绿），全部固化防复发。

- **input：信用卡格式化预设 `formatter="credit-card"`（基础表单能力②）**：`formatter` 的 attribute 通道新增**预设名**（函数型自定义格式化仍走 `el.formatter = fn` property 通道，两者同设时 property 优先）——卡号分组（通用 4-4-4-4、Amex 4-6-5、19 位卡 4-4-4-4-3）、品牌识别（前缀表 `4` / `51-55` / `34`·`37` / `62` / `35` / `30`·`36`·`38`，结果镜像到宿主 `data-brand`，结束侧图标走 icons 注册表 `credit-card-<品牌>`，内置为原创通用字母标识、宿主可 `registerIcon` 覆盖且宿主 `suffix-icon`/`suffix-text`/`suffix` 槽优先）、清洗（空格 / 连字符 / 全角数字归一）、`maxlength` 联动（未显式设置时按品牌满额显示长度接管：通用 16 位 → 19 字符含分组空格、Amex → 17、19 位卡 → 23）。**光标按数字位还原**：input 事件对上次显示值做公共前后缀 diff、把变更折算到数字序列后整体重排，中间插入/删除/粘贴不跳乱；Backspace / Delete 落在分组空格上改为删相邻数字（按键不空转）；输入法组字期间不重排（不打断 IME），`compositionend` 统一清洗。值语义：`el.value` / `oas-input` / `oas-change` / FormData 一律为去分组空格的纯数字序列。**合规边界**：纯表现层，组件不存储 / 不传输 / 不记录卡号（无网络、无持久化、无日志），**不使你 PCI 合规**——zh/en 文档以显著 warning 块声明「真实收款走支付 SDK、永不记录完整卡号、回显用后四码」。Luhn 以纯函数 `luhnCheck()` 从 `@oas-ui/ui/form/input` 导出（组件不内置校验系统），文档给 `oas-form` `validator` 组合写法与可交互 demo（分组 + 品牌 + 校验反馈三态，light/dark）。单测 +52、qa-regression e2e +4（真实键入光标 / 品牌与校验图文反馈 / form 规则组合 / 宿主框架 property 通道）；`@oas-ui/icons` 新增 6 个通用卡品牌标识（原创字母形，不含任何品牌官方 logo）。

### 修复

- **address：级联下拉箭头与 oas-select 对齐（issue #2 复核用户实抓）**：原生 `<select>` 默认箭头（各浏览器位置/形态漂移、与组件库 chevron 不一致）经 `appearance: none` 关闭，改同源 chevron 覆盖层（`chevronDownPath` 单一几何来源；右缘 ≈ 边框内 9~10px、垂直居中、-3px 视觉补偿与 oas-select 的 `.chevron` 逐值对应；disabled/readonly 随文字降色）；模板与 DOM 重建两条渲染路径同构；qa-regression 固化几何契约（箭头尺寸/右缘距离/垂直居中/每下拉一枚）。
- **table：编辑列表头浅色对比度 + 加载环可视性（交叉审实抓）**：① `th[data-editing-col]` 浅色前景 `--oas-color-primary` → `--oas-color-primary-text`（#0b6cff on #f4f4f5 = 4.15:1 → ≥4.5:1，既有缺陷；下划线装饰色保持 primary，暗色本合规不受影响）——qa-regression 固化「编辑态 computed color === token 解析值 + WCAG 对比度 ≥4.5 硬断言 + 编辑态 axe 零 serious」；② 表格加载/懒加载占位行 `.spin` 底环 `--oas-color-border`（浅色 ≈1.2:1 近不可见）→ `--oas-color-text-secondary`（≈4.7:1，暗色有变体），活动弧保持 primary。
- **a11y 门禁：交互态 axe 锚点追加机制（扫描盲区收口）**：`interactive-a11y.spec.ts` 新增 `EXTRA_ANCHOR_DEMOS`——每页 cap 抽样之外，按 demo 锚点 id 追加必扫清单（索引漂移健壮；特化触发器穿透 shadow 处理表格类 demo 的表头点击/展开钮/双击编辑手势），table 页 sorter/树懒加载/rules 三新 demo 已纳入（实测 47.2s 真扫零 findings）；锚点失配落盘 info 不硬红。
- **`@oas-ui/nuxt` SSR 修复包（issue #2 用户实测「Nuxt 里 SSR 跑不起来」复核收口）**：① **SSR helper 改 server-only 注册（根因）**——`renderOasToString` / `useOasRender` 此前经 universal `addImports` 注册，页面 setup 调用会把 `@oas-ui/ssr` + happy-dom 打进客户端 bundle（实测 5.54MB），浏览器端 `Class extends value undefined` 整页白屏；改 `addServerImports` 后只在 server/api 等 Nitro 上下文可自动导入，客户端 bundle 实测 −1.6MB、happy-dom 与渲染器零残留。覆盖边界如实写清：Vue 页面与 server components 不在 server imports 注入范围（Nuxt 4 实测页面 bundle 不注入），这些位置用显式 `import { renderOasToString } from '@oas-ui/nuxt/ssr'`。② **内置客户端组件注册插件（对齐 `@oas-ui/next` 的 `OasRegistry` 语义）**——经 `addPluginTemplate` 注入 `.client` 插件，应用挂载前 `import('@oas-ui/ui')` 完成全量注册，模板直写 `<oas-*>` 即可 upgrade（此前模块无注册通道，模板直写升级不了）；全量注册换零配置的取舍与 `oasUi: { clientRegister: false }` 按需出口写进注释与文档。③ **README 与 SSR 指南口径修正**——安装行补 `@oas-ui/ui`；「SSR 开箱即用」改为如实四接法：模板直写（纯 CSR 无 DSD）/ Nitro 原样 HTML 路由（完整 DSD 收益，fixture 同款 + worker 隔离配方）/ v-html + renderOasToString（**不可行**，三种实测症状：无守卫 SSR 500、payload 守卫水合丢 shadow、惰性模板残留 + 浏览器 DSD 警告）/ useAsyncData + payload（可行但只剩 CSR 结局，守卫在客户端导航返回空）。④ **fixture 反例固化与论断复核**——Nuxt fixture 删手写注册插件（`/vue` 用例即内置插件端到端证据）、新增 `vhtml.vue` 反例页 + e2e（惰性模板残留 > 0、SSR 指纹缺席、CSR 兜底文案可见，防文档回退误导）；fixtures README「同进程 DSD 后 Vue 页 500 `history is not defined`」论断经 Nuxt 4.7.1 复测**仍成立**并补精确时序（vue-router `isBrowser` 模块求值时定型，shim 先于首个 Vue 页渲染才中毒，Vue 页先渲染的进程免疫）。单测 +2（插件模板 / 客户端注册插件与 clientRegister 开关；另 2 条 SSR helper 用例改造为 server-only 口径并新增 universal 注册红线断言），fixture e2e 7/7 + Firefox 3/3 全绿。

- **docs：md 代码块编译门禁（`pnpm check:md-code`，CI 强制）**：新增 `scripts/check-md-code.mjs`——全站 422 页提取 188 个 `ts` 片段，一块一编译单元按仓库 tsconfig 严格度（strict + noUncheckedIndexedAccess + DOM lib + Bundler 解析）真编译，「配方代码从不被编译」类漏检（评审实发）从此有门禁兜底；第三方 import 走 `scripts/md-code-stubs/` 类型桩，宿主自备上下文显式声明为 any（本库 API 一律解析真类型），刻意不可编译的片段以 ```` ```ts no-check ```` 围栏 meta 豁免并在块上方注释原因（6 块合法宿主绑定长期保留，`--list-opt-out` 可列）；self-test 13/13 自证红绿。

- **docs：18 块文档代码片段编译缺陷修复（门禁首轮全站扫描发现）**：`guide/ssr` 的 `OASMessage.success` 假 API 改为真实的 `message.success`（读者照抄必错）、`guide/recipes` 补 `levelResources` 缺失的 import、`components/table` 主从面板 `panel` 空值断言与 audit 伪代码拆行 / `const source` 重复声明改名、9 块 `querySelector/getElementById` 结果补类型断言（gantt/scheduler/table/ai-chat/coupon-center，统一 `as OASGantt` 等真类型或 `as HTMLElement` 惯例）——30 处（zh/en 对称）全部回到 `check:md-code` 编译守护下，opt-out 从 36 块收敛到 6 块（仅剩合法宿主绑定）。

- **docs：DemoBlock 展示代码构建期提取 + 收起态底角修复（issue #2 截图实锤两例）**：展示代码不再从 live DOM 序列化（组件运行时吸收宿主属性——如 card 的 `title`——会让「展示代码」与源漂移），改为构建期从 markdown 源提取 base64 注入（全站 5,448 块零漏注，`--symlink` 行为零变化）；演示块收起态方角顶出卡片圆角边框，用状态类补下圆角修复（overflow 保持 visible——`overflow:hidden` 会裁掉 demo 内浮层，有守卫断言）。

- **docs：场景→组件映射页 + 配方统一索引**：新增 `guide/scenarios`（12 场景 × 组件/配方链接，zh/en）+ llms.txt「按场景找组件」段（数据源 = scenarios.md 解析，防漂移）+ 侧栏注册；recipes 页顶补 12 配方锚点索引。

- **docs：国家选择配方（带国旗，基础表单能力③）**：oas-select 的 `searchable` + 分组 + `filterMethod` 多通道匹配（中/英/ISO 码/别名）+ emoji 国旗数据外置双变体；文案如实说明 Windows 系统字体无旗帜字形（显示两位字母码，跨平台统一观感走 SVG 国旗）。
- **spin：百分比/calc 尺寸渲染修复（圆形指示器被拉成斜线伪影）**：`size="calc(100% - 8px)"` 这类含百分比的尺寸此前把同一 calc 同时赋给宽高——height 百分比在 auto 高度宿主下不可解析而塌缩，圆形指示器被拉成斜线。现含 `%` 的值改走 `height:auto` + `aspect-ratio: 1/1` 保持正圆，并打 `data-fluid` 让 `.wrap`/`.body` 撑满宿主宽度（此前 % 基准是 shrink-wrap 容器，会解析到提示文案宽度而非宿主宽，「填满容器」落空）；绝对单位（`28`/`28px`/`2rem`）行为零漂移。
- **card：horizontal 封面列两宗修复（圆角被盖 + 拉伸留白）**：`orientation="horizontal"` 时 ① 封面圆角裁切下沉到 `.card`（自带 `border-radius` + 自身 overflow——元素自身 overflow 不裁自己的 hover 阴影与 `:focus-visible` 焦点环；此前内层方角裁切会盖住宿主圆角，而直接用宿主 overflow 又会裁掉阴影与焦点环）；② 宿主改 flex 列 + 内容链 `flex:1`——宿主被外部 grid/flex 拉伸时封面列此前不跟随（grid 拉伸不产生确定高度，`height:100%` 落空），底部留白；现封面列填满宿主全高。
- **docs：锚点死链校验门禁 + 修复存量 10 处死链**：新增 `scripts/check-md-anchors.mjs`（`pnpm check:md-anchors`）——用 VitePress 构建产物 dist 的真实 heading id 做真值，校验全站 md 的页内锚点（`#frag`）与跨页锚点（`/path#frag`、`./x.md#frag` 相对链接）引用（422 页 / 76 引用），死链逐条报「文件:行 → 引用 → 最接近的真实 id」；接入 CI（build 后执行）。本批修复存量死链 10 处（ecard 协议链接 / list 演示锚点 ×2×2 语言 / visually-hidden 缺失跳转目标（补 `id="main"` 落点元素）/ en date-picker 双连字符 / frameworks 缺连字符）；markdownlint MD051 与 VitePress slug 在含 `/`、全角括号标题上的算法分歧以区段豁免处置（豁免处的死链由本门禁兜底）。

- **api-docs：生成器按行分割容忍 CRLF**：`text.split('\n')` → `split(/\r?\n/)`——行尾含 `\r` 的 md 会让标题正则 `(.*)$` 匹配失败（`\r` 非 `.` 可匹配字符且非行尾锚点位置）→ parseBlocks 读到 null 崩溃。附带回一两个 PowerShell 行级编辑误写 CRLF 的 md 页面。

- **table：`data` 变更脏判定下沉到属性边界（渲染签名排除 `data`，行为变更）**：`renderSignature()` 不再逐轮读取并拼接 `data` 属性（十万行场景该属性达 24.3M UTF-16 码元、堆驻留 ≈48.6 MB；此前每次 `update` 都要全量读取 + 拼接 + 比较——单次交互实测 9.7ms@1× / 79.4ms@8× 的签名读取税与签名内常驻副本（≈48.6 MB）一并消除，属性值副本按设计常驻），改由 `attributeChangedCallback` 以 JS 字符串相等比较判定真变更并置粘性脏标记，`update()` 快路径按标记回落全量渲染。**行为变更**：同值写入（含宿主每轮 `JSON.stringify` 重灌的同内容新引用）按值去重、走快路径 no-op，不再触发全量重渲（行 DOM 与焦点/滚动位置不再被无谓打断；进行中单元格编辑仍按既有快路径语义静默取消，未变）；真变更（含同长度不同内容、`removeAttribute` 的空态路径）仍强制全量渲染，粘性标记只在渲染出口清除（宁可多渲，不可漏渲）。**infinite 形态**：装载缓冲重置只随 `data` 值真变更发生——同值写在 infinite 形态下亦不改动 `appendRows` 已装载缓冲（修复同值写置位「待同步」标志、快路径不消费而残留到下一次无关属性全量渲染时延迟静默清掉追加批、DOM 与缓冲分裂的缺陷）。新增 6 条回归用例（同值同引用 / 同内容不同引用 / 同长度不同内容 / removeAttribute / 快路径零读取 data / 挂载前同值重写不吞变更）+ infinite 形态回归（同值写不清缓冲、追加批继续累积、同内容不同引用变体）。zh/en 文档与 API 语料同步口径（同值写不再触发全量重渲，整串属性写入与比较仍在）；`scripts/api-docs/scan.mjs` props 过滤补 ES 私有字段（`#field`）判定，防 `#` 私有字段再漏进 API manifest 造成 stale。

- **table：date-only 串时区修复**：`dateCellText()` 对零补位 ISO 串（`YYYY-MM-DD`）直接返回原文，不再经 `new Date()` 解析——后者按 UTC 午夜解析、本地 getters 在负偏移时区（如 America/New_York）渲染偏一天（`2026-03-05` → `2026-03-04`）。与 `value-format.toDate()` 的本地解析快路径口径对齐。TZ=America/New_York 实测验证。

### 文档

- **docs：应用尽用复审二轮——DemoBlock 按钮与首页桥接卡迁移**：DemoBlock「查看代码/收起」切换钮与「复制」钮 → `oas-button`（`size="small"` / `variant="text"`，187 页每个 demo 块生效）；首页框架桥接卡 → `oas-card` 链接卡（`href` 锚点语义由组件承担，hover 位移/辉光保留宿主类）；`@oas-ui/theme/fallback.css` 补 `oas-button` 未升级退化壳（与 shadow 内默认按钮同源 token + `hidden` 态，全站按钮首帧不裸奔，含测试断言；borderless 断言由正则改 toContain——仓内 CSS 统一双引号）
- **docs：语言提示条改 `oas-snackbar` 承载（应用尽用）**：全宽横条 + 整套 CLS 让位机制（predict 类 + `--vp-layout-top-height` + head 预测脚本）→ 覆盖式浮动提示丸——`direction="top"` + `duration="0"` 常驻 + `action-text` 切换 + `closable` 忽略 + 不透明 `bg-elevated`（规避同类浮层的透明难读问题）+ `role="status"` 内建播报；浮层不推挤布局天然零 CLS，让位机制整体删除；提示语与按钮文案改用**目标语言**书写（用户可能读不懂当前页语言）；homepage.spec 语言用例改写为 snackbar 形态（动作/关闭走 shadow part 真实点击 + 独立 context 防偏好串扰），misc.spec 选择器同步
- **docs：首页五处手绘 UI 迁移到自有组件（应用尽用审计落地）**：代码窗 tab 条 → `oas-tabs`（键盘导航/aria 由组件承担，页签配色经 token 继承穿透 shadow 融入编辑器窗口）；OUTPUT 预览的假按钮（span 手绘）→ 真实 `oas-button`；使用场景卡 → `oas-card`（hover 位移与辉光保留在宿主类）；「为谁而生」与 hero 特性 pill → `oas-tag`（round/dot/filled）；首帧未注册时 tab 面板只显示首个（防六块叠出）；homepage.spec 同步改写（穿透 shadow 真实点击页签 + 升级等待）；语言提示条保留手写，迁移评估单列（需求单登记）
- **oas-address 定位收口 + 桌面地址表单配方页（zh/en）**：address 文档开篇补品类边界说明——本组件面向**移动端电商地址簿**（地址增删改查 + 区划联动 + 默认地址），数据契约全外置（`regions` 宿主注入、两级就传两级）；**桌面通用地址表单**（字段与业务表单深度耦合）指向配方，两处互链。`guide/recipes` 新增「桌面地址表单」节：`oas-form` + `oas-cascader` + `oas-input` 自组装两个可交互变体——(a) 两级区划（省 / 市、无邮箱）(b) 三级区划 + 邮箱 + 手机号格式校验；区划走单字段 cascader 路径（而非三个互锁 select），校验规则声明在 form 级 `rules`，手机号 / 邮箱以 `pattern` 手写（内置规则预设列为后续候选，本批不新增组件 API）；附宿主侧「路径 → 地址对象」落库代码（过 `check:md-code` 真编译）。纯文档批，组件源码与 API 零改动。

## [2.6.9] - 2026-11-26

### 新增

**L3 能力包三件（commerce 批量操作 / 条件持久化 / 服务端分页——三账制首次应用）**

- **`commerce/cart/batch` 批量操作编排（helper 型能力子路径）**：`applyBatch(items, op, ids?)` 纯函数（目标缺省 = 勾选集 `selected === true`；`remove` 剔除 + `favorite` 写收藏标记字段回 items，value 缺省 true；禁用条目跳过 reason `disabled`——与勾选面一致防显式 ids 误伤、id 不存在跳过 `not-found`；输入零 mutate）+ `executeBatch(cart, op)` 实例编排（回写 `items` attribute + 派 `oas-batch` bubbles+composed，detail = outcome `{ op, items, succeeded, skipped, changed }`——changed 携带被删/改后条目快照供宿主撤销与收藏 API；**禁用判定经 core `injectDisabled` 与本体同语义**：attribute 或 config-provider 注入任一命中即全部跳过不回写仍派发；op.type 非法 devWarn 一次零操作短路）。**回写以宿主 attribute 原文为基座**——零操作（succeeded 为空）不回写、部分成功仅对成功项应用操作，归一化整体回写会补写默认值并抹掉宿主手工设置的禁用条目 `selected:true` 等原文。**形态决策（helper，不进 L1/CDN）**：编排是纯数据变换无生命周期/实例状态；注册型「`<oas-cart batch>` 激活批量 UI」前提不成立——本体复选框是常驻首交互（显隐开关破坏既有契约），且「移收藏」语义必须宿主定义（CartItem 无收藏字段、收藏去向是宿主业务接口），两者都违反 commerce 本体冻结族级决策；勾选/全选/禁用基础设施本体已齐，批量按钮归宿主 `actions` 插槽。**三账**：按需链实测 3.2 KB gz / 3 文件（编排 + dev-warn + core/config-context 注入禁用判定——首版只判 attribute 时 1.1 KB，修复注入禁用数据破坏引入 core 判定后重定）→ 档 4 KB（×1.15）；CDN 族包增量 0（helper 无触发面，`familyInclusionViolations` 断言）；共载概率高（结算页必带 cart 25.1 KB 链）但 +3.2 KB 按需付费合理。单测 +16；README 形态决策记录 + 设计必答 + 三账表；zh/en 文档 + 1 demo（勾选 → 删除/收藏所选 → oas-batch 反馈）。
- **`commerce/filter/persist` 条件持久化（helper 型能力子路径）**：`conditions` JSON 双后端编排——URL `encode/decode`（encodeURIComponent(JSON) 互逆；中文与 `& = # %` 全转义可安全拼 hash；decode 宽容裸 JSON、垃圾串/截断转义/数组/标量 → null；输出按本体规则结构清洗可直接喂 `filter.conditions`）、`toQuery(params, conditions)` / `fromQuery(search)`（`conditions=` 键、空条件移除键不留尾巴、接受带/不带 `?` `#` 前缀）、`save(storage, key, conditions)` / `load(storage, key)`（JSON 原文直存可调试；storage 异常 try-catch 降级 save→false / load→null 不抛错）。清洗口径与本体 sanitize 同规则的字段类型收敛（空数组组保留——「取消」语义回显契约；单选 ≤1 截断依赖 groups 定义留给本体读取侧，无污染路径）；`{}` 与 null 语义区分（有效但空 vs 无有效持久化）。**形态决策（helper）**：conditions 是纯 JSON 对象、编解码零 DOM 零组件依赖（`FilterConditions` 仅 import type）。**三账**：按需链实测 **0.7 KB gz / 1 文件**（<1KB gz 目标达成）→ 档 1.5 KB；族包增量 0；共载概率中（列表页必带 filter 22.1 KB 链）。往返编解码单测全枚举 +26（边界：空条件/特殊字符 URL 编码/localStorage 异常降级/脏值/未知键清洗）；README + zh/en 文档 + 1 demo（保存 → 编码串与 localStorage 直存展示 → 改条件 → 还原 → 清空，虚拟 URL 串不动浏览器地址栏）。
- **`commerce/goods-list/paged` 服务端分页协议（helper 型能力子路径）**：`createPagedSource({ load, getItems?, getCursor? })` cursor 状态机工厂——首页 cursor=null / page=0，此后携带上一页尾 cursor；响应无 cursor → done（done 后 loadPage 零请求）；在途防重（loadPage/reset 共用通道重复调用返回同一 Promise）；错误恢复（error 落盘、cursor/page 不动、pending 复位，重试同一 cursor）；**reset 代际守卫**（epoch 计数——切筛选场景旧在途页 resolve 后丢弃，陈旧响应不污染新列表；reset 清态并自动加载首页，done 复位）。缺省适配读 `page.items` / `page.cursor`（非法形状 → 空页推进不污染累计），`getItems`/`getCursor` 可适配宿主响应形状；headless 零 DOM（SSR 安全）。**形态决策（helper）**：状态全在闭包内、无生命周期钩子、不读组件内部（对接全走本体公开协议 oas-load-more + items/loading/no-more attribute——真实浏览器复核后的待应答契约正是宿主侧胶水所需公开面）；注册型无意义（分页是宿主取数编排非组件内能力，可见面本体已有）；**paged 不改本体**，宿主侧胶水即唯一接法（demo 演示完整闭环：触底 → loadPage → 追加 → cursor 更新 → no-more 到底）。**三账**：按需链实测 0.6 KB gz / 1 文件（比 scroll-area/infinite 4.1 KB 轻一个量级：无 DOM 无监听纯状态编排）→ 档 2 KB（余量留状态机演进）；族包增量 0；共载概率高（商品列表页必带 goods-list 22.7 KB 链）。状态机单测全枚举 +13（首页/cursor 传递/尾页/防重/错误恢复/reset 清态/代际守卫/done 复位/在途复用/自定义适配/非法形状/接口面）；README（形态决策 + 设计必答 + 三账 + 状态机枚举清单）+ zh/en 文档 + 1 demo（模拟服务端 3 页 cursor 取数 600ms 延迟，触底真实触发 + reset 按钮）。
- **登记（chore）**：L3 登记表 `scripts/perf/lib/l3-registry.mjs` +3（cartBatch / filterPersist / goodsListPaged，commerce 族 helper 型 measured）；`scripts/perf/size.mjs` COMPONENT_ENTRIES +3 与 BUDGETS +3 独立预算档（实测 ×1.15 取整；cart/batch 经真实浏览器复核修复引入 core 注入禁用判定后重定 4 KB，实测 3.2 KB）；`docs/perf-baseline.{json,md}` 走 `--update-baseline` + `perf:docs` 官方通道刷新；perf:size 全红绿断言通过（L1 包含：helper 不在 L1 ✓ / 族包包含：helper 不在 commerce 族包 ✓ / 独立预算 28 个 measured L3 全覆盖 ✓）。三件均无 attribute/类成员（collision-guard 不适用、本体 API 零变化）；同族子路径无跨族边（family-deps 核实）；CHANGELOG/文档/PRD 状态同步。

**电商扩容二波：commerce 族轻量四件（search-bar / logistics / order-list / member-card，族 15→19）**

- **oas-search-bar（搜索栏）**：胶囊输入框（内置放大镜占位）+ 清除钮（清空 + 派 `oas-input` + 焦点回输入框）+ 搜索钮 / Enter 触发 `oas-search`（detail `{ value }`，**空值不派发**）+ 取消钮（`hide-cancel` 可隐藏；派 `oas-cancel` detail 携带**清空前值**）+ 聚焦惯例面板——**空值显示历史词 / 热门词插槽容器、有值切换到联想位插槽容器**（主流电商 App 搜索页的分组惯例；三插槽全空则面板永不展开）；`value` get+set 双通道（输入实时回写 attribute + 派 `oas-input`，宿主可做联想渲染）；历史词**持久化归宿主**（组件不持有数据）；`placeholder` 缺省 i18n、`disabled`（含 config-provider 注入）。与 `oas-input` 的边界写进 README：input 本体（前后缀 / `prefix-icon="search"` / `enterkeyhint` / 校验）是 oas-input 的面，search-bar 只封装搜索页惯例（触发语义 / 取消退出 / 槽位分组），二者非替代关系。a11y：`type="search"`（隐式 searchbox）+ `aria-label`（不依赖 placeholder）+ `enterkeyhint="search"`、图标钮各有 aria-label、清除钮不进 Tab 序、Esc 收面板。单测 +12；zh/en 文档 + 4 demo。
- **oas-logistics（物流时间线）**：`steps` JSON 双通道 `[{ state?, time?, desc?, title? }]`（**最新在前惯例**，`reverse` 翻转渲染序且 `aria-current` 跟随语义节点而非 DOM 位置）；`state: 'done' | 'current' | 'pending'` **缺省按序推导**（全未声明 = 首条 current 其余 done；有显式声明 = 未声明条目按「首个未完成条目」分界——之前 done 之后 pending；只声明 done = 未声明全 done；非法 state 视同未声明并一次性告警）；折叠 `collapsed`（只看最新 2 条 + 「展开全部 N 条」切换钮，点击回写 attribute + 派 `oas-toggle` detail `{ collapsed }`，order-card 同名惯例；steps ≤2 隐藏切换钮）；`actions` 动作插槽（复制单号 / 复制地址——复制逻辑归宿主，组件提供槽位与布局，无内容整体隐藏）。a11y：`ol > li` 合法组合（**切换钮 / 动作区 / 空态都在 ol 之外**——非条目节点不进列表语义，落实首波 list 语义教训）、当前节点 `aria-current="step"`、每条 `aria-label` 携带状态文本（**不只靠颜色**）+ 全内容、current 点径更大 + 标题加重。单测 +13；zh/en 文档 + 4 demo。
- **oas-order-list（订单列表容器）**：轻量容器**本体不内建卡片渲染**——状态页签（`tabs` JSON 双通道 `[{ key, label, count?, disabled? }]`，`active` get+set 双通道，用户激活回写 + 派 `oas-tab-change` detail `{ key, label }`，已激活再点不重复派发）+ 订单卡列表**插槽**（宿主放 order-card / 自定义卡，卡留 light DOM 不搬运）+ 加载更多（**触底判定复用 `shouldRequestMore` 纯函数**，后经部分代码复用下沉批统一到 `shared/bottom-reach`，见下）——首波两个修复都带上：待应答随**插槽内容变化**解除、`isHiddenInTree` 隐藏容器守卫；`loading` / `no-more` 同 goods-list 协议）+ 空态（`empty` 插槽，缺省 i18n）。页签 a11y：`tablist/tab` + `aria-selected` + `aria-controls` 指向 `tabpanel`（id 派生 `stableHash36` 同页唯一）、**可访问名从可见内容推导**（标签 + count 徽标连续文本，不 aria-label 包裹）、roving tabindex 方向键移焦点 / Enter Space 激活（manual activation）、Home / End 边界、disabled 跳过焦点；加载区 `role="status"` + `aria-live="polite"`。文档附「组装配方」（tabs + order-card 手工组装）与容器版二选一口径。单测 +11；zh/en 文档 + 3 demo + 配方代码块。
- **oas-member-card（会员卡）**：`grade` 等级徽章（**可见文本即等级标识，不只靠颜色**——sr-only「会员等级」前缀增强读屏语义）、`perks` 权益插槽、`expire` 有效期（i18n 前缀行）、`actions` 操作区按钮插槽（续费 / 升级——行为与可访问名归宿主按钮自带）；底色 `variant="solid|gradient"` 两档 **token 化**（出口 `--oas-member-card-bg` / `--oas-member-card-gradient` 整卡接管，默认值全引用主题 token，暗色自动跟随；非法值回落 solid 告警一次，当前档反射 `data-variant`）；纯展示卡**零事件协议**（插槽内容不搬运不包壳）。a11y：宿主 `role="group"` + `aria-label`「会员卡：{grade}」。单测 +8；zh/en 文档 + 3 demo。
- **登记（chore）**：族注册（`families/commerce.ts` 15→19 / 全量入口 import + export / not-ssr ×4 pending / families.test 台账 199 总数 / commerce 19）；i18n 新键 21（`searchBar.*` 5 / `logistics.*` 8 / `orderList.*` 5 / `memberCard.*` 3）× 16 语言 + 切片重生成；api 语料（search-bar attrs 4 / props 1 / events 3 / slots 3；logistics attrs 3 / props 2 / events 1 / slots 1；order-list attrs 4 / props 2 / events 2 / slots 2；member-card attrs 3 / slots 2）+ `api:scan`/`api:gen`；侧栏 + zh/en 总览页；llms / stats 产物同步；demo-coverage 探针（search-bar 3 事件 / logistics toggle / order-list 页签 + 触底，全属性静态演示覆盖）；perf 逐链预算档 ×4（随批 ×1.15 定档，见 perf-baseline.md）。

**复用基建配套批：perf / 门禁基建四件（纯脚本与计量；组件源码仅第 4 项模板 path 替换）**

- **五组件补逐链预算档**：`form/select`（实测 46.2 KB gz / 31 文件 → 档 53 KB；定档时 46.0 KB / 30 文件，chevron 同源批 +1 文件后经 `--update-baseline` 刷新）、`form/input`（31.4 KB / 14 文件 → 37 KB）、`form/picker`（25.1 KB / 11 文件 → 30 KB）、`feedback/bottom-sheet`（13.2 KB / 7 文件 → 16 KB）补齐按需链测量与独立预算档（实测 ×1.15 取整；`basic/button` 链已有档 30 KB 不重定，实测 20.6 KB）。定档依据写明「复用决策基线（2026-11-25 复用权衡框架 review：select 链从未计量是估算错 3 倍的根因）」；`docs/perf-baseline.{json,md}` 走 `--update-baseline` + `perf:docs` 官方通道刷新。
- **CDN 族包体积门禁**：`perf:size` 增 `dist/cdn/<family>.js` 全族 11 包逐档计量与预算（basic 48 / commerce 83 / conversation 30 / data 344 / feedback 97 / form 297 / framework 16 / layout 46 / navigation 148 / overlay 27 / workbench 36 KB；首档 = 实测 ×1.15 取整），收集清单 = dist/cdn 实际产物、覆盖 fail closed——新族包缺预算档或族包下线残档都红灯。归因：2026-11-25 复用权衡 review——跨族边对族包膨胀无门禁（推演 commerce 族内联 select 闭包 +20~27KB gz 无告警）。
- **跨族边单向依赖登记 + 环检测**：新脚本 `scripts/check-family-deps.mjs`（CI test job 接线 `family-deps:test` + `family-deps:check`）——扫描 `packages/ui/src` 生产文件相对 import 面（含副作用与动态 import），断言 `scripts/family-deps-registry.json` 登记边之外无跨族 import（现状 20 条边全部按事实登记：commerce→feedback 的 sku→bottom-sheet、data→form 的 date-grid 日期数学、各族→shared 叶子方向放行、shared→data / shared→form 叶子反向边等）；登记条目现状零命中 = 空头审批红灯；环检测对登记边图求强连通分量（环簇），现状环簇 data ⇄ form ⇄ feedback ⇄ navigation 留名，环簇扩大 / 新增 / 留名失效均红灯。判定函数 16 组单测（红绿两侧），live 树三条可红路径实证（未登记边 / 幽灵条目 / 新环簇咬合扩大）。
- **select / invoice 内联 chevron 统一 `@oas-ui/icons`**：两组件的内联 `<path d="M4 6 L8 10 L12 6">` 改消费 icons 包导出的 `chevronDownPath`（几何与内联版完全一致，select 的 -3px 留白补偿推导依据不变；stroke=currentColor 渲染属性随 path 自带），path 几何唯一来源化、消除与 icons 包的漂移失同步。`style-conventions` 守卫同步（内联 chevron 计数 6→5、正则锚定 `<path` 防跨元素误抓 + 新增「icons chevronDownPath 几何即规范 V 形」断言——icons 侧几何漂移从此红灯）；qa-regression select + invoice 补迁移后渲染产物断言（路径 / viewBox / 尺寸 / stroke=currentColor 主题色接线 / 定位不漂移），浅色 + 暗色截图核对通过。

**电商扩容首波：commerce 族新组件（filter / goods-list，包体分级规矩首次实践）**

- **oas-goods-list（商品列表容器）**：`layout="waterfall|list"` 两形态——瀑布流 `columns` 固定数值（1–8 clamp）或 `auto` 按容器宽自适应（<640 → 2、<1024 → 3、其余 4；ResizeObserver 跨断点重排），卡片按**累计高度最短列**均衡放置（纯函数 `column-assign` 内核：真实测高分配、未布局时轮转退化保可用）；`layout="list"` 纵向单列。`items` JSON 双通道渲染内建简版卡（对齐 product-card 惯例：缺失 / 加载失败图片回落虚线占位（`role="img"` + i18n aria-label）、两行截断标题、`price` / `originalPrice` 透传内嵌 `oas-price`、tags 浅底小签；缺 `title` 条目忽略，非法 JSON 告警一次）。**卡片位插槽整体替换**（默认插槽优先于 items——宿主放自己的 product-card / 任意内容，组件按测得高度均衡分列；插槽卡内容与点击行为宿主全接管）。加载更多：底部哨兵进入视口（240px 提前量）派 `oas-load-more`（派发后待应答防重：宿主置 `loading` 解除并显示 spinner + 加载中文案、`items` 变化解除；`no-more` 置位显示「没有更多了」且不再触发——宿主二者都不做则不再派发防打爆）；`oas-item-click`（点击 / Enter，detail `{ index, item }`）。空态 `empty` 插槽（缺省「暂无商品」）。a11y：容器 `role="list"` + 卡片 `listitem`（列 `presentation` 不打断语义）、DOM 序即声明序（分列不改变读屏顺序）、组件 `aria-label` 走 i18n。本体冻结大众功能集（分页协议 / 虚拟滚动 / 懒加载策略档 / 列布局策略扩展预留 L3 能力面，README 写明）。单测 +18（纯函数内核 5 + 组件集成 13）；qa-regression +4（瀑布流真实列布局 / 触底协议 / 插槽替换 / 暗色与空态）；zh/en 文档 + 6 demo；i18n 新增 5 键（`goodsList.*`）× 16 语言 + 切片重生成。
- **登记**：族注册（`families/commerce.ts` 14→15 / 全量入口 / `ssr.ts` 类导出 / not-ssr pending / families.test 台账 195/15）；api 语料（attrs 8 / props 1 / events 2 / slots 2）+ `api:scan`/`api:gen`；侧栏 + zh/en 总览页；llms / stats 产物同步。

- **oas-filter（列表页筛选栏）**：排序项常显（`sorts` JSON 可配，缺省三件套综合 / 销量 / 价格——价格 `toggled` 支持升降 toggle：首次点击降序、再点升序，方向进 `oas-change` detail 与汇总摘要）+ 条件面板（`groups` JSON 多组配置：单选组 `radiogroup` 语义点已选取消、多选组 `group` 语义任意勾选、`disabled` 选项置灰；`panel="dropdown|drawer"` 两形态——下拉贴底点外收起 / 半屏抽屉带遮罩，窄屏建议抽屉）+ 已选回显 chips（`aria-label` 带「移除 条件名」可聚焦撤销 + 一键重置回缺省）。值契约 = `conditions` JSON 双通道（`{ sort, order, groups }`；用户交互后组件回写 attribute 并派 `oas-change`，宿主写入静默——受控与非受控同一通道）；`oas-open-change` 开合事件 + `setOpen()` 方法（编程式开合含焦点管理）。a11y：触发器 `aria-haspopup/expanded/controls` + 已选计数进可访问名、开面板聚焦首条件、Esc 关回触发器、组内方向键移焦、汇总摘要进 `aria-live="polite"` 活区。本体冻结在大众功能集（条件持久化 / 服务端筛选协议 / 范围条件组 / 面板自适应预留 L3 能力子路径面，README 写明）。单测 +21；qa-regression +5（两形态真点击 / 键盘闭环 / 已选撤销 / 暗色 token）；zh/en 文档 + 7 demo；i18n 新增 12 键（`filter.*`）× 16 语言 + 切片重生成。
- **登记**：族注册（`families/commerce.ts` 13→14 / 全量入口 / `ssr.ts` 类导出 / families.test 台账）；api 语料（attrs 5 / props 4 / methods 1 / events 2）+ `api:scan`/`api:gen`；侧栏 + zh/en 总览页；llms 产物同步。
**oas-sku 多组场景补强（commerce 增强子批；向后兼容：不改属性 / 事件 / 渲染行为，纯多组验证与文档）**

- **6 规格组真实服装场景验证**：单测 +6——6 组全渲染（fieldset 数 / legend 顺序 / 各组选项数逐组锁定）、全选精确定位价格 / 库存 / 图片、组合表外的宿主预置 value（深链 / 缓存旧值——交互路径点不出的组合，先选任一项另一项即 disabled）的置灰引导：其余维度全缺货、已选项自身标缺货（disabled + checked）、同组改选出路、多组联动收敛（选「米 + 圆领」后短袖 / 聚酯走不到在库组合置灰）、售罄组合部分选择置灰 + 全选缺货禁用数量、value 字典逐组回写 6 键齐全。zh/en 文档页新增「多规格组（服装类目）」demo（6 组 31 条真实热门组合，含售罄行；全笛卡尔积 288 只录子集）。
- **embedded 多组面板窄视口验证**：375×600 真实浏览器探针（`qa-regression/sku.spec.ts` +1）——6 组全渲染、最后一组（材质）滚入视口可达可点、组合联动反馈可见。结论：面板随文档流排版、不做内部滚动裁切，内容超出视口由页面滚动承载（弹层形态由 bottom-sheet 85vh 上限 + 内部滚动承载），无需补滚动。
- **「售卖维度 vs 描述属性」使用指引**：sku README + zh/en 文档页新增章节——specs 只收影响组合拆分与库存的售卖维度；产地 / 品牌 / 成分含量等全组合共享的描述属性放宿主商品详情区展示（塞进 specs 会按选项数倍增组合表：3 组各 3 选项 27 条起步，加一个 2 选项描述维度 = 54 条同价同库存条目）。
- **万级 skus 匹配性能实测 + 复跑脚本入库**：`scripts/perf/sku-match.mjs`（纯 Node，行数可参数化）——10 000 条（5 组真实分布子集，1.4 MB JSON）纯匹配全选项扫描 ≈ 3.4 ms（Node）/ ≈ 3.45 ms（Chromium）、组合表解析单次 ≈ 3.9 ms；300 条真实类目量级 ≈ 0.2 ms。万级**单次点选全链路 ≈ 33 ms 主线程阻塞**（每次选择跑 3 次 update：重复 JSON.parse + `isAvailable` 每选项全表过滤 ≈ 5.7 ms）。结论：纯匹配距 5 ms 阈值约 1.5× 余量；两项低成本缓解（in-stock 预过滤提到每次 update 一次、按属性串 memo parse，约 5-15 行无行为变化，可省 ≈ 10 ms/次）暂不实施——真实类目数百条全链路 < 4 ms 无感知收益；Map 索引属结构性改动，万级高频场景再立项。口径与数据入 sku README「性能（万级组合表）」。

**交互长尾（coupon 叠加规则 / barrage 点赞与屏蔽词 / drag 吸附，全部向后兼容：未启用新属性时渲染与行为不变）**

- **oas-coupon 多选叠加规则**：`max-select`（已选张数上限，到达上限后勾选不生效——勾选态回滚 + 已选集合不变 + 派发新增事件 `oas-select-invalid`（`{ reason: 'max-select', limit, code, codes, coupons }`）；触发按钮显示 `已选 n/m 张`）+ **互斥组**（列表条目 `exclusiveGroup` 标记：选中同组另一张自动取消前一张，被取消的 code 随 `oas-select` 的 `removed` 字段回传）+ 两条规则叠加按**换选后净张数**判定（同组换选不额外占名额）。单选模式忽略两者（天然互斥）。单测 +7；zh/en 文档补「多选叠加规则」段与 demo。
- **oas-barrage 弹幕交互**：`likeable` per-item 点赞（心形控件、切换点赞态、派发 `oas-like` `{ text, key, color, liked, count }`；点赞态按 `key`/文本跨条目生命周期记忆，`isLiked()` / `likeCount()` 供宿主回显；运行时开关对在场条目增量补/撤控件）+ `banned-words` 屏蔽词（逗号分隔或 JSON 数组、大小写不敏感，命中条目不入队不渲染，`add`/`addBatch`/`items` 三通道同一判据）。无障碍：装饰态点赞控件 `aria-hidden` 且不可聚焦（鼠标可点、读屏不可达）；`accessible` 下升级为键盘可达的 `role="button"`（`aria-pressed` + i18n 可访问名），且条目本身不再叠 button 语义（避免嵌套交互控件）。barrage 首次接入 data 族 i18n 切片。单测 +10；zh/en 文档补「点赞与屏蔽词」段与 demo。
- **oas-drag 吸附**：`snap` 网格吸附（正整数网格尺寸，字面量 `grid` = 8px）、`snap-targets` 吸附点 JSON（`[{ x, y }]`，`snap-threshold` 默认 12px 阈值内精确吸附）、拖拽中接近吸附点显示提示环（`part="snap-hint"`，纯视觉不参与命中）。吸附只作用于指针落点（含惯性滑行收尾），键盘微调与 `position` 写入保持精确；`axis` 约束仍然生效；非法值一次性 devWarn 并关闭吸附。单测 +7；zh/en 文档补「吸附」段与 demo。
- **测试长尾核对**：`qa-regression/drag.spec.ts` 真实鼠标拖拽`oas-drag-start` 断言（阈值内不派发 / 越阈值恰好一次）与`time-select.spec.ts` RTL 模式组方向键镜像 e2e 均已在既有用例存在，本批核对通过（无需新增）。
- **登记**：i18n 新增 3 键（`coupon.selectedCountLimit` / `barrage.like` / `barrage.unlike`）× 16 语言 + 切片重生成；api 语料补齐 12 条（新属性 / 事件 / property）；`api:scan` + `api:gen`、`stats:gen`、`llms:gen` 产物同步。

**oas-questionnaire 评分汇总（向后兼容：未写 `score-rules` 时无事件、`score` 恒 0）**

- **`score-rules` 规则列表**：`[{ when, score }]`，条件成立即累加分值。**只提供这一种形态**——「字段 → 每选项分值」映射等价于若干条 `{ when: "{字段} == \"选项\"", score: n }`，不另设语法（两种形态择一后冻结并写入文档）。表达式复用受限表达式轨，读取跨步全量答案（含隐藏步）。
- **只读 property `score`**：读即按当前答案求和（永远最新），引擎只算不渲染——分数展示与题型组合由宿主决定（`oas-rate` / `oas-slider` / 选项组等既有件）。
- **事件 `oas-score`**：作答变化后派发，80 ms 防抖合并连续作答；分数未变不派发；规则变更静默（不派发，宿主改规则后自行读 property）。
- **容错**：非法规则（非对象 / `when` 非字符串 / `score` 非有限数值 / 表达式语法错）逐条跳过 + 一次性 devWarn，不连坐；求值抛错按条件不成立；浮点累加按 1e-6 归一（`0.1 + 0.2` 不出展示噪声）。
- 单测新增 11（引擎编译/求和 3 + 组件行为 8：只读即时求和 / 防抖派发 / 未变不派发 / 无规则零事件 / 非法规则 / reset 重算 / 规则变更静默 / 编译失败降级）；zh/en 文档补「评分汇总」段与 demo；`score-rules` attr、只读 property `score` 与 `oas-score` 事件进 API 表，无新增 i18n 键。

**oas-questionnaire 逻辑跳转谓词引擎（向后兼容：未写 `when` / `goto` 的问卷行为不变）**

- **步骤条件 `when`**：`steps` 条目可写表达式（复用 `oas-schema-form` 的受限表达式轨——同一 parser / 求值器，直接 import 不复制实现），条件不成立即自动隐藏该步：头部项、进度总数、导航、取值与校验统一按隐藏口径，`next()` 自动跳过。表达式读取跨步汇总答案（含隐藏步——面板常驻、值保留）；作答变化按依赖路径（`pathDependencyMatches` 同判据，含通配与数组重编号）定向重算，未命中依赖不触发整树同步。
- **跳转目标 `goto`**：前进时按条件跳转——`{ when, target }`（索引或步骤 key）或 `target` 简写（条件恒成立）；命中且切步成功（未被 `oas-before-change` 否决）后派发新增事件 `oas-goto`（`{ index, key?, from, target }`），仍走单步校验与可取消的 `oas-before-change`。目标步被条件隐藏时落到其后最近可见步。
- **正交与开关**：`hidden: true` 恒隐藏（宿主优先），`hidden: false` / 缺省才由 `when` 决定；`conditions="false"` 关闭引擎（只认宿主 `hidden`）。
- **容错与守卫**：表达式语法错 / 未知函数一次性 devWarn 并降级单条（`when` 不生效、`goto` 不跳转），不连坐其它步骤；值变化 → 条件 → 对齐 → `oas-change` 的同步级联 8 轮截断并告警（宿主在 `oas-change` 里回写 `current` / 答案形成回环时不死循环）。
- 单测新增 25（条件引擎纯函数 9 + 组件行为 16：显隐 / 自动跳过 / goto 三种书写面 / 依赖重算 / 与手动 `hidden` 正交 / 关闭引擎 / current 对齐 / 循环守卫 / 语法错降级 / goto 被 veto 不派发事件 / schema-form 契约元素驱动 / reset 重算）；zh/en 文档补「声明式条件与跳转」段与 demo；无新增 i18n 键，`conditions` attr 与 `oas-goto` 事件进 API 表。

**交易链路批：commerce 族新组件 ×3（购物车 / 订单卡片 / 商品卡片）**

- **oas-cart（购物车列表）**：`items` JSON 数组驱动（attribute / property 双通道），条目 = 勾选（行选择）+ 内建数量步进（低于 1 钳到 1、超过 `maxQuantity` 钳到上限，到顶加号自动禁用）+ 删除（`delete-mode="button|swipe|none"`，滑动档向行首拖出删除钮且钮始终在 Tab 序、聚焦自动露出）。全选联动（全选框 `indeterminate` 半选态）+ 选中合计（`disabled` 条目恒不选中、不计合计、不参与全选判定）+ 选中计数。`oas-change`（detail `items/total/selectedCount/allSelected/indeterminate`）在勾选 / 全选 / 改数量 / 删除后派发；`oas-remove` **cancelable**（删除前拦下接确认框）；`oas-item-click` 进详情。用户交互后组件回写 `items`（非受控开箱即用，受控宿主忽略回写即可）；空态走 `empty` 插槽（缺省 i18n 文案）；图片缺失 / 加载失败回落虚线占位；`currency` / `locale` / `precision` 透传内嵌 `oas-price`，合计按 `precision` 收敛。条目增删 / 删除形态切换才重建列表，勾选 / 数量走增量同步（保焦点与滚动）。
- **oas-order-card（订单卡片）**：`status-map` 声明式状态语义映射——`{ 键: { label, tone } }` 或字符串简写，`tone` 五档 default / primary / success / warning / danger（淡底 `color-mix` + `-text` 深档，双主题达 AA），未声明 `status` 原样显示、非法 `tone` 回落并告警一次。条目摘要（图 + 名 + 规格 ×数量，图片失败回落占位）+ 金额区（`payable` 实付 / `original` 划线原价 / `discount` 已优惠，三项全缺省则整体隐藏）+ `expandable` 折叠明细（`details` 插槽无内容不渲染按钮，`aria-expanded` + `aria-controls` 同步）+ `actions` 插槽按钮区；`oas-toggle` 在用户展开 / 收起后派发（宿主写 `expanded` 不派发）。
- **oas-product-card（商品卡片）**：图片（`image-ratio` 支持 `16:9` / `4/3` / 数字，缺省 1:1，非法回落 + 告警一次；加载失败回落虚线占位）+ 标题两行截断（完整文本保留在 DOM 与悬浮提示，兼作图片 alt）+ 价格（`price` 现价 / `original-price` 划线价，透传 `currency` / `locale` / `precision`）+ `tags` / `promo` / `actions` 三插槽（空插槽自动收起）+ `layout="vertical|horizontal"`（横向图固定 104px 宽在行首）。
- 三件统一复用 `<oas-price>` 做金额格式化；i18n 新增 `cart.*` / `orderCard.*` / `productCard.noImage` 共 16 键（16 语言全量同步，commerce 切片重新生成）；单测新增 46（cart 22 / order-card 14 / product-card 10）；zh/en 双语文档页 + 可交互 demo（含与 `oas-submit-bar` 的联动配方）+ 族注册（`families/commerce.ts` / 全量入口 / `ssr.ts` 类导出 / `NOT_SSR` 台账）。

**v2.6.9 追加批（大数组虚拟化 + 上传体验，全部向后兼容：缺省/未启用路径与现状逐字节等价）**

- **oas-form-list**：虚拟滚动 `virtual`（缺省关 = 现状逐字节等价）——千行级数组窗口化渲染：只挂载可视窗口 + `overscan`（上下各 5 行，可调）的阴影帧，滚动用上下 spacer 占位（总高不变、滚动条真实）；行高首渲染估高（`estimated-row-height`，缺省 56px 只是初值，实测自校准覆盖）→ 窗口内实测校准（实测同步校准预估，均匀模板一次测量即整表对齐）。**字段全部留在 light DOM 不窗口化**：主表收集/校验/提交、name 重编号、行操作（增删复制排序）、受控 `setRowCount` / `insertRowAt`、DSD 水合语义完全不变，未 slot 的行 wrapper 不渲染、零布局成本。视口高度 `viewport-height` 属性在场时同步写进容器内联 `max-height`（盒高与窗口计算同源，滚动到底尾部行可达；移除属性回落 CSS 缺省 320px，CSS `--oas-form-list-viewport-height` 覆盖），窗口计算取容器实际 `clientHeight`。行间距（缺省主题 8px）计入高度节距，虚拟内容总高与全量渲染一致（Spacer 侧去除末行悬挂 gap）；虚拟态「添加行」自动把新行滚入视口并聚焦首字段（新行在窗口外也有可见反馈）。高度模型无条件随行操作同步（插入/删除按下标平移实测高、移动交换实测高），`virtual` 运行时开关不错位；读屏逐行遍历只覆盖当前窗口行（虚拟化通用取舍，总量由 `rowCount` 与 `aria-live` 播报承担，文档写明）；DSD 水合语义不变——快照为按估高折算的顶部窗口初始形态（与客户端渲染结构等价，单测锁定）。单测 +16（窗口裁剪/滚动校准/行操作虚拟态可用/关闭零漂移/内联视口高同步与清除/focusAction 窗口外静默跳过/添加行滚入聚焦/1000 行渲染节点数冒烟）+ 纯逻辑内核 `form/shared/virtual-rows` 独立单测 26（含 gap 节距语义）+ qa-regression 真实浏览器回归 4 条（内联盒高与尾部可达/虚拟总高≈全量±4px/双端添加行滚入聚焦）；zh/en 文档补「虚拟滚动」段与 300 行填充 demo。
- **oas-array-table**：虚拟滚动 `virtual`（缺省关 = 现状逐字节等价）——行操作按钮在 light DOM 行上，因此只窗口化 `.rows` 内的 slot 帧；`.rows` 变滚动视口、表头留在滚动区外（天然粘头）；`aria-rowcount` 始终报总量（行数快照不窗口化）；受控/校验/name 重编号/行操作/跨行粘贴语义不变。`overscan` / `viewport-height` / `estimated-row-height`（缺省 64px 只是初值）与 form-list 同一套语义（视口属性同步内联 `max-height`、窗口取实际盒高；CSS `--oas-array-table-viewport-height` 覆盖）；虚拟态「添加行」自动滚入视口并聚焦首字段；虚拟骨架只清行帧/自身结构，默认 `<slot>` 常驻不清（宿主默认插槽内容不丢）。单测 +15（含 1000 行渲染节点数冒烟、aria-rowcount 总量、虚拟态行操作/粘贴路径、内联视口高、添加行滚入聚焦、默认 slot 保留）；zh/en 文档补「虚拟滚动」要点与独立用法 300 行填充 demo。
- **oas-image-picker**：`compress` 选图自动压缩（缺省关 = 现状逐字节等价）——空串开缺省档（quality 0.8 / max-dimension 4096）、JSON 覆盖档位、非法 devWarn 一次按关闭处理；JPEG/WebP 按档重编码、PNG 保留透明（无缩放时保留原文件不重编）、GIF/SVG 不动。EXIF 方向口径：现代浏览器解码 `<img>` 已按 EXIF 正立渲染（手机竖拍照片不会躺倒），压缩只做等比缩放、不做二次转正；重编码输出正立图（不携带方向标记），源文件 EXIF Orientation 以元信息进 `compressed[].orientation`；并发两次选入按最新列表重算余量截断，终态不越过 `max`（exceed-limit 按落地实际插入量核对）。解码失败/canvas 不可用优雅降级保留原文件。压缩仅作用于**用户新选入**的文件（受控 `files` property 写入不压缩——宿主给的即最终值）；开启期间 `oas-change` detail 附 `compressed` 元信息数组（与 `files` 对齐：`{ originalWidth, originalHeight, width, height, orientation, quality }` 原尺寸→压缩后尺寸，未处理位 null）。纯逻辑模块 `image-process`（EXIF 解析双端序 / compress 属性解析）独立单测 + 组件集成单测（关闭零漂移/降级路径/非法配置/并发余量/对齐/撞名守卫）；qa-regression 真实浏览器 EXIF e2e：8 方向 JPEG 夹具（canvas 八色格 + 手工 APP1）逐方向断言压缩输出像素正立与元信息尺寸；zh/en 文档补「自动压缩与 EXIF 方向」段与元信息 demo。
- **oas-image-cropper**：触控板细粒度缩放（修复跳变）——舞台内滚轮按 `deltaMode` 分档：像素模式（触控板两指 / Chrome 鼠标滚轮）按位移连续缩放（每 100px 位移一个 25% 步进、单事件钳制 ±50%，经典滚轮一格约 100px：deltaY=100 平台恰好一整步、deltaY=120 平台一格 ≈30%）；行 / 页模式（Firefox）保留整步进；`Ctrl`/`⌘` + 滚轮依旧不接管（浏览器页面缩放优先）。光标锚点与 `oas-change` 派发语义不变。单测 +6；zh/en 文档更新滚轮缩放说明（步进与钳制口径按实现对齐）。
- **oas-number-keyboard**：删除键长按连删（缺省开）——按住 400ms 起连删、间隔 300ms 起每次递减 50ms、150ms 触底；`pointerup` / 移出按键 / `pointercancel` 停止；**长按只认主键**（右键/中键按下不启动连删）；连删与单击互不串扰（长按释放后的收尾 click 不多删一次；移出/取消结束的手势不影响后续单击）；删除键 contextmenu 阻止（长按弹菜单会打断连删），其余按键不受影响；物理键盘 `Backspace` 行为不变（连删随系统按键重复自然发生）。`no-repeat-delete` 属性关闭（严格单发场景，如逐格验证的验证码框）。断开重连后再断开时连删清理重新注册（cleanup 注册表随断开清空，悬挂计时不再自续）。单测 +12；zh/en 文档补「长按连删」段（缺省开口径：触屏删除的通用增强，README/docs 论证）。

**新组件能力补强批（15 条既有组件小增量，全部向后兼容：缺省/未启用路径与现状逐字节等价）**

- **oas-submit-bar**：底部安全区（栏体底部内边距走 `max(间距, env(safe-area-inset-bottom))`，刘海屏/手势条自动避让）+ fixed 场景占位文档配方（宿主自加 `padding-bottom`，高度用 `--oas-submit-bar-height` token 对齐；sticky 布局本就占流无需占位）+ `tip` / `tip-icon` 提示行（运费/发票高频位；图标走注册表查表，未注册告警一次并跳过图标、文案照常可读）。单测 +5；zh/en 文档补「提示行」「安全区与占位」段与 demo。
- **oas-goods-action**：`actions[].loading`（禁用点击 + `aria-busy` + spinner，与 `disabled` 正交可并存）+ `actions[].type` 视觉档位（default/primary/success/warning/danger，缺省按 `primary` 标志、未写 type 渲染与现状等价；显式 type 时 primary 标志让位——`type:"default"` + `primary:true` 不再翻转成主色实底；success/warning 实底压深 `color-mix` 80% + `--oas-color-text-on-success/-warning` 专用文字 token 达 AA）+ `items[].color` 自定义色（预设名走 `--oas-preset-<name>-text` token 安全档，其余按宿主声明透传；上色后 base/hover/按下态钉在该色）。单测 +4；zh/en 文档补「主按钮 loading / 视觉档位」「自定义图标色」段与 demo。
- **oas-address**：列表行编辑钮（`oas-edit { id, item }`，宿主据此进编辑模式）+ `show-delete` / `oas-delete { id, item }`（确认弹层归宿主 `oas-popconfirm` 组合，README 写配方）+ `saving` / `deleting` 忙态（保存钮/删除钮禁用 + `aria-busy` + spinner，与 disabled 正交；运行时切换走增量同步不重建列表——保焦点与滚动）+ `validator` function property（`(key, value) => 错误串`，失败并入 `oas-invalid` 与字段标记；抛错 devWarn 一次不锁死表单）+ `value-format="name|code"`（缺省 name 与现状等价；code 档提交与 change 输出 `regions` 的区划编码、回填按 code 匹配）。卡结构微调：操作钮独立出 label（不误触选中）。单测 +6；zh/en 文档补「行编辑与删除」「忙态」「validator」「value-format」段与 demo。
- **oas-coupon**：可用/不可用分组标题（空组不渲染）+ `show-count` 计数胶囊 + 「不使用优惠券」出口（`oas-clear` + 空选 `oas-select` 成对派发后关闭）+ `multiple` 多选（checkbox + 数组 detail `{ codes, coupons }`、弹层不自动关、触发按钮显示已选张数；缺省单选不变）。列表按签名重建、仅勾选态原位同步（多选连续点击不丢节点）。**结构变化**：列表容器带 role 语义——单选 `role="radiogroup"` / 多选 `role="group"`，可用/不可用分组各为 `group-head` + `group-body` 子树（覆写 `::part(list)` 布局时须知）。**类型拓宽**：空选（「不使用优惠券」出口）时 `CouponSelectDetail.coupon` 为 `null` / `coupons` 为空数组——消费方判空后再取面额。i18n +4 键 ×16 语言；单测新增 8；zh/en 文档补「分组计数出口」「多选」段与 demo。
- **oas-number-keyboard**：`extra-key` 附加键（数字区底行 0 键右侧、栅格第 3 列，身份证 X 键等；单字符或 JSON 数组，最多 2 个超出截断告警；0 键自动收窄让位；附加字符并入物理键盘白名单）。单测新增 7；zh/en 文档补「附加键」段与 demo。
- **oas-barrage**：`items` 声明式数据（JSON 数组，语义对齐 `addBatch`——属性变化只追加新条目按身份去重；同名 property 通道赋数组自动反射）+ `auto-play` 循环（只循环声明数据，`clear()` 不清声明源）。单测新增 7；zh/en 文档补「声明式数据与循环」段与 demo。
- **oas-share-sheet**：`description` 标题描述 + `channels[].description` 渠道描述（均缺省不渲染；detail.channel 完整回传）。单测新增 3；zh/en 文档补「标题描述」「渠道描述」段与 demo。
- **oas-rolling-text**：`direction`（up/down 恒向翻滚，缺省最短路径不变）+ `stop-order` 逐位停（列间 stagger = 时长 × 12%）+ `start()` / `reset()` 手动控制（重播完整翻滚 / 无过渡静态呈现）。单测新增 8；zh/en 文档补「方向与逐位停」「手动控制」段与 demo。
- **oas-pin-input**：`info` / `error-info` 语义说明栏（统一 message 槽，错误优先；`aria-describedby` 关联各格 + `aria-live="polite"` 活区；message 锚点 id 带实例 uid 前缀，同页多实例不串）。单测新增 5；zh/en 文档补「语义说明栏」段与 demo。
- i18n 合计 +6 键（16 语言全量同步）；全批单测新增 55（增量批 53 + review 修复批 2）；zh/en 文档全部新属性带 demo 块；api 语料与 demo-coverage 探针同步。

**review 修复批（本批实现内缺陷修正，随批收口）**

- **coupon 选中态视觉回归修复**：勾选同步 `data-selected` 由 `toggleAttribute`（写空串）改为按值写 `'true'`——修复前 CSS `[data-selected='true']` 不命中，单选重开无选中态、多选勾选零反馈。
- **goods-action / address 按钮 spinner 几何修复**：按钮容器改 inline-flex——此前非 flex 容器里 inline spinner 的 1em 尺寸失效，loading 态渲染成 4px 竖线。
- **submit-bar 栏体高度回归修复**：min-height 从 `.row` 归位 `.bar`（column 布局后整栏高度曾失控到 65px，现回到 ≈57px）。
- **goods-action success / warning 实底压深**：`color-mix` 80% + `--oas-color-text-on-success/-warning` 专用文字 token（修复前对比度 3.30 / 3.19 不达 WCAG AA）。
- **address 运行时切 `deleting` 不再重建列表**：忙态增量同步（保焦点/滚动）；重建路径也按属性直接生成忙态。
- **goods-action 显式 `type` 时 `primary` 标志让位**：`type:'default'` + `primary:true` 不再翻转成主色实底。
- **submit-bar 撤销 `placeholder` 属性**：占位块与栏体同属 host，fixed 下不占文档流反而撑高栏体——占位改文档配方（宿主 `padding-bottom` + `--oas-submit-bar-height` 对齐）。
- **coupon 空选 detail 类型拓宽落地**：`CouponSelectDetail.coupon` 可为 `null`（zh/en demo 处理器已加守卫）。
- **pin-input message 锚点 id 带实例 uid 前缀**：同页多实例 `aria-describedby` 不串。
- **number-keyboard 附加键措辞对齐实际栅格**（底行 0 键右侧、第 3 列，非功能键列）。
- **弱断言收敛 6 处**：取 part 断 part / classList 自证 / start() 无区分度 → 值与结构真断言。
- **qa-regression 新增**：coupon 选中态属性值与边框色、goods-action/address spinner 真实几何与 success/warning 对比度、submit-bar 栏体高度与占位撤除、address 运行时切 deleting 几何与身份不变。

**review 修复批二轮（复审批实测收尾）**

- **goods-action warning 实底与 hover 对比度复校**：warning 基线压深档 80% → 78%（light 白字对比 4.44 → 4.60）；hover 混色原 85% 朝提亮方向误走（对比跌回 ≈4.1）——success/warning hover 统一改压深档 76% / 74%（4.90 / 4.93），base 与 hover 双达 WCAG AA。
- **goods-action 极窄宿主按钮内容兜底**：`.button` 恢复 `overflow: hidden`——≤90px 宿主双 loading 按钮下不可收缩的 spinner 会画出按钮边框；长文本省略仍由 `.button-text` 承担不回退。
- **submit-bar fixed 占位配方定数校准**：fallback 48px 为 min-height token 下限，实测渲染 ≈57px（上下内边距 16 + 主行 40 + 上边框 1）——zh/en 配方与注释按实测改写，并注单行 tip ≈27.5px（换行更高）。
- **复核断言口径修正**：spinner 几何改 `offsetWidth/offsetHeight`（`boundingBox()` 是 rotate 动画的 AABB，恒方形膨胀，坏态竖线在特定相位可伪装通过）；对比度解析补 `color(srgb …)` 分量分支（0–1 浮点 ×255——此前被当 0–255 算出 20.9 恒真）并逐通道锚定压深档理论值，hover 态纳入断言。

**schema-form V2 批 1：数组体系**

- **oas-array-table（form 族，行内编辑表格容器）**：对象数组用 `uiSchema.widget: 'array-table'` 渲染成行内编辑表格——**行模板仍由 schema-form 渲染**（每个单元格是一个 `form-item`，`data-schema-key` / 行内字段名 / 行容器 `[data-oas-form-list-item]` 契约齐全），表格只多做 ARIA 表格语义（`role="table"` / `columnheader` / `row` / `cell`）+ CSS grid 二维布局 + 表头 + 行操作列（增 / 删 / 复制 / 上移 / 下移，可访问名走 i18n 且可用 `*-text` 覆盖）。列定义来自 `items.properties` 声明顺序 + 列级注解 `width`（数字 px / 字符串轨道）/ `align` / `hidden`（隐藏视觉但保留单元格与值）；`hidden` 列同列头一起不占轨道；零行时隐藏表头显示表体空态。行 wrapper 与单元格在 light DOM（主表只收集 light DOM），几何以行内样式承载（shadow 样式够不到 light DOM，表头与行用同一份轨道串保证对齐）；不使用原生 `<table>`（slot 产不出 `td`）。name 重编号与 form-list 共用同一实现（`form/shared/list-row-ops`）。
- **行操作契约（两种容器同源）**：复制 = 内核 `getValues()` 行子树深拷贝插到下一行（`upload` 跳过——文件体不可序列化）；上移 / 下移 = 相邻行值交换（DOM 顺序不动）；值读写走内核通道 `readFormControlValue` / `writeFormControlValue`（未注册 writer 的 tag 回落 `value` 属性，否则写入静默丢失）；操作后按行位置重聚焦（边界处该按钮已禁用则退到反向按钮，焦点不丢）+ `aria-live="polite"` 播报；`oas-form-list` 行尾补 复制 / 上移 / 下移 三钮（`part="duplicate" / "move-up" / "move-down"`），数组行操作不再只有删除。事件保留 `oas-add` / `oas-remove`（`{ index }`），新增 `oas-duplicate` / `oas-move`（`{ from, to }`）——**不引入 `oas-change` 的 `op` 字段**（已发布契约不变）。
- **行操作值同步与错误清理**：行操作改值但不派发 `oas-values-change`；schema-form 在 `oas-add/remove/duplicate/move` 里重索引 / 重挂规则 / 清「数组级 + 该数组字段级」错误视觉（重编号后旧 name 的红字不再错位）/ 刷新脏态与联动效果，受控模式下并把内核当前值当作新的 `appliedValues` 基线（宿主随后写同值不会把行操作结果冲掉）。
- **`min` 一物二用拆分（缺陷修复）**：`oas-form-list` 新增 `rows`（初始渲染行数），`min` / `max` 恢复为删行下界 / 增行上界（未提供 `rows` 时 `min` 兼作初始行数，既有用法不变）；schema-form 改为按数组长度下发 `rows`，不再下发 `min`——「初始 1 行的唯一行删不掉」消失，`minItems` 违规由数组级校验报错。`rows` 缺省为 0 行（独立使用时行为不变）。
- **结构重建行数快照**：`schema` / `uiSchema` 变化触发的重建，按重建前 DOM 行数恢复（超出初始长度的行空值填充，快照在 rebuild 内局部捕获，不建常驻 map）；`initialValues` 改写与受控 `values` 写入触发的重建忽略快照，`reset()` 走 bypass（行数回初始长度）。
- **受控缩容同批修**：受控 `values` 变短时按值长度收敛行数（旧行为只增不减，宿主删行会留空行）；容器新增 `setRowCount(count)` / `insertRowAt(index)` / 只读 `rowCount`。
- **断开重连缺陷修复（oas-form-list / oas-array-table）**：重连不再清空行记录（行 wrapper 留在 light DOM），否则会按初始行数再建一遍导致行数翻倍；重连补挂模板观察器，交互与「晚注入模板」恢复。
- **内核增量（向后兼容）**：`oas-form` 导出 `readFormControlValue(element)`——与 `collectFields` 同一条读值通道（复合控件的值不在 `value` 属性上），供行容器做值搬运。
- i18n `schemaForm.*` 新增 11 键（16 语言 × 全量）；单测新增 40（array-table 16 / form-list 7 / schema-form 数组体系 14 / 编译层 3）；zh/en 文档新增「行内编辑表格」段与 demo，form 页 form-list 说明同步行数拆分与行操作。

**schema-form V2 批 2：数据流**

- **值变换双钩子 `convert` / `transform`（独立注册表）**：`registerSchemaConverter(name, fn)` / `registerSchemaTransformer(name, fn)`，签名 `(value, fieldPath, wholeValues) => value`；**入向 convert** 只作用于 `initialValues` 回填与受控 `values` / `setValues()` 写入（键入交互 / 快照回填 / schema `default` 不经过，空串不调用，钩子抛错或未注册 → devWarn + 恒等回落）；**出向 transform** 由组件监听内核 `oas-submit` / `oas-validate-fail` / `oas-values-change` **就地改写 `detail.values` / `detail.value`**（不停冒泡、`target` 不变），并作用于公开 `getValues()`；内部脏态 / 快照 / 受控写基线一律走内核原始值（出向变换不影响「改没改」判定）。注册表与表达式函数库**分立**（表达式不能调用值变换，也避免命名撞车）；只对叶子字段生效（容器节点声明告警忽略，数组行用 `users[].price` 通配）。
- **表达式宿主优先（修正）**：宿主函数与内置同名时**宿主实现生效 + devWarn 一次**（此前内置优先、宿主被静默遮蔽）。
- **表达式函数库 10 新增（合计 20）**：文本 `join(arr, sep)` / `split(s, sep)`（空串 → 空数组）/ `substring(s, start, end?)`（负数按 0 截断）/ `replace(s, from, to)`（替换全部字面量，空匹配串按无操作）/ `trim(s)`；数学 `round(n, digits?)`（digits 截断到 0-10）/ `abs` / `floor` / `ceil`（非数值得 `NaN`，与算术同口径）；日期 `formatDate(ts, fmt?)`（冻结 token `yyyy MM dd HH mm ss`、本地时区、未知 token 原样输出 + devWarn 一次、非法输入得 `null`）/ `dateAdd(ts, n, unit)`（单位冻结 `day / hour / minute`，未知单位原值返回）。**不做 `now()`**。每个函数带签名与边界单测。
- **异步选项窄面 `options.source` / `options.sourceDeps`**：`registerSchemaOptionSource(name, (values, path) => Promise<Option[]>)`；依赖值变化自动重载（未变化不重复请求）；三通道优先级 `enum/const` > `options.options` > `options.source`（并存 devWarn 一次）；竞态按字段路径 seq 守卫 + 重建期间同名/同路径/同依赖值去重 + 卸载/重连丢弃（代次 + `isConnected`）；`reloadOptions(path?)` 手动刷新（强制新请求）；失败态 = 控件下方状态块（错误文案 + `part="options-retry"` 重试按钮，i18n），空结果 = 空态文案；声明 source 且默认映射为纯文本输入时自动改用 `oas-select`；SSR 首帧无选项按空态渲染（无骨架，文档写明）。
- **`oas-radio-group` / `oas-checkbox-group` 新增 `loading` 布尔属性（向后兼容增量）**：选项区 spinner + `aria-busy`，无选项时显示空态文案；`oas-select` 沿用既有 `loading`（schema-form 注入 `loading-text` i18n 文案）。
- **表达式预算档重实测**：新增 10 函数 + devWarn 通道后 `form/schema-form/expr` 链实测 gzip 4.11 KB（前档 3.4 KB / 实测 2.90 KB），按实测上浮重定档 4.6 KB（详见 `docs/perf-baseline.md` §4 与 `scripts/perf/size.mjs` basis）。
- i18n `schemaForm.*` 新增 5 键（options 加载 / 失败 / 失败提示 / 重试 / 空态，16 语言）；单测新增 26（值变换与数据流 19 / 表达式函数 7 组）；zh/en 文档新增「值变换」「异步选项」段与 demo，表达式函数清单更新为 20。

**schema-form V2 批 4：增强（值联动 / 异步换算 / 表格交互）**

- **值联动 `fulfill.value` 转正**：`reactions[].fulfill.value` 接受表达式字符串（与 `when` 同一编译器与依赖图）或数字 / 布尔 / `null` 字面量；条件成立时写入 `target` 字段（数组行通配逐行写入），`otherwise.value` 提供回落值（缺省则保持当前值）。写入值参与 8 轮定点迭代（不收敛告警保留最后一轮），并驱动下游联动重算（与清值传播同一套二次传播）；只写可见目标——`visible:false` 的隐藏 / 卸载语义优先；数组行内字段隐藏时保留键位不写值。V1 的「保留键」devWarn 占位移除。
- **异步 convert（Promise 返回值）**：`convert` 可返回 Promise（汇率之类异步换算）——落地前字段保持宿主原值（**陈旧窗口**已在 zh/en 文档标注），按路径序号守卫丢弃晚到结果，用户编辑优先于在途换算，结构重建整批作废（代次），失败只 devWarn 并保留宿主值；空串不触发语义不变；`transform` 仍只支持同步（异步返回按恒等处理并告警一次）。
- **array-table 列宽拖拽**：列头右侧分隔线指针拖拽调宽（`role="separator"` 手柄，键盘 `←` / `→` 8px、`Shift` 24px、`Home` 回初始宽）；`ui:width` 数值只作初始宽，运行时宽度是**内存展示态**（不序列化、不改 `columns` 属性），表头与行使用同一份轨道串保持对齐。
- **array-table 列顺序重排**：列头拖拽重排（目标列显示插入位提示）；`uiSchema` / `items.properties` 顺序仍是权威，字段名 / 值 / 校验全部不动（单元格以显式 `grid-column` 落位，DOM 顺序不变）。
- **array-table 跨行粘贴 TSV**：表格区粘贴 `\t` / 换行分隔的多行多列文本，从当前单元格向右下填充，行不足自动补行；超过 `maxItems` 截断 + `aria-live` 提示 + 开发期告警（每实例一次）；隐藏列不参与，单值粘贴不接管；值走控件既有写入通道（类型不符由校验链承接）；派发 `oas-paste`（`detail: { startRow, startColumn, rows, columns, truncated }`），schema-form 在同轮刷新脏态 / 联动 / 受控写基线。`maxItems` 同批下发到数组容器（新增 / 复制 / 粘贴共用同一上限）。
- **`dateAdd` 新增 `month` 单位**：月加减按本地日期数学，**月末钳制**（1-31 加 1 月 → 2-28，闰年 2-29；负向同样生效），时分秒保留；未知单位告警文案同步。
- **array-table ↔ form-list 切换不丢数据**：行数快照 + 值快照组合保障，双向切换（含用户编辑过的行）显式测试覆盖。
- i18n `schemaForm.*` 新增 5 键（列宽 / 列序 / 列序播报 / 粘贴播报 / 粘贴截断，16 语言）；单测新增 33（表格交互 10 / 值联动与异步换算 17 / 编译层 6）；zh/en 文档新增列宽 / 列序 / 粘贴 / 值联动 / 异步换算说明与 demo。

**组件完善批：层叠协议与重连计时**

- **oas-coupon 层叠协议**：券列表弹层接入共享 `overlay-stack`——打开即持 body 滚动锁（跨组件引用计数，最后一个浮层关闭时精确恢复宿主 inline 原值）+ 压入 Esc 层栈（后进先出），关闭 / 断开连接时释放，打开态重连重新持锁；**移除组件自建的面板 Esc 处理**（此前弹层与 modal 同开时一次 Esc 会连带关闭多层），Tab 焦点陷阱保留。单测新增 6（滚动锁与恢复、层栈 LIFO 不连坐、退栈无幽灵层、断开重连持锁对称、卡片形态写 `open` 不弹空对话框、Tab 循环）；qa-regression 新增 2（与 `oas-modal` 同开关闭顺序 + 引用计数锁、打开态摘挂重连后 Esc 可关）；zh/en 文档补层叠协议说明。
- **oas-barrage 重连计时**：断开重连（`onReconnect`）按各条剩余时间（`endAt - now`，暂停中取暂停快照）epoch 重算——CSS 动画以负向 `animation-delay` 定位到已流逝进度（先置 `animation-name: none` 强制重排再恢复），JS 离场计时按同一剩余时间重挂，**不整体清空在场弹幕**；断开期间已超时的条目重连时立即退场并放行排队项。同时修断开重连的清理面：`ResizeObserver` 与 `onCleanup` 在重连时重新注册（此前二次断开起计时器泄漏、尺寸观察永久丢失）。单测新增 6（动画进度定位、离场计时对齐、超时条目立即退场、暂停中断连保持进度、二次断开清理、观察器重挂）；qa-regression 新增 1（真实浏览器摘挂后动画继续前进、不清空、按原定时刻离场）；zh/en 文档补「断开重连」段。

**测试长尾（批 5）**

- **a11y 基线生成器断言重构**：`a11y.spec.ts` 的页数硬编码（历史 219/221 与实测 233 脱节，导致官方 `CONTRAST_BASELINE=update` 最后一步必红）改为**数据驱动的结构断言**——基线记录生成时的 `scannedPages` 快照，`pages ∪ zeroPages`（有计数条目 / 两项全零的零基线页）必须与快照一一对账：快照漏登记、条目落在快照外、同一页两处登记、条目数超过「当前扫描页数 × 2 主题」均判红，全程不写任何实测页数常数；快照页已从 docs 删除/改名时判红要求重生成，而 docs 新增页按零基线自动参与门禁（不强制重跑基线）。`totals` 五项单值 + skipped 双环境仍须等于逐页求和，逐页 skipped/ratio 上限 ratchet 不变。基线同批按 `CONTRAST_BASELINE=update --workers=1` 重生成（补 `zeroPages` / `scannedPages`）。
- **a11y 基线 Linux 标定补记（CI 满载实测）**：`product-detail` 四条目（zh/en × light/dark，电商批新增配方页）的 skipped ci 列 12→20——该页基线此前无 Linux 实测（ci=local=12），CI Linux runner 实测无法评分 15~16（en dark 在两次满载实测间 15→16 摆动，±1 跨越「ci + 3」容差线；light 同样在满载实测中实发）；按既有「ci = CI 实测 + 4」政策对整页统一标定，`totals.skipped.ci` 同步 +32（4566→4598），基线 note 记来源；其余 257 页的防绕闸强度不放松。
- **oas-popover 触发守卫时间窗初值修正**：`lastMousedownToggle` / `lastKeydownToggle` 初值 0 → `-MOUSE_SUPPRESS_MS`——click 处理器以 `performance.now() - 初值 < 350ms` 判定吞没合成 click，初值 0 使时间轴前 350ms 内的真实点击被误吞（vitest threads 池 worker 各自起时间轴，测试文件排位靠前即复现；CI 三轮 vitest 间歇红与本机 affinity 复现同源）。真实场景（页面运行 350ms 后才有点击）行为不变。
- **vitest 双慢机稳健化**：array-table virtual 大表挂载用例补显式 20s 超时（200 行 ×2 挂载在 2 核饥饿下超 5s 默认值，CI 实发）；popover contextmenu 能力测试的「单微任务 flush 即落定」假设改为谓词轮询（`vi.waitFor` 3s——开路径经 `openTimer` setTimeout 宏任务，微任务 flush 不跨宏任务边界）。
- **drag 真实拖拽 `oas-drag-start` 断言**：qa-regression 补真实鼠标路径——阈值内（2px）点击不派发、越过 4px 的真实拖拽恰好派发一次且 `detail` 为起点坐标 + `source: 'pointer'`。
- **time-select RTL 键盘镜像 e2e**：`dir=rtl` 下模式组方向键切换、焦点落位到新选中的模式钮，roving tab stop 保持唯一，并断言宿主 `data-rtl` 标记；**方向镜像的区分性断言落在 4 天日期组**——第 2 个可用日期起步时 RTL `ArrowRight` 后退到第 1 个、恢复 LTR（重新从第 1 个可用日期起步）后同键前进到第 2 个（模式组只有 2 项且默认回绕，左右键终态同为另一个模式，单看终态无法证明镜像）。

**组件级转正（批 6）**

- **coupon `z-index` 属性通道**：对齐 modal / drawer——数值叠加在 `--oas-z-index-base` 之上，缺省 / 非法值回落 `--oas-z-modal` 层叠阶梯；浮层容器一处生效（遮罩同层）。单测覆盖缺省 / 显式 / 非法 / 移除四种形态。
- **行数快照 4 轮上限固化**：4 层嵌套数组（恰在上限）结构重建后各层行数与值完整保留；5 层嵌套固化当前行为（前 4 层 1 行、第 5 层 0 行，不抛错）；README 写明深度上限。
- **barrage 深层嵌套批量输入固化**：`addBatch` 收到 ≥4 层嵌套数组只做一层扫描、不递归、不抛错，后续合法条目照常入队。
- **barrage RTL 重连 e2e**：RTL 弹幕断开重连后仍用镜像关键帧、`data-rtl` 保持、负延迟续播（实测位移与「摘挂期间应走距离」一致），按原定时刻离场。
- **barrage reduced-motion 重连 e2e**：`prefers-reduced-motion: reduce` 下重连保留在场弹幕，动画时长恒为 20ms（不按舞台宽度重算）、负延迟落在 20ms 窗口内、暂停态保持，恢复后按剩余时间快速离场。
- **drag 惯性 e2e**：真实鼠标拖拽松手后继续前进（几何终值 > 松手位置）、`axis="x"` 下纵向零漂移、终值不越过舞台边界、衰减停稳后位置不再漂移且不回弹。

**组件完善批 3（5 件交互增强）**

- **oas-image-cropper 图片平移**：激活此前未生效的 `offset`——在裁剪框外的舞台区域按住拖动可平移图片取景（框内拖动仍是移动裁剪框，按目标区分），舞台内滚轮按 10% 步进缩放且**以光标为锚点**（`Ctrl`/`⌘`+滚轮为浏览器页面缩放，不接管），`Alt`+方向键平移图片（`Shift` 加速 10px）；平移恒受「**图片覆盖裁剪框**」约束——覆盖区间在图片局部坐标推导（裁剪框四角反旋取交集），拖动 / 缩放 / 旋转出界自动钳回，`pointercancel` 回退到本次平移起点；`offset` 只读 property + `oas-change` / `oas-crop` 的 detail 携带 `offset`（导出 canvas 反算同一份位移，所见即所得）；`reset()` 归位位移。单测 +7（拖拽平移 / 裁剪框互斥 / 越界钳回与取消回退 / 光标锚点缩放 / 缩小与旋转后重钳 / Alt+方向键与 reset / 无图与禁用不接管）+ qa-regression 真实拖拽（裁剪框不动 + 图片矩形包住裁剪框）+ zh/en 文档与 demo。

- **oas-sku 弹层形态**：`layout="embedded|popup"`——同一份面板两种承载（面板节点在「内嵌容器」与 `oas-bottom-sheet` 默认 slot 之间搬移，选中态 / 焦点 / 数量输入随节点走，不重建不复制）；`layout` 缺省按视口自动（`matchMedia('(max-width: 480px)')` 越界即时重判，显式值不被视口覆盖，非法值告警回落 embedded）；开合走 bottom-sheet 协议——`open` 受控属性（宿主写入静默）、下滑 / 遮罩 / Esc 由承载件派发 `oas-close` 后组件自动收起、交互与命令式 `openOverlay()` / `closeOverlay()` 派发 `oas-open-change`（内嵌形态调用只告警一次，不产生幽灵 open 态）；打开即聚焦面板首个可聚焦控件、Tab 循环由 bottom-sheet 承载；内嵌形态承载件 `hidden`（空 dialog 不进读屏树）。单测 +7（缺省内嵌 / 面板搬移复用 / 开合协议 / 焦点 / 窄屏自动 + 显式优先 + 回宽屏 / 非法值 / 内嵌命令式告警 / 切换不丢选中）+ qa-regression 真实弹层（面板贴底可见、面板内选择联动、Esc 关闭回写）+ zh/en 文档与 demo。

**电商可捞件：oas-time-select（commerce 族）**

- **oas-time-select（配送时段选择）**：日期列（今日起 `days` 天，缺省 3）+ 时段网格（`slots` 通用时段，`slots-override` 按日期覆盖），「尽快送达（`mode="express"`，自动取首个可用时段）/ 预约配送（`mode="schedule"`）」两模式；不可选时段区分**休息**（`disabled`，置灰 + 「休息」标注）与**满约**（`full`，置灰 + 删除线 + 「已满约」标注），均带 `aria-disabled` 且点击不改值；值契约 `{ date, slot }` 的 property + attribute JSON 双通道，用户切换模式 / 日期 / 时段派发 `oas-change`；a11y：日期列 `role="tablist"` + `role="tab"`、时段网格 `role="radiogroup"` + `role="radio"`，两处各自 roving tabindex，方向键只在可用项之间移动（跳过休息 / 满约 / 不可配送日），Home / End 到首末可用项，RTL 镜像，网格可访问名称 = 分组标题 + 当前日期；日期文案 `Intl.DateTimeFormat` 感知 locale，今天 / 明天用相对文案；空时段集合渲染空态占位；i18n `timeSelect.*`（16 语言）+ 单测 19 + qa-regression e2e（真实点击选中态 / 休息满约视觉区分 / 键盘跳过不可选项）+ zh/en 文档与 demo。

**电商可捞件：oas-drag（overlay 族）**

- **oas-drag（自由拖拽浮块）**：把默认插槽内容包成可拖拽浮块——指针统一拖拽（鼠标 / 触屏 / 笔，`setPointerCapture`，位移 < 4px 视为点击、不吞子元素交互），`boundary` 边界钳制（缺省 `viewport` 或 CSS 选择器，未命中告警一次并回落视口），`axis="both|x|y"` 方向轴，`inertia` 松手滑行衰减（`prefers-reduced-motion: reduce` 下瞬停），`remember` + `storage-key` 位置记忆（`localStorage` 不可用 / 配额满时静默降级），`disabled` 关闭拖拽；`handle` 插槽提供时只有手柄区起拖（其余区域保持原交互，宿主不再抢 Tab 停靠点），整宿主形态下宿主本身是焦点停靠点（`tabindex="0"` + 方向键 1px / Shift+方向键 10px），`announce` 开启时位置经 `aria-live="polite"` 播报；值面 = `position` property（get+set，赋值钳制生效不派发事件）+ `reset()` 归位清记忆；事件 `oas-drag-start` / `oas-drag` / `oas-drag-end`（`detail: { x, y, source }`）；i18n `drag.*`（16 语言）+ 单测 20 + qa-regression e2e（真实鼠标拖拽 / 4px 点击阈值 / 手柄互斥 / 键盘微调与播报）+ zh/en 文档与 demo

**schema-form 配置通道（尾巴② + 尾巴①测试）**

- **oas-schema-form 题型控件通道打通**：`PROP_ALLOWLIST` 扩 `columns`（仅 `oas-matrix` 与已注册自定义 widget 接受，其余控件告警忽略）与 `options` 数据语义（数组 → JSON 透传给 rank 可排序项 / 自定义 widget；非数组按原语义跳过不告警）；`rows` 修正为双语义——数组按 JSON 透传（matrix 子问题），标量保持 textarea 行数语义（不再混用同一分支）；`oas-matrix` / `oas-rank` 回纳 `KNOWN_WIDGETS`（指定时不再告警回落），README 从「已知差距」移入能力清单；zh/en 文档新增「matrix / rank 纯 JSON 驱动」demo；单测新增数据通道 / 语义分流 / 非数组跳过三组断言。另补**尾巴①**：嵌套数组内 array-of-enum（`users.0.tags`）受控整写显式单测（换值整串写回、删除键清空、`setValues` 按路径整写、非受控初始值），防止受控值退化为下标路径而静默丢失。

**问卷填写端（form 族，2 件）**

- **oas-matrix（矩阵题）**：行 = 子问题、列 = 选项的矩阵选择——`rows` / `columns` 数据契约（JSON 属性 + 对象 property 双通道，字符串项按 `key=label` 收敛）；`mode="radio" | "checkbox"` 行内单选 / 多选，值契约 `{ rowKey: colKey }` / `{ rowKey: [colKey] }` 交互即回写属性；`required` + `required-scope="row" | "table"` 两档必答（行级每行必选 / 全表至少一行），`validate()` 未通过派发 `oas-invalid` 并显示可视错误，补满自动消失；行 / 列级与组级 `disabled`、组级 `readonly`（保留外观与已选，不响应交互）；a11y——每行 `fieldset` + `legend` 承载行标题，列头可见、输入以 `aria-labelledby` 关联行头 + 列头，radio 行 roving tabindex、方向键行内移动并选中（RTL 镜像）、Home/End 首末列，必答提示与错误经 `aria-describedby` 关联；空 rows / columns 显示占位。i18n `matrix.*` ×16；单测 21 + qa-regression e2e（真实点选 / 键盘 / 校验可见反馈）+ zh/en 文档 + API 表。
- **oas-rank（排序题）**：选项按名次选择——点击 / 键盘把选项加入排名序列（已选项显示名次徽标），已选项可上移 / 下移 / 取消（再点或移除按钮），操作全部是可见按钮、不依赖拖拽；值契约 = 按名次排序的 key 数组（部分排名即已选子集有序），`min-ranks` 下限校验（`validate()` 未达时派发 `oas-invalid` 并显示错误，补足自动消失）；`options` / `value` JSON 属性 + property 双通道；选项级 / 组级 `disabled` 与组级 `readonly`；a11y——原生 `button`、调整按钮可访问名带选项名、名次变化 `aria-live` 播报、徽标与间距全逻辑属性（RTL 自动镜像）、重建后焦点归还语义等价按钮；空 options 显示占位。i18n `rank.*` ×16；单测 18 + qa-regression e2e（真实点选 / 键盘 / 名次调整 / 下限校验）+ zh/en 文档 + API 表。
- 两组件均登记 `not-ssr` pending（README 论证），属性双通道进 `vue-prop-hijack` 契约表，`form` 族 CDN bundle / 全量入口 / api-manifest / llms / stats / SSR 矩阵同步。

**schema-form（form 族，JSON 声明式表单 V1a）**

- **oas-schema-form**：一份 `schema`（JSON Schema 子集：`type/format/enum/const/default/required/min-max-length/pattern/items/properties/if-then-else` + 本地 `$ref` 急切展开、循环报错）+ `uiSchema`（`widget/layout/options/reactions/keepValueOnHidden`，裸键）编译为渲染计划并挂载 form 族控件树——值管理与字段校验走 `oas-form` 内核（字段即内核 light DOM 子节点），错误注入 / 数组级校验 / 联动求值 / 编译由组件承载。默认 widget 映射（`string→input`、format→`input(type)/date-picker/time-picker`、`number/integer→input-number`、`boolean→switch`、`enum→select`、`array of enum→checkbox-group`、`object→分组`、`array of object→form-list`）+ `layout.span` 栅格 / `group` 分组 / `tabs` 标签页（`role=tablist` + 方向键 / Home / End）；`whenSchema` 单轨联动（`target` 多目标、`otherwise` 回静态值、依赖图定向刷新、8 轮定点守卫、`visible:false` 卸载且数组行内保键位、disabled 级联、required 同步 `aria-required`）；对象数组初始长度驱动建行、增删走 form-list 既有交互、嵌套数组逐层命名（`users.N.matrix.M.label`）、数组级校验注入数组路径并渲染 `part="array-error"`；自研迷你校验器（标准关键字 + format 清单 + i18n 文案）+ **只读类型投影归一**（`"42"` → 42 参与校验，提交值仍为字符串契约）；非受控 `initialValues` 与 schema `default` 兜底；空 schema / 非法 schema / 零字段 / 空数组均有占位；`onCleanup` 全清、断开重连无损；SSR 白名单登记（快照确定性与真水合）。与 `oas-questionnaire` 的 duck-typed 组合契约同步落地（步骤内容可内嵌 schema-form，纯 JSON 驱动整份问卷）。i18n `schemaForm.*` ×16；单测 92（编译层纯函数 63 + 组件 29）+ qa-regression e2e + zh/en 文档 + API 表。
- **oas-form / oas-form-item 内核增量（向后兼容）**：`oas-form.setErrors(list)` / `clearErrors(paths?)`——路径经 `parseNamePath` 归一为点号规范键，注入错误优先于规则错误直到字段值再次变化，数组路径错误同通道注入并进入 `oas-validate-fail` 载荷；`oas-form-item.setError(message, severity?)` 双态——error 走 `role=alert` 且独占显示，warning 走 `role=status`（polite）+ `--oas-color-warning-text`、不置 `aria-invalid`、不阻断校验/提交。内核 `FORM_CONTROLS` 补 `oas-checkbox-group` / `oas-time-picker`（值收集补漏）；主题 high-contrast 档补 `--oas-color-warning-text`；`oas-form-list` 新增可选 `add-text` / `remove-text`（增删钮可访问名，缺省行为不变）。
- **oas-questionnaire**：步骤内容发现面从「仅 light DOM 的 `oas-form`」扩为 duck-typed 契约（`oas-form` 或实现 `getValues()` / `validate()` 且派发 `oas-values-change` 的元素），与 schema-form 组合时无需问卷认识具体组件。

**schema-form V1b（表达式轨 / 受控 / 自定义 widget）**

- **oas-schema-form 受限表达式轨**：`reactions[].when` 字符串条件（手写词法 + 递归下降 + Pratt，零第三方依赖）——`{path}` 占位（点号 + `[i]`，通配 `[]` 读成匹配值数组）/ 字符串 / 数字 / `true/false/null` / `$self`；比较 `== != > >= < <=`（两侧同为数字按数值、其余按字符串）、逻辑 `&& || !` + 括号、算术 `+ - * / %`（仅数值；非数值操作数产生 NaN（运行时），NaN 参与比较恒为假）、成员 `in` / `contains()`、函数库 9 个（`iif/empty/len/sum/min/max/lower/upper/concat`；`iif` 惰性——未命中分支不求值，`concat(...strings)` 为字符串拼接唯一形态、非字符串参数宽容转字符串，`sum` 非数组按单值 / 非数值项按 0 宽容处理）；赋值 / 语句 / 循环 / 箭头函数 / 模板串 / 正则 / 属性访问链一律编译期报错，语法错 / 未知字段 / 未知函数只降级该条 reaction 并 devWarn；依赖静态提取（含 `users[].name` 通配）接入同一依赖图，`$self` 支持数组行通配；`registerExprFunction(name, fn)` 宿主函数注册表（用到宿主函数的 reaction 按全量重算）。公开子路径 `@oas-ui/ui/form/schema-form/expr`，独立预算档（实测 gzip 2.90 KB；2026-11-23 实测定档 3.4 KB）。
- **oas-form 受控写通道（向后兼容新增）**：`setValues(patch)`——按嵌套路径写字段值（经控件 writer 注册表），路径恰为已渲染字段名时整值写入（数组值容器字段不按下标拆成 `tags.0` 假路径，容器键如 `oas-form-list` 照常下钻写行字段）、只写已渲染字段、程序化写不派发 `oas-values-change`、不改变 reset 基线、保留键段跳过（原型污染防护）。
- **oas-schema-form 受控 `values` + 脏态**：property / attribute 双通道，挂载时作为基线、之后按叶子路径 diff 写（不重建 DOM、不打断焦点）、宿主删键即清字段、数组按长度补行；值树在恰为已渲染字段名的节点整值下发（`array of enum` → `oas-checkbox-group` 单字段宿主写 `['a','b']` 即整写、删键整清空，走 form 内核同一条整写通道）；宿主写不回派事件（防回环）；自持 pristine 快照提供只读 `dirty`；`setValues(patch)` 同名方法转发内核通道。
- **registerSchemaWidget(name, tag, { reader, writer })**：注册名 → 自定义元素，内部无条件调 `registerFormControl`（内核值收集唯一扩展口）；非自定义元素 tag（无连字符）devWarn 并拒绝，文档明示「Vue/React 组件与原生标签无法参与值收集」硬约束。
- **固化回归**：重连两次防监听/刷新叠加、`submit()` 载荷 = 字段错误 ∪ 数组级错误、嵌套数组内层数组级错误条 e2e。
- **诊断补漏**：`compileSchema` 告警统一在返回前投递 `onWarn`（此前未知 widget / options 未知键等只入数组不投递，devWarn 看不到）。
- **文档**：zh/en 补表达式轨 / 受控 values / 自定义 widget / 嵌套数组错误条 demo 与说明；API 表随 `values` / `setValues` 同步。

**电商组件族（commerce，新场景族，9 件）**

- **oas-sku（commerce 族，商品规格选择）**：`specs`（规格组 + 选项）/ `skus`（选项组合 → 价格 / 库存 / 图片）数据契约；内置组合匹配算法——精确匹配定位 SKU、逐项「可选路径」判定（选中项按「该组合有货」过滤可选项）、缺货组合置灰；数量步进按库存钳制；aria-live 价格播报；原生 radio fieldset 键盘可达；桌面内嵌面板形态（底部弹层形态后续补）。TDD（RED→GREEN）：单测覆盖匹配矩阵 / 置灰语义 / 库存钳制 / 注入安全（规格值含引号与 CSS 元字符二次 update 不崩——宿主数据不拼选择器）/ property 双通道（specs / skus / value / quantity get+set 反射 attribute，消属性撞方法）；zh/en 文档 + API 表 + qa-regression e2e（真实点选 / 缺货置灰 / 键盘）。
- **oas-coupon（commerce 族，优惠券）**：券面卡片（面额 / 门槛 / 有效期 / 状态语义色——未达门槛与过期已使用走 `-text` 文字加深档，axe 对比度实测修正）+ 领取 / 选择列表弹层（原生 radio + 焦点移入归还 + Esc / 遮罩 + Tab 循环）；`open` 受控双模式（宿主写属性静默、命令式 `openOverlay()` / `closeOverlay()` 派发事件）；`list` / `code` / `currency` / `locale` / `selected` property 双通道；`clearSelection()`；浮层层级走 `--oas-z-index-base` token 通道；缺 amount / 未知 icon 一次性 devWarn。i18n ×16；TDD + qa-regression e2e + zh/en 文档。
- **oas-submit-bar（commerce 族，结算栏）**：底部固定栏（默认 sticky 吸底）——合计金额内嵌 oas-price + 主操作按钮（loading / disabled / danger）+ 扩展插槽（prefix / suffix / tips）；`oas-submit` 事件；表单内 invalid 注入禁用；`currency` / `locale` / `precision`。TDD + e2e + zh/en 文档。
- **oas-goods-action（commerce 族，商品导航）**：底部 icon 按钮组（内置 key 文案 + 图标——含本批新增原创 cart 图标）+ 主按钮组；`items` / `actions` JSON property 双通道；角标 99+；`aria-pressed`；事件委托；自定义 icon 覆盖（path 差异回归）+ 未注册 icon 告警回退。TDD + e2e + zh/en 文档。
- **oas-price（commerce 族，价格展示）**：Intl 部件顺序（de-DE 符号在后等）；币种 / 精度 / locale（缺省读 `<html lang>`，非法回落 zh-CN）；划线价 / 区间价；涨跌箭头走 danger-text / success-text 文字安全档（实色不达 WCAG 1.4.3——axe 实测修正）；字号档。TDD + e2e + zh/en 文档。
- **oas-address（commerce 族，地址）**：edit / list / contact 三形态；省市区三级联动——**宿主注入数据契约**（不内置行政区划：体积 / 更新频率 / 版本追溯不可控，README 论证；数据缺失时地区不参与校验）；校验 + `oas-submit` / `oas-invalid`（region 必填错误可见，aria-invalid 落在省下拉）；列表默认标记 / 单选 / 新增；选中项被宿主删除回落 default / first 并派发；contact 模式 Enter 隐式提交拦截；readonly 走原生 `readOnly`（可聚焦复制，区别于 disabled）；电话正则（`+` 仅首位、数字 ≥6 位——拦截全符号串）。i18n ×16；TDD + e2e（含 RTL）+ zh/en 文档。
- **oas-invoice（commerce 族，发票）**：个人 / 企业抬头切换、税号 15–20 位校验、内容选择（值不在 options 告警回落首项）、已保存抬头 listbox 弹层（键盘 / 外点 / Esc 焦点归还）+ **视口检测向上翻转**（`data-placement="up"`，SSR / 零尺寸不翻转）；readonly 原生 `readOnly`；分段控件 RTL 四向映射。TDD + e2e + zh/en 文档。
- **oas-ecard（commerce 族，电子卡）**：卡面单选列表（选中态 1px 主色描边 + inset 内环——替代 6% 混底，axe 对比度实测修正）、自定义面额（`currency` / min / max 整数校验）、协议勾选必选、`oas-submit`。i18n ×16；TDD + e2e + zh/en 文档。
- **oas-category（commerce 族，分类选择）**：左类右品双栏联动——左侧多级类目树（↑↓←→ / Enter 键盘导航、子级 `role="group"`）+ 右侧子类宫格 / 商品位；受控 `active-key`；面板重建焦点保留；RTL chevron 镜像（三引擎 transform 断言）。TDD + e2e + zh/en 文档。

**form 族增补（4 件）**

- **oas-number-keyboard（数字键盘）**：数字 / 车牌双布局（31 省份、字母集排除 I/O、Fisher-Yates 乱序 + `randomize()`）；删除 / 完成键 + `oas-input` / `oas-delete` / `oas-done`；物理键盘输入（plate 布局字符集与屏上键一致）；`value` / `maxlength` / `disabled` / `readonly`；SSR 登记 pending。TDD + e2e + zh/en 文档。
- **oas-code-button（验证码发送按钮）**：点击派 `oas-send`（可 `preventDefault()` 拦截——宿主验证成功后 `start()` 命令式冷却，拦截契约 + sentOnce 语义闭环）；内置倒计时（插槽双通道语义：倒计时期间隐藏插槽内容、显示内置倒计时——可见性几何断言堵假绿）；`remaining` / `counting` 只读 property；sr-only aria-live 播报；断开计时清理 + 重连恢复。i18n ×16；TDD + e2e + zh/en 文档。
- **oas-image-picker（多图选择）**：文件选择 / 拖拽 / 拍照（`capture`）；缩略图网格预览、排序（`move`）/ 删除（`removeAt`，避 HTMLElement.remove 撞名）；`max` 上限（`oas-exceed-limit`）/ `accept` / 类型拒绝（`oas-reject`）；`files` property + attribute JSON 双通道；**onCleanup 全量 revokeObjectURL**（对齐 oas-upload 先例，重连懒重建——mock create / revoke 配平单测）。TDD + e2e + zh/en 文档。
- **oas-image-cropper（图片裁剪）**：固定 / 自由比例（`"1"` / `"16/9"`）/ 旋转 / 缩放——`zoom` property 写入静默、`setZoom` 仅变化时派发（**双向绑定回环修复**：applyZoom 返回变化标记，宿主事件回写不再递归，真实浏览器回归断言 calls===1）；裁剪框方向键移动（Shift×10）；`toBlob` / `toDataURL` 输出（`max-output-size` / `output-type` / `max-zoom`）；**加载失败错误态**（破图隐藏 + 错误文案 + 换 src 自动复位，i18n `imageCropper.loadFailed` ×16）；SSR client-only。TDD + e2e（真实 Chromium blob 断言）+ zh/en 文档。

**移动端与工具组件（8 件，overlay 自此为公开语义族）**

- **oas-share-sheet（overlay 族，分享面板）**：底部弹出宫格渠道 + 取消；焦点入面板 / Esc / 遮罩关闭 / 点击渠道自动关闭；关闭态 visibility 延迟过渡处理；`channels` property 双通道（私有字段撞名 own property 遮蔽修复 + vue-prop-hijack 契约登记）。TDD + e2e + zh/en 文档。
- **oas-curtain（overlay 族，幕帘）**：进入后一次性全屏浮层 + 本地记忆（`persist`）/ `reset()`；**焦点陷阱并入插槽内容**——Tab 循环覆盖宿主自定义可交互内容（shadow / light DOM 双态焦点解析）。TDD + e2e（真实键盘回绕）+ zh/en 文档。
- **oas-rolling-text（data 族，翻滚文本）**：数字 / 字符逐位滚动动画，值变化逐列翻滚；**最短路径滚轮**（20 档双周期轴，9→0 落 10 不绕远）；数字恒 LTR（`direction: ltr` 防 RTL 列序镜像）；前缀 / 后缀 / 精度（>10 告警）；live 播报。TDD + e2e（三引擎 RTL 列序断言）+ zh/en 文档。
- **oas-barrage（data 族，弹幕）**：流式轨道防重叠、速度 / 密度控制（`tracks` / `gap` / `max-active`）、暂停 / 清空 API；RTL 镜像关键帧（自左进场向右飞出，计时与方向无关同构）；reduced-motion 时长对齐（JS 与 CSS 同口径）；`accessible` 下弹幕项键盘可达（Enter / Space 派发 `oas-item-click`，装饰态 aria-hidden 不加 tabindex 规避 axe）；数值属性非法值告警。TDD + e2e（三引擎）+ zh/en 文档。
- **oas-safe-area / oas-status-bar（layout 族，平台适配件）**：安全区占位（顶部 / 底部 inset 适配）/ 状态栏占位（高度占位 + 前景色覆盖）——移动端嵌入宿主用；全 token（含暗色）；SSR pending。TDD + e2e + zh/en 文档。
- **oas-offline / oas-page-loading（feedback 族，状态件）**：断网提示（online / offline 侦测、初始离线不闪、恢复自动消失、清理回调去重 `windowBound` 守卫）；整页加载态（骨架 / 转菊花 / 进度三形态、全屏遮罩中心面板、可编程关闭、`rows` 非法值告警）。TDD + e2e + zh/en 文档。

**基础设施（随本批同步）**

- 族注册与构建：commerce 新族 + overlay 公开族——CDN 11 族 bundle（`dist/cdn/overlay.js` 等）、families / index / ssr 导出 / not-ssr 台账 / 侧栏 / 总览 / llms / stats / api-manifest 全量登记；i18n 新增 commerce / overlay 切片（11 族 634 键 ×16 语言，completeness 双层守卫）。
- 属性通道治理：26 件复杂数据属性全部落实「property 优先 + setter 反射 attribute」双通道约定；`vue-prop-hijack.spec.ts` 契约表扩至 15 条新组件（attrContract + propContract + stringProbe 含含引号值注入）；collision-guard 撞名守卫全绿（sku / coupon / category / ecard / image-cropper / barrage / curtain / share-sheet 等撞名点全部消歧）。

### 修复

**RTL 键盘镜像修正（order-list 页签 / filter 组内选项）**

- **order-list 页签**：水平方向键原先 `ArrowRight || ArrowDown` 恒为前进，RTL 下 `→` 仍向右移动（视觉方向反了）；统一走 `shared/listbox` 内核后左右键按书写方向镜像（RTL 下 `→` 向左移），与 time-select 既有口径一致；qa-regression 新增 RTL 断言（ArrowRight 回退、ArrowLeft 前进、manual activation 不变）。
- **filter 组内选项 / 排序行**：同场景同缺口（`ArrowRight` 不镜像），内核统一后 RTL 下左右键镜像；qa-regression 新增 RTL 断言（RTL 下 ArrowRight 从第二项回退到第一项，修复前会 clamp 停在原位）。

**部分代码复用下沉批：四个 shared 叶子内核 + 五组件接入（除上述 RTL 修复外行为零变更）**

- **`shared/bottom-reach.ts`（触底协议内核）**：goods-list / order-list 的 `checkLoadMore` 骨架、`isHiddenInTree` 可见性守卫、rAF 节流监听、加载区三态渲染收敛为单一真源（`shouldRequestMore` 判定移入本模块，`column-assign` 保留 re-export 兼容既有导入面）；`createBottomReach` 以回调参数承载两处语义差异（内容源、解除信号源——组件各自接 `items` 签名 / slot 节点身份序列），组件侧只留元素查询与 `oas-load-more` 派发。
- **`shared/listbox.ts`（键盘导航内核）**：`resolveRovingMove` 统一键序解析与 index 推进（垂直 / 水平、回绕 / clamp、Home / End、RTL 镜像、disabled 跳过）；键集声明式收窄承载各组差异（select / invoice 仅上下键、filter 不回绕、order-list / time-select 全键 + Home / End）。焦点载体（activedescendant / DOM focus / roving tabindex）与激活语义（manual / follows-focus）仍留组件。
- **`shared/flip-up.ts`（视口翻转谓词）**：filter `syncPanelFlip` 与 invoice `placePicker` 的同构判据收敛为 `shouldFlipUp`（含视口 / 高度 / 坐标退化守卫），组件只保留 data 属性名与开合联动。
- **RTL 判定收敛（cart / invoice / table-range / questionnaire）**：四组件内联 `getComputedStyle(...).direction` 判定改走 `shared/direction`（table-range 走同源的零依赖 DOM 层 `direction-dom`，避免叶子 helper 预算档被 core/i18n 闭包撑爆）；computed style 通道改为 `{ computed: true }` 按需开启（只认 rtl、不短路 locale 回退）——四个方向敏感点保留原先直读样式表的语义，其余 70+ 处默认零重算（每次 `getComputedStyle` 触发样式重算，千行表单实测会拖垮渲染）。
- **体积账**：四个内核随组件链进入既有预算档，新增 gz 实测见各模块头注；不新增门禁（族依赖门禁对「族→shared 叶子方向」放行）。
**L3 能力包三件真实浏览器复核修复批（1C + 3I + 1 用户可见）**

- **cart/batch 注入禁用下照删（C 级，数据破坏）**：`executeBatch` 只判 `cart.hasAttribute('disabled')`，而 config-provider 注入禁用是 provider 属性/JSON 级判定不写 attribute——`<oas-config-provider disabled>` 包裹下本体按钮全禁、helper 照删（items 4→0）。修复：改用 core 的 `injectDisabled`（与本体 `isDisabled()` 同一实现，attribute / 注入 / `disabled-skip` 豁免同语义），禁用时全部跳过（reason disabled）、不回写、仍派 `oas-batch`。链因 import core/config-context 从 1.1 KB 增至 3.2 KB，预算档重定 1.5 → 4 KB（×1.15）。单测 +1（注入禁用零变化 + skipped 全量 + skip 豁免；已计入上文 cart/batch 条目的 +16，不另累计）；qa-regression +1。
- **cart/batch 零操作也回写 items（I 级）**：executeBatch 用归一后 items 整体回写——零操作补写默认值 + 抹掉宿主手工设置的禁用条目 `selected:true`。修复：回写以宿主 attribute **原文为基座**、仅成功项应用操作；`succeeded.length === 0` 时不回写只派事件。单测 +3（空勾选 attribute 不变 / 仅禁用被勾选原文不变 / 部分成功未成功条目原文保留；已计入上文 cart/batch 条目的 +16，不另累计）。
- **filter/persist fromQuery 对含裸 % 的值丢失/篡改（I 级）**：`decode` 无条件 `decodeURIComponent`——toQuery 存 JSON 原文后 `URLSearchParams.get()` 已解一层，再 decode 即对 JSON 内容二次解码（`%` 后非十六进制 → URIError → 整批 null；`%41` → 静默篡改 `A`）。修复：`fromQuery` 改「先直接解析原文，失败再 decode 回退」——原文形态优先、手工 encode 形态兼容。回归 3 组（非十六进制 % / 十六进制 %41 不经 URL 路径 / 加号与空格——URLSearchParams 层的合法 %XX 属转义语义，宿主经 toQuery 产生合法 query）。
- **goods-list/paged 响应适配抛错 → 状态机永久卡死（I 级）**：`load(ctx)` 同步抛错逃出 Promise 契约；`getItems`/`getCursor` 在成功回调里抛错 → pending 恒 true / inflight 残留 / error=null → 宿主胶水 `if (source.pending) return` 永久阻断（`getItems: res => res.data.list` + 500 错误体是最常见分支）。修复：`run` 重构为 async IIFE——load 同步抛错与适配抛错统一走失败分支（error 落盘、pending 复位、状态不推进可重试）；修复中发现并同修 inflight 清理时序缺陷（清理链挂两跳会晚于宿主 await resume 执行，导致上一次完成后防重占位未清、下一页永不加载——改单跳注册，与调用方同队列且先执行）。回归 2 组（适配抛错后可重试成功 / load 同步抛错走失败分支）。
- **demo（filter persist）面板遮挡操作按钮（用户可见）**：条件面板展开时（dropdown 绝对定位）完全覆盖下方「保存 / 还原 / 清空」按钮行——操作按钮移到筛选器上方，面板展开不再遮挡。

**commerce 二波终验跟修批（真实浏览器复核：III 系列）**

- **oas-logistics**：
  - **M5 单测时区依赖（C 级）**：datetime 断言用「无时区本地时间串 + 写死期望 ISO」——TZ=UTC 下 Date.parse 把本地串当 UTC 解析，期望值错位 8 小时（CI 实测必红）；测试数据改显式 UTC 串（`2026-11-24T10:20:00Z`），Date.parse/toISOString 全时区恒定。`TZ=UTC` 本地复现红 → 绿。
  - **告警 flag 拆分**：非法 state 与「多 current 归一」共用一个 warned flag——先触发者静默后者；拆 `warnedStateInvalid` / `warnedStateMultiCurrent` 各自独立一次。
- **oas-order-list**：
  - **焦点复原命中 disabled 落 body**：复原 `focus()` 对 disabled tab 是 no-op（roving 兜底已算出没用上）——复原命中 disabled 时改落 roving tab；单测固化（改配置使焦点 tab 变 disabled，断言焦点在兜底 tab 不丢 body）。
  - **未选中页签 hover 反馈缺失**（对比度修复时删了 hover 分支）：补 hover 底（bg-hover 向 text-primary 混 6% 的可感知加深一档，无独立 bg-active token；text-primary on 合成底 ≈ 10:1 对比度不回退）；qa-regression +1（hover 底色变化 + 文字色不回退 text-secondary）。
  - **告警 flag 拆分**：非法 tabs JSON 与 roving 兜底共用 warned flag → 拆 `warnedTabsJson` / `warnedRovingFallback`。
- **oas-member-card**：
  - **aria-label 回归测试恒真**：原测试「mount 后 setAttribute」不触发 update（aria-label 不在 observedAttributes），旧强写实现同样通过（抓不到原 bug）——改真断言路径：宿主写 label → **改 grade 触发 update** → 宿主命名不被冲掉（旧实现此路径必红，已用强写实现复现 RED 验证）→ 宿主删除 → 恢复接管跟随 grade。
- **demo（member-card）**：「升级下一档」primary 实底钮在 light 下与 gradient 卡面同色融合——改 default 表面按钮（不透明 surface 底 + primary 文字，light/dark 双态与卡面区分明确，不依赖卡面 surface 色）。
- **文档同步（aria-label 所有权）**：member-card README / 组件 jsdoc / zh-en 文档「键盘与无障碍」补所有权三态说明（宿主显式命名优先 / 删除后恢复接管 / 巧合同串被视为接管属值型所有权固有限制）。
- **a11y 基线**：本批新页与回退页的 `skipped.ci` 补 +4 跨 OS 字体排版余量（约定 ci = 实测 + 4；生成逻辑 ci = max(实测, 旧 ci) 不会回落）；债务台账入基线 note——goods-list `ratio=2` 为 oas-tag success/warning 色对 4.35:1 / 4.42:1 的**既有 token 债务**（非本批引入，修 tag 另立批次，基线登记保留只许降不许升）。
- **内部轮次归属清理**：CHANGELOG 与组件注释里的内部审核轮次编号（如「实测」类）改中性表述（「真实浏览器复核」）；部分子批提交 message 同步改写（未 push 安全，树内容不变仅 message 变）。其余子批与历史批次的既有轮次编号不在清理范围（属各自批次的登记内容）。

**commerce 二波（search-bar / logistics / order-list / member-card）真实浏览器复核修复批（2C + 7I + Minor）**

- **oas-search-bar**：
  - **搜索钮空白胶囊（C 级）**：`part="go"` 按钮漏放图标子节点（渲染成 16×32 蓝色空条，与文档「图标」口径不符）——补内联放大镜 svg（与输入框左侧占位图标同源 `searchPath`，`aria-hidden`）；qa-regression 断言 svg 存在 + 渲染尺寸 > 10px。
  - **demo 联想点击静默空操作**：demo 在宿主元素派 `KeyboardEvent`，而 keydown 监听在 shadow 内 input——事件穿不进 shadow，点联想词无任何反馈；改为 `input.focus()` 后对 shadow input 派发（zh/en 两页同步），qa-regression 断言点联想词后 `#sb-suggest-out` 出现 oas-search 反馈。
- **oas-order-list**：
  - **页签激活后焦点丢失**：`syncTabs` 全量重建 tablist 未捕获焦点——键盘 Enter 激活后焦点丢到 body；对齐 oas-tabs 的 captureFocused/restoreFocus 模式（重建前记焦点 tab 的 data-key，重建后 focus 复原；同 key 不存在则归还文档流）。qa-regression 真键盘用例 + 单测各 +1。
  - **`active` 指向 disabled 页签 → tablist 不可 Tab 达**：roving tabindex 未排除 disabled（可聚焦 tab 数 0，违反 ARIA tabs「恰一个 tabindex=0」不变量）——对齐 oas-tabs 写法 `active 匹配 && !disabled` 才给 0，active 落空 / 指向 disabled 时**兜底首个 enabled tab** 并一次性 devWarn（宿主配置无效可诊断）。单测 +1（tabindex 断言 + devWarn）。
  - **触底待应答按数量签名（首波同款教训）**：换页签后宿主等数量换卡不解除 pending → 触底永久停摆；签名改**节点身份序列**（WeakMap 分配 id，goods-list 同款模式），等数量换卡即解除并可再次派发。单测 +1。
  - **未选中页签对比度（axe ratio 违规真修）**：text-secondary on bg-hover = 4.40:1 不达 AA——基态改 text-primary（≈11:1），count 徽标随 currentColor 同步受益，hover 分支删除（与基态同色）。基线收敛后 order-list 页**全零违规**（不进基线）。
  - **重复渲染**：用户激活页签删除手动 `update()`（attributeChangedCallback 属性通道已触发，双轮渲染纯浪费）。
- **oas-member-card**：
  - **aria-label 覆盖宿主**：组件每轮 update 强写派生名，宿主预置的自定义名被吞——改**所有权追踪**（宿主值 ≠ 组件上次派生值 = 宿主显式命名不覆盖；值相同 = 组件接管跟随 grade 更新；宿主删除恢复接管；oas-compact 守卫先例增强）。单测 +1（预置不覆盖 / 缺省命名 / grade 跟随三态）。
- **oas-logistics**：
  - **多 current 声明归一**：`aria-current` 语义只允许一个——保留首个、其余降级 pending + devWarn 一次（与非法 state 告警同通道）。单测 +1。
  - **`<time>` 补 `datetime`**：`steps.time` 可被 `Date.parse` 解析时写标准化 ISO `datetime`（读屏 / 检索可读）；不可解析文本不写。单测 +1（ISO 有 / 中文相对文案无）。
  - **demo 布局**：折叠 / 动作插槽两个 DemoBlock 的组件与提示行被 `.demo-block__body`（flex row）排到同一水平线——grid 包裹让组件占满行（对齐 goods-list 先例）。
- **demo 布局批**：member-card 基础 / 渐变卡被 flex 收缩成窄条——补 `width: 100%`（保留 max-width 420）；search-bar（3 处）/ order-list（1 处）组件与提示行同类排版一并 grid 包裹；member-card 黑金卡「升级下一档」plain 按钮在暗色 gradient 浅蓝卡面上白字不可读——改 primary 实底档位（不依赖卡面 surface 色，light/dark 双态可读）。
- **登记面修正**：`oas-order-list.slots` 语料键误写「默认」（manifest 为空串键）→ api:gen --check 双向缺口 + API 表三行重复，改空串键重生成，api:check 全绿；perf 归因算式修正（全量入口边际增量 +13.4 → **+12.0** = 1257.4−1245.4）；cdn.js 依据补二波归因（820.2 → 825.4 仍在 830 天花板内）；总览页「176 个」写死数字漂移改动态措辞（以页面清单 / 侧栏为准，zh/en 同步）；a11y 对比度基线收敛——回退与本批无关的 image-picker / questionnaire 口径漂移（回 main 值 + totals 同步），基线 diff 只含本批最小增量（member-card 渐变卡 skipped 登记保留，order-list 全零违规不进基线）。

**commerce 首波（filter / goods-list）真实浏览器实测修复批**

- **oas-filter**：
  - **dropdown 面板锚定与视口翻转**：面板元素移入栏容器内（绝对定位锚定栏底，修复面板飞到页面底部的失锚问题）+ 展开时按视口空间判定翻转（下方放不下且上方更宽裕时贴顶展开，`data-flip` 属性区分）+ 面板补 `max-height: 70vh` + `overflow-y: auto`（多组条件不再溢出不可滚）。
  - **drawer 升级模态对话框语义**：面板 `role="dialog"` + `aria-modal="true"`，Tab / Shift+Tab 焦点循环限制在面板内（游离面板外的焦点拉回首项）；dropdown 非模态不挂 dialog 语义。
  - **触发器可访问名改为从可见内容推导**（排序标签 + 计数徽标，不再用 aria-label 包裹「筛选（已选 n 项）」——可见文本「筛选 n」与 aria-label 不连续包含违反 WCAG 2.5.3 label-in-name）。
  - **chips / 触发器徽标对比度**：chips 文字色 `text-secondary` → `text-primary`（`bg-hover` 底上 4.39:1 不达 AA，两主题口径统一达标）。
  - **解析健壮性**：`sorts` 缺 `label` 的条目、`groups` 缺 `label` / 选项缺 `value`/`label` 的条目解析期跳过并一次性 devWarn（不再渲染空文本按钮或写 "undefined" 值）；`conditions` 单选组多值截断时一次性 devWarn 且**清洗结果回写 attribute**（getter 与 attribute 一致，脏值规整可见）。
  - **chips 撤销焦点迁移**：撤销一枚后焦点落到相邻 chip（无相邻回触发器），键盘连续撤销不再掉焦。
  - **断连清理去重**：`onCleanup` 只在首次挂监听时注册，开合循环不再单调增长。
- **oas-goods-list**：
  - **list 语义合法化**：`role="list"` 从外层容器移到卡片网格容器（加载区 / 空态 / 哨兵 / 插槽源全部位于列表语义之外，消除 axe `aria-required-children` 严重违规）；插槽卡搬进列后组件补 `role="listitem"`（宿主自带 role 不覆盖）。
  - **瀑布流测高修复**：测量容器 `align-items: flex-start`（修复 flex 默认 stretch 把所有卡拉成同高、列分配退化成轮转的问题）；回归改为「按真实卡高复算最短列贪婪，逐列比对成员集合」（旧「列高差 < 最小卡高」判据对 demo 数据无判别力：正确分配差 28、轮转退化差 27 都能过）。
  - **list 形态改图文横排行**：图左固定小尺寸（104px，与 product-card 横排惯例一致）+ 右侧信息列（标题 / 标签 / 价格），纵向堆叠——修复「单列巨图卡」与文档「图文横排的列表视图」不符；内建卡 DOM 结构改 `media + info` 分区（waterfall / list 同构，方向由 CSS 控制）。
  - **触底待应答解除补全**：`items` 签名变化（宿主只追加数据的分页场景）与置 `loading` 等价解除待应答——修复「宿主只追加数据则第二次触底永久停摆」。
  - **插槽卡增量追加**：捕获集由「整体替换」改「合并」（保留已搬进列的旧卡 + 新分配卡入列），重排签名取**节点身份序列**（WeakMap 分配 id，非数量）——修复追加宿主卡不渲染，以及「移除一张 + 追加一张」等数量增删因计数签名早退永不入列；搬运窗口（同步 slotchange 重入的 detach 中间态）跳过剔除判定，真实浏览器与 happy-dom 行为一致。
  - **隐藏容器守卫**：`display:none` 链路挂载不再误派 `oas-load-more`（几何值无意义不触发；真实浏览器 `getClientRects` 全链判定 + happy-dom 回退祖先链 computed display），显示后滚动才派发。
  - **加载更多区活区**：`role="status"` + `aria-live="polite"`（加载中 / 到底文案变化自动播报）。
- **插槽内容替换契约（行为说明）**：插槽卡被搬进 shadow 后宿主 light DOM 恒为空，`el.replaceChildren(新卡)` 与 `el.append(新卡)` 在 DOM 层是同一操作序列（无 removedNodes、无 previousSibling），组件无法识别「整替换」意图——单调用 `replaceChildren` 等价**追加**（旧卡保留）。整替换的受支持做法：宿主持有引用逐张 `remove()` 旧卡后再追加，捕获集按「节点离开组件树」即时剔除并重排。README（宿主桥接 / 数据契约）与真实浏览器回归已按此口径固化。
- **oas-filter（复审跟修）**：遮罩点击关闭时回收焦点——面板 / 遮罩隐藏后浏览器先把焦点回收到 `body`，原守卫只认「面板内焦点」而跳过恢复，焦点于是永久停在 body（键盘用户失位）；现把「焦点无主（null / `body` / `documentElement`）」并入应恢复情形，「用户点了页面别处」仍不抢焦点。
- **i18n（消费者可见面）**：移除 `filter.selectedCount`（触发器不再用「已选 n 项」aria-label，可访问名改从可见内容推导）。宿主自定义 locale 包里覆盖该键将不再生效，可同步删除该条目；其余 `filter.*` 键（`removeChip` / `reset` / `done` / `panelLabel` 等）不变。
- **文档**：filter / goods-list（zh+en 共 4 页）demo 的 `<script setup>` 全部上移页面级（此前写在 `DemoBlock` 内部被 VitePress 原样输出，页面 `Cannot use import statement` 报错 + Hydration mismatch + demo 全灭——console-sweep 与 a11y 修复前红、修复后绿）；页面级脚本统一放在 `## API` 之前（该章节为 api:gen 生成区），并加位置锚点注释防回退。英文页补齐 4 处中文残留标题（卡片位插槽 / 加载更多与空态 / 自定义样式须知 ×2），「自定义样式须知」补 `::part(info)` 与新 `data-flip` 属性说明。
- **范围条件组说明**：filter 的「范围条件组」（价格区间等自定义输入条件）属**预留 L3 能力子路径，本体未实现**（见 `packages/ui/src/commerce/filter/README.md`「预留能力面」），验收口径不包含该项。
- 测试：单测 +17（首波 13：filter 6 / goods-list 7；复审跟修 4：filter 遮罩关闭焦点回收 1 + goods-list 等数量替换 / replaceChildren 契约 / 整替换支持做法 3）。qa-regression +5（首波 2：dropdown 锚定几何与视口翻转真点击 / drawer 真键盘焦点陷阱；复审跟修 3：瀑布流分配逐列成员核对、插槽等数量增删、replaceChildren 契约），改 4（瀑布流均衡断言换口径 + list 形态横排几何 + drawer 遮罩关闭补焦点回收断言 + 撤销 chips 前置收面板）。

**commerce 增强子批（已有组件交互打磨与行为收口，PRD「电商扩容与包体分级批」（已随 v2.6.9 发布）；全部向后兼容：`oas-drag-end` 新增字段 `phase`，其余为行为修正）**

- **oas-cart 滑动手势收口**：① `pointercancel` 与 `pointerup` 分离结算——cancel 事件坐标不可信（Safari 类浏览器给 0 坐标），此前按坐标结算会把中断手势误判成「向行首拖满」→ 意外满展开 + 抑制紧随 click；现按手势开始前的吸附态落定（未展开回弹关闭、已展开保持展开），不读 cancel 坐标、不设 suppressClick。② 多点触控守卫——已有滑动会话在途时**不同** pointerId 的新指针按下直接忽略，旧会话起点与 `pointerId` 不被改写（修复前双指先后按两行会让第一行 `data-dragging` 永久残留）；同一 pointerId 的新按下（旧会话已丢 up，鼠标 pointerId 恒为 1）则收尾旧会话后重开，滑动入口不会被永久锁死。③ 滑动展开行「点行体收起」——点已展开行的行体收起且不派 `oas-item-click`；点其他行收起已展开行、事件照常派发（购物车单行操作惯例）；顺带修掉「与已展开行无关的手势（tap 其他行）抹掉全局展开态」的状态/视觉脱节。④ 单行展开——滑开另一行时旧展开行同时收起（修复前两行同时露删除钮、而状态只剩新行，旧行 transform 失去归属）。⑤ 缩略图起手——缩略图 `<img>` 禁原生拖拽（`draggable="false"` + CSS `-webkit-user-drag: none` / `user-select: none`）：修复前按住缩略图横移会走浏览器图片拖拽（实测 `pointerdown → dragstart → pointercancel`），滑动会话被 cancel 收掉，行内左侧缩略图那一段滑不出删除钮。单测 +7；`qa-regression/cart.spec.ts` +5（合成 pointercancel 0 坐标 / 双指序列 / 真鼠标点行体收起 / 滑开第二行收起第一行 / 从缩略图起手滑动）。
- **oas-image-cropper rotate 任意角度覆盖约束**：`fitScale` 此前按 `rotation % 180 !== 0` 互换宽高（等价 90° 倍数假设），45° 等中间角度覆盖不足（框角露舞台底色）。现按**倾斜矩形覆盖舞台**的真实判据收敛：`s = max((stageW·|cosθ| + stageH·|sinθ|) / nw, (stageW·|sinθ| + stageH·|cosθ|) / nh)`——把舞台四角反旋回图片局部坐标后必须落在绘制矩形内；90° 倍数退化为宽高互换（与旧行为逐值一致），中间角度按真实占位放大。**不能用「图片轴对齐包围盒 ⊇ 舞台」**：那只是必要条件，倾斜矩形的包围盒比矩形本身大，45° 下包围盒等于舞台时舞台四角其实远在图片外（实测该口径给出 387.9×290.9 的绘制尺寸，比 480×320 的舞台还小）。单测 +2（45° 精确界 + 9 个角度的框/舞台四角覆盖循环，判据为几何反旋而非包围盒）；`qa-regression/image-cropper.spec.ts` +1（真实浏览器量测 45° 下框角与舞台角都在图片内）。
- **oas-image-cropper 缩放边界放行页面滚动**：滚轮在缩放上下限（1 / max-zoom）此前仍 `preventDefault` 吞掉页面滚动（边界上滚轮「失灵」还锁死页面）。现先判 clamp 后值是否会真的变化，不变则不接管（页面照常滚）；中间值缩放语义不变。单测 +1。
- **oas-sku 形态切换两处收口**：① 焦点保持——popup→embedded 面板搬移前记录面板内的深活跃元素（含 shadow 路径），搬移后活跃元素不再是原焦点时复原到原控件（键盘用户焦点不因形态切换丢失；真实浏览器保焦路径零副作用）。② `open` 悬空真值收口——**仅当上一形态是 popup 且弹层当时处于打开态**（真实 popup→embedded 切换）时回写 `false` 并派发一次 `oas-open-change`：此刻承载件已隐藏，`open` 残留会让宿主滚动锁 / 遮罩态挂空且永不解除（形态切换不经过 `openOverlay` / `onSheetClose`）。内嵌形态下宿主写入的 `open` 是**待生效意图**，组件不抹除、也不派发事件（受控写入静默；切到 popup 时自动弹开），内嵌形态内部的常规更新同样不动 `open`。单测 +4。
- **oas-drag 惯性三处收口**：① `oas-drag-end` detail 新增 `phase: 'release' | 'coast-end'`——双派发语义显式化（松手含 cancel 为 `release`、滑行收尾为 `coast-end`），宿主按 phase 区分两次派发、不必按时间窗去重；既有 detail 字段不变（向后兼容）。② 滑行上限改真实时长口径——帧数上限（60 帧）在 120Hz 屏只有一半时长且末段急刹；现按 800ms 真实时长上限 + 速度阈值双条件（帧数只作 rAF 时间戳异常的兜底），60 / 120Hz 屏体感一致。③ 滑行被抢占落盘——滑行中被新 `pointerdown` 抢占 / `reset()` / 断连冻结时，`stopCoast()` 按滑行中的当前位置补落盘（修复前只保留松手时刻旧值，滑行已走过的路程丢失）。单测 +4（含 16ms / 8ms 双帧率时长一致性）；`DragEndDetail` / `DragEndPhase` 从组件入口与包入口导出（与其它组件的 detail 类型惯例一致）；zh/en 文档与 API 语料同步（`oas-drag-end` 描述改 phase 口径，`inertia` 描述改时长口径）。
- **oas-barrage `clear()` 后 auto-play 续播 + 轨道重构不中断循环流**：① 公开 `clear()` 清空后不再调度 pump——舞台空到下一次外部触发，与文档「`clear()` 只清在场与排队，声明数据仍在」的口径矛盾；现清空后若 auto-play 开启且未暂停，主动 `refillDeclared()` 从声明条目重新轮转（暂停中不续播、resume 后恢复）。② 内部路径拆出 `resetPlayback()`（只清在场 / 排队 / 排期计时，**不重灌**）——轨道数变化重建时若走公开 `clear()`，声明条目会挂进即将被替换的旧轨道：DOM 被丢弃但条目留在 `active`（僵尸），既占 `max-active` 名额、又让 rebuild 后 `pump()` 的续轮守卫（`active.some(loop)`）一直挡住，舞台空窗一整个动画时长（实测 7s）。改后由 update 尾部的 `pump()` 把声明条目灌进新轨道，同帧续播。单测 +5（续播轮转 / 无 auto-play 维持清空 / paused 语义优先 / 改 tracks 同帧续播 / max-active 不被旧轨道条目占额）。

**跨引擎收口（main 全量 e2e 抓到：撞名守卫 5 条 + 虚拟滚动滚动夹紧 + Firefox 用例时序）**

- **撞名守卫（5 条，对外 attribute 名全部不变）**：attribute 的 camelCase 名撞同类实例成员时，框架按「key in el」把静态 attribute 写成 property，会遮蔽原型方法（内部 `this.xxx()` 直接 TypeError）或污染数据字段。现只改组件内部成员名：`max-select` 的解析方法 `maxSelect()` → `parseMaxSelect()`（oas-coupon，调用点 2）、`banned-words` 的解析方法 `bannedWords()` → `parseBannedWords()`（oas-barrage，1）、`score-rules` 的编译结果字段 `scoreRules` → `compiledScoreRules`（oas-questionnaire，4）、`snap-targets` / `snap-threshold` 的解析方法 `snapTargets()` / `snapThreshold()` → `parseSnapTargets()` / `parseSnapThreshold()`（oas-drag，各 2）。`collision-guard.spec.ts` 源码级守卫归零。
- **oas-form-list / oas-array-table 虚拟态滚到底后新行进不了视口（Firefox）**：窗口重算此前「先挂窗口帧、后落 spacer」，挂载后 `measureMounted` 的 `offsetHeight` 读取把过渡态布局坐实——此时 spacer 还是上一窗偏移，容器高少一行；Firefox 会就地按这个更矮的内容高夹紧 `scrollTop`（Chromium 把夹紧推迟到下一次滚动更新），滚到底后每次重算都被拉回一行，`oas-add` 的新行永远差一行在视口外（焦点已落进去，用户看不到）。现改为 spacer 先按目标窗口落位再挂载（过渡态只可能偏高，不触发夹紧），两引擎统一。单测 +2（窗口挂载时上下 spacer 必须已是本次窗口的定稿值，撤掉排序即红）；`qa-regression/form-list.spec.ts` 两条「虚拟态添加行」在 Chromium / Firefox / WebKit 三引擎全绿。
- **qa-regression/goods-action hover 底色跨引擎不稳（用例时序，非样式差异）**：hover 底色（`transition-fast`）此前只按「computed 值是 `color()` 记法」判稳态——Chromium 过渡中走 oklab 插值该判据才有效，Firefox 一开始就是 `color(srgb …)`，判据立刻通过、读到过渡中途值（实测 g 通道 133.7/134.5 波动，稳态 129.6）。现改为等「连续两次采样同值且已离开基色」，稳态逐通道锚定断言不变。
- **qa-regression/image-cropper 舞台撑高用例跨引擎不稳（用例时序，非钳制缺陷）**：① 注入舞台高度后只等「舞台变高」，裁剪框的 ResizeObserver 重排可能还没落定（Chromium 读到旧的 304 高框、Firefox 读到新的 494 高框，两引擎起跑几何不同）——补等裁剪框按新高度落定；② 拖拽距离 600px 会越出视口，Firefox 对窗口外的 `pointermove` 送来无效坐标（实测 `clientX=0 / clientY=-85`），位移被算到负方向——改为把拖拽限制在视口内并断言仍有足够下拖空间。位移钳回的用户可见断言（裁剪框内不露舞台底色）不变。
- **oas-number-keyboard 补 `no-repeat-delete` 演示**：zh/en 文档新增「严格单发（关闭长按连删）」demo 块（带值回显），`demo-coverage` 属性覆盖闭环。

**组件完善批 3 修复批（review 补审收口：平移覆盖约束 / 光标提示 / 惯性陈旧速度）**

- **oas-image-cropper 舞台尺寸变化后位移未按覆盖约束重钳**：`ResizeObserver` 回调此前只重测尺寸并同步样式，位移可行区间随舞台变化后不重新钳制——舞台变矮时裁剪框内露出舞台底色。现抽出 `handleStageResize()`（RO 回调与单测共同入口）：重测 → 重排裁剪框 → `applyOffset` 重钳。单测 +1（舞台 480×320 → 400×320，位移 208 → 168）。
- **oas-image-cropper 加载完成缺平移光标提示**：`data-pannable`（`cursor: grab`）此前只在 `update()` 里写，而 `load` 是异步事件、不会触发 `update()`——真机上图片加载完成后舞台始终没有抓取光标（happy-dom 对 `data:` URL 同步派发 load，掩盖了该时序）。现抽出 `syncPannable()`，`onImageLoad` / `onImageError` 一并调用（错误态不残留提示）。单测 +1。
- **oas-image-cropper 框外单击派噪声事件**：平移会话记录 `moved`，按下即抬起（位移未变）不再派 `oas-change`；`pointercancel` 同口径（没动过就没有「回退」）。单测 +1。
- **oas-image-cropper 非主键与多指针**：右键 / 中键按下不再平移图片或移动裁剪框（对齐 oas-drag 的主键口径）；已有会话在跑时新指针落下不抢占（第二根手指不再改写起点造成坐标跳变）。单测 +2。
- **oas-image-cropper 旋转回归断言改按新朝向**：原用例拿旋转前的可行上界（±28）当旋转后的断言上界，恒真无判别力；改为按 90° 绘制 640×480 推导的精确界（纵向 ±168 / 横向 ±8）。
- **oas-image-cropper README**：取消路径与尺寸变化口径同步（`pointercancel` 只有真动过才补一次同值 `oas-change`）。
- **oas-drag 停顿后松手仍滑行**：惯性起始速度此前无条件复用最后一次 pointermove 采样——「快速拖一下 → 按住不动 → 松手」会带着停顿前的速度滑出去。现该采样距今超过 100ms 视为已停住、速度归零（`willCoast` 自然为 false，落点吸附照做）。单测 +3（停顿不滑行 / 停顿仍吸附 / 快速松手仍滑行）；zh/en 文档与 API 语料同步。
- **oas-sku 反复开合累积断开清理**：`scheduleSheetHide` 每次关闭都追加一条 `onCleanup` 注册——`cleanupFns` 随开合次数单调增长。现改为成员句柄，断连清理在 `bind()` 里一次性注册（待生效的隐藏收尾仍随断连取消）。单测 +1。
- **oas-sku `oas-close` 文档口径**：明确它是承载件**透传**事件（组件收到后已自行收起，宿主无需处理，仅用于观测 / 埋点）；zh/en 文档与 api 语料同步。

**交易链路批 review 收口（滑动删除 / 失败图片 / 金额区 / 测试口径）**

- **oas-cart 滑动指针捕获**：横向意图确立后捕获指针（`setPointerCapture`）——鼠标拖出列表范围松手也能收到 `pointerup` 正常结算，不再卡在半途（`data-dragging` 残留 + 位移停在最后一步）；纯点击不捕获，click 目标不受影响。`qa-regression/cart.spec.ts` +1（真实鼠标拖出列表松手，断言结算干净）。
- **oas-cart 滑动松手落定语义**：落定值此前复用跟手 clamp 值——拖到一半松手会停半路（过半时删除钮半露、未过半时不回弹），只有拖满才碰巧视觉正确。现落定与跟手分离（`resolveSwipeSettle` 纯函数）：过半吸附到完全露出、未过半回弹关闭，落定位移以过渡动画滑到位。单测 +1。
- **oas-cart 失败图片记忆键改 id+src**：此前按条目 id 记忆——同 id 换新图 URL 永不显示。现键含 src，换图重试加载、再次失败才重新回落占位。单测 +1。
- **oas-order-card 金额区空壳条**：只设 `original` 不设 `payable` 时容器此前仍可见（`original` 只经实付通道渲染划线价，自身无独立出口），渲染出只有边框内距的空壳条。现容器隐藏条件去掉 `original`。单测 +1。
- **oas-cart 浮点合计测试口径**：0.1×4 恰为 IEEE754 精确值，判别不了 toFixed 收敛缺失——改 0.1×3（`0.30000000000000004`）非整倍口径。

**修复批（review 收口）**

- **oas-barrage auto-play × 屏蔽词**：循环重灌此前直接写入队列，绕过 `banned-words` 判据——开启 `auto-play` 后命中屏蔽词的声明条目会随循环重新进场。现重灌与 `add` / `addBatch` / `items` 共用同一入队判据（空文本 + 屏蔽词命中即不入队）。
- **oas-barrage auto-play 首轮重复 mount**：重灌时机由「队列排空瞬间」收紧为「本轮声明条目全部播完」（队列空且无在场循环条目；`add()` 手动条目不计入轮次）——修复前首轮排空即重灌，同一条弹幕双份在场、独占双倍轨道。单测 +2，`qa-regression/barrage.spec.ts` +1（真实浏览器多轮循环采样）。
- **oas-questionnaire 断开重连清理对称**：`onReconnect` 注册的清理补上评分防抖定时器（与 `bind()` 对齐）——修复前重连后再断开，待派的 `oas-score` 仍会在已脱离文档的宿主上派发。单测 +1。
- **问卷 demo 补 `conditions="false"` 实演示**：宿主组合通道 demo 改为关闭条件引擎（该实例给「发票信息」步写了 `when`，引擎关闭后条件不生效、分支只认宿主 `hidden`），并把 when/goto demo 的下拉换成选项组、去掉隐藏面板里的多余输入——axe「无法评分节点」回落，感知对比度 ratchet 只许降。
- **demo-coverage 探针补齐登记配套**：questionnaire `oas-goto` / `oas-score`、barrage `oas-like`、coupon `oas-select-invalid` 与 questionnaire `conditions` 属性演示全部补上。
- **PRD 措辞对齐实现**：coupon 互斥组落点写 `exclusiveGroup`（列表条目字段，非 `exclusive-group` 属性）。

**v2.6.9 首发修复批（bottom-sheet / schema-form / form-list / e2e 口径）**

- **oas-bottom-sheet（WebKit 焦点路由缺陷）**：Esc 监听原挂在 shadowRoot 上依赖焦点路由——用户点击面板空白、焦点落 body 后按 Esc 关不掉弹层（用户可感知）。改走 `overlay-stack` 共享 Esc 层栈（文档级监听，对齐 modal/drawer/coupon 先例）：焦点落在任何位置都能关、多层浮层同开时后开者先关（LIFO）、每实例 `open` 才压栈 / 关闭与断开连接即退栈（`active` 守卫防幽灵层吞 Esc）；Tab 焦点陷阱监听从 shadowRoot 移到宿主（light DOM slot 控件的 keydown 冒泡路径不含 shadowRoot，原挂点漏掉全部真实焦点场景，与 Esc 缺陷同源）。打开态聚焦补 WebKit 时序兜底：首控件 `focus()` 首帧未生效（焦点掉 body）时 rAF 重试一次，仍失败聚焦面板容器（新增 `tabindex="-1"`，`:focus` outline 与 glass-ring 接线一致不闪 UA 焦点环）；Chromium/Firefox 首帧即成功的路径零行为变化（幂等）。回归：单测（文档层 Esc / 层栈 LIFO / 退栈守卫 / 焦点兜底）+ qa-regression（点空白后 Esc 关闭、打开后焦点在面板内、两层 LIFO + 无幽灵层），连带跑 modal / drawer / confirm / sku / overlay-stack 三引擎不漂移。
- **oas-schema-form（发布前修复批）**：断开重连后联动求值与数组增删监听失效（覆写 `onReconnect()` 调幂等 `bind()`，处理器改为稳定引用免叠双份）；联动 `required` 不参与校验（字段规则与数组级必填判据合并联动效果——`fulfill:{required:true}` 会真拦截提交，README 数组示例从「只加星号」变为生效）；结构重建回压用户编辑（仅当 `initialValues` 通道本次变化时初始值才覆盖快照，加无关字段不再把已编辑字段重置）；校验时序对齐设计稿（先内核字段校验、后数组级校验，事件载荷仍为错误并集）；`uniqueItems` 改深比较（键序不同不再漏判重复）；`$ref` 深度上限只计引用链（深层普通嵌套不再误判循环）；uiSchema 根路径死代码删除（明确不支持根级注解，README 记录决策）。
- **oas-form-list**：`add-text` / `remove-text` 的 camelCase 撞私有解析方法（框架 property 写入会遮蔽方法致 TypeError）——方法改名 `resolveAddText` / `resolveRemoveText`，公开属性名不变；补属性覆盖与撞名守卫单测。
- **e2e 门禁口径**：`vue-prop-hijack` 的 schema-form 契约改按结构选择器判定渲染（`oas-form-item` ∪ `[part="array"]`，零字段空态实例单独豁免）；`a11y` 登记 schema-form light/dark 无法评分节点基线（8/主题）；DSD 快照验收撤下 oas-schema-form（字段树在客户端渲染进自身 shadow，DSD 只覆盖宿主一层 → 快照零高度且水合后布局漂移；SSR 白名单登记保留，待 light DOM 渲染改造后再纳入）。

**工程与 demo 收尾（归档补记）**

- **dev 链路缓存清理**：`pnpm dev` 的 predev 尾部自动清理 `.vitepress/cache`——消除 Windows 上 pnpm workspace symlink + Vite 模块图在 dist 被 watch 重写时不失效导致的「组件不注册 / 新 demo 空白」常态复发；`AGENTS.md` 补判别口诀与恢复路径。
- **order-list 触底 demo 收尾**：首屏补至 3 张卡、追加编号连续化，每页数据耗尽自动置 `no-more`——消除「无限追加」观感，真实呈现「每页 2 条 × 3 页 → 到底 9 张」。

### 文档站（SEO 与语言机制）

- **移动端导航栏常驻分段语言切换**：中/EN 切换器此前在移动断点隐藏（横幅关闭后的移动端二访客没有任何语言入口），现移动端同样常驻显示（紧凑 22px 高，位于汉堡按钮前）；汉堡菜单内默认语言入口保留为补充路径。

**SEO 与语言机制（v2.6.9 首发）**

- **移除浏览器语言自动跳转**：不再按 `navigator.language` 把访客从首页改写到 `/en/`——URL 即真源，爬虫/用户/外链看到一致内容（原 v2.6.7「Landing 语言适配」自动跳转行为下线；显式保存的语言偏好深链跳转保留，爬虫无 localStorage 不受影响）。语言引导改由 hreflang + 新增的语言提示条与导航栏分段切换器（中 / EN）承接。
- **语言提示条（LangHint）**：浏览器语言与页面语言明显不匹配时（zh 页浏览器无 zh / en 页浏览器含 zh）置顶提示另一语言版本，可关闭且持久、点击即显式切换；绘制前内联脚本预布局让位，无 CLS；暗色固定品牌蓝保证对比度。
- **sitemap 增强**：每条 URL 注入 `<lastmod>`（git 最后提交时间；浅克隆/无 git 环境整段跳过，宁缺勿假）并补齐 `x-default` alternate（修复同组共享 links 数组导致每组第二语言被跳过的问题）。
- **页面级 meta description**：全部 170×2 文档页写入 frontmatter `description`，meta/og:description 不再全站回退同一句话；`llms-full.txt` 拼接时剥离 frontmatter 块防渲染噪声。
- **结构化数据扩展**：全部文档页注入 `BreadcrumbList`（层级取自侧栏结构，中英各自语言）；组件页追加独立 `SoftwareApplication` 条目（名称/描述随语言、版本取构建期包版本）；修复英文页 `og:image:alt` 硬编码中文的问题，补 `max-image-preview:large`。

## [2.6.8] - 2026-11-18

### 新增

- **oas-password-strength（form 族，密码强度独立指示条）**：**不包裹输入框**——`for="<id>"` 精确关联（同根节点内查找，原生 `input[type=password]` 或 `oas-input` 等承载 password 输入的组件均可）或 default slot 自动发现 `[type=password]`，监听输入 `input` 事件实时评分；内置 0–4 五档原创评分：长度三档（有效长度 ≥8/≥12/≥20 各 +1，CJK 每字按 3 计有效长）+ 字符类别多样性（小写/大写/数字/符号/CJK 五类，≥2 类 +1、≥3 类再 +1）− 常见弱口令惩罚（内置约 50 条原创整理的高频弱口令小写集合，精确命中如 `password` → 0 分；不认子串——`Str0ng!Passw0rd` 含 `passw0rd` 不清零，熵由长度/类别分刻画）− 重复字符惩罚（≥5 位全同字符上限 1）− 连续字符惩罚（≥5 位升降序段上限 2）；`level`（0–4 受控：在场时停自动计算、不派发事件（值由宿主给），移除恢复自动；越界钳制、非法值按 0 并一次性告警）、`levels`（JSON 五档文案覆盖，非法回落 i18n 默认 + 一次性告警）、`show-label`（条尾实时档位文案随档位分色）、`score-fn` **JS property**（`(password) => 0–4` 完全接管内置评分，置 null 恢复，抛错回落内置 + 一次性告警）、内置 `scorePassword` 评分函数随包导出（自定义评分包裹/回退内置用）；受控/非受控双模式；事件 `oas-score-change`（`detail: { score, label }`，仅分数变化时派发、受控模式不派发防双向回环，目标带初始值时挂载首帧派发一次）；视觉 4 段分段条：空档 neutral、1 danger、2 warning、3/4 success，颜色全走 `--oas-color-*` token（暗色自动正确），`part="bar"/"segment"/"label"` 可 `::part()` 定制；a11y：meter 语义承载在分段条上（`part="bar"` 挂 `role="meter"` + `aria-valuenow/min/max`，档位文案进 `aria-label`；host 保持 generic——slot 内嵌的密码输入与分段条是 flat tree 兄弟，不会被 meter「子内容展平」吞掉，host 挂 meter 会被 axe 判 `nested-interactive`，qa-regression 定点 spec 固化）；档位文案用 `-text` 文字安全 token（13px 小字浅底 ≥4.5:1 达 WCAG 1.4.3，实色 success/warning 仅 3.2–3.3:1 不达标——真实 axe 回归后修正），分段填充用实色 token（非文字图形 ≥3:1 达 WCAG 1.4.11）；纯指示不抢焦点不进 tab 序；取消路径：关联目标移除自动换绑并回落空档（slotchange + 根节点 childList MutationObserver 兜底，目标晚挂载自动关联），组件断开经 onCleanup 清监听与 observer、重连自动恢复；`for` 与 slot 同时可用时精确关联优先。i18n `passwordStrength.0`–`passwordStrength.4` ×16 语言（completeness 双层守卫同步）。TDD（RED→GREEN）：45 单测（评分纯函数边界：空串/弱表精确与片段包含/重复/连续/长度多样性档位；for 关联原生 input 与 oas-input 真实承载联测/初始 value/目标移除清理/晚挂载/非密码输入不关联；slot 发现/动态增删/for 优先级；level 受控/越界/非法/移除恢复派发；levels 覆盖/非法回落；score-fn 接管/越界钳制/置 null/抛错回落；事件 detail 与变化才派发/bubbles+composed；断开重连恢复关联）全绿；zh/en 文档（for 组合/show-label/受控/score-fn/slot 形态/评分规则表）+ API 表同步 + ssr/families 注册面同步。
- **`oas-table` infinite 缓冲上界与淘汰（`max-loaded-rows`）**：`infinite` 形态新增缓冲上界配置——合法正整数 N = 已装载缓冲的行数上界，缺省/非法无上界（现状行为，非法值一次性 devWarn）。上界在场时 `appendRows` 追加超界**淘汰最旧行**（保留最近 N 行，渲染窗口随缓冲收敛），滚动位按淘汰行数 × 行高自动回拉（不足钳 0 不为负——当前视口行不跳）。淘汰只缩缓冲不减计数：`detail.start`（游标链定位）与「装满 total 即到底」判定按**累计装载数**参与——宿主游标与空块到底信号不受上界影响；`data` 属性替换写重置缓冲与计数并按上界裁剪（预填超界场景）。TDD：单测（纯函数解析口径、淘汰保留最近 N、滚动锚定双向、累计 start 连续、hasMore/到底信号与淘汰正交、data 替换重置、非法值提示、非 infinite 零效果）+ qa-regression e2e（真实浏览器滚完整链：缓冲收敛上界/累计 120、start 序列 30/60/90、视口末行=行119、滚动链无损、console 零告警）；zh/en 文档（infinite 节缓冲上界段 + 既有「无上界」已知限制改写）+ API 表同步。
- **`oas-table` server 分组空值组表达**：宿主分组行的 `groupKey` 空串 / `null` / `undefined` = **合法空值组**——组行形态保留（键归一为空串），渲染走既有「（空）」组文案（`table.groupEmpty` i18n，与本地分组同一份），聚合照常，不再剔除/降级为数据行；空值组键参与折叠态标识（同键共享语义与本地分组一致）。无效键收窄为「非字符串且非空值」（数值/布尔/对象）——仍降级按数据行 + 一次性 devWarn（数据不丢）；缺 `kind` / `kind:'data'` 的数据行与无效 `kind` 值行为不变。TDD：单测（数据层分区三形态空值组/文案注入/非字符串降级计数、组件层「（空）」组头 + 聚合渲染 + 折叠可用 + 零告警 + 无效键降级提示）+ qa-regression e2e（真实浏览器：三形态空值组渲染、聚合列值、折叠对照、console 零告警）；zh/en 文档（服务端分组协议 groupKey 字段说明 + kind 保留字段提示）+ API 描述同步。
- **`oas-table` server 全表合计行（`summary-values`）**：`summary-scope="all"` 在 `row-model="server"` / `infinite` 形态**不再禁用**——宿主经 `summary-values` 属性（JSON 对象：列 key → 宿主计算好的合计值，数值/字符串）提供全量合计时，合计行按宿主值渲染（与本地合计行同一渲染通道：列布局一致、无值列留空、非法形态的值忽略）；未提供/非法 JSON 行为 = 现状（scope=all 禁用 + 一次性提示，非法值另一次性可诊断提示）。`scope="page"` 页内小计不受影响（仍走本地聚合）；client 形态忽略该属性（本地聚合权威，零漂移）；i18n 不新增 key（复用合计行现有文案）。TDD：单测（宿主值渲染/无值列留空/未提供=现状/非法 JSON/非对象 JSON/scope=page 不受影响/client 零漂移/与分组协议不冲突 + infinite 同口径）+ qa-regression e2e（真实浏览器：合计行按宿主值渲染、受控改写更新、移除回现状、console 零 error）；zh/en 文档（合计范围节提示 + 能力闸门表改写）+ API 表同步。
- **`oas-table` 双形态批（数据层公开 headless + 渲染扩展点完整化）**：行模型管道抽为零 DOM 依赖纯函数并公开独立入口——`@oas-ui/ui/data/table/model`（helper 型 L3，显式 import）：`computeRowModel` 一次算齐 过滤 → 排序 → 分页切片 → 分组 → 展平 → 可见集（输出 `pageRows` / `roots` / `total` / `pageCount` / `clampedCurrent` / `flat` / `visible`），分段纯函数（`parseFilterValues` / `matchesFilters` / `resolveSorts` / `computeDisplayRoots` / `buildFlat` / `visibleFlat` / `compareRows`）可独立组合，i18n 文案参数注入（运行闭包不含组件本体 / core / i18n）；实现居 `model-core/`，**组件接线同源**——`oas-table` 内部行变换静态 import 同一份实现（组件壳只做属性读取、副作用写回与 DOM 装配；`current` 超页钳制等副作用留壳层，纯函数只返回 `clampedCurrent` 建议值），同一份输入喂组件或 headless 得到同一行集与行序，不会各算各的（金本位 + 全量测试守护零漂移）；类型面（`SortState` / `FlatRow`）随数据层公开，组件侧 re-export 保持既有导入不变；零 DOM 依赖由 node 环境单测守护（`@vitest-environment node`，node / worker / SSR 直接 import 可跑、输入数组不被修改）；headless 入口独立预算档（首档实测 gzip 4.3 KB / 8 文件，定档 5 KB），入口壳不进 L1 / CDN union（实现随组件链进族包——同源搬迁非重复打包，组件消费者零额外体积；table 默认链预算重定档 74 → 84 KB，实测 73.0 KB，增量为 preserveModules 拆分、真实 bundler 下中性）。`structural-render`（注册型 L3）四结构槽补全为七槽壳协议——新增空态（`empty`）/ loading 行（`loading`，ctx 含 `text` 内置文案可复用）/ 分页器（`pagination`，ctx 含 `current` / `pageCount` / `total` / `pageSize`）三槽：调用时机与既有四槽同契约（默认装配完成后调用——装饰在内、结构在外；未注册零调用零漂移，ctx 连同 api 对象都不构造；分页器槽覆盖含 loading / empty 早退路径的全量渲染出口，分页未开启不调、虚拟滚动帧不重调）；七槽 ctx 统一携带 `api` 操作面——只读查询 `isSelected`（读 selected 属性实时判定）/ `isEditing`（读渲染 DOM 编辑标记，可限行限列）调用时刻恒为最新值（选择局部补丁等不重跑钩子的路径下依然准确）+ 受控操作 `toggleExpand`（既有 expanded 写回通道 + `oas-expand` 上报，visual-proto / windowed 树形同口径只报意图）/ 分页器槽扩展 `gotoPage`（写 `current` 属性与内置翻页同语义，超页既有钳制写回、非有限数 no-op）——全部走组件公开通道，不暴露私有状态；钩子抛错守卫捕获（同槽同错 devWarn 一次、渲染继续）。双形态文档：zh/en table.md 新增「三档用法选择指南」（开箱即用默认组件 / 自定义外观七槽 / 只要数据与状态 headless——每档一句适用与边界：headless 档交互与 A11y 由你负责、扩展点档容器与行为归组件）并与服务端数据方案选用决策表互链、headless 数据层用法节（`computeRowModel` 最小示例 + 与组件形态同源说明 + 真跑 demo）、structural-render 七槽协议文档（七槽总表 + ctx.api 操作面用法与边界速查 + 槽位接管与虚拟滚动/编辑/选择/打印/windowed 的交互边界 + ctx.api 实时查询真点 demo）；架构文档补「table 双形态（数据层公开 + 渲染扩展点）」节（分层单向依赖 / 单一真相源 / 两个公开入口 / 扩展点协议定位 / 触发式后续不写入承诺）。L3 登记 `tableModel`（helper 型，measured；perf:size 结构门禁全绿：Pro 零泄漏 / L1 包含 / 族包包含）。
- **`oas-table` server 行模型（`row-model="server"`，服务端分页取数协议）**：`row-model` 属性三档——`client`（缺省，现状不变）/ `server`（服务端持有全量：`data` 为宿主切好的当前页切片，需与 `total` 外部分页形态配合，本地过滤/排序整体跳过、data 原样渲染）/ 与 `windowed` 同开时 windowed 优先（互斥告警一次，server 忽略）。取数协议 `oas-rows-request`（`detail: { requestId, start, end, sortModel, filterValues, reason, totalKnown }`）：requestId 组件内单调递增供宿主守卫晚到响应；同值状态写去重不重发；排序/过滤/页大小变更先重置 `current=1` 再派（原因分别为 sort/filter/paginate，纯翻页不重置）；filter-values 以键排序后签名（宿主不同键序写同值过滤不误判重发）。请求在途内建 loading 行（无需宿主 loading 属性）；失败经 `reportRowsError({ requestId, reason?, error? })` 通知（requestId 与在途序号匹配才生效，晚到旧失败静默丢弃并一次性提示序号守卫）——同步派发 `oas-rows-error` + 显示内建错误条（`role="alert"`，重试按钮调 `refreshRows()` 强刷；`reason='refresh'` 绕过同值去重）。模式切换健壮性：退出 server 形态（切 client / total 移除）复位在途 loading/失败条/请求状态，回切重新发起 init；同值 total 回填清态立即生效（不走增量快路径）。能力闸门矩阵（均 devWarn 一次）：导出/打印仅当前页切片（不阻断）、合计 `scope=all` 禁用、分组禁用、行拖拽禁用、列拖拽写回拦截（列设置面板移动按钮同步 disabled + aria-disabled，程序化恢复持久化列序同样被拦）、merge/span-method 跳过本地合并；ARIA 行数口径对齐全量语义（`aria-rowcount` 用 `total`、行 `aria-rowindex` 含页偏移，`data-row-index` 保持页内序不影响 range/编辑页内语义）。前提告警（缺 `total`）经微任务复核后落一次——框架宿主逐属性赋值的瞬时前提空窗不误报。宿主侧取数 helper `createServerSource`（`@oas-ui/ui/data/table/advanced` 同族导出：协议监听 / requestId 校验 / abort 在途 / 失败上报内建，`fetchRows` 返回 `{ rows, total }` 自动回写 total，`refresh()` / `destroy()` 生命周期）；zh/en 文档配方区新增 server 模式配方、四套服务端数据方案选用决策表与能力闸门对照。失败上报幂等口径：同序号重复上报幂等忽略，成功回填不占用序号（回填后同序号首次失败仍生效，可感知可重试）。i18n ×16（`table.loadFailed` / `table.retry`）。
- **`oas-table` 无限滚动（`infinite` + cursor 分页）**：`infinite` 布尔属性（与 `pagination` / `windowed` 同开时按既定优先级回落并 devWarn 一次）——滚动接近底部自动请求下一块（`oas-rows-request` 的 `reason` 增加 `'load-more'`，`detail` 携带 `cursor`——上次 `appendRows` 记录的游标原样回传；`start`/`end` 为已装载行数、`totalKnown` 随 `total` 在场性）。回填走公开方法 **`appendRows(rows, options?: { cursor?, total?, requestId? })`**（追加语义，与 `data` 属性的替换/重置语义区分）：空数组 = 「没有更多」信号（停止触底触发 + 渲染「已到底」提示行）；`options.cursor` 记录游标；`options.total` 同步 `total` 属性与 `aria-rowcount`；`options.requestId` 提供时组件做序号守卫（晚到旧响应静默丢弃、同序号重复回填幂等忽略，各一次性 devWarn——双监听/晚到竞态由组件兜底），不传为自由通道。`total` 可选（未知总数场景以 `totalKnown=false` 运行，到底以宿主空块信号为准）；`aria-rowcount` 用已知 total（未知省略）、在途装载 `aria-busy` 同步、行 `aria-rowindex` = 装载序 + 1；排序/过滤/页大小变更自动重置装载缓冲（清已装载行、游标与到底信号）再请求首块，`data` 属性写 = 重置装载缓冲，`refreshRows({ purge: true })` = 重置 + 重发首块。在途视觉：已装载 > 0 时 loading 行追加在已装载行之后（复用 `part="loading-row"` 与 `loading` 结构槽），首载/空装载走全表 loading；失败通道与 server 模式共用（`reportRowsError` + 内建错误条 + 重试）。与虚拟滚动（`height`）可叠加（已装载缓冲整体走既有虚拟化窗口）；能力闸门与 server 模式同口径（导出/打印仅已装载数据、合计 `scope=all` 禁用、分组/行拖拽禁用、merge/span-method 跳过、填充柄/区域选择装载序相对语义）；已知限制：已装载缓冲随滚动线性增长（DOM 受限虚拟化、数据缓冲无上界），超长会话由宿主经到底信号 / `refreshRows()` 收敛。zh/en 文档（配方 + 请求协议 + 回填通道）+ e2e 回归。
- **`oas-table` 服务端分组/聚合（`row-model="server"` × `group-by` 宿主分组行协议）**：server 形态下 `group-by` 在场 = 宿主分组——请求 `detail` 增加 `groupBy`（当前分组键，无 `group-by` 不携带），分组键变更派 `reason='group'` 请求并重置页码；宿主按 `detail.groupBy` 返回**混合行数组**（`data` 回填），组件按宿主顺序渲染（不在组件内分组/排序，含层级顺序）：组行 `{ kind:'group', groupKey, groupLabel?, groupCount?, depth?, aggregates? }` + 数据行（无 `kind` 或 `kind:'data'`）。`kind` 为协议保留字段（宿主数据若以 `kind` 承载业务字段建议改列名；`kind:'group'` 但 `groupKey` 无效的行按数据行渲染——数据不丢，devWarn 一次提示）。组行复用既有分节头视觉（折叠箭头 + 文案 + 计数，`groupCount` 缺省不显示计数），`depth>0` 按树形同款公式缩进（病态大值钳制上限 20）；折叠在已装载行内本地过滤（`collapsedGroups`，点击箭头只重渲染不触发重取；层级分组折叠顶层组连同子组行一并隐藏——`depth=0` 时与本地单层分组折叠语义逐字节等价）。聚合：组行行内字段 `aggregates`（列 key → 宿主计算好的数值/字符串，组件不本地聚合不二次格式化），列定义 `aggregate: true` 指定该列显示组行聚合——**按列形态为表级判定**（列定义存在 aggregate 列时同表组行形态统一）：label 格覆盖前导附加列（行拖拽/勾选）+ 首个聚合列之前的叶子列，聚合列起逐格渲染（有值显示宿主值、无值留空，`data-col`/`part="cell"` 与数据行同口径——精确口径：`data-col` 两边恒有；`part` 在数据行格子仅 rowClass 钩子在场时才写、聚合格恒写，属无副作用附加，宿主 `::part(cell)` 选择器两者皆可命中，尾部展开列补占位格——格子几何与数据行同构，含可展开行场景列位不错位）；列对齐沿用列 `align` / 数值类型右对齐惯例。`total` 只计数据行（组行是装饰行不计入，分页页数/页码按数据行推导）。`infinite` 同开时分组禁用（devWarn 一次 + 请求不携带 `groupBy`）；`windowed` 既有禁用不变；client 本地分组零漂移（无 server 形态时 `group-by` / aggregate 列行为逐字节不变）。zh/en 文档（协议字段表 + kind 保留字段说明 + live demo）+ 纯函数单测（分区/聚合取值/层级折叠差分固化）+ e2e（混合行渲染/按列聚合几何/折叠不重取/虚拟窗口/dark token）。
- **`oas-table` server 取数 helper 数据层缓存（`createServerSource`；**默认行为变更：升级后同一查询翻页往返不再重调 `fetchRows`，调用频率降低——需要旧行为请 `cache: false`）**：helper 内建查询级缓存，默认启用——键 = 完整查询（`start` / `end` / `sortModel` / `filterValues` / `groupBy` / `cursor`，与请求原因无关：`init` / `sort` / `filter` / `paginate` / `group` 翻页往返命中同一条目）；TTL 内命中直接回填不调 `fetchRows`；`cache: { ttlMs }` 毫秒级（默认 300000 = 5 分钟；`0` = 不缓存；负数 / NaN 提示一次回退默认）、`{ maxEntries }` 条目上界（默认 200，LRU：命中重排写入序、超界淘汰最旧、过期条目命中即删）、`{ staleWhileRevalidate: true }` 后台刷新（过期命中先回填陈旧值再后台重取，两阶段可见）；同键在途合并（复用同一 Promise 不重复 fetch）；失败 / 中止不写缓存（失败页翻回即重试）；后台结果按实例 epoch 写缓存（`refresh({ purge })` / `destroy()` 递增拦截过期写入——后台期间翻页回翻命中后台新值；purge 时刻在途结果不污染 purge 后缓存），回填仍按 requestId 最新；`refresh()` 无参绕过缓存强制重取并更新缓存、`refresh({ purge: true })` 清空全部缓存后强制重取、`destroy()` 清缓存与在途登记并中止全部在途（含 SWR 背景）；`fetchRows` 入参补齐 `groupBy` / `cursor` 原样透传（契约在 helper 侧补齐，两者参与缓存键）；适用面：helper 仅服务「服务端分页/分组」形态，与 `infinite` 组合不适用（整页覆盖回填与 `appendRows` 追加语义冲突）；命中回填的 `total` 随条目回写（页响应字段，跨页数据变化时页数可能回跳——需强一致用 purge）。zh/en 文档（数据层缓存节 + 语义速查 + 适用面声明）+ 纯逻辑单测（签名含分组维度 / 上界淘汰 / LRU / ttlMs 语义）+ 集成单测（往返命中 / SWR 两阶段 / epoch 写缓存分层）+ e2e（翻页往返命中不重调 / purge 全重取 / 分组键维度回切命中）。
- **`oas-table` 渲染组织：分批渲染（时间切片，`render-chunk`）**——超大非虚拟表格的首帧可用性：`render-chunk="N"`（合法正整数）开启分批渲染——首帧同步渲染前 N 行让表格立即可见，其余行经 `requestAnimationFrame` 逐帧追加（每帧 N 行）直至完整；缺省 / `0` / 非法值保持现有全量同步渲染，行为零漂移（缺省路径金本位全量测试守护）；`height` 虚拟滚动下不适用（虚拟即窗口渲染，同开告警一次并忽略）。不变式：追加只在尾部——全量重渲染完成后恢复原滚动位置（分批期间真实滚动与程序化写入优先，普通点击不误判为滚动）；选择 / 行内编辑不受分批影响；`aria-rowcount` 首帧即写全量行数（读屏播报与最终一致）；数据更新（排序 / 过滤 / 翻页 / 换数据）取消旧分批代次（rAF 句柄 + 代次守卫双保险）并重新开始；断连取消未完成分批；分组 / 树形 / 展开行随展示序列切段（结构渲染逐行回调与全量渲染同口径）；合计行、infinite 底部状态行与 merge 列归并末帧落位（merge 需完整连续行序列，末帧一次归并与全量渲染同结果）；分批期间变更选择 / 展开，后续批次按当时的值落位（已渲染行走行级补丁快路径）；SSR 快照等无 rAF 环境自动回落全量同步渲染。zh/en table.md 新增「渲染组织（时间切片）」章节（属性 / 适用场景 / 与虚拟滚动的区别 / 交互保证 + 2000 行 live demo）+ API 表；单测 14 条（fake rAF：首帧 chunk 数 / 逐帧追加 / 代次取消 / 断连取消 / 缺省零漂移 / 虚拟同开告警 / 中途选择变更 / 分组与结构槽同口径 / merge 末帧归并 / 合计末帧落位）+ qa-regression e2e 6 条（chromium / firefox / webkit：2000 行首帧 200 → 逐帧至全量、滚动可用、A11y、console 零告警；虚拟同开接管面）。table 链实测 77.1 KB / 预算 85 KB（预警线 76.5 KB 被本批增量顶穿，重定档随发布流程归因处理）
- **`oas-table` server 模式导出全量 + 列序持久化契约**：新增 **`exportRows(rows, options?)`** 公开方法——宿主经 `oas-rows-request` 自行取回全量数据后调用（server / infinite 导出全量通道，与导出当前展示集的 `exportData()` 互不干扰）：行集 = 传入 `rows`（行序 = 数组序），列取当前有效列（与页面导出口径一致：列序跟随 / `actions` 列剔除 / `serialNumber` 列按传入集内行序编号）；`options.format` 缺省 `'csv'`（`'excel'` 走 SpreadsheetML 下载，`'clipboard'` 生成 TSV 写系统剪贴板——剪贴板不可用时静默降级、仍返回文本由宿主自行处理）；`options.filename` 配文件名（csv / excel 通道）；不经「仅已装载」闸门（数据由宿主负责取全），与 `exportData()` 同派 `oas-export`（clipboard 通道 `fileName` 为空串）。导出按钮与 `exportData()` 在 server / infinite 下仍只导出已装载数据（devWarn 文案更新为指向 exportRows 配方）。**列序持久化契约**：server 行模型 / infinite 下 `setColumnOrder()` 一律放行（契约：列序是展示态，与服务端行序无关）——写回 column-keys + 派发 oas-column-order，与 client 同语义（无闸门、无告警）；列设置面板触屏移动按钮恢复可用（`columnReorderGate` 闸门契约随拦截一并移除——按钮可用性只由边界位决定）；宿主初始化恢复持久化列序的程序化调用同样生效（推荐配方：监听 oas-column-order 存储 → 初始化 setColumnOrder 恢复）。仅行拖拽（行顺序）在服务端取数形态下保持禁用 + devWarn。闸门矩阵（源码能力闸门总表 + zh/en table.md 闸门对照）列拖拽行从「禁用」改为「支持（展示态）」，行拖拽保持禁用；client 导出 / 列序路径零变化（金本位全量测试守护）。zh/en table.md（server 模式导出全量配方 + 闸门矩阵 + 边界节 + API 表）+ api-descriptions + 单测（exportRows csv/excel/clipboard 三通道 + 列序跟随 + serialNumber 集内行序 + server 模式零闸门告警 + 空集 + 与 exportData 互不干扰；server / infinite 列序放行 + 按钮可用 + 程序化恢复生效 + client 对照）。
- **oas-chips-input（form 族，收件人/标签式输入）**：粘贴自动拆分（分号/逗号/换行/空白）、Enter/逗号/分号成 chip、Backspace 回编辑上一 chip、chip 单独删除；邮箱内联校验（非法 chip 红描边 + `oas-invalid`，不拦截提交语义）；`value` 双通道（字符串数组）、`max` 上限（`oas-exceed-limit`）、重复去重（一次 devWarn）；blur 提交不抢焦点（仅键盘路径回焦）；i18n ×16；SSR 客户端专属（NOT_SSR pending 登记）。
- **oas-scanner（data 族，相机扫码）**：`active` 属性驱动 getUserMedia 相机预览 + 原生 `BarcodeDetector` 逐帧识别（不引第三方解码库），命中派发 `oas-scan`（detail `{ value, format? }`，1200ms 节流自动继续）；无 `BarcodeDetector`/权限被拒/相机错误自动降级手动输入模式（`manual` 属性可显式开启），`oas-error`（detail `{ code: 'not-supported' | 'permission' | 'camera' }`）幂等派发；停止/断连关流零泄漏（会话 epoch 防 stop→start 竞态孤儿流）；i18n ×16；SSR 客户端专属（NOT_SSR 登记）。
- **oas-signature（data 族，签名板）**：canvas 笔迹捕获（pointer 事件/touch-action none/DPR 倍率/token 实色解析/主题 observer 重绘/resize 保留笔迹）；`value`（dataURL 双通道可受控）/`pen-size`/`pen-color`/`height`/`disabled`/`readonly`/`clearable`；`oas-change`（笔画结束派发，幂等）+ `clear()`/`toDataURL()`；多指 pointerId 过滤、单点不成笔（防误触假签名）；aria-live 状态播报；forced-colors 限制文档注明；SSR 客户端专属（NOT_SSR 登记）。

- **导航形态组合 guide 页补齐其余 5 个形态（zh/en 同构、文案各自原创命名、全 live demo）**：浮岛顶栏（`oas-app-bar` `position="floating"` + `elevated` 通栏伸展，舞台以宿主级 `position: absolute` 复位 fixed——圆角/投影/留边保留且不破坏 dropdown 浮层视口坐标定位；DemoBlock body 是 flex-wrap 容器，shell 必须显式 `width: 100%` 否则 fit-content 压窄触发 actions 溢出收纳死锁——ResizeObserver 只监听宿主宽度不会自愈）、经典浅色顶栏（默认 static 全宽贴边 + 宿主补底部分隔线，与浮岛版只差属性）、展开侧栏 272px（header 搜索 + 徽标菜单 + footer 试用卡与偏好区 + 折叠/展开往返 + Dark mode `oas-switch` 切容器 `data-theme` 作用域）、slim 图标轨 68px（`collapsed` + `expand-on-hover` 悬停临时展开 + `::part(foot)` 页脚头像透出）、暗色企业版 272px（容器 `data-theme="dark"` 切 token 作用域——皮肤画廊同款机制，零硬编码色值）；页面占位句改为形态锚点导航。对比度配套修复（demo 侧变量覆写，不动组件源码）：sidebar 徽标 `--oas-sidebar-badge-*` 按主题分支（light 加深主色+白字 / dark 亮主色+深字，站点暗色主题下混黑中灰蓝+深字仅 ~3.0 的漏网分支已补）、侧栏底色换 `--oas-color-bg` + 分隔线（缺省 bg-hover 上 secondary 文字实测 4.39）、footer 偏好行文字改 primary。qa-regression 追加 6 条 e2e（zh 5 形态 + en 页采样：形态契约 floating 圆角/投影/通栏留边、static 全宽/无圆角/分隔线、272px、64px 折叠（width 过渡用 poll）、68px 轨道、暗色 `--oas-color-bg` 换值 + 侧栏暗底；交互：受控菜单/铃铛已读/下拉浮层/折叠展开/开关可逆/悬停展开回落；console 零报错）；a11y 对比度基线补录 navigation-patterns 双语页（kbd ⌘ abbr 与 input 的无法评分节点为组件级已知现象，kbd.html/input.html 组件页基线同款）与此前批次遗漏的 8 个新页条目；文档站侧栏「指南」组（zh/en）加 `collapsed: false` 可折叠。
- **SSR Firefox DSD 批**：**`@oas-ui/ssr/polyfill` 新公开子路径**（packages/ssr/package.json exports 登记；原创实现：setHTMLUnsafe 特性探测避开 Chromium 告警坑、递归嵌套 DSD、幂等、import 即自动执行）+ 双 fixture Firefox 严格验证（Nuxt chunk 序 + Next head 经典脚本注入——App Router 实测 layout 注入不可行、自托管 server 改写文档响应是唯一确定性路径；三用例：head 顺序严格断言/原生 DSD 透明水合/运行期注入+polyfill 幂等）+ ssr.md 浏览器支持矩阵（立项前提「Firefox 不支持 DSD」经三引擎矩阵实测证伪——原生 DSD 只在文档解析期生效、片段解析任何引擎都不挂载，polyfill 的真实定位是运行期注入伴侣）。
- **SSR 运行时边界口径**：核实 `@oas-ui/ssr` 发布产物自身零 `node:` 内置模块依赖（唯一 `process.env.NODE_ENV` 读取，Edge Runtime 均有 polyfill），ssr.md 白名单与边界节补 Edge Runtime 边界条——运行时依赖 happy-dom 无 browser/edge 构建、静态引入约 14 个 Node 内置模块，Edge 部署属集成级工作（先 spike 打包验证路径），诚实标注 Node 为一等支持运行时。
- **SSR 生产化口径（缓存与高并发宿主侧配方）**：交叉复审定案——库不内置缓存与进程架构（主流渲染库同款边界：渲染器保持无状态纯函数，片段缓存/CDN/worker 池归宿主）；ssr.md zh/en 补「缓存与高并发」节：确定性可缓存的事实与缓存键组成（含快照版本失效）、时间相关组件不缓存清单（relative-time/countdown/calendar/date-picker/gantt/scheduler）、高 QPS 用 worker 池/多副本扩展的配方与实测基准（消息行 ~1.4ms、千行 table ~139ms 单机单次）。Edge 运行时、库级缓存、库内置 worker 池三项立项候选据此销项/变形。
- **导航形态组合 guide 页（zh/en）**：跨组件导航配方集首版——双轨分裂侧栏 live demo（左轨 `collapsed` 68px 工作区头像轨 + 右面板 272px 分组导航 + 存储进度卡，受控联动真实可点）；明确「双轨是组合形态、库不提供单件」的口径；qa-regression e2e 固化（宽度契约/受控写回/页脚透出/铃铛已读/console 零报错）。
- **`oas-gantt` 任务网格面板批（`task-columns` 声明式多列 + `checkable` 复选列 + 列头行）**：`task-columns`（JSON 数组，与 oas-table `columns` 契约同构——`{key, title?, width?, align?}`，key 指向 GanttTask 任意字段含自定义字段，缺省 title 用 key，width 定宽或剩余均分，非法输入 devWarn 一次回落单列）+ `checkable` 复选列（新 CSS 变量 `--oas-gantt-check-width` 缺省 32px；列头全选/半选三态；行复选与既有 `selection` property / `oas-selection-change` 双向同步，不新增事件名；windowed 下全选作用于已装载切片并同步 title 与读屏名）；行高与横条同源（单滚动容器/单虚拟窗口，零同步胶水）；表头 `grid → row → columnheader` 合法链（axe 零违规）；`template[slot=row]` 优先（表头同步回落单列）；`show-effort` 与 `task-columns` 同开时网格优先（保留 effort 列需显式声明 `{"key":"effort"}`）；缺省无 `task-columns` 单列形态零漂移；RTL 逻辑属性/暗色 token/forced-colors 横断面沿用；演进口径写死（排序/过滤将来复用 table/model 管道，禁第二套行模型）；工单排产形态 demo（zh/en）+ e2e 三引擎；i18n ×16（`gantt.selectAll` / `gantt.selectAllLoaded`）；gantt 链 74.4 KB / 预算 80（超预警线 72，归因全为真实特性）。单测 29 新增。

### 增强

- **oas-kanban**：`collapsible`（在场 opt-in，默认关零变化）——列头折叠钮/窄条（列名+卡片数）/点击展开 + `oas-collapse-change`；`collapsed-columns` 受控属性补交付（JSON key 数组，折叠集合受控通道 + echo 回写短路——同值回写不重建板体、键盘焦点保持）；列底 `summary` 合计行（缺席不渲染）；i18n ×16。
- **oas-list / oas-sidebar**：键盘重排——焦点条目 Alt+↑/↓ 逐条移动（焦点跟随防失焦）+ `oas-reorder`（detail `{ index, from, to, key? }`）+ `oas-change` 新序；`aria-keyshortcuts` 声明；新增条目 `disabled`（墙口径：键盘/拖拽同口径不可移动、不作为落点）。
- **oas-comment**：内置输入行（Enter 提交/Shift+Enter 换行/IME 防护，`oas-submit` detail `{ text }`，`inputtable="false"` 关闭，数据驱动写回）；resolve 态（`resolved` 弱色划线 token 化、`resolvable` 触发钮、`oas-resolve` 受控派发）；i18n ×16。
- **oas-upload**：`capture` 属性透传 file input（`user`/`environment`/在场=`user`/`"false"` 不输出），移动端直调相机。
- **oas-code**：高亮语言扩充 bash/shell、python、sql、diff、markdown、yaml（别名 sh/md/py/yml 归一；既有正则架构内扩展，零第三方库）。
- **oas-countdown**：后台标签记账语义验证固化（时间戳记账不漂移，fake timers 单测 ×3 + 文档注明；零实现改动）。
- **oas-equation**：`editable` 编辑实时预览（textarea 编辑态、200ms 节流预览、Esc 取消恢复原值、渲染失败回退源码 + 一次性 devWarn、value 双通道）；编辑态进出派发 `oas-editing`（detail `{ editing }`），提交/取消派发 `oas-change` / `oas-cancel`（detail `{ value }`）；i18n ×16。
- **oas-scheduler**：新属性 `conflict-check`（在场 opt-in）——同日同时段重叠检测（半开区间纯函数，与车道布局同构）+ `.event.conflict` 视觉标记（danger token）+ `oas-event-conflict` 幂等事件（detail `{ id, conflicts: string[] }`，先写签名再派发，消解发空数组）；时刻块补键盘路径（←/→ 整天改期 RTL 镜像、Alt+←/→ 缩放 end ±15min、aria-keyshortcuts）；i18n `scheduler.conflict` ×16。
- **oas-chart**：新图型 `horizontal-bar`（数值轴底部、分类标签左缘、RTL 不镜像）；`options.tooltip` 布尔（默认关，原生 `<title>` 默认边界不变）+ property `tooltipFormatter` 开启 shadow 单例浮层（`part="tooltip"`，反色 token，computePosition 定位）+ `oas-chart-tooltip` 事件宿主可 `preventDefault()` 接管；forced-colors 浮层兜底；i18n `chart.horizontal-bar` ×16。
- **`@oas-ui/theme` 新语义 token `--oas-color-danger-soft`（light / dark / high-contrast 三档，danger 12% 混合底）**：`oas-table` 编辑校验失败单元格底色与 server 失败条底色改引该 token（替代组件内联 `color-mix` 兜底表达式）——宿主覆写一处生效，主题分支不再漂移。
- **`oas-table` `createServerSource` 重复创建 dev 提示**：同一元素重复创建第二个 source 时 dev 环境提示（每次重复创建各提示一次，不阻断、照常返回新实例；`destroy()` 解除登记后重建无告警）——双监听双取数不再静默发生；生产环境告警静默，行为不变。
- **`oas-table` `createServerSource` × infinite 组合提示**：创建时检测到 `infinite` 属性即 devWarn 一次（不阻断、不 throw）——整页 `data` 覆盖回填与 `appendRows` 追加语义冲突；infinite 形态不要创建此 helper，由宿主自管 `oas-rows-request` 取数，关闭缓存不能消解该冲突。

### 修复

- **`oas-json-viewer` / `oas-diff-viewer` 普通间距改 token（视觉几何不变）**：3 处直接像素间距改走 `--oas-space-*`——json-viewer 占位块与错误块 `padding: 12px` → `var(--oas-space-3)`（各 1 处）、diff-viewer 空态 `padding: 32px 16px` → `var(--oas-space-6) var(--oas-space-4)`；对应 token 值与原子面逐档相等（12 / 16 / 32px），渲染几何零变化，缩放下随 token 体系生效。
- **`oas-table` 缓冲上界私有方法改名（消公开属性撞名守卫）**：`max-loaded-rows` 的 camelCase `maxLoadedRows` 撞同类私有方法 `maxLoadedRows()` 与私有 flag——框架按「key in el」走 property 写入会以 own property 遮蔽原型成员（`collision-guard` 撞名守卫红线）；私有方法/flag 改名 `maxBufferRows` 消撞，公开属性名 `max-loaded-rows` 不变。
- **`oas-table` 分批渲染组合边界**：print 媒体下旁路分批、全量同步渲染（打印快照不再只含首帧），退出后恢复分批配置并取消在途代次；全量重渲染末帧恢复保存的滚动位置，无真实手势 / 主动写入时沿用尚未落位的滚动目标（含连续渲染），真实滚动 / 滚动条 / 键盘滚动优先，普通点击与触屏 tap 不误判为滚动。单测覆盖垫高、末帧恢复、代次与手势守卫，e2e 固化排序中真实点击、print 往返与 screen 恢复。
- **`oas-table` infinite 淘汰后行号坐标统一**：`max-loaded-rows` 淘汰最旧行后，保留行不再从 0 重编号——`data-row-index`、事件与结构槽 `rowIndex`、`aria-rowindex`、展示集快照统一采用累计装载坐标；非虚拟、分批、本地虚拟与 range 按行键选择同口径，`flatIndexByKey` 仍为缓冲内下标；`data` 替换按新累计计数，排序 / refresh 重置后从 0 起算。
- **`oas-table` server 分组固定列与深滚裁切修复**：组行聚合格复用数据列 sticky 偏移（左右固定列与累计偏移同口径）；跨固定区与非固定区的 label 拆为固定区内容格 + 非固定续格，避免单一 colspan 吸附格被行盒钳制导致组名裁切；无 fixed-left 前缀时勾选等附加列仅空占位吸附，组名不挤入附加列。ΣcolSpan 保持闭合，client 本地分组零漂移；深滚 e2e、亮暗计算色断言与人工截图核对。

- **`oas-table` server 分组 × `column-virtual` 兼容（取代降级方案）**：此前该组合被判定为不兼容——列虚拟降级为普通渲染 + devWarn 一次（组行按列形态逐格渲染与数据行列窗口占位归并几何错位、聚合值落错列）；现组行与数据行**同源消费列窗口序列**（`columnWindowSequence` 输出）：label 格跨度按窗口内「前导附加列 + 首个聚合列前当前可见列」重算——遇占位格即止（label 不覆盖窗口外区域），横向滚动窗口切换时随 current 可见集重算、不跨窗口错位，ΣcolSpan 恒与数据行同构闭合；聚合列滚出窗口即不渲染、滚入恢复；首个可见列即聚合列时 label 并入首个真实列格（不占位格），折叠/展开交互不回退；`columnVirtualOn()` 移除 server 分组降级项（组合下零 devWarn）。零漂移面：client 本地分组 × column-virtual 组行恒全宽形态不变；server 无分组时列虚拟路径逐字节不变；数据行/表头路径零改动。TDD：单测（初始窗口逐格同构/ΣcolSpan 闭合、滚动窗口切换 label 重算双向、聚合列离场/入场、滚动态折叠可用、勾选前导列计入 label 跨度、labelSpan=0 退化 × 窗口、零降级告警）+ qa-regression e2e（真实浏览器 32 列宽表 + server 分组 + 横向滚动窗口切换 → 组行/数据行 colSpan 序列一致、聚合值正确、dark token 可读、console 零告警）；zh/en 文档（组合矩阵降级→兼容 + 窗口重算口径）+ api-descriptions 同步。
- **`oas-table` 编辑校验警示条文字色**：`.edit-error` 文字改用 danger 实底反色 token `--oas-color-text-on-danger`（警示条为 danger 实底，原文字色压实底 light 约 1.03:1、dark 约 1.00:1 不可读）——与失败重试按钮 hover 反色同一体系，light / dark 双档对比度达标，暗色随 token 自适应。
- **`oas-table` server 分组收尾小修（再审缺口/边界）**：① `column-virtual` × server 分组同开守卫——此前组行恒按全量叶子逐格渲染而数据行走列窗口占位归并，组合时组行/数据行格子几何错位（聚合值落错列）；现 `column-virtual` 判定加入「server 分组生效中」不兼容项（devWarn 一次），降级方向为关列虚拟保分组（分组是数据语义、列虚拟是性能优化），无 server 分组时列虚拟行为不变。② 组行 `labelSpan=0` 退化防御——首个叶子即聚合列且无 checkable/rowDrag 时无独立 label 空间，此前 `Math.max(1, 0)` 强凑 colSpan=1 使行宽比总列数多 1（ΣcolSpan 不闭合）；现该退化场景不渲染独立 label 格，label 内容（折叠钮/组标签/计数/depth 缩进）并入首个聚合格，行宽闭合且折叠交互不回退。③ 文档：聚合格 `part` 口径精确化（数据行格子仅在 rowClass 钩子在场时才有 part，组行聚合格恒写——属无副作用附加）；zh/en 同步。
- **`oas-message-scroller` 滚动条预留三件套（scrollbar-gutter 支撑 + padding 单口径 + JS 探测分流）**：视口 `scrollbar-gutter: stable`——滚动条不再遮盖 end 行头像/气泡；预留改 padding 单口径（修 Firefox 悬浮滚动条压内容）；JS 探测分流——经典滚动条零白缝、悬浮滚动条防遮挡。
- **`oas-message-row` 多内容子元素相贴**：content 容器补纵向 gap——多段气泡 / thinking 块+气泡不再相贴。
- **SSR 渲染确定性（`oas-segmented` uid name 不再进快照）**：radioName 的模块级自增 uid 回落此前经 `buildItem` / `syncSelection` 写进 SSR 快照——同属性两次 `renderToString` 输出不同（`oas-seg-1` vs `oas-seg-2`），违反渲染器「同一进程多次调用幂等」承诺（radio-group 早有 SSR 闸门，segmented 漏网）；对齐先例加 SSR 闸门——SSR 段跳过、水合后补写真实 name 恢复互斥；确定性门禁样本补带 options 的 segmented 触发面（防同类缺陷再逃红 Gate）。客户端行为零变化。
- **`oas-table` 编辑中点击关联 label 不再外点提交**：编辑态下点击关联 label（`label.control` / `htmlFor`）此前被外点提交逻辑误判——编辑被提交、未提交输入丢失、焦点丢失；现 label 关联豁免 + 焦点转发（点击 label 聚焦编辑器内部控件）；单测 + qa-regression e2e 固化。
- **遗留清理小修三件**：`oas-kanban` 折叠钮 `aria-label` 带列名（读屏可读）；`oas-chips-input` 全角分隔符（，/；/、）纳入粘贴拆分与成 chip 触发；`oas-equation` 移除 editable 时补派退出事件。
- **CSS 死规则清理（4 条例外对应规则，用户可见行为不变）**：未使用 CSS 类守卫逐条核对确认无 DOM 路径后删除——`oas-table` `.check`（复选列样式由 `.check-cell input` 覆盖）、`oas-json-viewer` `.meta` 与 `.row.active .meta`（行内只有 key / value / twisty 等类，无 meta 节点）、`oas-transfer` `.oas-vlist`（实际元素类名为 `vlist`，改名遗留）、`oas-inspector-section` `.extra-placeholder`（模板只有 `.extra` 容器，无该兄弟元素）；例外表由 5 条收敛为 1 条（仅保留 `oas-menu` `.arrow`——具名 helper 实参守卫不追踪）。
- **`oas-inspector-tabs` tab 按钮缺类名致胶囊与选中态全失效**：渲染 tab 时只写了 `part` / `role` / `dataset` / 文本，没有挂 `.tab`——样式表里 `.tab`（胶囊高度 / 圆角 / 内置微内距）、`.tab:hover`、`.tab:focus-visible`、`.tab[aria-selected='true']`（主色实底 + 反色文字）、`.tab[aria-disabled='true']`（弱化 + not-allowed）全部落空，用户只看到无样式文字按钮、切换时也没有任何视觉迁移。现补 `className = 'tab'`（事件与 ARIA 契约零变化），并从未使用 CSS 类例外表删除该条（6 → 5 条）；单测固化类名挂载，qa-regression e2e 以真实浏览器固化——选中/未选中背景色与文字色可区分、亮暗文字对比度 ≥4:1、点击后 `value` 反射 + `aria-selected` 迁移 + 底色跟随、hover 底、`focus-visible` 焦点环非 none、禁用态 0.6 透明度 + not-allowed 且点击不改 value、tab 条 axe 零 critical/serious、交互全程 console 零告警。

### 工程

- **源码卫生守卫三件套（`qa:audit:check` 新维度）**：新增未使用 CSS 类、魔法间距、孪生协议判定的防增量门禁（检测集中在 `scripts/qa/hygiene-guards.mjs`，用例同目录 `hygiene-guards.test.mjs`）——组件 `STYLE` 模板里定义却无任何 DOM 路径应用的类；margin / padding / gap 声明里的直接非零 px（`var()` / `calc()` / `clamp()` 等包裹的长度、0、百分比 / em / rem 不在范围）；`if` / `return` / 三元条件里跨函数或跨文件重复的复合属性协议判定（`getAttr` / `hasAttr` / `getAttribute` / `hasAttribute` + `&&` / `||`，归一化完全相同才报，不做模糊相似度）。真实候选逐条精确登记例外（file + class / property + value / predicate + count，均带 reason；同文件副本数变化会重新红灯），三条 `--max-*` 默认 0 = 零增量；守卫只读，不修改产品源码、不自动写例外或基线。i18n 死键沿用 `packages/i18n/src/slices/completeness.test.ts` 的 `EXPECTED_DEAD` 精确集合双向断言（新增 / 缺失都红），不重复建维度。**例外表现存候选逐条清账**：魔法间距里 24 条与间距 token 完全等值的声明（button xs 6px；carousel coarse 命中区 32 / 16 / 20 / 12px 及其负值镜像；diff-viewer gutter 与折叠钮 6 / 8px；gantt 浮标 4px；json-viewer 工具栏 / 搜索框 / 视图区 / 行内 6 / 8 / 4px；resource 图例 4px；table 筛选钮 4px；slider 刻度区 -6px）全部改走 `var(--oas-space-*)`（负值写 `calc(-1 * var(--oas-space-X))`），对应例外同步删除——魔法间距原始命中 121 → 97、例外 121 → 97，浏览器实测几何与原 px 逐档相等（carousel coarse 32 / 16 / -16px、diff-viewer 6 / 8px、json-viewer 6 / 8 / 4px、button xs 6px、slider -6px 等）。
- **构建期样式空白折叠（safe minify）**：`foldCssWhitespace`（引号状态机保护）——只做空行去重 + 引号外连续空白折叠，不改任何声明/选择器/值文本、引号内容逐字保留；产物 `cdn.js` gzip −16.4 KB（−2.2%）、全量 dist gzip 合计 −48 KB。金本位 + 全部样式源断言 + visual.spec（含 dark）零差异；语义等价证明（216 个样式源 277 段归一化对比 0 不一致）。
- **`oas-table` 内联样式抽取为 `style/` 模块**：组件内联 STYLE 抽取为 style/base 基础段 + style/features 特性段两模块（逐字节等价、零视觉变化）——纯内部重构，公开面零变化。
- **WebKit 时序用例治理**：过滤面板触屏 / auto-height 测量回填 / fill-handle 真指针拖拽 / 浮层编辑器四条用例改确定性语义等待与稳定几何——触屏固定坐标并显式断言命中前提、动态行高按长短行同帧真值轮询、填充柄在预览命中后松手、浮层编辑器等待编辑装饰与重建静默后恢复单次双击；去除固定 sleep 与重试动作，WebKit `grepInvert` 隔离全部移除。WebKit 四条 `repeat-each=5`、`retries=0` 共 20/20，Chromium / Firefox 同集合通过。
- **未引用内部导出报告（`qa:dead-exports`）**：新增只读报告命令，按包内 `index.ts` / `ssr.ts` 与 `package.json#exports` 反推公共入口，列出「非公共入口可达且全仓零引用」的内部导出候选（`--json` 结构化输出、`--only-runtime` 只看运行时导出）。报告型定位：不接 CI 与发布门禁、不设失败阈值、不自动删代码；候选只说明 `export` 可能不必要，清理需先排除扫描面之外的引用。
- **devWarn 文案去重**：resource period 截断提示抽为共享常量（level 引擎与组件实例各自去重、共用同一措辞），table 的 group-by / column-virtual 告警合并为统一去重通道；纯字面重复文案新增零重复回归断言（模板插值、常量引用、注释与字符串内容不计）。
- **孪生协议判定治理**：68 条既有重复判定（表单冻结/必填矩阵、浮层开关 gate、命令式 drawer/modal 生命周期、导航触发 gate、拖拽/重命名门禁等）按组件抽具名私有 helper 消除，例外表清零；helper 内部用单原子 `if` / `return` 分支，不把同一复合判定换个位置继续孪生，布尔语义与可观察行为保持不变（个别 gate 的操作数均为纯读取，求值先后不影响结果）。

所有显著变更记录于此。

## [2.6.7] - 2026-11-08

### 新增

- **`@oas-ui/ui/data/resource/level` 算法核子路径（`levelResources` 抽核，API 零漂移）**：数据契约/清洗层/纯日期函数抽至 `data/resource/model.ts`（`ResourceItem`/`ResourceTask`/`ResourceScale`/事件载荷 + `safeGet`/`isArraySafe`/`cloneCustom` 防抛清洗族 + `parseTaskDate`/`addDays`/`calendarDaysBetween`/`spansOf`/`periodCapacity`），均衡引擎抽至 `level/index.ts`（`levelResources` + shift/reassign 全套私有实现）；`oas-resource.ts` −820 行（3325→2505）改 re-export，`data/resource/index.ts` 导出表一字未动。唯一行为相关手术：`buildPeriods` 拆出无文案 `buildPeriodSpans`（引擎用，level 链不再依赖 formatToken/isoWeek 的 locale 设施），组件侧 `buildPeriods` 在其结果上补刻度文案（同一 cursor 推导，输出逐位一致）。迁移前后行为逐位不变（resource 全套 249 用例前后同绿）；独立子路径链实测 gzip 13.16 KB/7 文件（组件模块单文件 16.25 KB 起步，瘦身 −19%；组件本体 16.25→12.62 KB），L3 登记为 capability（桶 re-export 静态可达）+ 独立预算档 16 KB。冒烟单测 4（导出面/确定性/幂等/负例）。
- **`oas-table` 多行单元格三件套（D1-4）**：① **非虚拟多行**——不设 `height` 时长文本按列宽自然换行撑高，从「未验证」升为文档口径 + e2e 固化（斑马/hover/选中/合计/编辑浮层定位全过）。② **虚拟截断 + `wrap` 三态列定义**——修虚拟模式真缺口：td 原本无防护，长文本换行撑破 `row-height` 定高几何、滚动错位；现虚拟数据行默认单行不换行（`overflow hidden` 保几何），列定义 `wrap: true/false` 显式开口（true=定高内换行裁剪、false=单行省略），非虚拟缺省行为逐字节不变（零变化红线）。③ **`row-auto-height` 逐行动态行高**（注册型 L3 `@oas-ui/ui/data/table/auto-height`，实测 2.0 KB gzip / 预算 2.8 KB）：RO 逐行测量、未测行按 row-height 预估（滚动条长度先估计后收敛）、（行身份+行内偏移）锚定补偿视口不跳、tr 内联高 min 语义只增不减 + 轮询放行重测收敛变矮、编辑中的行豁免测量重建；`scrollToRow`/PageUp-Down 步进接动态几何；**windowed 混合模型**（切片内实测 + 切片外预估的拼接前缀和、像素相交的请求映射 `mapVisualWindowToDataDynamic`、高度修正后按需补派 oas-window-request）。**零 devWarn 新增原则**：三处候选排除经论证全部不成立或属错误归因——column-virtual 直组合受支持、merge 与虚拟互斥是既有边界不挂新告警、windowed 组合直接做掉（不留演进位）。核心接缝为零行为变化判空钩子（row-geometry 锚定数学随默认链，亚 KB 常数），`computeVirtualWindow` 原函数不动。单测 23（锚定数学 8 + 接缝 10 + 动态映射 4 + 探针轮转 1）+ e2e 真实 RO 测量回填收敛 + windowed 混合模型 e2e 宿主回填闭环 + zh/en 文档。
- **`oas-table` 虚拟模式 merge/span-method 跳过告警（修旧账）**：虚拟滚动下合并跳过曾完全静默（windowed 同款场景有告警）——对齐先例补一条 devWarn（渲染零变化，独立小提交）。

### 修复

- **`levelResources` 周末发散缺陷修复（跨度守卫，TDD）**：资源声明 `workdays:[1..5]`（5 天工作制）且 `capacity:1` 时，一个 10 天跨度任务（2026-03-02..03-11，横跨两个完整工作周段）会在 shift 均载中逐 period 后移**永不收敛**——任何落点窗口都必含零容量周末，任务被一路推到 maxIter（500 次迭代，实测漂移至 2027-07-15）。根因：任务跨度 > 资源最长连续工作日段时「全段空档」不存在。修法（最小守卫）：shift 受害者选择前按任务分配的资源判定——任务日历天数 > 该资源 workdays 循环回绕计的最长连续可用日段（[1..5]→5、[5,6,0]→3 跨周界正确、[0..6]→7）时，该任务不参与移动并 `devWarn` 一次（模块级去重，同既有 pure* 口径；文案硬编码中文，对齐组件内 15 处先例）；跨度可容的任务照常参与。天数按本地日历日口径计（`calendarDaysBetween`，跨 DST 不漂移，America/New_York 用例固化）。行为面：未声明 `workdays` 的资源零守卫（行为与引入前逐位一致）；正例 4 天任务（五..一）照常 3 次收敛。TDD：RED 复现（守卫用例固定断言漂移返回非空→实现后全绿）+ 守卫回归 5 用例（复现/正例/无守卫边界/跨周回绕/DST 防呆），resource 全套 258 用例绿。

- **`oas-table` 虚拟滚动下行高几何破坏**：长文本单元格换行撑高行（40px 行实测被撑 64px），滚动窗口与占位高度错位——现由虚拟默认截断规则根治（见上「多行单元格三件套」②）。

- **`oas-table` windowed × 树形懒装载（hasChildren 契约）**：windowed 切片行带 `hasChildren: true` 元数据即进入树形懒装载模式——点击树 toggle **只派发 `oas-expand`**（宿主控制 expanded/total/数据回填），子孙由宿主以**平铺行**（+ `depth` 缩进元数据）合并进切片重喂；**坐标口径 = 拍平数据行序**，与纯 windowed 完全同（children 行拍平后即普通数据行，不引入新坐标系；visual 协议保持可选优化）。嵌套 `children` 数组维持 legacy 忽略语义（不触发本模式、冗余数组照常告警）。新增公共方法 **`scrollToRow(key)`**（virtual/windowed 视口滚动到指定行，非视口形态/未命中返回 false）——windowed 树形**收起锚定**的宿主配方底座（锚定滚动走 scroll 通道，可能派发 reason='scroll' 的 oas-window-request）。一行同时带 hasChildren 与行内嵌 expand 字段时两通道并存（树 toggle 宿主控制、行尾展开钮本地展开）。模式按切片数据逐帧判定，全部 hasChildren 行消失即回落普通通道、残余 depth 元数据无残留视觉。**零变化红线**：非 windowed 路径与纯 windowed 无 hasChildren 场景行为逐字节不变（用例 4 锁 init 请求语义、既有全套回归绿）。单测用例 1–6b（toggle/缩进/事件反转/拍平行号/零变化/legacy 告警/scrollToRow 偏移）+ demo e2e 真实懒展开闭环（展开回填→拍平行号→滚底→收起锚定复位）+ zh/en 文档契约三件套。

- **`table/audit` 审计记录器（helper 型 L3，D1-2）**：订阅 `oas-edit` 事件流，按「行 key × 列」记录每次成功提交的修改（旧值 → 新值 + 原始形态 oldRawValue + 时间戳），供财务凭证审计 / 医疗记录 / 实验数据等「谁改了什么」追溯场景查询。与 `table/history`（撤销栈）正交：不回放、不撤销、不参与编辑链路；取消与未变更提交不产生记录。内存环形缓冲（默认 500 条可配 `limit`），不做持久化（跨会话归宿主落库）。`createAuditLog(host, { limit })` 返回 `getCellHistory / getRowHistory / size / clear / destroy`。预算档 0.75 KB 实测 0.5 KB（类型导入零运行时依赖）；单测 6（记录/跨列时序/环形淘汰/destroy/clear/多实例隔离/oldRawValue 保留）+ e2e 历史链真实断言 + zh/en 文档节（含 structural-render 单元格审计浮层食谱——结构渲染通道的第一个真实食谱）。

- **`oas-table` 编辑校验收口（`oas-edit-invalid` 事件 + 文档 + 失败态视觉修复）**：列 `validate` 提交前校验（保持编辑态/行内消息/`data-invalid`）此前已实现但**零文档**，本轮补齐——新增 `oas-edit-invalid` 事件（`detail: { rowIndex, key, column, value, message }`，宿主可监听做错误汇总/日志）；zh/en「单元格校验」文档节 + 可交互 demo（金额列拦截，事件反馈回显）；api 语料与事件表同步（notifyEdit 改字面量分支满足事件扫描）。**视觉修复（用户视角验证门禁实抓 + review 复审再抓一轮）**：失败态红底原被「行 hover 底」（鼠标必然悬停在正编辑的行上，`tr.row:hover td` 特异性更高）与行选中底压住不可见——`td.editing[data-invalid='true']` 补齐 hover/selected/sticky 限定选择器抬特异性、编辑器 focus 环改 danger 色（浮层编辑器通道 wrapper part 同口径）；错误消息为**单元格顶部 danger 警示条**（首版挂 td 下方被滚动容器在视口底缘裁切，review 抓回——警示条覆于编辑器上沿、行高固定/虚拟滚动下任何行位都完整可见）。暗色全走语义 token。单测 3 条新流程（拒绝/重试清除/boolean 形态）+ CSS 特异性回归 + e2e 真实拦截 + 计算样式双序列化断言闭环。

- **`oas-table` 结构级渲染能力（`@oas-ui/ui/data/table/structural-render`，注册型 L3，D1）**：接管表头行 / 表头叶子单元格 / 正文行 / 正文单元格四个**结构槽**（列定义 `render` 只管内容，本能力管 td/tr/th 本体：包 wrapper、加 class、挂监听、清空自渲染）——「内容级 render 管不了结构」的补位通道（形态取舍见下）。按需 import 注册，默认 table 链零增量（全量入口与 CDN data 族含，L3 登记表 + 预算档 1.2 KB 实测 0.6 KB）；`table.structuralRenderers = { bodyRow?, bodyCell?, headerRow?, headerCell? }` property 通道（函数不落 attribute、非函数槽静默忽略、赋值即重渲染）。契约：钩子在元素默认装配完成后调用（装饰在内、结构在外）；tr/td 随窗口化重建、监听随元素销毁；每轮渲染现读 property（运行时替换即时生效，无闭包缓存）；`rowIndex` 与 `data-row-index` 同口径（windowed 绝对行号）；多级表头组列不进 v1。形态取舍：依赖框架协调器的「组件整体替换」方案不可直译；headless 表格「渲染归宿主」为方向；渲染器实例生命周期为重 DOM 复用时代优化（本库 tr/td 随窗口重建，粗粒度模型等价覆盖）。单测 6（四槽调用/包裹/零 property 零调用/运行时替换/防御/windowed 口径）+ Chromium qa demo 真实生效 + 未设 hooks 零开销 + console 零告警；中英文档节 + demo（数据走 attribute、property 用 whenDefined 守卫防 expando 遮蔽）。
- **`oas-select` chip 形态（`variant="chip"`）+ Option 首元素字段（`dot` / `avatarText`）**：属性面板编辑模式组件化——`variant` 新增第 4 值 `chip`，触发器换成紧凑胶囊（高 24px 走 `--oas-select-chip-height` token、弱底 hover 微强调、无边框框选感、宽度随内容收缩，size/status/multiple 可组合）；`Option` 接口新增 `dot`（选项色点，8px 圆点，CSS 颜色值支持 token 名/var()/hex，清洗后内联写 background）与 `avatarText`（迷你头像，16px 取首字符，缺省 primary 底 + on-primary 字色），选项行首与 chip 触发器首按 `dot > avatarText > icon` 优先级渲染首元素槽（同时给时 dot 优先）；子元素通道 `<oas-option dot="…" avatar-text="…">` 同款映射，运行时改写即时刷新；单选点选即派发 `oas-change`（detail 不变）、空值走 placeholder、键盘全等价、非法值静默清洗。中英文档「属性面板模式」节 + workflow 状态色点 demo；API 生成物同步。
- **强制对比度（forced-colors）模式焦点可见**：88 个组件补 `@media (forced-colors: active)` 焦点兜底——焦点环从 `box-shadow` 切为 `1px solid CanvasText` 实线 outline（`outline-offset: 1px`，inset 环组件用 `-1px` 防容器裁切），Windows 高对比主题等强制配色环境下键盘焦点不再失明；非强制配色渲染零变化（媒体查询外一行未动）；`forced-colors.spec.ts` 焦点环计算样式断言（chromium，含反向断言防外溢）+ 既有非焦点兜底用例保留。
- **`oas-tree` 客户端虚拟滚动（万级节点）**：`virtual`（存在即开启，与 select/combobox 同口径）+ `item-height`（旧名 `row-height` 保留，新增 `--oas-tree-row-height` token 开口，非法值回落 32 并告警）——1 万节点渲染行数有界（≈视口/行高 + margin），键盘跨窗口定位/ARIA 全量序（`aria-setsize/posinset` 按拍平列表）不破；顺带修复两个性能缺陷：勾选闭包由「每行 × O(全量)」改为每 update 一次共享上下文（10k 渲染 ~50ms→~24ms）、非 checkable 树跳过闭包构造；`oas-virtual-list` 新增窗口渲染签名——窗口未变时跳过行 DOM 重建（修复尾随 scroll 帧重建销毁聚焦行的键盘导航 bug）。1 万节点 demo + qa-regression 结构回归（行数有界/窗口滑移/快速滚动宽下界）。
- **`oas-upload` 表单全局校验三件套（全部 opt-in）**：① `storage-key`——文件列表元数据持久化 localStorage（**不含文件内容**；坏 JSON/版本不符静默忽略，上限 500 条；done 条目刷新回显不可重传、error/pending 回落待处理并恰一次 `oas-change`）；② 表单一等公民——`oas-form` 注册读写通道（读 = 可提交文件元数据，required 走 ElementInternals 与原生 `valueMissing` 等价）；③ 错误摘要条——文案 `role="status"` + 重试全部/清除错误按钮（清除为移除失败项语义），i18n 4 key ×10 语言。api 语料补 `retryAll`/`clearErrors` 方法。
- **`oas-date-picker` 范围模式完备化**：`ranges` 快捷预设区间（JSON，项级清洗、倒置自动交换、disabled-date/min-max 交集置灰、属性优先于 shortcuts property、缓存随 `type` 失效）；手输起止倒置由「回退」改「自动交换提交」；`oas-confirm` detail 补 `start`/`end` 命名字段。
- **`oas-gantt` 资源池与超配检测（`pool`，opt-in）**：任务 `resources` 与 `getSharedResourcePool()` 联动——tooltip 资源行（名称 + 费率）、跨任务同资源时间重叠检测（相切不算、日精度含端、里程碑/summary 跳过、池外 id 忽略）、超配复用 conflict 视觉通道、**`oas-resource-conflict` 幂等事件**（签名比对同快照不重发、消解派空数组、>2 并发 devWarn 一次）；windowed 模式跳过检测。导出纯函数 `computeResourceConflicts`。gantt 链 65.8/75 KB。
- **table Pro helper 三件（L3 按需子路径）**：`@oas-ui/ui/data/table/pivot`（`pivotMatrix(rows, spec)`——行×列维度聚合矩阵，sum/count/avg/min/max、多指标展列、行列合计、缺组合 null，与 advanced 的 `pivotTable` 区分：矩阵变换层 vs 组件内注册能力）；`@oas-ui/ui/data/table/value-format`（`createFormatter(spec)`——数字千分位/精度/百分比/前后缀、日期 pattern（越界不回绕）、文本截断、自定义函数）；`@oas-ui/ui/data/table/query`（`createQueryState` + `applyQuery`——13 算子过滤含嵌套 and/or 组、稳定排序（空值恒末尾）、分页越界返回 []，不可变状态更新）。61 条单测 + 3 个独立预算档（实测 1.2-1.9 KB）。
- **`oas-command` 多级导航**：`CommandItem.children` 声明式多级（递归清洗、深度上限 8）+ `levelLoader` JS property 动态子级（异步加载态/错误行+重试、同路径缓存、children 优先）——进入派 `oas-navigate`（不派 select），面包屑可点跳转、Esc/← 逐级返回（顶层 Esc 关闭不变）、→ 进入、每级独立过滤；`aria-label` 带层级路径、`aria-busy`、`aria-keyshortcuts`。i18n 补 loadError/retry ×10 语言。
- **i18n 语言代码 BCP 47 归一 + 多语言扩充（16 种）**：新增 core `normalizeLocaleTag` / `stripLocaleExtensions`（语言小写、Script 首字母大写、地区大写、扩展小写、下划线转连字符；扩展段可剥离回退基础标签，私有段不剥离）并用于按 locale 名的翻译器查找；i18n 新增 `canonicalizeLocale` 别名层，`zh-TW` / `zh-HK` / `zh-MO` → `zh-Hant`，`zh` / `zh-Hans` / `zh-CN` / `zh-SG` → `zh-CN`，`pt` → `pt-BR`，`en-US` / `en-GB` → `en`，`es-419` → `es`，`ar-EG` → `ar`，`hi-IN` → `hi`，`th-TH` → `th`，`uk-UA` → `uk`，`he-IL` / `iw` → `he`，`fa-IR` → `fa` 等常见写法可直接传给 `setLocale` / `loadLocale` / `config-provider locale` / SSR；`pt-PT` 不误映射为巴西葡语。新增 `@oas-ui/i18n/zh-Hant`（繁体 + 中国台湾术语）、`pt-BR`（`pt` 保留兼容别名，canonical 名变为 `pt-BR`，`getLocaleName()` / `onLocaleChange` 回调返回 `pt-BR`）、`hi` / `th` / `uk` / `he` / `fa`（he/fa 为 RTL），内置语言包由 11 扩到 16；SSR `RenderLocale` 同步扩展。默认语言仍为 `zh-CN`，不改变 `zh-CN` canonical。

### 文档

- **框架集成指南（guide/frameworks，zh/en）补强**：新增「全局属性与 property 通道（`title` 的实测行为）」小节——React 19 对原生 property 名走 property 赋值，`title` 为**反射型** property（赋值同步成 attribute），Chromium 实测`oas-modal` / `oas-drawer` 双通道都正常收到并**消费**（渲染进标题栏后移除 attribute 防原生 tooltip，DOM 无残留是正常行为）；正文与「常见坑」第 6 条经当日实测**修正**（早前版本据过时备注误称「不落 attribute、组件收不到」，faq 撞名节同步补消费语义 + 互链；modal e2e 三形态回归固化）；`@oas-ui/react` 定位更新为正式裁定（两个 hook 降级为参考出处，可 vendor 进项目，官方不发布 npm 包、不做框架 wrapper/桥接包—— 决策公开口径）。**覆盖扩到 Svelte / Angular / Astro 三小节**（对齐首页六 tab 承诺）：Svelte 5 事件属性`onoas-click`（大小写敏感、kebab 原名保留，`on:`已 legacy）+ `bind:value` 不同步的坑；Angular `CUSTOM_ELEMENTS_SCHEMA` + `(oas-click)` / `[options]` 直绑 + `ngModel` 不适用；Astro 零特殊处理 + 群岛按各框架小节；「先选路径」表补齐全部七框架 + SolidJS 等兜底行（内容均为各框架官方公开机制，无未实测断言）。
- **context-menu 声明式多选勾选项 demo**：补齐 `kind="checkbox"` 场景（3 个通知偏好项，勾选态切换 + 已选项徽标反馈，勾选不收起菜单）；`role="menuitemcheckbox"` / `aria-checked` / 键盘 Space 切换均有单测与 e2e 三引擎断言。
- **组合配方（guide/recipes，不新增组件）**：Action Sheet（drawer bottom + no-mask + list 动作项）、终端面板（log 黑底 token 覆写 + 命令行回显）、JSON 格式化对照（segmented 切视图 + json-viewer/diff-viewer 并排）。
- **`oas-gantt` 资源负荷视图（`show-resource-load`，opt-in）**：图表下方负荷面板——每资源一行、桶条与时间轴逐列对齐（复用轴参数与 RTL 镜像，粒度随 scale：hour/day→日桶、week→周桶、month+→月桶）；负荷 = 桶内覆盖日数逐任务累计（与 pool 超配检测同口径），>100% 走 danger 通道、≤100% primary 族（双 token 开口）；面板 `role="img"` aria 摘要 + 滚动区可聚焦（WCAG 2.1.1），`--oas-gantt-load-max-height`（缺省 240px）上限防撑破宿主布局；新 L3 helper `@oas-ui/ui/data/resource/load`（`computeResourceLoad` 纯函数，19 单测，独立预算档）；签名缓存随数据/轴/池版本重算，windowed 跳过。gantt 链再定档 75→80 KB（增量全归因：pool 2.2 + 负荷 2.9）。
- **`oas-upload` 表单 values-change 补齐**：`oas-change` detail 增加 `value` 键（= 与 form 读取器逐字同串的可提交元数据 JSON，`files` 键不变），upload 字段变化现在正常触发 `oas-values-change`；form 侧 `NO_WRITEBACK_CONTROLS` 防回环（不回写宿主、不反噬文件列表）。upload.md「表单集成注意」第一条转已支持。
- **axe 无障碍审计扩到 guide 页（zh/en 26 页）**：a11y.spec 扫描面从组件页扩到指南页 `.vp-doc`，新违规 9 组全修——暗色代码主题换 github-dark-high-contrast + 5 段 token 对比度覆盖（插值/角标/表头/danger/tip，全部 oklab 复核 ≥60）；**`oas-checkbox` 组件级修复：宿主 `aria-label` 镜像进 shadow input**（对齐 oas-switch 惯例，四通道命名优先级矩阵不破）；recipes 终端配方黑底语义行对比度补齐；基线 baselineKey 加目录段消歧（zh/en 同名页不再互覆盖）；a11y-contrast-baseline 重生成（207 条，totals 自校验一致）。
- **WSL rehearse 容器模式（`--container`）**：WSL 自带 OCI 容器 CLI（wslc）一键起一次性 Linux 环境跑发布门禁——镜像默认按 `.nvmrc` 推导（`node:24-bookworm` = CI 同款 Node），pnpm 版本取 `packageManager` 字段，挂载 rw 同写证据文件（verify-rehearsal 协议兼容，fail closed）；发行版模式零变化。lib 层 35 单测。
- **`oas-table` 拖拽填充柄（fill-handle）**：区域选区右下角菱形柄拖拽填充——auto 语义（单值复制/数值首差/ISO 日期日差/双向周期平铺），提交走既有 range-write 通道（一条撤销事务）；真浏览器两层根因修复（指针捕获重定向 + elementFromPoint 不穿透 shadow——move/up 双注册 + SR 级 API）；table 默认链零增量（opt-in range 能力包 13.4/15）；i18n `table.fillHandle` ×10 语言；三引擎 e2e 8 条。
- **审查修复批（v2.6.6 后全量 review 抓出）**：① 六组件跨根可访问名实质修复（共享 helper `aria-named.ts`：Chromium 128+ 活引用 + 文本兜底，axe/CDP 双口径实证）；② windowed × row-auto-height 切片回填清空实测高根治（视口整段跳）；③ 隐藏→可见容器窗口重算（含清空 tbody 瞬时塌缩的隐性 buffer 行）；④ 滚动补偿可达才预写 + 吞位不残留；⑤ gantt 负荷缓存跨池失效（resourcePool setter 清 loadCache）。
- **Z12-Z15 长尾收口**：reassign 候选日历可排性过滤（改派不再落进永不可排资源）+ 冲突检测入口去重（helper 直喂不再自冲突对）+ SSR/引用相等文档口径；CSV 引号仅字段起始（英寸符号不再吞行）+ TSV 优先嗅探 + 填充柄几何右下角/aria-hidden 诚实口径 + overlay 混合输入去重坐标判定 + outside-dismiss 桥接键 handler+root + apt 重试闭环（清锁入循环/中间态补修/update fail-fast）。
- **gantt 资源泳道增强批**：`levelConflicts(options.mode)` 新增 `'reassign'` 改派（日期不动，冲突资源替换给整段无冲突的池内资源；判据与检测同源——改派后目标不得新冲突；无目标如实 unresolved 不退化顺延）；group-by-resource 泳道行尾内嵌 24 格峰值负荷缩略条（`--oas-gantt-lane-load-width` token，forced-colors 兜底）；任务-资源分配编辑配方（编辑弹窗勾选池内资源/未登记 id 只读 chip）；资源日历进避让权威口径固化。gantt 链 69.3/80。
- **scheduler `resource-timeline` 视图（第 7 档）**：行=资源、横向连续日轴跨多天、事件=跨列连续横条（resource-week 跨天断截的补位形态）；横条交互复用 week 视图 band-span 代码（提取 `attachSpanBarInteractions` 共享）；重叠条半开贪心分层（≤3）、轴 >400 天裁剪守卫；windowed/print/RTL/暗色全套既有口径；i18n ×10。全量入口天花板重定 1180 KB（双批 +3.9 KB 实测 1027.9）。
- **table 补齐小批（业务对齐层两小洞）**：`@oas-ui/ui/data/table/import` helper 型 L3——TSV/CSV/分号自动嗅探（引号外计数）、首行表头列名映射（重名 .N 后缀/空名补齐）、非法行列如实计数、File 与粘贴板文本双入口、值保持字符串不推断（数值化归宿主）；打印视图——`matchMedia('print')` 感知 + 虚拟滚动行窗口/列窗口全量展开 + 打印 CSS 对齐 scheduler 口径，windowed × print 守卫（展开已装载切片 + devWarn + 文档写明）。table 链 64.2/74（预警 66.6），新 import 档 1.4/1.75；edit 链预算按实测上浮重定 105（94.0×1.12，原预警线被日常增量常态化顶穿）。
- **gantt 超配自动排程避让（`levelConflicts()`）**：pool 冲突检测从「只标注」升级到「可避让」——新纯引擎 `gantt-level.ts`（判据与 computeResourceConflicts 同源：半开区间并发交叠；受害者排序 disabled/mso/无日历/deadline 锁定→晚开始→输入序；day 步进保墙钟保工期+落点工作日吸附+复检；maxIter 截断如实回报不静默）。命令式方法 `levelConflicts(options?)` 返回 `{moved, unresolved, truncated, skipped}`，一条 undo 事务（updateTasks 单提交），派 `oas-level` 事件；pool 关/windowed/readonly 守卫。朴素参考实现 500 组对拍 + 美东春秋令 DST 对拍。gantt 链 65.4→68.1 KB（预算 80/预警 72）。
- **gantt 性能债两件**：超配检测双循环改扫描线（O(n²)→O(k log k+P)，输出逐字节等价实证：505 基线零 diff + 2000 任务固定种子对拍参考实现）；负荷面板桶条列虚拟化（复用任务区列窗口同源数学，时间域二分定位，面板重建与滚动重切片共用）。gantt 链体积持平 65.4 KB；512 测试×2 绿。
- **可访问名第二通道（aria-labelledby 镜像）**：六组件补齐宿主 `aria-labelledby` 到内层控件的镜像（checkbox/switch 首批，json-viewer/segmented/menu/pagination 扩面；照 auto-complete 先例，与 aria-label 通道独立不互斥；axe 4.14 真实浏览器终审零违规）。补齐纯勾选格/分段器/菜单/分页经外部元素命名的缺口。
- **ResourcePool 双通道（pool 可选化）**：`createResourcePool()` 创建私有状态独立实例（不触碰 globalThis），`getSharedResourcePool()` 共享单例行为不变；`oas-gantt` 新增`resourcePool` property（写实例即 tooltip 资源行/超配检测/负荷面板三消费面切源，写 null 回落共享，默认零变化向后兼容）。（冲突检测 vs 负荷重算主动性）调查结论为性能策略差异非缺陷，不修关闭。gantt 链 +0.1 KB（65.4/80 PASS）。
- **gantt 巨型文件模块化（7390→5161 行）**：STYLE/公开类型/纯函数簇/30 个低 this 方法拆为 gantt-style/types/utils/helpers 四模块——API 面零漂移、500 单测绿；链值 +2.9 KB 为 preserveModules 逐文件 gzip 边界成本（归因实验在案，仍 PASS）；碰撞面与 review 盲区显著收敛。scan.mjs 配套 `*-style.ts` cssVars 收割约定。

### 修复

- **`oas-resource` 负载直方图行补 hover（与泳道行同口径）**：此前行 hover 只覆盖泳道行（`.row.lane`），直方图行（`.row.load`）无 hover 反馈、上下两区观感不一致；现直方图行行底色与 sticky 行头列同 token 链（`--oas-resource-row-hover-bg`）点亮，`hover="false"` 逐元素还原基础底色，同样收进 `@media (hover: hover)`（触屏不粘住）。单测（CSS 规则）+ e2e（真实 hover 行/行头激活、关闭态、console 零告警）固化。
- **`oas-select` 下拉面板 `width` 改 `minWidth`——chip 变体选项不再换行**：`positionDropdown` 写死 `style.width = trigger 宽`；chip 变体 trigger 按内容收缩（远窄于选项文案），下拉选项文字换行（420px / 560px 抽屉实测）；改 `style.minWidth` 后面板 ≥ trigger 宽且随最长选项增宽。单测断言同步。
- **负荷面板滚动性能**：`syncHeaderOffset` 负荷段读写交错导致 O(资源行数) forced reflow/滚动事件——改循环外一次读算 dx、循环内纯写（spy 实测每次 sync 读次数 82→3，与行数无关）。
- **负荷面板高度上限**：资源行多无上限撑破宿主布局——`.load-body` max-height token（240px 缺省）+ 纵向滚动 + 数据不截断。
- **暗色全站代码块对比度**：guide 页 axe 全零 below-60（组件页基线同款口径）；`--vp-c-danger-1` 双主题分段（首轮单写 `:root` 在暗色泄漏成 12.5 分的教训已注释固化）。
- **WebKit 全量回归暴露的跨引擎缺陷（5 类，全部含单测 + 三引擎 e2e 回归）**：① 外点关闭触屏失效——WebKit 对非交互目标上的 tap 只派发 pointer 事件不合成 `click`，统一外点关闭通道（`shared/outside-dismiss.ts`）补 coarse `pointerup`（`pointerType=mouse` 不接管），`oas-popover` / `oas-dropdown` / `oas-hover-card` / `oas-popconfirm` 同根修复；② 表单外部 `<label for>` 名称被内建回退名覆盖（core `setFallbackInnerLabel` 入口检查 `data-fa-label` 让位，`oas-input` / `oas-textarea` / `oas-mentions` / `oas-input-number` / `oas-auto-complete` 5 处调用点同改）；③ `oas-slider` 视觉反转形态（`reverse` XOR RTL）下普通方向键由组件接管，统一「箭头视觉方向 = 值方向」（此前 WebKit 原生 range 不镜像 RTL 方向键，跨引擎行为不一致）；④ `oas-sidebar` 抽屉 Esc 关闭后焦点丢回 body 时回落到触发钮（此前焦点丢失）；⑤ `oas-marquee` 运行时切轴相位丢失（WebKit 样式落定即取消旧动画）——捕获相位前用内联 `animation-name` 钉住旧关键帧名，切轴不再跳回循环起点。
- **i18n 8 语言翻译补全与校正**（ja / ko / de / fr / es / pt / ru / ar）：jsonViewer（15 key）/ diffViewer（12 key）/ gantt.effort / gantt.effortValue / resource.cost 共 30 key 的英文残留全部补译（新组件落地时漏译，切语言仍见英文）；ja / ko / de / fr / ru 单独错译修正 11 条（日语「浮時」中文直搬、韩语导出误译为「发送」（应为导出专用表述）、德语 sidebar 术语不一致、法语单位缩写、俄语悬空形容词等）。新增 placeholder token 守卫测试（各语言 `{token}` 名序列与 zh-CN 完全一致，含重复计数）。
- **e2e 断言 OS 绝对量 lint 上线（基线 82）**：36 条 scroll/rect/计数绝对量断言改写为按构造即 OS 无关的语义不变量（DOM 现算期望值 / 写入值回读 / 视口覆盖关系 / 日历推导），0 条例外登记；`qa:audit` 新增 `os-absolute-assertions` 维度（scroll 偏移 / rect 绝对坐标 / 计数常数），计数维度覆盖命名 count、`.length`、`.count()` 三种形态——实测存量 **82** = 数据驱动计数 78 条（demo 数据条数、固定配置项数、文档页数，与字体度量/视口无关）+ px 固定布局窗口计数 4 条，以 82 为增量上限（CI 强制，阈值 = 实测存量零余量）。
- **外点关闭统一通道全库迁移（19 组件）**：`shared/outside-dismiss`（click + coarse pointerup 双通道）从 4 个浮层组件扩展到 select / combobox / date-picker / time-picker / cascader / tree-select / mentions / auto-complete / color-picker / avatar-group / kanban / breadcrumb / context-menu / speed-dial / float-button / tabs（more + 右键）/ tabs-manager / table 过滤面板 / overlay 共享管理器——WebKit 触屏点非交互区不合成 click 的失效面全清（触屏行为锁 hasTouch e2e）；`conventions.test.ts` 静态守卫禁裸 document 捕获 click（实参级解析，防回流）；tabs-manager 右键菜单补「打开手势免疫」；overlay 公开 `onOutside` 手势去重。
- **`oas-table` 滚动位保存/恢复竞态**：真实根因是浏览器把焦点 reveal 滚动延迟 1~2 帧落地、覆盖同帧键盘导航写入——滚动写入版本戳（同帧主动写入优先）+ 意图守卫（浏览器内部位移落回保存位时写回意图位，wheel/touch/pointer/key 手势即解除）+ focus 统一 `preventScroll`；e2e 三引擎固化。
- **`oas-gantt` 冲突行名对比度默认值**：`--oas-gantt-conflict-color` 缺省改 `--oas-color-danger-text`（light 4.54 / dark 8.59 WCAG AA）；e2e 亮暗双主题断言。
- **core 表单外部 label 移除后名称空窗**：解除 `<label for>` 后回退名立即写回；回退名清空后不复活旧名。
- **`oas-drawer` 可访问名通道**：新增 `label` 属性——有标题时 `aria-labelledby` 优先、label 兜底；`no-header`/标题为空时由 `aria-label` 承担命名（此前无通道，读屏只报"对话框"）。
- **小项一组**：`oas-virtual-list` 窗口渲染签名（同窗口跳过行重建）；resource 技能 chips 真省略号（block + nowrap + inline-block，不裁半）；date-picker `ranges` 缓存随 `type` 失效；upload 摘要条按钮移出 `role="status"` 活区；gantt pool demo 事件监听时序（同步派发须先挂监听，文档已注明）。

### 工程

- **WebKit e2e 放开为全量**：`webkit` project 从代表性 smoke 扩为全量 qa-regression 套件（1276 用例），`forced-colors.spec.ts` 项目级排除；CI `e2e-webkit` job 改 3 分片（timeout 45 分钟）。
- **WSL rehearse 通道**：`pnpm release:rehearse:wsl` 把发布门禁搬进 WSL Linux 发行版重放（OS 差异维度本地可验；SKIP 语义；证据协议兼容）。
- **长稳 soak**：`pnpm test:soak`（flake 高发 spec N 轮重复 + flaky 矩阵）。
- **gantt 链 P2 式归因审计存档**（2026-11-02）：18 模块 63.6 KB 无冗余（四 helper 零依赖真剥离；core barrel 上界口径产物 5.8 KB 真实可摇除至约 57.9 KB）；较基线 +2.2 KB 全为后续 feature 提交。下次扩展可直接进行。
- **gantt 链预算再定档 70 → 75 KB**：P2 审计证无冗余，按预警机制「再定档」出口上浮，预警线 67.5 KB。
- **`packages/i18n` 包级 vitest 配置**：happy-dom + setupFiles + icons alias，包内裸跑与根跑同绿。
- **L3 登记表口径修正**：`data/resource/pool` 自 gantt `pool` 起为运行时依赖（capability 口径，须在 L1/族包），helper 清单补三件 table L3；architecture.md / l3-registry 头 / perf-baseline 同步；pool 预算档 basis 改运行时依赖口径。

## [2.6.6] - 2026-11-01

### 新增

- **gantt / resource 二期核心扩展（4 项 opt-in，默认关，默认视觉零变化）**：① `oas-gantt` 工时列 `show-effort`——行标签区变两列（名称 | 工时），`GanttTask.effort`（天，可小数，纯展示不参与排程；负数/非有限清洗丢弃）右对齐、列头 i18n `gantt.effort`、单元格可读名 i18n `gantt.effortValue`（「工时 N 天」，与 resource 行头「成本 N」前缀方案对齐）、列宽 token `--oas-gantt-effort-width`，缺失显示空，超大值转科学计数防超长数字；② `oas-gantt` 状态线 `show-status-line` + `status-date`——时间轴按基准日画竖线（token `--oas-gantt-status-line-color`，缺省 warning 族；`status-date` 非法/缺省回落当天，SSR 下为服务器当天），且每个任务条内按计划进度画窄竖刻度并写 `data-plan-ratio`——计划进度为**含端日粒度**口径（status 日与 start 间日历日数含当日，clamp 工期；与 `computeEvm` 的 planned 同构，跨包对表有测试），里程碑二值、summary 不画，只画刻度不染色不告警；③ `oas-gantt` 多基线——新导出 `GanttBaseline` 接口与 `GanttTask.baselines`（清洗层逐条校验；**单 `baseline` 字段在读侧归一为 `[{ id: 'default', ... }]`，不物化派生数组**——否则 `updateTask`/`updateTasks` 改/删单字段会被旧派生值静默遮蔽，已有读改写回归组覆盖）；`baseline-id` 选择展示哪条（缺省第一条，未命中回落并实例级告警一次）；`computeVariance(tasks, baselineId?)` 新增可选第二参数（既有调用不破坏）；④ `oas-resource` 成本合计 `show-cost`——有费率资源行头显示 Σ(**托管轴内**任务天数 × 8h × `ResourceItem.costRate`)（两位小数、无货币符号，费率缺失/非法 lane 不显示；有 range-* 托管时按轴端点求交，成本不随刻度档漂移；无托管轴按任务推导轴），随数据/日期窗口在 update 时重算，i18n `resource.cost`。新增 i18n key `gantt.effort` / `gantt.effortValue` / `resource.cost` 全 10 语言；gantt 链 gzip 见 perf:size（预算内）。
  - **透传契约变化声明**：`effort` / `costRate` / `baselines` 成为清洗层保留键——宿主自定义同名字段时，非数值/非法值会被清洗丢弃（与既有 `progress` 等已知字段同口径）；同名**合法**数值/数组不受影响。
  - 复核修复：成本随 scale 漂移（托管轴求交）、计划刻度与 evm 口径对齐、`updateTask`/`updateTasks` 单 baseline 静默失效（清洗层取消物化派生）、effort 可读名/负数丢弃/超大值格式化、关闭态跳过 `status-date` 解析。
- **6 个 gantt / resource Pro helper 按需子路径**：`@oas-ui/ui/data/gantt/export`（`toCsv` 任务导出 CSV：嵌套拍平、默认列、milestone end 回退、type 缺省推导、标准转义与 bom）、`@oas-ui/ui/data/gantt/evm`（`computeEvm` 挣值管理：taskCost/资源时薪预算、PV/EV/AC、spi/cpi 缺分母时 null）、`@oas-ui/ui/data/gantt/alap`（`computeLateDates` 后向 CPM 反推最晚日期与总浮时：fs/ss/ff/sf + lag、环 best-effort、hour 成分保留）、`@oas-ui/ui/data/gantt/recurring`（`expandRecurring` 周期任务展开：daily/weekly/monthly、count/until/窗口先达成者终止、实例保工期与 hour 成分）、`@oas-ui/ui/data/resource/cost`（`computeCost` 任务成本核算：taskCost 优先、resourceIds 限定计费集合、perResource 按计费资源数均摊）、`@oas-ui/ui/data/resource/pool`（`ResourcePool` 资源登记表 + `getSharedResourcePool` globalThis 单例、version 生效变更计数）。全部为纯函数 helper（pool 单例的 globalThis 挂载延迟到首次调用），零 core/i18n/customElements/CSS，组件核心不动；不进 L1 与 CDN 族包，`perf:size` 以 6 条 helper 型 L3 登记 + 独立预算档锁定（首档 2026-11-01，实测 gzip 490 B–1423 B）。
- **`oas-select` 选项图标（`Option.icon`）**：`options` JSON 与 `<oas-option icon>` 子元素通道支持 `@oas-ui/icons` 图标名，下拉项、单选触发器与多选 chip 统一渲染 `icon + label`；图标装饰性（`aria-hidden`），未注册时回退纯文本并仅 devWarn 一次。富内容仍走 `oas-option-render` / `template[slot="option"]`。
- **`oas-bubble` opt-in 尾巴（`tail`）**：新增 `tail="none"（默认）| "auto" | "start" | "end"`，`auto` 跟随有效对齐（显式 `align` 或容器 `text-align` 继承反射）；实底变体在底部外角画弧形尾巴（颜色与气泡表面同源，暗色自动适配），`outline` 退化为底部外角收小圆角（描边不断口），`muted` / `ghost` 无表面不画；逻辑属性实现 RTL 镜像，装饰性伪元素不进 DOM/读屏；分组时宿主只给同一发送者连续消息的最后一条加。新增 `--oas-bubble-tail-size` / `--oas-bubble-tail-offset` / `--oas-bubble-tail-corner-radius`。
- **`oas-menubar` 可编辑焦点 shortcut 开关（`editable-shortcuts`）**：新增 `editable-shortcuts` 属性控制可编辑焦点（`input` / `textarea` / `select` / `contenteditable`）内已定义 shortcut 的放行粒度——缺省 / `all`（默认）：现行行为不变（带 Ctrl/Cmd 的 shortcut 与 F 功能键全放行，向后兼容）；`safe`：编辑键 `Ctrl/Cmd + C/V/X/A/Z/Y`（大小写不敏感）让路给浏览器原生复制/粘贴/剪切/全选/撤销/重做，「Ctrl+S 保存可达、Ctrl+C 让路」，其余形态照常放行；`none`：可编辑焦点内一律不放行。非法值回落 `all` 并在开发环境告警一次（同值去重）；属性进 `observedAttributes`，运行时切换即时生效；未放行的 shortcut 不 `preventDefault`，原生编辑链路不受影响。中英文档 warning 块同步改写为三态说明（保留编辑键绑定风险说明）。

### 文档

- **组件导航排序**：组件侧栏与总览页保留语义分组，组内按 URL slug 字母排序；新增 `sidebar-order.test.ts` 防漂移，llms 生成器改从抽离的 `sidebar.ts` 单一数据源取分组。
- **Landing 页语言适配**：英文浏览器首访 `/` 自动进入 `/en/` 并保留 query/hash；中文深链不做浏览器语言猜测；显式切换仍写入 `oas-lang`，自动猜测不持久化。

### 性能

- **`@oas-ui/i18n` 默认语言包按家族切片**：内置 zh-CN 拆成 9 个家族切片，按需引入的组件链只注册本族默认文案（消费形态为 `import { registerDefaultMessages } from '@oas-ui/i18n/registry'` + `import { <family>Messages } from '@oas-ui/i18n/slices/<family>'` 后显式调用）；公共入口 `@oas-ui/i18n` 行为不变。实测按需链 gzip（dist 静态闭包口径）：form 28.9→22.4 KB、table 68.8→64.3 KB、gantt 66.7→61.1 KB、json-viewer 34.0→28.4 KB、diff-viewer 32.7→27.1 KB，helper 链（table/advanced、range、detail、glass-fluid）不变。注意 `getLocale().messages` 语义变为「已加载的切片」，需要全集用整包入口或 `import zhCN from '@oas-ui/i18n/zh-CN'`。

### 修复

- **`oas-gantt` 行 hover 复核修复**：① **断开重连残留幽灵高亮**——cleanup 只把装饰层引用置空、不移除节点，路由缓存摘挂 / `v-if` 重挂后旧层永久留在画布上，下一次 hover 再建一层（同时两条高亮）；现断开即摘除节点。② **运行期开启 `stripe` 后条纹压住 hover 层**——两者按 DOM 序绘制（无 z-index），条纹容器运行期插入时会落到已存在的 hover 层之后；现 `row-hover` 每帧自愈为「紧贴 `.grid-canvas` 之前」，任何创建顺序都保持「条纹 < hover < 周末/假日列」。③ **触屏粘住**——`.row-name:hover` 收进 `@media (hover: hover)`，与 JS 侧 `pointerType=touch` 守卫配套（此前触屏点按后左侧行名粘住高亮、时间轴不出装饰层，左右不一致）；`oas-resource` 泳道 `:hover` 同口径收进媒体查询。
- **`oas-gantt` 斑马纹 × 周末/假日列撞色修复**：周末/假日底色改为相对 `--oas-color-bg` 的不透明混合，斑马行上的周末/假日列不再吸收条纹色；虚拟滚动 demo 新增斑马纹开关，`stripe` 保持 opt-in（默认关）。
- **`oas-gantt` / `oas-resource` 行 hover（默认开，`hover="false"` 关闭）**：鼠标移入行名/任务条（gantt）或泳道（resource）时整行点亮，左右两区同底色贯通；新增 `--oas-gantt-row-hover-bg` / `--oas-resource-row-hover-bg`（缺省 `--oas-color-bg-hover`，与斑马纹/条 hover 色独立可自定义）；gantt 时间轴侧为单元素装饰层（挂绝对行号，虚拟滚动窗口内重建，条纹 < hover < 选中）。
- **`oas-gantt` 行高对齐修复**：`row-height` 属性现在映射 `--oas-gantt-row-height`，左侧行名高度与网格行高同源——此前行名恒为 36px 缺省值，`row-height≠36` 时行名与任务条/斑马纹逐行错位叠压。
- **`oas-select Option.icon` 复核修复**：下拉项图标与 label 补 4px 行 gap；多选 chip 长 label 在带图标时恢复单行省略；`reserve-width` 额外计入 1em 图标与行 gap。
- **文档导航生成链路**：组件总览从基线恢复完整条目并按组内 slug 排序；sidebar 改为字面量单一有序数据源，`llms.txt` 与总览/sidebar 精确同序并有防漂移测试。
- **打包消费方（含 CDN）默认语言包丢失**：旧的裸副作用 import 在打包时可能被摇掉，导致内置文案渲染为 raw key；现组件入口显式注册本族切片，CDN 产物含 9 族文案，`perf:size` 新增 `[CDN 默认文案]` 断言锁定。
- **`oas-button` loading spinner 斜着循环移动**：内置 spinner 用 `transform: translate(-50%, -50%)` 绝对居中，而旋转动画的 `transform: rotate(360deg)` 会整体覆盖该位移，圆环每 0.8s 从居中插值到左上再回位（demo 中肉眼可见斜移）。现改用独立 `translate: -50% -50%` 属性负责居中、`transform` 只负责旋转，两者互不覆盖；`loading-text` 的静态布局同步重置 `translate`。回归：qa-regression 断言 spinner 中心在多个动画帧内漂移 `<1px`。
- **多个组件的 slot 模板在框架 CSR 挂载下克隆为空**：Vue 等框架会把 `<template slot="…">` 的子节点直插模板元素（落在 `childNodes`），`template.content` 为空；组件原只克隆 `content`，导致 dev 演示站的前后缀图标、自定义箭头/清空图标、空态、下拉头尾、选项行、标签、单元格等插槽整段空白（生产 SSR 快照形态子节点在 `content` 里，故此前未暴露）。现新增 `shared/slot-template.ts` 统一双形态克隆（content 优先、空则回落元素 childNodes），并接入 22 个组件的全部模板克隆点：`oas-select` / `oas-cascader` / `oas-auto-complete` / `oas-calendar` / `oas-date-picker` / `oas-checkbox` / `oas-radio` / `oas-dynamic-input` / `oas-dynamic-tags` / `oas-editable` / `oas-form-list` / `oas-mentions` / `oas-segmented` / `oas-slider` / `oas-transfer` / `oas-upload` / `oas-gantt` / `oas-image` / `oas-json-viewer` / `oas-qrcode` / `oas-table` / `oas-virtual-list`；同步修复两处衍生问题：`oas-qrcode` / `oas-slider` 以 `innerHTML` 作为内容缓存键（CSR 形态恒空，空克隆会被缓存住），改为按实际源节点生成签名；`oas-editable` 的迟到内容观察器同时观察模板元素与 `content`。不改公开 API。
- **`oas-menubar` 可编辑焦点下快捷键全部失效**：原守卫在匹配 shortcut 之前对 `input` / `textarea` / `select` / `contenteditable` 一票否决，编辑器内 Ctrl+S / Ctrl+N / F9 等核心动作全部静默失效（下游编辑器应用需自行 document capture 绕过）。现仅对未命中的按键与无修饰键的可打印/编辑键让路：**带 Ctrl/Cmd 的已定义 shortcut 与 F1–F24 单键 shortcut 在可编辑焦点内照常触发**，Alt 访问键、AltGr 组合与 IME 组合继续让路；未命中任何 shortcut 的组合键不 `preventDefault`，编辑器自身快捷键不受影响；命中的 shortcut 不再把焦点抢到菜单栏，编辑器光标留在原处。

### 构建

- **开发/CI 运行时升级到 Node 26 LTS**：`.nvmrc` 24.22.2 → **26.13.0**（2026-10-28 进入 Active LTS，EOL 2029-04）；`@types/node` ^24.19.2 → ^26.6.6 与运行时对齐；CI / Release 继续读 `.nvmrc` 自动跟随，`release.yml` 的 npm@12 前置版本说明同步。`engines.node` 维持 `^22.18.0 || ^24.0.0 || >=26.0.0` 不变（不在 minor 中抬高消费方最低 Node；Node 22 / 24 仍在支持窗口）。
- **发布子包补齐 `engines.node`**：core / i18n / icons / theme / ssr / ui / next / nuxt 的 `package.json` 显式声明同一范围 `^22.18.0 || ^24.0.0 || >=26.0.0`。根 `engines` 不会被 npm 消费方继承，此前只在根声明导致子包安装时缺少前置校验；本次为元数据补齐，不改公开 API。
- **CI 新增 `node-compat` 兼容矩阵**：matrix `22.18.0`（最低支持线）/ `24.22.2`（上一 LTS），各跑 `pnpm test` + `pnpm build`，防止「只在 Node 26 上验证、却用了 22 不可用的 API / 语法」的静默漂移；主 `test` job 仍随 `.nvmrc` 跑 Node 26。不跑 e2e 以控制成本。
- **依赖升级到当前最新（无 major）**：`pnpm outdated -r` 清零——`@biomejs/biome` 2.5.15→2.6.4、`vitest` 5.0.5→5.1.0、`vite` 8.3.4→8.3.5、`happy-dom` 21.0.3→21.0.4、`markdownlint-cli2` 0.23.3→0.24.0、`shiki` ^4.4.3→^4.6.0、`@nuxt/kit`/`@nuxt/schema` ^4.5.2→^4.6.4、`react`/`react-dom` 19.3.0→19.3.1、`vue` 3.5.43→3.5.44、`@vitejs/plugin-react` 6.1.1→6.2.1、`@vitejs/plugin-vue` 6.0.9→6.0.10。配套 `biome migrate` 更新 `$schema` 到 2.6.4；happy-dom 升版后跑 `perf:bench --update-baseline` + `perf:docs` 刷新性能档案（渲染 p95 仍全部低于预算）。顺带修 `pnpm lint:md` 在新 markdownlint 下暴露的两处文档问题（PRD 列表空行、框架页锚点）。验证：全量单测 12320 / build / typecheck / perf:size / api / llms / ssr / stats / lint:md / qa:audit / release:check:test 131 / e2e smoke+console+code+dark+llms 608。
- **i18n 构建加 `removeComments`**（发布产物去注释，d.ts 保留文档注释）；`packages/i18n` 的 `sideEffects` 增 `./dist/registry.js`（registry 含真实模块级副作用，须防消费方 tree-shake 摇掉）。
- **4 条贴边链预算按实测重定档**：`table/advanced` 8→9 KB、`table/range` 13→13.5 KB、`table/detail` 4→4.5 KB、`theme glass-fluid` 8.5→9.5 KB。四条链均逐文件复读确认**无冗余可清**（可安全移除项合计 136 B），此前 2.2%~5.1% 余量让 90% 预警线失去意义；新档按实测上浮 13.5%~18%，利用率回到 82%~88%（依据写入 `perf:size` 各条 `basis` 与 `docs/perf-baseline.md`）。

## [2.6.5] - 2026-10-31

### 移除

- **`@oas-ui/ui/data/table/core` 兼容别名删除（v2.6.5，用户批准的 minor 单点例外）**：迁移只需把 `import ... from '@oas-ui/ui/data/table/core'` 改为 `@oas-ui/ui/data/table`（默认入口自 v2.6.4 起与 core 完全等价；需要行内编辑时再补 `@oas-ui/ui/data/table/edit`）。删除范围：源码别名入口、`core-entry.test.ts`、文档/预算注释；`table` 默认入口与显式 `table/edit` 语义不变。提前一个 minor 移除的理由：等价别名（非独立 API 面）且 v2.6.4 已预告，例外登记于 `docs/deprecations.json`（`data/table/core` 别名条目 `minorException` 字段，含批准方与理由）；`deprecations:check` 仅对 `package-export` 面放行「经批准的非 major 提升」豁免（同 major 且严格高于当前版本的合法 x.y.z，兼容 patch 与 minor 提升），组件 API 面的 minor 移除仍一律拒绝（正反用例见 `scripts/api-docs/deprecations.test.mjs`，接入 CI `pnpm deprecations:test`）。防回归：`core-removed.test.ts`（src 零残留）+ `perf:size` 已移除入口零残留门禁（exports 通配 `./*` 下 dist 不得残留旧入口文件）。

### 新增

- **工作台悬浮面板 `oas-floating-panel`（workbench 族，Task 12）**：新增非模态工具窗组件——`open` / `rect` / `panel-title` / `movable` / `resizable` / `boundary` / `boundary-padding` / `min` / `max` / `initial-focus` 十项属性，`show()` / `close()` / `bringToFront()` 三个方法，`before-close`（可取消）/ `open-change` / `move` / `resize` / `activate` 五个事件（固定 detail 结构），默认与 `title` 两个插槽。几何为纯函数（`geometry.ts`）：四边/四角缩放、极小边界、`min > max` 以 min 为准、RTL 键盘水平镜像、整数取整；族内叠放（`panel-stack.ts`）恒定 overlay 档，只有最前面板 +1，z-index 不随 open 次数增长，断开摘除后由下一打开面板接任。指针交互覆盖主指针/第二指针忽略、`setPointerCapture` 失败回退、`pointercancel` / `window blur` / 手势中 Esc 取消（回到起始 rect、零事件）、`lostpointercapture` 提交、零位移零事件、rAF 合并视觉更新并在断开清理；键盘等价路径为框体聚焦后方向键移动、Shift + 方向键缩放（8px/步）。面板不 portal：宿主零尺寸锚点 + 框体 absolute 相对定位，`rect` 为宿主锚点坐标，边界只夹取交互不改写宿主坐标；SSR 白名单 174 → 175，`open` 快照禁 JS 可见标题与位置、`hydrate()` 校验结构后不重建 shadow。新增 10 语言 `floatingPanel.label` / `floatingPanel.close`、中英组件页（含演示与 JSDoc 生成的方法表）、`qa-regression/floating-panel.spec.ts`、SSR DSD 专项夹具；不做 portal / 持久化 / 窗口管理器 / 模态遮罩。
- **`oas-floating-panel` fix round 1（独立复核）**：① **coarse 44px 手柄覆盖标题栏/关闭钮（Critical）**——标题栏（含关闭钮）建立更高层叠上下文（`z-index: 2` vs 手柄 `1`），`n`/`ne`/`nw` 与 `e`/`w` 手柄竖向起点改为标题栏高度 token（coarse 下标题栏与关闭钮同高 44px），触屏拖标题栏产生 `oas-move`、点关闭可关闭；qa-regression 增加 `elementFromPoint` 命中 + CDP 真实触摸回归。② **Esc 层顺序**——置前（`bringToFront()` / 主键 pointerdown）时把本面板 Esc 层 promote 到栈顶，一次 Esc 关视觉最前（A 开、B 开、点 A 置前 → Esc 关 A）。③ **forced-colors**——`.frame:focus-visible` / `.close:focus-visible` 补 `outline` 兜底（`box-shadow` 被禁用时不丢焦点指示）。④ **`rect` property**——运行时兼容字符串（对象走归一化，字符串原样走 attribute 通道；公开类型保持 `PanelRect`，Vue property 通道静态模板不丢值）。⑤ **首帧层级**——登记早于 render 时 `applyFront` 无 frame 可写，`render/update` 后按叠放态补写，单面板首帧即打开落在最前档。⑥ **断开期间改 `open`**——`onOpenEdge` / `onCloseEdge` 的 Esc 层、叠放、`previousFocus` 副作用加 `isConnected` 守卫，重连由 `onReconnect` 补齐（不残留吞 Esc 的幽灵层、不抢焦点）。Minor：`FloatingPanelActivateSource` 收窄为 `pointer | api`；`set open` 对齐族内 presence 约定（`''`/非 `'false'` 为真）；`hydrate()` 校验标题栏/关闭钮并在标题缺 `id` 时写回；边界先 `ceil`/`floor` 再夹取（亚像素不越界）、选择器限定 `getRootNode()`、viewport 用 `documentElement.clientWidth/Height`；标题栏分隔线 token 开口（`--oas-floating-panel-titlebar-border-color`）；`onFramePointerDown` 过滤非主键/非主指针；未命中边界告警台账上限 32；键盘缩放方向映射写进组件页并修正注释。
- **`oas-floating-panel` fix round 3（第三轮交叉复核）**：① **无标题面板可访问名称回落修复（Critical）**——title 槽判据由 `assignedNodes({ flatten: true })` 改为 `assignedNodes()`：真实浏览器 flatten 会把槽内 fallback `<span class="title-text">` 当分配节点返回，导致恒判「有标题」、i18n `aria-label` 分支不可达、labelledby 指向空元素（dialog 无名；happy-dom 的 flatten 不返回 fallback 使单测假绿）。`title` 插槽动态清空经 `slotchange` 切回 `aria-label`，填回切回 `aria-labelledby`；qa 断言改为「labelledby 指向真实 title id」，并把无标题面板纳入 axe 扫描。② **嵌套组件 shadow 内焦点关闭后丢到 body（Important）**——`restoreFocus()` 改为沿 `parentNode` → `ShadowRoot.host` 组合链判定焦点是否仍在本面板内（原来 `contains()` / `getRootNode() === shadow` 不跨组合边界），回归：聚焦面板内 `oas-button` 内层 `<button>` → 关闭 → 焦点回到打开前按钮。Minor：`min` 非正/非法（含 `0`）视为未提供回落缺省 `160,96`（非 1px 下限）并补单测与文档；初始 `rect` 在边界外时首次拖动瞬移夹入边界、手势进行中改 `boundary` / `boundary-padding` / `min` / `max` 不生效均记档；`before-close` 处理器内重入 `close()` 加 `closing` 守卫（一次逻辑关闭只派发一次，重入返回 false）。
- **`oas-floating-panel` fix round 4（内容滚动区键盘可达）**：上一轮把 axe `scrollable-region-focusable` 靠「调小 demo 内容避免溢出」规避，属掩盖不是修复。现在内容区 `.content`（`overflow: auto`）**仅在真实溢出**（`scrollHeight > clientHeight + 1` 或 `scrollWidth > clientWidth + 1`）且面板打开时补 `tabindex="0"`，不溢出/关闭态移除（不引入永久 Tab 停靠点，同 list body / resource scroller 口径）；焦点环复用 `--oas-focus-ring`（`box-shadow: inset`，不被框体 `overflow: hidden` 裁掉），forced-colors 回退 `outline`，不新增颜色。判定时机：`update()`、内容槽 `slotchange`、ResizeObserver（同观察内容盒与已分配内容元素；断开释放、重连重挂复判），写属性不触发重排。demo 新增「构建日志」溢出面板并重新纳入 axe 扫描；qa 新增「溢出补 tabindex / 键盘 Tab 落到内容区并 PageDown 真实滚动 / 放大不再溢出则移除 / 缩回再补」断言与 axe `scrollable-region-focusable` 显式零违规断言。
- **Task 11 fix round 2（最后一轮小修）**：① 自定义 locale 收口——`renderToString` 的 `locale` 类型改为 `RenderLocale | (string & {})`（保留内置补全，自定义名无需 cast）；文档明示「首次 `renderToString`（安装 shim）后再 `registerLocale()` 自定义语言包」及原因（i18n 主入口求值 `class extends HTMLElement`，裸 Node 先注册抛 `HTMLElement is not defined`）；新增 node 环境独立测试覆盖「未 bootstrap 直接注册失败」与「bootstrap 后自定义 locale 可用」，移除既有测试的 `as never`。② 性能基线——参照或本次 `gitDirty=true` 时 `computeSameShaNoise` 返回 `compared:false` + 原因，`validateBaselinePayload` 对脏参照只 WARN；`roundStats[].count` 增加一致性校验；在干净工作树以代码修复提交重刷基线（`gitSha` = 修复提交、`gitDirty:false`）。③ 文档更正——Next fixture `package.json` 描述改为「Next App Router + `@oas-ui/ssr` 验收、不使用 `@oas-ui/next` 入口」；PRD/architecture/engineering 改为「fixture 不覆盖 npm 安装 / `exports` 路径，当前无 pack smoke」。Minor：补 `devWarn` 在 `NODE_ENV=production` 静默测试；`--update-baseline` 独立子进程用例因需真实浏览器测量成本高未单列（写盘前校验与 `perf:browser:check` 共用同一函数）。
- **Task 11 fix round 1（独立复核）**：① `perf:browser` 样本校验收紧——`stats()` 不再过滤 NaN（空样本/非有限值直接抛错），每个指标必须 finite、每个场景 `count === rounds×perRound`，LCP 未采集写 `null` 并失败（不再写 0），`--update-baseline` 写盘前走与 `perf:browser:check` 相同的 `validateBaselinePayload`（样本不足拒绝写盘并非零退出）；新增 `perf:browser:selftest`（`scripts/perf/browser-bench.test.mjs`）构造缺样本/NaN/null LCP 断言非零退出；基线新增 `gitSha` / `gitDirty` / 发布包版本 / 「同 SHA 噪声」字段，跨 OS/CPU 或元数据缺失打 WARN；console error/warning + pageerror 口径（含结构校验页）写进文档。② `@oas-ui/ssr` 的 `RenderLocale` 扩为内置语言名子集（`zh-CN`/`en`/`ja`/`ko`/`de`/`fr`/`es`/`pt`/`ru`/`ar`），按需装载语言包；未注册 locale `devWarn` 一次并回退 `en`，宿主 `registerLocale()` 的自定义 locale 仍按名生效；补单测并移除 Next fixture 的双重 cast 与手工 ar 注册。③ `@oas-ui/nuxt` 的 `@nuxt/kit` peer 放宽为 `^3.16.0 || ^4.0.0`，`@nuxt/schema` 登记同范围 optional peer；Nuxt fixture 增加独立 `typecheck`，`pnpm start` 用 cross-env 显式 `PORT=4302 HOST=127.0.0.1`。④ **Next 16 适配器限制（本批不改适配器行为）**：`OasRegistry` 顶层 `import '@oas-ui/ui'` 会在 Client Component 服务端渲染阶段求值 `HTMLElement` 而失败；`docs/ssr.md` / 英文 SSR 指南 / `packages/next/README.md` 写明限制与 `useEffect` 动态导入临时写法，ROADMAP 登记 follow-up。⑤ fixture 水合断言补 shadow 内 `style` 数量 = 1、locale 负向断言补 `select`、Next `<html lang/dir>` 按 locale 注入、`reuseExistingServer` 陈旧服务风险与 Next fixture 包边界（文件 URL 加载主仓 dist ≠ npm 安装 `@oas-ui/next`）写进 README/PRD/architecture。
- **Next / Nuxt 生产 fixture 与真实浏览器性能基线**：新增 `packages/ssr/fixtures/{next,nuxt}`（Next 16 App Router + React 19、Nuxt 4 + Vue 3）——各自独立 `package.json` + `pnpm-lock.yaml`（`--frozen-lockfile`），不加入根 workspace、不进入 `@oas-ui/ssr` npm `files`，根 install/build 不触碰。fixture e2e 用 `*.e2e.ts` + 独立 `playwright.ssr.config.ts`（端口 4301/4302，零重试），覆盖同一进程冷/热混合请求 `zh-CN` / `en-US` / `ar` 并逐 ID 校验文案、禁 JS 下 DSD 快照可见、延迟脚本后 style 标记保持且指纹 meta 被消费（真水合不重建）、`oas-tool-call` 点击展开/收起各一次事件、console/pageerror 零。新增 `scripts/perf/browser-bench.mjs` + `docs/perf-browser-baseline.json` 与 `pnpm perf:browser` / `perf:browser:check`：固定生产 dist + Chromium + `workers=1`，CSR 5 warmup + 3×30、DSD 2 warmup + 3×15，记录 LCP/FCP/DCL/load/首批渲染/DOM 节点数/传输体积、原始样本与每轮 min/median/p95、环境元数据；数值回归只 WARN，仅测量无效非零退出。CI 新增独立 `ssr-fixtures` job，并在 test job 接入基线完整性校验。
- **`@oas-ui/nuxt` Nuxt 4 isCustomElement 生效路径修正**：module setup 现在同时写 `nuxt.options.vue.compilerOptions.isCustomElement`（Nuxt 4 真正读取的位置），保留 `vite:extendConfig` 钩子兼容早期 Nuxt 3。修复前 Nuxt 4 生产构建中模板里的 `oas-*` 会被当作未解析组件（SSR 只剩注释占位、Vue 告警）；修复后模板按原生自定义元素输出，客户端注册后正常 upgrade。同步补单测与 fixture 回归。
- **SSR 白名单收口九件 + 跨引擎 DSD smoke**：`@oas-ui/ssr` 白名单 165 → 174，NOT_SSR 47 → 38（总数 212 守恒）——conversation `oas-message-actions` / `oas-tool-call`、form `oas-swatch` / `oas-picker`、feedback `oas-pull-refresh` / `oas-notice-bar`、data `oas-image-group` / `oas-swipe-cell`、navigation `oas-index-bar` 全部真水合接管（`hydrate()` 采纳快照节点并恢复 raw 缓存，`update()` 不重建结构；缺关键结构回退 render）。渲染路径在 `__OAS_SSR__` 下不启动真实计时器/滚动联动/document 广播监听；连接态计时器与监听断开清理、重连重新登记清理（进行中手势不跨摘挂续传，按取消回弹、零事件），单次交互只派发一次事件。快照结构由属性决定：picker 初始滚动位来自 `value`（无 JS 时列仍可原生滚动，但选中换算/回写不生效）、swipe-cell 内容层偏移 0 直出且宿主显式 `open` 时 SSR 宽度 0 不删除该属性、index-bar header UID 稳定、image-group 在 update 内同步收集子图。新增最小跨引擎 DSD smoke（Firefox / WebKit 各一次，A/B/C 各一代表 + button 对照；WebKit 无 DSD 时断言 `shadowRoot===null` 并以 CSR 渲染替代路径验证），Chromium 主 DSD spec 增加 9 tag fixture。`oas-swatch-group` / `oas-bottom-sheet` 保持不纳入。

- **`@oas-ui/core/format-byte` 字节格式化 helper**：新增纯函数 `formatByte(bytes, { locale, unitSystem, precision })`，作为全库唯一的字节量格式化实现（零 DOM，Node 可直接导入）。默认 `unitSystem: 'iec'`（`B` / `KiB` / `MiB` / `GiB` / `TiB` / `PiB` / `EiB`，1024 进制）、`precision: 1`、`locale: 'en-US'`（SSR 与客户端确定性一致）；`unitSystem: 'si'` 按 1000 进制输出 `KB` / `MB` / `GB`…。进位阈值严格按进制幂，舍入触顶自动升档（`1023.96 B` → `1.0 KiB`、`1023.96 KiB` → `1.0 MiB`），档位封顶 `EiB` / `EB`（停留在最大单位，仍按 `precision` 输出）；`0` / `-0` 输出 `0 B`，负数保留符号，`NaN` / `±Infinity` / 非 number 返回空串，非法**或不受支持**的 locale 标签（`zh_CN` / `xx-YY`）统一回落 `en-US` 不抛错（不会落到宿主默认 locale）。仅经子路径导出，不进 `@oas-ui/core` 主入口。
- **`oas-relative-time` 相对时间展示组件**：新增独立展示组件（data 族，`@oas-ui/ui/data/relative-time`），把 epoch 毫秒 / ISO 8601 / `Date` 渲染为本地化相对时间。`value` 支持 attribute 与 property 双通道（`number` 为 epoch 毫秒、`Date` 写回 ISO attribute、`null` 清空），shadow 内使用语义化 `<time part="time">`，`datetime` 同步为 UTC ISO 8601；`locale` 依次取显式属性 → 最近 `oas-config-provider` → 全局 i18n → `en-US`（非法/不支持标签不抛错），`numeric` 支持 `auto`（默认，语义化「刚刚 / 昨天」）/ `always`；单位秒/分/时/天/月/年按固定因子四舍五入，触及下一单位上限即进位（59.5s → 1 分钟、23.5h → 1 天、12 个月 → 1 年），过去为负、未来为正。可选 `auto-refresh`（`"false"` 关闭）按单位节流（秒级 1s、其余 30s），页面隐藏暂停、恢复可见立即重算并续排，断开清理定时器与 `visibilitychange` 监听、重连恢复；未开启时不注册全局监听。非法/缺失值渲染安全空态（无文本、无 `datetime`、不显示 raw key / `NaN` / `Invalid Date`）；DSD 真水合，SSR 渲染路径不引用浏览器全局。不新增事件/方法/插槽，不并入 `oas-countdown` / `oas-statistic`。
- **无限滚动 headless 控制器（`createInfiniteScroll` / `InfiniteScrollController`）**：新增 `@oas-ui/ui/layout/scroll-area/infinite` 无渲染控制器（子路径入口，不进主入口/CDN union，保持组件用户零体积代价；作为 layout 家族 helper 型 L3 登记，独立按需链预算档 5 KB），消费 `oas-scroll-area` shadow viewport 或任意滚动根，不新增自定义元素、不复制滚动引擎。支持 `direction`（bottom/top/both）、`threshold`、`reverse`；双边缘独立 `idle/loading/error/complete`，同 edge 在途去重、不同 edge 并发；`load/retry/complete/reset/destroy` 全命令面，`signal` 中止在途请求，destroy/reset/complete 后迟到结果按请求代际丢弃（不写状态、不触发回调）。底部判定含 1px 亚像素容差（小数 scrollTop / 亚像素取整几何下不会「永远差一点」），顶部保持 `scrollTop <= threshold`；`load()` 省略 edge 时 top/reverse 取 top、其余（含 both）取 bottom，error 需显式 `retry(edge)`（`retry()` 重试全部 error）。`detach()` / `attach(null)` / 视口切换都会中止在途请求并解绑监听；被中止的 loading 复位为 idle 并在重新 attach 后重新武装，`error` / `complete` 不因 re-attach 复活；同一 viewport 的 `attach()` 重挂会重解析 `content` getter 并重绑内容侧监听/观察（宿主替换列表容器无需先 detach）。top 加载前记录首个可见内容项的视口位置与稳定 key（`keyAttribute` 默认 `data-key`，缺失回落 id；空字符串关闭属性键、仅用 id），结果落地后按锚点位移补偿 scrollTop；宿主重渲染替换节点按 key 重查，ResizeObserver 与资源 load 捕获继续处理异步撑高（资源观察只在锚点活跃期间建立、释放时统一解除），程序补偿的 scroll 回声不释放锚点，读者真实滚动接管后释放；加载抛错前若已有落地位移，先补偿再释放锚点。静态 root 的 viewport attach 时解析一次，content getter 在 update 与结果落地时刷新（宿主替换列表容器仍能按 key 重查补偿）；top 增长但锚点未补偿时停在边缘期间禁止自动续载，离开边缘/reset/显式 load 后恢复。`root` 支持 Element / 惰性 getter / null，无 DOM 与 SSR 下 attach 安全返回 false、update no-op、手动 load 仍可用。
- **`oas-splitter` opt-in 尺寸持久化（`storage-key`）**：新增可选 `storage-key`，开启后把尺寸与折叠态写入 `localStorage` 并在刷新/新实例恢复；不设 key 时零存储访问。版本化快照 `{ v: 1, mode, percent | sizes, collapsed, prev }` 覆盖 legacy `percent`、multi 完整 `sizes` 与折叠前尺寸（展开还原）。优先级为显式初始 `percent` / `sizes` / `collapsed` > 合法存储 > 默认值；恢复不派发 `oas-resize` / `oas-collapse`，用户操作事件次数不变。坏 JSON、版本/模式/形状不符、面板数或折叠索引越界、`getItem`/`setItem` 异常均安全降级；写入延迟合并，拖拽期间不逐 `pointermove` 同步写，`pointerup` 立即落盘；改 key 不自动重载、同 key 在线实例不 live sync；SSR 与 DSD 水合同步阶段不访问存储（微任务后恢复；legacy 形态不重建 shadow，multi 既有水合架构未改）。同时修复 multi 模式连接前显式 `collapsed` 属性被首渲染 `pruneCollapsed` 误删的问题。
- **`oas-config-provider` system 主题与可选偏好存储**：`theme="system"` 时 `theme` 属性保留请求值 `system`，实际生效的 `light` / `dark` 写入自身 `data-theme`，子树（含 Shadow DOM）实时跟随 `prefers-color-scheme`；显式主题名优先，缺失/空值仍继承外层。可选 `theme-storage-key` 显式开启偏好记忆（JSON `{"theme":"light"|"dark"|"system"}`）：首连/换 key 才恢复，显式 light/dark 恢复期优先于系统，之后重选 system 覆盖旧偏好并恢复跟随；同文档重选、同键 localStorage 事件、监听幂等与断连重连、存储异常降级均收口。SSR 确定性输出 `light`，服务端不访问 storage/MQL；中英文 guide 的 `<head>` 同步引导脚本按 requested/effective 双通道校正 root 与 provider。
- **`oas-theme-editor` light/dark 双套编辑与原子导入导出**：light/dark 各自保存独立 overrides，`editing-theme` 只选编辑桶（不劫持实际预览），provider 明暗切换应用对应桶；新增 `exportThemes()` / `importThemes()` 双套扁平 API（后者先完整校验形状与全部字符串 token，再一次替换两套，非法项零部分写入），旧 `exportJson` / `importJson` / `exportCss` 语义保持只作用当前桶；非预览桶经隐藏 probe 读取该套 computed 默认值（保留嵌套 provider/root 属性与内联上下文，probe 随即销毁）。导入接受任意 `--*` 变量（不限于内置 token 集）。
- **`oas-switch` 玻璃档选中态与 loading 可读性**：玻璃层新增 `--oas-glass-switch-track-mix`（light 88% / dark 与实心回退 100%），选中态轨道按比例加深；轨道内 checked 文案与 checked loading spinner 统一走实色 `--oas-switch-on-color`（无自定义色回落 `--oas-color-text-on-primary`）；自定义 `color` 在 glass 下把 mix 钉为 100%，保持原轨道色与 `pickOnColor` 择字口径。2 主题 × 2 checked × 3 真实底色 × 3 交互态真实采样门禁覆盖静止/hover ≥60、press ≥45；自定义色补浅色轨 + loading spinner 实色/可见回归。
- **Release 同 SHA 质量门禁**：发布 workflow 拆为 `verify-quality` → `publish` 两 job——发布前必须证明 tag 指向的提交在同仓库有完整 CI 绿色结论（其他 SHA / pending / failure / 空结果一律 fail closed），publish 固定 checkout 验证提交并以严格模式先跑 `release:check`（tag 必须解析到该提交、非 semver tag 直接失败）；两 job 权限各自最小。本地 `release:check` 行为不变（tag ≠ HEAD 仅警告）。本条面向工程/发布流程，不影响组件运行时。
- **`oas-table` windowed 视觉映射与可选视觉协议（`visual-total` / `visual-start`）**：行窗口渲染与期望区间请求共用同一份 abs/flow 记账——切片内含行内嵌展开行（或视觉协议生效）时，`oas-window-request` 的期望区间把可视窗口按视觉槽位映射回数据坐标，覆盖真实可见数据行及其展开属主行（不再按均匀数据网格猜测；此前切片展开数超过缓冲 + `WINDOW_MARGIN` = 12 时，快速跨越装载边界的滚动可能出现视觉重锚，本条目已收口该缺口，跨切片场景由下条可选协议保证）。`start` / `end` 永远是数据坐标；映射生效时 detail 附带可选 `visualStart` / `visualEnd`（当前可视窗口的视觉坐标，供宿主视觉取数）。去重升级为「同窗口」= 数据区间与视觉字段都相同——展开数或 `visual-total` 变化移动可视区间时，即使数据区间相同也重新派发；切片无展开且无协议时派发行为逐值不变。可选视觉协议：`visual-total`（全量视觉行数，不小于 `total`）与 `visual-start`（切片首行视觉行号）**同时有效**才启用——渲染 flow 从 `visual-start × 行高` 起、滚动总高按 `visual-total` 计，支持切片前已有展开行的宿主场景；协议生效后展开由宿主完全控制（本地点击展开钮只派发 `oas-expand` 并 devWarn 一次，不修改 `expanded`）。缺失 / 非法 / 只有其一 / 小于 `total` 时 devWarn 一次并整体回落当前模型；绝对数据行号（`data-row-index`、事件 rowIndex、ARIA、range/displaySnapshot）与非 windowed 路径不变。
- **`oas-table` windowed 数据源助手视觉适配器（`table/advanced`）**：`createWindowedSource` 新增可选 `visual` 适配器，宿主以单源布局驱动视觉协议——`getGeometry(dataStart)` 在初始化与每次响应回填时重新求值（请求与响应之间宿主改变展开布局时使用回填时最新快照），`writing` 内原子写 `window-start` + `visual-start` + `data`、`writing` 外写 `total` + `visual-total`（与本次响应同一快照，回声抑制不自拉取）；请求事件带有效 `visualStart` / `visualEnd` 时按 `getDataRange` 映射，取数区间为映射结果与事件数据区间的**并集**（事件 `start` / `end` 由组件计算、永远携带键盘目标行与视口缓冲 margin，不被映射裁剪或在严格 adapter 下被覆盖判定静默吞掉；无视觉字段或协议未生效时回落事件 `start` / `end`），且仅当协议生效（source 水位线与表格 `visual-total` 一致、表格视觉属性按表格同口径逐项重验：visual-start 截断后有限且 ∈ [0, visual-total]、visual-total > 0 且 ≥ 截断后数据 total）才消费视觉字段。映射非法（非有限 / end ≤ start / adapter 同步抛错）不 fetch、不残留在途标记、派发一次 `oas-window-error`（detail `{ start, end, visualStart, visualEnd, error }`，含视觉区间与原始数据区间）；geometry 非法（非有限、start<0、total≤0、start>total、total<数据 total，total 截断后比较）不写错误视觉属性（陈旧 `visual-start` / `visual-total` 移除、表格整体回落当前模型），数据照常回填并走同一失败事件——降级后表格请求携带的是本地口径视觉字段，助手不再映射（按事件 `start` / `end` 原样取数）。两种失败的恢复语义相同：**新窗口**事件可重试；**同窗口**推荐 `source.refresh()` 强制重拉（表格 winReq 同窗口去重与已装载覆盖判定可能吞掉同窗口重试）；初始同步配置错误直接抛给调用方且不写任何属性、不挂监听。不传 `visual` 不写任何视觉属性，既有行为逐值不变；`refresh()` / `destroy()` / 部分页补齐 / 过期请求中止行为保持，destroy 后迟到结果不写数据也不写视觉属性。

### 修复

- **维护批 ：SSR 快照确定性全量收口与 splitter 折叠语义收紧**：① **含 id 输出的白名单组件快照逐字节确定（表驱动固化，交叉审查后扩至全量 17 组件： 已收 index-bar / picker，本批补齐其余 15 个）**——全部含 id 输出的白名单组件从模块级/静态自增计数改为身份属性派生（`stable-id.ts` FNV-1a base36）：`oas-floating-panel` 标题 id（`panel-title`）、`oas-popconfirm` 气泡/标题 id（`title+description`）、`oas-avatar-group` 溢出面板 id（light DOM 头像子元素外征）、`oas-stepper` 步骤 tab id（`steps`）、`oas-chart` 面积渐变 id（系列索引）、`oas-tooltip` tip id（`content`，懒派生一次实例内不变）、`oas-menu` 菜单项 id 前缀（`items`）、`oas-tabs` tab/panel 关联 id（面板/子元素外征）、`oas-navigation-menu` viewport/子面板 id（`items`）、`oas-switch` / `oas-checkbox`（文案/value 派生）、`oas-radio`（value+name）、`oas-command` listbox/vlist id（`value`）、`oas-popover` 面板 id（`title+content`）。此前同属性两次`renderToString` 输出不同（自增 uid 进快照），服务端无法复现、缓存/快照比对不可靠。`oas-stepper` 同时收口：面板`id` 不再由组件代生成（同`steps` 的多实例会在文档级产生 duplicate id）——宿主显式设置面板`id` 时同步`aria-controls`，未设置时面板命名由`aria-labelledby`（指向派生 tab id，flat tree 解析）与自身内容承担。`oas-radio-group` 的互斥`name` 不进快照（groupName 为运行时唯一值，写进快照不可复现）——SSR 段跳过、水合后恢复互斥。回归：`packages/ssr/src/index.test.ts` 表驱动 18 形态（含 picker 三形态与 chart 面积渐变）的同属性两次渲染逐字节相等 + 反向断言（不同属性 → 不同 id）；**新增`whitelist-determinism.test.ts` 穷尽实测——全部 175 个白名单 tag 逐个两次渲染比对**，未来任何组件把自增计数写进快照都会自动红。② **`oas-splitter` 折叠语义收紧**——多面板模式增删子元素（面板数变化）时折叠态整体收敛（`collapsed` 属性移除、全部面板展开、快照落盘）：light DOM 子元素无稳定身份，结构变更后按索引保留会把折叠态错配到存活的相邻面板（零宽面板在「删除被折叠面板本身」的顺序下复发）。需要保持折叠时在增删后重新设置`collapsed`。组件页已更新语义说明。
- **维护批 ：真实缺陷与测试/文档诚信收口**：① **`@oas-ui/next` Next 16 SSR 预渲染崩溃**——`OasRegistry` 顶层`import '@oas-ui/ui'` 在 Client Component 服务端渲染阶段求值`class extends HTMLElement` 而抛`HTMLElement is not defined`；改为模块求值期的浏览器守卫动态导入（`if (typeof window !== 'undefined') void import('@oas-ui/ui')`），服务端安全跳过、客户端注册时机不变（早于水合，不延后到`useEffect`）；Next fixture 改为真实消费`<OasRegistry>`（撤销`useEffect` workaround，语言包静态 import 同步注册先于组件 upgrade），README / `docs/ssr.md` / 中英 SSR 指南撤销临时写法，node 环境回归（无 DOM 导入不抛 + 透传契约）与 fixture e2e 11/11 锁定。② **`oas-splitter` 多面板删栏**——越界折叠索引收敛（可折叠上限`n-1`）；重建后先归一尺寸再应用布局并回写`sizes` 属性与 storage 快照（此前 DOM/模型/属性/存储四方不一致，残留快照在下次按新面板数挂载时整份拒收、用户布局被重置）。③ **`oas-floating-panel` 标题栏实测 token**——写入目标移入 shadow `.frame`（宿主清`style` 不影响）、仅实测高于样式表基准时 pin（基准读取剥离自身内联——否则写入即回退自激，上侧/上角手柄被富标题盖住）、同值零操作防重复回调抖动；动态开启`resizable` 补挂标题栏观察；非`resizable` 不观察标题栏也不写实测 token。④ **`oas-picker` 全禁用列 ARIA**——全禁用列任何项不写`aria-selected`、列不写悬空`aria-activedescendant`，渲染（buildColumn/syncColumns）与滚动/键盘重绘（paintSelection）同口径门控（禁用项不写`"false"`）；option id 改身份属性派生（新增`@oas-ui/ui` 内部`stable-id.ts`，FNV-1a base36），同属性两次渲染逐字节一致（此前模块级自增 uid 使 SSR 快照不可复现；index-bar header id 同批）。⑤ **`oas-chart` 刻度 formatter**——缓存上限 64（FIFO）；fallback 构造双层 try，Intl 整体不可用时退化为`toFixed` 字符串兜底（绝不向渲染抛错）。⑥ **cdn-i18n 回归隔离**——`qa-regression/cdn-i18n.spec.ts` 两处`setContent` 假隔离（复用文档站已注册 registry）改为 route-fulfill 虚拟页真实导航，i18n/ui/pkg 路由锚保留；Content-Type 显式`charset=utf-8`（Firefox 对含中文未声明编码文档记 console error）。⑦ **文档对齐实现**——floating-panel 的 token 写入条件（移除「≥1px」旧述）、触屏建议尺寸`≥260,220`（顶部 88px + 底部 44px 热区占用后的可用区口径）、内容溢出段补「纯文本节点观察盲区」；notice-bar 补`aria-live` SSR 口径（多 items 快照恒`off`，升级后按真实偏好收敛）。

- **SSR 白名单收口九件（fix round 1）**：① `oas-index-bar` 程序化平滑滚动落定后若目标不可达（短内容 + 固定高度时 `scrollTop` 写不进去、或列表已滚到底），不再跑 scrollspy 把高亮算回第 0 节——保持用户选中的字母，`500ms` 后仍只派发一次 `oas-change`；② `oas-notice-bar` 拆「具名 handler 幂等绑定」与「幂等 cleanup 注册」，`onReconnect` 重新登记清理（此前 `cleanupFns` 被基类断开清空后不重登记，重连新开的 `setInterval`/`closeTimer` 在二次断开时成孤儿）；③ `oas-pull-refresh` 手势中被摘挂按取消复位（`pointerState`/`phase`/`data-dragging` + 回弹），重连后完整下拉仍恰好派发一次 `oas-refresh`（此前 `phase` 卡 `pulling` 永久失效）；④ `oas-swipe-cell` 同类复位 `drag`/`dragPhysical`/`data-dragging`（此前 `if (this.drag) return` 永久拦死后续横滑）；⑤ 跨引擎 spec 无 DSD 守卫分支改为断言 `shadowRoot===null` 并注入 bundle 验证 CSR 关键文本/事件（删除「三件组件 light DOM 文本可见」的不可能断言），索引栏 fixture 改为真正可滚动列表，「单次事件」补 500ms 后显式复核。

- **SSR 白名单收口九件（fix round 2，交叉复核）**：① `oas-notice-bar[scrollable]` 的 DSD 快照正文重复渲染（禁 JS 时两行、bar 高度翻倍、overflow 裁剪失效）——根因是 SSR 段把宿主内容物化进 shadow 内嵌 `<oas-marquee>`，而渲染器只序列化宿主 light DOM、不处理 shadow 内嵌套元素，于是「源份 + marquee 克隆份」被当普通内容一起直出。现在 SSR 段不物化 marquee（`isSsrRuntime()`），快照保留 probe 的单份插槽投影；`hydrate()` 在 scrollMode 下清空物化指纹，升级后 update 重新物化（不做这一步会得到空白通告栏）。主 DSD spec 新增真实浏览器夹具：禁 JS 正文只出现一次、bar 高度与单条 `items` 夹具一致（±1px）、升级后仍单行且 marquee 滚动动画生效。② 快照版本闸门：`tryHydrate()` 现在校验 `data-oas-ssr-v === SSR_SNAPSHOT_VERSION`（新增 core 导出常量，与 `@oas-ui/ssr` 写入值有相等断言锁定）——版本缺失（更早产物）或不等（未来版本）一律回退 `render()`，不再只凭 `data-oas-ssr` 的 tag 命中就静默接管跨版本快照。`oas-notice-bar` / `oas-pull-refresh` / `oas-swipe-cell` / `oas-swatch` / `oas-tool-call` 的 `hydrate()` 补齐关键子结构校验（bar+content+carousel+marquee+双 action、root+track+indicator+content+label+arrow、root+content+actions+actions-start、唯一 `button[part=swatch]`+样式表、tool+head+body+两段 args/result），残破快照回退 render 而不是空引用静默失效。③ 同批收口：`isSsrRuntime()` 成为唯一实现（splitter / affix / popover 的旧副本迁走）；`oas-index-bar` 分节容器改 `role="group"`（`aria-labelledby` 挂在无角色 div 上是 generic 禁命名，读屏会丢掉节名）；`oas-picker` 空列不再写悬空 `aria-activedescendant`、option id 加实例 uid（同页多实例 IDREF 不再串号）；`oas-notice-bar` 的 `aria-live` SSR 口径（SSR 无法感知 reduced-motion，多条 items 快照恒 `off`，升级后收敛）与 `oas-swipe-cell` 的 `open` 残留语义（受控输入保留、目标侧不可达时无视觉开态，读实际开侧用 `open-side`）如实写进组件 JSDoc 与中英文档。

- **`oas-splitter` 持久化零交互覆盖已有快照（fix round 1）**：首连恢复完成前抑制持久化——mount 期显式 `collapsed` 引发的内部折叠、升级前 own `sizes` 回收触发的 setter 不再覆盖已有快照，无快照时也不新建 key；用户交互后恢复正常写入。写入合并语义收口：调度时捕获 `storage-key`（窗口内改 key 本次仍写旧 key，key 移除则取消），flush 前比较上次快照字符串与 key（相同快照不重复 `setItem`），恢复成功把原始串记为已写；`disconnectedCallback` 在 120ms 窗口内 flush 一次；legacy `percent:0` 按形状不符拒绝；双击复位基线保持显式初始属性/默认值（恢复不改变基线，复位结果按用户操作写回）；恢复只尝试一次（首连无 key 后补 key、恢复微任务前断开重连均不恢复）。multi 连接前显式 `collapsed` 生效时 mount 期派发一次 `oas-collapse`，与 legacy 对齐。
- **`oas-chart` y 轴小数刻度与标签留白**：刻度改走 `1/2/2.5/5/10 × 10^n` nice 步长序列（单轴/双轴/radar/堆叠柱共用内部 `ticks`），标签精度随步长动态化（0.0025 保留四位、2.5 保留一位）并移除显示层 `Math.round`；小数量程不再退化为整步压底。量程顶按 nice 档向上取整：raw max 90 → 100、双轴右轴 10 → 10（旧 ceil 为 92 / 12，属接受的可见变化），文档已记录。浮点噪声按 15 位有效数字收口；步长 ≥1e6 或 <1e-4 时标签用科学计数（`2.5E8` / `1E-5`）；左轴与双轴右轴刻度列宽按实际格式化文本按需留白（不新增公共配置），小数标签不越出 viewBox。SSR 快照与客户端一致，qa-regression 以真实 `getBBox` 锁定 dark/RTL 与零 console 告警。fix round 1：选档后严格校验 `max >= rawMax`，浮点尾差（0.4000000000000001 等）顺延下一合法档；上溢（1.7e308 / `MAX_VALUE`）钳到 `MAX_VALUE` + 等分 step、下溢（5e-324）用 `MIN_VALUE` 作步长，`values` 全有限且末值 = max，非有限 raw 用零哨兵、非有限 value 显示 `—`；`Intl.NumberFormat` 缓存并对非法 locale（`zh_CN` / 自定义名 / 非 ASCII / 空串）固定回退 `en-US`（SSR/客户端一致），Chart.update 不再抛 RangeError；provider `de-DE` 断言 `0,05`，`ar` 科学计数只锁可渲染不锁字形。fix round 2：`nextNiceStep` 去掉 `10 ** exponent` 下溢依赖，改按当前 step mantissa 乘 `2/1.25/2/2/2`（次正规 ×1.25 回退 ×2），`5..10 × MIN_VALUE` 不再误判上溢为 `MAX_VALUE`；`niceStep` 对 `[MIN_VALUE, 2×MIN_VALUE)` 返回正有限步长，随机量级覆盖 -324..308。
- **`oas-theme-editor` 根 class 式暗色下的预览桶误判与运行时切换不回收**：`previewTheme()` 原先只认最近 `[data-theme]` 祖先，文档站（VitePress `html.dark`，无 `data-theme`）暗色页被当成 light——双套导出两桶相同、编辑 dark 桶不落预览。现无 `[data-theme]` 祖先时回退根 class 式暗色（`dark` / `dark-theme` / `theme-dark`）；显式 `[data-theme]` 祖先仍优先，`high-contrast` / 自定义主题名按 light 桶（两桶模型不臆造第三桶）。运行时 add/remove 根 class 不会触发属性回调：组件观察 `document.documentElement` 的 `class`（断开时 disconnect，重连重挂），变化后 reconcile 内联预览；`exportThemes()` / `exportJson()` / `exportCss()` / 导入/编辑/预设等读取或写入入口在动作前先 `syncPreviewTheme()`——旧桶内联值不再污染另一桶导出/预览，dark 桶真实落预览。
- **`oas-theme-editor` 同行合法写入清除胶粘非法草稿**：非法文本/数字草稿后用同一行色板或滑块写入合法值时，清 `is-invalid` 并回填新值（此前草稿永久保留，值显示与实际写入不一致）；切桶/双套导入/reset 等外部同步仍按既有口径保留非法草稿，不打断编辑。
- **`oas-theme-editor` 数字输入非法态可见**：`.is-invalid` 原先只覆盖颜色文本框，数字输入仅加 class 无视觉；现两者统一 danger 色 1px 边框 + 内描边。
- **system 主题 `<head>` 引导：provider 离开 system 后 root 滞留旧主题 / 交接后被 MQL 抢回**：中英文 theming / SSR guide 的四份脚本按 requested `theme` 变化交接——provider 从 `system` 显式切到 `light` / `dark`（或自定义主题名）时，把该 provider 的新 effective 镜像到 root 并继续跟随其后续显式主题（`attributeOldValue` 识别离开 system，写入前比较现值防 Observer 自激）；恢复 `system` 时重新交还 MQL。只要该已交接 provider 仍连接且 requested≠system，它的 effective 就是 root 唯一权威：MQL / 同键 storage 事件仍更新其它 system provider，但不得把 root 抢回旧 preference；provider 断开或恢复 system 才交还 MQL。此前 root 停留在最后一个系统主题（页面底色与 provider 子树分裂），交接后一次系统配色切换又会把 root 拉回旧 preference。DSD 回归覆盖 system→显式 dark / 显式 light 双向、emulateMedia 明暗往返、同键 storage 事件与 provider 断开交还，root/provider 始终联合、真实 token 底色一致。
- **`@oas-ui/ssr` locale 请求局部化**：`renderToString` 的显式 `opts.locale` 改为只影响本次调用及嵌套子树——渲染器在共享 document 内创建本次调用独立的临时 `<oas-config-provider locale>`，目标元素挂其下同步渲染（输出不含 provider 包装），`try/finally` 清理；不再全局 `setLocale`（不改全局 locale、渲染段不触发 locale/translator 广播，i18n registry 一次性装载副作用除外），i18n registry 装载与内置 zh-CN / en 语言包注册收敛为单一 ready Promise。此前并发渲染（同一轮 `Promise.all` 混合多语言，冷加载时尤甚）存在 setLocale 与渲染错位配对：请求串语言、全局 locale 被永久改写并多次广播。未传 `locale` 保持旧行为：沿用调用时全局 locale。
- **`oas-sidebar` 嵌套头像子项重复行首占位**：带 `avatar` / `avatarText` 的嵌套子项不再保留 18px 空图标槽，头像与 label 之间只保留一次行 gap；普通无图标子项仍保留缩进占位，既有层级对齐不变。
- **`oas-table` 主从详情（`table/detail`）`selectByKey` 显式等待与可取消**：未命中等待改为显式 opt-in——默认（无选项）在有效 windowed（`windowed` 属性在场且 `total` 有限、截断后 > 0）未命中时保持现状（不改选中/面板、零事件、无可见等待），普通模式未命中仍清空选中；`selectByKey(key, { waitForRow: true })` 在任何模式下未命中都挂起等待 `data` 到达，命中后落地一次并派发一次 `oas-detail-change`。等待只由数据命中、显式取消或 abort 结束：模式、`windowed` 属性、`total` 变化与 MutationObserver 批次不再终止等待（同批与不同批命中结果一致）；普通模式 `data` 删除选中行时 `onClose` 照常触发但等待保留，等待键随后到达仍落地。`selectByKey(key, { signal })` 支持 `AbortSignal`：已 aborted 的信号不建立等待（回落默认语义），等待中 abort 只取消等待（不改选中/面板、不派发事件），自然落地后 abort 无副作用。`close()` / `select()` / 行或单元格点击 / `Enter` / `Esc` / `destroy()` / `row-key` 变化或再次 `selectByKey()`（新键覆盖旧等待）都会取消等待，取消不补派发等待键的选中事件。无选中时的 `Esc` 只在本实例的表格/面板内取消等待，不注册 window 全局兜底；`closeOnEscape: false` 时完全不响应 Esc，启用 range 且存在活动选区时，表格内第一次 Esc 先清选区、等待保留。`total` 为 0 / 非法 / 截断后为 0 按普通模式处理。
- **`oas-table` 区域选择（`table/range`）禁用不再覆盖外部 tabindex**：range 只恢复自己最后写入且仍未被改写的 `tabindex`；拥有期间其它能力写入的值原样保留，交由 grid-navigation 接管时也不回写陈旧原值。
- **`oas-table` windowed 数据源助手（`table/advanced`）**：宿主外部清空 / 替换 `data` 或切换 `window-start` 后，同窗口请求会按表格当前切片重新拉取；`fetchRows` 同步抛错与 Promise 失败现在都会派发一次 `oas-window-error` 并允许同窗口重试（此前同步抛错会留下在途标记，使同窗口不再重试）。
- **`oas-table` windowed 行内嵌 expand 视觉槽位**：`row.expand` 展开内容行不再与下一数据行共享视觉槽位（此前后续行错位、tbody 总高随滚动裁剪漂移、窗口边界行被误裁剪/误纳入）；滚动总高稳定计入当前切片的 expand 槽位，多行展开与已装载的全量末行展开可见；切片越界时越界行及其 expand 不渲染（对齐既有「越界行不渲染」契约），最后合法数据行的 expand 保留。绝对数据行号（`data-row-index`）、ARIA 口径与非 windowed 路径不变；无 expand 时渲染逐值等价（含展开切片的 `oas-window-request` 区间映射随后由「视觉映射与可选视觉协议」条目收口）。

### 变更

- **`oas-upload` 文件大小显示迁移为 IEC 单位（`KB` → `KiB`，用户批准的可见变化）**：列表行、`template[slot="item"]` 的 `[data-item-size]` 绑定与预览浮层的大小文案改为 IEC 单位（`B` / `KiB` / `MiB` / `GiB` / `TiB` / `PiB` / `EiB`，1024 进制；`B` 档取整，非 `B` 档固定 1 位小数，如 `2048` 字节显示为 `2.0 KiB`、`2.5 MiB` 不再写作 `2.5 MB`）。其中 **≥1 GiB 现在显示 `GiB` 档**（旧实现封顶 `MB`，`1.5 GiB` 写作 `1536.0 MB`；属本版新增档位）。`max-size` 输入同时接受 IEC 写法 `KiB` / `MiB` / `GiB` / `TiB` / `PiB` / `EiB` 与 `TB`（`KB` / `MB` / `GB` 保留，均按 1024 进制）；边界语义：非空但无法解析的值按「不限制」，`devWarn` 只在开发环境输出（生产构建摇掉告警后即静默不限制，属明示行为），乘积溢出双精度与数字本身超出双精度可表示范围（超长数字字面量）都夹到 `Number.MAX_SAFE_INTEGER`，`0.4B` 这类舍入到 0 的正数写法按 1 字节，显式 `0` 仍为不限制。统一由 `@oas-ui/core/format-byte` 产出（删除 Upload 内的本地格式化实现）。进制、字节计算与上传/裁剪主流程不变，仅扩展 `max-size` 可解析写法、显示标签与舍入进位口径更名；其他组件不迁移。
- **`oas-back-top` 默认 `theme="light"` 在暗色页面呈现浅色表面（可见行为变化）**：`[data-theme="light"]` 自本版起是真实生效的全局浅色 token 规则（此前只在 `:root`/`:host` 上无对手，组件默认写 `data-theme="light"` 看起来像跟随页面）。因此暗色页面里默认（`theme="light"`）按钮渲染白底深字，而不是继承暗色：`light` 永远是浅色表面。该语义与组件既有文档一致，本版不改回隐式继承；暗色页面需要深色按钮请用 `primary`（无自身主题块、继承页面 `--oas-color-primary` 与 on 色）或覆盖对应 token——`dark` 是自动反色变体，在暗色页面会反色为亮底深字，不能用来取得深色外观。已补暗色页面 light/primary/dark 三变体真实 computed 外观回归。

### 优化

- **`oas-json-viewer` 滚动与搜索重绘**：窗口内滚动、键盘移动与 `scrollToPath()` 复用已算可见行，状态未变时跳过行 DOM 重建，搜索祖先展开集按命中缓存——大文件连续滚动 / 搜索跳转更顺滑；自定义 toggle 模板新增、原地更新或移除时仍强制重建行 DOM。公开 API、属性、事件与视觉不变。按需链 gzip 约 32.8 KB（较当前 32.5 KB 增约 0.3 KB），仍低于 35 KB 硬预算；`perf:size` 的 WARN 为既有预警线。

## [2.6.4] - 2026-10-26

### 新增

- **`oas-virtual-list` 键盘行导航（opt-in `keyboard`）**：roving tabindex + ↑/↓/Home/End/PageUp/PageDown，活动行自动滚入视口；新增 `active-index` / `activeIndex` 与 `oas-active-change`（`detail: { index, item }`，宿主写入不回声）。未开启 `keyboard` 时保持原视口 Tab 聚焦行为。容器为 `role="listbox"`、行为 `role="option"`，宿主 `aria-label` 转发给列表容器。
- **`oas-tree` 多选 Shift+↑/↓ 键盘扩选**：在已有 Shift 点击范围选择基础上，Shift+↑/↓ 按可见顺序把锚点范围扩到当前行；Ctrl/⌘+Shift 为并入，纯 Shift 为替换。
- **`oas-tree` 拖拽指示线 token 化**：新增 `--oas-tree-drop-line-color` / `--oas-tree-drop-line-thickness` / `--oas-tree-drop-inner-bg`，不覆盖时保持原 primary 色、2px 与 12% 混合底。
- **`oas-tree` 多选 Shift 范围选择**：`multiple` 下新增 Shift 点击按当前可见顺序（过滤/折叠后）从锚点范围选择，纯 Shift 替换、Ctrl/⌘+Shift 并入现有选择；`oas-select` 的 `detail` 增 `selectedIds`（全量选中集合，单选为单元素数组，旧字段 `key` / `selected` 保持兼容）。范围跳过 disabled / `selectable:false` 节点。
- **裸导入可解析性门禁**：新增 `pnpm exports:check`，扫描源码 `@oas-ui/*` 导入并按各包 `package.json#exports` 映射校验构建产物存在；`pnpm build` 构建后自动执行，避免发布后子路径 import 失败。

- **`oas-json-viewer` JSON 查看器**：只读 JSON 树，支持折叠/展开（`expanded` 受控或非受控）、大小写不敏感搜索与命中导航、JSONPath / 原始值 / 子树 JSON 复制、固定行高虚拟滚动、键盘导航与 `aria-activedescendant` 读屏语义。`text` attribute（SSR/DSD）与 `data` property 双通道，非法文本错误态可自恢复；10 个语言包补齐工具栏文案。
- **`oas-json-viewer` 自定义展开/收起图标**：新增 `template[slot="toggle-collapsed"]` 与 `template[slot="toggle-expanded"]` 插槽，支持文本、SVG 或带框 `+` / `−`；未提供模板时保留默认三角形，叶节点不显示图标。

- **`oas-diff-viewer` 文本差异查看器**：零第三方依赖的只读文本 Diff，行级 Myers + 词级高亮，`unified` / `split` 双视图（窄容器自动降级），未修改区块 `context` 折叠与 `expandAll()` / `collapseAll()`，对齐行虚拟滚动，`old-text` / `new-text` 双文本通道与 `stats` / `oas-diff-change` / `oas-hunk-toggle`，完整键盘与 `role="grid"` 读屏语义；`ignore-whitespace`、`max-edits` 降级、`wrap` 折行、10 个语言包文案同步；新增主题 token `--oas-color-diff-*`（不透明增删底色/词级高亮/行号文字）；纳入 SSR/DSD 白名单。

- **`oas-log` ANSI 着色**：新增 opt-in `ansi` 属性，解析每行 ANSI SGR 转义序列（16 / 256 / truecolor 前景与背景，加粗 / 暗淡 / 斜体 / 下划线 / 反显），转义码与非 SGR 的 CSI / OSC / 多字节 ESC / C0 控制字符从显示文本剔除（保留制表符）；16 色走 `light-dark()` 双主题可读色板（CSS 变量 `--ansi-*` 可覆盖单色），256 / truecolor 前景按感知对比度自动校正浅色与暗色取值，彩色背景按对比度择优（16 色背景保证至少一档黑 / 白达标）；与 `keyword` / `highlight` / `levels` 组合不丢色，搜索按可见文本匹配，通道未变时追加日志零重建。

- **`oas-table` advanced 高级能力入口**：新增独立子路径 `@oas-ui/ui/data/table/advanced`，提供纯函数 / 列工厂：`pivot` / `pivotTable` 透视矩阵与表格列、`compileFormula` / `formulaColumn` 无 `eval` 的安全公式列、`compileQuery` / `filterRows` 查询构建器、`toTsv` / `parseTsv` 表格区域导出解析；不注册自定义元素、不引入编辑/表单控件，主 `table` / `table/core` / `table/edit` 边界不变。

- **`oas-table` Pro 能力第一批**：新增独立子路径 `@oas-ui/ui/data/table/format`（条件格式：规则引擎、单元格/整行装饰、`when` 公式）与 `@oas-ui/ui/data/table/view`（视图状态捕获/应用：列显隐/顺序/宽度、排序、过滤、分页、分组等结构态）；默认 table 链不加载，`setConditionalFormat` / `captureViewState` / `applyViewState` 按需使用。

- **`oas-table` Pro 能力第二批**：新增独立子路径 `@oas-ui/ui/data/table/range`（区域选择 + TSV 剪贴板：点击/拖拽、方向键移动、`Shift+方向键` 扩展、`Esc` 清空、`Ctrl/Cmd+C` 复制、`Ctrl/Cmd+V` 派发 `oas-range-paste`；选区以行键 + 列 key 锚定、roving tabindex、windowed 离窗仅不装饰）、`@oas-ui/ui/data/table/history`（撤销/重做：按行键回写、键盘快捷键、受控/windowed 让位、`oas-history-change`）与 `@oas-ui/ui/data/table/detail`（主从详情宿主侧 helper：行点击/`Enter` 打开、`Esc` 关闭回焦、`data` 变化刷新）；`table/advanced` 增补 `createHistory` 通用撤销栈与 `createWindowedSource` windowed 数据源助手。默认 table 链不加载。

- **`oas-table` Pro 能力第三批**：`range` 补齐剪贴板闭环（表头复制 / `cutRange` / `applyRangePaste` 写回 / 数值序列 `fillRange` 与填充柄）、多选区（Ctrl 追加矩形）、键盘窗口（Home/End/PageUp/PageDown、越界 pending）、`aria-live` 选区播报；公开 `row` 统一为 `data-row-index` 展示集行号，与单元格事件一致。`recordHistory` / `withHistoryBatch` 支持显式命令与单条事务，`enableHistory` 监听 `oas-range-write` 合并为一条撤销；`table/view` 新增 `saveViewState` / `loadViewState` 持久化适配器（可自定义 key、完整快照恢复）；`table/detail` 新增 `selectByKey` / `close` / `onClose` 与多实例 Esc（最近激活实例优先，关闭后回退）。默认 table 链不加载。

### 变更

- **`oas-range` windowed 选区语义**：离开当前窗口的行不再使逻辑选区失效；选区仅在已渲染单元格上装饰，复制/剪切只处理当前已渲染单元格，并支持跨窗口扩展（Shift+方向键触发带 margin 的 `oas-window-request` 并滚动到目标行）。
- **`oas-table` 编辑事件补充旧值**：`oas-edit` / `oas-edit-cancel` 的 `detail` 新增 `oldValue`（提交前字符串值）与 `oldRawValue`（编辑前原始形态，保留 number / boolean / string[] 类型）；既有字段不变。
- **table 默认入口改为基础表格（v2.6.4）**：`@oas-ui/ui/data/table` 不再默认包含行内编辑；使用 `editable` / `actions` 需显式 `import '@oas-ui/ui/data/table/edit'`。`@oas-ui/ui` 全量入口与 CDN 数据族仍包含编辑。`@oas-ui/ui/data/table/core` 标记 deprecated（等价默认入口），v2.6.5 移除；迁移时把 `table/core` 改为 `table` 即可。
- **`gear` 图标重绘**：原「3/4 圆 + 三根短线」与 `refresh` 视觉同族、易被误认为刷新；改为 8 齿外轮廓 + 中心圆孔的标准齿轮，16 / 32 / 96px 下均可辨识。
- **导航 landmark 宿主命名**：`oas-breadcrumb` / `oas-pagination` / `oas-anchor` / `oas-index-bar` / `oas-navigation-menu` 新增宿主 `aria-label` 优先转发到内部 navigation landmark，空值回退 i18n 默认名，便于同页多个导航地标注解区分。
- **`oas-table` 表头对齐可配置**：新增表格级 `header-align` 与列级 `headerAlign` / `<oas-table-column header-align>`，支持 `follow`（默认，跟随列）/ `left` / `center` / `right` / `default`（浏览器默认）；`number` / `currency` 默认 `follow` 时右对齐，多级表头分组标题仍居中。
- **`oas-command` 非虚拟列表键盘滚动**：非虚拟模式下方向键移动 `activeIndex` 时同样将活动行滚入列表视口，与虚拟模式行为对齐。
- **`oas-popover` 受控时序**：`oas-open-change` 改到 DOM 状态提交后派发，监听器内同步反向写 `open` 不再被外层旧状态覆盖。
- **宿主可访问名转发**：`oas-tabs`（tablist）、`oas-segmented`（radiogroup）、`oas-table`（grid）新增宿主 `aria-label` → 内部角色容器转发，运行时更新即时生效；缺省不设置。修复宿主 `aria-label` 在 shadow 内失效导致读屏无名的问题；`oas-tabs` 改名不重建标签钮、`oas-table` 改名不重建数据行。
- **共享前景色按对比度择优**：`shared/on-color` 由亮度阈值 0.35 改为按 WCAG 对比度在黑/白候选中取更高者（候选不可解析时回落旧启发式）。`oas-avatar`、`oas-badge`、`oas-button`、`oas-switch`、`oas-toggle-group`、`oas-toggle-button` 等实底消费方的前景色可能由白转深（对比度提升）；`#ff6b00`、`#16a34a` 等中间色调更可读。`oas-tooltip` 的候选为 token 时仍走旧亮度启发式（对比度择优仅支持可解析实底色）。
- **`oas-command` 列表变化重置高亮**：可见项 value 序列变化时 `activeIndex` 归零，修复过滤/受控回写/items 重建后 Enter 命中旧索引的竞态；无关属性重渲染保留当前高亮。
- **`oas-statistic` loading 互斥**：加载态隐藏整个数值内容容器（含 `slot="value"` 自定义内容），只显示骨架；取消 loading 恢复。修正原先骨架与数值并存的视觉缺陷与假绿测试。
- **`oas-popover` / `oas-popconfirm` 重连恢复**：打开态 `remove()` 再 `append()` 后幂等重压 Esc 层、重挂外点/滚动监听（popover 另恢复 modal 焦点陷阱），不抢焦点；同时修复二次断开时清理注册未复位导致的 Esc 层滞留。
- **`oas-table` 行 key 回退缓存**：无 `row-key` 时按行对象 WeakMap 缓存 `JSON.stringify` 回退 key（同一对象只序列化一次），20 行全量渲染的 stringify 调用由 40 次降到 20 次、选中变化增量路径由 10 次降到 0；`row-key` 命中路径零 stringify。

- **`oas-bottom-navigation` 语义修正**：不再伪装成无 panel 的 `tablist`——容器改 `role="navigation"`，当前项改 `aria-current="page"`（原 `role="tab"` / `aria-selected` 移除；`aria-disabled` 与视觉不变）。键盘模型同步改为 navigation 惯例：全部可用项 Tab 可达（原 roving tabindex 仅激活项可聚焦），方向键/Home/End 保留为增强焦点移动。宿主 `aria-label` 转发到内部 navigation 地标（同页多实例可区分，缺省回落内置文案）。读屏语义更准；依赖 `aria-selected` 选择器的宿主样式需改为 `aria-current`。
- **受控 `open` 回声抑制统一**：`oas-date-picker` / `oas-time-picker` / `oas-cascader` / `oas-combobox` / `oas-color-picker` / `oas-dropdown` / `oas-tooltip` / `oas-popover` / `oas-hover-card` / `oas-popconfirm` 在宿主自己增删 `open` 属性吸收状态时**不再回派 `oas-open-change`**（host 已知，避免双向绑定回环）；组件内部用户交互（点击/hover/focus/Esc/外点/确认/取消）导致的开关照常派发；tooltip 的 `source`/`reason` 与 popconfirm 的 `reason` 内部路径语义不变（宿主写属性不再产生 `source='attribute'` / `reason='api'`）。以上浮层（含 select / tree-select）受控口径一致；`context-menu` / `command` / `menubar` 保留各自「外部可写并派发」的既有声明式设计（文档已明确），不在本次迁移范围。父浮层级联关闭嵌套子浮层同样按宿主写属性口径静默（子层不派发事件）。
- **浮层二次断连监听清理**：`oas-dropdown` / `oas-context-menu` / `oas-sidebar` / `oas-tour` 在 `disconnectedCallback` 幂等移除 document/window 级监听（外点、scroll/resize、快捷键、滚动跟随），修复「打开态断开 → 重连 → 再断开」后监听残留；首轮断连/重连行为不变。
- **`oas-backdrop` 开启完成事件归位 after-\* 家族**：动画完成加发规范名 `oas-after-open`，`oas-after-show` 保留为兼容别名（DEP-EVENT-0006，不排期移除）。
- **配置注入通道统一**：`injectValue` 在 provider 同名 attribute 之后增加 `config` JSON 兜底（`{"oas-tag":{"size":"small"}}`）——`config-provider` 的 JSON 通道不再只有 `oas-button` 消费。当前经注入通道消费的键为 `size`（全库 23 个组件）；`variant` 仍只有 `oas-button` 消费，其余键随组件接入逐步生效。
- **`oas-gantt` 不可排程守卫**：任务日历为空（资源 `shifts: []` 或 workdays 交集为空）时，auto-schedule 依赖推进**不再把任务排进不可用日**（旧行为会把任务落到该资源不可用的日子，测试数据里表现为周六）——保持原日期、devWarn 一次并打 `.conflict` 标记（生产环境也可见）；下游按冻结日期排程，依赖违约照常在前驱标出；`mso` 显式锚点不受此守卫影响。

### 工程

- **system 主题 head 引导脚本防漂移**：新增 `packages/docs/head-theme-script.test.ts`——中英文 theming / SSR 四份 `<head>` 引导脚本去掉注释与空白后逐字一致、可被 JS 解析，并锁住 `matchesProvider` / 离开 system 交接 / `attributeOldValue` / root 写入前比较 / 不写 storage 契约；单边改动（只改一种语言或一个页面）即失败。
- **`perf:size` 发布产物裸导入门禁**：未声明的裸导入直接 FAIL 并列出说明符/文件；浏览器端包（ui/core/i18n/icons/ssr/theme）零第三方，`@oas-ui/ssr` 的 `happy-dom` 为唯一例外；`@oas-ui/next` / `@oas-ui/nuxt` 适配器的 peer 依赖（react/react-dom/@nuxt/kit）按包声明放行。新增 `--self-test` 覆盖红绿两侧。
- **table/core 体积口径随默认入口按需化退役**：`table/core` 改为默认入口的 deprecated 别名后不再单独计量，原「core 严格小于 table」相对断言与独立预算一并移除；主链绝对值预算保留。
- **`qa:audit` 事件只断 length 维度入 `--check`**：新增 `--max-event-len`（默认 105），阈值定位为防增量而非清零。
- **SSR 白名单计数门禁**：`pnpm ssr:check` 校验 `WHITELIST` 长度与 `docs/ssr.md`、中/英文 guide 的计数一致（`docs/ROADMAP.md` 可选），计数声明缺失/改写也失败。
- **e2e 稳定性**：demo-coverage 与 notification 改为 `networkidle` 就绪后交互；Playwright preview 默认不复用旧服务（仅显式 `E2E_REUSE=1` 才复用），杜绝陈旧 dist 导致的假失败；marquee 采样窗为空时不再把空数组中位数当方向错误；WebKit 补 `oas-form-item` 跨 shadow 错误关联或 `role=alert` 兜底用例。
- **文档与组合方案**：补充 tree 文件浏览器 recipe、i18n link/workspace 双实例 FAQ 与 README 说明，明确 table range 写回与 `edit-controlled` 边界。
- **发布性能口径**：`json-viewer` 按需链实测 32.5 KB，较初版 ≤32 KB 目标高 0.5 KB，仍低于 35 KB 硬预算；增量来自复制反馈浮层、深嵌套容错与图标模板，后续优先压缩相关处理路径。`diff-viewer` 实测 31.6 KB，满足 ≤32 KB 目标。`perf:bench` 默认 happy-dom 在本机存在 GC 尾延迟，同一 dist 较大堆复核全部预算通过；未修改预算或基线。

### 修复

- **i18n / core 单例状态跨模块副本共享（link 双实例）**：`@oas-ui/i18n` 的 locale registry 与 `@oas-ui/core` 的 translator 钩子原先存在模块级变量里；`link:` / workspace 下解析出两份模块时，宿主 `setLocale()` 只更新其中一份，组件内置文案回落 raw key。现将状态挂到 `globalThis` 的版本化 `Symbol.for` 键（`@oas-ui/i18n/registry/v1`、`@oas-ui/core/translator/v1`），同一进程内所有副本共享 locale / translator；无需改 import 或新增公开 API。宿主仍建议用 `resolve.dedupe` / pnpm `overrides` 去重以减少重复包体。补双模块副本单测。
- **`oas-form-item` 错误文案关联到控件**：错误文案改经 `ElementInternals.ariaDescribedByElements` 关联到对应 form-associated 控件（可直接引用另一棵 shadow 的 error 节点），支持该 API 的浏览器读屏能关联错误；不支持时保留 `role=alert` 播报。此前仅用 `aria-describedby` 的 IDREF 跨 shadow 无法关联。
- **`oas-tree` 多选键盘扩选不再绕过 selectable**：整树 `selectable="false"` 时 Shift+↑/↓ 不选中，目标节点 `selectable:false` 也不被纳入范围。
- **`oas-virtual-list` keyboard 支持 scroll-target**：没有内部 viewport 的外部滚动容器模式也能使用键盘行导航（事件在 items 容器承接），并保持 roving tabindex 与活动行聚焦。
- **`oas-json-viewer` 清空搜索与 `__proto__` 键**：清空搜索现在派发 `oas-search-change`（`{ query: '', matches: 0, activeIndex: -1 }`）；`__proto__` 作为合法 JSON 键按自有属性构建，不再被原型 setter 吞掉。
- **`oas-diff-viewer` 单块可再收起 + split 替换行双侧读屏**：展开折叠块后保留 fold 行，可再次单独收起（不再只能 `collapseAll`）；split 替换行的可访问名称同时包含删除侧与新增侧。
- **`oas-diff-viewer` PageDown 步进**：按整屏可见行数移动（原先额外减 1 行），活动行仍自动滚入视口；文档补充 split 行 `data-op="replace"`、真实增删 op 在两侧单元格的定制约定。
- **`oas-json-viewer` 复制反馈/深嵌套/同值回写**：`toolbar="false"` 时复制成功/失败改为右下角浮层提示（`part="copy-status"`，1.6s 自动隐藏），不再因工具栏隐藏而静默；超深嵌套建树/遍历栈溢出转为可恢复错误态（新增 locale key，不向宿主抛 `RangeError`），超深子树序列化失败派发 `oas-copy-error`；重复写同值 `text` / `expanded` 也强制刷新一次，修复受控回写边界。
- **table Pro 坐标与焦点闭环**：本地虚拟滚动与 windowed 的选区统一使用展示集行号，离窗坐标直接读展示集快照（行键 → 数据行序 / 扁平滚动序），纯单元格编辑不误清选区，分组折叠与重排按行键重定位；键盘越界请求带 margin 并滚动到目标行，pendingSelection 等 data 到达再绑定，目标格在 roving tabindex 完成后聚焦，windowed 重建恢复焦点且不坍缩多格选区。填充柄记录真实方向/格数，`pointercancel` 不写入且恢复源选区；视图恢复清除快照外旧状态，history 忽略原类型同值写回。
- **table Pro 数据与事件收尾**：`pivotTable()` 同时返回 `rows` 与 `data`（同一数组，直接喂 `oas-table`）；查询 `in` 对数组字段按任一元素命中；过期 windowed 请求失败不再清除新请求的加载态；range / history / detail / windowed 事件统一支持 `bubbles` / `composed` 父级委托。
- **`oas-sidebar` footer 常驻**：`slot="footer"` 原先在滚动容器 `.panel` 内随内容滚走，长导航时页脚不可见。现改为 `position: sticky; bottom: 0` 钉在侧栏可视区底部（桌面与移动抽屉同一套），空 footer 经 `slotchange` 自动隐藏、不再占底部空白；补桌面/移动抽屉真实滚动几何回归。
- **`oas-chart` 折线/面积/混排的 `circle.dot` 应用 `options.colors`**：此前只改 path/stroke，宿主自定义色时线与数据点异色；现在同一系列线、点同色。
- **存量裸 `href` 安全收敛**：`oas-float-button`（主钮与 actions）、`oas-attachment`、`oas-tabs`、`oas-notice-bar`、`oas-card`、`oas-list-item`、`oas-breadcrumb`、`oas-anchor`、`oas-pagination` 统一走 `safeUrl`；仅放行 http/https/mailto/tel、blob 对象 URL 与相对地址，其余协议一律退化为非链接/按钮形态。
- **`oas-form` 值通道对账**：`oas-transfer` 归位 `value` 通道、`oas-dynamic-tags` 归位 `model-value` 通道（修复提交丢值/initial-values 不落视觉/reset 失效）；`oas-select`（remote）与 `oas-combobox` 的搜索输入事件带 `source: 'search'`，form 不再把搜索词当字段值回写；`oas-combobox` 无已选值时草稿文本经 `value` property 正确入表单；`oas-checkbox-group` 的 min/max 拦截统一走组级 `oas-limit-blocked`（detail 带 `limit` 方向），max 场景兼容保留 `oas-exceed-limit`。
- **夏令时（DST）日历运算**：`oas-gantt` day/week 刻度、范围右界、auto-schedule 工作日/班次吸附与整日工期折算、`oas-scheduler` 翻页/agenda/提醒/下次发生日全部改日历日运算，修复回拨日时间轴错位一天、翻页原地不动、提醒漂移。
- **`oas-scheduler` 跨日/ICS 修正**：资源视图跨日定时事件首日渲染到 24:00、resource-week 补 `[start-hour,end-hour]` 夹取；ICS 定时跨日事件 `DTEND` 落 `endDate` 当日 `end`，定时事件 `EXDATE` 与 `DTSTART` 值类型一致；weekly `byDay` 的 `COUNT`/本地展开序号一致。
- **`oas-gantt` 受控回写不清 history**：`tasks` property 语义相同回写（键序无关）不再清空撤销栈。
- **`oas-virtual-list` dynamic-height 修复**：重建窗口前解除旧行 ResizeObserver 观察（修复滚动泄漏），动态窗口直接复用 `HeightCache` 前缀视图（去掉每帧 O(n) 复制）。
- **`oas-log` 未终止控制串边界**：OSC / DCS / APC 与半截 CSI 后接另一段转义序列时，当前控制串整体剔除且后续 SGR 继续解析，不再把 `0;title` / payload 等参数文本显示出来或丢失后续颜色。
- **`oas-virtual-list` keyboard 输入控件让路**：模板中的 input / textarea / select / contenteditable 等控件保留原生方向键行为，不再被列表导航抢走焦点或切换活动行。
- **`oas-sidebar` 移动抽屉 slotted 焦点**：Tab 循环优先取 `composedPath()` 的真实控件，必要时回退 `shadow.activeElement` / `document.activeElement`；slotted header/footer 输入控件之间按真实顺序移动，不再误跳面板首项。
- **`oas-image` 预览下载链接走 `safeUrl`**：危险协议不写入下载 href，合法 blob/相对地址不受影响。
- **共享浮层栈**：新增 `overlay-stack`（Esc 后进先出 + 统一计数 body 滚动锁），modal/drawer/tour/dropdown/context-menu/sidebar 接入；多层同开时一次 Esc 只关一层，滚动锁跨组件计数并精确恢复宿主 inline `overflow`；`no-esc-close` 不再穿透到下层。
- **键盘与可访问性**：`oas-menu` 改 `aria-activedescendant` 读屏模型，水平模式轴向与 RTL 镜像、Space 激活、Home/End、typeahead 假焦点修复；`oas-tabs` hover 不再抢焦点，tab↔tabpanel 语义链补齐；`oas-dropdown` 非 split 触发器补 `aria-haspopup`/`aria-expanded` 且键盘打开后焦点入菜单、Esc 回焦；`oas-context-menu` 打开后焦点入菜单、Esc 回焦触发源；`oas-sidebar` 移动抽屉补 `role=dialog`/`aria-modal` 与打开入焦/关闭回焦/Tab 循环；`oas-menubar` 全局快捷键与 Alt 访问键在可编辑控件内让路；`oas-prompt-input` 焦点守卫穿透 shadow；表单清除钮与 cascader 多选 chip 移除钮进入 Tab 序并支持 Enter/Space。

## [2.6.3] - 2026-10-22

### 构建与性能

- **构建期去除样式字符串中的 CSS 注释**：组件样式写在 `*_STYLE` / `*_CSS` 字符串里，JS 压缩器不处理字符串内容，注释会随产物发布。新增构建插件按命名约定识别样式常量，把注释替换为**等长空白**（保留长度/行号，源映射不变；字符串与 `${}` 插值内部不处理）。实测 gzip：`dist/cdn.js` 739.6 → 601.5 KiB（−18.7%）、全量入口链 1063.7 → 909.7 KiB、button 按需链 26.6 → 22.4 KiB；运行时样式不变。

- **`@oas-ui/theme` 发布 CSS 最小化**：`index.css` 改为由 `index.source.css` 生成的无注释产物，保留源码文件与既有导出路径；实测 `index.css` 从 10,767 B / 3.8 KB gzip 降至 7,411 B / 1.7 KB gzip。
- **真实浏览器堆内存回归**：新增 Chromium CDP GC soak，覆盖 list / tree / kanban / scheduler 各 8 轮挂载/卸载；本轮实测堆增长为 0。Firefox 无 `performance.memory`，自动跳过该断言。
- **开发依赖安全升级**：同步升级 Playwright、Vitest、Vite、happy-dom 等开发依赖，并将 `@oas-ui/ssr` 的 happy-dom 与测试环境统一到 21.x，消除双版本 `Illegal constructor`。
- **文档站升级 VitePress 2 alpha 试用**：`vitepress` 升到 `2.0.0-alpha.20`（Vite 8），`pnpm audit --prod` 清零；构建、首页/组件 smoke、visual、console 与 barcode a11y 均通过。同步修复 breadcrumb 示例中不合规的 `::part(item):nth-child()` 选择器（Lightning CSS 会拒绝整条规则），示例改为纵向层级列表；VitePress 2 仍为 alpha，升级后的 dev server 需重启。

### 功能

- **`levelResources` 新增 `mode: 'reassign'`（资源重分配均载）**：在既有 `shift`（顺延、保工期）之外提供「日期完全不变、只换人」的平衡语义——把超载资源上的任务改派给任务覆盖的**每个** period 都有余量的资源（按 worst load ratio 选最空闲、并列取资源输入序；多资源任务只替换超载的那一个分配）；找不到可行目标即停，**不退化顺延**。适配有业务截止日、只能换人的场景（pm 模板「一键均载」），返回被改派任务的完整副本，宿主仍按 id 回写。
- **`oas-date-picker` 范围手输**：`daterange` / `datetimerange` / `monthrange` / `yearrange` 触发器由只读回显改为可键入，按 `separator`（默认 `~`）拆分起止；支持 `2026-08-05 ~ 2026-08-15`、`2026-08 ~ 2026-10`、`2024 ~ 2026` 与带时刻的 datetime 范围。起止倒置、越界、禁用日期或非法输入回退当前值，不提交；`datetimerange` 只键入日期时按 `default-time` 补齐时刻。
- **`oas-sidebar` 自定义行内容**：新增 `renderLabel` property 函数通道 `(item) => Node | string | null`，可把菜单项文字区替换为双行文本等富内容；返回字符串按纯文本渲染，返回 `null` 回退 `item.label`。函数不反射 attribute/不参与 SSR，可访问名称仍取 `item.label`，折叠态随文字区隐藏；行内不要放交互元素（整行本身是按钮，交互走 `actions`）。
- **`oas-sidebar` 行首头像**：新增 `avatar`（图片 URL，优先）/ `avatarText`（首字母圆）/ `avatarColor`（淡底 + 色环着色源）通道，`items` JSON 与 `<oas-sidebar-item>` 属性一一对应；头像为装饰性节点（`aria-hidden`），可读名称仍由 `label` 提供，暗色下对比度稳定。
- **`oas-sidebar` 分组独立高亮 `active-by-group`**：按 `group` 各自受控（`string` 单选 / `string[]` 多选），组内项带 `aria-pressed`；与 `active`（`aria-current="page"` 当前页）正交，可同项共存。
- **`oas-barcode` 扩展至 10 码制**：新增 GS1-128（首部 FNC1，`|` 分隔字段，括号仅分组）、UPC-E（6/7/8 位，按末位规则展开并补校验位）、Codabar（A–D 起止符）与 MSI（纯数字基础码）；`format` 新增 `gs1-128` / `upce` / `codabar` / `msi`，非法值仍回退 `code128`。补齐编码单测、组件渲染/e2e 覆盖与 zh/en 文档。
- **`oas-resource` 容量日历、技能匹配与优先级均载**：`ResourceItem` 新增 `workdays`（0=周日…6=周六，`[]` 为全不可用）、`holidays`、`capacityOverrides`（日期级容量，优先于假期/工作日，可小数）、`skills`；`ResourceTask` 新增 `priority`（数值小者优先）、`requiredSkills`、`project`；`levelResources()` 新增 `respectSkills` / `projectOrder`，`reassign` 默认要求目标资源具备任务全部技能，shift/reassign 都按「低优先级先让位」选择受害者。未声明 `workdays` 且 `holidays`/`capacityOverrides` 为空时保持旧的每档容量语义；`workdays: []` 且未来没有足够正容量 override 时不再把任务推到 `maxIter` 之后。组件直方图与 `oas-overload` 按逐档容量判定。

- **`oas-gantt` 截止日 / 浮时 / 基线差异**：`GanttTask.deadline` 超期并入 `.conflict` 并渲染 `.deadline` 标记；`show-float` 显示总浮时（LF − EF）与自由浮时（最近后继允许的延后量），同步 `data-total-float` / `data-free-float`；`baseline.progress` 渲染基线进度覆盖层；新增纯函数 `computeVariance(tasks)` 输出 start/end/duration/progress 差值。

- **`oas-scheduler` 服务端资源行窗口 / 宿主展开重复 / 打印**：resource / resource-week 支持 `windowed` + `total` + `window-start` 与 `oas-window-request`（绝对行号、半开区间）；windowed 下不自动追加「未分配」行。宿主展开 occurrence 时须从基础事件剥离 `repeat`（组件保留切片内本地展开）；提供保留 id `__unassigned__` 显式承接未分配事件。新增 `@media print`（隐藏工具栏、取消滚动限高含 agenda）与 `beforeprint` 打印已装载切片 / `afterprint` 恢复窗口。新增 `eventsToIcs()` / `el.exportIcs()`：全天/浮动本地时间、RRULE 子集、RFC 5545 转义与 75 字节折行。
- **`oas-scheduler` 跨日全天连续条与重复/ICS 增强**：周视图 `endDate` 全天事件在顶部全天带渲染一条连续长条（不再逐日重复芯片），支持按住长条横向拖动并按列宽吸附平移 `date` / `endDate`；定时跨日事件仍按日拆段。`repeat` 新增 `byMonth` / `byMonthDay` / `bySetPos` / `exDates`，本地 occurrence 过滤与 ICS `RRULE` / `EXDATE` 同步；ICS 新增 `VALARM`（`remind`）、`X-OAS-COLOR`（`color`）与 `rangeStart` / `rangeEnd` 导出过滤。
- **`oas-gantt` 项目分组与偏差徽标**：`GanttTask.project` + `group-by-project` 按项目自动生成合成根摘要（`__oas_project__:<project>`），原任务数组不变；`show-variance` 在行名后渲染 `Δ±Nd` 徽标并暴露 data 差值，正值标红、负值标绿；`GanttTask.deadlines` 支持多个截止日（与 `deadline` 合并去重，每个日期一个标记，任一超期标 conflict）。
- **资源利用率与日历交换工具**：导出 `computeUtilization(resources, tasks, options)`（day/week/month 汇总，容量按 workdays/holidays/capacityOverrides 计）、`suggestAssignments(task, resources, tasks)`（技能缺口优先、再看利用率）、`buildSkillMatrix(resources)`（技能并集 + 资源具备矩阵）、`exportResourceCalendars` / `importResourceCalendars`（版本化 JSON，导入清洗非法值）。
- **`oas-scheduler` 资源分组与第二时区**：`resources[].group` 在 resource / resource-week 自动插入分组标题行（同名一次、保持输入顺序；windowed 切片由宿主负责）；新增 `secondary-timezone` 在 day/week/资源单日时间刻度显示第二时区标签，非法 IANA 忽略并 devWarn。
- **`oas-gantt` 内建撤销/重做（opt-in）**：新增 `history` 属性与 `undo()` / `redo()` / `canUndo` / `canRedo` / `clearHistory()`，最多 100 步；覆盖任务更新/增删/移动/复制/依赖变更与拖拽提交，外部整体重写 `tasks` 或关闭属性清空历史；新增 `oas-history-change` 事件。
- **`oas-resource` 热力图与技能矩阵**：新增 `heatmap`（低/中/高/超载热力格 + 图例 + 每格 title）与 `skill-matrix`（行=资源、列=技能并集）opt-in 视图，并补充 `resource.heat*` i18n 文案。
- **`oas-scheduler` 定时跨日连续条**：周视图定时跨日事件改在顶部跨日带渲染一条连续条（带 `开始–结束` 时间标签），不再按日拆块；拖动或键盘 `←`/`→` 平移保留 `start/end` 时刻（RTL 下方向镜像），移出当前周时视图跟随。补充宿主日期窗口取数 recipe。
- **`oas-scheduler` 跨日终点缩放、起止时刻编辑与单步撤销**：跨日连续条新增末端手柄（只改 `endDate`，保持 `date`/`start`/`end`）与 `Alt+←`/`Alt+→` 键盘缩放（RTL 按视觉方向镜像），重叠的条自动上下分层、末端手柄不被上层条盖住；时间块新增顶缘手柄改 `start`，与既有底缘改 `end` 一样按 15 分钟吸附，顶缘越过结束点钳制到 15 分钟网格内的 `end - 15` 分钟。定时跨日条最少保留 2 天，全天条缩到单日后回到芯片；缩出可视周时视图跟随。`repeat` 不与 `endDate` 组合，同时给出时忽略 `endDate` 并按 occurrence 展开。同日 `start >= end` 的非法区间拒绝写入；重叠事件仍按车道并存，不视为冲突。`updateEvent` 保留单步快照，新增 `el.canUndo` / `el.undo()`；整体 set/add/remove 清空快照，受控宿主原样回写相同 events 时保留。
- **`oas-scheduler` 日期窗口托管**：新增 `range-start` / `range-end` 与 `oas-range-request`；当前视图可见日期范围未被宿主范围覆盖时派发，支持月/周/日/agenda 与资源视图。
- **`oas-gantt` 逐资源日历/班次**：新增 `resources` 属性与 `GanttTask.resources`，多资源工作日交集/假期并集驱动 `auto-schedule`；新增 `group-by-resource` 资源泳道（按首个资源分组，多资源任务不重复），`hour` 档按所有声明 `shifts` 资源的窗口交集吸附起点（班次外自动落到下一班次；未声明 `shifts` 的资源不约束，无共同班次时不吸附）。
- **`oas-prompt-input`（conversation 族）**：新增提示词输入组件——多行自增高、Enter 提交/Shift+Enter 换行、loading 发送/停止、建议项、禁用/只读/长度、prefix/actions/footer 插槽，事件 `oas-submit` / `oas-stop` / `oas-suggestion-select`。
- **工程**：`api:scan/api:gen` 新增公开方法表（JSDoc 方法自动入 manifest/文档）；Playwright 新增 WebKit smoke 子集（8 个代表页）与 prompt-input 键盘提交交互。
- **文档**：新增 AI 会话接入 recipe（prompt-input + message-scroller：流式、停止、失败重试），补 scheduler 原生日期窗口托管示例；明确 message-scroller 不内建长会话窗口化（虚拟化归 `oas-virtual-list`，scroller 只保留滚动意图/可见性信号）。

### 交互

- **`oas-sidebar`：`hide-toggle` + 空 `header` 槽时头部塌陷**：原先 `.head` 的 12px 上下留白无条件渲染，关闭按钮隐藏且 header 槽为空时留下一条约 24px 的纯占位死缝。现在 `hide-toggle` 且 header 槽无内容（且非移动抽屉打开态）时 `.head` 整体隐藏；header 槽内容增删经 `slotchange` 实时重判；移动抽屉打开时因关闭按钮仍保留头部。宿主不再需要用 `::part(head){display:none}` 兜底。

- **`oas-gantt` / `oas-resource` 文本可选中复制**：任务名、资源名与条标签恢复 `user-select: text`，支持鼠标划选/复制；`oas-gantt` 行拖拽改由右侧重排手柄承载（细指针悬停/聚焦显形，粗指针常显），避免行重排与文本选择互相抢占；`oas-resource` 条标签点击仍冒泡到任务条。新增 Chromium/Firefox 真实拖选回归。
- **`oas-resource` 负载直方图上方分隔线缺失**：`.row:last-child` 把最后一条资源泳道的底边也清掉了，导致直方图标题行上方断线；补回最后泳道底边并加几何回归。

### 修复与改进

- **`oas-chart` 默认配色扩到 8 色循环**：原调色板只有 primary/success/warning/danger 四色，第 5 个分类/系列回落到首色（饼图 5 段时首尾同色，语义混淆）。现追加 purple/cyan/magenta/geekblue（走 preset text token，含暗色变体），超过 8 个才回绕；`options.colors` 覆盖语义不变。
- **`oas-chart` 首/末 x 轴标签贴边裁切**：折线/面积图端点标签居中绘制时，半宽越过 viewBox 左右界被裁切（1:1 设计宽度下末位标签明显缺字）。现在仅在真正越过 viewBox 时改为向内对齐（首 `start` / 末 `end`），并按各标签自身宽度剔除会与端点相撞的相邻标签；未越界时柱状/组合/堆叠标签仍与柱组中心对齐，不被推离。同步收紧拉丁大写/宽字形（M/W/大写/数字）的宽度估算，减少宽字体叠字与旋转裁切。旋转标签按投影抽稀的路径不变。
- **`@oas-ui/theme` 声明 `color-scheme`**：基础/高对比主题 `light`，暗色主题 `dark`。此前暗色下原生控件（checkbox/radio/滚动条等）仍按浅色绘制出现白块，宿主需自行补 `color-scheme: dark`。
- **`oas-sidebar` 折叠态保留有头像的菜单项**：原先折叠时仅保留有 `icon` 的项，只有行首头像（成员行）的项被整体隐藏；现在有 `avatar` / `avatarText` 的项在图标条内保留头像（`avatarColor` 单独无内容仍隐藏），保留项带 label tooltip（`expand-on-hover` 悬停用展开文字、不叠 hover tooltip，键盘 focus 仍弹 label）；有头像的树形父项同样走 flyout（子项可达、父项不派发 `select`），无图标也无头像的项仍隐藏。
- **`oas-sidebar` 桌面 RTL 面板移出宿主**：RTL 抽屉的 `translateX(100%)` 规则未限定移动态，桌面 RTL 下整个 `.panel` 被平移到宿主外（展开/折叠都不可见）。现仅在 `[data-mobile]` 抽屉态应用该镜像位移，桌面 RTL 保持流内布局。
- **`oas-scheduler` 重叠定时事件按车道并排**：周/日视图同一时段多个定时事件原先完全叠印（文字互相覆盖）。现按贪心车道分配在聚簇内等宽并排（2px 间隙、逻辑属性 RTL 镜像），不重叠事件仍占满整列；拖拽移动/缩放交互不变。
- **`oas-scheduler` 时段外事件越出轨道盖住列头**：早于 `start-hour`（或晚于 `end-hour`）的定时事件原先按原始起止算 top/height，会跑到轨道外盖住列头/下方。现在几何按 `[start-hour, end-hour]` 夹取，贴底短事件的高度让位于轨道剩余高度；补单测与 Chromium/Firefox 真实几何回归。

## [2.6.2] - 2026-10-19

### 破坏性变更（迁移）

- **玻璃静态边缘折射移除**：`--oas-glass-refraction` 不再定义，也不再有组件消费。宿主若曾覆盖该变量或依赖 Chromium 独有的边缘外扩/锯齿效果，请删除覆盖；磨砂玻璃基线保留半透明 surface、backdrop 模糊、折光边、阴影和指针动态高光。`glass.css` / `glass-fluid.js` 路径及其余 `--oas-glass-*` 变量不变。
- **对外命名调整**：文档中的“液态玻璃”统一为“磨砂玻璃（Frosted Glass）”，避免与 Apple Liquid Glass 混淆；组件 tag、文件名、CSS 变量和公开 API 不变。

### 特性

- **`oas-gantt` 行斑马纹（`stripe`，默认关）**：按**绝对行号**奇偶给行加底色（虚拟化/窗口化滚动稳定），颜色走新 token `--oas-gantt-row-stripe-bg`（缺省 `--oas-color-bg-hover`）；选中/周末假日等背景覆盖条纹。任务优先级色继续用 `GanttTask.color`（任务条/进度底色）。
- **`oas-kanban` 优先级强调色（`cards[].color` / `columns[].color`，可选）**：仅渲染 3px 强调条（卡片左侧竖条 / 列头顶部横条，逻辑属性 RTL 镜像），不整卡/整列上色、不改变布局；缺省零视觉变化。
- **磨砂玻璃暗色档可感知性**：暗色下 `--oas-glass-ring` / `-sheen` / `-press` 与模糊强度重新标定（高光仍低于浅色档），修复深色背景上边缘高光与透光层次几乎不可见；亮色档不变，`high-contrast` 仍不启用，文字对比度门禁保持。
- **磨砂玻璃（Frosted Glass）命名与降低透明度**：对外文档/画廊/README 将“液态玻璃”统一为“磨砂玻璃（Frosted Glass）”，避免与 Apple Liquid Glass 混淆；文件名与 `--oas-glass-*` API 不变。新增 `prefers-reduced-transparency: reduce` 回退：实心 surface、关闭模糊/折光边/动态高光，保留圆角与阴影。
- **框架接入指南**：新增 `guide/frameworks`（zh/en），集中说明 React 19 原生事件写法、`@oas-ui/react` hooks 的定位与限制、Vue/Nuxt 的 `isCustomElement` 配置、复杂 property/布尔属性/SSR 常见坑；不新增 wrapper 包。
- **`oas-message-scroller` 可见性通道改用 IntersectionObserver**：`track-visible` 不再在每次 scroll 逐行读取 `getBoundingClientRect()`；进入/离开视口写 `data-visible`，仅在交叉变化时重算 `visibleMessageIds` / `currentAnchorId` 并派发 `oas-visible-change`。无 `IntersectionObserver` 的环境自动回退 rect 计算。
- **`oas-button` 补 `formenctype`**：原生表单提交代理支持 `formenctype`（覆盖表单 `enctype`），与 `formaction` / `formmethod` / `formnovalidate` / `formtarget` 同通道转发。
- **真实浏览器规模与生命周期回归**：新增 Playwright `scale-perf`，覆盖 table 10 万行首渲染/滚动帧/DOM 上界、gantt/resource 大数据预算、message-scroller 500 行可见性滚动，以及 overlay 反复挂载/卸载的 document/window 监听净增长；不依赖 happy-dom 计时。

### 修复

- **coarse-tap 监听在 SPA 重挂时重复绑定**：`hover-card` / `tooltip` / `dropdown` 调用 `bindCoarseTap` 后未在 `onCleanup` 执行返回值解绑，重复挂载会叠加 `pointerup` 监听；现解绑并清空引用，补三组件回归。
- **玻璃静态边缘折射移除（跨浏览器一致性）**：`filter: url("data:image/svg+xml,...#id")` 在 Chromium 执行、Firefox 不执行，导致同一组件出现轮廓锯齿与视觉尺寸分叉。移除全部控件上的静态折射与 `--oas-glass-refraction`，保留半透明 surface、backdrop 模糊、折光边、阴影和指针动态高光；组件尺寸/命中区完全由布局决定。API 文档同步删除该变量。
- **`glass-fluid.js` 跨模块单例**：运行时所有权挂 `globalThis`，bundle 与 CDN / 多包各持一份时后续实例的 `startGlassFluid` / `stopGlassFluid` 委托首实例，避免 `pointermove` 监听与注入样式表翻倍；单实例行为不变。
- **`oas-switch` 玻璃态锯齿/膨胀**：关闭 switch 的位移折射滤镜（保留玻璃 surface 与高光），修复 18px 轨道/把手在 Chromium 被位移成锯齿轮廓、并因外扩显得比 Firefox 更高更胖的问题；开关恢复与布局盒一致的尺寸。
- **磨砂玻璃画廊明暗切换失真**：切换器改为全站主题，不再只给舞台写 `data-theme`——后者会让基础 dark token 覆盖玻璃 surface，暗色卡片变成不透明 `#3f3f46`、玻璃透光丢失；新增回归断言暗色卡片保持半透明。
- **SPA 客户端路由下 scheduler / gantt / resource demo 空白**：① 私有成员与单字属性撞名（`scale`/`view`/`expanded`），框架按「key in el」把静态 attribute 写成 property，own 字符串遮蔽方法或 Set 字段导致报错/空白；内部改名（`scaleMode`/`viewMode`/`expandedSet`，公开 API 不变）。② 数据属性的 property setter 统一接受 JSON 字符串（`events`/`resources`/`tasks`/`lines` 等），框架把静态 attribute 当 property 写入时不再被当作非法数组清空。新增 `shared/json-array` 与客户端跳转回归（表格 → 日程 → 甘特 → 资源）。
- **SPA 路由下 card demo 空白/崩溃（`shadow` 属性与基类字段撞名）**：`shadow` 既是卡片阴影属性（`always`/`hover`/`none`），也是 `OASElement` 内部的 ShadowRoot 字段；框架按「key in el」把静态 `shadow` attribute 写成 property 时，字符串覆盖真实 root，后续 `this.shadow.querySelector` 抛错中断渲染。现以原型访问器分通道：字符串写回 attribute；`null` / `undefined`（受控表达式转假）移除 attribute 回缺省无阴影态；仅 ShadowRoot（或带 `querySelector` 的对象）落入内部存储；其他异型忽略并 dev 告警一次——属性、渲染与事件路径不再被污染。
- **布尔 `open` 属性经框架 property 通道写入空串被误判关闭（`oas-select` / `oas-swipe-cell`）**：静态 `<oas-select open>` / `<oas-swipe-cell open>` 在宿主框架下以空串 `''` 写入 property，旧 setter 用真值判断将其当成关闭；现按 presence 语义处理——空串视为打开，仅 `false` / `'false'` / `null` / `undefined` 关闭。
- **`collision-guard` 守卫扩展到基类成员**：源码级撞名检查在组件自身成员之外合并基类实例成员（`OASElement`；表单组件含 `OASFormElement`），attribute 的 camelCase 名撞基类方法/字段/只读访问器时同样报红；`static` 块内经 `Object.defineProperty(this.prototype, ...)` 安装的 get/set 遮蔽纳入识别（设计内 property 双通道豁免），并补「撤掉 card 遮蔽必红」的反证用例。
- **数据属性通道修复（虚拟化 / 跨组件防护强化）**：
  - **`oas-index-bar` `sections` property 通道**：补 getter/setter（运行时接受分节数组或其 JSON 字符串，归一后回写 `sections` 属性）；连接前已被写成 own property（字符串/数组）时在 `connectedCallback` 删除 own 并回收到访问器，修复 SPA 跳转后索引栏空数据（私有字段改名 `sectionsData` 防同名遮蔽）。
  - **多值表单控件 `value` property 字符串容忍**：`oas-cascader` / `oas-select`（multiple）/ `oas-toggle-group`（multiple）/ `oas-slider`（双值）/ `oas-tree-select`（multiple；单选对象字符串同样归一，label-in-value 多选保留树外对象 label 回显）/ `oas-combobox`（multiple）——框架把静态 `value` JSON attribute 写成 property 字符串时先 JSON 归一，不再整串当单值（数组双重编码）或 `Number('[...]') → 0`（slider 双值丢失）；`oas-virtual-list.items` 的 connectedCallback 回收分支同时覆盖 JSON 字符串（此前只回收数组）。
  - **`oas-menu` items 双通道统一（结构过滤 + property 字符串容忍）**：attribute / property 的 items 走同一 `sanitizeMenuItems`（非对象、字符串项、既无 `value` 又无 `label`/`href` 的普通项不渲染；有 `label` 或 `href` 的免 `value` 项保留）；property 通道收到 JSON 字符串先解析为菜单数组，非法 JSON → 空菜单 + devWarn 一次——修复框架把静态 `items` attribute 写成 property 字符串时被当异型丢弃或逐字符渲染成垃圾菜单项。docs-nav 回归补 menu 客户端跳转断言（项数合理）。
  - **`oas-splitter` `sizes` property 通道**：新增 getter/setter（接受百分比数组、文档的逗号分隔写法或其 JSON 字符串，归一总和 100 后写回 JSON attribute）；内部字段改名 `sizesData` 防同名遮蔽，连接前被写成 own property 时回收进 setter，非法/空输入保留既有受控 attribute 并 devWarn 一次；getter 以 attribute 为真源，面板数不匹配回落均分时不再返回与 attribute 矛盾的陈旧值。
  - **`oas-gantt` 排程与窗口化收口**：依赖 `lag` 安全域由 1e15 ms 收紧到 1e12 ms（约 11574 天）并补属性通道越界 devWarn；`writeStartKeepingDuration` 增加写回域守卫（结果无法被 `parseTaskDate` 回读则跳过，防 5 位年份导致 `el.tasks = el.tasks` 静默丢任务）；`auto-schedule` 属性通道事件序统一为 `oas-reschedule → oas-tasks-change`；windowed 切片越界（`window-start + 装载数 > total`）devWarn 一次；行位 ARIA 改回 `treeitem` 合法属性（`posinset`/`setsize`/`level`），移除容器 `aria-rowcount` 与行 `aria-rowindex`。
  - **`oas-table` 横向滚动回锚**：滚动帧重建前保存/恢复 `scrollLeft`，回锚用 `focus({ preventScroll: true })` 且不调 `scrollCellIntoView`——修复 `grid-navigation` 下每帧横向滚动被拉回锚点格（`scrollLeft` 恒 0）。
  - **`oas-scheduler` 当前时间线刷新手势守卫**：每分钟 `show-now` 刷新在拖拽/创建手势进行中跳过整视重建，避免拆掉 pointer capture 导致手势中断。
  - **`oas-bubble` 继承对齐 rAF 单飞**：`syncInheritedAlign` 的下一帧复读改为实例级单飞（同帧多次 update 复用同一帧），断开连接时取消未决帧，避免重复 `getComputedStyle`。
  - **门禁覆盖强化**：`vue-prop-hijack` 契约表扩展到全部数据属性组件页（tree/chart/kanban/calendar/list/scheduler/table/gantt/resource/splitter/virtual-list），attribute 通道以同路由 SSR 静态 HTML 为基线**逐实例**比对缺失（防部分实例被劫持的聚合漏判），property 通道改为逐实例 setter/own property/渲染断言；新增 `qa-regression/windowed-a11y.spec.ts` 覆盖 gantt/table/tree/list/resource 虚拟化行位 ARIA + axe（wcag2a/2aa/21aa）critical/serious 零容忍。
- **其余数据属性 property setter 字符串容忍补齐（rate / list）**：SPA 跳转下框架把静态 JSON attribute 写成 property 字符串——`oas-rate` 的 `colors` / `icons` property 收到字符串曾被当异型丢弃而属性通道又没被写，配置整体失效（现解析生效，非法 JSON 回落属性通道）；`oas-list` 的 `data` property 同口径（公开类型仍为数组，与 gantt/resource 一致）。docs-nav 回归补 rate（colors/icons 生效）客户端跳转断言。
- **布尔属性 property 通道与数字 ID 数据补齐（ellipsis / image / number-animation / speed-dial / upload / tree-select / tree / index-bar）**：
  - **`oas-ellipsis` `expanded` / `oas-image` `preview-open` 布尔属性 property 通道 + 空串语义**：私有布尔字段与同名属性撞名，框架按「key in el」走 property 赋值时写入实例字段、属性通道整体失效。改为 getter/setter 写回同名属性，并按 presence 语义处理——静态 `<oas-ellipsis expanded>` 经框架 property 通道写入的是空串 `''`，空串必须视为 true（`!!value` 会 removeAttribute 导致失效/水合收起），`false` / `'false'` 关闭。
  - **`oas-number-animation` `from` / `oas-speed-dial` `geometry` / `radius` 属性-字段撞名**：私有字段改名（`fromValue` / `geometryMode` / `radiusValue`）并补 property 通道写回同名属性（非法值由渲染合法化回落缺省），框架 property 写入不再被 own 字段遮蔽而静默失效。
  - **`oas-upload` `listType` getter-only 崩溃**：`listType` 曾是私有只读 getter，Vue/React 桥接按「key in el」写 property 时抛「only a getter」TypeError 中断渲染；补 setter 写回 `list-type` 属性（非法值渲染时回落 list，行为不变）。
  - **`oas-tree-select` / `oas-tree` 数字 ID/key 节点**：树数据 id 常为后端数字主键，但 tree-select 的 options 解析按 `typeof !== 'string'` 把数字 id 节点整体丢弃、节点访问器 idOf 对数字返回 ''（tree 同款）——而 value/checked/expanded 通道早已数字 String() 归一，值进得来、节点却不存在。现数据入口与节点访问器统一数字 String() 口径：数字 id 节点正常渲染、可选中/勾选/展开级联、预设数字值回显节点 label；字符串行为不变。
  - **`oas-index-bar` sections 回收首帧误派 oas-change**：连接前被框架写成 own property 的 sections 在 `connectedCallback` 回收进 setter 后触发第二次 update，把首帧高亮初始化误判为用户切换并派发 oas-change；回收时重置首帧标记（回收等价初始渲染，不派发事件）。
- **`oas-table` 导出文件名方法收为内部 API**：`generateExportFileName()`（原公开名 `exportFileName()`）改为内部方法，不再出现在公开类型——公开方法名与 `export-file-name` 属性的 camelCase property 桥接同名冲突（宿主写该属性会遮蔽方法）。自定义导出文件名走 `export-file-name` 属性或 `exportData(format, { fileName })`，行为不变。
- **`oas-table` windowed 切片回填后焦点丢失**：update / 滚动帧清空 tbody 会连带拆掉聚焦单元格，宿主回填新切片（`window-start` / `data` 变化）后焦点静默丢失且 `gridPos` 还是旧渲染矩阵坐标。修复：重渲染前记录聚焦行的**绝对行键**（row-key 值，缺失回落绝对行号）与列，重渲染后该行仍在新窗口内则恢复焦点并把 `gridPos` 重映射到新矩阵坐标；已不在窗口内则不强行聚焦（不回退切片首行）。`oas-window-request` 派发行为不变。
- **`oas-table` 非 windowed 虚拟滚动帧 O(总数据)**：滚动回调曾每帧重跑过滤切片（`computeDisplayRoots`）、全量可见性过滤（`visibleFlat`）与数据行序前缀扫描。修复：展示集（visibleFlat 结果 + 序号前缀 + 数据行数）按「数据/排序/筛选/分组/展开/分页/列」签名缓存，滚动帧只做窗口切片（windowed 同走缓存，行为不变）；新增内部诊断计数 `visibleBuilds` 锁定滚动帧零全量重建。
- **`oas-list` windowed `window-start` 越过 `total` 不夹取**：夹取到全量末尾渲染并 devWarn 一次（对齐 table 的切片越界告警契约）——不夹取会按越界绝对行号铺 spacer，顶部占位撑出 `total×rowH` 之外的巨量空白。
- **`oas-list` 迁移后宿主动态 aria-label / aria-labelledby 不同步**：角色迁移会把可访问名称从宿主移除，此后宿主框架随状态更新把同名属性写回宿主元素时行容器停在首次迁移的旧值。修复：记住 label 迁移来源并随宿主属性变更继续同步到行容器（宿主清空绑定时保留行容器既有名称，不制造未命名 listbox）。

### 特性 · 数据规模与窗口化

- **数据密集型组件规模化（行窗口协议）**：新增共享契约 `shared/window-data.ts`（`oas-window-request` 事件名、`{start,end,reason}` 半开绝对区间、±8 行缓冲、覆盖/去重工具）——`windowed`（布尔）+ `total`（全量行数）+ `window-start`（`data[0]` 绝对行号）三属性的统一语义，宿主只喂可视窗口切片即可支撑十万行级数据。
- **`oas-table` 服务端行窗口模式**：`windowed` + `total` + `window-start` → 组件不持有全量数据，按可视行窗口派发 `oas-window-request` 由宿主回填；本地排序/筛选/分组/分页/树形展开交由宿主（跳过本地执行并 devWarn），行的选中/编辑/点击等按行能力在已装载切片上正常。
- **`oas-resource` 纵向行虚拟化**：资源泳道与负载直方图行按可视窗口渲染（上下 spacer 撑起总滚动高度，滚动位置与 sticky 名列不变），行进出窗口按资源 id 键控增删（聚焦条不重建）；与既有列虚拟化正交。
- **`oas-kanban` 列体卡片虚拟化**：单列大量卡片时按可视窗口渲染（复用 `dynamic-height` 内核支持动态卡片高），上下占位撑起列滚动范围；列头计数/WIP 按全量、拖拽落点用绝对位次、滚动重建后回焦同卡；`overflow-anchor: none` 防锚定放大。
- **`oas-gantt` / `oas-resource` 服务端窗口模式**：`windowed` + `total` + `window-start`（切片绝对行号）→ 组件不持有全量数据，按可视行窗口派发 `oas-window-request` 由宿主回填；新增 `range-start` / `range-end`（宿主托管时间轴范围，切片不含完整日期跨度时必用）与 `oas-range-request`（可视时间窗接近轴端时派发）。windowed 下 gantt 的 `auto-schedule` / 关键路径在部分数据上会算错，跳过并 devWarn。
- **`oas-scheduler` 虚拟化**：资源视图按可视行窗口渲染（spacer 守恒总高，`.res-row` 键控），时间轴（小时轴）刻度与事件块按窗口 ±buffer 渲染（gutter/track 总高守恒，跨窗长事件保留）；滚动 rAF 合帧、窗口未变跳过重建、手势进行中抑制重建（避免销毁 pointer capture）。修复资源视图「滚动跳回顶部」：原先在清空 DOM 后才读 `scrollTop` 被浏览器钳回 0，现改为先算窗口再重建。
- **增量渲染（选择/汇总不重算全量）**：`oas-table` 仅选择变化时不再重跑扁平化（按输入签名缓存）与汇总（值缓存），只 patch 受影响行的选中态/复选态（行节点身份保持；顺带消除无汇总配置时的冗余全量遍历）；`oas-gantt` 选择变化走正式增量路径（复用缓存的 rows/units/关键路径，只 patch 窗口内行/条选中态；行 id→下标索引把行点选/Shift 连选/相邻键盘定位从 O(总量) 降为 O(1)）。修复单选档 radio 选中态（去 `preventDefault`+微任务，改监听器内同步写终态）。万行连选 20 次为「只 patch、不重算不重建」的常数级开销（虚拟窗口下为 O(窗口)）。并行修复：`oas-kanban`/`oas-scheduler` 滚动帧的 O(总量) 扫描改一次性索引（卡/事件按列/资源分桶）；`oas-table` 开启 `grid-navigation` 时行/格点击被吞（`[role]` 通配误伤 `gridcell`）；`:root`/组件文档补 windowed 前提（`height`、扁平行、`total` 双语义、越界 devWarn）。
- **`oas-tree` / `oas-list` 接入服务端窗口协议**：`windowed` + `total` + `window-start` + `oas-window-request`（tree 为**根节点切片**：子节点随根携带、`lazy` 不变；list 为行切片）。a11y 补全：tree 根节点 `aria-setsize=total` / 绝对 `aria-posinset`（子节点为同级已装载数）、选择态同步 `aria-selected`；list 行 `aria-setsize`/绝对 `aria-posinset`（按行角色合规门控）。tree 在切片内保持展开/选择/懒加载；list 在 windowed 下禁用本地拖拽重排。
- **`oas-kanban` 预估卡片步长可配置**：新增属性 `card-estimate`（px，默认 68）与兜底 CSS 变量 `--oas-kanban-card-step`（属性优先）；未实测卡片占位/滚动总高按该步进估算，`ResizeObserver` 实测后自动收敛。
- **`oas-resource` 可读性开关（opt-in）**：`show-load-values`（负载柱顶数字，超载档用 danger 色）、`show-overload-badge`（行头「超载 N 档」徽标）、`bar-label`（条内任务名，单行省略）；`day` 档刻度按列宽自动抽稀（`i % step` 稳定抽稀，网格线保留，周/月档不变）。新增 i18n `resource.overBadge` ×10。`resources` 支持可选 `color`（CSS 颜色或 token）：该泳道的任务条与负载柱按资源着色（缺省走统一 token）；官方组合示例的卡片色点与泳道同源配色。泳道表头纵向吸顶（默认开，滚动泳道时周/日刻度保持可见；`header-sticky="false"` 可关闭），角落名列在横向滚动时保持贴边（LTR/RTL）。
- **官方「资源管理」组合示例**：文档站新增指南页，用 `oas-resource` + `oas-card` + `oas-checkbox` + `levelResources()` 搭出「资源卡 + 任务分配表 + 泳道/负载 + 一键平衡/重置 + 后移天数反馈」的完整页面（卡片与分配表属宿主层，非新组件）。
- **窗口化收口修复**：`oas-tree` windowed 下本地 `filter` / `check-all` 禁用并 devWarn、键盘到切片边界派发窗口请求、回填时按锚点补偿滚动、aria 按可见集/绝对口径夹取；`oas-list` windowed 需可测视口（无 `height`/`max-height` 时不请求并 devWarn）、列表语义改为组件在 shadow 行容器自行落位（宿主无需设 `role`；分组头 `presentation`，axe 零违规）、无视口不铺巨量 spacer；`oas-kanban` 程序化跳滚（`scrollTo`/滚动条甩动）改为滚动事件内同步重算窗口（消除一帧空白/滞后）；`oas-table` 暗色选中行底色改单点 token（`color-mix`，暗色对比由约 1.2 提升到约 2.1）。

- **`oas-scheduler` 资源视图**：新增 `view="resource"`（单日资源时间轴：行为资源、横向为小时）与 `view="resource-week"`（周 × 资源矩阵：行为资源、列为本周 7 天，格内按时刻纵向排布定时事件）。新增 `resources` property / attribute（`SchedulerResource[]`，`[{ id, title, color? }]`）与事件字段 `SchedulerEvent.resource`——缺省或指向未知 id 的事件归「未分配」行。
- **`oas-scheduler` 拖拽创建**：在 `week` / `day` / `resource` 视图的时间格空白处按住拖出 ≥15 分钟区间，派发 `oas-create { date, start, end, resource? }`（组件不自动建事件，宿主接后自行 `addEvent`）；位移不足视作点击，派发 `oas-day-click`（detail 增 `resource`）。`Esc` / `pointercancel` 取消且不派发。
- **`oas-scheduler` 当前时间线**：新增 `show-now`（默认开）——今天所在的时间视图与资源单日视图在当前时刻渲染 now 线，每分钟刷新；`show-now="false"` 关闭。
- **`oas-scheduler` RTL**：资源视图改用逻辑定位（`inset-inline-start`）+ `data-rtl`，RTL 下时间轴与资源列镜像；拖拽创建命中判定随方向翻转；`dir` 补入 `observedAttributes`，运行时切向即时重判定。
- i18n ×10 新增 `scheduler.viewResource` / `scheduler.viewResourceWeek` / `scheduler.unassigned`；文档 zh/en 资源视图节（含 RTL demo）；api-manifest / api-descriptions 同步。

### 特性 · `oas-gantt`

- **基线对比**：`GanttTask` 增 `baseline?: { start, end? }`（宿主保存，组件只读）；`show-baseline`（默认关）开启后在实际条下叠浅色基线条，条的 `title` 标差值（比基线晚/早 N 天、或「与基线一致」）。基线条颜色走 `--oas-gantt-baseline-color`。
- **行拖拽改父子 / 重排**：拖左侧名称行到目标，改 `parent` 与同级顺序；落点三档（上半区=目标前 / 下半区=目标后 / 指针深入右侧=成为目标子级），带落点指示线；不允许拖进自身后代（防环）；`readonly` / 任务级 `disabled` 不启动；`Esc` / `pointercancel` 取消。派发 `oas-reparent { id, parent, index }` + `oas-tasks-change`。
- **依赖连线交互编辑**：悬停任务条出连线点，拖到目标任务建依赖（端点定 FS/SS/FF/SF，记在后继任务）；点已有连线选中（高亮），`Delete` / `Backspace` 删除（仅组件持有焦点时响应，不劫持宿主输入）。同源同型去重、同源多型可并存，删除按类型作用域。派发 `oas-dependencies-change { taskId, dependencies }` + `oas-tasks-change`。`readonly` 不渲染连线点与命中区。
- `disabled` 语义：只锁自身数据（不可被拖、不可作依赖后继、不可作重排 drop-inside 目标）；可作他任务前置与重排前/后同级目标。
- 工程：`sanitizeDeps` 同源同型去重；`barUnder`/`oas-reparent` 命中与 RTL 端点修正；`svg.links` 命中外层 `.bars` 放行（`pointer-events`）；`onReconnect` 重挂 document 监听；i18n ×10 新增 `gantt.baselineLater` / `gantt.baselineEarlier` / `gantt.baselineSame`；文档 zh/en 三节 + demo；api-manifest / api-descriptions 同步。
- **拖拽自动滚动**：拖条 / 拉伸 / 拖连线靠近视口边缘时横向与纵向自动滚动（越靠边越快、到边界即停）；行重排仅纵向。自动滚动触发的窗口重建后自动重锚进行中的拖拽（条 / 连线临时线 / 落点线）；RTL 横向按负值 `scrollLeft` 模型分域；条拖拽位移叠加滚动增量（指针静止也能把条拖出视口）。
- **里程碑单连线点**：里程碑 start == end，只渲染完成端单点（fs 惯例；其作为前置的 ss/sf 与 fs/ff 等价）。
- **行重排命中缓存**：`reparentCtx` 在拖拽起点建一次 `id→task`，移动期复用（万级不再每帧 O(n)）。
- **多选与批量**：点击行选中（`Ctrl`/`Cmd` 加选、`Shift` 连选）；新增 `selection` property（`string[]`，可读写）与 `oas-selection-change { ids }` 事件；`removeTasks(ids)` 批量删除（连同后代），删除时清洗其他任务的悬空依赖并对受影响后继补发 `oas-dependencies-change`；`Delete`/`Backspace` 删所选（跳过 disabled）。`readonly`/`disabled` 下仍可选中（选择属查看态）。
- **行内重命名**：双击名称就地编辑（`Enter` 提交 / `Esc` 还原 / 失焦提交），改 `name` 并派发 `oas-tasks-change`。
- **键盘可达与触屏入口**：行聚焦后 `↑/↓` 移焦、`空格` 选择、`Alt+↑/↓` 同级移动、`Alt+→` 降级、`Alt+←` 升级、`F2` 重命名；连线命中路径改为可聚焦 `role=button`（`Enter`/`Delete` 删该依赖，`svg.links` 去 `aria-hidden`、可见线 `aria-hidden`）；触屏点任务条揭示连线点。i18n ×10 新增 `gantt.rename` / `gantt.linkDelete`。
- **任务管理创作能力**：命令式增删改方法 `addTask(task?, opts?)`（返回新 id）/ `moveTask(id, { parent?, index? })` / `duplicateTask(id, opts?)`（深拷贝子树）/ `addDependency` / `removeDependency` / `updateDependency` / `updateTasks(patches)`（批量浅合并，返回生效条数）——写回统一走清洗层，派发既有 `oas-tasks-change` / `oas-reparent` / `oas-dependencies-change`，新增 `oas-task-add { id, task }` 事件；属性 `creatable`（默认关）行内新建（行尾「＋」+ 双击空白按日期建，新建后进入重命名）；`zoomIn()` / `zoomOut()` / `fit()` 缩放。i18n ×10 新增 `gantt.addTask` / `gantt.addChild` / `gantt.newTask`；文档 zh/en 增「任务管理」段（含 `oas-modal` + `oas-form` 详情编辑示例）。
- **任务管理增强**：`auto-schedule`（布尔，默认关）依赖联动排程——日期变更或依赖增改后按 FS/SS/FF/SF 沿依赖图对后继做最小前推（只推迟、保持工期、多前置取最靠后、跳过 disabled 与摘要、成环跳过并 `devWarn`），派发 `oas-reschedule { ids }`；框选多任务（左侧列表行带 / 时间轴条相交，`Ctrl`/`Cmd` 追加，只读可用）；`creatable` 下时间轴空白拖出区间建任务；`Esc` 取消框选/建任务手势。
- **排程深化**：依赖 `lag/lead`（`GanttDependency.lag` 天、可负，并入 `auto-schedule` 四型约束）；关键路径（`show-critical-path` 默认关，以当前排期为基准反向推最晚时间算总时差，零时差任务加 `.critical` 高亮，颜色走 `--oas-gantt-critical-color`）；i18n ×10 新增 `gantt.lagSuffix` / `gantt.leadSuffix`。另：负总时差（违约）标 `.conflict`（虚线描边，`--oas-gantt-conflict-color`）；连线非 0 lag 渲染可见标签；文档新增「宿主集成配方」段（撤销重做 / 编辑弹窗 demo / 导出 demo）。
- **排程约束与工作日日历**：任务约束 `GanttTask.constraint`（`asap`/`snet`/`mso`/`fnlt`）+ `constraintDate`（auto-schedule 生效：snet 下限 / mso 固定 / fnlt 软截止；约束违反在 `show-critical-path` 或 `auto-schedule` 开启时标 `.conflict`（日精度约束按日历日比较；mso 与依赖冲突标在 mso 自身；摘要约束忽略并告警））；工作日日历 `workdays`（JSON 周几，opt-in）+ `holidays`（假日恒为非工作日），前推落点吸附下一工作日。工程修正：`updateDependency` lag 归零删键；依赖图 SCC 分解——仅环内节点让位（排程与关键路径均只跳过环内），关键路径改拓扑序 O(V+E)；示例补 lag 数据。
- **时间轴列虚拟化（横向窗口）**：在既有行窗口之外新增列窗口——长跨度（day 档跨约 10 年 ≈3650 列）时表头刻度（主/辅）与周末/假日底色只渲染可视窗口 ±overscan，任务条沿用行窗口（不按 x 再裁，行为不变）；`.inner` 画布宽保持 `列数×列宽`，滚动范围与 `xOf`/镜像坐标数学不变。滚动改 rAF 合帧（同帧多次 scroll 只重渲染一次，拖拽自动滚动在合帧后重锚），卸载时取消未决帧；`syncHeaderOffset` 平移基准不变；主刻度分组预计算 + 二分渲染（不再逐帧全列扫描）；容器尺寸变化（变宽/变高）经 ResizeObserver 自动补窗口，命令式 `scrollToDate` 返回即出目标窗口并对齐表头。渲染节点与数据总量解耦（万行 × 千列下 DOM 有界）。另修 `height` 属性此前在真实浏览器无效（现映射到 `--oas-gantt-height`；宿主自身 `height` 内联只框定外盒、不拉伸内部画布；**非法值不覆盖宿主 token**——空串/空白按未设置、非法值不写变量、仅清本实例此前自写值）。`oas-resource` 的 `height` 同协议统一（非法值同样不覆盖宿主 token；resource 高度在 `:host` 规则上，宿主内联 `height` 可直接拉伸）。

### 特性 · `oas-resource`

- **`oas-resource` 资源负载 / 泳道视图**（新组件，data 族）：`resources`（含 `capacity`）+ `tasks`（含 `resources` 分配）→ 资源泳道（共享时间轴）+ 负载直方图（超载高亮）；事件 `oas-overload` / `oas-task-click` / `oas-tasks-change`；方法 `scrollToDate`；纯函数 `levelResources()`（保工期、只延后、不自动回写）；i18n ×10（`resource.*`）；文档 zh/en 新页。
- **时间轴列虚拟化（横向窗口）**：`.scroller` 滚动驱动 rAF 合帧的列窗口——刻度与负载直方图列按窗口切片，泳道内任务条按窗口像素相交裁剪（保留 overscan 与最小条宽），画布宽保持 `period 数×列宽`；`scrollToDate` 命中后同帧出窗口；首列分隔线判据由 `:first-child` 改为 period 索引 0（窗口化下 DOM 首元素未必是轴首列）。另：负载矩阵由「资源 × period × 任务」三重循环改为单趟归档 + 二分区间累加（`O(Σspan) + O(S·log P)`），输出逐字节一致。

### 特性 · `oas-chart`

- **x 轴标签自动抽稀**：标签密集（估算标签宽 + 间隙 > 实际间距）时按步长 k 抽稀渲染（每 k 个渲染一个，端点有空间时保留），不再叠成一团；不密集时步长 1 行为不变。宽度以 user 单位估算（SVG 等比缩放比例不变）：CJK 记 1em、其余记 0.55em。
- **柱组水平居中于分类 band**：修正折线点看似落在柱右缘的对位偏差（band 内居中取点）。
- **`options.xLabelRotate`（0–90）**：x 轴标签旋转，与自动抽稀可组合。
- **密集分类 demo**：36 天日请求量演示抽稀效果。
- **文档与 API 语料同步**：chart 页 zh/en 补抽稀与 `xLabelRotate` 说明（API 表走 api-descriptions 语料生成）。
- **指南页「服务端窗口取数」（guide/windowed-data）**：分段 / 取消 / 合并 / 原子回填的取数模式讲解 + gantt / resource 可运行 demo（时间轴托管范围 + range 请求扩轴）与 React / Vue 封装示例；组件页交叉链接。

### 工程

- **大数据规模回归**：新增 `qa-regression/scale.spec.ts`——gantt 万行 × 约 3650 列、resource 5000 任务 × 1096 period 的渲染节点上界 + 中部可见覆盖 + 数据量翻倍对照，锁定「节点数不随数据总量线性增长」。

## [2.6.1] - 2026-10-13

### 破坏性变更（迁移）

- **内置图标集改为 opt-in（按需引入需显式注册）**：内置图标全量集从组件链解耦，按需引入单组件链不再自动携带整套图标（体积收益：button 链 34.1→25.0、table 101.6→93.2 KB gzip）。
  - **不受影响**：全量引入 `import '@oas-ui/ui'`（含 CDN）——已自动注册内置集，行为不变。
  - **需迁移**：**按需引入单个组件**（如 `@oas-ui/ui/basic/button`）且使用**内置图名**（`<oas-button icon="check">`、`<oas-icon name="close">`、table/menu 等的 item `icon`）时，追加一次 `import '@oas-ui/icons/register'`（应用入口一次即可）；否则该图名不渲染（静默空态）。
  - **无需引入**：仅用 `registerIcon()` / `registerIconLibrary()`（远程 / sprite）/ iconfont / slot 提供图标时。
  - 另：`@oas-ui/icons` 主入口不再导出 `iconRegistry` / `iconNames`（内部数据，改从 `@oas-ui/icons/registry` 引入）；`IconName` 类型与注册/查询 API（`registerIcon` / `registerIconAlias` / `registerIconLibrary` / `lookupIcon`）仍从 `@oas-ui/icons` 导出。

### 特性

- **新增组件 `oas-collapsible`（data 族，紧跟 collapse 的 `data/collapsible/`）** —— 无容器、自管理的单面板展开收起原语，面向文件树节点、折叠表单分区与侧栏分组；视觉与 `oas-collapse` 项一致（触发行 + grid 0fr→1fr 展开动画 + 内置 chevron）。双模式 `open` 契约：属性缺失 = 非受控（由 `default-open` 播种一次）；属性存在 = 受控且带值语义（除 `"false"` 外的任何值即展开，`"false"` 即收起）——点击翻转、把属性写回并派发 `oas-toggle { open }`（乐观更新）；移除 `open` 回到非受控，内部状态以最后一次显示值为种（无跳变）。`header` 属性 + `slot="header"` 富触发内容 + `template[slot="toggle"]` 自定义图标；`disabled`（config-provider 全局注入生效）。A11y：触发按钮原生焦点 + Enter/Space，`aria-expanded`/`aria-controls`/`aria-disabled` 同步。无 JS 兜底：未升级时 light DOM 内容保持可见。SSR `template()`/`hydrate()` 双路径（DSD 白名单后续批次）；无内置文案，无需 i18n。
- **`oas-list-item` 前置媒体 + 整行链接**：新增 `slot="icon"`（通用前置图标，尺寸随内容）与 `slot="image"`（方形缩略图槽，尺寸与头像档位一致 sm 24 / md 32 / lg 40，圆角裁切填充）；icon/image/avatar 各自独立切换、可自由组合。新增 `href`/`target`/`rel` 渲染撑满整行的 `<a>` 覆盖层（inset 0，可访问名称取自行标题）——点击行内任意处原生跳转，Tab 聚焦、Enter 激活；`target` 自动补 `rel="noopener noreferrer"`（显式 `rel` 永不被覆盖）。链接行不再派发 `oas-click`（跳转与 `clickable` 语义保持分离，避免双重触发）；`slot="extra"` 区域位于覆盖层之上（z-index 2），行内控件保持可交互。
- **菜单族前置媒体槽（`slot="leading"`）**：`oas-menu-item` / `oas-dropdown-item` / `oas-context-menu-item` 接受 `template[slot="leading"]`（或带 `slot="leading"` 的直接子节点），渲染在标签之前，优先于 `icon` 属性；`loading` 转圈替换它；收起模式下与图标合流（保持可见且间距归零，侧栏保留视觉锚点而非空白可悬停行）。提取辅助方法位于数据载体类（`OASMenuItem.extractLeadingFrom` / `isLeadingNode`），使槽标记被 api:scan 归属到载体。`oas-menu` 新增 `items` **property** 通道（`MenuItem[] | null`，对象数组直接赋值），供宿主交接携带前置节点的已解析 items（JSON 无法序列化它们）；property 按末次写入生效，属性被重新解析时让位。仅声明式子节点——`items` JSON 通道不支持 leading。
- **排版内容块**（不单独设 prose 容器；把既有 `tag` 体系扩展至 `oas-text`/`oas-title`/`oas-paragraph`）：`tag="blockquote"`（引用块，inline-start 侧 token 边框 + 逻辑缩进，RTL 安全）、`tag="ul"/"ol"/"li"/"dl"/"dt"/"dd"`（列表块，缩进归一 + 内置 li 间距）以及 `tag="table"` 加表格分部件（`caption`/`thead`/`tbody`/`tfoot`/`tr`/`th`/`td`）（全宽内容表格，边框合并）。`ul`/`ol`/`dl`/`table`/`caption`/`tr`/`thead`/`tbody`/`tfoot` 走无包裹投影（它们的内容模型不允许 span 包裹——默认槽直接挂到根；切回行内 tag 时重建包裹）。块形态下跳过省略号/line-clamp（其 display/white-space 规则会破坏块布局）；th/td 单元格细节记为宿主级样式（shadow 样式无法深入插槽子树——功能表格请用 `oas-table`）。

- **液态玻璃「动态流动感」v1**（承接玻璃批：静态近似 v2.5.9 + 边缘折射 v2.6.0 之后补「随交互变形」第一层，范围纪律=Apple 定义域）：① **指针镜面高光**——新增主题运行时 `@oas-ui/theme/glass-fluid.js`（单文档 `pointermove` 监听 + `composedPath` 命中注册表 surface → rAF 合批写元素本地归一坐标 `--oas-glass-px`/`--oas-glass-py`；**高光样式表由运行时按注册表经 `adoptedStyleSheets` 注入对应 shadow 根——组件源码零玻璃规则体、零标记属性**，只保留 `--oas-glass-*` 变量消费；指针离开/停用即清理，SPA 泄漏防护）；② **按压收紧**——`命中标记 :active` 把高光色换成更强档（真增强，非压暗；slider 把手另有按压外扩环），纯 CSS 不动 transform（避开 wave/拖拽的既有 transform 语义）。9 控件域组件消费：oas-button / oas-switch / oas-slider（经把手伪元素继承变量）/ oas-app-bar（`:host::after`）/ oas-bottom-navigation / oas-message / oas-toast / oas-snackbar / oas-notification。守卫：无 `data-glass` 零监听、`prefers-reduced-motion` 不启用、粗指针不接、`high-contrast` 不启用；`glass.css` 新增 `--oas-glass-sheen`/`-size`/`-press` 三变量（明暗双档，alpha 压低防拉低文字对比度）；高光层给 surface `isolation: isolate` + 基态 `::after { z-index:-1 }`，落在「背景之上、文字之下」不冲淡标签；**实心语义色/自定义色按钮（primary/success/warning/danger/has-color）hover 保留镜面高光、按压改用边缘内描边（box-shadow inset，不提亮铺底）**——白高光铺底会把白字对比度压到门限下，边缘描边不冲淡文字（与 Apple 镜面描边 / Fluent 内凹按压常态一致）；对比度门禁：玻璃面 hover ≥60（按主题页面底合成）/ 按压 ≥45，实心按钮 hover ≥45（瞬态大字档）/ 静止·按压基线 ≥60。内容面板与随环境内容变化的实时高光不进本批。

- **oas-questionnaire 多步骤问卷（新增，form 族）**：步骤驱动的表单流程编排器——每个步骤面板一个 `<oas-form>`，零侵入复用校验内核。逐步门槛（`next()` 先校验当前步，失败即拦截并派发 `oas-step-validate`；`prev()` 永不校验）、可选步跳过（绕过校验，派发 `oas-skip`；被跳过步在再次访问前离开参与集）、每次跳转均可经 `oas-before-change` 取消拦截（宿主自定义分支跳转）、自渲染进度（"Step n / m" 文案 + `role="progressbar"`，不复用 oas-progress）、面板常驻挂载（返回时保留值）、最终提交重新校验每个参与步并派发 `oas-submit`，值跨参与步合并（值与校验同一作用域：非隐藏、非跳过——需要全量数据的宿主可读内部 `oas-form`）。方法：`next()` / `prev()` / `goto()` / `validate()` / `submit()` / `getValues()` / `reset()`。属性：`steps`（JSON + property 双通道）、受控 `current`、`linear`、`validation`、`progress` / `progress-variant`（both/text/bar）、`prev-text` / `next-text` / `finish-text` / `skip-text`、`hide-header` / `hide-nav`、五档 `size`。隐藏步完全离开流程（表头、进度、导航、值与校验作用域）。键盘/ARIA：表头项可点击且支持 Enter/Space，`aria-current="step"`、`aria-live` 播报、原生导航按钮；RTL 走逻辑属性。i18n ×10。v1 边界：无条件分支（用 `oas-before-change`），无起始/完成页，草稿持久化由宿主负责。
- **oas-form 公开 `validate()`**：校验全部字段并同步错误态（`aria-invalid` + 错误文案），返回 `Promise<boolean>`。纯校验——不派发 `oas-submit` / `oas-validate-fail`，也不滚动到首个错误；让外部把关者（questionnaire 等）复用校验内核而不带提交副作用。异步校验器会被 await，禁用字段跳过，进入时使在途的字段级异步校验失效；`submit()` 契约不变。
- **oas-form 公开 `getValues()`**：全部当前字段值的快照（嵌套结构），形状与 `submit()` 派发的 `detail.values` 一致——不校验，禁用字段不过滤，经 `value` 属性预填的零交互字段也会包含。`oas-questionnaire.getValues()` 现通过它实时读取各步的表单（未升级表单回退到 `initial-values` 基线 + 跟踪快照），因此 `value` 属性预填无需任何交互即进入跨步汇总。

- **新增组件 `oas-knob`（form 族）** —— 旋钮输入，把值编码为绕圆的角度，为参数密集面板（音频/DAW、工业 HMI、3D）而设。经 `interaction` 提供三种手势模型：`cursor`（指针方位角增量驱动值）、`axis`（线性拖拽，默认纵向，满量程 150px）与 `auto`（默认——在前几像素内判定，沿首选轴的主方向走线性、垂直方向走圆周，判定一次并锁定整个手势）。所有手势均为相对：按下不写值，无位移的点按为空操作，主指针独占，Shift 拖拽 0.2× 精调。值弧（`include-arc`）带双极零点（`start-point` 居中 = pan/gain 惯例）、`indicator` 线/点、自定义扫掠（`start-angle`/`end-angle`，默认 225→495 = 270° 带底部缺口，`end-angle` 可超 360）。双击 / Ctrl+点击 / `reset()` 复位到 `default-value`（回退到 `min`），派发 `oas-reset`。值显示经 `show-value` + `unit` 后缀 + `format` 模板 + `formatValue` 函数 property，全部喂给 `aria-valuetext`（屏幕阅读器播报所可见内容）。可选滚轮调节（`wheel`，默认关闭，Shift+滚轮精调）。宿主完整键盘支持（`role="slider"` + tabindex）：方向键按 `step` 步进（上/下保持值语义，左/右随镜像），Shift+方向键与 PageUp/PageDown 按 `large-step` 步进，Home/End 跳到两端，Esc 取消拖拽并回滚。`reverse` 镜像扫掠与手势；RTL 书写方向自动镜像（异或）。`size` sm/md/lg 与库档位对齐，另加 `--oas-knob-size` 自定义直径（触屏把 sm 提升至 44px 目标下限）。取消路径：Esc/pointercancel 回滚且零提交（`oas-drag-end` `cancelled: true`）；拖拽中外部写 `value` 保持拖拽显示，释放时已提交的拖拽胜出，零变化的释放保留外部值。事件：`oas-input` / `oas-change` / `oas-drag-start` / `oas-drag-end` / `oas-reset`。所有颜色经 `--oas-knob-*` token（暗色变体随主题），SSR `template()`/`hydrate()` 双路径，i18n ×10。
- **会话组件族首批五个**（新族目录 `conversation/`；与 oas-comment 并存、不合并）：**oas-bubble**（start/end 对齐，逻辑属性 RTL 镜像，经主题感知 color-mix 的六种语义变体，布尔 `loading` 输入中指示带 aria-busy）；**oas-attachment**（idle/uploading/processing/error/done 状态机，与 oas-upload 用词一致，带钳制的进度条 role=progressbar，媒体图标/缩略图槽，内置下载/移除按钮带具名可访问标签，整卡 href 触发带可取消 oas-open）；**oas-message-scroller**（滚动意图模型、不持有消息：AI 式 `auto-scroll` 底部跟随带近底检测，IM 式 `pin-to-bottom`，内置跳转按钮可自定义 `slot="button"`，`scrollToEnd()/scrollToStart()` 方法，`oas-scroll-state` 事件，`data-scrollable` 反射，前置插入位置保持，region/log ARIA 带可键盘滚动的视口）；**oas-marker**（default/border/separator 变体，装饰性图标槽，文本分隔符 role 纪律）；**oas-message-row**（avatar/header/footer 槽带底对齐头像，方向经逻辑属性，五态送达状态带可见文案，`grouped` 聚类）。i18n ×10 语言，暗色主题 token，支持 reduced-motion，DSD 可水合。批次 B（轮次锚定、last-anchor 打开位置、可见性追踪、首帧防跳）随后。

- **会话族批次 B：滚动精度**（扩展 `oas-message-scroller`）：**异步资源位置保持** —— 前置补偿现按插入前首节点的内容坐标位移结算（同帧 append+prepend 混用只结算顶部插入，底部追加永不过补），随后锁定一个保持锚点：之后撑大上方历史的图片等（ResizeObserver 通道，无 slotchange 信号）持续按锚点的视口漂移补偿；锚点先按稳定的 `message-id` 重新查询（宿主侧重建行可解析）并在读者真实滚动时释放；程序化滚动写入登记一个预期 scrollTop，使异步滚动回声绝不被误当作读者意图。**首帧防跳** —— 对 `end`/`last-anchor` 打开位置在连接时反射 `data-pending-scroll`，此时视口为 `visibility: hidden`（保留布局以定位）；定位与移除在一帧内完成，未定位帧绝不闪出顶部。**`last-anchor` 打开位置** —— `default-position="last-anchor"` 落在最后一条 `anchor` 标记消息行的顶部（AI「回到最后问题」；无锚点时回退 `end`）。**`scrollToMessage(id, opts?)`** 按 `message-id` 精确滚动到某消息行（命中返回 `true`，未知 id 不滚动返回 `false`——无重试循环）。**轮次锚定**（`turn-anchor`，可选；`prev-peek` px 默认 64）—— 一次问答往来为一个锚定单元：锚点在视口顶部时，最后一条 `anchor` 标记行从顶部保持钉在 `prev-peek` 处，而答案在下方流入；在底部时底部跟随继续（新轮次从下方进入）；两者都不在时，读者已接管，一切不动。跟随模式每次跟随周期只解析一次，故底部跟随时越过顶部窗口的锚点绝不会被拽到顶部。可见性追踪（视口内消息列表）推迟到 v2（自带大纲/已读标记语义）。
- **工作台组件族（新族，4 个组件 + 8 个子组件）**：**oas-titlebar**（窗口外框——`drag` 契约写入 `-webkit-app-region` + `data-tauri-drag-region`，交互子元素经 no-drag 自动退出拖拽，`window-actions` 内置按钮派发 `oas-window-action`，`editable` 文档区带 Enter/blur 提交 + Esc 回滚，compact/large 档，安全区内边距变量） + **oas-statusbar**/-item（底部静默状态条——左/右分段，单元格可点击且派发 `oas-item-click`，语义色档，后台活动转圈，`role="status"`） + **oas-inspector**/-tabs/-section/-row（属性检查器——pill 标签条带漫游键盘，专用可折叠分区（`aria-expanded`），键值/控件行，混合值，行级复位，`role="complementary"`，密度档） + **oas-action-bar**/-button/-well + statistic-well + task-progress-well（底部命令条——`theme` 表面由新常墨 token `--oas-color-ink`/`--oas-color-ink-deep`/`--oas-color-on-ink` 支撑、不随宿主主题翻转，`active`/`active-tint`/`plain` 按钮派发 `oas-action`，统计与任务进度读数井派发 `oas-cancel`；媒体传输/音乐井现由 `oas-transport-well`/`oas-music-well` 提供）。i18n ×10，docs zh/en ×4 页，qa-regression 套件（titlebar 拖拽契约 / inspector 折叠 / statusbar 项点击 / action-bar 事件 + console 干净 + 暗色冒烟）。偏差守卫：非法 `size`/`theme`/`density`/`side` 回退并一次性 dev 警告；进度井为受控展示（宿主驱动），完成态保持 100%。全部 12 个类经 `@oas-ui/ui/ssr` SSR 安全；titlebar `subtitle` 在 `editable` 模式下保持可见（文档区状态行）；action-bar `end` 槽在无中央井时推到最边缘；空的 `oas-statusbar-item` 与 `oas-statistic-well` 不渲染任何内容（宿主级 `data-empty` 反射——无空白格、无固定高度胶囊、无残留 flex 间隙）；titlebar 与 action-bar 容器带 `role="group"` + aria-label（裸 div 上的 aria-label 会被辅助技术忽略；action-bar 不声明 `toolbar`，因为其中央槽惯常承载读数井、而井并非命令控件）；`oas-task-progress-well` 完全为空（无 `label`/`detail` 且未设 `progress`）时折叠——无空转胶囊，与统计井一致）。

- **专业密度批次 A（数值密集输入，四项）**：**像素锚定数值拖拽**经共享纯函数内核（`shared/scrub.ts` —— 按下记录锚点像素 + 基准值，水平每移动 4px 为一档 `step`；Shift = 精调 ×0.2，Alt = 超精调 ×0.04，与旋钮惯例对齐——无加速度档；拖回锚点精确还原基准值；不足一档的移动计为普通点击，保留焦点/输入）。接入 **oas-slider**（每个 `show-input` 读数独立拖拽，含多滑块；拖拽中 `oas-input`，释放时仅当值变化才 `oas-change`）与 **oas-input-number**（基于提交：拖拽用 `oas-input` 更新显示文本，释放时归一化并提交；空值从 min/0 起；步进器/滚轮/键盘路径不变）。两者在粗指针上均不启用拖拽（点按输入优先），且均设 `touch-action: pan-y`，纵向触摸滚动仍可用。**oas-slider `reset-value` + 双击轨道复位**（回退到 `min`；`step="mark"` 下钳制并对齐最近刻度；仅单值模式）。**oas-collapse-item `summary`**：收起态读数显示在表头尾部（不展开即可报告内部值），展开时隐藏，单行省略号截断，位于表头按钮内以便屏幕阅读器在收起时读到。**oas-dropdown / oas-select `reserve-width`**（opt-in）：测量最宽选项标签（select 还含占位符）并锁定触发器最小宽度，切换值不再抖动；文本测量三级降级（canvas measureText → 离屏 span → 逐码点估算，无需布局即可测试）；内容变化时重测；dropdown 移除时还原触发器此前的内联 min-width，select 经 `--oas-select-reserve` 变量锁定（默认 0px，无宿主足迹）。**oas-slider 专业属性**：`precision`（对拖拽档位与气泡/`aria-valuetext` 取整，折叠 0.30000000000000004 → 0.3 这类浮点尾；优先级低于 format/formatTooltip）、`value-width`（读数宽度，数字带 px）、`accent-color`（拖拽强调色，预设语义名映射到暗色主题感知 token）、`show-track`（隐藏轨道条与填充、保留滑块）。docs zh/en ×5 页 + api-descriptions + 跨五个 spec 的 qa-regression 真实交互回归。
- **oas-combobox `multiple` 多选**：可搜索多选闭环，镜像 oas-select 多选契约——`value` 变为 JSON 数组字符串；选中项渲染为可移除标签（逐标签 `×` 移除；readonly 去除按钮）；每次选择后面板保持打开且过滤清空以便连续选择；输入仅做过滤（多选模式下关闭自由文本/datalist 语义——失焦丢弃过滤且绝不触碰选择集）。`max-count` 限制选择数（未选项置灰带 `aria-disabled`，选择被拦截并派发 `oas-exceed-limit` `{ value, max }`；已选项仍可移除）；`max-tag-count` 显式设定时把标签折成单行 `+N`（title 列出折叠标签），否则标签换行。多选模式下 `oas-change` detail 为 `{ value: string[], options: Array<Option|null> }`；`oas-clear` 携带清空前的数组；`clearable` 清全部。原生表单集成：`name` 下同名多值 FormData 条目，`required` 校验「至少选中一个」，表单 reset 还原初始基线；`el.value` 读写数组（受控，不派发事件）。多选控件把边框/焦点环移到包裹的 `.control` 盒（内含 chips + 无边框弹性过滤输入）；单选 DOM/CSS 行为不变（`display: contents` 包裹，零足迹）。虚拟滚动、分组与移动底部弹层在多选模式均可用；下拉定位锚定该控件盒。
- **oas-switch `description` + `variant="card"`**：description 在标签下渲染一行柔和次级文案（slot[name=description] 富内容优先于属性文本；与 oas-checkbox/oas-radio 同一契约），补齐三方表单控件一致性缺口。`variant="card"` 把开关升级为选择卡：带边框卡片包裹滑块 + 标签 + 描述，整卡可点击（宿主点击委托；disabled/loading/before-change 均拦截），选中态以主色描边叠在浅淡 `color-mix` 背景之上，禁用/状态色沿用 checkbox/radio 选择卡语言；非法 variant 值静默回退默认。默认形态不变。
- **oas-toggle-button / oas-toggle-group `variant`**（组的组级透传）：与 oas-button variant 体系对齐，限定于对切换有意义的子集——`solid`（默认，带边框盒，按下 = 实心强调填充）/ `outlined`（透明背景带边框；按下 = 强调边框 + 浅淡着色 + 强调文字）/ `filled`（柔和着色背景、无边框；按下 = 实心填充）/ `text`（无边框无背景；按下 = 浅淡着色 + 强调文字）。非法值静默回退 solid；与 `size`/`color`/`status`（状态色按源顺序胜出）及 `attached`/`vertical` 正交；感知 variant 的禁用回退保持统一禁用视觉。反射为 `data-variant` 供 `:host()` CSS 消费。
- **新增组件**：`oas-scope-bar`（过滤 pill 行——单选/多选、漫游键盘、RTL；与 `oas-toolbar` 搭配）、`oas-transport-well`（媒体传输井——`HH:MM:SS:FF` 时间码带键盘寻址派发 `oas-seek`，空态零足迹）、`oas-music-well`（小节/拍/速度/拍号读数）、`oas-attachment-group`（横向吸附滚动条带边缘渐隐，`data-scrollable` 反射）。另有 **`oas-traffic-lights`**（macOS 红绿灯窗口控件——关闭/最小化/最大化圆点带悬停符号并派发 `oas-window-action`；置于 `oas-titlebar` `slot="leading"` 得到 macOS 布局；自声明 no-drag，故在可拖拽 titlebar 内仍可点击）。
- **oas-button `active` / `active-tint`**：受控选中态（宿主持有 `aria-pressed`，不自动切换——宿主经 `oas-click` 写回；切换语义仍归 oas-toggle-button）；`active-tint` 接受预设名或字面颜色，经 token 驱动填充/文字。
- **oas-slider 专业密度**：`track` 色轨（`hue`/`saturation`/`luminance`/`gradient`，感知方向与 RTL）、圆形推子下的 `levels` 立体声电平表、`thumb="pointer|round"`，以及统一速度修饰键（Shift = 精调，Alt = 最精，与 oas-knob 对齐；无 ×5）。
- **oas-questionnaire**：经宿主组合通道的条件分支（`current` 落在宿主切换的 `hidden` 步上时自动对齐并派发 `oas-change`）、`animated` 步骤过渡（仅 transform/opacity，感知 `prefers-reduced-motion`），以及 `shortcuts` 键盘步骤导航（任意处 Alt+←/→，焦点不在输入/吞键控件时裸 ←/→）。
- **oas-input 块级附加内容**：`slot="block-start"` / `slot="block-end"` 把附加内容渲染为字段上方/下方的完整块（外部字数统计在有块时折入块行）。
- **oas-date-picker `caption-layout="dropdown"`**：月/年 `<select>` 标题，便于快速跳转遥远年份（如出生日期）；仅导航，绝不改变值。
- **oas-card `density="compact"`**：更紧凑的内边距/间距密度，与 `size` 正交。
- **oas-scroll-area `type` 枚举**（`auto` / `always` / `scroll` / `hover`）：取代布尔 `auto-hide`，后者作为 `type="auto"` 的向后兼容别名保留；默认不变。
- **oas-modal `slot="media"` + `sticky-footer`**：媒体槽（仅有内容时显示）与可选的钉住页脚搭配可滚动主体。
- **oas-table `total`**：外部/服务端分页——`data` 视为当前页切片，total 喂给分页器，越界的 `current` 被钳制。
- **oas-toggle-button `icon-toggled`**：按下时显示的备用图标（回退 `icon`）。
- **oas-inspector-row `align-top` / `striped`**：高控件用顶对齐标签，以及可选的斑马纹背景。
- **oas-marker `status`（`info`/`success`/`warning`/`danger`） + `shimmer`**；**oas-bubble `reactions`**（emoji + 计数，真实按钮上派发 `oas-reaction`）；**oas-message-scroller `track-visible`**（`pay-for-use`；`oas-visible-change` + `visibleMessageIds`/`currentAnchorId`）。
- **`oas-swipe-cell` 双向滑动**：`slot="actions-start"`（inline-start 侧，LTR 下右滑露出）现可与 `slot="actions"`（inline-end，左滑）在同一项上共存。打开态从布尔升级为某侧（`'start' | 'end' | null`）：新增 `open-side` 属性（及 `openSide` property）选择/反射该侧，`open` 布尔保留（任一侧打开即为 true），`oas-open` 事件 `detail` 增加 `{ side }`。单次手势可双向拖拽，可越过零点端到端切换侧，且每项仅一侧打开；`side` 仍是单组旧开关（`actions-start` 存在时忽略）；RTL 经逻辑属性镜像。每侧可访问性不变（各分组是独立的 `role="group"`，共享同一 i18n 标签）；焦点进入某侧 actions 即打开该侧。

- **oas-float-button group 模式自渲染子钮（`actions` 通道，根治宿主页 CSS 覆盖）**：`mode="group"` 现复用 menu 的 `actions` JSON（`[{ label, icon?, href?, target?, badge? }]`）由组件在 shadow 内自渲染圆形子钮——宿主页全局样式（如文档站 reset 的 `button { background: transparent }`）无法再穿透覆盖子钮形态。带 `href` 渲染为链接子钮（`target` 透传 + 自动补 `rel="noopener noreferrer"`）；`label` 兼作无障碍名称与 hover/键盘聚焦气泡（纯 CSS 显隐）；`badge` dot/数字 99+ 封顶同既有规则。点击复用 `selectItem`：派发 `oas-select`、组收起、非链接项回焦主钮；键盘方向键导航经 `.actions` 容器委托（展开自动聚焦首项、循环 + Home/End）、actions 更新重建带焦点保持。**两通道并列**：`actions` 为数据通道（组件自渲染，免疫宿主页 CSS）；既有 `slot="action"` 保留为**自定义通道**（非废弃）——宿主自填元素/组件（`oas-button`/自定义元素/框架响应式内容）用于数据通道无法表达的场景，默认形态经 `::slotted` 承载（best-effort，可被宿主页 CSS 覆盖）。两通道二选一，同时提供以 actions 为准（宿主反射 `data-action-rendered`，CSS 隐藏 slot 投影并 dev 告警一次），既有 slot 路径行为不变。子钮阴影档 `--oas-shadow-sm` → `--oas-shadow-md`（slot 版与 actions 版同步，对齐主钮海拔）。

### 修复

- **oas-bubble `align` 纳入观察属性**：动态 `setAttribute("align", …)` 即时切换对齐（此前仅声明式/首渲染路径生效）；显式 `align` 属性始终优先于容器 `text-align` 继承反射
- **oas-badge rolled+side 误隐藏挂点折叠角**：`rolled` 对 `ribbon-form="side"` 本为整体静默忽略，但 corner 隐藏规则漏排 side——已补排，`rolled+side` 不再误丢挂点折叠角
- **max-tag-count 数值口径五方归一**：select / cascader / combobox / tree-select / dynamic-tags 全部改走 `intAttr` 读取器并加 `>= 0` 钳制——负值/非法值统一视为未设置（不折叠；此前 tree-select/dynamic-tags 会把全部标签折叠为 +N，cascader 负值会出现离群切片丢尾格）；manifest 类型统一为 `number`

- **oas-toast 离场时长 CSS 单位解析**：`--oas-toast-leave-duration` 的秒值（如 `0.2s`）此前被 `parseFloat` 误当毫秒（0.2ms），离场动画被即刻截断；现按 CSS 时间单位正确换算（`s` / `ms`，非法值回落默认 200ms）
- **oas-combobox 虚拟滚动视口 tabindex**：改走 `viewportFocusable` 属性通道（与 cascader 的既有做法一致）——此前 `removeAttribute` 会被 virtual-list 下次 update 重新加回，视口多一个 Tab 停靠点
- **oas-bubble `reactions-side` / `reactions-align` 生效**：宿主改 flex 列容器（原块布局下 `order` / `align-self` 无效）；message-row 的 `text-align` 对齐继承经 `data-inherit-end` 反射保留（`align="end"` 行气气泡仍右对齐），显式 `align` 属性优先于继承反射
- **oas-float-button `trigger="hover"` 触屏回落 click**：粗指针（coarse pointer）下自动按 click 触发（此前触屏 tap 完全不展开，与文档承诺的「触屏回落 click」一致）
- **oas-popover 移除死属性 `arrow-point-at-center`**：popover 箭头默认即跟随锚点（单测 + e2e 佐证），该属性登记在 observedAttributes 却从未被消费；已从属性清单 / manifest / 文档同步移除（tooltip / dropdown / hover-card / tour 的同名属性不受影响）
- **oas-grid 折叠尾格陈旧闩**：`collapseEverExpanded` 先复位再算尾格显隐——展开后内容缩减到不超限的同一帧尾格收起入口即消失（此前滞留一轮重算）
- **dev 告警统一通道 `shared/dev-warn`**：全库 101 处 `console.warn` 迁移到统一 dev 告警通道（下游打包器静态替换 `NODE_ENV=production` 后静默、判定失败时放行），开发期告警行为不变

- **oas-tour `finish-button-props` 现已生效**：最后一步的完成按钮即 `next` 按钮；`finish-button-props`（全局属性 + 步骤级 `finishButtonProps`）现叠加在该步的 `next-button-props` 之上（步骤级胜出），宿主可据此为完成态设样式。此前该 property 在类型/API 中声明却从未应用。
- **工作台外框修复**：`oas-inspector` 的空态不可见——空块原本位于设 `empty` 时会被隐藏的 `.body` 内（已移出 + flex 撑满）；`oas-inspector-row` 行分隔线现默认为 border token（原为 `transparent`，故键值行无发丝线），绘制为上边框以免末行与分区分割线叠压；`oas-titlebar` / `oas-inspector` 表面现默认为细微的主题感知 `color-mix`（明暗对称，原浅色下取页面色）；`oas-traffic-lights` 悬停符号为固定深色调（原暗色下近白、不可读），且控件自声明 `-webkit-app-region: no-drag`。
- **对比度（axe 比率）修复**：oas-button `text` 变体的 `active` 文字现回退到主色文字安全档（原为主色叠主色浅底，不可读）；oas-inspector-row 的 `striped` 标签用强次级色调以在斑马背景上保持 AA；浅色 `--oas-color-info-text` token 加深（原在白底上低于 AA）——感知（<60）门禁不受影响。

- **数值拖拽值通道正确性**（共享拖拽内核，影响 oas-slider 读数与 oas-input-number）：未显式设 `precision` 时，档位组合可能把二进制浮点尾当作提交值（如 `0.1 × 3` 档 → `0.30000000000000004`，Shift 精调档 `10 + 23 × 0.2` → `14.600000000000001`）写入 `value` 属性、`oas-change` detail、读数、气泡与 `aria-valuenow`。拖拽值现按生效 step 与基准值的有效小数位自动收敛到数学预期（无语义变化——仅移除实现误差）；显式 `precision` 在其上作为更严格的值约束（如 `precision="0"` 把修饰键精调档钳回整数）。另：`step="mark"` 下滑块拖拽现先对齐最近刻度再写入，使滑块、`value` 属性与读数一致停留在刻度集上（此前属性可能短暂携带如 `42` 的离刻度值，而仅滑块显示已对齐——宿主属性读取/序列化与 `el.value` 漂移）。docs zh/en 已更新；新增单测 + qa-regression 真实交互回归（刻度对齐 + 分数档洁净）。
- **会话族后续修复**：oas-message-scroller 的 ResizeObserver 现同时观察内容与视口——视口尺寸变化（窗口或容器）会刷新边缘状态、跳转按钮与 `oas-scroll-state`（此前为盲点），断连时清理观察者、重连时重新观察；初始 `oas-scroll-state` 改为首帧（完成初始定位后）广播一次，而非升级过程中同步派发，故在元素升级后才挂监听的宿主仍能收到；oas-message-row 的 `sending` 状态图标重新转圈（`spin` 图标类此前无匹配的 scoped 动画规则）；oas-marker 的空态折叠改用 `data-empty` 反射 + scoped CSS，不再清除宿主显式的 `hidden`；oas-attachment 去掉无用的 `media` 属性（媒体形态由 `slot="media"` 是否有内容决定）；全部 10 个 locale 移除四个未用的 i18n key（`attachment.open/uploading/processing/done`）。
- **oas-questionnaire 陈旧导航竞态**：异步校验器在途时，`prev()` / `goto()` 不被拦截（设计如此——返回绝不能被困住）；校验器解析后，在途的 `next()` 仍把 `current` 推进到陈旧目标，在用户已离开起始步后将其拽向前方。现当 `current` 不再指向起始步时放弃在途导航（已加单测回归）。
- **oas-combobox `multiple` 加固**：运行时 `name` 变化现会重新同步同名 FormData 条目键（`name` 加入 `observedAttributes`，与 oas-select 一致）；`readonly` 隐藏清除按钮并拦截 `clearValue`，`disabled` 去除每个 chip 的移除按钮，不留无作用的可见可供性；被 `max-count` 拦截的选择不再清空内部过滤查询（`valueDirty`/`query` 仅在通过上限检查后才改动），使高亮行保持在过滤集内；无 `name` 时 `getFormValue()` 返回 `null`（自建 FormData 绕过了浏览器「无 name → 不提交」兜底，此前空键条目会泄漏进表单），`required` 多选校验现直接检测选择集，无 name 的选择不再被误标 `valueMissing`。新增单测 + 真实浏览器 qa-regression。

- **`@oas-ui/ui` 主入口导出补全**：顶层入口现也重新导出 `OASBottomSheet`、`OASMenuItem` / `OASMenuGroup` / `OASMenuDivider` 与 `OASMenubarItem` / `OASMenubarGroup` / `OASMenubarDivider`（此前仅能经子路径导入与 `@oas-ui/ui/ssr` 入口取得），主入口与 SSR 入口的类超集对齐。
- **oas-float-button 拖拽 / 磁吸坐标系自适应**：`absolute` 宿主（如卡片内容器）下，拖拽与磁吸原按视口坐标写入、被包含块错位解释，按钮随容器页面偏移量「飘很远」（用户实报）；现按定位上下文（`offsetParent` 包含块 / 固定语义沿用视口）取坐标系，且拖拽后显式 `right/bottom: auto`，防止回落到 `:host` 的固定偏移而把按钮宽度由 shrink-to-fit 拉宽、磁吸目标错乱。
- **内置图标 `star-filled` 改为实心星形**：原内容误为心形且未填充（渲染产物可见修复）。
- **SSR 白名单补齐 `scheduler` / `gantt` / `barcode`**（v2.6.0 遗漏登记）+ `oas-barcode` 补 `hydrate()` 覆写——此前 DSD 快照在浏览器 upgrade 时被 `render()` 全量重建（DOM 引用丢失）；现跳过重建、保留引用，白名单全量对账一致。
- **对比度修复（补充）**：`oas-toggle-button` / `oas-toggle-group` 的 `outlined` / `text` 变体选中态文字改用主色文字安全档 `--oas-color-primary-text`；选择卡描述（switch / checkbox / radio）改用 `text-secondary-strong` 以保证斑马/浅底上 AA（感知 <60 门禁不受影响）。

## [2.6.0] - 2026-10-07

### 特性

- **玻璃边缘折射 v1**（承接液态玻璃批如实口径，范围纪律=Apple 定义域）：`glass.css` 内置 `--oas-glass-refraction` —— data-URI 自包含 SVG 位移滤镜（法向位移链：discrete 阈值把半透明玻璃面与不透明面归一为实心剪影 → blur 边缘过渡带 → Sobel 双卷积把轮廓梯度编入 R/G 通道、每段边缘沿自身法线微膨胀 → `feDisplacementMap` scale=10 膨胀峰值实测 ±4px（外包络宽高各 +8px 双轴对称）），**只有边缘环带变形、中间恒不变形**（布局/命中区不受影响）。实现选型：shadow DOM 内 `url(#id)` 片段引用无法跨 shadow 边界解析（实测静默忽略），data-URI 内联滤镜在任何树内天然可解析；滤镜区域横向 -50%/200%、纵向 -100%/300% 给位移与分层投影主下探留缓冲。引擎边界（如实）：折射位移在 Chromium 系与 WebKit 引擎真实生效（WebKit 按 engineering §2 方法实测：开/关像素差异 4.55%、pageerror 零）；Firefox 对 CSS `filter` 的 data-URI SVG 滤镜不执行位移，安全无感降级为无折射（不破坏渲染）。9 组件经 `filter: var(--oas-glass-refraction, none)` 消费：oas-button / oas-switch / oas-slider（把手）/ oas-app-bar / oas-bottom-navigation / oas-message / oas-toast / oas-snackbar / oas-notification——不引 glass.css 或无 `data-glass` 时回落 none 零副作用；oas-button hover/按下/选中态 `brightness()` 与折射组合书写不互覆（局部停用折射请覆盖为空值而非 none）；禁用态显式关折射跨组件统一（oas-button 含 hover/active/选中反超守卫、oas-switch 含 busy、oas-slider 双伪元素——禁用控件静态无装饰变形）；oas-app-bar 溢出弹层打开期间自动关折射（防弹层被滤镜区域裁切）。内容面板（modal/drawer/popover/select 系）与动态流动感不进本批。画廊 controls 展示行同步；e2e 固化像素级断言（Chromium：开/关必不同 = 真实执行、中心区一致 = 中间恒不变形；Firefox：无差 = 无感降级契约防假绿）+ filter×backdrop-filter 共存断言 + 布局盒不变断言。

- **oas-gantt 甘特图组件（新，data 族）**：项目排期语义（任务/工期/依赖/进度），与 scheduler 的日历约会语义互补。行树 WBS（摘要条：时间=子任务并集、进度=子任务工期加权平均；`expanded` 受控集合，缺省全展开、显式 `[]` 全收起）；任务条三形态（task 进度填充 + `label-position` inside/right/left（缺省不显示） / milestone 无 `end` 推导菱形 / summary 摘要条）；依赖连线 `fs`/`ss`/`ff`/`sf` 四型 SVG 单画布覆盖层；时间刻度六档（hour/day/week/month/quarter/year，双层表头，窄容器辅刻度标签自动抽稀 + 视口自适应列宽）；拖拽三件套（拖身改期/左右手柄拉伸/条内圆点改进度，pointerup 收口一次性写回并派发 `oas-task-change`（含 old/new）与 `oas-progress-change`，Esc/pointercancel 取消零事件，键盘 Shift+←/→ 改期一格（RTL 镜像））；只读三级（`readonly`/`dates-readonly`/`progress-readonly`）+ 任务级 `disabled`（只读不渲染拖拽手柄）；今日线 + 周末/假日列高亮；行虚拟滚动（万级任务窗口化渲染，方法 `scrollToTask`/`scrollToDate`/`scrollToToday`/`updateTask`）；数据契约扁平 `parent` 指针为主（嵌套 `children` 输入自动拍平兼容）。i18n ×10 + qa-regression 浏览器回归。

- **oas-barcode 一维条码组件（新，data 族）**：第一期 6 码制——`code128`（默认，auto A/B/C 子集切换）/ `ean13` / `ean8` / `upca` / `code39` / `itf14`，自研零依赖编码器纯函数层（`encoders.ts`，条空 run 统一产物 + 护条/HRI 模块坐标）；GS1 mod10 校验位对 12/7/11/13 位数据自动补算、全码输入自动校验。非法输入（字符集/位数/校验位）渲染错误占位并派发 `oas-invalid`（detail 带原因，同一输入只派发一次）。可扫性内建：静区 `margin`（默认 10）显式值低于 `10 × bar-width` 时收敛并 console.warn 一次、`bar-width` ≥1 clamp、EAN/UPC 护条按标准向下延伸、默认深条（#18181b）固定白底不随主题（暗色下同样可扫，`--oas-barcode-color`/`--oas-barcode-bg` 可覆写）；整体宽度由内容决定（位数 × 码制 × `bar-width` + 静区，不设 size/width）。人读文字默认显示（`display-value`/`text-position`/`font-size`/`text-margin`，generic sans，OCR-B 不内嵌）。SVG 输出（`role="img"` + aria-label，i18n ×10）+ `download()` 离屏 4× 栅格化 PNG（对齐 oas-qrcode 惯例）。

- **oas-chart 图型扩展（范围纪律：只补四类，不做全面深挖）**：① **radar 雷达图**（`type="radar"`）——维度名复用 `labels`（与折线/柱状同一数据心智零迁移），`options.max` 全局量程（缺省全系列 max 走 nice 刻度），`options.radarShape` 网格同心多边形（默认）/同心圆，刻度值沿顶轴、维度名顶点外侧（顶点文字碰撞自动避让），顶点 `<title>` 与图例/配色/动画全复用；② **polar-area 极坐标面积图**（`type="polar-area"`）——分类等角扇区 + 半径编码值（最大值满半径）+ 同心参考圈，tooltip 显示原始数值而非占比，单系列与饼/环同一数据格式，单分类整圆渲染、全 0 不出扇区（与饼图同口径）；③ **combo 组合图**（不设 type 值）——顶层 `type` 为缺省系列型，`series[].type`（bar/line/area）逐系列覆盖（非法静默回退），线/面点对齐柱组 band 中心，绘制层序固定 bar→area→line；④ **multi-axis 双轴**（进 options 层）——`options.yAxis` 数组 + `series[].yAxisIndex` 归属（字符串 "1" 矫正，非法归左轴），**alignTicks v1 就做**（以主轴档数锚定副轴重算 niceStep，消除刻度错位误读），**仅两侧均有绑定系列时启用**（单侧无绑定不渲染假轴）。四图型 `options.colors` 注入 SVG 前统一转义（防恶意色值注入），SVG 内文字方向钉 LTR（RTL 宿主不翻转，图表为坐标语义内容）。i18n ×10 + qa-regression 四图型浏览器回归。已知限制：小数量程（如 0~0.01）nice 整数步长退化（引擎既有行为，宿主换算兜底，已入 PRD）。

### 修复

- **oas-barcode 默认静区不可扫（默认 5X 低于组件自身强制的 10X 下限）**：`margin` 缺省改为 `10 × bar-width`——默认产物即可扫，不依赖宿主显式设置（此前默认 10px = 5X，与「可扫性内建」承诺自相矛盾）；单测/e2e/文档/API 语料同步。
- **`@oas-ui/ui/ssr` 出口补全**：新增 `OASGantt`/`OASBarcode`/`OASScheduler`/`OASBottomSheet`/`OASAppBar`/`OASStepperPanel`/`OASFormItem`/`OASButtonGroupSeparator` 类导出（此前文件头宣称「re-export 全部组件类」但缺 8 个——含 v2.5.9 的 scheduler；均从类文件直出，不引含 define 副作用的目录入口）。
- **文档站语言偏好污染（满负载实抓）**：首访适配的偏好槽 `oas-lang` 此前只靠 `oldValue === undefined` 判定「落地不写」，路由/水合重算会以 oldValue 有值再次触发 watcher 写回落地页 locale——污染后 en 浏览器访问 zh 深链不再跳转。改为「点击语言下拉才算显式切换」写入 + e2e 回归锁。
- **浅色玻璃面板在白色背景下边界与内部隔断线消失（用户两轮实抓）**：浅色玻璃的 surface（白 0.6~0.75 半透明）与折光边（白 0.55）在白底上同为白色系，面板读作浮字；内部隔断线（modal 标题/底部分割线）走白色 border token，在白面板上同样消失（暗色下白色结构线可见，故只有浅色出问题）。修复双管齐下：① 三档阴影前置发丝线（`0 0 0 1px rgba(0,0,0,0.06~0.08)`）补面板外缘；② 浅色 `--oas-color-border` 系列改深色发丝（`rgba(0,0,0,0.08/0.14)`）补内部隔断——折光边职责仍归白色 `--oas-glass-ring`（outline 内缩），结构线与折光边分工对齐 iOS 浅色半透明面板；dark 段不动（范围纪律）。e2e 固化 computed 阴影含发丝线 + modal 标题分割线为深色系断言 + 白底/渐变双场景截图复核。
- **oas-color-picker 未连接写 `value` 崩溃（React 19 宿主整树中断）**：React 19 在元素已升级、未连接时设置 property，`set value()` 直调 `update()` 读到未渲染内部件（`syncControls` 的 `.r/.g/.b` 非空断言）抛 TypeError。修复：setter 加 `hasRendered` 守卫（属性写入保留，首渲染自然读新值，与基类 `attributeChangedCallback` 早退同语义）。同步落地 29 组件 `value` setter 未连接守卫普查套件 + 真实浏览器 e2e 固化；并把该守卫**统一铺到全部 20 个直调 `update()` 的 value setter**（input/textarea/select/slider/cascader/date-picker/time-picker/rate/radio/segmented/transfer/tree-select 等——此前「恰好不崩」靠各组件 update() 路径容错，现改为构造保证的「廉价 setter」约定：连接安全不依赖实现细节）。
- **high-contrast × class 式暗色（`html.dark`）下玻璃材质泄漏**：`.dark` 选择器补 `:not([data-theme="high-contrast"])`——HC 可访问性强档下 blur/ring/折射全部让位（此前仅 `[data-theme='dark']` 路径排除）。

## [2.5.9] - 2026-10-05

### 特性

- **移动原生形态批（5 个新组件）**：**oas-notice-bar** 通告栏（feedback 族——type 四语义色 / icon / closable+open 恢复 / items 纵向轮播 / scrollable 内嵌 marquee 引擎 / action 双形态）；**oas-index-bar** 索引栏（navigation 族——sections 数据驱动分节列表 + 字母侧栏点按/拖拽跳转 + scrollspy 联动 + sticky 分节头 + RTL）；**oas-pull-refresh** 下拉刷新（feedback 族——滚动盒手势接管 / 阻力曲线 / 阈值释放 oas-refresh / refreshing 受控停驻 / success 回弹 / overscroll+touch-action 滚动协调 / 原生 touchmove 阻断浏览器 pan 接管）；**oas-swipe-cell** 滑动操作（data 族——8px 方向判定放行纵向 / RTL 镜像 / 位移阈值 + flick 速度双吸附 / 单开互斥 / 外点滚动 Esc 关闭 / 焦点入 actions 自动开）；**oas-picker** 滚轮选择器（form 族 form-associated——原生滚动 + scroll-snap 惯性 / columns 独立多列 / options 级联树（深层初值单趟解析）/ disabled 项吸附 / 键盘全操作 / FormData JSON 数组提交）。i18n ×10 + Node 安全类导出（`packages/ui/src/ssr.ts`，供自定义 SSR 渲染；renderToString 白名单不含手势/滚轮类组件）+ qa-regression 固化（含移动仿真触屏用例）
- **theme 默认阴影精修（现代分层投影）+ 可选皮肤预设层 + docs 皮肤画廊**：阴影三档由单层改为两层（近距硬边 + 远距柔和扩散，观感更细腻、边缘不脏）；新增 `@oas-ui/theme/skins.css`——6 套品牌色皮肤预设（`violet` / `emerald` / `rose` / `amber` / `graphite` / `teal`），在 `data-theme` 之上叠加 `data-skin` 切换、与三套内置主题自由组合，仅覆盖 `--oas-color-primary`（`-hover`/`-active`/`-primary-text`/焦点环等派生档自动跟随），opt-in 无副作用（不引则完全无影响）；新增 docs「皮肤画廊」页（`/guide/skins`，6 皮肤 × 3 主题实时切换预览）。暗色变体选择器同时覆盖 `[data-theme='dark']`（库内规范）与 `html.dark`（宿主常见的 class 式暗色，如 docs 站）——初版只覆盖前者，致宿主 class 式暗色下皮肤被默认主色回填而失效（视觉复核实抓并回归固化 `packages/ui/src/skin-presets.test.ts`）
- **oas-scheduler 日程调度组件（新组件，data 族，四期交付）**：月视图事件芯片（标题 + 色条，>2 合并）+ `events` 读/写通道与 `addEvent` / `updateEvent` / `removeEvent` CRUD（派发 `oas-events-change`；点芯片 `oas-event-click`、点日格 `oas-day-click`，宿主接编辑器）；周/日时刻表视图（定时事件块定位 + 全天行，`start-hour`/`end-hour` 限幅）+ 拖拽移动（30 分钟步进）/ 底缘缩放（15 分钟步进）+ `oas-view-change`；重复规则 `repeat`（daily / weekly / monthly + interval + until，渲染层展开）+ 提醒 `remind`（到点派发 `oas-remind`）；`timezone`（IANA 时区影响格式化与今日标记）+ `view="agenda"` 日程视图（28 天时序清单）
- **液态玻璃风格材质层 `@oas-ui/theme/glass.css`**（静态近似——半透明/模糊/折光边/深影四项观感达成，Apple 定义的边缘折射变形与动态流动属后续增强；可选层，与 skins.css 同机制 opt-in）：半透明 surface + backdrop 模糊 + 高光折光边 + 圆角放大 + 分层深影，`data-glass` 叠加于 `data-theme`/`data-skin` 自由组合；25 个浮层 surface 组件（modal/drawer/popover/tooltip/dropdown/select 系面板/message/snackbar/bottom-sheet/app-bar 等）统一消费 `--oas-glass-blur`/`--oas-glass-ring` 两效果变量（缺省回落 none/transparent 零影响）；dark 档高 alpha 保文字安全（感知对比度实测门禁 ≥60 三背板双主题）；blur 只上容器级（行级/长列表不接）；high-contrast 不启用；局部降级变量覆盖即可。新增「液态玻璃画廊」文档页（/guide/glass）
- **oas-calendar `events` 排期条目通道**：声明式 `[{ date, title?, color? }]`——当日格内圆点（color 或主色）、>2 合并 `+N` 徽标、悬停/聚焦当日出行内条目浮层（组件自渲染，不经宿主手写 `oas-cell-render` 监听；该事件保留为兜底）
- **oas-swipe-cell `side` 属性（向右滑开）**：actions 默认挂 inline-end（LTR 右侧、向左滑开）；`side="start"` 改挂 inline-start（LTR 左侧、**向右滑开**）——side 是交互侧选择、与书写方向正交（RTL 整体自动镜像）；同时补「多按钮并排」demo（slot=actions 放多个按钮按总宽度测量整排露出）
- **oas-button 高度公开变量 `--oas-button-height`**（档值兜底、默认行为零变化）：swipe-cell actions 等需要按钮填满行高的场景经 `::slotted` 注入 100%（swipe-cell 已内建注入；此前内层恒定档值高、宿主被 flex 拉伸后按钮顶对齐不居中）
- **oas-input 及「字符串输入系」公开 `value` property（get/set）**（`oas-input` / `oas-textarea` / `oas-input-number` / `oas-auto-complete` / `oas-mentions` / `oas-combobox`）：补上程序性读值的公开通道——此前 `value` 只有 attribute 写入通道与 `oas-*` 事件通知，宿主读当前值只能监听事件自存 state 或穿透 shadow 读内部控件（脆弱）。`el.value` 读取该组件 `getFormValue()` 语义的当前值（parser/mask 感知、label/值分离、实时解析等各自口径），`el.value = x` 写受控 `value` 属性并强制回写内部控件、不派发事件（对齐原生 `input.value` / `textarea.value` 的受控赋值即生效语义）。React/Vue 受控集成与宿主读写不再需要样板。

### 修复

- **oas-form 默认校验时机改为 `input`（边输入边校验）+ 弹窗内两段式提交被布局位移吞掉的根治**：对齐主流表单库「边输入边校验」的通行做法——默认 `validate-trigger` 由 `change`（失焦语义）改为 `input`，错误在用户点击提交前即已结算，从根上消除「点击瞬间错误文案增删 → 布局位移 → 把按钮从指针下顶走、`click` 按规范落到 mousedown/mouseup 目标的最近公共祖先（form）而非按钮、吞掉整次提交」。原 bug 表现为弹窗包裹（`oas-modal`）内「校验失败 → 修正 → 再提交」时 `oas-submit` 不派发、弹窗不关、表格不更新（直连 oas-form 场景此前靠残留错误文案恰在点击前结算而侥幸通过）。`change` / `blur` 档保留，且这些档下已出错字段在输入时亦实时复校、改对即清。回归改用真实 `oas-modal` + 真实指针点击（原用例假 div + 合成 click 恰好绕过了本 bug）
- **oas-table 子元素声明通道 + 列内模板 + 列宽调整不再崩表**：`setColumnWidth` 的 JSON 回写会把 `cellTemplate`/`headerTemplate`（DOM 节点）序列化成 `{}`，重解析后渲染抛错整表 0 行；含模板时回写改为改声明源（子元素 width attribute，模板仍在）
- **oas-kanban 宿主定高后板体不再溢出**：板体补 `height: 100%`——此前宿主设 height 后板体按内容自长溢出宿主盒子、盖住后续兄弟内容，且「列体独立纵向滚动」不成立；泳道模式宿主定高时板体自身 overflow-y 兜底
- **modal.confirm 按钮文案 Firefox 下恢复生效**：自定义 `okText`/`cancelText` 改走 modal 的 `ok-text`/`cancel-text` 属性通道（直戳 shadow textContent 会被 Firefox 重渲染时序覆盖回默认文案）
- **hover-card / dropdown / tooltip 触屏点按在 Firefox 移动环境恢复可用**：Gecko 对 slot 裸文本节点的触屏命中会静默丢弃整串 touch/compat 事件致 click 不到——触屏 tap 切换改走 pointerup 通道（新增 shared/coarse-tap 统一 pointerup + click 去重，fine pointer 回纯 click 语义）
- **oas-snackbar hover 暂停在内容更新后不再失效**：hover 暂停监听由 shadow 内 box 改挂宿主节点——shadow 重建换掉 box 后旧监听消失、暂停静默失效导致提前关闭
- **oas-picker × oas-form 接入表单收集**：picker 注册进 oas-form 控件表——此前 `name` 的 picker 在 oas-form 提交 values 中缺席、required 形同虚设（picker.md 的「oas-form 提交」demo 实际失效）；同时默认 input 档下 `oas-change` 视为选择类控件的编辑事件（picker/select/slider 等只派 oas-change 的控件在默认档此前不触发字段校验、错误文案挂到下次提交）
- **oas-form 字段级异步校验 vs 提交跨路径竞态（独立 review 实抓并复现）**：默认`input` 后每次击键都可能起一笔字段级异步校验；若用户在它落地前提交，其慢旧结果会在`finalizeValidation` 之后写回，覆盖提交终态——表现为「提交通过却仍标红 / `getErrors()` 含幽灵错误」或「提交失败的错误被静默清掉」（该竞态在本批前仅显式逐键校验可达——`validate-trigger="input"`，或`change`/`blur` 档下已出错字段的实时复校；本批因默认改`input` 扩散为默认路径）。修法：提交与`reset()` 为最高优先级，进入即作废全部在途字段级异步校验（`fieldValidateSeq.clear()`，其`apply` 令牌比对随即失效，一并覆盖在途被移除/改名的字段）。补回归（`oas-form.test.ts` 慢旧异步结果不得覆盖提交通过态）

## [2.5.8] - 2026-10-03

### 特性

- **oas-kanban RTL 逻辑方向化 + 键盘多选/移动**：列重排落点判定/指示线/键盘 ←→/触屏按钮语义与 aria-label 按 data-rtl 镜像；键盘多选 Space 切换选中（Ctrl+click 等价键盘路径，renderCard 内可聚焦元素 Space 让路）+ Alt+方向键移动（Alt+←/→ 换列尾部、Alt+↑/↓ 列内移动对齐 table 行重排先例；←/→ 选中集批量一条 oas-change 带 ids，移动后焦点回同 id 新卡）
- **oas-swatch-group 首帧时序防护**：静态 HTML 带 value 时组的首帧 update 可能先于子项 upgrade（白板子项调 syncSelected 即 TypeError）——判空跳过 + microtask 重试一次（防连锁重试风暴；全量包与 form 族包静态 value 首帧 e2e 固化）
- **theme 次级文字安全档 token**：新增 --oas-color-text-secondary-strong（light 混主文字色 88% 实测 5.15 达 WCAG AA；dark/high-contrast 原值已达标保持引用）——secondary on bg-hover 仅 4.39 不达 4.5 的既有债实例换用：table 多级表头 header-group / rate-off / check-off / 禁用行 + kanban 空列与空泳道单元格占位；a11y 基线 kanban 页违规归零、table 8→2、totals 276→265
- **core 断开重连重绑统一语义**：OASElement 新增 onReconnect 可选钩子——断开重连（append/re-parent/路由缓存摘挂）时 render 不重建（布局与内部状态保留）、仅重跑绑定恢复交互；oas-table（wrap 滚动/网格导航/行拖拽/单元格提示委托与 ResizeObserver）与 oas-kanban（shadow 根拖拽/点击/键盘委托）先行接线（thead 排序委托改类字段引用消除重复挂）；dropdown/menu/tooltip/select/date-picker 抽查确认「监听跟打开态走」模式天生免疫
- **oas-kanban 看板（新组件，data 族）**：`columns` / `cards` JSON 双通道声明式数据；卡片 HTML5 DnD 拖拽换列与列内排序（落点主色插入指示线，拖回原位零操作）→ 落定回写并派发 `oas-change`（detail { id, from, to, index }）；列头计数、列体独立滚动、空列占位（i18n ×10）；`renderCard` property 函数通道自定义卡片（Node 直挂 / 字符串防注入）；触屏降级移动按钮（pointer:coarse，上移/下移/移到指定列），移动菜单支持键盘操作（开菜单焦点移交首项 + 方向键漫游 + Home/End + Esc 回焦锚点）；卡片 tabindex=0 键盘可达（非空列体 role=list，空列不设 list 语义）。第一期不含：列拖拽重排、泳道、WIP 限制
- **oas-table 浮层组件编辑器通道（editComponent 第二期）+ multi-select 编辑器升级**：`editComponent: 'oas-select' / 'oas-date-picker'` 自动走浮层编辑器通道——进入编辑自动展开浮层（触发器驱动组件非受控开合，不写 `open` 受控属性）；浮层面板内指针交互（点选项/翻日历/搜索）不再触发失焦误提交（指针落在编辑器子树内的失焦被抑制：单值组件选定即提交、多选组件勾选为中间态失焦一次性提交）；Esc 双层级（浮层开着只关浮层，已关才取消编辑）；点击编辑器与浮层以外区域提交当前值；`oas-select` 编辑选项同步 `editOptions`（回落列 `options`）。`type: 'multi-select'` 列编辑器由第一期逗号分隔 input 升级为 `oas-select multiple`（选项同步、数组初值注入、提交回写字符串数组，清空全部勾选后失焦提交 `[]` 亦为合法值；历史逗号分隔字符串数据进入编辑时自动解析为选中集）；浮层编辑器的 document 级守卫（Esc capture / 指针抑制）随退出编辑、静默取消、宿主断开三路拆除不泄漏
- **oas-kanban 二期（列重排 + WIP 限制 + 卡片多选 + 泳道）**：列头拖拽手柄整列换序（聚焦后 ←/→ 同效；触屏 pointer:coarse 列头内左移/右移按钮，边界 aria-disabled；列间主色插入指示线，原位零操作），落定回写 `columns` 并派发 `oas-column-reorder`（detail { from, to, keys }，卡片数据不动）；列定义 `limit` WIP 限制——超限列头计数转 warning 色 + 列容器 `data-over-limit` 标记（提示语义非阻断，拖入照常落定；泳道下按列跨带合计，缺省/0/负数不限制）；卡片多选——Ctrl/Cmd 点击逐枚切换、Shift 点击同单元格范围选、空白处点击/Esc 清空、普通点击单选（选中态 token 色描边 + 主色弱底），多选拖拽移动全部选中卡并只派发一条 `oas-change`（detail 加 `ids` 数组，`id` 为首枚；触屏菜单仍只作用于所在单卡）；`swimlane-by` 泳道——按字段值横向分带（带头 = 折叠箭头 + 字段值 + 计数，默认全展开，折叠状态在数据变化时保留；缺失/空值归「（空）」带；空单元格显示占位），跨带拖拽改写泳道字段值（`oas-change` detail 加 `swimlane: { from, to }`），拖拽悬停折叠带头自动展开（不中断拖拽）；新 i18n 键 `kanban.groupEmpty` / `toggleLane` / `dragColumn` / `moveLeft` / `moveRight`（10 语言包）
- **oas-table 列 `type` 字段类型系统**：columns JSON 加 `type`——text / number（千分位右对齐）/ currency（货币符号）/ select（badge，`options` 配 value/label/color）/ multi-select（badge 组）/ date（YYYY-MM-DD）/ checkbox（只读勾选态）/ link（主色下划线新标签页，协议白名单防 javascript: 注入）/ progress（0-100 进度条）/ rate（0-5 星级）。编辑器复用既有通道（input 系原生 input、select 走 editor:'select'、checkbox 挂 oas-switch），回写类型按语义（数值/数组/布尔）；排序按列 type 数值序/时间序；自定义渲染（render/cellTemplate）优先于 type
- **oas-table `group-by` 分组视图**：按字段值分节（分节头 = 折叠箭头 + 字段值 + 计数，点击折叠/展开，状态在数据变化时保留）；空值归「（空）」组；分节头作为扁平行参与行虚拟滚动、整行 colSpan 全宽（与 column-virtual 正交）；排序作用于组内行；与 merge 列 / span-method / row-draggable 互斥（告警降级）；与 pagination 同用时为页内分组口径
- **oas-table `cell-tooltip` 单元格溢出提示（单例浮层）**：纯文本单元格溢出（scrollWidth > clientWidth）时悬停显示全文——表格级单一浮层实例（事件委托 + 视口夹取），不为每格创建组件实例；默认开启（`cell-tooltip="false"` 关闭）；滚动 / 重渲染自动隐藏
- **oas-table `column-virtual` 横向虚拟滚动（双向虚拟补齐）**：非固定列窗口化——DOM 只渲染窗口列 th/td，窗口外列以占位格 colSpan 归并（宽度由 colgroup 对应列求和，`table-layout: fixed` 强制启用——auto 布局把 col 宽当建议忽略、总宽塌缩）。列宽模型复用 virtual-list 的 HeightCache（横向换轴），全列显式 width（未设宽按预估 100px 定宽截断，文档注明）；约束（告警降级）：多级表头 / span-method / 合计行；固定列须两端布局（left 段 → 非固定段 → right 段）且恒渲染
- **oas-table-edit `editComponent` 组件编辑器通道**：列配置 `editComponent`（columns JSON 字段）指定任意 value 语义的 WC（库内 form 组件 / 宿主自定义组件同通道，优先于原生 editor）——双击挂载组件并注入当前值、`oas-change`/`change` 提交、Esc 取消。单元格编辑器标准化第一期（非浮层组件；浮层类编辑器后续批次）

### 修复

- **oas-table `editComponent` 通道端到端修复（独立 review 实抓）**：库内 form 组件此前完全不可用——提交事件并听 `oas-change`（库内组件经 core emit 统一前缀）与原生 `change`（宿主自定义 WC）；读值改 `getFormValue()` → value property → value attribute 三级兜底（旧版只读 attribute，而 oas-input 用户输入不回写 attribute，提交恒为初始值）；编辑器初值改 attribute + property 双通道注入。行虚拟 × 列虚拟双开横向滚动时同步重建 thead（表头不再滞留旧窗口列）；编辑单元格定位改 `td[data-col]` 查询（占位 colSpan 归并不再使索引错位）；编辑器失焦改监听 `focusout`（composed，shadow 内控件失焦可感知）；多行编辑器（textarea 内核）Enter 让路换行；列窗口起点扣除前置列与 left 固定段宽度（固定列右侧不再露空洞）；RTL 下 scrollLeft 取绝对值标准化；`setColumnWidth` 后列宽缓存即时失效；expand 列 colgroup 定宽与 sticky 偏移收敛为同一常量（40px）；列宽解析归一（兜底统一 100px）；容器尺寸变化（ResizeObserver）重算列窗口；占位格补 `aria-colspan` 且不入网格导航矩阵

- **`prefix` / `suffix` / `blur` 恢复 property 通道（input / input-number / statistic / countdown / tree-select / backdrop / mentions）**：这些属性名撞上 DOM 的只读访问器（`Element.prefix`）或方法（`HTMLElement.blur()`）。React 19 按 `key in el` 判定走 property 写入：`prefix` 撞只读 getter 会**抛错并崩掉整棵 React 树**，`blur`（backdrop）撞方法则**覆盖 `blur()` 方法且属性不落**（不崩但模糊失效）；`suffix` 无 DOM 对应（为对称与 property 通道一并处理），mentions 的 `prefix` 是 `trigger` 的遗留别名。现用 `Object.defineProperty` 在原型上遮蔽并映射到规范属性（`prefix-text` / `suffix-text` / `blur` / `trigger`），使它们在 React JSX / Vue 绑定 / HTML **全通道可用**（`prefix-text` / `suffix-text` 仍是规范名）；`blur` 被遮蔽后该元素的 `blur()` 方法被属性访问器取代（backdrop 无实际影响）。

## [2.5.7] - 2026-09-27

### 契约变更（升级前必读）

- **oas-sidebar 折叠态树形父项点击不再派发 `oas-select`**：折叠态嵌套父项点击（或悬停）现在打开 flyout 子菜单——此前点击会派发父项的 `oas-select`（父项不是可导航页面，属死交互的伪修复）。若你的宿主在折叠态依赖父项的 `oas-select` 做导航，请改为监听 flyout 内叶子项的 `oas-select`（事件契约不变，仅父项不再派发）。

### 特性

- **oas-divider 线型扩展**：`variant` 新增 `double-dashed`（双虚线）/ `double-dotted`（双点线）——复用 double 的「加高容器 + 双层」结构 × dashed/dotted 的 repeating-gradient 渐变（段长与单线版完全一致），层间间隙共用 `--oas-divider-double-gap`。仅水平布局生效（垂直方向线型为既有边界，含既有的 dashed/dotted/double）
- **浮层箭头形状 token 化（7 组件）**：tooltip / popover / popconfirm / dropdown / hover-card / tour / navigation-menu 的箭头新增 `--oas-<comp>-arrow-width` / `--oas-<comp>-arrow-height`（宽高独立——宽高比即三角的高与角度）、`--oas-<comp>-arrow-radius`（圆角）、`--oas-tooltip-arrow-align-offset` / `--oas-tour-arrow-align-offset`（`*-start/*-end` 对齐侧偏移）；tooltip 既有 `--oas-tooltip-arrow-size` 保留为回退别名；popover / popconfirm / dropdown 的 point-at-center 定位 clamp 改运行时读 token（形状与定位同一真源）；merge 独立 8px 几何不受影响
- **oas-swatch + oas-swatch-group（新组件，form 族）**：色板独立件——内联预设色快选/展示场景（不开 color-picker 面板）。色块件：color（预设名/任意色值）/size 五档/shape 三态（square/rounded/circle）/nothing（棋盘格底无色指示）/mixed（混色拼贴）/disabled/selected（选中环描边）/label（可访问名，i18n ×10）；选择组：单选 radiogroup / 多选 checkbox 语义（aria-checked 同步）+ value/multiple 受控 + oas-change + roving 键盘（方向键漫游 RTL 镜像 + Home/End + Enter/Space 选中）+ 空组/未命中值静默容错
- **oas-button compound 双行变体**：description 具名插槽副文本行——有内容时按钮切纵向双行布局（主行在上、副文本小号次要色在下）；高度自适应不锁尺寸档（与 wrap 同机制，副文本不溢框）；slotchange 动态增删跟随；loading/icon/href/disabled 既有契约全兼容；副文本自然进入可访问名
- **oas-sidebar 折叠态 × 树形子菜单不可达根治**：collapsed 下图标条内的树形父项改走 flyout 子菜单（主流侧栏惯例）——点击/hover 延迟开合 + 定位引擎锚定 inline-end（RTL 镜像）+ 碰撞避让 + Esc 关闭回焦/外部点击关闭/单开互斥 + 嵌套子树面板内内联展开；父项挂 aria-haspopup + aria-expanded，面板 role=menu / 子项 role=menuitem；折叠态 label 隐藏规则不再误伤 flyout 子项；打开期间页面滚动/缩放自动关闭（对齐浮层惯例）
- **浮层定位引擎零尺寸弹层不翻转**：popup 零尺寸（尚未布局/隐藏测量帧）时 fits 因 gap 恒 false 会误翻——RTL 下翻转把镜像抵消（sidebar flyout 实抓）；改为零尺寸跳过翻转；popconfirm/tooltip 两个依赖「零尺寸翻转」的既有测试桩扶正为真实尺寸
- **oas-tabs 标签级右键原生事件 `oas-tab-contextmenu`**（下游自建右键菜单通道）：右键标签（或聚焦标签按 Menu 键 / Shift+F10）派发可取消事件，`detail: { value, index, clientX, clientY, originalEvent }`；宿主 preventDefault 时内建菜单与浏览器默认菜单全抑止（capture 阶段阻断 manager 委托）；空白处右键不派发；键盘坐标取按钮中心；RTL 透传原生坐标；与 context-menu 属性无关恒派发
- **oas-tab-panel 新增 `title` 属性（悬停提示透传）**：透传 shadow tab 按钮为原生 hover tooltip——长标题截断时悬停看全文；ui-spec 原生全局属性吸收 pattern（tabs 读入缓存并从 panel 宿主移除，防 panel 内容区出现原生 tooltip）；宿主改写 title 按钮即时跟随更新并再次吸收；items JSON 通道 `title` 字段同效
- **能力缺口 P1 立项批（29 项增强）**：
  - **表单体系**：oas-form `disabled`（整表禁用，经 form-associated 通道并入不回写防自锁）/ `scroll-to-first-error`（校验失败聚焦首错字段并平滑滚动，reduced-motion 瞬跳）/ Rule.`validator`（自定义校验函数，property 通道，组合既有规则）/ `validate-trigger`（change 默认 / blur / input，规则级可覆盖）/ `initial-values`（初始值 JSON + property 双通道，reset 回初始值）/ 事件 `oas-values-change`（`detail: { name, value, values }` 全表快照）；oas-checkbox `true-value` / `false-value`（勾选映射值，对齐 switch；group 内不生效）；oas-select `label`（触发器 aria-label 命名）；oas-button 原生表单提交属性组（`html-type` submit/reset + `form`/`formaction`/`formmethod`/`formnovalidate`/`formtarget`——shadow 按钮经点击期临时代理 submitter 桥接原生激活行为，loading/disabled 不触发，href 模式静默无效）
  - **输入一致性**：oas-input `autofocus`（转发内层聚焦）/ `autocomplete` / `inputmode`（透传）/ `loading`（行尾 spinner + aria-busy 不禁用输入，优先于 clear 钮）；oas-input-number 事件组 `oas-focus` / `oas-blur` / `oas-input`
  - **弹层浮层**：oas-modal `z-index`（显式层级叠加 base，dialog 比 mask 高 1）；oas-drawer `height`（纵向抽屉高度，优先 width/size）+ 事件 `oas-cancel`（取消语义关闭 `detail: { source }`）；oas-auto-complete `variant` + `oas-focus`/`oas-blur`；oas-cascader `loading`（spinner + 面板加载占位）/ `field-names`（字段别名，对齐 tree-select）/ `oas-focus`/`oas-blur`
  - **数据导航**：oas-select `variant`（outlined/filled/borderless，对齐 input）；oas-table `show-header`（false 不渲染表头行，列配置仍对齐数据行）；oas-tabs `actions` 插槽（标签栏右侧操作区，滚动区外固定）；oas-tree 事件 `oas-expand` + 拖拽生命周期事件组（`oas-node-dragstart/dragover/dragleave/dragend`，drop 契约不变）；oas-calendar `range`（两段式范围选取 + 悬停预览 + 区间高亮，`detail: { start, end }`）；oas-carousel `draggable`（拖拽跟手 + 25%/速度阈值翻页否则回弹）；oas-menu `open-on-hover`（vertical/inline 父项 hover 150ms 延迟开 / 300ms 延迟收，点击路径不变）
- **能力缺口 P2 立项批（31 组/38 条长尾增强，约 70 个新 API）**：原生透传补齐（input `min`/`max`/`step`/`minlength`/`pattern`/`spellcheck`、textarea/combobox `autocomplete`、checkbox/tabs `tabindex`、avatar `srcset`、image `width`/`height`/`referrerpolicy`）+ 插槽开口（button `loading-icon`、calendar `header`、select `prefix`/`suffix`/`suffix-icon`/`clear-icon`、date-picker `prefix-icon`/`suffix-icon`、input `clear-icon`、cascader `option`/`suffix-icon`、tree-select `suffix-icon`、table `filter-icon`）+ 尺寸档位族（form 表级 `size` 全字段下发（core injectValue 通道 + formSizeCallback 动态重渲染）+ steps/timeline/tree/text/dropdown size）+ 表单长尾（form `colon`/`validate-messages`、form-item `help`/`status-icon`、radio-group `required`（升级为 form-associated）、slider `label`）+ 弹层长尾（drawer `no-mask`、affix `z-index`、auto-complete/cascader `placement`、date-picker `separator`/`default-time`、time-picker `hide-disabled-options`/`label`、dropdown `max-height`、tabs `actions` 之外补 `tabindex`）+ 数据组件增强（table `table-layout`/`hover`/`indent-size`/`row-expandable`/`max-height`/`oas-cell-click`/`oas-row-dblclick`、tree `block-node`/`selectable`、list `hoverable`、card `disabled`/`orientation`、descriptions `items` 数据通道、grid 双轴 gap/`collapsed-rows`/item `flex`/`push`/`pull`、transfer `pagination`/`oas-scroll`、splitter `disabled`、sider `width`、badge `shape`、carousel `trigger`、menu `disabled`/`selectable`/`persistent`、select `input-value`/`show-arrow`/`autofocus`/`default-active-first-option`/`loading-text`/`reserve-keyword`/`auto-width`/`hint`/`oas-create`、tree-select `input-value`/`label-in-value`、input-number `autofocus`/`decimal-separator`/`variant`/`align`、upload `oas-progress`）——语义覆盖为准，命名一律走本库 kebab-case / `oas-*` 惯例

- **能力缺口 D 类立项批（27 条）**：新组件**oas-highlight**（文本命中高亮：多词/JSON 关键词 + 大小写/整词/重音三开关 + mark 命中渲染 + oas-count 事件 + SSR 直出）；oas-code 行高亮/行聚焦/diff/max-rows 折叠；oas-icon iconfont-url 远程加载 + registerIconAlias；oas-auto-complete/oas-cascader virtual 虚拟滚动；oas-date-picker/oas-time-picker timezone 时区锚点；oas-input mask 输入掩码（跳字面量/粘贴过滤/退格停字面量/mask-raw 原始序列提交）；oas-select hide-selected；oas-popover same-width；oas-table exportable 导出（CSV/Excel）/grid-navigation 键盘网格导航/row-draggable 行拖拽排序；oas-form 嵌套 name 路径 + **oas-form-list 动态字段组**（min/max/disabled + 自动索引化 + 主表联动校验提交）；oas-menu searchable 过滤 + 菜单项 shortcut 标注；oas-tree check-all 三态全选；oas-list sortable 行拖拽；oas-carousel thumbs 缩略图指示器；oas-splitter snap 吸附档位；oas-progress vertical；oas-masonry sequential；oas-modal maximizable（最大化等同 fullscreen 语义 + oas-maximize）；oas-calendar calendar-system 非公历历法（Intl 透传）+ months 多面板；oas-color-picker recent 最近使用色；oas-slider 多滑块泛化（N 元数组 → N 把手，range 为 N=2 特例）；oas-marquee max-loops 限定循环 + oas-finish + RTL 镜像复核；oas-upload crop 图片裁剪（内建对话框：比例锁定 + 缩放 + canvas 离屏导出 + oas-crop）。 chart 雷达图按「chart 不深挖」既定决定不立项

### 变更

- **oas-stepper / oas-stepper-panel 进 DSD 白名单**（v2.3.2 遗留「后续批次」补位）：whitelist 129 tag、快照直出（steps JSON 标题 + current 联动面板 hidden 同步）+ 真水合（upgrade 后 style 同对象、指纹清理）+ 升级后点击步骤头切面板 e2e 固化；docs ssr.md 白名单清单同步
- **RTL 全量视觉审计（117 组件页 sweep + 识图 triage）**：新增 `scripts/e2e/rtl-audit.mjs`——LTR/RTL 双跑几何检查取差集（横向溢出/demo 越界）、整页截图产出供识图复核；`dir=rtl` 于文档解析期注入（真实 RTL 应用形态），文档站壳层中性化排除站点自身噪声。几何层 117/117 全净；识图 triage 候选经 DOM/几何量测逐项定责后修复 5 处：
  - **oas-pagination RTL 箭头镜像**：页码序由 flex 随 dir 自动右→左，但 `‹«›»` glyph 不自翻、指向背离目标页；新增 `data-rtl` 钩子 + 方向箭头钮 `scaleX(-1)`（`prev-icon`/`next-icon` 自定义图标一并镜像）
  - **oas-scroll-area RTL 横向 thumb 锚定**：原 `|scrollLeft|/max` 映射静止态贴左缘（呈「已滚到底」观感）且拖拽逆指针；翻正为书写起点锚定（静止贴右缘）+ 拖拽与指针同向
  - **oas-theme-editor 色值 LTR 隔离**：hex/颜色函数/token 名是 LTR token，RTL 宿主下被 bidi 重排（`#d97706` 显成 `d97706#`、`color-mix(...)` 逗号乱序）；色值输入框/只读值/token 名标签固定 LTR
  - **oas-upload `template[slot="trigger"]` 克隆通道**：native slot 对 template 元素不生效（inert），自绘触发 demo 双向整块空白；补克隆通道（slot 隐藏 + `.trigger-tpl` 渲染，zone 点击仍打开文件选择）
  - **oas-typography `actions-position="start"` 失效修复**：`order: 0` 与文本缺省 order 平局被 DOM 序裁决，start 从未生效（LTR/RTL 双坏，RTL 审计对比 start/end 两组无差异实抓）；改 `order: -1` 严格前置
- **oas-qrcode 形状化渲染体积优化（rounded / dots）**：数据区由逐模块 `<use href="#oas-qr-mod">` 改为「合并路径 + 1×1 `userSpaceOnUse` pattern 网格平铺原型」——渲染几何与逐模块绘制逐像素等价（visual 基线零漂移），产物体积回落 square 量级（145×145 码实测约 88.3 KB，旧方案约 323.8 KB，约 1/3.7；与 square 合并路径仅差 +157 B）
- **oas-qrcode 渐变 × 形状化修复**：`gradient` 与 `dot-shape=rounded/dots` 同用时，`objectBoundingBox` 渐变会在 pattern 内容里逐模块解析（每个码点各自套全渐变）→ 转为 `gradientUnits="userSpaceOnUse"` 映射进模块区域，渐变跨整码连续；square 缺省形状渲染零变化
- **RTL 交互态轮（20 浮层组件真 RTL 打开态 sweep）**：面板全部在视口内、方向镜像正确；实抓修复 **oas-time-picker** 弹层内容撑宽后 end 对齐右溢 27px（打开瞬间 spinner 列未撑开按旧宽算 left——挂 ResizeObserver + 一帧后复位重定位，LTR 右缘场景同病）
- **文档站 code 元素 bidi 方向隔离**：`.vp-doc code` 加 `direction: ltr; unicode-bidi: isolate`——code token 自成 LTR 隔离区（RTL 下 CSS 变量名/函数括号不再乱序，LTR 零观感变化）
- **vitest 关闭隔离尝试回退**：`poolOptions` 在 Vitest 4 已移除（曾误设 `poolOptions.forks.isolate=false`——死配置）；改顶层 `isolate: false` 真关后跨文件模块状态共享击穿 18 条用例（capability 注册表 / vi.mock 泄漏 / 计时态），不值得为 ~15% wall 逐个扶正——已回退默认逐文件隔离，engineering.md 立档前提
- **oas-carousel 拖拽默认行为调整**：PC（fine pointer）默认关闭拖拽切换（此前恒可拖），触摸设备（coarse）默认开；`draggable` 属性显式开 / `"false"` 显式关——PC 上依赖拖拽手感的宿主请显式加 `draggable`
- **oas-select searchable 选中后默认清空搜索词**（对齐 tree-select 既有契约；保留关键词请显式 `reserve-keyword`）
- **oas-date-picker datetimerange 缺省端点时刻**：值缺时间部分/空值时终点默认补 `23:59:59`（原 `00:00:00`；`default-time` 属性可显式控制两端）
- **oas-radio-group 升级为 form-associated**（P2 required 落地附带）：有 `name` 时组值参与原生 FormData 收集 / `form.reset()` / fieldset 禁用链——向后兼容（无 name 不提交），但依赖「组从不进 FormData」的宿主需留意
- **oas-steps medium 档基准字号 13px→14px**（对齐 stepper 同构密度，其余档不变）

### 修复

- **oas-modal `no-mask` 的 `aria-modal` 语义修正**：非模态（页面可交互）时硬编码 `aria-modal="true"` 会向读屏谎报模态——改为动态（no-mask → false；对齐 dialog.show() 语义与 drawer 的既有修复一致）
- **oas-context-menu `kind="checkbox"` 勾选项链路断裂**（新增 kind demo 时浏览器实抓）：宿主 `value` 从不下传给内层 menu（初始勾选态永不回显）、勾选切换不写回宿主（勾选态丢失）、勾选即关菜单（违反「勾选切换不收起」惯例）——补齐 value 下传 + 勾选写回 + checkbox 切换不收起，转发 detail 带 `checked`；存量「宿主不写回 value」测试锁的正是缺陷行为，已扶正
- **oas-input 未提交输入被无关 update 抹掉**：typing（未提交）期间任何属性变化触发的 update() 都会从 value 属性回写内层 input——用户正在输入的文本被旧属性值覆盖（loading 远程校验主场景实抓：校验请求发出 loading 开、响应回来 loading 关，期间输入全丢；status/size 等切换同病）。改为「value 属性实际变化才回写」（未提交输入保护），受控写回路径不变；单测 + e2e 固化
- **`[hidden]` 兜底全量收口（79 文件/66 组件实证）**：`:host { display }` 是 shadow 作者样式，来源压过 UA `[hidden]` 规则——凡 :host 设 display 而缺 `:host([hidden])` 兜底的组件，宿主写 `hidden` 仍可见。CDN 全量实测 163 组件中 66 个失效（含 button/icon/tag/input/select 等高频件；2.5.6 曾按报障收口 8 处，系症状驱动的局部收口）；本次全量补齐同类规则，另修 oas-grid 内联 `display` 压过兜底、oas-anchor-target（单文件多组件漏网）两处边角。新增 style-conventions 源码级守卫（逐样式字面量粒度，防新组件再漏）+ 实测 sweep 复验归零

## [2.5.6] - 2026-09-23

### 特性

- **oas-qrcode 美化维度**：新增 `dot-shape`（square 默认 / rounded / dots）、`corner-shape`（square 默认 / rounded）、`gradient` + `gradient-angle`（2–3 色 JSON，CSS 约定角度，生效时覆盖 `color`）、`icon-hide-dots`（中心 logo 覆盖区码点挖空）。渲染拆纯函数层 `shapes.ts` 并与离屏下载共用同一核心（顺带修复 `download()` 调用已移除的旧渲染器，运行即抛 `matrixToPath is not defined`）；square 沿用 run-length 合并单 path，rounded/dots 走 defs 几何原型 + `<use>`；默认配置下 `dataPath + finderPath(square)` 覆盖集合与旧 `matrixToPath` 逐模块等价（可扫性不退化，区域级断言兜底）
- **表单类组件 form-associated（原生表单集成，15 组件）**：core 新增 `OASFormElement` 基类（`static formAssociated = true` + `attachInternals`，不支持环境静默降级）——`<label for>` 原生关联（label 点击转焦点到 shadow 内真实控件；勾选族对齐原生「激活控件」切换+聚焦；upload 激活文件选择器）+ 原生 FormData 收集（文本族当前文本 / 勾选族勾才提交 / 多选同名多条 / date·time 范围 `name-start`+`name-end` / upload File）+ `form.reset()` 回初始值（不派发事件）+ `fieldset[disabled]` 联动（不回写 `disabled` 属性防自锁，经 `injectDisabled` 通道并入）+ `required` 原生校验链（valueMissing，i18n `form.valueMissing` ×10 语言包，`:valid`/`:invalid` 伪类）+ 外部 label 命名转发（label 文本复制为内层 `aria-label`）。落地：input / textarea / input-number / checkbox / radio / switch / select / combobox / auto-complete / tree-select / mentions / date-picker / time-picker / upload，与 `oas-form` 自研 `collectFields` 并行可用
- **oas-sidebar 抽屉开合方法公开**：`openDrawer()` / `closeDrawer()`（原 private）——编程控制移动端抽屉，等价于点击内置触发钮/遮罩/Esc；幂等、桌面态自动回收、写入 `drawer-open` 受控属性

### 契约变更（升级前必读）

本批含三类**非 JS API** 的对外契约变更（属性/事件签名未变），升级前请核对：

- **ARIA 语义**：`oas-card` / `oas-list-item` 不再挂缺省交互角色（`role=button/checkbox`）——可点/可选卡与可点行内常嵌操作控件，缺省角色会把它们裹进交互元素（`nested-interactive`，屏幕阅读器丢失内部控件可读性）。需要行级/卡级交互语义时，由宿主显式挂 `role`（组件不覆盖宿主显式角色）并按需自行同步 `aria-checked`；`oas-editable` 只读展示态由 `role=button` 改为 `role=textbox` + `aria-readonly`；`oas-radio` 只读由 `aria-readonly` 改为 `aria-disabled`（radio 不支持前者）。
- **token 语义**：语义色/预设色的 `-text` 变体（如 `--oas-preset-red-text`）现在同时承担「文字色」与「实底底色」（tag、badge、avatar、toggle 的实心与选中态）——只覆写 `--oas-preset-*` / `--oas-color-*` 本色的换肤不再影响这些组件的实底与文字，请改为覆写对应 `-text` 变体。另新增 `--oas-color-primary-text`（primary 的文字安全档，值与 `-active` 相同，交互态仍用 `-active`）；自定义 hex 色的文字安全档改为随主题方向的混合（内部 token `--oas-deep-mix` / `--oas-deep-sink`）。
- **Shadow DOM 结构**：`oas-splitter` 的分隔条外层新增 `.sep` 包裹层（折叠按钮与 separator 同级，消除交互嵌套），`[part="splitter"]` 的宽度语义由 `.sep` 承接；`oas-progress` 内嵌文本（`::part(inside)`）的父节点由 `.track` 变为 `.bar`（文本只压在已填充段内，填充过窄时自动隐藏）。依赖这些结构的宿主 CSS / `::part` 选择器需相应调整。

### 无障碍

- **感知对比度门禁（零容忍，light + dark 双主题）**：117 页 × light/dark 双主题，共 2.4 万+ 文本节点（单主题约 1.2 万），逐节点取 axe 解析出的文字/背景实测色，用自实现的感知对比度公式打分——**`<60` 一个节点都不允许**（`<45`/`<30` 同为零）；禁用态文字（含 opacity 淡化合成档）按 WCAG 豁免并在门禁单列计数；门禁自带「注入低对比文本必须被捕获」自检与「color-contrast 不得进页面级豁免」防绕过守卫
- **存量对比度债务全量清偿**（实测 `<60` 由 655 → 0，暗色另有 327 → 0）：浅底文字统一改用主题 `-text` 文字安全档（亮/暗主题各自定义，替换「基色掺黑」启发式——后者在暗色下会反向压暗）；实底浅色（预设色 tag / badge / avatar / toggle 选中态、code inline solid）改用 `-text` 档作底；自定义色（hex）的「文字安全档」改为 theme-aware 混合（新内部 token `--oas-deep-mix` / `--oas-deep-sink`：亮色掺近黑、暗色掺近白），并同步把 button/popconfirm 等残留的 `color-mix(… %, black)` 实底派生改为掺 `--oas-color-text-primary`
- **暗色调色板与被测面修正**：暗色次级文字提亮（`#b8b8c0 → #c6c6ce`）、预设蓝 `-text` 提亮、docs 站内联 `<code>` 与引用块暗色配色（原 Vitepress 默认色在暗底上贴线/不达标）、grid demo 暗色梯度重排
- **预设 `-text` 安全档改为规则推导（OKLCH 亮度阶梯 + 多约束 + 守卫锁死）**：替代逐值手调（手调曾拆东补西——gold 改值躲 gold↔orange 撞色却让 gold↔lime 从 61 缩到 49.7）。真源 `packages/theme/oklab.ts`（自写 sRGB↔OKLCH，零新依赖）：锁色相 ≤12° 只在 L 取档；双底对比度 ≥65；相邻组（gold↔orange 等四对）ΔE ≥8；任一 `-text` 在 elevated 底上 ≥60 硬闸；冲突退让只在更安全方向取样。light 改 2 值（green/geekblue 加深）、dark 改 7 值（orange/gold/lime/green/cyan/blue/geekblue 提亮）；style-conventions 守卫锁死 + 对比度公式收敛单一真源（a11y.spec 改从 theme/oklab 导入）（对齐亮色「浅底深字 / 实底浅字」两段式）、label/link/code 三个 demo 的写死 hex 改用 token（写死 hex 数学上无法两主题同时达标）
- 覆盖面：tag / badge / avatar / toggle-group / toggle-button / breadcrumb / message / switch / list 选中行描述 / tree / transfer / checkbox / steps / rate / log / code / typography / popconfirm / theme-editor / alert / button / anchor / sidebar / menu，以及 grid、container、flex 三个 demo 的自绘配色（含 demo 引用不存在 token `--oas-color-primary-text` 的真 bug）
- **axe 比值法（WCAG 2.x AA 合规参照）改走 ratchet 基线**：存量违规只许降不许升、逐批清偿，与感知门禁并行看守（合规线与体验线分开盯）

### 修复

- **可点 / 可选容器不再挂缺省交互角色**（card、list）：可点卡与可点行内常嵌操作控件，缺省 `role=button/checkbox` 会把内部控件裹进交互元素（axe nested-interactive，读屏丢失内部控件可读性）；宿主显式角色（多卡组 `role="radio"`）仍同步 `aria-checked`，原有用法零变化。**此为有意的设计取舍而非回归**：组件缺省不再向读屏宣告 button/checkbox 角色，需要选择语义时由宿主显式挂 `role`（组件叠加 `aria-checked` 同步）
- **list 可点行与行内控件双触发**：点行内开关、按钮不再同时触发整行 `oas-click`（补 composedPath 内部交互排除，键盘路径同步生效）
- **qrcode 图形语义归位**：`role="img"` + `aria-label` 从容器挪到 `<svg>` 自身，解除与容器内刷新按钮的交互嵌套
- **splitter 折叠按钮移出 separator**：按钮与分隔条同级挂在新增 `.sep` 容器、索引由 `data-splitter-index` 携带，消除交互嵌套；折叠面板禁用滚动（0 尺寸滚动区既不可用又触发 scrollable-region-focusable）
- **progress 内嵌百分比文字**：由横跨「填充 + 轨道」改为只压在已填充段（填充过窄时整段隐藏）——原实现白字压浅色轨道，实测感知分 0
- **oas-marquee 循环接缝顿挫三连修**：克隆份与源份渲染宽不等（每轮回跳一个空格宽）；相位跳变；克隆份改走 light DOM（继承页面样式）+ 份数口径修正 + reverse 切换相位连续
- **`[hidden]` 兜底收口（8 处）**：作者级 `display` 声明压过 UA `[hidden]` 规则的同类缺陷，全库清查补齐
- **真机视觉复核 7 处修复**（含 2 处存量缺陷）+ oas-masonry items getter 契约修复
- **oas-input addon 槽放自包含控件时改贴合形态**：修复 append 槽放 `oas-button` 时按钮左右各 12px 灰带、四角 6px 未与外框合并（双层圆角嵌套）、托盘与输入框上下 1px 台阶——根因是 `.addon` 无条件 padding（本为文本 addon 留位）且未向被分发按钮注入圆角合并协议；识别自包含控件（oas-button / oas-button-group / oas-compact）打内部标记，仅标记存在时归零 padding、去自身底/边、按尺寸档对齐控件高度、-1px 压边成单线并注入 `--oas-button-group-radius`

### 工程

- **API 工具链**：反向缺口治理（跨目录基类扫描 + `@apiProperty` 通道 + 双向 0 门禁）；API 语料进 pre-commit；docs 双语镜像守卫；qa-regression 覆盖回填 8 组件
- **ui-spec 新增「命令式开合 API 约定」**（抽屉/浮层类公开方法的统一形状，sidebar 为首个落地件）

### 文档

- form 页新增「原生表单集成」集中 demo（label for + FormData + reset + 15 组件支持清单，中英双版）；12 组件补 required 演示块
- qrcode 文档补形状/渐变两节 demo（中英双版）；`error-correction` 说明修正（四级均已实现，非仅 L 级）

### 测试

- tooltip 三个 hover 跟随用例改「关动画 + 等 DOM 静止 + 轮询断言」，消除并行下的时序抖动

## [2.5.5] - 2026-09-17

### 修复

- **oas-select 触发器 chevron 图标被写坏（自 v2.5.1 起带病发布）**：内联 chevron 的 path 存在写字笔误——标准 V 形（`M4 6 L8 10 L12 6`）后多出一段回折线 `L4 12`，图标渲染成乱纹（实测路径几何长度 21.31 vs 规范 V 形 11.31）。修复 path，并**新增源码级守卫**：`style-conventions.test.ts` 扫描全部组件内 `class=chevron` 的 path 必须与 `@oas-ui/icons` 的 `chevron-down` 一致（含检测器自检 + RED/GREEN 实证），堵住「visual.spec 只截图不做基线比对」导致的漏检路径
- **oas-button-group `pill` 胶囊端整形**：端部改由组容器承担（`radius-full` + `overflow: clip`，端弧半径按容器较短边夹紧）——横向 / 纵向宽钮 / 纵向窄高钮都得到真正的半圆胶囊端（原逐按钮各自圆角在「端边 == 短边」时只圆到 1/4，退化成圆角矩形 / 半椭圆）；纵向胶囊端钮外侧内边距收口为 `space-4`（内侧与左右维持 `space-2`），消除「文字钻进弧形端」的观感
- **文档站语言适配两处回环**：①首访适配脚本与 theme 的 lang watcher 互踢——zh 浏览器整页打开 `/en/` 深链会无限整页跳转（dev 实测 4s 内 40+ 次 load），改为只在用户「实际切换」时持久化偏好，首屏落地只同步 i18n、不写偏好槽；②`/en/` 前缀改为**显式语言指定**、整页打开一律保持英文，不再按浏览器语言回弹（优先级：显式路径 > 偏好 > 浏览器探测），`/en/` 页不再产生任何整页跳转

### 文档

- **radio / checkbox 自定义指示器示例重做**（修 dev 下选中态图标空白、跨引擎看不清选中态）：内联 `<template slot="checked-icon">` 的**内容**在 vitepress dev 下被 Vue 编译管线吞空（template 元素尚在、innerHTML 为空，生产构建正常——此前只在 preview 验证故漏掉），示例改用组件的**直接元素**通道 `<svg slot="checked-icon">`；把写进 SVG 表现属性的 `var()`（跨引擎脆弱，部分引擎回落黑色）改为 `currentColor` + `::part(indicator-checked)` 上色；弃用 `mask` 剪影方案（mask 重置在部分引擎不生效会整块空白）；radio 两态自定义示例改为同形星标（未选灰 → 选中主色）并补「自定义指示器是**项级开关**，组内统一样式需每项都带插槽」的说明
- README（根中英 + `@oas-ui/ui` 中英）补官方示例模板站链接（多套可直接复用的中后台场景）

### 优化

- **`perf:size` / `perf:bench` 默认只测不写**：两者原先每次运行都用当前环境实测值改写入库的 `docs/perf-baseline.json`（本地跑一次就脏一个 tracked 文件，gzip 字节跨 zlib / 平台存在差异），改为默认只测量并打印结果，更新基线需显式加 `--update-baseline`；engineering.md §4 同步

## [2.5.4] - 2026-09-16

### 特性

- **oas-app-bar（新组件，应用栏）**：页面/工具区顶部的应用栏布局条——标题（属性/slot 富内容双通道）+ leading 汉堡钮（`oas-menu-toggle`）+ `slot="actions"` 操作区 + 超宽 overflow「···」收纳（RO 驱动、镜像回派）+ `hide-on-scroll` 滚动折叠 + `slot="extended"` 扩展区（滚动收起）+ `position="static|absolute|fixed|floating"` 四形态 + `elevated` 滚动投影；RTL 逻辑属性 + coarse 触控 44px；role=banner + aria 全同步；SSR/DSD 双路径。i18n 新增 `appBar.*` 4 键（10 语言包齐全）
- **oas-float-button 家族扩展**：`mode="single|group|menu"` 三模式（分组 slot 子钮带 label 气泡与角标、菜单模式 actions JSON 弹出选择并派发 `oas-select`）；受控 `expanded` + `oas-expand-change`；`trigger="click|hover|manual"`；`expand-direction` 四向（RTL 横向镜像）；子钮/主钮链接化（href/target）；徽标状态点与数字 99+ 封顶；Esc/外点收起回焦、reduced-motion 降级
- **oas-editable 原地编辑**：展示态与编辑态同尺寸原地切换——无缝输入框（透明底、聚焦显形）+ 镜像宽度自适应（输入框随内容宽度，不跳版）；展示态富内容模板支持迟到填充（`content` 变更观察）
- **RTL 第二批（方向键镜像 + 面板逻辑化收口）**：6 组件水平方向键 RTL 换向（carousel 双键盘域 / stepper / bottom-navigation / toolbar-toggle / image 图集翻页 / tree 展开收起键）+ carousel 轨道位移取反与 prev/next 箭头逻辑属性镜像 + tree 收起箭头 `data-rtl` 镜像 + scroll-area 方向判定收敛 `shared/direction` 单源（废弃私有实现；语义变化：config-provider 注入现优先于最近祖先显式 `dir`，与全库一致）+ 浮层面板残留物理 CSS 逻辑属性改造（select / auto-complete / combobox / mentions / cascader / tree-select / date-picker / time-picker / tour / dropdown split 接缝与圆角 / menu 间距缩进 / table 表头与过滤面板 / slider / collapse-item / theme-editor）+ 约定守卫：全库物理方向 CSS 白名单化，白名单（placement 基向箭头绘制、物理命名 API、内容 LTR 锁定、成对对称）之外新增一律红灯
- **API 规范统一**：**size 档位跨词表别名互认**（`shared/size` 单源——五档全称/缩写在任何组件等价接受，别名不告警，内部规范化输出不变；button/tag/badge/stepper/pagination/float-button 首批接入）+ **事件同名归一**（drawer/modal 关闭动画完成增派规范名 `oas-after-close` 对齐 after-* 家族、upload 超限增派 `oas-exceed-limit` 对齐 checkbox-group/select/toggle-group——旧名 `oas-closed`/`oas-exceed` 保留为兼容别名双发，API 表标注【兼容别名】；ok（对话框）/confirm（选择器）分工写入 ui-spec）+ **阴影三档 token**（`--oas-shadow-sm/md/lg`，light/dark 双变体；28 处裸海拔阴影迁移 + 收口批次 21 处浮层 `color-mix` overlay 迁移，方向性投影/inset/形状描边豁免并写入 ui-spec §1.1）
- **感知质量收口**：CSS 变量引用守卫（无 fallback 且全库无定义 → 红灯）+ 7 处存量裸 token 补 fallback（table 2xs/weight-medium、message ease-in、notification radius-rounded、tour text-tertiary/fill/base）；a11y 审计改为自动收集全部组件页（原手选 26 页），存量违规建台账

### 修复

- **oas-carousel 卡片模式 RTL P0×2**：卡宽取反符号错误致 RTL 下当前卡偏移、拖拽 delta 未随方向取反致 RTL 拖拽方向相反（含松手阈值镜像）
- **oas-float-button 展开焦点管理**：`syncExpanded` 抢占宿主焦点、选择后不回焦、节点重建丢焦三处修复；补 DSD/水合测试
- **oas-editable 两处模型缺失**：展示态 `[hidden]` 规则缺失致编辑框与文本并排（非原地）；展示态自定义模板迟到填充不渲染（Vue 先渲染空模板）
- **oas-stepper 横向连接线 RTL 镜像缺失**（视觉复核实抓）：连接线用物理 `left:50%; width:100%` 单向延伸且无镜像——RTL 下绿/蓝线段画到上一步、第一步骤多出悬空线到容器边缘、末步骤缺线；改 `inset-inline-start` 随书写方向自动镜像（`oas-steps` 同类线已有 data-rtl 镜像块，仅 stepper 漏网）
- **oas-table 死 token**：`--oas-color-primary-soft`/`--oas-color-danger-soft`/`--oas-shadow-md` 三处引用改为主题化 `color-mix` 回退（原为未定义变量，被 token 守卫判红）
- **oas-slider 纵向拇指 hover 放大从未生效**（死选择器）+ hover 能力守卫补位
- **oas-toggle-group 纵向贴合首项右上角为直角**
- **oas-snackbar 阴影入 token**；抽屉/对话框打开侧事件对称（补 `oas-after-open`）
- **core translator 广播隔离**：locale 切换通知循环中单个监听者（组件文案刷新回调）抛错不再阻断其余监听者——修复前一个组件刷新异常会让全库 locale 切换失效
- **oas-speed-dial 展开自动聚焦失效（键盘可达性）**：`.actions` 的 visibility 在过渡列表中离散翻转（过渡期末端才生效），`syncOpen` 展开后立即 `focus()` 落在不可见元素上静默失败，真实浏览器中焦点留在主钮——展开向 visibility 改为立即翻转（无过渡），收起向保留延迟（淡出完成后再隐藏），两侧动画语义不变；回归断言收紧为「焦点必须落在首个子动作」
- **oas-float-button `trigger="manual"` 完全受控语义**：外点与 Esc 不再自动收起（收起由宿主 `expanded` 属性全权驱动），修复受控 demo 切换钮与文档级捕获监听打架；demo 宿主补定位上下文（展开层锚定主钮）+ 回归固化「展开层相对主钮偏移」断言
- **SSR/DSD 逃生口用例 flake 根治**：JS 冒泡派发 + shadowRoot 查询；SSR 白名单补 `oas-app-bar` 与 DSD 验收 fixture，白名单文档对齐源码

### 文档

- **API 表工具链补全（面板出口自动化）**：CSS 变量出口收割进 `docs/api-manifest` → API 表新增「CSS 变量」组（平衡括号扫描不漏变量、源码声明值兜底、组件作用域 theme token 放行、同前缀数字出口折叠为 `{1..N}`）；插槽收割补 light-DOM 标记式（`[slot="x"]`）与代码式（`getAttribute('slot')`）读取，去重归一形式、排除内部保留标记与内部管线插槽
- **全库 API 段统一版式**：所有组件页统一为 `### oas-xxx` + `#### 属性/事件/插槽/CSS 变量`（单/多标签同一生成路径）；CSS 变量表按需增列「说明」；补齐 68+ 条插槽说明与关键组件变量说明（spin/steps/sidebar/notification/tag 等），旧手写重复段由生成器认领消除
- **英文 demo 页缺块补齐**（6 组件）中英块数全对齐；`ssr` 边界说明、bottom-sheet 文档页与侧边栏/总览接线

### 优化

- perf 预算重定档（cdn/全量入口天花板、table/theme 分量重定；闭包测量只计静态导入，动态 `import()` 不计初始负载）
- `pnpm release:check` 版本一致性硬校验脚本 + pre-push 钩子（tag 指向版本不一致拒推）

## [2.5.3] - 2026-09-14

### 特性

- **RTL 逻辑方向化（全组件批次）**：在 v2.5.2 方向解析基建上全量铺开——浮层定位接线补全（avatar-group / table / popconfirm / popover / tooltip / color-picker / cascader / dropdown / tour 统一传 `direction`，RTL 下主轴与对齐自动镜像）；hover-card 自研定位接镜像；menu 级联子菜单逻辑 inset + 翻转判定接 isRtl；全库物理方向 CSS 逻辑属性改造（input/transfer/menubar/navigation-menu/table/timeline/code 等）；方向敏感行为镜像（switch knob / slider 滑选 / rate 半星 / segmented·toggle-group·radio-group·dynamic-tags·tabs·toolbar·navigation-menu 方向键 / steps 序号与 arrow 形态 / sidebar 折叠与拖拽 / splitter 拖拽 delta / page-header 返回箭头）；代码块与数学公式内容保持 LTR 不镜像；显式物理 API（badge corner、float-button 位置、drawer/timeline/sidebar side 等）保留；`dir` 属性观察触发重判定（运行时切方向即时生效，`dir` 为全局约定属性不进 API 表）

### 修复

- ellipsis 3 处断言对齐 i18n「开箱即用」默认翻译行为（方向接线使 i18n 模块进入其模块图后，t() 返回 zh-CN 译文而非裸 key——既定设计，非行为回归）

## [2.5.2] - 2026-09-13

### 特性

- **国际化扩充（多语言 + 按需加载 + RTL 公共机制）**：内置语言包由 2 种扩到 10 种——`zh-CN`（默认）/ `en` / `ja` / `ko` / `de` / `fr` / `es` / `pt` / `ru` / `ar`（RTL），每包 key 全集与 `zh-CN` 一致（completeness 测试兜底）；主入口仅带 `zh-CN`，其余为 tree-shakable 子路径并提供 `loadLocale(name)` 动态 `import()` 按需加载（独立 chunk，调用时才下载）；`Locale.dir` + `getDirection()` + `resolveDirection()` + `computePosition(direction)` 组成 RTL 公共机制（select / combobox / auto-complete / tree-select / date-picker / time-picker / mentions 的 start/end 对齐镜像）；`getWeekStart` 由写死改为 locale 感知（查表 + `Intl.Locale` 回退）。日期/数字沿用原生 `Intl`，新增语言无需额外翻译

## [2.5.1] - 2026-09-13

### 特性

- **oas-bottom-sheet（新组件，移动端底部抽屉承载件）**：底部升起面板 + drag handle 下滑超阈值关闭 + backdrop 点击关闭 + Esc 关闭 + safe-area-inset-bottom 刘海屏手势区 + 焦点陷阱；`max-height`（默认 85vh）/ `open` 受控 / `oas-close`（detail `{ reason: drag | backdrop | esc }`）；`passive` 被动透传模式供浮层组件 PC 形态结构占位（SSR/客户端结构严格一致）
- **浮层组件移动形态（bottom-sheet 底部抽屉承载）**：select / date-picker / cascader / tree-select / time-picker / combobox 在触屏（coarse pointer）或窄视口（<768px）自动把下拉切换为底部抽屉承载，PC 形态不变；各面板适配（双月滚动/多级横滑/搜索+树/时间列/列表滚动；date-picker 单月面板水平居中 + 触摸友好宽度、范围双月堆叠成单列纵向滚动）
- **触摸目标 ≥44px**：新 token `--oas-touch-target-min`（默认 44px），`@media (pointer: coarse)` 下浮层 option/item 最小高度抬升，桌面（fine pointer）不受影响
- **触屏 hover 降级**：tooltip / hover-card / popover / dropdown 在 coarse pointer 下 hover 触发自动降级为点按切换（外点关闭；长按打开 800ms 内抬手跳过防误关），PC 的 hover 行为不变
- **switch 块级整行热区**：块级拉伸（如竖向 flex 容器）时宿主整行可点，对齐移动端设置项整行点击语义
- **浮层视口适配**：新增共享 `getViewport()`——浮层碰撞边界优先 `visualViewport`（软键盘/浏览器工具栏/捏合缩放时用户真正能看到的区域），回退 `innerWidth/innerHeight`；全部浮层组件统一消费
- **移动端硬伤 + 高频缺口收口（第二批）**：upload picture-card 触屏操作可达（coarse 常显 + 44px 热区）；transfer 窄屏纵向堆叠 + 按钮式排序；stepper 窄屏横向溢出滚动；tag 关闭×/整签、button 本体触控目标 ≥44px；date-picker 日格/time-picker 列/combobox 选项/calendar 日格/command 选项/pagination/anchor/breadcrumb/toolbar/tour/tree 展开钮/carousel 箭头圆点/table 小钮触控目标抬升；message/notification/toast/popconfirm 横幅窄屏 vw 宽度保护 + notification peek 栈触屏 tap 展开；popconfirm trigger=hover 触屏降级 tap；transfer/dynamic-tags/table 拖拽改按钮式（触屏替代 HTML5 DnD）；navigation-menu 顶级 bar 溢出「···」收纳；image/image-group 预览 pinch 双指缩放；table 过滤面板走共享 floating 引擎视口夹取
- **bottom-navigation `pill` 胶囊形态**：悬浮胶囊导航——tablist 全圆角（`--oas-radius-full`）+ 悬浮边框 + 投影 + 窄屏自动收窄，fixed 悬浮加底部留白；内缩/投影走 `--oas-bottom-navigation-pill-inset` / `--oas-bottom-navigation-pill-shadow` 变量开口，dark 自动 token；默认关闭，与 fixed / hide-on-scroll / safe-area / layout / show-label / shift 全兼容；受控 value + roving 键盘 + aria-selected

### 修复

- **浮层组件移动/PC 形态切换不重判定（须强刷）**：select / date-picker / cascader / tree-select / time-picker / combobox 的移动形态此前只在 `update()`/打开时判定一次，窗口缩放、横竖屏、设备仿真切换 PC↔mobile 后形态冻结、要强刷才对。新增共享 `watchMobileSheetMode()`（订阅 `pointer:coarse` + `max-width` 越界才触发）→ 形态一变即重判定，展开态同步重排承载方式（底部抽屉 ↔ fixed 锚定）
- **移动端专项视觉复核实抓修复**：calendar 触屏日格 `min-width` 撑破 7 列致周日列被裁（收窄为只抬高度）；upload picture-card 删除× dark 对比度不足（徽标底色/字色成对 token）；docs 演示块按钮行不换行撑宽布局视口致右锚定 notification/toast 窄屏出屏（docs 侧 flex-wrap + 窄屏 overflow-x:clip）；image 预览工具栏窄屏竖排分行（nowrap + 横向滚动收纳）
- **tree `parseIdList` 数字 key 静默丢弃 + 非法输入零告警**：v2.5.0 契约收紧为 JSON 数组后，`expanded`/`checked`/multiple 态 `selected` 传入数字 key 的合法 JSON 数组（如 `expanded="[1,2]"`）被 `typeof string` 过滤静默丢弃成全折叠/全不选；解析失败（典型：旧版逗号串）无任何提示。修复为数字 key 统一 `String()` 归一化（空串/`undefined`/`null` 项滤除），解析失败按空集合回落并在 dev 下 `console.warn` 一次（同值去重，文案含迁移写法）。回归：oas-tree.test.ts 单测 2 例 + qa-regression/tree.spec.ts 固化断言（oas-ui-templates 三端 menus/dept 页实抓上报）
- **select / combobox / auto-complete / tree-select 浮层首次展开未左对齐**：定位时先用面板固有（塌缩）宽度算 left、之后才把宽度撑到触发器宽 → 首开偏右（实测 +70~89px），再开才对齐。修复为先按触发器宽度撑开、再测量、bottom-start 左缘对齐，首开即与再开一致（cascader 面板取内容固有宽度不受影响）
- **date-picker 面板右侧大片空白**：月/年网格 1fr 轨道在 shrink-to-fit 容器下塌缩到内容宽、把面板撑到 378/431px 且右侧留白。修复为非范围面板收窄为 240（与日网格同宽）+ 月/年网格显式等宽 + 范围面板两栏 flex 均分（month/year/monthrange/yearrange/daterange 留白归零）
- **date-picker 单元格渲染 demo 日期数字丢失 + 每格误现标记点**：内联 `<template slot="cell">` 被 Vue 编译管线吞成空模板，组件克隆空模板后清空日格 → 日期数字全消失。修复为组件侧 `fillCells` 加防御（模板为空不清空日格、保留日期数字）+ demo 改 JS 注入模板；标记点改为只给指定日期追加（原模板内置默认红点导致每格都有点）

## [2.5.0] - 2026-09-09

### 特性

- **card 可选中卡**：`selectable` + `selected`——点击整卡切换选中态（卡内按钮/链接/输入不触发），键盘 Space/Enter 等价，role=checkbox + aria-checked 同步（多卡组宿主可挂 role=radio 自行互斥）；选中态为 primary 描边 + 浅底 + 右上勾选角标；受控/非受控双模式（设了 selected 即受控——组件只派发 `oas-change` 不自改，宿主监听回写）；与 href 同设时点选优先不跳转、loading 不可选
- **image 预览自定义工具栏**：`template[slot="toolbar"]` 克隆替换默认按钮组 + `oas-toolbar-render` 事件（detail `{ element, actions }`）——actions 十命令（缩放±/旋转±/翻转×2/下载/关闭/翻页±）供宿主按钮接线；image-group 共享预览透传
- **image-group（新组件）**：容器收集式图集——把多个 `<oas-image>` 放进 `<oas-image-group>` 自动收集为共享图集，点击任一图片从该张起打开共享预览（prev/next 整组翻页、页码指示、缩放/旋转/翻转/下载全套）；子图动态增删自动同步；`current` 可选受控 + `oas-change`（detail `{ current, prev }`）
- **carousel 卡片模式**：`type="card"`——当前卡居中占主体（卡宽/卡间距/邻卡缩放走 CSS 变量），左右邻卡部分露出并缩小降透明，点击任一邻卡直接切换；与 slides-per-view/fade/vertical 互斥（卡片模式优先），箭头/指示器/自动播放/拖拽/循环全组合；非循环模式首尾屏贴边不悬空
- **carousel 显式暂停按钮**：`pause-button`——自动播放的显式 pause/play 控件（显式暂停优先级最高，暂停后移开鼠标也不自动继续；未开自动播放时点击即开启）；`aria-pressed` 与文案随暂停态同步
- **countdown 正计时**：`type="countup"` + `start`（毫秒起点，默认 0）——从起点往上递增计时、无终止点；`active` 暂停/恢复（冻结真值、恢复续走不重置），`reset()` 归零重新开始；走时变化复用 `oas-change`（detail.value 为已计时毫秒）
- **ellipsis 多行省略**：`lines`（行数，rows 同义别名）+ `direction="tail|start|middle"`——多行中部省略保留首尾（镜像测量截断，无布局环境兜底全显）；`suffix` 保留指定后缀不被裁掉（如 `.pdf`）；`expand-trigger="click"` 省略态点文本本体即展开（键盘可达）
- **watermark 渲染引擎转 canvas**：SVG data-uri → canvas 绘制（特性检测，无 canvas 环境自动回退 SVG 路径），DPR 高清处理防模糊；文字多行/旋转/间隙/偏移/字体/尺寸全量迁移、错位排布/移动拖拽/防篡改机制无损；主题切换自动重绘；**新增 `grayscale` 图片灰阶滤镜**（跨域/加载失败回退原图）
- **watermark 文字 tile 缺省按内容自适应**：`width`/`height` 未显式设置时按「文字旋转外接框 + 内边距」计算 tile 尺寸——修复固定 240×120 大 tile 在窄容器里文字残缺难辨的问题，默认密度下每个平铺单元完整容纳文字（显式设置时行为不变，图片水印缺省维持 240/120）
- **watermark 空容器兜底**：无 slot 内容的宿主在 flex 容器内宽度塌缩为 0 导致水印不可见——空态默认撑满容器宽（`:host(:empty) { width: 100% }`），非空用法零影响
- **watermark 全屏水印**：`fullscreen` 属性——fixed 铺满视口、不拦截交互、滚动不随，`z-index` 属性可覆盖默认最高层级
- **log 搜索过滤**：`keyword` 属性非空时只显示命中行（大小写不敏感），命中片段高亮（warning 语义底色），派发 `oas-search`（detail `{ keyword, matched, total }`）；过滤不改宿主数据、行号与级别着色按原始索引不错位；空命中显示无匹配空态
- **gradient-text 文字描边**：`stroke` 描边宽度 + `stroke-color` 描边颜色（缺省语义色亮暗自适应）——渐变与描边共存（渐变填充覆盖内圈、描边透出外圈），支持 `background-clip` 的浏览器生效、其余回退普通前景色+描边
- **tree 节点重命名**：`can-rename` 总开关（节点数据可加 `renamable: false` 细粒度排除）；双击节点 label 或选中后按 F2 进入内联编辑，Enter/失焦提交、Esc 取消还原；提交派发 `oas-node-rename`（detail `{ key, label, oldLabel }`），宿主受控回写数据；编辑草稿跨树重建保持、虚拟滚动行内可编辑、编辑期方向键归输入框不干扰树键盘导航
- **tree 展开/收起过渡动画**：`motion` 开关（默认关）——展开新增子行从 0 高平滑生长到自然行高、收起先收缩离场再移除；时长/缓动走 `--oas-transition-*` token；虚拟滚动模式降级淡入；`prefers-reduced-motion` 自动停用
- **list 分组吸顶**：`data` 项支持 `group`（同组连续项归一段，自动插入组头）与 `groupLabel`（组头文案，缺省回落 `group`）；普通渲染模式下组头在列表滚动容器内吸顶（`position: sticky`，下一组头到顶顶走上一组头）；虚拟滚动模式自动回退全量渲染、组头不吸顶
- **virtual-list 动态行高**：`dynamic-height` 开启后各行高度可不同——未测行按 `estimated-item-height`（缺省沿用 `item-height`）预估排布，窗口行由 ResizeObserver 实测回写并逐步修正总高与偏移；视口上方行高变化自动补偿 scrollTop 保持视觉锚定（向上滚动不跳动）；`scrollToIndex` 动态模式按高度表定位

### 修复

- **list 选中行 hover 文字不可读**：`clickable` 行 hover 浅灰底压盖 `selected` 选中蓝底（白字白底不可读）——选中态 hover 保持 primary 系底色，文字保持可读
- **`prefix` / `suffix` 属性与 DOM 内建只读 `prefix` 冲突（Vue 下属性被吞 + 控制台告警）**：`prefix` 是 DOM Element 内建只读属性（XML 命名空间前缀），框架（如 Vue）在自定义元素 upgrade 前对其走 property 赋值会撞只读 getter 报错并丢失值。已将视觉前后缀属性迁移到不与内建冲突的 `prefix-text` / `suffix-text`（对齐主流 Web Components 库命名），`prefix` / `suffix` 保留为纯 HTML 使用的遗留别名（组件内自动迁移、文档注明）；触及组件：input / input-number / statistic / countdown / tree-select。**mentions 的触发符属性 `prefix` 改名 `trigger`**（触发符语义，`prefix` 保留为遗留别名），事件 detail 的 `prefix` 字段保持不变（对外契约稳定）。同时删除为对抗该冲突而存在的 `override get/set prefix` 访问器补丁（其既是冲突根源也是 vue-prop-hijack 门禁漏报的原因），`normalizeLegacyAlias` 归入 OASElement 基类统一处理。
- **能力子包子路径语义修正（回归根治）**：v2.4.1 把 tabs/table/modal/color-picker/popover 的重型能力拆成能力子包后，组件子路径入口变成 core-only、既有子路径消费者能力静默失效（dev 告警一次、生产无声）——五组件主路径 `index.ts` 恢复内置能力 import（同一组件任何主路径引入行为一致），各新增 `/core` 纯核路径作显式瘦身 opt-in，五处 dev 告警文案同步翻转；每组件新增入口语义测试对（主路径断言能力已激活 / 纯核断言静默失效 + 告警一次）

### 变更

- **`@oas-ui/react` 不作为独立交付物发布**：降级为仓库内可选工具包（包保留：`useOasEvent`/`useOasEvents` + README + 8 单测；不随版本发布、不写入发布清单）。依据：实测证实 React 19 原生「`on` + 全小写字面量」写法（`<oas-button onoas-submit={...}>`）即可监听 `oas-*`，多数场景零依赖即可；桥接 hooks 仅解决 camelCase 惯例、TS 类型、React 17/18 兼容三类场景。getting-started 中英改为「原生优先、hooks 可选（仓库内提供）」

## [2.4.1] - 2026-09-06

### 特性

- **组件内能力子包（按需打包）**：五个组件的重型可选能力拆为独立子包——`table/edit`（行内编辑）、`tabs/manager`（双击重命名/右键菜单/拖拽排序）、`modal/prompt`（输入确认）、`popover/contextmenu`（右键光标定位/触屏长按/断点简写）、`color-picker/designer`（2D 色域/渐变设计器）。import 即注册、顺序随意（晚加入对已挂载元素自动补齐）；按需引入组件时默认不含（配置静默失效 + dev 告警指引）；全量入口与 CDN 族包内含无感知。getting-started 中英双版补能力子包对照表
- **能力注册表晚加入（late-join）订阅**：宿主构造快照之外，connected 期订阅注册通知 + 断开退订防泄漏 + 按名幂等注入——入口求值顺序、打包器重排、按需「先组件后能力」、运行中动态 import 场景全部自愈
- **反馈/基础/布局组能力收尾**：
  - progress：indeterminate 不确定态 / warning 状态 / color+track-color 自定义色 / striped(-flow) 条纹 / steps 步进分段 / buffer 缓冲段 / dashboard 仪表盘 / 尺寸档 / stroke-linecap / aria label / 状态图标真 SVG / text-inside 内嵌文本 / max 值域；默认 slot 自定义文本
  - skeleton：loading 受控切换 + 默认 slot 真实内容出口 / effect 三档（sheen/pulse/none）/ count 份数 / widths 逐行宽度 / delay 防闪烁；**新子组件 oas-skeleton-item**（text/title/avatar/button/input/image/rect 七形态 + width/height/effect）
  - empty：title 双通道 / description 富内容 slot / size 档位 / 图标型媒体 / 内置简约插画 / 横向布局 / 容器变体
  - result：status 扩 403/404/500（专属自研图标）/ icon slot / 默认 slot 内容区 / 状态图标真 SVG 化（替文字字形）/ description slot / size 档位
  - tag：icon-end 尾部图标；grid：columns 断点简写（对齐 space 协议）+ min-child-width 自适应宫格（auto-fit+minmax）
- **FAQ 新增「组合模式（React 迁移视角）」**：asChild 的包装元素消除问题在 Web Components 下不存在（host 即元素本身）、换根语义走属性驱动、触发器组合走 named slot、Portal 对应 append-to 体系

### 修复

- **table 行内编辑真实双击不生效**：真实双击首击触发行选中重建 tbody → 被击 td 脱离文档 → 浏览器不派发 dblclick（事件流实证），编辑永不进入；修复为 click/dblclick 双委托到 update 中存活的 `<table>` 节点 + 同行同列 500ms 手工双击判定 + 重查活节点 + 同格重入守卫
- **table 进/出编辑列宽行高跳变**：编辑器内在宽度（input size=20 默认 / select 最长选项）成为 auto 布局 min-content 贡献撑宽整列、操作列两态按钮变宽挤压邻列；修复为不可见占位保原文本布局贡献 + 编辑器绝对定位零贡献 + 操作列两态同槽叠放（inline-grid 同格），实测列宽行高三态零跳变
- **table 表头吸顶失效（非固定列）**：`th[data-key] { position: relative }`（列宽拖拽手柄定位上下文）同权重居后覆盖表头吸顶 sticky，年龄/城市/邮箱等表头随表体滚走；删除覆盖（sticky 同为定位上下文，天然供给拖拽手柄）
- **table 子元素声明式通道在 Vue 宿主内容行全空**：列标识 `key` 是 Vue 模板保留字被剥离不到 DOM；改 key 双通道读取（`key ?? data-key`），demo 中英全部改写 `data-key` 并补保留字注记
- **table 多级表头竖线语言归一**：非 bordered 表全表无竖线，删除 `header-group` 左线孤例（曾致「地址有线、成绩没线」不一致）；竖线只属 bordered 全网格模式
- progress SSR 空属性噪声（空 status 不再序列化出空 data-status/class）

### 测试

- tour 滚动隐藏回归用例改不变量断言（rAF 逐帧采样 + 环境分形：有动画帧则途中每帧必须隐藏，瞬跳则断言终态正确；headless Chromium 把 smooth 滚动瞬跳导致旧用例恒红）

## [2.4.0] - 2026-09-01

### 破坏性变更（迁移说明）

- **源码目录统一到文档站语义七组**（`59b45c6`）：源码目录 = 文档站语义组 = 用户心智单一权威。`floating/` 拆空（menu/dropdown/contextmenu/menubar/navigation-menu/toolbar/command/speed-dial → `navigation/`；tooltip/popover/hover-card/backdrop → `feedback/`；scroll-area → `layout/`；config-provider/app/theme-editor → `framework/`）；`layout/` 的 tabs/pagination/steps/affix/page-header/float-button → `navigation/`、segmented → `form/`；`data/` 的 masonry/aspect-ratio → `layout/`。**ESM 旧路径直接 breaking 不保留别名**（`22e8749`）——如 `@oas-ui/ui/floating/menu` → `@oas-ui/ui/navigation/menu`，import 路径机械替换即可；`unpkg` 深链 `dist/floating/*` 同步失效
- **exports 收敛**：仅剩 `.` / `./ssr` / `./cdn/*` / `./*` 四键

### 特性

- **11 组件能力增强**：alert（icon/description/action 插槽/variant/banner/center/max-line/prominent/size）、notification（四角定位/max/hover 暂停/key 更新/进度/footer/priority/折叠层叠/content 富通道/size）、message（类型图标/loading 链/closable/placement/max/Node 富通道/动画/编程暂停/avatar spinner/声明式）、toast（生命周期/onClose/按 id 更新/max priority/全局默认/读屏/进度/去重/滑动/折叠堆叠/受控声明式/plain translucent）、drawer（四向 placement/生命周期/滚动锁/焦点陷阱/before-close/loading/resizable/移动端手势/函数式/嵌套层级/destroy-on-close/初始焦点）、snackbar（堆叠不重叠/hover 暂停/Esc/FIFO 排队/滑动关闭/计时进度/合并徽标/inert Tab 序）、popconfirm（ok-loading 异步/焦点恒定/alertdialog 语义/theme 三态/hide-icon/description 双通道/oas-open-change reason/actions 插槽/show hide 方法/placement 12 向）、backdrop（内容插槽全屏 loading/color 任意值+11 预设/opacity/blur/淡入淡出 afterShow afterClose/persistent/读屏关闭）、spin（delay/tip/自定义指示器/size 任意值/percent/paused/全局默认/SSR 水合）、loading-bar（会话计数/to 局部容器/增量曲线/生命周期/reverse RTL）、popover（25 项：ARIA 关联/trigger-keys/trap-focus/外点 Esc/size 档/available-height/header-footer/finalFocusEl/sticky/contextmenu 光标定位/dismiss-on-select/breakpoints/render-panel）、tooltip（滚动跟随/close-on-scroll 外点/label 语义切换/箭头 side/follow-cursor/宽随触发器/touch 长按）
- **color-picker 两期增强**：一期（placement 12 向碰撞翻转/alpha 通道/color-format 解析宽容 148 命名色表/clearable/size 三档/hex 输入/trigger slot/show-text/open 受控/disabledAlpha readonly uppercase/任意格式预设/EyeDropper 降级）；二期（2D 饱和度-亮度色域+hue 竖条 role=slider 拖拽与方向键/gradient 渐变模式多 stop/inline 纯面板形态）
- **modal 三期增强**：prompt 全套（input-value/validator 三态校验/inputPattern/错误态/初始聚焦/异步 loading）+ dialog 核心（滚动锁嵌套计数/before-close 含来源/Esc 遮罩关闭钮开关/footer 插槽/destroy-on-close/命令式 update/append-to/position top/焦点开关/aria-describedby/alertdialog 语义）+ 二期（开关动画/oas-opened oas-closed/非模态 no-mask/拖拽钳制/声明式 trigger/fullscreen 断点/confirmOnEnter/shake 防误关/close-icon 插槽/options 选择模式）+ no-footer 底角圆角修复
- **title 双轨**（属性简单通道 + slot 富内容通道）：title 吸收（读取渲染后从宿主移除，消除原生 tooltip）+ `slot="title"` 富内容（14 组件）；ui-spec 沉淀原生全局属性吸收约定
- **CDN 族包多入口构建**：七族 IIFE 产物 `dist/cdn/{basic,layout,navigation,form,data,feedback,framework}.js`（族包自包含：基座内联 core+i18n+icons 运行时 + 框架级三件注册）+ `cdn.js` 全量保留；规则「≤2 族引族包、≥3 族引全量」；getting-started 双版新增按族引入段

### 修复

- **demo-coverage/qa-regression 欠账清零（33→0）**：popconfirm 打开焦点从未生效（update 顺序 bug——面板 display:none 时对 ok 调 focus 静默失败，改为先设 aria-hidden 再聚焦）；demo-coverage wait 步从未执行（历史约定参数放 sel 但分发器只读 act）
- drawer 四向 placement 面板停在屏幕外（CSS 顺序依赖）、message 图标首行对齐补偿、modal no-footer 底角直角

### 杂项

- 六发布包 package.json 补 homepage 字段（npm 包页链接指向文档站）

## [2.3.2] - 2026-08-31

### 特性

- 导航组七组件深挖：oas-steps（prefix/max-count/reverse/content-placement/arrow 分格/lineless/separator/simple/percent/responsive/status/id/extra/disabled/oas-before-change）、oas-pagination（disabled/size/simple/show-edges/hide-on-single/pager-count/省略号跳页/href-template/responsive/page-item/show-more/total-boundary/oas-before-change/当前页 hover 修复）、oas-affix（position bottom/append-to/oas-change）、oas-float-button（shape/type/size/extended/disabled/href/draggable+magnetic/tooltip 组合）、oas-speed-dial（trigger hover/主钮插槽/oas-open reason/hide-label 气泡/geometry 圆弧）、oas-bottom-navigation（badge/safe-area/show-label/layout 横排/hide-on-scroll/shift）、oas-page-header（content/footer/breadcrumb/back-icon/title/subtitle/avatar 插槽/ghost/responsive）
- 新组件 oas-stepper / oas-stepper-panel：步骤面板一体机（linear 禁跳/键盘全矩阵/面板联动/DSD 双路径）
- arrow 分格自定义变量：--oas-steps-arrow-gap / --oas-steps-arrow / --oas-steps-arrow-item-bg-1..8

### 修复

- oas-pagination 当前页 hover 蓝底蓝字不可读
- oas-steps reverse 倒序连接线穿出容器/断档
- oas-steps arrow 分格块间白缝（gap 0 互嵌贴边）

## [2.3.1] - 2026-08-28

### 特性

- **table**：可编辑单元格可感知线索——hover/focus-visible 淡底色（`--oas-color-bg-hover`）+ `cursor: text`（sticky 列不透明变体不透出下层滚动内容、条纹/选中行叠加有序、编辑中不适用）+ 铅笔编辑图标 hover/focus 显现（库内 editPath，`aria-hidden`、opacity 过渡、编辑退出重挂）+ `title` 双击编辑提示（zh/en 本地化）；保持双击进入（单击会废掉单元格文本选中复制）

## [2.3.0] - 2026-08-28

### 特性

- **config-provider**：
  - `config` 组件级默认配置 JSON 通道（core 新增 `readConfigValue(el, tag, key)`；首个消费键 `oas-button` variant，显式属性优先）
  - `direction` 全局方向注入（写宿主 `dir` 属性继承穿透；scroll-area 缺省回落注入值）
  - `z-index` 浮层全局起始值（`--oas-z-index-base`；浮层 41 处接线为 `calc(base + 层默认值)`——整体抬升且层间顺序保持；overlay portal 通道起始+递增）
  - `disabled` 全局禁用 + 双侧豁免（`disabled-skip` 单组件逃逸 / `disabledExempt` tag 整类豁免；23 个表单族组件消费；toggle-group/segmented 顺带补宿主级 disabled）
- **oas-app**：`message`/`notification` JSON 全局默认配置（命令式 API 与调用参数合并、调用优先；注册表 DOM 包含关系判定嵌套就近）
- **oas-theme-editor**：颜色函数值双通道编辑（自研确定性 CSS 颜色解析器 hex/rgb/hsl/hwb/oklch/oklab + 浏览器代理解析兜底；`var()`/`calc()` 色板置灰；编辑不再破坏原值）/ `importJson(json)` 导入 + `exportCss()` 导出 / `preset` 属性 + `applyPreset(name)` 三套内置预设（compact/comfortable/default，只调尺寸族）/ 数字 token 滑块（range+number 双向联动）/ 组折叠 + token 名搜索过滤
- **modal 命令式确认框**：`modal.confirm/info/success/warning/error` + `destroyAllModal()`；异步 onOk 加载态（Promise resolve 关闭/reject 保持，复用组件既有 `loading` 属性）；`{ close() }` 句柄、挂最近 oas-app 容器；组件扩 `type`/`ok-text`/`cancel-text`/`no-cancel`/`focus-ok` 五属性 + `close()` 转 public

### 修复

- **app 宿主注册表**：单槽位改栈式——嵌套 app 移除内层后外层自动接管（挂载点与配置都回外层，不再回退 document.body）；并列宿主移除后注册者先注册者接管
- **table 行内编辑退出**：exitEdit 单元格重画改走 cellNode（尊重 render/cellTemplate 富内容）+ Esc 取消时 blur 误提交修复（先置 editState=null 再清 input）

## [2.2.9] - 2026-08-28

### 特性

- **布局组能力补齐三批**：
  - grid：`gap` 两值行列分离 / span·offset 断点简写 / `order` / `justify`·`align` 容器对齐 / `span=auto` 自宽列
  - flex：`space-evenly` / `fill`·`fill-ratio` / direction·gap 断点简写
  - container：`fluid` 流体 / `breakout` 突破（含滚动条溢出裁剪兜底）
  - splitter：`vertical` / `collapsible`（含 `oas-collapse` 事件 + collapsed 回写）/ 双击复位 / `lazy` / `slot=handle` 自定义手柄 / 像素 min-max / `multiple` 多面板（sizes 数组向后兼容）
  - scroll-area：编程滚动四方法 / `scroll-shadow` / `stick-to-bottom` / `oas-end-reached`+`end-distance` / RTL
  - masonry：`columns` 断点简写响应式列数 / `gap` 两值行列分离 / `fresh` 持续监听尺寸 / 子元素 `column` 指定列
  - aspect-ratio：预定义 ratio token 六档（`square`/`landscape`/`portrait`/`wide`/`ultrawide`/`golden`）+ `ratio` 兼容 number
- **masonry**：`items` 数据驱动通道（JSON 数组渲染卡片流，显式优先于 slot、缺省/非法 JSON 回落；字段 `{ text?, height?, column? }`；导出 `MasonryItem` 类型）
- **table**：`summary-scope=all|page` 合计范围（all 默认：分页切片前全量合计翻页不变；page 当前页小计）+ scope=all 聚合性能（全量 flat 记忆化、顺序无关聚合跳过排序）
- **docs**：组件分组侧栏与总览页按语义重构；首访语言适配（zh* 留中文、其余 /en/ 兜底 + 手动选择 localStorage 持久化）；grid demo 色块 4 级主色梯度循环

### 修复

- **grid**：单值 `gap` 真实生效——applyGap 改「先清长hand再写简写」（原顺序在真实浏览器 CSSOM 下简写被清空、computed gap 掉 0；happy-dom 不展开简写单测漏检，ssr-dsd 真水合布局稳定断言暴露）

## [2.2.8] - 2026-08-27

### 特性

- **icons**：新增 `form` 图标（文档框 + 表单横线语义，16×16 线框风，适配 iconColor），图标集 46→47
- **form**：`collectFields()` 覆盖常用控件（switch/date-picker/slider/rate/pin-input/dynamic-tags/transfer/combobox）+ 导出 `registerFormControl(tag, reader?)` 扩展钩子；特殊 value 通道（transfer 读 model-value、switch 读 checked 态）
- **layout**：`oas-layout` 新增 `side` 属性（left/right/top）控制侧栏槽落位，顶部菜单可复用水平导航
- **core**：新增 `escapeHtml`/`escapeText`/`escapeAttr` 转义工具（OWASP 集合、先转 `&`、null 归空）

### 修复

- **table**：行点击忽略交互控件内点击（button/a/input/select/[role]/oas-popconfirm）——修复点单元格内嵌按钮触发行选中+全量重渲染、销毁内嵌 popconfirm 的问题（收敛为 popconfirm 原生自驱动）
- **popconfirm**：emit ok/cancel 带 `detail.source`（宿主可稳定反查来源，`e.target` 经 shadow retarget 指向宿主表不可靠）
- **avatar**：首字符契约收敛——保留响应式 `text` 属性、textContent 为连接时快照（去掉了非标准的宿主文本观察）

### 杂项

- **ui**：统一 HTML 转义——5 组件（code/equation/chart/date-picker/empty/watermark）改用 core escape 工具；ui-spec 新增 §HTML 注入安全规范 + §组件合并验收清单加注入安全检查项（与 axe 并列）

## [2.2.7] - 2026-08-27

### 特性

- **table 能力增强**（列设置/多列排序/多级表头/分页/列过滤/合并单元格/子元素声明式通道/单元格模板/自定义列头/编辑校验）：
  - 列显隐（`TableColumn.hidden` + 受控 `column-keys`）、列拖拽重排、列宽拖拽（`setColumnOrder` / `setColumnWidth`）
  - 多列排序（`multi-sort` / SortState 多级比较，表头 sort-index 徽标）
  - 多级表头（`children` 递归组头：组列 colspan、叶子 rowspan，数据/排序/显隐/拖拽走扁平叶子层）
  - 内置分页（`pagination`/`page-size`/`current` 数据切片 + 复用 oas-pagination，`oas-page-change`）
  - 列过滤（`filterable`/`filters`/`filterMatch` + 表头过滤弹层，`filter-values`，`oas-filter-change`）
  - 合并单元格（`merge` 连续相同显示值行垂直合并）
  - 子元素声明式通道（`<oas-table-column>` 声明列，嵌套表达多级表头；MutationObserver 同步）
  - 单元格模板 `cellTemplate`（`<template>` + `row.字段` 插值水合，声明式替代 `render` 函数）
  - 自定义列头 `headerTemplate`（`<template data-role="header">`）
  - 行内编辑校验 `validate`（提交前校验，失败保持编辑态 + 显示错误）
- **core**：新增 `ReactiveController` 能力注入协议（宿主生命周期钩子接入 + `addController`/`removeController`）

### 修复

- **tabs**：纵向（left/right）nav 残留底部横线——去掉默认 `border-bottom`，仅保留侧边竖线
- **table**：列拖拽重排精确化（落点按目标列左/右半区定插前/插后 + 蓝色插入指示线 + 源列淡化）
- **table**：列过滤触发器 focus-visible 改走统一 `--oas-focus-ring` 焦点环（消除浏览器默认黑框）
- **table**：`columns` property 函数/模板通路补 `filterMatch`/`validate`/`cellTemplate`/`headerTemplate` 序列化豁免

### 杂项

- **perf**：table 按需链体积随能力增强更新（26KB → 36KB 预算基线，注明依据）；渲染基准同步
- **docs**：table 新增列设置/多列排序/序号省略号/多级表头/内置分页/列过滤/合并/子元素声明式通道/单元格模板/自定义列头/远程排序 loading demo（中英）

## [2.2.6] - 2026-08-26

### 修复

- **sidebar 内置图标配 iconColor 生效**（实测缺陷）：`SidebarItem.iconColor` 对内置图标不生效（图标仍 currentColor 灰）。根因：`iconSvg(name, iconColor)` 只在 `<svg>` 外层写 stroke，但内置图标 path 自带 `stroke="currentColor"`——path 元素级属性压过 svg 外层 stroke，颜色永远 currentColor（模板侧用官方 iconColor 全灰，仅 active 主题色高亮）。修法：iconColor 显式时对 path 的 `stroke="currentColor"` 做替换（内置单色 path 着色生效；自定义注册的彩色 SVG 天然兼容无需替换；缺省 currentColor 随态零回归）

## [2.2.5] - 2026-08-26

### 新增

- **子元素声明式通道全库推广**（breadcrumb 试点范式，items/options 属性显式时数据驱动优先、否则子元素解析收敛同一渲染路径，MutationObserver 感知变化）：三批覆盖 12 组件——
  - 导航系：`<oas-menu-item>`/`<oas-menu-group>`/`<oas-menu-divider>`、`<oas-menubar-item/-group/-divider>`、`<oas-navigation-menu-item/-group>`、`<oas-anchor-item>`
  - 浮层触发族：`<oas-dropdown-item/-group/-divider>`、`<oas-context-menu-item/-group/-divider>`（extends menu 数据载体零重复）、`<oas-command-item>`（keywords 逗号拆分/嵌套递归 page/view/force-mount/separator）
  - 布局/表单族：`<oas-sidebar-item>`/`<oas-sidebar-divider>`、`<oas-bottom-navigation-item>`、`<oas-option>`（对齐 HTML 原生 option 心智，options 显式优先，虚拟滚动共存）、`<oas-toggle-item>`、`<oas-toolbar-toggle-item>`（childSig 增量比对）
  - virtual-list 豁免（unknown[] 数据型 + 模板插槽，无标量可映射）
- **sidebar 深挖批**（实测驱动，能力 + 缺陷修复）：
  - `hide-toggle`：隐藏底部折叠按钮（宿主 opt-out，静态侧栏场景）
  - `accordion` 手风琴同级互斥（与 menu 同语义）；嵌套子树平滑展开/收起动画（grid 0fr/1fr 高度过渡 + visibility 联动防聚焦 + reduced-motion 降级）
  - 嵌套深度机制无限级（递归渲染，3 级实证逐级展开/激活级联）+ 文档边界（≤3 级，更深用 oas-tree）
  - 图标通道打通：`oas-icon` 的 lookupIcon 导出为单一查表点（customIcons → iconRegistry），registerIcon 一处注册 sidebar 可见；`SidebarItem.iconColor` 项级着色；彩色自定义 svg 自带色天然兼容；子项 icon 支持实证 + demo
  - `--oas-sidebar-bg` 背景开口（var 链回落基础 token，三形态各自默认）
  - child-selected 激活后代指示（主色淡底 + 图标主色，折叠图标条下激活态经父项保留可见）
- **date-picker 浮层定位引擎接入**：面板从 absolute/left:0 改 `position: fixed` + computePosition 锚定触发器（与 select/combobox 同模式，逃出祖先 overflow）；新增 `placement` 属性 12 向（默认 bottom-start）+ 碰撞自动翻转（右缘右对齐/下方不足上翻/夹取视口内）+ range 双月宽面板同引擎
- **radius scale 补全五档**：`--oas-radius-xs 2px`（控件内微元素）/ `--oas-radius-xl 14px`（大面板/抽屉）——token 按对外能力完备性提供（宿主自定义界面与库设计语言对齐）
- **icons 增量**：organization（组织架构）/ tree（list-tree 泛树形）/ language（globe）/ translate（文A），全部原创线框风（16×16 / 1.5 stroke / currentColor）；图标集 42→46
- **chart 面积图垂直渐变填充**：`options.gradient`（默认 false 保持纯色半透明）——每系列 linearGradient 顶部系列色 0.35→底部全透明，demo 中英双版

### 修复

- **sidebar 折叠态系列**（实测驱动）：
  - 嵌套父项死交互（折叠图标条态仍挂展开箭头/aria-expanded，点击零可见变化）→ 折叠态父项渲染为纯图标项（无箭头/无 aria-expanded，点击派发 select）
  - 折叠态徽标大药丸溢出 64px 图标条 → 改图标右上角紧凑角标（14×14 主色实底白字）
  - 嵌套子菜单点击不折叠根治：`.submenu{display:flex}` 作者级规则压过 UA `[hidden]{display:none}`（hidden 只改属性不改渲染）→ 显式兜底（现由 grid+visibility 机制承接）
- **sidebar 视觉系列**：父子项底色粘连（.item-block 加呼吸 gap）；嵌套缩进收敛（图标占位 24→18 + 容器 padding 12→6，label 距引导线 61→49px）；引导线对比度（--oas-color-border 压灰底亮度差仅 16 几乎不可见 → text-primary 12% 混色亮暗自适应）
- **chart smooth 折线/面积图曲线与末数据点脱节**：smoothPath 二次贝塞尔终点 y 误用 p.y（应为中点 my）且缺收尾段——曲线永远停在末两点中点；终点改中点 + 补 L 收尾到末点
- **icons**：translate 图标「文」字形修正（横下撇捺交叉成乂，此前倒 V 误读为「六」）+ 两字比例与空隙修正（文大 A 小布局、撇捺起点下移拉开倒三角空隙）
- **docs**：icon.md 自定义图标四通道总览 + 勿直接改 iconRegistry 正路指引；menubar .shortcut 引用不存在的 --oas-radius-xs（随 token 补档根治）

## [2.2.4] - 2026-08-25

### 新增

- **tabs 右键操作菜单（`context-menu`）**：右键任意标签弹出——新建 / 关闭 / 关闭其他 / 关闭左侧所有 / 关闭右侧所有 / 关闭全部（新建与关闭族间有分隔线，关闭全部 danger 语义色）
  - 新建派发 `oas-add`（与 `addable` 的 + 按钮同一契约，`detail.label` 为 locale 默认产物名、宿主可忽略自行命名）；关闭类按目标集合逐个派发 `oas-close`（与 `closable` 同一契约，宿主按 key 移除面板）
  - 菜单项文案中性「新建」（`tabs.ctxNew`），宿主可 `setLocale` 展开覆盖为业务文案（如「新建文件」，docs 有示例）；光标定位 fixed 弹层 + 视口夹取 + 外部点击/Escape 关闭
  - menu 模式键盘 roving：打开即聚焦首项，ArrowUp/Down 循环移动、Home/End 跳首末、Enter 执行
- **tabs more 下拉键盘可达**：moreBtn 键盘打开聚焦第一项 + 列表 roving 导航（ArrowUp/Down/Home/End/Enter/Space）+ Escape 回焦触发器 + 搜索框 ArrowDown 进列表（此前仅鼠标可达，键盘用户无法到达溢出标签）
- **sidebar 能力全量补齐**：嵌套子菜单（`items[].children`，激活子项自动展开/折叠隐藏/缩进引导线）、折叠态 tooltip、键盘导航（↑/↓/Home/End）、`shortcut`（Ctrl/Cmd+B 折叠切换，默认关）、`badge`（`--oas-sidebar-badge-bg/-color`）、divider 分隔线条目、`loading` 骨架屏（数值为骨架行数）、`expand-on-hover`（折叠悬停临时展开，不改 collapsed 受控）、`variant`（sidebar 贴边 / floating 悬浮 / inset 内嵌）、`side="right"`、actions 悬停操作按钮（`oas-action`）、多 sidebar 共存
- **sidebar 内置拖拽调宽（`resizable`）**：宿主边缘拖拽条（part=rail）实时改宽并写回 `width` 属性，`resize-min`/`resize-max`（默认 160~480），键盘 ±8/Home/End 微调，`oas-resize` 事件；仅桌面非折叠态可用
- **layout 视口锁定模式（`viewport`）**：admin 场景 opt-in——布局锁定视口高（`var(--oas-layout-height, 100dvh)`，100vh 级联回退，变量开口可改 100%/calc()），顶栏/底栏固定、侧栏与内容各自独立滚动（页面不出滚动条）；默认整页滚动模型不变
- **sider 内嵌 sidebar 宽度自动对齐**：宽度契约「sider 管轨道、sidebar 填满」——sidebar 在 sider 轨道内自动 `width:100%`（折叠跟随 64），内嵌时轨道卸除 padding；独立使用仍走 `--oas-sidebar-width`（220px），改 `--oas-sider-width` 内栏自动跟随，零错位
- **modal body 滚动边缘指示**：CSS-only scroll shadow（bg 覆盖层 local + 径向阴影 scroll 分层）——顶部无阴影/中部双阴影/底部仅顶阴影，长内容滚动边界一眼可辨

### 修复

- **sidebar 菜单项 hover 零对比**：hover 背景与宿主底色撞 token 无反馈——改走 `--oas-sidebar-item-hover-bg`（默认 text-primary 6% 混色）+ active hover 主色 14%→20% 加深
- **sidebar 嵌套子菜单两个视觉缺陷**：`.sub` 类名冲突致激活背景溢出面板右缘（容器改 `.submenu` 隔离）；无图标子项 label 与父项齐平/偏左（保留图标占位 + label 缩进父项右侧）
- **splitter + sidebar 组合**：sidebar 内联 style 被 update 周期清除致拖拽调宽失效——`width="100%"` 属性化；e2e 真拖回归固化
- **card**：无 title 时 header part 仍渲染 33px 空占位——补 `.header[hidden]` 兜底（对齐 `.cover[hidden]` 先例）
- **docs 首页**：「性能速览 → 三行代码」两屏间渐变分隔光带缺失（该屏双伪元素被网格/光晕占用）——显式 `.home-divider` 元素承载，与其他屏同位一致

### 变更

- **品牌标识定稿**：新 logo `<(w)>`（矮尖括号 Web 标签宿主 + 月牙圆括号 + 连笔波浪 w，三版对比定稿紧凑版），favicon 全套重生成（svg 双主题 + 16/32/180/192/512 透明 png）

## [2.2.3] - 2026-08-25

### 新增

- **导航与浮层族复核批（9 组件能力增量）**：对 tooltip/popover 之外的 9 件按组件深挖流程复核补齐
  - tour：`gap` 双轴偏移（[水平,垂直]）、`arrow-point-at-center`、slot=indicators 自定义指示器、slot=actions 自定义动作区
  - hover-card：滚动/resize 重定位默认开启、`sticky` 三档（off/partial/always 贴边不消失）、`collision-boundary` 自定义碰撞边界（选择器 + property 双通道）
  - command：开合过渡动画（reduced-motion 降级）、search aria-controls 关联 listbox、`append-to` portal
  - breadcrumb：子元素声明式通道试点（`<oas-breadcrumb-item>`/`<oas-breadcrumb-separator>`，items 属性显式时数据驱动优先、否则子元素解析，同一渲染路径收敛）、`oas-collapse-click` 折叠展开事件
  - anchor：`oas-click` 事件分离（与滚动联动 oas-change 区分）、resize 重算、滚动 rAF 节流、`block="nearest"`
  - menubar：子项 `href` 真链接（中键新开）、水平溢出收纳「···」（镜像弹层 + 选中反馈）、checkbox `indeterminate` 半选、start/end 插槽
  - navigation-menu：viewport 碰撞翻转、面板内二级子导航（sub 字段 + 覆盖式二级面板 + 级联动画 + Esc/← 逐层回退）、`loop` 属性、panel-footer 营销位插槽
  - back-top：`target` 缺省自动探测最近可滚祖先、tooltip 读屏可达、`draggable` 拖拽（位置持久化）
  - toolbar：start/end 插槽
- **实测第二批能力**：
  - select：下拉改 `position: fixed` + computePosition 锚定（逃出祖先 overflow 容器，不再逼出滚动条，与 combobox 一致）
  - sidebar：`items.group` 数据驱动分组标题（part=group，弱化语义色、纯展示不可点；折叠态隐藏、移动抽屉态显示，items JSON 向后兼容）
  - tabs：`tab-badge` 颜色开口 `--oas-tabs-badge-bg/--oas-tabs-badge-color`（默认 danger 兼容）+ part="badge"，宿主可中性化徽标配色
  - menubar shortcut 契约：「修饰键+键」直接绑定；单键仅限功能键（F1–F12）绑定，其余单键仅展示不绑定

### 修复

- **tour**：断开重连后 document keydown 丢失；advance-on-click 换步旧目标残留监听；append-to 后 slot 断供（portal host 桥接）；-start/-end 箭头视口夹取错指；auto-reposition 死代码实装；mask=false 时 aria-modal 降级；高亮框与遮罩孔过渡对齐；append-to portal host display:none 致浮窗 0×0 不可见；弹窗 pointer-events:none 穿透误关；typewriter 布尔属性误判；首打开目标视口外闪现错位
- **浮层箭头统一**：标准菱形箭头全家族统一 12px/-6px（居中 calc、ARROW_SIZE 对齐盒尺寸）；merge 贴角直角三角独立固定 8px 盒；popover/hover-card merge 描边三修（方向性 drop-shadow 致左缘视觉偏移、贴面板融合边多余描边线、斜边渐变带过细）
- **tabs more 下拉**：offview 判定从「完全滚出」改为「不完全可见」（部分滚出也算）——部分溢出区间「有按钮 + 空下拉」消除；ResizeObserver 回调补 syncMore（缩窗按钮不出现、扩窗按钮不撤回双向修复）
- **layout/sidebar/sider/table 模板缺陷 9 项**：sidebar active 受控高亮（aria-current=page）+ drawer-open 纳入 observedAttributes + 移动触发按钮 emoji→SVG + items.icon 注册表名渲染内联 SVG；layout 的 sider slot 判据改 `slot="sider"`（任意元素可进左轨）；sider 与内部 sidebar 折叠联动 + 宽度 `--oas-sider-width` 变量开口；table 单元格 render 支持 Node/元素富内容（columns property 保留 render 函数）+ `:host([hidden])` 尊重
- **menubar**：SSR 溢出收纳零宽误判三连修（e2e 水合漂移 38px 根治）；scale 动画污染定位测量；divider role/aria-hidden 互斥；typeaheadTimer 清理；checkbox 多选方格与标签间距
- **breadcrumb**：ellipsis 自裁剪（overflow-x:clip + overflow-y:visible）；下拉水平翻转
- **toolbar**：断开重连后 pointerdown/ResizeObserver 丢失；溢出收纳防收缩（slotted 项被压扁、收纳永不触发）
- **hover-card**：collision-boundary 坐标系缺陷（边界解析丢 rect 原点）
- **command**：keydown 重连丢失
- **navigation-menu**：面板箭头跟随触发器（CSS 引用 --arrow-x/--arrow-y 但 JS 从未写入）
- **icons**：arrow-up/arrow-down 方向画反（svg 源顶点互换 + 方向类几何断言固化）；icon generate 脚本原子化（中断不毁 src/icons）；duotone 分层 fallback 劫持 + secondary 双色被抹
- **menu**：checkbox 多选方格与标签紧贴（补 margin 间距）
- **table**：summary 行 render 返回 Node 时文本路径守卫

## [2.1.5] - 2026-08-22

### 新增

- **menu/dropdown/contextmenu 三组件能力补齐**（能力补齐）：
  - menu：`kind="checkbox"` 多选项（menuitemcheckbox + 方块勾选框，勾选集 JSON 数组写入 value）、`danger` 危险项（红色语义）、`href/target/rel` 链接项、`max-height` 长菜单滚动、typeahead 字符定位（缓冲 + 500ms 超时）、`mode="inline"` 就地展开（高度过渡 + 箭头旋转，侧边导航主流形态）、`expanded` 受控展开 + `oas-expand-change` 事件、`accordion` 手风琴同级互斥、horizontal 溢出收纳「···」（ResizeObserver 检测 + 收纳项镜像弹层 + i18n）、`close-on-select` 选中收起策略（缺省分形态：inline 不收/浮出收，显式覆盖，checkbox 项豁免）
  - dropdown：`trigger` click/hover/focus 多选、`hover-delay`/`hover-hide-delay` 防抖、`placement` 12 向、`oas-open-change` 开合事件、整体 `disabled`、`hide-on-click`、开合动画（fade+scale + transform-origin 感知方向）、`close-on-scroll`、`offset` 偏移
  - contextmenu：`long-press-delay` 长按触发（触屏右键等价）、`show(x, y)`/`close()` 编程式开合、受控 `open` + `oas-open-change`、右键别处关闭、`close-on-scroll`
- **「···」收纳弹层选中反馈**：镜像项 radio 语义（aria-checked + 前导 ✓）、选中项被收纳时「···」child-selected 主色高亮 + aria-current

### 修复

- **menu inline 形态三连修**：hover 展开与 click 收起相互抵消致鼠标用户展不开（inline 改纯 click-to-expand）；inline-sub 作为 flex 子项与箭头并排（子项跑父项右侧 → 整行换行）；inline-sub 包裹层冒充 role=menu 致 axe aria-required-children/parent 严重违规（role 移到内部 ul）
- **menu 水平模式浮层裁剪三连修**：`.menu` 容器 overflow:hidden 双轴裁剪致子菜单浮层不可见（改 overflow-x:clip + overflow-y:visible）；「···」收纳项被误纳入收纳计算致自身隐藏（选择器排除 + 测量前复位 + 收纳项占宽扣除）；「···」弹层右缘截断 + child-selected 高亮色继承进弹层（右对齐右缘 + 颜色字重重置）
- **menu inline 展开态误收**：select() 与 mouseleave 的清空逻辑对全模式生效（inline 侧边导航展开态是持续导航上下文，双双加模式门控；浮出形态保持瞬态收起惯例）
- **docs**：GA 仅生产环境注入（dev 不加载 gtag）

## [2.1.4] - 2026-08-22

### 新增

- **basic 族 12 组件能力复核补齐**（能力补齐）：
  - button：`icon-end` 双侧内容（左图标+右下拉箭头）、loading 保持宽度（spinner 居中不撑宽）、`loading-text` 加载文本、`loading="auto"` 异步自动 loading、`disabled-focusable` 禁用可聚焦、`download`/`rel` 透传
  - button-group：`spread` 均分铺满、组级 `variant`/`round` 透传
  - tag：`close-icon` 自定义关闭图标 + `close-label` 朗读名、`loading` 异步关闭（`oas-close` detail 含 `done()` 回调）、`checked-icon` 选中勾选图标
  - badge：`bordered` 白描边、`icon` 徽标内图标、aria-live 数字变化播报、`variant="outline"` 描边形态、`size` 三档
  - typography：`align` 对齐档、`weight` 字重档、`numeric` 数字等宽、mark 自定义色（`--oas-text-mark-bg`）
  - ellipsis：`direction="start|middle"` 省略方向（保留首尾中部省略）
  - link：`download` 透传、`size` 字号档、`loading` 态
  - divider：垂直 `content-position`（top/bottom 贴顶/贴底）、`text-orientation` 文字方向（横排/竖排）、垂直 `inset`/`middle` 缩进留空
  - kbd：语义键名映射（command→⌘ 等 30 键 + abbr 全称朗读）
  - label：`size`/`weight` 档
  - space：弹簧占位 demo（文档级）

### 修复

- **divider 垂直带文字渲染**：容器宽度被压成线宽致文字竖排 + slot display:contents 致线段不显示 → content 包裹层 + 容器宽度由内容撑；垂直 inset/middle 留空改 grid 行模板（行%相对容器高度，margin%相对宽度不适用垂直）
- **button 链体积预算顶格**：button 能力增强后实测 22.5KB 超预算 29B，预算上调 22KB→26KB

## [2.1.3] - 2026-08-21

### 新增

- **Tabs 能力全量补齐**（能力补齐）：
  - 基础：`oas-tab-panel` `disabled` 禁用、`size` 五档、`centered`/`justified` 布局、溢出滚动+左右箭头（`without-scroll-controls` 关闭）、滚轮横向滑动
  - 溢出 `more`：滚动 + 视口外标签镜像下拉（通用机制，标签不隐藏），搜索过滤、点选平滑滚动到可见区（激活项与相邻项一起进入视口）
  - 面板显隐 `panel-mode`（keep/lazy/destroy）、键盘激活 `activation`（auto/manual）、`animated` 动画、`oas-before-change` 切换前拦截（cancelable，preventDefault veto）
  - `editable` 双击重命名（失焦保存、宽高贴合原标签）、`sortable` 拖拽换位（`oas-reorder`）、嵌套 tabs（`:scope` 只认直接子面板）、`slot="label"` 自定义标签
  - 新增/激活标签自动平滑滚动到可见区、`addable` + 按钮固定标签栏末尾不随滚动遮挡
  - 能力复核补齐：`trigger="hover"`、`allow-deactivation`、`stacked` 图标堆叠、`icon-only` 纯图标、指示线定制（`--oas-tabs-indicator-color`/`--oas-tabs-indicator-size`）+ `hide-indicator`、`reserve-selected-space` 选中防抖、tab 即链接（`href`/`target`/`rel`）、`hide-content` 纯导航、`items` 数据驱动、`scroll-position` 滚动定位、PageUp/PageDown 键盘溢出滚动、`slot="add-icon"`/`slot="close-icon"` 图标自定义

### 修复

- **Tabs 选中下划线渲染**：溢出滚动容器下被裁剪/叠加/亚像素伪影 → 改用 `::after` 伪元素（独立 2px 盒子，渲染精确、不被裁剪、粗细均匀），card 模式保持边框连通不叠加
- **more 下拉搜索过滤视觉不生效**：`.more-item[hidden]` 显式 `display:none`（`.more-item` 的 `display:flex` 曾覆盖 UA hidden 致数据过滤但视觉仍显示）
- **首页页脚**：品牌位 `</>` 符号改真实 logo 图标（favicon.svg / dark 用 favicon-dark.svg，与导航栏一致）；消除底部 128px 空白（vitepress `.VPHome` 默认 margin 残留）；版权行底部间距 56px→32px

## [2.1.2] - 2026-08-20

### 新增

- **menubar/menu 多组单选独立勾选**（集成反馈 #4）：`value` 支持 JSON 对象字符串（`{"mode":"preview","theme":"dark"}`）按组 id 作用域独立记录；`type:"group"` 项的 `value` 作组 id，组内点选只更新该组；纯字符串保持全局单选兼容旧用法（menubar 与 menu 同步生效，即 #10-3）
- **动作项 `kind="action"`**（集成反馈 #5）：menubar/menu 叶子支持动作语义——渲染 `menuitem`（无 aria-checked、无勾选态）、点击只 emit `{value, kind:'action'}` 不写回 value；默认 radio 兼容
- **menubar `shortcut` 快捷键**（集成反馈 #2）：叶子 `shortcut` 字段，右侧 kbd 视觉提示 + document 级 keydown 自动绑定（Ctrl+N 等，preventDefault 拦截浏览器默认，裸字母键不响应）

### 变更

- **事件 detail 联合类型**：api:scan 改进——同一事件多处 emit 且 detail 不同时合并为联合类型（如 `oas-select` = `{value} | {value, kind:'action'}`），editable/pagination/input-number 等分支 detail 一并补齐
- **文档标注**（集成反馈 #10/#10a）：API 表说明事件 `detail` 的 `originalEvent` 非原生 Event（不能直接 `preventDefault()`）、`data-value` 是内部定位属性宿主不应依赖

## [2.1.1] - 2026-08-20

### 变更

- **8 个发布包 README 中英双语化**：单文件 `[中文](#中文) | [English](#english)` 锚点切换，默认中文在上，顶部与 English 段前各一条切换栏；顺带完善各包安装/使用/相关包引用与文档站链接
- **CDN 引用版本号 `@1` → `@2`**：文档站/README 中 unpkg 引用随主版本升级（当前 2.x，解析最新 v2.1.1）

## [2.1.0] - 2026-08-20

### 新增

- **集成反馈批次**（真实项目集成反馈落地）：
  - slider / input-number 受控状态写回宿主 `value` 属性（与 switch/radio-group 一致的双向受控语义，宿主 `getAttribute` / 表单序列化直接可读）
  - modal 视口高度保护：`max-height: 90vh`（`--oas-modal-max-height` 可调）+ body 超出滚动（flex 列布局），小窗口下标题/关闭钮始终可达；fullscreen 不受限高影响
  - tabs 非激活项 hover 反馈（line 模式背景 + 文字向激活态靠拢；card 模式浮起面向内容底色靠拢）
  - 间距刻度补中间档：`--oas-space-1_5: 6px` / `2_5: 10px` / `4_5: 20px`
  - 集成 FAQ 页（`::part()` 不能接属性选择器、无法穿透后代、事件时机、主题跟随等，中英双版）+ 快速开始补「事件约定（重要）」专段与自定义 CSS 主题跟随提示
- button：`variant` 形态维度（solid/outlined/dashed/filled/text/link，与 type 正交）、`color` 自定义色、`wave` 按下反馈、`auto-insert-space` 中文间空格、`autofocus`、`wrap` 长文换行
- button-group：`pill` 胶囊、分隔符（`oas-button-group-separator`）、嵌套组、拆分按钮组合用法
- icon：`spin`/`rotate`/`flip`、`registerIcon` 单个注册、`registerIconLibrary` 远程图标库、`animation` 动画预设、`duotone` 双色、`canvas` 占位框、`depth` 透明度层级
- tag：预设色板（11 色）、`dot`/`processing` 状态点、`hit`/`strong`、`multiline` 多行、`max-width` 省略、`checkable`/`checked` 可选中、`variant` 三形态、`color`、avatar 适配、键盘删除；新增 **oas-tag-group**（单选/多选选值组）
- badge：`standalone` 独立徽标、`color` 全模式（语义/预设/任意色值）、`offset` 偏移、`status` 状态点、`attention` 吸引动画（pulse/bounce）、`corner` 四角定位、`overlap` 圆形内收、ribbon-form 七形态（diagonal/triangle/bookmark/side/seal/banner/flag/rolled/zigzag/rounded/arrow）+ `premium` 金属质感 + `ribbon-size`/`ribbon-direction`/`ribbon-vertical`/`ribbon-anchor` 位置体系 + `ribbon-position`（hang/edge/cross）
- space：`separator` 分隔符（字符串 + `slot="separator"`）、`justify` 分布、`reverse` 反向、`size` 数组（横向/纵向两值）、`fill`/`fill-ratio` 填满、响应式断点简写（`direction="column md:row"`）；新增 **oas-compact**（相邻表单控件贴边合框：`vertical`/`disabled`/`block`）
- divider：`variant` 四线型（solid/dashed/dotted/double）、`inset`/`middle` 缩进、`size` 三档间距、`strong` 强调文字、6 个 CSS 变量开口、vertical 在 flex/grid 容器自动撑满
- link：`underline` 三态（hover 默认/always/never）、`icon` + `icon-position`、`external`（自动 target/rel/外链图标）、`rel` 安全自动补、`info` 语义色、`underline-offset`/`underline-color` 变量开口
- typography：修饰六布尔（strong/mark/code/underline/delete/italic）、`tag` 换标签、`depth` 三档弱化、`line-clamp` 多行省略、`copy-text` 自定义复制内容、`ellipsis-suffix` 后缀保留、`actions` 操作条（slot + `actions-position`）
- kbd：`variant` 四形态（raised/outline/subtle/plain）、`size` 三档、`color` 统一协议
- label：`error` 红字、`disabled` 灰化、`colon` 冒号、`color`、tooltip 组合演示（oas-tooltip 套 label）
- visually-hidden：`focusable` 焦点显形（skip-link 场景）
- code：`inline` 行内代码（等宽浅底小框 + 高亮）、`word-wrap` 换行、`trim` 去首尾空白（默认 true）、`size` 四档（inline 语境）、`variant` 四形态（subtle/outline/plain/solid）、`color` 统一协议
- table：`size` 密度档位（small/medium/large，CSS 变量开口）
- 展示型组件字号继承：A 类跟随外层 / B 类组件级变量开口（11 组件）
- 无障碍体系：对比度审计换自实现的感知对比度算法（不再用比值法判文字可读性）、`-text` 达标 token 体系（22 预设/语义文字变体）、color 属性统一协议（11 预设名 + 任意 CSS 色值）
- 官网首页 v2：hero oas-table 标志性 demo + 场景卡 + HTML 代码速览 + 真实 perf 数据 + CTA，H05 深色沉浸风格

### 修复

- dark 主题中间调语义色不达标：primary `#4d9fff`→`#9ecdff`、danger `#f87171`→`#fbb2b2`（粉彩亮化 + 深字，感知对比度达标），hover/active 反转为提亮
- typography 省略约束链（actions 引入 .wrap 层致 max-width 参照落空）、code 修饰内联框居中
- link 下划线简写重置颜色（text-decoration 简写把 decoration-color 重置回 currentColor，改长写）
- button：solid primary hover/active/选中背景被自定义底色规则压死、href anchor 静止态选中色、icon-only 等宽
- icon：宿主 reset 防御（slot 不出盒 + 克隆表现属性）、inline-flex 收缩包裹防垂直偏心
- 首页 SPA 导航回首页滚动入场动画失效（observer 单例复用）
- kbd/typography slotchange 监听注册 onCleanup 防断开泄漏

### 文档

- basic 族 12 件 demo 中英双版全量补齐（新增能力全覆盖）
- 35 条 API 空描述补录（divider/kbd/label/link/typography）
- ui-spec §4.1 color 属性统一协议 + 色表同步

## [2.0.0] - 2026-08-17

### 新增

- upload：`list-type="picture-card/picture"` 照片墙 + 拖拽上传补全 + `oas-exceed`（超数提示）/ `oas-preview`（预览）插槽
- date-picker：`shortcuts` 快捷选项 / `disabled-date` 禁用日期 / `multiple` 多选
- select：自定义渲染（`oas-option-render` / `oas-tag-render`）+ 虚拟滚动
- form：`inline` 行内布局
- table：行内编辑 + 吸顶行
- modal：全屏模式 + 命令式确认（loading）
- card：封面 / 操作区 / hoverable / clickable
- badge：缎带 ribbon 角标
- avatar：徽标 + fallback
- tree：自定义节点 + 目录模式
- image：懒加载
- transfer：搜索 / 单向模式 / 虚拟滚动
- notification：进度条 / 可滚动
- slider：输入联动 / 自定义滑块 / reverse / range
- calendar：自定义单元格 / 月年模式切换
- message：分组 / 更新
- tabs：动态增删 + 图标
- steps：点状 / 导航模式
- breadcrumb：折叠 / 省略

### 修复

- tree 自定义节点在 Vue CSR 下空白（Chromium `insertBefore` 直插 template 不填充 content，`slotTemplateFragment` 回退读 childNodes，dev+SSG 双形态渲染）
- tooltip/popover 箭头 4 placement 定位修正（CSS + 几何 left/right 边框对）
- tree 自定义节点 SVG 补 `width/height` 属性（light DOM style 不穿透 shadow DOM，无属性时撑满容器）+ label 最小宽度加固
- upload 预览浮层拦截全页指针、ssr-dsd 水合回归、e2e 异步渲染 flaky 等测试链修复

### 文档

- 指南 CDN 引入示例修正（中英双版）

## [1.9.1] - 2026-08-13

### 工程

- 文档站接入 Google Analytics（head 注入 gtag + SPA 路由 `onAfterRouteChange` page_view）

### 修复

- GA pageerror：`enhanceApp` 注入的是 vitepress Router（无 vue-router 的 `afterEach`），改用 `onAfterRouteChange`
- 类名规范化 `OAStour` → `OASTour`（PascalCase）

## [1.9.0] - 2026-08-12

### 新增

- `@oas-ui/ssr` 渲染器包：`renderToString(tag, attrs, slotHTML, options)` 输出 Declarative Shadow DOM（DSD）静态快照；`@oas-ui/ui` 新增 Node-safe `ssr` 子路径导出（不执行 `customElements.define`、不触碰 DOM API）
- DSD 支持全链：基类复用 declarative shadow root、真水合（指纹判定 + hydrate 接管，DOM 引用保持，误判回退重渲染）、测量组件首帧闪动治理、数据组件声明式 JSON 通道（table/tree/select）、嵌套组件递归序列化、SSR 白名单全量覆盖 123/124 tag（表单/反馈/数据展示/导航布局/基础组件五批推进）
- `oas-form-item` 组件 + `oas-form` 栅格布局（`layout="grid"`/`gap`/`label-align`/`label-width`，错误提示收编 form-item，裸字段向后兼容）
- size 尺寸档位扩展：三档 → 五档（xs=20px / small=24 / medium=32 / large=40 / xl=48px），button/tag/switch/space/spin 全档支持（spin 保留旧缩写别名）
- 主题 on-color token（`--oas-color-text-on-primary/success/warning/danger`），全库实心态硬编码白字改走 token（dark 深字对比度 ≥4.5）
- `dist/cdn.js` 单文件 IIFE bundle（gzip ~116KB）CDN 三行引入可用；theme 包根 index.css 直引
- 9 个表单控件 `focus()` 委托（form-item label 点击聚焦 shadow 主输入）
- `@oas-ui/nuxt`：Nuxt 3 module——`modules: ['@oas-ui/nuxt']` 开箱即用（Vite `vite:extendConfig` 注入 Vue `isCustomElement` 识别 oas-* + `@oas-ui/theme` 自动注入 `nuxt.options.css` + `renderOasToString`/`useOasRender` SSR helper 自动导入）
- `@oas-ui/next`：Next.js App Router 集成——RSC `<OasComponent>`（`@oas-ui/next/server`）服务端产 DSD 快照（dangerouslySetInnerHTML 进 SSR 输出流）+ `<OasRegistry>` "use client" 客户端注册引导 + `renderOas` 纯逻辑包装（attrs 值自动序列化）

### 变更

- select 多选标签默认换行自适应高度，折叠由 `max-tag-count` 显式启用
- slider 补 Firefox 轨道伪元素（`::-moz-range-track/thumb`）
- 多级子菜单视口边界翻转（menu/dropdown/context-menu/menubar，flip-left/flip-right/flip-up）
- rate 半选改 clip-path 半黄半灰垂直分割
- scroll-area 补 thumb 拖拽 + 横向滚轮接管；virtual-list/tree 修复滚轮"一下到底"
- theme CSS 单源化（canonical 收束为包根 index.css）
- SSR 指南转正（摘"实验"标签）、快速开始补浏览器基线声明、核心规则改 ::: danger 容器

### 修复

- DSD 水合动态内容重复渲染（rate/dynamic-input/log/marquee）
- alert 关闭不隐藏（`:host([hidden])` 补位，全库排查）、result 状态图标不随 status 更新、transfer 缺 observedAttributes、textarea autosize 首帧闪动、组件 id 快照确定性
- slider Firefox 轨道不可见（补 `::-moz-range-*` 伪元素）、select 多选折叠吞值（非法 size 回落告警）

## [1.8.0] - 2026-08-11 (internal)

> 内部功能块版本：通用组件 100% 覆盖收口（combobox 落地），仅推进至 tag、未发 npm（随 v1.9.0 一并公开发布）。含 v1.1~v1.7 组件的能力补齐与复核修复批次、文档站中英双语与完善批。

### 新增

- 新增 combobox：可过滤单选组合框——输入框即控件、子串过滤、键盘导航（↑↓/Enter/Esc）、受控、`clearable`/`loading`/`empty`/`disabled`，事件 `oas-change`/`oas-input`/`oas-clear`，全 ARIA 规范（combobox/listbox/option/activedescendant）
- input：`show-password`/`show-count`；select：分组、可清空、远程搜索、多选标签折叠 +N、允许创建；button：`block`/`round`/`ghost`/`width`/`icon`；modal：`centered`/`draggable`
- tabs：`closable`/`badge`/`tab-position`（上/下/左/右）；pagination：`show-total`/`page-sizes`/`jumper`；switch：`checked-text`/`size`/`color`/`allow-clear`；rate：自定义图标
- table：`stripe`/`bordered`/`summary`/可展开行/树形数据/lazy 懒加载/`draggable` 拖拽；tree：lazy 懒加载；steps：每步状态/可点击；drawer：宽度尺寸；slider：刻度；empty：自定义插画；chart：area/donut/stacked-bar 类型
- 补 marquee/carousel/card/list/tag 内容形态 demo（图片墙/图片轮播/封面/图文/图标标签）
- 文档站 114 个组件参考页英文版 + 全部 demo 示例文本英文化（中文能力演示刻意保留）；EN 侧栏指向 `/en/components/*`
- 文档站本地搜索（中英双索引）+ 组件总览页（中英，7 分组）+ CHANGELOG 页（include 根 CHANGELOG.md）+ icon 图标墙
- 文档站示例代码 Shiki 语法高亮（懒加载 + 暗色适配）；侧栏组件分组收起展开
- 文档站语言切换统一走内置 locales 下拉（路由驱动 + `setLocale` 同步组件内置文案）

### 修复

- 修复 Vue 宿主下 property 劫持导致的数据型组件异常（table 同类问题全仓排查修复）
- 修复 table：SPA 导航下无数据、滚动刷新弹回顶、固定列表头被正文覆盖
- 修复 tree 虚拟模式行样式全丢（`::part` 后链后代选择器不支持）、virtual-list 视口高度与 items 赋值竞态、timeline 圆线不对齐
- 修复 select 下拉锚定到页面底部、多选标签换行/箭头漂浮、clear-btn 嵌套解析问题
- 修复 date-picker/time-picker 弹层定位逃逸出 shadow 落到页面底部
- 修复 backdrop 锁滚动导致开合遮罩页面位移（最终改为拦截滚动行为方案，滚动条保留则视口宽度不变）
- 修复 switch 带文案时滑块被遮、button ghost success/warning 文字对比度、tabs 可关闭项嵌套交互违规
- 修复 button-group 纵向布局失效、tag hover 不可读、link 视觉问题

## [1.7.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 theme-editor：主题 token 编辑面板——读取 `--oas-*` 变量集实时预览，导出主题 JSON，与 config-provider 的 theme 注入打通（改值即时生效到子树）
- 新增 bottom-navigation：移动端底部导航，`role="tablist"` + 键盘左右切换 + `aria-selected`
- 新增 sidebar：可折叠侧栏，`collapsed` 收窄图标态、移动端抽屉态、点击外部收起
- 新增 container：定宽居中容器，`size`（xs~xl/full）/`center`/`padding`，逻辑 CSS 属性（RTL 合规）

## [1.6.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 chart：图表（折线/柱状/饼/面积/环形/堆叠柱，数据更新动画）
- 新增 code：代码展示（语言高亮、行号、复制按钮）
- 新增 log：日志滚动视图（追加后自动滚到底，仅用户未上翻时）
- 新增 marquee：跑马灯（`speed`/`pause-on-hover`，尊重 `prefers-reduced-motion`）
- 新增 number-animation：数字滚动动画（rAF 清理无泄漏）
- 新增 gradient-text：文字渐变着色
- 新增 equation：数学公式渲染
- 新增 aspect-ratio：宽高比容器（无内容仍保比例占位）
- 新增 masonry：瀑布流布局（CSS columns 实现）
- 新增 comment：评论（作者头像/内容/时间/操作区，纯展示）

## [1.5.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 command：命令面板——搜索过滤、↑↓ 选择、Enter 执行、Esc 关闭、焦点陷阱 + 打开自动聚焦
- 新增 menubar：应用菜单栏，方向键 + Alt 访问键导航
- 新增 navigation-menu：多级导航栏，悬停/键盘展开子菜单
- 新增 toolbar：工具按钮组（roving tabindex）
- 新增 scroll-area：自定义滚动条（细条 + hover 变粗），`oas-scroll` 事件
- 新增 toggle-group：单选/多选开关组（radio/checkbox 语义，受控）
- 新增 speed-dial：悬浮主按钮 + 展开子动作（`aria-expanded`，点击外部收起）
- 新增 toast：命令式 API `toast.success/error/warning/info/loading()` + `toast.promise()`，返回句柄 `.close()`，支持 `action`/`duration`/`position`，loading 态不可关
- 新增 snackbar：底部提示条，`open`/`message`/`action-text`/`duration`/`direction`，堆叠上限 3，无 action 走 `role="status"`
- 新增 backdrop：全屏遮罩，`transparent`/`blur`/`lock-scroll`，`oas-click` 事件，关闭即卸载节点（零孤儿 DOM）

## [1.4.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 virtual-list：定高虚拟列表（视口窗口渲染 + 首尾 padding 占位 + 滚动节流），供 table/tree/select 复用
- 新增 qrcode：二维码（`value`/`size`/`error-correction`）
- 新增 watermark：水印（`text`/`image`/`opacity`/`repeat`，`pointer-events:none` 不拦截交互）
- 新增 ellipsis：文本省略（多行截断、仅溢出时挂 tooltip 展示全文、`expandable` 展开/收起，零孤儿浮层）
- table 增强：固定列（left/right）+ 表头吸顶 + 虚拟滚动，与排序/分页/多选不冲突
- tree 增强：大数据量虚拟化渲染（复用 virtual-list），展开状态保持
- image 增强：`preview` 图片放大预览——点击放大 + 缩放/旋转/下载 + Esc 关闭 + 焦点陷阱，`oas-preview` 事件
- progress 增强：`type="circle"` 环形进度（`size`/`stroke-width`/`show-text`，`role="progressbar"`），整环 success/error 变色

## [1.3.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 upload：文件上传（原生 input + 拖拽区 + 进度），`accept`/`multiple`/`max`/`auto-upload`，事件 `oas-change`/`oas-remove`/`oas-upload`
- 新增 transfer：穿梭框（左右双面板 + 穿梭按钮 + 搜索，键盘方向键移动）
- 新增 mentions：@ 提及（浮层建议、↑↓ 选择 Enter 插入，复用 popover 定位）
- 新增 color-picker：颜色选择器（色板 + 饱和度盘，`preset` 预设色，键盘 ↑↓ 调亮度）
- 新增 toggle-button：切换按钮（`aria-pressed`）
- 新增 pin-input：逐位输入（自动换位、粘贴分发、Backspace 回退、`mask`），事件 `oas-input`/`oas-change`/`oas-complete`
- 新增 dynamic-input：动态增删行输入（`min`/`max`/`default-value`，受控/非受控双模式）
- 新增 dynamic-tags：动态标签输入（Enter/逗号提交、空输入 Backspace 删末 tag、重复提示）
- 新增 editable：行内编辑（Enter 提交、Esc 还原失焦、空值提交还原旧值默认非破坏）
- input 增强：`addon-before`/`addon-after`（addon 文案块）、`prefix-icon`/`suffix-icon`（图标名），独立 `::part(prepend/append)`
- textarea 增强：`autosize` 高度自适应（规范命名，保留 `auto-height` 兼容）+ `min-rows`/`max-rows` 边界，超限出滚动条

## [1.2.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 date-picker：日期选择器（date/daterange/month/datetime 四种类型），`format`/`min`/`max`/`placeholder`，日期网格键盘导航、`Intl.DateTimeFormat` locale 感知格式化
- 新增 time-picker：时间选择器（`format`/`step`，滚轮列表或数字输入，↑↓ 调整 Enter 确认）
- 新增 calendar：日历（月/年模式、`disabled-date` 回调、`show-week-number`、今天快捷）
- 新增 countdown：倒计时（毫秒值 + `format`，`oas-finish` 事件，timer 无泄漏）
- 新增 statistic：数值统计（`precision`/`prefix`/`suffix`/`group-separator`/`loading`，`Intl.NumberFormat` locale 感知）

## [1.1.0] - 2026-08-09 (internal)

> 内部功能块版本：未发 npm（随 v1.9.0 一并公开发布）。

### 新增

- 新增 button-group：按钮组——`type`/`size` 透传子按钮、`vertical` 纵向堆叠（圆角合并）、`value`+`multiple` 选值组（单选/多选）、`disabled`，事件 `oas-change`
- 新增 label：标签——`for` 点击聚焦目标控件、`required` 星号、`position`（before/after）
- 新增 kbd：键盘按键显示——`keys` 空格分隔自动渲染多块 + 加号连接
- 新增 visually-hidden：视觉隐藏但屏幕阅读器可读/可复制的容器
- flex 增强：`wrap`、`align`/`justify` 枚举补全、`vertical`（=Stack 简写，Stack 由 flex 覆盖不单列）
- grid 增强：`columns`（simple-grid 自动布局）+ `gap`，与 Grid/GridItem 并存不冲突
- tag 增强：`chip` 胶囊形态 + `clickable` 整签可点（`oas-click` 事件）
- 文档站导航栏新增全局语言切换（zh-CN/EN，`setLocale` 全局生效）

## [1.0.0] - 2026-08-08

### 新增

**发布**

- 正式发布 `@oas-ui/ui`、`@oas-ui/core`、`@oas-ui/theme`、`@oas-ui/icons` 至 npm
- 文档站上线 + 快速开始（三行引入）、SSR 边界策略文档
- 开源协议采用双许可（MIT OR Apache-2.0）

**主题与无障碍（v0.9.0）**

- 内置 light / dark / high-contrast 三套主题，`data-theme` 切换
- CSS 变量覆盖自定义主题指南
- React / Vue 双宿主 playground

**数据展示（v0.8.0）**

- 新增 Table（排序/行选中/空态）、Tree（展开/选中/多选）、Card、Avatar、Image、Collapse、Descriptions、Timeline、List、Carousel

**导航与布局（v0.7.0）**

- 新增 Tabs、Pagination、Steps、Segmented、Affix、Splitter、Flex、PageHeader、FloatButton、Layout、Grid

**浮层与导航（v0.6.0）**

- 浮层定位引擎（flip/视口避让）
- 新增 Tooltip、Popover、Menu、Dropdown、ContextMenu、HoverCard、Breadcrumb、BackTop、Anchor、Tour

**反馈（v0.5.0）**

- 浮层管理器（z-index 分级、外部点击）
- 新增 Message、Notification、Modal、Confirm、Drawer、Popconfirm、Alert、Progress、LoadingBar、Spin、Skeleton、Empty、Result
- 命令式 API：`confirm()` / `message()` / `notification()` / `loadingBar()`

**表单 II（v0.4.0）**

- 新增 Select、AutoComplete、Cascader、TreeSelect、Form（原生 form + 校验）

**表单 I（v0.3.0）**

- 新增 Input、Textarea、Checkbox、Radio、Switch、Slider、InputNumber、Rate

**基础（v0.2.0 / v0.1.0）**

- 基础运行时 `@oas-ui/core`、主题 token、图标库
- 新增 Button、Icon、Tag、Badge、Space、Divider、Link、Typography

[2.6.6]: https://github.com/openappsys/oas-ui/compare/v2.6.5...v2.6.6
[2.6.5]: https://github.com/openappsys/oas-ui/compare/v2.6.4...v2.6.5
[2.6.4]: https://github.com/openappsys/oas-ui/compare/v2.6.3...v2.6.4
[2.6.3]: https://github.com/openappsys/oas-ui/compare/v2.6.2...v2.6.3
[2.6.2]: https://github.com/openappsys/oas-ui/compare/v2.6.1...v2.6.2
[2.6.1]: https://github.com/openappsys/oas-ui/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/openappsys/oas-ui/releases/tag/v2.6.0
[2.5.9]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.9
[2.5.8]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.8
[2.5.7]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.7
[2.5.6]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.6
[2.5.5]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.5
[2.5.4]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.4
[2.5.3]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.3
[2.5.2]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.2
[2.5.1]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.1
[2.5.0]: https://github.com/openappsys/oas-ui/releases/tag/v2.5.0
[2.4.1]: https://github.com/openappsys/oas-ui/releases/tag/v2.4.1
[2.4.0]: https://github.com/openappsys/oas-ui/releases/tag/v2.4.0
[2.3.2]: https://github.com/openappsys/oas-ui/releases/tag/v2.3.2
[2.3.1]: https://github.com/openappsys/oas-ui/releases/tag/v2.3.1
[2.3.0]: https://github.com/openappsys/oas-ui/releases/tag/v2.3.0
[2.2.9]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.9
[2.2.8]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.8
[2.2.7]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.7
[2.2.6]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.6
[2.2.5]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.5
[2.2.4]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.4
[2.2.3]: https://github.com/openappsys/oas-ui/releases/tag/v2.2.3
[2.1.5]: https://github.com/openappsys/oas-ui/releases/tag/v2.1.5
[2.1.4]: https://github.com/openappsys/oas-ui/releases/tag/v2.1.4
[2.1.3]: https://github.com/openappsys/oas-ui/releases/tag/v2.1.3
[2.1.2]: https://github.com/openappsys/oas-ui/releases/tag/v2.1.2
[2.1.1]: https://github.com/openappsys/oas-ui/releases/tag/v2.1.1
[2.1.0]: https://github.com/openappsys/oas-ui/releases/tag/v2.1.0
[2.0.0]: https://github.com/openappsys/oas-ui/releases/tag/v2.0.0
[1.9.1]: https://github.com/openappsys/oas-ui/releases/tag/v1.9.1
[1.9.0]: https://github.com/openappsys/oas-ui/releases/tag/v1.9.0
[1.0.0]: https://github.com/openappsys/oas-ui/releases/tag/v1.0.0
[1.1.0]: https://github.com/openappsys/oas-ui/tree/v1.1.0
[1.2.0]: https://github.com/openappsys/oas-ui/tree/v1.2.0
[1.3.0]: https://github.com/openappsys/oas-ui/tree/v1.3.0
[1.4.0]: https://github.com/openappsys/oas-ui/tree/v1.4.0
[1.5.0]: https://github.com/openappsys/oas-ui/tree/v1.5.0
[1.6.0]: https://github.com/openappsys/oas-ui/tree/v1.6.0
[1.7.0]: https://github.com/openappsys/oas-ui/tree/v1.7.0
[1.8.0]: https://github.com/openappsys/oas-ui/tree/v1.8.0

- **`oas-message-actions`（conversation 族）**：消息操作条，JSON actions 支持复制/重试/编辑/重新生成/分支/反馈等；只派发 `oas-action`（detail `{ key, messageId }`），不内置会话状态。
- **`oas-tool-call`（conversation 族）**：工具调用卡片，展示名称/摘要/运行状态/参数/结果，默认折叠并派发 `oas-toggle`；只展示宿主数据，不执行工具、不注入 HTML。
