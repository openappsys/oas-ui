---
description: 一份 JSON schema + uiSchema 声明式描述表单：运行时编译为渲染计划并挂载到 form 族控件树，值管理/字段校验收编到 form 内核，错误注入、数组级校验、联动求值由组件承载。
---

# SchemaForm 声明式表单

一份 `schema`（JSON Schema 子集）+ 可选 `uiSchema`（UI 注解层）声明式描述表单：运行时编译为渲染计划，
挂载到 form 族控件树。值管理 / 字段校验状态走 `oas-form` 内核，**错误注入 / 数组级校验 / 联动求值 / 编译**
由本组件承载。

> **值契约（先读）**：`getValues()` 与 `oas-submit.detail.values` 遵循 form 内核字符串语义——叶子恒为
> 字符串（`number` 出 `"42"`、`boolean` 出 `"true"`、数组出 JSON 串）。求值与校验前组件按 schema `type`
> 做只读投影归一（`"42"` → 42 参与比较/校验），**提交值不变**；类型保真输出为后续版本能力。

> 边界：当前能力——声明式编译 / 渲染 / 校验 / 联动（`whenSchema` 与受限表达式轨）/ 数组增删 /
> 受控 `values` / `setValues` / 自定义 widget 注册 / array-table 行内编辑 / 值变换（convert /
> transform）/ 异步选项（options.source）/ 题型控件（matrix / rank）（见下方各节）；未注册 widget
> 命中即开发期告警，不静默失效。不做：分步 / 问卷编排（请用 `oas-questionnaire` 组合）、纯 JS
> 表达式求值、远程 `$ref`、拖拽设计器。

## 基础用法

`schema` / `uiSchema` / `initialValues` 三个对象均支持 **property + JSON attribute 双通道**
（host 框架里直接赋对象即可；静态页可用 `schema='{...}'`）。字段标签取 `title`、说明取 `description`；
`required`（父级数组）编译期转成子字段必填。

<DemoBlock title="基础表单：输入 / 数字 / 开关 / 枚举 / 邮箱">
  <oas-schema-form id="sf-basic" style="width: 100%; max-width: 640px"></oas-schema-form>
  <span id="sf-basic-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  <oas-space style="margin-top: 12px; display: flex">
    <oas-button id="sf-basic-submit" type="primary">submit()</oas-button>
    <oas-button id="sf-basic-validate">validate()</oas-button>
    <oas-button id="sf-basic-values">getValues()</oas-button>
    <oas-button id="sf-basic-reset">reset()</oas-button>
  </oas-space>
</DemoBlock>

## 联动（whenSchema）

`reactions` 挂在**源字段**的 uiSchema 节点上；`whenSchema` 的条件即一段 JSON Schema 校验，`scope` 缺省 = 本字段（`$self`）。
`fulfill` 词表：`visible` / `disabled` / `required` / `value`；`otherwise` 缺省回到静态注解值。
`visible: false` 是**卸载**（值不提交、不参与校验）；数组行内字段卸载保留键位（空串）。依赖图定向刷新——
只有条件依赖的字段变化才会重算视觉。

**值联动（`fulfill.value`）**：条件成立时把表达式结果写入 `target` 字段（字符串按内核字符串语义落地，
数字 / 布尔 / `null` 也可直接写字面量）。`value` 表达式与 `when` 同一编译器、同一依赖图（表达式里读到的
字段变化会重算）；写入的值参与定点迭代（**8 轮上限**，不收敛开发期告警并保留最后一轮），并驱动下游
联动重算。条件不成立时：声明了 `otherwise.value` 就写回落值，否则**保持当前值**（不回收）。
写值只作用于可见目标——`visible: false` 的隐藏 / 卸载语义优先。

<DemoBlock title="按国家隐藏/必填字段，按套餐锁定输入">
  <oas-schema-form id="sf-react" style="width: 100%; max-width: 640px"></oas-schema-form>
  <span id="sf-react-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

<DemoBlock title="值联动：数量 × 单价自动写入合计，合计达标再解锁折扣（改数量试试）">
  <oas-schema-form id="sf-react-value" style="width: 100%; max-width: 640px"></oas-schema-form>
  <span id="sf-react-value-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 联动（when 表达式）

`when` 是受限表达式轨（V1b）：条件写成字符串，路径用 `{path}` 占位（点号 + `[i]`，数组通配 `[]`），
本字段用 `$self`。语法冻结：值（字符串 / 数字 / `true/false/null`）、比较 `== != > >= < <=`
（两侧同为数字按数值、其余按字符串）、逻辑 `&& || !` + 括号、算术 `+ - * / %`（仅数值，非数值操作数
得 `NaN`（运行时），`NaN` 参与比较恒为假）、成员 `in` / `contains()`、函数库
`iif / empty / len / sum / min / max / lower / upper / concat / join / split / substring / replace / trim /
round / abs / floor / ceil / formatDate / dateAdd`（共 20 个；`iif` 惰性求值；字符串拼接用
`concat(...strings)`，`+` 只做数值加法；`formatDate` 冻结 token 表 `yyyy MM dd HH mm ss`、本地时区、
未知 token 原样输出并开发期告警；`dateAdd` 单位 `day / hour / minute / month`——月加减按**月末钳制**
（1-31 加 1 个月 → 2-28，闰年 2-29；负向同样生效），时分秒保留；**不提供 `now()`**——
非确定性与 reaction 静态重算模型冲突，需要当前时间请走受控值）。
**赋值 / 语句 / 循环 / 箭头函数 / 模板串 / 正则 / 属性访问链一律编译期报错**；语法错 / 未知字段 /
未知函数只影响该条 reaction（开发期告警并降级），其余联动照常生效。表达式轨与 `whenSchema` 表达力不同，
不宣称等价——需要复用 JSON Schema 语义时用 `whenSchema`。

宿主函数：`registerExprFunction(name, fn)` 注册后可在表达式里按函数名调用；因依赖不可静态提取，
用到宿主函数的 reaction 按**全量重算**（其余表达式仍走依赖图定向刷新）。注册需发生在设置 schema 之前。
**宿主优先**：与内置同名时宿主实现生效并开发期告警一次（不再被内置静默遮蔽）。

<DemoBlock title="when 表达式：套餐 + 人数决定发票字段可见与备注必填">
  <oas-schema-form id="sf-expr" style="width: 100%; max-width: 640px"></oas-schema-form>
  <span id="sf-expr-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 数组与嵌套

对象数组走 `oas-form-list`：初始数组长度驱动建行（`initialValues.users` 有 1 行就渲染 1 行）、
增删走既有行交互、行内字段按行号重绑。数组级校验（`minItems` / `maxItems` / `uniqueItems` / 必填）
由本组件自跑，错误经 `setErrors` 注入数组路径，渲染在列表下方 `part="array-error"`（`role="alert"`）。

