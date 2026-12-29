---
description: "Component-internal adaptation uses container queries (host container width); page skeletons use viewport breakpoints — the split, the named-container conventions, overlay portal-by-default with fullscreen / modal-background / soft-keyboard / print adaptation, and the browser floor."
---

# Responsive layout: viewport breakpoints and container queries

OAS-UI has two responsive axes: **page skeletons** (grid, sidebar, full-page layout) switch on viewport width, while **component-internal adaptation** (panel stacking, compact density, inline media layout) switches on the host container width. They complement each other.

## Two axes

| Axis | Measured against | Typical use | How |
| --- | --- | --- | --- |
| Viewport breakpoints | Browser window width | Page skeletons, grid column counts, sidebar collapse, dark / print / reduced motion | `@media`; breakpoint values sm 640 / md 768 / lg 1024 / xl 1280 (mobile-first `min-width`), each layout component keeps its own `BREAKPOINTS` constant and JS checks go through `shared/container-breakpoint` |
| Container queries | Width of the container the component sits in | Panel stacking, compact density, inline media layout | `container-type: inline-size` + `@container <name> (...)` |

The difference shows up when a component is embedded in a narrow column or narrow card while the viewport is wide: viewport-based rules never fire (the window is wide), container-based rules adapt to the space actually available — the most common real-world situation once a component lives inside a layout.

## Choosing between them

- **Component-internal layout** (a component arranging its own parts) → container queries. The condition is "container width", not "window width".
- **Page skeletons and page-level behavior** (grid columns, sidebar shape, theme / print / reduced motion) → viewport breakpoints. These belong to the page, not to one component's available space.
- When in doubt ask: *does this layout serve the page as a whole, or this component inside its current container?* The latter is always a container query.

## Conventions inside components

Container queries inside components follow these rules (a naming-pair guard lives in `style-conventions.test.ts`):

- **The container type goes on a sized container node**: `container-type: inline-size` only on block-level or explicitly sized nodes. Putting it on a shrink-to-fit content node (title wrapper, badge, inline element) collapses that content under size containment — the host container must have a definite width of its own.
- **Container-type hosts also declare a width**: give the host `inline-size: 100%` (or `width: 100%`). Without it, once the component sits in a flex row or a grid cell its width falls back to content sizing, and under size containment that contribution is 0 → the host collapses to zero width (a category tree rendered one character per line, a panel squeezed into a sliver — both are this symptom).
- **Side effect of layout containment**: `container-type` also brings `contain: layout` — the host becomes a **containing block for layout** (absolutely / fixed positioned descendants resolve against it, and it forms its own formatting context). If the host has overlays that rely on an outer positioning context (dialogs, dropdowns), do not place those overlays inside a container-scoped component.
- **Named queries**: every container sets `container-name` (`oas-transfer` / `oas-upload` / `oas-time-select` / `oas-card` …) and every query names it, so nested components never resolve to the nearest anonymous container.
- **Card-like components**: the container goes on the outermost wrapper inside the shadow root (a card is its own content; content nodes never become containers).
- Already adapted: `oas-transfer` (panels stack vertically in narrow containers), `oas-upload` (crop stage steps down its zoom), `oas-time-select` (dates and slots stack), `oas-card` (horizontal cards stack to media-above-text in narrow containers), `oas-masonry` (column breakpoints follow its own width), `oas-category` (single column in narrow containers), `oas-matrix` (row labels move above their cells in narrow containers).
- Switchable scope (opt-in `breakpoint-scope="container"`): `oas-grid` (item `span` / `offset` breakpoints), `oas-flex` (`direction` / `gap`), `oas-space` (`direction` / `size`). The default stays viewport-based; switch it when embedding in a narrow column or card. Under container scope the component needs a **definite width** (block flow or explicit width) — when the width is content-driven (an undefinite flex row / `inline-flex` / `fit-content`), direction and spacing changes feed back into the content width and may flip back and forth across a breakpoint (see the `oas-space` page).

### Components that keep viewport breakpoints, and why

