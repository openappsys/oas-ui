---
description: 下拉选择器，支持单选、多选、分组、可清空、远程搜索与自定义创建，尺寸/校验态/受控展开/多选上限齐备，键盘可操作。
---

# Select 选择器

下拉选择器，支持单选、多选、分组、可清空、远程搜索与自定义创建，尺寸/校验态/受控展开/多选上限齐备，键盘可操作。

## 单选

<DemoBlock title="单选">
  <oas-select placeholder="请选择水果" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"}]'></oas-select>
</DemoBlock>

## 无障碍名称（label）

<DemoBlock title="label（可访问名称）">
  <oas-select id="select-label-set" label="所属城市" placeholder="请选择城市" options='[{"label":"北京","value":"bj"},{"label":"上海","value":"sh"}]'></oas-select>
  <oas-select id="select-label-fallback" placeholder="无 label，回退占位文本" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
  <span id="select-label-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 280px"></span>
</DemoBlock>

`label` 作为触发器的可访问名称（`aria-label`）来源：设置后读屏朗读该名称并优先于占位文本；未设置时回退 `placeholder`。字段标签的可视渲染位由 `oas-form-item` 承担，`label for` 原生关联（点击聚焦）走 form-associated 通道。

## 预设值

<DemoBlock title="预设值（value）">
  <oas-select value="banana" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
</DemoBlock>

## 多选

<DemoBlock title="多选（multiple）">
  <oas-select multiple value='["apple","banana","orange","strawberry"]' placeholder="可多选" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"},{"label":"西瓜","value":"watermelon"}]'></oas-select>
</DemoBlock>

多选时 `value` 为 JSON 数组，选中项以标签展示，可单独移除；标签默认换行展示、触发器随内容增高（不设置 `max-tag-count` 时不会折叠）。

## 隐藏已选项（hide-selected）

<DemoBlock title="hide-selected：多选时已选选项从下拉隐藏">
  <oas-select id="select-hide-selected" multiple hide-selected clearable placeholder="选中的不再出现" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"}]'></oas-select>
  <span id="select-hide-selected-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 200px"></span>
</DemoBlock>

`hide-selected`（仅多选生效）让已选选项从下拉列表隐藏——列表只展示「还可以选什么」，适合选项较多的多选场景；清空（clearable）或移除标签后选项自动回到列表。全部选完时下拉显示空态。

## 禁用

<DemoBlock title="禁用">
  <oas-select disabled value="apple" placeholder="禁用" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
</DemoBlock>

## 尺寸

<DemoBlock title="尺寸（size）">
  <oas-space size="small">
    <oas-select size="small" placeholder="small" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select placeholder="medium（默认）" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select size="large" placeholder="large" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  </oas-space>
</DemoBlock>

`size` 支持 `small` / `medium`（默认）/ `large`，控高与字号对齐全局尺寸 token；未显式设置时就近读取 `oas-config-provider` 的 `size` 注入（全局密度联动）。表格内用 `small`、筛选条用 `large` 等场景直接可用。

## 形态

<DemoBlock title="variant 形态">
  <oas-space size="small">
    <oas-select placeholder="outlined（默认）" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-select variant="filled" placeholder="filled 填充" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-select variant="borderless" placeholder="borderless 无框" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
  </oas-space>
</DemoBlock>

`variant` 对齐 `oas-input` 三值形态：`outlined`（默认描边）/ `filled`（填充底色，聚焦/展开才出边框）/ `borderless`（无框无底色，用于纯文本嵌入或筛选条等低装饰场景）；另加第 4 值 `chip`（属性面板编辑形态，见下节）；非法值静默回落默认。`status` 校验态语义色优先于形态底色。

## 属性面板模式（variant="chip"）

<DemoBlock title="属性面板 chip 编辑形态（workflow 状态）">
  <oas-space size="small" direction="vertical">
    <oas-select id="select-chip-workflow" variant="chip" value="in-progress" label="状态" options='[{"label":"待处理","value":"todo","dot":"var(--oas-preset-gold)"},{"label":"进行中","value":"in-progress","dot":"var(--oas-preset-blue)"},{"label":"负责人评审","value":"review","avatarText":"评审人"},{"label":"已完成","value":"done","dot":"var(--oas-preset-green)","avatarText":"完"},{"label":"已阻塞","value":"blocked","dot":"var(--oas-preset-red)"}]'></oas-select>
    <oas-tag id="select-chip-result" type="info">oas-change: in-progress</oas-tag>
  </oas-space>
</DemoBlock>

`variant="chip"` 把触发器换成属性面板常见的紧凑胶囊：高度 24px（CSS 变量 `--oas-select-chip-height` 可调）、弱底（hover 微强调）、无边框框选感（选中态不描边，仅聚焦/展开出焦点环），宽度随内容收缩。触发器与选项行首渲染「首元素槽」：按序取选项的 `dot` 色点（8px）→ `avatarText` 迷你头像（16px，取首字符）→ `icon` 图标，再接选中项 label 与下拉 chevron；`dot` 与 `avatarText` 同时给时 `dot` 优先。选中即派发 `oas-change`（与既有 select 一致），空值走 `placeholder` 占位；`size` / `status` / `multiple` 等既有属性可组合（chip 形态以自身 CSS 为主，size 只联动字号）。字段级编辑场景（属性抽屉、详情面板）可由此替代手写状态胶囊。

## 校验状态

<DemoBlock title="校验状态（status）">
  <oas-space size="small">
    <oas-select status="success" value="apple" placeholder="success" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-select status="warning" placeholder="warning" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-select status="error" placeholder="error" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
  </oas-space>
</DemoBlock>

`status` 支持 `success` / `warning` / `error`，联动触发器边框与焦点环颜色；`error` 会同步宿主 `aria-invalid="true"`（屏幕阅读器可识别校验失败），宿主直接设 `aria-invalid` 也能获得同等视觉。常与表单校验联动使用。

## 只读

<DemoBlock title="只读（readonly）与禁用对比">
  <oas-space size="small">
    <oas-select readonly value="banana" placeholder="只读" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select disabled value="banana" placeholder="禁用" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select readonly multiple value='["apple","banana"]' placeholder="多选只读" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  </oas-space>
</DemoBlock>

`readonly` 与 `disabled` 是两种表单语义：只读可聚焦、可复制、不弹下拉、值照常提交（清空与标签移除入口一并隐藏）；禁用不可聚焦、值不提交。展示「由别处决定的值」用只读，禁用交互用禁用。

## 空态

<DemoBlock title="无数据">
  <oas-select placeholder="暂无选项" options='[]'></oas-select>
</DemoBlock>

选项为空时下拉显示「暂无数据」。