<DemoBlock title="对象数组：初始行 / 增删 / minItems 错误条">
  <oas-schema-form id="sf-array" style="width: 100%; max-width: 680px"></oas-schema-form>
  <span id="sf-array-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  <oas-space style="margin-top: 12px; display: flex">
    <oas-button id="sf-array-submit" type="primary">submit()</oas-button>
    <oas-button id="sf-array-reset">reset()</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="嵌套数组：外层 users，内层 matrix（逐层命名 users.N.matrix.M.label）">
  <oas-schema-form id="sf-nested" style="width: 100%; max-width: 680px"></oas-schema-form>
  <span id="sf-nested-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  <oas-space style="margin-top: 12px; display: flex">
    <oas-button id="sf-nested-values">getValues()</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="空数组 + minItems：提交即触发数组级错误条（part=array-error）">
  <oas-schema-form id="sf-array-required" style="width: 100%; max-width: 680px"></oas-schema-form>
  <span id="sf-array-required-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  <oas-space style="margin-top: 12px; display: flex">
    <oas-button id="sf-array-required-submit" type="primary">submit()</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="嵌套数组的数组级校验：内层标签组 minItems 错误落在该行自己的错误条">
  <oas-schema-form id="sf-array-nested-error" style="width: 100%; max-width: 680px"></oas-schema-form>
  <span id="sf-array-nested-error-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  <oas-space style="margin-top: 12px; display: flex">
    <oas-button id="sf-array-nested-error-submit" type="primary">submit()</oas-button>
  </oas-space>
</DemoBlock>

## 行内编辑表格（array-table）

对象数组还可以用 `uiSchema.widget: 'array-table'` 渲染成行内编辑表格：**行内容仍由本组件渲染**
（每个单元格是一个 `form-item`，值收集 / 校验 / 联动 / 错误注入全部照常），表格只多做二维布局、表头
与行操作列——所以它与 `oas-form-list` 是同一套值语义的两种排版。

- 列定义来自 `items.properties` 的声明顺序；列级注解写在 `users[].字段` 上：`width`（数字按 px，
  字符串按 grid 轨道原样，如 `'2fr'`）、`align`（`left` / `center` / `right`）、`hidden`（隐藏视觉但
  **保留单元格与值**）；`widget` 覆盖同样作用于列内的单元格。
- **单元格不渲染自己的标签**（列头已承载标签），必填字段的 `*` 上移到列头；控件宽度被 `max-width: 100%`
  约束在单元格内（固定像素宽度的控件不会溢出到行操作列）。
- 行操作列（表格尾列）：删除 / 复制 / 上移 / 下移；末尾追加行走表格下方的按钮。语义与 `oas-form-list`
  行尾操作完全一致（值深拷贝 / 值交换、焦点按行位回归、`aria-live` 播报）。
- **列宽拖拽**：列头右侧分隔线可拖拽调宽（指针拖动，或键盘聚焦手柄后 `←` / `→` 每次 8px、`Shift` 24px、
  `Home` 回到 `width` 初始值）；`width` 数值只作初始宽。宽度是**运行时展示态**，不写回 `uiSchema`。
- **列顺序重排**：拖列头可调整列顺序（拖拽中目标列显示插入位提示）；重排同样是展示态，
  `uiSchema` / `items.properties` 顺序仍是权威——字段名、值与校验都不动。
- **跨行粘贴**：在任一单元格粘贴 TSV（`\t` 分列、换行分行）会从当前单元向右下填充，行不足自动补行；
  超过 `maxItems` 截断并以 aria-live + 开发期告警（每实例一次）提示；隐藏列不参与粘贴；
  单值粘贴不接管（原生输入照常）。粘贴值走控件既有写入通道，类型不符由校验链拦下。
  粘贴会派发 `oas-paste`（`detail: { startRow, startColumn, rows, columns, truncated, addedRows }`，
  `addedRows` 为本次补出的行数），组件在同一轮刷新 `dirty` / 联动效果；错误视觉只在**补行粘贴**
  （`addedRows > 0`）时清除，纯值粘贴保持未修复字段的错误提示。
- 事件：`oas-add` / `oas-remove`（`detail: { index }`）、`oas-duplicate` / `oas-move`（`detail: { from, to }`）、
  `oas-paste`（粘贴批量填充）。
- 行操作会改值但**不派发 `oas-values-change`**（事件契约不变）；组件在同一轮里刷新 `dirty`、联动效果与
  受控写基线，宿主只需在自己的 `values` 里跟进（受控模式下组件也不会把行操作结果冲掉）。
- 结构重建（`schema` / `uiSchema` 变化）按**行数快照**恢复行数；`initialValues` 改写与 `reset()`
  则回到初始行数。两个 widget 互相切换不丢数据（行数 + 值快照组合保障）。
- 表格语义用 ARIA（`role="table"` / `columnheader` / `row` / `cell`）+ CSS grid 承载几何，不使用原生
  `<table>`（slot 产不出 `td`，行内容必须留在 light DOM 才能被主表收集）。
- **虚拟滚动（`virtual`）**：千行级数组窗口化——只渲染可视窗口 + overscan（上下各 5 行，`overscan` 可调），
  行高实测校准（`estimated-row-height` 给初始估高，缺省估高会被实测自校准覆盖），滚动用 spacer 占位（总高不变）；行 wrapper 全量留在
  light DOM，`aria-rowcount` 始终报总量、受控 / 校验 / name 重编号 / 行操作 / 粘贴语义不变。视口高度
  `viewport-height` 属性在场时同步写进容器内联 `max-height`（盒高与窗口计算同源，滚动到底尾部行可达；移除属性即回落 CSS 缺省 320px，
  CSS `--oas-array-table-viewport-height` 可覆盖），表头留在滚动区外（天然粘头）；虚拟态「添加行」自动把新行滚入视口并聚焦首字段。
- 与全功能 `oas-table` 的分工：本 widget 面向轻量表单场景，不做分页 / 服务端分片取数 / 批量操作 / 单元格合并
  （本地大数据集用 `virtual` 窗口化渲染）。

<DemoBlock title="行内编辑表格：列级注解 + 行操作（复制 / 上移 / 下移 / 删除）">
  <oas-schema-form id="sf-table" style="width: 100%; max-width: 760px"></oas-schema-form>
  <oas-space style="margin-top: 12px; display: flex; flex-wrap: wrap">
    <oas-button id="sf-table-values">getValues()</oas-button>
    <oas-button id="sf-table-submit" type="primary">submit()</oas-button>
  </oas-space>
  <span id="sf-table-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

<DemoBlock title="列宽拖拽 / 列序重排 / 跨行粘贴（拖动列头右侧分隔线调宽，拖动列头换序；在单元格里粘贴 TSV 如「王五→29→pm」多行）">
  <oas-schema-form id="sf-table-enhance" style="width: 100%; max-width: 760px"></oas-schema-form>
  <oas-space style="margin-top: 12px; display: flex; flex-wrap: wrap">
    <oas-button id="sf-table-enhance-values">getValues()</oas-button>
  </oas-space>
  <span id="sf-table-enhance-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

<DemoBlock title="虚拟滚动（独立用法：点按钮填充 300 行，滚动观察窗口化）">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button id="sf-array-table-virtual-fill" type="button">填充 300 行</oas-button>
    <oas-array-table id="sf-array-table-virtual" name="users" virtual viewport-height="240" overscan="4" style="width: 100%; max-width: 560px"></oas-array-table>
    <span id="sf-array-table-virtual-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  </oas-space>
</DemoBlock>

## 布局：栅格 / 分组 / 标签页

`layout.span`（1-24）在 `layout="grid"` 下占列；`layout.type="group"` 把对象节点渲染为分组容器；
`layout.type="tabs"` + `tabs: [{ key, title, fields }]` 渲染标签页（`role=tablist`，方向键 / Home / End 切页）。
未列入任何标签页的字段并入首个标签页并开发期告警（不静默丢字段）。

<DemoBlock title="分组 + 标签页 + 栅格占列">
  <oas-schema-form id="sf-layout" layout="grid" style="width: 100%; max-width: 760px"></oas-schema-form>
</DemoBlock>

## 错误注入（服务端校验）

