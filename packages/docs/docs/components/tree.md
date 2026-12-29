---
description: 用于展示层级数据，支持展开/收起、选中、级联勾选、点选多选、搜索过滤、懒加载、键盘操作与节点拖拽。
---

# Tree 树

用于展示层级数据，支持展开/收起、选中、级联勾选、点选多选、搜索过滤、懒加载、键盘操作与节点拖拽。

> **⚠️ 破坏性变更（v2.5）：`expanded` / `checked` 由「逗号分隔字符串」改为「JSON 字符串数组」。**
> 旧写法 `expanded="a,b"` / `checked="a-1,b"` 已失效，请迁移为 `expanded='["a","b"]'` / `checked='["a-1","b"]'`。
> 迁移原因：key 本身含逗号时逗号串会解析错误；JSON 数组与 `oas-tree-select` 的 `expanded`/`value` 形态统一。
> 若 key 可能含逗号等特殊字符，旧版数据会丢节点，升级后请按数组形态重建属性。

## 基础用法

<DemoBlock title="层级树">
  <div style="width: 100%">
    <oas-tree data='[{"key":"a","label":"节点 A","children":[{"key":"a-1","label":"子节点 1"},{"key":"a-2","label":"子节点 2"}]},{"key":"b","label":"节点 B","children":[{"key":"b-1","label":"子节点 1"}]},{"key":"c","label":"节点 C"}]'></oas-tree>
  </div>
</DemoBlock>

点击展开按钮显示 / 收起子节点，点击节点文本选中该节点；树支持完整键盘操作（↑/↓ 移动焦点、→ 展开、← 收起、Home/End、Space 勾选、Enter 选中）。

触屏适配：展开按钮图标保持 20px，触控（coarse pointer）下命中区自动扩到 44px 触控目标（透明热区外扩），点中率与视觉密度兼顾。

<DemoBlock title="展开态持久化（oas-expand → 宿主存储 → 初始回灌）">
  <div style="width: 100%">
    <oas-tree id="tree-persist" data='[{"key":"pa","label":"节点 A","children":[{"key":"pa-1","label":"子节点 1"},{"key":"pa-2","label":"子节点 2"}]},{"key":"pb","label":"节点 B","children":[{"key":"pb-1","label":"子节点 1"}]},{"key":"pc","label":"节点 C"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      已持久化的展开 key：<span id="tree-persist-status" style="font-family: ui-monospace, monospace">—</span>（刷新页面后恢复）
    </p>
  </div>
</DemoBlock>

展开态持久化**监听 `oas-expand` 即可，不要轮询 `expanded` 属性**——每次交互都会带出变更明细，回写宿主存储后下次渲染把 key 数组灌回 `expanded`：

```js
const KEY = 'tree-expanded'
tree.addEventListener('oas-expand', (e) => {
  const keys = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]'))
  e.detail.expanded ? keys.add(e.detail.key) : keys.delete(e.detail.key)
  localStorage.setItem(KEY, JSON.stringify([...keys]))
})
tree.setAttribute('expanded', localStorage.getItem(KEY) ?? '[]') // 初始回灌
```

`oas-expand` 覆盖全部**用户交互**（展开箭头、`expand-trigger="node"`、键盘 →/←）；命令式方法（`expand` / `collapse` / `expandAll` / `collapseAll` / `scrollTo`）只写 `expanded` 不派发事件，若同时使用请在调用后自行持久化该属性。

## 受控展开与选中

<DemoBlock title="初始展开与选中">
  <div style="width: 100%">
    <oas-tree expanded='["a"]' selected="a-1" data='[{"key":"a","label":"节点 A","children":[{"key":"a-1","label":"子节点 1"},{"key":"a-2","label":"子节点 2"}]},{"key":"b","label":"节点 B"}]'></oas-tree>
  </div>
</DemoBlock>

`expanded` 为 JSON 字符串数组（如 `'["a","b"]'`），`selected` 为选中节点 key。也可组合 `default-expand-all`（首次全展开，显式 `expanded` 优先）、`auto-expand-parent`（外部注入深层 key 时自动补全祖先）、`expand-trigger="node"`（点击节点即展开/收起）。

## 勾选（级联）

<DemoBlock title="勾选级联（父选全勾、半选回显）">
  <div style="width: 100%">
    <oas-tree id="tree-check" checkable check-strategy="all" expanded='["grp"]' data='[{"key":"grp","label":"研发团队","children":[{"key":"fe","label":"前端组","children":[{"key":"a-1","label":"成员 A"},{"key":"a-2","label":"成员 B"}]},{"key":"be","label":"后端组","children":[{"key":"b-1","label":"成员 C"},{"key":"b-2","label":"成员 D"}]}]},{"key":"ops","label":"运维"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      勾选集合（checked 属性，JSON 数组）：<span id="tree-check-value" style="font-family: ui-monospace, monospace">—</span>
    </p>
  </div>
</DemoBlock>

`checkable` 开启勾选后为**级联模型**（与 `oas-tree-select` 语义一致）：勾选父级自动勾选其全部可勾选子级；某父级的全部子级被勾选后父级自动收敛为勾选；部分子级勾选时父级复选框显示半选（`indeterminate`）。

<DemoBlock title="非级联勾选（check-strictly）与默认展开">
  <div style="width: 100%">
    <oas-tree checkable check-strictly default-expand-all auto-expand-parent data='[{"key":"x","label":"父级 X（勾选不级联）","children":[{"key":"x-1","label":"子级 1"},{"key":"x-2","label":"子级 2"}]},{"key":"y","label":"父级 Y"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <code>check-strictly</code> 关闭级联（勾选父级不影响子级）；<code>default-expand-all</code> 初始全展开；<code>auto-expand-parent</code> 宿主写入 <code>expanded</code> 属性时自动补全祖先展开（勾选/点选不触发）。
    </p>
  </div>
</DemoBlock>

<DemoBlock title="空态（empty 文案与空态插槽）">
  <div style="width: 100%">
    <oas-tree empty="树是空的"></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <code>empty</code> 属性自定义空态文案；也可用 <code>template[slot="empty"]</code> 放富内容。
    </p>
  </div>
</DemoBlock>

- `check-strategy`：`all`（默认，父级+子级全进值）/ `parent`（子级全选时以父级代表，只保留父级）/ `child`（只保留叶子）；
- `check-strictly`：父子解耦，勾选互不级联、无半选；
- 数据字段可加 `disableCheckbox: true` 禁单个节点勾选（级联跳过）；整树禁交互用组件级 `disabled` 属性。

## 点选多选

<DemoBlock title="点选多选（multiple，再点取消）">
  <div style="width: 100%">
    <oas-tree multiple selected='["a-1","c"]' data='[{"key":"a","label":"节点 A","children":[{"key":"a-1","label":"子节点 1"},{"key":"a-2","label":"子节点 2"}]},{"key":"b","label":"节点 B","disabled":true},{"key":"c","label":"节点 C"}]'></oas-tree>
  </div>
</DemoBlock>

设置 `multiple` 后 `selected` 变为 JSON 字符串数组：普通点击切换该项（再点已选项取消）、Ctrl/⌘ 点击切换、**Shift 点击按当前可见顺序从锚点范围选择**（Ctrl/⌘+Shift 并入现有选择，纯 Shift 替换）；**Shift+↑/↓ 按可见顺序把锚点范围扩到当前行**。`oas-select` 的 `detail` 同时带 `selectedIds` 全量选中集合。勾选（checkable）与点选（multiple/selected）是两套独立模型，可同时启用。

## 展开行为

<DemoBlock title="手风琴（accordion）+ 树线（tree-lines）+ 点击节点展开">
  <div style="width: 100%">
    <oas-tree accordion expand-trigger="node" tree-lines data='[{"key":"g1","label":"分类 1","children":[{"key":"g1-1","label":"条目 1"}]},{"key":"g2","label":"分类 2","children":[{"key":"g2-1","label":"条目 2"}]},{"key":"g3","label":"分类 3","children":[{"key":"g3-1","label":"条目 3"}]}]'></oas-tree>
  </div>
