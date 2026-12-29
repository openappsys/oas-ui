---
description: "OAS-UI is a Web Components library: components register custom elements, Shadow DOM and events at runtime in the browser. The following boundaries apply in SSR / static-generation environments."
---

# SSR Boundaries

OAS-UI is a Web Components library: components register custom elements,
Shadow DOM and events at runtime in the browser. The following boundaries apply
in SSR / static-generation environments.

## Core rule

::: danger Do not import the component library entry during server-side rendering
The library entry `@oas-ui/ui` calls `customElements.define` and DOM APIs,
which throw in Node (no DOM), e.g. `HTMLElement is not defined`.
:::

## DSD route (progressive enhancement)

The SSR strategy is Declarative Shadow DOM (DSD), shipped as a first-class capability: the server outputs
the static structure plus styles inside `<template shadowrootmode="open">`, and
the browser's custom element upgrade takes over interactivity afterwards.

Shipped capabilities:

- The base class `OASElement` reuses an existing declarative shadow root: when
  the element already has a shadow root attached by
  `<template shadowrootmode="open">` before upgrade, the constructor reuses it
  instead of calling `attachShadow` (which would throw `NotSupportedError` and
  break the component).
- The `@oas-ui/ssr` renderer has landed: it boots a minimal DOM shim on
  happy-dom in Node, registers the component classes, renders per input, and
  serializes the shadow snapshot as DSD, returning the full host HTML string
  (see "Server rendering").
- True hydration: on upgrade the component detects the DSD snapshot fingerprint,
  skips the shadow rebuild, and only caches nodes, binds events, plus runs
  incremental `update()`. If the fingerprint version attribute (`data-oas-ssr-v`)
  is missing or differs from the runtime `SSR_SNAPSHOT_VERSION`, or the snapshot
  structure mismatches, it falls back to a full re-render (correctness first).
- A declarative data channel for data components: table / tree / select /
  transfer / toggle-group take `columns` / `data` / `options` / `items` through
  the JSON attribute channel (property assignment reflects to the attribute in
  one direction; invalid JSON falls back to the empty state), and the SSR
  snapshot serializes the header and data rows / tree node rows / dropdown
  options / shuttle panel data / button groups.
- Form components (DSD whitelisting): input / textarea / checkbox /
  radio / switch / slider / input-number / rate / auto-complete / combobox /
  cascader / tree-select / mentions / date-picker / time-picker / calendar /
  upload / color-picker / toggle-button / toggle-group / pin-input /
  dynamic-input / dynamic-tags / editable / form / form-item / form-list are all
  split into
  `template()` (pure function) / `bind()` (caches nodes + binds events) /
  `hydrate()` (validates snapshot structure + takes over) — the SSR snapshot
  includes the skeleton and selected values; dropdown panels default to the
  closed state, the upload list is empty, and the textarea autosize height is the
  un-measured state (corrected on the first frame after hydration via rAF, same
  strategy as affix).
- Feedback components (DSD whitelisting): alert / progress / spin /
  skeleton / result / backdrop / modal / drawer / popconfirm all follow the same
  three-part split — the visible-state components (alert/progress/spin/skeleton/
  result) snapshot their full visual; backdrop renders a visible mask with
  `open` (its default closed state self-removes on update, so it is not a
  snapshot scenario); modal/drawer snapshot the host skeleton in their default
  closed state (`display: none`, and a server-direct `visible` snapshot includes
  the full dialog); popconfirm snapshots the trigger slot plus the hidden
  popover. The imperative components (message / notification / toast / snackbar /
  loading-bar / confirm) are created dynamically by imperative APIs and do not
  exist in the initial DOM, so SSR is meaningless — they stay out of the
  whitelist.
- First-frame flicker mitigation for layout-measuring components:
  affix / ellipsis / scroll-area defer layout writes to the first frame after
  upgrade when a DSD snapshot is detected (via rAF) — the snapshot is the
  un-measured state, the first frame after upgrade matches it (no jump), and the
  real layout is applied on the next frame.
- Pure-presentation and framework-container components (DSD whitelisting): the pure-presentation
  components badge / button-group / icon / kbd / label / link / space /
  visually-hidden snapshot their full visual deterministically (badge count,
  kbd key-cap splitting, space host inline layout styles); the floating-trigger
  components tooltip / popover default to the closed state and snapshot the
  trigger slot as-is plus the hidden bubble skeleton (content/title text is
  synced; positioning is computed only when triggered); the framework-level
  containers config-provider / app have no visual of their own and snapshot the
  subtree as-is with their container attributes in place (`data-theme` / `size`,
  etc.), with nested children covered by the nested recursive serialization. `oas-theme-editor`
  is a dev-tool component (a theme-editing panel for development) with little
  SSR value — it was evaluated and excluded from the whitelist, staying
  client-only.
- `oas-bottom-sheet` (the mobile bottom-sheet carrier) is not whitelisted: it is a host-controlled overlay container (driven by the `open` attribute). In SSR scenarios the host template embeds the initial structure (an empty panel when closed), and the component uses the `passive` passthrough mode to keep the SSR/client structure strictly identical. Server-rendering an open state is meaningless, so it stays client-only.
- Backfill batches (DSD whitelisting): the highlight text-highlight component (synchronous deterministic render, pure-presentation direct output); the scheduler / gantt / barcode / resource data components (data flows through the JSON attribute declarative channel, same class as calendar / kanban / table / qrcode — synchronous deterministic rendering, no measurement dependency); form wrap-up knob / questionnaire; the five conversation components bubble / attachment (+attachment-group) / message-scroller / marker / message-row; and the workbench widget family titlebar / statusbar / inspector / action-bar plus their sub-components — pure-presentation / skeleton snapshots (overlay and input interactions default to closed / empty states), every component overriding `hydrate()` for true hydration. Navigation additions: app-bar (app bar, visible structure rendered directly) and stepper (step panel, +stepper-panel).
- Framework integration plugins: `@oas-ui/nuxt` (a Nuxt 3/4 module) and
  `@oas-ui/next` (a Next.js App Router integration) have landed — the Nuxt
  module auto-configures Vue `compilerOptions.isCustomElement` (recognizing
  `oas-*`), injects the `@oas-ui/theme` global CSS, auto-imports the
  `renderOasToString` SSR helper as server-only, and registers components on
  the client via a built-in plugin; the Next integration provides the RSC
  `<OasComponent>` that renders DSD snapshots on the server plus the
  `<OasRegistry>` client registration bootstrap (see "Nuxt (recommended)" /
  "Next.js (recommended)" below).

The **207 whitelisted tags** render on the server directly through `renderToString`
from `@oas-ui/ssr`. Outside the DSD whitelist are **51 settled non-DSD entries**
(category-A and category-B promotion candidates are both 0): 50 category-C entries
plus **1 `enhancement` entry (`oas-sidenav`)**. `oas-sidenav` is **not** client-only
— it server-renders via its own pure Light DOM render export and is taken over in
place on the client; it simply does not go through DSD `renderToString` (calling it
throws a non-whitelist error). See "Whitelist and boundaries" below for the full
breakdown of the remaining entries.

### Vue (Nuxt / Vite SSR)

Use dynamic import and run it after the client mounts:

```ts
// client only
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  message.success('Loaded')
})
```

```html
<ClientOnly>
  <oas-table :columns="…"></oas-table>
</ClientOnly>
```

### React (Next.js)

Render components on the client only:

```tsx
'use client'
import { useEffect, useState } from 'react'
```

Or disable SSR with `next/dynamic`:

```tsx
const Table = dynamic(() => import('./TablePage'), { ssr: false })
```

### Vanilla / other frameworks

