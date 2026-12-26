---
description: 输入框即控件的可过滤组合框：常显可编辑的输入框显示选中项 label，输入实时过滤选项，选中后 value 取 option.value；多选已内建（multiple）。
---

# Combobox 组合框

输入框即控件的可过滤组合框：**常显可编辑的输入框**显示选中项 label，输入实时过滤选项，选中后 `value` 取 `option.value`。多选已内建（`multiple`）。

> **三者怎么选（select / combobox / auto-complete）**
>
> | 组件 | 值的来源 | 输入框形态 | 一句话定位 |
> | --- | --- | --- | --- |
> | `oas-select` | 必须来自选项集合 | 按钮触发，输入框不常显 | 收敛选择的默认形态（含多选/创建/远程全家桶） |
> | `oas-combobox` | 必须来自选项集合 | 输入框即控件，输入仅过滤 | 常显输入框形态的收敛选择（单选 + 多选） |
> | `oas-auto-complete` | **任意自由文本** | 输入框即控件 | 联想输入（值不必来自选项） |
>
> combobox 保持「值恒来自选项」的纯过滤语义：多选已内建（`multiple`，对齐 `oas-select` 多选契约）；**不做** allow-create（创建用 `oas-select allow-create` 或 `oas-dynamic-tags`，自由文本用 `oas-auto-complete`）——与库内已有能力不重复。

## 基础用法

<DemoBlock title="基础用法">
  <oas-combobox placeholder="输入或选择" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"}]'></oas-combobox>
</DemoBlock>

点击/聚焦展开下拉；输入关键字实时过滤（`filterable` 默认开启，子串匹配 label）；`↑`/`↓` 移动高亮、`Enter` 选中、`Esc` 关闭。

## 预设值（受控）

<DemoBlock title="预设值（受控 value）">
  <oas-combobox value="banana" placeholder="已选中的值" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-combobox>
</DemoBlock>

`value` 为受控属性：选中后回写；外部修改属性同样即时反映到输入框 label。

## 外部受控设值

<DemoBlock title="外部受控设值">
  <oas-combobox id="cb-controlled" placeholder="点击按钮外部设值" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-combobox>
  <oas-button id="cb-set-apple" size="small">设为 苹果</oas-button>
  <oas-button id="cb-clear-value" size="small">清空 value</oas-button>
</DemoBlock>

受控模式下宿主可随时通过 `value` 属性驱动组件显示：

## 分组

<DemoBlock title="分组（group）">
  <oas-combobox placeholder="按组浏览" options='[{"group":"温带水果","label":"苹果","value":"apple"},{"group":"温带水果","label":"梨","value":"pear"},{"group":"热带水果","label":"香蕉","value":"banana"},{"group":"热带水果","label":"芒果","value":"mango"},{"label":"其他","value":"other"}]'></oas-combobox>
</DemoBlock>

选项带 `group` 字段时按组渲染组标题（不可选），组内选项缩进；键盘 `↑`/`↓` 跨组连续导航（与 `oas-select` 同一 JSON 契约）。

## 自定义过滤函数

<DemoBlock title="自定义过滤（el.filter）">
  <oas-combobox id="cb-filter" placeholder="输入拼音缩写（pg / xj / cz）" options='[{"label":"苹果","value":"pingguo"},{"label":"香蕉","value":"xiangjiao"},{"label":"橙子","value":"chengzi"}]'></oas-combobox>
  <span id="cb-filter-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 160px"></span>
</DemoBlock>

`el.filter = (option, query) => boolean` 为 JS property 通道（attribute 传不了函数）：接管本地过滤逻辑（如拼音首字母、远程匹配），置 `null` 恢复默认 label 子串过滤；`filterable="false"` 时不参与。

## 尺寸与校验态

<DemoBlock title="尺寸（size）">
  <oas-space size="small" direction="vertical">
    <oas-combobox size="small" placeholder="small" options='[{"label":"苹果","value":"apple"}]'></oas-combobox>
    <oas-combobox placeholder="medium（默认）" options='[{"label":"苹果","value":"apple"}]'></oas-combobox>
    <oas-combobox size="large" placeholder="large" options='[{"label":"苹果","value":"apple"}]'></oas-combobox>
  </oas-space>
</DemoBlock>

