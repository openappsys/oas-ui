---
description: OAS-UI targets WCAG 2.2 AA and is continuously audited with axe.
---

# Accessibility (A11y)

OAS-UI targets WCAG 2.2 AA (full 2.1 AA coverage; the 2.2 delta has completed a component-wide audit and mechanical fixes) and is continuously audited with axe.

## Automated audits

Playwright + axe-core audit every component demo page; zero serious violations
is the passing standard:

```bash
pnpm test:e2e
```

The audits cover the `wcag2a` / `wcag2aa` / `wcag21aa` rule sets: component pages
check the demo area (`.demo-block`), guide pages check the page body (`.vp-doc`,
including prose, code blocks, and recipe demos).

Additional channels complement the static audits:

- **Interactive-state audits**: static scans only see the default page state —
  `interactive-a11y.spec` really clicks each demo (opening overlays, selecting,
  triggering validation errors) and re-runs the same rules on the post-click DOM,
  in both light and dark themes, with a three-tier perceptual-contrast hard gate
  (<60/<45/<30 zero tolerance).
- **Real screen reader (local opt-in)**: NVDA + Guidepup drive an actual screen
  reader through 41 scripted scenarios (name/role/state announcements, dialog
  focus trap and return, live regions, virtual-list activedescendant, etc.),
  including zh-page spot checks of Chinese i18n aria-labels. CI runners have no
  screen reader, so this channel does not run in CI.
- **WCAG 2.2 delta gate**: site-wide target-size patrol (187 pages, with
  shadow-piercing sampling) + source guard + per-component manual audit (see the
  [accessibility statement](/en/guide/accessibility-statement) for details).
- **AX-tree snapshot audit (local opt-in)**: `pnpm test:ax` reads the AX tree
  the browser actually emits to assistive technology — an accessible-name
  ratchet over interactive roles across ~400 pages plus aria-label spot checks
  of key components' role contracts. CI runners have no screen reader, so this
  channel does not run in CI.

## Keyboard flow regression matrix

| Component                                   | Keyboard behavior                    | Role/ARIA                           |
| ------------------------------------------- | ------------------------------------ | ----------------------------------- |
| Button                                      | Enter/Space triggers                 | `button`                            |
| Input / Textarea                            | Native input                         | `textbox` + `label`                 |
| Checkbox / Radio / Switch                   | Space toggles, arrow keys (Radio)    | `checkbox` / `radio` / `switch`     |
| Slider                                      | Arrow keys + Home/End                | `slider` (`aria-valuenow`)          |
| InputNumber                                 | Arrow keys inc/dec, Home/End         | `spinbutton`                        |
| Rate                                        | Arrow keys, Home/End (no Enter)      | `slider` (`aria-valuenow`)          |
| Select / AutoComplete / Cascader / TreeSelect | Arrow navigation, Enter selects, Esc closes | `combobox` + `listbox`/`tree` |
| Menu / Dropdown / ContextMenu               | Arrow keys, Home/End, Enter          | `menu` + `menuitem` (actions) / `menuitemradio` (option groups)            |
| Tabs                                        | Arrow keys cycle                     | `tablist` + `tab` + `aria-selected` |
| Tree                                        | Arrow keys + Left/Right expand/collapse | `tree` + `treeitem`              |
| Modal / Drawer / Confirm                    | Tab focus trapped, Esc closes        | `dialog` + `aria-modal`             |
| Tooltip / Popover                           | Esc closes                           | `tooltip` / `dialog`                |
| HoverCard                                   | Closes on hover/focus leaving        | No role (`aria-hidden` visibility)  |
| Pagination                                  | Tab to page buttons                  | Semantic buttons + `aria-current`   |
| Carousel                                    | Indicators tabbable                  | `role="tablist"` + `role="tab"`     |
| Collapse                                    | Header tabbable + Enter/Space toggles | Button semantics                   |
| Splitter                                    | Arrow keys adjust                    | `separator` + `aria-orientation`    |
| Questionnaire                               | Header items Enter/Space to jump, native buttons | `progressbar` + `aria-current="step"` + `aria-live` announcements |

## Semantic principles

- Every form control has an accessible name (`aria-label` or an associated label)
- Overlay components provide `role` + `aria-modal` + Esc to close
- Dynamic regions (loading / opening dialogs) provide `aria-live` or focus management
- Colors in principle use semantic tokens only (a few extreme-value/preset exceptions exist) to keep contrast valid in both themes
