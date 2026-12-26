---
description: "A switch button with role=\"switch\"."
---

# Switch

A switch button with `role="switch"`.

## Basic Usage

<DemoBlock title="Basic usage">
  <oas-switch aria-label="Basic usage example 1"></oas-switch>
  <oas-switch aria-label="Basic usage example 2" checked></oas-switch>
</DemoBlock>

## Disabled & Loading

<DemoBlock title="disabled / loading">
  <oas-switch aria-label="disabled / loading example 3" disabled checked></oas-switch>
  <oas-switch aria-label="disabled / loading example 4" loading checked></oas-switch>
</DemoBlock>

`loading` shows a loading animation and prevents toggling, for async submit scenarios.

## Label

The `label` attribute renders a text label next to the switch; clicking the label toggles it (native `label` association) and provides the accessible name for `role="switch"`. `label-position="start"` moves the label to the left (default `end`). Custom content can be placed in the default slot (takes precedence over the `label` attribute text).

<DemoBlock title="Label">
  <oas-space direction="vertical" size="small" style="width: 360px; background: var(--oas-color-bg-hover); padding: var(--oas-space-2)">
    <oas-switch label="Notifications"></oas-switch>
    <oas-switch label="Security updates only" label-position="start"></oas-switch>
    <oas-switch label="Slot label"><b>Custom content</b></oas-switch>
    <oas-switch label="Disabled" disabled checked></oas-switch>
  </oas-space>
</DemoBlock>

Hit-area note: the host shrinks to the actual control width (`width: fit-content`), so by default the visual width always matches the clickable area. When the host is explicitly stretched (e.g. `align-stretch` in a vertical `oas-space`, or `width: 100%`), **clicking anywhere on the row toggles it** — the iOS settings row semantics (the inner button and `label` areas still use their own channels, so no double toggling). Use `label` for a text hit target beside the switch. Without `label`, the host can set `aria-label` (mirrored onto the inner button as the accessible name). `aria-labelledby` pointing to in-page elements resolves the referenced elements across the shadow boundary and writes them into the inner button: engines supporting `ariaLabelledByElements` get live references, others fall back to a reference-text snapshot on the inner aria-label (idref does not cross the shadow boundary, so a bare mirror cannot be resolved); missing references fall back to the host aria-label channel, and the snapshot text is not auto-tracked on reference changes.

<DemoBlock title="Full-row click when stretched">
  <oas-switch id="switch-block" label="Full row (click the empty right side)" style="width: 100%"></oas-switch>
</DemoBlock>

`disabled` / `loading` states block the whole row just like the thumb.

## Switch Labels

`checked-text` / `unchecked-text` render labels on the switch: at medium/large/xl sizes they appear inside the track on the side opposite the thumb; at `size="xs"` / `size="small"` the labels move outside the switch.

<DemoBlock title="Switch labels">
  <oas-switch aria-label="Switch labels example 5" checked-text="On" unchecked-text="Off"></oas-switch>
  <oas-switch aria-label="Switch labels example 6" checked checked-text="Enabled" unchecked-text="Disabled"></oas-switch>
  <oas-switch aria-label="Switch labels example 7" size="xs" checked-text="On" unchecked-text="Off"></oas-switch>
  <oas-switch aria-label="Switch labels example 8" size="small" checked-text="On" unchecked-text="Off"></oas-switch>
</DemoBlock>

## Sizes

`size` supports five tiers: `xs` / `small` / `medium` (default) / `large` / `xl`; invalid values fall back to `medium` with a warning.

<DemoBlock title="Five sizes">
  <oas-switch aria-label="Five sizes example 9" size="xs" checked></oas-switch>
  <oas-switch aria-label="Five sizes example 10" size="small" checked></oas-switch>
  <oas-switch aria-label="Five sizes example 11" size="medium" checked></oas-switch>
  <oas-switch aria-label="Five sizes example 12" size="large" checked></oas-switch>
  <oas-switch aria-label="Five sizes example 13" size="xl" checked></oas-switch>