<DemoBlock title="校验态（status）">
  <oas-space size="small">
    <oas-combobox status="success" value="apple" options='[{"label":"苹果","value":"apple"}]'></oas-combobox>
    <oas-combobox status="warning" value="apple" options='[{"label":"苹果","value":"apple"}]'></oas-combobox>
    <oas-combobox status="error" value="apple" options='[{"label":"苹果","value":"apple"}]'></oas-combobox>
  </oas-space>
</DemoBlock>

`size` 支持 `small / medium / large`（就近跟随 `oas-config-provider` 注入）；`status` 支持 `success / warning / error`（`error` 同步 `aria-invalid`，可被 `oas-form-item` 校验态驱动）。

## 只读

<DemoBlock title="只读（readonly）">
  <oas-combobox readonly value="apple" placeholder="只读" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-combobox>
</DemoBlock>

`readonly` 可聚焦可复制、不可改值，聚焦与键盘不再展开下拉。

## 受控展开（open）

<DemoBlock title="受控 open + oas-open-change">
  <oas-combobox id="cb-open" placeholder="宿主驱动展开/收起" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-combobox>
  <oas-button id="cb-open-toggle" size="small">切换 open</oas-button>
  <span id="cb-open-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 180px"></span>
</DemoBlock>

`open` 属性为受控展开状态（组件内部交互会同步写回属性并派发 `oas-open-change`，`detail.open` 布尔）；宿主直接写 `open` 属性吸收状态时组件静默不回派（host 已知，避免双向绑定回环）——联动场景（如随外部按钮/快捷键展开）由宿主驱动属性实现。

## 大数据量（虚拟滚动）

<DemoBlock title="万级选项虚拟滚动">
  <oas-combobox id="cb-virtual" virtual item-height="48" clearable placeholder="1 万条选项，滚动流畅" options='[]'></oas-combobox>
</DemoBlock>

设置 `virtual` 后仅渲染可视窗口（复用 `oas-virtual-list` 的窗口计算），万级选项滚动流畅；`item-height` 可调定高（默认 `36`）。键盘 `↑`/`↓` 导航时窗口自动跟随高亮项，`aria-activedescendant` 保持指向可见项；带 `group` 的选项自动回退全量渲染。

**虚拟模式的读屏通道**：焦点必须留在输入框（打字语义），`aria-activedescendant` 跨 shadow 时读屏软件解析不到——活动项变更改经面板内视觉隐藏 live region 播报「选项文本，N 之 M」；展开即播报当前高亮项（每展开周期一次，异步选项到达后补播）。

## 过滤与关闭边界

<DemoBlock title="输入过滤 + 失焦回退">
  <oas-combobox value="apple" placeholder="输入后失焦会自动回退" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"},{"label":"西瓜","value":"watermelon"}]'></oas-combobox>
</DemoBlock>

输入未选中直接失焦/按 `Esc` 时，输入框回退为当前选中项 label（默认非破坏，不丢失已选值）——combobox 的值恒来自选项，自由文本请用 `oas-auto-complete`。

## 不可过滤

<DemoBlock title='关闭过滤（filterable="false"）'>
  <oas-combobox filterable="false" placeholder="输入不过滤，仅键盘选择" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-combobox>
</DemoBlock>

`filterable="false"` 时输入不再过滤选项，仅通过键盘 `↑`/`↓` + `Enter` 或鼠标选择。

## 可清空

<DemoBlock title="可清空（clearable）">
  <oas-combobox clearable value="apple" placeholder="可清空" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-combobox>
</DemoBlock>

有选中值时显示清空按钮，点击清空 `value` 并派发 `oas-clear` 与 `oas-change`。

## 多选（multiple）

设置 `multiple` 进入多选模式（对齐 `oas-select` 多选契约）：`value` 走 JSON 数组字符串，已选项渲染为**可移除标签**（点 `×` 移除单项）；选中后面板**保持展开**、输入框清空过滤词，便于连续挑选；输入仅作过滤（多选下自由输入语义关闭，失焦丢弃过滤词、不影响已选）。`oas-change` 的 `detail` 为 `{ value: string[], options: Array<Option|null> }`；`clearable` 清空全部并派发 `oas-clear`（detail 为清空前的数组）。

