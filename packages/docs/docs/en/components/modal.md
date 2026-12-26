---
description: A modal dialog for interrupting flows that require user confirmation or input.
---

# Modal

A modal dialog for interrupting flows that require user confirmation or input.

## Basic usage

<DemoBlock title="Basic usage">
  <oas-button type="primary" onclick="document.querySelector('#modal-basic').setAttribute('visible','')">Open dialog</oas-button>
  <oas-modal id="modal-basic" title="Notice">
    <p>This is a basic dialog example.</p>
  </oas-modal>
</DemoBlock>

## Controlled visibility

`visible` is a controlled attribute: the host (button/JS) sets or removes it, and the component never restores it automatically; after closing, listen for `oas-ok` / `oas-cancel` and remove `visible`.

<DemoBlock title="Controlled visibility (visible)">
  <oas-space>
    <oas-button type="primary" onclick="document.querySelector('#modal-ctrl').setAttribute('visible','')">Open (set visible)</oas-button>
    <oas-button onclick="document.querySelector('#modal-ctrl').removeAttribute('visible')">Close (remove visible)</oas-button>
  </oas-space>
  <oas-modal id="modal-ctrl" title="Controlled visibility">
    <p>External buttons set / remove <code>visible</code> to control visibility without relying on the footer buttons.</p>
  </oas-modal>
</DemoBlock>

**Controlled / uncontrolled contract**: the component is uncontrolled + event-notification. On every user close path (mask / ✕ / Esc / cancel) it removes its own `visible` attribute and emits `oas-close` (source / action in `detail`), so the host `visible` attribute always reflects the real state and never goes stale. For declarative binding (host state drives `visible`), sync the state to closed inside an `oas-close` handler so it is not written back after closing; intercepting `oas-before-close` with `preventDefault()` keeps the dialog open with `visible` untouched.

## No footer buttons

<DemoBlock title="No footer buttons">
  <oas-button onclick="document.querySelector('#modal-nofooter').setAttribute('visible','')">Open dialog without footer buttons</oas-button>
  <oas-modal id="modal-nofooter" title="Instructions" no-footer>
    <p>The footer action area is hidden; close via ✕ / Esc / mask only.</p>
  </oas-modal>
</DemoBlock>

## Disable mask close

<DemoBlock title="Disable mask close">
  <oas-button onclick="document.querySelector('#modal-nomask').setAttribute('visible','')">Open dialog</oas-button>
  <oas-modal id="modal-nomask" title="Confirmation required" no-mask-close>
    <p>Clicking the mask won't close it; use the buttons or Esc.</p>
  </oas-modal>
</DemoBlock>

## Custom width

<DemoBlock title="Custom width">
  <oas-button onclick="document.querySelector('#modal-width').setAttribute('visible','')">Open dialog with custom width</oas-button>
  <oas-modal id="modal-width" title="Custom width" width="640px">
    <p>Specify the dialog width via <code>width</code>, supporting pixels or percentages (e.g. <code>50%</code>); defaults to 520px when unset.</p>
  </oas-modal>
</DemoBlock>

## Vertically centered

<DemoBlock title="Vertically centered">
  <oas-button onclick="document.querySelector('#modal-centered').setAttribute('visible','')">Open vertically centered dialog</oas-button>
  <oas-modal id="modal-centered" title="Vertically centered" centered>
    <p>By default the dialog is offset toward the top (100px from the top); adding <code>centered</code> centers it vertically.</p>
  </oas-modal>
</DemoBlock>

## Draggable

<DemoBlock title="Draggable">
  <oas-button onclick="document.querySelector('#modal-drag').setAttribute('visible','')">Open draggable dialog</oas-button>
  <oas-modal id="modal-drag" title="Drag by the title bar" draggable>
    <p>Drag the dialog by its title bar; Esc, mask close, and focus behavior stay unchanged.</p>
  </oas-modal>
</DemoBlock>

## Fullscreen dialog

`fullscreen` makes the dialog fill the viewport (no radius, no margin). Precedence: **fullscreen wins over `width` / `centered` / `draggable`** — `width` is ignored, `centered` has no layout effect, dragging is disabled; Esc / mask close, focus trap, and ARIA behavior stay the same.

<DemoBlock title="Fullscreen dialog">
  <oas-button type="primary" onclick="document.querySelector('#modal-fullscreen').setAttribute('visible','')">Open fullscreen dialog</oas-button>
  <oas-modal id="modal-fullscreen" title="Fullscreen dialog" fullscreen width="640px" centered draggable>
    <p>The fullscreen dialog fills the viewport without radius or margin. <code>width</code> / <code>centered</code> are ignored and dragging is disabled; Esc / mask close still work.</p>
  </oas-modal>
</DemoBlock>

## Maximizable

`maximizable` shows a maximize/restore button to the left of the ✕ in the header. Maximizing uses the **same semantics as `fullscreen`** (fills the viewport, no radius, `width` ignored, dragging disabled); clicking again restores the original size. Each toggle fires `oas-maximize` (`detail.maximized` carries the state). When the `fullscreen` attribute is explicitly set, the button is hidden (the host already forces fullscreen).

<DemoBlock title="Maximizable dialog">
  <oas-button type="primary" onclick="document.querySelector('#modal-max').setAttribute('visible','')">Open maximizable dialog</oas-button>
  <oas-modal id="modal-max" title="Maximizable" maximizable centered>
    <p>Click the maximize button in the header to fill the viewport, click again to restore. Each toggle fires <code>oas-maximize</code> (toast feedback at the top).</p>
  </oas-modal>
</DemoBlock>

## Imperative confirm

The imperative `confirm()` API is Promise-based and reuses `oas-modal` (returns `Promise<void>`; resolves on OK, rejects on cancel). Pass an async `onOk` callback for a **loading confirmation**: clicking OK puts the OK button into loading (spinner, no repeated triggers); on resolve the dialog closes and the outer promise resolves; on reject the loading clears and the dialog stays open for retry or cancel.

<DemoBlock title="Imperative confirm">
  <oas-space>
    <oas-button type="primary" onclick="openConfirmModal()">Async confirm</oas-button>
    <oas-button onclick="openConfirmLoading()">Loading confirm</oas-button>
  </oas-space>
</DemoBlock>

## Imperative modal API

