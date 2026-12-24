---
description: 可折叠侧栏：桌面端 collapsed 收窄为图标条，移动端（窄于 mobile-breakpoint，默认 768px）自动切换为覆盖式抽屉 + 遮罩，点击外部 / 关闭按钮 / Esc 收起。
---

# Sidebar 侧栏

可折叠侧栏：桌面端 `collapsed` 收窄为图标条，移动端（窄于 `mobile-breakpoint`，默认 768px）自动切换为覆盖式抽屉 + 遮罩，点击外部 / 关闭按钮 / Esc 收起。

## 基础用法

`items` 属性传菜单 JSON（`[{label, value, icon?}]`）；默认 slot 放自定义内容。

<DemoBlock title="默认侧栏">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-basic" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"},{"label":"订单管理","value":"orders","icon":"📦"},{"label":"设置","value":"settings","icon":"⚙️"}]'>
      <oas-tag size="small">自定义内容区</oas-tag>
    </oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      右侧内容区
    </div>
  </div>
</DemoBlock>

## 折叠

点击底部「«」按钮切换 `collapsed`（受控属性，派发 `oas-collapse`）；折叠态只显示图标或行首头像，无 icon 且无头像的菜单项自动隐藏。有 `avatar` / `avatarText` 的叶子项保留头像并带 label tooltip（`expand-on-hover` 悬停时已展开出文字，不叠 hover tooltip；键盘 focus 仍弹 label）；有头像的树形父项同样用 flyout 展示子项（`avatarColor` 单独无文字/图不产生可视内容，仍隐藏）。`hide-toggle` 可隐藏该按钮（宿主 opt-out，如静态侧栏场景）；此时若 `slot="header"` 为空，头部整体塌陷（不再保留 12px 上下留白）——移动抽屉打开时因关闭按钮仍需要容器，头部保留。

**折叠态嵌套子菜单走 flyout 浮层**：树形父项在折叠态渲染为图标项（或行首头像项），点击（或悬停延迟）弹出子菜单面板——面板锚定父项 inline-end（RTL 镜像到左）、碰撞避让、叶子项点击派发 `oas-select` 并关面板，嵌套子树在面板内内联展开；Esc 关闭并回焦父项、点击外部关闭、单开互斥。注意（契约变更）：折叠态父项点击只开 flyout，**不再派发父项自身的 `oas-select`**（父项不是可导航页面）——若此前依赖折叠态父项的 `oas-select` 做导航，请改监听 flyout 内叶子项的 `oas-select`。

<DemoBlock title="hide-toggle（隐藏折叠按钮，静态侧栏）">
  <div style="height: 240px; width: 100%; display: flex">
    <oas-sidebar hide-toggle items='[{"label":"首页","value":"home","icon":"star"},{"label":"文档","value":"docs","icon":"edit"},{"label":"设置","value":"settings","icon":"gear"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      静态侧栏：底部无「«」折叠按钮（与「折叠」demo 对照）。
    </div>
  </div>
</DemoBlock>

<DemoBlock title="collapsed 图标态">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.querySelector('#sidebar-collapsible').toggleAttribute('collapsed')">切换折叠 collapsed</oas-button>
    <div style="height: 240px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-collapsible" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        右侧内容区
      </div>
    </div>
  </oas-space>
</DemoBlock>

## 移动端抽屉

窄屏时侧栏自动变覆盖式抽屉：左上角悬浮 ☰ 按钮打开，遮罩 / 关闭按钮 / Esc 收起。用 `mobile-breakpoint` 调断点（此 demo 用 700px 方便在宽屏观察）。

<DemoBlock title="移动端抽屉（breakpoint 700）">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar mobile-breakpoint="700" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      把窗口 / 预览容器缩到 700px 以下，点击左上角 ☰ 打开抽屉
    </div>
  </div>
</DemoBlock>

## 移动端抽屉受控

`drawer-open` 为受控属性：外部设置 / 移除即可开合移动端抽屉（无需点击悬浮 ☰）。此 demo 将断点调高强制移动端形态，方便在宽屏观察。

<DemoBlock title="受控 drawer-open">
  <oas-space>
    <oas-button type="primary" onclick="document.getElementById('sidebar-drawer').setAttribute('drawer-open','')">打开抽屉（设置 drawer-open）</oas-button>
    <oas-button onclick="document.getElementById('sidebar-drawer').removeAttribute('drawer-open')">收起抽屉（移除 drawer-open）</oas-button>
  </oas-space>
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-drawer" mobile-breakpoint="2000" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"},{"label":"订单管理","value":"orders","icon":"📦"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      外部按钮设置 <code>drawer-open</code> 控制抽屉开合；遮罩 / ✕ / Esc 收起后属性被移除。
    </div>
  </div>
</DemoBlock>

## 受控高亮

`active` 为受控属性：外部设置 / 清除即可迁移当前高亮菜单项（无需点击）。

<DemoBlock title="受控 active">
  <oas-space>
    <oas-button type="primary" size="small" onclick="document.getElementById('sidebar-active').setAttribute('active','dashboard')">高亮「数据看板」</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-active').setAttribute('active','settings')">高亮「设置」</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-active').removeAttribute('active')">清除高亮</oas-button>
  </oas-space>
  <div style="height: 240px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-active" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"},{"label":"订单管理","value":"orders","icon":"📦"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      外部按钮设置 <code>active</code> 控制当前高亮菜单项；清除后无高亮项。
    </div>
  </div>
</DemoBlock>

## 分组

菜单项 `items` 支持可选 `group` 字段：连续同组项在组首项前渲染组标题（纯展示、不可点）；折叠态组标题隐藏，移动抽屉态正常显示。

