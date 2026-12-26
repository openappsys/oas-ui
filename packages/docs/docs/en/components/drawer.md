---
description: A panel that slides in from the screen edge, often used for filters, details, and form editing.
---

# Drawer

A panel that slides in from the screen edge, often used for filters, details, and form editing.

## Four directions

`placement` supports four physical directions `left` / `right` / `top` / `bottom` (not flipped in RTL) and two logical directions `start` / `end` (`start` is the inline-start side: left in LTR, right in RTL; `end` is the inline-end side: right in LTR, left in RTL). **Horizontal placements manage width; vertical placements manage height** — `width` / `size` controls the panel height for `top` / `bottom`.

<DemoBlock title="Four placements">
  <oas-space>
    <oas-button type="primary" onclick="openDrawer('drawer-top')">Top drawer</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-bottom')">Bottom drawer</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-left')">Left drawer</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-right')">Right drawer</oas-button>
  </oas-space>
  <oas-drawer id="drawer-top" title="Top drawer" placement="top" size="small">
    <p>Slides from the top; `size="small"` sets the height to 256px here.</p>
  </oas-drawer>
  <oas-drawer id="drawer-bottom" title="Bottom drawer" placement="bottom" width="360px">
    <p>Slides from the bottom — the mainstream form on mobile action sheets.</p>
  </oas-drawer>
  <oas-drawer id="drawer-left" title="Filters" placement="left" width="360px">
    <oas-space direction="vertical" size="small" style="width: 100%">
      <p>Status: All</p>
      <p>Category: All</p>
      <p>Sort: Created time</p>
    </oas-space>
  </oas-drawer>
  <oas-drawer id="drawer-right" title="Drawer title" placement="right">
    <p>Right is the default direction; click the mask, the close button, or press Esc to close.</p>
  </oas-drawer>
</DemoBlock>

## Vertical height (height)

`height` directly sets the height of top/bottom drawers (overriding the vertical mapping of `width` / `size`; silently ignored by left/right drawers). Plain numbers are treated as px; lengths and percentages pass through.

<DemoBlock title="Vertical height (height)">
  <oas-space>
    <oas-button type="primary" onclick="openDrawer('drawer-height')">Top drawer height=40vh</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-height-px')">Bottom drawer height=280</oas-button>
  </oas-space>
  <oas-drawer id="drawer-height" title="Height 40vh" placement="top" height="40vh">
    <p><code>height="40vh"</code>: 40% of the viewport height — taller than the default 320px.</p>
  </oas-drawer>
  <oas-drawer id="drawer-height-px" title="Height 280px" placement="bottom" height="280">
    <p><code>height="280"</code>: a plain number is treated as pixels.</p>
  </oas-drawer>
</DemoBlock>

## Animation and lifecycle events

Open/close transitions are animated (transform/opacity) and fall back to instant switching under `prefers-reduced-motion`. Lifecycle events: `oas-open` / `oas-after-open` / `oas-close` (detail carries the close source) / `oas-after-close`.

<DemoBlock title="Lifecycle events">
  <oas-button type="primary" onclick="document.querySelector('#drawer-life').setAttribute('visible','')">Open and watch events</oas-button>
  <oas-drawer id="drawer-life" title="Event log">
    <p>Operate the footer buttons / mask / Esc and watch the messages (`oas-close` carries the close source).</p>
  </oas-drawer>
</DemoBlock>

## Cancel-semantics event (oas-cancel)

Cancel-semantic closes (**cancel button / mask click / Esc**) dispatch `oas-cancel` (`detail.source` tells the origin), distinct from confirm closing (`oas-ok`); ✕ / swipe / programmatic closes do not dispatch it. Use it to clean up temporary state or track cancellations.

<DemoBlock title="Cancel-semantics event">
  <oas-button type="primary" onclick="document.querySelector('#drawer-cancel').setAttribute('visible','')">Open and watch cancel events</oas-button>
  <oas-drawer id="drawer-cancel" title="Cancel semantics" ok-text="Save">
    <p>Close via "Cancel" / mask / Esc → a message shows <code>oas-cancel</code>; click "Save" → <code>oas-ok</code>; ✕ shows neither.</p>
  </oas-drawer>
</DemoBlock>

## Close interception (before-close)

Listen to the cancelable `oas-before-close` (`event.detail.source` tells the close origin) and call `preventDefault()` to block closing — for unsaved-data protection.