</DemoBlock>

- `accordion`：展开某节点时自动收起同层兄弟（手风琴互斥）；
- `tree-lines`：渲染祖辈缩进引导线（属性名与 `oas-tree-select` 一致）；
- `expand-trigger="node"`：点击节点文本同时展开/收起（缺省 `"toggle"` 只点箭头）；
- `auto-expand-parent`：宿主 `setAttribute('expanded', '["深层key"]')` 时组件自动补全祖先展开。

## 搜索过滤

<DemoBlock title="树内过滤（命中保留祖先与子树 + 可选高亮）">
  <div style="width: 100%">
    <oas-input id="tree-filter-input" placeholder="输入关键词过滤（如：React）" style="width: 100%; margin-bottom: var(--oas-space-2)"></oas-input>
    <oas-tree id="tree-filter" filter-highlight data='[{"key":"fe","label":"前端","children":[{"key":"fe-react","label":"React 团队","children":[{"key":"r1","label":"成员 R"}]},{"key":"fe-vue","label":"Vue 团队"}]},{"key":"be","label":"后端","children":[{"key":"be-node","label":"Node 团队"}]}]'></oas-tree>
  </div>
</DemoBlock>

`filter` 为搜索词（属性驱动，搜索框由宿主自配，示例用 `oas-input` 联动）。命中后保留其全部祖先（路径）与全部后代（命中即含子树），不依赖展开状态；无命中显示空态。`filter-highlight` 开启时默认 label 文本命中片段包 `<mark>` 高亮；也可用属性回调 `filterNode(label, node)` 自定义命中判定（缺省 label 包含关键词，大小写不敏感）。

## 字段映射

<DemoBlock title="字段别名（field-names）">
  <div style="width: 100%">
    <oas-tree field-names='{"key":"id","label":"name","children":"subs","disabled":"off"}' expanded='["dept"]' data='[{"id":"dept","name":"部门","subs":[{"id":"alice","name":"Alice"},{"id":"bob","name":"Bob","off":true}]}]'></oas-tree>
  </div>
</DemoBlock>

宿主数据结构不同时用 `field-names` 映射（JSON 对象，键：`key`/`label`/`children`/`disabled`/`isLeaf`/`loaded`，值对应数据里的字段名），在数据入口归一化一次，与 `oas-tree-select` 共用同一套字段归一。

## 禁用状态

<DemoBlock title="节点禁用（disabled / selectable / disableCheckbox）">
  <div style="width: 100%">
    <oas-tree expanded='["p"]' data='[{"key":"p","label":"权限","children":[{"key":"read","label":"只读","disabled":true},{"key":"write","label":"写权限","disableCheckbox":true},{"key":"no-sel","label":"不可点选","selectable":false}]}]'></oas-tree>
  </div>
</DemoBlock>

- 节点 `disabled: true`：整行不可交互（点选/展开/勾选）；
- 节点 `selectable: false`：点选与键盘选中被排除，勾选与展开不受影响；
- 节点 `disableCheckbox: true`：复选框禁用且不进级联；
- 组件级 `disabled` 属性：整树禁交互（只读展示树）。

组件级禁用可动态切换（宿主写 / 摘 `disabled` 属性即时生效，config-provider 全局禁用注入走同一通道）：

<DemoBlock title="整树禁用（disabled，可切换）">
  <div style="width: 100%">
    <oas-tree id="tree-host-disabled" disabled checkable expanded='["p"]' data='[{"key":"p","label":"根节点","children":[{"key":"p-1","label":"子节点 1"},{"key":"p-2","label":"子节点 2"}]}]'></oas-tree>
    <oas-space size="small" style="margin-top: var(--oas-space-2)">
      <oas-button id="tree-host-disabled-toggle" size="small">解除禁用</oas-button>
      <span id="tree-host-disabled-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">整树禁用中：点选 / 展开 / 勾选都不响应</span>
    </oas-space>
  </div>
</DemoBlock>

## 命令式方法与滚动

<DemoBlock title="全部展开 / 收起 / 定位">
  <div style="width: 100%">
    <div style="display: flex; gap: var(--oas-space-2); margin-bottom: var(--oas-space-2)">
      <oas-button id="tree-cmd-expand-all" size="small">全部展开</oas-button>
      <oas-button id="tree-cmd-collapse-all" size="small">全部收起</oas-button>
      <oas-button id="tree-cmd-scroll" size="small">滚动到「子节点 58」</oas-button>
    </div>
    <oas-tree id="tree-cmd" height="200" row-height="32" data='[]'></oas-tree>
  </div>
</DemoBlock>

命令式方法（数据仍由宿主受控，方法只换算展开集合 / 滚动位置）：

- `expandAll()` / `collapseAll()`：全部展开 / 全部收起；
- `expand(keys: string[])` / `collapse(keys: string[])`：展开 / 收起指定 key 集合；
- `scrollTo(key, { expand?: boolean })`：滚动定位到节点（默认先展开祖先链；`expand: false` 时不改展开状态）。

## 懒加载

<DemoBlock title="懒加载（展开时异步回填子节点）">
  <div style="width: 100%">
    <oas-tree id="tree-lazy" lazy data='[{"key":"dir-a","label":"目录 A"},{"key":"dir-b","label":"目录 B","isLeaf":true},{"key":"file-1","label":"文件 1","isLeaf":true}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-lazy-status">点击「目录 A」前的展开箭头触发加载</span>
    </p>
  </div>
</DemoBlock>

<DemoBlock title="懒加载失败重试（oas-load-error）">
  <div style="width: 100%">
    <oas-tree id="tree-lazy-fail" lazy data='[{"key":"ok","label":"会成功"},{"key":"fail","label":"会失败（点两次看重试）"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-lazy-fail-status">点「会失败」的展开箭头看失败事件与重试</span>
    </p>
  </div>
</DemoBlock>

设置 `lazy` 后，无 `children` 且未标记 `isLeaf` / `loaded` 的节点视为「未加载」：点击展开箭头派发 `oas-load`（`detail: { key }`）并调用 `load` 属性回调，由宿主回填子节点后重设 `data` 属性；加载期间展开箭头位置显示 loading 占位（可 `template[slot="toggle-loading"]` 替换），回填完成后自动展开并收起占位。`load` 回调返回 Promise 且 reject 时：自动清除加载态、回滚展开、派发 `oas-load-error`（`detail: { key, error }`），节点恢复为可再次点击重试。标记 `isLeaf: true` 的节点不显示展开箭头。

> **⚠️ 懒加载下展开态归组件所有：宿主只读 `oas-expand` 做持久化，绝不回写 `expanded` 属性。**
> 交互产生的展开/收起已经由组件写进 `expanded`；宿主再按自己缓存的展开集合回写，会在加载态与
> 组件状态之间来回覆盖，典型后果是**已收起的目录被级联「复活」**、回填数据与展开集合互相叠加使行数
> 无限增长（宿主实踩）。持久化请只监听 `oas-expand`（`detail: { key, expanded, node }`）落存储，
> 初始渲染时回灌一次；不要轮询 `expanded` 属性反推状态。
>
> 需要**刷新单个目录**（重新拉取子节点）：先收起该节点，再从 `data` 里移除它的 `children`（注意不要
> 写成 `children: []`——空数组表示「已加载且为空」），重设 `data` 后再展开即可重新走 `oas-load`。

## 节点拖拽

<DemoBlock title="可拖拽（拖动换序 / 换父）">
  <div style="width: 100%">
    <oas-tree id="tree-dnd" draggable expanded='["grp-1"]' data='[{"key":"grp-1","label":"分组 1","children":[{"key":"item-1","label":"条目 1"},{"key":"item-2","label":"条目 2"}]},{"key":"grp-2","label":"分组 2","children":[{"key":"item-3","label":"条目 3"}]}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-dnd-status">拖拽节点到目标行上 / 下 / 中部，分别插入其前 / 后 / 子</span>
    </p>
  </div>