## 自定义空态

<DemoBlock title="自定义空态（empty 插槽）">
  <oas-select searchable placeholder="输入不存在的关键词看空态" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'>
    <template slot="empty">
      <span style="display:inline-flex;align-items:center;gap:4px">🍒 没有找到匹配的水果</span>
    </template>
  </oas-select>
</DemoBlock>

`template[slot="empty"]` 同时覆盖「暂无数据」与「无匹配选项」两处默认文案（走 locale registry），克隆进下拉空态区。

## 可搜索

<DemoBlock title="可搜索（searchable）">
  <oas-select searchable placeholder="输入关键词过滤" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"},{"label":"西瓜","value":"watermelon"}]'></oas-select>
</DemoBlock>

打开下拉后可直接输入过滤，无匹配时显示「无匹配选项」。

## 自定义过滤

<DemoBlock title="自定义过滤（filterMethod）">
  <oas-select id="select-filter" searchable placeholder="试试输入 apple / 果" options='[{"label":"苹果 Apple","value":"apple"},{"label":"香蕉 Banana","value":"banana"},{"label":"橙子 Orange","value":"orange"}]'></oas-select>
</DemoBlock>

默认按 `label` 包含匹配；设置 `el.filterMethod = (query, option) => boolean`（JS property 通道，attribute 传不了函数）可接管本地过滤，`query` 为原始输入、`option` 为完整选项对象。本例（见本页底部脚本）同时匹配 `value` 与 `label`（拼音首字母等自定义规则同理）；`remote` 模式下数据面过滤由宿主负责，`filterMethod` 不生效。

## 搜索输入受控（input-value）

<DemoBlock title="input-value（受控搜索词）">
  <oas-select id="select-input-value" searchable placeholder="输入关键词，属性实时回显" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  <span id="select-input-value-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

`input-value` 让搜索词可控：属性在场即搜索框的真相源（预设/外部更新会同步进搜索框并重过滤）；用户输入写回属性并派发 `oas-input-value-change`（`detail: { value }`），宿主可监听事件也可直接读属性。

## 保留搜索词（reserve-keyword）

<DemoBlock title="reserve-keyword（选中后保留搜索词）">
  <oas-space size="small">
    <oas-select multiple searchable placeholder="默认：选中后清空搜索词" options='[{"label":"苹果","value":"apple"},{"label":"苹果汁","value":"juice"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-select multiple searchable reserve-keyword placeholder="reserve-keyword：保留搜索词" options='[{"label":"苹果","value":"apple"},{"label":"苹果汁","value":"juice"},{"label":"香蕉","value":"banana"}]'></oas-select>
  </oas-space>
</DemoBlock>

多选 + 可搜索时，选中一项后默认清空搜索词（列表恢复全量，方便连续挑选不同项）；设置 `reserve-keyword` 后保留搜索词，适合在同类结果里连续多选。

## 高亮首项（default-active-first-option）

<DemoBlock title="default-active-first-option（展开高亮第一项）">
  <oas-space size="small">
    <oas-select value="orange" placeholder="缺省：高亮当前选中项" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select value="orange" default-active-first-option placeholder="设置后：高亮第一项" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  </oas-space>
</DemoBlock>

设置后展开下拉高亮第一个可见项（回车即选首项），缺省高亮当前选中项。

## 分组

<DemoBlock title="分组（group）">
  <oas-select placeholder="按组浏览" options='[{"group":"温带水果","label":"苹果","value":"apple"},{"group":"温带水果","label":"梨","value":"pear"},{"group":"热带水果","label":"香蕉","value":"banana"},{"group":"热带水果","label":"芒果","value":"mango"},{"label":"其他","value":"other"}]'></oas-select>
</DemoBlock>

<DemoBlock title="分组多选">
  <oas-select multiple placeholder="分组多选" options='[{"group":"温带水果","label":"苹果","value":"apple"},{"group":"温带水果","label":"梨","value":"pear"},{"group":"热带水果","label":"香蕉","value":"banana"},{"group":"热带水果","label":"芒果","value":"mango"}]'></oas-select>
</DemoBlock>

选项带 `group` 字段时按组渲染组标题（不可选），组内选项缩进；键盘 `↑`/`↓` 跨组连续导航。

## 可清空

<DemoBlock title="可清空（clearable）">
  <oas-select clearable value="apple" placeholder="可清空" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  <oas-select clearable multiple value='["apple","banana"]' placeholder="多选可清空" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
</DemoBlock>

有选中值时显示清空按钮，点击清空值并派发 `oas-clear` 与 `oas-change`。

## 触发器前后缀与自定义图标

<DemoBlock title="prefix / suffix / suffix-icon / clear-icon 插槽与 show-arrow">
  <oas-space size="small" direction="vertical">
    <oas-select id="select-affix-demo" style="width: 280px" placeholder="前缀图标 + 后缀文本" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'>
      <template slot="prefix"><span style="display:inline-flex">📍</span></template>
      <template slot="suffix"><span style="display:inline-flex">城市</span></template>
    </oas-select>
    <oas-select id="select-icons-demo" clearable value="apple" placeholder="自定义下拉箭头与清空图标" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'>
      <template slot="suffix-icon"><span style="display:inline-flex">⌄</span></template>
      <template slot="clear-icon"><span style="display:inline-flex">✕</span></template>
    </oas-select>
    <oas-select id="select-no-arrow" show-arrow="false" placeholder="隐藏下拉箭头（show-arrow）" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
  </oas-space>
</DemoBlock>

`template[slot="prefix"]` / `template[slot="suffix"]` 渲染进触发器前后缀（图标、单位文本等）；`template[slot="suffix-icon"]` 替换默认下拉箭头（展开时随容器旋转）；`template[slot="clear-icon"]` 替换清空按钮默认 × 图标。`show-arrow="false"` 隐藏默认箭头（无箭头的搜索触发等场景）。

## 远程搜索

<DemoBlock title="远程搜索（remote + loading）">
  <oas-select id="select-remote" remote searchable placeholder="输入关键词模拟远程搜索" options='[]'></oas-select>
  <span id="select-remote-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 180px"></span>
</DemoBlock>

`remote` 模式下组件不做本地过滤，输入派发 `oas-input` 供宿主请求；请求期间由宿主置 `loading` 显示加载占位。示例中模拟 800ms 延迟过滤：

<DemoBlock title="远程加载占位">
  <oas-select remote searchable loading placeholder="loading 占位演示" options='[]'></oas-select>
</DemoBlock>

## 加载文案（loading-text）

<DemoBlock title="loading-text（自定义加载文案）">
  <oas-select remote searchable loading loading-text="数据加载中，请稍候…" placeholder="加载占位自定义文案" options='[]'></oas-select>
