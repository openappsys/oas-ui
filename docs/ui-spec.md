# OAS-UI 设计规范（UI-SPEC）

> 本文档定义组件库统一的视觉语言与交互规范，所有组件必须遵循。状态：现行有效，随版本迭代校准。

## 1. 设计 token 体系

### 1.1 Token 分层

```text
语义 token（组件用，如 --oas-color-primary）
  ↑ 映射
基础 token（主题可换，如 --oas-blue-500）
  ↑ 定义
原始变量（每主题的色板/字阶/间距刻度）
```

规则：**组件样式只允许引用语义 token**，禁止硬编码色值/字号/间距；主题通过替换基础 token 实现换肤。

**阴影三档**（`--oas-shadow-sm/md/lg`，light/dark 双变体）：海拔语义的 box-shadow 统一走 token——sm 控件悬浮（switch thumb/徽标）、md 下拉与气泡面板、lg 模态与预览层；dark 按同结构加深。**豁免**：方向性投影（drawer/sidebar/bottom-sheet 侧滑与滑出，投影方向=停靠/滑出语义，不限轴）、inset 内阴影（选中/按压指示）、形状描边技巧（badge 白描边）、focus-ring。

### 1.2 主色（light / dark）

| 语义 token                   | light            | dark             | 用途               |
| ---------------------------- | ---------------- | ---------------- | ------------------ |
| `--oas-color-primary`        | `#0b6cff`        | `#9ecdff`        | 主行动、选中、焦点 |
| `--oas-color-primary-hover`  | `color-mix(primary 85%, black)`  | `color-mix(primary 88%, white)`  | primary hover      |
| `--oas-color-primary-active` | `color-mix(primary 75%, black)`  | `color-mix(primary 78%, white)`  | primary active     |
| `--oas-color-primary-text`   | `color-mix(primary 75%, black)`  | `color-mix(primary 78%, white)`  | primary 文字安全档 |
| `--oas-color-success`        | `#16a34a`        | `#4ade80`        | 成功               |
| `--oas-color-warning`        | `#d97706`        | `#fbbf24`        | 警告               |
| `--oas-color-danger`         | `#dc2626`        | `#fbb2b2`        | 危险/删除          |
| `--oas-color-danger-soft`    | `color-mix(danger 12%, transparent)` | `color-mix(danger 12%, transparent)` | 危险弱化底（编辑校验失败底/错误条底；三档同比例，基色随各档 danger 联动，透明叠加随所处底色自适应；高对比同式） |
| `--oas-color-diff-add-bg`    | `#e8f6ec`        | `#40524d`        | Diff 新增行底（不透明；HC `#d7f5e1`） |
| `--oas-color-diff-add-word-bg` | `#bee5cc`      | `#43795b`        | Diff 新增词级高亮底（HC `#a6e6bd`） |
| `--oas-color-diff-del-bg`    | `#fbe9e9`        | `#564d53`        | Diff 删除行底（HC `#ffe3e3`） |
| `--oas-color-diff-del-word-bg` | `#f5c2c2`      | `#84696e`        | Diff 删除词级高亮底（HC `#ffc2c2`） |
| `--oas-color-diff-gutter-text` | `#52525b`      | `#e4e4e7`        | Diff 行号文字（HC `#262626`） |
| `--oas-color-text-primary`   | `#18181b`        | `#fafafa`        | 主文字             |
| `--oas-color-text-secondary` | `#71717a`        | `#c6c6ce`        | 次级文字           |
| `--oas-color-text-secondary-strong` | `color-mix(secondary 88%, primary)` | `=secondary` | 次级文字安全档（弱化底色 bg-hover 上的次级文字——secondary on bg-hover 仅 4.39 不达 AA，本档实测 5.15；普通底色仍用 secondary） |
| `--oas-color-text-disabled`  | `#a1a1aa`        | `#8d8d95`        | 禁用文字           |
| `--oas-color-border`         | `#e4e4e7`        | `#3f3f46`        | 描边/分割线        |
| `--oas-color-bg`             | `#ffffff`        | `#18181b`        | 组件底             |
| `--oas-color-bg-hover`       | `#f4f4f5`        | `#27272a`        | hover 底           |
| `--oas-color-bg-disabled`    | `#f4f4f5`        | `#27272a`        | 禁用底             |
| `--oas-color-overlay`        | `rgba(0,0,0,.5)` | `rgba(0,0,0,.6)` | 遮罩               |

