---
description: An information container that groups a set of related content.
---

# Card

An information container that groups a set of related content.

> Horizontal cards (`orientation="horizontal"`) stack to media-above-text when their container is narrow (< 480px, `@container oas-card`), and stay side-by-side in wide containers; default (vertical) cards are unaffected. Requires container queries (Baseline Widely 2025-08 / iOS 16+).
>
> Shrink-to-fit contract: a query container contributes zero intrinsic width from its subtree. Normal full-width flow or an explicit width works fine; when the card is a flex item or wrapped by an `inline-block` component (e.g. `oas-badge`) without an explicit width, it collapses to its border width — set an explicit width (e.g. `style="width: 160px"`) in those contexts.

## Basic Usage

<DemoBlock title="Basic card">
  <div style="width: 100%">
    <oas-card title="Project Overview">
      <p>This is a basic card showing a summary of information.</p>
      <p>The content area supports any custom structure.</p>
    </oas-card>
  </div>
</DemoBlock>

## No Title

<DemoBlock title="Card without title">
  <div style="width: 100%">
    <oas-card>
      <p>When the <code>title</code> attribute is omitted, only the content area remains.</p>
    </oas-card>
  </div>
</DemoBlock>

## Hoverable

<DemoBlock title="Hover shadow">
  <div style="width: 100%">
    <oas-card title="Hoverable card" hoverable>
      <p>Hover over the card to see the shadow transition.</p>
    </oas-card>
  </div>
</DemoBlock>

## Extra Area

<DemoBlock title="Card with extra actions">
  <div style="width: 100%">
    <oas-card title="Permission Management">
      <p>Place actions to the right of the title via the <code>extra</code> slot.</p>
      <oas-button slot="extra" size="small">New</oas-button>
    </oas-card>
  </div>
</DemoBlock>

## Cover Image

The `cover-src` attribute or the `cover` slot places a full-width cover image at the top of the card (object-fit: cover).

<DemoBlock title="cover-src cover image">
  <div style="width: 320px">
    <oas-card title="City Cycling" cover-src="/assets/demo-wide-6.svg" cover-alt="Cycling photo along the river">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">A 15 km leisure cycling route along the river, perfect for a weekend.</p>
    </oas-card>
  </div>
</DemoBlock>

<DemoBlock title="Custom cover via cover slot">
  <div style="width: 320px">
    <oas-card title="Mountain Trail">
      <svg slot="cover" viewBox="0 0 400 180" preserveAspectRatio="none" style="width:100%; height:150px; display:block;"><defs><linearGradient id="ccg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b6cff"/><stop offset="1" stop-color="#0891b2"/></linearGradient></defs><rect width="400" height="180" fill="url(#ccg1)"/><text x="200" y="100" font-size="22" text-anchor="middle" fill="#fff" font-family="sans-serif">Cover</text></svg>
      <p style="color: var(--oas-color-text-secondary); margin: 0;">A two-day light hiking route recommended for the weekend.</p>
    </oas-card>
  </div>
</DemoBlock>

## Cover + Actions (Product Card)

The bottom `actions` slot holds a button group, with a divider automatically added above.

<DemoBlock title="Product card">
  <div style="width: 320px">
    <oas-card title="Wireless Noise-Canceling Headphones" hoverable cover-src="/assets/demo-wide-2.svg" cover-alt="Headphones product photo">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Active noise canceling · 30h battery · Bluetooth 5.3</p>
      <p style="color: var(--oas-color-primary); font-weight: 600; margin: var(--oas-space-2) 0 0;">¥ 899</p>
      <oas-button slot="actions" size="small">View details</oas-button>
      <oas-button slot="actions" size="small" type="primary">Add to cart</oas-button>
    </oas-card>
  </div>
</DemoBlock>

## Clickable

`clickable` makes the whole card clickable: focusable, Enter/Space trigger `oas-click`, with a focus ring on keyboard focus. Clicking a button inside the actions area does not trigger the whole-card click.

<DemoBlock title="Clickable card">
  <div style="width: 320px">
    <oas-card clickable title="Project Overview" hoverable>
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Click the card or press Enter/Space to fire oas-click.</p>
    </oas-card>
  </div>
