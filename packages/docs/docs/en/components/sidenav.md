---
description: "Site navigation link tree: a Light-DOM enhanced sidebar navigation for sites and docs. Server-rendered tree works without JavaScript; the client takes over in place for collapse and active-page highlight"
---

# Sidenav Site Navigation

A **Light-DOM enhanced Web Component**: `<oas-sidenav>` extends `HTMLElement` directly (no Shadow DOM) — the DOM subtree, class names and CSS variables are all public. It is a **link navigation tree** for sites and documentation: collapsible groups, active-page highlight, and full usability without JavaScript. Division of labor: `oas-menu` is the in-app action menu (commands, submenu panels); `oas-sidebar` is the app-shell sidebar (collapse / drawer / resize container features); `oas-tree` is a display-oriented data tree (selection / check / async loading). Choose `oas-sidenav` for link navigation trees.

## Prerendered (SSR / progressive enhancement)

Render on the server or at build time with the pure render entry (plain-Node safe, zero DOM dependency):

```ts
// Register the item icons used by items on the server first (e.g. menu / organization): renderSidenavHtml
// resolves icons through the icon runtime, and unknown names render no icon slot; the client enhancement
// takes over in place by the items signature (a matching signature never rebuilds the DOM), so icons
// missing from the SSR output are not filled in after enhancement either
import '@oas-ui/icons/register'

import { renderSidenavHtml, renderSidenavStyleTag, type SidenavItem } from '@oas-ui/ui/navigation/sidenav/render'

// items / expanded are supplied by the host (type declarations only here), serialized into attributes and shipped with the nav subtree
declare const items: SidenavItem[]
declare const expanded: string[]

const html =
  `<oas-sidenav items='${JSON.stringify(items)}' value="sidenav" expanded='${JSON.stringify(expanded)}'>` +
  renderSidenavHtml({ items, value: 'sidenav', expanded, idPrefix: 'sidenav-ssr' }) +
  `</oas-sidenav>` +
  renderSidenavStyleTag()
```

The `<nav>` subtree in the demo below is the real output of `renderSidenavHtml` (emitted at build time):

<DemoBlock title="Prerendered subtree + in-place client enhancement">
  <div style="width: 240px">
    <oas-sidenav id="sidenav-ssr" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"#install"},{"label":"主题与 Token","value":"tokens","href":"#tokens"}]},{"label":"组件","value":"group-components","children":[{"label":"按钮","value":"button","href":"#button"},{"label":"站点导航","value":"sidenav","href":"#sidenav"}]}]' value="sidenav" expanded='["group-0","group-components"]'>
      <nav class="oas-sidenav-nav" aria-label="Site navigation" data-id-prefix="sidenav-ssr" data-items-sig="wjgbpi">
        <ul class="oas-sidenav-list">
          <li class="oas-sidenav-group" data-group-key="group-0">
            <button type="button" class="oas-sidenav-group-btn" id="sidenav-ssr-btn-0" aria-expanded="true" aria-controls="sidenav-ssr-panel-0" data-group-key="group-0">
              <span class="oas-sidenav-group-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" focusable="false"><path d="M3 4.5 H13 M3 8 H13 M3 11.5 H13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span><span class="oas-sidenav-group-label">指南</span><span class="oas-sidenav-chevron" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" focusable="false"><path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            </button>
            <div class="oas-sidenav-panel" id="sidenav-ssr-panel-0">
              <ul class="oas-sidenav-sublist">
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#install" data-value="install"><span class="oas-sidenav-link-label">安装</span></a>
                </li>
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#tokens" data-value="tokens"><span class="oas-sidenav-link-label">主题与 Token</span></a>
                </li>
              </ul>
            </div>
          </li>
          <li class="oas-sidenav-group" data-group-key="group-components">
            <button type="button" class="oas-sidenav-group-btn" id="sidenav-ssr-btn-1" aria-expanded="true" aria-controls="sidenav-ssr-panel-1" data-group-key="group-components">
              <span class="oas-sidenav-group-label">组件</span><span class="oas-sidenav-chevron" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" focusable="false"><path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            </button>
            <div class="oas-sidenav-panel" id="sidenav-ssr-panel-1">
              <ul class="oas-sidenav-sublist">
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#button" data-value="button"><span class="oas-sidenav-link-label">按钮</span></a>
                </li>
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#sidenav" aria-current="page" data-value="sidenav"><span class="oas-sidenav-link-label">站点导航</span></a>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </nav>
    </oas-sidenav>
  </div>
  <div style="flex: 1; min-width: 220px; display: grid; gap: var(--oas-space-3)">
    <div id="install" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">Install</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Landing block for the #install fragment: clicking a sidenav link with this target scrolls here.</p>
    </div>
    <div id="tokens" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">Theme &amp; Tokens</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Landing block for the #tokens fragment: clicking a sidenav link with this target scrolls here.</p>
    </div>
    <div id="button" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">Button</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Landing block for the #button fragment: clicking a sidenav link with this target scrolls here.</p>
    </div>
    <div id="sidenav" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">Sidenav</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">Landing block for the #sidenav fragment and the active-page highlight target in the demo.</p>
    </div>
  </div>