<DemoBlock title="Close interception">
  <oas-button type="primary" onclick="document.querySelector('#drawer-guard').setAttribute('visible','')">Open form drawer</oas-button>
  <oas-drawer id="drawer-guard" title="Edit profile" ok-text="Save" cancel-text="Discard">
    <p>Clicking "Discard" / ✕ / mask / Esc is all intercepted: "You have unsaved changes" and the drawer stays open. "Save" closes normally.</p>
    <oas-space direction="vertical" size="small">
      <oas-input placeholder="Nickname" value="John"></oas-input>
      <oas-input placeholder="Email" value="john@example.com"></oas-input>
    </oas-space>
  </oas-drawer>
</DemoBlock>

## Custom footer / header extensions

A `footer` slot with content hides the built-in OK/Cancel buttons; a `header-actions` slot renders extra actions right of the title; `ok-text` / `cancel-text` override button labels.

<DemoBlock title="Slots and labels">
  <oas-button type="primary" onclick="document.querySelector('#drawer-custom').setAttribute('visible','')">Open custom drawer</oas-button>
  <oas-drawer id="drawer-custom" title="Task detail">
    <span slot="header-actions"><oas-tag color="green">In progress</oas-tag></span>
    <p>The tag right of the title comes from the `header-actions` slot.</p>
    <span slot="footer">
      <oas-button onclick="document.querySelector('#drawer-custom').removeAttribute('visible')">Cancel</oas-button>
      <oas-button type="primary" onclick="document.querySelector('#drawer-custom').removeAttribute('visible'); message.success('Submitted')">Submit task</oas-button>
    </span>
  </oas-drawer>
</DemoBlock>

## Loading and async OK state

`loading` shows skeleton placeholders in the content area and disables the buttons (async detail loading); `ok-loading` puts the OK button into a loading state (spinner + no double trigger) for async submits.

<DemoBlock title="loading / async OK">
  <oas-space>
    <oas-button onclick="openLoadingDrawer()">Open loading drawer</oas-button>
    <oas-button type="primary" onclick="openAsyncDrawer()">Open async submit drawer</oas-button>
  </oas-space>
  <oas-drawer id="drawer-loading" title="Loading detail" loading>
    <p>Content loads asynchronously; this section is covered by skeletons.</p>
  </oas-drawer>
  <oas-drawer id="drawer-async" title="Submit config" ok-text="Submit">
    <p>Clicking "Submit" puts the OK button into loading; it closes automatically 2s later with a success message.</p>
  </oas-drawer>
</DemoBlock>

## Resizable

`resizable` shows a drag rail on the free edge; drag it or use arrow keys to change width/height (clamped by `resize-min` / `resize-max`). `oas-resize` fires on release.

<DemoBlock title="Resizable">
  <oas-button type="primary" onclick="document.querySelector('#drawer-resize').setAttribute('visible','')">Open resizable drawer</oas-button>
  <oas-drawer id="drawer-resize" title="Resizable" width="480px" resizable resize-min="280" resize-max="800">
    <p>Drag the vertical rail on the left edge of the panel (or use arrow keys); the new width is reported after release.</p>
  </oas-drawer>
</DemoBlock>

## Mobile gestures: swipe to close + snap points

`swipeable` enables drag-to-close (start from the handle / header; close on threshold or a fast flick). A bottom drawer with `snap-points` (viewport fractions or pixels) snaps to the nearest point on release.

<DemoBlock title="Gesture drawer">
  <oas-button type="primary" onclick="document.querySelector('#drawer-snap').setAttribute('visible','')">Open snap drawer</oas-button>
  <oas-button onclick="document.querySelector('#drawer-swipe').setAttribute('visible','')">Open swipe drawer</oas-button>
  <oas-drawer id="drawer-snap" title="Snap points" placement="bottom" snap-points="0.4, 0.85" swipeable>
    <p>Drag the top handle: on release it snaps to 40% / 85% of the viewport height; drag past the threshold or flick to close.</p>
  </oas-drawer>
  <oas-drawer id="drawer-swipe" title="Swipe to close" placement="bottom" width="420px" swipeable>
    <p>Drag the handle downward to close.</p>
  </oas-drawer>
</DemoBlock>

## Imperative API

`drawer(options)` opens a drawer without templates and returns a `{ close() }` handle; when `onOk` returns a Promise, the OK button loading is managed automatically.

