---
description: 用于以行列表格形式展示结构化数据，支持排序、行选中、多选与加载态，可与分页组件联动。
---

# Table 表格

用于以行列表格形式展示结构化数据，支持排序、行选中、多选与加载态，可与分页组件联动。

`columns` / `data` 支持 attribute 声明式通道：直接写 JSON 字符串即可渲染表头与数据行（非法 JSON 回退空态），同时保留 property 通道（赋值数组对象，property 优先），可被 SSR 快照序列化。

<!-- MD051（github-slugger）会把标题里的全角括号直接删除，而 VitePress 的 slugify 把括号边界归一为 "-"（id 已比对构建产物 dist HTML 核实）——两套算法在这类标题上结果不同，下行豁免、以站点实际渲染的 id 为准 -->
<!-- markdownlint-disable-next-line MD051 -->
> **数据通道契约（与 oas-chart 对齐阅读）**：attribute 传 JSON 字符串，property 传对象/数组（免序列化，setter 内解析，优先级高于 attribute）。`oas-table` 的 `columns` / `data` setter 会把值**反射回 attribute**——property 赋值后 `getAttribute('columns')` / `getAttribute('data')` 可读回对应 JSON 字符串（attribute 与 property 保持单一数据源同步）；这与 `oas-chart`（data 只写内部状态不反射、读取走 `el.data`）不同。例外：`columns` 含函数字段（`render` 等）时 setter 走纯内存路径不反射，此类列读取请走 `el.columns` property。大数据量/高频更新不要喂全量数组：反射会把整个数组序列化进 attribute（序列化+回读双份开销；同值写入组件会按值比较去重、不再触发全量重渲，但整串写入与比较仍在），此类场景走 [windowed 模式](#服务端行窗口-windowed)（只喂当前切片，反射成本可忽略）。

## 基础用法（含排序）

<DemoBlock title="可排序列">
  <div style="width: 100%">
    <oas-table aria-label="可排序列表格示例" columns='[{"key":"name","title":"姓名","sortable":true},{"key":"age","title":"年龄","sortable":true},{"key":"city","title":"城市"},{"key":"email","title":"邮箱"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","email":"zhangsan@example.com","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","email":"lisi@example.com","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","email":"wangwu@example.com","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","email":"zhaoliu@example.com","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","email":"sunqi@example.com","position":"测试工程师"},{"name":"周八","age":27,"city":"成都","email":"zhouba@example.com","position":"运营专员"},{"name":"吴九","age":41,"city":"武汉","email":"wujiu@example.com","position":"技术总监"},{"name":"郑十","age":24,"city":"南京","email":"zhengshi@example.com","position":"实习生"},{"name":"冯十一","age":38,"city":"西安","email":"fengshiyi@example.com","position":"架构师"},{"name":"陈十二","age":29,"city":"苏州","email":"chenshier@example.com","position":"数据分析师"},{"name":"褚十三","age":33,"city":"天津","email":"chushisan@example.com","position":"项目经理"},{"name":"卫十四","age":26,"city":"重庆","email":"weishisi@example.com","position":"运维工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

点击可排列表头在升序 / 降序 / 取消之间循环。排序控件**键盘可达**：Tab 聚焦表头排序按钮后按 Enter / Space 激活（行为与点击一致，激活后焦点保持在按钮上可连续切换）；表头同步 `aria-sort`（ascending / descending / none）供读屏播报当前排序方向，方向字形（↑ / ↓ / ↕）对读屏隐藏（列名不会被读成「姓名 ↑」）。

表格支持 `caption` 表题通道、`aria-label` 命名与 `scope` 列头关联（WCAG 1.3.1）：`caption` 属性（纯文本）或 `caption` 插槽（富内容，优先）由组件渲染为 shadow 内 `<table>` 的 `<caption>`（默认显示在表格上方，`part="caption"` 可定制样式；不设置时不渲染）；`aria-label` 由组件转发为可访问名（显式覆盖 caption）；文档站 markdown 表格的表头单元格由渲染管线统一补 `scope="col"`。

<DemoBlock title="表题（caption 属性 / caption 插槽）">
  <div style="width: 100%">
    <oas-table caption="2026 年第二季度销售明细" aria-label="销售明细表" row-key="name" data='[{"name":"张三","revenue":"1,280"},{"name":"李四","revenue":"960"}]' columns='[{"key":"name","title":"姓名"},{"key":"revenue","title":"营收"}]'></oas-table>
    <oas-table row-key="name" data='[{"name":"王五","revenue":"720"}]' columns='[{"key":"name","title":"姓名"},{"key":"revenue","title":"营收"}]'>
      <strong slot="caption">富文本表题（caption 插槽，优先于属性）</strong>
    </oas-table>
  </div>
</DemoBlock>

## 子元素声明式通道

<DemoBlock title="用 <oas-table-column> 声明列">
  <div style="width: 100%">
    <oas-table aria-label="子元素声明列示例" row-key="name" data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"}]'>
      <oas-table-column data-key="name" title="姓名" sortable></oas-table-column>
      <oas-table-column data-key="age" title="年龄" sortable></oas-table-column>
      <oas-table-column data-key="city" title="城市"></oas-table-column>
    </oas-table>
  </div>
</DemoBlock>

<DemoBlock title="嵌套子列表达多级表头">
  <div style="width: 100%">
    <oas-table aria-label="嵌套子列多级表头示例" row-key="id" data='[{"id":1,"name":"张三","age":28,"city":"北京","score":92},{"id":2,"name":"李四","age":32,"city":"上海","score":85}]'>
      <oas-table-column data-key="base" title="基础信息">
        <oas-table-column data-key="name" title="姓名" sortable></oas-table-column>
        <oas-table-column data-key="age" title="年龄" sortable></oas-table-column>
      </oas-table-column>
      <oas-table-column data-key="city" title="城市"></oas-table-column>
      <oas-table-column data-key="score" title="成绩" sortable></oas-table-column>
    </oas-table>
  </div>
</DemoBlock>

<DemoBlock title="单元格模板 cellTemplate（插值 row.字段）">
  <div style="width: 100%">
    <oas-table aria-label="单元格模板示例" id="cell-tpl-table" row-key="id" data='[{"id":1,"name":"张三","price":128,"city":"北京"},{"id":2,"name":"李四","price":256,"city":"上海"}]'></oas-table>
  </div>
</DemoBlock>

`columns` 除了 attribute / property 数组，还支持子元素声明式通道：`<oas-table-column data-key title sortable width align fixed ...>`，属性对齐 TableColumn 字段（布尔字段为 true/false，`serial-number` / `filters` 等 kebab-case；列标识字段叫 `key`，但 `key` 是 Vue 模板保留字会被剥离不到 DOM——**声明式请写 `data-key`**（原生 HTML 下 `key` 直写亦可，组件双通道读取））；`title` 缺省时取默认插槽文本；嵌套 `<oas-table-column>` 表达多级表头（children）。子元素变化由 MutationObserver 感知自动重渲染。`columns` attribute / property 显式设置时优先于子元素通道。单元格模板 `cellTemplate`（配合 `row.字段` 占位插值）表达自定义单元格，克隆+水合成每格内容：原生 HTML 可在列内嵌 `<template>` 声明；Vue 宿主/文档站建议经 columns **property** 通道注入（JS 构造 `HTMLTemplateElement`，写法见上例——md/Vue 编译管线对 `<template>` 子内容处理不一致，dev 下会吃空）；`render` 函数仍优先于模板。

> **⚠️ 函数型字段（“一个细节”）**：`render` / `filterMatch` / 编辑器回调（`editOptions` 的函数）等**函数类型无法经子元素 attribute、也无法经 JSON 序列化**——子元素通道与 `columns` attribute 都不能表达。含函数字段的列，请用 `columns` **property** 赋值（JS 构造数组），或用声明式的 `cellTemplate`（`<template>` + `row.字段` 占位插值，函数替代品，写法见上例）表达自定义单元格。

## 密度档位

<DemoBlock title="size：small / medium（默认）/ large">
  <div style="width: 100%; display: flex; flex-direction: column; gap: 16px">
    <oas-table aria-label="小尺寸表格示例" size="small" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"}]' row-key="name"></oas-table>
    <oas-table aria-label="默认尺寸表格示例" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"}]' row-key="name"></oas-table>
    <oas-table aria-label="大尺寸表格示例" size="large" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

档位只改单元格 padding 与字号的默认值，全部走 CSS 变量：宿主可直接用 `--oas-table-cell-padding-block` / `--oas-table-cell-padding-inline` / `--oas-table-font-size` 覆盖（优先级高于档位）。非法值回落 `medium` 并告警。`row-height` 与档位正交：虚拟滚动等定高场景的行高由 `row-height` 决定，不受档位影响。

## 列对齐与宽度

<DemoBlock title="对齐与宽度">
  <div style="width: 100%">
    <oas-table aria-label="列对齐与宽度示例" header-align="follow" columns='[{"key":"name","title":"姓名","width":"140px"},{"key":"age","title":"年龄","align":"center"},{"key":"city","title":"城市","align":"right"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

表头默认 `header-align="follow"`，与数据单元格共用同一列 `align`；`type: "number"` / `type: "currency"` 未显式设置时默认右对齐，便于数值纵向比对。也可在表格级设 `header-align="left|center|right|default"` 全局覆盖，或在 `columns` 的列配置用 `headerAlign`、子元素用 `header-align` 逐列覆盖；`default` 表示交还浏览器默认（UA 的 th 居中）。多级表头的分组标题仍居中。

## 受控排序与行选中

<DemoBlock title="初始排序与选中">
  <div style="width: 100%">
    <oas-table aria-label="初始排序与选中示例" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄","sortable":true},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"},{"name":"周八","age":27,"city":"成都","position":"运营专员"},{"name":"吴九","age":41,"city":"武汉","position":"技术总监"},{"name":"郑十","age":24,"city":"南京","position":"实习生"},{"name":"冯十一","age":38,"city":"西安","position":"架构师"},{"name":"陈十二","age":29,"city":"苏州","position":"数据分析师"},{"name":"褚十三","age":33,"city":"天津","position":"项目经理"},{"name":"卫十四","age":26,"city":"重庆","position":"运维工程师"}]' sort-key="age" sort-order="desc" selected="吴九" row-key="name"></oas-table>
  </div>
</DemoBlock>

`sort-key` / `sort-order` 控制排序，`selected` 高亮选中行（点击行可切换选中）。

## 多选

<DemoBlock title="行多选（checkable）">
  <div style="width: 100%">
    <oas-table aria-label="行多选表格示例" checkable columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"},{"name":"周八","age":27,"city":"成都","position":"运营专员"},{"name":"吴九","age":41,"city":"武汉","position":"技术总监"},{"name":"郑十","age":24,"city":"南京","position":"实习生"},{"name":"冯十一","age":38,"city":"西安","position":"架构师"},{"name":"陈十二","age":29,"city":"苏州","position":"数据分析师"},{"name":"褚十三","age":33,"city":"天津","position":"项目经理"},{"name":"卫十四","age":26,"city":"重庆","position":"运维工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

表头复选框一键全选/取消，行复选框单独勾选；选中变化派发 `oas-check`。

> 选择依赖 `row-key`：`selected` 属性为逗号分隔的行键。未配 `row-key` 时行键回落为整行 JSON（含逗号），会让 `selected` 解析失配、行选中态不生效——请务必为可选择的表格指定 `row-key`。

## 行单选（checkable="radio"）

<DemoBlock title="行单选（radio 互斥）">
  <div style="width: 100%">
    <oas-table aria-label="行单选表格示例" id="table-radio" checkable="radio" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      当前选中：<span id="table-radio-selected">无</span>
    </p>
  </div>
</DemoBlock>

`checkable="radio"` 进入单选档（裸 `checkable` 多选行为不变）：勾选列渲染 radio、表头不再渲染全选框（保留空白列头维持列对齐），点选互斥——`selected` 为单值语义（至多一个行 key），再点已选行取消选中；`oas-check` detail 同为 `{ keys: string[] }`（单选档至多一个元素）。

## 行级状态样式（row-class）

<DemoBlock title="row-class：按行数据返回 class">
  <div style="width: 100%">
    <oas-table aria-label="行自定义样式示例" id="table-row-class" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"status","title":"状态"}]' data='[{"name":"张三","age":30,"status":"在职"},{"name":"李四","age":25,"status":"在职"},{"name":"王五","age":41,"status":"超标"},{"name":"赵六","age":28,"status":"停用"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      停用行灰化、超标行警色：由 row-class 返回的 class 驱动。
    </p>
  </div>
</DemoBlock>

<style>
#table-row-class::part(row-disabled) {
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-secondary-strong);
  text-decoration: line-through;
}
#table-row-class::part(row-warn) {
  color: var(--oas-color-danger);
  font-weight: 600;
}
</style>

`row-class` 为 property 函数通道：`(row, index) => string`（多值空格分隔），返回的 class 挂到数据行 tr，并同步暴露为该行 tr 与各单元格的 `::part()` token——页面 CSS 用 `::part()` 即可穿透 Shadow DOM 命中（上例的停用/超标行样式即此机制）。函数不可序列化：**不参与 attribute / SSR 快照**（契约同 `columns.render`），SSR 场景请在客户端水合后赋值。

## 与分页联动

<DemoBlock title="表格 + 分页">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-table aria-label="表格分页示例" id="table-paged" row-key="id" columns='[{"key":"id","title":"ID","width":"60px"},{"key":"name","title":"姓名"},{"key":"age","title":"年龄","sortable":true},{"key":"city","title":"城市"},{"key":"email","title":"邮箱"},{"key":"position","title":"职位"}]' data="[]"></oas-table>
    <oas-pagination id="table-pager" total="12" page-size="5" current="1"></oas-pagination>
  </oas-space>
</DemoBlock>

表格数据按每页 5 条切片，翻页时通过 `oas-change` 事件更新 `data` 属性重新渲染。

## 固定列

<DemoBlock title="左侧固定列">
  <div style="width: 100%">
    <oas-table aria-label="左侧固定列示例" columns='[{"key":"name","title":"姓名","fixed":"left","width":"120px"},{"key":"age","title":"年龄","width":"80px"},{"key":"city","title":"城市","width":"100px"},{"key":"email","title":"邮箱","width":"220px"},{"key":"position","title":"职位","width":"120px"}]' data='[{"name":"张三","age":30,"city":"北京","email":"zhangsan@example.com","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","email":"lisi@example.com","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","email":"wangwu@example.com","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","email":"zhaoliu@example.com","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","email":"sunqi@example.com","position":"测试工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

<DemoBlock title="左右固定列 + 表头吸顶">
  <div style="width: 100%; max-width: 680px">
    <oas-table aria-label="左右固定列与表头吸顶示例" height="240" row-height="40" columns='[{"key":"id","title":"ID","fixed":"left","width":"60px"},{"key":"name","title":"姓名","fixed":"left","width":"120px"},{"key":"age","title":"年龄","width":"80px"},{"key":"city","title":"城市","width":"100px"},{"key":"email","title":"邮箱","width":"220px"},{"key":"position","title":"职位","fixed":"right","width":"120px"}]' data='[{"id":1,"name":"张三","age":30,"city":"北京","email":"zhangsan@example.com","position":"前端工程师"},{"id":2,"name":"李四","age":25,"city":"上海","email":"lisi@example.com","position":"产品经理"},{"id":3,"name":"王五","age":35,"city":"深圳","email":"wangwu@example.com","position":"后端工程师"},{"id":4,"name":"赵六","age":28,"city":"杭州","email":"zhaoliu@example.com","position":"UI 设计师"},{"id":5,"name":"孙七","age":32,"city":"广州","email":"sunqi@example.com","position":"测试工程师"},{"id":6,"name":"周八","age":27,"city":"成都","email":"zhouba@example.com","position":"运营专员"},{"id":7,"name":"吴九","age":41,"city":"武汉","email":"wujiu@example.com","position":"技术总监"},{"id":8,"name":"郑十","age":24,"city":"南京","email":"zhengshi@example.com","position":"实习生"}]' row-key="id"></oas-table>
  </div>
</DemoBlock>

列配置中 `fixed: 'left' | 'right'` 将该列表头与单元格设为 `position: sticky`（`left` / `right` 偏移按列宽自动累加），其余列可横向滚动；表头始终吸顶。

## 行内编辑

<DemoBlock title="双击单元格编辑（含操作列）">
  <div style="width: 100%">
    <oas-table aria-label="双击单元格编辑示例" id="table-edit" editable row-key="name" columns='[{"key":"name","title":"姓名","editable":true},{"key":"age","title":"年龄","editable":true,"width":"100px"},{"key":"city","title":"城市","editable":true},{"key":"position","title":"职位","editable":true,"editor":"select","editOptions":[{"label":"前端工程师","value":"frontend"},{"label":"后端工程师","value":"backend"},{"label":"产品经理","value":"pm"},{"label":"测试工程师","value":"qa"}]},{"key":"op","title":"操作","actions":true}]' data='[{"name":"张三","age":30,"city":"北京","position":"frontend"},{"name":"李四","age":25,"city":"上海","position":"backend"},{"name":"王五","age":35,"city":"深圳","position":"pm"},{"name":"赵六","age":28,"city":"杭州","position":"qa"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      最近编辑：<span id="table-edit-feedback">—</span>
    </p>
  </div>
</DemoBlock>

设置 `editable` 开启行内编辑，列配置 `editable: true` 标记可编辑列（`editor: 'input'` 文本输入 / `editor: 'select'` 下拉选择 + `editOptions`），`actions: true` 渲染操作列（编辑/保存/取消按钮）。双击单元格或聚焦后按 Enter / F2 进入编辑：Enter 或失焦提交、Esc 取消；提交派发 `oas-edit`（`detail: { rowIndex, key, column, value, oldValue, oldRawValue }`），取消派发 `oas-edit-cancel`（同样带旧值字段）。空值提交默认还原旧值（非破坏）。

编辑进行中**双击**其他可编辑格：切换编辑意图优先于行选中——校验通过则提交旧格并在新格开编辑，被校验拦截则留在旧格继续编辑（派发 `oas-edit-invalid`），不再静默丢弃输入；此期间不派发 `oas-row-click`。同格同值的连续校验拒绝只派发一次 `oas-edit-invalid`（修改值或切换目标格后再次拒绝会照常派发）。编辑进行中**单击**非可编辑格：提交/拦截照常（同上语义），选中手势冻结（不切换选中、不派发 `oas-row-click`）；checkable 表编辑进行中点击勾选框：先提交/拦截并还原勾选视觉，再继续勾选。

> **行内编辑能力（自 v2.6.4 起按需引入）**：默认入口 `@oas-ui/ui/data/table` 只含基础表格，**不再内置编辑**；使用 `editable` / `actions` 时需显式 `import '@oas-ui/ui/data/table/edit'`（import 即注册），否则编辑配置静默失效并 dev 告警。全量入口 `@oas-ui/ui` 与 CDN 数据族包仍内含编辑能力（下方 demo 走全量入口，无需额外 import）。旧别名 `@oas-ui/ui/data/table/core` 已于 v2.6.5 移除，迁移：把 `table/core` 改为 `table` 即可（需要编辑时补 `table/edit`）。

可编辑单元格自带可感知线索：hover 或键盘聚焦（focus-visible）时显示淡底色与右上角铅笔图标（图标不拦截交互），悬停有 `title` 提示「双击编辑」；三种方式进入编辑——双击、聚焦后按 Enter、聚焦后按 F2。

行内「交互宿主」上的点击/双击不连带行级手势：落在原生控件（`button`/`a`/`input`/`select`/`textarea`）、带 `role` 的 ARIA 元素或库内交互组件（如 `oas-button`、`oas-link`、`oas-select`）内部的点击只触发该控件自身行为——不切换行选中、也不会被双击判定误带入编辑；行点击与双击进编辑共用同一份排除清单，并随组件库新增交互型组件同步维护。业务侧行内自定义交互内容（图表、迷你挂件等）无需等库发版：在容器上标注 `data-oas-row-click-ignore` 即可让整块内容豁免行点击与行编辑。交互宿主不派发行级手势，但**不阻止编辑态本身**。

### 组件编辑器（editComponent）

<DemoBlock title="editComponent：任意组件作为单元格编辑器">
  <oas-table aria-label="组件编辑器示例" id="table-edit-component" editable row-key="word" columns='[{"key":"word","title":"词条","editable":true,"editComponent":"oas-input"},{"key":"note","title":"备注","editable":true,"editComponent":"oas-textarea"}]' data='[{"word":"oas-ui","note":"Web Components 组件库"},{"word":"divider","note":"分隔线"}]'></oas-table>
</DemoBlock>

`editComponent`（columns JSON 字段）指定**组件编辑器**（优先于 `editor`）：双击后挂载对应组件并注入当前值。组件契约（最小集）：值可读（`getFormValue()` → value property → value attribute 三级兜底——`getFormValue` 为库内组件的 form-associated 内部通道，宿主自定义组件实现 value property 或 value attribute 其一即可）、提交事件（`oas-change` 或原生 `change` 其一）、Esc 取消；多行编辑器（textarea 内核）Enter 让路换行，提交走失焦。库内 form 组件（oas-input / oas-textarea / oas-switch 等）天然满足，宿主自定义 WC 同样可用。注意：横向滚动触发列窗口变化时整表重渲染，进行中的编辑会被静默取消（不派 `oas-edit-cancel`）——浮层编辑器同样适用该语义。

#### 浮层组件编辑器（oas-select / oas-date-picker）

<DemoBlock title="浮层编辑器：下拉选择 + 日期选择">
  <oas-table aria-label="浮层编辑器示例" id="table-edit-overlay" editable row-key="name" columns='[{"key":"name","title":"成员","editable":true},{"key":"dept","title":"部门","editable":true,"editComponent":"oas-select","editOptions":[{"value":"fe","label":"前端部"},{"value":"be","label":"后端部"},{"value":"qa","label":"测试部"}]},{"key":"joined","title":"入职日期","editable":true,"editComponent":"oas-date-picker"}]' data='[{"name":"张三","dept":"fe","joined":"2026-03-15"},{"name":"李四","dept":"be","joined":"2025-11-02"}]'></oas-table>
</DemoBlock>

浮层类组件（`editComponent: 'oas-select'` / `'oas-date-picker'`）自动走**浮层编辑器通道**，与非浮层组件通道的差异：

- **进入编辑自动展开浮层**（触发器驱动组件非受控开合，不写 `open` 受控属性）；组件未注册（笔误 tag / 漏 import）时挂载即白板、不展开不告警，与非浮层通道行为一致。
- **浮层面板内交互不误提交**：面板挂在组件 shadow 内，指针落在编辑器子树内的失焦（点选项/翻日历/搜索）被抑制——单值组件选定（`oas-change`）即提交；多选组件勾选是中间态，失焦时一次性提交。
- **Esc 双层级**：浮层开着 Esc 只关浮层（编辑保留），浮层已关再按 Esc 取消编辑。
- **外点提交**：点击编辑器与浮层以外区域提交当前值；点击表格内其他单元格沿用既有语义（触发行重建静默取消）。

`oas-select` 的编辑选项同步列配置：`editOptions` 优先，回落 `options`（与展示侧同一份选项语义）。`type: 'multi-select'` 列的默认编辑器即本通道的 `oas-select multiple`（见下方「字段类型」）。

### 单元格校验（validate）

列配置 `validate`（**property 函数通道**，attribute JSON 声明式通道无法携带函数）在提交前拦截非法值：`(value, row) => 错误消息 | false | 空串/undefined 通过`。校验失败：**不提交、保持编辑态**（可直接修正重试）、单元格红底（`data-invalid`）+ 顶部 danger 警示条消息（`.edit-error`，覆于编辑器上沿、行高固定/虚拟滚动下也不被滚动容器裁切）、编辑器 focus 环 danger 色（浮层编辑器通道同步）、焦点回编辑器，并派发 `oas-edit-invalid`（`detail: { rowIndex, key, column, value, oldValue, oldRawValue, message }`——宿主可监听做错误汇总/日志）；修正重试成功后标记与消息自动清除。`type: 'date'` 列未自定义 validate 时内置 `YYYY-MM-DD` 形态校验（旧值为 ISO/时间戳形态时「未改动提交」豁免，不被误拦）。错误视觉走 danger 语义 token（`--oas-color-danger-soft` 失败单元格底 / `--oas-color-danger` focus 环与警示条实底 / `--oas-color-text-on-danger` 警示条文字，暗色自动适配）。

<DemoBlock title="validate 拦截：金额为正数，失败保持编辑态 + 行内消息 + oas-edit-invalid 事件">
  <div style="width: 100%">
    <oas-table aria-label="编辑校验拦截示例" id="table-edit-validate" editable row-key="item" style="width: 100%"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      校验拦截：<span id="table-edit-validate-feedback">—</span>
    </p>
  </div>
</DemoBlock>

```ts
// 列定义走 property 通道（validate 是函数，attribute JSON 带不了）：
table.columns = [
  { key: 'item', title: '项目', editable: true },
  {
    key: 'amount',
    title: '金额',
    editable: true,
    validate: (v) => (Number(v) > 0 ? '' : '金额必须为正数'),
  },
]
table.addEventListener('oas-edit-invalid', (e) => {
  console.log('拦截：', e.detail.column, e.detail.value, e.detail.message)
})
```

> 校验只作用于**编辑提交**通道：程序化写 `data` / 属性赋值不经 validate（数据清洗归宿主）；行内错误汇总条属宿主组合（监听 `oas-edit-invalid` + 条件格式即可拼出）。

### 声明式校验（rules）

<DemoBlock title="rules：编码必填（提交拦截）+ 备注长度即时校验（change 触发）">
  <div style="width: 100%">
    <oas-table aria-label="编辑规则校验示例" id="table-edit-rules" editable row-key="item" style="width: 100%"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      校验轨迹：<span id="table-edit-rules-feedback">—</span>
    </p>
  </div>
</DemoBlock>

列配置 `rules`（声明式规则数组，**纯配置对象**——不含函数字段，property 与 attribute JSON 双通道皆可表达）：`required` / `minLength` / `maxLength` / `pattern` + 每条规则的 `message` 覆盖与 `trigger` 时机。求值按数组顺序，首个失败规则胜出；`message` 缺省走 i18n 文案。

- **触发时机**：缺省 `trigger: 'blur'`——失焦/提交时校验（与既有提交校验同通道：失败不提交、保持编辑态、红框 + 顶部 danger 警示条，派发 `oas-edit-invalid`）；`trigger: 'change'` 的规则在编辑器值变化时**即时校验**（错误即时显示/清除，不阻断输入、不派发事件——提交通道仍全量校验）。未知 trigger 值按缺省 blur 处理；中文输入法组词中途（composition 期间）不校验，上屏后按最终值补校验一次。
- **编辑器通道边界**：`editor: 'select'` 原生下拉与浮层组件编辑器（oas-select / oas-date-picker 等）的 change 即提交——无 change 即时校验（提交时全量校验覆盖）；`rules[].pattern` 用 RegExp 对象时只能走 property 通道（attribute JSON 无法表达正则字面量）。
- **空值约定**：`required` 管空值（空白串视为空）；`minLength` / `maxLength` / `pattern` 对空值跳过（清空单元格不该报「格式不对」）。
- **优先级**：列 `validate` 函数在场时优先于 `rules`（向后兼容）；两者都缺席时 `type: 'date'` 内置形态校验维持不变。

```ts
table.columns = [
  {
    key: 'code',
    title: '编码',
    editable: true,
    rules: [{ required: true, message: '编码必填' }, { pattern: '^[A-Z]\\d{3}$', message: '格式：大写字母 + 3 位数字' }],
  },
  {
    key: 'note',
    title: '备注',
    editable: true,
    rules: [{ maxLength: 10, message: '备注至多 10 字', trigger: 'change' }],
  },
]
```

`rules` 是纯数据（`pattern` 用字符串形态），attribute JSON 列声明通道同样可用：`columns='[{"key":"code","title":"编码","editable":true,"rules":[{"required":true}]}]'`。

### 审计追踪（table/audit，helper 型 L3）

`@oas-ui/ui/data/table/audit` 提供**审计记录器**：订阅 `oas-edit` 事件流，按「行 key × 列」记录每次提交的修改（旧值 → 新值 + 原始形态 + 时间戳），供财务凭证审计 / 医疗记录 / 实验数据等「谁改了什么」的追溯场景查询。与 `table/history`（撤销栈）**正交**：审计是观察日志，**不回放、不撤销、不参与编辑链路**；取消（`oas-edit-cancel`）与未变更提交不产生记录。内存环形缓冲（默认上限 500 条可配 `limit`），**不做持久化**——跨会话审计归宿主落库。**语义边界**：① 只审计编辑提交通道（range 批量粘贴/填充写等其它写通道 v1 不在审计面）；② `edit-controlled` 受控模式的提交请求照记，实际是否生效以宿主回写为准；③ 事件流为真相源——手工 dispatch 的 `oas-edit` 同样被记录；④ 查询返回浅拷贝，原地修改不污染日志。

```ts
import { createAuditLog } from '@oas-ui/ui/data/table/audit'

const audit = createAuditLog(table, { limit: 500 })
audit.getCellHistory('r1', 'amount') // 某行某列：时间升序 [{ key, column, oldValue, oldRawValue, value, at }]
audit.getRowHistory('r1') // 某行跨列
audit.size // 计数
audit.clear() // 清空
audit.destroy() // 解除订阅
```

**单元格审计浮层**（「改过 3 次，最近：30 → 31」这类 hover 提示）不建组件——用 structural-render 的 `bodyCell` 挂 hover 自绘即可（库的第一个结构渲染食谱；行 key 与表格 `row-key` 同口径——本食谱示例假设 `row-key="id"`）：

```ts
import '@oas-ui/ui/data/table/structural-render'
const audit = createAuditLog(table)
table.structuralRenderers = {
  bodyCell({ el: td, row, column }) {
    const show = () => {
      const h = audit.getCellHistory(String(row.id), column.key)
      if (h.length === 0) return
      const last = h[h.length - 1]!
      td.title = `改过 ${h.length} 次 · 最近 ${last.oldValue} → ${last.value}`
    }
    td.addEventListener('mouseenter', show)
  },
}
```

<DemoBlock title="审计记录器：编辑提交被记录，getCellHistory 查询旧值→新值">
  <div style="width: 100%">
    <oas-table aria-label="编辑审计记录示例" id="table-audit" editable row-key="item" style="width: 100%"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      审计：<span id="table-audit-feedback">—</span>
    </p>
  </div>
</DemoBlock>

```ts
const audit = createAuditLog(table)
table.addEventListener('oas-edit', (e) => {
  const d = e.detail
  const h = audit.getCellHistory(d.key, d.column)
  // 回显该格全部修改历史
})
```

## 受控编辑

<DemoBlock title="受控编辑（edit-controlled）">
  <div style="width: 100%">
    <oas-table aria-label="受控编辑示例" id="table-edit-controlled" editable edit-controlled row-key="name" columns='[{"key":"name","title":"姓名","editable":true},{"key":"age","title":"年龄","editable":true,"width":"100px"},{"key":"city","title":"城市","editable":true}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      该表格为受控模式：组件提交时不自动回写 data，由宿主监听 oas-edit 后自行更新。
    </p>
  </div>
</DemoBlock>

`edit-controlled` 为受控编辑：提交时不自动回写 `data`，仅派发 `oas-edit`；宿主监听后自行更新 `data`（示例见下方脚本）。

## 吸顶行

<DemoBlock title="表头 + 前 N 行吸顶">
  <div style="width: 100%">
    <oas-table aria-label="表头吸顶与固定行示例" height="280" row-height="40" sticky-rows="3" row-key="id" columns='[{"key":"id","title":"ID","fixed":"left","width":"60px"},{"key":"name","title":"姓名","fixed":"left","width":"120px"},{"key":"age","title":"年龄","width":"80px"},{"key":"city","title":"城市","width":"100px"},{"key":"email","title":"邮箱","width":"220px"},{"key":"position","title":"职位","fixed":"right","width":"120px"}]' data='[{"id":1,"name":"张三","age":30,"city":"北京","email":"zhangsan@example.com","position":"前端工程师"},{"id":2,"name":"李四","age":25,"city":"上海","email":"lisi@example.com","position":"产品经理"},{"id":3,"name":"王五","age":35,"city":"深圳","email":"wangwu@example.com","position":"后端工程师"},{"id":4,"name":"赵六","age":28,"city":"杭州","email":"zhaoliu@example.com","position":"UI 设计师"},{"id":5,"name":"孙七","age":32,"city":"广州","email":"sunqi@example.com","position":"测试工程师"},{"id":6,"name":"周八","age":27,"city":"成都","email":"zhouba@example.com","position":"运营专员"},{"id":7,"name":"吴九","age":41,"city":"武汉","email":"wujiu@example.com","position":"技术总监"},{"id":8,"name":"郑十","age":24,"city":"南京","email":"zhengshi@example.com","position":"实习生"},{"id":9,"name":"冯十一","age":38,"city":"西安","email":"fengshiyi@example.com","position":"架构师"},{"id":10,"name":"陈十二","age":29,"city":"苏州","email":"chenshier@example.com","position":"数据分析师"},{"id":11,"name":"褚十三","age":33,"city":"天津","email":"chushisan@example.com","position":"项目经理"},{"id":12,"name":"卫十四","age":26,"city":"重庆","email":"weishisi@example.com","position":"运维工程师"}]'></oas-table>
  </div>
</DemoBlock>

`sticky-rows="N"` 指定前 N 行吸顶于表头下方（配合滚动容器：设置 `height` 后表体可滚动）；与固定列（`fixed: 'left' | 'right'`）共存互不冲突。

## 大数据量（虚拟滚动）

<DemoBlock title="万级数据虚拟滚动">
  <div style="width: 100%">
    <oas-table aria-label="虚拟滚动示例" id="table-virtual" height="360" row-height="40" columns='[{"key":"id","title":"ID","fixed":"left","width":"70px"},{"key":"name","title":"姓名","fixed":"left","width":"120px"},{"key":"age","title":"年龄","sortable":true,"width":"80px"},{"key":"city","title":"城市","width":"100px"},{"key":"email","title":"邮箱","width":"220px"},{"key":"position","title":"职位","fixed":"right","width":"120px"}]'></oas-table>
  </div>
</DemoBlock>

设置 `height` 开启虚拟滚动（搭配 `row-height` 定高），表格只渲染可见窗口内的行，配合固定列与排序/多选使用；滚动派发 `oas-scroll`。**打印视图**：浏览器打印 / 导出 PDF 时（`print` 媒体）组件自动感知并**全量渲染**——窗口外的行不在 DOM、CSS 无法唤回，进入打印/打印预览时 `matchMedia('print')` 触发重渲染把全部行铺进 DOM（打印几何同步生效：滚动限高解除、表头吸顶/固定列 sticky 复位、占位行不占纸面），退出打印后恢复窗口渲染。行形态与屏显一致（定高行的截断语义保留）。

<DemoBlock title="column-virtual：宽表横向虚拟滚动">
  <oas-table aria-label="列虚拟滚动示例" id="table-col-virtual" column-virtual height="300" checkable></oas-table>
</DemoBlock>

`column-virtual` 开启横向虚拟滚动（列窗口化）：非固定列只渲染可视窗口列，窗口外列以占位格 `colSpan` 归并（宽度由 `colgroup` 求和，`table-layout: fixed` 强制启用）——60 列宽表 DOM 里只有十几列。可与 `height` 行虚拟双开；固定列须两端布局且恒渲染。约束（告警降级）：多级表头 / span-method / 合计行不兼容；**server 分组与列虚拟兼容**——组行走同一列窗口序列（见「服务端分组」节），无需降级；建议全列显式 `width`（未设宽按预估 100px）。注意：横向滚动触发列窗口变化时整表重渲染，进行中的编辑会被静默取消。

## 渲染组织（时间切片）

<DemoBlock title="render-chunk：400 行分批渲染">
  <div style="width: 100%">
    <oas-table aria-label="分批渲染示例" id="table-chunk" render-chunk="100" row-key="id" columns='[{"key":"id","title":"ID","width":"80px"},{"key":"name","title":"姓名","width":"140px"},{"key":"age","title":"年龄","width":"80px"},{"key":"city","title":"城市","width":"100px"},{"key":"email","title":"邮箱","width":"220px"}]'></oas-table>
  </div>
</DemoBlock>

