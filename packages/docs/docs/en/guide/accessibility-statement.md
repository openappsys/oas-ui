---
title: Accessibility Statement
description: OAS-UI accessibility statement — WCAG 2.1 AA conformance status, known issues, evaluation methods, and feedback channels.
---

# Accessibility Statement

OAS-UI is committed to enabling all users — including those relying on screen readers, keyboard navigation, screen magnification, or other assistive technologies — to build interfaces with this component library. This statement describes the accessibility conformance status of the library and this documentation site, along with known issues, evaluation methods, and feedback channels. Component-level details are covered on the [Accessibility (A11y)](/en/guide/accessibility) page.

- **Statement date**: 2026-12-03
- **Applies to**: the latest released version at the time of writing (this statement is updated as the project evolves; see [Statement date and review plan](#statement-date-and-review-plan) below)

## Scope

This statement covers two deliverables:

1. **The component library**: all `@oas-ui` packages (interfaces rendered inside component shadow DOM, theme tokens, and every example in the documentation).
2. **The documentation site** (oas-ui.dev): all pages in both Chinese and English, including component docs, guides, and example code blocks.

Once the library is integrated into a host application, **page-level accessibility is the host's responsibility** (page titles, page language declaration, routing structure, host-produced media and content, etc.); this statement covers only the library's own deliverables and explicitly notes host-owned items below.

## Conforming standards

This statement is assessed against the following standards:

| Standard | Conformance |
| --- | --- |
| WCAG 2.1 Level AA | **Conformant** (maintained by continuously running CI gates) |
| WCAG 2.2 Level AA | **Audit in progress** (the targeted review of newly added WCAG 2.2 success criteria is not yet complete; see [Known issues](#known-issues)) |

## Conformance status

**Partially conformant**: most content within the scope of this statement conforms to WCAG 2.1 Level AA; individual items are subject to the [known issues](#known-issues) below. Conformance to WCAG 2.2 AA will be claimed separately once the delta audit is complete; no WCAG 2.2 AA conformance claim is made at this time.

## Known issues

The following known issues are declared as-is:

1. **WCAG 2.2 delta audit in progress**. WCAG 2.2 adds nine success criteria on top of 2.1, four of them at Level AA: 2.4.11 Focus Not Obscured (Minimum), 2.5.7 Dragging Movements, 2.5.8 Target Size (Minimum), and 3.3.8 Accessible Authentication (Minimum). The targeted audit of these new criteria (including on-device checks and screen-reader scenarios) is not yet complete, so no WCAG 2.2 AA conformance claim is made until it finishes; this does not change the WCAG 2.1 AA status above.
2. **Programmatic table captions are the author's responsibility for hand-written tables**. `oas-table` expresses data relationships through row/column structure and header associations; a table's programmatic caption (equivalent to `<caption>`) must be provided explicitly by the consumer via a component prop or slot — without one, screen-reader users need to rely on the surrounding context and cell text to understand the table's purpose. The component documentation gives clear guidance on this usage.
3. **Placeholder for remaining legacy items**. The remaining unfixed items from the manual-audit channel will be enumerated here once reconciled by the maintainers (all automated gates are currently green; this refers to legacy entries from the manual-audit channel only).

If you encounter an accessibility barrier outside this list, please report it via the [feedback channels](#feedback-channels).

## Evaluation methods

The conformance status is based on a four-layer gate system; layers 1–3 run continuously in CI, and layer 4 is a local screen-reader channel:

| Layer | Channel | Scope | Criteria | In CI |
| --- | --- | --- | --- | --- |
| 1 | Static axe audit (Playwright + axe-core) | 418 pages: all component pages in Chinese and English + bilingual guide pages | `wcag2a` / `wcag2aa` / `wcag21aa` rule sets; zero tolerance for serious/critical violations | Yes |
| 2 | Perceptual-contrast per-node gate | Every text node sampled under light and dark themes (current baseline: 117,496 nodes) | Hard gates at perceptual-contrast <60 / <45 / <30, zero tolerance | Yes |
| 3 | Interactive-state axe audit | 187 zh component pages: one real click per demo (opening overlays / selecting / triggering validation errors), then re-scanning the post-click DOM with the same rule set as layer 1 | Light and dark themes; serious zero-tolerance + three-tier contrast gates | Yes |
| 4 | NVDA screen-reader scripts (NVDA + Guidepup) | 41 scripted scenario assertions: name/role/state announcements, dialog focus trap and return, live regions, form invalid-state announcements, table semantics, virtual-list activedescendant, etc. | Local channel (CI runners have no screen reader, so this does not run in CI) | No (local opt-in) |

Additional notes:

- Layers 1–3 run automatically with the full e2e suite and constitute the review evidence for every release.
- The per-component keyboard behavior and role/ARIA matrix is on the [Accessibility (A11y)](/en/guide/accessibility) page.
- The evaluation does not cover other screen readers such as VoiceOver or JAWS (no environment available; will be added when needed); NVDA results reflect Windows + Chrome/Firefox testing.

## Feedback channels

Please report any accessibility barrier within the scope of this statement via GitHub Issues:

- **Report an issue**: <https://github.com/openappsys/oas-ui/issues>

When reporting, please include where possible: the page or component involved, the assistive technology and its version, reproduction steps, and expected behavior. Accessibility feedback is handled through the project's community support process.

## Statement date and review plan

- This statement was published on: **2026-12-03**
- Review plan:
  - Layers 1–3 run continuously in CI; the gate results of each release automatically constitute review evidence;
  - Once the WCAG 2.2 delta audit is complete, the conforming standards and conformance status of this statement will be updated accordingly;
  - A full review is performed at least every 12 months (including manual audits and a full re-run of the screen-reader scripts).
