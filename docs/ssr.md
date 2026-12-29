# SSR 边界策略

OAS-UI 是 Web Components 组件库，组件在浏览器运行时自定义元素、Shadow DOM 与事件。在 SSR / 静态生成环境下需要遵循以下边界。

## 核心规则

::: danger 不要在服务端渲染期间执行组件库的副作用导入
组件库入口 `@oas-ui/ui` 会调用 `customElements.define` 与 DOM API，在 Node（无 DOM）环境下会抛错（如 `HTMLElement is not defined`）。
:::

## DSD 路线（渐进增强）

组件库的 SSR 走 Declarative Shadow DOM（DSD）路线：服务端输出 `<template shadowrootmode="open">` 的静态结构 + 样式，浏览器 upgrade 自定义元素后由组件接管交互。DSD 已作为正式能力发布。

已落地能力：

- 基类 `OASElement` 已支持复用 declarative shadow root：元素在 upgrade 前已由 `<template shadowrootmode="open">` 挂好 shadow root 时，构造器复用已有 root，不再调用 `attachShadow`（否则会抛 `NotSupportedError` 导致组件报废）。
- `@oas-ui/ssr` 渲染器已落地：Node 环境用 happy-dom 起最小 DOM shim，注册组件类后按入参渲染并把 shadow 快照序列化为 DSD，输出完整宿主 HTML 字符串（见「服务端渲染」）。
- 真水合：upgrade 检测到 DSD 快照指纹时跳过 shadow 重建，只缓存节点并绑定事件 + 增量 update；快照结构不符时回退全量重渲染（正确性优先）。
- 数据组件声明式数据通道：table / tree / select / transfer / toggle-group 的 `columns` / `data` / `options` / `items` 走 JSON attribute 声明式通道（property 赋值单向反射 attribute，非法 JSON 回退空态），SSR 快照可序列化表头与数据行 / 树节点行 / 下拉选项 / 穿梭面板数据 / 按钮组。
- 表单组件批次 1（DSD 白名单化）：input / textarea / checkbox / radio / switch / slider / input-number / rate / auto-complete / combobox / cascader / tree-select / mentions / date-picker / time-picker / calendar / upload / color-picker / toggle-button / toggle-group / pin-input / dynamic-input / dynamic-tags / editable / form / form-item 均拆出 `template()`（纯函数）/ `bind()`（缓存节点 + 绑事件）/ `hydrate()`（校验快照结构 + 接管）三段式，SSR 快照含骨架与已选值；下拉面板默认关闭态、上传列表为空态、textarea autosize 高度为未校正态（水合首帧后 rAF 校正，与 affix 同策略）属预期。
- 反馈组件批次 2（DSD 白名单化）：alert / progress / spin / skeleton / result / backdrop / modal / drawer / popconfirm 均按同一三段式拆分——可见态组件（alert/progress/spin/skeleton/result）快照直出完整视觉；backdrop 以 `open` 直出可见遮罩（默认关闭态会在 update 时自卸载，不纳入快照场景）；modal/drawer 默认关闭态快照为宿主骨架（`display:none`，服务端直出 `visible` 时快照含完整弹层）；popconfirm 快照含触发 slot 与关闭态气泡。命令式组件（message / notification / toast / snackbar / loading-bar / confirm）由命令式 API 动态创建、不在初始 DOM，SSR 无意义，不纳入白名单。
- 数据展示组件批次 3（DSD 白名单化）：card / avatar / avatar-group / image / qrcode / watermark / collapse（+collapse-item）/ descriptions（+descriptions-item）/ timeline（+timeline-item）/ list（+list-item）/ carousel / statistic / countdown / chart / code / equation / log / masonry / comment / marquee / number-animation / gradient-text / aspect-ratio / virtual-list 均按同一三段式拆分——纯展示组件（card/avatar/qrcode/watermark/descriptions/statistic/masonry/comment/gradient-text/aspect-ratio 等）快照直出完整视觉；chart/code/equation 为同步确定性渲染（SVG path / 正则高亮 / LaTeX 子集全部纯计算，非 canvas、无异步），快照含完整图形与高亮；动态组件（carousel/countdown/number-animation/marquee）快照为初始帧/初始值（carousel 按 index 同步 transform 与指示器、countdown 直出完整初始值、number-animation 以 duration=0 直出目标值或默认时长下直出初始值），动画与计时由浏览器 upgrade 后接管；virtual-list 快照为 scrollTop=0 的首屏窗口行 + 上下 padding 占位（窗口由 height/item-height/buffer 纯属性计算，非滚动测量），升级后按同属性重算窗口一致；log 增量同步采纳快照已有行、marquee 克隆组幂等重同步，均不重复追加。
- 导航布局组件批次 4（DSD 白名单化）：tabs（+tab-panel）/ bottom-navigation / pagination / steps / segmented / breadcrumb / anchor / back-top / menu / dropdown / context-menu / menubar / navigation-menu / toolbar / command / tour / hover-card / splitter / flex / page-header / float-button / speed-dial / layout（+header/sider/content/footer 多 tag）/ sidebar / container / grid（+grid-item）均按同一三段式拆分——静态结构组件（tabs/steps/pagination/breadcrumb/segmented/flex/page-header/container/grid/splitter 等）快照直出完整结构；浮层触发类（dropdown/context-menu/hover-card/command/tour/speed-dial）面板默认关闭、快照为触发器骨架（服务端直出 open 时含完整浮层），浏览器 upgrade 后交互展开；可见菜单类（menu/menubar/navigation-menu/toolbar）快照直出菜单结构（子菜单默认收起）；layout 多 tag 组件依赖嵌套递归序列化（见下）。
- 白名单收尾批次 5（DSD 白名单化）：badge / button-group / icon / kbd / label / link / space / visually-hidden 纯展示组件快照直出完整视觉（badge 徽标数字、kbd 键帽拆分、space 宿主内联布局样式均确定性写入）；tooltip / popover 浮层触发类默认关闭、快照为触发器 slot 原样 + 关闭态气泡骨架（content/title 文本同步，定位在触发时计算）；config-provider / app 框架级容器无自身视觉、快照为子树原样 + 容器属性就位（data-theme / size 等），嵌套子组件由嵌套递归序列化覆盖。theme-editor 为开发工具组件（开发期主题编辑面板），SSR 意义低，评估后排除白名单，保持客户端专属。
- 嵌套递归序列化：light DOM 里已 upgrade 且 shadow 内容非空（`shadowRoot.innerHTML` 非空）的子元素（如 `tabs>tab-panel`、`layout>sider/header`、`grid>grid-item`，以及同目录入口顺带注册的子件如 `oas-menu` 下的 `oas-menu-item`）会被递归包成嵌套 `<template shadowrootmode="open">`（含 `data-oas-ssr` 与 `data-oas-ssr-v` 指纹 meta）插到该子元素内容最前，禁 JS 时子组件 shadow 内容同样可见；浏览器 upgrade 时核对 tag 与指纹后调用子类 `hydrate()`，未覆写 `hydrate()` 的组件由基类安全回退全量 `render()`。预装载 `ensureNestedTags` 只主动装载 `WHITELIST` 内的 tag，但装载父组件目录入口会顺带注册同目录的非白名单子件；未注册/未 upgrade 或 shadow 为空的子节点按普通标记 + light DOM 输出，`<template>` 内容不下钻，shadow 内部子元素仅命中 `static ssrNestedShadowTags` 名单才包装嵌套 DSD；light DOM 输出取组件同步后的实时序列化结果（保留 tabs 非激活面板 hidden、collapse open 态等组件对 light DOM 的同步）。
- 测量组件首帧闪动治理：affix / ellipsis / scroll-area 检测到 DSD 快照时把布局写入延迟到首帧后（rAF）——快照 = 未校正态，upgrade 首帧与快照一致无跳动，rAF 后按真实布局校正。
- 框架集成插件：`@oas-ui/nuxt`（Nuxt 3/4 module）与 `@oas-ui/next`（Next.js App Router 集成）已落地——nuxt module 自动配置 Vue `compilerOptions.isCustomElement`（识别 `oas-*`）、注入 `@oas-ui/theme` 全局 CSS、注册 `renderOasToString` SSR helper 自动导入；next 提供 RSC `<OasComponent>` 服务端产 DSD 快照 + `<OasRegistry>` 客户端注册引导（见下「Nuxt（推荐）」/「Next.js（推荐）」）。

