---
description: OAS-UI 是 Web Components 组件库，组件在浏览器运行时自定义元素、Shadow DOM 与事件。在 SSR / 静态生成环境下需要遵循以下边界。
---

# SSR 边界策略

OAS-UI 是 Web Components 组件库，组件在浏览器运行时自定义元素、Shadow DOM 与事件。在 SSR / 静态生成环境下需要遵循以下边界。

## 核心规则

::: danger 不要在服务端渲染期间导入组件库入口
组件库入口 `@oas-ui/ui` 会调用 `customElements.define` 与 DOM API，在 Node（无 DOM）环境下会抛错（如 `HTMLElement is not defined`）。
:::

## DSD 路线（渐进增强）

组件库的 SSR 走 Declarative Shadow DOM（DSD）路线：服务端输出 `<template shadowrootmode="open">` 的静态结构 + 样式，浏览器 upgrade 自定义元素后由组件接管交互。DSD 已作为正式能力发布。

已落地能力：

- 基类 `OASElement` 已支持复用 declarative shadow root：元素在 upgrade 前已由 `<template shadowrootmode="open">` 挂好 shadow root 时，构造器复用已有 root，不再调用 `attachShadow`（否则会抛 `NotSupportedError` 导致组件报废）。
- `@oas-ui/ssr` 渲染器已落地：Node 环境用 happy-dom 起最小 DOM shim，注册组件类后按入参渲染并把 shadow 快照序列化为 DSD，输出完整宿主 HTML 字符串（见「服务端渲染」）。
- 真水合：upgrade 检测到 DSD 快照指纹时跳过 shadow 重建，只缓存节点并绑定事件 + 增量 update；指纹版本（`data-oas-ssr-v`）缺失或与运行时 `SSR_SNAPSHOT_VERSION` 不等时一律回退全量重渲染（跨版本快照不得静默接管），结构不符同样回退（正确性优先）。
- 数据组件声明式数据通道：table / tree / select / transfer / toggle-group 的 `columns` / `data` / `options` / `items` 走 JSON attribute 声明式通道（property 赋值单向反射 attribute，非法 JSON 回退空态），SSR 快照可序列化表头与数据行 / 树节点行 / 下拉选项 / 穿梭面板数据 / 按钮组。
- 表单组件（DSD 白名单化）：input / textarea / checkbox / radio / switch / slider / input-number / rate / auto-complete / combobox / cascader / tree-select / mentions / date-picker / time-picker / calendar / upload / color-picker / toggle-button / toggle-group / pin-input / dynamic-input / dynamic-tags / editable / form / form-item / form-list 均拆出 `template()`（纯函数）/ `bind()`（缓存节点 + 绑事件）/ `hydrate()`（校验快照结构 + 接管）三段式，SSR 快照含骨架与已选值；下拉面板默认关闭态、上传列表为空态、textarea autosize 高度为未校正态（水合首帧后 rAF 校正，与 affix 同策略）属预期。
- 反馈组件（DSD 白名单化）：alert / progress / spin / skeleton / result / backdrop / modal / drawer / popconfirm 均按同一三段式拆分——可见态组件（alert/progress/spin/skeleton/result）快照直出完整视觉；backdrop 以 `open` 直出可见遮罩（默认关闭态会在 update 时自卸载，不纳入快照场景）；modal/drawer 默认关闭态快照为宿主骨架（`display:none`，服务端直出 `visible` 时快照含完整弹层）；popconfirm 快照含触发 slot 与关闭态气泡。命令式组件（message / notification / toast / snackbar / loading-bar / confirm）由命令式 API 动态创建、不在初始 DOM，SSR 无意义，不纳入白名单。
- 数据展示组件（DSD 白名单化）：card / avatar / avatar-group / image / qrcode / watermark / collapse（+collapse-item）/ descriptions（+descriptions-item）/ timeline（+timeline-item）/ list（+list-item）/ carousel / statistic / countdown / chart / code / equation / log / masonry / comment / marquee / number-animation / gradient-text / aspect-ratio / virtual-list 均按同一三段式拆分——纯展示组件（card/avatar/qrcode/watermark/descriptions/statistic/masonry/comment/gradient-text/aspect-ratio 等）快照直出完整视觉；chart/code/equation 为同步确定性渲染（SVG path / 正则高亮 / LaTeX 子集全部纯计算，非 canvas、无异步），快照含完整图形与高亮；动态组件（carousel/countdown/number-animation/marquee）快照为初始帧/初始值（carousel 按 index 同步 transform 与指示器、countdown 直出完整初始值、number-animation 以 duration=0 直出目标值或默认时长下直出初始值），动画与计时由浏览器 upgrade 后接管；virtual-list 快照为 scrollTop=0 的首屏窗口行 + 上下 padding 占位（窗口由 height/item-height/buffer 纯属性计算，非滚动测量），升级后按同属性重算窗口一致；log 增量同步采纳快照已有行、marquee 克隆组幂等重同步，均不重复追加。
- 导航布局组件（DSD 白名单化）：tabs（+tab-panel）/ bottom-navigation / pagination / steps / segmented / breadcrumb / anchor / back-top / menu / dropdown / context-menu / menubar / navigation-menu / toolbar / command / tour / hover-card / splitter / flex / page-header / float-button / speed-dial / layout（+header/sider/content/footer 多 tag）/ sidebar / container / grid（+grid-item）均按同一三段式拆分——静态结构组件（tabs/steps/pagination/breadcrumb/segmented/flex/page-header/container/grid/splitter 等）快照直出完整结构；浮层触发类（dropdown/context-menu/hover-card/command/tour/speed-dial）面板默认关闭、快照为触发器骨架（服务端直出 open 时含完整浮层），浏览器 upgrade 后交互展开；可见菜单类（menu/menubar/navigation-menu/toolbar）快照直出菜单结构（子菜单默认收起）；layout 多 tag 组件依赖嵌套递归序列化（见下）。
- 纯展示与框架容器组件（DSD 白名单化）：badge / button-group / icon / kbd / label / link / space / visually-hidden 纯展示组件快照直出完整视觉（badge 徽标数字、kbd 键帽拆分、space 宿主内联布局样式均确定性写入）；tooltip / popover 浮层触发类默认关闭、快照为触发器 slot 原样 + 关闭态气泡骨架（content/title 文本同步，定位在触发时计算）；config-provider / app 框架级容器无自身视觉、快照为子树原样 + 容器属性就位（data-theme / size 等），嵌套子组件由嵌套递归序列化覆盖。theme-editor 为开发工具组件（开发期主题编辑面板），SSR 意义低，评估后排除白名单，保持客户端专属。
- 补位批次（DSD 白名单化）：highlight 文本命中高亮（同步确定性渲染，纯展示直出）；scheduler / gantt / barcode / resource 数据组件（数据走 JSON attribute 声明式通道，同 calendar / kanban / table / qrcode 类，同步确定性渲染、无测量依赖）；form 收尾 knob / questionnaire；conversation 五件 bubble / attachment（+attachment-group）/ message-scroller / marker / message-row；workbench 构件族 titlebar / statusbar / inspector / action-bar 及各自子件——纯展示/骨架直出快照（浮层与输入交互默认关闭/空态），全部组件有 `hydrate()` 真水合覆写。导航追加 app-bar（应用栏，可见结构直出）与 stepper（步骤面板，+stepper-panel）。
- 嵌套递归序列化：light DOM 里**已 upgrade 且 `shadowRoot` 内容非空**的子元素会被递归包成嵌套 `<template shadowrootmode="open">`（含 `data-oas-ssr` 与 `data-oas-ssr-v` 指纹 meta）插到该子元素内容最前，禁 JS 时子组件 shadow 内容同样可见。预装载步骤 `ensureNestedTags` 只主动装载 `WHITELIST` 内的 tag，但装载父组件目录入口也会顺带注册同目录的非白名单子件（实测 `oas-menu` 内嵌 `<oas-menu-item>` 时后者被目录入口注册并 upgrade，同样输出嵌套 DSD）；未注册/未 upgrade 或无 `shadowRoot` 的子节点按普通标签 + light DOM 输出（不包 `<template>`），`<template>` 的 `.content` 不深入注入；组件 **shadow 内部**的子元素只有命中该组件 `static ssrNestedShadowTags` 名单才包装嵌套 DSD。浏览器 upgrade 时核对 tag 与 `data-oas-ssr-v` 后调用子类 `hydrate()`，未覆写 `hydrate()` 的组件基类默认返回 `false`、安全回退全量 `render()`。light DOM 输出取组件同步后的实时序列化结果（保留 tabs 非激活面板 hidden 等同步）。精确边界另见下「白名单与边界」。
- 测量组件首帧闪动治理：affix / ellipsis / scroll-area 检测到 DSD 快照时把布局写入延迟到首帧后（rAF）——快照 = 未校正态，upgrade 首帧与快照一致无跳动，rAF 后按真实布局校正。
- 框架集成插件：`@oas-ui/nuxt`（Nuxt 3/4 module）与 `@oas-ui/next`（Next.js App Router 集成）已落地——nuxt module 自动配置 Vue `compilerOptions.isCustomElement`（识别 `oas-*`）、注入 `@oas-ui/theme` 全局 CSS、以 server-only 方式注册 `renderOasToString` SSR helper 自动导入、内置客户端插件完成组件注册；next 提供 RSC `<OasComponent>` 服务端产 DSD 快照 + `<OasRegistry>` 客户端注册引导（见下「Nuxt（推荐）」/「Next.js（推荐）」）。