</DemoBlock>

After the component loads it **takes over in place**: no DOM rebuild, node identity preserved; the `.is-enhanced` class enables collapse animation and chevron rotation, collapsed panels get `inert`, and the `<style data-oas-sidenav-style>` tag is injected at most once per document. Without JavaScript all panels are expanded and links are natively clickable — navigation remains fully functional.

## Data-driven (CSR)

With an empty tag plus the `items` attribute, the first connection renders the same template on the client (SSR and CSR share one template):

<DemoBlock title="items-driven (docs directory groups + icons)">
  <div style="width: 260px">
    <oas-sidenav id="sidenav-csr" items='[{"label":"Guides","icon":"menu","children":[{"label":"Install","value":"install","href":"/en/guide/getting-started"},{"label":"Theming","value":"tokens","href":"/en/guide/tokens"},{"label":"Internationalization","value":"i18n","href":"/en/guide/faq#internationalization-i18n"}]},{"label":"Components","value":"group-components","icon":"organization","children":[{"label":"Navigation","children":[{"label":"Menu","value":"menu","href":"/en/components/menu"},{"label":"Sidenav","value":"sidenav","href":"/en/components/sidenav"},{"label":"Breadcrumb","value":"breadcrumb","href":"/en/components/breadcrumb"}]},{"label":"Table","value":"table","href":"/en/components/table"}]},{"label":"Changelog","value":"changelog","href":"https://oas-ui.dev/en/changelog","target":"_blank","rel":"noopener noreferrer","icon":"external-link"}]' value="sidenav" expanded='["group-0","group-components","group-components-0"]'></oas-sidenav>
  </div>
</DemoBlock>

Item fields: `{ label, value?, href?, target?, rel?, icon?, iconColor?, disabled?, children? }`. An item with `children` is a group; the group key is `item.value`, falling back to `group-<index path>` (stable within one dataset, e.g. `group-0`, `group-1-0`).

## Controlled value / expanded

`value` drives the active-page highlight (leaf match value = `item.value`, falling back to `href`; empty string = no highlight); `expanded` is the JSON array of expanded group keys. Programmatic attribute changes update **in place** — only `aria-current` moves, `aria-expanded` and panel `inert` update, no rebuild and no event; only user clicks on group buttons dispatch `oas-expand-change` (`detail: { expanded }`). When the `expanded` attribute is absent, the first connection seeds it with the ancestor groups of the leaf matched by `value`.

<DemoBlock title="External buttons for highlight and expansion">
  <div style="width: 260px">
    <div style="display:flex;gap:var(--oas-space-2);margin-bottom:var(--oas-space-2);flex-wrap:wrap">
      <oas-button size="small" id="sidenav-ctrl-highlight">Highlight "Tokens"</oas-button>
      <oas-button size="small" id="sidenav-ctrl-clear">Clear highlight</oas-button>
      <oas-button size="small" id="sidenav-ctrl-collapse">Collapse all</oas-button>
    </div>
    <oas-sidenav id="sidenav-ctrl" label="Site nav" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"#install"},{"label":"主题与 Token","value":"tokens","href":"#tokens"}]},{"label":"组件","value":"group-components","children":[{"label":"按钮","value":"button","href":"#button"},{"label":"站点导航","value":"sidenav","href":"#sidenav"}]}]' value="sidenav" expanded='["group-0","group-components"]'></oas-sidenav>
    <p id="sidenav-ctrl-output" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm);margin:var(--oas-space-2) 0 0"></p>
  </div>