</DemoBlock>

<DemoBlock title="Clickable + actions without interference">
  <div style="width: 320px">
    <oas-card clickable title="Collab Project" cover-src="/assets/demo-wide-4.svg" cover-alt="Team collaboration illustration">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Click the card body to fire the whole-card click; click the buttons for their own actions.</p>
      <oas-button slot="actions" size="small">Invite members</oas-button>
      <oas-button slot="actions" size="small" type="danger">Archive</oas-button>
    </oas-card>
  </div>
</DemoBlock>

## Selectable Card

`selectable` makes the whole card toggle its selected state on click — the multi-select form for large rich cards with cover, title, description and actions. The selected state shows a primary border + light primary background + a check badge in the top corner; clicking interactive elements inside the card (buttons/links) does not trigger selection; Space/Enter work the same way.

A standalone card carries no `role` by default: clickable/selectable cards often embed action buttons or links inside, and an interactive role would wrap those inner controls in an interactive element (screen readers would lose access to them); the component only keeps `tabindex` for keyboard reachability. **When a card group needs single-select / multi-select semantics**, the host explicitly puts `role="radio"` (or `role="checkbox"`) on the cards and manages exclusive selection itself — the component never overrides an explicit host role and only layers `aria-checked` syncing on top.

If the host does not set `selected`, the card toggles internally and reflects the attribute (uncontrolled); once `selected` is set, the card becomes controlled — it only dispatches `oas-change` (detail `{ selected }`, the new state) and the host writes the state back. Not selectable while `loading`; with `href`, selecting takes precedence over navigation (explicit links/buttons inside still act on their own).

<DemoBlock title="Multi-select cards (uncontrolled)">
  <div style="width: 100%;">
    <p id="card-select-count" style="margin: 0 0 var(--oas-space-3); color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm);">0 selected</p>
    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--oas-space-4);">
      <oas-card selectable hoverable title="Plan A">
        <p style="color: var(--oas-color-text-secondary); margin: 0;">Lightweight start for small teams.</p>
        <oas-button slot="actions" size="small">Details</oas-button>
      </oas-card>
      <oas-card selectable hoverable title="Plan B">
        <p style="color: var(--oas-color-text-secondary); margin: 0;">Standard collaboration suite with automation.</p>
        <oas-button slot="actions" size="small">Details</oas-button>
      </oas-card>
      <oas-card selectable hoverable title="Plan C">
        <p style="color: var(--oas-color-text-secondary); margin: 0;">Enterprise controls, on-prem and audit logs.</p>
        <oas-button slot="actions" size="small">Details</oas-button>
      </oas-card>
    </div>
  </div>
</DemoBlock>

<DemoBlock title="Controlled radio card group (host writes back oas-change)">
  <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--oas-space-4); width: 100%;">
    <oas-card data-select-radio selectable role="radio" title="Basic" selected>
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Up to 5 members · basic boards</p>
    </oas-card>
    <oas-card data-select-radio selectable role="radio" title="Pro">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Unlimited members · automation</p>
    </oas-card>
    <oas-card data-select-radio selectable role="radio" title="Enterprise">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">On-prem · audit logs</p>
    </oas-card>
  </div>
</DemoBlock>

## Loading State

With `loading`, the content area switches to a skeleton placeholder (sheen animation) and the body is hidden; the host syncs `aria-busy`.

<DemoBlock title="Loading skeleton">
  <div style="width: 320px">
    <oas-card id="card-loading" title="Loading data" loading>
      <p style="margin: 0;">The body appears once data is loaded.</p>
    </oas-card>
    <oas-button id="card-loading-toggle" size="small" style="margin-top: var(--oas-space-3)">Toggle loading</oas-button>
  </div>
</DemoBlock>

## Compact Size

`size="small"` tightens paddings and the title font size — useful for dense lists. The default is `medium`.

<DemoBlock title="size=small compact card">
  <div style="width: 320px">
    <oas-card size="small" title="Compact card">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Smaller paddings and title font size.</p>
      <oas-button slot="actions" size="small">View</oas-button>
    </oas-card>
  </div>
</DemoBlock>

## Compact Density