`render-chunk="N"`（N 为合法正整数）开启**分批渲染**（时间切片）：首帧同步渲染前 N 行让表格立即可见，其余行经 `requestAnimationFrame` 逐帧追加（每帧 N 行）直至完整。缺省 / `0` / 非法值保持现有**全量同步渲染**，行为零漂移。

**打印视图**：`print` 媒体（浏览器打印 / 导出 PDF）下自动旁路分批、**全量同步渲染**——打印快照是单次截取，只含分批中段已渲染的行会**缺行**；与行/列窗口「print 恒全量」同口径（感知机制与打印几何见「大数据量（虚拟滚动）」节的打印视图说明），退出打印后恢复分批配置。

**适用场景**：超大表格的**首帧可用性**——非虚拟表格（不设 `height`）一次同步渲染几千行会长时间阻塞首帧，分批渲染把长任务切成多帧，首屏先出前 N 行。

**与虚拟滚动的区别**：`height` 虚拟滚动是**空间**切片（DOM 只保留可视窗口行，行数再多 DOM 体积也恒定，代价是滚动容器限高、行高定高）；`render-chunk` 是**时间**切片（最终全量行进 DOM，不限高、行高自然）。两者解决不同问题、互为互补档位；同开时以虚拟滚动为准（告警一次并忽略 `render-chunk`）。

**交互保证**：追加只在尾部进行——全量重渲染末帧恢复原滚动位置（真实滚动 / 主动写入优先，普通点击不误判为滚动）；选择、行内编辑不受分批影响；分批期间变更选择 / 展开，后续批次按当时的值落位（已渲染行走行级补丁）；数据更新（排序 / 过滤 / 翻页 / 换数据）会取消未完成的分批代次并重新开始；`aria-rowcount` 首帧即写全量行数，读屏播报与最终一致。分组 / 树形行随展示序列切段渲染，结构渲染（structural-render）逐行回调与全量渲染同口径；合计行、infinite 底部状态行与 merge 列归并在末帧落位（分批中段不做跨行合并，末帧一次归并与全量渲染同结果）。

## 多行单元格

非虚拟表格（不设 `height`）里，长文本单元格按列宽自然换行、行高随之撑高——这是受支持行为。换行只在**列宽受限**时发生：默认 auto table-layout 下表格会先分走容器的超额宽度，容器足够宽时长文本可能一行放下；需要按列宽约束换行时给列显式设 `width`。

虚拟滚动（`height`）下默认**单行显示不换行**（`nowrap + overflow hidden`）保住定高几何：`row-height` 定高的行不容内容换行撑破（行高漂移会让滚动窗口与占位高度错位）。注意默认规则不带列宽上限约束——内容超出列分配宽时**表格会横向撑宽出横向滚动条**，溢出单元格边缘的部分被裁剪；需要真正的省略号或严格定宽，请用 `ellipsis` / `wrap: false` 列（自带 `max-width` 约束）或显式列宽。

列定义 `wrap` 字段三态控制单元格换行行为：

| `wrap` | 非虚拟（不设 height） | 虚拟滚动（height） |
| --- | --- | --- |
| 缺省 | 按列宽自然换行（同上，渲染不添加任何样式类） | 单行不换行（无省略号约束，超出列宽时表格横向撑宽；溢出部分裁剪） |
| `true` | 显式声明换行（`cell-wrap`） | 换行显示，超出定高的内容被裁剪（行高仍为 `row-height`） |
| `false` | 单行省略截断（无 title，悬停提示是 `ellipsis` 列的专有行为） | 单行省略截断（无 title） |

**行内多行备注配方**：虚拟滚动 + `wrap: true` 列 + 放大 `row-height` 档位（如 64 / 96），单元格在定高内显示多行备注文本，超高部分裁剪不撑行。

## 逐行动态行高（row-auto-height）

虚拟滚动（`height`）默认全表统一行高（`row-height` 档）。需要**行随内容自动撑高**（长备注、消息流式数据）时，import `@oas-ui/ui/data/table/auto-height` 注册能力 + 属性 `row-auto-height`：

- **测量模型**：挂载后 ResizeObserver 逐行测真值；未测行按 `row-height` 预估——滚动条长度先按估计、随测量收敛（跳远端时定位以估计为暂值，落定后精确）。列 `wrap: true` 参与多行测量；非 wrap 列恒单行高（测量面收窄）。
- **windowed 混合模型**：windowed 模式下同样受支持——切片内行实测、切片外行与未装载区按 `row-height` 预估，前缀和 = 估计与真值拼接；高度修正后按需补派 `oas-window-request`（期望区间随几何变化）。
- **锚定**：任何高度修正（测量回填 / 数据变更）按（行身份, 行内偏移）补偿滚动位置——视口内容不跳（Excel auto-fit 同款行为）。
- **收缩**：tr 内联高在表格布局里是 min 语义（只增不减，这消灭了振荡）；内容变矮的行经逐帧轮询放行重测，数帧内收敛。
- **编辑中的行**不参与测量重建（避免每敲一字编辑被取消）；编辑结束后的下一次同步自然带上。
- **限制**：merge / span-method 虚拟模式下本就不生效（见「多行单元格」上方约束）；windowed 下 expand 行维持定高（auto-height 只作用数据行）；体积为注册型 L3——不 import 时默认 table 链仅亚 KB 判空钩子。

<DemoBlock title="逐行动态行高（row-auto-height + wrap 列：长备注行自动撑高，滚动几何随测量收敛）">
  <oas-table aria-label="动态行高示例" height="220" row-height="40" row-auto-height stripe style="width: 100%"
    columns='[{"key":"name","title":"任务","width":"140px"},{"key":"note","title":"备注","wrap":true}]'
    data='[{"name":"需求评审","note":"短备注"},{"name":"视觉走查","note":"这是一段足够长的备注文本：走查覆盖了亮暗双主题下的对比度、焦点环可见性与密度档位切换，问题清单已同步到协作平台，等待设计侧确认后进入修复排期。"},{"name":"接口联调","note":"短"},{"name":"性能基线","note":"另一条长备注：本次采样了首屏可交互、长列表滚动帧率与内存占用三项指标，滚动帧率在低端机上稳定在 55fps 以上，达标。"},{"name":"回归测试","note":"短"}]'
    row-key="name"></oas-table>
</DemoBlock>

## 斑马纹与边框

<DemoBlock title="斑马纹（stripe）">
  <div style="width: 100%">
    <oas-table aria-label="斑马纹表格示例" stripe columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

<DemoBlock title="完整边框（bordered）">
  <div style="width: 100%">
    <oas-table aria-label="完整边框表格示例" bordered columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

设置 `stripe` 交替奇数/偶数行底色，设置 `bordered` 为单元格绘制完整网格边框。

## 合计行