白名单组件可直接服务端渲染（DSD 快照）；`oas-sidenav` 为 Light-DOM 增强型独立出口（不走 DSD 渲染器，用组件包纯渲染出口直出，见下「不 SSR 定态口径」的 enhancement 条目）。其余组件均为有意排除（命令式 API、开发工具、客户端专属能力等 C 类定态），按客户端专属方式接入（见下「白名单与边界」与「不 SSR 定态口径」），不是未完成项。

### Vue（Nuxt / Vite SSR）

使用动态导入并在客户端挂载后执行：

```ts
// 只在客户端加载
onMounted(async () => {
  const { OASMessage } = await import('@oas-ui/ui')
  OASMessage?.success?.('已加载')
})
```

```html
<ClientOnly>
  <oas-table :columns="…"></oas-table>
</ClientOnly>
```

### React（Next.js）

只在客户端渲染组件：

```tsx
'use client'
import { useEffect, useState } from 'react'
```

或在 `next/dynamic` 中禁用 SSR：

```tsx
const Table = dynamic(() => import('./TablePage'), { ssr: false })
```

### 原生 / 其他框架

服务端只输出静态占位，脚本资源由浏览器执行注册。

## 服务端渲染

`@oas-ui/ssr` 包提供渲染器 `renderToString(tag, attrs, slotHTML, { locale })`：在 Node 服务端把白名单组件渲染为「宿主标签 + `<template shadowrootmode="open">` 快照」的完整 HTML 字符串。浏览器拿到该字符串后无需 JS 即可呈现结构与样式；随后加载组件库脚本完成 upgrade，由组件接管交互。

> 注意：SSR 快照的 shadow 内联样式引用 `--oas-*` 主题 token（token 定义在 `@oas-ui/theme` 的 `:root`）。页面必须照常引入 `@oas-ui/theme`，否则快照中的组件没有颜色（token 解析失败回落到透明）。

```ts
import { renderToString } from '@oas-ui/ssr'

const html = await renderToString('oas-button', { type: 'primary', size: 'large' }, '提交', {
  locale: 'zh-CN',
})
// '<oas-button type="primary" size="large"><template shadowrootmode="open">…</template>提交</oas-button>'
```

**为什么 async**：组件类求值依赖全局 DOM shim（`class extends HTMLElement` 需要 `HTMLElement` / `customElements` 已就位），静态 import 会提前求值、无法保证「先装 shim 再装载组件」的顺序，故首次调用时动态装载组件模块（shim 先就位）；模块加载后缓存，后续调用开销仅为渲染本身。

**快照版本与缓存键**：`@oas-ui/ssr` 导出只读常量 `SSR_SNAPSHOT_VERSION`（当前 `'1'`，与 `@oas-ui/core` 的水合版本闸门严格相等、与快照内嵌 `data-oas-ssr-v` 一致，读取不安装 DOM shim、裸 Node 安全），宿主构造缓存键时应直接引用该导出、避免硬编码字面量。两层键契约：进程内缓存键含 `SSR_SNAPSHOT_VERSION` 即可（重启自然失效）；跨部署持久缓存（Redis / CDN / KV）还须以应用构建 ID（如 `process.env.BUILD_ID`）或 `@oas-ui/ui` 版本作前缀——即宿主缓存包装函数的 `cacheNamespace` 参数（见 `@oas-ui/ssr` README 配方第 5 参，`renderToString` 本身无此选项）——组件 patch/minor 升级不改变快照格式版本，但可能改变模板、样式、文案或 light DOM 同步输出，命名空间隔离防止跨部署命中陈旧 HTML。缓存键不含隐性全局态：i18n 文案覆盖（`registerDefaultMessages()` / 同名 `registerLocale()`）、动态图标注册（`registerIcon` / `registerIconAlias` / `registerIconLibrary`）、进程默认 ICU locale 与 `TZ` 环境变量变更均会改变输出，持久缓存须将这些 revision bump 进 `cacheNamespace`。完整 `cachedRenderToString` 配方见 `@oas-ui/ssr` README「性能与宿主侧缓存」。另注意信任边界：`slotHTML` 为未净化原始 HTML（按原始标记解析），调用方负责内容可信或先自行净化；`attrs` 键须为可信属性名。

