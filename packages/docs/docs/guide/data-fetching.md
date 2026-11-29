---
description: 组件只声明「我需要哪一段数据」，取数、取消、合并、失败反馈由宿主负责。本页把 table 的 windowed / infinite / server 行模型协议推广为任意组件接服务端数据的标准姿势，并给出缓存 helper 与各组件的懒加载点位。
---

# 数据获取配方

本库不做数据请求（同不做路由）——**组件只声明「我需要哪一段数据」，取数、取消、合并、失败反馈由宿主负责**。但「怎么声明」已经标准化：三套协议覆盖分页浏览、滚动追加与十万行级窗口，另有 `@oas-ui/ui/data/table/advanced` 的 helper 把协议监听、竞态守卫、缓存与失败上报收进宿主侧胶水。本页是这套协议的通用姿势；[服务端窗口取数](/guide/windowed-data) 是 windowed 单协议的完整配方与可运行示例。

## 三个宿主取数协议

三套协议共享同一条边界：**组件计算「要哪一段」并派发请求事件，宿主按事件 detail 取数后回填属性 / 调用回填方法**。组件不持有全量数据（client 形态除外），也不替宿主发 HTTP 请求。

### windowed：窗口切片

适合十万行级、必须滚动浏览的数据集（表格 / 甘特 / 资源 / 树 / 列表）。

- **组件侧**：`windowed` 开启 + `total`（全量行数）+ `window-start`（`data[0]` 的绝对行号）；`data` 只承载 `[window-start, window-start + data.length)` 的切片。
- **请求**：`oas-window-request`，`detail: { start, end, reason, visualStart?, visualEnd? }`（半开区间、绝对行号；`reason` = `init` / `scroll` / `resize` / `data`）。同一期望区间不重复派发；切片被覆盖后复位。
- **回填**：先写 `data` 再写 `window-start`（同一同步段），避免「新切片 + 旧起点」的中间态；按 id 合并编辑回写，**不得整体替换**全量数据。
- **组件已兜底**：同窗口请求去重、已装载区间覆盖判定、滚动帧内请求先于 tbody 重建派发（防清空瞬间的钳制误算）。
- **宿主必须做**：按段（而非按窗口）取数以降低请求数；只保留最新请求；尊重 fetcher 的 `signal`。

### infinite：cursor 触底追加

适合动态流 / 日志 / 搜索结果这类「没有页码、滚到底再加载」的长列表。

- **组件侧**：`infinite` 开启；`total` 可选（未知总数时以宿主空块信号声明到底）；`max-loaded-rows` 可选（缓冲上界，超界淘汰最旧行，游标链与到底信号不受影响）。
- **请求**：`oas-rows-request`，`reason` 为 `load-more`，`detail.cursor` 回传上次 `appendRows` 记录的游标（首次缺省）；排序 / 过滤变更会重置装载并重新请求首块。
- **回填**：`appendRows(rows, { cursor?, total?, requestId? })` 追加；**空数组 = 没有更多**（停止触底并显示「已到底」）；不要把 `data` 属性当追加用——写 `data` 是重置装载缓冲。
- **失败**：`reportRowsError({ requestId, reason?, error? })` 走内建错误条 + `oas-rows-error` + 重试按钮。
- **组件已兜底**：`requestId` 单调递增；`appendRows` 的序号守卫（晚到旧响应静默丢弃、同序号重复回填幂等忽略）；淘汰不重编号；到底信号。
- **宿主必须做**：把请求 detail 的 `requestId` 原样回传给 `appendRows` / `reportRowsError`；自行实现 fetcher 超时。

### server 行模型：分页排序筛选聚合

适合企业数据集：排序 / 过滤 / 分页 / 分组 / 聚合都在服务端完成，`data` 只放当前页切片。

- **组件侧**：`row-model="server"` + `total`（生效前提，随响应回写总行数）+ `pagination`（可选）；`group-by` 同开进入服务端分组协议（宿主返回 `kind: 'group'` 混合行）。
- **请求**：`oas-rows-request`，`detail: { requestId, start, end, sortModel, filterValues, reason, totalKnown, groupBy? }`；`reason` = `init` / `paginate` / `sort` / `filter` / `group` / `refresh`。排序 / 过滤 / 页大小 / 分组键变更会自动重置 `current=1` 再请求。
- **回填**：写 `data` 与 `total`；失败用 `reportRowsError` 收敛 loading 并显示错误条。**不要在同一监听里同步写其它属性**（会重入渲染），回填本身走属性写即可。
- **组件已兜底**：`requestId` 序号守卫；请求在途内建 loading 行；失败保留旧数据 + 错误条 + `oas-rows-error`。
- **宿主必须做**：服务端真实执行排序 / 过滤 / 分组（组件整体跳过本地变换）；分页切片口径与 `start` / `end` 对齐。

### 职责分工速查