hover/active 为 `color-mix()` 派生值（随 primary 联动，light 掺黑压深 / dark 掺白提亮），完整定义以 `packages/theme/index.css` 为准。`--oas-color-primary-text` 是 primary 的**文字安全档**别名（当前三主题取值均与 `-active` 同值，high-contrast 为 `#002766`）：凡 primary 系**承载文字**的场景一律用 `-text`，**交互态（hover/active/按下背景）一律用 `-active`**——语义分离后，消费者只调交互态 token 不会连带改文字色（反之亦然）。

**预设色板 `-text` 安全档：规则推导（禁止手调）**

承载文字与实底的色档不再逐个手调，按下列规则推导——真源 `packages/theme/oklab.ts`，复算与合规审计 `node scripts/theme/derive-presets.mjs`，守卫 `packages/ui/src/style-conventions.test.ts`（三者共用同一份阈值常量）：

1. **锁色相**：在 OKLCH 空间只动亮度 L（出 sRGB 色域时按标准色域映射压彩度 C，不旋转色相），`-text` 相对本色的色相漂移 ≤ **12°**——magenta 恒为洋红、gold 恒为金，杜绝「调着调着变成红/橙」。
2. **对比度**：light 取双底（白底 `#ffffff` + 灰卡底 `#f5f5f5`）感知分 **≥65** 的**最浅**档；dark 取页底 `#18181b` + `elevated 12% 软底` `#1d1d20`（`color-mix`）上的**最深**档（暗色下即"提亮一侧的极值"，极性不照抄 light）。65 = a11y 硬闸 60 + 5 分余量（吃反锯齿/渲染差异），"取极值档"= 对比度余量最小、视觉变化最小。
   **附加约束 `bg-elevated`**：`-text` 在主题 `--oas-color-bg-elevated`（light `#ffffff` / dark `#3f3f46`）上的感知分不得低于 a11y 硬闸 **60**——该色是 snackbar / toolbar / app-bar / sidebar / segmented / descriptions 等在用的正式表面，属真实可达组合；它**不作求解目标**（仍按上文两底取极值档），只作约束：不达标即换解。
3. **相邻可辨**：语义相近的相邻预设必须互相可分——`gold↔orange`、`lime↔green`、`cyan↔blue`、`geekblue↔blue` 四组在 OKLab 空间 ΔE_OK×100 ≥ **8**（≈4× 刚可辨阈值，小字号色块可靠区分，不会看错；对底达标 ≠ 互相可辨）。
4. **冲突退让**：相邻对冲突时**只在对比度更高（更安全）的方向上调整**（light 压深 / dark 提亮，该方向单调提升各底对比度，不会把成员推进不达标区），且取**总感知位移最小解**——谁动得少谁承担，不锁定退让方（旧规则固定由后序成员退让，会把该成员压到 `bg-elevated` 硬闸以下）。
5. **存量豁免**：对比度/色相/色距三条全过的存量值一律保留，不追平"最浅档"——无谓视觉变更不做（故实际值普遍高于 65，65 是下限而非目标值）。

改任何 `--oas-preset-*-text` / `--oas-color-*-text` 前先跑一次审计；越界时守卫测试会直接报出违规项。规则覆盖**预设色板 + 语义色**（`success` / `warning` / `danger` / `info`）：语义 `info` 没有本色 token，色相锚取双主题现有 `-text` 色相中值 `217.3°`（各向漂移仍 ≤12°）。语义档实测矩阵：light `info-text #0e7490` 白底 76.2 / 灰卡 70.2；dark `info-text #23d3ef` 页底 68.5 / 软底 67.9 / `bg-elevated` 60.03（原 `#22d3ee` 59.96；派生器沿安全方向取最近达标档，相对锚点 `217.3°` 的色相漂移 5.2°（≤12°））。

### 1.3 字号阶梯

| token                | 值     | 用途                           |
| -------------------- | ------ | ------------------------------ |
| `--oas-font-size-xs` | `12px` | 辅助/徽标                      |
| `--oas-font-size-sm` | `13px` | 次级正文                       |
| `--oas-font-size-md` | `14px` | **基准字号**（按钮/输入/标签） |
| `--oas-font-size-lg` | `16px` | 强调                           |
| `--oas-font-size-xl` | `20px` | 标题                           |

### 1.4 间距刻度（4px 基准，半档下划线命名）

`--oas-space-1: 4px` `--oas-space-1_5: 6px` `--oas-space-2: 8px` `--oas-space-2_5: 10px` `--oas-space-3: 12px` `--oas-space-4: 16px` `--oas-space-4_5: 20px` `--oas-space-5: 24px` `--oas-space-6: 32px`