<DemoBlock title="合计行（summary）">
  <div style="width: 100%">
    <oas-table aria-label="合计行示例" summary='[{"key":"age","type":"sum","label":"合计"},{"key":"score","type":"avg"}]' columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"score","title":"分数"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"score":92,"city":"北京"},{"name":"李四","age":25,"score":88,"city":"上海"},{"name":"王五","age":35,"score":76,"city":"深圳"},{"name":"赵六","age":28,"score":95,"city":"杭州"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

`summary` 属性为 JSON 数组 `[{ key, type: 'sum' | 'avg' | 'count', label? }]`，表尾渲染合计行：`label` 显示在首个未聚合列，各聚合值显示在对应列；也支持在列配置上直接写 `summary: 'sum' | 'avg' | 'count'`。

## 合计范围

`summary-scope` 控制合计行统计范围：`all`（默认）对分页切片前的完整筛选结果全量合计（翻页不变），`page` 只对当前页小计。开启分页时两者差异可见。

<DemoBlock title="合计范围：all（默认）与 page 对比">
  <div style="width: 100%; display: flex; flex-direction: column; gap: 16px">
    <oas-table aria-label="合计行示例（全量合计）" pagination page-size="3" summary='[{"key":"age","type":"sum","label":"合计（all）"}]' columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":28,"city":"杭州"},{"name":"孙七","age":32,"city":"广州"},{"name":"周八","age":27,"city":"成都"}]' row-key="name"></oas-table>
    <oas-table aria-label="合计行示例（当前页小计）" pagination page-size="3" summary-scope="page" summary='[{"key":"age","type":"sum","label":"小计（page）"}]' columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":28,"city":"杭州"},{"name":"孙七","age":32,"city":"广州"},{"name":"周八","age":27,"city":"成都"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

上面第一张表 `summary-scope` 缺省（`all`），第 1 页合计为全部 6 行的年龄和 177；第二张表 `summary-scope="page"`，第 1 页小计为当前页 3 行（30+25+35=90），翻页后小计随页变化。

> **server / infinite 形态的全表合计**：`row-model="server"` / `infinite` 下全量数据在服务端，`scope="all"` 缺省禁用（对当前页切片/已装载数据聚合会得到错误的「全量合计」）。宿主可经 **`summary-values`** 属性（JSON 对象：列 key → 宿主计算好的合计值，数值/字符串）提供全量合计——在场且合法时合计行按宿主值渲染（列布局与本地合计行一致、无值列留空）；未提供/非法时行为不变（禁用 + 一次性提示）。`scope="page"` 页内小计不受影响（仍走本地聚合），client 形态忽略该属性。

## 可展开行

<DemoBlock title="可展开行（expand 字段）">
  <div style="width: 100%">
    <oas-table aria-label="可展开行示例" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师","expand":"<div>更多信息：张三 负责前端架构与团队管理，2021 年入职。</div>"},{"name":"李四","age":25,"city":"上海","position":"产品经理","expand":"<div>更多信息：李四 主导产品规划与需求评审，2022 年入职。</div>"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

行数据存在非空 `expand` 字段时，表尾出现展开列，点击行尾按钮展开一整行展示自定义内容；展开状态保存在 `expanded` 属性（逗号分隔的 key 集合），切换时派发 `oas-expand`。`expand` 按 HTML 字符串渲染，只可传入可信内容；不可信数据请先在宿主侧转义或改用纯文本。

<DemoBlock title="受控展开（expanded 属性）">
  <div style="width: 100%">
    <oas-table aria-label="受控展开行示例" expanded="张三" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师","expand":"<div>更多信息：张三 负责前端架构与团队管理，2021 年入职。</div>"},{"name":"李四","age":25,"city":"上海","position":"产品经理"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

`expanded` 为受控属性（逗号分隔的 key 集合）：预置展开行在首次渲染即展开，宿主可随时增删 key 驱动展开状态（树形父行与可展开行共用）。

## 树形数据

<DemoBlock title="树形数据（children）">
  <div style="width: 100%">
    <oas-table aria-label="树形数据示例" columns='[{"key":"name","title":"部门 / 成员"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"研发部","age":"","city":"","children":[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"}]},{"name":"产品部","age":"","city":"","children":[{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":28,"city":"杭州"}]}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

行数据存在 `children` 数组时按树形渲染：父行首列出现展开按钮，子行按层级缩进；展开状态同样保存在 `expanded` 属性，切换时派发 `oas-expand`。

### 树形懒加载（hasChildren 按需装载）

<DemoBlock title="懒加载树：点击展开出现加载占位行，宿主按需取数回填子节点">
  <div style="width: 100%">
    <oas-table aria-label="懒加载树示例" id="table-tree-lazy" row-key="key"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      懒加载轨迹：<span id="table-tree-lazy-feedback">—</span>
    </p>
  </div>
</DemoBlock>

client 模式下，行数据带 `hasChildren: true` 元数据（无 `children` 数组）即懒加载父行：渲染展开按钮，点击展开后**本地写 `expanded`**（client 语义）并派发 `oas-expand`——detail 增加 `lazy: true` 标识「子节点需按需取数」，同时父行下方渲染**加载占位行**（`::part(lazy-row)`，`aria-busy` 上报等待态，视觉与全表 loading 同语言）。宿主监听 `oas-expand`（`detail.lazy === true`）取数、把 `children` 挂回该行并重喂 `data` 属性 → 占位行被真实子行替换，后续展开/收起事件不再带 `lazy`。

> **升级注意**：client 模式此前忽略`hasChildren` 字段，现开始消费——既有数据若恰好带`hasChildren` 字段（与组件无关的业务字段重名），升级后这些行会出现展开按钮；未监听`oas-expand` 回填时，展开后占位行常驻（子节点永不出现）。两种关闭方式：数据侧移除该字段（或改名单避免重名），或按上方配方接`oas-expand` 回填。

```ts
// 懒加载父行展开时按需取数回填（宿主侧完整接线）
const table = document.querySelector('oas-table')!
let rows: Array<Record<string, unknown>> = []

declare function fetchChildren(key: string): Promise<Array<Record<string, unknown>>>

table.addEventListener('oas-expand', async (e) => {
  const { key, expanded, lazy } = (e as CustomEvent<{ key: string; expanded: boolean; lazy?: boolean }>).detail
  if (!expanded || !lazy) return // 仅懒加载展开需要取数
  const children = await fetchChildren(key) // 宿主按需取数
  rows.find((r) => r.key === key)!.children = children
  table.setAttribute('data', JSON.stringify(rows)) // 回填驱动重渲染
})
```

失败 / 取消路径归宿主：回写数据时移除该行的 `hasChildren`（或写空 `children` 且无元数据）→ 该行退化为叶子（展开按钮消失）；也可把该行 key 从 `expanded` 移除收起。**windowed 守卫**：windowed × `hasChildren` 是既有宿主控制通道（懒装载由宿主回填平铺切片）——不渲染本地占位行、本地不写 `expanded`，契约不变。虚拟滚动窗口切片渲染路径不注入占位行（定高窗口几何契约；子行回填后直接渲染），但已展开待装载的父行带 `aria-busy="true"`（AT 可感知等待中）。**非虚拟 infinite 模式**按 client 语义处理：本地渲染占位行、本地写 `expanded`（与 windowed 的宿主通道不同；`infinite + height` 的虚拟路径同上述虚拟滚动边界——不注入占位行、父行 `aria-busy`）。**span-method**：宿主 rowspan 以数据行坐标系声明、占位行不在坐标系内——`span-method` 在场时不渲染本地占位行（仅父行 `aria-busy` + 一次性 devWarn），merge 列归并组在占位行处断开（不跨占位行合并）。

## 加载态

<DemoBlock title="加载态">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-table aria-label="加载态示例" id="table-loading" row-key="name" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"},{"name":"孙七","age":32,"city":"广州","position":"测试工程师"}]'></oas-table>
    <oas-button type="primary" onclick="simulateTableLoading()">模拟加载 2 秒</oas-button>
  </oas-space>
</DemoBlock>

设置 `loading` 属性后表头保留、数据区显示加载占位行；移除属性即恢复数据。

## 空态

<DemoBlock title="空数据">
  <div style="width: 100%">
    <oas-table aria-label="空数据示例" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"}]' data="[]"></oas-table>
  </div>
</DemoBlock>

<DemoBlock title="自定义空态文案">
  <div style="width: 100%">
    <oas-table aria-label="自定义空态文案示例" empty-text="暂无匹配数据" columns='[{"key":"name","title":"姓名"}]' data="[]"></oas-table>
  </div>
</DemoBlock>

<DemoBlock title="空态富内容插槽（slot=&quot;empty&quot;）">
  <div style="width: 100%">
    <oas-table aria-label="空态插槽示例" id="table-empty-slot" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"}]' data="[]">
      <div slot="empty" style="display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 8px 0">
        <oas-icon name="search" style="font-size: 28px; color: var(--oas-color-text-secondary)"></oas-icon>
        <span>暂无记录，点击按钮新增一条数据</span>
        <oas-button size="small" type="primary" onclick="window.tableEmptySlotAdd && window.tableEmptySlotAdd()">新增数据</oas-button>
      </div>
    </oas-table>
  </div>
</DemoBlock>

空态文案优先级：`slot="empty"` 插槽（`<template slot="empty">` 或普通元素均可，普通元素克隆自身、模板克隆其内容）> `empty-text` 属性 > 内置 i18n 文案；插槽内容增删会自动重渲染。

## 列设置：显隐 / 拖拽重排 / 列宽

<DemoBlock title="列拖拽重排 + 列宽拖拽">
  <div style="width: 100%">
    <oas-table aria-label="列拖拽重排与列宽调整示例" id="table-col-setting" checkable row-key="name" columns='[{"key":"name","title":"姓名","width":"120px"},{"key":"age","title":"年龄","width":"90px"},{"key":"city","title":"城市","width":"100px"},{"key":"position","title":"职位","width":"120px"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      拖拽表头可重排列顺序，拖表头右缘热区可调列宽。· 列顺序：<span id="table-col-order">原序</span> · 列宽：<span id="table-col-width">—</span>
    </p>
  </div>
</DemoBlock>

<DemoBlock title="列显隐（受控 column-keys / hidden）">
  <div style="width: 100%; display: flex; flex-direction: column; gap: 8px">
    <div style="display: flex; gap: 12px; flex-wrap: wrap; font-size: var(--oas-font-size-sm)">
      <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" class="col-toggle" data-key="name" checked> 姓名</label>
      <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" class="col-toggle" data-key="age" checked> 年龄</label>
      <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" class="col-toggle" data-key="city" checked> 城市</label>
      <label style="display:flex;align-items:center;gap:4px"><input type="checkbox" class="col-toggle" data-key="position" checked> 职位</label>
    </div>
    <oas-table aria-label="列显难示例" id="table-col-hidden" row-key="name" column-keys='["name","age","city","position"]' columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"}]'></oas-table>
  </div>
</DemoBlock>

说明：列拖拽重排 / 调宽分别派发 `oas-column-order` / `oas-column-resize`（宿主持久化可用）。列显隐两种方式：受控 `column-keys`（JSON 数组，可同时控制顺序）或在列配置写 `hidden: true` 默认隐藏。

触屏适配：HTML5 拖拽（dragstart）在触屏上不可用，触控（coarse pointer）下每个列头自动提供上移 / 下移按钮（桌面隐身但保留 Tab 序，键盘聚焦显形）与相邻列交换顺序；表头过滤钮、展开钮、列宽拖拽手柄的命中区在触屏下扩到 44px；过滤面板定位自动避让视口边缘（空间不足时翻转，窄屏不溢出）。

键盘替代（WCAG 2.5.7 拖拽替代，桌面可用）：每个列头的上移 / 下移按钮在桌面（fine pointer）隐身但保留 Tab 序——Tab / Shift+Tab 聚焦即原地显形（列头右缘，避开列宽拖拽热区），Enter 激活与触屏点击同契约（相邻列交换，派发 `oas-column-order`）；聚焦列头任一控件（重排钮 / 排序钮）后按 `Ctrl+→` / `Ctrl+←` 以 16px 步进调宽（下限 40px，与指针拖拽同口径，派发 `oas-column-resize`）。常态外观与旧版完全一致（隐身钮零占位、不拦截指针），仅键盘聚焦态显形。

## 多列排序

<DemoBlock title="Shift 点击多列排序（multi-sort）">
  <div style="width: 100%">
    <oas-table aria-label="多列排序示例" id="table-multi-sort" multi-sort='[{"key":"age","order":"asc"},{"key":"name","order":"asc"}]' row-key="name" columns='[{"key":"age","title":"年龄","sortable":true},{"key":"name","title":"姓名","sortable":true},{"key":"city","title":"城市","sortable":true}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":25,"city":"杭州"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      初始 `multi-sort='[{"key":"age","order":"asc"},{"key":"name","order":"asc"}]'` 以 JSON 声明多列排序（表头序号 1、2 表示优先级）；按住 Shift 点击多个可排序列累积/切换/移除排序并写回 `multi-sort`，普通点击重置为单列。
    </p>
  </div>
</DemoBlock>

### 列级自定义排序（sorter）

<DemoBlock title="sorter：姓名按拼音长度序，等级列按自定义优先级">
  <div style="width: 100%">
    <oas-table aria-label="自定义排序器示例" id="table-sorter" row-key="id"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      点击「姓名」表头：按 <code>sorter</code>（字符串长度）排行——内建码点序对中文不构成拼音语义，语言感知排序走列级自定义比较器；点击「等级」表头：按 P0 &gt; P1 &gt; P2 &gt; P3 的业务优先级排（非字母序）。
    </p>
  </div>
</DemoBlock>

列配置 `sorter`（**property 函数通道**，attribute JSON 无法携带函数；签名 `(a, b) => number`，入参为整行对象）在场时**完全接管**该列的排序比较：内建类型感知比较器（数值序 / 时间序 / 码点序）不参与；multi-sort 中该列作主键或次级键同样生效；升降方向（asc / desc）仍由表头点击状态控制。适用于语言感知排序（拼音等）与业务优先级这类内建序覆盖不了的场景。

```ts
// 列定义走 property 通道（sorter 是函数，attribute JSON 带不了）：
table.columns = [
  {
    key: 'name',
    title: '姓名',
    sortable: true,
    // 整行比较器：按名字符长度升序（示例；拼音序可接 Intl.Collator）
    sorter: (a, b) => String(a.name).length - String(b.name).length,
  },
  {
    key: 'level',
    title: '等级',
    sortable: true,
    // 业务优先级：P0 > P1 > P2 > P3
    sorter: (a, b) => Number(String(a.level).slice(1)) - Number(String(b.level).slice(1)),
  },
]
```

比较器应确定性且不抛错——抛错时该列在本轮排序**整列降级**为内建类型感知比较器并整体重排序（逐次回落会混用两种序破坏传递性），同列警告一次，排序整体不中断。`row-model="server"`、windowed 与 infinite 模式本地排序不执行，`sorter` 自然不生效（行序由服务端 / 装载序负责）。headless 数据层（`@oas-ui/ui/data/table/model`）的列契约 `DataColumn.sorter` 同语义，`computeRowModel` 直接消费。

## 序号列与省略号

<DemoBlock title="序号列 + 省略号">
  <div style="width: 100%">
    <oas-table aria-label="序号列与文本省略示例" row-key="name" columns='[{"key":"index","title":"#","serialNumber":true,"width":"60px"},{"key":"name","title":"姓名","width":"120px"},{"key":"desc","title":"简介","ellipsis":true},{"key":"city","title":"城市","width":"100px"}]' data='[{"name":"张三","city":"北京","desc":"三年前端开发经验，负责核心业务组件设计与性能优化，主导网关与监控平台重构"},{"name":"李四","city":"上海","desc":"聚焦产品规划与需求评审，推动跨团队协作"},{"name":"王五","city":"深圳","desc":"后端架构老兵，主攻高并发与微服务治理"}]'></oas-table>
  </div>
</DemoBlock>

`serialNumber: true` 的列渲染行序号（从 1 递增，不取数据字段值）；`ellipsis: true` 的列内容超出列宽时单行截断显示省略号（悬停 `title` 查看全文）；`wrap` 的三态换行语义见上方「多行单元格」节。

## 多级表头

<DemoBlock title="多级表头（children）">
  <div style="width: 100%">
    <oas-table aria-label="多级表头示例" row-key="id" columns='[{"key":"base","title":"基础信息","children":[{"key":"name","title":"姓名","sortable":true},{"key":"age","title":"年龄","sortable":true}]},{"key":"addr","title":"地址","children":[{"key":"city","title":"城市"},{"key":"street","title":"街道"}]},{"key":"score","title":"成绩","sortable":true}]' data='[{"id":1,"name":"张三","age":28,"city":"北京","street":"长安街","score":92},{"id":2,"name":"李四","age":32,"city":"上海","street":"南京路","score":85},{"id":3,"name":"王五","age":40,"city":"广州","street":"天河路","score":78}]'></oas-table>
  </div>
</DemoBlock>

列配置 `children` 定义组表头：组列横跨其子列（colspan），叶子列按树深落位（rowspan 对齐数据行）；数据 / 排序 / 显隐 / 拖拽均作用于叶子列。

## 内置分页

<DemoBlock title="表格内置分页（pagination）">
  <div style="width: 100%">
    <oas-table aria-label="内置分页示例" id="table-builtin-pager" pagination page-size="5" row-key="id" columns='[{"key":"id","title":"ID","width":"60px"},{"key":"name","title":"姓名"},{"key":"age","title":"年龄","sortable":true},{"key":"city","title":"城市"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      设置 `pagination` 开启内置分页：顶层行先全局排序再切片，翻页/改页大小派发 `oas-page-change`。当前页：<span id="table-pager-page">1</span>
    </p>
  </div>
</DemoBlock>

## 外部数据分页（total）

<DemoBlock title="服务端分页（total + 受控 current，宿主换页数据）">
  <div style="width: 100%">
    <oas-table aria-label="服务端分页示例" id="table-total" pagination page-size="5" total="47" current="1" row-key="id" columns='[{"key":"id","title":"ID","width":"60px"},{"key":"name","title":"姓名"},{"key":"age","title":"年龄"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      设置 `total` 声明总行数：`data` 只放当前页切片（组件不再内部分页），翻页/改页大小派发 `oas-page-change` 由宿主拉取对应页数据（本 demo 用本地数据模拟服务端切片）。当前页：<span id="table-total-page">1</span> · 已加载页数据行数：<span id="table-total-rows">—</span>
    </p>
  </div>
</DemoBlock>

## 服务端行窗口（windowed）

> 大数据量场景（十万行级）：宿主只喂「可视窗口附近」的行切片，组件**不持有全量数据**——行窗口按滚动位置计算，未被已装载区间覆盖时派发 `oas-window-request`，由宿主回填，形成「滚动 → 请求 → 回填」闭环。通用取数协议、缓存 helper 与竞态分工见[数据获取配方](/guide/data-fetching)。

属性 `windowed`（开启）+ `total`（全量行数）+ `window-start`（`data[0]` 的绝对行号）；事件 `oas-window-request`：`detail: { start, end, reason, visualStart?, visualEnd }`（`start`/`end` 半开区间、绝对**数据行号**，永远是数据坐标；`reason` 为 `init` / `scroll` / `resize` / `data`，同一期望区间——含视觉字段——不重复派发）。

```html
<oas-table windowed total="100000" window-start="0" row-key="id" height="360" columns='[…]'></oas-table>
<script>
  const el = document.querySelector('oas-table[windowed]')
  el.addEventListener('oas-window-request', (e) => {
    const { start, end } = e.detail
    // 真实项目在此请求后端 [start, end) 行；示例用本地数据模拟
    el.setAttribute('window-start', String(start))
    el.setAttribute('data', JSON.stringify(rowsOf(start, end)))
  })
</script>
```

windowed 模式下**本地排序 / 筛选 / 分组 / 分页 / 树形展开 / 合计 / 合并（`merge`、`span-method`）/ `column-virtual` 交由宿主负责**（组件跳过本地执行并 devWarn）——请监听既有 `oas-sort-change` / `oas-filter-change` / `oas-page-change` 等事件，在全量数据上处理后回填窗口切片。缺省关闭时行为不变。

**打印限制**：全量数据在服务端、客户端只有已装载切片——打印 / 导出 PDF（`print` 媒体）时**无法全量渲染**，输出 = 已装载切片的每一行（组件 devWarn 提示一次）。需要全量打印请让宿主预装载全部切片，或对该场景关闭 windowed。打印几何（占位行不占纸面、sticky 复位）与本地虚拟同口径。

**例外——树形懒装载（hasChildren 契约）**：windowed 切片行带 `hasChildren: true` 元数据即进入树形懒装载模式（嵌套 `children` 数组维持 legacy 忽略语义，不触发本模式）。契约三件套：

- **展开交互**：点击树形 toggle 只派发 `oas-expand`（`detail { key, expanded }`），组件**不本地改 `expanded`**——宿主监听后取子孙、把子孙以**平铺行**（带 `depth` 元数据）合并进切片并重喂 `data`，同时更新 `total`（当前展开态拍平总行数）与 `expanded` 属性。
- **行元数据**：`hasChildren: boolean`（**仅认布尔 `true`**，字符串形态不触发）——该行为父节点、子孙未随切片装载时靠它渲染展开钮；+ `depth: number`（缩进层级，缺省 0；拍平数据行的渲染层级）。数据行经属性 JSON 透传，无清洗白名单。与可选视觉协议同场时展开亦由宿主控制，且**必须同时更新 `total`**（两协议正交可叠加，非互斥）。
- **坐标口径**：树形拍平后 children 行即普通数据行——`data-row-index` / 事件 `rowIndex` / ARIA 与纯 windowed **完全同口径**，不引入新坐标系；visual 协议保持可选优化（宿主想按展开态全量表达时自行启用）。
- **收起锚定**：收起 N 行子孙使 `total` 突变、视口漂移——宿主配方：回填前记录锚点行 key，回填后调 `scrollToRow(key)`（虚拟/窗口化视口滚动到该行，未命中返回 false）。
- 模式按切片数据逐帧判定（`hasChildren` 行在切片内即树形模式；全部消失后 depth 元数据即不生效、交互回落普通通道，残余元数据无残留视觉）。一行同时带 `hasChildren` 与行内嵌 `expand` 字段时两通道并存：树 toggle 走宿主通道、行尾展开钮维持本地展开（行内嵌内容行占独立视觉槽位）。

```ts
// 宿主展开处理（示意）：
table.addEventListener('oas-expand', async (e) => {
  const { key, expanded } = e.detail
  const anchor = key // 收起锚点 = 被操作的父行
  const slice = expanded ? await loadDescendantsInto(key) : await collapseTo(key)
  table.setAttribute('data', JSON.stringify(slice)) // 平铺行 + depth
  table.setAttribute('total', String(sliceFullLength)) // 展开态拍平总行数
  table.setAttribute('expanded', nextExpandedSet)
  table.scrollToRow(anchor) // 收起后复位视口
})
```

<DemoBlock title="windowed × 树形懒装载：三层组织树，子孙点击懒展开（宿主回填 + scrollToRow 锚定）">
  <oas-table aria-label="窗口树形懒加载示例" id="table-wintree" windowed row-key="name" height="160" row-height="32" style="width: 100%"></oas-table>
  <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
    展开态：<span id="table-wintree-feedback">首层 3 节点（total 3）</span>
  </p>
</DemoBlock>

行内嵌展开（行数据 `expand` 字段）在 windowed 虚拟滚动中占**独立视觉槽位**，但不占绝对数据行号：`data-row-index`、事件行号与 ARIA 口径仍只按数据行计数；可视窗口与滚动总高按 `total + 当前切片内的展开数` 计算，多行展开与已装载的全量末行的展开内容均可见；切片越界（长度超出 `total - window-start`）时越界行及其展开内容不渲染，最后合法数据行的展开内容保留。切片内存在展开行时，`oas-window-request` 期望区间不再按均匀数据网格猜测，而是把可视窗口按视觉槽位**映射回数据坐标**（覆盖真实可见数据行及其展开属主行），并附带 `visualStart` / `visualEnd`（当前可视窗口的视觉坐标，供宿主视觉取数）——本地展开数变化移动可视区间时，即使数据区间相同也会重新派发。

### 可选视觉协议（visual-total / visual-start）

宿主切片**之前已存在展开行**时（组件只持有切片，无从得知切片前的展开数），可提供可选视觉协议让组件按视觉坐标渲染：

- `visual-total`：全量视觉行数（数据行 + 行内嵌展开内容行），有限正整数（截断取整）且不小于 `total`；
- `visual-start`：当前切片 `data[0]` 的视觉行号，`0 ≤ visual-start ≤ visual-total`。

两属性**同时有效**才启用（仅 windowed 下生效）：渲染 flow 从 `visual-start × 行高` 起、渲染与滚动总高按 `visual-total` 计。**协议生效后展开由宿主完全控制**——本地点击展开钮只派发 `oas-expand`（devWarn 一次）并不修改 `expanded`，由宿主监听后回写 `expanded` / `data` / visual 属性驱动重渲染，禁止组件与宿主双写。缺失 / 非法 / 只有其一 / `visual-total` 小于数据 `total` 时 devWarn 一次并**整体回落**当前模型（不部分生效）。绝对数据行号（`data-row-index`、事件行号、ARIA、range/displaySnapshot）不受视觉协议影响；`visual-start + 已装载条目数 > visual-total` 时界外条目不渲染并 devWarn 一次。非虚拟 windowed（无 `height`）下协议只影响「展开由宿主接管」，不改变布局。

> 视觉坐标下的宿主取数配方（`visualStart` / `visualEnd` 优先、`visual-start` 与切片同一快照原子回填、回填重新求值）见 [服务端窗口取数](/guide/windowed-data) 的「视觉协议宿主配方」；`createWindowedSource` 可传入可选 `visual` 适配器自动完成映射与视觉属性回写，见下文「windowed 数据源助手 · 视觉适配器」。

> 注意：`total` 在此复用为「全量行数」（分页模式语义为「外部数据分页总行数」）；行/列虚拟化需设 `height`（宿主定高）才启用；windowed 的切片须为**扁平行**（组件不递归 `children`）；切片长度超出 `total - window-start` 时越界行不渲染并 devWarn 一次。

> 完整宿主取数配方（分段、取消在途、按 id 合并、原子回填）与可运行示例见 [服务端窗口取数](/guide/windowed-data)。

## 服务端行模型（row-model="server"）

> 排序/过滤责任移交服务端的取数模式（企业数据集 10 万+ 行场景）：`data` 为宿主回填的当前页切片，本地过滤/排序变换**整体跳过**（全有或全无——「只排当前页」是错误语义，组件不提供逐段混用配置）。**生效前提 = `total` 属性在场**（外部分页形态），前提不满足时回落 client 行为并 devWarn 一次；与 `windowed` 同开时 **windowed 优先**（`row-model` 被忽略）并 devWarn 一次——两协议互斥，请二选一。`group-by` 在场时进入**服务端分组协议**（见下文「服务端分组」）：分组/聚合责任同样移交宿主，组件按宿主返回的分组行渲染。

### 模式配方（最小可用）

组件侧三件：`row-model="server"`（开启）+ `total`（生效前提，随响应回写总行数）+ `pagination`（内置分页条，翻页即重请求）：

```html
<oas-table
  id="orders-table"
  row-model="server"
  total="0"
  pagination
  page-size="10"
  row-key="id"
  columns='[{"key":"id","title":"ID","width":"60px"},{"key":"name","title":"名称"},{"key":"amount","title":"金额","sortable":true}]'
></oas-table>
```

宿主侧用 `createServerSource` 接管取数（协议监听、requestId 校验、abort 在途、失败上报全部内建；import 自 `@oas-ui/ui/data/table/advanced`，纯宿主侧 helper，不新增组件 API）。要求元素已连接（先 append 再创建）；**每元素一个 source 实例**——同一元素重复创建会双监听双取数（每次重复创建各提示一次并照常返回新实例），请先 `destroy()` 再重建（destroy 后重建无告警）；destroy() 后重建：若 `data` 仍在场则不再自动取首屏（首载兜底只对无数据元素生效），需要刷新请调 `source.refresh()`。创建时主动发起一次首屏刷新兜底——静态标签升级瞬间的 init 请求早于脚本执行、helper 监听未就绪会丢（动态创建 init 已被接住、或元素已预填 data 的 SSR 场景不重复刷新，首屏由宿主负责）：

```ts
import { createServerSource } from '@oas-ui/ui/data/table/advanced'

const source = createServerSource(table, {
  // 创建时先写入 total（server 激活前生效前提已在场；省略时须自行保证 total 属性在场）
  total: 1000,
  fetchRows: async ({ requestId, start, end, sortModel, filterValues, groupBy, cursor, reason, signal }) => {
    // requestId：组件内单调递增，可透传服务端做 trace 关联
    // start / end：当前页半开区间 (current-1)*pageSize ~ current*pageSize
    // sortModel / filterValues：服务端排序/过滤条件（沿用 sort-key / filter-values 词汇）
    // groupBy：服务端分组键（group-by 在场时携带——按它返回分组行；无分组不携带）
    // cursor：无限滚动游标（仅携带 cursor 的请求有此键；helper 缓存不服务 infinite 形态，见下方适用面）
    // signal：同表新请求派发或 destroy 时中止——取数实现应尽早响应中止
    const res = await api.listOrders({ start, end, sort: sortModel, filter: filterValues, groupBy, signal })
    // 返回 { rows, total } 时 helper 自动同步 total 属性；返回裸数组则要求 total 属性已在场
    return { rows: res.list, total: res.total }
  },
})
// source.refresh()：强刷当前页（reason='refresh'，绕过同值去重）；refresh({ purge: true })：清空全部缓存后强制重取
// source.destroy()：解绑监听并中止在途 + 清空 helper 缓存（不动 row-model / total 属性）
```

数据层缓存（helper 内建，不影响组件协议）：**默认启用**——同一查询（区间 / 排序 / 过滤 / 分组 / 游标全同，与触发原因无关）在 TTL 内翻页往返**直接回填缓存、不再调用 `fetchRows`**。`cache: false` 完全关闭（关闭档行为与无缓存实现逐值一致）；`{ ttlMs }` 毫秒级可配（默认 `300000` = 5 分钟；`0` = 不缓存，每次都真取；负数 / NaN 属非法配置提示一次并回退默认）；`{ maxEntries }` 条目上界（默认 `200`，LRU：命中重排写入序、超界淘汰最旧、过期条目命中即删）；`{ staleWhileRevalidate: true }` 开启后台刷新——过期命中先回填陈旧值（用户立即看到旧数据而非 loading）、后台重取成功后回填更新（两阶段可见）。同键请求在途时自动合并（复用同一取数，不重复 fetch）；`fetchRows` 失败或被中止不写缓存（失败页翻回即重试）；后台重取结果**修缓存不校验 requestId**（后台期间翻页，回翻即命中后台新值），回填仍按 requestId 最新（后台结果不顶掉用户当前页展示）；`refresh()` 无参绕过缓存强制重取（结果更新缓存），`refresh({ purge: true })` 清空**全部**缓存后强制重取（purge 时刻在途的后台结果不回写——不污染 purge 后缓存），`destroy()` 清缓存与在途登记：

```ts
// 默认档：TTL 5 分钟，翻页往返命中缓存不重调 fetchRows
const source = createServerSource(table, { fetchRows, total: 1000 })

// 全量配置示例
const sourceFull = createServerSource(table, {
  fetchRows,
  total: 1000,
  cache: {
    ttlMs: 60_000, // 条目有效期（ms，默认 300000；0 = 不缓存）
    maxEntries: 200, // 条目上界（LRU 淘汰，默认 200）
    staleWhileRevalidate: true, // 过期命中：先回填陈旧值 + 后台重取（默认 false = 过期即重新取数）
  },
})
// source.refresh()          → 当前页强制重取（绕过缓存读，结果写回缓存）
// source.refresh({ purge: true }) → 清空全部缓存 + 强制重取（各键往返全重取）
```

缓存语义速查：键 = 完整查询（`start` / `end` / `sortModel` / `filterValues` / `groupBy` / `cursor`，与请求原因无关——`init` / `sort` / `filter` / `paginate` / `group` 同属查询态，翻页往返与分组回切命中同一条目；排序组序敏感、过滤键序不敏感、值类型敏感）；命中（未过期）直接回填（`data` / `total` 属性写与成功路径同一通道，requestId 校验语义保持）；命中（已过期）默认重新取数，SWR 开启时走两阶段；同键在途复用同一 Promise。宿主数据在服务端被外部修改后，请用 `refresh({ purge: true })`（单页强刷用 `refresh()`）；需要「每次都真取」的场景（非幂等 fetcher / 实时性敏感）请 `cache: false`。

两点提示：**适用面**——helper 仅服务「服务端分页/分组」形态，**与 `infinite` 组合不适用**（整页 `data` 覆盖回填与 `appendRows` 的追加语义冲突，`cache: false` 只关缓存、不能解决该冲突）：创建时元素 `infinite` 属性在场会 devWarn 一次提醒，不阻断——**infinite 形态请不要创建此 helper，由宿主自管 `oas-rows-request` 监听取数**。**total 回写语义**——缓存条目的 `total` 随命中一并回写，而 `total` 是页响应字段：跨页期间服务端数据变化（增删行）时，命中回填可能让页数回跳；需要强一致页数请用 `refresh({ purge: true })`。

超时与取消：组件不内置请求超时——超时是数据层（宿主 fetcher）的职责。在 `fetchRows` 内组合中止信号再交给宿主 fetch：`AbortSignal.any([signal, AbortSignal.timeout(8000)])`（helper 的 `signal` + 8s 超时取先到者；`AbortSignal.any`/`AbortSignal.timeout` 基线 2024 年，各引擎 2023-08 ~ 2024-04 陆续支持——旧环境可 `typeof AbortSignal.any === 'function'` 检测，降级为手动 AbortController + setTimeout 组合或宿主侧超时）——超时即 reject，与其它失败走同一路径：自动经 helper 桥接错误条 + 可重试，无需自建超时反馈：

```ts
fetchRows: async ({ signal, ...rest }) => {
  // helper signal + 8s 超时取「先到者」：翻页/destroy 的中止与超时互不吞并
  const res = await api.listOrders({ ...rest, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) })
  return { rows: res.list, total: res.total }
}
```

请求触发时机：挂载首载、翻页/改页大小、排序变更、过滤变更、分组键变更、`refreshRows()`（`reason` 分别为 `init` / `paginate` / `sort` / `filter` / `group` / `refresh`；排序/过滤/页大小/分组键变更自动重置 `current=1` 再请求——用户看到新口径首页，而非「新排序的第 N 页」）。请求在途时组件内建 loading 行；`fetchRows` 失败时 helper 经 `reportRowsError` 桥接内建失败通道——**保留旧数据 + 派发 `oas-rows-error` + 显示错误条**（`role="alert"`，重试按钮调 `refreshRows()`），宿主无需自建失败反馈。组件无内建请求超时：宿主 fetch 永不 settle 时 loading 保持——请在 fetcher 侧用 signal + 超时组合（见上方「超时与取消」）。helper 回填为异步写属性，无「监听回调同步写 `data` 落后一帧」的限制（详见下方决策表后的回填时序注意）。协议细节（requestId 去重、同值不重发、竞态规则）见下方 API 表的 `row-model` / `oas-rows-request` / `reportRowsError` 条目。

### 服务端分组（group-by + 宿主分组行协议）

`row-model="server"` 形态下 `group-by` 在场 = **宿主分组**：组件不在本地分组/排序分组（宿主返回什么顺序就渲染什么顺序，含层级顺序），分组与聚合责任全在服务端。组合矩阵：server 形态**支持**；`infinite` 同开时分组仍禁用（devWarn 一次 + 请求不携带 `groupBy`——对已装载数据分组是错误结果）；`windowed` 既有禁用不变；`column-virtual` 同开**兼容**（组行与数据行同源走列窗口序列：label 格跨度按窗口内「前导附加列 + 首个聚合列前当前可见列」重算——遇占位格即止、不覆盖窗口外区域，横向滚动窗口切换时随 current 可见集重算不跨窗口错位；聚合列滚出窗口即不渲染，滚入恢复；首个可见列即聚合列时 label 并入首个真实列格，ΣcolSpan 恒闭合）；client 形态本地分组零变化（见「分组视图」）。

组件侧义务：请求 detail 增加 `groupBy`（当前分组键；无 `group-by` 的请求不携带该键），分组键变更派 `reason='group'` 请求并重置页码。宿主侧义务：按 `detail.groupBy` 返回**混合行数组**（`data` 属性回填），行分两类、按返回顺序渲染：

- **分组行**：`{ kind: 'group', groupKey, groupLabel?, groupCount?, depth?, aggregates? }`
  - `groupKey`：组键 = 折叠状态标识。**空串 / `null` / `undefined` = 合法空值组**——渲染走既有「（空）」组文案（`table.groupEmpty` i18n，与本地分组同一份），聚合照常，不再剔除/降级；其他非字符串值（数值/布尔/对象等）为无效键——该行按数据行渲染（数据不丢不剔除，devWarn 一次提示）
  - `groupLabel`：分节头展示文案（缺省回落 `groupKey`；空值组忽略该字段——文案恒走「（空）」）
  - `groupCount`：组内行计数（**缺省不显示计数**；NaN/负数按缺省处理）
  - `depth`：层级深度（层级分组场景；缺省 0，组行按树形同款公式缩进）
  - `aggregates`：组内聚合值（**列 key → 宿主计算好的数值/字符串**；组件不本地聚合、不二次格式化；对象/数组等非法值留空不渲染）
- **数据行**：既有普通行（无 `kind` 或 `kind: 'data'`）；树形 `children` 不在此协议内——需要子行展开请由宿主自行展平后按扁平行序返回

> **`kind` 为协议保留字段**：协议激活时组件以行内 `kind` 字段区分组行/数据行——宿主行数据若已有 `kind` 业务字段，建议改用其他列名，避免误触发分组行协议（冲突行为：`kind:'group'` 但 `groupKey` 非字符串且非空值的行按数据行渲染并告警一次；空串/`null`/undefined 是合法空值组，不告警）。

组件按数组顺序渲染：分组行复用既有分节头视觉（折叠箭头 + 文案 + 计数），`depth>0` 时按层级缩进；折叠在**已装载行内本地过滤**（点击箭头只重渲染、不触发重取——组内行隐藏到下一组行，层级分组下折叠顶层组连同子组行一并隐藏）；`aggregates` 在列定义 `aggregate: true` 的列渲染（组行按列布局：文案格覆盖首个聚合列之前，聚合列逐格显示宿主值、无值留空，聚合格带 `data-col` / `part="cell"` 供宿主选择器命中——`part` 恒写，数据行格子仅在 rowClass 钩子在场时才有，聚合格属无副作用附加；列对齐沿用列 `align` / 数值类型右对齐惯例；**按列形态为表级判定**——列定义存在 `aggregate` 列时同表组行形态统一，组行无 `aggregates` 时聚合格留空）。折叠状态标识为 `groupKey`，数据/翻页回填后保留。`total` 只计**数据行**（组行是装饰行，不计入——分页页数/页码等外部分页口径均按数据行推导）。

```html
<oas-table
  id="server-group-table"
  row-model="server"
  total="0"
  pagination
  group-by="dept"
  columns='[{"key":"name","title":"名称"},{"key":"amount","title":"金额","aggregate":true,"type":"number"}]'
></oas-table>
<script>
  document.getElementById('server-group-table').addEventListener('oas-rows-request', async (e) => {
    const { requestId, groupBy, start, end } = e.detail
    const res = await api.listGrouped({ groupBy, start, end }) // 服务端分组 + 聚合
    // 回填混合行：组行 + 组内数据行，顺序由服务端决定（组件按序渲染）
    // total 只计数据行（组行是装饰行，不计入——分页页数按数据行算）
    e.target.setAttribute('total', String(res.total))
    e.target.setAttribute('data', JSON.stringify(res.rows))
  })
</script>
```

<DemoBlock title="服务端分组 live demo：宿主返回混合行（组行 + 数据行），按列聚合 + 折叠本地过滤不重取">
  <div style="width: 100%">
    <oas-table aria-label="服务端分组示例"
      id="table-server-group-live"
      row-model="server"
      total="5"
      pagination
      page-size="10"
      group-by="dept"
      columns='[{"key":"name","title":"名称"},{"key":"amount","title":"金额","aggregate":true,"type":"number"}]'
    ></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      宿主返回混合行（组行带 `groupCount` / `aggregates`，聚合值由「服务端」算好；total = 5 只计数据行）。点组行箭头折叠/展开：组内行本地隐藏/恢复，**不触发重新请求**。
    </p>
  </div>
</DemoBlock>

限制说明：聚合口径 = 服务端当前返回切片的组内聚合（跨页组的全组聚合由服务端按 `groupBy` 查询自行决定——分页与分组叠加时，每个分组行只覆盖其数据行所在页的切片）；导出/打印仍按当前页切片（含组内数据行，组行不入导出）；固定列（sticky）在组行已接线——聚合格与数据行同口径逐格吸附（复用同一 sticky 偏移）；label 区含固定列时拆格：固定区 label 格（前导附加列 + 连续 fixed-left 前缀）sticky left:0 承载折叠钮/组名/计数，非固定列续格逐格空渲染（不吸附、不重复组名）——吸附宽度不含非固定列，深滚全区间组名保持可见、与数据行固定列同步。无 fixed-left 前缀且 hasFixed 附加列在场时：附加列做空占位吸附格，组名放非固定续格（不挤进勾选/拖拽宽度）。label 区无固定列时保持单一非吸附跨列 label 格（形态不变）。

### 服务端数据方案选用决策表

五套方案按「谁持有全量、谁管排序/过滤」选择，不要逐段混用：

| 方案 | 适用场景 | 谁管排序/过滤 | 竞态守卫 | 错误反馈 | 推荐度 |
| --- | --- | --- | --- | --- | --- |
| 外部分页 `total`（宿主自管取数） | 纯分页浏览，排序/过滤在前端完成或不需要 | 宿主（监听 `oas-sort-change` / `oas-filter-change` / `oas-page-change` 自行处理） | 宿主自建（序号/快照） | 宿主自建 | 轻量：服务端只做切片时够用 |
| `row-model="server"` | 排序/过滤在服务端的企业数据集，需要内建 loading / 错误条 / 重试；`group-by` 同开进入服务端分组协议（宿主返回分组行） | 服务端（本地变换整体跳过，请求携带 sortModel / filterValues / groupBy） | 内建（requestId 单调递增 + helper 回写校验） | 内建（错误条 + `oas-rows-error` + 重试按钮） | 服务端排序/过滤分页场景首选 |
| `infinite`（无限滚动 + cursor 分页） | 无翻页浏览的长列表（动态流/日志/结果流），滚动加载下一块；排序/过滤在服务端，总数可未知 | 服务端（请求携带 sortModel / filterValues / cursor；排序/过滤变更重置装载重新请求首块） | 内建（requestId 单调递增 + `appendRows` 的 requestId 守卫） | 内建（错误条 + `oas-rows-error` + 重试按钮，与 server 同通道） | 无翻页滚动加载场景首选（配方见下） |
| windowed（服务端行窗口） | 十万行级**滚动**场景：宿主只喂可视窗口切片，免翻页 | 宿主（组件跳过本地执行并 devWarn） | `createWindowedSource` 内建（中止过期在途 + 覆盖判定） | helper 派发 `oas-window-error`，组件无内建错误条 | 滚动虚拟化场景首选 |
| 宿主自管事件监听 | 深度定制取数链路（自建缓存/合并/SSE 推送），或上述形态覆盖不了的组合 | 宿主完全自管 | 宿主自建 | 宿主自建 | 自由度最大、成本最高 |

互斥与前提规则：`row-model="server"` 与 `windowed` 同开时 **windowed 优先**（server 被忽略）+ 一次性 devWarn；`infinite` 与 `pagination` 同开时 **pagination 优先**（既有分页语义）、与 `windowed` 同开时 **windowed 优先**、与 `row-model="server"` 同开时 **infinite 优先**（协议走 cursor/load-more，`total` 前提放宽），均一次性 devWarn；server 生效前提 = `total` 属性在场（缺失回落 client + 一次性 devWarn），**infinite 的 `total` 可选**（未知总数场景以宿主空块信号声明到底）；「逐段混用（只排当前页）」是错误语义，组件不提供该配置——排序/过滤要么全在服务端（server / infinite），要么全在本地/宿主。缓存维度：`createServerSource` 内建查询级缓存（TTL 内同查询直接回填，默认 5 分钟可配 / SWR / purge / 在途合并，见上方「数据层缓存」）——**需要每次都真取服务端的场景（非幂等 fetcher、实时性敏感）请 `cache: false` 关闭**；「宿主自管事件监听」路径的缓存由宿主完全自建。

回填时序注意：「宿主自管事件监听」路径在事件监听内回填请**异步写属性**——监听回调中同步写 `data` 会因渲染管线重入导致 DOM 落后一帧；`createServerSource` helper 已内置异步回填，无此限制。

### 能力闸门（server 模式与 infinite 同口径逐项声明）

「跨全量」能力在当前页切片上执行会得到错误结果——server 模式逐项声明如下（均 devWarn 一次；与 windowed 同型判定，重合项标注同口径）。`infinite` 形态**同口径**：切片口径 = 已装载数据（下表「当前页切片」对 infinite 即「已装载缓冲」）：

| 能力 | server 模式语义 | 与 windowed 对照 |
| --- | --- | --- |
| 导出 / 打印 | 仅当前页切片 + devWarn 一次（不阻断，防静默部分导出）；**导出全量**经宿主取数后调 `exportRows`（见「导出 CSV / Excel」节配方） | 同口径（windowed 输出已装载切片、server 输出当前页切片——切片口径不同，机制同型） |
| 合计 `summary-scope="all"` | 禁用 + devWarn（全量口径未知）；**宿主提供 `summary-values`（全量合计值）时放行**——合计行按宿主值渲染；`scope="page"` 页内合计照常 | windowed 下合计同为交宿主（本地跳过 + devWarn） |
| 分组 `group-by` | 宿主分组协议（请求 `detail.groupBy` + 宿主返回分组行按序渲染；本地分组不执行，折叠在当前页行内本地过滤）——见「服务端分组」小节 | windowed 同为交宿主（本地跳过 + devWarn） |
| 行拖拽 | 禁用 + devWarn（行序语义服务端持有） | windowed 虚拟形态同样不可用（虚拟窗口行序不稳定，虚拟不兼容守卫） |
| 列拖拽 / `setColumnOrder` | **支持（展示态）**：写回 column-keys + 派发 oas-column-order，与 client 同语义（列序是显示层语义，与服务端行序无关——契约）；列设置面板移动按钮照常可用 | windowed 同口径（本就无此闸门） |
| merge / span-method | 禁用 + devWarn | **同口径**（两边都跳过本地合并——占位行/切片边界与跨行合并相互腐蚀） |
| 填充柄 / 区域选择 | 页内相对行号语义（`data-row-index` 为页内 0 起序）；只写当前已装载行、不静默扩行 | 同口径（windowed 同为只写已装载行、不静默扩行）。infinite 下同一列语义为**仅已装载行可操作 + 累计装载坐标**（`data-row-index` 与 `aria-rowindex` 同坐标，淘汰不重编号） |
| 过滤面板候选值 | 来自当前页数据（页内语义，面板照常打开） | 不同口径：windowed 下面板不打开（宿主监听 `oas-filter-change` 自行实现全量过滤） |
| 历史（撤销） | 仅记录本地操作，翻页即失效 | — |
| 编辑 | 页内编辑仅本地、翻页回填即丢失（v1 无服务端编辑回写契约） | — |

**与虚拟滚动（`height`）可叠加**：server 行模型不排斥虚拟滚动——页大小是请求单位，页内渲染走既有虚拟化（与普通分页 × 虚拟同口径）；与 windowed 的混合模型（像素驱动、跨页拼接切片）不同，server 模式不拼接跨页数据——滚动/渲染边界始终是当前页。

### 边界：列序与编辑持久化

- **列序持久化**：server / infinite 下列序**一律放行**（契约：列序是展示态，与服务端行序无关）——`setColumnOrder()` 写回 column-keys 并派发 `oas-column-order`，列设置面板的移动按钮照常可用；宿主初始化恢复持久化列序的程序化调用同样生效。推荐配方：监听 `oas-column-order` 存储列序 → 初始化时程序化 `setColumnOrder(savedKeys)` 恢复。
- **页内编辑**：编辑仅本地生效，翻页回填新切片后草稿即丢失——v1 不提供服务端编辑回写契约；需要持久化编辑请在 `oas-edit` 监听中自行提交服务端，且不要依赖跨页草稿。

## 无限滚动（infinite + cursor 分页）

> 服务端取数形态（与 `row-model="server"` 同族，游标分页变体）：滚动接近底部自动请求下一块并**追加**渲染，无翻页器。`total` **可选**——未知总数场景（服务端无法给出总数）组件以 `totalKnown=false` 运行，「到底」以宿主回传的空块信号为准。能力闸门与 server 模式同口径（见上方闸门表）；与 `row-model="server"` 同开时 infinite 优先（协议走 cursor/load-more）。

组件侧两件：`infinite`（开启）+ 可选 `total`（已知总数时提供——`aria-rowcount` 与「装满即到底」判定随之生效）。宿主侧监听 `oas-rows-request` 取下一块、经 `appendRows` 回填：

```html
<oas-table id="table" infinite columns='...' row-key="id"></oas-table>
<script type="module">
  const table = document.getElementById('table')
  table.addEventListener('oas-rows-request', async (e) => {
    const { requestId, cursor: prev, sortModel, filterValues, reason } = e.detail
    const res = await fetchNextChunk({ cursor: prev, sortModel, filterValues, reason }) // 宿主取数
    table.appendRows(res.rows, { requestId, cursor: res.nextCursor, total: res.total }) // total 可选
    // res.rows 为空数组 = 「没有更多」——组件记录后停止触底触发并显示「已到底」提示行
  })
</script>
```

请求协议（与 server 模式共用 `oas-rows-request`）：

- `reason` 枚举：`init`（挂载首载）/ `sort` / `filter` / `paginate`（infinite 下仅页大小变更触发）/ `refresh`（`refreshRows()` 强刷）/ **`load-more`**（滚动触底追加下一块）。排序/过滤/页大小变更自动**重置装载缓冲**（清已装载行与游标）再请求首块——用户看到新口径首块；`current` 概念在 infinite 下不适用（不写入、不参与请求签名，`current` 属性写不触发请求）。
- `detail.cursor`：组件记录的游标（上次 `appendRows` 的 `options.cursor`），原样回传——宿主据此定位下一块；首次进入/重置后缺省（undefined）。
- `detail.start` / `detail.end`：已装载行数（区间语义不适用，两值相同）；`detail.totalKnown`：随 `total` 属性在场性（未知总数场景 false）。
- 触发阈值：滚动位置距底部不足 `max(200px, 视口高 × 1.5)`；请求在途不重复触发；`totalKnown` 时已装载满 total 视为到底（不再触发）。

回填通道 `appendRows(rows, options?: { cursor?, total?, requestId? })`（与 `data` 属性的**替换**语义区分）：

- `rows` 追加进装载缓冲（保持块内顺序）；**空数组 = 「没有更多」**——组件记录到底信号，停止触底触发并渲染「已到底」提示行（`part="no-more-row"`）；
- `options.cursor` 记录为当前游标（下次 load-more 经 `detail.cursor` 原样回传）；`options.total` 提供时同步 `total` 属性与 `aria-rowcount`；
- `options.requestId`（从事件 `detail.requestId` 取）提供时组件做序号守卫：与在途序号不符按晚到旧响应静默丢弃、同序号重复回填按幂等忽略（各一次性 devWarn）——双监听/晚到竞态由组件兜底；不传时为自由通道（预填/手动补充，序号校验由宿主自行承担）；
- `data` 属性**值变化**写 = **重置装载缓冲**（替换语义：清已装载行、游标与到底信号——预填/SSR 场景首块由宿主负责；同值写为 no-op，不清缓冲，需强制重置走 `refreshRows({ purge: true })`）；`refreshRows({ purge: true })` = 重置装载 + 重发首块（`reason='refresh'`，到底信号一并复位）。

在途视觉：已装载 > 0 时 loading 行**追加在已装载行之后**（复用 `part="loading-row"` 与 `loading` 结构槽，接管协议与全表 loading 一致）；首载/装载为空时走全表 loading 行。「已到底」态：`hasMore=false` 且已装载 > 0 时渲染静态提示行（`part="no-more-row"`，文案随 locale）。

失败通道与 server 模式共用：`reportRowsError`（同序号校验）→ 保留旧数据 + `oas-rows-error` + 内建错误条（`role="alert"`，重试按钮调 `refreshRows()`）。

A11y：`aria-rowcount` 用已知 total（未知时省略不写——读屏不作总数播报）；在途装载 `aria-busy` 同步；行 `aria-rowindex` = 累计装载坐标 + 1（淘汰不重编号）。

**与虚拟滚动（`height`）可叠加**：已装载缓冲整体走既有虚拟化窗口切片（大数据量推荐组合；触底检测基于滚动容器几何，虚拟与非虚拟同阈值）。

**缓冲上界与淘汰（`max-loaded-rows`）**：缺省无上界（已装载缓冲随滚动线性增长，超长会话由宿主经到底信号 / `refreshRows()` 收敛）。配置合法正整数 N 后，缓冲收敛到**最近 N 行**——`appendRows` 追加超界时淘汰最旧行，滚动位按淘汰行数 × 行高自动回拉（当前视口行不跳）。淘汰只缩缓冲不减计数：`detail.start`（游标链定位）与「装满 total 即到底」判定按**累计装载数**参与，宿主游标与到底信号不受上界影响；`data` 属性替换写重置缓冲与计数并按上界裁剪。非法值一次性提示并按无上界处理。infinite 与 windowed 互斥（同开 windowed 优先并告警一次），需要窗口化数据缓冲的场景直接采用 windowed 形态。

填充柄 / 区域选择 / 过滤面板 / 历史 / 编辑在 infinite 下均为**已装载行语义**：**仅已装载行可操作**（不静默扩展未装载区域）；行号是**累计装载坐标**（`data-row-index` 与 `aria-rowindex` 同坐标，淘汰不使保留行重新编号——缓冲收敛到最近 N 行后，保留行的行号仍是其装载序）——与 server 模式页内语义同型，详见上方能力闸门表。

## 列过滤

<DemoBlock title="表头列过滤（filterable + filter-values 受控）">
  <div style="width: 100%">
    <oas-table aria-label="表头列过滤示例" id="table-filter" filter-values='{"city":"上海"}' row-key="name" columns='[{"key":"name","title":"姓名","filterable":true},{"key":"city","title":"城市","filterable":true,"filters":[{"label":"北京","value":"北京"},{"label":"上海","value":"上海"},{"label":"深圳","value":"深圳"}]},{"key":"age","title":"年龄"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":28,"city":"上海"}]'></oas-table>
    <div style="width: 100%; display: flex; align-items: center; gap: 12px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      点击列头的过滤图标打开选项弹层，选择后过滤行并派发 `oas-filter-change`；`filter-values` 为受控属性（JSON `{列: 值}`，移除/置空即清除过滤）。当前过滤值：<span id="table-filter-values">无</span>
      <oas-button size="small" onclick="window.clearTableFilter && window.clearTableFilter()">清空过滤</oas-button>
    </div>
  </div>
</DemoBlock>

## 合并单元格

<DemoBlock title="合并单元格（merge）">
  <div style="width: 100%">
    <oas-table aria-label="自动合并单元格示例" row-key="name" columns='[{"key":"dept","title":"部门","merge":true,"align":"center"},{"key":"team","title":"团队","merge":true,"align":"center"},{"key":"name","title":"姓名"},{"key":"age","title":"年龄"}]' data='[{"dept":"研发部","team":"前端组","name":"张三","age":28},{"dept":"研发部","team":"前端组","name":"李四","age":32},{"dept":"研发部","team":"后端组","name":"王五","age":40},{"dept":"市场部","team":"市场组","name":"赵六","age":26},{"dept":"市场部","team":"市场组","name":"钱七","age":30}]'></oas-table>
  </div>
</DemoBlock>

列配置 `merge: true` 将该列连续相同显示值的行合并为一个 rowspan 单元格（虚拟滚动模式下忽略合并）。

## 受控合并（span-method）

<DemoBlock title="span-method：逐格显式声明 rowspan/colspan">
  <div style="width: 100%">
    <oas-table aria-label="span-method 合并示例" id="table-span" columns='[{"key":"quarter","title":"季度"},{"key":"product","title":"产品"},{"key":"sales","title":"销量","merge":true},{"key":"note","title":"备注"}]' data='[{"id":1,"quarter":"Q1","product":"甲","sales":120,"note":"开门红"},{"id":2,"quarter":"Q1","product":"乙","sales":120,"note":"与上行同值"},{"id":3,"quarter":"Q2","product":"甲","sales":98,"note":""},{"id":4,"quarter":"Q2","product":"乙","sales":98,"note":"与上行同值"}]' row-key="id"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      季度列由 spanMethod 显式声明（Q1 / Q2 各跨 2 行）；销量列走列级 merge 自动同值合并——两机制按列独立并存。
    </p>
  </div>
</DemoBlock>

`span-method` 为 property 函数通道：`(row, column, rowIndex, columnIndex) => [rowspan, colspan] | {rowspan, colspan}`，逐格显式声明合并；返回 `0` 表示本格被覆盖不渲染（覆盖关系由函数声明）。与列级 `merge` 自动合并**按列独立并存**（被显式 span 覆盖而缺格的行会断开该列 merge 的连续分组）；虚拟滚动模式下忽略（与 `merge` 同级的定高限制）。`rowIndex` 按数据行序（0 起，不含 expand 内容行），`columnIndex` 按有效列顺序；函数不可序列化，不参与 attribute / SSR 快照（契约同 `columns.render`）。

## 远程数据与排序 loading

<DemoBlock title="排序触发重新请求（模拟远程）">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-table aria-label="排序远程请求示例" id="table-remote" sort-key="age" sort-order="asc" row-key="id" columns='[{"key":"id","title":"ID","width":"60px"},{"key":"name","title":"姓名","sortable":true},{"key":"age","title":"年龄","sortable":true},{"key":"city","title":"城市"}]'></oas-table>
    <oas-button type="primary" onclick="simulateRemoteReload()">清空排序并重新请求</oas-button>
  </oas-space>
</DemoBlock>

监听 `oas-sort-change` 后置 `loading` 再请求远程分页/排序数据；本 demo 用模拟延时演示「排序 → loading → 重新渲染」的衔接，服务端实际排序由宿主在收到事件后发起请求（表格只负责派发事件与 loading 态）。

## 单元格右键菜单（oas-cell-context）

table 只做一件事：把「用户对某个单元格发起了上下文菜单请求」如实派发出来。菜单本身由宿主用现成组件
组合渲染（`oas-context-menu`，内含 `oas-menu`）或任意自绘浮层；组件**不内置菜单项**——菜单项是业务定制
重灾区，这一组合制与 windowed 取数协议同源。菜单项背后的业务状态、跨组件协作与持久化姿势见[状态管理配方](/guide/state-management)。

### 事件与 payload

`oas-cell-context`（bubbles + composed + cancelable）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `rowKey` | `string \| null` | 行键（`row-key` 口径）；占位行 = null |
| `rowIndex` | `number \| null` | 绝对数据行号（与 `oas-cell-click` 的 `rowIndex`、ARIA `aria-rowindex` 同口径）；占位行 = null |
| `columnIndex` | `number \| null` | 可见列序号（`effectiveColumns()` 口径）；占位行 = null |
| `columnId` | `string \| null` | 列 key；占位行 = null |
| `cell` | `HTMLElement \| null` | 触发所在单元格（占位行为覆盖该行的 spacer 格；键盘触发为焦点单元格） |
| `row` | `object \| null` | 原始行数据对象（windowed / infinite 取自已装载切片）；占位行 = null |
| `anchor` | `{ x, y, width, height }` | 单元格 viewport 矩形（键盘触发时用它定位菜单） |
| `pointer` | `{ x, y } \| null` | 指针坐标；仅鼠标触发（键盘触发 = null） |
| `placeholder` | `boolean` | `windowed` 未装载切片 / 虚拟滚动窗口外留白：该位置没有渲染中的行 |

### 触发面

- **鼠标**：表体右键（委托在滚动容器上，重渲染只换行节点）。组行 / 展开行 / 表头不属于单元格上下文，不派发。
- **键盘**：`Shift+F10` 或 `ContextMenu` 键，焦点须在网格单元格上（`grid-navigation` 的 roving tabindex；
  焦点停在滚动容器时按上一次活动格取）。菜单打开后的方向键漫游、`Enter` 选择、`Esc` 关闭由 `oas-menu` 承担。

### `preventDefault` 归属

- **鼠标触发时 table 不调用 `preventDefault`**：没挂业务菜单的表格保留浏览器原生右键菜单（复制 / 检查不受损）。
- 宿主要接管鼠标菜单：在**自己的** `contextmenu` 监听里 `preventDefault()`（推荐按「本次是否命中数据格」判断，见 recipe）。
- 键盘触发时：宿主在 `oas-cell-context` 上 `preventDefault()`，table 随即抑制该按键的浏览器原生菜单（避免双菜单）；
  未接管则不拦按键默认行为。

### 虚拟化与占位行

- `windowed` / `infinite`：`row` 只含**渲染中的行**（已装载切片里当前窗口可见的行），`rowIndex` 是绝对行号。
- 未装载区域 / 窗口外留白渲染为 spacer 行：右键命中时 `placeholder: true`、`row: null`，宿主应跳过业务菜单
  （或给「正在加载」提示）——demo 里直接 return。
- 焦点管理不越权：table 只派发事件；「焦点进菜单」由 `oas-context-menu` 打开时完成，「Esc 回表格」由宿主在
  `oas-open-change`（`open: false`）里把焦点还给 `detail.cell`（见 recipe 第三段）。

### 配方：`oas-cell-context` + `oas-context-menu`（内含 `oas-menu`）

```html
<oas-table id="orders" grid-navigation row-key="id" columns='[…]' data='[…]'></oas-table>
<oas-context-menu
  id="orders-menu"
  items='[{"label":"查看详情","value":"detail"},{"label":"复制单号","value":"copy"},{"label":"删除该行","value":"delete","danger":true}]'
></oas-context-menu>

<script>
  const table = document.querySelector('#orders')
  const menu = document.querySelector('#orders-menu')
  let last = null

  // ① 协议事件 → 业务菜单定位打开（鼠标用 pointer，键盘用单元格 anchor）
  table.addEventListener('oas-cell-context', (event) => {
    const detail = event.detail
    last = detail
    if (detail.placeholder || !detail.row) return // 占位行没有行数据：不弹业务菜单
    event.preventDefault() // 键盘触发：让 table 抑制浏览器原生菜单（避免双菜单）
    menu.show(detail.pointer?.x ?? detail.anchor.x, detail.pointer?.y ?? detail.anchor.y)
  })

  // ② 鼠标右键：由宿主决定是否接管原生菜单（未命中数据格时保留原生菜单）
  table.addEventListener('contextmenu', (event) => {
    if (!last || last.placeholder || !last.row) return
    event.preventDefault()
    // 关键：菜单的「别处右键即关闭」doc 级监听会看到**这一个**事件（监听在 show() 时注册、
    // 事件仍在冒泡）→ 不 stopPropagation 会刚打开就被关掉。宿主在此拦下冒泡即可。
    event.stopPropagation()
  })

  // ③ 菜单关闭（Esc / 选中 / 点击别处）→ 焦点回单元格
  menu.addEventListener('oas-open-change', (event) => {
    if (!event.detail.open && last?.cell?.isConnected) last.cell.focus({ preventScroll: true })
  })

  // ④ 菜单项动作
  menu.addEventListener('oas-select', (event) => {
    console.log('action', event.detail.value, 'row', last?.row)
  })
</script>
```

> **已知陷阱（源码事实）**：`oas-context-menu` 打开时会挂一个 document 级 `contextmenu` 监听（「别处右键 →
> 关闭本菜单」）。如果宿主在 `oas-cell-context` 里同步 `show()`，**同一个**右键事件仍会在冒泡到 document
> 时命中该监听——菜单刚打开就被关掉。上面 recipe 用 `event.stopPropagation()`（宿主原生监听里）拦下冒泡；
> 若宿主的打开路径拿不到原生事件（例如工具栏按钮触发），改为 `queueMicrotask(() => menu.show(x, y))`
> 同样可以（监听在事件派发结束后才注册）。两者择一即可。
>
> 第二个坑：`oas-context-menu` 的「滚动关闭」（`close-on-scroll`，默认开启）是 **window 级捕获**——
> 页面上任意滚动容器动一下都会关闭菜单（表格自身滚动、页面侧栏自动滚动都算）。单元格菜单通常希望
> 保持打开，推荐 `close-on-scroll="false"`；确实需要「滚动即关闭」时由宿主监听表格滚动容器自行 `close()`。

<DemoBlock title="单元格右键菜单：右键 / Shift+F10 打开业务菜单（oas-context-menu 组合）">
  <div style="width: 100%">
    <oas-table aria-label="单元格右键菜单示例" id="table-context" grid-navigation row-key="name" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄","align":"right"},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"}]'></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 8px 0 0">
      最近一次：<span id="table-context-state">—</span>
    </p>
    <oas-context-menu id="table-context-menu" close-on-scroll="false" items='[{"label":"查看详情","value":"detail"},{"label":"复制姓名","value":"copy"},{"label":"删除该行","value":"delete","danger":true}]'></oas-context-menu>
  </div>
</DemoBlock>

> demo 里 `grid-navigation` 只为让键盘路径可用（`Tab` 进入表格 → 方向键移到目标格 → `Shift+F10`）；
> 鼠标右键不要求开启它。`oas-context-menu` 的 `show(x, y)` 是公开方法，任意坐标可弹（画布 / 画布选区 / 自定义区域同理）。

## 事件

