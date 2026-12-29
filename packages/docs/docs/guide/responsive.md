---
description: 组件内部适配走容器查询（按宿主容器宽度）、页面骨架走视口断点——两套响应式口径的分工、组件里的命名容器约定、浮层默认 portal 与全屏 / 模态背景 / 软键盘 / 打印适配、浏览器下限。
---

# 响应式布局：视口断点与容器查询

OAS-UI 的响应式分两套口径：**页面骨架**（栅格、侧栏、整页布局）按视口宽度切换，**组件内部适配**（面板堆叠、紧凑密度、内嵌图文排布）按宿主容器宽度切换。两者互补，不互相替代。

## 两套口径

| 口径 | 判定依据 | 典型场景 | 写法 |
| --- | --- | --- | --- |
| 视口断点 | 浏览器窗口宽度 | 页面骨架、栅格列数、侧栏收起、暗色 / 打印 / 减弱动效 | 媒体查询 `@media`；断点值 sm 640 / md 768 / lg 1024 / xl 1280（移动优先 `min-width`），由各布局组件自带 `BREAKPOINTS` 常量维护，JS 判定走 `shared/container-breakpoint` |
| 容器查询 | 组件被放置的容器宽度 | 面板堆叠、紧凑密度、内嵌图文排布 | `container-type: inline-size` + `@container <name> (...)` |

区别在「组件被嵌入窄栏 / 窄卡片而视口很宽」的场景：视口口径完全失效（窗口够宽就不切换），容器口径按实际可用空间切换——这正是把组件放进真实布局后最常见的形态。

## 怎么选

- **组件内部形态**（组件自己排版自己）→ 容器查询。判定条件写「容器宽度」，不写「窗口宽度」。
- **页面骨架与整页体验**（栅格列数、侧栏形态、主题 / 打印 / 减弱动效）→ 视口断点。这些与「页面」绑定，跟某个组件的可用空间无关。
- 拿不准时问一句：*这段排版是为「整个页面」服务，还是为「这个组件在当前容器里」服务？* 后者一律容器查询。

## 组件里的约定

组件内的容器查询按以下约定落地（`style-conventions.test.ts` 有同名成对守卫）：

- **容器型挂定宽容器节点**：`container-type: inline-size` 只挂在 block 级或显式宽度的节点上。挂在 shrink-to-fit 内容节点（标题包裹、徽标、行内元素）会让内容被 size containment 压塌——宿主容器必须自己有确定宽度。
- **容器型节点同时给宽度**：容器型组件在宿主上写 `inline-size: 100%`（或 `width: 100%`）。不放的话，一旦组件被放进 flex 行 / grid 单元格，宽度会退化为内容尺寸，而尺寸包含下内容尺寸贡献为 0 → 宿主被压成 0 宽（类目树竖排单字、面板挤成一条，都是这个症状）。
- **布局包含的副作用**：`container-type` 同时带来 `contain: layout`——宿主成为**布局包含块**（绝对 / 固定定位后代以它为包含块，且它自成独立格式化上下文）。宿主若有依赖外层定位上下文的浮层（弹窗、下拉），不要把浮层直接放进容器口径组件内部。
- **带名查询**：容器统一 `container-name`（`oas-transfer` / `oas-upload` / `oas-time-select` / `oas-card` …），查询语句带名进行，避免多层嵌套时命中「最近的匿名容器」被父组件接管判定。
- **卡片类组件**：容器挂 shadow 内最外层 wrapper（卡片自身即内容，内容节点一律不做容器）。
- 已按容器口径适配：`oas-transfer`（窄容器双面板纵向堆叠）、`oas-upload`（窄容器裁剪舞台降档缩放）、`oas-time-select`（窄容器日期/时段纵向排布）、`oas-card`（横向卡在窄容器自动堆叠为上下图文）、`oas-masonry`（列数断点按自身宽度）、`oas-category`（窄容器单列）、`oas-matrix`（窄容器行标题移到单元格上方）。
- 断点口径可切换（opt-in `breakpoint-scope="container"`）：`oas-grid`（子项 `span` / `offset` 断点）、`oas-flex`（`direction` / `gap` 断点）、`oas-space`（`direction` / `size` 断点）。缺省仍是视口口径，嵌入窄栏时按需切换。容器口径下组件必须有**确定宽度**（block 流或显式宽度）——宽度由内容决定时（未定宽 flex 行内 / `inline-flex` / `fit-content`），方向与间距变化会反过来改变内容宽，可能在断点两侧反复横跳（`oas-space` 页有详细说明）。