白名单内的 **207 个 tag** 可用 `@oas-ui/ssr` 的 `renderToString` 直接服务端渲染。不在 DSD 白名单内的是 **51 项已定态条目**（A/B 可转正清单均已清零）：50 项 C 类不 SSR 条目 + **1 项 `enhancement` 独立形态（`oas-sidenav`）**。注意 `oas-sidenav` **并非客户端专属**——它用专用 Light DOM 纯渲染函数在裸 Node 直出并由客户端原位接管，只是不走 DSD `renderToString`（调用会抛非白名单错误）。其余非白名单条目的分类与边界见下「白名单与边界」。

### Vue（Nuxt / Vite SSR）

使用动态导入并在客户端挂载后执行：

```ts
// 只在客户端加载
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  message.success('已加载')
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

### 浏览器支持与 DSD polyfill

原生 DSD（文档解析期，即服务器响应 HTML）的支持矩阵：

| 引擎 | 支持情况 |
| --- | --- |
| Chrome / Edge | 111+ 原生 |
| Safari | 16.4+ 原生 |
| Firefox | 已支持（本仓库 Playwright 构建实测 157 文档解析生效；更老版本未逐版本验证，旧引擎按下方 polyfill 兜底） |

**关键边界**：原生 DSD 只在**文档解析期**生效——服务器响应的 HTML 由解析器自动把 `<template shadowrootmode>` 挂为 shadow root（上表）。而**片段解析**（`innerHTML` / `DOMParser` / 任何运行期把 SSR 字符串注入页面的方式）在**所有引擎**都不会自动挂载，模板原样残留为 inert 节点（运行期注入 SSR 快照时必须处理）。SSR 响应页本身在任何现代引擎都水合正常，无需 polyfill。

运行期注入场景用 `@oas-ui/ssr/polyfill` 子路径（import 即自动执行，须在 `@oas-ui/ui` 之前求值；具名导出 `hydrateDeclarativeShadowRoots(root?)` 供手动调用——递归挂载含嵌套 DSD、幂等、原生支持环境零命中）：

```ts
import '@oas-ui/ssr/polyfill' // 先：把 template[shadowrootmode] 挂为 shadow root
import '@oas-ui/ui' // 后：注册组件，upgrade 时复用 DSD 快照（真水合）
```

不装 polyfill 的降级行为（如实）：注入的 DSD 模板残留 inert、组件 upgrade 时自建 shadow（客户端渲染兜底，页面可用但失去 SSR 首屏优势）。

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

> 注意：DSD 模板由浏览器 **HTML 解析器**附加 shadow root，`innerHTML` 等运行时字符串注入不会触发附加。产出字符串应经由 SSR 输出流（服务端渲染的 HTML 响应）送达浏览器。
>
> **全局作用域（计数作用域 + 两种模式）**：`renderToString` 通过跨模块副本共享的计数状态（`Symbol.for` 键）管理渲染全局，在全部在途并发渲染落定、计数归零前保持同一环境：① **自建模式**（裸 Node，`window` / `document` / `customElements` / `HTMLElement` 全部缺失）：复用进程内自建 happy-dom `Window` 单例，在 `globalThis` 安装 17 项全局（含同域 `Event`/`CustomEvent`/`navigator`），计数归零后按描述符快照精确恢复原值；② **收养模式**（上述 4 个 DOM 关键全局任一已存在，如测试环境已有的 happy-dom / jsdom 或半成品 DOM 环境）：**不替换宿主已存在的全局与 `customElements` 注册表身份**（避免 SSR 与客户端动态 import 被劈进两个注册表），仅补齐缺失全局且一律取自宿主所属 Window realm，并在宿主 `window` 上临时置 `__OAS_SSR__` 标记供组件识别 SSR 段、退出时按原描述符还原；仅恢复本次实际安装过的项。若环境无法提供有效的 `document` / `customElements` 目标，渲染器会明确抛错而不混入自建 Window。即便有计数恢复与收养机制，裸 Node 服务端（如 Nitro）在渲染在途窗口内仍临时持有 DOM 全局——与 Vue SSR 同进程混跑的 worker 隔离结论不变（见下方警告）。
>
> **locale 参数**：`RenderLocale` 为内置语言名子集 `zh-CN` / `zh-Hant` / `en` / `ja` / `ko` / `de` / `fr` / `es` / `pt`（指向 `pt-BR` 的兼容别名） / `pt-BR` / `ru` / `ar` / `hi` / `th` / `uk` / `he` / `fa`（`ar` / `he` / `fa` 为 RTL），并接受 BCP 47 别名（`zh-TW` → `zh-Hant`、`en_US` → `en`、`zh-Hans` → `zh-CN`）。渲染器按需装载对应语言包并注册到 i18n registry，宿主无需手工 `registerLocale`。`locale` 的类型是 `RenderLocale | (string & {})`：内置名保留字面量补全，自定义 locale 名可直接传入、无需 `as` 断言。**自定义语言包建议在首次 `renderToString` 之后再 `registerLocale()`**，再按名传入——先渲染一次即完成 shim 安装与 registry 装载，宿主无需自管装载顺序。`@oas-ui/i18n` 主入口本身裸 Node 安全（仅依赖翻译器核心，可直接 import 与 `registerLocale()`）；需要 DOM 环境（`class extends HTMLElement`，裸 Node 下求值会抛 `HTMLElement is not defined`）的是 `@oas-ui/core` / `@oas-ui/ui` 主入口与组件模块。**未注册的 locale 会 `devWarn` 一次并回退内置 `en`**（不静默借用可能变化的全局 locale）；`devWarn` 在 `NODE_ENV === 'production'` 时静默，回退行为不变。
>
> **locale 请求局部化**：显式 `locale` 只影响本次调用及嵌套子树——渲染器在共享 DOM 内创建本次调用独立的临时 `<oas-config-provider locale>`，目标元素挂其下同步渲染（输出不含 provider 包装），返回前清理两者；不改全局 locale、渲染段不触发 locale/translator 广播（i18n registry 一次性装载副作用除外）。未传 `locale` 保持旧行为：沿用调用时全局 locale（全局 `setLocale()` 语义不变）。并发请求（同一轮 `Promise.all` 里混合多语言、冷加载与热渲染）各自独立，无交错窗口，无需在服务端做任何加锁。

### system 主题首屏防闪

`<oas-config-provider theme="system">` 的服务端快照固定为 `data-theme="light"`，不访问共享 storage、不注册媒体查询监听；客户端水合后按「显式存储 > 系统 > 浅色兜底」校正。使用 system + DSD 时在 `<head>` 放以下同步引导，key 必须与 provider 相同；无 key provider 改为 `const key = null`，只读 MQL 且 storage 零访问。脚本会校正根节点及后续解析到的对应 provider，保证首帧与水合一致；observer 在 DOMContentLoaded 结束后，root 仍持续跟随 MQL，有 key 时还跟随对应 localStorage 事件，且不写 storage。同文档重选不会触发 storage 事件，脚本会同时观察 requested `theme` 与 effective `data-theme`：requested=system 直接更新 head preference，effective 变化只同步 root，不在回调中重读旧 storage 或回写 provider；provider 从 system 显式切到 light / dark（或自定义主题名）时，脚本把该 provider 的新 effective 镜像到 root 并继续跟随它后续的显式主题（交接后不再回落到 head preference），避免 root 滞留最后一个系统主题；只要该已交接 provider 仍连接且 requested≠system，它的 effective 就是 root 唯一权威——MQL/storage 变化仍更新其它 system provider，但不会把 root 抢回旧 preference；provider 断开或恢复 system 才把 root 交还 MQL；所有写入先比较现值，避免 Observer 自激或循环。该脚本仅在使用 system 时按需加入，不改变默认全局主题。

```html
<script>
  ;(() => {
    // 无 key provider 改为 null；此时只读 MQL，不访问 storage。
    const key = 'oas-app-theme'
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const readPreference = (raw) => {
      try {
        const saved = JSON.parse(raw || 'null')
        return saved && ['light', 'dark', 'system'].includes(saved.theme) ? saved.theme : 'system'
      } catch {
        return 'system'
      }
    }
    const restorePreference = () => {
      if (!key) return 'system'
      try {
        return readPreference(localStorage.getItem(key))
      } catch {
        return 'system'
      }
    }
    let preference = restorePreference()
    const effective = () => (preference === 'system' ? (media.matches ? 'dark' : 'light') : preference)
    const ownsKey = (el) => (el.getAttribute('theme-storage-key') || null) === key
    const matchesProvider = (el) => el.getAttribute('theme') === 'system' && ownsKey(el)
    // 已离开 system 的 provider：后续显式 light/dark 由它接管 root（交接后不再回落到 preference）。
    const handedOver = new WeakSet()
    const syncRoot = (theme) => {
      if (theme && document.documentElement.dataset.theme !== theme) document.documentElement.dataset.theme = theme
    }
    // 交接权威：仍连接、requested≠system 且有 effective 的已交接 provider。它存在时该 provider 的
    // effective 是 root 唯一权威；MQL/storage 仍可更新其它 system provider，但不得把 root 抢回旧 preference。
    const handedOverOwner = () => {
      for (const el of document.querySelectorAll('oas-config-provider')) {
        if (handedOver.has(el) && el.isConnected && el.getAttribute('theme') !== 'system' && el.dataset.theme) return el
      }
      return null
    }
    const apply = () => {
      const theme = effective()
      const owner = handedOverOwner()
      syncRoot(owner ? owner.dataset.theme : theme)
      document.querySelectorAll('oas-config-provider').forEach((el) => {
        if (matchesProvider(el) && el.dataset.theme !== theme) el.dataset.theme = theme
      })
    }
    apply()
    // observer 只负责首屏前校正；MQL/storage 监听在页面生命周期内持续拥有并同步 root。
    const observer = new MutationObserver(apply)
    observer.observe(document.documentElement, { childList: true, subtree: true })
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        apply()
        observer.disconnect()
      },
      { once: true },
    )
    // 同文档重选不会发 storage 事件：requested=system 直接交接；离开 system 时把该 provider 的新
    // effective 镜像到 root，并按 requested 变化继续跟随（写入前比较现值，避免 Observer 自激）。
    const effectiveObserver = new MutationObserver((records) => {
      for (const record of records) {
        const el = record.target
        if (!(el instanceof Element) || el.localName !== 'oas-config-provider' || !ownsKey(el)) continue
        if (record.attributeName === 'theme') {
          if (el.getAttribute('theme') === 'system') {
            handedOver.delete(el)
            preference = 'system'
            apply()
          } else if (record.oldValue === 'system' || handedOver.has(el)) {
            handedOver.add(el)
            const owner = handedOverOwner()
            if (owner) syncRoot(owner.dataset.theme)
          }
        } else if (record.attributeName === 'data-theme') {
          const owner = handedOverOwner()
          if (owner) syncRoot(owner.dataset.theme)
          else if (matchesProvider(el)) syncRoot(el.dataset.theme)
        }
      }
    })
    effectiveObserver.observe(document.documentElement, {
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['theme', 'data-theme'],
      subtree: true,
    })
    media.addEventListener('change', apply)
    if (key) {
      window.addEventListener('storage', (event) => {
        try {
          if (event.storageArea !== localStorage || (event.key !== key && event.key !== null)) return
        } catch {
          return
        }
        preference = readPreference(event.newValue)
        apply()
      })
    }
  })()