> 注意：DSD 模板由浏览器 **HTML 解析器**附加 shadow root，`innerHTML` 等运行时字符串注入不会触发附加。产出字符串应经由 SSR 输出流（服务端渲染的 HTML 响应）送达浏览器。
>
> 全局作用域声明：渲染器以**计数作用域**方式使用 happy-dom——`renderToString` 进入时在 `globalThis` 提供渲染所需的 DOM 全局（组件类求值与注册的必需环境），渲染结束（含全部在途并发渲染落定）即按原描述符恢复本次安装项，**不留进程级残留**。分两种模式：① **自建模式**（裸 Node，`window` / `document` / `customElements` / `HTMLElement` 四个 DOM 关键全局全部缺失）：安装全部 18 项全局（含同域 `Event` / `CustomEvent` / `EventTarget` / `navigator`）；② **收养模式**（上述四个 DOM 关键全局任一已存在）：不替换宿主已存在的全局与自定义元素注册表，只补装缺失项（一律取自宿主同一 Window，绝不混装），以 `window.__OAS_SSR__` 临时标记并在渲染结束还原。若环境无法提供有效的 `document` / `customElements` 目标，渲染器明确抛错而不混入自建 Window。若你的 Node 进程另有全局 DOM 方案，在途渲染窗口内（全局暂为 shim 域）仍可能互相探测——并发混跑场景见下方 worker 隔离结论。
>
> **locale 参数**：`RenderLocale` 为内置语言名子集 `zh-CN` / `zh-Hant` / `en` / `ja` / `ko` / `de` / `fr` / `es` / `pt`（指向 `pt-BR` 的兼容别名） / `pt-BR` / `ru` / `ar` / `hi` / `th` / `uk` / `he` / `fa`（`ar` / `he` / `fa` 为 RTL），并接受 BCP 47 别名（`zh-TW` → `zh-Hant`、`en_US` → `en`、`zh-Hans` → `zh-CN`）。渲染器按需装载对应语言包并注册到 i18n registry，宿主无需手工 `registerLocale`。`locale` 的类型是 `RenderLocale | (string & {})`：内置名保留字面量补全，自定义 locale 名可直接传入、无需 `as` 断言。**自定义语言包建议在首次 `renderToString` 之后再 `registerLocale()`**，再按名传入——先渲染一次即完成 shim 安装与 registry 装载，宿主无需自管装载顺序。`@oas-ui/i18n` 主入口本身裸 Node 安全（仅依赖翻译器核心，可直接 import 与 `registerLocale()`）；需要 DOM 环境（`class extends HTMLElement`，裸 Node 下求值会抛 `HTMLElement is not defined`）的是 `@oas-ui/core` / `@oas-ui/ui` 主入口与组件模块。**未注册的 locale 会 `devWarn` 一次并回退内置 `en`**（不静默借用可能变化的全局 locale）；`devWarn` 在 `NODE_ENV === 'production'` 时静默，回退行为不变。
>
> **locale 请求局部化**：显式 `locale` 只影响本次调用及嵌套子树——渲染器在共享 DOM 内创建本次调用独立的临时 `<oas-config-provider locale>`，目标元素挂其下同步渲染（输出不含 provider 包装），返回前清理两者；不改全局 locale、渲染段不触发 locale/translator 广播（i18n registry 一次性装载副作用除外）。未传 `locale` 保持旧行为：沿用调用时全局 locale（全局 `setLocale()` 语义不变）。并发请求（同一轮 `Promise.all` 里混合多语言、冷加载与热渲染）各自独立，无交错窗口，无需在服务端做任何加锁。

### Nuxt（推荐：`@oas-ui/nuxt` 插件）

安装并注册 module 完成的是「接线」，不等于开箱即用的 DSD——能拿到多少 SSR 收益取决于页面接法（见下方接法表）：

```bash
pnpm add @oas-ui/nuxt @oas-ui/ssr @oas-ui/theme
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@oas-ui/nuxt'],
})
```

插件自动完成四件事：

- **Vue isCustomElement**：`vite:extendConfig` 钩子把 `oas-*` 前缀注册进 `compilerOptions.isCustomElement`（与既有配置合并，支持函数 / RegExp / 布尔），Vue 不再把 `oas-*` 当组件解析、不再告警
- **theme CSS 注入**：`@oas-ui/theme` 自动追加到 `nuxt.options.css`（DSD 快照引用的 `--oas-*` token 全局可用）；可用 `oasUi: { theme: false }` 关闭或传自定义 CSS 入口替换
- **SSR helper 自动导入（server-only）**：`renderOasToString` / `useOasRender` 自动导入（来自 `@oas-ui/nuxt/ssr`，经 `addServerImports` 注入），`server/api` 与 Nitro 路由可直接调用；**Vue server components 不在自动导入覆盖范围**（那里调用会报未定义），需显式 `import { renderOasToString } from '@oas-ui/nuxt/ssr'`
- **客户端组件注册**：内置 `.client` 插件在应用挂载前 `import('@oas-ui/ui')` 完成全量注册——模板直写 `<oas-*>` 即可 upgrade（对齐 `@oas-ui/next` 的注册时机）