</DemoBlock>

`loading-text` 覆盖加载占位的默认文案（缺省走 locale 内置文案），与 `remote` / `loading` 搭配使用。

## 远程搜索防抖

<DemoBlock title="远程搜索防抖（debounce）">
  <oas-select id="select-debounce" remote searchable debounce="300" placeholder="连续输入只派发末次" options='[]'></oas-select>
  <span id="select-debounce-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

`debounce`（毫秒，默认 `0` 立即派发不干扰现状）只作用于 `remote` 模式的 `oas-input` 事件派发——窗口内连续输入合并为末次一次，宿主免写 `setTimeout` 样板；本地过滤不受影响（始终即时）。

## 标签折叠

<DemoBlock title="标签折叠（max-tag-count）">
  <oas-select multiple max-tag-count="2" value='["apple","banana","orange","strawberry"]' placeholder="超出折叠为 +N" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"},{"label":"西瓜","value":"watermelon"}]'></oas-select>
</DemoBlock>

多选标签默认换行展示、不折叠；仅显式设置 `max-tag-count` 时按数量折叠为 `+N`（悬浮显示剩余项）。

## 提示文案与自适应宽度

<DemoBlock title="hint 提示 / auto-width 自适应宽度">
  <oas-space size="small" direction="vertical">
    <oas-select hint="选择你的常驻城市，可随时修改" placeholder="触发器下方提示文案（hint）" options='[{"label":"北京","value":"bj"},{"label":"上海","value":"sh"}]'></oas-select>
    <oas-select auto-width value="banana" placeholder="auto-width" options='[{"label":"苹果","value":"apple"},{"label":"香蕉 Banana","value":"banana"}]'></oas-select>
  </oas-space>
</DemoBlock>

`hint` 在触发器下方渲染一行提示文案（`aria-describedby` 关联，读屏可达）；`auto-width` 让触发器宽度随选中项/内容自适应收缩（缺省固定 `220px`）。

## 触发器预留最宽选项（reserve-width）

<DemoBlock title="reserve-width + auto-width：切值不抖（点开下拉切换选中项对比）">
  <oas-space size="small" direction="vertical">
    <oas-select id="sel-reserve" reserve-width auto-width value="a" placeholder="选择对齐" options='[{"label":"左对齐","value":"a"},{"label":"居中对齐","value":"b"},{"label":"两端对齐并自动换行","value":"c"}]'></oas-select>
    <oas-select id="sel-narrow" auto-width value="a" placeholder="对照（无预留）" options='[{"label":"左对齐","value":"a"},{"label":"居中对齐","value":"b"},{"label":"两端对齐并自动换行","value":"c"}]'></oas-select>
  </oas-space>
  <div style="margin-top: var(--oas-space-2)">
    <span id="sel-reserve-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  </div>
</DemoBlock>

`reserve-width`（opt-in）量测全部选项 label 与 placeholder 的最大文本宽，锁定触发器最小宽度：切换选中值时触发器尺寸不抖动。常与 `auto-width` 组合——宽度随内容收缩后由预留值托底（上方第一个 select 锁定到最宽选项，第二个为对照；点开下拉切换选中项即可看到差别）。`options` 属性与子元素声明式通道都参与量测，带 `Option.icon` 的选项额外计入 1em 图标与行 gap，内容变化自动重测；移除属性解除锁定。文本宽为近似值（触发器余量经 CSS 变量 `--oas-select-reserve-pad` 调整，默认 46px）。

## 多选上限

<DemoBlock title="多选上限（max-count）">
  <oas-space size="small">
    <oas-select id="select-max" multiple max-count="2" placeholder="最多选 2 项" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"}]'></oas-select>
    <oas-tag id="select-max-log" type="warning">超限提示</oas-tag>
  </oas-space>
</DemoBlock>

`multiple` 模式设置 `max-count` 后，选中数达上限时未选项禁用置灰（已选项仍可取消，取消后恢复可选）；点击/键盘尝试超限选择派发 `oas-exceed-limit`（`detail: { value, max }`），本例用它更新提示标签。单选模式 `max-count` 不生效。投票、标签数上限等场景直接可用。

## 允许创建

<DemoBlock title="允许创建（allow-create）">
  <oas-select id="select-create" allow-create searchable placeholder="输入不存在的选项创建" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  <span id="select-create-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

搜索无匹配时显示「创建 xxx」项，点击或回车后以输入值创建新选项并纳入选中，创建时派发 `oas-create`（`detail: { value, label }` 为创建文本）。

## 选项图标（Option.icon）

`Option.icon` 是给常用「国家 / 语言 / 状态」选择减负的数据字段：值为 `@oas-ui/icons` 图标名，选项行、单选触发器与多选 chip 会统一渲染 `icon + label`。图标是装饰性节点（`aria-hidden`），可访问名称仍来自 `label`；未注册的图标回退纯文本并仅 devWarn 一次。任意富内容仍走 `oas-option-render` / `template[slot="option"]` 逃生口。

<DemoBlock title="选项图标（单选 + 多选）">
  <oas-select id="select-option-icon" value="zh-CN" options='[{"label":"简体中文","value":"zh-CN","icon":"language"},{"label":"English","value":"en","icon":"translate"},{"label":"设置","value":"settings","icon":"gear"}]'></oas-select>
  <oas-select id="select-option-icon-multi" multiple value='["zh-CN","en"]' options='[{"label":"简体中文","value":"zh-CN","icon":"language"},{"label":"English","value":"en","icon":"translate"},{"label":"设置","value":"settings","icon":"gear"}]'></oas-select>
</DemoBlock>

子元素声明式通道同名字段：`<oas-option value="zh-CN" icon="language">简体中文</oas-option>`。

## 自定义选项渲染

<DemoBlock title="自定义选项（图标 + 富文本）">
  <oas-select id="select-custom" multiple searchable placeholder="选择带图标的水果" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"}]'></oas-select>
</DemoBlock>

监听 `oas-option-render`（每个选项行）与 `oas-tag-render`（多选标签），`detail.element` 为对应文本容器，宿主可改写为任意内容（图标、富文本）；也可在组件内放 `<template slot="option">` / `<template slot="tag">` 提供静态骨架，`[data-option-label]` / `[data-tag-label]` 节点自动绑定选项/标签文本。

## 大数据量（虚拟滚动）

<DemoBlock title="万级选项虚拟滚动">
  <oas-select id="select-virtual" virtual searchable clearable item-height="36" placeholder="1 万条选项，滚动流畅" options='[]'></oas-select>
</DemoBlock>