The server only outputs a static placeholder; the script resource is executed by
the browser to register the components.

### Browser support and the DSD polyfill

Native DSD (at document-parse time, i.e. the server's response HTML) support:

| Engine | Status |
| --- | --- |
| Chrome / Edge | 111+ native |
| Safari | 16.4+ native |
| Firefox | Supported (verified in this repo on the Playwright Firefox 157 build; older versions not verified per-release — use the polyfill below as a fallback for legacy engines) |

**Key boundary**: native DSD only applies at **document-parse time** — the parser
attaches `<template shadowrootmode>` as a shadow root from the server response
(the table above). **Fragment parsing** (`innerHTML` / `DOMParser` / any runtime
injection of SSR markup) does NOT auto-attach in **any engine**; the template
stays behind as an inert node (runtime-injected SSR snapshots must handle it).
Plain SSR response pages hydrate natively in every modern engine — no polyfill
needed for that path.

For runtime injection, use the `@oas-ui/ssr/polyfill` subpath (auto-applies on
import; must evaluate BEFORE `@oas-ui/ui`; named export
`hydrateDeclarativeShadowRoots(root?)` for manual calls — recurses into nested
DSD, idempotent, zero-hit where native support exists):

```ts
import '@oas-ui/ssr/polyfill' // first: attach template[shadowrootmode] as shadow roots
import '@oas-ui/ui' // then: register components; upgrade reuses the DSD snapshot (true hydration)
```

Degradation without the polyfill (honest): the injected DSD templates stay inert,
and components build their own shadow roots on upgrade (client-render fallback —
the page works but loses the SSR first-paint advantage).

## Server rendering

The `@oas-ui/ssr` package provides the renderer
`renderToString(tag, attrs, slotHTML, { locale })`: on a Node server it renders
a whitelisted component into a full HTML string made of the host tag plus a
`<template shadowrootmode="open">` snapshot. The browser renders structure and
styles with no JS; loading the component library script afterwards upgrades the
elements and takes over interactivity.

> Note: the shadow inline styles in the snapshot reference `--oas-*` theme
> tokens (defined on `:root` in `@oas-ui/theme`). The page must include
> `@oas-ui/theme` as usual, otherwise the snapshot components render without
> colors (unresolved tokens fall back to transparent).

```ts
import { renderToString } from '@oas-ui/ssr'

const html = await renderToString('oas-button', { type: 'primary', size: 'large' }, 'Submit', {
  locale: 'en',
})
// '<oas-button type="primary" size="large"><template shadowrootmode="open">…</template>Submit</oas-button>'
```

**Why async**: evaluating the component classes needs a global DOM shim
(`class extends HTMLElement` requires `HTMLElement` / `customElements` to be in
place). A static import would evaluate too early to guarantee "shim first, then
components", so the first call dynamically loads the component modules (after
the shim is installed); modules are cached afterwards and later calls only pay
for the rendering itself.

> Note: DSD templates are attached by the browser's **HTML parser**; runtime
> string injection such as `innerHTML` does not attach them. The returned string
> should reach the browser through the SSR output stream (the server-rendered
> HTML response).
>
> **Global scope (counted scope with two modes)**: `renderToString` manages render
> globals through a refcounted state shared across module copies (`Symbol.for` key)
> and keeps one environment active until all in-flight concurrent renders settle
> and the count returns to 0: ① **Self-built mode** (bare Node with `window` /
> `document` / `customElements` / `HTMLElement` all absent): reuses a process-level
> happy-dom `Window` singleton, installs 17 globals onto `globalThis` (including
> same-realm `Event` / `CustomEvent` / `navigator`), and restores the original
> property descriptors exactly when the count hits 0. ② **Adoption mode** (any of
> those 4 DOM core globals already exists, e.g. a host happy-dom / jsdom test
> environment or a partial DOM): **does not replace existing host globals or the
> host `customElements` registry identity** (so SSR and concurrent client dynamic
> imports stay in one registry); it fills only missing globals from the host's own
> Window realm and temporarily sets `window.__OAS_SSR__` (restored from its
> original descriptor on exit). Only globals actually installed by the scope are
> restored. If no valid `document` / `customElements` target can be provided, the
> renderer throws a clear error rather than mixing in a self-built Window. Even
> with counted restoration and adoption, bare-Node servers (such as Nitro)
> temporarily hold DOM globals during the in-flight render window — the worker
> isolation rule for sharing a process with Vue SSR still applies (warning below).
>
> **`locale` values**: `RenderLocale` is the built-in subset `zh-CN` / `zh-Hant` /
> `en` / `ja` / `ko` / `de` / `fr` / `es` / `pt` (alias of `pt-BR`) / `pt-BR` /
> `ru` / `ar` / `hi` / `th` / `uk` / `he` / `fa` (`ar` / `he` / `fa` are RTL); BCP 47 aliases are accepted (`zh-TW` → `zh-Hant`,
> `en_US` → `en`, `zh-Hans` → `zh-CN`). The
> renderer loads and registers the matching language pack on demand, so hosts do
> not need to call `registerLocale` manually. The `locale` type is
> `RenderLocale | (string & {})`: built-in names keep literal autocomplete while
> custom locale names can be passed directly without an `as` assertion. **A
> custom language pack is best registered with `registerLocale()` after the
> first `renderToString` call, then passed by name — one render installs the
> shim and loads the registry, so you don't manage the ordering yourself.** The
> `@oas-ui/i18n` main entry itself is bare-Node safe (it depends only on the
> translator core; importing it and calling `registerLocale()` work without a
> DOM). What needs a DOM (`class extends HTMLElement`, which throws
> `HTMLElement is not defined` in bare Node) is the `@oas-ui/core` /
> `@oas-ui/ui` main entries and component modules. **An unregistered locale
> triggers one `devWarn` and falls back to
> built-in `en`** (it never silently borrows the mutable global locale);
> `devWarn` is silent when `NODE_ENV === 'production'`, while the fallback
> behavior is unchanged.
>
> **Request-scoped locale**: an explicit `locale` affects only that call and its
> nested subtree — the renderer creates a per-call temporary
> `<oas-config-provider locale>` inside the shared DOM, mounts the target
> element under it and renders synchronously (the output contains no provider
> wrapper), then removes both in a `try/finally`. It never changes the global
> locale, and the rendering segment never broadcasts locale/translator events
> (the one-time i18n registry load is the only side effect). Omitting `locale`
> keeps the old behavior: the global locale at call time (the host-side
> `setLocale()` semantics are unchanged). Concurrent requests (mixed languages
> in a single `Promise.all`, cold and hot) are fully independent with no
> interleaving window and require no server-side locking.

### First-paint anti-flicker for system themes

The server snapshot of `<oas-config-provider theme="system">` is deterministically `data-theme="light"`; it does not access shared storage or register media-query listeners. Client hydration corrects it using explicit stored preference > system > light fallback. When using system themes with DSD, place this synchronous bootstrap in `<head>` and keep its key identical to the provider's; for a provider without a key, use `const key = null` so only the MQL is read and storage is never accessed. It corrects the root and matching providers as they are parsed, keeping the first frame consistent with hydration. After the observer stops at DOMContentLoaded, root continues following the MQL and, with a key, corresponding localStorage events, without writing storage. Same-document reselection emits no storage event, so the script watches both requested `theme` and effective `data-theme`: a requested system write directly sets the head preference to system, while an effective change only synchronizes root without restoring stale storage or rewriting the provider in the callback. When a provider switches explicitly from `system` to `light` / `dark` (or a custom theme name), the script mirrors that provider's new effective theme to root and keeps following its later explicit changes (no fallback to the head preference after handover), so root cannot stay on the last system theme. While that handed-over provider stays connected with requested≠system, its effective theme is the sole root authority: MQL/storage changes still update other system providers but never pull root back to the old preference. Root returns to the MQL only when the provider disconnects or goes back to `system`. Every root/provider write is guarded by a current-value comparison to prevent observer self-triggering or loops. Add it only when system theming is used; the default global theme is unchanged.

