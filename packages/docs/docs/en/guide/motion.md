---
description: "OAS-UI's motion language: the semantics and usage of the four transition/easing tokens, reduced-motion conventions, and how host-authored animation matches component timing."
---

# Motion

All motion is carried by CSS transitions — the library ships no animation framework or timeline API. To make pages and custom elements move "in rhythm" with components, reuse the same tokens; there is no runtime to add.

> This page is the **topic guide** (semantics and usage). For the full token **index and values**, see [Design Tokens](/en/guide/tokens).

## Design principles

- **A small set of constants is the language**: two durations (120 / 180ms) and two curves (enter / transition) — differences in rhythm come from semantics, not ad-hoc values.
- **Transitions cover state changes only**: hover / focus-visible / expand-collapse / selected / loading use `transition`; no decorative choreography (staggering, cascades, breathing loops) — the interface stays still when nobody interacts.
- **Interruptible**: CSS transitions are used throughout (naturally interruptible and tied to interaction state), never queued playback.
- **Transform and opacity first**: animate `transform` / `opacity` / colors, not layout-triggering properties such as `width` / `height` / `top`.
- **Respect system preferences**: durations collapse under `prefers-reduced-motion: reduce` (see below).

## The four tokens

| token / value                                  | meaning and typical use                                     |
| ---------------------------------------------- | ----------------------------------------------------------- |
| `--oas-transition-fast`<br>`120ms`             | pointer feedback: hover color, press, small icon shifts     |
| `--oas-transition-base`<br>`180ms`             | state change: expand/collapse, panel slide-in, theme color  |
| `--oas-ease-out`<br>`cubic-bezier(.2,0,.2,1)`  | enter: elements appearing (fast start, soft landing)        |
| `--oas-ease-in-out`<br>`cubic-bezier(.4,0,.2,1)` | transition: round trips between two stable states         |

Usage rules:

- Pair duration with easing: `transition: background-color var(--oas-transition-fast) var(--oas-ease-out)`.
- **Never transition `all`** — declare properties explicitly (`color` / `background-color` / `border-color` / `box-shadow` / `transform` / `opacity`) so layout properties are not animated by accident.
- Continuous animation inside components appears only where the semantics are themselves continuous (`oas-spin`, `oas-skeleton`, `oas-loading-bar`, `oas-marquee`, `oas-barrage`, `oas-number-animation`, etc.), and all of it is bound by reduced-motion rules.

## Reduced motion

The library honors `prefers-reduced-motion: reduce`: the theme layer shortens every transition/animation in the document to `0.01ms` (**state changes land instantly instead of being removed**), and components declare their own reduced-motion branches — slide/movement turns into an instant snap, continuous animation degrades to a static state (e.g. the marquee stops, the barrage holds).

Follow the same convention for host-authored animation:

```css
@media (prefers-reduced-motion: reduce) {
  .my-panel {
    transition-duration: 0.01ms;
    transform: none;
  }
}
```

Key points:

- **Shorten, don't remove**: the selected state or the open/closed result is still immediately visible — just without duration or movement.
- **Never carry information by animation alone**: loading / success / failure need a non-animated visible expression (text, icon, color) so meaning survives reduced motion.

## Reusing tokens in host code

```css
.my-panel {
  opacity: 0;
  transform: translateY(4px);
  transition:
    opacity var(--oas-transition-base) var(--oas-ease-in-out),
    transform var(--oas-transition-base) var(--oas-ease-in-out);
}

.my-panel[data-open] {
  opacity: 1;
  transform: none;
}

/* Same rhythm as oas-drawer / oas-popover: 180ms + ease-in-out */
@media (prefers-reduced-motion: reduce) {
  .my-panel {
    transition-duration: 0.01ms;
    transform: none;
  }
}
```

Shared rhythm matters most in composed scenes: a host-drawn panel opening next to `oas-drawer` never shows "component first, page later".

> Spec reference: `docs/ui-spec.md §1.6` motion tokens.