`density="compact"` is a layout-density tier independent from `size`: it tightens both the paddings and the spacing between the card's regions (tighter than `size="small"`), which suits dense dashboards, lists and settings panels. The default is `default`. It is orthogonal to `size` (the type scale) and the two compose.

<DemoBlock title="density=compact compact density">
  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--oas-space-4); width: 100%;">
    <oas-card density="compact" title="Compact density">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Paddings and inter-region spacing tighten for higher information density.</p>
      <oas-button slot="actions" size="small">View</oas-button>
    </oas-card>
    <oas-card title="Default density (reference)">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Regular paddings and spacing at the default tier.</p>
      <oas-button slot="actions" size="small">View</oas-button>
    </oas-card>
  </div>
</DemoBlock>

## Borderless Variant

`variant="borderless"` removes the container border, which suits nested setting groups inside another card. The default is `outlined`.

<DemoBlock title="Borderless nesting (settings panel)">
  <div style="width: 100%">
    <oas-card title="Notification Settings">
      <div style="display: grid; gap: var(--oas-space-2);">
        <oas-card variant="borderless" size="small" title="In-app notifications">
          <p style="color: var(--oas-color-text-secondary); margin: 0;">Receive mentions, assignments and comment replies.</p>
        </oas-card>
        <oas-divider></oas-divider>
        <oas-card variant="borderless" size="small" title="Email digest">
          <p style="color: var(--oas-color-text-secondary); margin: 0;">A weekly summary of project activity every Monday.</p>
        </oas-card>
      </div>
    </oas-card>
  </div>
</DemoBlock>

## Static-site first paint (pre-upgrade shell)

`oas-card` is a custom element: until the script registers it, it sits in the `:not(:defined)` state and the browser renders it as a plain inline element. On SSG/SSR output (or slow first paint) this shows up as a flash: raw content first, then the card appears.

Import the opt-in fallback shell to remove it (zero runtime, no behavior change, identical look before and after upgrade):

```ts
import '@oas-ui/theme/fallback.css'
```

It targets `:not(:defined)` only, so it stops applying once the element upgrades; the shell uses the same semantic tokens as the component's `:host` defaults (dark theme follows automatically).

## Semantic States (type)

`type="success | warning | danger | info"` gives the card a semantic surface: a 6% mix of the semantic color over the background plus a semantic border, re-valued automatically per theme (light / dark / high-contrast). Use it for outcome states — deploy succeeded, low stock, request failed, plan changed. Leave it unset for a neutral card; it is orthogonal to `variant` / `density` / `orientation` / `selectable` and can be combined (a selected card's primary border wins over the semantic border — interaction state outranks static decoration). Invalid values are ignored and the card stays neutral.

**Color alone does not carry the meaning**: the tint is only a cue — pair it with a title, icon or copy that states the status (screen readers need the text too). The description line automatically uses the safe secondary tier `--oas-color-text-secondary-strong` — a 6% tint counts as a de-emphasized surface, where plain secondary only reaches 4.4:1 (below AA 4.5); keep body copy at the default text color rather than de-emphasizing it further.

<DemoBlock title="All four semantic states">
  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--oas-space-4); width: 100%;">
    <oas-card type="success" title="Deploy succeeded" description="Production · 2 minutes ago">
      <p style="margin: 0;">v2.6.9 rolled out to everyone, health checks passed.</p>
    </oas-card>
    <oas-card type="warning" title="Low stock" description="Mechanical keyboard · 8 left">
      <p style="margin: 0;">Below the safety stock of 20. Restock soon.</p>
    </oas-card>
    <oas-card type="danger" title="Sync failed" description="Data source · 3 retries">
      <p style="margin: 0;">Upstream returned 502, automatic sync paused.</p>
    </oas-card>
    <oas-card type="info" title="Plan change" description="Billing · effective next week">
      <p style="margin: 0;">Seats move from 20 to 30, billed at the new tier.</p>
    </oas-card>
  </div>
</DemoBlock>

Combined with `variant` each does its own job: `borderless` drops the border and keeps the semantic background; with `selectable` the card is still selectable, and the selected state takes over both border and background (the `selected` primary border outranks the semantic border).