</DemoBlock>

设置 `draggable` 后可拖拽节点换序或换父：拖到目标行上 25% 区域插入其前（before）、下 25% 区域插入其后（after）、中部且目标可展开时移入其下（inner；目标不可展开时中部按上下半行取 before/after），拖拽过程有插入线与高亮反馈；松手派发 `oas-node-drop`（`detail: { dragKey, dropKey, position }`），由宿主更新数据后重设 `data` 属性。拖到树空白处视为移入根（`dropKey` 为空字符串、`position: 'inner'`）。

拖拽全程另有生命周期事件组：`oas-node-dragstart`（`detail: { dragKey }`）、`oas-node-dragover` / `oas-node-dragleave`（`detail: { dragKey, dropKey, position }`，拖到空白处 `dropKey` 为空、`position: 'inner'`）、`oas-node-dragend`（`detail: { dragKey }`），可用于自定义拖拽提示、跨树联动等场景。

落点合法性可用属性回调守卫（拖拽中即拒绝，无插入线反馈）：

```js
tree.allowDrop = ({ dragKey, dropKey, position }) => dropKey !== 'grp-1' // 不允许拖入该节点
tree.allowDrag = (node) => node.key !== 'item-1' // 该节点不可被拖动
```

> 组件内置防成环保底：拖到节点自身或其任意后代节点（无论 `before` / `after` / `inner`）一律拒绝（不派发 `oas-node-dragover` / `oas-node-drop`、无插入线），即使 `allowDrop` 返回 `true` 也不会放行，避免宿主更新 `data` 后产生循环引用导致子树丢失。

## 虚拟滚动（万级节点）

<DemoBlock title="万级节点虚拟滚动（10,000 节点）">
  <div style="width: 100%">
    <oas-tree id="tree-virtual" virtual height="360" item-height="32" expanded='["n0"]'></oas-tree>
    <div style="margin-top: var(--oas-space-2); display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button size="small" id="tree-virtual-generate">生成 1 万节点</oas-button>
      <span id="tree-virtual-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
    </div>
  </div>
</DemoBlock>

`virtual` 开启客户端虚拟滚动：树把「当前展开可见的节点」拍平成线性列表，再按视口切片渲染（复用 `oas-virtual-list`），万级节点下实际行数只有「视口行数 + 上下 buffer」，滚动时只重算窗口。

- `height`：视口高度（px，缺省 `360`）；`item-height`：行高（px，缺省 `32`，行高缺省可用 `--oas-tree-row-height` token 覆盖，`row-height` 为旧名，两者同时在场时以 `item-height` 为准）。
- `height="fill"`：跟随容器高度（见下节），适合「树填满某个面板」的布局。
- 展开 / 收起 / 数据增删后窗口立即重算，滚动位置保持（不会跳回顶部）；展开状态仍保存在 `expanded` 属性中，滚动与重渲染均不丢失。
- 键盘导航（↑↓ / Home / End / →←）与 `scrollTo()` 按**全量拍平列表**定位：目标行不在窗口内时先滚入视口再聚焦，跨窗口移动不中断。
- ARIA 保持全量口径：行的 `aria-posinset` / `aria-setsize` 反映它在全量层级中的位置，不因窗口切片而变。

> 兼容：既有用法只设 `height`（不写 `virtual`）同样开启虚拟滚动，行为不变。

### 容器自适应高度（height="fill"）

<DemoBlock title="height=&quot;fill&quot; 填满容器（容器 240px、padding 8px）">
  <div style="height: 240px; padding: 8px; box-sizing: border-box; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md)">
    <oas-tree id="tree-fill" height="fill" item-height="32" expanded='["f0"]' data='[{"key":"f0","label":"项目 A","children":[{"key":"f0-1","label":"任务 1"},{"key":"f0-2","label":"任务 2"},{"key":"f0-3","label":"任务 3"}]},{"key":"f1","label":"项目 B"},{"key":"f2","label":"项目 C"},{"key":"f3","label":"项目 D"},{"key":"f4","label":"项目 E"},{"key":"f5","label":"项目 F"},{"key":"f6","label":"项目 G"},{"key":"f7","label":"项目 H"},{"key":"f8","label":"项目 I"},{"key":"f9","label":"项目 J"}]'></oas-tree>
  </div>
  <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">
    树按容器内容盒高度（240 − 16 padding − 2 边框）自适应，容器尺寸变化时自动跟随。
  </p>
</DemoBlock>

`height="fill"` 让组件自己量**直接父元素**的内容盒高度（`clientHeight` − 上下 `padding`）：

- **不要手工把容器 px 同步进 `height` 属性**——那会形成「测量 → 写属性 → 重渲染再测量」的反馈循环（宿主实踩：每秒 +8px 长高），而漏减 padding 还会有固定错位。`fill` 由组件内建 ResizeObserver 跟随，只写内部视口高、**从不写回 `height` 属性**；同值（含亚像素抖动）回调直接跳过，不做无谓重算。
- 父元素必须是**尺寸确定**的容器（固定高 / flex / grid 拉伸）。父元素高度由内容撑开时没有「可填充」的富余空间，`fill` 会退化为当前视口高。同一容器里放多棵树时请各自包一层，`fill` 量的是**直接父级**。
- `height="fill"` 与只设 `height` 一样开启虚拟滚动。
- `check-all` 行与树自身上下 padding 会从可用高度里扣除，树不会被顶出容器底部。
- 量不到尺寸（容器隐藏 / 未布局）时回落缺省 `360`，容器可见后由 ResizeObserver 补上真值。

## 自定义节点渲染

<DemoBlock title="自定义节点（图标 + 富文本）">
  <div style="width: 100%">
    <oas-tree id="tree-custom" expanded='["proj-a"]' data='[{"key":"proj-a","label":"项目 A","children":[{"key":"task-1","label":"任务 1"},{"key":"task-2","label":"任务 2"},{"key":"task-3","label":"任务 3"}]},{"key":"proj-b","label":"项目 B","children":[{"key":"task-4","label":"任务 4"}]},{"key":"notes","label":"笔记"}]'>
      <template slot="toggle">
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M6 4 L10 8 L6 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </template>
      <template slot="node">
        <svg class="node-demo-glyph" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <rect x="3" y="2.5" width="10" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <path d="M6 7.5 H10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
        <span data-node-label style="min-width: 60px; display: inline-block"></span>
        <span class="node-demo-count" style="font-size: var(--oas-font-size-xs); padding: 0 6px; border-radius: 999px; background: var(--oas-color-bg-hover); color: var(--oas-color-text-primary); display: inline-block; margin-left: var(--oas-space-2)"></span>
      </template>
    </oas-tree>
  </div>
</DemoBlock>

节点内容可用 `template[slot="node"]` 提供静态骨架（`[data-node-label]` 节点自动绑定节点 label），`template[slot="toggle"]` 可替换默认展开箭头；每个节点行渲染后派发 `oas-node-render`（`detail: { node, element, level, expanded, selected, checked }`），宿主可监听改写 `element` 为任意图标 / 富文本。示例中任务数徽标即由该事件写入；键盘与 ARIA（`treeitem` / `aria-expanded` / `aria-level`）在自定义渲染下保持不变。

<style>
  /* demo 节点自定义渲染样式：slot 内容在 light DOM，类名唯一，放文件顶层避免 DemoBlock 模板内 style 被 Vue 忽略 */
  .node-demo-glyph { width: 14px; height: 14px; color: var(--oas-color-primary); margin-right: var(--oas-space-1); vertical-align: -2px; }
  .node-demo-count { margin-left: var(--oas-space-2); font-size: var(--oas-font-size-xs); color: var(--oas-color-text-primary); background: var(--oas-color-bg-hover); border-radius: 999px; padding: 0 6px; }
  .node-demo-glyph + [data-node-label] { font-weight: 500; }
