---
description: "Inline citation marker: superscript number badge or source title pill that opens a source preview card on hover / focus / click; supports multi-source lists, controlled open, unsafe URL degradation and portal overlays."
---

# Citation

Inline citation marker: superscript number badge or source title pill that opens a source preview card on hover / focus / click. All data is injected by the host through `source` / `sources`; the component does not query the network or parse external page content.

## Basic Usage

`variant="number"` (default) renders a superscript numbered badge; `variant="label"` renders a compact source icon + title pill with ellipsis. When `number` is omitted it falls back to the source count; with no source the trigger renders an inert placeholder and disabling makes it unclickable.

<DemoBlock title="number / label / disabled / empty placeholder">
  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:var(--oas-space-3)">
    <span style="font-size:var(--oas-font-size-md)">
      Inline citation in an AI answer<oas-citation id="citation-basic" number="1" source='{"title":"OAS-UI engineering spec","url":"https://example.com/spec","description":"Chapter 3: component contracts","domain":"example.com"}'></oas-citation>, a superscript number badge by default.
    </span>
    <oas-citation
      variant="label"
      source='{"title":"OAS-UI engineering spec: conversation family and overlay contracts","url":"https://example.com/docs/spec","domain":"example.com"}'
    ></oas-citation>
    <oas-citation
      disabled
      source='{"title":"Disabled state","url":"https://example.com/disabled"}'
    ></oas-citation>
    <oas-citation></oas-citation>
  </div>
</DemoBlock>

The `number` attribute accepts a number or string; `source` can be declared as a JSON attribute or assigned through the `el.source = { ... }` property. The empty placeholder is `aria-disabled="true"` and never opens an empty card.

## Multi-source Preview

When `sources` carries multiple sources, the preview card lists each one vertically (icon + title + domain + description); valid links open individually (`target="_blank" rel="noopener noreferrer"`).

<DemoBlock title="Multi-source list and event feedback">
  <div style="display:flex;flex-direction:column;gap:var(--oas-space-2);align-items:flex-start">
    <p style="margin:0;font-size:var(--oas-font-size-md)">
      Multi-source citation<oas-citation id="citation-multi" number="2" sources='[{"title":"OAS-UI engineering spec","url":"https://example.com/spec","domain":"example.com","description":"Chapter 3: citation and preview card contracts"},{"title":"Theme token reference","url":"https://example.com/tokens","domain":"example.com","description":"Light / dark and forced-colors variables"},{"title":"Documentation site","url":"/components/citation"}]'></oas-citation>.
    </p>
    <span id="citation-multi-output" role="status" style="font-size:var(--oas-font-size-sm);color:var(--oas-color-text-secondary)">Waiting for interaction: hover, focus or click the citation</span>
  </div>
</DemoBlock>

## Controlled open

`open` supports controlled and uncontrolled modes: host writes to the `open` attribute or `open` property are silently absorbed and never emit `oas-open-change`; only internal interactions (hover / focus / click / tap / Esc / outside press) emit events.

<DemoBlock title="Controlled open: host buttons write the open attribute">
  <div style="display:flex;flex-direction:column;gap:var(--oas-space-2);align-items:flex-start">
    <div style="display:flex;gap:var(--oas-space-2);align-items:center">
      <oas-button id="citation-open-btn" size="small">Open card</oas-button>
      <oas-button id="citation-close-btn" size="small">Close card</oas-button>
      <oas-citation id="citation-controlled" number="3" source='{"title":"Controlled open example","url":"https://example.com/controlled","description":"Host writes of the open attribute do not emit oas-open-change"}'></oas-citation>
    </div>
    <span id="citation-controlled-output" role="status" style="font-size:var(--oas-font-size-sm);color:var(--oas-color-text-secondary)">Currently closed</span>
  </div>
</DemoBlock>

## Unsafe URL Degradation

`url` is validated by the `safeUrl` allowlist: valid `http(s)` / relative addresses render as `<a>`; `javascript:`, `data:`, control-character bypasses and missing URLs degrade to non-clickable plain text without an `href`. Titles, descriptions and domains render as text nodes only, with no HTML injection.

<DemoBlock title="Unsafe protocols and HTML strings render as plain text">
  <div style="display:flex;flex-direction:column;gap:var(--oas-space-2);align-items:flex-start">
    <p style="margin:0;font-size:var(--oas-font-size-md)">
      Unsafe protocol degradation<oas-citation id="citation-danger" number="4" sources='[{"title":"javascript: address","url":"javascript:alert(1)","description":"Unsafe protocol renders as non-clickable plain text"},{"title":"data: address","url":"data:text/html,<script>alert(1)</script>"},{"title":"Relative address","url":"/docs/guide","description":"Valid relative address renders as a link"}]'></oas-citation>.
    </p>
    <oas-citation
      variant="label"
      source='{"title":"<b onmouseover=alert(1)>","description":"<i>Titles and descriptions render as text nodes</i>","url":"javascript:window.__oas_citation_xss=1"}'
    ></oas-citation>
  </div>