设置 `virtual` 后仅渲染可视窗口（复用 `oas-virtual-list` 的窗口计算，首尾 padding 撑起滚动高度），万级选项滚动流畅；`item-height` 可调定高（默认 `36`）。键盘 `↑`/`↓` 导航时窗口自动跟随高亮项，`aria-activedescendant` 保持指向可见项；带 `group` 的选项自动回退全量渲染。

**虚拟模式的读屏通道**（`aria-activedescendant` 跨 shadow 时读屏软件解析不到，组件按形态提供双通道）：非 `searchable` 时活动项变更把**真实焦点**移入选项行（行上 `↑`/`↓`/`Enter`/`Space`/`Esc`/`Tab` 全键盘流，关闭/选中后焦点回触发器，滚动重建后焦点自动落回活动行）；`searchable` 时焦点留在搜索框，活动项改经面板内视觉隐藏 live region 播报「选项文本，N 之 M」。展开即聚焦/播报当前高亮项（每展开周期一次）。

## 下拉高度定制

<DemoBlock title="下拉高度（--oas-select-dropdown-height）">
  <oas-space size="small">
    <oas-select style="--oas-select-dropdown-height: 120px" placeholder="下拉最高 120px" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"},{"label":"西瓜","value":"watermelon"},{"label":"葡萄","value":"grape"}]'></oas-select>
    <oas-select id="select-height-virtual" virtual style="--oas-select-dropdown-height: 160px" placeholder="虚拟模式同样生效" options='[]'></oas-select>
  </oas-space>
</DemoBlock>

下拉最大高度走 CSS 变量 `--oas-select-dropdown-height`（默认 `240px`），宿主覆盖即可调整，不占属性 API；虚拟滚动模式同样跟随（重开下拉生效）。下拉宽度维持对齐触发器（通行做法是面板可更宽，等宽是保守基线）。

## 子元素声明式通道

除 `options` JSON 外，可用 `<oas-option>` 子元素声明式书写选项（对齐原生 `<select><option>` 心智：默认插槽文本为 label，属性对齐 `options` 字段——`value` / `disabled` / `group` 分组标题 / `icon` 选项图标）。`options` 属性*显式设置时优先*，未设置时解析子元素收敛到同一渲染路径（虚拟滚动 / 分组 / 搜索等能力完全一致）。子元素增删、属性与文本变化会自动重渲染（MutationObserver）。

<DemoBlock title="子元素声明式（对齐原生 select 心智）">
  <oas-space size="small" direction="vertical">
    <oas-select id="select-decl" placeholder="选择水果" value="banana">
      <oas-option value="apple" group="温带水果">苹果</oas-option>
      <oas-option value="banana" group="温带水果">香蕉</oas-option>
      <oas-option value="orange" group="热带水果">橙子</oas-option>
      <oas-option value="mango" group="热带水果">芒果</oas-option>
      <oas-option value="other" disabled>其他（禁用）</oas-option>
    </oas-select>
    <oas-space size="small">
      <oas-button id="select-decl-add" size="small">动态追加选项</oas-button>
      <oas-tag id="select-decl-result" type="info">oas-change: banana</oas-tag>
    </oas-space>
  </oas-space>
</DemoBlock>

## 字段映射（宿主 .map()）

业务数据字段名（`name`/`id`/`team` 等）与组件契约（`label`/`value`）不一致时，用宿主 `.map()` 一行对齐即可，无需字段别名属性——Web Components 的 JSON 序列化边界天然逼宿主过一道组装，字段映射在这一步零成本完成：

<DemoBlock title="业务字段映射（.map() 双通道）">
  <oas-space size="small" direction="vertical">
    <oas-select id="select-map-json" placeholder="options 通道（.map + property 赋值）"></oas-select>
    <oas-select id="select-map-child" placeholder="子元素通道（.map + oas-option）"></oas-select>
  </oas-space>
</DemoBlock>

两个通道等价（本页底部脚本）：`MEMBERS.map((m) => ({ label: m.name, value: m.id }))` 后走 `el.options = ...` property 赋值（setter 反射 attribute），或 `.map()` 生成 `<oas-option>` 子元素逐个追加。

## 下拉头尾插槽

<DemoBlock title="下拉头尾插槽（header / footer）">
  <oas-select id="select-header" multiple placeholder="全选条 + 追加操作" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'>
    <template slot="header">
      <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;margin:0">
        <input type="checkbox" id="select-header-all" />全选
      </label>
    </template>
    <template slot="footer">
      <button type="button" id="select-header-add" style="appearance:none;border:none;background:transparent;padding:0;color:var(--oas-color-primary);cursor:pointer;font-size:inherit">＋ 追加一项</button>
    </template>
  </oas-select>
</DemoBlock>

`template[slot="header"]` 渲染在搜索框之下、选项之上，`template[slot="footer"]` 渲染在选项之下（全选条、追加按钮等场景）。注意：键盘 `↑`/`↓` 导航不进入头尾区，头尾内的交互内容需可用 Tab 聚焦（如本例 checkbox/button）或建模为选项；逻辑由宿主自管。

## 受控展开

<DemoBlock title="受控展开（open + oas-open-change）">
  <oas-space size="small" direction="vertical">
    <oas-space size="small">
      <oas-select id="select-open-a" placeholder="① 选角色（选完自动展开 ②）" options='[{"label":"管理员","value":"admin"},{"label":"开发","value":"dev"},{"label":"访客","value":"guest"}]'></oas-select>
      <oas-select id="select-open-b" placeholder="② 选权限" options='[{"label":"读","value":"read"},{"label":"写","value":"write"},{"label":"删","value":"delete"}]'></oas-select>
    </oas-space>
    <oas-tag id="select-open-log" type="info">事件日志</oas-tag>
  </oas-space>
</DemoBlock>

设置 `open` 属性即受控展开（属性在场=展开、移除=收起，property 通道 `el.open = true` 同样可达）；用户手势（点击/Esc/点外部/选中收起）派发 `oas-open-change`（`detail: { open }`）但不强制写回——由宿主决定是否增删属性（对齐受控组件惯例）。本例：① 选完自动展开 ②，② 的关闭事件由宿主仲裁移除属性。

## 自动聚焦与 Tab 序

<DemoBlock title="autofocus / tabindex">
  <oas-space size="small" direction="vertical">
    <oas-select autofocus placeholder="挂载后自动聚焦（autofocus）" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-select id="select-tabindex" tabindex="2" placeholder="tabindex=2 透传触发器" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
  </oas-space>
</DemoBlock>

`autofocus` 挂载后自动聚焦触发器（原生 autofocus 不穿透 Shadow DOM，组件转接）；`tabindex` 透传到内部触发器控制 Tab 序（宿主属性写完即转移，避免宿主与触发器双 Tab 停靠点）。