| 维度 | 组件负责 | 宿主负责 |
| --- | --- | --- |
| 区间计算 | 窗口 / 游标 / 页码 → 请求 detail | 按 detail 取数（HTTP / RPC） |
| 去重与竞态 | requestId 单调、同窗口去重、序号守卫 | 取消在途、丢弃晚到响应（helper 已内置大部分） |
| 装载与合并 | 切片渲染、绝对行号、淘汰不重编号 | 按 id 合并编辑回写、不整体替换 |
| 反馈 | loading 行 / 错误条 / 重试按钮（server、infinite） | 超时、重试策略、业务错误文案 |
| 数据归属 | 只持有已装载切片 | 持有全量数据与缓存策略 |

## createServerSource / createWindowedSource 缓存范式

两个 helper 都在 `@oas-ui/ui/data/table/advanced`（纯宿主侧模块，不新增组件 API，不改变组件行为）。共同前提：**元素已升级且已连接**（先 `append` 再创建）；**每元素一个 source 实例**（重复创建会双监听双取数并提示一次，请先 `destroy()` 再重建）。

### server 行模型的胶水

```ts
import { createServerSource } from '@oas-ui/ui/data/table/advanced'

const source = createServerSource(table, {
  total: 1000, // 可选：创建时先写入 total（server 生效前提）
  fetchRows: async ({ requestId, start, end, sortModel, filterValues, groupBy, signal }) => {
    // requestId 可透传服务端做 trace；signal 在翻页 / destroy 时中止上一笔
    const res = await api.listOrders({ start, end, sort: sortModel, filter: filterValues, groupBy, signal })
    return { rows: res.list, total: res.total } // 返回 total 时 helper 自动同步 total 属性
  },
})
// source.refresh()：强刷当前页（reason='refresh'，绕过同值去重）
// source.refresh({ purge: true })：清空全部缓存后强制重取
// source.destroy()：解绑监听 + 中止在途 + 清空缓存登记
```

内建缓存默认启用：缓存键 = 完整查询签名（区间 / 排序 / 过滤 / 分组 / 游标，与 `reason` 无关），TTL 默认 5 分钟、条目上界 200（LRU），同键在途请求合并。`cache: false` 完全关闭；`{ ttlMs, maxEntries, staleWhileRevalidate }` 可配——SWR 开启后过期命中先回填陈旧值、再后台重取。**该 helper 只服务「服务端分页 / 分组」形态，不要与 `infinite` 组合**（整页 `data` 覆盖与 `appendRows` 追加语义冲突）；infinite 形态请宿主自管 `oas-rows-request`。

超时与取消属于数据层：组件不内置请求超时，在 `fetchRows` 里组合 helper 的 `signal` 与超时信号：

```ts
fetchRows: async ({ signal, ...rest }) => {
  const res = await api.listOrders({ ...rest, signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) })
  return { rows: res.list, total: res.total }
}
```

### windowed 的胶水

```ts
import { createWindowedSource } from '@oas-ui/ui/data/table/advanced'

const source = createWindowedSource(table, {
  windowSize: 50, // 首屏窗口大小（默认 50；应不大于服务端单次返回上限）
  total: 50000, // 可选；fetch 返回 total 时自动同步
  fetchRows: async ({ start, end, signal }) => {
    const rows = await api.listRows({ start, end, signal })
    return rows // 返回 { rows, total } 也可以
  },
})
// source.refresh()：重拉最近一次窗口（无记录时拉首屏）；source.destroy()：解绑 + 中止在途
```