`setErrors([{ path, message, severity? }])` 注入服务端错误：路径经 `parseNamePath` 归一
（`users[0].name` 与 `users.0.name` 等价），**注入错误优先于规则错误，直到该字段值再次变化**。
`severity: 'warning'` 只提示不阻断（`role="status"`，不置 `aria-invalid`）；同路径 error 在场时 error 独占显示。

<DemoBlock title="setErrors / clearErrors / warning 双态">
  <oas-schema-form id="sf-errors" style="width: 100%; max-width: 640px"></oas-schema-form>
  <oas-space style="margin-top: 12px; display: flex; flex-wrap: wrap">
    <oas-button id="sf-errors-server">注入服务端错误</oas-button>
    <oas-button id="sf-errors-warning">注入 warning</oas-button>
    <oas-button id="sf-errors-clear">clearErrors()</oas-button>
    <oas-button id="sf-errors-validate">validate()</oas-button>
  </oas-space>
  <span id="sf-errors-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 受控 values 与脏态

受控模式用 property `values`（对象）作为字段值来源：挂载时作为基线，之后每次变化按**叶子路径 diff 写**
（只写变化路径，不重建 DOM、不打断焦点）；值树在**恰为已渲染字段名**的节点整值下发——数组值字段
（`array of enum` → 单控件 `oas-checkbox-group`）宿主写 `{ tags: ['a', 'b'] }` 即整写，对象数组容器键
照常下钻到行字段；宿主删除的键会清空对应字段。宿主写不派发 `oas-values-change`
（防回环），只有用户交互才派发。数组按长度补行（`min` 只增不减，删行仍走 form-list 交互）。
`setValues(patch)` 是同一写通道的方法形态；`dirty` 读的是组件自持的 pristine 快照（内核之外的一小块）。
`values` 与 `initialValues` 同时提供时 `values` 优先。

<DemoBlock title="受控 values：宿主改值 → diff 写入；setValues() 与 dirty">
  <oas-schema-form id="sf-controlled" style="width: 100%; max-width: 640px"></oas-schema-form>
  <span id="sf-controlled-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  <oas-space style="margin-top: 12px; display: flex; flex-wrap: wrap">
    <oas-button id="sf-controlled-next" type="primary">宿主换一批值</oas-button>
    <oas-button id="sf-controlled-clear">清空邮箱</oas-button>
    <oas-button id="sf-controlled-clear-tags">清空标签</oas-button>
    <oas-button id="sf-controlled-dirty">dirty?</oas-button>
  </oas-space>
</DemoBlock>

## 自定义 widget

`registerSchemaWidget(name, tag, { reader, writer })` 把**注册名**映射到自定义元素：schema 里只写注册名
（`uiSchema.widget: 'score'`）。内部自动调 `registerFormControl`（form 内核值收集的唯一扩展口），
所以 `reader` / `writer` 必须按内核契约实现（读字符串、写受控值）。

> **硬约束**：非自定义元素 widget（Vue / React 组件或原生标签）无法参与值收集——内核按元素 tag 匹配读值通道。
> `tag` 不含连字符时注册即开发期告警并拒绝。注册需发生在设置 schema 之前。

<DemoBlock title="自定义 widget：五档评分控件（自定义元素 + reader/writer）">
  <oas-schema-form id="sf-widget" style="width: 100%; max-width: 640px"></oas-schema-form>
  <span id="sf-widget-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 值变换（convert / transform）

值在两个方向上各有一道钩子（**裸键**，注册名由宿主注册；不写函数体，schema 只引用名字）：

- `convert`（入向）：`initialValues` 回填、受控 `values`、`setValues()` 三条入向通道在**写入组件前**换算一次；
  键入交互、结构重建的快照回填、schema `default` 都不经过（否则会二次换算）。空串不调用。
  **钩子可返回 Promise**（如汇率查询）：落地前字段保持宿主原值（陈旧窗口），晚到结果按路径序号守卫丢弃，
  用户编辑优先于在途换算，失败只开发期告警并保留宿主值；`transform` 仍只支持同步（异步返回按恒等处理并告警一次）。
- `transform`（出向）：`getValues()`、`oas-submit` / `oas-validate-fail` / `oas-values-change` 的载荷
  （**就地改写 `detail.values` / `detail.value`**，不停冒泡、`target` 不变）统一换回宿主语义。
- 签名 `(value, fieldPath, wholeValues) => value`；只对**叶子字段**生效（容器节点上写会告警忽略）；
  数组行用通配路径声明（`users[].price`）。钩子抛错或未注册 → 开发期告警 + 恒等回落，不静默改值。
- 内部脏态 / 快照 / 受控写基线一律走内核原始值——出向变换只影响对外的读数与事件，不影响「改没改」的判定。
- 注册：`registerSchemaConverter(name, fn)` / `registerSchemaTransformer(name, fn)`（独立注册表，不与表达式
  函数库同表——表达式不该能调用值变换，也避免命名撞车）。

<DemoBlock title="值变换：宿主给「元」，组件按「分」收集（convert 入 / transform 出）">
  <oas-schema-form id="sf-transform" style="width: 100%; max-width: 640px"></oas-schema-form>
  <oas-space style="margin-top: 12px; display: flex; flex-wrap: wrap">
    <oas-button id="sf-transform-submit" type="primary">submit()</oas-button>
    <oas-button id="sf-transform-values">getValues()</oas-button>
  </oas-space>
  <span id="sf-transform-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

<DemoBlock title="异步换算：convert 返回 Promise（模拟汇率请求，落地前字段保持宿主原值）">
  <oas-schema-form id="sf-transform-async" style="width: 100%; max-width: 640px"></oas-schema-form>
  <oas-button id="sf-transform-async-rerun" style="margin-top: 12px">换一批值（重新换算）</oas-button>
  <span id="sf-transform-async-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 异步选项（options.source）

选项型字段（`oas-select` / `oas-radio-group` / `oas-checkbox-group`）的选项可以来自异步函数：

- `options.source = '<函数名>'`：宿主用 `registerSchemaOptionSource(name, (values, path) => Promise<Option[]>)`
  注册；`Option` 即 `{ label, value, disabled?, description? }`（与静态 `options` 同型）。
- `options.sourceDeps = ['<路径>']`：声明值依赖，依赖值变化自动重载（「A 变 → 重载 B 的选项」），
  未变化不重复请求。
- **三通道优先级**：`enum` / `const`（数据 schema）> `options.options`（静态列表）> `options.source`；
  多通道并存时高优先级胜出并开发期告警一次（另一通道不被静默丢弃）。
- **竞态**：按字段路径做请求序号守卫（晚到的旧响应丢弃）+ 结构重建期间同名/同路径/同依赖值的请求去重 +
  卸载/重连后丢弃。失败态 = 控件下方状态块（错误文案 + 「重试」按钮，i18n）；空结果 = 空态文案；
  加载中由控件自身 `loading` 承载（`oas-select` 沿用既有 `loading`，`oas-radio-group` / `oas-checkbox-group`
  用新增的 `loading` 布尔属性显示 spinner）。`reloadOptions(path?)` 供宿主手动刷新。
- 默认映射落到纯文本输入时，声明了 `options.source` 的字段自动改用 `oas-select`（选项通道需要选项型控件）。
- SSR 首帧没有选项：按空态渲染（无骨架占位），数据在客户端挂载后异步补齐。

<DemoBlock title="异步选项：省份 → 城市（sourceDeps 联动）+ 失败重试">
  <oas-schema-form id="sf-options" style="width: 100%; max-width: 640px"></oas-schema-form>
  <oas-button id="sf-options-reload" style="margin-top: 12px">reloadOptions()</oas-button>
  <span id="sf-options-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 题型控件（matrix / rank）经 uiSchema 配置

