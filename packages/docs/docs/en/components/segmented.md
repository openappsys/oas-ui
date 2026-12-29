---
description: "A single-select linear segmented control for light filtering / view switching, role=\"radiogroup\", with per-item disabling. The selection indicator slides between items."
---

# Segmented

A single-select linear segmented control for light filtering / view switching, `role="radiogroup"`, with per-item disabling. The selection indicator slides between items.

## Basic usage

<DemoBlock title="Basic usage">
  <oas-segmented options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
</DemoBlock>

## Default selection

<DemoBlock title="Controlled value">
  <oas-segmented value="week" options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
</DemoBlock>

## Disabled items

<DemoBlock title="Disabled options">
  <oas-segmented options='[{"label":"Enabled","value":"on"},{"label":"Disabled","value":"off","disabled":true},{"label":"Read-only","value":"ro","disabled":true}]'></oas-segmented>
</DemoBlock>

The host-level `disabled` attribute disables the whole segmented control (explicitly set, or inherited through the config-provider global disable injection): every item greys out, selection changes and arrow keys stop responding, and no `oas-change` is dispatched:

<DemoBlock title="Whole-group disabled (disabled, toggleable)">
  <oas-space direction="vertical" size="small">
    <oas-segmented id="seg-host-disabled" disabled value="week" options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
    <oas-space size="small">
      <oas-button id="seg-host-disabled-toggle" size="small">Re-enable</oas-button>
      <span id="seg-host-disabled-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">Whole group disabled: every item is greyed out; selection changes and arrow keys do not respond</span>
    </oas-space>
  </oas-space>
</DemoBlock>

## Sizes

`size` supports `small` / `medium` (default) / `large`, aligned with the input control size system (also follows the config-provider size injection):

<DemoBlock title="Sizes">
  <oas-space direction="vertical" size="small">
    <oas-segmented size="small" options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
    <oas-segmented options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
    <oas-segmented size="large" options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
  </oas-space>
</DemoBlock>

## Block

`block` stretches to the parent width with evenly divided items:

<DemoBlock title="block">
  <oas-segmented block options='[{"label":"Chart","value":"chart"},{"label":"List","value":"list"},{"label":"Board","value":"board"}]'></oas-segmented>
</DemoBlock>

## Icon options

An option's `icon` field (oas-icons name) renders before the text; omitting `label` gives the icon-only form, where the icon name is converted to readable text as the `aria-label` fallback:

<DemoBlock title="Icon options">
  <oas-segmented options='[{"label":"List","value":"list","icon":"menu"},{"label":"Group","value":"group","icon":"organization"},{"label":"Tree","value":"tree","icon":"tree"}]'></oas-segmented>
</DemoBlock>

<DemoBlock title="Icon only">
  <oas-segmented options='[{"label":"","value":"star","icon":"star"},{"label":"","value":"filled","icon":"star-filled"},{"label":"","value":"like","icon":"heart"}]'></oas-segmented>
</DemoBlock>

## Vertical

`direction="vertical"` stacks items vertically (side toolbars and similar); keyboard navigation switches to `↑` / `↓` accordingly:

<DemoBlock title="Vertical">
  <oas-segmented direction="vertical" options='[{"label":"List","value":"list","icon":"menu"},{"label":"Group","value":"group","icon":"organization"},{"label":"Tree","value":"tree","icon":"tree"}]'></oas-segmented>
</DemoBlock>

## Read-only

`readonly` keeps the control focusable but the value cannot change (distinct form semantics from `disabled`):

<DemoBlock title="readonly">
  <oas-segmented readonly value="week" options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'></oas-segmented>
</DemoBlock>

## Custom option rendering

`template[slot="option"]` is cloned into each option (the element with `data-option-label` binds the option text, aligned with the select option slot convention):

<DemoBlock title="option slot">
  <oas-segmented options='[{"label":"Day","value":"day"},{"label":"Week","value":"week"},{"label":"Month","value":"month"}]'>
    <template slot="option">
      <span style="display: inline-flex; align-items: center; gap: var(--oas-space-1)">
        <oas-icon name="arrow-right" size="12"></oas-icon>
        <b data-option-label></b>
      </span>
    </template>
  </oas-segmented>
</DemoBlock>

## Keyboard & accessibility