| Component / capability | Why it stays viewport-based |
| --- | --- |
| `oas-grid` `columns` breakpoints (auto-equal columns) | This is a **page-skeleton** column decision (how many columns the page has), not component-internal shape; and a container cannot query itself with `@container`, so the viewport is the direct signal |
| Default scope of `oas-grid` / `oas-flex` / `oas-space` breakpoints | Their default semantics are page-level skeletons; embedded cases opt in with `breakpoint-scope="container"` so existing page behavior does not change |
| Dark / print / reduced motion / `pointer: coarse` / `forced-colors` | User preferences and device capabilities — unrelated to how wide a container is; media queries are the right axis |
| Docs-site skeleton (sidebar, page columns) | Whole-page layout follows the window, not any single component's available space |

> One question decides it: **does this layout serve the page as a whole, or this component inside its current container?** The former is viewport, the latter container; when both could express it, prefer the container — but never convert a page skeleton to a container query.

```css
/* Component side: the host is a sized block, so the container type does not collapse it */
:host {
  display: block;
  inline-size: 100%;
  container-type: inline-size;
  container-name: oas-demo;
}

/* Named query: judged only by this component's container width */
@container oas-demo (max-width: 480px) {
  .panels {
    flex-direction: column;
  }
}
```

> Do not convert page skeletons to container queries: grid and sidebar switch on the whole page's available width, where media queries are direct and avoid confusing container semantics when skeletons nest.

## Overlays and embedding: portal by default

Anchored / fullscreen overlays rendered in-place with `position: fixed` get their containing block captured by transform / filter / backdrop-filter / contain ancestors (audit measurements: +17~670px offsets, fullscreen masks collapsing to the ancestor box) — our own modal ships backdrop-filter, so **a form nested in a glass container triggers it**; this is not a rare edge. `overflow: hidden` rounded cards also clip overflowing panels outright.

**Current status**: overlay panels **portal by default** — on open they move into a body-level host (the default backend is a `position: fixed; inset: 0; pointer-events: none` `div` with its own open Shadow DOM injecting the same component styles; opt-in `top-layer` `<dialog>` / `popover` hosts are covered below), and **when the session is destroyed** (normally after the close transition finishes; immediately on `portal="off"` or disconnect) the panel and bridged nodes are restored to their original parent and position and the portal host is removed. CSS variables (`forwardVars` on by default) / theme (a `.dark` or `data-theme` switch while open is followed automatically) / host-state attributes configured via `mirrorHostAttrs` / inherited typography context (the `inheritContext` channel for `direction`, font properties, `color`, `color-scheme`, etc. — enabled at all current shared portal call sites) are forwarded by the facility, and cross-Shadow-DOM config-provider injection (disabled / locale / size) stays reachable through logical anchors. `portal="off"` keeps panels in place (`append-to` precedence and nested-shadow exceptions below).

### Components covered by default portal (opt out per instance with `portal="off"`)

| Family | Components and overlay surfaces |
| --- | --- |
| Form dropdowns | Dropdown panels of `oas-select` / `oas-combobox` / `oas-tree-select` / `oas-cascader` / `oas-date-picker` / `oas-time-picker` (desktop expanded form; the mobile bottom-drawer form is exempted below), suggestion panels of `oas-auto-complete` / `oas-mentions`, the `oas-color-picker` panel (the `inline` embedded form does not portal) |
| Anchored dropdowns and hints | `oas-dropdown` menu panel, `oas-popconfirm` bubble, `oas-context-menu` menu, `oas-popover` panel, `oas-tooltip` hint, `oas-hover-card` preview card |
| Navigation and command | The "more" dropdown and tab context menu of `oas-tabs` (one shared `portal` attribute), the viewport mega panel / overflow-panel / backdrop of `oas-navigation-menu` (backdrop follows the attribute), the mobile drawer layer (mask + panel) / collapsed flyout / mobile trigger of `oas-sidebar`, the `oas-breadcrumb` collapsed "…" and per-item dropdown menus, the `oas-menubar` desktop first-level dropdowns / "···" overflow popup / nested multi-level submenus (the mobile hamburger panel stays in-place), `oas-command` palette, `oas-tour` guide overlay, `oas-citation` source preview card |
| High-layer overlays | `oas-modal` dialog and mask, `oas-drawer` panel and mask (without `append-to` they portal to a body/fullscreen host by default; an explicit `append-to` wins), `oas-upload` image preview and crop dialogs (narrow-container stage zoom preserved via mirrored `data-crop-scale`), `oas-bottom-sheet` (the `passive` embedded-driven mode does not portal), `oas-share-sheet`, `oas-backdrop`, `oas-curtain`, `oas-page-loading` |
| Data and commerce | Filter panel and cell overflow tooltip of `oas-table` (one shared `portal` attribute), the `oas-avatar-group` overflow panel, the `oas-chart` hover tooltip, the `oas-kanban` card move menu, the `oas-coupon` list overlay (`list` form), the `oas-filter` drawer-form panel |

