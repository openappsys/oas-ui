---
description: 整包（最简单，注册全部组件）：cdn.js 是打包好的 IIFE 单文件，<script> 直接引入即可
---

# 快速开始

## 你大概率先撞上这两类硬问题

按钮和表单哪个库都有；真正拉开差距的是 Web Components 里最容易翻车的两件事，本库都做成了可落地的标准答案：

- **十万行级数据表**：虚拟滚动只渲染可视窗口行，滚动不卡、内存不随数据量线性上涨；需要时叠加逐行动态行高与列虚拟。→ [表格组件](/components/table) · [服务端窗口取数](/guide/windowed-data)
- **任意组件接服务端数据**：windowed（窗口切片）/ infinite（cursor 触底）/ server 行模型（分页排序筛选聚合）三套协议，组件管什么、宿主管什么、竞态如何兜底都写清楚。→ [数据获取配方](/guide/data-fetching)

状态怎么管、样式怎么隔离、性能怎么守住，同样有明确答案：[状态管理配方](/guide/state-management) · [设计 Token](/guide/tokens) · [主题与自定义](/guide/theming)。

## CDN 引入

**固定全量单文件（跨 v2.8.0 不变）**：`cdn.all.js` 是打包好的全量 11 族 IIFE 单文件（v2.7.3 起提供），`<script>` 直接引入即可：

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.all.js"></script>
<oas-button type="primary">Hello OAS-UI</oas-button>
```

::: warning v2.8.0 `cdn.js` 语义翻转预告（已公告，v2.7.3 当前尚未翻转）

- **当前 v2.7.3**：`dist/cdn.all.js`（固定全量）与 `dist/cdn.js` 同为全量 11 族 IIFE（同入口同管线构建，浏览器实测均注册 256 个自定义元素并内置 57 个图标）。
- **v2.8.0 起**：`dist/cdn.js` 将切换为**通用集**（= 全量 − `commerce` / `workbench` / `conversation` 三个场景族，即其余 8 族）；`dist/cdn.all.js` 继续固定全量 11 族。
- **为什么现在就要留意**：`https://unpkg.com/@oas-ui/ui@2/dist/cdn.js` 这类 `@2`（或 `latest`）浮动 URL 会在 v2.8.0 发布后自动拿到新版 `cdn.js`。用到 `commerce` / `workbench` / `conversation` 组件的全量页面，请在升级前把 `src` 改为 `dist/cdn.all.js`。
- **v2.8.0 迁移路径**：① 需要全量 → 改用 `dist/cdn.all.js`（v2.7.3 起即可切换，今天行为零变化）；② 只用通用 8 族 → 继续用 `dist/cdn.js`（无需动作，包体更小）；③ 用通用集加个别场景族 → 按迁移台账组合 `dist/cdn.js` + 所需 `dist/cdn/<族>.js`（如 `commerce.js` / `workbench.js` / `conversation.js`；场景族包不单独承担通用基座，不单独当通用全量页用）。结构化迁移说明见站点根 `/deprecations.json`（仓库 `docs/deprecations.json`）。

:::

**按族引入（体积与覆盖的折中）**：组件按功能分为 11 个族，每族一个独立 IIFE 文件（内置基座：运行时、config-provider/app 两件，以及 57 个内置图标注册，无需额外图标脚本）。主题编辑器 `theme-editor` 自 v2.7.3 起在族包中只随 `cdn/framework.js` 附带，10 个非 framework 族包不再内联（需要时再引入 `cdn/framework.js` 或 `@oas-ui/ui/framework/theme-editor` 子路径；全量单文件含 framework 族）：

下表列各族**代表组件**（每族另有基座与内部依赖顺带注册的组件，非完整 tag 枚举；完整覆盖以 `src/families/<族>.ts` 入口与各组件页为准）：

