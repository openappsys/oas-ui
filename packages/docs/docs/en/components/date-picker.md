---
description: A date picker supporting ten types — date, daterange, month, monthrange, year, yearrange, datetime, datetimerange, week, and quarter — with keyboard operation and Intl.DateTimeFormat formatting.
---

# DatePicker

A date picker supporting ten types — date, daterange, month, monthrange, year, yearrange, datetime, datetimerange, week, and quarter — with keyboard operation and `Intl.DateTimeFormat` formatting. The trigger is an input: you can type a date or range directly (committed on blur or Enter; invalid input reverts).

## Basic Selection

<DemoBlock title="Basic usage (type=date)">
  <oas-date-picker value="2026-08-09" placeholder="Select a date"></oas-date-picker>
</DemoBlock>

Click the input to open the panel and click a date to select; or type `2026-08-15` / `2026/8/15` and press `Enter` (or blur) to commit.

## Date Range

<DemoBlock title="Date range (type=daterange)">
  <oas-date-picker type="daterange" value='["2026-08-05","2026-08-15"]'></oas-date-picker>
</DemoBlock>

A double-month grid: pick the start first, then the end; submits a JSON array `["start","end"]`. Hovering previews the range. Every endpoint pick emits `oas-calendar-change` <!-- markdownlint-disable-next-line MD051 --><!-- MD051 用 github-slugger（`&` → 双连字符）；VitePress 实际 id 为单连字符（已比对 dist HTML） -->
(see [Events](#controlled-events)). Range selection defaults to a **double-month grid** (left + right month linked); in the mobile form (narrow-screen drawer panel) the two month grids stack into a single column — desktop containers do not auto-collapse to single panel.

Ranges can also be typed directly: separate the endpoints with `separator` (default `~`), for example `2026-08-05 ~ 2026-08-15`. Use `2026-08 ~ 2026-10` for `monthrange`, `2024 ~ 2026` for `yearrange`, and optional times for `datetimerange` (date-only input fills the `default-time`). Reversed, out-of-range, or invalid input reverts without committing.

## Month & Month Range

<DemoBlock title="Month (type=month)">
  <oas-date-picker type="month" value="2026-08" placeholder="Select a month"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Month range (type=monthrange)">
  <oas-date-picker type="monthrange" value='["2026-01","2026-06"]'></oas-date-picker>
</DemoBlock>

monthrange value is a JSON array `["yyyy-MM","yyyy-MM"]`; two year panels for start/end month picking.

## Year & Year Range

<DemoBlock title="Year (type=year)">
  <oas-date-picker type="year" value="2026" placeholder="Select a year"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Year range (type=yearrange)">
  <oas-date-picker type="yearrange" value='["2024","2026"]'></oas-date-picker>
</DemoBlock>

The year panel flips in 12-year pages; value is `yyyy`, yearrange a JSON array `["yyyy","yyyy"]`.

## Week & Quarter

<DemoBlock title="Week (type=week, ISO value yyyy-Wnn)">
  <oas-date-picker type="week" value="2026-W32" placeholder="Select a week"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Quarter (type=quarter, value yyyy-Qn)">
  <oas-date-picker type="quarter" value="2026-Q3" placeholder="Select a quarter"></oas-date-picker>
</DemoBlock>

week selects the whole ISO week of the clicked day (full-row highlight with week numbers); quarter renders a four-cell quarter grid.

## Datetime & Datetime Range

<DemoBlock title="Datetime (type=datetime)">
  <oas-date-picker type="datetime" value="2026-08-09T09:30:00"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Datetime range (type=datetimerange)">
  <oas-date-picker type="datetimerange" value='["2026-08-10T09:00:00","2026-08-20T18:00:00"]'></oas-date-picker>
</DemoBlock>

datetime submits after picking date + time and clicking "OK"; datetimerange shows dual month grids plus start/end time columns and submits a JSON array `["yyyy-MM-ddTHH:mm:ss","yyyy-MM-ddTHH:mm:ss"]`.

## Range Separator

<DemoBlock title="separator: custom range separator">
  <oas-date-picker id="date-picker-separator" type="daterange" separator=" → " value='["2026-08-05","2026-08-15"]'></oas-date-picker>
  <oas-date-picker type="daterange" separator=" to " value='["2026-08-05","2026-08-15"]'></oas-date-picker>
</DemoBlock>

`separator` customizes the separator between the start/end values inside the trigger for range types (default `~`) and is also used to split typed ranges; the value contract is unchanged.

## Range Default Time

<DemoBlock title="default-time (datetimerange start/end default time)">
  <oas-date-picker id="date-picker-default-time" type="datetimerange" default-time='["00:00:00","23:59:59"]' default-value="2026-08-15" placeholder="Pick both dates, then confirm"></oas-date-picker>
  <oas-date-picker type="datetimerange" default-time='["09:00:00","18:00:00"]' default-value="2026-08-15" placeholder="Working hours 09:00-18:00"></oas-date-picker>
</DemoBlock>

`default-time` (`["start time","end time"]`, or a single `"HH:mm:ss"` applied to both ends) provides default times for the datetimerange start/end time columns: when the value is empty or an endpoint lacks a time part it is filled in automatically — `["00:00:00","23:59:59"]` is the common full-day convention, so picking both dates and clicking "OK" yields a whole-day range; shortcuts fill times the same way. Without the attribute the built-in convention is `00:00:00` / `23:59:59`; endpoints that already carry a time are followed, not overridden.

## Trigger Icon Slots

<DemoBlock title="prefix-icon / suffix-icon slots">
  <oas-date-picker id="date-picker-affix-icons" value="2026-08-09" style="margin-inline-end: var(--oas-space-4)">
    <oas-icon slot="prefix-icon" name="search"></oas-icon>
  </oas-date-picker>
  <oas-date-picker type="daterange" value='["2026-08-05","2026-08-15"]'>
    <oas-icon slot="suffix-icon" name="calendar"></oas-icon>
  </oas-date-picker>
</DemoBlock>

`slot="prefix-icon"` / `slot="suffix-icon"` distribute leading/trailing icons inside the trigger (decorative: clicks pass through to the trigger and open the panel). The trigger text makes room automatically; the `clearable` clear button shares the suffix zone — while it is visible the suffix icon yields (hidden) and restores after clearing.

## Disabled Range & Navigation Bounds

<DemoBlock title="min / max limits">
  <oas-date-picker min="2026-08-01" max="2026-08-31" placeholder="Only August is selectable"></oas-date-picker>
</DemoBlock>

Out-of-range dates are not selectable, and navigation buttons gray out at the `min`/`max` boundary.

## Shortcuts

<DemoBlock title="Shortcuts (property)">
  <oas-date-picker id="date-picker-shortcuts" value="2026-08-09"></oas-date-picker>
  <span id="date-picker-shortcuts-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

`shortcuts` (property, `{ label, value }` or `{ label, getValue() }`) applies on click, emits `oas-change`, and closes the panel. Built-in defaults exist for date / datetime / month / week / year and all range types (labels via locale).

<DemoBlock title="Sidebar shortcuts (shortcuts-position=left)">
  <oas-date-picker type="daterange" shortcuts-position="left" placeholder="Shortcuts in the left sidebar"></oas-date-picker>
</DemoBlock>

With many presets, use `shortcuts-position="left"` to move the shortcut bar to a vertical column on the panel's left side.

## Range Shortcuts & Selection

<DemoBlock title="ranges quick range presets (daterange, declarative JSON, sidebar)">
  <oas-date-picker id="date-picker-ranges" type="daterange" shortcuts-position="left" clearable
    ranges='[{"label":"Last 7 days","start":"2026-08-10","end":"2026-08-16"},{"label":"Early August","start":"2026-08-01","end":"2026-08-10"},{"label":"Whole month reversed","start":"2026-08-31","end":"2026-08-01"}]'></oas-date-picker>
  <span id="date-picker-ranges-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

`ranges` (JSON attribute `[{ label, start, end }]`, absent by default) provides **declarative quick range presets** for range types (`daterange` / `datetimerange` / `monthrange` / `yearrange`): buttons render into the shortcut bar (`shortcuts-position` picks the top row / left column), and clicking applies the whole range (writes `value` as a JSON array), emits `oas-change`, and closes the panel. Sanitization: invalid JSON / non-array ignores the whole attribute (existing presets remain); items missing `label` or with unparsable `start` / `end` are dropped one by one with a single devWarn; reversed endpoints are swapped automatically; lenient endpoint formats (e.g. `2026/8/5`) are accepted. Presets whose endpoints fall inside the `min` / `max` / `disabled-date` forbidden set render **grayed out and unclickable** (same rule as grid availability; built-in default presets are constrained too). When present, the attribute overrides the `shortcuts` property and built-ins; `label` is a plain string. After picking a preset you can still edit manually — presets keep no highlight state.

Range interaction details: the trigger is a single input with **atomic commit** — both endpoints are edited in one field (split by `separator`); a parse failure on either end reverts the whole input without corrupting the other. Typing a reversed range (`2026-09-12 ~ 2026-09-03`) is **auto-swapped** on commit; same-day boundaries (start = end) are valid; `oas-confirm` (datetimerange OK commit) carries `start` / `end` in `detail` alongside the `value` array; `clearable` clears the whole range at once.

## Timezone (timezone)

<DemoBlock title="timezone anchor: New York vs local">
  <oas-date-picker id="date-picker-timezone-ny" timezone="America/New_York" placeholder="New York: open to see Today" style="margin-inline-end: var(--oas-space-4)"></oas-date-picker>
  <oas-date-picker id="date-picker-timezone-local" placeholder="Local: open to see Today"></oas-date-picker>
  <span id="date-picker-timezone-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

`timezone` accepts an IANA zone name (e.g. `America/New_York`) or `UTC`; an omitted/invalid value falls back to the host local zone. It only changes what counts as "today" and the defaults derived from it — the "today" highlight, the built-in Today shortcut, and default-time derivation for `datetime` / `datetimerange` all read the wall clock of the configured zone; the `value` contract (`yyyy-MM-dd` / ISO wall-clock strings) is unchanged. Open the left panel to see the Today ring on New York's day and the right one on the local day; the reference line below shows both zones' current date.

## Disabled Dates

<DemoBlock title="Disable past dates (disabled-date)">
  <oas-date-picker id="date-picker-disabled-date" value="2026-08-09"></oas-date-picker>
</DemoBlock>

`disabledDate` (property, `(date: Date) => boolean`) grays out matching dates (clicks and keyboard skip them); stacks with `min`/`max`.

## Multiple

<DemoBlock title="Multiple selection">
  <oas-date-picker multiple value='["2026-08-09","2026-08-11"]'></oas-date-picker>
</DemoBlock>

With `multiple`, clicks accumulate/deselect while the panel stays open; value is a JSON array.

## Custom Format

<DemoBlock title="Custom format">
  <oas-date-picker value="2026-08-09" format="yyyy/MM/dd"></oas-date-picker>
  <oas-date-picker value="2026-08-09" format="MM月dd日 yyyy"></oas-date-picker>
</DemoBlock>

The format supports `yyyy`/`MM`/`dd`/`HH`/`mm`/`ss` tokens (week/quarter use their fixed value format).

## Panel Features

<DemoBlock title="Unlinked panels (unlink-panels)">
  <oas-date-picker type="daterange" unlink-panels value='["2026-08-05","2026-08-15"]'></oas-date-picker>
</DemoBlock>

Range panels navigate in lockstep by default; `unlink-panels` lets both months flip independently.

<DemoBlock title="Empty-value initial month (default-value)">
  <oas-date-picker default-value="2026-08-15" placeholder="Anchors to August 2026 when empty"></oas-date-picker>
</DemoBlock>

When the value is empty the panel opens on the current month; with `default-value` it anchors to the given date's month (recalling a birthday month, for example).

<DemoBlock title="Month/year caption dropdowns (caption-layout=dropdown, date-of-birth quick jumps)">
  <oas-date-picker caption-layout="dropdown" default-value="1990-06-15" placeholder="Select date of birth"></oas-date-picker>
</DemoBlock>

`caption-layout="dropdown"` replaces the day-panel caption with **month / year dropdowns** (date-of-birth style far-year navigation without paging month by month): the year dropdown covers "current year −100 … current year +10" by default (shrinks to the boundary years when `min` / `max` are set; whole months outside the range are disabled), and picking an option navigates the panel — **navigation only, the value is untouched**; dates are still committed by clicking a day, a shortcut preset, or typing. The month/year caption order follows the locale (year first for zh); it applies to `type=date` / `datetime` / `week`, while the other panel families (month/year/quarter/range grids are block pickers already) keep the caption button. Keyboard-accessible (native selects); focus stays on the dropdown after a jump for consecutive navigation.

<DemoBlock title="Week numbers & first day of week">
  <oas-date-picker value="2026-08-09" show-week-number first-day-of-week="0"></oas-date-picker>
</DemoBlock>

`show-week-number` adds an ISO week-number column (built-in for `type=week`); `first-day-of-week` (0-6, 0=Sunday) overrides the week start, which otherwise follows the locale.

## Cell Rendering

<DemoBlock title="Calendar marks (oas-cell-render / template[slot=cell])">
<oas-date-picker id="date-picker-cell-render" value="2026-08-09"></oas-date-picker>
</DemoBlock>

Same dual channel as `oas-calendar`: `template[slot="cell"]` clones into each day cell (`[data-cell-date]` binds the day number), and every rebuild emits `oas-cell-render` with `detail: { date, element }` (listeners must be idempotent).

## Form States

<DemoBlock title="Sizes">
  <oas-date-picker size="small" value="2026-08-09"></oas-date-picker>
  <oas-date-picker size="medium" value="2026-08-09"></oas-date-picker>
  <oas-date-picker size="large" value="2026-08-09"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Status & clearable">
  <oas-date-picker status="error" clearable value="2026-08-09" placeholder="error, clearable"></oas-date-picker>
  <oas-date-picker status="warning" value="2026-08-09" placeholder="warning"></oas-date-picker>
  <oas-date-picker status="success" value="2026-08-09" placeholder="success"></oas-date-picker>
</DemoBlock>

`status=error` also sets `aria-invalid`; `clearable` shows a clear button when a value exists (emits `oas-clear` + `oas-change` with an empty value).

<DemoBlock title="Readonly">
  <oas-date-picker readonly value="2026-08-09" placeholder="Readonly echo"></oas-date-picker>
</DemoBlock>

The panel can still be opened and browsed (keyboard navigation works), but no interaction commits.

## Controlled & Events

<DemoBlock title="Controlled + oas-change event">
  <oas-date-picker id="date-picker-event" value="2026-08-09"></oas-date-picker>
  <span id="date-picker-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

<button id="date-picker-set" type="button" style="margin-top: 12px">Set to 2026-08-20</button>

<DemoBlock title="Controlled open (open + oas-open-change)">
  <oas-date-picker id="date-picker-open" value="2026-08-09"></oas-date-picker>
  <button id="date-picker-open-toggle" type="button">Toggle open</button>
</DemoBlock>

With the `open` attribute present the picker is controlled: gestures only emit `oas-open-change`; the host decides by adding/removing the attribute. Host-written `open` attributes do not echo `oas-open-change` back (the host already knows — this avoids two-way binding loops).

<DemoBlock title="Range partial selection (oas-calendar-change)">
  <oas-date-picker id="date-picker-calendar-change" type="daterange" default-value="2026-08-01"></oas-date-picker>
  <span id="date-picker-calendar-change-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

Range types emit `oas-calendar-change` (`detail.value` is `[start, end|null]`) on every endpoint pick.

## Disabled

<DemoBlock title="Disabled">
  <oas-date-picker disabled value="2026-08-09"></oas-date-picker>
</DemoBlock>

## Floating Positioning (placement)

<DemoBlock title="Right-edge trigger (default bottom-start, auto flip)">
  <oas-date-picker style="margin-left: auto; display: block; width: fit-content" value="2026-08-09" placeholder="Right-edge single picker"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Right-edge wide panel (daterange, auto right-align flip)">
  <oas-date-picker type="daterange" style="margin-left: auto; display: block; width: fit-content" placeholder="Right-edge range"></oas-date-picker>
</DemoBlock>

<DemoBlock title="Right-edge wide panel (range right-aligns)">
  <oas-date-picker type="daterange" style="margin-left: auto; display: block; width: fit-content" value='["2026-08-05","2026-08-15"]'></oas-date-picker>
</DemoBlock>

<DemoBlock title="Explicit placement (top-end)">
  <oas-date-picker placement="top-end" value="2026-08-09" placeholder="placement=top-end"></oas-date-picker>
</DemoBlock>

`placement` supports 12 directions (`top/bottom/left/right` × `-start/-end`, default `bottom-start` — the panel's left edge aligns with the trigger's left edge) with auto right-align flipping near the viewport edge (`bottom-end`), upward flipping (`top-start`/`top-end`) when space below is insufficient, and viewport clamping.

## Picker vs Calendar

Use `oas-date-picker` (this component) for popover selection; use `oas-calendar` for always-visible inline panels (same family capabilities: `mode=year`, week numbers, cell rendering).

## Mobile form (bottom sheet)

On touch screens (coarse pointer) or narrow viewports (<768px), the panel is automatically hosted by an `oas-bottom-sheet` bottom sheet: rises from the viewport bottom + backdrop + drag handle swipe-down to close (backdrop click / Esc also close), with bottom safe-area inset; the desktop form keeps the original floating dropdown. Dual-month range panels shrink on narrow screens to avoid horizontal overflow; inside the sheet, day cells are lifted to a 44px touch target (`--oas-touch-target-min`) so they are easy to hit on touch screens.

## required

<DemoBlock title="required (native validation chain)">
  <oas-date-picker required name="day"></oas-date-picker>
</DemoBlock>

`required` drives the native validation chain (form-associated): when unfilled, `checkValidity()` returns false (`valueMissing`) and native form submission is blocked; it recovers to `:valid` once filled.

Programmatic read/write of the current value goes through the public `value` property: `el.value` reads the current value with `getFormValue()` semantics (single mode: the raw `value` attribute; `multiple`/range modes: an array of strings, same shape as the `oas-change` detail); `el.value = x` writes the controlled `value` attribute and immediately syncs the trigger (arrays for range/multiple are JSON-serialized automatically, empty values remove the attribute), and the open panel's selection re-anchors accordingly. No events are dispatched.

## API

### oas-date-picker

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `caption-layout` | Panel caption style: buttons (default, caption button toggles the month panel) / dropdown (month/year dropdowns for quick jumps, date-of-birth style far-year navigation; applies to day-grid single-value panels only — date/datetime/week; picking navigates without changing the value) | `string` | — |
| `clearable` | Clearable: shows a clear button when a value exists; emits `oas-clear` + `oas-change` (empty value) | `boolean` | — |
| `default-time` | Default start/end times for datetimerange (JSON array or single value); auto-filled when the value lacks a time part | `string` | — |
| `default-value` | Panel anchor month when the value is empty (the value takes precedence when present) | `string` | — |
| `disabled` | Disabled | `boolean` | — |
| `first-day-of-week` | Week-start override (0=Sunday … 6=Saturday); defaults to the locale | `string` | — |
| `format` | Display format tokens (`yyyy`/`MM`/`dd`/`HH`/`mm`/`ss`; week/quarter use their fixed value format) | `string` | — |
| `max` | Selectable range (ISO date); navigation buttons gray out at the boundary | `string` | — |
| `min` | Selectable range (ISO date); navigation buttons gray out at the boundary | `string` | — |
| `multiple` | Multiple selection (only `type=date`), value is a JSON array; the typing channel is read-only in this mode | `boolean` | — |
| `name` | Form field name (key for native FormData submission; range mode derives name-start / name-end entries; the browser skips submission when name is absent) | `string` | — |
| `open` | Controlled open: present = open, removed = closed; gestures only emit `oas-open-change` for the host to write back; in the mobile form (touch / viewport <768px) the open panel is hosted by an oas-bottom-sheet bottom sheet (swipe-down/backdrop/Esc to close); desktop keeps the floating dropdown | — | — |
| `placeholder` | Placeholder text | — | — |
| `placement` | Popup placement, 12 directions: `top`/`bottom`/`left`/`right` × `-start`/`-end` (default `bottom-start`); auto right-aligns near the viewport right edge, flips upward when space below is insufficient, and clamps into the viewport | `string` | `bottom-start` |
| `portal` | Date panel mounting: default `on` — the panel portals to a body-level host when opened (escapes containing-block capture by capture ancestors); `off` keeps it in place. CSS variables and theme are forwarded | `string` | `on` |
| `ranges` | Quick range presets (JSON [{ label, start, end }], absent by default; range types only): buttons render into the shortcut bar (shortcuts-position picks horizontal/left column); clicking applies the whole range, emits oas-change and closes. Invalid JSON ignores the whole attribute; items missing label or with unparsable start/end are dropped with a single devWarn; reversed endpoints swap automatically; presets whose endpoints hit min/max/disabled-date render grayed out (built-ins follow the same rule); when present, overrides the shortcuts property and built-ins | `string` | — |
| `readonly` | Readonly: the panel can be opened and browsed (cells keyboard-navigable), but no interaction commits | `boolean` | — |
| `required` | Required marker (drives the native valueMissing validation chain; not passed through to the inner control) | `boolean` | — |
| `separator` | Custom separator between start/end values in the trigger for range types; also splits typed ranges | `string` | — |
| `shortcuts-position` | Shortcut placement: `bottom` (default, horizontal on top) / `left` (vertical sidebar) | `string` | `bottom` |
| `show-week-number` | Show an ISO week-number column (built-in for `type=week`) | `boolean` | — |
| `size` | Size: `small` / `medium` / `large` (reads the nearest config-provider injection); `sm`/`md`/`lg` are equivalent aliases | `string` | `medium` |
| `status` | Validation status: `success` / `warning` / `error` (`error` also sets `aria-invalid`) | `string` | — |
| `timezone` | Timezone anchor: an IANA zone name (e.g. America/New_York) or UTC; omitted/invalid falls back to the host local zone. Today highlight, shortcuts and default-time derivation read this zone's wall clock; the value contract is unchanged | `string` | — |
| `type` | Type: `date` / `daterange` / `month` / `monthrange` / `year` / `yearrange` / `datetime` / `datetimerange` / `week` / `quarter` | `string` | `date` |
| `unlink-panels` | Range months flip independently (linked by default) | `boolean` | — |
| `value` | Current value: `yyyy-MM-dd` / `yyyy-MM` / `yyyy` / `yyyy-Wnn` / `yyyy-Qn` / `yyyy-MM-ddTHH:mm:ss` / JSON range array | `string \| string[] \| null` | — |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `disabledDate` | Disabled-date predicate (property function channel, `(date) => boolean`) | `((d: Date) => boolean) \| null` | — |
| `shortcuts` | Shortcut presets (property channel, `[{ label, value/getValue }]`) | `ShortcutItem[] \| null` | — |
| `value` | Current value: a date string for single; a string array for range / multiple | `string \| string[] \| null` | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-blur` | The component as a whole loses focus (internal moves do not fire) |
| `oas-calendar-change` | Emitted on every range endpoint pick, `detail: { value: [start, end\|null] }` |
| `oas-cell-render` | Emitted per day cell on rebuild, `detail: { date, element }` (listeners must be idempotent) |
| `oas-change` | Value change, `detail: { value }` (string array for ranges and multiple) |
| `oas-clear` | Clear, `detail: { value }` is the previous value |
| `oas-confirm` | Emitted when datetime/datetimerange submits via the confirm button (alongside `oas-change`); for datetimerange the detail carries start / end alongside the value array |
| `oas-focus` | The component as a whole gains focus |
| `oas-open-change` | Open state change, `detail: { open }`; host-written `open` attributes do not echo back (avoids two-way binding loops) |

#### Slots

| Name | Description |
| --- | --- |
| `cell` | Day-cell static template: `<template slot="cell">` content is cloned into each day cell; `[data-cell-date]` binds the day number (dual channel with `oas-cell-render`) |
| `prefix-icon` | Leading icon inside the trigger (decorative; clicks pass through) |
| `suffix-icon` | Trailing icon inside the trigger (yields while the clear button is visible) |

#### CSS Variables

| CSS Variable | Default |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |

#### Property (shortcut presets)

- `shortcuts`: shortcut presets

Keyboard: `Enter` / `↓` to open; arrows plus `Home`/`End`/`PageUp`/`PageDown` (`Shift` for years) to move; `Enter` to select; `Esc` to close.

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../../.vitepress/theme/when-defined'
onMounted(() => {
  const el = document.getElementById('date-picker-event')
  const out = document.getElementById('date-picker-output')
  const setBtn = document.getElementById('date-picker-set')
  el?.addEventListener('oas-change', (e) => {
    out.textContent = `oas-change: ${e.detail.value}`
  })
  setBtn?.addEventListener('click', () => el?.setAttribute('value', '2026-08-20'))

  const openEl = document.getElementById('date-picker-open')
  document.getElementById('date-picker-open-toggle')?.addEventListener('click', () => {
    if (openEl?.hasAttribute('open')) openEl.removeAttribute('open')
    else openEl?.setAttribute('open', '')
  })

  const cc = document.getElementById('date-picker-calendar-change')
  const ccOut = document.getElementById('date-picker-calendar-change-output')
  cc?.addEventListener('oas-calendar-change', (e) => {
    const [s, t] = e.detail.value
    ccOut.textContent = t ? `Range: ${s} ~ ${t}` : `Start picked: ${s}, pick the end`
  })

  const sc = document.getElementById('date-picker-shortcuts')
  const scOut = document.getElementById('date-picker-shortcuts-output')
  sc?.addEventListener('oas-change', (e) => {
    scOut.textContent = `oas-change: ${e.detail.value}`
  })
  whenTagDefined('oas-date-picker', () => {
    sc.shortcuts = [
      { label: 'Today', getValue: () => new Date() },
      {
        label: 'Tomorrow',
        getValue: () => {
          const d = new Date()
          d.setDate(d.getDate() + 1)
          return d
        },
      },
      { label: 'Fixed 2026-08-10', value: '2026-08-10' },
    ]
  })

  // ranges quick range presets (declarative JSON channel): echo the committed value
  const rg = document.getElementById('date-picker-ranges')
  const rgOut = document.getElementById('date-picker-ranges-output')
  rg?.addEventListener('oas-change', (e) => {
    const v = e.detail.value
    rgOut.textContent = Array.isArray(v) ? `oas-change: ${v[0]} ~ ${v[1]}` : `oas-change: ${v}`
  })
  rg?.addEventListener('oas-clear', () => {
    rgOut.textContent = 'Cleared'
  })

  const dd = document.getElementById('date-picker-disabled-date')
  // Upgrade guard: writing disabledDate before upgrade creates an own property that
  // shadows the setter (the disabling rule silently fails)
  whenTagDefined('oas-date-picker', () => {
    dd.disabledDate = (d) => {
      const t = new Date()
      t.setHours(0, 0, 0, 0)
      return d < t
    }
  })

  // Cell rendering: inject the template via JS (an inline <template slot="cell"> is swallowed by the
  // Vue compile pipeline, especially in dev). The template only provides the day-number skeleton;
  // dots are appended by the oas-cell-render listener for a few fixed days only (idempotent).
  const cr = document.getElementById('date-picker-cell-render')
  if (cr && !cr.querySelector('template[slot="cell"]')) {
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'cell')
    tpl.innerHTML = '<span data-cell-date></span>'
    cr.appendChild(tpl)
  }
  const marks = new Set(['2026-08-10', '2026-08-20', '2026-08-28'])
  cr?.addEventListener('oas-cell-render', (e) => {
    const cell = e.detail.element
    if (marks.has(cell.getAttribute('data-date')) && !cell.querySelector('.cell-dot')) {
      const dot = document.createElement('span')
      dot.className = 'cell-dot'
      dot.setAttribute('role', 'img')
      dot.setAttribute('aria-label', 'marked')
      cell.appendChild(dot)
    }
  })

  // Timezone reference line: current date per zone, computed the same way the panel's Today ring is
  const tzOut = document.getElementById('date-picker-timezone-output')
  if (tzOut) {
    const dateOf = (tz) => {
      const opts = { year: 'numeric', month: '2-digit', day: '2-digit' }
      if (tz) opts.timeZone = tz
      return new Intl.DateTimeFormat('en-CA', opts).format(new Date())
    }
    tzOut.textContent = `Today: New York ${dateOf('America/New_York')} / Local ${dateOf(null)}`
  }
})
</script>