### 保留视口口径的组件与理由

| 组件 / 能力 | 为何保留视口口径 |
| --- | --- |
| `oas-grid` 的 `columns` 断点（自动等分列数） | 这是**页面骨架**的列数决策（整页分几栏），不是组件内部形态；且容器自身不可被 `@container` 查询，按视口判定最直接 |
| `oas-grid` / `oas-flex` / `oas-space` 的断点缺省口径 | 三者默认语义就是「页面级骨架」；嵌入场景用 `breakpoint-scope="container"` 显式切换，避免改变既有页面行为 |
| 暗色 / 打印 / 减弱动效 / `pointer: coarse` / `forced-colors` | 用户偏好与设备能力，与「某个容器多宽」无关，媒体查询是正确口径 |
| 文档站骨架（侧栏、页面分栏） | 整页布局随窗口变化，与任何单个组件的可用空间无关 |

> 一句话判据：**这段排版为「整个页面」服务，还是为「这个组件在当前容器里」服务？** 前者视口，后者容器；两者都能表达时优先容器，但别把页面骨架改成容器口径。

```css
/* 组件侧：宿主是确定宽度的 block，容器型不塌缩内容 */
:host {
  display: block;
  inline-size: 100%;
  container-type: inline-size;
  container-name: oas-demo;
}

/* 查询带名：只按本组件的容器宽度判定 */
@container oas-demo (max-width: 480px) {
  .panels {
    flex-direction: column;
  }
}
```

> 页面骨架不要跟着改成容器查询：栅格 / 侧栏的切换条件是整页可用宽度，用媒体查询更直接，也避免「骨架套骨架」时容器语义混乱。

## 浮层与嵌入：默认 portal

下拉、弹层这类「锚定/全屏」浮层，原位 `position: fixed` 会被 transform / filter / backdrop-filter / contain 祖先捕获包含块（审计实测：偏移 +17~+670px、全屏遮罩退化成祖先盒）——本库 modal 自带 backdrop-filter，**玻璃容器里嵌表单即可触发**，不是罕见边角；`overflow: hidden` 的圆角卡片还会把溢出面板直接裁掉。

**当前状态**：浮层面板**默认 portal**——打开时移入 body 级宿主（默认后端为 `position: fixed; inset: 0; pointer-events: none` 的 `div` + 独立 open Shadow DOM 注入同一份组件样式；opt-in `top-layer` 后端的 `<dialog>` / `popover` 宿主见下文），**会话销毁时**（普通关闭过渡结束后、切换 `portal="off"` 或断连时立即）按原位父级与位次还原面板及桥接节点，并移除 portal 宿主。CSS 变量（`forwardVars` 缺省开）/ 主题（打开期间切 `.dark` / `data-theme` 自动跟随）/ 经 `mirrorHostAttrs` 配置的宿主状态属性镜像 / 继承排版上下文（`direction`、font 系列、`color`、`color-scheme` 等 `inheritContext` 通道，现有共享 portal 调用点均已开启）由设施转发，跨 Shadow DOM 的 config-provider 注入（disabled / locale / size）经逻辑锚点保持可达。`portal="off"` 回退原位（`append-to` 优先级与嵌套 shadow 例外见下）。