<DemoBlock title="分组（items.group）">
  <div style="height: 300px; width: 100%; display: flex">
    <oas-sidebar items='[{"label":"仪表盘","value":"dash","icon":"📊","group":"概览"},{"label":"实时趋势","value":"trend","icon":"📈","group":"概览"},{"label":"订单管理","value":"orders","icon":"📦","group":"业务"},{"label":"商品管理","value":"goods","icon":"🛍️","group":"业务"},{"label":"用户管理","value":"users","icon":"👥","group":"业务"},{"label":"个人中心","value":"me","icon":"👤"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      「概览」「业务」为组标题；「个人中心」无 group 字段，平铺显示。
    </div>
  </div>
</DemoBlock>

## 分组独立高亮

`active` 是「当前页」语义（全侧栏至多一个、`aria-current="page"`）。多组筛选面板要「项目 / 视图 / 状态各自独立高亮」时用 `active-by-group`（受控 JSON）：键为 group 名，值为**字符串 = 组内单选**、**字符串数组 = 组内多选**。分组项带 `aria-pressed`（toggle 语义，组内所有项都有真/假），不设 `aria-current`；两套语义可同项共存。

<DemoBlock title="分组独立高亮（active-by-group，含同组多选）">
  <div style="height: 510px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-by-group" active-by-group='{"项目":"p1","视图":["v1","v2"],"状态":"doing"}' onoas-select="sidebarByGroupSelect(event)" items='[{"label":"项目 A","value":"p1","group":"项目","icon":"📁"},{"label":"项目 B","value":"p2","group":"项目","icon":"📁"},{"label":"表格","value":"v1","group":"视图","icon":"📋"},{"label":"看板","value":"v2","group":"视图","icon":"🗂️"},{"label":"时间线","value":"v3","group":"视图","icon":"📅"},{"label":"待办","value":"todo","group":"状态","icon":"⬜"},{"label":"进行中","value":"doing","group":"状态","icon":"🔄"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      <p>「项目」「状态」组单选；「视图」组多选（点选切换、互不覆盖）。</p>
      <oas-tag id="sidebar-by-group-log" type="info">项目 p1 · 视图 v1,v2 · 状态 doing</oas-tag>
    </div>
  </div>
</DemoBlock>

宿主只维护状态：监听 `oas-select`（detail 带 `group`），按组写回 `active-by-group` 即可——组件不持有内部选中态（与 `active` 同为受控）。同组多选的值用数组；点击时是「加入/移出」，单选组则是「替换」。

## 嵌套子菜单

菜单项支持 `children` 嵌套：父项点击展开/收起（不派发 `oas-select`），含激活子项的父项自动展开；折叠图标条态子树隐藏。展开/收起带平滑高度动画（`prefers-reduced-motion` 自动降级）；`accordion` 同级互斥——展开一个父项自动收起其他同级父项（适合长导航只保留一个展开区）。

> **嵌套深度**：机制上无限级（递归渲染，3 级已实证：逐级展开、激活级联自动展开与 child-selected 均正常）；但缩进每级叠加约 28px，220px 侧栏下建议 **≤3 级**——更深的树形数据请用 `oas-tree`（为任意深度设计：连接线/虚拟滚动）。

<DemoBlock title="三级嵌套（业务管理 → 用户管理 → 用户组）">
  <div style="height: 400px; width: 100%; display: flex">
    <oas-sidebar active="admins" items='[{"label":"仪表盘","value":"dash","icon":"star"},{"label":"业务管理","value":"biz","icon":"edit","children":[{"label":"订单管理","value":"orders","icon":"edit"},{"label":"用户管理","value":"users","icon":"user","children":[{"label":"普通用户","value":"normal","icon":"user"},{"label":"管理员","value":"admins","icon":"lock"}]},{"label":"商品管理","value":"goods","icon":"heart"}]},{"label":"系统设置","value":"sys","icon":"gear"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      「业务管理 → 用户管理 → 用户组」三级链：active 指向第三级「管理员」时，两级父项自动展开并带 child-selected 指示；逐级缩进与引导线叠加。
    </div>
  </div>
</DemoBlock>

<DemoBlock title="手风琴（accordion 同级互斥）">
  <div style="height: 380px; width: 100%; display: flex">
    <oas-sidebar accordion items='[{"label":"仪表盘","value":"dash","icon":"star"},{"label":"业务管理","value":"biz","icon":"edit","children":[{"label":"订单管理","value":"orders","icon":"edit"},{"label":"商品管理","value":"goods","icon":"heart"},{"label":"用户管理","value":"users","icon":"user"}]},{"label":"营销中心","value":"mkt","icon":"mail","children":[{"label":"活动列表","value":"acts","icon":"calendar"},{"label":"优惠券","value":"coupon","icon":"star"}]},{"label":"系统设置","value":"sys","icon":"gear","children":[{"label":"权限管理","value":"perm","icon":"lock"},{"label":"审计日志","value":"audit","icon":"clock"}]}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      依次点击「业务管理」「营销中心」「系统设置」——同级始终只有一个展开区。<br />
      点击过程同时是<strong>平滑展开/收起动画</strong>的演示（grid 高度过渡 + chevron 旋转；`prefers-reduced-motion` 自动降级）。
    </div>
  </div>
</DemoBlock>

<DemoBlock title="嵌套子菜单（items.children）">
  <div style="height: 340px; width: 100%; display: flex">
    <oas-sidebar active="users" items='[{"label":"仪表盘","value":"dash","icon":"📊"},{"label":"业务管理","value":"biz","icon":"📦","children":[{"label":"订单管理","value":"orders","icon":"edit"},{"label":"商品管理","value":"goods","icon":"heart"},{"label":"用户管理","value":"users","icon":"user"}]},{"label":"系统设置","value":"sys","icon":"⚙️","children":[{"label":"权限管理","value":"perm","icon":"lock"},{"label":"审计日志","value":"audit","icon":"clock"}]}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      「业务管理」因含激活子项（用户管理）自动展开；点击父项只切换展开，点击子项才派发选择。
    </div>
  </div>