</script>
```

### Nuxt（推荐：`@oas-ui/nuxt` 插件）

```bash
pnpm add @oas-ui/nuxt @oas-ui/ui @oas-ui/ssr @oas-ui/theme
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
- **SSR helper 自动导入（server-only）**：`renderOasToString` / `useOasRender`（来自 `@oas-ui/nuxt/ssr`）经 `addServerImports` 注册，只在 server/api 等 Nitro 上下文免 import 直接调用——**不进客户端 bundle**（`@oas-ui/ssr` 依赖 happy-dom，进客户端即崩溃）。Vue 页面与 server components 不在覆盖范围，需显式 `import { renderOasToString } from '@oas-ui/nuxt/ssr'`
- **客户端组件注册**：内置 `.client` 插件在应用挂载前 `import('@oas-ui/ui')` 完成全量注册——模板直写 `<oas-*>` 即可 upgrade（对齐 `@oas-ui/next` 的 `OasRegistry` 语义）；需要按需注册时设 `oasUi: { clientRegister: false }` 并自写 `.client` 插件

注册 module 后，按页面性质从下面四种接法里选——**只有接法二能拿到完整 DSD 收益**。

#### 接法一：模板直写（纯 CSR，无 DSD）

模板里直接写 `<oas-*>`，模块的 isCustomElement 让 Vue 原样输出标签、内置客户端插件完成注册升级：