### 默认 portal 覆盖清单（`portal="off"` 可逐实例回退）

| 族 | 组件与浮层部位 |
| --- | --- |
| 表单下拉 | `oas-select` / `oas-combobox` / `oas-tree-select` / `oas-cascader` / `oas-date-picker` / `oas-time-picker` 的下拉面板（PC 展开形态；移动端底部抽屉形态见下方豁免表）、`oas-auto-complete` / `oas-mentions` 建议面板、`oas-color-picker` 取色面板（`inline` 内嵌形态不 portal） |
| 锚定下拉与提示 | `oas-dropdown` 菜单面板、`oas-popconfirm` 气泡、`oas-context-menu` 右键菜单、`oas-popover` 面板、`oas-tooltip` 提示、`oas-hover-card` 预览卡片 |
| 导航与命令 | `oas-tabs` 的「更多」下拉与标签右键菜单（共用 `portal` 属性）、`oas-navigation-menu` 的 viewport 大面板 / overflow-panel 收纳弹层 / backdrop 遮罩（backdrop 随属性启用）、`oas-sidebar` 的移动抽屉层（遮罩 + 面板）/ 折叠态 flyout 悬浮面板 / 移动端触发钮、`oas-breadcrumb` 折叠「…」与项级下拉菜单、`oas-menubar` 桌面模式的一级下拉 /「···」收纳弹层 / 多级嵌套子菜单（移动端汉堡面板恒原位）、`oas-command` 命令面板、`oas-tour` 引导浮层、`oas-citation` 出处预览卡 |
| 高层浮层 | `oas-modal` 对话框与遮罩、`oas-drawer` 面板与遮罩（未设 `append-to` 时默认挂 body/全屏宿主，显式 `append-to` 优先）、`oas-upload` 图片预览与裁剪对话框（窄容器舞台缩放经 `data-crop-scale` 镜像保持）、`oas-bottom-sheet`（`passive` 内嵌驱动模式不 portal）、`oas-share-sheet`、`oas-backdrop`、`oas-curtain`、`oas-page-loading` |
| 数据与业务 | `oas-table` 的过滤面板与单元格溢出提示（共用 `portal` 属性）、`oas-avatar-group` 折叠弹层、`oas-chart` 悬停浮层、`oas-kanban` 卡片移动菜单、`oas-coupon` 列表浮层（`list` 形态）、`oas-filter` 抽屉形态面板 |

上表组件缺省 `portal="on"`（空串/非法值按 `on` 处理，`off` 大小写不敏感回退原位），但边界条件按以下分层规则执行（并非全表一刀切）：

- **`append-to` 只存在于声明了它的组件**：v2.7.3 的 `portal` 组件中，只有以下 10 个同时声明 `append-to`（后续以各组件 API 表是否列出 `append-to` 为准）——`oas-modal` / `oas-drawer` / `oas-tooltip` / `oas-popover` / `oas-hover-card` / `oas-command` / `oas-menubar` / `oas-breadcrumb` / `oas-tour` / `oas-citation`。对这 10 个组件，显式 `append-to` 选择器**命中有效目标**时优先于 `portal="off"`；选择器非法或未命中时回落原位（不挂 portal）。其余 `portal` 组件没有 `append-to` 属性（写了也会被忽略），此时 `portal="off"` 恒回退原位。
- **SSR 渲染段**：共享 `mountOverlayPortal` 在 `isSsrRuntime()` 下统一拒挂（返回 `null`），面板保持原位参与快照序列化（内嵌 `passive` 等豁免形态另见下表）。
- **内嵌他组件 shadow（`getRootNode() !== document`）**：按各组件挂载前导判定，不全是原位——`oas-modal` / `oas-drawer` / `oas-tooltip` / `oas-popover` / `oas-color-picker` / `oas-tabs` / `oas-navigation-menu` / `oas-breadcrumb` / `oas-citation` 及 `oas-sidebar` 触发钮等显式要求直连 `document` 的组件（部位）会保持原位；而 `oas-popconfirm` / `oas-dropdown` / `oas-page-loading` 等只判 `open && portalOn()` 的面板仍可挂到默认 portal 目标（body / 全屏宿主）。需要局部原位时，请显式给该实例设 `portal="off"`。