The imperative `modal.confirm / info / success / warning / error` API returns a `{ close() }` handle and reuses `oas-modal` under the hood. Options: `title`, `content` (plain text, no HTML injection), `okText`, `cancelText`, `onOk`, `onCancel`. When `onOk` returns a Promise, clicking OK puts the OK button into loading (spinner, no repeated triggers); it closes on resolve, and on reject the loading clears and the dialog stays open for retry or cancel. The cancel button / ✕ / mask / Esc call `onCancel` and close; the `close()` handle closes programmatically without firing `onCancel`. Multiple instances stack independently; `destroyAllModal()` closes them all at once. Mounts to the nearest `oas-app` container (falls back to `body`).

<DemoBlock title="Basic confirm">
  <oas-space>
    <oas-button type="primary" onclick="openModalConfirm()">Basic confirm</oas-button>
    <oas-button type="danger" onclick="openModalConfirmDelete()">Custom labels</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="Semantic variants">
  <oas-space>
    <oas-button type="primary" onclick="window.modal.info({ title: 'Notice', content: 'This is an informational message.' })">Info</oas-button>
    <oas-button type="success" onclick="window.modal.success({ title: 'Success', content: 'Operation completed.' })">Success</oas-button>
    <oas-button type="warning" onclick="window.modal.warning({ title: 'Warning', content: 'Please be aware of the risk.' })">Warning</oas-button>
    <oas-button type="danger" onclick="window.modal.error({ title: 'Error', content: 'Operation failed, please retry.' })">Error</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="Async onOk loading">
  <oas-button type="primary" onclick="openModalLoading()">Async submit</oas-button>
</DemoBlock>

<DemoBlock title="Multiple instances & destroy all">
  <oas-space>
    <oas-button onclick="openModalMany()">Open three</oas-button>
    <oas-button onclick="destroyAllModal()">Destroy all</oas-button>
  </oas-space>
</DemoBlock>

## Declarative semantic variants

The attributes used internally by the imperative module — `type` / `ok-text` / `cancel-text` / `no-cancel` / `focus-ok` — are all public `oas-modal` attributes and can be used declaratively.

<DemoBlock title="Declarative semantic variants">
  <oas-space>
    <oas-button type="success" onclick="document.querySelector('#modal-semantic').setAttribute('visible','')">Open success dialog</oas-button>
    <oas-button onclick="document.querySelector('#modal-nocancel').setAttribute('visible','')">Open single-button dialog</oas-button>
  </oas-space>
  <oas-modal id="modal-semantic" type="success" title="Operation successful" ok-text="Got it" cancel-text="Close" focus-ok>
    <p><code>type</code> renders the semantic icon; <code>ok-text</code>/<code>cancel-text</code> customize button labels; <code>focus-ok</code> focuses the "OK" button on open.</p>
  </oas-modal>
  <oas-modal id="modal-nocancel" title="OK only" no-cancel>
    <p><code>no-cancel</code> hides the cancel button, leaving only "OK" in the footer.</p>
  </oas-modal>
</DemoBlock>

## Event feedback

<DemoBlock title="Event feedback">
  <oas-button onclick="document.querySelector('#modal-event').setAttribute('visible','')">Open and listen to events</oas-button>
  <oas-modal id="modal-event" title="Delete confirmation" onoas-ok="closeModal('modal-event'); message.success('Deleted')" onoas-cancel="closeModal('modal-event'); message.info('Cancelled')">
    <p>Click "OK" or "Cancel" and watch the message at the top-right.</p>
  </oas-modal>
</DemoBlock>

## Prompt input

The imperative `modal.prompt(options)` shows a dialog with an input control, auto-focusing the input on open, and resolves `{ value, action }` (`confirm` on OK; `cancel` for cancel / ✕ / mask / Esc). Supports `inputValue` / `placeholder` / `inputType` (text / password / number / textarea) / `inputPattern` (string regex validation, pattern runs before validator) / `validator` (`true` passes, `false` uses the default message, a `string` is the error message). **Failed validation keeps the dialog open** with the error shown; correcting the input clears the error so it can be submitted again. An async `onOk` puts the OK button into loading.

> **Prompt capability ships with the main entry**: the main entry `@oas-ui/ui/feedback/modal` already bundles the prompt capability (import registers it) — no explicit import needed. If you want a lean core without the prompt machinery (zero cost for confirm/alert-only consumers), import the pure-core entry `@oas-ui/ui/feedback/modal/core` instead — it omits the capability, so `modal.prompt` returns `null` and warns once in the dev console; explicitly import the capability sub-path there:
>
> ```ts
> import '@oas-ui/ui/feedback/modal/prompt'
> ```
>
> or switch back to the main entry. The full entry `@oas-ui/ui` and the CDN feedback family bundle include it too.

<DemoBlock title="Basic prompt">
  <oas-space>
    <oas-button type="primary" onclick="openPrompt()">Basic input</oas-button>
    <oas-button onclick="openPromptValidated()">Validation keeps open</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="Prompt advanced (textarea / password + pattern)">
  <oas-space>
    <oas-button onclick="openPromptTextarea()">Feedback (textarea)</oas-button>
    <oas-button onclick="openPromptPassword()">Set password (pattern)</oas-button>
  </oas-space>
</DemoBlock>

## Body scroll lock

Opening locks body scrolling (overflow hidden + scrollbar-width compensation to prevent layout shift); closing restores it. Multiple instances share a depth counter — the lock releases only when the last one closes. `no-scroll-lock` opts out.

<DemoBlock title="Body scroll lock">
  <oas-button type="primary" onclick="document.querySelector('#modal-scroll').setAttribute('visible','')">Open and lock scrolling</oas-button>
  <oas-modal id="modal-scroll" title="Scroll lock">
    <p>While open, page scrolling is locked and restored on close. Try scrolling the page with the dialog open — the content stays put.</p>
  </oas-modal>
</DemoBlock>

## Close interception (before-close)

Listen to the cancelable `oas-before-close` (`event.detail.source` identifies the source: ok / cancel / close-btn / mask / esc); calling `preventDefault()` blocks the close — useful for protecting unsaved data. For imperative dialogs, the OK path is governed by the `onOk` Promise (closes on resolve); cancel-type paths can still be intercepted.