</DemoBlock>

## Custom Slots

The `icon` / `title` slots customize the trigger; the `description` and default slots carry custom description and body content inside the preview card (each area is shown only when slotted). Wrap default slot and `description` slot content in element nodes (such as `<p>` / `<div>` / `<span>`): bare text nodes are not bridged with the portal, and `script` / `style` elements are not bridged.

<DemoBlock title="icon / title / description / default slot">
  <oas-citation
    variant="label"
    source='{"title":"OAS-UI engineering spec","url":"https://example.com/spec","description":"Default description"}'
  >
    <span slot="icon" aria-hidden="true">§</span>
    <span slot="title">Custom source title (title slot)</span>
    <p slot="description">This is the custom description area injected through the description slot.</p>
    <p style="margin:var(--oas-space-1) 0 0">Default slot: custom preview card body / citation snippet.</p>
  </oas-citation>
</DemoBlock>

## Embedding and Portal

`portal` defaults to `on`: when opened the card moves into a body-level `.oas-portal-citation` host, escaping clipping contexts such as `transform` / `overflow: hidden`; `portal="off"` falls back to the component shadow, and an explicit `append-to` takes precedence over the `portal` switch. SSR and shadow-embedded usage always stay in place.

<DemoBlock title="portal=&quot;off&quot; in place and append-to=&quot;body&quot;">
  <div
    style="display:flex;flex-wrap:wrap;gap:var(--oas-space-3);align-items:center;padding:var(--oas-space-3);transform:translateZ(0);overflow:hidden;border:1px solid var(--oas-color-border);border-radius:var(--oas-radius-md);backdrop-filter:blur(4px)"
  >
    <oas-citation
      portal="off"
      variant="label"
      source='{"title":"portal=off in place","url":"https://example.com/inline"}'
    ></oas-citation>
    <oas-citation
      append-to="body"
      variant="label"
      source='{"title":"append-to=body explicit mount","url":"https://example.com/portaled"}'
    ></oas-citation>
  </div>
</DemoBlock>

## Bottom Reference List

A reference list at the end of an article or answer: multiple `variant="label"` citations wrapping inline are enough.

<DemoBlock title="Wrapping label variants form a reference list">
  <div style="display:flex;flex-wrap:wrap;gap:var(--oas-space-2);width:100%;max-width:520px">
    <oas-citation variant="label" number="1" source='{"title":"OAS-UI engineering spec","url":"https://example.com/spec","domain":"example.com"}'></oas-citation>
    <oas-citation variant="label" number="2" source='{"title":"Theme token reference","url":"https://example.com/tokens","domain":"example.com"}'></oas-citation>
    <oas-citation variant="label" number="3" source='{"title":"Component docs","url":"https://example.com/components","domain":"example.com"}'></oas-citation>
  </div>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'

onMounted(async () => {
  await customElements.whenDefined('oas-citation')
  const multi = document.getElementById('citation-multi')
  const multiOutput = document.getElementById('citation-multi-output')
  multi?.addEventListener('oas-click', (event) => {
    const detail = event.detail
    if (multiOutput) multiOutput.textContent = `Clicked citation ${detail.number}: ${detail.source.title} (${detail.sources.length} sources)`
  })
  multi?.addEventListener('oas-open-change', (event) => {
    if (multiOutput) multiOutput.textContent = `Multi-source preview card ${event.detail.open ? 'opened' : 'closed'}`
  })

  const controlled = document.getElementById('citation-controlled')
  const controlledOutput = document.getElementById('citation-controlled-output')
  controlled?.addEventListener('oas-open-change', (event) => {
    if (controlledOutput) controlledOutput.textContent = `Internal interaction open=${event.detail.open}`
  })
  document.getElementById('citation-open-btn')?.addEventListener('click', () => {
    controlled?.setAttribute('open', '')
    if (controlledOutput) controlledOutput.textContent = 'Host wrote the open attribute (absorbed silently, no event)'
  })
  document.getElementById('citation-close-btn')?.addEventListener('click', () => {
    controlled?.removeAttribute('open')
    if (controlledOutput) controlledOutput.textContent = 'Host removed the open attribute (absorbed silently, no event)'
  })
})
</script>

## API