```vue
<template>
  <oas-button type="primary">提交</oas-button>
  <oas-empty description="暂无数据" />
</template>
```

SSR 输出原始标签（无 shadow 快照），浏览器端组件注册后 upgrade 接管交互。零配置、无 DSD 首屏收益——绝大多数应用页就该这样接。

#### 接法二：Nitro 原样 HTML 路由（完整 DSD 收益，fixture 同款）

DSD 快照只在**文档解析期**被浏览器挂载，所以承载它的响应必须不经过 Vue 水合——用 Nitro 路由直接输出 HTML：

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

要输出完整页面，就在路由里拼整份 HTML（含 `<head>` 里的 theme CSS 与尾部客户端脚本），客户端脚本按序注册即可真水合：

```ts
import '@oas-ui/ssr/polyfill' // 先：运行期注入场景的兜底（解析期 DSD 原生已挂载时零命中）
import '@oas-ui/ui' // 后：注册组件，upgrade 复用 DSD 快照（真水合，不重建 shadow）
```

::: warning worker 隔离不是可选项（本接法就是中毒触发形态）
`renderOasToString` 在渲染窗口内把 happy-dom DOM shim 装上 `globalThis`（渲染结束即恢复，无进程级残留；Next fixture 实证服务端噪音归零）。本接法在同一个 Nitro 进程里渲染 DSD——若该进程还服务 Vue 页面，且一次 DSD 渲染**在途期间**恰逢 Vue 页模块首求值，vue-router 的 `isBrowser`（模块首次求值时定型）仍会把后续所有 Vue 页判成浏览器环境：全部 500 `history is not defined`（Nuxt 4.7 实测仍复现；渲染窗口外的请求不受影响，但生产流量下时序不可控）——**DSD 渲染必须放 worker / 子进程 / 独立服务**（fixture 的 `server/dsd-worker.mjs` 是完整参照）；若进程只服务 DSD 路由（纯片段服务）则可豁免。另注意：DSD 页的客户端脚本独立成 chunk，与 Vue 页并存时组件库会双份加载。
:::

其他生产级注意点（仓库 `packages/ssr/fixtures/nuxt` fixture 是完整参照）：

- **多语言页面**：客户端脚本若注册了语言包（如 `registerLocale(en)`），必须先于 `@oas-ui/ui` 求值，否则水合后组件按全局默认语言重渲染，覆盖服务端快照文案。

#### 接法三：v-html + renderOasToString（不可行）

把 `renderOasToString` 的输出经 `v-html` 塞进 Vue 页面，与 Vue 水合本质冲突。三种症状（均为实测）：

1. **setup 顶层无守卫直调**：helper 是 server-only 自动导入，页面 bundle 不注入——SSR 即 500 `renderOasToString is not defined`。（本模块早期版本用 universal 注册时更糟：5.54MB 渲染器 + happy-dom 被打进客户端 bundle，浏览器端 `Class extends value undefined`，整页白屏。）
2. **用 `import.meta.server` 守卫 + `useAsyncData` 把 HTML 经 payload 送到客户端**：SSR 响应里 DSD 确实完整，但水合时 Vue 按 payload 字符串重设 `innerHTML`——DSD 模板只在文档解析期被消费，片段解析（innerHTML）**永不挂载**——已挂载的 shadow 被丢弃，组件退回客户端全量渲染。
3. **结局**：宿主内残留惰性 `<template shadowrootmode>`（浏览器 console 警告 "declarative Shadow DOM is not being parsed"）、shadow 内无 SSR 指纹——功能由 CSR 兜底，DSD 首屏收益全失。

#### 接法四：useAsyncData + payload（可行，但只剩 CSR 结局）

如果接受接法三的第 2、3 条结局，写法上需要 `import.meta.server` 守卫防止客户端导航时重跑渲染：

```ts
// 页面 setup：首屏 SSR 有 DSD；水合后惰性模板残留、无 SSR 指纹（见接法三）
const { data: button } = await useAsyncData('dsd-btn', async () => {
  if (!import.meta.server) return '' // 客户端导航重返本页时守卫返回空——组件随之消失
  const { renderOasToString } = await import('@oas-ui/nuxt/ssr')
  return renderOasToString('oas-button', { type: 'primary' }, '提交')
})
```

```html
<div v-html="button" />
```

如实结论：这条路径功能可用（CSR 兜底），但 SSR 收益为零、还附带惰性模板与告警——**只在你明确接受 CSR 结局时才用**；要 DSD 就走接法二，要省事就走接法一。

### Nuxt（手写接入，底层说明）

不用 module 时，`@oas-ui/ssr` 的 `renderToString` 可直接在 Nitro 路由里调用（同样建议 worker 隔离，见接法二）：

```ts
// server/api/ssr-demo.ts
import { renderToString } from '@oas-ui/ssr'

export default defineEventHandler(async () => {
  const button = await renderToString('oas-button', { type: 'primary' }, '提交')
  const empty = await renderToString('oas-empty', { description: '暂无数据' })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

返回的 HTML 由该路由原样输出（不经过 Vue 水合），浏览器解析即呈现结构，随后加载组件库脚本接管交互。

列表场景循环调用即可（模块缓存使后续调用开销仅为渲染本身）：

```ts
import { renderToString } from '@oas-ui/ssr'

async function renderTags(rows: Array<{ status: string; label: string }>): Promise<string> {
  const items = await Promise.all(
    rows.map((row) =>
      renderToString('oas-tag', { type: row.status }, row.label, { locale: 'zh-CN' }),
    ),
  )
  return `<div class="tags">${items.join('')}</div>`
}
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

客户端注册引导：`<OasRegistry>`（"use client"，以仅用于注册的 `import '@oas-ui/ui'` 完成全局注册）——整个应用的 `oas-*` 元素 upgrade 后由组件接管交互。**Next 16 请先看下方警告**（服务端求值限制与临时 `useEffect` 写法）：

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

### 缓存与高并发（宿主侧配方）