<DemoBlock title="多选（multiple + chips）">
  <oas-combobox id="cb-multi" multiple clearable placeholder="输入过滤，可多选" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"},{"label":"西瓜","value":"watermelon"}]'></oas-combobox>
  <span id="cb-multi-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

### 多选上限与标签折叠（max-count / max-tag-count）

`max-count` 限制最多可选数量（仅多选生效）：达上限后未选项在下拉内置灰（`aria-disabled`）、点击/键盘选中被拦截并派发 `oas-exceed-limit`（`detail: { value, max }`），**已选项仍可取消**。`max-tag-count` 显式设置时已选标签单行收纳、超出折叠为 `+N`（悬停 title 汇总被折叠项）；未设置时标签默认换行、触发器自适应增高。

<DemoBlock title="多选上限（max-count=3）+ 标签折叠（max-tag-count=2）">
  <oas-combobox id="cb-multi-max" multiple max-count="3" max-tag-count="2" placeholder="最多选 3 项" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"},{"label":"草莓","value":"strawberry"}]'></oas-combobox>
  <span id="cb-multi-max-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

预设值与外部受控：`value='["apple","banana"]'` 直接驱动已选标签；`el.value` 读到选中数组、写数组（或单值）即刻生效，不派发事件。表单提交走原生 FormData「同名多条」语义（多选每项一条同名 entry）；`required` 校验按「至少选一项」判定。

## 加载中

<DemoBlock title="加载中（loading）">
  <oas-combobox loading placeholder="聚焦查看加载占位" options='[]'></oas-combobox>
</DemoBlock>

`loading` 时下拉显示「加载中…」占位（远程数据场景由宿主在请求期间置位）。

## 空态

<DemoBlock title="无选项（empty）">
  <oas-combobox placeholder="暂无选项" options='[]'></oas-combobox>
</DemoBlock>

选项为空时下拉显示「暂无选项」；输入过滤无匹配时显示「无匹配选项」。

## 禁用

<DemoBlock title="禁用">
  <oas-combobox disabled value="apple" placeholder="禁用" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-combobox>
</DemoBlock>

## 事件

<DemoBlock title="事件输出">
  <oas-combobox id="cb-event" clearable placeholder="输入或选择" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"},{"label":"橙子","value":"orange"}]'></oas-combobox>
  <span id="cb-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

