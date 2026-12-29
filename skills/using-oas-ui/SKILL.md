---
name: using-oas-ui
description: Use when building UI with OAS-UI web components in HTML, React, Vue, Nuxt, or Next.js, or when choosing OAS-UI packages, wiring oas-* events, theming/dark mode, i18n/locales, SSR, icons, or debugging custom-element behavior.
license: MIT OR Apache-2.0
---

# Using OAS-UI

OAS-UI is a framework-agnostic **Web Components** library. Every `oas-*` tag is a native custom element, not a React/Vue component. Render it as a tag, style it with CSS variables, and listen for `oas-*` CustomEvents.

## Install and register

```bash
pnpm add @oas-ui/ui @oas-ui/theme
```

```ts
import '@oas-ui/theme' // tokens + light/dark/high-contrast
import '@oas-ui/ui/basic/button' // preferred: only the component you use
```

`@oas-ui/ui` registers everything (large); use subpath imports for production. Do not import internal files such as `@oas-ui/ui/dist/basic/button/oas-button.js` — those export definitions but do not self-register.

CDN: load `@oas-ui/theme/index.css` plus an IIFE bundle before using tags:

- `dist/cdn.all.js` — fixed all-in-one bundle of all 11 families (available since v2.7.3; recommended for full-bundle pages that use floating `@2` URLs).
- `dist/cdn.js` — currently the same full 11 families; **from v2.8.0 it switches to the general set** (all families minus `commerce`, `workbench`, `conversation`). Floating URLs such as `@oas-ui/ui@2/dist/cdn.js` will follow that switch automatically: switch `src` to `dist/cdn.all.js` before v2.8.0 if you need the full set. General-only users keep `cdn.js`; scenario users after v2.8.0 combine `cdn.js` with the needed `dist/cdn/<family>.js` per the migration ledger (`/deprecations.json`). Scenario family bundles are not standalone general pages on their own.
- Family bundles such as `dist/cdn/basic.js` or `dist/cdn/navigation.js` inline the base runtime, config-provider/app, and all 57 built-in icons. Among family bundles, `theme-editor` ships only in `dist/cdn/framework.js` since v2.7.3 (the 10 non-framework family bundles no longer inline it; full/general single-file bundles include the framework family).

Icons referenced by name (for example `icon="check"`) need `import '@oas-ui/icons/register'` with on-demand ESM subpath imports (and on the server before `renderSidenavHtml` when sidenav item `icon` names are used). All CDN IIFE bundles (`cdn.all.js`, `cdn.js`, and `cdn/<family>.js`) already inline and register the 57-icon built-in set; slot-provided icons need no global icon registration.

## Framework events

| Host | Correct |
| --- | --- |
| React 19 | `onoas-click={handler}` (`"on" + exact event name`, all lowercase) |
| React 17/18 | `ref` + `addEventListener('oas-click', …)` in `useEffect` |
| Vue | `@oas-click="handler"` |
| Plain DOM | `el.addEventListener('oas-click', handler)` |

```tsx
<oas-button type="primary" onoas-click={(e) => console.log(e.detail.originalEvent)}>
  Save
</oas-button>
```

`onOasClick` is **not** bound to `oas-click`; `onClick` only receives the native click. Event handlers receive a `CustomEvent`; read `event.detail`, not a React SyntheticEvent.

## Attributes, properties, and control

- HTML attributes are strings: `<oas-button type="primary" disabled>`.
- Arrays/objects and post-upgrade values use **properties**: `el.items = [...]`, `el.value = ...`. Set them after the element is upgraded (`customElements.whenDefined` if needed).
- Only JSON-stringify when the component's API documents a JSON attribute.
- Controlled usage: listen to `oas-change`/`oas-input`, then write the new value back. Do not treat the attribute as the live value when a property channel exists.

## Data components (gantt / resource / scheduler)