- **输出可安全缓存（固定环境与时钟前提下）**：`renderToString` 在相同环境输入（locale、TZ、图标注册表、语言包文案覆盖）与时钟刻度下输出确定（`whitelist-determinism.test.ts` 对全白名单按样本属性连续渲染两次逐字节比对，专抓模块级/静态自增 id 污染快照），固定这些条件做同源片段缓存 / 整页缓存不会拿到串扰 HTML。缓存键至少含：tag + 规范化属性序列（属性顺序影响输出字节，键用序列化顺序或规范化排序）+ light DOM + **实际生效 locale** + 快照版本（输出内嵌 `data-oas-ssr-v`）——时间相关组件另按下方时间规则处理或不缓存。
- **宿主侧记忆化**：嵌套 DSD 已改为单遍序列化（子组件 shadow 零重复解析），渲染器保持无状态纯函数；高并发/大片段场景可在宿主侧包一层带容量上限的 `Map` 或 `lru-cache`，完整 `cachedRenderToString` 类型化配方见 `@oas-ui/ssr` README「性能与宿主侧缓存」。三条关键约束：① **不要把仅用于缓存键的 `locale`（`opts.locale || getLocaleName()`）回写进 `opts`**——未传 `opts.locale`（含空串）走全局 translator（保留 `registerDefaultMessages()` 叠加与宿主同名语言包定制），显式传 `locale` 走临时 `config-provider`（内置 `zh-CN` 会装载内置整包、覆盖宿主同名注册）；需按请求钉死语言时在请求入口显式传 `opts.locale`。② `opts.locale` 须为内置名或**已注册**自定义名（未注册名回退 `en`，注册前勿缓存该请求名）。③ 键中直接引用 `@oas-ui/ssr` 导出的 `SSR_SNAPSHOT_VERSION` 常量（免硬编码字面量）；跨部署持久缓存（Redis / CDN / KV）还须以应用构建 ID（如 `process.env.BUILD_ID`）或 `@oas-ui/ui` 版本作前缀——即宿主缓存包装函数的 `cacheNamespace` 参数（见 `@oas-ui/ssr` README 配方第 5 参，`renderToString` 本身无此选项）——组件 patch/minor 升级不改变快照格式版本但可能改变渲染输出，命名空间隔离防跨部署陈旧缓存。
- **时间相关组件不要缓存**（或按时间粒度分桶）：`oas-relative-time` / `oas-countdown` / `oas-calendar` / `oas-date-picker` / `oas-gantt` / `oas-scheduler` 的输出依赖渲染时刻（相对时间文案、今日线、默认视图日期），缓存会冻结时间点；其余白名单组件输出与时间无关。
- **隐性全局态与信任边界**：缓存键不含隐性全局态——i18n 文案覆盖（`registerDefaultMessages()` / 同名 `registerLocale()`）、动态图标注册（`registerIcon` / `registerIconAlias` / `registerIconLibrary`）、进程默认 ICU locale 与 `TZ` 环境变量变更均会改变渲染输出，持久缓存须将这些 revision bump 进 `cacheNamespace`；`slotHTML` 为未净化原始 HTML（按原始标记解析），调用方负责内容可信或先自行净化。
- **库不内置缓存与进程架构**：片段缓存（含写入时预渲染）、CDN 编排、worker 池均属宿主职权——主流框架渲染库同款边界（渲染器保持无状态纯函数，编排归宿主）。本库刻意保持无状态纯函数，宿主可用 `node:worker_threads` 池或多副本水平扩展：渲染器无跨请求共享可变状态（i18n registry 装载为幂等一次性副作用），每 worker 进程内存天然隔离。
- **何时需要并发**：渲染是同步 CPU 型、无 I/O 等待。常规片段（消息行级 ~1.4 ms）单进程足够；千行级 table 单次实测约 139 ms（单机单次采样）会阻塞 event loop——高 QPS 按上条配方扩展进程，低 QPS 无需任何措施。

### 白名单与边界