<DemoBlock title="Semantic state + variant / layout">
  <div style="display: grid; gap: var(--oas-space-4); width: 100%;">
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--oas-space-4);">
      <oas-card type="success" variant="borderless" title="Borderless semantic card">
        <p style="margin: 0;">Semantic background only, no border.</p>
      </oas-card>
      <oas-card type="info" density="compact" title="Compact semantic card">
        <p style="margin: 0;">Combined with density: tighter padding.</p>
      </oas-card>
    </div>
    <oas-card type="danger" orientation="horizontal" hoverable title="Horizontal semantic card" cover-src="/assets/demo-square-2.svg" cover-alt="Horizontal semantic card cover">
      <p style="margin: 0;">Combined with the horizontal layout: cover on the left, content column on the right, semantic background and border still apply.</p>
    </oas-card>
  </div>
</DemoBlock>

## Footer Bar

The `footer` slot is an arbitrary bottom bar independent from the actions area: use it for supplementary notes or metadata, while `actions` remains the button area.

<DemoBlock title="Footer bar + actions area">
  <div style="width: 320px">
    <oas-card title="Terms Update">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">We updated our data processing terms. Please review to continue.</p>
      <oas-button slot="actions" size="small" type="primary">Accept &amp; Continue</oas-button>
      <p slot="footer" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0;">Updated 2026-09-01 · Applies to all workspaces</p>
    </oas-card>
  </div>
</DemoBlock>

## Header Divider (header-bordered)

The divider below the header shows by default; set `header-bordered="false"` to remove it.

<DemoBlock title="header-bordered=false">
  <div style="display: grid; gap: var(--oas-space-3); width: 100%;">
    <oas-card title="Default: with divider">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">A divider separates the title from the content.</p>
    </oas-card>
    <oas-card title="Divider off" header-bordered="false">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">The title sits right above the content for lighter grouping.</p>
    </oas-card>
  </div>
</DemoBlock>

## Shadow States

`shadow="none | hover | always"`: hover shadow, always-on shadow, or no shadow. The `hoverable` boolean is equivalent to `shadow="hover"` (kept for compatibility); an explicit `shadow` value takes precedence over `hoverable`.

<DemoBlock title="shadow=always">
  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--oas-space-4); width: 100%;">
    <oas-card shadow="always" title="Always shadow">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Shadow always on to emphasize elevation.</p>
    </oas-card>
    <oas-card shadow="hover" title="Hover shadow">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Shadow + lift on hover (same as hoverable).</p>
    </oas-card>
  </div>
</DemoBlock>

## User Card (Meta)

Use `slot="avatar"` for an avatar on the left of the title, and the `description` attribute (or `slot="description"`) for a line of secondary text below the title. When either is present, the header automatically becomes an "avatar + title + description" layout.

<DemoBlock title="Meta user card">
  <div style="width: 360px">
    <oas-card description="Frontend Engineer · Shanghai">
      <oas-avatar slot="avatar" src="/assets/demo-square-4.svg" size="48" alt="Member avatar"></oas-avatar>
      <span slot="title">Lin Xiao</span>
      <oas-button slot="extra" size="small">Follow</oas-button>
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Owns component architecture and rendering performance; recently exploring SSR hydration.</p>
      <div slot="footer">
        <oas-tag size="small">Components</oas-tag>
        <oas-tag size="small">Performance</oas-tag>
      </div>
    </oas-card>
  </div>
</DemoBlock>

## Link Card (href)

With `clickable` + `href`, the whole card is semantically a link: an inner anchor carries the address, and focus plus keyboard Enter are natively handled by the anchor; `target` is passed through. Clicking an embedded button/link still triggers only its own action, not the whole-card navigation.

<DemoBlock title="href link card">
  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--oas-space-4); width: 100%;">
    <oas-card href="#card-link-anchor" title="Design Guidelines" shadow="hover">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Click anywhere on the card to jump (Enter works too).</p>
    </oas-card>
    <oas-card href="https://example.com" target="_blank" title="External link" shadow="hover">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Opens in a new tab with target passed through.</p>
    </oas-card>
  </div>
  <span id="card-link-anchor"></span>
