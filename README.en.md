[中文](README.md) | **English**

# OAS-UI

A framework-agnostic Web Components UI library — one set of components, runs everywhere, zero framework dependency; works with plain HTML / React / Vue / and more.

Full TypeScript types · tree-shakable · light/dark/high-contrast themes · SSR + DSD · framework-agnostic i18n · dual licensed under MIT OR Apache-2.0

## Real Numbers

| Metric | Value |
| --- | --- |
| Components (component-directory count, same source as `stats.json`) | 195 |
| Full CDN bundle (gzip; `cdn.js` / `cdn.all.js` share the current size tier) | 926.3 KB |
| Button chain (gzip) | 22.8 KB |
| Tests (unit + e2e, declaration-count metric) | 19409 |
| Locales | 16 built-in: zh-CN / zh-Hant / en / ja / ko / de / fr / es / pt-BR / ru / ar / hi / th / uk / he / fa (ar, he, fa are RTL; pt is a pt-BR alias) |
| Current version | v2.7.3 |

> The full IIFE bundle registers 256 custom elements in real-browser checks (plus 11 family bundles; 195 is the `src/<family>/<component>` directory count). Figures refresh per release; see `packages/docs/docs/.vitepress/generated/stats.json`.

## Highlights

- **Dual CDN bundles (from v2.7.3)**: `dist/cdn.all.js` is fixed to all 11 families; right now `dist/cdn.js` is equivalent, and **from v2.8.0 `cdn.js` switches to the general set** (full minus `commerce` / `workbench` / `conversation`). Pages on floating `@2` URLs that need the full set or scenario families should move to `cdn.all.js` ahead of time.
- **`oas-sidenav` site navigation link tree**: a Light DOM enhanced component (no Shadow DOM) rendered on the server via `@oas-ui/ui/navigation/sidenav/render` for no-JS navigation, then taken over in place on the client for collapse and active-page highlight; distinct from `oas-sidebar` (app-shell drawer/flyout chrome).
- **`oas-map` data map**: a zero-dependency pure SVG choropleth map (GeoJSON and values are host-injected) with continuous / `bins` scales and `insets` windows; drill orchestration, point layers, projection presets, and TopoJSON decoding ship as separate subpaths.
- **SSR + DSD plus Light DOM SSR**: `@oas-ui/ssr` ships a **207-tag** DSD whitelist with true hydration (`data-oas-ssr-v` version gate) and **51 settled non-DSD entries** (50 category-C entries plus `oas-sidenav` as the single enhancement item). Rendering runs in a counted global scope and adopts existing host DOM realms without replacing their registries.
- **Portal-by-default overlays and container queries**: overlay components default to `portal="on"` (`portal="off"` opts out), with fullscreen target migration, modal background `inert`, soft-keyboard visual-viewport positioning, and print adaptation; narrow-container component adaptation uses named container queries.

## Getting Started

### CDN (zero build)

Fixed full bundle (recommended, unchanged semantics across v2.8.0):

```html
<link rel="stylesheet" href="https://unpkg.com/@oas-ui/theme@2/index.css" />
<script src="https://unpkg.com/@oas-ui/ui@2/dist/cdn.all.js"></script>

<oas-button type="primary">Primary</oas-button>
<oas-input placeholder="Type here"></oas-input>
```

In v2.7.3, `dist/cdn.js` and `dist/cdn.all.js` both contain all 11 families; from v2.8.0 `cdn.js` becomes the general set. Keep `cdn.js` for general-only pages, or combine `cdn.js` with the needed `dist/cdn/<family>.js` scenario bundles per the migration ledger. See the [getting started guide](https://oas-ui.dev/guide/getting-started).

On-demand (ESM, per-component tree-shakable):

```html
<script type="module">
  import 'https://esm.sh/@oas-ui/ui@2/basic/button'
</script>
```

### Package Manager

```bash
pnpm add @oas-ui/ui @oas-ui/theme
```

```ts
import '@oas-ui/theme'
import '@oas-ui/ui'
```

Import only what you use:

```ts
import '@oas-ui/theme'
import '@oas-ui/ui/basic/button'
```

### Framework Glue (optional bonus)

Web Components interoperate with every framework out of the box; these official plugins close the gap on SSR and developer experience:

```bash
pnpm add @oas-ui/nuxt   # Nuxt 3/4 module: isCustomElement + theme injection + SSR helper
pnpm add @oas-ui/next   # Next.js: RSC OasComponent + OasRegistry client registration (SSR-prerender safe on Next 16, no useEffect workaround, see packages/next/README.md)
```

## Documentation & Templates

Full component docs and live demos: [oas-ui.dev](https://oas-ui.dev).

> Official starter templates (reusable admin / dashboard scenarios): [oas-ui-templates.com](https://oas-ui-templates.com).

SSR / DSD guide: the [SSR page](https://oas-ui.dev/guide/ssr) on the docs site and the `@oas-ui/ssr` package.

> The SSR acceptance fixtures (`packages/ssr/fixtures/{next,nuxt,astro}`) are repository-only production-build and real-browser checks: installed and built independently, **never shipped in any npm package**, and not part of the root workspace install/build.

AI agent entry points:

- Install the consumer skill: `npx skills add openappsys/oas-ui --skill using-oas-ui`
- Skill source file: `skills/using-oas-ui/SKILL.md`
- Machine-readable docs: `https://oas-ui.dev/llms.txt`, `https://oas-ui.dev/llms-full.txt`

## Package Layout

| Package | Description |
| --- | --- |
| `packages/core` | `OASElement` base class and shared infrastructure |
| `packages/theme` | CSS custom-property design tokens (light/dark), single-source index.css |
| `packages/i18n` | Framework-agnostic locale registry, tree-shakable language packs |
| `packages/icons` | Inline SVG icon set (tree-shakable, no icon fonts) |
| `packages/ui` | 195 component directories (directory count, same source as stats.json; 11 source families: basic / commerce / conversation / data / feedback / form / framework / layout / navigation / overlay / workbench; presented as 13 semantic groups on the docs site — doc groups evolve independently of source families) |
| `packages/ssr` | DSD snapshot renderer + Node-safe entry + true hydration |
| `packages/nuxt` | Nuxt 3/4 integration plugin |
| `packages/next` | Next.js (RSC) integration plugin |
| `packages/docs` | Vitepress docs site (English & Chinese) |

## Quality Gates (before every release)

1. `pnpm test` all green (unit + behavior tests)
2. `pnpm typecheck` zero errors
3. `pnpm build` succeeds (with d.ts)
4. `pnpm test:e2e` passes (Playwright: full chromium + sampled firefox; interaction, visual, axe accessibility, console sweep)
5. Performance budgets do not regress (CI size/duration budgets, reproducible via `scripts/perf`)

## Development

```bash
pnpm install
pnpm test        # tests
pnpm typecheck   # types
pnpm build       # build (with d.ts)
pnpm dev         # docs site dev server (component source changes hot-apply)
```

## Product Archives

| Document | Description |
| --- | --- |
| `docs/vision.md` | Vision: positioning, goals, design principles |
| `docs/ROADMAP.md` | Release roadmap |
| `docs/PRD.md` | Per-version requirements and acceptance criteria |
| `docs/architecture.md` | Technical architecture and choices |
| `docs/ui-spec.md` | Visual spec (tokens, type scale, spacing, color conventions) |
| `docs/engineering.md` | Engineering discipline (TDD, testing, release, deployment) |

## License

Released under a dual [MIT OR Apache-2.0](LICENSE) license.