<DemoBlock title="Close interception">
  <oas-button type="primary" onclick="document.querySelector('#modal-guard').setAttribute('visible','')">Open form dialog</oas-button>
  <oas-modal id="modal-guard" title="Edit profile" ok-text="Save">
    <p>Cancel / ✕ / mask / Esc are all intercepted with a warning; "Save" closes normally.</p>
    <oas-space direction="vertical" size="small" style="width: 100%">
      <oas-input placeholder="Nickname" value="John"></oas-input>
    </oas-space>
  </oas-modal>
</DemoBlock>

## Three close-entry switches

`no-esc-close` (disable Esc), `no-mask-close` (disable mask click), `no-close-btn` (hide ✕) — each close entry is independently configurable, handing control to the host.

<DemoBlock title="Close-entry switches">
  <oas-button onclick="document.querySelector('#modal-switch').setAttribute('visible','')">Open minimal dialog</oas-button>
  <oas-modal id="modal-switch" title="Button-only close" no-esc-close no-close-btn>
    <p>Esc and ✕ are disabled (mask click still works); the only close entry is the footer button.</p>
  </oas-modal>
</DemoBlock>

## Custom footer (footer slot)

When `slot="footer"` has content, the built-in OK/Cancel buttons are hidden automatically and the footer is fully owned by the slot.

<DemoBlock title="Footer slot">
  <oas-button type="primary" onclick="document.querySelector('#modal-footer').setAttribute('visible','')">Open custom footer</oas-button>
  <oas-modal id="modal-footer" title="Task details">
    <p>The footer is fully owned by the slot (built-in buttons auto-hide).</p>
    <span slot="footer">
      <oas-button onclick="closeModal('modal-footer'); message.info('Cancelled')">Cancel</oas-button>
      <oas-button type="primary" onclick="closeModal('modal-footer'); message.success('Submitted')">Submit task</oas-button>
    </span>
  </oas-modal>
</DemoBlock>

## Runtime update (handle.update)

`handle.update(partialOptions)` incrementally updates title / content / button labels at runtime without touching bound callbacks.

<DemoBlock title="handle.update()">
  <oas-button type="primary" onclick="openUpdate()">Open, update after 3s</oas-button>
</DemoBlock>

## Imperative alertdialog semantics

Imperative confirm / prompt dialogs use `role="alertdialog"` (screen readers announce immediately); declarative `<oas-modal>` stays `dialog` by default and can be overridden with the `role` attribute.

<DemoBlock title="alertdialog semantics">
  <oas-button onclick="document.querySelector('#modal-alert').setAttribute('visible','')">Open alertdialog</oas-button>
  <oas-modal id="modal-alert" title="Important action" role="alertdialog" type="warning">
    <p><code>role="alertdialog"</code>: screen readers interrupt current announcements; declarative defaults to dialog.</p>
  </oas-modal>
</DemoBlock>

## Mask styling & top positioning

The mask background uses the `--oas-modal-mask-bg` variable (falls back to the overlay token); `--oas-modal-mask-blur` enables optional backdrop blur. `position="top"` snaps the dialog to the top edge of the viewport (default is 100px from the top; `centered` centers it).

<DemoBlock title="Mask styling / position top">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-mask').setAttribute('visible','')">Custom mask</oas-button>
    <oas-button onclick="document.querySelector('#modal-top').setAttribute('visible','')">Top position</oas-button>
  </oas-space>
  <oas-modal id="modal-mask" title="Custom mask" style="--oas-modal-mask-bg: rgb(255 77 79 / 0.18); --oas-modal-mask-blur: 2px">
    <p>Mask background comes from <code>--oas-modal-mask-bg</code> (here: red 18% + 2px blur).</p>
  </oas-modal>
  <oas-modal id="modal-top" title="Top position" position="top">
    <p><code>position="top"</code> snaps the dialog to the top edge; the default is 100px from the top (`centered` centers it).</p>
  </oas-modal>
</DemoBlock>

## Layering (z-index)

`z-index` explicitly overrides the default modal tier (`--oas-z-modal`): the value stacks on top of `--oas-z-index-base` (the config-provider floating-layer base), with the dialog always 1 above its mask; unset means the default tier. Use it to precisely control stacking across multiple open instances.

<DemoBlock title="Layer override (z-index)">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-layer-base').setAttribute('visible','')">Open base dialog (default tier)</oas-button>
    <oas-button type="primary" onclick="document.querySelector('#modal-layer-top').setAttribute('visible','')">Stack a z-index=3000 dialog on top</oas-button>
  </oas-space>
  <oas-modal id="modal-layer-base" title="Base dialog (default tier)">
    <p>This dialog uses the default tier. Click the button above to stack a dialog with an explicit <code>z-index</code> and observe the layering.</p>
  </oas-modal>
  <oas-modal id="modal-layer-top" title="Top dialog" z-index="3000">
    <p><code>z-index="3000"</code>: mask and dialog are explicitly lifted (dialog still 1 above the mask), covering the base dialog; Esc closes the topmost first.</p>
  </oas-modal>
</DemoBlock>

## Close-source event

`oas-close` carries `detail.source` (ok / cancel / close-btn / mask / esc / programmatic) and `detail.action` (confirm / cancel / close); non-OK paths keep emitting `oas-cancel` for backwards compatibility.

<DemoBlock title="Close source">
  <oas-button onclick="document.querySelector('#modal-source').setAttribute('visible','')">Open and watch sources</oas-button>
  <oas-modal id="modal-source" title="Close source">
    <p>Close via OK / Cancel / ✕ / mask / Esc and watch the source message at the top-right.</p>
  </oas-modal>
</DemoBlock>

## Open/close animation

Opening / closing plays a **fade + scale** animation by default (transform/opacity only; disabled automatically under `prefers-reduced-motion`). `oas-open` fires when opening starts; `oas-after-open` / `oas-after-close` fire **after the animation ends** — imperative dialogs rely on that to unmount only after the animation. The `transition` attribute picks a preset: `zoom` (default, fade + scale) / `fade` (opacity only) / `none` (no transition, instant show/hide).

<DemoBlock title="Open/close animation + lifecycle events">
  <oas-button type="primary" onclick="document.querySelector('#modal-anim').setAttribute('visible','')">Open (watch animation & events)</oas-button>
  <oas-modal id="modal-anim" title="Open/close animation">
    <p>Default fade + scale animation; the messages show <code>oas-after-open</code> / <code>oas-after-close</code> (fired only after the animation ends).</p>
  </oas-modal>
