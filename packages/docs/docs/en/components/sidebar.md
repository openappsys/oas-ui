---
description: "A collapsible side bar: on desktop, collapsed narrows it to an icon strip; on mobile (narrower than mobile-breakpoint, default 768px) it automatically becomes an overlay drawer with a backdrop."
---

# Sidebar

A collapsible side bar: on desktop, `collapsed` narrows it to an icon strip; on mobile (narrower than `mobile-breakpoint`, default 768px) it automatically becomes an overlay drawer with a backdrop. Clicking outside, the close button or Esc collapses it.

## Basic usage

Pass menu JSON via the `items` attribute (`[{label, value, icon?}]`); the default slot holds custom content.

<DemoBlock title="Default sidebar">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-basic" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"},{"label":"Orders","value":"orders","icon":"📦"},{"label":"Settings","value":"settings","icon":"⚙️"}]'>
      <oas-tag size="small">Custom content area</oas-tag>
    </oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Right content area
    </div>
  </div>
</DemoBlock>

## Collapsing

Clicking the bottom「«」button toggles `collapsed` (a controlled attribute; fires `oas-collapse`). In the collapsed state only icons or leading avatars are shown; menu items with neither an `icon` nor an avatar are hidden automatically. Leaf items with `avatar` / `avatarText` keep the avatar and get a label tooltip (under `expand-on-hover` the hover reveals the text without stacking a hover tooltip; keyboard focus still shows the label); tree parents with an avatar also use a flyout for their children (`avatarColor` alone renders nothing and stays hidden). `hide-toggle` hides the button (host opt-out, e.g. for static sidebars); in that case, if the `slot="header"` is empty the whole header collapses (no more 12px top/bottom padding) — while the mobile drawer is open the header stays because the close button needs the container.

**Nested submenus use a flyout panel in the collapsed state**: a tree parent renders as an icon item (or a leading-avatar item); clicking (or hovering with a short delay) opens a submenu panel anchored to the item's inline-end (mirrored to the left in RTL) with collision avoidance. Clicking a leaf fires `oas-select` and closes the panel; nested subtrees expand inline inside the panel; Esc closes and refocuses the parent; clicking outside closes; only one flyout is open at a time. Note (contract change): clicking a collapsed-state parent only opens the flyout and **no longer fires `oas-select` for the parent itself** (a parent is not a navigable page) — if you previously relied on the parent's `oas-select` in the collapsed state, listen for `oas-select` from the flyout's leaf items instead.

<DemoBlock title="hide-toggle (no collapse button, static sidebar)">
  <div style="height: 240px; width: 100%; display: flex">
    <oas-sidebar hide-toggle items='[{"label":"Home","value":"home","icon":"star"},{"label":"Docs","value":"docs","icon":"edit"},{"label":"Settings","value":"settings","icon":"gear"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Static sidebar: no「«」collapse button at the bottom (compare with the "Collapsing" demo).
    </div>
  </div>
</DemoBlock>

<DemoBlock title="collapsed icon state">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.querySelector('#sidebar-collapsible').toggleAttribute('collapsed')">Toggle collapsed</oas-button>
    <div style="height: 240px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-collapsible" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        Right content area
      </div>
    </div>
  </oas-space>
</DemoBlock>

## Mobile drawer

On narrow screens the sidebar automatically becomes an overlay drawer: the floating ☰ button at the top-left opens it, and the backdrop / close button / Esc collapses it. Tune the breakpoint with `mobile-breakpoint` (this demo uses 700px so it can be observed on a wide screen).

<DemoBlock title="Mobile drawer (breakpoint 700)">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar mobile-breakpoint="700" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Shrink the window / preview container below 700px, then click the ☰ at the top-left to open the drawer
    </div>
  </div>
</DemoBlock>

## Controlled mobile drawer

`drawer-open` is a controlled attribute: setting/removing it externally opens/closes the mobile drawer (no need to click the floating ☰). This demo raises the breakpoint to force the mobile form so it can be observed on a wide screen.

<DemoBlock title="Controlled drawer-open">
  <oas-space>
    <oas-button type="primary" onclick="document.getElementById('sidebar-drawer').setAttribute('drawer-open','')">Open drawer (set drawer-open)</oas-button>
    <oas-button onclick="document.getElementById('sidebar-drawer').removeAttribute('drawer-open')">Close drawer (remove drawer-open)</oas-button>
  </oas-space>
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-drawer" mobile-breakpoint="2000" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"},{"label":"Orders","value":"orders","icon":"📦"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      External buttons set <code>drawer-open</code> to control the drawer; after it is closed via the mask / ✕ / Esc, the attribute is removed.
    </div>
  </div>
</DemoBlock>

## Controlled highlight

`active` is a controlled attribute: setting/removing it externally migrates the currently highlighted item (no click needed).

<DemoBlock title="Controlled active">
  <oas-space>
    <oas-button type="primary" size="small" onclick="document.getElementById('sidebar-active').setAttribute('active','dashboard')">Highlight Dashboard</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-active').setAttribute('active','settings')">Highlight Settings</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-active').removeAttribute('active')">Clear highlight</oas-button>
  </oas-space>
  <div style="height: 240px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-active" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"},{"label":"Orders","value":"orders","icon":"📦"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      External buttons set <code>active</code> to control the current highlighted item; clearing it leaves no item highlighted.
    </div>
  </div>
</DemoBlock>

## Groups

Menu `items` support an optional `group` field: consecutive items in the same group get a group title rendered before the group's first item (display-only, non-clickable). Group titles are hidden in the collapsed icon strip and shown in the mobile drawer.