Every component above defaults to `portal="on"` (empty or invalid values are treated as `on`; `off` is case-insensitive and reverts to in-place), but the boundary rules apply in layers rather than one blanket rule:

- **`append-to` exists only on components that declare it**: among v2.7.3 `portal` components, only the following 10 also declare `append-to` (going forward, check each component's API table for `append-to`) — `oas-modal` / `oas-drawer` / `oas-tooltip` / `oas-popover` / `oas-hover-card` / `oas-command` / `oas-menubar` / `oas-breadcrumb` / `oas-tour` / `oas-citation`. On these 10, an explicit `append-to` selector that **matches a valid target** takes precedence over `portal="off"`; an invalid or unmatched selector falls back in place (no portal session). Other `portal` components have no `append-to` attribute (setting it is ignored), so `portal="off"` always keeps them in place.
- **SSR render phase**: the shared `mountOverlayPortal` refuses to mount when `isSsrRuntime()` is true (returns `null`), so panels stay in place for snapshot serialization (embedded `passive` exemptions are covered below).
- **Embedded inside another component's shadow (`getRootNode() !== document`)**: behavior follows each component's mount guard, not a blanket in-place rule — components (or parts) that explicitly require `getRootNode() === document`, such as `oas-modal` / `oas-drawer` / `oas-tooltip` / `oas-popover` / `oas-color-picker` / `oas-tabs` / `oas-navigation-menu` / `oas-breadcrumb` / `oas-citation` and the `oas-sidebar` trigger, stay in place; panels that only check `open && portalOn()`, such as `oas-popconfirm` / `oas-dropdown` / `oas-page-loading`, can still portal to their default portal target (body / fullscreen host). Set `portal="off"` explicitly on an instance when local in-place rendering matters.

### Kept in-place: the exemption list

| Component / surface | Why it stays in-place |
| --- | --- |
| Mobile bottom drawers of the form family | The mobile forms of `oas-date-picker` / `oas-time-picker` / `oas-select` / `oas-cascader` / `oas-tree-select` / `oas-combobox` are carried by an `oas-bottom-sheet` nested inside the component's Shadow DOM — moving it would physically relocate the consumer's panel out of its shadow (losing all styles), so embedded carriers never portal |
| Hosts embedded inside another component's shadow (selected examples, not table-wide) | When the component element itself is carried inside another component's shadow (`getRootNode() !== document`) it is not moved out: the embedded forms of `oas-bottom-sheet`, the `oas-sidebar` trigger, the `oas-tabs` dropdown, `oas-navigation-menu` panels, `oas-modal` / `oas-drawer`, etc. (`popconfirm` / `dropdown` / `page-loading` are not in this exemption — see above) |
| Viewport-anchored components | `oas-back-top` / `oas-affix` / `oas-app-bar` / `oas-float-button` / `oas-speed-dial` / `oas-bottom-navigation` / `oas-offline`: `fixed` viewport anchoring is their feature; they stay in-place so they can live inside drawers / cards and inherit a local stacking context. Ancestor entrance animations must settle back to `transform: none`, otherwise `fixed` is captured by that ancestor. For `oas-float-button` (including `group` / `menu` modes) and `oas-speed-dial`, expanded layers / bubbles position relative to the fixed host, so document-flow `overflow: hidden` never clips them and no portal is needed; ancestor `transform` / `filter` capture follows the same constraint as viewport-anchored components |
| Fullscreen watermark and spin | `oas-watermark[fullscreen]` / `oas-spin[fullscreen]`: kept in-place to support local container scopes (without `fullscreen` they are `absolute` inside the container); ancestor animations must likewise settle to `transform: none` |
| `oas-modal` / `oas-drawer` opt-out switch | Without `append-to`, both portal by default; they stay in the component shadow only when `portal="off"` is set explicitly (or during SSR snapshot rendering) |
| `oas-slider` value bubble (`.thumb-tip`) | Follows the thumb at high frequency while dragging and stays in-place `absolute` inside the component (avoiding per-frame cross-shadow positioning cost); when the host sits flush against an `overflow: hidden` edge, leave vertical room above / below the slider for the bubble |
| Non-modal overlay `top-layer` backend | Currently an opt-in pilot for `oas-modal` / `oas-drawer` only; all other overlays use the shared portal + layer ledger coordination (avoiding native top-layer stacking conflicts with the ledger and engine differences), to be re-evaluated after the pilot |
| `oas-floating-panel` | An in-place `position: absolute` draggable panel: anchored relative to its host, scrolling with the container, and clipped by ancestor `overflow: hidden`; registered in the shared layer ledger for cross-overlay stacking coordination with no DOM moves (its child overlays still portal by default) |

> Known edge of the exemptions: under the glass theme (non-`none` `--oas-glass-blur`), an in-place embedded drawer inside a `backdrop-filter` container (e.g. a date-picker nested in a modal in mobile form) anchors to that container instead of the viewport (the default theme's `--oas-glass-blur: none` is unaffected).

Three conventions:

- **Opt out**: default-portal components can set `portal="off"` on a problematic instance (case-insensitive);
- **`::part` styling**: in portal mode the panel lives in the portal host's shadow, so `oas-x::part(y)` no longer matches — use the document-scoped CSS selector `.oas-portal-<component>::part(y)` (e.g. `.oas-portal-select::part(panel)`). `::part()` belongs in CSS rules only, never in `querySelector` (for JS DOM queries see below). Prefer the CSS variable channel for styling (variables travel with the panel and survive the move);
- **Scroll following**: while open in portal mode, the `oas-tabs` (more dropdown) and `oas-navigation-menu` (panels) follow window `scroll` (capture, covering nested scroll containers) + `resize` with repositioning (rAF throttled) — the policy is "follow and reposition", not "close on scroll"; when the trigger or nav bar scrolls out of the viewport the panel clamps inside a safe margin, and outside-click / Esc still dismiss it.

### Known limits and composition recipes

- **Event bubbling for bridged slot content**: once slotted overlays such as `oas-modal` / `oas-drawer` / `oas-curtain` / `oas-popover` portal matching light DOM children, bubbling events from those bridged subtrees (native bubbling events and the library's `oas-*` events) are cloned back to the component element — `component.addEventListener('oas-change', …)` and framework root-container delegation keep working, preserving `detail`, `target`, `composedPath()`, and `preventDefault` / `stopPropagation`, with common ancestors receiving the event exactly once in the bubble phase (the mount target defaults to body and may resolve to the fullscreen element, an explicit `append-to`, or the component's own shadowRoot). Boundaries: (1) **selector migration** — before portal, the panel lives in the component shadow (`component.shadowRoot.querySelector('[part=…]')`) and bridged light nodes live in the component's light DOM (`component.querySelector('.slotted-node')`); during the portal session both are physically moved under the `.oas-portal-<component>` host (`const portalHost = document.querySelector('.oas-portal-<component>')`) — the panel inside `portalHost.shadowRoot` (query from JS via `portalHost.shadowRoot.querySelector('[part=…]')`, style from CSS via `.oas-portal-<component>::part(...)`), and the bridged light nodes on the portal host's light-DOM side (query via `portalHost.querySelector('.slotted-node')`). While portaled, `component.querySelector(...)` finds neither the panel nor bridged nodes; on session `destroy()` both return to their original parent and position. Tests should prefer ARIA roles within `document` or `.oas-portal-<component>`, or set `portal="off"` on that instance to keep it in place; (2) **only bridged subtrees are forwarded** — only events from bridged light-DOM subtrees reach the component element; the panel's own interactive events (template nodes inside the portal host's shadow) stay on the `.oas-portal-<component>` host and no longer bubble to the component element — listen on the host or set `portal="off"`; (3) **multi-arrival on ancestor capture** — forwarded events reach any ancestor capture listener (framework root containers, `document` / `window` included) as the original event first, then one clone per forwarded portal level (N nested portals arrive N+1 times; the bubble phase reaches common ancestors exactly once), while non-forwarded events (e.g. `Tab` `keydown`, panel-internal events) reach capture listeners only once — dedupe your own capture delegates by `event.type` + `event.target` within one synchronous dispatch (reset in a microtask), or prefer bubble listeners / ARIA semantic assertions; (4) `Tab` `keydown` follows the native event path (not cloned) so focus traps can still cancel it via `preventDefault` in WebKit; custom event names outside the built-in list (e.g. from application-defined custom elements) are not forwarded — listen on the `.oas-portal-<component>` host or use `portal="off"` for those cases.
- **`oas-watermark` × default-portal `Modal` / `Drawer`**: the watermark layer and portal panels live in separate subtrees, so a local watermark cannot automatically cover portaled dialogs; compose `<oas-watermark>` inside the dialog content, or use a `fullscreen` watermark where appropriate.
- **Cascading close from a parent modal**: when a parent `oas-modal` starts closing, non-modal child overlays in its logical subtree are silently dismissed (no `oas-open-change` / `oas-cancel` / `oas-finish`; `oas-tour` still emits its contractual `oas-destroy`; nested `oas-modal` / `oas-drawer` are not closed). Controlled hosts should clear their local `open` state after the parent modal closes to avoid re-opening on a later re-render.
- **Scaled canvases and vertical writing modes**: overlays inside a `zoom` / `transform: scale()` canvas keep their 1× size (they do not scale with the canvas), and physical placements (`left` / `right` / `top` / `bottom`) do not auto-flip under `writing-mode: vertical-rl`; both are current known limits.
- **Embedding exemption boundaries (`slider` / fixed-host floating buttons)**: The `oas-slider` value bubble (`.thumb-tip`) follows the thumb at high frequency while dragging and stays in-place `absolute`; when the host sits flush against an `overflow: hidden` edge, leave vertical room above / below the slider for the bubble. `oas-float-button` (including `group` / `menu` modes) and `oas-speed-dial` hosts are themselves `fixed`, so expanded layers position relative to the fixed host and need no portal (ancestor `transform` / `filter` capture follows the same constraint as viewport-anchored components).
- **Non-modal `top-layer` backend**: currently an opt-in pilot for `oas-modal` / `oas-drawer` only; all other overlays use the shared portal + layer ledger coordination (avoiding native top-layer stacking conflicts with the ledger and engine differences), and expansion will be evaluated after the pilot.

## Fullscreen API and fullscreen containers

Portal panels attach to body by default, but browser fullscreen (Fullscreen API) renders only the fullscreen element's subtree — everything outside disappears. The contract:

- **Fullscreen-aware default target**: when the owner sits in the fullscreen element's logical subtree (`document.fullscreenElement`, with the legacy `webkitFullscreenElement` fallback; resolved across Shadow DOM boundaries), portals without an explicit target attach into that fullscreen element; otherwise they attach to body — preventing an "off-page ghost overlay" that would cover the page after exiting fullscreen.
- **Fullscreen element is the component itself**: when `fullscreenElement === owner`, the portal host mounts into the component's own `shadowRoot`, avoiding missing rendering when the component has no default slot or the panel being swallowed by the `:scope > *` bridge.
- **Dynamic migration**: entering or leaving fullscreen while a panel is open, a shared `fullscreenchange` listener (standard + webkit-prefixed) migrates active portal sessions losslessly — panel references, anchors, bridged nodes and focus are all preserved, the session is not destroyed; the listener disconnects when the last session ends.
- **Explicit `append-to` wins**: sessions with an explicit target container honor the caller — no fullscreen hijacking, no migration.
- **Disambiguation**: the `fullscreen` attribute of `oas-modal` is a CSS fill-the-viewport component form; it is orthogonal to the browser Fullscreen API and neither rewrites the other.
- **Native top-layer pilot (opt-in)**: with `top-layer` set on `oas-modal` / `oas-drawer`, modals mount into the browser top layer via `<dialog>.showModal()` (`no-mask` non-modal mode uses the Popover API without locking the background), immune by specification to ancestor containing-block capture and z-index competition; overlays opened inside it mount into that top-layer host so native modality never hides them; unsupported environments fall back to the shared `div` portal.

## Modal background `inert` and accessibility

A visual mask alone cannot stop screen-reader virtual cursors, in-page find (Ctrl+F), or voice control from reaching controls behind it. `oas-modal` / `oas-drawer` / `oas-command` / `oas-tour` (only `mode: 'dialog'` steps) apply `inert` to the background by default while open:

- **On by default**: `inert-background` defaults to `on` — while a modal is active, `inert` is applied to sibling background subtrees along the modal ancestor chain; `inert-background="off"` reverts to leaving the background untouched.
- **Nested modals exempt only the stack top**: with multiple modals open, only the topmost (most recently activated) modal keeps an interactive path; lower modals and the page background are inert together. Closing the top automatically reverts, and the exempt path moves to the next modal.
- **Exact restoration**: on close / disconnect every node is restored — nodes that already had `inert` keep it, newly applied ones are removed, untouched nodes are never modified.
- **Snapshot boundary**: if external code writes `inert` again onto a node masked by this round while the modal is open, restoration on close follows the pre-open snapshot; background nodes added while open are incorporated into masking on the next modal-stack change (so late-mounted overlay hosts are covered).
- **Edges**: `oas-modal` / `oas-drawer` with `no-mask` do not apply it; third-party non-OAS overlays never receive `inert` from us.

## Soft keyboard, visualViewport, and printing

**Anchoring and the soft keyboard**:

- Overlay flipping and viewport clamping are computed against the `visualViewport` visible rectangle (including `offsetLeft` / `offsetTop` shifts) — the boundary is what is actually visible after the keyboard, pinch-zoom, or browser toolbar changes; environments without `visualViewport` (desktop / SSR / legacy engines) fall back to the layout viewport.
- `oas-popover` / `oas-select` (desktop expanded form) subscribe to `visualViewport` `resize` + `scroll` while open: when the iOS keyboard pushes the visible band inside the layout viewport (offset-type, which fires no window resize/scroll), fixed panels reposition to hug the visible band; scroll-following does not trigger close-on-scroll.
- `oas-bottom-sheet` / `oas-share-sheet` collapse their height when the keyboard is visible (inset above a 120px threshold): panel max-height tightens to the visible viewport height minus top/bottom safe margins, and returns to the CSS default (`80vh` / `80dvh` rules) on restore. The inset is `innerHeight - offsetTop - visualViewport.height` — iOS is offset-type (layout viewport unchanged, visible band shrinks and is pushed up; subtracting `offsetTop` avoids overestimating occlusion), Android is resize-type (the layout viewport compresses in sync, inset is 0, layout already yields).

**Printing**:

- Under print media (`@media print`) the portal host is `display: none !important`; `oas-modal` / `oas-drawer` also hide themselves in print (covering their non-ported in-place form) — the DOM is not removed and no close event is dispatched; switching back to screen media restores the open state.
- The data print views of `oas-table` / `oas-scheduler` are component capabilities of their own (table renders the full windowed data when printing) and are unaffected by overlay print hiding.

## Browser floor

Container queries (size queries and `cqw/cqi` units) reached **Baseline Widely Available** in 2025-08, with full support in all three engines and iOS Safari 16+. Unsupported environments do not error: `@container` rules simply do not match and components fall back to their default (wide) form — the adaptive behavior degrades to "always wide", with no loss of content or usability.

Floors for the rest of this page: the `inert` attribute reached **Baseline Widely Available** in 2025-10 (unsupported engines do not block focus but cannot shield screen readers / find-in-page, degrading to a visual mask only); the Fullscreen API is supported in all three engines (legacy Safari falls back to the `webkitFullscreenElement` / `webkitfullscreenchange` prefixes, and environments without fullscreen are treated as never fullscreen, with portals attaching to body); environments without `visualViewport` use the layout viewport and a zero keyboard inset, without errors.

Style queries (`@container style(...)`) and the name-only syntax (`@container <name> { }`) are newer and are not used by OAS components (nor is scroll-state querying); if you use them in host code, note their floors are higher than size queries.
