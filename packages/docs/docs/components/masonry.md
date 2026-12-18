---
description: 基于 CSS columns 的瀑布流布局容器，子项自动均分到各列且不被拆分。
---

# Masonry 瀑布流

基于 CSS columns 的瀑布流布局容器，子项自动均分到各列且不被拆分。

## 基础用法

<DemoBlock title="四列瀑布流">
  <oas-masonry style="width: 100%">
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>短卡片</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>这是一段比较高的内容，用于演示瀑布流下不同高度的卡片如何错落排布，这里再补几行文字撑高卡片。</p><p>第二段文字。</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>中等高度</p><p>附加说明。</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>又一短卡片</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>高一点的卡片，包含多行描述文字与列表。</p><ul><li>要点一</li><li>要点二</li></ul></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>普通卡片</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-2)"><p>最后一列示例。</p></oas-card>
  </oas-masonry>
</DemoBlock>

## 列数与间距

<DemoBlock title="三列、加大间距">
  <oas-masonry columns="3" gap="16" style="width: 100%">
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>内容 A</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>内容 B，高度不一时瀑布流自动补位。</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>内容 C</p></oas-card>
    <oas-card style="margin-bottom: var(--oas-space-3)"><p>内容 D</p></oas-card>
  </oas-masonry>
</DemoBlock>

## 响应式列数

`columns` 支持断点简写：基础值 + 空格分隔的若干 `断点:值`（断点 `sm`=640 / `md`=768 / `lg`=1024 / `xl`=1280，移动优先）。断点按**本组件宿主的实际宽度**判定（容器口径）：放进窄栏 / 窄卡片时列数跟随实际可用宽度，而不是跟着窗口宽度——同一页面里并排两列窄容器会各自按自己的宽度取列数。

<DemoBlock title="基础 2 列、md 3 列、lg 4 列">
  <oas-masonry columns="2 md:3 lg:4" style="width: 100%">
    <oas-card><p>列数按本组件所在区域的宽度切换，与窗口宽度无关。</p></oas-card>
    <oas-card><p>断点表：`sm`=640px / `md`=768px / `lg`=1024px / `xl`=1280px（移动优先 min-width），低于断点用基础值。</p></oas-card>
    <oas-card><p>这是第三张卡片，用于演示多列分布。</p></oas-card>
    <oas-card><p>第四张卡片。</p></oas-card>
    <oas-card><p>第五张卡片，列数变化时子项自动重排。</p></oas-card>
    <oas-card><p>第六张卡片。</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    注意：本演示位于文档正文列内（宽约 570px），按容器口径命中基础值 2 列；把组件放进更宽的宿主（≥768px / ≥1024px）才会切到 3 / 4 列——这正是容器口径与视口口径的区别。
  </p>
</DemoBlock>

## 行列间距分离

<DemoBlock title="行距 12、列距 24">
  <oas-masonry columns="3" gap="12 24" style="width: 100%">
    <oas-card><p>行间距 12px（子项 margin-bottom）、列间距 24px（column-gap），两值用空格分隔：`gap="行 列"`。</p></oas-card>
    <oas-card><p>内容 B。</p></oas-card>
    <oas-card><p>内容 C。</p></oas-card>
    <oas-card><p>内容 D。</p></oas-card>
    <oas-card><p>内容 E。</p></oas-card>
  </oas-masonry>
</DemoBlock>

## fresh 持续重排

<DemoBlock title="fresh：监听子项尺寸变化">
  <oas-masonry columns="3" fresh style="width: 100%">
    <oas-card><p>开启 `fresh` 后，组件用 ResizeObserver 持续监听子项尺寸变化（如图片晚到导致高度变化），每次变化触发一次重算机会。</p></oas-card>
    <oas-card><p>内容 B。</p></oas-card>
    <oas-card><p>内容 C，较高。</p><p>补充说明。</p></oas-card>
    <oas-card><p>内容 D。</p></oas-card>
    <oas-card><p>内容 E。</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    CSS columns 实现下子项尺寸变化时浏览器本就自动重排；`fresh` 保证组件有额外的重算/重排机会（语义对齐 + 未来切换 JS 实现的钩子）。
  </p>
</DemoBlock>

## column 指定列

<DemoBlock title="指定子项所属列">
  <oas-masonry columns="4" style="width: 100%">
    <oas-card column="2"><p>这张卡片带 `column="2"`，被重排到第 2 列。</p></oas-card>
    <oas-card column="4"><p>这张卡片带 `column="4"`，被重排到第 4 列。</p></oas-card>
    <oas-card><p>普通卡片 A，自动填充。</p></oas-card>
    <oas-card><p>普通卡片 B。</p></oas-card>
    <oas-card><p>普通卡片 C。</p></oas-card>
    <oas-card><p>普通卡片 D。</p></oas-card>
    <oas-card><p>普通卡片 E。</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    子项 `column`（1-based）指定所属列，超出当前列数/非数字的值被忽略（dev 告警）。配合响应式列数时按当前生效列数重算。
  </p>
</DemoBlock>

## 顺序瀑布流（sequential）

默认瀑布流按高度均衡分配到各列；`sequential` 改为**按原始顺序逐列轮转填充**——第 i 项落第 `i % 列数 + 1` 列，阅读顺序跨列推进（1→列1、2→列2、…、回到列1）。与子项 `column` 指定列互斥（sequential 生效时忽略 column）；断点列数变化时按当前生效列数重算。