## 展开方向

<DemoBlock title="展开方向（placement）">
  <oas-space size="small">
    <oas-select placement="top" placeholder="向上展开" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select placeholder="auto（默认）" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
    <oas-select placement="bottom" placeholder="向下展开" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  </oas-space>
</DemoBlock>

`placement` 支持 `auto`（默认，下方优先 + 空间不足自动翻转）/ `top`（强制上方）/ `bottom`（强制下方）。底部表单、向上弹更自然的长列表场景用 `top`。

## 选中对象

<DemoBlock title="选中对象（oas-change 携带 option）">
  <oas-select id="select-option-detail" placeholder="选择后看完整对象" options='[{"group":"温带","label":"苹果","value":"apple"},{"group":"热带","label":"香蕉","value":"banana"},{"group":"热带","label":"橙子","value":"orange"}]'></oas-select>
  <span id="select-option-detail-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 240px"></span>
</DemoBlock>

`oas-change` 的 `detail` 除 `value` 外携带完整选项对象：单选为 `option`（`label`/`value`/`group`/`disabled` 全量，未匹配为 `null`），多选为 `options` 数组——表单提交要完整对象时宿主不再需要反查。

## 焦点事件

<DemoBlock title="焦点事件（oas-focus / oas-blur）">
  <oas-space size="small">
    <oas-select id="select-focus" searchable placeholder="聚焦 / 失焦看日志" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
    <oas-tag id="select-focus-log" type="info">焦点日志</oas-tag>
  </oas-space>
</DemoBlock>

组件整体获得/失去焦点时派发 `oas-focus` / `oas-blur`（表单联动常用）；触发器 ↔ 搜索框等组件内焦点转移不误报。

## 事件

<DemoBlock title="变化事件">
  <oas-select id="select-event" multiple placeholder="选择后触发 oas-change" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-select>
  <span id="select-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 180px"></span>
</DemoBlock>