</style>

## 目录模式（文件浏览器）

<DemoBlock title="目录模式（文件浏览器样式）">
  <div style="width: 100%">
    <oas-tree id="tree-dir" directory tree-lines expanded='["src","assets"]' data='[{"key":"src","label":"src","children":[{"key":"components","label":"components","children":[{"key":"button.tsx","label":"button.tsx","isLeaf":true},{"key":"tree.tsx","label":"tree.tsx","isLeaf":true}]},{"key":"index.ts","label":"index.ts","isLeaf":true}]},{"key":"assets","label":"assets","children":[{"key":"logo.svg","label":"logo.svg","isLeaf":true}]},{"key":"package.json","label":"package.json","isLeaf":true},{"key":"README.md","label":"README.md","isLeaf":true}]'></oas-tree>
  </div>
</DemoBlock>

设置 `directory` 后按文件浏览器风格渲染：有 `children`（或懒加载下未加载）的节点显示文件夹图标，`isLeaf` / 无 `children` 的节点显示文件图标；文件夹按展开 / 收起切换图标，层级缩进与 hover 高亮行沿用行样式。可叠加 `tree-lines` 显示祖辈引导线。

## 文件浏览器组合（recipe）

文件资源管理器不需要新组件：用 `oas-tree directory` 作为主体，宿主侧组合工具栏、面包屑、上传、右键菜单与选中路径即可。下例演示目录树 + 展开/收起 + 面包屑 + 选中路径 + 内联重命名入口。

<DemoBlock title="目录树 + 工具栏 + 面包屑 + 选中路径">
  <div style="width: 100%">
    <div style="display:flex;gap:var(--oas-space-2);flex-wrap:wrap;align-items:center;margin-bottom:var(--oas-space-2)">
      <oas-button id="tree-explorer-expand" size="small">全部展开</oas-button>
      <oas-button id="tree-explorer-collapse" size="small">全部收起</oas-button>
      <span id="tree-explorer-path" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm)">未选中节点</span>
    </div>
    <oas-breadcrumb id="tree-explorer-crumb" separator="chevron-right" items='[{"label":"根目录"}]' style="margin-bottom:var(--oas-space-2)"></oas-breadcrumb>
    <oas-tree
      id="tree-explorer-tree"
      directory
      tree-lines
      can-rename
      selectable
      height="220"
      data='[{"key":"src","label":"src","children":[{"key":"components","label":"components","children":[{"key":"button.tsx","label":"button.tsx","isLeaf":true},{"key":"tree.tsx","label":"tree.tsx","isLeaf":true}]},{"key":"index.ts","label":"index.ts","isLeaf":true}]},{"key":"assets","label":"assets","children":[{"key":"logo.svg","label":"logo.svg","isLeaf":true}]},{"key":"package.json","label":"package.json","isLeaf":true},{"key":"README.md","label":"README.md","isLeaf":true}]'
    ></oas-tree>
    <p style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm);margin:var(--oas-space-2) 0 0">
      选中节点后可双击 label 或按 F2 重命名；上传、新建文件夹、右键菜单分别由宿主组合 `oas-upload` / `oas-context-menu` 提供。
    </p>
  </div>
</DemoBlock>

## 节点重命名

<DemoBlock title="内联重命名（双击或 F2，Enter 提交 / Esc 取消）">
  <div style="width: 100%">
    <oas-tree id="tree-rename" can-rename data='[{"key":"fe","label":"研发团队","children":[{"key":"a-1","label":"成员 A"},{"key":"a-2","label":"受保护成员","renamable":false}]},{"key":"ops","label":"运维组"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      <span id="tree-rename-status">双击「研发团队」或其子节点 label，或选中后按 F2 重命名</span>
    </p>
  </div>
</DemoBlock>

设置 `can-rename` 开启节点重命名：**双击节点 label**（或选中后按 **F2**）进入内联编辑态；**Enter / 失焦提交**、**Esc 取消**（还原旧值、不派发事件）。编辑态输入框内方向键归输入框，不影响树 roving 键盘导航；节点数据可加 `renamable: false` 细粒度禁止单个节点重命名。

数据由宿主受控：提交时组件**只派发 `oas-node-rename`**（`detail: { key, label, oldLabel }`）不改数据——宿主监听该事件把新 label 写回数据并重设 `data` 属性后，行内才显示新名字；宿主不更新则保持旧值（避免组件单方面改数据导致不同步）。

## 展开/收起过渡动画

<DemoBlock title="展开收起过渡（motion 开关对比）">
  <div style="width: 100%">
    <div style="display: flex; gap: var(--oas-space-2); align-items: center; margin-bottom: var(--oas-space-2)">
      <oas-button id="tree-motion-toggle" size="small">开启动画</oas-button>
      <span id="tree-motion-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">动画关闭（点击展开箭头为即时切换）</span>
    </div>
    <oas-tree id="tree-motion" data='[{"key":"g1","label":"分组 1","children":[{"key":"g1-1","label":"条目 1-1","children":[{"key":"g1-1-a","label":"子项 A"},{"key":"g1-1-b","label":"子项 B"}]},{"key":"g1-2","label":"条目 1-2"}]},{"key":"g2","label":"分组 2","children":[{"key":"g2-1","label":"条目 2-1"},{"key":"g2-2","label":"条目 2-2"}]}]'></oas-tree>
  </div>
</DemoBlock>

设置 `motion` 开启展开/收起的**高度过渡动画**（默认关）：展开时新增子行从 0 高平滑生长到自然行高，收起时子行先收缩离场再移除，时长/缓动走 `--oas-transition-*` token。虚拟滚动模式（设置 `height`）下展开入场降级为淡入、收起即时切换——虚拟列表行高定值不适合高度动画，避免错位与性能损耗；动画尊重 `prefers-reduced-motion`（系统减少动效时自动停用）。

## 展开/收起事件

<DemoBlock title="oas-expand（节点展开/收起）">
  <div style="width: 100%">
    <oas-tree id="tree-expand-event" expanded='["a"]' data='[{"key":"a","label":"节点 A","children":[{"key":"a-1","label":"子节点 1","children":[{"key":"a-1-1","label":"孙节点 1-1"}]}]},{"key":"b","label":"节点 B"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      最近动作：<span id="tree-expand-status">点击展开箭头试试</span>
    </p>
  </div>
</DemoBlock>

任意展开/收起交互（展开箭头、`expand-trigger="node"`、键盘 →/←）都会派发 `oas-expand`，`detail: { key, expanded, node }`——`node` 为该数据节点的快照，宿主可据此联动其他视图。

## 事件

