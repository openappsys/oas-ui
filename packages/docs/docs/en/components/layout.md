---
description: A classic page skeleton of header + sider + content + footer, used with semantic child components.
---

# Layout

A classic page skeleton of header + sider + content + footer, used with semantic child components.

## Basic usage

<DemoBlock title="Sider + header + content + footer">
  <oas-layout style="height: 300px; width: 100%">
    <oas-header slot="header">Header area</oas-header>
    <oas-sider slot="sider">Sider</oas-sider>
    <oas-content slot="content">
      <oas-space direction="vertical" style="width: 100%">
        <p>Main content area; place any content here.</p>
        <oas-tag type="primary">flex 1</oas-tag>
      </oas-space>
    </oas-content>
    <oas-footer slot="footer">Footer info</oas-footer>
  </oas-layout>
</DemoBlock>

## Without sider

<DemoBlock title="Header + content + footer">
  <oas-layout style="height: 260px; width: 100%">
    <oas-header slot="header">Header area</oas-header>
    <oas-content slot="content">A layout with only the header and footer.</oas-content>
    <oas-footer slot="footer">Footer info</oas-footer>
  </oas-layout>
</DemoBlock>

## Sider position

<DemoBlock title="side: left / right / top">
  <oas-space direction="vertical" style="width: 100%">
    <oas-space size="small">
      <oas-button size="small" onclick="document.getElementById('layout-side').setAttribute('side','left')">Left</oas-button>
      <oas-button size="small" onclick="document.getElementById('layout-side').setAttribute('side','right')">Right</oas-button>
      <oas-button size="small" onclick="document.getElementById('layout-side').setAttribute('side','top')">Top</oas-button>
    </oas-space>
    <oas-layout id="layout-side" style="height: 220px; width: 100%">
      <div slot="sider" style="background: var(--oas-color-bg-hover); padding: 12px; min-width: 140px">Menu</div>
      <oas-content slot="content">Content: the menu position switches between left / right / top (for top, reuse oas-menubar / oas-navigation-menu).</oas-content>
    </oas-layout>
  </oas-space>
</DemoBlock>

The `side` attribute (`left` default / `right` / `top`) controls where the sider-slot content lands: default left column, `right` right column, `top` full-width on top — the top menu can reuse existing horizontal nav (oas-menubar / oas-navigation-menu / oas-toolbar); the layout only arranges the position.

## Collapsible sider

<DemoBlock title="Collapsible sider (collapsed)">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.querySelector('#layout-sider').toggleAttribute('collapsed')">Toggle sider collapse</oas-button>
    <oas-layout style="height: 260px; width: 100%">
      <oas-header slot="header">Header area</oas-header>
      <oas-sider id="layout-sider" slot="sider">Sider</oas-sider>
      <oas-content slot="content">Click the button above to collapse / expand the sider.</oas-content>
      <oas-footer slot="footer">Footer info</oas-footer>
    </oas-layout>
  </oas-space>
</DemoBlock>

**Responsibility boundary**: the sider's collapse trigger (collapse button, menu collapse actions) belongs to `oas-sidebar` — it ships its own `collapsible` folding ability and dispatches collapse events, which `oas-sider` listens to and mirrors onto its own `collapsed` narrow bar; `oas-layout` only arranges the skeleton (slots, main-axis direction, viewport lock) and does **not** re-implement any collapse-trigger logic.

## Sider width (width)

The `oas-sider` `width` attribute sets the track width explicitly (pure numbers are treated as px; lengths/percentages pass through), defaulting to the `--oas-sider-width` token (200px). When collapsed, the narrow-bar contract still wins (`--oas-sider-collapsed-width`, 64px) — the explicit width and the collapse contract coexist exclusively, and the explicit width is restored on expand.

<DemoBlock title="Explicit track width">
  <oas-space direction="vertical" style="width: 100%">
    <oas-layout style="height: 160px; width: 100%">
      <oas-sider slot="sider" width="280">width=280 sider</oas-sider>
      <oas-content slot="content">Content: the track width is set explicitly to 280px via width (defaults to 200px from --oas-sider-width).</oas-content>
    </oas-layout>
    <oas-layout style="height: 160px; width: 100%">
      <oas-sider slot="sider" width="280" collapsed>Collapsed</oas-sider>
      <oas-content slot="content">When collapsed the narrow-bar contract wins (--oas-sider-collapsed-width, 64px); the explicit 280px returns on expand.</oas-content>
    </oas-layout>
  </oas-space>
</DemoBlock>

## Viewport-locked layout

`viewport`: the admin-console mode — the layout locks to the viewport height, **header/footer stay fixed while the sider and content scroll independently** (the page itself never scrolls). Without the attribute, the default is the full-page scrolling model (the page grows as tall as its content).

The height baseline is `100vh`; engines that support `dvh` upgrade it to `100dvh` inside `@supports (height: 100dvh)` (mobile address-bar friendly). It can be changed via `--oas-layout-height` to `100%` / `calc(...)` etc. (locked to 320px below for demo purposes). Give the override a unit old engines understand — `vh` / `px` / `%` / `calc(…vh…)`: a value carrying `dvh` (e.g. `calc(100dvh - 60px)`) leaves engines without dvh support with no valid height, so `height` falls back to `auto` and the viewport lock is lost.