- **当前定态总览（v2.7.3）**：258 个组件 tag = DSD 白名单 207 + `NOT_SSR` 51（A 类可转正 **0**、B 类条件可转正 **0**；C 类定态 **50** + `enhancement` **1**）。下方各历史批次条目中出现的 `179 / 193 / 205`、`65 / 53` 等数字是批次推进过程快照，当前口径一律以 **207 + 51** 为准。
- **⚠️ v2.7.3 裸 Node SSR 已知缺陷（`slotHTML` 内放 `<oas-button>` 触发器）——附已验证 workaround**：实测在真实裸 Node 进程里，207 个白名单 tag 在 `slotHTML=""`（最小属性与样本属性两组）下全部渲染成功；但给 `oas-dropdown` / `oas-popconfirm` / `oas-popover` / `oas-tooltip` 传入**内嵌 `<oas-button>` 作为插槽触发器**（如 `renderToString('oas-dropdown', { items }, '<oas-button type="primary">打开</oas-button>')`）会在首次渲染就抛 `TypeError: Value of "this" must be of type EventTarget`。根因：`shim.ts` 安装的 17 项全局未含 `EventTarget`，裸 Node 下全局 `EventTarget.prototype.addEventListener` 仍是 Node 原生品牌校验方法，而元素实例属于 happy-dom；`oas-button` 的 `patchEventListener`（`oas-button.ts:992`）捕获了全局 `EventTarget.prototype.addEventListener`，父组件 `bind()` 给插槽按钮挂监听时以 happy-dom 实例为 `this` 调用原生方法即炸（例如 `oas-dropdown.ts:380` 对 `this.anchor` 调 `bindCoarseTap`）。既有测试漏检是因为确定性门禁固定 `slotHTML=''` 且单测跑在 happy-dom 环境（全局 `EventTarget` 同源）。**当前已验证 workaround**：裸 Node SSR 中给这四类触发式组件改传**原生 `<button type="button">`（或 `<span>`）**作插槽触发器（4 组件原生 `<button>` 与 `<span>` 组合实测均成功且两次渲染逐字节一致、含 DSD 模板；`aria-expanded` / `aria-controls` / `aria-haspopup` 同步正常），或在已具备同源 `EventTarget` 的宿主 DOM 环境中渲染。维护侧修复方向：`shim` `GLOBALS` 补 `'EventTarget'`（测试侧仅把 `globalThis.EventTarget` 指向 happy-dom `Window.EventTarget` 即让上述 5 组失败用例全部转绿且重复渲染逐字节一致），并让 `patchEventListener` 从元素自身原型链取方法 + 补 `@vitest-environment node` 非空 `slotHTML` 回归。
- 白名单（纯展示组件 + 声明式数据组件 + 测量组件闪动治理试点 + 表单组件 + 反馈组件 + 数据展示组件 + 导航布局组件 + 纯展示与框架容器组件 + 导航组件追加（app-bar 应用栏 + stepper 步骤面板）+ highlight 文本命中高亮 + 补位批次（scheduler / gantt / barcode / resource 数据组件）+ 补位批次 2（form 收尾 knob / questionnaire、conversation 五件、workbench 构件族）+ oas-kanban（data 族看板）+ 白名单收口九件（conversation / form / feedback / data / navigation 剩余 standalone）+ 数据地图（oas-map）+ commerce 12 件与布局占位 2 件 + 交易/表单/工具收口 12 件 + 条件 B 类收口 2 件，共 207 tag）：`oas-button`、`oas-tag`、`oas-tag-group`、`oas-compact`、`oas-empty`、`oas-divider`、`oas-text`、`oas-title`、`oas-paragraph`、`oas-table`、`oas-kanban`、`oas-affix`、`oas-ellipsis`、`oas-scroll-area`、`oas-tree`、`oas-select`、`oas-input`、`oas-textarea`、`oas-checkbox`、`oas-checkbox-group`、`oas-radio`、`oas-radio-group`、`oas-switch`、`oas-slider`、`oas-input-number`、`oas-rate`、`oas-auto-complete`、`oas-combobox`、`oas-cascader`、`oas-tree-select`、`oas-mentions`、`oas-date-picker`、`oas-time-picker`、`oas-calendar`、`oas-upload`、`oas-transfer`、`oas-color-picker`、`oas-toggle-button`、`oas-toggle-group`、`oas-pin-input`、`oas-dynamic-input`、`oas-dynamic-tags`、`oas-editable`、`oas-form`、`oas-form-item`、`oas-form-list`、`oas-array-table`、`oas-alert`、`oas-progress`、`oas-spin`、`oas-skeleton`、`oas-skeleton-item`、`oas-result`、`oas-backdrop`、`oas-modal`、`oas-drawer`、`oas-popconfirm`、`oas-card`、`oas-avatar`、`oas-avatar-group`、`oas-image`、`oas-qrcode`、`oas-watermark`、`oas-collapse`、`oas-collapse-item`、`oas-collapsible`、`oas-descriptions`、`oas-descriptions-item`、`oas-timeline`、`oas-timeline-item`、`oas-list`、`oas-list-item`、`oas-carousel`、`oas-statistic`、`oas-countdown`、`oas-relative-time`、`oas-chart`、`oas-code`、`oas-equation`、`oas-log`、`oas-masonry`、`oas-comment`、`oas-marquee`、`oas-number-animation`、`oas-gradient-text`、`oas-aspect-ratio`、`oas-virtual-list`、`oas-json-viewer`、`oas-diff-viewer`、`oas-tabs`、`oas-tab-panel`、`oas-bottom-navigation`、`oas-pagination`、`oas-steps`、`oas-segmented`、`oas-breadcrumb`、`oas-anchor`、`oas-back-top`、`oas-menu`、`oas-dropdown`、`oas-context-menu`、`oas-menubar`、`oas-navigation-menu`、`oas-toolbar`、`oas-scope-bar`、`oas-command`、`oas-tour`、`oas-hover-card`、`oas-splitter`、`oas-flex`、`oas-page-header`、`oas-float-button`、`oas-speed-dial`、`oas-layout`、`oas-header`、`oas-sider`、`oas-content`、`oas-footer`、`oas-sidebar`、`oas-container`、`oas-grid`、`oas-grid-item`、`oas-badge`、`oas-button-group`、`oas-icon`、`oas-kbd`、`oas-label`、`oas-link`、`oas-space`、`oas-visually-hidden`、`oas-tooltip`、`oas-popover`、`oas-config-provider`、`oas-app`、`oas-app-bar`、`oas-stepper`、`oas-stepper-panel`、`oas-highlight`、`oas-scheduler`、`oas-gantt`、`oas-barcode`、`oas-resource`、`oas-knob`、`oas-questionnaire`、`oas-bubble`、`oas-attachment`、`oas-attachment-group`、`oas-citation`、`oas-message-scroller`、`oas-marker`、`oas-message-row`、`oas-prompt-input`、`oas-titlebar`、`oas-traffic-lights`、`oas-statusbar`、`oas-statusbar-item`、`oas-inspector`、`oas-inspector-tabs`、`oas-inspector-section`、`oas-inspector-row`、`oas-action-bar`、`oas-action-bar-button`、`oas-action-bar-well`、`oas-statistic-well`、`oas-task-progress-well`、`oas-transport-well`、`oas-music-well`、`oas-message-actions`、`oas-tool-call`、`oas-swatch`、`oas-picker`、`oas-pull-refresh`、`oas-notice-bar`、`oas-image-group`、`oas-swipe-cell`、`oas-index-bar`、`oas-floating-panel`、`oas-schema-form`、`oas-map`、`oas-price`、`oas-submit-bar`、`oas-product-card`、`oas-member-card`、`oas-safe-area`、`oas-status-bar`、`oas-cart`、`oas-goods-list`、`oas-order-list`、`oas-order-card`、`oas-category`、`oas-ecard`、`oas-logistics`、`oas-goods-action`、`oas-coupon`、`oas-sku`、`oas-filter`、`oas-address`、`oas-invoice`、`oas-time-select`、`oas-matrix`、`oas-rank`、`oas-chips-input`、`oas-code-button`、`oas-search-bar`、`oas-rolling-text`、`oas-number-keyboard`、`oas-page-loading`。
- 非白名单调用直接抛错，不会静默降级。
- **运行时边界**：`@oas-ui/ssr` 发布产物（`dist/`）自身不依赖任何 `node:` 内置模块（仅一处 `process.env.NODE_ENV` 读取，Edge Runtime 均有 polyfill），但**运行时依赖 happy-dom 无 browser/edge 条件构建**——其实现静态引入约 14 个 Node 内置模块（`vm`/`crypto`/`stream`/`buffer` 等）与 CJS 的 `ws`，Edge bundler 直接打包会失败。Edge 部署属集成级工作（bundler alias/stub 或更换 DOM shim 实现），且需评估平台 CPU 预算（千行级 table 单次渲染实测 ~139 ms）；部署前必须先在目标平台实测。Node.js 是唯一一等支持的服务端运行时。
- 命令式组件（message / notification / toast / snackbar / loading-bar / confirm）由命令式 API 动态创建（`document.createElement` + 挂到浮动层），初始 DOM 中不存在实例，SSR 无意义——不纳入白名单，保持客户端专属；confirm 复用 `oas-modal` tag（已白名单），但 `confirm()` 调用本身仍是客户端行为。
- `oas-bottom-sheet`（移动端底部抽屉承载件）不在白名单：它是宿主受控的浮层容器（`open` 属性驱动显隐），SSR 场景由宿主模板内嵌初始结构（关闭态即空面板），组件以 `passive` 被动透传模式保证 SSR/客户端结构一致；服务端直出展开态没有意义，保持客户端专属。
- `oas-theme-editor`（开发工具组件，开发期主题编辑面板）SSR 意义低，不纳入白名单，保持客户端专属。
- **C 类 50 项分解（一）——31 个子件 + 5 个命令式 tag**：① `subcomponent` 31 项（如 `oas-menu-item` / `oas-dropdown-item` / `oas-dropdown-group` / `oas-toolbar-toggle` 及 `oas-swatch-group` 等）：无独立顶层 `renderToString` 入口（顶层直调抛非白名单错误），设计上由父件承载渲染。嵌套在 light DOM 中时按「是否已 upgrade 且 `shadowRoot` 非空」决定是否包嵌套 DSD，并非严格按白名单过滤——同目录入口顺带定义并已 upgrade 的子件（实测 `oas-menu` 下的 `<oas-menu-item>`）**会输出带自身指纹 meta 的嵌套 `<template>`**，未 upgrade / 无 shadow 的子件才按普通标记输出；升级时未覆写 `hydrate()` 的子件走基类回退全量 `render()`，不会报错残留。② `imperative` 5 个自定义元素 tag：`oas-message` / `oas-notification` / `oas-toast` / `oas-snackbar` / `oas-loading-bar`，由 JS API 动态创建，初始 DOM 不存在实例，不纳入 SSR；`confirm()` 同样只是客户端命令式函数（复用已白名单的 `oas-modal` tag，不是独立自定义元素 tag）。
- **C 类 50 项分解（二）——1 个开发工具 + 10 个 `client-only` + 3 个 `reason: 'pending'` 定态项**：`dev-tool` 1 项为 `oas-theme-editor`；`client-only` 10 项为 `oas-bottom-sheet`（宿主受控浮层容器，前文 `passive` 透传边界仍适用）、`oas-scanner` / `oas-signature` / `oas-image-picker` / `oas-image-cropper` / `oas-share-sheet` / `oas-curtain` / `oas-drag` / `oas-offline` / `oas-barrage`（宿主受控浮层，或本质依赖相机 / canvas / 本地文件与元素引用等浏览器运行时状态的组件，逐件理由见 `packages/ssr/src/not-ssr.ts` 的 `note`）；另有 **3 项源码 `reason` 标为 `'pending'` 但已定态归入 C 类**的 standalone：`oas-password-strength`（`for` 指向运行时密码输入框 DOM 引用、`scoreFn` 为函数字柄）、`oas-map-drill`（`loadLevel` 函数 property）、`oas-map-points`（`map` 元素引用 property）——它们不是「待转正 backlog」，A/B 候选均已清零。51 项完整集合 = 上述 31 + 5 + 1 + 10 + 3（= C 类 50）+ 下方 `enhancement` 1 项。覆盖对账由 `packages/ssr/src/whitelist-coverage.test.ts` 与 `scripts/ssr/matrix.mjs` 守卫：新增组件若既不在白名单、又未登记到 `NOT_SSR` 即红灯。
- `oas-table` / `oas-tree` / `oas-select` / `oas-transfer` / `oas-toggle-group` 的 `columns` / `data` / `options` / `items` 走 JSON attribute 声明式通道（property 赋值单向反射，非法 JSON 回退空态），SSR 快照含表头与数据行 / 树节点行 / 下拉选项 / 穿梭面板数据 / 按钮组。
- `oas-map` 的 `geojson` / `values` / `insets` 走同一 JSON attribute 声明式通道（property 赋值单向反射、保留原引用语义；非法 JSON 容错回空态 / 无数据），SSR 快照直出分区 path / 数值 title / bins 图例与插图小窗；投影 / 色阶 / 图例全部同步确定性渲染，SSR 段不挂 ResizeObserver（快照为默认 520 渲染帧，升级后按真实容器宽校正）、`oas-map-render` 事件 SSR 段无监听者；快照属性契约不被渲染期内部属性污染（`data-key` / `data-inset` 只存在于 shadow 内部）。`oas-map-drill`（`loadLevel` 函数字柄不可序列化）与 `oas-map-points`（`map` 为元素引用属性，SSR 快照无绑定对象；SSR 形态为空层，水合后随 `oas-map-render` 重定位）归入 `NOT_SSR` 的 C 类定态不 SSR（源码 `reason` 字段名虽为 `'pending'`，但按现行定态归属 C 类、非待办项）。
- commerce 与布局占位批次 14 件（commerce `price` / `submit-bar` / `product-card` / `member-card` / `cart` / `goods-list` / `order-list` / `order-card` / `category` / `ecard` / `logistics` / `goods-action` 与 layout `safe-area` / `status-bar`）：数据走纯 attribute 或 JSON attribute 声明式通道，全部有 `hydrate()` 真水合（复用 shadow root 与骨架、消费指纹 meta）。内嵌 `oas-price` 的五件（`submit-bar` / `product-card` / `cart` / `goods-list` / `order-card`）通过 `ssrNestedShadowTags` 把 shadow 内的价格子件也包成嵌套 DSD（带 `oas-price` 指纹），无 JS 时价格文本可见且升级后宿主高度不跳变。`cart` / `ecard` 的原生 input 同步 `checked` / `value` 属性，无 JS 即呈初值；`ecard` 互斥 radio `name`（自增 uid）按 `isSsrRuntime()` 闸门不进快照，upgrade 后 `update()` 补写恢复原生互斥。注意：价格组件未显式传 `locale` 时按 `<html lang>` 格式化金额，跨端快照一致场景建议显式传 `locale`；`goods-list` 的 `columns="auto"` / 缺省在 SSR 端按 `clientWidth=0` 回退 2 列轮转、升级后按真实容器宽与卡片高度分配（需零结构漂移时固定数值 `columns` 或锁定断点容器宽）；`logistics` 的 `steps.time` 建议带时区偏移以保证 `<time datetime>` 跨时区一致；`order-list` 订单卡走默认插槽 light DOM（可放 `oas-order-card` 嵌套递归序列化）。
- 交易/表单/工具收口 12 件（`coupon` / `sku` / `filter` / `address` / `invoice` / `time-select` / `matrix` / `rank` / `chips-input` / `code-button` / `search-bar` / `rolling-text`，原 `NOT_SSR` A 类候选至此全部清零、剩余 `NOT_SSR` 为 53 项）：全部有 `hydrate()` 真水合并同步确定性渲染。边界与语义：`coupon`（列表模式）只承诺关闭态直出（可见触发按钮与隐藏的弹层骨架 `hidden`、不建 portal；列表选中集是交互内存态、无 attribute 预选中通道，`selected` 属性仅用于卡片标记、不驱动列表选中，open 态直出不承诺）；`filter` 只承诺关闭态直出（可见触发/排序栏与隐藏的弹层面板骨架 `hidden`、不建 portal，open 态直出不承诺）；`sku` 只承诺显式 `layout="embedded"` 内嵌规格面板直出（内嵌价格带嵌套 `oas-price` DSD；`popup` 弹层形态不承诺）；`time-select` 建议显式传 `start-date` 固定日期锚点，未传时 SSR 按服务端本地当天日期出快照、upgrade 后按客户端本地当天日期重算（同 `relative-time` 时钟先例，跨时区/跨零点场景需显式 `start-date`）；`rolling-text` 快照为落目标档位的静止数字帧，翻滚动画升级后接管；`address` / `invoice` 使用 shadow 作用域固定 id 前缀（实例间各自 shadow 隔离且 SSR 无自增漂移），原生控件由共享助手在 `update()` 同步 `value` / `checked` / `<option selected>` / `<textarea>` 文本内容属性（`address` / `invoice` / `matrix` / `sku` 共用同一实现，`search-bar` 同步 `defaultValue`），无 JS 初值即可见且升级后 DOM 属性零漂移；`matrix` roving tabindex 按行值单遍计算避免重建后 tabindex 漂移；`code-button` 快照为初始未冷却态（SSR 不启计时器）；`search-bar` 快照为收起面板态、`value` 初值入 `<input>`，`history` / `hot` / `suggestions` 走插槽 light DOM 声明式通道。
- 条件 B 类收口 2 件（`number-keyboard` / `page-loading`，B 类候选清零、`NOT_SSR` 由 53 降为 51 项 = C 50 + enhancement 1）：均有最小 `hydrate()` 真水合。`number-keyboard`（方案甲）`random` 开态在 SSR 段经 `isSsrRuntime()` 跳过洗牌直出 `1–9–0` 自然序（两次渲染逐字节一致），upgrade 后由 `update()` 在客户端正常洗牌（每次客户端挂载真随机、SSR 不参与；外层 `.kb` 骨架节点复用不重建）；`page-loading`（方案甲）SSR 段按 `portal="off"` 语义原位直出 open 骨架（`mountOverlayPortal` 的 SSR 拒挂守卫使默认 `portal` 在服务端也原位输出 mask/panel/文案/进度/骨架），客户端 upgrade 后默认 `portal` 正常建立 portal 会话（fixed 视口坐标不变），`close()` / 断连即销毁回收；混合 DSD 页样本显式 `portal="off"` 避免全屏遮罩干扰同页其他组件。
**enhancement 独立形态（1 项，不走 DSD）：`oas-sidenav`**——它是唯一的非 DSD 可 SSR 条目（因此「未纳入白名单」不等于「只能客户端渲染」）。服务端在裸 Node 用纯渲染出口 `@oas-ui/ui/navigation/sidenav/render` 的 `renderSidenavHtml`（只返回内部 `<nav>` 子树）与 `renderSidenavStyleTag()`（返回带 `data-oas-sidenav-style` 的 `<style>`）直出 Light DOM 导航，宿主标签 `<oas-sidenav>` 连同 `items` / `value` / `expanded` / `label` attribute 一并输出；客户端加载 `@oas-ui/ui/navigation/sidenav`（或全量入口）后按 `data-items-sig` 数据签名原位接管，签名一致时**不重建 DOM、节点身份不变**。`renderToString('oas-sidenav', …)` 会抛非白名单错误：

