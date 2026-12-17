---
description: "Mobile bottom sheet container: a bottom-risen panel with drag handle and backdrop, closable via a fast flick / a slow drag past half the panel / backdrop click / Esc, with an opt-in half detent (detents), plus safe-area inset and focus trap built in; the passive passthrough mode doubles as a structural placeholder for overlay components' PC forms."
---

# BottomSheet

Mobile bottom sheet container: a bottom-risen panel with drag handle and backdrop, closable via a fast flick / a slow drag past half the panel / backdrop click / Esc, with an opt-in half detent (`detents`), plus safe-area inset and focus trap built in; the `passive` passthrough mode doubles as a structural placeholder for overlay components' PC forms.

## Basic usage

<DemoBlock title="Basic usage">
  <oas-space>
    <oas-button type="primary" id="bs-open">Open sheet</oas-button>
  </oas-space>
  <p>The panel rises from the bottom with a backdrop; drag the handle, click the backdrop, or press <code>Esc</code> to request a close — <code>oas-close</code>'s <code>detail.reason</code> tells them apart (<code>drag</code> / <code>backdrop</code> / <code>esc</code>). The component never mutates the controlled <code>open</code>; the host closes it by removing the attribute.</p>
  <p>Drag-to-close is velocity-first: <strong>a fast flick (≥ 0.5px/ms) requests a close regardless of distance</strong>, while a slow drag must pass half the panel height (closer to native drawer feel; the old fixed 80px distance threshold is a visible behavior change).</p>
</DemoBlock>

## max-height and content scrolling

<DemoBlock title="max-height and content scrolling">
  <oas-space>
    <oas-button id="bs-open-capped">Capped sheet (50vh)</oas-button>
  </oas-space>
  <p><code>max-height</code> caps the panel height (default 85vh); overflowing content scrolls inside the panel instead of breaking the viewport.</p>
</DemoBlock>

## Half detent (detents)

<DemoBlock title="Half detent (detents)">
  <oas-space>
    <oas-button id="bs-open-detents">Sheet with half detent</oas-button>
  </oas-space>
  <p><code>detents="half"</code> enables a half detent: dragging down to half the panel snaps and rests there (<code>data-detent="half"</code>); dragging down again past the decision point requests a close, and dragging up returns to full. The handle also becomes a keyboard-operable detent switch (<code>Enter</code> / <code>Space</code>), with <code>aria-expanded</code> and an in-panel status region announcing the detent. It is off by default, so the single full-open behavior is unchanged.</p>
</DemoBlock>

## Passive passthrough (structural placeholder)

<DemoBlock title="Passive passthrough (structural placeholder)">
  <div style="border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md); padding: var(--oas-space-2)">
    <oas-bottom-sheet passive open max-height="120px">
      <p style="margin:0">Passive mode: no backdrop, no handle, no overlay positioning or gestures — a static structural placeholder only (the dashed frame marks the carrier bounds; the host is display:contents in passive mode and leaves no box of its own), letting overlay components reuse the same carrier structure in their PC forms (SSR/client structure strictly identical).</p>
    </oas-bottom-sheet>
  </div>
</DemoBlock>

## Keyboard awareness (keyboard-aware)