<DemoBlock title="选中与勾选事件">
  <div style="width: 100%">
    <oas-tree id="tree-event" checkable expanded='["a"]' data='[{"key":"a","label":"节点 A","children":[{"key":"a-1","label":"子节点 1"}]},{"key":"b","label":"节点 B"}]'></oas-tree>
    <p style="width: 100%; color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0">
      选中：<span id="tree-select">—</span> · 勾选：<span id="tree-check">—</span>
    </p>
  </div>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  const tree = document.querySelector('#tree-event')
  tree?.addEventListener('oas-select', (e) => {
    document.querySelector('#tree-select').textContent = e.detail.key
  })
  tree?.addEventListener('oas-check', (e) => {
    const span = document.querySelector('#tree-check')
    span.textContent = span.textContent === '—' ? e.detail.key : `${span.textContent}、${e.detail.key}`
  })

  // 展开态持久化 demo：oas-expand → localStorage → 初始回灌 expanded（API 可发现性示范：
  // 不需要轮询 expanded 属性；命令式方法不派发该事件，见正文说明）
  const persistTree = document.querySelector('#tree-persist')
  if (persistTree) {
    const PERSIST_KEY = 'oas-tree-persist-demo'
    const readKeys = () => {
      try {
        const raw = JSON.parse(localStorage.getItem(PERSIST_KEY) ?? '[]')
        return Array.isArray(raw) ? raw : []
      } catch {
        return []
      }
    }
    const showKeys = () => {
      const el = document.querySelector('#tree-persist-status')
      if (el) el.textContent = readKeys().join('、') || '—'
    }
    persistTree.setAttribute('expanded', JSON.stringify(readKeys())) // 初始回灌
    showKeys()
    persistTree.addEventListener('oas-expand', (e) => {
      const keys = new Set(readKeys())
      if (e.detail.expanded) keys.add(e.detail.key)
      else keys.delete(e.detail.key)
      localStorage.setItem(PERSIST_KEY, JSON.stringify([...keys]))
      showKeys()
    })
  }

  // 展开/收起事件 demo：oas-expand 可见反馈（label + 展开态）
  const expandTree = document.querySelector('#tree-expand-event')
  expandTree?.addEventListener('oas-expand', (e) => {
    const { expanded, node } = e.detail
    document.querySelector('#tree-expand-status').textContent = `${expanded ? '展开' : '收起'}「${node.label}」`
  })
  // 拖拽生命周期 demo：dragstart/dragover/dragleave/dragend 全程可见反馈
  const dndTree = document.querySelector('#tree-dnd')
  const dndStatus = document.querySelector('#tree-dnd-status')
  const dndDefault = '拖拽节点到目标行上 / 下 / 中部，分别插入其前 / 后 / 子'
  dndTree?.addEventListener('oas-node-dragstart', (e) => {
    if (dndStatus) dndStatus.textContent = `开始拖拽「${e.detail.dragKey}」`
  })
  dndTree?.addEventListener('oas-node-dragover', (e) => {
    if (dndStatus) dndStatus.textContent = `拖到「${e.detail.dropKey || '根'}」的 ${e.detail.position} 落点`
  })
  dndTree?.addEventListener('oas-node-dragleave', () => {
    if (dndStatus) dndStatus.textContent = '离开落点'
  })
  dndTree?.addEventListener('oas-node-dragend', () => {
    if (dndStatus) dndStatus.textContent = dndDefault
  })
  // 懒加载失败重试 demo：fail 节点首次 load 回调 reject → oas-load-error；重试成功
  // （whenDefined 防升级前 expando 遮蔽 load 属性）
  customElements.whenDefined('oas-tree').then(() => {
    const failTree = document.querySelector('#tree-lazy-fail')
    if (!failTree) return
    let retried = false
    failTree.load = ({ key }) => {
      if (key === 'fail' && !retried) {
        retried = true
        return Promise.reject(new Error('网络超时'))
      }
      return new Promise((resolve) => {
        setTimeout(() => {
          const nodes = JSON.parse(failTree.getAttribute('data'))
          for (const n of nodes) {
            if (n.key === key) n.children = [{ key: `${key}-1`, label: `${key} 的子节点`, isLeaf: true }]
          }
          failTree.setAttribute('data', JSON.stringify(nodes))
          document.querySelector('#tree-lazy-fail-status').textContent = `${key} 已加载完成`
          resolve()
        }, 300)
      })
    }
    failTree.addEventListener('oas-load-error', (e) => {
      document.querySelector('#tree-lazy-fail-status').textContent =
        `加载失败：${e.detail.error}（可再次点击重试）`
    })
  })

  // 勾选级联 demo：oas-check 后回读 checked 属性展示集合
  const checkTree = document.querySelector('#tree-check')
  if (checkTree) {
    checkTree.addEventListener('oas-check', () => {
      document.querySelector('#tree-check-value').textContent = checkTree.getAttribute('checked')
    })
  }

  // 虚拟滚动 demo：10,000 根节点（每 100 个带 20 个子节点），生成按钮可重新生成并显示耗时
  const virtual = document.querySelector('#tree-virtual')
  if (virtual) {
    const status = document.querySelector('#tree-virtual-status')
    const generate = () => {
      const t0 = performance.now()
      const count = 10000
      const nodes = Array.from({ length: count }, (_, i) => ({
        key: `n${i}`,
        label: `节点 ${i}`,
        ...(i % 100 === 0
          ? {
              children: Array.from({ length: 20 }, (_, j) => ({
                key: `n${i}-${j}`,
                label: `子节点 ${i}-${j}`,
              })),
            }
          : {}),
      }))
      virtual.setAttribute('data', JSON.stringify(nodes))
      // 可见反馈：生成数量 + 总耗时（虚拟滚动下 DOM 仍只有窗口行）
      const vroot = virtual.shadowRoot?.querySelector('oas-virtual-list')?.shadowRoot
      const rowsText = vroot ? ` · 实际渲染 ${vroot.querySelectorAll('[part="item"]').length} 行` : ''
      if (status) {
        status.textContent = `已生成 ${count.toLocaleString()} 节点 · ${Math.round(performance.now() - t0)} ms${rowsText}`
      }
    }
    generate()
    document.querySelector('#tree-virtual-generate')?.addEventListener('click', generate)
  }

  // 自定义节点 demo：oas-node-render 写入子任务数徽标（element 为节点 label 容器）
  const custom = document.querySelector('#tree-custom')
  if (custom) {
    custom.addEventListener('oas-node-render', (e) => {
      const { node, element } = e.detail
      const badge = element.querySelector('.node-demo-count')
      const count = node.children?.length ?? 0
      if (badge) badge.textContent = count > 0 ? `${count} 项` : ''
    })
    // 监听挂载后强制重刷一次，保证初始渲染即带上徽标（upgrade 可能早于 onMounted）
    custom.setAttribute('data', custom.getAttribute('data'))
  }

  // 懒加载 demo：监听 oas-load，模拟异步回填子节点后重设 data
  const lazy = document.querySelector('#tree-lazy')
  if (lazy) {
    lazy.addEventListener('oas-load', (e) => {
      const { key } = e.detail
      const status = document.querySelector('#tree-lazy-status')
      status.textContent = `正在加载 ${key}…`
      setTimeout(() => {
        const nodes = JSON.parse(lazy.getAttribute('data'))
        const fill = (list) => {
          for (const n of list) {
            if (n.key === key) {
              n.children = [
                { key: `${key}-1`, label: `${key} 的子节点 1`, isLeaf: true },
                { key: `${key}-2`, label: `${key} 的子节点 2`, isLeaf: true },
              ]
              return true
            }
            if (n.children && fill(n.children)) return true
          }
          return false
        }
        fill(nodes)
        lazy.setAttribute('data', JSON.stringify(nodes))
        status.textContent = `${key} 加载完成，已回填 2 个子节点`
      }, 500)
    })
  }

  // 可拖拽 demo：按 oas-node-drop 结果重排数据后重设 data
  const dnd = document.querySelector('#tree-dnd')
  if (dnd) {
    dnd.addEventListener('oas-node-drop', (e) => {
      const { dragKey, dropKey, position } = e.detail
      const nodes = JSON.parse(dnd.getAttribute('data'))
      const locate = (list, key) => {
        for (let i = 0; i < list.length; i++) {
          if (list[i].key === key) return { list, index: i, node: list[i] }
          if (list[i].children) {
            const found = locate(list[i].children, key)
            if (found) return found
          }
        }
        return null
      }
      const drag = locate(nodes, dragKey)
      if (drag) {
        drag.list.splice(drag.index, 1)
        if (dropKey === '' && position === 'inner') {
          nodes.push(drag.node)
        } else {
          const target = locate(nodes, dropKey)
          if (target) {
            if (position === 'inner') {
              target.node.children = target.node.children || []
              target.node.children.push(drag.node)
            } else {
              const idx =
                target.list.indexOf(target.node) + (position === 'after' ? 1 : 0)
              target.list.splice(idx, 0, drag.node)
            }
          }
        }
        dnd.setAttribute('data', JSON.stringify(nodes))
      }
      document.querySelector('#tree-dnd-status').textContent =
        `拖动：${dragKey} → ${dropKey || '根'}（${position}）`
    })
  }

  // 内联重命名 demo：监听 oas-node-rename 更新 data（组件不擅自改数据，宿主回写新 label）
  const renameTree = document.querySelector('#tree-rename')
  if (renameTree) {
    renameTree.addEventListener('oas-node-rename', (e) => {
      const { key, label, oldLabel } = e.detail
      const nodes = JSON.parse(renameTree.getAttribute('data'))
      const walk = (list) => {
        for (const n of list) {
          if (n.key === key) {
            n.label = label
            return true
          }
          if (n.children && walk(n.children)) return true
        }
        return false
      }
      walk(nodes)
      renameTree.setAttribute('data', JSON.stringify(nodes))
      document.querySelector('#tree-rename-status').textContent = `已重命名：${oldLabel} → ${label}`
    })
  }

  // motion 开关 demo：按钮切换 motion 属性对比展开/收起动画
  const motionTree = document.querySelector('#tree-motion')
  document.querySelector('#tree-motion-toggle')?.addEventListener('click', () => {
    const on = !motionTree?.hasAttribute('motion')
    if (on) motionTree?.setAttribute('motion', '')
    else motionTree?.removeAttribute('motion')
    document.querySelector('#tree-motion-status').textContent = on
      ? '动画已开启：展开子行 0 高平滑生长、收起先收缩离场'
      : '动画关闭（点击展开箭头为即时切换）'
  })

  // 树内过滤 demo：搜索框 input 驱动 filter 属性
  const filterInput = document.querySelector('#tree-filter-input')
  const filterTree = document.querySelector('#tree-filter')
  filterInput?.addEventListener('input', (e) => {
    filterTree?.setAttribute('filter', e.target.value)
  })

  // 命令式 demo：500 根节点树 + 按钮驱动 expandAll/collapseAll/scrollTo
  const cmd = document.querySelector('#tree-cmd')
  if (cmd) {
    const group = Array.from({ length: 10 }, (_, g) => ({
      key: `group-${g}`,
      label: `分组 ${g}`,
      children: Array.from({ length: 50 }, (_, i) => ({
        key: `g${g}-n${i}`,
        label: `子节点 ${g * 50 + i}`,
        isLeaf: true,
      })),
    }))
    cmd.setAttribute('data', JSON.stringify(group))
    document.querySelector('#tree-cmd-expand-all')?.addEventListener('click', () => cmd.expandAll())
    document.querySelector('#tree-cmd-collapse-all')?.addEventListener('click', () => cmd.collapseAll())
    document.querySelector('#tree-cmd-scroll')?.addEventListener('click', () => {
      cmd.collapseAll()
      cmd.scrollTo('g1-n8') // 展开祖先链后定位（g1-n8 即「子节点 58」）
    })
  }

  // P2 批 demo：block-node / selectable 切换反馈
  const blockBtn = document.querySelector('#tree-block-toggle')
  const blockTree = document.querySelector('#tree-block')
  blockBtn?.addEventListener('click', () => {
    const on = !blockTree?.hasAttribute('block-node')
    if (on) blockTree?.setAttribute('block-node', '')
    else blockTree?.removeAttribute('block-node')
    document.querySelector('#tree-block-status').textContent = on ? 'block-node 已开启：行块更高' : '已关闭：紧凑行'
  })
  const selTree = document.querySelector('#tree-selectable')
  selTree?.addEventListener('oas-select', (e) => {
    const el = document.querySelector('#tree-selectable-status')
    if (el) el.textContent = `选中：${e.detail.key}`
  })
  document.querySelector('#tree-selectable-off')?.addEventListener('click', () => {
    selTree?.setAttribute('selectable', 'false')
    const el = document.querySelector('#tree-selectable-status')
    if (el) el.textContent = '已关 selectable="false"：点行不再选中（展开/勾选不受影响）'
  })
  document.querySelector('#tree-selectable-on')?.addEventListener('click', () => {
    selTree?.setAttribute('selectable', 'true')
    const el = document.querySelector('#tree-selectable-status')
    if (el) el.textContent = '已开 selectable="true"：点行恢复选中'
  })

  // check-all check-all-label="全选所有节点" demo：oas-check-all 可见反馈
  const checkAllTree = document.querySelector('#tree-check-all')
  checkAllTree?.addEventListener('oas-check-all', (e) => {
    const { checked, values } = e.detail
    const el = document.querySelector('#tree-check-all-status')
    if (el) el.textContent = checked ? `已全选：${values.join('、') || '（无可勾选节点）'}` : '已取消全选'
  })
  // 文件浏览器 recipe：工具栏 + 选中路径 + 面包屑
  const explorerTree = document.querySelector('#tree-explorer-tree')
  const explorerPath = document.querySelector('#tree-explorer-path')
  const explorerCrumb = document.querySelector('#tree-explorer-crumb')
  const explorerData = () => JSON.parse(explorerTree?.getAttribute('data') || '[]')
  const labelPath = (nodes, key, trail = []) => {
    for (const node of nodes) {
      const next = [...trail, node.label]
      if (node.key === key) return next
      const hit = node.children ? labelPath(node.children, key, next) : null
      if (hit) return hit
    }
    return null
  }
  const syncCrumb = (key) => {
    if (!explorerCrumb) return
    const labels = key ? labelPath(explorerData(), key) || [] : []
    explorerCrumb.setAttribute(
      'items',
      JSON.stringify([{ label: '根目录' }, ...labels.map((label) => ({ label }))]),
    )
  }
  document.querySelector('#tree-explorer-expand')?.addEventListener('click', () => explorerTree?.expandAll())
  document.querySelector('#tree-explorer-collapse')?.addEventListener('click', () => explorerTree?.collapseAll())
  explorerTree?.addEventListener('oas-select', (e) => {
    if (explorerPath) explorerPath.textContent = e.detail.selected ? `已选中：${e.detail.key}` : '未选中节点'
    syncCrumb(e.detail.selected ? e.detail.key : '')
  })
  // 重命名事件回写 data（tree 数据由宿主控制，组件只派发意图）
  explorerTree?.addEventListener('oas-node-rename', (e) => {
    const { key, label } = e.detail
    const data = explorerData()
    const rename = (nodes) =>
      nodes.map((node) =>
        node.key === key
          ? { ...node, label }
          : node.children
            ? { ...node, children: rename(node.children) }
            : node,
      )
    explorerTree.setAttribute('data', JSON.stringify(rename(data)))
    if (explorerPath) explorerPath.textContent = `已选中：${label}`
    syncCrumb(key)
  })

  // 整树禁用切换：宿主写 / 摘 disabled 属性即时生效（与 config-provider 全局禁用注入同一通道）
  const treeDisabled = document.getElementById('tree-host-disabled')
  const treeDisabledToggle = document.getElementById('tree-host-disabled-toggle')
  const treeDisabledOut = document.getElementById('tree-host-disabled-out')
  const renderTreeDisabled = () => {
    if (!treeDisabled || !treeDisabledOut || !treeDisabledToggle) return
    if (treeDisabled.hasAttribute('disabled')) {
      treeDisabledOut.textContent = '整树禁用中：点选 / 展开 / 勾选都不响应'
      treeDisabledToggle.textContent = '解除禁用'
    } else {
      treeDisabledOut.textContent = '已恢复：点选、展开子节点、勾选都照常工作'
      treeDisabledToggle.textContent = '重新禁用'
    }
  }
  treeDisabledToggle?.addEventListener('click', () => {
    if (!treeDisabled) return
    if (treeDisabled.hasAttribute('disabled')) treeDisabled.removeAttribute('disabled')
    else treeDisabled.setAttribute('disabled', '')
    renderTreeDisabled()
  })
})
</script>

