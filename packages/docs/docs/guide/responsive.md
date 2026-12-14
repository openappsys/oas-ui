---
description: 组件内部适配走容器查询（按宿主容器宽度）、页面骨架走视口断点——两套响应式口径的分工、组件里的命名容器约定与浏览器下限。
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

下拉、弹层这类「锚定/全屏」浮层，原位 `position: fixed` 会被 transform / filter / backdrop-filter / contain 祖先捕获包含块（审计实测：偏移 +17~+670px、全屏遮罩退化成祖先盒）——本库 modal 自带 backdrop-filter，**玻璃容器里嵌表单即可触发**，不是罕见边角。

**当前状态**：浮层组件面板**默认 portal**（打开时移入 body 级宿主、关闭还原原位；CSS 变量/主题/宿主状态由设施转发）；`portal="off"` 回退原位。已覆盖：form 下拉族（select / combobox / auto-complete / date-picker / time-picker / tree-select / cascader / mentions）、dropdown / popconfirm / contextmenu / table 过滤面板与单元格浮层、avatar-group 折叠弹层、chart 悬停浮层、kanban 移动菜单、commerce coupon / filter 抽屉、upload 预览与裁剪、feedback 全屏遮罩族（page-loading / backdrop / bottom-sheet / curtain / share-sheet）。锚定例外：navigation-menu 面板为 absolute 锚定（不受包含块捕获影响，不 portal）；视口锚定组件（back-top / affix / app-bar 等）不适用本节。

三个约定：

- 玻璃 / 动画容器内的下拉被捕获错位：可在该实例显式 `portal="on"`（接受上述已知边界）；
- `::part` 定位在 portal 态迁移到宿主级选择器（`.oas-portal-select::part(...)`），变量通道不受影响；
- 视口锚定组件（back-top / affix / app-bar 等）不适用本节——视口锚定是它们的功能本身。

已知边界（两害相权的取舍）：

- **移动端内嵌承载件恒原位**：date-picker / time-picker / select / cascader / tree-select / combobox 的移动端底部抽屉是内部实现容器（内嵌于组件 shadow 的 `oas-bottom-sheet`），恒不 portal——搬移会把消费方面板物理搬出其 shadow（样式全丢）。代价：glass 主题下若抽屉的外层容器带 `backdrop-filter`（如 modal 内嵌 date-picker 的移动形态），抽屉会锚定到该容器而非视口（默认主题 `--oas-glass-blur: none` 不受影响）。

## 浏览器下限

容器查询（size queries + `cqw/cqi` 等单位）自 2025-08 起进入 **Baseline Widely Available**，三大引擎及 iOS Safari 16+ 全量支持。不支持的环境不会报错：`@container` 规则不匹配，组件回落为默认（宽容器）形态——即「按容器自适应」退化为「始终宽形态」，可用性与信息完整度不受影响。

样式查询（`@container style(...)`）与省略条件语法（`@container <name> { }`）更新，OAS 组件不使用（滚动状态查询同样不用）；若宿主自行使用，注意它们各自的浏览器下限高于 size queries。