</DemoBlock>

## 徽标与项操作

菜单项支持 `badge` 计数徽标（色值走 `--oas-sidebar-badge-bg/-color` 变量开口）与 `actions` 悬停操作按钮（点击派发 `oas-action`，不触发选中）。

<DemoBlock title="徽标与项操作">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-badge-action" onoas-action="sidebarActionLog(event)" items='[{"label":"收件箱","value":"inbox","icon":"📥","badge":"12"},{"label":"通知","value":"notice","icon":"🔔","badge":"3"},{"label":"项目","value":"proj","icon":"📁","actions":[{"icon":"✏️","value":"edit","label":"编辑"},{"icon":"🗑️","value":"delete","label":"删除"}]}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      <p>悬停「项目」项出现操作按钮；点击派发 <code>oas-action</code> 事件。</p>
      <oas-tag id="sidebar-action-log" type="info">尚无操作</oas-tag>
    </div>
  </div>
</DemoBlock>

## 行首头像

菜单项支持行首头像（`part="avatar"`）：`avatar` 为图片 URL，优先于首字母；无图时用 `avatarText` 渲染首字母圆，`avatarColor`（任意 CSS 色值）作为**淡底 + 色环**的着色源（文字恒用主题字色——宿主色任意直铺作文字底会出现低对比，故不那样做），明暗主题下对比度稳定。头像为装饰性节点（`aria-hidden`），可读名称仍由行 `label` 提供，读屏不会重复播报；折叠图标条态与移动抽屉态同样保留。

<DemoBlock title="行首头像（首字母圆 / 图片）">
  <div style="height: 330px; width: 100%">
    <oas-sidebar items='[{"label":"张伟","value":"u1","group":"团队","avatarText":"张","avatarColor":"#e11d48"},{"label":"李娜","value":"u2","avatarText":"李","avatarColor":"#0ea5e9"},{"label":"王强","value":"u3","avatarText":"王","avatarColor":"#fef08a"},{"label":"产品组","value":"g1","group":"空间","avatar":"/favicon.svg"}]'></oas-sidebar>
  </div>
</DemoBlock>

嵌套子项同样支持头像：头像已承担行首视觉内容，不再保留空图标占位；普通无图标子项仍保留 18px 缩进占位，避免层级对齐回退。

<DemoBlock title="嵌套头像与无图标子项">
  <div style="height: 220px; width: 100%">
    <oas-sidebar id="sidebar-nested-avatar" active="nested-u1" items='[{"label":"成员","value":"members","icon":"user","children":[{"label":"张伟","value":"nested-u1","avatarText":"张","avatarColor":"#e11d48"},{"label":"未分配","value":"nested-unassigned"}]}]'></oas-sidebar>
  </div>
</DemoBlock>

子元素声明式通道同样支持：`<oas-sidebar-item avatar="/favicon.svg">` 或 `avatar-text="张" avatar-color="#e11d48"`；属性与 `items` JSON 字段一一对应（`avatar` / `avatarText` / `avatarColor`）。

## 自定义行内容

`renderLabel`（property 函数通道）可替换每个菜单项的文字区：返回 `Node` 直接挂载（适合双行文本、图标 + 说明等富内容），返回字符串按纯文本渲染，返回 `null` 回退 `label`。函数不可序列化，不写入 attribute、不参与 SSR；可访问名称仍取 `item.label`，折叠态随文字区一起隐藏。不要在行内放按钮/链接等交互元素——整行本身是按钮，交互请用 `actions`。

<DemoBlock title="renderLabel 自定义行内容（双行）">
  <div style="height: 260px; width: 100%">
    <oas-sidebar id="sidebar-render-label" items='[{"label":"工作台","value":"home","icon":"star"},{"label":"数据看板","value":"dashboard","icon":"tree"},{"label":"设置","value":"settings","icon":"gear"}]'></oas-sidebar>
  </div>
</DemoBlock>

## 自定义图标与着色

菜单项 `icon` 默认取 `@oas-ui/icons` 内置注册表图标名；应用级自定义图标走官方正路 `registerIcon(name, svg)`（`@oas-ui/ui` 导出）——**一处注册，`<oas-icon>` 与侧栏及未来其它消费方全部可见**（勿直接改内置图标数据；按需模式用内置名需 `import '@oas-ui/icons/register'` 一次），同名注册覆盖内置图标。

`iconColor` 给单项目标色：显式时固定该色、优先于禁用/激活态默认色；缺省 `currentColor` 随态着色（激活态走主色）。注册的彩色 SVG（path 自带 `stroke`/`fill`）自带色天然保留，外层 `stroke` 不强制覆盖。

<DemoBlock title="自定义图标与着色（registerIcon + iconColor）">
  <div style="height: 300px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-custom-icon" items='[{"label":"个人工作台","value":"workbench","icon":"oas-rocket","iconColor":"var(--oas-color-warning)"},{"label":"项目仓库","value":"repo","icon":"oas-folder","iconColor":"var(--oas-color-primary)"},{"label":"团队动态","value":"team","icon":"oas-heart"},{"label":"内置星标","value":"star","icon":"star","iconColor":"var(--oas-color-danger)"},{"label":"内置心形","value":"heart","icon":"heart"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      「个人工作台」固定警示橙、「项目仓库」固定主题主色（<code>iconColor</code> 显式 → 不随激活态变色）；「团队动态」未给 <code>iconColor</code> 走随态着色，且其自定义 SVG 自带红色描边天然保留。内置图标同样配 <code>iconColor</code>：<strong>「内置星标」用注册表 <code>star</code> 名 + 强制红色</strong>（内置单色 path 的 <code>currentColor</code> 也被替换为该色）；「内置心形」未给同样走随态。折叠图标条 tooltip 里的图标同色。
    </div>
  </div>
</DemoBlock>

## 分隔线与骨架屏