</DemoBlock>

<DemoBlock title="transition presets (fade / none)">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-fade').setAttribute('visible','')">fade (opacity only)</oas-button>
    <oas-button onclick="document.querySelector('#modal-none').setAttribute('visible','')">none (instant)</oas-button>
  </oas-space>
  <oas-modal id="modal-fade" title="fade animation" transition="fade">
    <p><code>transition="fade"</code>: opacity-only transition without scaling.</p>
  </oas-modal>
  <oas-modal id="modal-none" title="No animation" transition="none">
    <p><code>transition="none"</code>: instant show / hide (for performance or fallback scenarios).</p>
  </oas-modal>
</DemoBlock>

## Click-position animation origin

At the instant of opening the pointer position is recorded and the dialog scales out from that point (`transform-origin` points at the click); keyboard / programmatic opens fall back to the center.

<DemoBlock title="Click-position animation origin">
  <oas-button type="primary" onclick="document.querySelector('#modal-origin').setAttribute('visible','')">Click here to open (animates from the button)</oas-button>
  <oas-modal id="modal-origin" title="Scales from the click">
    <p>The scale animation origin follows the most recent click: it expands from the button you clicked instead of the center.</p>
  </oas-modal>
</DemoBlock>

## Non-modal (no-mask)

`no-mask`: **no backdrop is rendered + the focus trap is disabled + focus is not stolen on open** (semantics aligned with the native `<dialog>.show()`, for notifications / canvas helpers and other non-blocking scenarios). Close channels stay (✕ / footer buttons / Esc; pair with `no-esc-close` to disable Esc).

<DemoBlock title="no-mask non-modal">
  <oas-button onclick="document.querySelector('#modal-nonmask').setAttribute('visible','')">Open non-modal dialog</oas-button>
  <oas-modal id="modal-nonmask" title="Non-modal notice" no-mask position="top">
    <p>No backdrop and no focus trap — the rest of the page stays interactive (try clicking page buttons while it is open).</p>
  </oas-modal>
</DemoBlock>

## Drag clamping (keep in viewport)

Draggable dialogs have their coordinates **clamped inside the viewport** (on by default): even large drags cannot push the dialog fully off-screen where it can't be recovered.

<DemoBlock title="Drag clamping">
  <oas-button type="primary" onclick="document.querySelector('#modal-clamp').setAttribute('visible','')">Open and drag</oas-button>
  <oas-modal id="modal-clamp" title="Drag clamping" draggable>
    <p>Drag by the title bar as far as you like: the dialog stays inside the viewport (right / bottom edges are clamped) and can always be found again.</p>
  </oas-modal>
</DemoBlock>

## Declarative trigger

`trigger="element-id"` binds any page element as the open trigger: clicking it calls `setAttribute('visible')` (pure sugar — it does not change the controlled model; closing still means the host removes `visible`).

<DemoBlock title="Declarative trigger">
  <oas-button id="modal-trigger-btn" type="success">Click me to open (trigger bound)</oas-button>
  <oas-modal id="modal-triggered" title="Opened by trigger" trigger="modal-trigger-btn">
    <p>This button has no onclick of its own — the <code>trigger</code> attribute of <code>oas-modal</code> binds the click-to-open automatically.</p>
  </oas-modal>
</DemoBlock>

## Size presets & fullscreen breakpoint

`size` presets: `sm` (400px) / `lg` (720px); an explicit `width` wins. `fullscreen-breakpoint="800"`: **the dialog goes fullscreen automatically when the viewport width drops below the threshold** (and restores when widened) — narrow-screen adaptation without JS.

<DemoBlock title="Size presets sm / lg">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-size-sm').setAttribute('visible','')">size=sm</oas-button>
    <oas-button onclick="document.querySelector('#modal-size-lg').setAttribute('visible','')">size=lg</oas-button>
  </oas-space>
  <oas-modal id="modal-size-sm" title="Small" size="sm">
    <p><code>size="sm"</code>: 400px wide.</p>
  </oas-modal>
  <oas-modal id="modal-size-lg" title="Large" size="lg">
    <p><code>size="lg"</code>: 720px wide.</p>
  </oas-modal>
</DemoBlock>

<DemoBlock title="fullscreen-breakpoint">
  <oas-button onclick="document.querySelector('#modal-bp').setAttribute('visible','')">Open (try narrowing the window below 800px)</oas-button>
  <oas-modal id="modal-bp" title="Auto fullscreen on narrow screens" fullscreen-breakpoint="800" width="640px">
    <p><code>fullscreen-breakpoint="800"</code>: below 800px viewport width the dialog fills the screen (no radius, width ignored); widening the viewport restores the regular dialog.</p>
  </oas-modal>
</DemoBlock>

## Enter-to-confirm (confirm-on-enter)

`confirm-on-enter` (explicit opt-in, off by default): pressing Enter triggers "OK" when the dialog contains **no text input controls** (ignored while loading; when focus is on a button, native activation wins to avoid double-triggering). Great for quick confirmation dialogs.

<DemoBlock title="confirm-on-enter">
  <oas-button type="primary" onclick="document.querySelector('#modal-enter').setAttribute('visible','')">Open (click the body first, then press Enter)</oas-button>
  <oas-modal id="modal-enter" title="Enter confirms" confirm-on-enter onoas-ok="closeModal('modal-enter'); message.success('Confirmed with Enter')">
    <p>Click the blank content area so focus leaves the buttons, then press <code>Enter</code> — same as clicking "OK". If the dialog contains an input, Enter is never hijacked.</p>
  </oas-modal>
</DemoBlock>

## Shake feedback when close is blocked

When `oas-before-close` is blocked with `preventDefault()` (unsaved-data protection, etc.), the dialog plays a short **horizontal shake** hinting "this path cannot close"; the class is removed after the animation so it can replay.

<DemoBlock title="Shake when close is blocked">
  <oas-button onclick="document.querySelector('#modal-shake').setAttribute('visible','')">Open and try to close</oas-button>
  <oas-modal id="modal-shake" title="Protected form">
    <p>This dialog blocks cancel-type closes: clicking Cancel / ✕ / Esc shakes the dialog to signal the block — it does not close.</p>
  </oas-modal>