<DemoBlock title="排序与点击事件">
  <div style="width: 100%">
    <oas-table aria-label="排序与点击事件示例" id="table-event" columns='[{"key":"name","title":"姓名","sortable":true},{"key":"age","title":"年龄","sortable":true},{"key":"city","title":"城市"},{"key":"position","title":"职位"}]' data='[{"name":"张三","age":30,"city":"北京","position":"前端工程师"},{"name":"李四","age":25,"city":"上海","position":"产品经理"},{"name":"王五","age":35,"city":"深圳","position":"后端工程师"},{"name":"赵六","age":28,"city":"杭州","position":"UI 设计师"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      排序：<span id="table-sort">无</span> · 点击行：<span id="table-row">—</span>
    </p>
  </div>
</DemoBlock>

<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import '@oas-ui/ui/data/table/auto-height'
import { filterRows, formulaColumn, pivotTable } from '@oas-ui/ui/data/table/advanced'
import { setConditionalFormat } from '@oas-ui/ui/data/table/format'
import { pivotMatrix } from '@oas-ui/ui/data/table/pivot'
import { createFormatter } from '@oas-ui/ui/data/table/value-format'
import { applyQuery, createQueryState } from '@oas-ui/ui/data/table/query'
import { applyViewState, captureViewState, loadViewState, saveViewState } from '@oas-ui/ui/data/table/view'
import { addRangeSelection, applyRangePaste, copyRange, cutRange, enableRangeSelection, fillRange, setRangeSelection } from '@oas-ui/ui/data/table/range'
import { disableHistory, enableHistory, redo, undo } from '@oas-ui/ui/data/table/history'
import { createMasterDetail } from '@oas-ui/ui/data/table/detail'
import { computeRowModel } from '@oas-ui/ui/data/table/model'
import '@oas-ui/ui/data/table/structural-render'