| 族包 | 覆盖组件（代表项） |
| --- | --- |
| `cdn/basic.js` | 基础：button、icon、tag、badge、space、divider、link、typography、button-group、label、kbd、compact、visually-hidden 等 |
| `cdn/layout.js` | 布局：layout、sidebar、container、grid、flex、splitter、scroll-area、masonry、aspect-ratio、safe-area、status-bar 等 |
| `cdn/form.js` | 表单：input、textarea、checkbox、radio、switch、segmented、slider、input-number、rate、select、auto-complete、combobox、cascader、tree-select、mentions、date-picker、time-picker、calendar、upload、transfer、color-picker、toggle-button、toggle-group、pin-input、dynamic-input、dynamic-tags、editable、form 等 |
| `cdn/feedback.js` | 反馈与浮层：tooltip、popover、hover-card、message、notification、toast、snackbar、backdrop、modal、drawer、popconfirm、alert、progress、loading-bar、spin、skeleton、empty、result、bottom-sheet、notice-bar、pull-refresh、offline、page-loading 等（`confirm()` 为复用 modal 的命令式函数，页面对应 confirm 文档） |
| `cdn/overlay.js` | 浮层包装与拖拽：share-sheet、curtain、drag 等 |
| `cdn/navigation.js` | 导航：menu、sidenav、dropdown、contextmenu、command、menubar、navigation-menu、toolbar、breadcrumb、anchor、back-top、tour、tabs、bottom-navigation、pagination、steps、stepper、affix、page-header、float-button、speed-dial、app-bar、index-bar 等 |
| `cdn/data.js` | 数据展示：table、map、tree、virtual-list、kanban、card、avatar、avatar-group、image、qrcode、watermark、collapse、descriptions、timeline、list、carousel、statistic、countdown、ellipsis、chart、code、equation、log、marquee、number-animation、gradient-text、comment、rolling-text、barrage 等（`oas-map-drill` / `oas-map-points` 不在全量/族包内，走独立 ESM 子路径） |
| `cdn/conversation.js` | 会话：bubble、attachment、message-scroller、marker、message-row、citation、prompt-input、message-actions、tool-call 等 |
| `cdn/commerce.js` | 电商：price、submit-bar、goods-action、coupon、sku、time-select、address、invoice、ecard、category、cart、goods-list、order-list、order-card、member-card、product-card、filter、search-bar、logistics 等 |
| `cdn/workbench.js` | 工作台构件：titlebar、statusbar、inspector、action-bar、floating-panel 等 |
| `cdn/framework.js` | 框架级：config-provider、app、theme-editor（族包中唯一附带 theme-editor 的族包） |

只用基础族：

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn/basic.js"></script>
<oas-button type="primary">Hello OAS-UI</oas-button>
```

再加一个反馈族（表单 + 消息提示的组合页）：

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn/basic.js"></script>
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn/form.js"></script>
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn/feedback.js"></script>
```

> **选型规则**：用到的组件 ≤ 2 个族时按族引族包（通常比单文件总包小）；用到 ≥ 3 个族时改用单文件总包更省——族包各自内联基座与图标，多族叠加后基座重复成本超过单文件的优势。总包选型：固定全量 11 族用 `cdn.all.js`；只用通用集（当前 `cdn.js`，v2.8.0 起正式切通用）用 `cdn.js`。

**按需引入单个组件**：用 esm.sh 的短路径（自动解析依赖），只注册你用到的那一个：

```html
<script type="module">
  import 'https://esm.sh/@oas-ui/ui@2/basic/button'
</script>
<oas-button type="primary">Hello OAS-UI</oas-button>
```

多个组件逐个短路径即可——**只下载用到的组件及其依赖链**（如 button 链基线实测 ≈ 22.8 KB gzip，含 core 运行时，以 `perf-baseline` 实测口径为准；ESM 按需模式**不含整套内置图标集**，用内置图名需 `import '@oas-ui/icons/register'`，见下；注意这与已内联 57 图标的 CDN IIFE 族包不同），未用到的组件零开销：

```html
<script type="module">
  import 'https://esm.sh/@oas-ui/ui@2/basic/button'
  import 'https://esm.sh/@oas-ui/ui@2/basic/tag'
</script>
```

> **CDN 路径入口说明**：组件目录下的 `oas-*.js` 是纯类定义（供打包器 tree-shaking），**不含注册副作用**；会执行 `customElements.define` 的是 `index.js`。CDN 直引请用上面的总包 `cdn.all.js` / `cdn.js`、族包或按需短路径（走 exports map 自动落到 `index.js`），**不要直引 `dist/basic/button/oas-button.js`**（按 URL 直取文件可加载类定义但不含注册副作用；按包裸导入也会落到非预期的 `./*` 映射路径）。

### CDN 切换组件内置文案（i18n）

CDN IIFE 暴露唯一一个 registry API：`OASUI.setLocale`。内置默认中文；切英文需动态 import 与 IIFE **同版本**的纯数据语言包（内部相对引用 `locales/en.js`），再把语言包对象交给 `setLocale`：

```html
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.js"></script>
<script type="module">
  // 英文：同版本纯数据 en.js（无 registry 副作用），成功后可缓存复用
  const en = await import('https://unpkg.com/@oas-ui/i18n@2/dist/en.js')
  OASUI.setLocale(en.default) // 已挂载组件即时刷新（popconfirm/empty/table 空态等）
  // 中文：内置默认包已注册，按名同步切回
  OASUI.setLocale('zh-CN')
</script>
```