- `oas-gantt`: `tasks` (property/JSON) with `parent`/`children` WBS, dependencies, `deadline`, `baseline { start, end, progress }`, `constraint`; `show-baseline`, `show-float` (total/free float), `show-critical-path`. Use `computeVariance(tasks)` for baseline deltas. Multi-project = project root summary tasks with children (one tree, not multiple gantt instances).
- `oas-resource`: `resources` (`workdays` 0=Sunday…6=Saturday, `holidays`, `capacityOverrides`, `skills`) and `tasks` (`priority`, `requiredSkills`, `project`); `levelResources(resources, tasks, { respectSkills, projectOrder })` is a pure deterministic leveling helper (shift/reassign).
- `oas-scheduler`: `view` month/week/day/agenda/resource/resource-week; `repeat` (RRULE subset incl. `count`/`byDay`), `endDate` for multi-day all-day events; `windowed` + `total` + `window-start` for server-side resource rows with `oas-window-request`; `exportIcs()` / `downloadIcs()` and `eventsToIcs(events, options)` (timeMode floating/utc/tzid).
- Windowed contracts: feed only the loaded slice; listen for `oas-window-request` and update `window-start` + data. For host-expanded repeats, strip `repeat` from the base event and send unique occurrence ids.

## Theme and SSR

- Dark: add `class="dark"` to `<html>` or set `data-theme="dark"`. `data-theme="high-contrast"` is also supported.
- Optional: `@oas-ui/theme/skins.css` (`data-skin`), `@oas-ui/theme/glass.css` + `glass-fluid.js` (`data-glass`).
- Nuxt/Next: `@oas-ui/nuxt` / `@oas-ui/next` handle registration and adapter wiring, but pick the SSR path deliberately (see below). Otherwise register components on the client; do not assume custom elements render meaningfully on the server without an SSR path.

## SSR and DSD (`@oas-ui/ssr`)

- Install server-side with `pnpm add @oas-ui/ssr` alongside `@oas-ui/ui` and `@oas-ui/theme`; always include `@oas-ui/theme` CSS on the page because snapshot styles reference `--oas-*` tokens. Never bundle `@oas-ui/ssr` into a client bundle, and never evaluate `@oas-ui/ui` side-effect imports during bare Node server module evaluation outside an SSR shim scope.
- `renderToString(tag, attrs, slotHTML, { locale })` from `@oas-ui/ssr` is **async** (first call installs the DOM scope and dynamically imports component modules). It renders **only the 207 DSD-whitelisted tags** at top level; a non-whitelisted top-level tag **throws** (no silent fallback). Call it only on the server (Nitro route, RSC server code, worker, build script).
- **Known v2.7.3 bare-Node pitfall (slotted `<oas-button>` triggers)**: in real bare Node, all 207 whitelist tags succeed with `slotHTML = ''`, **but** slotted `<oas-button>` triggers inside `oas-dropdown` / `oas-popconfirm` / `oas-popover` / `oas-tooltip` (e.g. `renderToString('oas-dropdown', attrs, '<oas-button>…</oas-button>')`) throw `TypeError: Value of "this" must be of type EventTarget`. Cause: the shim's `GLOBALS` list omits `EventTarget`, so `oas-button`'s `addEventListener` wrapper captures Node's native `EventTarget.prototype.addEventListener` and a parent attaching listeners to the slotted button applies it to a happy-dom element. **Verified workaround**: pass a native `<button type="button">` (or `<span>`) as the slotted trigger in bare-Node SSR (all four verified deterministic with DSD output). Adding `EventTarget` to the shim scope also turns all failing cases green.
- **51 `NOT_SSR` entries are settled** (category A/B promotion candidates are both 0): 50 category-C entries + 1 `enhancement` entry:
  - 31 `subcomponent` tags (no standalone top-level `renderToString` entry — calling it on a subcomponent tag throws). Nested in light DOM, serialization is driven by **upgraded shadow presence**, not a strict whitelist filter: `ensureNestedTags` preloads `WHITELIST` tags from `slotHTML`, but loading a parent's directory entry also defines same-directory sibling subcomponents (e.g. loading `oas-menu` also defines `oas-menu-item`, so `<oas-menu-item>` in light DOM **does** get a nested DSD `<template>` with its own `data-oas-ssr` meta). Children without a non-empty `shadowRoot` (unregistered tags, Light DOM `oas-sidenav`, plain HTML elements) are emitted as normal tags + light DOM without a DSD `<template>`; `<template>` `.content` is never traversed; shadow-internal nested children are wrapped only for tags in `static ssrNestedShadowTags`. On upgrade, tags whose `hydrate()` is not overridden inherit base `hydrate() === false` and safely fall back to a full `render()`.
  - 5 `imperative` custom-element tags (`oas-message`, `oas-notification`, `oas-toast`, `oas-snackbar`, `oas-loading-bar`); `confirm()` is also an imperative function reusing the whitelisted `oas-modal` tag, not a separate custom-element tag.
  - 1 `dev-tool` (`oas-theme-editor`) and 10 `client-only` tags (host-controlled overlays such as `oas-bottom-sheet` or browser-bound components such as `oas-scanner` / `oas-signature`; per-tag reasons in `NOT_SSR` notes).
  - 3 category-C entries still labelled `reason: 'pending'` (`oas-password-strength`, `oas-map-drill`, `oas-map-points`) because function handles / element references cannot be serialized — they are settled non-SSR items, **not** unfinished backlog.
  - `enhancement` (1) = `oas-sidenav`: it **does SSR**, via its dedicated Light DOM render export, not `renderToString` (see below).