helper 负责：监听 `oas-window-request`、中止上一笔在途、按实际返回行数记录已装载覆盖、原子回填 `data` / `window-start` / `total`。可选 `visual` 适配器（`getGeometry` / `getDataRange`）供「切片前已有展开行」的视觉协议使用，细节见 [服务端窗口取数](/guide/windowed-data#视觉协议宿主配方-行内嵌展开-切片前已有展开) 与表格页。

> 两个 helper 都只是**宿主侧协议胶水**：它们不改变组件契约，也不替宿主决定缓存后端。要接 IndexedDB / 服务端缓存，替换 `fetchRows` 即可。

## 其它组件的懒加载点位

不是只有 table 能接服务端数据。各组件的取数触发与回填通道不同，但都遵循「事件通知 + 属性回填」：

| 组件 | 取数触发 | 宿主回填 | 失败 / 竞态 |
| --- | --- | --- | --- |
| `oas-table`（windowed） | `oas-window-request` | 写 `data` + `window-start`（先 data 后起点） | `createWindowedSource` 内建中止与覆盖判定 |
| `oas-table`（infinite） | `oas-rows-request`（`reason=load-more`） | `appendRows(rows, { cursor, total, requestId })` | requestId 守卫；空数组 = 到底；`reportRowsError` |
| `oas-table`（server） | `oas-rows-request`（`init` / `paginate` / `sort` / `filter` / `group` / `refresh`） | 写 `data` + `total` | requestId 守卫；`reportRowsError` 内建错误条 |
| `oas-combobox` | 用户输入 `oas-input`（及 `oas-open-change` 展开） | 写 `options` property / 属性，期间置 `loading` | 组件无内建请求协议：宿主自行 debounce、序号丢弃、清 `loading` |
| `oas-auto-complete` | `oas-input`（内置 `debounce`，默认 0） | 写 `options`，期间置 `loading` | 同上；适合「输入即远程建议」 |
| `oas-tree` | `oas-load`（`detail: { key }`，`lazy` 下展开未加载节点） | 回填子节点后重设 `data`；空结果写 `children: []` 标记已加载 | `load` 回调 reject → `oas-load-error`（`detail: { key, error }`）+ 重试 |
| `oas-cascader` | `el.load = ({ option, path, depth }) => Promise<选项数组>`（展开未加载节点） | 由 `load` 返回子级选项，节点可直接带 `isLeaf` | `loading` 期间面板只显示加载占位；失败由宿主在 `load` 内处理 |

两条通用规则：

- **输入类组件没有「请求事件」**：combobox / auto-complete 只负责把用户输入告诉你（`oas-input`），远程匹配 / 排序 / 去重全在宿主；`loading` 是宿主告知组件「请求在途」的开关。
- **树 / 级联的加载状态由组件持有**：`oas-load` 只在展开未加载节点时派发一次；宿主回填后必须重设 `data`（或返回子级），否则组件会一直停在 loading 占位。

## 选型决策表

按「数据规模 × 交互形态」选，不要逐段混用（「只排当前页」是错误语义，组件不提供该配置）：

| 形态 | 适用场景 | 组件职责 | 宿主职责 |
| --- | --- | --- | --- |
| client（全量 `data`） | 万级以内，前端排序 / 过滤 / 分页 | 全量变换、分页切片、渲染 | 一次性提供数据 |
| `row-model="server"` | 企业数据集；排序 / 过滤 / 分组在服务端 | 请求协议、loading / 错误条、requestId 守卫；`createServerSource` 另含缓存 | 服务端执行查询；按 detail 返回当前页 / 分组行 |
| `infinite` | 动态流 / 日志 / 结果流；无翻页 | cursor 链、触底触发、缓冲上界、到底信号 | 按 cursor 返回下一块；`appendRows` 回填 |
| windowed | 十万行级滚动；只喂可视窗口切片 | 窗口计算、占位行、去重 | 分段取数、合并、原子回填；`createWindowedSource` 可选 |
| 宿主自管事件监听 | 深度定制（SSE、自建缓存 / 合并） | 只派发请求事件 | 完全自管取数、取消、错误 |

互斥优先级（同开时）：`windowed` > `row-model="server"`；`windowed` > `infinite`；`pagination` > `infinite`；`infinite` > `row-model="server"`。均一次性 `devWarn`，请按场景二选一。

## 竞态兜底分工

**组件已经兜住的**（宿主无需重复实现）：

- `requestId` 单调递增，`reportRowsError` 只在序号仍为最新时生效。
- `appendRows` 的 `requestId` 守卫：晚到旧响应丢弃、同序号重复回填幂等。
- windowed 的同一期望区间不重复派发、已装载区间覆盖判定。
- server / infinite 的 loading 行、错误条、重试按钮与 `oas-rows-error`。
- infinite 淘汰最旧行不重编号，游标链与到底信号不受缓冲上界影响。

**必须由宿主兜底的**：

- **fetcher 超时**：组件不内置超时；用 `AbortSignal.any([signal, AbortSignal.timeout(ms)])` 或手动 `AbortController` + 定时器。
- **原始监听路径的「只保留最新」**：不经过 helper、直接监听 `oas-window-request` / `oas-rows-request` 时，自己维护序号或 `AbortController`，并在回填前校验。
- **按 id 合并**：编辑回写只含已装载切片；整体替换 `data` 会丢掉未装载行——宿主按 `rowKey` 合并而非整体覆盖。
- **原子回填**：`data` 与 `window-start`（以及视觉协议的 `visual-start`）在同一同步段写入。
- **不要在事件监听里同步写其它属性**：会重入渲染；回填等取数完成后再写。

原始监听的最小竞态模板（不想用 helper 时）：

```ts
let seq = 0
let controller: AbortController | null = null

table.addEventListener('oas-window-request', async (event) => {
  const { start, end } = (event as CustomEvent<{ start: number; end: number }>).detail
  const my = ++seq
  controller?.abort()
  controller = new AbortController()
  const rows = await fetch(`/api/rows?from=${start}&to=${end}`, { signal: controller.signal })
    .then((r) => r.json())
    .catch(() => null)
  if (!rows || my !== seq) return // 晚到 / 失败：丢弃
  table.setAttribute('data', JSON.stringify(rows))
  table.setAttribute('window-start', String(start))
})
```

## 相关

- windowed 单协议完整配方（含视觉协议与甘特 / 资源扩轴）：[服务端窗口取数](/guide/windowed-data)
- 表格协议细节与 API：[表格](/components/table#服务端行模型-row-model-server) · [无限滚动](/components/table#无限滚动-infinite-cursor-分页) · [服务端数据方案选用决策表](/components/table#服务端数据方案选用决策表)
- 取到的数据如何组织成应用状态：[状态管理配方](/guide/state-management)
- 懒加载组件：[Combobox](/components/combobox) · [AutoComplete](/components/auto-complete) · [Tree](/components/tree) · [Cascader](/components/cascader)