### 1.5 圆角

| token             | 值     | 用途                      |
| ----------------- | ------ | ------------------------- |
| `--oas-radius-xs` | `2px`  | 控件内微元素（kbd/小徽标） |
| `--oas-radius-sm` | `4px`  | 控件内元素                |
| `--oas-radius-md` | `6px`  | **控件默认**（按钮/输入） |
| `--oas-radius-lg` | `10px` | 卡片/弹窗                 |
| `--oas-radius-xl` | `14px` | 大面板/抽屉/超大卡片      |

### 1.6 动效

| token                   | 值                        | 用途         |
| ----------------------- | ------------------------- | ------------ |
| `--oas-transition-fast` | `120ms`                   | hover/active |
| `--oas-transition-base` | `180ms`                   | 状态切换     |
| `--oas-ease-out`        | `cubic-bezier(.2,0,.2,1)` | 出场         |
| `--oas-ease-in-out`     | `cubic-bezier(.4,0,.2,1)` | 过渡         |

规则：动效尊重 `prefers-reduced-motion`（全局媒体查询关闭过渡）。

## 2. 组件规范

### 2.1 尺寸统一

| 尺寸   | 高度   | 适用           |
| ------ | ------ | -------------- |
| xs     | `20px` | 极紧凑/工具栏  |
| small  | `24px` | 紧凑场景       |
| medium | `32px` | **默认**       |
| large  | `40px` | 主操作         |
| xl     | `48px` | 大屏/触摸目标  |

按钮最小宽 `56px`（防过窄，xs 档放宽至 `44px`）；输入控件同一尺寸必须同高（`--oas-control-height-{xs,sm,md,lg,xl}`）。space 间距档位对应：xs=`4px`、small=`8px`、medium=`12px`、large=`24px`、xl=`32px`。

**触控目标（coarse pointer）**：触屏（`pointer: coarse`）下可交互目标最小命中区 **44px**——`--oas-touch-target-min`（`@oas-ui/theme` 默认 44px，宿主可覆盖）：按钮/可点签等直接在组件 coarse 媒体查询内抬 `min-height`（只抬命中区，padding/字号/圆角不动）；浮层选项行（`.option`/`.node`/`.item`/`.tab`）经 `shared/touch-target`（`TOUCH_TARGET_CSS` 一处定义、各浮层组件注入）。规则全部收在媒体查询内，fine pointer（桌面）零影响。

**词表互认**：五档 `size` 的全称（`xs/small/medium/large/xl`）为规范词表，缩写（`xs/sm/md/lg/xl`）为全库通用别名——任何组件两者等价接受（`shared/size` 的 `normalizeSize` / `normalizeSizeStrict` 归一：别名映射 + 档位校验 + `isValid` 标记，合法别名不触发 dev 告警），组件内部规范化输出恒为全称。三档 `size`（`small/medium/large`）同理接受 `sm/md/lg` 别名。

### 2.2 命名与 DOM 约定