Built on a hidden native radio group (`input[type="radio"]` grouped by name): `Tab` focuses the current selection, `←` / `→` (vertical: `↑` / `↓`) cycle through items skipping disabled ones, `Home` / `End` jump to the first / last item; focus (roving tabindex) follows the selection. Setting `name` names the inner radio group (an internal group name is generated when unset, so instances never interfere) — the component is not form-associated, so the radios in its shadow are not collected/submitted by an outer form; `name` is used only for intra-group exclusivity and keyboard semantics.

## Switch event

<DemoBlock title="oas-change event">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-segmented id="segmented-demo" options='[{"label":"Chart","value":"chart"},{"label":"List","value":"list"},{"label":"Board","value":"board"}]'></oas-segmented>
    <oas-tag type="primary" id="segmented-info">Currently selected: chart</oas-tag>
  </oas-space>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  const seg = document.getElementById('segmented-demo')
  const info = document.getElementById('segmented-info')
  seg?.addEventListener('oas-change', (e) => {
    const { value } = e.detail
    info.textContent = `Currently selected: ${value}`
  })

  // Whole-group disabled toggle: writing / removing the disabled attribute takes effect
  // immediately (same channel as the config-provider global disable injection)
  const hostDisabled = document.getElementById('seg-host-disabled')
  const hostDisabledToggle = document.getElementById('seg-host-disabled-toggle')
  const hostDisabledOut = document.getElementById('seg-host-disabled-out')
  const renderHostDisabled = () => {
    if (!hostDisabled || !hostDisabledOut || !hostDisabledToggle) return
    if (hostDisabled.hasAttribute('disabled')) {
      hostDisabledOut.textContent = 'Whole group disabled: every item is greyed out; selection changes and arrow keys do not respond'
      hostDisabledToggle.textContent = 'Re-enable'
    } else {
      hostDisabledOut.textContent = 'Re-enabled: click an item — oas-change dispatches as usual'
      hostDisabledToggle.textContent = 'Disable again'
    }
  }
  hostDisabledToggle?.addEventListener('click', () => {
    if (!hostDisabled) return
    if (hostDisabled.hasAttribute('disabled')) hostDisabled.removeAttribute('disabled')
    else hostDisabled.setAttribute('disabled', '')
    renderHostDisabled()
  })
})
</script>

## API

### oas-segmented

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `aria-label` | Accessible name of the radio group (forwarded to the inner `role="radiogroup"` container; unset by default) | — | — |
| `aria-labelledby` | Accessible name second channel: the host idref list is forwarded as-is to the inner `role="radiogroup"` container (removed state cleans up; when both aria-label and aria-labelledby are set, native accessible-name computation gives aria-labelledby precedence) | — | — |
| `block` | Fill the parent width (options share equally) | — | — |
| `direction` | Orientation: `horizontal` (default) / `vertical` (mirrors aria-orientation and axis keys) | `string` | `horizontal` |
| `disabled` | Disables the whole segmented control (explicitly, or inherited from the config-provider global disabled injection) | `boolean` | — |
| `name` | Inner native radio group name (auto-generated unique name when unset, so instances do not clash); used only for intra-group exclusivity and keyboard semantics — the component is not form-associated, so the radios in its shadow are not collected/submitted by an outer form | `string` | — |
| `options` | `[{ label, value, disabled? }]` JSON string | `string` | `[]` |
| `readonly` | Read-only: focusable but selection immutable (radiogroup aria-readonly) | `boolean` | — |
| `size` | Size preset `small` / `medium` (default) / `large`; `sm`/`md`/`lg` are equivalent aliases | `string` | `medium` |
| `value` | Selected value (defaults to the first option; controlled) | `string` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `value` | Current value: the selected option value string | `string` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-change` | Switched, `detail: { value }` |

#### Slots

| Name | Description |
| --- | --- |
| `option` | Custom option template: provide with `<template slot="option">` (cloned into each option label; `[data-option-label]` nodes bind the option text) |

The container is `role="radiogroup"`; each item is backed by a native `<input type="radio">` (the label itself has no `role` / `aria-checked`; checked state and accessible name come from the inner native radio, while the `aria-disabled` state attribute is kept). The host can name the whole group via `aria-label` (forwarded to the radiogroup) or reference in-page elements with `aria-labelledby` (the referenced elements are resolved across the shadow boundary and written into the group container: engines supporting `ariaLabelledByElements` get live references, others fall back to a reference-text snapshot on the group aria-label — idref does not cross the shadow boundary, so a bare mirror cannot be resolved; missing references fall back to the host aria-label channel, and the snapshot text is not auto-tracked on reference changes).