`{type:"divider"}` 条目渲染分隔线；`loading` 属性显示脉冲骨架屏（数值为骨架行数，默认 4）。

<DemoBlock title="分隔线 + loading">
  <oas-space style="width: 100%">
    <oas-button size="small" onclick="document.getElementById('sidebar-loading').toggleAttribute('loading')">切换 loading</oas-button>
    <div style="height: 280px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-loading" items='[{"label":"仪表盘","value":"dash","icon":"📊"},{"type":"divider"},{"label":"订单","value":"orders","icon":"📦"},{"label":"用户","value":"users","icon":"👥"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">点击按钮切换骨架屏。</div>
    </div>
  </oas-space>
</DemoBlock>

## 快捷键与键盘导航

`shortcut` 属性开启 `Ctrl/Cmd+B` 折叠切换（默认关闭，避免劫持全局键）；菜单支持 `↑/↓` 移动焦点、`Home/End` 跳首末、`Enter/Space` 激活。

<DemoBlock title="快捷键（shortcut）+ 键盘导航">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar shortcut items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据","value":"data","icon":"📊"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      按 <oas-kbd>Ctrl</oas-kbd>+<oas-kbd>B</oas-kbd> 折叠/展开；Tab 聚焦到菜单后可用方向键导航。
    </div>
  </div>
</DemoBlock>

## 键盘重排（Alt+↑/↓）

焦点菜单项按 `Alt+ArrowUp` / `Alt+ArrowDown` 与同级相邻项逐条交换位置（无需开启任何属性），移动后焦点跟随条目（防失焦）。项按钮声明 `aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"`。组件自行交换菜单序（items 属性通道回写 `items` 属性 / 子元素通道交换子项位置）并派发 `oas-reorder`（`detail: { index, from, to, key? }`，from/to 为同级数组内位次）与 `oas-change`（`detail: { value }`，新序）。

约束：`disabled` 项为墙（自身不可移动、不作为交换目标，不可聚焦不可点）；分隔线与组界（相邻项 `group` 不同）同为墙；嵌套子项在同级 children 内交换（此时 `oas-change` 的 value 为该同级数组副本，不含父级路径）；折叠图标条 flyout 内的子项不重排。首项上移 / 末项下移零位移零事件。RTL 不影响 Up/Down 纵向语义。

