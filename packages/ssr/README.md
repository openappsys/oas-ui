# @oas-ui/ssr

## <a id="zh"></a> 中文 | [English](#en)

OAS-UI 服务端渲染（SSR）包 —— 在 Node 环境将组件渲染为 Declarative Shadow DOM（DSD）静态快照，首屏不依赖 JS 即可呈现结构与样式，水合（upgrade）后组件接管交互。

### 安装

```bash
pnpm add @oas-ui/ssr
```

### 使用

```ts
import { renderToString } from '@oas-ui/ssr'

const html = await renderToString('oas-button', { type: 'primary' }, '提交', { locale: 'zh-CN' })
// <oas-button type="primary"><template shadowrootmode="open">…</template>提交</oas-button>
```

`@oas-ui/ssr` 另导出只读常量 `SSR_SNAPSHOT_VERSION`（当前 `'1'`，与快照内嵌 `data-oas-ssr-v` 一致，裸 Node 安全），供宿主构造缓存键。

支持按需（单组件 / 部分 / 全部）渲染，首屏无 JS 样式闪现。`locale` 支持内置语言名子集 `zh-CN` / `zh-Hant` / `en` / `ja` / `ko` / `de` / `fr` / `es` / `pt`（指向 `pt-BR` 的兼容别名） / `pt-BR` / `ru` / `ar` / `hi` / `th` / `uk` / `he` / `fa`（ar/he/fa 为 RTL，并接受 BCP 47 别名，如 `zh-TW` → `zh-Hant`、`en_US` → `en`；按需装载语言包）；类型为 `RenderLocale | (string & {})`，自定义 locale 名无需断言。未注册 locale 会 devWarn 一次并回退 `en`。**自定义语言包建议在首次 `renderToString` 之后再 `registerLocale()`** 并按名传入（首次渲染会安装 DOM shim 并装载 registry，宿主无需自管装载顺序）——`@oas-ui/i18n` 主入口本身裸 Node 安全（仅依赖翻译器核心，可直接 import 与 `registerLocale()`）；需要 DOM 环境（`class extends HTMLElement`，裸 Node 求值会抛 `HTMLElement is not defined`）的是 `@oas-ui/core` / `@oas-ui/ui` 主入口与组件模块。devWarn 在 `NODE_ENV=production` 下静默。详见文档站 SSR 指南。

### 性能与宿主侧缓存

嵌套 DSD 采用**单遍序列化**：light DOM 里每个子组件的 shadow 内容只序列化一次、直接拼进输出字符串，不经临时 `<template>` 元素重解析；渲染器保持无状态纯函数——**库不内置片段缓存与进程/worker 池**（避免跨请求串数据与陈旧快照），编排属宿主职权。

高并发/大片段场景可在宿主侧做轻量记忆化（容量上限的 `Map`，或接 `lru-cache`）：

```ts
import { renderToString, SSR_SNAPSHOT_VERSION } from '@oas-ui/ssr'
import type { RenderToStringOptions } from '@oas-ui/ssr'
import { getLocaleName } from '@oas-ui/i18n'

const cache = new Map<string, string>() // 宿主侧缓存（生产环境可换 lru-cache）

async function cachedRenderToString(
  tag: string,
  attrs: Record<string, string> = {},
  slotHTML = '',
  opts: RenderToStringOptions = {},
  // 跨部署持久缓存（Redis / CDN / KV）必传：应用构建 ID / CI commit SHA / @oas-ui/ui 版本；
  // 纯进程内 Map 缓存重启即失效，可留默认空串
  cacheNamespace: string = '',
): Promise<string> {
  // locale 只进缓存键，绝不回写 opts：未传 opts.locale（含空串）走全局 translator，
  // 保留 registerDefaultMessages() 叠加与宿主同名语言包定制
  const locale = opts.locale || getLocaleName()
  // 键 = 部署命名空间 + 快照格式版本 + tag + 属性序列 + slotHTML + 实际生效 locale；
  // SSR_SNAPSHOT_VERSION 直接引用导出常量（对应 data-oas-ssr-v），无需硬编码字面量
  const key = JSON.stringify([cacheNamespace, SSR_SNAPSHOT_VERSION, tag, attrs, slotHTML, locale])
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const html = await renderToString(tag, attrs, slotHTML, opts)
  if (cache.size >= 500) cache.delete(cache.keys().next().value!) // 简易上限淘汰，生产建议 LRU
  cache.set(key, html)
  return html
}
```