</DemoBlock>

## Custom close icon (close-icon slot)

`slot="close-icon"` replaces the default ✕ with rich content (the `aria-label` semantics are kept).

<DemoBlock title="close-icon slot">
  <oas-button onclick="document.querySelector('#modal-closeicon').setAttribute('visible','')">Open with a custom close icon</oas-button>
  <oas-modal id="modal-closeicon" title="Custom close icon">
    <p>The close icon at the top-right is owned by the slot (a custom-styled glyph here).</p>
    <span slot="close-icon" style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--oas-color-danger); color: var(--oas-color-text-on-primary); font-size: 12px; line-height: 1;">✕</span>
  </oas-modal>
</DemoBlock>

## Options selection mode

`modal.options({ items, type })` shows an imperative dialog with an embedded option group and resolves `{ value, action }`. `type`: `radio` (single-select, `value` is a string) / `checkbox` (multi-select, array) / `toggle` (switch group, array); supports `disabled` items, async `onOk` loading, and `close()` / `update()` handles (same shape as prompt).

<DemoBlock title="options radio / checkbox / toggle">
  <oas-space>
    <oas-button type="primary" onclick="openOptionsRadio()">Radio</oas-button>
    <oas-button onclick="openOptionsCheckbox()">Checkbox</oas-button>
    <oas-button type="success" onclick="openOptionsToggle()">Toggle</oas-button>
  </oas-space>
</DemoBlock>

## Rendering strategy