<DemoBlock title="Keyboard awareness (keyboard-aware)">
  <oas-space>
    <oas-button id="bs-open-form">Form sheet (follows the keyboard)</oas-button>
    <oas-button id="bs-open-form-optout">No keyboard awareness (keyboard-aware="off")</oas-button>
  </oas-space>
  <p>While open the sheet subscribes to the software keyboard by default (iOS inset / Android already-resized layout — see <a href="/en/guide/mobile">Mobile adaptation</a>): when the keyboard is visible the panel cap tightens to <code>min(existing cap, visible height - 8px safe margin on both edges)</code> and restores on collapse; a text input inside the panel (slot content and inputs nested in custom elements included) scrolls into the visible panel area when focused.</p>
  <p>While open, the sheet tightens its height cap to <code>min(existing cap, visible height - 8px safe margin on both edges)</code>; when the visual viewport is pushed up (<code>visualViewport.offsetTop &gt; 0</code>, e.g. iOS), the sheet bottom lifts to the visible band bottom via <code>--oas-keyboard-inset</code> (composed orthogonally with drag <code>transform</code>; changes during a drag apply after the gesture settles, and resize/orientation changes recompute the half-detent offset), restoring on collapse.</p>
  <p>Desktop has no software keyboard, so only the focus and scroll behavior is observable here; check the real keyboard behavior in a mobile browser. Unusual layouts (for example a panel that hosts its own full-page scroller) can turn the whole thing off with <code>keyboard-aware="off"</code> — on by default, invalid values fall back to on.</p>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { toast } = await import('@oas-ui/ui')
  window.toast = toast
  const reasonLabel = (reason) =>
    reason === 'drag' ? 'drag handle' : reason === 'backdrop' ? 'backdrop click' : 'Esc key'
  window.openBs = (id, maxHeight, detents) => {
    let el = document.getElementById(id)
    if (el) el.remove()
    el = document.createElement('oas-bottom-sheet')
    el.id = id
    if (maxHeight) el.setAttribute('max-height', maxHeight)
    if (detents) el.setAttribute('detents', detents)
    el.innerHTML =
      '<div style="padding:4px 0">' +
      '<p style="margin:0 0 12px;font-weight:600">Actions</p>' +
      '<oas-button block style="margin-bottom:8px">Favorite</oas-button>' +
      '<oas-button block style="margin-bottom:8px">Share</oas-button>' +
      '<oas-button block type="primary">Done</oas-button>' +
      '</div>'
    el.addEventListener('oas-close', (e) => {
      el.removeAttribute('open')
      toast.info({ title: `Sheet closed (${reasonLabel(e.detail?.reason)})`, duration: 2000 })
    })
    el.setAttribute('open', '')
    document.body.appendChild(el)
  }
  document.getElementById('bs-open')?.addEventListener('click', () => window.openBs('bs-basic'))
  document.getElementById('bs-open-capped')?.addEventListener('click', () => window.openBs('bs-capped', '50vh'))
  document.getElementById('bs-open-detents')?.addEventListener('click', () => window.openBs('bs-detents', null, 'half'))
  // Form sheet: keyboard-aware by default; the opt-out variant demonstrates keyboard-aware="off"
  // Token-based field styles (the docs site has no base style for bare inputs — without a border
  // only the placeholder would be visible)
  const fieldStyle =
    'height:var(--oas-control-height-md);padding:0 var(--oas-space-3);border:1px solid var(--oas-color-border);' +
    'border-radius:var(--oas-radius-sm);background:var(--oas-color-bg);color:var(--oas-color-text-primary);' +
    'font:inherit;width:100%;box-sizing:border-box'
  window.openBsForm = (id, keyboardAware) => {
    let el = document.getElementById(id)
    if (el) el.remove()
    el = document.createElement('oas-bottom-sheet')
    el.id = id
    if (keyboardAware) el.setAttribute('keyboard-aware', keyboardAware)
    el.innerHTML =
      '<div style="padding:4px 0;display:grid;gap:12px">' +
      '<p style="margin:0;font-weight:600">Edit shipping details</p>' +
      `<label style="display:grid;gap:4px">Recipient<input style="${fieldStyle}" placeholder="Full name" /></label>` +
      `<label style="display:grid;gap:4px">Phone<input style="${fieldStyle}" type="tel" placeholder="Phone number" /></label>` +
      `<label style="display:grid;gap:4px">Note<input style="${fieldStyle}" placeholder="Optional" /></label>` +
      '</div>'
    el.addEventListener('oas-close', () => el.removeAttribute('open'))
    el.setAttribute('open', '')
    document.body.appendChild(el)
  }
  document.getElementById('bs-open-form')?.addEventListener('click', () => window.openBsForm('bs-form'))
  document
    .getElementById('bs-open-form-optout')
    ?.addEventListener('click', () => window.openBsForm('bs-form-optout', 'off'))
})
</script>

## API