```ts
// server/api/ssr-demo.ts（renderOasToString 已自动导入，无需 import）
export default defineEventHandler(async () => {
  const button = await renderOasToString('oas-button', { type: 'primary' }, '提交')
  const empty = await renderOasToString('oas-empty', { description: '暂无数据' }, '', {
    locale: 'zh-CN',
  })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

页面侧把该 HTML 合入服务端渲染输出流，浏览器解析即呈现结构；客户端 upgrade 按上文「客户端专属」方式接入（页面 `onMounted` 后动态 import 组件库入口）。

#### Nuxt 接法对照（决定 DSD 收益）

| 接法 | 做法 | DSD 收益 |
| --- | --- | --- |
| 一 | 模板直写 `<oas-*>` | 无——纯 CSR upgrade（绝大多数页面用这个） |
| 二 | Nitro 路由原样输出 HTML（不经过 Vue 水合） | **完整**——解析期命中 `shadowrootmode`，客户端注册后真水合、不重建 shadow |
| 三 | `v-html` + `renderOasToString` | 不可行——与 Vue 水合冲突，残留惰性 `<template shadowrootmode>` 并告警 |
| 四 | `useAsyncData` + payload | 可行但只剩 CSR 结局（SSR 收益为零） |

接法二必须做 **worker 隔离**：`renderOasToString` 首次调用把 happy-dom 的 `window`/`document`/`HTMLElement` 装到 `globalThis`，与该进程上的 Vue 渲染同进程会互相污染（实测 DSD 请求之后 `/vue` 500）。完整路径与踩坑见文档站 `guide/ssr`；仓库 `packages/ssr/fixtures/nuxt` 是接法二的完整参照。

### Nuxt（手写接入，底层说明）

```ts
// server/api/ssr-demo.ts
import { renderToString } from '@oas-ui/ssr'