## 尺寸五档（size）

`size` 控制整树字号与行内边距，五档：`xs / small / medium / large / xl`（`sm / md / lg` 别名等价接受，非法值回落 `medium`）。medium 为默认档（与不设置一致）。

<DemoBlock title="size 五档对比">
  <div style="width: 100%; display: flex; flex-direction: column; gap: var(--oas-space-4)">
    <oas-tree size="xs" default-expand-all data='[{"key":"x1","label":"xs 超小","children":[{"key":"x1-1","label":"子节点"}]}]'></oas-tree>
    <oas-tree size="small" default-expand-all data='[{"key":"s1","label":"small 小","children":[{"key":"s1-1","label":"子节点"}]}]'></oas-tree>
    <oas-tree size="large" default-expand-all data='[{"key":"l1","label":"large 大","children":[{"key":"l1-1","label":"子节点"}]}]'></oas-tree>
    <oas-tree size="xl" default-expand-all data='[{"key":"x2","label":"xl 超大","children":[{"key":"x2-1","label":"子节点"}]}]'></oas-tree>
  </div>
</DemoBlock>

## 整行块级选中区（block-node）

`block-node` 把行渲染为更高的块级命中区：选中/hover 色带本就整行覆盖，开启后行块再加高一档，适合触达密集（触屏、频繁点选）的场景。默认关闭（紧凑行）。