- 自定义元素标签：`<oas-*>`（如 `oas-button`）
- 自定义事件：`oas-*` 前缀 + 动词（`oas-click` `oas-change` `oas-clear`），`detail` 携带数据，`bubbles: true, composed: true`
- **语义家族优先**：同语义事件全库同名——开合动画完成统一 `after-open` / `after-close`（`after-*` 家族；`opened` / `closed` / `after-show` 为兼容别名）、数量超限统一 `exceed-limit`（`exceed` 为兼容别名）；**开合状态变化**统一 `open-change`。受控属性写入不回派事件（防双向绑定回环）覆盖以下浮层：select / tree-select / date-picker / time-picker / cascader / combobox / color-picker / dropdown / tooltip / popover / hover-card / popconfirm——宿主直接写 `open` 属性静默吸收，组件内部交互导致的开关照常派发。例外：`context-menu` / `command` / `menubar` 按各自组件文档的「外部可写并派发」声明执行（不套用本口径）。历史双名按「规范名 + 兼容别名双发」过渡，别名在 API 表标注【兼容别名】
- **ok 与 confirm 分工**：对话框类（modal/drawer/popconfirm）确定按钮用 `ok`；选择器类（date-picker/time-picker）确认选择用 `confirm`——按钮语义不同，不强行同名
- **`loading` 语义约定**：布尔在场语义为主流（存在=加载中）；两处例外按组件语义读值——skeleton 的 `loading` 为值布尔默认真（`"false"` 渲染内容插槽）、sidebar 的 `loading` 值为骨架行数（默认 4）
- 暴露样式点：组件根元素 `::part(host)`，交互元素 `::part(button)` / `::part(input)` 等；语义部件名全部小写连字符
- 属性命名：kebab-case（HTML 属性 `type` `size` `disabled` `loading`），对齐主流组件库用户心智
- **触觉反馈属性：`haptics`**（`auto` / `on` / `off`）——移动交互组件全库同名同义：`auto`（默认）跟随设备门控（仅粗指针设备震动）、`on` 强制（绕过设备门控，仍受全局开关与 `prefers-reduced-motion` 约束）、`off` 关闭；非法值按 `auto`。实现统一走 `shared/haptics`（`resolveHapticsMode` / `hapticByMode`），不得另起 `vibrate` / `feedback` 等别名；只绑离散落定事件，不绑手势过程
- **值通道命名**：表单类组件的值属性统一 `value`（对齐原生表单控件与框架无关心智）。`model-value` 仅 `dynamic-input` / `dynamic-tags` 两个存量组件作为历史例外保留（不排期移除，宿主按组件 API 表使用）；新组件一律 `value`，不得再引入 `model-value`
- **原生全局属性吸收**：`title` 等原生全局属性作组件 API 时，组件读取渲染进可见区域后**必须从宿主移除**（参照 `oas-card` 的吸收状态机：属性在场=宿主意图→更新缓存并移除；属性缺席=缓存驱动渲染幂等；SSR 白名单组件 hydrate 时从快照恢复缓存）——残留在宿主上会触发浏览器原生悬浮提示（与可见内容重复的视觉干扰，且原生 tooltip 不可控、可访问性无保证）。新组件 API 起名时优先避开原生全局属性名（`title` `label` `hidden` 等）

### 2.3 状态一致性

每个交互组件必须显式处理这些状态，样式与 aria 同步：

| 状态                   | 要求                                                        |
| ---------------------- | ----------------------------------------------------------- |
| disabled               | 不可聚焦、不可点、`aria-disabled`、视觉降饱和（opacity .6） |
| loading                | 显示内置 spinner、禁止重复触发、替换/保留 aria 标签         |
| hover                  | 有 hover 反馈（非 touch 端）                                |
| active / focus-visible | focus-visible 必须有可见焦点环（`--oas-focus-ring`）        |
| empty（数据类）        | 统一 Empty 占位                                             |

`aria-disabled` 用于向读屏传达「视觉禁用」，按两类口径区分：checkbox-group 数量达限锁定项——**可聚焦、不可切换**（仍可 Tab 到达并点击回传 `oas-limit-blocked`，故不改成原生 `disabled`）；tree 禁用节点（节点级 `disabled`、`field-names` 别名、整树 `disabled` 传导）——**视觉禁用且不可交互**（方向键跳过、点击拦截，整树传导时行容器 `pointer-events: none`，一般不进入可聚焦序列）。两类都在禁用态同步 `aria-disabled="true"`，启用/解锁时移除（不置 `"false"`）。

### 2.4 图标使用与内置集边界

**内置集定位**：`@oas-ui/icons` 是**组件自用 + 常用 UI 的最小集**，不是通用图标库。新增内置图标必须满足其一：

1. **组件内置需要**（缺则补，属缺陷修复）；
2. **常用 UI 复用**：库内多个组件/demo 复用，或不内置就得在各处手写同一 svg；
3. 不满足则一律走自定义通路——`slot`（单点内联 svg）/ `registerIcon(name, svg)`（应用级注册，可覆盖同名内置）/ `registerIconLibrary(name, { resolver, mutator, spriteSheet })`（远程库按需 fetch，零包体）。详见 `components/icon.md`。

**为什么不做大**：

- **内置集已改为 opt-in（2026-10-08）**：组件链默认只含**自身所需的精确图标 path**，不再背全量 57 图标；全量集经 `@oas-ui/icons/register` 注册（全量入口 `@oas-ui/ui` 自动注册——开箱即用不变），按需引入使用**内置图名**时需显式 `import '@oas-ui/icons/register'` 一次。全量集（数据）约 **10 KB 量级 gzip（2026-10-08 实测 10.2 KB / 时为 47 枚 ≈0.22 KB 每枚；现集 57 枚，后续扩容按批次计入）**，但**不再摊到每个组件链**（收益：button 链 34.1→25.0、table 101.6→93.2 KB）；
- **原创约束**：图标须原创手绘，每个新增都是设计 + 评审成本；
- 通用图标库是独立赛道（体量数千），组件库内置集不与其竞争。

