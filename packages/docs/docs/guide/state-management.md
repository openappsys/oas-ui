---
description: Web Components 最常被含糊带过的四件事里，「状态管理」排第一。本页把组件库已经给出的答案钉成一篇：组件内受控 / 非受控、URL 驱动、localStorage 同步、跨组件聚合提交。
---

# 状态管理配方

Web Components 常被质疑的四件事——状态管理、数据获取、样式隔离、性能优化——本库都有明确答案，只是答案散落在组件页与规范里。本页负责把**状态管理**钉成一篇：**组件不做应用级 store，宿主 store + `oas-*` 事件是标准答案**。下面四个场景给的是这套边界的落地姿势。

## 场景一：组件内受控 / 非受控

组件级只分两种模式，选错模式比选错库更常见：

- **非受控**：不传受控属性，用户交互后从事件 `detail` 取值（`oas-change` / `oas-sort-change` / `oas-filter-change` 等）。
- **受控**：宿主传入属性（`value` / `checked` / `sort-key` / `sort-order` / `filter-values` 等），组件在交互后把最新值**写回同名属性**；宿主读属性即得当前值，事件只作通知。两处不一致时以宿主写入的属性为准。

命名与写回时机遵循统一规范：受控属性与事件 `detail` 一一对应，事件不是「唯一真相」，组件内部状态只是属性的投影。完整口径见仓库 [ui-spec](https://github.com/openappsys/oas-ui/blob/main/docs/ui-spec.md) 的受控 / 非受控章节；具体示例见 [Input](/components/input)、[Combobox](/components/combobox)、[Table 的受控排序](/components/table#受控排序与行选中)。

> 判断口诀：**宿主需要读回或改写这个值 → 受控；只需要知道「用户做了什么」→ 非受控**。两者不要混用（一半靠属性、一半靠事件回写），否则容易出现「用户点了但宿主状态没变」的错觉。

## 场景二：URL 驱动（table 排序 / 过滤与 query 同步）

列表页最常见的诉求是「刷新后还在原筛选、链接能分享、前进后退不丢状态」。做法只有一条：**URL 是唯一真源，表格受控属性是它的投影**。三个方向：

1. **读 URL 初始化**：挂载时把 `sort` / `order` / `filters` 解析成 `sort-key` / `sort-order` / `filter-values`。
2. **变更写 URL**：监听 `oas-sort-change` / `oas-filter-change`，把组件已写回的受控属性同步进 query（`history.replaceState`，不产生历史记录）。
3. **前进 / 后退回填**：`popstate` 时重新解析 URL 并写回属性；这一步不要再次写 URL，否则形成回环。

```ts
const table = document.querySelector('oas-table')!

// 1) 读 URL → 受控属性
const applyUrl = (): void => {
  const params = new URLSearchParams(location.search)
  const sort = params.get('sort')
  const order = params.get('order')
  if (sort && (order === 'asc' || order === 'desc')) {
    table.setAttribute('sort-key', sort)
    table.setAttribute('sort-order', order)
  } else {
    table.removeAttribute('sort-key')
    table.removeAttribute('sort-order')
  }
  const filters = params.get('filters')
  if (filters) table.setAttribute('filter-values', filters)
  else table.removeAttribute('filter-values')
}

// 2) 受控属性 → URL（事件只是触发时机，值从属性读，保证与组件一致）
const writeUrl = (): void => {
  const params = new URLSearchParams(location.search)
  const sort = table.getAttribute('sort-key')
  const order = table.getAttribute('sort-order')
  if (sort && order) {
    params.set('sort', sort)
    params.set('order', order)
  } else {
    params.delete('sort')
    params.delete('order')
  }
  const filters = table.getAttribute('filter-values')
  if (filters) params.set('filters', filters)
  else params.delete('filters')
  history.replaceState(null, '', `${location.pathname}?${params}`)
}

table.addEventListener('oas-sort-change', writeUrl)
table.addEventListener('oas-filter-change', writeUrl)

// 3) 前进 / 后退：URL → 受控属性（只回填，不再写 URL）
window.addEventListener('popstate', applyUrl)

applyUrl()
```

要点与坑：

- **写属性就是发请求**：`row-model="server"` / `infinite` 形态下，排序 / 过滤属性变化会驱动 `oas-rows-request`（`reason` 为 `sort` / `filter`），宿主无需再手工调用取数。
- **多列排序**：`multi-sort` 是 JSON 数组属性，序列化进 query 时按同样的 JSON 字符串读写即可；单列 `sort-key` / `sort-order` 与它同时在场时以 `multi-sort` 为准。
- **过滤值是 JSON 对象串**：`filter-values` 的格式就是 `{"city":"上海"}`，直接塞进 query 时交给 `URLSearchParams` 编码；组件清除过滤后会写空串，按「无过滤」处理。
- **不要监听自己写出的 URL**：`replaceState` 不触发 `popstate`，天然无回环；只有用户前进 / 后退才回填。

## 场景三：存储同步（localStorage）

用户下次打开同一列表时想沿用上次的排序与过滤，用 table 的**实例插件**把「视图状态」挂到 `localStorage`。这里直接复用 [Table 插件节的示范插件：视图状态持久化](/components/table#示范插件-视图状态持久化)，不重复贴实现：

<!-- md-code:no-check 原因：import './table-plugins' 指向读者自己项目里的本地文件 -->
```ts no-check
// createViewStatePersistence 的完整实现（约 40 行）见上面链接，直接拷贝即用
import { createViewStatePersistence } from './table-plugins'

table.plugins = [createViewStatePersistence('my-app:orders:view')]
```

该示范插件的行为口径（与官方插件机制一致）：

- **只回填宿主未设置的项**：模板里写了 `sort-key` 就以模板为准，存储值不会覆盖显式初值。
- **存储不可用静默降级**：隐私模式 / 配额超限 / JSON 损坏时按「不持久化」继续运行，不影响表格。
- **实例级状态封在闭包**：插件对象可能被多个表格共享，工厂函数每次产出新对象，不跨实例串状态。
- **自动清理**：`api.onCleanup` 在插件移除 / 表格断开时退订，不会留下悬挂监听。

需要**跨标签页同步**时，在宿主侧补一个 `storage` 监听（插件本身只负责本页写入；另一标签页写入不会触发本页的 `storage` 之外的任何通知）：

```ts
window.addEventListener('storage', (event) => {
  if (event.key !== 'my-app:orders:view' || !event.newValue) return
  const saved = JSON.parse(event.newValue) as Record<string, string>
  if (saved.sortKey) table.setAttribute('sort-key', saved.sortKey)
  if (saved.sortOrder) table.setAttribute('sort-order', saved.sortOrder)
  if (saved.multiSort) table.setAttribute('multi-sort', saved.multiSort)
  if (saved.filterValues) table.setAttribute('filter-values', saved.filterValues)
})
```

> 存储同步的职责边界：**组件不读写任何存储**（`localStorage` / `sessionStorage` / IndexedDB 都是宿主选择）。插件只是把官方宿主 API 组合成可复用的形态，换存储后端只需改示范插件里的 `read` / `save` 两个函数。

## 场景四：跨组件聚合（form 聚合提交）

多个控件组成一个业务表单时，标准做法是把 **form 当写入通道、宿主 store 当唯一真相**，而不是让控件之间互相监听。两种形态按场景选：

**原生 form 聚合（一次性提交）**：`oas-form` 给带 `name` 的字段做收集与校验，提交时派发 `oas-submit`，`detail.values` 是嵌套结构（`profile.city`、`users.0.name` 等点路径会组装回对象）。注意 `oas-form` 在 shadow 内包了原生 `<form>`，light DOM 的按钮没有原生 submit 语义，要从按钮点击处调用公开方法：

```ts
form.addEventListener('oas-submit', async (event) => {
  const values = event.detail.values
  await api.save(values)
})

// light DOM 的 oas-button 点击：委托内部 form 的 requestSubmit，校验与事件语义不变
submitButton.addEventListener('oas-click', () => form.submit())
```

校验失败时派发 `oas-validate-fail`、不派发 `oas-submit`；字段级校验提示由 form 内核渲染。需要字段级联动 / 实时聚合时，改用受控形态。

**schema-form 受控 values（实时聚合）**：`oas-schema-form` 的 `values` property 是字段值来源，宿主每次变化按叶子路径 diff 写入（不重建 DOM、不打断焦点）；只有**用户交互**才派发 `oas-values-change`，宿主写 `values` 不会回声，因此可以直接把事件结果存回 store 再写回：

```ts
let store = { name: '', tags: [] as string[] }

schema.values = store // 初始 / 外部数据变更：宿主写不派发事件，无回环
schema.addEventListener('oas-values-change', (event) => {
  store = event.detail.values
})
schema.addEventListener('oas-submit', (event) => {
  store = event.detail.values
  api.save(store)
})
```

> 聚合的边界：**组件之间不直接通信**。表格选中行 → 表单初值、表单提交 → 表格刷新这类跨组件协作，一律经宿主 store / 业务函数中转，组件只负责派发 `oas-*` 事件。需要就近注入配置（主题、locale、尺寸）时用 `oas-config-provider` 的 provider 模式，那属于配置面，不是业务状态。

## 四痛点闭环：样式隔离与性能

状态管理的答案是「宿主持有状态、组件投影状态」；另外两个痛点在本库里已经由机制兜住，这里只点到：

- **样式隔离**：Shadow DOM 让组件样式与页面互不污染；主题走 CSS 变量 token（含暗色 / 高对比变体），定制三层开口为 CSS 变量 → `::part()` → slot。详见 [主题与自定义](/guide/theming) 与 [设计 Token](/guide/tokens)。
- **性能**：不是口头承诺——按需入口 + 链式体积预算 + CI `perf:size` / `perf:browser` 门禁逐版本防退化；大数据量场景直接用窗口取数协议（见 [数据获取配方](/guide/data-fetching)）。

## 相关

- 数据从哪来：[数据获取配方](/guide/data-fetching) · [服务端窗口取数](/guide/windowed-data)
- 表格能力：[表格组件](/components/table) · [插件机制](/components/table#插件机制-plugins-实例注入) · [单元格右键菜单](/components/table#单元格右键菜单-oas-cell-context)
- 表单能力：[表单](/components/form) · [声明式表单](/components/schema-form)
- 事件与集成约定：[快速开始的事件约定](/guide/getting-started#事件约定-重要) · [框架接入](/guide/frameworks)