题型控件已进内置控件表：`widget: 'oas-matrix'` / `'oas-rank'` 直接指定，数据经 `options` 通道透传——
`rows`（数组 → JSON）给矩阵子问题、`columns`（仅 matrix / 自定义 widget 接受）给矩阵列、
`options` 数组给排序题可排序项。值仍按 form 内核字符串语义收集（JSON 串）。

<DemoBlock title="matrix / rank 纯 JSON 驱动">
  <oas-schema-form id="sf-question-types" style="width: 100%; max-width: 640px"></oas-schema-form>
  <oas-button id="sf-question-types-submit" type="primary" style="margin-top: 8px">提交</oas-button>
  <span id="sf-question-types-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 与 Questionnaire 组合

本组件实现 duck-typed 契约（`getValues()` / `validate()` + 派发 `oas-values-change`），可直接作为
`oas-questionnaire` 的步骤内容——整份问卷纯 JSON 驱动，问卷只管步骤导航与跨步汇总。

<DemoBlock title="问卷每步内嵌 schema-form">
  <oas-questionnaire id="sf-questionnaire" style="width: 100%; max-width: 560px" steps='[{"key":"base","title":"基本信息"},{"key":"extra","title":"补充信息"},{"key":"done","title":"完成"}]'>
    <oas-schema-form slot="step-base" style="width: 100%"></oas-schema-form>
    <oas-schema-form slot="step-extra" style="width: 100%"></oas-schema-form>
    <div slot="step-done" style="color: var(--oas-color-text-secondary)">确认无误后点击「完成」提交整份问卷。</div>
  </oas-questionnaire>
  <span id="sf-questionnaire-output" style="display: block; margin-top: 8px; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 整表禁用（disabled）

`disabled` 属性整表禁用：经内核表单链路下发到全部字段控件与数组增删按钮（自身显式禁用，或经 config-provider 全局禁用注入继承），表单退化为只读展示当前值：

<DemoBlock title="整表禁用（disabled，可切换）">
  <div style="width: 100%; max-width: 640px">
    <oas-schema-form id="sf-host-disabled" disabled style="width: 100%"></oas-schema-form>
    <oas-space style="margin-top: 12px; display: flex">
      <oas-button id="sf-host-disabled-toggle" size="small">解除禁用</oas-button>
      <span id="sf-host-disabled-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">整表禁用中：字段控件与数组增删按钮都不可用</span>
    </oas-space>
  </div>
</DemoBlock>

## 空态与容错

`schema` 缺失/非法、根节点不是 object、零字段都会给出占位文案（非空白渲染），编译错误原因写在占位元素
`title` 上便于排查；空数组有「暂无条目」占位。`uiSchema` 路径必须存在于数据 schema（数组用
`users[].name` 通配），错字开发期告警。

<DemoBlock title="空态（无 schema / schema 非法 / 零字段）">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-schema-form id="sf-empty-none" style="border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md); padding: 8px"></oas-schema-form>
    <oas-schema-form id="sf-empty-bad" schema='{bad json' style="border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md); padding: 8px"></oas-schema-form>
    <oas-schema-form id="sf-empty-fields" style="border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md); padding: 8px"></oas-schema-form>
  </oas-space>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
import { onUpgraded } from '../.vitepress/theme/when-defined'