</DemoBlock>

## Composition: Tabs

A card can compose other components — e.g. `oas-tabs` for a settings-center layout.

<DemoBlock title="Card with nested tabs">
  <div style="width: 100%">
    <oas-card title="Project Settings">
      <oas-tabs active="general">
        <oas-tab-panel label="General" value="general">
          <p style="margin: 0;">Project name, visibility and default language.</p>
        </oas-tab-panel>
        <oas-tab-panel label="Members" value="members">
          <p style="margin: 0;">Invite members and assign roles.</p>
        </oas-tab-panel>
        <oas-tab-panel label="Advanced" value="advanced">
          <p style="margin: 0;">Archiving policy, webhooks and API tokens.</p>
        </oas-tab-panel>
      </oas-tabs>
    </oas-card>
  </div>
</DemoBlock>

## Grid Card

Let the host grid distribute the blocks inside a card: the card is only a container; layout is plain CSS grid in the light DOM.

<DemoBlock title="Evenly divided grid">
  <div style="width: 100%">
    <oas-card title="Quarterly Overview">
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--oas-space-4); text-align: center;">
        <div>
          <p style="font-size: var(--oas-font-size-xl); font-weight: 600; margin: 0;">32</p>
          <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-1) 0 0;">Ongoing projects</p>
        </div>
        <div>
          <p style="font-size: var(--oas-font-size-xl); font-weight: 600; margin: 0;">18</p>
          <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-1) 0 0;">Delivered</p>
        </div>
        <div>
          <p style="font-size: var(--oas-font-size-xl); font-weight: 600; margin: 0;">96%</p>
          <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: var(--oas-space-1) 0 0;">On-time rate</p>
        </div>
      </div>
    </oas-card>
  </div>
</DemoBlock>

## Dashboard Card

Compose with `oas-statistic` to build a data dashboard.

<DemoBlock title="Statistics dashboard">
  <div style="width: 100%">
    <oas-card title="Live Dashboard">
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--oas-space-4);">
        <div>
          <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0 0 var(--oas-space-1);">Visits today</p>
          <oas-statistic value="12893"></oas-statistic>
        </div>
        <div>
          <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0 0 var(--oas-space-1);">Error rate</p>
          <oas-statistic value="0.42" precision="2" suffix="%"></oas-statistic>
        </div>
        <div>
          <p style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0 0 var(--oas-space-1);">Live sessions</p>
          <oas-statistic value="864"></oas-statistic>
        </div>
      </div>
    </oas-card>
  </div>
</DemoBlock>

## E-commerce Card

A typical product card: cover image + price area + actions + footer.

