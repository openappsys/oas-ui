---
description: "Component-internal adaptation uses container queries (host container width); page skeletons use viewport breakpoints — the split, the named-container conventions, and the browser floor."
---

# Responsive layout: viewport breakpoints and container queries

OAS-UI has two responsive axes: **page skeletons** (grid, sidebar, full-page layout) switch on viewport width, while **component-internal adaptation** (panel stacking, compact density, inline media layout) switches on the host container width. They complement each other.

## Two axes

| Axis | Measured against | Typical use | How |
| --- | --- | --- | --- |
| Viewport breakpoints | Browser window width | Page skeletons, grid column counts, sidebar collapse, dark / print / reduced motion | `@media`; on the TS side `breakpoints` (xs 0 / sm 576 / md 768 / lg 992 / xl 1200 / xxl 1600) and `matchBreakpoint()` |
| Container queries | Width of the container the component sits in | Panel stacking, compact density, inline media layout | `container-type: inline-size` + `@container <name> (...)` |

The difference shows up when a component is embedded in a narrow column or narrow card while the viewport is wide: viewport-based rules never fire (the window is wide), container-based rules adapt to the space actually available — the most common real-world situation once a component lives inside a layout.

## Choosing between them

- **Component-internal layout** (a component arranging its own parts) → container queries. The condition is "container width", not "window width".
- **Page skeletons and page-level behavior** (grid columns, sidebar shape, theme / print / reduced motion) → viewport breakpoints. These belong to the page, not to one component's available space.
- When in doubt ask: *does this layout serve the page as a whole, or this component inside its current container?* The latter is always a container query.

## Conventions inside components

Container queries inside components follow these rules (a naming-pair guard lives in `style-conventions.test.ts`):

- **The container type goes on a sized container node**: `container-type: inline-size` only on block-level or explicitly sized nodes. Putting it on a shrink-to-fit content node (title wrapper, badge, inline element) collapses that content under size containment — the host container must have a definite width of its own.
- **Named queries**: every container sets `container-name` (`oas-transfer` / `oas-upload` / `oas-time-select` / `oas-card` …) and every query names it, so nested components never resolve to the nearest anonymous container.
- **Card-like components**: the container goes on the outermost wrapper inside the shadow root (a card is its own content; content nodes never become containers).
- Already adapted: `oas-transfer` (panels stack vertically in narrow containers), `oas-upload` (crop stage steps down its zoom), `oas-time-select` (dates and slots stack), `oas-card` (horizontal cards stack to media-above-text in narrow containers).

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

## Browser floor

Container queries (size queries and `cqw/cqi` units) reached **Baseline Widely Available** in 2025-08, with full support in all three engines and iOS Safari 16+. Unsupported environments do not error: `@container` rules simply do not match and components fall back to their default (wide) form — the adaptive behavior degrades to "always wide", with no loss of content or usability.

Style queries (`@container style(...)`) and the name-only syntax (`@container <name> { }`) are newer and are not used by OAS components (nor is scroll-state querying); if you use them in host code, note their floors are higher than size queries.