**组件内图标策略**：组件 chrome 图标统一从 `@oas-ui/icons` 取内置（`@oas-ui/ui` 已依赖该包），避免各组件自行复制 path 造成漂移；仅组件专属语义美术（如 tree 的 folder/file、color-picker 的 eyedropper）允许本地常量，且应评估是否升级为内置。

**2026-09 覆盖核对结论**（全量扫描组件源码 + 文档 demo 对当时内置 47 枚（现集 57 枚）的差集，见需求档案）：

- 组件源码 49 个内联 svg 块中 **23 个与内置完全相同**（close / chevron-down / star / menu / arrow-up 等被各自手绘复制）→ 按上策略统一改用内置；
- **26 个组件独有**中，`plus` / `minus` / `check` / `close` / `edit` / `external-link` / `filter` 等**已有同名内置**（手绘副本），其余为通用缺口（`folder` / `folder-open` / `file` / `camera` / `eyedropper` / `move-up` / `move-down` 等）→ 按判据 1/2 补入内置；
- 文档 demo 46 个独有 svg 多为示范美术（品牌/插画/自绘示例），不进内置。

### 2.5 命令式开合 API 约定

可开合组件（浮层/抽屉/弹层）对外暴露两半，**声明式管状态、命令式管动作**——与 web 平台自身形状一致（`<dialog>` 的 `open` 属性 + `show()/showModal()/close()`；Popover API 的 `showPopover()/hidePopover()/togglePopover()`）：

1. **状态走属性/属性反射**：布尔属性反映开合态（如 `drawer-open` / `open` / `visible`），受控用法由宿主读写该属性；
2. **动作走方法**：命令式给 `open()/close()`（无 `get opened` 时读属性即可）；
3. **一个组件存在多个可开合面时，允许后缀消歧**——这是平台先例（`show()` 与 `showModal()` 并存），但**只对真正对外的那一面开放**；
4. `toggle()` 仅在宿主无法读取状态时提供，否则不提供（可由宿主一行 `open/close` 组合，避免表面积膨胀）；
5. 公开方法必须写进文档站对应页的「方法 / Methods」段（中英同步）——方法不进 manifest 生成物，属手工维护项。

**现有形状映射（历史差异，按「统一即可、不破坏已发布 API」保留）**：

| 组件 | 声明式状态 | 命令式 | 说明 |
| --- | --- | --- | --- |
| `oas-drawer` | `opened` 受控 | `close()`（+ `get opened` / `get closing`） | 单向浮层，只对外给关闭动作 |
| `oas-modal` | `opened` 受控 | `close(source)` | 同上，`source` 标注关闭来源 |
| `oas-popover` | `open` | `openAtPoint()` / `requestRefresh()` / `getTriggerAnchor()` | 定位型浮层，开合由触发器驱动，故只开放定位相关 |
| `oas-sidebar` | `drawer-open` | `openDrawer()` / `closeDrawer()` | 双面组件：桌面「折叠 rail」是持久布局态（`collapsed` 属性，不配命令式），移动「抽屉」是临时浮层 → 按第 3 条加后缀消歧 |

> 待消费方提出、或新增同类组件时再评估抽共享 mixin（一次覆盖新旧）；**不为可能性预先扩 API**。

**组件 API 面边界**：组件本体承载大众功能与既有 API；「重量级、可选、场景化」的增强能力不内联进本体——一律走能力子路径（L3）显式按需补引。分包机制、形态选择标准（注册型 / helper 型）、预算与门禁见 architecture §3.1「打包分层模型（L1 / L2 / L3）」。

### 2.5.1 复合组件内部控件选型（复用 / 自绘权衡决策树）

> 来源：2026-11-25 commerce 扩容批复盘（review 实测修正——初版「弹层复杂即复用」被 filter / invoice / time-select / address 四个已交付自绘组件反证；一次跨族增量估算曾错 3 倍）。**判据 = 被复用件的传递闭包实测体积 × 是否需要模态/多层协同**，不是「交互复杂度」。

**复用粒度谱系（四级，先分类再走决策树）**——「不复用整个组件」从不意味着「部分代码不复用」：

| 粒度 | 形态 | 项目成熟度 |
| --- | --- | --- |
| ① 整组件复用 | 渲染内嵌（price ×6 / sku→bottom-sheet 跨族） | 成熟 |
| ② 纯函数复用 | import 导出函数（shouldRequestMore 触底判定） | 成熟 |
| ③ 部分代码复用 | 组件内的状态机/键盘导航/翻转/外点下沉为 shared 叶子模块（<1KB gz） | 路径成熟（overlay-stack / outside-dismiss / stable-id / direction 六先例）；**重复实现需盘点**（见 `packages/ui/src/shared/REUSE-INVENTORY.md`） |
| ④ 配方组合 | 文档教组装（guide 场景配方） | 成熟（本批四篇新实践） |

