---
description: "Mobile haptics (the haptics attribute, levels, global switch, reduced-motion and device gating), viewport height units (vh / svh / dvh differences, the literal double declaration and the @supports gate as the two fallback forms, and the browser floor), and the Ⓜ legend for mobile-oriented components: the 10-component list, plus why dual-platform components such as cart / sku / submit-bar are not marked."
---

# Mobile adaptation: haptics and viewport units

Two "feel" differences on mobile browsers deserve their own page: **can it vibrate** (the haptic channel exists on Android, not on iOS) and **how tall is the viewport really** (address bar and toolbar collapse make `vh` differ from the visible height). This page documents both conventions in OAS-UI.

## Mobile-oriented components (Ⓜ)

The docs site marks **mobile-oriented components** with <span class="mobile-badge" title="Mobile-oriented component">Ⓜ</span>: they are designed around mobile / H5 interaction conventions and are recommended for mobile scenarios. They still render on desktop, but desktop alternatives usually fit better. See the legend on the component overview page and in the sidebar.

`Ⓜ` does **not** mean mobile-only. `safe-area` / `status-bar` depend on `env(safe-area-inset-*)` (desktop has no notch or gesture-area insets) and are practically mobile-host-only, while the other eight fully support mouse and physical keyboard on desktop — `pull-refresh` drags with a mouse, `swipe-cell` opens via drag or Tab focus, `picker` works with the scroll wheel and arrow keys, `number-keyboard` accepts physical-keyboard input. They carry `Ⓜ` because their primary form follows mobile interaction conventions with more idiomatic desktop alternatives (a refresh button, a sidebar, inline hover actions, Select/Cascader, Modal/Drawer, an anchored Popover), not because they are unusable on desktop.

| Component | One-line positioning |
| --- | --- |
| [SafeArea](/en/components/safe-area) | Reserves notch / home-indicator height from `env(safe-area-inset-*)` |
| [StatusBar (Mobile)](/en/components/status-bar) | Reserves the top status-bar height; the slot holds host-drawn status content |
| [PullRefresh](/en/components/pull-refresh) | Pull past the top of the list to reveal the indicator and trigger a refresh |
| [BottomNavigation](/en/components/bottom-navigation) | Mobile-app-style bottom navigation bar |
| [SwipeCell](/en/components/swipe-cell) | Swipe a list item sideways to reveal its action buttons |
| [NumberKeyboard](/en/components/number-keyboard) | Custom numeric / license-plate keyboard |
| [BottomSheet](/en/components/bottom-sheet) | Mobile bottom-sheet container |
| [Picker](/en/components/picker) | Mobile scroll-wheel column selector (independent / cascading) |
| [ShareSheet](/en/components/share-sheet) | Bottom share panel with a channel grid + cancel |
| [GoodsAction](/en/components/goods-action) | Product detail bottom bar (icon buttons + main buttons) |

`cart` / `sku` / `submit-bar` and `select` / `date-picker` / `sidebar` / `filter` are dual-platform / adaptive components (they switch form on narrow screens, or have mature forms on both ends) and are **not** marked with `Ⓜ`. `index-bar` is likewise unmarked: it is a sectioned list with a letter/section index rail (unified Pointer Events for mouse and touch + full keyboard navigation), equally at home in mobile contacts and desktop font lists (A–Z jump), filter/asset galleries, and long settings panels. `search-bar` is unmarked too: a search-bar combo (native search input + Enter/Esc + `hide-cancel` to hide the cancel button) whose empty-value history/hot-keyword and filled-value suggestion panels fit both mobile search pages and desktop commerce / content site headers.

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
import {
  isHapticsEnabled,
  setHapticsEnabled,
} from '@oas-ui/ui/shared/haptics'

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

Components use **two forms** of progressive enhancement (they fail at different stages and are not interchangeable):

**① Literals: adjacent double declarations.** Write `vh` first and the same value with `dvh` on the next line. Old engines discard the unparsable `dvh` declaration at parse time and keep `vh`; new engines let the second line win. The order cannot be reversed — reversed, an old engine stops at an unparsable declaration and loses the cap entirely.

```css
.sheet {
  max-height: 85vh;
  max-height: 85dvh;
}
```

**② Custom property channel: `@supports` gate.** `var()` substitution happens at computed-value time; when the substituted value is invalid the declaration becomes invalid at computed-value time and the property falls back to its initial value (`max-height: none`) — it does **not** fall back to the previous declaration. So the dvh branch must live in an `@supports (height: 100dvh)` block and the base rule keeps the vh value:

```css
.sheet {
  max-height: var(--oas-sheet-max-height, 85vh);
}

/* dvh supported: follow the dynamic viewport;
   other engines skip this block and keep the vh value above */
@supports (height: 100dvh) {
  .sheet {
    max-height: var(--oas-sheet-max-height, 85dvh);
  }
}
```

The `var()` form keeps the host override channel regardless of the dvh branch: once the host sets `--oas-sheet-max-height: 600px`, the base rule and the declaration inside `@supports` both resolve to the same value. Components using plain literals (drawer / coupon / filter / image / upload) have no variable channel — their cap is fixed inside the component.

### Browser floor

`svh` / `dvh` / `lvh` reached Baseline in 2022: Chrome 108, Safari 15.4, Firefox 101. Older environments get the `vh` fallback through the form above (adjacent literals, or an `@supports` block that never matches), so a cap is never missing outright.

### Components already covered