<DemoBlock title="键盘重排（Alt+↑/↓）">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-kbd-reorder" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据","value":"data","icon":"📊"},{"label":"设置","value":"settings","icon":"⚙️","disabled":true},{"label":"归档","value":"archive","icon":"📁"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      <p id="sidebar-kbd-reorder-status" style="margin: 0">Tab 聚焦菜单项后按 Alt+↑/↓ 逐条移动；「设置」已禁用，是墙。</p>
    </div>
  </div>
</DemoBlock>

## 悬停展开（expand-on-hover）

`expand-on-hover` 属性：折叠图标条悬停时临时展开（纯视觉态，不改 `collapsed` 受控属性）。

<DemoBlock title="expand-on-hover">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.getElementById('sidebar-hover').toggleAttribute('collapsed')">先折叠为图标条</oas-button>
    <div style="height: 260px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-hover" expand-on-hover collapsed items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dash","icon":"📊"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        图标条态悬停侧栏即临时展开显示文字，移开收回。
      </div>
    </div>
  </oas-space>
</DemoBlock>

折叠项带有 `children` 时，悬停 / 点击分组图标会在悬停展开显示标签的同时，弹出该分组的子菜单 flyout：点击面板内叶子子项派发 `oas-select` 并关闭面板；展开 / 收起可点上方按钮切换。无 `children` 的叶子项折叠后点击直接选中，不弹 flyout。

<DemoBlock title="悬停展开与子菜单（flyout）">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.getElementById('sidebar-hover-flyout').toggleAttribute('collapsed')">切换折叠 collapsed</oas-button>
    <div style="height: 260px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-hover-flyout" expand-on-hover collapsed items='[{"label":"指南","value":"guide","icon":"edit","children":[{"label":"快速开始","value":"gs"},{"label":"主题定制","value":"theming"}]},{"label":"示例","value":"examples","icon":"star","children":[{"label":"基础示例","value":"basic"},{"label":"进阶示例","value":"advanced"}]},{"label":"设置","value":"settings","icon":"gear"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        折叠态悬停侧栏临时展开；悬停 / 点击「指南」「示例」分组图标弹出子菜单 flyout，点击面板内子项派发 <code>oas-select</code>；「设置」无 children，点击直接选中不弹 flyout。
      </div>
    </div>
  </oas-space>
</DemoBlock>

也可以用 `oas-menu` 承载侧栏导航，其两种原生形态互不冲突——`mode="inline"` 下子菜单在菜单内原地展开/收起（不外弹浮层），而默认 `vertical` 模式配合 `collapsed` 属性切为图标栏、悬停分组图标弹出原生子菜单浮层（点击子项派发 `oas-select`）。注意 `inline` 模式本身不使用浮层，`type: "group"` 为纯分组标题（不可折叠），可折叠组用带 `children` 的菜单项。

<DemoBlock title="用 Menu 做侧栏：inline 树与图标轨浮层">
  <div style="display: flex; gap: 40px; align-items: flex-start; flex-wrap: wrap; min-height: 300px">
    <div>
      <div style="font-size: 13px; color: var(--oas-color-text-secondary); margin-bottom: 8px">inline 原地展开 / 收起（点击分组）</div>
      <oas-menu mode="inline" value="btn" expanded='["g-basic"]' style="width: 220px" aria-label="侧栏 inline 导航示例" items='[{"label":"基础组件","value":"g-basic","icon":"menu","children":[{"label":"按钮","value":"btn"},{"label":"表单","value":"input"}]},{"label":"示例","value":"g-demo","icon":"star","children":[{"label":"基础示例","value":"demo-1"},{"label":"进阶示例","value":"demo-2"}]},{"label":"设置","value":"settings","icon":"gear"}]'></oas-menu>
    </div>
    <div>
      <div style="font-size: 13px; color: var(--oas-color-text-secondary); margin-bottom: 8px">collapsed 图标轨（悬停分组图标）</div>
      <oas-menu collapsed value="btn" style="width: 40px" aria-label="侧栏图标导航示例" items='[{"label":"基础组件","value":"g-basic","icon":"menu","children":[{"label":"按钮","value":"btn"},{"label":"输入框","value":"input"}]},{"label":"示例","value":"g-demo","icon":"star","children":[{"label":"基础示例","value":"demo-1"},{"label":"进阶示例","value":"demo-2"}]},{"label":"设置","value":"settings","icon":"gear"}]'></oas-menu>
    </div>
  </div>
</DemoBlock>

## 形态（variant）

`variant` 形态：`sidebar`（默认贴边）/ `floating`（悬浮：外边距 + 圆角 + 阴影）/ `inset`（内嵌：外边距 + 圆角 + 背景对比）。

<DemoBlock title="variant: floating / inset">
  <oas-space style="width: 100%">
    <div style="height: 240px; flex: 1; display: flex; background: var(--oas-color-bg-hover); padding: var(--oas-space-2)">
      <oas-sidebar variant="floating" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"设置","value":"s","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; padding: var(--oas-space-4)">floating</div>
    </div>
    <div style="height: 240px; flex: 1; display: flex; background: var(--oas-color-bg); padding: var(--oas-space-2)">
      <oas-sidebar variant="inset" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"设置","value":"s","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; padding: var(--oas-space-4)">inset</div>
    </div>
  </oas-space>
</DemoBlock>

## 右侧与双侧栏

`side="right"`：移动抽屉从右侧滑入、触发按钮居右；多个侧栏可并存（左右各一，状态相互独立）。

<DemoBlock title="side=right + 双侧栏">
  <div style="height: 280px; width: 100%; display: flex">
    <oas-sidebar mobile-breakpoint="2000" items='[{"label":"主导航","value":"main","icon":"🏠"},{"label":"数据","value":"data","icon":"📊"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      左「主导航」、右「辅助面板」（side=right），各自独立开合（本 demo 强制移动态便于观察）。
    </div>
    <oas-sidebar side="right" mobile-breakpoint="2000" items='[{"label":"辅助面板","value":"aux","icon":"🔧"},{"label":"日志","value":"log","icon":"📋"}]'></oas-sidebar>
  </div>
</DemoBlock>

## 拖拽调宽（resizable）

`resizable` 属性在宿主右缘显示拖拽条，拖拽实时调宽（写回 `width` 属性）；`resize-min`/`resize-max` 夹取范围（默认 160~480）；拖拽条支持方向键微调（±8px，`Home/End` 跳最小/最大）；松手/微调时派发 `oas-resize`。仅桌面非折叠态可用（折叠/移动态自动隐藏）。

<DemoBlock title="resizable 边缘拖拽调宽">
  <div style="height: 280px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-resizable" resizable resize-min="180" resize-max="400" onoas-resize="sidebarResizeLog(event)" width="220px" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dash","icon":"📊"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      拖侧栏右缘的拖拽条实时调宽；聚焦拖拽条也可用方向键微调。
      <oas-tag id="sidebar-resize-log" type="info">当前宽度 220px</oas-tag>
    </div>
  </div>
</DemoBlock>

## 拖拽调宽（oas-splitter 组合）

侧栏宽度调整推荐用 `oas-splitter` 分割面板组合实现（无需内置 rail）：侧栏置于分割面板左侧，拖拽分割条即调宽。

<DemoBlock title="oas-splitter + sidebar">
  <div style="height: 280px; width: 100%">
    <oas-splitter percent="22" min="12" max="45">
      <oas-sidebar slot="left" width="100%" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据","value":"data","icon":"📊"},{"label":"设置","value":"s","icon":"⚙️"}]'></oas-sidebar>
      <div slot="right" style="padding: var(--oas-space-4)">拖拽中间分割条调整侧栏宽度（侧栏以 `width="100%"` 填满左面板，宽度实时跟随）。</div>
    </oas-splitter>
  </div>
</DemoBlock>

## 自定义宽度

`width` 属性覆盖展开宽度（默认走 `--oas-sidebar-width` token）；折叠态仍收窄为图标条。

<DemoBlock title="width 属性">
  <oas-space>
    <oas-button size="small" onclick="document.getElementById('sidebar-width').setAttribute('width','180px')">180px</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-width').setAttribute('width','280px')">280px</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-width').removeAttribute('width')">默认 token</oas-button>
  </oas-space>
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-width" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"},{"label":"设置","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      点击上方按钮切换展开宽度，观察侧栏宽度变化。
    </div>
  </div>
</DemoBlock>

## 常驻页脚（footer 插槽）

`slot="footer"` 的内容会钉在侧栏可视区底部：导航超屏滚动时页脚仍常驻可见，适合成员筛选、版本号等操作；`footer` 为空时自动隐藏，不占底部空白。

<DemoBlock title="footer 插槽（长导航滚动时页脚常驻）">
  <div style="height: 300px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-footer-slot" style="height: 100%">
      <oas-sidebar-item value="m1" icon="star">菜单 1</oas-sidebar-item>
      <oas-sidebar-item value="m2" icon="star">菜单 2</oas-sidebar-item>
      <oas-sidebar-item value="m3" icon="star">菜单 3</oas-sidebar-item>
      <oas-sidebar-item value="m4" icon="star">菜单 4</oas-sidebar-item>
      <oas-sidebar-item value="m5" icon="star">菜单 5</oas-sidebar-item>
      <oas-sidebar-item value="m6" icon="star">菜单 6</oas-sidebar-item>
      <oas-sidebar-item value="m7" icon="star">菜单 7</oas-sidebar-item>
      <oas-sidebar-item value="m8" icon="star">菜单 8</oas-sidebar-item>
      <oas-sidebar-item value="m9" icon="star">菜单 9</oas-sidebar-item>
      <oas-sidebar-item value="m10" icon="star">菜单 10</oas-sidebar-item>
      <div slot="footer" style="padding: 8px 12px; border-top: 1px solid var(--oas-color-border); font-size: var(--oas-font-size-sm)">
        成员筛选（常驻）
      </div>
    </oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      滚动左侧导航，底部「成员筛选」保持可见。
    </div>
  </div>
</DemoBlock>

## 与 oas-layout 配合

`oas-sidebar` 可直接作为 `oas-layout` 的 sider（slot="sider"）使用。

<DemoBlock title="sidebar 作 sider 使用">
  <oas-layout style="height: 300px; width: 100%">
    <oas-header slot="header">头部区域</oas-header>
    <oas-sidebar slot="sider" items='[{"label":"首页","value":"home","icon":"🏠"},{"label":"数据看板","value":"dashboard","icon":"📊"}]'>
      <oas-tag size="small">副内容</oas-tag>
    </oas-sidebar>
    <oas-content slot="content">
      <oas-space direction="vertical" style="width: 100%">
        <p>主要内容区。</p>
        <oas-tag type="primary">flex 1</oas-tag>
      </oas-space>
    </oas-content>
    <oas-footer slot="footer">底部信息</oas-footer>
  </oas-layout>
</DemoBlock>

## 子元素声明式通道

除 `items` JSON 外，可用 `<oas-sidebar-item>` / `<oas-sidebar-divider>` 子元素声明式书写（`items` 属性**显式设置时优先**，未设置时解析子元素收敛到同一渲染路径）。默认插槽文本为 label，属性对齐 `SidebarItem` 字段：`value` / `icon` / `group` / `badge`（纯数字字符串转 number，其余保留 string）；`<oas-sidebar-item>` 内直接嵌套子元素即递归为嵌套 children（可含分隔线）。子元素增删、属性与文本变化会自动重渲染（MutationObserver）。**边界**：`actions`（悬停操作按钮）是对象数组，不适合子元素标量映射，需要时请用 `items` JSON。

<DemoBlock title="子元素声明式（分组 / 分隔线 / 嵌套 / 徽标）">
  <div style="height: 340px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-decl" active="users">
      <oas-sidebar-item value="dash" icon="star" group="概览">仪表盘</oas-sidebar-item>
      <oas-sidebar-item value="trend" icon="star" group="概览">实时趋势</oas-sidebar-item>
      <oas-sidebar-divider></oas-sidebar-divider>
      <oas-sidebar-item value="biz" icon="star">业务管理
        <oas-sidebar-item value="orders">订单管理</oas-sidebar-item>
        <oas-sidebar-item value="users">用户管理</oas-sidebar-item>
      </oas-sidebar-item>
      <oas-sidebar-item value="inbox" icon="star" badge="12">收件箱</oas-sidebar-item>
    </oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      「概览」为组标题；分隔线、嵌套子菜单（含激活子项自动展开）与徽标行为均与 `items` 通道一致。<br />
      点击底部「«」切换折叠：嵌套子树隐藏、分组标题隐藏、图标 hover 出 tooltip、徽标保留——这套富内容正是折叠态行为的最佳演示。
    </div>
  </div>
</DemoBlock>

<DemoBlock title="动态增删（MutationObserver 自动刷新）">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="sidebarDeclAdd()">追加一项</oas-button>
    <div style="height: 200px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-decl-dyn">
        <oas-sidebar-item value="home" icon="star">首页</oas-sidebar-item>
        <oas-sidebar-item value="settings" icon="star">设置</oas-sidebar-item>
      </oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        点击按钮追加菜单项，侧栏自动刷新。
      </div>
    </div>
  </oas-space>
</DemoBlock>

## API

### oas-sidebar

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `accordion` | 手风琴同级互斥（存在即生效：展开一个父项自动收起其他同级父项；默认多父项可同时展开） | `boolean` | — |
| `active` | 当前高亮菜单项 value（受控：外部设置/清除立即高亮迁移，重绘） | `string` | — |
| `active-by-group` | 分组独立高亮（受控 JSON）：group 名 → 选中值；字符串 = 组内单选，字符串数组 = 组内多选。分组项带 aria-pressed（toggle 语义），不设 aria-current；与 active（当前页）互不影响，可同项共存。非法 JSON/非对象/非字符串值静默忽略 | `string` | — |
| `collapsed` | 受控折叠，收窄为图标条（存在即折叠） | `boolean` | — |
| `drawer-open` | 移动端抽屉打开态（受控：设置即开、清除即收；断点回桌面自动移除） | `boolean` | — |
| `expand-on-hover` | 折叠图标条悬停临时展开（纯视觉态，不改 collapsed 受控） | `boolean` | — |
| `hide-toggle` | 隐藏底部折叠按钮（桌面端恒显示的内置折叠切换；存在即隐藏，宿主 opt-out，静态侧栏场景用）；此时若 header 槽为空，头部整体塌陷（移动抽屉打开时因关闭按钮保留） | `boolean` | — |
| `items` | 菜单项 JSON `[{label, value, icon?, iconColor?, group?, badge?, avatar?, avatarText?, avatarColor?, children?, disabled?, actions?}]`（支持分隔线条目 `{type:"divider"}`；children 嵌套子菜单；avatar 为图片 URL，优先于 avatarText + avatarColor 首字母圆；disabled 项不可聚焦/不可点，键盘重排时为墙） | `SidebarEntry[] \| string` | `[]` |
| `loading` | 骨架屏加载态（存在即显示脉冲骨架；数值为骨架行数，默认 4） | `string` | `4` |
| `mobile-breakpoint` | 移动端断点（px），窄于该值变覆盖式抽屉 | — | — |
| `portal` | 浮层挂载：缺省 on——移动抽屉与折叠 flyout 打开时移入 body 级 portal 宿主（规避捕获祖先的 fixed 包含块改写：transform / filter / backdrop-filter / contain）；off 回退原位。主题变量/继承排版上下文经设施转发，关闭还原原位 | `string` | `on` |
| `resizable` | 边缘拖拽调宽（存在即显示宿主边缘拖拽条；仅桌面非折叠态可用） | `boolean` | — |
| `resize-max` | 拖拽调宽最大宽度（px，默认 480） | `string` | `480` |
| `resize-min` | 拖拽调宽最小宽度（px，默认 160） | `string` | `160` |
| `shortcut` | 开启 Ctrl/Cmd+B 折叠切换（默认关闭，避免劫持全局键） | `boolean` | — |
| `side` | 抽屉侧向：left（默认）/ right（移动抽屉从右侧滑入、触发按钮居右） | — | — |
| `variant` | 形态：sidebar（默认贴边）/ floating（悬浮圆角阴影）/ inset（内嵌圆角背景） | — | — |
| `width` | 展开宽度，默认走 `--oas-sidebar-width` token | `string` | `0` |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `renderLabel` | 自定义行内容渲染函数 `(item) => Node \| string \| null`（property 通道，函数不可序列化，不进 attribute/SSR）。返回 Node 直接挂载到 label 区（可放双行文本等富内容）；返回字符串按纯文本渲染；返回 null/undefined 回退 `item.label`。可访问名称仍取 `item.label`，折叠态随 label 隐藏；置 null 恢复默认渲染 | `SidebarLabelRenderer \| null` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `openDrawer` | `openDrawer(): void` | 公开：编程打开移动抽屉，等价于点击内置触发按钮（`part="trigger"`）。 |
| `closeDrawer` | `closeDrawer(): void` | 公开：编程关闭移动抽屉，等价于点击遮罩 / 关闭按钮 / 按 Esc。 |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-action` | `detail: { value: string, action: string, label: string }`；触发时机：点击项悬停操作按钮时（不触发 oas-select） |
| `oas-change` | 键盘重排落定后派发，`detail: { value }`——value 为新序（SidebarEntry[] 副本）；items 属性通道已由组件回写 items 属性持久化新序 |
| `oas-collapse` | `detail: { collapsed: boolean }`；触发时机：桌面折叠按钮切换时 |
| `oas-reorder` | 键盘重排（Alt+↑/↓ 逐条交换）派发，`detail: { index, from, to, key? }`（from/to 为同级数组内位次；index 为移动后新位次、与 to 同值；key 为项 value）。约束：disabled 项、分隔线、组界（相邻项 group 不同）为墙；flyout 内子项不重排 |
| `oas-resize` | `detail: { width: number }`；触发时机：拖拽调宽松手时 / 方向键微调宽度时 |
| `oas-select` | `detail: { value: string, label: string, group?: string }`；触发时机：选中菜单项时（移动端同时收起抽屉；`group` 供宿主按组写回 `active-by-group`） |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 菜单项内容（默认插槽文本；直接子元素 `<oas-sidebar-item>` 递归为嵌套 children） |
| `footer` | 常驻侧栏底部（sticky 钉底；空槽自动隐藏） |
| `header` | 侧栏顶部自定义内容 |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-sidebar-avatar-color`（派生） | 行首头像着色源缺省值（淡底 + 色环）；item.avatarColor 逐项内联覆盖 | `var(--oas-color-primary)` |
| `--oas-sidebar-badge-bg`（派生） | 徽标背景色 | `var(--oas-color-primary)` |
| `--oas-sidebar-badge-color` | 徽标文字色 | `#fff` |
| `--oas-sidebar-bg`（派生） | 侧栏背景；默认锚定基础 token（主题 / 暗色 / 品牌自动跟随），宿主覆盖即整体换色 | `var(--oas-color-bg-hover)` |
| `--oas-sidebar-collapsed-width` | 折叠图标条宽度 | `64px` |
| `--oas-sidebar-item-hover-bg`（派生） | 项悬停背景（默认 text-primary 6% 混合） | `color-mix(in srgb, var(--oas-color-text-primary) 6%, transparent)` |
| `--oas-sidebar-width` | 展开宽度（`width` 属性优先） | `220px` |

### oas-sidebar-item

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `avatar` | 行首头像图片 URL（装饰性，名称由 label 提供）；优先于 avatar-text / avatar-color | — | — |
| `avatar-color` | 行首头像着色源（任意 CSS 色值）：作为淡底 + 色环；文字恒用主题字色，明暗主题下对比度稳定 | — | — |
| `avatar-text` | 行首头像文字：无图时渲染首字母/缩写圆（着色源为 avatar-color，缺省主色） | — | — |
| `badge` | 徽标计数（纯数字字符串转 number，其余保留 string；对齐 SidebarItem.badge 的 string\|number） | — | — |
| `disabled` | 禁用项（在场即禁用）：渲染为禁用按钮（不可聚焦/不可点）；键盘重排的墙——自身不可移动、不作为交换目标 | — | — |
| `group` | 分组名（连续同组项在组首项前渲染组标题） | — | — |
| `icon` | 前置图标（`@oas-ui/icons` 内置图标名；折叠图标条态显示） | — | — |
| `icon-color` | 前置图标颜色：显式时固定该色（替换内置单色 path 的 currentColor，优先于禁用/激活态默认色）；缺省 currentColor 随态着色 | — | — |
| `value` | 选中值（子元素声明式通道的数据载体字段） | — | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 侧栏菜单项 label 内容（默认插槽文本）；直接子元素 `<oas-sidebar-item>`（及 `<oas-sidebar-divider>`）递归为嵌套 children |

### oas-sidebar-divider

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 分隔线数据载体（无属性，宿主解析为 `{type:"divider"}`） |

- 调用方式：`const el = document.querySelector('oas-sidebar') as OASSidebar; el.openDrawer()`。
- 与受控属性 `drawer-open` 等价：方法即该属性的写入/移除语法糖（`openDrawer` 设置、`closeDrawer` 移除），两者可混用；重复调用幂等。
- 仅移动端（视口窄于 `mobile-breakpoint`）生效；桌面态调用由 update 立即回收，不残留浮层。
- 抽屉开合不派发事件：宿主可观察 `drawer-open` 属性（MutationObserver）或自行维护状态；需要开合双态时按自身状态调用 `openDrawer()` / `closeDrawer()`。

### 部件（part）

`root` / `panel` / `head` / `close` / `nav` / `body` / `foot` / `toggle`（桌面折叠）/ `trigger`（移动触发）/ `mask` / `item`；头尾与主体内容分别通过 `slot="header"`、默认 slot、`slot="footer"` 注入。

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  // 自定义图标走官方正路 registerIcon（一处注册，oas-icon 与 sidebar 同见）
  const ui = await import('@oas-ui/ui')
  ui.registerIcon(
    'oas-rocket',
    '<path d="M8 2.2 C9.5 3 10.6 4.6 10.6 6.9 C10.6 9 9.8 11 9 12.5 H7 C6.2 11 5.4 9 5.4 6.9 C5.4 4.6 6.5 3 8 2.2 Z"/><path d="M8 6.2 V8.6 M6.5 12.5 H9.5 M7 12.5 V14 M9 12.5 V14"/>',
  )
  ui.registerIcon('oas-folder', '<path d="M3 4.5 H6.1 L7.3 6 H13 V11.5 H3 Z"/><path d="M3 6.5 H13"/>')
  ui.registerIcon(
    'oas-heart',
    '<path d="M8 13.5 C7.6 13.1 4.8 10.6 3 8.5 C1.5 6.8 1.2 5.3 2 4.1 C2.8 2.9 4.4 2.7 5.7 3.5 C6.5 4 7.3 5 8 6 C8.7 5 9.5 4 10.3 3.5 C11.6 2.7 13.2 2.9 14 4.1 C14.8 5.3 14.5 6.8 13 8.5 C11.2 10.6 8.4 13.1 8 13.5 Z" stroke="var(--oas-color-danger)"/>',
  )
  // 注册后重设 items 触发重绘：让查表命中自定义图标名（首次渲染时注册未完成会回退文本）
  const customSidebar = document.getElementById('sidebar-custom-icon')
  if (customSidebar) customSidebar.setAttribute('items', customSidebar.getAttribute('items') || '')
  // renderLabel property 通道：返回 Node 承载双行内容（函数不反射 attribute）
  const labelSidebar = document.getElementById('sidebar-render-label')
  if (labelSidebar) {
    const meta = new Map([
      ['home', '3 条未读'],
      ['dashboard', '今日 +12%'],
      ['settings', '偏好与权限'],
    ])
    labelSidebar.renderLabel = (item) => {
      const wrap = document.createElement('span')
      wrap.style.display = 'flex'
      wrap.style.flexDirection = 'column'
      wrap.style.gap = '1px'
      wrap.style.minWidth = '0'
      const title = document.createElement('span')
      title.textContent = item.label
      title.style.fontWeight = '600'
      const hint = document.createElement('span')
      hint.textContent = meta.get(item.value) || ''
      hint.style.fontSize = 'var(--oas-font-size-xs)'
      hint.style.color = 'var(--oas-color-text-secondary-strong)'
      wrap.append(title, hint)
      return wrap
    }
  }
  window.sidebarActionLog = (e) => {
    const tag = document.getElementById('sidebar-action-log')
    if (tag) tag.textContent = `操作：${e.detail.label}（${e.detail.action}）`
  }
  // 分组独立高亮 demo：宿主维护 active-by-group（字符串=单选，数组=同组多选）
  window.sidebarByGroupSelect = (e) => {
    const sidebar = document.getElementById('sidebar-by-group')
    if (!sidebar) return
    const { group, value } = e.detail
    if (!group) return
    let state = {}
    try {
      state = JSON.parse(sidebar.getAttribute('active-by-group') || '{}')
    } catch {
      state = {}
    }
    const cur = state[group]
    state[group] = Array.isArray(cur)
      ? cur.includes(value)
        ? cur.filter((v) => v !== value)
        : [...cur, value]
      : value
    sidebar.setAttribute('active-by-group', JSON.stringify(state))
    const log = document.getElementById('sidebar-by-group-log')
    if (log) {
      log.textContent = Object.entries(state)
        .map(([g, v]) => `${g} ${Array.isArray(v) ? v.join(',') : v}`)
        .join(' · ')
    }
  }
  window.sidebarResizeLog = (e) => {
    const tag = document.getElementById('sidebar-resize-log')
    if (tag) tag.textContent = `当前宽度 ${e.detail.width}px`
  }
  // 键盘重排：组件自行交换菜单序（items 属性回写），宿主只接收事件反馈
  const kbdReorder = document.getElementById('sidebar-kbd-reorder')
  if (kbdReorder) {
    kbdReorder.addEventListener('oas-reorder', (e) => {
      const status = document.getElementById('sidebar-kbd-reorder-status')
      if (status) status.textContent = `已把「${e.detail.key}」从第 ${e.detail.from + 1} 位移到第 ${e.detail.to + 1} 位。`
    })
  }
  window.sidebarDeclAdd = () => {
    const sidebar = document.getElementById('sidebar-decl-dyn')
    if (!sidebar) return
    const n = sidebar.children.length + 1
    const item = document.createElement('oas-sidebar-item')
    item.setAttribute('value', `dyn-${n}`)
    item.textContent = `动态项 ${n}`
    sidebar.appendChild(item)
  }
})
</script>