③ 级性价比最高（overlay-stack 0.71KB 被 coupon/sku 共用的实证），且是「复用与自绘」分歧的最大来源——**组件内的重复实现段先查本谱系与 REUSE-INVENTORY 盘点，再决定下沉或自绘**。

决策树（按序判定，命中即停）：

1. **组合可达**（页面级组装已有组件）→ 配方层 guide，0 体积
2. **只需纯逻辑 / 常量 / 协议**（如触底判定、状态机）→ import 已导出**纯函数**或下沉 **shared 叶子模块**（全部 <1KB gz：`overlay-stack` / `outside-dismiss` / `stable-id` / `direction` / `json-array` / `choice`，shared 下沉批新增 `bottom-reach` / `listbox` / `flip-up` / `direction-dom`——跨族复用的实际主力）
3. **非模态轻浮层**（dropdown / listbox / 筛选面板 / inline 下拉）→ **自绘 + shared 原语**（`outside-dismiss` + `stable-id`；filter / invoice / search-bar 三例成熟，全套 a11y ≈6.7KB 含在链内）。若多组件重复实现同形浮层 → 先抽 **shared 叶子内核**（键盘/翻转/外点，预计 <1.5KB）再各组件薄壳
4. **模态 / 多层协同**（需要滚动锁 + Esc LIFO + 焦点陷阱 + 遮罩）→ **复用承载件**（bottom-sheet / drawer / modal）——此类复用增量小（sku→bottom-sheet 实测 +3.4KB gz）且重复实现风险高（自绘 drawer 已实证缺口：无滚动锁、未接 overlay-stack）
5. **目标组件闭包 >15KB**（form/select 46.9 / combobox 38.6 / input 31.6 / tabs 32.1 KB，随 perf 基线刷新）→ 先找**闭包更小的等价控件**（picker +12.9 / toggle-group +11.5）或自绘；确需原组件时必须一次付**三账**：按需链档（perf 基线逐链）、CDN 族包增量估算、消费者共载概率，并**在组件 README 记录实测数字**（禁用「组件自身 gz + 基座」的粗估——曾致 3 倍误差）
6. **语义 / API 错配**（如 inspector-section vs collapse、questionnaire 进度 vs progress）→ 自绘，不算违规

**跨族复用三条准入**（替代模糊的「避免跨组件依赖」注记——同文档 sku 的跨族依赖为设计内）：

1. **闭包账**：被复用件传递闭包实测进预算档；<5KB ≈ 自写代码；>15KB 必须评审替代物
2. **双账**：按需链增量 + **CDN 族包增量**（已落地 11 族包逐档预算 + 覆盖 fail closed（复用基建批）；跨族边仍须在预算档内核算）
3. **协同面**：仅模态/多层协同构成「必须复用」；非模态轻浮层一律优先自绘 + shared 原语

**配套纪律**：a) 复用留下的第二套实现不得与既有实现并存于同一组件（同组件两套下拉 = 一致性倒退；**已登记例外**：invoice 的「发票内容」原生 `<select>`（原生表单语义）与 `.saved` 自绘 listbox（内部状态弹层）——设计必答已记录，见组件 README）；b) 跨族边必须单向（form 当前无 commerce import——保持；已落地 family-deps 门禁（Tarjan SCC + 登记表 + CI 接线））；c) 组件 chrome 图标统一从 `@oas-ui/icons` 取，不内联重复 path（防止几何漂移失同步——select/invoice 已统一消费 `@oas-ui/icons` 的 `chevronDownPath`）。

**自绘时的形态一致性义务（2026-11-25 用户确立的第二原则）**：权衡选自绘 ≠ 形态自由——自绘控件的**形态必须与既有组件一致**，除非有组件独特的理由不应一致（理由须在设计前必答显式记录，如 invoice `.saved` 弹层「纯内部状态」vs `oas-coupon` 受控弹层的语义差异已记档）。一致性义务的最低清单：