```html
<script>
  ;(() => {
    // Use null for a provider without a key: only the MQL is read; storage is never accessed.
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
    // Providers that left `system`: their later explicit light/dark takes over root (no fallback to preference).
    const handedOver = new WeakSet()
    const syncRoot = (theme) => {
      if (theme && document.documentElement.dataset.theme !== theme) document.documentElement.dataset.theme = theme
    }
    // Handover authority: a still-connected handed-over provider with requested≠system and an effective theme.
    // While it exists, its effective theme is the sole root authority; MQL/storage may still update other
    // system providers but must not pull root back to the old preference.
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
    // The observer only handles the first paint; MQL/storage listeners keep root synchronized for the page lifetime.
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
    // Same-document reselection emits no storage event: requested=system hands off directly; leaving `system`
    // mirrors the provider's new effective theme to root and keeps following explicit changes (compare before writing).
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

### Nuxt (recommended: the `@oas-ui/nuxt` module)

```bash
pnpm add @oas-ui/nuxt @oas-ui/ui @oas-ui/ssr @oas-ui/theme
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['@oas-ui/nuxt'],
})
```

The module does four things automatically:

- **Vue isCustomElement**: the `vite:extendConfig` hook registers the `oas-*`
  prefix into `compilerOptions.isCustomElement` (merged with any existing
  function / RegExp / boolean config), so Vue no longer tries to resolve
  `oas-*` as components or warn about them
- **theme CSS injection**: `@oas-ui/theme` is appended to `nuxt.options.css`
  (the `--oas-*` tokens referenced by DSD snapshots become globally available);
  disable with `oasUi: { theme: false }` or pass a custom CSS entry
- **SSR helper auto-import (server-only)**: `renderOasToString` / `useOasRender`
  (from `@oas-ui/nuxt/ssr`) are registered via `addServerImports` and callable
  without an import only in Nitro contexts such as server/api — they **never
  enter the client bundle** (`@oas-ui/ssr` depends on happy-dom; shipping it to
  the browser crashes the page). Vue pages and server components are NOT
  covered — use an explicit
  `import { renderOasToString } from '@oas-ui/nuxt/ssr'` there
- **Client component registration**: a built-in `.client` plugin runs
  `import('@oas-ui/ui')` before the app mounts, registering every component
  (the `@oas-ui/next` `OasRegistry` equivalent) — `<oas-*>` tags written
  directly in templates upgrade in place. Set `oasUi: { clientRegister: false }`
  and write your own `.client` plugin for selective registration

With the module registered, pick one of the four integration paths below by
page type — **only path 2 collects the full DSD payoff**.

#### Path 1: direct template tags (plain CSR, no DSD)

Write `<oas-*>` directly in templates: the module's isCustomElement makes Vue
emit the tags as-is, and the built-in client plugin registers and upgrades
them:

```vue
<template>
  <oas-button type="primary">Submit</oas-button>
  <oas-empty description="No data" />
</template>
```

SSR emits the raw tags (no shadow snapshot); once the library registers in the
browser, the components upgrade and take over. Zero configuration and no DSD
first-paint benefit — the right choice for most application pages.

#### Path 2: Nitro raw-HTML routes (full DSD payoff, fixture-proven)

The browser only mounts DSD snapshots **during document parsing**, so the
response carrying them must never go through Vue hydration — emit HTML
directly from a Nitro route:

```ts
// server/api/ssr-demo.ts (renderOasToString is auto-imported, no import needed)
export default defineEventHandler(async () => {
  const button = await renderOasToString('oas-button', { type: 'primary' }, 'Submit')
  const empty = await renderOasToString('oas-empty', { description: 'No data' }, '', {
    locale: 'en',
  })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

To serve a full page, assemble the whole HTML in the route (theme CSS in
`<head>`, client script at the end) and register in order for true hydration:

```ts
import '@oas-ui/ssr/polyfill' // first: fallback for runtime-injected DSD (a no-op when parse-time DSD already mounted)
import '@oas-ui/ui' // then: register components; upgrade reuses the DSD snapshot (true hydration, no shadow rebuild)
```

::: warning Worker isolation is not optional (this integration is the poisoning trigger)
In bare-Node Nitro, `renderOasToString` installs a happy-dom DOM shim onto `globalThis` for the **render scope window** (restored once all in-flight concurrent renders settle; no process-level residue afterwards). If that same process also serves Vue pages and a Vue page module (such as `vue-router`) is **first evaluated while a DSD render is still in flight**, `vue-router`'s `isBrowser` (fixed at module first evaluation) misdetects a browser environment: every subsequent Vue page fails with 500 `history is not defined` (still reproduced on Nuxt 4.7; only modules evaluated outside every render window avoid the race, which production traffic cannot guarantee). **Run DSD rendering in a worker / subprocess / separate service** (the fixture's `server/dsd-worker.mjs` is the complete reference); a process serving only DSD fragment routes is exempt. Also note: the DSD page's client script is a separate chunk, so the component library loads twice when Vue pages coexist.
:::

Other production notes (the repo's `packages/ssr/fixtures/nuxt` fixture is the
complete reference):

- **Localized pages**: if the client script registers locale packs (e.g.
  `registerLocale(en)`), they must evaluate before `@oas-ui/ui`; otherwise
  hydration re-renders components in the global default language and overwrites
  the server-rendered snapshot text.

#### Path 3: v-html + renderOasToString (not viable)

Piping `renderOasToString` output into a Vue page via `v-html` conflicts with
Vue hydration by design. Three symptoms (all measured):

1. **Unguarded top-level call in setup**: the helper is a server-only
   auto-import and page bundles do not receive it — SSR fails immediately with
   500 `renderOasToString is not defined`. (Earlier versions of this module
   registered it universally, which was worse: the 5.54 MB renderer +
   happy-dom landed in the client bundle and the browser died with
   `Class extends value undefined` — a blank page.)
2. **Guarded with `import.meta.server` + `useAsyncData` (HTML shipped via
   payload)**: the SSR response does contain the DSD, but during hydration Vue
   re-assigns `innerHTML` from the payload string — DSD templates are only
   consumed during document parsing, and fragment parsing (innerHTML) **never
   mounts them** — the attached shadow root is discarded and the component
   falls back to a full client render.
3. **The outcome**: an inert `<template shadowrootmode>` is left inside the
   host (the browser console warns "declarative Shadow DOM is not being
   parsed") and the shadow carries no SSR fingerprint — functionality is
   rescued by CSR, and the DSD first-paint benefit is entirely lost.

#### Path 4: useAsyncData + payload (viable, but ends as CSR)

If you accept outcomes 2 and 3 of path 3, the snippet needs an
`import.meta.server` guard so client-side navigations don't re-run the render:

```ts
// page setup: first paint has DSD; after hydration an inert template remains and no SSR fingerprint (see path 3)
const { data: button } = await useAsyncData('dsd-btn', async () => {
  if (!import.meta.server) return '' // on client-side navigation back to this page the guard returns empty — the component disappears
  const { renderOasToString } = await import('@oas-ui/nuxt/ssr')
  return renderOasToString('oas-button', { type: 'primary' }, 'Submit')
})
```

```html
<div v-html="button" />
```

The honest verdict: this path works (CSR rescues it), but the SSR benefit is
zero and you keep the inert template and the warning — **use it only when a
CSR outcome is explicitly acceptable**; for DSD use path 2, for simplicity use
path 1.

### Nuxt (manual integration, low-level)

Without the module, `@oas-ui/ssr`'s `renderToString` can be called directly in
a Nitro route (worker isolation still recommended — see path 2):

```ts
// server/api/ssr-demo.ts
import { renderToString } from '@oas-ui/ssr'

export default defineEventHandler(async () => {
  const button = await renderToString('oas-button', { type: 'primary' }, 'Submit')
  const empty = await renderToString('oas-empty', { description: 'No data' })
  return `<div class="ssr-demo">${button}${empty}</div>`
})
```

The returned HTML is emitted raw by the route (never through Vue hydration);
the browser renders it on parse, then the library script takes over.

For lists, loop the calls (module caching keeps later calls at render-only cost):

```ts
import { renderToString } from '@oas-ui/ssr'

async function renderTags(rows: Array<{ status: string; label: string }>): Promise<string> {
  const items = await Promise.all(
    rows.map((row) => renderToString('oas-tag', { type: row.status }, row.label, { locale: 'en' })),
  )
  return `<div class="tags">${items.join('')}</div>`
}
```

### Next.js (recommended: the `@oas-ui/next` integration)

```bash
pnpm add @oas-ui/next @oas-ui/ssr @oas-ui/ui
```

The RSC server component `<OasComponent>` (from `@oas-ui/next/server`) calls
`renderToString` on the server to produce a DSD snapshot, rendered through
`dangerouslySetInnerHTML` into the SSR output stream:

```tsx
// app/ssr-demo/page.tsx (Server Component)
import { OasComponent } from '@oas-ui/next/server'

export default function SsrDemoPage() {
  return (
    <section>
      <OasComponent tag="oas-button" attrs={{ type: 'primary' }}>
        Submit
      </OasComponent>
      <OasComponent tag="oas-divider" attrs={{ 'content-position': 'left' }}>
        Divider
      </OasComponent>
    </section>
  )
}
```

Client registration bootstrap: mount `<OasRegistry>` in the layout ("use client",
a registration-only `import '@oas-ui/ui'` registers all `oas-*` elements globally),
so every `oas-*` element in the app upgrades and the components take over
interactivity. **Next 16 server rendering is safe** — see the note below:

```tsx
// app/layout.tsx
import { OasRegistry } from '@oas-ui/next'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <OasRegistry>
      <html lang="en">
        <body>{children}</body>
      </html>
    </OasRegistry>
  )
}
```

Low-level capability: `renderOas(tag, attrs, slotHTML, opts)` (from
`@oas-ui/next`) is a pure-logic wrapper of `renderToString` (attrs values
support `string | number | boolean` and are serialized automatically);
`OasComponent`'s `slotHTML` prop accepts raw HTML directly (children, when a
string or a ReactNode, is serialized automatically).

::: tip Next 16: `OasRegistry` is SSR-prerender safe (browser-guarded dynamic import)
Although `OasRegistry` is marked `"use client"`, Next 16 App Router still
evaluates Client Component modules on the server for the first request /
prerender. The adapter now performs a **browser-guarded dynamic import** at
module-evaluation time (`if (typeof window !== 'undefined') void
import('@oas-ui/ui')`): on the server there is no DOM, so the guard skips and
the library entry is never evaluated (no more `HTMLElement is not defined`);
on the client the components still register during module evaluation — earlier
than hydration, not deferred to `useEffect`. Mount
`<OasRegistry>{children}</OasRegistry>` in the root layout as-is.

For non-default languages, register locale packs with a **static import**
(synchronous module-evaluation time; the dynamic `@oas-ui/ui` import resolves at
least one microtask later, so registration precedes component upgrades within
the same client module graph — and in practice across chunks too, since the ui
bundle is far larger than the boot code, though that is bundler behavior rather
than a language guarantee; the fixture additionally settles readiness via
`customElements.whenDefined`). Do not put locale registration in a
`useEffect` dynamic import racing against the library — see
`packages/ssr/fixtures/next/app/oas-client-boot.tsx`).
:::