`destroy-on-close` clears the content nodes on close (refill before the next open). `portal` defaults to `on`: without `append-to`, opening mounts the mask and dialog into a dedicated portal host under `document.body` (or the active fullscreen container when the component is inside a browser fullscreen subtree), escaping ancestor containing blocks and clipping from `transform` / `overflow: hidden`; once the close transition finishes, the host is removed and slotted nodes are restored in their original document order. An explicit `append-to` takes precedence over `portal` and mounts the dialog into the specified container; `portal="off"` falls back to the component shadow (SSR and embedding inside another component's shadow always stay in-place).

In portal mode the panel lives in the `.oas-portal-modal` host's shadow: prefer CSS variables for customization (forwarded automatically and following light/dark theme switches); for document-level `::part` selectors use host-class selectors such as `.oas-portal-modal::part(dialog)` (`oas-modal::part(dialog)` still works in `portal="off"` in-place mode).

> **Native top-layer pilot (opt-in)**: with `top-layer` set, modals mount into the browser top layer via `<dialog>.showModal()` (`no-mask` non-modal mode uses the Popover API without locking the background), and nested overlays mount inside that `<dialog>`; unsupported environments fall back to the shared `div` portal.

<DemoBlock title="destroy-on-close / explicit append-to">
  <oas-space>
    <oas-button onclick="fillModalDestroy(); document.querySelector('#modal-destroy').setAttribute('visible','')">destroy-on-close</oas-button>
    <oas-button onclick="document.querySelector('#modal-portal').setAttribute('visible','')">Explicit append-to</oas-button>
  </oas-space>
  <oas-modal id="modal-destroy" title="Re-render" destroy-on-close>
    <p>Content is cleared on close; the button refills it before the next open.</p>
  </oas-modal>
  <oas-modal id="modal-portal" title="Explicitly mounted to body" append-to="body">
    <p>Without append-to, opening already mounts into a body-level portal by default; an explicit append-to targets any container.</p>
  </oas-modal>
</DemoBlock>

## Interactive background (inert-background="off")

`inert-background` defaults to `on` — while open, `inert` is applied to background sibling subtrees along the modal ancestor chain, blocking screen-reader virtual cursors, find-in-page (Ctrl+F), and voice control from reaching the background; `off` leaves the background untouched, suitable for non-interruptive auxiliary panels (the mask remains; combine with `no-mask` to click the background directly).

<DemoBlock title="Interactive background (inert-background=off)">
  <oas-space size="small">
    <oas-button type="primary" onclick="document.querySelector('#modal-inert-off').setAttribute('visible','')">Open auxiliary panel</oas-button>
    <input id="modal-inert-bg-input" placeholder="Background input" aria-label="Background input" style="padding: 6px 12px; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg); color: var(--oas-color-text-primary)">
  </oas-space>
  <oas-modal id="modal-inert-off" title="Non-interruptive panel" inert-background="off">
    <p>With <code>inert-background="off"</code>, the background has no <code>inert</code>, so screen readers and find-in-page can reach it; click the button below to focus the background input (default <code>on</code> blocks background focus).</p>
    <oas-space size="small">
      <oas-button size="small" onclick="document.getElementById('modal-inert-bg-input').focus(); document.getElementById('modal-inert-off-status').textContent = document.activeElement.id === 'modal-inert-bg-input' ? 'Background input focused (not shielded)' : 'Background focus blocked'">Try focusing background input</oas-button>
      <oas-tag id="modal-inert-off-status" type="info">Not tried yet</oas-tag>
    </oas-space>
  </oas-modal>
</DemoBlock>

## Focus trap & scroll lock switches

`initial-focus` specifies which element receives focus on open (a CSS selector; the panel is searched first, then light DOM; falls back to the default focus when nothing matches); `no-focus-trap` turns off the Tab focus trap (for scenarios where the host manages focus itself); `no-scroll-lock` turns off the body scroll lock (the page keeps scrolling).

<DemoBlock title="initial-focus / no-focus-trap / no-scroll-lock">
  <oas-button type="primary" onclick="document.querySelector('#modal-focus').setAttribute('visible','')">Focus input on open</oas-button>
  <oas-modal id="modal-focus" title="New task" initial-focus="#modal-task-name" no-focus-trap no-scroll-lock>
    <oas-input id="modal-task-name" placeholder="Task name"></oas-input>
    <p>On open, focus lands directly on the input (<code>initial-focus</code>); no Tab trapping, no page scroll lock.</p>
  </oas-modal>
</DemoBlock>

## Media region (media slot)

`slot="media"` provides a media region at the top of the body (icon / illustration / thumbnail); it is rendered **only when it has content** — when empty, the region is not rendered and leaves no gap.

<DemoBlock title="media slot">
  <oas-button type="primary" onclick="document.querySelector('#modal-media').setAttribute('visible','')">Open dialog with media</oas-button>
  <oas-modal id="modal-media" title="Media example">
    <svg slot="media" width="64" height="64" viewBox="0 0 24 24" aria-hidden="true" style="color: var(--oas-color-primary)"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 14.5-4-4 1.4-1.4 2.6 2.6 5.6-5.6L18 9.5 11 16.5Z" fill="currentColor"/></svg>
    <p>The top media region comes from <code>slot="media"</code>; when no content is provided the region is not rendered and leaves no gap.</p>
  </oas-modal>
</DemoBlock>

## Sticky footer (sticky-footer)

`sticky-footer` makes the body scroll within `--oas-modal-body-max-height` (default `60vh`) while the footer stays pinned to the dialog bottom instead of scrolling away (exempt under fullscreen). **Off by default** — the layout is identical to before when not set; override the variable on the host to adjust the body scroll height.

<DemoBlock title="sticky-footer">
  <oas-button type="primary" onclick="document.querySelector('#modal-sticky').setAttribute('visible','')">Open long-content dialog</oas-button>
  <oas-modal id="modal-sticky" title="Terms of service" sticky-footer>
    <div style="height: 90vh; display: flex; align-items: center; justify-content: center; color: var(--oas-color-text-secondary)">
      <p>Long content (this block is 90vh tall): the body scrolls within the limited height while the footer stays pinned and visible.</p>
    </div>
  </oas-modal>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message, confirm, modal, destroyAllModal } = await import('@oas-ui/ui')
  window.message = message
  window.modal = modal
  window.destroyAllModal = destroyAllModal
  window.closeModal = (id) => document.getElementById(id).removeAttribute('visible')
  window.openConfirmModal = () =>
    confirm({ title: 'Confirm action', content: 'Simulated async flow: resolve on OK, reject on cancel.' })
      .then(() => message.success('Confirmed'))
      .catch(() => message.info('Cancelled'))
  window.openConfirmLoading = () =>
    confirm({
      title: 'Confirm submit',
      content: 'Simulated async submit: the OK button enters loading after click and closes automatically after 1.5s.',
      onOk: () => new Promise((resolve) => setTimeout(resolve, 1500)),
    })
      .then(() => message.success('Submitted'))
      .catch(() => message.info('Cancelled'))
  window.openModalConfirm = () =>
    modal.confirm({
      title: 'Confirm action',
      content: 'This action cannot be undone. Continue?',
      onOk: () => message.success('Confirmed'),
      onCancel: () => message.info('Cancelled'),
    })
  window.openModalConfirmDelete = () =>
    modal.confirm({
      title: 'Delete file',
      content: 'This cannot be undone',
      okText: 'Delete',
      cancelText: 'Keep',
      onOk: () => message.success('Deleted'),
    })
  window.openModalLoading = () =>
    modal.success({
      title: 'Submit order',
      content: 'Clicking OK enters loading and closes automatically after 1.5s.',
      onOk: () =>
        new Promise((resolve) =>
          setTimeout(() => {
            message.success('Submitted')
            resolve()
          }, 1500),
        ),
    })
  window.openModalMany = () => {
    modal.confirm({ title: 'Confirm 1', content: 'First confirm dialog' })
    modal.confirm({ title: 'Confirm 2', content: 'Second confirm dialog' })
    modal.success({ title: 'Confirm 3', content: 'Third confirm dialog' })
  }

  // —— Phase-1 demos: prompt / update / event feedback ——
  window.openPrompt = () => {
    modal
      .prompt({
        title: 'Project name',
        inputValue: 'oas-ui',
        placeholder: 'Project name',
        validator: (v) => v.trim() !== '' || 'Must not be empty',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success(`Input: ${r.value}`)
        else message.info('Cancelled')
      })
  }
  window.openPromptValidated = () => {
    modal
      .prompt({
        title: 'Set nickname',
        placeholder: 'At least 4 characters',
        validator: (v) => v.length >= 4 || 'Nickname must be at least 4 characters',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success(`Nickname: ${r.value}`)
      })
  }
  window.openPromptTextarea = () => {
    modal
      .prompt({
        title: 'Feedback',
        inputType: 'textarea',
        placeholder: 'Describe your suggestion…',
        validator: (v) => v.trim().length >= 10 || 'At least 10 characters',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success('Feedback submitted')
      })
  }
  window.openPromptPassword = () => {
    modal
      .prompt({
        title: 'Set password',
        inputType: 'password',
        placeholder: '8-16 chars, letters and digits only',
        inputPattern: '^(?=.*[A-Za-z])(?=.*\\d)(?:[A-Za-z\\d]{8,16})$',
        inputErrorMessage: '8-16 chars, letters and digits only, with both kinds present',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success('Password set')
      })
  }
  window.openUpdate = () => {
    const handle = modal.confirm({
      title: 'Processing…',
      content: 'Title and copy update automatically after 3 seconds.',
      onOk: () => message.success('Done'),
    })
    setTimeout(() => {
      handle.update({
        title: 'Processing complete',
        content: 'State updated — click "Done" to finish.',
        okText: 'Done',
      })
    }, 3000)
  }
  window.fillModalDestroy = () => {
    const el = document.getElementById('modal-destroy')
    if (el.children.length === 0) {
      el.innerHTML = '<p>Refilled content (from fillModalDestroy).</p>'
    }
  }

  // Close interception: OK passes through, other sources are blocked with a warning
  const guard = document.getElementById('modal-guard')
  guard.addEventListener('oas-before-close', (e) => {
    if (e.detail.source === 'ok') return
    e.preventDefault()
    message.warning('You have unsaved changes — save before closing')
  })

  // Close source: report source + action at the top-right
  const sourceModal = document.getElementById('modal-source')
  sourceModal.addEventListener('oas-close', (e) => {
    const { source, action } = e.detail
    message.info(`Close source: ${source} (action=${action})`)
  })

  // —— Phase-2 demos: animation events / shake blocking / options ——
  const animModal = document.getElementById('modal-anim')
  animModal.addEventListener('oas-after-open', () => message.success('Opened (oas-after-open: animation done)'))
  animModal.addEventListener('oas-after-close', () => message.info('Closed (oas-after-close: animation done)'))

  // Shake: block cancel-type closes (the shake feedback plays automatically)
  const shakeModal = document.getElementById('modal-shake')
  shakeModal.addEventListener('oas-before-close', (e) => {
    if (e.detail.source === 'ok') return
    e.preventDefault()
    message.warning('Unsaved changes: this path cannot close')
  })

  // Maximizable: oas-maximize event feedback (detail.maximized carries the state)
  document.getElementById('modal-max')?.addEventListener('oas-maximize', (e) => {
    message.info(e.detail.maximized ? 'Maximized (same as fullscreen)' : 'Restored')
  })

  window.openOptionsRadio = () => {
    modal
      .options({
        title: 'Pick a priority',
        type: 'radio',
        items: [
          { label: 'Low (whenever)', value: 'low' },
          { label: 'Medium (within 24h)', value: 'medium', checked: true },
          { label: 'High (immediately)', value: 'high' },
          { label: 'Urgent (disabled)', value: 'urgent', disabled: true },
        ],
        onOk: (v) => message.success(`Priority: ${v}`),
      })
      .then((r) => {
        if (r.action === 'cancel') message.info('Cancelled')
      })
  }
  window.openOptionsCheckbox = () => {
    modal
      .options({
        title: 'Notification channels',
        type: 'checkbox',
        items: [
          { label: 'In-app', value: 'inbox', checked: true },
          { label: 'Email', value: 'mail' },
          { label: 'SMS', value: 'sms' },
        ],
        onOk: (v) => message.success(`Chosen: ${(Array.isArray(v) ? v.join(', ') : v) || 'none'}`),
      })
      .then((r) => {
        if (r.action === 'cancel') message.info('Cancelled')
      })
  }
  window.openOptionsToggle = () => {
    modal
      .options({
        title: 'Do-not-disturb windows',
        type: 'toggle',
        items: [
          { label: 'Nightly (22:00-08:00)', value: 'night' },
          { label: 'Weekends', value: 'weekend', checked: true },
        ],
        onOk: (v) => message.success(`On: ${(Array.isArray(v) ? v.join(', ') : v) || 'none'}`),
      })
      .then((r) => {
        if (r.action === 'cancel') message.info('Cancelled')
      })
  }
})
</script>

