# OAS-UI 工程规范（Engineering）

> 本文档规定开发流程、测试策略与验收纪律。AI 辅助与人类协作均遵守。

## 1. 工作流：TDD（RED → GREEN → REFACTOR）

- 每个组件/特性先写失败的测试（RED），再实现到通过（GREEN），再重构
- 测试先行顺序：**事件/行为测试 → 状态矩阵 → 视觉基线**（越早暴露契约越稳）
- 复杂交互（浮层定位、焦点陷阱、键盘流）先写行为测试再写实现，禁止"先写码后补测"

## 2. 测试策略（分层）

| 层       | 工具/环境                             | 覆盖内容                                                                      | 命令                                |
| -------- | ------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------- |
| 单测     | Vitest + happy-dom                    | 属性映射、事件派发、state 转移、边界态（disabled/empty/loading）、受控/非受控 | `pnpm test`                         |
| 行为测试 | Vitest + happy-dom                    | 键盘导航、焦点陷阱、浮层定位、表单校验                                        | `pnpm test`                         |
| 视觉回归 | Playwright（chromium + firefox 抽样） | 每组件各状态 light/dark 截图基线                                              | `pnpm test:e2e`                     |
| 无障碍   | Playwright + axe-core + NVDA（本地）  | 键盘流 + ARIA + 无违规断言 + 真实读屏朗读断言（`pnpm a11y:nvda`，opt-in，本地需 NVDA） | `pnpm test:e2e`                     |
| 互操作   | playground                            | React / Vue 宿主事件/属性桥接                                                 | `packages/playground` 手动 dev 验证 |

**命名约定**：组件单测 `packages/ui/src/<组>/<组件>/oas-xxx.test.ts`（Vitest + happy-dom）；e2e spec 集中在 `packages/ui/*.spec.ts`，按职责命名：`a11y.spec.ts`（axe 审计 + 感知对比度门禁）、`smoke.spec.ts`（全页渲染无 JS 错误/告警）、`console-sweep.spec.ts`（每页 console 零告警零报错门禁）、`qa-regression/`（历次复核缺陷固化回归，按组件一文件：`qa-regression/<组件>.spec.ts`，跨组件/全局场景进 `misc.spec.ts`，共享工具在 `helpers.ts`；覆盖选中态可见性/纵向布局/圆角合并/hover 可读性/addon 属性存活/点击不滚动/demo 事件反馈）、`dark.spec.ts`（暗色冒烟）、`demo.spec.ts`/`code.spec.ts`（demo 渲染与示例代码）、`interaction.spec.ts`/`onoas*.spec.ts`（交互/事件绑定）、`visual.spec.ts`（全页截图）。qa-regression 按组件拆文件是 Playwright 文件级并行的要求：单巨石文件只能独占一个 worker 串行执行，拆开后多 worker 真并行。DSD 验收 spec 例外地在 `packages/ssr/ssr-dsd.spec.ts`：渲染器在 ssr 侧、被验组件库在 ui 侧，依赖方向为 ssr → ui，放 ui 会形成构建环；Playwright 的 `testDir` 为 `packages/`，该 spec 同样进 chromium 全量（firefox 抽样面不变）。

**废弃 API 台账**：`docs/deprecations.json` 是别名/事件双发/已移除墓碑的唯一机器可读来源；`pnpm deprecations:gen` 生成 `docs/deprecations.md`，`pnpm deprecations:check` 校验 `normalizeLegacyAlias` 调用、canonical 存在性与 removeIn 版本纪律。移除版本由用户定，AI 不擅自填写或执行移除。removeIn 默认必须是高于当前版本的 major；**唯一豁免**是 `package-export` 面经用户批准携带 `minorException`（必填非空 approvedBy 与 reason）的「经批准的非 major 提升」——仅限同 major 且严格高于当前版本的合法 x.y.z（兼容 patch 与 minor 提升；先例：`data/table/core` 别名于 2.6.5 删除）；组件 API 面的 minor/patch 移除一律拒绝，判定规则自测 `pnpm deprecations:test`（已接入 CI）。

**断言质量审计**：`pnpm qa:audit` 输出无 `expect` 文件、无条件 `test.skip(true)`、固定 `waitForTimeout`、弱断言、事件只断 length 与 **OS 派生绝对量断言**（scroll 偏移/rect 绝对坐标/计数常数——跨 OS 失配实发教训，2026-11-02 新增维度）的分布；`pnpm qa:audit:check` 以当前基线为上限，新增假绿或等待膨胀会红灯。各维度独立设限（`--max-wait` / `--max-weak` / `--max-event-len` / `--max-os-absolute`，默认 26 / 0 / 105 / 77，2026-11-14 收口后口径；计数维度已覆盖 `.length` / `.count()` 形态，77 = 数据驱动计数 73 + px 固定布局窗口计数 4，均与字体度量无关）。**阈值是防增量，不是要求清零**——wait/osAbsolute 阈值等于实测存量（零余量），任何新增即红灯；eventLen 仍保留余量；确属合理新增才调阈值，并在提交说明写清理由，**不得每批静默抬阈值**。它不是覆盖率替代品，只负责让“测了但没断言”可见。

**源码守卫（2026-11-16 新增，同属 qa:audit:check 阈值模式）**：扫描 `packages/ui/src` 非测试源码的增量劣化，检测实现集中在 `scripts/qa/hygiene-guards.mjs`（用例同目录 `hygiene-guards.test.mjs`），`qa:audit:check` 只负责调用、例外过滤、报告与阈值。**全部维度只读**：不修改产品源码、不自动写例外或基线、不做自动修复；阈值默认 0 = 零增量，各维度独立设限（`--max-color-literal` / `--max-type-escape` / `--max-console-log` / `--max-unused-css-class` / `--max-magic-spacing` / `--max-twin-predicate`，默认全 0），确属合理新增才调阈值并在提交说明写清理由。例外一律精确到文件与定位（`line` 或 `snippet` / 类名 / 属性值 / 判定原文 + 副本数）并强制 `reason`，整文件豁免不允许；**（`line` / `snippet` 二选一的维度）只有 `snippet` 漂移安全，定位优先用它**——行号会随文件上方增删代码漂移，可能错配到同一行号的新命中或直接报陈旧，`snippet` 则是行内 trim 后文本的子串匹配（不跨行）。一条例外只消费一条命中，不再命中报「陈旧例外」须删除（check 与诊断模式都提示，不单独 fail）。

- **硬编码色值**（`colorLiteral`）：hex / rgb(a) 字面量；颜色只走 CSS 变量 token 是硬规，合法项如 ANSI 固有调色板、取色器颜色数学、码默认可扫色、遮罩/阴影语义色等逐条带 reason 登记在 `scripts/qa/color-literal-exceptions.json`（`line` 或 `snippet`，定位口径见上）；未登记即红灯。
- **类型逃逸**（`typeEscape`）：`as any` / `: any` / `any[]` / `Record<string, any>` / `@ts-ignore` / `@ts-expect-error`，基线 0 → 阈值 0；建议改 unknown / 具体类型 / 泛型。
- **console.log 残留**（`consoleLog`）：`console.warn/error` 与 `devWarn` 允许，基线 0 → 阈值 0；建议改 devWarn。
- **未使用 CSS 类**（`unusedCssClass`）：组件 `STYLE` 模板里定义但任何 DOM 路径都不会应用的类选择器。使用源覆盖 class 属性（含 `${}` 插值）/ classList / className 与 `setAttribute('class')` 语句域 / querySelector 契约 / class 数组（含类型标注与 push）/ union 枚举字面量 / 拼接前缀（`tok-${kind}` 同型）；作用域 = 组件目录树 + shared/overlay/根全局，shared/overlay/根的定义以全仓为使用源；测试文件参与使用统计但不靠测试兜底——真实使用必须能在上述上下文中指认，指认不出的报候选。真实候选逐条带 reason 登记在 `scripts/qa/unused-css-class-exceptions.json`（file + class 精确匹配）。低误报边界：具名 helper 第二参数类名（`createIcon(name, 'arrow')` 同型）不做调用点数据流追踪——有测试断言覆盖的可被使用源自动指认，无测试断言覆盖时登记例外；union 规则只认单行单表达式，object 类型别名不纳入（防跨语句吞文本漏检），多行 union 不纳入扫描、需要时改单行或登记例外；样式模板提取（`extractCssBlocks`）只认 `const|let|var <名> = ...` 模板声明形态——带类型标注的常量（`const X: string = ...`）、类字段（`static X = ...` / 实例字段 `X = ...`）与 String.raw 包裹的模板暂不扫描（宁可少报，不把非样式模板误认成 CSS 块）。
- **魔法间距**（`magicSpacing`）：只扫 margin / padding / gap（含逻辑子属性与 row-gap / column-gap、grid-gap 别名）声明里的**直接**非零 px；`var()` / `calc()` / `clamp()` / `min()` / `max()` / `env()` 包裹的长度整体剔除后再找 px，所以 `var(--oas-space-2, 8px)`（token 回退）与 `calc(100% - 4px)`（相对计算）都不命中；`0` / `0px`、百分比 / em / rem、边框 / 定位 / 宽高 / 字号不在范围；样式模板里 `${}` 插值被剔除，动态值不命中。已知边界：自定义属性声明（`--x: 3px`）、模板 HTML 内联 `style="margin: 4px"` 与 JS 内联声明 `style.cssText = 'margin: 4px'` 都不在扫描范围（前者是 token 定义位，后两者应改写为类规则）；样式模板提取沿用 `extractCssBlocks` 的局限——带类型标注常量、类字段（static / 实例）与 String.raw 包裹的模板不扫描（见「未使用 CSS 类」）。真实候选（命中区几何、光学对齐、边框接缝抵消、小于最小 token 档的微调）逐条带 reason 登记在 `scripts/qa/magic-spacing-exceptions.json`（file + property + value）。
- **孪生协议判定**（`twinPredicate`）：有界词法扫描提取 `if (...)` / `return <expr>` 及其顶层三元条件位里的**复合布尔判定**——表达式根（剥冗余括号、允许整体取反）必须是 `&&` / `||`，且含协议原子调用 `getAttr` / `hasAttr` / `getAttribute` / `hasAttribute`；单原子守卫、普通 `if (x)` / `if (a && b)`、数值/字符串兜底（`getAttr('height', '320') || 320` 同型）不命中。归一化只折叠代码位空白并剥冗余外层括号（字符串内容原样保留），**不做模糊相似度**——参数不同、操作数顺序不同、`!(a && b)` 与 `a && b` 都不算重复；同一归一化文本跨函数或跨文件出现才报。已知边界：只取 `if (...)` 与 `return <expr>` 两个位置（含其中的顶层三元条件位）——变量初始化赋值（`const x = a && b`）与赋值/实参里的三元条件位（`const x = a && b ? c : d`）整体不在提取范围；表达式体箭头（`() => expr`）的表达式体不是 `if`/`return` 位置，其内部判定不单独成为候选；有界词法扫描不引 TypeScript 编译器（也不起子进程、不建虚拟文件系统），不平衡括号/未闭合字符串等残缺输入安全跳过。真实候选逐条带 reason 登记在 `scripts/qa/twin-predicate-exceptions.json`（file + predicate + count）；**`count` 是防复制机制**——它必须等于当前文件内的出现次数，一条例外只放行那一条聚合命中、不是整文件豁免：同文件再复制一份副本会让 count 不再匹配，旧例外失效（报陈旧）且新副本重新红灯。当前例外表为空：既有候选已按组件抽具名 helper 消除（helper 内部用单原子 `if` / `return` 分支，避免把复合判定换个位置继续孪生）；新增命中应优先重构，确属合理保留才登记。

- **devWarn 文案**：告警文案就近组件（dev-only 通道，利于按需加载与上下文），只有完全相同的纯字符串字面量才抽共享常量/统一前缀通道；`hygiene-guards.test.mjs` 对真实仓库做零重复断言（模板插值、常量引用、注释与字符串内容不计），新增重复字面文案会红。

i18n 死键**不在此重复建设**：`packages/i18n/src/slices/completeness.test.ts` 的 `EXPECTED_DEAD` 已提供精确死键集合与「新增/缺失」双向断言（删旧添新但数量不变同样会红），`qa:audit` 不额外输出 i18n 维度。

**核文件行数防增量（2026-11-16 新增，同属 `qa:audit:check` 阈值模式）**：`packages/ui/src/data/table/oas-table.ts` 单文件承载 table 运行时，行数增长直接抬高维护成本，因此锁定人工承诺基线——`scripts/qa/core-growth-baseline.json` 的 `oasTableCoreLines` 上限基线（基线当前 8336 行，`oas-table.ts` 当前源码实测 8152 行、余量 184 行；行数口径 CRLF/LF 统一、末尾换行不计，与 `wc -l` 一致）：**相对基线上限只减不增**，超基线 1 行即红灯，报错提示「新逻辑外置到独立模块」。检查只读一次目标文件、纯行数比较，不做 AST 与历史探测，开销可忽略且结果确定；文件缺失或基线值非法直接报错，不静默放行。脚本**永不**写基线：自动降档会让门禁自我失效，自动抬档等于静默放行——确需调整只能人工改 JSON 并在提交说明写清理由，也**不得为凑绿删代码或注释**（行数下降应是外置重构的结果）。临时诊断用 `--max-table-core-lines <n>` 覆盖上限，不落盘、不改基线。