<DemoBlock title="Product card">
  <div style="width: 320px">
    <oas-card hoverable cover-src="/assets/demo-wide-2.svg" cover-alt="Portable mechanical keyboard product photo">
      <span slot="title">Portable Mechanical Keyboard</span>
      <p style="margin: 0;">
        <span style="color: var(--oas-color-primary); font-weight: 600; font-size: var(--oas-font-size-lg);">¥ 429</span>
        <s style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin-left: var(--oas-space-2);">¥ 599</s>
      </p>
      <p style="color: var(--oas-color-text-secondary); margin: var(--oas-space-1) 0 0;">Tri-mode · Hot-swap · Gasket mount</p>
      <oas-button slot="actions" size="small" type="primary">Add to Cart</oas-button>
      <oas-button slot="actions" size="small">Save</oas-button>
      <p slot="footer" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); margin: 0;">Free shipping over ¥299 · 7-day returns</p>
    </oas-card>
  </div>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
  document.addEventListener('oas-click', (e) => {
    if (!(e.target instanceof HTMLElement)) return
    if (e.target.tagName !== 'OAS-CARD') return
    const title = e.target.getAttribute('title') || 'Card'
    window.message?.info(`Card clicked: ${title}`)
  })
  // whenDefined guard: before upgrade, an expando shadows the setter (a real bug caught
  // under the preview build) — wait for oas-card/oas-button to upgrade before touching props
  await Promise.all([
    customElements.whenDefined('oas-card'),
    customElements.whenDefined('oas-button'),
  ])
  const loadingCard = document.querySelector('#card-loading')
  const loadingToggle = document.querySelector('#card-loading-toggle')
  loadingToggle?.addEventListener('oas-click', () => {
    loadingCard?.toggleAttribute('loading')
  })

  // selectable multi-select: visible feedback on oas-change + selected count
  // (the attribute is reflected right after dispatch, so count one tick later)
  const selectCount = document.querySelector('#card-select-count')
  const refreshSelectCount = () => {
    if (!selectCount) return
    // Count only the multi-select demo's cards (exclude the radio-group demo's data-select-radio cards — one starts selected)
  const n = document.querySelectorAll('oas-card[selectable][selected]:not([data-select-radio]):not([disabled])').length
    selectCount.textContent = `${n} selected`
  }
  document.addEventListener('oas-change', (e) => {
    if (!(e.target instanceof HTMLElement)) return
    if (e.target.tagName !== 'OAS-CARD' || !e.target.hasAttribute('selectable')) return
    if (e.target.hasAttribute('data-select-radio')) return
    const selected = e.detail.selected
    const title = e.target.shadowRoot?.querySelector('[part="title"]')?.textContent || 'Card'
    window.message?.[selected ? 'success' : 'info'](`${selected ? 'Selected' : 'Deselected'}: ${title}`)
    setTimeout(refreshSelectCount, 0)
  })

  // selectable controlled radio group: cards only dispatch events; the host
  // writes back exclusive selection (role=radio semantics)
  const radioCards = document.querySelectorAll('[data-select-radio]')
  radioCards.forEach((card) => {
    card.addEventListener('oas-change', (e) => {
      if (!e.detail.selected) return
      radioCards.forEach((c) => c.removeAttribute('selected'))
      card.setAttribute('selected', '')
    })
  })
})
</script>

## Disabled card (disabled)

`disabled` disables the whole card: grayed-out presentation (dark-mode aware), `aria-disabled` synced on the host, and no interactive events dispatched — `oas-click` from `clickable`, selection toggling and `oas-change` from `selectable` all stop. On `href` cards the inner anchor's address is removed (native navigation disabled too). Controls the card itself carries (buttons/links) keep their own behavior — they have their own `disabled`.

<DemoBlock title="Disabled clickable / selectable cards">
  <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--oas-space-4); width: 100%;">
    <oas-card clickable title="Enabled">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Clicking shows a message.</p>
    </oas-card>
    <oas-card clickable disabled title="Disabled">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Clicking gives no feedback (no oas-click).</p>
    </oas-card>
    <oas-card selectable disabled selected title="Disabled & selected">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Keeps the selected look but can no longer toggle.</p>
    </oas-card>
  </div>
</DemoBlock>

## Horizontal layout (orientation)

`orientation="horizontal"` moves the cover to the left and stacks title/content/actions in a right-hand content column: the cover column takes 40% width and stretches to the card height (the image is no longer locked to 16:9). Suitable for news items and horizontal product strips with ample horizontal space. Default `vertical` (cover on top, current behavior).

<DemoBlock title="horizontal with left cover">
  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: var(--oas-space-4); width: 100%;">
    <oas-card orientation="horizontal" hoverable title="Horizontal news card" cover-src="/assets/demo-square-1.svg" cover-alt="Horizontal card cover">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Cover on the left; title, body and actions on the right.</p>
      <oas-button slot="actions" size="small" type="primary">Read more</oas-button>
    </oas-card>
    <oas-card hoverable title="Default vertical (comparison)" cover-src="/assets/demo-wide-1.svg" cover-alt="Vertical card cover">
      <p style="color: var(--oas-color-text-secondary); margin: 0;">Cover spreads full width on top (current default).</p>
    </oas-card>
  </div>
</DemoBlock>

## API