## API

### oas-modal

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `append-to` | Explicit portal mount point: moves the mask and dialog into an isolated shadow inside the target container (`body` or CSS selector, styles stay scoped), taking precedence over `portal`; moved back to the component shadow when the selector matches nothing | — | — |
| `cancel-text` | Cancel button label; defaults to locale `modal.cancel` | — | — |
| `centered` | Vertically center the dialog | `boolean` | — |
| `confirm-on-enter` | When explicitly enabled, Enter triggers OK (topmost modal only; effective only when the dialog has no text input controls and focus is not on a button/link or other native interactive control, preventing double triggers; off by default) | `boolean` | — |
| `destroy-on-close` | Clear the host children after the close animation finishes (re-rendered on next open) | `boolean` | — |
| `draggable` | Drag the dialog via its header | `boolean` | — |
| `focus-ok` | Move focus to the "OK" button on open (default: the "Cancel" button) | `boolean` | — |
| `fullscreen` | Display fullscreen: the dialog fills the viewport without radius or margin (takes precedence over width / centered / draggable) | `boolean` | — |
| `fullscreen-breakpoint` | Automatically go fullscreen when the viewport width drops below this threshold (px), recomputed on resize while open; unioned with the explicit `fullscreen` attribute | — | — |
| `inert-background` | Background inert shielding for modals: defaults to `on` — while open (without `no-mask`), applies `inert` to background sibling subtrees along the modal's ancestor chain (crossing Shadow DOM boundaries, blocking screen-reader virtual cursors / find-in-page from reaching the background; only the topmost nested modal path is exempt; original host `inert` is restored on close/disconnect); `off` leaves the background untouched | `string` | `on` |
| `initial-focus` | Focus the element matching this selector on open (dialog first, then host light DOM); falls back to `focus-ok` / the Cancel button / OK / ✕ | — | — |
| `loading` | Put the OK button into loading state (disabled + spinner), blocking repeated confirms | `boolean` | — |
| `maximizable` | Show a maximize/restore button in the header: maximizing uses the same semantics as fullscreen; hidden when fullscreen is explicitly set | `boolean` | — |
| `no-cancel` | Hide the cancel button (the footer keeps only "OK"; built into semantic variants) | `boolean` | — |
| `no-close-btn` | Hide the ✕ close button in the title bar | `boolean` | — |
| `no-esc-close` | Disable closing with Esc (Esc is only handled by the topmost visible modal) | `boolean` | — |
| `no-focus-trap` | Disable the focus trap (Tab no longer cycles inside the dialog) | `boolean` | — |
| `no-footer` | Hide footer action buttons | `boolean` | — |
| `no-mask` | Maskless non-modal: no backdrop rendered, focus trap off, no focus steal on open (like HTML dialog.show(); the rest of the page stays interactive) | `boolean` | — |
| `no-mask-close` | Disable closing on mask click | `boolean` | — |
| `no-scroll-lock` | Do not lock body scroll while open (the default lock compensates for scrollbar width to prevent layout shift) | `boolean` | — |
| `ok-text` | OK button label; defaults to locale `modal.ok` | — | — |
| `portal` | Portal switch: defaults to `on` — without `append-to`, opening mounts the mask and dialog into a dedicated portal host under `document.body` (or the active fullscreen container) with scoped styles, full slot bridging, and theme/layout context forwarding, then restores them to the component shadow after the close transition; `off` keeps them in the component shadow. An explicit `append-to` takes precedence; SSR and embedding inside another component's shadow (`getRootNode() !== document`) always stay in-place | `string` | `on` |
| `position` | Vertical positioning: `top` pins the dialog to the viewport top edge; default sits 100px from the top; when set together with `centered`, the `top` rule wins (later in the cascade) | — | — |
| `role` | Dialog ARIA role (default `dialog`; set `alertdialog` for semantic confirmation scenarios) | `string` | `dialog` |
| `size` | Size preset: `sm` (400px) / `lg` (720px), with `small`/`large` equivalent to `sm`/`lg` respectively; an explicit `width` wins; invalid values fall back to the theme default 520px | — | — |
| `sticky-footer` | Sticky footer: the body scrolls within `--oas-modal-body-max-height` (default 60vh) while the footer stays pinned to the dialog bottom instead of scrolling away; exempt under fullscreen (data-fullscreen). Off by default — layout is unchanged when not set (non-breaking) | — | — |
| `title` | Title text (rendered into the visible title region; absorbed from the host on read so no native hover tooltip remains; pass an empty string to clear); use the "title" slot for rich content | `string` | — |
| `top-layer` | Native top-layer backend pilot (opt-in boolean): when set and supported, modals mount into the browser top layer via `<dialog>.showModal()` (`no-mask` non-modal mode uses the Popover API to enter the top layer without locking the background), and nested overlays automatically mount inside their owning top-layer host; unsupported environments fall back to the shared `div` portal | `boolean` | — |
| `transition` | Open/close animation preset: `zoom` (default, fade + scale, scale origin follows the click position before opening) / `fade` (opacity only) / `none` (no transition, instant) | — | — |
| `trigger` | Declarative trigger element id: clicking the element sets `visible` to open the modal (does not touch the controlled model); silently retries on later updates when the element is missing | — | — |
| `type` | Semantic variant: `info`/`success`/`warning`/`error`, renders the matching semantic icon above the content | `ModalVariant` | — |
| `visible` | Whether shown | `boolean` | — |
| `width` | Dialog width (px or percentage) | — | — |
| `z-index` | Explicit z-index base stacked on `--oas-z-index-base` (dialog sits 1 above the mask; defaults to the `--oas-z-modal` tier) | — | — |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `getModalCapability` | `getModalCapability(name: string): T \| null` | Get an injected capability controller by name (the imperative delegation point; returns null when the capability is not imported) |
| `close` | `close(source: ModalCloseSource): void` | Close request (confirm/cancel/✕/scrim/Esc/programmatic): intercepted by the cancelable oas-before-close |
| `applyZ` | `applyZ(): void` | z-index computation: an explicit z-index attribute overrides the default modal tier (--oas-z-modal) |