### oas-citation

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `append-to` | Explicit portal mount target: `body` or a CSS selector (an explicit target takes precedence over the `portal` switch and mounts into an independent shadow inside the target container; an unmatched selector falls back to the component shadow in place) | `string` | — |
| `disabled` | Disables the trigger: not clickable (native disabled + aria-disabled), never opens the preview card; any residual open attribute is silently closed while disabled | `boolean` | — |
| `number` | Displayed number (number \| string, property / attribute channels): falls back to the `sources` count when omitted; shows a `?` placeholder in the empty state; the effective value is returned as detail.number in `oas-click` | `number \| string \| null \| undefined` | — |
| `open` | Preview card open state (controlled/uncontrolled dual mode): attribute present = open, removed = closed; host attribute writes or `open` property writes are silently absorbed and never emit `oas-open-change`; only internal interactions (hover / focus / click / tap / Esc / outside press) emit the event | `boolean` | — |
| `portal` | Overlay mount switch: `on` (default) — when opened the card moves into an independent shadow portal host under body (or the enclosing fullscreen element), escaping transform / filter / overflow:hidden capture and clipping while variables and typography context are forwarded; `off` falls back to the component shadow. Explicit `append-to` takes precedence; SSR and shadow-embedded usage (getRootNode() !== document) always stay in place | `string` | `on` |
| `source` | Single-source data (property / JSON attribute): `{ title, url?, description?, icon?, domain? }` (title required; url is validated by the safeUrl allowlist, javascript:/data:/control-character bypasses degrade to non-clickable plain text; icon load failure falls back to the built-in link/document icon) | `CitationSource \| null \| undefined` | — |
| `sources` | Multi-source array (property / JSON attribute): `CitationSource[]`; the preview card lists each source vertically (icon + title + domain + description) and each can be clicked open; when non-empty it takes precedence over `source`, and an empty array falls back to `source` | `CitationSource[] \| null \| undefined` | — |
| `variant` | Variant: `number` (default, superscript numbered badge embedded in body text) / `label` (source icon + compact title pill with ellipsis; multiple labels wrapping inline form a reference-source list); invalid values fall back to number | `string` | `number` |

#### Events

| Event | Description |
| --- | --- |
| `oas-click` | Dispatched when the trigger is clicked (not dispatched when disabled or empty): detail: { number, source, sources, originalEvent } (number is the effective number, source is the first source, sources is the effective source list, originalEvent is the originating click event) |
| `oas-open-change` | Dispatched only when an internal interaction (hover / focus / click / tap / Esc / outside press) opens or closes the card: detail: { open }; host writes of the open attribute are silently absorbed and never dispatched |

#### Slots

| Name | Description |
| --- | --- |
| default | Custom preview card body / citation snippet (shown below the source list when slotted) |
| `description` | Custom preview card description area (shown above the source list when slotted) |
| `icon` | Custom source icon (overrides source.icon and the built-in fallback icon; wrapper is aria-hidden decorative) |
| `title` | Custom trigger title content (overrides the source title display in the label variant; the accessible name still includes the number and first source title) |

#### CSS Variables

| CSS Variable | Description | Default |
| --- | --- | --- |
| `--oas-citation-bg` (derived) | Soft background of the number badge | `color-mix(in srgb, var(--oas-color-primary) 10%, transparent)` |
| `--oas-citation-border` (derived) | Border color of the badge / label pill / card | `var(--oas-color-border)` |
| `--oas-citation-card-width` | Preview card width | `320px` |
| `--oas-citation-color` (derived) | Accent text color (number badge and trigger) | `var(--oas-color-primary-text)` |
| `--oas-citation-label-max-width` | Maximum label title width in the label variant (truncated with ellipsis beyond it) | `14em` |
| `--oas-citation-number-size` | Font size of the number variant (superscript relative to body text) | `0.75em` |
| `--oas-citation-radius` (derived) | Corner radius of the number badge and label pill | `var(--oas-radius-full, 999px)` |
| `--oas-glass-blur` | — | `none` |

#### Anti-patterns & boundaries

- Writing an unvalidated URL straight into `href`: every address goes through the shared/safe-url allowlist; `javascript:` / `data:` / control-character bypasses and missing URLs degrade to non-clickable plain text without emitting an `href`.
- Building `title` / `description` / `domain` source fields with `innerHTML`: host data is written only through text nodes and card structure is built with controlled DOM APIs, preventing HTML injection.
- Expecting `oas-open-change` after the host writes the `open` attribute directly: controlled attribute writes are silently absorbed to avoid two-way binding loops, and only internal interactions emit events; read the `open` property to observe host-driven state.
- Expecting a source carousel or a standalone source-list container beyond the `number` / `label` variants: the component is a single inline citation with a preview card; use `sources` for multiple sources listed vertically, and compose a bottom reference list from multiple wrapping `label` variants.

#### Accessibility states & contrast

| Target | Criterion | Requirement | States |
| --- | --- | --- | --- |
| Trigger number badge and label text (light / dark theme tokens) | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Expanded / Focus-visible |
| Preview card title / description / outbound link (bg-elevated surface) | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Focus-visible |
| Focus ring and source icons | WCAG 2.1 1.4.11 | 3:1 | Rest / Focus-visible / Forced-colors |
| Disabled / empty placeholder trigger (inactive control) | WCAG 2.1 1.4.3 / 1.4.11 | — | Disabled (exempt) |