要点（两层缓存版本契约）：

- 缓存键必须包含 `tag` + 属性序列 + `slotHTML` + **实际生效 locale** + 快照版本（`data-oas-ssr-v`）；属性顺序影响输出字节，键用序列化顺序或规范化排序。跨部署持久缓存另需部署命名空间 `cacheNamespace`（见下条 ②）。
- **不要把仅用于缓存键的 `locale` 回写进 `opts`**：未传 `opts.locale`（含空串）走全局 translator（保留 `registerDefaultMessages()` 叠加与宿主同名语言包定制）；显式传 `locale` 走临时 `config-provider`（内置 `zh-CN` 会装载内置整包、覆盖宿主同名注册）——两者语义不同。需要按请求钉死语言时，应在请求入口显式传 `opts.locale`。
- `opts.locale` 须为内置语言名或**已注册**的自定义 locale 名：未注册名会回退 `en`，在注册之前不要缓存该请求名（否则注册后仍命中旧的回退缓存）。
- ① 进程内缓存键里的快照版本直接引用导出常量 `SSR_SNAPSHOT_VERSION`——它标识 DSD 快照/水合协议格式版本（输出内嵌 `data-oas-ssr-v`），无需硬编码 `'1'`，库升级递增时自动跟随。
- ② **跨部署持久缓存（Redis / CDN / KV）必须传入 `cacheNamespace`**（如应用构建 ID `process.env.BUILD_ID`、CI commit SHA 或 `@oas-ui/ui` 版本）：组件 patch/minor 升级不改变 `SSR_SNAPSHOT_VERSION`，但可能改变组件模板、样式、文案或 light DOM 同步结果——只按格式版本作键会跨部署命中陈旧 HTML。纯进程内 `Map` 缓存重启即失效，`cacheNamespace` 可留空。
- 时间相关组件（`oas-relative-time` / `oas-countdown` / `oas-calendar` / `oas-date-picker` / `oas-gantt` / `oas-scheduler`）不要缓存，或按时间粒度分桶。

### Declarative Shadow DOM polyfill（`@oas-ui/ssr/polyfill`）

响应 HTML 里的 `<template shadowrootmode>` 由浏览器**文档解析期**消费：Chromium / Firefox / WebKit 现代版本均原生支持，无需 polyfill。需要本子路径的只有两种情况：**旧引擎**，以及**运行期注入**（`innerHTML` / `insertAdjacentHTML` 注入 SSR 快照——任何引擎的片段解析都不会自动附加声明式 shadow root，且快照模板会作为惰性元素残留）。

```ts
// 顺序契约：polyfill 必须先于组件注册求值，组件 upgrade 才能按 SSR 指纹真水合
import '@oas-ui/ssr/polyfill'
import '@oas-ui/ui'
```

模块求值即扫描并挂载整份文档内的 DSD 模板（文档仍在解析时等 `DOMContentLoaded`）；递归处理嵌套 DSD、支持 `open` / `closed`、幂等（已挂载的模板被移除，二次执行零命中），宿主已有 shadow root 时只清理残留模板、不覆盖已有内容。

运行期注入的场景可手动机注（原生支持片段解析的引擎需要 `force`）：

```ts
import { hydrateDeclarativeShadowRoots } from '@oas-ui/ssr/polyfill'

container.innerHTML = ssrSnapshotHtml
hydrateDeclarativeShadowRoots(container, { force: true }) // => 是否真的挂载了 shadow root
```

`isDeclarativeShadowDomSupported()` 是**片段解析**能力探测（结果模块级缓存）：返回 `true` 时 `hydrateDeclarativeShadowRoots` 直接 no-op（该引擎注入时已自动挂载）。探测不写页面、不刷控制台警告。

> **验收 fixture（不随本包分发）**：仓库内 `packages/ssr/fixtures/{next,nuxt}` 是 Next.js / Nuxt 生产构建 + 真实浏览器验收用例，独立 `package.json` / lockfile 安装与构建，不在 npm `files` 内，也不属于根 workspace。使用本包做真实框架接入时，`@oas-ui/ssr` 首次渲染会安装 happy-dom 全局 DOM shim；**不要与框架 SSR 共用同一进程**（会改变框架的环境探测），请放到 worker / 子进程或独立服务。