</DemoBlock>

Programmatic `value` / `expanded` writes sync in place (the output line mirrors the attributes); clicking a group button dispatches `oas-expand-change`, and the output line shows the event detail.

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  // import must live inside onMounted: a top-level await import evaluates during the vitepress
  // build-time SSR pass (Node has no HTMLElement)
  await import('@oas-ui/ui')
  const ctrl = document.getElementById('sidenav-ctrl')
  const out = document.getElementById('sidenav-ctrl-output')
  if (!ctrl || !out) return
  const report = () => {
    out.textContent = `value=${ctrl.getAttribute('value') || '(none)'}; expanded=${ctrl.getAttribute('expanded')}`
  }
  document.getElementById('sidenav-ctrl-highlight')?.addEventListener('oas-click', () => {
    ctrl.setAttribute('value', 'tokens')
    report()
  })
  document.getElementById('sidenav-ctrl-clear')?.addEventListener('oas-click', () => {
    ctrl.removeAttribute('value')
    report()
  })
  document.getElementById('sidenav-ctrl-collapse')?.addEventListener('oas-click', () => {
    ctrl.setAttribute('expanded', '[]')
    report()
  })
  ctrl.addEventListener('oas-expand-change', (e) => {
    out.textContent = `oas-expand-change: expanded=${JSON.stringify(e.detail.expanded)}`
  })
  report()
  window.sidenavCtrlReady = true
})
</script>

## Nesting / disabled items / external links

<DemoBlock title="Three-level nesting + disabled leaf + new-window link">
  <div style="width: 260px">
    <oas-sidenav id="sidenav-nested" tree-lines items='[{"label":"Top group","children":[{"label":"Second group","children":[{"label":"Third page","value":"level-3-a","href":"#level-3-a"},{"label":"Disabled page","value":"level-3-x","href":"#level-3-x","disabled":true}]},{"label":"Second page","value":"level-2-b","href":"#level-2-b"}]},{"label":"External link (new window)","value":"ext","href":"https://oas-ui.dev/","target":"_blank","rel":"noopener noreferrer"}]' value="level-3-a" expanded='["group-0","group-0-0"]'></oas-sidenav>
  </div>
</DemoBlock>

This example enables `tree-lines` to show group vertical guide lines (off by default).

- Disabled leaf: `aria-disabled="true"` + `tabindex="-1"`, the default navigation is prevented on click (`href` stays in place; left button `preventDefault` only — middle/right-click native behavior is not hijacked);
- Disabled group: the `disabled` button only blocks user toggling; if the current `value` matches a leaf inside, the group still expands on first connection (data ownership is not blocked);
- For external links prefer `target="_blank"` with `rel="noopener noreferrer"`; executable protocols such as `javascript:` are blocked by the URL filter and emit **no `href`** at all;
- Sublists indent per level (`--oas-sidenav-indent`, plain indentation with no vertical guide line by default; set the boolean `tree-lines` attribute (or property `treeLines = true`) to show group vertical guide lines — pure styling that works without JS, with color and gap customizable via `--oas-sidenav-guide-color` / `--oas-sidenav-guide-pad`); the active link is a tinted pill with a short indicator bar inside its left edge; top-level groups breathe 10px apart by default;
- The id prefix is fixed at first connection (host `id` wins): changing the host `id` afterwards does not rewrite existing node ids; keep the document-wide `id` unique.

## No-JS availability (progressive enhancement contract)