<DemoBlock title="Imperative">
  <oas-space>
    <oas-button onclick="openImperative()">drawer() basic</oas-button>
    <oas-button type="primary" onclick="openImperativeAsync()">drawer() async submit</oas-button>
  </oas-space>
</DemoBlock>

## Nested drawers

Stacked drawers get automatic stack management: later openers sit on top (incremental z-index), Esc closes them layer by layer, and the focus trap only applies to the topmost drawer.

<DemoBlock title="Nested layers">
  <oas-button type="primary" onclick="document.querySelector('#drawer-outer').setAttribute('visible','')">Open outer drawer</oas-button>
  <oas-drawer id="drawer-outer" title="Outer drawer">
    <p>Open an inner drawer from within the outer one and observe the stacking.</p>
    <oas-button type="primary" onclick="document.querySelector('#drawer-inner').setAttribute('visible','')">Open inner drawer</oas-button>
  </oas-drawer>
  <oas-drawer id="drawer-inner" title="Inner drawer" width="420px">
    <p>The inner drawer covers the outer one; press Esc to close the inner first, then again for the outer.</p>
  </oas-drawer>
</DemoBlock>

## Render and mount strategies

`destroy-on-close` clears the content after the close animation (re-initialize on next open). `portal` defaults to `on`: without `append-to`, opening mounts the mask and panel into a dedicated portal host under `document.body` (or the active fullscreen container when the component is inside a browser fullscreen subtree), escaping ancestor containing blocks and clipping from `transform` / `overflow: hidden`; once the close transition finishes, the host is removed and slotted nodes are restored in their original document order. An explicit `append-to` takes precedence over `portal` and mounts the panel into the specified container; `portal="off"` falls back to the component shadow (SSR and embedding inside another component's shadow always stay in-place).

In portal mode the panel lives in the `.oas-portal-drawer` host's shadow: prefer CSS variables for customization (forwarded automatically and following light/dark theme switches); for document-level `::part` selectors use host-class selectors such as `.oas-portal-drawer::part(panel)` (`oas-drawer::part(panel)` still works in `portal="off"` in-place mode).

> **Native top-layer pilot (opt-in)**: with `top-layer` set, modals mount into the browser top layer via `<dialog>.showModal()` (`no-mask` non-modal mode uses the Popover API without locking the background), and nested overlays mount inside that `<dialog>`; unsupported environments fall back to the shared `div` portal.

<DemoBlock title="destroy-on-close / explicit append-to">
  <oas-space>
    <oas-button onclick="document.querySelector('#drawer-destroy').setAttribute('visible','')">destroy-on-close</oas-button>
    <oas-button onclick="document.querySelector('#drawer-portal').setAttribute('visible','')">Explicit append-to</oas-button>
  </oas-space>
  <oas-drawer id="drawer-destroy" title="Re-render" destroy-on-close>
    <p>Content is cleared after closing; fill it again before the next open (see the button below).</p>
    <oas-button onclick="fillDestroyContent()">Fill content</oas-button>
  </oas-drawer>
  <oas-drawer id="drawer-portal" title="Explicitly mounted to body" append-to="body">
    <p>Without append-to, opening already mounts into a body-level portal by default; an explicit append-to targets any container.</p>
  </oas-drawer>
</DemoBlock>

## Interactive background (inert-background="off")

`inert-background` defaults to `on` — while open, `inert` is applied to background sibling subtrees along the modal ancestor chain, blocking screen-reader virtual cursors, find-in-page (Ctrl+F), and voice control from reaching the background; `off` leaves the background untouched, suitable for non-interruptive auxiliary panels (the mask remains; combine with `no-mask` to click the background directly).

<DemoBlock title="Interactive background (inert-background=off)">
  <oas-space size="small">
    <oas-button type="primary" onclick="document.querySelector('#drawer-inert-off').setAttribute('visible','')">Open auxiliary drawer</oas-button>
    <input id="drawer-inert-bg-input" placeholder="Background input" aria-label="Background input" style="padding: 6px 12px; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg); color: var(--oas-color-text-primary)">
  </oas-space>
  <oas-drawer id="drawer-inert-off" title="Non-interruptive drawer" inert-background="off">
    <p>With <code>inert-background="off"</code>, the background has no <code>inert</code>, so screen readers and find-in-page can reach it; click the button below to focus the background input (default <code>on</code> blocks background focus).</p>
    <oas-space size="small">
      <oas-button size="small" onclick="document.getElementById('drawer-inert-bg-input').focus(); document.getElementById('drawer-inert-off-status').textContent = document.activeElement.id === 'drawer-inert-bg-input' ? 'Background input focused (not shielded)' : 'Background focus blocked'">Try focusing background input</oas-button>
      <oas-tag id="drawer-inert-off-status" type="info">Not tried yet</oas-tag>
    </oas-space>
  </oas-drawer>
</DemoBlock>

## Header / close button / Esc switches

`no-header` hides the whole header, `no-close-btn` hides ✕, `no-esc-close` disables Esc closing — giving the host full control over close entries. With `no-header` there is no visible title, so `label` carries the accessible name (forwarded as the panel `aria-label`; otherwise screen readers announce only "dialog").

<DemoBlock title="Close entries">
  <oas-button type="primary" onclick="document.querySelector('#drawer-bare').setAttribute('visible','')">Open bare drawer</oas-button>
  <oas-drawer id="drawer-bare" label="Bare drawer (no header)" no-header no-close-btn no-esc-close>
    <p>No header, no ✕, no Esc — close via the button below or the mask (mask click still works).</p>
    <oas-button onclick="document.querySelector('#drawer-bare').removeAttribute('visible')">Close</oas-button>
  </oas-drawer>
</DemoBlock>

## Initial focus

`initial-focus` specifies which element receives focus on open (a CSS selector; the panel is searched first, then light DOM); falls back to ✕ when nothing matches.

<DemoBlock title="Initial focus">
  <oas-button type="primary" onclick="document.querySelector('#drawer-focus').setAttribute('visible','')">Focus input on open</oas-button>
  <oas-drawer id="drawer-focus" title="New task" initial-focus="#task-name" ok-text="Create">
    <oas-space direction="vertical" size="small" style="width: 100%">
      <oas-input id="task-name" placeholder="Task name"></oas-input>
      <oas-input placeholder="Assignee"></oas-input>
    </oas-space>
  </oas-drawer>
</DemoBlock>

## Controlled visibility

`visible` is a controlled attribute: the host (button / JS) sets or removes it; remove `visible` after listening to events to close.

<DemoBlock title="Controlled visibility (visible)">
  <oas-space>
    <oas-button type="primary" onclick="document.querySelector('#drawer-ctrl').setAttribute('visible','')">Open (set visible)</oas-button>
    <oas-button onclick="document.querySelector('#drawer-ctrl').removeAttribute('visible')">Close (remove visible)</oas-button>
  </oas-space>
  <oas-drawer id="drawer-ctrl" title="Controlled visibility">
    <p>External buttons set / remove `visible` to control visibility without relying on the footer buttons.</p>
  </oas-drawer>
</DemoBlock>

**Controlled / uncontrolled contract**: the component is uncontrolled + event-notification. On every user close path (mask / ✕ / Esc / cancel) it removes its own `visible` attribute and emits `oas-close` (the source is in `detail`), so the host `visible` attribute always reflects the real state and never goes stale. For declarative binding (host state drives `visible`), sync the state to closed inside an `oas-close` handler so it is not written back after closing; intercepting `oas-before-close` with `preventDefault()` keeps the drawer open with `visible` untouched.

## No footer / no mask close

<DemoBlock title="no-footer / no-mask-close">
  <oas-space>
    <oas-button onclick="document.querySelector('#drawer-nofooter').setAttribute('visible','')">No footer buttons</oas-button>
    <oas-button type="primary" onclick="document.querySelector('#drawer-nomask').setAttribute('visible','')">No mask close</oas-button>
  </oas-space>
  <oas-drawer id="drawer-nofooter" title="Read-only details" no-footer>
    <p>The footer action area is hidden; only ✕ and Esc remain as close entries.</p>
  </oas-drawer>
  <oas-drawer id="drawer-nomask" title="Confirmation required" no-mask-close>
    <p>Clicking the mask won't close it; use ✕ / Esc or the footer buttons.</p>
  </oas-drawer>
</DemoBlock>

## No mask mode (no-mask)

`no-mask` renders no mask layer (the page stays visible and unblocked) while clicking **anywhere outside the drawer** still closes it (reusing the mask click `mask` cancel semantics, emitting `oas-close` / `oas-cancel`). Suited for lightweight scenarios that keep the page visible, such as side tool panels or persistent filter rails; combined with `no-mask-close`, outside clicks no longer close (only ✕ / Esc / buttons remain). Non-modal semantics follow `dialog.show()`: `aria-modal="false"`, no focus steal on open, no Tab trapping, no focus restore on close; focus semantics are captured at **open time** (toggling `no-mask` at runtime updates aria and the focus trap but does not change the focus-restore behavior of an already-open drawer).

<DemoBlock title="No mask mode">
  <oas-button type="primary" onclick="document.querySelector('#drawer-nomask-mode').setAttribute('visible','')">Open no-mask drawer</oas-button>
  <oas-drawer id="drawer-nomask-mode" title="No-mask drawer" no-mask>
    <p>The page is not dimmed; clicking anywhere outside the drawer closes it (Esc and ✕ still work).</p>
  </oas-drawer>
</DemoBlock>

## Size presets

<DemoBlock title="Size presets">
  <oas-button onclick="document.querySelector('#drawer-size-small').setAttribute('visible','')">small (256px)</oas-button>
  <oas-button onclick="document.querySelector('#drawer-size-large').setAttribute('visible','')">large (736px)</oas-button>
  <oas-drawer id="drawer-size-small" title="Small drawer" size="small">
    <p>small tier: 256px, suited for auxiliary info on narrow screens.</p>
  </oas-drawer>
  <oas-drawer id="drawer-size-large" title="Large drawer" size="large">
    <p>large tier: 736px, suited for complex forms or detail scenarios.</p>
  </oas-drawer>
</DemoBlock>

## Focus trap / scroll lock / z-index switches

`no-focus-trap` turns off the Tab focus trap (for drawers embedded in a host dialog where focus is managed by the outer layer); `no-scroll-lock` turns off the body scroll lock (the page keeps scrolling); `z-index` explicitly sets the panel tier (defaults to the overlay tier + stack-depth offset).

<DemoBlock title="no-focus-trap / no-scroll-lock / z-index">
  <oas-button type="primary" onclick="document.querySelector('#drawer-switch').setAttribute('visible','')">Open switches demo drawer</oas-button>
  <oas-drawer id="drawer-switch" title="Switch combo" width="380px" no-focus-trap no-scroll-lock z-index="10">
    <p>This drawer does not trap Tab focus or lock page scrolling; the tier is explicitly set to <code>z-index="10"</code>; ✕ / Esc / mask close as usual.</p>
  </oas-drawer>
</DemoBlock>

## Event binding (onoas-*)

Drawer events can be bound directly in the template via `onoas-*` attributes (`onoas-ok` / `onoas-close` / `onoas-open` …), equivalent to an `@oas-ok` listener in the host framework.

<DemoBlock title="Event feedback">
  <oas-button type="primary" onclick="document.querySelector('#drawer-onoas').setAttribute('visible','')">Open drawer</oas-button>
  <oas-drawer id="drawer-onoas" title="Delete confirmation" onoas-ok="message.success('Deleted')" onoas-close="message.info('Drawer closed')">
    <p>Click OK or Cancel / ✕ and watch the messages in the top-right corner.</p>
  </oas-drawer>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message, drawer } = await import('@oas-ui/ui')
  window.message = message
  window.drawer = drawer
  window.openDrawer = (id) => document.getElementById(id).setAttribute('visible', '')

  // Lifecycle event feedback
  const life = document.getElementById('drawer-life')
  for (const name of ['open', 'opened', 'close', 'closed']) {
    life.addEventListener(`oas-${name}`, (e) => {
      const detail = e.detail && e.detail.source ? ` (source=${e.detail.source})` : ''
      message.info(`oas-${name}${detail}`)
    })
  }

  // Close interception: unsaved changes guard (OK passes through)
  const guard = document.getElementById('drawer-guard')
  guard.addEventListener('oas-before-close', (e) => {
    if (e.detail.source === 'ok') return
    e.preventDefault()
    message.warning('You have unsaved changes — save before closing')
  })

  // Resizable: report the new width
  const rz = document.getElementById('drawer-resize')
  rz.addEventListener('oas-resize', (e) => {
    message.info(`Width adjusted to ${e.detail.size}px`)
  })

  // Cancel-semantics event: cancel paths fire oas-cancel, confirm path fires oas-ok (✕ fires neither)
  const cancel = document.getElementById('drawer-cancel')
  cancel.addEventListener('oas-cancel', (e) => {
    message.info(`Cancelled (oas-cancel, source=${e.detail.source})`)
  })
  cancel.addEventListener('oas-ok', () => {
    message.success('Saved (oas-ok)')
  })

  // Loading: simulate async detail loading
  const loading = document.getElementById('drawer-loading')
  window.openLoadingDrawer = () => {
    loading.setAttribute('visible', '')
    loading.setAttribute('loading', '')
    setTimeout(() => {
      if (loading.hasAttribute('visible')) loading.removeAttribute('loading')
    }, 2000)
  }

  // Async OK submit
  const asyncD = document.getElementById('drawer-async')
  asyncD.deferOkClose = true
  asyncD.addEventListener('oas-ok', () => {
    asyncD.setAttribute('ok-loading', '')
    setTimeout(() => {
      asyncD.removeAttribute('ok-loading')
      asyncD.removeAttribute('visible')
      message.success('Submitted')
    }, 2000)
  })
  window.openAsyncDrawer = () => asyncD.setAttribute('visible', '')

  // Imperative API
  window.openImperative = () => {
    const handle = drawer({
      title: 'Imperative drawer',
      content: 'drawer(options) opens without templates and returns a { close() } handle.',
      onOk: () => message.success('Confirmed'),
    })
    setTimeout(() => handle.close(), 5000)
  }
  window.openImperativeAsync = () => {
    drawer({
      title: 'Async submit',
      content: 'Click OK to enter loading; it closes automatically 1.5s later.',
      onOk: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            message.success('Async submit succeeded')
            resolve()
          }, 1500)
        }),
    })
  }

  // destroy-on-close: fill content on open if empty
  const destroy = document.getElementById('drawer-destroy')
  window.fillDestroyContent = () => {
    destroy.innerHTML = '<p>Refilled content.</p>'
  }
  destroy.addEventListener('oas-open', () => {
    if (destroy.children.length === 0) {
      destroy.innerHTML = '<p>Content filled on first open.</p>'
    }
  })
})
</script>