**Vitest 运行模式**：默认逐文件隔离（Vitest 5 + happy-dom，每文件独立环境）。**关闭隔离不可用（2026-09 尝试已回退）**：`poolOptions` 在 Vitest 4 已移除（曾被误设为 `poolOptions.forks.isolate=false`——死配置，全量仍逐文件建环境）；改顶层 `isolate: false` 真正关闭后，跨文件模块状态共享直接击穿 18 条测试（capability 注册表 late-join 污染 / vi.mock 的 computePositionMock 泄漏 / hover-card 计时态等）——本套件大量用例依赖「每文件全新模块图」（vi.mock 模块替换、能力注册表、locale 全局态、matchMedia 桩），为 ~15% 的 wall 节省逐个扶正不值得，已回退为默认隔离。后续若确需提速，先按「模块级全局态清单」（capability 注册表 / vi.mock / setLocale / 桩）逐类做环境自清理，再评估开关。**单测环境分流（`test.projects`）**：`vitest.config.ts` 分 `node`（纯逻辑：源码扫描/纯模型/纯算法/SSR 渲染）与 `dom`（happy-dom，默认）两个项目；`node` 只收显式白名单（`nodeOnlyTests`，逐文件核对 import 闭包不触及 DOM 全局并经全量实跑验证，含已带 `// @vitest-environment node` 标注的文件），配最小 `vitest.setup.node.ts`（仅注册内置图标集，保留与 DOM 环境一致的全局语义，不引入 window/Storage 兜底）；`dom` 排除该白名单、承接其余全部测试。**新增测试默认落 `dom`，零配置安全**——只有确认零 DOM 依赖且实跑通过的纯逻辑文件才可加入 `nodeOnlyTests`（`dom` 的 `exclude` 复用同一份名单）；两个项目可分别用 `pnpm vitest run --project=node` / `--project=dom` 独立运行。**CI worker 上限**：`vitest.config.ts` 仅当 `VITEST_MAX_WORKERS` 显式为正数时设 `test.maxWorkers = Math.floor(Number(...))`（未设或空串为 `undefined`，不按 `os.cpus()` 推算）。自托管 runner（self-hosted）多 job 共享单机时，可在 `pnpm test` **step 级 `env`** 按 `${{ runner.environment == 'self-hosted' && '3' || '' }}` 显式注入 `VITEST_MAX_WORKERS`（`runner.environment` 仅在 step 级上下文可用，不能用于 workflow 顶层或 job 级 `env`；`3` 为本仓 self-hosted 配置值，可按部署机核数调整），避免多 job 并发导致 CPU 超卖与调度抖动；GitHub 托管 runner（`github-hosted`）该变量为空串，`maxWorkers` 为 `undefined`，保持 Vitest 原生并发行为。

**跨浏览器覆盖**：全量 e2e 在 chromium 与 webkit 双引擎全量跑（webkit 覆盖 = 全部 qa-regression + 代表性页面 smoke + 跨引擎 DSD smoke，`forced-colors.spec.ts` 项目级排除——引擎不支持 forced-colors 模拟）；firefox 按抽样子集跑 `visual` / `smoke` / `qa-regression` 三个 spec，圈定逻辑在 `playwright.config.ts` 的 firefox project `testMatch`。抽样目的：暴露浏览器专有渲染/兼容问题，全量在 Firefox 上跑会翻倍耗时、不值得；交互密集或时序敏感的 spec（interaction/a11y/demo/onoas 等）不纳入——Firefox headless 时序差异可能引入 flaky，宁少勿滥。**所有新增 e2e 断言必须按语义不变量写**（元素关系、前后差值、DOM 现算期望值），不得写本机校准过的像素/计数常数，也不得以某引擎的数值反推容差（OS/引擎双维度的实发教训）。新增浏览器相关回归断言优先放进 `qa-regression/` 对应组件文件，自动纳入 firefox 抽样与 webkit 全量。

**长稳 soak**：`pnpm test:soak`（`scripts/e2e/soak.mjs`）对 flake 高发 spec（交互浮层/虚拟滚动/动画时序，默认 8 个）重复跑 N 轮（默认 3 轮、`--retries=0`、每轮独立端口与 `--output`），汇总轮次×用例矩阵与 flaky 清单到 `test-results/soak/`，任一轮失败或出现 flaky 即非零退出——单次 e2e 抓不到的时序/负载 flake 靠重复暴露。

**WebKit 已知引擎差异清单**（新增断言/交互时对照）：WebKit 不为非交互目标上的 tap 合成 `click`（依赖 document click 的交互需 pointerup 通道，外点关闭已统一）；`window.getSelection()` 不反映 shadow 树内选区且无 `ShadowRoot.getSelection()`；`getComputedStyle(el, pseudo)` 返回空声明；`page.emulateMedia({forcedColors})` 不支持；Tab 不遍历 `<a href>`；CDP 触屏与 forced-GC 类模拟不可用（既有 skip 门控）。

**e2e 耗时均衡分片（`--test-list` + 超大文件用例级拆分）**：CI 的 `e2e`（`docs-site` + `chromium` + `firefox`，6 片）与 `e2e-webkit`（`webkit`，4 片）不再用按文件顺序/数量切分的 `--shard=i/N`（大文件集中时片间墙钟倾斜），改由 `scripts/e2e/plan-shards.mjs`（便捷入口 `pnpm e2e:shards:plan --suite=main --shards=6`）先跑 `playwright test --list --reporter=json`，经 `parseListJsonDetailed` 收集 `(project, file)` 单元及每条用例的 `titlePath`（去掉文件 suite 层与 project 后的 describe 链 + spec.title），按 `scripts/e2e/shard-durations.json`（文件 key = `<project>::<packages 相对 POSIX 路径>`，单条用例 key = `<project>::<file>::<titleKey>`，`titleKey = titlePath.join(' > ')`，value = ms）做确定性 LPT 装箱 + 有界局部搜索（单点移动/成对交换，不掏空任何一片）。**超大文件自动拆分**：当某文件单元 `weightMs > max(60_000, 总权重/片数 × 0.35)` 时，`splitOversizedUnits` 将其展开为单条用例单元（单条权重优先查用例级历史，缺省回退 `文件权重 / 用例数`），清单拆分用例行统一写 `[project] › <file> › ...titlePath`（未拆分整文件行保持 `[project] > <file>`；Playwright `loadTestList` 逻辑为 `line.includes('›') ? '›' : '>'`，拆分用例采用原生 `›`（U+203A）分隔，既避免只写空格的 Malformed，又兼容标题内的 ASCII `>`，如 `expand>12`），避免巨型 spec 独占一片成为瓶颈。安全守卫（命中任一即保持整文件不拆）：任一 `titlePath` 段为空、首尾含空白、含 `›` / 换行，同文件存在重复 `titleKey`，或存在**严格段前缀重叠**（如 `test('A')` 与 `describe('A') > test('B')`——`loadTestList` 按段前缀匹配，`[project] › file › A` 会同时命中 `A` 与 `A › B` 导致双跑；段内字符串前缀如 `foo` / `foobar` 不受影响）；`CONTRAST_BASELINE === 'update'` 时的 `a11y.spec.ts` / `interactive-a11y.spec.ts`（写基线文件不可跨片并发）。无历史或脏数据（非有限正数）的文件单元按「同 project 历史单例均值 → 全局单例均值 → 1200ms」× 用例数兜底。**路径锚定与清单输出目录**：默认 `--durations`（`scripts/e2e/shard-durations.json`）与默认 `--out`（仓库根 `.e2e-shards/`，已入 `.gitignore`）均相对仓库根 `ROOT` 解析（与 `collectListJson` 的 `cwd: ROOT` 一致；显式传入的相对 `--durations` / `--out` 仍相对 `process.cwd()`）。清单目录**严禁放进 `test-results/`**——Playwright 每次真实启动（非 `--list`）会先清空 `outputDir`（默认 `test-results/`）再读取 `--test-list`，清单放其下会被先行删除报 ENOENT。fail closed 口径：`--list` 非零退出 / `errors` 非空 / 0 单元 / 单元数 < 片数（防空片假绿）/ `--shard` 越界均非零退出；`runPlan` 写盘前内置 `assertPlanCoverage` fail-closed 覆盖不变量（零丢失、零跨片重复、零未知、非空片），build 后亦可执行 `node scripts/e2e/plan-shards.mjs --suite=main --shards=6 --verify`（webkit 为 `--shards=4`）一键核验覆盖、陈旧单条 key 与重文件命中质量（默认纯内存校验不写盘、不生成 `.e2e-shards`，仅显式传 `--out` 时才写出清单）；`plan-shards.test.mjs` 固化「全部片清单展开用例集合 vs 全量 `--list` 零丢失零重复 + 逐片 `--list` 回喂核对」、隔离工程真实非 `--list` 执行核对，兼容 `release:check:test` 在 `pnpm build` 之前执行（纯函数与合成 `--list-json` 用例无条件照跑，依赖真实 `--list` 的用例在 workspace dist 未构建时显式跳过，build 后真跑全绿）；`<suite>-summary.json` 记录 `splitFiles` 及每片 `files`（跨 project 去重物理文件数）/ `projectFiles` / `units`（调度单元数）/ `tests` / `minutes`。**耗时基线滚动校准**：首版 `shard-durations.json` 由真实 CI 分片报告经一次性按分片中位数归一化生成（消除各片 CPU 争抢差异；用例耗时含重试累计，并映射 `--list` 真实 `titleKey`）；后续滚动校准使用 `node scripts/e2e/plan-shards.mjs --harvest=<片1/results.json>,<片2/results.json>,...`（可重复传 `--harvest`，逗号分隔亦可；`--meta-note` 可更新 `_meta.note`），按报告实际 `results[].duration` 累计（含重试，不重复计 steps），按 `(project, file)` 汇总文件总耗时，并对总耗时 > 60s 的重文件额外输出单条用例耗时（控制基线体积；重新收割到的文件会先清理其旧单条 key 防标题变更残留）合并写回基线；若某文件在基线中有单条 key 但本次 `--list` 命中率为 0，`runPlan` 会打印 warning 提示重跑 `--harvest`（仅文件级 0 命中告警，部分改名不阻断，防新增测试误红）；自测断言同样不对全局 `historyHitRate` 设硬阈值（新增无基线 spec 会稀释全局比率），改用 `computeBaselineHitQuality` 仅对基线已覆盖单元断言命中质量（已有文件键命中 100%、已有单条键重文件用例命中 > 90%，新增无基线文件不计入分母）；新增大量 spec 或升级浏览器/工具链后校准一次并提交。

**自托管 runner 并发预算**：GitHub 托管 runner 与自托管 runner 共用同一 workflow，不引入平台专用判断；仅以 step 级 `env` 中两端通用的标准表达式 `${{ runner.environment == 'self-hosted' && ... || '' }}` 区分是否注入显式并发预算。自托管 runner（self-hosted）多 job 共享单机时通过显式环境变量 `OAS_HOST_E2E_BUDGET`（全机 e2e worker 总预算）与 `VITEST_MAX_WORKERS`（单测 worker 上限）约束总并发，避免 CPU 超卖、外层 cgroup 节流与调度抖动。两种环境的真实并发口径：**GitHub 托管 runner**（`github-hosted`，每 job 独立 VM）注入空串，不注册槽位、不错峰，`--min-workers` / `--max-workers` 不介入，main 每片仍由 `playwright.config.ts` 取 4 workers、webkit 每片 2 workers（`E2E_WORKERS=2`），保持原有行为；**自托管 12 CPU 栈**在本仓 step env 显式配置 `OAS_HOST_E2E_BUDGET=12` 与 `VITEST_MAX_WORKERS=3`（仅为本仓部署机的配置值，可按部署机核数调整；浏览器用例含较多 rAF/定时器等待空窗，12 预算让 CPU 在等待期可被其他 worker 利用），由 `scripts/e2e/run-shard.mjs` 按活跃分片动态收敛：main 传 `--max-workers=3 --min-workers=2`，webkit 传 `--max-workers=2 --min-workers=1`。算术依据：`OAS_HOST_E2E_BUDGET=12` 为目标预算，`--min-workers=2` 保底在极端共存时允许全机约 14~16 workers（12 CPU 的 ~1.17~1.33 倍），利用浏览器 rAF/定时器等待空窗，同时保证 main 重片不跌破 2 workers；稳态 6 片×2=12 workers、4 片×3=12 workers 贴合 12 CPU；单片封顶 3 防先到者超抢；即使 10 片共存，保底 2 workers 下按极端争抢基线（116.34 worker-min/片）约 58min < `e2e` 100min 超时上限（1.7× 余量），`e2e-webkit` 超时 70min（1-worker 重片基线 47.52min + 安装构建，在 ~14~16 workers 争抢下留足余量，绿色运行零额外成本；不承诺脱离物理核数与活跃片数的固定分钟数）。执行流程：注册 `<suite>-<shard>` 心跳槽位（默认目录 `join(tmpdir(), 'oas-ui-e2e-host-budget')`，可用 `OAS_HOST_BUDGET_DIR` 覆盖；运行期每 15s 心跳，瞬时 JSON 损坏下一轮自愈重写，文件确已删除或被同 id 新进程接管才退场，退出/信号自动清理）→ 错峰等待（默认 `3000 + (shard-1)*500ms`，改善同批启动可见性，`--settle-ms` 可覆盖）→ 统计活跃分片数 → 注入 `E2E_WORKERS = min(maxWorkers, max(minWorkers, floor(budget / 活跃分片数)))`（`--min-workers` 默认 1，须满足 `1 ≤ minWorkers ≤ maxWorkers`，非法显式报错退出 1 且无槽位残留）。陈旧槽位（PID 已死 `ESRCH`，`EPERM` 视为存活，或心跳超 90s）自动清理。`OAS_HOST_E2E_BUDGET` 未设或为空串（GitHub 托管 runner、本地）时保持原有逻辑直接透传；非空但非有限正数（如 `10x` / `-1` / `0`）显式报错退出 1，不启动子进程。脚本为纯 Node + Playwright CLI 实现，不按托管平台分叉、不按 `os.cpus()` 自动推算。