<DemoBlock title="Viewport lock (viewport) + nested sidebar">
  <oas-layout id="layout-viewport" viewport style="--oas-layout-height: 320px; width: 100%">
    <oas-header slot="header">Header fixed (does not scroll with content)</oas-header>
    <oas-sider slot="sider">
      <oas-sidebar id="layout-viewport-sidebar" collapsible items='[
        {"label":"Dashboard","value":"1","icon":"star"},
        {"label":"Orders","value":"2","icon":"edit"},
        {"label":"Products","value":"3","icon":"heart"},
        {"label":"Users","value":"4","icon":"user"},
        {"label":"Marketing","value":"5","icon":"mail"},
        {"label":"Finance","value":"6","icon":"lock"},
        {"label":"Reports","value":"7","icon":"calendar"},
        {"label":"Shipping","value":"8","icon":"upload"},
        {"label":"Messages","value":"9","icon":"info"},
        {"label":"Access","value":"10","icon":"filter"},
        {"label":"Audit log","value":"11","icon":"clock"},
        {"label":"Settings","value":"12","icon":"gear"}
      ]'></oas-sidebar>
    </oas-sider>
    <oas-content slot="content">
      <div id="layout-viewport-content" style="padding: var(--oas-space-4)">
        <p>The content area scrolls independently — scroll the long content below and watch the sider and header stay put.</p>
        <p>Paragraph 1: in viewport-locked mode the sider and content each scroll within their own region.</p>
        <p>Paragraph 2: the page (body) never gets a scrollbar.</p>
        <p>Paragraph 3: the nested sidebar fills the sider track automatically.</p>
        <p>Paragraph 4: when you scroll this far, the header is still visible.</p>
        <p>Paragraph 5: keep scrolling...</p>
        <p>Paragraph 6: however long the content, only the content region scrolls.</p>
        <p>Paragraph 7: menu items overflowing the viewport scroll inside the sider.</p>
        <p>Paragraph 8: a fitting skeleton for admin systems.</p>
        <p>Paragraph 9: the classic fixed-header + dual independent-scroll combo.</p>
        <p>Paragraph 10: bottom of the demo.</p>
      </div>
    </oas-content>
    <oas-footer slot="footer">Footer fixed</oas-footer>
  </oas-layout>
</DemoBlock>

> Nested-width contract: `oas-sider` owns the track width (`--oas-sider-width`, default 200px, 64px collapsed); a nested `oas-sidebar` fills the track automatically (its own default 220px no longer applies and the track padding is removed). A standalone `oas-sidebar` still uses `--oas-sidebar-width` (default 220px). Two variables, two scopes: **sider owns the track, sidebar owns the standalone case** — change either side and they never misalign.

**Mapping note**: fixed-header / fixed-sider layouts (classic admin patterns using `position: fixed`) are covered equivalently by the `viewport` viewport-locked mode — the header/footer stay fixed naturally while the sider and content scroll independently, no manual `fixed` positioning needed, with a more modern semantics.

## API

| Component    | Description                                                              |
| ------------ | ------------------------------------------------------------------------ |
| `oas-layout` | Layout container (lays out horizontally when a sider is present)         |
| `oas-header` | Top bar, renders as `<header>`                                           |
| `oas-sider`  | Sider; the `collapsed` attribute collapses it to a narrow bar; renders as `<aside aria-label="Sidebar">` |
| `oas-content`| Content area, renders as `<main>`                                        |
| `oas-footer` | Footer, renders as `<footer>`                                            |

Child components must carry the matching `slot` attribute (`header` / `sider` / `content` / `footer`).

### oas-layout

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `side` | Sidebar position: `left` (default) / `right` / `top`; invalid values fall back to `left`; with `top` the sider slot spans the full row width (fits horizontal navigation components) | `string` | `left` |
| `viewport` | Viewport-locked mode: locks the layout to the viewport height (vh baseline, 100dvh in dvh-capable engines via an @supports gate; overridable via --oas-layout-height to 100%/calc()), header/footer fixed while the sider and content scroll independently; default is the full-page scrolling model | `boolean` | — |

#### Slots

| Name | Description |
| --- | --- |
| `content` | Main content area |
| `footer` | Footer area |
| `header` | Header area |
| `sider` | Sider area |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-layout-height` | `100vh` |

### oas-header

#### Slots

| Name | Description |
| --- | --- |
| default | Header content |

### oas-sider

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `collapsed` | Collapse into the narrow bar (presence means collapsed) | `boolean` | — |
| `width` | Explicit track width (numbers as px); narrow-bar contract wins when collapsed; defaults to --oas-sider-width | `string` | — |

#### Slots

| Name | Description |
| --- | --- |
| default | Sider content |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-sider-collapsed-width` | `64px` |
| `--oas-sider-width` | `200px` |

### oas-content

#### Slots

| Name | Description |
| --- | --- |
| default | Content area |

### oas-footer

#### Slots

| Name | Description |
| --- | --- |
| default | Footer content |