- Common DSD snapshot boundaries: `oas-coupon` (list mode) and `oas-filter` promise closed state only (`coupon` list selection is interaction state, not attribute-driven; `selected` is a card marker); `oas-sku` promises explicit `layout="embedded"` only; `oas-number-keyboard` renders natural `1–9,0` on the server and really shuffles on client upgrade; `oas-time-select` needs explicit `start-date` for timezone-stable snapshots; `oas-map` snapshots a default 520px frame and corrects via ResizeObserver after upgrade.
- **Counted shim scope**: `renderToString` shares a refcounted scope across module copies. In bare Node it installs 17 happy-dom globals on `globalThis` for the scope and restores original descriptors when the in-flight count reaches 0. If any DOM core global (`window` / `document` / `customElements` / `HTMLElement`) already exists, it **adopts** the host realm instead of replacing its globals (preserves the host `customElements` registry), fills only missing globals from the host Window realm, and temporarily sets `window.__OAS_SSR__` (restored on exit).
- **Worker isolation still required for mixed Nitro + Vue SSR**: in bare-Node Nitro routes, the self-built DOM globals exist on `globalThis` during the in-flight render/import window; a concurrently first-evaluating `vue-router` module can cache `isBrowser = true` and make later Vue page renders fail with `500 history is not defined`. Run DSD rendering in a worker / subprocess / separate service whenever the same process serves Vue pages (pure DSD-only fragment processes are exempt).
- **DSD delivery and hydration**: native `<template shadowrootmode="open">` attaches only at **document parse time**, never via `innerHTML` / `v-html`. For runtime fragment injection, load `@oas-ui/ssr/polyfill` **before** `@oas-ui/ui`. On upgrade, matching `data-oas-ssr-v === SSR_SNAPSHOT_VERSION` (import `SSR_SNAPSHOT_VERSION` from `@oas-ui/ssr`, do not hardcode) and structure trigger true hydration (`hydrate()`); otherwise the component falls back to a full render.
- Framework paths: Nuxt DSD uses a raw Nitro HTML route (`@oas-ui/nuxt/ssr` `renderOasToString` in `server/api`, never Vue `v-html`) plus worker isolation; ordinary Vue template tags via `@oas-ui/nuxt` are plain CSR (no DSD). Next DSD uses `<OasComponent>` from `@oas-ui/next/server`; Next 16 `<OasRegistry>` from `@oas-ui/next` is browser-guarded and safe directly in root layout (no `useEffect` workaround needed).
- Caching: key by tag + normalized attribute order + `slotHTML` + effective `locale` + `SSR_SNAPSHOT_VERSION`, and pass a build/package `cacheNamespace` for cross-deployment caches (fold locale-override / icon-registry / ICU / `TZ` revisions into it). Do not cache clock-dependent tags (`oas-relative-time`, `oas-countdown`, `oas-calendar`, `oas-date-picker`, `oas-gantt`, `oas-scheduler`) without time bucketing. `slotHTML` is unsanitized raw HTML and `attrs` keys must be trusted attribute names — pass only trusted or pre-sanitized input.

## New in v2.7.3: `oas-sidenav` and `oas-map`