<DemoBlock title="sequential 按原始顺序逐列轮转">
  <oas-masonry columns="3" sequential style="width: 100%">
    <oas-card class="seq-1"><p><strong>卡片 1</strong> → 第 1 列顶部</p></oas-card>
    <oas-card class="seq-2"><p><strong>卡片 2</strong> → 第 2 列顶部</p></oas-card>
    <oas-card class="seq-3"><p><strong>卡片 3</strong> → 第 3 列顶部</p></oas-card>
    <oas-card class="seq-4"><p><strong>卡片 4</strong> → 回到第 1 列</p></oas-card>
    <oas-card class="seq-5"><p><strong>卡片 5</strong> → 第 2 列</p></oas-card>
    <oas-card class="seq-6"><p><strong>卡片 6</strong> → 第 3 列</p></oas-card>
  </oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    等高卡片下三列恰好各占 2 项（1/4、2/5、3/6）；子项高度悬殊时 CSS columns 仍按高度均衡填列，轮转只在等高项下严格成立。
  </p>
</DemoBlock>

## 无子项

<DemoBlock title="空容器">
  <oas-masonry style="width: 100%; min-height: 80px; border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md)"></oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    无子项时不报错，正常渲染空容器。
  </p>
</DemoBlock>

## items 数据驱动

<DemoBlock title="items JSON 数组渲染卡片流">
  <oas-masonry style="width: 100%" items='[{"text":"短卡片 A"},{"text":"这是一段比较高的内容，用于演示 items 数据驱动下不同高度的卡片如何错落排布，这里再补几行文字撑高卡片。","height":180},{"text":"中等高度卡片","height":120},{"text":"又一短卡片"},{"text":"高一点的卡片，包含多行描述文字。","height":200},{"text":"普通卡片"},{"text":"最后一列示例。"}]'></oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    `items` 为 JSON 数组（也可 JS 里 `el.items = [...]` property 赋值）：`text` 纯文本渲染进卡片、`height` 子项最小高度（px）。items 显式非空时优先于 slot 子元素（子元素忽略）；缺省/空数组/非法 JSON 回落 slot 通道。
  </p>
</DemoBlock>

<DemoBlock title="items 指定列（column）">
  <oas-masonry style="width: 100%" columns="4" items='[{"text":"这张卡片 column=2，被重排到第 2 列。","column":2},{"text":"这张卡片 column=4，被重排到第 4 列。","column":4},{"text":"普通卡片 A，自动填充。"},{"text":"普通卡片 B。"},{"text":"普通卡片 C。"},{"text":"普通卡片 D。"},{"text":"普通卡片 E。"}]'></oas-masonry>
  <p style="width: 100%; margin: var(--oas-space-2) 0 0; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">
    `column` 字段（1-based）指定所属列，与子元素 `column` 属性共用同一套重排逻辑；本演示用固定 4 列（`columns="4"`）便于观察落位，断点列数下的重算按当前生效列数进行（超出当前列数的 `column` 值忽略）。
  </p>
</DemoBlock>

## API

### oas-masonry

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `columns` | 列数（默认 4）；支持断点简写：空格分隔的基础值 + 若干 `断点:值`（如 `1 md:2 lg:4`，断点表 `sm`=640px / `md`=768px / `lg`=1024px / `xl`=1280px，移动优先 min-width，低于断点用基础值）；断点判定基准 = **本组件宿主宽度**（容器口径，随组件被放置的容器宽度变化，与窗口宽无关）；非正整数/非数字回退 1 | — | — |
| `fresh` | 持续监听子项尺寸变化（ResizeObserver），变化时触发一次重算机会；CSS columns 实现下浏览器本就自动重排，fresh 为语义对齐与未来切换 JS 实现的钩子 | `boolean` | — |
| `gap` | 间距（px，默认 8）。单值=列距；两值「行 列」（如 `8 16`）行距作用于子项 margin-bottom、列距作用于 column-gap；纯数字自动补 px；非法值回退默认 | — | — |
| `items` | 瀑布流项 JSON `[{text, height?, column?}]`，也可 property 赋数组；items 显式非空时优先于 slot 子元素（子元素忽略），缺省/空数组/非法 JSON 回落 slot 通道（非法 JSON dev 告警，同值去重）。text 纯文本安全渲染；height 子项最小高度（px，写入渲染项 min-height）；column 指定列（1-based，与子元素 column 属性同一套重排逻辑） | `MasonryItem[] \| string` | `[]` |
| `sequential` | 顺序瀑布流：按原始顺序逐列轮转填充而非最短列优先；与子项 column 互斥（sequential 优先） | `boolean` | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 瀑布流子项，子项自动 `break-inside: avoid`；带 `column` 属性（1-based）的子项会被重排到指定列；items 属性显式非空时子项被忽略（items 优先） |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-masonry-columns`（派生） | 列数覆盖通道（优先于断点命中值）。断点简写时默认值回落内部变量 `--oas-masonry-columns-cq`：由 `@container oas-masonry` 按宿主宽度写入 | `var(--oas-masonry-columns-cq, ${base})` |
| `--oas-masonry-item-gap`（派生） | 子项行距（`gap` 两值语法时写入子项 margin-bottom；未设置时回落 `--oas-space-2`） | `var(--oas-space-2)` |

### 子元素属性

| 子项属性 | 说明 |
| --- | --- |
| `column` | 指定子项所属列（1-based）：CSS columns 实现下按列重排 DOM，把子项物理移动到目标列；配合响应式列数时按当前生效列数重算。非法值（非整数/≤0/超出当前列数）忽略 + dev 告警 |

部件：`::part(masonry)` 瀑布流容器、`::part(masonry-item)` 渲染项（items 通道每项）。