<DemoBlock title="block-node 开关对比">
  <div style="width: 100%">
    <oas-tree id="tree-block" block-node default-expand-all data='[{"key":"b1","label":"设计规范","children":[{"key":"b1-1","label":"色彩"},{"key":"b1-2","label":"字体"}]},{"key":"b2","label":"工程规范"}]'></oas-tree>
    <div style="margin-top: var(--oas-space-3); display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button size="small" id="tree-block-toggle">切换 block-node</oas-button>
      <span id="tree-block-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">block-node 已开启：行块更高</span>
    </div>
  </div>
</DemoBlock>

## 整树点选开关（selectable）

`selectable` 控制整树行点选（默认开启保持现状）；设为 `"false"` 后点击/键盘不再选中、不派发 `oas-select`，展开与勾选不受影响。节点数据级的 `selectable: false` 字段仍可细粒度排除单节点。

<DemoBlock title="selectable 开关">
  <div style="width: 100%">
    <oas-tree id="tree-selectable" default-expand-all data='[{"key":"c1","label":"可点选节点","children":[{"key":"c1-1","label":"子节点"}]},{"key":"c2","label":"另一个节点"}]'></oas-tree>
    <div style="margin-top: var(--oas-space-3); display: flex; gap: var(--oas-space-2); align-items: center">
      <oas-button size="small" id="tree-selectable-off">关 selectable</oas-button>
      <oas-button size="small" id="tree-selectable-on">开 selectable</oas-button>
      <span id="tree-selectable-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">点一行试试</span>
    </div>
  </div>
</DemoBlock>

## 整树全选（check-all）

`check-all`（配 `checkable` 生效）在树顶部渲染整树全选项行：全选写入全部可勾选节点，部分勾选时复选框呈半选（`indeterminate`），再次点选取消全选；`disabled` / `disableCheckbox` 节点不参与。文案默认「全选」，可用 `check-all-label` 覆盖。每次切换派发 `oas-check-all`（`detail: { checked, values }`）。

<DemoBlock title="check-all 整树全选">
  <div style="width: 100%">
    <oas-tree id="tree-check-all" checkable check-all default-expand-all data='[{"key":"p1","label":"前端","children":[{"key":"p1-1","label":"vue"},{"key":"p1-2","label":"react"}]},{"key":"p2","label":"后端","children":[{"key":"p2-1","label":"go"},{"key":"p2-2","label":"rust"}]}]'></oas-tree>
    <p id="tree-check-all-status" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-2) 0 0">勾选顶部「全选」或逐项勾选，观察三态；再点一次取消全选。</p>
  </div>
</DemoBlock>

## 服务端根节点窗口（windowed）

> 超大树（十万根节点级）：宿主只喂「可见窗口附近」的**根节点切片**，组件不持有全量根。期望根区间按展平后的可视行反推（前后各 8 根），未被已装载覆盖时派发 `oas-window-request`，宿主回填后按**绝对根序号**渲染。

属性 `windowed` + `total`（全量根节点数）+ `window-start`（切片首个根节点的绝对根序号）；`data` 只放根节点切片（子节点随根完整携带，`lazy` 懒加载不变）。事件 `oas-window-request`：`detail: { start, end, reason }`（半开、绝对根序号；reason = `init`/`scroll`/`resize`/`data`），同一期望区间不重复派发。

windowed 下 a11y 口径：根节点 `aria-setsize = total`、`aria-posinset = window-start + 根序 + 1`（绝对）；子节点为**同级已装载兄弟数**。选择态同步 `aria-selected`（过滤态下按可见集计数）。

windowed 的本地能力边界：**本地 `filter` 与顶部全选（`check-all`）不可用**（组件跳过并 devWarn，全量过滤/全选请宿主处理后回填）；键盘导航到切片首/末行会派发窗口请求；行拖拽不能跨未装载根。回填建议按「先 `data`、后 `window-start`」的原子序（组件对滚动中回填有锚定，但宿主若每笔请求都整体替换切片，margin 可能形成往返请求；推荐扩窗累积）。

> 宿主回填建议用「扩窗」而非精确替换（否则在切片首端可能按 margin 逐步向 0 收敛）。

> 完整宿主取数配方（分段、取消在途、按 id 合并、原子回填）与可运行示例见 [服务端窗口取数](/guide/windowed-data)。

## 拖拽指示线样式

拖拽落点的插入线与 inner 高亮支持 CSS 变量覆盖（`--oas-*` token 体系）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `--oas-tree-drop-line-color` | `var(--oas-color-primary)` | before / after 插入线颜色 |
| `--oas-tree-drop-line-thickness` | `2px` | 插入线粗细 |
| `--oas-tree-drop-inner-bg` | primary 12% 混合底 | inner 落点背景 |

## 无障碍

禁用节点的 `treeitem` 带 `aria-disabled="true"`（节点级 `disabled`、字段别名与整树 `disabled` 传导三条路径一致），读屏可感知禁用；启用节点不残留该属性。

## API