监听 `oas-change`，`detail.value` 单选为字符串、多选为数组：

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../.vitepress/theme/when-defined'
onMounted(() => {
  // reserve-width demo：切换选中项后显示触发器宽度（锁宽 vs 对照）
  const reserveOut = document.getElementById('sel-reserve-out')
  const reserveSel = document.getElementById('sel-reserve')
  const narrowSel = document.getElementById('sel-narrow')
  if (reserveSel && reserveOut) {
    const report = (el) => (el ? `（触发器宽 ${Math.round(el.getBoundingClientRect().width)}px）` : '')
    reserveSel.addEventListener('oas-change', (e) => {
      reserveOut.textContent = `已选：${e.detail.value} ${report(reserveSel)} vs 对照 ${report(narrowSel)}`
    })
  }

  const el = document.getElementById('select-event')
  const out = document.getElementById('select-output')
  el?.addEventListener('oas-change', (e) => {
    out.textContent = `oas-change: [${e.detail.value.join(', ')}]`
  })

  // hide-selected demo：展开/选择后回显剩余可选与当前值（真实链路可见反馈）
  const hideSel = document.getElementById('select-hide-selected')
  const hideSelOut = document.getElementById('select-hide-selected-output')
  const syncHideSel = () => {
    if (!hideSel || !hideSelOut) return
    const root = hideSel.shadowRoot
    const visible = root ? [...root.querySelectorAll('[role="option"] .option-label')].map((n) => n.textContent) : []
    let current = []
    try {
      current = JSON.parse(hideSel.getAttribute('value') ?? '[]')
    } catch {
      current = []
    }
    hideSelOut.textContent = `当前值: [${current.join(', ') || '—'}] · 下拉剩余 ${visible.length} 项`
  }
  hideSel?.addEventListener('oas-change', syncHideSel)
  hideSel?.addEventListener('oas-open-change', () => setTimeout(syncHideSel, 60))
  hideSel?.addEventListener('oas-clear', () => setTimeout(syncHideSel, 60))

  // 远程搜索 demo：模拟宿主请求，输入 800ms 后按 label 过滤回填 options
  const remote = document.getElementById('select-remote')
  const remoteOut = document.getElementById('select-remote-output')
  const REMOTE_ALL = [
    { label: '苹果', value: 'apple' },
    { label: '香蕉', value: 'banana' },
    { label: '橙子', value: 'orange' },
    { label: '草莓', value: 'strawberry' },
    { label: '西瓜', value: 'watermelon' },
  ]
  let remoteTimer = 0
  remote?.addEventListener('oas-input', (e) => {
    const q = e.detail.value
    window.clearTimeout(remoteTimer)
    remote.setAttribute('loading', '')
    remoteTimer = window.setTimeout(() => {
      remote.removeAttribute('loading')
      remote.setAttribute(
        'options',
        JSON.stringify(q ? REMOTE_ALL.filter((o) => o.label.includes(q)) : REMOTE_ALL),
      )
    }, 800)
  })
  remote?.addEventListener('oas-change', (e) => {
    remoteOut.textContent = `oas-change: ${e.detail.value}`
  })

  // 自定义选项渲染 demo：图标 + 富文本（oas-option-render / oas-tag-render 改写 element）
  const custom = document.getElementById('select-custom')
  const CUSTOM_ICONS = { apple: '🍎', banana: '🍌', orange: '🍊', strawberry: '🍓' }
  custom?.addEventListener('oas-option-render', (e) => {
    const { option, element } = e.detail
    element.innerHTML = ''
    const ic = document.createElement('span')
    ic.textContent = CUSTOM_ICONS[option.value] ?? '•'
    const txt = document.createElement('span')
    txt.textContent = option.label
    element.append(ic, txt)
  })
  custom?.addEventListener('oas-tag-render', (e) => {
    const { value, element } = e.detail
    element.innerHTML = ''
    const ic = document.createElement('span')
    ic.textContent = CUSTOM_ICONS[value] ?? '•'
    element.append(ic)
  })

  // 虚拟滚动 demo：1 万条选项
  const virtual = document.getElementById('select-virtual')
  if (virtual) {
    virtual.setAttribute(
      'options',
      JSON.stringify(
        Array.from({ length: 10000 }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })),
      ),
    )
  }

  // 子元素声明式通道 demo：选中反馈 + 动态追加（MutationObserver 自动刷新）
  const declSelect = document.getElementById('select-decl')
  const declResult = document.getElementById('select-decl-result')
  declSelect?.addEventListener('oas-change', (e) => {
    declResult.textContent = `oas-change: ${e.detail.value}`
  })
  document.getElementById('select-decl-add')?.addEventListener('click', () => {
    if (!declSelect) return
    const n = declSelect.children.length + 1
    const opt = document.createElement('oas-option')
    opt.setAttribute('value', `dyn-${n}`)
    opt.textContent = `动态水果 ${n}`
    declSelect.appendChild(opt)
  })

  // 属性面板 chip 形态 demo：选中即改 + 首元素槽切换（点选后输出回显，反馈可见）
  const chipSel = document.getElementById('select-chip-workflow')
  const chipResult = document.getElementById('select-chip-result')
  chipSel?.addEventListener('oas-change', (e) => {
    if (chipResult) chipResult.textContent = `oas-change: ${e.detail.value}`
  })

  // 自定义过滤 demo：filterMethod 同时匹配 value 与 label（拼音首字母等自定义规则同理）
  const filterEl = document.getElementById('select-filter')
  if (filterEl) {
    // 升级守卫：filterMethod 是 function 型 property，升级前写入会被自有属性遮蔽
    whenTagDefined('oas-select', () => {
      filterEl.filterMethod = (query, option) =>
        option.value.includes(query.toLowerCase()) ||
        option.label.toLowerCase().includes(query.toLowerCase())
    })
  }

  // 远程防抖 demo：组件已按 debounce=300 合并派发，宿主直接消费 oas-input
  const debounceEl = document.getElementById('select-debounce')
  const debounceOut = document.getElementById('select-debounce-output')
  let debounceCount = 0
  debounceEl?.addEventListener('oas-input', (e) => {
    debounceCount += 1
    debounceOut.textContent = `第 ${debounceCount} 次派发：${JSON.stringify(e.detail.value)}`
  })

  // 多选上限 demo：oas-exceed-limit 反馈超限提示
  const maxEl = document.getElementById('select-max')
  const maxLog = document.getElementById('select-max-log')
  maxEl?.addEventListener('oas-exceed-limit', (e) => {
    maxLog.textContent = `已达上限 ${e.detail.max} 项，无法再选「${e.detail.value}」`
  })
  maxEl?.addEventListener('oas-change', () => {
    maxLog.textContent = '超限提示'
  })

  // 下拉高度 demo：虚拟模式填入数据
  const heightVirtual = document.getElementById('select-height-virtual')
  if (heightVirtual) {
    heightVirtual.setAttribute(
      'options',
      JSON.stringify(Array.from({ length: 1000 }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` }))),
    )
  }

  // 字段映射 demo：业务字段（name/id/team）→ 组件契约（label/value），.map() 一行对齐
  const MEMBERS = [
    { name: '林岚', id: 'u1', team: '设计部' },
    { name: '陈默', id: 'u2', team: '前端组' },
    { name: '苏晴', id: 'u3', team: '前端组' },
    { name: '周野', id: 'u4', team: '数据组' },
  ]
  const mapJson = document.getElementById('select-map-json')
  if (mapJson) {
    // property 赋值必须等组件 upgrade 完成（升级前赋值会在实例挂自有属性遮蔽原型
    // setter → attribute 为空 → 下拉显示「暂无数据」；oas-option 子元素通道无时序问题）
    customElements.whenDefined('oas-select').then(() => {
      mapJson.options = MEMBERS.map((m) => ({ label: `${m.name}（${m.team}）`, value: m.id }))
    })
  }
  const mapChild = document.getElementById('select-map-child')
  for (const o of MEMBERS.map((m) => ({ value: m.id, label: m.name }))) {
    const opt = document.createElement('oas-option')
    opt.setAttribute('value', o.value)
    opt.textContent = o.label
    mapChild?.appendChild(opt)
  }

  // 下拉头尾插槽 demo：header 全选 / footer 追加（逻辑宿主自管）
  const headerSelect = document.getElementById('select-header')
  const headerAll = document.getElementById('select-header-all')
  const HEADER_OPTIONS = [
    { label: '苹果', value: 'apple' },
    { label: '香蕉', value: 'banana' },
    { label: '橙子', value: 'orange' },
  ]
  headerAll?.addEventListener('change', () => {
    if (!headerSelect || !(headerAll instanceof HTMLInputElement)) return
    headerSelect.setAttribute(
      'value',
      JSON.stringify(headerAll.checked ? HEADER_OPTIONS.map((o) => o.value) : []),
    )
  })
  headerSelect?.addEventListener('oas-change', (e) => {
    if (headerAll instanceof HTMLInputElement) {
      headerAll.checked = e.detail.value.length === HEADER_OPTIONS.length
    }
  })
  let headerAddCount = 0
  document.getElementById('select-header-add')?.addEventListener('click', () => {
    if (!headerSelect) return
    headerAddCount += 1
    const next = [...HEADER_OPTIONS, { label: `追加项 ${headerAddCount}`, value: `extra-${headerAddCount}` }]
    headerSelect.setAttribute('options', JSON.stringify(next))
  })

  // 受控展开 demo：① 选完自动展开 ②；② 的关闭事件由宿主仲裁移除属性
  const openA = document.getElementById('select-open-a')
  const openB = document.getElementById('select-open-b')
  const openLog = document.getElementById('select-open-log')
  const logOpen = (tag, open) => {
    openLog.textContent = `${tag} oas-open-change: ${open}`
  }
  openA?.addEventListener('oas-change', () => {
    if (openB) {
      openB.setAttribute('open', '')
      logOpen('②', true)
    }
  })
  openA?.addEventListener('oas-open-change', (e) => logOpen('①', e.detail.open))
  openB?.addEventListener('oas-open-change', (e) => {
    logOpen('②', e.detail.open)
    if (!e.detail.open) openB?.removeAttribute('open')
  })

  // 选中对象 demo：detail.option / detail.options 携带完整对象
  const detailEl = document.getElementById('select-option-detail')
  const detailOut = document.getElementById('select-option-detail-output')
  detailEl?.addEventListener('oas-change', (e) => {
    const opt = e.detail.option
    detailOut.textContent = opt
      ? `option: { label: ${opt.label}, value: ${opt.value}, group: ${opt.group ?? '—'} }`
      : 'option: null'
  })

  // 焦点事件 demo
  const focusEl = document.getElementById('select-focus')
  const focusLog = document.getElementById('select-focus-log')
  focusEl?.addEventListener('oas-focus', () => {
    focusLog.textContent = 'oas-focus'
  })
  focusEl?.addEventListener('oas-blur', () => {
    focusLog.textContent = 'oas-blur'
  })

  // input-value 受控 demo：属性写回 + 事件回显
  const ivEl = document.getElementById('select-input-value')
  const ivOut = document.getElementById('select-input-value-output')
  ivEl?.addEventListener('oas-input-value-change', (e) => {
    ivOut.textContent = `input-value: ${JSON.stringify(e.detail.value)}`
  })

  // oas-create demo：创建反馈
  const createEl = document.getElementById('select-create')
  const createOut = document.getElementById('select-create-output')
  createEl?.addEventListener('oas-create', (e) => {
    createOut.textContent = `oas-create: ${e.detail.label}`
  })

  // label（可访问名称）demo：读取触发器 aria-label（设置 label 与回退 placeholder 对照）
  const readSelectLabel = () => {
    const a = document.getElementById('select-label-set')?.shadowRoot?.querySelector('[part="trigger"]')?.getAttribute('aria-label')
    const b = document.getElementById('select-label-fallback')?.shadowRoot?.querySelector('[part="trigger"]')?.getAttribute('aria-label')
    const out = document.getElementById('select-label-output')
    if (a !== undefined && b !== undefined && a !== null && b !== null && out) {
      out.textContent = `aria-label：设置「${a}」 / 回退「${b}」`
    } else {
      setTimeout(readSelectLabel, 60)
    }
  }
  readSelectLabel()
})
</script>

## required 必填

<DemoBlock title="required 必填（原生校验链）">
  <oas-select required name="fruit" placeholder="水果" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-select>
</DemoBlock>

`required` 驱动原生校验链（form-associated）：未填时 `checkValidity()` 为 false（`valueMissing`），原生表单提交被阻止；填写后自动恢复 `:valid`。

## API

### oas-select

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `allow-create` | 无匹配时允许以输入值创建新选项 | `boolean` | — |
| `auto-width` | 触发器宽度随选中项收缩 | — | — |
| `autofocus` | 挂载后自动聚焦触发器 | `boolean` | — |
| `clearable` | 可清空（有值时显示清空按钮，清空派发 `oas-clear`） | `boolean` | — |
| `debounce` | 远程搜索输入防抖毫秒（默认 0 立即；仅 remote 模式 oas-input 防抖，本地过滤始终即时） | `number` | — |
| `default-active-first-option` | 展开时高亮首个可见项（缺省高亮当前选中项） | `boolean` | — |
| `disabled` | 禁用 | `boolean` | — |
| `hide-selected` | 多选时已选选项从下拉列表隐藏，清空/取消后回到列表（仅 multiple 生效） | `boolean` | — |
| `hint` | 触发器下方提示文案（aria-describedby 关联） | `string` | — |
| `input-value` | 搜索词受控源：输入写回属性并派发 oas-input-value-change，外部更新同步进搜索框 | `string` | — |
| `item-height` | 虚拟滚动时每项固定高度（px） | `string` | `36` |
| `label` | 触发器可访问名称（aria-label），优先于 placeholder 回退 | `string` | — |
| `loading` | 远程加载占位（与 `remote` 搭配使用） | `boolean` | — |
| `loading-text` | 自定义加载占位文案（缺省 locale） | `string` | — |
| `max-count` | 多选上限：达上限未选项禁用置灰并派 oas-exceed-limit，已选项仍可取消；单选行为不变 | `number` | — |
| `max-tag-count` | 多选标签按数量折叠为 `+N`（需显式设置；未设置时标签默认换行展示，不折叠） | `number` | — |
| `multiple` | 多选 | `boolean` | — |
| `name` | 表单字段名（原生 FormData 提交的 key；多选时作为同名多条 entry 的 key；无 name 浏览器自动不提交） | `string` | — |
| `open` | 受控展开：属性在场=展开、移除=收起；宿主手势只派 oas-open-change 通知（组件不强制写回） | `boolean \| string` | `false` |
| `options` | 选项，JSON 数组 `[{ label, value, disabled?, group?, icon?, dot?, avatarText? }]`（group 为分组标题；icon 为 @oas-ui/icons 图标名；dot 为选项色点颜色值，avatarText 为迷你头像文本取首字符；首元素槽优先级 dot > avatarText > icon） | `Option[] \| string` | `[]` |
| `placeholder` | 占位提示 | `string` | — |
| `placement` | 下拉方向：`auto`（默认，下方优先自动翻转）/ `top` / `bottom`（强制不翻转） | `string` | `auto` |
| `portal` | 下拉面板挂载：默认 `on`——打开时面板 portal 到 body 级宿主（规避 transform / filter / backdrop-filter / contain 祖先的 fixed 包含块捕获，玻璃质感容器内嵌套表单不再错位）；`off` 回退面板原位（宿主 shadow 内，行为与既往一致）。变量/主题经设施转发，`::part` 用宿主级选择器 `.oas-portal-select::part(...) | `string` | `on` |
| `readonly` | 只读：可聚焦可复制、不弹层、值不可改（隐藏清空与移除按钮） | `boolean` | — |
| `remote` | 远程搜索：不做本地过滤，输入派发 `oas-input` 供宿主请求 | `boolean` | — |
| `required` | 必填标记（驱动原生校验链 valueMissing；不透传内层控件） | `boolean` | — |
| `reserve-keyword` | searchable 选中后保留搜索词（缺省清空，对齐 tree-select） | `boolean` | — |
| `reserve-width` | 触发器预留最宽选项宽（opt-in）：量测全部选项 label 与 placeholder 的最大文本宽锁定触发器最小宽度，带 Option.icon / dot / avatarText 首元素的选项额外计入首元素宽与行 gap；切换选中值时尺寸不抖动，常与 auto-width 组合；options/子元素变化自动重测；移除属性解除锁定 | `boolean` | — |
| `searchable` | 可搜索（打开下拉后输入过滤） | `boolean` | — |
| `show-arrow` | 显式 `"false"` 隐藏默认下拉箭头 | `string` | `true` |
| `size` | 尺寸档位 `small` / `medium`（默认）/ `large`：控高/字号/标签高联动；`sm`/`md`/`lg` 为等价别名 | `string` | `medium` |
| `status` | 校验态：`error` / `warning` / `success`；error 联动宿主 aria-invalid | `string` | — |
| `tabindex` | 透传内部触发器控制 Tab 序（宿主属性委托后移除，防双停靠点） | — | — |
| `value` | 当前值（多选为 JSON 数组） | `string \| string[]` | — |
| `variant` | 形态变体：`outlined`（默认）/ `filled` / `borderless` / `chip`（属性面板紧凑胶囊编辑形态：弱底胶囊、无边框框选感、首元素槽 + 选中项 label + chevron），非法值静默回落；status 语义色优先 | `string` | — |
| `virtual` | 大数据量虚拟滚动：只渲染可视窗口，滚动流畅（复用 oas-virtual-list）；带 `group` 的选项自动回退全量渲染 | `boolean` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `value` | 当前值：单选取选中值字符串，`multiple` 时取选中值数组（等价读 `value` 属性） | `string \| string[]` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `focus` | `focus(options?: FocusOptions): void` | label 点击聚焦委托：把焦点交给 shadow 内 trigger（配合 oas-form-item 的 label 点击代理） |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-blur` | 组件失去焦点时派发 |
| `oas-change` | 选择/清空变化，`detail: { value }` |
| `oas-clear` | 点击清空按钮，`detail: { value }`（清空前的值） |
| `oas-create` | allow-create 创建新选项时派发，`detail: { value, label }` |
| `oas-exceed-limit` | 达 max-count 上限后的越界选择尝试（点击/键盘/创建三路），`detail: { value, max }` |
| `oas-focus` | 组件获得焦点时派发（trigger↔搜索框内部转移不误报） |
| `oas-input` | `remote` 模式输入，`detail: { value }`（供宿主请求） |
| `oas-input-value-change` | 搜索词变化时派发，`detail: { value }` |
| `oas-open-change` | 展开状态翻转，`detail: { open }` |
| `oas-option-render` | 每个渲染的选项行派发，`detail: { index, option, element }`（element 为选项 label 容器，宿主可改写为图标/富文本） |
| `oas-tag-render` | 多选标签渲染时派发，`detail: { value, label, element }`（element 为标签文本容器，宿主可改写） |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| `clear-icon` | 自定义清除按钮图标模板：用 `<template slot="clear-icon">` 提供（克隆替换默认 × 图标） |
| `empty` | 自定义空态模板：用 `<template slot="empty">` 提供（克隆内容覆盖「暂无数据」与「无匹配选项」默认文案，两态共用） |
| `option` | 选项行静态模板：用 `<template slot="option">` 提供，克隆到每个选项 label 容器；`[data-option-label]` 节点自动绑定选项 label |
| `prefix` | 触发器前缀内容模板：用 `<template slot="prefix">` 提供（克隆进触发器前缀容器） |
| `suffix` | 触发器后缀内容模板：用 `<template slot="suffix">` 提供（克隆进触发器后缀容器） |
| `suffix-icon` | 自定义触发器后缀图标模板：用 `<template slot="suffix-icon">` 提供（替换默认箭头；loading 时让位 spinner） |
| `tag` | 多选标签静态模板：用 `<template slot="tag">` 提供，克隆到每个 chip 的文本容器；`[data-tag-label]` 节点自动绑定标签 label |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-avatar-bg`（派生） | `var(--oas-color-primary)` |
| `--oas-avatar-on-color`（派生） | `var(--oas-color-text-on-primary)` |
| `--oas-button-group-radius`（派生） | `var(--oas-radius-md)` |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-select-chip-height` | `24px` |
| `--oas-select-dropdown-height` | `240px` |
| `--oas-select-reserve` | `0px` |

#### 反例与边界

- 把 `label` 属性误当可见标签行：`label` 只是触发器/listbox 的可访问名（aria-label），组件不渲染可见字段标签；可见标签放到 `oas-form-item` 或外部 `<label for>`，否则界面无字段说明、仅读屏可见。
- 在 `virtual` 模式下自行替换 listbox 的选项 DOM（绕过 `template[slot="option"]` / `oas-option-render` / `options` 数据通道）：虚拟行依赖 `role="option"`、`id="opt-<index>"`、`aria-activedescendant` 与 roving focus 协同，绕过会丢键盘高亮和读屏播报；自定义选项内容走 option 插槽或 `oas-option-render` 改写 element。
- 自绘清空按钮只绑 click 或用静态 span 冒充：键盘无法清空；内建 `clearable` 清空钮是 `role="button"` + `tabindex="0"` 且支持 Enter/Space（勿删其 aria-label），自建控件需补齐按钮语义与键盘激活。
- 把不可选项从 `options` 删除或仅用 CSS 置灰：改变选项顺序且读屏无法得知禁用；在选项数据上设 `disabled: true`（组件同步 `aria-disabled="true"` 并在键盘激活时跳过，达 `max-count` 上限的未选项同样自动禁用）。

#### 无障碍状态与对比度

| 目标 | 准则 | 要求 | 覆盖状态 |
| --- | --- | --- | --- |
| 触发器文字（选中值 / 占位提示） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Expanded / Selected |
| 选项行文字（含高亮与选中叠加） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Active / Selected |
| 触发器边框与焦点环（含校验态描边） | WCAG 2.1 1.4.11 | 3:1 | Rest / Hover / Focus-visible / Error |
| 清空按钮与下拉箭头图标 | WCAG 2.1 1.4.11 | 3:1 | Rest / Hover / Focus-visible |
| 禁用态 select（inactive 控件） | WCAG 2.1 1.4.3 / 1.4.11 | — | Disabled（豁免） |

### oas-option

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `avatar-text` | 迷你头像文本：取首字符渲染 16px 圆形头像（缺省 primary 底 + on-primary 字色，对齐库内头像 token 缺省）；选项行与 chip 触发器首渲染；与 dot 同时给时 dot 优先 | — | — |
| `disabled` | 禁用该项（不可选） | — | — |
| `dot` | 选项色点（CSS 颜色值，支持 token 名/var()/hex 等）：选项行首与 chip 触发器首渲染 8px 圆点；非法值静默丢弃；与 avatar-text 同时给时 dot 优先 | — | — |
| `group` | 分组标题（可选）：同组连续渲染组标题（不可选），组内选项缩进 | — | — |
| `icon` | 选项图标（@oas-ui/icons 图标名）：选项行、单选触发器与多选 chip 统一渲染；未注册时回退纯文本并 devWarn 一次 | — | — |
| `value` | 选项值（子元素声明式通道的数据载体字段） | — | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 选项 label 内容（默认插槽文本） |

## 备注

> `options` 中带 `group` 字段的选项按组渲染组标题（不可选），组内选项缩进；键盘导航跨组连续。

键盘：`Enter` / `↓` 展开，`↑`/`↓` 移动高亮（搜索框内同样可用），`Enter` 选中，`Esc` 关闭。虚拟选项行上 `Space` 与 `Enter` 同义（单选选中收起、多选 toggle 保持展开）；展开态 `Tab`（含 `Shift+Tab`）先收面板再放行顺序导航，焦点落在面板外下一可聚焦元素（触发器本体/清空钮/chip 上同规；受控 `open` 时面板收起依赖宿主响应 `oas-open-change`）；`searchable` 展开态焦点在搜索框时 `Tab` 同样先收面板并把焦点还给触发器（IME 组合期交还输入法）。焦点不在组件内时（宿主编程展开、焦点被移走），或 Safari/WebKit 点击触发器不聚焦（平台惯例）——面板展开时按 `Tab` 先收起面板再继续导航。