```ts
import { renderSidenavHtml, renderSidenavStyleTag, type SidenavItem } from '@oas-ui/ui/navigation/sidenav/render'

declare const items: SidenavItem[]
declare const expanded: string[]

const label = '文档导航'
const jsonAttr = (value: unknown) => JSON.stringify(value).replace(/'/g, '&#39;')
const inner = renderSidenavHtml({ items, value: '/guide/getting-started', expanded, idPrefix: 'docs-nav', label })
const html =
  renderSidenavStyleTag() +
  `<oas-sidenav label="${label}" items='${jsonAttr(items)}' value="/guide/getting-started" expanded='${jsonAttr(expanded)}'>${inner}</oas-sidenav>`
void html
// html 作为服务端输出流中的原始 HTML 发送（不要经 v-html / innerHTML 期望 DSD 行为）；组件升级后接管交互
```

两个易漏点：① **服务端先注册条目图标**——`render` 子路径自身只保底 `chevron-down`，不拉整套图标集；若 `items` 用了 `icon` 名，须在服务端调用 `renderSidenavHtml` 前 `import '@oas-ui/icons/register'`（或按需 `registerIcon`）。因为 `data-items-sig` 只对条目与 id 前缀求哈希、不含图标注册表状态，若服务端漏注册图标导致 SSR 缺图标，客户端签名仍一致并原位保留 DOM，升级后也不会自动补上缺失图标。② **`label` 两端一致**——宿主 `<oas-sidenav label="…">` 与 `renderSidenavHtml({ label })` 传同一个值（不传时两端都用默认 `'Site navigation'`），否则升级时 `syncLabel` 会把 SSR 的 `aria-label` 改回默认文案；JSON 放入单引号 attribute 时用上面 `jsonAttr` 转义 `'`。纯 CSR 空标签 `<oas-sidenav items="…">` 首次连接也会用同一模板渲染（图标按客户端已注册图标查表）。