- `oas-sidenav` is a **Light DOM** site link tree (`extends HTMLElement`, no Shadow DOM). Inputs: `items` (attribute JSON or array property: `{ label, value?, href?, target?, rel?, icon?, iconColor?, disabled?, children? }[]`), `value` (active leaf match = `value ?? href`, at most one `aria-current="page"`), `expanded` (group keys; group key = `item.value` or fallback `group-<indexPath>`; omitted `expanded` seeds active leaf ancestors on connect), `label` (`nav` `aria-label`), `tree-lines` / `treeLines` (default off).
  - User group toggles emit `oas-expand-change` (`detail: { expanded }`, bubbles + composed); programmatic `value`/`expanded` writes are silent and update in place. Leaf links are native `<a>` links (no `oas-select`, no menu arrow-key roving; use `oas-menu` for command menus and `oas-sidebar` for app-shell drawer/flyout chrome). Disabled leaves keep `href` but block activation and use `tabindex="-1"`.
  - **SSR without DSD** (bare Node, pure string functions): import `renderSidenavHtml` and `renderSidenavStyleTag` from `@oas-ui/ui/navigation/sidenav/render` (or `@oas-ui/ui/navigation/sidenav` client entry, which re-exports them alongside registering the tag). `renderSidenavHtml({ items, value, expanded, label, idPrefix })` returns the inner `<nav>` only; wrap it in `<oas-sidenav items='…' value="…" expanded='…' label="…">…</oas-sidenav>` and place `renderSidenavStyleTag()` in `<head>` once. Escape `'` as `&#39;` in JSON attributes. Pass the same `label` on the host attribute and in `renderSidenavHtml` so upgrade does not overwrite `aria-label`.
  - **Pre-register item icons on the server** when `items` use `icon` names (`import '@oas-ui/icons/register'` or targeted `registerIcon` before calling `renderSidenavHtml`): the render subpath alone only guarantees `chevron-down`, and `data-items-sig` hashes items/idPrefix (not icon registry state), so a matching-signature client upgrade adopts the SSR DOM as-is and will not fill missing item icons. Client CSR from an empty `<oas-sidenav items="…">` also works after loading `@oas-ui/ui/navigation/sidenav`.
- `oas-map` is a zero-dependency SVG choropleth map. `geojson` (FeatureCollection of Polygon/MultiPolygon features) and `values` (`Record<regionKey, number>`) support property and JSON attribute channels; `insets` (max 2 windows) also supports both. `region-key` (default `name`), `bins` (2–12 or omit for continuous), `legend` (`"false"` hides), `locale`, `projection` (default `mercator`) are attributes; `colors` (`[from, to]` endpoint override) is **property-only**.
  - Events: `oas-region-click` (`detail: { key, properties, value, inset?, insetIndex? }`) and `oas-map-render` (`detail: { svgWidth, svgHeight, project }`); method `project(lon, lat)` returns pixel coordinates or `null`. Host supplies all boundary data and values (nothing is bundled).
  - Optional layers/helpers are separate subpaths and are **not** included in the main/full/CDN bundles: `@oas-ui/ui/data/map/drill` (`oas-map-drill`, `loadLevel` function property, forwards `oas-region-click` with `level` — listen in bubble phase), `@oas-ui/ui/data/map/points` (`oas-map-points`, `map` element property + `points` property), `@oas-ui/ui/data/map/projections` (side-effect import registers `equirectangular` and `natural-earth` for `projection`), `@oas-ui/ui/data/map/topojson` (`topoToGeo`). SSR: `oas-map` is DSD-whitelisted; `oas-map-drill` and `oas-map-points` are not.

## i18n and locales

- 16 built-in packs: `zh-CN` (default), `zh-Hant`, `en`, `ja`, `ko`, `de`, `fr`, `es`, `pt-BR`, `ru`, `ar`, `hi`, `th`, `uk`, `he`, `fa`; `ar` / `he` / `fa` are RTL, and `pt` is a compatibility alias of `pt-BR`.
- Global switch: install `@oas-ui/i18n` alongside `@oas-ui/ui` (`pnpm add @oas-ui/i18n`), then `import { loadLocale, setLocale } from '@oas-ui/i18n'` — `await loadLocale('ja')` then `setLocale('ja')`; `setLocale(localeObject)` registers and switches in one step (packs are also available as `@oas-ui/i18n/<locale>`).
- Locale tags are BCP 47-normalized: `zh-TW` → `zh-Hant`, `zh` / `zh-Hans` → `zh-CN`, `en-US` → `en`, `pt` → `pt-BR` (`pt-PT` is not treated as `pt-BR`).
- Scope a subtree with `<oas-config-provider locale="ja">`; SSR with `renderToString(tag, attrs, html, { locale: 'ja' })`.
- Built-in component text (empty states, validation, buttons) comes from these packs — do not hardcode translations. Register custom packs with `registerLocale({ name, messages, dir? })`.
- Data and form components take a component-level `locale` attribute (`oas-table`, `oas-gantt`, `oas-scheduler`, `oas-chart`, `oas-calendar`, `oas-rate`, …); `oas-table` also takes `timezone` (IANA name, e.g. `Asia/Shanghai`). Resolution order is component attribute > `oas-config-provider` > global locale. Set them explicitly under SSR or any setup where server and client default ICU differ, so number/date formatting stays hydration-stable.