**WebKit 与失败产物**：WebKit 全量套件在独立 `e2e-webkit` job 中安装并运行（4 分片，按耗时 LPT 均衡），不混入 Chromium/Firefox 分片；否则未安装 WebKit 的 runner 会让整个 shard 失败。WebKit 全量在本地全并发下对 rAF 采样类用例（marquee）更敏感，偶发假失败重试即过（本地默认并发上限 2026-11-17 由 12 降为 8；12 workers 全量实测每轮 1–2 个单点 flake，4 workers 零 flaky 但时长近翻倍）；CI 的 webkit 单分片 worker 封顶 2（`--max-workers=2`），并受 `OAS_HOST_E2E_BUDGET` 动态收敛，降低高并发抢 CPU 引发的时序抖动。CI 的 e2e job 在 `CI` 下启用 `trace: on-first-retry`、`screenshot: only-on-failure`，并上传 `playwright-report/`、`test-results/`（排除体积大的 `test-results/visual/**`），保留 7 天；本地默认关闭这些产物。

**厂商前缀样式通道：机制进 CI，引擎层不进 CI**：需要厂商前缀的样式（当前只有 backdrop 的模糊）一律走「**内联自定义属性 + 样式表标准/`-webkit-` 双规则**」形态，不写内联 vendor 属性——SSR 运行时 DOM 会丢弃内联 `-webkit-*`，只写内联标准+前缀属性会让 DSD 快照在**禁 JS 首帧**的老版本 Safari 上没有模糊。**覆盖边界**：单测锁**机制**（样式表含标准与 `-webkit-` 两条规则且同走 `var(--<组件>-*)` 变量通道、内联只写变量、不再写内联前缀属性）；**引擎层（前缀是否真被引擎接受）不在 CI 覆盖**——Chromium 已移除该前缀属性（前缀通道对它恒不生效），WebKit 在 Windows CI 上不可靠，为一条默认值不受影响的降级通道引入平台依赖不划算。**手工验证方法**（改这条通道前后各跑一次）：本地 WebKit（`npx playwright install webkit`）打开 backdrop 的**禁 JS 快照**（DSD 产物；或禁 JS 加载页面），在 `getComputedStyle(scrim)` 里核对 `-webkit-backdrop-filter` 的 computed 值 === 写入 `--oas-backdrop-blur` 的值；对照组不设置该变量时应为 `none`——正反两面都过才说明前缀通道真的通，只测正面会把「变量写了但前缀通道没生效」漏掉。

## 3. 组件开发清单（每个新组件必经）

- [ ] 确认 ROADMAP/PRD 有该组件条目（或先补 PRD，拒绝"顺手加组件"）
- [ ] 用 `pnpm scaffold:component --spec <spec.json> --dry-run` 生成源码/单测/qa/文档/注册入口骨架；spec 校验失败先修 spec
- [ ] 完成设计前必答清单（见 AGENTS.md）
- [ ] 写测试（先 RED）→ 实现（GREEN）
- [ ] 属性/事件对照 ui-spec.md 的命名与 state 矩阵自查
- [ ] 只走 JS property 的公开 API（回调/数组/对象）在源码加 `@apiProperty` 标记（见 §4 Property 通道），语料 `props` 分组补 zh/en 文案
- [ ] 视觉基线 + dark 主题截图确认
- [ ] **响应式选型口径**：组件内部适配（面板堆叠 / 紧凑密度 / 内嵌图文排布）是否该走容器查询 `@container`（按宿主容器宽度，而不是视口断点）？——凡「组件可被嵌入任意布局」的形态差异一律走容器查询：容器型挂**定宽容器节点**（block / 显式宽度，不挂 shrink-to-fit 内容节点，否则内容被 size containment 压塌）、必须 `container-name` 且查询带名（防多层嵌套误命中最近祖先）；视口断点只保留给页面骨架与用户偏好（暗色 / 打印 / reduced-motion）。命名容器与 `@container` 同名成对由 `style-conventions.test.ts` 守卫
- [ ] **移动交互触觉接线**：移动形态的离散落定事件（按键真正产生输入 / 手势开合落定 / 下拉越过阈值触发刷新）是否该接 `shared/haptics`？属性统一 `haptics`（`auto` / `on` / `off`，见 ui-spec §2.2），只绑落定结果、不绑 `pointermove` 过程（连续震动是干扰），同一手势只震一次；视觉/读屏信息不得依赖触觉
- [ ] **移动手势参数层**：接管 pointer 拖拽的组件（横滑 / 下拉 / 拖拽关断）一律走 `shared/gesture`——会话生命周期、方向锁（8px 门槛、45° 判纵向）、速度采样（dt 下限 8ms）与落定判定（flick 0.5px/ms 优先）单源实现，不得自写 `pointerdown/move/up` 会话与速度窗口；取消语义由组件自定（回弹 / 视同松手），手势须有键盘、按钮或程序化属性通道作为可见替代路径
- [ ] **移动软键盘适配**：涉及输入聚焦或吸底（表单抽屉、吸底操作栏、键盘避让）时优先 `shared/soft-keyboard`（`getKeyboardInset` / `isSoftKeyboardVisible` / `subscribeSoftKeyboard`），**不自写 `visualViewport` 监听**——双平台口径（iOS 内插=键盘高、Android 内插=0 布局已让位）与去重由模块单点决定；阈值默认 120px（工具栏伸缩 ~60-100px 不误判）。订阅必须在关闭 / 断开 / opt-out 时清理；吸底栏让位属宿主配方（`transform` 抬升，不改 margin），组件只提供通道与默认跟随
- [ ] **视口高度单位**：全屏承载 / 最大高度是否带 vh 回退接入 `dvh`？两种形态不可混用——**字面量**用相邻双声明（`vh` 在前）；**`var()` 自定义属性通道**必须把 dvh 写进 `@supports (height: 100dvh)` 块、基础规则只留 vh（var() 替换后值非法是 computed-value 阶段失效，不会回退上一条声明）。`style-conventions.test.ts` 对两种形态分别守卫（字面量要求相邻同值 dvh；var() 形式要求 `@supports` 块内同属性同变量的 dvh），例外逐文件登记理由
- [ ] axe 扫描 + 键盘流回归
- [ ] demo 进文档站
- [ ] 跑 `pnpm typecheck` `pnpm build` 全绿
- [ ] **用户视角验证门禁**（见 AGENTS.md）：涉及交互的 demo 块真点/真输入看可见反馈；该组件支持的 hover / focus-visible / selected / disabled / loading 逐一过；console 零告警；截图识图核对颜色/圆角/间距；dark 主题同样过一遍
- [ ] 发现的缺陷先在 `packages/ui/qa-regression/<组件>.spec.ts` 固化回归再提交

> **分组约定（11 个源码族 vs 13 个文档语义分组，独立演化）**：`packages/ui/src/` 下的 **11 个组件源码族目录**为 basic / commerce / conversation / data / feedback / form / framework / layout / navigation / overlay / workbench（另有 `families/`、`shared/` 等非组件基建目录；组件目录计数口径与 `stats.json` 同源，当前 195 个含 `index.ts` 的非内部组件目录）；文档站侧栏与总览页按用户心智呈现为 **13 个语义分组**——文档分组与源码族不再强行一一对应（如文档「浮层」组跨源码 feedback/overlay 等族），新增组件先按源码依赖边界归入既有源码族（组件目录带 `index.ts`），文档分组归属按文档站信息架构登记，两套清单改动后分别同步 `src/index.ts` / `src/families/` / CDN 族列表 / `packages/ssr/src/index.ts` 的 `TAG_ENTRY` 映射与侧栏/总览。早期 floating/layout/data 归位迁移为 breaking 变更（不保留旧路径别名，事实记录见对应已发布 CHANGELOG 版本段）。

## 4. 质量命令（根目录）

- 测试：`pnpm test`（单测+行为）；单文件 `pnpm vitest run packages/ui/src/basic/button/oas-button.test.ts`
- 类型：`pnpm typecheck`
- 构建：`pnpm build`（构建后自动跑 `pnpm exports:check`）；e2e：`pnpm test:e2e`（chromium + webkit 全量 + firefox 抽样）
- 长稳 soak：`pnpm test:soak`（flake 高发 spec N 轮重复，flaky 矩阵报告，详见 §2）
- WSL 重放：`pnpm release:rehearse:wsl [--with-e2e --with-ssr-e2e]`（发布门禁的 Linux 重放通道，详见 §5 第 2 层补充）
- **裸导入门禁**：`pnpm exports:check` 扫描 `packages/*/src` 里的 `@oas-ui/*` 导入，按各包 `package.json#exports` 精确/通配映射到构建产物并校验目标存在；新增公开入口或改 exports 映射后必须通过。`pnpm build` 已串联该检查，CI/发布不会漏检。
- **发布包内容门禁**：`pnpm pack:check`（自测 `scripts/pack-check.test.mjs`，随 `pnpm release:check:test` 执行）对各可发布包跑 `npm pack --dry-run --json`（只读、不产 tarball）校验 tarball 清单：`exports` 每个条件值全覆盖、`files` 声明兑现、包级必需清单（ui 的 custom-elements.json / tag-names.d.ts / CDN 产物）、`src/` 与测试文件零泄漏；CI 在 build 之后强制。
- 演示：`pnpm dev`（predev 先跑 ui build 保证 dist 完整，再并行起 core/i18n/icons/ui 的 watch 构建 + Vitepress dev，固定 5175 端口 strictPort，被占即报错不自增；dev 与生产共用 `packages/*/dist`，改组件源码 → watch 构建更新 dist → dev server 自动 full reload，无需重启/清缓存）
- **文档边界**：`pnpm docs:check`（ROADMAP 索引行长度/状态三值/必带链接/锚点可解析 + PRD 二级标题不重名 + 版本段与 CHANGELOG 对齐），见下方「三层文档边界门禁」
- **zh/en 结构对齐**：`pnpm docs:zh-en`（自测 `pnpm docs:zh-en:test`，脚本 `scripts/docs-sync/zh-en-diff.mjs`）——双语页形状三指标逐对比对：##/### 标题层级序列（fence 感知）、DemoBlock 数、`## API` 节表格数据行数，任一侧单方面增删章节/示例/API 行即红。语义等价（措辞差异）不归它管——抽样语义审负责那半。现存漂移登记 `scripts/docs-sync/zh-en-baseline.json`（带 reason，双向锁死：未登记新漂移红、页面修复后陈旧条目红——防台账腐化成常驻逃生舱）
- **提交纪律**：涉及组件/样式/Shadow DOM 的改动，提交前必跑 `pnpm build`（happy-dom 与 vue-tsc 均抓不到 scoped CSS 语法错误，只有真实构建能抓）

### 未引用内部导出报告（报告型，不阻断）

- **命令**：`pnpm qa:dead-exports` 输出文本报告（扫描文件数 / 入口数 / 候选总数 / kind 分布 / 逐条 `file:line name (kind)`）；`pnpm qa:dead-exports --json` 输出结构化数组（stdout 只有 JSON，便于脚本消费）；`pnpm qa:dead-exports --only-runtime` 排除 `type` / `interface`，只看运行时导出。
- **定位**：只报告「非公共入口可达 + 仓库内零引用」的内部导出候选，**不接 CI、不接 `qa:audit:check`、不进发布门禁**。候选数量不是错误指标，不设失败阈值、不自动删代码；单测随 `pnpm release:check:test` 执行，只保证报告器本身行为正确。
- **公共入口排除规则**（命中任一即不算候选）：包内全部 `index.ts` / `ssr.ts`；各包 `package.json#exports` 指向的源文件（如 `./dist/format-byte.js` → `src/format-byte.ts`，通配子路径无法静态枚举、跳过）。入口沿相对 `from './x.js'` 递归收集导出名，覆盖 `export *`、`export * as ns`、`export { A as B }`、`export type { ... }`。
- **引用口径**：全仓 TS（含单测 / qa-regression / docs / fixtures）与构建脚本 JS（`.mjs/.cjs/.js`）；注释、字符串、模板内容、正则内容不算引用；声明所在文件自身不计引用（同文件内部使用不能证明 `export` 必要）。排除 `node_modules` / `dist` / 内部协作目录 / `test-results` / VitePress 缓存等生成物目录。
- **候选来源**：非入口实现文件的顶层 `const/let/var/function/class/interface/type/enum`；单测 / e2e / fixture / `.d.ts` 的导出不作为候选（不是发布实现）。
- **不据零引用直接删公共 API**：仓库内零引用不等于外部消费者不引用——公开入口之外的实现也可能被宿主直接 import，或经文档示例、SSR 快照、动态属性名等非静态方式使用。候选只说明「这个 `export` 可能不必要」，不是删除许可。
- **候选清理原则**：
  1. 先看 kind：`type` / `interface` 只影响类型可见性，去掉 `export` 风险最低；`const` / `function` / `class` / `enum` 是运行时导出，优先确认是否仅同文件使用。
  2. 确认没有扫描面之外的引用：`.md` 里的 demo `<script setup>`、构建脚本、CDN 示例、宿主仓直连 import 都不完全在扫描面内。
  3. 确认不在 `package.json#exports` 通配子路径的落点上（如 `@oas-ui/ui/*` 会把对应目录的 `index.ts` 变成公开入口）。
  4. 一次只清同文件的一组导出，跑 `pnpm typecheck` + `pnpm test`；涉及对外类型面时同步 `pnpm api:check`。
  5. 不要为了「候选归零」反向给内部实现补 `export` 或加依赖。