onMounted(() => {
  // ---- 基础表单 ----
  onUpgraded(document.getElementById('sf-basic'), () => {
    const basic = document.getElementById('sf-basic')
    basic.schema = {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', title: '姓名', minLength: 2 },
        age: { type: 'integer', title: '年龄' },
        vip: { type: 'boolean', title: '会员' },
        plan: { type: 'string', title: '套餐', enum: ['basic', 'pro', 'team'] },
        mail: { type: 'string', title: '邮箱', format: 'email' },
      },
    }
    basic.initialValues = { vip: true, plan: 'basic' }
    const out = document.getElementById('sf-basic-output')
    basic.addEventListener('oas-submit', (e) => {
      out.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
    basic.addEventListener('oas-validate-fail', (e) => {
      out.textContent = `oas-validate-fail：${Object.values(e.detail.errors).join('；')}`
    })
    document.getElementById('sf-basic-submit')?.addEventListener('click', () => basic.submit())
    document.getElementById('sf-basic-validate')?.addEventListener('click', async () => {
      out.textContent = `validate() → ${(await basic.validate()) ? '通过' : '未通过'}`
    })
    document.getElementById('sf-basic-values')?.addEventListener('click', () => {
      out.textContent = `getValues()：${JSON.stringify(basic.getValues())}`
    })
    document.getElementById('sf-basic-reset')?.addEventListener('click', () => {
      basic.reset()
      out.textContent = 'reset()：已回初始值'
    })
  })

  // ---- 联动 ----
  onUpgraded(document.getElementById('sf-react'), () => {
    const react = document.getElementById('sf-react')
    react.schema = {
      type: 'object',
      required: ['plan'],
      properties: {
        plan: { type: 'string', title: '套餐', enum: ['free', 'pro'] },
        country: { type: 'string', title: '国家', enum: ['CN', 'US'] },
        province: { type: 'string', title: '省份（CN 必填）' },
        state: { type: 'string', title: '州（US 可见）' },
        note: { type: 'string', title: '备注（Pro 解锁）' },
      },
    }
    react.initialValues = { plan: 'free', country: 'CN' }
    react.uiSchema = {
      country: {
        reactions: [
          { whenSchema: { schema: { const: 'CN' } }, target: 'province', fulfill: { required: true } },
          { whenSchema: { schema: { const: 'CN' } }, target: 'state', fulfill: { visible: false } },
          { whenSchema: { schema: { const: 'US' } }, target: 'state', fulfill: { required: true } },
          { whenSchema: { schema: { const: 'US' } }, target: 'province', fulfill: { visible: false } },
        ],
      },
      plan: {
        reactions: [
          { whenSchema: { schema: { const: 'free' } }, target: 'note', fulfill: { disabled: true } },
        ],
      },
    }
    const out = document.getElementById('sf-react-output')
    react.addEventListener('oas-values-change', (e) => {
      out.textContent = `当前值：${JSON.stringify(e.detail.values)}`
    })
  })

  // ---- 值联动（fulfill.value） ----
  onUpgraded(document.getElementById('sf-react-value'), () => {
    const form = document.getElementById('sf-react-value')
    form.schema = {
      type: 'object',
      properties: {
        qty: { type: 'integer', title: '数量' },
        price: { type: 'integer', title: '单价' },
        total: { type: 'integer', title: '合计（自动计算）' },
        discount: { type: 'string', title: '折扣（合计满 100 解锁）' },
      },
    }
    form.uiSchema = {
      qty: {
        reactions: [{ when: '{qty} > 0', target: 'total', fulfill: { value: '{qty} * {price}' } }],
      },
      price: {
        reactions: [
          { when: '{total} >= 100', target: 'discount', fulfill: { visible: true }, otherwise: { visible: false } },
        ],
      },
    }
    form.initialValues = { qty: 2, price: 30 }
    const out = document.getElementById('sf-react-value-output')
    form.addEventListener('oas-values-change', (e) => {
      out.textContent = `当前值：${JSON.stringify(e.detail.values)}`
    })
  })

  // ---- 数组 ----
  onUpgraded(document.getElementById('sf-array'), () => {
    const array = document.getElementById('sf-array')
    array.schema = {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员',
          minItems: 1,
          maxItems: 5,
          items: {
            type: 'object',
            required: ['nick'],
            properties: {
              nick: { type: 'string', title: '昵称' },
              mail: { type: 'string', title: '邮箱', format: 'email' },
            },
          },
        },
      },
    }
    array.initialValues = { users: [{ nick: '张三' }] }
    const out = document.getElementById('sf-array-output')
    array.addEventListener('oas-submit', (e) => {
      out.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
    array.addEventListener('oas-validate-fail', (e) => {
      out.textContent = `oas-validate-fail：${Object.entries(e.detail.errors).map(([k, v]) => `${k}=${v}`).join('；')}`
    })
    document.getElementById('sf-array-submit')?.addEventListener('click', () => array.submit())
    document.getElementById('sf-array-reset')?.addEventListener('click', () => {
      array.reset()
      out.textContent = 'reset()：已回初始行'
    })
  })

  // ---- 嵌套数组 ----
  onUpgraded(document.getElementById('sf-nested'), () => {
    const nested = document.getElementById('sf-nested')
    nested.schema = {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员',
          items: {
            type: 'object',
            properties: {
              nick: { type: 'string', title: '昵称' },
              matrix: {
                type: 'array',
                title: '标签组',
                items: { type: 'object', properties: { label: { type: 'string', title: '标签' } } },
              },
            },
          },
        },
      },
    }
    nested.initialValues = { users: [{ nick: '张三', matrix: [{ label: 'A' }, { label: 'B' }] }] }
    const out = document.getElementById('sf-nested-output')
    document.getElementById('sf-nested-values')?.addEventListener('click', () => {
      out.textContent = `getValues()：${JSON.stringify(nested.getValues())}`
    })
  })

  // ---- 空数组 + minItems ----
  onUpgraded(document.getElementById('sf-array-required'), () => {
    const arrayRequired = document.getElementById('sf-array-required')
    arrayRequired.schema = {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员（至少 1 位）',
          minItems: 1,
          items: {
            type: 'object',
            required: ['nick'],
            properties: { nick: { type: 'string', title: '昵称' } },
          },
        },
      },
    }
    const out = document.getElementById('sf-array-required-output')
    arrayRequired.addEventListener('oas-validate-fail', (e) => {
      out.textContent = `oas-validate-fail：${Object.entries(e.detail.errors).map(([k, v]) => `${k}=${v}`).join('；')}`
    })
    arrayRequired.addEventListener('oas-submit', (e) => {
      out.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
    document.getElementById('sf-array-required-submit')?.addEventListener('click', () => arrayRequired.submit())
  })

  // ---- 行内编辑表格（array-table）----
  onUpgraded(document.getElementById('sf-table'), () => {
    const table = document.getElementById('sf-table')
    table.schema = {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员（行内编辑表格）',
          items: {
            type: 'object',
            required: ['nick'],
            properties: {
              nick: { type: 'string', title: '昵称' },
              age: { type: 'integer', title: '年龄' },
              role: { type: 'string', title: '角色', enum: ['dev', 'ops', 'pm'] },
            },
          },
        },
      },
    }
    table.uiSchema = {
      users: { widget: 'array-table' },
      'users[].nick': { width: 160, align: 'left' },
      'users[].age': { width: 96, align: 'right' },
    }
    table.initialValues = {
      users: [
        { nick: '张三', age: 28, role: 'dev' },
        { nick: '李四', age: 32, role: 'ops' },
      ],
    }
    const tableOut = document.getElementById('sf-table-output')
    const reportTable = (label) => {
      tableOut.textContent = `${label}：${JSON.stringify(table.getValues())}（dirty=${table.dirty}）`
    }
    table.addEventListener('oas-duplicate', (e) => reportTable(`oas-duplicate 第 ${e.detail.from + 1} → ${e.detail.to + 1} 行`))
    table.addEventListener('oas-move', (e) => reportTable(`oas-move 第 ${e.detail.from + 1} → ${e.detail.to + 1} 行`))
    table.addEventListener('oas-remove', (e) => reportTable(`oas-remove 第 ${e.detail.index + 1} 行`))
    table.addEventListener('oas-add', () => reportTable('oas-add 末尾追加'))
    document.getElementById('sf-table-values')?.addEventListener('click', () => reportTable('getValues()'))
    document.getElementById('sf-table-submit')?.addEventListener('click', () => table.submit())
    table.addEventListener('oas-submit', (e) => {
      tableOut.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
    table.addEventListener('oas-validate-fail', (e) => {
      tableOut.textContent = `oas-validate-fail：${Object.entries(e.detail.errors).map(([k, v]) => `${k}=${v}`).join('；')}`
    })
  })

  // ---- 表格增强（列宽拖拽 / 列序重排 / 跨行粘贴） ----
  onUpgraded(document.getElementById('sf-table-enhance'), () => {
    const table = document.getElementById('sf-table-enhance')
    table.schema = {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员（可调宽 / 换序 / 粘贴）',
          maxItems: 6,
          items: {
            type: 'object',
            required: ['nick'],
            properties: {
              nick: { type: 'string', title: '昵称' },
              age: { type: 'integer', title: '年龄' },
              role: { type: 'string', title: '角色', enum: ['dev', 'ops', 'pm'] },
            },
          },
        },
      },
    }
    table.uiSchema = {
      users: { widget: 'array-table' },
      'users[].nick': { width: 160 },
      'users[].age': { width: 96, align: 'right' },
      'users[].role': { width: 120 },
    }
    table.initialValues = {
      users: [
        { nick: '张三', age: 28, role: 'dev' },
        { nick: '李四', age: 32, role: 'ops' },
      ],
    }
    const out = document.getElementById('sf-table-enhance-output')
    const report = (label) => {
      out.textContent = `${label}：${JSON.stringify(table.getValues())}（dirty=${table.dirty}）`
    }
    table.addEventListener('oas-paste', (e) => {
      const detail = e.detail
      report(
        `oas-paste 从第 ${detail.startRow + 1} 行第 ${detail.startColumn + 1} 列起，填充 ${detail.rows} 行 × ${detail.columns} 列` +
          (detail.truncated ? '（超出 maxItems 已截断）' : ''),
      )
    })
    document.getElementById('sf-table-enhance-values')?.addEventListener('click', () => report('getValues()'))
  })

  // ---- array-table 虚拟滚动（独立用法）：列定义 + 行模板 JS 注入 + 300 行窗口化 ----
  const virtualTable = document.getElementById('sf-array-table-virtual')
  onUpgraded(virtualTable, () => {
    if (!virtualTable) return
    virtualTable.columns = [
      { key: 'nick', label: '昵称', width: 200 },
      { key: 'age', label: '年龄', width: 96, align: 'right' },
    ]
    const tpl = document.createElement('template')
    tpl.innerHTML =
      '<oas-form-item data-schema-key="field:users.[].nick"><oas-input name="nick"></oas-input></oas-form-item>' +
      '<oas-form-item data-schema-key="field:users.[].age"><oas-input-number name="age"></oas-input-number></oas-form-item>'
    virtualTable.appendChild(tpl)
  })
  document.getElementById('sf-array-table-virtual-fill')?.addEventListener('click', () => {
    if (!virtualTable) return
    virtualTable.setRowCount(300)
    const mounted = virtualTable.shadowRoot?.querySelectorAll('.row-frame').length ?? 0
    const ariaRows = virtualTable.shadowRoot?.querySelector('[role="table"]')?.getAttribute('aria-rowcount') ?? '-'
    const out = document.getElementById('sf-array-table-virtual-output')
    if (out) out.textContent = `已填充：共 ${virtualTable.rowCount} 行 · 视口挂载 ${mounted} 帧 · aria-rowcount=${ariaRows}（总量不窗口化）`
  })

  // ---- 布局 ----
  onUpgraded(document.getElementById('sf-layout'), () => {
    const layout = document.getElementById('sf-layout')
    layout.schema = {
      type: 'object',
      properties: {
        profile: {
          type: 'object',
          title: '账号资料',
          properties: {
            nickname: { type: 'string', title: '昵称' },
            mail: { type: 'string', title: '邮箱', format: 'email' },
            phone: { type: 'string', title: '电话' },
          },
        },
        advanced: {
          type: 'object',
          title: '高级设置',
          properties: {
            region: { type: 'string', title: '区域', enum: ['cn', 'us', 'eu'] },
            quota: { type: 'integer', title: '配额' },
            remark: { type: 'string', title: '备注' },
          },
        },
      },
    }
    layout.uiSchema = {
      profile: { layout: { span: 12, type: 'group', title: '账号资料' } },
      advanced: {
        layout: {
          span: 12,
          type: 'tabs',
          title: '高级设置',
          tabs: [
            { key: 'region', title: '区域', fields: ['region'] },
            { key: 'quota', title: '配额', fields: ['quota', 'remark'] },
          ],
        },
      },
      'profile.nickname': { layout: { span: 12 } },
      'profile.phone': { layout: { span: 12 } },
    }
  })

  // ---- 错误注入 ----
  onUpgraded(document.getElementById('sf-errors'), () => {
    const errors = document.getElementById('sf-errors')
    errors.schema = {
      type: 'object',
      properties: {
        account: { type: 'string', title: '账号' },
        mail: { type: 'string', title: '邮箱', format: 'email' },
      },
    }
    errors.initialValues = { account: 'alice', mail: 'alice@example.com' }
    const out = document.getElementById('sf-errors-output')
    document.getElementById('sf-errors-server')?.addEventListener('click', () => {
      errors.setErrors([
        { path: 'account', message: '服务端：该账号已被占用' },
        { path: 'mail', message: '服务端：该邮箱已注册' },
      ])
      out.textContent = '已注入 2 条服务端错误（改值后自动回落到规则错误）'
    })
    document.getElementById('sf-errors-warning')?.addEventListener('click', () => {
      errors.clearErrors()
      errors.setErrors([{ path: 'mail', message: '建议使用企业邮箱', severity: 'warning' }])
      out.textContent = '已注入 warning：仅提示、不阻断 validate()'
    })
    document.getElementById('sf-errors-clear')?.addEventListener('click', () => {
      errors.clearErrors()
      out.textContent = 'clearErrors()：注入错误已清除'
    })
    document.getElementById('sf-errors-validate')?.addEventListener('click', async () => {
      out.textContent = `validate() → ${(await errors.validate()) ? '通过' : '未通过（看红字）'}`
    })
  })

  // ---- questionnaire 组合 ----
  onUpgraded(document.getElementById('sf-questionnaire'), () => {
    const q = document.getElementById('sf-questionnaire')
    const [base, extra] = q.querySelectorAll('oas-schema-form')
    base.schema = {
      type: 'object',
      required: ['nickname'],
      properties: {
        nickname: { type: 'string', title: '昵称', minLength: 2 },
        mail: { type: 'string', title: '邮箱', format: 'email' },
      },
    }
    extra.schema = {
      type: 'object',
      properties: {
        role: { type: 'string', title: '角色', enum: ['dev', 'ops', 'pm'] },
        tags: { type: 'array', title: '技能标签', items: { enum: ['css', 'js', 'docs'] } },
      },
    }
    const out = document.getElementById('sf-questionnaire-output')
    q.addEventListener('oas-submit', (e) => {
      out.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
  })

  // ---- 空态 ----
  onUpgraded(document.getElementById('sf-empty-fields'), () => {
    const emptyFields = document.getElementById('sf-empty-fields')
    emptyFields.schema = { type: 'object', properties: {} }
  })

  // ---- when 表达式轨 ----
  onUpgraded(document.getElementById('sf-expr'), () => {
    const expr = document.getElementById('sf-expr')
    expr.schema = {
      type: 'object',
      properties: {
        plan: { type: 'string', title: '套餐', enum: ['free', 'pro', 'team'] },
        seats: { type: 'integer', title: '人数' },
        invoice: { type: 'string', title: '发票抬头' },
        note: { type: 'string', title: '备注（非 free 必填）' },
      },
    }
    expr.initialValues = { plan: 'free', seats: 3 }
    expr.uiSchema = {
      plan: {
        reactions: [
          {
            when: "$self != 'free' && {seats} >= 5",
            target: 'invoice',
            fulfill: { visible: true },
            otherwise: { visible: false },
          },
          { when: "$self != 'free'", target: 'note', fulfill: { required: true } },
        ],
      },
    }
    const out = document.getElementById('sf-expr-output')
    expr.addEventListener('oas-values-change', (e) => {
      out.textContent = `当前值：${JSON.stringify(e.detail.values)}（表达式轨按依赖图定向刷新）`
    })
  })

  // ---- 嵌套数组的数组级校验 ----
  onUpgraded(document.getElementById('sf-array-nested-error'), () => {
    const nestedError = document.getElementById('sf-array-nested-error')
    nestedError.schema = {
      type: 'object',
      properties: {
        users: {
          type: 'array',
          title: '成员',
          items: {
            type: 'object',
            properties: {
              nick: { type: 'string', title: '昵称' },
              tags: {
                type: 'array',
                title: '标签（至少 1 个）',
                minItems: 1,
                items: { type: 'object', properties: { label: { type: 'string', title: '标签' } } },
              },
            },
          },
        },
      },
    }
    nestedError.initialValues = { users: [{ nick: '张三', tags: [] }] }
    const out = document.getElementById('sf-array-nested-error-output')
    nestedError.addEventListener('oas-validate-fail', (e) => {
      out.textContent = `oas-validate-fail：${Object.entries(e.detail.errors)
        .map(([key, value]) => `${key}=${value}`)
        .join('；')}`
    })
    nestedError.addEventListener('oas-submit', (e) => {
      out.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
    document.getElementById('sf-array-nested-error-submit')?.addEventListener('click', () => nestedError.submit())
  })

  // ---- 受控 values ----
  onUpgraded(document.getElementById('sf-controlled'), () => {
    const controlled = document.getElementById('sf-controlled')
    controlled.values = { name: '张三', mail: 'zhang@example.com', level: 'basic', tags: ['a', 'b'] }
    controlled.schema = {
      type: 'object',
      properties: {
        name: { type: 'string', title: '姓名' },
        mail: { type: 'string', title: '邮箱', format: 'email' },
        level: { type: 'string', title: '等级', enum: ['basic', 'pro'] },
        // array of enum → 单控件 oas-checkbox-group：数组值字段整写（不按下标拆路径）
        tags: { type: 'array', title: '标签', items: { enum: ['a', 'b', 'c'] } },
      },
    }
    const out = document.getElementById('sf-controlled-output')
    const report = (label) => {
      out.textContent = `${label}：values=${JSON.stringify(controlled.values)}；dirty=${controlled.dirty}`
    }
    report('挂载（宿主 values 为基线）')
    controlled.addEventListener('oas-values-change', () => report('用户编辑后（事件照常派发）'))
    document.getElementById('sf-controlled-next')?.addEventListener('click', () => {
      controlled.values = { name: '李四', mail: 'li@example.com', level: 'pro', tags: ['c'] }
      report('宿主换一批值 → diff 写入')
    })
    document.getElementById('sf-controlled-clear')?.addEventListener('click', () => {
      const next = { ...controlled.values }
      delete next.mail
      controlled.values = next
      report('删除 mail 键 → 字段清空')
    })
    document.getElementById('sf-controlled-clear-tags')?.addEventListener('click', () => {
      const next = { ...controlled.values }
      delete next.tags
      controlled.values = next
      report('删除 tags 键 → 数组值字段整清空')
    })
    document.getElementById('sf-controlled-dirty')?.addEventListener('click', () => report('dirty 检查'))
  })

  // ---- 值变换（convert / transform）----
  onUpgraded(document.getElementById('sf-transform'), () => {
    void import('@oas-ui/ui/form/schema-form').then(({ registerSchemaConverter, registerSchemaTransformer }) => {
      // 注册幂等：重复注册同一名字只覆盖实现，返回的注销函数此处不调用（页面级共享）
      registerSchemaConverter('yuanToCents', (value) => String(Math.round(Number(value) * 100)))
      registerSchemaTransformer('centsToYuan', (value) => (Number(value) / 100).toFixed(2))
      const transform = document.getElementById('sf-transform')
      transform.schema = {
        type: 'object',
        properties: {
          price: { type: 'number', title: '金额（元）' },
          vip: { type: 'boolean', title: '会员价' },
        },
      }
      transform.uiSchema = { price: { convert: 'yuanToCents', transform: 'centsToYuan' } }
      transform.initialValues = { price: 19.9, vip: true }
      const out = document.getElementById('sf-transform-output')
      document.getElementById('sf-transform-submit')?.addEventListener('click', () => transform.submit())
      document.getElementById('sf-transform-values')?.addEventListener('click', () => {
        out.textContent = `getValues()（出向 transform 后）：${JSON.stringify(transform.getValues())}`
      })
      transform.addEventListener('oas-submit', (e) => {
        out.textContent = `oas-submit（transform 后）：${JSON.stringify(e.detail.values)}`
      })
    })
  })

  // ---- 异步换算（convert 返回 Promise）----
  onUpgraded(document.getElementById('sf-transform-async'), () => {
    void import('@oas-ui/ui/form/schema-form').then(({ registerSchemaConverter }) => {
      // 模拟汇率接口：600ms 后返回换算结果；异步窗口内字段保持宿主原值
      registerSchemaConverter(
        'asyncRate',
        (value) => new Promise((resolve) => setTimeout(() => resolve(String(Math.round(Number(value) * 7.2))), 600)),
      )
      const form = document.getElementById('sf-transform-async')
      form.schema = { type: 'object', properties: { usd: { type: 'number', title: '美元金额（换算为人民币分）' } } }
      form.uiSchema = { usd: { convert: 'asyncRate' } }
      form.initialValues = { usd: 10 }
      const out = document.getElementById('sf-transform-async-output')
      out.textContent = '换算中…（字段暂时显示宿主原值）'
      setTimeout(() => {
        out.textContent = `换算完成：${JSON.stringify(form.getValues())}`
      }, 900)
      document.getElementById('sf-transform-async-rerun')?.addEventListener('click', () => {
        out.textContent = '换算中…（新值写入后 600ms 落地）'
        form.setValues({ usd: Math.round(Math.random() * 90 + 10) })
        setTimeout(() => {
          out.textContent = `换算完成：${JSON.stringify(form.getValues())}`
        }, 900)
      })
    })
  })

  // ---- 异步选项（options.source / sourceDeps）----
  onUpgraded(document.getElementById('sf-options'), () => {
    void import('@oas-ui/ui/form/schema-form').then(({ registerSchemaOptionSource }) => {
      let flakyAttempt = 0
      const wait = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 350))
      registerSchemaOptionSource('provinces', () =>
        wait([
          { label: '浙江', value: 'zj' },
          { label: '江苏', value: 'js' },
        ]),
      )
      registerSchemaOptionSource('cities', (values) => {
        const map = {
          zj: [
            { label: '杭州', value: 'hz' },
            { label: '宁波', value: 'nb' },
          ],
          js: [
            { label: '南京', value: 'nj' },
            { label: '苏州', value: 'sz' },
          ],
        }
        return wait(map[values.province] ?? [])
      })
      // 首次失败、重试成功：演示失败态（错误文案 + 重试按钮）
      registerSchemaOptionSource('flakyPlans', () => {
        flakyAttempt += 1
        return flakyAttempt === 1 ? Promise.reject(new Error('demo network error')) : wait([{ label: '标准版', value: 'std' }])
      })
      const options = document.getElementById('sf-options')
      options.schema = {
        type: 'object',
        properties: {
          province: { type: 'string', title: '省份（异步选项）' },
          city: { type: 'string', title: '城市（依赖省份）' },
          plan: { type: 'string', title: '套餐（首次加载失败，可重试）' },
        },
      }
      options.uiSchema = {
        province: { options: { source: 'provinces' } },
        city: { options: { source: 'cities', sourceDeps: ['province'] } },
        plan: { options: { source: 'flakyPlans' } },
      }
      const out = document.getElementById('sf-options-output')
      out.textContent = '省份与套餐正在异步加载（select loading 态）；城市在选中省份后加载。'
      document.getElementById('sf-options-reload')?.addEventListener('click', () => {
        options.reloadOptions()
        out.textContent = 'reloadOptions()：已重新请求全部选项源'
      })
      options.addEventListener('oas-values-change', (e) => {
        out.textContent = `当前值：${JSON.stringify(e.detail.values)}`
      })
    })
  })

  // ---- 题型控件（matrix / rank）：数据经 uiSchema.options 透传 ----
  onUpgraded(document.getElementById('sf-question-types'), () => {
    const types = document.getElementById('sf-question-types')
    types.schema = {
      type: 'object',
      properties: {
        review: { type: 'object', title: '服务评价（矩阵题）' },
        priority: { type: 'array', title: '处理优先级（排序题）', items: { type: 'string' } },
      },
    }
    types.uiSchema = {
      review: {
        widget: 'oas-matrix',
        options: {
          rows: [
            { key: 'speed', label: '响应速度' },
            { key: 'quality', label: '内容质量' },
          ],
          columns: [
            { key: 'bad', label: '差' },
            { key: 'ok', label: '一般' },
            { key: 'good', label: '好' },
          ],
        },
      },
      priority: {
        widget: 'oas-rank',
        options: {
          options: [
            { key: 'urgent', label: '紧急' },
            { key: 'normal', label: '普通' },
            { key: 'low', label: '可延后' },
          ],
        },
      },
    }
    const typesOut = document.getElementById('sf-question-types-output')
    types.addEventListener('oas-values-change', (e) => {
      typesOut.textContent = `当前值：${JSON.stringify(e.detail.values)}`
    })
    types.addEventListener('oas-submit', (e) => {
      typesOut.textContent = `oas-submit：${JSON.stringify(e.detail.values)}`
    })
    document.getElementById('sf-question-types-submit')?.addEventListener('click', () => types.submit())
  })

  // ---- 自定义 widget ----
  onUpgraded(document.getElementById('sf-widget'), () => {
    // 组件入口含 HTMLElement 依赖（SSG 阶段没有该全局）→ 页内按需动态 import
    void import('@oas-ui/ui/form/schema-form').then(({ registerSchemaWidget }) => {
    if (!customElements.get('x-score-input')) {
      customElements.define(
        'x-score-input',
        class extends HTMLElement {
          static get observedAttributes() {
            return ['value']
          }
          connectedCallback() {
            this.render()
          }
          attributeChangedCallback() {
            this.render()
          }
          render() {
            if (!this.shadowRoot) this.attachShadow({ mode: 'open' })
            const current = this.getAttribute('value') ?? ''
            const root = this.shadowRoot
            root.textContent = ''
            for (let score = 1; score <= 5; score++) {
              const button = document.createElement('button')
              const active = current === String(score)
              button.type = 'button'
              button.textContent = String(score)
              button.setAttribute('aria-pressed', String(active))
              button.style.cssText = [
                'margin-inline-end: 4px',
                'padding: 2px 8px',
                'border-radius: var(--oas-radius-sm)',
                'border: 1px solid ' + (active ? 'var(--oas-color-primary)' : 'var(--oas-color-border)'),
                'background: ' + (active ? 'var(--oas-color-bg-hover)' : 'transparent'),
                'color: var(--oas-color-text-primary)',
                'font-weight: ' + (active ? '600' : '400'),
                'cursor: pointer',
              ].join(';')
              button.addEventListener('click', () => {
                this.setAttribute('value', String(score))
                this.dispatchEvent(
                  new CustomEvent('oas-change', { bubbles: true, composed: true, detail: { value: String(score) } }),
                )
              })
              root.appendChild(button)
            }
          }
        },
      )
    }
    registerSchemaWidget('score', 'x-score-input', {
      reader: (element) => element.getAttribute('value') ?? '',
      writer: (element, value) => element.setAttribute('value', value),
    })
    const widget = document.getElementById('sf-widget')
    widget.schema = {
      type: 'object',
      properties: {
        score: { type: 'integer', title: '满意度（1-5）' },
        comment: { type: 'string', title: '补充说明' },
      },
    }
    widget.uiSchema = { score: { widget: 'score' } }
    widget.values = { score: 4 }
    const out = document.getElementById('sf-widget-output')
    widget.addEventListener('oas-values-change', (e) => {
      out.textContent = `当前值：${JSON.stringify(e.detail.values)}（自定义 widget 经 reader 进值收集）`
    })
    })

    // ---- 整表禁用：schema 走 property 通道注入，disabled 由宿主按钮切换 ----
    onUpgraded(document.getElementById('sf-host-disabled'), () => {
      const disabledForm = document.getElementById('sf-host-disabled')
      if (!disabledForm) return
      disabledForm.schema = {
        type: 'object',
        properties: {
          name: { type: 'string', title: '姓名' },
          plan: { type: 'string', title: '套餐', enum: ['basic', 'pro'] },
        },
      }
      disabledForm.initialValues = { name: '示例用户', plan: 'basic' }
    })
    const sfDisabledToggle = document.getElementById('sf-host-disabled-toggle')
    const sfDisabledOut = document.getElementById('sf-host-disabled-out')
    // 整表禁用切换：宿主写 / 摘 disabled 属性即时生效（与 config-provider 全局禁用注入同一通道）
    const renderSfDisabled = () => {
      const disabledForm = document.getElementById('sf-host-disabled')
      if (!disabledForm || !sfDisabledOut || !sfDisabledToggle) return
      if (disabledForm.hasAttribute('disabled')) {
        sfDisabledOut.textContent = '整表禁用中：字段控件与数组增删按钮都不可用'
        sfDisabledToggle.textContent = '解除禁用'
      } else {
        sfDisabledOut.textContent = '已恢复：字段可正常输入、改选'
        sfDisabledToggle.textContent = '重新禁用'
      }
    }
    sfDisabledToggle?.addEventListener('click', () => {
      const disabledForm = document.getElementById('sf-host-disabled')
      if (!disabledForm) return
      if (disabledForm.hasAttribute('disabled')) disabledForm.removeAttribute('disabled')
      else disabledForm.setAttribute('disabled', '')
      renderSfDisabled()
    })
  })
})
</script>