// 结构级渲染 demo：注册型 L3 已在上方 import 激活；给 #table-structural 挂四槽 hooks
const STRUCTURAL_STATUS_COLOR = {
  ok: 'var(--oas-color-success)',
  pending: 'var(--oas-color-warning)',
  off: 'var(--oas-color-text-tertiary)',
}
onMounted(() => {
  const t = document.getElementById('table-structural')
  if (!t) return
  // 数据走 attribute（pre-upgrade 安全）；structuralRenderers 是 property 通道，
  // whenDefined 守卫防「未升级元素 expando 遮蔽」（prop-write-timing 纪律）
  t.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'name', title: '任务' },
      { key: 'owner', title: '负责人' },
      { key: 'status', title: '状态' },
    ]),
  )
  t.setAttribute(
    'data',
    JSON.stringify([
      { name: '发布准备', owner: '张三', status: 'ok' },
      { name: '评审排队', owner: '李四', status: 'pending' },
      { name: '已归档', owner: '王五', status: 'off' },
      { name: '回归通过', owner: '赵六', status: 'ok' },
    ]),
  )
  void customElements.whenDefined('oas-table').then(() => {
    t.structuralRenderers = {
      bodyCell({ el: td, column, row }) {
        if (column.key !== 'status') return
        const dot = document.createElement('i')
        dot.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${STRUCTURAL_STATUS_COLOR[row.status] ?? 'currentColor'}`
        td.prepend(dot)
      },
      headerCell({ el: th }) {
        const hint = document.createElement('span')
        hint.textContent = ' ⇅'
        hint.style.opacity = '0.45'
        th.append(hint)
      },
      bodyRow({ el: tr }) {
        tr.addEventListener('click', () => {
          const cell = tr.querySelector('td')
          if (!cell) return
          const old = cell.querySelector('.row-badge')
          if (old) {
            old.remove()
            return
          }
          const badge = document.createElement('oas-tag')
          badge.className = 'row-badge'
          badge.setAttribute('size', 'small')
          badge.textContent = '✓'
          cell.prepend(badge)
        })
      },
    }
  })
})

// ctx api 查询 demo：bodyCell 接管 probe 列为「查该行状态」按钮——点击时经 ctx.api
// 实时查询该行选中/编辑态（勾选走局部补丁不重跑钩子，烘焙态会过期；api 读取永远新鲜）
onMounted(() => {
  const t = document.getElementById('table-structural-api')
  const fb = document.getElementById('table-structural-api-feedback')
  if (!t) return
  t.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'name', title: '任务', editable: true },
      { key: 'owner', title: '负责人' },
      { key: 'probe', title: '行状态' },
    ]),
  )
  t.setAttribute(
    'data',
    JSON.stringify([
      { id: 't1', name: '发布准备', owner: '张三' },
      { id: 't2', name: '评审排队', owner: '李四' },
      { id: 't3', name: '回归验证', owner: '王五' },
    ]),
  )
  void customElements.whenDefined('oas-table').then(() => {
    t.structuralRenderers = {
      bodyCell({ el: td, row, column, api }) {
        if (column.key !== 'probe') return
        td.textContent = ''
        const btn = document.createElement('oas-button')
        btn.setAttribute('size', 'small')
        btn.textContent = '查该行状态'
        // 查询结果渲染在按钮旁的独立容器（按钮保持可复点——api 每次点击实时重查）
        const result = document.createElement('span')
        result.className = 'probe-result'
        btn.addEventListener('click', () => {
          const key = String(row.id)
          const picked = api.isSelected(key) // selected 属性实时判定
          const editing = api.isEditing(key) // 编辑 DOM 标记实时判定
          result.textContent = ''
          const tag = document.createElement('oas-tag')
          tag.setAttribute('type', picked ? 'success' : 'default')
          tag.textContent = picked ? '已选' : '未选'
          result.append(tag, document.createTextNode(' '))
          const editTag = document.createElement('oas-tag')
          editTag.setAttribute('type', editing ? 'warning' : 'default')
          editTag.textContent = editing ? '编辑中' : '未编辑'
          result.append(editTag)
          if (fb) fb.textContent = `行 ${key}：选中=${picked ? '是' : '否'} · 编辑中=${editing ? '是' : '否'}`
        })
        td.append(btn, result)
      },
    }
  })
})

// validate demo：金额列提交前校验（property 通道函数）——失败保持编辑态 + 行内消息 + 事件反馈
onMounted(() => {
  const t = document.getElementById('table-edit-validate')
  const fb = document.getElementById('table-edit-validate-feedback')
  if (!t) return
  t.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'item', title: '项目', editable: true },
      { key: 'amount', title: '金额', editable: true },
    ]),
  )
  t.setAttribute(
    'data',
    JSON.stringify([
      { item: '云服务续费', amount: 1200 },
      { item: '域名续费', amount: 80 },
    ]),
  )
  void customElements.whenDefined('oas-table').then(() => {
    t.columns = [
      { key: 'item', title: '项目', editable: true },
      {
        key: 'amount',
        title: '金额',
        editable: true,
        validate: (v) => (Number(v) > 0 ? '' : '金额必须为正数'),
      },
    ]
    t.addEventListener('oas-edit-invalid', (e) => {
      const d = e.detail
      if (fb) fb.textContent = `${d.column} = ${d.value}（${d.message ?? '非法值'}）`
    })
    t.addEventListener('oas-edit', () => {
      if (fb) fb.textContent = '—'
    })
  })
})

onMounted(() => {
  // windowed × 树形懒装载 demo：模拟宿主的「全量组织树」与回填逻辑
  const t = document.getElementById('table-wintree')
  const fb = document.getElementById('table-wintree-feedback')
  if (!t) return
  t.setAttribute('columns', JSON.stringify([{ key: 'name', title: '组织' }]))
  const fullTree = {
    研发部: { name: '研发部', depth: 0, hasChildren: true, children: ['平台组', '应用组'] },
    平台组: { name: '平台组', depth: 1, hasChildren: true, children: ['基础架构', '中间件'] },
    应用组: { name: '应用组', depth: 1 },
    基础架构: { name: '基础架构', depth: 2 },
    中间件: { name: '中间件', depth: 2 },
    市场部: { name: '市场部', depth: 0, hasChildren: true, children: ['品牌组'] },
    品牌组: { name: '品牌组', depth: 1 },
    运营部: { name: '运营部', depth: 0 },
  }
  const expandedSet = new Set()
  // 展开态拍平行（DFS 序）：expanded 集合决定子孙是否在列
  const flatSlice = () => {
    const out = []
    const roots = ['研发部', '市场部', '运营部']
    const walk = (name) => {
      const n = fullTree[name]
      out.push({ name: n.name, depth: n.depth, ...(n.hasChildren ? { hasChildren: true } : {}) })
      if (n.children && expandedSet.has(name)) for (const c of n.children) walk(c)
    }
    for (const r of roots) walk(r)
    return out
  }
  const refeed = () => {
    const slice = flatSlice()
    t.setAttribute('data', JSON.stringify(slice))
    t.setAttribute('total', String(slice.length))
    t.setAttribute('expanded', [...expandedSet].join(','))
    if (fb) fb.textContent = `展开 ${expandedSet.size ? [...expandedSet].join('、') : '（无）'} · total ${slice.length}`
  }
  void customElements.whenDefined('oas-table').then(() => {
    refeed()
    t.addEventListener('oas-expand', (e) => {
      const d = e.detail
      if (d.expanded) expandedSet.add(d.key)
      else expandedSet.delete(d.key)
      refeed() // 宿主回填
      if (!d.expanded) t.scrollToRow(d.key) // 仅收起锚定（展开不扰动视口）
    })
  })
})

// 列级 sorter demo：sorter 是函数，走 columns property 通道（attribute JSON 带不了）
onMounted(() => {
  const t = document.getElementById('table-sorter')
  if (!t) return
  const rows = [
    { id: 1, name: '柏', level: 'P2' },
    { id: 2, name: '陈一鸣', level: 'P0' },
    { id: 3, name: '李', level: 'P1' },
    { id: 4, name: '王小鹏', level: 'P3' },
    { id: 5, name: '赵钱孙', level: 'P1' },
  ]
  void customElements.whenDefined('oas-table').then(() => {
    t.setAttribute('columns', JSON.stringify([{ key: 'name', title: '姓名', sortable: true }, { key: 'level', title: '等级', sortable: true }]))
    t.setAttribute('data', JSON.stringify(rows))
    // 姓名列按字符长度序（内建码点序对中文不构成拼音语义）；等级列按业务优先级 P0 > P1 > P2 > P3
    t.columns = [
      {
        key: 'name',
        title: '姓名',
        sortable: true,
        sorter: (a, b) => String(a.name).length - String(b.name).length,
      },
      {
        key: 'level',
        title: '等级',
        sortable: true,
        sorter: (a, b) => Number(String(a.level).slice(1)) - Number(String(b.level).slice(1)),
      },
    ]
  })
})

// 树形懒加载 demo（client × hasChildren）：宿主监听 oas-expand（detail.lazy）按需取数回填
onMounted(() => {
  const t = document.getElementById('table-tree-lazy')
  const fb = document.getElementById('table-tree-lazy-feedback')
  if (!t) return
  // 模拟服务端的懒加载子节点池：仅展开时按需取（键 = 行 key）
  const childrenPool = {
    rd: [
      { key: 'rd-1', name: '前端组', city: '北京' },
      { key: 'rd-2', name: '后端组', city: '深圳' },
    ],
    pd: [
      { key: 'pd-1', name: '设计组', city: '杭州' },
      { key: 'pd-2', name: '用研组', city: '上海' },
    ],
  }
  let rows = [
    { key: 'rd', name: '研发部', city: '—', hasChildren: true },
    { key: 'pd', name: '产品部', city: '—', hasChildren: true },
    { key: 'op', name: '运营部', city: '广州' },
  ]
  const log = (msg) => {
    if (fb) fb.textContent = msg
  }
  void customElements.whenDefined('oas-table').then(() => {
    t.setAttribute('columns', JSON.stringify([{ key: 'name', title: '组织' }, { key: 'city', title: '城市' }]))
    t.setAttribute('data', JSON.stringify(rows))
    t.addEventListener('oas-expand', (e) => {
      const d = e.detail
      if (!d.expanded || !d.lazy) return // 仅懒加载展开需要取数
      log(`展开「${d.key}」→ 模拟请求子节点…`)
      // 模拟异步取数后回填 children（挂回数据行 + 重喂 data 属性）
      setTimeout(() => {
        const row = rows.find((r) => r.key === d.key)
        if (!row) return
        row.children = childrenPool[d.key] ?? []
        delete row.hasChildren
        t.setAttribute('data', JSON.stringify(rows))
        log(`「${d.key}」子节点已回填（${row.children.length} 行）`)
      }, 600)
    })
  })
})

// 声明式校验 rules demo：编码列提交拦截（required）+ 备注列即时校验（change 触发 maxLength）
onMounted(() => {
  const t = document.getElementById('table-edit-rules')
  const fb = document.getElementById('table-edit-rules-feedback')
  if (!t) return
  void customElements.whenDefined('oas-table').then(() => {
    t.setAttribute('columns', JSON.stringify([{ key: 'item', title: '项目' }]))
    t.setAttribute(
      'data',
      JSON.stringify([
        { item: '云服务续费', code: 'C001', note: '年度' },
        { item: '域名续费', code: 'D002', note: '多域名' },
      ]),
    )
    t.columns = [
      { key: 'item', title: '项目' },
      {
        key: 'code',
        title: '编码',
        editable: true,
        rules: [{ required: true, message: '编码必填' }, { pattern: '^[A-Z]\\d{3}$', message: '格式：大写字母 + 3 位数字' }],
      },
      {
        key: 'note',
        title: '备注',
        editable: true,
        rules: [{ maxLength: 3, message: '备注至多 3 字', trigger: 'change' }],
      },
    ]
    t.addEventListener('oas-edit-invalid', (e) => {
      const d = e.detail
      if (fb) fb.textContent = `拦截：${d.column} = "${d.value}"（${d.message ?? '非法值'}）`
    })
    t.addEventListener('oas-edit', () => {
      if (fb) fb.textContent = '—'
    })
  })
})

// 服务端分组 live demo：mock 宿主按 detail.groupBy 回填混合行（组行 + 组内数据行，
// 顺序 = 服务端权威）。静态标签升级瞬间的 init 请求早于本脚本（监听未就绪会丢）——
// 与 createServerSource helper 同款「首屏兜底」：接线后手动补一次首轮回填。
onMounted(() => {
  const t = document.getElementById('table-server-group-live')
  if (!t) return
  const mixedRows = [
    { kind: 'group', groupKey: '研发', groupLabel: '研发部', groupCount: 3, aggregates: { amount: 128 } },
    { key: 'a1', name: '张三', amount: 52, dept: '研发' },
    { key: 'a2', name: '李四', amount: 47, dept: '研发' },
    { key: 'a3', name: '王五', amount: 29, dept: '研发' },
    { kind: 'group', groupKey: '销售', groupLabel: '销售部', groupCount: 2, aggregates: { amount: 85 } },
    { key: 'b1', name: '赵六', amount: 50, dept: '销售' },
    { key: 'b2', name: '钱七', amount: 35, dept: '销售' },
  ]
  // 异步回填（不在派发同步栈内写属性——与真实 fetch 时序对齐，避免渲染管线重入）
  const fill = () => setTimeout(() => t.setAttribute('data', JSON.stringify(mixedRows)), 0)
  t.addEventListener('oas-rows-request', fill)
  fill() // 首屏兜底
})

// audit demo：编辑提交 → 审计记录器查询旧值→新值回显
onMounted(() => {
  const t = document.getElementById('table-audit')
  const fb = document.getElementById('table-audit-feedback')
  if (!t) return
  t.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'item', title: '项目', editable: true },
      { key: 'amount', title: '金额', editable: true },
    ]),
  )
  t.setAttribute(
    'data',
    JSON.stringify([
      { item: '云服务续费', amount: 1200 },
      { item: '域名续费', amount: 80 },
    ]),
  )
  void customElements.whenDefined('oas-table').then(async () => {
    const { createAuditLog } = await import('@oas-ui/ui/data/table/audit')
    const audit = createAuditLog(t)
    t.addEventListener('oas-edit', (e) => {
      const d = e.detail
      const h = audit.getCellHistory(d.key, d.column)
      const last = h[h.length - 1]
      if (fb && last) fb.textContent = `${d.column} 共 ${h.length} 次修改 · 最近 ${last.oldValue} → ${last.value}`
    })
  })
})

// column-virtual demo：60 列指标 × 40 行（数据量大走客户端注入，SSR 输出空表壳）
onMounted(() => {
  const cols = [{ key: 'name', title: '姓名', fixed: 'left', width: '100px' }]
  const cvRows = Array.from({ length: 40 }, (_, r) => ({ name: `员工${r + 1}`, level: `P${(r % 9) + 1}` }))
  for (let i = 1; i <= 60; i++) {
    cols.push({ key: `c${i}`, title: `指标${i}`, width: '110px' })
    cvRows.forEach((row, r) => (row[`c${i}`] = `${i}-${r}`))
  }
  cols.push({ key: 'level', title: '评级', fixed: 'right', width: '80px' })
  const el = document.querySelector('#table-col-virtual')
  if (el) {
    el.setAttribute('columns', JSON.stringify(cols))
    el.setAttribute('data', JSON.stringify(cvRows))
  }
})

// 通用演示数据集（12 条）
const MOCK = [
  ['张三', 30, '北京', 'zhangsan@example.com', '前端工程师'],
  ['李四', 25, '上海', 'lisi@example.com', '产品经理'],
  ['王五', 35, '深圳', 'wangwu@example.com', '后端工程师'],
  ['赵六', 28, '杭州', 'zhaoliu@example.com', 'UI 设计师'],
  ['孙七', 32, '广州', 'sunqi@example.com', '测试工程师'],
  ['周八', 27, '成都', 'zhouba@example.com', '运营专员'],
  ['吴九', 41, '武汉', 'wujiu@example.com', '技术总监'],
  ['郑十', 24, '南京', 'zhengshi@example.com', '实习生'],
  ['冯十一', 38, '西安', 'fengshiyi@example.com', '架构师'],
  ['陈十二', 29, '苏州', 'chenshier@example.com', '数据分析师'],
  ['褚十三', 33, '天津', 'chushisan@example.com', '项目经理'],
  ['卫十四', 26, '重庆', 'weishisi@example.com', '运维工程师'],
]
const TABLE_ROWS = MOCK.map(([name, age, city, email, position], i) => ({
  id: i + 1,
  name,
  age,
  city,
  email,
  position,
}))

onMounted(() => {
  // 单元格模板 demo：模板内容经 property 通道注入（JS 构造 HTMLTemplateElement）——
  // 不经过 md/Vue 编译管线（管线对 <template> 子内容的处理在 dev 与生产构建间不一致，会吃空模板）。
  // 注意等组件注册完成再赋值：页面 onMounted 早于主题注册组件（父子 onMounted 顺序），
  // 升级前赋 property 会变成 expando 遮蔽类访问器
  const nameTpl = document.createElement('template')
  nameTpl.innerHTML = `<span style="background:#eef2ff;color:#4f46e5;border-radius:4px;padding:1px 6px;font-size:12px">{{row.name}}</span>`
  const priceTpl = document.createElement('template')
  priceTpl.innerHTML = `<b style="color: var(--oas-color-danger)">¥ {{row.price}}</b>`
  customElements.whenDefined('oas-table').then(() => {
    const tplTable = document.getElementById('cell-tpl-table')
    if (tplTable) {
      tplTable.columns = [
        { key: 'name', title: '姓名', cellTemplate: nameTpl },
        { key: 'price', title: '价格', cellTemplate: priceTpl },
        { key: 'city', title: '城市' },
      ]
    }
  })
  // 排序与点击事件 demo
  const table = document.querySelector('#table-event')
  table?.addEventListener('oas-sort-change', (e) => {
    const { key, order } = e.detail
    document.querySelector('#table-sort').textContent = order ? `${key} ${order}` : '无'
  })
  table?.addEventListener('oas-row-click', (e) => {
    document.querySelector('#table-row').textContent = e.detail.row.name ?? e.detail.key
  })

  // 行单选 demo：oas-check 反馈（单选档 detail.keys 至多一个值）
  const radioTable = document.querySelector('#table-radio')
  radioTable?.addEventListener('oas-check', (e) => {
    const keys = e.detail.keys
    const el = document.querySelector('#table-radio-selected')
    if (el) el.textContent = keys.length ? keys.join('、') : '无'
  })

  // 空态插槽 demo：点击新增一条数据（空态被数据行替换，可见反馈）
  window.tableEmptySlotAdd = () => {
    document.querySelector('#table-empty-slot')?.setAttribute('data', JSON.stringify([{ name: '新成员', age: 28 }]))
  }

  // property 函数通道（row-class / span-method）：等组件注册完成再赋值——
  // 升级前赋 property 会变成 expando 遮蔽类访问器（与上方 cellTemplate demo 同因）
  customElements.whenDefined('oas-table').then(() => {
    const rowClassTable = document.querySelector('#table-row-class')
    if (rowClassTable) {
      rowClassTable.rowClass = (row) =>
        row.status === '停用' ? 'row-disabled' : row.status === '超标' ? 'row-warn' : ''
    }
    const spanTable = document.querySelector('#table-span')
    if (spanTable) {
      spanTable.spanMethod = (_row, _column, rowIndex, columnIndex) => {
        if (columnIndex !== 0) return undefined
        return rowIndex === 0 || rowIndex === 2 ? [2, 1] : [0, 0]
      }
    }
  })

  // 大数据量虚拟滚动 demo：1 万行
  const virtual = document.querySelector('#table-virtual')
  if (virtual) {
    const cities = ['北京', '上海', '深圳', '杭州', '广州']
    const positions = ['前端工程师', '后端工程师', '产品经理', '测试工程师', '运营专员']
    const rows = Array.from({ length: 10000 }, (_, i) => ({
      id: i + 1,
      name: `用户 ${i + 1}`,
      age: 20 + (i % 30),
      city: cities[i % cities.length],
      email: `user${i + 1}@example.com`,
      position: positions[i % positions.length],
    }))
    virtual.setAttribute('data', JSON.stringify(rows))
  }

  // 分批渲染（时间切片）demo：400 行，首帧 100 行，其余逐帧追加
  const chunk = document.querySelector('#table-chunk')
  if (chunk) {
    const chunkCities = ['北京', '上海', '深圳', '杭州', '广州']
    const rows = Array.from({ length: 400 }, (_, i) => ({
      id: i + 1,
      name: `用户 ${i + 1}`,
      age: 20 + (i % 30),
      city: chunkCities[i % chunkCities.length],
      email: `user${i + 1}@example.com`,
    }))
    chunk.setAttribute('data', JSON.stringify(rows))
  }

  // 分页联动 demo：按每页 5 条切片写入 data
  const pager = document.querySelector('#table-pager')
  const paged = document.querySelector('#table-paged')
  const pageSize = 5
  const renderPage = (page) => {
    const start = (page - 1) * pageSize
    paged?.setAttribute('data', JSON.stringify(TABLE_ROWS.slice(start, start + pageSize)))
  }
  pager?.addEventListener('oas-change', (e) => renderPage(e.detail.page))
  renderPage(1)

  // 加载态 demo：模拟加载 2 秒
  window.simulateTableLoading = () => {
    const table = document.querySelector('#table-loading')
    table?.setAttribute('loading', '')
    setTimeout(() => table?.removeAttribute('loading'), 2000)
  }

  // 行内编辑 demo：编辑反馈
  // （docs 页走全量入口 @oas-ui/ui，编辑能力已显式内含；默认入口 data/table 消费者
  //   需显式 `import '@oas-ui/ui/data/table/edit'` 后编辑能力才会启用，否则表格静默不可编辑）
  const editTable = document.querySelector('#table-edit')
  editTable?.addEventListener('oas-edit', (e) => {
    const { key, column, value } = e.detail
    const el = document.querySelector('#table-edit-feedback')
    if (el) el.textContent = `${key} 的「${column}」→ ${value}`
  })
  editTable?.addEventListener('oas-edit-cancel', () => {
    const el = document.querySelector('#table-edit-feedback')
    if (el) el.textContent = '已取消'
  })

  // 受控编辑 demo：宿主监听 oas-edit 回写 data（组件不自动更新）
  const ctlTable = document.querySelector('#table-edit-controlled')
  ctlTable?.addEventListener('oas-edit', (e) => {
    const { key, column, value } = e.detail
    const rows = JSON.parse(ctlTable.getAttribute('data'))
    const row = rows.find((r) => r.name === key)
    if (row) row[column] = value
    ctlTable.setAttribute('data', JSON.stringify(rows))
  })

  // 列设置：拖拽重排 / 调宽反馈
  document.querySelector('#table-col-setting')?.addEventListener('oas-column-order', (e) => {
    document.querySelector('#table-col-order').textContent = e.detail.keys.join(' → ')
  })
  document.querySelector('#table-col-setting')?.addEventListener('oas-column-resize', (e) => {
    document.querySelector('#table-col-width').textContent = `${e.detail.key} = ${e.detail.width}px`
  })

  // 列显隐：勾选框 → 写回 column-keys
  const hiddenTable = document.querySelector('#table-col-hidden')
  const colToggles = [...document.querySelectorAll('.col-toggle')]
  const renderColUi = () => {
    const checked = colToggles.filter((el) => el.checked).map((el) => el.dataset.key)
    hiddenTable?.setAttribute('column-keys', JSON.stringify(checked))
  }
  colToggles.forEach((el) => el.addEventListener('change', renderColUi))

  // 内置分页：当前页反馈（初始数据 12 条，page-size 5）
  const builtInPager = document.querySelector('#table-builtin-pager')
  builtInPager?.setAttribute('data', JSON.stringify(TABLE_ROWS))
  builtInPager?.addEventListener('oas-page-change', (e) => {
    document.querySelector('#table-pager-page').textContent = e.detail.page
  })

  // 外部数据分页（total）：data 只放当前页切片，翻页由宿主换数据（模拟服务端）
  const totalTable = document.querySelector('#table-total')
  const TOTAL_ROWS = 47
  const loadTotalPage = (page, size = 5) => {
    const start = (page - 1) * size
    const rows = Array.from({ length: Math.max(0, Math.min(size, TOTAL_ROWS - start)) }, (_, i) => ({
      id: start + i + 1,
      name: `员工${start + i + 1}`,
      age: 22 + ((start + i) % 20),
    }))
    totalTable?.setAttribute('data', JSON.stringify(rows))
    const pageEl = document.querySelector('#table-total-page')
    const rowsEl = document.querySelector('#table-total-rows')
    if (pageEl) pageEl.textContent = String(page)
    if (rowsEl) rowsEl.textContent = String(rows.length)
  }
  totalTable?.addEventListener('oas-page-change', (e) => loadTotalPage(e.detail.page, e.detail.pageSize))
  loadTotalPage(1)

  // 列过滤：当前过滤值反馈（含初始预置值渲染 + 清空按钮）
  const filterTable = document.querySelector('#table-filter')
  const renderFilterFeedback = () => {
    let vals = []
    try {
      const raw = filterTable?.getAttribute('filter-values')
      vals = raw ? Object.values(JSON.parse(raw)) : []
    } catch {}
    document.querySelector('#table-filter-values').textContent = vals.length ? vals.join('、') : '无'
  }
  filterTable?.addEventListener('oas-filter-change', renderFilterFeedback)
  window.clearTableFilter = () => {
    filterTable?.removeAttribute('filter-values')
    renderFilterFeedback()
  }
  renderFilterFeedback()

  // 远程数据 + 排序 loading demo：排序触发置 loading，模拟延时后清空排序+回填数据
  const remote = document.querySelector('#table-remote')
  const renderRemote = () => {
    remote?.setAttribute('data', JSON.stringify(TABLE_ROWS))
  }
  const simulateRemoteReload = () => {
    remote?.removeAttribute('sort-key')
    remote?.removeAttribute('sort-order')
    remote?.setAttribute('loading', '')
    setTimeout(() => {
      remote?.removeAttribute('loading')
      renderRemote()
    }, 800)
  }
  window.simulateRemoteReload = simulateRemoteReload
  remote?.addEventListener('oas-sort-change', () => {
    remote?.setAttribute('loading', '')
    setTimeout(() => {
      remote?.removeAttribute('loading')
      renderRemote()
    }, 800)
  })
  renderRemote()

  // 表头显隐 demo：show-header 属性切换
  const showHeaderTable = document.querySelector('#table-show-header')
  const showHeaderBtn = document.querySelector('#table-show-header-toggle')
  showHeaderBtn?.addEventListener('click', () => {
    const hidden = showHeaderTable?.getAttribute('show-header') === 'false'
    if (hidden) {
      showHeaderTable?.setAttribute('show-header', 'true')
      showHeaderBtn.textContent = '隐藏表头'
    } else {
      showHeaderTable?.setAttribute('show-header', 'false')
      showHeaderBtn.textContent = '显示表头'
    }
  })

  // P2 批 demo：限高滚动数据（12 条）+ rowExpandable 谓词 + 过滤图标插槽 + 单元格/双击事件反馈
  const maxHeightTable = document.querySelector('#table-max-height')
  if (maxHeightTable) {
    const mhRows = TABLE_ROWS.slice(0, 12).map((r) => ({ name: r.name, age: r.age, city: r.city }))
    maxHeightTable.setAttribute('data', JSON.stringify(mhRows))
  }
  customElements.whenDefined('oas-table').then(() => {
    const expandableTable = document.querySelector('#table-row-expandable')
    if (expandableTable) {
      expandableTable.rowExpandable = (row) => row.key !== 'c'
    }
  })
  const filterIconTable = document.querySelector('#table-filter-icon')
  if (filterIconTable) {
    const tpl = document.createElement('template')
    tpl.innerHTML = '<oas-icon name="search" style="font-size: 12px"></oas-icon>'
    tpl.setAttribute('slot', 'filter-icon')
    filterIconTable.appendChild(tpl)
  }
  const cellEventTable = document.querySelector('#table-cell-events')
  cellEventTable?.addEventListener('oas-cell-click', (e) => {
    const { column, value } = e.detail
    const el = document.querySelector('#table-cell-feedback')
    if (el) el.textContent = `${column} = ${value}`
  })
  cellEventTable?.addEventListener('oas-row-dblclick', (e) => {
    const el = document.querySelector('#table-dbl-feedback')
    if (el) el.textContent = e.detail.row.name ?? e.detail.rowIndex
  })

  // D 类能力 demo：导出（CSV / Excel）事件反馈
  const exportTable = document.querySelector('#table-export')
  exportTable?.addEventListener('oas-export', (e) => {
    const { format, fileName, rowCount } = e.detail
    const el = document.querySelector('#table-export-feedback')
    if (el) el.textContent = `${fileName} · ${format.toUpperCase()} · ${rowCount} rows`
  })

  // 数据导入 demo（table/import helper）：文件选择 + 粘贴板两个入口，导入后写入表格并回显统计
  {
    const importTable = document.querySelector('#table-import-demo')
    const feedback = document.querySelector('#table-import-feedback')
    if (importTable && feedback) {
      // async + whenDefined 守卫：事件回调里 apply 时组件必已升级，但静态扫描按「具名函数可被同步调用」
      // 保守判红——按 prop-write-timing 明示豁免口径（async 体内 await whenDefined 后的写入不报）显式守卫
      const apply = async (r, source) => {
        await customElements.whenDefined('oas-table')
        importTable.columns = r.columns.map((key) => ({ key, title: key }))
        importTable.data = r.records
        const skipped = r.skippedRows + r.skippedCells
        const delim = r.delimiter === '\t' ? 'TAB' : r.delimiter
        feedback.textContent =
          `从${source}导入了 ${r.rowCount} 行 ${r.columns.length} 列（分隔符 ${delim}` +
          (skipped > 0 ? `；跳过空行 ${r.skippedRows}、补齐/截断 ${r.skippedCells} 格）` : '）')
      }
      document.querySelector('#table-import-file')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        const { importTableFile } = await import('@oas-ui/ui/data/table/import')
        apply(await importTableFile(file), '文件')
      })
      document.querySelector('#table-import-paste')?.addEventListener('click', async () => {
        try {
          const text = await navigator.clipboard.readText()
          if (!text) {
            feedback.textContent = '粘贴板为空或不可读——请先复制一段 TSV/CSV 文本'
            return
          }
          const { importTableText } = await import('@oas-ui/ui/data/table/import')
          apply(importTableText(text), '粘贴板')
        } catch {
          feedback.textContent = '粘贴板不可读（浏览器权限限制）——请改用文件选择入口'
        }
      })
    }
  }

  // 网格导航 demo：单元格点击反馈（键盘漫游看单元格焦点环）
  const gridNavTable = document.querySelector('#table-grid-nav')
  gridNavTable?.addEventListener('oas-cell-click', (e) => {
    const el = document.querySelector('#table-grid-nav-feedback')
    if (el) el.textContent = `${e.detail.row.name} · ${e.detail.column}`
  })

  // 行拖拽 demo：宿主受控重排（组件只派发 oas-row-reorder，不改 data）
  const rowDragTable = document.querySelector('#table-row-drag')
  rowDragTable?.addEventListener('oas-row-reorder', (e) => {
    const { from, to } = e.detail
    const rows = JSON.parse(rowDragTable.getAttribute('data') ?? '[]')
    const [moved] = rows.splice(from, 1)
    rows.splice(to, 0, moved)
    rowDragTable.setAttribute('data', JSON.stringify(rows))
    const el = document.querySelector('#table-row-drag-feedback')
    if (el) el.textContent = `${from} → ${to}`
  })

  // advanced 入口 demo：公式列 + 查询过滤 + 透视（等自定义元素升级后再赋 property）
  customElements.whenDefined('oas-table').then(() => {
    const advancedSource = document.querySelector('#table-advanced-source')
    const advancedPivot = document.querySelector('#table-advanced-pivot')
    const advancedStatus = document.querySelector('#table-advanced-status')
    const advancedSales = [
      { region: '华东', product: 'A', amount: 120, qty: 3 },
      { region: '华东', product: 'B', amount: 80, qty: 2 },
      { region: '华南', product: 'A', amount: 150, qty: 1 },
      { region: '华南', product: 'B', amount: 60, qty: 4 },
      { region: '华北', product: 'A', amount: 90, qty: 2 },
      { region: '华北', product: 'B', amount: 110, qty: 3 },
    ]
    if (advancedSource) {
      advancedSource.columns = [
        { key: 'region', title: '区域' },
        { key: 'product', title: '产品' },
        { key: 'amount', title: '单价', align: 'right', type: 'number' },
        { key: 'qty', title: '数量', align: 'right', type: 'number' },
        formulaColumn({
          key: 'total',
          title: '金额',
          expression: 'amount * qty',
          align: 'right',
          format: (value) => `¥${value}`,
        }),
      ]
      advancedSource.data = advancedSales
      let advancedFiltered = false
      document.querySelector('#table-advanced-filter')?.addEventListener('click', () => {
        advancedFiltered = !advancedFiltered
        const rows = advancedFiltered
          ? filterRows(advancedSales, { field: 'amount', op: 'gte', value: 100 })
          : advancedSales
        advancedSource.data = rows
        document.querySelector('#table-advanced-filter')?.setAttribute('aria-pressed', String(advancedFiltered))
        if (advancedStatus) {
          advancedStatus.textContent = advancedFiltered ? `金额 ≥ 100：${rows.length} 行` : `全部 ${rows.length} 行`
        }
      })
    }
    if (advancedPivot) {
      const result = pivotTable({
        rows: advancedSales,
        rowField: 'region',
        columnField: 'product',
        valueField: 'qty',
        rowLabel: '区域',
        totalLabel: '合计',
      })
      advancedPivot.columns = result.columns
      advancedPivot.data = result.data
    }
  })

  // Pro：条件格式 + 视图状态
  const proTable = document.querySelector('#table-pro')
  const proStatus = document.querySelector('#table-pro-status')
  const proPanel = document.querySelector('#table-pro-detail')
  const proViewAdapter = {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  }
  let proSaved = null
  let proDetail = null
  if (proTable) {
    customElements.whenDefined('oas-table').then(() => {
      proSaved = captureViewState(proTable)
      enableRangeSelection(proTable)
      enableHistory(proTable)
      if (proPanel) {
        proDetail = createMasterDetail(proTable, {
          panel: proPanel,
          label: '行详情',
          emptyText: '点击任意行查看详情；Ctrl/Cmd+C 复制选区',
          render: (detail) => `${detail.row.name} · ${detail.row.team} · 金额 ${detail.row.amount}`,
        })
      }
    })
    proTable.addEventListener('oas-range-change', (event) => {
      const detail = event.detail
      if (!proStatus) return
      if (!detail) {
        proStatus.textContent = '已清空选区'
        return
      }
      const rows = detail.end.row - detail.start.row + 1
      proStatus.textContent = `已选 ${rows} 行 · ${detail.start.col} → ${detail.end.col}`
    })
    proTable.addEventListener('oas-range-paste', (event) => {
      if (proStatus) proStatus.textContent = `粘贴事件：${event.detail.rows.length} 行（由宿主写回数据）`
    })
  }
  document.querySelector('#table-pro-format')?.addEventListener('click', () => {
    if (!proTable) return
    setConditionalFormat(proTable, [
      { field: 'amount', op: 'gte', value: 100, style: { color: '#b91c1c', backgroundColor: '#fef2f2', className: 'is-high' } },
    ])
  })
  document.querySelector('#table-pro-reset')?.addEventListener('click', () => {
    if (!proTable) return
    if (proSaved) applyViewState(proTable, proSaved)
    setConditionalFormat(proTable, [])
  })
  document.querySelector('#table-pro-range')?.addEventListener('click', () => {
    if (!proTable) return
    setRangeSelection(proTable, { row: 0, col: 'name' }, { row: 1, col: 'team' })
  })
  document.querySelector('#table-pro-multi')?.addEventListener('click', () => {
    if (!proTable) return
    setRangeSelection(proTable, { row: 0, col: 'name' })
    addRangeSelection(proTable, { row: 2, col: 'team' })
    if (proStatus) proStatus.textContent = '已追加两个选区：Alpha 名称 + Gamma 团队'
  })
  document.querySelector('#table-pro-cut')?.addEventListener('click', async () => {
    if (!proTable) return
    const text = await cutRange(proTable)
    if (proStatus) proStatus.textContent = text ? `已剪切：${text.replaceAll('\n', ' / ')}` : '先选择区域'
  })
  document.querySelector('#table-pro-paste')?.addEventListener('click', () => {
    if (!proTable) return
    setRangeSelection(proTable, { row: 0, col: 'name' }, { row: 1, col: 'team' })
    const changed = applyRangePaste(proTable, 'AlphaX\t130\nBetaX\t90')
    if (proStatus) proStatus.textContent = `已写回 ${changed} 格（oas-range-write）`
  })
  document.querySelector('#table-pro-fill')?.addEventListener('click', () => {
    if (!proTable) return
    setRangeSelection(proTable, { row: 0, col: 'amount' }, { row: 2, col: 'amount' })
    const changed = fillRange(proTable, { mode: 'series', cells: 1 })
    if (proStatus) proStatus.textContent = `已序列填充 ${changed} 格`
  })
  document.querySelector('#table-pro-save')?.addEventListener('click', () => {
    if (!proTable) return
    if (proStatus) proStatus.textContent = saveViewState(proTable, proViewAdapter) ? '已保存视图到 localStorage' : '保存失败'
  })
  document.querySelector('#table-pro-load')?.addEventListener('click', () => {
    if (!proTable) return
    if (proStatus) proStatus.textContent = loadViewState(proTable, proViewAdapter) ? '已恢复视图' : '没有可恢复的视图'
  })
  document.querySelector('#table-pro-detail-key')?.addEventListener('click', () => {
    if (proDetail) proDetail.selectByKey('c')
  })
  document.querySelector('#table-pro-detail-close')?.addEventListener('click', () => {
    if (proDetail) proDetail.close()
  })
  document.querySelector('#table-pro-copy')?.addEventListener('click', async () => {
    if (!proTable) return
    const text = await copyRange(proTable)
    if (proStatus) proStatus.textContent = text ? `已复制：${text.replaceAll('\n', ' / ')}` : '先选择区域'
  })
  document.querySelector('#table-pro-undo')?.addEventListener('click', () => {
    if (proTable && proStatus) proStatus.textContent = undo(proTable) ? '已撤销' : '没有可撤销操作'
  })
  document.querySelector('#table-pro-redo')?.addEventListener('click', () => {
    if (proTable && proStatus) proStatus.textContent = redo(proTable) ? '已重做' : '没有可重做操作'
  })
  onBeforeUnmount(() => {
    proDetail?.destroy()
    if (proTable) disableHistory(proTable)
  })
})

// —— Pro helper 按需子路径：透视矩阵 / 值格式化 / 查询状态 ——
const PIVOT_SALES = [
  { region: '华东', product: '手机', amount: 1200 },
  { region: '华东', product: '耳机', amount: 320 },
  { region: '华北', product: '手机', amount: 980 },
  { region: '华北', product: '耳机', amount: 260 },
  { region: '华南', product: '手机', amount: 640 },
  { region: '华南', product: '平板', amount: 1500 },
]

onMounted(() => {
  const table = document.querySelector('#table-pivot-helper')
  if (!table) return
  // 空值 / 缺失组合由 helper 归一为 null，这里只负责渲染
  const matrix = pivotMatrix(PIVOT_SALES, {
    rows: ['region'],
    columns: ['product'],
    values: [{ field: 'amount', aggregate: 'sum', alias: '销售额' }],
    totals: true,
  })
  const columns = [
    { key: 'row', title: '区域' },
    ...matrix.columnHeaders.map((header, index) => ({
      key: `pivot-${index}`,
      title: header.join(' / '),
      align: 'right',
    })),
    { key: 'row-total', title: '合计', align: 'right' },
  ]
  const data = matrix.rowHeaders.map((header, rowIndex) => {
    const row = { row: header.join(' / ') }
    matrix.cells[rowIndex]?.forEach((value, colIndex) => {
      row[`pivot-${colIndex}`] = value == null ? '—' : String(value)
    })
    row['row-total'] = matrix.grandColumn?.[rowIndex]?.[0] ?? '—'
    return row
  })
  if (matrix.grandRow) {
    const total = { row: '合计' }
    matrix.grandRow.forEach((value, colIndex) => {
      total[`pivot-${colIndex}`] = value == null ? '—' : String(value)
    })
    total['row-total'] = matrix.grandTotal?.[0] ?? '—'
    data.push(total)
  }
  table.setAttribute('columns', JSON.stringify(columns))
  table.setAttribute('data', JSON.stringify(data))
})

onMounted(() => {
  const table = document.querySelector('#table-value-format')
  if (!table) return
  const money = createFormatter({ type: 'number', precision: 2, group: true, prefix: '¥' })
  const percent = createFormatter({ type: 'number', percent: true, precision: 1 })
  const date = createFormatter({ type: 'date', pattern: 'YYYY-MM-DD' })
  const note = createFormatter({ type: 'text', ellipsis: 8 })
  const columns = [
    { key: 'name', title: '项目' },
    { key: 'budget', title: '预算', align: 'right', render: (row) => money(row.budget) },
    { key: 'rate', title: '完成率', align: 'right', render: (row) => percent(row.rate) },
    { key: 'due', title: '交付日', render: (row) => date(row.due) },
    { key: 'note', title: '备注', render: (row) => note(row.note) },
  ]
  const data = [
    { name: '站点改版', budget: 128000, rate: 0.62, due: '2026-03-18', note: '含移动端适配与视觉走查' },
    { name: '数据看板', budget: 45600, rate: 0.35, due: '2026-04-02', note: '指标口径待与业务确认' },
    { name: '权限中心', budget: 98700.5, rate: 0.9, due: '2026-02-27', note: '灰度已完成' },
  ]
  // render 是函数，只能走 property 通道；等组件注册完成再赋值，避免 expando 遮蔽访问器
  customElements.whenDefined('oas-table').then(() => {
    table.columns = columns
    table.data = data
  })
})

onMounted(() => {
  const table = document.querySelector('#table-query-helper')
  const status = document.querySelector('#table-query-status')
  if (!table) return
  const ORDERS = [
    { id: 'A-1001', customer: '星海科技', amount: 1280, due: '2026-03-12' },
    { id: 'A-1002', customer: '云杉数据', amount: 96, due: '2026-03-02' },
    { id: 'A-1003', customer: '长风制造', amount: 540, due: '2026-03-21' },
    { id: 'A-1004', customer: '北岸设计', amount: 88, due: '2026-02-26' },
    { id: 'A-1005', customer: '青禾农业', amount: 320, due: '2026-03-08' },
    { id: 'A-1006', customer: '远山物流', amount: 1750, due: '2026-04-01' },
    { id: 'A-1007', customer: '沐光传媒', amount: 210, due: '2026-03-15' },
  ]
  const PAGE_SIZE = 3
  let state = createQueryState({ page: { current: 1, pageSize: PAGE_SIZE } })
  const totalOf = () => applyQuery(ORDERS, { filter: state.query.filter, sort: state.query.sort }).length
  const render = () => {
    const rows = applyQuery(ORDERS, state.query)
    table.setAttribute('data', JSON.stringify(rows))
    if (status) {
      const current = state.page?.current ?? 1
      status.textContent = `第 ${current} 页 · 共 ${totalOf()} 条（当前显示 ${rows.length} 条）`
    }
  }
  table.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'id', title: '订单号' },
      { key: 'customer', title: '客户' },
      { key: 'amount', title: '金额', align: 'right' },
      { key: 'due', title: '到期日' },
    ]),
  )
  render()

  const highButton = document.querySelector('#table-query-high')
  highButton?.addEventListener('click', () => {
    const pressed = highButton.getAttribute('aria-pressed') === 'true'
    highButton.setAttribute('aria-pressed', String(!pressed))
    state = pressed
      ? state.setFilter(null)
      : state.setFilter({ combinator: 'and', filters: [{ field: 'amount', op: 'gte', value: 300 }] })
    state = state.setPage({ current: 1 })
    render()
  })
  const sortButton = document.querySelector('#table-query-sort')
  sortButton?.addEventListener('click', () => {
    const desc = sortButton.getAttribute('aria-pressed') === 'true'
    sortButton.setAttribute('aria-pressed', String(!desc))
    state = state.addSort('due', desc ? 'asc' : 'desc')
    render()
  })
  const nextButton = document.querySelector('#table-query-next')
  nextButton?.addEventListener('click', () => {
    const pages = Math.max(1, Math.ceil(totalOf() / PAGE_SIZE))
    const current = state.page?.current ?? 1
    state = state.setPage({ current: (current % pages) + 1 })
    render()
  })
})

// —— headless 数据层 demo：computeRowModel 算行模型，表格只负责渲染当前页切片 ——
// （排序/过滤/分页全部由纯函数管道完成；与组件内置行模型同一份实现，行集/行序一致）
const HEADLESS_ORDERS = [
  { id: 'B-2001', customer: '观澜文旅', amount: 640, dept: '华东' },
  { id: 'B-2002', customer: '鹿鸣山居', amount: 1280, dept: '华北' },
  { id: 'B-2003', customer: '汀兰小筑', amount: 96, dept: '华东' },
  { id: 'B-2004', customer: '松间客栈', amount: 540, dept: '华南' },
  { id: 'B-2005', customer: '竹里馆', amount: 320, dept: '华北' },
  { id: 'B-2006', customer: '云栖民宿', amount: 1750, dept: '华东' },
  { id: 'B-2007', customer: '半山书房', amount: 210, dept: '华南' },
]
onMounted(() => {
  const table = document.querySelector('#table-headless')
  const status = document.querySelector('#table-headless-status')
  if (!table) return
  const PAGE_SIZE = 3
  let current = 1
  let order = null // null = 组件默认序；'desc' = 金额倒序
  table.setAttribute(
    'columns',
    JSON.stringify([
      { key: 'id', title: '订单号' },
      { key: 'customer', title: '客户' },
      { key: 'amount', title: '金额', align: 'right' },
      { key: 'dept', title: '区域' },
    ]),
  )
  const buildInput = () => ({
    data: HEADLESS_ORDERS,
    columns: [{ key: 'amount', type: 'number' }],
    sorters: order ? [{ key: 'amount', order }] : [],
    pagination: { current, pageSize: PAGE_SIZE },
    rowKey: 'id',
  })
  const render = () => {
    const model = computeRowModel(buildInput())
    if (model.clamped) current = model.clampedCurrent // 超页钳制建议值写回自己的状态
    table.setAttribute('data', JSON.stringify(model.pageRows))
    if (status) {
      status.textContent = `第 ${current} / ${model.pageCount} 页 · 共 ${model.total} 条（当前显示 ${model.pageRows.length} 条）`
    }
  }
  render()
  document.querySelector('#table-headless-sort')?.addEventListener('click', () => {
    const pressed = document.querySelector('#table-headless-sort').getAttribute('aria-pressed') === 'true'
    document.querySelector('#table-headless-sort').setAttribute('aria-pressed', String(!pressed))
    order = pressed ? null : 'desc'
    current = 1
    render()
  })
  document.querySelector('#table-headless-page')?.addEventListener('click', () => {
    const model = computeRowModel(buildInput())
    current = (current % model.pageCount) + 1
    render()
  })
})

// —— 拖拽填充柄 demo：选区激活后右下角菱形柄，auto 语义（单值复制/数值首差/日期日步进/循环平铺）——
onMounted(() => {
  const fillTable = document.querySelector('#table-fill')
  if (!fillTable) return
  const fillStatus = document.querySelector('#table-fill-status')
  void customElements.whenDefined('oas-table').then(() => {
    enableRangeSelection(fillTable)
  })
  fillTable.addEventListener('oas-range-write', (event) => {
    const detail = event.detail
    if (detail.kind === 'fill' && fillStatus) {
      fillStatus.textContent = `已填充 ${detail.changes.length} 格（oas-range-write · 一条撤销事务）`
    }
  })
  fillTable.addEventListener('oas-range-change', (event) => {
    if (!event.detail && fillStatus) fillStatus.textContent = '已清空选区'
  })
  document.querySelector('#table-fill-select')?.addEventListener('click', () => {
    setRangeSelection(fillTable, { row: 0, col: 'day' }, { row: 1, col: 'owner' })
  })
  document.querySelector('#table-fill-off')?.addEventListener('click', () => {
    fillTable.setAttribute('fill-handle', 'false')
    if (fillStatus) fillStatus.textContent = '填充柄已关闭（fill-handle="false"）'
  })
  document.querySelector('#table-fill-on')?.addEventListener('click', () => {
    fillTable.removeAttribute('fill-handle')
    if (fillStatus) fillStatus.textContent = '填充柄已恢复，选中区域后拖拽右下角'
  })
})

// 单元格右键菜单 demo：协议事件 → oas-context-menu 定位打开 → 关闭后焦点回单元格（Esc 回表格）
onMounted(() => {
  const table = document.querySelector('#table-context')
  const menu = document.querySelector('#table-context-menu')
  const state = document.querySelector('#table-context-state')
  if (!table || !menu) return
  let last = null
  const onContext = (event) => {
    const detail = event.detail
    last = detail
    if (detail.placeholder || !detail.row) return
    event.preventDefault() // 键盘触发：table 据此抑制浏览器原生菜单
    menu.show(detail.pointer?.x ?? detail.anchor.x, detail.pointer?.y ?? detail.anchor.y)
    if (state) state.textContent = `${detail.row.name} · ${detail.columnId}${detail.pointer ? '' : '（键盘触发）'}`
  }
  const onNativeContext = (event) => {
    // 仅命中数据格时接管鼠标原生菜单（表头/空白处保留浏览器默认菜单）
    if (!last || last.placeholder || !last.row) return
    event.preventDefault()
    // 菜单的 doc 级「别处右键关闭」会看到这次打开事件（监听在 show() 时注册、事件仍在冒泡）：
    // 不拦冒泡会刚打开就被关掉
    event.stopPropagation()
  }
  const onOpenChange = (event) => {
    if (!event.detail.open && last?.cell?.isConnected) last.cell.focus({ preventScroll: true })
  }
  const onSelect = (event) => {
    if (state) state.textContent = `已选「${event.detail.value}」→ ${last?.row?.name ?? ''}`
  }
  table.addEventListener('oas-cell-context', onContext)
  table.addEventListener('contextmenu', onNativeContext)
  menu.addEventListener('oas-open-change', onOpenChange)
  menu.addEventListener('oas-select', onSelect)
  onBeforeUnmount(() => {
    table.removeEventListener('oas-cell-context', onContext)
    table.removeEventListener('contextmenu', onNativeContext)
    menu.removeEventListener('oas-open-change', onOpenChange)
    menu.removeEventListener('oas-select', onSelect)
  })
})
</script>

## 表头显隐

`show-header` 控制表头显隐（默认 `true` 保持现状）；设为 `"false"` 后表头不渲染，列配置仍作用于数据行对齐，适用于纯数据陈列、上方已有自绘标题行的场景。

<DemoBlock title="show-header=false（可切换）">
  <div style="width: 100%">
    <oas-table aria-label="表头显隐切换示例" id="table-show-header" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"}]' row-key="name"></oas-table>
    <div style="margin-top: var(--oas-space-3)">
      <oas-button size="small" id="table-show-header-toggle">隐藏表头</oas-button>
    </div>
  </div>
</DemoBlock>

## 表格布局（table-layout）

`table-layout="fixed"` 把 `table-layout` 透传给内部 table：列宽严格按 `width` 声明分配（超长内容换行/截断不再撑宽列），适合列宽已定的报表场景；默认不透传（浏览器 auto 基线，列宽随内容自适应）。

<DemoBlock title="table-layout=fixed（列宽严格生效）">
  <div style="width: 100%">
    <oas-table aria-label="固定布局列宽示例" table-layout="fixed" columns='[{"key":"name","title":"姓名","width":"25%"},{"key":"position","title":"职位","width":"25%"},{"key":"duty","title":"职责说明"}]' data='[{"name":"张三","position":"前端工程师","duty":"负责组件库设计与渲染性能优化，参与设计系统建设。"},{"name":"李四","position":"产品经理","duty":"主导需求评审与版本规划，协调跨团队资源。"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

## 行 hover 开关（hover）

`hover="false"` 关闭行 hover 底色（默认开启保持现状）；适合行内容自身带交互态（内嵌按钮高亮等）、不希望整行底色变化的场景。仅影响 hover 底色视觉，行点击/选中行为不受影响。

<DemoBlock title="默认 hover 与 hover=false 对比">
  <div style="width: 100%; display: flex; flex-direction: column; gap: var(--oas-space-4)">
    <div>
      <p style="margin: 0 0 var(--oas-space-2); color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">默认（hover 开）</p>
      <oas-table aria-label="行悬停高亮示例（默认开启）" columns='[{"key":"name","title":"姓名"},{"key":"city","title":"城市"}]' data='[{"name":"张三","city":"北京"},{"name":"李四","city":"上海"}]' row-key="name"></oas-table>
    </div>
    <div>
      <p style="margin: 0 0 var(--oas-space-2); color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">hover=&quot;false&quot;（关闭）</p>
      <oas-table aria-label="行悬停高亮示例（关闭）" hover="false" columns='[{"key":"name","title":"姓名"},{"key":"city","title":"城市"}]' data='[{"name":"张三","city":"北京"},{"name":"李四","city":"上海"}]' row-key="name"></oas-table>
    </div>
  </div>
</DemoBlock>

## 树形缩进（indent-size）

树形数据的每级缩进量由 `indent-size` 控制（px，默认 24）；配合更紧凑的层级展示或更深的层级结构使用。

<DemoBlock title="indent-size=32（每级缩进加大）">
  <div style="width: 100%">
    <oas-table aria-label="树形缩进间距示例" indent-size="32" columns='[{"key":"name","title":"部门 / 成员"},{"key":"city","title":"城市"}]' data='[{"key":"r1","name":"研发部","city":"—","children":[{"key":"r1-1","name":"前端组","city":"北京","children":[{"key":"r1-1-1","name":"张三","city":"北京"}]},{"key":"r1-2","name":"后端组","city":"深圳"}]}]' expanded="r1,r1-1" row-key="name"></oas-table>
  </div>
</DemoBlock>

## 展开行谓词（row-expandable）

`rowExpandable`（property 函数通道）按行判定是否渲染行尾展开钮：返回 `false` 的行不渲染（占位格保留、列对齐不破坏）。适合部分行没有可展开内容的场景。

<DemoBlock title="仅「完整资料」的行可展开">
  <div style="width: 100%">
    <oas-table aria-label="条件展开行示例" id="table-row-expandable" columns='[{"key":"name","title":"姓名"},{"key":"city","title":"城市"}]' data='[{"key":"a","name":"张三","city":"北京","expand":"<div>工号 1001 · 2021 年入职</div>"},{"key":"b","name":"李四","city":"上海","expand":"<div>工号 1002 · 2022 年入职</div>"},{"key":"c","name":"王五","city":"深圳"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">王五的资料不完整（rowExpandable 返回 false），没有展开钮。</p>
  </div>
</DemoBlock>

## 限高滚动（max-height）

`max-height` 限制表体滚动容器高度（数字按 px，也可传 CSS 值如 `50vh`）：内容超高时容器内滚动，表头吸顶（sticky）钉在容器顶部。轻量限高用它；需要虚拟滚动（万级行）用 `height`。

<DemoBlock title="max-height=200（表头吸顶）">
  <div style="width: 100%">
    <oas-table aria-label="最大高度示例" id="table-max-height" max-height="200" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

## 自定义过滤图标（filter-icon 插槽）

可过滤列的表头触发图标可用 `slot="filter-icon"` 自定义（`<template>` 或普通元素均可），缺省为内置过滤图形。

<DemoBlock title="template 自定义过滤图标">
  <div style="width: 100%">
    <oas-table aria-label="自定义过滤图标示例" id="table-filter-icon" columns='[{"key":"name","title":"姓名","filterable":true},{"key":"city","title":"城市"}]' data='[{"name":"张三","city":"北京"},{"name":"李四","city":"上海"},{"name":"王五","city":"深圳"}]' row-key="name"></oas-table>
  </div>
</DemoBlock>

## 单元格与双击事件（oas-cell-click / oas-row-dblclick）

点击数据单元格派发 `oas-cell-click`（detail 含 `row / column / value / rowIndex / columnIndex`）；双击数据行派发 `oas-row-dblclick`（detail 含 `row / rowIndex`）。落在行内按钮、链接、表单控件等交互宿主上的点击/双击不派发（与行选中同一份排除清单）。

<DemoBlock title="单元格点击 / 行双击反馈">
  <div style="width: 100%">
    <oas-table aria-label="单元格点击与行双击示例" id="table-cell-events" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      单击单元格：<span id="table-cell-feedback">—</span> · 双击行：<span id="table-dbl-feedback">—</span>
    </p>
  </div>
</DemoBlock>

## 导出 CSV / Excel（exportable）

`exportable` 在表格顶部显示导出工具栏（默认 CSV；`export-format="excel"` 切 Excel，`"csv,excel"` 两个按钮都出）。导出范围 = 表头 + **当前可见数据行**（过滤 / 排序 / 分页切片后的当前页；虚拟滚动取完整展示集合）：`actions` 列不导出（勾选列/行展开列/拖拽手柄列也不在导出矩阵内——它们不是数据列）、`serialNumber` 列导出序号、select 编辑器导出选项 label。CSV 按 RFC 4180 转义并带 UTF-8 BOM；Excel 走 SpreadsheetML（`.xls`）。`export-file-name` 配文件名（默认 `export`）。也可编程式调用 `table.exportData('csv' | 'excel')`——按钮与方法都派发 `oas-export`（detail `{ format, fileName, rowCount }`）。

### server / infinite 模式导出全量（exportRows 配方）

服务端取数形态（`row-model="server"` / `infinite`）下，导出按钮与 `exportData()` 仍只导出**已装载数据**（server = 当前页切片，infinite = 已装载缓冲）——组件只持有这些数据，跨块内容客户端无从渲染（devWarn 提示一次）。需要**导出全量**时，由宿主取回全量数据后调用 `exportRows(rows, options?)`：

- 行集 = 传入的 `rows`（行序 = 数组序），列取**当前有效列**（与页面导出口径一致：列序跟随当前列顺序、`actions` 列剔除、`serialNumber` 列按传入集内行序编号）；
- `options.format` 缺省 `'csv'`；`'excel'` 走 SpreadsheetML 下载；`'clipboard'` 生成 TSV 写系统剪贴板（剪贴板不可用时静默降级——仍返回文本由宿主自行处理）；`options.filename` 配文件名（csv / excel 通道）；
- 与 `exportData()` 互不干扰：`exportRows` 不经「仅已装载」闸门（数据由宿主负责取全），两者都派发 `oas-export`。

```ts
// 宿主在需要导出全量时（如自己的「导出全量」按钮点击）自取全量数据：
const allRows = await fetchAllRows({ sortModel, filterValues }) // 宿主取数（可复用 oas-rows-request 的查询条件）
table.exportRows(allRows) // 全量 CSV 下载
table.exportRows(allRows, { format: 'clipboard' }) // 全量 TSV 写剪贴板
```

<DemoBlock title="导出 CSV / Excel（点击真实下载）">
  <div style="width: 100%">
    <oas-table aria-label="表格导出示例" id="table-export" exportable export-format="csv,excel" export-file-name="员工表" columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"},{"key":"note","title":"备注"}]' data='[{"name":"张三","age":30,"city":"北京","note":"前端，5 年"},{"name":"李四","age":25,"city":"上海","note":"说 \"你好\""},{"name":"王五","age":35,"city":"深圳","note":"后端"},{"name":"赵六","age":28,"city":"杭州","note":"设计"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">最近导出：<span id="table-export-feedback">—</span></p>
  </div>
</DemoBlock>

## 数据导入（table/import，helper 型 L3）

`@oas-ui/ui/data/table/import` 提供**TSV/CSV 导入纯函数**：文本 → 二维矩阵 → 对象数组，与上面按需引入的 Pro helper 同口径（纯函数、零组件运行时、零 DOM 依赖，可在 SSR / Node 直接调用；显式 import 才进构建产物）。导入后的批量回填、分页与服务端取数衔接见[数据获取配方](/guide/data-fetching)。激活入口：

- **`parseTableText(text, options?)`**：文本 → 二维矩阵。`options.delimiter` 缺省 `'auto'`——统计 `\t` / `,` / `;` 在**引号外**的出现次数（引号内的分隔符是数据不是结构），最多者胜（并列按 `\t` > `,` > `;`，Excel 粘贴板的标准 TSV 优先），全部为零回落单列。TSV 分支复用 `parseTsv`（CRLF 归一 + 末尾空行忽略）；`,` / `;` 走本地 RFC 4180 状态机（引号内分隔符/换行不分裂、`""` 转义引号）。返回 `{ matrix, delimiter, skippedRows }`——`skippedRows` 计**中间完全空行**（末尾空行按惯例忽略不计）。
- **`matrixToRecords(matrix, options?)`**：矩阵 → 对象数组。`header: true`（缺省）首行为列名（trim；空名按列序生成 `c1`/`c2`；重名第 N 次出现追加 `.N` 后缀——首个保留原名）；`header: false` 用 `options.columns`（不足按 `c{列序号}` 补齐）。列数基准为表头行（或全矩阵最大行长）：数据行缺列补空串、超长截断，计数进 `skippedCells`。**值保持字符串**——数值/日期化归宿主，不做魔法类型推断。
- **`importTableText(text, options?)`**：两步合一，返回 `{ records, columns, delimiter, rowCount, skippedRows, skippedCells }`——行列异常**如实报告、不静默丢数据**。
- **`importTableFile(file, options?)`**：File 入口，走 `file.text()` 后同上。粘贴板入口只收字符串——由宿主自行 `navigator.clipboard.readText()` 后传给 `importTableText`（本模块不读粘贴板）。

```ts
import { importTableText, importTableFile } from '@oas-ui/ui/data/table/import'

// 粘贴板文本（宿主取文本，helper 只收字符串）
const text = await navigator.clipboard.readText()
const r1 = importTableText(text)
table.data = r1.records

// 文件（.csv / .tsv）
const r2 = await importTableFile(fileInput.files[0])
// r2 = { records, columns, delimiter, rowCount, skippedRows, skippedCells }
```

<DemoBlock title="数据导入：文件选择 + 粘贴板两个入口，导入后写入表格并反馈 N 行 M 列">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;align-items:center;margin-bottom:var(--oas-space-2)">
      <input type="file" id="table-import-file" accept=".csv,.tsv,.txt" aria-label="选择要导入的 CSV/TSV 文件" style="font-size:var(--oas-font-size-sm);color:var(--oas-color-text-secondary)" />
      <oas-button id="table-import-paste" size="small">从粘贴板导入</oas-button>
    </div>
    <oas-table aria-label="数据导入示例" id="table-import-demo" row-height="32" bordered row-key="姓名"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
      <span id="table-import-feedback" role="status" aria-live="polite">尚无导入——选择 CSV/TSV 文件，或复制一段 TSV/CSV 文本后点「从粘贴板导入」</span>
    </p>
  </div>
</DemoBlock>

```ts
// demo 接线（节选）：两个入口都走 importTableText / importTableFile，结果写入表格并回显统计
import type { OASTable } from '@oas-ui/ui'

const feedback = document.getElementById('table-import-feedback') as HTMLElement
const table = document.getElementById('table-import-demo') as OASTable
const apply = (r, source) => {
  table.columns = r.columns.map((key) => ({ key, title: key }))
  table.data = r.records
  const skipped = r.skippedRows + r.skippedCells
  feedback.textContent =
    `从${source}导入了 ${r.rowCount} 行 ${r.columns.length} 列（分隔符 ${r.delimiter === '\t' ? 'TAB' : r.delimiter}` +
    (skipped > 0 ? `；跳过空行 ${r.skippedRows}、补齐/截断 ${r.skippedCells} 格）` : '）')
}
document.getElementById('table-import-file')!.addEventListener('change', async (e) => {
  const { importTableFile } = await import('@oas-ui/ui/data/table/import')
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) apply(await importTableFile(file), '文件')
})
document.getElementById('table-import-paste')!.addEventListener('click', async () => {
  const { importTableText } = await import('@oas-ui/ui/data/table/import')
  const text = await navigator.clipboard.readText()
  if (text) apply(importTableText(text), '粘贴板')
})
```

### 二进制 Excel 导入配方（SheetJS，宿主侧解析）

内建通道（`table/import`，按需引入）提供的是**文本导入**（TSV / CSV / 粘贴板）；`.xlsx` 是 zip + XML 的 OOXML 包，`.xls` 是 OLE2/CFB 二进制（BIFF）——两者都不是纯文本，文本解析器无能为力。此时用 [SheetJS](https://sheetjs.com) 在**宿主侧**解析、再把结果灌入表格——核心与 CDN 链**不内置导入**（依赖重量 + 业务域逻辑），SheetJS 由使用方自行安装，配方代码全部在宿主。安装走 SheetJS 官方分发渠道（npm registry 停在 0.18.5，含已知 advisory）：

```bash
npm i --save https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
```

版本以官方安装指引为准；包名仍为 `xlsx`，代码里的 `import('xlsx')` 不变。动态导入保证用户真正选中文件才加载解析器（首屏零成本）。顺带一提：本库 `exportable` 导出的 `.xls` 是 SpreadsheetML XML 文本（非 BIFF），SheetJS 同样可读——导出再导入的链路是通的。

**何时用哪个**：

| 场景 | 通道 |
| --- | --- |
| TSV / CSV 文件、从表格软件粘贴出来的文本（粘贴板内容就是 TSV） | 内建通道（`table/import`，按需引入）——零依赖、同步；CSV / 分号分支按 RFC 4180，TSV 分支按制表符直分列，单元格内含换行 / 制表符需先清理 |
| `.xlsx` / `.xls` 二进制文件、多工作表、日期 / 数值要真类型 | 宿主上 SheetJS 解析 + 本配方灌入 |

完整配方（列映射表写法 + 表头形态 + 日期陷阱 + 空行过滤 + 列缺失容错 + 行数上限，可直接复制改映射表）：

```ts
// xlsx 为宿主侧依赖（安装见上）；动态 import——用户真正选中文件才加载解析器。
// 注意 XLSX.read 是同步全量解析：更大文件建议放进 Web Worker，解析期可用
// sheetRows: MAX_ROWS + 1 让工作表解析本身提前封顶
const MAX_ROWS = 50_000 // 行数上限保护：超限截断并回显，防一次性灌入卡死主线程

interface ColumnSpec {
  from: string // 工作簿表头名
  key: string // 表格列 key（灌入对象字段名）
  title: string // 表格列显示名
  date?: boolean // true → Date 转零补位 ISO 串（YYYY-MM-DD），columns 带 type: 'date'（排序才正确）
  number?: boolean // true → 保留 number 类型
}

/** 列映射表：xlsx 表头名 → 表格列 key（在此声明「要哪些列、从工作簿哪列来、怎么转」） */
const COLUMN_MAP: readonly ColumnSpec[] = [
  { from: '工号', key: 'empNo', title: '工号' },
  { from: '姓名', key: 'name', title: '姓名' },
  { from: '入职日期', key: 'hiredAt', title: '入职日期', date: true },
  { from: '月薪', key: 'salary', title: '月薪', number: true },
]

/** 本地时区的零补位 ISO 日期串（YYYY-MM-DD）——字符串排序即时间排序 */
const toIsoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

async function importExcel(file: File) {
  const XLSX = await import('xlsx')
  // file.arrayBuffer() 需 Chrome 76+ / Firefox 69+ / Safari 14+；更老环境换 FileReader。
  // cellDates: true → 日期单元格解析为 Date 对象（缺省是 1900 系统序列数字，还得自己换算）
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]!]! // 取第一个工作表；多表场景让宿主先选 sheet
  // header: 1 → 数组形态（每行一个数组，保留原始行序与空位）。
  // 缺省的对象形态用首行做键：重名追加 `_1`、空名生成 `__EMPTY…`、换行表头原样保留
  // ——键名与映射表对不上，不推荐
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '', // 缺省缺失格直接留空位 → 行长不齐；补空串让每行等长好对齐
    blankrows: false, // 空行不产出（空行过滤）
  })
  const skipped: string[] = []
  const header = (matrix[0] ?? []).map((h) => String(h ?? '').trim())
  const idxOf = (name: string) => header.indexOf(name)
  // 列缺失容错（文件级，一次判定）：映射表声明的列在表头找不到 → 记告警、相关单元格按空值灌入
  const missing = COLUMN_MAP.filter((c) => idxOf(c.from) < 0).map((c) => c.from)
  if (missing.length) skipped.push(`缺少列 ${missing.join('、')}（相关单元格按空值处理）`)
  const rows: Array<Record<string, unknown>> = []
  let truncated = 0
  for (let i = 1; i < matrix.length; i++) {
    if (rows.length >= MAX_ROWS) {
      truncated = matrix.length - i // 真实剩余行数（空行不误计入截断）
      break
    }
    const cells = matrix[i]!
    if (cells.every((v) => v === '' || v == null)) continue // 双保险：残留空行跳过
    const row: Record<string, unknown> = {}
    for (const c of COLUMN_MAP) {
      const v = cells[idxOf(c.from)]
      if (c.date && v instanceof Date) row[c.key] = toIsoDate(v)
      // 存零补位 ISO 串（YYYY-MM-DD）——字符串排序即时间排序；
      // 别存 toLocaleDateString 的展示串（不补零，码点排序 10 月会排在 2 月前），
      // 也别用 toISOString()（转 UTC 后日期可能偏一天）。展示格式由宿主用
      // Intl.DateTimeFormat 或列渲染模板决定
      else if (c.number && typeof v === 'number') row[c.key] = v
      else row[c.key] = v == null ? '' : String(v)
    }
    rows.push(row)
  }
  if (truncated) skipped.push(`超出行数上限 ${MAX_ROWS}，剩余 ${truncated} 行未导入`)
  return { rows, skipped }
}
```

页面骨架（回显容器带 `role="status"`，读屏器会播报导入结果）：

```html
<input type="file" id="excel-file" accept=".xlsx,.xls" />
<oas-table id="excel-table" height="320"></oas-table>
<p id="excel-feedback" role="status"></p>
```

灌入 + 校验回显（解析结果一次写入表格；提示与失败都如实反馈给用户，不静默）：

```ts
// 单页直用时 getElementById 需自行断言元素类型；Vue/React 宿主按框架方式取引用即可
const input = document.getElementById('excel-file') as HTMLInputElement
const table = document.getElementById('excel-table') as HTMLElement & {
  columns: unknown[]
  data: unknown[]
}
const feedback = document.getElementById('excel-feedback') as HTMLElement
input.addEventListener('change', async () => {
  const file = input.files?.[0]
  if (!file) return
  try {
    const { rows, skipped } = await importExcel(file)
    // property 通道（对象免序列化）；date 列透传 type: 'date'（列排序按 ISO 串 = 按时间）
    table.columns = COLUMN_MAP.map(({ from: _from, key, title, ...rest }) => ({
      key,
      title,
      ...(rest.date || rest.number ? { type: rest.date ? ('date' as const) : ('number' as const) } : {}),
    }))
    table.data = rows
    feedback.textContent = `导入 ${rows.length} 行` + (skipped.length ? `；提示：${skipped.join('；')}` : '')
  } catch (err) {
    feedback.textContent = `解析失败：${err instanceof Error ? err.message : String(err)}（可能是加密 / 损坏的工作簿）`
  } finally {
    input.value = '' // 清空选择：再次选同一文件也能触发 change
  }
})
```

实战要点：

<!-- 同上：MD051 的 slug 算法与 VitePress 在全角括号上处理不同（前者删除、后者归一为 "-"；id 已比对 dist 核实），下行豁免、以实际渲染 id 为准 -->
<!-- markdownlint-disable-next-line MD051 -->
- **行数上限**：配方用 `MAX_ROWS` 硬闸兜底（截断 + 回显）。万行以上把表格配上 [大数据量（虚拟滚动）](#大数据量-虚拟滚动)（`height`）——实测（`docs/perf-baseline.md` §5 table 分段实测表）显示 2 万行 `render-chunk` 全量铺 DOM 需 26.1s@1×、120.7s@4×，虚拟窗口首窗 212.7ms；时间切片只救首帧不救总时长；十万行级建议改走 [服务端行窗口（windowed）](#服务端行窗口-windowed)，解析后分片喂入。解析本身是同步全量的：更大文件把 `XLSX.read` 挪进 Web Worker，并用 `sheetRows` 让解析期提前封顶。
- **日期**：`cellDates: true` 产出本地时区 `Date`；落库存零补位 ISO 串（`YYYY-MM-DD`）并把列标 `type: 'date'`——排序才按时间走；展示交给 `Intl.DateTimeFormat` 或列渲染模板。**别用 `toISOString()`**（转 UTC 后日期可能偏一天），也别存 `toLocaleDateString` 的展示串（不补零，码点排序会把 10 月排在 2 月前）。
- **表头形态**：配方选数组形态（`header: 1`）自控映射；对象形态（缺省）的重名 / 空名表头会改名（`_1` / `__EMPTY…`），键对不上映射表，仅在「列名干净且唯一」时可用。
- **与导出闭环**：灌入的数据可直接用 `exportable` 工具栏或 `exportRows()` 再导出（见上方导出章节），导入 → 校验 → 修正 → 导出一条链。

## 网格导航（grid-navigation）

`grid-navigation` 给表格 `role="grid"` 语义（表头 `columnheader`、行 `row`、单元格 `gridcell`），数据区为单停靠点 Tab 序：Tab 聚焦滚动容器，随后方向键在单元格间漫游——左右跨行换行、上下保持同列、Home/End 到行首末、Ctrl+Home/End 到网格首末格、PageUp/PageDown 按可视区（分页时为 `page-size`）翻屏。Enter/Space 激活聚焦格内的控件（行展开钮、行勾选框），可编辑单元格在编辑态把键盘让给输入框。表头控件（全选、列筛选）保留各自 Tab 停靠。配合 `row-draggable` 时，`Alt+↑/↓` 在焦点所在行上派发 `oas-row-reorder`（键盘重排，见「行拖拽排序」）。

**行数较多的表建议启用本模式**：数据区保持单一 Tab 停靠点——`grid-navigation` 下方向键漫游单元格，行拖拽手柄自动收为 `tabindex=-1`、键盘重排走 `Alt+↑/↓`；非 grid 形态的手柄也是 roving 单一停靠点（见「行拖拽排序」），两种形态的 Tab 成本都不随行数增加。

<DemoBlock title="方向键漫游（点击表格后按方向键）">
  <div style="width: 100%">
    <oas-table aria-label="方向键漫游示例" id="table-grid-nav" grid-navigation columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":28,"city":"杭州"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">点击单元格后用方向键漫游 · 单元格点击：<span id="table-grid-nav-feedback">—</span></p>
  </div>
</DemoBlock>

## 行拖拽排序（row-draggable）

`row-draggable` 增加拖拽手柄列；把某行手柄拖到另一行上派发 `oas-row-reorder`，detail `{ from, to, row }`（`from`/`to` 为当前可见数据行序中的索引；`to` 为移除被拖行后的插入位，宿主可 `const [moved] = rows.splice(from, 1); rows.splice(to, 0, moved)` 直接复现）。组件自身不改 `data`（受控/事件驱动，与 sortable tabs、tree 拖拽同契约）。虚拟滚动（`height`）下禁用并 dev 告警一次。

键盘重排（无鼠标路径，WCAG 2.5.7 / 2.1.1）：手柄为 **roving 单一 Tab 停靠点**——任意时刻只有一个手柄可 Tab（初始为首行手柄，焦点移动后跟随；其余手柄 `-1` 不进 Tab 序，大表 Tab 成本不随行数增长），`Tab` 到首手柄后 `↑ / ↓` 在手柄间切换目标行（首末行夹取、不环绕，焦点行随移焦滚入视口）。按 Enter / Space 进入重排模式（手柄显色 + aria-label 切换为模式指引，读屏可感知），模式内 `↑ / ↓` 逐次与相邻行交换——每次派发同契约 `oas-row-reorder`，宿主逐次回写即可（已执行的移动即时提交，Esc 不回退）；Enter / Esc / Tab 结束模式，移动后焦点自动跟到被移动行的手柄上（连续操作不断焦点）。`grid-navigation` 下手柄收归 `-1` 不参与 roving（数据区单停靠点不破坏），行重排改走 `Alt+↑/↓`（见「网格导航」）。

<DemoBlock title="拖手柄换位（宿主复现 oas-row-reorder）">
  <div style="width: 100%">
    <oas-table aria-label="行拖拽排序示例" id="table-row-drag" row-draggable columns='[{"key":"name","title":"姓名"},{"key":"age","title":"年龄"},{"key":"city","title":"城市"}]' data='[{"name":"张三","age":30,"city":"北京"},{"name":"李四","age":25,"city":"上海"},{"name":"王五","age":35,"city":"深圳"},{"name":"赵六","age":28,"city":"杭州"}]' row-key="name"></oas-table>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">最近重排：<span id="table-row-drag-feedback">—</span></p>
  </div>
</DemoBlock>

## 字段类型（column type）

`columns` 列配置的 `type` 字段声明字段类型，作用于**默认展示渲染与默认编辑器**（`render` / `cellTemplate` 自定义渲染在场时优先于 `type`）。全部类型：`text`（缺省纯文本）/ `number` / `currency` / `select` / `multi-select` / `date` / `checkbox` / `link` / `progress` / `rate`。配套列字段：`currency`（货币符号，缺省 `¥`）、`options`（select / multi-select 选项 `[{ value, label, color? }]`，color 缺省走 token 默认色，找不到选项时显示原值文本）。数值类列（number / currency / progress / rate）与 `sortable` 并存时按原始数值排序，`date` 列按时间序；徽章 / 进度条 / 星级颜色全部走 CSS 变量 token（暗色自动可读）。

<DemoBlock title="一个表内的多种字段类型列">
  <div style="width: 100%">
    <oas-table aria-label="多字段类型列示例" row-key="id" columns='[{"key":"name","title":"商品","width":"110px"},{"key":"cat","title":"类目","type":"select","width":"110px","options":[{"value":"fruit","label":"水果","color":"var(--oas-color-success)"},{"value":"digital","label":"数码","color":"var(--oas-color-primary)"},{"value":"food","label":"食品"}]},{"key":"price","title":"价格","type":"currency","width":"100px"},{"key":"stock","title":"库存","type":"number","width":"90px"},{"key":"listed","title":"上架日期","type":"date","width":"110px"},{"key":"progress","title":"售罄进度","type":"progress","width":"120px"},{"key":"rating","title":"评分","type":"rate","width":"110px"},{"key":"active","title":"在售","type":"checkbox","width":"70px"},{"key":"tags","title":"标签","type":"multi-select","width":"160px","options":[{"value":"new","label":"新品"},{"value":"hot","label":"热卖"},{"value":"promo","label":"促销"}]},{"key":"site","title":"官网","type":"link","width":"200px"}]' data='[{"id":1,"name":"红富士苹果","cat":"fruit","price":12.8,"stock":15230,"listed":"2026-08-12","progress":35,"rating":4.7,"active":true,"site":"https://example.com/apple","tags":["new","hot"]},{"id":2,"name":"无线降噪耳机","cat":"digital","price":899,"stock":860,"listed":1753920000000,"progress":72,"rating":4,"active":true,"site":"https://example.com/headphone","tags":["hot","promo"]},{"id":3,"name":"冷榨橄榄油","cat":"food","price":88,"stock":"待盘点","listed":"2026-06-01T09:30:00","progress":150,"rating":5,"active":false,"site":"https://example.com/olive","tags":["promo"]},{"id":4,"name":"机械键盘","cat":"digital","price":459,"stock":2341,"listed":"2026-07-20","progress":18,"rating":3.5,"active":true,"site":"https://example.com/keyboard","tags":[]},{"id":5,"name":"阳光玫瑰葡萄","cat":"fruit","price":39.9,"stock":7600,"listed":"2026-09-01","progress":55,"rating":4.2,"active":true,"site":"https://example.com/grape","tags":["new"]},{"id":6,"name":"便携咖啡机","cat":"food","price":299,"stock":null,"listed":"未知","progress":-8,"rating":99,"active":false,"site":"https://example.com/coffee","tags":["hot"]}]'></oas-table>
  </div>
</DemoBlock>

示例同时覆盖空态：第 3 行库存为非数字（原样文本）、上架日期 ISO 串（取日期部分）；第 6 行库存为 null（空）、日期非法（原样文本）、进度条出界（夹取 0%）、评分出界（夹取 5 星）。

字段类型的行内编辑：`number` / `currency` / `link` 走原生 input（数值列提交回写 number）；`progress` / `rate` 原生 input 提交时夹取 0-100 / 0-5；`multi-select` 走浮层组件编辑器通道挂 `oas-select multiple`（勾选多个选项，`options` 自动同步为编辑选项，提交回写字符串数组，清空全部勾选后失焦提交 `[]` 也是合法值；第一期逗号分隔 input 编辑已退役，历史逗号分隔字符串数据在进入编辑时自动解析为选中集）；`date` 内置 `YYYY-MM-DD` 形态校验（非法形态保持编辑态）；`checkbox` 经组件编辑器通道挂 `oas-switch`（提交回写布尔）；`select` 走既有 select 编辑器通道（`options` 自动同步为编辑选项）。开启 `editable` 后双击任意类型列即可体验。

数值列（number / currency）的千分位与小数点形态跟随表格生效 `locale`（表格自身属性 > config-provider > 全局 locale，非法标签安全回落）。`date` 列缺省按宿主本地时区把完整 ISO 时间戳 / 时间戳数值折算为 `YYYY-MM-DD`——SSR / 跨时区部署场景建议给 date 列表格显式设置 `timezone`（IANA 名，如 `UTC`），消除服务器与浏览器时区差导致的水合前后日期不一致（展示 / 导出 / ellipsis 提示三路一致）；纯 `YYYY-MM-DD` 字符串不受时区影响、原样展示。

## 分组视图（group-by）

`group-by="字段key"` 按该字段值分节渲染：分节头行 = 折叠箭头 + 字段值 + 组内计数，点击箭头折叠 / 展开该组（默认全展开，`aria-expanded` 同步）。组间顺序按字段值首次出现序、排序作用于组内行；分组字段值缺失 / 为空的行归入「（空）」组（文案走 i18n）。分节头作为扁平行的一种参与行虚拟滚动，整行 `colSpan` 全宽（与 `column-virtual` / 固定列正交）；折叠状态在数据 / 属性变化时保留。与 merge 列 / `span-method` / `row-draggable` 同用时不兼容（告警一次并降级为普通渲染）。与 `pagination` 同用时为**页内分组**口径（组内计数 = 当前页计数，跨页组在每页各自成组）。

数据在服务端（`row-model="server"`）时，本地分组不可用（对当前页切片分组是错误结果）——`group-by` 在场会进入**服务端分组协议**（请求携带分组键、宿主返回分组行，组件按宿主顺序渲染），配方与协议字段见「服务端分组」小节；`infinite` 形态下 `group-by` 禁用（告警一次）。

<DemoBlock title="按部门分组（组内可排序，点击箭头折叠/展开）">
  <div style="width: 100%">
    <oas-table aria-label="分组折叠示例" group-by="dept" row-key="name" columns='[{"key":"dept","title":"部门"},{"key":"name","title":"姓名","sortable":true},{"key":"city","title":"城市"},{"key":"role","title":"职位"}]' data='[{"dept":"前端","name":"张三","city":"北京","role":"前端工程师"},{"dept":"后端","name":"李四","city":"上海","role":"后端工程师"},{"dept":"前端","name":"王五","city":"深圳","role":"前端工程师"},{"dept":"后端","name":"赵六","city":"杭州","role":"架构师"},{"dept":"设计","name":"陈七","city":"广州","role":"UI 设计师"},{"dept":"前端","name":"周八","city":"成都","role":"前端负责人"},{"dept":"","name":"孙九","city":"武汉","role":"测试工程师"}]'></oas-table>
  </div>
</DemoBlock>

## 单元格溢出提示（cell-tooltip）

`cell-tooltip` 默认开启（设 `cell-tooltip="false"` 关闭）：纯文本单元格溢出（内容宽超出列宽）时，悬停显示全文浮层——表格级**单例浮层**（不为每格创建实例），反色 token 配色暗色可读，滚动 / 重渲染时自动隐藏。已有原生 `title` 提示的 `ellipsis` 列与富内容格（自定义渲染 / 徽章 / 进度条等）不触发，避免双重提示。

<DemoBlock title="悬停溢出格查看全文">
  <div style="width: 100%">
    <oas-table aria-label="单元格溢出提示示例" cell-tooltip columns='[{"key":"env","title":"环境","width":"90px"},{"key":"url","title":"访问地址","width":"220px"},{"key":"owner","title":"负责人","width":"80px"}]' data='[{"env":"生产","url":"https://prod-cluster.example-assets-platform.com/dashboard/overview/health","owner":"张三"},{"env":"预发","url":"https://staging.example-assets-platform.com/monitor/health-check/status","owner":"李四"},{"env":"灰度","url":"https://canary.example-assets-platform.com/release/notes/latest","owner":"王五"}]'></oas-table>
  </div>
</DemoBlock>

访问地址列的完整 URL 远超列宽（长串不可断行）：悬停任一溢出格即可在浮层中查看全文，移开即隐藏。

## 高级能力（advanced 入口）

`@oas-ui/ui/data/table/advanced` 是独立可选入口，提供纯函数 / 列工厂，不注册自定义元素、不引入编辑与表单控件；需要编辑时再组合 `@oas-ui/ui/data/table/edit`。当前包含：

- **透视**：`pivot()` 生成透视矩阵，本入口的 `pivotTable()` 直接产出可喂给 `oas-table` 的 `columns` / `data`（与下节 Pro helper 的纯函数 `pivotMatrix()` 分工不同，见「与 advanced 的取舍」）
- **公式列**：`formulaColumn()` / `compileFormula()`，安全表达式解析（字段、四则、比较、逻辑、`IF` / `ROUND` / `MIN` / `MAX` / `SUM` / `CONCAT` 等），不使用 `eval` / `Function`
- **查询构建器**：`compileQuery()` / `filterRows()`，支持 `and` / `or` 任意嵌套与 `eq` / `contains` / `in` / `between` / `exists` 等算子
- **TSV**：`toTsv()` / `parseTsv()`，用于表格区域导出与粘贴
- **撤销栈**：`createHistory()` 通用命令栈（undo / redo / canUndo / canRedo / subscribe / limit）
- **windowed 数据源助手**：`createWindowedSource()` 接管 `oas-window-request`、补齐短页、中止过期请求；可选 `visual` 适配器接入视觉协议（视觉区间映射取数 + `visual-start` / `visual-total` 自动回写）

> 查询算子的比较/范围按数值处理；文本匹配默认不区分大小写（`caseSensitive: true` 可开启）；`in` / `contains` 对数组字段按任一元素命中；TSV 导出会把单元格内的换行/制表符压成空格。

<DemoBlock title="advanced 入口：透视 + 公式列 + 查询过滤">
  <div style="display:flex;gap:var(--oas-space-4);flex-wrap:wrap;width:100%">
    <div style="flex:1 1 360px;min-width:320px">
      <div style="display:flex;gap:var(--oas-space-2);align-items:center;flex-wrap:wrap;margin-bottom:var(--oas-space-2)">
        <oas-button id="table-advanced-filter" size="small" aria-pressed="false">金额 ≥ 100</oas-button>
        <span id="table-advanced-status" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">全部 6 行</span>
      </div>
      <oas-table aria-label="明细数据示例" id="table-advanced-source" height="240" row-height="32" bordered></oas-table>
    </div>
    <div style="flex:1 1 360px;min-width:320px">
      <p style="margin:0 0 var(--oas-space-2);color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">透视：区域 × 产品（数量求和）</p>
      <oas-table aria-label="透视结果示例" id="table-advanced-pivot" height="240" row-height="32" bordered></oas-table>
    </div>
  </div>
</DemoBlock>

```js
import { filterRows, formulaColumn, pivotTable } from '@oas-ui/ui/data/table/advanced'

