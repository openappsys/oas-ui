---
description: "Component-internal adaptation uses container queries (host container width); page skeletons use viewport breakpoints — the split, the named-container conventions, and the browser floor."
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

Anchored / fullscreen overlays rendered in-place with `position: fixed` get their containing block captured by transform / filter / backdrop-filter / contain ancestors (audit measurements: +17~670px offsets, fullscreen masks collapsing to the ancestor box) — our own modal ships backdrop-filter, so **a form nested in a glass container triggers it**; this is not a rare edge.

**Current status**: overlay panels **portal by default** (moved into a body-level host on open, restored on close; CSS variables/theme/host state are forwarded by the facility); `portal="off"` keeps it in-place. Covered: the form dropdown family (select / combobox / auto-complete / date-picker / time-picker / tree-select / cascader / mentions), dropdown / popconfirm / contextmenu, table filter panel & cell tooltip, avatar-group overflow panel, chart hover tooltip, kanban move menu, commerce coupon / filter drawer, upload preview & crop, and the feedback fullscreen family (page-loading / backdrop / bottom-sheet / curtain / share-sheet). Anchored exceptions: the navigation-menu panel is absolutely anchored (unaffected by containing-block capture, no portal); viewport-anchored components (back-top / affix / app-bar etc.) are out of scope.

Three conventions:

- Dropdown captured/misaligned inside glass / animated containers: set `portal="on"` on that instance (accepting the known edges above);
- `::part` targeting in portal mode moves to the host-level selector (`.oas-portal-select::part(...)`); the variable channel is unaffected;
- Viewport-anchored components (back-top / affix / app-bar etc.) are out of scope — viewport anchoring is their feature.

Known boundaries (trade-off):

- **Mobile embedded carriers stay in-place**: the mobile bottom drawers of date-picker / time-picker / select / cascader / tree-select / combobox are internal implementation containers (an `oas-bottom-sheet` nested in the component shadow) and never portal — moving them would physically relocate the consumer's panel out of its shadow (losing all styles). The cost: under the glass theme, a drawer nested inside a `backdrop-filter` container (e.g. a date-picker inside a modal in mobile form) anchors to that container instead of the viewport (the default theme's `--oas-glass-blur: none` is unaffected).

## Browser floor

Container queries (size queries and `cqw/cqi` units) reached **Baseline Widely Available** in 2025-08, with full support in all three engines and iOS Safari 16+. Unsupported environments do not error: `@container` rules simply do not match and components fall back to their default (wide) form — the adaptive behavior degrades to "always wide", with no loss of content or usability.

Style queries (`@container style(...)`) and the name-only syntax (`@container <name> { }`) are newer and are not used by OAS components (nor is scroll-state querying); if you use them in host code, note their floors are higher than size queries.