> Note: DSD templates are attached by the browser's **HTML parser** — the
> initial SSR is applied by parsing the server output stream; client-side soft
> navigation (RSC flight rebuild) injects via `innerHTML`, which does not attach
> DSD. At that point the components are already registered on the client
> (OasRegistry / `OasClientBoot`) and take over via custom-element self-rendering
> — this is the progressive-enhancement model.

### Next.js (manual integration, low-level)

```tsx
// app/ssr-demo/page.tsx
import { renderToString } from '@oas-ui/ssr'

export default async function SsrDemoPage() {
  const button = await renderToString('oas-button', { type: 'primary' }, 'Submit')
  const divider = await renderToString('oas-divider', { 'content-position': 'left' }, 'Divider')
  return (
    <section
      dangerouslySetInnerHTML={{ __html: `<div class="ssr-demo">${button}${divider}</div>` }}
    />
  )
}
```

The RSC renders on the server; the literal from `dangerouslySetInnerHTML` goes
into the SSR output stream and the browser parser attaches the DSD templates.

### Caching and concurrency (host-side recipes)

- **Output is safely cacheable (under fixed environment and clock)**: for the same
  environment inputs (locale, `TZ`, icon registry, locale-pack message overlays)
  and clock instant, `renderToString` output is deterministic
  (`whitelist-determinism.test.ts` renders every whitelist tag twice back-to-back
  with sample attributes and compares bytes to catch self-incrementing IDs). Caching
  under those fixed conditions never serves cross-request polluted HTML. A cache
  key must include at least: tag + a normalized attribute sequence (attribute
  order affects output bytes — use the serialization order or a normalized sort),
  light DOM, the **effective locale**, and the snapshot version (the output embeds
  `data-oas-ssr-v`) — handle time-dependent components per the rule below (or do
  not cache them).