<DemoBlock title="Groups (items.group)">
  <div style="height: 300px; width: 100%; display: flex">
    <oas-sidebar items='[{"label":"Dashboard","value":"dash","icon":"📊","group":"Overview"},{"label":"Live Trends","value":"trend","icon":"📈","group":"Overview"},{"label":"Orders","value":"orders","icon":"📦","group":"Business"},{"label":"Products","value":"goods","icon":"🛍️","group":"Business"},{"label":"Users","value":"users","icon":"👥","group":"Business"},{"label":"Profile","value":"me","icon":"👤"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      “Overview” and “Business” are group titles; “Profile” has no `group` field and renders flat.
    </div>
  </div>
</DemoBlock>

## Per-group independent highlight

`active` is the "current page" semantic (at most one per sidebar, `aria-current="page"`). For multi-group filter panels where "project / view / status" each highlight independently, use `active-by-group` (controlled JSON): keys are group names and values are **a string for single-select within that group** or **an array of strings for multi-select**. Group items carry `aria-pressed` (toggle semantics — every item in the group gets true/false) and never `aria-current`; both semantics can coexist on the same item.

<DemoBlock title="Per-group highlight (active-by-group, with multi-select)">
  <div style="height: 510px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-by-group" active-by-group='{"Project":"p1","Views":["v1","v2"],"Status":"doing"}' onoas-select="sidebarByGroupSelect(event)" items='[{"label":"Project A","value":"p1","group":"Project","icon":"📁"},{"label":"Project B","value":"p2","group":"Project","icon":"📁"},{"label":"Table","value":"v1","group":"Views","icon":"📋"},{"label":"Board","value":"v2","group":"Views","icon":"🗂️"},{"label":"Timeline","value":"v3","group":"Views","icon":"📅"},{"label":"Todo","value":"todo","group":"Status","icon":"⬜"},{"label":"In progress","value":"doing","group":"Status","icon":"🔄"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      <p>“Project” and “Status” are single-select; “Views” is multi-select (click toggles, no overwrite).</p>
      <oas-tag id="sidebar-by-group-log" type="info">Project p1 · Views v1,v2 · Status doing</oas-tag>
    </div>
  </div>
</DemoBlock>

The host owns the state: listen for `oas-select` (the detail includes `group`) and write the next value back to `active-by-group` — the component holds no internal selection state (same controlled contract as `active`). Use an array for multi-select groups; clicks there add/remove, while single-select groups replace.

## Nested submenus

Items support `children` nesting: a parent item toggles expansion on click (without firing `oas-select`); a parent containing the active child auto-expands. Subtrees are hidden in the collapsed icon strip. Expand/collapse runs a smooth height animation (degrades automatically under `prefers-reduced-motion`); `accordion` makes siblings mutually exclusive — expanding one parent collapses the others at the same level (great for long navs that keep only one section open).

> **Nesting depth**: mechanically unlimited (recursive rendering; level 3 verified — per-level expansion, active-cascade auto-expansion and child-selected all work). But each level adds ~28px of indentation, so keep it to **≤3 levels** in a 220px sidebar — use `oas-tree` for deeper trees (built for arbitrary depth: connecting lines / virtual scroll).

<DemoBlock title="Three-level nesting (Business → Users → User groups)">
  <div style="height: 400px; width: 100%; display: flex">
    <oas-sidebar active="admins" items='[{"label":"Dashboard","value":"dash","icon":"star"},{"label":"Business","value":"biz","icon":"edit","children":[{"label":"Orders","value":"orders","icon":"edit"},{"label":"Users","value":"users","icon":"user","children":[{"label":"Regular users","value":"normal","icon":"user"},{"label":"Admins","value":"admins","icon":"lock"}]},{"label":"Products","value":"goods","icon":"heart"}]},{"label":"Settings","value":"sys","icon":"gear"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      The "Business → Users → User groups" three-level chain: with `active` pointing at the third level ("Admins"), both ancestors auto-expand with child-selected indication; indentation and guide lines stack per level.
    </div>
  </div>
</DemoBlock>

<DemoBlock title="Accordion (siblings mutually exclusive)">
  <div style="height: 380px; width: 100%; display: flex">
    <oas-sidebar accordion items='[{"label":"Dashboard","value":"dash","icon":"star"},{"label":"Business","value":"biz","icon":"edit","children":[{"label":"Orders","value":"orders","icon":"edit"},{"label":"Products","value":"goods","icon":"heart"},{"label":"Users","value":"users","icon":"user"}]},{"label":"Marketing","value":"mkt","icon":"mail","children":[{"label":"Campaigns","value":"acts","icon":"calendar"},{"label":"Coupons","value":"coupon","icon":"star"}]},{"label":"Settings","value":"sys","icon":"gear","children":[{"label":"Permissions","value":"perm","icon":"lock"},{"label":"Audit log","value":"audit","icon":"clock"}]}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Click "Business", "Marketing", "Settings" in turn — only one section stays open at a time.<br />
      Each click also demos the <strong>smooth expand/collapse animation</strong> (grid height transition + chevron rotation; degrades automatically under `prefers-reduced-motion`).
    </div>
  </div>
</DemoBlock>

<DemoBlock title="Nested submenus (items.children)">
  <div style="height: 340px; width: 100%; display: flex">
    <oas-sidebar active="users" items='[{"label":"Dashboard","value":"dash","icon":"📊"},{"label":"Business","value":"biz","icon":"📦","children":[{"label":"Orders","value":"orders","icon":"edit"},{"label":"Products","value":"goods","icon":"heart"},{"label":"Users","value":"users","icon":"user"}]},{"label":"System","value":"sys","icon":"⚙️","children":[{"label":"Permissions","value":"perm","icon":"lock"},{"label":"Audit Log","value":"audit"}]}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      “Business” auto-expands because it contains the active child (Users); clicking a parent only toggles expansion, clicking a child fires selection.
    </div>
  </div>
</DemoBlock>

## Badges and item actions

Items support `badge` count badges (colors via `--oas-sidebar-badge-bg/-color` variables) and `actions` hover action buttons (clicking fires `oas-action` without selecting).