const columns = [
  { key: 'region', title: '区域' },
  formulaColumn({ key: 'total', title: '金额', expression: 'amount * qty', align: 'right' }),
]
const rows = filterRows(sales, { field: 'amount', op: 'gte', value: 100 })
const { columns: pivotColumns, data: pivotRows } = pivotTable({
  rows: sales,
  rowField: 'region',
  columnField: 'product',
  valueField: 'qty',
})
```

条件格式规则编辑器与视图配置面板仍由宿主实现；`table/view` 提供持久化适配器。区域选择、撤销/重做与主从详情见下文 Pro 能力第二、三批。

## Pro 能力：条件格式 / 视图 / 选区 / 历史 / 主从

各能力独立 import，按需加载、不污染默认 table：

```ts
import { setConditionalFormat } from '@oas-ui/ui/data/table/format'
import { applyViewState, captureViewState } from '@oas-ui/ui/data/table/view'
import { copyRange, enableRangeSelection } from '@oas-ui/ui/data/table/range'
import { enableHistory } from '@oas-ui/ui/data/table/history'
import { createMasterDetail } from '@oas-ui/ui/data/table/detail'

setConditionalFormat(table, [
  { field: 'amount', op: 'gte', value: 100, style: { color: '#b91c1c', className: 'is-high' } },
])
const saved = captureViewState(table)
applyViewState(table, saved)

enableRangeSelection(table)
enableHistory(table)
createMasterDetail(table, { panel, label: '详情', render: (detail) => `${detail.row.name}` })
```

<DemoBlock title="Pro 能力：格式 / 视图 / 选区 / 历史 / 主从">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;margin-bottom:var(--oas-space-2)">
      <oas-button id="table-pro-format" size="small">高亮金额 ≥ 100</oas-button>
      <oas-button id="table-pro-reset" size="small">恢复视图并清除格式</oas-button>
      <oas-button id="table-pro-range" size="small">选中 A1:B2</oas-button>
      <oas-button id="table-pro-multi" size="small">追加多选区</oas-button>
      <oas-button id="table-pro-cut" size="small">剪切选区</oas-button>
      <oas-button id="table-pro-paste" size="small">粘贴写回</oas-button>
      <oas-button id="table-pro-fill" size="small">序列填充</oas-button>
      <oas-button id="table-pro-save" size="small">保存视图</oas-button>
      <oas-button id="table-pro-load" size="small">恢复视图</oas-button>
      <oas-button id="table-pro-detail-key" size="small">按 key 选 Gamma</oas-button>
      <oas-button id="table-pro-detail-close" size="small">关闭详情</oas-button>
      <oas-button id="table-pro-copy" size="small">复制选区</oas-button>
      <oas-button id="table-pro-undo" size="small">撤销</oas-button>
      <oas-button id="table-pro-redo" size="small">重做</oas-button>
      <span id="table-pro-status" role="status" aria-live="polite" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">—</span>
    </div>
    <oas-table aria-label="Pro 能力示例"
      id="table-pro"
      editable
      row-key="id"
      columns='[{"key":"id","title":"ID","hidden":true},{"key":"name","title":"名称","width":"140px","editable":true},{"key":"team","title":"团队"},{"key":"amount","title":"金额","align":"right","type":"number"}]'
      data='[{"id":"a","name":"Alpha","team":"平台","amount":120},{"id":"b","name":"Beta","team":"数据","amount":80},{"id":"c","name":"Gamma","team":"平台","amount":150},{"id":"d","name":"Delta","team":"设计","amount":40}]'
    ></oas-table>
    <div
      id="table-pro-detail"
      role="region"
      aria-label="行详情"
      aria-live="polite"
      style="margin-top:var(--oas-space-3);min-height:56px;padding:var(--oas-space-3);border:1px solid var(--oas-color-border);border-radius:var(--oas-radius-md);color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)"
    ></div>
  </div>
</DemoBlock>

条件格式规则按数组顺序首个命中生效，支持字段/单元格值/`when` 公式与 `applyTo: 'row'`；视图状态只保存列显隐、顺序、宽度、排序、过滤、分页、分组等结构态，不包含选中与编辑草稿。

### 区域选择与剪贴板（`table/range`）

```ts
import { copyRange, enableRangeSelection, setRangeSelection } from '@oas-ui/ui/data/table/range'

enableRangeSelection(table) // 开启点击/拖拽选区
setRangeSelection(table, { row: 0, col: 'name' }, { row: 2, col: 'amount' })
const tsv = await copyRange(table) // Ctrl/Cmd+C 同效
```

选区内部以**行键 + 列 key** 锚定（建议提供唯一 `row-key`）：排序、过滤、重新渲染后仍跟随原行；公开 `row` 坐标统一为 `data-row-index` 展示集行号（windowed 为全量绝对行号），与 `oas-cell-click` / `oas-edit` 一致。windowed 下离开窗口的行仅不装饰，**逻辑选区保留**，复制/剪切只处理当前已渲染单元格，并支持跨窗口扩展；本地虚拟滚动在展示集结构不变时同样保留离窗锚点，纯单元格编辑不会误清选区；过滤/排序/分页/分组折叠/数据变化后按行键重定位，无法定位则清空，分组头与展开内容使用独立扁平滚动坐标。支持点击、拖拽、Ctrl/Cmd 追加多选区、Ctrl+A 选当前已渲染单元格、方向键/Home/End/PageUp/PageDown、`Shift+方向键` 扩展（到边界时本地虚拟滚动或 `oas-window-request`）、`Esc` 清空与 `Ctrl/Cmd+C` 复制；`Ctrl/Cmd+V` 派发 `oas-range-paste`（detail `{ start, startKey, rows, text }`）。启用后表格内采用 roving tabindex（仅焦点格可 Tab 进入；`grid-navigation` 下由网格统一停靠），并有 `aria-live` 选区播报。column-virtual 下滚出窗口的列在 TSV 中以空列占位，`span-method` 合并列可能缺格。

```ts
import { addRangeSelection, applyRangePaste, cutRange, fillRange, selectByKey } from '@oas-ui/ui/data/table/range'

selectByKey(table, { key: 'a', col: 'name' }, { key: 'c', col: 'age' }) // 按行键选择
addRangeSelection(table, { row: 0, col: 'name' }, { row: 1, col: 'age' }) // Ctrl 追加多选区
const tsv = await cutRange(table) // 复制并清空（uncontrolled）
applyRangePaste(table, 'X\t9\nY\t8', { skipEmpty: true }) // 从活动选区左上角写回
fillRange(table, { mode: 'series', cells: 2 }) // 以方向边界行为源做数值序列填充
```

多选区复制按矩形分块并以空行分隔，`header: true` 只给第一个非空块带表头。事件：`oas-range-change`（活动选区或 `null`）、`oas-range-copy`（含 `selections`）、`oas-range-paste`（含 `startKey`）、`oas-range-write`（`{ kind: 'paste'|'cut'|'fill', changes: [{ key, column, value, oldValue, oldRawValue }] }`，统一供 history 合并成一条撤销事务）。`cutRange` / `applyRangePaste` / `fillRange` 与填充柄在默认非受控模式会直接写回 `data`；设置 `edit-controlled` 后仅派发 `oas-range-write`，由宿主决定是否写回。只需选区/复制而不允许写入时，使用 `edit-controlled` 或不调用写入 API。

### 拖拽填充（填充柄）

区域选择激活后，活动选区**几何**右下角出现**填充柄**（菱形角标，与拖选方向无关）：按住向下/向上/向左/向右拖拽，选区描边实时外扩为预览，松开提交填充。提交与批量粘贴共用同一写回通道——一次拖拽只派发一条 `oas-range-write`（kind `fill`），history 合并为**一条撤销事务**。填充语义自动推导（等价 `fillRange(table, { mode: 'auto' })`）：**源区单值 → 复制**；**数值列 → 按首差递增序列**（`1,5` 拖两格得 `9,13`）；**日期 → 按日步进**（`2026-01-01, 2026-01-04` 拖一格得 `2026-01-07`）；其余文本/布尔列 → **循环平铺源区模式**（`张三,李四` 向下拖两格得 `张三,李四`）。

`Esc` 取消（清空选区且不写入）；拖回源区（无位移）释放 = 无操作。拖拽填充**不做自动滚动**（保护性取舍：拖拽中视口移动会让目标格漂移、增加误写风险）：**本地虚拟滚动**（`height` 开启，全量数据已在本地、仅窗口外行未渲染）下只写当前已渲染行——先滚到目标再拖即可覆盖；**windowed**（服务端只持已装载切片）下未装载区既无本地数据、拖拽期间也不派发 `oas-window-request`，同样只填已装载行，且**不静默扩行**（扩行填充需要新行模板与行键生成语义，不在当前版本）。任一格处于编辑态时手柄不渲染（拖拽填充不得越过编辑草稿）。`fill-handle="false"` 可整体关闭（缺省开启，但仅在已有激活选区时渲染——空表/未启用 range 能力零影响）。触屏（coarse 指针）下手柄命中区放大到 44px、菱形视觉保持小尺寸。颜色经 `--oas-table-fill-handle-color` / `--oas-table-fill-handle-outline` token 出口自定义，缺省主色 + 表面描边，暗色主题自动换档。手柄是**指针专属**入口：v1 没有键盘等价路径，因此对辅助技术以 `aria-hidden="true"` 隐藏（不向读屏暴露一个点不到的 button；`role` / 本地化 `aria-label` 仅作 DOM 标识）；拖拽填充的键盘等价路径暂未提供。

<DemoBlock title="拖拽填充：日期步进 / 数值首差 / 文本循环">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;margin-bottom:var(--oas-space-2)">
      <oas-button id="table-fill-select" size="small">选中前三列前两行</oas-button>
      <oas-button id="table-fill-off" size="small">关闭填充柄</oas-button>
      <oas-button id="table-fill-on" size="small">恢复填充柄</oas-button>
      <span id="table-fill-status" role="status" aria-live="polite" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">按住选区右下角菱形角标向下拖拽</span>
    </div>
    <oas-table aria-label="拖拽填充示例"
      id="table-fill"
      row-key="id"
      columns='[{"key":"id","title":"ID","hidden":true},{"key":"day","title":"日期"},{"key":"seq","title":"序号","align":"right","type":"number"},{"key":"owner","title":"负责人"}]'
      data='[{"id":"r1","day":"2026-01-01","seq":1,"owner":"张三"},{"id":"r2","day":"2026-01-04","seq":5,"owner":"李四"},{"id":"r3","day":"","seq":0,"owner":""},{"id":"r4","day":"","seq":0,"owner":""},{"id":"r5","day":"","seq":0,"owner":""}]'
    ></oas-table>
  </div>
</DemoBlock>

`fillRange(table, { mode: 'auto', direction, cells, source })` 是同一语义的程序化通道；拖拽柄内部即调用它提交。

### 撤销/重做（`table/history`）

```ts
import { enableHistory, redo, undo } from '@oas-ui/ui/data/table/history'

enableHistory(table) // 记录非受控 oas-edit（依赖 detail.oldValue）；焦点在表格内时 Ctrl/Cmd+Z / Shift+Z / Y
undo(table)
redo(table)
```

`oas-edit` 新增 `oldValue`（字符串）与 `oldRawValue`（编辑前原始形态，number / boolean / string[] 等，撤销按原类型回写）。历史按 `oas-edit.detail.key` 定位数据行（`rowIndex` 是可见行坐标，排序/过滤后会漂移），因此建议配置稳定唯一的 `row-key`。无 `row-key` 时仅在无排序/过滤/分页场景按 `rowIndex` 回退；编辑行键字段且新旧值不唯一时仍会入栈，但撤销可能无法唯一定位（静默不写）。树形子行按 `children` 递归定位。`edit-controlled` 与 windowed 模式的数据归宿主，本能力不自动记录；`enableHistory(table, { windowed: true })` 可显式开启当前切片内撤销。历史变化派发 `oas-history-change`（`detail: { canUndo, canRedo }`）。

```ts
import { recordHistory, withHistoryBatch } from '@oas-ui/ui/data/table/history'

recordHistory(table, { undo: () => restoreA(), redo: () => restoreB() }) // 受控场景显式记录
withHistoryBatch(table, () => {
  recordHistory(table, { undo: undoA, redo: redoA })
  recordHistory(table, { undo: undoB, redo: redoB })
}) // 合并为一条撤销：undo 逆序、redo 正序
```

`oas-range-write`（paste/cut/fill）默认按 changes 合并为一条事务；`options.rangeWrites = false` 可关闭。

### 主从详情（`table/detail`）

```ts
import { createMasterDetail } from '@oas-ui/ui/data/table/detail'

const detail = createMasterDetail(table, {
  panel: document.querySelector<HTMLElement>('#order-detail')!,
  label: '订单详情',
  emptyText: '点击行查看详情',
  render: (detail) => `${detail.row.name} · ${detail.row.amount}`,
})
const controller = new AbortController() // 取消等待用：controller.abort() 主动取消挂起的等待
detail.select(0) // 按可见行下标选中；null 清空
detail.selectByKey('c') // 按行键选中（含树形子行；未渲染也保留；默认未命中不等待）
detail.selectByKey('z', { waitForRow: true, signal: controller.signal }) // 显式等待：未命中挂起，data 回填后落地一次
detail.close() // 触发 onClose 一次
detail.destroy()
```

点击行渲染到宿主面板（面板内容由 helper 全量管理，布局/关闭按钮建议放在面板外；建议每张表一个实例），选中行以 `tr[data-detail-selected]` 高亮；`Enter` 打开当前焦点行、`Esc` 关闭并回到原行（启用 range 且存在选区时，表格内第一次 Esc 先清选区）。`data` 变化（含行内编辑回写）按行键刷新详情，选中行消失则清空（刷新不派发 `oas-detail-change`，仅选中变化派发）；windowed 换窗不等于删除，选中与面板保留，明确删除时由宿主调用 `close()`。多实例时 Esc 只关闭**最近激活**的实例，该实例关闭/销毁后回退到仍选中的上一个实例；`closeOnEscape: false` 可禁用 Esc，`onClose` 仅在真正关闭时回调一次。`oas-detail-change`（detail 为 `{ row, key, rowIndex }` 或 `null`；`rowIndex` 为当前渲染窗口下标，稳定身份请用 `key`）。

`selectByKey()` 默认（无选项）在 windowed 生效（`windowed` 属性在场且 `total` 为有限数、截断后 `> 0`；`total` 缺失、非法或截断后为 0 按普通模式）但键未装载时保持现状：不改选中/面板、零事件（无可见等待）；普通模式下键不存在仍清空选中。传入 `{ waitForRow: true }` 后任何模式下未命中都挂起等待 `data` 到达：本次挂起调用不直接改选中/面板、不派发 `oas-detail-change`，`data` 到达并命中后落地一次并派发一次 `oas-detail-change`。等待期间既有选中仍随 `data` 刷新（行对象/面板更新，离窗时 `rowIndex=-1`），不重复派发选中变化。等待没有超时，也没有等待失败事件：键始终不到达时会保持等待。等待只由 `data` 命中、显式取消或 `signal` abort 结束——模式、`windowed` 属性、`total` 变化与 MutationObserver 批次不参与终止；普通模式 `data` 删除选中行时 `onClose` 照常触发，但等待不被清除，等待键随后到达仍落地。`close()`、`select()`、行/单元格点击、`Enter`、`Esc`、`destroy()`、`row-key` 变化或再次 `selectByKey()`（新键覆盖旧等待）都会取消等待，取消不补派发等待键的选中事件。传入 `{ signal }`（`AbortSignal`）可在等待期间主动取消：已 aborted 的信号不建立等待（回落默认语义）；等待中 abort 只取消等待，不改选中/面板、不派发事件；自然落地后 abort 无副作用。无选中时仅**本实例表格/面板内**的 `Esc` 取消等待（不注册 window 全局兜底，也不抢多实例「最近激活」标记），并让位 `defaultPrevented`、输入控件与同表其它活动实例；`closeOnEscape: false` 时完全不响应 Esc，启用 range 且存在活动选区时，表格内第一次 Esc 先清选区、等待保留。

### 视图持久化适配器（`table/view`）

```ts
import { saveViewState, loadViewState } from '@oas-ui/ui/data/table/view'

const localStorageAdapter = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
}
saveViewState(table, localStorageAdapter, 'orders-view') // 第三参可指定 key；写入 { version: 1, state }
loadViewState(table, localStorageAdapter, 'orders-view') // 缺省/坏 JSON/version!=1/字段类型非法时返回 false 且不改表格
```

适配器由宿主注入（localStorage / sessionStorage / 服务端均可），保存 `{ version: 1, state }`，不含选中与编辑草稿；保存只要求 `setItem`，读取要求 `getItem`，多表可用第三参隔离 key。恢复是**完整快照语义**：快照未包含的排序/过滤/列宽等旧状态会一并清除；`captureViewState` / `applyViewState` 负责结构态捕获与恢复。

### windowed 数据源助手

```ts
import { createWindowedSource } from '@oas-ui/ui/data/table/advanced'

const source = createWindowedSource(table, {
  fetchRows: async ({ start, end, signal }) => api.list({ start, end, signal }),
})
// source.refresh() / source.destroy()
```

监听 `oas-window-request`，中止过期请求并回填 `data` / `window-start` / `total`；满足 windowed 协议，不引入运行时依赖（需配合 `height` 开启虚拟滚动）。`windowSize` 应不大于服务端单次返回上限；服务端单次返回不足时自动向后补齐同一窗口（按实际返回行数计覆盖）。`fetchRows` 返回裸数组时必须提供 `total`（options 或表格 `total` 属性），否则 windowed 不激活。**每元素一个 source 实例**——同一元素重复创建会双监听双取数（每次重复创建 dev 提示一次并照常返回新实例），请先 `destroy()` 再重建（destroy 后重建无告警）。

每次处理 `oas-window-request` 时，覆盖判定都读表格**当前切片**（`window-start` + `data` 长度，有限数、截断、最小 0 的半开区间），不缓存自身装载状态：宿主外部清空/替换 `data` 或切换 `window-start` 后，同窗口请求会重新拉取；在途标记去重、回写回声抑制、`refresh()` 强制重拉、`destroy()` 中止过期请求与构造首拉行为不变。`fetchRows` 同步抛错与 Promise rejection 走同一失败路径：清在途标记并派发一次 `oas-window-error`（detail `{ start, end, error }`，`bubbles` + `composed`），之后同窗口可重试；过期失败不会清掉新请求的在途标记。不自动重试，也不改表格 `oas-window-request` 的派发。

#### 视觉适配器（可选 `visual`，配合视觉协议）

切片含行内嵌展开内容、或切片前已有展开行时，事件 `start` / `end` 只是夹取猜测（可视窗口与切片不相交时取不到真正可见的行）。传入 `visual` 适配器让助手接入可选视觉协议（见上文），由宿主单源布局驱动取数与视觉属性：

```ts
import { createWindowedSource } from '@oas-ui/ui/data/table/advanced'

// 宿主单源：全量哪些行带展开槽位（每 25 行一个）
const EXPANDED = new Set([0, 25, 50, 75, 100])
const DATA_TOTAL = 10000
const slotOf = (i: number) => i + [...EXPANDED].filter((e) => e < i).length