### oas-bottom-sheet

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `detents` | Multi-detent mode (opt-in): when the value contains `half`, enables a half detent — dragging down to half the panel snaps and rests there (host mirrors `data-detent="half"`; full is `"full"`); dragging down again past the decision point requests a close, dragging up returns to full. The handle becomes a keyboard-operable detent switch (Enter / Space toggles full and half) and detent changes are announced through a visually hidden status region. Disabled by default (single full-open state, no new behavior); invalid values are ignored | `string` | — |
| `keyboard-aware` | Software-keyboard awareness switch (three states): on by default, `off` (case-insensitive) disables it, invalid values fall back to on. When enabled and not passive, the open panel subscribes to the software keyboard — while the keyboard is visible the panel `max-height` tightens to `min(existing cap, visible height - 8px safe margin on both edges)`, and when the visual viewport is pushed up (`visualViewport.offsetTop > 0`, e.g. iOS) the sheet bottom lifts to the visible band bottom via `--oas-keyboard-inset` (composed orthogonally with drag `transform`; keyboard/viewport changes during a drag apply after the gesture settles; resize/orientation changes recompute the half-detent offset from the new viewport and panel height) and restores on collapse; a text input inside the panel (slot content and inputs nested in custom elements included) scrolls into the visible panel area when focused. Disabled = no subscription, no behavior | `string` | `on` |
| `max-height` | Panel max height, default 85vh; overflowing content scrolls inside the panel | `string` | — |
| `open` | Controlled open state (single source of truth). Shows the bottom panel and backdrop when open; gestures (drag handle / backdrop click / Esc) only emit oas-close requests — the host removes open to actually close (the component never mutates the controlled value) | `boolean` | — |
| `passive` | Passive passthrough mode — hides backdrop and drag handle, disables overlay positioning and gestures; renders a static structure placeholder only (for overlay components PC-form reuse; SSR/client structure strictly identical). Switching to passive while open tears down any portal host back into the component shadow as a static panel, clears inline drag offsets and keyboard height clamps (resize and handle keys never rewrite offsets while passive), and switching back to non-passive open restores portal placement and the current detent offset | `boolean` | — |
| `portal` | Bottom sheet mounting: default `on` — the sheet moves into a body-level host when opened (escapes containing-block capture); `off` keeps it in place. No portal in passive mode or when nested inside another component shadow (as a mobile carrier) — moving it would physically relocate the consumer panel out of its shadow. CSS variables and theme are forwarded | `string` | `on` |

#### Events

| Event | Description |
| --- | --- |
| `oas-close` | Close request; detail.reason is drag (handle dragged past threshold) / backdrop (backdrop click) / esc (Escape key). The component only emits — the host decides to close by removing open |

#### Slots

| Name | Description |
| --- | --- |
| default | Sheet body content |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-bottom-sheet-max-height` | `85vh` |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-keyboard-inset` | `0px` |

- `open` is controlled: component gestures (drag / backdrop / Esc) only emit `oas-close`; the host completes closing by removing `open`.
- Drag-to-close is velocity-first: a fast flick (≥ 0.5px/ms) requests a close regardless of distance, while a slow drag must pass half the panel height (the old fixed 80px threshold is a visible behavior change). With `detents="half"`, a slow drag snaps between full / half / closed, and dragging down again past the decision point requests a close.
- Esc goes through the shared overlay escape-layer stack (document-level listener): it does not depend on focus routing — pressing Esc still closes the sheet after a blank-area click leaves focus on body; with multiple overlays open the last one opened closes first; the layer is pushed only while `open` and released on close/disconnect.
- Focus trap built in: on open, focus moves to the first focusable element inside the panel; if the browser drops the first-frame focus (e.g., WebKit timing), it retries once and finally focuses the panel container (`tabindex="-1"`) — focus always ends up inside the panel and stays trapped there; `safe-area-inset-bottom` is honored for gesture-bar devices.
- `passive` mode is meant for overlay components' PC-form structure reuse (the carrier behind select/date-picker mobile forms); standalone it is simply a static panel.