### 恒原位与豁免清单

| 组件 / 部位 | 为何原位 |
| --- | --- |
| 表单族的移动端底部抽屉 | `oas-date-picker` / `oas-time-picker` / `oas-select` / `oas-cascader` / `oas-tree-select` / `oas-combobox` 的移动形态由组件 Shadow DOM 内内嵌的 `oas-bottom-sheet` 承载——搬移会把消费方面板物理搬出其 shadow（样式全丢），内嵌承载件恒原位 |
| 内嵌于其他组件 shadow 的宿主（部分示例，非全表通用） | 组件元素被承载进其他组件 shadow（`getRootNode() !== document`）时不搬出：`oas-bottom-sheet` 内嵌形态、`oas-sidebar` 触发钮、`oas-tabs` 下拉、`oas-navigation-menu` 面板、`oas-modal` / `oas-drawer` 等同此口径（`popconfirm` / `dropdown` / `page-loading` 等不在这条豁免内，见上段） |
| 视口锚定组件 | `oas-back-top` / `oas-affix` / `oas-app-bar` / `oas-float-button` / `oas-speed-dial` / `oas-bottom-navigation` / `oas-offline`：`fixed` 视口锚定是功能本身；保留原位以支持放进抽屉 / 卡片等局部作用域并继承局部层叠上下文。祖先入场动画结束须归 `transform: none`，否则 `fixed` 会被捕获到该祖先。其中 `oas-float-button`（含 `group` / `menu` 模式）与 `oas-speed-dial` 的展开层 / 气泡相对固定宿主定位，天然不被文档流 `overflow: hidden` 裁剪、无需 portal；祖先 `transform` / `filter` 捕获约束同视口锚定组件 |
| 全屏水印与全屏加载 | `oas-watermark[fullscreen]` / `oas-spin[fullscreen]`：保留原位以支持局部容器作用域（非 `fullscreen` 时为容器内 `absolute`）；同样要求祖先动画结束归 `transform: none` |
| `oas-modal` / `oas-drawer` 的回退开关 | 两者未设 `append-to` 时默认 portal；仅当显式设 `portal="off"`（或 SSR 渲染段直出快照）时保持组件 shadow 原位 |
| `oas-slider` 值气泡（`.thumb-tip`） | 拖拽过程中高频跟随滑块，保持组件内原位 `absolute`（避免每帧跨 shadow 定位开销）；宿主紧贴 `overflow: hidden` 边缘时请为滑块上下留出气泡空间 |
| 非模态浮层的 `top-layer` 后端 | 目前仅 `oas-modal` / `oas-drawer` 提供 opt-in 试点；其余浮层统一走共享 portal + 层级账本协调（避免原生顶层栈序与账本冲突及引擎差异），后续视试点情况评估扩展 |
| `oas-floating-panel` | 原位栖身的 `position: absolute` 拖拽面板：相对宿主锚点定位、随容器滚动、受祖先 `overflow: hidden` 裁剪；经共享层级账本登记参与跨浮层层级协调，不做 DOM 搬移（其子浮层仍默认 portal） |

> 豁免的已知边界：glass 主题（`--oas-glass-blur` 非 `none`）下，恒原位的内嵌抽屉若外层容器带 `backdrop-filter`（如 modal 内嵌 date-picker 的移动形态），抽屉锚定到该容器而非视口（默认主题 `--oas-glass-blur: none` 不受影响）。

三个使用约定：