const source = createWindowedSource(table, {
  fetchRows: async ({ start, end, signal }) => api.list({ start, end, signal }),
  total: DATA_TOTAL,
  visual: {
    // 初始化与每次响应回填时都会被调用：返回当前快照（现算现回，不得缓存请求时旧值）
    getGeometry: (dataStart: number) => ({ start: slotOf(dataStart), total: DATA_TOTAL + EXPANDED.size }),
    // 请求时把可视窗口的视觉区间映射回数据取数区间（须有限且 end > start）
    getDataRange: (visualStart: number, visualEnd: number) => {
      let lo = Infinity
      let hi = -Infinity
      for (let i = 0; i < DATA_TOTAL; i++) {
        const s = slotOf(i)
        const len = EXPANDED.has(i) ? 2 : 1
        if (s + len <= visualStart || s >= visualEnd) continue
        if (i < lo) lo = i
        if (i + 1 > hi) hi = i + 1
      }
      return { start: Math.max(0, lo - 8), end: Math.min(DATA_TOTAL, hi + 8) }
    },
  },
})
```

时序契约：初始化与**每次响应回填**都重新调用 `getGeometry(dataStart)`（请求与响应之间宿主改变展开布局时用回填时最新快照），回填在 `writing` 内原子写 `window-start` + `visual-start` + `data`、其外写 `total` + `visual-total`——与本次响应同一快照，回声抑制不自拉取。请求事件带有效 `visualStart` / `visualEnd` 时按 `getDataRange` 映射，映射结果与事件数据区间取**并集**（事件 `start` / `end` 永远携带键盘目标行与视口缓冲 margin，不被映射裁剪或覆盖吞掉；无视觉字段或协议未生效时回落事件 `start` / `end`）。协议生效后展开由宿主完全控制：监听 `oas-expand` 回写 `expanded` / `data` / 视觉属性（本地点击展开钮只派发事件，不修改 `expanded`），禁止双写。

失败语义：映射非法（非有限 / end ≤ start / `getDataRange` 同步抛错）不 fetch、不残留在途标记、派发一次 `oas-window-error`（detail `{ start, end, visualStart, visualEnd, error }`，含视觉区间与原始数据区间）；geometry 非法（非有限、start<0、total≤0、start>total、total<数据 total，total 按表格同口径截断后比较）不写错误视觉属性（陈旧 `visual-start` / `visual-total` 移除、表格整体回落当前模型），数据照常回填并走同一失败事件——降级后表格请求携带的是本地口径视觉字段，助手不再映射（按事件 `start` / `end` 原样取数，不按宿主全局布局拉错行）。两种失败的恢复语义相同：**新窗口**事件可重试；**同窗口**推荐调用 `source.refresh()` 强制重拉（表格 winReq 同窗口去重与已装载覆盖判定可能吞掉同窗口重试）；初始同步配置错误直接抛给调用方（不写任何属性、不挂监听）。不传 `visual` 不写任何视觉属性，既有行为逐值不变。

## 三档用法选择指南

table 按消费方式分三档，按「谁负责渲染」选择，不要逐格混用：

<!-- markdownlint-disable MD051 -->
<!-- MD051 校验不了下面两条 fragment：标题里的 "/" 在 VitePress 的 slugify 下会变成 "-"
     （id 已比对构建产物 dist HTML 核实），而 markdownlint 的 github-slugger 直接删掉
     "/"——两套算法在含斜杠的标题上结果不同，以站点实际渲染的 id 为准 -->

| 档位 | 入口 | 适用场景 | 边界（谁负责什么） |
| --- | --- | --- | --- |
| 开箱即用 | 默认组件 `data/table` | 标准 UI 场景：默认表格外观 + 全套内建行为（排序/过滤/分页/编辑/选择/键盘导航） | 容器与行为全由组件负责——外观定制走列配置、主题 token 与既有插槽 |
| 自定义外观 | `structural-render` 七槽 | 要接管**结构**（包 wrapper、加 class、挂监听、清空自渲染），但保留组件的数据与行为 | 容器与行为仍由组件负责：默认装配后调用钩子、行为/A11y/事件照旧，接管的是 td/tr/th 本体（见[结构级渲染](#结构级渲染-structural-render-入口-注册型-l3)） |
| 只要数据与状态 | `@oas-ui/ui/data/table/model` | 渲染完全自理（任意框架 / Canvas / SSR 快照 / worker / 程序化驱动），只要行模型计算结果 | **交互与 A11y 由你负责**：组件的排序/分页/展开交互、键盘可达、ARIA 同步都不存在——拿到的是纯函数管道的输出（见[headless 数据层](#headless-数据层-data-table-model-helper-型-l3)） |

<!-- markdownlint-enable MD051 -->

三档共用同一份行模型管道（同一输入 → 同一行集与行序）；选定档位后，组件形态内的**数据获取方式**（外部分页 / server 行模型 / windowed / 宿主自管）另见上方[服务端数据方案选用决策表](#服务端数据方案选用决策表)。

## 结构级渲染（structural-render 入口，注册型 L3）

`@oas-ui/ui/data/table/structural-render` 提供**结构级**单元格/行渲染钩子——列定义的 `render` 只能定制单元格**内容**，本能力接管**结构**（td/tr/th 本体）：包 wrapper、加 class、挂监听、清空后全自定义——「内容级 render 管不了结构」的补位通道（形态取舍见契约段末）。按需 import 注册，默认 table 链零增量：

```ts
import '@oas-ui/ui/data/table/structural-render'
// 之后给任意 oas-table 实例挂 hooks（property 通道，函数不落 attribute）：
table.structuralRenderers = {
  bodyCell: ({ el: td, row, column, api }) => { /* 正文数据单元格：默认内容与装饰链完成后调用 */ },
  bodyRow: ({ el: tr, row, rowIndex, api }) => { /* 正文数据行：默认装配完成后调用 */ },
  headerCell: ({ el: th, column, api }) => { /* 表头叶子单元格；多级表头组列不进 v1 */ },
  headerRow: ({ el: tr, api }) => { /* thead 每一行（扁平/多级） */ },
  empty: ({ el, api }) => { /* 空态容器 td：默认文案装配后调用；清空后全自定义 */ },
  loading: ({ el, text, api }) => { /* loading 行 tr：默认行结构装配后调用；text 为内置文案 */ },
  pagination: ({ el, current, pageCount, total, pageSize, api }) => { /* 分页器：默认装配后调用；api.gotoPage 跳页 */ },
}
```

### 七槽总表

| 槽名 | ctx 字段 | 调用时机 | 默认不注册时 |
| --- | --- | --- | --- |
| `bodyRow` | `el: HTMLTableRowElement` · `row` · `rowIndex` · `api` | 正文数据行默认装配（勾选/拖拽/展开/单元格/行事件）完成后；全量渲染 + 虚拟滚动帧（窗口行重建时逐行调） | 行为逐字节不变 |
| `bodyCell` | `el: HTMLTableCellElement` · `row` · `rowIndex` · `column` · `api` | 单元格默认内容与装饰链（edit/format/range）完成后；全量渲染 + 虚拟滚动帧 + paintCell 局部恢复 | 行为逐字节不变 |
| `headerRow` | `el: HTMLTableRowElement` · `api` | thead 每一行（扁平/多级表头）append 后；仅全量渲染 | 行为逐字节不变 |
| `headerCell` | `el: HTMLTableCellElement` · `column` · `api` | 表头叶子单元格 append 后（组列不调）；仅全量渲染 | 行为逐字节不变 |
| `empty` | `el: HTMLElement`（空态容器 td）· `api` | 空态早退出口（`display` 为空且非 windowed）；默认内容（slot="empty" 插槽 → `empty-text` → 内置文案）装配后调用 | 空态逐字节不变 |
| `loading` | `el: HTMLTableRowElement` · `text: string`（内置文案，宿主自渲染可复用）· `api` | loading 早退出口（宿主 `loading` 属性或 server 行模型在途态）；默认行结构（`part="loading-row"` + 全宽 td + 旋转指示 + 文案）装配后调用 | loading 行逐字节不变 |
| `pagination` | `el: HTMLElement`（默认装配的 oas-pagination）· `current` · `pageCount` · `total` · `pageSize` · `api`（含 `gotoPage`） | 每轮全量渲染的分页器装配后（**含 loading/empty 早退路径**——分页器与行数据无关）；分页未开启不调；虚拟滚动帧不重调 | 分页器逐字节不变 |

所有槽位共同点：**默认装配后调用**（默认内容/事件/能力装饰已就位，装饰在内、结构在外）；**未注册零调用零漂移**（能力未 import 时挂接点判空跳过，ctx 连同 api 对象都不构造——默认链零增量）；钩子抛错被守卫捕获（同槽同错 devWarn 一次、渲染继续）。

### ctx.api 操作面

七槽 ctx 携带 `api`（分页器槽为 `TableStructuralPaginationApi`，多一个 `gotoPage`）——只读状态查询 + 受控操作，全部走组件既有公开/受控通道（属性读/属性写/既有事件），**不暴露私有状态**；读取恒为调用时刻的最新值（选择局部补丁等不重跑钩子的路径下依然准确）：

```ts
table.structuralRenderers = {
  bodyCell({ el: td, row, column, api }) {
    if (column.key !== 'probe') return
    // 行选择态查询：selected 属性实时判定（空串恒 false）
    api.isSelected(String(row.id)) // => boolean
    // 行内编辑态查询：编辑能力未注册 / 无进行中编辑恒 false；columnKey 缺省 = 限行不限列
    api.isEditing(String(row.id)) // => boolean
    api.isEditing(String(row.id), 'name') // => boolean（限行限列）
    // 树行展开/折叠切换：写 expanded 属性 + 派发 oas-expand（visual-proto / windowed 树形
    // 模式下与内置展开钮同口径——只上报意图，本地不写 expanded，由宿主回写）
    api.toggleExpand(String(row.id))
  },
  pagination({ el, current, pageCount, api }) {
    // 跳页：写 current 属性（与内置分页器 oas-change 同通道）；超页由既有钳制写回归位，
    // 非有限数（NaN / ±Infinity）no-op；server 行模型下与内置翻页同语义（触发宿主重新取数）
    api.gotoPage(Math.min(current + 1, pageCount))
  },
}
```

api 边界速查：`isSelected('')` 恒 false；`isEditing('')` 恒 false（编辑 DOM 标记读渲染态，编辑被取消后回落）；`toggleExpand('')` 为 no-op（不写属性不派事件）；`gotoPage` 与 current 属性同值时跳过写，入参按整数截断（小数截断到整数页）。

### 槽位接管与既有能力的交互边界

- **虚拟滚动**：`bodyRow` / `bodyCell` 随窗口化滚动**重建**逐帧重调（监听随元素销毁，跨元素状态宿主自管）；`empty` / `loading` / `pagination` 只在全量渲染出口调用，滚动帧不重调。替换模式自担 a11y：不得移除 `role` / `tabindex`。
- **编辑**：进编辑清空 td（结构装饰随之销毁），提交未变更/取消走 `paintCell` 局部恢复——恢复默认内容后 `bodyCell` 自动重跑，装饰自动回来；接管者若在钩子外持 td 引用，编辑重建后引用即失效（以 `ctx.el` 为准）。`api.isEditing` 读渲染 DOM 的编辑标记，与进/出编辑同步，不依赖编辑能力内部状态。
- **选择**：勾选走**局部补丁**（只就地更新 `data-selected` 与复选框态，不重建行、不重跑钩子）——把选中态烘进自建 DOM 的接管在勾选后会过期；需要实时选中态时在交互时刻调 `api.isSelected`（属性实时读，永远新鲜）。
- **打印**：loading 行默认**不进纸面**（print 规则按 `tr:has(td.loading)` 反查）——`loading` 槽接管后请保留 td 的 `loading` 类名，否则该规则不再命中、在途态会被打印出来；`empty` / `pagination` 槽接管内容照常进纸面（空态/分页器是终态输出的一部分）。
- **windowed**：数据未装载时 `display` 为空**不属空态**（total>0，渲染全量占位而非空态文案）——`empty` 槽不调；树形懒装载/视觉协议模式下 `api.toggleExpand` 只派 `oas-expand` 上报意图，展开状态由宿主回写（与内置展开钮同口径）。
- **异常策略**：钩子抛错被守卫捕获、devWarn 一次（同槽同错去重）并跳过该槽，表格渲染继续不白屏；宿主修复钩子后下一轮渲染自动恢复。

**契约纪律**：钩子在元素**默认装配完成后**调用（默认内容、行事件、edit/format/range 装饰链全部就位，装饰在内、结构在外；grid 语义/ARIA 收尾在整轮渲染末统一补齐——钩子里读 `role=gridcell` 等属性拿到空属正常，统一在 thead/tbody 挂载后调用，`el.parentElement` 可用）；tr/td 随窗口化滚动**重建**，监听随元素销毁——跨元素状态宿主自管；每轮渲染现读 property，运行时替换 hooks 下一轮即生效（能力晚注册前已赋的值自动生效，无需重赋）；替换模式（清空 `el` 自渲染）**不得移除 `role` / `tabindex`**（gridcell 网格语义）；`rowIndex` 与 `data-row-index` 同口径（windowed 为绝对数据行号）。

**覆盖边界（负面清单）**：`bodyRow` 只作用于数据行——分节头（group-by）、展开内容、合计、空态/loading/占位行不调；`bodyCell` 只作用于数据列 td——勾选列、拖拽列、行尾展开钮列、列虚拟化占位格、被 span-method 声明覆盖的格不调（序号列/操作列/树形 toggle 首列/合并格照调）；`headerCell` 只叶子列（多级组列、拖拽/全选/展开 th 不调）；`headerRow` 为 thead 每一行；`empty` 只在真空态出口调（windowed 未装载不属空态、loading 在途不属空态）；`loading` 只在 loading 早退出口调（宿主 `loading` 属性或 server 在途态）；`pagination` 只在分页开启时调，未开启连默认分页器都不渲染。

**交互注意**：① 合并列——bodyCell 在合并删格前调用，被吞 td 上的包裹白做；同值合并判定用钩子改写前的原始显示值（宿主把合并列渲染成图标/加包裹不影响合并分组）；② 编辑——进编辑清空 td、提交未变更/取消走 paintCell 局部恢复，恢复默认内容后 bodyCell 自动重跑（结构装饰自动回来）；③ 选择补丁——patchSelection 只就地更新 `data-selected` 不重跑钩子（从 `el` 读状态是最新的；把选中态烘进自建 DOM 的状态补丁路径不刷新）；④ 表头排序委托——thead 点击直通内置排序，钩子注入可点控件会与内置排序同发，自建排序 UI 需自行 `stopPropagation`；⑤ 异常策略——钩子抛错被守卫捕获、devWarn 一次（同槽同错去重）并跳过该槽，表格渲染继续不白屏，修复后下一轮自动恢复。形态取舍：依赖框架协调器的「组件整体替换」方案不可直译为命令式 DOM；headless 表格即「渲染全权归宿主」；渲染器实例生命周期是重 DOM 复用时代的细粒度优化——本库 tr/td 随窗口重建，「默认装配后调用 + 每轮现读」的粗粒度模型等价覆盖。

<DemoBlock title="结构级渲染：状态列包色点 + 表头追加提示 + 行点击徽标（先 import structural-render 注册能力）">
  <oas-table aria-label="结构级渲染示例" id="table-structural" height="220" row-height="32" bordered></oas-table>
</DemoBlock>

```ts
// 注册型 L3：静态 import 即激活（页面脚本顶层；按需项目显式 import 同一子路径）
import '@oas-ui/ui/data/table/structural-render'
import type { OASTable } from '@oas-ui/ui'

const STATUS_COLOR: Record<string, string> = { ok: 'var(--oas-color-success)', pending: 'var(--oas-color-warning)', off: 'var(--oas-color-text-tertiary)' }