### API 表格自动化

- **单一数据源纪律**：API 结构元数据（属性/property/事件/插槽/类型/默认值）的权威来源是组件源码；说明文案的权威来源是 `docs/api-descriptions.{zh,en}.json`；md 的 `## API` 章节是生成物，**禁止手改**
- **工作流**：改组件 API → `pnpm api:scan && pnpm api:gen`；改说明文案 → 改 descriptions JSON → `pnpm api:gen`；新组件 → 跑 scan+gen 后说明缺失处渲染 `—`，需补录语料再 gen
- **Property 通道（`@apiProperty`）**：公开 JS property 成员在前导 JSDoc 里加 `@apiProperty` 标记 + 一句话自述（详细文案仍以语料 `props` 分组为准，注释只留标记 + 一句话，例：`/** @apiProperty 已选文件列表（受控；赋值即刷新，不反射 attribute） */`）。`scan.mjs` 会把扫描到的 property setter/访问器写入 manifest `props`，其中带标记的条目带 `api: true`；`gen.mjs` 的 Property 小节取「manifest 中 `api: true` 的项 ∪ 语料 `props` 键」并集，小节标题为 `Property（JS property；是否写回 attribute 见各行说明）`（因此标记了 `@apiProperty` 的双通道属性如 `geojson`/`insets` 也会同时出现在属性表与 Property 表，由行说明写明反射关系）。语料 `props` 有键但 manifest 无 `api: true` 标记时列入 `blindSpots` 提示补标记或核对键名；无标记的内部 property（如 `filterNode`、`customRequest`）不进 Property 小节
- **双向 0 门禁（CI 强制）**：`pnpm api:check` 的 gen `--check` 段对两个方向零容忍、违者非零退出。另有一道兜底闸：manifest 的 `unresolved` 字段零容忍（扫描解析盲区会静默丢属性）——**WIP 组件不豁免此项**（与 stale 检查不同）：本地在途改动重扫出 unresolved 同样拦 api:check，提醒先修扫描解析或补登记再提交——正向（manifest 有条目而语料无说明，渲染为 `—`）与反向（语料有行而 manifest 无条目，扫描盲区/失效残留）均打印可操作的键清单。WIP 豁免如实反映：组件源码有在途改动的页跳过校验，但会显著列出跳过页清单与数量——这些页的双向缺口本次未检，不能以全绿推断
- **补文案摩擦消除**：`node scripts/api-docs/gen.mjs --write-missing` 把正向缺失键以 `TODO` 占位补进 zh/en 语料（键齐全、文案待替换）；反向盲区不盲目固化（可能是误留键），仍需人工核对后删行并记 CHANGELOG
- **扫描边界补充**（scan.mjs）：跨目录继承类（如 dropdown-item ← menu-item）从 import 来源解析基类承载 API，逐层上溯（防环）；父组件读取子元素属性 / 纯 CSS 消费属性（AST 探不到）登记在 `SUPPLEMENT_ATTRS`；全局约定属性（`dir`、`disabled-skip`）不进 manifest，由 config-provider 文档统一说明
- **防漂移**：`pnpm api:check` 已在 CI 强制，md 与生成物不一致会红
- **脚本**：`scripts/api-docs/scan.mjs` 扫 AST 生成 `docs/api-manifest/<tag>.json`（per-component + index.json 顺序）；`gen.mjs` 合并 manifest + 语料渲染 md API 章节（`--check` 比对防漂移 + 双向 0 门禁，`--write-missing` 补占位）；`harvest.mjs` 是一次性语料收割器，从既有手写 API 表收割说明文案，保留备查

### llms.txt（面向 LLM/agent 的文档索引）