### 相关包

| 包 | 作用 |
| --- | --- |
| `@oas-ui/ui` | 组件库主包 |
| `@oas-ui/next` | Next.js（App Router）集成 |
| `@oas-ui/nuxt` | Nuxt 3/4 module 集成 |

## <a id="en"></a> [中文](#zh) | English

`@oas-ui/ssr` — the server-side rendering (SSR) package of OAS-UI. Renders components to static Declarative Shadow DOM (DSD) snapshots on Node. Structure and styles are visible on first paint without JavaScript; interactivity is taken over after hydration (upgrade).

### Install

```bash
pnpm add @oas-ui/ssr
```

### Usage

```ts
import { renderToString } from '@oas-ui/ssr'

const html = await renderToString('oas-button', { type: 'primary' }, '提交', { locale: 'zh-CN' })
// <oas-button type="primary"><template shadowrootmode="open">…</template>提交</oas-button>
```

The package also exports a read-only constant `SSR_SNAPSHOT_VERSION` (currently `'1'`, matching the embedded `data-oas-ssr-v`; safe to import in bare Node) for building host-side cache keys.

Supports on-demand rendering (single / partial / all components) with no style flash on first paint. `locale` accepts the built-in subset plus any custom name (`RenderLocale | (string & {})`); register a custom pack with `registerLocale()` **after** the first `renderToString` call as a best practice (the first render installs the DOM shim and loads the registry, so you don't manage the ordering yourself) — the `@oas-ui/i18n` main entry itself is bare-Node safe (it depends only on the translator core; importing it and calling `registerLocale()` work without a DOM); what needs a DOM (`class extends HTMLElement`, which throws `HTMLElement is not defined` in bare Node) is the `@oas-ui/core` / `@oas-ui/ui` main entries and component modules. Unregistered locales warn once (`devWarn` is silent under `NODE_ENV=production`) and fall back to `en`. See the SSR guide on our docs site.

### Performance and host-side caching

Nested DSD is serialized in a **single pass**: each child component's shadow content is serialized exactly once and concatenated straight into the output string, with no temporary `<template>` round-trip. The renderer stays a stateless pure function — **the library ships no fragment cache and no process/worker pool** (avoiding cross-request data leaks and stale snapshots); orchestration is the host's job.

For high-concurrency / large-fragment workloads, add lightweight memoization on the host side (a capacity-bounded `Map`, or `lru-cache`):

```ts
import { renderToString, SSR_SNAPSHOT_VERSION } from '@oas-ui/ssr'
import type { RenderToStringOptions } from '@oas-ui/ssr'
import { getLocaleName } from '@oas-ui/i18n'

const cache = new Map<string, string>() // host-side cache (use lru-cache in production)

async function cachedRenderToString(
  tag: string,
  attrs: Record<string, string> = {},
  slotHTML = '',
  opts: RenderToStringOptions = {},
  // Required for cross-deployment persistent caches (Redis / CDN / KV): app build ID /
  // CI commit SHA / @oas-ui/ui version. A plain in-process Map resets on restart —
  // the default empty string is fine there.
  cacheNamespace: string = '',
): Promise<string> {
  // The locale goes into the cache key only — never write it back into opts:
  // without opts.locale (empty string included) the call uses the global
  // translator, preserving registerDefaultMessages() and host-registered
  // same-name locale overrides.
  const locale = opts.locale || getLocaleName()
  // Key = deploy namespace + snapshot format version + tag + attribute sequence +
  // slotHTML + effective locale. Reference the exported SSR_SNAPSHOT_VERSION
  // (it maps to data-oas-ssr-v) instead of hard-coding the literal.
  const key = JSON.stringify([cacheNamespace, SSR_SNAPSHOT_VERSION, tag, attrs, slotHTML, locale])
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const html = await renderToString(tag, attrs, slotHTML, opts)
  if (cache.size >= 500) cache.delete(cache.keys().next().value!) // simple capacity eviction
  cache.set(key, html)
  return html
}
```

Rules (the two-layer cache versioning contract):

- The cache key must include `tag` + attribute sequence + `slotHTML` + the **effective locale** + the snapshot version (`data-oas-ssr-v`); attribute order affects output bytes — key by serialization order or a normalized sort. Cross-deployment persistent caches additionally need the deploy namespace `cacheNamespace` (see rule ② below).
- **Do not write the key-only `locale` back into `opts`**: without `opts.locale` (empty string included) the call uses the global translator (preserving `registerDefaultMessages()` overlays and host-registered same-name locale packs); passing an explicit `locale` goes through a temporary `config-provider` (built-in `zh-CN` loads the built-in full pack, overriding a host's same-name registration) — the two paths have different semantics. Pin the language per request by passing `opts.locale` explicitly at the request entry.
- `opts.locale` must be a built-in language name or a **registered** custom locale name: unregistered names fall back to `en`, so do not cache under a request name before registering it (otherwise the stale fallback entry keeps being served after registration).
- ① For in-process caches, reference the exported `SSR_SNAPSHOT_VERSION` constant directly — it identifies the DSD snapshot/hydration protocol format version (embedded as `data-oas-ssr-v`), so no hard-coded `'1'` and no manual bump tracking when the library increments it.
- ② **Cross-deployment persistent caches (Redis / CDN / KV) must pass a `cacheNamespace`** (e.g. the app build ID `process.env.BUILD_ID`, the CI commit SHA, or the `@oas-ui/ui` version): component patch/minor upgrades do not change `SSR_SNAPSHOT_VERSION`, but they may change component templates, styles, copy, or light DOM sync results — keying only by the format version serves stale HTML across deployments. A plain in-process `Map` resets on restart, so `cacheNamespace` can stay empty there.
- Do not cache time-dependent components (`oas-relative-time` / `oas-countdown` / `oas-calendar` / `oas-date-picker` / `oas-gantt` / `oas-scheduler`), or bucket by time granularity.

### Declarative Shadow DOM polyfill (`@oas-ui/ssr/polyfill`)

`<template shadowrootmode>` in the response HTML is consumed by the **document parser**: modern Chromium / Firefox / WebKit all support it natively, no polyfill needed. This subpath is for two cases only: **older engines**, and **runtime injection** (`innerHTML` / `insertAdjacentHTML` with an SSR snapshot — fragment parsing never attaches declarative shadow roots in any engine, and the templates stay behind as inert elements).

```ts
// Ordering contract: the polyfill must evaluate before component registration,
// so upgrade can hydrate the SSR snapshot by fingerprint
import '@oas-ui/ssr/polyfill'
import '@oas-ui/ui'
```

Module evaluation scans and mounts every DSD template in the document (defers to `DOMContentLoaded` if the document is still parsing); nested DSD is handled recursively, `open` / `closed` are supported, and it is idempotent (mounted templates are removed, a second run finds nothing). If a host already has a shadow root, only the leftover template is removed — existing content is never overwritten.

For runtime injection you can call it explicitly (engines with fragment-level DSD need `force`):

```ts
import { hydrateDeclarativeShadowRoots } from '@oas-ui/ssr/polyfill'

container.innerHTML = ssrSnapshotHtml
hydrateDeclarativeShadowRoots(container, { force: true }) // => whether a shadow root was mounted
```

`isDeclarativeShadowDomSupported()` probes **fragment-level** DSD (cached per module): when it returns `true`, `hydrateDeclarativeShadowRoots` is a no-op because the engine already attached the root on injection. The probe writes no DOM and logs no console warnings.

> **Acceptance fixtures (not shipped with this package)**: `packages/ssr/fixtures/{next,nuxt}` in the repository are Next.js / Nuxt production-build + real-browser checks with their own `package.json` / lockfiles, outside the npm `files` list and outside the root workspace. When integrating with a framework's SSR, note that the first `@oas-ui/ssr` render installs a happy-dom global DOM shim; **do not share the process with framework SSR** (it changes the framework's environment detection) — render in a worker, child process, or dedicated service.

### Related packages

| Package | Purpose |
| --- | --- |
| `@oas-ui/ui` | Main UI library |
| `@oas-ui/next` | Next.js (App Router) integration |
| `@oas-ui/nuxt` | Nuxt 3/4 module integration |
