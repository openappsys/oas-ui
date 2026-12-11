---
description: "Mobile haptics (the haptics attribute, levels, global switch, reduced-motion and device gating) and viewport height units (vh / svh / dvh differences, the double-declaration fallback and the browser floor)."
---

# Mobile adaptation: haptics and viewport units

Two "feel" differences on mobile browsers deserve their own page: **can it vibrate** (the haptic channel exists on Android, not on iOS) and **how tall is the viewport really** (address bar and toolbar collapse make `vh` differ from the visible height). This page documents both conventions in OAS-UI.

## Haptics

Components use haptics only for **discrete settled events**: key presses, gesture settling, refresh triggering. Dragging never vibrates — continuous buzzing is noise rather than feedback and it masks states the user actually needs to notice.

The capability comes from the Vibration API (`navigator.vibrate`). It is available in Android Chrome / Firefox and absent on iOS Safari and desktop browsers, where everything **degrades silently**: no throw, no warning, no change to any interaction result. Information always stays in the visible UI and screen-reader copy; haptics is only a supplement.

### Levels

| Level | Pattern (ms; arrays alternate vibrate/pause) | Use |
| --- | --- | --- |
| `tap` | `10` | Light confirmation (the most restrained) |
| `success` | `[12, 60, 12]` | Operation completed (pull-to-refresh triggered) |
| `warning` | `[24, 80, 24]` | Needs attention |
| `error` | `[24, 60, 24, 60, 24]` | Failure / blocking |

Levels are distinguished by pulse count and pulse length; the Vibration API exposes no amplitude control.

### The `haptics` attribute

| Value | Meaning |
| --- | --- |
| `auto` (default) | Follows device gating: only coarse-pointer (touch) devices vibrate |
| `on` | Force: bypasses device gating (desktop debugging / attached touchscreens) while the **global switch and reduced-motion still apply** |
| `off` | Disabled: never vibrates |

Invalid values fall back to `auto`. Gate priority, highest first: **global switch → `prefers-reduced-motion: reduce` → device gate (bypassable with `on`)**. The global switch and reduced-motion express user / system intent, and no attribute may override them.

### Global switch

To turn haptics off site-wide (for example from a settings page), call once — components read the same module state:

```ts
import { setHapticsEnabled, isHapticsEnabled } from '@oas-ui/ui/shared/haptics'

setHapticsEnabled(false) // off everywhere
isHapticsEnabled() // false
```

### Wired components

| Component | Trigger | Level |
| --- | --- | --- |
| `oas-number-keyboard` | A key actually appends or deletes input (long-press repeat fires on the first delete only) | `tap` |
| `oas-swipe-cell` | A gesture settles and the open side actually changes (dragging and programmatic open/close do not fire) | `tap` |
| `oas-pull-refresh` | A pull passes the threshold and triggers a refresh | `success` |

To wire a custom component: call `haptic(level, { force })` from the discrete settled event and normalize the three-state attribute with `resolveHapticsMode()` + `hapticByMode()`; never call it from `pointermove`.

## Viewport height units: vh / svh / dvh

Mobile browsers reserve collapsible space for the address bar and bottom toolbar, so "viewport height" has three readings:

| Unit | Meaning | Use |
| --- | --- | --- |
| `vh` | Large viewport (the maximum when toolbars are collapsed) | The deterministic fallback for old engines; page skeletons with no mobile adaptation |
| `svh` | Small viewport (the visible height when toolbars are expanded) | First-screen content that must stay fully visible |
| `dvh` | Dynamic viewport (tracks toolbar collapse and expansion) | The **height cap** of bottom sheets, drawers and full-screen overlays |

Components use **double declarations** as progressive enhancement: write `vh` first and the same value with `dvh` on the next line. Old engines cannot parse `dvh`, ignore the second line and keep `vh`; new engines let the second line win. The order cannot be reversed — reversed, an old engine stops at an unparsable declaration and loses the cap entirely.

```css
.sheet {
  max-height: var(--oas-sheet-max-height, 85vh);
  max-height: var(--oas-sheet-max-height, 85dvh);
}
```

Custom property channels are unaffected: when the host sets `--oas-sheet-max-height: 600px`, both declarations resolve to the same value.

### Browser floor

`svh` / `dvh` / `lvh` reached Baseline in 2022: Chrome 108, Safari 15.4, Firefox 101. Older environments take the `vh` fallback, so a cap is never missing outright.

### Components already covered

`oas-bottom-sheet` (including the JS double write for the numeric `max-height` attribute), `oas-modal`, `oas-drawer`, `oas-share-sheet`, `oas-navigation-menu`, `oas-upload`, `oas-image`, `oas-coupon` and `oas-filter`. The source-level guard lives in `style-conventions.test.ts`: every `max-height` declaration containing `vh` must be followed by the same value with `dvh`.

### When JS is still required

`dvh` tracks the **browser toolbar**, not the software keyboard — `dvh` does not change when the keyboard opens. Keeping focused inputs visible and moving bottom bars out of the way still needs the `visualViewport` `resize` event (overlay collision bounds already use it; bottom-bar avoidance is a later capability).

## Two rules

- Haptics is an optional channel: restrained by default, bound only to settled events, and never the sole carrier of information.
- Viewport height caps always use double declarations: `vh` first as the deterministic old-engine fallback, `dvh` after it for dynamic tracking.