- **Without JS**: all panels expanded, links natively clickable, styles provided by `renderSidenavStyleTag()` — navigation fully works. Progressive enhancement contract: group buttons in the server-rendered string uniformly emit `aria-expanded="true"` (matching the all-panels-visible truth); after enhancement `syncExpanded()` rewrites the exact values in place within the same sync task, with no flash;
- **With JS**: panels collapse per `expanded` (`inert` removes focus), chevrons rotate, `aria-current="page"` highlight and `oas-expand-change` events go live;
- Icons resolve through the icon runtime (the built-in set ships with the full entry; on-demand imports need `import '@oas-ui/icons/register'` once); missing or unknown icon names render no icon slot at all (no placeholder, keeping text-only group labels compact).

## Theming (public CSS variables)

DOM and styles live in the light DOM: customize directly with CSS variables — **no shadow injection needed**.

<DemoBlock title="--oas-sidenav-* customization (green highlight + pill radius)">
  <div style="width: 260px">
    <oas-sidenav id="sidenav-themed" style="--oas-sidenav-indent: 20px; --oas-sidenav-item-radius: 999px; --oas-sidenav-active-bg: transparent; --oas-sidenav-active-color: var(--oas-color-success-text); --oas-sidenav-indicator-color: var(--oas-color-success); --oas-sidenav-section-gap: 16px" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"#install"},{"label":"主题与 Token","value":"tokens","href":"#tokens"}]},{"label":"组件","value":"group-components","children":[{"label":"按钮","value":"button","href":"#button"},{"label":"站点导航","value":"sidenav","href":"#sidenav"}]}]' value="sidenav" expanded='["group-0","group-components"]'></oas-sidenav>
  </div>
</DemoBlock>

## Light DOM architecture notes

- The component extends `HTMLElement` directly with no Shadow DOM: the `<nav class="oas-sidenav-nav">` subtree is part of the host document; global CSS and CSS variables apply directly, class names are public;
- Style injection: on connect the component checks for `style[data-oas-sidenav-style]` and injects only when missing (one per document; inside a ShadowRoot it injects into that root, also deduplicated);
- Accessibility: no `role="menu"` / `menuitem` semantics (a navigation link tree is not a menu); links are naturally in the tab order; group buttons sync `aria-expanded` / `aria-controls` with panel `inert`; the `nav` carries a readable name (`label` attribute or host `aria-label`, default `Site navigation`);
- ID uniqueness: all ids derive from the id prefix (host `id`, or an internal unique id) plus a zero-based index path — no conflicts across instances;
- Event contract: only user clicks on group buttons dispatch `oas-expand-change` (bubbles + composed); programmatic `expanded` writes sync silently. Link clicks are never intercepted — native `<a>` behavior is preserved (host router takes over).

## API

