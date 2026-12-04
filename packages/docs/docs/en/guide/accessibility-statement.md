---
title: Accessibility Statement
description: OAS-UI accessibility statement — WCAG 2.1 / 2.2 AA conformance status, known issues, evaluation methods, and feedback channels.
---

# Accessibility Statement

OAS-UI is committed to enabling all users — including those relying on screen readers, keyboard navigation, screen magnification, or other assistive technologies — to build interfaces with this component library. This statement describes the accessibility conformance status of the library and this documentation site, along with known issues, evaluation methods, and feedback channels. Component-level details are covered on the [Accessibility (A11y)](/en/guide/accessibility) page.

- **Statement date**: 2026-12-03 (**updated: 2026-12-04** — conformance status updated upon completion of the WCAG 2.2 delta audit)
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
| WCAG 2.2 Level AA | **Conformant** (2026-12-04: full-component targeted audit of the newly added success criteria completed — machine-verifiable items all closed; items requiring on-device verification are declared under [Known issues](#known-issues)) |
| EN 301 549 v4.1.1 (EU, ICT accessibility requirements) | The accessibility requirement chapters reference WCAG 2.2 AA; conformance follows the same status |
| GB/T 37668-2019 (Chinese national standard) | Technical requirements reference WCAG levels |

Background: the European Accessibility Act (EAA) has enforced accessibility requirements on products and services entering the EU market since 28 June 2025, and industry procurement is progressively adopting WCAG 2.2 AA as the acceptance baseline — which is why this statement locks onto the 2.2 scope.

## Conformance status

**Partially conformant**: most content within the scope of this statement conforms to WCAG 2.1 / 2.2 Level AA; the [known issues](#known-issues) below mean that, per the official WCAG conformance semantics, this statement is honestly labeled as partially conformant rather than fully conformant.

The full-component targeted audit of the newly added WCAG 2.2 success criteria was completed on 2026-12-04: machine-verifiable items such as Target Size (2.5.8), Dragging Movements (2.5.7), and Focus Not Obscured (2.4.11) are all fixed and closed; remaining items that require on-device verification or are inherent to visualization specifications are declared under [Known issues](#known-issues) without unverified conformance claims.

## Known issues

The following known issues are declared as-is:

1. **Screen-reader coverage**: automated and scripted testing covers NVDA (Windows + Chrome/Firefox); the on-device matrix for VoiceOver (macOS / iOS), TalkBack (Android), and JAWS is not yet covered (no device environment currently available). Affected scenarios use NVDA results as the proxy, as described under [Evaluation methods](#evaluation-methods).
2. **Window-control decoration dots** (`oas-traffic-lights`): the three dots mimicking window controls are 12×12px with tight spacing per window-control visual conventions — target size (2.5.8) is below 24×24 and the adjacent spacing exception does not hold. Adjacent buttons trigger different actions (close / minimize / maximize); enlarging the hit areas would cause cross-action mis-taps, so the visual specification is retained and declared here.
3. **Stacked stepper buttons on the number input** (`oas-input-number`): the compact stacked form puts each stepper button's hit area below 24×24 — conformance would require a control-height ≥52px layout redesign. Alternative channel: keyboard ↑/↓ stepping is fully available (2.1.1 conformant).
4. **Density of visualization components** (scheduler / gantt / resource families): the visual density of calendar cells and time bars is the interaction surface; 24×24 sizing requires design-level specification changes (including keyboard editing channels), retained as registered items.
5. **Programmatic table captions are the author's responsibility for hand-written tables**. `oas-table` expresses data relationships through row/column structure and header associations; a table's programmatic caption (equivalent to `<caption>`) must be provided explicitly by the consumer via a component prop or slot — without one, screen-reader users need to rely on the surrounding context and cell text to understand the table's purpose. The component documentation gives clear guidance on this usage.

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

## Evaluation boundaries and reliability

The evaluation evidence decreases in reliability across four layers (see [Evaluation methods](#evaluation-methods)): machine-verifiable (automated scans and hard gates — repeatable, runs in CI) > semantics and keyboard (locked by tests and probes) > screen-reader verification (single-engine scripted) > on-device manual (not yet covered). The conformance status above uses these evidence tiers: **the machine-verifiable layer is fully green**; remaining items from the other layers are listed under [Known issues](#known-issues).

Two honest notes:

1. **This statement is a maintainer's self-assessment** based on publicly available automated gates and scripted testing; it is not a certification report issued by a third-party audit organization. If a procurement process requires third-party certification, that is a separate engagement.
2. **Accessibility involves real trade-offs against other product values** (compact density, visualization surfaces, etc.). The principle applied here: items that are machine-verifiable and contract-safe are fixed immediately; items that would sacrifice core product value are honestly registered with alternative channels rather than claiming false conformance.

## Feedback channels

Please report any accessibility barrier within the scope of this statement via GitHub Issues:

- **Report an issue**: <https://github.com/openappsys/oas-ui/issues>

When reporting, please include where possible: the page or component involved, the assistive technology and its version, reproduction steps, and expected behavior. Accessibility feedback is handled through the project's community support process.

## Statement date and review plan

- This statement was published on: **2026-12-03**, last updated: **2026-12-04** (conforming standards, conformance status, and known issues updated upon completion of the WCAG 2.2 delta audit)
- Review plan:
  - Layers 1–3 run continuously in CI; the gate results of each release automatically constitute review evidence;
  - The WCAG 2.2 delta audit was completed (2026-12-04); this statement has been updated accordingly;
  - The screen-reader coverage declaration will be updated once the on-device matrix (VoiceOver / TalkBack / JAWS) is in place;
  - A full review is performed at least every 12 months (including manual audits and a full re-run of the screen-reader scripts).