监听 `oas-input`（过滤词）、`oas-change`（选中）、`oas-clear`（清空）、`oas-open-change`（展开迁移）：

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../.vitepress/theme/when-defined'
onMounted(() => {
  const el = document.getElementById('cb-event')
  const out = document.getElementById('cb-output')
  const set = (name, e) => {
    out.textContent = `${name}: ${JSON.stringify(e.detail)}`
  }
  el?.addEventListener('oas-input', (e) => set('oas-input', e))
  el?.addEventListener('oas-change', (e) => set('oas-change', e))
  el?.addEventListener('oas-clear', (e) => set('oas-clear', e))
  el?.addEventListener('oas-open-change', (e) => set('oas-open-change', e))

  // 受控设值 demo：宿主外部驱动 value 属性
  const controlled = document.getElementById('cb-controlled')
  document.getElementById('cb-set-apple')?.addEventListener('click', () => {
    controlled?.setAttribute('value', 'apple')
  })
  document.getElementById('cb-clear-value')?.addEventListener('click', () => {
    controlled?.removeAttribute('value')
  })

  // 自定义过滤 demo：拼音首字母匹配（JS property 通道）
  const filterEl = document.getElementById('cb-filter')
  const filterOut = document.getElementById('cb-filter-output')
  if (filterEl) {
    // 升级守卫：filter 是 function 型 property，升级前写入会被自有属性遮蔽（自定义过滤静默失效）
    whenTagDefined('oas-combobox', () => {
      filterEl.filter = (option, query) => {
        // 实现语义：label 子串命中；value（拼音缩写 pg/xj/cz）按子序列命中
        // （'pg' 以子序列 p..g 命中 pingguo——startsWith 无法兑现缩写承诺，曾长期「无匹配选项」）
        const q = query.toLowerCase()
        if (option.label.toLowerCase().includes(q)) return true
        let i = 0
        for (const ch of q) {
          i = option.value.indexOf(ch, i)
          if (i < 0) return false
          i++
        }
        return true
      }
    })
    filterEl.addEventListener('oas-input', (e) => {
      filterOut.textContent = `过滤词：${e.detail.value}`
    })
  }

  // 受控 open demo：宿主驱动 + 事件回显
  const openEl = document.getElementById('cb-open')
  const openOut = document.getElementById('cb-open-output')
  openEl?.addEventListener('oas-open-change', (e) => {
    openOut.textContent = `oas-open-change: ${e.detail.open}`
  })
  document.getElementById('cb-open-toggle')?.addEventListener('click', () => {
    if (!openEl) return
    if (openEl.hasAttribute('open')) openEl.removeAttribute('open')
    else openEl.setAttribute('open', '')
    // 宿主直接写属性属受控吸收：组件静默（避免双向绑定回环）；内部交互仍会派发事件
    if (openOut) openOut.textContent = '宿主写属性：静默不回派 oas-open-change'
  })

  // 多选 demo：chips 增删 + 事件回显
  const multi = document.getElementById('cb-multi')
  const multiOut = document.getElementById('cb-multi-out')
  const renderMulti = () => {
    if (multiOut) multiOut.textContent = `value: ${multi?.getAttribute('value') ?? ''}`
  }
  multi?.addEventListener('oas-change', renderMulti)
  multi?.addEventListener('oas-clear', renderMulti)
  renderMulti()

  // 多选上限 demo：oas-exceed-limit 可见反馈
  const multiMax = document.getElementById('cb-multi-max')
  const multiMaxOut = document.getElementById('cb-multi-max-out')
  const renderMultiMax = () => {
    if (multiMaxOut) multiMaxOut.textContent = `value: ${multiMax?.getAttribute('value') ?? ''}`
  }
  multiMax?.addEventListener('oas-change', renderMultiMax)
  multiMax?.addEventListener('oas-exceed-limit', (e) => {
    if (multiMaxOut) multiMaxOut.textContent = `已达上限（${e.detail.max} 项），已拦截「${e.detail.value}」`
  })
  renderMultiMax()

  // 虚拟滚动 demo：1 万条选项
  const virtual = document.getElementById('cb-virtual')
  if (virtual) {
    virtual.setAttribute(
      'options',
      JSON.stringify(
        Array.from({ length: 10000 }, (_, i) => ({ label: `选项 ${i}`, value: `v${i}` })),
      ),
    )
  }
})
</script>

## 移动形态（底部抽屉）

触屏（coarse pointer）或窄视口（<768px）下，选项列表自动改由 `oas-bottom-sheet` 底部抽屉承载：贴视口底升起 + 遮罩 + 拖拽把手下滑关闭（点遮罩 / Esc 同样收起），底部避让安全区；输入框保持在原位，聚焦仍在抽屉内弹出列表并可点选；PC 形态保持原有浮层下拉不变。抽屉内选项行触控目标抬升至 44px（`--oas-touch-target-min`）。

## required 必填

<DemoBlock title="required 必填（原生校验链）">
  <oas-combobox required name="fruit" placeholder="选择或输入" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-combobox>
</DemoBlock>

`required` 驱动原生校验链（form-associated）：未填时 `checkValidity()` 为 false（`valueMissing`），原生表单提交被阻止；填写后自动恢复 `:valid`。

程序性读/写当前值走公开 `value` property：`el.value` 读取——选中值（`value` 属性）优先，无选中时键入草稿兜底（FormData 口径）；`el.value = x` 写入——写受控 `value` 属性并按选项 label 回显输入框（label/值分离），不派发事件。

## autocomplete 透传

<DemoBlock title="autocomplete 透传">
  <oas-combobox autocomplete="off" placeholder="浏览器自动填充已关闭" options='[{"label":"苹果","value":"apple"},{"label":"香蕉","value":"banana"}]'></oas-combobox>
</DemoBlock>

`autocomplete` 透传内层原生 input（缺省恒为 `off`：combobox 自绘下拉，浏览器自动补全默认关闭）。浏览器在带 `name` 的原生表单场景据此决定是否回填历史输入。

## API