- **规范**：遵循 [llmstxt.org](https://llmstxt.org) v2——站点根 `/llms.txt`（`# H1` 项目名 + `>` 摘要 + 自由「约定」段 + 若干 `## H2`「文件列表」`- [名称](url): 说明` + 约定段 `## Optional`）；配套 `/llms-full.txt` 全文，且每页提供 markdown 版本（`rel="alternate" type="text/markdown"`）。
- **三份产物**：
  - `packages/docs/docs/public/llms.txt`（**入库**，CI 校验防漂移）：精选索引；数据源＝docs 侧栏分组（`.vitepress/sidebar.ts` 的 `componentSidebar`，sidebar 与总览页共用同一顺序）+ `docs/guide/*.md` 与 `docs/components/*.md` 各自的 H1 与首段自动说明。
  - `llms-full.txt`（构建产物，**不入库**）：指南 + 全部组件文档**原样拼接**（不做任何清理/改写），供 agent 一次抓取。
  - **每页 `.md` 镜像**（构建产物，**不入库**）：`docs/**/*.md`（排除 `.vitepress/`、`public/`，约 304 页）**逐字节原样**复制到**构建产物 `dist/<同路径>`**（由 `.vitepress/config.ts` 的 `buildEnd` 生成），服务于生产环境的 `/components/button.md`、`/guide/getting-started.md`、`/index.md`、`/en/…`；页面 `<head>` 经 `transformHead` 注入 `rel="alternate" type="text/markdown"`（指向本页 `.md`）与 `rel="describedby" href="/llms.txt"`。**镜像绝不写 `public/`**——dev 下 `public/` 是 Vite 静态根，会与 `.md` 页面模块路由同路径冲突致整站 404（2026-10-10 实抓）；dev 下该 `rel=alternate` 直链 404 属预期（仅生产 dist 可得）。
- **工作流**：改组件页 / 侧栏分组 / guide 页后跑 `pnpm llms:gen`；`pnpm llms:check` 已在 CI 强制：`gen --check`（校验 `llms.txt` 与磁盘一致 + 断言 `public/` 无残留 `.md` 镜像）+ `git diff --exit-code` 比对入库版本——CI 先跑 `pnpm build` 会重写 `public/llms.txt`，仅「生成 vs 磁盘」比对会**恒绿失效**，故必须叠加 git diff（详见 `scripts/llms/gen.mjs` 头注）。
- **脚本**：`scripts/llms/gen.mjs`（`--check` 校验磁盘一致 + public 无残留镜像；`SITE_URL` 环境变量可覆盖站点绝对前缀）。已接进 docs 的 `build` 与 `dev`：前置 gen 生成 `llms.txt`/`llms-full.txt` 并**清理 `public/` 历史 `.md` 镜像**；每页 `.md` 镜像由构建期 `buildEnd` 写 dist，**dev 不生成**（避免路由冲突）。

### SSR 白名单计数门禁（CI 强制）

`pnpm ssr:check` 两步：先 `node --test scripts/ssr/whitelist-count.test.mjs` 自测判定函数（一致的绿侧 + 各类不一致/缺声明的红侧），再 `node scripts/ssr/matrix.mjs --check` 做全量校验。**数量是硬校验**：`packages/ssr/src/index.ts` 的 `WHITELIST` 长度必须等于 `docs/ssr.md`、中/英文 guide 的「共 N tag / N tags in total」，以及 `docs/ROADMAP.md` 的「当前 N」（可选：没写不校验）；计数声明被改写或删除同样失败——不允许靠去掉数字绕过门禁。tag 清单逐项存在性由同一 check 负责（`docs/ssr.md` + 两份 guide 必须列出每个白名单 tag）。改 `WHITELIST` 后未同步文档即红灯；判定实现与数量来源清单集中在 `scripts/ssr/whitelist-count.mjs`（纯函数、无第三方依赖）。

**快照确定性穷尽门禁**：`packages/ssr/src/whitelist-determinism.test.ts`（单测，随 `pnpm test` 执行）对全部白名单 tag 逐个「同属性两次渲染逐字节比对」——任何组件把模块级/静态自增计数（uid/seq/Counter）写进快照即红；快照内 id 一律由身份属性派生（`packages/ui/src/shared/stable-id.ts`，FNV-1a base36）。新增白名单组件若最小形态不触发其 id 输出路径，需同步在测试的 SAMPLE_ATTRS 补触发属性；light DOM 子项通道组件（avatar-group / tabs / stepper 等）由 `index.test.ts` 表驱动 slot 用例互补覆盖。

### 跨族依赖门禁（CI 强制）

`pnpm family-deps:check`（自测 `pnpm family-deps:test`，node --test；`.github/workflows/ci.yml` test job 已接线，紧随 `qa:audit:check`）。扫描 `packages/ui/src` 生产文件的相对 import 面（含副作用与动态 import；`import type` 与值 import 不区分口径），断言登记表 `scripts/family-deps-registry.json` 之外的跨族 import 一律红灯——「先全量扫描现状登记为合法边，再拦新增反边」；登记条目现状零命中 = 事实已消失，同样红灯（登记表须随现状收缩）。方向语义：`@oas-ui/*` 基座与各族 → `shared` 叶子方向放行；`shared →` 族反向边与族 → 族依赖逐条登记；入口层（`families/` 目录 + 根级 `index.ts` / `ssr.ts`）出边不入图、不被反向依赖。环检测对登记边图求强连通分量（环簇），现状环簇在 knownCycles 留名，环簇扩大/新增/留名失效均红灯；覆盖面声明：族→shared 叶子方向边不入图（不参与环检测），shared→族反向边在图但不闭合环——「叶子实现居 shared」是既定分层设计，非依赖异味。判定函数纯函数化（fixtures 单测覆盖红绿两侧）；结构性违规（入口层反向依赖、登记脏态）各自报红即有可操作文案（CI 顺序执行，任一步失败即 job 失败）。新增跨族依赖先登记（附 reason）再实现。

### md 代码块编译门禁（CI 强制）

`pnpm check:md-code`（自测 `pnpm check:md-code --self-test`，脚本 `scripts/check-md-code.mjs`，`ci.yml` 紧接 `check:md-anchors` 之后）把 `packages/docs/docs/**/*.md` 里的 ts 代码块真编译一遍。**为什么**：配方代码从不参与构建，写错的类型、拼错的导出名、strict 模式下的空值疏漏都能长期潜伏（评审实证：一段配方类型写错，两轮评审都没人发现，读者复制即踩坑）。**编译模型**：① **一块一编译单元**——同页相邻片段经常各自 `const source = …`、各自 `import type { TablePlugin }`，拼成一页只会互撞出 Duplicate identifier 噪声，淹没真错误；② **跨块引用靠补前置声明**——同页别处 import 进来的名字按原 import 语句补到本块顶部（保留真类型，不降级 any），同页别处的局部声明补 `declare let X: any`，且只补「本块真的引用了」的名字（否则同页一处坏 import 会污染整页报错）；③ 每单元补 `export {}` 成独立模块（片段里的顶层 await 才合法）。**严格度**：直接读 `tsconfig.base.json`（strict + noUncheckedIndexedAccess + DOM lib + Bundler resolution；不复制一份会漂移的配置），唯一放宽项是 `noImplicitAny: false`——片段的回调参数类型来自宿主上下文（demo 元素、宿主数组一律 any），保留它只会逼所有片段补注解或整块 opt-out，性价比为负。**宿主上下文**：`scripts/md-code-stubs/host-context.d.ts` 集中声明宿主自备的名字（demo 元素引用、宿主数据与业务 helper、框架 helper），**本库自己的 API 一律靠 import 解析真类型，不许塞进去**（塞进去等于关掉对该 API 的检查）；第三方运行时依赖按需补 `declare module` stub（当前只有 `xlsx`；`@oas-ui/theme` 是 CSS 入口，补空模块声明解 TS2882）；workspace 内的真包（`@oas-ui/ssr`，docs 站没安装）用 `paths` 指到 dist 声明，而不是写 stub 假装。**opt-out**：围栏 meta 加 `no-check`（即 info 行写 `ts no-check`）只跳过本块，且必须在块上方用 HTML 注释写明原因。选这个写法而不是 `ts:no-check` 或 HTML 注释标记整块：VitePress 的 lang 正则只取到第一个空白，meta 不参与语法高亮（块仍是 TS 高亮）；令牌写错（`no-chek`）会退回「照常编译」→ 门禁变红，错误方向是更严格而不是静默放过；`ts:xxx` 这类写法会因 lang 不匹配被静默漏检，脚本显式报错并给指引。**报错格式**：`<md 路径>:<行号> 块 #<页内 ts 块序号>（单元第 N 行）→ TSxxxx: 明细`；`--list-opt-out` 列出全部豁免块（审「这些豁免该不该回头修」用）。**边界**：`tsx` 块不编译（需要独立 jsx 配置与 React 类型）；workspace 包的 d.ts 来自 `pnpm build`，本门禁必须排在 build 之后；tsc 非零退出却无可解析诊断（配置错/崩溃）按失败处理（fail closed）。

### 三层文档边界门禁（CI 强制）

`pnpm docs:check`（自测 `pnpm docs:test`，脚本 `scripts/docs-sync/check.mjs`，`ci.yml` 紧随 `check:md-code` 之后）。**为什么**：三层文档各自回答不同问题——ROADMAP 答「哪一版有哪些批」（索引层，必须可扫读）、PRD 答「要什么行为 / 怎么算完成」（需求层，承载契约与验收）、CHANGELOG 答「发了什么 / 哪个提交」（事实层，只追加）。边界不靠人记：本批实测出四种侵蚀——① ROADMAP 内容列中位数 129 字、274 行里 230 行超 60 字、最长一行 3243 字（把 PRD 的契约抄了一遍）；② PRD 出现三条完全相同的二级标题（追加时手误，人眼扫不出来）；③ 6 项交付在 ROADMAP 有行、PRD 无段（有摘要无契约，验收标准无处可查）；④ 1 项（组合件准入三门槛）有 PRD 段、ROADMAP 无行。**规则**：R1 内容列 ≤ 60 字（索引表按「标题 + 状态 + 链接」组织，单句上限约 25 词，中文等义 40–60 字）；R2 状态列以 `✅` / `🚧` / `📋` 开头（三值即全部语义，自由文本必然腐化；emoji 是代理对，按码点取首字符）；R3 每行必须链到 PRD 或 CHANGELOG（「有摘要无契约」的解药，目标白名单防逃逸到任意文件）；R4 链接锚点必须能按 GitHub slug 解析（标题一改，锚点即红灯——脚本自带 `scripts/docs-sync/slug.mjs`，可测纯函数，代码围栏内的 `#` 不算标题）；R5 PRD 二级标题不得重名（三级以下的「功能定义 / 验收」在不同批里重复属正常结构，不在此列）；R6 ROADMAP → CHANGELOG 全量双向（ROADMAP 不得凭空记版本）+ CHANGELOG 最新版本必须有 ROADMAP 章节（旧补丁版允许归档进汇总章节，`v1.x–v2.5.x` / `早期版本` 即此形态）；R7 单元格内 `**` 与反引号必须成对（截断留下的半个标记会吞掉表格后续列，274 行压缩时实测 6 行中招）；R8 **同一版本只能有一个章节**（版本是章节层级、批次是 `###` 子章节——历史遗留把 v2.6.9 拆成 12 个章节、v2.6.5 出现两次；批次少的版本可平铺在同一张表里）；R9 版本章节日期须与 CHANGELOG 一致；R10 表格数据行的批名必须加粗（否则会被长度/状态/链接规则整行跳过——「忘加粗」等同静默关掉全部校验）。**链接语义**：已发布行链 CHANGELOG 版本段（交付事实），未发布行链 PRD 需求段（契约与验收）——索引层随手点开即落到对应层，不在索引里复述。**门禁上线时定稿基线快照（现况数字以 `pnpm docs:check` 实时输出为准，不在本文手维护）**：14 章节 / 38 批次子章节 / 277 批行 / 0 违规；内容列从平均 308 字降到 ≤60 字。**新增批次的义务**：先写 PRD 段（含边界/不做项/验收）→ ROADMAP 一行范围 + 链接 → CHANGELOG 交付事实；三处状态只允许 CHANGELOG 写「已交付」，ROADMAP 只写进度三值。

### 性能基准（vision §5.8 性能领先）

- **体积基准（CI 强制）**：`pnpm perf:size`。基于 `pnpm build` 后的发布产物 dist 统计各包体积（ui 全量入口链 / cdn.js / theme / core / i18n / icons / ssr）+ button/table 等单组件按需链（静态 import 图遍历，验证 tree-shaking 叙事）+ `dist/cdn/<family>.js` CDN 族包逐档计量（收集清单 = dist/cdn 实际产物，预算覆盖 fail closed：新族包缺预算档或族包下线残档均红灯），超预算非零退出；预算定档依据见 `docs/perf-baseline.md` §4，基线数据与断言结果写入 `docs/perf-baseline.json`（生成物，勿手改）。已在 `.github/workflows/ci.yml` test job 接线（build 之后，且**排在 `stats:check` 之后**——本工具会写基线，先跑会让读基线的统计校验误报）。**默认只测不写**：基线是入库文件，确需更新数据时显式加 `--update-baseline`（gzip 字节跨 zlib/平台有差异，随手写入只会污染工作树）；**写基线守卫**：族包覆盖存在结构性违规（产物缺失导致的缺档/残档、dist/cdn 不可核对）时拒绝写入，防止「安全取值返回 0 + 假绿预算行」的坏基线入库，数值超预算不阻塞刷新（如实记录实测）。**发布产物裸导入门禁**：图遍历只解析相对路径与 `@oas-ui/*`，其余裸导入会被静默跳过（体积少算而不报红），因此脚本显式扫描全部发布 JS：未声明的裸导入一律 FAIL 并列出说明符 + 文件；例外界限以脚本内 `EXTERNAL_IMPORT_ALLOW` 为唯一权威（当前仅 `@oas-ui/ssr` 的 `happy-dom`，以及该 Node 端包允许 `node:` 内建）。**L3 分层门禁（2026-10-28 起）**：`scripts/perf/lib/l3-registry.mjs` 是 L3 能力子路径的单一登记表（注册型/helper 型分类、所属 CDN 族包、是否独立计量），驱动包含关系断言——注册型 L3 必须含于 L1 **与所属 CDN 族包**（族包产物是自包含 IIFE bundle，门禁以 `dist/cdn/<family>.js.map` 的 `sources` 构建输入为真实静态图；map 缺失 fail closed）、helper 型 L3 不得混入 L1/族包、默认 table 链零 L3（含 edit）、table 家族 L3 独立计量且各有 `componentId` 预算档；新增 L3 先登记再实现。判定函数自测（不依赖 dist，红绿两侧）：`node scripts/perf/size.mjs --self-test`。`table/core` 别名已于 v2.6.5 移除（见 docs/deprecations.md）且不再单独计量，dist 零残留由结构门禁把关。
- **性能档案单一真源（2026-10-28 起，CI 强制）**：`perf:size` 内置档案一致性校验——`docs/perf-baseline.md` 的数据表是**生成块**（`pnpm perf:docs` 刷新，禁止手改块内数字），与 JSON 逐一比对；JSON `render.budgets` 必须等于渲染阈值库 `scripts/perf/lib/render-budgets.mjs`（select 选项更新 160 ms 等定档只改这一处）；JSON `render.env.happyDom` 必须等于实装版本（perf:bench 运行时读取，不再硬编码）；预算 `pass` 布尔与 actual/limit 自洽。任一漂移即 FAIL，**只报红不自动刷新**——刷新必须显式走 `perf:size/bench --update-baseline` + `pnpm perf:docs`，防止测量噪音静默洗白退化。happy-dom 升版后只需 `perf:size --update-baseline`：它会顺带把 `render.env.happyDom` 独立同步为实装版本（scenarios/budgets/耗时数据不动）；只有要刷新耗时数据本身才跑 `perf:bench --update-baseline`。
- **渲染基准（本地/发布前）**：`pnpm perf:bench`。happy-dom 环境测代表性组件首渲染与增量更新耗时（100 次迭代取均值/中位数），量级断言防退化；阈值单一真源同上。渲染耗时波动大，**不进 CI**；发布前本地跑一遍核对。同样**默认只测不写**，更新基线加 `--update-baseline`。
- **自评摘要**：`docs/perf-baseline.md` §3（体积/渲染对自身基线与预算的自评；具体数字以生成块与 JSON 为准）。
- **发布前核对流程**：改动组件/依赖/构建配置后，发布前依次跑 `pnpm build && pnpm perf:size && pnpm perf:bench`（需要刷新文档数据时再 `--update-baseline` + `pnpm perf:docs`）；超预算或渲染 p95 明显退化时，在发布说明中给出原因与后续优化计划。
- **Node 兼容矩阵（CI 强制）**：`ci.yml` 的 `node-compat` job 在 `22.18.0`（engines 声明的最低线）/ `24.22.2`（上一 LTS）各跑 `pnpm test` + `pnpm build`，主 job 随 `.nvmrc` 跑 Node 26。依赖升级或改动 Node 相关代码后，确认该 job 绿；本地 `release:rehearse` 只覆盖当前 Node，不替代矩阵。
- **打 tag 前必须本地完整重放 ci.yml（2026-10-31 起，v2.6.5 发布事故教训）**：tag 指向的树要与「已验证绿」的树完全一致——只在中间提交上跑过门禁、之后叠了新提交再打 tag，等于发布未验证状态（v2.6.5 实发：qa:audit:check 阈值超量 + fixture 语言包竞态两处红灯都在 tag 树上才暴露）。重放范围 = `release:rehearse` 三层全绿：`testJob`（实时解析 `ci.yml` test job 全部步骤 + 2 项本地加严，步数与命令以 `pnpm release:rehearse --list` 实时输出为准，不在本文手抄易腐清单）+ `e2e`（`--with-e2e`：`pnpm test:e2e` 全引擎口径 + CI e2e shard 1 的两道 `rtl:audit` 门禁）+ `ssrE2e`（`--with-ssr-e2e`：三个 SSR fixture 的 install/build、Next/Nuxt typecheck 与 CI 的四条 fixture e2e）。三层在同一 40 位 SHA 上 `ok: true` 后才 `git tag`（各层开关可独立分次补跑，同 SHA 按层累积）。tag 与 main 分开推：先推 main 等 CI 全绿，再推 tag（Release 的 verify-quality 在 CI queued/pending 时会 fail closed）。
- **注意**：渲染基准用 happy-dom 合成环境（无排版/合成管线），数值只用于相对对比与退化监测，不代表真实浏览器首帧数字；真实浏览器口径见下一条。

### SSR 集成 fixture（Next / Nuxt / Astro，独立安装）

- **定位**：`packages/ssr/fixtures/{next,nuxt,astro}` 共 **3 个**验收 fixture（不是 2 个），均**不是根 workspace 成员、不随 npm 包分发**。根 `pnpm-workspace.yaml` 为 `packages/*`（不含四级深度的 fixture 目录），根 `pnpm install` / `pnpm build` 不会安装或构建 fixture。
- **独立依赖图**：每个 fixture 自带 `package.json` + `pnpm-lock.yaml`（`--frozen-lockfile` 安装）与各自的 `pnpm-workspace.yaml`（pnpm 12 `allowBuilds` 配置等）。通过 `link:` 引用主仓 `packages/*` 目录（消费其 `dist` 构建产物）；**必须先构建主仓**（`pnpm build`），否则 fixture 构建/启动失败。
- **e2e 隔离与端口**：fixture 用例命名 `*.e2e.ts`，由根 `playwright.ssr.config.ts` 收集（`testDir: './packages/ssr/fixtures'`、`testMatch: '**/*.e2e.ts'`、`workers: 1`、`retries: 0`、`timeout: 60_000`）；根 `playwright.config.ts` 为 `testDir: './packages'`、`testMatch: '**/*.spec.ts'`，不会把 `*.e2e.ts` 纳入常规 e2e。端口固定 `4301`（Next）/ `4302`（Nuxt）/ `4303`（Astro），与 4173 preview、5175 dev 隔离。`playwright.ssr.config.ts` 共 5 个 project（`next` / `next-firefox` / `nuxt` / `nuxt-firefox` / `astro`）与 3 个 `webServer`：`SSR_FIXTURE` 传 `next` / `nuxt` / `astro` 时同时筛选该 fixture 的 project（含其 Firefox project，如 `SSR_FIXTURE=next` 同时启用 `next` 与 `next-firefox`）和对应 `webServer`；不传则全启。`reuseExistingServer = !process.env.CI`（本地默认复用、CI 不复用）——本地若端口被陈旧构建占用会复用旧服务导致假结果，遇异常先核实 4301–4303 / 4173 端口进程归属并只清理确认的残留进程。
- **命令与 CI 口径**：在各 fixture 目录执行 `pnpm install --frozen-lockfile` → `pnpm build`（`astro` 有 `build`；三个都有）；typecheck 只对 **Next / Nuxt** 跑（`astro/package.json` 无 `typecheck` 脚本，CI 与 rehearse 均不跑 astro typecheck）；e2e 在**仓库根目录**跑（`test:e2e:ssr` 定义在根 `package.json`，fixture 内无此 script；Windows PowerShell/cmd 不支持 `VAR=x cmd` 内联环境变量前缀，跨平台用根 devDep `cross-env`：如根目录 `pnpm exec cross-env SSR_FIXTURE=next pnpm test:e2e:ssr --project=next`）。CI `ssr-fixtures` job 跑 **3 组 install + build + Next/Nuxt 2 组 typecheck + 4 条 e2e**（`next` / `nuxt` / `astro` 的 Chromium + `nuxt-firefox`）；`next-firefox` project 存在于 config 供手动运行，不在 CI 本 job 与本地 rehearse 的 4 条清单内。
- **Next fixture 包边界**：Next fixture **部分消费适配器入口、部分直取 dist**——客户端注册在 `app/layout.tsx` 通过 `import { OasRegistry } from '@oas-ui/next'` 消费 `@oas-ui/next` 入口；服务端 `renderToString` 运行时由 `lib/ssr-runtime.ts` 按主仓 dist 文件路径装载（`@oas-ui/ssr` 内部按 tag 动态 import 约 200 个目录入口，Turbopack/`link:` 下不适合走打包内解析，见 fixture README）。两个包均以 `link:` 指向工作区目录而非 npm registry tarball，因此 **fixture 不做已发布 tarball 的安装验收**（npm 安装后的 `exports` / `react-server` 条件在 tarball 内的完整闭环等不由它覆盖；`pnpm pack:check` 负责 `npm pack --dry-run` 文件清单与 exports 落点检查，二者互补，fixture 侧当前无 tarball pack smoke）。
- **Nuxt peer**：`@oas-ui/nuxt` 的 `@nuxt/kit` peer 为 `^3.16.0 || ^4.0.0`，`@nuxt/schema` 为同范围 optional peer（仅类型引用）。仓库内 Nuxt 4 fixture 以 `--frozen-lockfile` 安装并跑通生产构建 + e2e，即真实 Nuxt 4 工程下 peer 可满足的证据。
- **覆盖口径**：同一进程冷/热混合请求 `zh-CN` / `en-US`（归一到内置 `en`）/ `ar`，逐组件 ID 校验文案与请求互不串扰；`javaScriptEnabled:false` 下 DSD 快照文本/结构可见；延迟客户端脚本后给快照 style 打标，注册完成后标记仍在且指纹 meta 被消费（真水合、shadow root 不重建）；`oas-tool-call` 点击展开/收起各一次事件；console error/warning 与 pageerror 零。
- **Nuxt 注意事项（真实约束）**：裸 Node 下 `@oas-ui/ssr` 在 `renderToString` 的**计数作用域渲染窗口内**把 happy-dom 的 `window`/`document`/`HTMLElement` 等 18 项全局安装到 `globalThis`（全部在途并发渲染落定、计数归零后恢复原描述符；若宿主已有任一 DOM 核心全局则走收养模式、不替换既有全局）。但**与 Vue SSR 同进程混跑仍会中毒**——在途渲染窗口内恰逢 `vue-router` 等框架模块首次求值时会把 `isBrowser` 定型为 true，后续 Vue 页 500 `history is not defined`（实测 Nuxt 4.7 仍复现）。fixture 把 DSD 渲染放在常驻 `worker_threads` worker 中（`server/dsd-worker.mjs`），Nuxt 主进程保持干净；worker 常驻复用模块/标签缓存，后续请求为热路径。生产接入若同进程可能服务 Vue 页面，DSD 渲染必须隔离到 worker/子进程/独立服务（只服务 DSD 片段、从不承载 Vue 页的进程可豁免）。

### 真实浏览器性能基线（只观测，不阻断）

- **命令**：`pnpm perf:browser`（测量并与入库基线对比，默认不写盘）、`pnpm perf:browser --update-baseline`（刷新 `docs/perf-browser-baseline.json`）、`pnpm perf:browser:check`（仅校验基线 JSON 可解析、样本数、每指标 finite、环境元数据齐全；已接入 CI test job）、`pnpm perf:browser:selftest`（校验器自测：缺样本 / NaN / null LCP 必须非零退出）。
- **口径**：固定 `pnpm build` 后的生产 dist + Chromium headless + `workers=1`；CSR 5 次 warmup + 3 轮 × 30 次；DSD 2 次 warmup + 3 轮 × 15 次；每次样本新建 page（同一 context，暖缓存）。记录 LCP / FCP / DCL / load / 首批渲染耗时 / DOM 节点数 / 传输体积，保存原始样本、每轮 min/median/p95 与总体离散度；环境元数据含 Node / pnpm / OS / CPU / Chromium / Playwright，基线另存 `gitSha` / `gitDirty` / 发布包版本 / 「同 SHA 噪声」字段（同 SHA 复测的中位数与 p95 比值；跨 SHA 标 `compared:false`）。
- **console 过滤口径**：每个样本页与最终结构校验页都监听 `console` 的 **error / warning** 与 `pageerror`；任一命中即该次测量无效（非零退出），不把控制台噪音当性能样本。
- **样本有效性**：`stats()` 不吞 NaN/缺失（空样本或非有限值直接抛错）；每个场景 `count === rounds×perRound`；LCP 未采集写 `null`（绝不写 0 冒充有效样本）并失败。`--update-baseline` 写盘前走与 `:check` 相同的 `validateBaselinePayload`，任何不符都拒绝写入并非零退出。
- **非阻断原则**：性能数值永不阻断发布——脚本只在「dist 未构建 / Vite 构建失败 / 选择器缺失 / 样本不足 / 指标非 finite / count 不符 / pageerror / console error」时非零退出；数值回归只打印 WARN（阈值 `×1.25`），不改变退出码。跨 OS/CPU 或基线缺环境元数据时额外 WARN（绝对耗时不可直接比较）。基线是观测档案，不是性能预算；预算仍由 `perf:size` 的绝对值/天花板档负责。
- **DSD 页生成隔离**：DSD 性能页由独立子进程（`scripts/perf/lib/render-dsd-bench.mjs`）生成，避免 happy-dom 全局 shim 与 Playwright 客户端同进程。

## 5. 发布流程（每个版本必经，含 2026-10-31 v2.6.5 事故后固化的完整核查清单）

> **总原则**：tag 指向的树必须与「本地已验证全绿」的树**完全一致**。任何定版/修复提交叠在
> 已验证树之上后，必须**重放全部门禁**才能打 tag——只在中间提交上验证过、之后叠新提交再
> 打 tag，等于发布未验证状态（v2.6.5 实发事故：qa:audit:check 阈值超量与 fixture 语言包
> 竞态两处红灯都在 tag 树上才暴露）。tag 与 main 分开推：先推 main 等 CI 全绿，再推 tag。

### 第 0 层：发布范围确认

- 版本号**用户确认**（不得擅自发明；minor 例外删除须带批准记录）
- 本批发布内容清单过目：CHANGELOG `[未发布]` 段逐条核对 = 本批实际完成项
- 需求收件箱（内部跟踪）清零或确认「不在本批」
- **lessons 体检（2026-11-05 立，本意=纠正经验库）**：逐条过内部经验库——核对每条经验的前提是否仍成立（工具版本/脚本路径/端口/规则现状），**过时条目就地修正或标注失效原因**（不是检查代码有没有问题，是防止错误经验继续指导新批次）；环境类条目（OS/工具链细节）最易烂，重点核

### 第 1 层：发布内容定版（一个提交完成，必须在 tag 之前）

| 核查项 | 说明 |
| --- | --- |
| CHANGELOG 定版 | `## [未发布]` 全部内容 → `## [版本号] - 日期`；新增条目逐条核对 = 本批实际改动 |
| ROADMAP 状态同步 | `## 未发布` 分组标题 → `## v版本号`；状态列「（未发布）」→「（v版本号）」；正文跨批引用同步 |
| PRD 状态同步 | `## 未发布：` 分组标题 → `## v版本号：`；正文跨批引用（「已由未发布XX批收口」等）同步 |
| deprecations.json `currentVersion` | 同步为新版本（removed 历史条目有发布后豁免，见 deprecations-core.mjs） |
| 需求收件箱状态 | 发布状态行更新 |
| 6 主包 bump | core / icons / theme / i18n / ssr / ui → 新版本 |
| 适配层 bump | next / nuxt **有源码改动则 bump 其独立版本线**（不 bump 则 publish-skip-existing 永久跳过，改动发不出去） |
| 生成物刷新 | `pnpm api:gen`（0 漂移）、`pnpm llms:gen` + `llms:check`、`pnpm deprecations:gen`；白名单/`NOT_SSR` 变动须跑 `pnpm ssr:matrix` 刷新 `docs/ssr-matrix.{json,md}`（`ssr:check` 会核生成物一致）；`custom-elements.json` 等 IDE 三件套由 build 末尾生成器刷新、随定版提交入库（`node scripts/ide/generate.mjs --check` 锁）。**性能基线与 stats 顺序**：若本版收口需更新性能基线（如 v2.7.3 正式刷新 `perf-baseline` 入账），显式 `node scripts/perf/size.mjs --update-baseline` → `pnpm perf:docs` → `pnpm perf:size`（复验）→ `pnpm stats:gen` → 提交后 `pnpm stats:check`（`stats.json` 的 perf 数字读 `perf-baseline.json`；CI 里 `stats:check` 刻意排在 `perf:size` 之前） |
| trace | 变更区 + `--all` 双查，0 命中 |

### 第 2 层：本地完整重放 ci.yml test job（同步骤同顺序，全绿才继续）

> **权威执行方式**：`pnpm release:rehearse`——脚本直接解析 `ci.yml` 的 test job 全部 `- run:` 步骤逐条执行，
> CI 改步骤自动跟随（不再依赖手工清单同步），结果按层落盘 `<git-dir>/oas-release-rehearsal.json`
> （`--quiet` 静默跑，失败步原样吐输出）。**实时清单一律用 `pnpm release:rehearse --list` 查看**（只打印不执行），
> 下方说明只给分组口径，不维护会随 CI 增步而腐化的手抄编号表。

按序执行，任何一步失败即停（同一层修复并提交后，HEAD 变为新 SHA，须对新 SHA 重跑/累积证据；旧 SHA 的层结果不复用）。`testJob` 当前为 **29 个 CI 步 + 2 个本地加严步 = 31 步**：

- **29 个 CI 步（顺序与 `ci.yml` test job 一致）**：`pnpm install --frozen-lockfile`（首步）→ `format:check` → `skill:check` → `release:check:test` → `docs:test` → `docs:zh-en:test` → `scaffold:check` → `pnpm test`（全量单测）→ `qa:audit:check`（⚠️ 阈值模式，不是 `qa:audit`）→ `family-deps:test` + `family-deps:check` → `pnpm build`（排在 typecheck/锚点检查之前，产物与 d.ts 先就绪）→ `check:md-anchors` → `check:md-code` → `docs:check` → `docs:zh-en` → `typecheck` → `pack:check`（`npm pack --dry-run` 清单）→ `stats:check`（**刻意在 `perf:size` 前**：`stats.json` 读 `perf-baseline.json`，而 `perf:size` 会写基线）→ `perf:size` → `perf:browser:selftest` → `perf:browser:check` → `api:check` → `deprecations:test` + `deprecations:check` → `ssr:check` → `node scripts/ide/generate.mjs --check` → `git diff --exit-code -- packages/ui/custom-elements.json` → `pnpm llms:check`（以上未写 `pnpm` 前缀的脚本名均指 `pnpm <名>`）。
- **2 个本地加严步（不进 `ci.yml`，但 `release:rehearse` 固定追加在 29 步之后）**：
  1. `node .opencode/check-trace.mjs --all`（内部词表门禁全历史消息扫描，0 命中；`.opencode/` 不进 git，脚本要求该门禁文件存在，否则 fail closed 拒跑——无私有门禁文件的外部环境以公开 `ci.yml` 步骤为准）。
  2. `pnpm lint:md`（markdownlint 全量文档检查，**rehearse 无条件执行，并非「仅文档改动时才跑」**）。

#### 第 2 层执行环境前置：dev server 冲突、worktree 与 node_modules / vue junction 纪律

- **主检出跑 rehearse 必须避开运行中的 `pnpm dev`**：主检出 `pnpm dev` 的 `ui` watch（`vite build --watch`）持有 Vite 8 构建命令锁和 `dist` 句柄（实测对 `packages/icons/dist` 改名触发 `EPERM`），而 rehearse 内的全量 `pnpm build` 会跑 `icons` 的 `rmSync('dist')`、ui 非 watch 构建清输出目录与类型声明重生成；rehearse 首步 `pnpm install` 还会改写共享 `node_modules`。因此**在主检出跑 rehearse 前，须由 dev 所有者自行停掉 `pnpm dev`**（并确认 4173 preview、4301–4303 fixture 端口无残留服务）。**AI 不得自行启动、重启或终止用户 dev server（dev「三不」纪律）**。
- **不打断 dev 的两条隔离路线（优先）**：
  1. **独立 git worktree**：如 `git worktree add ../oas-ui-worktrees/release-<version> -b work/release-<version>`——独立目录、独立 `dist`、独立 Vite 构建锁，主检出的 dev 可继续运行。注意 linked worktree 里 `<git-dir>`（`git rev-parse --git-dir`）是主仓 `.git/worktrees/<name>/` 而非主仓 `.git/`：rehearse 证据会写到 worktree 的 git-dir；打 tag / 主仓 pre-push 前把 `oas-release-rehearsal.json` 拷回主仓 `.git/`（须对应同一 40 位 SHA，可用 `node scripts/release/verify-rehearsal.mjs <版本> <sha>` 先验）。私有门禁文件 `.opencode/check-trace.mjs` 与 `.opencode/trace-words.txt` 由 `.git/info/exclude` 忽略、fresh worktree 默认没有，须拷入 worktree（忽略规则在公共 git dir，拷入后确认 `git status --porcelain` 仍为空，否则过不了干净树守卫）。worktree 内根 `pnpm install` 由 rehearse 首步执行；若预热/自跑测试需提前 install，必须在 worktree 真实执行而非链接主仓目录。
  2. **WSL `--volume` 卷模式（不是 `--container`）**：见下方 WSL 三模式说明——`--volume` 把源码（排除 `node_modules`）拷进一次性原生 ext4 卷 `/repo` 里 install/build，与 Windows dev 的 `node_modules` / `dist` 完全隔离，Windows 侧 dev 不用停；而 `--distro`（默认 `/mnt`）与 `--container`（`-v` 挂载到 `/repo`）都在**共享工作树**上跑，同样会重写共享 `node_modules`、撞构建锁，跑它们与在主检出跑 rehearse 一样须避开运行中的 dev。
- **禁止用 junction / 软链接共享 `node_modules` 或 `vue`（vue junction 坑）**：
  - **跨树共享 `node_modules` 会串树**：三个 SSR fixture 以相对路径 `link:../../../<pkg>` 依赖主仓包，pnpm 的 `.pnpm` 内部链接也含相对路径。若把 worktree 的 `node_modules`（或子目录 `node_modules`）junction 到主检出，`link:../../../ui` 等会解析回**主检出的 `packages/*`**，导致「在 worktree 重放，实际吃到主检出源码/产物」；跨 worktree 复用还会污染共享 `.pnpm` 虚拟存储状态。
  - **手挂 `vue` junction / 双 Vue 实例**：实测主仓依赖图并存多套带 peer 后缀的 Vue（如 `.pnpm/vue@3.5.48_typescript@7.1.2` 与 `_typescript@7.1.2` 的 3.5.47），Nuxt fixture 还有自己独立 lockfile 的 `vue@3.5.44`（`packages/ssr/fixtures/nuxt/node_modules/.pnpm`）。从主仓手链接 `vue` 进 fixture/worktree 容易引入双 Vue 模块实例（运行时/响应式上下文分裂）或指向已清理的 `.pnpm` 路径。
  - **根 `node_modules/vue` 悬空 junction 实例**：本次发布后审计实测根 `node_modules/vue` 是提升的传递依赖 junction（根 `package.json` 并未直接声明 `vue`），指向 `node_modules/.pnpm/vue@3.5.47_typescript@7.0.2/node_modules/vue` 且目标已不存在（`realpathSync` 报 `ENOENT`；实际 `.pnpm` 内现存 `_typescript@7.1.2` 的 3.5.47 与 3.5.48），而 VitePress 自身经 `.pnpm/vitepress@…/node_modules/vue` 解析到健康的 `3.5.48` 不受影响。叠加 `pnpm-workspace.yaml` 的 `verifyDepsBeforeRun: false`，`pnpm <script>` 不会自动检查/修复依赖链接——任何绕过根 `pnpm install --frozen-lockfile` 直接跑脚本（尤其经根路径 `require.resolve('vue')`）的 shortcut 都会撞 `MODULE_NOT_FOUND`。**不可省 rehearse 首步 install；脚本需解析 `vue` 时先验真实路径存在**。
- **先跑便宜的预检再进全链（v2.7.3 返工实证）**：`pnpm lint:md` 排在 `testJob` 的第 31 步（最后一步）——若文档格式问题（如 MD012 段首连续空行）到这一步才修并产生新提交，HEAD 变为新 SHA，之前跑完的 e2e/SSR 层证据绑定旧 SHA 不复用，三层须对新 SHA 重跑（v2.7.3 定版后就因 MD012 产生 `e95f8693d` 补交并重跑全链）。定版提交前先在干净树上预跑 `pnpm lint:md`、`pnpm format:check`、`pnpm docs:check`、`pnpm release:check <版本号>`，全绿再提交定版并启动完整 rehearse。

### 第 2 层补充：WSL Linux 通道（可选增强层）

`pnpm release:rehearse` 只在 Windows 上重放，OS 差异这一维结构性缺失——出现过「本地 rehearse 全绿、CI（Ubuntu）连红」的实发事故，根因是字体/排版这类只在 Linux 渲染栈下才暴露的差异。需要时用 `pnpm release:rehearse:wsl [--with-e2e --with-ssr-e2e]` 把同一套门禁搬进 WSL 发行版再跑一遍（内部执行 `pnpm release:rehearse <args>`，参数原样透传；脚本 `scripts/release/rehearse-wsl.mjs`）。

- **定位与 SKIP 语义**：可选增强层，不进发布必跑清单。未安装 WSL / 没有发行版 / 发行版缺 Linux 原生 node+pnpm / 缺 wslc / 镜像拉不到 / `volume create` 失败 → 打印一次性安装指引后 **exit 0（SKIP）**，不记失败，Windows 侧结果仍作数；**例外**：显式 `--image <名:tag>` 指定镜像拉取失败按参数错误 exit 1（防写错镜像名被当成缺环境跳过）。
- **三种模式互斥（`--distro` / `--container` / `--volume` 只传一个）与文件系统关系**（以 `scripts/release/rehearse-wsl.mjs` 头注与实现为准）：

  | 模式 | 命令与执行环境 | 工作树与 `node_modules` | 证据落点 | 与运行中的 Windows dev 并存 |
  | --- | --- | --- | --- | --- |
  | 发行版模式（默认 / `--distro <名>`） | 已装 WSL 发行版（需自带 Linux node+pnpm），经 `/mnt/<盘>/…`（drvfs）访问 | **同一份工作树**；`pnpm install` 用 Linux 原生二进制重写共享 `node_modules` | 经 `/mnt` 直写同一物理 `.git/oas-release-rehearsal.json` | **不可直接并存**（撞构建锁 / 重写共享依赖） |
  | 容器模式（`--container [--image …]`） | WSL 自带 `wslc` OCI 容器（需 WSL ≥ 2.9.3 且可拉镜像），容器内现装 pnpm（`npm i -g pnpm@…`） | `-v` 把主检出挂到容器 `/repo` 跑（9P/drvfs）；**同样重写共享 `node_modules`、共享 `dist`**，容器 `--rm` 只弃容器不还原工作树依赖 | 挂载同一 `/repo`，直写同一物理证据文件 | **不可直接并存**（不是隔离目录！） |
  | 卷模式（`--volume [--image …] [--cpus N] [--memory M]`） | `wslc` 一次性容器 + 原生 ext4 命名卷 `/repo`（容器口径 + 原生文件系统计时） | 工作树**只读**挂 `/src:ro`，用 `tar` 排除 `node_modules`（含 `.git`）拷进卷，卷内 `pnpm install --frozen-lockfile` 原生重建；**不碰 Windows 的 `node_modules` / `dist`** | 写在卷内 `<git-dir>`，跑完由辅助容器**拷回真仓 `.git/oas-release-rehearsal.json`** | **可并存（Windows dev 不用停）** |

- **证据协议不变**：`verify-rehearsal` 只看「SHA 一致 + 三层 `ok: true`」，不区分证据来自 Windows 本地还是 WSL——发行版/容器模式直写同一物理证据文件；卷模式拷回主仓 `.git/` 后同样在 pre-push 被核验。WSL 侧失败同样把该层记 `ok: false` 覆盖同 SHA 旧绿——有意的 fail closed。
- **何时必须跑**：① 出现「本地全绿 / CI-only 红」时先用它复现定位；② 本批改动渲染、布局、字体、行尾、路径大小写敏感相关代码或依赖；③ 发版前补一层 OS 差异保险。
- **前置守卫**：仅 Windows 可跑（`wsl.exe`；容器/卷模式另需 `wslc`）；除 `--probe`（只探测不跑门禁、不做干净树守卫）外，工作树必须干净（与 rehearse 同口径，无绕过开关），且校验 WSL/容器内 `HEAD` 与 Windows 一致（防挂错树/拷错树）。`pnpm release:rehearse:wsl` 经脚本白名单过滤透传参数，**禁止 `pnpm <script> -- --arg` 写法**（pnpm 12 会把 `--` 传给脚本）。
- **共享树副作用（仅发行版 / `--container` 模式）**：跑完 Linux 二进制留在共享 `node_modules` 中，回到 Windows 使用前须重跑一次 `pnpm install` 恢复；且 `/mnt`（drvfs）与 `-v`（9P/drvfs）I/O 慢数倍，wall-clock 计时与全量 vitest 随机超时在挂载模式下不可靠——要计时可信结果用 `--volume`。

**卷模式（`--volume`）细节与纪律（以 `rehearse-wsl.mjs` / `rehearse-wsl-lib.mjs` 实装为准）**：卷名固定 **`oas-rehearse`（单实例语义，同机不可并行两个卷模式实例）**，每次运行先 `volume remove` + `volume create`（先删后建，避免上轮残留触发干净树守卫）；播种用 **`tar -C /src --exclude=node_modules -cf - .`** 而非 `cp -a`（`cp -a` 在 drvfs 下拷 pnpm symlink/junction 会 `readlink EPERM`）；镜像默认按 `.nvmrc` 推导（须带 `git` 的非 slim 镜像）；真跑容器必须**新起容器现装 pnpm**（全局安装不跨 `--rm` 容器存活），资源默认显式 **`--cpus 8 --memory 12G --shm-size 2G`**（可用 `--cpus` / `--memory` 覆盖；早期默认限额下全量 vitest 曾随机超时）。主仓 `pnpm-workspace.yaml` 的 `.opencode/` 私有门禁目录也随 tar 拷入卷内（`node_modules` 排除、`.git/info/exclude` 同样随 `.git` 拷入），故卷内 `check-trace --all` 本地加严步可执行。

### 第 3 层：e2e 三套

- `pnpm release:rehearse --with-e2e`：e2e 层覆盖 `ci.yml` 的 `e2e`（`docs-site` / `chromium` / `firefox` 三个 project，CI 分 6 片）与 `e2e-webkit`（`webkit` project，CI 分 4 片）两个 job 的测试范围，外加 `e2e` job shard 1 的两道 RTL 门禁。本地 rehearse 执行 **`pnpm test:e2e`（不带 `--project` 过滤 → 一次跑 config 全部 4 个 project：`docs-site` / `chromium` / `firefox` 抽样 / `webkit` 范围）+ `pnpm rtl:audit --no-shots` + `pnpm rtl:audit:interactive --no-shots`**（脚本 `rehearse.mjs` 中 e2e 层共 3 条命令；注意 `webkit` project 的 `testMatch` 是 `webkit.spec.ts` + `qa-regression/*` + `ssr-dsd-cross-engine.spec.ts` 且排除 `forced-colors.spec.ts`，并非全站每个 spec 跑 webkit）
- `pnpm release:rehearse --with-ssr-e2e`：ssrE2e 层 ← ci.yml `ssr-fixtures` job 复刻——去重根 install/build（testJob 层已跑）、跳过 `playwright install --with-deps` 等浏览器安装步；保留 fixture 的 install/build（next/nuxt/astro）、typecheck（next/nuxt；astro 无 typecheck 脚本，ci.yml 亦不跑）与 ci.yml 四条 e2e（Next/Nuxt/Astro Chromium + Nuxt Firefox DSD，`SSR_FIXTURE` 经进程环境注入），并带同 job 的 telemetry 关闭 env。`playwright.ssr.config.ts` 的 webServer 只启动已构建产物、不做 install/build，fixture 步骤必须先跑；浏览器需本机已安装（`playwright install`，含 firefox），缺失时由 playwright 自身报错
- 层映射小结：`testJob ← ci.yml test job`、`e2e ← e2e + e2e-webkit 合并本地跑`、`ssrE2e ← ssr-fixtures job（去重 + 跳过环境相关步骤）`
- 两个开关可独立或同时给；**同 SHA 内按层累积**，不覆盖已跑层——可先跑第 2 层再分次补 e2e
- 每层结果落盘 `<git-dir>/oas-release-rehearsal.json`；`node scripts/release/verify-rehearsal.mjs <版本> <committish>`（tag 名 / tag 对象 sha / 提交 sha 均可，脚本内部统一解引用到提交）随时可核，推 v* tag 时 pre-push 钩子自动核（证据不符直接拒推）
- 证据是**本机 `<git-dir>` 内的文件**：换机器、换 worktree、清理 `.git` 后证据不存在，必须重跑 rehearse——verify 对查不到证据 fail closed 拒推，不会静默放行
- CI publish 侧同样会跑 `release:check <版本> --require-tag-head`（checkout 树 = tag 树），定版检查在**发布前**还有一道远端兜底；本地 pre-push 的 `--ref` 是提前拦截，二者不互相替代
- 用户视角抽验：关键组件页真点交互 + light/dark 截图 + console 零告警（见根 AGENTS.md 用户视角验证门禁）

### 第 4 层：发布前置核对

- `pnpm perf:bench`（本地核对；退化/超预算时在发布说明中给原因与后续优化计划）
- `pnpm perf:table`（table 测量台：大数场景三段计时实测，数字记入发布说明；退化时给原因与计划）
- `pnpm a11y:nvda`（NVDA 读屏实测通道，本地 opt-in；本批含 a11y 交付时必跑，异常场景先进回归再发布）
- `node scripts/release-check.mjs <版本号>`（版本一致性硬校验：6 主包版本 == 目标 + CHANGELOG 段齐全 + tag 若存在指向一致 + workflow pnpm 版本一致 + 适配层改动未 bump 提醒）
- `pnpm perf:browser:check`（真实浏览器基线完整性）

### 第 5 层：tag 与推送时序（fail closed 链）

1. 提交第 1 层定版 + bump（**ROADMAP/PRD 状态同步必须包含在定版提交里**——v2.6.5 事故：定版提交漏了 ROADMAP/PRD，发布后 tag 树内文档口径停留「未发布」，无法追溯修复）
2. 本地完整重放第 2/3 层**全绿**（在最终将打 tag 的树上）
3. `git tag v<版本号>`（tag 指向的树 = 已验证树；**tag 必须打在 rehearse 证据对应 sha 上**——证据不符 pre-push 直接拒推）
4. `git push origin main`（先）→ 等 CI 在该 SHA 完整跑绿
5. `git push origin v<版本号>`（后）→ Release `verify-quality` 查同 SHA CI `completed + success` → 放行 → `publish`
6. **tag 推送后冻结**：发布后状态定版（如有遗漏）走 main 直提 + 下版本段，不动已发布 tag
7. 失败排查：verify-quality 报 `queued/pending` → CI 未跑完，**CI 绿后重跑 Release workflow 即可**（无需重新 push）；verify-quality 报 failure → 修 CI 红的步骤；publish 阶段失败（provenance 校验等）→ 重跑 Release，publish-skip-existing 幂等保留已发包

### v2.6.5 事故记录（本清单的来源）

- **qa:audit:check 阈值超量**（wait +2 / weak +5）：发布前只跑了 `qa:audit` 非 check 模式，CI 的 check 模式才执行阈值断言——本批新增用例的存在性/计数断言按纪律就地收紧（不抬阈值），固定等待改内建自动等待/poll
- **fixture 语言包竞态**（ar 文案被 zh-CN 覆盖）：组件 upgrade 抢先于语言包注册（chunk 加载顺序为打包行为非语言保证）——boot 自愈（registerLocale 后重下发 provider locale）+ 文档措辞收敛（不写「必然早于」类时序断言）
- **ROADMAP/PRD「未发布」状态未随定版同步**：定版提交只做了 CHANGELOG/bump——tag 树内文档口径停留「未发布」，发布后补（4460c8f9，在 tag 后无法进 tag）——本清单第 1 层固化

### 两种发布通道

**CI（首选，OIDC Trusted Publishing，免 token）**：

- 推 `v*` tag → `.github/workflows/release.yml` 自动 build + api:check + publish
- **同 SHA 质量门禁（verify-quality → publish 两 job 串行）**：`verify-quality` 先查 GitHub API——只接受 `github.sha` 对应、**同仓库**、`ci.yml` 完整 run `completed + success`；其他 SHA / pending / queued / failure / 空结果 / 非 CI workflow 一律 fail closed（无等待、无重试、无跳过通道；判定矩阵在 `scripts/release-gate.mjs`，CLI 入口 `node scripts/release-check.mjs --verify-ci`）。`publish` 依赖 verify，checkout **固定在验证通过的 `github.sha`**（非 tag ref）且 `fetch-depth: 0`，发布前置 `pnpm release:check <去掉 v 的版本> --require-tag-head`（CI 严格模式：tag v<版本> 必须已存在且解析——lightweight/annotated 均可——到 HEAD；HEAD 还须等于 `GITHUB_SHA`（checkout 漂移防护）；任何不一致直接失败），再 build → api:check → publish-skip-existing（幂等保留）→ GitHub Release；非 semver tag 直接失败。**权限最小化**：顶层 `permissions: {}`，verify 仅 `contents: read` + `actions: read`，publish 仅 `contents: write` + `id-token: write`（verify 不给 publish 任何额外权限）
- **门禁自测**：`pnpm release:check:test`（node:test，fixture git 仓库跑真实脚本）覆盖 CI run 判定矩阵、两种 tag 类型、tag 验证后移动阻断、HEAD≠GITHUB_SHA 阻断、版本/CHANGELOG/非 semver 阻断，并对 release.yml 做静态断言（needs 依赖、固定验证 SHA + 完整 checkout、严格 release:check 顺序、最小权限）；已接入 CI test job 防漂移
- 硬性要求（npm 官方）：**仓库托管在 GitHub**（GitHub-hosted runner）；Node ≥ 22.18 + npm CLI ≥ 11.5.1（`release.yml` 现固定 npm@12，Node 26.13.0 满足）；各包 `package.json` 的 `repository.url` 必须与 GitHub 仓库精确一致。
- ⚠️ **适用范围**：本通道仅适用于**仓库托管在 GitHub** 的场景。若源码托管在**非 GitHub 的私有 / 内网仓库**（如自托管代码托管服务），此通道不适用（无 GitHub-hosted runner、无 GitHub Actions），应走下方「**本地**」通道发布。
- 一次性配置（npm 网页操作）：每个可发布包（core/i18n/icons/ssr/theme/ui）→ Settings → Trusted Publisher → GitHub Actions → 填 GitHub org/user + 仓库名 + `release.yml`；**全新包首版可能需先手动发布一次**才能配置
- 无长期凭证（npm 已废 Classic Token，发布权限 token 最长 90 天），OIDC 每次交换一次性凭证

**本地（备用，两种方式）**：

- **交互式（免 token，官方 manual publish 路径）**：`npm login` 浏览器交互登录 → `pnpm release`，发布时按提示输 2FA OTP。无需维护任何长期凭证
- **granular token（90 天期，应急）**：npm → Access Tokens → Granular（限 `@oas-ui/*` + publish，可勾 Bypass 2FA 免每次 OTP）→ 写入用户级 `~/.npmrc`（**勿提交仓库**），到期重新生成
- 可选最严姿态：包 Settings → Publishing access → "Require 2FA and disallow tokens"，则 token 全废，本地只能交互式、CI 只能 OIDC

## 6. 文档站部署（Cloudflare + oas-ui.dev）

文档站是 Vitepress SSG，静态构建产物部署到 Cloudflare（Workers Static Assets，`wrangler deploy`），绑定自定义域名 `oas-ui.dev`（域名 DNS 托管到 Cloudflare，自动 HTTPS）。

**双域策略**：`oas-ui.dev` 为主域（与 `config.ts` 的 `SITE_URL` 默认值 `https://oas-ui.dev`、canonical / sitemap / README 链接一致）；`oasui.dev`（无连字符域）作 301 跳转域——Cloudflare 后台 → Rules → Redirect Rules 维护（不在 wrangler.jsonc 里声明）。发布后实测：`https://oasui.dev` 返回 `301` 且 `Location: https://oas-ui.dev/`，`https://oasui.dev/guide/ssr` 301 到 `https://oas-ui.dev/guide/ssr`，带查询串路径同样保留路径与 query 跳转到 `https://oas-ui.dev/...`，主域 `https://oas-ui.dev` 返回 `200`。

仓库根已提供 `wrangler.jsonc`（Workers 静态资产配置，`assets.directory` 指向构建产物；`$schema` 是 IDE 提示，本地未装 wrangler 时无害）。

**部署流程（CI/远程 wrangler，本地无需安装 wrangler）**：

1. 构建：`pnpm install --frozen-lockfile && pnpm build`
   - 必须全量 `pnpm build`（拓扑序 core→i18n→icons→theme→ui→…→docs）：ui 的 `tsconfig.build.json` paths 指向 `../core/dist/index.d.ts`、`../i18n/dist/index.d.ts`，**只 build ui 会因 core/i18n 的 d.ts 未生成而 tsc 报基类缺失**（如 `OASTour` 的 `extends OASElement` 失效）；docs build 依赖 ui dist，拓扑序自动先构建
2. 部署：CI 中用 Cloudflare 官方 action（`cloudflare/wrangler-action`）或 `npx wrangler deploy`（上传 `packages/docs/docs/.vitepress/dist` 为静态资产，凭证用 Cloudflare API token，存 CI secret）
3. 绑域名：Cloudflare 后台 → Workers → 该项目 → Custom Domains → Add `oas-ui.dev`

**要点**：

- `docs build` 依赖 `@oas-ui/ui` 的 dist（workspace symlink）——全量 `pnpm build` 拓扑序自动先构建 ui，无需手动指定
- `base: '/'`（自定义域名，无子路径）；`cleanUrls: true`（与 Cloudflare 静态资产默认的 `auto-trailing-slash` 对齐——无扩展名为规范 URL，`.html` 由平台 307 归一；`scripts/e2e/serve-dist.mjs` 同步支持无扩展名与 `.html` 两种路径）；`404.html` 由 Vitepress 自动生成（深层直达兜底）
- **SEO**：`config.ts` 顶部 `SITE_URL`（默认 `https://oas-ui.dev`，可用环境变量 `SITE_URL` 覆盖）是全部绝对 URL 的唯一来源——`sitemap.hostname` 生成 `sitemap.xml`（VitePress 按 locale 自动补中英 `hreflang` alternate，`transformItems` 再补 `x-default`）；`buildEnd` 生成 `robots.txt`（Sitemap 指向同一 `SITE_URL`，故不放在 `public/` 静态文件里）；`transformHead` 逐页注入 `canonical`、`hreflang`（zh-CN/en/x-default）、Open Graph 与 Twitter 卡片（`summary_large_image`，图 `/og-image.png`），首页额外注入 `SoftwareApplication` JSON-LD。社交分享图 `packages/docs/docs/public/og-image.jpg`（1200×630，JPEG q90）由 `node scripts/docs/gen-og-image.mjs` 生成。新增页面无需手动登记，构建时自动纳入 sitemap
- 本地预览：`pnpm dev`（5175，dev 链路自带 watch 构建）
- 备选：Cloudflare Pages（UI 连 Git 自动构建，构建命令同上、输出目录 `packages/docs/docs/.vitepress/dist`）

## 7. 代码规范

- TypeScript strict；无 `any`（有理由时注释）
- 组件对外类型经入口 `index.ts` 集中导出：组件类自身必有导出；属性/事件类型别名按各组件既有公开导出提供（如 `basic/button` 导出 `ButtonType` / `ButtonSize`；并非每个组件都统一定义 `ButtonProps` / `ButtonEventMap`——全库仅少数文件用这两个命名）。**API 表 `type` 列出现的命名类型必须能从对应公开子路径入口 import**（`package.json` 的 `./*` 映射到 `dist/<路径>/index.js` / `dist/types/<路径>/index.d.ts`，只有目录级入口才可达——内部兄弟文件如 `map-geometry.ts` 经 `foo/bar/map-geometry` 子路径映射不到自身；`type` 里用到的类型别名若是组件文件私有未导出 alias 也不应直接写进 API 说明类型列）
- 无框架依赖：`packages/*` 浏览器端运行时零第三方依赖（devDependencies 允许工具）。**唯一例外**：Node 端 `@oas-ui/ssr` 依赖 `happy-dom`（`renderToString` 在计数作用域渲染窗口内使用 DOM 全局供组件类求值与注册：裸 Node 自建模式临时安装 18 项全局、计数归零恢复原描述符；宿主已有任一 DOM 核心全局时走收养模式、不替换宿主已有全局、仅补缺失并临时置 `__OAS_SSR__` 标记后还原；不进浏览器产物）。例外清单以 `scripts/perf/size.mjs` 的 `EXTERNAL_IMPORT_ALLOW` 为准（`node:` 内建由同文件 `NODE_BUILTIN_PKGS` 单独声明；`next`/`nuxt` 适配器的 peer 依赖按包声明放行）——`pnpm perf:size` 扫描全部发布产物 JS（含两种适配器），出现未声明的裸导入即红灯（否则图遍历会跳过它、体积门禁少算而不报红）。
- 提交信息：conventional commits（`feat:` `fix:` `test:` `docs:` `refactor:`），中文描述
- 不提交 secrets、不提交 node_modules/dist
- CSS `!important` 只用于「语义硬不变量」：`hidden` 不渲染、visually-hidden 不可见、reduced-motion 停动画等宿主本就不该覆盖的声明——它是对外防御（宿主全局 reset/工具类），跨树级联中内层树 important 优先是规范预留通道。**视觉默认值**（颜色/间距/hover 等可被主题化的表现）绝不用；组件内部规则互抢时用 important 压是层级失控信号，先重构选择器/结构（如 slot 不出盒、flex 化内容器）

## Node 支持策略

- 支持范围：处于维护期的 LTS 兼容窗口。当前声明为 `22.18+`（EOL 2027-04-30）、`24.x`、`26+`（具体 Active/Maintenance 阶段随 Node 官方日程推进，以 `engines` 声明与 CI 矩阵为准）。
- 声明位置：各包 `package.json` 的 `engines.node` = `^22.18.0 || ^24.0.0 || >=26.0.0`；`engines.pnpm` >= `12`（根另由 `packageManager` 固定 pnpm 版本）。
- 验证方式：CI `node-compat` job 在 `22.18.0` 与 `24.22.2` 两条兼容线上各跑 `pnpm test` + `pnpm build`；主 job 用 `.nvmrc`（当前 `26.13.0`）。
- 移除策略：某条 LTS 线进入 EOL 后，在下一个 minor/major 发布中移除（`engines` 与 `node-compat` 矩阵同步删条目），并在上一个发布说明中提前公告。
- 当前计划：Node 22 EOL（2027-04-30）之后的第一个发布移除 22 支持。移除前不得提前缩支持范围；新增依赖必须兼容最老支持线。
- 开发默认版本：`.nvmrc`（当前 `26.13.0`）。改引擎敏感代码时，可选手动用 `22.18` 跑 `test` + `build` 作缓解。