## Overlays open in a portal by default

Floating overlays portal by default, including `oas-modal`, `oas-drawer`, `oas-select`, `oas-dropdown`, `oas-popover`, `oas-tooltip`, `oas-popconfirm`, `oas-command`, and more (full coverage and per-surface exemptions: `/guide/responsive`; `portal` defaults to `on` on tags that declare it). Panels open under a `.oas-portal-<component>` host. The default mount target resolves to the fullscreen element when the owner is in its logical subtree, otherwise body (or the component's own shadowRoot when the fullscreen element is the owner itself).

- Style the panel with document-scoped `.oas-portal-<component>::part(...)` — component-scoped `oas-x::part(...)` no longer matches while portaled (`::part` is for CSS stylesheets, never `querySelector`).
- Query or test via document ARIA roles or `.oas-portal-<component>` (`portalHost.shadowRoot.querySelector('[part=…]')` for panel parts, `portalHost.querySelector(...)` for bridged light nodes). While portaled, `component.querySelector(...)` finds **neither** the panel **nor** bridged light-DOM nodes (both are physically moved under the portal host and returned to original positions when the session is destroyed). Use `portal="off"` to keep an instance in place.
- `portal="off"` keeps panels in place except on components that declare `append-to` (`modal`, `drawer`, `tooltip`, `popover`, `hover-card`, `command`, `menubar`, `breadcrumb`, `tour`, `citation`): there a **matched** explicit `append-to` target overrides `portal="off"`, while an invalid/unmatched selector falls back in place. Tags without `append-to` ignore it. Components also differ on nested-shadow hosting (`getRootNode() !== document`): some require `document` root (e.g. `modal`, `drawer`, `tabs`, `breadcrumb`), while others such as `popconfirm`/`dropdown` still portal — set `portal="off"` explicitly if local in-place rendering matters.
- Only bridged slot (light DOM) subtrees are forwarded: their bubbling `oas-*` and native events are re-dispatched on the component element as clones (same `detail` / `target` / `composedPath`). Panel-internal events stay on the `.oas-portal-<component>` host — listen there for them.
- Any ancestor capture listener (`document` / `window` / framework root) sees the original event first, then one clone per forwarded portal level (N+1 arrivals for N nested portals; the bubble phase delivers exactly once). Dedupe capture delegates by `event.type` + `event.target` within one synchronous dispatch (reset in a microtask), or prefer bubble listeners / ARIA assertions.
- `Tab` `keydown` is never cloned (native path; keeps WebKit focus-trap cancellation working), and custom event names outside the library's forward list are not forwarded — listen on the `.oas-portal-<component>` host or set `portal="off"`.

## Do not

- Invent props or enum values. Read the component's `## API` section, `/api-manifest/oas-<name>.json`, or `llms.txt`. Example: `oas-button` **does** have `variant` (`solid` / `outlined` / `dashed` / `filled` / `text` / `link`); its `type` is `default` / `primary` / `success` / `warning` / `danger` / `text` (no `info` on button), and native form submit/reset uses `html-type="submit"` / `html-type="reset"`, not `type="submit"`.
- Use `onClick`/`onOasClick` for OAS events.
- Assume `@oas-ui/react` is published; it is an in-repo adapter and not required for React 19.
- Assume the tag works before its side-effect import has registered it.

## References

Read on demand instead of fetching the whole corpus:

- Component markdown mirror: `https://oas-ui.dev/components/<name>.md` (English: `https://oas-ui.dev/en/components/<name>.md`)
- Structured API manifest (attrs / events / slots / CSS custom properties): `https://oas-ui.dev/api-manifest/oas-<name>.json`
- Deprecations and legacy aliases: `https://oas-ui.dev/deprecations.json`
- Docs index: `https://oas-ui.dev/llms.txt` (use `/llms-full.txt` only for cross-component search)
- Component API/demo: `https://oas-ui.dev/components/<name>`
- Getting started (CDN dual form & v2.8.0 migration): `https://oas-ui.dev/guide/getting-started` (`.md` mirror at `/guide/getting-started.md`)
- SSR guide (207 DSD whitelist, 51 settled non-DSD entries, `oas-sidenav` Light DOM SSR recipe): `https://oas-ui.dev/guide/ssr.md`
- Responsive & portal contract: `https://oas-ui.dev/guide/responsive.md`