## API

### oas-schema-form

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `disabled` | 整表禁用（经内核表单链路下发到字段与数组增删按钮）。 | — | — |
| `initial-values` | 非受控一次性基线（嵌套对象）。与 schema `default` 深合并，宿主值优先；初始数组长度驱动建行。 | `Record<string, unknown> \| string` | — |
| `label-align` | 透传给内层 oas-form 的标签对齐（top / left / right）。 | — | — |
| `label-width` | 透传给内层 oas-form 的标签宽度。 | — | — |
| `layout` | 透传给内层 oas-form 的布局（`grid` 时字段按 `layout.span` 占列）。 | — | — |
| `schema` | 数据 schema（JSON Schema 子集）。property（对象，推荐）与 attribute（JSON 字符串）双通道；attribute 在 property 之后变化即失效（防 attr/prop 漂移）。 | `unknown` | — |
| `size` | 透传给内层 oas-form 的尺寸档位（支持 `small`/`medium`/`large` 与等价别名 `sm`/`md`/`lg`）。 | — | — |
| `ui-schema` | UI 注解层（裸键：`widget` / `layout` / `options` / `reactions` / `keepValueOnHidden` / `convert` / `transform` / 列级 `width` / `align` / `hidden`）。属性双通道；编译期校验每个路径必须存在于数据 schema。 | `unknown` | — |
| `validate-trigger` | 透传给内层 oas-form 的字段校验触发时机（input / change / blur）。 | — | — |
| `values` | 受控值（V1b）：property（对象）与 attribute（JSON 字符串）双通道。挂载时作为基线，之后按叶子路径 diff 写（不重建 DOM、不打断焦点）；值树在恰为已渲染字段名的节点整值下发（数组值字段如 `array of enum` → `oas-checkbox-group` 直接写 `["a","b"]`，对象数组容器键照常下钻到行字段）；宿主写不派发 `oas-values-change`（防回环）；与 `initialValues` 同时提供时本属性优先。 | `Record<string, unknown> \| string` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `submit` | `submit(): void` | 提交：联动求值 → 内核字段校验 → 数组级校验并注入错误 → 委托内核提交（时序对齐设计稿：先内核、后数组级；oas-submit / oas-validate-fail 由内核派发并穿出，失败载荷含字段错误 ∪ 数组级错误）。 |
| `validate` | `validate(): Promise<boolean>` | 校验：联动求值 → 内核字段校验 → 数组级校验（错误并集），返回是否全部通过。 |
| `getValues` | `getValues(): Record<string, unknown>` | 全表当前值（form 内核字符串语义：叶子恒为字符串，数组出 JSON 串）；配置了 `transform` 的字段按出向变换换回宿主语义。 |
| `reloadOptions` | `reloadOptions(path?: string): void` | 手动重载异步选项（`options.source`）：省略 path = 全部重载；与自动加载共用竞态守卫（seq / 去重 / 卸载丢弃），手动调用强制发起新请求。 |
| `setValues` | `setValues(patch: Record<string, unknown>): void` | 受控写通道（V1b）：按嵌套路径写字段值（走内核 `oas-form.setValues` 与控件 writer 注册表）；路径恰为已渲染字段名时整值写入（数组值字段不按下标拆路径），容器键照常下钻；只写已渲染字段、不派发事件、不重建 DOM；未渲染路径跳过（数组行数由 form-list 维护）。 |
| `setErrors` | `setErrors(list: FormError[]): void` | 注入错误（服务端校验结果）；路径归一与优先级语义由 form 内核承载。 |
| `clearErrors` | `clearErrors(paths?: string[]): void` | 清除注入错误（省略 paths = 清全部）；受影响字段回落规则错误。 |
| `reset` | `reset(): void` | 重置：回初始值、清错误、数组行数回初始长度（不派发事件）。 |