- **回退**：默认 portal 组件在问题实例上可 `portal="off"` 回退原位（大小写不敏感）；
- **`::part` 样式定位**：portal 态面板搬入 portal 宿主的 shadow，`oas-x::part(y)` 不再匹配——CSS 改用文档作用域选择器 `.oas-portal-<component>::part(y)`（如 `.oas-portal-select::part(panel)`）。`::part()` 只用于 CSS 规则，不能传给 `querySelector`；JS 查节点见下一条。样式定制首选 CSS 变量通道（变量随面板转发，不受搬移影响）；
- **滚动跟随**：`oas-tabs`（more 下拉）与 `oas-navigation-menu`（面板）的 portal 开态跟随 window `scroll`（capture，覆盖嵌套滚动容器）+ `resize` 重定位（rAF 节流）——口径是「跟随重定位」而非「滚动即关」；触发钮 / 导航栏滚出视口时面板夹在视口安全边距内，外点 / Esc 照常收起。

### 已知边界与组合配方

- **桥接插槽事件冒泡**：`oas-modal` / `oas-drawer` / `oas-curtain` / `oas-popover` 等带插槽的浮层 portal 化后，命中桥接的 light DOM 子树冒泡事件（原生冒泡事件与本库 `oas-*` 事件）会克隆回传组件元素——`组件.addEventListener('oas-change', …)` 与框架根容器事件委托照常可达，`detail` / `target` / `composedPath()` 与 `preventDefault` / `stopPropagation` 语义保留，冒泡阶段公共祖先恰收 1 次（挂载目标缺省 body，亦可按全屏元素 / 显式 `append-to` / 组件自身 shadowRoot 解析）。边界：① **选择器与 DOM 查询迁移**——portal 前面板在组件 shadow 内（`component.shadowRoot.querySelector('[part=…]')`）、被桥接的 light 子节点在组件 light DOM（`component.querySelector('.slotted-node')`）；portal 会话期间二者都被物理搬入 `.oas-portal-<component>` 宿主（`const portalHost = document.querySelector('.oas-portal-<component>')`）——面板在 `portalHost.shadowRoot` 内（JS 用 `portalHost.shadowRoot.querySelector('[part=…]')`，CSS 用 `.oas-portal-<component>::part(...)`），被桥接的 light 节点在 portal 宿主的 light DOM 侧（JS 用 `portalHost.querySelector('.slotted-node')`）；此期间 `component.querySelector(...)` 对面板与被桥接节点都查不到，会话 `destroy()` 后二者按原父级原位次归还组件。测试优先在 `document` 或 `.oas-portal-<component>` 作用域按 ARIA role 定位，或对该实例设 `portal="off"` 回退原位；② **仅桥接子树转发**——只有桥接的 light DOM 子树事件回传组件元素，面板自身（portal 宿主 shadow 内模板节点）的交互事件留在 `.oas-portal-<component>` 宿主、不再冒泡到组件元素，需监听请挂宿主或设 `portal="off"`；③ **祖先捕获多重到达**——命中转发的事件会被任意祖先（含框架根容器、`document` / `window`）的捕获阶段监听先收到原事件、再收到各层转发克隆（嵌套 N 层 portal 转发共到达 N+1 次；冒泡阶段公共祖先恰收 1 次），未命中转发的事件（如 `Tab` `keydown`、面板自身事件）捕获阶段仅到达 1 次——自挂捕获委托请在同步派发链内按 `event.type` + `event.target` 去重并以微任务复位，或优先改用冒泡监听 / ARIA 语义断言；④ `Tab` `keydown` 走原生事件路径（不克隆转发），以兼容 WebKit 下焦点陷阱的 `preventDefault` 取消；业务自定义元素派发的清单外自定义事件名不转发，此类场景请改在 `.oas-portal-<component>` 宿主上监听或设 `portal="off"`。
- **`oas-watermark` × 默认 portal 的 `Modal` / `Drawer`**：水印层与 portal 面板分属不同子树，局部水印无法跨树自动覆盖 portal 出去的弹窗；需在弹窗内容内组合 `<oas-watermark>`，或按业务使用 `fullscreen` 水印。
- **父模态关闭级联收起**：父 `oas-modal` 关闭边沿按逻辑子树静默收起非模态子浮层（不派发 `oas-open-change` / `oas-cancel` / `oas-finish`；`oas-tour` 按既有契约派发 `oas-destroy`；嵌套 `oas-modal` / `oas-drawer` 不连带关闭）；受控宿主应在父模态关闭后同步清理本地 `open` 状态，避免后续重渲染回写重开。
- **缩放画布与竖排书写**：`zoom` / `transform: scale()` 缩放画布内浮层保持 1× 尺寸（不随画布等比缩放）；`writing-mode: vertical-rl` 下物理方位（`left` / `right` / `top` / `bottom`）不自动翻转，均为当前已知边界。
- **嵌入豁免边界（`slider` / 固定宿主悬浮钮）**：`oas-slider` 值气泡（`.thumb-tip`）拖拽时高频跟随滑块，保持原位 `absolute`；宿主紧贴 `overflow: hidden` 边缘时请为滑块上下留出气泡空间。`oas-float-button`（含 `group` / `menu` 模式）与 `oas-speed-dial` 宿主本身即 `fixed`，展开层相对固定宿主定位、无需 portal（祖先 `transform` / `filter` 捕获约束同视口锚定组件）。
- **非模态浮层的 `top-layer` 后端**：目前仅 `oas-modal` / `oas-drawer` 提供 opt-in 试点，其余浮层统一走共享 portal + 层级账本协调（避免原生顶层栈序与账本冲突及引擎差异），后续视试点情况评估是否扩展。