`oas-bottom-sheet` (including the JS double write for the numeric `max-height` attribute), `oas-modal`, `oas-drawer`, `oas-share-sheet`, `oas-navigation-menu`, `oas-upload`, `oas-image`, `oas-coupon`, `oas-filter` and `oas-layout` (viewport-locked height). The source-level guard lives in `style-conventions.test.ts`: **literals** require an adjacent same-value `dvh` declaration; **`var()` forms** require a same-property, same-variable `dvh` value inside an `@supports (height: 100dvh)` block, and the base vh declaration must not sit inside that block.

### When JS is still required

`dvh` tracks the **browser toolbar**, not the software keyboard — `dvh` does not change when the keyboard opens. The visible height the keyboard leaves behind can only be read from `visualViewport`, and OAS-UI funnels it into one module, `shared/soft-keyboard`, so components and host recipes share the same two-platform semantics:

| Primitive | Semantics |
| --- | --- |
| `getKeyboardInset(win?)` | Keyboard inset (px) = `innerHeight - visualViewport.height`. **iOS (offset type)**: the keyboard leaves the layout viewport untouched, so the inset is the keyboard height. **Android (resize type)**: the layout viewport shrinks with the keyboard and the inset is 0 — the layout already made room, and lifting content again would double the offset |
| `isSoftKeyboardVisible(win?, { minInset })` | An inset ≥ 120px (default) counts as a visible keyboard. Address-bar / toolbar collapse is about 60-100px and never triggers it; the threshold is configurable |
| `subscribeSoftKeyboard(onChange, win?)` | Subscribes to `visualViewport` `resize` + `scroll` (opening the keyboard also pushes the visual viewport, so `resize` alone misses paths); no callback when the inset is unchanged; one immediate callback with the current value on subscribe; returns a cleanup function, and a no-op cleanup when `visualViewport` is missing (SSR / desktop) |

Component-side default wiring: `oas-bottom-sheet` **follows the keyboard while open** — when the keyboard is visible the panel `max-height` tightens to `min(existing cap, visible height - 8px safe margin on both edges)` and restores on collapse; a text input inside the panel (slot content and inputs nested in custom elements included) is scrolled into the visible panel area via `scrollIntoView({ block: 'nearest' })` when focused. Use `keyboard-aware="off"` to opt out (on by default; invalid values fall back to on).

Moving bottom bars (`oas-submit-bar` and friends) are a **host recipe**: how the bar is pinned is the host layout's decision, so the component never moves it — the recipe adds one subscription (use `transform` rather than `margin` so document flow is untouched, and clear it when the keyboard collapses):

```ts
import { subscribeSoftKeyboard } from '@oas-ui/ui/shared/soft-keyboard'

const bar = document.querySelector<HTMLElement>('.checkout-bar')
if (bar) {
  // Lift the bottom bar onto the keyboard when it opens; reset on
  // collapse. The second argument is resolved against the 120px
  // threshold.
  const onKeyboard = (inset: number, visible: boolean): void => {
    bar.style.transform = visible ? `translateY(-${inset}px)` : ''
  }
  let release: (() => void) | null = subscribeSoftKeyboard(onKeyboard)
  // Detach on back/forward-cache entry or unload; the page is
  // reused when restored from that cache, but its subscriptions
  // are already gone, so `pageshow` re-attaches once (idempotent:
  // no double subscription while attached). `pagehide` alone
  // would leave the restored page without keyboard awareness.
  window.addEventListener('pagehide', () => {
    release?.()
    release = null
  })
  window.addEventListener('pageshow', () => {
    if (!release) release = subscribeSoftKeyboard(onKeyboard)
  })
}
```

Do not write your own `visualViewport` listener in mobile pages: whenever you need to know whether the keyboard is visible or how far it pushed content, go through this module — it owns the two-platform semantics, deduplication and cleanup.

## Gesture parameter layer (shared/gesture)

The shared parameters of mobile gestures live in one module, `shared/gesture`: direction lock, displacement session, velocity window and settle decision have a single implementation, while components keep their own policy (which side opens, how far it pulls, whether to close). This replaces the earlier situation where three components each inlined the same thresholds and velocity window, aligning parameters only through comments.

| Primitive | Semantics | Used by |
| --- | --- | --- |
| Pointer session | Seals the down → move → up/cancel lifecycle, filters multi-touch by `pointerId`; pointer-capture failures and duplicate releases are silent (bottom-sheet drags through document-level listeners and needs no pointer capture, the other two use it) | swipe-cell / pull-refresh / bottom-sheet |
| Direction lock | `pending` → `x` / `y` (8px threshold, a 45° diagonal goes to the vertical axis and native scroll), locked after the first decision | swipe-cell |
| Velocity sampler | Windowed velocity over the last N samples, `v = (last − first) / dt`; `dt` below 8ms (synthetic events arriving in the same tick) falls back to 0 | swipe-cell / bottom-sheet |
| Settle decision | A qualifying flick (0.5px/ms by default) snaps by velocity direction, otherwise the distance threshold decides | swipe-cell / bottom-sheet |

**When to use it**: any component that takes over pointer dragging (horizontal swipe, pull-down, drag-to-close) must go through `shared/gesture` instead of writing its own `pointerdown/move/up` session and velocity sampling. It only supplies parameters and decisions; **cancel semantics stay with the component** (pull-to-refresh and swipe-cell return to their pre-gesture stable state with no event on `pointercancel`, while the bottom sheet treats cancel like a release). Every gesture must have a visible alternative path: keyboard, button, or a programmatic attribute channel.

## Two rules

- Haptics is an optional channel: restrained by default, bound only to settled events, and never the sole carrier of information.
- Viewport height caps always carry a vh fallback: adjacent double declarations for literals (`vh` first), an `@supports (height: 100dvh)` gate for `var()` forms (the base rule keeps only vh).