1. **命名形态**：attribute kebab-case 且不得撞实例成员（collision-guard 门禁强制）；事件 `oas-*` + 动词、detail 携带数据、受控属性写入不回派——全部按 §2.2
2. **行为形态**：`disabled` / `readonly` / `loading` 语义按 §2.3 状态表；RTL、焦点管理、`aria-label` 所有权（宿主显式命名优先——`oas-compact` / `oas-member-card` 先例）对齐既有组件先例
3. **受控模式形态**：同类交互采用同类受控形态（弹层开合 = `open` 双通道 + 受控写入静默；纯内部状态弹层须在设计必答记录与受控先例的差异）
4. **视觉形态**：token 化样式 + 箭头/图标对齐组件体系节奏（`appearance` 重置 + viewBox 留白补偿为既定手法——select 先例）

反例警示（review 实证）：attribute 撞实例成员 ×5（coupon `max-select` 等）、RTL 判定内联变体 ×4、`aria-label` 所有权不一致 ×2——形态漂移的实际代价是宿主心智分裂与 review 反复返工，自绘前对照本清单。

## 3. 交互与无障碍基线

- 键盘可达：Tab 进、方向键/Enter/Space 操作、Esc 关闭浮层（焦点返回触发元素）
- 焦点环：`focus-visible` 可见焦点指示走 `box-shadow: var(--oas-focus-ring)`（theme 默认 `0 0 0 2px color-mix(in srgb, var(--oas-color-primary) 30%, transparent)` 的 **2px shadow 环**，暗色高对比变体加粗），forced-colors 下 box-shadow 被 UA 弃用、回退系统色实线 outline（`1px solid CanvasText` + 偏移，WCAG 2.4.7）——不得移除焦点指示而不给替代
- ARIA：动态状态同步（`aria-expanded` `aria-checked` `aria-selected` `aria-busy`）；错误消息 `aria-describedby` 关联
- 单选切换组（`oas-toggle-group` / `oas-scope-bar` / `oas-toolbar-toggle`）：采用「按压」`aria-pressed` 的 toggle-button 模式（WAI-ARIA APG Toolbar 惯例）——容器 `role="group"` + 组名 + roving tabindex，**不用** `radiogroup`（组件属 toggle 族，非表单单选）
- 表单原生优先：能用 `<input>/<select>/<button>` 不用 div 模拟；自定义控件补 `role` 与键盘
- 文案：组件内置文案（空态"暂无数据"、分页"共 X 条"、confirm"确定/取消"等）一律走 locale registry（`@oas-ui/i18n`），**禁止在组件里硬编码文案**；locale key 全集有类型约束，漏翻译编译期/测试期报错（locale-completeness 测试）
- 格式化：数字/日期一律走 `Intl.*`（NumberFormat / DateTimeFormat），不手写格式化逻辑。**展示侧 locale 感知为既定决策**（千分位/小数点随宿主 locale 呈现）；与之相对，**逻辑比较侧一律确定性**（排序/相等判定走码点，不依赖 locale）——两口径各有归属，不混用
- RTL：布局相关样式一律用逻辑 CSS 属性（`margin-inline-start` / `padding-inline-end` / `inset-inline-*`），禁用物理方向属性（`margin-left` 等）；组件在 `dir="rtl"` 下必须视觉正确
- 覆盖：组件级文案可通过属性或 slot 覆盖 locale 默认值

## 4. 暗色与主题

### 4.1 `color` 属性统一协议（凡有颜色修饰的组件适用）

凡组件提供颜色修饰能力，一律走 `color` 属性，按三级优先解析（高 → 低）：

1. **任意 CSS 色值**（`#ff6b00` / `rgb(...)` / `rgba(...)` 等）：直接注入，立即生效——宿主显式给定值，优先即胜
2. **11 预设名**：`magenta / red / volcano / orange / gold / lime / green / cyan / blue / geekblue / purple`，解析为 `var(--oas-preset-<name>)`（明暗主题各有一份 token，dark 自动适配）；非法名按普通色值处理（与 CSS 色值语法重合时按色值，否则忽略/告警按各组件惯例）
3. 组件默认语义色（缺省不设色）

配套约束：