#### Events

| Event | Description |
| --- | --- |
| `oas-after-close` | Close animation finished (canonical, aligned with the after-* family); no `detail`. destroy-on-close content clearing happens after this |
| `oas-after-open` | Open animation finished (canonical, aligned with the after-* family); no `detail`; same as oas-opened |
| `oas-before-close` | Emitted before a close request (OK / cancel / ✕ / mask / Esc), `cancelable`, `detail: { source }`; preventDefault blocks the close and shakes the dialog as feedback (programmatic close bypasses the interception) |
| `oas-cancel` | Cancel: cancel button / ✕ / mask click / Esc |
| `oas-close` | Emitted when closing starts; `detail: { source, action }` (source: `ok`/`cancel`/`close-btn`/`mask`/`esc`/`programmatic`; action: `confirm`/`cancel`/`close`) |
| `oas-closed` | [Compat alias] Close animation finished, same as oas-after-close; will be removed later |
| `oas-maximize` | Fired on maximize/restore toggle, `detail: { maximized }` |
| `oas-ok` | Clicked "OK" |
| `oas-open` | Emitted when opening starts (after the scroll lock and focus move); no `detail` |
| `oas-opened` | [Compat alias] Open animation finished, same as oas-after-open; will be removed later |

#### Slots

| Name | Description |
| --- | --- |
| default | Dialog body content |
| `close-icon` | Custom close icon (replaces the default ✕) |
| `description` | Description text (shown below the title) |
| `footer` | Footer action area |
| `media` | Media region slot (icon / illustration / thumbnail); centered at the top of the body, rendered only when it has content (no placeholder when empty) |
| `title` | Rich title content slot; overrides the title attribute text when present |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-modal-body-max-height` | `60vh` |
| `--oas-modal-mask-bg` (derived) | `var(--oas-color-overlay)` |
| `--oas-modal-mask-blur` | `0px` |
| `--oas-modal-max-height` | `90vh` |
| `--oas-modal-origin-x` | `center` |
| `--oas-modal-origin-y` | `center` |

#### Anti-patterns & boundaries

- Turning non-blocking notices (saved, lightweight info) into a modal: it interrupts the flow, steals focus, and locks background scrolling; use message-style feedback for lightweight notices and reserve modals for confirmations or blocking decisions.
- Putting a controlled `virtual` + `open` overlay (such as a virtual tooltip) inside a modal and expecting Esc to close the overlay first: in `virtual` mode `open` is entirely host-owned, the component neither closes it on Esc nor swallows Esc, so the key closes the modal directly; hosts should maintain `open` themselves and close it on mask/outside click or their own shortcut.
- Switching or removing nested modals via `remove()` or a home-made mask instead of the `visible` close path: the focus-return guard, background inert restore, and Esc stack never run; close by removing `visible` or through the component close path—the component returns focus to the element that opened it, and the guard keeps focus on the top modal when another visible modal remains.
- Omitting both `title` and the `title` slot: the dialog's `aria-labelledby` points at an empty title area and screen readers announce only "dialog"; provide a concise title or `title` slot, and use `role="alertdialog"` for confirmation prompts.

#### Accessibility states & contrast

| Target | Criterion | Requirement | States |
| --- | --- | --- | --- |
| Title / body / description text | WCAG 2.1 1.4.3 | 4.5:1 | Rest |
| Footer action button text | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Pointer down |
| Close / maximize icons and focus ring | WCAG 2.1 1.4.11 | 3:1 | Rest / Hover / Focus-visible |
| Focus trapping and returning focus to the trigger on close (focus order) | WCAG 2.1 2.4.3 | — | Open / Focus-visible |

## Notes

- Options: `{ title?, content?, okText?, cancelText?, onOk?, onCancel? }`. `content` is plain text; when `onOk` returns a Promise the OK button enters loading (closes on resolve, stays open on reject for retry or cancel).
- Returns a `{ close() }` handle: closes the current instance programmatically without firing `onOk` / `onCancel`.
- Mounts to the nearest `oas-app` container (falls back to `body`); multiple instances stack; imperative instances unmount only after the close animation ends (`oas-after-close`).

`role="dialog"` + `aria-modal="true"`; focus moves to the "Cancel" button on open (to the "OK" button with `focus-ok`) and is restored on close.