## Fullscreen API 与全屏容器

portal 面板缺省挂在 body，而浏览器全屏（Fullscreen API）只渲染全屏元素子树——子树外内容全部不可见。适配口径：

- **缺省目标全屏感知**：组件 owner 处于全屏元素逻辑子树内（`document.fullscreenElement`，Safari 旧版 `webkitFullscreenElement` 兜底；跨 Shadow DOM 判定）时，未显式指定目标的 portal 自动挂入该全屏元素；owner 在子树外则挂 body——防止退出全屏后出现「页外幽灵浮层」盖住页面。
- **全屏元素即组件自身**：当 `fullscreenElement === owner` 时，portal 宿主挂入组件自身 `shadowRoot`，避免组件无默认插槽时不渲染或 `:scope > *` 桥接把面板自吞。
- **动态迁移**：面板打开期间进出全屏，共享 `fullscreenchange` 监听（标准 + webkit 前缀双挂）对活跃 portal 会话无损迁移挂载点——面板引用、锚点、桥接节点、焦点全部保持，不销毁会话；末个会话销毁即断开监听。
- **显式 `append-to` 优先**：指定了目标容器的会话尊重调用方，不做全屏劫持、不参与迁移。
- **辨析**：`oas-modal` 的 `fullscreen` 属性是 CSS 铺满视口（组件形态），与浏览器 Fullscreen API 正交，互不改写。
- **原生 top-layer 试点（opt-in）**：`oas-modal` / `oas-drawer` 设 `top-layer` 后，模态以 `<dialog>.showModal()` 挂入浏览器 top-layer（`no-mask` 非模态改用 Popover API 进 top-layer 而不锁背景），从标准层面免疫祖先包含块捕获与 z-index 竞争；其内部打开的浮层自动归入该顶层宿主，不被原生模态屏蔽；不支持的环境自动回退共享 `div` portal。

## 模态背景 `inert` 与可访问性

模态浮层仅靠视觉遮罩，挡不住读屏虚拟光标、页内查找（Ctrl+F）与语音控制触达遮罩后的控件。`oas-modal` / `oas-drawer` / `oas-command` / `oas-tour`（仅 `mode: 'dialog'` 步骤）打开时默认对背景施加 `inert` 属性：