- **Host-side memoization**: nested DSD is serialized in a single pass (each
  child component's shadow is serialized once) and the renderer stays a
  stateless pure function; for high-concurrency or large-fragment workloads,
  wrap it on the host side with a capacity-bounded `Map` or `lru-cache` (see
  "Performance and host-side caching" in the `@oas-ui/ssr` README for the full
  typed `cachedRenderToString` recipe). Three key rules: ① **never write the
  key-only `locale` (`opts.locale || getLocaleName()`) back into `opts`** —
  without `opts.locale` (empty string included) the call uses the global
  translator (preserving `registerDefaultMessages()` overlays and
  host-registered same-name locale packs), while an explicit `locale` goes
  through a temporary `config-provider` (built-in `zh-CN` loads the built-in
  full pack, overriding a host's same-name registration); pin the language per
  request by passing `opts.locale` at the request entry. ② `opts.locale` must
  be a built-in name or a **registered** custom name (unregistered names fall
  back to `en`, so do not cache under a request name before registering it).
  ③ Reference the `SSR_SNAPSHOT_VERSION` constant exported by `@oas-ui/ssr`
  in the key directly (no hard-coded literal); cross-deployment persistent
  caches (Redis / CDN / KV) must additionally prefix the key with the app
  build ID (e.g. `process.env.BUILD_ID`) or the `@oas-ui/ui` version — that
  is, the `cacheNamespace` parameter of the host's cache wrapper function
  (see the 5th parameter of the recipe in the `@oas-ui/ssr` README;
  `renderToString` itself has no such option). Component patch/minor
  upgrades do not change the snapshot format version but may change rendered
  output; the namespace isolates deployments from stale cached HTML.
- **Do not cache time-dependent components** (or bucket by time
  granularity): `oas-relative-time` / `oas-countdown` / `oas-calendar` /
  `oas-date-picker` / `oas-gantt` / `oas-scheduler` render output that
  depends on the render moment (relative-time text, the today line,
  default view dates) — caching freezes the clock. All other whitelisted
  components render time-independently.
- **Hidden global state and trust boundary**: the cache key does not cover
  hidden global state — i18n copy overrides (`registerDefaultMessages()` /
  same-name `registerLocale()`), dynamic icon registration (`registerIcon` /
  `registerIconAlias` / `registerIconLibrary`), the process default ICU
  locale, and `TZ` changes all alter rendered output; persistent caches must
  bump these revisions into `cacheNamespace`. `slotHTML` is unsanitized raw
  HTML (parsed as-is), so callers are responsible for passing trusted
  content or sanitizing it first.
- **No built-in caching or process architecture**: fragment caching
  (including render-at-write), CDN orchestration, and worker pools are
  the host's territory — the same boundary mainstream framework render
  libraries keep (the renderer stays a stateless pure function). Hosts
  scale with a `node:worker_threads` pool or multiple replicas: the
  renderer has no cross-request mutable state (i18n registry loading is
  an idempotent one-time side effect), and each worker's process memory
  is naturally isolated.
- **When concurrency is needed**: rendering is synchronous CPU work
  with no I/O waits. Ordinary fragments (message-row scale, ~1.4 ms)
  are fine on a single process; a thousand-row table measured ~139 ms
  in a single sample and blocks the event loop — scale processes per
  the recipe above at high QPS; low QPS needs nothing.

### Whitelist and boundaries

- **Current settled totals (v2.7.3)**: 258 component tags = 207 DSD-whitelisted + 51 `NOT_SSR` (category A: **0**, category B: **0**; 50 category-C settled + 1 `enhancement`). Numbers such as `179 / 193 / 205` and `65 / 53` in the batch notes below are historical mid-rollout snapshots — always use **207 + 51** for current coverage.
- **⚠️ Known bare-Node SSR defect in v2.7.3 (`<oas-button>` inside `slotHTML` as trigger) — verified workaround**: isolated bare-Node runs confirm all 207 whitelist tags render successfully with `slotHTML=""` (both minimal and sample attributes). **However**, passing a slotted **`<oas-button>` trigger** to `oas-dropdown` / `oas-popconfirm` / `oas-popover` / `oas-tooltip` (e.g. `renderToString('oas-dropdown', { items }, '<oas-button type="primary">Open</oas-button>')`) throws `TypeError: Value of "this" must be of type EventTarget` on the first render. Root cause: `shim.ts` installs 17 globals and omits `EventTarget`, so global `EventTarget.prototype.addEventListener` is Node's native brand-checked method while element instances belong to happy-dom; `oas-button`'s `patchEventListener` (`oas-button.ts:992`) captures global `EventTarget.prototype.addEventListener`, and the parent's `bind()` calls it on the slotted button (e.g. `oas-dropdown.ts:380` calling `bindCoarseTap(this.anchor, …)`). Existing gates miss it because the determinism gate hardcodes `slotHTML=''` and unit tests run in a happy-dom environment where global `EventTarget` matches. **Verified workaround today**: in bare-Node SSR pass a **native `<button type="button">` (or `<span>`)** as the slotted trigger for these four components (all four verified succeeding, byte-identical across repeated renders, with DSD templates and `aria-expanded`/`aria-controls`/`aria-haspopup` synced), or render in a host DOM environment with a matching `EventTarget`. Maintainer fix direction: add `'EventTarget'` to the shim `GLOBALS` (in a test-only probe, pointing `globalThis.EventTarget` at happy-dom `Window.EventTarget` turned all 5 failing cases green with byte-identical repeated output), make `patchEventListener` read the method from the element's own prototype chain, and add `@vitest-environment node` non-empty-`slotHTML` regressions.
- Whitelist (pure-presentation components, declarative-data components, the layout-measuring pilot, form components, feedback components, data-display components, navigation/layout components, pure-presentation and framework-container components, navigation additions (app-bar app bar + stepper step panel), the highlight text-highlight component, backfill batch (scheduler / gantt / barcode / resource data components), backfill batch 2 (form wrap-up knob / questionnaire, the five conversation components, and the workbench widget family), oas-kanban (data family), the final nine-component batch (remaining conversation / form / feedback / data / navigation standalone components), the data map (oas-map), and the commerce/layout batch (12 commerce components + 2 layout placeholders), and the final transaction/form/utility batch (12 components, clearing the remaining category-A candidates), and the category-B wrap-up batch (2 components clearing all remaining category-B candidates) — 207 tags in total):
  `oas-button`, `oas-tag`, `oas-tag-group`, `oas-compact`, `oas-empty`, `oas-divider`, `oas-text`, `oas-title`, `oas-paragraph`, `oas-table`, `oas-kanban`, `oas-affix`, `oas-ellipsis`, `oas-scroll-area`, `oas-tree`, `oas-select`, `oas-input`, `oas-textarea`, `oas-checkbox`, `oas-checkbox-group`, `oas-radio`, `oas-radio-group`, `oas-switch`, `oas-slider`, `oas-input-number`, `oas-rate`, `oas-auto-complete`, `oas-combobox`, `oas-cascader`, `oas-tree-select`, `oas-mentions`, `oas-date-picker`, `oas-time-picker`, `oas-calendar`, `oas-upload`, `oas-transfer`, `oas-color-picker`, `oas-toggle-button`, `oas-toggle-group`, `oas-pin-input`, `oas-dynamic-input`, `oas-dynamic-tags`, `oas-editable`, `oas-form`, `oas-form-item`, `oas-form-list`, `oas-array-table`, `oas-alert`, `oas-progress`, `oas-spin`, `oas-skeleton`, `oas-skeleton-item`, `oas-result`, `oas-backdrop`, `oas-modal`, `oas-drawer`, `oas-popconfirm`, `oas-card`, `oas-avatar`, `oas-avatar-group`, `oas-image`, `oas-qrcode`, `oas-watermark`, `oas-collapse`, `oas-collapse-item`, `oas-collapsible`, `oas-descriptions`, `oas-descriptions-item`, `oas-timeline`, `oas-timeline-item`, `oas-list`, `oas-list-item`, `oas-carousel`, `oas-statistic`, `oas-countdown`, `oas-relative-time`, `oas-chart`, `oas-code`, `oas-equation`, `oas-log`, `oas-masonry`, `oas-comment`, `oas-marquee`, `oas-number-animation`, `oas-gradient-text`, `oas-aspect-ratio`, `oas-virtual-list`, `oas-json-viewer`, `oas-diff-viewer`, `oas-tabs`, `oas-tab-panel`, `oas-bottom-navigation`, `oas-pagination`, `oas-steps`, `oas-segmented`, `oas-breadcrumb`, `oas-anchor`, `oas-back-top`, `oas-menu`, `oas-dropdown`, `oas-context-menu`, `oas-menubar`, `oas-navigation-menu`, `oas-toolbar`, `oas-scope-bar`, `oas-command`, `oas-tour`, `oas-hover-card`, `oas-splitter`, `oas-flex`, `oas-page-header`, `oas-float-button`, `oas-speed-dial`, `oas-layout`, `oas-header`, `oas-sider`, `oas-content`, `oas-footer`, `oas-sidebar`, `oas-container`, `oas-grid`, `oas-grid-item`, `oas-badge`, `oas-button-group`, `oas-icon`, `oas-kbd`, `oas-label`, `oas-link`, `oas-space`, `oas-visually-hidden`, `oas-tooltip`, `oas-popover`, `oas-config-provider`, `oas-app`, `oas-app-bar`, `oas-stepper`, `oas-stepper-panel`, `oas-highlight`, `oas-scheduler`, `oas-gantt`, `oas-barcode`, `oas-resource`, `oas-knob`, `oas-questionnaire`, `oas-bubble`, `oas-attachment`, `oas-attachment-group`, `oas-citation`, `oas-message-scroller`, `oas-marker`, `oas-message-row`, `oas-prompt-input`, `oas-titlebar`, `oas-traffic-lights`, `oas-statusbar`, `oas-statusbar-item`, `oas-inspector`, `oas-inspector-tabs`, `oas-inspector-section`, `oas-inspector-row`, `oas-action-bar`, `oas-action-bar-button`, `oas-action-bar-well`, `oas-statistic-well`, `oas-task-progress-well`, `oas-transport-well`, `oas-music-well`, `oas-message-actions`, `oas-tool-call`, `oas-swatch`, `oas-picker`, `oas-pull-refresh`, `oas-notice-bar`, `oas-image-group`, `oas-swipe-cell`, `oas-index-bar`, `oas-floating-panel`, `oas-schema-form`, `oas-map`, `oas-price`, `oas-submit-bar`, `oas-product-card`, `oas-member-card`, `oas-safe-area`, `oas-status-bar`, `oas-cart`, `oas-goods-list`, `oas-order-list`, `oas-order-card`, `oas-category`, `oas-ecard`, `oas-logistics`, `oas-goods-action`, `oas-coupon`, `oas-sku`, `oas-filter`, `oas-address`, `oas-invoice`, `oas-time-select`, `oas-matrix`, `oas-rank`, `oas-chips-input`, `oas-code-button`, `oas-search-bar`, `oas-rolling-text`, `oas-number-keyboard`, `oas-page-loading`.
- Calling `renderToString` with a non-whitelisted tag throws an explicit error;
  there is no silent fallback.
- **Runtime boundary**: the published artifact of `@oas-ui/ssr` (`dist/`)
  itself does not depend on any `node:` built-in module (only a single
  `process.env.NODE_ENV` read, which Edge runtimes polyfill), but its
  runtime dependency happy-dom has **no browser/edge conditional build** —
  its implementation statically imports about 14 Node built-in modules
  (`vm` / `crypto` / `stream` / `buffer`, etc.) plus the CJS `ws` package,
  so Edge bundlers fail out of the box. Deploying on Edge is integration
  work (bundler alias/stub or swapping the DOM shim) and needs a platform
  CPU budget check (a thousand-row table renders in ~139 ms in one
  measurement); test on the target platform before shipping. Node.js is
  the only first-class supported server runtime.
- The imperative components (message / notification / toast / snackbar /
  loading-bar / confirm) are created dynamically by imperative APIs
  (`document.createElement` appended to a floating layer), so no instance exists
  in the initial DOM and SSR is meaningless — they stay out of the whitelist and
  remain client-only; `confirm()` reuses the `oas-modal` tag (whitelisted), but
  the `confirm()` call itself is still a client-side behavior.
- `oas-theme-editor` (a dev-tool component, a theme-editing panel for
  development) has little SSR value — it stays out of the whitelist and remains
  client-only.
- **Category-C breakdown (1 of 2) — 31 subcomponents + 5 imperative tags**:
  (1) 31 `subcomponent` tags (e.g. `oas-menu-item` / `oas-dropdown-item` /
  `oas-dropdown-group` / `oas-toolbar-toggle`, plus `oas-swatch-group`): no
  standalone top-level `renderToString` entry (calling it at top level throws as
  non-whitelisted) — designed to be carried by parent components. Nested in light
  DOM, DSD wrapping follows **whether the child is upgraded with a non-empty
  `shadowRoot`**, not a strict whitelist filter: subcomponents registered as a
  side effect of a loaded directory entry (verified `<oas-menu-item>` inside
  `oas-menu`) **do** emit a nested `<template>` with their own fingerprint meta;
  only non-upgraded / shadowless children stay as plain markup. On upgrade,
  children without a `hydrate()` override safely fall back to a full `render()`.
  (2) Five
  `imperative` custom-element tags: `oas-message` / `oas-notification` /
  `oas-toast` / `oas-snackbar` / `oas-loading-bar`, created dynamically by JS
  APIs. `confirm()` is likewise a client-side imperative function reusing the
  whitelisted `oas-modal` tag, not a separate custom-element tag.
- **Category-C breakdown (2 of 2) — 1 dev tool + 10 `client-only` + 3 `pending`-labelled settled items**:
  the single `dev-tool` is `oas-theme-editor`. The 10 `client-only` tags are
  `oas-bottom-sheet` (the host-controlled overlay container whose `passive`
  passthrough boundary above still applies), `oas-scanner` / `oas-signature` /
  `oas-image-picker` / `oas-image-cropper` / `oas-share-sheet` / `oas-curtain` /
  `oas-drag` / `oas-offline` / `oas-barrage` (host-controlled overlays, or
  components fundamentally tied to browser runtime capabilities such as camera,
  canvas, local files, or element references — per-item reasons in the `note`
  fields of `packages/ssr/src/not-ssr.ts`). In addition, **3 standalone entries
  carry `reason: 'pending'` in source yet are settled in category C**:
  `oas-password-strength` (`for` points to a runtime password-input DOM
  reference and `scoreFn` is a function handle), `oas-map-drill` (`loadLevel`
  function property), and `oas-map-points` (`map` element-reference property).
  They are **not** backlog items awaiting promotion — category A/B candidate
  lists are both 0. The 51 non-DSD entries equal 31 + 5 + 1 + 10 + 3 (= 50 category-C)
  plus the 1 `enhancement` entry below. Coverage is guarded by
  `packages/ssr/src/whitelist-coverage.test.ts` and `scripts/ssr/matrix.mjs`:
  a new component that is neither whitelisted nor in `NOT_SSR` turns the gate red.
- `oas-table` / `oas-tree` / `oas-select` / `oas-transfer` / `oas-toggle-group`
  take `columns` / `data` / `options` / `items` through the JSON attribute
  channel (property assignment reflects to the attribute; invalid JSON falls
  back to the empty state), and the SSR snapshot includes the header and data
  rows / tree node rows / dropdown options / shuttle panel data / button groups.
- `oas-map` takes `geojson` / `values` / `insets` through the same JSON
  attribute channel (property assignment reflects to the attribute and keeps
  the original reference; invalid JSON falls back to the empty state / no-data
  rendering). The snapshot renders region paths, numeric titles, the bins
  legend and inset windows directly; projection / color scale / legend are all
  synchronous deterministic rendering. No ResizeObserver is attached during SSR
  (the snapshot uses the default 520px render width and is corrected to the
  real container width after upgrade), and the `oas-map-render` event has no
  listeners during SSR; the snapshot attribute contract is not polluted by
  render-time internal attributes (`data-key` / `data-inset` live only inside
  the shadow). `oas-map-drill` (`loadLevel` is a function handle and cannot be
  serialized) and `oas-map-points` (`map` is an element-reference attribute
  with no bound object in the snapshot; its SSR form is an empty layer that is
  repositioned via `oas-map-render` after hydration) belong to the settled
  category-C group in `NOT_SSR` (their source `reason` label is `'pending'`, but
  they are settled non-SSR items, not backlog work).
- Commerce and layout placeholder batch (14 components: `oas-price`,
  `oas-submit-bar`, `oas-product-card`, `oas-member-card`, `oas-cart`,
  `oas-goods-list`, `oas-order-list`, `oas-order-card`, `oas-category`,
  `oas-ecard`, `oas-logistics`, `oas-goods-action` in commerce, plus
  `oas-safe-area` and `oas-status-bar` in layout): data rides plain attributes
  or the JSON attribute channel, and all 14 implement `hydrate()` for real
  hydration (reuse the shadow root and skeleton, consume the fingerprint meta).
  The five components that embed `oas-price` (`submit-bar` / `product-card` /
  `cart` / `goods-list` / `order-card`) declare `ssrNestedShadowTags` so the
  renderer also serializes the inner `oas-price` shadow into a nested DSD
  template with its own fingerprint — price text is visible without JS and host
  height does not jump on upgrade. Native inputs in `cart` / `ecard` mirror
  `checked` / `value` attributes for no-JS initial state; `ecard` omits its
  auto-incremented radio `name` during SSR via the `isSsrRuntime()` gate (keeping
  repeated renders byte-identical) and writes a shared group `name` on upgrade.
  Notes: (1) price components fall back to `<html lang>` when `locale` is not
  set — pass an explicit `locale` when cross-end snapshot consistency matters;
  (2) `goods-list` with `columns="auto"` / omitted resolves 2 columns with
  round-robin placement on the server (`clientWidth=0`) and re-assigns by real
  container width and card heights after upgrade — fix numeric `columns` and
  lock the container breakpoint if column structure must not shift; (3) use
  timezone-offset ISO strings in `logistics` `steps.time` for a timezone-stable
  `<time datetime>`; (4) `order-list` takes cards in its default slot (light
  DOM), so `oas-order-card` children are serialized recursively as nested DSD.
- Transaction / form / utility batch (12 components: `oas-coupon`, `oas-sku`,
  `oas-filter`, `oas-address`, `oas-invoice`, `oas-time-select`, `oas-matrix`,
  `oas-rank`, `oas-chips-input`, `oas-code-button`, `oas-search-bar`,
  `oas-rolling-text` — clearing all remaining category-A `NOT_SSR` candidates,
  which drops from 12 to 0 and `NOT_SSR` from 65 to 53 items at that stage — current
  total is 51 as noted above): all support real `hydrate()` and deterministic
  synchronous rendering. Boundaries: `coupon` (list mode) only promises the
  **closed state** (visible trigger button with default label plus the hidden
  list overlay skeleton `hidden`, no portal session; list selection is
  interaction-only in-memory state with no attribute preselection channel —
  `selected` is a card marker only and does not select list items; open-state SSR
  is not promised). `filter` likewise only promises the **closed state** (visible
  trigger / sort bar with hidden overlay and panel skeletons `hidden`, no portal
  session; open-state SSR is not promised). `sku` only promises the
  explicit `layout="embedded"` form (embedded SKU panel with nested `oas-price`
  DSD; `layout="popup"` moves into a non-whitelisted `bottom-sheet` and is not
  promised). `time-select` renders an explicit `start-date` anchor directly; when
  omitted it uses the server's local date for the snapshot and recomputes from
  the client's local date after upgrade (same clock precedent as
  `relative-time` — pass `start-date` explicitly to avoid cross-timezone or
  midnight differences). `rolling-text` snapshots the static target digit frame
  (full sr-only label); roll animation takes over on the client. `address` and
  `invoice` use a fixed shadow-scoped id prefix (ids/radio names are isolated per
  shadow root and deterministic across renders). Native controls
  mirror initial values onto HTML content attributes (`value` / `checked` /
  `<option selected>` / `<textarea>` text) in `update()` via a shared helper
  (`address` / `invoice` / `matrix` / `sku` share the same implementation, and
  `search-bar` syncs `defaultValue`), so initial values are visible without JS
  and DOM attributes stay identical after upgrade. `matrix` computes roving tabindex from the row value in a
  single pass to avoid tabindex drift on rebuild. `invoice` binds segment button click/keydown via container event delegation (bound once in `bind()`, signature excludes `type`), so segment buttons are reused as-is during hydration without any signature hack. `code-button` snapshots
  the initial non-cooling state (no interval on the server). `search-bar`
  snapshots the pre-focus closed panel with the `value` attribute on its input,
  and `history` / `hot` / `suggestions` ride named slots in light DOM.
- Category-B wrap-up batch (2 components: `number-keyboard` and
  `page-loading` — all remaining category-B candidates are cleared and
  `NOT_SSR` drops from 53 to 51 items: category-C 50 + enhancement 1): both
  add minimal `hydrate()` overrides. `number-keyboard` (plan A): with
  `random` set, the SSR render phase skips `Math.random` shuffling via the
  `isSsrRuntime()` gate and outputs the natural `1..9,0` digit order
  (byte-identical across repeated `renderToString` calls); after browser
  upgrade `update()` shuffles normally on the client (each client mount is
  truly random, SSR never participates; the outer `.kb` skeleton node is
  reused in place). `page-loading` (plan A): SSR snapshots open state in
  place following `portal="off"` semantics because `mountOverlayPortal`
  already refuses to mount during SSR (`isSsrRuntime()` guard returns
  null), so even the default `portal` emits the inline `mask`/`panel`
  skeleton with label, spinner, skeleton rows or progress without any
  portal mounting on the server; after upgrade the client can create a
  portal session normally (fixed viewport coordinates unchanged) and
  `close()` / disconnect tears it down cleanly with no orphan portal
  hosts. Embedded mixed-page fixtures use explicit `portal="off"`
  (transparent mask variable and pointer-events disabled) so a full-screen
  mask never covers sibling components on the test page.
**Enhancement SSR mode (1 entry, non-DSD): `oas-sidenav`** — the only non-DSD entry
that **can** server-render, so "not in the DSD whitelist" does not mean
"client-only". On the server in bare Node, use the pure render export
`renderSidenavHtml` (returns the inner `<nav>` subtree only) and
`renderSidenavStyleTag()` (returns a `<style data-oas-sidenav-style>` tag) from
`@oas-ui/ui/navigation/sidenav/render`, and wrap the inner markup in an
`<oas-sidenav>` host carrying matching `items` / `value` / `expanded` / `label`
attributes. Once the client loads `@oas-ui/ui/navigation/sidenav` (or the full
entry), it compares `data-items-sig` and takes over in place — when signatures
match it **does not rebuild DOM** and node identity is preserved. Calling
`renderToString('oas-sidenav', …)` throws a non-whitelist error:

```ts
import { renderSidenavHtml, renderSidenavStyleTag, type SidenavItem } from '@oas-ui/ui/navigation/sidenav/render'

declare const items: SidenavItem[]
declare const expanded: string[]

const label = 'Documentation'
const jsonAttr = (value: unknown) => JSON.stringify(value).replace(/'/g, '&#39;')
const inner = renderSidenavHtml({ items, value: '/en/guide/getting-started', expanded, idPrefix: 'docs-nav', label })
const html =
  renderSidenavStyleTag() +
  `<oas-sidenav label="${label}" items='${jsonAttr(items)}' value="/en/guide/getting-started" expanded='${jsonAttr(expanded)}'>${inner}</oas-sidenav>`
void html
// Send html as raw HTML in the server response stream (do not expect v-html / innerHTML to attach DSD); hydration takes over on upgrade
```

Two easy-to-miss details: ① **Register item icons on the server first** — the
`render` subpath alone only guarantees `chevron-down` and deliberately avoids
pulling in the full icon set. If `items` use `icon` names, run
`import '@oas-ui/icons/register'` (or targeted `registerIcon` calls) **before**
`renderSidenavHtml` on the server. Because `data-items-sig` hashes only items and
the id prefix (not icon-registry state), an SSR tree missing item icons still has
a matching signature on the client, so upgrade keeps the SSR DOM as-is and does
not fill the missing icons. ② **Keep `label` identical on both ends** — pass the
same value to `<oas-sidenav label="…">` and `renderSidenavHtml({ label })` (omit
on both to use the default `'Site navigation'`); otherwise `syncLabel` on upgrade
resets the SSR `aria-label` to the default label. Use `jsonAttr` above to escape
`'` inside single-quoted JSON attributes. Pure CSR from an empty
`<oas-sidenav items="…">` also renders the same template on first connection
(item icons are looked up from the client icon registry).

- Form components: dropdown-panel components (auto-complete / combobox /
  cascader / tree-select / mentions / date-picker / time-picker / color-picker)
  snapshot the closed state (the panel skeleton carries no popup content; the
  browser opens it on interaction after upgrade); upload snapshots the empty
  list; the textarea autosize height is the un-measured state (corrected on the
  first frame after hydration via rAF).
- Data-display components: pure-presentation components
  (card / avatar / qrcode / watermark / descriptions / statistic / masonry /
  comment / gradient-text / aspect-ratio and the sub-components collapse-item /
  descriptions-item / timeline-item / list-item) snapshot the full visuals;
  chart / code / equation are synchronous deterministic renders (SVG paths,
  regex highlighting, and the LaTeX subset are pure computation — no canvas and
  no async work), so the snapshot carries the complete graphics and
  highlighting; dynamic components (carousel / countdown / number-animation /
  marquee) snapshot the initial frame / initial value (carousel syncs the
  transform and indicators from `index`, countdown renders the full initial
  value, number-animation renders the target when `duration=0` or the initial
  value otherwise) and the browser takes over animation and timers after
  upgrade; virtual-list snapshots the first-screen window rows at `scrollTop=0`
  plus top/bottom padding placeholders (the window is computed purely from
  `height` / `item-height` / `buffer` attributes, not scroll measurement), and
  the window recomputed from the same attributes after upgrade is identical;
  log adopts the snapshot rows incrementally and marquee re-syncs its clone
  group idempotently — neither duplicates DOM.
- Navigation/layout components: static-structure components (tabs /
  steps / pagination / breadcrumb / segmented / flex / page-header / container /
  grid / splitter, etc.) snapshot their full structure; floating-trigger
  components (dropdown / context-menu / hover-card / command / tour / speed-dial)
  default to the closed panel and snapshot the trigger skeleton (a server-direct
  `open` snapshot includes the full overlay), with the browser opening them on
  interaction after upgrade; visible-menu components (menu / menubar /
  navigation-menu / toolbar) snapshot the menu structure (submenus default to
  collapsed).
- Pure-presentation and framework-container components: the pure-presentation components badge /
  button-group / icon / kbd / label / link / space / visually-hidden snapshot
  their full visuals (badge count, kbd key caps, space host inline layout
  styles); tooltip / popover default to the closed state and snapshot the
  trigger slot plus the hidden bubble skeleton (content/title text is synced;
  positioning is computed only when triggered); config-provider / app snapshot
  the subtree as-is with their container attributes in place, with nested
  children covered by the nested recursive serialization.
- Nested recursive serialization: light-DOM child elements that are **upgraded
  and have a non-empty `shadowRoot`** are wrapped into nested
  `<template shadowrootmode="open">` blocks (with `data-oas-ssr` and `data-oas-ssr-v`
  fingerprint meta) at the start of their content. Preloading (`ensureNestedTags`)
  only preloads `WHITELIST` tags found in `slotHTML`, but loading a parent's
  directory entry also registers same-directory non-whitelist sibling tags (in
  an isolated bare-Node run, `<oas-menu-item>` inside `oas-menu` was registered by
  the menu directory entry, upgraded, and emitted as nested DSD). Unregistered /
  non-upgraded children without a `shadowRoot` are emitted as normal open/close
  tags + light DOM (no DSD `<template>`); `<template>` `.content` is not traversed;
  children inside a component's **shadow** are wrapped only for tags in that
  component's `static ssrNestedShadowTags` list. On browser upgrade, after tag and
  `data-oas-ssr-v` checks, subclass `hydrate()` runs; tags that do not override
  `hydrate()` inherit the base default (`false`) and safely fall back to a full
  `render()`. Light DOM uses live post-sync serialization (e.g. `hidden` on
  inactive tabs panels). Exact boundaries are detailed under "Whitelist and
  boundaries" below.
- Final whitelist batch (nine components): conversation `message-actions` /
  `tool-call`, form `swatch` / `picker`, feedback `pull-refresh` / `notice-bar`,
  data `image-group` / `swipe-cell`, and navigation `index-bar`. Snapshot
  structure is driven purely by attributes: picker derives its columns, selection
  and initial scroll position from `value` (no measurement — without JavaScript
  the columns still scroll natively, but selection mapping/write-back does not
  run, so the snapshot only shows the initial selection); swipe-cell renders the content layer at offset 0 and never
  drops a host-provided `open` because the SSR width is 0 (width is corrected
  after upgrade); index-bar reuses the snapshot section/letter nodes (header UIDs
  stay stable) and keeps the user-selected section when a programmatic jump
  target is unreachable (no second `oas-change`); image-group collects child
  images synchronously inside `update()`. notice-bar sets `aria-live="off"` while
  auto-rotating items (so it does not interrupt screen readers) and `polite` for
  a single item / reduced-motion; the SSR pass cannot evaluate
  `prefers-reduced-motion`, so a multi-item snapshot always carries
  `aria-live="off"` and converges to the real preference after upgrade.
  notice-bar's `scrollable` mode also does not materialize its embedded
  `<oas-marquee>` during SSR: the renderer serializes the host light DOM only, so
  the snapshot keeps the single default-slot projection (probe) and hydrates the
  marquee on upgrade — otherwise the source copy plus the marquee clone would
  both render as plain content (duplicated text, doubled bar height, broken
  overflow clipping). Connected timers and document/scroll/gesture
  listeners are cleaned up on disconnect and their cleanup is re-registered on
  reconnect; an in-flight gesture is not resumed across a detach (it is treated
  as cancelled: rebound, zero events); one interaction dispatches exactly one
  event.
- The snapshots of the layout-measuring components
  (affix / ellipsis / scroll-area) are the un-measured state (happy-dom reports
  all-zero layout), the first frame after upgrade matches the snapshot, and the
  real layout is applied on the next frame — this is the intended semantics of
  the flicker mitigation.
- True hydration: upgrade skips the shadow rebuild (DOM references are kept),
  only caching nodes, binding events, and running incremental `update()`;
  a missing or mismatched snapshot fingerprint version (`data-oas-ssr-v` vs the
  runtime `SSR_SNAPSHOT_VERSION`) or a structure mismatch falls back to a full
  re-render.

## Why

1. `customElements.define` requires a real DOM.
2. Shadow DOM styles and layout depend on browser rendering.
3. Event dispatch (`oas-change` and other CustomEvents) only matters in the browser.

A DSD static snapshot solves progressive enhancement ("structure visible without
JS"); interactivity is still handled by the browser runtime, so the
`customElements.define` and event-dispatch boundaries are unchanged.

## Three-line setup (client)

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.js"></script>
```

## Testing

- Unit tests run in happy-dom (a simulated DOM); a dedicated regression case
  covers the base class reusing an existing declarative shadow root.
- e2e tests run in real Chromium and also run axe accessibility audits.
- DSD static-page e2e: a static page is generated with `renderToString` at build
  time, verifying structure and styles are visible without JS, upgrade raises no
  `NotSupportedError` and no console errors, screenshots before/after upgrade
  show no flicker, and events are dispatchable.
- This docs site (Vitepress) is an SSR site: demo pages dynamically import
  components after `onMounted`, serving as an SSR boundary regression case.