</DemoBlock>

## Custom Color

`color` overrides the primary color of the checked state (defaults to `--oas-color-primary`). Under the glass layer, a custom color pins `--oas-glass-switch-track-mix` to 100% so the original track color is preserved, and `pickOnColor` still derives the in-track on-color from that original color (it does not take the default 88% glass deepening).

<DemoBlock title="Custom color">
  <oas-switch aria-label="Custom color example 14" checked color="#16a34a"></oas-switch>
  <oas-switch aria-label="Custom color example 15" checked color="#dc2626" checked-text="Danger on" unchecked-text="Danger off"></oas-switch>
  <oas-switch id="sw-color-named" checked color="gold" aria-label="Named color gold"></oas-switch>
</DemoBlock>

## Thumb Icons

`checked-icon` / `unchecked-icon` render icons on the thumb (oas-icons names); the icon follows the on/off state — favorites, day/night mode and similar scenarios:

<DemoBlock title="Thumb icons">
  <oas-switch aria-label="Thumb icons example 16" checked-icon="star-filled" unchecked-icon="star"></oas-switch>
  <oas-switch aria-label="Thumb icons example 17" checked-icon="check" unchecked-icon="close" size="large"></oas-switch>
</DemoBlock>

## Value Mapping

`true-value` / `false-value` customize the switch value (strings); `detail.value` of `oas-change` returns the mapped value (`true` / `false` booleans when unset). Reading `el.value` also returns the current mapped value — useful for form submissions like `'YES'` / `'NO'`.

<DemoBlock title="true-value / false-value">
  <oas-space direction="vertical" size="small">
    <oas-switch id="switch-value" true-value="YES" false-value="NO" label="Form value mapping"></oas-switch>
    <oas-tag id="switch-value-info" type="info">value: "NO"</oas-tag>
  </oas-space>
</DemoBlock>

## Before Change

`el.beforeChange = (next) => boolean | Promise<boolean>` (JS property channel; attributes cannot carry functions): returning `false` or a rejected Promise cancels the toggle; while an async confirmation is in flight the component enters loading state (spinner + click blocked) to prevent duplicate triggers.

<DemoBlock title="before-change async confirm">
  <oas-space direction="vertical" size="small">
    <oas-switch id="switch-before" checked label="Two-factor auth"></oas-switch>
    <oas-tag id="switch-before-info" type="info">Turning off goes through an async confirm (~800ms)</oas-tag>
  </oas-space>
</DemoBlock>

## Validation Status

`status="success" | "warning" | "error"` tints the control (`error` also sets `aria-invalid`; a host-set `aria-invalid` gets the same error visuals):

<DemoBlock title="status">
  <oas-switch aria-label="status example 18" status="success" checked></oas-switch>
  <oas-switch aria-label="status example 19" status="warning"></oas-switch>
  <oas-switch aria-label="status example 20" status="error"></oas-switch>
</DemoBlock>

## Description

`description` renders a muted secondary line under the label explaining what the switch controls (same contract as the `oas-checkbox` / `oas-radio` description); rich content in `slot[name="description"]` wins over the attribute text:

<DemoBlock title="Description">
  <oas-space direction="vertical" size="small">
    <oas-switch label="Notifications" description="Receive product updates and news"></oas-switch>
    <oas-switch label="Auto update" checked description="Keep the system up to date"></oas-switch>
    <oas-switch label="Rich description">
      Custom label
      <span slot="description">Rich <b>HTML</b> descriptions supported</span>
    </oas-switch>
  </oas-space>
</DemoBlock>

## Card Variant (variant="card")

`variant="card"` upgrades the switch into a choice card: a bordered card wraps the thumb + label + description, **the whole card is clickable** (click anywhere on the card to toggle), and the selected state tints the border with the primary color over a faint background (same visual language as the `oas-checkbox` / `oas-radio` choice cards); `disabled` / `status` also apply to the card border. Ideal for settings-style per-item switch lists:

<DemoBlock title="Card variant">
  <oas-space direction="vertical" size="small" style="width: 360px">
    <oas-switch id="sw-card" variant="card" label="Cloud sync" description="Changes are saved to the cloud automatically"></oas-switch>
    <oas-switch variant="card" label="Sync on Wi-Fi only" description="Paused on mobile data" checked></oas-switch>
    <oas-switch variant="card" label="Disabled card" description="Cannot be toggled" disabled checked></oas-switch>
    <oas-switch variant="card" label="Validation failed" description="Complete security verification first" status="error"></oas-switch>
  </oas-space>
  <span id="sw-card-out" style="display: block; margin-top: var(--oas-space-2); color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## Custom Width

`--oas-switch-width` / `--oas-switch-height` / `--oas-switch-thumb-size` CSS variables override the track width / height / thumb size across size tiers:

<DemoBlock title="CSS variable sizing">
  <oas-switch aria-label="CSS variable sizing example 21" checked style="--oas-switch-width: 64px"></oas-switch>
  <oas-switch aria-label="CSS variable sizing example 22" checked size="large" style="--oas-switch-width: 80px; --oas-switch-height: 34px"></oas-switch>
  <oas-switch aria-label="CSS variable sizing example 23" checked style="--oas-switch-thumb-size: 14px"></oas-switch>
</DemoBlock>

## Events

`oas-change` (`detail: { checked, value }`), `oas-focus` / `oas-blur` (focus enters / leaves the component).

<DemoBlock title="Toggle events">
  <oas-space direction="vertical" size="small">
    <oas-switch id="switch-event" checked label="Events"></oas-switch>
    <span id="switch-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 120px"></span>
  </oas-space>
</DemoBlock>

Controlled usage: when the host owns the state, bind the `checked` attribute and write it back on `oas-change` (in Vue: `:checked="x"` + `@oas-change="x = $event.detail.checked"`).

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../../.vitepress/theme/when-defined'
onMounted(() => {
  // Value mapping demo: shows change detail.value
  const valueEl = document.getElementById('switch-value')
  const valueInfo = document.getElementById('switch-value-info')
  valueEl?.addEventListener('oas-change', (e) => {
    valueInfo.textContent = `value: ${JSON.stringify(e.detail.value)}`
  })

  // before-change demo: async confirm (turning on passes directly; turning off goes through
  // an 800ms confirm with in-flight loading preventing duplicate clicks)
  const beforeEl = document.getElementById('switch-before')
  const beforeInfo = document.getElementById('switch-before-info')
  if (beforeEl) {
    // Upgrade guard: beforeChange is a function-typed property; writing it before upgrade
    // creates an own property that shadows the setter
    whenTagDefined('oas-switch', () => {
      beforeEl.beforeChange = async (next) => {
        if (next) return true
        beforeInfo.textContent = 'Confirming…'
        await new Promise((r) => setTimeout(r, 800))
        beforeInfo.textContent = 'Confirmed, toggle applied'
        return true
      }
    })
  }

  // Events demo: change / focus / blur
  const el = document.getElementById('switch-event')
  const out = document.getElementById('switch-output')
  el?.addEventListener('oas-change', (e) => {
    out.textContent = `oas-change: checked=${e.detail.checked}, value=${JSON.stringify(e.detail.value)}`
  })
  el?.addEventListener('oas-focus', () => {
    out.textContent = 'oas-focus'
  })
  el?.addEventListener('oas-blur', () => {
    out.textContent = 'oas-blur'
  })

  // Card variant demo: real toggle + visible feedback
  const cardEl = document.getElementById('sw-card')
  const cardOut = document.getElementById('sw-card-out')
  const renderCard = () => {
    if (cardOut) cardOut.textContent = `Cloud sync: ${cardEl?.hasAttribute('checked') ? 'on' : 'off'}`
  }
  cardEl?.addEventListener('oas-change', renderCard)
  renderCard()
})
</script>