- 预设 token 全库唯一来源：`packages/theme/index.css` 的 `--oas-preset-*`（含 dark 变体），**组件不得自造色值**
- 已覆盖组件：tag / badge（v2.0 起）、divider / link（v2.1 起）；后续组件按此协议补齐
- 承载文字的色值（link/文字类）有 WCAG 责任：色值按原值渲染不自动改写，demo 示例色必须达标（AA 4.5:1），文档明示对比度由宿主负责
- 与 CSS 变量开口并存：`color` 属性是语义化高频通道，`--oas-<组件>-color` 变量是主题级批量通道，两者都有效时属性注入的具体度更高
- **「文字承载面」自动派生安全档**（本批确立）：语义/预设色的 `-text` 变体（`--oas-preset-*-text` / `--oas-color-*-text`）用于**文字与「实底底色」**——不再是「填充面一律用本色」（浅色本色作底时其上文字不达标）；任意自定义 hex 色经内部 token `--oas-deep-mix` / `--oas-deep-sink` 做 theme-aware 混合派生文字安全档（light 掺近黑压深、dark 掺近白提亮）。tag 的 `--oas-tag-color-deep` 即该安全档的组件出口，现同时承担 `solid` / `checked` 形态的底色。预设 `-text` 的取值由 §1.2 的派生规则锁死（锁色相 + 双底对比度 + 相邻色距），不得手调
- **`--oas-color-text-primary` 兼作混色颜料**（预期行为，非 bug）：除「主文字色」外，它还被组件当作 theme-aware 掺向颜料派生其它色——button 的 success/warning/danger 实底/描边 `color-mix(语义色 80%, var(--oas-color-text-primary))`、popconfirm、code inline solid 兜底等十余处。理由：这是 theme-aware 掺向（light 掺向近黑压深、dark 掺向近白提亮，自动随主题翻转），替代写死 `black`/`white` 的单向混合——写死 black 在暗色下会把颜色拉回不可读。宿主覆盖该 token 时会**连带影响这些派生色**（文字色与派生色共享一个颜料源），调色时需一并核对

- 所有颜色必须同时有 light/dark 值；新增组件必须验证双主题
- 主题切换通过 `data-theme="dark"` 在根元素或局部容器切换，组件无需感知（只读 CSS 变量）；`[data-theme="light"]` 带完整浅色 token，嵌套 dark 中可真实回到浅色
- `oas-config-provider theme="system"` 将请求值 system 与实际 `data-theme="light/dark"` 分离，跟随 `prefers-color-scheme`；可选 `theme-storage-key` 仅持久化显式 light/dark/system 偏好，缺失/空 theme 仍继承外层
- 自定义主题：宿主覆盖 `--oas-color-*` 基础 token 即可，文档站出覆盖指南

## 5. 验收（UI 层面）

每个组件合并前：

- [ ] 单测覆盖状态矩阵（含 disabled/loading/empty）
- [ ] Playwright 视觉基线（light + dark 截图对比）
- [ ] axe 扫描零严重违规
- [ ] 键盘流回归（表格见 engineering.md）
- [ ] HTML 注入安全：动态/用户可控字符串走 `textContent` 或统一转义（`escapeHtml`/`escapeText`/`escapeAttr`），无裸插 `innerHTML`（见 §6）

## 6. HTML 注入安全规范

向 `innerHTML` 注入动态 / 用户可控数据前的转义约定（工具统一来自 `@oas-ui/core`）：

- **工具**：`escapeText`（最小集 `& < >`）/ `escapeHtml`（全量 `& < > " '`）/ `escapeAttr`（全量，属性上下文显式语义）。注入前必须转义、且先转义 `&`。
- **优先级**：动态 / 用户可控数据**优先用 `textContent`**（不解析 HTML）；确需拼 HTML 字符串时，先经 `escapeText` / `escapeHtml` / `escapeAttr` 转义再注入。
- **`innerHTML` 的适用场景**：仅静态模板、受控常量（图标 SVG、骨架）。**禁止把未转义的用户数据裸拼进 `innerHTML`**。
- **正面范例**：`oas-table` —— 表头/单元格动态数据用 `textContent`，`FILTER_ICON` 等为受控常量可用 `innerHTML`。
- **上下文选型**：code / equation 等需保留 `&lt;`/`&gt;` 字面作预转义的，用 `escapeText`；文本或双引号属性值用 `escapeHtml` / `escapeAttr`。
- **URL 协议**：`href` / `src` 等导航属性只允许 `http:` / `https:` / `mailto:` / `tel:` 与相对地址；`javascript:` / `data:` / `vbscript:` 等可执行或内联文档协议必须回落为空并移除属性（统一走 `shared/safe-url`）。
- **可信 HTML 通道**：`empty.illustration`、`tour.close-icon`、`table.expand`、`icon.src` / `registerIcon` 等明确接收 HTML/SVG 的 API，只可传可信内容；文档必须写明信任边界，不可信数据由宿主先净化。
- **CSP**：本库大量使用 `innerHTML` 与内联 `<style>`；启用严格 `Content-Security-Policy` / Trusted Types 的宿主需为这些通道放行或自行提供适配层，不能假设零配置兼容。