- **默认开**：`inert-background` 缺省 `on`——模态激活期间沿模态祖先链对背景兄弟子树施加 `inert`；`inert-background="off"` 回退为不改背景。
- **嵌套模态只豁免栈顶**：多个模态同开时，仅栈顶（最近激活）模态的可交互路径保持可用，下层模态与页面背景一并屏蔽；栈顶关闭自动回退，豁免路径切换到下一层模态。
- **精确还原**：关闭 / 断连时逐节点还原——宿主原本自带 `inert` 的节点保持原状，本轮新设的移除，未改动的节点不触碰。
- **快照语义边界**：模态期间外部代码对本轮已屏蔽节点再写 `inert`，关闭还原时按打开前快照恢复；模态期间新增的 background 节点在下一次模态栈变化时纳入屏蔽（兼容晚挂载浮层宿主）。
- **边界**：`oas-modal` / `oas-drawer` 带 `no-mask` 时不施加；不为第三方非 OAS 浮层施加 inert。

## 软键盘、visualViewport 与打印

**锚定定位与软键盘**：

- 浮层翻转与视口夹取按 `visualViewport` 可视矩形计算（含 `offsetLeft` / `offsetTop` 推移量）——软键盘顶起、捏合缩放、浏览器工具栏伸缩后的可见区域才算边界；无 `visualViewport` 的环境（桌面 / SSR / 老引擎）回落布局视口。
- `oas-popover` / `oas-select`（PC 展开态）开态订阅 `visualViewport` 的 `resize` + `scroll` 重定位：iOS 键盘把可视带在布局视口内推移时（offset 型，不触发窗口 resize / scroll），fixed 面板跟随贴合可视带；滚动重定位不触发「滚动即关」。
- `oas-bottom-sheet` / `oas-share-sheet` 键盘感知高度收紧：键盘可见（内插超阈值，默认 120px）时把面板 max-height 收紧到可见视口高减去上下安全余量，恢复时回到 CSS 缺省（`80vh` / `80dvh` 规则）。内插按 `innerHeight - offsetTop - visualViewport.height` 计算——iOS 是 offset 型（布局视口不动、可视带缩小且被推起，扣 `offsetTop` 防遮挡高估），Android 是 resize 型（布局视口同步压缩、内插为 0，布局本身已避让）。

**打印**：

- 打印媒体（`@media print`）下 portal 宿主整体 `display: none !important`；`oas-modal` / `oas-drawer` 组件自身样式同样在打印媒体隐藏（覆盖未 portal 的原位形态）——不删 DOM、不派发关闭事件，切回屏幕媒体自动恢复原开态。
- `oas-table` / `oas-scheduler` 的数据打印视图是组件自身能力（table 打印时恒全量渲染窗口数据），不受浮层打印隐藏影响。

## 浏览器下限

容器查询（size queries + `cqw/cqi` 等单位）自 2025-08 起进入 **Baseline Widely Available**，三大引擎及 iOS Safari 16+ 全量支持。不支持的环境不会报错：`@container` 规则不匹配，组件回落为默认（宽容器）形态——即「按容器自适应」退化为「始终宽形态」，可用性与信息完整度不受影响。

本页其余能力的下限：`inert` 属性自 2025-10 起 **Baseline Widely Available**（不支持的引擎不阻断焦点但不屏蔽读屏/查找，行为退化为仅视觉遮罩）；Fullscreen API 三大引擎均已支持（Safari 旧版经 `webkitFullscreenElement` / `webkitfullscreenchange` 前缀兜底，无全屏能力的环境按无全屏处理、portal 回落 body）；`visualViewport` 无该对象的环境按布局视口与零键盘内插处理，不抛错。

样式查询（`@container style(...)`）与省略条件语法（`@container <name> { }`）更新，OAS 组件不使用（滚动状态查询同样不用）；若宿主自行使用，注意它们各自的浏览器下限高于 size queries。