- 表单组件：下拉面板类组件（auto-complete / combobox / cascader / tree-select / mentions / date-picker / time-picker / color-picker）快照为关闭态（面板骨架不含弹出内容，浏览器 upgrade 后交互展开）；upload 快照为空态列表；textarea autosize 高度为未校正态（水合首帧后 rAF 校正）。
- 导航布局组件：浮层触发类（dropdown / context-menu / hover-card / command / tour / speed-dial）面板默认关闭、快照为触发器骨架（服务端直出 open 时含完整浮层）；menu / menubar / navigation-menu / toolbar 为可见菜单结构（子菜单默认收起）；layout 多 tag 组件（layout + header/sider/content/footer）走嵌套递归序列化，子组件 shadow 内容禁 JS 可见。
- 纯展示与框架容器组件：badge / button-group / icon / kbd / label / link / space / visually-hidden 纯展示组件快照直出完整视觉（badge 徽标数字、kbd 键帽拆分、space 宿主内联布局样式确定性写入）；tooltip / popover 浮层触发类默认关闭、快照为触发器 slot 原样 + 关闭态气泡骨架（content/title 文本同步，定位在触发时计算）；config-provider / app 框架级容器快照为子树原样 + 容器属性就位，嵌套子组件由嵌套递归序列化覆盖。
- 白名单收口九件：conversation `message-actions` / `tool-call`、form `swatch` / `picker`、feedback `pull-refresh` / `notice-bar`、data `image-group` / `swipe-cell`、navigation `index-bar`。快照结构全部由属性决定：picker 初始滚动位由 `value` 决定（无 JS 时列仍可原生滚动，但选中换算/回写不生效，快照只呈现初始选中位）、swipe-cell 内容层偏移 0 直出且宿主显式给 `open` 时 SSR 宽度 0 也不删除该属性（升级后按真实宽度校正）、index-bar 水合采纳快照分节/字母节点（header UID 稳定）、image-group 在 update 内同步收集子图；notice-bar 多条自动轮播时内容区 `aria-live="off"`（不打扰读屏），单条/reduced-motion 静态态为 `polite`；SSR 段无法感知 `prefers-reduced-motion`，多条 items 的快照恒为 `aria-live="off"`，升级后按真实偏好收敛。notice-bar 的 `scrollable` 模式在 SSR 段不物化内嵌 `<oas-marquee>`（渲染器只序列化宿主 light DOM）：快照保留默认插槽的 probe 单份投影，升级后再物化 marquee——否则「源份 + marquee 克隆份」会被当普通内容一起渲染（正文两遍、bar 高度翻倍、overflow 裁剪失效）。连接态计时器与 document/滚动/手势监听断开清理、重连重新登记清理；进行中手势不跨摘挂续传（按取消回弹、零事件）；单次交互只派发一次事件。
- 测量组件（affix / ellipsis / scroll-area）快照为未校正态（happy-dom 布局测量全 0），upgrade 首帧与快照一致，rAF 后按真实布局校正——这是闪动治理的设计语义。
- 真水合：upgrade 时跳过 shadow 重建（DOM 引用保持），只缓存节点并绑定事件 + 增量 update；快照结构不符时回退全量重渲染。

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