<DemoBlock title="Badges and item actions">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-badge-action" onoas-action="sidebarActionLog(event)" items='[{"label":"Inbox","value":"inbox","icon":"📥","badge":"12"},{"label":"Notifications","value":"notice","icon":"🔔","badge":"3"},{"label":"Projects","value":"proj","icon":"📁","actions":[{"icon":"✏️","value":"edit","label":"Edit"},{"icon":"🗑️","value":"delete","label":"Delete"}]}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      <p>Hover “Projects” to reveal action buttons; clicking fires an <code>oas-action</code> event.</p>
      <oas-tag id="sidebar-action-log" type="info">No action yet</oas-tag>
    </div>
  </div>
</DemoBlock>

## Leading avatars

Items support a leading avatar (`part="avatar"`): `avatar` is an image URL and takes precedence over initials; without an image, `avatarText` renders an initials circle and `avatarColor` (any CSS color) drives a **soft tint + colored ring** (the text always uses the theme text color — painting text directly on an arbitrary host color yields low contrast, so we deliberately don't), staying readable in both themes. The avatar is decorative (`aria-hidden`) — the accessible name still comes from the row `label`, so screen readers don't announce it twice; it is kept in the collapsed icon rail and the mobile drawer as well.

<DemoBlock title="Leading avatars (initials / image)">
  <div style="height: 330px; width: 100%">
    <oas-sidebar items='[{"label":"Zhang Wei","value":"u1","group":"Team","avatarText":"Z","avatarColor":"#e11d48"},{"label":"Li Na","value":"u2","avatarText":"L","avatarColor":"#0ea5e9"},{"label":"Wang Qiang","value":"u3","avatarText":"W","avatarColor":"#fef08a"},{"label":"Product","value":"g1","group":"Spaces","avatar":"/favicon.svg"}]'></oas-sidebar>
  </div>
</DemoBlock>

Nested items support avatars too: once an avatar provides the leading visual, no empty icon slot is kept. Plain icon-less children still retain their 18px indentation slot, preserving the existing hierarchy alignment.

<DemoBlock title="Nested avatar and icon-less items">
  <div style="height: 220px; width: 100%">
    <oas-sidebar id="sidebar-nested-avatar" active="nested-u1" items='[{"label":"Members","value":"members","icon":"user","children":[{"label":"Zhang Wei","value":"nested-u1","avatarText":"Z","avatarColor":"#e11d48"},{"label":"Unassigned","value":"nested-unassigned"}]}]'></oas-sidebar>
  </div>
</DemoBlock>

The declarative child channel works the same way: `<oas-sidebar-item avatar="/favicon.svg">` or `avatar-text="Z" avatar-color="#e11d48"`; attributes map one-to-one to the `items` JSON fields (`avatar` / `avatarText` / `avatarColor`).

## Custom row content

`renderLabel` (a property function channel) can replace each item's text area: a returned `Node` mounts directly (two-line text, icon + description, and other rich content), a string renders as plain text, and `null` falls back to `label`. The function is not serializable, so it never lands in an attribute or SSR; the accessible name still comes from `item.label`, and the content hides with the label in collapsed mode. Do not put buttons/links inside the row content — the whole row is a button; use `actions` for interactions.

<DemoBlock title="renderLabel custom row content (two lines)">
  <div style="height: 260px; width: 100%">
    <oas-sidebar id="sidebar-render-label" items='[{"label":"Workbench","value":"home","icon":"star"},{"label":"Dashboard","value":"dashboard","icon":"tree"},{"label":"Settings","value":"settings","icon":"gear"}]'></oas-sidebar>
  </div>
</DemoBlock>

## Custom icons and coloring

Item `icon` defaults to the built-in `@oas-ui/icons` registry; app-level custom icons go through the official `registerIcon(name, svg)` path (exported by `@oas-ui/ui`) — **register once, and `<oas-icon>`, the sidebar and any future consumers all see it** (do not mutate the built-in icon data; on-demand mode using built-in names needs a one-time `import '@oas-ui/icons/register'`); a same-name registration overrides the built-in icon.

`iconColor` sets a per-item target color: when present it is fixed, taking precedence over the default disabled/active-state colors; when absent it falls back to `currentColor` and follows the state (active uses the primary color). Registered colored SVGs (paths with their own `stroke`/`fill`) keep their own color naturally — the outer `stroke` never overrides them.

<DemoBlock title="Custom icons & coloring (registerIcon + iconColor)">
  <div style="height: 300px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-custom-icon" items='[{"label":"Workbench","value":"workbench","icon":"oas-rocket","iconColor":"var(--oas-color-warning)"},{"label":"Repositories","value":"repo","icon":"oas-folder","iconColor":"var(--oas-color-primary)"},{"label":"Team feed","value":"team","icon":"oas-heart"},{"label":"Built-in star","value":"star","icon":"star","iconColor":"var(--oas-color-danger)"},{"label":"Built-in heart","value":"heart","icon":"heart"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      “Workbench” is fixed to the warning color and “Repositories” to the theme primary (<code>iconColor</code> present → does not follow the active state); “Team feed” has no <code>iconColor</code> so it follows the state, and its custom SVG keeps its own red stroke. Built-in icons take <code>iconColor</code> too: <strong>“Built-in star” uses the registry name <code>star</code> + a forced red</strong> (the built-in monochrome path’s <code>currentColor</code> is also replaced); “Built-in heart” without one follows the state. The tooltip icon in the collapsed strip shares the same color.
    </div>
  </div>
</DemoBlock>

## Dividers and skeleton

A `{type:"divider"}` entry renders a divider line; the `loading` attribute shows a pulsing skeleton (the value sets the row count, default 4).

<DemoBlock title="Divider + loading">
  <oas-space style="width: 100%">
    <oas-button size="small" onclick="document.getElementById('sidebar-loading').toggleAttribute('loading')">Toggle loading</oas-button>
    <div style="height: 280px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-loading" items='[{"label":"Dashboard","value":"dash","icon":"📊"},{"type":"divider"},{"label":"Orders","value":"orders","icon":"📦"},{"label":"Users","value":"users","icon":"👥"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">Click the button to toggle the skeleton.</div>
    </div>
  </oas-space>
</DemoBlock>

## Shortcut and keyboard navigation

The `shortcut` attribute enables `Ctrl/Cmd+B` collapse toggling (off by default to avoid hijacking a global key); the menu supports `↑/↓` focus movement, `Home/End` jumps, and `Enter/Space` activation.

<DemoBlock title="Shortcut + keyboard navigation">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar shortcut items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Data","value":"data","icon":"📊"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Press <oas-kbd>Ctrl</oas-kbd>+<oas-kbd>B</oas-kbd> to collapse/expand; focus the menu and navigate with arrow keys.
    </div>
  </div>
</DemoBlock>

## Keyboard reordering (Alt+↑/↓)

With focus on a menu item, `Alt+ArrowUp` / `Alt+ArrowDown` swaps it with its adjacent sibling one step at a time (no attribute to enable). Focus follows the moved item (no focus loss). Item buttons declare `aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"`. The component swaps the menu order itself (writing back the `items` attribute for the items channel, or physically swapping declarative children) and emits `oas-reorder` (`detail: { index, from, to, key? }` — `from`/`to` are positions within the sibling array) plus `oas-change` (`detail: { value }`, the new order).

Constraints: `disabled` items are walls (they never move and are never a swap target; they are neither focusable nor clickable); dividers and group boundaries (adjacent items with different `group`) are walls too; nested children swap within their own sibling array (in that case the `oas-change` value is the sibling array copy, without the parent path); flyout children in the collapsed icon strip are not reorderable. Moving the first item up or the last item down does nothing and emits nothing. Up/Down are vertical semantics, unaffected by RTL.

<DemoBlock title="Keyboard reordering (Alt+↑/↓)">
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-kbd-reorder" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Data","value":"data","icon":"📊"},{"label":"Settings","value":"settings","icon":"⚙️","disabled":true},{"label":"Archive","value":"archive","icon":"📁"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      <p id="sidebar-kbd-reorder-status" style="margin: 0">Focus a menu item (Tab), then press Alt+↑/↓ to move it; "Settings" is disabled and acts as a wall.</p>
    </div>
  </div>
</DemoBlock>

## Hover expansion (expand-on-hover)

The `expand-on-hover` attribute temporarily expands the collapsed icon strip on hover (pure visual state — does not change the controlled `collapsed` attribute).

<DemoBlock title="expand-on-hover">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.getElementById('sidebar-hover').toggleAttribute('collapsed')">Collapse to icon strip first</oas-button>
    <div style="height: 260px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-hover" expand-on-hover collapsed items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dash","icon":"📊"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        Hover the icon strip to temporarily expand and reveal labels; moving away collapses it again.
      </div>
    </div>
  </oas-space>
</DemoBlock>

When a collapsed item carries `children`, hovering or clicking the group icon reveals the expanded label and pops up a submenu flyout for that group at the same time: clicking a leaf item inside the panel fires `oas-select` and closes the flyout. Toggle the collapsed state with the button above. Leaf items without `children` select directly, without a flyout.

<DemoBlock title="expand-on-hover with submenu flyout">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="document.getElementById('sidebar-hover-flyout').toggleAttribute('collapsed')">Toggle collapsed</oas-button>
    <div style="height: 260px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-hover-flyout" expand-on-hover collapsed items='[{"label":"Guide","value":"guide","icon":"edit","children":[{"label":"Getting started","value":"gs"},{"label":"Theming","value":"theming"}]},{"label":"Examples","value":"examples","icon":"star","children":[{"label":"Basic examples","value":"basic"},{"label":"Advanced examples","value":"advanced"}]},{"label":"Settings","value":"settings","icon":"gear"}]'></oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        Hovering the collapsed strip expands it temporarily; hovering / clicking the "Guide" or "Examples" group icon opens its submenu flyout — clicking a leaf item inside fires <code>oas-select</code>; "Settings" has no children and selects directly, without a flyout.
      </div>
    </div>
  </oas-space>
</DemoBlock>

You can also use `oas-menu` to host sidebar navigation — its two native shapes don't conflict: in `mode="inline"` submenus expand / collapse in place inside the menu (no flyout), while the default `vertical` mode with the `collapsed` attribute narrows to an icon rail where hovering a group icon pops up a native submenu flyout (clicking an item inside fires `oas-select`). Note that `inline` mode itself never uses a flyout, `type: "group"` renders a plain non-collapsible section title, and collapsible groups are normal menu items with `children`.

<DemoBlock title="Menu as sidebar: inline tree and icon rail flyout">
  <div style="display: flex; gap: 40px; align-items: flex-start; flex-wrap: wrap; min-height: 300px">
    <div>
      <div style="font-size: 13px; color: var(--oas-color-text-secondary); margin-bottom: 8px">inline expand / collapse (click group)</div>
      <oas-menu mode="inline" value="btn" expanded='["g-basic"]' style="width: 220px" aria-label="Sidebar inline navigation demo" items='[{"label":"Basic components","value":"g-basic","icon":"menu","children":[{"label":"Button","value":"btn"},{"label":"Input","value":"input"}]},{"label":"Examples","value":"g-demo","icon":"star","children":[{"label":"Basic demo","value":"demo-1"},{"label":"Advanced demo","value":"demo-2"}]},{"label":"Settings","value":"settings","icon":"gear"}]'></oas-menu>
    </div>
    <div>
      <div style="font-size: 13px; color: var(--oas-color-text-secondary); margin-bottom: 8px">collapsed icon rail (hover group icon)</div>
      <oas-menu collapsed value="btn" style="width: 40px" aria-label="Sidebar icon navigation demo" items='[{"label":"Basic components","value":"g-basic","icon":"menu","children":[{"label":"Button","value":"btn"},{"label":"Input","value":"input"}]},{"label":"Examples","value":"g-demo","icon":"star","children":[{"label":"Basic demo","value":"demo-1"},{"label":"Advanced demo","value":"demo-2"}]},{"label":"Settings","value":"settings","icon":"gear"}]'></oas-menu>
    </div>
  </div>
</DemoBlock>

## Variants

The `variant` attribute: `sidebar` (default, flush) / `floating` (margin + radius + shadow) / `inset` (margin + radius + background contrast).

<DemoBlock title="variant: floating / inset">
  <oas-space style="width: 100%">
    <div style="height: 240px; flex: 1; display: flex; background: var(--oas-color-bg-hover); padding: var(--oas-space-2)">
      <oas-sidebar variant="floating" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Settings","value":"s","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; padding: var(--oas-space-4)">floating</div>
    </div>
    <div style="height: 240px; flex: 1; display: flex; background: var(--oas-color-bg); padding: var(--oas-space-2)">
      <oas-sidebar variant="inset" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Settings","value":"s","icon":"⚙️"}]'></oas-sidebar>
      <div style="flex: 1; padding: var(--oas-space-4)">inset</div>
    </div>
  </oas-space>
</DemoBlock>

## Right side and dual sidebars

`side="right"`: the mobile drawer slides in from the right with the trigger on the right; multiple sidebars can coexist (one on each side, with independent state).

<DemoBlock title="side=right + dual sidebars">
  <div style="height: 280px; width: 100%; display: flex">
    <oas-sidebar mobile-breakpoint="2000" items='[{"label":"Main nav","value":"main","icon":"🏠"},{"label":"Data","value":"data","icon":"📊"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      “Main nav” on the left and “Auxiliary panel” (side=right) on the right — each opens/closes independently (this demo forces the mobile state for observation).
    </div>
    <oas-sidebar side="right" mobile-breakpoint="2000" items='[{"label":"Auxiliary panel","value":"aux","icon":"🔧"},{"label":"Logs","value":"log","icon":"📋"}]'></oas-sidebar>
  </div>
</DemoBlock>

## Resizable width (resizable)

The `resizable` attribute shows a drag rail on the host edge for real-time resizing (writes back to the `width` attribute); `resize-min`/`resize-max` clamp the range (default 160–480); the rail supports arrow keys (±8px, `Home/End` jumps to min/max); `oas-resize` fires on drag end or key adjustments. Desktop non-collapsed only (hidden when collapsed or on mobile).

<DemoBlock title="resizable edge drag-resize">
  <div style="height: 280px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-resizable" resizable resize-min="180" resize-max="400" onoas-resize="sidebarResizeLog(event)" width="220px" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dash","icon":"📊"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Drag the rail on the sidebar's right edge to resize in real time; focus the rail and use arrow keys too.
      <oas-tag id="sidebar-resize-log" type="info">Current width 220px</oas-tag>
    </div>
  </div>
</DemoBlock>

## Resizable width (oas-splitter)

For resizable width, compose with `oas-splitter` instead of a built-in rail: place the sidebar in the left pane and drag the splitter handle to resize.

<DemoBlock title="oas-splitter + sidebar">
  <div style="height: 280px; width: 100%">
    <oas-splitter percent="22" min="12" max="45">
      <oas-sidebar slot="left" width="100%" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Data","value":"data","icon":"📊"},{"label":"Settings","value":"s","icon":"⚙️"}]'></oas-sidebar>
      <div slot="right" style="padding: var(--oas-space-4)">Drag the splitter handle to resize the sidebar (it fills the left pane with `width="100%"`, tracking the pane width in real time).</div>
    </oas-splitter>
  </div>
</DemoBlock>

## Custom width

The `width` attribute overrides the expanded width (defaults to the `--oas-sidebar-width` token); the collapsed state still narrows to an icon strip.

<DemoBlock title="width attribute">
  <oas-space>
    <oas-button size="small" onclick="document.getElementById('sidebar-width').setAttribute('width','180px')">180px</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-width').setAttribute('width','280px')">280px</oas-button>
    <oas-button size="small" onclick="document.getElementById('sidebar-width').removeAttribute('width')">Default token</oas-button>
  </oas-space>
  <div style="height: 260px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-width" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"},{"label":"Settings","value":"settings","icon":"⚙️"}]'></oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Click the buttons above to switch the expanded width and watch the sidebar change.
    </div>
  </div>
</DemoBlock>

## Persistent footer (footer slot)

Content in `slot="footer"` is pinned to the bottom of the sidebar viewport: it stays visible while a long nav scrolls, which suits member filters, version labels and similar actions. An empty footer is hidden automatically and takes no bottom space.

<DemoBlock title="footer slot (persistent footer with a long nav)">
  <div style="height: 300px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-footer-slot" style="height: 100%">
      <oas-sidebar-item value="m1" icon="star">Menu 1</oas-sidebar-item>
      <oas-sidebar-item value="m2" icon="star">Menu 2</oas-sidebar-item>
      <oas-sidebar-item value="m3" icon="star">Menu 3</oas-sidebar-item>
      <oas-sidebar-item value="m4" icon="star">Menu 4</oas-sidebar-item>
      <oas-sidebar-item value="m5" icon="star">Menu 5</oas-sidebar-item>
      <oas-sidebar-item value="m6" icon="star">Menu 6</oas-sidebar-item>
      <oas-sidebar-item value="m7" icon="star">Menu 7</oas-sidebar-item>
      <oas-sidebar-item value="m8" icon="star">Menu 8</oas-sidebar-item>
      <oas-sidebar-item value="m9" icon="star">Menu 9</oas-sidebar-item>
      <oas-sidebar-item value="m10" icon="star">Menu 10</oas-sidebar-item>
      <div slot="footer" style="padding: 8px 12px; border-top: 1px solid var(--oas-color-border); font-size: var(--oas-font-size-sm)">
        Member filter (persistent)
      </div>
    </oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      Scroll the nav on the left; the footer stays visible.
    </div>
  </div>
</DemoBlock>

## Combining with oas-layout

`oas-sidebar` can be used directly as the sider of `oas-layout` (slot="sider").

<DemoBlock title="sidebar as the sider">
  <oas-layout style="height: 300px; width: 100%">
    <oas-header slot="header">Header area</oas-header>
    <oas-sidebar slot="sider" items='[{"label":"Home","value":"home","icon":"🏠"},{"label":"Dashboard","value":"dashboard","icon":"📊"}]'>
      <oas-tag size="small">Side content</oas-tag>
    </oas-sidebar>
    <oas-content slot="content">
      <oas-space direction="vertical" style="width: 100%">
        <p>Main content area.</p>
        <oas-tag type="primary">flex 1</oas-tag>
      </oas-space>
    </oas-content>
    <oas-footer slot="footer">Footer info</oas-footer>
  </oas-layout>
</DemoBlock>

## Declarative child channel

Besides the `items` JSON, items can be declared with `<oas-sidebar-item>` / `<oas-sidebar-divider>` child elements (the `items` attribute **takes priority when explicitly set**; otherwise children are parsed and converge to the same rendering path). The default slot text becomes the label; attributes map to the `SidebarItem` fields: `value` / `icon` / `group` / `badge` (all-digit strings convert to `number`, otherwise stay `string`); nesting child elements directly inside `<oas-sidebar-item>` recursively becomes the nested `children` (dividers allowed). Child additions/removals, attribute and text changes re-render automatically (MutationObserver). **Boundary**: `actions` (hover action buttons) are an object array that does not fit scalar attribute mapping — use the `items` JSON when you need them.

<DemoBlock title="Declarative children (group / divider / nested / badge)">
  <div style="height: 340px; width: 100%; display: flex">
    <oas-sidebar id="sidebar-decl" active="users">
      <oas-sidebar-item value="dash" icon="star" group="Overview">Dashboard</oas-sidebar-item>
      <oas-sidebar-item value="trend" icon="star" group="Overview">Live Trends</oas-sidebar-item>
      <oas-sidebar-divider></oas-sidebar-divider>
      <oas-sidebar-item value="biz" icon="star">Business
        <oas-sidebar-item value="orders">Orders</oas-sidebar-item>
        <oas-sidebar-item value="users">Users</oas-sidebar-item>
      </oas-sidebar-item>
      <oas-sidebar-item value="inbox" icon="star" badge="12">Inbox</oas-sidebar-item>
    </oas-sidebar>
    <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
      “Overview” is a group title; divider, nested submenu (auto-expanded by the active child) and badge behave identically to the `items` channel.
    </div>
  </div>
</DemoBlock>

<DemoBlock title="Dynamic add/remove (MutationObserver auto-refresh)">
  <oas-space direction="vertical" style="width: 100%">
    <oas-button size="small" onclick="sidebarDeclAdd()">Add an item</oas-button>
    <div style="height: 200px; width: 100%; display: flex">
      <oas-sidebar id="sidebar-decl-dyn">
        <oas-sidebar-item value="home" icon="star">Home</oas-sidebar-item>
        <oas-sidebar-item value="settings" icon="star">Settings</oas-sidebar-item>
      </oas-sidebar>
      <div style="flex: 1; min-width: 0; padding: var(--oas-space-4); background: var(--oas-color-bg)">
        Click the button to append a menu item; the sidebar refreshes automatically.
      </div>
    </div>
  </oas-space>
</DemoBlock>

## API

### oas-sidebar

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `accordion` | Accordion mode (when present: expanding one parent collapses the other parents at the same level; multiple parents can be open by default) | `boolean` | — |
| `active` | Value of the currently-highlighted menu item (controlled: set/clear immediately re-renders highlight) | `string` | — |
| `active-by-group` | Per-group independent highlight (controlled JSON): group name → selected value; a string means single-select within the group, an array of strings means multi-select. Group items carry aria-pressed (toggle semantics) and never aria-current; independent from active (current page) and both can coexist on one item. Invalid JSON / non-object / non-string values are silently ignored | `string` | — |
| `collapsed` | Controlled collapse to an icon strip (present means collapsed) | `boolean` | — |
| `drawer-open` | Mobile drawer open state (controlled: set opens, clear closes; auto-removed when breakpoint returns to desktop) | `boolean` | — |
| `expand-on-hover` | Temporarily expand the collapsed icon strip on hover (visual only; does not change controlled collapsed) | `boolean` | — |
| `hide-toggle` | Hide the bottom collapse toggle (the built-in desktop toggle; present means hidden — host opt-out for static sidebars); when the header slot is empty the whole header collapses too (kept while the mobile drawer is open because of the close button) | `boolean` | — |
| `items` | Menu items JSON `[{label, value, icon?, iconColor?, group?, badge?, avatar?, avatarText?, avatarColor?, children?, disabled?, actions?}]` (divider entries `{type:"divider"}` supported; children nests submenus; avatar is an image URL taking precedence over an avatarText + avatarColor initials circle; disabled items are neither focusable nor clickable and act as walls for keyboard reordering) | `SidebarEntry[] \| string` | `[]` |
| `loading` | Skeleton loading state (shows a pulsing skeleton when present; value sets row count, default 4) | `string` | `4` |
| `mobile-breakpoint` | Mobile breakpoint (px); narrower than this becomes an overlay drawer | — | — |
| `portal` | Overlay mounting: on by default — the mobile drawer and the collapsed flyout move into a body-level portal host while open (avoids fixed containing-block capture by transformed / filtered ancestors); off keeps them in place. Theme variables and inherited typography are forwarded by the facility; positions restore on close | `string` | `on` |
| `resizable` | Edge drag-resize (shows a drag rail on the host edge; desktop non-collapsed only) | `boolean` | — |
| `resize-max` | Maximum resize width (px, default 480) | `string` | `480` |
| `resize-min` | Minimum resize width (px, default 160) | `string` | `160` |
| `shortcut` | Enable Ctrl/Cmd+B collapse toggling (off by default to avoid hijacking a global key) | `boolean` | — |
| `side` | Drawer side: left (default) / right (mobile drawer slides from the right, trigger on the right) | — | — |
| `variant` | Variant: sidebar (default flush) / floating (radius + shadow) / inset (radius + background contrast) | — | — |
| `width` | Expanded width; defaults to the `--oas-sidebar-width` token | `string` | `0` |

#### Property (JS property; see each row for attribute reflection)

| Property | Description | Type | Default |
| --- | --- | --- | --- |
| `renderLabel` | Custom row-content renderer `(item) => Node \| string \| null` (property channel; functions cannot be serialized and stay out of attributes/SSR). A returned Node mounts into the label area (for two-line or other rich content); a string renders as plain text; null/undefined falls back to `item.label`. The accessible name remains `item.label`, and the content hides with the label in collapsed mode; set null to restore default rendering | `SidebarLabelRenderer \| null` | — |

#### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `openDrawer` | `openDrawer(): void` | Public: programmatically open the mobile drawer, equivalent to clicking the built-in trigger button (`part="trigger"`) |
| `closeDrawer` | `closeDrawer(): void` | Public: programmatically close the mobile drawer, equivalent to clicking the scrim / close button / pressing Esc |

#### Events

| Event | Description |
| --- | --- |
| `oas-action` | `detail: { value: string, action: string, label: string }`; When fired: an item hover action button is clicked (does not fire oas-select) |
| `oas-change` | Fired after a keyboard reorder settles, `detail: { value }` — value is the new order (a copy of the SidebarEntry[]); in the items-attribute channel the component has already written the new order back to the items attribute |
| `oas-collapse` | `detail: { collapsed: boolean }`; When fired: Desktop collapse button toggled |
| `oas-reorder` | Fired on keyboard reorder (Alt+↑/↓ step-swap), `detail: { index, from, to, key? }` (from/to are positions within the sibling array; index is the post-move position, same as to; key is the item value). Constraints: disabled items, dividers and group boundaries (adjacent items with different group) are walls; flyout children are not reorderable |
| `oas-resize` | `detail: { width: number }`; When fired: drag-resize ends / arrow keys adjust the width |
| `oas-select` | `detail: { value: string, label: string, group?: string }`; fired when a menu item is selected (the mobile drawer also closes; `group` lets the host write back `active-by-group`) |

#### Slots

| Name | Description |
| --- | --- |
| default | Menu item content (default slot text; direct `<oas-sidebar-item>` children recursively become nested `children`) |
| `footer` | Persistent sidebar footer (sticky; hidden when empty) |
| `header` | Custom sidebar header content |

#### CSS Variables

| CSS Variable | Description | Default |
| --- | --- | --- |
| `--oas-sidebar-avatar-color` (derived) | Default tint for leading avatars (soft background + ring); per-item avatarColor overrides it inline | `var(--oas-color-primary)` |
| `--oas-sidebar-badge-bg` (derived) | Badge background | `var(--oas-color-primary)` |
| `--oas-sidebar-badge-color` | Badge text color | `#fff` |
| `--oas-sidebar-bg` (derived) | Sidebar background; defaults stay anchored to base tokens (theme / dark / brand flow through automatically), host override recolors the whole bar | `var(--oas-color-bg-hover)` |
| `--oas-sidebar-collapsed-width` | Collapsed icon-rail width | `64px` |
| `--oas-sidebar-item-hover-bg` (derived) | Item hover background (defaults to a text-primary 6% mix) | `color-mix(in srgb, var(--oas-color-text-primary) 6%, transparent)` |
| `--oas-sidebar-width` | Expanded width (the `width` attribute takes precedence) | `220px` |

### oas-sidebar-item

#### Attributes

| Attribute | Description | Type | Default |
| --- | --- | --- | --- |
| `avatar` | Leading avatar image URL (decorative; the name comes from label); takes precedence over avatar-text / avatar-color | — | — |
| `avatar-color` | Leading avatar tint (any CSS color) used as a soft background + colored ring; the text always uses the theme text color, keeping contrast stable in both themes | — | — |
| `avatar-text` | Leading avatar text: renders an initials circle when there is no image (tinted by avatar-color, primary by default) | — | — |
| `badge` | Count badge (all-digit strings convert to `number`, otherwise stay `string`; matches `SidebarItem.badge`'s `string \| number`) | — | — |
| `disabled` | Disabled item (present means disabled): renders as a disabled button (neither focusable nor clickable); a wall for keyboard reordering — it never moves and is never a swap target | — | — |
| `group` | Group name (consecutive items in the same group get a group title before the group's first item) | — | — |
| `icon` | Leading icon (`@oas-ui/icons` registry icon name; shown in the collapsed icon strip) | — | — |
| `icon-color` | Icon color: when set, fixes the icon color (replaces the built-in mono path's currentColor, taking precedence over disabled/active state colors); defaults to currentColor so the color follows states | — | — |
| `value` | Selection value (data-carrier field of the declarative child channel) | — | — |

#### Slots

| Name | Description |
| --- | --- |
| default | Sidebar item label content (default slot text); direct child `<oas-sidebar-item>` (and `<oas-sidebar-divider>`) elements recursively become the nested `children` |

### oas-sidebar-divider

#### Slots

| Name | Description |
| --- | --- |
| default | Divider data carrier (no attributes; the host parses it as `{type:"divider"}`) |

- Usage: `const el = document.querySelector('oas-sidebar') as OASSidebar; el.openDrawer()`.
- Equivalent to the controlled `drawer-open` attribute: the methods are sugar for setting/removing it (`openDrawer` sets, `closeDrawer` removes) and can be mixed; repeated calls are idempotent.
- Mobile only (viewport narrower than `mobile-breakpoint`); on desktop the attribute is reclaimed by `update` immediately, leaving no floating layer.
- Drawer open/close emits no event: observe the `drawer-open` attribute (MutationObserver) or keep host state; for a two-state toggle, call `openDrawer()` / `closeDrawer()` based on your own state.

### Parts

`root` / `panel` / `head` / `close` / `nav` / `body` / `foot` / `toggle` (desktop collapse) / `trigger` (mobile trigger) / `mask` / `item`; the header and footer content are injected via `slot="header"`, the default slot and `slot="footer"` respectively.

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  // Custom icons go through the official registerIcon path (one registration, shared by oas-icon and the sidebar)
  const ui = await import('@oas-ui/ui')
  ui.registerIcon(
    'oas-rocket',
    '<path d="M8 2.2 C9.5 3 10.6 4.6 10.6 6.9 C10.6 9 9.8 11 9 12.5 H7 C6.2 11 5.4 9 5.4 6.9 C5.4 4.6 6.5 3 8 2.2 Z"/><path d="M8 6.2 V8.6 M6.5 12.5 H9.5 M7 12.5 V14 M9 12.5 V14"/>',
  )
  ui.registerIcon('oas-folder', '<path d="M3 4.5 H6.1 L7.3 6 H13 V11.5 H3 Z"/><path d="M3 6.5 H13"/>')
  ui.registerIcon(
    'oas-heart',
    '<path d="M8 13.5 C7.6 13.1 4.8 10.6 3 8.5 C1.5 6.8 1.2 5.3 2 4.1 C2.8 2.9 4.4 2.7 5.7 3.5 C6.5 4 7.3 5 8 6 C8.7 5 9.5 4 10.3 3.5 C11.6 2.7 13.2 2.9 14 4.1 C14.8 5.3 14.5 6.8 13 8.5 C11.2 10.6 8.4 13.1 8 13.5 Z" stroke="var(--oas-color-danger)"/>',
  )
  // Re-set items after registration to trigger a re-render so the lookup hits the custom icons
  // (the first render happens before registration completes and would fall back to text)
  const customSidebar = document.getElementById('sidebar-custom-icon')
  if (customSidebar) customSidebar.setAttribute('items', customSidebar.getAttribute('items') || '')
  // renderLabel property channel: return a Node for two-line content (never reflected to attributes)
  const labelSidebar = document.getElementById('sidebar-render-label')
  if (labelSidebar) {
    const meta = new Map([
      ['home', '3 unread'],
      ['dashboard', '+12% today'],
      ['settings', 'Preferences'],
    ])
    labelSidebar.renderLabel = (item) => {
      const wrap = document.createElement('span')
      wrap.style.display = 'flex'
      wrap.style.flexDirection = 'column'
      wrap.style.gap = '1px'
      wrap.style.minWidth = '0'
      const title = document.createElement('span')
      title.textContent = item.label
      title.style.fontWeight = '600'
      const hint = document.createElement('span')
      hint.textContent = meta.get(item.value) || ''
      hint.style.fontSize = 'var(--oas-font-size-xs)'
      hint.style.color = 'var(--oas-color-text-secondary-strong)'
      wrap.append(title, hint)
      return wrap
    }
  }
  window.sidebarActionLog = (e) => {
    const tag = document.getElementById('sidebar-action-log')
    if (tag) tag.textContent = `Action: ${e.detail.label} (${e.detail.action})`
  }
  // Per-group demo: the host owns active-by-group (string = single-select, array = multi-select)
  window.sidebarByGroupSelect = (e) => {
    const sidebar = document.getElementById('sidebar-by-group')
    if (!sidebar) return
    const { group, value } = e.detail
    if (!group) return
    let state = {}
    try {
      state = JSON.parse(sidebar.getAttribute('active-by-group') || '{}')
    } catch {
      state = {}
    }
    const cur = state[group]
    state[group] = Array.isArray(cur)
      ? cur.includes(value)
        ? cur.filter((v) => v !== value)
        : [...cur, value]
      : value
    sidebar.setAttribute('active-by-group', JSON.stringify(state))
    const log = document.getElementById('sidebar-by-group-log')
    if (log) {
      log.textContent = Object.entries(state)
        .map(([g, v]) => `${g} ${Array.isArray(v) ? v.join(',') : v}`)
        .join(' · ')
    }
  }
  window.sidebarResizeLog = (e) => {
    const tag = document.getElementById('sidebar-resize-log')
    if (tag) tag.textContent = `Current width ${e.detail.width}px`
  }
  // Keyboard reorder: the component swaps the menu order itself (items attribute write-back);
  // the host only reflects the event feedback
  const kbdReorder = document.getElementById('sidebar-kbd-reorder')
  if (kbdReorder) {
    kbdReorder.addEventListener('oas-reorder', (e) => {
      const status = document.getElementById('sidebar-kbd-reorder-status')
      if (status) status.textContent = `Moved "${e.detail.key}" from position ${e.detail.from + 1} to ${e.detail.to + 1}.`
    })
  }
  window.sidebarDeclAdd = () => {
    const sidebar = document.getElementById('sidebar-decl-dyn')
    if (!sidebar) return
    const n = sidebar.children.length + 1
    const item = document.createElement('oas-sidebar-item')
    item.setAttribute('value', `dyn-${n}`)
    item.textContent = `Dynamic item ${n}`
    sidebar.appendChild(item)
  }
})
</script>
