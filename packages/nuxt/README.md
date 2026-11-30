# @oas-ui/nuxt

## <a id="zh"></a> 中文 | [English](#en)

OAS-UI 的 Nuxt 3/4 module —— 组件注册、isCustomElement、theme CSS 与 SSR helper 一站配齐。

### 安装

```bash
pnpm add @oas-ui/nuxt @oas-ui/ui @oas-ui/ssr @oas-ui/theme
```

> peer 范围：`@nuxt/kit` 为 `^3.16.0 || ^4.0.0`。仓库内 Nuxt 4 fixture（`packages/ssr/fixtures/nuxt`）
> 以 `--frozen-lockfile` 安装并跑通生产构建 + e2e，等于在真实 Nuxt 4 工程里证明该 peer 可满足；
> `@nuxt/schema` 仅用于类型（`NuxtModule`），登记为同范围的 optional peer（Nuxt 3/4 自带）。

### 用法

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@oas-ui/nuxt'],
})
```

module 自动完成四件事：

1. **Vue isCustomElement**：setup 阶段写入 `nuxt.options.vue.compilerOptions.isCustomElement`（Nuxt 4 实际读取的位置），并保留 `vite:extendConfig` 钩子兼容早期 Nuxt 3；`oas-*` 前缀与既有配置合并，Vue 不再把 `oas-*` 当组件解析、不再告警
2. **theme CSS 注入**：`@oas-ui/theme` 自动追加到 `nuxt.options.css`（DSD 快照引用的 `--oas-*` token 全局可用）；可用 `oasUi: { theme: false }` 关闭或传自定义 CSS 入口
3. **SSR helper 自动导入（server-only）**：`renderOasToString` / `useOasRender`（来自 `@oas-ui/nuxt/ssr`）经 `addServerImports` 注册，只在 server/api 等 Nitro 上下文免 import 直接调用——不进客户端 bundle（`@oas-ui/ssr` 依赖 happy-dom，进客户端即崩溃）。Vue 页面与 server components 不在覆盖范围，需显式 `import { renderOasToString } from '@oas-ui/nuxt/ssr'`
4. **客户端组件注册**：内置 `.client` 插件在应用挂载前 `import('@oas-ui/ui')` 完成全量注册——模板直写 `<oas-*>` 即可 upgrade（对齐 `@oas-ui/next` 的 `OasRegistry` 语义）。需要按需注册时设 `oasUi: { clientRegister: false }` 并自写 `.client` 插件

```ts
// server/api/ssr-demo.ts（renderOasToString 已自动导入）
export default defineEventHandler(async () => {
  const button = await renderOasToString('oas-button', { type: 'primary' }, '提交')
  const empty = await renderOasToString('oas-empty', { description: '暂无数据' }, '', {
    locale: 'zh-CN',
  })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

也可显式导入（Vue 页面 / server components 的唯一方式）：

```ts
import { renderOasToString } from '@oas-ui/nuxt/ssr'
```

> **SSR（DSD）接入边界（实测口径）**：DSD 快照只能在 **Nitro 原样 HTML 路由**（上例，响应不经过
> Vue 水合）或独立 HTML 页面里获得完整收益；把 `renderOasToString` 的输出经 `v-html` 塞进 Vue
> 页面与 Vue 水合本质冲突（不可行，见文档站「SSR 边界策略」Nuxt 节的三种症状与可行配方）。
> 模板直写 `<oas-*>` 的页面是纯 CSR（无 DSD），由第 4 点的内置插件完成注册升级。
> 进程级副作用声明：`renderOasToString` 首次调用会装载 happy-dom DOM shim 到 `globalThis`
> （`@oas-ui/ssr` 的既有行为）——若同进程还服务 Vue 页面，shim 先于首个 Vue 页渲染装载会让
> vue-router 误判浏览器环境（`history is not defined`，Nuxt 4.7 实测仍复现）；生产接入用
> worker / 子进程隔离（fixture 的 `server/dsd-worker.mjs` 即此做法）。

### 相关包

| 包 | 作用 |
| --- | --- |
| `@oas-ui/ssr` | 服务端 DSD 渲染引擎 |
| `@oas-ui/theme` | 设计 token（CSS 变量） |

## <a id="en"></a> [中文](#zh) | English

`@oas-ui/nuxt` — the Nuxt 3/4 module for OAS-UI: component registration, isCustomElement, theme CSS and the SSR helper in one setup.

### Install

```bash
pnpm add @oas-ui/nuxt @oas-ui/ui @oas-ui/ssr @oas-ui/theme
```

> Peer range: `@nuxt/kit` is `^3.16.0 || ^4.0.0`. The in-repo Nuxt 4 fixture (`packages/ssr/fixtures/nuxt`)
> installs with `--frozen-lockfile` and passes the production build + e2e, which proves this peer is
> satisfiable in a real Nuxt 4 project; `@nuxt/schema` is type-only (`NuxtModule`) and registered as an
> optional peer with the same range (Nuxt 3/4 ships it).

### Usage

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@oas-ui/nuxt'],
})
```

The module does four things automatically:

1. **Vue isCustomElement**: setup writes `nuxt.options.vue.compilerOptions.isCustomElement` (the location Nuxt 4 actually reads) and keeps the `vite:extendConfig` hook for early Nuxt 3; the `oas-*` prefix is merged with existing config, so Vue no longer parses `oas-*` as components or warns about them
2. **theme CSS injection**: `@oas-ui/theme` is appended to `nuxt.options.css` automatically (making `--oas-*` tokens referenced by DSD snapshots globally available); disable with `oasUi: { theme: false }` or pass a custom CSS entry
3. **SSR helper auto-import (server-only)**: `renderOasToString` / `useOasRender` (from `@oas-ui/nuxt/ssr`) are registered via `addServerImports`, callable without an import only in Nitro contexts (server/api etc.) — they never enter the client bundle (`@oas-ui/ssr` depends on happy-dom; shipping it to the browser crashes the page). Vue pages and server components are NOT covered — use an explicit `import { renderOasToString } from '@oas-ui/nuxt/ssr'` there
4. **Client component registration**: a built-in `.client` plugin runs `import('@oas-ui/ui')` before the app mounts, registering every component (the `@oas-ui/next` `OasRegistry` equivalent) — `<oas-*>` tags written directly in templates upgrade in place. Set `oasUi: { clientRegister: false }` and write your own `.client` plugin for selective registration

```ts
// server/api/ssr-demo.ts (renderOasToString auto-imported)
export default defineEventHandler(async () => {
  const button = await renderOasToString('oas-button', { type: 'primary' }, 'Submit')
  const empty = await renderOasToString('oas-empty', { description: 'No data' }, '', {
    locale: 'en',
  })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

Or import explicitly (the only option in Vue pages / server components):

```ts
import { renderOasToString } from '@oas-ui/nuxt/ssr'
```

> **SSR (DSD) integration boundary (measured)**: DSD snapshots only pay off in **Nitro raw-HTML
> routes** (above — the response never goes through Vue hydration) or standalone HTML pages.
> Piping `renderOasToString` output into a Vue page via `v-html` conflicts with Vue hydration by
> design (not viable — see the three symptoms and the viable recipes in the Nuxt section of the
> SSR guide on our docs site). Pages that write `<oas-*>` directly are plain CSR (no DSD), with
> registration handled by the built-in plugin from point 4.
> Process-level side-effect note: the first `renderOasToString` call mounts a happy-dom DOM shim
> onto `globalThis` (existing `@oas-ui/ssr` behavior) — if the same process also serves Vue pages
> and the shim lands before the first Vue render, vue-router misdetects a browser environment
> (`history is not defined`, still reproduced on Nuxt 4.7); isolate with a worker / subprocess in
> production (the fixture's `server/dsd-worker.mjs` does exactly this).

### Related packages

| Package | Purpose |
| --- | --- |
| `@oas-ui/ssr` | Server-side DSD rendering engine |
| `@oas-ui/theme` | Design tokens (CSS variables) |