只暴露 `setLocale` 一个入口（`loadLocale`/`t`/`onLocaleChange` 等不进 CDN 导出面）；语言包版本务必与 `@oas-ui/ui` 同版，避免「新组件 + 旧语言包」。完整做法（成功缓存/失败重试/慢响应竞态）可参考[官方模板 admin-pro/cdn](https://github.com/openappsys/oas-ui-templates) 的 `i18n.js`。

## 安装（npm / pnpm / yarn）

```bash
pnpm add @oas-ui/ui @oas-ui/theme
```

## 引入

全量引入（自动注册全部组件）：

```ts
import '@oas-ui/theme'
import '@oas-ui/ui'
```

按需引入单个组件：

```ts
import '@oas-ui/theme'
import '@oas-ui/ui/basic/button'
```

> 按需引入组件会**自动注册该家族的内置中文文案**（`@oas-ui/i18n` 默认语言包按家族切片，组件链只携带本族文案）；`@oas-ui/i18n` 整包入口行为不变，仍可整包引入。切换到其他语言用 `loadLocale` 按需加载，详见 [FAQ](./faq) 的 i18n 小节。

> 按需模式**不含内置图标全量集**（避免每个组件链背整套图标）。若用到**内置图标名**（如 `<oas-button icon="check">`、`<oas-icon name="close">`），额外 `import '@oas-ui/icons/register'` 一次即可（全量引入 `@oas-ui/ui` 已自动包含，无需手动）；仅用 `registerIcon` / `registerIconLibrary` / iconfont / slot 提供图标时无需引入。

React / Vue 中直接使用（渲染、属性、插槽内容两端均可；**事件监听见下方小节**）：

```tsx
// React：事件监听见下「React 事件监听」（原生 onoas-* 小写写法即可）
<oas-button type="primary" ref={btnRef}>按钮</oas-button>
```

```vue
<!-- Vue：@oas-click 直接监听自定义事件 -->
<oas-button type="primary" @oas-click="onClick">按钮</oas-button>
```

组件渲染与属性透传在 React / Vue / 原生三端均无需封装；事件统一由 `oas-*` CustomEvent 派发，**Vue 的 `@oas-click` 可直接监听；React 19 用原生 `onoas-*` 小写写法即可，camelCase 惯例需走可选桥接**（见下）。

### React 事件监听

**React 19 原生即可监听**：只有「`on` + 全小写字面量」的写法生效——`<oas-button onoas-submit={...}>` 能收到 `oas-submit`；符合 React 惯例的 camelCase 写法 `<oas-button onOasSubmit={...}>` 静默失效（自定义元素上该 prop 不会映射为 `oas-submit` 监听），且小写横线属性名对 TS/JSX 类型不友好，React 17/18 亦不适用。

```tsx
// React 19：原生写法，无需额外依赖
<oas-button type="primary" onoas-submit={(e) => console.log(e.detail.value)}>
  提交
</oas-button>
```

**可选工具包 `@oas-ui/react`（仓库内提供，不单独发布）**：需要 camelCase 惯例、类型安全或兼容 React 17/18 时，可用 hooks 桥接——源码见 `packages/react`（monorepo 内引用），未发布到 npm。

```tsx
import { useRef } from 'react'
import { useOasEvents } from '@oas-ui/react'

function Demo() {
  const btnRef = useRef<HTMLElement | null>(null)
  useOasEvents(btnRef, {
    'oas-submit': (detail) => console.log('提交', detail.value),
    'oas-cancel': () => console.log('取消'),
  })
  return (
    <oas-button type="primary" ref={btnRef}>
      提交
    </oas-button>
  )
}
```

单事件场景用 `useOasEvent<Detail>(ref, 'oas-submit', handler)`。两个 hook 都会在重渲染后自动走最新闭包、在卸载时自动解绑；事件名必须带 `oas-` 前缀。完整说明见 `packages/react/README.md`。

**能力子包（两套主路径约定并存，按组件区分）**：以下 5 个组件有独立能力子路径，但**主路径入口是否默认含能力分两类**——`tabs` / `modal` / `popover` / `color-picker` 的主路径默认已含对应能力（与全量入口 `@oas-ui/ui`、CDN 族包一致，纯核瘦身才改引 `/core`）；**`table` 的主路径只含基础表格**，行内编辑需补引 `table/edit`：

| 组件 | 主路径（`@oas-ui/ui/<组>/<组件>`）默认形态 | 纯核瘦身入口（`/core`） | 单独能力子路径（配合 `/core` 补引；table 为按需必补） |
| ---- | ---------------- | ----------------------- | ----------------------- |
| `oas-table` | 基础表格（**不含**行内编辑） | 无（旧 `data/table/core` 别名已于 v2.6.5 移除） | `@oas-ui/ui/data/table/edit`（行内编辑：`editable` / `editor` / `actions`） |
| `oas-tabs` | 已含 manager：双击重命名 / 右键菜单 / 拖拽排序（`editable` / `context-menu` / `sortable`） | `@oas-ui/ui/navigation/tabs/core` | `@oas-ui/ui/navigation/tabs/manager` |
| `oas-modal` | 已含 prompt：输入确认（`modal.prompt()`） | `@oas-ui/ui/feedback/modal/core` | `@oas-ui/ui/feedback/modal/prompt` |
| `oas-popover` | 已含 contextmenu：右键光标定位 / 触屏长按 / `placement`·`size` 断点简写 | `@oas-ui/ui/feedback/popover/core` | `@oas-ui/ui/feedback/popover/contextmenu` |
| `oas-color-picker` | 已含 designer：2D 色域 / 渐变设计器（`mode="gradient"`） | `@oas-ui/ui/form/color-picker/core` | `@oas-ui/ui/form/color-picker/designer` |

```ts
// table：主路径即基础形态，行内编辑显式补 table/edit（table/core 别名已移除，不要再用）
import '@oas-ui/ui/data/table'
import '@oas-ui/ui/data/table/edit'

// tabs / modal / popover / color-picker：主路径已默认带能力；需要纯核瘦身时改引各自 /core
import '@oas-ui/ui/navigation/tabs' // 默认含 manager；纯核改为 '@oas-ui/ui/navigation/tabs/core'
```

旧别名 `@oas-ui/ui/data/table/core` 的迁移：改为 `@oas-ui/ui/data/table`（需要行内编辑时再补 `@oas-ui/ui/data/table/edit`）。能力包采用 import 即注册，晚补引的能力对已挂载的组件元素也会补齐（引入顺序灵活）。全量入口 `@oas-ui/ui` 与 CDN 总包/族包均已内含这些能力，无需额外引用。

> 想看实际效果？仓库里有搭配使用 React / Vue 的 [Playground](https://github.com/openappsys/oas-ui/tree/main/packages/playground)，在 `packages/playground` 目录下 `pnpm dev:react` / `pnpm dev:vue` 即可本地运行（或在仓库根目录用 `pnpm --filter @oas-ui/playground dev:react`）。

## 浏览器基线

现代浏览器 evergreen 版本：Chrome / Edge / Firefox / Safari 最新两个大版本。其中：

- **Chrome / Edge（Chromium）**：全量 e2e 覆盖
- **Firefox**：实测覆盖（slider 轨道等 Firefox 专有伪元素已适配）
- **Safari ≥ 16.4**：WebKit 引擎实测；Declarative Shadow DOM 需 16.4+，实心态用色（`color-mix`）需 16.2+

## 主题切换

```html
<html data-theme="dark">
  <!-- 切换为暗色主题 -->
</html>
```

三套内置主题：`light` / `dark` / `high-contrast`，自定义见[主题指南](./theming)。

> **自定义 CSS 不会自动跟主题**：组件内部变量会随 `data-theme` 切换，但你自己写的样式必须引用 `var(--oas-color-*)` 才会跟着变。最常见的坑是页面 body 没显式设底色，切暗色后组件全暗、页面仍是浏览器默认白底：

> ```css
> body {
>   background: var(--oas-color-bg);
>   color: var(--oas-color-text-primary);
> }
> ```

## 事件约定（重要）

**所有组件事件都带 `oas-` 前缀**：`oas-change`、`oas-select`、`oas-input`、`oas-close` 等（各组件 API 表的「事件」小节列出完整清单与触发时机）。这是刻意设计——Web Components 的事件默认会冒泡到 window，无前缀的 `change`/`select` 会与原生事件及宿主框架的合成事件互相污染；前缀让来源一目了然。

```ts
// 正确：oas- 前缀
menu.addEventListener('oas-select', (e) => console.log(e.detail))

// 错误：永远收不到（常见首坑）
menu.addEventListener('select', (e) => console.log(e.detail))
```

受控组件（switch / radio-group / checkbox-group / slider / input-number 等）在用户交互后会把最新值**写回宿主属性**（如 `value` / `checked`），`el.getAttribute('value')` 可直接读取，与 `oas-change` 事件的 `detail.value` 一致。

## SSR

服务端渲染环境请参考 [SSR 边界策略](./ssr)：组件库副作用导入只应在客户端执行。

更多集成常见问题（`::part()` 定制陷阱、事件触发时机等）见 [FAQ](./faq)。