### oas-combobox

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `autocomplete` | 透传内层原生 input（缺省回落 off） | — | — |
| `clearable` | 可清空（有值时显示清空按钮，清空派发 `oas-clear`） | `boolean` | — |
| `disabled` | 禁用（不可输入、不展开） | `boolean` | — |
| `filterable` | 输入实时过滤 label（`filterable="false"` 关闭本地过滤） | `string` | `true` |
| `item-height` | 虚拟滚动定高（px，配合 `virtual`，默认 36） | `string` | `36` |
| `loading` | 加载占位（下拉显示「加载中…」） | `boolean` | — |
| `max-count` | 多选上限（仅 `multiple` 生效）：达上限未选项置灰拦截并派发 `oas-exceed-limit`，已选项仍可取消 | `string` | — |
| `max-tag-count` | 已选标签折叠数（仅 `multiple` 生效）：显式设置时标签单行收纳、超出折叠为 `+N`（title 汇总被折叠项）；未设置时标签默认换行展示 | `number` | — |
| `multiple` | 多选模式（对齐 oas-select 多选语义：值走 JSON 数组、已选项渲染为可移除标签、选中后面板保持展开连续挑选；输入仅作过滤，自由输入语义关闭） | `boolean` | — |
| `name` | 表单字段名（原生 FormData 提交的 key；多选时作为同名多条 entry 的 key；无 name 浏览器自动不提交） | `string` | — |
| `open` | 受控展开状态（组件内部开合同步写回属性，任何迁移派发 `oas-open-change`；readonly/disabled 下强制收起）；移动形态（触屏/窄视口 <768px）下展开态由 oas-bottom-sheet 底部抽屉承载（下滑/遮罩/Esc 收起），PC 为浮层下拉 | `boolean` | — |
| `options` | 选项，JSON 数组 `[{ label, value, disabled?, group? }]`（group 为分组标题，与 oas-select 同一契约） | `Option[] \| string` | `[]` |
| `placeholder` | 占位提示 | `string` | — |
| `portal` | 下拉面板挂载：默认 `on`——打开时面板 portal 到 body 级宿主（规避捕获祖先的 fixed 包含块改写）；`off` 回退原位。变量/主题经设施转发 | `string` | `on` |
| `readonly` | 只读（可聚焦可复制不可改值，聚焦与键盘不展开下拉） | `boolean` | — |
| `required` | 必填标记（驱动原生校验链 valueMissing；不透传内层控件） | `boolean` | — |
| `size` | 尺寸档位：small / medium / large（默认 medium，就近跟随 config-provider 注入）；`sm`/`md`/`lg` 为等价别名 | `string` | `medium` |
| `status` | 校验态：success / warning / error（error 同步 aria-invalid，可被 oas-form-item 校验驱动） | `string` | — |
| `value` | 当前值（受控，选中项 `option.value`；`multiple` 时为 JSON 数组字符串） | `string \| string[]` | — |
| `virtual` | 虚拟滚动（复用 oas-virtual-list 仅渲染可视窗口；带 group 的选项自动回退全量渲染） | `boolean` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `filter` | 自定义过滤函数（property 通道，`(option, query) => boolean`） | `((option: Option, query: string) => boolean) \| null` | — |
| `value` | 当前值：单选为选中值字符串（无选中时键入草稿兜底）；`multiple` 时为选中值数组 | `string \| string[]` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-change` | 选中/清空/移除变化，单选 `detail: { value }`；多选 `detail: { value: string[], options: Array<Option\|null> }`（对齐 oas-select 多选口径） |
| `oas-clear` | 点击清空按钮，单选 `detail: { value }`（清空前的值）；多选 `detail: { value: string[] }`（清空前的数组） |
| `oas-exceed-limit` | 多选达 max-count 上限后的越界选择尝试，`detail: { value, max }` |
| `oas-input` | 输入过滤词，`detail: { value }` |
| `oas-open-change` | 内部交互导致的开合派发，`detail: { open }`；宿主直接写 open 属性静默不回派 |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |

键盘：`Enter` / 聚焦展开，`↑`/`↓` 移动高亮，`Enter` 选中，`Esc` 关闭并回退。IME 组合期（含 `Enter` / `Esc` / `↓` / `Tab`）按键整段交还输入法，`compositionend` 后按最终串过滤一次。展开态 `Tab`（含 `Shift+Tab`）先收面板再放行顺序导航，焦点落在面板外下一可聚焦元素。焦点不在组件内时（宿主编程展开、焦点被移走）按 `Tab` 先收面板再继续导航。