## API

### oas-drawer

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `append-to` | Explicit portal mount point: moves the mask and panel into an isolated shadow inside the target container (`body` or CSS selector, styles stay scoped), taking precedence over `portal`; moved back to the component shadow when the selector matches nothing | — | — |
| `cancel-text` | Cancel button text; falls back to locale `drawer.cancel` | — | — |
| `destroy-on-close` | Clear the host children after the close animation finishes (re-rendered on next open) | `boolean` | — |
| `height` | Explicit height for vertical drawers (placement top/bottom), overriding width/size; ignored by left/right | — | — |
| `inert-background` | Background inert shielding for modals: defaults to `on` — while open, applies `inert` to background sibling subtrees along the modal's ancestor chain (crossing Shadow DOM boundaries, blocking screen-reader virtual cursors / find-in-page from reaching the background; only the topmost nested modal path is exempt; original host `inert` is restored on close/disconnect); `off` leaves the background untouched | `string` | `on` |
| `initial-focus` | Focus the element matching this selector on open (panel first, then host light DOM); falls back to the ✕ button / first focusable | — | — |
| `label` | Accessible name (forwarded as the panel's aria-label): aria-labelledby wins when a visible title is present, label acts as the fallback; with `no-header` or an empty title it supplies the name (otherwise screen readers only announce "dialog") | `string` | — |
| `loading` | Body loading state: content hidden with a skeleton placeholder; OK/Cancel buttons disabled too | `boolean` | — |
| `no-close-btn` | Hide the ✕ close button in the title bar | `boolean` | — |
| `no-esc-close` | Disable closing with Esc | `boolean` | — |
| `no-focus-trap` | Disable the focus trap (Tab no longer cycles inside the drawer) | `boolean` | — |
| `no-footer` | Hide footer action buttons | `boolean` | — |
| `no-header` | Hide the whole header (also removes the aria-labelledby association) | `boolean` | — |
| `no-mask` | No-mask mode: no mask rendered; clicking outside still closes with mask cancel semantics | `boolean` | — |
| `no-mask-close` | Disable closing on mask click | `boolean` | — |
| `no-scroll-lock` | Do not lock body scroll while open | `boolean` | — |
| `ok-loading` | OK button loading state: spinner + disabled (aria-busy), blocking repeated triggers | `boolean` | — |
| `ok-text` | OK button text; falls back to locale `drawer.ok` | — | — |
| `placement` | Slide direction: left/right/top/bottom are physical (not flipped in RTL; horizontal sets width, vertical sets height); start/end are logical (start = inline-start: left in LTR, right in RTL; end = inline-end: right in LTR, left in RTL) | `string` | `right` |
| `portal` | Portal switch: defaults to `on` — without `append-to`, opening mounts the mask and panel into a dedicated portal host under `document.body` (or the active fullscreen container) with scoped styles, full slot bridging, and theme/layout context forwarding, then restores them to the component shadow after the close transition; `off` keeps them in the component shadow. An explicit `append-to` takes precedence; SSR and embedding inside another component's shadow (`getRootNode() !== document`) always stay in-place | `string` | `on` |
| `resizable` | Show the edge resize rail: drag to resize along the main axis (width/height per placement), arrow keys step ±8px, Home/End jump to min/max | `boolean` | — |
| `resize-max` | Resize upper bound (px, default 1000) | `string` | `1000` |
| `resize-min` | Resize lower bound (px, default 160) | `string` | `160` |
| `size` | Preset size or a concrete value: `small` (256px) / `medium` (378px) / `large` (736px) (`sm`/`md`/`lg` aliases equivalent), or write directly like `512px`, `40%` | — | — |
| `snap-points` | Snap points array (comma-separated; values ≤1 are viewport-height fractions, >1 are pixels, e.g. `0.35,0.6`): bottom/top drawers snap to the nearest point on release and start at the highest point; bottom + `snap-points` implies gestures | — | — |
| `swipeable` | Enable gestures: drag from the handle/title bar to close (past 35% of the panel size or a fast fling); implied by `snap-points` (bottom/top) | `boolean` | — |
| `title` | Title text (rendered into the visible title region; absorbed from the host on read so no native hover tooltip remains; pass an empty string to clear); use the "title" slot for rich content | `string` | — |
| `top-layer` | Native top-layer backend pilot (opt-in boolean): when set and supported, modals mount into the browser top layer via `<dialog>.showModal()` (`no-mask` non-modal mode uses the Popover API to enter the top layer without locking the background), and nested overlays automatically mount inside their owning top-layer host; unsupported environments fall back to the shared `div` portal | `boolean` | — |
| `visible` | Whether shown | `boolean` | — |
| `width` | Drawer width (px or percentage), takes precedence over `size` | — | — |
| `z-index` | Explicit z-index base: stacked on `--oas-z-index-base` (the panel sits 1 above the mask); defaults to the overlay tier `--oas-z-overlay`, incrementing with stack depth when nested | — | — |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `close` | `close(): void` | Programmatic close (imperative API handle / host-initiated): bypasses the before-close gate and starts the closing animation immediately |
| `applyZ` | `applyZ(): void` | z-index computation: an explicit z-index attribute overrides the default overlay tier; nesting adds a stack-depth offset |

#### Events

| Event | Description |
| --- | --- |
| `oas-after-close` | Close animation finished (canonical, aligned with the after-* family); no `detail`. Scroll unlock and focus restore happen after this |
| `oas-after-open` | Open animation finished (canonical, aligned with the after-* family); no `detail`; same as oas-opened |
| `oas-before-close` | Emitted before a close request (✕ / cancel / mask / Esc / OK / swipe), `cancelable`, `detail: { source }`; preventDefault blocks the close |
| `oas-cancel` | Dispatched on cancel-semantic closes (cancel button / mask / Esc), `detail: { source }` |
| `oas-close` | Close: cancel button / ✕ / mask click / Esc, `detail: { source }` |
| `oas-closed` | [Compat alias] Close animation finished, same as oas-after-close; will be removed later |
| `oas-ok` | Clicked "OK" |
| `oas-open` | Emitted when opening starts (after the scroll lock, before initial focus); no `detail` |
| `oas-opened` | [Compat alias] Open animation finished, same as oas-after-open; will be removed later |
| `oas-resize` | Emitted after drag-resize / arrow-key adjust / snap; `detail: { size }` (current main-axis size in px) |

#### Slots

| Name | Description |
| --- | --- |
| default | Drawer body content |
| `footer` | Footer action area |
| `header-actions` | Action area on the right of the title bar |
| `title` | Rich title content slot; overrides the title attribute text when present |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |

`role="dialog"` + `aria-modal="true"`; focus moves in on open (default ✕, overridable via `initial-focus`) and is restored on close.