## required

<DemoBlock title="required (native validation chain)">
  <oas-switch aria-label="required (native validation chain) example 24" required name="notify"></oas-switch>
</DemoBlock>

`required` drives the native validation chain (form-associated): when unfilled, `checkValidity()` returns false (`valueMissing`) and native form submission is blocked; it recovers to `:valid` once filled.

## API

### oas-switch

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `aria-label` | Accessible name (host override channel; explicit value wins over label derivation) | — | — |
| `aria-labelledby` | Accessible name second channel: the host idref list is mirrored as-is to the inner button (removed state cleans up; when both aria-label and aria-labelledby are set, native accessible-name computation gives aria-labelledby precedence) | — | — |
| `checked` | Whether on | `boolean` | — |
| `checked-icon` | Checked-state thumb icon (oas-icon name) | `string` | — |
| `checked-text` | Label shown when on; inside the track at medium/large/xl, outside at xs/small | `string` | — |
| `color` | Custom primary color for the on state, overrides `--oas-color-primary` (CSS color value) | — | — |
| `description` | Secondary description text (muted line under the label; slot[name=description] rich content wins over the attribute text), same contract as checkbox/radio description | `string` | — |
| `disabled` | Disabled | `boolean` | — |
| `false-value` | Mapped value when unchecked | `string` | — |
| `label` | Label text (label channel; clicking the label toggles; same-named slot for rich content) | `string` | — |
| `label-position` | Label position: `end` (default, right) / `start` (left) | `string` | — |
| `loading` | Loading state, prevents toggling | `boolean` | — |
| `required` | Required marker (drives the native valueMissing validation chain: off counts as unfilled) | `boolean` | — |
| `size` | Size: `xs` / `small` / `medium` (default) / `large` / `xl`; invalid values fall back to `medium` with a warning; `sm`/`md`/`lg` are equivalent aliases | `string` | `medium` |
| `status` | Validation status: `error` / `warning` / `success`; error mirrors aria-invalid | `string` | — |
| `true-value` | Mapped value when checked (read via the value getter) | `string` | — |
| `unchecked-icon` | Unchecked-state thumb icon | `string` | — |
| `unchecked-text` | Label shown when off; inside the track at medium/large/xl, outside at xs/small | `string` | — |
| `variant` | Variant: `default` (plain thumb) / `card` (a bordered card wrapping the thumb + label + description; whole card clickable, selected state tints the border, aligned with the checkbox/radio choice card); invalid values silently fall back to default | `string` | — |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `focus` | `focus(options?: FocusOptions): void` | Label click focus delegation: forwards focus to the button inside the shadow root |

#### Events

| Event | Description |
| --- | --- |
| `oas-blur` | Fires on blur |
| `oas-change` | Toggle, `detail: { checked, value }` (value is the mapped value) |
| `oas-focus` | Fires on focus |

#### Slots

| Name | Description |
| --- | --- |
| default | Switch content (label / rich content) |
| `description` | Rich description content (takes precedence over the description attribute text) |

#### CSS Variables

| CSS Variable | Description | Default |
| --- | --- | --- |
| `--oas-glass-switch-track-mix` | Share of `--oas-color-primary` in the on-track background (provided by the glass layer; below 100% mixes in black for extra contrast; 100% without glass, in the solid fallback, or with a custom color) | `100%` |
| `--oas-switch-height` | — | `22px` |
| `--oas-switch-on-color` (derived) | Label text color inside the on-track (when `color` overrides the track background, the component injects a dark/light text color by WCAG contrast; falls back to `var(--oas-color-text-on-primary)`) | `var(--oas-color-text-on-primary)` |
| `--oas-switch-thumb-size` | — | `18px` |
| `--oas-switch-width` | — | `40px` |