### oas-sidenav

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `expanded` | Expanded group keys (JSON array attribute): when absent, the first connection seeds it with the ancestor groups of the leaf matched by value; programmatic updates sync aria-expanded and panel inert in place, no event (only user clicks dispatch); group key = item.value, falling back to `group-<index path>` | `string[] \| string \| null` | — |
| `items` | Item data (JSON attribute + property dual channel): `[{label, value?, href?, target?, rel?, icon?, iconColor?, disabled?, children?}]`. An item with children is a group (group key = value, falling back to `group-<index path>`); a leaf is a link (active match value = value, falling back to href); label renders as escaped plain text; icon resolves through the icon runtime (missing or unknown names render no icon slot, no placeholder); href passes a protocol allowlist (executable protocols like `javascript:` emit no href) | `SidenavItem[] \| string \| null` | — |
| `label` | Readable name of the inner nav (aria-label): a non-empty label wins; falls back to the host aria-label; when neither is given the SSR-rendered name is kept (built-in English fallback only if missing); updates dynamically after connection (in place, no rebuild) | — | — |
| `tree-lines` | Group vertical guide line toggle (boolean presence attribute): when set, sublists draw a 1px guide line along their logical start edge and reserve `--oas-sidenav-guide-pad` inline padding; off by default (plain indentation, no line); pure attribute-selector styling, toggling applies instantly without rebuilding the DOM | `boolean` | — |
| `value` | Current page route/value: the matched leaf gets `aria-current="page"` (at most one; empty string or no match removes all). Programmatic updates sync in place — no rebuild, no expansion change, no event | `string \| null` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `expanded` | Property channel (string[] direct assignment, JSON string tolerated): assigning writes the expanded attribute and syncs collapse state; null removes it (= all collapsed) | `string[] \| string \| null` | — |
| `items` | Property channel (SidenavItem[] direct assignment, JSON string tolerated): assigning writes the items attribute and rebuilds the inner DOM (host id as the id prefix, no conflicts across instances); null removes it (empty nav) | `SidenavItem[] \| string \| null` | — |
| `treeLines` | Property channel (boolean): assigning true sets the tree-lines attribute to enable group vertical guide lines, assigning false removes it (off by default); reads and writes map to attribute presence and toggling never rebuilds the DOM | `boolean` | — |
| `value` | Property channel (string): assigning writes the value attribute and syncs the highlight in place; null removes it | `string \| null` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-expand-change` | Emitted after the user toggles a group button, detail { expanded: string[] } (bubbles + composed); programmatic setAttribute("expanded") does not emit |

#### CSS Variables

| CSS Variable | Description | Default |
| --- | --- | --- |
| `--oas-sidenav-active-bg` (derived) | Active-page background | `color-mix(in srgb, var(--oas-color-primary) 10%, transparent)` |
| `--oas-sidenav-active-color` (derived) | Active-page text color | `var(--oas-color-primary-text)` |
| `--oas-sidenav-active-hover-bg` (derived) | Active-page hover background | `color-mix(in srgb, var(--oas-color-primary) 14%, transparent)` |
| `--oas-sidenav-collapse-duration` | Collapse animation duration (enhanced mode only) | `0.2s` |
| `--oas-sidenav-collapse-ease` | Collapse animation easing (enhanced mode only) | `ease-out` |
| `--oas-sidenav-group-color` (derived) | Group label color | `var(--oas-color-text-primary)` |
| `--oas-sidenav-group-font-size` | Group label font size | `13px` |
| `--oas-sidenav-group-gap` | Gap between icon / label / chevron inside a group button | `8px` |
| `--oas-sidenav-group-hover-bg` (derived) | Group button hover background | `var(--oas-color-bg-hover)` |
| `--oas-sidenav-group-icon-size` | Group icon slot size (rendered only for valid icons) | `16px` |
| `--oas-sidenav-group-pad-block` | Group button block padding | `6px` |
| `--oas-sidenav-group-pad-inline` | Group button inline padding | `8px` |
| `--oas-sidenav-guide-color` (derived) | Group vertical guide line color (tree-lines only) | `var(--oas-color-border)` |
| `--oas-sidenav-guide-pad` | Inline gap between the group guide line and sub-items (tree-lines only) | `8px` |
| `--oas-sidenav-icon-color` (derived) | Group icon and chevron color | `var(--oas-color-text-secondary)` |
| `--oas-sidenav-indent` | Sublist indentation from the group row (logical inline-start margin) | `16px` |
| `--oas-sidenav-indicator-color` (derived) | Active indicator color | `var(--oas-color-primary)` |
| `--oas-sidenav-indicator-inset` | Active indicator inset from the pill's inline-start edge (short bar inside the pill) | `3px` |
| `--oas-sidenav-item-gap` | Vertical breathing gap between sibling items in a sublist | `2px` |
| `--oas-sidenav-item-radius` | Group button and link row radius | `6px` |
| `--oas-sidenav-link-color` (derived) | Link text color (:visited keeps the same color) | `var(--oas-color-text-secondary)` |
| `--oas-sidenav-link-font-size` | Link font size | `14px` |
| `--oas-sidenav-link-gap` | Gap between icon and label inside a link row | `8px` |
| `--oas-sidenav-link-hover-bg` (derived) | Link hover background | `var(--oas-color-bg-hover)` |
| `--oas-sidenav-link-hover-color` (derived) | Link hover text color | `var(--oas-color-text-primary)` |
| `--oas-sidenav-link-min-height` | Link row minimum height | `32px` |
| `--oas-sidenav-link-pad-block` | Link row block padding | `5px` |
| `--oas-sidenav-link-pad-inline` | Link row inline padding | `10px` |
| `--oas-sidenav-section-gap` | Vertical breathing gap between top-level groups | `10px` |