### oas-card

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `clickable` | Whole card clickable (focusable; click / Enter / Space dispatch `oas-click`) | `boolean` | — |
| `cover-alt` | Cover image alt text (accessibility) | `string` | — |
| `cover-src` | Cover image URL placed at the top of the card (object-fit: cover) | `string` | — |
| `density` | Density tier: `default` (default) / `compact` (tightens paddings and inter-region spacing, tighter than `size="small"`, for dense layouts; orthogonal to `size` and composable with it) | — | — |
| `description` | Meta secondary text (muted line under the title; dual channel with the description slot, slot wins) | `string` | — |
| `disabled` | Disables the card: graying + aria-disabled + no interaction events + href stripped (selected look preserved) | `boolean` | — |
| `header-bordered` | Header divider line (default true; `"false"` hides it) | — | — |
| `hoverable` | Whether to enable the hover shadow (shadow + lift + pointer) | `boolean` | — |
| `href` | Link card: whole card acts as a link (wrapped in an internal anchor; keyboard/middle-click native) | `string` | — |
| `loading` | Loading state: content area swaps to skeleton rows (aria-busy synced) | `boolean` | — |
| `orientation` | `horizontal` places the cover left (40% width, full height) with a right-hand content column | `string` | — |
| `selectable` | Selectable card: click the card body (or press Enter/Space) to toggle the selected state and dispatch `oas-change`; interactive elements inside the card (buttons/links) do not trigger selection; with `href`, selecting takes precedence over navigation; not selectable while `loading` | `boolean` | — |
| `selected` | Selected state (with `selectable`): setting it from the host makes the card controlled — the component only dispatches `oas-change` and never mutates the attribute itself (the host writes it back); when unset, the component toggles internally and reflects this attribute (uncontrolled) | `boolean` | — |
| `shadow` | Shadow: `none` / `hover` (lift on hover) / `always`; `hoverable` maps to `hover`, explicit shadow wins | `string` | — |
| `size` | Size: `small` (compact padding, smaller title) / `medium` (default); `sm`/`md`/`lg` are equivalent aliases | — | — |
| `target` | Link target (with href, e.g. `_blank`) | `string` | — |
| `title` | Card title (rendered into the visible title region; absorbed from the host on read so no native hover tooltip remains; pass an empty string to clear); use the "title" slot for rich content | `string` | — |
| `type` | Semantic state: `success` / `warning` / `danger` / `info` — a 6% mix of the semantic color over the background plus a semantic border (re-valued per light/dark/high-contrast theme); orthogonal to and composable with `variant` / `density` / `orientation` / `selectable`, and the selected state (`selectable` + `selected`) primary border takes precedence; invalid values are treated as absent (neutral); unset means a neutral card. Color alone does not carry the meaning — pair it with a title, icon or copy; the description line uses `--oas-color-text-secondary-strong` automatically (a 6% tint is a de-emphasized surface that needs the safe secondary tier) | — | — |
| `variant` | Variant: `outlined` (default, bordered) / `borderless` (embedded, no border) | — | — |

#### Events

| Event | Description |
| --- | --- |
| `oas-change` | Selected state toggled (when `selectable`), detail is `{ selected }` (the new state after the toggle) |
| `oas-click` | Whole-card click (when `clickable`), detail contains originalEvent |

#### Slots

| Name | Description |
| --- | --- |
| default | Card content |
| `actions` | Bottom action area (view / edit / delete button groups), with a divider above |
| `avatar` | Meta avatar slot (left side of the header; with description forms the avatar+title+subtitle header) |
| `cover` | Custom cover content (mutually exclusive with `cover-src`, which takes precedence) |
| `description` | Rich Meta secondary content (mutually exclusive with the description attribute, slot wins) |
| `extra` | Extra area on the right of the title |
| `footer` | Independent footer strip (separate from the actions area) |
| `title` | Rich title content slot; overrides the title attribute text when present |

#### CSS Variables

| CSS Variable | Description | Default |
| --- | --- | --- |
| `--oas-card-footer-bg` | Footer band background (default transparent); bottom corners follow the card radius when set | `transparent` |
| `--oas-card-header-bg` | Header band background (default transparent; injected via CSS custom property, e.g. var(--oas-color-bg-hover)); top corners follow the card radius when set | `transparent` |
| `--oas-skeleton-color` (derived) | — | `var(--oas-color-bg-hover)` |
| `--oas-skeleton-duration` | — | `1.5s` |
| `--oas-skeleton-sheen` (derived) | — | `var(--oas-color-border)` |