// 实际接线在页面 <script setup> 的 onMounted 里（此处为节选）。数据走 attribute（pre-upgrade 安全）；
// structuralRenderers 是 property 通道，用 whenDefined 守卫防「未升级元素 expando 遮蔽」：
const t = document.getElementById('table-structural') as OASTable
t.setAttribute('columns', JSON.stringify([
  { key: 'name', title: '任务' },
  { key: 'owner', title: '负责人' },
  { key: 'status', title: '状态' },
]))
t.setAttribute('data', JSON.stringify([
  { name: '发布准备', owner: '张三', status: 'ok' },
  { name: '评审排队', owner: '李四', status: 'pending' },
  { name: '已归档', owner: '王五', status: 'off' },
  { name: '回归通过', owner: '赵六', status: 'ok' },
]))
customElements.whenDefined('oas-table').then(() => {
  t.structuralRenderers = {
  // 结构级：状态列 td 包「色点 + 文字」（内容级 render 做不到的 td 本体包裹）
  bodyCell({ el: td, column, row }) {
    if (column.key !== 'status') return
    const dot = document.createElement('i')
    dot.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${STATUS_COLOR[String(row.status)] ?? 'currentColor'}`
    td.prepend(dot)
  },
  // 表头叶子单元格追加排序提示
  headerCell({ el: th }) {
    const hint = document.createElement('span')
    hint.textContent = ' ⇅'
    hint.style.opacity = '0.45'
    th.append(hint)
  },
  // 行级：点击行首格打徽标（结构挂监听示例；行重建后监听随旧 tr 销毁）
  bodyRow({ el: tr }) {
    tr.addEventListener('click', () => {
      const cell = tr.querySelector('td')
      if (!cell) return
      const old = cell.querySelector('.row-badge')
      if (old) {
        old.remove()
        return
      }
      const badge = document.createElement('oas-tag')
      badge.className = 'row-badge'
      badge.setAttribute('size', 'small')
      badge.textContent = '✓'
      cell.prepend(badge)
    })
  },
  }
})
```

> 行重建监听随旧 tr 销毁是契约的一部分（虚拟滚动下不要指望监听常驻）；跨行/跨渲染状态请挂在表格事件（`oas-row-click` 等）或宿主框架层。

<DemoBlock title="ctx api 查询：bodyCell 接管「行状态」列，点按钮实时读该行选中/编辑态（isSelected / isEditing）">
  <oas-table aria-label="单元格状态查询示例" id="table-structural-api" checkable editable row-key="id" height="200" row-height="36" bordered></oas-table>
  <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 8px 0 0">
    最近查询：<span id="table-structural-api-feedback">—</span>（勾选行 / 双击「任务」格进编辑后再点按钮，结果实时变化）
  </p>
</DemoBlock>

```ts
// 实际接线在页面 <script setup> 的 onMounted 里（此处为节选）：
// bodyCell 接管 probe 列为「查该行状态」按钮——点击时经 ctx.api 实时查询，
// 不把状态烘进 DOM（勾选走局部补丁不重跑钩子，烘焙态会过期；api 读取永远新鲜）
import type { OASTable } from '@oas-ui/ui'

const t = document.getElementById('table-structural-api') as OASTable
const fb = document.getElementById('table-structural-api-feedback') as HTMLElement
t.setAttribute('columns', JSON.stringify([
  { key: 'name', title: '任务', editable: true },
  { key: 'owner', title: '负责人' },
  { key: 'probe', title: '行状态' },
]))
t.setAttribute('data', JSON.stringify([
  { id: 't1', name: '发布准备', owner: '张三' },
  { id: 't2', name: '评审排队', owner: '李四' },
  { id: 't3', name: '回归验证', owner: '王五' },
]))
customElements.whenDefined('oas-table').then(() => {
  t.structuralRenderers = {
    bodyCell({ el: td, row, column, api }) {
      if (column.key !== 'probe') return
      td.textContent = ''
      const btn = document.createElement('oas-button')
      btn.setAttribute('size', 'small')
      btn.textContent = '查该行状态'
      // 查询结果渲染在按钮旁的独立容器（按钮保持可复点——api 每次点击实时重查）
      const result = document.createElement('span')
      result.className = 'probe-result'
      btn.addEventListener('click', () => {
        const key = String(row.id)
        const picked = api.isSelected(key) // selected 属性实时判定
        const editing = api.isEditing(key) // 编辑 DOM 标记实时判定
        result.textContent = ''
        const tag = document.createElement('oas-tag')
        tag.setAttribute('type', picked ? 'success' : 'default')
        tag.textContent = picked ? '已选' : '未选'
        result.append(tag, document.createTextNode(' '))
        const editTag = document.createElement('oas-tag')
        editTag.setAttribute('type', editing ? 'warning' : 'default')
        editTag.textContent = editing ? '编辑中' : '未编辑'
        result.append(editTag)
        if (fb) fb.textContent = `行 ${key}：选中=${picked ? '是' : '否'} · 编辑中=${editing ? '是' : '否'}`
      })
      td.append(btn, result)
    },
  }
})
```

> api 是**调用时刻**的查询接口：勾选/编辑变化不重跑钩子（局部补丁/编辑清空 td），但 `isSelected` / `isEditing` 在下一次调用时读到的一定是当前属性与渲染态——把状态烘进自建 DOM 会过期，交互时刻查询不会。

## Pro helper（按需引入）

table 的数据加工能力另有 3 个 **纯函数 helper 子路径**：与组件分开按需引入，运行闭包零组件运行时、零 core、零 i18n，不进 L1 / CDN 分包（`table` 默认入口与组件本体一行不动），显式 import 才进入构建产物。

```ts
// 透视：行列分组 + 聚合 + 可选合计
import { pivotMatrix } from '@oas-ui/ui/data/table/pivot'
// 值格式化：数值 / 日期 / 文本 / 自定义
import { createFormatter } from '@oas-ui/ui/data/table/value-format'
// 查询：过滤树 + 稳定排序 + 分页 + 不可变查询状态
import { applyQuery, createQueryState } from '@oas-ui/ui/data/table/query'
```

**与 `@oas-ui/ui/data/table/advanced` 的取舍**：`advanced` 是**组件内注册能力**（`oas-table` 的列工厂 / 查询构建 / 公式列等，随表格一起工作）；上面这三件是**纯函数宿主侧变换层**——不接触组件实例，输入普通数组、输出普通数据，适合在数据进入表格前自行加工（或渲染到图表 / 导出）。两者互不依赖，按需只引所需的那一层。

**`pivotMatrix(rows, spec, options?)`**：输出与 UI 无关的二维矩阵 `{ rowHeaders, columnHeaders, cells, valueLabels, grandRow?, grandColumn?, grandTotal? }`。`spec.rows` / `spec.columns` 为字段路径数组（支持 `a.b` 点号路径，按数组顺序分层），`spec.values` 每项 `{ field, aggregate: 'sum' | 'count' | 'avg' | 'min' | 'max', alias? }`；`totals: true`（`spec.totals` 或第三参 `options.totals`）追加合计行 `grandRow`（逐叶子列）、合计列 `grandColumn[行分组][指标序号]` 与全表合计 `grandTotal[指标序号]`。`cells[行分组][叶子列]` 中的 `null` 表示该组合无有效数据；空值（`null` / `undefined` / `''`）不参与任何聚合，`count` 统计非空值（含非数值字符串），其余聚合只用有限数值；`rows` / `columns` 传空数组时对应轴退化（单行分组 / 单列汇总）。行分组、列分组按首次出现顺序，值指标按 `values` 顺序，输入行与 spec 不被修改。

```ts
const matrix = pivotMatrix(sales, {
  rows: ['region'],
  columns: ['product'],
  values: [
    { field: 'amount', aggregate: 'sum', alias: '销售额' },
    { field: 'amount', aggregate: 'count', alias: '订单数' },
  ],
  totals: true,
})
// 叶子列 = 列组合 × 指标，按列组合优先展开；列头 = columns 字段层级 + 指标层
```

<DemoBlock title="pivot：区域 × 产品透视（含合计行 / 合计列）">
  <oas-table aria-label="透视表助手示例" id="table-pivot-helper" row-height="32" bordered></oas-table>
</DemoBlock>

**`createFormatter(spec)`**：返回 `(value, row?) => string`，`spec` 四选一：

- `{ type: 'number', precision?, group?, percent?, prefix?, suffix? }`：`precision` 小数位（0-20，缺省保留原精度）、`group` 千分位、`percent` 乘 100 并默认补 `%`
- `{ type: 'date', pattern? }`：预设 `YYYY-MM-DD`（缺省）/ `datetime` / `time`，或 token 模板（`YYYY` `YY` `MM` `DD` `HH` `mm` `ss`，兼容 `yyyy` / `yy` / `dd`），本地时区；接受 `Date` / epoch 毫秒 / ISO 字符串
- `{ type: 'text', ellipsis? }`：按码点截断并追加 `…`
- `{ type: 'custom', format: (value, row) => string }`：自行拼文本，可用整行数据

空值（`null` / `undefined`）统一输出空串；数值 / 日期非法时回落 `String(value)`；非法 spec（未知 `type`、类型不符的选项）回落 `String(value)` 并 `devWarn` 一次，`custom` 抛错时同一实例只告警一次并回落。

<DemoBlock title="value-format：列渲染联动（金额 / 百分比 / 日期 / 文本省略）">
  <oas-table aria-label="值格式化示例" id="table-value-format" row-height="34" bordered></oas-table>
</DemoBlock>

**`applyQuery(rows, query)` / `createQueryState(init?)`**：`query = { filter?, sort?, page? }`，按 **filter → sort → page** 顺序处理并返回新数组。`filter` 为 `{ combinator: 'and' | 'or', filters }` 递归组，叶条件 `{ field, op, value?, caseSensitive? }`，算子 `eq` / `neq` / `contains` / `startsWith` / `endsWith` / `gt` / `gte` / `lt` / `lte` / `in` / `between` / `empty` / `notEmpty`（文本默认不区分大小写，数值比较不做 `null` → `0` 误判，数组字段按任一元素命中）；空 `and` 组恒真、空 `or` 组恒假。`sort` 为 `{ field, dir }[]`，显式稳定排序、空值恒排末尾。`page = { current, pageSize }`，`current` 小于 1 按 1、`pageSize` 非正数视为不分页、越界返回空数组。`createQueryState()` 提供不可变 update helper（`setFilter` / `addSort` / `setPage`，均返回新对象），`state.query` 聚合快照可直接喂给 `applyQuery`。

```ts
let state = createQueryState({ page: { current: 1, pageSize: 10 } })
state = state
  .setFilter({ combinator: 'and', filters: [{ field: 'amount', op: 'gte', value: 100 }] })
  .addSort('due', 'desc')
const visible = applyQuery(orders, state.query)
```

<DemoBlock title="query：本地过滤 / 排序 / 分页（applyQuery + createQueryState）">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;align-items:center;margin-bottom:var(--oas-space-2)">
      <oas-button id="table-query-high" size="small" aria-pressed="false">金额 ≥ 300</oas-button>
      <oas-button id="table-query-sort" size="small" aria-pressed="false">到期日倒序</oas-button>
      <oas-button id="table-query-next" size="small">下一页</oas-button>
      <span id="table-query-status" role="status" aria-live="polite" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">—</span>
    </div>
    <oas-table aria-label="查询助手示例" id="table-query-helper" row-height="32" bordered></oas-table>
  </div>
</DemoBlock>

> 三个 helper 都是纯函数（不读写 DOM、不注册自定义元素），可在 SSR / Node 里直接调用；与 `advanced` 入口的 `pivot()` / `compileQuery()` 互不依赖：advanced 版直接产出 `oas-table` 的 `columns` / `data` 与表格内部过滤通道，这三个子路径分别输出矩阵、展示文本与查询状态。体积（gzip，2026-11-03 首档实测）：pivot 1276 B / value-format 1899 B / query 1818 B。

## headless 数据层（data/table/model，helper 型 L3）

只想要行模型的计算结果、渲染完全自理（任意框架 / Canvas / SSR 快照 / worker / 程序化驱动）时，按需引入 `@oas-ui/ui/data/table/model`：一条零 DOM 依赖、零副作用的行模型纯函数管道——**过滤 → 排序 → 分页切片 → 分组 → 展平 → 可见集**，一次算齐全部派生值。

**与组件形态同源**：`oas-table` 组件内部的行变换（过滤/排序/分页/分组/树展开）调用的就是同一份实现（组件壳层只负责读属性、写回属性与 DOM 渲染）。把同一份 `columns` / `data` / 过滤值 / 排序状态喂给组件或 `computeRowModel`，得到的行集与行序完全一致——不会各算各的。

```ts
import { computeRowModel } from '@oas-ui/ui/data/table/model'

const model = computeRowModel({
  data: rows,
  columns: [{ key: 'name' }, { key: 'age', type: 'number' }],
  sorters: [{ key: 'age', order: 'desc' }],          // 多列排序按数组顺序决定优先级
  filters: { name: '张' },                            // 同 filter-values 语义（filterMatch 列契约生效）
  pagination: { current: 1, pageSize: 10 },           // total 在场 = 外部分页口径（只排序不切片）
  grouping: { by: 'dept' },                           // 可选：按字段值分节
  rowKey: 'key',
  expanded: new Set(['n1']),                          // 树展开/行内展开共用
  collapsedGroups: new Set(),                         // 分组折叠集合
})

model.pageRows          // 当前页切片（分页关闭 = 全量）
model.roots             // 过滤 + 排序后的全量顶层行（未切片）
model.fullRoots         // 过滤后的全量顶层行（保持过滤后原序——与 roots 的差异仅为排序口径，roots 为排序后副本；合计 scope=all 的输入基准）
model.total / model.pageCount / model.pageSize   // pageSize 为归一化落值（非法入参回落后值；分页关闭（未传 pagination）时归一化返回 10）
model.clampedCurrent    // 超页钳制建议值（纯函数不写状态：clamped = true 时由你写回自己的 current）
model.flat              // 展平列表（data/group/expand 三类行；分节头行含 groupKey/groupLabel/groupCount）
model.visible           // 可见集（按 expanded / collapsedGroups 过滤后）——拿它直接渲染
```

要点：

- **server 行模型语义**：`serverModel: true` 整体跳过本地过滤与本地排序（服务端已按当前条件返回当前页切片，`data` 原样透传）——「全有或全无」，与组件 `row-model="server"` 同一口径
- **超页钳制零副作用**：`current` 超出 `pageCount` 时不改写任何状态，只返回 `clampedCurrent` 建议值与 `clamped` 标记（组件内部把这个写回 `current` 属性；headless 场景写回你自己的状态）
- **分段可单用**：`parseFilterValues` / `matchesFilters` / `resolveSorts` / `computeDisplayRoots` / `buildFlat` / `visibleFlat` / `compareRows` 均为独立导出的纯函数，可按需组合；i18n 文案以参数注入（如 `groupEmptyLabel`），运行闭包不含组件本体 / core / i18n
- **运行环境不限**：node / worker / SSR 直接 import 可跑（零 DOM 依赖有 node 环境单测守护）；输入数组不被修改（纯函数）
- **windowed 形态的等价用法**：`data` 传宿主已切好的窗口切片 + `pagination: { current, pageSize, total }`（外部分页口径：只透传不切片），不传 `sorters` / `filters`——本地变换整体跳过（data 原样透传、total 直通输出）。对应组件 `windowed` 模式的 headless 等价形态（组件侧窗口请求/回填协议是组件形态专属，headless 下窗口由你自己管理）
- **命名对照（既有 API 面保留）**：组件属性 `filter-values` / `sort-key` + `sort-order` 对应 headless 输入的 `filters` / `sorters`（`sorters: [{ key, order }]` 数组即组件多列排序 `multi-sort` 的同构形态）；两种拼写指同一套过滤/排序语义，major 版本前不统一

<DemoBlock title="headless：computeRowModel 喂组件渲染（与组件同源管道）">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;align-items:center;margin-bottom:var(--oas-space-2)">
      <oas-button id="table-headless-sort" size="small" aria-pressed="false">按金额倒序</oas-button>
      <oas-button id="table-headless-page" size="small">下一页</oas-button>
      <span id="table-headless-status" role="status" aria-live="polite" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">—</span>
    </div>
    <oas-table aria-label="headless 渲染示例" id="table-headless" row-height="32" bordered></oas-table>
  </div>
</DemoBlock>

> 体积（gzip，2026-11-14 首档实测）：入口壳 + 管道实现共 4.3 KB / 8 文件；组件默认链已同源携带同一份实现（组件消费者零额外体积——接线为同源搬迁，非重复打包）。入口路径自身不进 L1 / CDN 分包（helper 型 L3，显式 import 才进入构建产物；组件消费者按需 import 本入口时只补入口壳转发的极小开销）。

**headless 档：渲染与交互由你负责**（真正的手写渲染配方，不依赖 `oas-table`）：拿 `model.visible` 用原生 DOM（或任意框架的列表渲染）拼装成表——模型只产出行集与行序，结构与交互全归调用方：

```ts
import { computeRowModel } from '@oas-ui/ui/data/table/model'

const model = computeRowModel({
  data: rows,
  columns: [{ key: 'name' }, { key: 'age', type: 'number' }],
  sorters: [{ key: 'age', order: 'desc' }],
  pagination: { current: 1, pageSize: 10 },
  rowKey: 'key',
})

// 原生 DOM 渲染（示例）：分节头行 / 数据行按 kind 分派；expand 内容行是否渲染由你决定
const tbody = document.createElement('tbody')
for (const f of model.visible) {
  if (f.kind === 'group') {
    const tr = document.createElement('tr')
    const th = document.createElement('th')
    th.colSpan = 2
    th.textContent = `${f.groupLabel}（${f.groupCount}）` // 分节头：文案 + 组内计数
    tr.appendChild(th)
    tbody.appendChild(tr)
  } else if (f.kind === 'data') {
    const tr = document.createElement('tr')
    for (const key of ['name', 'age']) {
      const td = document.createElement('td')
      td.textContent = String(f.row[key] ?? '')
      tr.appendChild(td)
    }
    tbody.appendChild(tr)
  }
}
document.querySelector('table')!.appendChild(tbody)

// 排序 / 翻页 / 展开 / 折叠交互与键盘可达性（ARIA 同步）同样由你负责：
// 改 sorters / pagination.current（或 expanded / collapsedGroups）→ 重算模型 → 重跑渲染循环
```

> 与上面 DemoBlock 的区别：该 demo 用 `computeRowModel` 算行模型、仍由 `<oas-table>` 负责渲染与交互（同源管道演示）；本配方才是 headless 档的完整形态——渲染、交互、A11y 全部自理，组件本体不出现在运行闭包里。

## 插件机制（`.plugins` 实例注入）

table 的扩展面有两条轨道，职责不同：

| 轨道 | 形态与作用域 | 对外承诺 |
| --- | --- | --- |
| 轨一：能力包 | `import '@oas-ui/ui/data/table/edit'` 即注册（`registerTableCapability`）；进程内全局，官方能力共五个：`auto-height` / `edit` / `format` / `range` / `structural-render` | 官方分发机制，**不是第三方契约** |
| 轨二：实例插件 | `table.plugins = [{ name, setup(api) }]`；单个实例 | **对外承诺的唯一第三方形态** |

插件走 property 通道（插件对象含函数、无法 JSON 化），因此**没有 attribute 映射，也不进 SSR 快照**。

### 生命周期与语义契约

| 场景 | 行为 |
| --- | --- |
| 连接前赋值 | 延到 connected 的首渲染之前 setup（插件装饰进首帧） |
| 已连接赋值 | 立即按 `name` diff：移除 → cleanup、新增 → setup，其余保持不变（新增项按数组顺序 setup） |
| 重名 | devWarn 一次，保留首个 |
| setup 抛错 | 该插件隔离失效（不重试），其余插件继续；devWarn 一次。断开重连时会随全量重 setup 重新尝试（记录已随断开清空） |
| cleanup | 先执行 `api.onCleanup` 注册的回调（后进先出），再执行 setup 返回的清理函数；抛错吞掉并 devWarn 一次 |
| 断开 / 重连 | 断开时全量 cleanup（插件间逆序）；重连重新 setup。断开后异步注册的 `onCleanup` 不会执行（记录已随 cleanup 清空）——不要在断开后异步注册清理回调 |
| 空数组 / 未设置 | 运行时零开销（宿主 API 懒构造，不产生任何对象） |
| `data` / 属性变更触发全量重渲 | **不重跑** setup / cleanup（插件生命周期只随 `plugins` 数组 diff 与断开/重连变化）——插件不得缓存行 DOM 引用（全量重渲后旧引用失效） |
| 读 `plugins` | 返回副本：就地 `push` / `splice` 不触发 diff（静默无效），修改请整体赋值 |

> 同一个插件对象可能被多个表格实例共享，**不要在 setup 之外持有实例状态**；用工厂函数每次产出新对象（见文末范式）。

### 宿主 API

| 成员 | 说明 |
| --- | --- |
| `api.on(type, listener, options?)` | 订阅事件（原生 DOM 语义：组件事件写 `oas-xxx`，原生事件写 `xxx`），返回退订函数 |
| `api.off(type, listener, options?)` | 退订（等价于调用 `on` 返回的退订函数） |
| `api.emit(name, detail?, { cancelable? })` | 走组件派发通道（短名自动补 `oas-`），返回 `false` 表示被 `preventDefault` |
| `api.props.data` / `columns` / `columnKeys` / `rowClass` / `rowExpandable` / `spanMethod` | property 通道读写（与宿主直接赋值同一实现） |
| `api.props.sortKey` / `sortOrder` / `multiSort` / `filterValues` | 受控排序 / 过滤状态（读写 `sort-key` / `sort-order` / `multi-sort` / `filter-values`） |
| `api.requestUpdate()` | 请求一次全量重渲染（写 props 本身已触发渲染，无需重复调用） |
| `api.rowKey(row)` / `api.rowByKey(key)` | 行键与反查（windowed / infinite 下只含已装载切片） |
| `api.scrollToRow(key)` | 滚动到指定行（virtual / windowed 生效，其余形态返回 `false`） |
| `api.getDisplaySnapshot()` | 展示集只读快照（行键 → 绝对数据行号 / 扁平序） |
| `api.translateText(key, params?)` | 内置文案（就近 config-provider / locale） |
| `api.setCapabilityOptions(name, options)` | 写官方能力选项（如 `format` 条件规则） |
| `api.onCleanup(fn)` | 注册清理回调（插件被移除 / 表格断开时逆序执行；可在异步回调里调用） |

> API **不暴露宿主元素与 shadow root**：插件只能经上面的公开通道读写，不能绕开契约直接改内部 DOM。

### 仲裁规则

- **事件以 `defaultPrevented` 为准**：`api.emit` 返回 `false` 即被否决，插件不得复活该事件。
- **能力 > 插件**：插件名与官方能力同名（`auto-height` / `edit` / `format` / `range` / `structural-render`）会被拒绝 setup 并告警。
- **渲染顺序**：插件写 `columns[].render` 只作用于单元格**内容阶段**；能力的单元格装饰链（`edit`=10 / `format`=20 / `range`=30）在其后执行，插件不能覆盖或移除能力装饰。

### 示范插件：视图状态持久化

把排序与过滤状态存进 `localStorage`，挂载时恢复（只回填宿主未设置的项，不覆盖模板初值）。四类应用状态场景（受控 / URL 驱动 / 存储同步 / 聚合提交）的完整分工见[状态管理配方](/guide/state-management)：

```ts
import type { TablePlugin } from '@oas-ui/ui/data/table'

export function createViewStatePersistence(storageKey: string): TablePlugin {
  return {
    name: 'view-state-persistence',
    setup(api) {
      const read = (): Record<string, string> | null => {
        try {
          return JSON.parse(localStorage.getItem(storageKey) ?? 'null')
        } catch {
          return null
        }
      }
      const save = (): void => {
        const state = {
          sortKey: api.props.sortKey,
          sortOrder: api.props.sortOrder,
          multiSort: api.props.multiSort,
          filterValues: api.props.filterValues,
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify(state))
        } catch {
          // 存储不可用（隐私模式 / 配额）：静默降级为不持久化
        }
      }
      const saved = read()
      if (saved) {
        if (saved.sortKey && !api.props.sortKey) api.props.sortKey = saved.sortKey
        if (saved.sortOrder && !api.props.sortOrder) api.props.sortOrder = saved.sortOrder
        if (saved.multiSort && !api.props.multiSort) api.props.multiSort = saved.multiSort
        if (saved.filterValues && !api.props.filterValues) api.props.filterValues = saved.filterValues
      }
      api.on('oas-sort-change', save)
      api.on('oas-filter-change', save)
      api.onCleanup(() => {
        api.off('oas-sort-change', save)
        api.off('oas-filter-change', save)
      })
    },
  }
}

// 用法：每次实例化产出新对象（插件对象不跨实例共享状态）
table.plugins = [createViewStatePersistence('my-app:orders:view')]
```

### 工厂范式（跨实例共享安全）

```ts
import type { TablePlugin } from '@oas-ui/ui/data/table'

/** createPlugin：插件状态封在闭包里，每个表格实例独立 */
export function createPlugin(name: string, setup: (ctx: { hits: number }) => () => void): () => TablePlugin {
  return () => {
    const ctx = { hits: 0 } // 实例级状态：不放在插件对象上
    return { name, setup: () => setup(ctx) }
  }
}
```

### SSR 与水合

- **属性-only 快照不含插件**（结构保证）：插件是 property 注入、不反射 attribute，服务端渲染出的表格没有插件，水合后由宿主再注入。
- **水合后 setup 产生装饰 → 首帧与快照存在差异**（例如 `rowClass` 追加的类、ARIA 增强）：对 CLS / ARIA 跳变敏感的场景，请在快照里预先输出等价结构，或把装饰限制在首帧无害的范围内。
- **定义前赋值会被 expando 遮蔽**：在 `customElements.define('oas-table', …)` 之前写 `el.plugins = …` 只是元素上的普通自有属性（会遮蔽原型访问器）；组件在 connected 时会把该 expando 迁回访问器并照常 setup，但更稳妥的写法是等 `customElements.whenDefined('oas-table')` 之后再赋值。

## API

### oas-table

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 表格的可访问名（转发到内部 table 元素；开启 grid-navigation 时为 `role="grid"`；缺省不设置） | — | — |
| `bordered` | 完整边框：单元格网格描边（外框由组件自带） | — | — |
| `caption` | 表题（程序化表题，WCAG 1.3.1）：渲染为内部 table 的 caption（默认显示在表格上方，part="caption" 可定制样式）；caption 插槽优先于本属性 | — | — |
| `cell-tooltip` | 单元格溢出提示（默认开启，`"false"` 关闭）：纯文本单元格溢出（scrollWidth > clientWidth）时 hover 显示全文浮层——表格级单例浮层（token 反色，暗色可读），滚动/重渲染自动隐藏；富内容格与已有原生 title 的 ellipsis 列豁免（避免双重提示） | `string` | `true` |
| `checkable` | 行选择开关：存在即多选（复选框 + 全选头）；`="radio"` 单选（点选互斥、再点取消、无全选头），oas-check detail.keys ≤1 | `string` | — |
| `column-keys` | 受控列显隐与顺序（key 数组或逗号串）：在场时按有效叶序重组表头与数据列（多级表头同祖先链叶子并组） | `string[] \| string` | `[]` |
| `column-virtual` | 横向虚拟滚动（列窗口化）：非固定列只渲染可视窗口列，窗口外列以占位格 colSpan 归并（宽度由 colgroup 求和）。约束：建议全列显式 width；多级表头 / span-method / 合计行不兼容（告警降级）；server 分组生效中兼容（组行走同一列窗口序列，label 跨度随窗口重算）；固定列须两端布局 | `boolean` | — |
| `columns` | 列配置 `[{ key, title, sortable?, width?, align?, fixed?, render?, summary?, aggregate?, editable?, editor?, validate?, editOptions?, editComponent?, actions?, type?, currency?, options? }]`，JSON 字符串（attribute 声明式通道；property 赋值优先）；`type` 声明字段类型（number/currency/select/multi-select/date/checkbox/link/progress/rate）作用于默认展示渲染与默认编辑器，`currency` 为 currency 列货币符号（缺省 ¥），`options` 为 select/multi-select 选项 `[{ value, label, color? }]`；`aggregate` 为 server 分组聚合列（组行 aggregates 中该列 key 的宿主聚合值渲染在组行对应列） | `TableColumn[] \| string` | `[]` |
| `current` | 当前页码（内置分页，受控） | `string` | `1` |
| `data` | 行数据 `[{ [key]: value, children?, expand? }]`，JSON 字符串（attribute 声明式通道；property 赋值优先） | `Array<Record<string, unknown>> \| string` | `[]` |
| `edit-controlled` | 受控编辑：提交时不自动回写 `data`，仅派发 `oas-edit`，由宿主监听后自行更新 `data` | `boolean` | — |
| `editable` | 行内编辑开关（需配合列配置 `editable: true`；操作列 `actions: true` 同理） | `boolean` | — |
| `empty-text` | 空态文案 | — | — |
| `expanded` | 已展开行 key 集合（逗号分隔；树形父行/可展开行共用） | `string` | — |
| `export-file-name` | 导出文件名（不含扩展名；路径分隔符与保留字符自动净化） | `string` | `export` |
| `export-format` | 导出格式：`csv`（默认）/ `excel`，或逗号组合 `csv,excel`（两个按钮）；非法回落 csv | `string` | `csv` |
| `exportable` | 导出开关：表格顶部渲染导出工具栏（默认 CSV，可配 CSV/Excel），并开放 exportData 方法 | `boolean` | — |
| `fill-handle` | 拖拽填充柄开关（缺省开启，`"false"` 关闭）：区域选择激活区右下角菱形角标，拖拽实时预览扩展区、松开提交填充（单值复制 / 数值首差序列 / 日期按日步进 / 其余循环平铺，走 oas-range-write kind=fill 单事务）。读取与消费在 range 能力（data/table/range），未 import 该能力时本属性无任何效果 | — | — |
| `filter-values` | 受控列过滤值（JSON 对象：列 key → 选中值标量） | `string` | — |
| `grid-navigation` | 键盘网格导航：role=grid，数据区单停靠点 + 方向键在单元格间漫游（Home/End/PageUp-Down，Enter/Space 激活格内控件） | `boolean` | — |
| `group-by` | 分组视图：按字段值分节渲染（分节头 = 字段值 + 组内计数 + 折叠箭头，点击折叠/展开该组，默认全展开）；组间按字段值首次出现序、组内排序生效；空值行归入「（空）」组；与 merge 列 / span-method / row-draggable 同用时告警一次并降级为普通渲染；可与 column-virtual / 虚拟滚动并用（分节头整行 colSpan 全宽；server 分组协议生效时组行走同一列窗口序列——兼容，不降级）。row-model="server" 形态下为宿主分组协议：请求 detail 携带 groupBy、宿主返回分组行（kind='group'）按序渲染，本地分组不执行；宿主分组行 groupKey 空串/null/undefined = 合法空值组（渲染走「（空）」组文案，聚合照常），非字符串非空值键降级按数据行 + 一次性提示；infinite 形态下禁用（告警一次） | `string` | — |
| `header-align` | 表头对齐：`follow`（跟随列，默认）/ `left` / `center` / `right` / `default`（浏览器默认 UA 居中）；列级 `headerAlign` / `<oas-table-column header-align>` 优先 | `string` | `follow` |
| `height` | 虚拟滚动视口高度（px）；设置后仅渲染可见窗口行 + 首尾占位行 | `string` | `320` |
| `hover` | 行 hover 底色开关（仅视觉，不影响选中行为），`"false"` 关闭 | — | — |
| `indent-size` | 树形数据每级缩进量（px） | `string` | `24` |
| `infinite` | 无限滚动 + cursor 分页（服务端取数形态）：滚动接近底部自动经 oas-rows-request（reason=load-more，detail.cursor 回传游标）请求下一块，宿主经 appendRows 回填（空数组 = 到底信号）；与 pagination 同开 pagination 优先、与 windowed 同开 windowed 优先（均互斥告警一次）；total 可选（未知总数场景 totalKnown=false，到底以宿主空块信号为准）；能力闸门与 row-model="server" 同口径（导出/打印仅已装载数据、合计 scope=all 缺省禁用（宿主提供 summary-values 时放行）、分组/行拖拽/merge 禁用（列序无闸门——列序是展示态，与服务端装载序无关））；可选 max-loaded-rows 缓冲上界（超界淘汰最旧行，游标链与到底信号不受上界影响） | `boolean` | — |
| `loading` | 加载态：数据区显示加载占位行（表头保留） | `boolean` | — |
| `locale` | type 列数值/日期格式化的生效 locale：自身属性 > config-provider > 全局 locale（非法标签安全回落，不抛错）。number/currency 列千分位与小数点形态随之（展示/导出/ellipsis 一致）；SSR / 跨 locale 部署确定性场景建议显式设置或由 config-provider 统一注入 | — | — |
| `max-height` | 表体限高滚动 + 表头吸顶（虚拟 height 同设时优先） | `string` | — |
| `max-loaded-rows` | infinite 已装载缓冲的行数上界（合法正整数 N）：追加超界时淘汰最旧行（保留最近 N 行），滚动位按淘汰行数×行高回拉（视口不跳）；detail.start 与装满 total 判定按累计装载数参与（淘汰不影响游标链与到底信号）；缺省/非法 = 无上界（现状，非法值一次性提示） | — | — |
| `multi-sort` | 多列排序（JSON 数组：[{ key, order }]，按数组序依次排序） | `string` | — |
| `page-size` | 每页条数（内置分页，默认 10） | `string` | `10` |
| `pagination` | 内置分页开关（页脚分页条；宿主自管分页时不设） | `boolean` | — |
| `portal` | 过滤面板/单元格浮层挂载：默认 on——打开/悬停时各自 portal 到 body 级宿主（规避捕获祖先的 fixed 包含块改写）；off 回退原位。变量/主题经设施转发 | `string` | `on` |
| `render-chunk` | 分批渲染（时间切片）：每帧最多渲染 N 行——首帧前 N 行同步落位，其余行经 rAF 逐帧追加直至完整；缺省/0/非法 = 全量同步渲染（零行为漂移）；虚拟滚动（height）下不适用（同开告警一次并忽略） | `string` | — |
| `row-auto-height` | 逐行动态行高（布尔，默认关，虚拟滚动生效）：行随内容自动撑高——RO 逐行测量、未测行按 row-height 预估（滚动条长度先估计后收敛），高度修正按（行身份, 行内偏移）锚定视口不跳。需 import `@oas-ui/ui/data/table/auto-height` 注册能力；列 `wrap: true` 参与多行测量。windowed 下为混合模型：切片内实测、切片外预估 | `boolean` | — |
| `row-draggable` | 行拖拽排序：渲染拖拽手柄列，拖放派发 oas-row-reorder；虚拟滚动（height）下禁用并告警一次 | `boolean` | — |
| `row-height` | 虚拟滚动每行固定高度（px） | `string` | `40` |
| `row-key` | 行唯一键字段 | `string` | `key` |
| `row-model` | 行模型：`client`（缺省，本地全量：过滤/排序/分页切片组件内执行）/ `server`（服务端行模型：需与 total 外部分页形态配合，data 为当前页切片，本地过滤/排序整体跳过，翻页/排序/过滤/分组键变更经 oas-rows-request 向宿主取数；排序/过滤/页大小/分组键变更自动重置 current=1；请求在途内建 loading，失败经 reportRowsError 显示错误条；group-by 同开进入宿主分组协议——请求 detail 携带 groupBy，宿主返回分组行按序渲染）。与 windowed 同开时 windowed 优先（互斥告警）；与 infinite 同开时 infinite 优先（协议走 cursor/load-more，total 前提放宽）；缺 total 回落 client 并告警 | `string` | — |
| `selected` | 选中行 key 集合（逗号分隔） | `string` | — |
| `show-header` | 表头显隐（默认 true）；`false` 时不渲染表头行，列配置仍作用于数据行对齐 | `string` | `true` |
| `size` | 密度档位：`small` / `medium`（默认）/ `large`——只改单元格 padding 与字号默认值（全走 CSS 变量，可用 `--oas-table-cell-padding-block` / `--oas-table-cell-padding-inline` / `--oas-table-font-size` 覆盖，优先级高于档位）；非法值回落 `medium` 并告警；与 `row-height` 正交；`sm`/`md`/`lg` 为等价别名 | `string` | `medium` |
| `sort-key` | 受控排序；`sort-order` 取 `asc` / `desc` / 空 | `string` | — |
| `sort-order` | 受控排序；`sort-order` 取 `asc` / `desc` / 空 | `SortOrder` | — |
| `sticky-rows` | 吸顶行数（数字 N）：前 N 行吸顶于表头下方（配合滚动容器与固定列共存） | `string` | — |
| `stripe` | 斑马纹：奇数/偶数行交替浅底色 | `boolean` | — |
| `summary` | 合计配置 `[{ key, type: 'sum'\|'avg'\|'count', label? }]`，JSON 字符串 | `string` | — |
| `summary-scope` | 合计行聚合范围：`all`（默认，全量数据）/ `page`（当前页）；server / infinite 形态下 `all` 缺省禁用（全量口径未知），宿主提供 summary-values 时放行 | `string` | `all` |
| `summary-values` | server / infinite 形态的全表合计值（JSON 对象：列 key → 宿主计算好的合计值，数值/字符串）——summary-scope="all" 在场且本属性合法时合计行按宿主值渲染（列布局与本地合计行一致、无值列留空）；未提供/非法 JSON 时行为不变（禁用 + 一次性提示）；scope="page" 不受影响，client 形态忽略 | — | — |
| `table-layout` | 透传表格布局算法（fixed 时列宽严格按 width 声明） | `string` | — |
| `timezone` | date 列时区显性化：IANA 时区名（如 UTC / Asia/Shanghai / America/New_York）。缺省 = 宿主本地时区（零破坏）；显式设置后完整 ISO 时间戳/时间戳数值按该时区墙钟输出 YYYY-MM-DD（纯 YYYY-MM-DD 串原样直通）——SSR / 跨时区部署场景消除服务器与浏览器时区差（展示/导出/ellipsis 一致）；非法时区名回落本地并告警一次 | — | — |
| `total` | 外部数据分页总行数（服务端分页）：与 pagination/current/page-size 配合，`data` 只放当前页切片（组件不再内部分页），总数直通分页器；翻页派发 oas-page-change 由宿主换数据；属性缺席或非法值回落内部分页 | `string` | — |
| `visual-start` | 可选视觉协议（须与 visual-total 同时提供才生效，仅 windowed）：当前切片 data[0] 的视觉行号，0 ≤ visual-start ≤ visual-total。支持切片前已有展开行的宿主场景——生效后渲染 flow 从 visual-start × 行高起、按视觉行号铺位；绝对数据行号（data-row-index / 事件 rowIndex / ARIA / displaySnapshot）不受影响。缺失 / 非法 / 只有其一时 devWarn 一次并整体回落当前窗口模型 | `string` | — |
| `visual-total` | 可选视觉协议（须与 visual-start 同时提供才生效，仅 windowed）：全量视觉行数（数据行 + 行内嵌展开内容行），有限正整数（截断取整）且不小于 total。生效后渲染与滚动总高按视觉行数计，行展开由宿主完全控制——本地点击展开钮只派发 oas-expand 并 devWarn，不修改 expanded（宿主回写 expanded / data / visual 属性驱动重渲染）。缺失 / 非法 / 只有其一 / 小于 total 时 devWarn 一次并整体回落当前窗口模型 | `string` | — |
| `window-start` | windowed 模式下 data[0] 在全量数据集中的行下标（绝对行号）：组件按绝对行渲染与占位；非 windowed 时忽略 | `string` | `0` |
| `windowed` | 服务端行窗口模式（布尔，默认关）：与 total / window-start 配合，宿主只喂可视窗口切片，组件不持有全量数据。开启后按可视行窗口（前后各 8 行缓冲）计算期望区间，未被已装载区间覆盖时派发 oas-window-request 由宿主回填；本地排序/筛选/分组/分页/树形展开交由宿主负责（组件跳过本地执行并 devWarn）。切片内含行内嵌展开行时，期望区间按视觉槽位映射覆盖真实可见数据行（含展开属主行）。缺省关闭时行为不变 | `boolean` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `plugins` | 插件列表 `[{ name, setup(api) → cleanup? }]`（实例注入的唯一第三方形态；插件对象含函数，无 attribute 映射、不进 SSR 快照）。语义：连接前赋值延到首渲染前 setup，已连接按 `name` diff（移除 cleanup / 新增 setup / 其余保持），重名保留首个，setup 抛错单插件隔离不重试，cleanup 逆序且抛错吞掉，断开全量 cleanup、重连重 setup；空数组 = 运行时零开销；读返回副本（就地修改不生效，请整体赋值） | `TablePlugin[]` | `[]` |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `setCapabilityOptions` | `setCapabilityOptions(name: string, options: unknown): void` | Pro 能力通用选项入口：如 `table.setCapabilityOptions('format', rules)`；写入后触发重渲染 |
| `effectiveColumns` | `effectiveColumns(): TableColumn[]` | 有效列：按 column-keys（受控显示集合+顺序）过滤排序；无 column-keys 时回落全部叶子列（向后兼容）。 |
| `getColumns` | `getColumns(): TableColumn[]` | 当前全部列定义（含组列；表格基础 API，能力 controller / 宿主可读） |
| `getDisplaySnapshot` | `getDisplaySnapshot(): TableDisplaySnapshot \| null` | 展示集只读快照：供 range 等能力按行键解析绝对数据行号（windowed 含窗口偏移、infinite 含累计装载偏移，缓冲淘汰不重编号）与缓冲内扁平滚动位置；map 复用缓存，调用方不得修改 |
| `translateText` | `translateText(key: string, params?: Record<string, string \| number>): string` | 翻译内置文案（就近 config-provider / locale；能力 controller 与外部自定义模板经此取词）。 |
| `paintCell` | `paintCell(td: HTMLTableCellElement, col: TableColumn, row: Record<string, unknown>): void` | 重绘单元格为常规展示内容：清空后按 cellNode 挂载（尊重 render/cellTemplate 富内容）。 |
| `scrollToRow` | `scrollToRow(key: string): boolean` | `scrollToRow(key: string): boolean`：滚动到指定行（virtual / windowed 视口生效，其余形态返回 false；virtual 非 windowed 仅支持扁平数据）。windowed 树形懒装载收起锚定的宿主配方底座：回填 total 突变后调它复位视口（锚定滚动走 scroll 通道，可能派发 reason=scroll 的 oas-window-request——与滚动驱动的窗口回填同语义） |
| `notifyEdit` | `notifyEdit(kind: 'edit' \| 'edit-cancel' \| 'edit-invalid', detail: TableEditDetail): void` | 派发编辑结果事件（提交 / 取消 / 校验拒绝；detail 由 edit 能力组好）。事件名在此以字面量书写，供 api 扫描静态识别事件清单；未 import 编辑能力时不会有任何调用 |
| `setColumnOrder` | `setColumnOrder(keys: string[]): void` | `setColumnOrder(keys: string[])`：更新列显示顺序（写回 column-keys 并重渲染，派发 oas-column-order，宿主可做持久化——如监听事件存储、初始化时程序化调用恢复）。契约：列序是展示态（与服务端行序无关），server 行模型 / infinite 下一律放行，与 client 同语义（无闸门、无告警）；仅行拖拽（行顺序）在服务端取数形态下保持禁用 |
| `setColumnWidth` | `setColumnWidth(key: string, width: number): void` | 更新指定列宽（写回 columns 对应列 width 并重渲染；派发 oas-column-resize）。property 列定义含函数时改内存 |
| `exportMatrix` | `exportMatrix(): { headers: string[]; rows: string[][] }` | 导出矩阵：表头（列 title / headerTemplate 文本）+ 当前展示集数据行（windowed / infinite 下为已装载切片）。 |
| `exportRows` | `exportRows(rows: Array<Record<string, unknown>>, options: { format?: 'csv' \| 'excel' \| 'clipboard'; filename?: string }): string` | `exportRows(rows, options?): string`：导出宿主传入的数据集（server / infinite 模式导出全量通道——宿主经 oas-rows-request 自行取回全量数据后调用，与导出当前展示集的 exportData 互不干扰）。列取当前有效列（与页面导出口径一致），行序 = 传入数组序；options.format 缺省 'csv'（'excel' 走 SpreadsheetML 下载，'clipboard' 生成 TSV 写系统剪贴板——剪贴板不可用时静默降级、仍返回文本由宿主自行处理）；options.filename 配文件名（csv / excel 通道，缺省取 export-file-name / export）；派发 oas-export（clipboard 通道 fileName 为空串） |
| `exportData` | `exportData(format: ExportFormat, options: { fileName?: string }): string` | 导出并触发下载：生成内容 → Blob 下载 → 派发 `oas-export` |
| `requestAutoHeightSync` | `requestAutoHeightSync(): void` | auto-height 能力回调：测量回填改变前缀和后，身份锚定 + 常规 update 渲染。 |
| `appendRows` | `appendRows(rows: Array<Record<string, unknown>>, options?: { cursor?: string; total?: number; requestId?: number }): void` | `appendRows(rows, options?: { cursor?, total?, requestId? })`：追加已装载行（与 `data` 属性的替换语义区分——`data` 值变化写 = 重置装载缓冲，同值写为 no-op 不清缓冲）；`cursor` 记录为当前游标并在下次 load-more 请求 detail.cursor 原样回传；`total` 提供时同步 total 属性与 aria-rowcount；**空数组 = 「没有更多」到底信号**（停止触底触发并显示「已到底」提示行）；`requestId` 透传时组件做序号守卫（晚到旧响应静默丢弃 + 同序号重复回填幂等忽略，各一次性提示）；仅 infinite 生效形态可用，其余形态调用静默忽略并一次性提示 |
| `reportRowsError` | `reportRowsError(detail: { requestId: number; reason?: string; error?: unknown }): void` | `reportRowsError(detail: { requestId, reason?, error? })`：宿主失败通知通道——requestId === 当前请求序号才生效（派 oas-rows-error + 清 loading + 显示错误条）；每个 requestId 只应上报一次失败，同序号重复上报按幂等静默丢弃（一次性提示）；晚到旧失败静默丢弃并一次性提示序号守卫 |
| `refreshRows` | `refreshRows(options?: { purge?: boolean }): void` | `refreshRows(options?: { purge?: boolean })`：强制重发当前状态请求（reason=refresh，绕过同值去重）；`purge: true` 预留清缓存语义，组件侧无缓存等价 refresh；infinite 形态下 refresh = 重置装载缓冲（清 cursor/已装载/到底信号）+ 重发首块；client 模式 no-op |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-cell-click` | 点击数据单元格派发，`detail: { row, column, value, rowIndex, columnIndex }`（交互控件内不派发） |
| `oas-cell-context` | 单元格上下文菜单请求（组合制：table 只派发，菜单由宿主用 oas-context-menu（内含 oas-menu）组合）。detail = { rowKey, rowIndex, columnIndex, columnId, cell, row, anchor:{x,y,width,height}, pointer:{x,y}\|null, placeholder }：鼠标右键带 pointer，键盘 Shift+F10 / ContextMenu 键为 null 且 anchor 为焦点单元格；windowed 未装载切片 / 虚拟窗口外留白命中时 placeholder=true、row=null。鼠标触发不 preventDefault（无宿主菜单时保留原生右键菜单），键盘触发下宿主在事件上 preventDefault 即抑制浏览器原生菜单。 |
| `oas-check` | 复选框选中变化，`detail: { keys: string[] }` |
| `oas-column-order` | 列拖拽重排后派发，`detail: { keys }`（新列序） |
| `oas-column-resize` | 列宽拖拽调整后派发，`detail: { key, width }` |
| `oas-edit` | 行内编辑提交（Enter/失焦/操作列保存），`detail: { rowIndex, key, column, value, oldValue, oldRawValue }`（oldValue 为提交前字符串值，oldRawValue 为编辑前原始形态，如 number / boolean / string[]）；受控模式组件不回写 `data` |
| `oas-edit-cancel` | 行内编辑取消（Esc/操作列取消/空值提交还原），`detail: { rowIndex, key, column, value, oldValue, oldRawValue }`（value / oldValue 均为原值，oldRawValue 为原始形态） |
| `oas-edit-invalid` | 编辑提交被列 validate 拒绝时派发（不提交、保持编辑态）。detail: { rowIndex, key, column, value, message }——message 为校验返回文案（boolean false 形态为 undefined）；宿主可监听做错误汇总/日志 |
| `oas-expand` | 行展开/收起（树形子行或可展开内容行），`detail: { key, expanded, lazy? }`；`lazy: true` = 懒加载父行（`hasChildren: true` 且 children 未装载）——宿主据此按需取数回填 children；视觉协议（visual-total + visual-start）/ windowed 树形生效时仅作为宿主通道派发（组件不本地改写 expanded） |
| `oas-export` | 导出触发（按钮或 exportData），`detail: { format, fileName, rowCount }` |
| `oas-filter-change` | 列过滤值变化时派发，`detail: { filters }`（filters 为列 key → 选中值标量的对象） |
| `oas-page-change` | 内置分页翻页时派发，`detail: { page, pageSize }` |
| `oas-row-click` | 点击行（非 checkable 时同时切换选中），`detail: { row, key }` |
| `oas-row-dblclick` | 双击数据行派发，`detail: { row, rowIndex }` |
| `oas-row-reorder` | 行拖拽/Alt+↑↓ 重排，`detail: { from, to, row }`（to 为移除被拖行后的插入位；组件不改 data） |
| `oas-rows-error` | 服务端取数失败（宿主经 reportRowsError 通知；server 行模型与 infinite 形态共用），`detail: { requestId, reason, error }`；组件同时显示内建错误条（role=alert，重试按钮调 refreshRows） |
| `oas-rows-request` | 服务端取数请求（server 行模型与 infinite 形态共用；reason：init=挂载首载 / paginate=翻页或页大小变更 / sort=排序变更 / filter=过滤变更 / group=分组键变更 / refresh=refreshRows 强刷 / load-more=infinite 触底追加下一块），`detail: { requestId, start, end, sortModel, filterValues, reason, totalKnown, cursor?, groupBy? }`（server：start/end 为当前页半开区间 `(current-1)*pageSize ~ current*pageSize`、totalKnown 恒 true、group-by 在场时 groupBy 携带当前分组键（宿主据此返回分组行）；infinite：start/end 为累计已装载行数（区间语义不适用；启用上界后淘汰只缩缓冲不减计数——上界不影响游标链）、totalKnown 随 total 属性在场性、cursor 为上次 appendRows 记录的游标（首次 = 缺省）；requestId 组件内单调递增，宿主据此丢弃晚到旧响应；同值属性写不重发，data 写是回填不是新请求） |
| `oas-scroll` | 虚拟滚动滚动事件（rAF 节流），`detail: { scrollTop, start, end }` |
| `oas-sort-change` | 排序变化，`detail: { key, order: 'asc' \| 'desc' \| '' }` |
| `oas-window-request` | windowed 模式下期望的行窗口未被已装载区间覆盖时派发，detail: { start, end, reason, visualStart?, visualEnd }（start/end 半开区间、绝对数据行下标，永远是数据坐标；reason 为 init / scroll / resize / data）。切片内含展开行或视觉协议生效时，期望区间按视觉槽位映射覆盖真实可见数据行（含展开属主行），并附带 visualStart / visualEnd（当前可视窗口的视觉坐标，供宿主视觉取数；不是切片 visual-start）。同一期望区间（含视觉字段）不重复派发 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| `caption` | 表题插槽（富内容，优先于 caption 属性）——渲染为内部 table 的 caption |
| `empty` | 空态富内容：用 `<template slot="empty">` 或带 `slot="empty"` 的子元素提供（克隆内容优先于 empty-text 与内置默认空态文案） |
| `filter-icon` | 自定义可过滤列表头的触发图标：用 `<template slot="filter-icon">` 或带 `slot="filter-icon"` 的元素提供（克隆内容替换内置过滤图标） |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-table-cell-padding-block`（派生） | `var(--oas-space-3)` |
| `--oas-table-cell-padding-inline`（派生） | `var(--oas-space-4)` |
| `--oas-table-font-size`（派生） | `var(--oas-font-size-md)` |
| `--oas-table-sticky-scroll-pad` | `0px` |
| `--oas-tooltip-bg`（派生） | `var(--oas-color-text-primary)` |
| `--oas-tooltip-color`（派生） | `var(--oas-color-bg)` |

#### 反例与边界

- 数据表既无 `aria-label` 也无 `caption` 属性或 `caption` 插槽：内部 table 无可访问名，读屏只播报「表格」；用 `caption`（结构标题，渲染内部 `<caption>`，WCAG 1.3.1）或 `aria-label`（转发到内部 table，grid-navigation 下 role=grid 同名），二选一即可。
- 宿主自建行操作按钮仅用 `:hover` 显示（常态 `opacity: 0`）且无触屏/键盘补位：触屏无 hover、键盘聚焦后按钮仍不可见；内置操作列常显，行重排组仅 fine pointer hover 显形并对 `pointer: coarse` 常显、拖拽手柄走 `focus-visible` 焦点环；自建操作区应常显或用 `:focus-within` 与 coarse pointer 媒体查询补可见性。
- 单元格/表头文字在斑马纹、Hover、Selected 行背景下仍用自定义浅灰或硬编码色：选中底由 `--oas-color-primary` 10% 混 `--oas-color-bg-elevated`、斑马纹与 hover 走 `bg-hover`，暗色/叠加态可能跌破 4.5:1；文字统一走 `text-primary`/`text-secondary` token 并实测叠加背景对比度（编辑态表头已按实测回归锁 ≥4.5:1）。
- 自制表头排序/筛选仅用图标或 `div` 点击冒充：缺键盘可达、无 `aria-sort` 状态同步；可排序列用组件 `sortable`（内部原生 button + `aria-sort` 动态同步 + `focus-visible` 焦点环），可过滤列用 `filterable`，不要用不可聚焦容器拦截点击。

#### 无障碍状态与对比度

| 目标 | 准则 | 要求 | 覆盖状态 |
| --- | --- | --- | --- |
| 单元格与表头文字（含斑马纹 / Hover / Selected 背景叠加） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Stripe / Hover / Selected |
| 排序 / 筛选图标与控件边界 | WCAG 2.1 1.4.11 | 3:1 | Rest / Hover / Sorted / Active |
| 焦点环（排序钮 / 行拖拽手柄 / 网格导航单元格） | WCAG 2.1 1.4.11 | 3:1 | Focus-visible |
| 空态与加载占位文字 | WCAG 2.1 1.4.3 | 4.5:1 | Empty / Loading |
| 网格键盘导航焦点位置（焦点可见与顺序） | WCAG 2.1 2.4.3 | — | Focus-visible |

### oas-table-column

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `actions` | 列操作（如行内编辑的保存/取消钮列） | — | — |
| `align` | 列内容对齐（left/center/right） | — | — |
| `currency` | currency 类型列的货币符号（缺省 ¥） | — | — |
| `data-key` | 列标识（Vue 模板保留字 key 的规避通道；原生 HTML 下 key 直写亦可，组件双通道读取） | — | — |
| `editable` | 列可编辑（双击单元格进编辑态） | — | — |
| `editor` | 编辑器类型/配置（select/input 等） | — | — |
| `ellipsis` | 列内容超宽单行截断省略号（悬停 title 看全文） | — | — |
| `filterable` | 列可过滤（表头渲染筛选触发器） | — | — |
| `filters` | 列筛选项配置 | — | — |
| `fixed` | 列固定（left/right 吸附） | — | — |
| `hidden` | 列隐藏（初始不参与渲染，列显隐面板可开） | — | — |
| `key` | 列标识字段名（原生 HTML 直写；Vue 模板请用 data-key） | — | — |
| `merge` | 列自动合并相邻同值单元格 | — | — |
| `options` | select/multi-select 类型列的展示选项 JSON `[{ value, label, color? }]`（color 缺省走 token 默认色；type=select 时自动同步为编辑选项） | — | — |
| `serial-number` | 行序号列（从 1 递增，不取数据字段） | — | — |
| `sortable` | 列可排序（表头点击切换升/降/取消） | — | — |
| `summary` | 列参与合计行（sum/avg/count） | — | — |
| `title` | 列表头标题（缺省取默认插槽文本） | — | — |
| `type` | 列字段类型（number/currency/select/multi-select/date/checkbox/link/progress/rate；text 为缺省纯文本）：驱动默认展示渲染与默认编辑器；render/cellTemplate 自定义渲染优先 | — | — |
| `width` | 列宽（px 或 CSS 值；fixed 列建议显式声明） | — | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 自定义单元格内容（template 内用 row.字段 占位插值，双花括号语法） |

## 备注

> 说明：`columns.render` 为函数类型，仅支持在 JS 侧构造后通过属性整体赋值，无法用 JSON 字符串表达；`fixed` 列建议显式声明 `width`（未声明时按 100px 兜底计算 sticky 偏移）。合计也可在列上直接写 `summary: 'sum' | 'avg' | 'count'`；`children`（树形子行）与 `expand`（可展开行内容）均为行数据字段。

加载占位行部件为 `::part(loading-row)`，合计行 `::part(summary-row)`、展开内容行 `::part(expand-row)`，均可单独定制样式。