export default defineEventHandler(async () => {
  const button = await renderToString('oas-button', { type: 'primary' }, '提交')
  const empty = await renderToString('oas-empty', { description: '暂无数据' })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

页面侧把该 HTML 合入服务端渲染输出流，浏览器解析即呈现结构，随后加载组件库脚本接管交互。

列表场景循环调用即可（模块缓存使后续调用开销仅为渲染本身）：

```ts
const items = await Promise.all(
  rows.map((row) =>
    renderToString('oas-tag', { type: row.status }, row.label, { locale: 'zh-CN' }),
  ),
)
return `<div class="tags">${items.join('')}</div>`
```

### Next.js（推荐：`@oas-ui/next` 插件）

```bash
pnpm add @oas-ui/next @oas-ui/ssr @oas-ui/ui
```

RSC 服务端组件 `<OasComponent>`（`@oas-ui/next/server`）在服务端调 `renderToString` 产 DSD 快照，经 `dangerouslySetInnerHTML` 进 SSR 输出流：

```tsx
// app/ssr-demo/page.tsx（Server Component）
import { OasComponent } from '@oas-ui/next/server'

export default function SsrDemoPage() {
  return (
    <section>
      <OasComponent tag="oas-button" attrs={{ type: 'primary' }}>
        提交
      </OasComponent>
      <OasComponent tag="oas-divider" attrs={{ 'content-position': 'left' }}>
        分割线
      </OasComponent>
    </section>
  )
}
```

客户端注册引导：`<OasRegistry>`（`"use client"`，模块求值期浏览器守卫动态导入 `@oas-ui/ui` 完成全局注册，SSR 预渲染安全——见下方 tip）——整个应用的 `oas-*` 元素 upgrade 后由组件接管交互：

```tsx
// app/layout.tsx
import { OasRegistry } from '@oas-ui/next'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <OasRegistry>
      <html lang="zh-CN">
        <body>{children}</body>
      </html>
    </OasRegistry>
  )
}
```

低层能力：`renderOas(tag, attrs, slotHTML, opts)`（`@oas-ui/next`）为 `renderToString` 的纯逻辑包装（attrs 值支持 `string | number | boolean` 自动序列化）；`OasComponent` 的 `slotHTML` prop 直接传原始 HTML（children 为字符串或 ReactNode 时自动序列化）。

::: tip Next 16：`OasRegistry` 已做 SSR 预渲染安全（浏览器守卫动态导入）
`OasRegistry` 虽标注 `"use client"`，但 Next 16 App Router 在首次请求/预渲染时仍会在服务端求值 Client Component 模块。适配器已改为模块求值期的**浏览器守卫动态导入**（`if (typeof window !== 'undefined') void import('@oas-ui/ui')`）：服务端没有 DOM，守卫跳过、组件库入口不求值（不再抛 `HTMLElement is not defined`）；客户端仍在模块求值时注册（早于水合，不延后到 `useEffect`）。根 layout 直接 `<OasRegistry>{children}</OasRegistry>` 即可。

若页面使用 en / ar 等非默认语言，语言包用**静态 import 同步注册**（模块求值期同步执行；`@oas-ui/ui` 的动态导入解析至少晚一个 microtask，同一客户端模块图内注册先于组件 upgrade——ui 产物体积远大于 boot 代码，实践上跨 chunk 也稳定如此，但这属打包行为而非语言保证，fixture 以 `customElements.whenDefined` 后再标记就绪兜底；不要把语言包放进 `useEffect` 动态 import 与组件库竞速，见 `packages/ssr/fixtures/next/app/oas-client-boot.tsx`）。
:::

> 注意：`dangerouslySetInnerHTML` 的 DSD 模板只在浏览器 **HTML 解析器**处理时附加 shadow root——初始 SSR 由服务端输出流解析生效；客户端软导航（RSC flight 重建）走 `innerHTML` 注入不会附加 DSD，此时组件已在客户端注册（OasRegistry / `OasClientBoot`），由自定义元素自渲染接管，属渐进增强模型。

### Next.js（手写接入，底层说明）

```tsx
// app/ssr-demo/page.tsx
import { renderToString } from '@oas-ui/ssr'

export default async function SsrDemoPage() {
  const button = await renderToString('oas-button', { type: 'primary' }, '提交')
  const divider = await renderToString('oas-divider', { 'content-position': 'left' }, '分割线')
  return (
    <section
      dangerouslySetInnerHTML={{ __html: `<div class="ssr-demo">${button}${divider}</div>` }}
    />
  )
}
```

RSC 在服务端完成渲染，`dangerouslySetInnerHTML` 的字面量进入 SSR 输出流，由浏览器解析器附加 DSD。

### 白名单与边界

- 白名单（纯展示组件 + 声明式数据组件 + 测量组件闪动治理试点 + 表单组件批次 1 + 反馈组件批次 2 + 数据展示组件批次 3 + 导航布局组件批次 4 + 白名单收尾批次 5 + 导航组件追加（app-bar / stepper）+ oas-kanban（data 族看板）+ 白名单收口九件（conversation / form / feedback / data / navigation 剩余 standalone）+ 数据地图（oas-map）+ commerce 12 件与布局占位 2 件 + 交易/表单/工具收口 12 件 + 条件 B 类收口 2 件，共 207 tag——本段计数与 tag 清单由 `pnpm ssr:check` 校验，改 `WHITELIST` 未同步此处即红灯）：`oas-button`、`oas-tag`、`oas-tag-group`、`oas-compact`、`oas-empty`、`oas-divider`、`oas-text`、`oas-title`、`oas-paragraph`、`oas-table`、`oas-kanban`、`oas-affix`、`oas-ellipsis`、`oas-scroll-area`、`oas-tree`、`oas-select`、`oas-input`、`oas-textarea`、`oas-checkbox`、`oas-checkbox-group`、`oas-radio`、`oas-radio-group`、`oas-switch`、`oas-slider`、`oas-input-number`、`oas-rate`、`oas-auto-complete`、`oas-combobox`、`oas-cascader`、`oas-tree-select`、`oas-mentions`、`oas-date-picker`、`oas-time-picker`、`oas-calendar`、`oas-upload`、`oas-transfer`、`oas-color-picker`、`oas-toggle-button`、`oas-toggle-group`、`oas-pin-input`、`oas-dynamic-input`、`oas-dynamic-tags`、`oas-editable`、`oas-form`、`oas-form-item`、`oas-form-list`、`oas-array-table`、`oas-alert`、`oas-progress`、`oas-spin`、`oas-skeleton`、`oas-skeleton-item`、`oas-result`、`oas-backdrop`、`oas-modal`、`oas-drawer`、`oas-popconfirm`、`oas-card`、`oas-avatar`、`oas-avatar-group`、`oas-image`、`oas-qrcode`、`oas-watermark`、`oas-collapse`、`oas-collapse-item`、`oas-collapsible`、`oas-descriptions`、`oas-descriptions-item`、`oas-timeline`、`oas-timeline-item`、`oas-list`、`oas-list-item`、`oas-carousel`、`oas-statistic`、`oas-countdown`、`oas-relative-time`、`oas-chart`、`oas-code`、`oas-equation`、`oas-log`、`oas-masonry`、`oas-comment`、`oas-marquee`、`oas-number-animation`、`oas-gradient-text`、`oas-aspect-ratio`、`oas-virtual-list`、`oas-json-viewer`、`oas-diff-viewer`、`oas-tabs`、`oas-tab-panel`、`oas-bottom-navigation`、`oas-pagination`、`oas-steps`、`oas-segmented`、`oas-breadcrumb`、`oas-anchor`、`oas-back-top`、`oas-menu`、`oas-dropdown`、`oas-context-menu`、`oas-menubar`、`oas-navigation-menu`、`oas-toolbar`、`oas-scope-bar`、`oas-command`、`oas-tour`、`oas-hover-card`、`oas-splitter`、`oas-flex`、`oas-page-header`、`oas-float-button`、`oas-speed-dial`、`oas-layout`、`oas-header`、`oas-sider`、`oas-content`、`oas-footer`、`oas-sidebar`、`oas-container`、`oas-grid`、`oas-grid-item`、`oas-badge`、`oas-button-group`、`oas-icon`、`oas-kbd`、`oas-label`、`oas-link`、`oas-space`、`oas-visually-hidden`、`oas-tooltip`、`oas-popover`、`oas-config-provider`、`oas-app`、`oas-app-bar`、`oas-stepper`、`oas-stepper-panel`、`oas-highlight`、`oas-scheduler`、`oas-gantt`、`oas-barcode`、`oas-resource`、`oas-knob`、`oas-questionnaire`、`oas-bubble`、`oas-attachment`、`oas-attachment-group`、`oas-citation`、`oas-message-scroller`、`oas-marker`、`oas-message-row`、`oas-prompt-input`、`oas-titlebar`、`oas-traffic-lights`、`oas-statusbar`、`oas-statusbar-item`、`oas-inspector`、`oas-inspector-tabs`、`oas-inspector-section`、`oas-inspector-row`、`oas-action-bar`、`oas-action-bar-button`、`oas-action-bar-well`、`oas-statistic-well`、`oas-task-progress-well`、`oas-transport-well`、`oas-music-well`、`oas-message-actions`、`oas-tool-call`、`oas-swatch`、`oas-picker`、`oas-pull-refresh`、`oas-notice-bar`、`oas-image-group`、`oas-swipe-cell`、`oas-index-bar`、`oas-floating-panel`、`oas-schema-form`、`oas-map`、`oas-price`、`oas-submit-bar`、`oas-product-card`、`oas-member-card`、`oas-safe-area`、`oas-status-bar`、`oas-cart`、`oas-goods-list`、`oas-order-list`、`oas-order-card`、`oas-category`、`oas-ecard`、`oas-logistics`、`oas-goods-action`、`oas-coupon`、`oas-sku`、`oas-filter`、`oas-address`、`oas-invoice`、`oas-time-select`、`oas-matrix`、`oas-rank`、`oas-chips-input`、`oas-code-button`、`oas-search-bar`、`oas-rolling-text`、`oas-number-keyboard`、`oas-page-loading`。
- 非白名单调用直接抛错，不会静默降级。
- 命令式组件（message / notification / toast / snackbar / loading-bar / confirm）由命令式 API 动态创建（`document.createElement` + 挂到浮动层），初始 DOM 中不存在实例，SSR 无意义——不纳入白名单，保持客户端专属；confirm 复用 `oas-modal` tag（已白名单），但 `confirm()` 调用本身仍是客户端行为。
- `oas-theme-editor`（开发工具组件，开发期主题编辑面板）SSR 意义低，不纳入白名单，保持客户端专属。
- **未纳入的其它组件**：① 子件类（如 `oas-menu-item` / `oas-dropdown-group` / `oas-toolbar-toggle` 等）由父组件承载渲染，无需单独登记——嵌套序列化的真实规则是「shadow 非空即包装」而非按白名单判定：父组件**目录入口**装载时会顺带 `define` 同目录子件（如装载 `oas-menu` 即注册 `oas-menu-item`），`serializeLightDom` 对 `shadowRoot` 非空的嵌套子元素一并输出嵌套 DSD 模板（未覆写 `hydrate()` 的子件升级后回退全量重渲染，安全）；未注册或 shadow 为空的子节点按普通标记 + light DOM 原样输出，`<template>` 内容不下钻。`oas-swatch-group` 为 swatch 组选择语义容器，仍登记为子件（不单列白名单）；② 宿主受控浮层 `oas-bottom-sheet`（服务端直出展开态无意义）保持客户端专属；③ 其余 standalone 组件已全部收口（含 `oas-index-bar` / `oas-picker` / `oas-pull-refresh` / `oas-notice-bar` / `oas-swipe-cell` / `oas-swatch` / `oas-image-group` / `oas-message-actions` / `oas-tool-call`）；`oas-scanner`（getUserMedia 相机）与 `oas-signature`（canvas 笔迹）为客户端专属能力，已登记进「有意不 SSR」NOT_SSR 清单（`packages/ssr/src/not-ssr.ts`），不属于白名单。覆盖对账由 `packages/ssr/src/whitelist-coverage.test.ts` 守卫：新增组件若既不在白名单、又未登记到「有意不 SSR」清单即红灯，强制决策。
- **不 SSR 定态口径**（长尾审计 + sidenav 增强型新增，原 A 类候选 26 项分两批、B 类候选 2 项再一批全部转正后剩余 51 项，结论写在 `not-ssr.ts` 各条目 `note`）：51 项 = **A 可转正 0 / B 条件可转正 0（A、B 均已全部转入白名单）/ C 真不能 SSR 或无 SSR 语义 50 / enhancement 独立形态 1**。
  - **C 类（50）**：subcomponent 31 项（父件白名单化后由嵌套递归序列化覆盖，无独立快照语义）、imperative 5 项（命令式 API 动态创建、初始 DOM 无实例）、dev-tool 1 项、client-only 10 项（canvas / getUserMedia / 元素几何 / localStorage / navigator 本质依赖，逐项 note 写明）+ 3 个带不可序列化 property 的组件（`oas-map-drill` 的 `loadLevel` 函数字柄、`oas-map-points` 的 `map` 元素引用、`oas-password-strength` 的 `for` 元素引用 + `scoreFn` 函数字柄）。
  - **A 类（0，已全部转正）**：原 A 类 26 项已全部核查并进入 `WHITELIST`，`NOT_SSR` 中不再有「仅缺登记翻转即可 SSR」的条目。最后一批 12 件（`coupon` / `sku` / `filter` / `address` / `invoice` / `time-select` / `matrix` / `rank` / `chips-input` / `code-button` / `search-bar` / `rolling-text`）按各自承诺边界落地，语义见下方对应条目。
  - **B 类（0，已全部转正）**：原 B 类 2 项已按既定语义落地并进入 `WHITELIST`——`number-keyboard`（SSR 渲染段跳过洗牌自然序、客户端升级后正常洗牌）与 `page-loading`（SSR 段按 `portal="off"` 语义原位直出 open 骨架、客户端可正常建 portal 会话），语义见下方对应条目。
  - **enhancement 独立形态（1）**：`oas-sidenav`——Light-DOM 增强型站点导航链接树（直接 `extends HTMLElement`，无 shadow，DSD 快照渲染器不适用）：服务端用 `@oas-ui/ui/navigation/sidenav/render` 的 `renderSidenavHtml` + `renderSidenavStyleTag` 直出导航子树与样式（无 JS 链接全部可见可点），浏览器加载组件后原位接管已有 DOM（节点身份不变）。它并非「不能 SSR」（SSR 语义由组件包渲染出口直接兑现），仅因不走 DSD 快照渲染器而登记于「有意不 SSR」清单。
  - 逐项路线与证据（组件文件与阻塞面行号）见各条目 `note`；本节只做口径汇总，转正时以 `note` 为准更新本段计数。
- `oas-table` / `oas-tree` / `oas-select` / `oas-transfer` / `oas-toggle-group` 的 `columns` / `data` / `options` / `items` 走 JSON attribute 声明式通道（property 赋值单向反射，非法 JSON 回退空态），SSR 快照含表头与数据行 / 树节点行 / 下拉选项 / 穿梭面板数据 / 按钮组。
- `oas-map` 的 `geojson` / `values` / `insets` 走同一 JSON attribute 声明式通道（property 赋值单向反射、保留原引用语义；非法 JSON 容错回空态 / 无数据），SSR 快照直出分区 path / 数值 title / bins 图例与插图小窗；投影 / 色阶 / 图例全部同步确定性渲染，SSR 段不挂 ResizeObserver（快照为默认 520 渲染帧，升级后按真实容器宽校正）、`oas-map-render` 事件 SSR 段无监听者；快照属性契约不被渲染期内部属性污染（`data-key` / `data-inset` 只存在于 shadow 内部）。`oas-map-drill`（`loadLevel` 函数字柄不可序列化）与 `oas-map-points`（`map` 为元素引用属性，SSR 快照无绑定对象；SSR 形态为空层，水合后随 `oas-map-render` 重定位）维持 NOT_SSR 登记，已定态为 C 类（不可序列化引用，历史枚举名 `pending`）。
- commerce 与布局占位批次 14 件（commerce 的 `price` / `submit-bar` / `product-card` / `member-card` / `cart` / `goods-list` / `order-list` / `order-card` / `category` / `ecard` / `logistics` / `goods-action` 与 layout 的 `safe-area` / `status-bar`）：数据走纯 attribute 或 JSON attribute 声明式通道（property 赋值回写 attribute），14 件全部补齐 `hydrate()` 真水合（复用 shadow root 与外层骨架、消费指纹 meta，不重建 shadow）。内嵌 `oas-price` 的五件（`submit-bar` / `product-card` / `cart` / `goods-list` / `order-card`）由组件声明 `ssrNestedShadowTags`，渲染器把 shadow 内的 `oas-price` 一并序列化为带自身指纹的嵌套 `<template shadowrootmode="open">`（原生解析期 DSD 与 polyfill 均可递归挂载）——无 JS 时合计 / 单价 / 划线价文本即可见，升级后内嵌价格也不会从空高度物化导致宿主高度跳变。`cart` / `ecard` 的原生 checkbox / radio / number input 同步写 `checked` / `value` 属性，无 JS 快照即呈选中与数量初值；`ecard` 的互斥 radio `name` 源自实例自增计数，按 `isSsrRuntime()` 闸门不写进 SSR 快照（保证同属性两次渲染逐字节一致），upgrade 后 `update()` 补写同组 `name` 恢复原生互斥（无 JS 时不依赖原生 name 互斥，语义同 `oas-radio-group` / `oas-segmented`）。注意事项：① 含价格的组件未显式传 `locale` 时按 `<html lang>` 解析币种格式，跨端快照需一致时建议显式传 `locale`；② `goods-list` 的 `columns` 为 `auto` / 缺省时按容器宽自适应列数（SSR 端 `clientWidth=0` 回退 2 列、全 0 高度按轮转分列，升级后按真实容器宽与卡片高度分配，ResizeObserver 跨断点重排）——需升级前后列数与分列严格不变时请固定数值 `columns` 并将容器宽锁在对应断点内（且卡片等高）；③ `logistics` 的 `steps.time` 若需生成 `<time datetime>` 且跨时区一致，建议传带时区偏移的 ISO 时间串；④ `order-list` 的订单卡走默认插槽（留在 light DOM），可配合已白名单的 `oas-order-card` 经嵌套递归序列化直出。
- 交易/表单/工具收口 12 件（原 A 类最后一批，`not-ssr.ts` 的 A 类候选至此清零）：全部具备 `hydrate()` 真水合（`chips-input` 复用既有覆写）并走确定性同步渲染，两次 `renderToString` 逐字节一致。各件承诺边界：**① 关闭态 / 内嵌形态直出承诺**：`coupon`（`list` 选择弹层）只承诺关闭态——快照直出触发按钮（隐藏的弹层面板骨架保持 `hidden`、不挂外点或 Esc 全局监听、不搬移 portal），open 态直出不承诺；列表选中集是交互内存态、无 attribute 预选中通道（`selected` 属性仅用于卡片标记、不驱动列表选中），快照不会有已选回显；卡片模式 `amount` 直出券面同样支持。`filter` 只承诺关闭态——快照直出触发 / 排序栏与隐藏的弹层面板骨架（`hidden`），已选徽标 / chips 回显是交互内存态，不在 SSR 直出承诺内（B 类 portal 弹层 open 直出语义仍不在白名单承诺内）。`sku` 只承诺显式 `layout="embedded"` 内嵌规格面板直出（规格选项、缺货态、数量与内嵌 `oas-price` 经 `ssrNestedShadowTags` 输出嵌套 DSD 价格），`layout="popup"` 底部弹层形态面板会搬进非白名单的 `oas-bottom-sheet` 承载件，不在 SSR 直出承诺内（跨端一致请显式写 `layout="embedded"`）。缺省未写 `layout` 时组件按视口宽度自动选择形态（≤480px 窄屏切 `popup`、宽屏 `embedded`）：SSR 快照按服务端宽屏环境直出 `embedded`，窄屏客户端 upgrade 后按窄屏视口自动切 `popup` 并把面板搬进 `bottom-sheet` 属预期行为（需禁 JS 到升级全程形态固定时请显式写 `layout`）。**② 日期与动画快照**：`time-select` 显式传 `start-date="YYYY-MM-DD"` 时按该固定锚点直出日期列与时段网格；未传 `start-date` 时缺省取渲染端本地当天日期（同 `relative-time` 服务端时钟先例：SSR 快照按服务端本地日期直出，upgrade 后按客户端本地日期重算——跨时区或跨零点访问可能使日期列与「今天/明天」标签重算，要求跨端严格一致请显式传 `start-date`）；`rolling-text` 快照为落目标档位的静止数字帧（`sr-only` 读屏文本完整），翻滚过渡动画不在 SSR 承诺内、升级后由后续 `value` 变化或 `start()` 接管。**③ 表单初值与确定性 id**：`address` / `invoice` 去掉 shadow 内自增 `uid`（其 id/for/describedby/radio name 只在各自 shadow root 内解析、实例间天然隔离，改为组件固定前缀使多实例 SSR 逐字节一致）；原生控件初值由共享助手（`shared/native-state.ts`）在组件 `update()` 内同步写 `value` / `checked` / `<option selected>` / `<textarea>` 文本内容属性（`address` / `invoice` / `matrix` / `sku` 复用同一实现，`search-bar` 同步 `defaultValue`），使无 JS 快照与 upgrade 后 DOM 的属性一致、初值直接可见；`invoice` 分段钮事件在 `bind()` 内于 `.segmented` 容器做 click/keydown 委托（`onCleanup` 清理），`syncTypeButtons` 签名不含 `type`、切类型仅同步 `aria-checked`/`tabIndex` 不重建按钮，故水合保持纯「校验 + bind」无需清签名 hack；`matrix` roving tabindex 按行值单遍计算（重建后一次 `update` 即收敛到选中列，避免 SSR 与水合后 tabindex 漂移）；`code-button` 快照恒为初始未冷却态（SSR 段不启计时器，点击/计时由客户端接管）；`chips-input` 的 chip 列表由 `value` JSON 属性直出；`search-bar` 快照为聚焦前关闭面板态（`input` 直出 `value` 初值，`history` / `hot` / `suggestions` 历史词走插槽声明式通道保留在宿主 light DOM、聚焦后投影）。
- 条件 B 类收口 2 件（`number-keyboard` / `page-loading`，`not-ssr.ts` 的 B 类候选至此清零、`NOT_SSR` 由 53 降至 51 项 = C 50 + enhancement 1）：两件均补最小 `hydrate()` 真水合（复用 shadow 骨架、消费指纹 meta，不重建 shadow）。**① `number-keyboard`（方案甲）**：`random` 开态下 SSR 渲染段按 `isSsrRuntime()` 闸门跳过 `Math.random` 洗牌直出 `1–9–0` 自然序（照 `oas-ecard` 的 `isSsrRuntime` 先例），快照多次 `renderToString` 逐字节一致；安全洗牌语义 = 每次客户端挂载真随机、SSR 不参与——浏览器 upgrade 后由 `update()` 正常洗牌重排（交互时才打开键盘，瞬时重排无感知），洗牌只替换 `.kb` 内按键节点、外层 `.kb` 骨架同一节点保持真水合；非 `random` 时前后键序均自然序零漂移。**② `page-loading`（方案甲）**：SSR 段按 `portal="off"` 语义原位直出 open 态——`mountOverlayPortal` 已有 `isSsrRuntime()` 拒挂守卫直接返回 `null`，故服务端即使不传 `portal`（默认 `on`）也不会尝试把面板搬入 portal，open 快照原位含 `.mask` / `.panel` 骨架与文案、骨架行、进度条（已实测无需改 portal 逻辑），支持 `spinner` / `skeleton` / `progress` 三形态，关闭态 `aria-busy="false"`；upgrade 后客户端可正常建 portal 会话（默认 `portal="on"` 时 `.mask` 移入 `body` 级 `data-oas-page-loading-portal` 宿主，fixed 定位视口坐标不变、无视觉跳变，`close()` 或断连即拆会话回收无孤儿宿主）。混合 DSD 页内嵌 fixture 用显式 `portal="off"`（透明遮罩变量 + 指针关闭，同 `backdrop` 混合页先例）避免全屏遮罩干扰同页其他组件，默认 `portal` 的客户端建会话与断连回收由专项动态实例断言覆盖。
- 表单组件批次 1：下拉面板类组件（auto-complete / combobox / cascader / tree-select / mentions / date-picker / time-picker / color-picker）快照为关闭态（面板骨架不含弹出内容，浏览器 upgrade 后交互展开）；upload 快照为空态列表；textarea autosize 高度为未校正态（水合首帧后 rAF 校正）。
- 导航布局组件批次 4：浮层触发类（dropdown / context-menu / hover-card / command / tour / speed-dial）面板默认关闭、快照为触发器骨架（服务端直出 open 时含完整浮层）；menu / menubar / navigation-menu / toolbar 为可见菜单结构（子菜单默认收起）；layout 多 tag 组件（layout + header/sider/content/footer）走嵌套递归序列化，子组件 shadow 内容禁 JS 可见。
- 白名单收尾批次 5：badge / button-group / icon / kbd / label / link / space / visually-hidden 纯展示组件快照直出完整视觉（badge 徽标数字、kbd 键帽拆分、space 宿主内联布局样式确定性写入）；tooltip / popover 浮层触发类默认关闭、快照为触发器 slot 原样 + 关闭态气泡骨架（content/title 文本同步，定位在触发时计算）；config-provider / app 框架级容器快照为子树原样 + 容器属性就位，嵌套子组件由嵌套递归序列化覆盖。
- 白名单收口九件：conversation `message-actions` / `tool-call` 直出按钮与工具卡片（open 直出展开态）；form `swatch` 直出色块（宿主 data-size/data-shape/data-selected 就位）、`picker` 由 `value` 属性决定列选中与初始滚动位（不依赖测量；无 JS 时列仍可原生滚动，但选中换算/回写不生效，快照只呈现初始选中位）；feedback `pull-refresh` 初始位移 0/idle、`notice-bar` 单条 items 或插槽内容直出（多条自动轮播时内容区 `aria-live="off"`，单条/reduced-motion 为 `polite`；SSR 段无法感知 `prefers-reduced-motion`，多条 items 快照恒为 `off`，升级后按真实偏好收敛；`scrollable` 模式 SSR 段不物化内嵌 `<oas-marquee>`——快照走默认插槽 probe 的单份投影，升级后物化，否则源份 + marquee 克隆份会被当普通内容渲染成两遍、bar 高度翻倍）；data `image-group` 在 update 内同步收集子图（不等 slotchange 微任务）、`swipe-cell` 内容层偏移 0 直出，宿主显式给 `open` 时 SSR 宽度 0 也不删除该属性（升级后按真实宽度校正；若校正后目标侧仍无操作区，`open` 属性保留但不产生视觉开态，属性随该侧内容出现后自动生效）；navigation `index-bar` 采纳快照分节/字母节点（header UID 稳定），程序化跳转目标不可达时落定后保持用户选中项、不二次派发 `oas-change`。连接态计时器与 document/滚动/手势监听断开清理、重连重新登记清理；进行中手势不跨摘挂续传（按取消回弹、零事件）；单次交互只派发一次事件。
- 测量组件（affix / ellipsis / scroll-area）快照为未校正态（happy-dom 布局测量全 0），upgrade 首帧与快照一致，rAF 后按真实布局校正——这是闪动治理的设计语义。
- 真水合：upgrade 时跳过 shadow 重建（DOM 引用保持），只缓存节点并绑定事件 + 增量 update；快照指纹版本（`data-oas-ssr-v`）缺失或与运行时不一致、或快照结构不符时回退全量重渲染。

## 为什么

1. `customElements.define` 需要真实 DOM。
2. Shadow DOM 样式与布局依赖浏览器渲染。
3. 事件派发（`oas-change` 等 CustomEvent）只在浏览器有意义。

DSD 静态快照解决的是"无 JS 时能看到结构"的渐进增强问题；交互仍由浏览器运行时水合完成，`customElements.define` 与事件派发的边界不变。

## 三行引入（客户端）

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.js"></script>
```

## 测试验证

- 单测在 happy-dom（模拟 DOM）环境执行；基类对已有 declarative shadow root 的复用行为有专门回归用例。
- e2e 在真实 Chromium 中执行，同时跑 axe 无障碍审计。
- DSD 静态页 e2e：构建期用 `renderToString` 产 DSD 静态页，验证禁 JS 时结构样式完整可见、upgrade 无 `NotSupportedError` 且 console 零报错、前后截图无闪动、事件可触发。
- 文档站（Vitepress）为 SSR 站点，demo 页一律在 `onMounted` 后动态 import 组件，作为 SSR 边界回归用例。