### oas-tree

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `accordion` | 手风琴（同级同时只展开一支） | `boolean` | — |
| `auto-expand-parent` | 宿主注入深层 expanded key 时自动补全祖先展开（勾选/点选不触发） | `boolean` | — |
| `block-node` | 整行块级选中/hover 区（行块加高一档） | `boolean` | — |
| `can-rename` | 节点重命名总开关：开启后双击节点 label 或按 F2 进入内联编辑，Enter 提交 / Esc 取消 / 失焦提交；提交派发 `oas-node-rename`（节点数据可加 `renamable: false` 细粒度禁单个节点） | `boolean` | — |
| `check-all` | 顶部整树全选项行（三态 indeterminate；需 checkable） | `boolean` | — |
| `check-all-label` | 全选项行文案（缺省复用 i18n 全选） | `string` | — |
| `check-strategy` | 勾选导出策略：`all`（默认）/ `parent` / `child`（checkable 级联时生效） | `string` | `all` |
| `check-strictly` | 勾选父子解联（勾选父级不联动子级） | `boolean` | — |
| `checkable` | 是否显示复选框 | `boolean` | — |
| `checked` | 勾选节点 key 集合（JSON 字符串数组，如 `'["a"]'`；v2.5 前的旧逗号串已废弃，解析失败按空集合回落并告警） | `string` | — |
| `data` | 节点数据 `[{ key, label, children?, disabled?, isLeaf?, loaded?, renamable? }]`，JSON 字符串 | `TreeNode[] \| string` | `[]` |
| `default-expand-all` | 默认展开全部节点（expanded 属性缺席时生效） | `boolean` | — |
| `directory` | 目录模式：有 `children`（或懒加载下未加载）的节点显示文件夹图标，`isLeaf` / 无 `children` 的节点显示文件图标，文件夹按展开 / 收起切换图标 | `boolean` | — |
| `disabled` | 整树禁用（点选/勾选/展开/拖拽全停，浏览保留） | `boolean` | — |
| `draggable` | 节点可拖拽换序 / 换父，落点显示插入线 / 高亮，松手派发 `oas-node-drop` | `boolean` | — |
| `empty` | 空态文案（无数据时；无匹配时走 locale 无匹配文案） | `string` | — |
| `expand-trigger` | 节点展开触发：`toggle`（默认，仅箭头）/ `node`（点节点行展开） | `string` | `toggle` |
| `expanded` | 展开节点 key 集合（JSON 字符串数组，如 `'["a"]'`；v2.5 前的旧逗号串已废弃，解析失败按空集合回落并告警） | `string` | — |
| `field-names` | 字段别名 JSON（如 `{"label":"name","value":"id","children":"subs"}`；原始数据不拷贝映射，node-render 拿到宿主原对象） | `string` | — |
| `filter` | 树内搜索过滤（输入关键词；配 filter-highlight 高亮与 el.filterNode 自定义） | `string` | — |
| `filter-highlight` | 搜索命中片段高亮（mark 标记） | `boolean` | — |
| `height` | 虚拟滚动视口高度：像素值（默认 360），或 `fill`（跟随父容器内容盒高度、扣 padding，容器尺寸变化自动跟随；用 `fill` 时宿主不要手工同步高度）；与 virtual 配合（历史用法只设 height 也仍开启虚拟滚动） | `string` | `360` |
| `item-height` | 虚拟滚动行高（px），默认 32；缺省可用 `--oas-tree-row-height` token 覆盖（`row-height` 为旧名，两者同时在场时以 item-height 为准） | `string` | — |
| `lazy` | 懒加载：无 `children` 且未标记 `isLeaf` / `loaded` 的节点，展开时触发加载 | `boolean` | — |
| `motion` | 展开/收起高度过渡动画（默认关）：非虚拟模式行容器 max-height 过渡展开/收起，虚拟滚动模式入场降级为淡入、收起即时；时长/缓动走 `--oas-transition-*`，`prefers-reduced-motion` 下停用 | `boolean` | — |
| `multiple` | 点选多选（Ctrl/⌘ 切换、Shift 点击/Shift+↑↓ 范围选择与扩选、Ctrl/⌘+Shift 并入；selected 为 JSON 数组） | `boolean` | — |
| `row-height` | 虚拟化时每行固定高度（px），旧名，等同 `item-height`（缺省 32） | `string` | — |
| `selectable` | 整树点选开关，`"false"` 时点击/键盘不选中不派发 oas-select（展开/勾选不受影响） | `string` | `true` |
| `selected` | 选中节点 key | `string` | — |
| `size` | 整树字号与行距五档（xs~xl，别名等价，非法回落 medium） | `string` | `medium` |
| `total` | windowed 模式下的全量根节点数；为 0 或非法时 windowed 不生效（回落普通模式） | `string` | — |
| `tree-lines` | 树线缩进引导线 | `boolean` | — |
| `virtual` | 客户端虚拟滚动（布尔，默认关）：把当前展开可见的节点拍平为线性列表，只渲染视口切片（复用 oas-virtual-list）；展开/数据变更时窗口重算且保持滚动位置，键盘导航与 ARIA 均按全量拍平列表 | `boolean` | — |
| `window-start` | windowed 模式下切片首个根节点的绝对根序号（相对全量根节点） | `string` | `0` |
| `windowed` | 服务端根节点窗口模式（布尔，默认关）：与 total / window-start 配合，data 只承载根节点切片（子节点随根完整携带；懒加载不变），期望根区间未被已装载覆盖时派发 oas-window-request 由宿主回填；非 windowed 行为不变 | `boolean` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `load` | 懒加载函数（property 通道，`(node) => Promise<children>`） | `(payload: { key: string }) => void \| Promise<unknown>` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `expandAll` | `expandAll(): void` | 全部展开：展开所有已有 children 的节点（懒加载未加载节点不触发加载） |
| `collapseAll` | `collapseAll(): void` | 全部收起 |
| `expand` | `expand(keys: string[]): void` | 展开指定 key 集合 |
| `collapse` | `collapse(keys: string[]): void` | 收起指定 key 集合（连同子树） |
| `scrollTo` | `scrollTo(target?: string \| number \| ScrollToOptions, optionsOrY?: number \| { expand?: boolean }): void` | 滚动到节点。默认展开其祖先链后定位；options.expand=false 时不改展开状态（需节点本身可见）。 |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-check` | 勾选变化，`detail: { key, checked }` |
| `oas-check-all` | 全选行切换时派发，`detail: { checked, values }` |
| `oas-expand` | 节点展开/收起时派发，`detail: { key, expanded, node }`（node 为数据节点快照） |
| `oas-load` | 懒加载触发，`detail: { key }`；宿主回填 `children` 后重设 `data` 属性 |
| `oas-load-error` | 懒加载失败时派发，`detail: { key, error }`，`error` 为错误消息字符串（loading 消失可再点重试） |
| `oas-node-dragend` | 拖拽结束时派发，`detail: { dragKey }` |
| `oas-node-dragleave` | 拖拽离开目标时派发，`detail: { dragKey, dropKey, position }` |
| `oas-node-dragover` | 拖拽悬过目标时派发，`detail: { dragKey, dropKey, position }`（空白处 dropKey 为空、position 为 `inner`） |
| `oas-node-dragstart` | 拖拽开始时派发，`detail: { dragKey }` |
| `oas-node-drop` | 节点拖放，`detail: { dragKey, dropKey, position }`，`position` 为 `before` / `after` / `inner`；`dropKey` 为空字符串表示移入根 |
| `oas-node-rename` | 内联重命名提交（Enter / 失焦），`detail: { key, label, oldLabel }`；数据由宿主受控——组件不改数据模型，宿主监听后更新 `data` 才生效（不更新则保持旧值；Esc 取消不派发） |
| `oas-node-render` | 每个渲染的节点行派发，`detail: { node, element, level, expanded, selected, checked }`（element 为节点 label 容器，宿主可改写为图标 / 富文本） |
| `oas-select` | 选中节点，detail: { key, selected, selectedIds }；selectedIds 为当前选中集合（单选时单元素数组） |
| `oas-window-request` | windowed 模式下期望根节点窗口未被已装载区间覆盖时派发，detail: { start, end, reason }（半开区间、绝对根序号；reason 为 init / scroll / resize / data）；同一期望区间不重复派发 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| `empty` | 自定义空态模板：用 `<template slot="empty">` 提供（克隆内容替换默认空态/无匹配文案） |
| `node` | 节点行静态模板：用 `<template slot="node">` 提供，克隆到每个节点 label 容器；`[data-node-label]` 节点自动绑定节点 label |
| `toggle` | 展开按钮静态模板：用 `<template slot="toggle">` 提供，克隆到每个可展开节点的展开按钮内（替换默认 › 图标） |
| `toggle-loading` | 懒加载展开中的指示器模板：用 `<template slot="toggle-loading">` 提供（克隆内容替换 spinner） |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-tree-drop-inner-bg`（派生） | `color-mix(in srgb, var(--oas-color-primary) 12%, transparent)` |
| `--oas-tree-drop-line-color`（派生） | `var(--oas-color-primary)` |
| `--oas-tree-drop-line-thickness` | `2px` |

> 节点字段说明：`isLeaf: true` 表示显式叶子（懒加载下不显示展开箭头）；`loaded: true` 表示已加载完成（配合 `children` 使用，避免重复触发加载）；`renamable: false` 表示该节点不可重命名（配合 `can-rename`，缺省可重命名）。
